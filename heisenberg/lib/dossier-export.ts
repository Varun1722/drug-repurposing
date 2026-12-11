// One canonical, immutable JSON export of a run's stored records (docs/rolling-wave/heisenberg/slices/009-canonical-dossier-export.md).
// A revision pins two positions: `as_of_seq` (registry entries with seq ≤ it) and `records_as_of` (candidates,
// manifests and claims with created_at ≤ it). The body is canonicalJson(DossierV1), stored as text with its
// hash; every read rebuilds it from the records at its pins and must get the same bytes (pair check). No service
// is called: report mode spends nothing.
//
// Schema revision 2 (010c4, docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md) carries
// every kind revision 1 does plus trial searches, literature traces with their passages, overlap records, the dossier
// run, its reviews and edges, and analogue transfers; records_as_of pins every kind (an edge by its review's created_at).
// Revision 1's builder, bytes and refusals are unchanged; each stored revision is rebuilt by its own builder.

import { createHash } from "node:crypto"
import { open, readFile, rename, rm } from "node:fs/promises"
import { dirname } from "node:path"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { getTransfers, TransferV1Schema, type SavedTransfer } from "./analogue-transfer"
import { canonicalJson, getRunCandidates, ManifestV1Schema, PinSchema, sha256, type RunManifestV1, type SavedCandidate } from "./candidate-records"
import type { CombinedRow } from "./candidate-types"
import type { Db } from "./db"
import { CANDIDATE_LISTS } from "./db-schema"
import { getDossierRun, type SavedDossierRun } from "./dossier-records"
import {
  DOSSIER_ENTRIES_PER_RUN_MAX,
  DossierError,
  EntryV1Schema,
  getRunRegistry,
  outcomeTiming,
  type DecisionV2,
  type RegistryEntry,
  type RegistryEntryV1,
} from "./dossier-registry"
import { diseaseOfManifest, DossierEdgeV1Schema, DossierReviewV1Schema, independentSupport, type DossierRunV1 } from "./dossier-run"
import {
  ClaimV1Schema,
  EvidenceV1Schema,
  getRunClaims,
  hasConstraint,
  LICENCES_BY_SOURCE,
  REDISTRIBUTABLE_LICENCES,
  valueAt,
  type SavedClaim,
} from "./evidence-records"
import { requireRunPurpose } from "./gate-b-guard"
import { getLiteratureTraces, LiteratureTraceV1Schema, type SavedLiteratureTrace } from "./literature-records"
import { getRunOverlapRecord, type OverlapRecordV1, type SavedOverlapRecord } from "./overlap-records"
import { isRunId } from "./runs"
import { getTrialSearches, NEON_HTTP_RESPONSE_BYTES_MAX, TrialSearchV1Schema, type SavedTrialSearch } from "./trial-records"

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

/** UTF-8 bytes of one revision 2 body (refused above bytes_max, never truncated). */
export const DOSSIER_EXPORT_V2_BYTES_MAX = 16 * 1024 * 1024
export const DOSSIER_SCHEMA_REVISION_V2 = 2
/** Trial searches and literature traces one revision 2 export carries (the dossier run draws 10 and 60); over: over_cap. */
export const EXPORT_V2_TRIAL_SEARCHES_MAX = 16
export const EXPORT_V2_TRACES_MAX = 64
// selectExport reads a stored body in one response; JSON escaping can at most double it.
assert(2 * DOSSIER_EXPORT_V2_BYTES_MAX + 64 * 1024 < NEON_HTTP_RESPONSE_BYTES_MAX, "dossier-export: a revision 2 body's read exceeds one neon-http response")
const NOT_EXPORTED_V2_REASON = "schema revision 2 carries the run's evidence, dossier and registry records; job, spend, docking and chat records are not evidence"
const NOT_EXPORTED_V2: DossierV2["not_exported"] = [
  ...["stage_results", "stage_jobs", "spend_reservations", "docking_results", "chat_messages"].map((records) => ({ records, reason: NOT_EXPORTED_V2_REASON })),
  {
    records: "evidence_artifacts",
    reason: "whole artifacts stay in storage: each record carries its artifacts' sha256 and byte count, and each available passage its text under the rights policy",
  },
  {
    records: "judge prompts and replies beyond the stored trace",
    reason: "the trace carries the judge's model, prompt sha256 and stored reply; nothing else of a judge call is stored",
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

/** Revision 2's options: every one required, refused above its maximum, never defaulted. */
export interface ExportOptionsV2 {
  schemaRevision: 2
  asOfSeq: number
  ordering: "v2"
  rights: { licences: string[] }
  bytesMax: number
  entriesMax: number
}

// ---------- the export's schema ----------

const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)
const count = z.number().int().nonnegative()
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)
const OmittedSchema = z.strictObject({ reason: z.string().min(1) })

const RightsSchema = z.strictObject({ licences: z.array(z.string()) })
// Manifests and rows are checked in full by the rebuild (lib/candidate-records.ts's schemas) and compared byte for byte.
const ManifestItemSchema = z.strictObject({ manifest_id: z.string(), manifest_sha256: sha256Hex, manifest: z.custom<Record<string, unknown>>(isObject) })
const CandidateItemSchema = z.strictObject({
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
const EntryItemSchema = z.strictObject({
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
const OmittedListSchema = z.array(z.strictObject({ evidence_id: z.string(), reason: z.string() }))
const NotExportedSchema = z.array(z.strictObject({ records: z.string(), reason: z.string() }))

const DossierV1Schema = z.strictObject({
  schema: z.literal("heisenberg.dossier"),
  schema_revision: z.literal(DOSSIER_SCHEMA_REVISION),
  run: z.strictObject({ run_id: z.string(), disease: z.string() }),
  revision: z.number().int().positive(),
  as_of_seq: count,
  records_as_of: z.string().nullable(),
  options: z.strictObject({ ordering: z.literal("v1"), rights: RightsSchema, bytes_max: count, entries_max: count }),
  manifests: z.array(ManifestItemSchema),
  candidates: z.array(CandidateItemSchema),
  entries: z.array(EntryItemSchema),
  omitted: OmittedListSchema,
  not_exported: NotExportedSchema,
  counts: z.strictObject({ candidates: count, claims: count, evidence: count, entries: count, omitted: count }),
})
export type DossierV1 = z.output<typeof DossierV1Schema>

// A decision v2 is checked in full by the registry's read and compared byte for byte by the rebuild.
const DecisionV2ItemSchema = z.custom<DecisionV2>((v) => isObject(v) && v.schema_version === 2 && v.kind === "decision")

/** A transfer side as exported: a context's population quote null, and a pinned endpoint quote not_reported, when its passage's licence is omitted. */
const ShownSideSchema = z.strictObject({
  edge_id: z.string().nullable(),
  context: z.strictObject({ population: z.string().nullable(), design: z.array(z.string()), endpoint: PinSchema }).nullable(),
  reason: z.string(),
})
const ShownTransferSchema = TransferV1Schema.extend({ support: ShownSideSchema, counter: ShownSideSchema })

export const DossierV2Schema = z.strictObject({
  schema: z.literal("heisenberg.dossier"),
  schema_revision: z.literal(DOSSIER_SCHEMA_REVISION_V2),
  run: z.strictObject({ run_id: z.string(), disease: z.string() }),
  revision: z.number().int().positive(),
  as_of_seq: count,
  records_as_of: z.string().nullable(),
  options: z.strictObject({ ordering: z.literal("v2"), rights: RightsSchema, bytes_max: count, entries_max: count }),
  manifests: z.array(ManifestItemSchema),
  candidates: z.array(CandidateItemSchema.extend({ support: z.strictObject({ independent_observations: count.nullable() }) })),
  entries: z.array(EntryItemSchema.extend({ entry: z.union([EntryV1Schema, DecisionV2ItemSchema]) })),
  trial_searches: z.array(z.strictObject({ search_id: z.string(), candidate_id: z.string(), created_at: z.string(), search_sha256: sha256Hex, search: TrialSearchV1Schema })),
  literature_traces: z.array(
    z.strictObject({
      trace_id: z.string(),
      candidate_id: z.string(),
      created_at: z.string(),
      trace_sha256: sha256Hex,
      trace: LiteratureTraceV1Schema,
      passages: z.array(
        z.strictObject({ pmid: z.string(), passage_index: count, text: z.string().nullable(), licence: z.string(), attribution: z.string(), omitted: z.string().nullable() })
      ),
    })
  ),
  overlap_records: z.array(z.strictObject({ overlap_record_id: z.string(), created_at: z.string(), record_sha256: sha256Hex, record: z.custom<OverlapRecordV1>(isObject) })),
  dossier_run: z
    .strictObject({ dossier_run_id: z.string(), created_at: z.string(), dossier_run_sha256: sha256Hex, dossier_run: z.custom<DossierRunV1>(isObject) })
    .nullable(),
  dossier_reviews: z.array(
    z.strictObject({ review_id: z.string(), candidate_id: z.string(), seq: z.number().int().positive(), created_at: z.string(), review_sha256: sha256Hex, review: DossierReviewV1Schema })
  ),
  edges: z.array(z.strictObject({ edge_id: z.string(), review_id: z.string(), ordinal: count, edge_sha256: sha256Hex, edge: DossierEdgeV1Schema })),
  transfers: z.array(
    z.strictObject({
      transfer_id: z.string(),
      candidate_id: z.string().nullable(),
      created_at: z.string(),
      /** Of the stored transfer; `transfer` is it with each context quote the rights policy omits set as `omitted` says. */
      transfer_sha256: sha256Hex,
      transfer: ShownTransferSchema,
      omitted: z.array(z.strictObject({ path: z.array(z.string()), reason: z.string() })),
    })
  ),
  omitted: OmittedListSchema,
  not_exported: NotExportedSchema,
  counts: z.strictObject({
    candidates: count,
    claims: count,
    evidence: count,
    entries: count,
    omitted: count,
    trial_searches: count,
    literature_traces: count,
    passages: count,
    passages_omitted: count,
    overlap_records: count,
    dossier_reviews: count,
    edges: count,
    transfers: count,
  }),
})
export type DossierV2 = z.output<typeof DossierV2Schema>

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
  entries: RegistryEntryV1[]
}

/** A manifest as stored, its version, schema and hash re-checked (used by a candidate or not). */
interface StoredManifest {
  manifestId: string
  manifest: Record<string, unknown>
  createdAt: string
}

/** The records revision 2 carries beyond revision 1's, as their readers return them (each with its created_at). */
export interface DossierRecordsV2 extends Omit<DossierRecords, "entries"> {
  entries: RegistryEntry[]
  trialSearches: SavedTrialSearch[]
  traces: SavedLiteratureTrace[]
  overlaps: (SavedOverlapRecord & { createdAt: string })[]
  dossierRun: SavedDossierRun["dossierRun"]
  reviews: SavedDossierRun["reviews"]
  /** An edge is pinned by its review's created_at. */
  edges: SavedDossierRun["edges"]
  transfers: SavedTransfer[]
}

/** Every current record of the kinds revision 2 adds, re-checked by its reader. */
interface AllRecordsV2 {
  trialSearches: SavedTrialSearch[]
  traces: SavedLiteratureTrace[]
  overlaps: SavedOverlapRecord[]
  /** created_at of each overlap record (its reader returns none). */
  overlapTimes: Record<string, string>
  dossier: SavedDossierRun
  transfers: SavedTransfer[]
}

/** Every current record of the run, re-checked by its reader, with created_at as SQL text. */
interface AllRecords {
  run: { runId: string; disease: string }
  candidates: SavedCandidate[]
  claims: SavedClaim[]
  /** Every entry, decision v2 included: revision 1 refuses one within its pin. */
  entries: RegistryEntry[]
  manifests: StoredManifest[]
  times: { candidates: Record<string, string>; claims: Record<string, string> }
  revisionHead: number
  /** The first table of UNCARRIED the run holds rows of, or null. */
  uncarried: string | null
  /** Loaded for schema revision 2 only. */
  v2: AllRecordsV2 | null
}

const createdAtText = (table: string) =>
  sql.raw(`json_object_agg(${table}.id, to_char(${table}.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))`)

/**
 * Tables schema revision 1 does not carry, in refusal order: trial searches (010a), literature traces (010b), the
 * dossier run's records (010c2) and analogue transfers (010c3). A run holding any is refused, since revision 1's
 * not_exported list cannot change.
 */
const UNCARRIED = ["trial_searches", "literature_traces", "dossier_runs", "dossier_reviews", "dossier_edges", "analogue_transfers"] as const
/** SQL: the first UNCARRIED table run `r` holds rows of, or NULL. */
const uncarriedHeld = sql.raw(`coalesce(${UNCARRIED.map((t) => `(SELECT '${t}'::text WHERE EXISTS (SELECT 1 FROM ${t} x WHERE x.run_id = r.id))`).join(", ")})`)
const uncarriedRefused = (table: string) =>
  new DossierError("unsupported_version", `the run holds ${table}, which schema revision 1 does not carry; nothing was written`)

/** A stored manifest: its version, schema and hash, as getRunCandidates and getRunManifest check it. */
function openManifest(manifestId: string, manifest: unknown, manifestSha256: string, createdAt: string): StoredManifest {
  const version = isObject(manifest) && "schema_version" in manifest ? manifest.schema_version : undefined
  if (version !== 1) throw new DossierError("unsupported_version", `manifest ${manifestId}: schema_version`)
  assert(ManifestV1Schema.safeParse(manifest).success, `manifest ${manifestId}: stored manifest does not parse`)
  assert(isObject(manifest) && sha256(canonicalJson(manifest)) === manifestSha256, `manifest ${manifestId}: stored manifest hash differs`)
  return { manifestId, manifest, createdAt }
}

/**
 * Four statements, whatever the run holds: the run and its created_at times, candidates, claims, registry. Revision 2
 * also reads its kinds (loadV2) before the registry, so a decision v2 read finds the review it cites.
 */
async function loadAll(db: Db, ownerId: string, run: string, revision: 1 | 2): Promise<AllRecords | null> {
  // First: a row saved after this read has no time here, so it is left out (pinRecords) even if a later reader sees it.
  const result = await db.execute(sql`
    SELECT r.disease,
      (SELECT coalesce(max(e.revision), 0)::int FROM dossier_exports e WHERE e.run_id = r.id) AS revision_head,
      ${uncarriedHeld} AS uncarried,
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
    uncarried: string | null
    candidates: Record<string, string> | null
    manifests: Manifest[] | null
    claims: Record<string, string> | null
  }
  const rows = (result as unknown as { rows: Row[] }).rows
  if (rows.length === 0) return null
  const [row] = rows
  const candidates = await getRunCandidates(db, ownerId, run)
  const claims = await getRunClaims(db, ownerId, run)
  const v2 = revision === 2 ? await loadV2(db, ownerId, run) : null
  const entries = await getRunRegistry(db, ownerId, run)
  if (candidates === null || claims === null || entries === null || (revision === 2 && v2 === null)) return null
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
    uncarried: row.uncarried,
    v2,
  }
}

const V2_REFUSED = "the run holds a version 2 decision, which schema revision 1 does not carry; nothing was written"
/** Revision 1's entries: a decision v2 (010c) is carried by schema revision 2 only. */
function entriesV1(entries: RegistryEntry[]): RegistryEntryV1[] {
  const v1 = entries.filter((e): e is RegistryEntryV1 => e.entry.schema_version === 1)
  if (v1.length !== entries.length) throw new DossierError("unsupported_version", V2_REFUSED)
  return v1
}

/**
 * Revision 2's kinds: one statement for the overlap records' times and the candidates holding searches or traces, then
 * each kind's own reader (the dossier run, overlap records, transfers, and per candidate its searches and traces).
 */
async function loadV2(db: Db, ownerId: string, run: string): Promise<AllRecordsV2 | null> {
  const holding = (table: string) => sql.raw(`(SELECT json_agg(x.c ORDER BY x.c) FROM (SELECT DISTINCT t.candidate_id AS c FROM ${table} t WHERE t.run_id = r.id) x)`)
  const result = await db.execute(sql`
    SELECT (SELECT ${createdAtText("o")} FROM overlap_records o WHERE o.run_id = r.id) AS overlaps,
      ${holding("trial_searches")} AS searched, ${holding("literature_traces")} AS traced
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  type Row = { overlaps: Record<string, string> | null; searched: string[] | null; traced: string[] | null }
  const [row] = (result as unknown as { rows: Row[] }).rows
  if (row === undefined) return null
  const dossier = await getDossierRun(db, ownerId, run)
  const overlaps = await getRunOverlapRecord(db, ownerId, run)
  const transfers = await getTransfers(db, ownerId, run)
  if (dossier === null || overlaps === null || transfers === null) return null
  const trialSearches: SavedTrialSearch[] = []
  for (const candidate of row.searched ?? []) {
    const found = await getTrialSearches(db, ownerId, run, candidate)
    if (found === null) return null
    trialSearches.push(...found)
  }
  const traces: SavedLiteratureTrace[] = []
  for (const candidate of row.traced ?? []) {
    const found = await getLiteratureTraces(db, ownerId, run, candidate)
    if (found === null) return null
    traces.push(...found)
  }
  return { trialSearches, traces, overlaps, overlapTimes: row.overlaps ?? {}, dossier, transfers }
}

type Pin = { asOfSeq: number; recordsAsOf: string | null | "head" }

/** Whether a created_at is within a pin ("head": all; null: none). */
const withinPin = (pin: Pin) => (time: string | undefined) => {
  if (time === undefined || pin.recordsAsOf === null) return false
  return pin.recordsAsOf === "head" || time <= pin.recordsAsOf
}
/** The greatest of UTC texts in one fixed width (string order is time order), or null. */
const latest = (times: string[]) => (times.length === 0 ? null : times.reduce((a, b) => (a > b ? a : b)))

/** Pure. Revision 1's records at a pin (a decision v2 within it refused). */
function pinRecords(all: AllRecords, pin: Pin): DossierRecords {
  const pinned = pinCommon(all, pin)
  return { ...pinned, entries: entriesV1(pinned.entries) }
}

/** Pure. The records at a pin: entries with seq ≤ asOfSeq; rows with a created_at ≤ recordsAsOf ("head": all; null: none). */
function pinCommon(all: AllRecords, pin: Pin): Omit<DossierRecords, "entries"> & { entries: RegistryEntry[] } {
  const within = withinPin(pin)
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
  const recordsAsOf = latest([...manifests.map((m) => m.createdAt), ...candidates.map((c) => c.createdAt), ...claims.map((c) => c.createdAt)])
  const entries = all.entries.filter((e) => e.seq <= pin.asOfSeq)
  return { run: all.run, asOfSeq: pin.asOfSeq, recordsAsOf, manifests, candidates, claims, entries }
}

/**
 * Pure. Revision 2's records at a pin: revision 1's kinds, and every other kind by its created_at (an edge by its
 * review's), each kept only with the candidate (and a review only with the dossier run) it belongs to.
 */
function pinRecordsV2(all: AllRecords, pin: Pin): DossierRecordsV2 {
  assert(all.v2 !== null, "pinRecordsV2: revision 2's records were not loaded")
  const v2 = all.v2
  const within = withinPin(pin)
  const base = pinCommon(all, pin)
  const kept = new Set(base.candidates.map((c) => c.candidateId))
  const trialSearches = v2.trialSearches.filter((t) => within(t.createdAt) && kept.has(t.candidateId))
  const traces = v2.traces.filter((t) => within(t.createdAt) && kept.has(t.candidateId))
  const overlaps = v2.overlaps.flatMap((o) => {
    const createdAt = v2.overlapTimes[o.id]
    return within(createdAt) ? [{ ...o, createdAt }] : []
  })
  const run = v2.dossier.dossierRun
  const dossierRun = run !== null && within(run.createdAt) ? run : null
  // A review is saved after its dossier run and its candidate, a transfer after its candidate and donor review, so each
  // is within any pin they are. One without them was saved between this export's reads (outside concurrency): retry.
  const meanwhile = () => new DossierError("conflict", "records were saved meanwhile at or before records_as_of; retry")
  const reviews = v2.dossier.reviews.filter((v) => within(v.createdAt))
  if (reviews.some((v) => dossierRun === null || !kept.has(v.candidateId))) throw meanwhile()
  const keptReviews = new Set(reviews.map((v) => v.reviewId))
  const edges = v2.dossier.edges.filter((e) => keptReviews.has(e.reviewId))
  const transfers = v2.transfers.filter((t) => within(t.createdAt))
  const unkept = (t: SavedTransfer) => (t.candidateId !== null && !kept.has(t.candidateId)) || (t.transfer.donor_review_id !== null && !keptReviews.has(t.transfer.donor_review_id))
  if (transfers.some(unkept)) throw meanwhile()
  const recordsAsOf = latest(
    [base.recordsAsOf, dossierRun?.createdAt ?? null, ...[...trialSearches, ...traces, ...overlaps, ...reviews, ...transfers].map((x) => x.createdAt)].flatMap((t) => (t === null ? [] : [t]))
  )
  return { ...base, recordsAsOf, trialSearches, traces, overlaps, dossierRun, reviews, edges, transfers }
}

/**
 * The run's records at a pin, each re-checked by its reader, without calling any service. Null when the run is
 * not the caller's or runId is not a uuid.
 */
export async function loadDossierRecords(db: Db, ownerId: string, runId: string, pin: Pin): Promise<DossierRecords | null> {
  if (!isRunId(runId)) return null
  const all = await loadAll(db, ownerId, runId.toLowerCase(), 1)
  return all === null ? null : pinRecords(all, pin)
}

/** Revision 2's records at a pin, as loadDossierRecords. */
export async function loadDossierRecordsV2(db: Db, ownerId: string, runId: string, pin: Pin): Promise<DossierRecordsV2 | null> {
  if (!isRunId(runId)) return null
  const all = await loadAll(db, ownerId, runId.toLowerCase(), 2)
  return all === null ? null : pinRecordsV2(all, pin)
}

// ---------- build ----------

const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const bodyOptions = <O extends ExportOptions | ExportOptionsV2>(o: O): { ordering: O["ordering"]; rights: { licences: string[] }; bytes_max: number; entries_max: number } => ({
  ordering: o.ordering,
  rights: { licences: o.rights.licences },
  bytes_max: o.bytesMax,
  entries_max: o.entriesMax,
})

/** The candidates in ordering v1 (list, drug id, id), each with its claims (created_at, id) and evidence (ordinal). */
function buildCandidates(records: Pick<DossierRecords, "candidates" | "claims">, licences: readonly string[], omitted: DossierV1["omitted"]): DossierV1["candidates"] {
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

type EntryItem<E extends RegistryEntry> = Omit<DossierV1["entries"][number], "entry"> & { entry: E["entry"] }

/**
 * Entries by seq, each outcome with its timing against its decision's lock. `edgesOf` (revision 2): each carried
 * review's edge ids, which a decision v2's citations must be among.
 */
function buildEntries<E extends RegistryEntry>(records: { entries: E[]; asOfSeq: number }, carried: Set<string>, edgesOf?: Map<string, Set<string>>): EntryItem<E>[] {
  const entries = [...records.entries].sort((a, b) => a.seq - b.seq)
  const byId = new Map(entries.map((e) => [e.entryId, e]))
  return entries.map((e) => {
    assert(e.seq <= records.asOfSeq, `dossier export rebuild: entry ${e.entryId} is past as_of_seq`)
    if (e.entry.kind !== "correction") {
      for (const claimId of e.entry.cites.claim_ids) {
        assert(carried.has(claimId), `dossier citation: entry ${e.entryId} cites claim ${claimId}, not in the export`)
      }
    }
    if (e.entry.schema_version === 2) {
      const edges = edgesOf?.get(e.entry.cites.review_id)
      assert(edges !== undefined, `dossier citation: entry ${e.entryId} cites review ${e.entry.cites.review_id}, not in the export`)
      for (const edgeId of e.entry.cites.edge_ids) assert(edges.has(edgeId), `dossier citation: entry ${e.entryId} cites edge ${edgeId}, not in the export`)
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

const byTime = (a: { createdAt: string }, b: { createdAt: string }) => order(a.createdAt, b.createdAt)

/** A trace's passages, each with its PMC licence and its source's attribution; its text only when the rights policy has the licence. */
function tracePassages(t: SavedLiteratureTrace, licences: readonly string[]): DossierV2["literature_traces"][number]["passages"] {
  const licenceOf = new Map(t.trace.records.map((r) => [r.pmid, `PMC:${r.licence.code}`]))
  return t.passages.map((p) => {
    const licence = licenceOf.get(p.pmid)
    assert(licence !== undefined, `dossier export: trace ${t.traceId}: passage of PMID ${p.pmid} without its record`)
    const shown = licences.includes(licence)
    const attribution = LICENCES_BY_SOURCE.pubmed_record.attribution
    return { pmid: p.pmid, passage_index: p.passage_index, text: shown ? p.text : null, licence, attribution, omitted: shown ? null : `licence_not_in_rights_policy: ${licence}` }
  })
}

/**
 * A transfer as exported: its contexts' population and endpoint are verbatim quotes of its edges' passages (010c3), so
 * a rights policy without a passage's licence omits them as it omits the passage, each listed with the reason.
 */
function shownTransfer(t: SavedTransfer, records: DossierRecordsV2, licences: readonly string[]): Pick<DossierV2["transfers"][number], "transfer" | "omitted"> {
  const omitted: DossierV2["transfers"][number]["omitted"] = []
  const side = (name: "support" | "counter"): DossierV2["transfers"][number]["transfer"]["support"] => {
    const s = t.transfer[name]
    if (s.context === null || s.edge_id === null) return s
    const p = records.edges.find((e) => e.edgeId === s.edge_id)?.edge.pointer
    const record = records.traces.find((x) => x.traceId === p?.record_id)?.trace.records.find((r) => r.pmid === p?.pmid)
    assert(record !== undefined, `dossier export: transfer ${t.transferId}: ${name} edge's passage is not in the export`)
    const licence = `PMC:${record.licence.code}`
    if (licences.includes(licence)) return s
    const reason = `licence_not_in_rights_policy: ${licence}`
    omitted.push({ path: [name, "context", "population"], reason })
    const pinned = s.context.endpoint.state === "pinned"
    if (pinned) omitted.push({ path: [name, "context", "endpoint"], reason })
    return { ...s, context: { ...s.context, population: null, endpoint: pinned ? { state: "not_reported", reason } : s.context.endpoint } }
  }
  return { transfer: { ...t.transfer, support: side("support"), counter: side("counter") }, omitted }
}

/** Revision 2's sections of whole records with their ids and times: searches, overlap records and transfers by created_at then id. */
function runRecords(records: DossierRecordsV2, licences: readonly string[]): Pick<DossierV2, "trial_searches" | "overlap_records" | "dossier_run" | "transfers"> {
  const d = records.dossierRun
  return {
    trial_searches: [...records.trialSearches]
      .sort((a, b) => byTime(a, b) || order(a.searchId, b.searchId))
      .map((t) => ({ search_id: t.searchId, candidate_id: t.candidateId, created_at: t.createdAt, search_sha256: t.searchSha256, search: t.search })),
    overlap_records: [...records.overlaps]
      .sort((a, b) => byTime(a, b) || order(a.id, b.id))
      .map((o) => ({ overlap_record_id: o.id, created_at: o.createdAt, record_sha256: sha256(canonicalJson(o.record)), record: o.record })),
    dossier_run: d === null ? null : { dossier_run_id: d.id, created_at: d.createdAt, dossier_run_sha256: d.sha256, dossier_run: d.record },
    transfers: [...records.transfers]
      .sort((a, b) => byTime(a, b) || order(a.transferId, b.transferId))
      .map((t) => ({ transfer_id: t.transferId, candidate_id: t.candidateId, created_at: t.createdAt, transfer_sha256: t.transferSha256, ...shownTransfer(t, records, licences) })),
  }
}

/**
 * Pure: revision 2's canonical bytes, in ordering v2 whatever order the records are given in (candidates, claims and
 * entries as v1; searches, traces, overlap records and transfers by created_at then id; reviews by candidate then seq;
 * edges by their review, then ordinal); no filtering.
 */
export function buildDossierV2(records: DossierRecordsV2, options: ExportOptionsV2 & { revision: number }): string {
  const licences = options.rights.licences
  const omitted: DossierV2["omitted"] = []
  const reviews = [...records.reviews].sort((a, b) => order(a.candidateId, b.candidateId) || a.seq - b.seq || order(a.reviewId, b.reviewId))
  const reviewAt = new Map(reviews.map((v, n) => [v.reviewId, n]))
  const edges = [...records.edges].sort((a, b) => (reviewAt.get(a.reviewId) ?? -1) - (reviewAt.get(b.reviewId) ?? -1) || a.ordinal - b.ordinal)
  const edgesOf = new Map(reviews.map((v) => [v.reviewId, edges.filter((e) => e.reviewId === v.reviewId)]))
  for (const e of edges) assert(reviewAt.has(e.reviewId), `dossier export rebuild: edge ${e.edgeId}: its review is not in the export`)
  // A candidate's newest review (reviews are in seq order): its studies, re-derived from its edges (I3).
  const newest = new Map(reviews.map((v) => [v.candidateId, v.reviewId]))
  const candidates = buildCandidates(records, licences, omitted).map((c) => {
    const review = newest.get(c.candidate_id)
    const observed = review === undefined ? null : independentSupport((edgesOf.get(review) ?? []).map((e) => e.edge))
    return { ...c, support: { independent_observations: observed } }
  })
  const claims = candidates.flatMap((c) => c.claims)
  const edgeIds = new Map([...edgesOf].map(([id, own]) => [id, new Set(own.map((e) => e.edgeId))]))
  const entries = buildEntries(records, new Set(claims.map((c) => c.claim_id)), edgeIds)
  const traces = [...records.traces].sort((a, b) => byTime(a, b) || order(a.traceId, b.traceId)).map((t) => ({
    trace_id: t.traceId,
    candidate_id: t.candidateId,
    created_at: t.createdAt,
    trace_sha256: t.traceSha256,
    trace: t.trace,
    passages: tracePassages(t, licences),
  }))
  const passages = traces.flatMap((t) => t.passages)
  const dossier: DossierV2 = {
    schema: "heisenberg.dossier",
    schema_revision: DOSSIER_SCHEMA_REVISION_V2,
    run: { run_id: records.run.runId, disease: records.run.disease },
    revision: options.revision,
    as_of_seq: records.asOfSeq,
    records_as_of: records.recordsAsOf,
    options: bodyOptions(options),
    manifests: [...records.manifests]
      .sort((a, b) => order(a.manifestId, b.manifestId))
      .map((m) => ({ manifest_id: m.manifestId, manifest_sha256: sha256(canonicalJson(m.manifest)), manifest: m.manifest })),
    candidates,
    entries,
    literature_traces: traces,
    ...runRecords(records, licences),
    dossier_reviews: reviews.map((v) => ({ review_id: v.reviewId, candidate_id: v.candidateId, seq: v.seq, created_at: v.createdAt, review_sha256: v.reviewSha256, review: v.review })),
    edges: edges.map((e) => ({ edge_id: e.edgeId, review_id: e.reviewId, ordinal: e.ordinal, edge_sha256: e.edgeSha256, edge: e.edge })),
    omitted,
    not_exported: NOT_EXPORTED_V2,
    counts: {
      candidates: candidates.length,
      claims: claims.length,
      evidence: claims.reduce((n, c) => n + c.evidence.length, 0),
      entries: entries.length,
      omitted: omitted.length,
      trial_searches: records.trialSearches.length,
      literature_traces: traces.length,
      passages: passages.length,
      passages_omitted: passages.filter((p) => p.omitted !== null).length,
      overlap_records: records.overlaps.length,
      dossier_reviews: reviews.length,
      edges: edges.length,
      transfers: records.transfers.length,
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

const OptionsV2Schema = z.strictObject({
  schemaRevision: z.literal(DOSSIER_SCHEMA_REVISION_V2),
  asOfSeq: count,
  ordering: z.literal("v2"),
  rights: z.strictObject({ licences: z.array(z.string()) }),
  bytesMax: z.number().int().min(1).max(DOSSIER_EXPORT_V2_BYTES_MAX),
  entriesMax: z.number().int().min(0).max(DOSSIER_ENTRIES_PER_RUN_MAX),
})

/** Every option required, no defaults. Throws DossierError: unsupported_version, invalid. */
function parseOptions(options: unknown): ExportOptions | ExportOptionsV2 {
  const revision = isObject(options) && "schemaRevision" in options ? options.schemaRevision : DOSSIER_SCHEMA_REVISION
  if (revision !== DOSSIER_SCHEMA_REVISION && revision !== DOSSIER_SCHEMA_REVISION_V2) throw new DossierError("unsupported_version", "options.schemaRevision")
  const parsed = revision === DOSSIER_SCHEMA_REVISION_V2 ? OptionsV2Schema.safeParse(options) : OptionsSchema.safeParse(options)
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

/** The stored body's hash and schema, then the pair check: rebuilt by its revision's builder from the records at its pins, it equals the stored bytes. */
function checkStored(stored: StoredExport, all: AllRecords): DossierV1 | DossierV2 {
  const at = `revision ${stored.revision}`
  const revision = stored.schema_revision
  if (revision !== DOSSIER_SCHEMA_REVISION && revision !== DOSSIER_SCHEMA_REVISION_V2) throw new DossierError("unsupported_version", `${at}: schema_revision`)
  const bytes = Buffer.byteLength(stored.body, "utf8")
  assert(sha256(stored.body) === stored.body_sha256 && bytes === Number(stored.body_bytes), `dossier export hash: ${at}: body hash or byte count differs`)
  const parsedJson: unknown = JSON.parse(stored.body)
  if (isObject(parsedJson) && "schema_revision" in parsedJson && parsedJson.schema_revision !== revision) {
    throw new DossierError("unsupported_version", `${at}: body schema_revision`)
  }
  const pin = { asOfSeq: stored.as_of_seq, recordsAsOf: stored.records_as_of }
  let dossier: DossierV1 | DossierV2
  let rebuilt: string
  if (revision === DOSSIER_SCHEMA_REVISION) {
    const parsed = DossierV1Schema.safeParse(parsedJson)
    assert(parsed.success, `dossier export schema: ${at}: body does not parse`)
    dossier = parsed.data
    // Parsed under the body's own schema_revision (storedOptions).
    const options = storedOptions(stored, dossier, at) as ExportOptions
    rebuilt = buildDossier(pinRecords(all, pin), { ...options, revision: stored.revision })
  } else {
    const parsed = DossierV2Schema.safeParse(parsedJson)
    assert(parsed.success, `dossier export schema: ${at}: body does not parse`)
    dossier = parsed.data
    const options = storedOptions(stored, dossier, at) as ExportOptionsV2
    rebuilt = buildDossierV2(pinRecordsV2(all, pin), { ...options, revision: stored.revision })
  }
  assert(rebuilt === stored.body, `dossier export rebuild: ${at}: the records at its pins give other bytes`)
  return dossier
}

/** A stored body's options, checked against its options_sha256 and parsed as an export's would be. */
function storedOptions(stored: StoredExport, dossier: DossierV1 | DossierV2, at: string): ExportOptions | ExportOptionsV2 {
  assert(sha256(canonicalJson(dossier.options)) === stored.options_sha256, `dossier export rebuild: ${at}: options differ from options_sha256`)
  const { ordering, rights, bytes_max, entries_max } = dossier.options
  return parseOptions({ schemaRevision: dossier.schema_revision, asOfSeq: stored.as_of_seq, ordering, rights, bytesMax: bytes_max, entriesMax: entries_max })
}

const exportResult = (stored: StoredExport) => ({
  exportId: stored.id,
  revision: stored.revision,
  asOfSeq: stored.as_of_seq,
  recordsAsOf: stored.records_as_of,
  bodySha256: stored.body_sha256,
  bodyBytes: Number(stored.body_bytes),
})

/** SQL: a created_at column within records_as_of (every row when it is null). */
const withinSql = (recordsAsOf: string | null, column: string) =>
  sql`(${recordsAsOf}::timestamptz IS NULL OR ${sql.raw(column)} <= ${recordsAsOf}::timestamptz)`

/**
 * SQL, true when the run's candidate, manifest and claim rows with created_at ≤ records_as_of (all of them when it
 * is null) are as many as the records carry: a row committed after the load with an earlier created_at fails it.
 */
function recordsMatch(records: Pick<DossierRecords, "recordsAsOf" | "candidates" | "manifests" | "claims">) {
  const within = (column: string) => withinSql(records.recordsAsOf, column)
  return sql`(SELECT count(*) FROM candidate_hypotheses h WHERE h.run_id = r.id AND ${within("h.created_at")}) = ${records.candidates.length}
    AND (SELECT count(*) FROM run_manifests m WHERE m.run_id = r.id AND ${within("m.created_at")}) = ${records.manifests.length}
    AND (SELECT count(*) FROM claim_records c WHERE c.run_id = r.id AND ${within("c.created_at")}) = ${records.claims.length}`
}

/** recordsMatch over every kind revision 2 carries; edges are inserted with their review, so the review count covers them. */
function recordsMatchV2(records: DossierRecordsV2) {
  const counted = (table: string, n: number) => sql`AND (SELECT count(*) FROM ${sql.raw(table)} x WHERE x.run_id = r.id AND ${withinSql(records.recordsAsOf, "x.created_at")}) = ${n}`
  return sql`${recordsMatch(records)}
    ${counted("trial_searches", records.trialSearches.length)} ${counted("literature_traces", records.traces.length)}
    ${counted("overlap_records", records.overlaps.length)} ${counted("dossier_runs", records.dossierRun === null ? 0 : 1)}
    ${counted("dossier_reviews", records.reviews.length)} ${counted("analogue_transfers", records.transfers.length)}`
}

/**
 * Whole records carried under a source licence cannot be partly omitted, so the rights policy must hold their licence
 * (trial searches: ClinicalTrials.gov's terms; traces: NCBI's and PMC's). Throws DossierError restricted.
 */
function checkCarriedLicences(records: DossierRecordsV2, licences: readonly string[]): void {
  const needed = [
    ...records.trialSearches.map((t) => ({ licence: t.search.terms.licence, kind: "trial searches" })),
    ...records.traces.flatMap((t) => t.trace.terms.filter((term) => term.source !== "exa").map((term) => ({ licence: term.licence, kind: "literature traces" }))),
  ]
  const lacking = needed.find((n) => !licences.includes(n.licence))
  if (lacking !== undefined) throw new DossierError("restricted", `rights.licences: lacks ${lacking.licence}, the licence of the run's carried ${lacking.kind}`)
}

/** The body at the registry head for the options' revision, its caps checked (over_cap, restricted: nothing written). */
function bodyAtHead(all: AllRecords, options: ExportOptions | ExportOptionsV2, revision: number) {
  const pin = { asOfSeq: options.asOfSeq, recordsAsOf: "head" } as const
  if (options.schemaRevision === DOSSIER_SCHEMA_REVISION) {
    const records = pinRecords(all, pin)
    if (records.entries.length > options.entriesMax) throw new DossierError("over_cap", `entries: ${records.entries.length} > ${options.entriesMax}`)
    return { body: buildDossier(records, { ...options, revision }), recordsAsOf: records.recordsAsOf, match: sql`${recordsMatch(records)} AND ${uncarriedHeld} IS NULL` }
  }
  const records = pinRecordsV2(all, pin)
  if (records.entries.length > options.entriesMax) throw new DossierError("over_cap", `entries: ${records.entries.length} > ${options.entriesMax}`)
  if (records.trialSearches.length > EXPORT_V2_TRIAL_SEARCHES_MAX) throw new DossierError("over_cap", `trial_searches: ${records.trialSearches.length} > ${EXPORT_V2_TRIAL_SEARCHES_MAX}`)
  if (records.traces.length > EXPORT_V2_TRACES_MAX) throw new DossierError("over_cap", `literature_traces: ${records.traces.length} > ${EXPORT_V2_TRACES_MAX}`)
  checkCarriedLicences(records, options.rights.licences)
  return { body: buildDossierV2(records, { ...options, revision }), recordsAsOf: records.recordsAsOf, match: recordsMatchV2(records) }
}

/** Build at the registry head and insert, unless a revision with the same pins and options exists; conflict when records moved. */
async function storeAtHead(db: Db, ownerId: string, run: string, all: AllRecords, options: ExportOptions | ExportOptionsV2, optionsSha: string) {
  const { body, recordsAsOf, match } = bodyAtHead(all, options, all.revisionHead + 1)
  const bytes = Buffer.byteLength(body, "utf8")
  if (bytes > options.bytesMax) throw new DossierError("over_cap", `body: ${bytes} bytes > ${options.bytesMax}`)
  // Revision 1 refuses a run holding a kind it does not carry; revision 2 carries them all.
  const uncarried = options.schemaRevision === DOSSIER_SCHEMA_REVISION ? uncarriedHeld : sql`NULL::text`
  let result
  try {
    // ON CONFLICT DO NOTHING: an UPDATE is refused by the immutability trigger; the same pins return the existing row below.
    result = await db.execute(sql`
      WITH r AS (SELECT id FROM runs WHERE id = ${run} AND owner_id = ${ownerId}),
      ok AS (SELECT r.id FROM r WHERE ${match}),
      ins AS (
        INSERT INTO dossier_exports (run_id, revision, schema_revision, as_of_seq, options_sha256, records_as_of, body, body_sha256, body_bytes)
        SELECT id, ${all.revisionHead + 1}::int, ${options.schemaRevision}::int, ${options.asOfSeq}::int, ${optionsSha},
          ${recordsAsOf}::timestamptz, ${body}, ${sha256(body)}, ${bytes}::int
        FROM ok
        ON CONFLICT DO NOTHING
      )
      SELECT EXISTS (SELECT 1 FROM ok) AS records_match, ${uncarried} AS uncarried FROM r`)
  } catch (error) {
    if (hasConstraint(error, REVISION_CONSTRAINT)) throw new DossierError("conflict", `a concurrent export took revision ${all.revisionHead + 1}`)
    throw error
  }
  const rows = (result as unknown as { rows: { records_match: boolean; uncarried: string | null }[] }).rows
  if (rows.length === 0) return null // the run is not the caller's (deleted meanwhile)
  if (rows[0].uncarried !== null) throw uncarriedRefused(rows[0].uncarried) // saved after loadAll's check
  if (!rows[0].records_match) throw new DossierError("conflict", "records were saved meanwhile at or before records_as_of; retry")
  return selectExport(
    db,
    ownerId,
    run,
    sql`e.schema_revision = ${options.schemaRevision}::int AND e.as_of_seq = ${options.asOfSeq}::int AND e.options_sha256 = ${optionsSha}
      AND e.records_as_of IS NOT DISTINCT FROM ${recordsAsOf}::timestamptz`
  )
}

/** I5: revision 2 refuses a run whose disease the Gate B guard refuses (GateBGuardError held_out_disease, nothing written). */
function guardRun(all: AllRecords): void {
  for (const m of all.manifests) {
    // Checked by openManifest against ManifestV1Schema, whose output is RunManifestV1.
    const manifest = m.manifest as unknown as RunManifestV1
    if (manifest.envelope.disease !== null) requireRunPurpose(diseaseOfManifest(manifest), "product")
  }
}

/**
 * Store one revision of the run's export, or return the existing one with the same pins and options (same id, same
 * bytes). asOfSeq at the registry head builds from the current records; below it, it must name an existing
 * revision's as_of_seq for these options (the latest such revision is returned). The stored row is read back and
 * rebuilt. Throws DossierError: unsupported_version (a schemaRevision other than 1 or 2; revision 1 also for a run
 * holding a trial search, a literature trace, dossier run records, a transfer or a decision v2), invalid, over_cap
 * and restricted (revision 2: rights.licences lacking a carried record's licence) (nothing written), conflict (a
 * concurrent export took the revision number; retry); GateBGuardError held_out_disease (revision 2, I5). Null when the
 * run is not the caller's or runId is not a uuid.
 */
export async function exportDossier(db: Db, ownerId: string, runId: string, options: ExportOptions | ExportOptionsV2) {
  const parsed = parseOptions(options)
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const all = await loadAll(db, ownerId, run, parsed.schemaRevision)
  if (all === null) return null
  if (parsed.schemaRevision === DOSSIER_SCHEMA_REVISION) {
    entriesV1(all.entries)
    if (all.uncarried !== null) throw uncarriedRefused(all.uncarried)
  } else {
    guardRun(all)
  }
  const head = all.entries.length === 0 ? 0 : all.entries[all.entries.length - 1].seq
  if (parsed.asOfSeq > head) throw new DossierError("invalid", `options.asOfSeq: past the registry head ${head}`)
  const optionsSha = sha256(canonicalJson(bodyOptions(parsed)))
  let stored: StoredExport | null
  if (parsed.asOfSeq < head) {
    stored = await selectExport(db, ownerId, run, sql`e.schema_revision = ${parsed.schemaRevision}::int AND e.as_of_seq = ${parsed.asOfSeq}::int AND e.options_sha256 = ${optionsSha}`)
    if (stored === null) throw new DossierError("invalid", "options.asOfSeq: below the registry head and no revision of these options has it")
  } else {
    stored = await storeAtHead(db, ownerId, run, all, parsed, optionsSha)
    if (stored === null) return null // the run is not the caller's (deleted meanwhile)
  }
  checkStored(stored, all)
  return exportResult(stored)
}

/**
 * One stored revision, its hash, schema and rebuild (by its revision's builder) re-checked, without calling any
 * service. Null when the run is not the caller's, runId is not a uuid, or the run has no such revision.
 */
export async function readDossierExport(db: Db, ownerId: string, runId: string, revision: number) {
  if (!isRunId(runId) || !Number.isSafeInteger(revision) || revision < 1) return null
  const run = runId.toLowerCase()
  const stored = await selectExport(db, ownerId, run, sql`e.revision = ${revision}::int`)
  if (stored === null) return null
  if (stored.schema_revision !== DOSSIER_SCHEMA_REVISION && stored.schema_revision !== DOSSIER_SCHEMA_REVISION_V2) throw new DossierError("unsupported_version", `revision ${stored.revision}: schema_revision`)
  const schemaRevision = stored.schema_revision === DOSSIER_SCHEMA_REVISION_V2 ? DOSSIER_SCHEMA_REVISION_V2 : DOSSIER_SCHEMA_REVISION
  const all = await loadAll(db, ownerId, run, schemaRevision)
  if (all === null) return null
  const dossier = checkStored(stored, all)
  return { ...exportResult(stored), schemaRevision, body: stored.body, dossier }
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
