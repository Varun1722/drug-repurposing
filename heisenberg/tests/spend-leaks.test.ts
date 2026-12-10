// 008c (13): nothing is logged or stored that should not be: no API key, no `Authorization` value and no prompt text
// in a log line, a reservation row, the run row or the partial result. The sweep is a function (`sweepForLeaks`)
// that REFUSES to pass when it saw no record, and its own tests show it failing once with a planted leak (the
// sweep that cannot fail is the sweep that proves nothing). The scenario then runs a mixed run through the real
// gate and a real stub provider (successes, a 503 and its retry, an unusable reply, a cancel that aborts a request,
// a budget refusal) and sweeps everything it left behind. Written from the contract without reading the implementation.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { sql } from "drizzle-orm"

import type { Db } from "../lib/db"
import { queryLLM, queryLLMStructured } from "../lib/llm"
import { ProteinListSchema } from "../lib/llm-schemas"
import { cancelRun, getRunBudget } from "../lib/spend"
import { startProviderStub, type ProviderStub } from "./_provider-stub"
import { rowsOf } from "./_stage1-results"
import {
  OWNER,
  PROMPT_SECRET,
  TEST_GLM_KEY,
  captureConsole,
  glmReservation,
  inRun,
  makeRun,
  newSpendDb,
  useStubProvider,
  type Captured,
  type SpendDb,
} from "./_spend"

/** What may never appear: the key itself, an Authorization header's value, and prompt text. */
export interface LeakRules {
  secrets: string[]
  patterns: RegExp[]
}

export interface Sweep {
  /** Records scanned (a log line, a stored row, a JSON document). */
  seen: number
  leaks: string[]
}

/** Scan every record for the rules; throws when it scanned nothing, so an empty sweep cannot pass. */
export function sweepForLeaks(records: string[], rules: LeakRules): Sweep {
  if (records.length === 0) throw new Error("sweep saw no record: it proves nothing")
  const leaks: string[] = []
  records.forEach((record, i) => {
    for (const secret of rules.secrets) if (record.includes(secret)) leaks.push(`record ${i} contains the secret ${secret.slice(0, 12)}…`)
    for (const pattern of rules.patterns) if (pattern.test(record)) leaks.push(`record ${i} matches ${pattern}`)
  })
  return { seen: records.length, leaks }
}

const RULES: LeakRules = {
  secrets: [TEST_GLM_KEY, PROMPT_SECRET],
  patterns: [/bearer\s+\S+/i, /authorization["']?\s*[:=]/i],
}

describe("the sweep itself: it fails on a planted leak and refuses to pass on nothing", () => {
  it("flags a log line that carries the key, an Authorization header, or a prompt's text", () => {
    const clean = sweepForLeaks(["[retry] glm POST http://x/chat/completions: server (HTTP 503) after 1 attempt(s)"], RULES)
    assert.deepEqual(clean, { seen: 1, leaks: [] })
    for (const planted of [
      `request failed with key ${TEST_GLM_KEY}`,
      "headers: Authorization: Bearer abc123",
      `{"authorization":"x"}`,
      `reservation for prompt ${PROMPT_SECRET} 7`,
    ]) {
      const out = sweepForLeaks(["fine", planted], RULES)
      assert.equal(out.seen, 2)
      assert.equal(out.leaks.length >= 1, true, planted)
      assert.match(out.leaks[0], /record 1/)
    }
  })

  it("a sweep over no records throws instead of passing", () => {
    assert.throws(() => sweepForLeaks([], RULES), /saw no record/)
  })
})

describe("the log and the stored data of a mixed run carry no key, no Authorization value and no prompt text", () => {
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
    log = captureConsole()
  })
  afterEach(() => {
    stub.release()
    log.restore()
    restoreEnv()
  })

  it("successes, a 503 and its retry, an unusable structured reply, an aborted request and a budget refusal, then every line and row", async () => {
    const runId = await makeRun(db)
    const random = Math.random
    Math.random = () => 0
    try {
      stub.plan(
        { kind: "reply", content: "fine", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        { kind: "status", status: 503, body: { error: { message: `upstream said Bearer sk-leak-test-not-ours` } } },
        { kind: "reply", content: "after retry", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        { kind: "reply", content: "not json", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        { kind: "reply", content: "still not json", usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        { kind: "hold" }
      )
      await inRun(runId, () => queryLLM("sys", `${PROMPT_SECRET} one`))
      await inRun(runId, () => queryLLM("sys", `${PROMPT_SECRET} two`))
      await inRun(runId, () => queryLLMStructured("sys", `${PROMPT_SECRET} three`, ProteinListSchema, "ProteinList")).catch(() => undefined)
      const inFlight = inRun(runId, () => queryLLM("sys", `${PROMPT_SECRET} four`)).catch((e: unknown) => e)
      await stub.waitForRequests(6)
      await cancelRun(db, OWNER, runId)
      await inFlight
      await inRun(runId, () => queryLLM("sys", `${PROMPT_SECRET} five`)).catch(() => undefined) // refused: cancelled
    } finally {
      Math.random = random
    }
    // a budget refusal on a second run, so the logs also hold that path
    const poor = await makeRun(db)
    process.env.MAX_TOKENS_PER_RUN = String(glmReservation("sys", `${PROMPT_SECRET} six`).tokens - 1)
    await inRun(poor, () => queryLLM("sys", `${PROMPT_SECRET} six`)).catch(() => undefined)

    const stored = [
      ...(await rowsOf<{ t: string }>(db, sql`select row_to_json(r)::text as t from runs r`)).map((r) => r.t),
      ...(await rowsOf<{ t: string }>(db, sql`select row_to_json(r)::text as t from spend_reservations r`)).map((r) => r.t),
      ...(await rowsOf<{ t: string }>(db, sql`select row_to_json(r)::text as t from stage_jobs r`)).map((r) => r.t),
      JSON.stringify(await getRunBudget(db, OWNER, runId)),
      JSON.stringify(await getRunBudget(db, OWNER, poor)),
    ]
    const logged = log.lines()
    assert.ok(logged.length > 0, "the run logged (the 503's retry warning at least)")
    assert.ok(stub.requests.length >= 6)
    const out = sweepForLeaks([...logged, ...stored], RULES)
    assert.ok(out.seen > logged.length, "the sweep saw stored rows as well as log lines")
    assert.deepEqual(out.leaks, [], "no key, Authorization value or prompt text anywhere the run left it")
    assert.ok(stored.some((r) => r.includes("estimate_unconfirmed")), "the aborted attempt is in what was swept")
  })
})
