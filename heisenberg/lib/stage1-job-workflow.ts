// The stage 1 candidate job as an Inngest workflow (slice 008a): reserve a stage_jobs row, submit the
// job by idempotency key with the service epoch saved at reserve, poll it, and commit the result's
// hash plus one charge. Each step makes at most one HTTP call and one SQL statement and returns only
// ids and states; a step replayed from its start changes nothing (lib/stage-jobs.ts writes are
// conditional). Model: formal/job-protocol/JobProtocol.tla.
//
// shortcut: a second stage 1 client beside lib/candidate-service.ts, until 008s merges the keyed contract into it.

import { Inngest, NonRetriableError } from "inngest"
import { z } from "zod/v4"
import { AssertionError } from "./assert"
import { canonicalJson, sha256 } from "./candidate-records"
import type { Db } from "./db"
import { ExternalCallError, fetchWithRetry, responseJson, type FailureKind } from "./retry"
import {
  STAGE1_CANDIDATES_STEP,
  STAGE_JOB_REASONS,
  failStageJob,
  recordPoll,
  recordSubmitted,
  reserveStageJob,
  type PollLimits,
  type PollReply,
  type StageJob,
  type StageJobKey,
  type StageJobReason,
  type StageJobState,
} from "./stage-jobs"

export const STAGE1_JOB_EVENT = "stage1/candidate-job.requested"
export const POLL_INTERVAL_MS = 2_000
export const POLLS_MAX = 60
export const POLL_DEADLINE_MS = 120_000
export const EPOCH_TIMEOUT_MS = 5_000
export const SUBMIT_TIMEOUT_MS = 15_000
export const POLL_TIMEOUT_MS = 20_000
export const STEP_RETRIES = 3

export interface Stage1JobRequest {
  query: string
  variant: "transformed" | "raw"
  top_k: number
  matrix_only: boolean
}
export interface Stage1JobEventData {
  runId: string
  round: number
  request: Stage1JobRequest
}
export interface WorkflowDeps {
  db: Db
  baseUrl: string
  limits: PollLimits
}
export type StepOutcome = { state: StageJobState; jobId: string | null; reason: StageJobReason | null }

const SOURCE = "stage1-job"

export function idempotencyKey(key: StageJobKey): string {
  // Postgres compares uuids in any case; the service compares keys as text, so one case for every run id.
  return `${key.runId.toLowerCase()}:${key.step}:${key.round}`
}

const keyOf = (data: Stage1JobEventData): StageJobKey => ({
  runId: data.runId,
  step: STAGE1_CANDIDATES_STEP,
  round: data.round,
})

const outcome = (job: StageJob): StepOutcome => ({ state: job.state, jobId: job.remoteJobId, reason: job.reason })

// ---------- wire protocol ----------

const RequestSchema = z
  .object({
    query: z.string(),
    variant: z.enum(["transformed", "raw"]),
    top_k: z.number().int().positive(),
    matrix_only: z.boolean(),
  })
  .strict()
const EventDataSchema = z
  .object({ runId: z.string(), round: z.number().int().positive(), request: RequestSchema })
  .strict()
const EpochReply = z.object({ epoch: z.string().min(1) }).strict()
const JobState = z.enum(["queued", "running", "done", "failed"])
// shortcut: a replayed submit may find its job past queued, so any job state is accepted here, not only "queued".
const SubmitAccepted = z.object({ job_id: z.string().min(1), state: JobState, created: z.boolean() }).strict()
const SubmitRefused = z.object({ error: z.literal("epoch_changed") }).strict()
const Timestamp = z.string().nullable()
const StatusReply = z
  .object({
    job_id: z.string().min(1),
    kind: z.literal("candidates"),
    state: JobState,
    submitted_at: Timestamp,
    started_at: Timestamp,
    finished_at: Timestamp,
    request: RequestSchema,
    result: z.record(z.string(), z.unknown()).nullable(),
    error: z.object({ kind: z.string(), message: z.string() }).strict().nullable(),
  })
  .strict()
const StatusUnknown = z.object({ job_id: z.string(), state: z.literal("unknown") }).strict()

const badResponse = (what: string) => new ExternalCallError(SOURCE, "bad_response", `${SOURCE} ${what}: breaks the protocol`)

async function parseReply<T>(res: Response, schema: z.ZodType<T>, what: string): Promise<T> {
  const parsed = schema.safeParse(await responseJson(res, SOURCE))
  if (!parsed.success) throw badResponse(what)
  return parsed.data
}

/** One attempt per step run: Inngest does the retrying, so a replay is a whole step from its start. */
async function call(deps: WorkflowDeps, path: string, init: RequestInit, timeoutMs: number, allowStatus: number[] = []) {
  try {
    return await fetchWithRetry(`${deps.baseUrl}${path}`, init, {
      source: SOURCE,
      timeoutMs,
      allowStatus,
      policy: { maxAttempts: 1 },
    })
  } catch (error) {
    // The service address stays out of messages, as lib/candidate-service.ts does with `<stage1-api>`.
    if (error instanceof ExternalCallError) error.message = error.message.split(deps.baseUrl).join("<stage1>")
    throw error
  }
}

// Inngest hands onFailure a serialized error (name, message, stack, cause; no other fields), so the
// reason word travels as a message prefix: `<reason>: <message>`.
const REASON_PREFIX = new RegExp(`^(${STAGE_JOB_REASONS.join("|")}): `)

/** A 422 and our own bugs are not retried. */
function nonRetriable(reason: StageJobReason, message: string, cause?: unknown): NonRetriableError {
  return new NonRetriableError(`${reason}: ${message}`, { cause })
}

/** Every error leaving a step body carries its reason word as a message prefix; a plain Error stays retryable. */
async function guarded<T>(body: () => Promise<T>): Promise<T> {
  try {
    return await body()
  } catch (error) {
    if (error instanceof AssertionError) throw nonRetriable("internal_error", error.message, error)
    const message = error instanceof Error ? error.message : String(error)
    if (REASON_PREFIX.test(message)) throw error
    // A permanent HTTP failure (400, 401, 403, 404, 413 …) is not retried; transient ones stay plain Errors.
    if (error instanceof ExternalCallError && !error.retryable) throw nonRetriable(failureReason(error), message, error)
    throw new Error(`${failureReason(error)}: ${message}`, { cause: error })
  }
}

// ---------- step bodies ----------

/** GET /epoch, then reserve the row; returns the ROW's epoch (the first reserve's wins). */
export function reserveStep(deps: WorkflowDeps, data: Stage1JobEventData): Promise<StepOutcome & { epoch: string }> {
  return guarded(async () => {
    const res = await call(deps, "/epoch", { method: "GET" }, EPOCH_TIMEOUT_MS)
    const { epoch } = await parseReply(res, EpochReply, "GET /epoch")
    const job = await reserveStageJob(deps.db, keyOf(data), epoch)
    return { ...outcome(job), epoch: job.serviceEpoch }
  })
}

/** POST /submit with the saved epoch, then save the job id (or epoch_changed) on a reserved row. */
export function submitStep(deps: WorkflowDeps, data: Stage1JobEventData, epoch: string): Promise<StepOutcome> {
  return guarded(async () => {
    const body = { idempotency_key: idempotencyKey(keyOf(data)), epoch, request: data.request }
    const init = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }
    const res = await call(deps, "/submit", init, SUBMIT_TIMEOUT_MS, [409, 422])
    if (res.status === 422) throw nonRetriable("invalid_request", `${SOURCE} POST /submit: HTTP 422`)
    if (res.status === 409) {
      await parseReply(res, SubmitRefused, "POST /submit 409")
      return outcome(await recordSubmitted(deps.db, keyOf(data), { kind: "epoch_changed" }))
    }
    if (res.status !== 202) throw badResponse(`POST /submit HTTP ${res.status}`)
    const accepted = await parseReply(res, SubmitAccepted, "POST /submit")
    return outcome(await recordSubmitted(deps.db, keyOf(data), { kind: "job", jobId: accepted.job_id }))
  })
}

async function readStatus(deps: WorkflowDeps, jobId: string): Promise<PollReply> {
  const res = await call(deps, `/status/${encodeURIComponent(jobId)}`, { method: "GET" }, POLL_TIMEOUT_MS, [404])
  if (res.status === 404) {
    const gone = await parseReply(res, StatusUnknown, "GET /status 404")
    if (gone.job_id !== jobId) throw badResponse("GET /status 404: another job id")
    return { state: "unknown" }
  }
  if (res.status !== 200) throw badResponse(`GET /status HTTP ${res.status}`)
  const status = await parseReply(res, StatusReply, "GET /status")
  if (status.job_id !== jobId) throw badResponse("GET /status: another job id")
  if (status.state === "done") {
    if (status.result === null) throw badResponse("GET /status: done without result")
    // The result table is hashed here and never leaves this step.
    const json = canonicalJson(status.result)
    return { state: "done", resultSha256: sha256(json), resultBytes: Buffer.byteLength(json, "utf8") }
  }
  if (status.state === "failed") {
    if (status.error === null) throw badResponse("GET /status: failed without error")
    return { state: "failed", error: status.error }
  }
  return { state: status.state }
}

/** GET /status/{jobId}, then apply it to the row only if the row is submitted with this job id. */
export function pollStep(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string): Promise<StepOutcome> {
  return guarded(async () => {
    const reply = await readStatus(deps, jobId)
    return outcome(await recordPoll(deps.db, keyOf(data), jobId, reply, deps.limits))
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

/** onFailure body: a non-terminal row → failed with the error's reason word; null when there is no row. */
export async function failStep(
  deps: WorkflowDeps,
  data: Stage1JobEventData,
  error: unknown
): Promise<StepOutcome | null> {
  const job = await failStageJob(deps.db, keyOf(data), failureReason(error))
  return job === null ? null : outcome(job)
}

// ---------- Inngest ----------

export function createInngestClient(): Inngest {
  // Standard orchestration saves each step's result before the next step starts (v4 checkpoints by default).
  // Dev mode is left to the SDK's own INNGEST_DEV handling.
  return new Inngest({ id: "heisenberg", checkpointing: false })
}

const isTerminal = (o: StepOutcome) => o.state === "done" || o.state === "failed"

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

/** The function body: reserve, submit unless a job id is saved, then poll until terminal. */
export async function runStage1Job(
  step: WorkflowSteps,
  deps: WorkflowDeps,
  data: Stage1JobEventData
): Promise<StepOutcome> {
  const reserved = await step.run("reserve", () => reserveStep(deps, data))
  if (isTerminal(reserved)) return reserved
  let jobId = reserved.jobId
  if (jobId === null) {
    const submitted = await step.run("submit", () => submitStep(deps, data, reserved.epoch))
    if (isTerminal(submitted)) return submitted
    // A bug, not a transient fault: not retried (tigerstyle §4.3).
    if (submitted.jobId === null) throw nonRetriable("internal_error", "submitted stage job without a job id")
    jobId = submitted.jobId
  }
  const id = jobId
  for (let i = 0; i < POLLS_MAX; i++) {
    const polled = await step.run(`poll-${i}`, () => pollStep(deps, data, id))
    if (isTerminal(polled)) return polled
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
      concurrency: [{ key: 'event.data.runId + ":" + string(event.data.round)', limit: 1 }, { limit: 1 }],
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
