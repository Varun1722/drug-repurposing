// What came of one stage 1 stage (slice 008b): the artifact's state and per-source statuses, whether its
// records were saved, and the three states read together (execution on stage_jobs, artifact and save on
// stage_results, acceptance a separate column nothing here writes).
//
// The artifact is external data: it is classified, pin-checked and validated (by lib/candidate-records.ts
// and lib/overlap-records.ts) before any record is written, and a refusal is recorded, never thrown. What
// we read back is our own data, so the read checks are asserts. Missingness: a value the worker sent as
// `null` stays `null`, its status word stays in `sources`, and nothing here computes, fills in or
// defaults a rank, percentile or score.
//
// One SQL statement per save and per read (neon-http has no transactions). Model:
// formal/job-protocol/JobProtocol.tla (SaveRead/SaveWrite, Lose, Sweep).

import { randomUUID } from "node:crypto"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import {
  canonicalJson,
  CandidateRecordError,
  CANDIDATES_PER_RUN_MAX,
  prepareCandidateRecords,
  runCapViolation,
  sha256,
  type Pin,
  type RunManifestV1,
  type SavedCandidate,
} from "./candidate-records"
import { STAGE1_STEPS, type Stage1JobKind } from "./candidate-service"
import type { Db } from "./db"
import {
  ACCEPTANCE_STATES,
  ANSWER_STATUSES,
  ARTIFACT_STATES,
  SAVE_STATES,
  STAGE_RESULT_SAVE_REASONS,
  UNVERIFIED_SAVE_REASONS,
} from "./db-schema"
import { OverlapRecordError, prepareOverlapRecord, type SavedOverlapRecord } from "./overlap-records"
import { isRunId } from "./runs"
import {
  openStageJobRow,
  STAGE1_CANDIDATES_STEP,
  STAGE1_TREATMENT_OVERLAP_STEP,
  type StageJob,
  type StageJobKey,
  type StageJobReason,
  type StageJobStopReason,
  type StoredStageJobRow,
} from "./stage-jobs"

export { ACCEPTANCE_STATES, ANSWER_STATUSES, ARTIFACT_STATES, SAVE_STATES, STAGE_RESULT_SAVE_REASONS } from "./db-schema"
export type Stage1Kind = Stage1JobKind
export type ArtifactState = (typeof ARTIFACT_STATES)[number]
export type AnswerStatus = (typeof ANSWER_STATUSES)[number]
export type SaveState = (typeof SAVE_STATES)[number]
export type SaveReason = (typeof STAGE_RESULT_SAVE_REASONS)[number]
export type Acceptance = (typeof ACCEPTANCE_STATES)[number]
export interface SourceStatus {
  source: "matrix" | "txgnn" | "treatment_overlap"
  status: string
  reason: string | null
}
export interface StageResult {
  id: string
  runId: string
  step: string
  round: number
  stageJobId: string | null
  artifactState: ArtifactState
  sources: SourceStatus[]
  saveState: SaveState
  saveReason: SaveReason | null
  /** The worker's `result.status` verbatim; null only when no artifact was read (artifact `unverified`). */
  answerStatus: AnswerStatus | null
  /** source_pin_mismatch only: the first differing pin, as the pinned value and the artifact's. */
  saveDetail: { pinned: unknown; received: unknown } | null
  manifestId: string | null
  overlapRecordId: string | null
  nSaved: number
  acceptance: Acceptance
  createdAt: Date
}

// ---------- source pins ----------

export interface Stage1SourcePins {
  matrix: { snapshot_id: string; reference_revisions: Record<string, string> }
  txgnn: { table_id: string }
  overlap: { matrix_revision: string; drug_list_revision: string; disease_list_revision: string; nodes_sha256: string }
}

/**
 * The data the saved science came from, from the recorded fixtures (tests/fixtures/candidate-ra.recorded.json,
 * treatment-overlap-ra.recorded.json). A result from other data is not saved (`source_pin_mismatch`), so a
 * deployed worker that quietly moved to other data is never saved as the same science. Updating a pin is a
 * reviewed code change.
 */
export const STAGE1_SOURCE_PINS: Stage1SourcePins = {
  matrix: {
    snapshot_id: "d6b121bf38112cf28e7c813d0a062651757c52a1",
    reference_revisions: {
      disease_list: "c302a048c4018c94c855635a14849ca4a848e95f",
      drug_list: "25640b38181d9953566f21aa7d363b13ab4640be",
    },
  },
  txgnn: { table_id: "txgnn-dev-scores-ebfafbbee312" },
  overlap: {
    matrix_revision: "d6b121bf38112cf28e7c813d0a062651757c52a1",
    drug_list_revision: "25640b38181d9953566f21aa7d363b13ab4640be",
    disease_list_revision: "c302a048c4018c94c855635a14849ca4a848e95f",
    nodes_sha256: "18ebcf24887e8529b95c7a7c96c81089cc7c5ba22d53a5c05d56480331961af8",
  },
}

const CandidatePinsSchema = z.object({
  matrix: z.object({ snapshot_id: z.string(), reference_revisions: z.record(z.string(), z.string()) }),
  txgnn: z.object({ source: z.object({ table_id: z.string() }).nullable() }).nullable(),
})
const OverlapPinsSchema = z.object({
  snapshot: z.object({
    matrix_revision: z.string(),
    drug_list_revision: z.string(),
    disease_list_revision: z.string(),
    nodes_sha256: z.string(),
  }),
})

export interface SourcePinDifference {
  field: string
  pinned: unknown
  received: unknown
}

/** The first pin the result's own data does not match, with both values, or null. The worker's data is external, so this is validation, not an assert. A result with no pins at all differs with `received: null`. */
export function sourcePinDifference(kind: Stage1Kind, result: unknown, pins: Stage1SourcePins): SourcePinDifference | null {
  if (kind === "candidates") {
    const parsed = CandidatePinsSchema.safeParse(result)
    if (!parsed.success) return { field: "matrix", pinned: pins.matrix, received: null }
    const { matrix, txgnn } = parsed.data
    if (matrix.snapshot_id !== pins.matrix.snapshot_id) {
      return { field: "matrix.snapshot_id", pinned: pins.matrix.snapshot_id, received: matrix.snapshot_id }
    }
    if (canonicalJson(matrix.reference_revisions) !== canonicalJson(pins.matrix.reference_revisions)) {
      return { field: "matrix.reference_revisions", pinned: pins.matrix.reference_revisions, received: matrix.reference_revisions }
    }
    // A matrix_only request or a disease TxGNN lacks has no source to pin.
    const tableId = txgnn?.source?.table_id
    if (tableId !== undefined && tableId !== pins.txgnn.table_id) {
      return { field: "txgnn.source.table_id", pinned: pins.txgnn.table_id, received: tableId }
    }
    return null
  }
  const parsed = OverlapPinsSchema.safeParse(result)
  if (!parsed.success) return { field: "snapshot", pinned: pins.overlap, received: null }
  for (const field of ["matrix_revision", "drug_list_revision", "disease_list_revision", "nodes_sha256"] as const) {
    if (parsed.data.snapshot[field] !== pins.overlap[field]) {
      return { field: `snapshot.${field}`, pinned: pins.overlap[field], received: parsed.data.snapshot[field] }
    }
  }
  return null
}

/** The same difference as one line, for the error report. */
export function sourcePinMismatch(kind: Stage1Kind, result: unknown, pins: Stage1SourcePins): string | null {
  const diff = sourcePinDifference(kind, result, pins)
  return diff === null ? null : `${diff.field}: pinned ${canonicalJson(diff.pinned)}, got ${canonicalJson(diff.received)}`
}

// ---------- classification ----------

const CandidatesClassifySchema = z.object({
  status: z.enum(["ok", "choose", "unresolved", "not_covered"]),
  matrix: z.object({ status: z.string() }),
  txgnn: z.object({ status: z.string() }).nullable(),
})
const CandidatesRequestShape = z.object({ matrix_only: z.boolean() })
const OverlapClassifySchema = z.object({ status: z.enum(ANSWER_STATUSES), reason: z.string().nullable() })

/** A source the request switched off is not missing; any other source that is not ok makes the artifact partial. */
const MATRIX_ONLY_REASON = "matrix_only_request"
const failing = (s: SourceStatus) => s.status !== "ok" && s.reason !== MATRIX_ONLY_REASON

export interface Classified {
  artifactState: ArtifactState
  sources: SourceStatus[]
  answerStatus: AnswerStatus | null
}

/** The result lacks the fields classifyArtifact reads: external data, so a refusal, not an assert. */
export class ArtifactShapeError extends Error {}

/**
 * Pure. candidates: `result` is a CombinedResult; treatment_overlap: a TreatmentOverlapResult. `answerStatus`
 * is result.status verbatim. complete = status "ok" and every requested source "ok"; partial = status "ok" and a
 * requested source not "ok" (a both-models request whose txgnn block is null gives `{txgnn, absent, block_null}`,
 * our word for a block the worker did not send); no_answer = status not "ok", with no sources (none ran). A
 * matrix_only request gives `{source: "txgnn", status: "not_run", reason: "matrix_only_request"}` and does not
 * make the artifact partial. Throws ArtifactShapeError when the result lacks the fields it classifies by.
 */
export function classifyArtifact(kind: Stage1Kind, request: unknown, result: unknown): Classified {
  if (kind === "treatment_overlap") {
    const r = OverlapClassifySchema.safeParse(result)
    if (!r.success) throw new ArtifactShapeError("classifyArtifact: an overlap result has no status")
    if (r.data.status !== "ok") return { artifactState: "no_answer", sources: [], answerStatus: r.data.status }
    return {
      artifactState: "complete",
      sources: [{ source: "treatment_overlap", status: "ok", reason: r.data.reason }],
      answerStatus: "ok",
    }
  }
  const r = CandidatesClassifySchema.safeParse(result)
  const req = CandidatesRequestShape.safeParse(request)
  if (!r.success || !req.success) throw new ArtifactShapeError("classifyArtifact: a candidates result or request lacks its status fields")
  const answerStatus = r.data.status
  if (answerStatus !== "ok") return { artifactState: "no_answer", sources: [], answerStatus }
  const sources: SourceStatus[] = [{ source: "matrix", status: r.data.matrix.status, reason: null }]
  if (req.data.matrix_only) {
    sources.push({ source: "txgnn", status: "not_run", reason: MATRIX_ONLY_REASON })
  } else {
    sources.push(
      r.data.txgnn === null
        ? { source: "txgnn", status: "absent", reason: "block_null" }
        : { source: "txgnn", status: r.data.txgnn.status, reason: null }
    )
  }
  return { artifactState: sources.some(failing) ? "partial" : "complete", sources, answerStatus }
}

// ---------- comparison with the worker's output ----------

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** The path of the first difference between two JSON values, or null when their canonical forms are equal. */
function firstDifference(a: unknown, b: unknown, path: string): string | null {
  if (canonicalJson(a) === canonicalJson(b)) return null
  if (isObject(a) && isObject(b)) {
    for (const key of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const diff = firstDifference(a[key], b[key], `${path}.${key}`)
      if (diff !== null) return diff
    }
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}.length: stored ${a.length}, artifact ${b.length}`
    for (let i = 0; i < a.length; i++) {
      const diff = firstDifference(a[i], b[i], `${path}[${i}]`)
      if (diff !== null) return diff
    }
  }
  return `${path}: stored ${clip(a)}, artifact ${clip(b)}`
}

const clip = (value: unknown) => {
  const text = value === undefined ? "undefined" : canonicalJson(value)
  return text.length > 60 ? `${text.slice(0, 60)}…` : text
}

/** Every field of the result but the three ranked lists: what a manifest keeps. */
const RANKED_LISTS = new Set(["candidates", "known_controls", "excluded"])
const OVERLAP_BLOCKS = ["population", "common_pool", "knowledge", "n_donors", "donors"] as const

/** What the stage committed: the job id, the request and the code pins the records must carry. */
export interface CommittedInput {
  jobId: string
  request: unknown
  code: { web: Pin; stage1: Pin }
}
export interface StoredCandidates {
  /** The stage's manifest, read by `stage_results.manifest_id`, so zero rows is not vacuous. */
  manifest: RunManifestV1
  /** The rows under that manifest. */
  rows: SavedCandidate[]
}

const field = (value: unknown, key: string): unknown => (isObject(value) ? value[key] : undefined)

/** Asserts the stored and artifact values are equal, naming the path of the first difference. */
function same(what: string, path: string, stored: unknown, artifact: unknown): void {
  const diff = firstDifference(stored, artifact, path)
  assert(diff === null, `saved ${what} differs from the artifact at ${diff}`)
}

function checkCommitted(what: string, stored: { job_id: string; request: unknown; code: unknown }, committed: CommittedInput): void {
  assert(stored.job_id === committed.jobId, `saved ${what} job_id differs from the committed job's`)
  const request = firstDifference(stored.request, committed.request, "request")
  assert(request === null, `saved ${what} differs from the committed request at ${request}`)
  const code = firstDifference(stored.code, committed.code, "code")
  assert(code === null, `saved ${what} differs from the committed code at ${code}`)
}

/**
 * Pure. Throws AssertionError, its message naming the first difference, unless the saved records equal the
 * artifact and what the stage committed. candidates: the manifest's whole envelope (every field but the
 * ranked lists), result hash and bytes, job id, request and code, even when there are no rows; then every
 * artifact row's canonical JSON equals the stored row of the same drug, same count. treatment_overlap: field by
 * field first (result.status, result.reason, snapshot.nodes_sha256, settings.top_k, controls, each row's every
 * field, the population, common_pool, knowledge, n_donors and donors blocks), then the record's job id,
 * request and code, and the whole result's hash last.
 */
export function compareStoredToArtifact(kind: "candidates", stored: StoredCandidates, result: unknown, committed: CommittedInput): void
export function compareStoredToArtifact(kind: "treatment_overlap", stored: SavedOverlapRecord, result: unknown, committed: CommittedInput): void
export function compareStoredToArtifact(
  kind: Stage1Kind,
  stored: StoredCandidates | SavedOverlapRecord,
  result: unknown,
  committed: CommittedInput
): void {
  assert(isObject(result), "artifact is not an object")
  if (kind === "candidates") {
    assert("manifest" in stored, "candidates comparison needs the saved manifest and rows")
    compareCandidates(stored, result, committed)
  } else {
    assert("record" in stored, "overlap comparison needs the saved record")
    compareOverlap(stored, result, committed)
  }
}

function compareCandidates(stored: StoredCandidates, result: Record<string, unknown>, committed: CommittedInput): void {
  const { manifest } = stored
  const envelope = Object.fromEntries(Object.entries(result).filter(([key]) => !RANKED_LISTS.has(key)))
  same("manifest", "envelope", manifest.envelope, envelope)
  const json = canonicalJson(result)
  assert(manifest.result_sha256 === sha256(json), "saved manifest result_sha256 differs from the artifact's")
  assert(manifest.result_bytes === Buffer.byteLength(json, "utf8"), "saved manifest result_bytes differs from the artifact's")
  checkCommitted("manifest", manifest, committed)
  const rows = result.candidates
  assert(Array.isArray(rows), "artifact has no candidates list")
  assert(stored.rows.length === rows.length, `saved candidates: ${stored.rows.length} rows, the artifact has ${rows.length}`)
  const byDrug = new Map(rows.map((row) => [isObject(row) ? row.drug_ec_id : undefined, row]))
  assert(byDrug.size === rows.length, "artifact candidates repeat a drug")
  const seen = new Set<string>()
  for (const saved of stored.rows) {
    assert(saved.manifestId === stored.rows[0].manifestId, "saved candidates come from more than one manifest")
    const drug = saved.row.drug_ec_id
    assert(!seen.has(drug), `saved candidates repeat ${drug}`)
    seen.add(drug)
    assert(byDrug.has(drug), `saved candidate ${drug} is not in the artifact`)
    const diff = firstDifference(saved.row, byDrug.get(drug), "")
    assert(diff === null, `saved candidate ${drug} differs from the artifact at row${diff}`)
  }
}

function compareOverlap(stored: SavedOverlapRecord, result: Record<string, unknown>, committed: CommittedInput): void {
  const record = stored.record
  const saved = record.result as unknown as Record<string, unknown>
  // Field by field first so a failure names its path; the whole-result hash is the last net.
  same("overlap", "result.status", saved.status, result.status)
  same("overlap", "result.reason", saved.reason, result.reason)
  same("overlap", "snapshot.nodes_sha256", field(saved.snapshot, "nodes_sha256"), field(result.snapshot, "nodes_sha256"))
  same("overlap", "settings.top_k", field(saved.settings, "top_k"), field(result.settings, "top_k"))
  same("overlap", "controls", saved.controls, result.controls)
  const rows = result.rows
  assert(Array.isArray(rows), "artifact has no rows list")
  assert(record.result.rows.length === rows.length, `saved overlap rows: ${record.result.rows.length}, the artifact has ${rows.length}`)
  record.result.rows.forEach((row, i) => same("overlap", `rows[${i}]`, row, rows[i]))
  for (const block of OVERLAP_BLOCKS) same("overlap", block, saved[block], result[block])
  checkCommitted("overlap record", record, committed)
  const json = canonicalJson(result)
  assert(record.result_sha256 === sha256(json), "saved overlap record result_sha256 differs from the artifact's")
  assert(record.result_bytes === Buffer.byteLength(json, "utf8"), "saved overlap record result_bytes differs from the artifact's")
  assert(sha256(canonicalJson(record.result)) === sha256(json), "saved overlap result hash differs from the artifact's")
}

// ---------- stored rows ----------

interface StoredResultRow {
  id: string
  run_id: string
  step: string
  round: number
  stage_job_id: string | null
  artifact_state: string
  sources: unknown
  save_state: string
  save_reason: string | null
  answer_status: string | null
  save_detail: unknown
  manifest_id: string | null
  overlap_record_id: string | null
  n_saved: number
  acceptance: string
  created_at: Date | string
}

const SourcesSchema = z.array(
  z.strictObject({
    source: z.enum(["matrix", "txgnn", "treatment_overlap"]),
    status: z.string(),
    reason: z.string().nullable(),
  })
)

const includes = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value)

/** The table's CHECKs re-checked on a row we read: a read-side pair check. */
function openResult(row: StoredResultRow): StageResult {
  const at = `stage result ${row.id}`
  assert(includes(ARTIFACT_STATES, row.artifact_state), `${at}: unknown artifact_state`)
  assert(row.answer_status === null || includes(ANSWER_STATUSES, row.answer_status), `${at}: unknown answer_status`)
  assert(includes(SAVE_STATES, row.save_state), `${at}: unknown save_state`)
  assert(row.save_reason === null || includes(STAGE_RESULT_SAVE_REASONS, row.save_reason), `${at}: unknown save_reason`)
  assert(includes(ACCEPTANCE_STATES, row.acceptance), `${at}: unknown acceptance`)
  assert(row.step === STAGE1_CANDIDATES_STEP || row.step === STAGE1_TREATMENT_OVERLAP_STEP, `${at}: unknown step`)
  const sources = SourcesSchema.safeParse(row.sources)
  assert(sources.success, `${at}: sources is not a list of {source, status, reason}`)
  const saved = row.save_state === "saved"
  const record = row.manifest_id !== null || row.overlap_record_id !== null
  assert(saved === (row.save_reason === null), `${at}: saved iff no save_reason`)
  assert(saved === record, `${at}: saved iff a record id is set`)
  assert(row.manifest_id === null || row.overlap_record_id === null, `${at}: both a manifest and an overlap record`)
  assert(!saved || row.stage_job_id !== null, `${at}: saved without a job`)
  const noAnswer = row.artifact_state === "no_answer"
  const unverified = row.artifact_state === "unverified"
  assert(row.manifest_id === null || (row.step === STAGE1_CANDIDATES_STEP && !noAnswer && !unverified), `${at}: manifest on the wrong step or a no_answer artifact`)
  assert(row.overlap_record_id === null || row.step === STAGE1_TREATMENT_OVERLAP_STEP, `${at}: overlap record on the wrong step`)
  assert(unverified === (row.answer_status === null), `${at}: unverified iff no answer_status`)
  assert(noAnswer === (row.answer_status !== null && row.answer_status !== "ok"), `${at}: no_answer iff the answer status is not ok`)
  assert(
    row.save_reason === null || !includes(UNVERIFIED_SAVE_REASONS, row.save_reason) || unverified,
    `${at}: ${row.save_reason} with a trusted artifact`
  )
  assert(
    !unverified || (row.save_reason !== null && row.save_reason !== "no_answer" && row.save_reason !== "source_pin_mismatch"),
    `${at}: unverified artifact on a row that read one`
  )
  assert(row.save_reason !== "no_answer" || noAnswer, `${at}: save_reason no_answer without a no_answer artifact`)
  assert((sources.data.length === 0) === (noAnswer || unverified), `${at}: sources are empty iff no source ran or was trusted`)
  if (!noAnswer && !unverified) assert((row.artifact_state === "partial") === sources.data.some(failing), `${at}: partial iff a requested source is not ok`)
  const detail = row.save_detail
  assert(
    detail === null || (row.save_reason === "source_pin_mismatch" && isObject(detail) && "pinned" in detail && "received" in detail),
    `${at}: save_detail only for source_pin_mismatch, as {pinned, received}`
  )
  assert(row.n_saved >= 0 && row.n_saved <= CANDIDATES_PER_RUN_MAX && (saved || row.n_saved === 0), `${at}: n_saved out of range`)
  return {
    id: row.id,
    runId: row.run_id,
    step: row.step,
    round: row.round,
    stageJobId: row.stage_job_id,
    artifactState: row.artifact_state,
    sources: sources.data,
    saveState: row.save_state,
    saveReason: row.save_reason,
    answerStatus: row.answer_status,
    saveDetail: isObject(detail) ? { pinned: detail.pinned, received: detail.received } : null,
    manifestId: row.manifest_id,
    overlapRecordId: row.overlap_record_id,
    nSaved: row.n_saved,
    acceptance: row.acceptance,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
  }
}

async function rowsOf<T>(db: Db, query: SQL): Promise<T[]> {
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  return ((await db.execute(query)) as unknown as { rows: T[] }).rows
}

function checkKey(key: StageJobKey, kind?: Stage1Kind): void {
  assert(isRunId(key.runId), "stage result key: runId is not a uuid")
  assert(key.step === STAGE1_CANDIDATES_STEP || key.step === STAGE1_TREATMENT_OVERLAP_STEP, "stage result key: unknown step")
  assert(Number.isSafeInteger(key.round) && key.round > 0, "stage result key: round is not positive")
  assert(kind === undefined || key.step === STAGE1_STEPS[kind], "stage result key: step is not the kind's")
}

// ---------- writes ----------

const UNVERIFIED: Classified = { artifactState: "unverified", sources: [], answerStatus: null }

/** First writer wins: the no-op DO UPDATE returns the row that is already there. */
const FIRST_WRITER = sql`ON CONFLICT (run_id, step, round) DO UPDATE SET run_id = stage_results.run_id`

/**
 * Insert a not_saved row; the first writer wins and the existing row is returned. `stageJobId` is null only
 * when no job row exists (reserve never reached the service). The artifact is `unverified` with no sources and no
 * answer status: nothing of it was read or trusted.
 */
export async function recordNotSaved(
  db: Db,
  key: StageJobKey,
  stageJobId: string | null,
  reason: SaveReason
): Promise<StageResult> {
  checkKey(key)
  assert(includes(STAGE_RESULT_SAVE_REASONS, reason), "unknown save reason")
  assert(reason !== "no_answer", "no_answer is the worker's answer; a row with no artifact cannot say it")
  const rows = await rowsOf<StoredResultRow>(
    db,
    sql`INSERT INTO stage_results (run_id, step, round, stage_job_id, artifact_state, sources, save_state, save_reason, n_saved)
      SELECT id, ${key.step}::text, ${key.round}::integer, ${stageJobId}::uuid, 'unverified', '[]'::jsonb, 'not_saved', ${reason}::text, 0
      FROM runs WHERE id = ${key.runId}::uuid
      ${FIRST_WRITER}
      RETURNING *`
  )
  assert(rows.length === 1, "not_saved stage result: the run does not exist")
  return openResult(rows[0])
}

/** The not_saved row of a run the caller owns, with the artifact's own classification; null when the run is not the caller's. */
async function notSaved(
  db: Db,
  ownerId: string,
  key: StageJobKey,
  reason: SaveReason,
  classified: Classified,
  detail: { pinned: unknown; received: unknown } | null = null
): Promise<StageResult | null> {
  const rows = await rowsOf<StoredResultRow>(
    db,
    sql`WITH owner AS (SELECT id FROM runs WHERE id = ${key.runId}::uuid AND owner_id = ${ownerId})
      INSERT INTO stage_results (run_id, step, round, stage_job_id, artifact_state, sources, answer_status, save_state, save_reason, save_detail, n_saved)
      SELECT owner.id, ${key.step}::text, ${key.round}::integer,
        (SELECT id FROM stage_jobs WHERE run_id = owner.id AND step = ${key.step} AND round = ${key.round}),
        ${classified.artifactState}::text, ${JSON.stringify(classified.sources)}::jsonb, ${classified.answerStatus}::text,
        'not_saved', ${reason}::text, ${detail === null ? null : JSON.stringify(detail)}::jsonb, 0
      FROM owner
      ${FIRST_WRITER}
      RETURNING *`
  )
  return rows.length === 0 ? null : openResult(rows[0])
}

export interface SaveStageInput {
  kind: Stage1Kind
  /** CandidatesRequest | TreatmentOverlapRequest (v1 wire shape). */
  request: unknown
  /** The committed stage_jobs.remote_job_id. */
  jobId: string
  /** ISO-8601 with an offset. */
  recordedAt: string
  /** The artifact's parsed JSON. */
  result: unknown
  code: { web: Pin; stage1: Pin }
  policy: Pin
  /** Candidates only; ignored for overlap. */
  budget: Pin
  pins?: Stage1SourcePins
}

interface SaveContext {
  key: StageJobKey
  runId: string
  ownerId: string
  classified: Classified
  input: SaveStageInput
}

/** The caller's run and the stage's job: a save needs both. */
function ownerAndJob(ctx: SaveContext): SQL {
  return sql`owner AS (SELECT id FROM runs WHERE id = ${ctx.runId}::uuid AND owner_id = ${ctx.ownerId}),
    job AS (SELECT id FROM stage_jobs WHERE run_id = ${ctx.runId}::uuid AND step = ${ctx.key.step} AND round = ${ctx.key.round})`
}

/** The statement's last SELECT: the caller's run (always one row when owned), and the stage_results row if one is there. */
const OWNED_RESULT = sql`SELECT owner.id AS owner_run_id, r.* FROM owner LEFT JOIN r ON true`

/** The records of a candidates result and the stage_results row naming their manifest, as one statement. Throws a record refusal. */
function candidatesStatement(ctx: SaveContext): SQL {
  const { key, classified, input } = ctx
  const prepared = prepareCandidateRecords({
    request: input.request,
    jobId: input.jobId,
    recordedAt: input.recordedAt,
    result: input.result,
    code: input.code,
    policy: input.policy,
    budget: input.budget,
    parentRunId: null,
  })
  const manifestSha = sha256(prepared.manifestJson)
  const rows = JSON.stringify(prepared.rows.map((r) => ({ drug: r.row.drug_ec_id, body: r.row, sha: sha256(r.rowJson) })))
  // The manifest id is chosen here so the stage_results row can name it in the same statement; an identical manifest
  // already stored (saveRecordedCandidate's) keeps its own id, which the coalesce finds.
  return sql`WITH ${ownerAndJob(ctx)},
    r AS (
      INSERT INTO stage_results (id, run_id, step, round, stage_job_id, artifact_state, sources, answer_status, save_state, manifest_id, n_saved)
      SELECT ${randomUUID()}::uuid, owner.id, ${key.step}::text, ${key.round}::integer, job.id, ${classified.artifactState}::text,
        ${JSON.stringify(classified.sources)}::jsonb, ${classified.answerStatus}::text, 'saved',
        coalesce((SELECT id FROM run_manifests WHERE run_id = owner.id AND manifest_sha256 = ${manifestSha}), ${randomUUID()}::uuid),
        ${prepared.rows.length}::integer
      FROM owner JOIN job ON true
      ${FIRST_WRITER}
      RETURNING *, (xmax = 0) AS fresh
    ),
    m AS (
      INSERT INTO run_manifests (id, run_id, manifest, manifest_sha256)
      SELECT r.manifest_id, r.run_id, ${prepared.manifestJson}::jsonb, ${manifestSha}::text FROM r WHERE r.fresh
      ON CONFLICT (run_id, manifest_sha256) DO UPDATE SET manifest_sha256 = run_manifests.manifest_sha256
      RETURNING id, run_id
    ),
    c AS (
      INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
      SELECT m.run_id, m.id, 'candidates', e.drug, e.body, e.sha
      FROM m, jsonb_to_recordset(${rows}::jsonb) AS e(drug text, body jsonb, sha text)
      ON CONFLICT (manifest_id, list, drug_ec_id) DO UPDATE SET row_sha256 = candidate_hypotheses.row_sha256
      RETURNING id
    )
    ${OWNED_RESULT}`
}

/** The overlap record and the stage_results row naming it, as one statement. Throws a record refusal. */
function overlapStatement(ctx: SaveContext): SQL {
  const { key, classified, input } = ctx
  const prepared = prepareOverlapRecord({
    request: input.request,
    jobId: input.jobId,
    recordedAt: input.recordedAt,
    result: input.result,
    code: input.code,
    policy: input.policy,
  })
  return sql`WITH ${ownerAndJob(ctx)},
    r AS (
      INSERT INTO stage_results (id, run_id, step, round, stage_job_id, artifact_state, sources, answer_status, save_state, overlap_record_id, n_saved)
      SELECT ${randomUUID()}::uuid, owner.id, ${key.step}::text, ${key.round}::integer, job.id, ${classified.artifactState}::text,
        ${JSON.stringify(classified.sources)}::jsonb, ${classified.answerStatus}::text, 'saved',
        coalesce((SELECT id FROM overlap_records WHERE run_id = owner.id AND record_sha256 = ${prepared.recordSha256}), ${randomUUID()}::uuid),
        ${prepared.record.result.rows.length}::integer
      FROM owner JOIN job ON true
      ${FIRST_WRITER}
      RETURNING *, (xmax = 0) AS fresh
    ),
    o AS (
      INSERT INTO overlap_records (id, run_id, record, record_sha256)
      SELECT r.overlap_record_id, r.run_id, ${prepared.recordJson}::jsonb, ${prepared.recordSha256}::text FROM r WHERE r.fresh
      ON CONFLICT (run_id, record_sha256) DO UPDATE SET record_sha256 = overlap_records.record_sha256
      RETURNING id
    )
    ${OWNED_RESULT}`
}

async function savedRow(db: Db, query: SQL): Promise<StageResult | null> {
  const rows = await rowsOf<StoredResultRow & { owner_run_id: string }>(db, query)
  assert(rows.length <= 1, "one save returned more than one stage result")
  if (rows.length === 0) return null
  // The run is the caller's but nothing was written: the stage has no job row to hang the result on.
  assert(rows[0].id !== null, "stage result not written: the stage has no stage_jobs row")
  return openResult(rows[0])
}

/**
 * Save what a finished stage returned: ONE SQL statement writes the records and the stage_results row
 * together. The record insert is gated on the result insert being the first (`fresh`), so a result
 * already written, saved or not_saved, wins: a repeated call returns the same row and ids and writes
 * nothing, and a not_saved row written first keeps any record from appearing. The statement also needs
 * the caller's run and the stage's job row. A result that cannot be saved is recorded as a not_saved
 * row with its reason and returned: `no_answer` (a candidates result whose status is not ok),
 * `source_pin_mismatch`, `record_refused` (invalid, over a byte cap, or the per-run cap trigger). Null:
 * the run is not the caller's (nothing written). An AssertionError: the stage has no job row, or the
 * rows we wrote do not parse (our own bugs).
 */
export async function saveStageOutput(
  db: Db,
  ownerId: string,
  key: StageJobKey,
  input: SaveStageInput
): Promise<StageResult | null> {
  checkKey(key, input.kind)
  if (!isRunId(key.runId)) return null
  let classified: Classified
  try {
    classified = classifyArtifact(input.kind, input.request, input.result)
  } catch (error) {
    // Only a result that lacks the fields classified by is a refusal; anything else is our bug or the database's.
    if (error instanceof ArtifactShapeError) return notSaved(db, ownerId, key, "record_refused", UNVERIFIED)
    throw error
  }
  // A candidates result without an answer (`choose`, `unresolved`, `not_covered`) has no rows to save (007a).
  if (input.kind === "candidates" && classified.artifactState === "no_answer") {
    return notSaved(db, ownerId, key, "no_answer", classified)
  }
  const pin = sourcePinDifference(input.kind, input.result, input.pins ?? STAGE1_SOURCE_PINS)
  if (pin !== null) {
    return notSaved(db, ownerId, key, "source_pin_mismatch", classified, { pinned: pin.pinned, received: pin.received })
  }
  const ctx: SaveContext = { key, runId: key.runId.toLowerCase(), ownerId, classified, input }
  try {
    const statement = input.kind === "candidates" ? candidatesStatement(ctx) : overlapStatement(ctx)
    return await savedRow(db, statement)
  } catch (error) {
    // A refused record is an answer about the artifact, not a failure of the step: it is recorded (first writer wins).
    if (error instanceof CandidateRecordError || error instanceof OverlapRecordError || runCapViolation(error) !== null) {
      return notSaved(db, ownerId, key, "record_refused", classified)
    }
    throw error
  }
}

// ---------- reads ----------

export type ExecutionView =
  | { state: "not_started" }
  | {
      state: "reserved" | "submitted" | "done" | "failed" | "cancelled" | "stopped"
      reason: StageJobReason | StageJobStopReason | null
      remoteJobId: string | null
      submitAttempts: number
      polls: number
      remoteError: unknown | null
    }
export type ArtifactView =
  | { state: "absent" }
  | { state: "invalid"; reason: "artifact_mismatch" }
  | {
      /** Exactly the stored artifact state. */
      state: ArtifactState
      sources: SourceStatus[]
      answerStatus: AnswerStatus | null
      saveState: SaveState
      saveReason: SaveReason | null
      manifestId: string | null
      overlapRecordId: string | null
      nSaved: number
    }
export interface StageOutcome {
  kind: Stage1Kind
  step: string
  round: number
  execution: ExecutionView
  artifact: ArtifactView
  /** Null until a result row exists. */
  acceptance: Acceptance | null
}

interface OutcomeManifest {
  id: string
  run_id: string
  result_sha256: unknown
  result_bytes: unknown
  job_id: unknown
  /** The stored manifest and its column hash, so the read re-hashes it as every other read does. */
  manifest: unknown
  manifest_sha256: string
  n_candidates: number
  n_rows: number
}
interface OutcomeOverlap {
  id: string
  run_id: string
  result_sha256: unknown
  record_job_id: unknown
  n_rows: unknown
}
interface OutcomeRows {
  jobs: StoredStageJobRow[]
  results: StoredResultRow[]
  manifests: OutcomeManifest[]
  overlaps: OutcomeOverlap[]
}

const KIND_OF_STEP: Record<string, Stage1Kind> = {
  [STAGE1_CANDIDATES_STEP]: "candidates",
  [STAGE1_TREATMENT_OVERLAP_STEP]: "treatment_overlap",
}

function executionOf(job: StageJob | undefined): ExecutionView {
  if (job === undefined) return { state: "not_started" }
  return {
    state: job.state,
    reason: job.reason,
    remoteJobId: job.remoteJobId,
    submitAttempts: job.submitAttempts,
    polls: job.polls,
    remoteError: job.remoteError,
  }
}

/** The saved record of a `saved` stage exists in the run and says what the committed job committed. */
function checkSavedRecord(at: string, result: StageResult, job: StageJob | undefined, rows: OutcomeRows): void {
  assert(job !== undefined && job.state === "done", `${at}: saved, but its job is not done`)
  if (result.manifestId !== null) {
    const manifest = rows.manifests.find((m) => m.id === result.manifestId)
    assert(manifest !== undefined && manifest.run_id === result.runId, `${at}: saved, but its manifest is not in the run`)
    assert(sha256(canonicalJson(manifest.manifest)) === manifest.manifest_sha256, `${at}: stored manifest hash differs`)
    assert(manifest.result_sha256 === job.resultSha256, `${at}: manifest result_sha256 differs from the committed one`)
    assert(manifest.result_bytes === job.resultBytes, `${at}: manifest result_bytes differs from the committed one`)
    assert(manifest.job_id === job.remoteJobId, `${at}: manifest job_id differs from the stage's job`)
    assert(manifest.n_candidates === result.nSaved, `${at}: ${manifest.n_candidates} saved candidate rows, n_saved says ${result.nSaved}`)
  } else {
    const record = rows.overlaps.find((o) => o.id === result.overlapRecordId)
    assert(record !== undefined && record.run_id === result.runId, `${at}: saved, but its overlap record is not in the run`)
    assert(record.result_sha256 === job.resultSha256, `${at}: overlap record result_sha256 differs from the committed one`)
    assert(record.record_job_id === job.remoteJobId, `${at}: overlap record job_id differs from the stage's job`)
    assert(record.n_rows === result.nSaved, `${at}: ${String(record.n_rows)} overlap rows, n_saved says ${result.nSaved}`)
  }
}

/**
 * The three states per stage, from stage_jobs and stage_results in ONE statement, every rule re-asserted:
 * the CHECKs, a `saved` stage's record exists with the committed hash, and a candidate row exists only for a
 * stage whose result says `saved`. Null when the run is not the caller's (or not a uuid). Order: candidates,
 * then treatment_overlap, each by round; a stage with neither a job nor a result is omitted.
 */
export async function getRunStageOutcomes(db: Db, ownerId: string, runId: string): Promise<StageOutcome[] | null> {
  if (!isRunId(runId)) return null
  const id = runId.toLowerCase()
  const rows = await rowsOf<OutcomeRows>(
    db,
    sql`SELECT
        coalesce((SELECT jsonb_agg(to_jsonb(j)) FROM stage_jobs j WHERE j.run_id = r.id), '[]'::jsonb) AS jobs,
        coalesce((SELECT jsonb_agg(to_jsonb(s)) FROM stage_results s WHERE s.run_id = r.id), '[]'::jsonb) AS results,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
            'id', m.id, 'run_id', m.run_id, 'result_sha256', m.manifest->'result_sha256',
            'result_bytes', m.manifest->'result_bytes', 'job_id', m.manifest->'job_id',
            'manifest', m.manifest, 'manifest_sha256', m.manifest_sha256,
            'n_candidates', (SELECT count(*) FROM candidate_hypotheses c WHERE c.manifest_id = m.id AND c.list = 'candidates'),
            'n_rows', (SELECT count(*) FROM candidate_hypotheses c WHERE c.manifest_id = m.id)))
          FROM run_manifests m WHERE m.run_id = r.id), '[]'::jsonb) AS manifests,
        coalesce((SELECT jsonb_agg(jsonb_build_object(
            'id', o.id, 'run_id', o.run_id, 'result_sha256', o.record->'result_sha256', 'record_job_id', o.record->'job_id',
            'n_rows', jsonb_array_length(o.record->'result'->'rows')))
          FROM overlap_records o WHERE o.run_id = r.id), '[]'::jsonb) AS overlaps
      FROM runs r WHERE r.id = ${id}::uuid AND r.owner_id = ${ownerId}`
  )
  assert(rows.length <= 1, "one run matched more than one row")
  if (rows.length === 0) return null
  const data = rows[0]
  const jobs = data.jobs.map(openStageJobRow)
  const results = data.results.map(openResult)
  assert(new Set(jobs.map((j) => j.id)).size === jobs.length, "a stage job is listed twice")
  const outcomes: StageOutcome[] = []
  for (const [step, kind] of Object.entries(KIND_OF_STEP)) {
    const rounds = [...new Set([...jobs, ...results].filter((x) => x.step === step).map((x) => x.round))].sort((a, b) => a - b)
    for (const round of rounds) {
      const at = `stage ${step} round ${round}`
      const job = jobs.find((j) => j.step === step && j.round === round)
      const result = results.find((r) => r.step === step && r.round === round)
      assert(job === undefined || job.runId === id, `${at}: job of another run`)
      assert(result === undefined || result.runId === id, `${at}: result of another run`)
      // A result with no job id is a stage whose reserve never reached the service; a job that appeared since does not make it another's.
      assert(result === undefined || result.stageJobId === null || result.stageJobId === job?.id, `${at}: result names another job than the stage's`)
      if (result?.saveState === "saved") checkSavedRecord(at, result, job, data)
      // I3: a candidate row of this stage's job exists only when its result says saved.
      if (kind === "candidates" && job?.remoteJobId && result?.saveState !== "saved") {
        const stray = data.manifests.find((m) => m.job_id === job.remoteJobId && m.n_rows > 0)
        assert(stray === undefined, `${at}: candidate rows exist for a stage that is not saved`)
      }
      outcomes.push({
        kind,
        step,
        round,
        execution: executionOf(job),
        artifact:
          result !== undefined
            ? {
                state: result.artifactState,
                sources: result.sources,
                answerStatus: result.answerStatus,
                saveState: result.saveState,
                saveReason: result.saveReason,
                manifestId: result.manifestId,
                overlapRecordId: result.overlapRecordId,
                nSaved: result.nSaved,
              }
            : job?.state === "failed" && job.reason === "artifact_mismatch"
              ? { state: "invalid", reason: "artifact_mismatch" }
              : { state: "absent" },
        acceptance: result?.acceptance ?? null,
      })
    }
  }
  return outcomes
}

/** The stage's stage_results row, or null. No ownership check: the caller has already checked the run. */
export async function getStageResult(db: Db, key: StageJobKey): Promise<StageResult | null> {
  checkKey(key)
  const rows = await rowsOf<StoredResultRow>(
    db,
    sql`SELECT * FROM stage_results WHERE run_id = ${key.runId}::uuid AND step = ${key.step} AND round = ${key.round}`
  )
  assert(rows.length <= 1, "one stage key matched more than one stage result")
  return rows.length === 0 ? null : openResult(rows[0])
}
