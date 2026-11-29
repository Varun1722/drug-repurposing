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
import { createDockJob, createRun, getRunDetail } from "../lib/runs"
import { readSSEStream } from "../lib/sse"
import type { DockingResult } from "../lib/types"
import { newTestDb } from "./_db"
import { instantTimers, mockFetch, res } from "./_fetch"

let db: Db
let close: () => Promise<void>
let http: ReturnType<typeof mockFetch>
let timers: ReturnType<typeof instantTimers>
const env = ["OPENAI_API_KEY", "GNINA_JOB_API_URL", "DATABASE_URL", "MAX_RUNS_PER_DAY"] as const
const savedEnv = Object.fromEntries(env.map((k) => [k, process.env[k]]))

before(async () => void ({ db, close } = await newTestDb()))
after(() => close())
beforeEach(async () => {
  const { runs } = await import("../lib/db-schema")
  await db.delete(runs)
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
    dockingResults: [{ name: "a", confidenceScore: 0.5, proteinTarget: "EGFR", mechanism: "m", fdaStatus: "", source: "", pdbId: "", round: 1, confidenceRaw: 0 }],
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

  it("analyze: another user's run id is not written; the result still comes back with a warning", async () => {
    const theirs = await createRun(db, "user_b", "gout")
    const out = await analyze(post("/api/analyze", analyzeBody(theirs)))
    const body = (await out.json()) as { action: string; warnings: Saved }
    assert.equal(body.action, "proceed")
    assert.equal(body.warnings[0].source, "database")
    assert.equal((await stepsOf("user_b", theirs)).length, 0)
  })

  it("analyze: no run id means nothing saved and no warning; a malformed one is a warning", async () => {
    const none = (await (await analyze(post("/api/analyze", analyzeBody()))).json()) as { warnings?: unknown }
    assert.equal(none.warnings, undefined)
    const bad = (await (await analyze(post("/api/analyze", analyzeBody("not-a-uuid")))).json()) as { warnings: Saved }
    assert.equal(bad.warnings[0].source, "database")
  })

  it("analyze: a database that is down costs the user a warning, not the result", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    setDb(null)
    delete process.env.DATABASE_URL
    const out = await analyze(post("/api/analyze", analyzeBody(runId)))
    assert.equal(out.status, 200)
    const body = (await out.json()) as { action: string; warnings: Saved }
    assert.equal(body.action, "proceed")
    assert.deepEqual(body.warnings.map((w) => [w.source, w.kind]), [["database", "not_configured"]])
  })

  it("analyze: a database error's own text never reaches the browser (it can name the host)", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    setDb({
      select() {
        throw new Error("connect ECONNREFUSED ep-cool-1234.us-east-2.aws.neon.tech:5432")
      },
    } as unknown as Db)
    const body = (await (await analyze(post("/api/analyze", analyzeBody(runId)))).json()) as {
      warnings: { kind: string; message: string }[]
    }
    assert.deepEqual(body.warnings.map((w) => w.kind), ["unexpected"])
    assert.equal(body.warnings[0].message, "Run storage is temporarily unavailable.")
    assert.doesNotMatch(JSON.stringify(body), /neon\.tech|ECONNREFUSED/)
  })

  it("chat: saves the question and the answer, in that order", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "metformin" } }] }) })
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
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "text" } }] }) })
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
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "text" } }] }) })
    const runId = await createRun(db, "user_a", "asthma")
    const result: DockingResult = {
      name: "a", confidenceScore: 0.5, confidenceRaw: -7, mechanism: "m", fdaStatus: "", source: "", proteinTarget: "EGFR", pdbId: "1ABC", round: 1, stage: "approved", category: "mainstream",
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

    http.restore()
    http = network()
    const other = await createRun(db, "user_b", "gout") // not user_a's
    const refused = await run(other)
    assert.equal(refused.targets.length, 1, "the structures still come back")
    assert.equal(refused.warnings[0].source, "database")
    assert.equal((await stepsOf("user_b", other)).length, 0)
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
      name: `drug${i}`, confidenceScore: 0.1 * (i + 1), confidenceRaw: -7, mechanism: "m", fdaStatus: "", source: "s", proteinTarget: "EGFR", pdbId: "1ABC", round: 1, allPoses: [], stage: "approved",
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

  it("submit: a run that is not the caller's is a warning, and the job is already running", async () => {
    http.restore()
    http = mockFetch({ "gnina.test/submit": res(200, { jobId: "job-1" }) })
    const theirs = await createRun(db, "user_b", "gout")
    const out = await dockSubmit(post("/api/dock/submit", { targets: [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }], runId: theirs }))
    const body = (await out.json()) as { jobId: string; warnings: Saved }
    assert.equal(body.jobId, "job-1")
    assert.equal(body.warnings[0].source, "database")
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

  it("status: another user polling the job saves nothing into the run", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await createDockJob(db, runId, "job-1", 1)
    http.restore()
    http = modal([complete(2)])
    const out = await poll("user_b")
    assert.equal(out.status, 200)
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

  it("status: a job nobody saved a row for (no run) just passes through", async () => {
    http.restore()
    http = modal([complete(2)])
    const out = await poll()
    assert.equal(out.status, 200)
    assert.equal(((await out.json()) as { warnings?: unknown }).warnings, undefined)
  })
})
