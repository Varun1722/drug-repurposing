// 008c: every LLM attempt passes the gate (reserve, dispatch, request, settle), against a REAL HTTP stub provider
// (tests/_provider-stub.ts: LLM_PROVIDER=glm, GLM_BASE_URL = the stub) and the real neon-http stand-in. The stub can
// hold a reply, answer 503, drop the connection, send a `usage` above the reservation, or never answer, and its
// request count is the oracle for "nothing was sent after the stop". Failure cases: (1) a cancel during a retry,
// (2) parallel calls near the ceiling (and the stated overshoot of 0), (3) an exhausted budget, (4) a cancel
// between reserve and dispatch, (4b) a cancel while an attempt is in flight, (5) a charge for work with no
// commit, (7) the deadline and (8) approval as the LLM layer sees them. Each cancel test asserts the outcome is a
// stop (RunStoppedError), never a failure: nothing reported through reportError. Written from the contract
// without reading the implementation.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { sql } from "drizzle-orm"

import type { Db } from "../lib/db"
import { CANCEL_POLL_MS, CEILINGS, INPUT_BYTES_MAX } from "../lib/estimates"
import { extractDrugMap } from "../lib/drug-map"
import { LLMOutputError, queryLLM, queryLLMStructured } from "../lib/llm"
import { ProteinListSchema } from "../lib/llm-schemas"
import { ExternalCallError, RunBudgetError, RunStoppedError, errorPayload, fetchWithRetry } from "../lib/retry"
import { cancelRun, dispatchSpend, getRunBudget, reserveSpend } from "../lib/spend"
import { webSearch } from "../lib/exa"
import { setDb } from "../lib/db"
import { startProviderStub, type ProviderStub, type Usage } from "./_provider-stub"
import { mockFetch, res } from "./_fetch"
import { rowsOf } from "./_stage1-results"
import {
  OWNER,
  PROMPT_SECRET,
  TEST_GLM_KEY,
  captureConsole,
  counters,
  exec,
  glmReservation,
  inRun,
  ledgerSums,
  makeRun,
  newSpendDb,
  rejection,
  reservationsOf,
  runRow,
  sleep,
  until,
  useStubProvider,
  type Captured,
  type SpendDb,
} from "./_spend"

let world: SpendDb
let db: Db
let stub: ProviderStub
let restoreEnv: () => void
let log: Captured

before(async () => {
  world = await newSpendDb()
  db = world.db
  stub = await startProviderStub()
})
after(async () => {
  await stub.close()
  await world.close()
})
beforeEach(() => {
  restoreEnv = useStubProvider(stub.url)
  stub.requests.splice(0)
  stub.plan()
  log = captureConsole()
})
afterEach(() => {
  stub.release()
  log.restore()
  restoreEnv()
  setDb(db)
})

const SYS = "system prompt"
const USR = "user prompt"
const call = (runId: string, usr = USR, options: { maxTotalMs?: number } = {}) => inRun(runId, () => queryLLM(SYS, usr, options))
const settled = <T>(p: Promise<T>) => p.then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }))

const ZERO = { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 0, tokens: 0, in_flight: 0, overrun_microusd: 0 }

/** A stop, not a failure: the type, the status and the reason the route would send. */
function assertStopped(error: unknown, reason: string, status: 409 | 429) {
  assert.ok(error instanceof RunStoppedError, `expected RunStoppedError, got ${String(error)}`)
  assert.equal(error.reason, reason)
  assert.equal(error.status, status)
  const payload = errorPayload(error)
  assert.equal(payload.status, status)
  const body: Record<string, unknown> = payload.body
  assert.equal(body.reason, reason)
}

/** Nothing was reported as an error: a cancel or a limit is the researcher's choice or approved limit, not a fault. */
function assertNotReported() {
  assert.deepEqual(log.calls.filter((c) => c.level === "error"), [], "console.error is where reportError writes a failure")
  for (const c of log.calls) {
    assert.ok(!c.args.some((a) => a instanceof RunStoppedError), "a stop was passed to the logger (reportError)")
  }
}

/** No reservation is left open (reserved or dispatched) and the counters are back to what was spent. */
async function assertNothingOpen(runId: string) {
  const open = (await reservationsOf(db, runId)).filter((r) => r.state === "reserved" || r.state === "dispatched")
  assert.deepEqual(open, [], "an attempt was left reserved or dispatched")
  const c = await counters(db, runId)
  assert.equal(c.reserved_microusd, 0)
  assert.equal(c.reserved_tokens, 0)
  assert.equal(c.in_flight, 0)
}

describe("with a run in context, one attempt is reserve, dispatch, request, settle", () => {
  it("a reply with usage is settled `measured` at the usage (µUSD from the rates, rounded up), and the run's tokens rise by it", async () => {
    stub.plan({ kind: "reply", content: "hello", usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } })
    const runId = await makeRun(db)
    assert.equal(await call(runId), "hello")
    const [row] = await reservationsOf(db, runId)
    const want = glmReservation(SYS, USR)
    assert.equal(row.state, "settled")
    assert.equal(row.basis, "measured")
    assert.equal(row.kind, "llm")
    assert.match(row.key, /^llm:/)
    assert.equal(row.estimate_tokens, want.tokens)
    assert.equal(row.estimate_microusd, want.microusd)
    assert.equal(row.actual_tokens, 150)
    assert.equal(row.actual_microusd, Math.ceil((100 * 1_400 + 50 * 4_400) / 1_000)) // 360
    assert.equal(row.overrun, false)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 360, tokens: 150 })
    assert.deepEqual(await ledgerSums(db, runId), { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 360, tokens: 150, in_flight: 0 })
  })

  it("total_tokens missing: the tokens are prompt + completion", async () => {
    stub.plan({ kind: "reply", usage: { prompt_tokens: 70, completion_tokens: 30 } })
    const runId = await makeRun(db)
    await call(runId)
    assert.equal((await runRow(db, runId)).tokens, 100)
  })

  it("a reply with no usage cannot be measured: it is charged at the reservation (estimate_unconfirmed), the upper bound, never 0", async () => {
    stub.plan({ kind: "reply", usage: null })
    const runId = await makeRun(db)
    await call(runId)
    const [row] = await reservationsOf(db, runId)
    const want = glmReservation(SYS, USR)
    assert.equal(row.basis, "estimate_unconfirmed")
    assert.equal(row.actual_microusd, want.microusd)
    assert.equal((await runRow(db, runId)).tokens, want.tokens)
  })

  it("the reservation is computed from the request's own messages, and the request carries the output cap (max_tokens 128,000 for GLM)", async () => {
    const runId = await makeRun(db)
    await call(runId, "x".repeat(5_000))
    const sent = stub.requests[0]
    assert.equal(sent.body?.max_tokens, 128_000)
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.estimate_tokens, glmReservation(SYS, "x".repeat(5_000)).tokens)
    assert.equal(sent.headers.authorization, `Bearer ${TEST_GLM_KEY}`)
  })

  it("OpenAI requests carry max_completion_tokens 128,000 (the cap is explicit per provider)", async () => {
    restoreEnv()
    restoreEnv = useStubProvider(stub.url, { LLM_PROVIDER: "openai", OPENAI_API_KEY: "test-key" })
    const http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { total_tokens: 5 } }) })
    try {
      await queryLLM(SYS, USR)
      const body = JSON.parse(String(http.calls[0].init.body))
      assert.equal(body.max_completion_tokens, 128_000)
      assert.equal(body.max_tokens, undefined)
    } finally {
      http.restore()
    }
  })

  it("no run in context: no gate, no ledger row, as today (scripts and tests without a run)", async () => {
    const runId = await makeRun(db)
    assert.equal(await queryLLM(SYS, USR), "ok")
    assert.equal(stub.requests.length, 1)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })

  it("a prompt over INPUT_BYTES_MAX is refused prompt_too_large before anything is reserved or sent", async () => {
    const runId = await makeRun(db)
    const error = await rejection(() => call(runId, "y".repeat(INPUT_BYTES_MAX + 1)))
    assert.ok(error instanceof Error && error.message.startsWith("prompt_too_large"), String(error))
    assert.equal(stub.requests.length, 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
  })

  it("run storage unavailable is a 503 RunBudgetError (a failure: a paid call that cannot be counted is unbounded spend), and nothing is sent", async () => {
    const runId = await makeRun(db)
    setDb(null)
    delete process.env.DATABASE_URL
    const error = await rejection(() => call(runId))
    assert.ok(error instanceof RunBudgetError, String(error))
    assert.equal(error.status, 503)
    assert.equal(stub.requests.length, 0)
  })
})

describe("(8) and (7) approval and deadline as the LLM layer sees them: a refusal is a stop, and nothing is sent", () => {
  it("an unapproved run: RunStoppedError approval_required (429), zero requests, no reservation", async () => {
    const runId = await makeRun(db, { approve: false })
    assertStopped(await rejection(() => call(runId)), "approval_required", 429)
    assert.equal(stub.requests.length, 0)
    assert.equal((await reservationsOf(db, runId)).length, 0)
    assertNotReported()
  })

  it("after the deadline: RunStoppedError deadline (429), zero requests, the run's stop_reason is deadline", async () => {
    const runId = await makeRun(db)
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)
    assertStopped(await rejection(() => call(runId)), "deadline", 429)
    assert.equal(stub.requests.length, 0)
    assert.equal((await runRow(db, runId)).stop_reason, "deadline")
    assertNotReported()
  })

  it("a run cancelled before the call: RunStoppedError cancelled (409), zero requests, and a structured call does not re-ask", async () => {
    const runId = await makeRun(db)
    await cancelRun(db, OWNER, runId)
    assertStopped(await rejection(() => call(runId)), "cancelled", 409)
    assertStopped(await rejection(() => inRun(runId, () => queryLLMStructured(SYS, USR, ProteinListSchema, "ProteinList"))), "cancelled", 409)
    assert.equal(stub.requests.length, 0)
    assertNotReported()
  })

  it("an attempt dispatched before the deadline still settles after it", async () => {
    const runId = await makeRun(db)
    stub.plan({ kind: "hold" })
    const pending = settled(call(runId))
    await stub.waitForRequests(1)
    await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)
    stub.release({ usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })
    assert.equal((await pending).ok, true)
    assert.equal((await reservationsOf(db, runId))[0].basis, "measured")
  })
})

describe("(1) a cancel during a retry: the next attempt is never sent", () => {
  it("attempt 1 gets a 503, the cancel lands during the backoff: attempt 2 is never sent, attempt 1 is settled refused at 0, the call fails with the stop's error", async () => {
    // retry-after-ms floors the backoff at 4 s: the cancel is guaranteed to land inside it.
    stub.plan({ kind: "status", status: 503, headers: { "retry-after-ms": "4000" } }, { kind: "reply", content: "must never be sent" })
    const runId = await makeRun(db)
    const pending = settled(call(runId))
    await stub.waitForRequests(1)
    await until(async () => (await reservationsOf(db, runId)).some((r) => r.state === "settled"))
    const t0 = Date.now()
    await cancelRun(db, OWNER, runId)
    const out = await pending
    assert.ok(Date.now() - t0 < 2_500, "the backoff sleep wakes on the cancel (CANCEL_POLL_MS plus a round trip), it does not run its 4 s")
    assert.equal(out.ok, false)
    assertStopped(out.ok ? null : out.error, "cancelled", 409)
    assert.equal(stub.requests.length, 1, "attempt 2 was never sent")
    const rows = await reservationsOf(db, runId)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].state, "settled")
    assert.equal(rows[0].basis, "refused")
    assert.equal(rows[0].actual_microusd, 0)
    await assertNothingOpen(runId)
    assert.deepEqual(await counters(db, runId), ZERO)
    const budget = (await getRunBudget(db, OWNER, runId))!
    assert.equal(budget.stop?.reason, "cancelled")
    assert.equal(budget.spend.actual_microusd, 0, "a refused attempt is charged nothing")
    assert.equal(budget.reservations.settled, 1)
    assertNotReported()
  })

  it("a cancel that lands after the backoff but before dispatch also stops the next attempt (the gate re-checks at dispatch)", async () => {
    stub.plan({ kind: "status", status: 503, headers: { "retry-after-ms": "0" } })
    const runId = await makeRun(db)
    const random = Math.random
    Math.random = () => 0 // no jitter: attempt 2 follows attempt 1 at once
    let n = 0
    world.hook.before = async (statement) => {
      if (!/spend_reservations/i.test(statement)) return
      n++
      // statements touching the ledger: 1 reserve, 2 dispatch, 3 settle (attempt 1); 4 reserve, 5 dispatch (attempt 2)
      if (n === 5) {
        world.hook.before = null
        await cancelRun(db, OWNER, runId)
      }
    }
    const error = await rejection(() => call(runId)).finally(() => {
      Math.random = random
    })
    world.hook.before = null
    assertStopped(error, "cancelled", 409)
    assert.equal(stub.requests.length, 1, "the second attempt's request never left")
    await assertNothingOpen(runId)
    assertNotReported()
  })
})

describe("(2) parallel calls near the ceiling: exactly as many requests as fit, and the overshoot is 0", () => {
  it("four calls at once with room for two reservations: two requests are sent while the stub holds replies and the other two WAIT (not stopped); spent + reserved never passes the ceiling; once the replies are paid for and no room is left for one more attempt, the waiting two are refused budget_exhausted", async () => {
    const R = glmReservation(SYS, USR)
    const ceiling = 2 * R.tokens + 10
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    process.env.MAX_TOKENS_PER_RUN = String(ceiling)
    const calls = [1, 2, 3, 4].map(() => settled(call(runId)))
    // sample the database while the stub holds both replies: the ceiling is a bound at every moment, not only at the end
    const t0 = Date.now()
    let peakTokens = 0
    let peakMicrousd = 0
    let sampling = true
    const sampler = (async () => {
      while (sampling && Date.now() < t0 + 15_000) {
        const c = await counters(db, runId)
        peakTokens = Math.max(peakTokens, c.tokens + c.reserved_tokens)
        peakMicrousd = Math.max(peakMicrousd, c.spent_microusd + c.reserved_microusd)
        await sleep(5)
      }
    })()
    await stub.waitForRequests(2)
    await sleep(600) // two concurrency polls: a wrongly admitted third request would arrive by now
    assert.equal(stub.requests.length, 2, "exactly as many requests as fit")
    assert.equal(stub.held(), 2)
    assert.equal((await runRow(db, runId)).stop_reason, null, "A1: a call that fits alone but not beside the open ones waits, it does not stop the run")
    // each reply costs about 0.78 of a reservation: after both, no room is left for another reservation
    stub.release({ usage: { prompt_tokens: 100, completion_tokens: 100_000, total_tokens: 100_100 } })
    const results = await Promise.all(calls)
    sampling = false
    await sampler
    assert.equal(results.filter((r) => r.ok).length, 2)
    const refused = results.filter((r) => !r.ok)
    assert.equal(refused.length, 2)
    for (const r of refused) assertStopped(r.ok ? null : r.error, "budget_exhausted", 429)
    assert.ok(peakTokens <= ceiling, `spent + reserved reached ${peakTokens} against a ceiling of ${ceiling}`)
    assert.ok(peakTokens >= 2 * R.tokens, "the sampler saw both reservations held")
    assert.ok(peakMicrousd <= 2 * R.microusd, "µUSD never passed the two reservations that fit")
    const final = await counters(db, runId)
    assert.ok(final.tokens <= ceiling)
    assert.equal(final.tokens, 200_200, "two measured replies")
    assert.equal(stub.requests.length, 2, "the count is frozen after the stop")
    await assertNothingOpen(runId)
    const budget = (await getRunBudget(db, OWNER, runId))!
    assert.equal(budget.stop?.reason, "budget_exhausted")
    assert.equal(budget.reservations.settled, 2)
    assert.equal(budget.spend.overrun_microusd, 0)
    assertNotReported()
  })

  it("A1: on a Fast run two parallel calls (an extractDrugMap-style fan-out) both complete when one reservation fits beside the spent money: the second waits for the slot and the run is not stopped", async () => {
    const R = glmReservation(SYS, USR)
    const runId = await makeRun(db, { mode: "fast" })
    process.env.MAX_TOKENS_PER_RUN = String(R.tokens + 1_000) // room for one open reservation (plus what a reply of 150 tokens spends), not two
    stub.plan({ kind: "hold" })
    const calls = [settled(call(runId)), settled(call(runId))]
    await stub.waitForRequests(1)
    await sleep(600)
    assert.equal(stub.requests.length, 1, "the second is waiting for room, not sent beside the first")
    assert.equal((await runRow(db, runId)).stop_reason, null)
    stub.plan({ kind: "reply" })
    stub.release()
    const results = await Promise.all(calls)
    assert.deepEqual(results.map((r) => r.ok), [true, true])
    assert.equal(stub.requests.length, 2)
    assert.equal((await runRow(db, runId)).stop_reason, null)
    await assertNothingOpen(runId)
  })

  it("the same in µUSD: a spend ceiling with room for one reservation sends one request while it is held, and the others wait; after the paid reply they are refused budget_exhausted", async () => {
    const R = glmReservation(SYS, USR)
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    process.env.MAX_SPEND_MICROUSD_PER_RUN = String(R.microusd + 5)
    const calls = [1, 2, 3].map(() => settled(call(runId)))
    await stub.waitForRequests(1)
    await sleep(600)
    assert.equal(stub.requests.length, 1)
    assert.equal((await runRow(db, runId)).stop_reason, null)
    stub.release({ usage: { prompt_tokens: 100, completion_tokens: 100_000, total_tokens: 100_100 } })
    const results = await Promise.all(calls)
    assert.equal(results.filter((r) => r.ok).length, 1)
    for (const r of results.filter((x) => !x.ok)) assertStopped(r.ok ? null : r.error, "budget_exhausted", 429)
    assert.equal(stub.requests.length, 1)
  })

  it("a stub whose usage EXCEEDS its reservation: the overrun is recorded as a number, the run stops, and no further request is sent", async () => {
    const R = glmReservation(SYS, USR)
    const prompt = 100
    const completion = R.tokens + 4_900 // more than the 128,000-token output cap allows: a provider that broke assumption (1)
    const usage: Usage = { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion }
    stub.plan({ kind: "reply", usage })
    const runId = await makeRun(db)
    await settled(call(runId)) // the reply was paid for; whether the caller still gets it is not what is under test
    const measuredMicrousd = Math.ceil((prompt * 1_400 + completion * 4_400) / 1_000)
    const row = await runRow(db, runId)
    const [reservation] = await reservationsOf(db, runId)
    assert.equal(reservation.overrun, true)
    assert.equal(reservation.actual_microusd, measuredMicrousd, "the real charge is stored, not the capped one")
    assert.equal(reservation.actual_tokens, prompt + completion)
    assert.equal(row.overrun_microusd, measuredMicrousd - R.microusd)
    assert.ok(row.overrun_microusd > 0)
    assert.equal(row.stop_reason, "overrun")
    const before = stub.requests.length
    const next = await rejection(() => call(runId))
    assert.ok(next instanceof RunStoppedError, String(next))
    assert.equal(stub.requests.length, before, "nothing more is reserved or sent after an overrun")
    const budget = (await getRunBudget(db, OWNER, runId))!
    assert.equal(budget.spend.overrun_microusd, measuredMicrousd - R.microusd)
    assert.equal(budget.stop?.reason, "overrun")
    assertNotReported()
  })
})

describe("(3) an exhausted budget: the run stops, every later call is refused and the stub count freezes", () => {
  it("a ceiling below one reservation sends nothing, stops the run budget_exhausted, and stays stopped", async () => {
    const R = glmReservation(SYS, USR)
    const runId = await makeRun(db)
    process.env.MAX_TOKENS_PER_RUN = String(R.tokens - 1)
    for (let i = 0; i < 3; i++) assertStopped(await rejection(() => call(runId)), "budget_exhausted", 429)
    assert.equal(stub.requests.length, 0)
    const budget = (await getRunBudget(db, OWNER, runId))!
    assert.equal(budget.stop?.reason, "budget_exhausted")
    assert.equal(budget.reservations.settled + budget.reservations.dispatched + budget.reservations.reserved, 0)
    assertNotReported()
  })

  it("a call that fits completes and is kept; the next is refused as the remaining room cannot hold another reservation; the count freezes at one", async () => {
    const R = glmReservation(SYS, USR)
    const runId = await makeRun(db)
    process.env.MAX_TOKENS_PER_RUN = String(R.tokens + 10)
    assert.equal(await call(runId), "ok")
    assertStopped(await rejection(() => call(runId)), "budget_exhausted", 429)
    assertStopped(await rejection(() => call(runId)), "budget_exhausted", 429)
    assert.equal(stub.requests.length, 1)
    assert.equal((await runRow(db, runId)).tokens, 150, "the completed call's charge stays")
  })
})

describe("(4) a cancel between reserve and dispatch: dispatch refuses, the reservation is released, nothing is sent", () => {
  it("the request never leaves: zero requests, no reservation left open, stop_reason cancelled, the call fails with the stop's error", async () => {
    const runId = await makeRun(db)
    let n = 0
    world.hook.before = async (statement) => {
      if (!/spend_reservations/i.test(statement)) return
      n++
      if (n === 2) {
        // the ledger statement after the reserve is the dispatch: the cancel commits just before it
        world.hook.before = null
        await cancelRun(db, OWNER, runId)
      }
    }
    const error = await rejection(() => call(runId))
    world.hook.before = null
    assert.equal(n >= 2, true, "the hook saw the reserve and the dispatch")
    assertStopped(error, "cancelled", 409)
    assert.equal(stub.requests.length, 0)
    for (const r of await reservationsOf(db, runId)) assert.equal(r.state, "released", "the reservation was released, not charged")
    await assertNothingOpen(runId)
    assert.deepEqual(await counters(db, runId), ZERO)
    assert.equal((await runRow(db, runId)).stop_reason, "cancelled")
    assertNotReported()
  })

  it("a reservation cancelled before it was dispatched cannot be dispatched afterwards (the gate itself, not only the caller)", async () => {
    const runId = await makeRun(db)
    const r = await reserveSpend(db, { runId, key: "llm:manual", kind: "llm", microusd: 10, tokens: 10 })
    assert.ok(r.ok)
    await cancelRun(db, OWNER, runId)
    assert.equal((await dispatchSpend(db, runId, "llm:manual")).ok, false)
  })
})

describe("(4b) a cancel while an LLM attempt is in flight: the request is aborted, the connection closes, the attempt is charged at its reservation", () => {
  it(`the stub holds the reply; the cancel aborts within ~CANCEL_POLL_MS (${CANCEL_POLL_MS} ms) plus a round trip; settled estimate_unconfirmed at the reservation; nothing is reserved afterwards`, async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const pending = settled(call(runId))
    await stub.waitForRequests(1)
    const t0 = Date.now()
    await cancelRun(db, OWNER, runId)
    await stub.waitForClosed(1, 4_000)
    const closedAfter = Date.now() - t0
    assert.ok(closedAfter < 2_500, `the connection closed ${closedAfter} ms after the cancel (about CANCEL_POLL_MS plus one round trip)`)
    assert.ok(stub.requests[0].closedByClient, "the stub saw the client close the connection")
    const out = await pending
    assert.equal(out.ok, false)
    assertStopped(out.ok ? null : out.error, "cancelled", 409)
    const rows = await reservationsOf(db, runId)
    assert.equal(rows.length, 1)
    const want = glmReservation(SYS, USR)
    assert.equal(rows[0].state, "settled")
    assert.equal(rows[0].basis, "estimate_unconfirmed", "the provider may have billed what it generated before it saw the disconnect")
    assert.equal(rows[0].actual_microusd, want.microusd, "charged at the full reservation: an upper bound, not a measurement")
    assert.equal(rows[0].actual_tokens, want.tokens)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: want.microusd, tokens: want.tokens })
    await assertNothingOpen(runId)
    // nothing reserved or sent afterwards
    assertStopped(await rejection(() => call(runId)), "cancelled", 409)
    assert.equal(stub.requests.length, 1)
    assert.equal((await reservationsOf(db, runId)).length, 1)
    const budget = (await getRunBudget(db, OWNER, runId))!
    assert.equal(budget.stop?.reason, "cancelled")
    assert.equal(budget.spend.actual_microusd, want.microusd)
    // actual against estimated: the estimate is the run's own expected total (written before any paid work), not the reservation
    assert.equal(budget.spend.estimated_microusd, (await runRow(db, runId)).estimate.expected_total_microusd)
    assert.ok(budget.spend.actual_microusd <= budget.spend.estimated_microusd)
    assertNotReported()
  })

  it("two attempts in flight at the cancel: both connections close, both are charged at their reservations, and the books balance", async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const calls = [settled(call(runId)), settled(call(runId))]
    await stub.waitForRequests(2)
    await cancelRun(db, OWNER, runId)
    await stub.waitForClosed(2, 4_000)
    const results = await Promise.all(calls)
    for (const r of results) assertStopped(r.ok ? null : r.error, "cancelled", 409)
    const want = glmReservation(SYS, USR)
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 2 * want.microusd, tokens: 2 * want.tokens })
    assert.deepEqual(await ledgerSums(db, runId), { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 2 * want.microusd, tokens: 2 * want.tokens, in_flight: 0 })
    assert.equal(stub.requests.length, 2)
  })
})

describe("a cancel during extractDrugMap's fan-out is a stop: nothing is reported and nothing becomes a warning", () => {
  const sections = [
    { label: "drug analysis", text: `A-p0 ${"lorem ".repeat(60)}` },
    { label: "repurposing", text: `B-p0 ${"lorem ".repeat(60)}` },
  ]

  it("every in-flight section request is aborted, the call rejects with RunStoppedError (not a `drugs: [] + warning` result), reportError is never called, and the stub count freezes", async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const pending = settled(inRun(runId, () => extractDrugMap(sections, "asthma", ["EGFR"], () => ({}))))
    await stub.waitForRequests(2)
    await cancelRun(db, OWNER, runId)
    await stub.waitForClosed(2, 4_000)
    const out = await pending
    assert.equal(out.ok, false, "a stop must not come back as a result with warnings")
    assertStopped(out.ok ? null : out.error, "cancelled", 409)
    assert.equal(stub.requests.length, 2, "no half, no retry, no re-ask after the stop")
    assert.deepEqual(
      log.calls.filter((c) => c.args.some((a) => typeof a === "string" && /drug-map/.test(a))),
      [],
      "the warning path of the fan-out (reportError level warning) was not taken"
    )
    assertNotReported()
    await assertNothingOpen(runId)
    const rows = await reservationsOf(db, runId)
    assert.equal(rows.length, 2)
    assert.deepEqual(rows.map((r) => r.basis), ["estimate_unconfirmed", "estimate_unconfirmed"], "each aborted attempt is charged at its reservation")
    assert.equal((await counters(db, runId)).spent_microusd, rows[0].estimate_microusd + rows[1].estimate_microusd)
  })

  it("a run already cancelled: the fan-out sends nothing and rejects with the stop", async () => {
    const runId = await makeRun(db)
    await cancelRun(db, OWNER, runId)
    assertStopped(await rejection(() => inRun(runId, () => extractDrugMap(sections, "asthma", ["EGFR"], () => ({})))), "cancelled", 409)
    assert.equal(stub.requests.length, 0)
    assertNotReported()
  })

  it("a budget stop in the fan-out is a stop too: the sections that cannot be reserved do not turn into warnings", async () => {
    const runId = await makeRun(db)
    process.env.MAX_TOKENS_PER_RUN = "1000"
    assertStopped(await rejection(() => inRun(runId, () => extractDrugMap(sections, "asthma", ["EGFR"], () => ({})))), "budget_exhausted", 429)
    assert.equal(stub.requests.length, 0)
    assertNotReported()
  })
})

describe("(5) a charge for work that ends without a commit", () => {
  it("an attempt that times out after dispatch is charged at its reservation (estimate_unconfirmed), and the call fails as a failure, not a stop", async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const error = await rejection(() => call(runId, USR, { maxTotalMs: 1_200 }))
    assert.ok(error instanceof ExternalCallError, String(error))
    assert.equal(error.kind, "timeout")
    const want = glmReservation(SYS, USR)
    const rows = await reservationsOf(db, runId)
    assert.ok(rows.length >= 1)
    for (const r of rows) {
      assert.equal(r.basis, "estimate_unconfirmed")
      assert.equal(r.actual_microusd, r.estimate_microusd)
    }
    assert.equal(rows.length, stub.requests.length, "one reservation per request that left")
    assert.equal((await runRow(db, runId)).spent_microusd, rows.length * want.microusd)
    await assertNothingOpen(runId)
  })

  it("a dropped connection is charged at the reservation too, and at most CHARGED_ATTEMPTS_PER_CALL_MAX (2) such attempts are made per call", async () => {
    const random = Math.random
    Math.random = () => 0 // no backoff delay: the test is about counting attempts
    try {
      stub.plan({ kind: "drop" })
      const runId = await makeRun(db)
      const error = await rejection(() => call(runId))
      assert.ok(error instanceof ExternalCallError, String(error))
      assert.equal(error.kind, "connection")
      assert.equal(stub.requests.length, 2, "the third charged attempt is not made: the last error is thrown")
      const rows = await reservationsOf(db, runId)
      assert.deepEqual(rows.map((r) => r.basis), ["estimate_unconfirmed", "estimate_unconfirmed"])
      await assertNothingOpen(runId)
    } finally {
      Math.random = random
    }
  })

  it("a refused attempt (HTTP error status) is charged 0 and does not count against the charged cap: three 503s then a reply succeed on attempt 4", async () => {
    const random = Math.random
    Math.random = () => 0
    try {
      stub.plan({ kind: "status", status: 503 }, { kind: "status", status: 503 }, { kind: "status", status: 503 }, { kind: "reply", content: "fourth time", usage: { total_tokens: 10, prompt_tokens: 5, completion_tokens: 5 } })
      const runId = await makeRun(db)
      assert.equal(await call(runId), "fourth time")
      assert.equal(stub.requests.length, 4)
      const rows = await reservationsOf(db, runId)
      assert.deepEqual(rows.map((r) => r.basis).sort(), ["measured", "refused", "refused", "refused"], "a retry storm stays visible in the ledger")
      assert.equal((await runRow(db, runId)).tokens, 10)
    } finally {
      Math.random = random
    }
  })

  it("at most ATTEMPTS_PER_CALL_MAX (4) HTTP attempts per call: an always-503 provider gets exactly four requests, then the call fails with the provider's error", async () => {
    const random = Math.random
    Math.random = () => 0
    try {
      stub.plan({ kind: "status", status: 503 })
      const runId = await makeRun(db)
      const error = await rejection(() => call(runId))
      assert.ok(error instanceof ExternalCallError, String(error))
      assert.equal(error.kind, "server")
      assert.equal(stub.requests.length, 4)
      assert.equal((await reservationsOf(db, runId)).length, 4)
      assert.deepEqual(await counters(db, runId), ZERO, "503s charge nothing")
    } finally {
      Math.random = random
    }
  })

  it("the structured re-ask is a new attempt that passes the gate and counts as charged: two unusable replies, two measured reservations, no third request", async () => {
    stub.plan({ kind: "reply", content: "not json", usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 } })
    const runId = await makeRun(db)
    const error = await rejection(() => inRun(runId, () => queryLLMStructured(SYS, USR, ProteinListSchema, "ProteinList")))
    assert.ok(error instanceof LLMOutputError, String(error))
    assert.equal(stub.requests.length, 2)
    const rows = await reservationsOf(db, runId)
    assert.deepEqual(rows.map((r) => r.basis), ["measured", "measured"], "an unusable reply was still paid for")
    assert.equal((await runRow(db, runId)).tokens, 40)
    assert.equal(new Set(rows.map((r) => r.key)).size, 2, "each attempt has its own key")
  })

  it("every attempt's key is unique, across calls of one run (a replayed reserve would otherwise swallow a real attempt)", async () => {
    const runId = await makeRun(db)
    await Promise.all([call(runId), call(runId), call(runId)])
    const keys = (await reservationsOf(db, runId)).map((r) => r.key)
    assert.equal(keys.length, 3)
    assert.equal(new Set(keys).size, 3)
  })
})

describe("concurrency: a full house is waited on (never recorded as a stop) and then fails as RunBudgetError", () => {
  it("a fifth call on a Deep run (4 in flight) waits, sends nothing while the four are held, and goes when a slot frees", async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const calls = [1, 2, 3, 4, 5].map(() => settled(call(runId)))
    await stub.waitForRequests(4)
    let peak = 0
    const watcher = (async () => {
      for (let i = 0; i < 40; i++) {
        peak = Math.max(peak, (await counters(db, runId)).in_flight)
        await sleep(25)
      }
    })()
    await sleep(700) // two or three polls (CONCURRENCY_POLL_MS 250)
    assert.equal(stub.requests.length, 4, "the fifth waits for a slot")
    assert.equal((await runRow(db, runId)).stop_reason, null, "waiting is not a stop")
    stub.plan({ kind: "reply" })
    stub.release()
    await stub.waitForRequests(5, 4_000)
    const results = await Promise.all(calls)
    await watcher
    assert.equal(results.every((r) => r.ok), true)
    assert.ok(peak <= CEILINGS.deep.llmInFlightMax, `in_flight peaked at ${peak}`)
    assert.equal(stub.requests.length, 5)
    await assertNothingOpen(runId)
  })

  it("when no slot frees inside the call's maxTotalMs it fails with RunBudgetError(429), sends nothing, and the run is not stopped", async () => {
    stub.plan({ kind: "hold" })
    const runId = await makeRun(db)
    const held = [1, 2, 3, 4].map(() => settled(call(runId)))
    await stub.waitForRequests(4)
    const error = await rejection(() => call(runId, USR, { maxTotalMs: 1_000 }))
    assert.ok(error instanceof RunBudgetError, String(error))
    assert.equal(error.status, 429)
    assert.equal(stub.requests.length, 4)
    assert.equal((await runRow(db, runId)).stop_reason, null)
    stub.release()
    await Promise.all(held)
  })
})

describe("(13, part) nothing secret reaches the ledger or the partial result", () => {
  it("a key and a prompt's text are in no reservation row, no run row and no budget JSON after a mixed run of calls", async () => {
    const runId = await makeRun(db)
    stub.plan({ kind: "reply" }, { kind: "status", status: 503 }, { kind: "reply", usage: null })
    for (let i = 0; i < 2; i++) await settled(call(runId, `${PROMPT_SECRET} ${i}`))
    const stored = JSON.stringify({ reservations: await reservationsOf(db, runId), run: await runRow(db, runId), budget: await getRunBudget(db, OWNER, runId) })
    assert.ok(stored.length > 200, "the sweep saw real records")
    assert.ok(!stored.includes(TEST_GLM_KEY))
    assert.ok(!stored.includes(PROMPT_SECRET))
    assert.ok(!/bearer/i.test(stored))
    const everything = (await rowsOf(db, sql`select r::text as t from spend_reservations r`)).map((x) => x.t).join("\n")
    assert.ok(!everything.includes(PROMPT_SECRET))
  })
})

// ---------------------------------------------------------------------------------------------------------------------
// 008c review round, Part A and B (local://008c-fixes.md), written from that spec.

describe("A14: a reservation covers the WHOLE request body the provider receives", () => {
  it("queryLLM: estimate_tokens is the bytes of the body the stub received + 64 + the 128,000 output cap (not the messages alone)", async () => {
    const runId = await makeRun(db)
    await call(runId, "x".repeat(3_000))
    const bytes = Buffer.byteLength(stub.requests[0].raw)
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.estimate_tokens, bytes + 64 + 128_000)
    assert.equal(row.estimate_tokens, glmReservation(SYS, "x".repeat(3_000)).tokens, "the helper builds the same body")
  })

  it("queryLLMStructured on OpenAI: the reservation grows with the response_format schema the request carries", async () => {
    restoreEnv()
    restoreEnv = useStubProvider(stub.url, { LLM_PROVIDER: "openai", OPENAI_API_KEY: "test-key" })
    const http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ proteins: ["EGFR"] }) } }], usage: { total_tokens: 20, prompt_tokens: 10, completion_tokens: 10 } }) })
    try {
      const runId = await makeRun(db)
      await inRun(runId, () => queryLLMStructured(SYS, USR, ProteinListSchema, "ProteinList"))
      const sent = String(http.calls[0].init.body)
      const body = JSON.parse(sent)
      assert.ok(body.response_format, "a structured request carries its schema")
      const messagesOnly = Buffer.byteLength(JSON.stringify(body.messages))
      assert.ok(Buffer.byteLength(sent) > messagesOnly + 200, "the schema is a real part of what is sent")
      const [row] = await reservationsOf(db, runId)
      assert.equal(row.estimate_tokens, Buffer.byteLength(sent) + 64 + 128_000)
    } finally {
      http.restore()
    }
  })
})

describe("A2: a cancel that commits while dispatch waits is reported `cancelled`, not `deadline`", () => {
  it("the dispatch refuses (deadline), the cancel commits before the fresh read that chooses the word: RunStoppedError cancelled, no request, nothing open", async () => {
    const runId = await makeRun(db)
    let n = 0
    let armed = false
    world.hook.before = async (statement) => {
      if (armed) {
        // the first statement AFTER the refused dispatch: the cancel commits just before it
        armed = false
        world.hook.before = null
        await cancelRun(db, OWNER, runId)
        return
      }
      if (!/spend_reservations/i.test(statement)) return
      n++
      if (n === 2) {
        // the dispatch statement is about to run: make it refuse on the deadline
        await exec(db, `update runs set deadline_at = now() - interval '1 second' where id = '${runId}'`)
        armed = true
      }
    }
    const error = await rejection(() => call(runId)).finally(() => {
      world.hook.before = null
    })
    assertStopped(error, "cancelled", 409)
    assert.equal(stub.requests.length, 0)
    await assertNothingOpen(runId)
    assert.equal((await runRow(db, runId)).stop_reason, "cancelled")
    assertNotReported()
  })
})

describe("A5: the attempt's timeout starts after the gate lets the attempt through", () => {
  it("a gate whose before() waits 300 ms with a 200 ms attempt timeout: fetch gets a LIVE signal and the request succeeds", async () => {
    const seen: { aborted: boolean }[] = []
    const outcomes: string[] = []
    const http = mockFetch({
      "slot.test": (c) => {
        seen.push({ aborted: Boolean((c.init.signal as AbortSignal | undefined)?.aborted) })
        return res(200, { ok: true })
      },
    })
    try {
      const response = await fetchWithRetry(
        "http://slot.test/x",
        { method: "POST", body: "{}" },
        {
          source: "slot",
          timeoutMs: 200,
          gate: {
            before: async () => void (await sleep(300)),
            after: async (_attempt, outcome) => void outcomes.push(outcome.kind),
            more: () => true,
          },
        }
      )
      assert.equal(response.status, 200)
      assert.deepEqual(seen, [{ aborted: false }], "a slot wait must not consume the request's timeout")
      assert.deepEqual(outcomes, ["response"])
    } finally {
      http.restore()
    }
  })

  it("the timeout still applies to the request itself: a held reply past 200 ms ends as a timeout error, reported to after()", async () => {
    stub.plan({ kind: "hold" })
    const outcomes: string[] = []
    const error = await rejection(() =>
      fetchWithRetry(
        `${stub.url}/chat/completions`,
        { method: "POST", body: "{}" },
        { source: "slot", timeoutMs: 200, policy: { maxAttempts: 1 }, gate: { before: async () => {}, after: async (_a, o) => void outcomes.push(o.kind), more: () => false } }
      )
    )
    assert.ok(error instanceof ExternalCallError && error.kind === "timeout", String(error))
    assert.deepEqual(outcomes, ["error"])
  })
})

describe("A6: no reservation is leaked by a failing statement between reserve and the request", () => {
  /** Throw once from the nth statement that mentions the ledger. */
  const failLedgerStatement = (nth: number) => {
    let n = 0
    world.hook.before = async (statement) => {
      if (!/spend_reservations/i.test(statement)) return
      if (++n === nth) {
        world.hook.before = null
        throw new Error("database went away")
      }
    }
  }

  it("dispatch throws: the reservation is released, in_flight is back to 0, nothing is sent", async () => {
    const runId = await makeRun(db)
    failLedgerStatement(2)
    const error = await rejection(() => call(runId)).finally(() => {
      world.hook.before = null
    })
    assert.ok(!(error instanceof RunStoppedError), "a database failure is a failure, not a stop")
    assert.equal(stub.requests.length, 0)
    const rows = await reservationsOf(db, runId)
    assert.deepEqual(rows.map((r) => r.state), ["released"])
    assert.deepEqual(await counters(db, runId), ZERO)
  })

  it("settle throws once: the second try settles, and the counters are exact", async () => {
    stub.plan({ kind: "reply", usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } })
    const runId = await makeRun(db)
    failLedgerStatement(3)
    assert.equal(await call(runId), "ok")
    world.hook.before = null
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.state, "settled")
    assert.equal(row.basis, "measured")
    assert.deepEqual(await counters(db, runId), { ...ZERO, spent_microusd: 360, tokens: 150 })
    assert.equal(stub.requests.length, 1)
  })
})

describe("A12: usage is trusted only when it is plausible; anything else is charged at the reservation", () => {
  const bad: [string, unknown][] = [
    ["a negative prompt count", { prompt_tokens: -1e6, completion_tokens: 10, total_tokens: 10 }],
    ["an enormous count", { prompt_tokens: 1e300, completion_tokens: 10, total_tokens: 1e300 }],
    ["all zero", { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }],
    ["strings that are not numbers", { prompt_tokens: "NaN", completion_tokens: "abc", total_tokens: "NaN" }],
    ["a fractional count", { prompt_tokens: 1.5, completion_tokens: 2, total_tokens: 3.5 }],
    ["an empty object", {}],
    ["a negative total only", { total_tokens: -5 }],
    ["an unsafe prompt count beside a small total", { prompt_tokens: 1e300, completion_tokens: 1, total_tokens: 5 }],
    ["a fractional prompt count beside a small total", { prompt_tokens: 1.5, completion_tokens: 1, total_tokens: 3 }],
    ["two safe counts whose derived sum is unsafe, with no total", { prompt_tokens: Number.MAX_SAFE_INTEGER, completion_tokens: Number.MAX_SAFE_INTEGER }],
  ]
  for (const [name, usage] of bad) {
    it(`${name}: settled estimate_unconfirmed at the reservation, in_flight back to 0, the call still returns its reply`, async () => {
      stub.plan({ kind: "reply", content: "text", usage: usage as never })
      const runId = await makeRun(db)
      assert.equal(await call(runId), "text")
      const [row] = await reservationsOf(db, runId)
      assert.equal(row.state, "settled", "never left dispatched")
      assert.equal(row.basis, "estimate_unconfirmed")
      assert.equal(row.actual_microusd, row.estimate_microusd)
      assert.equal(row.actual_tokens, row.estimate_tokens)
      assert.equal((await counters(db, runId)).in_flight, 0)
      assert.equal((await runRow(db, runId)).stop_reason, null, "an implausible usage is not an overrun")
    })
  }

  for (const [name, usage] of [
    ["a total-only 5e9", { total_tokens: 5e9 }],
    ["3e9 prompt + 1 completion", { prompt_tokens: 3e9, completion_tokens: 1 }],
  ] as const) {
    it(`${name}: safe integers above 2^31 are settled measured at the 400,000,000-token record clamp, an overrun is recorded and the run is stopped (never left dispatched)`, async () => {
      stub.plan({ kind: "reply", usage })
      const runId = await makeRun(db)
      await settled(call(runId))
      const [row] = await reservationsOf(db, runId)
      assert.equal(row.state, "settled")
      assert.equal(row.basis, "measured")
      assert.equal(row.actual_tokens, 400_000_000)
      assert.equal(row.overrun, true)
      assert.equal((await counters(db, runId)).in_flight, 0)
      assert.equal((await runRow(db, runId)).stop_reason, "overrun")
    })
  }

  it("a non-JSON 200 body: the call fails (bad_response) and the attempt is charged at the reservation, never left dispatched", async () => {
    stub.plan({ kind: "status", status: 200, body: "this is not json" })
    const runId = await makeRun(db)
    const error = await rejection(() => call(runId))
    assert.ok(error instanceof ExternalCallError && error.kind === "bad_response", String(error))
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.state, "settled")
    assert.equal(row.basis, "estimate_unconfirmed")
    assert.equal((await counters(db, runId)).in_flight, 0)
  })

  it("a total-only usage is charged at the OUTPUT rate (the upper bound): 1,000 tokens on glm-5.3 is 4,400 µUSD", async () => {
    stub.plan({ kind: "reply", usage: { total_tokens: 1_000 } })
    const runId = await makeRun(db)
    await call(runId)
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.basis, "measured")
    assert.equal(row.actual_tokens, 1_000)
    assert.equal(row.actual_microusd, 4_400)
  })

  it("a prompt/completion pair is charged at each one's own rate: 100 in, 50 out is 360 µUSD (not the output rate for all 150)", async () => {
    stub.plan({ kind: "reply", usage: { prompt_tokens: 100, completion_tokens: 50 } })
    const runId = await makeRun(db)
    await call(runId)
    const [row] = await reservationsOf(db, runId)
    assert.equal(row.basis, "measured")
    assert.equal(row.actual_microusd, 360)
    assert.equal(row.actual_tokens, 150)
  })
})

describe("B8: the re-ask obeys the per-call caps", () => {
  const unusable = { kind: "reply", content: "not json", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } } as const

  it("a dropped connection (a charged attempt) then an unusable reply: no structured re-ask, because that would be a third charged attempt", async () => {
    const random = Math.random
    Math.random = () => 0
    try {
      stub.plan({ kind: "drop" }, unusable, unusable)
      const runId = await makeRun(db)
      const error = await rejection(() => inRun(runId, () => queryLLMStructured(SYS, USR, ProteinListSchema, "ProteinList")))
      assert.ok(error instanceof LLMOutputError, String(error))
      assert.equal(stub.requests.length, 2, "2 charged attempts and no more")
      assert.deepEqual((await reservationsOf(db, runId)).map((r) => r.basis), ["estimate_unconfirmed", "measured"])
    } finally {
      Math.random = random
    }
  })

  it("three 503s then an unusable reply: no re-ask, because that would be a fifth HTTP attempt", async () => {
    const random = Math.random
    Math.random = () => 0
    try {
      stub.plan({ kind: "status", status: 503 }, { kind: "status", status: 503 }, { kind: "status", status: 503 }, unusable, unusable)
      const runId = await makeRun(db)
      const error = await rejection(() => inRun(runId, () => queryLLMStructured(SYS, USR, ProteinListSchema, "ProteinList")))
      assert.ok(error instanceof LLMOutputError, String(error))
      assert.equal(stub.requests.length, 4)
    } finally {
      Math.random = random
    }
  })
})

describe("B7: a finished call leaves no cancel watcher polling the database", () => {
  it("after a success, an error and an abort, and after an Exa search, no statement is issued for 2.5 s (the watcher polls every CANCEL_POLL_MS)", async () => {
    const runId = await makeRun(db)
    stub.plan({ kind: "reply" }, { kind: "status", status: 400 }, { kind: "hold" })
    await call(runId)
    await rejection(() => call(runId))
    const aborting = settled(call(runId))
    await stub.waitForRequests(3)
    await cancelRun(db, OWNER, runId)
    await aborting
    process.env.EXA_API_KEY = "exa-test-key"
    const http = mockFetch({ "api.exa.ai": res(200, { results: [] }) })
    const exaRun = await makeRun(db)
    try {
      await inRun(exaRun, () => webSearch("q", 10))
    } finally {
      http.restore()
      delete process.env.EXA_API_KEY
    }
    const before = world.counter.calls
    await sleep(2_500)
    assert.equal(world.counter.calls, before, "a watcher still polling after its call ended")
  })
})
