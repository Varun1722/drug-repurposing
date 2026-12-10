// A stage 1 job as an Inngest workflow (slices 008a, 008s): reserve a stage_jobs row with the request's
// digest, submit the job by idempotency key with the service epoch saved at reserve, poll it, read and
// verify its artifact, and commit the result's hash plus one charge; then (008b) save the artifact's
// records and the stage's result row. Each step makes at most one HTTP call (a poll that finds the job
// done, and the save step, make two: the status and the artifact) and a few SQL statements (the run's cancel read,
// the write, and the spend settlement of a terminal row; save: the write and the read-back), and returns only
// ids and states; a step replayed from its start changes nothing (lib/stage-jobs.ts, lib/stage-results.ts and
// lib/spend.ts writes are conditional). The worker is reached through lib/candidate-service.ts, the one stage 1 client.
// 008c: every step starts by reading the run's cancel; a cancelled or stopped run's step writes its row
// `cancelled` or `stopped`, settles the money and RETURNS the outcome (nothing is thrown, so Inngest shows the
// function Completed, onFailure never runs and nothing is reported as an error); submit reserves and dispatches
// before the POST.
// Model: formal/job-protocol/JobProtocol.tla (.claude/skills/verify-job-protocol/SKILL.md maps its
// actions to these steps).

import { Inngest, NonRetriableError } from "inngest"
import { z } from "zod/v4"
import { assert, AssertionError } from "./assert"
import {
  CandidatesRequestSchema,
  RESULT_VERSIONS,
  STAGE1_STEPS,
  TreatmentOverlapRequestSchema,
  getEpoch,
  parseTreatmentOverlapResult,
  readStage1Artifact,
  readStage1Job,
  requestDigest,
  stage1RunId,
  submitStage1Job,
  type Stage1Client,
  type Stage1JobView,
} from "./candidate-service"
import {
  canonicalJson,
  CANDIDATES_PER_RUN_MAX,
  getRunCandidates,
  getRunManifest,
  sha256,
  type Pin,
} from "./candidate-records"
import type { Db } from "./db"
import { STAGE1_JOB_MICROUSD } from "./estimates"
import { reportError } from "./observability"
import { getRunOverlapRecord } from "./overlap-records"
import { ExternalCallError, type FailureKind } from "./retry"
import { dispatchSpend, readRunHalt, reserveSpend, sweepSpend } from "./spend"
import {
  ROUND_MAX,
  SWEEP_AFTER_MS,
  SWEEP_BATCH_MAX,
  STAGE_JOB_REASONS,
  STAGE1_JOBS_IN_FLIGHT_MAX,
  failStageJob,
  getStageJob,
  haltStageJob,
  recordPoll,
  recordSubmitted,
  reserveStageJob,
  settleStageSpend,
  sweepStageJobs,
  sweepStageSettlements,
  type PollLimits,
  type PollReply,
  type StageHalt,
  type StageJob,
  type StageJobKey,
  type StageJobReason,
  type StageJobState,
  type StageJobStopReason,
} from "./stage-jobs"
import {
  STAGE1_SOURCE_PINS,
  STAGE_RESULT_SAVE_REASONS,
  compareStoredToArtifact,
  recordNotSaved,
  saveStageOutput,
  sourcePinMismatch,
  type SaveReason,
  type SaveState,
  type Stage1SourcePins,
  type StageResult,
} from "./stage-results"

export const STAGE1_JOB_EVENT = "stage1/candidate-job.requested"
export const POLL_INTERVAL_MS = 2_000
export const POLLS_MAX = 60
export const POLL_DEADLINE_MS = 120_000
export const STEP_RETRIES = 3
/** A row is abandoned at SWEEP_AFTER_MS, so a tick every 15 minutes closes it within 45. */
export const SWEEP_CRON = "*/15 * * * *"

// Deep's cap (CANDIDATES_PER_RUN_MAX): refused here and by the route; the worker allows 1,000.
const topK = z.number().int().min(0).max(CANDIDATES_PER_RUN_MAX)
export const CandidatesJobRequestSchema = z.strictObject({ ...CandidatesRequestSchema.shape, top_k: topK })
export const TreatmentOverlapJobRequestSchema = z.strictObject({ ...TreatmentOverlapRequestSchema.shape, top_k: topK })

const eventShape = {
  runId: z.string(),
  /** Checked by the save's SQL against the run's owner; the route has already checked it once. */
  ownerId: z.string().min(1),
  round: z.number().int().positive().max(ROUND_MAX),
}
const EventDataSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...eventShape, kind: z.literal("candidates"), request: CandidatesJobRequestSchema }),
  z.strictObject({ ...eventShape, kind: z.literal("treatment_overlap"), request: TreatmentOverlapJobRequestSchema }),
])
export type Stage1JobEventData = z.infer<typeof EventDataSchema>
export interface WorkflowDeps {
  db: Db
  client: Stage1Client
  limits: PollLimits
  /** Rows `reserved` or `submitted` at which reserve refuses a new key. */
  inFlightMax: number
  /** What the records say they were made by; `policy` and `budget` likewise. */
  code: { web: Pin; stage1: Pin }
  policy: Pin
  budget: Pin
  pins: Stage1SourcePins
  now: () => Date
  /** µUSD one stage 1 submit reserves and, when its job is committed, is charged (STAGE1_JOB_MICROUSD: a free local lookup today). */
  stage1PriceMicrousd: number
}

/**
 * The deployed defaults: the worker reports no code or policy version (roadmap §9.5), the web code is the
 * commit Vercel built when it says so, and the run budget waits for 008c.
 */
export function defaultWorkflowDeps(
  db: Db,
  client: Stage1Client,
  env: Readonly<Record<string, string | undefined>> = process.env
): WorkflowDeps {
  const commit = env.VERCEL_GIT_COMMIT_SHA
  return {
    db,
    client,
    limits: { pollsMax: POLLS_MAX, pollDeadlineMs: POLL_DEADLINE_MS },
    inFlightMax: STAGE1_JOBS_IN_FLIGHT_MAX,
    code: {
      web: commit ? { state: "pinned", value: commit } : { state: "not_reported", reason: "VERCEL_GIT_COMMIT_SHA is not set" },
      stage1: { state: "not_reported", reason: "the stage 1 service does not report its code version" },
    },
    policy: { state: "not_reported", reason: "the eligibility and known-use rules live in stage 1, which does not report a policy version" },
    budget: { state: "not_applicable", reason: "stage 1 is a local lookup of pinned data; the run budget waits for 008c" },
    pins: STAGE1_SOURCE_PINS,
    now: () => new Date(),
    stage1PriceMicrousd: STAGE1_JOB_MICROUSD,
  }
}
export type StepOutcome = { state: StageJobState; jobId: string | null; reason: StageJobReason | StageJobStopReason | null }

const SOURCE = "stage1-job"

export function idempotencyKey(key: StageJobKey): string {
  // Postgres compares uuids in any case; the service compares keys as text, so one case for every run id.
  return `${stage1RunId(key.runId)}:${key.step}:${key.round}`
}

const keyOf = (data: Stage1JobEventData): StageJobKey => ({
  runId: data.runId,
  step: STAGE1_STEPS[data.kind],
  round: data.round,
})

const digestOf = (data: Stage1JobEventData) => requestDigest(data.kind, data.request)

const outcome = (job: StageJob): StepOutcome => ({ state: job.state, jobId: job.remoteJobId, reason: job.reason })

// Inngest hands onFailure a serialized error (name, message, stack, cause; no other fields), so the
// reason word travels as a message prefix: `<reason>: <message>`.
const REASON_PREFIX = new RegExp(`^(${STAGE_JOB_REASONS.join("|")}): `)

/** A rejection retrying cannot fix, and our own bugs, are not retried. */
function nonRetriable(reason: StageJobReason, message: string, cause?: unknown): NonRetriableError {
  return new NonRetriableError(`${reason}: ${message}`, { cause })
}

/** Every error leaving a step body carries its reason word as a message prefix; a plain Error stays retryable. */
async function guarded<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body()
  } catch (error) {
    if (error instanceof AssertionError) throw nonRetriable("internal_error", error.message, error)
    if (error instanceof NonRetriableError) throw error
    const message = error instanceof Error ? error.message : String(error)
    // The client's permanent failures (401, 403, 409, 413, 422, 429, a broken reply …) are not retried.
    if (error instanceof ExternalCallError && !error.retryable) throw nonRetriable(failureReason(error), message, error)
    if (REASON_PREFIX.test(message)) throw error
    throw new Error(`${failureReason(error)}: ${message}`, { cause: error })
  }
}

/** A view of another job, run, key, epoch, kind or request breaks the contract: nothing is written. */
function checkIdentity(view: Stage1JobView, data: Stage1JobEventData, expected: { jobId?: string; epoch: string }): void {
  const want = {
    job_id: expected.jobId ?? view.job_id,
    run_id: stage1RunId(data.runId),
    idempotency_key: idempotencyKey(keyOf(data)),
    epoch: expected.epoch,
    kind: data.kind,
    request_sha256: digestOf(data),
  }
  for (const [field, value] of Object.entries(want)) {
    if (view[field as keyof typeof want] !== value) {
      throw nonRetriable("bad_response", `${SOURCE}: job view ${field} differs from the stage job's`)
    }
  }
}

// ---------- halting and settling ----------

/** The row ends `cancelled` or `stopped` (a non-terminal row only), its reservation is settled, and the outcome is RETURNED. */
async function halted(deps: WorkflowDeps, key: StageJobKey, halt: StageHalt): Promise<StepOutcome> {
  const job = await haltStageJob(deps.db, key, halt)
  if (job !== null) {
    await settleStageSpend(deps.db, key, deps.stage1PriceMicrousd)
    return outcome(job)
  }
  // Null: a terminal row (a done commit before the cancel keeps its outcome, and is saved; a replay after a failed
  // settlement settles now) or no row at all.
  const kept = await getStageJob(deps.db, key)
  if (kept !== null) return outcome(await settledIfTerminal(deps, key, kept))
  return { state: halt.state, jobId: null, reason: halt.state === "stopped" ? halt.reason : null }
}

/** After a write that may have ended the row: a terminal row's reservation is settled (a replay changes nothing). */
async function settledIfTerminal(deps: WorkflowDeps, key: StageJobKey, job: StageJob): Promise<StageJob> {
  if (job.state !== "reserved" && job.state !== "submitted") await settleStageSpend(deps.db, key, deps.stage1PriceMicrousd)
  return job
}

/** The row's halt for a refused reserve or dispatch; a busy signal or a missing reservation is not a halt. */
function haltOf(reason: string): StageHalt {
  if (reason === "cancelled") return { state: "cancelled" }
  if (reason === "deadline" || reason === "budget_exhausted" || reason === "approval_required") return { state: "stopped", reason }
  // An overrun stop is the run's budget ending; a stage row has only the three stop words.
  if (reason === "overrun") return { state: "stopped", reason: "budget_exhausted" }
  throw new Error(`service_unavailable: ${SOURCE}: the run's spend could not be reserved (${reason})`)
}

// ---------- step bodies ----------

/** GET /v1/epoch, then reserve the row; returns the ROW's epoch (the first reserve's wins). */
export function reserveStep(deps: WorkflowDeps, data: Stage1JobEventData): Promise<StepOutcome & { epoch: string }> {
  return guarded(async () => {
    const epoch = await getEpoch(deps.client, data.runId)
    const job = await reserveStageJob(deps.db, keyOf(data), epoch, digestOf(data), deps.inFlightMax)
    if (job === null) {
      // The cancel and the limits are folded into the reserve statement: a halted run writes no row for a stage that
      // never began. Null for another reason is a full worker, retried below.
      const halt = await readRunHalt(deps.db, data.runId)
      if (halt) return { ...(await halted(deps, keyOf(data), halt)), epoch: "" }
    }
    // Retried like any busy worker; then the run ends with no row, the model's GiveUp before the insert.
    if (job === null) throw new Error(`service_unavailable: ${SOURCE}: ${deps.inFlightMax} stage jobs are already in flight`)
    // Two requests for one key are a caller bug; onFailure fails the row (model: ReserveMemo's conflict).
    if (job.requestSha256 !== digestOf(data)) {
      throw nonRetriable("key_conflict", `${SOURCE}: the stage job was reserved for another request`)
    }
    return { ...outcome(job), epoch: job.serviceEpoch }
  })
}

const isUnavailable = (error: unknown) =>
  !(error instanceof ExternalCallError) && failureReason(error) === "service_unavailable"

/**
 * Reserve and dispatch the submit's spend, which reads the run's cancel (a refusal ends the row `cancelled` or `stopped`
 * and sends nothing), then POST /v1/jobs with the saved epoch, count the attempt and save the job id (or the refusal).
 */
export function submitStep(deps: WorkflowDeps, data: Stage1JobEventData, epoch: string): Promise<StepOutcome> {
  return guarded(async () => {
    const key = keyOf(data)
    const spendKey = `${key.step}:${key.round}:submit`
    const reserved = await reserveSpend(deps.db, { runId: key.runId, key: spendKey, kind: "stage1", microusd: deps.stage1PriceMicrousd, tokens: 0 })
    if (!reserved.ok) return halted(deps, key, haltOf(reserved.reason))
    if (reserved.replay) {
      // A step re-run after its spend was reserved: the cancel may have landed since, and nothing may be sent after it.
      const cancel = await readRunHalt(deps.db, data.runId)
      if (cancel?.state === "cancelled") return halted(deps, key, cancel)
    }
    if (reserved.reservation.state === "reserved") {
      const dispatched = await dispatchSpend(deps.db, key.runId, spendKey)
      if (!dispatched.ok) return halted(deps, key, haltOf(dispatched.reason))
    } else if (reserved.reservation.state !== "dispatched") {
      // A replay of a step whose spend already ended (the sweeper closed it): the row says how.
      const job = await getStageJob(deps.db, key)
      assert(job !== null, "submit: no stage job row")
      return outcome(job)
    }
    // Spread, not field by field: the union keeps `kind` and `request` paired.
    const input = { ...data, idempotencyKey: idempotencyKey(key), epoch }
    let reply
    try {
      reply = await submitStage1Job(deps.client, input)
    } catch (error) {
      if (!isUnavailable(error)) throw error
      // A retryable failure is an attempt too; at SUBMIT_ATTEMPTS_MAX a reserved row fails limit_exceeded.
      const job = await recordSubmitted(deps.db, key, { kind: "unavailable" })
      if (job.state === "failed") return outcome(await settledIfTerminal(deps, key, job))
      throw error
    }
    if (reply.kind === "epoch_changed") return outcome(await settledIfTerminal(deps, key, await recordSubmitted(deps.db, key, reply)))
    checkIdentity(reply.view, data, { epoch })
    return outcome(await recordSubmitted(deps.db, key, { kind: "job", jobId: reply.view.job_id }))
  })
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * The artifact (bytes, count and sha256 checked by the client), its result version and, for an overlap
 * table, its own schema_version and 007d's strict parser; then 007a's hash. An artifact the worker no
 * longer holds is the job forgotten, as an unknown job is.
 */
async function readResult(deps: WorkflowDeps, data: Stage1JobEventData, view: Stage1JobView): Promise<PollReply> {
  const artifact = view.artifact
  if (artifact === null) throw nonRetriable("bad_response", `${SOURCE}: a done job without an artifact`)
  if (artifact.result_version !== RESULT_VERSIONS[data.kind]) {
    throw nonRetriable("artifact_mismatch", `${SOURCE}: result_version ${artifact.result_version}`)
  }
  let result: unknown
  try {
    result = await readStage1Artifact(deps.client, data.runId, artifact)
  } catch (error) {
    if (error instanceof ExternalCallError && error.status === 404) return { state: "unknown" }
    throw error
  }
  if (data.kind === "treatment_overlap") {
    if (isObject(result) && "schema_version" in result && result.schema_version !== artifact.result_version) {
      throw nonRetriable("artifact_mismatch", `${SOURCE}: overlap schema_version differs from result_version`)
    }
    result = parseTreatmentOverlapResult(result) // any other break: bad_response, not retried
  }
  // The result is hashed here and never leaves this step (the same hash as a manifest's result_sha256).
  const json = canonicalJson(result)
  return { state: "done", resultSha256: sha256(json), resultBytes: Buffer.byteLength(json, "utf8") }
}

async function readStatus(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string, epoch: string): Promise<PollReply> {
  const view = await readStage1Job(deps.client, data.runId, jobId)
  if (view.state === "unknown") return { state: "unknown" }
  checkIdentity(view, data, { jobId, epoch })
  switch (view.state) {
    case "done":
      return readResult(deps, data, view)
    case "failed":
      if (view.error === null) throw nonRetriable("bad_response", `${SOURCE}: a failed job without an error`)
      return { state: "failed", error: view.error }
    case "queued":
    case "running":
      return { state: view.state }
    default:
      return view satisfies never
  }
}

/**
 * Read the run's cancel (a cancelled run polls nothing: the row ends `cancelled`, its job is never read), else GET
 * /v1/jobs/{jobId} (and its artifact when done), then apply it only if the row is submitted with this job id.
 */
export function pollStep(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string, epoch: string): Promise<StepOutcome> {
  return guarded(async () => {
    const key = keyOf(data)
    const cancel = await readRunHalt(deps.db, data.runId)
    if (cancel?.state === "cancelled") return halted(deps, key, cancel)
    const reply = await readStatus(deps, data, jobId, epoch)
    return outcome(await settledIfTerminal(deps, key, await recordPoll(deps.db, key, jobId, reply, deps.limits)))
  })
}

export interface SaveOutcome {
  saveState: SaveState
  saveReason: SaveReason | null
  stageResultId: string
}

const saveOutcome = (result: StageResult): SaveOutcome => ({
  saveState: result.saveState,
  saveReason: result.saveReason,
  stageResultId: result.id,
})

/** Read back what a save wrote and compare it with the artifact held in memory and with what the stage committed (the reading half of the pair check). */
async function readBack(deps: WorkflowDeps, data: Stage1JobEventData, stage: StageResult, artifact: unknown, jobId: string): Promise<void> {
  const committed = { jobId, request: data.request, code: deps.code }
  if (data.kind === "candidates") {
    assert(stage.manifestId !== null, "read-back: a saved candidates stage names no manifest")
    // The manifest is read by id, not through a row, so a stage with no rows is compared too.
    const manifest = await getRunManifest(deps.db, data.ownerId, data.runId, stage.manifestId)
    assert(manifest !== null, "read-back: the run is not readable by its owner")
    const saved = await getRunCandidates(deps.db, data.ownerId, data.runId)
    assert(saved !== null, "read-back: the run is not readable by its owner")
    // A run may also hold single-pick saves from other manifests; this stage's are the ones under its manifest.
    compareStoredToArtifact("candidates", { manifest, rows: saved.filter((c) => c.manifestId === stage.manifestId) }, artifact, committed)
    return
  }
  const records = await getRunOverlapRecord(deps.db, data.ownerId, data.runId)
  assert(records !== null, "read-back: the run is not readable by its owner")
  const record = records.find((r) => r.id === stage.overlapRecordId)
  assert(record !== undefined, "read-back: the stage's overlap record is not in the run")
  compareStoredToArtifact("treatment_overlap", record, artifact, committed)
}

/**
 * After a `done` commit: read the job view and the artifact again by the saved job id, require the
 * artifact's canonical hash and byte count to equal the committed row's (else `not_saved:
 * artifact_mismatch`; the charge stays), then save through saveStageOutput (one statement) and read the
 * records back. A repeated call returns the first result. Returns ids and states only.
 */
export function saveStep(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string): Promise<SaveOutcome> {
  return guarded(async () => {
    const key = keyOf(data)
    const job = await getStageJob(deps.db, key)
    assert(
      job !== null && job.state === "done" && job.remoteJobId === jobId && job.resultSha256 !== null && job.resultBytes !== null,
      "save: the stage job is not the committed done job"
    )
    const refuse = async (reason: SaveReason) => saveOutcome(await recordNotSaved(deps.db, key, job.id, reason))
    const view = await readStage1Job(deps.client, data.runId, jobId)
    if (view.state === "unknown") return refuse("artifact_gone")
    checkIdentity(view, data, { jobId, epoch: job.serviceEpoch })
    if (view.state !== "done" || view.artifact === null) {
      throw nonRetriable("bad_response", `${SOURCE}: the committed job is ${view.state} on the worker`)
    }
    if (view.artifact.result_version !== RESULT_VERSIONS[data.kind]) return refuse("artifact_mismatch")
    let artifact: unknown
    try {
      artifact = await readStage1Artifact(deps.client, data.runId, view.artifact)
    } catch (error) {
      if (error instanceof ExternalCallError && error.status === 404) return refuse("artifact_gone")
      // The client's own integrity check (count, sha256, header): the artifact is not the one the view promised.
      if (error instanceof ExternalCallError && failureReason(error) === "artifact_mismatch") return refuse("artifact_mismatch")
      throw error
    }
    const json = canonicalJson(artifact)
    if (sha256(json) !== job.resultSha256 || Buffer.byteLength(json, "utf8") !== job.resultBytes) return refuse("artifact_mismatch")
    const stage = await saveStageOutput(deps.db, data.ownerId, key, {
      kind: data.kind,
      request: data.request,
      jobId,
      recordedAt: deps.now().toISOString(),
      result: artifact,
      code: deps.code,
      policy: deps.policy,
      budget: deps.budget,
      pins: deps.pins,
    })
    // The event's owner does not own the run: nothing was written, so record why on the stage.
    if (stage === null) return refuse("run_not_owned")
    if (stage.saveState === "saved") await readBack(deps, data, stage, artifact, jobId)
    else if (stage.saveReason === "source_pin_mismatch") {
      reportError("stage1-save", new Error(`source_pin_mismatch: ${sourcePinMismatch(data.kind, artifact, deps.pins) ?? "pins now match"}`), {
        extra: { runId: data.runId, step: key.step },
      })
    }
    return saveOutcome(stage)
  })
}

const UNAVAILABLE: ReadonlySet<string> = new Set<FailureKind>(["timeout", "connection", "server", "rate_limited", "quota"])

/**
 * The reason word for a step's final error: a `<reason>: ` message prefix on it or its causes (depth ≤ 5),
 * else an ExternalCallError's kind among them (in-process use), else internal_error.
 */
export function failureReason(error: unknown): StageJobReason {
  const chain: object[] = []
  let current: unknown = error
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    chain.push(current)
    current = "cause" in current ? current.cause : undefined
  }
  for (const link of chain) {
    const message = "message" in link ? link.message : undefined
    const match = typeof message === "string" ? REASON_PREFIX.exec(message) : null
    if (match) return match[1] as StageJobReason
  }
  const external = chain.find((link): link is ExternalCallError => link instanceof ExternalCallError)
  if (external) return UNAVAILABLE.has(external.kind) ? "service_unavailable" : "bad_response"
  return "internal_error"
}

/** A done row's failure is a save failure: only some failure words can end a stage without a result. */
export function saveReasonOf(reason: StageJobReason): SaveReason {
  if ((STAGE_RESULT_SAVE_REASONS as readonly string[]).includes(reason)) return reason as SaveReason
  // A reply or request the protocol refuses is a broken reply either way; every other word needs a job
  // that is not done (poll, submit, reserve), so it cannot end a stage that has a committed result.
  return reason === "invalid_request" || reason === "unsupported_version" ? "bad_response" : "internal_error"
}

/**
 * onFailure body: a non-terminal row → failed with the error's reason word; a `done` row → its stage's
 * not_saved result with that word (a result already there wins); no row at all (reserve never got there)
 * → a not_saved result with no job. Null when there was no row.
 */
export async function failStep(
  deps: WorkflowDeps,
  data: Stage1JobEventData,
  error: unknown
): Promise<StepOutcome | null> {
  const key = keyOf(data)
  const reason = failureReason(error)
  const job = await failStageJob(deps.db, key, reason)
  if (job === null) {
    await recordNotSaved(deps.db, key, null, saveReasonOf(reason))
    return null
  }
  // A failed row whose submit left is charged at the estimate; one whose submit never left is released.
  await settleStageSpend(deps.db, key, deps.stage1PriceMicrousd)
  if (job.state === "done") await recordNotSaved(deps.db, key, job.id, saveReasonOf(reason))
  return outcome(job)
}

// ---------- Inngest ----------

export function createInngestClient(): Inngest {
  // Standard orchestration saves each step's result before the next step starts (v4 checkpoints by default).
  // Dev mode is left to the SDK's own INNGEST_DEV handling.
  return new Inngest({ id: "heisenberg", checkpointing: false })
}

const isTerminal = (o: StepOutcome) => o.state !== "reserved" && o.state !== "submitted"

function parseEventData(value: unknown): Stage1JobEventData {
  const parsed = EventDataSchema.safeParse(value)
  if (!parsed.success) throw nonRetriable("internal_error", `${STAGE1_JOB_EVENT}: event data does not parse`)
  return parsed.data
}

/** The steps the workflow uses; Inngest's `step` in production, a plain stand-in in tests. */
export interface WorkflowSteps {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>
  sleep(id: string, ms: number): Promise<unknown>
}

export type RunOutcome = StepOutcome & { saveState?: SaveState; saveReason?: SaveReason | null }

/**
 * The function body: reserve, submit unless a job id is saved, poll until terminal, and after a `done`
 * commit (from reserve, submit or a poll) save the artifact's records.
 */
export async function runStage1Job(
  step: WorkflowSteps,
  deps: WorkflowDeps,
  data: Stage1JobEventData
): Promise<RunOutcome> {
  const finish = async (done: StepOutcome): Promise<RunOutcome> => {
    if (done.state !== "done") return done
    // A bug, not a transient fault: not retried (tigerstyle §4.3).
    if (done.jobId === null) throw nonRetriable("internal_error", "done stage job without a job id")
    const jobId = done.jobId
    const saved = await step.run("save", () => saveStep(deps, data, jobId))
    return { ...done, saveState: saved.saveState, saveReason: saved.saveReason }
  }
  const reserved = await step.run("reserve", () => reserveStep(deps, data))
  if (isTerminal(reserved)) return finish(reserved)
  const epoch = reserved.epoch
  let jobId = reserved.jobId
  if (jobId === null) {
    const submitted = await step.run("submit", () => submitStep(deps, data, epoch))
    if (isTerminal(submitted)) return finish(submitted)
    // A bug, not a transient fault: not retried (tigerstyle §4.3).
    if (submitted.jobId === null) throw nonRetriable("internal_error", "submitted stage job without a job id")
    jobId = submitted.jobId
  }
  const id = jobId
  for (let i = 0; i < POLLS_MAX; i++) {
    const polled = await step.run(`poll-${i}`, () => pollStep(deps, data, id, epoch))
    if (isTerminal(polled)) return finish(polled)
    if (i < POLLS_MAX - 1) await step.sleep(`wait-${i}`, POLL_INTERVAL_MS)
  }
  // Only reachable when deps.limits.pollsMax exceeds POLLS_MAX: onFailure marks the row poll_deadline.
  throw nonRetriable("poll_deadline", `${STAGE1_JOB_EVENT}: still running after ${POLLS_MAX} polls`)
}

export function createStage1JobFunction(inngest: Inngest, deps: () => WorkflowDeps) {
  return inngest.createFunction(
    {
      id: "stage1-candidate-job",
      triggers: [{ event: STAGE1_JOB_EVENT }],
      retries: STEP_RETRIES,
      // One step at a time per key, and one overall (steps, not jobs in flight: a sleeping run frees its slot).
      // The global limit of 1 is what makes reserve's in-flight count exact (one reserve at a time): raising it
      // needs a lock on the count first (lib/stage-jobs.ts reserveStageJob).
      concurrency: [{ key: 'event.data.runId + ":" + event.data.kind + ":" + string(event.data.round)', limit: 1 }, { limit: 1 }],
      onFailure: async ({ event, error }) => {
        const data = EventDataSchema.safeParse(event.data.event.data)
        return data.success ? failStep(deps(), data.data, error) : null
      },
    },
    async ({ event, step }) => {
      const data = parseEventData(event.data)
      // Step outputs are plain JSON (ids, states, an epoch string), so Inngest's Jsonify<T> is T itself.
      const steps: WorkflowSteps = {
        run: <T>(id: string, fn: () => Promise<T>) => step.run(id, fn) as Promise<T>,
        sleep: (id, ms) => step.sleep(id, ms),
      }
      return runStage1Job(steps, deps(), data)
    }
  )
}

export interface SweepDeps {
  db: Db
}

/**
 * One sweep: fail the rows nobody finished, close the done rows nobody saved, settle the money of every terminal stage
 * row, then close the reservations of any paid attempt nobody settled; reports only when it did something.
 */
export async function runSweep(deps: SweepDeps): Promise<{ failedRows: number; unsavedResults: number }> {
  const swept = await sweepStageJobs(deps.db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX)
  const stageSettled = await sweepStageSettlements(deps.db, SWEEP_BATCH_MAX)
  const spend = await sweepSpend(deps.db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX)
  if (swept.failedRows > 0 || swept.unsavedResults > 0 || stageSettled > 0 || spend.released > 0 || spend.settled > 0) {
    reportError("stage1-sweep", new Error("stage 1 sweep closed stages nobody finished"), {
      level: "warning",
      extra: { ...swept, stageSettled, ...spend },
    })
  }
  return swept
}

export function createStage1SweepFunction(inngest: Inngest, deps: SweepDeps | (() => SweepDeps)) {
  return inngest.createFunction(
    { id: "stage1-sweep", triggers: [{ cron: SWEEP_CRON }], retries: STEP_RETRIES },
    async ({ step }) => step.run("sweep", () => runSweep(typeof deps === "function" ? deps() : deps))
  )
}
