// 010c2, the dossier run workflow (lib/dossier-workflow.ts runDossier) on recorded and stubbed sources: the RA short
// list saved from the recorded raw table, ClinicalTrials.gov answered from the 010a fixture (study records renamed,
// crafted), NCBI and PMC answered from the 010b fixture, the judge through the real callJudge and lib/llm.ts with the
// OpenAI endpoint stubbed on the global fetch. Written from the slice contract and the 010c2 brief by an independent
// author who never read the implementation. Steps run through a recorder that re-serialises each result as Inngest
// does; a replay re-runs every step body.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { Inngest, NonRetriableError } from "inngest"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { AssertionError } from "../lib/assert"
import { saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { POST } from "../app/api/runs/[id]/dossiers/route"
import { setAuthResolver } from "../lib/auth"
import { setDb } from "../lib/db"
import { getDossierRun, startDossierRun } from "../lib/dossier-records"
import { JUDGE_RECORDS_PER_TRACE_MAX, dossierOptions } from "../lib/dossier-run"
import { DOSSIER_RUN_EVENT, JUDGE_CALL_MS_MAX, createDossierRunFunction, runDossier, setDossierEventSender } from "../lib/dossier-workflow"
import { DOSSIER_EXA_CALLS_MAX, DOSSIER_JUDGE_CALLS_MAX } from "../lib/estimates"
import { judgeConfig } from "../lib/literature-judge"
import { getLiteratureTrace, saveLiteratureTrace } from "../lib/literature-records"
import { claimRunCall, createRun } from "../lib/runs"
import { cancelRun } from "../lib/spend"
import { canonical, sha256 } from "./_dossier"
import { mockFetch, res } from "./_fetch"
import {
  INTERFERON,
  OPTIONS,
  OWNER,
  RA_RAW,
  TERI,
  THAL,
  drugOf,
  litCapture,
  litService,
  saveTrace,
  type LitAnswers,
  recordedInput,
  seedOverlap,
  seedRun,
  type Obj,
} from "./_dossier-010c"
import { exec, newSpendDb, type SpendDb } from "./_spend"
import { API, fixtureBytes, pageBody, study, utf8 } from "./_trials"

const BLOCKED = (JSON.parse(readFileSync(new URL("../lib/recorded/gate-b-v3-blocked.json", import.meta.url), "utf8")) as Obj).cases as Obj[]
const HELD_OUT = BLOCKED.find((c) => c.partition === "held_out")!
const SHORT_LIST = [INTERFERON, TERI, THAL] // ranks 1, 3, 7

let world: SpendDb
let db: Db
before(async () => {
  world = await newSpendDb()
  db = world.db
})
after(async () => world.close())
beforeEach(async () => void (await exec(db, "delete from runs")))

// ---------- the sources ----------

interface Sources {
  /** Every URL fetched by the trial and literature deps. */
  calls: string[]
  trials: { fetch: typeof fetch; now: () => number; sleep: (ms: number) => Promise<void> }
  literature: Obj
  clock: { now: () => number; advance: (ms: number) => void }
}

/**
 * ClinicalTrials.gov: version recorded; each page lists NCT01941095 (renamed to the drug of the query, crafted) and
 * NCT04066803 (unmatched); `trialPage` overrides the page answer. NCBI/PMC: fixture C's 5 CC BY records for every esearch.
 */
function sources(
  o: { trialPage?: (drug: string) => Response | undefined; onTrialFetch?: (url: string) => void | Promise<void>; lit?: LitAnswers; laterMs?: number; atWallClock?: boolean } = {}
): Sources {
  const calls: string[] = []
  const lit = litService(o.lit)
  // A rerun later: every answer is retrieved at a later time, so a fresh capture would hash differently.
  // The gated Exa call stamps its answer with the wall clock: a run that discovers starts there.
  if (o.atWallClock) lit.clock.advance(Date.now() - lit.clock.now())
  if (o.laterMs) lit.clock.advance(o.laterMs)
  let drug = ""
  const clock = lit.clock
  const trialFetch = (async (input: unknown) => {
    const url = String(input instanceof Request ? input.url : input)
    calls.push(url)
    await o.onTrialFetch?.(url)
    if (url === `${API}/version`) return new Response(new Uint8Array(fixtureBytes("version.azathioprine.json")), { status: 200 })
    if (url.startsWith(`${API}/studies?`)) {
      drug = new URL(url).searchParams.get("query.intr") ?? ""
      return o.trialPage?.(drug) ?? new Response(pageBody(["NCT01941095", "NCT04066803"]), { status: 200 })
    }
    const id = /studies\/(NCT\d{8})\?/.exec(url)?.[1]
    if (id === "NCT01941095") return new Response(utf8(JSON.stringify(study(id)).replaceAll("Azathioprine", drug)), { status: 200 })
    if (id) return new Response(utf8(JSON.stringify(study(id))), { status: 200 })
    return new Response("not recorded", { status: 404 })
  }) as typeof fetch
  const litFetch = (async (input: unknown, init?: RequestInit) => {
    calls.push(String(input instanceof Request ? input.url : input))
    return (lit.deps as Obj).fetch(input, init)
  }) as typeof fetch
  const d = lit.deps as Obj
  return {
    calls,
    clock,
    trials: { fetch: trialFetch, now: clock.now, sleep: async (ms: number) => clock.advance(ms) },
    literature: { fetch: litFetch, now: d.now, sleep: d.sleep, credentials: d.credentials },
  }
}

function deps(s: Sources, over: Obj = {}): Obj {
  return { db, options: OPTIONS, trials: s.trials, literature: s.literature, judge: null, now: s.clock.now, ...over }
}

interface Driven {
  ids: string[]
  out: unknown
  error: unknown
}
/**
 * Run the workflow, each step body through `before(id)` first and its result re-serialised as Inngest stores it. As
 * Inngest does, a step whose body throws is retried (STEP_RETRIES more attempts) unless it threw a NonRetriableError;
 * then step.run throws. `attempts` counts each body run per step id; `errors` keeps what each body threw.
 */
const STEP_RETRIES = 3
async function drive(runId: string, d: Obj, beforeStep: (id: string) => void | Promise<void> = () => {}): Promise<Driven & { attempts: Map<string, number>; errors: Map<string, unknown[]> }> {
  const ids: string[] = []
  const attempts = new Map<string, number>()
  const errors = new Map<string, unknown[]>()
  const step = {
    run: async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
      ids.push(id)
      for (let attempt = 0; ; attempt++) {
        attempts.set(id, (attempts.get(id) ?? 0) + 1)
        try {
          // A throw here is a throw from the step body.
          await beforeStep(id)
          const out = await fn()
          return out === undefined ? out : (JSON.parse(JSON.stringify(out)) as T)
        } catch (error) {
          errors.set(id, [...(errors.get(id) ?? []), error])
          if (error instanceof NonRetriableError || attempt >= STEP_RETRIES) throw error
        }
      }
    },
  }
  try {
    return { ids, attempts, errors, out: await runDossier(step as never, d as never, { runId, ownerId: OWNER }), error: null }
  } catch (error) {
    return { ids, attempts, errors, out: null, error }
  }
}

const count = async (table: string, runId: string) =>
  Number((await world.pglite.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE run_id = $1`, [runId])).rows[0].n)
const counts = async (runId: string) =>
  Object.fromEntries(
    await Promise.all(
      ["dossier_runs", "dossier_reviews", "dossier_edges", "trial_searches", "literature_traces", "stage_jobs", "dock_jobs", "spend_reservations"].map(async (t) => [t, await count(t, runId)])
    )
  )
/** The newest review of each candidate, by candidate id. */
async function newest(runId: string): Promise<Map<string, Obj>> {
  const read = (await getDossierRun(db, OWNER, runId))!
  const out = new Map<string, Obj>()
  for (const r of [...read.reviews].sort((a: Obj, b: Obj) => a.seq - b.seq)) out.set(r.candidateId, r.review)
  return out
}

describe("the no-docking disease run", () => {
  it("a short list of 3 gives 3 reviews in selection order, no filler, no dock, structure or stage 1 job", async () => {
    const { runId, ids } = await seedRun(db, SHORT_LIST)
    await seedOverlap(db, runId)
    const s = sources()
    const run = await drive(runId, deps(s))
    assert.equal(run.error, null, String(run.error))
    const read = (await getDossierRun(db, OWNER, runId))!
    const sel = read.dossierRun!.record.selection
    assert.deepEqual([sel.n_eligible, sel.outcome, sel.not_selected.length], [3, "selected", 0])
    assert.deepEqual(sel.selected.map((x: Obj) => x.candidate_id), [ids[INTERFERON], ids[TERI], ids[THAL]])
    const reviews = await newest(runId)
    assert.equal(reviews.size, 3)
    for (const [id, review] of reviews) {
      assert.ok(SHORT_LIST.map((ec) => ids[ec]).includes(id))
      assert.equal(review.claims.support.resolution, "pending_review", "no judge configured: passages wait for a human")
      assert.equal(review.proposal.verdict, "defer")
      for (const src of ["trials", "support", "contrary"]) assert.equal(review.sources[src].completed, true, src)
    }
    const c = await counts(runId)
    assert.deepEqual([c.stage_jobs, c.dock_jobs], [1, 0], "only the overlap's stage job seeded by the test; no dock job")
    assert.equal(c.trial_searches, 3)
    assert.equal(c.literature_traces, 6)
    for (const url of s.calls) assert.ok(/^https:\/\/(clinicaltrials\.gov|eutils\.ncbi\.nlm\.nih\.gov|pmc\.ncbi\.nlm\.nih\.gov|pmc-oa-opendata\.s3\.amazonaws\.com)\//.test(url), url)
    // The trials query names the candidate's drug and the manifest's disease.
    for (const ec of SHORT_LIST) assert.ok(s.calls.some((u) => u.includes(`query.intr=${encodeURIComponent(drugOf(ec)).replace(/%20/g, "+")}`)), drugOf(ec))
    for (const step of ["structures", "analyze", "expand", "dock", "paper", "review", "report"] as const) {
      const out = await claimRunCall(OWNER, runId, step)
      assert.ok(out instanceof Response, step)
      assert.match(await out.text(), /step_not_in_plan/, step)
    }
  })

  it("the recorded RA top 10: 10 reviews, 90 listed not_selected dossier_cap", async () => {
    const top = (RA_RAW.result.candidates as Obj[]).filter((r) => r.matrix.rank_among_candidates <= 12).map((r) => r.drug_ec_id as string)
    const { runId } = await seedRun(db, top)
    const run = await drive(runId, deps(sources()))
    assert.equal(run.error, null, String(run.error))
    const read = (await getDossierRun(db, OWNER, runId))!
    const sel = read.dossierRun!.record.selection
    assert.deepEqual([sel.selected.length, sel.not_selected.length], [10, 2])
    assert.deepEqual(sel.not_selected.map((x: Obj) => [x.rank, x.reason]), [[11, "dossier_cap"], [12, "dossier_cap"]])
    assert.equal((await newest(runId)).size, 10)
    assert.ok(DOSSIER_EXA_CALLS_MAX >= 10 * 2 && DOSSIER_JUDGE_CALLS_MAX >= 10 * 2 * JUDGE_RECORDS_PER_TRACE_MAX)
  })
})

describe("an unavailable source", () => {
  it("a trial page answering 500 is inaccessible: that review defers with the source's state, never abstains", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const s = sources({ trialPage: () => new Response("crafted: server error", { status: 500 }) })
    const run = await drive(runId, deps(s))
    assert.equal(run.error, null, String(run.error))
    const review = (await newest(runId)).get(ids[TERI])!
    assert.deepEqual([review.sources.trials.state, review.sources.trials.completed], ["inaccessible", false])
    assert.equal(review.proposal.verdict, "defer")
    assert.ok((review.unknowns as Obj[]).some((u) => u.kind === "source_incomplete"))
  })
})

describe("partial coverage", () => {
  it("edges_per_candidate_max below what a review can draw (62 < 63) is refused at the start: nothing fetched, nothing written", async () => {
    const { runId } = await seedRun(db, [TERI])
    const s = sources()
    const run = await drive(runId, deps(s, { options: { ...OPTIONS, edges_per_candidate_max: 62 } }))
    assert.ok(run.error !== null, "the start step fails")
    assert.deepEqual(s.calls, [])
    assert.equal(await count("dossier_runs", runId), 0)
  })

  it("at the dossier deadline mid-run: every selected candidate has a review; those after it are partial, deadline, and nothing was fetched for them", async () => {
    const { runId, ids } = await seedRun(db, SHORT_LIST)
    const s = sources()
    let fetchesAtDeadline = -1
    const run = await drive(runId, deps(s), (id) => {
      if (fetchesAtDeadline < 0 && id.startsWith("review-")) {
        s.clock.advance(OPTIONS.dossier_deadline_ms + 1)
        fetchesAtDeadline = s.calls.length
      }
    })
    assert.equal(run.error, null, String(run.error))
    assert.ok(fetchesAtDeadline > 0)
    assert.equal(s.calls.length, fetchesAtDeadline, "no request after the deadline")
    const reviews = await newest(runId)
    assert.equal(reviews.size, 3, "no candidate left without a review")
    for (const ec of [TERI, THAL]) {
      const r = reviews.get(ids[ec])!
      assert.equal(r.coverage.state, "partial", ec)
      assert.ok(JSON.stringify(r.coverage.reasons).includes("deadline"), JSON.stringify(r.coverage))
      assert.equal(r.proposal.verdict, "defer")
    }
    assert.equal(await count("trial_searches", runId), 1)
  })

  it("a cancel mid-run: the workflow returns (never throws), sends nothing more, and every unreviewed candidate gets a partial review", async () => {
    const { runId, ids } = await seedRun(db, SHORT_LIST)
    const s = sources()
    let fetchesAtCancel = -1
    let trialSteps = 0
    const run = await drive(runId, deps(s), async (id) => {
      if (id.startsWith("trials-") && ++trialSteps === 2) {
        assert.equal((await cancelRun(db, OWNER, runId)).result, "cancelled")
        fetchesAtCancel = s.calls.length
      }
    })
    assert.equal(run.error, null, String(run.error))
    assert.equal(s.calls.length, fetchesAtCancel, "no request after the cancel")
    const reviews = await newest(runId)
    assert.equal(reviews.size, 3)
    for (const ec of [TERI, THAL]) {
      const r = reviews.get(ids[ec])!
      assert.equal(r.coverage.state, "partial")
      assert.ok(JSON.stringify(r).includes("cancelled"), "the cancel is named")
      assert.equal(r.proposal.verdict, "defer")
    }
  })

  it("a halt read that fails inside the trial search ends it stopped: halt_failed; the review defers; the run is not stopped", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    let failNext = false
    world.hook.before = (text) => {
      if (failNext && /stamp/i.test(text)) {
        failNext = false
        throw new Error("crafted: the halt read failed")
      }
    }
    const s = sources({ onTrialFetch: (url) => void (url === `${API}/version` && (failNext = true)) })
    try {
      const run = await drive(runId, deps(s))
      assert.equal(run.error, null, String(run.error))
    } finally {
      world.hook.before = null
    }
    const review = (await newest(runId)).get(ids[TERI])!
    assert.equal(review.sources.trials.state, "stopped")
    assert.equal(review.sources.trials.completed, false)
    assert.equal(review.proposal.verdict, "defer")
    const [row] = (await world.pglite.query<Obj>(`SELECT cancelled_at, stop_reason FROM runs WHERE id = $1`, [runId])).rows
    assert.deepEqual([row.cancelled_at, row.stop_reason], [null, null])
  })
})

describe("the halt read at a source step", () => {
  it("is bounded by the time left: a read that never answers ends the step stopped: halt_failed", { timeout: 20_000 }, async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const s = sources()
    let current = ""
    // The read answers only after the test (so the shared database is free again for the next one).
    const late = Promise.withResolvers<void>()
    world.hook.before = (text) => (current === "trials-0" && /WITH stamp AS/.test(text) ? late.promise : undefined)
    try {
      const run = await drive(runId, deps(s, { report: () => {} }), (id) => {
        current = id
        // 200 ms of the dossier deadline left, so the bound is short.
        if (id === "trials-0") s.clock.advance(OPTIONS.dossier_deadline_ms - 200)
      })
      assert.equal(run.error, null, String(run.error))
    } finally {
      world.hook.before = null
    }
    const review = (await newest(runId)).get(ids[TERI])!
    late.resolve()
    assert.equal(review.sources.trials.state, "not_requested: stopped: halt_failed")
    assert.deepEqual(s.calls, [], "nothing fetched")
  })
})

describe("the Gate B guard at the first step", () => {
  it("a held-out disease: no fetch, no record written", async () => {
    const runId = await createRun(db, OWNER, "crafted disease", undefined, { mode: "deep", plan: "disease_dossier", approve: true })
    const result = structuredClone(RA_RAW.result)
    result.disease.mondo_id = HELD_OUT.case_id
    result.txgnn.node.member_mondo_ids = [HELD_OUT.case_id]
    assert.ok(await saveRecordedCandidate(db, OWNER, runId, { ...recordedInput(RA_RAW, result), pick: { list: "candidates", drugEcId: TERI } } as never))
    const s = sources()
    const run = await drive(runId, deps(s))
    assert.deepEqual(s.calls, [])
    const c = await counts(runId)
    assert.deepEqual([c.dossier_runs, c.dossier_reviews, c.trial_searches, c.literature_traces], [0, 0, 0, 0])
    assert.ok(run.error !== null || run.ids.length <= 2, "it stops at the guard")
  })
})

describe("the judge, inside the run's spend gate", () => {
  const ENV = { OPENAI_API_KEY: "test-key", LITERATURE_JUDGE_MODEL: "openai:gpt-6.2-sol" }
  const saved: Obj = {}
  let http: ReturnType<typeof mockFetch>
  beforeEach(() => {
    for (const [k, v] of Object.entries(ENV)) {
      saved[k] = process.env[k]
      process.env[k] = v
    }
    const reply = JSON.stringify({ verdicts: Array.from({ length: 2 }, (_, i) => ({ passage_index: i, verdict: "does_not_entail", reason: "stub" })) })
    http = mockFetch({
      "api.openai.com": res(200, { id: "x", choices: [{ finish_reason: "stop", message: { content: reply } }], usage: { prompt_tokens: 1000, completion_tokens: 100, total_tokens: 1100 } }),
    })
  })
  afterEach(() => {
    http.restore()
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
    delete process.env.MAX_TOKENS_PER_RUN
  })
  const judge = () => judgeConfig({ LITERATURE_JUDGE_MODEL: ENV.LITERATURE_JUDGE_MODEL })
  const llmRows = async (runId: string) =>
    (await world.pglite.query<Obj>(`SELECT key, state FROM spend_reservations WHERE run_id = $1 AND kind = 'llm' ORDER BY key`, [runId])).rows

  it("each judge call is reserved under dossier_judge; at most 3 records judged per trace; judged copies saved", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const run = await drive(runId, deps(sources(), { judge: judge() }))
    assert.equal(run.error, null, String(run.error))
    const calls = http.count("api.openai.com")
    assert.ok(calls > 0, "the judge was called")
    assert.ok(calls <= 2 * JUDGE_RECORDS_PER_TRACE_MAX, `≤ 3 judged records per trace, got ${calls}`)
    const rows = await llmRows(runId)
    assert.equal(rows.length, calls, "one reservation per sent call")
    for (const r of rows) {
      assert.match(r.key, /^llm:dossier_judge:/)
      assert.equal(r.state, "settled")
    }
    const traces = (await world.pglite.query<Obj>(`SELECT trace FROM literature_traces WHERE candidate_id = $1`, [ids[TERI]])).rows.map((r) => r.trace)
    const judged = traces.filter((t) => t.judge.state === "used")
    assert.equal(judged.length, 2, "a judged copy of each trace")
    // D6: the first 3 available records in search order (fixture C's esearch order; 39117445 is not available).
    const sent = (t: Obj) => (t.proposals as Obj[]).filter((p) => p.reply !== null).map((p) => p.pmid).sort()
    for (const t of judged) assert.deepEqual(sent(t), ["34721377", "36226244", "41037123"])
    assert.equal(judged.reduce((n, t) => n + sent(t).length, 0), calls)
    assert.ok(run.ids.every((id) => !/^judge-/.test(id) || /^judge-\d+-(support|contrary)-[0-2]$/.test(id)), run.ids.join(","))
    // 4 readable records per claim await a confirmation; the judge proposed on 2 of them (the third is retracted).
    const review = (await newest(runId)).get(ids[TERI])!
    assert.deepEqual(review.next_check, { key: "pending_review", text: "confirm passages of 8 records (4 without a proposal)" })
  })

  it("a cancel before the judge steps: no judge request, no llm reservation", async () => {
    const { runId } = await seedRun(db, [TERI])
    let cancelled = false
    const run = await drive(runId, deps(sources(), { judge: judge() }), async (id) => {
      if (!cancelled && id.startsWith("judge-")) {
        cancelled = true
        await cancelRun(db, OWNER, runId)
      }
    })
    assert.equal(run.error, null, String(run.error))
    assert.ok(cancelled, "setup: a judge step was reached")
    assert.equal(http.count("api.openai.com"), 0)
    assert.deepEqual(await llmRows(runId), [])
  })

  it("a run whose budget cannot fit one reservation sends no judge request", async () => {
    const { runId } = await seedRun(db, [TERI])
    process.env.MAX_TOKENS_PER_RUN = "1000"
    await drive(runId, deps(sources(), { judge: judge() }))
    assert.equal(http.count("api.openai.com"), 0)
    assert.equal((await llmRows(runId)).filter((r) => r.state !== "released" && r.state !== "refused").length, 0)
  })

  it("the dossier deadline reached before a judge step: no judge request, and what follows records deadline", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const s = sources()
    const run = await drive(runId, deps(s, { judge: judge() }), (id) => {
      if (id === "judge-0-support-0") s.clock.advance(OPTIONS.dossier_deadline_ms + 1)
    })
    assert.equal(run.error, null, String(run.error))
    assert.equal(http.count("api.openai.com"), 0)
    assert.deepEqual(await llmRows(runId), [])
    const review = (await newest(runId)).get(ids[TERI])!
    assert.equal(review.sources.contrary.state, "not_requested: deadline")
  })

  it("a judge step that keeps failing ends that trace's judging; the proposals before it are saved; the other claim goes on", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const run = await drive(runId, deps(sources(), { judge: judge(), report: () => {} }), (id) => {
      if (id === "judge-0-support-1") throw new Error("crafted: the judge step failed")
    })
    assert.equal(run.error, null, String(run.error))
    assert.ok(!run.ids.includes("judge-0-support-2"), run.ids.join(","))
    assert.ok(run.ids.includes("judge-0-contrary-0"), run.ids.join(","))
    const judged = (await supportTraces(ids[TERI])).filter((r) => r.trace.judge.state === "used")
    assert.equal(judged.length, 1, "the support judged copy is saved")
    assert.equal((judged[0].trace.proposals as Obj[]).filter((p) => p.reply !== null).length, 1, "with the first proposal")
  })

  it("each judge call is bounded at JUDGE_CALL_MS_MAX in total: a failing endpoint is not retried past 40 s", async () => {
    // crafted: the endpoint answers 503 and each answer takes 41 s of (patched) wall clock.
    http.restore()
    let offset = 0
    const realNow = Date.now
    Date.now = () => realNow() + offset
    http = mockFetch({
      "api.openai.com": () => {
        offset += 41_000
        return new Response(JSON.stringify({ error: { message: "crafted: overloaded" } }), { status: 503 })
      },
    })
    try {
      const { runId } = await seedRun(db, [TERI])
      const run = await drive(runId, deps(sources(), { judge: judge(), report: () => {} }))
      assert.equal(run.error, null, String(run.error))
      const judgeSteps = run.ids.filter((id) => id.startsWith("judge-")).length
      assert.ok(judgeSteps > 0, "setup")
      assert.equal(http.count("api.openai.com"), judgeSteps, "one request per call: the bound is spent by the first")
    } finally {
      Date.now = realNow
    }
  })

  it("a rerun a minute later saves no second judged copy", async () => {
    const { runId } = await seedRun(db, [TERI])
    const first = await drive(runId, deps(sources(), { judge: judge() }))
    assert.equal(first.error, null, String(first.error))
    const traces = await count("literature_traces", runId)
    assert.equal(traces, 4, "setup: a raw and a judged trace per claim")
    const calls = http.count("api.openai.com")
    const reserved = (await llmRows(runId)).length
    assert.ok(calls > 0 && reserved === calls, "setup")
    const second = await drive(runId, deps(sources({ laterMs: 60_000 }), { judge: judge() }))
    assert.equal(second.error, null, String(second.error))
    assert.equal(await count("literature_traces", runId), traces)
    assert.equal(http.count("api.openai.com"), calls, "no judge request again")
    assert.equal((await llmRows(runId)).length, reserved, "no llm reservation again")
  })

  it("one judge call is bounded at 40 s", () => {
    assert.equal(JUDGE_CALL_MS_MAX, 40_000)
  })

  const supportTraces = async (candidateId: string) =>
    (await world.pglite.query<Obj>(`SELECT id, trace FROM literature_traces WHERE candidate_id = $1 ORDER BY created_at, id`, [candidateId])).rows.filter(
      (r) => r.trace.claim.text.includes("did not improve") === false
    )

  it("a cancel at the second judge call of a trace: the judged copy is saved with the first call's proposal, nothing more is sent", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    let cancelled = false
    const run = await drive(runId, deps(sources(), { judge: judge() }), async (id) => {
      if (!cancelled && id === "judge-0-support-1") {
        cancelled = true
        await cancelRun(db, OWNER, runId)
      }
    })
    assert.equal(run.error, null, String(run.error))
    assert.ok(cancelled, "setup: the second judge step was reached")
    assert.equal(http.count("api.openai.com"), 1)
    const judged = (await supportTraces(ids[TERI])).filter((r) => r.trace.judge.state === "used")
    assert.equal(judged.length, 1, "the judged copy is saved")
    assert.equal((judged[0].trace.proposals as Obj[]).filter((p) => p.reply !== null).length, 1)
  })

  it("a judge step makes no halt read of its own beyond the judge's single bounded one", async () => {
    const { runId } = await seedRun(db, [TERI])
    let current = ""
    const haltReads = new Map<string, number>()
    world.hook.before = (text) => {
      if (/WITH stamp AS/.test(text)) haltReads.set(current, (haltReads.get(current) ?? 0) + 1)
    }
    try {
      const run = await drive(runId, deps(sources(), { judge: judge() }), (id) => void (current = id))
      assert.equal(run.error, null, String(run.error))
    } finally {
      world.hook.before = null
    }
    const judgeSteps = [...haltReads].filter(([id]) => id.startsWith("judge-"))
    assert.ok(judgeSteps.length > 0, "setup: the judge read the halt")
    for (const [id, n] of judgeSteps) assert.ok(n <= 1, `${id}: ${n} halt reads`)
  })

  it("the judged copy keeps a confirmation recorded on the claim after the raw trace was saved", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    let confirmed = false
    const run = await drive(runId, deps(sources(), { judge: judge() }), async (id) => {
      if (confirmed || !id.startsWith("judge-0-support-")) return
      confirmed = true
      const raw = (await supportTraces(ids[TERI])).at(-1)!
      const read = (await getLiteratureTrace(db, OWNER, runId, ids[TERI], raw.id))!
      const confirmation = { pmid: "28724365", passage_index: 1, verdict: "entails", reason: "crafted: confirmed mid-run", confirmed_by: { state: "pinned", value: "user_test" } }
      await saveLiteratureTrace(db, OWNER, runId, {
        candidateId: ids[TERI],
        capture: read.capture,
        claim: raw.trace.claim,
        judge: raw.trace.judge,
        proposals: raw.trace.proposals,
        confirmations: [confirmation],
      } as never)
    })
    assert.equal(run.error, null, String(run.error))
    assert.ok(confirmed, "setup")
    const judged = (await supportTraces(ids[TERI])).filter((r) => r.trace.judge.state === "used")
    assert.equal(judged.length, 1)
    assert.deepEqual(
      (judged[0].trace.confirmations as Obj[]).map((c) => [c.pmid, c.passage_index, c.verdict]),
      [["28724365", 1, "entails"]]
    )
  })
})

describe("retries and replays (Inngest re-runs a step after its save)", () => {
  it("every step run again a minute later fetches nothing and writes nothing new; the reviews are unchanged", async () => {
    const { runId } = await seedRun(db, [TERI, THAL])
    const first = await drive(runId, deps(sources()))
    assert.equal(first.error, null, String(first.error))
    const before = await counts(runId)
    const read = await getDossierRun(db, OWNER, runId)
    const later = sources({ laterMs: 60_000 })
    const second = await drive(runId, deps(later))
    assert.equal(second.error, null, String(second.error))
    assert.deepEqual(later.calls, [], "no request is sent again")
    assert.deepEqual(await counts(runId), before)
    assert.deepEqual(await getDossierRun(db, OWNER, runId), read)
  })

  it("a gap discovered through Exa is paid once: the rerun makes no second Exa request or reservation", async () => {
    process.env.EXA_API_KEY = "exa-test-key-010c2"
    const http = mockFetch({ "api.exa.ai": () => new Response(JSON.stringify({ requestId: "r", results: [] }), { status: 200 }) })
    try {
      const { runId } = await seedRun(db, [TERI])
      const gap = { pmids: [] as string[] }
      const first = await drive(runId, deps(sources({ lit: gap, atWallClock: true })))
      assert.equal(first.error, null, String(first.error))
      const exa = async () => (await world.pglite.query<Obj>(`SELECT state FROM spend_reservations WHERE run_id = $1 AND kind = 'exa'`, [runId])).rows.length
      assert.equal(http.count("api.exa.ai"), 2, "setup: one discovery per trace")
      const reserved = await exa()
      assert.equal(reserved, 2)
      const before = await counts(runId)
      assert.equal(await count("literature_traces", runId), 2, "setup: both traces saved")
      const second = await drive(runId, deps(sources({ lit: gap, atWallClock: true, laterMs: 60_000 })))
      assert.equal(second.error, null, String(second.error))
      assert.equal(http.count("api.exa.ai"), 2)
      assert.equal(await exa(), reserved)
      assert.deepEqual(await counts(runId), before)
    } finally {
      http.restore()
      delete process.env.EXA_API_KEY
    }
  })

  it("the function runs once at a time per run: two POSTs before the dossier row exists start one workflow", () => {
    const fn = createDossierRunFunction(new Inngest({ id: "test-010c2", checkpointing: false }), () => deps(sources()) as never) as unknown as { opts: Obj }
    // One live workflow per run; a second event while it runs is skipped, and a later resume may start it again.
    assert.deepEqual(fn.opts.singleton, { key: "event.data.runId", mode: "skip" })
    assert.equal(fn.opts.idempotency, undefined, "not a 24 h dedupe: a resume after a failure must run")
    assert.deepEqual(fn.opts.triggers, [{ event: DOSSIER_RUN_EVENT }])
  })
})

describe("a source step that fails for good", () => {
  it("a trace save over its cap is not retried (NonRetriableError); the review still names the failed step and defers; the next candidate is reviewed", async () => {
    const { runId, ids } = await seedRun(db, [TERI, THAL])
    // crafted: 8 traces of other claims fill Teriflunomide's trace cap (010b: 8 per candidate).
    const capture = await litCapture("(Teriflunomide) AND (crafted)", null)
    for (let i = 0; i < 8; i++) await saveTrace(db, runId, ids[TERI], { capture, text: `crafted claim ${i} about Teriflunomide`, drug: "Teriflunomide" })
    const s = sources()
    const run = await drive(runId, deps(s))
    assert.equal(run.error, null, String(run.error))
    assert.equal(run.attempts.get("support-0"), 1, "not retried")
    assert.ok(run.errors.get("support-0")?.[0] instanceof NonRetriableError, String(run.errors.get("support-0")?.[0]))
    const reviews = await newest(runId)
    const teri = reviews.get(ids[TERI])!
    assert.equal(teri.sources.support.state, "not_requested: failed: support-0")
    assert.equal(teri.proposal.verdict, "defer")
    assert.ok(reviews.get(ids[THAL]), "the next candidate is still reviewed")
  })

  it("a step that keeps failing is retried, then its source reads not_requested: failed and the run goes on", async () => {
    const { runId, ids } = await seedRun(db, [TERI, THAL])
    let current = ""
    world.hook.before = (text) => {
      if (current === "trials-0" && /insert into "?trial_searches"?/i.test(text)) throw new Error("crafted: the database is unavailable")
    }
    try {
      const run = await drive(runId, deps(sources()), (id) => void (current = id))
      assert.equal(run.error, null, String(run.error))
      assert.equal(run.attempts.get("trials-0"), 1 + STEP_RETRIES)
    } finally {
      world.hook.before = null
    }
    const reviews = await newest(runId)
    assert.equal(reviews.get(ids[TERI])!.sources.trials.state, "not_requested: failed: trials-0")
    assert.equal(reviews.get(ids[TERI])!.proposal.verdict, "defer")
    assert.equal(reviews.get(ids[THAL])!.sources.trials.completed, true)
  })
})

describe("an assert inside a source step", () => {
  it("is reported once as dossier.<stepId>, and the review is still saved naming the failed step", async () => {
    const { runId, ids } = await seedRun(db, [TERI])
    const broken = new AssertionError("crafted: a broken invariant inside trials-0")
    const reported: [string, unknown][] = []
    const run = await drive(runId, deps(sources(), { report: (where: string, error: unknown) => void reported.push([where, error]) }), (id) => {
      if (id === "trials-0") throw broken
    })
    assert.equal(run.error, null, String(run.error))
    assert.deepEqual(reported, [["dossier.trials-0", broken]])
    const review = (await newest(runId)).get(ids[TERI])!
    assert.equal(review.sources.trials.state, "not_requested: failed: trials-0")
    assert.equal(review.proposal.verdict, "defer")
  })
})

describe("resume", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) })
  async function postResume(runId: string, sent: Obj[]) {
    setDb(db)
    setAuthResolver(async () => ({ isAuthenticated: true, userId: OWNER }))
    setDossierEventSender(async (event: Obj) => void sent.push(structuredClone(event)))
    try {
      const res = await POST(new Request(`http://localhost/api/runs/${runId}/dossiers`, { method: "POST" }), ctx(runId))
      return { status: res.status, body: (await res.json()) as Obj }
    } finally {
      setDossierEventSender(null)
      setDb(null)
    }
  }

  it("a review step that throws is reported once; the next candidate is reviewed; a POST resumes and the resume reviews it", async () => {
    const { runId, ids } = await seedRun(db, [TERI, THAL])
    const broken = new AssertionError("crafted: a broken invariant inside review-0")
    const reported: [string, unknown][] = []
    const report = (where: string, error: unknown) => void reported.push([where, error])
    const first = await drive(runId, deps(sources(), { report }), (id) => {
      if (id === "review-0") throw broken
    })
    assert.equal(first.error, null, String(first.error))
    assert.deepEqual(reported, [["dossier.review-0", broken]])
    let reviews = await newest(runId)
    assert.equal(reviews.has(ids[TERI]), false, "the failed candidate has no review")
    assert.ok(reviews.get(ids[THAL]), "the next candidate is reviewed")
    const sent: Obj[] = []
    const out = await postResume(runId, sent)
    assert.equal(out.status, 202, JSON.stringify(out.body))
    assert.deepEqual(out.body, { runId, state: "resumed" })
    assert.deepEqual(sent, [{ name: DOSSIER_RUN_EVENT, data: { runId, ownerId: OWNER } }])
    const resumed = await drive(runId, deps(sources({ laterMs: 60_000 }), { report }))
    assert.equal(resumed.error, null, String(resumed.error))
    reviews = await newest(runId)
    assert.ok(reviews.get(ids[TERI]), "the resume reviews it")
    assert.equal(await count("dossier_reviews", runId), 2, "the reviewed candidate is not reviewed again")
    assert.equal(await count("dossier_runs", runId), 1)
  })

  it("options changed since the start (an NCBI key set): the resume continues the stored dossier run with its stored options", async () => {
    const withKey = dossierOptions({ NCBI_API_KEY: "crafted-key" } as never)
    assert.notEqual(withKey.literature.pace_ms, OPTIONS.literature.pace_ms, "setup: the key changes the pace")
    const { runId, ids } = await seedRun(db, [TERI])
    const started = await startDossierRun(db, OWNER, runId, OPTIONS)
    assert.ok(started)
    const run = await drive(runId, deps(sources(), { options: withKey }))
    assert.equal(run.error, null, String(run.error))
    assert.equal(await count("dossier_runs", runId), 1)
    const read = (await getDossierRun(db, OWNER, runId))!
    assert.equal(read.dossierRun!.id, started.dossierRunId)
    const review = read.reviews.find((r: Obj) => r.candidateId === ids[TERI])!.review
    assert.equal(review.options_sha256, sha256(canonical(OPTIONS)), "built under the stored options")
    const trace = review.sources.support.record_id as string
    const loaded = (await getLiteratureTrace(db, OWNER, runId, ids[TERI], trace))!
    assert.equal((loaded.capture.options as Obj).pace_ms, OPTIONS.literature.pace_ms, "the stored pace")
  })

  it("any other start refusal still fails the run: options over a maximum, nothing fetched or written", async () => {
    const { runId } = await seedRun(db, [TERI])
    const s = sources()
    const run = await drive(runId, deps(s, { options: { ...OPTIONS, candidates_max: 10_000 } }))
    assert.ok(run.error !== null)
    assert.deepEqual(s.calls, [])
    assert.equal(await count("dossier_runs", runId), 0)
  })
})

describe("a name the PubMed query cannot hold", () => {
  it("query_refused: no literature request, no trace row, the review defers", async () => {
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", plan: "disease_dossier", approve: true })
    const result = structuredClone(RA_RAW.result)
    const row = (result.candidates as Obj[]).find((r) => r.drug_ec_id === TERI)!
    row.drug_name = "Teriflunomide; crafted"
    const saved = await saveRecordedCandidate(db, OWNER, runId, { ...recordedInput(RA_RAW, result), pick: { list: "candidates", drugEcId: TERI } } as never)
    assert.ok(saved)
    const s = sources()
    const reported: [string, unknown][] = []
    const run = await drive(runId, deps(s, { report: (where: string, error: unknown) => void reported.push([where, error]) }))
    assert.equal(run.error, null, String(run.error))
    assert.deepEqual(reported, [], "a refused name is not a failed step")
    assert.ok(!s.calls.some((u) => u.includes("ncbi.nlm.nih.gov") || u.includes("amazonaws.com")), "no literature request")
    assert.equal(await count("literature_traces", runId), 0)
    const review = (await newest(runId)).get(saved.candidateId)!
    for (const side of ["support", "contrary"]) assert.deepEqual([review.sources[side].state, review.sources[side].completed], ["query_refused", false], side)
    assert.equal(review.next_check.text, "search PubMed by hand: the drug or disease name cannot be sent as a query")
    assert.equal(review.proposal.verdict, "defer")
  })
})
