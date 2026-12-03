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
