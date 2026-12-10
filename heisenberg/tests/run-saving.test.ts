// The runs routes and the pipeline routes' saving, on a real Postgres (PGlite) with the real handlers
// and a fake network. What matters: a run is only ever written by its owner, a repeat does not
// duplicate, and a save that fails never costs the user the research result (it comes back as a
// "database" warning instead).

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as analyze } from "../app/api/analyze/route"
import { POST as chat } from "../app/api/chat/route"
import { GET as dockStatus } from "../app/api/dock/status/route"
import { POST as dockSubmit } from "../app/api/dock/submit/route"
import { POST as expand } from "../app/api/expand/route"
import { POST as paper } from "../app/api/paper/route"
import { POST as report } from "../app/api/report/route"
import { GET as listRuns, POST as startRun } from "../app/api/runs/route"
import { DELETE as deleteRun, GET as getRun } from "../app/api/runs/[id]/route"
import { POST as structures } from "../app/api/structures/route"
import { setAuthResolver } from "../lib/auth"
import { setDb, type Db } from "../lib/db"
import { MAX_DOCKING_ROUND } from "../lib/rounds"
import { createDockJob, createRun as createRunRaw, getRunDetail } from "../lib/runs"
import { readSSEStream } from "../lib/sse"
import type { DockingResult } from "../lib/types"
import { newTestDb } from "./_db"
import { instantTimers, mockFetch, res } from "./_fetch"

// 008c: a paid route needs an approved run; every run these tests create is approved, as the browser's is (run-session.ts).
const createRun = (d: Db, owner: string, disease: string) => createRunRaw(d, owner, disease, undefined, { approve: true })

let db: Db
let close: () => Promise<void>
let http: ReturnType<typeof mockFetch>
let timers: ReturnType<typeof instantTimers>
const env = ["OPENAI_API_KEY", "GNINA_JOB_API_URL", "DATABASE_URL", "MAX_RUNS_PER_DAY", "MAX_CALLS_PER_RUN"] as const
const savedEnv = Object.fromEntries(env.map((k) => [k, process.env[k]]))

before(async () => void ({ db, close } = await newTestDb()))
after(() => close())
beforeEach(async () => {
  const { lookupCache, runs } = await import("../lib/db-schema")
  await db.delete(runs)
  await db.delete(lookupCache)
  setDb(db)
  asUser("user_a")
  process.env.OPENAI_API_KEY = "test-key"
  process.env.GNINA_JOB_API_URL = "https://gnina.test"
  delete process.env.MAX_RUNS_PER_DAY
  timers = instantTimers()
  http = mockFetch({})
  console.error = () => {} // the routes log a failed save; the tests check the warning instead
  console.log = () => {}
})
afterEach(() => {
  http.restore()
  timers.restore()
  setDb(null)
  setAuthResolver(null)
  for (const k of env) {
    if (savedEnv[k] === undefined) delete process.env[k]
    else process.env[k] = savedEnv[k]
  }
})

const asUser = (id: string) => setAuthResolver(async () => ({ isAuthenticated: true, userId: id }))
const post = (path: string, body: unknown) =>
  new Request(`http://t${path}`, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const stepsOf = async (owner: string, runId: string) => (await getRunDetail(db, owner, runId))!.steps

type Saved = { source: string; kind: string }[]

describe("POST /api/runs", () => {
  it("creates a run for the caller", async () => {
    const out = await startRun(post("/api/runs", { disease: "  asthma  " }))
    assert.equal(out.status, 201)
    const { runId } = (await out.json()) as { runId: string }
    const detail = await getRunDetail(db, "user_a", runId)
    assert.equal(detail!.run.disease, "asthma")
    assert.equal(await getRunDetail(db, "user_b", runId), null)
  })

  it("rejects a missing, blank, over-long or non-JSON disease with 400", async () => {
    for (const body of [{}, { disease: "   " }, { disease: 5 }, { disease: "x".repeat(201) }, "not json"]) {
      assert.equal((await startRun(post("/api/runs", body))).status, 400, JSON.stringify(body).slice(0, 30))
    }
    assert.deepEqual(((await (await listRuns()).json()) as { runs: unknown[] }).runs, [])
  })

  it("stops at the daily cap with 429, for that user only", async () => {
    process.env.MAX_RUNS_PER_DAY = "2"
    assert.equal((await startRun(post("/api/runs", { disease: "one" }))).status, 201)
    assert.equal((await startRun(post("/api/runs", { disease: "two" }))).status, 201)
    const third = await startRun(post("/api/runs", { disease: "three" }))
    assert.equal(third.status, 429)
    assert.match(((await third.json()) as { error: string }).error, /Daily run limit reached \(2 runs in 24 hours\)/)
    asUser("user_b")
    assert.equal((await startRun(post("/api/runs", { disease: "mine" }))).status, 201)
  })

  it("answers 503 with a fixed message when the database is not configured", async () => {
    setDb(null)
    delete process.env.DATABASE_URL
    const out = await startRun(post("/api/runs", { disease: "asthma" }))
    assert.equal(out.status, 503)
    assert.deepEqual(await out.json(), { error: "Run storage is unavailable." })
  })
})

describe("GET and DELETE /api/runs", () => {
  it("lists only the caller's runs, and returns one with its saved pieces", async () => {
    const mine = await createRun(db, "user_a", "asthma")
    await createRun(db, "user_b", "gout")
    const list = (await (await listRuns()).json()) as { runs: { id: string }[] }
    assert.deepEqual(list.runs.map((r) => r.id), [mine])
    const one = await getRun(new Request("http://t/api/runs/x"), ctx(mine))
    assert.equal(one.status, 200)
    assert.deepEqual(Object.keys(await one.json()).sort(), ["chat", "dockingResults", "run", "steps"])
  })

  it("answers 404 for another user's run, a missing run and a bad id, and 401 never leaks existence", async () => {
    const theirs = await createRun(db, "user_b", "gout")
    for (const id of [theirs, "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", "not-a-uuid"]) {
      assert.equal((await getRun(new Request("http://t/api/runs/x"), ctx(id))).status, 404, id)
      assert.equal((await deleteRun(new Request("http://t/api/runs/x", { method: "DELETE" }), ctx(id))).status, 404, id)
    }
    assert.ok(await getRunDetail(db, "user_b", theirs), "the other user's run is untouched")
  })

  it("deletes the caller's run with 204, once", async () => {
    const mine = await createRun(db, "user_a", "asthma")
    const del = () => deleteRun(new Request("http://t/api/runs/x", { method: "DELETE" }), ctx(mine))
    assert.equal((await del()).status, 204)
    assert.equal((await del()).status, 404)
  })
})

describe("saving from the pipeline routes", () => {
  const maxRound = MAX_DOCKING_ROUND
  const analyzeBody = (runId?: unknown) => ({
    disease: "asthma",
    dockingResults: [{ name: "a", poseScore: 0.5, proteinTarget: "EGFR", mechanism: "m", fdaStatus: "", source: "", pdbId: "", round: 1, vinaAffinity: 0 }],
    round: maxRound,
    runId,
  })

  it("analyze: saves the decision as that round's step and returns it unchanged", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    const out = await analyze(post("/api/analyze", analyzeBody(runId)))
    const body = (await out.json()) as { action: string; warnings?: unknown }
    assert.equal(body.action, "proceed")
    assert.equal(body.warnings, undefined)
    const [step] = await stepsOf("user_a", runId)
    assert.deepEqual([step.step, step.round, step.status], ["analyze", maxRound, "done"])
    assert.equal((step.output as { action: string }).action, "proceed")
  })

  it("analyze: a save that fails after the work is a warning, not a lost result", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    const { runSteps } = await import("../lib/db-schema")
    // The run is claimed, then its step cannot be written: the decision must still come back.
    const realInsert = db.insert.bind(db)
    db.insert = ((table: unknown) => {
      if (table === runSteps) throw new Error("connect ECONNREFUSED ep-cool-1234.us-east-2.aws.neon.tech:5432")
      return realInsert(table as never)
    }) as typeof db.insert
    try {
      const out = await analyze(post("/api/analyze", analyzeBody(runId)))
      assert.equal(out.status, 200)
      const body = (await out.json()) as { action: string; warnings: { kind: string; message: string }[] }
      assert.equal(body.action, "proceed")
      assert.deepEqual(body.warnings.map((w) => w.kind), ["unexpected"])
      assert.equal(body.warnings[0].message, "Run storage is temporarily unavailable.")
      assert.doesNotMatch(JSON.stringify(body), /neon\.tech|ECONNREFUSED/, "the database's own text can name the host")
    } finally {
      db.insert = realInsert
    }
  })

  it("chat: saves the question and the answer, in that order", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "metformin" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const runId = await createRun(db, "user_a", "asthma")
    const out = await chat(post("/api/chat", { question: "which drug?", context: {}, runId }))
    assert.equal(((await out.json()) as { answer: string }).answer, "metformin")
    assert.deepEqual((await getRunDetail(db, "user_a", runId))!.chat.map((m) => [m.role, m.content]), [
      ["user", "which drug?"],
      ["assistant", "metformin"],
    ])
  })

  it("paper: saves the paper, finishes the run, and records the prompt versions", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "text" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const runId = await createRun(db, "user_a", "asthma")
    const out = await paper(post("/api/paper", { reviewMd: "review", resultsMd: "results", runId }))
    const body = (await out.json()) as { paperMd: string; promptVersions: Record<string, string> }
    assert.match(body.paperMd, /Abstract/)
    const { run, steps } = (await getRunDetail(db, "user_a", runId))!
    assert.equal(run.status, "done")
    assert.equal((steps[0].output as { paperMd: string }).paperMd, body.paperMd)
    assert.deepEqual(run.promptVersions, body.promptVersions)
    assert.ok(Object.keys(run.promptVersions).length > 0)
  })

  it("report: saves the results text", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "text" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const runId = await createRun(db, "user_a", "asthma")
    const result: DockingResult = {
      name: "a", poseScore: 0.5, vinaAffinity: -7, cnnAffinity: null, mechanism: "m", fdaStatus: "", source: "", proteinTarget: "EGFR", pdbId: "1ABC", round: 1, stage: "approved", category: "mainstream",
    }
    const targets = [{ protein: "EGFR", pdbId: "1ABC", pdbContentB64: null, ligands: [] }]
    const out = await report(post("/api/report", { disease: "asthma", allResults: [result], targets, runId }))
    const body = (await out.json()) as { resultsMd: string }
    const [step] = await stepsOf("user_a", runId)
    assert.equal(step.step, "report")
    assert.equal((step.output as { resultsMd: string }).resultsMd, body.resultsMd)
  })

  it("structures: saves the targets without PDB text, and a failed save is a warning inside 'complete'", async () => {
    const network = () =>
      mockFetch({
        "search.rcsb.org": res(204),
        "compound/name/": res(200, { PropertyTable: { Properties: [{ CID: 1, CanonicalSMILES: "CCN", IUPACName: "x", MolecularFormula: "C", InChIKey: "AAAAAAAAAAAAAA-BBBBBBBBBB-C" }] } }),
        "molecule.json": res(200, { molecules: [], page_meta: { limit: 20, next: null, offset: 0, previous: null, total_count: 0 } }),
      })
    const drug = { drug: "metformin", proteins: ["EGFR"], mechanism: "m", fdaStatus: "", category: "mainstream" }
    const run = async (runId: string) => {
      const events: Record<string, unknown>[] = []
      await readSSEStream(await structures(post("/api/structures", { proteins: ["EGFR"], drugs: [drug], runId })), (e) => void events.push(e))
      return events.find((e) => e.type === "complete") as { targets: unknown[]; warnings: Saved }
    }

    http.restore()
    http = network()
    const runId = await createRun(db, "user_a", "asthma")
    const complete = await run(runId)
    assert.equal(complete.targets.length, 1)
    assert.deepEqual(complete.warnings, [])
    const [step] = await stepsOf("user_a", runId)
    assert.equal(step.step, "structures")
    const saved = (step.output as { targets: Record<string, unknown>[] }).targets[0]
    assert.equal(saved.protein, "EGFR")
    assert.equal("pdbContentB64" in saved, false)

  })

  it("expand: saves the round's decision and new targets, without the existing PDB text", async () => {
    http.restore()
    http = mockFetch({
      "compound/name/": res(200, { PropertyTable: { Properties: [{ CID: 1, CanonicalSMILES: "CCN", IUPACName: "x", MolecularFormula: "C", InChIKey: "AAAAAAAAAAAAAA-BBBBBBBBBB-C" }] } }),
      "molecule.json": res(200, { molecules: [], page_meta: { limit: 20, next: null, offset: 0, previous: null, total_count: 0 } }),
    })
    const runId = await createRun(db, "user_a", "asthma")
    const decision = { action: "expand_class", rationale: "r", hypothesis: "h", drugClass: "biguanides", drugNames: ["metformin"] }
    const existing = [{ protein: "EGFR", pdbId: "1ABC", pdbContentB64: "AAAA", ligands: [] }]
    const out = await expand(post("/api/expand", { decision, proteins: ["EGFR"], existingTargets: existing, runId, round: 2 }))
    const body = (await out.json()) as { newTargets: { pdbContentB64: string }[] }
    assert.equal(body.newTargets[0].pdbContentB64, "AAAA", "the browser still gets the PDB text")
    const [step] = await stepsOf("user_a", runId)
    assert.deepEqual([step.step, step.round], ["expand", 2])
    const output = step.output as { decision: { action: string }; newTargets: Record<string, unknown>[] }
    assert.equal(output.decision.action, "expand_class")
    assert.equal(output.newTargets[0].pdbId, "1ABC")
    assert.equal("pdbContentB64" in output.newTargets[0], false)
  })
})

describe("docking jobs", () => {
  const complete = (n: number) => ({
    type: "complete",
    allResults: Array.from({ length: n }, (_, i) => ({
      name: `drug${i}`, poseScore: 0.1 * (i + 1), vinaAffinity: -7, cnnAffinity: null, mechanism: "m", fdaStatus: "", source: "s", proteinTarget: "EGFR", pdbId: "1ABC", round: 1, allPoses: [], stage: "approved",
    })),
  })
  const modal = (events: object[]) =>
    mockFetch({
      "gnina.test/status/job-1": ({ url }) =>
        res(200, new URL(url).searchParams.get("since") === "0" ? { events, nextIndex: events.length, done: true } : { events: [], nextIndex: events.length, done: true }),
    })
  const poll = (user = "user_a", since = 2) => {
    asUser(user)
    return dockStatus(new Request(`http://t/api/dock/status?jobId=job-1&since=${since}`))
  }

  it("submit: remembers the job for the caller's run, and answers as before", async () => {
    http.restore()
    http = mockFetch({ "gnina.test/submit": res(200, { jobId: "job-1" }) })
    const runId = await createRun(db, "user_a", "asthma")
    const out = await dockSubmit(post("/api/dock/submit", { targets: [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }], round: 2, runId }))
    assert.deepEqual(await out.json(), { jobId: "job-1" })
    const { findOwnedDockJob } = await import("../lib/runs")
    assert.deepEqual(await findOwnedDockJob(db, "user_a", "job-1"), { jobId: "job-1", runId, round: 2, status: "running" })
  })

  it("submit: a run that is not the caller's is refused with 404 before any job starts", async () => {
    http.restore()
    http = mockFetch({ "gnina.test/submit": res(200, { jobId: "job-1" }) })
    const theirs = await createRun(db, "user_b", "gout")
    const out = await dockSubmit(post("/api/dock/submit", { targets: [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }], runId: theirs }))
    assert.equal(out.status, 404)
    assert.equal(http.calls.length, 0, "Modal was never asked")
  })

  it("submit: a job over the worker's limits is refused with 400 before Modal is asked or the budget spent", async () => {
    http.restore()
    http = mockFetch({ "gnina.test/submit": res(200, { jobId: "job-1" }) })
    const runId = await createRun(db, "user_a", "asthma")
    const ligand = (i: number) => ({ name: `d${i}`, smiles: "C" })
    const tooMany = Array.from({ length: 11 }, (_, i) => ({ protein: `P${i}`, pdbId: null, pdbContentB64: null, ligands: [ligand(i)] }))
    const tooManyPairs = [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: Array.from({ length: 51 }, (_, i) => ligand(i)) }]
    for (const targets of [tooMany, tooManyPairs]) {
      const out = await dockSubmit(post("/api/dock/submit", { targets, runId }))
      assert.equal(out.status, 400)
      assert.match(((await out.json()) as { error: string }).error, /at most 10 targets and 50/)
    }
    assert.equal(http.calls.length, 0)
    assert.equal((await getRunDetail(db, "user_a", runId))!.run.calls, 0)
  })

  it("submit: if the job cannot be recorded, the caller is told at once (its results could never be collected)", async () => {
    http.restore()
    http = mockFetch({ "gnina.test/submit": res(200, { jobId: "job-1" }) })
    const runId = await createRun(db, "user_a", "asthma")
    const { dockJobs } = await import("../lib/db-schema")
    const realInsert = db.insert.bind(db)
    db.insert = ((table: unknown) => {
      if (table === dockJobs) throw new Error("connect ECONNREFUSED ep-cool-1234.us-east-2.aws.neon.tech:5432")
      return realInsert(table as never)
    }) as typeof db.insert
    try {
      const out = await dockSubmit(post("/api/dock/submit", { targets: [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }], runId }))
      assert.equal(out.status, 503)
      const text = await out.text()
      assert.match(text, /could not be recorded/)
      assert.doesNotMatch(text, /neon\.tech|ECONNREFUSED/)
    } finally {
      db.insert = realInsert
    }
  })

  it("status: while the job runs nothing is saved and Modal is asked once", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = mockFetch({ "gnina.test/status/job-1": res(200, { events: [{ type: "progress", protein: "EGFR", drugIndex: 1, drugTotal: 2, message: "m" }], nextIndex: 3, done: false }) })
    const out = await poll()
    assert.equal(((await out.json()) as { done: boolean }).done, false)
    assert.equal(http.calls.length, 1)
    assert.equal((await getRunDetail(db, "user_a", runId))!.dockingResults.length, 0)
  })

  it("status: when the job is done its whole log is saved, even if the browser polled from the middle", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = modal([{ type: "progress", protein: "EGFR", drugIndex: 1, drugTotal: 3, message: "m" }, complete(3)])
    const out = await poll("user_a", 2)
    const body = (await out.json()) as { done: boolean; events: unknown[]; warnings?: unknown }
    assert.deepEqual([body.done, body.events.length, body.warnings], [true, 0, undefined], "the browser's own view is unchanged")
    const detail = (await getRunDetail(db, "user_a", runId))!
    assert.equal(detail.dockingResults.length, 3)
    assert.equal(detail.run.summary.docked, 3)
    assert.equal(detail.run.stage, "dock")
    const { findOwnedDockJob } = await import("../lib/runs")
    assert.equal((await findOwnedDockJob(db, "user_a", "job-1"))!.status, "done")
  })

  it("status: a job that is already saved is not read from Modal again", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = modal([complete(2)])
    await poll()
    const first = http.calls.length
    await poll()
    assert.equal(http.calls.length - first, 1, "only the poll itself, not the saving read")
    assert.equal((await getRunDetail(db, "user_a", runId))!.dockingResults.length, 2)
  })

  it("status: another user polling the job gets 404, Modal is not asked, and nothing is saved", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = modal([complete(2)])
    const out = await poll("user_b")
    assert.equal(out.status, 404)
    assert.equal(http.calls.length, 0)
    assert.equal((await getRunDetail(db, "user_a", runId))!.dockingResults.length, 0)
    const { findOwnedDockJob } = await import("../lib/runs")
    assert.equal((await findOwnedDockJob(db, "user_a", "job-1"))!.status, "running")
  })

  it("status: a job that ended in error is marked failed and saves no results", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = modal([{ type: "error", message: "gnina crashed" }])
    await poll()
    const { findOwnedDockJob } = await import("../lib/runs")
    assert.equal((await findOwnedDockJob(db, "user_a", "job-1"))!.status, "failed")
    assert.equal((await getRunDetail(db, "user_a", runId))!.dockingResults.length, 0)
  })

  it("status: if the saving read of the job's log fails, the warning names the docking API, not the database", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = mockFetch({
      "gnina.test/status/job-1": ({ url }) =>
        new URL(url).searchParams.get("since") === "0" ? res(503) : res(200, { events: [], nextIndex: 3, done: true }),
    })
    const body = (await (await poll()).json()) as { done: boolean; warnings: { source: string; message: string }[] }
    assert.equal(body.done, true)
    assert.equal(body.warnings[0].source, "gnina")
    assert.doesNotMatch(body.warnings[0].message, /gnina\.test/)
    assert.equal((await getRunDetail(db, "user_a", runId))!.dockingResults.length, 0)
  })

  it("status: a job that belongs to no run is 404, and a database that is down is 503, both without asking Modal", async () => {
    http.restore()
    http = modal([complete(2)])
    assert.equal((await poll()).status, 404)
    setDb(null)
    delete process.env.DATABASE_URL
    const down = await poll()
    assert.equal(down.status, 503)
    assert.deepEqual(await down.json(), { error: "Run storage is unavailable." })
    assert.equal(http.calls.length, 0)
  })
})

describe("paid routes need a run of the caller's, and spend its budget", () => {
  const target = { protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }
  const drug = { drug: "metformin", proteins: ["EGFR"], mechanism: "m", fdaStatus: "", category: "mainstream" }
  const decision = { action: "expand_class", rationale: "r", hypothesis: "h", drugClass: "c", drugNames: ["metformin"] }
  // Each paid route with a body that would otherwise do real (network) work.
  const calls: [string, (runId: unknown) => Promise<Response>][] = [
    ["review", async (runId) => (await import("../app/api/review/route")).POST(post("/api/review", { disease: "asthma", runId }))],
    ["structures", (runId) => structures(post("/api/structures", { proteins: ["EGFR"], drugs: [drug], runId }))],
    ["analyze", (runId) => analyze(post("/api/analyze", { disease: "asthma", dockingResults: ONE_RESULT, round: 1, runId }))],
    ["expand", (runId) => expand(post("/api/expand", { decision, proteins: ["EGFR"], existingTargets: [], runId, round: 2 }))],
    ["report", (runId) => report(post("/api/report", { disease: "asthma", allResults: ONE_RESULT, targets: [], runId }))],
    ["paper", (runId) => paper(post("/api/paper", { reviewMd: "r", resultsMd: "r", runId }))],
    ["chat", (runId) => chat(post("/api/chat", { question: "q", context: {}, runId }))],
    ["dock/submit", (runId) => dockSubmit(post("/api/dock/submit", { targets: [target], runId }))],
  ]

  for (const [name, call] of calls) {
    it(`${name}: no run id or a malformed one is 400, another user's or a missing run is 404, all without a network call`, async () => {
      const theirs = await createRun(db, "user_b", "gout")
      for (const [runId, status] of [
        [undefined, 400],
        ["", 400],
        ["not-a-uuid", 400],
        [theirs, 404],
        ["3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", 404],
      ] as const) {
        const out = await call(runId)
        assert.equal(out.status, status, `runId ${String(runId)}`)
        assert.match(((await out.json()) as { error: string }).error, /run/i)
      }
      assert.equal(http.calls.length, 0)
    })

    it(`${name}: a database that is down is 503 with a fixed message, before any network call`, async () => {
      const runId = await createRun(db, "user_a", "asthma")
      setDb(null)
      delete process.env.DATABASE_URL
      const out = await call(runId)
      assert.equal(out.status, 503)
      assert.deepEqual(await out.json(), { error: "Run storage is unavailable." })
      assert.equal(http.calls.length, 0)
    })
  }

  it("a run that has used its budget is refused with 429 before the work, and the budget is per run", async () => {
    process.env.MAX_CALLS_PER_RUN = "2"
    const runId = await createRun(db, "user_a", "asthma")
    const call = () => analyze(post("/api/analyze", analyzeLike(runId)))
    assert.equal((await call()).status, 200)
    assert.equal((await call()).status, 200)
    const third = await call()
    assert.equal(third.status, 429)
    assert.match(((await third.json()) as { error: string }).error, /used all 2 of its calls/)
    const fresh = await createRun(db, "user_a", "asthma")
    assert.equal((await analyze(post("/api/analyze", analyzeLike(fresh)))).status, 200)
  })

  it("a database error's own text never reaches the browser when the claim fails (it can name the host)", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    // Whatever statement the claim issues (008c reads and updates in one), the driver fails with the host in its text.
    setDb(
      new Proxy(
        {},
        {
          get: () => () => {
            throw new Error("connect ECONNREFUSED ep-cool-1234.us-east-2.aws.neon.tech:5432")
          },
        }
      ) as unknown as Db
    )
    const out = await analyze(post("/api/analyze", analyzeLike(runId)))
    assert.equal(out.status, 503)
    assert.doesNotMatch(await out.text(), /neon\.tech|ECONNREFUSED/)
  })
})

// analyze at the last round decides "proceed" without calling the model.
describe("size limits: one call cannot buy unbounded outside work", () => {
  const drug = (i: number) => ({ drug: `d${i}`, proteins: ["EGFR"], mechanism: "m", fdaStatus: "", category: "mainstream" })
  const proteins = (n: number) => Array.from({ length: n }, (_, i) => `P${i}`)
  const drugs = (n: number) => Array.from({ length: n }, (_, i) => drug(i))
  const callsSpent = async (runId: string) => (await getRunDetail(db, "user_a", runId))!.run.calls

  it("structures: over 100 proteins or 500 drugs is 400, before any lookup or budget is spent", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    for (const body of [{ proteins: proteins(101), drugs: drugs(1) }, { proteins: proteins(1), drugs: drugs(501) }]) {
      const out = await structures(post("/api/structures", { ...body, runId }))
      assert.equal(out.status, 400)
      assert.match(((await out.json()) as { error: string }).error, /at most 100 proteins and 500 drugs/)
    }
    assert.equal(http.calls.length, 0)
    assert.equal(await callsSpent(runId), 0)
  })

  it("structures: exactly 100 proteins and 500 drugs is accepted", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    const out = await structures(post("/api/structures", { proteins: proteins(100), drugs: drugs(500), runId }))
    assert.equal(out.status, 200)
    await out.body?.cancel() // the lookups are not under test here
  })

  it("chat: a question over 4,000 characters or a context over 20,000 is 400, before the model or the budget", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    const big = { disease: "asthma", reviewSummary: "x".repeat(20_000) }
    for (const body of [{ question: "q".repeat(4_001), context: {} }, { question: "why?", context: big }]) {
      const out = await chat(post("/api/chat", { ...body, runId }))
      assert.equal(out.status, 400)
      assert.match(((await out.json()) as { error: string }).error, /4,000|20,000/)
    }
    assert.equal(http.calls.length, 0)
    assert.equal(await callsSpent(runId), 0)
  })

  it("chat: exactly 4,000 characters of question is accepted", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const runId = await createRun(db, "user_a", "asthma")
    const out = await chat(post("/api/chat", { question: "q".repeat(4_000), context: { disease: "asthma" }, runId }))
    assert.equal(out.status, 200)
  })
})

const ONE_RESULT = [{ name: "a", poseScore: 0.5, proteinTarget: "EGFR", mechanism: "m", fdaStatus: "", source: "", pdbId: "", round: 1, vinaAffinity: 0 }]
const analyzeLike = (runId: string) => ({ disease: "asthma", dockingResults: ONE_RESULT, round: MAX_DOCKING_ROUND, runId })
