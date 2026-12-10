// The two stage 1 routes' logic (slice 008b), without Next or Clerk so a test can run it: the route files
// check the user and read the body, then call these. POST sends the job's event and answers at once; GET
// answers from Postgres only (no worker call).

import { z } from "zod/v4"
import { assert } from "./assert"
import { getRunCandidates } from "./candidate-records"
import { requestDigest, STAGE1_STEPS, stage1RunId } from "./candidate-service"
import type { Db } from "./db"
import { reportError } from "./observability"
import { getRunOverlapRecord } from "./overlap-records"
import { isRunId, ownsRun } from "./runs"
import { readRunHalt } from "./spend"
import { countStage1JobsInFlight, getStageJob } from "./stage-jobs"
import { getRunStageOutcomes, getStageResult } from "./stage-results"
import {
  CandidatesJobRequestSchema,
  STAGE1_JOB_EVENT,
  TreatmentOverlapJobRequestSchema,
  type Stage1JobEventData,
} from "./stage1-job-workflow"

/** A start body is a kind and a request of under 300 bytes (200 query characters at most 12 bytes each). */
export const ROUTE_BODY_BYTES_MAX = 2048
/** v1 starts the first round only; later rounds belong to the pipeline (008c). */
const ROUND = 1

const StartBodySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("candidates"), request: CandidatesJobRequestSchema }),
  z.strictObject({ kind: z.literal("treatment_overlap"), request: TreatmentOverlapJobRequestSchema }),
])

export interface RouteDeps {
  db: Db
  send: (event: { name: string; data: Stage1JobEventData }) => Promise<void>
  /** Rows `reserved` or `submitted` at which a new start is refused (503). */
  inFlightMax: number
}
export interface RouteReply {
  status: number
  body: unknown
}

const notFound = (): RouteReply => ({ status: 404, body: { error: "Run not found." } })

/**
 * The request body as text, counted in bytes while read: each chunk is cut at the remaining allowance of `maxBytes` + 1
 * bytes and reading stops there, so a longer body is known to be too long without being held. `maxBytes` defaults to
 * ROUTE_BODY_BYTES_MAX; the run routes pass their own smaller caps (008c).
 */
export async function readRouteBody(req: Request, maxBytes: number = ROUTE_BODY_BYTES_MAX): Promise<string> {
  const reader = req.body?.getReader()
  if (reader === undefined) return ""
  const chunks: Uint8Array[] = []
  let size = 0
  // Ends at the body's end or once maxBytes + 1 bytes are held.
  while (size <= maxBytes) {
    const { done, value } = await reader.read()
    if (done) break
    const piece = value.subarray(0, maxBytes + 1 - size)
    size += piece.byteLength
    chunks.push(piece)
  }
  await reader.cancel()
  return Buffer.concat(chunks).toString("utf8")
}

/**
 * Start one stage. 404 when the run is not the caller's or not a uuid; 413 over ROUTE_BODY_BYTES_MAX; 400 for
 * a body that is not `{kind, request}` (strict, `top_k` at most 100); 409 `key_conflict` when the stage has a
 * row for another request, and 200 with that row's state, no event, for the same one; 503 `capacity` when
 * the in-flight cap is reached; 409 `run_cancelled` or `approval_required` and 429 `deadline` or `budget_exhausted` when the
 * run is cancelled, unapproved or stopped (008c: no event is sent for a run that may not start paid work); else the event is sent and the answer is 202, never waiting for the job. A stage
 * with a result row but no job row (reserve never reached the service) is closed: 409 `stage_closed` with its
 * save reason, no event, so a second POST never starts a run behind the first one's failure.
 */
export async function handleStartStage1(deps: RouteDeps, ownerId: string, runId: string, rawBody: string): Promise<RouteReply> {
  if (!isRunId(runId) || !(await ownsRun(deps.db, ownerId, runId))) return notFound()
  const halt = await readRunHalt(deps.db, runId)
  if (halt?.state === "cancelled") return { status: 409, body: { error: "run_cancelled" } }
  if (halt?.state === "stopped") {
    return halt.reason === "approval_required"
      ? { status: 409, body: { error: "approval_required" } }
      : { status: 429, body: { error: halt.reason } }
  }
  if (Buffer.byteLength(rawBody, "utf8") > ROUTE_BODY_BYTES_MAX) return { status: 413, body: { error: "request_too_large" } }
  let json: unknown
  try {
    json = JSON.parse(rawBody)
  } catch {
    return { status: 400, body: { error: "invalid_request" } }
  }
  const parsed = StartBodySchema.safeParse(json)
  if (!parsed.success) return { status: 400, body: { error: "invalid_request" } }
  const { kind, request } = parsed.data
  const id = stage1RunId(runId)
  const existing = await getStageJob(deps.db, { runId: id, step: STAGE1_STEPS[kind], round: ROUND })
  if (existing !== null) {
    if (existing.requestSha256 !== requestDigest(kind, request)) return { status: 409, body: { error: "key_conflict" } }
    return { status: 200, body: { runId: id, kind, round: ROUND, state: existing.state } }
  }
  const closed = await getStageResult(deps.db, { runId: id, step: STAGE1_STEPS[kind], round: ROUND })
  if (closed !== null) {
    assert(closed.saveReason !== null, "a stage result without a job row is saved")
    return { status: 409, body: { error: "stage_closed", reason: closed.saveReason } }
  }
  if ((await countStage1JobsInFlight(deps.db)) >= deps.inFlightMax) return { status: 503, body: { error: "capacity" } }
  try {
    // Spread, not field by field: the union keeps `kind` and `request` paired.
    await deps.send({ name: STAGE1_JOB_EVENT, data: { ...parsed.data, runId: id, ownerId, round: ROUND } })
  } catch (error) {
    reportError("stage1.route", error)
    return { status: 503, body: { error: "event_unavailable" } }
  }
  return { status: 202, body: { runId: id, kind, round: ROUND, state: "reserved" } }
}

/**
 * The run's stage 1 state from Postgres only: per kind the three states, the saved candidate rows (at most
 * 100) and the overlap record's reference and counts (not its table). 404 when the run is not the caller's.
 * Candidates keep the order getRunCandidates gives: by list, then drug id (not by rank).
 */
export async function handleReadStage1(db: Db, ownerId: string, runId: string): Promise<RouteReply> {
  const stages = await getRunStageOutcomes(db, ownerId, runId)
  if (stages === null) return notFound()
  const candidates = await getRunCandidates(db, ownerId, runId)
  const overlap = await getRunOverlapRecord(db, ownerId, runId)
  if (candidates === null || overlap === null) return notFound()
  return {
    status: 200,
    body: {
      runId: stage1RunId(runId),
      stages,
      // Each manifest once (about 15 KB each), rows without it: 100 rows would otherwise repeat it 100 times.
      manifests: Object.fromEntries(candidates.map((c) => [c.manifestId, c.manifest])),
      candidates: candidates.map(({ candidateId, manifestId, runId: rowRunId, list, row }) => ({ candidateId, manifestId, runId: rowRunId, list, row })),
      overlap: overlap.map(({ id, record }) => ({
        id,
        record_version: record.record_version,
        status: record.result.status,
        result_sha256: record.result_sha256,
        result_bytes: record.result_bytes,
        n_rows: record.result.rows.length,
        n_donors: record.result.n_donors,
      })),
    },
  }
}
