// Server-side observability: Sentry for errors, Langfuse for LLM traces.
// Plan and reasoning: docs/observability-plan.md.
//
// Both are optional. With no SENTRY_DSN, the Sentry calls are no-ops; with no
// LANGFUSE_* keys, registerLangfuse() does nothing and every helper below just
// runs its function. Local dev and tests behave exactly as without this file.
//
// Langfuse runs on its own TracerProvider, separate from the global one that
// Sentry registers (the "isolated provider" setup in Langfuse's docs), so
// Sentry's sampling never drops an LLM trace. The two are linked by tags: the
// Langfuse trace id goes on the Sentry event, the run id is on both.
//
// One trace per route call (see `traced`): its spans are the prompts the route
// ran, each with the OpenAI call(s) under it, plus the searches that fed them.
// The run id is the Langfuse session, so a whole run reads as one session.
//
// Parent spans are tracked here (AsyncLocalStorage), not through the global
// OpenTelemetry context: that context belongs to Sentry when it is on, and
// does not exist when it is off.

import { AsyncLocalStorage } from "node:async_hooks"
import { context, ROOT_CONTEXT } from "@opentelemetry/api"
import type { SpanProcessor } from "@opentelemetry/sdk-trace-base"
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node"
import { LangfuseSpanProcessor } from "@langfuse/otel"
import {
  LangfuseOtelSpanAttributes,
  setLangfuseTracerProvider,
  startObservation,
  type LangfuseGeneration,
  type LangfuseSpan,
} from "@langfuse/tracing"
import * as Sentry from "@sentry/nextjs"
import { after } from "next/server"
import { compactError, ExternalCallError, RunBudgetError } from "./retry"

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

let processor: SpanProcessor | undefined

export function langfuseConfigured(): boolean {
  return Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY)
}

/**
 * Start sending LLM traces to Langfuse. Called once from instrumentation.ts.
 * Tests pass their own processor (an in-memory exporter) to read the spans.
 */
export function registerLangfuse(testProcessor?: SpanProcessor): void {
  if (processor) return
  if (!testProcessor && !langfuseConfigured()) return
  processor =
    testProcessor ??
    new LangfuseSpanProcessor({
      // Vercel can freeze the function right after the response: send each
      // span as it ends instead of holding a batch (flushed in `traced`).
      exportMode: "immediate",
      environment: process.env.VERCEL_ENV ?? "development",
      release: process.env.VERCEL_GIT_COMMIT_SHA,
    })
  setLangfuseTracerProvider(new NodeTracerProvider({ spanProcessors: [processor] }))
}

/** Tests only: stop tracing so the next test starts clean. */
export function unregisterLangfuse(): void {
  processor = undefined
  setLangfuseTracerProvider(null)
}

const tracing = () => processor !== undefined

// ---------------------------------------------------------------------------
// Per-request context
// ---------------------------------------------------------------------------

interface RequestTrace {
  step: string
  /** Whether this route's calls are traced in Langfuse (`llm: false` turns it off). */
  llm: boolean
  /** Created by the first span, so a request that never reaches a model call costs nothing. */
  root?: LangfuseSpan
  userId?: string
  runId?: string
  /** The pipeline step claimRunCall named (lib/runs.ts); the spend ledger attributes a run's reservations to it. */
  runStep?: string
}

type Observation = LangfuseSpan | LangfuseGeneration

const requestTrace = new AsyncLocalStorage<RequestTrace>()
/** The Langfuse span that new spans nest under (a prompt span, for its OpenAI calls). */
const currentSpan = new AsyncLocalStorage<Observation>()

/**
 * Wrap a route handler so its model calls and searches form one Langfuse trace,
 * named after `step`. The trace is opened by the first call that is traced, so
 * a request refused before any paid work (signed out, no run) leaves no trace.
 * It ends once the response has been sent (for a streaming route, once the
 * stream has closed), then the spans are flushed before the function can be
 * frozen.
 *
 * `llm: false` for a route that never calls a model: it still gets the run
 * context for Sentry, but no Langfuse trace.
 */
export function traced<A extends unknown[]>(
  step: string,
  handler: (...args: A) => Promise<Response>,
  options: { llm?: boolean } = {}
): (...args: A) => Promise<Response> {
  return async (...args) => {
    const state: RequestTrace = { step, llm: options.llm !== false }
    try {
      return await requestTrace.run(state, () => handler(...args))
    } finally {
      if (state.llm && tracing()) endAfterResponse(state)
    }
  }
}

function endAfterResponse(state: RequestTrace): void {
  const finish = async () => {
    if (!state.root) return
    state.root.end()
    await processor?.forceFlush()
  }
  try {
    after(finish)
  } catch {
    // Outside a Next.js request (tests, scripts) there is no `after`.
    finish().catch((error) => console.warn("[observability] Langfuse flush failed:", error))
  }
}

/** The request's trace root, created on first use. */
function rootSpan(state: RequestTrace): LangfuseSpan {
  if (!state.root) {
    // A fresh root context: otherwise the trace would hang off Sentry's
    // request span, which lives in the other provider, and show as orphaned.
    const root = context.with(ROOT_CONTEXT, () => startObservation(state.step))
    root.otelSpan.setAttribute(LangfuseOtelSpanAttributes.TRACE_NAME, state.step)
    state.root = root
    stampTraceAttributes(root)
    Sentry.setTag("langfuse_trace_id", root.traceId)
  }
  return state.root
}

/**
 * Record who and which run this request is for, once the route knows (after
 * claimRunCall). Tags the Sentry scope and the Langfuse trace.
 */
export function setRunContext(userId: string, runId: string, step?: string): void {
  Sentry.setUser({ id: userId })
  Sentry.setTag("run_id", runId)
  const state = requestTrace.getStore()
  if (!state) return
  Sentry.setTag("step", state.step)
  state.userId = userId
  state.runId = runId
  if (step) state.runStep = step
  if (state.root) stampTraceAttributes(state.root)
}

/** The run this request is for, once setRunContext has recorded it (lib/llm.ts charges its tokens to it). */
export function currentRunId(): string | undefined {
  return requestTrace.getStore()?.runId
}

/** The pipeline step this request is for: the one claimRunCall named, else the route's trace name. */
export function currentStep(): string | undefined {
  const state = requestTrace.getStore()
  return state?.runStep ?? state?.step
}

/** Every span of a trace carries user and session, so Langfuse can group them. */
function stampTraceAttributes(observation: Observation): void {
  const state = requestTrace.getStore()
  if (state?.userId) observation.otelSpan.setAttribute(LangfuseOtelSpanAttributes.TRACE_USER_ID, state.userId)
  if (state?.runId) observation.otelSpan.setAttribute(LangfuseOtelSpanAttributes.TRACE_SESSION_ID, state.runId)
}

/**
 * Start a Langfuse observation under the current span, or under the request's
 * root. Outside a traced route (scripts, tests) it starts its own trace.
 */
function startChild<T extends "span" | "retriever" | "generation">(
  name: string,
  attributes: Record<string, unknown>,
  asType: T
): Observation | undefined {
  const state = requestTrace.getStore()
  if (state && !state.llm) return undefined
  const parent = currentSpan.getStore() ?? (state ? rootSpan(state) : undefined)
  const observation = context.with(ROOT_CONTEXT, () =>
    // The overloads want a literal asType; these kinds take compatible attributes.
    startObservation(name, attributes, {
      asType: asType as "generation",
      ...(parent ? { parentSpanContext: parent.otelSpan.spanContext() } : {}),
    })
  )
  stampTraceAttributes(observation)
  return observation
}

// ---------------------------------------------------------------------------
// Spans
// ---------------------------------------------------------------------------

/**
 * Run `fn` inside a Langfuse span (a prompt, a search). `describe` turns the
 * result into the span's output, so large results can be summarised.
 */
export async function observe<T>(
  name: string,
  attributes: { input?: unknown; metadata?: Record<string, unknown> },
  fn: () => Promise<T>,
  options: { asType?: "span" | "retriever"; describe?: (result: T) => unknown } = {}
): Promise<T> {
  if (!tracing()) return fn()
  const span = startChild(name, attributes, options.asType ?? "span")
  if (!span) return fn()
  try {
    const result = await currentSpan.run(span, fn)
    span.update({ output: options.describe ? options.describe(result) : result })
    return result
  } catch (error) {
    span.update({ level: "ERROR", statusMessage: compactError(error, 300) })
    throw error
  } finally {
    span.end()
  }
}

export interface GenerationResult {
  output: unknown
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number; [key: string]: unknown }
  finishReason?: string | null
}

/** What a caller of `observeGeneration` reports once the API has answered. */
export interface GenerationRecorder {
  record(result: GenerationResult): void
}

const noRecorder: GenerationRecorder = { record: () => {} }

/**
 * One LLM API call as a Langfuse generation: model, messages, reply, token
 * usage (Langfuse prices it from the model name). A thrown error marks it
 * failed with its message; a reply recorded before the error (e.g. one that
 * failed validation) is kept.
 */
export async function observeGeneration<T>(
  attributes: { model: string; input: unknown; modelParameters?: Record<string, string | number>; metadata?: Record<string, unknown> },
  fn: (recorder: GenerationRecorder) => Promise<T>
): Promise<T> {
  if (!tracing()) return fn(noRecorder)
  const generation = startChild("llm.chat", attributes, "generation") as LangfuseGeneration | undefined
  if (!generation) return fn(noRecorder)
  const recorder: GenerationRecorder = {
    record({ output, usage, finishReason }) {
      generation.update({
        output,
        usageDetails: usage ? tokenUsage(usage) : undefined,
        metadata: { finishReason: finishReason ?? null },
      })
    },
  }
  try {
    return await fn(recorder)
  } catch (error) {
    generation.update({
      level: "ERROR",
      statusMessage: compactError(error, 300),
      metadata: { errorKind: errorKind(error) },
    })
    throw error
  } finally {
    generation.end()
  }
}

function tokenUsage(usage: NonNullable<GenerationResult["usage"]>): Record<string, number> {
  const out: Record<string, number> = {}
  if (typeof usage.prompt_tokens === "number") out.input = usage.prompt_tokens
  if (typeof usage.completion_tokens === "number") out.output = usage.completion_tokens
  if (typeof usage.total_tokens === "number") out.total = usage.total_tokens
  // Reasoning tokens are billed as output but are not in the reply text.
  const details = usage.completion_tokens_details as { reasoning_tokens?: unknown } | undefined
  if (typeof details?.reasoning_tokens === "number") out.output_reasoning = details.reasoning_tokens
  const cached = (usage.prompt_tokens_details as { cached_tokens?: unknown } | undefined)?.cached_tokens
  if (typeof cached === "number") out.input_cached = cached
  return out
}

function errorKind(error: unknown): string {
  if (error instanceof ExternalCallError) return `${error.source}:${error.kind}`
  const kind = (error as { kind?: unknown })?.kind
  return typeof kind === "string" ? kind : error instanceof Error ? error.name : "unknown"
}

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Log an error and send it to Sentry with the request's run context.
 * `level: "warning"` for a degraded result the route recovered from (e.g. an
 * unusable LLM reply it replaced with a fallback).
 */
export function reportError(
  where: string,
  error: unknown,
  options: { level?: "error" | "warning"; extra?: Record<string, unknown> } = {}
): void {
  // A spent run budget is the user's limit working, not a fault: log it, but keep it out of Sentry,
  // like the call-budget refusal. Storage being down (503) is still reported.
  if (error instanceof RunBudgetError && error.status === 429) {
    console.warn(`[${where}]`, error.message)
    return
  }
  const level = options.level ?? "error"
  ;(level === "warning" ? console.warn : console.error)(`[${where}]`, error)
  Sentry.captureException(error, { level, ...sentryGrouping(where, error), extra: options.extra })
}

/**
 * Tags and grouping for a Sentry event. Our two error classes are grouped by
 * kind, not by message text (which carries status codes and detail), so one
 * outage or one bad prompt is one issue, not dozens.
 */
export function sentryGrouping(where: string, error: unknown): { tags: Record<string, string>; fingerprint?: string[] } {
  const tags: Record<string, string> = { where }
  if (error instanceof ExternalCallError) {
    tags.source = error.source
    tags.failure_kind = error.kind
    if (error.status !== undefined) tags.http_status = String(error.status)
    return { tags, fingerprint: ["external-call", error.source, error.kind] }
  }
  // Checked by name: importing LLMOutputError from ./openai would be a cycle.
  if (error instanceof Error && error.name === "LLMOutputError") {
    const kind = String((error as { kind?: unknown }).kind)
    tags.failure_kind = kind
    return { tags, fingerprint: ["llm-output", where, kind] }
  }
  return { tags }
}
