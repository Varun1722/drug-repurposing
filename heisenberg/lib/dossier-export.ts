// One canonical, immutable JSON export of a run's stored records (docs/rolling-wave/heisenberg/slices/009-canonical-dossier-export.md).
// A revision pins two positions: `as_of_seq` (registry entries with seq ≤ it) and `records_as_of` (candidates,
// manifests and claims with created_at ≤ it). The body is canonicalJson(DossierV1), stored as text with its
// hash; every read rebuilds it from the records at its pins and must get the same bytes (pair check). No service
// is called: report mode spends nothing.

import { createHash } from "node:crypto"
import { open, readFile, rename, rm } from "node:fs/promises"
import { dirname } from "node:path"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, getRunCandidates, ManifestV1Schema, sha256, type SavedCandidate } from "./candidate-records"
import type { CombinedRow } from "./candidate-types"
import type { Db } from "./db"
import { CANDIDATE_LISTS } from "./db-schema"
import {
  DOSSIER_ENTRIES_PER_RUN_MAX,
  DossierError,
  EntryV1Schema,
  getRunRegistry,
  outcomeTiming,
  type RegistryEntry,
} from "./dossier-registry"
import {
  ClaimV1Schema,
  EvidenceV1Schema,
  getRunClaims,
  hasConstraint,
  REDISTRIBUTABLE_LICENCES,
  valueAt,
  type SavedClaim,
} from "./evidence-records"
import { isRunId } from "./runs"

/** UTF-8 bytes of one export body: a full Deep run is about 200–400 KB; claims at their caps on many candidates are refused. */
export const DOSSIER_EXPORT_BYTES_MAX = 1024 * 1024
export const DOSSIER_SCHEMA_REVISION = 1
const REVISION_CONSTRAINT = "dossier_exports_revision"
const NOT_EXPORTED_REASON = "schema revision 1 carries candidates, manifests, claims with their evidence passages, and registry entries"
const NOT_EXPORTED: DossierV1["not_exported"] = [
  ...["overlap_records", "stage_results", "stage_jobs", "spend_reservations", "docking_results", "chat_messages"].map((records) => ({
    records,
    reason: NOT_EXPORTED_REASON,
  })),
  {
    records: "evidence_artifacts",
    reason: "the export carries each passage with its artifact's sha256 and byte count; the whole artifact stays in storage and opens through the evidence page",
  },
  { records: "runs.title, runs.favorite, runs.status", reason: "a user can change them, so a revision's bytes would change" },
]

export interface ExportOptions {
  schemaRevision: 1
  asOfSeq: number
  ordering: "v1"
  rights: { licences: string[] }
  bytesMax: number
  entriesMax: number
}

// ---------- the export's schema ----------

const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)
const count = z.number().int().nonnegative()
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)
const OmittedSchema = z.strictObject({ reason: z.string().min(1) })

const DossierV1Schema = z.strictObject({
  schema: z.literal("heisenberg.dossier"),
  schema_revision: z.literal(DOSSIER_SCHEMA_REVISION),
  run: z.strictObject({ run_id: z.string(), disease: z.string() }),
  revision: z.number().int().positive(),
  as_of_seq: count,
  records_as_of: z.string().nullable(),
  options: z.strictObject({
    ordering: z.literal("v1"),
    rights: z.strictObject({ licences: z.array(z.string()) }),
    bytes_max: count,
    entries_max: count,
  }),
  // Manifests and rows are checked in full by the rebuild (lib/candidate-records.ts's schemas) and compared byte for byte.
  manifests: z.array(z.strictObject({ manifest_id: z.string(), manifest_sha256: sha256Hex, manifest: z.custom<Record<string, unknown>>(isObject) })),
  candidates: z.array(
    z.strictObject({
      candidate_id: z.string(),
      manifest_id: z.string(),
      list: z.enum(CANDIDATE_LISTS),
      drug_ec_id: z.string(),
      row: z.custom<CombinedRow>(isObject),
      row_sha256: sha256Hex,
      claims: z.array(
        z.strictObject({
          claim_id: z.string(),
          claim_sha256: sha256Hex,
          claim: ClaimV1Schema,
          evidence: z.array(
            z.strictObject({
              evidence_id: z.string(),
              ordinal: count,
              record_sha256: sha256Hex,
              record: EvidenceV1Schema.nullable(),
              omitted: OmittedSchema.nullable(),
            })
          ),
        })
      ),
    })
  ),
  entries: z.array(
    z.strictObject({
      entry_id: z.string(),
      seq: z.number().int().positive(),
      kind: z.enum(["decision", "outcome", "correction"]),
      candidate_id: z.string(),
      refers_to: z.string().nullable(),
      recorded_at: z.string(),
      entry: EntryV1Schema,
      entry_sha256: sha256Hex,
      timing: z.enum(["after_lock", "before_lock", "unknown"]).nullable(),
    })
  ),
  omitted: z.array(z.strictObject({ evidence_id: z.string(), reason: z.string() })),
  not_exported: z.array(z.strictObject({ records: z.string(), reason: z.string() })),
  counts: z.strictObject({ candidates: count, claims: count, evidence: count, entries: count, omitted: count }),
})
export type DossierV1 = z.output<typeof DossierV1Schema>

// ---------- records ----------

export interface DossierRecords {
  run: { runId: string; disease: string }
  asOfSeq: number
  /** The greatest created_at among the candidate, manifest and claim rows loaded; null when none. */
  recordsAsOf: string | null
  /** Every manifest of the run within the pin, including one no candidate uses (an empty stage is information). */
  manifests: StoredManifest[]
  candidates: (SavedCandidate & { createdAt: string })[]
  claims: (SavedClaim & { createdAt: string })[]
  entries: RegistryEntry[]
}

/** A manifest as stored, its version, schema and hash re-checked (used by a candidate or not). */
interface StoredManifest {
  manifestId: string
  manifest: Record<string, unknown>
  createdAt: string
}

/** Every current record of the run, re-checked by its reader, with created_at as SQL text. */
interface AllRecords {
  run: { runId: string; disease: string }
  candidates: SavedCandidate[]
  claims: SavedClaim[]
  entries: RegistryEntry[]
  manifests: StoredManifest[]
  times: { candidates: Record<string, string>; claims: Record<string, string> }
  revisionHead: number
  /** Whether the run holds a trial search (010a), which schema revision 1 does not carry. */
  hasTrialSearches: boolean
  /** Whether the run holds a literature trace (010b), which schema revision 1 does not carry either. */
  hasLiteratureTraces: boolean
}

const createdAtText = (table: string) =>
  sql.raw(`json_object_agg(${table}.id, to_char(${table}.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))`)

/** SQL true when run `r` holds a trial search: schema revision 1 cannot carry it, and its not_exported list cannot change. */
const trialSearchesHeld = sql`EXISTS (SELECT 1 FROM trial_searches t WHERE t.run_id = r.id)`
const trialSearchesRefused = () =>
  new DossierError("unsupported_version", "the run holds trial_searches, which schema revision 1 does not carry; nothing was written")
/** SQL true when run `r` holds a literature trace: refused for the same reason as a trial search. */
const literatureTracesHeld = sql`EXISTS (SELECT 1 FROM literature_traces l WHERE l.run_id = r.id)`
const literatureTracesRefused = () =>
  new DossierError("unsupported_version", "the run holds literature_traces, which schema revision 1 does not carry; nothing was written")

/** A stored manifest: its version, schema and hash, as getRunCandidates and getRunManifest check it. */
function openManifest(manifestId: string, manifest: unknown, manifestSha256: string, createdAt: string): StoredManifest {
  const version = isObject(manifest) && "schema_version" in manifest ? manifest.schema_version : undefined
  if (version !== 1) throw new DossierError("unsupported_version", `manifest ${manifestId}: schema_version`)
  assert(ManifestV1Schema.safeParse(manifest).success, `manifest ${manifestId}: stored manifest does not parse`)
  assert(isObject(manifest) && sha256(canonicalJson(manifest)) === manifestSha256, `manifest ${manifestId}: stored manifest hash differs`)
  return { manifestId, manifest, createdAt }
}

/** Four statements, whatever the run holds: the run and its created_at times, candidates, claims, registry. */
async function loadAll(db: Db, ownerId: string, run: string): Promise<AllRecords | null> {
  // First: a row saved after this read has no time here, so it is left out (pinRecords) even if a later reader sees it.
  const result = await db.execute(sql`
    SELECT r.disease,
      (SELECT coalesce(max(e.revision), 0)::int FROM dossier_exports e WHERE e.run_id = r.id) AS revision_head,
      ${trialSearchesHeld} AS trial_searches,
      ${literatureTracesHeld} AS literature_traces,
      (SELECT ${createdAtText("h")} FROM candidate_hypotheses h WHERE h.run_id = r.id) AS candidates,
      (SELECT json_agg(json_build_object('id', m.id, 'manifest', m.manifest, 'sha256', m.manifest_sha256,
        'created_at', to_char(m.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))
       FROM run_manifests m WHERE m.run_id = r.id) AS manifests,
      (SELECT ${createdAtText("c")} FROM claim_records c WHERE c.run_id = r.id) AS claims
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  type Manifest = { id: string; manifest: unknown; sha256: string; created_at: string }
  type Row = {
    disease: string
    revision_head: number
    trial_searches: boolean
    literature_traces: boolean
    candidates: Record<string, string> | null
    manifests: Manifest[] | null
    claims: Record<string, string> | null
  }
  const rows = (result as unknown as { rows: Row[] }).rows
  if (rows.length === 0) return null
  const [row] = rows
  const candidates = await getRunCandidates(db, ownerId, run)
  const claims = await getRunClaims(db, ownerId, run)
  const entries = await getRunRegistry(db, ownerId, run)
  if (candidates === null || claims === null || entries === null) return null
  const manifests = (row.manifests ?? []).map((m) => openManifest(m.id, m.manifest, m.sha256, m.created_at))
  const times = { candidates: row.candidates ?? {}, claims: row.claims ?? {} }
  return {
    run: { runId: run, disease: row.disease },
    manifests,
    candidates,
    claims,
    entries,
    times,
    revisionHead: Number(row.revision_head),
    hasTrialSearches: row.trial_searches,
    hasLiteratureTraces: row.literature_traces,
  }
}

type Pin = { asOfSeq: number; recordsAsOf: string | null | "head" }

/** Pure. The records at a pin: entries with seq ≤ asOfSeq; rows with a created_at ≤ recordsAsOf ("head": all; null: none). */
function pinRecords(all: AllRecords, pin: Pin): DossierRecords {
  const within = (time: string | undefined) => {
    if (time === undefined || pin.recordsAsOf === null) return false
    return pin.recordsAsOf === "head" || time <= pin.recordsAsOf
  }
  const manifests = all.manifests.filter((m) => within(m.createdAt))
  const keptManifests = new Set(manifests.map((m) => m.manifestId))
  const candidates = all.candidates.flatMap((c) => {
    const createdAt = all.times.candidates[c.candidateId]
    return within(createdAt) && keptManifests.has(c.manifestId) ? [{ ...c, createdAt }] : []
  })
  const kept = new Set(candidates.map((c) => c.candidateId))
  const claims = all.claims.flatMap((c) => {
    const createdAt = all.times.claims[c.claimId]
    return within(createdAt) && kept.has(c.candidateId) ? [{ ...c, createdAt }] : []
  })
  // UTC text in one fixed width, so string order is time order.
  const times = [...manifests.map((m) => m.createdAt), ...candidates.map((c) => c.createdAt), ...claims.map((c) => c.createdAt)]
  const recordsAsOf = times.length === 0 ? null : times.reduce((a, b) => (a > b ? a : b))
  const entries = all.entries.filter((e) => e.seq <= pin.asOfSeq)
  return { run: all.run, asOfSeq: pin.asOfSeq, recordsAsOf, manifests, candidates, claims, entries }
}

/**
 * The run's records at a pin, each re-checked by its reader, without calling any service. Null when the run is
 * not the caller's or runId is not a uuid.
 */
export async function loadDossierRecords(db: Db, ownerId: string, runId: string, pin: Pin): Promise<DossierRecords | null> {
  if (!isRunId(runId)) return null
  const all = await loadAll(db, ownerId, runId.toLowerCase())
  return all === null ? null : pinRecords(all, pin)
}

// ---------- build ----------

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const bodyOptions = (o: ExportOptions): DossierV1["options"] => ({
  ordering: o.ordering,
  rights: { licences: o.rights.licences },
  bytes_max: o.bytesMax,
  entries_max: o.entriesMax,
})

/** The candidates in ordering v1 (list, drug id, id), each with its claims (created_at, id) and evidence (ordinal). */
function buildCandidates(records: DossierRecords, licences: readonly string[], omitted: DossierV1["omitted"]): DossierV1["candidates"] {
  const candidates = [...records.candidates].sort(
    (a, b) => order(a.list, b.list) || order(a.row.drug_ec_id, b.row.drug_ec_id) || order(a.candidateId, b.candidateId)
  )
  const claims = [...records.claims].sort((a, b) => order(a.createdAt, b.createdAt) || order(a.claimId, b.claimId))
  return candidates.map((c) => ({
    candidate_id: c.candidateId,
    manifest_id: c.manifestId,
    list: c.list,
    drug_ec_id: c.row.drug_ec_id,
    row: c.row,
    row_sha256: sha256(canonicalJson(c.row)),
    claims: claims
      .filter((claim) => claim.candidateId === c.candidateId)
      .map((claim) => {
        const evidence = [...claim.evidence].sort((a, b) => a.ordinal - b.ordinal)
        return {
          claim_id: claim.claimId,
          // As 007b stores it: over the claim and its evidence records in ordinal order (re-checked by getRunClaims).
          claim_sha256: sha256(canonicalJson({ claim: claim.claim, evidence: evidence.map((e) => e.record) })),
          claim: claim.claim,
          evidence: evidence.map((e) => {
            const licence = e.record.terms.licence
            const left = licences.includes(licence) ? null : { reason: `licence_not_in_rights_policy: ${licence}` }
            if (left !== null) omitted.push({ evidence_id: e.evidenceId, reason: left.reason })
            const record = left === null ? e.record : null
            return { evidence_id: e.evidenceId, ordinal: e.ordinal, record_sha256: sha256(canonicalJson(e.record)), record, omitted: left }
          }),
        }
      }),
  }))
}

/** Entries by seq, each outcome with its timing against its decision's lock. */
function buildEntries(records: DossierRecords, carried: Set<string>): DossierV1["entries"] {
  const entries = [...records.entries].sort((a, b) => a.seq - b.seq)
  const byId = new Map(entries.map((e) => [e.entryId, e]))
  return entries.map((e) => {
    assert(e.seq <= records.asOfSeq, `dossier export rebuild: entry ${e.entryId} is past as_of_seq`)
    if (e.entry.kind !== "correction") {
      for (const claimId of e.entry.cites.claim_ids) {
        assert(carried.has(claimId), `dossier citation: entry ${e.entryId} cites claim ${claimId}, not in the export`)
      }
    }
    let timing: DossierV1["entries"][number]["timing"] = null
    if (e.entry.kind === "outcome") {
      const decision = e.refersTo === null ? undefined : byId.get(e.refersTo)
      assert(decision !== undefined, `dossier citation: entry ${e.entryId}: its decision is not in the export`)
      timing = outcomeTiming(decision.recordedAt, e.entry.first_available)
    }
    return {
      entry_id: e.entryId,
      seq: e.seq,
      kind: e.kind,
      candidate_id: e.candidateId,
      refers_to: e.refersTo,
      recorded_at: e.recordedAt,
      entry: e.entry,
      entry_sha256: e.entrySha256,
      timing,
    }
  })
}

/** Pure: the canonical bytes of the records, in ordering v1 whatever order they are given in; no filtering. */
export function buildDossier(records: DossierRecords, options: ExportOptions & { revision: number }): string {
  const omitted: DossierV1["omitted"] = []
  const candidates = buildCandidates(records, options.rights.licences, omitted)
  const manifests = [...records.manifests].sort((a, b) => order(a.manifestId, b.manifestId))
  const claims = candidates.flatMap((c) => c.claims)
  const entries = buildEntries(records, new Set(claims.map((c) => c.claim_id)))
  const dossier: DossierV1 = {
    schema: "heisenberg.dossier",
    schema_revision: DOSSIER_SCHEMA_REVISION,
    run: { run_id: records.run.runId, disease: records.run.disease },
    revision: options.revision,
    as_of_seq: records.asOfSeq,
    records_as_of: records.recordsAsOf,
    options: bodyOptions(options),
    manifests: manifests.map((m) => ({ manifest_id: m.manifestId, manifest_sha256: sha256(canonicalJson(m.manifest)), manifest: m.manifest })),
    candidates,
    entries,
    omitted,
    not_exported: NOT_EXPORTED,
    counts: {
      candidates: candidates.length,
      claims: claims.length,
      evidence: claims.reduce((n, c) => n + c.evidence.length, 0),
      entries: entries.length,
      omitted: omitted.length,
    },
  }
  return canonicalJson(dossier)
}

// ---------- options ----------

const OptionsSchema = z.strictObject({
  schemaRevision: z.literal(DOSSIER_SCHEMA_REVISION),
  asOfSeq: count,
  ordering: z.literal("v1"),
  rights: z.strictObject({ licences: z.array(z.string()) }),
  bytesMax: z.number().int().min(1).max(DOSSIER_EXPORT_BYTES_MAX),
  entriesMax: z.number().int().min(0).max(DOSSIER_ENTRIES_PER_RUN_MAX),
})

/** Every option required, no defaults. Throws DossierError: unsupported_version, invalid. */
function parseOptions(options: unknown): ExportOptions {
  if (options !== null && typeof options === "object" && "schemaRevision" in options && options.schemaRevision !== DOSSIER_SCHEMA_REVISION) {
    throw new DossierError("unsupported_version", "options.schemaRevision")
  }
  const parsed = OptionsSchema.safeParse(options)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
    throw new DossierError("invalid", `options${path}: ${issue.code}`)
  }
  checkLicences(parsed.data.rights.licences)
  return parsed.data
}

/** A rights policy can narrow REDISTRIBUTABLE_LICENCES, never widen it; sorted and unique. Throws DossierError invalid. */
function checkLicences(licences: readonly string[]): void {
  if (licences.some((l) => !REDISTRIBUTABLE_LICENCES.includes(l))) throw new DossierError("invalid", "rights.licences: not redistributable")
  if (licences.some((l, n) => n > 0 && licences[n - 1] >= l)) throw new DossierError("invalid", "rights.licences: not sorted and unique")
}

// ---------- store and read ----------

interface StoredExport {
  id: string
  revision: number
  schema_revision: number
  as_of_seq: number
  records_as_of: string | null
  options_sha256: string
  body: string
  body_sha256: string
  body_bytes: number
}

async function selectExport(db: Db, ownerId: string, run: string, where: SQL): Promise<StoredExport | null> {
  const result = await db.execute(sql`
    SELECT e.id, e.revision, e.schema_revision, e.as_of_seq, e.options_sha256, e.body, e.body_sha256, e.body_bytes,
      to_char(e.records_as_of AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS records_as_of
    FROM dossier_exports e JOIN runs r ON r.id = e.run_id
    WHERE r.id = ${run} AND r.owner_id = ${ownerId} AND ${where}
    ORDER BY e.revision DESC LIMIT 1`)
  const rows = (result as unknown as { rows: StoredExport[] }).rows
  return rows.length === 0 ? null : { ...rows[0], revision: Number(rows[0].revision), as_of_seq: Number(rows[0].as_of_seq) }
}

/** The stored body's hash and schema, then the pair check: rebuilt from the records at its pins, it equals the stored bytes. */
function checkStored(stored: StoredExport, all: AllRecords): DossierV1 {
  const at = `revision ${stored.revision}`
  if (stored.schema_revision !== DOSSIER_SCHEMA_REVISION) throw new DossierError("unsupported_version", `${at}: schema_revision`)
  const bytes = Buffer.byteLength(stored.body, "utf8")
  assert(sha256(stored.body) === stored.body_sha256 && bytes === Number(stored.body_bytes), `dossier export hash: ${at}: body hash or byte count differs`)
  const parsedJson: unknown = JSON.parse(stored.body)
  if (isObject(parsedJson) && "schema_revision" in parsedJson && parsedJson.schema_revision !== DOSSIER_SCHEMA_REVISION) {
    throw new DossierError("unsupported_version", `${at}: body schema_revision`)
  }
  const parsed = DossierV1Schema.safeParse(parsedJson)
  assert(parsed.success, `dossier export schema: ${at}: body does not parse`)
  const dossier = parsed.data
  assert(sha256(canonicalJson(dossier.options)) === stored.options_sha256, `dossier export rebuild: ${at}: options differ from options_sha256`)
  const { ordering, rights, bytes_max, entries_max } = dossier.options
  const options = parseOptions({ schemaRevision: DOSSIER_SCHEMA_REVISION, asOfSeq: stored.as_of_seq, ordering, rights, bytesMax: bytes_max, entriesMax: entries_max })
  const records = pinRecords(all, { asOfSeq: stored.as_of_seq, recordsAsOf: stored.records_as_of })
  const rebuilt = buildDossier(records, { ...options, revision: stored.revision })
  assert(rebuilt === stored.body, `dossier export rebuild: ${at}: the records at its pins give other bytes`)
  return dossier
}

const exportResult = (stored: StoredExport) => ({
  exportId: stored.id,
  revision: stored.revision,
  asOfSeq: stored.as_of_seq,
  recordsAsOf: stored.records_as_of,
  bodySha256: stored.body_sha256,
  bodyBytes: Number(stored.body_bytes),
})

/**
 * SQL, true when the run's candidate, manifest and claim rows with created_at ≤ records_as_of (all of them when it
 * is null) are as many as the records carry: a row committed after the load with an earlier created_at fails it.
 */
function recordsMatch(records: DossierRecords) {
  const within = (column: string) => sql`(${records.recordsAsOf}::timestamptz IS NULL OR ${sql.raw(column)} <= ${records.recordsAsOf}::timestamptz)`
  return sql`(SELECT count(*) FROM candidate_hypotheses h WHERE h.run_id = r.id AND ${within("h.created_at")}) = ${records.candidates.length}
    AND (SELECT count(*) FROM run_manifests m WHERE m.run_id = r.id AND ${within("m.created_at")}) = ${records.manifests.length}
    AND (SELECT count(*) FROM claim_records c WHERE c.run_id = r.id AND ${within("c.created_at")}) = ${records.claims.length}`
}

/** Build at the registry head and insert, unless a revision with the same pins and options exists; conflict when records moved. */
async function storeAtHead(db: Db, ownerId: string, run: string, all: AllRecords, options: ExportOptions, optionsSha: string) {
  const records = pinRecords(all, { asOfSeq: options.asOfSeq, recordsAsOf: "head" })
  if (records.entries.length > options.entriesMax) throw new DossierError("over_cap", `entries: ${records.entries.length} > ${options.entriesMax}`)
  const body = buildDossier(records, { ...options, revision: all.revisionHead + 1 })
  const bytes = Buffer.byteLength(body, "utf8")
  if (bytes > options.bytesMax) throw new DossierError("over_cap", `body: ${bytes} bytes > ${options.bytesMax}`)
  let result
  try {
    // ON CONFLICT DO NOTHING: an UPDATE is refused by the immutability trigger; the same pins return the existing row below.
    result = await db.execute(sql`
      WITH r AS (SELECT id FROM runs WHERE id = ${run} AND owner_id = ${ownerId}),
      ok AS (SELECT r.id FROM r WHERE ${recordsMatch(records)} AND NOT ${trialSearchesHeld} AND NOT ${literatureTracesHeld}),
      ins AS (
        INSERT INTO dossier_exports (run_id, revision, schema_revision, as_of_seq, options_sha256, records_as_of, body, body_sha256, body_bytes)
        SELECT id, ${all.revisionHead + 1}::int, ${DOSSIER_SCHEMA_REVISION}::int, ${options.asOfSeq}::int, ${optionsSha},
          ${records.recordsAsOf}::timestamptz, ${body}, ${sha256(body)}, ${bytes}::int
        FROM ok
        ON CONFLICT DO NOTHING
      )
      SELECT EXISTS (SELECT 1 FROM ok) AS records_match, ${trialSearchesHeld} AS trial_searches, ${literatureTracesHeld} AS literature_traces FROM r`)
  } catch (error) {
    if (hasConstraint(error, REVISION_CONSTRAINT)) throw new DossierError("conflict", `a concurrent export took revision ${all.revisionHead + 1}`)
    throw error
  }
  const rows = (result as unknown as { rows: { records_match: boolean; trial_searches: boolean; literature_traces: boolean }[] }).rows
  if (rows.length === 0) return null // the run is not the caller's (deleted meanwhile)
  if (rows[0].trial_searches) throw trialSearchesRefused() // saved after loadAll's check
  if (rows[0].literature_traces) throw literatureTracesRefused() // saved after loadAll's check
  if (!rows[0].records_match) throw new DossierError("conflict", "records were saved meanwhile at or before records_as_of; retry")
  return selectExport(
    db,
    ownerId,
    run,
    sql`e.schema_revision = ${DOSSIER_SCHEMA_REVISION}::int AND e.as_of_seq = ${options.asOfSeq}::int AND e.options_sha256 = ${optionsSha}
      AND e.records_as_of IS NOT DISTINCT FROM ${records.recordsAsOf}::timestamptz`
  )
}

/**
 * Store one revision of the run's export, or return the existing one with the same pins and options (same id, same
 * bytes). asOfSeq at the registry head builds from the current records; below it, it must name an existing
 * revision's as_of_seq for these options (the latest such revision is returned). The stored row is read back and
 * rebuilt. Throws DossierError: unsupported_version (also for a run holding a trial search or a literature trace), invalid, over_cap
 * (nothing written), conflict (a concurrent export took the revision number; retry). Null when the run is not the
 * caller's or runId is not a uuid.
 */
export async function exportDossier(db: Db, ownerId: string, runId: string, options: ExportOptions) {
  const parsed = parseOptions(options)
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const all = await loadAll(db, ownerId, run)
  if (all === null) return null
  if (all.hasTrialSearches) throw trialSearchesRefused()
  if (all.hasLiteratureTraces) throw literatureTracesRefused()
  const head = all.entries.length === 0 ? 0 : all.entries[all.entries.length - 1].seq
  if (parsed.asOfSeq > head) throw new DossierError("invalid", `options.asOfSeq: past the registry head ${head}`)
  const optionsSha = sha256(canonicalJson(bodyOptions(parsed)))
  let stored: StoredExport | null
  if (parsed.asOfSeq < head) {
    stored = await selectExport(db, ownerId, run, sql`e.schema_revision = ${DOSSIER_SCHEMA_REVISION}::int AND e.as_of_seq = ${parsed.asOfSeq}::int AND e.options_sha256 = ${optionsSha}`)
    if (stored === null) throw new DossierError("invalid", "options.asOfSeq: below the registry head and no revision of these options has it")
  } else {
    stored = await storeAtHead(db, ownerId, run, all, parsed, optionsSha)
    if (stored === null) return null // the run is not the caller's (deleted meanwhile)
  }
  checkStored(stored, all)
  return exportResult(stored)
}

/**
 * One stored revision, its hash, schema and rebuild re-checked, without calling any service. Null when the run is
 * not the caller's, runId is not a uuid, or the run has no such revision.
 */
export async function readDossierExport(db: Db, ownerId: string, runId: string, revision: number) {
  if (!isRunId(runId) || !Number.isSafeInteger(revision) || revision < 1) return null
  const run = runId.toLowerCase()
  const stored = await selectExport(db, ownerId, run, sql`e.revision = ${revision}::int`)
  if (stored === null) return null
  const all = await loadAll(db, ownerId, run)
  if (all === null) return null
  const dossier = checkStored(stored, all)
  return { ...exportResult(stored), schemaRevision: stored.schema_revision, body: stored.body, dossier }
}

// ---------- the evidence pointer ----------

/**
 * One evidence record of the run with its stored artifact re-hashed and the whole field at its locator, or the
 * licence reason (no text) when the rights policy leaves it out. Throws DossierError invalid for a rights policy
 * outside REDISTRIBUTABLE_LICENCES or not sorted and unique. Null when the run is not the caller's, an id is
 * not a uuid, or the run has no such evidence.
 */
export async function getEvidencePointer(db: Db, ownerId: string, runId: string, evidenceId: string, rights: { licences: string[] }) {
  checkLicences(rights.licences)
  if (!isRunId(runId) || !isRunId(evidenceId)) return null
  const id = evidenceId.toLowerCase()
  // getRunClaims re-checks each record's hash, its artifact's hash and byte count, and the passage at its locator.
  const claims = await getRunClaims(db, ownerId, runId)
  const claim = claims?.find((c) => c.evidence.some((e) => e.evidenceId === id))
  const evidence = claim?.evidence.find((e) => e.evidenceId === id)
  if (claim === undefined || evidence === undefined) return null
  const { source, terms, artifact, locator, passage } = evidence.record
  const base = { evidenceId: id, claimId: claim.claimId, candidateId: claim.candidateId, source, terms, artifact, locator }
  if (!rights.licences.includes(terms.licence)) {
    return { ...base, field: null, passage: null, omitted: { reason: `licence_not_in_rights_policy: ${terms.licence}` } }
  }
  const result = await db.execute(sql`SELECT convert_from(content, 'UTF8') AS content FROM evidence_artifacts WHERE sha256 = ${artifact.sha256}`)
  const [row] = (result as unknown as { rows: { content: string }[] }).rows
  const field = valueAt(JSON.parse(row.content), locator.path)
  assert(typeof field === "string", `evidence ${id}: the value at its locator is not text`)
  return { ...base, field, passage, omitted: null }
}

// ---------- files ----------

const sha256Bytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

/**
 * Write a stored body to `path` through `${path}.partial` (replacing any leftover), fsynced, re-read and re-hashed,
 * then renamed: never a partial file at `path`. "unchanged" when `path` already holds these bytes; DossierError
 * conflict when it holds others (left unchanged); invalid when the body does not match bodySha256.
 */
export async function writeExportFile(path: string, body: string, bodySha256: string): Promise<"written" | "unchanged"> {
  if (sha256(body) !== bodySha256) throw new DossierError("invalid", "body: does not match bodySha256")
  const partial = `${path}.partial`
  const existing = await readFile(path).catch((error: unknown) => {
    if (isObject(error) && "code" in error && error.code === "ENOENT") return null
    throw error
  })
  if (existing !== null) {
    if (sha256Bytes(existing) !== bodySha256) throw new DossierError("conflict", "path: a different file exists")
    await rm(partial, { force: true })
    return "unchanged"
  }
  const file = await open(partial, "w")
  try {
    await file.writeFile(body, "utf8")
    await file.sync()
  } finally {
    await file.close()
  }
  assert(sha256Bytes(await readFile(partial)) === bodySha256, `writeExportFile: ${partial} reads back other bytes`)
  // shortcut: rename replaces a file another writer created at `path` after the check above; single-writer demo use only.
  await rename(partial, path)
  const dir = await open(dirname(path), "r")
  try {
    await dir.sync()
  } finally {
    await dir.close()
  }
  return "written"
}
