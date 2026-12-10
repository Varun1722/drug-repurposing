// The stage_jobs row (slices 008a, 008s): one remote stage 1 job per idempotency key (run, step, round),
// with the digest of the request it was reserved for.
// Every function is ONE SQL statement (neon-http has no transactions), and every write is conditional
// on the row's state and job id, so replaying a write changes nothing (submit_attempts and the
// queued/running poll count excepted: they count calls). Server-side: runId is trusted here (the
// owner check happens where the event is sent, 008b).

import { sql, type SQL } from "drizzle-orm"
import { assert } from "./assert"
import type { Db } from "./db"
import { STAGE_JOB_REASONS, STAGE_JOB_STATES, STAGE_JOB_STOP_REASONS } from "./db-schema"
import { isRunId } from "./runs"
import { closeStatement, openReservation, runHaltedSql, type Reservation } from "./spend"

export { STAGE_JOB_REASONS, STAGE_JOB_STATES, STAGE_JOB_STOP_REASONS } from "./db-schema"
export type StageJobState = (typeof STAGE_JOB_STATES)[number]
/** Why a `failed` row failed: something broke. */
export type StageJobReason = (typeof STAGE_JOB_REASONS)[number]
/** Why a `stopped` row stopped: the run's own limits. */
export type StageJobStopReason = (typeof STAGE_JOB_STOP_REASONS)[number]
/** What halts a stage at a step boundary: the researcher's cancel, or a limit. */
export type StageHalt = { state: "cancelled" } | { state: "stopped"; reason: StageJobStopReason }
export const STAGE1_CANDIDATES_STEP = "stage1_candidates"
export const STAGE1_TREATMENT_OVERLAP_STEP = "stage1_treatment_overlap"
/** Submits per key, every outcome counted; Inngest's 4 tries per run make this at most 2 runs' worth. */
export const SUBMIT_ATTEMPTS_MAX = 8
/** The worker's key pattern allows a round of at most six digits. */
export const ROUND_MAX = 999_999
/** Rows `reserved` or `submitted` at once, all keys: the worker has one thread, so a job queued behind the others waits at most this many × SERVICE_JOB_S_MAX. */
export const STAGE1_JOBS_IN_FLIGHT_MAX = 4
/** The worker's longest job (007d's KNOWLEDGE_QUERY_S_MAX); STAGE1_JOBS_IN_FLIGHT_MAX × this must fit the poll deadline. */
export const SERVICE_JOB_S_MAX = 30
/** A non-terminal row older than this is abandoned: longer than any run (about 4 minutes plus Inngest's retry backoff). */
export const SWEEP_AFTER_MS = 30 * 60 * 1000
/** Rows one sweep statement touches. */
export const SWEEP_BATCH_MAX = 100

export interface StageJobKey {
  runId: string
  step: typeof STAGE1_CANDIDATES_STEP | typeof STAGE1_TREATMENT_OVERLAP_STEP
  round: number
}
export interface StageJob {
  id: string
  runId: string
  step: string
  round: number
  serviceEpoch: string
  requestSha256: string
  remoteJobId: string | null
  state: StageJobState
  reason: StageJobReason | StageJobStopReason | null
  remoteError: unknown | null
  resultSha256: string | null
  resultBytes: number | null
  chargeUnits: 0 | 1
  submitAttempts: number
  polls: number
  createdAt: Date
  submittedAt: Date | null
  finishedAt: Date | null
}
/** `unavailable`: the submit failed in a way a retry may fix (it still counts as an attempt). */
export type SubmitReply = { kind: "job"; jobId: string } | { kind: "epoch_changed" } | { kind: "unavailable" }
export type PollReply =
  | { state: "queued" | "running" }
  | { state: "done"; resultSha256: string; resultBytes: number }
  | { state: "failed"; error: { code: string; exception: string } }
  | { state: "unknown" }
export interface PollLimits {
  pollsMax: number
  pollDeadlineMs: number
}

export interface StoredStageJobRow {
  id: string
  run_id: string
  step: string
  round: number
  service_epoch: string
  request_sha256: string
  remote_job_id: string | null
  state: string
  reason: string | null
  remote_error: unknown | null
  result_sha256: string | null
  result_bytes: number | null
  charge_units: number
  submit_attempts: number
  polls: number
  created_at: Date | string
  submitted_at: Date | string | null
  finished_at: Date | string | null
}

const SHA256_HEX = /^[0-9a-f]{64}$/
const JOB_ERROR_CODES: ReadonlySet<unknown> = new Set(["runner_error", "artifact_too_large"])
const EXCEPTION_NAME = /^[A-Za-z0-9_]{1,64}$/

/** 008s: a stored remote error is exactly `{code, exception}`, never the worker's message. */
function isJobError(value: unknown): boolean {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false
  const keys = Object.keys(value).sort()
  if (keys.length !== 2 || keys[0] !== "code" || keys[1] !== "exception") return false
  const { code, exception } = value as Record<string, unknown>
  return JOB_ERROR_CODES.has(code) && typeof exception === "string" && EXCEPTION_NAME.test(exception)
}

/** Throws on a malformed key: our own code builds keys, so a bad one is a bug, not input. */
function checkKey(key: StageJobKey): void {
  assert(isRunId(key.runId), "stage job key: runId is not a uuid")
  assert(key.step === STAGE1_CANDIDATES_STEP || key.step === STAGE1_TREATMENT_OVERLAP_STEP, "stage job key: unknown step")
  assert(Number.isSafeInteger(key.round) && key.round > 0 && key.round <= ROUND_MAX, "stage job key: round outside 1..ROUND_MAX")
}

const where = (key: StageJobKey) =>
  sql`run_id = ${key.runId} AND step = ${key.step} AND round = ${key.round}`

// `column = value` where the guard holds, else the column unchanged. Writes guard per column instead of
// in WHERE, so the UPDATE always locks and returns the key's row in its latest committed version (a
// skipped row would need a second read, which sees the statement's older snapshot under READ COMMITTED).
const setIf = (guard: SQL, column: string, value: SQL) =>
  sql`${sql.raw(column)} = CASE WHEN ${guard} THEN ${value} ELSE ${sql.raw(column)} END`

const NON_TERMINAL = sql`state IN ('reserved', 'submitted')`

const toDate = (value: Date | string) => (value instanceof Date ? value : new Date(value))
const toDateOrNull = (value: Date | string | null) => (value === null ? null : toDate(value))

/** The storage rules (the table's CHECKs) re-checked on a row we read: a read-side pair check. */
export function openStageJobRow(row: StoredStageJobRow): StageJob {
  const at = `stage job ${row.id}`
  const state = row.state as StageJobState
  const reason = row.reason as StageJobReason | StageJobStopReason | null
  assert(STAGE_JOB_STATES.includes(state), `${at}: unknown state`)
  assert((state === "failed" || state === "stopped") === (reason !== null), `${at}: failed or stopped iff reason set`)
  assert(
    reason === null ||
      (state === "failed" && (STAGE_JOB_REASONS as readonly string[]).includes(reason)) ||
      (state === "stopped" && (STAGE_JOB_STOP_REASONS as readonly string[]).includes(reason)),
    `${at}: unknown reason`
  )
  const done = state === "done"
  assert(done === (row.result_sha256 !== null), `${at}: done iff result_sha256 set`)
  assert(done === (row.result_bytes !== null), `${at}: done iff result_bytes set`)
  assert(row.charge_units === (done ? 1 : 0), `${at}: charge_units is 1 iff done`)
  assert(!(state === "submitted" || done) || row.remote_job_id !== null, `${at}: no job id from submitted on`)
  assert((row.submitted_at === null) === (row.remote_job_id === null), `${at}: submitted_at iff job id`)
  assert(row.remote_error === null || reason === "job_failed", `${at}: remote_error without job_failed`)
  assert(row.remote_error === null || isJobError(row.remote_error), `${at}: remote_error is not {code, exception}`)
  assert((row.finished_at === null) === (state === "reserved" || state === "submitted"), `${at}: finished_at iff terminal`)
  assert(row.result_sha256 === null || SHA256_HEX.test(row.result_sha256), `${at}: result_sha256 not hex`)
  assert(SHA256_HEX.test(row.request_sha256), `${at}: request_sha256 not hex`)
  assert(row.result_bytes === null || row.result_bytes >= 0, `${at}: negative result_bytes`)
  assert(row.submit_attempts >= 0 && row.polls >= 0, `${at}: negative counter`)
  return {
    id: row.id,
    runId: row.run_id,
    step: row.step,
    round: row.round,
    serviceEpoch: row.service_epoch,
    requestSha256: row.request_sha256,
    remoteJobId: row.remote_job_id,
    state,
    reason,
    remoteError: row.remote_error,
    resultSha256: row.result_sha256,
    resultBytes: row.result_bytes,
    chargeUnits: done ? 1 : 0,
    submitAttempts: row.submit_attempts,
    polls: row.polls,
    createdAt: toDate(row.created_at),
    submittedAt: toDateOrNull(row.submitted_at),
    finishedAt: toDateOrNull(row.finished_at),
  }
}

async function one(db: Db, query: SQL): Promise<StageJob | null> {
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const { rows } = (await db.execute(query)) as unknown as { rows: StoredStageJobRow[] }
  assert(rows.length <= 1, "one key matched more than one stage job")
  return rows.length === 0 ? null : openStageJobRow(rows[0])
}

async function mustExist(db: Db, query: SQL): Promise<StageJob> {
  const job = await one(db, query)
  assert(job !== null, "stage job row missing")
  return job
}

/**
 * Insert the row for this key with this epoch and request digest; an existing row is returned unchanged
 * (the first epoch and digest win; the caller compares the digest). When the key has no row and
 * `inFlightMax` rows (all keys) are `reserved` or `submitted`, or the run is cancelled, unapproved, stopped or past its
 * deadline (008c: a stage that never began writes no row), nothing is inserted and the result is null.
 * The count and the insert are one statement, which is exact only while one reserve runs at a time (the
 * workflow's global concurrency limit of 1); raising that limit needs a lock on the count first.
 */
export async function reserveStageJob(
  db: Db,
  key: StageJobKey,
  epoch: string,
  requestSha256: string,
  inFlightMax: number
): Promise<StageJob | null> {
  checkKey(key)
  assert(SHA256_HEX.test(requestSha256), "stage job: request digest is not sha256 hex")
  assert(Number.isSafeInteger(inFlightMax) && inFlightMax > 0, "stage job: inFlightMax is not a positive integer")
  // A no-op DO UPDATE, not DO NOTHING: it locks and returns the existing row even when a concurrent
  // reserve committed it after this statement's snapshot, which a follow-up SELECT would not see.
  return one(
    db,
    sql`INSERT INTO stage_jobs (run_id, step, round, service_epoch, request_sha256)
      SELECT ${key.runId}::uuid, ${key.step}::text, ${key.round}::integer, ${epoch}::text, ${requestSha256}::text
      WHERE NOT ${runHaltedSql(key.runId)}
        AND (EXISTS (SELECT 1 FROM stage_jobs WHERE ${where(key)})
          OR (SELECT count(*) FROM stage_jobs WHERE ${NON_TERMINAL}) < ${inFlightMax})
      ON CONFLICT (run_id, step, round) DO UPDATE SET service_epoch = stage_jobs.service_epoch
      RETURNING *`
  )
}

/** Rows `reserved` or `submitted`, all keys. */
export async function countStage1JobsInFlight(db: Db): Promise<number> {
  const { rows } = (await db.execute(sql`SELECT count(*)::integer AS n FROM stage_jobs WHERE ${NON_TERMINAL}`)) as unknown as {
    rows: { n: number }[]
  }
  assert(rows.length === 1 && Number.isSafeInteger(rows[0].n), "in-flight count is not one integer")
  return rows[0].n
}

/**
 * The sweeper, two statements. (1) Up to batchMax non-terminal rows whose coalesce(submitted_at, created_at) is
 * at least olderThanMs old by the database clock, oldest first then by id, fail `abandoned`. (2) Up to batchMax
 * `done` rows finished at least that long ago with no stage result get one: not_saved, `abandoned`. A terminal
 * row never changes; a run the sweeper abandoned that wakes up later changes nothing (every write is conditional).
 * Rows another statement holds locked are skipped: they are live, and the next tick sees them again.
 */
export async function sweepStageJobs(
  db: Db,
  olderThanMs: number,
  batchMax: number
): Promise<{ failedRows: number; unsavedResults: number }> {
  assert(Number.isSafeInteger(olderThanMs) && olderThanMs >= 0, "sweep: olderThanMs is not a non-negative integer")
  assert(Number.isSafeInteger(batchMax) && batchMax > 0, "sweep: batchMax is not a positive integer")
  const age = sql`${olderThanMs} * interval '1 millisecond'`
  const failed = (await db.execute(
    sql`WITH stale AS (
        SELECT id FROM stage_jobs
        WHERE ${NON_TERMINAL} AND coalesce(submitted_at, created_at) <= now() - ${age}
        ORDER BY coalesce(submitted_at, created_at), id LIMIT ${batchMax}
        FOR UPDATE SKIP LOCKED)
      UPDATE stage_jobs SET state = 'failed', reason = 'abandoned', finished_at = now()
      WHERE id IN (SELECT id FROM stale) AND ${NON_TERMINAL}
      RETURNING id`
  )) as unknown as { rows: unknown[] }
  // The artifact and sources of a swept stage are unknown: the worker was never asked, so unverified with no sources.
  const unsaved = (await db.execute(
    sql`INSERT INTO stage_results (run_id, step, round, stage_job_id, artifact_state, sources, save_state, save_reason)
      SELECT j.run_id, j.step, j.round, j.id, 'unverified', '[]'::jsonb, 'not_saved', 'abandoned'
      FROM stage_jobs j
      WHERE j.state = 'done' AND j.finished_at <= now() - ${age}
        AND NOT EXISTS (SELECT 1 FROM stage_results s WHERE s.run_id = j.run_id AND s.step = j.step AND s.round = j.round)
      ORDER BY j.finished_at, j.id LIMIT ${batchMax}
      ON CONFLICT (run_id, step, round) DO NOTHING
      RETURNING id`
  )) as unknown as { rows: unknown[] }
  return { failedRows: failed.rows.length, unsavedResults: unsaved.rows.length }
}

/** The column writes for one submit outcome on a `reserved` row. */
function submitWrites(reply: SubmitReply): SQL[] {
  const reserved = sql`state = 'reserved'`
  switch (reply.kind) {
    case "job":
      return [
        setIf(reserved, "state", sql`'submitted'`),
        setIf(reserved, "remote_job_id", sql`${reply.jobId}`),
        setIf(reserved, "submitted_at", sql`now()`),
      ]
    case "epoch_changed":
      return [
        setIf(reserved, "state", sql`'failed'`),
        setIf(reserved, "reason", sql`'epoch_changed'`),
        setIf(reserved, "finished_at", sql`now()`),
      ]
    case "unavailable": {
      // SET reads the row as it was, so this attempt is `submit_attempts + 1`.
      const capped = sql`(state = 'reserved' AND submit_attempts + 1 >= ${SUBMIT_ATTEMPTS_MAX})`
      return [
        setIf(capped, "state", sql`'failed'`),
        setIf(capped, "reason", sql`'limit_exceeded'`),
        setIf(capped, "finished_at", sql`now()`),
      ]
    }
  }
}

/**
 * Count a submit on a non-terminal row and, only from `reserved`, save the job id (submitted), fail
 * epoch_changed, or at SUBMIT_ATTEMPTS_MAX attempts without a job fail limit_exceeded. Any other row is
 * unchanged. Throws AssertionError if the row holds a job id other than the reply's.
 */
export async function recordSubmitted(db: Db, key: StageJobKey, reply: SubmitReply): Promise<StageJob> {
  checkKey(key)
  const job = await mustExist(
    db,
    sql`UPDATE stage_jobs SET ${setIf(NON_TERMINAL, "submit_attempts", sql`submit_attempts + 1`)},
      ${sql.join(submitWrites(reply), sql`, `)} WHERE ${where(key)} RETURNING *`
  )
  if (reply.kind === "job") {
    assert(job.remoteJobId === null || job.remoteJobId === reply.jobId, "stage job holds a different job id")
  }
  return job
}

/** The column writes for one status reply, each applied only where `guard` holds. */
function pollWrites(guard: SQL, reply: PollReply, limits: PollLimits): SQL[] {
  switch (reply.state) {
    case "done":
      return [
        setIf(guard, "state", sql`'done'`),
        setIf(guard, "result_sha256", sql`${reply.resultSha256}::text`),
        setIf(guard, "result_bytes", sql`${reply.resultBytes}::integer`),
        setIf(guard, "charge_units", sql`1`),
        setIf(guard, "finished_at", sql`now()`),
      ]
    case "failed":
      return [
        setIf(guard, "state", sql`'failed'`),
        setIf(guard, "reason", sql`'job_failed'`),
        // Only the code and the class name cross the seam, never the message (008s).
        setIf(guard, "remote_error", sql`${JSON.stringify({ code: reply.error.code, exception: reply.error.exception })}::jsonb`),
        setIf(guard, "finished_at", sql`now()`),
      ]
    case "unknown":
      return [
        setIf(guard, "state", sql`'failed'`),
        setIf(guard, "reason", sql`'job_forgotten'`),
        setIf(guard, "finished_at", sql`now()`),
      ]
    case "queued":
    case "running": {
      // The deadline uses the database clock, the same one that wrote submitted_at.
      const late = sql`(polls + 1 >= ${limits.pollsMax}
        OR now() - submitted_at >= ${limits.pollDeadlineMs} * interval '1 millisecond')`
      return [
        setIf(guard, "polls", sql`polls + 1`),
        setIf(guard, "state", sql`CASE WHEN ${late} THEN 'failed' ELSE state END`),
        setIf(guard, "reason", sql`CASE WHEN ${late} THEN 'poll_deadline' ELSE reason END`),
        setIf(guard, "finished_at", sql`CASE WHEN ${late} THEN now() ELSE finished_at END`),
      ]
    }
  }
}

/**
 * Apply one status reply, only to a `submitted` row holding this job id; any other row is unchanged.
 * Throws AssertionError when a `done` reply for the committed job carries another hash or size.
 */
export async function recordPoll(
  db: Db,
  key: StageJobKey,
  jobId: string,
  reply: PollReply,
  limits: PollLimits
): Promise<StageJob> {
  checkKey(key)
  assert(Number.isSafeInteger(limits.pollsMax) && limits.pollsMax > 0, "pollsMax is not a positive integer")
  assert(Number.isSafeInteger(limits.pollDeadlineMs) && limits.pollDeadlineMs > 0, "pollDeadlineMs not positive")
  const guard = sql`(state = 'submitted' AND remote_job_id = ${jobId})`
  const job = await mustExist(
    db,
    sql`UPDATE stage_jobs SET ${sql.join(pollWrites(guard, reply, limits), sql`, `)} WHERE ${where(key)} RETURNING *`
  )
  if (reply.state === "done" && job.state === "done" && job.remoteJobId === jobId) {
    assert(
      job.resultSha256 === reply.resultSha256 && job.resultBytes === reply.resultBytes,
      "committed result hash differs from the replayed one"
    )
  }
  return job
}

/** A non-terminal row → failed with this reason (something broke); a terminal row is unchanged; null when there is no row. */
export async function failStageJob(db: Db, key: StageJobKey, reason: StageJobReason): Promise<StageJob | null> {
  checkKey(key)
  assert(STAGE_JOB_REASONS.includes(reason), "unknown failure reason")
  // The money is settled by settleStageSpend, which the caller runs after a terminal row.
  return one(
    db,
    sql`UPDATE stage_jobs SET ${setIf(NON_TERMINAL, "state", sql`'failed'`)},
      ${setIf(NON_TERMINAL, "reason", sql`${reason}::text`)},
      ${setIf(NON_TERMINAL, "finished_at", sql`now()`)}
      WHERE ${where(key)} RETURNING *`
  )
}

/** The row for this key, every storage rule re-checked; null when there is none. */
export async function getStageJob(db: Db, key: StageJobKey): Promise<StageJob | null> {
  checkKey(key)
  return one(db, sql`SELECT * FROM stage_jobs WHERE ${where(key)}`)
}

/**
 * A non-terminal row → `cancelled` (the researcher stopped the run) or `stopped` with the limit's word (the run's own
 * limits ended it); a terminal row is unchanged; null when there is no row. Never `failed`: nothing broke.
 */
export async function haltStageJob(db: Db, key: StageJobKey, halt: StageHalt): Promise<StageJob | null> {
  checkKey(key)
  if (halt.state === "stopped") assert(STAGE_JOB_STOP_REASONS.includes(halt.reason), "unknown stop reason")
  const reason = halt.state === "stopped" ? sql`${halt.reason}::text` : sql`NULL::text`
  return one(
    db,
    sql`UPDATE stage_jobs SET state = ${halt.state}::text, reason = ${reason}, finished_at = now()
      WHERE ${where(key)} AND ${NON_TERMINAL} RETURNING *`
  )
}

/**
 * The reservations of terminal stage rows, closed by what the row ended as (the key of a submit is
 * `<step>:<round>:submit`): `done` settles `measured` at the price (the estimate when no price is given: the
 * sweeper); `epoch_changed` is `released` at 0 (the worker refused the request, so no job exists and nothing was
 * billed); any other terminal row whose submit was dispatched settles `estimate_unconfirmed` at the estimate, whatever
 * the reason, because the service may hold a job nobody committed; a reservation never dispatched is `released`.
 */
function stagePick(target: SQL, price: number | null, tail: SQL): SQL {
  const unsent = sql`(sr.state = 'reserved' OR j.reason = 'epoch_changed')`
  const measured = price === null ? sql`sr.estimate_microusd` : sql`${price}::integer`
  return sql`SELECT sr.id, (CASE WHEN ${unsent} THEN 'released' ELSE 'settled' END)::text AS state,
      (CASE WHEN ${unsent} THEN 'released' WHEN j.state = 'done' THEN 'measured' ELSE 'estimate_unconfirmed' END)::text AS basis,
      (CASE WHEN ${unsent} THEN NULL WHEN j.state = 'done' THEN ${measured} ELSE sr.estimate_microusd END)::integer AS actual_microusd,
      (CASE WHEN ${unsent} THEN NULL WHEN j.state = 'done' THEN 0 ELSE sr.estimate_tokens END)::integer AS actual_tokens,
      (j.state = 'done' AND ${measured} > sr.estimate_microusd) AS overrun
    FROM spend_reservations sr JOIN stage_jobs j ON j.run_id = sr.run_id AND sr.key = j.step || ':' || j.round || ':submit'
    WHERE j.state IN ('done', 'failed', 'cancelled', 'stopped') AND sr.state IN ('reserved', 'dispatched') AND ${target} ${tail}`
}

/** Settle one terminal row's reservation (one statement); null when it has no open reservation (a replay, or no row yet). */
export async function settleStageSpend(db: Db, key: StageJobKey, price: number): Promise<Reservation | null> {
  checkKey(key)
  assert(Number.isSafeInteger(price) && price >= 0, "stage job: price is not a non-negative integer")
  const target = sql`sr.run_id = ${key.runId}::uuid AND j.step = ${key.step} AND j.round = ${key.round}`
  const { rows } = (await db.execute(closeStatement(stagePick(target, price, sql`FOR UPDATE OF sr`)))) as unknown as {
    rows: Parameters<typeof openReservation>[0][]
  }
  return rows.length === 0 ? null : openReservation(rows[0])
}

/** The sweeper's half: every terminal stage row's open reservation is closed as settleStageSpend would, in one statement (I8). */
export async function sweepStageSettlements(db: Db, batchMax: number): Promise<number> {
  assert(Number.isSafeInteger(batchMax) && batchMax > 0, "sweep: batchMax is not a positive integer")
  const tail = sql`ORDER BY sr.created_at, sr.id LIMIT ${batchMax} FOR UPDATE OF sr SKIP LOCKED`
  const { rows } = (await db.execute(closeStatement(stagePick(sql`true`, null, tail)))) as unknown as { rows: unknown[] }
  return rows.length
}
