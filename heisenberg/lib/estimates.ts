// What a run may cost, and what one paid attempt reserves (slice 008c). Pure: no I/O, no clock.
// Money is integer micro-USD (µUSD, 1e-6 USD); tokens are counted separately because the token
// ceiling does not depend on the provider. Every limit is a named constant with its unit and reason.

import { createHash } from "node:crypto"
import { assert } from "./assert"

export type RunMode = "fast" | "deep"
export const RUN_MODES = ["fast", "deep"] as const
/** Absent mode means deep, so today's browser flow keeps its 1,000,000 tokens and 200 route calls. */
export const DEFAULT_RUN_MODE = "deep" as const

/** What a run does after stage 1: today's docking pipeline, or the disease-first dossier (slice 010c, D9; Deep only). */
export type RunPlan = "docking_first" | "disease_dossier"
export const RUN_PLANS = ["docking_first", "disease_dossier"] as const
/** The plans a mode allows: a dossier run needs Deep's dossiers, deadline and budget. */
export const plansFor = (mode: RunMode): readonly RunPlan[] => (mode === "deep" ? RUN_PLANS : ["docking_first"])

/** A plan the mode does not allow (a Fast dossier run); POST /api/runs answers it 422 before any estimate. */
export class PlanError extends Error {
  name = "PlanError"
  constructor(readonly kind: "plan_requires_deep") {
    super(kind)
  }
}

export interface Ceilings {
  /** ms from approval to the last moment a paid attempt may start (v3 §7: 10 and 60 minutes). */
  deadlineMs: number
  /** Eligible candidates saved (CANDIDATES_PER_RUN_MAX, 008b). */
  candidatesMax: number
  /** Candidate dossiers (v3 §7: candidates with a locked prediction); the database trigger `dossier_entries_dossier_cap` enforces it (009). */
  dossiersMax: number
  /** LLM tokens, prompt plus completion: Deep is the old default, Fast is 3x a ~80,000-token review plus report. */
  tokensMax: number
  /** µUSD of spend plus open reservations (the user's confirmation: $2.50 and $10.00). */
  microusdMax: number
  /** LLM and Exa attempts open at once; the database counter `runs.in_flight` enforces it. */
  llmInFlightMax: number
  /** Paid route calls (claimRunCall); Deep is the old MAX_CALLS_PER_RUN. */
  routeCallsMax: number
  /** Modal docking submits: 2 rounds x 2 jobs of at most 50 pairs; Fast does no docking. */
  dockSubmitsMax: number
}

export const CEILINGS: Readonly<Record<RunMode, Ceilings>> = {
  fast: {
    deadlineMs: 600_000,
    candidatesMax: 100,
    dossiersMax: 0,
    tokensMax: 250_000,
    microusdMax: 2_500_000,
    llmInFlightMax: 2,
    routeCallsMax: 80,
    dockSubmitsMax: 0,
  },
  deep: {
    deadlineMs: 3_600_000,
    candidatesMax: 100,
    dossiersMax: 10,
    tokensMax: 1_000_000,
    microusdMax: 10_000_000,
    llmInFlightMax: 4,
    routeCallsMax: 200,
    dockSubmitsMax: 4,
  },
}

type Env = Readonly<Record<string, string | undefined>>

/** An environment variable can only lower a ceiling: a positive integer below the pinned one, else the pinned one. */
const lowered = (pinned: number, raw: string | undefined) => {
  // Plain digits only: "1e3", "0x10" and " 5" are not what an operator meant, so they are ignored, not read as numbers.
  const n = raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : 0
  return Number.isSafeInteger(n) && n > 0 ? Math.min(pinned, n) : pinned
}

export function ceilingsFor(mode: RunMode, env: Env = process.env): Ceilings {
  const pinned = CEILINGS[mode]
  return {
    ...pinned,
    tokensMax: lowered(pinned.tokensMax, env.MAX_TOKENS_PER_RUN),
    routeCallsMax: lowered(pinned.routeCallsMax, env.MAX_CALLS_PER_RUN),
    microusdMax: lowered(pinned.microusdMax, env.MAX_SPEND_MICROUSD_PER_RUN),
  }
}

/** The day the rates below were read from the vendors' own pages; a rate change is a reviewed change and a new date. */
export const RATES_AS_OF = "2026-12-10" as const
/** HTTP attempts one logical LLM call may make (transport retries and the structured re-ask together). */
export const ATTEMPTS_PER_CALL_MAX = 4 as const
/** Attempts of one call that may end charged (`measured` or `estimate_unconfirmed`); a refused one is free. */
export const CHARGED_ATTEMPTS_PER_CALL_MAX = 2 as const
/** `max_completion_tokens` / `max_tokens` in every request: each model's own maximum output, so no reply is cut shorter than the model allows. */
export const OUTPUT_TOKENS_MAX = 128_000 as const
/** Bytes of messages one request may carry; a token covers at least one byte, so this bounds the prompt's tokens. */
export const INPUT_BYTES_MAX = 200_000 as const
/** Tokens of chat framing around the messages (role markers, separators): the second assumption of the 0-overshoot claim. */
export const CHAT_FRAMING_TOKENS = 64 as const
/** ms between tries for a slot when only `concurrency` refused. */
export const CONCURRENCY_POLL_MS = 250 as const
/** ms a call waits for a slot in total, inside its own maxTotalMs, then fails with RunBudgetError. */
export const CONCURRENCY_WAIT_MS_MAX = 30_000 as const
/** ms between reads of runs.cancelled_at while a call is in flight: bounds how long a cancelled request stays open. */
export const CANCEL_POLL_MS = 1_000 as const
/** Reservation rows per run: a safety cap on a retry storm, not a money limit. */
export const RESERVATIONS_PER_RUN_MAX = 2_000 as const
/** Stage 1 is a local lookup of pinned data and costs nothing today; 014c's docking sets a price. */
export const STAGE1_JOB_MICROUSD = 0 as const
/**
 * One docking submit's worst case, µUSD (Modal CPU, read 2026-12-10): 50 pairs x 600 s x (2 cores x $0.0000131 +
 * 4 GiB x $0.00000222) + 3,600 s x (0.25 core x $0.0000131 + 0.5 GiB x $0.00000222) = $1.0524 + $0.0159, rounded up.
 */
export const DOCK_SUBMIT_MICROUSD = 1_070_000 as const

/** nano-USD per token (a price per 1M tokens in USD times 1,000), rounded up when turned into µUSD. */
export const LLM_RATES: Readonly<Record<string, { inNanoUsdPerToken: number; outNanoUsdPerToken: number }>> = {
  "openai:gpt-5.6-terra": { inNanoUsdPerToken: 2_000, outNanoUsdPerToken: 12_000 },
  // The literature judge (slice 010b), read on developers.openai.com 2026-12-11 ($2 in, $10 out per 1M tokens).
  "openai:gpt-6.2-sol": { inNanoUsdPerToken: 2_000, outNanoUsdPerToken: 10_000 },
  "glm:glm-5.3": { inNanoUsdPerToken: 1_400, outNanoUsdPerToken: 4_400 },
}

/** µUSD for these token counts at the model's rate, rounded up (a unit of µUSD is 1,000 nano-USD). */
export function llmCostMicrousd(provider: "openai" | "glm", model: string, inTokens: number, outTokens: number): number {
  const rate = LLM_RATES[`${provider}:${model}`]
  if (!rate) throw new Error(`no rate for ${provider}:${model}`)
  return Math.ceil((inTokens * rate.inNanoUsdPerToken + outTokens * rate.outNanoUsdPerToken) / 1000)
}

/**
 * The worst case of one LLM attempt: the prompt's tokens never exceed its bytes plus the framing, and the
 * reply never exceeds the output cap the request carries. A reply above it is an overrun, recorded.
 */
export function llmReservation(
  provider: "openai" | "glm",
  model: string,
  promptBytes: number
): { tokens: number; microusd: number } {
  if (promptBytes > INPUT_BYTES_MAX) throw new Error(`prompt_too_large: ${promptBytes} bytes, at most ${INPUT_BYTES_MAX}`)
  const inTokens = promptBytes + CHAT_FRAMING_TOKENS
  return { tokens: inTokens + OUTPUT_TOKENS_MAX, microusd: llmCostMicrousd(provider, model, inTokens, OUTPUT_TOKENS_MAX) }
}

/** Exa /search, type auto: $7.00 per 1,000 requests plus $1.00 per 1,000 results above 10. */
export function exaReservation(numResults: number): number {
  return 7_000 + 1_000 * Math.max(0, numResults - 10)
}

export interface RunEstimate {
  /** 1: a docking_first estimate, whose bytes predate plans (no `plan` key); 2: a plan other than docking_first. */
  estimate_version: 1 | 2
  /** Present exactly on version 2. */
  plan?: "disease_dossier"
  mode: RunMode
  rates_as_of: string
  gpu: false
  ceilings: Ceilings
  stages: {
    step: string
    kind: "llm" | "exa" | "dock" | "stage1" | "ctgov" | "pubmed"
    calls_max: number
    tokens_expected: number
    microusd_expected: number
    microusd_max: number
  }[]
  expected_total_microusd: number
  expected_total_tokens: number
}

export const FAST_STEPS: readonly string[] = ["stage1_candidates", "stage1_treatment_overlap", "review", "report"]
export const DEEP_STEPS: readonly string[] = [...FAST_STEPS, "structures", "analyze", "expand", "dock", "paper"]
/** No structure, analyze, expand, dock, paper, review or report step: a dossier run cannot start a docking job. */
export const DOSSIER_STEPS: readonly string[] = ["stage1_candidates", "stage1_treatment_overlap", "dossier_trials", "dossier_literature", "dossier_discovery", "dossier_judge"]

/** The steps a run of this mode and plan may take, in order; throws PlanError for a plan the mode does not allow. */
export function stepsFor(mode: RunMode, plan: RunPlan): readonly string[] {
  if (!plansFor(mode).includes(plan)) throw new PlanError("plan_requires_deep")
  switch (plan) {
    case "docking_first":
      return mode === "fast" ? FAST_STEPS : DEEP_STEPS
    case "disease_dossier":
      return DOSSIER_STEPS
    default: {
      const never: never = plan
      throw new Error(`unknown plan ${String(never)}`)
    }
  }
}

/** A dossier judge call as planned (010b's measured calls: at most 1,422 input and 437 output tokens, 7,214 µUSD; ~2.8x headroom). */
export const JUDGE_CALL_MICROUSD_PLANNED = 20_000
export const JUDGE_CALL_TOKENS_PLANNED = 5_000
/** Per dossier candidate: one trial search and two literature traces (support, contrary), at most one Exa call a trace. */
export const DOSSIER_TRACES_PER_CANDIDATE = 2
/** Judge calls per trace (010c D6: the first 3 available records). */
const DOSSIER_JUDGE_CALLS_PER_TRACE = 3
export const DOSSIER_EXA_CALLS_MAX = 20
export const DOSSIER_JUDGE_CALLS_MAX = 60
/** ClinicalTrials.gov attempts per run: 10 searches x (1 version + 2 pages + 20 studies) x 3 attempts (asserted against ctgov.ts's caps in run-retrieval.ts). */
export const DOSSIER_CTGOV_ATTEMPTS_MAX = 690
/** NCBI and PMC attempts per run: 10 x 2 traces x LIT_REQUESTS_MAX 45 x 3 attempts (asserted against pubmed.ts's caps in run-retrieval.ts). */
export const DOSSIER_PUBMED_ATTEMPTS_MAX = 2_700
assert(DOSSIER_EXA_CALLS_MAX === CEILINGS.deep.dossiersMax * DOSSIER_TRACES_PER_CANDIDATE, "DOSSIER_EXA_CALLS_MAX is one Exa call per trace")
assert(
  DOSSIER_JUDGE_CALLS_MAX === CEILINGS.deep.dossiersMax * DOSSIER_TRACES_PER_CANDIDATE * DOSSIER_JUDGE_CALLS_PER_TRACE,
  "DOSSIER_JUDGE_CALLS_MAX is 3 judge calls per trace"
)

// Expected per stage, estimated and not measured: a typical call is ~9,000 tokens and ~$0.06 (gpt-5.6-terra),
// the review adds one Exa search. calls_max is the route's own call count (see lib/runs.ts's old note).
const LLM_STAGE: Record<string, { calls: number; tokens: number; microusd: number }> = {
  review: { calls: 5, tokens: 45_000, microusd: 360_000 },
  structures: { calls: 2, tokens: 18_000, microusd: 120_000 },
  analyze: { calls: 4, tokens: 36_000, microusd: 240_000 },
  expand: { calls: 4, tokens: 36_000, microusd: 240_000 },
  report: { calls: 3, tokens: 27_000, microusd: 180_000 },
  paper: { calls: 4, tokens: 36_000, microusd: 240_000 },
}

/** The worst case of one attempt at a typical 21,000-byte prompt: what a stage's microusd_max multiplies. */
const TYPICAL_PROMPT_BYTES = 21_000

/** One stage of a docking_first estimate, exactly as version 1 wrote it. */
function dockingStage(step: string, ceilings: Ceilings, attempt: number): RunEstimate["stages"][number] {
  if (step.startsWith("stage1_")) {
    return { step, kind: "stage1", calls_max: 1, tokens_expected: 0, microusd_expected: STAGE1_JOB_MICROUSD, microusd_max: STAGE1_JOB_MICROUSD }
  }
  if (step === "dock") {
    const total = DOCK_SUBMIT_MICROUSD * ceilings.dockSubmitsMax
    return { step, kind: "dock", calls_max: ceilings.dockSubmitsMax, tokens_expected: 0, microusd_expected: total, microusd_max: total }
  }
  const s = LLM_STAGE[step]
  return {
    step,
    kind: "llm",
    calls_max: s.calls,
    tokens_expected: s.tokens,
    microusd_expected: s.microusd,
    // A stage can never cost more than the run's ceiling, whatever its calls would reserve.
    microusd_max: Math.min(ceilings.microusdMax, s.calls * attempt),
  }
}

/** The disease_dossier stages (010c D9). ClinicalTrials.gov and NCBI are free; Exa settles at its reservation. */
function dossierStages(ceilings: Ceilings): RunEstimate["stages"] {
  const stage1 = { calls_max: 1, tokens_expected: 0, microusd_expected: STAGE1_JOB_MICROUSD, microusd_max: STAGE1_JOB_MICROUSD }
  const free = { tokens_expected: 0, microusd_expected: 0, microusd_max: 0 }
  const exa = DOSSIER_EXA_CALLS_MAX * exaReservation(10)
  const judgeAttempt = llmReservation("openai", "gpt-6.2-sol", TYPICAL_PROMPT_BYTES).microusd
  return [
    { step: "stage1_candidates", kind: "stage1", ...stage1 },
    { step: "stage1_treatment_overlap", kind: "stage1", ...stage1 },
    { step: "dossier_trials", kind: "ctgov", calls_max: DOSSIER_CTGOV_ATTEMPTS_MAX, ...free },
    { step: "dossier_literature", kind: "pubmed", calls_max: DOSSIER_PUBMED_ATTEMPTS_MAX, ...free },
    { step: "dossier_discovery", kind: "exa", calls_max: DOSSIER_EXA_CALLS_MAX, tokens_expected: 0, microusd_expected: exa, microusd_max: exa },
    {
      step: "dossier_judge",
      kind: "llm",
      calls_max: DOSSIER_JUDGE_CALLS_MAX,
      tokens_expected: DOSSIER_JUDGE_CALLS_MAX * JUDGE_CALL_TOKENS_PLANNED,
      microusd_expected: DOSSIER_JUDGE_CALLS_MAX * JUDGE_CALL_MICROUSD_PLANNED,
      // Every judge attempt reserves the 128,000-token output cap; as for the docking_first stages, a stage never exceeds the run's ceiling.
      microusd_max: Math.min(ceilings.microusdMax, DOSSIER_JUDGE_CALLS_MAX * judgeAttempt),
    },
  ]
}

/** The run's estimate: version 1 for docking_first (its bytes unchanged since 008c), version 2 with its plan otherwise. */
export function estimateRun(mode: RunMode, plan: RunPlan, env: Env = process.env): RunEstimate {
  const ceilings = ceilingsFor(mode, env)
  const steps = stepsFor(mode, plan)
  let head: Pick<RunEstimate, "estimate_version" | "plan">
  let stages: RunEstimate["stages"]
  if (plan === "docking_first") {
    const attempt = llmReservation("openai", "gpt-5.6-terra", TYPICAL_PROMPT_BYTES).microusd
    head = { estimate_version: 1 }
    stages = steps.map((step) => dockingStage(step, ceilings, attempt))
  } else {
    head = { estimate_version: 2, plan }
    stages = dossierStages(ceilings)
  }
  assert(stages.map((s) => s.step).join(",") === steps.join(","), "estimateRun: the stages are not the plan's steps")
  return {
    ...head,
    mode,
    rates_as_of: RATES_AS_OF,
    gpu: false,
    ceilings,
    stages,
    expected_total_microusd: stages.reduce((n, s) => n + s.microusd_expected, 0),
    expected_total_tokens: stages.reduce((n, s) => n + s.tokens_expected, 0),
  }
}

/**
 * A copy of lib/candidate-records.ts's canonicalJson (keys sorted, no whitespace), kept equal by a test. It is not
 * imported from there because candidate-records imports lib/runs.ts, which imports this file: that load-time cycle
 * fails with "Cannot access 'isRunId' before initialization" when lib/runs.ts is the entry point.
 */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

/** sha256 of the estimate's canonical JSON: what an approval names, so it approves exactly this estimate. */
export function estimateSha256(estimate: RunEstimate): string {
  return createHash("sha256").update(canonicalJson(estimate), "utf8").digest("hex")
}
