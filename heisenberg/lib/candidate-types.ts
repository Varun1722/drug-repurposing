// The candidate table as the Python service sends it (services/stage1/src/stage1/combine.py,
// `CombinedResult`). These are the wire names, snake_case and unrenamed, on purpose: the Python
// function is the scientific reference, and a table that comes back through the adapter must be
// the same object `json.loads(to_json(result))` gives, so nothing here is renamed or reshaped.
//
// Scores of different models are never fused: each model keeps its own block, and a missing score
// is null, never zero.

export interface DiseaseMatch {
  mondo_id: string
  name: string
  match_type: string
  matched_text: string
  in_matrix_filter: boolean
  prevalence_world: string | null
}

export interface MatrixSide {
  score_variant: string
  score: number
  rank_in_disease: number
  /** 100 = top, over the drugs MATRIX scored for this disease in the pinned file. */
  percentile: number
  rank_among_candidates: number | null
  known_flags: Record<string, boolean>
  trial_flags: Record<string, boolean>
}

export interface TxgnnSide {
  txgnn_name: string
  drugbank_id: string
  indication: number
  contraindication: number | null
  rank_native: number
  rank_eligible: number
  /** 100 = top, over every compound TxGNN scored (experimental ones too): not comparable to MATRIX's. */
  percentile: number
  rank_among_candidates: number | null
  known_indication: boolean
}

export interface CombinedRow {
  drug_ec_id: string
  drug_name: string | null
  drug_curie: string | null
  drugbank_id: string | null
  n_models: number
  matrix: MatrixSide | null
  matrix_status: "scored" | "trained_label" | "no_score"
  matrix_label: "known_positive" | "known_negative" | null
  txgnn: TxgnnSide | null
  txgnn_status: "scored" | "null_score" | "no_score" | "not_available"
  txgnn_reason: string | null
  eligible: boolean
  eligibility_reason: string | null
  already_known: boolean
  known_basis: string[]
  excluded_reason: string | null
}

export interface Counts {
  total: number
  both: number
  matrix_only: number
  txgnn_only: number
}

export interface CombinedResult {
  query: string
  /** The science's answer. A disease nobody scores is `not_covered`, a finished job, not a failure. */
  status: "ok" | "choose" | "unresolved" | "not_covered"
  disease: DiseaseMatch | null
  choices: DiseaseMatch[]
  matrix: {
    status: "ok" | "not_covered" | "not_checked"
    score_variant: string
    snapshot_id: string
    reference_revisions: Record<string, string>
    n_scored_drugs: number
    n_unscored_known_positive: number
    n_unscored_known_negative: number
  }
  txgnn: {
    /** `not_in_frozen_table` is an answer (MATRIX-only table), not an error. */
    status: "ok" | "not_in_txgnn_graph" | "not_in_frozen_table" | "not_run"
    source: {
      table_id: string
      checkpoint_id: string
      checkpoint_status: string
      clean_temporal_comparison: string
    } | null
    node: {
      node_id: string
      node_name: string
      merged: boolean
      member_mondo_ids: string[]
      subtype_resolvable: boolean
      note: string | null
    } | null
    evidence: {
      known_indications: number
      known_in_training_graph: number
      borrow_weight: number
      low_confidence: boolean
      low_confidence_reasons: string[]
    } | null
    n_native_scored: number
    n_not_on_curated_list: number
  } | null
  primekg_group: { node_id: string; node_name: string; member_mondo_ids: string[] } | null
  coverage: {
    candidates: Counts
    known_controls: Counts
    n_excluded: number
    n_txgnn_withheld: number
    txgnn_only_matrix_labels: Record<string, number>
  } | null
  candidates: CombinedRow[]
  known_controls: CombinedRow[]
  excluded: CombinedRow[]
  txgnn_withheld: Array<{
    drug_id: string
    drug_name: string
    rank_native: number | null
    reason: string
    indication: number | null
  }>
  unscored_known: Array<{
    drug_curie: string
    drug_ec_id: string | null
    drug_name: string | null
    label: "known_positive" | "known_negative"
  }>
}

// ---------- 007d: known-treatment overlap (services/stage1/src/stage1/treatment_overlap.py) ----------
// A separate retrieval source, never a field of CombinedResult: drugs ranked by the Jaccard overlap
// of the disease's known drugs (pinned MATRIX snapshot) with each donor disease's, summed over the
// donors that know each drug. Its own rank and population; not fused, not an independent check.

export interface OverlapGroup {
  group_id: string
  basis: "primekg_node" | "mondo_id"
  member_mondo_ids: string[]
}

export interface OverlapSnapshot {
  matrix_revision: string
  matrix_last_modified: string
  drug_list_revision: string
  disease_list_revision: string
  nodes_sha256: string
}

export interface OverlapSettings {
  top_k: number
  top_k_max: 100
  score_decimals: 9
  similarity: "jaccard"
  donor_exclusions: ["self_group"]
  tie_break: "score_desc_then_drug_ec_id_asc"
  /** PrimeKG indications are not consulted: controls are the snapshot's known positives only. */
  controls_basis: "matrix_snapshot_known_positives"
}

export interface OverlapKnowledge {
  n_pairs: number
  n_from_labels: number
  n_from_flags: number
  n_dropped_not_live: number
}

/** The source's native population: live drugs minus the controls is its universe. */
export interface OverlapPopulation {
  n_live: number
  n_controls: number
  n_universe: number
  n_supported: number
  /** Universe drugs no donor knows: counted, never returned, never scored. */
  n_unsupported: number
  n_returned: number
  /** Universe drugs (not only returned rows) MATRIX holds as a trained negative for some member. */
  n_trained_negative: number
}

/** Coverage of the common eligible pool (the comparator's `ranking_pool`), as counts. */
export interface OverlapPoolCoverage {
  n_pool: number
  n_supported: number
  n_unsupported: number
  n_controls: number
}

export interface OverlapDonor {
  group_id: string
  /** MATRIX targets are not all MONDO ids; donors from other vocabularies are kept, as the comparator keeps them. */
  basis: "primekg_node" | "mondo_id" | "other_vocabulary"
  /** Null when neither PrimeKG nor the pinned disease list names the group. */
  name: string | null
  n_known: number
  n_shared: number
  /** n_shared / (n_controls + n_known - n_shared), unrounded. */
  jaccard: number
}

export interface OverlapDrug {
  drug_ec_id: string
  drug_name: string | null
  drug_curie: string | null
  drugbank_id: string | null
}

export interface OverlapControl extends OverlapDrug {
  /** The group members MATRIX knows this drug for; sorted, never empty. */
  known_for_mondo_ids: string[]
}

export interface OverlapRow extends OverlapDrug {
  /** Sum of the donors' Jaccard, rounded to 9 decimals. */
  score: number
  rank: number
  /** The tie's span over every supported drug, not only the returned ones. */
  rank_lo: number
  rank_hi: number
  tied: boolean
  in_common_pool: boolean
  /** Group members MATRIX holds this drug as a trained negative for (not a known use, so still ranked); sorted. */
  trained_negative_for: string[]
  /** In the donors' order (jaccard desc, then group_id). */
  donor_group_ids: string[]
}

export interface TreatmentOverlapResult {
  schema_version: 1
  source: "treatment_overlap"
  query: string
  status: "ok" | "choose" | "unresolved" | "no_evidence"
  reason: null | "no_known_drug_for_the_disease" | "no_similar_disease" | "no_similar_disease_knows_another_drug"
  disease: DiseaseMatch | null
  choices: DiseaseMatch[]
  group: OverlapGroup | null
  snapshot: OverlapSnapshot
  settings: OverlapSettings
  knowledge: OverlapKnowledge
  population: OverlapPopulation | null
  common_pool: OverlapPoolCoverage | null
  n_donors: number | null
  /** Only the donors behind returned rows; jaccard desc, then group_id. */
  donors: OverlapDonor[]
  rows: OverlapRow[]
  /** The disease's known drugs, in drug_ec_id order. */
  controls: OverlapControl[]
}
