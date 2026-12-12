// The dossier run's storage (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c):
// one dossier run per run, appended candidate reviews, and each review's edges, every edge pointing at one stored
// record of the same run. One SQL statement per save and per read; a refusal's reason comes from one fresh read after
// it (tigerstyle §4.7). Like lib/runs.ts, every function takes the caller's owner id.
//
// What a caller hands in is checked in TypeScript first (schemas, the relation table, the proposal re-derived), then
// in SQL in the same statement as the insert: the owner, the candidate in the run and selected, and every pointer's
// value equal to the value at its path in the record it names (I1, I2). The read re-asserts all of it.

import { sql, type SQL } from "drizzle-orm"
import { assert } from "./assert"
import { TRANSFER_BYTES_MAX, TransferV1Schema } from "./analogue-transfer"
import { CANDIDATE_RECORD_BYTES_MAX, canonicalJson, getRunCandidates, ManifestV1Schema, sha256, type RunManifestV1, type SavedCandidate } from "./candidate-records"
import type { CombinedRow } from "./candidate-types"
import type { Db } from "./db"
import {
  buildDossierRun,
  buildReview,
  checkDossierOptions,
  claimTexts,
  diseaseOfManifest,
  DOSSIER_EDGE_BYTES_MAX,
  DOSSIER_EDGE_ROWS_PER_RUN_MAX,
  DOSSIER_EDGES_PER_CANDIDATE_MAX,
  DOSSIER_REVIEW_BYTES_MAX,
  DOSSIER_RUN_BYTES_MAX,
  DossierEdgeV1Schema,
  DossierReviewV1Schema,
  DossierRunError,
  REVIEWS_PER_CANDIDATE_MAX,
  reviewProblem,
  type DossierEdgeV1,
  type DossierOptions,
  type DossierReviewV1,
  type DossierRunV1,
  type ReviewInput,
  type ReviewTransfer,
  type ReviewTrace,
} from "./dossier-run"
import { CEILINGS } from "./estimates"
import { hasConstraint } from "./evidence-records"
import { GateBGuardError, requireRunPurpose } from "./gate-b-guard"
import { LiteratureTraceV1Schema } from "./literature-records"
import { OVERLAP_RECORD_BYTES_MAX, type OverlapRecordV1, type SavedOverlapRecord } from "./overlap-records"
import { LIT_TRACE_BYTES_MAX, LIT_TRACES_PER_CANDIDATE_MAX } from "./pubmed"
import { isRunId } from "./runs"
import { NEON_HTTP_RESPONSE_BYTES_MAX, TRIAL_SEARCH_BYTES_MAX, TrialSearchV1Schema } from "./trial-records"

/** Reviews a run may hold: every dossier at its review cap. */
const REVIEWS_PER_RUN_MAX = CEILINGS.deep.dossiersMax * REVIEWS_PER_CANDIDATE_MAX
/** JSON text a row carries around its stored records (ids, columns, a resolved value): a generous bound. */
const ROW_OVERHEAD_BYTES = 1024
// getDossierRun reads the dossier run, every review and every edge (with the value its pointer resolves to) in one
// response; JSON escaping can at most double a stored record's text. It fits one neon-http response.
assert(
  2 * (DOSSIER_RUN_BYTES_MAX + REVIEWS_PER_RUN_MAX * (DOSSIER_REVIEW_BYTES_MAX + ROW_OVERHEAD_BYTES) + DOSSIER_EDGE_ROWS_PER_RUN_MAX * (3 * DOSSIER_EDGE_BYTES_MAX + ROW_OVERHEAD_BYTES)) <
    NEON_HTTP_RESPONSE_BYTES_MAX,
  "dossier-records: getDossierRun's worst case exceeds one neon-http response"
)
// refreshReview reads a candidate's row and manifest, the overlap record, its newest trial search, its newest trace per claim and its newest transfer in one.
assert(
  2 * (DOSSIER_RUN_BYTES_MAX + CANDIDATE_RECORD_BYTES_MAX + OVERLAP_RECORD_BYTES_MAX + TRIAL_SEARCH_BYTES_MAX + LIT_TRACES_PER_CANDIDATE_MAX * LIT_TRACE_BYTES_MAX + TRANSFER_BYTES_MAX) <
    NEON_HTTP_RESPONSE_BYTES_MAX,
  "dossier-records: refreshReview's read exceeds one neon-http response"
)

const REVIEW_CAP_CONSTRAINT = "dossier_reviews_candidate_cap"
const EDGE_CAP_CONSTRAINT = "dossier_edges_run_cap"
const utc = (column: string) => sql.raw(`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`)
const rowsOf = <T>(result: unknown) => (result as { rows: T[] }).rows
const bytesOf = (json: string) => Buffer.byteLength(json, "utf8")

// ---------- the dossier run ----------

interface RunFacts {
  plan: string
  manifests: { id: string; manifest: unknown; sha256: string }[] | null
}

/** The run (its plan) and its candidates manifests: one statement. */
async function readRunFacts(db: Db, ownerId: string, run: string): Promise<RunFacts | null> {
  const result = await db.execute(sql`
    SELECT coalesce(r.estimate ->> 'plan', 'docking_first') AS plan,
      (SELECT json_agg(json_build_object('id', m.id, 'manifest', m.manifest, 'sha256', m.manifest_sha256) ORDER BY m.created_at, m.id)
       FROM run_manifests m WHERE m.run_id = r.id) AS manifests
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  return rowsOf<RunFacts>(result)[0] ?? null
}

/** The run's one candidates manifest, re-hashed; refused when there is none or more than one. */
function onlyManifest(facts: RunFacts): { id: string; manifest: RunManifestV1 } {
  const manifests = facts.manifests ?? []
  if (manifests.length === 0) throw new DossierRunError("selector_input_mismatch", "candidates_not_saved: the run has no saved candidates manifest")
  if (manifests.length > 1) throw new DossierRunError("selector_input_mismatch", "the run holds more than one candidates manifest")
  const [m] = manifests
  const parsed = ManifestV1Schema.safeParse(m.manifest)
  assert(parsed.success && sha256(canonicalJson(m.manifest)) === m.sha256, `manifest ${m.id}: stored manifest does not parse or its hash differs`)
  return { id: m.id, manifest: parsed.data }
}

/**
 * Start the run's dossier run: the Gate A selection from its saved raw candidates manifest under checked options, in one
 * insert statement. Throws DossierRunError: invalid (options), step_not_in_plan (not a disease_dossier run),
 * selector_input_mismatch (no manifest, `candidates_not_saved`; more than one; not variant raw), held_out_disease (the
 * Gate B guard, nothing written), over_cap, conflict (the run already holds a different dossier run). Null when the
 * run is not the caller's or runId is not a uuid. A replay returns the same row.
 */
export async function startDossierRun(db: Db, ownerId: string, runId: string, options: unknown): Promise<{ dossierRunId: string; dossierRun: DossierRunV1 } | null> {
  const checked = checkDossierOptions(options)
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const facts = await readRunFacts(db, ownerId, run)
  if (facts === null) return null
  if (facts.plan !== "disease_dossier") throw new DossierRunError("step_not_in_plan", "the run's plan is not disease_dossier")
  const { id: manifestId, manifest } = onlyManifest(facts)
  if (manifest.request.variant !== "raw") throw new DossierRunError("selector_input_mismatch", "the candidates manifest was not requested with variant raw")
  try {
    requireRunPurpose(diseaseOfManifest(manifest), "product")
  } catch (error) {
    if (error instanceof GateBGuardError) throw new DossierRunError("held_out_disease", error.message)
    throw error
  }
  const candidates = await getRunCandidates(db, ownerId, run)
  if (candidates === null) return null
  const record = buildDossierRun(manifestId, manifest, candidates.filter((c) => c.manifestId === manifestId), checked)
  const json = canonicalJson(record)
  if (bytesOf(json) > DOSSIER_RUN_BYTES_MAX) throw new DossierRunError("over_cap", `dossier run: ${bytesOf(json)} bytes > ${DOSSIER_RUN_BYTES_MAX}`)
  const hash = sha256(json)
  // One statement: the owner check is the SELECT; ON CONFLICT DO NOTHING (rows are immutable), then the replay's row.
  const result = await db.execute(sql`
    WITH ins AS (
      INSERT INTO dossier_runs (run_id, dossier_run, dossier_run_sha256, options_sha256)
      SELECT id, ${json}::jsonb, ${hash}, ${sha256(canonicalJson(record.options))} FROM runs WHERE id = ${run} AND owner_id = ${ownerId}
      ON CONFLICT DO NOTHING RETURNING id
    )
    SELECT id FROM ins
    UNION ALL
    SELECT d.id FROM dossier_runs d JOIN runs r ON r.id = d.run_id AND r.owner_id = ${ownerId}
    WHERE d.run_id = ${run} AND d.dossier_run_sha256 = ${hash} AND NOT EXISTS (SELECT 1 FROM ins)`)
  const [row] = rowsOf<{ id: string }>(result)
  if (row !== undefined) return { dossierRunId: row.id, dossierRun: record }
  // The run was the caller's a statement ago: it holds another dossier run (one per run).
  throw new DossierRunError("conflict", "the run already holds a different dossier run")
}

// ---------- a review ----------

/**
 * The stored value an edge's pointer names, resolved in SQL against the row of `v` (ids, kind, path, pmid, passage
 * index); a passage only when it is one of its trace's confirmed cites (A10).
 */
function resolvedValue(v: string, run: SQL, candidate: SQL): SQL {
  const col = (name: string) => sql.raw(`${v}.${name}`)
  return sql`CASE ${col("pkind")}
    WHEN 'candidate_field' THEN (SELECT x.row #> ${col("path")} FROM candidate_hypotheses x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.id = ${candidate})
    WHEN 'overlap_field' THEN (SELECT x.record #> ${col("path")} FROM overlap_records x WHERE x.id = ${col("record_id")} AND x.run_id = ${run})
    WHEN 'trial_field' THEN (SELECT x.search #> ${col("path")} FROM trial_searches x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate})
    WHEN 'literature_passage' THEN (SELECT p -> 'sha256' FROM literature_traces x, jsonb_array_elements(x.trace -> 'records') rec, jsonb_array_elements(rec -> 'passages') p
      WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate} AND rec ->> 'state' = 'available'
        AND rec ->> 'pmid' = ${col("pmid")} AND (p ->> 'index')::int = ${col("passage_index")}
        AND x.trace -> 'resolution' -> 'cites' @> jsonb_build_array(jsonb_build_object('pmid', ${col("pmid")}, 'passage_index', ${col("passage_index")})))
    WHEN 'evidence' THEN (SELECT x.record #> ${col("path")} FROM evidence_records x JOIN claim_records c ON c.id = x.claim_id
      WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND c.candidate_id = ${candidate})
    WHEN 'profile_field' THEN (SELECT x.transfer #> ${col("path")} FROM analogue_transfers x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate})
  END`
}

/** Whether the record an edge names exists in the run and, for a per-candidate record, belongs to the candidate. */
function recordFound(v: string, run: SQL, candidate: SQL): SQL {
  const col = (name: string) => sql.raw(`${v}.${name}`)
  return sql`CASE ${col("pkind")}
    WHEN 'candidate_field' THEN EXISTS (SELECT 1 FROM candidate_hypotheses x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.id = ${candidate})
    WHEN 'overlap_field' THEN EXISTS (SELECT 1 FROM overlap_records x WHERE x.id = ${col("record_id")} AND x.run_id = ${run})
    WHEN 'trial_field' THEN EXISTS (SELECT 1 FROM trial_searches x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate})
    WHEN 'literature_passage' THEN EXISTS (SELECT 1 FROM literature_traces x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate})
    WHEN 'evidence' THEN EXISTS (SELECT 1 FROM evidence_records x JOIN claim_records c ON c.id = x.claim_id WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND c.candidate_id = ${candidate})
    WHEN 'profile_field' THEN EXISTS (SELECT 1 FROM analogue_transfers x WHERE x.id = ${col("record_id")} AND x.run_id = ${run} AND x.candidate_id = ${candidate})
  END`
}

/** The edges as SQL rows: columns, pointer and canonical JSON with its hash. */
function edgesSqlJson(edges: DossierEdgeV1[]): string {
  return JSON.stringify(
    edges.map((e, ordinal) => {
      const { kind: pkind, record_id, path, pmid, passage_index } = e.pointer
      const pointer = path === undefined ? { pmid, passage_index } : { path }
      const json = canonicalJson(e)
      return {
        ordinal, relation: e.relation, kind: e.kind, from_node: e.from, to_node: e.to, pkind, record_id,
        path: path?.map(String) ?? null, pmid: pmid ?? null, passage_index: passage_index ?? null,
        pointer, lineage: e.lineage, value: e.value, edge: e, edge_sha256: sha256(json),
      }
    })
  )
}

/** A review and its edges as given, refused before any SQL (DossierRunError invalid or over_cap). */
function checkReviewInput(candidate: string, reviewIn: unknown, edgesIn: unknown): { review: DossierReviewV1; edges: DossierEdgeV1[]; json: string } {
  const review = DossierReviewV1Schema.safeParse(reviewIn)
  if (!review.success) throw new DossierRunError("invalid", `review.${review.error.issues[0].path.join(".")}: ${review.error.issues[0].code}`)
  const edges = DossierEdgeV1Schema.array().safeParse(edgesIn)
  if (!edges.success) throw new DossierRunError("invalid", `edges.${edges.error.issues[0].path.join(".")}: ${edges.error.issues[0].code}`)
  if (review.data.candidate.candidate_id !== candidate) throw new DossierRunError("invalid", "review.candidate.candidate_id: not the candidate saved")
  if (edges.data.length > DOSSIER_EDGES_PER_CANDIDATE_MAX) throw new DossierRunError("over_cap", `edges: ${edges.data.length} > ${DOSSIER_EDGES_PER_CANDIDATE_MAX}`)
  const problem = reviewProblem(review.data, edges.data)
  if (problem !== null) throw new DossierRunError("invalid", problem)
  for (const [n, e] of edges.data.entries()) {
    if (e.pointer.kind === "candidate_field" && e.pointer.record_id !== candidate) throw new DossierRunError("dangling", `edges[${n}].pointer: a field of another candidate`)
    if (bytesOf(canonicalJson(e)) > DOSSIER_EDGE_BYTES_MAX) throw new DossierRunError("over_cap", `edges[${n}]: over ${DOSSIER_EDGE_BYTES_MAX} bytes`)
  }
  const json = canonicalJson(review.data)
  if (bytesOf(json) > DOSSIER_REVIEW_BYTES_MAX) throw new DossierRunError("over_cap", `review: ${bytesOf(json)} bytes > ${DOSSIER_REVIEW_BYTES_MAX}`)
  return { review: review.data, edges: edges.data, json }
}

const selectedSql = (run: SQL, candidate: SQL) =>
  sql`EXISTS (SELECT 1 FROM dossier_runs d WHERE d.run_id = ${run} AND d.dossier_run -> 'selection' -> 'selected' @> jsonb_build_array(jsonb_build_object('candidate_id', ${candidate}::text)))`
const optionsSql = (run: SQL, optionsSha256: string) => sql`EXISTS (SELECT 1 FROM dossier_runs d WHERE d.run_id = ${run} AND d.options_sha256 = ${optionsSha256})`
const edgeRows = (edgesJson: string) => sql`SELECT * FROM jsonb_to_recordset(${edgesJson}::jsonb) AS v(ordinal int, relation text, kind text, from_node text, to_node text,
  pkind text, record_id uuid, path text[], pmid text, passage_index int, pointer jsonb, lineage text[], value jsonb, edge jsonb, edge_sha256 text)`
const pointerColumn = (kind: string) => sql.raw(`CASE WHEN v.pkind = '${kind}' THEN v.record_id END`)

export interface SavedReviewIds {
  reviewId: string
  seq: number
  /** In ordinal order. */
  edgeIds: string[]
}

/**
 * Save one review of a selected candidate with all its edges, in one statement. Throws DossierRunError (nothing
 * written): invalid (schema, relation table, proposal or studies not re-derived, a pointer whose value differs from
 * its record's), dangling (a candidate not in the run or not selected, a pointer at a record of another run or
 * candidate), over_cap (a byte cap, 64 edges, 4 reviews per candidate, 2,560 edge rows per run). Null when the run is
 * not the caller's or an id is not a uuid. An identical replay returns the existing review.
 */
export async function saveDossierReview(db: Db, ownerId: string, runId: string, input: { candidateId: string; review: DossierReviewV1; edges: DossierEdgeV1[] }): Promise<SavedReviewIds | null> {
  if (!isRunId(runId) || !isRunId(input.candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = input.candidateId.toLowerCase()
  const { review, edges, json } = checkReviewInput(candidate, input.review, input.edges)
  const hash = sha256(json)
  const edgesJson = edgesSqlJson(edges)
  const runId$ = sql`${run}::uuid`
  const cand$ = sql`${candidate}::uuid`
  let result
  try {
    result = await db.execute(sql`
      WITH v AS (${edgeRows(edgesJson)}),
      c AS (
        SELECT h.id, h.run_id FROM candidate_hypotheses h JOIN runs r ON r.id = h.run_id
        WHERE h.id = ${cand$} AND h.run_id = ${runId$} AND r.owner_id = ${ownerId} AND ${selectedSql(runId$, cand$)}
          AND ${optionsSql(runId$, review.options_sha256)}
          AND NOT EXISTS (SELECT 1 FROM v WHERE ${resolvedValue("v", runId$, cand$)} IS DISTINCT FROM v.value)
      ),
      ins AS (
        INSERT INTO dossier_reviews (run_id, candidate_id, seq, review, review_sha256)
        SELECT run_id, id, 1, ${json}::jsonb, ${hash} FROM c
        ON CONFLICT DO NOTHING RETURNING id, run_id, seq
      ),
      e AS (
        INSERT INTO dossier_edges (run_id, review_id, ordinal, relation, kind, from_node, to_node, candidate_id, overlap_record_id,
          trial_search_id, literature_trace_id, evidence_id, transfer_id, pointer, lineage, edge, edge_sha256)
        SELECT ins.run_id, ins.id, v.ordinal, v.relation, v.kind, v.from_node, v.to_node, ${pointerColumn("candidate_field")}, ${pointerColumn("overlap_field")},
          ${pointerColumn("trial_field")}, ${pointerColumn("literature_passage")}, ${pointerColumn("evidence")}, ${pointerColumn("profile_field")}, v.pointer, v.lineage, v.edge, v.edge_sha256
        FROM ins CROSS JOIN v RETURNING id, ordinal
      )
      SELECT ins.id, ins.seq, coalesce((SELECT json_agg(e.id ORDER BY e.ordinal) FROM e), '[]'::json) AS edge_ids FROM ins
      UNION ALL
      SELECT d.id, d.seq, coalesce((SELECT json_agg(x.id ORDER BY x.ordinal) FROM dossier_edges x WHERE x.review_id = d.id), '[]'::json)
      FROM dossier_reviews d JOIN c ON d.candidate_id = c.id AND d.run_id = c.run_id
      WHERE d.review_sha256 = ${hash} AND NOT EXISTS (SELECT 1 FROM ins)`)
  } catch (error) {
    if (hasConstraint(error, REVIEW_CAP_CONSTRAINT)) throw new DossierRunError("over_cap", `candidate holds more than ${REVIEWS_PER_CANDIDATE_MAX} dossier reviews`)
    if (hasConstraint(error, EDGE_CAP_CONSTRAINT)) throw new DossierRunError("over_cap", `run holds more than ${DOSSIER_EDGE_ROWS_PER_RUN_MAX} dossier edges`)
    throw error
  }
  const [row] = rowsOf<{ id: string; seq: number; edge_ids: string[] }>(result)
  if (row !== undefined) return { reviewId: row.id, seq: Number(row.seq), edgeIds: row.edge_ids }
  return reviewRefusal(db, { ownerId, run: runId$, candidate: cand$, hash, edgesJson, optionsSha256: review.options_sha256 })
}

/** A refused review save's reason, from one fresh read (a concurrent replay committed meanwhile is found here too). */
async function reviewRefusal(db: Db, q: { ownerId: string; run: SQL; candidate: SQL; hash: string; edgesJson: string; optionsSha256: string }): Promise<SavedReviewIds | null> {
  const result = await db.execute(sql`
    WITH v AS (${edgeRows(q.edgesJson)})
    SELECT EXISTS (SELECT 1 FROM runs WHERE id = ${q.run} AND owner_id = ${q.ownerId}) AS owned,
      EXISTS (SELECT 1 FROM candidate_hypotheses WHERE id = ${q.candidate} AND run_id = ${q.run}) AS in_run,
      ${selectedSql(q.run, q.candidate)} AS selected, ${optionsSql(q.run, q.optionsSha256)} AS options_ok,
      (SELECT json_build_object('id', d.id, 'seq', d.seq, 'edge_ids', coalesce((SELECT json_agg(x.id ORDER BY x.ordinal) FROM dossier_edges x WHERE x.review_id = d.id), '[]'::json))
       FROM dossier_reviews d WHERE d.candidate_id = ${q.candidate} AND d.run_id = ${q.run} AND d.review_sha256 = ${q.hash}) AS existing,
      (SELECT json_agg(json_build_object('ordinal', v.ordinal, 'found', ${recordFound("v", q.run, q.candidate)},
         'same', ${resolvedValue("v", q.run, q.candidate)} IS NOT DISTINCT FROM v.value) ORDER BY v.ordinal) FROM v) AS edges`)
  type Facts = { owned: boolean; in_run: boolean; selected: boolean; options_ok: boolean; existing: { id: string; seq: number; edge_ids: string[] } | null; edges: { ordinal: number; found: boolean; same: boolean }[] | null }
  const [f] = rowsOf<Facts>(result)
  assert(f !== undefined, "a refusal read returned no row")
  if (!f.owned) return null
  if (f.existing !== null) return { reviewId: f.existing.id, seq: Number(f.existing.seq), edgeIds: f.existing.edge_ids }
  if (!f.in_run) throw new DossierRunError("dangling", "candidateId: not a candidate of this run")
  if (!f.selected) throw new DossierRunError("dangling", "candidateId: not selected by the run's dossier run")
  if (!f.options_ok) throw new DossierRunError("invalid", "review.options_sha256: not the dossier run's options")
  for (const e of f.edges ?? []) {
    if (!e.found) throw new DossierRunError("dangling", `edges[${e.ordinal}].pointer: no such record of this run and candidate`)
    if (!e.same) throw new DossierRunError("invalid", `edges[${e.ordinal}].value: not the value at its pointer in the stored record (a passage: not a confirmed cite of its trace)`)
  }
  assert(false, "saveDossierReview: refused with no reason found")
}

// ---------- refresh ----------

interface RefreshRow {
  cancelled: boolean
  stop_reason: string | null
  late: boolean
  dossier_run: { dossier_run: unknown; dossier_run_sha256: string } | null
  candidate: { id: string; run_id: string; manifest_id: string; list: SavedCandidate["list"]; row: unknown; row_sha256: string; manifest: unknown; manifest_sha256: string } | null
  overlap: { id: string; record: unknown; record_sha256: string } | null
  trial_search: { id: string; search: unknown; search_sha256: string } | null
  traces: { id: string; trace: unknown; trace_sha256: string }[] | null
  transfer: { id: string; transfer: unknown; transfer_sha256: string } | null
}

/** One statement: the run's halt, its dossier run, the candidate, the run's newest overlap record, the newest trial search and the newest trace per claim. */
async function readForReview(db: Db, ownerId: string, run: string, candidate: string): Promise<RefreshRow | null> {
  const result = await db.execute(sql`
    SELECT r.cancelled_at IS NOT NULL AS cancelled, r.stop_reason, coalesce(r.deadline_at <= now(), false) AS late,
      (SELECT row_to_json(x) FROM (SELECT d.dossier_run, d.dossier_run_sha256 FROM dossier_runs d WHERE d.run_id = r.id) x) AS dossier_run,
      (SELECT row_to_json(x) FROM (SELECT h.id, h.run_id, h.manifest_id, h.list, h.row, h.row_sha256, m.manifest, m.manifest_sha256
         FROM candidate_hypotheses h JOIN run_manifests m ON m.id = h.manifest_id WHERE h.id = ${candidate} AND h.run_id = r.id) x) AS candidate,
      (SELECT row_to_json(x) FROM (SELECT o.id, o.record, o.record_sha256 FROM overlap_records o WHERE o.run_id = r.id
         ORDER BY o.created_at DESC, o.id DESC LIMIT 1) x) AS overlap,
      (SELECT row_to_json(x) FROM (SELECT t.id, t.search, t.search_sha256 FROM trial_searches t WHERE t.run_id = r.id AND t.candidate_id = ${candidate}
         ORDER BY t.created_at DESC, t.id DESC LIMIT 1) x) AS trial_search,
      (SELECT json_agg(x) FROM (SELECT DISTINCT ON (t.trace #>> '{claim,text}') t.id, t.trace, t.trace_sha256 FROM literature_traces t
         WHERE t.run_id = r.id AND t.candidate_id = ${candidate} ORDER BY t.trace #>> '{claim,text}', t.created_at DESC, t.id DESC) x) AS traces,
      (SELECT row_to_json(x) FROM (SELECT a.id, a.transfer, a.transfer_sha256 FROM analogue_transfers a WHERE a.run_id = r.id AND a.candidate_id = ${candidate}
         ORDER BY a.created_at DESC, a.id DESC LIMIT 1) x) AS transfer
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  return rowsOf<RefreshRow>(result)[0] ?? null
}

/** Our own stored records, re-hashed and parsed (their own reads re-check them in full against their bytes). */
function openForReview(row: RefreshRow, run: string): { candidate: SavedCandidate; options: DossierOptions; trial: ReviewInput["trialSearch"]; traces: ReviewTrace[]; overlap: SavedOverlapRecord | null; transfer: ReviewTransfer | null } {
  const { dossier_run: d, candidate: c } = row
  assert(d !== null && sha256(canonicalJson(d.dossier_run)) === d.dossier_run_sha256, `run ${run}: dossier run missing or its hash differs`)
  assert(c !== null, "refreshReview: candidate missing")
  const manifest = ManifestV1Schema.safeParse(c.manifest)
  assert(manifest.success && sha256(canonicalJson(c.manifest)) === c.manifest_sha256, `candidate ${c.id}: manifest does not parse or its hash differs`)
  assert(sha256(canonicalJson(c.row)) === c.row_sha256, `candidate ${c.id}: row hash differs`)
  // The row's shape is checked by its hash against the parsed row written by saveRecordedCandidate.
  const candidate: SavedCandidate = { candidateId: c.id, manifestId: c.manifest_id, runId: run, list: c.list, row: c.row as CombinedRow, manifest: manifest.data }
  const o = row.overlap
  assert(o === null || sha256(canonicalJson(o.record)) === o.record_sha256, "refreshReview: overlap record hash differs")
  const t = row.trial_search
  const search = t === null ? null : TrialSearchV1Schema.safeParse(t.search)
  assert(t === null || (search?.success === true && sha256(canonicalJson(t.search)) === t.search_sha256), "refreshReview: trial search does not parse or its hash differs")
  const traces = (row.traces ?? []).map((x) => {
    const parsed = LiteratureTraceV1Schema.safeParse(x.trace)
    assert(parsed.success && sha256(canonicalJson(x.trace)) === x.trace_sha256, `literature trace ${x.id}: does not parse or its hash differs`)
    return { traceId: x.id, trace: parsed.data }
  })
  const a = row.transfer
  const transfer = a === null ? null : TransferV1Schema.safeParse(a.transfer)
  assert(a === null || (transfer?.success === true && sha256(canonicalJson(a.transfer)) === a.transfer_sha256), "refreshReview: analogue transfer does not parse or its hash differs")
  const dossierRun = d.dossier_run as DossierRunV1
  return {
    candidate,
    options: checkDossierOptions(dossierRun.options),
    trial: t === null || search?.success !== true ? null : { searchId: t.id, search: search.data },
    traces,
    overlap: o === null ? null : { id: o.id, runId: run, record: o.record as OverlapRecordV1 },
    transfer: a === null || transfer?.success !== true ? null : { transferId: a.id, transfer: transfer.data },
  }
}

/**
 * Build and save a selected candidate's review from its newest trial search and newest support and contrary traces
 * (created order), its row and the run's newest overlap record: one read, one write. A new review (seq + 1) when
 * anything changed; an identical replay returns the existing one. A missing source is `not_requested: <notRequested>`
 * (for all sources, or per source), by default the run's halt (`stopped: <word>`) or `not_run`. Null when the run is not
 * the caller's or an id is not a uuid. Throws DossierRunError as saveDossierReview; `dangling` when the run has no
 * dossier run or the candidate is not in it.
 */
export async function refreshReview(db: Db, ownerId: string, runId: string, candidateId: string, notRequested?: ReviewInput["notRequested"]): Promise<SavedReviewIds | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const run = runId.toLowerCase()
  const row = await readForReview(db, ownerId, run, candidateId.toLowerCase())
  if (row === null) return null
  if (row.dossier_run === null) throw new DossierRunError("dangling", "the run has no dossier run")
  if (row.candidate === null) throw new DossierRunError("dangling", "candidateId: not a candidate of this run")
  const opened = openForReview(row, run)
  const disease = opened.candidate.manifest.envelope.disease
  const name = opened.candidate.row.drug_name
  const texts = disease === null || name === null ? null : claimTexts(name, disease.name)
  const traceOf = (text: string | undefined) => opened.traces.find((t) => t.trace.claim.text === text) ?? null
  const halt = row.cancelled ? "stopped: cancelled" : row.stop_reason !== null ? `stopped: ${row.stop_reason}` : row.late ? "stopped: deadline" : "not_run"
  const { review, edges } = buildReview({
    candidate: opened.candidate,
    manifest: opened.candidate.manifest,
    overlap: opened.overlap,
    trialSearch: opened.trial,
    traces: { support: traceOf(texts?.support), contrary: traceOf(texts?.contrary) },
    options: opened.options,
    notRequested: typeof notRequested === "object" ? { trials: notRequested.trials ?? halt, support: notRequested.support ?? halt, contrary: notRequested.contrary ?? halt } : (notRequested ?? halt),
    transfer: opened.transfer,
  })
  return saveDossierReview(db, ownerId, run, { candidateId: opened.candidate.candidateId, review, edges })
}

// ---------- what a run already saved (a retried step reuses it) ----------

export interface SavedRetrieval {
  /** The candidate's oldest trial search. */
  searchId: string | null
  /** Per claim: the oldest trace with no judge (the raw capture), and the oldest judged copy by this judge model. */
  raw: { support: string | null; contrary: string | null }
  judged: { support: string | null; contrary: string | null }
}

/**
 * What this run already saved for a candidate's searches, in one statement, so a retried step reuses it instead of
 * fetching (and paying) again. Null when the run is not the caller's or an id is not a uuid.
 */
export async function getSavedRetrieval(
  db: Db,
  ownerId: string,
  runId: string,
  candidateId: string,
  claims: { support: string; contrary: string },
  judgeModel: string | null
): Promise<SavedRetrieval | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = candidateId.toLowerCase()
  const oldest = (text: string, judged: boolean) => sql`(SELECT t.id FROM literature_traces t WHERE t.run_id = r.id AND t.candidate_id = ${candidate}
    AND t.trace #>> '{claim,text}' = ${text} AND ${judged ? sql`t.trace #>> '{judge,state}' <> 'not_configured' AND t.trace #>> '{judge,model}' = ${judgeModel}` : sql`t.trace #>> '{judge,state}' = 'not_configured'`}
    ORDER BY t.created_at, t.id LIMIT 1)`
  const result = await db.execute(sql`
    SELECT (SELECT t.id FROM trial_searches t WHERE t.run_id = r.id AND t.candidate_id = ${candidate} ORDER BY t.created_at, t.id LIMIT 1) AS search_id,
      ${oldest(claims.support, false)} AS raw_support, ${oldest(claims.contrary, false)} AS raw_contrary,
      ${oldest(claims.support, true)} AS judged_support, ${oldest(claims.contrary, true)} AS judged_contrary
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  type Row = { search_id: string | null; raw_support: string | null; raw_contrary: string | null; judged_support: string | null; judged_contrary: string | null }
  const [row] = rowsOf<Row>(result)
  if (row === undefined) return null
  return { searchId: row.search_id, raw: { support: row.raw_support, contrary: row.raw_contrary }, judged: { support: row.judged_support, contrary: row.judged_contrary } }
}

// ---------- read ----------

export interface SavedDossierRun {
  dossierRun: { id: string; createdAt: string; record: DossierRunV1; sha256: string } | null
  /** Candidate id, then seq. */
  reviews: { reviewId: string; candidateId: string; seq: number; createdAt: string; review: DossierReviewV1; reviewSha256: string }[]
  /** Review id, then ordinal. */
  edges: { edgeId: string; reviewId: string; ordinal: number; edge: DossierEdgeV1; edgeSha256: string }[]
}

interface StoredRunRow {
  dossier_run: { id: string; run_id: string; dossier_run: unknown; dossier_run_sha256: string; options_sha256: string; created_at: string } | null
  reviews: { id: string; run_id: string; candidate_id: string; seq: number; review: unknown; review_sha256: string; created_at: string }[] | null
  edges: StoredEdge[] | null
}

interface StoredEdge {
  id: string
  run_id: string
  review_id: string
  ordinal: number
  relation: string
  kind: string
  from_node: string
  to_node: string
  pointer_kind: string | null
  record_id: string | null
  pointer: unknown
  lineage: string[]
  edge: unknown
  edge_sha256: string
  stored_value: unknown
  record_candidate_id: string | null
  /** A passage edge only: whether its (pmid, passage_index) is a confirmed cite of its trace, and the trace's claim text. */
  cited: boolean | null
  claim_text: string | null
}

/** The pointer column set, its record's kind, the value at the pointer and the candidate the record belongs to (null: run-level). */
const STORED_POINTER = sql.raw(`
  CASE WHEN e.candidate_id IS NOT NULL THEN 'candidate_field' WHEN e.overlap_record_id IS NOT NULL THEN 'overlap_field'
    WHEN e.trial_search_id IS NOT NULL THEN 'trial_field' WHEN e.literature_trace_id IS NOT NULL THEN 'literature_passage'
    WHEN e.evidence_id IS NOT NULL THEN 'evidence' WHEN e.transfer_id IS NOT NULL THEN 'profile_field' END AS pointer_kind,
  coalesce(e.candidate_id, e.overlap_record_id, e.trial_search_id, e.literature_trace_id, e.evidence_id, e.transfer_id) AS record_id,
  CASE
    WHEN e.candidate_id IS NOT NULL THEN (SELECT x.row #> ARRAY(SELECT jsonb_array_elements_text(e.pointer -> 'path')) FROM candidate_hypotheses x WHERE x.id = e.candidate_id)
    WHEN e.overlap_record_id IS NOT NULL THEN (SELECT x.record #> ARRAY(SELECT jsonb_array_elements_text(e.pointer -> 'path')) FROM overlap_records x WHERE x.id = e.overlap_record_id)
    WHEN e.trial_search_id IS NOT NULL THEN (SELECT x.search #> ARRAY(SELECT jsonb_array_elements_text(e.pointer -> 'path')) FROM trial_searches x WHERE x.id = e.trial_search_id)
    WHEN e.literature_trace_id IS NOT NULL THEN (SELECT p -> 'sha256' FROM literature_traces x, jsonb_array_elements(x.trace -> 'records') rec, jsonb_array_elements(rec -> 'passages') p
      WHERE x.id = e.literature_trace_id AND rec ->> 'state' = 'available' AND rec ->> 'pmid' = e.pointer ->> 'pmid' AND p ->> 'index' = e.pointer ->> 'passage_index')
    WHEN e.evidence_id IS NOT NULL THEN (SELECT x.record #> ARRAY(SELECT jsonb_array_elements_text(e.pointer -> 'path')) FROM evidence_records x WHERE x.id = e.evidence_id)
    WHEN e.transfer_id IS NOT NULL THEN (SELECT x.transfer #> ARRAY(SELECT jsonb_array_elements_text(e.pointer -> 'path')) FROM analogue_transfers x WHERE x.id = e.transfer_id)
  END AS stored_value,
  CASE
    WHEN e.candidate_id IS NOT NULL THEN e.candidate_id
    WHEN e.trial_search_id IS NOT NULL THEN (SELECT x.candidate_id FROM trial_searches x WHERE x.id = e.trial_search_id)
    WHEN e.literature_trace_id IS NOT NULL THEN (SELECT x.candidate_id FROM literature_traces x WHERE x.id = e.literature_trace_id)
    WHEN e.evidence_id IS NOT NULL THEN (SELECT c.candidate_id FROM evidence_records x JOIN claim_records c ON c.id = x.claim_id WHERE x.id = e.evidence_id)
    WHEN e.transfer_id IS NOT NULL THEN (SELECT x.candidate_id FROM analogue_transfers x WHERE x.id = e.transfer_id)
  END AS record_candidate_id,
  (SELECT x.trace -> 'resolution' -> 'cites' @> jsonb_build_array(jsonb_build_object('pmid', e.pointer -> 'pmid', 'passage_index', e.pointer -> 'passage_index'))
   FROM literature_traces x WHERE x.id = e.literature_trace_id) AS cited,
  (SELECT x.trace #>> '{claim,text}' FROM literature_traces x WHERE x.id = e.literature_trace_id) AS claim_text`)

/** One statement: the run row (so "none" differs from "not yours"), its dossier run, every review and every edge with the value its pointer resolves to. */
async function readDossierRows(db: Db, ownerId: string, run: string): Promise<StoredRunRow | null> {
  const result = await db.execute(sql`
    SELECT
      (SELECT row_to_json(x) FROM (SELECT d.id, d.run_id, d.dossier_run, d.dossier_run_sha256, d.options_sha256, ${utc("d.created_at")} AS created_at
         FROM dossier_runs d WHERE d.run_id = r.id) x) AS dossier_run,
      (SELECT json_agg(x ORDER BY x.candidate_id, x.seq) FROM (SELECT v.id, v.run_id, v.candidate_id, v.seq, v.review, v.review_sha256,
         ${utc("v.created_at")} AS created_at FROM dossier_reviews v WHERE v.run_id = r.id) x) AS reviews,
      (SELECT json_agg(x ORDER BY x.review_id, x.ordinal) FROM (SELECT e.id, e.run_id, e.review_id, e.ordinal, e.relation, e.kind, e.from_node,
         e.to_node, e.pointer, e.lineage, e.edge, e.edge_sha256, ${STORED_POINTER} FROM dossier_edges e WHERE e.run_id = r.id) x) AS edges
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  return rowsOf<StoredRunRow>(result)[0] ?? null
}

/** A stored edge: hash, schema, its columns agreeing with its JSON, and its value equal to the stored record's (I1). */
function openEdge(e: StoredEdge, run: string, reviewCandidate: string | undefined, claims: { support: string; contrary: string } | undefined): SavedDossierRun["edges"][number] {
  const where = `dossier edge ${e.id}`
  assert(e.run_id === run && reviewCandidate !== undefined, `${where}: not of this run or of a review of it`)
  assert(sha256(canonicalJson(e.edge)) === e.edge_sha256, `${where}: edge hash differs`)
  const parsed = DossierEdgeV1Schema.safeParse(e.edge)
  assert(parsed.success, `${where}: stored edge does not parse`)
  const edge = parsed.data
  const p = edge.pointer
  const pointer = p.path === undefined ? { pmid: p.pmid, passage_index: p.passage_index } : { path: p.path }
  const columns = e.relation === edge.relation && e.kind === edge.kind && e.from_node === edge.from && e.to_node === edge.to && canonicalJson(e.lineage) === canonicalJson(edge.lineage)
  assert(columns && canonicalJson(e.pointer) === canonicalJson(pointer), `${where}: columns differ from the edge`)
  assert(e.pointer_kind === p.kind && e.record_id === p.record_id, `${where}: pointer column is not the edge's record`)
  assert(e.stored_value !== null && canonicalJson(e.stored_value) === canonicalJson(edge.value), `${where}: value differs from the stored record's`)
  assert(e.record_candidate_id === null || e.record_candidate_id === reviewCandidate, `${where}: points at another candidate's record`)
  if (p.kind === "literature_passage") {
    // A10: a passage edge cites a confirmed cite of its trace, and ends at the claim its trace is about.
    assert(e.cited === true, `${where}: passage is not a confirmed cite of its trace`)
    assert(claims !== undefined && e.claim_text === (edge.to === "claim:support" ? claims.support : claims.contrary), `${where}: its trace's claim is not the edge's claim`)
  }
  return { edgeId: e.id, reviewId: e.review_id, ordinal: Number(e.ordinal), edge, edgeSha256: e.edge_sha256 }
}

/** A stored review: hash, schema, its run's options and selection, and the rules re-derived over its edges (I3). */
function openReview(v: NonNullable<StoredRunRow["reviews"]>[number], run: string, dossierRun: DossierRunV1, edges: DossierEdgeV1[]): SavedDossierRun["reviews"][number] {
  const where = `dossier review ${v.id}`
  assert(v.run_id === run, `${where}: not of this run`)
  assert(sha256(canonicalJson(v.review)) === v.review_sha256, `${where}: review hash differs`)
  const parsed = DossierReviewV1Schema.safeParse(v.review)
  assert(parsed.success, `${where}: stored review does not parse`)
  const review = parsed.data
  assert(review.candidate.candidate_id === v.candidate_id, `${where}: candidate differs from its column`)
  assert(dossierRun.selection.selected.some((s) => s.candidate_id === v.candidate_id), `${where}: candidate is not selected`)
  assert(review.options_sha256 === sha256(canonicalJson(dossierRun.options)), `${where}: options_sha256 is not the dossier run's`)
  assert(Number(v.seq) >= 1 && Number(v.seq) <= REVIEWS_PER_CANDIDATE_MAX, `${where}: seq outside 1..${REVIEWS_PER_CANDIDATE_MAX}`)
  const problem = reviewProblem(review, edges)
  assert(problem === null, `${where}: ${problem}`)
  return { reviewId: v.id, candidateId: v.candidate_id, seq: Number(v.seq), createdAt: v.created_at, review, reviewSha256: v.review_sha256 }
}

/**
 * The run's dossier run, every review (candidate, then seq) and every edge (review, then ordinal), each re-checked:
 * hashes, schemas, edge columns, every pointer's value against its stored record, the studies and the proposal
 * re-derived, the caps. Without calling any service. Null when the run is not the caller's or runId is not a uuid;
 * `dossierRun` null for a run that never started one.
 */
export async function getDossierRun(db: Db, ownerId: string, runId: string): Promise<SavedDossierRun | null> {
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const row = await readDossierRows(db, ownerId, run)
  if (row === null) return null
  const d = row.dossier_run
  const storedReviews = row.reviews ?? []
  const storedEdges = row.edges ?? []
  if (d === null) {
    assert(storedReviews.length === 0 && storedEdges.length === 0, `run ${run}: reviews without a dossier run`)
    return { dossierRun: null, reviews: [], edges: [] }
  }
  assert(d.run_id === run && sha256(canonicalJson(d.dossier_run)) === d.dossier_run_sha256, `run ${run}: dossier run hash differs`)
  // Our own record, re-hashed above; its options re-checked below.
  const record = d.dossier_run as DossierRunV1
  assert(record.schema_version === 1, `run ${run}: dossier run schema_version`)
  checkDossierOptions(record.options)
  assert(d.options_sha256 === sha256(canonicalJson(record.options)), `run ${run}: dossier run options_sha256 differs from its options`)
  assert(storedReviews.length <= REVIEWS_PER_RUN_MAX && storedEdges.length <= DOSSIER_EDGE_ROWS_PER_RUN_MAX, `run ${run}: dossier reviews or edges over their caps`)
  const candidateOf = new Map(storedReviews.map((v) => [v.id, v.candidate_id]))
  const claimsOf = new Map(record.selection.selected.map((x) => [x.candidate_id, claimTexts(x.drug_name, record.disease.name)]))
  const edges = storedEdges.map((e) => {
    const candidate = candidateOf.get(e.review_id)
    return openEdge(e, run, candidate, candidate === undefined ? undefined : claimsOf.get(candidate))
  })
  const reviews = storedReviews.map((v) => {
    const own = edges.filter((e) => e.reviewId === v.id)
    assert(own.every((e, n) => e.ordinal === n), `dossier review ${v.id}: edge ordinals are not 0..n-1`)
    return openReview(v, run, record, own.map((e) => e.edge))
  })
  return { dossierRun: { id: d.id, createdAt: d.created_at, record, sha256: d.dossier_run_sha256 }, reviews, edges }
}
