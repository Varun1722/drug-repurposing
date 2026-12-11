// LLM client for every model call in the app. Live web search is handled separately via lib/exa.ts.
//
// The provider (OpenAI or GLM) is chosen by LLM_PROVIDER; see lib/llm-provider.ts. Both are called
// through the OpenAI chat-completions protocol, so there is one request path here.
//
// Two entry points:
//   queryLLM            free-text completions (prose, markdown sections)
//   queryLLMStructured  schema-constrained completions (OpenAI Structured Outputs; JSON mode on GLM)
// and the same two driven by a prompts/*.prompt file:
//   queryPrompt            render the prompt file, then queryLLM
//   queryPromptStructured  render the prompt file, then queryLLMStructured
// Prefer the *Prompt helpers: prompt text lives in prompts/, not in routes.
//
// Failure handling (see lib/retry.ts): transient API failures (429/5xx,
// timeouts, dropped connections) are retried with backoff and, if they persist,
// throw ExternalCallError. An unusable *reply* throws LLMOutputError; an empty
// or malformed one is asked for once more first. Every HTTP attempt of a call made for a run passes the spend
// gate (lib/spend.ts: reserve, dispatch, request, settle); a cancel or a limit throws RunStoppedError, a busy
// slot or unreachable run storage RunBudgetError; nothing retries either. A call makes at most
// ATTEMPTS_PER_CALL_MAX attempts and CHARGED_ATTEMPTS_PER_CALL_MAX charged ones (lib/estimates.ts).

import { z } from "zod/v4"
import { SCHEMAS } from "./llm-schemas"
import { judgeParams, judgeProviderConfig, llmProvider, providerConfig, type ProviderConfig } from "./llm-provider"
import { currentRunId, observe, observeGeneration, type GenerationResult } from "./observability"
import { PromptError, renderPrompt, type PromptValue } from "./prompts"
import {
  ATTEMPTS_PER_CALL_MAX,
  CHARGED_ATTEMPTS_PER_CALL_MAX,
  CONCURRENCY_WAIT_MS_MAX,
  llmCostMicrousd,
  llmReservation,
} from "./estimates"
import { compactError, ExternalCallError, fetchWithRetry, type RetryPolicy } from "./retry"
import { currentStep } from "./observability"
import { gateDb, openPaidCall, type CallBudget, type SettleOutcome } from "./spend"
import { toStrictJsonSchema } from "./strict-schema"

interface ChatChoice {
  finish_reason?: string | null
  message?: { content?: string | null; refusal?: string | null }
}

/**
 * Time budget for one call, covering every retry. A route's `maxDuration`
 * bounds what it can spend: pass a smaller `maxTotalMs` from a 60s route so a
 * stuck call fails with a clean error instead of the platform killing the
 * request. The default fits the longer (180-300s) routes.
 */
export interface LLMCallOptions {
  maxTotalMs?: number
}

const LLM_POLICY: RetryPolicy = {
  maxAttempts: ATTEMPTS_PER_CALL_MAX,
  baseDelayMs: 1_000,
  maxDelayMs: 15_000,
  maxTotalMs: 150_000,
  maxRetryAfterMs: 20_000,
}

/** The largest actual one settlement records (µUSD or tokens): four attempts at it still fit the run row's 32-bit counters, so a lying provider cannot make the settle statement overflow and leave money unrecorded. */
const MEASURED_RECORD_MAX = 400_000_000

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0

/**
 * What a reply that was billed costs, measured from its `usage`: its total tokens and the µUSD at the model's rates
 * (a total with no split is charged at the output rate, the dearer one, so it is an upper bound). `usage` is trusted
 * only when every token field it carries is a non-negative safe integer and the total is at least 1 (a reply that
 * bills tokens never says 0); anything else may still have been billed, so it is settled at the reservation.
 */
function measuredCharge(provider: "openai" | "glm", model: string, usage: unknown): SettleOutcome {
  const u: Record<string, unknown> = typeof usage === "object" && usage !== null ? { ...usage } : {}
  const fields = [u.prompt_tokens, u.completion_tokens, u.total_tokens].filter((v) => v !== undefined && v !== null)
  if (!fields.every(isCount)) return { basis: "estimate_unconfirmed" }
  const { prompt_tokens: prompt, completion_tokens: completion, total_tokens: total } = u
  const split = isCount(prompt) && isCount(completion)
  const tokens = isCount(total) ? total : split ? prompt + completion : undefined
  if (tokens === undefined || tokens < 1 || !Number.isSafeInteger(tokens)) return { basis: "estimate_unconfirmed" }
  const microusd = split ? llmCostMicrousd(provider, model, prompt, completion) : llmCostMicrousd(provider, model, 0, tokens)
  return { basis: "measured", microusd: Math.min(microusd, MEASURED_RECORD_MAX), tokens: Math.min(tokens, MEASURED_RECORD_MAX) }
}

/** The JSON body of one chat completion: what is sent, and what the spend gate measures against INPUT_BYTES_MAX. */
export function chatRequestBody(model: string, params: ProviderConfig["params"], systemPrompt: string, userPrompt: string, extra: Record<string, unknown>): string {
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ]
  return JSON.stringify({ model, messages, ...params, ...extra })
}

/**
 * One chat completion, traced as a Langfuse generation (model, messages,
 * reply, token usage). `read` turns the reply into the caller's result; it
 * runs inside the trace, so a reply it rejects shows up as a failed generation.
 */
async function postChatCompletion<T>(
  config: ProviderConfig,
  extra: Record<string, unknown>,
  systemPrompt: string,
  userPrompt: string,
  options: LLMCallOptions,
  read: (choice: ChatChoice, usage: unknown) => T,
  metadata: Record<string, unknown>,
  budget: CallBudget
): Promise<T> {
  const { provider, url, apiKey, model, params } = config
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ]
  // The whole request body, so a large response_format schema is counted: its bytes are input tokens too.
  // No custom temperature — some models (e.g. gpt-5.6-terra) only support the default (1) and reject any other value.
  // `params` is the reasoning setting and the output cap (OUTPUT_TOKENS_MAX, the model's own maximum: hidden reasoning
  // counts toward it, so a smaller cap once ended a call with no reply, finish_reason "length"). The cap bounds one
  // attempt's cost, which the spend gate reserves up front.
  const requestBody = chatRequestBody(model, params, systemPrompt, userPrompt, extra)
  // No run in context (scripts, tests, a route that has not claimed a run): no spend gate applies.
  const runId = currentRunId()
  const paid = runId ? openGate(runId, provider, model, Buffer.byteLength(requestBody), options, budget) : undefined

  return observeGeneration(
    { model, input: messages, modelParameters: params, metadata: { provider, ...metadata } },
    async (generation) => {
      // A chat completion has no side effects, so repeating it is safe.
      try {
        const res = await fetchWithRetry(
          url,
          {
            method: "POST",
            signal: paid?.signal,
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: requestBody,
          },
          {
            source: provider,
            gate: paid?.gate,
            policy: {
              ...LLM_POLICY,
              maxAttempts: Math.max(1, ATTEMPTS_PER_CALL_MAX - budget.attempts),
              ...(options.maxTotalMs ? { maxTotalMs: options.maxTotalMs } : {}),
            },
          }
        )

        let data: { choices?: ChatChoice[]; usage?: GenerationResult["usage"] }
        try {
          data = await res.json()
        } catch {
          throw new ExternalCallError(provider, "bad_response", `${provider}: response was not valid JSON`)
        }
        // The attempt was settled (measured from usage) before the reply is checked: an unusable reply was still paid for.
        const choice = data.choices?.[0]
        if (!choice) {
          throw new ExternalCallError(provider, "bad_response", `${provider}: response had no choices[0]`)
        }
        generation.record({
          output: choice.message?.content ?? choice.message?.refusal ?? null,
          usage: data.usage,
          finishReason: choice.finish_reason,
        })
        return read(choice, data.usage)
      } finally {
        paid?.close()
      }
    }
  )
}

/** The spend gate for one call: its reservation is the worst case of one attempt, and the wait for a slot stays inside the call's time. */
function openGate(
  runId: string,
  provider: "openai" | "glm",
  model: string,
  requestBytes: number,
  options: LLMCallOptions,
  budget: CallBudget
) {
  // A request over INPUT_BYTES_MAX throws prompt_too_large here, before any attempt.
  const reservation = llmReservation(provider, model, requestBytes)
  return openPaidCall({
    db: gateDb(),
    runId,
    kind: "llm",
    step: currentStep(),
    microusd: reservation.microusd,
    tokens: reservation.tokens,
    waitMs: Math.min(CONCURRENCY_WAIT_MS_MAX, options.maxTotalMs ?? LLM_POLICY.maxTotalMs),
    budget,
    settleReply: async (response) => measuredCharge(provider, model, ((await response.clone().json()) as { usage?: unknown } | null)?.usage),
  })
}

export async function queryLLM(
  systemPrompt: string,
  userPrompt: string,
  options: LLMCallOptions = {}
): Promise<string> {
  return postChatCompletion(providerConfig(), {}, systemPrompt, userPrompt, options, (choice) => choice.message?.content ?? "", {}, { attempts: 0, charged: 0 })
}

export type LLMOutputErrorKind =
  | "refusal"
  | "truncated"
  | "content_filter"
  | "empty"
  | "invalid_json"
  | "schema_mismatch"

/**
 * The API call succeeded but the reply is not a usable structured result.
 * OpenAI's strict mode guarantees schema-valid JSON for a normal completion, so
 * there these only occur when the model refused, ran out of tokens, was
 * content-filtered, or returned values that fail our own (stricter) Zod
 * validation. GLM's JSON mode guarantees JSON but not the schema, so
 * `invalid_json` and `schema_mismatch` are more likely there. Callers decide
 * the fallback; they should record `kind` instead of failing silently.
 */
export class LLMOutputError extends Error {
  /** How many replies were tried (an empty/malformed one is asked for again once). */
  attempts: number

  constructor(
    readonly kind: LLMOutputErrorKind,
    message: string,
    attempts = 1
  ) {
    super(message)
    this.name = "LLMOutputError"
    this.attempts = attempts
  }
}

const jsonSchemaCache = new WeakMap<z.ZodType, Record<string, unknown>>()

function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  let jsonSchema = jsonSchemaCache.get(schema)
  if (!jsonSchema) {
    jsonSchema = toStrictJsonSchema(schema)
    jsonSchemaCache.set(schema, jsonSchema)
  }
  return jsonSchema
}

// Kinds where asking again can help: the reply was empty or malformed, which a
// fresh sample usually fixes. A refusal, a content-filter stop or a truncated
// reply would just come back the same way.
const REPAIRABLE: ReadonlySet<LLMOutputErrorKind> = new Set(["empty", "invalid_json", "schema_mismatch"])
const MAX_OUTPUT_ATTEMPTS = 2

/**
 * Chat completion constrained to `schema`. On OpenAI that is `response_format:
 * json_schema` (strict). GLM has no such mode, so it gets `json_object` plus the
 * schema written into the system prompt. Either way the reply is parsed and
 * validated with Zod. `name` labels the schema in the request
 * ([a-zA-Z0-9_-], max 64 chars).
 *
 * An empty or malformed reply is retried once, with a one-line description of
 * what was wrong appended to the prompt so the model can correct it.
 *
 * @throws LLMOutputError when the reply is a refusal, truncated, filtered, or
 *         still unusable on the second try. ExternalCallError when the API
 *         could not be reached (after retries).
 */
export async function queryLLMStructured<T extends z.ZodType>(
  systemPrompt: string,
  userPrompt: string,
  schema: T,
  name: string,
  options: LLMCallOptions = {}
): Promise<z.infer<T>> {
  let prompt = userPrompt
  // Shared by both tries: the attempt and charge caps are per logical call, not per reply.
  const budget: CallBudget = { attempts: 0, charged: 0 }
  // One deadline across both tries: the re-ask gets what is left, not a fresh budget.
  const deadline = Date.now() + (options.maxTotalMs ?? LLM_POLICY.maxTotalMs)
  for (let attempt = 1; ; attempt++) {
    try {
      const remaining = Math.max(1, deadline - Date.now())
      return await structuredOnce(systemPrompt, prompt, schema, name, { maxTotalMs: remaining }, attempt, budget)
    } catch (error) {
      if (!(error instanceof LLMOutputError)) throw error
      error.attempts = attempt
      const spent = budget.attempts >= ATTEMPTS_PER_CALL_MAX || budget.charged >= CHARGED_ATTEMPTS_PER_CALL_MAX
      if (!REPAIRABLE.has(error.kind) || attempt >= MAX_OUTPUT_ATTEMPTS || spent) throw error
      console.warn(`[${llmProvider()}] Reply unusable (${error.kind}); asking again.`)
      prompt =
        `${userPrompt}\n\nYour previous reply was rejected: ${compactError(error, 300)}\n` +
        `Reply again with JSON that satisfies the schema.`
    }
  }
}

async function structuredOnce<T extends z.ZodType>(
  systemPrompt: string,
  userPrompt: string,
  schema: T,
  name: string,
  options: LLMCallOptions,
  attempt: number,
  budget: CallBudget
): Promise<z.infer<T>> {
  const jsonSchema = jsonSchemaFor(schema)
  const config = providerConfig()
  const jsonSchemaMode = config.structured === "json_schema"
  return postChatCompletion(
    config,
    jsonSchemaMode
      ? { response_format: { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } } }
      : { response_format: { type: "json_object" } },
    jsonSchemaMode ? systemPrompt : `${systemPrompt}\n\n${jsonModeInstruction(name, jsonSchema)}`,
    userPrompt,
    options,
    (choice) => readStructured(choice, schema),
    { schema: name, attempt },
    budget
  )
}

/** One literature-judge call (slice 010b): its own model and effort, a strict JSON schema, one reply. */
export interface JudgeQuery {
  model: string
  effort: string
  system: string
  user: string
  schemaName: string
  jsonSchema: Record<string, unknown>
}

const judgeFormat = (q: JudgeQuery) => ({ response_format: { type: "json_schema", json_schema: { name: q.schemaName, strict: true, schema: q.jsonSchema } } })

/** The request body queryJudge sends, so the judge can refuse a prompt over INPUT_BYTES_MAX before any call. */
export function judgeRequestBody(q: JudgeQuery): string {
  return chatRequestBody(q.model, judgeParams(q.effort), q.system, q.user, judgeFormat(q))
}

/**
 * The literature judge's call on the OpenAI path with strict structured output: the reply's text verbatim (the judge
 * checks it against its schema and records a failure itself, so there is no re-ask) and its token counts, null when
 * the provider reports none. Inside a run the spend gate and token budget apply as to every call.
 * @throws LLMOutputError for a refusal, a truncated, filtered or empty reply; ExternalCallError after retries.
 */
export async function queryJudge(q: JudgeQuery, options: LLMCallOptions = {}): Promise<{ reply: string; tokens: { input: number; output: number } | null }> {
  const read = (choice: ChatChoice, usage: unknown) => {
    const u: Record<string, unknown> = typeof usage === "object" && usage !== null ? { ...usage } : {}
    const tokens = isCount(u.prompt_tokens) && isCount(u.completion_tokens) ? { input: u.prompt_tokens, output: u.completion_tokens } : null
    return { reply: usableContent(choice), tokens }
  }
  return postChatCompletion(judgeProviderConfig(q.model, q.effort), judgeFormat(q), q.system, q.user, options, read, { schema: q.schemaName }, { attempts: 0, charged: 0 })
}

/**
 * What a provider without a schema mode is told instead: reply with bare JSON that fits the schema.
 * The schema is the strict one (every key required, no extra keys), so "exactly" is accurate.
 */
function jsonModeInstruction(name: string, jsonSchema: Record<string, unknown>): string {
  return (
    `Reply with one JSON object and nothing else: no prose and no code fences. ` +
    `It must satisfy this JSON Schema (${name}) exactly, with every required key present and no extra keys:\n` +
    JSON.stringify(jsonSchema)
  )
}

/** The JSON inside a ```json fence, if the whole reply is one. Models in JSON mode sometimes add it. */
function stripCodeFence(text: string): string {
  const fenced = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text)
  return fenced ? fenced[1] : text
}

/** The reply's content, or LLMOutputError when the model refused, was cut off or filtered, or said nothing. */
function usableContent(choice: ChatChoice): string {
  const message = choice?.message
  if (message?.refusal) {
    throw new LLMOutputError("refusal", `Model refused: ${message.refusal}`)
  }
  // "model_context_window_exceeded" is GLM's.
  if (choice?.finish_reason === "length" || choice?.finish_reason === "model_context_window_exceeded") {
    throw new LLMOutputError(
      "truncated",
      "Reply was cut off at the model's output limit before the JSON was complete"
    )
  }
  // "sensitive" is GLM's.
  if (choice?.finish_reason === "content_filter" || choice?.finish_reason === "sensitive") {
    throw new LLMOutputError("content_filter", "Reply stopped by the content filter")
  }
  if (!message?.content) {
    throw new LLMOutputError("empty", "Model returned no content")
  }
  return message.content
}

/** The reply as a validated `schema` value, or LLMOutputError saying why it is unusable. */
function readStructured<T extends z.ZodType>(choice: ChatChoice, schema: T): z.infer<T> {
  const content = usableContent(choice)

  let parsed: unknown
  try {
    parsed = JSON.parse(stripCodeFence(content))
  } catch {
    throw new LLMOutputError("invalid_json", "Reply was not valid JSON")
  }

  const result = schema.safeParse(parsed)
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("; ")
    throw new LLMOutputError("schema_mismatch", `Reply failed validation: ${issues}`)
  }
  return result.data
}

/** Render `prompts/<id>.prompt` and return the model's free-text reply. */
export async function queryPrompt(
  id: string,
  variables: Record<string, PromptValue>,
  options: LLMCallOptions = {}
): Promise<string> {
  const prompt = renderPrompt(id, variables)
  if (prompt.outputSchema !== null) {
    throw new PromptError(
      `${id} declares output.schema '${prompt.outputSchema}'; call queryPromptStructured instead`
    )
  }
  return observePrompt(prompt, () => queryLLM(prompt.system, prompt.user, options))
}

/**
 * A span per prompt file, so a trace reads as "which prompts ran", with the
 * prompt's content hash to tie a reply to the exact prompt text (the reply
 * itself is on the generation inside it).
 */
function observePrompt<T>(prompt: { id: string; hash: string }, fn: () => Promise<T>): Promise<T> {
  return observe(prompt.id, { metadata: { promptId: prompt.id, promptHash: prompt.hash } }, fn, {
    describe: () => undefined,
  })
}

/**
 * Render `prompts/<id>.prompt` and return the reply parsed as `schema`.
 * The prompt file must declare `output.schema: <name>` for this exact schema
 * (see SCHEMAS in lib/llm-schemas.ts), which keeps each prompt tied to the
 * schema it was written for.
 */
export async function queryPromptStructured<T extends z.ZodType>(
  id: string,
  variables: Record<string, PromptValue>,
  schema: T,
  options: LLMCallOptions = {}
): Promise<z.infer<T>> {
  const prompt = renderPrompt(id, variables)
  const registry: Record<string, z.ZodType> = SCHEMAS
  const expected = prompt.outputSchema === null ? undefined : registry[prompt.outputSchema]
  if (expected === undefined || expected !== schema) {
    throw new PromptError(
      `${id} declares output.schema ${prompt.outputSchema === null ? "none" : `'${prompt.outputSchema}'`} ` +
        `but was called with a different schema`
    )
  }
  return observePrompt(prompt, () =>
    queryLLMStructured(prompt.system, prompt.user, schema, prompt.outputSchema!, options)
  )
}
