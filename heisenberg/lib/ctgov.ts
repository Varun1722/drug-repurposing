// ClinicalTrials.gov REST API v2: one search for one intervention and condition under pinned options, every
// request it made recorded with its response bytes (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md,
// 010a). The only module that calls the network for trial records: lib/trial-records.ts builds, saves and reads
// what this captures, offline.

import { z } from "zod/v4"
import { text as storableText } from "./candidate-records"
import { EVIDENCE_ARTIFACT_BYTES_MAX } from "./evidence-records"
import { bodySnippet, classifyStatus, scrub, type FailureKind } from "./retry"
import type { RunHalt } from "./spend"
import { TRIAL_SEARCH_ARTIFACT_BYTES_MAX, TrialRecordError, type TrialTerms } from "./trial-records"

export const CTGOV_API = "https://clinicaltrials.gov/api/v2"
/** Ids per search page (the registry's own maximum is 1,000). */
export const TRIAL_PAGE_SIZE_MAX = 100
export const TRIAL_PAGES_MAX = 5
/** Study records fetched per search. */
export const TRIAL_STUDIES_MAX = 20
/** HTTP attempts per request. */
export const TRIAL_ATTEMPTS_MAX = 3
/** Milliseconds for a whole search. */
export const TRIAL_DEADLINE_MS_MAX = 120_000
/** Bytes per response, counted while streaming: 007b's artifact cap, so every response fits evidence_artifacts. */
export const TRIAL_RESPONSE_BYTES_MAX = EVIDENCE_ARTIFACT_BYTES_MAX
/** UTF-16 code units of each query term. */
export const TRIAL_QUERY_CHARS_MAX = 200
/** UTF-16 code units of the detail in an `inaccessible` reason. */
export const TRIAL_REASON_DETAIL_CHARS_MAX = 160
/** A registry id. */
export const NCT_ID = /^NCT\d{8}$/

/** ClinicalTrials.gov's Terms and Conditions as the user read them on 2026-12-10 (decision D5); the fixture's terms. */
export const CTGOV_TERMS: TrialTerms = {
  licence: "ClinicalTrials.gov-terms-2023-01-31",
  url: "https://clinicaltrials.gov/about-site/terms-conditions",
  last_updated: "2023-01-31",
  attribution:
    "Source: ClinicalTrials.gov, a U.S. Government database of the National Library of Medicine. Every stored response body is unmodified, byte for byte; registry_at_start holds the registry's dataTimestamp, read once at the start of the search (the date ClinicalTrials.gov processed the data), or null when it was not read. A dated snapshot, which may not be current.",
}

/** Snake case: stored in the record as is. Every option required; checkTrialOptions refuses anything else. */
export interface TrialSearchOptions {
  /** YYYY-MM-DD: studies first posted after it are not searched for and, if listed, dropped. */
  cutoff: string
  query: { intervention: string; condition: string }
  page_size: number
  pages_max: number
  studies_max: number
  attempts_max: number
  attempt_timeout_ms: number
  deadline_ms: number
  /** Milliseconds between the starts of two attempts. */
  pace_ms: number
  response_bytes_max: number
}

export type CaptureState = "fetched" | "timeout" | "inaccessible" | "oversized" | "not_requested"

export interface CapturedRequest {
  kind: "version" | "page" | "study"
  url: string
  /** Study requests only, else null. */
  nct_id: string | null
  state: CaptureState
  /**
   * Null iff fetched. timeout: "attempt_timeout" | "deadline". inaccessible: "<retry.ts FailureKind>: <detail>".
   * oversized: "<n> bytes > <max>" | "over <max> bytes". not_requested: "page_cap" | "study_cap" | "deadline" | "stopped: <008c word>".
   */
  reason: string | null
  /** HTTP attempts made; 0 for not_requested. */
  attempts: number
  /** The last response's status; null when none came. */
  http_status: number | null
  /** ISO datetime with offset when the bytes were received; null unless fetched. */
  retrieved_at: string | null
  /** The body byte for byte iff fetched. */
  bytes: Uint8Array | null
}

export interface TrialCapture {
  options: TrialSearchOptions
  requests: CapturedRequest[]
}

export interface SearchDeps {
  fetch: typeof fetch
  /** Milliseconds. */
  now: () => number
  sleep: (ms: number) => Promise<void>
  /** Called before every attempt (lib/spend.ts's readRunHalt for a run); non-null: no further attempt. */
  halt: () => Promise<RunHalt | null>
}

// ---------- options ----------

const count = (max: number) => z.number().int().min(1).max(max)
const queryTerm = storableText.min(1).max(TRIAL_QUERY_CHARS_MAX)
const OptionsSchema = z.strictObject({
  cutoff: z.iso.date(),
  query: z.strictObject({ intervention: queryTerm, condition: queryTerm }),
  page_size: count(TRIAL_PAGE_SIZE_MAX),
  pages_max: count(TRIAL_PAGES_MAX),
  studies_max: count(TRIAL_STUDIES_MAX),
  attempts_max: count(TRIAL_ATTEMPTS_MAX),
  attempt_timeout_ms: count(TRIAL_DEADLINE_MS_MAX),
  deadline_ms: count(TRIAL_DEADLINE_MS_MAX),
  pace_ms: count(TRIAL_DEADLINE_MS_MAX),
  response_bytes_max: count(TRIAL_RESPONSE_BYTES_MAX),
})

/**
 * Validates unknown input as search options; throws TrialRecordError("invalid") naming the option. The caps must fit
 * the deadline without retries: (1 + pages_max + studies_max) × pace_ms ≤ deadline_ms.
 */
export function checkTrialOptions(options: unknown): TrialSearchOptions {
  const parsed = OptionsSchema.safeParse(options)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // Every key on the path is a fixed schema key (strict objects); an unknown key is named JSON-quoted and cut.
    const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
    const unknown = issue.code === "unrecognized_keys" ? ` ${JSON.stringify(issue.keys[0].slice(0, TRIAL_QUERY_CHARS_MAX))}` : ""
    throw new TrialRecordError("invalid", `options${path}: ${issue.code}${unknown}`)
  }
  const o = parsed.data
  if ((1 + o.pages_max + o.studies_max) * o.pace_ms > o.deadline_ms) {
    throw new TrialRecordError("invalid", "options.pace_ms: (1 + pages_max + studies_max) × pace_ms exceeds deadline_ms")
  }
  if (o.attempt_timeout_ms > o.deadline_ms) throw new TrialRecordError("invalid", "options.attempt_timeout_ms: exceeds deadline_ms")
  return o
}

// ---------- URLs and pages ----------

/** The three endpoints; the page URL is byte-identical to the one scripts/record-010a.ts recorded. */
export function ctgovUrls(options: TrialSearchOptions) {
  return {
    version: `${CTGOV_API}/version`,
    page(token: string | null): string {
      const params = new URLSearchParams({
        "query.intr": options.query.intervention,
        "query.cond": options.query.condition,
        "filter.advanced": `AREA[StudyFirstPostDate]RANGE[MIN,${options.cutoff}]`,
        fields: "NCTId",
        countTotal: "true",
        pageSize: String(options.page_size),
        format: "json",
      })
      if (token !== null) params.set("pageToken", token)
      return `${CTGOV_API}/studies?${params.toString()}`
    },
    study(nctId: string): string {
      return `${CTGOV_API}/studies/${nctId}?format=json`
    },
  }
}

/** Strict UTF-8 then JSON; undefined (never a JSON value) when either fails. */
export function parseJsonBytes(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return undefined
  }
}

/** A schema failure as `<what> schema: <path> <code>`; the path is fixed keys and indexes only, never input text. */
export function schemaProblem(what: string, error: z.ZodError): string {
  const issue = error.issues[0]
  return `${what} schema: ${issue.path.map(String).join(".") || "(root)"} ${issue.code}`
}

/** The parts of a search page that are read; other keys are ignored. */
const PageSchema = z.object({
  totalCount: z.number().int().nonnegative().optional(),
  studies: z.array(z.object({ protocolSection: z.object({ identificationModule: z.object({ nctId: z.string() }) }) })),
  nextPageToken: z.string().min(1).optional(),
})

export interface TrialPage {
  /** Page 1 only (countTotal=true); null on later pages. */
  total_count: number | null
  /** As listed, unvalidated: an invalid or repeated id is the caller's to record. */
  ids: string[]
  next_page_token: string | null
}

/**
 * A page's ids and token, or the bad_response detail when its bytes are not UTF-8 JSON, fail the page schema, or list
 * more than page_size ids.
 */
export function parseTrialPage(bytes: Uint8Array, first: boolean, pageSize: number): TrialPage | { problem: string } {
  const json = parseJsonBytes(bytes)
  if (json === undefined) return { problem: "not UTF-8 JSON" }
  const page = PageSchema.safeParse(json)
  if (!page.success) return { problem: schemaProblem("page", page.error) }
  if (first && page.data.totalCount === undefined) return { problem: "page schema: totalCount missing on page 1" }
  if (page.data.studies.length > pageSize) return { problem: "more than page_size ids" }
  return {
    total_count: first ? (page.data.totalCount ?? null) : null,
    ids: page.data.studies.map((s) => s.protocolSection.identificationModule.nctId),
    next_page_token: page.data.nextPageToken ?? null,
  }
}

// ---------- search ----------

/** `<kind>: <detail>`: the detail scrubbed of anything key-shaped, made storable (no NUL, no lone surrogate) and cut to TRIAL_REASON_DETAIL_CHARS_MAX. */
function failureReason(kind: FailureKind, detail: string): string {
  const clean = scrub(detail).toWellFormed().replaceAll("\u0000", " ")
  const max = TRIAL_REASON_DETAIL_CHARS_MAX
  return `${kind}: ${clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`}`
}

type Attempt =
  | { state: "fetched"; status: number; bytes: Uint8Array; retrievedAt: string }
  | { state: "timeout" | "inaccessible" | "oversized"; reason: string; retryable: boolean; status: number | null }

/** The body, or null as soon as it passes `max` bytes (the stream is cancelled; nothing past the cap is buffered). */
async function readCapped(response: Response, max: number): Promise<Uint8Array | null> {
  if (response.body === null) return new Uint8Array(0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

/** A thrown fetch or body read, as retry.ts classifies it; anything else is a bug and is rethrown. */
function thrownAttempt(error: unknown, timeoutReason: "attempt_timeout" | "deadline"): Attempt {
  const name = error instanceof Error ? error.name : ""
  if (name === "TimeoutError" || name === "AbortError") return { state: "timeout", reason: timeoutReason, retryable: true, status: null }
  // undici reports every network failure (DNS, reset, refused) as TypeError.
  if (error instanceof TypeError) {
    const cause: unknown = error.cause
    const code = cause !== null && typeof cause === "object" && "code" in cause && typeof cause.code === "string" ? cause.code : error.message
    return { state: "inaccessible", reason: failureReason("connection", code), retryable: true, status: null }
  }
  throw error
}

function notRequested(kind: CapturedRequest["kind"], url: string, nctId: string | null, reason: string): CapturedRequest {
  return { kind, url, nct_id: nctId, state: "not_requested", reason, attempts: 0, http_status: null, retrieved_at: null, bytes: null }
}

/** One HTTP attempt: 200 with a body within the cap is fetched; anything else is a failure, retryable as retry.ts says. */
async function attempt(
  deps: SearchDeps,
  o: TrialSearchOptions,
  url: string,
  timeoutMs: number,
  timeoutReason: "attempt_timeout" | "deadline"
): Promise<Attempt> {
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    // A redirect is not followed: it is a failed attempt, recorded inaccessible.
    const response = await deps.fetch(url, { signal, redirect: "error", headers: { accept: "application/json" } })
    if (response.status !== 200) {
      const body = await readCapped(response, o.response_bytes_max)
      const text = body === null ? "" : new TextDecoder().decode(body)
      const { kind, retryable } = classifyStatus(response.status, text)
      const snippet = bodySnippet(text, TRIAL_REASON_DETAIL_CHARS_MAX)
      const detail = snippet === "" ? `HTTP ${response.status}` : `HTTP ${response.status}: ${snippet}`
      return { state: "inaccessible", reason: failureReason(response.status === 404 ? "not_found" : kind, detail), retryable, status: response.status }
    }
    const declared = Number(response.headers.get("content-length") ?? Number.NaN)
    if (declared > o.response_bytes_max) {
      await response.body?.cancel()
      return { state: "oversized", reason: `${declared} bytes > ${o.response_bytes_max}`, retryable: false, status: 200 }
    }
    const bytes = await readCapped(response, o.response_bytes_max)
    if (bytes === null) return { state: "oversized", reason: `over ${o.response_bytes_max} bytes`, retryable: false, status: 200 }
    return { state: "fetched", status: 200, bytes, retrievedAt: new Date(deps.now()).toISOString() }
  } catch (error) {
    return thrownAttempt(error, timeoutReason)
  }
}

/**
 * The search's request function: each request up to attempts_max attempts, `pace_ms` apart, each preceded by
 * `deps.halt()` and within the deadline, and none once the bodies received might pass TRIAL_SEARCH_ARTIFACT_BYTES_MAX.
 * After a halt, the deadline or the byte cap, every later request is not_requested.
 */
function requester(o: TrialSearchOptions, deps: SearchDeps) {
  const deadlineAt = deps.now() + o.deadline_ms
  /** Once set, every request left is not_requested with this reason. */
  let stop: string | null = null
  let lastAttemptAt: number | null = null
  let received = 0

  return async function get(kind: CapturedRequest["kind"], url: string, nctId: string | null): Promise<CapturedRequest> {
    // Stop before a body that might not fit: the search never stores more than the cap.
    if (stop === null && received + o.response_bytes_max > TRIAL_SEARCH_ARTIFACT_BYTES_MAX) stop = "bytes_cap"
    let attempts = 0
    let last: Extract<Attempt, { reason: string }> | null = null
    while (stop === null && attempts < o.attempts_max) {
      if (lastAttemptAt !== null) {
        const wait = lastAttemptAt + o.pace_ms - deps.now()
        if (deps.now() + Math.max(0, wait) >= deadlineAt) {
          stop = "deadline"
          break
        }
        if (wait > 0) await deps.sleep(wait)
      }
      const halt = await deps.halt()
      if (halt !== null) {
        stop = `stopped: ${halt.state === "cancelled" ? "cancelled" : halt.reason}`
        // A halt after a failed attempt ends the request as stopped, keeping its attempts and last status.
        if (last !== null) return { kind, url, nct_id: nctId, state: "not_requested", reason: stop, attempts, http_status: last.status, retrieved_at: null, bytes: null }
        break
      }
      const left = deadlineAt - deps.now()
      if (left <= 0) {
        stop = "deadline"
        break
      }
      attempts++
      lastAttemptAt = deps.now()
      const byDeadline = left < o.attempt_timeout_ms
      const result = await attempt(deps, o, url, Math.min(o.attempt_timeout_ms, left), byDeadline ? "deadline" : "attempt_timeout")
      if (result.state === "fetched") {
        received += result.bytes.byteLength
        return { kind, url, nct_id: nctId, state: "fetched", reason: null, attempts, http_status: result.status, retrieved_at: result.retrievedAt, bytes: result.bytes }
      }
      last = result
      if (result.state === "timeout" && byDeadline) stop = "deadline"
      if (!result.retryable) break
    }
    if (last === null) {
      if (stop === null) throw new Error("unreachable: no attempt and no stop")
      return notRequested(kind, url, nctId, stop)
    }
    return { kind, url, nct_id: nctId, state: last.state, reason: last.reason, attempts, http_status: last.status, retrieved_at: null, bytes: null }
  }
}

/**
 * One ClinicalTrials.gov search: the version once, the id pages (at most pages_max), then each distinct listed id's
 * record (at most studies_max), in that order, `pace_ms` apart, every attempt within `deadline_ms` and preceded by
 * `deps.halt()`. Every request is in the capture: a failed one with its state and reason, an unrequested one as
 * not_requested with why. Throws TrialRecordError("invalid") for options checkTrialOptions refuses, before any request.
 */
export async function searchTrials(options: TrialSearchOptions, deps: SearchDeps): Promise<TrialCapture> {
  const o = checkTrialOptions(options)
  const urls = ctgovUrls(o)
  const get = requester(o, deps)
  const requests: CapturedRequest[] = [await get("version", urls.version, null)]
  const listed = new Set<string>()
  let token: string | null = null
  for (let page = 1; page <= o.pages_max + 1; page++) {
    const url = urls.page(token)
    if (page > o.pages_max) {
      requests.push(notRequested("page", url, null, "page_cap"))
      break
    }
    const got = await get("page", url, null)
    requests.push(got)
    // A page that fails to parse keeps its bytes (the build records it bad_response); paging stops there.
    const parsed = got.bytes === null ? null : parseTrialPage(got.bytes, page === 1, o.page_size)
    if (parsed === null || "problem" in parsed) break
    for (const id of parsed.ids) if (NCT_ID.test(id)) listed.add(id)
    if (parsed.next_page_token === null) break
    token = parsed.next_page_token
  }
  for (const [n, id] of [...listed].entries()) {
    requests.push(n >= o.studies_max ? notRequested("study", urls.study(id), id, "study_cap") : await get("study", urls.study(id), id))
  }
  return { options: o, requests }
}
