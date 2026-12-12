// The dossier run's workflow (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c):
// the Inngest function "dossier-run" on "dossier/run.requested". Start (the guard, then the selection), then per
// selected candidate in selection order: one ClinicalTrials.gov search, a support and a contrary literature trace, the
// judge on the first ≤ 3 available records of each trace (one call per step, inside the run's spend gate), a judged
// copy of each trace, and the candidate's review. Each search step starts with the run's halt (a bounded read); a halted
// run (cancel, its 008c limits, or the dossier deadline) gets a partial review for every selected candidate not yet
// reviewed, and the function returns without throwing. A source step that fails after its retries is recorded
// (`failed: <step id>`) and the candidate's review still runs. A retried step reuses what an earlier attempt saved.
// Steps return ids and states, and a judge step its proposal.
//
// Per-run calls: ≤ 10 candidates × 2 traces (≤ 1 Exa call each) and × ≤ 3 judge steps each, asserted against the run
// estimate in lib/dossier-run.ts; a judge step retried after a thrown error may pay again, and a source step that fails
// before its save fetches again on each retry (≤ 1 + DOSSIER_STEP_RETRIES = 4 Exa calls a trace, each inside the run's
// spend gate). Every step fits STEP_MS_MAX under the route's maxDuration 60 s.

import { setTimeout as delay } from "node:timers/promises"
import { Inngest, NonRetriableError } from "inngest"
import { z } from "zod/v4"
import { assert } from "./assert"
import { CTGOV_TERMS, type SearchDeps } from "./ctgov"
import type { Db } from "./db"
import { getDossierRun, getSavedRetrieval, refreshReview, startDossierRun, type SavedRetrieval } from "./dossier-records"
import {
  claimTexts,
  discoveryQueries,
  DossierRunError,
  dossierOptions,
  pubmedNameAllowed,
  pubmedQueries,
  STEP_MS_MAX,
  STEP_SAVE_MARGIN_MS,
  type DossierOptions,
  type DossierRunV1,
  type SourceName,
} from "./dossier-run"
import { GateBGuardError } from "./gate-b-guard"
import { callJudge, judgeConfig, judgedProposals, judgeOrder, proposeForRecord, type JudgeConfig } from "./literature-judge"
import { getLiteratureTrace, getLiteratureTraces, LiteratureRecordError, saveLiteratureTrace, type JudgeV1, type LiteratureClaim, type ProposalV1 } from "./literature-records"
import { reportError, setRunContext, traced } from "./observability"
import type { LiteratureCapture, TraceDeps } from "./pubmed"
import { searchTrialsForRun, traceLiteratureForRun, type RunDisease } from "./run-retrieval"
import { isRunId } from "./runs"
import { HALT_READ_MS_MAX, readHaltWithin, readRunHalt, type RunHalt } from "./spend"
import { createInngestClient } from "./stage1-job-workflow"
import { saveTrialSearch, TrialRecordError } from "./trial-records"

export const DOSSIER_RUN_EVENT = "dossier/run.requested"
export const DOSSIER_STEP_RETRIES = 3
/** One judge call's whole time, retries included (lib/llm.ts's maxTotalMs; the LLM policy allows ≤ 50 s in a 60 s route). */
export const JUDGE_CALL_MS_MAX = 40_000
const DISCOVERY_STEP = "dossier_discovery"
const JUDGE_STEP = "dossier_judge"
const KINDS = ["support", "contrary"] as const
type Kind = (typeof KINDS)[number]
// A judge step is one bounded halt read, one call and its reads; its save is the next step's.
assert(HALT_READ_MS_MAX + JUDGE_CALL_MS_MAX + STEP_SAVE_MARGIN_MS <= STEP_MS_MAX && JUDGE_CALL_MS_MAX <= 50_000, "dossier-workflow: a judge step does not fit STEP_MS_MAX")

export interface DossierWorkflowDeps {
  db: Db
  /** The pinned options a new dossier run records; a replay uses the stored ones. */
  options: DossierOptions
  trials: Omit<SearchDeps, "halt">
  literature: Omit<TraceDeps, "halt" | "discover">
  /** LITERATURE_JUDGE_MODEL's judge; null: no judge step, every passage stays pending_review. */
  judge: JudgeConfig | null
  /** Milliseconds. */
  now: () => number
  /** Where a caught step failure is reported; default lib/observability.ts's reportError (Sentry). */
  report?: (where: string, error: unknown) => void
}

/** The deployed dependencies: global fetch at call time, the pinned options, the NCBI credentials and judge from the environment. */
export function defaultDossierDeps(db: Db, env: Readonly<Record<string, string | undefined>> = process.env): DossierWorkflowDeps {
  const sleep = (ms: number) => delay(ms)
  const fetcher: typeof fetch = (input, init) => globalThis.fetch(input, init)
  const trimmed = (value: string | undefined) => (value === undefined || value.trim() === "" ? null : value.trim())
  return {
    db,
    options: dossierOptions(env),
    trials: { fetch: fetcher, now: Date.now, sleep },
    literature: { fetch: fetcher, now: Date.now, sleep, credentials: { ncbiApiKey: trimmed(env.NCBI_API_KEY), ncbiEmail: trimmed(env.NCBI_EMAIL) } },
    judge: judgeConfig(env),
    now: Date.now,
  }
}

const EventDataSchema = z.strictObject({ runId: z.string().refine(isRunId, "not a uuid"), ownerId: z.string().min(1) })
export type DossierEventData = z.infer<typeof EventDataSchema>

/** The steps the workflow uses; Inngest's `step` in production, a plain stand-in in tests. */
export interface DossierSteps {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>
}

interface Started {
  dossierRunId: string
  disease: RunDisease & { name: string }
  candidates: { candidateId: string; drugName: string }[]
  options: DossierOptions
  /** ms since the epoch: the dossier run's own deadline (the run's 008c deadline is read by the halt). */
  deadlineMs: number
}

export interface DossierRunOutcome {
  dossierRunId: string
  reviewed: number
  halted: string | null
}

const NOT_CONFIGURED: JudgeV1 = { state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }

/** A refusal no retry can change, as Inngest's non-retriable error. */
function permanent(error: unknown): never {
  const refusal = error instanceof DossierRunError || error instanceof GateBGuardError || error instanceof TrialRecordError || error instanceof LiteratureRecordError
  if (refusal) throw new NonRetriableError(error.message, { cause: error })
  throw error
}

/** The run's halt or the dossier deadline as the word a missing source records, or null; the read bounded by the deadline. */
async function haltWord(deps: DossierWorkflowDeps, runId: string, deadlineMs: number): Promise<string | null> {
  const halt = await readHaltWithin(() => readRunHalt(deps.db, runId), deadlineMs - deps.now(), "dossier_halt")
  if (halt === "deadline") return "deadline"
  if (halt === "halt_failed") return "stopped: halt_failed"
  return halt === null ? null : `stopped: ${halt.state === "cancelled" ? "cancelled" : halt.reason}`
}

/** What the run already saved for candidate i (a retried step reuses it, never paying twice for a saved record). */
async function savedOf(deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number): Promise<SavedRetrieval> {
  const c = s.candidates[i]
  const saved = await getSavedRetrieval(deps.db, data.ownerId, data.runId, c.candidateId, claimTexts(c.drugName, s.disease.name), deps.judge?.model ?? null)
  assert(saved !== null, "savedOf: the run vanished")
  return saved
}

/**
 * Start: the dossier run (guard, plan, selection; a replay returns the same row). A resumed run whose stored dossier
 * run differs from today's (options or selection changed since) goes on with the stored one. Its errors fail the run.
 */
async function startStep(deps: DossierWorkflowDeps, data: DossierEventData): Promise<Started> {
  let started: { dossierRunId: string; dossierRun: DossierRunV1 } | null
  try {
    started = await startDossierRun(deps.db, data.ownerId, data.runId, deps.options)
  } catch (error) {
    if (!(error instanceof DossierRunError && error.kind === "conflict")) permanent(error)
    const stored = await getDossierRun(deps.db, data.ownerId, data.runId)
    assert(stored?.dossierRun != null, "startStep: a conflict with no stored dossier run")
    started = { dossierRunId: stored.dossierRun.id, dossierRun: stored.dossierRun.record }
  }
  if (started === null) throw new NonRetriableError(`${DOSSIER_RUN_EVENT}: run ${data.runId} is not the owner's`)
  const { disease, selection, options } = started.dossierRun
  return {
    dossierRunId: started.dossierRunId,
    disease: { mondoId: disease.mondo_id, primekgGroupId: disease.primekg_group_id, name: disease.name },
    candidates: selection.selected.map((x) => ({ candidateId: x.candidate_id, drugName: x.drug_name })),
    options,
    deadlineMs: deps.now() + options.dossier_deadline_ms,
  }
}

/** One ClinicalTrials.gov search for the candidate, saved; a retry reuses a search saved before. */
async function trialsStep(deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number): Promise<{ halt: string | null; searchId: string | null }> {
  const halt = await haltWord(deps, data.runId, s.deadlineMs)
  if (halt !== null) return { halt, searchId: null }
  const c = s.candidates[i]
  try {
    const before = await savedOf(deps, data, s, i)
    if (before.searchId !== null) return { halt: null, searchId: before.searchId }
    const query = { intervention: c.drugName, condition: s.disease.name }
    const capture = await searchTrialsForRun({ db: deps.db, runId: data.runId, disease: s.disease, options: { ...s.options.trials, query } }, deps.trials)
    const saved = await saveTrialSearch(deps.db, data.ownerId, data.runId, { candidateId: c.candidateId, capture, terms: CTGOV_TERMS })
    assert(saved !== null, "trialsStep: the run or candidate vanished")
    return { halt: null, searchId: saved.searchId }
  } catch (error) {
    return permanent(error)
  }
}

type Traced = { halt: string | null; traceId: string | null; pmids: string[]; refused: boolean }

/**
 * One literature trace of one pinned claim, saved without a judge; the PMIDs the judge steps take, in search order. A
 * name PubMed's query cannot carry sends nothing (`refused`; the review records query_refused). A retry reuses a raw
 * trace saved before.
 */
async function traceStep(deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number, kind: Kind): Promise<Traced> {
  const halt = await haltWord(deps, data.runId, s.deadlineMs)
  if (halt !== null) return { halt, traceId: null, pmids: [], refused: false }
  const c = s.candidates[i]
  if (!pubmedNameAllowed(c.drugName) || !pubmedNameAllowed(s.disease.name)) return { halt: null, traceId: null, pmids: [], refused: true }
  const order = (capture: LiteratureCapture) => (deps.judge === null ? [] : judgeOrder(capture, s.options.judge_records_per_trace_max))
  try {
    const saved$ = await savedOf(deps, data, s, i)
    const before = saved$.raw[kind]
    if (before !== null) {
      // A judged copy already saved: a rerun pays no judge call.
      if (saved$.judged[kind] !== null) return { halt: null, traceId: before, pmids: [], refused: false }
      const loaded = await getLiteratureTrace(deps.db, data.ownerId, data.runId, c.candidateId, before)
      assert(loaded !== null, "traceStep: a saved trace vanished")
      return { halt: null, traceId: before, pmids: order(loaded.capture), refused: false }
    }
    const query = { pubmed: pubmedQueries(c.drugName, s.disease.name)[kind], discovery: discoveryQueries(c.drugName, s.disease.name)[kind] }
    const capture = await traceLiteratureForRun({ db: deps.db, runId: data.runId, disease: s.disease, options: { ...s.options.literature, query }, discoveryStep: DISCOVERY_STEP }, deps.literature)
    const claim: LiteratureClaim = {
      text: claimTexts(c.drugName, s.disease.name)[kind],
      subject: { drug_name: c.drugName, relation: "candidate", basis: null },
      disease: { mondo_id: s.disease.mondoId, name: s.disease.name },
    }
    const saved = await saveLiteratureTrace(deps.db, data.ownerId, data.runId, { candidateId: c.candidateId, capture, claim, judge: NOT_CONFIGURED, proposals: [], confirmations: [] })
    assert(saved !== null, "traceStep: the run or candidate vanished")
    return { halt: null, traceId: saved.traceId, pmids: order(capture), refused: false }
  } catch (error) {
    return permanent(error)
  }
}

/**
 * One judge call on one record, inside the run's spend gate: a request trace with the run context set, so lib/llm.ts
 * reserves against the run's ledger under step dossier_judge, and a cancelled or exhausted run sends nothing. The halt
 * is read once, bounded by the dossier deadline, inside proposeForRecord; a halt is the proposal's `stopped:` failure.
 */
async function judgeStep(deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number, traceId: string, pmid: string): Promise<{ halt: string | null; proposal: ProposalV1 | null }> {
  const judge = deps.judge
  if (deps.now() >= s.deadlineMs) return { halt: "deadline", proposal: null }
  if (judge === null) return { halt: null, proposal: null }
  const loaded = await getLiteratureTrace(deps.db, data.ownerId, data.runId, s.candidates[i].candidateId, traceId)
  assert(loaded !== null, "judgeStep: the trace vanished")
  const halt = async (): Promise<RunHalt | null | "halt_failed"> => {
    const read = await readHaltWithin(() => readRunHalt(deps.db, data.runId), Math.max(0, s.deadlineMs - deps.now()), JUDGE_STEP)
    return read === "deadline" ? { state: "stopped", reason: "deadline" } : read
  }
  const out: { proposal: ProposalV1 | null } = { proposal: null }
  const call = traced(JUDGE_STEP, async () => {
    setRunContext(data.ownerId, data.runId, JUDGE_STEP)
    out.proposal = await proposeForRecord(loaded.capture, loaded.saved.trace.claim.text, judge, pmid, {
      call: (request) => callJudge(request, { maxTotalMs: JUDGE_CALL_MS_MAX }),
      now: deps.now,
      halt,
    })
    return new Response(null)
  })
  await call()
  const proposal = out.proposal
  assert(proposal !== null, "judgeStep: no proposal")
  return { halt: proposal.failure?.startsWith("stopped: ") ? proposal.failure : null, proposal }
}

/**
 * The judged copy of a trace: the same capture, the judge used and its proposals (no new call), and the confirmations
 * of the newest trace of that claim. A retry reuses a judged copy saved before.
 */
async function judgedStep(deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number, kind: Kind, traceId: string, proposals: ProposalV1[]): Promise<{ traceId: string }> {
  const judge = deps.judge
  assert(judge !== null, "judgedStep: no judge")
  const candidateId = s.candidates[i].candidateId
  try {
    const before = (await savedOf(deps, data, s, i)).judged[kind]
    if (before !== null) return { traceId: before }
    const loaded = await getLiteratureTrace(deps.db, data.ownerId, data.runId, candidateId, traceId)
    assert(loaded !== null, "judgedStep: the trace vanished")
    const { claim } = loaded.saved.trace
    const traces = await getLiteratureTraces(deps.db, data.ownerId, data.runId, candidateId)
    assert(traces !== null, "judgedStep: the run vanished")
    const newest = traces.filter((t) => t.trace.claim.text === claim.text).at(-1)
    const judged = judgedProposals(loaded.capture, judge, proposals)
    const confirmations = newest?.trace.confirmations ?? loaded.saved.trace.confirmations
    const saved = await saveLiteratureTrace(deps.db, data.ownerId, data.runId, { candidateId, capture: loaded.capture, claim, ...judged, confirmations })
    assert(saved !== null, "judgedStep: the run or candidate vanished")
    return { traceId: saved.traceId }
  } catch (error) {
    return permanent(error)
  }
}

async function reviewStep(deps: DossierWorkflowDeps, data: DossierEventData, candidateId: string, notRequested: Partial<Record<SourceName, string>>): Promise<{ reviewId: string; seq: number }> {
  try {
    const saved = await refreshReview(deps.db, data.ownerId, data.runId, candidateId, notRequested)
    assert(saved !== null, "reviewStep: the run vanished")
    return { reviewId: saved.reviewId, seq: saved.seq }
  } catch (error) {
    return permanent(error)
  }
}

/** A source step's outcome: its result, or the step id that failed after its retries (the source records `failed: <id>`). */
async function guarded<T>(step: DossierSteps, deps: DossierWorkflowDeps, id: string, fn: () => Promise<T>): Promise<{ ok: T } | { failed: string }> {
  try {
    return { ok: await step.run(id, fn) }
  } catch (error) {
    // The step's own retries are spent; the review still runs and names it (failure case 9). Losing every later
    // candidate's review would be worse than going on, so even an AssertionError is caught here, and reported.
    ;(deps.report ?? reportError)(`dossier.${id}`, error)
    return { failed: `failed: ${id}` }
  }
}

/**
 * One trace, its judge steps and its judged copy. The halt word that ended it, or the failed step's word when the trace
 * itself failed. A halt or a failed judge step keeps the proposals made before it (saved in the judged copy).
 */
async function traceAndJudge(step: DossierSteps, deps: DossierWorkflowDeps, data: DossierEventData, s: Started, i: number, kind: Kind): Promise<{ halt: string | null; failed: string | null }> {
  const traced = await guarded(step, deps, `${kind}-${i}`, () => traceStep(deps, data, s, i, kind))
  if ("failed" in traced) return { halt: null, failed: traced.failed }
  if (traced.ok.halt !== null || traced.ok.traceId === null) return { halt: traced.ok.halt, failed: null }
  const traceId = traced.ok.traceId
  const proposals: ProposalV1[] = []
  let halt: string | null = null
  // Bounded: at most judge_records_per_trace_max PMIDs (judgeOrder's slice).
  for (const [k, pmid] of traced.ok.pmids.entries()) {
    const judged = await guarded(step, deps, `judge-${i}-${kind}-${k}`, () => judgeStep(deps, data, s, i, traceId, pmid))
    if ("failed" in judged) break
    if (judged.ok.halt !== null) {
      halt = judged.ok.halt
      break
    }
    if (judged.ok.proposal !== null) proposals.push(judged.ok.proposal)
  }
  if (proposals.length > 0) await guarded(step, deps, `judged-${i}-${kind}`, () => judgedStep(deps, data, s, i, kind, traceId, proposals))
  return { halt, failed: null }
}

/**
 * The function body: start, then each selected candidate's searches, judge steps and review. A failed source step is
 * recorded and the candidate's review still runs; on a halt every selected candidate not yet reviewed gets a partial
 * review naming it, and the run returns.
 */
export async function runDossier(step: DossierSteps, deps: DossierWorkflowDeps, input: unknown): Promise<DossierRunOutcome> {
  const parsed = EventDataSchema.safeParse(input)
  if (!parsed.success) throw new NonRetriableError(`${DOSSIER_RUN_EVENT}: event data does not parse`)
  const data = parsed.data
  const s = await step.run("start", () => startStep(deps, data))
  let halt: string | null = null
  let reviewed = 0
  // Bounded: at most candidates_max (≤ DOSSIER_CANDIDATES_MAX) candidates.
  for (const [i, c] of s.candidates.entries()) {
    const failed: Partial<Record<SourceName, string>> = {}
    if (halt === null) {
      const trials = await guarded(step, deps, `trials-${i}`, () => trialsStep(deps, data, s, i))
      if ("failed" in trials) failed.trials = trials.failed
      else halt = trials.ok.halt
    }
    for (const kind of KINDS) {
      if (halt !== null) continue
      const out = await traceAndJudge(step, deps, data, s, i, kind)
      halt = out.halt
      if (out.failed !== null) failed[kind] = out.failed
    }
    const word = (name: SourceName) => failed[name] ?? halt ?? undefined
    const notRequested = { trials: word("trials"), support: word("support"), contrary: word("contrary") }
    // Guarded too: a failed review loses this candidate's review only, not every later one's; the candidate stays
    // unreviewed, which the route's POST answers by resuming the run.
    const review = await guarded(step, deps, `review-${i}`, () => reviewStep(deps, data, c.candidateId, notRequested))
    if ("ok" in review) reviewed++
  }
  return { dossierRunId: s.dossierRunId, reviewed, halted: halt }
}

export function createDossierRunFunction(inngest: Inngest, deps: () => DossierWorkflowDeps) {
  return inngest.createFunction(
    {
      id: "dossier-run",
      triggers: [{ event: DOSSIER_RUN_EVENT }],
      retries: DOSSIER_STEP_RETRIES,
      // One dossier function run per run at a time: an event for a run whose function is still running is skipped, a
      // later one (the route's resume) runs. [INFERENCE] skip is not proven atomic for two near-simultaneous events;
      // two runs at once are still safe: each step reuses what the other saved, and the run holds one dossier run row.
      singleton: { key: "event.data.runId", mode: "skip" },
      // One step at a time per run, and one dossier step at a time across the app: so one literature trace at a time
      // (NCBI's 3 requests a second is per address), at the cost of serializing every dossier run.
      concurrency: [{ key: "event.data.runId", limit: 1 }, { limit: 1 }],
    },
    async ({ event, step }) => {
      // Step outputs are plain JSON (ids, states, words, proposals), so Inngest's Jsonify<T> is T itself.
      const steps: DossierSteps = { run: <T>(id: string, fn: () => Promise<T>) => step.run(id, fn) as Promise<T> }
      return runDossier(steps, deps(), event.data)
    }
  )
}

// ---------- the event ----------

type DossierEvent = { name: typeof DOSSIER_RUN_EVENT; data: DossierEventData }
let sendOverride: ((event: DossierEvent) => Promise<void>) | null = null
let client: Inngest | null = null

/** Test seam: replaces the Inngest send for POST /api/runs/{id}/dossiers; null restores it. */
export function setDossierEventSender(send: ((event: DossierEvent) => Promise<void>) | null): void {
  sendOverride = send
}

/** Sends "dossier/run.requested" for the run (the route has checked owner, plan, approval, manifest and guard). */
export async function sendDossierRunEvent(data: DossierEventData): Promise<void> {
  const event: DossierEvent = { name: DOSSIER_RUN_EVENT, data }
  if (sendOverride !== null) return sendOverride(event)
  client ??= createInngestClient()
  await client.send(event)
}
