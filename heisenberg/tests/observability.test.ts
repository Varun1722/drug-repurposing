// Tests for lib/observability.ts: what the app sends to Langfuse (read from an
// in-memory exporter, so these are the real spans) and how errors are grouped
// for Sentry. fetch is mocked: no API keys, no network.

import assert from "node:assert/strict"
import { after, afterEach, before, describe, it } from "node:test"
import { InMemorySpanExporter, SimpleSpanProcessor, type ReadableSpan } from "@opentelemetry/sdk-trace-base"

import { setDb } from "../lib/db"
import { DrugNameListSchema } from "../lib/llm-schemas"
import { LLMOutputError, queryPrompt, queryPromptStructured } from "../lib/llm"
import { registerLangfuse, sentryGrouping, setRunContext, traced, unregisterLangfuse } from "../lib/observability"
import { ExternalCallError } from "../lib/retry"
import { createRun } from "../lib/runs"
import { scrubEvent } from "../lib/sentry-options"
import { newTestDb } from "./_db"
import { mockFetch, res } from "./_fetch"

// 008c: a run in context passes the spend gate, so it is created through createRun and approved (the id is generated).
let RUN_ID = ""
const usage = { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160, completion_tokens_details: { reasoning_tokens: 30 } }
const reply = (content: string) => res(200, { choices: [{ finish_reason: "stop", message: { content } }], usage })
const classVars = { drug_class: "statins", proteins: "KRAS", exclude: "(none)" }

const named = (spans: ReadableSpan[], name: string) => spans.filter((s) => s.name === name)
const attr = (span: ReadableSpan, key: string) => span.attributes[key]
// Langfuse stores each metadata value as JSON.
const meta = (span: ReadableSpan, key: string) => {
  const raw = span.attributes[`langfuse.observation.metadata.${key}`]
  return raw === undefined ? undefined : JSON.parse(String(raw))
}

describe("Langfuse tracing", () => {
  const exporter = new InMemorySpanExporter()
  const savedKey = process.env.OPENAI_API_KEY
  // A run in context has its tokens checked and charged (lib/llm.ts), so that run must exist.
  let closeDb: () => Promise<void>

  before(async () => {
    process.env.OPENAI_API_KEY = "test-key"
    registerLangfuse(new SimpleSpanProcessor(exporter))
    const { db, close } = await newTestDb()
    closeDb = close
    setDb(db)
    RUN_ID = await createRun(db, "user_1", "test disease", undefined, { approve: true })
  })
  afterEach(() => exporter.reset())
  after(async () => {
    unregisterLangfuse()
    if (savedKey === undefined) delete process.env.OPENAI_API_KEY
    else process.env.OPENAI_API_KEY = savedKey
    setDb(null)
    await closeDb()
  })

  it("traces a route call: one trace, the prompt, and the OpenAI call with tokens, user and run", async () => {
    const http = mockFetch({ "api.openai.com": reply(JSON.stringify({ drug_names: ["atorvastatin"] })) })
    try {
      const handler = traced("expand", async () => {
        setRunContext("user_1", RUN_ID)
        await queryPromptStructured("analysis/class_expansion", classVars, DrugNameListSchema)
        return new Response("ok")
      })
      assert.equal((await handler()).status, 200)
    } finally {
      http.restore()
    }

    const spans = exporter.getFinishedSpans()
    const [root] = named(spans, "expand")
    const [prompt] = named(spans, "analysis/class_expansion")
    const [generation] = named(spans, "llm.chat")
    assert.ok(root && prompt && generation, `spans: ${spans.map((s) => s.name).join(", ")}`)

    // One trace, nested root > prompt > generation.
    assert.equal(new Set(spans.map((s) => s.spanContext().traceId)).size, 1)
    assert.equal(prompt.parentSpanContext?.spanId, root.spanContext().spanId)
    assert.equal(generation.parentSpanContext?.spanId, prompt.spanContext().spanId)

    // The run is the session, the Clerk id the user, on the root and on the call.
    for (const span of [root, generation]) {
      assert.equal(attr(span, "user.id"), "user_1")
      assert.equal(attr(span, "session.id"), RUN_ID)
    }
    assert.equal(attr(root, "langfuse.trace.name"), "expand")

    // The prompt span names the prompt file and its content hash.
    assert.equal(meta(prompt, "promptId"), "analysis/class_expansion")
    assert.match(String(meta(prompt, "promptHash")), /^[0-9a-f]{12}$/)

    // The generation carries model, messages, reply and token usage.
    assert.equal(attr(generation, "langfuse.observation.type"), "generation")
    assert.ok(attr(generation, "langfuse.observation.model.name"))
    assert.match(String(attr(generation, "langfuse.observation.input")), /statins/)
    assert.match(String(attr(generation, "langfuse.observation.output")), /atorvastatin/)
    assert.deepEqual(JSON.parse(String(attr(generation, "langfuse.observation.usage_details"))), {
      input: 120,
      output: 40,
      total: 160,
      output_reasoning: 30,
    })
  })

  it("an unusable reply that is asked for again shows as two calls, the first one failed", async () => {
    const http = mockFetch({
      "api.openai.com": [reply(JSON.stringify({ wrong: true })), reply(JSON.stringify({ drug_names: ["simvastatin"] }))],
    })
    try {
      const result = await queryPromptStructured("analysis/class_expansion", classVars, DrugNameListSchema)
      assert.deepEqual(result, { drug_names: ["simvastatin"] })
    } finally {
      http.restore()
    }

    const calls = named(exporter.getFinishedSpans(), "llm.chat").sort(
      (a, b) => Number(meta(a, "attempt")) - Number(meta(b, "attempt"))
    )
    assert.equal(calls.length, 2)
    assert.equal(attr(calls[0], "langfuse.observation.level"), "ERROR")
    assert.equal(meta(calls[0], "errorKind"), "schema_mismatch")
    // The rejected reply is kept, so you can see what the model actually said.
    assert.match(String(attr(calls[0], "langfuse.observation.output")), /wrong/)
    assert.equal(attr(calls[1], "langfuse.observation.level"), undefined)
  })

  it("an API failure marks the call failed with the dependency and kind", async () => {
    const http = mockFetch({ "api.openai.com": res(401, { error: { message: "bad key" } }) })
    try {
      await assert.rejects(queryPrompt("chat/answer", { context_block: "", question: "q" }), ExternalCallError)
    } finally {
      http.restore()
    }
    const [generation] = named(exporter.getFinishedSpans(), "llm.chat")
    assert.equal(attr(generation, "langfuse.observation.level"), "ERROR")
    assert.equal(meta(generation, "errorKind"), "openai:auth")
  })

  it("does nothing when Langfuse is not configured", async () => {
    unregisterLangfuse()
    const http = mockFetch({ "api.openai.com": reply("an answer") })
    try {
      const handler = traced("chat", async () => new Response(await queryPrompt("chat/answer", { context_block: "", question: "q" })))
      assert.equal(await (await handler()).text(), "an answer")
      assert.equal(exporter.getFinishedSpans().length, 0)
    } finally {
      http.restore()
      registerLangfuse(new SimpleSpanProcessor(exporter))
    }
  })

  it("a request refused before any model call (e.g. signed out) leaves no trace", async () => {
    const handler = traced("chat", async () => new Response("Sign in to continue.", { status: 401 }))
    assert.equal((await handler()).status, 401)
    assert.equal(exporter.getFinishedSpans().length, 0)
  })

  it("parallel prompts in one route share one trace and each nests its own call", async () => {
    const http = mockFetch({ "api.openai.com": reply(JSON.stringify({ drug_names: ["x"] })) })
    try {
      const handler = traced("expand", async () => {
        await Promise.all([1, 2].map(() => queryPromptStructured("analysis/class_expansion", classVars, DrugNameListSchema)))
        return new Response("ok")
      })
      await handler()
    } finally {
      http.restore()
    }
    const spans = exporter.getFinishedSpans()
    assert.equal(new Set(spans.map((s) => s.spanContext().traceId)).size, 1)
    const prompts = named(spans, "analysis/class_expansion").map((s) => s.spanContext().spanId)
    const parents = named(spans, "llm.chat").map((s) => s.parentSpanContext?.spanId)
    assert.equal(prompts.length, 2)
    assert.deepEqual([...parents].sort(), [...prompts].sort())
  })

  it("a route without model calls gets no trace", async () => {
    const handler = traced("dock-submit", async () => new Response("ok"), { llm: false })
    await handler()
    assert.equal(exporter.getFinishedSpans().length, 0)
  })
})

describe("Sentry grouping", () => {
  it("groups an external failure by dependency and kind, not by message", () => {
    const error = new ExternalCallError("openai", "rate_limited", "openai: HTTP 429 (attempt 4)", { status: 429 })
    assert.deepEqual(sentryGrouping("review", error), {
      tags: { where: "review", source: "openai", failure_kind: "rate_limited", http_status: "429" },
      fingerprint: ["external-call", "openai", "rate_limited"],
    })
  })

  it("groups an unusable LLM reply by where it happened and why", () => {
    const error = new LLMOutputError("truncated", "Reply was cut off")
    assert.deepEqual(sentryGrouping("drug-map", error), {
      tags: { where: "drug-map", failure_kind: "truncated" },
      fingerprint: ["llm-output", "drug-map", "truncated"],
    })
  })

  it("leaves any other error to Sentry's own grouping", () => {
    assert.deepEqual(sentryGrouping("runs.database", new Error("connection refused")), { tags: { where: "runs.database" } })
  })
})

describe("Sentry scrubbing", () => {
  it("hides keys in any error's message before the event is sent", () => {
    const event = scrubEvent({
      message: "failed with sk-proj-abc123def456",
      exception: { values: [{ value: "fetch https://eutils.ncbi.nlm.nih.gov/esearch.fcgi?term=x&api_key=0123456789abcdef failed" }] },
      breadcrumbs: [
        { message: "Authorization: Bearer abcdef123456" },
        { category: "fetch", data: { url: "https://eutils.ncbi.nlm.nih.gov/efetch.fcgi?id=1&api_key=fedcba9876543210&email=me@example.org" } },
      ],
      request: { query_string: "api_key=aaaabbbbccccdddd" },
      extra: { nested: [{ note: "rk-live-zzzzzz999" }] },
    })
    const sent = JSON.stringify(event)
    const secrets = ["sk-proj-abc123def456", "0123456789abcdef", "abcdef123456", "fedcba9876543210", "aaaabbbbccccdddd", "rk-live-zzzzzz999", "me@example.org"]
    for (const secret of secrets) assert.ok(!sent.includes(secret), sent)
    assert.match(sent, /\[redacted\]/)
  })
})
