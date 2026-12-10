// Saving one candidate the stage 1 adapter returned, with the run manifest and disease mapping it came
// from, and reopening it offline exactly as recorded (docs/rolling-wave/heisenberg/slices/007-evidence-records.md,
// 007a). Like lib/runs.ts, every function takes the caller's owner id and filters on it.
//
// The result is external data: it is validated in full against strict schemas mirroring
// lib/candidate-types.ts and refused (CandidateRecordError) before any SQL. What we read back is our
// own data, so the read checks are asserts.

import { createHash } from "node:crypto"
import { and, asc, eq, sql } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import type { CombinedResult, CombinedRow, DiseaseMatch } from "./candidate-types"
import type { Db } from "./db"
import { CANDIDATE_LISTS, candidateHypotheses, runManifests, runs } from "./db-schema"
import { isRunId } from "./runs"

/** Canonical manifest + row, in UTF-8 bytes. The fixture uses about 15 KB; a bigger record is refused, never truncated. */
export const CANDIDATE_RECORD_BYTES_MAX = 256 * 1024
/**
 * Deep's cap on candidates: rows one run may hold in candidate_hypotheses (all three lists together).
 * The database trigger `candidate_hypotheses_run_cap` enforces it; a bulk save over it is refused before SQL.
 */
export const CANDIDATES_PER_RUN_MAX = 100
/** Manifest and every row of one bulk save together, canonical UTF-8 bytes (100 rows are about 115 KB). */
export const CANDIDATE_RECORDS_BYTES_MAX = 256 * 1024
const MANIFEST_VERSION = 1
const RUN_CAP_CONSTRAINT = "candidate_hypotheses_run_cap"

export type CandidateList = (typeof CANDIDATE_LISTS)[number]
export type Pin = { state: "pinned"; value: string } | { state: "not_reported" | "not_applicable"; reason: string }
export type CandidateRecordErrorKind = "invalid" | "no_such_row" | "over_cap" | "unsupported_version"

/** A refused save or an unreadable record. The message names the failing path only, so it is safe to log. */
export class CandidateRecordError extends Error {
  name = "CandidateRecordError"
  readonly kind: CandidateRecordErrorKind
  constructor(kind: CandidateRecordErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- schemas (mirror lib/candidate-types.ts; `satisfies` keeps them from drifting apart) ----------

// jsonb cannot store \u0000 or a lone surrogate, so such strings are refused here instead of failing inside SQL.
export const text = z.string().refine((s) => s.isWellFormed() && !s.includes("\u0000"), "not storable text")
// zod's record skips an own "__proto__" key without an issue (its key schema never sees it), which
// would lose it silently, so the received object is checked before the record parses it.
export const noProtoKey = z
  .unknown()
  .refine((v) => !(v !== null && typeof v === "object" && Object.hasOwn(v, "__proto__")), "reserved key")
const storableRecord = <T extends z.ZodType>(value: T) => noProtoKey.pipe(z.record(text, value))
const finite = z.number() // zod v4 refuses NaN and ±Infinity
const rank = z.number().int().positive()
const count = z.number().int().nonnegative()
const percentile = z.number().min(0).max(100)
const MondoId = z.string().regex(/^MONDO:\d{7}$/).brand<"MondoId">()
const EcDrugId = z.string().regex(/^EC:\d+$/).brand<"EcDrugId">()
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)
const runIdOrNull = z.string().refine(isRunId, "not a uuid").nullable()

const DiseaseMatchSchema = z.strictObject({
  mondo_id: MondoId,
  name: text,
  match_type: text,
  matched_text: text,
  in_matrix_filter: z.boolean(),
  prevalence_world: text.nullable(),
}) satisfies z.ZodType<DiseaseMatch>

const MatrixSideSchema = z.strictObject({
  score_variant: text,
  score: finite,
  rank_in_disease: rank,
  percentile,
  rank_among_candidates: rank.nullable(),
  known_flags: storableRecord(z.boolean()),
  trial_flags: storableRecord(z.boolean()),
})

const TxgnnSideSchema = z.strictObject({
  txgnn_name: text,
  drugbank_id: text,
  indication: finite,
  contraindication: finite.nullable(),
  rank_native: rank,
  rank_eligible: rank,
  percentile,
  rank_among_candidates: rank.nullable(),
  known_indication: z.boolean(),
})

const CombinedRowSchema = z.strictObject({
  drug_ec_id: EcDrugId,
  drug_name: text.nullable(),
  drug_curie: text.nullable(),
  drugbank_id: text.nullable(),
  n_models: count,
  matrix: MatrixSideSchema.nullable(),
  matrix_status: z.enum(["scored", "trained_label", "no_score"]),
  matrix_label: z.enum(["known_positive", "known_negative"]).nullable(),
  txgnn: TxgnnSideSchema.nullable(),
  txgnn_status: z.enum(["scored", "null_score", "no_score", "not_available"]),
  txgnn_reason: text.nullable(),
  eligible: z.boolean(),
  eligibility_reason: text.nullable(),
  already_known: z.boolean(),
  known_basis: z.array(text),
  excluded_reason: text.nullable(),
}) satisfies z.ZodType<CombinedRow>

const CountsSchema = z.strictObject({ total: count, both: count, matrix_only: count, txgnn_only: count })

const TxgnnBlockSchema = z.strictObject({
  status: z.enum(["ok", "not_in_txgnn_graph", "not_in_frozen_table", "not_run"]),
  source: z
    .strictObject({ table_id: text, checkpoint_id: text, checkpoint_status: text, clean_temporal_comparison: text })
    .nullable(),
  node: z
    .strictObject({
      node_id: text,
      node_name: text,
      merged: z.boolean(),
      member_mondo_ids: z.array(MondoId),
      subtype_resolvable: z.boolean(),
      note: text.nullable(),
    })
    .nullable(),
  evidence: z
    .strictObject({
      known_indications: count,
      known_in_training_graph: count,
      borrow_weight: finite,
      low_confidence: z.boolean(),
      low_confidence_reasons: z.array(text),
    })
    .nullable(),
  n_native_scored: count,
  n_not_on_curated_list: count,
})

/** Every field of CombinedResult except the three ranked lists: what the manifest keeps of the result. */
const envelopeShape = {
  query: text,
  status: z.enum(["ok", "choose", "unresolved", "not_covered"]),
  disease: DiseaseMatchSchema.nullable(),
  choices: z.array(DiseaseMatchSchema),
  matrix: z.strictObject({
    status: z.enum(["ok", "not_covered", "not_checked"]),
    score_variant: text,
    snapshot_id: text,
    reference_revisions: storableRecord(text),
    n_scored_drugs: count,
    n_unscored_known_positive: count,
    n_unscored_known_negative: count,
  }),
  txgnn: TxgnnBlockSchema.nullable(),
  primekg_group: z.strictObject({ node_id: text, node_name: text, member_mondo_ids: z.array(MondoId) }).nullable(),
  coverage: z
    .strictObject({
      candidates: CountsSchema,
      known_controls: CountsSchema,
      n_excluded: count,
      n_txgnn_withheld: count,
      txgnn_only_matrix_labels: storableRecord(count),
    })
    .nullable(),
  txgnn_withheld: z.array(
    z.strictObject({
      drug_id: text,
      drug_name: text,
      rank_native: rank.nullable(),
      reason: text,
      indication: finite.nullable(),
    })
  ),
  unscored_known: z.array(
    z.strictObject({
      drug_curie: text,
      drug_ec_id: EcDrugId.nullable(),
      drug_name: text.nullable(),
      label: z.enum(["known_positive", "known_negative"]),
    })
  ),
}
type ResultList = "candidates" | "known_controls" | "excluded"
export type ResultEnvelope = Omit<CombinedResult, ResultList>
const EnvelopeSchema = z.strictObject(envelopeShape) satisfies z.ZodType<ResultEnvelope>
const ResultSchema = z.strictObject({
  ...envelopeShape,
  candidates: z.array(CombinedRowSchema),
  known_controls: z.array(CombinedRowSchema),
  excluded: z.array(CombinedRowSchema),
}) satisfies z.ZodType<CombinedResult>

export const PinSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("pinned"), value: text.min(1) }),
  z.strictObject({ state: z.enum(["not_reported", "not_applicable"]), reason: text.min(1) }),
]) satisfies z.ZodType<Pin>
const RequestSchema = z.strictObject({
  query: text,
  variant: z.enum(["transformed", "raw"]),
  // 0 is a valid request (no ranked candidates, controls and exclusions still returned).
  top_k: count,
  matrix_only: z.boolean(),
})
const recordedAtSchema = z.iso.datetime({ offset: true })
const CodeSchema = z.strictObject({ web: PinSchema, stage1: PinSchema })

export interface RunManifestV1 {
  schema_version: 1
  /** As the service's job record echoes it (query stripped, defaults filled). */
  request: { query: string; variant: "transformed" | "raw"; top_k: number; matrix_only: boolean }
  job_id: string
  /** ISO-8601 with an offset, as given. */
  recorded_at: string
  /** Of the canonical JSON of the whole result received; the ranked lists are not stored, these stand for them. */
  result_sha256: string
  result_bytes: number
  envelope: ResultEnvelope
  code: { web: Pin; stage1: Pin }
  policy: Pin
  budget: Pin
  parent_run_id: string | null
}

export const ManifestV1Schema = z.strictObject({
  schema_version: z.literal(MANIFEST_VERSION),
  request: RequestSchema,
  job_id: text.min(1),
  recorded_at: recordedAtSchema,
  result_sha256: sha256Hex,
  result_bytes: count,
  envelope: EnvelopeSchema,
  code: CodeSchema,
  policy: PinSchema,
  budget: PinSchema,
  parent_run_id: runIdOrNull,
}) satisfies z.ZodType<RunManifestV1>

const inputShape = {
  request: RequestSchema,
  jobId: text.min(1),
  recordedAt: recordedAtSchema,
  result: ResultSchema,
  code: CodeSchema,
  policy: PinSchema,
  budget: PinSchema,
  parentRunId: runIdOrNull,
}
const InputSchema = z.strictObject({
  ...inputShape,
  pick: z.strictObject({ list: z.enum(CANDIDATE_LISTS), drugEcId: EcDrugId }),
})
const BulkInputSchema = z.strictObject(inputShape)
type ParsedBulkInput = z.output<typeof BulkInputSchema>
type ParsedInput = z.output<typeof InputSchema>

export interface SaveCandidateInput {
  /** As the service's job record echoes it, all four fields; checked against the result. */
  request: { query: string; variant: "transformed" | "raw"; top_k: number; matrix_only: boolean }
  jobId: string
  /** ISO-8601 with an offset, as given. */
  recordedAt: string
  /** The CombinedResult as received from the adapter; validated in full. */
  result: unknown
  pick: { list: CandidateList; drugEcId: string }
  code: { web: Pin; stage1: Pin }
  policy: Pin
  budget: Pin
  parentRunId: string | null
}

export interface SavedCandidate {
  candidateId: string
  manifestId: string
  runId: string
  list: CandidateList
  row: CombinedRow
  manifest: RunManifestV1
}

// ---------- canonical JSON ----------

/** Keys sorted in JavaScript's default string order, no whitespace: the same bytes before and after jsonb reorders keys. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>
    const fields = Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`)
    return `{${fields.join(",")}}`
  }
  return JSON.stringify(value)
}

export const sha256 = (json: string) => createHash("sha256").update(json, "utf8").digest("hex")

// ---------- save ----------

/** A zod path as `.a.b[0]`; a key that is not a plain identifier (external text) is shown as `[…]`. */
function formatPath(path: readonly PropertyKey[]): string {
  return path
    .map((part) => {
      if (typeof part === "number") return `[${part}]`
      if (typeof part === "string" && /^\w{1,64}$/.test(part)) return `.${part}`
      return "[…]"
    })
    .join("")
}

function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new CandidateRecordError("invalid", `input${formatPath(issue.path)}: ${issue.code}`)
  }
  return parsed.data
}

const refuse = (path: string, rule: string) => new CandidateRecordError("invalid", `input.${path}: ${rule}`)

/** The rules a schema cannot state: the result answers this request and its mapping is consistent. */
function checkInvariants(input: ParsedBulkInput): void {
  const { request, result } = input
  if (result.status !== "ok") throw refuse("result.status", "not ok")
  if (result.disease === null) throw refuse("result.disease", "null with status ok")
  if (request.query !== result.query) throw refuse("request.query", "differs from result.query")
  if (request.variant !== result.matrix.score_variant) {
    throw refuse("request.variant", "differs from result.matrix.score_variant")
  }
  if (request.matrix_only && result.txgnn?.status !== "not_run") {
    throw refuse("result.txgnn.status", "not not_run for a matrix_only request")
  }
  // The service returns at most top_k candidates; more means the result does not answer this request.
  if (result.candidates.length > request.top_k) throw refuse("request.top_k", "fewer than result.candidates")
  const node = result.txgnn?.node
  if (node) {
    if (node.merged !== node.member_mondo_ids.length > 1) {
      throw refuse("result.txgnn.node.merged", "disagrees with member count")
    }
    if (node.subtype_resolvable === node.merged) {
      throw refuse("result.txgnn.node.subtype_resolvable", "not the opposite of merged")
    }
    if (!node.member_mondo_ids.includes(result.disease.mondo_id)) {
      throw refuse("result.txgnn.node.member_mondo_ids", "does not include disease.mondo_id")
    }
  }
}

/** The picked row: in its list, once. */
function pickRow(input: ParsedInput): CombinedRow {
  const { result, pick } = input
  const matches = result[pick.list].filter((row) => row.drug_ec_id === pick.drugEcId)
  if (matches.length === 0) {
    throw new CandidateRecordError("no_such_row", `input.pick: drug not in result.${pick.list}`)
  }
  if (matches.length > 1) throw refuse(`result.${pick.list}`, "picked drug occurs more than once")
  return matches[0]
}

function buildManifest(input: ParsedBulkInput): RunManifestV1 {
  const { candidates: _c, known_controls: _k, excluded: _e, ...envelope } = input.result
  const resultJson = canonicalJson(input.result)
  return {
    schema_version: MANIFEST_VERSION,
    request: input.request,
    job_id: input.jobId,
    recorded_at: input.recordedAt,
    result_sha256: sha256(resultJson),
    result_bytes: Buffer.byteLength(resultJson, "utf8"),
    envelope,
    code: input.code,
    policy: input.policy,
    budget: input.budget,
    parent_run_id: input.parentRunId,
  }
}

export type SaveCandidatesInput = Omit<SaveCandidateInput, "pick">

export interface PreparedCandidateRecords {
  manifest: RunManifestV1
  /** canonicalJson(manifest) */
  manifestJson: string
  /** Every row of result.candidates, in the result's order. */
  rows: { list: "candidates"; row: CombinedRow; rowJson: string }[]
}

/** The cap trigger's violation as `over_cap`; drivers wrap the Postgres error, so its cause chain is searched. */
export function runCapViolation(error: unknown): CandidateRecordError | null {
  let current: unknown = error
  for (let depth = 0; depth < 5 && typeof current === "object" && current !== null; depth++) {
    const constraint = "constraint" in current ? current.constraint : undefined
    const message = "message" in current ? current.message : undefined
    if (constraint === RUN_CAP_CONSTRAINT || (typeof message === "string" && message.includes(RUN_CAP_CONSTRAINT))) {
      return new CandidateRecordError("over_cap", `run holds more than ${CANDIDATES_PER_RUN_MAX} candidates`)
    }
    current = "cause" in current ? current.cause : undefined
  }
  return null
}

/**
 * Pure. The validation, invariants and manifest of saveRecordedCandidate, for every row of result.candidates.
 * Throws CandidateRecordError: "invalid", or "over_cap" for more than CANDIDATES_PER_RUN_MAX rows or a
 * manifest + rows over CANDIDATE_RECORDS_BYTES_MAX. Nothing is truncated.
 */
export function prepareCandidateRecords(input: unknown): PreparedCandidateRecords {
  const parsed = parseWith(BulkInputSchema, input)
  checkInvariants(parsed)
  const list = parsed.result.candidates
  if (list.length > CANDIDATES_PER_RUN_MAX) {
    throw new CandidateRecordError("over_cap", `result.candidates: ${list.length} rows > ${CANDIDATES_PER_RUN_MAX}`)
  }
  // (manifest, list, drug) is a key: a repeated drug would make one statement touch a row twice.
  if (new Set(list.map((row) => row.drug_ec_id)).size !== list.length) {
    throw refuse("result.candidates", "a drug occurs more than once")
  }
  const manifest = buildManifest(parsed)
  const manifestJson = canonicalJson(manifest)
  const rows = list.map((row) => ({ list: "candidates" as const, row, rowJson: canonicalJson(row) }))
  const bytes = rows.reduce((sum, r) => sum + Buffer.byteLength(r.rowJson, "utf8"), Buffer.byteLength(manifestJson, "utf8"))
  if (bytes > CANDIDATE_RECORDS_BYTES_MAX) {
    throw new CandidateRecordError("over_cap", `manifest + rows: ${bytes} bytes > ${CANDIDATE_RECORDS_BYTES_MAX}`)
  }
  return { manifest, manifestJson, rows }
}

/**
 * Save one picked row of a recorded stage 1 result with its manifest. Throws CandidateRecordError
 * (nothing written) for input that fails validation, a pick not in its list, a record over
 * CANDIDATE_RECORD_BYTES_MAX, or a run that would hold more than CANDIDATES_PER_RUN_MAX candidates.
 * Null (nothing written) when the run does not exist, is not the caller's, or runId is not a uuid.
 * Repeating a save returns the same ids and adds nothing.
 */
export async function saveRecordedCandidate(
  db: Db,
  ownerId: string,
  runId: string,
  input: SaveCandidateInput
): Promise<{ manifestId: string; candidateId: string } | null> {
  const parsed = parseWith(InputSchema, input)
  checkInvariants(parsed)
  const row = pickRow(parsed)
  const manifestJson = canonicalJson(buildManifest(parsed))
  const rowJson = canonicalJson(row)
  const bytes = Buffer.byteLength(manifestJson, "utf8") + Buffer.byteLength(rowJson, "utf8")
  if (bytes > CANDIDATE_RECORD_BYTES_MAX) {
    throw new CandidateRecordError("over_cap", `manifest + row: ${bytes} bytes > ${CANDIDATE_RECORD_BYTES_MAX}`)
  }
  if (!isRunId(runId)) return null

  // Per-run cap: the AFTER INSERT trigger `candidate_hypotheses_run_cap` raises, and this maps it to over_cap.
  // One statement, so it is atomic on neon-http (no transactions) and PGlite alike. The owner check
  // is the manifest insert's SELECT: no run of the caller's, no manifest row, so no candidate row.
  // The no-op DO UPDATEs make a repeated save return the existing ids.
  let result
  try {
    result = await db.execute(sql`
    WITH m AS (
      INSERT INTO run_manifests (run_id, manifest, manifest_sha256)
      SELECT id, ${manifestJson}::jsonb, ${sha256(manifestJson)}
      FROM runs WHERE id = ${runId} AND owner_id = ${ownerId}
      ON CONFLICT (run_id, manifest_sha256) DO UPDATE SET manifest_sha256 = run_manifests.manifest_sha256
      RETURNING id, run_id
    )
    INSERT INTO candidate_hypotheses (run_id, manifest_id, list, drug_ec_id, row, row_sha256)
    SELECT run_id, id, ${parsed.pick.list}, ${parsed.pick.drugEcId}, ${rowJson}::jsonb, ${sha256(rowJson)}
    FROM m
    ON CONFLICT (manifest_id, list, drug_ec_id) DO UPDATE SET row_sha256 = candidate_hypotheses.row_sha256
    RETURNING id AS candidate_id, manifest_id`)
  } catch (error) {
    throw runCapViolation(error) ?? error
  }
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const written = result as unknown as { rows: { candidate_id: string; manifest_id: string }[] }
  const rows = written.rows
  assert(rows.length <= 1, "one save wrote more than one candidate")
  if (rows.length === 0) return null
  return { manifestId: rows[0].manifest_id, candidateId: rows[0].candidate_id }
}

// ---------- read ----------

interface StoredRecord {
  candidateId: string
  candidateRunId: string
  manifestRef: string
  list: CandidateList
  drugEcId: string
  row: unknown
  rowSha256: string
  manifestId: string | null
  manifestRunId: string | null
  manifest: unknown
  manifestSha256: string | null
}

/** Dispatch on the manifest version, parse, then check the record against what was written (paired with the save). */
function openRecord(record: StoredRecord, runId: string): SavedCandidate {
  const stored = record.manifest
  // A candidate always has its manifest (not null + foreign key), so a missing one is corruption, not a version.
  assert(
    record.manifestId !== null && record.manifestId === record.manifestRef && stored !== null,
    `candidate ${record.candidateId}: manifest missing or not the one it links to`
  )
  const version = typeof stored === "object" && "schema_version" in stored ? stored.schema_version : undefined
  if (version !== MANIFEST_VERSION) {
    throw new CandidateRecordError("unsupported_version", `candidate ${record.candidateId}: manifest schema_version`)
  }
  const manifest = ManifestV1Schema.safeParse(record.manifest)
  assert(manifest.success, `candidate ${record.candidateId}: stored manifest does not parse`)
  const row = CombinedRowSchema.safeParse(record.row)
  assert(row.success, `candidate ${record.candidateId}: stored row does not parse`)
  assert(sha256(canonicalJson(record.manifest)) === record.manifestSha256, "stored manifest hash differs")
  assert(sha256(canonicalJson(record.row)) === record.rowSha256, "stored row hash differs")
  assert(record.candidateRunId === runId && record.manifestRunId === runId, "candidate, manifest and run ids disagree")
  assert(row.data.drug_ec_id === record.drugEcId, "stored row drug id differs from its column")
  return {
    candidateId: record.candidateId,
    manifestId: record.manifestId,
    runId,
    list: record.list,
    row: row.data,
    manifest: manifest.data,
  }
}

/**
 * The run's saved candidates, ordered by list then drug id, without calling any service. Null when
 * the run is not the caller's (or runId is not a uuid); [] for a run with none (every run saved
 * before migration 0007).
 */
export async function getRunCandidates(db: Db, ownerId: string, runId: string): Promise<SavedCandidate[] | null> {
  if (!isRunId(runId)) return null
  // Postgres matches a uuid in any case but returns it lower case; the read checks compare strings.
  const id = runId.toLowerCase()
  // One statement: the run row comes back even without candidates, which tells "none" from "not yours".
  // The manifest is joined on its id alone, so the run-id agreement below is a real check.
  const rows = await db
    .select({
      candidateId: candidateHypotheses.id,
      candidateRunId: candidateHypotheses.runId,
      manifestRef: candidateHypotheses.manifestId,
      list: candidateHypotheses.list,
      drugEcId: candidateHypotheses.drugEcId,
      row: candidateHypotheses.row,
      rowSha256: candidateHypotheses.rowSha256,
      manifestId: runManifests.id,
      manifestRunId: runManifests.runId,
      manifest: runManifests.manifest,
      manifestSha256: runManifests.manifestSha256,
    })
    .from(runs)
    .leftJoin(candidateHypotheses, eq(candidateHypotheses.runId, runs.id))
    .leftJoin(runManifests, eq(runManifests.id, candidateHypotheses.manifestId))
    .where(and(eq(runs.id, id), eq(runs.ownerId, ownerId)))
    // created_at and id only break ties between the same drug saved from two manifests.
    .orderBy(
      asc(candidateHypotheses.list),
      asc(candidateHypotheses.drugEcId),
      asc(candidateHypotheses.createdAt),
      asc(candidateHypotheses.id)
    )
  if (rows.length === 0) return null
  if (rows[0].candidateId === null) return []
  assert(rows.length <= CANDIDATES_PER_RUN_MAX, `run ${id} holds more than ${CANDIDATES_PER_RUN_MAX} candidates`)
  return rows.map((stored) => {
    const { candidateId, candidateRunId, manifestRef, list, drugEcId, row, rowSha256 } = stored
    assert(
      candidateId !== null && candidateRunId !== null && manifestRef !== null && list !== null && drugEcId !== null,
      "a joined candidate row has null columns"
    )
    assert(rowSha256 !== null && CANDIDATE_LISTS.includes(list), "a joined candidate row has bad columns")
    return openRecord({ ...stored, candidateId, candidateRunId, manifestRef, list, drugEcId, row, rowSha256 }, id)
  })
}

/**
 * One manifest of the caller's run by id, parsed and re-hashed, for a stage whose rows may be none. Null when
 * the run is not the caller's (or runId is not a uuid); an AssertionError when the run has no such manifest
 * (the stage names it by a foreign key, so that is corruption).
 */
export async function getRunManifest(db: Db, ownerId: string, runId: string, manifestId: string): Promise<RunManifestV1 | null> {
  if (!isRunId(runId)) return null
  const id = runId.toLowerCase()
  const rows = await db
    .select({ found: runManifests.id, manifest: runManifests.manifest, manifestSha256: runManifests.manifestSha256 })
    .from(runs)
    .leftJoin(runManifests, and(eq(runManifests.runId, runs.id), eq(runManifests.id, manifestId)))
    .where(and(eq(runs.id, id), eq(runs.ownerId, ownerId)))
  if (rows.length === 0) return null
  const [stored] = rows
  assert(stored.found !== null, `manifest ${manifestId} is not in run ${id}`)
  const parsed = ManifestV1Schema.safeParse(stored.manifest)
  assert(parsed.success, `manifest ${manifestId}: stored manifest does not parse`)
  assert(sha256(canonicalJson(stored.manifest)) === stored.manifestSha256, "stored manifest hash differs")
  return parsed.data
}
