// GLM (Z.ai) as the LLM provider: which provider and endpoint a call uses (lib/llm-provider.ts),
// and how a call is built and its reply read when LLM_PROVIDER=glm (lib/llm.ts, lib/retry.ts).
// fetch is mocked: no API key, no network. Facts about GLM's API (endpoint, JSON mode only, error
// codes, finish reasons) come from docs.z.ai.

import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"

import { ProteinListSchema } from "../lib/llm-schemas"
import { LLMOutputError, queryLLM, queryLLMStructured } from "../lib/llm"
import { llmModel, llmProvider, providerConfig } from "../lib/llm-provider"
import { classifyStatus, ExternalCallError } from "../lib/retry"
import { instantTimers, mockFetch, res } from "./_fetch"

const GLM_URL = "https://api.z.ai/api/paas/v4/chat/completions"

describe("provider config", () => {
  it("defaults to OpenAI with strict json_schema and a reasoning effort", () => {
    const c = providerConfig({ OPENAI_API_KEY: "k" })
    assert.equal(c.provider, "openai")
    assert.equal(c.url, "https://api.openai.com/v1/chat/completions")
    assert.equal(c.model, "gpt-5.6-terra")
    // 008c: the output cap is explicit per provider (the model's own maximum, which the spend gate's reservation assumes)
    assert.deepEqual(c.params, { reasoning_effort: "medium", max_completion_tokens: 128_000 })
    assert.equal(c.structured, "json_schema")
  })

  it("LLM_PROVIDER=glm uses the Z.ai endpoint, glm-5.3, JSON mode, the explicit 128,000-token output cap and no reasoning setting", () => {
    const c = providerConfig({ LLM_PROVIDER: "glm", GLM_API_KEY: "g" })
    assert.equal(c.provider, "glm")
    assert.equal(c.url, GLM_URL)
    assert.equal(c.apiKey, "g")
    assert.equal(c.model, "glm-5.3")
    assert.deepEqual(c.params, { max_tokens: 128_000 })
    assert.equal(c.structured, "json_object")
  })

  it("takes the GLM model, base URL and reasoning effort from the environment", () => {
    const c = providerConfig({
      LLM_PROVIDER: " GLM ",
      GLM_API_KEY: "g",
      GLM_MODEL: "glm-5.2",
      GLM_BASE_URL: "https://open.bigmodel.cn/api/paas/v4/",
      GLM_REASONING_EFFORT: "high",
    })
    assert.equal(c.url, "https://open.bigmodel.cn/api/paas/v4/chat/completions")
    assert.equal(c.model, "glm-5.2")
    assert.deepEqual(c.params, { reasoning_effort: "high", max_tokens: 128_000 })
  })

  it("rejects an unknown provider and a missing key for the chosen one", () => {
    assert.throws(() => llmProvider({ LLM_PROVIDER: "claude" }), /must be "openai" or "glm"/)
    assert.throws(() => providerConfig({ LLM_PROVIDER: "glm", OPENAI_API_KEY: "k" }), /GLM_API_KEY not set/)
    assert.throws(() => providerConfig({ GLM_API_KEY: "g" }), /OPENAI_API_KEY not set/)
  })

  it("names the model without needing a key", () => {
    assert.equal(llmModel({}), "gpt-5.6-terra")
    assert.equal(llmModel({ OPENAI_MODEL: "gpt-x" }), "gpt-x")
    assert.equal(llmModel({ LLM_PROVIDER: "glm" }), "glm-5.3")
    assert.equal(llmModel({ LLM_PROVIDER: "glm", GLM_MODEL: "glm-4.6", OPENAI_MODEL: "gpt-x" }), "glm-4.6")
  })
})

describe("429 classification", () => {
  it("treats GLM balance and quota codes as quota, string or number", () => {
    for (const code of ["1113", 1113, "1308", 1310, "1316", 1321]) {
      assert.deepEqual(classifyStatus(429, JSON.stringify({ error: { code, message: "x" } })), { kind: "quota", retryable: false }, String(code))
    }
  })

  it("keeps GLM rate-limit and overload codes retryable", () => {
    for (const code of ["1302", "1305"]) {
      assert.deepEqual(classifyStatus(429, JSON.stringify({ error: { code, message: "x" } })), { kind: "rate_limited", retryable: true }, code)
    }
  })

  it("does not read a number inside a non-JSON body as a billing code", () => {
    assert.equal(classifyStatus(429, "slow down, retry in 1113 ms").kind, "rate_limited")
    assert.equal(classifyStatus(429, "error: insufficient_quota").kind, "quota")
  })
})

describe("calls with LLM_PROVIDER=glm", () => {
  const saved = { p: process.env.LLM_PROVIDER, k: process.env.GLM_API_KEY, o: process.env.OPENAI_API_KEY }
  let fetchMock: ReturnType<typeof mockFetch>
  let timers: ReturnType<typeof instantTimers>

  beforeEach(() => {
    process.env.LLM_PROVIDER = "glm"
    process.env.GLM_API_KEY = "test-glm-key"
    delete process.env.OPENAI_API_KEY
    timers = instantTimers()
  })
  afterEach(() => {
    fetchMock?.restore()
    timers.restore()
    for (const [name, value] of [["LLM_PROVIDER", saved.p], ["GLM_API_KEY", saved.k], ["OPENAI_API_KEY", saved.o]] as const) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  const completion = (content: string | null, finish_reason = "stop") =>
    res(200, { choices: [{ finish_reason, message: { role: "assistant", content } }] })
  const bodyOf = (i: number) => JSON.parse(String(fetchMock.calls[i].init.body))
  const structured = () => queryLLMStructured("You extract proteins.", "usr", ProteinListSchema, "ProteinList")

  it("posts to the Z.ai endpoint with the GLM key, and sends no OpenAI-only parameter", async () => {
    fetchMock = mockFetch({ "api.z.ai": completion("hello") })
    assert.equal(await queryLLM("sys", "usr"), "hello")

    const call = fetchMock.calls[0]
    assert.equal(call.url, GLM_URL)
    assert.equal((call.init.headers as Record<string, string>).Authorization, "Bearer test-glm-key")
    const body = bodyOf(0)
    assert.equal(body.model, "glm-5.3")
    assert.deepEqual(body.messages, [
      { role: "system", content: "sys" },
      { role: "user", content: "usr" },
    ])
    for (const key of ["reasoning_effort", "response_format", "temperature", "max_completion_tokens"]) {
      assert.equal(key in body, false, key)
    }
    assert.equal(body.max_tokens, 128_000, "GLM's output cap is max_tokens, not the OpenAI-only max_completion_tokens")
  })

  it("sends reasoning_effort only when GLM_REASONING_EFFORT is set", async () => {
    process.env.GLM_REASONING_EFFORT = "high"
    try {
      fetchMock = mockFetch({ "api.z.ai": completion("ok") })
      await queryLLM("sys", "usr")
      assert.equal(bodyOf(0).reasoning_effort, "high")
    } finally {
      delete process.env.GLM_REASONING_EFFORT
    }
  })

  it("asks for JSON mode and puts the schema in the system prompt", async () => {
    fetchMock = mockFetch({ "api.z.ai": completion(JSON.stringify({ proteins: ["EGFR", "BRAF"] })) })
    assert.deepEqual(await structured(), { proteins: ["EGFR", "BRAF"] })

    const body = bodyOf(0)
    assert.deepEqual(body.response_format, { type: "json_object" })
    const system: string = body.messages[0].content
    assert.ok(system.startsWith("You extract proteins."))
    assert.ok(system.includes("JSON Schema (ProteinList)"))
    assert.ok(system.includes('"additionalProperties":false'))
    assert.equal(body.messages[1].content, "usr")
  })

  it("reads a reply wrapped in a code fence", async () => {
    fetchMock = mockFetch({ "api.z.ai": completion('```json\n{"proteins":["KRAS"]}\n```') })
    assert.deepEqual(await structured(), { proteins: ["KRAS"] })
  })

  it("maps GLM finish reasons to unusable-reply kinds, without asking again", async () => {
    const cases: Array<[string, string]> = [
      ["sensitive", "content_filter"],
      ["length", "truncated"],
      ["model_context_window_exceeded", "truncated"],
    ]
    for (const [finish, kind] of cases) {
      fetchMock = mockFetch({ "api.z.ai": completion('{"proteins":[', finish) })
      await assert.rejects(structured(), (e: unknown) => e instanceof LLMOutputError && e.kind === kind, finish)
      assert.equal(fetchMock.calls.length, 1, `${finish} is not repaired by asking again`)
      fetchMock.restore()
    }
  })

  it("asks once more when the reply is not valid JSON", async () => {
    fetchMock = mockFetch({
      "api.z.ai": [completion("Sure! Here are the proteins."), completion('{"proteins":["TP53"]}')],
    })
    assert.deepEqual(await structured(), { proteins: ["TP53"] })
    assert.equal(fetchMock.calls.length, 2)
    assert.ok(bodyOf(1).messages[1].content.includes("Your previous reply was rejected"))
  })

  it("fails with source glm, and does not retry when the balance or quota is used up", async () => {
    // Z.ai answers 429 for these, so the status alone cannot tell them from a rate limit.
    for (const code of ["1113", 1308]) {
      fetchMock = mockFetch({ "api.z.ai": res(429, { error: { code, message: "Insufficient balance or no resource package." } }) })
      await assert.rejects(
        queryLLM("s", "u"),
        (e: unknown) => e instanceof ExternalCallError && e.source === "glm" && e.kind === "quota" && !e.retryable,
        String(code)
      )
      assert.equal(fetchMock.calls.length, 1, `code ${code} is not retried`)
      fetchMock.restore()
    }
  })

  it("retries a GLM rate limit (code 1302) and returns the reply", async () => {
    fetchMock = mockFetch({
      "api.z.ai": [res(429, { error: { code: "1302", message: "Rate limit reached for requests" } }), completion("fine")],
    })
    assert.equal(await queryLLM("s", "u"), "fine")
    assert.equal(fetchMock.calls.length, 2)
  })

  it("says glm when the response has no choices", async () => {
    fetchMock = mockFetch({ "api.z.ai": res(200, { choices: [] }) })
    await assert.rejects(
      queryLLM("s", "u"),
      (e: unknown) => e instanceof ExternalCallError && e.source === "glm" && /glm: response had no choices/.test(e.message)
    )
  })

  it("fails before any request when the GLM key is missing", async () => {
    delete process.env.GLM_API_KEY
    fetchMock = mockFetch({ "api.z.ai": completion("x") })
    await assert.rejects(queryLLM("s", "u"), /GLM_API_KEY not set/)
    assert.equal(fetchMock.calls.length, 0)
  })
})
