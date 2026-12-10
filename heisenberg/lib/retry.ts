// Retry and failure classification for every external fetch (OpenAI, Exa,
// PubChem, RCSB, PubMed, the GNINA job API, and any Python model service).
//
//   - Transient failures (timeouts, dropped connections, HTTP 408/409/429/5xx)
//     are retried with capped exponential backoff and full jitter, honouring
//     Retry-After. Attempts AND total time are bounded, because a serverless
//     route has a hard duration limit.
//   - Failures that waiting cannot fix (400/401/403/404, and a 429 that means
//     the credit balance or a spend limit is exhausted) are thrown at once.
//   - A call that still fails throws ExternalCallError. "Nothing found" (a
//     status the caller lists in `allowStatus`, e.g. 404 or 204) is returned as
//     a normal Response, so callers can tell "empty" from "failed".

export type FailureKind =
  | "timeout"
  | "connection"
  | "rate_limited"
  | "quota"
  | "auth"
  | "server"
  | "conflict"
  | "client"
  | "bad_response"
  | "not_found"

export class ExternalCallError extends Error {
  readonly source: string
  readonly kind: FailureKind
  readonly status?: number
  readonly attempts: number
  readonly retryable: boolean

  constructor(
    source: string,
    kind: FailureKind,
    message: string,
    details: { status?: number; attempts?: number; retryable?: boolean } = {}
  ) {
    super(message)
    this.name = "ExternalCallError"
    this.source = source
    this.kind = kind
    this.status = details.status
    this.attempts = details.attempts ?? 1
    this.retryable = details.retryable ?? false
  }
}

/**
 * A paid attempt waited for a slot of its run and none came (429), or could not be reserved because run
 * storage is unavailable (503). Thrown by the spend gate, so nothing retries it; its message is safe to show the user.
 * A cancel or a limit is RunStoppedError instead.
 */
export class RunBudgetError extends Error {
  constructor(
    readonly status: 429 | 503,
    message: string
  ) {
    super(message)
    this.name = "RunBudgetError"
  }
}

const STOP_MESSAGES = {
  cancelled: "This run was cancelled.",
  budget_exhausted: "This run has used its approved budget. Start a new run.",
  overrun: "This run was stopped: a provider charged more than was reserved. Start a new run.",
  deadline: "This run has passed its time limit. Start a new run.",
  approval_required: "This run has no approved estimate. Approve it first.",
  mode_forbids: "This run's mode does not allow this step.",
  dock_limit: "This run has used all its docking submits.",
} as const

/**
 * A run's own stop ended a paid attempt before it was sent (slice 008c): the researcher cancelled it
 * (409) or one of its limits ended it (429: budget, deadline, overrun, no approval). Not a failure:
 * never retried, never reported as an error, shown to the researcher as a stop. Its message is safe to show.
 */
export class RunStoppedError extends Error {
  readonly status: 409 | 429
  constructor(readonly reason: keyof typeof STOP_MESSAGES) {
    super(STOP_MESSAGES[reason])
    this.name = "RunStoppedError"
    this.status = reason === "cancelled" ? 409 : 429
  }
}

/** What happened to one outbound attempt, as the per-attempt gate sees it. */
export type AttemptOutcome = { kind: "response"; response: Response } | { kind: "error"; error: unknown }

/**
 * A per-attempt hook (slice 008c's spend gate): `before` runs ahead of every HTTP attempt and may throw
 * to stop the call (nothing is retried then), `after` runs once for every attempt `before` let through,
 * `more` says whether the call may make another attempt after a failed one.
 */
export interface AttemptGate {
  before(attempt: number): Promise<void>
  after(attempt: number, outcome: AttemptOutcome): Promise<void>
  more(): boolean
}

// A 429 whose body carries one of these codes means "no credit / over a spend
// limit": retrying cannot restore access (OpenAI error-codes guide). The numeric
// ones are Z.ai (GLM) business codes, which it also returns with HTTP 429: 1113
// insufficient balance, 1308 and 1310 usage limits, 1316 to 1321 the 5-hour and
// 7-day limits (Z.ai error-codes page). 1302 (rate limit) and 1305 (overloaded)
// are not here: those do clear by waiting.
export const BILLING_CODES: ReadonlySet<string> = new Set([
  "insufficient_quota",
  "credit_balance_exhausted",
  "organization_usage_limit_exceeded",
  "organization_spend_limit_exceeded",
  "project_spend_limit_exceeded",
  "1113",
  "1308",
  "1310",
  "1316",
  "1317",
  "1318",
  "1319",
  "1320",
  "1321",
])

export interface RetryPolicy {
  maxAttempts: number
  baseDelayMs: number
  maxDelayMs: number
  /** Cap on attempts + waits together; each attempt's timeout is clamped to what is left. */
  maxTotalMs: number
  /** A longer Retry-After is surfaced to the caller instead of slept on. */
  maxRetryAfterMs: number
}

// Public data APIs (PubChem, RCSB, Exa, PubMed): fail fast, the route has a clock.
export const DEFAULT_POLICY: RetryPolicy = {
  maxAttempts: 3,
  baseDelayMs: 500,
  maxDelayMs: 4_000,
  maxTotalMs: 20_000,
  maxRetryAfterMs: 10_000,
}

export interface FetchRetryOptions {
  /** Name of the dependency, e.g. "openai", "pubchem". Appears in errors and logs. */
  source: string
  /** Statuses that are results, not failures (e.g. [404] for "not found"). */
  allowStatus?: readonly number[]
  /** Per-attempt timeout; defaults to the time left in the total budget. */
  timeoutMs?: number
  policy?: Partial<RetryPolicy>
  // Injection points for tests.
  sleep?: (ms: number) => Promise<void>
  random?: () => number
  now?: () => number
  /** Spend gate around every attempt (lib/spend.ts). */
  gate?: AttemptGate
}

interface Failure {
  kind: FailureKind
  retryable: boolean
  status?: number
  retryAfterMs?: number
  detail: string
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

// Anything key-shaped is scrubbed from error text: error bodies can echo a
// (masked) API key, and these messages reach logs, API responses and the UI.
const SECRET = /\b(?:sk|pk|rk)-[A-Za-z0-9_*.-]{3,}|(?:api[_-]?key|token|bearer)[=:\s]+[A-Za-z0-9_*.-]{6,}/gi

export function scrub(text: string): string {
  return text.replace(SECRET, "[redacted]")
}

/**
 * The service's own explanation from an error body (OpenAI `error.message`,
 * PubChem `Fault.Message`, FastAPI `detail` as used by the Modal job API, or
 * short plain text), on one line. Empty if there is none; HTML error pages
 * are not quoted.
 */
export function bodySnippet(body: string, limit = 160): string {
  if (!body || body.trimStart().startsWith("<")) return ""
  let text: string
  try {
    const data = JSON.parse(body) as { error?: unknown; detail?: unknown; Fault?: { Message?: unknown } }
    const err = data?.error
    const message =
      err && typeof err === "object" ? (err as { message?: unknown }).message : err
    const picked = typeof message === "string" ? message : (data?.Fault?.Message ?? data?.detail)
    text = typeof picked === "string" ? picked : ""
  } catch {
    text = body
  }
  text = text.replace(/\s+/g, " ").trim()
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
}

function httpDetail(status: number, body: string): string {
  const snippet = bodySnippet(body)
  return snippet ? `HTTP ${status}: ${snippet}` : `HTTP ${status}`
}

function isBilling(body: string): boolean {
  try {
    const err = (JSON.parse(body) as { error?: { code?: unknown; type?: unknown } }).error
    // Z.ai documents `code` as an integer in its schema and shows a string in its example.
    return [err?.code, err?.type].some(
      (v) => (typeof v === "string" || typeof v === "number") && BILLING_CODES.has(String(v))
    )
  } catch {
    // Not JSON: look for the named codes only. A bare number like "1113" would match anything.
    return [...BILLING_CODES].some((code) => /\D/.test(code) && body.includes(code))
  }
}

export function classifyStatus(
  status: number,
  body = ""
): { kind: FailureKind; retryable: boolean } {
  if (status === 429) {
    return isBilling(body)
      ? { kind: "quota", retryable: false }
      : { kind: "rate_limited", retryable: true }
  }
  if (status === 408) return { kind: "timeout", retryable: true }
  if (status === 409) return { kind: "conflict", retryable: true }
  if (status >= 500) return { kind: "server", retryable: true }
  if (status === 401 || status === 403) return { kind: "auth", retryable: false }
  return { kind: "client", retryable: false }
}

/** Seconds-or-date `Retry-After` / `retry-after-ms` header as milliseconds. */
export function parseRetryAfterMs(headers: Headers, nowMs = Date.now()): number | undefined {
  const ms = headers.get("retry-after-ms")
  if (ms !== null && ms.trim() !== "" && Number.isFinite(Number(ms))) {
    return Math.max(0, Number(ms))
  }
  const value = headers.get("retry-after")
  if (value === null || value.trim() === "") return undefined
  if (Number.isFinite(Number(value))) return Math.max(0, Number(value) * 1000)
  const date = Date.parse(value)
  return Number.isNaN(date) ? undefined : Math.max(0, date - nowMs)
}

function classifyThrown(err: unknown): Failure | null {
  const name = err instanceof Error ? err.name : ""
  if (name === "TimeoutError" || name === "AbortError") {
    return { kind: "timeout", retryable: true, detail: "timed out" }
  }
  // undici reports every network failure (DNS, reset, refused) as TypeError: fetch failed.
  if (err instanceof TypeError) {
    const cause = (err as { cause?: { code?: string } }).cause
    return { kind: "connection", retryable: true, detail: cause?.code ?? err.message }
  }
  return null
}

// ---------------------------------------------------------------------------
// Retry loop
// ---------------------------------------------------------------------------

/**
 * Wait before the next try, or null to give up now. Full jitter: a uniform
 * draw from [0, min(maxDelay, base * 2^(attempt-1))] spreads out clients that
 * failed together; a server Retry-After is a floor, and one that is longer
 * than `maxRetryAfterMs` is not slept on.
 */
export function backoffDelayMs(
  attempt: number,
  policy: RetryPolicy,
  retryAfterMs: number | undefined,
  random: () => number
): number | null {
  const cap = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1))
  let delay = random() * cap
  if (retryAfterMs !== undefined) {
    if (retryAfterMs > policy.maxRetryAfterMs) return null
    delay = Math.max(delay, retryAfterMs)
  }
  return delay
}

/** A sleep that a caller's abort wakes at once: a cancelled run must not wait out a backoff. */
function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    // `finish` never reads `timer`: a timer that fires synchronously (a test's fake) runs it before `timer` exists.
    const finish = () => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }
    const onAbort = () => {
      clearTimeout(timer)
      finish()
    }
    const timer = setTimeout(finish, ms)
    if (signal?.aborted) onAbort()
    else signal?.addEventListener("abort", onAbort, { once: true })
  })
}

function describeRequest(url: string, init: RequestInit): string {
  // Strip the query string: it can carry API keys.
  return `${(init.method ?? "GET").toUpperCase()} ${url.split("?")[0]}`
}

/** `slept`, or earlier if `signal` aborts (an injected sleep cannot be cut short itself). */
function sleepUnlessAborted(slept: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (!signal) return slept
  return Promise.race([
    slept,
    new Promise<void>((resolve) => (signal.aborted ? resolve() : signal.addEventListener("abort", () => resolve(), { once: true }))),
  ])
}

/**
 * `fetch(url, init)` with retries. Returns the Response for any status below
 * 400 and for statuses in `allowStatus`; any other status is a failed attempt.
 * Throws ExternalCallError when the failure is permanent or the attempt/time
 * budget runs out. The request must be safe to repeat.
 */
export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  opts: FetchRetryOptions
): Promise<Response> {
  // The default time budget must not undercut a caller's own (longer) per-attempt
  // timeout: leave room for one full-length attempt plus fast-failing retries.
  const defaultTotal = Math.max(DEFAULT_POLICY.maxTotalMs, (opts.timeoutMs ?? 0) + 10_000)
  const policy: RetryPolicy = { ...DEFAULT_POLICY, maxTotalMs: defaultTotal, ...opts.policy }
  const random = opts.random ?? Math.random
  const now = opts.now ?? Date.now
  const allowed = new Set(opts.allowStatus ?? [])
  const what = `${opts.source} ${describeRequest(url, init)}`
  const started = now()

  for (let attempt = 1; ; attempt++) {
    // The gate first (it may wait for a slot): the attempt's clock starts when its request can leave, and a signal that
    // aborted during the wait is never handed to fetch.
    await opts.gate?.before(attempt)
    if (opts.gate && init.signal?.aborted) {
      await opts.gate?.after(attempt, { kind: "error", error: init.signal.reason })
      throw init.signal.reason
    }
    const remaining = policy.maxTotalMs - (now() - started)
    const timeoutMs = Math.max(1, Math.min(opts.timeoutMs ?? remaining, remaining))
    const timeout = AbortSignal.timeout(timeoutMs)
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout

    // Only fetch() itself is guarded: a TypeError from our own code below is a
    // bug, not a network failure, and must not be retried.
    let res: Response | undefined
    let failure: Failure | undefined
    try {
      res = await fetch(url, { ...init, signal })
    } catch (err) {
      await opts.gate?.after(attempt, { kind: "error", error: err })
      // The caller cancelled: that is their decision, not a failure to retry.
      if (init.signal?.aborted) throw err
      failure = classifyThrown(err) ?? undefined
      if (!failure) throw err
    }
    if (res) {
      await opts.gate?.after(attempt, { kind: "response", response: res })
      if (res.status < 400 || allowed.has(res.status)) return res
      const body = await res.text().catch(() => "")
      const { kind, retryable } = classifyStatus(res.status, body)
      failure = {
        kind,
        retryable,
        status: res.status,
        retryAfterMs: parseRetryAfterMs(res.headers, now()),
        detail: httpDetail(res.status, body),
      }
    }
    if (!failure) throw new Error("unreachable: fetch returned neither a response nor a failure")

    const error = new ExternalCallError(
      opts.source,
      failure.kind,
      scrub(`${what}: ${failure.kind} (${failure.detail}) after ${attempt} attempt(s)`),
      { status: failure.status, attempts: attempt, retryable: failure.retryable }
    )
    if (!failure.retryable || attempt >= policy.maxAttempts || opts.gate?.more() === false) throw error
    const delay = backoffDelayMs(attempt, policy, failure.retryAfterMs, random)
    if (delay === null || now() - started + delay >= policy.maxTotalMs) throw error
    console.warn(
      scrub(
        `[retry] ${what}: ${failure.kind} (${failure.detail}); attempt ${attempt}/${policy.maxAttempts}, ` +
          `retrying in ${(delay / 1000).toFixed(1)}s`
      )
    )
    await (opts.sleep ? sleepUnlessAborted(opts.sleep(delay), init.signal ?? undefined) : defaultSleep(delay, init.signal ?? undefined))
    // A cancel during the backoff ends the call with the caller's reason: the next attempt is never sent.
    init.signal?.throwIfAborted()
  }
}

/** `res.json()`, throwing ExternalCallError instead of SyntaxError for a non-JSON body. */
export async function responseJson<T = unknown>(res: Response, source: string): Promise<T> {
  try {
    return (await res.json()) as T
  } catch {
    throw new ExternalCallError(source, "bad_response", `${source}: response was not valid JSON`)
  }
}

/**
 * A shared deadline for a route that makes several calls in a row: `budget()`
 * returns the milliseconds left (at least 1). Pass it as each call's
 * `maxTotalMs`, so retries across all of them stay inside the route's
 * `maxDuration` instead of each call spending a full budget of its own.
 */
export function routeBudget(totalMs: number, now: () => number = Date.now): () => number {
  const deadline = now() + totalMs
  return () => Math.max(1, deadline - now())
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

/** One short line for an error: no stack, whitespace collapsed, truncated. */
export function compactError(error: unknown, limit = 240): string {
  const message = error instanceof Error ? error.message : String(error)
  const text = scrub(message.replace(/\s+/g, " ").trim())
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
}

export interface FailureWarning {
  source: string
  kind: string
  message: string
  target?: string
}

/** A failure as a warning entry for an API response ({ source, kind, message, target? }). */
export function toWarning(error: unknown, target?: string): FailureWarning {
  if (error instanceof ExternalCallError) {
    return { source: error.source, kind: error.kind, message: compactError(error), target }
  }
  // A stop is shown as a stop: the run's own cancel or limit, not a server fault.
  if (error instanceof RunStoppedError) return { source: "run", kind: error.reason, message: error.message, target }
  return { source: "server", kind: "unexpected", message: compactError(error), target }
}

/**
 * HTTP status + JSON body for a route's catch block. An upstream failure is a
 * 502 (the caller did nothing wrong, and the body says which dependency and
 * why); a run's token budget refusing a call is its own status (429 or 503);
 * anything else is a 500.
 */
export function errorPayload(error: unknown): {
  status: number
  body: { error: string; source?: string; kind?: string; reason?: string }
} {
  if (error instanceof ExternalCallError) {
    return {
      status: 502,
      body: { error: compactError(error), source: error.source, kind: error.kind },
    }
  }
  if (error instanceof RunBudgetError) {
    return { status: error.status, body: { error: error.message } }
  }
  if (error instanceof RunStoppedError) {
    return { status: error.status, body: { error: error.message, reason: error.reason } }
  }
  return {
    status: 500,
    body: { error: error instanceof Error ? error.message : "Unknown error" },
  }
}
