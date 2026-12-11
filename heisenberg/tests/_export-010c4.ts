// Shared setup for the 010c4 tests (export schema revision 2, checkRender, resolvePointer, the page), written from the
// slice contract (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, "010c": Export,
// schema revision 2; Page; failure cases 8, 9, 12) and the 010c4 brief by an independent author who never read the
// implementation; the exported names came from its implementer. Records are made by the real 007a, 008b, 010a-010c3
// writers. Not a test file.

import assert from "node:assert/strict"
import type { PGlite } from "@electric-sql/pglite"

import { saveTransfer } from "../lib/analogue-transfer"
import { saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { DOSSIER_EXPORT_V2_BYTES_MAX, exportDossier, readDossierExport, type ExportOptionsV2 } from "../lib/dossier-export"
import { getDossierRun, refreshReview, startDossierRun } from "../lib/dossier-records"
import { DECISION_POLICY_V2_SHA256, lockPrediction } from "../lib/dossier-registry"
import { REDISTRIBUTABLE_LICENCES } from "../lib/evidence-records"
import { DECISION, type Obj } from "./_dossier"
import { INTERFERON, OPTIONS, OWNER, RA_DISEASE, RA_RAW, TERI, THAL, addEvidence, recordedInput, seedOverlap, seedRun } from "./_dossier-010c"
import { P49CD, P932, UDCA, cardAt, choiceOf, comparison, donorDesign, donorEvidence, donorRun, investigateInput, rejectedInput, udcaRun } from "./_transfer-010c"

export const PEG = "EC:01244" // Pegaspargase, rank 4: its name crafted so PubMed cannot hold it (query_refused)
export const MESAL = "EC:01013" // Mesalazine, rank 9: not selected at candidates_max 4
export const PEG_NAME = "Pegaspargase; crafted"
export const OVERRIDE = "Override: crafted: the contrary study measured gut bacteria, not a clinical outcome"
export const ALL_LICENCES = [...REDISTRIBUTABLE_LICENCES]
export const NO_CC_BY = ALL_LICENCES.filter((l) => l !== "PMC:CC BY")

/** Revision 2's options as the contract states them: every one explicit, none defaulted. */
export function v2Options(over: Obj = {}): ExportOptionsV2 {
  // Invalid options are the point of some tests, so they cross as the declared type here.
  return { schemaRevision: 2, asOfSeq: 0, ordering: "v2", rights: { licences: [...ALL_LICENCES] }, bytesMax: DOSSIER_EXPORT_V2_BYTES_MAX, entriesMax: 100, ...over } as ExportOptionsV2
}

/** A run's stored created_at as the 009 export writes times (UTC, microseconds). */
export const CREATED = `to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
export const CARRIED_TABLES = [
  "run_manifests",
  "candidate_hypotheses",
  "claim_records",
  "trial_searches",
  "literature_traces",
  "overlap_records",
  "dossier_runs",
  "dossier_reviews",
  "analogue_transfers",
] as const

/** The contract's records_as_of: the greatest created_at over every carried kind (an edge takes its review's). */
export async function greatestCreated(pg: PGlite, runId: string): Promise<string | null> {
  const union = CARRIED_TABLES.map((t) => `SELECT ${CREATED} AS c FROM ${t} WHERE run_id = $1`).join(" UNION ALL ")
  return (await pg.query<{ c: string | null }>(`SELECT max(c) AS c FROM (${union}) x`, [runId])).rows[0].c
}
export async function createdOf(pg: PGlite, table: string, id: string): Promise<string> {
  return (await pg.query<{ c: string }>(`SELECT ${CREATED} AS c FROM ${table} WHERE id = $1`, [id])).rows[0].c
}
export async function rowsOf(pg: PGlite, table: string, runId: string): Promise<Obj[]> {
  return (await pg.query<Obj>(`SELECT *, ${CREATED} AS created FROM ${table} WHERE run_id = $1`, [runId])).rows
}

export interface RaWorld {
  runId: string
  ids: Record<string, string>
  overlapId: string
  searchIds: Record<string, string | null>
  traceIds: Record<string, Record<string, string | null>>
  /** Newest review per candidate: id, edge ids (ordinal order) and the stored review. */
  reviews: Record<string, { reviewId: string; edgeIds: string[]; review: Obj }>
  decisionId: string
}

/**
 * The RA-like run every page section comes from (candidates_max 4 over 5 candidates):
 * - Interferon alfa (rank 1): no trial search, its source `not_requested: failed: trials-0`; nothing confirmed.
 * - Teriflunomide (rank 3): matched trials; support 28724365 and contrary 34721377 confirmed (set_aside, rule 1);
 *   a locked v2 decision `investigate` with an override reason.
 * - Pegaspargase (rank 4, name crafted): no trial search (`stopped: halt_failed`); PubMed query_refused.
 * - Thalidomide (rank 7, a treatment-overlap row): trials at their study cap; support lists 5 of 57 records; 28724365
 *   confirmed on both sides (benefit and harm in the same study); contrary 34721377 not_in_pmc (unread).
 * - Mesalazine (rank 9): not selected, dossier_cap.
 */
export async function raWorld(db: Db): Promise<RaWorld> {
  const result = structuredClone(RA_RAW.result)
  ;(result.candidates as Obj[]).find((r) => r.drug_ec_id === PEG)!.drug_name = PEG_NAME
  const fixture = { ...RA_RAW, result }
  const { runId, ids } = await seedRun(db, [INTERFERON, TERI, PEG, THAL, MESAL], { fixture })
  const overlapId = await seedOverlap(db, runId)
  const inter = await addEvidence(db, runId, ids[INTERFERON], { ec: INTERFERON, trials: null, support: { entails: [] }, contrary: { entails: [] } })
  const teri = await addEvidence(db, runId, ids[TERI], { ec: TERI, support: { entails: ["28724365"] }, contrary: { entails: ["34721377"] } })
  const thal = await addEvidence(db, runId, ids[THAL], {
    ec: THAL,
    trials: "study_cap",
    support: { count: 57, entails: ["28724365"] },
    contrary: { entails: ["28724365"], notInPmc: ["34721377"] },
  })
  assert.ok(await startDossierRun(db, OWNER, runId, { ...OPTIONS, candidates_max: 4 }))
  const saved: Record<string, { reviewId: string; edgeIds: string[] }> = {}
  saved[INTERFERON] = (await refreshReview(db, OWNER, runId, ids[INTERFERON], { trials: "failed: trials-0" }))!
  saved[TERI] = (await refreshReview(db, OWNER, runId, ids[TERI]))!
  saved[PEG] = (await refreshReview(db, OWNER, runId, ids[PEG], { trials: "stopped: halt_failed" }))!
  saved[THAL] = (await refreshReview(db, OWNER, runId, ids[THAL]))!
  const read = (await getDossierRun(db, OWNER, runId))!
  const reviews: RaWorld["reviews"] = {}
  for (const [ec, s] of Object.entries(saved)) {
    assert.ok(s, `setup: ${ec} reviewed`)
    reviews[ec] = { ...s, review: read.reviews.find((r: Obj) => r.reviewId === s.reviewId)!.review }
  }
  assert.equal(reviews[TERI].review.proposal.verdict, "set_aside", "setup: Teriflunomide's proposal is set_aside")
  const entry = {
    ...structuredClone(DECISION.entry),
    schema_version: 2,
    verdict: "investigate",
    rationale: OVERRIDE,
    candidate: { list: "candidates", drug_ec_id: TERI },
    disease: { ...RA_DISEASE },
    cites: { claim_ids: [], evidence_ids: [], review_id: reviews[TERI].reviewId, edge_ids: [reviews[TERI].edgeIds[0]] },
    policy: { id: "heisenberg.decision.v2", sha256: DECISION_POLICY_V2_SHA256 },
  }
  const locked = await lockPrediction(db, OWNER, runId, { candidateId: ids[TERI], entry: entry as never })
  assert.ok(locked, "setup: the v2 decision locks")
  return {
    runId,
    ids,
    overlapId,
    searchIds: { [INTERFERON]: inter.searchId, [TERI]: teri.searchId, [THAL]: thal.searchId },
    traceIds: { [INTERFERON]: inter.traceIds, [TERI]: teri.traceIds, [THAL]: thal.traceIds },
    reviews,
    decisionId: locked.entryId,
  }
}

export interface DonorWorld {
  runId: string
  candidateId: string
  transferId: string
  /** The review the transfer read (its edges hold the transfer's support and counter). */
  firstReviewId: string
  /** The review appended after the transfer (its known_for and resembles edges point into the transfer). */
  secondReviewId: string
}

/** The 932d… donor run: UDCA's evidence, a review, the transfer_for_investigation, then a review with the transfer edges. */
export async function donorWorld(db: Db): Promise<DonorWorld> {
  const { runId, candidateId } = await udcaRun(db)
  const ev = await donorEvidence(db, runId, candidateId!)
  assert.ok(await startDossierRun(db, OWNER, runId, OPTIONS))
  const first = (await refreshReview(db, OWNER, runId, candidateId!))!
  const design = await donorDesign(db, runId, candidateId!, ev.traceIds)
  const t = await saveTransfer(db, OWNER, runId, { candidateId: candidateId!, comparison: comparison(P932), choice: choiceOf(1, [UDCA]), transfer: investigateInput(design) } as never)
  assert.ok(t, "setup: the transfer saves")
  const second = (await refreshReview(db, OWNER, runId, candidateId!))!
  return { runId, candidateId: candidateId!, transferId: t.transferId, firstReviewId: first.reviewId, secondReviewId: second.reviewId }
}

/** The 49cd… run: every card no_known_drug, so the transfer is rejected no_donor_drug, with no drug. */
export async function rejectedWorld(db: Db): Promise<{ runId: string; transferId: string }> {
  const c = comparison(P49CD)
  const { runId } = await donorRun(db, cardAt(c, 1).mapping.mondo[0].mondo_id)
  const t = await saveTransfer(db, OWNER, runId, { candidateId: null, comparison: c, choice: choiceOf(1, []), transfer: rejectedInput("no_donor_drug") } as never)
  assert.ok(t, "setup: the rejected transfer saves")
  return { runId, transferId: t.transferId }
}

export interface ExportedV2 {
  exportId: string
  revision: number
  bodySha256: string
  bodyBytes: number
  recordsAsOf: string | null
  body: string
  /** The parsed body. */
  dossier: Obj
}

/** A revision 2 export at the registry head, read back. */
export async function exportV2(db: Db, runId: string, over: Obj = {}): Promise<ExportedV2> {
  const out = await exportDossier(db, OWNER, runId, v2Options(over))
  assert.ok(out, "the export is the caller's")
  const read = await readDossierExport(db, OWNER, runId, out.revision)
  assert.ok(read)
  return { ...out, body: read.body, dossier: read.dossier as Obj }
}

/** A disease_dossier run whose saved manifest's disease is edited by `edit` (tests/dossier-route.test.ts's way). */
export async function runWithResult(db: Db, edit: (result: Obj) => void): Promise<string> {
  const { runId } = await seedRun(db, [])
  const result = structuredClone(RA_RAW.result)
  edit(result)
  const saved = await saveRecordedCandidate(db, OWNER, runId, { ...recordedInput(RA_RAW, result), pick: { list: "candidates", drugEcId: TERI } } as never)
  assert.ok(saved, "setup: the crafted manifest saves")
  return runId
}

export { THAL, TERI, INTERFERON }
