// 007d's known-treatment overlap result as its own versioned run record (slice 008b), closing roadmap §9.5.
// Like lib/candidate-records.ts: the result is external data, validated by 007d's strict parser plus
// 007a's text rules and refused (OverlapRecordError) before any SQL; what we read back is our own data,
// so the read checks are asserts. The result is stored verbatim: a `no_evidence`, `choose` or
// `unresolved` result too, because its reason words are the answer.

import { and, asc, eq } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, PinSchema, sha256, text, type Pin } from "./candidate-records"
import { parseTreatmentOverlapResult } from "./candidate-service"
import type { TreatmentOverlapResult } from "./candidate-types"
import type { Db } from "./db"
import { overlapRecords, runs } from "./db-schema"
import { isRunId } from "./runs"

/** The worker's 512 KiB result cap plus the wrapper; RA at top_k 100 is about 160 KB. Refused, never truncated. */
export const OVERLAP_RECORD_BYTES_MAX = 640 * 1024
export const OVERLAP_RECORD_VERSION = 1

export type OverlapRecordErrorKind = "invalid" | "over_cap" | "unsupported_version"

/** A refused save or an unreadable record. The message names the failing path only, so it is safe to log. */
export class OverlapRecordError extends Error {
  name = "OverlapRecordError"
  readonly kind: OverlapRecordErrorKind
  constructor(kind: OverlapRecordErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

export interface OverlapRecordV1 {
  record_version: 1
  request: { query: string; top_k: number }
  job_id: string
  /** ISO-8601 with an offset, as given. */
  recorded_at: string
  /** sha256 of the canonical JSON of `result`. */
  result_sha256: string
  result_bytes: number
  code: { web: Pin; stage1: Pin }
  policy: Pin
  result: TreatmentOverlapResult
}

export interface PreparedOverlapRecord {
  record: OverlapRecordV1
  /** canonicalJson(record) */
  recordJson: string
  recordSha256: string
}

export interface SavedOverlapRecord {
  id: string
  runId: string
  record: OverlapRecordV1
}

const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)
const RequestSchema = z.strictObject({ query: text, top_k: z.number().int().nonnegative() })
const CodeSchema = z.strictObject({ web: PinSchema, stage1: PinSchema })
const recordedAtSchema = z.iso.datetime({ offset: true })

const InputSchema = z.strictObject({
  request: RequestSchema,
  jobId: text.min(1),
  recordedAt: recordedAtSchema,
  result: z.unknown(),
  code: CodeSchema,
  policy: PinSchema,
})

// `result` was parsed by 007d's strict parser before it was written; reading it back checks its hash (openRecord), not the parse again,
// so a tampered result is found by the hash and by compareStoredToArtifact, not by an arithmetic rule it happens to break.
const RecordV1Schema = z.strictObject({
  record_version: z.literal(OVERLAP_RECORD_VERSION),
  request: RequestSchema,
  job_id: text.min(1),
  recorded_at: recordedAtSchema,
  result_sha256: sha256Hex,
  result_bytes: z.number().int().nonnegative(),
  code: CodeSchema,
  policy: PinSchema,
  result: z.custom<TreatmentOverlapResult>((value) => typeof value === "object" && value !== null && !Array.isArray(value)),
})

const refuse = (path: string, rule: string) => new OverlapRecordError("invalid", `input.${path}: ${rule}`)

/** jsonb cannot store \u0000 or a lone surrogate (007a's rule), in a value or a key; `__proto__` would be lost by a record parse. */
function checkStorable(value: unknown, path: string): void {
  if (typeof value === "string") {
    if (!value.isWellFormed() || value.includes("\u0000")) throw refuse(path, "not storable text")
  } else if (Array.isArray(value)) {
    value.forEach((item, i) => checkStorable(item, `${path}[${i}]`))
  } else if (value !== null && typeof value === "object") {
    if (Object.hasOwn(value, "__proto__")) throw refuse(path, "reserved key")
    for (const [key, item] of Object.entries(value)) {
      if (!key.isWellFormed() || key.includes("\u0000")) throw refuse(path, "key is not storable text")
      checkStorable(item, `${path}.${/^\w{1,64}$/.test(key) ? key : "[…]"}`)
    }
  }
}

/** 007d's strict parser; its refusals are external data's, so they become `invalid`, never an assert. */
function parseResult(value: unknown, path: string): TreatmentOverlapResult {
  try {
    return parseTreatmentOverlapResult(value)
  } catch (error) {
    const reason = error instanceof Error ? error.message.replace(/^bad_response: /, "") : "does not parse"
    throw refuse(path, reason)
  }
}

/**
 * Pure. input: `{ request, jobId, recordedAt, result, code, policy }`. Throws OverlapRecordError
 * ("invalid", or "over_cap" past OVERLAP_RECORD_BYTES_MAX); refuses a result for another query or top_k
 * than the request's.
 */
export function prepareOverlapRecord(input: unknown): PreparedOverlapRecord {
  const parsedInput = InputSchema.safeParse(input)
  if (!parsedInput.success) {
    const issue = parsedInput.error.issues[0]
    const path = issue.path.map((p) => (typeof p === "number" ? `[${p}]` : /^\w{1,64}$/.test(String(p)) ? `.${String(p)}` : "[…]")).join("")
    throw new OverlapRecordError("invalid", `input${path}: ${issue.code}`)
  }
  const { request, jobId, recordedAt, code, policy } = parsedInput.data
  checkStorable(parsedInput.data.result, "result")
  const result = parseResult(parsedInput.data.result, "result")
  if (result.query !== request.query) throw refuse("request.query", "differs from result.query")
  if (result.settings.top_k !== request.top_k) throw refuse("request.top_k", "differs from result.settings.top_k")
  const resultJson = canonicalJson(result)
  const record: OverlapRecordV1 = {
    record_version: OVERLAP_RECORD_VERSION,
    request,
    job_id: jobId,
    recorded_at: recordedAt,
    result_sha256: sha256(resultJson),
    result_bytes: Buffer.byteLength(resultJson, "utf8"),
    code,
    policy,
    result,
  }
  const recordJson = canonicalJson(record)
  const bytes = Buffer.byteLength(recordJson, "utf8")
  if (bytes > OVERLAP_RECORD_BYTES_MAX) {
    throw new OverlapRecordError("over_cap", `record: ${bytes} bytes > ${OVERLAP_RECORD_BYTES_MAX}`)
  }
  return { record, recordJson, recordSha256: sha256(recordJson) }
}

interface StoredOverlap {
  id: string
  runId: string
  record: unknown
  recordSha256: string
}

/** Dispatch on the record version, parse, then check the record against what was written (paired with prepareOverlapRecord). */
function openRecord(stored: StoredOverlap, runId: string): SavedOverlapRecord {
  const at = `overlap record ${stored.id}`
  const version = typeof stored.record === "object" && stored.record !== null && "record_version" in stored.record ? stored.record.record_version : undefined
  if (version !== OVERLAP_RECORD_VERSION) throw new OverlapRecordError("unsupported_version", `${at}: record_version`)
  const parsed = RecordV1Schema.safeParse(stored.record)
  assert(parsed.success, `${at}: stored record does not parse`)
  assert(sha256(canonicalJson(stored.record)) === stored.recordSha256, `${at}: stored record_sha256 differs from the hash of its record`)
  assert(stored.runId === runId, `${at}: record and run ids disagree`)
  const resultJson = canonicalJson(parsed.data.result)
  assert(sha256(resultJson) === parsed.data.result_sha256, `${at}: stored result_sha256 differs from the hash of its result`)
  assert(Buffer.byteLength(resultJson, "utf8") === parsed.data.result_bytes, `${at}: stored result_bytes differ from the size of its result`)
  return { id: stored.id, runId, record: parsed.data }
}

/**
 * The records of the caller's run, each re-hashed (record and result), oldest first. Null when the run is
 * not the caller's or runId is not a uuid; [] for a run with none. One SQL statement.
 */
export async function getRunOverlapRecord(db: Db, ownerId: string, runId: string): Promise<SavedOverlapRecord[] | null> {
  if (!isRunId(runId)) return null
  // Postgres matches a uuid in any case but returns it lower case; the read checks compare strings.
  const id = runId.toLowerCase()
  // The run row comes back even without records, which tells "none" from "not yours".
  const rows = await db
    .select({ id: overlapRecords.id, runId: overlapRecords.runId, record: overlapRecords.record, recordSha256: overlapRecords.recordSha256 })
    .from(runs)
    .leftJoin(overlapRecords, eq(overlapRecords.runId, runs.id))
    .where(and(eq(runs.id, id), eq(runs.ownerId, ownerId)))
    .orderBy(asc(overlapRecords.createdAt), asc(overlapRecords.id))
  if (rows.length === 0) return null
  if (rows[0].id === null) return []
  return rows.map((stored) => {
    assert(stored.id !== null && stored.runId !== null && stored.recordSha256 !== null, "a joined overlap record has null columns")
    return openRecord({ id: stored.id, runId: stored.runId, record: stored.record, recordSha256: stored.recordSha256 }, id)
  })
}
