// The dossier run's pure half (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md,
// 010c): which candidates get a dossier, the pinned claim texts and queries, the edges a review draws from its stored
// records, and the verdict a pinned rule proposes. Never calls fetch, a model or the database: lib/dossier-records.ts
// stores what this builds and lib/dossier-workflow.ts drives the retrieval.
//
// A proposal is a review field; only a human decision (lib/dossier-registry.ts) locks a verdict. A judge proposal
// never becomes an edge: only a recorded human confirmation draws a `supports` or `contradicts` edge.

import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, sha256, type Pin, type RunManifestV1, type SavedCandidate } from "./candidate-records"
import { checkTrialOptions, TRIAL_STUDIES_MAX, type TrialSearchOptions } from "./ctgov"
import { CEILINGS, DOSSIER_EXA_CALLS_MAX, DOSSIER_JUDGE_CALLS_MAX, DOSSIER_TRACES_PER_CANDIDATE } from "./estimates"
import { primekgGroupIdOf } from "./gate-b-guard"
import { excluded, type LiteratureTraceV1, type RecordV1 } from "./literature-records"
import type { SavedOverlapRecord } from "./overlap-records"
import { checkLiteratureOptions, LIT_PACE_MS_MIN, LIT_PACE_MS_MIN_WITH_KEY, LIT_RECORDS_MAX, type LiteratureOptions } from "./pubmed"
import { HALT_READ_MS_MAX } from "./spend"
import type { RunDisease } from "./run-retrieval"
import type { TrialSearchV1 } from "./trial-records"

/** Dossiers per run: Deep's dossiersMax. */
export const DOSSIER_CANDIDATES_MAX = 10
/** profile → donor → drug → study → claim; a disease run uses 3. */
export const DOSSIER_HOPS_MAX = 4
/** Edges one review may draw: every edge it can make fits (asserted below), so none is ever cut. */
export const DOSSIER_EDGES_PER_CANDIDATE_MAX = 64
/** Retrieval edges a review draws at most: MATRIX, TxGNN and treatment overlap (a transfer donor review: one known_for). */
const RETRIEVAL_EDGES_MAX = 3
/** Edges a transfer donor review draws from its candidate's newest transfer: known_for (drug → donor) and resembles. */
export const TRANSFER_EDGES_MAX = 2
/** Edges across the run's newest reviews: one full review per dossier. */
export const DOSSIER_EDGES_PER_RUN_MAX = 640
/** Reviews appended per candidate (the trigger `dossier_reviews_candidate_cap`). */
export const REVIEWS_PER_CANDIDATE_MAX = 4
/** Edge rows a run may store: every review keeps its own full edge list (the trigger `dossier_edges_run_cap`). */
export const DOSSIER_EDGE_ROWS_PER_RUN_MAX = 2_560
/** Records judged per trace (D6: the first 3 available records in search order). */
export const JUDGE_RECORDS_PER_TRACE_MAX = 3
/** One Inngest step's wall time: the route's maxDuration 60 s, less headroom. */
export const STEP_MS_MAX = 55_000
/** A step's time after its halt read and its source's own deadline: the reads and the one save around them. */
export const STEP_SAVE_MARGIN_MS = 5_000
/** A dossier run's own deadline; never past the run's 008c deadline. */
export const DOSSIER_DEADLINE_MS_MAX = 2_400_000
/** Canonical UTF-8 bytes of one stored record of each kind. */
export const DOSSIER_RUN_BYTES_MAX = 64 * 1024
export const DOSSIER_REVIEW_BYTES_MAX = 32 * 1024
export const DOSSIER_EDGE_BYTES_MAX = 2 * 1024
const SCHEMA_VERSION = 1

assert(DOSSIER_CANDIDATES_MAX === CEILINGS.deep.dossiersMax, "dossier-run: DOSSIER_CANDIDATES_MAX is not Deep's dossiersMax")
assert(DOSSIER_EDGES_PER_RUN_MAX === DOSSIER_CANDIDATES_MAX * DOSSIER_EDGES_PER_CANDIDATE_MAX, "dossier-run: edges per run is not one full review per dossier")
assert(DOSSIER_EDGE_ROWS_PER_RUN_MAX === DOSSIER_EDGES_PER_RUN_MAX * REVIEWS_PER_CANDIDATE_MAX, "dossier-run: edge rows per run do not cover every review's edges")
// A review's edges at the caps: 3 retrieval, one registered_in per study, one reported_in per record of each trace.
assert(RETRIEVAL_EDGES_MAX + TRIAL_STUDIES_MAX + 2 * LIT_RECORDS_MAX <= DOSSIER_EDGES_PER_CANDIDATE_MAX, "dossier-run: a review's edges at the caps exceed DOSSIER_EDGES_PER_CANDIDATE_MAX")
// A transfer donor review (010c3): one known_for retrieval edge, the two transfer edges, then the same source edges, so
// checkDossierOptions' bound covers it too.
assert(1 + TRANSFER_EDGES_MAX <= RETRIEVAL_EDGES_MAX, "dossier-run: a transfer donor review's edges exceed a shortlist review's")
assert(1 + TRANSFER_EDGES_MAX + TRIAL_STUDIES_MAX + 2 * LIT_RECORDS_MAX <= DOSSIER_EDGES_PER_CANDIDATE_MAX, "dossier-run: a transfer donor review's edges at the caps exceed DOSSIER_EDGES_PER_CANDIDATE_MAX")
// Per-run paid calls by construction: ≤ 10 candidates × 2 traces, each ≤ 1 Exa call and ≤ 3 judge steps. A judge step
// retried after a thrown error (Inngest's retries) may pay again; a returned failure is not retried.
assert(DOSSIER_CANDIDATES_MAX * DOSSIER_TRACES_PER_CANDIDATE <= DOSSIER_EXA_CALLS_MAX, "dossier-run: Exa calls exceed DOSSIER_EXA_CALLS_MAX")
assert(
  DOSSIER_CANDIDATES_MAX * DOSSIER_TRACES_PER_CANDIDATE * JUDGE_RECORDS_PER_TRACE_MAX <= DOSSIER_JUDGE_CALLS_MAX,
  "dossier-run: judge calls exceed DOSSIER_JUDGE_CALLS_MAX"
)

export type DossierRunErrorKind = "invalid" | "dangling" | "over_cap" | "held_out_disease" | "step_not_in_plan" | "selector_input_mismatch" | "conflict"

/** A refused dossier input or save. The message names the failing path or rule, never a long input value. */
export class DossierRunError extends Error {
  name = "DossierRunError"
  readonly kind: DossierRunErrorKind
  constructor(kind: DossierRunErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- options ----------

export interface DossierOptions {
  candidates_max: number
  hops_max: number
  edges_per_candidate_max: number
  judge_records_per_trace_max: number
  step_ms_max: number
  dossier_deadline_ms: number
  purpose: "product"
  trials: Omit<TrialSearchOptions, "query">
  literature: Omit<LiteratureOptions, "query">
}

const CUTOFF = "2026-12-09"
const MIB = 1024 * 1024

/** The pinned options (010c); the literature pace is NCBI's with an API key, else without. Never defaulted at a check. */
export function dossierOptions(env: Readonly<Record<string, string | undefined>>): DossierOptions {
  const withKey = (env.NCBI_API_KEY ?? "").trim() !== ""
  return {
    candidates_max: DOSSIER_CANDIDATES_MAX,
    hops_max: DOSSIER_HOPS_MAX,
    edges_per_candidate_max: DOSSIER_EDGES_PER_CANDIDATE_MAX,
    judge_records_per_trace_max: JUDGE_RECORDS_PER_TRACE_MAX,
    step_ms_max: STEP_MS_MAX,
    dossier_deadline_ms: DOSSIER_DEADLINE_MS_MAX,
    purpose: "product",
    trials: { cutoff: CUTOFF, page_size: 100, pages_max: 2, studies_max: 20, attempts_max: 3, attempt_timeout_ms: 10_000, deadline_ms: 45_000, pace_ms: 1_500, response_bytes_max: MIB },
    literature: {
      cutoff: CUTOFF,
      search_ids_max: 20,
      sort: "pub_date",
      discovery_results_max: 10,
      records_max: 20,
      passages_per_record_max: 24,
      passage_chars_max: 10_000,
      attempts_max: 3,
      attempt_timeout_ms: 10_000,
      pace_ms: withKey ? LIT_PACE_MS_MIN_WITH_KEY : LIT_PACE_MS_MIN,
      deadline_ms: 45_000,
      xml_bytes_max: MIB,
      json_bytes_max: 256 * 1024,
      trace_artifact_bytes_max: 4 * MIB,
    },
  }
}

const upTo = (max: number, min = 1) => z.number().int().min(min).max(max)
const OptionsSchema = z.strictObject({
  candidates_max: upTo(DOSSIER_CANDIDATES_MAX),
  hops_max: upTo(DOSSIER_HOPS_MAX),
  edges_per_candidate_max: upTo(DOSSIER_EDGES_PER_CANDIDATE_MAX),
  judge_records_per_trace_max: upTo(JUDGE_RECORDS_PER_TRACE_MAX, 0),
  step_ms_max: upTo(STEP_MS_MAX),
  dossier_deadline_ms: upTo(DOSSIER_DEADLINE_MS_MAX),
  purpose: z.literal("product"),
  trials: z.record(z.string(), z.unknown()),
  literature: z.record(z.string(), z.unknown()),
})

/** Options as given, refused (DossierRunError invalid) above a maximum or when a source's deadline leaves a step no time to save. */
export function checkDossierOptions(options: unknown): DossierOptions {
  const parsed = OptionsSchema.safeParse(options)
  if (!parsed.success) throw new DossierRunError("invalid", `options.${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].code}`)
  const o = parsed.data
  const probe = { intervention: "x", condition: "y" }
  let trials: TrialSearchOptions
  let literature: LiteratureOptions
  try {
    trials = checkTrialOptions({ ...o.trials, query: probe })
    literature = checkLiteratureOptions({ ...o.literature, query: { pubmed: "x", discovery: "y" } }, true)
  } catch (error) {
    throw new DossierRunError("invalid", `options: ${error instanceof Error ? error.message : "source options"}`)
  }
  // The run estimate's attempt caps assume these (lib/run-retrieval.ts asserts them again at each call).
  if (trials.pages_max > 2 || trials.studies_max > 20 || trials.attempts_max > 3) throw new DossierRunError("invalid", "options.trials: above the run estimate's caps")
  if (literature.search_ids_max > 20 || literature.records_max > 20 || literature.attempts_max > 3) throw new DossierRunError("invalid", "options.literature: above the run estimate's caps")
  // A source step is one bounded halt read, the source's own deadline, and the reads and save around them.
  for (const [name, deadline] of [["trials", trials.deadline_ms], ["literature", literature.deadline_ms]] as const) {
    if (HALT_READ_MS_MAX + deadline + STEP_SAVE_MARGIN_MS > o.step_ms_max) throw new DossierRunError("invalid", `options.${name}.deadline_ms: leaves a step under ${STEP_SAVE_MARGIN_MS} ms to save`)
  }
  // Every edge a review can draw fits, so none is ever cut.
  const edgesMax = RETRIEVAL_EDGES_MAX + trials.studies_max + 2 * literature.records_max
  if (edgesMax > o.edges_per_candidate_max) throw new DossierRunError("invalid", `options.edges_per_candidate_max: below the ${edgesMax} edges a review can draw`)
  const { query: _t, ...trialOptions } = trials
  const { query: _l, ...literatureOptions } = literature
  return { ...o, trials: trialOptions, literature: literatureOptions }
}

// ---------- the disease and the selection ----------

/** The disease the guard checks: the manifest's MONDO id and its PrimeKG group (Amendment 2). */
export function diseaseOfManifest(manifest: RunManifestV1): RunDisease {
  const disease = manifest.envelope.disease
  if (disease === null) throw new DossierRunError("invalid", "manifest.envelope.disease: the candidate result names no disease")
  return { mondoId: disease.mondo_id, primekgGroupId: primekgGroupIdOf(manifest.envelope) }
}

export interface DossierRunV1 {
  schema_version: 1
  disease: { mondo_id: string; name: string; primekg_group_id: string | null; subtype: { members: string[]; subtype_resolvable: boolean | null } }
  options: DossierOptions
  selection: DossierSelection & { manifest_id: string; variant: "raw" }
}

export interface DossierSelection {
  /** `transfer`: the run holds exactly one saved candidate, a known_controls row (the analogue transfer's donor run, 010c3). */
  basis: "shortlist" | "transfer"
  n_eligible: number
  /** rank: MATRIX rank among candidates; a transfer's row: its MATRIX rank_in_disease, or null. */
  selected: { candidate_id: string; drug_ec_id: string; drug_name: string; rank: number | null }[]
  not_selected: { candidate_id: string; drug_ec_id: string; rank: number; reason: "dossier_cap" | "no_drug_name" }[]
  outcome: "selected" | "abstain"
  abstain_reason: null | "no_eligible_candidate"
}

/**
 * The Gate A selector: list `candidates`, eligible, MATRIX scored, ordered by MATRIX rank then drug_ec_id; the first
 * candidates_max, no minimum. An eligible row without a drug name cannot be searched: it is not selected, listed
 * `no_drug_name` (counted in n_eligible). A run holding a known_controls row is a transfer donor run (010c3): its one
 * saved candidate, that row, is selected (basis `transfer`). Throws DossierRunError("selector_input_mismatch") for a
 * manifest not requested raw, a candidate of another manifest, or a transfer donor run holding anything else.
 */
export function selectCandidates(manifest: RunManifestV1, candidates: SavedCandidate[], options: Pick<DossierOptions, "candidates_max">): DossierSelection {
  if (manifest.request.variant !== "raw") throw new DossierRunError("selector_input_mismatch", "the candidates manifest was not requested with variant raw")
  if (candidates.some((c) => c.manifest.result_sha256 !== manifest.result_sha256)) throw new DossierRunError("selector_input_mismatch", "a candidate is not of this manifest")
  if (candidates.some((c) => c.list === "known_controls")) {
    const [c] = candidates
    if (candidates.length !== 1 || c.row.drug_name === null) throw new DossierRunError("selector_input_mismatch", "a transfer donor run holds exactly one saved candidate: a known_controls row with a drug name")
    const selected = [{ candidate_id: c.candidateId, drug_ec_id: c.row.drug_ec_id, drug_name: c.row.drug_name, rank: c.row.matrix?.rank_in_disease ?? null }]
    return { basis: "transfer", n_eligible: 1, selected, not_selected: [], outcome: "selected", abstain_reason: null }
  }
  const eligible = candidates
    .filter((c) => c.list === "candidates" && c.row.eligible && c.row.matrix_status === "scored")
    .map((c) => {
      const rank = c.row.matrix?.rank_among_candidates ?? null
      assert(rank !== null, `selectCandidates: scored candidate ${c.candidateId} without a MATRIX rank`)
      return { c, rank }
    })
    .sort((a, b) => a.rank - b.rank || (a.c.row.drug_ec_id < b.c.row.drug_ec_id ? -1 : a.c.row.drug_ec_id > b.c.row.drug_ec_id ? 1 : 0))
  const named = eligible.flatMap(({ c, rank }) => (c.row.drug_name === null ? [] : [{ c, rank, drug_name: c.row.drug_name }]))
  const selected = named.slice(0, options.candidates_max).map(({ c, rank, drug_name }) => ({ candidate_id: c.candidateId, drug_ec_id: c.row.drug_ec_id, drug_name, rank }))
  const chosen = new Set(selected.map((x) => x.candidate_id))
  // Already in rank, then drug_ec_id, order.
  const not_selected = eligible
    .filter(({ c }) => !chosen.has(c.candidateId))
    .map(({ c, rank }) => ({ candidate_id: c.candidateId, drug_ec_id: c.row.drug_ec_id, rank, reason: c.row.drug_name === null ? ("no_drug_name" as const) : ("dossier_cap" as const) }))
  const none = selected.length === 0
  return { basis: "shortlist", n_eligible: eligible.length, selected, not_selected, outcome: none ? "abstain" : "selected", abstain_reason: none ? "no_eligible_candidate" : null }
}

/** The dossier run record of a manifest's selection, under checked options. */
export function buildDossierRun(manifestId: string, manifest: RunManifestV1, candidates: SavedCandidate[], options: DossierOptions): DossierRunV1 {
  const disease = manifest.envelope.disease
  if (disease === null) throw new DossierRunError("invalid", "manifest.envelope.disease: the candidate result names no disease")
  const { primekg_group: group, txgnn } = manifest.envelope
  const members = group?.member_mondo_ids ?? txgnn?.node?.member_mondo_ids ?? []
  // Stage 1 fills primekg_group only for a merged node, whose subtype is not resolvable.
  const subtype_resolvable = txgnn?.node?.subtype_resolvable ?? (group === null ? null : false)
  return {
    schema_version: SCHEMA_VERSION,
    disease: { mondo_id: disease.mondo_id, name: disease.name, primekg_group_id: primekgGroupIdOf(manifest.envelope), subtype: { members, subtype_resolvable } },
    options,
    selection: { manifest_id: manifestId, variant: "raw", ...selectCandidates(manifest, candidates, options) },
  }
}

// ---------- claims and queries (pinned templates) ----------

export function claimTexts(drugName: string, disease: string): { support: string; contrary: string } {
  return {
    support: `In people with ${disease}, ${drugName} improved a clinical outcome compared with a control or with baseline.`,
    contrary: `In people with ${disease}, ${drugName} did not improve a clinical outcome compared with a control or with baseline, worsened it, or caused harm that led to stopping it more often than with the control.`,
  }
}

const QUERY_NAME = /^[A-Za-z0-9 ,.'()/-]+$/
/** PubMed's Boolean operators are upper case: "and" or "not" in a name is a word, "AND" an operator. */
const QUERY_OPERATOR = /\b(AND|OR|NOT)\b/

/** Whether every parenthesis of a name closes, in order: an unbalanced one would change the query's grouping. */
function balanced(name: string): boolean {
  let depth = 0
  for (const ch of name) {
    if (ch === "(") depth++
    if (ch === ")" && --depth < 0) return false
  }
  return depth === 0
}

/**
 * A name PubMed's query can carry unquoted (Amendment 7): ASCII letters, digits and ` ,.'()/-` with balanced
 * parentheses, and no upper-case AND, OR or NOT word.
 */
export function pubmedNameAllowed(name: string): boolean {
  return QUERY_NAME.test(name) && !QUERY_OPERATOR.test(name) && balanced(name)
}

/**
 * The PubMed queries, names unquoted and untagged so automatic term mapping adds MeSH terms and synonyms (Amendment 7).
 * Throws DossierRunError("invalid", "query_refused: …") for a name pubmedNameAllowed refuses.
 */
export function pubmedQueries(drugName: string, diseaseName: string): { support: string; contrary: string } {
  if (!pubmedNameAllowed(drugName) || !pubmedNameAllowed(diseaseName)) throw new DossierRunError("invalid", "query_refused: a drug or disease name PubMed's query cannot carry")
  const both = `(${drugName}) AND (${diseaseName})`
  return {
    support: `${both} AND (clinical trial[pt] OR randomized controlled trial[pt] OR observational study[pt])`,
    contrary: `${both} AND (ineffective[tiab] OR "no significant"[tiab] OR "lack of efficacy"[tiab] OR failed[tiab] OR worsen*[tiab] OR "adverse event*"[tiab] OR contraindicat*[tiab] OR discontinu*[tiab] OR toxicity[tiab])`,
  }
}

/** Exa discovery queries, used only on a gap (010b). */
export function discoveryQueries(drugName: string, diseaseName: string): { support: string; contrary: string } {
  return { support: `${drugName} ${diseaseName} trial`, contrary: `${drugName} ${diseaseName} adverse effects` }
}

// ---------- pinned rules ----------

export const DOSSIER_VERDICT_RULES_V1 = {
  id: "heisenberg.dossier.verdict_rules.v1",
  first_match: true,
  rules: [
    {
      rule: 1,
      verdict: "set_aside",
      when: "an applicable confirmed contradiction, contradicting studies >= supporting studies (a study confirmed on both sides counts for neither), and the support search complete: completed, no pending support passage, no unread support record",
    },
    {
      rule: 2,
      verdict: "defer",
      when: "any source not completed (timeout, inaccessible, oversized, stopped, deadline, query_refused, licence_not_allowlisted, a failed step), any passage pending_review, rule 1 blocked by an incomplete support search, or, with no supporting study, an unread record",
    },
    { rule: 3, verdict: "investigate", when: ">= 1 independent supporting study" },
    { rule: 4, verdict: "abstain", when: "every source completed, no confirmed passage either way and no unread record (not_in_pmc, malformed_xml, identifier_conflict); else defer" },
  ],
  completed: "a search or trace that ended at its own cap is completed, with partial coverage: researched N of M records (N records read)",
  studies: "distinct study keys among confirmed reported_in edges; MATRIX, TxGNN and treatment overlap share graph lineage and count 0",
} as const

export const CONTRADICTION_ORDER_V1 = {
  id: "heisenberg.dossier.contradiction_order.v1",
  applicable: "a confirmed entails passage of the claim on a substantiating record, the claim naming the run's disease and the candidate's drug",
  order: ["a record with a ClinicalTrials.gov id in registry_ids", "publication type Randomized Controlled Trial", "publication type Clinical Trial", "any other record"],
  ties: "lowest study key, then lowest edge ordinal",
  applies_to: ["contradicts", "supports"],
} as const

export const NEXT_CHECK_V1 = {
  id: "heisenberg.dossier.next_check.v1",
  checks: {
    source_incomplete: "rerun the incomplete search (<source>) after its cause clears",
    pending_review: "confirm passages of <n> records (<m> without a proposal)",
    unread_records: "read the unread records yourself: PMID <pmids>",
    query_refused: "search PubMed by hand: the drug or disease name cannot be sent as a query",
    no_record: "a registry or publication record of this drug in this disease",
    registered_trial: "posted results or a publication of registered trial <nct>",
    contradiction: "an independent study of the same endpoint in this disease",
    support_only: "an independent study that could refute the supporting finding",
  },
} as const

export const DOSSIER_VERDICT_RULES_SHA256: string = sha256(canonicalJson(DOSSIER_VERDICT_RULES_V1))
export const CONTRADICTION_ORDER_SHA256: string = sha256(canonicalJson(CONTRADICTION_ORDER_V1))
export const NEXT_CHECK_SHA256: string = sha256(canonicalJson(NEXT_CHECK_V1))

// ---------- records ----------

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
const count = z.number().int().nonnegative()
const PinRecord = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("pinned"), value: z.string() }),
  z.strictObject({ state: z.enum(["not_reported", "not_applicable"]), reason: z.string() }),
])
/** Records found but not readable (Amendment 7): they keep a review from abstaining. */
export const UNREAD_REASONS = ["not_in_pmc", "malformed_xml", "identifier_conflict"] as const
const SourceSchema = z.strictObject({
  record_id: uuid.nullable(),
  state: z.string(),
  completed: z.boolean(),
  coverage: z.strictObject({ read: count.nullable(), total: count.nullable(), capped: z.boolean() }),
  unread: z.array(z.strictObject({ pmid: z.string(), reason: z.enum(UNREAD_REASONS) })),
})
const ClaimSchema = z.strictObject({
  text: z.string(),
  resolution: z.enum(["linked", "unresolved", "pending_review", "not_run"]),
  reason: z.string().nullable(),
  independent_studies: count.nullable(),
  unconfirmed_passages: count,
  unconfirmed_records: count,
  unconfirmed_records_unproposed: count,
  proposals_exploratory: count,
})
const VERDICTS = ["investigate", "defer", "set_aside", "abstain"] as const

export const DossierReviewV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  candidate: z.strictObject({ candidate_id: uuid, drug_ec_id: z.string(), drug_name: z.string(), form: PinRecord }),
  lead: z.strictObject({ proposed_effect: z.literal("unknown"), endpoint: PinRecord }),
  sources: z.strictObject({ trials: SourceSchema, support: SourceSchema, contrary: SourceSchema }),
  claims: z.strictObject({ support: ClaimSchema, contrary: ClaimSchema }),
  strongest: z.strictObject({ support: count.nullable(), contradiction: count.nullable(), none_reason: z.string().nullable() }),
  /** Study keys confirmed on both sides, shown beside support as "benefit and harm in the same study". */
  benefit_and_harm_same_study: z.array(z.string()),
  unknowns: z.array(z.strictObject({ kind: z.enum(["source_incomplete", "pending_review", "unread", "absent_link", "exposure"]), text: z.string() })),
  absent_links: z.array(z.strictObject({ node: z.enum(["target", "tissue"]), reason: z.string() })),
  next_check: z.strictObject({ key: z.enum(Object.keys(NEXT_CHECK_V1.checks) as [keyof typeof NEXT_CHECK_V1.checks]), text: z.string() }),
  proposal: z.strictObject({ verdict: z.enum(VERDICTS), rule: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]), reasons: z.array(z.string()) }),
  rules: z.strictObject({ verdict_sha256: z.string(), contradiction_sha256: z.string(), next_check_sha256: z.string() }),
  coverage: z.strictObject({ state: z.enum(["complete", "partial"]), reasons: z.array(z.string()) }),
  options_sha256: z.string(),
})
export type DossierReviewV1 = z.output<typeof DossierReviewV1Schema>
type Source = DossierReviewV1["sources"]["trials"]
type Claim = DossierReviewV1["claims"]["support"]

export const RELATION_KIND = {
  retrieved_for: "predicted",
  known_for: "curated",
  resembles: "predicted",
  registered_in: "observed",
  reported_in: "observed",
  same_study: "inferred",
} as const
export type Relation = keyof typeof RELATION_KIND
/** The pointer kinds each relation may end at; profile_field is a field of an analogue transfer (0017). */
const RELATION_POINTERS: Record<Relation, readonly string[]> = {
  retrieved_for: ["candidate_field", "overlap_field"],
  known_for: ["candidate_field", "profile_field"],
  resembles: ["profile_field"],
  registered_in: ["trial_field"],
  reported_in: ["literature_passage"],
  same_study: ["literature_passage"],
}
export const POINTER_KINDS = ["candidate_field", "overlap_field", "trial_field", "literature_passage", "evidence", "profile_field"] as const
export type PointerKind = (typeof POINTER_KINDS)[number]

const PathSchema = z.array(z.union([z.string(), z.number().int().nonnegative()]))
export const DossierEdgeV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  relation: z.enum(Object.keys(RELATION_KIND) as [Relation]),
  kind: z.enum(["predicted", "curated", "observed", "inferred"]),
  from: z.string().min(1),
  to: z.string().min(1),
  stance: z.enum(["supports", "contradicts", "none"]),
  exploratory: z.boolean(),
  pointer: z.strictObject({
    kind: z.enum(POINTER_KINDS),
    record_id: uuid,
    path: PathSchema.optional(),
    pmid: z.string().optional(),
    passage_index: count.optional(),
  }),
  /** The stored value at the pointer: a scalar, or a whole field (a card's donor_drugs, a row's known_basis). */
  value: z.json(),
  lineage: z.array(z.string().min(1)).min(1),
  rule: z.string().nullable(),
})
export type DossierEdgeV1 = z.output<typeof DossierEdgeV1Schema>

/** Why an edge breaks the relation table (kind, pointer, stance, rule), or null (I4: only reported_in takes a stance). */
export function edgeProblem(e: DossierEdgeV1): string | null {
  if (e.kind !== RELATION_KIND[e.relation]) return `kind ${e.kind} is not ${e.relation}'s`
  if (!RELATION_POINTERS[e.relation].includes(e.pointer.kind)) return `${e.relation} cannot point at ${e.pointer.kind}`
  const p = e.pointer
  const passage = p.kind === "literature_passage"
  const shaped = passage ? p.pmid !== undefined && p.passage_index !== undefined && p.path === undefined : p.path !== undefined && p.pmid === undefined && p.passage_index === undefined
  if (!shaped) return "a passage pointer has pmid and passage_index; any other has a path"
  if ((e.stance !== "none") !== (e.relation === "reported_in")) return "only reported_in takes a stance, and it always does"
  if (e.relation === "reported_in" && e.to !== (e.stance === "supports" ? "claim:support" : "claim:contrary")) return "a reported_in edge ends at its stance's claim"
  if ((e.rule !== null) !== (e.kind === "inferred")) return "an inferred edge names its rule; no other does"
  return null
}

// ---------- review ----------

export interface ReviewTrace {
  traceId: string
  trace: LiteratureTraceV1
}

export type SourceName = "trials" | "support" | "contrary"

export interface ReviewInput {
  candidate: SavedCandidate
  manifest: RunManifestV1
  overlap: SavedOverlapRecord | null
  trialSearch: { searchId: string; search: TrialSearchV1 } | null
  traces: { support: ReviewTrace | null; contrary: ReviewTrace | null }
  options: DossierOptions
  /** Why a missing source was not requested (a halt word, `deadline`, `failed: <step id>`), for all or per source; default `not_run`. */
  notRequested?: string | Partial<Record<SourceName, string>>
  /** The candidate's newest analogue transfer (010c3), whose card the review draws known_for and resembles edges from. */
  transfer?: ReviewTransfer | null
}

/**
 * The fields of a stored analogue transfer (lib/analogue-transfer.ts TransferV1) a donor review draws edges from; the
 * transfer is re-hashed and parsed by its reader before it gets here.
 */
export interface ReviewTransfer {
  transferId: string
  transfer: {
    profile: { profile_id: string; comparison_sha256: string }
    card: { disease: { omim_id: string }; donor_drugs: unknown; resemblance: unknown }
    drug: { drug_ec_id: string; candidate_id: string | null } | null
  }
}

const SOURCES: readonly SourceName[] = ["trials", "support", "contrary"]
const NOT_REQUESTED_DEFAULT = "not_run"
const QUERY_REFUSED = "query_refused"
const FORM: Pin = { state: "not_reported", reason: "the candidate table names the curated drug, not a salt, prodrug or formulation" }
const ENDPOINT: Pin = { state: "not_reported", reason: "no confirmed passage names an endpoint" }
const ABSENT_LINKS: DossierReviewV1["absent_links"] = [
  { node: "target", reason: "no_source: mechanism is 011" },
  { node: "tissue", reason: "no_source: exposure and tissue are 012" },
]
const NO_CONTRADICTION = "no contrary evidence found in the searches below: not evidence of safety"
const NO_COVERAGE = { read: null, total: null, capped: false }
const OWN_CAPS = new Set(["page_cap", "study_cap"])
/** A record's own-cap reasons: partial coverage, never unread (D6). */
const OWN_RECORD_CAPS = new Set(["trace_cap", "passage_cap", "lineage_cap"])
const byPmid = (a: string, b: string) => Number(a) - Number(b)

/** A trial search's state: completed when it matched, or ended only at its own page or study cap (010c Coverage). */
function trialSource(t: ReviewInput["trialSearch"], stop: string): Source {
  if (t === null) return { record_id: null, state: `not_requested: ${stop}`, completed: false, coverage: NO_COVERAGE, unread: [] }
  const { outcome, requests } = t.search
  const unread = requests.filter((r) => r.kind !== "version" && r.state !== "fetched")
  const capped = unread.some((r) => r.state === "not_requested" && OWN_CAPS.has(r.reason ?? ""))
  const ownCap = unread.length > 0 && unread.every((r) => r.state === "not_requested" && OWN_CAPS.has(r.reason ?? ""))
  const completed = outcome.state === "matches" || outcome.state === "zero_matches" || (outcome.state === "incomplete" && ownCap)
  return { record_id: t.searchId, state: outcome.state, completed, coverage: { read: outcome.ids_fetched, total: outcome.total_count, capped }, unread: [] }
}

/**
 * A trace's state: completed unless a request or the discovery failed, timed out or stopped, or a record is unavailable
 * for its licence or a failed or stopped request (contract failure case 3). The trace's own caps (records_max, its byte
 * budget, passage and trace caps) are partial coverage. Records found but not readable are `unread` (Amendment 7);
 * other unavailable records (after the cutoff) are counted only. The state names the first cause.
 */
function traceSource(t: ReviewTrace | null, stop: string, refused: boolean): Source {
  if (t === null) return { record_id: null, state: refused ? QUERY_REFUSED : `not_requested: ${stop}`, completed: false, coverage: NO_COVERAGE, unread: [] }
  const { search, requests, discovery, records } = t.trace
  const failed = requests.some((r) => r.state === "timeout" || r.state === "inaccessible" || r.state === "oversized" || (r.state === "not_requested" && r.reason !== "bytes_cap"))
  const discoveryFailed = discovery.state === "failed" || (discovery.state === "not_run" && discovery.reason !== "discover_not_injected" && discovery.reason !== "bytes_cap")
  const searched = search.state === "matches" || search.state === "zero_matches" || search.state === "incomplete"
  const ownCap = (r: RecordV1) => OWN_RECORD_CAPS.has(r.reason ?? "") || (r.reason === "not_requested" && (r.detail === "record_cap" || r.detail === "bytes_cap"))
  const count = (reason: string) => records.filter((r) => r.reason === reason && !ownCap(r)).length
  const stopped = (["licence_not_allowlisted", "fetch_failed", "not_requested"] as const).map((reason) => ({ reason, n: count(reason) })).filter((x) => x.n > 0)
  const capped = search.state === "incomplete" || requests.some((r) => r.reason === "bytes_cap") || records.some(ownCap)
  const completed = searched && !failed && !discoveryFailed && stopped.length === 0
  const state = !searched || failed || discoveryFailed || stopped.length === 0 ? search.state : `${stopped[0].reason}: ${stopped[0].n} records`
  const unread = records.flatMap((r) => {
    const reason = UNREAD_REASONS.find((u) => u === r.reason)
    return r.state === "unavailable" && reason !== undefined && !excluded(r) ? [{ pmid: r.pmid, reason }] : []
  })
  const read = records.filter((r) => r.state === "available").length
  return { record_id: t.traceId, state, completed, coverage: { read, total: search.count, capped }, unread }
}

/** Passages of available, non-excluded records with no confirmation; the records holding them, and those without a proposal. */
function unconfirmed(trace: LiteratureTraceV1): { passages: number; records: number; unproposed: number } {
  const confirmed = new Set(trace.confirmations.map((c) => `${c.pmid}:${c.passage_index}`))
  const proposed = new Set(trace.proposals.filter((p) => p.verdicts !== null).map((p) => p.pmid))
  const out = { passages: 0, records: 0, unproposed: 0 }
  for (const r of trace.records) {
    if (r.state !== "available" || excluded(r)) continue
    const n = r.passages.filter((p) => !confirmed.has(`${r.pmid}:${p.index}`)).length
    out.passages += n
    if (n > 0) out.records++
    if (n > 0 && !proposed.has(r.pmid)) out.unproposed++
  }
  return out
}

/** Distinct study keys among reported_in edges of one stance (I3: studies, never edges or sources). */
function studyKeys(edges: readonly DossierEdgeV1[], stance: "supports" | "contradicts"): Set<string> {
  return new Set(edges.filter((e) => e.relation === "reported_in" && e.stance === stance).map((e) => e.lineage[0]))
}

/** Supporting and contradicting study keys, and the keys confirmed on both sides (benefit and harm in the same study). */
function sides(edges: readonly DossierEdgeV1[]): { support: Set<string>; contra: Set<string>; both: string[] } {
  const support = studyKeys(edges, "supports")
  const contra = studyKeys(edges, "contradicts")
  return { support, contra, both: [...support].filter((k) => contra.has(k)).sort() }
}

/** Independent supporting studies: distinct study keys among confirmed supporting records; retrieval edges count 0. */
export function independentSupport(edges: readonly DossierEdgeV1[]): number {
  return studyKeys(edges, "supports").size
}

/** The claim as the review shows it: the trace's resolution, its studies counted from the drawn edges. */
function claimOf(text: string, t: ReviewTrace | null, edges: DossierEdgeV1[], stance: "supports" | "contradicts", missing: string): Claim {
  if (t === null) {
    return { text, resolution: "not_run", reason: missing, independent_studies: null, unconfirmed_passages: 0, unconfirmed_records: 0, unconfirmed_records_unproposed: 0, proposals_exploratory: 0 }
  }
  const r = t.trace.resolution
  const pending = unconfirmed(t.trace)
  return {
    text,
    resolution: r.state,
    reason: r.reason,
    independent_studies: r.state === "linked" ? studyKeys(edges, stance).size : null,
    unconfirmed_passages: pending.passages,
    unconfirmed_records: pending.records,
    unconfirmed_records_unproposed: pending.unproposed,
    proposals_exploratory: t.trace.proposals.filter((p) => p.verdicts !== null).length,
  }
}

// ---------- edges ----------

const drugNode = (drugEcId: string) => `drug:${drugEcId}`
const donorNode = (omimId: string) => `donor:${omimId}`
const diseaseNode = (mondoId: string) => `disease:${mondoId}`

/** MATRIX, TxGNN (scored, exploratory) and treatment-overlap ranks: retrieval reasons sharing graph lineage. */
function retrievalEdges(input: ReviewInput, mondoId: string): DossierEdgeV1[] {
  const { candidate, manifest, overlap } = input
  // A transfer donor review: the borrowed drug is known for the donor disease (curated), not retrieved for it.
  if (candidate.list === "known_controls") {
    const edge: DossierEdgeV1 = {
      schema_version: SCHEMA_VERSION,
      relation: "known_for",
      kind: "curated",
      from: drugNode(candidate.row.drug_ec_id),
      to: diseaseNode(mondoId),
      stance: "none",
      exploratory: false,
      pointer: { kind: "candidate_field", record_id: candidate.candidateId, path: ["known_basis"] },
      value: candidate.row.known_basis,
      lineage: [`matrix:${manifest.envelope.matrix.snapshot_id}`],
      rule: null,
    }
    return [edge]
  }
  const row = candidate.row
  const base = { schema_version: SCHEMA_VERSION, relation: "retrieved_for", kind: "predicted", from: drugNode(row.drug_ec_id), to: diseaseNode(mondoId), stance: "none", rule: null } as const
  const field = (path: string[], value: number, exploratory: boolean, lineage: string): DossierEdgeV1 => ({
    ...base,
    exploratory,
    pointer: { kind: "candidate_field", record_id: candidate.candidateId, path },
    value,
    lineage: [lineage],
  })
  const edges: DossierEdgeV1[] = []
  if (row.matrix?.rank_among_candidates != null) edges.push(field(["matrix", "rank_among_candidates"], row.matrix.rank_among_candidates, false, `matrix:${manifest.envelope.matrix.snapshot_id}`))
  if (row.txgnn_status === "scored" && row.txgnn?.rank_among_candidates != null) edges.push(field(["txgnn", "rank_among_candidates"], row.txgnn.rank_among_candidates, true, "primekg"))
  const k = overlap === null ? -1 : overlap.record.result.rows.findIndex((r) => r.drug_ec_id === row.drug_ec_id)
  if (overlap !== null && k !== -1) {
    const pointer = { kind: "overlap_field" as const, record_id: overlap.id, path: ["result", "rows", k, "rank"] }
    edges.push({ ...base, exploratory: false, pointer, value: overlap.record.result.rows[k].rank, lineage: [`matrix:${overlap.record.result.snapshot.matrix_revision}`] })
  }
  return edges
}

/** The transfer's two card edges: the drug known for the donor disease (curated) and the profile resembling it (predicted). */
function transferEdges(t: ReviewTransfer | null, candidate: SavedCandidate): DossierEdgeV1[] {
  if (t === null) return []
  const { profile, card, drug } = t.transfer
  // The transfer is read only by its candidate (refreshReview's read selects it by candidate_id; the FK ties it to the run).
  assert(
    candidate.list === "known_controls" && drug?.candidate_id === candidate.candidateId && drug.drug_ec_id === candidate.row.drug_ec_id,
    "transferEdges: not a transfer of this candidate's known_controls row"
  )
  const donor = donorNode(card.disease.omim_id)
  const comparison = `profile_comparison:${profile.comparison_sha256}`
  // The card's donor drugs are MATRIX known-positive labels (via treatment overlap): that lineage too.
  const lineage = { known_for: [comparison, `matrix:${candidate.manifest.envelope.matrix.snapshot_id}`], resembles: [comparison] }
  const edge = (relation: "known_for" | "resembles", from: string, name: "donor_drugs" | "resemblance", value: unknown): DossierEdgeV1 => ({
    schema_version: SCHEMA_VERSION,
    relation,
    kind: RELATION_KIND[relation],
    from,
    to: donor,
    stance: "none",
    exploratory: false,
    pointer: { kind: "profile_field", record_id: t.transferId, path: ["card", name] },
    // Our own stored JSON (the transfer's card, copied from the recorded comparison): a JSON value by construction.
    value: value as DossierEdgeV1["value"],
    lineage: lineage[relation],
    rule: null,
  })
  return [edge("known_for", drugNode(drug.drug_ec_id), "donor_drugs", card.donor_drugs), edge("resembles", `profile:${profile.profile_id}`, "resemblance", card.resemblance)]
}

/** A registered_in edge per study whose intervention matched the drug: registration, never efficacy (stance none). */
function trialEdges(t: ReviewInput["trialSearch"], from: string): DossierEdgeV1[] {
  if (t === null) return []
  return t.search.studies.flatMap((s, i) => {
    if (s.intervention.state !== "matched" || s.intervention.matches.length === 0) return []
    const nct = String(s.nct_id.value)
    const path = ["studies", i, "intervention", "matches", 0, "name", "value"]
    const value = s.intervention.matches[0].name.value
    assert(typeof value === "string", "trialEdges: an intervention name is not a string")
    const edge: DossierEdgeV1 = {
      schema_version: SCHEMA_VERSION,
      relation: "registered_in",
      kind: "observed",
      from,
      to: `study:nct:${nct}`,
      stance: "none",
      exploratory: false,
      pointer: { kind: "trial_field", record_id: t.searchId, path },
      value,
      lineage: [`nct:${nct}`],
      rule: null,
    }
    return [edge]
  })
}

/** One reported_in edge per confirmed substantiating record, at its lowest confirmed entails passage, in PMID order (I4). */
function passageEdges(t: ReviewTrace | null, stance: "supports" | "contradicts"): DossierEdgeV1[] {
  if (t === null) return []
  const { records, studies, confirmations } = t.trace
  return records.flatMap((record) => {
    if (record.state !== "available" || excluded(record)) return []
    const entails = confirmations.filter((c) => c.pmid === record.pmid && c.verdict === "entails").map((c) => c.passage_index)
    if (entails.length === 0) return []
    const index = Math.min(...entails)
    const passage = record.passages.find((p) => p.index === index)
    const key = studies.find((st) => st.pmids.includes(record.pmid))?.study_key
    assert(passage !== undefined && key !== undefined, "passageEdges: a confirmed passage without its passage or study")
    const edge: DossierEdgeV1 = {
      schema_version: SCHEMA_VERSION,
      relation: "reported_in",
      kind: "observed",
      from: `study:${key}`,
      to: stance === "supports" ? "claim:support" : "claim:contrary",
      stance,
      exploratory: false,
      pointer: { kind: "literature_passage", record_id: t.traceId, pmid: record.pmid, passage_index: index },
      value: passage.sha256,
      lineage: [key],
      rule: null,
    }
    return [edge]
  })
}

/** CONTRADICTION_ORDER_V1's rank of a record: an NCT id first, then RCT, Clinical Trial, other. */
function recordRank(r: RecordV1): number {
  if (r.lineage.registry_ids.length > 0) return 0
  const types = r.status.publication_types
  return types.includes("Randomized Controlled Trial") ? 1 : types.includes("Clinical Trial") ? 2 : 3
}

/** The ordinal of the strongest edge of a stance (CONTRADICTION_ORDER_V1), or null. */
function strongest(edges: DossierEdgeV1[], stance: "supports" | "contradicts", t: ReviewTrace | null): number | null {
  let best: { rank: number; key: string; ordinal: number } | null = null
  for (const [ordinal, e] of edges.entries()) {
    if (e.relation !== "reported_in" || e.stance !== stance || t === null) continue
    const record = t.trace.records.find((r) => r.pmid === e.pointer.pmid)
    assert(record !== undefined, "strongest: an edge's record is not in its trace")
    const cand = { rank: recordRank(record), key: e.lineage[0], ordinal }
    if (best === null || cand.rank < best.rank || (cand.rank === best.rank && cand.key < best.key)) best = cand
  }
  return best?.ordinal ?? null
}

// ---------- verdict ----------

type VerdictInput = Pick<DossierReviewV1, "sources" | "claims">

/** The unread records of the literature sources, one per PMID (the support trace's reason first), in PMID order. */
function unreadRecords(sources: DossierReviewV1["sources"]): { pmid: string; reason: (typeof UNREAD_REASONS)[number] }[] {
  const byPmidMap = new Map<string, (typeof UNREAD_REASONS)[number]>()
  for (const u of [...sources.support.unread, ...sources.contrary.unread]) if (!byPmidMap.has(u.pmid)) byPmidMap.set(u.pmid, u.reason)
  return [...byPmidMap.entries()].sort(([a], [b]) => byPmid(a, b)).map(([pmid, reason]) => ({ pmid, reason }))
}

/** "unread: n records (not_in_pmc a, …)", or null. */
function unreadReason(sources: DossierReviewV1["sources"]): string | null {
  const unread = unreadRecords(sources)
  if (unread.length === 0) return null
  const parts = UNREAD_REASONS.map((reason) => ({ reason, n: unread.filter((u) => u.reason === reason).length })).filter((x) => x.n > 0)
  return `unread: ${unread.length} records (${parts.map((x) => `${x.reason} ${x.n}`).join(", ")})`
}

/**
 * DOSSIER_VERDICT_RULES_V1, first match: from the review's sources and claims and the drawn edges only (never a
 * proposal). A study confirmed on both sides counts for neither side in rule 1; rule 1 also needs the support search
 * complete, else the review defers.
 */
export function proposeVerdict(review: VerdictInput, edges: readonly DossierEdgeV1[]): DossierReviewV1["proposal"] {
  const { support, contra, both } = sides(edges)
  const c = contra.size - both.length
  const s = support.size - both.length
  const sup = review.sources.support
  const supportComplete = sup.completed && review.claims.support.unconfirmed_passages === 0 && sup.unread.length === 0
  const contradicted = c > 0 && c >= s
  const neither = both.length > 0 ? [`${both.length} studies with benefit and harm counted for neither side`] : []
  if (contradicted && supportComplete) return { verdict: "set_aside", rule: 1, reasons: [`${c} contradicting studies >= ${s} supporting studies`, ...neither] }
  const unread = unreadReason(review.sources)
  const deferred = SOURCES.filter((n) => !review.sources[n].completed).map((n) => `source_incomplete: ${n} (${review.sources[n].state})`)
  const pending = review.claims.support.unconfirmed_passages + review.claims.contrary.unconfirmed_passages
  if (pending > 0) deferred.push(`pending_review: ${pending} passages`)
  if (contradicted) deferred.push("set_aside blocked: support not complete", ...(sup.unread.length > 0 && unread !== null ? [unread] : []))
  if (deferred.length > 0) return { verdict: "defer", rule: 2, reasons: deferred }
  if (support.size >= 1) {
    const sameStudy = both.length > 0 ? ` (${both.length} with benefit and harm in the same study)` : ""
    return { verdict: "investigate", rule: 3, reasons: [`${support.size} independent supporting studies${sameStudy}`, ...(contra.size > 0 ? [`${contra.size} contradicting studies`] : [])] }
  }
  if (unread !== null) return { verdict: "defer", rule: 2, reasons: [unread] }
  return { verdict: "abstain", rule: 4, reasons: ["every source completed and no confirmed passage either way"] }
}

/** NEXT_CHECK_V1, keyed by the rule that fired or the decisive gap. */
function nextCheck(proposal: DossierReviewV1["proposal"], review: VerdictInput, edges: readonly DossierEdgeV1[]): DossierReviewV1["next_check"] {
  const checks = NEXT_CHECK_V1.checks
  const contradicted = studyKeys(edges, "contradicts").size > 0
  if (proposal.rule === 1 || (proposal.rule === 3 && contradicted)) return { key: "contradiction", text: checks.contradiction }
  if (proposal.rule === 3) return { key: "support_only", text: checks.support_only }
  if (proposal.rule === 4) {
    const ncts = edges.filter((e) => e.relation === "registered_in").map((e) => e.to.slice("study:nct:".length)).sort()
    return ncts.length > 0 ? { key: "registered_trial", text: checks.registered_trial.replace("<nct>", ncts[0]) } : { key: "no_record", text: checks.no_record }
  }
  // A refused name never clears by itself: the search by hand comes first.
  if (SOURCES.some((n) => review.sources[n].state === QUERY_REFUSED)) return { key: "query_refused", text: checks.query_refused }
  const source = SOURCES.find((n) => !review.sources[n].completed)
  if (source !== undefined) return { key: "source_incomplete", text: checks.source_incomplete.replace("<source>", source) }
  const { support, contrary } = review.claims
  const n = support.unconfirmed_records + contrary.unconfirmed_records
  if (n > 0) {
    const m = support.unconfirmed_records_unproposed + contrary.unconfirmed_records_unproposed
    return { key: "pending_review", text: checks.pending_review.replace("<n>", String(n)).replace("<m>", String(m)) }
  }
  const unread = unreadRecords(review.sources)
  assert(unread.length > 0, "nextCheck: a deferral with no incomplete source, pending passage or unread record")
  return { key: "unread_records", text: checks.unread_records.replace("<pmids>", unread.map((u) => u.pmid).join(", ")) }
}

/** The review's unknowns and coverage reasons, from its sources and claims. */
function gaps(sources: DossierReviewV1["sources"], claims: DossierReviewV1["claims"]) {
  const unknowns: DossierReviewV1["unknowns"] = []
  const reasons: string[] = []
  for (const name of SOURCES) {
    const s = sources[name]
    if (!s.completed) {
      unknowns.push({ kind: "source_incomplete", text: `${name}: ${s.state}` })
      reasons.push(`${name}: ${s.state}`)
    } else if (s.coverage.capped) reasons.push(`${name}: researched ${s.coverage.read ?? 0} of ${s.coverage.total ?? "?"} records`)
    if (s.unread.length > 0) reasons.push(`${name}: unread ${s.unread.length} records`)
    for (const u of s.unread) unknowns.push({ kind: "unread", text: `${name}: PMID ${u.pmid} ${u.reason}` })
  }
  for (const name of ["support", "contrary"] as const) {
    const n = claims[name].unconfirmed_passages
    if (n > 0) unknowns.push({ kind: "pending_review", text: `${name} claim: ${n} passages await a human confirmation` })
  }
  for (const a of ABSENT_LINKS) unknowns.push({ kind: "absent_link", text: `${a.node}: ${a.reason}` })
  unknowns.push({ kind: "exposure", text: "exposure of the target tissue to the drug is not assessed: 012" })
  return { unknowns, coverage: { state: reasons.length === 0 ? ("complete" as const) : ("partial" as const), reasons } }
}

/** Why no contradiction is shown: "none found" only when the contrary search is complete; otherwise what is missing. */
function noneReason(contrary: Source, claim: Claim): string {
  const parts = [
    ...(contrary.completed ? [] : [`contrary search ${contrary.state}`]),
    ...(claim.unconfirmed_passages > 0 ? [`${claim.unconfirmed_passages} contrary passages await confirmation`] : []),
    ...(contrary.unread.length > 0 ? [`${contrary.unread.length} contrary records unread`] : []),
  ]
  return parts.length === 0 ? NO_CONTRADICTION : `no confirmed contradiction, but: ${parts.join("; ")}`
}

/** Refuses a trace that is not this review's claim: the pinned text, the run's disease, the candidate's drug. */
function checkTrace(t: ReviewTrace | null, text: string, input: ReviewInput, where: string): void {
  if (t === null) return
  const { claim } = t.trace
  const disease = input.manifest.envelope.disease
  const ok = claim.text === text && claim.subject.relation === "candidate" && claim.subject.drug_name === input.candidate.row.drug_name && claim.disease.mondo_id === disease?.mondo_id
  if (!ok) throw new DossierRunError("invalid", `traces.${where}: not the pinned ${where} claim of this candidate in this disease`)
}

/** The word each missing source records. */
function missingWords(notRequested: ReviewInput["notRequested"]): Record<SourceName, string> {
  const all = typeof notRequested === "string" ? notRequested : NOT_REQUESTED_DEFAULT
  const own = typeof notRequested === "object" ? notRequested : {}
  return { trials: own.trials ?? all, support: own.support ?? all, contrary: own.contrary ?? all }
}

/**
 * One candidate's review and its edges, from its stored records only (pure). Every edge it can draw fits
 * edges_per_candidate_max (checkDossierOptions), so none is cut. Throws DossierRunError("invalid") for records of another
 * candidate or claim.
 */
export function buildReview(input: ReviewInput): { review: DossierReviewV1; edges: DossierEdgeV1[] } {
  const { candidate, manifest, traces, options } = input
  const disease = manifest.envelope.disease
  const drugName = candidate.row.drug_name
  if (disease === null || drugName === null) throw new DossierRunError("invalid", "candidate: no disease or drug name to review")
  if (candidate.manifest.result_sha256 !== manifest.result_sha256) throw new DossierRunError("invalid", "candidate: not of this manifest")
  const texts = claimTexts(drugName, disease.name)
  checkTrace(traces.support, texts.support, input, "support")
  checkTrace(traces.contrary, texts.contrary, input, "contrary")
  const stop = missingWords(input.notRequested)
  const refused = !pubmedNameAllowed(drugName) || !pubmedNameAllowed(disease.name)
  const transfer = transferEdges(input.transfer ?? null, candidate)
  const edges = [...retrievalEdges(input, disease.mondo_id), ...transfer, ...trialEdges(input.trialSearch, drugNode(candidate.row.drug_ec_id)), ...passageEdges(traces.support, "supports"), ...passageEdges(traces.contrary, "contradicts")]
  assert(edges.length <= options.edges_per_candidate_max, `buildReview: ${edges.length} edges exceed edges_per_candidate_max`)
  const sources = { trials: trialSource(input.trialSearch, stop.trials), support: traceSource(traces.support, stop.support, refused), contrary: traceSource(traces.contrary, stop.contrary, refused) }
  const missing = (name: "support" | "contrary") => (refused ? QUERY_REFUSED : `not_requested: ${stop[name]}`)
  const claims = { support: claimOf(texts.support, traces.support, edges, "supports", missing("support")), contrary: claimOf(texts.contrary, traces.contrary, edges, "contradicts", missing("contrary")) }
  const { unknowns, coverage } = gaps(sources, claims)
  const proposal = proposeVerdict({ sources, claims }, edges)
  const contradiction = strongest(edges, "contradicts", traces.contrary)
  const review: DossierReviewV1 = {
    schema_version: SCHEMA_VERSION,
    candidate: { candidate_id: candidate.candidateId, drug_ec_id: candidate.row.drug_ec_id, drug_name: drugName, form: FORM },
    lead: { proposed_effect: "unknown", endpoint: ENDPOINT },
    sources,
    claims,
    strongest: { support: strongest(edges, "supports", traces.support), contradiction, none_reason: contradiction === null ? noneReason(sources.contrary, claims.contrary) : null },
    benefit_and_harm_same_study: sides(edges).both,
    unknowns,
    absent_links: ABSENT_LINKS,
    next_check: nextCheck(proposal, { sources, claims }, edges),
    proposal,
    rules: { verdict_sha256: DOSSIER_VERDICT_RULES_SHA256, contradiction_sha256: CONTRADICTION_ORDER_SHA256, next_check_sha256: NEXT_CHECK_SHA256 },
    coverage,
    options_sha256: sha256(canonicalJson(options)),
  }
  return { review, edges }
}

/**
 * Why a review and its edges break a rule the read re-derives, or null: each edge against the relation table, one
 * reported_in edge per record, the proposal re-derived by proposeVerdict, each claim's studies and the benefit-and-harm
 * keys re-derived from the edges, the pinned rules' hashes.
 */
export function reviewProblem(review: DossierReviewV1, edges: readonly DossierEdgeV1[]): string | null {
  if (edges.length > DOSSIER_EDGES_PER_CANDIDATE_MAX) return `edges: ${edges.length} > ${DOSSIER_EDGES_PER_CANDIDATE_MAX}`
  for (const [n, e] of edges.entries()) {
    const problem = edgeProblem(e)
    if (problem !== null) return `edges[${n}]: ${problem}`
  }
  const passages = edges.filter((e) => e.relation === "reported_in").map((e) => `${e.pointer.record_id}:${e.pointer.pmid}`)
  if (new Set(passages).size !== passages.length) return "edges: more than one reported_in edge for a record"
  const { rules } = review
  if (rules.verdict_sha256 !== DOSSIER_VERDICT_RULES_SHA256 || rules.contradiction_sha256 !== CONTRADICTION_ORDER_SHA256 || rules.next_check_sha256 !== NEXT_CHECK_SHA256) {
    return "rules: not the pinned rules' sha256"
  }
  for (const [name, stance] of [["support", "supports"], ["contrary", "contradicts"]] as const) {
    const c = review.claims[name]
    if (c.independent_studies !== (c.resolution === "linked" ? studyKeys(edges, stance).size : null)) return `claims.${name}.independent_studies: not re-derived from the edges`
  }
  if (canonicalJson(review.benefit_and_harm_same_study) !== canonicalJson(sides(edges).both)) return "benefit_and_harm_same_study: not re-derived from the edges"
  if (canonicalJson(proposeVerdict(review, edges)) !== canonicalJson(review.proposal)) return "proposal: not proposeVerdict's"
  for (const at of [review.strongest.support, review.strongest.contradiction]) if (at !== null && at >= edges.length) return "strongest: not an edge ordinal"
  return null
}
