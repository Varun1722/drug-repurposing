// The analogue transfer (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c3): one
// 007c profile's donor card and its borrowed drug, traced through the donor run's review. A transfer records the best
// supporting and counter observation in the donor (the newest review's strongest edges, computed, never chosen), their
// study contexts copied verbatim from the confirmed passages, the donor endpoint, the most important missing link, the
// resemblance as a prediction apart from the observations, and a human decision. There is no field for another drug:
// a rejection never offers a replacement.
//
// One SQL statement per save (after one facts read, as refreshReview) and one per read. What a caller hands in is checked
// in TypeScript (schema, the recorded comparison, 007c's decide, the Gate B guard on the donor, the rules below); the
// read re-asserts all of it against the recorded comparison and the stored passages.

import { sql } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, PinSchema, sha256 } from "./candidate-records"
import type { Db } from "./db"
import { DOSSIER_EDGE_BYTES_MAX, DossierEdgeV1Schema, DossierReviewV1Schema, type DossierEdgeV1 } from "./dossier-run"
import { hasConstraint } from "./evidence-records"
import { GateBGuardError, requireRunPurpose } from "./gate-b-guard"
import { openStoredTrace, storedTraceRowJson, type SavedLiteratureTrace, type StoredTraceRow } from "./literature-records"
import { decide, parseProfileComparison, ProfileComparisonError, ProfileDecisionError, type ProfileCard, type ProfileComparison, type ProfileDecision } from "./profile-comparison"
import { LIT_TRACE_ARTIFACT_BYTES_MAX, LIT_TRACE_BYTES_MAX } from "./pubmed"
import comparison932d from "./recorded/profile-comparison.932d7275f349f5ed.family_withheld.json"
import comparison9c24 from "./recorded/profile-comparison.9c24bd783935051a.family_withheld.json"
import comparison49cd from "./recorded/profile-comparison.49cd7222fdb10536.family_withheld.json"
import { isRunId } from "./runs"
import { NEON_HTTP_RESPONSE_BYTES_MAX } from "./trial-records"

/** Transfers a run may hold (the trigger `analogue_transfers_run_cap`). */
export const TRANSFERS_PER_RUN_MAX = 2
/** Canonical UTF-8 bytes of one stored transfer: the card verbatim (about 4 KB) and the human text. */
export const TRANSFER_BYTES_MAX = 32 * 1024
export const PREDICTION_LABEL = "computed, not an observation"
export const NOT_SCORED_WHAT_WOULD_CHANGE = "007a gains an unscored_known candidate list"
const SCHEMA_VERSION = 1
const RUN_CAP_CONSTRAINT = "analogue_transfers_run_cap"
/** JSON text a row carries around its stored record (ids, columns): a generous bound. */
const ROW_OVERHEAD_BYTES = 1024
/** A literature trace row with its artifacts as base64 (4/3) and JSON escaping (2x). */
const TRACE_ROW_BYTES_MAX = 2 * (LIT_TRACE_BYTES_MAX + Math.ceil((4 * LIT_TRACE_ARTIFACT_BYTES_MAX) / 3) + ROW_OVERHEAD_BYTES)
// saveTransfer's facts read: the newest review's edges and its ≤ 2 traces (support, contrary) with their artifacts,
// and the run's transfers.
assert(
  2 * (64 * (DOSSIER_EDGE_BYTES_MAX + ROW_OVERHEAD_BYTES) + TRANSFERS_PER_RUN_MAX * TRANSFER_BYTES_MAX) + 2 * TRACE_ROW_BYTES_MAX < NEON_HTTP_RESPONSE_BYTES_MAX,
  "analogue-transfer: saveTransfer's facts read exceeds one neon-http response"
)
// getTransfers: every transfer, the ≤ 3 edges each names and the ≤ 2 traces each names.
assert(
  2 * TRANSFERS_PER_RUN_MAX * (TRANSFER_BYTES_MAX + 3 * (DOSSIER_EDGE_BYTES_MAX + ROW_OVERHEAD_BYTES)) + 2 * TRANSFERS_PER_RUN_MAX * TRACE_ROW_BYTES_MAX < NEON_HTTP_RESPONSE_BYTES_MAX,
  "analogue-transfer: getTransfers' read exceeds one neon-http response"
)

export type TransferErrorKind = "invalid" | "dangling" | "held_out_disease" | "not_borrowable" | "conflict"

/** A refused transfer. The message names the failing path or rule, never a long input value. */
export class TransferError extends Error {
  name = "TransferError"
  readonly kind: TransferErrorKind
  constructor(kind: TransferErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- the recorded comparisons ----------

/**
 * The recorded family_withheld comparisons a transfer may cite, by sha256 of their canonical JSON. Consulted at each
 * call (a test may add a crafted one).
 */
export const RECORDED_COMPARISONS = new Map<string, ProfileComparison>(
  [comparison932d, comparison9c24, comparison49cd].map((raw) => [sha256(canonicalJson(raw)), parseProfileComparison(raw)])
)

// ---------- schemas ----------

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
const sha256Hex = z.string().regex(/^[0-9a-f]{64}$/)
const reason = z.string().min(1)
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)

const ContextSchema = z.strictObject({
  /** A verbatim substring of the edge's confirmed passage. */
  population: z.string().min(1),
  /** The edge's record's stored publication types, exactly. */
  design: z.array(z.string()),
  /** Pinned: a verbatim substring of the edge's confirmed passage. */
  endpoint: PinSchema,
})
const SideInputSchema = z.strictObject({ context: ContextSchema.nullable(), reason })
const SideSchema = z.strictObject({ edge_id: uuid.nullable(), context: ContextSchema.nullable(), reason })
const DonorEndpointSchema = z.strictObject({ kind: z.enum(["symptom_relief", "disease_modification", "unknown"]), basis: uuid.nullable(), reason })
const MissingLinkSchema = z.strictObject({ kind: z.enum(["phenotype", "population", "endpoint", "mechanism", "exposure"]), text: z.string() })
const REJECTIONS = ["no_donor_drug", "no_donor_observation", "counter_observation_applies", "donor_endpoint_absent_in_profile", "contradicted_feature", "donor_drug_not_scored"] as const
const DecisionSchema = z.strictObject({ state: z.enum(["transfer_for_investigation", "rejected"]), reason, rejection: z.enum(REJECTIONS).nullable(), what_would_change: reason })

/** What the human's recorded file decides; everything else in a transfer is computed by saveTransfer. */
export const TransferInputSchema = z.strictObject({
  donor_endpoint: DonorEndpointSchema,
  support: SideInputSchema,
  counter: SideInputSchema,
  missing_link: MissingLinkSchema,
  decision: DecisionSchema,
  decided_by: PinSchema,
})
export type TransferInput = z.output<typeof TransferInputSchema>

/** 007c's choice for a transfer: one card, at most one borrowed drug (none for a card with no known drug). */
export const TransferChoiceSchema = z.strictObject({ kind: z.literal("use_as_analogue"), rank: z.number().int().positive(), borrow: z.array(z.string()).max(1) })
export type TransferChoice = z.output<typeof TransferChoiceSchema>

type AnalogueDecision = Extract<ProfileDecision, { kind: "use_as_analogue" }>
const AnalogueDecisionSchema = z.strictObject({
  kind: z.literal("use_as_analogue"),
  profile_id: z.string(),
  donor: z.strictObject({ omim_id: z.string(), mondo_id: z.string().nullable(), group_id: z.string().nullable() }),
  borrowed: z
    .array(
      z.strictObject({
        label: z.literal("borrowed"),
        basis: z.literal("matrix_snapshot_known_positive"),
        drug_ec_id: z.string(),
        drug_name: z.string(),
        known_for_mondo_ids: z.array(z.string()),
        donor_omim_id: z.string(),
      })
    )
    .length(1),
}) satisfies z.ZodType<AnalogueDecision>

export const TransferV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  profile: z.strictObject({
    profile_id: z.string(),
    comparison_sha256: sha256Hex,
    mode: z.literal("family_withheld"),
    protocol: z.strictObject({ id: z.string(), version: z.number().int(), manifest_hash: z.string() }),
  }),
  /** The chosen card verbatim: checked equal to the recorded comparison's card on save and read. */
  card: z.custom<ProfileCard>(isObject),
  choice: TransferChoiceSchema.extend({ decision: AnalogueDecisionSchema.nullable() }),
  drug: z.strictObject({ drug_ec_id: z.string(), drug_name: z.string(), candidate_id: uuid.nullable() }).nullable(),
  donor_endpoint: DonorEndpointSchema,
  support: SideSchema,
  counter: SideSchema,
  missing_link: MissingLinkSchema,
  prediction: z.strictObject({ resemblance: z.custom<ProfileCard["resemblance"]>(isObject), label: z.literal(PREDICTION_LABEL) }),
  decision: DecisionSchema,
  decided_by: PinSchema,
})
export type TransferV1 = z.output<typeof TransferV1Schema>

export interface SavedTransfer {
  transferId: string
  runId: string
  candidateId: string | null
  /** ISO, UTC, microseconds. */
  createdAt: string
  transfer: TransferV1
  transferSha256: string
}

function parsed<T>(schema: z.ZodType<T>, value: unknown, where: string): T {
  const out = schema.safeParse(value)
  if (!out.success) throw new TransferError("invalid", `${where}.${out.error.issues[0].path.join(".")}: ${out.error.issues[0].code}`)
  return out.data
}

// ---------- rules ----------

/**
 * Why a transfer breaks a rule that needs nothing but itself, or null: the no-drug and not-scored rejections, a
 * rejection exactly when rejected, a transfer only with a supporting observation, a candidate and a missing link,
 * contexts exactly with their edges, the drug the decision's borrowed drug, the prediction the card's resemblance.
 */
export function transferProblem(t: TransferV1): string | null {
  const { card, choice, drug, decision } = t
  const noDrug = card.donor_drugs.status === "no_known_drug"
  if (noDrug !== (decision.rejection === "no_donor_drug")) return "decision.rejection: no_donor_drug exactly when the card's donor has no known drug"
  if (noDrug !== (drug === null) || noDrug !== (choice.decision === null)) return "drug: none exactly when the card's donor has no known drug"
  const notScored = drug !== null && drug.candidate_id === null
  if (notScored !== (decision.rejection === "donor_drug_not_scored")) return "decision.rejection: donor_drug_not_scored exactly when the drug has no known_controls row in the donor run"
  if (notScored && decision.what_would_change !== NOT_SCORED_WHAT_WOULD_CHANGE) return `decision.what_would_change: donor_drug_not_scored is changed by "${NOT_SCORED_WHAT_WOULD_CHANGE}"`
  if ((decision.state === "rejected") !== (decision.rejection !== null)) return "decision.rejection: set exactly when the state is rejected"
  if (t.support.edge_id === null && decision.state !== "rejected") return "decision.state: no supporting observation in the donor, so the transfer is rejected"
  if (decision.state === "transfer_for_investigation" && (drug?.candidate_id == null || t.missing_link.text.trim() === "")) {
    return "decision.state: transfer_for_investigation needs a supporting observation, the donor candidate and a missing link"
  }
  for (const side of ["support", "counter"] as const) if ((t[side].edge_id === null) !== (t[side].context === null)) return `${side}.context: set exactly when ${side}.edge_id is`
  const borrowed = choice.decision?.borrowed[0]
  if (drug !== null && (borrowed === undefined || borrowed.drug_ec_id !== drug.drug_ec_id || borrowed.drug_name !== drug.drug_name)) return "drug: not the decision's borrowed drug"
  if (canonicalJson(t.prediction.resemblance) !== canonicalJson(card.resemblance)) return "prediction.resemblance: not the card's"
  return null
}

/** The card of a recorded comparison at the choice's rank, and the 007c decision for its borrowed drug (null: none). */
function cardAndDecision(comparison: ProfileComparison, choice: TransferChoice): { card: ProfileCard; decision: AnalogueDecision | null } {
  const card = comparison.cards.find((c) => c.rank === choice.rank)
  if (card === undefined) throw new TransferError("not_borrowable", `choice.rank: no card at rank ${choice.rank}`)
  if (card.donor_drugs.status === "no_known_drug") {
    if (choice.borrow.length !== 0) throw new TransferError("not_borrowable", `choice.borrow: the card at rank ${card.rank} has no known drug to lend`)
    return { card, decision: null }
  }
  if (choice.borrow.length !== 1) throw new TransferError("invalid", "choice.borrow: a transfer borrows exactly one drug")
  try {
    const decision = decide(comparison, choice)
    assert(decision.kind === "use_as_analogue", "cardAndDecision: decide returned another kind")
    return { card, decision }
  } catch (error) {
    if (error instanceof ProfileDecisionError) throw new TransferError("not_borrowable", error.message)
    throw error
  }
}

/** The Gate B guard on the donor (Amendment 5): its MONDO ids, its group's members, and its PrimeKG node when it has one. */
function guardDonor(card: ProfileCard): void {
  const group = card.donor_drugs.group
  const ids = new Set([...card.mapping.mondo.map((m) => m.mondo_id), ...(group?.member_mondo_ids ?? [])])
  const node = group?.basis === "primekg_node" ? group.group_id : null
  try {
    for (const mondoId of ids) requireRunPurpose({ mondoId, primekgGroupId: node }, "product")
  } catch (error) {
    if (error instanceof GateBGuardError) throw new TransferError("held_out_disease", error.message)
    throw error
  }
}

interface EdgeFacts {
  id: string
  edge: DossierEdgeV1
  /** The confirmed passage's text and its record's publication types: reported_in edges only. */
  passage: { text: string; publicationTypes: string[] } | null
}

/** A reported_in edge's passage text and record, from its trace opened through 010b's read (null when not found). */
function passageOf(edge: DossierEdgeV1, trace: SavedLiteratureTrace | undefined): EdgeFacts["passage"] {
  const p = edge.pointer
  if (edge.relation !== "reported_in" || trace === undefined) return null
  const text = trace.passages.find((x) => x.pmid === p.pmid && x.passage_index === p.passage_index)?.text
  const record = trace.trace.records.find((r) => r.pmid === p.pmid)
  return text === undefined || record === undefined ? null : { text, publicationTypes: record.status.publication_types }
}

/** Why a side's context is not copied from its edge, or null: population and a pinned endpoint verbatim in the passage, design its record's types. */
function contextProblem(side: "support" | "counter", t: TransferV1, edges: Map<string, EdgeFacts>): string | null {
  const { edge_id, context } = t[side]
  if (edge_id === null || context === null) return null
  const e = edges.get(edge_id)
  const stance = side === "support" ? "supports" : "contradicts"
  if (e === undefined || e.edge.relation !== "reported_in" || e.edge.stance !== stance || e.passage === null) return `${side}.edge_id: not a confirmed ${stance} passage edge of the donor review`
  if (!e.passage.text.includes(context.population)) return `${side}.context.population: not a verbatim substring of the edge's passage`
  if (context.endpoint.state === "pinned" && !e.passage.text.includes(context.endpoint.value)) return `${side}.context.endpoint: not a verbatim substring of the edge's passage`
  if (canonicalJson(context.design) !== canonicalJson(e.passage.publicationTypes)) return `${side}.context.design: not the record's stored publication types`
  return null
}

const withoutComputedEdges = (t: TransferV1) => canonicalJson({ ...t, support: { ...t.support, edge_id: null }, counter: { ...t.counter, edge_id: null } })

// ---------- save ----------

interface StoredEdgeRow {
  id: string
  ordinal: number
  edge: unknown
  edge_sha256: string
}

interface SaveFacts {
  plan: string
  candidate: { id: string; list: string; drug_ec_id: string; mondo_id: string | null } | null
  holds_row: boolean
  review: { id: string; review: unknown; review_sha256: string; edges: StoredEdgeRow[] | null; traces: Record<string, StoredTraceRow> | null } | null
  transfers: { id: string; candidate_id: string | null; transfer: unknown }[] | null
}

/** SQL: the distinct traces the edges of review `v` point at, opened as 010b's read opens them. */
const reviewTraces = sql`(SELECT json_object_agg(tr.id, ${storedTraceRowJson(sql`tr.id`)})
  FROM (SELECT DISTINCT e.literature_trace_id AS id FROM dossier_edges e WHERE e.review_id = v.id AND e.literature_trace_id IS NOT NULL) tr)`

/** One statement: the run's plan, the candidate, whether the run holds the drug's known_controls row, the candidate's newest review with its edges and traces, and the run's transfers. */
async function readSaveFacts(db: Db, ownerId: string, run: string, candidate: string | null, drugEcId: string | null): Promise<SaveFacts | null> {
  const result = await db.execute(sql`
    SELECT coalesce(r.estimate ->> 'plan', 'docking_first') AS plan,
      (SELECT row_to_json(x) FROM (SELECT h.id, h.list, h.drug_ec_id, m.manifest #>> '{envelope,disease,mondo_id}' AS mondo_id
         FROM candidate_hypotheses h JOIN run_manifests m ON m.id = h.manifest_id WHERE h.run_id = r.id AND h.id = ${candidate}::uuid) x) AS candidate,
      EXISTS (SELECT 1 FROM candidate_hypotheses h WHERE h.run_id = r.id AND h.list = 'known_controls' AND h.drug_ec_id = ${drugEcId}) AS holds_row,
      (SELECT row_to_json(x) FROM (SELECT v.id, v.review, v.review_sha256,
         (SELECT json_agg(json_build_object('id', e.id, 'ordinal', e.ordinal, 'edge', e.edge, 'edge_sha256', e.edge_sha256) ORDER BY e.ordinal)
          FROM dossier_edges e WHERE e.review_id = v.id) AS edges,
         ${reviewTraces} AS traces
       FROM dossier_reviews v WHERE v.run_id = r.id AND v.candidate_id = ${candidate}::uuid ORDER BY v.seq DESC LIMIT 1) x) AS review,
      (SELECT json_agg(json_build_object('id', a.id, 'candidate_id', a.candidate_id, 'transfer', a.transfer) ORDER BY a.created_at, a.id)
       FROM analogue_transfers a WHERE a.run_id = r.id) AS transfers
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  return (result as unknown as { rows: SaveFacts[] }).rows[0] ?? null
}

/** A stored edge, re-hashed and parsed, with its passage when it is a reported_in edge. */
function openEdgeFacts(e: StoredEdgeRow, traces: Map<string, SavedLiteratureTrace>): EdgeFacts {
  assert(sha256(canonicalJson(e.edge)) === e.edge_sha256, `dossier edge ${e.id}: edge hash differs`)
  const edge = DossierEdgeV1Schema.safeParse(e.edge)
  assert(edge.success, `dossier edge ${e.id}: stored edge does not parse`)
  return { id: e.id, edge: edge.data, passage: passageOf(edge.data, traces.get(edge.data.pointer.record_id)) }
}

/** The traces of a row map, opened (re-hashed and rebuilt by 010b's read). */
function openTraces(rows: Record<string, StoredTraceRow> | null, run: string, candidate: string): Map<string, SavedLiteratureTrace> {
  return new Map(Object.entries(rows ?? {}).map(([id, row]) => [id, openStoredTrace(row, run, candidate)]))
}

/** The recorded family_withheld comparison given, its sha256, the card at the choice's rank and 007c's decision; refused as TransferError. */
function openComparison(input: unknown, choice: TransferChoice): { comparison: ProfileComparison; comparisonSha256: string; card: ProfileCard; decision: AnalogueDecision | null } {
  const comparisonSha256 = sha256(canonicalJson(input))
  if (!RECORDED_COMPARISONS.has(comparisonSha256)) throw new TransferError("invalid", "comparison: not a recorded profile comparison")
  let comparison: ProfileComparison
  try {
    comparison = parseProfileComparison(input)
  } catch (error) {
    if (error instanceof ProfileComparisonError) throw new TransferError("invalid", `comparison: ${error.message}`)
    throw error
  }
  if (comparison.mode !== "family_withheld") throw new TransferError("invalid", "comparison.mode: a transfer reads the family_withheld comparison")
  return { comparison, comparisonSha256, ...cardAndDecision(comparison, choice) }
}

/** The newest review's edges (opened, with their passages) and the ids of its strongest support and contradiction edges. */
function newestReview(v: SaveFacts["review"], run: string, candidateId: string | null): { edges: Map<string, EdgeFacts>; strongest: { support: string | null; contradiction: string | null } } {
  if (v === null || candidateId === null) return { edges: new Map(), strongest: { support: null, contradiction: null } }
  assert(sha256(canonicalJson(v.review)) === v.review_sha256, `dossier review ${v.id}: review hash differs`)
  const review = DossierReviewV1Schema.safeParse(v.review)
  assert(review.success, `dossier review ${v.id}: stored review does not parse`)
  const traces = openTraces(v.traces, run, candidateId)
  const stored = v.edges ?? []
  assert(stored.every((e, n) => Number(e.ordinal) === n), `dossier review ${v.id}: edge ordinals are not 0..n-1`)
  const opened = stored.map((e) => openEdgeFacts(e, traces))
  const at = (ordinal: number | null) => (ordinal === null ? null : opened[ordinal].id)
  return { edges: new Map(opened.map((e) => [e.id, e])), strongest: { support: at(review.data.strongest.support), contradiction: at(review.data.strongest.contradiction) } }
}

/** One statement: the insert (the owner check is its SELECT, and the candidate's newest review must still be the one read), or the replay's row. */
async function insertTransfer(db: Db, q: { ownerId: string; run: string; candidateId: string | null; reviewId: string | null; json: string }): Promise<string> {
  const hash = sha256(q.json)
  let result
  try {
    result = await db.execute(sql`
      WITH ins AS (
        INSERT INTO analogue_transfers (run_id, candidate_id, transfer, transfer_sha256)
        SELECT r.id, ${q.candidateId}::uuid, ${q.json}::jsonb, ${hash} FROM runs r
        WHERE r.id = ${q.run} AND r.owner_id = ${q.ownerId}
          AND (SELECT v.id FROM dossier_reviews v WHERE v.run_id = r.id AND v.candidate_id = ${q.candidateId}::uuid ORDER BY v.seq DESC LIMIT 1) IS NOT DISTINCT FROM ${q.reviewId}::uuid
        ON CONFLICT DO NOTHING RETURNING id
      )
      SELECT id FROM ins
      UNION ALL
      SELECT a.id FROM analogue_transfers a JOIN runs r ON r.id = a.run_id AND r.owner_id = ${q.ownerId}
      WHERE a.run_id = ${q.run} AND a.transfer_sha256 = ${hash} AND NOT EXISTS (SELECT 1 FROM ins)`)
  } catch (error) {
    if (hasConstraint(error, RUN_CAP_CONSTRAINT)) throw new TransferError("conflict", `transfers_per_run: the run already holds ${TRANSFERS_PER_RUN_MAX} transfers`)
    throw error
  }
  const [row] = (result as unknown as { rows: { id: string }[] }).rows
  if (row === undefined) throw new TransferError("conflict", "the donor candidate's newest review changed since it was read; save again")
  return row.id
}

/**
 * Save one analogue transfer of the run (the donor run): built from the recorded comparison, 007c's decision for the
 * choice, the donor candidate (the borrowed drug's known_controls row, or null) and its newest review, and the human's
 * input. Throws TransferError (nothing written): invalid (schema, a rule, a comparison not recorded, a context not
 * copied from its passage, a candidate that is not the drug's known_controls row of the donor disease), dangling (a
 * candidate not of this run), held_out_disease (the guard on the donor), not_borrowable (007c's decision refused),
 * conflict (the review changed since read; over TRANSFERS_PER_RUN_MAX). Null when the run is not the caller's or an id
 * is not a uuid. A replay returns the same row, also after the donor review was refreshed with the transfer's edges.
 */
export async function saveTransfer(
  db: Db,
  ownerId: string,
  runId: string,
  input: { candidateId: string | null; comparison: unknown; choice: TransferChoice; transfer: TransferInput }
): Promise<{ transferId: string; transfer: TransferV1 } | null> {
  const human = parsed(TransferInputSchema, input.transfer, "transfer")
  const choice = parsed(TransferChoiceSchema, input.choice, "choice")
  const { comparison, comparisonSha256, card, decision } = openComparison(input.comparison, choice)
  guardDonor(card)
  if (!isRunId(runId) || (input.candidateId !== null && !isRunId(input.candidateId))) return null
  const run = runId.toLowerCase()
  const candidateId = input.candidateId?.toLowerCase() ?? null
  if (decision === null && candidateId !== null) throw new TransferError("invalid", "candidateId: a card with no known drug has no donor candidate")
  const borrowed = decision?.borrowed[0] ?? null

  const facts = await readSaveFacts(db, ownerId, run, candidateId, borrowed?.drug_ec_id ?? null)
  if (facts === null) return null
  if (facts.plan !== "disease_dossier") throw new TransferError("invalid", "runId: a donor run is a disease_dossier run")
  if (candidateId !== null) {
    const c = facts.candidate
    if (c === null) throw new TransferError("dangling", "candidateId: not a candidate of this run")
    if (c.list !== "known_controls" || c.drug_ec_id !== borrowed?.drug_ec_id) throw new TransferError("invalid", "candidateId: not the borrowed drug's known_controls row")
    if (c.mondo_id !== decision?.donor.mondo_id) throw new TransferError("invalid", "candidateId: the run's disease is not the donor disease")
  } else if (facts.holds_row) {
    throw new TransferError("invalid", "candidateId: the run holds the borrowed drug's known_controls row; name it")
  }

  const { edges, strongest } = newestReview(facts.review, run, candidateId)

  const transfer: TransferV1 = {
    schema_version: SCHEMA_VERSION,
    profile: { profile_id: comparison.profile.profile_id, comparison_sha256: comparisonSha256, mode: "family_withheld", protocol: comparison.profile.protocol },
    card,
    choice: { ...choice, decision },
    drug: borrowed === null ? null : { drug_ec_id: borrowed.drug_ec_id, drug_name: borrowed.drug_name, candidate_id: candidateId },
    donor_endpoint: human.donor_endpoint,
    support: { edge_id: strongest.support, ...human.support },
    counter: { edge_id: strongest.contradiction, ...human.counter },
    missing_link: human.missing_link,
    prediction: { resemblance: card.resemblance, label: PREDICTION_LABEL },
    decision: human.decision,
    decided_by: human.decided_by,
  }
  // A replay after refreshReview appended the transfer's edges: the same transfer, its strongest edges now of an older review.
  const same = (facts.transfers ?? []).find((a) => {
    const stored = TransferV1Schema.safeParse(a.transfer)
    return a.candidate_id === candidateId && stored.success && withoutComputedEdges(stored.data) === withoutComputedEdges(transfer)
  })
  if (same !== undefined) return { transferId: same.id, transfer: parsed(TransferV1Schema, same.transfer, "stored") }

  const problem = transferProblem(transfer) ?? contextProblem("support", transfer, edges) ?? contextProblem("counter", transfer, edges)
  if (problem !== null) throw new TransferError("invalid", problem)
  const basis = transfer.donor_endpoint.basis
  if (basis !== null && !edges.has(basis)) throw new TransferError("invalid", "donor_endpoint.basis: not an edge of the donor candidate's newest review")
  const json = canonicalJson(parsed(TransferV1Schema, transfer, "transfer"))
  const bytes = Buffer.byteLength(json, "utf8")
  if (bytes > TRANSFER_BYTES_MAX) throw new TransferError("invalid", `transfer: ${bytes} bytes > ${TRANSFER_BYTES_MAX}`)
  const transferId = await insertTransfer(db, { ownerId, run, candidateId, reviewId: facts.review?.id ?? null, json })
  // The stored bytes' value (a recorded -0 reads back 0), as getTransfers returns it.
  return { transferId, transfer: parsed(TransferV1Schema, JSON.parse(json), "transfer") }
}

// ---------- read ----------

interface StoredTransferRow {
  id: string
  run_id: string
  candidate_id: string | null
  transfer: unknown
  transfer_sha256: string
  created_at: string
}

interface ReadRow {
  transfers: StoredTransferRow[] | null
  /** The edges the transfers name, with their review's candidate. */
  edges: (StoredEdgeRow & { run_id: string; candidate_id: string })[] | null
  /** The traces those edges point at, by id. */
  traces: Record<string, StoredTraceRow> | null
}

/** SQL: the ids (text) of the edges the run's transfers name. */
const NAMED_EDGES = sql.raw(`(SELECT jsonb_path_query(a.transfer, 'lax $.support.edge_id') #>> '{}' FROM analogue_transfers a WHERE a.run_id = r.id
  UNION SELECT jsonb_path_query(a.transfer, 'lax $.counter.edge_id') #>> '{}' FROM analogue_transfers a WHERE a.run_id = r.id
  UNION SELECT jsonb_path_query(a.transfer, 'lax $.donor_endpoint.basis') #>> '{}' FROM analogue_transfers a WHERE a.run_id = r.id)`)

/** One statement: the run row (so "none" differs from "not yours"), its transfers, the edges they name and those edges' traces. */
async function readTransfers(db: Db, ownerId: string, run: string): Promise<ReadRow | null> {
  const result = await db.execute(sql`
    SELECT
      (SELECT json_agg(x ORDER BY x.created_at, x.id) FROM (SELECT a.id, a.run_id, a.candidate_id, a.transfer, a.transfer_sha256,
         to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at FROM analogue_transfers a WHERE a.run_id = r.id) x) AS transfers,
      (SELECT json_agg(json_build_object('id', e.id, 'run_id', e.run_id, 'candidate_id', v.candidate_id, 'ordinal', e.ordinal, 'edge', e.edge, 'edge_sha256', e.edge_sha256))
       FROM dossier_edges e JOIN dossier_reviews v ON v.id = e.review_id WHERE e.run_id = r.id AND e.id::text IN ${NAMED_EDGES}) AS edges,
      (SELECT json_object_agg(tr.id, ${storedTraceRowJson(sql`tr.id`)}) FROM (SELECT DISTINCT e.literature_trace_id AS id FROM dossier_edges e
         WHERE e.run_id = r.id AND e.literature_trace_id IS NOT NULL AND e.id::text IN ${NAMED_EDGES}) tr) AS traces
    FROM runs r WHERE r.id = ${run} AND r.owner_id = ${ownerId}`)
  return (result as unknown as { rows: ReadRow[] }).rows[0] ?? null
}

/** A stored transfer, re-checked: hash, schema, the recorded comparison's card and decision, the rules, each named edge and context. */
function openTransfer(a: StoredTransferRow, run: string, edges: Map<string, EdgeFacts & { runId: string; candidateId: string }>): SavedTransfer {
  const where = `analogue transfer ${a.id}`
  assert(a.run_id === run, `${where}: not of this run`)
  assert(sha256(canonicalJson(a.transfer)) === a.transfer_sha256, `${where}: transfer hash differs`)
  const ok = TransferV1Schema.safeParse(a.transfer)
  assert(ok.success, `${where}: stored transfer does not parse`)
  const t = ok.data
  assert((t.drug?.candidate_id ?? null) === a.candidate_id, `${where}: candidate column differs from the transfer`)
  const comparison = RECORDED_COMPARISONS.get(t.profile.comparison_sha256)
  assert(comparison !== undefined, `${where}: comparison is not a recorded comparison`)
  assert(t.profile.profile_id === comparison.profile.profile_id && canonicalJson(t.profile.protocol) === canonicalJson(comparison.profile.protocol), `${where}: profile is not the comparison's`)
  const recorded = comparison.cards.find((c) => c.rank === t.choice.rank)
  assert(recorded !== undefined && canonicalJson(recorded) === canonicalJson(t.card), `${where}: card is not the recorded comparison's card at its rank`)
  const { decision: _d, ...choice } = t.choice
  const decided = recorded.donor_drugs.status === "no_known_drug" ? null : decide(comparison, choice)
  assert(canonicalJson(decided) === canonicalJson(t.choice.decision), `${where}: decision is not 007c's for its choice`)
  const problem = transferProblem(t)
  assert(problem === null, `${where}: ${problem}`)
  for (const id of [t.support.edge_id, t.counter.edge_id, t.donor_endpoint.basis]) {
    if (id === null) continue
    const e = edges.get(id)
    assert(e !== undefined && e.runId === run && e.candidateId === a.candidate_id, `${where}: edge ${id} is not of this run's donor candidate's reviews`)
  }
  const copied = contextProblem("support", t, edges) ?? contextProblem("counter", t, edges)
  assert(copied === null, `${where}: ${copied}`)
  return { transferId: a.id, runId: run, candidateId: a.candidate_id, createdAt: a.created_at, transfer: t, transferSha256: a.transfer_sha256 }
}

/**
 * The run's analogue transfers (created_at, then id), each re-checked against the recorded comparison, 007c's decision,
 * the rules, its edges (of this run and its candidate's reviews) and its contexts against the stored passages (rebuilt
 * from their bytes), without calling any service. Null when the run is not the caller's or runId is not a uuid.
 */
export async function getTransfers(db: Db, ownerId: string, runId: string): Promise<SavedTransfer[] | null> {
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const row = await readTransfers(db, ownerId, run)
  if (row === null) return null
  const stored = row.transfers ?? []
  assert(stored.length <= TRANSFERS_PER_RUN_MAX, `run ${run}: analogue transfers over their cap`)
  const traces = new Map(
    Object.entries(row.traces ?? {}).map(([id, t]) => {
      assert(t.trace_candidate_id !== null, `literature trace ${id}: no candidate`)
      return [id, openStoredTrace(t, run, t.trace_candidate_id)]
    })
  )
  const edges = new Map(
    (row.edges ?? []).map((e) => {
      const opened = openEdgeFacts(e, traces)
      const trace = traces.get(opened.edge.pointer.record_id)
      assert(trace === undefined || trace.candidateId === e.candidate_id, `dossier edge ${e.id}: its trace is of another candidate`)
      return [e.id, { ...opened, runId: e.run_id, candidateId: e.candidate_id }]
    })
  )
  return stored.map((a) => openTransfer(a, run, edges))
}
