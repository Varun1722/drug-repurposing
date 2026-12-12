// 010c1, the `disease_dossier` plan (Estimate and spend; D9): estimateRun(mode, plan), stepsFor(mode, plan), the plan
// stored in the run's estimate by POST /api/runs, claimRunCall's step_not_in_plan, and getRunBudget over the new
// stages. A docking_first estimate is pinned to the bytes and hashes the estimate produced before this change
// (computed from HEAD's lib/estimates.ts on 2026-12-11 and written out here). Written from the slice contract by an
// independent author.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { POST as dockSubmit } from "../app/api/dock/submit/route"
import { POST as startRun } from "../app/api/runs/route"
import { AssertionError } from "../lib/assert"
import type { Db } from "../lib/db"
import {
  CEILINGS,
  DEEP_STEPS,
  DOSSIER_CTGOV_ATTEMPTS_MAX,
  DOSSIER_EXA_CALLS_MAX,
  DOSSIER_JUDGE_CALLS_MAX,
  DOSSIER_PUBMED_ATTEMPTS_MAX,
  FAST_STEPS,
  JUDGE_CALL_MICROUSD_PLANNED,
  JUDGE_CALL_TOKENS_PLANNED,
  estimateRun,
  estimateSha256,
  exaReservation,
  llmReservation,
  stepsFor,
} from "../lib/estimates"
import { claimRunCall } from "../lib/runs"
import { getRunBudget } from "../lib/spend"
import { mockFetch } from "./_fetch"
import { rowsOf, type Obj } from "./_stage1-results"
import { OWNER, exec, inRun, makeRun, newSpendDb, rejection, runRow, type SpendDb } from "./_spend"

// HEAD's estimateRun(mode, {}) before 010c1, byte for byte, and its estimateSha256.
const FAST_V1 = {
  estimate_version: 1,
  mode: "fast",
  rates_as_of: "2026-12-10",
  gpu: false,
  ceilings: { deadlineMs: 600000, candidatesMax: 100, dossiersMax: 0, tokensMax: 250000, microusdMax: 2500000, llmInFlightMax: 2, routeCallsMax: 80, dockSubmitsMax: 0 },
  stages: [
    { step: "stage1_candidates", kind: "stage1", calls_max: 1, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 },
    { step: "stage1_treatment_overlap", kind: "stage1", calls_max: 1, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 },
    { step: "review", kind: "llm", calls_max: 5, tokens_expected: 45000, microusd_expected: 360000, microusd_max: 2500000 },
    { step: "report", kind: "llm", calls_max: 3, tokens_expected: 27000, microusd_expected: 180000, microusd_max: 2500000 },
  ],
  expected_total_microusd: 540000,
  expected_total_tokens: 72000,
}
const DEEP_V1 = {
  estimate_version: 1,
  mode: "deep",
  rates_as_of: "2026-12-10",
  gpu: false,
  ceilings: { deadlineMs: 3600000, candidatesMax: 100, dossiersMax: 10, tokensMax: 1000000, microusdMax: 10000000, llmInFlightMax: 4, routeCallsMax: 200, dockSubmitsMax: 4 },
  stages: [
    { step: "stage1_candidates", kind: "stage1", calls_max: 1, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 },
    { step: "stage1_treatment_overlap", kind: "stage1", calls_max: 1, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 },
    { step: "review", kind: "llm", calls_max: 5, tokens_expected: 45000, microusd_expected: 360000, microusd_max: 7890640 },
    { step: "report", kind: "llm", calls_max: 3, tokens_expected: 27000, microusd_expected: 180000, microusd_max: 4734384 },
    { step: "structures", kind: "llm", calls_max: 2, tokens_expected: 18000, microusd_expected: 120000, microusd_max: 3156256 },
    { step: "analyze", kind: "llm", calls_max: 4, tokens_expected: 36000, microusd_expected: 240000, microusd_max: 6312512 },
    { step: "expand", kind: "llm", calls_max: 4, tokens_expected: 36000, microusd_expected: 240000, microusd_max: 6312512 },
    { step: "dock", kind: "dock", calls_max: 4, tokens_expected: 0, microusd_expected: 4280000, microusd_max: 4280000 },
    { step: "paper", kind: "llm", calls_max: 4, tokens_expected: 36000, microusd_expected: 240000, microusd_max: 6312512 },
  ],
  expected_total_microusd: 5660000,
  expected_total_tokens: 198000,
}
const FAST_V1_SHA256 = "03e77a4a78c80449d38ef346c240da1bdec31acfd40c8b2fe3954f4d0ad4387c"
const DEEP_V1_SHA256 = "ebfe05e3586bf1638782f6835325bfd7261e29089489cc27192d82bf8eec836f"

const DOSSIER_STEPS = ["stage1_candidates", "stage1_treatment_overlap", "dossier_trials", "dossier_literature", "dossier_discovery", "dossier_judge"]
const REFUSED_STEPS = ["structures", "analyze", "expand", "dock", "paper", "review", "report"] as const
const JUDGE_ATTEMPT = llmReservation("openai", "gpt-6.2-sol", 21_000).microusd

const isPlanRequiresDeep = (e: unknown) => {
  assert.ok(e instanceof Error, String(e))
  assert.ok(e.message.includes("plan_requires_deep") || (e as Obj).kind === "plan_requires_deep" || (e as Obj).code === "plan_requires_deep", e.message)
  return true
}

describe("docking_first: version 1's stages and bytes, unchanged", () => {
  it("fast and deep estimates equal the pre-010c1 estimate field for field, with no plan key, and hash to the same sha256", () => {
    for (const [mode, want, sha] of [["fast", FAST_V1, FAST_V1_SHA256], ["deep", DEEP_V1, DEEP_V1_SHA256]] as const) {
      const e = estimateRun(mode, "docking_first", {})
      assert.deepEqual(e, want, mode)
      assert.ok(!("plan" in e), `${mode}: no plan key`)
      assert.equal(estimateSha256(e), sha, `${mode}: the approved hash of an existing run still matches`)
    }
  })
  it("stepsFor(mode, docking_first) is the mode's step list", () => {
    assert.deepEqual([...stepsFor("fast", "docking_first")], [...FAST_STEPS])
    assert.deepEqual([...stepsFor("deep", "docking_first")], [...DEEP_STEPS])
    assert.deepEqual([...DEEP_STEPS], DEEP_V1.stages.map((s) => s.step))
    assert.deepEqual([...FAST_STEPS], FAST_V1.stages.map((s) => s.step))
  })
})

describe("disease_dossier: Deep only, version 2, six stages and no docking", () => {
  it("the planning constants and their ties to the 010a/010b caps and the Deep dossier ceiling", () => {
    assert.deepEqual(
      [JUDGE_CALL_MICROUSD_PLANNED, JUDGE_CALL_TOKENS_PLANNED, DOSSIER_EXA_CALLS_MAX, DOSSIER_JUDGE_CALLS_MAX, DOSSIER_CTGOV_ATTEMPTS_MAX, DOSSIER_PUBMED_ATTEMPTS_MAX],
      [20_000, 5_000, 20, 60, 690, 2_700]
    )
    const dossiers = CEILINGS.deep.dossiersMax
    assert.equal(dossiers, 10)
    assert.equal(DOSSIER_CTGOV_ATTEMPTS_MAX, dossiers * (1 + 2 + 20) * 3, "per dossier one search: version, 2 pages, 20 studies, 3 attempts each")
    assert.equal(DOSSIER_PUBMED_ATTEMPTS_MAX, dossiers * 2 * 45 * 3, "two traces of 45 requests, 3 attempts each")
    assert.equal(DOSSIER_EXA_CALLS_MAX, dossiers * 2)
    assert.equal(DOSSIER_JUDGE_CALLS_MAX, dossiers * 2 * 3)
  })
  it("the estimate has exactly the contract's stages, in order, with its numbers", () => {
    const e = estimateRun("deep", "disease_dossier", {})
    assert.equal(e.estimate_version, 2)
    assert.equal((e as Obj).plan, "disease_dossier")
    assert.equal(e.mode, "deep")
    assert.equal(e.gpu, false)
    assert.deepEqual(e.ceilings, CEILINGS.deep)
    assert.deepEqual(e.stages.map((s) => s.step), DOSSIER_STEPS)
    const stage = (step: string) => e.stages.find((s) => s.step === step) as Obj
    // stage 1 as in version 1 (the same steps, same kind, no paid work)
    assert.deepEqual(stage("stage1_candidates"), DEEP_V1.stages[0])
    assert.deepEqual(stage("stage1_treatment_overlap"), DEEP_V1.stages[1])
    assert.deepEqual(stage("dossier_trials"), { step: "dossier_trials", kind: "ctgov", calls_max: 690, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 })
    assert.deepEqual(stage("dossier_literature"), { step: "dossier_literature", kind: "pubmed", calls_max: 2_700, tokens_expected: 0, microusd_expected: 0, microusd_max: 0 })
    assert.deepEqual(stage("dossier_discovery"), { step: "dossier_discovery", kind: "exa", calls_max: 20, tokens_expected: 0, microusd_expected: 140_000, microusd_max: 140_000 })
    assert.equal(20 * exaReservation(10), 140_000)
    assert.deepEqual(stage("dossier_judge"), {
      step: "dossier_judge",
      kind: "llm",
      calls_max: 60,
      tokens_expected: 300_000,
      microusd_expected: 1_200_000,
      microusd_max: CEILINGS.deep.microusdMax,
    })
    assert.equal(CEILINGS.deep.microusdMax, 10_000_000)
    assert.ok(60 * JUDGE_ATTEMPT > CEILINGS.deep.microusdMax, "capped at the ceiling: 60 worst-case attempts would be 79,327,680")
    assert.equal(e.expected_total_microusd, 1_340_000, "≈ $1.34: Exa $0.14 + judge $1.20, stage 1 free")
    assert.equal(e.expected_total_tokens, 300_000)
    assert.ok(e.expected_total_microusd <= CEILINGS.deep.microusdMax && e.expected_total_tokens <= CEILINGS.deep.tokensMax)
    for (const s of e.stages) assert.ok(!["structures", "analyze", "expand", "dock", "paper", "review", "report"].includes(s.step))
  })
  it("stepsFor(deep, disease_dossier) is those six steps; its hash differs from docking_first's and is stable", () => {
    assert.deepEqual([...stepsFor("deep", "disease_dossier")], DOSSIER_STEPS)
    const a = estimateSha256(estimateRun("deep", "disease_dossier", {}))
    assert.equal(a, estimateSha256(estimateRun("deep", "disease_dossier", {})))
    assert.notEqual(a, DEEP_V1_SHA256)
  })
  it("Fast with disease_dossier throws plan_requires_deep", () => {
    assert.throws(() => estimateRun("fast", "disease_dossier", {}), isPlanRequiresDeep)
    assert.throws(() => stepsFor("fast", "disease_dossier"), isPlanRequiresDeep)
  })
})

// ---------- the run boundary ----------

let world: SpendDb
let db: Db
before(async () => {
  world = await newSpendDb()
  db = world.db
})
after(async () => world.close())
// POST /api/runs counts the day's runs (MAX_RUNS_PER_DAY): each test starts with none.
beforeEach(async () => void (await exec(db, "delete from runs")))

const post = (path: string, body: unknown) => new Request(`http://t${path}`, { method: "POST", body: JSON.stringify(body) })
// As a route calls it: inside a traced request.
const claim = (runId: string, step: Parameters<typeof claimRunCall>[2]) => inRun(runId, () => claimRunCall(OWNER, runId, step))
const runCount = async () => Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from runs`))[0].n)

async function dossierRun(): Promise<string> {
  const out = await startRun(post("/api/runs", { disease: "rheumatoid arthritis", mode: "deep", plan: "disease_dossier", approve: true }))
  assert.equal(out.status, 201, await out.clone().text())
  return String(((await out.json()) as Obj).runId)
}

describe("POST /api/runs with a plan", () => {
  it("disease_dossier with mode fast is 422 plan_requires_deep and no run is created", async () => {
    const before = await runCount()
    const out = await startRun(post("/api/runs", { disease: "rheumatoid arthritis", mode: "fast", plan: "disease_dossier", approve: true }))
    assert.equal(out.status, 422)
    const body = (await out.json()) as Obj
    assert.deepEqual(Object.keys(body).sort(), ["error", "message"])
    assert.equal(body.error, "plan_requires_deep")
    assert.match(String(body.message), /^[A-Z].*disease_dossier.*\bdeep\b.*\.$/, "a sentence naming the plan and the mode it needs")
    assert.equal(await runCount(), before)
  })
  it("an unknown or non-string plan is 400 and no run is created", async () => {
    const before = await runCount()
    for (const plan of ["dossier", "DISEASE_DOSSIER", null, 1, ["disease_dossier"]]) {
      const out = await startRun(post("/api/runs", { disease: "rheumatoid arthritis", mode: "deep", plan }))
      assert.equal(out.status, 400, JSON.stringify(plan))
    }
    assert.equal(await runCount(), before)
  })
  it("a disease_dossier run stores the version 2 estimate with its plan and hash; an absent plan stores docking_first's", async () => {
    const runId = await dossierRun()
    const row = await runRow(db, runId)
    assert.equal(row.mode, "deep")
    assert.deepEqual(row.estimate, estimateRun("deep", "disease_dossier", process.env))
    assert.equal(row.estimate.plan, "disease_dossier")
    assert.equal(row.estimate_sha256, estimateSha256(estimateRun("deep", "disease_dossier", process.env)))
    assert.equal(row.approved_estimate_sha256, row.estimate_sha256)

    const plain = await startRun(post("/api/runs", { disease: "rheumatoid arthritis" }))
    const plainRow = await runRow(db, String(((await plain.json()) as Obj).runId))
    assert.equal(plainRow.estimate_sha256, estimateSha256(estimateRun("deep", "docking_first", process.env)))
    assert.ok(!("plan" in plainRow.estimate))
    const explicit = await startRun(post("/api/runs", { disease: "rheumatoid arthritis", plan: "docking_first" }))
    assert.equal(explicit.status, 201)
    assert.equal((await runRow(db, String(((await explicit.json()) as Obj).runId))).estimate_sha256, plainRow.estimate_sha256)
  })
})

describe("claimRunCall: a disease_dossier run cannot start a step outside its plan", () => {
  for (const step of REFUSED_STEPS) {
    it(`${step} is 403 step_not_in_plan and no call is spent`, async () => {
      const runId = await dossierRun()
      const out = await claim(runId, step)
      assert.ok(out instanceof Response, "refused with a response")
      assert.equal(out.status, 403)
      assert.deepEqual(await out.json(), { error: "step_not_in_plan" })
      assert.equal((await runRow(db, runId)).calls, 0)
    })
  }
  it("chat stays allowed", async () => {
    const runId = await dossierRun()
    const out = await claim(runId, "chat")
    assert.ok(!(out instanceof Response), "chat is claimed")
    assert.equal((await runRow(db, runId)).calls, 1)
  })
  describe("the dock submit route", () => {
    let http: ReturnType<typeof mockFetch>
    beforeEach(() => {
      process.env.GNINA_JOB_API_URL = "http://gnina-worker.test"
      http = mockFetch({ "gnina-worker.test": () => new Response(JSON.stringify({ jobId: "job-x" }), { status: 200 }) })
    })
    afterEach(() => {
      http.restore()
      delete process.env.GNINA_JOB_API_URL
    })
    it("refuses a disease_dossier run 403 step_not_in_plan: no worker request, no dock job, no reservation", async () => {
      const runId = await dossierRun()
      const out = await dockSubmit(post("/api/dock/submit", { targets: [{ protein: "EGFR", pdbId: null, pdbContentB64: null, ligands: [] }], runId }))
      assert.equal(out.status, 403)
      assert.deepEqual(await out.json(), { error: "step_not_in_plan" })
      assert.equal(http.calls.length, 0)
      assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from dock_jobs where run_id = ${runId}`))[0].n), 0)
      assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from spend_reservations where run_id = ${runId}`))[0].n), 0)
    })
  })
  it("docking_first keeps its meaning: a fast run's dock is 403 mode_forbids, a deep run's paper is claimed", async () => {
    const fast = await makeRun(db, { mode: "fast" })
    const refused = await claim(fast, "dock")
    assert.ok(refused instanceof Response)
    assert.equal(refused.status, 403)
    assert.deepEqual(await refused.json(), { error: "mode_forbids" })
    const deep = await makeRun(db, { mode: "deep" })
    for (const step of REFUSED_STEPS.filter((s) => s !== "dock")) assert.ok(!((await claim(deep, step)) instanceof Response), step)
  })
})

describe("getRunBudget over a disease_dossier run", () => {
  it("lists the six stages, each not_started, nothing spent", async () => {
    const runId = await dossierRun()
    const b = (await getRunBudget(db, OWNER, runId))!
    assert.equal(b.mode, "deep")
    assert.deepEqual(b.stages.map((s) => s.step), DOSSIER_STEPS)
    for (const s of b.stages) {
      assert.equal(s.state, "not_started", s.step)
      assert.equal(s.actual_microusd, 0)
      assert.deepEqual(s.artifacts, [])
    }
    assert.deepEqual(b.estimate, (await runRow(db, runId)).estimate)
    assert.equal(b.spend.actual_microusd, 0)
  })
})

describe("a stored run row whose mode and plan disagree", () => {
  it("mode fast with a disease_dossier estimate (written by hand) is an AssertionError in claimRunCall, not a 503", async () => {
    const runId = await dossierRun()
    await exec(db, `update runs set mode = 'fast' where id = '${runId}'`)
    const e = await rejection(() => claim(runId, "chat"))
    assert.ok(e instanceof AssertionError, `AssertionError, got ${String(e)}`)
    assert.equal((await runRow(db, runId)).calls, 0)
  })
})
