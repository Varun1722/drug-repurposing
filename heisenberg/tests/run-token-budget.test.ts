// The per-run LLM token budget under 008c's spend gate (lib/llm.ts through lib/spend.ts), against a real Postgres with
// the real migrations. The provider is a fetch stub: no key, no network. This replaces 008b's read-before, charge-after
// check (`checkRunTokens` / `chargeRunTokens`, deleted with their `shortcut:`): that rule let a run pass its ceiling by
// every call in flight when it crossed, and a failed charge write left the run undercharged. The new rule reserves
// before the request leaves, so the ceiling is a bound; the parallel and overshoot cases are in spend-llm.test.ts.

import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"

import { llmReservation } from "../lib/estimates"
import { queryLLM, queryLLMStructured } from "../lib/llm"
import { ProteinListSchema } from "../lib/llm-schemas"
import { RunBudgetError, RunStoppedError, errorPayload } from "../lib/retry"
import { setDb } from "../lib/db"
import { mockFetch, res } from "./_fetch"
import { counters, exec, inRun, newSpendWorld, rejection, reservationsOf, runRow, type SpendWorld } from "./_spend"

const reply = (usage: Record<string, number>, content = "hello") =>
  res(200, { choices: [{ finish_reason: "stop", message: { content } }], usage })

/** One OpenAI attempt of queryLLM("sys", "usr"): the contract's reservation over the bytes of the whole request body. */
const reservation = () =>
  llmReservation(
    "openai",
    "gpt-5.6-terra",
    Buffer.byteLength(
      JSON.stringify({
        model: "gpt-5.6-terra",
        messages: [{ role: "system", content: "sys" }, { role: "user", content: "usr" }],
        reasoning_effort: "medium",
        max_completion_tokens: 128_000,
      })
    )
  )

describe("per-run token budget", () => {
  let w: SpendWorld
  let fetchMock: ReturnType<typeof mockFetch> | undefined

  beforeEach(async () => {
    process.env.OPENAI_API_KEY = "test-key"
    delete process.env.LLM_PROVIDER
    delete process.env.DATABASE_URL
    delete process.env.MAX_TOKENS_PER_RUN
    w = await newSpendWorld()
  })
  afterEach(async () => {
    fetchMock?.restore()
    fetchMock = undefined
    delete process.env.MAX_TOKENS_PER_RUN
    await w.close()
  })

  const spent = async () => (await runRow(w.db, w.runId)).tokens as number

  it("charges a call its total tokens, adding to what the run spent (written only by the ledger)", async () => {
    fetchMock = mockFetch({ "": [reply({ total_tokens: 1_234 }), reply({ prompt_tokens: 100, completion_tokens: 50 })] })
    assert.equal(await inRun(w.runId, () => queryLLM("sys", "usr")), "hello")
    assert.equal(await spent(), 1_234)
    await inRun(w.runId, () => queryLLM("sys", "usr"))
    assert.equal(await spent(), 1_384, "falls back to prompt + completion")
  })

  it("refuses a call whose reservation does not fit the room left, before calling the provider: a stop (429 budget_exhausted), never retried or re-asked", async () => {
    process.env.MAX_TOKENS_PER_RUN = String(reservation().tokens - 1)
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    const error = await rejection(() => inRun(w.runId, () => queryLLMStructured("sys", "usr", ProteinListSchema, "ProteinList")))
    assert.ok(error instanceof RunStoppedError, String(error))
    assert.equal(fetchMock.calls.length, 0, "the provider must not be called, not even by the structured re-ask")
    assert.equal(await spent(), 0)
    const { status, body } = errorPayload(error)
    assert.equal(status, 429)
    assert.equal((body as Record<string, unknown>).reason, "budget_exhausted")
  })

  it("the room is spent + reserved + this reservation: a call that fits runs, the next does not, and a lowered MAX_TOKENS_PER_RUN is the ceiling", async () => {
    process.env.MAX_TOKENS_PER_RUN = String(reservation().tokens + 50)
    fetchMock = mockFetch({ "": reply({ total_tokens: 90 }) })
    await inRun(w.runId, () => queryLLM("sys", "usr"))
    assert.equal(await spent(), 90)
    // 90 spent + one more reservation is 40 over the ceiling: no room
    assert.ok((await rejection(() => inRun(w.runId, () => queryLLM("sys", "usr")))) instanceof RunStoppedError)
    assert.equal(fetchMock.calls.length, 1)
  })

  it("a variable above the pinned 1,000,000 does not raise the ceiling", async () => {
    process.env.MAX_TOKENS_PER_RUN = "50000000"
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    await exec(w.db, `update runs set tokens = 990000 where id = '${w.runId}'`)
    assert.ok((await rejection(() => inRun(w.runId, () => queryLLM("sys", "usr")))) instanceof RunStoppedError, "990,000 spent leaves less than one reservation under 1,000,000")
    assert.equal(fetchMock.calls.length, 0)
  })

  it("refuses with 503 when run storage is unavailable, without calling the provider (a failure, not a stop)", async () => {
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    setDb(null)
    const error = await rejection(() => inRun(w.runId, () => queryLLM("sys", "usr")))
    assert.ok(error instanceof RunBudgetError, String(error))
    assert.equal(errorPayload(error).status, 503)
    assert.equal(fetchMock.calls.length, 0)
  })

  it("a reply that carries no usage is charged at its reservation (the upper bound), never 0", async () => {
    fetchMock = mockFetch({ "": res(200, { choices: [{ finish_reason: "stop", message: { content: "hello" } }] }) })
    await inRun(w.runId, () => queryLLM("sys", "usr"))
    assert.equal(await spent(), reservation().tokens)
    assert.equal((await reservationsOf(w.db, w.runId))[0].basis, "estimate_unconfirmed")
    assert.equal((await counters(w.db, w.runId)).reserved_tokens, 0)
  })

  it("does not budget a call with no run in context", async () => {
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    assert.equal(await queryLLM("sys", "usr"), "hello")
    assert.equal(await spent(), 0)
    assert.equal((await reservationsOf(w.db, w.runId)).length, 0)
  })
})
