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
// or malformed one is asked for once more first. A call for a run that has spent
// its token budget (MAX_TOKENS_PER_RUN, lib/runs.ts) throws RunBudgetError before
// it is made; nothing retries that.

import { z } from "zod/v4"
import { SCHEMAS } from "./llm-schemas"
import { llmProvider, providerConfig } from "./llm-provider"
import { currentRunId, observe, observeGeneration, reportError, type GenerationResult } from "./observability"
import { PromptError, renderPrompt, type PromptValue } from "./prompts"
import { compactError, ExternalCallError, fetchWithRetry, type RetryPolicy } from "./retry"
import { chargeRunTokens, checkRunTokens } from "./runs"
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
  maxAttempts: 4,
  baseDelayMs: 1_000,
  maxDelayMs: 15_000,
  maxTotalMs: 150_000,
  maxRetryAfterMs: 20_000,
}

/** Tokens a reply used: total_tokens, else prompt + completion, or undefined if the provider sent neither. */
function usedTokens(usage: GenerationResult["usage"]): number | undefined {
  const total = usage?.total_tokens
  if (typeof total === "number") return total
  const prompt = usage?.prompt_tokens
  const completion = usage?.completion_tokens
  if (typeof prompt === "number" && typeof completion === "number") return prompt + completion
  return undefined
}

/**
 * Add a finished call's tokens to its run. Never throws: the reply is already paid for, so a failed
 * write is reported and the reply still reaches the caller (the run is undercharged by that call).
 */
async function chargeTokens(runId: string, provider: string, usage: GenerationResult["usage"]): Promise<void> {
  const tokens = usedTokens(usage)
  if (tokens === undefined || !Number.isSafeInteger(tokens) || tokens < 0) {
    reportError("llm.tokens", new Error(`${provider}: reply had no usable token usage; call not charged`), {
      level: "warning",
      extra: { runId, usage },
    })
    return
  }
  try {
    await chargeRunTokens(runId, tokens)
  } catch (error) {
    reportError("llm.tokens", error, { level: "warning", extra: { runId, tokens } })
  }
}

/**
 * One chat completion, traced as a Langfuse generation (model, messages,
 * reply, token usage). `read` turns the reply into the caller's result; it
 * runs inside the trace, so a reply it rejects shows up as a failed generation.
 */
async function postChatCompletion<T>(
  extra: Record<string, unknown>,
  systemPrompt: string,
  userPrompt: string,
  options: LLMCallOptions,
  read: (choice: ChatChoice) => T,
  metadata: Record<string, unknown> = {}
): Promise<T> {
  const { provider, url, apiKey, model, params } = providerConfig()
  // No run in context (scripts, tests, a route that has not claimed a run): no token budget applies.
  const runId = currentRunId()
  if (runId) await checkRunTokens(runId)
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ]

  return observeGeneration(
    { model, input: messages, modelParameters: params, metadata: { provider, ...metadata } },
    async (generation) => {
      // A chat completion has no side effects, so repeating it is safe.
      const res = await fetchWithRetry(
        url,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            messages,
            // No custom temperature — some models (e.g. gpt-5.6-terra) only
            // support the default (1) and reject any other value.
            // No max_completion_tokens: hidden reasoning counts toward it, and once the model spent all
            // 8,000 tokens on reasoning and wrote no reply (finish_reason "length"). The route's time
            // budget bounds a call instead. `params` is the provider's reasoning setting.
            ...params,
            ...extra,
          }),
        },
        {
          source: provider,
          policy: { ...LLM_POLICY, ...(options.maxTotalMs ? { maxTotalMs: options.maxTotalMs } : {}) },
        }
      )

      let data: { choices?: ChatChoice[]; usage?: GenerationResult["usage"] }
      try {
        data = await res.json()
      } catch {
        throw new ExternalCallError(provider, "bad_response", `${provider}: response was not valid JSON`)
      }
      // Charged before the reply is checked: an unusable reply was still paid for.
      if (runId) await chargeTokens(runId, provider, data.usage)
      const choice = data.choices?.[0]
      if (!choice) {
        throw new ExternalCallError(provider, "bad_response", `${provider}: response had no choices[0]`)
      }
      generation.record({
        output: choice.message?.content ?? choice.message?.refusal ?? null,
        usage: data.usage,
        finishReason: choice.finish_reason,
      })
      return read(choice)
    }
  )
}

export async function queryLLM(
  systemPrompt: string,
  userPrompt: string,
  options: LLMCallOptions = {}
): Promise<string> {
  return postChatCompletion({}, systemPrompt, userPrompt, options, (choice) => choice.message?.content ?? "")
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
  // One deadline across both tries: the re-ask gets what is left, not a fresh budget.
  const deadline = Date.now() + (options.maxTotalMs ?? LLM_POLICY.maxTotalMs)
  for (let attempt = 1; ; attempt++) {
    try {
      const remaining = Math.max(1, deadline - Date.now())
      return await structuredOnce(systemPrompt, prompt, schema, name, { maxTotalMs: remaining }, attempt)
    } catch (error) {
      if (!(error instanceof LLMOutputError)) throw error
      error.attempts = attempt
      if (!REPAIRABLE.has(error.kind) || attempt >= MAX_OUTPUT_ATTEMPTS) throw error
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
  attempt: number
): Promise<z.infer<T>> {
  const jsonSchema = jsonSchemaFor(schema)
  const jsonSchemaMode = providerConfig().structured === "json_schema"
  return postChatCompletion(
    jsonSchemaMode
      ? { response_format: { type: "json_schema", json_schema: { name, strict: true, schema: jsonSchema } } }
      : { response_format: { type: "json_object" } },
    jsonSchemaMode ? systemPrompt : `${systemPrompt}\n\n${jsonModeInstruction(name, jsonSchema)}`,
    userPrompt,
    options,
    (choice) => readStructured(choice, schema),
    { schema: name, attempt }
  )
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

/** The reply as a validated `schema` value, or LLMOutputError saying why it is unusable. */
function readStructured<T extends z.ZodType>(choice: ChatChoice, schema: T): z.infer<T> {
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

  let parsed: unknown
  try {
    parsed = JSON.parse(stripCodeFence(message.content))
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
