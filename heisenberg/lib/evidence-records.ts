// Claims about a saved candidate, each either linked to passages found at their recorded place in a
// stored raw public record, or unverified with a reason; reopened offline exactly as recorded
// (docs/rolling-wave/heisenberg/slices/007-evidence-records.md, 007b). Whether a passage supports its
// claim is not checked here: every evidence record stays reviewer_state "unreviewed".
//
// Input is external data: validated in full and refused (EvidenceRecordError) before any SQL. What we
// read back is our own data, so the read re-runs the write's checks as asserts.

import { createHash } from "node:crypto"
import { and, asc, eq, sql } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, PinSchema, sha256, text as storableText, type Pin } from "./candidate-records"
import type { Db } from "./db"
import { candidateHypotheses, claimRecords, evidenceArtifacts, evidenceRecords, runs } from "./db-schema"
import { isRunId } from "./runs"

/** By byte length, checked before strict UTF-8 decoding and JSON.parse. The fixture label is 107,632 bytes. */
export const EVIDENCE_ARTIFACT_BYTES_MAX = 1024 * 1024
/** UTF-16 code units. */
export const PASSAGE_CHARS_MAX = 2000
/** UTF-16 code units. */
export const CLAIM_TEXT_CHARS_MAX = 1000
export const EVIDENCE_PER_CLAIM_MAX = 8
/** Licences whose content may be stored and shown to every user. */
export const REDISTRIBUTABLE_LICENCES: readonly string[] = ["CC0-1.0"]
/** The assertion class of each source kind; set by code, never an input. */
export const ASSERTION_CLASS_BY_KIND = { openfda_drug_label: "curated" } as const
const SCHEMA_VERSION = 1

export type SourceKind = keyof typeof ASSERTION_CLASS_BY_KIND
export type EvidenceRecordErrorKind = "invalid" | "dangling" | "restricted" | "over_cap" | "unsupported_version"

/** A refused save or an unreadable record. The message names the failing path only, so it is safe to log. */
export class EvidenceRecordError extends Error {
  name = "EvidenceRecordError"
  readonly kind: EvidenceRecordErrorKind
  constructor(kind: EvidenceRecordErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- schemas ----------

const nonEmpty = storableText.min(1)
const ClaimStateSchema = z.enum(["linked", "unverified"])
const SourceSchema = z.strictObject({
  kind: z.literal("openfda_drug_label") satisfies z.ZodType<SourceKind>,
  url: nonEmpty,
  set_id: nonEmpty,
  spl_id: nonEmpty,
  spl_version: nonEmpty,
  effective_date: z.iso.date(),
  source_last_updated: z.iso.date(),
  retrieved_at: z.iso.datetime({ offset: true }),
})
const TermsSchema = z.strictObject({ licence: nonEmpty, url: nonEmpty })
const DatesSchema = z.strictObject({ release: PinSchema, first_available: PinSchema })
/** Keys and indexes into the parsed artifact, reaching a string; [start, end) in UTF-16 code units. */
const LocatorSchema = z.strictObject({
  path: z.array(z.union([storableText, z.number().int().nonnegative()])),
  start: z.number().int(),
  end: z.number().int(),
})

const ClaimV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  text: nonEmpty.max(CLAIM_TEXT_CHARS_MAX),
  state: ClaimStateSchema,
  unverified_reason: nonEmpty.nullable(),
})
export type ClaimV1 = z.output<typeof ClaimV1Schema>

const EvidenceV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  // Any text here, so the read can assert it against the source kind instead of failing to parse.
  assertion_class: nonEmpty,
  source: SourceSchema,
  terms: TermsSchema,
  artifact: z.strictObject({
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    bytes: z.number().int().positive().max(EVIDENCE_ARTIFACT_BYTES_MAX),
    media_type: z.literal("application/json"),
  }),
  locator: LocatorSchema,
  passage: nonEmpty.max(PASSAGE_CHARS_MAX),
  dates: DatesSchema,
  conditions: PinSchema,
  direction: PinSchema,
  units: PinSchema,
  normalizer: PinSchema,
  validator: z.literal("passage_found"),
  reviewer_state: z.literal("unreviewed"),
})
export type EvidenceV1 = z.output<typeof EvidenceV1Schema>

const EvidenceInputSchema = z.strictObject({
  source: SourceSchema,
  artifact: z.strictObject({ bytes: z.instanceof(Uint8Array), mediaType: z.literal("application/json") }),
  terms: TermsSchema,
  dates: DatesSchema,
  normalizer: PinSchema,
  locator: LocatorSchema,
  passage: storableText,
  conditions: PinSchema,
  direction: PinSchema,
  units: PinSchema,
})
const InputSchema = z.strictObject({
  candidateId: storableText,
  text: nonEmpty,
  state: ClaimStateSchema,
  unverifiedReason: storableText.nullable(),
  evidence: z.array(EvidenceInputSchema),
})
type ParsedInput = z.output<typeof InputSchema>
type ParsedEvidence = ParsedInput["evidence"][number]

export interface SaveClaimInput {
  /** A candidate_hypotheses id of this run (lib/candidate-records.ts). */
  candidateId: string
  text: string
  state: "linked" | "unverified"
  /** Null for a linked claim; required for an unverified one. */
  unverifiedReason: string | null
  /** 1 to EVIDENCE_PER_CLAIM_MAX for a linked claim, none for an unverified one. */
  evidence: {
    source: EvidenceV1["source"]
    /** The raw record byte for byte; pass the same Uint8Array for passages from one record so it is hashed once. */
    artifact: { bytes: Uint8Array; mediaType: "application/json" }
    terms: { licence: string; url: string }
    dates: { release: Pin; first_available: Pin }
    normalizer: Pin
    locator: { path: (string | number)[]; start: number; end: number }
    passage: string
    conditions: Pin
    direction: Pin
    units: Pin
  }[]
}

export interface SavedEvidence {
  evidenceId: string
  /** 0-based position in the claim's evidence. */
  ordinal: number
  record: EvidenceV1
}

export interface SavedClaim {
  claimId: string
  runId: string
  candidateId: string
  claim: ClaimV1
  evidence: SavedEvidence[]
}

// ---------- checks shared by save and read ----------

const sha256Bytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

/** Strict UTF-8 then JSON; undefined (never a JSON value) when either fails. Call only after the byte cap. */
function parseArtifact(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return undefined
  }
}

/** The string slice the locator points at, or null when the path or range does not reach one. */
function passageAt(root: unknown, locator: z.output<typeof LocatorSchema>): string | null {
  let node = root
  for (const step of locator.path) {
    if (typeof step === "number") {
      if (!Array.isArray(node) || step >= node.length) return null
      node = node[step]
    } else {
      if (node === null || typeof node !== "object" || Array.isArray(node) || !Object.hasOwn(node, step)) return null
      node = Object.getOwnPropertyDescriptor(node, step)?.value
    }
  }
  const { start, end } = locator
  if (typeof node !== "string" || start < 0 || start >= end || end > node.length) return null
  return node.slice(start, end)
}

/** The parts of an openFDA drug label response that its source fields are checked against; other keys are ignored. */
const OpenFdaLabelResponseSchema = z.object({
  meta: z.object({ last_updated: z.string(), license: z.string() }),
  results: z.array(z.object({ set_id: z.string(), id: z.string(), version: z.string(), effective_time: z.string() })),
})

/** The first source field (or release date) that differs from the parsed artifact, as `path: rule`, or null when all agree. */
function sourceMismatch(artifact: unknown, e: Pick<EvidenceV1, "source" | "terms" | "dates">): string | null {
  const { source, terms, dates } = e
  const response = OpenFdaLabelResponseSchema.safeParse(artifact)
  if (!response.success || response.data.results.length !== 1) return "source: the artifact is not one openFDA label"
  const { meta, results } = response.data
  const label = results[0]
  const differs = (path: string) => `${path}: differs from the artifact`
  if (source.set_id !== label.set_id) return differs("source.set_id")
  if (source.spl_id !== label.id) return differs("source.spl_id")
  if (source.spl_version !== label.version) return differs("source.spl_version")
  // effective_time is YYYYMMDD; effective_date is the same day as YYYY-MM-DD.
  if (source.effective_date.replaceAll("-", "") !== label.effective_time) return differs("source.effective_date")
  if (source.source_last_updated !== meta.last_updated) return differs("source.source_last_updated")
  if (terms.url !== meta.license) return differs("terms.url")
  // The label's release date is its SPL effective date.
  if (dates.release.state !== "pinned" || dates.release.value !== source.effective_date) return differs("dates.release")
  return null
}

/** Why a claim's state disagrees with its reason and evidence count, or null when they agree. */
function stateProblem(state: ClaimV1["state"], reason: string | null, evidence: number): string | null {
  if (state === "linked") {
    if (evidence === 0) return "a linked claim needs evidence"
    if (reason !== null) return "a linked claim has no unverified reason"
  } else {
    if (evidence > 0) return "an unverified claim has no evidence"
    if (reason === null || reason.length === 0) return "an unverified claim needs a reason"
  }
  return null
}

/** What claim_sha256 is over: the claim and its evidence records in ordinal order. */
const claimHash = (claim: unknown, records: readonly unknown[]) => sha256(canonicalJson({ claim, evidence: records }))

// ---------- save ----------

interface PreparedArtifact {
  sha256: string
  bytes: number
  content: Uint8Array
  parsed: unknown
}

function parseInput(input: unknown): ParsedInput {
  const parsed = InputSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // Every key on the path is a fixed schema key (strict objects), so the path holds no input text.
    const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
    throw new EvidenceRecordError("invalid", `input${path}: ${issue.code}`)
  }
  return parsed.data
}

function checkCaps(input: ParsedInput): void {
  const overCap = (path: string, size: number, max: number) =>
    new EvidenceRecordError("over_cap", `input.${path}: ${size} > ${max}`)
  if (input.text.length > CLAIM_TEXT_CHARS_MAX) throw overCap("text", input.text.length, CLAIM_TEXT_CHARS_MAX)
  if (input.evidence.length > EVIDENCE_PER_CLAIM_MAX) {
    throw overCap("evidence", input.evidence.length, EVIDENCE_PER_CLAIM_MAX)
  }
  for (const [n, e] of input.evidence.entries()) {
    if (e.passage.length > PASSAGE_CHARS_MAX) throw overCap(`evidence[${n}].passage`, e.passage.length, PASSAGE_CHARS_MAX)
    const bytes = e.artifact.bytes.byteLength
    if (bytes > EVIDENCE_ARTIFACT_BYTES_MAX) throw overCap(`evidence[${n}].artifact.bytes`, bytes, EVIDENCE_ARTIFACT_BYTES_MAX)
  }
}

function buildRecord(e: ParsedEvidence, n: number, artifacts: Map<Uint8Array, PreparedArtifact>): EvidenceV1 {
  let artifact = artifacts.get(e.artifact.bytes)
  if (artifact === undefined) {
    const parsed = parseArtifact(e.artifact.bytes)
    if (parsed === undefined) {
      throw new EvidenceRecordError("invalid", `input.evidence[${n}].artifact.bytes: not UTF-8 JSON`)
    }
    const content = e.artifact.bytes
    artifact = { sha256: sha256Bytes(content), bytes: content.byteLength, content, parsed }
    artifacts.set(content, artifact)
  }
  const mismatch = sourceMismatch(artifact.parsed, e)
  if (mismatch !== null) throw new EvidenceRecordError("invalid", `input.evidence[${n}].${mismatch}`)
  if (passageAt(artifact.parsed, e.locator) !== e.passage) {
    throw new EvidenceRecordError("dangling", `input.evidence[${n}]: passage not found at its locator`)
  }
  return {
    schema_version: SCHEMA_VERSION,
    assertion_class: ASSERTION_CLASS_BY_KIND[e.source.kind],
    source: e.source,
    terms: e.terms,
    artifact: { sha256: artifact.sha256, bytes: artifact.bytes, media_type: e.artifact.mediaType },
    locator: e.locator,
    passage: e.passage,
    dates: e.dates,
    conditions: e.conditions,
    direction: e.direction,
    units: e.units,
    normalizer: e.normalizer,
    validator: "passage_found",
    reviewer_state: "unreviewed",
  }
}

/** The artifacts as JSON text for SQL. Bytes cross the driver as base64 text and are decoded in SQL. */
function artifactsSqlJson(artifacts: Map<Uint8Array, PreparedArtifact>): string {
  // Two copies of the same bytes hash alike, so this also stores them once.
  const unique = new Map([...artifacts.values()].map((a) => [a.sha256, a]))
  // Inserted in sha256 order, so two concurrent saves over the same new artifacts take their row locks
  // in one order and cannot deadlock.
  const sorted = [...unique.values()].sort((a, b) => (a.sha256 < b.sha256 ? -1 : a.sha256 > b.sha256 ? 1 : 0))
  return JSON.stringify(
    sorted.map((a) => ({
      sha256: a.sha256,
      bytes: a.bytes,
      media_type: "application/json",
      content: Buffer.from(a.content.buffer, a.content.byteOffset, a.content.byteLength).toString("base64"),
    }))
  )
}

/**
 * Save one claim about a saved candidate with its evidence. Throws EvidenceRecordError (nothing
 * written): `invalid` for input failing its schema or state rules or an artifact that is not
 * strict UTF-8 JSON; `over_cap` past a cap; `restricted` for a licence not on
 * REDISTRIBUTABLE_LICENCES; `dangling` for a passage not found at its locator. Null (nothing
 * written) when the run is not the caller's, the candidate is not in that run, or either id is not
 * a uuid. Repeating a save returns the same ids and adds nothing; an artifact already stored (from
 * any run) is not stored again.
 */
export async function saveClaim(
  db: Db,
  ownerId: string,
  runId: string,
  input: SaveClaimInput
): Promise<{ claimId: string; evidenceIds: string[] } | null> {
  const parsed = parseInput(input)
  checkCaps(parsed)
  const problem = stateProblem(parsed.state, parsed.unverifiedReason, parsed.evidence.length)
  if (problem !== null) throw new EvidenceRecordError("invalid", `input: ${problem}`)
  for (const [n, e] of parsed.evidence.entries()) {
    if (!REDISTRIBUTABLE_LICENCES.includes(e.terms.licence)) {
      throw new EvidenceRecordError("restricted", `input.evidence[${n}].terms.licence: not redistributable`)
    }
  }
  // Keyed by the caller's array, so the same artifact passed twice is decoded, parsed and hashed once.
  const artifacts = new Map<Uint8Array, PreparedArtifact>()
  const records = parsed.evidence.map((e, n) => buildRecord(e, n, artifacts))
  if (!isRunId(runId) || !isRunId(parsed.candidateId)) return null

  const claim: ClaimV1 = {
    schema_version: SCHEMA_VERSION,
    text: parsed.text,
    state: parsed.state,
    unverified_reason: parsed.unverifiedReason,
  }
  const artifactsJson = artifactsSqlJson(artifacts)
  const evidenceJson = JSON.stringify(
    records.map((record, ordinal) => ({
      ordinal,
      artifact_sha256: record.artifact.sha256,
      record,
      record_sha256: sha256(canonicalJson(record)),
    }))
  )

  // shortcut: no cap on claims per candidate, 009 adds it (roadmap §9.5)
  // One statement, so it is atomic on neon-http (no transactions) and PGlite alike. The owner and
  // candidate check is c: no candidate of the caller's run, no artifact, claim or evidence row. The
  // no-op DO UPDATEs make a repeated save return the existing ids.
  const result = await db.execute(sql`
    WITH c AS (
      SELECT h.id, h.run_id FROM candidate_hypotheses h JOIN runs r ON r.id = h.run_id
      WHERE r.id = ${runId} AND r.owner_id = ${ownerId} AND h.id = ${parsed.candidateId}
    ),
    a AS (
      INSERT INTO evidence_artifacts (sha256, bytes, media_type, content)
      SELECT v.sha256, v.bytes, v.media_type, decode(v.content, 'base64')
      FROM jsonb_to_recordset(${artifactsJson}::jsonb) AS v(sha256 text, bytes int, media_type text, content text)
      WHERE EXISTS (SELECT 1 FROM c)
      ON CONFLICT (sha256) DO NOTHING
    ),
    cl AS (
      INSERT INTO claim_records (run_id, candidate_id, claim, claim_sha256)
      SELECT run_id, id, ${canonicalJson(claim)}::jsonb, ${claimHash(claim, records)} FROM c
      ON CONFLICT (candidate_id, claim_sha256) DO UPDATE SET claim_sha256 = claim_records.claim_sha256
      RETURNING id, run_id
    ),
    e AS (
      INSERT INTO evidence_records (run_id, claim_id, ordinal, artifact_sha256, record, record_sha256)
      SELECT cl.run_id, cl.id, v.ordinal, v.artifact_sha256, v.record, v.record_sha256
      FROM cl CROSS JOIN jsonb_to_recordset(${evidenceJson}::jsonb)
        AS v(ordinal int, artifact_sha256 text, record jsonb, record_sha256 text)
      ON CONFLICT (claim_id, ordinal) DO UPDATE SET record_sha256 = evidence_records.record_sha256
      RETURNING id, ordinal
    )
    SELECT cl.id AS claim_id, e.id AS evidence_id FROM cl LEFT JOIN e ON true ORDER BY e.ordinal`)
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const written = result as unknown as { rows: { claim_id: string; evidence_id: string | null }[] }
  const rows = written.rows
  if (rows.length === 0) return null
  const evidenceIds = rows.flatMap((row) => (row.evidence_id === null ? [] : [row.evidence_id]))
  assert(evidenceIds.length === records.length, "a save wrote a different number of evidence rows")
  assert(rows.every((row) => row.claim_id === rows[0].claim_id), "one save wrote more than one claim")
  return { claimId: rows[0].claim_id, evidenceIds }
}

// ---------- read ----------

const versionOf = (stored: unknown) =>
  stored !== null && typeof stored === "object" && "schema_version" in stored ? stored.schema_version : undefined

interface StoredEvidence {
  evidenceId: string
  runId: string
  claimId: string
  ordinal: number
  artifactRef: string
  record: unknown
  recordSha256: string
}

interface StoredClaim {
  claimId: string
  runId: string
  candidateId: string
  claim: unknown
  claimSha256: string
  evidence: StoredEvidence[]
}

/** Dispatch on the versions, parse, then re-run the save's checks as asserts against the stored artifacts. */
function openClaim(
  stored: StoredClaim,
  runId: string,
  candidateId: string,
  artifacts: Map<string, PreparedArtifact>
): SavedClaim {
  const where = `claim ${stored.claimId}`
  if (versionOf(stored.claim) !== SCHEMA_VERSION) {
    throw new EvidenceRecordError("unsupported_version", `${where}: claim schema_version`)
  }
  for (const e of stored.evidence) {
    if (versionOf(e.record) !== SCHEMA_VERSION) {
      throw new EvidenceRecordError("unsupported_version", `${where}: evidence ${e.evidenceId} schema_version`)
    }
  }
  const claim = ClaimV1Schema.safeParse(stored.claim)
  assert(claim.success, `${where}: stored claim does not parse`)
  assert(stored.runId === runId && stored.candidateId === candidateId, `${where}: run or candidate id disagrees`)
  assert(
    stateProblem(claim.data.state, claim.data.unverified_reason, stored.evidence.length) === null,
    `${where}: state disagrees with its evidence`
  )
  assert(stored.evidence.length <= EVIDENCE_PER_CLAIM_MAX, `${where}: more evidence than the cap`)
  const evidence = stored.evidence.map((e, ordinal): SavedEvidence => {
    const at = `${where}, evidence ${e.evidenceId}`
    assert(e.ordinal === ordinal, `${at}: ordinals not 0..n-1`)
    assert(e.runId === runId && e.claimId === stored.claimId, `${at}: run or claim id disagrees`)
    const record = EvidenceV1Schema.safeParse(e.record)
    assert(record.success, `${at}: stored record does not parse`)
    assert(sha256(canonicalJson(e.record)) === e.recordSha256, `${at}: stored record hash differs`)
    const { assertion_class, source, terms, artifact, locator, passage } = record.data
    assert(assertion_class === ASSERTION_CLASS_BY_KIND[source.kind], `${at}: assertion_class disagrees with source kind`)
    assert(REDISTRIBUTABLE_LICENCES.includes(terms.licence), `${at}: licence not redistributable`)
    const content = artifacts.get(e.artifactRef)
    assert(content !== undefined && artifact.sha256 === e.artifactRef, `${at}: artifact missing or not the one it links to`)
    assert(artifact.bytes === content.bytes, `${at}: artifact byte count differs`)
    assert(passageAt(content.parsed, locator) === passage, `${at}: passage not found at its locator`)
    assert(sourceMismatch(content.parsed, record.data) === null, `${at}: source differs from the artifact`)
    return { evidenceId: e.evidenceId, ordinal, record: record.data }
  })
  assert(
    claimHash(stored.claim, stored.evidence.map((e) => e.record)) === stored.claimSha256,
    `${where}: stored claim hash differs`
  )
  return { claimId: stored.claimId, runId, candidateId, claim: claim.data, evidence }
}

/** A stored artifact, its content re-hashed, re-counted and re-parsed. */
function openArtifact(sha: string, bytes: number, mediaType: string, base64: string): PreparedArtifact {
  const content = Buffer.from(base64, "base64")
  assert(sha256Bytes(content) === sha, `artifact ${sha}: content hash differs`)
  assert(content.byteLength === bytes && bytes <= EVIDENCE_ARTIFACT_BYTES_MAX, `artifact ${sha}: byte count differs`)
  assert(mediaType === "application/json", `artifact ${sha}: unknown media type`)
  const parsed = parseArtifact(content)
  assert(parsed !== undefined, `artifact ${sha}: not UTF-8 JSON`)
  return { sha256: sha, bytes, content, parsed }
}

/**
 * The candidate's claims, without calling any service, in save order (created_at, then id), each
 * with its evidence by ordinal. Null when the run is not the caller's, the candidate is not in that
 * run, or either id is not a uuid; [] for a candidate with none.
 */
export async function getCandidateClaims(
  db: Db,
  ownerId: string,
  runId: string,
  candidateId: string
): Promise<SavedClaim[] | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  // Postgres matches a uuid in any case but returns it lower case; the read checks compare strings.
  const run = runId.toLowerCase()
  const candidate = candidateId.toLowerCase()
  // One statement: the run and candidate rows come back even without claims, which tells "none" from
  // "not yours". Claims, evidence and artifacts are joined on one id each, so the run-id agreement in
  // openClaim is a real check. Each artifact's content comes once, on its first row.
  const rows = await db
    .select({
      candidateId: candidateHypotheses.id,
      claimId: claimRecords.id,
      claimRunId: claimRecords.runId,
      claimCandidateId: claimRecords.candidateId,
      claim: claimRecords.claim,
      claimSha256: claimRecords.claimSha256,
      evidenceId: evidenceRecords.id,
      evidenceRunId: evidenceRecords.runId,
      evidenceClaimId: evidenceRecords.claimId,
      ordinal: evidenceRecords.ordinal,
      artifactRef: evidenceRecords.artifactSha256,
      record: evidenceRecords.record,
      recordSha256: evidenceRecords.recordSha256,
      artifactSha256: evidenceArtifacts.sha256,
      artifactBytes: evidenceArtifacts.bytes,
      mediaType: evidenceArtifacts.mediaType,
      content: sql<string | null>`CASE WHEN row_number() OVER (PARTITION BY ${evidenceArtifacts.sha256}) = 1
        THEN encode(${evidenceArtifacts.content}, 'base64') END`,
    })
    .from(runs)
    .leftJoin(candidateHypotheses, and(eq(candidateHypotheses.runId, runs.id), eq(candidateHypotheses.id, candidate)))
    .leftJoin(claimRecords, eq(claimRecords.candidateId, candidateHypotheses.id))
    .leftJoin(evidenceRecords, eq(evidenceRecords.claimId, claimRecords.id))
    .leftJoin(evidenceArtifacts, eq(evidenceArtifacts.sha256, evidenceRecords.artifactSha256))
    .where(and(eq(runs.id, run), eq(runs.ownerId, ownerId)))
    .orderBy(asc(claimRecords.createdAt), asc(claimRecords.id), asc(evidenceRecords.ordinal))
  if (rows.length === 0 || rows[0].candidateId === null) return null
  if (rows[0].claimId === null) return []

  const artifacts = new Map<string, PreparedArtifact>()
  const claims = new Map<string, StoredClaim>()
  for (const row of rows) {
    const { claimId, claimRunId, claimCandidateId, claim, claimSha256 } = row
    assert(
      claimId !== null && claimRunId !== null && claimCandidateId !== null && claimSha256 !== null,
      "a joined claim row has null columns"
    )
    let stored = claims.get(claimId)
    if (stored === undefined) {
      stored = { claimId, runId: claimRunId, candidateId: claimCandidateId, claim, claimSha256, evidence: [] }
      claims.set(claimId, stored)
    }
    const { evidenceId, evidenceRunId, evidenceClaimId, ordinal, artifactRef, record, recordSha256 } = row
    if (evidenceId === null) continue
    assert(
      evidenceRunId !== null &&
        evidenceClaimId !== null &&
        ordinal !== null &&
        artifactRef !== null &&
        recordSha256 !== null,
      "a joined evidence row has null columns"
    )
    stored.evidence.push({ evidenceId, runId: evidenceRunId, claimId: evidenceClaimId, ordinal, artifactRef, record, recordSha256 })
    const { artifactSha256, artifactBytes, mediaType, content } = row
    if (content === null) continue
    assert(artifactSha256 !== null && artifactBytes !== null && mediaType !== null, "a joined artifact row has null columns")
    artifacts.set(artifactSha256, openArtifact(artifactSha256, artifactBytes, mediaType, content))
  }
  return [...claims.values()].map((stored) => openClaim(stored, run, candidate, artifacts))
}
