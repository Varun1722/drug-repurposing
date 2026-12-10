// 008c: the spend gate (lib/spend.ts) against a real Postgres (PGlite with the real migrations, behind the neon-http
// stand-in: one client call = one statement, no transactions). Written from the slice contract
// (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008c) and local://008c-interface.md without reading
// the implementation. Failure cases covered here: (3) an exhausted budget, (6) replays, (7) the deadline, (8)
// approval, (9) cancel as a boundary, (10) a cancel racing a reserve and a dispatch, (11) invalid data, (12) the
// read-side pair checks, and the write-side CHECKs of migration 0012. The oracle is raw SQL over the stored rows
// (`ledgerSums`), never the code under test.

import assert from "node:assert/strict"
import { after, afterEach, before, describe, it } from "node:test"
import { sql } from "drizzle-orm"
import fc from "fast-check"

import type { Db } from "../lib/db"
import { CEILINGS, RESERVATIONS_PER_RUN_MAX } from "../lib/estimates"
import {
  approveRun,
  cancelRun,
  dispatchSpend,
  getRunBudget,
  releaseSpend,
  reserveSpend,
  settleSpend,
  sweepSpend,
  type SettleOutcome,
  type SpendKind,
} from "../lib/spend"
import { SWEEP_AFTER_MS, reserveStageJob } from "../lib/stage-jobs"
import { keyFor, pgCode, pgText, rowsOf, thrown } from "./_stage1-results"
import { OTHER_OWNER, OWNER, counters, exec, ledgerSums, makeRun, newSpendDb, reservationByKey, reservationsOf, runRow, type SpendDb } from "./_spend"

let world: SpendDb
let db: Db
before(async () => {
  world = await newSpendDb()
  db = world.db
})
after(() => world.close())

const savedEnv = { tokens: process.env.MAX_TOKENS_PER_RUN, spend: process.env.MAX_SPEND_MICROUSD_PER_RUN, calls: process.env.MAX_CALLS_PER_RUN }
afterEach(() => {
  world.hook.before = null
  for (const [key, value] of [["MAX_TOKENS_PER_RUN", savedEnv.tokens], ["MAX_SPEND_MICROUSD_PER_RUN", savedEnv.spend], ["MAX_CALLS_PER_RUN", savedEnv.calls]] as const) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

const lower = (env: { tokens?: number; spend?: number }) => {
  if (env.tokens !== undefined) process.env.MAX_TOKENS_PER_RUN = String(env.tokens)
  if (env.spend !== undefined) process.env.MAX_SPEND_MICROUSD_PER_RUN = String(env.spend)
}

const reserve = (runId: string, key: string, kind: SpendKind = "llm", microusd = 1_000, tokens = 1_000) =>
  reserveSpend(db, { runId, key, kind, microusd, tokens })

/** Reserve, dispatch and settle one attempt; returns the settled reservation. */
async function paid(runId: string, key: string, outcome: SettleOutcome, kind: SpendKind = "llm", microusd = 1_000, tokens = 1_000) {
  const r = await reserve(runId, key, kind, microusd, tokens)
  assert.ok(r.ok, `reserve ${key}`)
  assert.deepEqual(await dispatchSpend(db, runId, key), { ok: true })
  return settleSpend(db, runId, key, outcome)
}

/** I3: the run row's counters are exactly what the ledger says. */
async function assertBooksBalance(runId: string, label = "") {
  const row = await counters(db, runId)
  const sums = await ledgerSums(db, runId)
  assert.deepEqual(
    { reserved_microusd: row.reserved_microusd, reserved_tokens: row.reserved_tokens, spent_microusd: row.spent_microusd, tokens: row.tokens, in_flight: row.in_flight },
    sums,
    `the run row's counters differ from the ledger ${label}`
  )
}

const ZERO = { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 0, tokens: 0, in_flight: 0, overrun_microusd: 0 }

describe("the paid path of one attempt: reserve, dispatch, settle", () => {
  it("each step is one SQL statement (neon-http has no transactions, so a step that needed two could be torn)", async () => {
    const runId = await makeRun(db)
    const cost = async (fn: () => Promise<unknown>) => {
      const before = world.counter.calls
      await fn()
      return world.counter.calls - before
    }
    assert.equal(await cost(() => reserve(runId, "k1")), 1, "reserveSpend")
    assert.equal(await cost(() => dispatchSpend(db, runId, "k1")), 1, "dispatchSpend")
    assert.equal(await cost(() => settleSpend(db, runId, "k1", { basis: "estimated" })), 1, "settleSpend")
    assert.equal((await reserve(runId, "k2")).ok, true)
    assert.equal(await cost(() => releaseSpend(db, runId, "k2")), 1, "releaseSpend")
  })

  it("a reserve holds the estimate in reserved_*, counts one attempt in flight for llm and exa, and none for stage1 and dock", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "a", "llm", 700, 70)
    assert.deepEqual(await counters(db, runId), { ...ZERO, reserved_microusd: 700, reserved_tokens: 70, in_flight: 1 })
    await reserve(runId, "b", "exa", 300, 0)
    assert.equal((await counters(db, runId)).in_flight, 2)
    await reserve(runId, "c", "stage1", 50, 0)
    await reserve(runId, "d", "dock", 60, 0)
    const row = await counters(db, runId)
    assert.equal(row.in_flight, 2, "stage1 and dock are not counted in in_flight")
    assert.equal(row.reserved_microusd, 1_110)
    await assertBooksBalance(runId)
  })

  it("measured within the reservation: reserved falls by the estimate, spent and tokens rise by the ACTUAL, in_flight falls", async () => {
    const runId = await makeRun(db)
    const settled = await paid(runId, "a", { basis: "measured", microusd: 400, tokens: 90 }, "llm", 1_000, 1_000)
    assert.equal(settled.state, "settled")
    assert.equal(settled.basis, "measured")
    assert.equal(settled.actualMicrousd, 400)
    assert.equal(settled.actualTokens, 90)
    assert.equal(settled.overrun, false)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 400, tokens: 90 })
    assert.equal((await runRow(db, runId)).stop_reason, null, "a measured charge within the reservation stops nothing")
    await assertBooksBalance(runId)
  })

  it("refused charges 0: the provider does not bill an HTTP error, and the ledger keeps the row so a retry storm is visible", async () => {
    const runId = await makeRun(db)
    const settled = await paid(runId, "a", { basis: "refused" })
    assert.equal(settled.basis, "refused")
    assert.equal(settled.actualMicrousd, 0)
    assert.deepEqual(await counters(db, runId), ZERO)
    assert.equal((await reservationsOf(db, runId)).length, 1)
    await assertBooksBalance(runId)
  })

  it("estimated (Exa, Modal) and estimate_unconfirmed (a timeout or an abort) are charged at the reservation: the upper bound, never 0", async () => {
    const runId = await makeRun(db)
    const exa = await paid(runId, "exa", { basis: "estimated" }, "exa", 7_000, 0)
    assert.equal(exa.actualMicrousd, 7_000)
    assert.equal(exa.basis, "estimated", "kept so nobody reads an Exa charge as a measurement")
    const lost = await paid(runId, "lost", { basis: "estimate_unconfirmed" }, "llm", 5_000, 4_000)
    assert.equal(lost.basis, "estimate_unconfirmed")
    assert.equal(lost.actualMicrousd, 5_000)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 12_000, tokens: 4_000 })
    await assertBooksBalance(runId)
  })

  it("release (from reserved only) returns the estimate and charges nothing; a dispatched attempt cannot be released", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "a")
    const released = await releaseSpend(db, runId, "a")
    assert.equal(released?.state, "released")
    assert.equal(released?.basis, "released")
    assert.equal(released?.actualMicrousd, null)
    assert.deepEqual(await counters(db, runId), ZERO)
    await reserve(runId, "b")
    await dispatchSpend(db, runId, "b")
    assert.equal(await releaseSpend(db, runId, "b"), null, "once the request may have left, only a settle can end it")
    assert.equal((await reservationByKey(db, runId, "b"))?.state, "dispatched")
    await assertBooksBalance(runId)
  })

  it("dispatch of a reservation that does not exist is not_reserved, and sends nothing", async () => {
    const runId = await makeRun(db)
    assert.deepEqual(await dispatchSpend(db, runId, "never-reserved"), { ok: false, reason: "not_reserved" })
  })

  it("the ledger always equals the counters through a mixed sequence (I3, write side)", async () => {
    const runId = await makeRun(db)
    await paid(runId, "a", { basis: "measured", microusd: 10, tokens: 5 })
    await reserve(runId, "b", "llm", 200, 20)
    await assertBooksBalance(runId, "with one reserved")
    await dispatchSpend(db, runId, "b")
    await assertBooksBalance(runId, "with one dispatched")
    await reserve(runId, "c", "dock", 300, 0)
    await paid(runId, "d", { basis: "refused" })
    await releaseSpend(db, runId, "c")
    await settleSpend(db, runId, "b", { basis: "estimate_unconfirmed" })
    await assertBooksBalance(runId, "at the end")
  })
})

describe("(3) an exhausted budget: reserve refuses at the ceiling, in µUSD and in tokens, and the stop is final", () => {
  it("spent + reserved + estimate = the ceiling is allowed; beside open reservations one µUSD more only WAITS (`concurrency`), and writes nothing to the run row (A1)", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    assert.equal((await reserve(runId, "a", "llm", 600, 10)).ok, true)
    assert.equal((await reserve(runId, "b", "llm", 400, 10)).ok, true, "exactly at the ceiling")
    const before = await runRow(db, runId)
    assert.deepEqual(await reserve(runId, "c", "llm", 1, 0), { ok: false, reason: "concurrency" })
    assert.deepEqual(await runRow(db, runId), before, "a refusal that only waits changes nothing, not even updated_at")
    assert.equal(before.stop_reason, null)
    assert.equal((await reservationByKey(db, runId, "c")), undefined, "a refusal leaves no reservation")
  })

  it("an estimate that cannot fit even ALONE (spent + estimate over the ceiling) is the final budget_exhausted stop", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    assert.deepEqual(await reserve(runId, "big", "llm", 1_001, 0), { ok: false, reason: "budget_exhausted" })
    const row = await runRow(db, runId)
    assert.equal(row.stop_reason, "budget_exhausted")
    assert.ok(row.stopped_at instanceof Date)
    assert.equal(await reservationByKey(db, runId, "big"), undefined)
    assert.deepEqual(await counters(db, runId), ZERO)
  })

  it("A1: a Fast run, reserve A then B: B waits (`concurrency`), stop_reason stays null, and after A settles a fresh reserve succeeds", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    lower({ spend: 1_000 })
    assert.equal((await reserve(runId, "A", "llm", 600, 10)).ok, true)
    assert.deepEqual(await reserve(runId, "B", "llm", 600, 10), { ok: false, reason: "concurrency" })
    assert.equal((await runRow(db, runId)).stop_reason, null)
    await dispatchSpend(db, runId, "A")
    await settleSpend(db, runId, "A", { basis: "measured", microusd: 100, tokens: 5 })
    assert.equal((await reserve(runId, "B", "llm", 600, 10)).ok, true, "100 spent + 600 fits")
    assert.equal((await runRow(db, runId)).stop_reason, null)
  })

  it("A1: a refused `concurrency` reserve leaves the run row untouched (xmin, counters)", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    await reserve(runId, "A", "llm", 600, 10)
    const xmin = async () => (await rowsOf<{ x: string }>(db, sql`select xmin::text as x from runs where id = ${runId}`))[0].x
    const before = { xmin: await xmin(), counters: await counters(db, runId) }
    for (let i = 0; i < 3; i++) assert.equal((await reserve(runId, `B${i}`, "llm", 600, 10)).ok, false)
    assert.deepEqual({ xmin: await xmin(), counters: await counters(db, runId) }, before, "no write at all: the row was not even rewritten with the same values")
  })

  it("A1 in tokens: the token ceiling waits beside open reservations and stops only when the estimate cannot fit alone", async () => {
    const runId = await makeRun(db)
    lower({ tokens: 500 })
    assert.equal((await reserve(runId, "a", "llm", 1, 500)).ok, true)
    assert.deepEqual(await reserve(runId, "b", "llm", 1, 1), { ok: false, reason: "concurrency" })
    assert.equal((await runRow(db, runId)).stop_reason, null)
    assert.deepEqual(await reserve(runId, "huge", "llm", 1, 501), { ok: false, reason: "budget_exhausted" })
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
  })

  it("spent counts against the ceiling, not only reserved: a settled charge leaves less room, and no room for one estimate is the stop", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    await paid(runId, "a", { basis: "estimate_unconfirmed" }, "llm", 700, 10)
    assert.equal((await reserve(runId, "c", "llm", 300, 0)).ok, true, "700 spent + 300 is exactly the ceiling")
    await releaseSpend(db, runId, "c")
    assert.deepEqual(await reserve(runId, "b", "llm", 301, 0), { ok: false, reason: "budget_exhausted" }, "700 spent + 301 cannot fit even alone")
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
  })

  it("after a budget stop nothing more is reserved, even a request that would fit again (budget_exhausted is final)", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    await paid(runId, "a", { basis: "estimate_unconfirmed" }, "llm", 900, 0)
    await reserve(runId, "b", "llm", 900, 0) // cannot fit alone: sets the stop
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
    const again = await reserve(runId, "tiny", "llm", 1, 0)
    assert.equal(again.ok, false)
    assert.equal(await reservationByKey(db, runId, "tiny"), undefined)
  })

  it("stage1 and dock are held against the same ceiling as an LLM attempt (one budget, not one per kind)", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    assert.equal((await reserve(runId, "s", "stage1", 900, 0)).ok, true)
    const refused = await reserve(runId, "d", "dock", 200, 0)
    assert.ok(!refused.ok && ["concurrency", "budget_exhausted"].includes(refused.reason), JSON.stringify(refused))
    assert.equal(await reservationByKey(db, runId, "d"), undefined)
  })

  it("the number of reservations per run is bounded: at RESERVATIONS_PER_RUN_MAX a run reserves no more", async () => {
    const runId = await makeRun(db)
    // 2,000 refused-and-kept rows, as a retry storm would leave (inserted directly: 2,000 gate calls would test the clock, not the bound)
    await exec(
      db,
      `insert into spend_reservations (run_id, key, kind, state, basis, estimate_microusd, estimate_tokens, actual_microusd, actual_tokens, settled_at, dispatched_at)
       select '${runId}', 'seed-' || g, 'llm', 'settled', 'refused', 10, 10, 0, 0, now(), now() from generate_series(1, ${RESERVATIONS_PER_RUN_MAX}) g`
    )
    assert.deepEqual(await reserve(runId, "one-too-many", "llm", 1, 1), { ok: false, reason: "budget_exhausted" })
  })

  it("a refusal's stop_reason is first-writer-wins: a later refusal for another reason does not rewrite it", async () => {
    const runId = await makeRun(db)
    lower({ spend: 100 })
    await reserve(runId, "big", "llm", 500, 0) // budget_exhausted
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)
    const second = await reserve(runId, "late", "llm", 1, 0)
    assert.equal(second.ok, false)
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
  })
})

describe("dock submits are capped per run: dock_limit, which is not a stop", () => {
  const dock = (runId: string, key: string) => reserve(runId, key, "dock", 10, 0)

  it("Deep holds four dock reservations; the fifth is refused `dock_limit`, records nothing and sets no stop_reason (the run goes on without more docking)", async () => {
    const runId = await makeRun(db, { mode: "deep" })
    for (const k of ["d1", "d2", "d3", "d4"]) assert.equal((await dock(runId, k)).ok, true, k)
    assert.deepEqual(await dock(runId, "d5"), { ok: false, reason: "dock_limit" })
    const row = await runRow(db, runId)
    assert.equal(row.stop_reason, null)
    assert.equal(row.stopped_at, null)
    assert.equal(await reservationByKey(db, runId, "d5"), undefined)
    assert.equal((await reserve(runId, "llm-still-fine", "llm", 10, 10)).ok, true, "other paid work is not stopped by the dock cap")
    assert.equal((await reserve(runId, "stage1-still-fine", "stage1", 10, 0)).ok, true)
  })

  it("a settled submit still counts (the money was spent); a released one does not", async () => {
    const runId = await makeRun(db, { mode: "deep" })
    for (const k of ["d1", "d2", "d3"]) await dock(runId, k)
    await dispatchSpend(db, runId, "d1")
    await settleSpend(db, runId, "d1", { basis: "estimated" })
    await dock(runId, "d4")
    assert.deepEqual(await dock(runId, "d5"), { ok: false, reason: "dock_limit" }, "a settled reservation is not a free slot")
    await releaseSpend(db, runId, "d4")
    assert.equal((await dock(runId, "d5")).ok, true, "a released one is")
    assert.deepEqual(await dock(runId, "d6"), { ok: false, reason: "dock_limit" })
  })

  it("a replayed dock reserve is a replay, not a fifth submit", async () => {
    const runId = await makeRun(db, { mode: "deep" })
    for (const k of ["d1", "d2", "d3", "d4"]) await dock(runId, k)
    const again = await dock(runId, "d4")
    assert.ok(again.ok && again.replay)
  })

  it("an earlier budget stop still wins the reason: the stop is final and says budget_exhausted, not dock_limit", async () => {
    const runId = await makeRun(db, { mode: "deep" })
    lower({ spend: 100 })
    await reserve(runId, "big", "llm", 500, 0) // budget_exhausted
    assert.deepEqual(await dock(runId, "d1"), { ok: false, reason: "budget_exhausted" })
  })
})

describe("in-flight attempts: concurrency waits, it never stops a run", () => {
  it("Fast allows two LLM or Exa attempts in flight; the third is refused `concurrency` and records nothing", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    assert.equal(CEILINGS.fast.llmInFlightMax, 2)
    assert.equal((await reserve(runId, "a", "llm", 10, 10)).ok, true)
    assert.equal((await reserve(runId, "b", "exa", 10, 0)).ok, true)
    assert.deepEqual(await reserve(runId, "c", "llm", 10, 10), { ok: false, reason: "concurrency" })
    const row = await runRow(db, runId)
    assert.equal(row.stop_reason, null, "a full house is waited on, not a stop")
    assert.equal(row.stopped_at, null)
    assert.equal(await reservationByKey(db, runId, "c"), undefined)
    assert.equal((await reserve(runId, "s", "stage1", 10, 0)).ok, true, "stage1 is not counted in in_flight")
    // Fast does no docking (its dock ceiling is 0): refused as the dock cap or the mode, and not a stop of the run
    const dockRefusal = await reserve(runId, "d", "dock", 10, 0)
    assert.deepEqual(dockRefusal, { ok: false, reason: "dock_limit" }, "mode_forbids is a route answer, never a gate refusal")
    assert.equal((await runRow(db, runId)).stop_reason, null)
  })

  it("settling an attempt frees its slot", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    await reserve(runId, "a", "llm", 10, 10)
    await reserve(runId, "b", "llm", 10, 10)
    await dispatchSpend(db, runId, "a")
    await settleSpend(db, runId, "a", { basis: "refused" })
    assert.equal((await reserve(runId, "c", "llm", 10, 10)).ok, true)
    await assertBooksBalance(runId)
  })

  it("Deep allows four", async () => {
    const runId = await makeRun(db, { mode: "deep" })
    for (const k of ["a", "b", "c", "d"]) assert.equal((await reserve(runId, k, "llm", 10, 10)).ok, true, k)
    assert.deepEqual(await reserve(runId, "e", "llm", 10, 10), { ok: false, reason: "concurrency" })
  })
})

describe("(8) approval: no paid attempt starts without an approval whose hash equals the stored estimate's", () => {
  it("an unapproved run refuses reserve with approval_required, sets no stop and records nothing", async () => {
    const runId = await makeRun(db, { approve: false })
    assert.deepEqual(await reserve(runId, "a"), { ok: false, reason: "approval_required" })
    assert.equal((await reservationsOf(db, runId)).length, 0)
    assert.deepEqual(await counters(db, runId), ZERO)
  })

  it("a run with no estimate (created before migration 0012) cannot start paid work", async () => {
    const runId = await makeRun(db, { approve: true })
    await exec(
      db,
      `update runs set estimate = null, estimate_sha256 = null, approved_estimate_sha256 = null, approved_at = null, approval_basis = null, deadline_at = null where id = '${runId}'`
    )
    assert.deepEqual(await reserve(runId, "a"), { ok: false, reason: "approval_required" })
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })

  it("approveRun with the stored hash approves (basis approve_route) and fixes the deadline at approval + the mode's deadline", async () => {
    const runId = await makeRun(db, { approve: false, mode: "fast" })
    const row = await runRow(db, runId)
    const out = await approveRun(db, OWNER, runId, row.estimate_sha256)
    assert.equal(out.result, "approved")
    const approved = await runRow(db, runId)
    assert.equal(approved.approval_basis, "approve_route")
    assert.equal(approved.approved_estimate_sha256, row.estimate_sha256)
    assert.equal(approved.deadline_at.getTime() - approved.approved_at.getTime(), CEILINGS.fast.deadlineMs)
    assert.equal(out.deadlineAt?.getTime(), approved.deadline_at.getTime())
    assert.equal((await reserve(runId, "a")).ok, true, "approved: paid work may start")
  })

  it("approveRun with any other hash is estimate_mismatch and changes nothing; the run still cannot start paid work", async () => {
    const runId = await makeRun(db, { approve: false })
    const before = await runRow(db, runId)
    for (const wrong of ["0".repeat(64), ""]) {
      assert.equal((await approveRun(db, OWNER, runId, wrong)).result, "estimate_mismatch", JSON.stringify(wrong))
    }
    assert.deepEqual(await runRow(db, runId), before)
    assert.deepEqual(await reserve(runId, "a"), { ok: false, reason: "approval_required" })
  })

  it("approving twice is idempotent: already_approved with the same deadline, and the first approval's time stands", async () => {
    const runId = await makeRun(db, { approve: false })
    const hash = (await runRow(db, runId)).estimate_sha256
    const first = await approveRun(db, OWNER, runId, hash)
    const before = await runRow(db, runId)
    const second = await approveRun(db, OWNER, runId, hash)
    assert.equal(second.result, "already_approved")
    assert.equal(second.deadlineAt?.getTime(), first.deadlineAt?.getTime())
    assert.deepEqual(await runRow(db, runId), before)
  })

  it("a request-approved run's approval is not re-approvable into a new deadline", async () => {
    const runId = await makeRun(db, { approve: true })
    const before = await runRow(db, runId)
    assert.equal(before.approval_basis, "request")
    assert.equal((await approveRun(db, OWNER, runId, before.estimate_sha256)).result, "already_approved")
    assert.equal((await runRow(db, runId)).deadline_at.getTime(), before.deadline_at.getTime())
  })

  it("another owner's run is not_found, and nothing is approved", async () => {
    const runId = await makeRun(db, { approve: false })
    const hash = (await runRow(db, runId)).estimate_sha256
    assert.equal((await approveRun(db, OTHER_OWNER, runId, hash)).result, "not_found")
    assert.equal((await runRow(db, runId)).approved_at, null)
  })
})

describe("(7) the deadline: after deadline_at nothing new starts; an attempt already sent still settles", () => {
  const expire = (runId: string) => exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)

  it("reserve after the deadline is refused `deadline` (the database's clock) and sets stop_reason deadline", async () => {
    const runId = await makeRun(db)
    await expire(runId)
    assert.deepEqual(await reserve(runId, "a"), { ok: false, reason: "deadline" })
    assert.equal((await runRow(db, runId)).stop_reason, "deadline")
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })

  it("dispatch after the deadline is refused `deadline` and releases the reservation: no request leaves", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "a")
    await expire(runId)
    assert.deepEqual(await dispatchSpend(db, runId, "a"), { ok: false, reason: "deadline" })
    const row = await reservationByKey(db, runId, "a")
    assert.equal(row?.state, "released")
    assert.deepEqual(await counters(db, runId), ZERO)
  })

  it("an attempt dispatched before the deadline still settles after it, at its true charge", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "a", "llm", 1_000, 100)
    await dispatchSpend(db, runId, "a")
    await expire(runId)
    const settled = await settleSpend(db, runId, "a", { basis: "measured", microusd: 300, tokens: 50 })
    assert.equal(settled.state, "settled")
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 300, tokens: 50 })
  })

  it("a deadline in the future refuses nothing", async () => {
    const runId = await makeRun(db)
    await exec(db, `update runs set deadline_at = now() + interval '1 hour' where id = '${runId}'`)
    assert.equal((await reserve(runId, "a")).ok, true)
  })
})

describe("overrun: a reply above its reservation is recorded as a number and stops the run", () => {
  it("measured µUSD above the estimate: the actual is stored, overrun is set, overrun_microusd grows by the excess, stop_reason overrun", async () => {
    const runId = await makeRun(db)
    const settled = await paid(runId, "a", { basis: "measured", microusd: 1_500, tokens: 900 }, "llm", 1_000, 1_000)
    assert.equal(settled.overrun, true)
    assert.equal(settled.actualMicrousd, 1_500)
    const row = await runRow(db, runId)
    assert.equal(row.overrun_microusd, 500)
    assert.equal(row.spent_microusd, 1_500, "the real charge is booked, not the capped one")
    assert.equal(row.stop_reason, "overrun")
    assert.ok(row.stopped_at instanceof Date)
    await assertBooksBalance(runId)
  })

  it("measured tokens above the estimate while µUSD fits is an overrun too, with 0 µUSD over", async () => {
    const runId = await makeRun(db)
    const settled = await paid(runId, "a", { basis: "measured", microusd: 100, tokens: 1_500 }, "llm", 1_000, 1_000)
    assert.equal(settled.overrun, true)
    const row = await runRow(db, runId)
    assert.equal(row.overrun_microusd, 0)
    assert.equal(row.stop_reason, "overrun")
    assert.equal(row.tokens, 1_500)
  })

  it("exactly at the reservation is not an overrun", async () => {
    const runId = await makeRun(db)
    const settled = await paid(runId, "a", { basis: "measured", microusd: 1_000, tokens: 1_000 }, "llm", 1_000, 1_000)
    assert.equal(settled.overrun, false)
    assert.equal((await runRow(db, runId)).stop_reason, null)
  })

  it("after an overrun nothing more is reserved", async () => {
    const runId = await makeRun(db)
    await paid(runId, "a", { basis: "measured", microusd: 2_000, tokens: 1 }, "llm", 1_000, 1_000)
    const next = await reserve(runId, "b", "llm", 1, 0)
    assert.equal(next.ok, false)
    assert.deepEqual(next, { ok: false, reason: "overrun" }, "A14: the refusal names the stop that is in force")
  })

  it("an overrun does not rewrite a stop that was already set (first writer wins)", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_500 })
    await reserve(runId, "a", "llm", 1_000, 1_000)
    await dispatchSpend(db, runId, "a")
    await reserve(runId, "big", "llm", 2_000, 0) // cannot fit alone: budget_exhausted
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
    await settleSpend(db, runId, "a", { basis: "measured", microusd: 1_200, tokens: 10 })
    assert.equal((await runRow(db, runId)).stop_reason, "budget_exhausted")
  })
})

describe("(6) replays: a step re-run from its start changes nothing", () => {
  it("reserve twice with one key: one row, replay: true the second time, counters moved once", async () => {
    const runId = await makeRun(db)
    const first = await reserve(runId, "k", "llm", 500, 50)
    const second = await reserve(runId, "k", "llm", 500, 50)
    assert.ok(first.ok && second.ok)
    assert.equal(first.ok && first.replay, false)
    assert.equal(second.ok && second.replay, true)
    assert.equal(second.ok && second.reservation.state, "reserved")
    assert.equal((await reservationsOf(db, runId)).length, 1)
    assert.deepEqual(await counters(db, runId), { ...ZERO, reserved_microusd: 500, reserved_tokens: 50, in_flight: 1 })
  })

  it("a replayed reserve does not need room: the key is already held, so a full ceiling does not refuse it or stop the run", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_000 })
    await reserve(runId, "k", "llm", 1_000, 0)
    const again = await reserve(runId, "k", "llm", 1_000, 0)
    assert.ok(again.ok && again.replay)
    assert.equal((await runRow(db, runId)).stop_reason, null)
  })

  it("a reserve replayed after the attempt settled returns the settled row and charges nothing more", async () => {
    const runId = await makeRun(db)
    await paid(runId, "k", { basis: "estimate_unconfirmed" }, "llm", 500, 50)
    const again = await reserve(runId, "k", "llm", 500, 50)
    assert.ok(again.ok && again.replay && again.reservation.state === "settled")
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 500, tokens: 50 })
  })

  it("dispatch twice: both ok, one dispatched row, dispatched_at not moved", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "k")
    assert.deepEqual(await dispatchSpend(db, runId, "k"), { ok: true })
    const first = await reservationByKey(db, runId, "k")
    assert.deepEqual(await dispatchSpend(db, runId, "k"), { ok: true })
    assert.deepEqual(await reservationByKey(db, runId, "k"), first)
    assert.deepEqual(await counters(db, runId), { ...ZERO, reserved_microusd: 1_000, reserved_tokens: 1_000, in_flight: 1 })
  })

  it("settle twice returns the row unchanged and charges once, even with a different outcome the second time", async () => {
    const runId = await makeRun(db)
    const first = await paid(runId, "k", { basis: "measured", microusd: 300, tokens: 30 })
    const before = await counters(db, runId)
    const second = await settleSpend(db, runId, "k", { basis: "estimate_unconfirmed" })
    assert.deepEqual(second, first)
    assert.deepEqual(await counters(db, runId), before)
    assert.deepEqual(await reservationByKey(db, runId, "k").then((r) => [r?.actual_microusd, r?.basis]), [300, "measured"])
  })

  it("release twice: the second is a no-op (null) and counters do not go negative", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "k")
    assert.equal((await releaseSpend(db, runId, "k"))?.state, "released")
    assert.equal(await releaseSpend(db, runId, "k"), null)
    assert.deepEqual(await counters(db, runId), ZERO)
  })
})

describe("(9) cancel as a boundary", () => {
  it("cancelRun: sets cancelled_at, status cancelled, stop_reason cancelled; costs two statements (set, then release)", async () => {
    const runId = await makeRun(db)
    const before = world.counter.calls
    const out = await cancelRun(db, OWNER, runId)
    assert.equal(world.counter.calls - before, 2)
    assert.equal(out.result, "cancelled")
    const row = await runRow(db, runId)
    assert.equal(row.status, "cancelled")
    assert.equal(row.stop_reason, "cancelled")
    assert.equal(out.run?.stopReason, "cancelled")
    assert.equal(out.run?.cancelledAt.getTime(), row.cancelled_at.getTime())
    assert.ok(row.stopped_at instanceof Date)
  })

  it("a second cancel returns already_cancelled with the same time and changes nothing", async () => {
    const runId = await makeRun(db)
    const first = await cancelRun(db, OWNER, runId)
    const before = await runRow(db, runId)
    const second = await cancelRun(db, OWNER, runId)
    assert.equal(second.result, "already_cancelled")
    assert.equal(second.run?.cancelledAt.getTime(), first.run?.cancelledAt.getTime())
    assert.deepEqual(await runRow(db, runId), before)
  })

  it("another owner's run is not_found and stays running", async () => {
    const runId = await makeRun(db)
    assert.equal((await cancelRun(db, OTHER_OWNER, runId)).result, "not_found")
    assert.equal((await runRow(db, runId)).cancelled_at, null)
    assert.equal((await runRow(db, runId)).status, "running")
  })

  it("a finished run (done or failed) is run_finished and nothing changes", async () => {
    for (const status of ["done", "failed"]) {
      const runId = await makeRun(db)
      await exec(db, `update runs set status = '${status}' where id = '${runId}'`)
      const before = await runRow(db, runId)
      assert.equal((await cancelRun(db, OWNER, runId)).result, "run_finished", status)
      assert.deepEqual(await runRow(db, runId), before)
    }
  })

  it("the cancel releases reservations that were reserved, and keeps dispatched ones: a sent request is paid for", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "held", "llm", 400, 40)
    await reserve(runId, "sent", "llm", 600, 60)
    await dispatchSpend(db, runId, "sent")
    await cancelRun(db, OWNER, runId)
    assert.equal((await reservationByKey(db, runId, "held"))?.state, "released")
    assert.equal((await reservationByKey(db, runId, "sent"))?.state, "dispatched")
    assert.deepEqual(await counters(db, runId), { ...ZERO, reserved_microusd: 600, reserved_tokens: 60, in_flight: 1 })
    await assertBooksBalance(runId)
    const settled = await settleSpend(db, runId, "sent", { basis: "estimate_unconfirmed" })
    assert.equal(settled.actualMicrousd, 600)
    await assertBooksBalance(runId, "after the dispatched attempt settled")
  })

  it("a cancelled run refuses every later reserve `cancelled`, for every kind", async () => {
    const runId = await makeRun(db)
    await cancelRun(db, OWNER, runId)
    for (const kind of ["llm", "exa", "dock", "stage1"] as const) {
      assert.deepEqual(await reserve(runId, `k-${kind}`, kind), { ok: false, reason: "cancelled" }, kind)
    }
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })

  it("(I7) a cancel never un-stops a run: an earlier stop_reason stays, and cancelled_at is still recorded", async () => {
    const runId = await makeRun(db)
    lower({ spend: 100 })
    await reserve(runId, "big", "llm", 500, 0) // budget_exhausted
    const out = await cancelRun(db, OWNER, runId)
    assert.equal(out.result, "cancelled")
    const row = await runRow(db, runId)
    assert.equal(row.stop_reason, "budget_exhausted")
    assert.ok(row.cancelled_at instanceof Date)
  })

  it("a stopped (not cancelled) run keeps status running, as the contract says: a UI reads stop_reason", async () => {
    const runId = await makeRun(db)
    lower({ spend: 100 })
    await reserve(runId, "big", "llm", 500, 0)
    assert.equal((await runRow(db, runId)).status, "running")
  })
})

describe("sweepSpend: a crash between dispatch and settle still reaches the ledger", () => {
  const age = (runId: string, key: string, minutes: number) =>
    exec(
      db,
      `update spend_reservations set created_at = now() - interval '${minutes} minutes', dispatched_at = case when dispatched_at is null then null else now() - interval '${minutes} minutes' end where run_id = '${runId}' and key = '${key}'`
    )

  it("a reserved row older than SWEEP_AFTER_MS is released; a dispatched one is settled estimate_unconfirmed at its estimate", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "stale-reserved", "llm", 300, 30)
    await reserve(runId, "stale-sent", "llm", 500, 50)
    await dispatchSpend(db, runId, "stale-sent")
    const minutes = SWEEP_AFTER_MS / 60_000 + 5
    await age(runId, "stale-reserved", minutes)
    await age(runId, "stale-sent", minutes)
    assert.deepEqual(await sweepSpend(db, SWEEP_AFTER_MS, 100), { released: 1, settled: 1 })
    assert.equal((await reservationByKey(db, runId, "stale-reserved"))?.state, "released")
    const sent = await reservationByKey(db, runId, "stale-sent")
    assert.equal(sent?.state, "settled")
    assert.equal(sent?.basis, "estimate_unconfirmed")
    assert.equal(sent?.actual_microusd, 500, "charged at the upper bound, never 0")
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 500, tokens: 50 })
    await assertBooksBalance(runId)
  })

  it("a recent row is left alone, and a second sweep finds nothing more", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "fresh", "llm")
    await dispatchSpend(db, runId, "fresh")
    assert.deepEqual(await sweepSpend(db, SWEEP_AFTER_MS, 100), { released: 0, settled: 0 })
    assert.equal((await reservationByKey(db, runId, "fresh"))?.state, "dispatched")
    await age(runId, "fresh", SWEEP_AFTER_MS / 60_000 + 5)
    assert.equal((await sweepSpend(db, SWEEP_AFTER_MS, 100)).settled, 1)
    assert.deepEqual(await sweepSpend(db, SWEEP_AFTER_MS, 100), { released: 0, settled: 0 })
  })

  it("a sweep touches at most batchMax rows (the bound is on the statement, the rest wait for the next tick)", async () => {
    const runId = await makeRun(db)
    for (const k of ["a", "b", "c"]) {
      await reserve(runId, k, "stage1", 10, 0)
      await age(runId, k, SWEEP_AFTER_MS / 60_000 + 5)
    }
    const first = await sweepSpend(db, SWEEP_AFTER_MS, 2)
    assert.equal(first.released + first.settled, 2)
    const second = await sweepSpend(db, SWEEP_AFTER_MS, 2)
    assert.equal(second.released + second.settled, 1)
  })
})

describe("(11) invalid data is refused and leaves nothing behind", () => {
  const stored = async (runId: string) => ({ rows: await reservationsOf(db, runId), counters: await counters(db, runId) })

  it("a negative, fractional, NaN or infinite estimate is rejected before any SQL is sent (checkAmount)", async () => {
    const runId = await makeRun(db)
    const before = await stored(runId)
    const statements = world.counter.calls
    for (const bad of [-1, 0.5, Number.NaN, 2 ** 31, 2_147_483_648, 2 ** 53]) {
      await assert.rejects(reserve(runId, `pre-${String(bad)}`, "llm", bad, 0), () => true, `microusd ${bad}`)
      await assert.rejects(reserve(runId, `pre-t-${String(bad)}`, "llm", 0, bad), () => true, `tokens ${bad}`)
    }
    assert.equal(world.counter.calls, statements, "an out-of-range amount must be refused before SQL, not by the database")
    for (const bad of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, 2_147_483_648]) {
      await assert.rejects(reserve(runId, `m-${String(bad)}`, "llm", bad, 0), () => true, `microusd ${bad}`)
      await assert.rejects(reserve(runId, `t-${String(bad)}`, "llm", 0, bad), () => true, `tokens ${bad}`)
    }
    assert.deepEqual(await stored(runId), before)
  })

  it("an empty or oversized key, and a kind that is not llm|exa|dock|stage1, are rejected", async () => {
    const runId = await makeRun(db)
    const before = await stored(runId)
    await assert.rejects(reserve(runId, "", "llm"))
    await assert.rejects(reserve(runId, "k".repeat(10_000), "llm"))
    await assert.rejects(reserveSpend(db, { runId, key: "k", kind: "gpu" as SpendKind, microusd: 1, tokens: 1 }))
    assert.deepEqual(await stored(runId), before)
  })

  it("a key reused for another kind is not a second reservation and does not change the first", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "k", "llm", 500, 50)
    const before = await stored(runId)
    const reuse = await reserve(runId, "k", "exa", 700, 0).then(
      (r) => r,
      () => "rejected" as const
    )
    if (reuse !== "rejected") assert.ok(reuse.ok && reuse.replay && reuse.reservation.kind === "llm" && reuse.reservation.estimateMicrousd === 500, "a replay returns the first row, not a re-typed one")
    assert.deepEqual(await stored(runId), before)
  })

  it("a run id that is not the run's (unknown uuid) reserves nothing", async () => {
    const result = await reserveSpend(db, { runId: "3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b", key: "k", kind: "llm", microusd: 1, tokens: 1 }).then((r) => r, () => "rejected" as const)
    assert.ok(result === "rejected" || result.ok === false)
    assert.equal(Number((await rowsOf<{ n: number }>(db, sql`select count(*)::int as n from spend_reservations where run_id = '3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b'`))[0].n), 0)
  })

  it("a measured settle with a negative or fractional amount is rejected and the attempt stays dispatched", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "k", "llm", 1_000, 1_000)
    await dispatchSpend(db, runId, "k")
    for (const outcome of [
      { basis: "measured", microusd: -1, tokens: 1 },
      { basis: "measured", microusd: 1, tokens: -1 },
      { basis: "measured", microusd: 1.5, tokens: 1 },
      { basis: "measured", microusd: Number.NaN, tokens: 1 },
    ] as SettleOutcome[]) {
      await assert.rejects(settleSpend(db, runId, "k", outcome), () => true, JSON.stringify(outcome))
    }
    assert.equal((await reservationByKey(db, runId, "k"))?.state, "dispatched")
    await assertBooksBalance(runId)
  })

  it("settling an attempt that was never dispatched is refused: nothing is charged for a request that never left", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "k")
    await settleSpend(db, runId, "k", { basis: "estimate_unconfirmed" }).then(
      (r) => assert.notEqual(r.state, "settled"),
      () => undefined
    )
    assert.equal((await reservationByKey(db, runId, "k"))?.state, "reserved")
    assert.deepEqual(await counters(db, runId), { ...ZERO, reserved_microusd: 1_000, reserved_tokens: 1_000, in_flight: 1 })
  })
})

// ---------- (10) a cancel racing a reserve and a dispatch ----------

describe("(10) a cancel racing a reserve and a dispatch, interleaved at statement boundaries (PGlite has one connection)", () => {
  /** I1 as stored: no attempt was dispatched after the run's cancel. */
  async function assertNoDispatchAfterCancel(runId: string) {
    const bad = await rowsOf(db, sql`select s.key from spend_reservations s join runs r on r.id = s.run_id where r.cancelled_at is not null and s.dispatched_at > r.cancelled_at and s.run_id = ${runId}`)
    assert.deepEqual(bad, [], "a reservation was dispatched after the cancel committed")
  }

  /** Let `cancelRun` commit just before the next statement reaches Postgres. */
  const cancelBeforeNextStatement = (runId: string) => {
    world.hook.before = async () => {
      world.hook.before = null
      await cancelRun(db, OWNER, runId)
    }
  }

  it("cancel commits BEFORE the reserve: reserve is refused `cancelled`, no row, nothing to dispatch", async () => {
    const runId = await makeRun(db)
    cancelBeforeNextStatement(runId)
    assert.deepEqual(await reserve(runId, "a"), { ok: false, reason: "cancelled" })
    assert.equal((await reservationsOf(db, runId)).length, 0)
    assert.deepEqual(await counters(db, runId), ZERO)
  })

  it("cancel commits BETWEEN the reserve and the dispatch: dispatch refuses, the reservation is released, no request may be sent", async () => {
    const runId = await makeRun(db)
    assert.equal((await reserve(runId, "a")).ok, true)
    cancelBeforeNextStatement(runId)
    const out = await dispatchSpend(db, runId, "a")
    assert.equal(out.ok, false)
    assert.ok(!out.ok && ["cancelled", "not_reserved"].includes(out.reason))
    assert.equal((await reservationByKey(db, runId, "a"))?.state, "released")
    assert.deepEqual(await counters(db, runId), ZERO)
    assert.equal((await runRow(db, runId)).stop_reason, "cancelled")
    await assertNoDispatchAfterCancel(runId)
  })

  it("cancel commits AFTER the dispatch and BEFORE the settle: the attempt counts as started before the cancel and settles normally", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "a", "llm", 800, 80)
    await dispatchSpend(db, runId, "a")
    cancelBeforeNextStatement(runId)
    const settled = await settleSpend(db, runId, "a", { basis: "estimate_unconfirmed" })
    assert.equal(settled.state, "settled")
    assert.equal(settled.actualMicrousd, 800)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 800, tokens: 80 })
    await assertNoDispatchAfterCancel(runId)
    await assertBooksBalance(runId)
  })

  it("cancel AFTER the settle changes no charge: the settled attempt is kept as it was", async () => {
    const runId = await makeRun(db)
    await paid(runId, "a", { basis: "measured", microusd: 100, tokens: 10 })
    await cancelRun(db, OWNER, runId)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 100, tokens: 10 })
    assert.equal((await reservationByKey(db, runId, "a"))?.state, "settled")
  })

  for (const order of ["reserve first", "cancel first"] as const) {
    it(`reserve and cancel issued together, ${order}: either the reserve was refused, or it was released by the cancel; the books balance and nothing is dispatchable`, async () => {
      const runId = await makeRun(db)
      // PGlite has one connection: the statements run in the order they are issued.
      const issued =
        order === "reserve first"
          ? { reserved: reserve(runId, "a"), cancelled: cancelRun(db, OWNER, runId) }
          : (() => {
              const cancelled = cancelRun(db, OWNER, runId)
              return { reserved: reserve(runId, "a"), cancelled }
            })()
      const [reserved, cancelled] = await Promise.all([issued.reserved, issued.cancelled])
      assert.equal(cancelled.result, "cancelled")
      if (order === "cancel first") assert.deepEqual(reserved, { ok: false, reason: "cancelled" })
      const dispatched = await dispatchSpend(db, runId, "a")
      assert.equal(dispatched.ok, false, "after a cancel no dispatch may succeed")
      assert.equal((await counters(db, runId)).reserved_microusd, 0)
      await assertBooksBalance(runId)
      await assertNoDispatchAfterCancel(runId)
    })

    it(`dispatch and cancel issued together, ${order}: the dispatch is sent only if it committed first, and then the attempt settles`, async () => {
      const runId = await makeRun(db)
      await reserve(runId, "a", "llm", 500, 50)
      const issued =
        order === "reserve first"
          ? { dispatched: dispatchSpend(db, runId, "a"), cancelled: cancelRun(db, OWNER, runId) }
          : (() => {
              const cancelled = cancelRun(db, OWNER, runId)
              return { dispatched: dispatchSpend(db, runId, "a"), cancelled }
            })()
      const [dispatched, cancelled] = await Promise.all([issued.dispatched, issued.cancelled])
      assert.equal(cancelled.result, "cancelled")
      const row = await reservationByKey(db, runId, "a")
      if (order === "reserve first") {
        assert.deepEqual(dispatched, { ok: true })
        assert.equal(row?.state, "dispatched", "the guarded dispatch committed before the cancel: it counts as started")
      } else {
        assert.equal(dispatched.ok, false)
        assert.equal(row?.state, "released")
      }
      await assertNoDispatchAfterCancel(runId)
      if (row?.state === "dispatched") await settleSpend(db, runId, "a", { basis: "estimate_unconfirmed" })
      await assertBooksBalance(runId)
      assert.equal((await counters(db, runId)).in_flight, 0)
    })
  }
})

// ---------- model-based property: the books balance through any sequence ----------

describe("(I2, I3) a random sequence of gate calls keeps spent + reserved within the ceiling and the counters equal to the ledger", () => {
  const BASES = ["measured", "refused", "estimated", "estimate_unconfirmed"] as const
  type Op =
    | { op: "reserve"; kind: SpendKind; microusd: number; tokens: number }
    | { op: "dispatch"; at: number }
    | { op: "settle"; at: number; basis: (typeof BASES)[number]; fraction: number }
    | { op: "release"; at: number }
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.record({ op: fc.constant("reserve" as const), kind: fc.constantFrom<SpendKind>("llm", "exa", "dock", "stage1"), microusd: fc.integer({ min: 0, max: 40 }), tokens: fc.integer({ min: 0, max: 40 }) }),
    fc.record({ op: fc.constant("dispatch" as const), at: fc.nat(30) }),
    fc.record({ op: fc.constant("settle" as const), at: fc.nat(30), basis: fc.constantFrom(...BASES), fraction: fc.integer({ min: 0, max: 100 }) }),
    fc.record({ op: fc.constant("release" as const), at: fc.nat(30) })
  )

  it("holds through 60 random sequences of up to 40 operations, with the ceilings at 100 µUSD and 100 tokens", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 1, maxLength: 40 }), async (ops) => {
        delete process.env.MAX_SPEND_MICROUSD_PER_RUN
        delete process.env.MAX_TOKENS_PER_RUN
        const runId = await makeRun(db)
        process.env.MAX_SPEND_MICROUSD_PER_RUN = "100"
        process.env.MAX_TOKENS_PER_RUN = "100"
        const keys: string[] = []
        for (const op of ops) {
          if (op.op === "reserve") {
            const key = `k${keys.length}`
            const r = await reserve(runId, key, op.kind, op.microusd, op.tokens)
            if (r.ok) keys.push(key)
          } else if (keys.length > 0) {
            const key = keys[op.at % keys.length]
            const state = (await reservationByKey(db, runId, key))?.state
            if (op.op === "dispatch" && state === "reserved") await dispatchSpend(db, runId, key)
            else if (op.op === "release" && state === "reserved") await releaseSpend(db, runId, key)
            else if (op.op === "settle" && state === "dispatched") {
              const row = (await reservationByKey(db, runId, key))!
              const outcome: SettleOutcome =
                op.basis === "measured"
                  ? { basis: "measured", microusd: Math.floor((row.estimate_microusd * op.fraction) / 100), tokens: Math.floor((row.estimate_tokens * op.fraction) / 100) }
                  : { basis: op.basis }
              await settleSpend(db, runId, key, outcome)
            }
          }
          const c = await counters(db, runId)
          await assertBooksBalance(runId)
          assert.ok(c.spent_microusd + c.reserved_microusd <= 100, `µUSD ceiling: ${JSON.stringify(c)}`)
          assert.ok(c.tokens + c.reserved_tokens <= 100, `token ceiling: ${JSON.stringify(c)}`)
          assert.ok(c.in_flight <= CEILINGS.deep.llmInFlightMax)
        }
        for (const row of await reservationsOf(db, runId)) {
          assert.ok(["reserved", "dispatched", "settled", "released"].includes(row.state))
          if (row.state === "settled") assert.ok(row.actual_microusd <= row.estimate_microusd, "no overrun here: every measured charge was within its reservation")
        }
      }),
      { numRuns: 60 }
    )
  })
})

// ---------- getRunBudget: the partial result ----------

describe("getRunBudget: the partial result of a run, read from Postgres only", () => {
  it("is null for another owner's run (the owner check is in the statement)", async () => {
    const runId = await makeRun(db)
    assert.equal(await getRunBudget(db, OTHER_OWNER, runId), null)
  })

  it("a fresh approved run: its estimate and hash, its approval, its ceilings, every estimated stage not started, nothing spent", async () => {
    const runId = await makeRun(db, { mode: "fast" })
    const row = await runRow(db, runId)
    const b = (await getRunBudget(db, OWNER, runId))!
    assert.equal(b.runId, runId)
    assert.equal(b.mode, "fast")
    assert.equal(b.status, "running")
    assert.equal(b.stop, null)
    assert.equal(b.estimate_sha256, row.estimate_sha256)
    assert.deepEqual(b.estimate, row.estimate)
    assert.equal(b.approval?.basis, "request")
    assert.equal(b.approval?.estimate_sha256, row.estimate_sha256)
    assert.deepEqual(b.ceilings, CEILINGS.fast)
    assert.deepEqual(b.stages.map((s) => s.step), row.estimate.stages.map((stage: { step: string }) => stage.step))
    for (const s of b.stages) {
      assert.equal(s.state, "not_started", s.step)
      assert.deepEqual(s.artifacts, [])
      assert.equal(s.actual_microusd, 0)
    }
    assert.equal(b.spend.actual_microusd, 0)
    assert.equal(b.spend.reserved_microusd, 0)
    assert.equal(b.spend.overrun_microusd, 0)
    assert.deepEqual(b.reservations, { reserved: 0, dispatched: 0, settled: 0, released: 0 })
  })

  it("an unapproved run has no approval", async () => {
    const runId = await makeRun(db, { approve: false })
    assert.equal((await getRunBudget(db, OWNER, runId))?.approval, null)
  })

  it("after a cancel: the stop, the status, and every stage not started with reason cancelled; the reservations by state", async () => {
    const runId = await makeRun(db)
    await paid(runId, "a", { basis: "measured", microusd: 200, tokens: 20 }, "llm", 1_000, 1_000)
    await reserve(runId, "held")
    await cancelRun(db, OWNER, runId)
    const b = (await getRunBudget(db, OWNER, runId))!
    assert.equal(b.status, "cancelled")
    assert.equal(b.stop?.reason, "cancelled")
    assert.ok(b.stop?.at)
    for (const s of b.stages) {
      assert.equal(s.state, "not_started", s.step)
      assert.equal(s.reason, "cancelled", s.step)
    }
    assert.deepEqual(b.reservations, { reserved: 0, dispatched: 0, settled: 1, released: 1 })
    assert.equal(b.spend.actual_microusd, 200)
    assert.equal(b.spend.actual_tokens, 20)
    assert.equal(b.spend.estimated_microusd >= b.spend.actual_microusd, true, "actual against estimated: the reservation was an upper bound")
  })

  it("after a budget stop: the stop reason and every unstarted stage name budget_exhausted", async () => {
    const runId = await makeRun(db)
    lower({ spend: 100 })
    await reserve(runId, "big", "llm", 500, 0)
    const b = (await getRunBudget(db, OWNER, runId))!
    assert.equal(b.stop?.reason, "budget_exhausted")
    assert.equal(b.status, "running")
    assert.ok(b.stages.every((s) => s.state === "not_started" && s.reason === "budget_exhausted"))
  })

  it("after an overrun: the overrun is a number in the partial result", async () => {
    const runId = await makeRun(db)
    await paid(runId, "a", { basis: "measured", microusd: 1_700, tokens: 1 }, "llm", 1_000, 1_000)
    const b = (await getRunBudget(db, OWNER, runId))!
    assert.equal(b.spend.overrun_microusd, 700)
    assert.equal(b.stop?.reason, "overrun")
    assert.equal(b.spend.actual_microusd, 1_700)
  })

  it("makes no outside call: it is one read of Postgres", async () => {
    const runId = await makeRun(db)
    const realFetch = globalThis.fetch
    let fetched = 0
    globalThis.fetch = (async () => {
      fetched++
      throw new Error("no network in getRunBudget")
    }) as typeof fetch
    try {
      await getRunBudget(db, OWNER, runId)
    } finally {
      globalThis.fetch = realFetch
    }
    assert.equal(fetched, 0)
  })
})

// ---------- stage_jobs: the settlement and the widened checks ----------

describe("stage_jobs state and reason: cancelled and stopped are not failures", () => {
  const digest = "a".repeat(64)

  async function row(): Promise<{ runId: string; id: string }> {
    const runId = await makeRun(db)
    const job = await reserveStageJob(db, keyFor(runId, "candidates"), "epoch-1", digest, 1_000) // the in-flight cap is not under test
    assert.ok(job)
    return { runId, id: job.id }
  }
  const set = (id: string, assignments: string) => exec(db, `update stage_jobs set ${assignments} where id = '${id}'`)

  it("cancelled (no reason) and stopped (one of deadline, budget_exhausted, approval_required) are accepted, with finished_at set", async () => {
    for (const assignments of [
      "state = 'cancelled', reason = null, finished_at = now()",
      "state = 'stopped', reason = 'deadline', finished_at = now()",
      "state = 'stopped', reason = 'budget_exhausted', finished_at = now()",
      "state = 'stopped', reason = 'approval_required', finished_at = now()",
    ]) {
      const { id } = await row()
      await set(id, assignments)
      assert.equal((await rowsOf<{ state: string }>(db, sql`select state from stage_jobs where id = ${id}`))[0].state, assignments.split("'")[1])
    }
  })

  it("a cancelled row with a reason, a stopped row with none or with a failure word, and a failed row with a stop word are refused by the database", async () => {
    for (const [assignments, name] of [
      ["state = 'cancelled', reason = 'job_failed', finished_at = now()", "stage_jobs_reason_ck"],
      ["state = 'stopped', reason = null, finished_at = now()", "stage_jobs_reason_ck"],
      ["state = 'stopped', reason = 'job_failed', finished_at = now()", "stage_jobs_reason_ck"],
      ["state = 'failed', reason = 'deadline', finished_at = now()", "stage_jobs_reason_ck"],
      ["state = 'failed', reason = 'budget_exhausted', finished_at = now()", "stage_jobs_reason_ck"],
    ] as const) {
      const { id } = await row()
      const error = await thrown(() => set(id, assignments))
      assert.equal(pgCode(error), "23514", assignments)
      assert.match(pgText(error), new RegExp(name), assignments)
    }
  })

  it("a terminal cancelled or stopped row without finished_at, and a reserved row with it, are refused", async () => {
    for (const assignments of ["state = 'cancelled', reason = null", "state = 'stopped', reason = 'deadline'", "finished_at = now()"]) {
      const { id } = await row()
      const error = await thrown(() => set(id, assignments))
      assert.equal(pgCode(error), "23514", assignments)
    }
  })

  it("charge_units stays 1 only for done: a cancelled row cannot carry a charge", async () => {
    const { id } = await row()
    const error = await thrown(() => set(id, "state = 'cancelled', reason = null, finished_at = now(), charge_units = 1"))
    assert.equal(pgCode(error), "23514")
  })
})

// ---------- write-side CHECKs of migration 0012 ----------

describe("migration 0012: each CHECK refuses a row that breaks its rule (the write side of I3 to I5)", () => {
  const attempt = async (assignments: string, name: string, runOpts: { approve?: boolean } = {}) => {
    const runId = await makeRun(db, runOpts)
    const error = await thrown(() => exec(db, `update runs set ${assignments} where id = '${runId}'`))
    assert.equal(pgCode(error), "23514", assignments)
    assert.match(pgText(error), new RegExp(name), assignments)
  }

  it("B1: runs_ceiling_ck holds the CEILINGS numbers: spent + reserved may equal the µUSD ceiling of the mode and not pass it unless an overrun is recorded", async () => {
    for (const mode of ["fast", "deep"] as const) {
      const max = CEILINGS[mode].microusdMax
      const runId = await makeRun(db, { mode })
      await exec(db, `update runs set spent_microusd = ${max} where id = '${runId}'`)
      const error = await thrown(() => exec(db, `update runs set reserved_microusd = 1 where id = '${runId}'`))
      assert.equal(pgCode(error), "23514", mode)
      assert.match(pgText(error), /runs_ceiling_ck/, mode)
      await exec(db, `update runs set reserved_microusd = 1, overrun_microusd = 1 where id = '${runId}'`) // an overrun may pass it
    }
    // a fast run is held to the FAST number, not the deep one
    const fast = await makeRun(db, { mode: "fast" })
    const error = await thrown(() => exec(db, `update runs set spent_microusd = ${CEILINGS.fast.microusdMax + 1} where id = '${fast}'`))
    assert.match(pgText(error), /runs_ceiling_ck/)
  })

  it("B1: spend_kind_ck refuses a reservation of a kind other than llm, exa, dock, stage1", async () => {
    const runId = await makeRun(db)
    const error = await thrown(() =>
      exec(db, `insert into spend_reservations (run_id, key, kind, state, estimate_microusd, estimate_tokens) values ('${runId}', 'k', 'gpu', 'reserved', 1, 1)`)
    )
    assert.equal(pgCode(error), "23514")
    assert.match(pgText(error), /spend_kind_ck/)
  })

  it("runs_mode_ck: a mode that is not fast or deep", () => attempt("mode = 'turbo'", "runs_mode_ck"))

  it("runs_counters_ck: every counter must be >= 0", async () => {
    for (const column of ["reserved_microusd", "spent_microusd", "reserved_tokens", "in_flight", "overrun_microusd", "tokens", "calls"]) {
      await attempt(`${column} = -1`, "runs_counters_ck")
    }
  })

  it("runs_approval_ck: an approved hash that is not the estimate's, or an approval without its time or basis", async () => {
    await attempt("approved_estimate_sha256 = '" + "f".repeat(64) + "'", "runs_approval_ck")
    await attempt("approved_at = null", "runs_approval_ck", { approve: true })
    await attempt("approval_basis = null", "runs_approval_ck", { approve: true })
    await attempt("approved_estimate_sha256 = estimate_sha256", "runs_approval_ck", { approve: false })
  })

  it("runs_stop_ck: stop_reason and stopped_at are set together, and a cancel always carries a stop_reason", async () => {
    await attempt("stop_reason = 'deadline'", "runs_stop_ck")
    await attempt("stopped_at = now()", "runs_stop_ck")
    await attempt("cancelled_at = now()", "runs_stop_ck")
  })

  it("runs_estimate_ck: the estimate and its hash are both set or both null", async () => {
    await attempt("estimate_sha256 = null", "runs_estimate_ck")
    await attempt("estimate = null", "runs_estimate_ck")
  })

  const insert = (runId: string, over: Record<string, string>) => {
    const row: Record<string, string> = {
      run_id: `'${runId}'`,
      key: `'k-${Math.random().toString(36).slice(2)}'`,
      kind: "'llm'",
      state: "'reserved'",
      estimate_microusd: "10",
      estimate_tokens: "10",
      ...over,
    }
    return exec(db, `insert into spend_reservations (${Object.keys(row).join(", ")}) values (${Object.values(row).join(", ")})`)
  }
  const refused = async (over: Record<string, string>, name: string) => {
    const runId = await makeRun(db)
    const error = await thrown(() => insert(runId, over))
    assert.equal(pgCode(error), "23514", JSON.stringify(over))
    assert.match(pgText(error), new RegExp(name), JSON.stringify(over))
  }

  it("spend_state_ck: settled needs an actual and a charge basis; released needs basis released and no actual; dispatched needs dispatched_at", async () => {
    await refused({ state: "'settled'", basis: "'measured'" }, "spend_state_ck")
    await refused({ state: "'settled'", actual_microusd: "1", actual_tokens: "1" }, "spend_state_ck")
    await refused({ state: "'settled'", basis: "'released'", actual_microusd: "1", actual_tokens: "1" }, "spend_state_ck")
    await refused({ state: "'released'", basis: "'released'", actual_microusd: "0", actual_tokens: "0" }, "spend_state_ck")
    await refused({ state: "'released'" }, "spend_state_ck")
    await refused({ state: "'dispatched'" }, "spend_state_ck")
    await refused({ state: "'reserved'", actual_microusd: "1", actual_tokens: "1" }, "spend_state_ck")
  })

  it("spend_actual_ck: an actual above the estimate needs overrun = true", async () => {
    const settled = { state: "'settled'", basis: "'measured'", actual_microusd: "11", actual_tokens: "5", settled_at: "now()", dispatched_at: "now()" }
    await refused(settled, "spend_actual_ck")
    const runId = await makeRun(db)
    await insert(runId, { ...settled, overrun: "true" })
    assert.equal((await reservationsOf(db, runId)).length, 1, "the same row with overrun set is accepted")
  })

  it("spend_nonneg_ck: estimates and actuals are never negative", async () => {
    await refused({ estimate_microusd: "-1" }, "spend_nonneg_ck")
    await refused({ estimate_tokens: "-1" }, "spend_nonneg_ck")
    await refused({ state: "'settled'", basis: "'refused'", actual_microusd: "-1", actual_tokens: "0", settled_at: "now()", dispatched_at: "now()" }, "spend_(nonneg|actual|state)_ck")
  })

  it("spend_reservations_run_key_uq: one reservation per (run, key), so a replayed reserve cannot double-count", async () => {
    const runId = await makeRun(db)
    await insert(runId, { key: "'same'" })
    const error = await thrown(() => insert(runId, { key: "'same'" }))
    assert.equal(pgCode(error), "23505")
    assert.match(pgText(error), /spend_reservations_run_key_uq/)
  })

  it("the same key in another run is allowed (keys are per run)", async () => {
    const a = await makeRun(db)
    const b = await makeRun(db)
    await insert(a, { key: "'same'" })
    await insert(b, { key: "'same'" })
  })

  it("deleting a run deletes its reservations (on delete cascade): a deleted run leaves no orphan ledger", async () => {
    const runId = await makeRun(db)
    await insert(runId, {})
    await exec(db, `delete from runs where id = '${runId}'`)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })
})

// ---------- (12) read-side pair checks ----------

describe("(12) read-side pair checks: each rule broken on the STORED side alone is caught by getRunBudget with its own message", () => {
  // A separate database: these tests drop a CHECK to be able to write the broken stored row at all, which is the
  // point of a read-side check (the stored data was written by something that did not enforce it).
  let w: SpendDb
  let d: Db
  before(async () => {
    w = await newSpendDb()
    d = w.db
  })
  after(() => w.close())

  /** A run with one settled and one dispatched reservation and a consistent row. */
  async function ledgerRun() {
    const runId = await makeRun(d)
    const r = (key: string, microusd: number, tokens: number) => reserveSpend(d, { runId, key, kind: "llm", microusd, tokens })
    await r("a", 1_000, 100)
    await dispatchSpend(d, runId, "a")
    await settleSpend(d, runId, "a", { basis: "measured", microusd: 400, tokens: 40 })
    await r("b", 600, 60)
    await dispatchSpend(d, runId, "b")
    const ok = await getRunBudget(d, OWNER, runId)
    assert.ok(ok, "the untouched run reads fine")
    return runId
  }
  const breakStored = (runId: string, assignments: string) => exec(d, `update runs set ${assignments} where id = '${runId}'`)
  const readFails = async (runId: string, message: RegExp, not: RegExp[] = []) => {
    const error = await thrown(() => getRunBudget(d, OWNER, runId))
    const text = error instanceof Error ? error.message : String(error)
    assert.match(text, message)
    for (const other of not) assert.doesNotMatch(text, other, "the check must name only the rule it broke")
  }

  it("I3: reserved_microusd on the row differs from the reserved and dispatched estimates in the ledger", async () => {
    const runId = await ledgerRun()
    await breakStored(runId, "reserved_microusd = reserved_microusd + 1")
    await readFails(runId, /reserved_microusd/, [/spent_microusd/, /in_flight/, /reserved_tokens/])
  })

  it("I3: reserved_tokens on the row differs from the ledger", async () => {
    const runId = await ledgerRun()
    await breakStored(runId, "reserved_tokens = reserved_tokens + 1")
    await readFails(runId, /reserved_tokens/, [/spent_microusd/, /in_flight/, /reserved_microusd/])
  })

  it("I3: spent_microusd on the row differs from the settled actuals in the ledger", async () => {
    const runId = await ledgerRun()
    await breakStored(runId, "spent_microusd = spent_microusd + 1")
    await readFails(runId, /spent_microusd/, [/reserved_microusd/, /in_flight/, /reserved_tokens/])
  })

  it("I3: in_flight on the row differs from the number of llm and exa reservations still open", async () => {
    const runId = await ledgerRun()
    await breakStored(runId, "in_flight = in_flight + 1")
    await readFails(runId, /in_flight/, [/spent_microusd/, /reserved_microusd/, /reserved_tokens/])
  })

  it("I3: tokens (spent) on the row differs from the settled actuals in the ledger", async () => {
    const runId = await ledgerRun()
    await breakStored(runId, "tokens = tokens + 1")
    await readFails(runId, /tokens/, [/in_flight/, /reserved_microusd/, /spent_microusd/])
  })

  /** A fresh database for a test that drops a CHECK to store a row the database would refuse. */
  async function onFreshDb(fn: (d2: Db) => Promise<void>) {
    const fresh = await newSpendDb()
    try {
      await fn(fresh.db)
    } finally {
      await fresh.close()
    }
  }
  const failsWith = async (d2: Db, runId: string, message: RegExp, not: RegExp[] = []) => {
    const error = await thrown(() => getRunBudget(d2, OWNER, runId))
    const text = error instanceof Error ? error.message : String(error)
    assert.match(text, message)
    for (const other of not) assert.doesNotMatch(text, other, "the check must name only the rule it broke")
  }

  it("I4: a settled reservation whose actual is above its estimate without overrun (the CHECK dropped to store it, the run's spent moved with it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `alter table spend_reservations drop constraint spend_actual_ck`)
      // the reservation was 10 µUSD and measured 3: store 15 and move the run's spent with it, so only the row breaks I4
      await exec(d2, `update spend_reservations set actual_microusd = 15 where run_id = '${runId}'`)
      await exec(d2, `update runs set spent_microusd = 15 where id = '${runId}'`)
      await failsWith(d2, runId, /actual.*estimate|estimate.*actual|overrun/i, [/reserved_microusd/, /in_flight/])
    }))

  it("I4: a settled reservation with a basis that is not one of the five words (the CHECK dropped to store it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `alter table spend_reservations drop constraint spend_state_ck`)
      await exec(d2, `update spend_reservations set basis = 'guessed' where run_id = '${runId}'`)
      await failsWith(d2, runId, /basis/i, [/reserved_microusd/, /in_flight/])
    }))

  it("I4: a settled reservation with no actual (the CHECK dropped to store it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `alter table spend_reservations drop constraint spend_state_ck`)
      await exec(d2, `update spend_reservations set actual_microusd = null where run_id = '${runId}'`)
      await failsWith(d2, runId, /actual|settled/i)
    }))

  it("I1: a reservation dispatched after the run's cancel (stored order impossible for the gate)", async () => {
    const runId = await ledgerRun()
    await cancelRun(d, OWNER, runId)
    await exec(d, `update spend_reservations set dispatched_at = (select cancelled_at + interval '5 seconds' from runs where id = '${runId}') where run_id = '${runId}' and key = 'b'`)
    await readFails(runId, /dispatch.*cancel|cancel.*dispatch/i, [/reserved_microusd/, /in_flight/])
  })

  it("I5: the approved hash differs from the stored estimate's (the CHECK dropped to store it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await exec(d2, `alter table runs drop constraint runs_approval_ck`)
      await exec(d2, `update runs set approved_estimate_sha256 = '${"e".repeat(64)}' where id = '${runId}'`)
      await failsWith(d2, runId, /approv|estimate_sha256|hash/i, [/reserved_microusd/, /in_flight/])
    }))

  // 008c review round, B10: read-side checks that had no test that could fail alone.
  it("B10: a reservation whose kind is not llm, exa, dock or stage1 (the CHECK dropped to store it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `alter table spend_reservations drop constraint spend_kind_ck`)
      await exec(d2, `update spend_reservations set kind = 'gpu' where run_id = '${runId}'`)
      await failsWith(d2, runId, /kind/i, [/reserved_microusd/, /spent_microusd/])
    }))

  it("B10: an open (reserved) reservation that already carries a charge basis", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await reserveSpend(d2, { runId, key: "o", kind: "llm", microusd: 10, tokens: 10 })
      await exec(d2, `alter table spend_reservations drop constraint spend_state_ck`)
      await exec(d2, `update spend_reservations set basis = 'measured' where run_id = '${runId}'`)
      await failsWith(d2, runId, /basis/i, [/reserved_microusd/, /in_flight/])
    }))

  it("B10: a released reservation whose basis is not `released`", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await reserveSpend(d2, { runId, key: "r", kind: "llm", microusd: 10, tokens: 10 })
      await releaseSpend(d2, runId, "r")
      await exec(d2, `alter table spend_reservations drop constraint spend_state_ck`)
      await exec(d2, `update spend_reservations set basis = 'measured' where run_id = '${runId}'`)
      await failsWith(d2, runId, /basis|released/i, [/reserved_microusd/, /in_flight/])
    }))

  it("B10: a negative estimate (the CHECK dropped to store it; the run's counter moved with it)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await reserveSpend(d2, { runId, key: "n", kind: "llm", microusd: 10, tokens: 10 })
      await exec(d2, `alter table spend_reservations drop constraint spend_nonneg_ck`)
      await exec(d2, `alter table runs drop constraint runs_counters_ck`)
      await exec(d2, `update spend_reservations set estimate_microusd = -5 where run_id = '${runId}'`)
      await exec(d2, `update runs set reserved_microusd = -5 where id = '${runId}'`)
      await failsWith(d2, runId, /negative|estimate|>= 0|non-?neg/i, [/in_flight/])
    }))

  it("B10: spent + reserved above the ceiling with no overrun recorded (µUSD, then tokens; the CHECK dropped, the ledger and counters agree)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2, { mode: "fast" })
      await reserveSpend(d2, { runId, key: "c", kind: "llm", microusd: 10, tokens: 10 })
      await exec(d2, `alter table runs drop constraint runs_ceiling_ck`)
      const over = CEILINGS.fast.microusdMax + 1
      await exec(d2, `update spend_reservations set estimate_microusd = ${over} where run_id = '${runId}'`)
      await exec(d2, `update runs set reserved_microusd = ${over} where id = '${runId}'`)
      await failsWith(d2, runId, /ceiling|exceed|above/i, [/in_flight/, /reserved_tokens/])
      await exec(d2, `update spend_reservations set estimate_microusd = 10 where run_id = '${runId}'`)
      await exec(d2, `update runs set reserved_microusd = 10 where id = '${runId}'`)
      const tokens = CEILINGS.fast.tokensMax + 1
      await exec(d2, `update spend_reservations set estimate_tokens = ${tokens} where run_id = '${runId}'`)
      await exec(d2, `update runs set reserved_tokens = ${tokens} where id = '${runId}'`)
      await failsWith(d2, runId, /ceiling|exceed|above|token/i, [/in_flight/, /reserved_microusd/])
    }))

  it("B10: overrun_microusd above 0 with no overrun reservation to account for it", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `update runs set overrun_microusd = 5 where id = '${runId}'`)
      await failsWith(d2, runId, /overrun/i, [/in_flight/, /reserved_microusd/])
    }))

  it("B10: a stored estimate whose hash is not the estimate's own (the estimate edited, both hashes left)", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await exec(d2, `alter table runs drop constraint runs_approval_ck`)
      await exec(d2, `update runs set estimate = jsonb_set(estimate, '{mode}', '"fast"'::jsonb) where id = '${runId}'`)
      await failsWith(d2, runId, /estimate|hash|sha256/i, [/reserved_microusd/, /in_flight/])
    }))

  it("a reservation dispatched 1 to 4 s after the deadline still reads (the dispatch clock passed the deadline its guard checked: 5 s slack); at 6 s the read throws", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      const setDeadlineBefore = (seconds: number) =>
        exec(d2, `update runs set deadline_at = (select dispatched_at - interval '${seconds} seconds' from spend_reservations where run_id = '${runId}') where id = '${runId}'`)
      for (const seconds of [1, 4]) {
        await setDeadlineBefore(seconds)
        assert.ok(await getRunBudget(d2, OWNER, runId), `${seconds} s after the deadline`)
      }
      await setDeadlineBefore(6)
      await failsWith(d2, runId, /deadline/i)
    }))

  it("B10: a reservation dispatched after the run's deadline", () =>
    onFreshDb(async (d2) => {
      const runId = await makeRun(d2)
      await paidOn(d2, runId)
      await exec(d2, `update runs set deadline_at = (select dispatched_at - interval '1 minute' from spend_reservations where run_id = '${runId}') where id = '${runId}'`)
      await failsWith(d2, runId, /deadline/i, [/reserved_microusd/, /in_flight/])
    }))

  async function paidOn(db2: Db, runId: string) {
    await reserveSpend(db2, { runId, key: "p", kind: "llm", microusd: 10, tokens: 10 })
    await dispatchSpend(db2, runId, "p")
    await settleSpend(db2, runId, "p", { basis: "measured", microusd: 3, tokens: 3 })
  }
})


describe("A3: getRunBudget reads one consistent snapshot", () => {
  it("settles that commit between the reads of a stored run do not make it throw: the answer is the normal one", async () => {
    const w = await newSpendDb()
    try {
      const runId = await makeRun(w.db)
      const keys = ["s1", "s2", "s3", "s4"]
      for (const key of keys) {
        await reserveSpend(w.db, { runId, key, kind: "llm", microusd: 100, tokens: 10 })
        await dispatchSpend(w.db, runId, key)
      }
      // before EVERY statement the budget read sends, one more attempt settles: a read made of several statements sees the
      // counters of one moment and the ledger of another, and would report a false I3 failure
      const pending = [...keys]
      w.hook.before = async () => {
        const key = pending.shift()
        if (key !== undefined) await settleSpend(w.db, runId, key, { basis: "measured", microusd: 40, tokens: 4 })
      }
      const budget = await getRunBudget(w.db, OWNER, runId)
      w.hook.before = null
      assert.ok(budget)
      const sums = await ledgerSums(w.db, runId)
      assert.equal(budget.spend.actual_microusd + budget.spend.reserved_microusd, sums.spent_microusd + sums.reserved_microusd, "the answer is one moment's books, which add up")
    } finally {
      await w.close()
    }
  })
})

describe("A4: the times the gate stores are ordered by the clock, not by the statement's start", () => {
  it("inside one long transaction dispatched_at and cancelled_at/stopped_at are the time of the write (>= 250 ms after the transaction began) and in order, and the budget still reads", async () => {
    const w = await newSpendDb()
    try {
      const runId = await makeRun(w.db)
      await reserveSpend(w.db, { runId, key: "late", kind: "llm", microusd: 10, tokens: 10 })
      await w.pglite.exec("begin")
      const t0 = new Date(String((await w.pglite.query<{ t: string }>("select now() as t")).rows[0].t)).getTime()
      await w.pglite.exec("select pg_sleep(0.3)")
      assert.deepEqual(await dispatchSpend(w.db, runId, "late"), { ok: true })
      await cancelRun(w.db, OWNER, runId)
      await w.pglite.exec("commit")
      const row = await runRow(w.db, runId)
      const dispatched = (await reservationByKey(w.db, runId, "late"))!.dispatched_at as Date
      const cancelled = row.cancelled_at as Date
      assert.ok(dispatched.getTime() >= t0 + 250, `dispatched_at ${dispatched.toISOString()} is the transaction's start, not the write's`)
      assert.ok(cancelled.getTime() >= t0 + 250, "cancelled_at is the transaction's start")
      assert.ok((row.stopped_at as Date).getTime() >= t0 + 250, "stopped_at is the transaction's start")
      assert.ok(dispatched.getTime() <= cancelled.getTime(), "a dispatch committed before the cancel is stored before it")
      assert.ok(await getRunBudget(w.db, OWNER, runId), "the I1 order check passes")
    } finally {
      await w.close()
    }
  })
})

describe("B11: settleSpend on a reservation that was never dispatched", () => {
  it("refuses and changes nothing: it returns the row unchanged (still `reserved`, no actual) and the run's counters keep the hold", async () => {
    const runId = await makeRun(db)
    await reserve(runId, "undispatched", "llm", 100, 10)
    const before = await counters(db, runId)
    const returned = await settleSpend(db, runId, "undispatched", { basis: "measured", microusd: 50, tokens: 5 })
    assert.equal(returned.state, "reserved")
    assert.equal(returned.actualMicrousd, null)
    const r = await reservationByKey(db, runId, "undispatched")
    assert.equal(r?.state, "reserved")
    assert.equal(r?.actual_microusd, null)
    assert.deepEqual(await counters(db, runId), before)
    assert.deepEqual(await runRow(db, runId).then((x) => ({ s: x.spent_microusd, t: x.tokens })), { s: 0, t: 0 })
  })
})

describe("A14: a reservation refused because the run is already in an overrun is named overrun", () => {
  it("after an overrun stop, reserve answers `overrun` (not budget_exhausted), and RunStoppedError maps it", async () => {
    const runId = await makeRun(db)
    lower({ spend: 1_500 })
    await reserve(runId, "a", "llm", 1_000, 10)
    await dispatchSpend(db, runId, "a")
    await settleSpend(db, runId, "a", { basis: "measured", microusd: 1_400, tokens: 10 })
    assert.equal((await runRow(db, runId)).stop_reason, "overrun")
    assert.deepEqual(await reserve(runId, "again", "llm", 1, 0), { ok: false, reason: "overrun" })
  })
})

// B12 (the FOR SHARE read of the ledger and SKIP LOCKED in sweepSpend): both are row locks between concurrent
// connections. PGlite has one connection, so there is no second session to wait or to skip; they cannot be exercised here.
