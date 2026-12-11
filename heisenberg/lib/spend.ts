// The spend gate (slice 008c): every paid attempt reserves its worst case against the run's approved
// budget, is checked for a cancel again immediately before it leaves, and is settled afterwards.
// Each exported gate function is ONE SQL statement (neon-http has no transactions) except where a
// refusal needs a second statement to say why. The ceiling is checked against COUNTERS on the run row,
// never a sum(): a sum() subquery reads the statement's snapshot, so two parallel reserves would both pass
// (the 008b trigger lesson); the guarded UPDATE locks the row, so the second reserve re-reads the first's counters.
// Money is integer µUSD and tokens are counted separately (lib/estimates.ts). Nothing here logs a prompt,
// a key or an Authorization value; a reservation row holds numbers and a key made of a step name and a counter.
// Model: formal/job-protocol/SpendLedger.tla.

import { randomUUID } from "node:crypto"
import { eq, sql, type SQL } from "drizzle-orm"
import { assert, AssertionError } from "./assert"
import { getDb, type Db } from "./db"
import {
  SPEND_BASES,
  SPEND_CHARGE_BASES,
  SPEND_KINDS,
  SPEND_STATES,
  dockJobs,
  runSteps,
  runs,
  spendReservations,
  stageJobs,
  stageResults,
} from "./db-schema"
import {
  ATTEMPTS_PER_CALL_MAX,
  CANCEL_POLL_MS,
  CHARGED_ATTEMPTS_PER_CALL_MAX,
  CEILINGS,
  estimateSha256,
  type RunEstimate,
  CONCURRENCY_POLL_MS,
  RESERVATIONS_PER_RUN_MAX,
  ceilingsFor,
  type Ceilings,
  type RunMode,
} from "./estimates"
import { reportError } from "./observability"
import {
  ExternalCallError,
  RunBudgetError,
  RunStoppedError,
  type AttemptGate,
  type AttemptOutcome,
} from "./retry"

export type SpendKind = (typeof SPEND_KINDS)[number]
export type StopWord = "cancelled" | "deadline" | "budget_exhausted" | "approval_required"
/** `dock_limit`: the run already holds its mode's docking submits; a cap on submits is not a spend stop, so it sets no stop_reason. */
export type ReserveRefusal = StopWord | "concurrency" | "dock_limit" | "overrun"
export type DispatchRefusal = "cancelled" | "deadline" | "not_reserved"
export type SettleOutcome =
  | { basis: "measured"; microusd: number; tokens: number }
  | { basis: "refused" }
  | { basis: "estimated" }
  | { basis: "estimate_unconfirmed" }
export interface Reservation {
  runId: string
  key: string
  kind: SpendKind
  state: "reserved" | "dispatched" | "settled" | "released"
  basis: string | null
  estimateMicrousd: number
  estimateTokens: number
  actualMicrousd: number | null
  actualTokens: number | null
  overrun: boolean
}
export interface ReserveInput {
  runId: string
  key: string
  kind: SpendKind
  microusd: number
  tokens: number
}

interface StoredReservation {
  run_id: string
  key: string
  kind: string
  state: string
  basis: string | null
  estimate_microusd: number
  estimate_tokens: number
  actual_microusd: number | null
  actual_tokens: number | null
  overrun: boolean
  dispatched_at?: Date | string | null
}

const INT_MAX = 2_147_483_647
/** Characters of a reservation key: a step name, a counter and a random id fit in far less. */
const KEY_CHARS_MAX = 200
/** Tries to settle one attempt before leaving it to the sweeper. */
const SETTLE_TRIES = 2
/** ms a dispatch's own clock may pass the deadline its guard checked at the statement's start (a row-lock wait is bounded by one statement). */
const DISPATCH_CLOCK_SLACK_MS = 5_000
const isCounted = (kind: SpendKind) => kind === "llm" || kind === "exa"

async function rowsOf<T>(db: Db, query: SQL): Promise<T[]> {
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

/** The storage rules (the table's CHECKs) re-checked on a row we read: a read-side pair check (I4). */
export function openReservation(row: StoredReservation): Reservation {
  const at = `reservation ${row.run_id}/${row.key}`
  assert((SPEND_KINDS as readonly string[]).includes(row.kind), `${at}: unknown kind`)
  assert((SPEND_STATES as readonly string[]).includes(row.state), `${at}: unknown state`)
  assert(row.basis === null || (SPEND_BASES as readonly string[]).includes(row.basis), `${at}: unknown basis`)
  const settled = row.state === "settled"
  assert(settled === (row.actual_microusd !== null && row.actual_tokens !== null), `${at}: settled iff an actual is set`)
  assert(!settled || (SPEND_CHARGE_BASES as readonly string[]).includes(row.basis ?? ""), `${at}: settled without a charge basis`)
  assert((row.state === "released") === (row.basis === "released"), `${at}: released iff basis released`)
  assert(row.state === "settled" || row.state === "released" || row.basis === null, `${at}: an open reservation has a basis`)
  assert(row.estimate_microusd >= 0 && row.estimate_tokens >= 0, `${at}: negative estimate`)
  assert(
    row.overrun || ((row.actual_microusd ?? 0) <= row.estimate_microusd && (row.actual_tokens ?? 0) <= row.estimate_tokens),
    `${at}: actual above the estimate without an overrun`
  )
  return {
    runId: row.run_id,
    key: row.key,
    kind: row.kind as SpendKind,
    state: row.state as Reservation["state"],
    basis: row.basis,
    estimateMicrousd: row.estimate_microusd,
    estimateTokens: row.estimate_tokens,
    actualMicrousd: row.actual_microusd,
    actualTokens: row.actual_tokens,
    overrun: row.overrun,
  }
}

const APPROVED = sql`(approved_estimate_sha256 IS NOT NULL AND approved_estimate_sha256 = estimate_sha256)`

/** A per-mode ceiling as a SQL CASE on the run's mode: the environment's lowering applies at the call, as ceilingsFor says. */
function cap(field: keyof Ceilings, env?: Readonly<Record<string, string | undefined>>): SQL {
  const fast = ceilingsFor("fast", env)[field]
  const deep = ceilingsFor("deep", env)[field]
  return sql`(CASE mode WHEN 'fast' THEN ${fast}::bigint ELSE ${deep}::bigint END)`
}

const isUniqueViolation = (error: unknown): boolean => {
  const code = (error as { code?: string })?.code ?? (error as { cause?: { code?: string } })?.cause?.code
  return code === "23505"
}

const checkAmount = (n: number, what: string) =>
  assert(Number.isSafeInteger(n) && n >= 0 && n <= INT_MAX, `spend: ${what} is not a non-negative 32-bit integer`)

const RESERVED_ROW = (runId: string, key: string) =>
  sql`SELECT * FROM spend_reservations WHERE run_id = ${runId}::uuid AND key = ${key}`

// ---------------------------------------------------------------------------
// Closing reservations: one statement that settles or releases the picked rows and moves the run's counters
// ---------------------------------------------------------------------------

/**
 * `pick` selects (id, state, basis, actual_microusd, actual_tokens, overrun) of the reservations to close, with
 * FOR UPDATE: a `released` pick must come from `reserved` and a `settled` pick from `dispatched`. The same
 * statement moves each run's counters: reserved falls by the estimates, in_flight by the counted kinds, spent
 * and tokens rise by the actuals, and an overrun records its excess and stops the run (first writer wins).
 * Returns the closed rows, else `fallback`'s rows (a replay: the row as it already is).
 */
export function closeStatement(pick: SQL, fallback?: SQL): SQL {
  return sql`WITH p AS (${pick}),
    c AS (
      UPDATE spend_reservations sr SET state = p.state, basis = p.basis, actual_microusd = p.actual_microusd,
        actual_tokens = p.actual_tokens, overrun = p.overrun, settled_at = now()
      FROM p WHERE sr.id = p.id AND sr.state IN ('reserved', 'dispatched') RETURNING sr.*),
    a AS (
      SELECT run_id, sum(estimate_microusd)::integer AS est_m, sum(estimate_tokens)::integer AS est_t,
        sum(coalesce(actual_microusd, 0))::integer AS act_m, sum(coalesce(actual_tokens, 0))::integer AS act_t,
        (count(*) FILTER (WHERE kind IN ('llm', 'exa')))::integer AS flight,
        sum(CASE WHEN overrun THEN greatest(actual_microusd - estimate_microusd, 0) ELSE 0 END)::integer AS over_m,
        bool_or(overrun) AS any_over
      FROM c GROUP BY run_id),
    r AS (
      UPDATE runs SET reserved_microusd = reserved_microusd - a.est_m, reserved_tokens = reserved_tokens - a.est_t,
        in_flight = in_flight - a.flight, spent_microusd = spent_microusd + a.act_m, tokens = tokens + a.act_t,
        overrun_microusd = overrun_microusd + a.over_m,
        stop_reason = coalesce(stop_reason, CASE WHEN a.any_over THEN 'overrun' END),
        stopped_at = coalesce(stopped_at, CASE WHEN a.any_over THEN clock_timestamp() END)
      FROM a WHERE runs.id = a.run_id RETURNING runs.id)
    SELECT * FROM c${fallback ? sql` UNION ALL SELECT f.* FROM (${fallback}) f WHERE NOT EXISTS (SELECT 1 FROM c)` : sql``}`
}

/** The rows a closing statement returned, only those it closed itself (a fallback row is a replay). */
async function closeRows(db: Db, pick: SQL, fallback?: SQL): Promise<StoredReservation[]> {
  return rowsOf<StoredReservation>(db, closeStatement(pick, fallback))
}

// ---------------------------------------------------------------------------
// reserve
// ---------------------------------------------------------------------------

async function existing(db: Db, runId: string, key: string): Promise<Reservation | null> {
  const [row] = await rowsOf<StoredReservation>(db, RESERVED_ROW(runId, key))
  return row ? openReservation(row) : null
}

/**
 * Why a reserve was refused. Statement 1 stamps the run's final stop only when the attempt cannot be afforded even
 * ALONE (spent + estimate over the ceiling in µUSD or tokens, or the reservation count full) or the deadline passed:
 * an attempt that fits alone but not beside the open reservations of other attempts is only busy (`concurrency`) and
 * writes NOTHING to the run row (first writer of a stop wins; a cancel already set its own). Statement 2 reads the
 * run row's latest version to choose the word.
 */
async function refusal(db: Db, input: ReserveInput): Promise<ReserveRefusal> {
  const tooBig = sql`(spent_microusd + ${input.microusd}::bigint > ${cap("microusdMax")}
    OR tokens + ${input.tokens}::bigint > ${cap("tokensMax")}
    OR (SELECT count(*) FROM spend_reservations WHERE run_id = runs.id) >= ${RESERVATIONS_PER_RUN_MAX})`
  await db.execute(
    sql`UPDATE runs SET stop_reason = CASE WHEN deadline_at <= now() THEN 'deadline' ELSE 'budget_exhausted' END, stopped_at = clock_timestamp()
      WHERE id = ${input.runId}::uuid AND stop_reason IS NULL AND cancelled_at IS NULL AND ${APPROVED} AND (deadline_at <= now() OR ${tooBig})`
  )
  const [row] = await rowsOf<{ approved: boolean; cancelled: boolean; stop_reason: string | null; dock_full: boolean }>(
    db,
    sql`SELECT ${APPROVED} AS approved, cancelled_at IS NOT NULL AS cancelled, stop_reason,
        (SELECT count(*) FROM spend_reservations WHERE run_id = runs.id AND kind = 'dock' AND state <> 'released') >= ${cap("dockSubmitsMax")} AS dock_full
      FROM runs WHERE id = ${input.runId}::uuid`
  )
  // A run deleted under a call: nothing to charge, so it is stopped.
  if (!row || row.cancelled) return "cancelled"
  if (!row.approved) return "approval_required"
  if (row.stop_reason === "deadline") return "deadline"
  if (row.stop_reason === "overrun") return "overrun"
  if (row.stop_reason !== null) return row.stop_reason === "cancelled" ? "cancelled" : "budget_exhausted"
  if (input.kind === "dock" && row.dock_full) return "dock_limit"
  // It fits alone, so only a busy slot or another attempt's open reservation is in the way: wait, record nothing.
  return "concurrency"
}

/**
 * Reserve one attempt's worst case: a guarded UPDATE of the run row (approved with the stored hash, not
 * cancelled, not stopped, before the deadline by the database clock, spent + reserved + estimate within the
 * ceiling in µUSD and tokens, a free slot for llm and exa) and the reservation row, in one statement. A key
 * already reserved returns the existing row and changes nothing; a concurrent duplicate loses on the unique
 * key and its counter update rolls back with it.
 */
export async function reserveSpend(
  db: Db,
  input: ReserveInput
): Promise<{ ok: true; reservation: Reservation; replay: boolean } | { ok: false; reason: ReserveRefusal }> {
  checkAmount(input.microusd, "microusd")
  checkAmount(input.tokens, "tokens")
  assert(SPEND_KINDS.includes(input.kind), "spend: unknown kind")
  assert(input.key.length >= 1 && input.key.length <= KEY_CHARS_MAX, "spend: key is empty or too long")
  const flight = isCounted(input.kind) ? 1 : 0
  // shortcut: the dock-cap and reservation-count subselects read the statement's snapshot, so two parallel dock submits at 3 of 4
  // (or two reserves at RESERVATIONS_PER_RUN_MAX - 1) can both pass; money stays counter-guarded and the browser submits one at a
  // time. Upgrade to a counter on the run row if docking is ever driven in parallel (014c).
  const guard = sql`${APPROVED} AND cancelled_at IS NULL AND stop_reason IS NULL AND deadline_at > now()
    AND spent_microusd + reserved_microusd + ${input.microusd}::bigint <= ${cap("microusdMax")}
    AND tokens + reserved_tokens + ${input.tokens}::bigint <= ${cap("tokensMax")}
    AND (${flight} = 0 OR in_flight < ${cap("llmInFlightMax")})
    AND (${input.kind === "dock" ? 1 : 0} = 0 OR (SELECT count(*) FROM spend_reservations WHERE run_id = runs.id AND kind = 'dock' AND state <> 'released') < ${cap("dockSubmitsMax")})
    AND (SELECT count(*) FROM spend_reservations WHERE run_id = runs.id) < ${RESERVATIONS_PER_RUN_MAX}
    AND NOT EXISTS (SELECT 1 FROM spend_reservations WHERE run_id = runs.id AND key = ${input.key})`
  try {
    const rows = await rowsOf<StoredReservation>(
      db,
      sql`WITH u AS (
          UPDATE runs SET reserved_microusd = reserved_microusd + ${input.microusd}, reserved_tokens = reserved_tokens + ${input.tokens},
            in_flight = in_flight + ${flight}
          WHERE id = ${input.runId}::uuid AND ${guard} RETURNING id)
        INSERT INTO spend_reservations (run_id, key, kind, estimate_microusd, estimate_tokens)
        SELECT id, ${input.key}, ${input.kind}, ${input.microusd}, ${input.tokens} FROM u RETURNING *`
    )
    if (rows.length === 1) return { ok: true, reservation: openReservation(rows[0]), replay: false }
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
  }
  const prior = await existing(db, input.runId, input.key)
  if (prior) {
    // One key, one meaning: the same key for another kind or amount is a caller bug.
    assert(
      prior.kind === input.kind && prior.estimateMicrousd === input.microusd && prior.estimateTokens === input.tokens,
      "spend: the key was reserved for another attempt"
    )
    return { ok: true, reservation: prior, replay: true }
  }
  return { ok: false, reason: await refusal(db, input) }
}

// ---------------------------------------------------------------------------
// dispatch, settle, release, sweep
// ---------------------------------------------------------------------------

const releasePick = (where: SQL) =>
  sql`SELECT id, 'released'::text AS state, 'released'::text AS basis, NULL::integer AS actual_microusd,
    NULL::integer AS actual_tokens, false AS overrun FROM spend_reservations WHERE state = 'reserved' AND ${where} FOR UPDATE`

/**
 * Move `reserved` to `dispatched`, only if the run is not cancelled and not past its deadline: the run row is
 * share-locked in the same statement, so a cancel either committed first (and this refuses) or waits for this
 * statement (and the attempt counts as started before it). A refusal releases the reservation: nothing is sent.
 * Already `dispatched` is ok (a replay: the keyed request is itself idempotent).
 */
export async function dispatchSpend(
  db: Db,
  runId: string,
  key: string
): Promise<{ ok: true } | { ok: false; reason: DispatchRefusal }> {
  const [row] = await rowsOf<{ moved: number; before: string | null }>(
    db,
    sql`WITH d AS (
        UPDATE spend_reservations SET state = 'dispatched', dispatched_at = clock_timestamp()
        WHERE run_id = ${runId}::uuid AND key = ${key} AND state = 'reserved'
          AND EXISTS (SELECT 1 FROM runs r WHERE r.id = run_id AND r.cancelled_at IS NULL AND r.deadline_at > now() FOR SHARE)
        RETURNING id)
      SELECT (SELECT count(*) FROM d)::integer AS moved,
        (SELECT state FROM spend_reservations WHERE run_id = ${runId}::uuid AND key = ${key}) AS before`
  )
  if (row.moved === 1 || row.before === "dispatched") return { ok: true }
  if (row.before !== "reserved" && row.before !== "released") return { ok: false, reason: "not_reserved" }
  if (row.before === "reserved") await closeRows(db, releasePick(sql`run_id = ${runId}::uuid AND key = ${key}`))
  // The word comes from a FRESH statement: the one above read the run row's older snapshot, so a cancel that committed
  // while it waited on the row lock would be reported as a deadline.
  const [now] = await rowsOf<{ cancelled: boolean }>(db, sql`SELECT cancelled_at IS NOT NULL AS cancelled FROM runs WHERE id = ${runId}::uuid`)
  // A cancel releases the run's `reserved` reservations itself: one it released was refused by the cancel.
  if (row.before === "released" && !now?.cancelled) return { ok: false, reason: "not_reserved" }
  return { ok: false, reason: now?.cancelled ? "cancelled" : "deadline" }
}

/** The pick for one settlement: the reservation's own estimate stands in for an actual the provider never reported. */
function settlePick(runId: string, key: string, outcome: SettleOutcome): SQL {
  const basis = outcome.basis
  let money = sql`estimate_microusd`
  let tokens = sql`estimate_tokens`
  if (outcome.basis === "refused") {
    money = sql`0`
    tokens = sql`0`
  } else if (outcome.basis === "measured") {
    checkAmount(outcome.microusd, "measured microusd")
    checkAmount(outcome.tokens, "measured tokens")
    money = sql`${outcome.microusd}::integer`
    tokens = sql`${outcome.tokens}::integer`
  }
  const over = outcome.basis === "measured" ? sql`(${money} > estimate_microusd OR ${tokens} > estimate_tokens)` : sql`false`
  return sql`SELECT id, 'settled'::text AS state, ${basis}::text AS basis, ${money} AS actual_microusd, ${tokens} AS actual_tokens,
    ${over} AS overrun FROM spend_reservations WHERE run_id = ${runId}::uuid AND key = ${key} AND state = 'dispatched' FOR UPDATE`
}

/** Settle a `dispatched` reservation once: reserved becomes spent. A replay returns the row unchanged. */
export async function settleSpend(db: Db, runId: string, key: string, outcome: SettleOutcome): Promise<Reservation> {
  const [row] = await closeRows(db, settlePick(runId, key, outcome), RESERVED_ROW(runId, key))
  assert(row !== undefined, "settle: no reservation for the key")
  return openReservation(row)
}

/** Release a `reserved` reservation (nothing was sent): no charge. Null when nothing was released (a dispatched, settled, released or missing one). */
export async function releaseSpend(db: Db, runId: string, key: string): Promise<Reservation | null> {
  const [row] = await closeRows(db, releasePick(sql`run_id = ${runId}::uuid AND key = ${key}`))
  return row ? openReservation(row) : null
}

/**
 * The sweeper's half: a `reserved` row older than `olderThanMs` is released, a `dispatched` row older than that
 * is settled `estimate_unconfirmed` (a crash between dispatch and settle must still reach the ledger).
 * Rows another statement holds locked are skipped: they are live.
 */
export async function sweepSpend(
  db: Db,
  olderThanMs: number,
  batchMax: number
): Promise<{ released: number; settled: number }> {
  assert(Number.isSafeInteger(olderThanMs) && olderThanMs >= 0, "sweep: olderThanMs is not a non-negative integer")
  assert(Number.isSafeInteger(batchMax) && batchMax > 0, "sweep: batchMax is not a positive integer")
  const age = sql`${olderThanMs} * interval '1 millisecond'`
  const released = await closeRows(db, sweepPick("reserved", "created_at", age, batchMax))
  const settled = await closeRows(db, sweepPick("dispatched", "dispatched_at", age, batchMax))
  return { released: released.length, settled: settled.length }
}

function sweepPick(state: "reserved" | "dispatched", column: "created_at" | "dispatched_at", age: SQL, batchMax: number): SQL {
  const closed =
    state === "reserved"
      ? sql`'released'::text AS state, 'released'::text AS basis, NULL::integer AS actual_microusd, NULL::integer AS actual_tokens`
      : sql`'settled'::text AS state, 'estimate_unconfirmed'::text AS basis, estimate_microusd AS actual_microusd, estimate_tokens AS actual_tokens`
  return sql`SELECT id, ${closed}, false AS overrun FROM spend_reservations
    WHERE state = ${state} AND ${sql.raw(column)} <= now() - ${age}
    ORDER BY ${sql.raw(column)}, id LIMIT ${batchMax} FOR UPDATE SKIP LOCKED`
}

// ---------------------------------------------------------------------------
// cancel and approve (the researcher's two decisions)
// ---------------------------------------------------------------------------

/**
 * Statement 1 sets cancelled_at (first writer wins), `stop_reason = 'cancelled'` if none is set, and the run's
 * status where it was `running`; a `done` or `failed` run is left alone (`run_finished`). Statement 2 releases the
 * run's `reserved` reservations (a `dispatched` attempt is aborted by its own process, which polls cancelled_at).
 * The cancel is a write to the run row and every reserve and dispatch is a guarded write to the same row, so a
 * guarded statement either ran before the cancel committed or finds cancelled_at set.
 */
export async function cancelRun(
  db: Db,
  ownerId: string,
  runId: string
): Promise<{ result: "cancelled" | "already_cancelled" | "run_finished" | "not_found"; run?: { cancelledAt: Date; stopReason: string } }> {
  const [row] = await rowsOf<{ cancelled_at: Date | string; stop_reason: string; was: boolean | null }>(
    db,
    sql`WITH old AS (SELECT cancelled_at IS NOT NULL AS was FROM runs WHERE id = ${runId}::uuid AND owner_id = ${ownerId}),
      u AS (
        UPDATE runs SET cancelled_at = coalesce(cancelled_at, clock_timestamp()), stop_reason = coalesce(stop_reason, 'cancelled'),
          stopped_at = coalesce(stopped_at, clock_timestamp()), status = CASE WHEN status = 'running' THEN 'cancelled' ELSE status END
        WHERE id = ${runId}::uuid AND owner_id = ${ownerId} AND status IN ('running', 'cancelled')
        RETURNING cancelled_at, stop_reason)
      SELECT u.cancelled_at, u.stop_reason, (SELECT was FROM old) AS was FROM u`
  )
  if (!row) {
    const found = await rowsOf<{ id: string }>(db, sql`SELECT id FROM runs WHERE id = ${runId}::uuid AND owner_id = ${ownerId}`)
    return { result: found.length > 0 ? "run_finished" : "not_found" }
  }
  await closeRows(db, releasePick(sql`run_id = ${runId}::uuid`))
  const cancelledAt = row.cancelled_at instanceof Date ? row.cancelled_at : new Date(row.cancelled_at)
  return { result: row.was ? "already_cancelled" : "cancelled", run: { cancelledAt, stopReason: row.stop_reason } }
}

/**
 * Approve exactly the stored estimate: the hash must equal `estimate_sha256` (409 otherwise). The deadline is
 * fixed at the first approval (database clock plus the mode's deadline); a second call changes nothing.
 */
export async function approveRun(
  db: Db,
  ownerId: string,
  runId: string,
  estimateSha256Hex: string
): Promise<{ result: "approved" | "already_approved" | "estimate_mismatch" | "not_found"; deadlineAt?: Date }> {
  const deadline = sql`(CASE mode WHEN 'fast' THEN ${CEILINGS.fast.deadlineMs}::bigint ELSE ${CEILINGS.deep.deadlineMs}::bigint END) * interval '1 millisecond'`
  const [row] = await rowsOf<{ deadline_at: Date | string; was: boolean | null }>(
    db,
    sql`WITH old AS (SELECT approved_at IS NOT NULL AS was FROM runs WHERE id = ${runId}::uuid AND owner_id = ${ownerId}),
      u AS (
        UPDATE runs SET approved_estimate_sha256 = coalesce(approved_estimate_sha256, estimate_sha256),
          approved_at = coalesce(approved_at, now()), approval_basis = coalesce(approval_basis, 'approve_route'),
          deadline_at = coalesce(deadline_at, now() + ${deadline})
        WHERE id = ${runId}::uuid AND owner_id = ${ownerId} AND estimate_sha256 = ${estimateSha256Hex}
        RETURNING deadline_at)
      SELECT u.deadline_at, (SELECT was FROM old) AS was FROM u`
  )
  if (row) {
    const deadlineAt = row.deadline_at instanceof Date ? row.deadline_at : new Date(row.deadline_at)
    return { result: row.was ? "already_approved" : "approved", deadlineAt }
  }
  const found = await rowsOf<{ id: string }>(db, sql`SELECT id FROM runs WHERE id = ${runId}::uuid AND owner_id = ${ownerId}`)
  return { result: found.length > 0 ? "estimate_mismatch" : "not_found" }
}

/** SQL true when the run is cancelled, unapproved, stopped or past its deadline: the conditions readRunHalt names, for a statement that must write nothing then (a stage that never began has no row). */
export const runHaltedSql = (runId: string): SQL =>
  sql`EXISTS (SELECT 1 FROM runs h WHERE h.id = ${runId}::uuid AND (h.cancelled_at IS NOT NULL OR h.stop_reason IS NOT NULL
    OR NOT (h.approved_estimate_sha256 IS NOT NULL AND h.approved_estimate_sha256 = h.estimate_sha256) OR h.deadline_at <= now()))`

/** What stops a run at a step boundary, read in one statement: a cancel, or a limit (the stage 1 workflow's reserve and polls). */
export type RunHalt = { state: "cancelled" } | { state: "stopped"; reason: "deadline" | "budget_exhausted" | "approval_required" }

export async function readRunHalt(db: Db, runId: string): Promise<RunHalt | null> {
  // A deadline seen here is stamped as the run's stop (first writer wins), as a refused reserve would; the guard keeps a
  // read that finds nothing to stamp from rewriting the row.
  const [row] = await rowsOf<{ cancelled: boolean; approved: boolean; stop_reason: string | null; late: boolean }>(
    db,
    sql`WITH stamp AS (
        UPDATE runs SET stop_reason = 'deadline', stopped_at = clock_timestamp()
        WHERE id = ${runId}::uuid AND stop_reason IS NULL AND cancelled_at IS NULL AND ${APPROVED} AND deadline_at <= now() RETURNING id)
      SELECT cancelled_at IS NOT NULL AS cancelled, ${APPROVED} AS approved, stop_reason, coalesce(deadline_at <= now(), false) AS late
      FROM runs WHERE id = ${runId}::uuid`
  )
  if (!row) return null
  if (row.cancelled) return { state: "cancelled" }
  if (!row.approved) return { state: "stopped", reason: "approval_required" }
  if (row.stop_reason === "deadline" || row.late) return { state: "stopped", reason: "deadline" }
  return row.stop_reason === null ? null : { state: "stopped", reason: "budget_exhausted" }
}

/** The halt a gate refusal stands for, as readRunHalt would read it (any other stop reads as budget_exhausted). */
export function runHaltOf(error: RunStoppedError): RunHalt {
  if (error.reason === "cancelled") return { state: "cancelled" }
  if (error.reason === "deadline" || error.reason === "approval_required") return { state: "stopped", reason: error.reason }
  return { state: "stopped", reason: "budget_exhausted" }
}

/** Milliseconds one halt read may take (a run-row read); past it, or at the deadline if sooner, the capture stops `halt_failed`. */
export const HALT_READ_MS_MAX = 5_000

/**
 * `halt()` bounded to min(HALT_READ_MS_MAX, `leftMs`) of wall time (a real timer: the read is real I/O): the halt;
 * "deadline" without a read when no time is left; "halt_failed" when it rejects or does not settle in time, the
 * failure sent to reportError. `halt_failed` means the capture stopped itself because it could not read the run's
 * status; the run was not stopped. A capture that cannot tell whether its run may go on never sends blind. An
 * AssertionError is a bug and is rethrown. Used by lib/ctgov.ts and lib/pubmed.ts before every attempt.
 */
export async function readHaltWithin(
  halt: () => Promise<RunHalt | null>,
  leftMs: number,
  where: string
): Promise<RunHalt | null | "halt_failed" | "deadline"> {
  if (leftMs <= 0) return "deadline"
  const boundMs = Math.min(HALT_READ_MS_MAX, leftMs)
  const late = Promise.withResolvers<"late">()
  const timer = setTimeout(() => late.resolve("late"), boundMs)
  try {
    // race() subscribes to the read, so a rejection after the bound is handled, never unhandled.
    const read = await Promise.race([halt(), late.promise])
    if (read !== "late") return read
    reportError(where, new Error(`halt read did not settle within ${boundMs} ms`))
    return "halt_failed"
  } catch (error) {
    if (error instanceof AssertionError) throw error
    reportError(where, error)
    return "halt_failed"
  } finally {
    clearTimeout(timer)
  }
}

// ---------------------------------------------------------------------------
// Paid attempts: the per-attempt gate for fetchWithRetry, and a one-shot wrapper
// ---------------------------------------------------------------------------

/** Keys are unique per attempt: a per-process counter plus a random id, so two instances never collide. */
const PROCESS_ID = randomUUID().slice(0, 8)
let keyCounter = 0
/** `<kind>:<step>:<n>`: the step is the route's name, so getRunBudget can attribute the spend to its stage. */
export const attemptKey = (kind: SpendKind, step: string | undefined) => `${kind}:${step ?? "run"}:${keyCounter++}-${PROCESS_ID}`

/** A refusal as the error a caller sees: a busy slot is RunBudgetError (429), every stop is RunStoppedError. */
export function refusalError(reason: ReserveRefusal | DispatchRefusal): Error {
  if (reason === "concurrency") return new RunBudgetError(429, "This run is busy: all its model slots are in use. Try again.")
  if (reason === "not_reserved") return new AssertionError("spend: the reservation is not open")
  return new RunStoppedError(reason)
}

/** The database for a paid attempt: one that cannot be reached means the attempt is not sent (503). */
export function gateDb(): Db {
  try {
    return getDb()
  } catch (error) {
    return storageDown(error)
  }
}

/** The ledger or the run could not be reached: a paid attempt that cannot be counted is not sent. */
function storageDown(error: unknown): never {
  if (error instanceof RunStoppedError || error instanceof RunBudgetError || error instanceof AssertionError) throw error
  reportError("spend.database", error)
  throw new RunBudgetError(503, "Run storage is unavailable.")
}

/** A settlement that fails leaves the reservation `dispatched`: the sweeper settles it at the upper bound, so the reply still reaches the caller. */
async function settleQuietly(db: Db, runId: string, key: string, outcome: SettleOutcome): Promise<Reservation | null> {
  // One retry: a transient database error right after the reply must not leave the money to the sweeper's 30 minutes.
  for (let attempt = 1; ; attempt++) {
    try {
      return await settleSpend(db, runId, key, outcome)
    } catch (error) {
      if (attempt < SETTLE_TRIES) continue
      reportError("spend.settle", error, { level: "warning", extra: { runId, key } })
      return null
    }
  }
}

/** Dispatch a reserved attempt, or release it: a reservation that will never be sent must not hold a slot until the sweeper. */
async function dispatchOrRelease(db: Db, runId: string, key: string): Promise<void> {
  try {
    const d = await dispatchSpend(db, runId, key)
    if (!d.ok) throw refusalError(d.reason)
  } catch (error) {
    // A refusal already released it (a no-op here); a database error did not.
    await releaseSpend(db, runId, key).catch(() => undefined)
    throw error
  }
}

/** How an attempt that threw ended: an HTTP error status means the provider refused it (not billed); anything else may have been billed. */
export const settleAfterError = (error: unknown): SettleOutcome =>
  error instanceof ExternalCallError && error.status !== undefined ? { basis: "refused" } : { basis: "estimate_unconfirmed" }

export interface CallBudget {
  /** HTTP attempts started by this logical call (transport retries and structured re-asks together). */
  attempts: number
  /** Attempts that ended `measured` or `estimate_unconfirmed`. */
  charged: number
}

export interface PaidCallSpec {
  db: Db
  runId: string
  kind: "llm" | "exa"
  step: string | undefined
  /** One attempt's worst case. */
  microusd: number
  tokens: number
  /** ms this call may wait for a slot (CONCURRENCY_WAIT_MS_MAX inside the call's maxTotalMs). */
  waitMs: number
  /** Turns a reply that ended an attempt into its settlement (LLM: measured from usage); default `estimated`. */
  settleReply?: (response: Response) => Promise<SettleOutcome>
  budget?: CallBudget
  /** The caller's own end (a trace's deadline): it ends a wait for a slot, nothing reserved; absent: only waitMs does. */
  signal?: AbortSignal
  /** Test seams. */
  sleep?: (ms: number) => Promise<void>
}

/**
 * The spend gate for one logical call: `gate` reserves and dispatches before every HTTP attempt and settles after
 * it; `signal` aborts the request when the run is cancelled (read from the run row every CANCEL_POLL_MS from the
 * first dispatch until `close()`, which includes the backoff between attempts); `close()` must run when the call ends.
 */
export function openPaidCall(spec: PaidCallSpec): { gate: AttemptGate; signal: AbortSignal; close: () => void } {
  const controller = new AbortController()
  const budget = spec.budget ?? { attempts: 0, charged: 0 }
  const sleep = spec.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const keys = new Map<number, string>()
  let watcher: ReturnType<typeof setInterval> | undefined
  let reading = false

  const watch = () => {
    watcher = setInterval(async () => {
      if (reading || controller.signal.aborted) return
      reading = true
      try {
        const [row] = await spec.db.select({ at: runs.cancelledAt }).from(runs).where(eq(runs.id, spec.runId))
        if (row?.at) controller.abort(new RunStoppedError("cancelled"))
      } catch {
        // A failed read is retried by the next tick; the next reserve or dispatch checks the run anyway.
      } finally {
        reading = false
      }
    }, CANCEL_POLL_MS)
    watcher.unref?.()
  }

  const reserve = async (key: string) => {
    const started = Date.now()
    for (;;) {
      const r = await reserveSpend(spec.db, { runId: spec.runId, key, kind: spec.kind, microusd: spec.microusd, tokens: spec.tokens })
      if (r.ok) return
      if (r.reason !== "concurrency") throw refusalError(r.reason)
      if (Date.now() - started + CONCURRENCY_POLL_MS > spec.waitMs) throw refusalError("concurrency")
      await sleep(CONCURRENCY_POLL_MS)
      // Checked between polls, so the wait outlives the caller's end by at most CONCURRENCY_POLL_MS.
      spec.signal?.throwIfAborted()
    }
  }

  const gate: AttemptGate = {
    async before(attempt) {
      budget.attempts++
      const key = attemptKey(spec.kind, spec.step)
      try {
        await reserve(key)
        await dispatchOrRelease(spec.db, spec.runId, key)
      } catch (error) {
        // The caller's own end during a slot wait is its reason, not storage being down.
        if (spec.signal?.aborted && error === spec.signal.reason) throw error
        return storageDown(error)
      }
      keys.set(attempt, key)
      if (!watcher) watch()
    },
    async after(attempt, outcome: AttemptOutcome) {
      const key = keys.get(attempt)
      if (key === undefined) return
      keys.delete(attempt)
      let settle: SettleOutcome
      if (outcome.kind === "error") settle = settleAfterError(outcome.error)
      else if (outcome.response.status >= 400) settle = { basis: "refused" }
      else settle = (await spec.settleReply?.(outcome.response).catch(() => undefined)) ?? { basis: spec.settleReply ? "estimate_unconfirmed" : "estimated" }
      const done = await settleQuietly(spec.db, spec.runId, key, settle)
      if (done?.basis === "measured" || done?.basis === "estimate_unconfirmed") budget.charged++
    },
    more: () => budget.charged < CHARGED_ATTEMPTS_PER_CALL_MAX && budget.attempts < ATTEMPTS_PER_CALL_MAX,
  }
  return { gate, signal: controller.signal, close: () => clearInterval(watcher) }
}

/**
 * One paid attempt that is not an HTTP retry loop (a docking submit): reserve, dispatch, `send`, settle.
 * A refusal throws before anything is sent; the settlement is `estimated` after an answer (Modal reports no cost to
 * this code), `refused` after an error status, `estimate_unconfirmed` after any other failure.
 */
export async function paidOnce<T>(db: Db, input: ReserveInput, send: () => Promise<T>): Promise<T> {
  try {
    const r = await reserveSpend(db, input)
    if (!r.ok) throw refusalError(r.reason)
    await dispatchOrRelease(db, input.runId, input.key)
  } catch (error) {
    return storageDown(error)
  }
  let result: T
  try {
    result = await send()
  } catch (error) {
    await settleQuietly(db, input.runId, input.key, settleAfterError(error))
    throw error
  }
  await settleQuietly(db, input.runId, input.key, { basis: "estimated" })
  return result
}

// ---------------------------------------------------------------------------
// The partial result
// ---------------------------------------------------------------------------

export type BudgetStageState = "completed" | "failed" | "cancelled" | "stopped" | "not_started"
export interface BudgetStage {
  step: string
  state: BudgetStageState
  reason: string | null
  artifacts: { stageResultId?: string; manifestId?: string; overlapRecordId?: string; runStepId?: string }[]
  estimated_microusd: number
  actual_microusd: number
}
export interface RunBudget {
  runId: string
  mode: RunMode
  status: string
  stop: { reason: string; at: Date | null } | null
  estimate: RunEstimate | null
  estimate_sha256: string | null
  approval: { basis: string; at: Date; estimate_sha256: string } | null
  ceilings: Ceilings
  deadline_at: Date | null
  stages: BudgetStage[]
  spend: {
    estimated_microusd: number
    actual_microusd: number
    estimated_tokens: number
    actual_tokens: number
    reserved_microusd: number
    overrun_microusd: number
  }
  reservations: { reserved: number; dispatched: number; settled: number; released: number }
}

type RunRow = typeof runs.$inferSelect
type Json = Record<string, unknown>

/** A row as jsonb gives it (snake_case keys, timestamps as ISO text) in the shape drizzle's select gives: top-level keys only, nested jsonb untouched. */
function revive<T>(row: Json): T {
  const out: Json = {}
  for (const [key, value] of Object.entries(row)) {
    const name = key.replace(/_([a-z0-9])/g, (_m, c: string) => c.toUpperCase())
    out[name] = key.endsWith("_at") && typeof value === "string" ? new Date(value) : value
  }
  return out as T
}

/** The stage a reservation belongs to, from its key (llm and exa: the route's step; dock; stage 1: the stage). */
export function stageOfKey(key: string): string {
  const parts = key.split(":")
  if (parts[0] === "llm" || parts[0] === "exa") return parts[1] ?? "run"
  return parts[0] === "dock" ? "dock" : parts[0]
}

/** I1 to I5 on what was read: the run row's counters equal the ledger's sums, and every rule of a reservation holds. */
function assertLedger(run: RunRow, rows: (Reservation & { dispatchedAt: Date | null })[]): void {
  const at = `run ${run.id}`
  const open = rows.filter((r) => r.state === "reserved" || r.state === "dispatched")
  const sum = (list: { v: number }[]) => list.reduce((n, x) => n + x.v, 0)
  const settled = rows.filter((r) => r.state === "settled")
  assert(run.reservedMicrousd === sum(open.map((r) => ({ v: r.estimateMicrousd }))), `${at}: reserved_microusd differs from the ledger`)
  assert(run.reservedTokens === sum(open.map((r) => ({ v: r.estimateTokens }))), `${at}: reserved_tokens differs from the ledger`)
  assert(run.spentMicrousd === sum(settled.map((r) => ({ v: r.actualMicrousd ?? 0 }))), `${at}: spent_microusd differs from the ledger`)
  assert(run.inFlight === open.filter((r) => r.kind === "llm" || r.kind === "exa").length, `${at}: in_flight differs from the ledger`)
  // A run from before migration 0012 has tokens and no ledger; every other run's tokens is written only by a settlement.
  assert(run.estimate === null || run.tokens === sum(settled.map((r) => ({ v: r.actualTokens ?? 0 }))), `${at}: tokens differs from the ledger's settled tokens`)
  const overran = rows.some((r) => r.overrun)
  const pinned = CEILINGS[run.mode]
  assert(overran || run.spentMicrousd + run.reservedMicrousd <= pinned.microusdMax, `${at}: spent + reserved passes the µUSD ceiling`)
  assert(overran || run.tokens + run.reservedTokens <= pinned.tokensMax, `${at}: tokens + reserved passes the token ceiling`)
  assert(run.overrunMicrousd === 0 || overran, `${at}: an overrun with no overrun reservation`)
  assert(run.approvedEstimateSha256 === null || run.approvedEstimateSha256 === run.estimateSha256, `${at}: the approval names another estimate`)
  assert(run.estimate === null || estimateSha256(run.estimate as RunEstimate) === run.estimateSha256, `${at}: estimate_sha256 is not the estimate's hash`)
  for (const r of rows) {
    const cancelled = run.cancelledAt?.getTime()
    assert(r.dispatchedAt === null || cancelled === undefined || r.dispatchedAt.getTime() <= cancelled, `${at}: ${r.key} was dispatched after the cancel`)
    // The deadline is checked against the statement's start and dispatched_at is written when its row is reached (after any lock wait): a few ms of slack.
    assert(r.dispatchedAt === null || run.deadlineAt === null || r.dispatchedAt.getTime() <= run.deadlineAt.getTime() + DISPATCH_CLOCK_SLACK_MS, `${at}: ${r.key} was dispatched after the deadline`)
  }
}

const emptyStage = (step: string, estimated: number, actual: number): BudgetStage => ({
  step,
  state: "not_started",
  reason: null,
  artifacts: [],
  estimated_microusd: estimated,
  actual_microusd: actual,
})

/** Why a stage that never began did not: the run's stop, else its unapproved or expired state. */
function notStartedReason(run: RunRow): string | null {
  if (run.stopReason !== null) return run.stopReason
  if (run.approvedAt === null) return "approval_required"
  return run.deadlineAt !== null && run.deadlineAt.getTime() <= Date.now() ? "deadline" : null
}

function stage1Stage(base: BudgetStage, job: typeof stageJobs.$inferSelect | undefined, result: typeof stageResults.$inferSelect | undefined): BudgetStage {
  if (!job) return base
  if (job.state === "done") {
    if (!result) return base
    if (result.saveState !== "saved") return { ...base, state: "failed", reason: result.saveReason }
    const artifacts = [{ stageResultId: result.id, ...(result.manifestId ? { manifestId: result.manifestId } : {}), ...(result.overlapRecordId ? { overlapRecordId: result.overlapRecordId } : {}) }]
    return { ...base, state: "completed", artifacts }
  }
  if (job.state === "failed") return { ...base, state: "failed", reason: job.reason }
  if (job.state === "cancelled") return { ...base, state: "cancelled" }
  if (job.state === "stopped") return { ...base, state: "stopped", reason: job.reason }
  return base
}

function dockStage(base: BudgetStage, jobs: (typeof dockJobs.$inferSelect)[]): BudgetStage {
  if (jobs.some((j) => j.status === "running")) return base
  if (jobs.some((j) => j.status === "cancelled")) return { ...base, state: "cancelled" }
  if (jobs.some((j) => j.status === "done")) return { ...base, state: "completed" }
  return jobs.length > 0 ? { ...base, state: "failed" } : base
}

function stepStage(base: BudgetStage, row: typeof runSteps.$inferSelect | undefined): BudgetStage {
  if (!row) return base
  if (row.status === "done") return { ...base, state: "completed", artifacts: [{ runStepId: row.id }] }
  return { ...base, state: "failed", reason: row.error }
}

/** The run and everything its partial result needs, read in ONE statement (one snapshot); null when the run is not the owner's. */
async function readBudgetSnapshot(db: Db, ownerId: string, runId: string) {
  // ONE statement, so every table is read from one snapshot: a settle between two reads would otherwise fail the
  // counter assert on a run that is consistent. Columns that can be large and are not needed here are left out.
  const [snap] = await rowsOf<{ run: Json; ledger: Json[]; jobs: Json[]; results: Json[]; steps: Json[]; docks: Json[] }>(
    db,
    sql`SELECT to_jsonb(r) - 'summary' - 'prompt_versions' AS run,
        (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM spend_reservations x WHERE x.run_id = r.id) AS ledger,
        (SELECT coalesce(jsonb_agg(to_jsonb(x) - 'remote_error'), '[]'::jsonb) FROM stage_jobs x WHERE x.run_id = r.id) AS jobs,
        (SELECT coalesce(jsonb_agg(to_jsonb(x) - 'sources' - 'save_detail'), '[]'::jsonb) FROM stage_results x WHERE x.run_id = r.id) AS results,
        (SELECT coalesce(jsonb_agg(to_jsonb(x) - 'output' - 'warnings'), '[]'::jsonb) FROM run_steps x WHERE x.run_id = r.id) AS steps,
        (SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM dock_jobs x WHERE x.run_id = r.id) AS docks
      FROM runs r WHERE r.id = ${runId}::uuid AND r.owner_id = ${ownerId}`
  )
  if (!snap) return null
  return {
    run: revive<RunRow>(snap.run),
    ledger: snap.ledger.map((x) => revive<typeof spendReservations.$inferSelect>(x)),
    jobs: snap.jobs.map((x) => revive<typeof stageJobs.$inferSelect>(x)),
    results: snap.results.map((x) => revive<typeof stageResults.$inferSelect>(x)),
    steps: snap.steps.map((x) => revive<typeof runSteps.$inferSelect>(x)),
    docks: snap.docks.map((x) => revive<typeof dockJobs.$inferSelect>(x)),
  }
}

/**
 * Estimate, approval, ceilings, the stop, each stage of the estimate (completed, failed, cancelled, stopped, or not
 * started with its reason) and actual against estimated spend. Postgres only, no provider call. Re-sums the ledger and
 * asserts it equals the run row's counters (I3), the reservations' rules (I4), the approval (I5) and the dispatch
 * times (I1). Null when the run is not the owner's.
 */
export async function getRunBudget(db: Db, ownerId: string, runId: string): Promise<RunBudget | null> {
  const snap = await readBudgetSnapshot(db, ownerId, runId)
  if (!snap) return null
  const { run, ledger, jobs, results, steps, docks } = snap
  const rows = ledger.map((r) =>
    Object.assign(
      openReservation({
        run_id: r.runId,
        key: r.key,
        kind: r.kind,
        state: r.state,
        basis: r.basis,
        estimate_microusd: r.estimateMicrousd,
        estimate_tokens: r.estimateTokens,
        actual_microusd: r.actualMicrousd,
        actual_tokens: r.actualTokens,
        overrun: r.overrun,
      }),
      { dispatchedAt: r.dispatchedAt }
    )
  )
  assertLedger(run, rows)
  const estimate = run.estimate as RunEstimate | null
  const actualOf = (step: string) =>
    rows.filter((r) => r.state === "settled" && stageOfKey(r.key) === step).reduce((n, r) => n + (r.actualMicrousd ?? 0), 0)
  const idle = notStartedReason(run)
  const stages = (estimate?.stages ?? []).map((e): BudgetStage => {
    const base = emptyStage(e.step, e.microusd_expected, actualOf(e.step))
    const key = (x: { step: string; round: number }) => x.step === e.step && x.round === 1
    let stage: BudgetStage
    if (e.kind === "stage1") stage = stage1Stage(base, jobs.find(key), results.find(key))
    else if (e.kind === "dock") stage = dockStage(base, docks)
    else stage = stepStage(base, steps.find((x) => x.step === e.step))
    return stage.state === "not_started" ? { ...stage, reason: idle } : stage
  })
  const count = (state: Reservation["state"]) => rows.filter((r) => r.state === state).length
  return {
    runId,
    mode: run.mode,
    status: run.status,
    stop: run.stopReason ? { reason: run.stopReason, at: run.stoppedAt } : null,
    estimate,
    estimate_sha256: run.estimateSha256,
    approval: run.approvedAt && run.approvalBasis && run.approvedEstimateSha256 ? { basis: run.approvalBasis, at: run.approvedAt, estimate_sha256: run.approvedEstimateSha256 } : null,
    ceilings: ceilingsFor(run.mode),
    deadline_at: run.deadlineAt,
    stages,
    spend: {
      estimated_microusd: estimate?.expected_total_microusd ?? 0,
      actual_microusd: run.spentMicrousd,
      estimated_tokens: estimate?.expected_total_tokens ?? 0,
      actual_tokens: run.tokens,
      reserved_microusd: run.reservedMicrousd,
      overrun_microusd: run.overrunMicrousd,
    },
    reservations: { reserved: count("reserved"), dispatched: count("dispatched"), settled: count("settled"), released: count("released") },
  }
}
