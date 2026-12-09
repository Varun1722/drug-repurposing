// The per-run LLM token budget (lib/llm.ts with checkRunTokens / chargeRunTokens in lib/runs.ts)
// against a real Postgres with the real migrations. The provider is a fetch stub: no key, no network.

import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"
import { eq } from "drizzle-orm"

import { getDb, setDb, type Db } from "../lib/db"
import { runs } from "../lib/db-schema"
import { queryLLM, queryLLMStructured } from "../lib/llm"
import { ProteinListSchema } from "../lib/llm-schemas"
import { setRunContext, traced } from "../lib/observability"
import { errorPayload, RunBudgetError } from "../lib/retry"
import { maxTokensPerRun } from "../lib/runs"
import { mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

const reply = (usage: Record<string, number>, content = "hello") =>
  res(200, { choices: [{ finish_reason: "stop", message: { content } }], usage })

/** Run `fn` the way a route does after claimRunCall: inside a traced request with the run in context. */
async function inRun<T>(runId: string, fn: () => Promise<T>): Promise<T> {
  let out: T | undefined
  await traced("test", async () => {
    setRunContext("user_test", runId)
    out = await fn()
    return new Response(null)
  })()
  return out as T
}

describe("per-run token budget", () => {
  let run: { runId: string; close: () => Promise<void> }
  let db: Db
  let fetchMock: { calls: unknown[]; restore: () => void } | undefined

  beforeEach(async () => {
    process.env.OPENAI_API_KEY = "test-key"
    delete process.env.DATABASE_URL
    delete process.env.MAX_TOKENS_PER_RUN
    run = await testRun()
    db = getDb()
  })
  afterEach(async () => {
    fetchMock?.restore()
    fetchMock = undefined
    await run.close()
  })

  const spent = async () => (await db.select({ tokens: runs.tokens }).from(runs).where(eq(runs.id, run.runId)))[0].tokens
  const setSpent = (tokens: number) => db.update(runs).set({ tokens }).where(eq(runs.id, run.runId))

  it("charges a call within budget its total tokens, adding to what the run spent", async () => {
    fetchMock = mockFetch({ "": [reply({ total_tokens: 1_234 }), reply({ prompt_tokens: 100, completion_tokens: 50 })] })
    assert.equal(await inRun(run.runId, () => queryLLM("sys", "usr")), "hello")
    assert.equal(await spent(), 1_234)
    await inRun(run.runId, () => queryLLM("sys", "usr"))
    assert.equal(await spent(), 1_384, "falls back to prompt + completion")
  })

  it("refuses a run at its budget before calling the provider, and nothing retries the refusal", async () => {
    await setSpent(maxTokensPerRun())
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    const error = await inRun(run.runId, () =>
      queryLLMStructured("sys", "usr", ProteinListSchema, "ProteinList").then(
        () => assert.fail("expected a refusal"),
        (e: unknown) => e
      )
    )
    assert.ok(error instanceof RunBudgetError, String(error))
    assert.equal(fetchMock.calls.length, 0, "the provider must not be called, not even by the structured re-ask")
    assert.equal(await spent(), maxTokensPerRun())
    const { status, body } = errorPayload(error)
    assert.equal(status, 429)
    assert.match(body.error, /used all .* LLM tokens/)
  })

  it("refuses with 503 when run storage is unavailable, without calling the provider", async () => {
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    setDb(null)
    const error = await inRun(run.runId, () => queryLLM("sys", "usr").then(() => undefined, (e: unknown) => e))
    setDb(db)
    assert.ok(error instanceof RunBudgetError, String(error))
    assert.equal(errorPayload(error).status, 503)
    assert.equal(fetchMock.calls.length, 0)
  })

  it("still returns the reply when the charge write fails", async () => {
    fetchMock = mockFetch({
      "": () => {
        // The precheck has read the run; the database goes away before the charge is written.
        setDb(null)
        return reply({ total_tokens: 500 }, "kept")
      },
    })
    const answer = await inRun(run.runId, () => queryLLM("sys", "usr"))
    setDb(db)
    assert.equal(answer, "kept")
    assert.equal(await spent(), 0)
  })

  it("does not budget a call with no run in context", async () => {
    await setSpent(maxTokensPerRun())
    fetchMock = mockFetch({ "": reply({ total_tokens: 10 }) })
    assert.equal(await queryLLM("sys", "usr"), "hello")
    assert.equal(await spent(), maxTokensPerRun())
  })
})
