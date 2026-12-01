"""003a on the real pinned data: the five development inputs, and rows traced to the raw shards.

Skipped when the data is not on this machine. The numbers below describe the pinned snapshot
(MATRIX revision d6b121bf, drug list 25640b38); a re-fetch that changes them should fail here.
"""

import json
from dataclasses import replace

import duckdb
import pytest

from stage1.candidates import DRUG_PARQUET, VARIANT_COLUMNS, LocalSources, matrix_candidates
from stage1.crosswalk import DEFAULT_NODES
from stage1.disease_lookup import DEFAULT_PARQUET
from stage1.paths import DB, RAW
from stage1.trace import trace_candidate

MANIFEST = RAW / "matrix_manifest.json"
SHARDS = RAW / "matrix_scores" / "data" / "scores"
needs_data = pytest.mark.skipif(
    not all(
        p.exists()
        for p in (
            DB / "matrix.duckdb",
            DRUG_PARQUET,
            DEFAULT_PARQUET,
            DEFAULT_NODES,
            MANIFEST,
            SHARDS,
        )
    ),
    reason="MATRIX store, shards or reference data not on this machine",
)
RA = "MONDO:0008383"


@pytest.fixture(scope="module")
def sources():
    return LocalSources.open_local()


@needs_data
def test_normal_query_rheumatoid_arthritis(sources):
    result = matrix_candidates(sources, "rheumatoid arthritis")
    assert result.status == "ok"
    assert (result.disease.mondo_id, result.disease.name) == (RA, "Rheumatoid arthritis")
    assert result.snapshot_id == json.loads(MANIFEST.read_text())["revision"]
    assert result.coverage.n_scored_drugs == 1682
    assert result.coverage.n_known_scored == 11
    assert result.coverage.n_excluded == 4
    assert (
        result.coverage.n_unscored_known_positive,
        result.coverage.n_unscored_known_negative,
    ) == (95, 24)
    first = result.candidates[0]
    assert (first.drug_name, first.rank_in_disease, first.rank_among_candidates) == (
        "Prednisolone",
        2,
        1,
    )
    # Sulfasalazine is ranked first overall but is a known use, so it is a control, not a candidate.
    assert result.known_controls[0].drug_name == "Sulfasalazine"
    assert "Sulfasalazine" not in {c.drug_name for c in result.candidates}
    assert {c.eligibility_reason.split(":")[0] for c in result.excluded} == {"deleted_in_drug_list"}


@needs_data
def test_synonym_nonalcoholic_steatohepatitis(sources):
    result = matrix_candidates(sources, "nonalcoholic steatohepatitis")
    assert result.status == "ok"
    assert result.disease.mondo_id == "MONDO:0007027"
    assert result.disease.match_type == "synonym"
    assert result.disease.name != "nonalcoholic steatohepatitis"  # the list's own name differs


@needs_data
def test_ambiguous_abbreviation_ra_returns_choices_not_a_pick(sources):
    result = matrix_candidates(sources, "RA")
    assert result.status == "choose"
    assert RA in {choice.mondo_id for choice in result.choices}
    assert len(result.choices) >= 2
    assert result.disease is None and not result.candidates


@needs_data
def test_merged_node_alzheimer_is_answered_for_its_own_id_only(sources):
    result = matrix_candidates(sources, "Alzheimer disease")
    assert result.status == "ok"
    assert result.disease.mondo_id == "MONDO:0004975"
    assert len(result.primekg_group.member_mondo_ids) == 21
    assert result.disease.mondo_id in result.primekg_group.member_mondo_ids
    only_this_id = sources.store.coverage(["MONDO:0004975"])["n_drugs"].iloc[0]
    assert result.coverage.n_scored_drugs == only_this_id


@needs_data
def test_uncovered_disease_idiopathic_pulmonary_fibrosis_gets_a_coverage_result(sources):
    result = matrix_candidates(sources, "idiopathic pulmonary fibrosis")
    assert result.status == "not_covered"
    assert result.disease.mondo_id == "MONDO:0800504"
    assert result.disease.in_matrix_filter  # the disease list says MATRIX covers it; it does not
    assert result.coverage.n_scored_drugs == 0
    assert not (result.candidates or result.known_controls or result.excluded)


@needs_data
def test_a_typo_and_a_nonsense_query_are_not_guessed(sources):
    typo = matrix_candidates(sources, "parkinsen disease")
    assert typo.status == "choose" and typo.choices[0].mondo_id == "MONDO:0005180"
    assert matrix_candidates(sources, "zzzz qqqq").status == "unresolved"


@needs_data
@pytest.mark.parametrize("variant", ["transformed", "raw"])
def test_every_rank_for_rheumatoid_arthritis_matches_the_pinned_shards(sources, variant):
    """Recompute all 1,682 ranks straight from the raw Parquet files, not through the store."""
    result = matrix_candidates(sources, "rheumatoid arthritis", variant=variant, top_k=10**6)
    served = {
        row.drug_ec_id: row.rank_in_disease
        for row in (*result.candidates, *result.known_controls, *result.excluded)
    }
    column = VARIANT_COLUMNS[variant]
    raw = dict(
        duckdb.execute(
            f"SELECT source_ec_id, row_number() OVER (ORDER BY {column} DESC, source_ec_id) "
            "FROM read_parquet(?) WHERE target = ? AND untransformed_treat_score IS NOT NULL",
            [str(SHARDS / "*.parquet"), RA],
        ).fetchall()
    )
    assert len(served) == 1682
    assert served == raw


@needs_data
def test_a_candidate_a_control_and_a_raw_row_trace_to_the_pinned_data(sources):
    transformed = matrix_candidates(sources, "rheumatoid arthritis")
    raw = matrix_candidates(sources, "rheumatoid arthritis", variant="raw")
    for row in (transformed.candidates[0], transformed.known_controls[0], raw.candidates[0]):
        trace = trace_candidate(row, RA, snapshot_id=transformed.snapshot_id)
        assert trace.ok, trace.problems
        assert trace.shard.endswith(".parquet")


@needs_data
def test_a_row_that_was_changed_does_not_trace(sources):
    row = matrix_candidates(sources, "rheumatoid arthritis").candidates[0]
    trace = trace_candidate(replace(row, score=row.score + 0.5), RA, snapshot_id="d6b121bf")
    assert not trace.ok
    assert any("revision" in p for p in trace.problems)
    assert any("transformed_treat_score" in p for p in trace.problems)
