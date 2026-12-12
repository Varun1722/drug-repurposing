// 008c: the HTTP boundary of the spend gate: POST /api/runs (estimate and approval), POST /api/runs/{id}/approve,
// POST /api/runs/{id}/cancel, GET /api/runs/{id}/budget, `claimRunCall`'s new refusals through a real paid route
// (chat, paper), Exa's gate, and the docking submit and cancel (4d) against a stub Modal worker over a real socket.
// Real route handlers, Clerk stood in by `_signed-in`, PGlite behind the neon-http stand-in. Failure cases:
// (3) an exhausted budget through a route, (4d), (8) approval, (9) cancel as a boundary, (11) invalid data.
// Written from the contract without reading the implementation.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { GET as dockStatus } from "../app/api/dock/status/route"
import { POST as dockSubmit } from "../app/api/dock/submit/route"
import { POST as approveRoute } from "../app/api/runs/[id]/approve/route"
import { GET as budgetRoute } from "../app/api/runs/[id]/budget/route"
import { POST as cancelRoute } from "../app/api/runs/[id]/cancel/route"
import { POST as chat } from "../app/api/chat/route"
import { POST as paper } from "../app/api/paper/route"
import { POST as startRun } from "../app/api/runs/route"
import { setAuthResolver } from "../lib/auth"
import type { Db } from "../lib/db"
import { getDb, setDb } from "../lib/db"
import { CEILINGS, DOCK_SUBMIT_MICROUSD, estimateRun, estimateSha256, exaReservation } from "../lib/estimates"
import { webSearch } from "../lib/exa"
import { RunStoppedError, errorPayload, toWarning } from "../lib/retry"
import { createDockJob, saveStep } from "../lib/runs"
import { handleStartStage1 } from "../lib/stage1-routes"
import { readSSEStream, StreamError } from "../lib/sse"
import { POST as reviewRoute } from "../app/api/review/route"
import { testRun } from "./_run"
import { candidatesRequest } from "./_stage1-results"
import { cancelRun } from "../lib/spend"
import type { DockingResult } from "../lib/types"
import { startDockWorkerStub, type DockWorkerStub } from "./_dock-worker-stub"
import { mockFetch, res } from "./_fetch"
import { startProviderStub, type ProviderStub } from "./_provider-stub"
import { rowsOf } from "./_stage1-results"
import {
  OTHER_OWNER,
  OWNER,
  captureConsole,
  counters,
  exec,
  glmReservation,
  inRun,
  makeRun,
  newSpendDb,
  reservationsOf,
  rejection,
  runRow,
  useStubProvider,
  type Captured,
  type SpendDb,
} from "./_spend"

let world: SpendDb
let db: Db
let provider: ProviderStub
let restoreEnv: () => void
let log: Captured

before(async () => {
  world = await newSpendDb()
  db = world.db
  provider = await startProviderStub()
})
after(async () => {
  await provider.close()
  await world.close()
})
beforeEach(() => {
  restoreEnv = useStubProvider(provider.url)
  provider.requests.splice(0)
  provider.plan()
  log = captureConsole()
  asUser(OWNER)
})
afterEach(() => {
  provider.release()
  log.restore()
  restoreEnv()
  setDb(db)
  asUser(OWNER)
})

const asUser = (id: string) => setAuthResolver(async () => ({ isAuthenticated: true, userId: id }))
const post = (path: string, body?: unknown) =>
  new Request(`http://t${path}`, { method: "POST", ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) })
const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
const get = (path: string) => new Request(`http://t${path}`)
const json = async (response: Response): Promise<Record<string, unknown>> => response.json()
interface BudgetJson {
  stop: { reason: string; at: string } | null
  status: string
  stages: { step: string; state: string; reason: string | null; artifacts: { runStepId?: string }[] }[]
  spend: { actual_microusd: number }
}
const budgetOf = async (runId: string): Promise<BudgetJson> => (await budgetRoute(get(`/api/runs/${runId}/budget`), ctx(runId))).json()
const HEX64 = /^[0-9a-f]{64}$/

const ZERO = { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 0, tokens: 0, in_flight: 0, overrun_microusd: 0 }
const chatBody = (runId: unknown) => ({ question: "q", context: { disease: "asthma" }, runId })
const callChat = (runId: unknown) => chat(post("/api/chat", chatBody(runId)))

const resultFor = (drug: string, protein: string, score: number): DockingResult => ({
  name: drug,
  proteinTarget: protein,
  poseScore: score,
  cnnAffinity: 5,
  vinaAffinity: -7.5,
  mechanism: "m",
  fdaStatus: "Phase 2",
  source: "pubchem_cid_1",
  pdbId: "1ABC",
  round: 1,
  allPoses: [{ poseScore: score, cnnAffinity: 5, vinaAffinity: -7.5 }],
  stage: "approved",
  category: "mainstream",
})

describe("POST /api/runs: the estimate is written before any paid work, and the researcher's body is strict", () => {
  beforeEach(async () => void (await exec(db, "delete from runs")))

  it("a plain {disease} is a Deep run with its estimate and hash, unapproved: today's flow keeps 1,000,000 tokens and 200 calls", async () => {
    const out = await startRun(post("/api/runs", { disease: "asthma" }))
    assert.equal(out.status, 201)
    const body = await json(out)
    assert.equal(body.mode, "deep")
    assert.equal(body.approved, false)
    assert.match(String(body.estimate_sha256), HEX64)
    const row = await runRow(db, String(body.runId))
    assert.equal(row.mode, "deep")
    assert.equal(row.estimate_sha256, body.estimate_sha256)
    assert.equal(row.estimate_sha256, estimateSha256(estimateRun("deep", "docking_first", process.env)))
    assert.equal(row.approved_at, null)
    assert.deepEqual(row.estimate.ceilings, CEILINGS.deep)
  })

  it("{approve: true} records the approval in the same call (basis request) and fixes the deadline at approval + the mode's deadline", async () => {
    const out = await startRun(post("/api/runs", { disease: "asthma", mode: "fast", approve: true }))
    assert.equal(out.status, 201)
    const body = await json(out)
    assert.equal(body.approved, true)
    assert.equal(body.mode, "fast")
    const row = await runRow(db, String(body.runId))
    assert.equal(row.approval_basis, "request")
    assert.equal(row.approved_estimate_sha256, row.estimate_sha256)
    assert.equal(row.deadline_at.getTime() - row.approved_at.getTime(), CEILINGS.fast.deadlineMs)
  })

  it("an approved run's first paid reserve works without a second approval (the browser flow is one call)", async () => {
    const out = await json(await startRun(post("/api/runs", { disease: "asthma", approve: true })))
    assert.equal((await callChat(out.runId)).status, 200)
  })

  it("(11) a mode that is not fast or deep, an extra field, a non-boolean approve, a non-JSON body: 400, and no run is created", async () => {
    for (const body of [
      { disease: "asthma", mode: "turbo" },
      { disease: "asthma", mode: null },
      { disease: "asthma", extra: 1 },
      { disease: "asthma", approve: "yes" },
      { disease: "asthma", ceiling: 99_999_999 },
      { disease: "asthma", estimate_sha256: "x" },
      "not json",
      [],
    ]) {
      const out = await startRun(post("/api/runs", body))
      assert.equal(out.status, 400, JSON.stringify(body))
    }
    assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from runs`))[0].n), 0)
  })

  it("(11) a body over 2 KiB is refused before it is parsed into a run", async () => {
    const out = await startRun(post("/api/runs", { disease: "asthma", note: "x".repeat(2_100) }))
    assert.ok([400, 413].includes(out.status), String(out.status))
    assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from runs`))[0].n), 0)
  })

  it("a spend ceiling the expected total passes (MAX_SPEND_MICROUSD_PER_RUN) is 422 estimate_exceeds_ceiling, and nothing is created", async () => {
    process.env.MAX_SPEND_MICROUSD_PER_RUN = "1000"
    const out = await startRun(post("/api/runs", { disease: "asthma", approve: true }))
    assert.equal(out.status, 422)
    assert.equal((await json(out)).error, "estimate_exceeds_ceiling")
    assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from runs`))[0].n), 0)
  })

  it("the daily cap still holds (429), and a database that is down is 503 with the fixed message", async () => {
    process.env.MAX_RUNS_PER_DAY = "1"
    assert.equal((await startRun(post("/api/runs", { disease: "one" }))).status, 201)
    assert.equal((await startRun(post("/api/runs", { disease: "two" }))).status, 429)
    delete process.env.MAX_RUNS_PER_DAY
    setDb(null)
    delete process.env.DATABASE_URL
    const down = await startRun(post("/api/runs", { disease: "three" }))
    assert.equal(down.status, 503)
    assert.deepEqual(await down.json(), { error: "Run storage is unavailable." })
  })
})

describe("POST /api/runs/{id}/approve: exactly the stored hash, idempotent, owner only", () => {
  it("approves the stored hash (basis approve_route) and a second call returns 200 with the same deadline", async () => {
    const runId = await makeRun(db, { approve: false })
    const hash = (await runRow(db, runId)).estimate_sha256
    const first = await approveRoute(post(`/api/runs/${runId}/approve`, { estimate_sha256: hash }), ctx(runId))
    assert.equal(first.status, 200)
    const a = await json(first)
    assert.equal(a.runId, runId)
    assert.equal(a.approved, true)
    assert.equal(a.approval_basis, "approve_route")
    assert.ok(a.deadline_at)
    const second = await json(await approveRoute(post(`/api/runs/${runId}/approve`, { estimate_sha256: hash }), ctx(runId)))
    assert.equal(second.deadline_at, a.deadline_at, "a second approval does not move the deadline")
  })

  it("any other hash is 409 estimate_mismatch, the run stays unapproved, and its paid route is still refused", async () => {
    const runId = await makeRun(db, { approve: false })
    const out = await approveRoute(post(`/api/runs/${runId}/approve`, { estimate_sha256: "0".repeat(64) }), ctx(runId))
    assert.equal(out.status, 409)
    assert.equal((await json(out)).error, "estimate_mismatch")
    assert.equal((await runRow(db, runId)).approved_at, null)
    assert.equal((await callChat(runId)).status, 409)
    assert.equal(provider.requests.length, 0)
  })

  it("(11) a bad body is 400: extra key, missing hash, a non-string hash, not JSON", async () => {
    const runId = await makeRun(db, { approve: false })
    const hash = (await runRow(db, runId)).estimate_sha256
    for (const body of [{ estimate_sha256: hash, extra: true }, {}, { estimate_sha256: 5 }, { estimate_sha256: null }, "not json", [hash]]) {
      assert.equal((await approveRoute(post(`/api/runs/${runId}/approve`, body), ctx(runId))).status, 400, JSON.stringify(body))
    }
    assert.equal((await runRow(db, runId)).approved_at, null)
  })

  it("another owner's run, an unknown run and a malformed id are all 404 { error: 'Run not found.' }", async () => {
    const runId = await makeRun(db, { approve: false, owner: OTHER_OWNER })
    const hash = (await runRow(db, runId)).estimate_sha256
    for (const id of [runId, "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", "not-a-uuid"]) {
      const out = await approveRoute(post(`/api/runs/${id}/approve`, { estimate_sha256: hash }), ctx(id))
      assert.equal(out.status, 404, id)
      assert.deepEqual(await out.json(), { error: "Run not found." })
    }
    assert.equal((await runRow(db, runId)).approved_at, null)
  })
})

describe("POST /api/runs/{id}/cancel", () => {
  it("(9) answers 200 with the stop, the status and the time; a second cancel answers 200 with the SAME cancelled_at", async () => {
    const runId = await makeRun(db)
    const first = await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    assert.equal(first.status, 200)
    const a = await json(first)
    assert.equal(a.runId, runId)
    assert.equal(a.status, "cancelled")
    assert.equal(a.stop_reason, "cancelled")
    assert.deepEqual(a.docking, [])
    assert.ok(a.cancelled_at)
    const b = await json(await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId)))
    assert.equal(b.cancelled_at, a.cancelled_at)
    assert.equal((await runRow(db, runId)).status, "cancelled")
  })

  it("(9) another owner's run is 404 and stays running; a finished run is 409 run_finished and changes nothing", async () => {
    const theirs = await makeRun(db, { owner: OTHER_OWNER })
    const out = await cancelRoute(post(`/api/runs/${theirs}/cancel`), ctx(theirs))
    assert.equal(out.status, 404)
    assert.deepEqual(await out.json(), { error: "Run not found." })
    assert.equal((await runRow(db, theirs)).cancelled_at, null)
    for (const status of ["done", "failed"]) {
      const runId = await makeRun(db)
      await exec(db, `update runs set status = '${status}' where id = '${runId}'`)
      const finished = await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
      assert.equal(finished.status, 409, status)
      assert.equal((await json(finished)).error, "run_finished")
      assert.equal((await runRow(db, runId)).cancelled_at, null)
    }
  })

  it("a cancel stops every paid route at once: chat is refused 409 run_cancelled and the provider sees nothing; the cancel itself is not an error", async () => {
    const runId = await makeRun(db)
    await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    const out = await callChat(runId)
    assert.equal(out.status, 409)
    assert.equal((await json(out)).error, "run_cancelled")
    assert.equal(provider.requests.length, 0)
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [], "a cancelled run's refusal is not reported")
  })
})

describe("GET /api/runs/{id}/budget: the partial result, from Postgres only", () => {
  it("is the RunBudget JSON: the estimate and hash, the approval, the ceilings, the stages, the spend, the reservations", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    const http = mockFetch({})
    try {
      const out = await budgetRoute(get(`/api/runs/${runId}/budget`), ctx(runId))
      assert.equal(out.status, 200)
      const b = await json(out)
      assert.equal(http.calls.length, 0, "no provider call")
      assert.equal(b.runId, runId)
      assert.equal(b.mode, "fast")
      assert.equal(b.status, "running")
      assert.equal(b.stop, null)
      assert.match(String(b.estimate_sha256), HEX64)
      assert.ok(b.estimate && b.approval && b.ceilings && b.deadline_at && Array.isArray(b.stages))
      assert.deepEqual(b.reservations, { reserved: 0, dispatched: 0, settled: 0, released: 0 })
    } finally {
      http.restore()
    }
  })

  it("another owner's run is 404 { error: 'Run not found.' }", async () => {
    const runId = await makeRun(db, { owner: OTHER_OWNER })
    const out = await budgetRoute(get(`/api/runs/${runId}/budget`), ctx(runId))
    assert.equal(out.status, 404)
    assert.deepEqual(await out.json(), { error: "Run not found." })
  })

  it("(3) after an exhausted budget: the stop reason, the completed step KEPT with its artifact, the unstarted ones listed with the reason, and the provider's request count frozen", async () => {
    const runId = await makeRun(db)
    await saveStep(db, runId, { step: "review", output: { reviewMd: "kept" } })
    const R = glmReservation("x", "y")
    process.env.MAX_TOKENS_PER_RUN = String(R.tokens - 1)
    const first = await callChat(runId)
    assert.equal(first.status, 429)
    const refusal = await json(first)
    assert.equal(refusal.reason, "budget_exhausted")
    // every later route call and LLM call is refused, and the stub count stays where the stop left it
    for (let i = 0; i < 3; i++) assert.equal((await callChat(runId)).status, 429)
    assert.equal(provider.requests.length, 0)
    const b = await budgetOf(runId)
    assert.equal(b.stop?.reason, "budget_exhausted")
    const stages = b.stages
    const review = stages.find((s) => s.step === "review")!
    assert.equal(review.state, "completed", "what already finished stays")
    assert.ok(review.artifacts.some((a) => a.runStepId))
    const unstarted = stages.filter((s) => s.step !== "review" && s.state === "not_started")
    assert.ok(unstarted.length > 0)
    for (const s of unstarted) assert.equal(s.reason, "budget_exhausted", s.step)
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [], "a limit the researcher approved is not an error")
  })

  it("after a cancel the completed step is still there and every other stage says cancelled", async () => {
    const runId = await makeRun(db)
    await saveStep(db, runId, { step: "review", output: { reviewMd: "kept" } })
    await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    const b = await budgetOf(runId)
    assert.equal(b.status, "cancelled")
    const stages = b.stages
    assert.equal(stages.find((s) => s.step === "review")?.state, "completed")
    for (const s of stages.filter((s) => s.step !== "review")) {
      assert.equal(s.state, "not_started", s.step)
      assert.equal(s.reason, "cancelled", s.step)
    }
  })

  it("a saved step cannot flip a cancelled run back to running (cancelled is final)", async () => {
    const runId = await makeRun(db)
    await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    await saveStep(db, runId, { step: "paper", output: {} })
    assert.equal((await runRow(db, runId)).status, "cancelled")
  })
})

describe("claimRunCall through a paid route: refused before any work", () => {
  it("(8) an unapproved run is 409 approval_required, the provider sees nothing, and no call is spent", async () => {
    const runId = await makeRun(db, { approve: false })
    const out = await callChat(runId)
    assert.equal(out.status, 409)
    assert.equal((await json(out)).error, "approval_required")
    assert.equal(provider.requests.length, 0)
    assert.equal((await runRow(db, runId)).calls, 0)
  })

  it("(8) a run with no estimate (created before migration 0012) answers approval_required: start a new run", async () => {
    const runId = await makeRun(db)
    await exec(db, `update runs set estimate = null, estimate_sha256 = null, approved_estimate_sha256 = null, approved_at = null, approval_basis = null, deadline_at = null where id = '${runId}'`)
    const out = await callChat(runId)
    assert.equal(out.status, 409)
    assert.equal((await json(out)).error, "approval_required")
    assert.equal(provider.requests.length, 0)
  })

  it("(7) after the deadline: 429, the provider sees nothing", async () => {
    const runId = await makeRun(db)
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)
    const out = await callChat(runId)
    assert.equal(out.status, 429)
    assert.equal(provider.requests.length, 0)
  })

  it("a Fast run may chat and may not run a Deep-only step: paper is 403 mode_forbids with no call spent and no outside call", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    const forbidden = await paper(post("/api/paper", { reviewMd: "r", resultsMd: "r", runId }))
    assert.equal(forbidden.status, 403)
    assert.deepEqual(await forbidden.json(), { error: "mode_forbids" })
    assert.equal((await runRow(db, runId)).calls, 0)
    assert.equal(provider.requests.length, 0)
    assert.equal((await callChat(runId)).status, 200, "chat is allowed in both modes")
  })

  it("claimRunCall never reads or writes `tokens`: after one chat the run's tokens are exactly the reply's usage, charged once by the ledger", async () => {
    provider.plan({ kind: "reply", content: "answer", usage: { prompt_tokens: 40, completion_tokens: 20, total_tokens: 60 } })
    const runId = await makeRun(db)
    assert.equal((await callChat(runId)).status, 200)
    assert.equal((await runRow(db, runId)).tokens, 60)
    assert.equal((await runRow(db, runId)).calls, 1)
  })
})

describe("Exa: one search is one reserved, dispatched, estimated charge", () => {
  let http: ReturnType<typeof mockFetch>
  beforeEach(() => {
    process.env.EXA_API_KEY = "exa-test-key"
    http = mockFetch({ "api.exa.ai": res(200, { results: [{ title: "t", url: "https://e.test", text: "x" }] }) })
  })
  afterEach(() => {
    http.restore()
    delete process.env.EXA_API_KEY
  })

  it("charges exaReservation(numResults) as `estimated`, tokens 0 (Exa reports no per-request cost: the charge is the reservation itself)", async () => {
    const runId = await makeRun(db)
    await inRun(runId, () => webSearch("q", 10))
    await inRun(runId, () => webSearch("q", 25))
    const rows = await reservationsOf(db, runId)
    assert.deepEqual(rows.map((r) => [r.kind, r.basis, r.actual_microusd, r.actual_tokens ?? 0]).sort(), [
      ["exa", "estimated", exaReservation(10), 0],
      ["exa", "estimated", exaReservation(25), 0],
    ].sort())
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: exaReservation(10) + exaReservation(25) })
  })

  it("a cancelled run, an exhausted budget and an unapproved run each refuse the search with a stop and send nothing", async () => {
    const cancelled = await makeRun(db)
    await cancelRun(db, OWNER, cancelled)
    const error = await rejection(() => inRun(cancelled, () => webSearch("q", 10)))
    assert.ok(error instanceof RunStoppedError && error.reason === "cancelled", String(error))
    const unapproved = await makeRun(db, { approve: false })
    const e2 = await rejection(() => inRun(unapproved, () => webSearch("q", 10)))
    assert.ok(e2 instanceof RunStoppedError && e2.reason === "approval_required", String(e2))
    const poor = await makeRun(db)
    process.env.MAX_SPEND_MICROUSD_PER_RUN = String(exaReservation(10) - 1)
    const e3 = await rejection(() => inRun(poor, () => webSearch("q", 10)))
    assert.ok(e3 instanceof RunStoppedError && e3.reason === "budget_exhausted", String(e3))
    assert.equal(http.calls.length, 0)
  })

  it("no run in context: no gate and no ledger row, as today", async () => {
    const runId = await makeRun(db)
    assert.equal((await webSearch("q", 5)).length, 1)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })
})

describe("docking: submit reserves, cancel stops (4d)", () => {
  let jobCounter = 0
  let worker: DockWorkerStub
  const target = { protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }
  beforeEach(async () => {
    worker = await startDockWorkerStub(`job-${++jobCounter}`)
    process.env.GNINA_JOB_API_URL = worker.url
  })
  afterEach(async () => {
    delete process.env.GNINA_JOB_API_URL
    await worker.close()
  })

  const submit = (runId: string) => dockSubmit(post("/api/dock/submit", { targets: [target], runId }))
  const dockRows = (runId: string) => rowsOf<{ job_id: string; status: string; remote_cancel: string | null }>(db, sql`select job_id, status, remote_cancel from dock_jobs where run_id = ${runId}`)
  const savedResults = async (runId: string) => Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from docking_results where run_id = ${runId}`))[0].n)

  /** A run with a `running` docking job that already has two finished targets. */
  async function runningJob() {
    const runId = await makeRun(db)
    const out = await submit(runId)
    assert.equal(out.status, 200)
    assert.deepEqual(await out.json(), { jobId: worker.jobId })
    worker.events.push(
      { type: "target_complete", protein: "EGFR", results: [resultFor("metformin", "EGFR", 0.9)] },
      { type: "target_complete", protein: "KRAS", results: [resultFor("aspirin", "KRAS", 0.7)] }
    )
    return runId
  }

  it("a docking submit reserves its worst case (1,070,000 µUSD, tokens 0, kind dock) and settles `estimated` after the worker answers", async () => {
    const runId = await makeRun(db)
    assert.equal((await submit(runId)).status, 200)
    const [r] = await reservationsOf(db, runId)
    assert.equal(r.kind, "dock")
    assert.match(r.key, /^dock:1:/)
    assert.equal(r.estimate_microusd, DOCK_SUBMIT_MICROUSD)
    assert.equal(r.estimate_tokens, 0)
    assert.equal(r.state, "settled")
    assert.equal(r.basis, "estimated", "Modal reports no per-request cost: not a measurement")
    assert.equal(r.actual_microusd, DOCK_SUBMIT_MICROUSD)
    assert.equal((await runRow(db, runId)).in_flight, 0, "docking is not counted in in_flight")
  })

  it("(8)/(7)/(3) a cancelled, unapproved or over-budget run sends no submit to the worker", async () => {
    const cancelled = await makeRun(db)
    await cancelRun(db, OWNER, cancelled)
    assert.equal((await submit(cancelled)).status, 409)
    const unapproved = await makeRun(db, { approve: false })
    assert.equal((await submit(unapproved)).status, 409)
    const poor = await makeRun(db)
    process.env.MAX_SPEND_MICROUSD_PER_RUN = String(DOCK_SUBMIT_MICROUSD - 1)
    assert.equal((await submit(poor)).status, 429)
    delete process.env.MAX_SPEND_MICROUSD_PER_RUN
    const late = await makeRun(db)
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${late}'`)
    assert.equal((await submit(late)).status, 429)
    assert.equal(worker.count("POST", "/submit"), 0, "the worker's ledger holds no job")
  })

  it("a fifth docking submit on a Deep run is 429 { error: 'dock_limit' } and the worker is not asked; the run is not stopped", async () => {
    const runId = await makeRun(db)
    for (let i = 0; i < 4; i++) assert.equal((await submit(runId)).status, 200, `submit ${i + 1}`)
    const fifth = await submit(runId)
    assert.equal(fifth.status, 429)
    assert.deepEqual(await fifth.json(), { error: "dock_limit" })
    assert.equal(worker.count("POST", "/submit"), 4)
    assert.equal((await runRow(db, runId)).stop_reason, null, "reaching the docking cap is not a stop of the run")
    assert.equal((await callChat(runId)).status, 200, "the run's other work goes on")
  })

  it("a Fast run does no docking: 403 mode_forbids and nothing is sent", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    const out = await submit(runId)
    assert.equal(out.status, 403)
    assert.deepEqual(await out.json(), { error: "mode_forbids" })
    assert.equal(worker.count("POST", "/submit"), 0)
  })

  it("a cancel of a run with a running docking job: both finished targets are saved, the worker's cancel is called once, the row ends cancelled with remote_cancel cancelled, and no later poll saves anything", async () => {
    const runId = await runningJob()
    const out = await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    assert.equal(out.status, 200)
    const body = await json(out)
    assert.deepEqual(body.docking, [{ jobId: worker.jobId, remote_cancel: "cancelled" }])
    assert.equal(worker.count("POST", `/cancel/${worker.jobId}`), 1, "the worker is asked once")
    assert.equal(await savedResults(runId), 2, "every finished target is kept")
    assert.deepEqual(await dockRows(runId), [{ job_id: worker.jobId, status: "cancelled", remote_cancel: "cancelled" }])
    // the web side stops polling and saving: results that arrive later are not saved, and the job stays cancelled
    worker.events.push({ type: "complete", allResults: [resultFor("metformin", "EGFR", 0.9), resultFor("aspirin", "KRAS", 0.7), resultFor("late", "EGFR", 0.5)] })
    worker.done = true
    await dockStatus(get(`/api/dock/status?jobId=${worker.jobId}&since=0`))
    assert.equal(await savedResults(runId), 2, "nothing saved after the cancel")
    assert.equal((await dockRows(runId))[0].status, "cancelled")
    // a second cancel is the same answer and asks the worker nothing more
    const again = await json(await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId)))
    assert.equal(again.cancelled_at, body.cancelled_at)
    assert.equal(worker.count("POST", `/cancel/${worker.jobId}`), 1)
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [], "nothing is reported as an error")
    const budget = await budgetOf(runId)
    assert.equal(budget.spend.actual_microusd, DOCK_SUBMIT_MICROUSD, "charged at its reservation: the upper bound")
  })

  it("a worker without /cancel (404): the row ends cancelled with remote_cancel unavailable, the finished targets are still saved, the reservation stays charged at its estimate, nothing is reported", async () => {
    const runId = await runningJob()
    worker.cancelStatus = 404
    const out = await json(await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId)))
    assert.deepEqual(out.docking, [{ jobId: worker.jobId, remote_cancel: "unavailable" }])
    assert.equal(await savedResults(runId), 2)
    assert.deepEqual(await dockRows(runId), [{ job_id: worker.jobId, status: "cancelled", remote_cancel: "unavailable" }])
    const [r] = await reservationsOf(db, runId)
    assert.equal(r.state, "settled")
    assert.equal(r.actual_microusd, DOCK_SUBMIT_MICROUSD)
    assert.equal(worker.count("POST", `/cancel/${worker.jobId}`), 1, "one call, no retry")
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [])
  })

  it("a worker that answers 500: remote_cancel failed, still cancelled on our side, the targets kept, one call, no retry", async () => {
    const runId = await runningJob()
    worker.cancelStatus = 500
    const out = await json(await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId)))
    assert.deepEqual(out.docking, [{ jobId: worker.jobId, remote_cancel: "failed" }])
    assert.deepEqual(await dockRows(runId), [{ job_id: worker.jobId, status: "cancelled", remote_cancel: "failed" }])
    assert.equal(await savedResults(runId), 2)
    assert.equal(worker.count("POST", `/cancel/${worker.jobId}`), 1, "a cancel is one call, never retried")
  })

  it("a docking job that already finished is not cancelled again: only `running` jobs are asked", async () => {
    const runId = await makeRun(db)
    await createDockJob(db, runId, "job-done", 1)
    await exec(db, `update dock_jobs set status = 'done', finished_at = now() where job_id = 'job-done'`)
    const out = await json(await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId)))
    assert.deepEqual(out.docking, [])
    assert.equal(worker.count("POST", "/cancel"), 0)
    assert.equal((await dockRows(runId))[0].status, "done")
  })

  it("another owner's cancel never reaches the worker", async () => {
    const runId = await runningJob()
    asUser(OTHER_OWNER)
    assert.equal((await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))).status, 404)
    assert.equal(worker.count("POST", "/cancel"), 0)
    assert.equal((await dockRows(runId))[0].status, "running")
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// 008c review round (local://008c-fixes.md): A8, A9, A13, B3, B4, B5, B6, B9.

describe("A9: the stage 1 start route refuses a cancelled, stopped or unapproved run before any event is sent", () => {
  const start = async (runId: string, sent: unknown[]) =>
    handleStartStage1({ db, inFlightMax: 4, send: async (e) => void sent.push(e) }, OWNER, runId, JSON.stringify({ kind: "candidates", request: candidatesRequest() }))

  it("a cancelled run POSTed five times sends zero events and answers 409 run_cancelled each time", async () => {
    const runId = await makeRun(db)
    await cancelRun(db, OWNER, runId)
    const sent: unknown[] = []
    for (let i = 0; i < 5; i++) {
      const out = await start(runId, sent)
      assert.equal(out.status, 409)
      assert.deepEqual(out.body, { error: "run_cancelled" })
    }
    assert.equal(sent.length, 0)
  })

  it("an unapproved run sends zero events and answers 409 approval_required", async () => {
    const runId = await makeRun(db, { approve: false })
    const sent: unknown[] = []
    const out = await start(runId, sent)
    assert.equal(out.status, 409)
    assert.deepEqual(out.body, { error: "approval_required" })
    assert.equal(sent.length, 0)
  })

  it("a run stopped by its budget or its deadline answers 429 and sends zero events", async () => {
    const sent: unknown[] = []
    const budget = await makeRun(db)
    await exec(db, `update runs set stop_reason = 'budget_exhausted', stopped_at = now() where id = '${budget}'`)
    assert.equal((await start(budget, sent)).status, 429)
    const late = await makeRun(db)
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${late}'`)
    assert.equal((await start(late, sent)).status, 429)
    assert.equal(sent.length, 0)
  })

  it("an approved running run still answers 202 and sends exactly one event", async () => {
    const runId = await makeRun(db)
    const sent: unknown[] = []
    assert.equal((await start(runId, sent)).status, 202)
    assert.equal(sent.length, 1)
  })
})

describe("A13: the run routes' body caps limit memory, not only parsing", () => {
  /** A request whose body is a valid JSON object padded with whitespace; counts the bytes the route pulled. */
  function padded(head: string, chunkBytes: number, chunksMax: number) {
    const pulled = { bytes: 0 }
    let sent = 0
    const enc = new TextEncoder()
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          if (sent === 0) {
            controller.enqueue(enc.encode(head))
            pulled.bytes += head.length
          } else if (sent <= chunksMax) {
            controller.enqueue(enc.encode(" ".repeat(chunkBytes)))
            pulled.bytes += chunkBytes
          } else {
            controller.enqueue(enc.encode("}"))
            controller.close()
          }
          sent++
        },
      },
      { highWaterMark: 0 }
    )
    return { body, pulled }
  }
  const request = (path: string, body: ReadableStream<Uint8Array>) =>
    new Request(`http://t${path}`, { method: "POST", body, duplex: "half" } as RequestInit)

  it("POST /api/runs: a valid body padded with whitespace past 2 KiB is refused (400 or 413) after reading at most the cap plus a chunk or two", async () => {
    const { body, pulled } = padded('{"disease":"asthma"', 1_024, 20_000) // 20 MB if read in full
    const out = await startRun(request("/api/runs", body))
    assert.ok([400, 413].includes(out.status), String(out.status))
    assert.ok(pulled.bytes <= 2_048 + 4 * 1_024, `the route pulled ${pulled.bytes} bytes before refusing`)
    assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from runs where disease = 'asthma' and owner_id = ${OWNER} and created_at > now() - interval '5 seconds'`))[0].n), 0, "no run was created from the padded body")
  })

  it("POST /api/runs/{id}/approve: the 512-byte cap the same way", async () => {
    const runId = await makeRun(db, { approve: false })
    const hash = (await runRow(db, runId)).estimate_sha256
    const { body, pulled } = padded(`{"estimate_sha256":"${hash}"`, 256, 40_000)
    const out = await approveRoute(request(`/api/runs/${runId}/approve`, body), ctx(runId))
    assert.ok([400, 413].includes(out.status), String(out.status))
    assert.ok(pulled.bytes <= 512 + 4 * 256 + 100, `the route pulled ${pulled.bytes} bytes before refusing`)
    assert.equal((await runRow(db, runId)).approved_at, null)
  })
})

describe("B4: malformed run ids and non-hex hashes", () => {
  it("a malformed id on the cancel and budget routes is the same 404 body as a missing run, never a 503", async () => {
    for (const id of ["not-a-uuid", "", "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5", "x".repeat(200)]) {
      const cancel = await cancelRoute(post(`/api/runs/${id}/cancel`), ctx(id))
      const budget = await budgetRoute(get(`/api/runs/${id}/budget`), ctx(id))
      for (const out of [cancel, budget]) {
        assert.equal(out.status, 404, JSON.stringify(id))
        assert.deepEqual(await out.json(), { error: "Run not found." })
      }
    }
    const missing = "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b"
    assert.equal((await cancelRoute(post(`/api/runs/${missing}/cancel`), ctx(missing))).status, 404)
  })

  it("an approve body whose hash is 64 characters but not hex is 400, and approves nothing", async () => {
    const runId = await makeRun(db, { approve: false })
    for (const bad of ["g".repeat(64), "z".repeat(64), `${"0".repeat(63)}-`, "0".repeat(63), "0".repeat(65)]) {
      const out = await approveRoute(post(`/api/runs/${runId}/approve`, { estimate_sha256: bad }), ctx(runId))
      assert.equal(out.status, 400, bad)
    }
    assert.equal((await runRow(db, runId)).approved_at, null)
  })
})

describe("B6: claimRunCall's refusals do not move the route-call counter", () => {
  const refused = async (setup: (runId: string) => Promise<void>, status: number, error?: string, approve = true) => {
    const runId = await makeRun(db, { approve })
    await setup(runId)
    const out = await callChat(runId)
    assert.equal(out.status, status)
    if (error) assert.equal((await json(out)).error, error)
    assert.equal((await runRow(db, runId)).calls, 0, "a refused claim must not spend a call")
    assert.equal(provider.requests.length, 0)
  }
  it("a cancelled run", () => refused(async (id) => void (await cancelRun(db, OWNER, id)), 409, "run_cancelled"))
  it("a run past its deadline", () => refused((id) => exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${id}'`).then(() => undefined), 429))
  it("a run with a budget stop", () => refused((id) => exec(db, `update runs set stop_reason = 'budget_exhausted', stopped_at = now() where id = '${id}'`).then(() => undefined), 429))
  it("a run with an overrun stop", () => refused((id) => exec(db, `update runs set stop_reason = 'overrun', stopped_at = now() where id = '${id}'`).then(() => undefined), 429))
  it("a run with no approval", () => refused(async () => {}, 409, "approval_required", false))
  it("a run that has used all its route calls: 429 and the counter stays at its maximum", async () => {
    process.env.MAX_CALLS_PER_RUN = "1"
    const runId = await makeRun(db)
    assert.equal((await callChat(runId)).status, 200)
    assert.equal((await callChat(runId)).status, 429)
    assert.equal((await runRow(db, runId)).calls, 1)
  })
})

describe("B6/B13: every stop reason maps to a status and a safe message", () => {
  const REASONS = [
    ["cancelled", 409],
    ["budget_exhausted", 429],
    ["deadline", 429],
    ["approval_required", 429],
    ["overrun", 429],
  ] as const
  for (const [reason, status] of REASONS) {
    it(`${reason}: status ${status}, a short message with no path, host or key, and errorPayload and toWarning carry it`, () => {
      const error = new RunStoppedError(reason as never)
      assert.equal(error.status, status)
      assert.equal(error.reason, reason)
      const payload = errorPayload(error)
      assert.equal(payload.status, status)
      const body: Record<string, unknown> = payload.body
      assert.equal(body.reason, reason)
      const text = String(body.error)
      assert.ok(text.length > 0 && text.length < 200, text)
      assert.doesNotMatch(text, /https?:|\/|\\|127\.0\.0\.1|localhost|sk-|api[_-]?key|bearer|\.ts\b|node_modules/i)
      const warning = toWarning(error)
      assert.notEqual(warning.kind, "unexpected", "a stop is not an unexpected failure")
      assert.doesNotMatch(warning.message, /https?:|node_modules|\.ts\b/i)
    })
  }
})

describe("A8: a docking submit racing a cancel, and a cancel of several jobs", () => {
  let worker: DockWorkerStub
  let counter = 0
  const target = { protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }
  beforeEach(async () => {
    worker = await startDockWorkerStub(`race-${++counter}`)
    process.env.GNINA_JOB_API_URL = worker.url
  })
  afterEach(async () => {
    delete process.env.GNINA_JOB_API_URL
    await worker.close()
  })
  const rows = (runId: string) => rowsOf<{ job_id: string; status: string; remote_cancel: string | null }>(db, sql`select job_id, status, remote_cancel from dock_jobs where run_id = ${runId} order by job_id`)

  it("a cancel committed while the worker answers the submit: the worker gets exactly one cancel for that job, the row ends cancelled, the answer is 409 run_cancelled", async () => {
    const runId = await makeRun(db)
    worker.onSubmit = async () => void (await cancelRun(db, OWNER, runId))
    const out = await dockSubmit(post("/api/dock/submit", { targets: [target], runId }))
    assert.equal(out.status, 409)
    assert.deepEqual(await out.json(), { error: "run_cancelled" })
    assert.equal(worker.count("POST", "/submit"), 1)
    assert.equal(worker.count("POST", `/cancel/${worker.jobId}`), 1, "the job the cancel could not see is cancelled by the submit route")
    assert.deepEqual(await rows(runId), [{ job_id: worker.jobId, status: "cancelled", remote_cancel: "cancelled" }])
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [])
  })

  it("four running jobs on a worker that takes 5 s per cancel: the cancel route answers in under 15 s, cancelling in parallel but never more than four at once", async () => {
    const runId = await makeRun(db)
    const ids = ["a", "b", "c", "d"].map((x) => `${worker.jobId}-${x}`)
    for (const id of ids) await createDockJob(db, runId, id, 1)
    worker.cancelDelayMs = 5_000
    const t0 = Date.now()
    const out = await cancelRoute(post(`/api/runs/${runId}/cancel`), ctx(runId))
    const took = Date.now() - t0
    assert.equal(out.status, 200)
    assert.ok(took < 15_000, `the cancel took ${took} ms`)
    assert.ok(worker.cancelsInFlightMax >= 2 && worker.cancelsInFlightMax <= 4, `cancels in flight at most: ${worker.cancelsInFlightMax}`)
    const body = await json(out)
    assert.equal((body.docking as unknown[]).length, 4)
    assert.deepEqual((await rows(runId)).map((r) => r.status), ["cancelled", "cancelled", "cancelled", "cancelled"])
  })
})

describe("B9: a docking submit that fails leaves no open reservation; B5: the dock key's round is a safe integer", () => {
  let worker: DockWorkerStub
  let counter = 0
  const target = { protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }
  beforeEach(async () => {
    worker = await startDockWorkerStub(`pay-${++counter}`)
    process.env.GNINA_JOB_API_URL = worker.url
  })
  afterEach(async () => {
    delete process.env.GNINA_JOB_API_URL
    await worker.close()
  })

  it("a worker that answers 500: the route fails, and no reservation stays reserved or dispatched; in_flight is 0", async () => {
    const runId = await makeRun(db)
    worker.submitStatus = 500
    const out = await dockSubmit(post("/api/dock/submit", { targets: [target], runId }))
    assert.ok(out.status >= 400)
    const open = (await reservationsOf(db, runId)).filter((r) => r.state === "reserved" || r.state === "dispatched")
    assert.deepEqual(open, [])
    assert.equal((await runRow(db, runId)).reserved_microusd, 0)
  })

  it("a client-sent round that is a float, negative, huge or text becomes a safe integer in the key, or a 400: never exponent notation", async () => {
    for (const round of [1.5, -3, 0, 1e21, 2 ** 53, Number.MAX_VALUE, "2", "abc", null]) {
      const runId = await makeRun(db)
      const out = await dockSubmit(post("/api/dock/submit", { targets: [target], runId, round }))
      assert.ok(out.status === 400 || out.status === 200, `${String(round)}: ${out.status}`)
      for (const r of await reservationsOf(db, runId)) {
        const m = /^dock:(-?\d+):(\d+)$/.exec(r.key)
        assert.ok(m, `key ${r.key} for round ${String(round)}`)
        assert.ok(Number.isSafeInteger(Number(m[1])) && Number.isSafeInteger(Number(m[2])), r.key)
      }
    }
  })
})

describe("B3: a stop in the middle of the review route is a stop: not saved as a failed step, not reported", () => {
  let run: Awaited<ReturnType<typeof testRun>>
  let http: ReturnType<typeof mockFetch>
  beforeEach(async () => {
    process.env.OPENAI_API_KEY = "test-key"
    delete process.env.LLM_PROVIDER
    delete process.env.MAX_TOKENS_PER_RUN
    run = await testRun()
    http = mockFetch({
      "eutils.ncbi.nlm.nih.gov": res(200, { esearchresult: { idlist: [] } }),
      "api.exa.ai": res(200, { results: [] }),
      "pubchem.ncbi.nlm.nih.gov": res(404),
      "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "x" } }], usage: { total_tokens: 5, prompt_tokens: 2, completion_tokens: 3 } }),
    })
    asUser(OWNER)
  })
  afterEach(async () => {
    http.restore()
    delete process.env.MAX_TOKENS_PER_RUN
    delete process.env.EXA_API_KEY
    await run.close()
    setDb(db)
  })

  it("the first model call cannot be reserved (budget): the stream ends with an error event and no complete; no failed review step; nothing passed to reportError; no model request", async () => {
    process.env.EXA_API_KEY = "exa-test-key"
    process.env.MAX_TOKENS_PER_RUN = "1000"
    const response = await reviewRoute(new Request("http://t/api/review", { method: "POST", body: JSON.stringify({ disease: "test disease", runId: run.runId }) }))
    const types: string[] = []
    if (response.headers.get("content-type")?.includes("event-stream")) {
      await readSSEStream(response, (e) => void types.push(String(e.type)), "review").catch((e: unknown) => {
        assert.ok(e instanceof StreamError, String(e))
      })
    } else {
      assert.ok([409, 429].includes(response.status), String(response.status))
    }
    assert.ok(!types.includes("complete"), `the review completed: ${types.join(",")}`)
    assert.equal(http.count("api.openai.com"), 0, "no model request was sent")
    const steps = await rowsOf<{ step: string; status: string }>(getDb(), sql`select step, status from run_steps where run_id = ${run.runId}`)
    assert.deepEqual(steps.filter((s) => s.status === "failed"), [], "a stop is not saved as a failed step")
    for (const c of log.calls) assert.ok(!c.args.some((a) => a instanceof RunStoppedError), "a stop was passed to the logger (reportError)")
    assert.deepEqual(log.calls.filter((c) => c.level === "error"), [])
  })
})
