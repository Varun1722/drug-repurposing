// A stage 1 job as an Inngest workflow (slices 008a, 008s): reserve a stage_jobs row with the request's
// digest, submit the job by idempotency key with the service epoch saved at reserve, poll it, read and
// verify its artifact, and commit the result's hash plus one charge. Each step makes at most one HTTP
// call (a poll that finds the job done makes a second, the artifact read) and one SQL statement, and
// returns only ids and states; a step replayed from its start changes nothing (lib/stage-jobs.ts writes
// are conditional). The worker is reached through lib/candidate-service.ts, the one stage 1 client.
// Model: formal/job-protocol/JobProtocol.tla (.claude/skills/verify-job-protocol/SKILL.md maps its
// actions to these steps).

import { Inngest, NonRetriableError } from "inngest"
import { z } from "zod/v4"
import { AssertionError } from "./assert"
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
import { canonicalJson, sha256 } from "./candidate-records"
import type { Db } from "./db"
import { ExternalCallError, type FailureKind } from "./retry"
import {
  ROUND_MAX,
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
export const STEP_RETRIES = 3

const EventDataSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    runId: z.string(),
    round: z.number().int().positive().max(ROUND_MAX),
    kind: z.literal("candidates"),
    request: CandidatesRequestSchema,
  }),
  z.strictObject({
    runId: z.string(),
    round: z.number().int().positive().max(ROUND_MAX),
    kind: z.literal("treatment_overlap"),
    request: TreatmentOverlapRequestSchema,
  }),
])
export type Stage1JobEventData = z.infer<typeof EventDataSchema>
export interface WorkflowDeps {
  db: Db
  client: Stage1Client
  limits: PollLimits
}
export type StepOutcome = { state: StageJobState; jobId: string | null; reason: StageJobReason | null }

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

// ---------- step bodies ----------

/** GET /v1/epoch, then reserve the row; returns the ROW's epoch (the first reserve's wins). */
export function reserveStep(deps: WorkflowDeps, data: Stage1JobEventData): Promise<StepOutcome & { epoch: string }> {
  return guarded(async () => {
    const epoch = await getEpoch(deps.client, data.runId)
    const job = await reserveStageJob(deps.db, keyOf(data), epoch, digestOf(data))
    // Two requests for one key are a caller bug; onFailure fails the row (model: ReserveMemo's conflict).
    if (job.requestSha256 !== digestOf(data)) {
      throw nonRetriable("key_conflict", `${SOURCE}: the stage job was reserved for another request`)
    }
    return { ...outcome(job), epoch: job.serviceEpoch }
  })
}

const isUnavailable = (error: unknown) =>
  !(error instanceof ExternalCallError) && failureReason(error) === "service_unavailable"

/** POST /v1/jobs with the saved epoch, then count the attempt and save the job id (or the refusal). */
export function submitStep(deps: WorkflowDeps, data: Stage1JobEventData, epoch: string): Promise<StepOutcome> {
  return guarded(async () => {
    const key = keyOf(data)
    // Spread, not field by field: the union keeps `kind` and `request` paired.
    const input = { ...data, idempotencyKey: idempotencyKey(key), epoch }
    let reply
    try {
      reply = await submitStage1Job(deps.client, input)
    } catch (error) {
      if (!isUnavailable(error)) throw error
      // A retryable failure is an attempt too; at SUBMIT_ATTEMPTS_MAX a reserved row fails limit_exceeded.
      const job = await recordSubmitted(deps.db, key, { kind: "unavailable" })
      if (job.state === "failed") return outcome(job)
      throw error
    }
    if (reply.kind === "epoch_changed") return outcome(await recordSubmitted(deps.db, key, reply))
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

/** GET /v1/jobs/{jobId} (and its artifact when done), then apply it only if the row is submitted with this job id. */
export function pollStep(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string, epoch: string): Promise<StepOutcome> {
  return guarded(async () => {
    const reply = await readStatus(deps, data, jobId, epoch)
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
  const epoch = reserved.epoch
  let jobId = reserved.jobId
  if (jobId === null) {
    const submitted = await step.run("submit", () => submitStep(deps, data, epoch))
    if (isTerminal(submitted)) return submitted
    // A bug, not a transient fault: not retried (tigerstyle §4.3).
    if (submitted.jobId === null) throw nonRetriable("internal_error", "submitted stage job without a job id")
    jobId = submitted.jobId
  }
  const id = jobId
  for (let i = 0; i < POLLS_MAX; i++) {
    const polled = await step.run(`poll-${i}`, () => pollStep(deps, data, id, epoch))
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
