"""003b: one candidate table for a disease from MATRIX and TxGNN, side by side.

The join key is the curated drug (Every Cure id) and one MONDO disease. MATRIX already speaks in
those ids. TxGNN speaks in DrugBank ids and PrimeKG nodes, and 004b has already mapped it onto the
curated list, so this module only lines the two answers up. It reads `matrix_candidates` (003a) and
`txgnn_coverage` (004b) and does not score anything.

Rules the table keeps:
- Each model's score, ranks, percentile, flags and version stay in that model's own block. Nothing
  is averaged or fused (the two scales differ, and which fusion to use is slice 006's decision).
- A drug one model does not score is kept, with the reason that model has no score: `scored`,
  `trained_label` (MATRIX knew the pair as a training label, so it never scores it), `null_score`,
  `no_score` (with a reason code) or `not_available` (the model has no answer for the disease).
  Missing is never zero.
- Known controls stay in their own list. A drug is known if MATRIX flags it, MATRIX trained on it
  as a positive, or PrimeKG lists it as an indication for the disease, and `known_basis` says
  which. A drug can be a candidate in one model's view and known in the other's.
- A disease TxGNN does not cover (no node, not in the frozen table, or no frozen scores given)
  still gets the MATRIX table, and says so.
- The order of the rows is for display (more models first, then the better of the two ranks within
  the table). It is not a combined score.
"""

import argparse
import json
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import pandas as pd

from stage1.candidates import (
    ALL_ROWS,
    Candidate,
    LocalSources,
    PrimeKGGroup,
    UnscoredLabel,
    matrix_candidates,
)
from stage1.disease_lookup import DiseaseMatch
from stage1.txgnn_coverage import (
    Evidence,
    NodeInfo,
    OmittedRow,
    ScoreSource,
    TxgnnRow,
    txgnn_coverage,
)
from stage1.txgnn_scores import FrozenScores, load_frozen_scores

# Why a row has no TxGNN block when the disease itself has no TxGNN answer.
TXGNN_NOT_RUN = "not_run"


@dataclass(frozen=True)
class MatrixSide:
    score_variant: str  # which MATRIX score `score` and the ranks come from
    score: float
    rank_in_disease: int  # among every drug MATRIX scored for the disease (003a)
    # 100 = top. Computed here over the drugs MATRIX scored for this disease in the pinned file, so
    # it is not the shard's own `quantile_disease` (which uses a larger population).
    percentile: float
    rank_among_candidates: int | None  # among this table's candidates MATRIX scored; None else
    known_flags: dict[str, bool]
    trial_flags: dict[str, bool]


@dataclass(frozen=True)
class TxgnnSide:
    txgnn_name: str  # PrimeKG's name for the drug, so a wrong mapping is visible
    drugbank_id: str
    indication: float  # TxGNN's own score
    contraindication: float | None
    rank_native: int  # among every drug TxGNN scored for the node (experimental compounds too)
    rank_eligible: int  # among curated drugs with a score (004b)
    percentile: float  # 100 = top of TxGNN's own list, over `rank_native`'s population
    rank_among_candidates: int | None
    known_indication: bool  # PrimeKG lists this drug for the disease, in any split


@dataclass(frozen=True)
class CombinedRow:
    drug_ec_id: str
    drug_name: str | None
    drug_curie: str | None
    drugbank_id: str | None
    n_models: int  # how many models give the drug a score
    matrix: MatrixSide | None
    matrix_status: str  # scored | trained_label | no_score
    matrix_label: str | None  # known_positive | known_negative when MATRIX trained on the pair
    txgnn: TxgnnSide | None
    txgnn_status: str  # scored | null_score | no_score | not_available
    txgnn_reason: str | None  # a code when there is no TxGNN score
    eligible: bool
    eligibility_reason: str | None
    already_known: bool
    known_basis: list[str]  # which sources say the pair is known; empty for a candidate
    excluded_reason: str | None  # set only for rows in `excluded`


@dataclass(frozen=True)
class MatrixInfo:
    status: str  # ok | not_covered | not_checked (the disease did not resolve)
    score_variant: str
    snapshot_id: str  # the MATRIX revision the scores were fetched at
    reference_revisions: dict[str, str]
    n_scored_drugs: int
    n_unscored_known_positive: int
    n_unscored_known_negative: int


@dataclass(frozen=True)
class TxgnnInfo:
    status: str  # ok | not_in_txgnn_graph | not_in_frozen_table | not_run
    source: ScoreSource | None  # the frozen table and checkpoint behind the scores
    node: NodeInfo | None
    evidence: Evidence | None  # known indications, borrowing weight, low-confidence flag
    n_native_scored: int  # TxGNN's own list for the node, before the curated filter
    n_not_on_curated_list: int  # TxGNN rows dropped because the drug is not curated


@dataclass(frozen=True)
class Counts:
    total: int
    both: int
    matrix_only: int
    txgnn_only: int


@dataclass(frozen=True)
class JoinCoverage:
    candidates: Counts  # before `top_k` cuts the list
    known_controls: Counts
    n_excluded: int
    n_txgnn_withheld: int
    # Of the drugs only TxGNN scores (candidates and controls together), the ones MATRIX trained
    # on. It knows them but never scores a trained pair, so they are not "absent from MATRIX".
    txgnn_only_matrix_labels: dict[str, int]


@dataclass(frozen=True)
class CombinedResult:
    query: str
    status: str  # ok | choose | unresolved | not_covered
    disease: DiseaseMatch | None
    choices: list[DiseaseMatch]
    matrix: MatrixInfo
    txgnn: TxgnnInfo | None  # None until the disease is resolved
    primekg_group: PrimeKGGroup | None  # MATRIX is per MONDO id; TxGNN answers for the group
    coverage: JoinCoverage | None
    candidates: list[CombinedRow]  # eligible, not known, scored by at least one model
    known_controls: list[CombinedRow]  # known by any source, for sanity checks
    excluded: list[CombinedRow]  # not shown above, each with `excluded_reason`
    txgnn_withheld: list[OmittedRow]  # on the curated list but held back by 004b's rule
    unscored_known: list[UnscoredLabel]  # MATRIX training labels; they have no score


def _percentile(rank: int, population: int) -> float:
    """100 for the best drug on a model's list, falling toward 0 for the last."""
    return round(100 * (1 - (rank - 1) / population), 2)


def _counts(rows: list[CombinedRow]) -> Counts:
    both = sum(row.matrix is not None and row.txgnn is not None for row in rows)
    matrix_only = sum(row.matrix is not None and row.txgnn is None for row in rows)
    txgnn_only = sum(row.matrix is None and row.txgnn is not None for row in rows)
    return Counts(len(rows), both, matrix_only, txgnn_only)


def _known_basis(
    matrix: Candidate | None, label: str | None, txgnn: TxgnnRow | None, merged: bool
) -> list[str]:
    basis = [f"matrix:{flag}" for flag, on in (matrix.known_flags if matrix else {}).items() if on]
    if label == "known_positive":
        basis.append("matrix:trained_known_positive")
    if txgnn is not None and txgnn.known_indication:
        # PrimeKG's edge is for the node. On a merged node it may belong to a sibling disease.
        basis.append("primekg:indication_on_merged_node" if merged else "primekg:indication")
    return basis


def _row(
    ec_id: str,
    matrix: Candidate | None,
    txgnn: TxgnnRow | None,
    *,
    label: str | None,
    absent_reason: str | None,
    tx_status: str,
    drugs: pd.DataFrame,
    n_matrix: int,
    n_txgnn: int,
    merged: bool,
) -> CombinedRow:
    listed = ec_id in drugs.index
    matrix_side = None
    if matrix is not None:
        matrix_side = MatrixSide(
            score_variant=matrix.score_variant,
            score=matrix.score,
            rank_in_disease=matrix.rank_in_disease,
            percentile=_percentile(matrix.rank_in_disease, n_matrix),
            rank_among_candidates=None,
            known_flags=matrix.known_flags,
            trial_flags=matrix.trial_flags,
        )
    txgnn_side = None
    if txgnn is not None and txgnn.indication is not None:
        txgnn_side = TxgnnSide(
            txgnn_name=txgnn.txgnn_name,
            drugbank_id=txgnn.drugbank_id,
            indication=txgnn.indication,
            contraindication=txgnn.contraindication,
            rank_native=txgnn.rank_native,
            rank_eligible=txgnn.rank_eligible,
            percentile=_percentile(txgnn.rank_native, n_txgnn),
            rank_among_candidates=None,
            known_indication=txgnn.known_indication,
        )

    if txgnn_side is not None:
        txgnn_status, txgnn_reason = "scored", None
    elif txgnn is not None:
        txgnn_status, txgnn_reason = "null_score", "txgnn_score_is_null"
    elif tx_status != "ok":
        txgnn_status, txgnn_reason = "not_available", tx_status
    else:
        txgnn_status, txgnn_reason = "no_score", absent_reason

    if matrix_side is not None:
        matrix_status = "scored"
    elif label is not None:
        matrix_status = "trained_label"
    else:
        matrix_status = "no_score"

    basis = _known_basis(matrix, label, txgnn, merged)
    drug = drugs.loc[ec_id] if listed else None
    curie = None if drug is None or pd.isna(drug["translator_id"]) else drug["translator_id"]
    drugbank = matrix.drugbank_id if matrix else (txgnn.drugbank_id if txgnn else None)
    return CombinedRow(
        drug_ec_id=ec_id,
        drug_name=(matrix.drug_name if matrix else (txgnn.drug_name if txgnn else None)),
        drug_curie=matrix.drug_curie if matrix else curie,
        drugbank_id=drugbank,
        n_models=(matrix_side is not None) + (txgnn_side is not None),
        matrix=matrix_side,
        matrix_status=matrix_status,
        matrix_label=label,
        txgnn=txgnn_side,
        txgnn_status=txgnn_status,
        txgnn_reason=txgnn_reason,
        eligible=matrix.eligible if matrix else True,
        eligibility_reason=matrix.eligibility_reason if matrix else None,
        already_known=bool(basis),
        known_basis=basis,
        excluded_reason=None,
    )


def _rank_within(rows: list[CombinedRow]) -> list[CombinedRow]:
    """Give each model's own order among these rows. Ties follow the model's native rank."""
    matrix_rank = {
        row.drug_ec_id: i
        for i, row in enumerate(
            sorted((r for r in rows if r.matrix), key=lambda r: r.matrix.rank_in_disease), start=1
        )
    }
    txgnn_rank = {
        row.drug_ec_id: i
        for i, row in enumerate(
            sorted((r for r in rows if r.txgnn), key=lambda r: r.txgnn.rank_native), start=1
        )
    }
    out = []
    for row in rows:
        matrix = (
            replace(row.matrix, rank_among_candidates=matrix_rank[row.drug_ec_id])
            if row.matrix
            else None
        )
        txgnn = (
            replace(row.txgnn, rank_among_candidates=txgnn_rank[row.drug_ec_id])
            if row.txgnn
            else None
        )
        out.append(replace(row, matrix=matrix, txgnn=txgnn))
    return out


def _best_rank(row: CombinedRow, field: str) -> int:
    return min(getattr(side, field) for side in (row.matrix, row.txgnn) if side is not None)


def _best_native_rank(row: CombinedRow) -> int:
    ranks = [row.matrix.rank_in_disease] if row.matrix else []
    return min([*ranks, *([row.txgnn.rank_native] if row.txgnn else [])])


def combine_candidates(
    sources: LocalSources,
    scores: FrozenScores | None,
    query: str,
    *,
    variant: str = "transformed",
    top_k: int | None = 100,
) -> CombinedResult:
    """`scores=None` runs MATRIX only. A disease TxGNN does not cover does the same, and says why."""
    if top_k is not None and top_k < 0:
        raise ValueError(f"top_k must be 0 or more, not {top_k}")
    matrix = matrix_candidates(sources, query, variant=variant, top_k=ALL_ROWS)
    matrix_info = MatrixInfo(
        status=(
            "not_checked"
            if matrix.status in ("choose", "unresolved")
            else "ok"
            if matrix.status == "ok"
            else "not_covered"
        ),
        score_variant=variant,
        snapshot_id=matrix.snapshot_id,
        reference_revisions=matrix.reference_revisions,
        n_scored_drugs=matrix.coverage.n_scored_drugs if matrix.coverage else 0,
        n_unscored_known_positive=matrix.coverage.n_unscored_known_positive
        if matrix.coverage
        else 0,
        n_unscored_known_negative=matrix.coverage.n_unscored_known_negative
        if matrix.coverage
        else 0,
    )
    shell = {
        "query": query,
        "disease": None,
        "choices": [],
        "matrix": matrix_info,
        "txgnn": None,
        "primekg_group": None,
        "coverage": None,
        "candidates": [],
        "known_controls": [],
        "excluded": [],
        "txgnn_withheld": [],
        "unscored_known": [],
    }
    if matrix.status in ("choose", "unresolved"):
        return CombinedResult(status=matrix.status, **{**shell, "choices": matrix.choices})

    disease = matrix.disease
    tx = None if scores is None else txgnn_coverage(sources, scores, disease.mondo_id)
    if tx is not None and (tx.disease is None or tx.disease.mondo_id != disease.mondo_id):
        raise ValueError(f"MATRIX and TxGNN resolved {query!r} to different diseases")
    tx_status = TXGNN_NOT_RUN if tx is None else tx.status
    tx_ok = tx_status == "ok"

    n_native_scored = 0
    if tx_ok:
        n_native_scored = (
            tx.coverage.n_native
            - tx.coverage.n_eligible_null_score
            - sum(item.indication is None for item in tx.omitted)
        )
    txgnn_info = TxgnnInfo(
        status=tx_status,
        source=tx.source if tx else None,
        node=tx.node if tx else None,
        evidence=tx.evidence if tx_ok else None,
        n_native_scored=n_native_scored,
        n_not_on_curated_list=tx.coverage.omitted_by_reason.get("not_in_drug_list", 0)
        if tx_ok
        else 0,
    )

    by_matrix = {
        c.drug_ec_id: c for c in (*matrix.candidates, *matrix.known_controls, *matrix.excluded)
    }
    by_txgnn = {row.drug_ec_id: row for row in tx.eligible} if tx_ok else {}
    absent = {item.drug_ec_id: item.reason for item in tx.unscored_by_txgnn} if tx_ok else {}
    labels = {item.drug_ec_id: item.label for item in matrix.unscored_known if item.drug_ec_id}
    drugs = sources.drugs.set_index("id")
    n_matrix = matrix_info.n_scored_drugs

    rows = []
    for ec_id in [*by_matrix, *(i for i in by_txgnn if i not in by_matrix)]:
        m = by_matrix.get(ec_id)
        reason = absent.get(
            ec_id, "not_eligible" if m is not None and not m.eligible else "no_txgnn_row"
        )
        rows.append(
            _row(
                ec_id,
                m,
                by_txgnn.get(ec_id),
                label=labels.get(ec_id),
                absent_reason=reason,
                tx_status=tx_status,
                drugs=drugs,
                n_matrix=n_matrix,
                n_txgnn=n_native_scored,
                merged=bool(tx_ok and tx.node and tx.node.merged),
            )
        )

    no_score = [r for r in rows if r.n_models == 0]
    scored = [r for r in rows if r.n_models > 0]
    controls = [r for r in scored if r.already_known]
    unknown = [r for r in scored if not r.already_known]
    ineligible = [r for r in unknown if not r.eligible]
    pool = _rank_within([r for r in unknown if r.eligible])
    excluded = [
        *(replace(r, excluded_reason=r.eligibility_reason) for r in ineligible),
        *(replace(r, excluded_reason="no_score_from_any_model") for r in no_score),
    ]

    candidates = sorted(
        pool, key=lambda r: (-r.n_models, _best_rank(r, "rank_among_candidates"), r.drug_ec_id)
    )
    controls = sorted(controls, key=lambda r: (-r.n_models, _best_native_rank(r), r.drug_ec_id))
    excluded = sorted(excluded, key=lambda r: r.drug_ec_id)

    txgnn_only = [r for r in (*pool, *controls) if r.matrix is None and r.txgnn is not None]
    label_counts: dict[str, int] = {}
    for row in txgnn_only:
        if row.matrix_label:
            label_counts[row.matrix_label] = label_counts.get(row.matrix_label, 0) + 1
    withheld = (
        [o for o in tx.omitted if not o.reason.startswith("not_in_drug_list")] if tx_ok else []
    )
    coverage = JoinCoverage(
        candidates=_counts(candidates),
        known_controls=_counts(controls),
        n_excluded=len(excluded),
        n_txgnn_withheld=len(withheld),
        txgnn_only_matrix_labels=label_counts,
    )

    return CombinedResult(
        status="ok" if scored else "not_covered",
        **{
            **shell,
            "disease": disease,
            "txgnn": txgnn_info,
            "primekg_group": matrix.primekg_group,
            "coverage": coverage,
            "candidates": candidates if top_k is None else candidates[:top_k],
            "known_controls": controls,
            "excluded": excluded,
            "txgnn_withheld": withheld,
            "unscored_known": matrix.unscored_known,
        },
    )


def to_json(result: CombinedResult) -> str:
    return json.dumps(asdict(result), indent=2)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="MATRIX and TxGNN candidates, joined (003b).")
    parser.add_argument("query", help="disease name, synonym or MONDO id")
    parser.add_argument("--variant", choices=("transformed", "raw"), default="transformed")
    parser.add_argument("--top", type=int, default=100, help="candidates to keep")
    parser.add_argument("--matrix-only", action="store_true", help="do not load the TxGNN scores")
    parser.add_argument("--out", type=Path, help="write the full result here as JSON")
    args = parser.parse_args(argv)

    scores = None if args.matrix_only else load_frozen_scores()
    result = combine_candidates(
        LocalSources.open_local(), scores, args.query, variant=args.variant, top_k=args.top
    )
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(to_json(result))
    print(f"{args.query!r}: {result.status}")
    for choice in result.choices:
        print(f"  choose? {choice.mondo_id}  {choice.name}  ({choice.match_type})")
    if result.disease:
        print(f"  disease {result.disease.mondo_id}  {result.disease.name}")
        print(f"  MATRIX {result.matrix.status}, revision {result.matrix.snapshot_id}")
        tx = result.txgnn
        print(f"  TxGNN {tx.status}" + (f", table {tx.source.table_id}" if tx.source else ""))
        if tx.node and tx.node.note:
            print(f"    {tx.node.note}")
        if tx.evidence:
            print(f"    evidence {tx.evidence}")
        print(f"  candidates {result.coverage.candidates}")
        print(f"  known controls {result.coverage.known_controls}")
    for row in result.candidates[:10]:
        m = row.matrix.rank_among_candidates if row.matrix else "-"
        t = row.txgnn.rank_among_candidates if row.txgnn else "-"
        print(f"  MATRIX #{m!s:<4} TxGNN #{t!s:<4} {row.drug_ec_id}  {row.drug_name}")
    if args.out:
        print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
