"""003a: a MATRIX candidate table for one disease, traceable to the pinned data.

Query -> MONDO disease -> MATRIX rows -> drug identity, eligibility and known-use flags.
Nothing is guessed: an ambiguous or approximate name returns choices, a disease MATRIX does not
score returns a coverage result, and a MATRIX score is never invented for a drug that has none.

MATRIX only. TxGNN is joined in 003b, and `trace.py` checks a row against the raw shards.
"""

import argparse
import json
from dataclasses import asdict, dataclass, replace
from pathlib import Path

import pandas as pd

from stage1.crosswalk import DEFAULT_NODES, PrimeKGCrosswalk
from stage1.disease_lookup import DiseaseLookup, DiseaseMatch
from stage1.matrix_store import KNOWN_FLAGS, MatrixStore
from stage1.paths import DB, RAW

DRUG_PARQUET = RAW / "drug_list" / "data" / "train-00000-of-00001.parquet"
# The two ways MATRIX scores a pair. Each gives a different order, so a row says which it used.
VARIANT_COLUMNS = {"transformed": "transformed_treat_score", "raw": "untransformed_treat_score"}
TRIAL_FLAGS = ("trial_sig_better", "trial_non_sig_better", "trial_sig_worse", "trial_non_sig_worse")
ALL_ROWS = 10_000_000  # more than any disease has; MatrixStore.top_drugs wants a limit


@dataclass(frozen=True)
class Candidate:
    drug_ec_id: str
    drug_name: str | None
    drug_curie: str  # MATRIX `source`
    drugbank_id: str | None
    score_variant: str  # which MATRIX score `score` and the ranks below come from
    score: float
    rank_in_disease: int  # among every drug MATRIX scored for this disease, known ones included
    rank_among_candidates: int | None  # among eligible, not-yet-known drugs; None for the others
    eligible: bool
    eligibility_reason: str | None  # None when eligible; else a code, then the list's own words
    already_known: bool
    known_flags: dict[str, bool]  # the flags that make `already_known` true
    trial_flags: dict[str, bool]


@dataclass(frozen=True)
class UnscoredLabel:
    """A known positive or negative that MATRIX trained on. It has no score, not a zero score."""

    drug_curie: str
    drug_ec_id: str | None  # label rows carry no drug id, so this is found through the CURIE
    drug_name: str | None
    label: str  # known_positive | known_negative


@dataclass(frozen=True)
class Coverage:
    n_scored_drugs: int
    n_candidates: int  # eligible and not yet known, before `top_k` cuts the list
    n_known_scored: int
    n_excluded: int  # not eligible and not known
    n_unscored_known_positive: int
    n_unscored_known_negative: int


@dataclass(frozen=True)
class PrimeKGGroup:
    node_id: str
    node_name: str
    member_mondo_ids: list[str]


@dataclass(frozen=True)
class CandidateResult:
    query: str
    status: str  # ok | choose | not_covered | unresolved
    score_variant: str
    disease: DiseaseMatch | None  # set when the query resolved to exactly one disease
    choices: list[DiseaseMatch]  # set when status is `choose`
    coverage: Coverage | None  # set once a disease is chosen, also when MATRIX has no scores
    # Eligible drugs MATRIX does not flag as already known, best first. That is not "novel": the
    # flags are sparse (rheumatoid arthritis lists prednisolone here), so read it as "unflagged".
    candidates: list[Candidate]
    known_controls: list[Candidate]  # scored drugs MATRIX flags as already known, for sanity checks
    excluded: list[Candidate]  # not known, not eligible; kept so the exclusion is visible
    unscored_known: list[UnscoredLabel]  # known training labels; MATRIX gives them no score
    # Set when a crosswalk was given and PrimeKG merged this disease with others. MATRIX is keyed
    # by MONDO id, so this result is still for `disease` alone; TxGNN will answer for the group.
    primekg_group: PrimeKGGroup | None
    snapshot_id: str  # the MATRIX revision the scores were fetched at
    reference_revisions: dict[str, str]  # the disease list and drug list revisions


@dataclass(frozen=True)
class Snapshot:
    matrix_revision: str
    disease_list_revision: str
    drug_list_revision: str


def load_snapshot(raw: Path = RAW) -> Snapshot:
    matrix = json.loads((raw / "matrix_manifest.json").read_text())
    reference = json.loads((raw / "reference_manifest.json").read_text())
    return Snapshot(
        matrix["revision"],
        reference["disease_list"]["revision"],
        reference["drug_list"]["revision"],
    )


@dataclass
class LocalSources:
    store: MatrixStore
    lookup: DiseaseLookup
    drugs: pd.DataFrame  # the Every Cure drug list
    snapshot: Snapshot
    crosswalk: PrimeKGCrosswalk | None = None

    @classmethod
    def open_local(cls, with_primekg: bool = True) -> "LocalSources":
        # With PrimeKG asked for and its file missing, this raises rather than skipping the check.
        return cls(
            store=MatrixStore(DB / "matrix.duckdb"),
            lookup=DiseaseLookup.from_parquet(),
            drugs=pd.read_parquet(DRUG_PARQUET),
            snapshot=load_snapshot(),
            crosswalk=PrimeKGCrosswalk.from_csv(DEFAULT_NODES) if with_primekg else None,
        )


def _eligibility(drug_ec_id: str, drugs: pd.DataFrame) -> tuple[bool, str | None]:
    """First, deliberately narrow rule: a drug is eligible if the drug list has a live entry.

    It says nothing about approval, withdrawal or safety. The wider compound policy is still
    open (slice 003), and approval status belongs to 002d and 012.
    """
    if drug_ec_id not in drugs.index:
        return False, "not_in_drug_list"
    row = drugs.loc[drug_ec_id]
    if not row["deleted"]:
        return True, None
    reason = f"deleted_in_drug_list: {row['deleted_reason']}"
    if pd.notna(row["new_id"]):
        reason += f" (replaced by {row['new_id']})"
    return False, reason


def _candidate(row, variant: str, drugs: pd.DataFrame) -> Candidate:
    known = {flag: bool(getattr(row, flag)) for flag in KNOWN_FLAGS}
    listed = row.source_ec_id in drugs.index
    eligible, reason = _eligibility(row.source_ec_id, drugs)
    drugbank = drugs.loc[row.source_ec_id, "drugbank_id"] if listed else None
    return Candidate(
        drug_ec_id=row.source_ec_id,
        drug_name=drugs.loc[row.source_ec_id, "name"] if listed else None,
        drug_curie=row.source,
        drugbank_id=None if drugbank is None or pd.isna(drugbank) else drugbank,
        score_variant=variant,
        score=float(getattr(row, VARIANT_COLUMNS[variant])),
        rank_in_disease=int(row.rank_in_disease),
        rank_among_candidates=None,
        eligible=eligible,
        eligibility_reason=reason,
        already_known=bool(row.already_known),
        known_flags=known,
        trial_flags={flag: bool(getattr(row, flag)) for flag in TRIAL_FLAGS},
    )


def _unscored(labels: pd.DataFrame, drugs: pd.DataFrame) -> list[UnscoredLabel]:
    by_curie = drugs.set_index("translator_id")  # `drugs` is the raw list, still keyed by position
    out = []
    for row in labels.itertuples(index=False):
        listed = row.source in by_curie.index
        out.append(
            UnscoredLabel(
                drug_curie=row.source,
                drug_ec_id=by_curie.loc[row.source, "id"] if listed else None,
                drug_name=by_curie.loc[row.source, "name"] if listed else None,
                label="known_positive" if row.is_known_positive else "known_negative",
            )
        )
    return out


def matrix_candidates(
    sources: LocalSources, query: str, *, variant: str = "transformed", top_k: int = 100
) -> CandidateResult:
    if variant not in VARIANT_COLUMNS:
        raise ValueError(f"variant must be one of {sorted(VARIANT_COLUMNS)}, not {variant!r}")
    snapshot = sources.snapshot
    shared = {
        "query": query,
        "score_variant": variant,
        "snapshot_id": snapshot.matrix_revision,
        "reference_revisions": {
            "disease_list": snapshot.disease_list_revision,
            "drug_list": snapshot.drug_list_revision,
        },
        "disease": None,
        "choices": [],
        "coverage": None,
        "candidates": [],
        "known_controls": [],
        "excluded": [],
        "unscored_known": [],
        "primekg_group": None,
    }

    resolved = sources.lookup.resolve(query)
    if resolved.status in ("ambiguous", "close"):
        # Never pick for the caller: even one close match is a guess about what they meant.
        return CandidateResult(status="choose", **{**shared, "choices": resolved.matches})
    if resolved.status == "none":
        return CandidateResult(status="unresolved", **shared)

    disease = resolved.best
    unscored = _unscored(sources.store.labels_for(disease.mondo_id), sources.drugs)
    n_pos = sum(item.label == "known_positive" for item in unscored)
    scored = sources.store.top_drugs(disease.mondo_id, n=ALL_ROWS, by=VARIANT_COLUMNS[variant])
    drugs = sources.drugs.set_index("id")
    rows = [_candidate(row, variant, drugs) for row in scored.itertuples(index=False)]

    controls = [row for row in rows if row.already_known]
    excluded = [row for row in rows if not row.already_known and not row.eligible]
    pool = [row for row in rows if not row.already_known and row.eligible]
    ranked = [replace(row, rank_among_candidates=i) for i, row in enumerate(pool, start=1)]

    group = None
    node = sources.crosswalk.disease(disease.mondo_id) if sources.crosswalk else None
    if node is not None and node.grouped:
        group = PrimeKGGroup(node.node_id, node.node_name, list(node.member_mondo_ids))

    coverage = Coverage(
        n_scored_drugs=len(rows),
        n_candidates=len(pool),
        n_known_scored=len(controls),
        n_excluded=len(excluded),
        n_unscored_known_positive=n_pos,
        n_unscored_known_negative=len(unscored) - n_pos,
    )
    return CandidateResult(
        status="ok" if rows else "not_covered",
        **{
            **shared,
            "disease": disease,
            "coverage": coverage,
            "candidates": ranked[:top_k],
            "known_controls": controls,
            "excluded": excluded,
            "unscored_known": unscored,
            "primekg_group": group,
        },
    )


def to_json(result: CandidateResult) -> str:
    return json.dumps(asdict(result), indent=2)


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="MATRIX candidates for one disease (003a).")
    parser.add_argument("query", help="disease name, synonym or MONDO id")
    parser.add_argument("--variant", choices=sorted(VARIANT_COLUMNS), default="transformed")
    parser.add_argument("--top", type=int, default=100, help="candidates to keep")
    parser.add_argument("--out", type=Path, help="write the full result here as JSON")
    args = parser.parse_args(argv)

    result = matrix_candidates(
        LocalSources.open_local(), args.query, variant=args.variant, top_k=args.top
    )
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(to_json(result))
    print(f"{args.query!r}: {result.status}")
    for choice in result.choices:
        print(f"  choose? {choice.mondo_id}  {choice.name}  ({choice.match_type})")
    if result.disease:
        print(f"  disease {result.disease.mondo_id}  {result.disease.name}")
        print(f"  coverage {result.coverage}")
    for row in result.candidates[:10]:
        print(
            f"  #{row.rank_among_candidates:<3} {row.drug_ec_id}  {row.score:.4f}  {row.drug_name}"
        )
    if args.out:
        print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
