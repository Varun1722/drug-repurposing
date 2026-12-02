"""004b: what TxGNN's scores for one disease cover, and how far to trust them.

Disease -> PrimeKG node -> the frozen TxGNN scores for that node -> the curated-drug view.

TxGNN scores every drug node PrimeKG has (7,957), mostly experimental compounds. The curated view
keeps only drugs on the Every Cure list, by the same eligibility rule as the MATRIX table (003a).
Nothing is dropped silently: every omitted row says why, a drug TxGNN has no score for stays null
(not zero), and a DrugBank id that the list gives to two drugs is reported, not guessed.

Drugs are matched by DrugBank id only. A curated drug with no id stays unscored even when TxGNN
holds it under another name (Phosphatidylserine). A score the rule withholds, because its id is
ambiguous or not curated, stays on its omitted row so it can be recovered.

TxGNN answers for a PrimeKG node, which can stand for many MONDO diseases. The report names the
node and says when it is merged, because then no score can belong to one subtype.

MATRIX is read only to count the drugs both models score. The join itself is 003b. MATRIX is keyed
by MONDO id, so the overlap is for the disease asked about: two members of a merged node share
TxGNN's scores but can differ in what MATRIX scores for each.
"""

import argparse
import json
from dataclasses import asdict, dataclass
from pathlib import Path

import pandas as pd

# One eligibility rule and one label reader for both models.
from stage1.candidates import ALL_ROWS, LocalSources, _eligibility, _unscored
from stage1.crosswalk import DiseaseNode
from stage1.disease_lookup import DiseaseMatch
from stage1.txgnn_scores import FrozenScores, load_frozen_scores

# Above this weight the disease's own embedding is under half of what the model uses.
MOSTLY_BORROWED = 0.5


@dataclass(frozen=True)
class ScoreSource:
    table_id: str
    checkpoint_id: str
    checkpoint_status: str  # as recorded when the table was frozen (004a)
    clean_temporal_comparison: str  # eligible | excluded


@dataclass(frozen=True)
class NodeInfo:
    node_id: str
    node_name: str
    merged: bool  # PrimeKG folded several MONDO diseases into this one node
    member_mondo_ids: list[str]
    subtype_resolvable: bool  # False when merged: every member gets the same scores
    note: str | None


@dataclass(frozen=True)
class Evidence:
    known_indications: int  # PrimeKG indication edges for this node, in every split
    known_in_training_graph: int  # the part the model could see when it scored
    borrow_weight: float  # share of the disease's embedding taken from similar diseases
    low_confidence: bool
    low_confidence_reasons: list[str]


@dataclass(frozen=True)
class Coverage:
    n_native: int  # every row the frozen table holds for this node
    n_eligible: int  # of those, on the curated list and mapped to one drug
    # Eligible drugs whose TxGNN score is null. They stay in the list, with no rank, and are never
    # counted as shared or TxGNN only: n_eligible = n_shared + n_txgnn_only + this.
    n_eligible_null_score: int
    n_omitted: int
    omitted_by_reason: dict[str, int]
    n_curated: int  # live drugs on the curated list
    n_unscored_curated: int  # curated drugs with no TxGNN score attributed to them; they stay null
    n_matrix_curated: int  # curated drugs MATRIX scores for the same MONDO disease
    n_shared: int  # both models give the drug a score
    n_txgnn_only: int  # TxGNN gives it a score and MATRIX gives it none
    # Of those, pairs MATRIX trained on as known positives or negatives. It knows them, but a
    # trained pair is never scored, so "no score" is not "no information".
    n_txgnn_only_matrix_labelled: int
    # MATRIX scores it and no TxGNN score is attributed to it: TxGNN has none, the score is null,
    # or the DrugBank id is ambiguous and the score is held back on an omitted row.
    n_matrix_only: int


@dataclass(frozen=True)
class TxgnnRow:
    drug_ec_id: str
    drug_name: str  # the curated list's name
    txgnn_name: str  # PrimeKG's name, so a wrong mapping is visible
    drugbank_id: str
    indication: float | None  # TxGNN's own score; null stays null
    contraindication: float | None
    rank_native: int | None  # among every drug TxGNN scored for this node; null if the score is
    rank_eligible: int | None  # among eligible rows with a score
    known_indication: bool  # PrimeKG lists this drug for the disease, in any split
    scored_by_matrix: bool
    matrix_label: str | None  # known_positive | known_negative when MATRIX trained on the pair


@dataclass(frozen=True)
class OmittedRow:
    drug_id: str  # DrugBank id
    drug_name: str
    rank_native: int | None  # null when the score is
    reason: str  # a code, then the list's own words where it has them
    indication: float | None  # TxGNN's own score, kept so a held-back value can be recovered


@dataclass(frozen=True)
class UnscoredDrug:
    drug_ec_id: str
    drug_name: str
    drugbank_id: str | None
    reason: str
    # Always null: no TxGNN score is attributed to this drug, which is not a score of zero. TxGNN
    # has none for it, or its DrugBank id is shared and the score is on an omitted row.
    indication: None
    scored_by_matrix: bool


@dataclass(frozen=True)
class TxgnnCoverage:
    query: str
    status: str  # ok | choose | unresolved | not_in_txgnn_graph | not_in_frozen_table
    source: ScoreSource
    disease: DiseaseMatch | None
    choices: list[DiseaseMatch]
    node: NodeInfo | None
    evidence: Evidence | None
    coverage: Coverage | None
    eligible: list[TxgnnRow]
    omitted: list[OmittedRow]
    unscored_by_txgnn: list[UnscoredDrug]


def _node_info(node: DiseaseNode, mondo_id: str) -> NodeInfo:
    note = None
    if node.grouped:
        others = len(node.member_mondo_ids) - 1
        note = (
            f"PrimeKG merged {len(node.member_mondo_ids)} MONDO diseases into this node. TxGNN "
            f"scores the node, so {mondo_id} and the other {others} get identical scores, and a "
            "hit cannot be credited to one subtype."
        )
    return NodeInfo(
        node_id=node.node_id,
        node_name=node.node_name,
        merged=node.grouped,
        member_mondo_ids=list(node.member_mondo_ids),
        subtype_resolvable=not node.grouped,
        note=note,
    )


def _evidence(entry: dict) -> Evidence:
    reasons = []
    if entry["known_in_training_graph"] == 0:
        reasons.append("no_known_indications")
    if entry["borrow_weight"] > MOSTLY_BORROWED:
        reasons.append("mostly_borrowed")
    return Evidence(
        known_indications=entry["known_indications"],
        known_in_training_graph=entry["known_in_training_graph"],
        borrow_weight=entry["borrow_weight"],
        low_confidence=bool(reasons),
        low_confidence_reasons=reasons,
    )


def _curated_id(drugbank_id: str, by_drugbank: dict, by_id: pd.DataFrame):
    """The one curated drug a DrugBank id stands for, or the reason there is none."""
    ec_ids = by_drugbank.get(drugbank_id, [])
    if not ec_ids:
        return None, "not_in_drug_list"
    live = [i for i in ec_ids if not by_id.loc[i, "deleted"]]
    if len(live) > 1:
        return None, f"ambiguous_drug_mapping: {drugbank_id} is listed for {', '.join(live)}"
    # A deleted entry never hides a live one; a drug with only deleted entries is judged by its
    # first, with the list's own reason.
    ec_id = live[0] if live else ec_ids[0]
    eligible, reason = _eligibility(ec_id, by_id)
    return (ec_id if eligible else None), reason


def _number(value) -> float | None:
    return None if pd.isna(value) else float(value)


def _native_rank(row) -> int | None:
    """The table's rank, unless the score is null: a missing score is not ranked."""
    return None if pd.isna(row.indication) else int(row.rank)


def txgnn_coverage(sources: LocalSources, scores: FrozenScores, query: str) -> TxgnnCoverage:
    if sources.crosswalk is None:
        raise ValueError("TxGNN coverage needs the PrimeKG crosswalk to find the disease's node")
    checkpoint = scores.record["checkpoint"]
    blank = {
        "query": query,
        "source": ScoreSource(
            scores.table_id,
            checkpoint["id"],
            checkpoint["status_at_freeze"],
            checkpoint["clean_temporal_comparison"],
        ),
        "disease": None,
        "choices": [],
        "node": None,
        "evidence": None,
        "coverage": None,
        "eligible": [],
        "omitted": [],
        "unscored_by_txgnn": [],
    }

    resolved = sources.lookup.resolve(query)
    if resolved.status in ("ambiguous", "close"):
        return TxgnnCoverage(status="choose", **{**blank, "choices": resolved.matches})
    if resolved.status == "none":
        return TxgnnCoverage(status="unresolved", **blank)

    disease = resolved.best
    blank["disease"] = disease
    node = sources.crosswalk.disease(disease.mondo_id)
    if node is None:
        return TxgnnCoverage(status="not_in_txgnn_graph", **blank)
    blank["node"] = _node_info(node, disease.mondo_id)
    entry = scores.entry_for_node(node.node_id)
    if entry is None:
        return TxgnnCoverage(status="not_in_frozen_table", **blank)

    by_id = sources.drugs.set_index("id")
    by_drugbank = (
        sources.drugs.dropna(subset=["drugbank_id"]).groupby("drugbank_id")["id"].apply(sorted)
    ).to_dict()
    matrix_ids = set(sources.store.top_drugs(disease.mondo_id, n=ALL_ROWS)["source_ec_id"])
    labels = _unscored(sources.store.labels_for(disease.mondo_id), sources.drugs)
    labelled = {item.drug_ec_id: item.label for item in labels if item.drug_ec_id}

    rows = scores.rows_for_node(node.node_id).sort_values("rank")
    kept, omitted = [], []
    for row in rows.itertuples(index=False):
        ec_id, reason = _curated_id(row.drug_id, by_drugbank, by_id)
        if ec_id is None:
            omitted.append(
                OmittedRow(
                    row.drug_id,
                    row.drug_name,
                    _native_rank(row),
                    reason,
                    _number(row.indication),
                )
            )
        else:
            kept.append((ec_id, row))
    # Rank among the rows that have a score; a null score gets no rank. Ties keep native order.
    ranks = (
        pd.Series([row.indication for _, row in kept], dtype="float64")
        .rank(ascending=False, method="first")
        .tolist()
    )
    eligible = [
        TxgnnRow(
            drug_ec_id=ec_id,
            drug_name=by_id.loc[ec_id, "name"],
            txgnn_name=row.drug_name,
            drugbank_id=row.drug_id,
            indication=_number(row.indication),
            contraindication=_number(row.contraindication),
            rank_native=_native_rank(row),
            rank_eligible=None if pd.isna(rank) else int(rank),
            known_indication=bool(row.known_indication),
            scored_by_matrix=ec_id in matrix_ids,
            matrix_label=labelled.get(ec_id),
        )
        for (ec_id, row), rank in zip(kept, ranks, strict=True)
    ]

    # Curated drugs TxGNN has no score for. They are listed, with a null score, not left out.
    txgnn_ids = set(rows["drug_id"])
    ambiguous = {o.drug_id: o.reason for o in omitted if o.reason.startswith("ambiguous")}
    live = by_id[~by_id["deleted"].astype(bool)]
    unscored = []
    for ec_id, drug in live.iterrows():
        drugbank = drug["drugbank_id"]
        if pd.isna(drugbank):
            reason = "no_drugbank_id"
        elif drugbank not in txgnn_ids:
            reason = "not_a_txgnn_drug"
        elif drugbank in ambiguous:
            reason = ambiguous[drugbank]
        else:
            continue  # mapped and scored: it is in `eligible`
        unscored.append(
            UnscoredDrug(
                drug_ec_id=ec_id,
                drug_name=drug["name"],
                drugbank_id=None if pd.isna(drugbank) else drugbank,
                reason=reason,
                indication=None,
                scored_by_matrix=ec_id in matrix_ids,
            )
        )

    by_reason: dict[str, int] = {}
    for item in omitted:
        code = item.reason.split(":")[0]
        by_reason[code] = by_reason.get(code, 0) + 1
    # Shared means both models give a score, so a row whose TxGNN score is null is neither shared
    # nor TxGNN only. It counts on the MATRIX side if MATRIX scores it.
    scored = [row for row in eligible if row.indication is not None]
    n_shared = sum(row.scored_by_matrix for row in scored)
    n_matrix_curated = sum(row.scored_by_matrix for row in eligible) + sum(
        item.scored_by_matrix for item in unscored
    )
    coverage = Coverage(
        n_native=len(rows),
        n_eligible=len(eligible),
        n_eligible_null_score=len(eligible) - len(scored),
        n_omitted=len(omitted),
        omitted_by_reason=by_reason,
        n_curated=len(live),
        n_unscored_curated=len(unscored),
        n_matrix_curated=n_matrix_curated,
        n_shared=n_shared,
        n_txgnn_only=len(scored) - n_shared,
        n_txgnn_only_matrix_labelled=sum(
            1 for row in scored if not row.scored_by_matrix and row.matrix_label
        ),
        n_matrix_only=n_matrix_curated - n_shared,
    )
    return TxgnnCoverage(
        status="ok",
        **{
            **blank,
            "evidence": _evidence(entry),
            "coverage": coverage,
            "eligible": eligible,
            "omitted": omitted,
            "unscored_by_txgnn": unscored,
        },
    )


def to_json(result: TxgnnCoverage) -> str:
    return json.dumps(asdict(result), indent=2)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="TxGNN coverage for one disease (004b).")
    parser.add_argument("query", help="disease name, synonym or MONDO id")
    parser.add_argument("--out", type=Path, help="write the full result here as JSON")
    args = parser.parse_args(argv)

    result = txgnn_coverage(LocalSources.open_local(), load_frozen_scores(), args.query)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(to_json(result))
    source = result.source
    print(f"{args.query!r}: {result.status}   scores {source.table_id}")
    print(f"  checkpoint {source.checkpoint_id}: {source.checkpoint_status}")
    for choice in result.choices:
        print(f"  choose? {choice.mondo_id}  {choice.name}  ({choice.match_type})")
    if result.disease:
        print(f"  disease {result.disease.mondo_id}  {result.disease.name}")
    if result.node:
        print(f"  node {result.node.node_id[:40]}  merged={result.node.merged}")
        if result.node.note:
            print(f"    {result.node.note}")
    if result.evidence:
        print(f"  evidence {result.evidence}")
    if result.coverage:
        print(f"  coverage {result.coverage}")
    for row in result.eligible[:10]:
        shared = (
            "shared" if row.scored_by_matrix else f"txgnn only; MATRIX label: {row.matrix_label}"
        )
        print(
            f"  #{row.rank_eligible!s:<4} native {row.rank_native!s:<5} {row.drug_name}  ({shared})"
        )
    if args.out:
        print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
