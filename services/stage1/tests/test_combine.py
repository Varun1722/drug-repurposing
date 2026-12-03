"""003b on the hand-built world of 003a and 004b: the join of the MATRIX and TxGNN tables.

What the world holds, for rheumatoid arthritis (RA), by curated drug:
  EC:1  MATRIX flags it known, PrimeKG lists it       both models, known control
  EC:2  MATRIX trained on it as a known positive       both models, known control (label only)
  EC:3  MATRIX scores it, TxGNN's score is null         one model, candidate
  EC:4  MATRIX scores it, TxGNN has no such drug         one model, candidate
  EC:11 TxGNN scores it, MATRIX has no row at all        one model, candidate
  EC:5  deleted from the list, EC:6 not on it            excluded
Alzheimer disease (ALZ) is the shared-candidate case (EC:3 is scored by both) and a merged PrimeKG
node. Idiopathic pulmonary fibrosis (IPF) has a MATRIX label for EC:1 and no MATRIX score at all.
"""

import json
from dataclasses import asdict, replace

import pandas as pd
import pytest
from test_candidates import (
    ALZ,
    ALZ_SIBLING,
    IPF,
    MASH,
    MDS,
    RA,
    _label,
    world,  # noqa: F401  (a fixture; `sources` below asks for it)
)
from test_matrix_store import _shard
from test_txgnn_coverage import UNFROZEN, frozen, sources  # noqa: F401  (fixtures)

from stage1.combine import Counts, combine_candidates, to_json
from stage1.crosswalk import PrimeKGCrosswalk
from stage1.fetch_reference import sha256
from stage1.matrix_store import MatrixStore
from stage1.trace import trace_combined_row
from stage1.txgnn_coverage import txgnn_coverage
from stage1.txgnn_scores import FrozenScores


def _row(rows, ec_id):
    return next(row for row in rows if row.drug_ec_id == ec_id)


def _ids(rows):
    return {row.drug_ec_id for row in rows}


def _with_known(frozen, node_id, drug_id):
    frame = frozen.frame.copy()
    frame.loc[(frame["node_id"] == node_id) & (frame["drug_id"] == drug_id), "known_indication"] = (
        True
    )
    return FrozenScores(frozen.record, frame)


def _without_disease(frozen, mondo_id):
    diseases = {k: v for k, v in frozen.record["diseases"].items() if k != mondo_id}
    return FrozenScores({**frozen.record, "diseases": diseases}, frozen.frame)


@pytest.fixture
def ra(sources, frozen):
    return combine_candidates(sources, frozen, "rheumatoid arthritis")


@pytest.fixture
def alz(sources, frozen):
    return combine_candidates(sources, frozen, "alzheimer disease")


# ---- one shared candidate keeps both models' own numbers -------------------------------------


def test_a_shared_candidate_keeps_each_models_own_score_rank_and_percentile(alz):
    assert alz.status == "ok"
    row = _row(alz.candidates, "EC:3")
    assert (row.drug_name, row.drugbank_id, row.drug_curie) == (
        "Teriflunomide",
        "DB00003",
        "CHEBI:3",
    )
    assert (row.n_models, row.matrix_status, row.txgnn_status) == (2, "scored", "scored")

    # MATRIX scores one drug for this disease, so it is rank 1 of 1 on its own list.
    assert row.matrix.score_variant == "transformed"
    assert row.matrix.score == pytest.approx(2.0)
    assert (row.matrix.rank_in_disease, row.matrix.percentile) == (1, 100.0)
    # TxGNN scored seven drugs for the node and put Teriflunomide second; it is first among the
    # four curated ones. Percentile follows TxGNN's own list of seven.
    assert row.txgnn.indication == pytest.approx(0.6)
    assert (row.txgnn.rank_native, row.txgnn.rank_eligible) == (2, 1)
    assert row.txgnn.percentile == pytest.approx(85.71)
    assert row.txgnn.known_indication is False


def test_no_score_is_added_or_averaged_across_models(alz):
    row = _row(alz.candidates, "EC:3")
    assert not {"score", "rank", "combined", "fused", "mean"} & set(asdict(row))
    # Each block reports the number its own model gave, untouched by the other.
    assert row.matrix.score != row.txgnn.indication


def test_percentile_is_100_at_the_top_and_falls_toward_zero(ra):
    # MATRIX scored six drugs for RA: EC:3 is 3rd, EC:1 is 4th, EC:4 is last.
    assert _row(ra.candidates, "EC:3").matrix.percentile == pytest.approx(66.67)
    assert _row(ra.known_controls, "EC:1").matrix.percentile == pytest.approx(50.0)
    assert _row(ra.candidates, "EC:4").matrix.percentile == pytest.approx(16.67)


def test_txgnn_percentile_counts_only_drugs_it_gave_a_score(ra):
    # TxGNN scored six drugs for RA's node and left one null, so EC:11 (6th) is last of six.
    row = _row(ra.candidates, "EC:11")
    assert row.txgnn.rank_native == 6
    assert row.txgnn.percentile == pytest.approx(16.67)
    assert ra.txgnn.n_native_scored == 6


def test_versions_and_evidence_travel_with_the_table(alz, ra):
    assert ra.matrix.snapshot_id == "rev-matrix-1"
    assert ra.matrix.reference_revisions == {"disease_list": "disease-rev", "drug_list": "drug-rev"}
    source = ra.txgnn.source
    assert (source.table_id, source.checkpoint_id) == ("txgnn-dev-scores-test", "txgnn-test")
    assert (source.checkpoint_status, source.clean_temporal_comparison) == (
        "exploratory",
        "excluded",
    )
    assert ra.txgnn.evidence.known_indications == 4 and not ra.txgnn.evidence.low_confidence


# ---- one model only: the row survives the join ----------------------------------------------


def test_a_drug_only_txgnn_scores_survives_and_says_matrix_has_no_score(ra):
    row = _row(ra.candidates, "EC:11")
    assert row.matrix is None and row.txgnn is not None
    assert (row.n_models, row.matrix_status, row.matrix_label) == (1, "no_score", None)
    assert row.txgnn.indication == pytest.approx(0.4)
    assert (row.drug_name, row.drug_curie) == ("New entry", "CHEBI:11")


def test_a_drug_only_matrix_scores_survives_and_says_why_txgnn_has_none(ra):
    row = _row(ra.candidates, "EC:4")
    assert row.txgnn is None and row.matrix is not None
    assert (row.n_models, row.txgnn_status, row.txgnn_reason) == (1, "no_score", "not_a_txgnn_drug")


def test_a_null_txgnn_score_stays_null_and_is_not_a_second_model(ra):
    row = _row(ra.candidates, "EC:3")
    assert (row.txgnn, row.txgnn_status, row.n_models) == (None, "null_score", 1)
    assert row.txgnn_reason == "txgnn_score_is_null"
    assert row.matrix is not None  # MATRIX still scored it


def test_ranks_among_candidates_are_each_models_own_order(ra):
    matrix_order = sorted(
        (r for r in ra.candidates if r.matrix), key=lambda r: r.matrix.rank_among_candidates
    )
    # MATRIX's transformed order among the candidates is EC:3 (4.0) then EC:4 (1.0).
    assert [r.drug_ec_id for r in matrix_order] == ["EC:3", "EC:4"]
    assert [r.matrix.rank_among_candidates for r in matrix_order] == [1, 2]
    assert _row(ra.candidates, "EC:11").txgnn.rank_among_candidates == 1
    # A control is not a candidate, so it has no rank among them.
    assert _row(ra.known_controls, "EC:1").matrix.rank_among_candidates is None


def test_txgnn_ranks_among_candidates_follow_its_scores_not_drug_ids(alz):
    # TxGNN's order for ALZ's curated drugs: EC:3 (0.6), EC:11 (0.5), EC:1 (0.3), EC:2 (0.2).
    ranks = {r.drug_ec_id: r.txgnn.rank_among_candidates for r in alz.candidates}
    assert ranks == {"EC:3": 1, "EC:11": 2, "EC:1": 3, "EC:2": 4}


def test_matrix_only_when_no_frozen_scores_are_given(sources):
    result = combine_candidates(sources, None, "rheumatoid arthritis")
    assert result.status == "ok"
    assert (result.txgnn.status, result.txgnn.source) == ("not_run", None)
    assert _ids(result.candidates) == {"EC:3", "EC:4"}  # nothing TxGNN-only can appear
    for row in [*result.candidates, *result.known_controls]:
        assert (row.txgnn, row.txgnn_status, row.txgnn_reason) == (None, "not_available", "not_run")
        assert row.n_models == 1


def test_matrix_only_when_the_frozen_table_never_scored_the_node(sources, frozen):
    result = combine_candidates(sources, _without_disease(frozen, MASH), "NASH")
    assert result.status == "ok" and result.txgnn.status == "not_in_frozen_table"
    assert result.txgnn.evidence is None  # no TxGNN evidence is invented for it
    (row,) = [*result.candidates, *result.known_controls]
    assert row.drug_ec_id == "EC:2" and row.txgnn_reason == "not_in_frozen_table"
    assert result.coverage.candidates == Counts(1, 0, 1, 0)


def test_matrix_only_when_the_disease_has_no_primekg_node(sources, frozen):
    nodes = pd.DataFrame(
        [{"node_index": 2, "node_id": "3_30", "node_type": "disease", "node_name": "alz"}]
    )
    bare = replace(sources, crosswalk=PrimeKGCrosswalk(nodes))
    result = combine_candidates(bare, frozen, "rheumatoid arthritis")
    assert result.status == "ok" and result.txgnn.status == "not_in_txgnn_graph"
    assert _ids(result.candidates) == {"EC:3", "EC:4"}
    assert {r.txgnn_reason for r in result.candidates} == {"not_in_txgnn_graph"}


def test_txgnn_only_when_matrix_has_no_scores_for_the_disease(sources, frozen):
    result = combine_candidates(sources, frozen, "idiopathic pulmonary fibrosis")
    assert result.status == "ok"  # one model is enough for a table
    assert result.matrix.status == "not_covered" and result.txgnn.status == "ok"
    assert _ids(result.candidates) == {"EC:2", "EC:3", "EC:11"}
    assert all(r.matrix is None and r.txgnn is not None for r in result.candidates)


# ---- no score, trained label and absent are three different things --------------------------


def test_a_drug_matrix_trained_on_is_a_trained_label_not_an_absent_one(sources, frozen):
    result = combine_candidates(sources, frozen, "idiopathic pulmonary fibrosis")
    trained = _row(result.known_controls, "EC:1")
    assert (trained.matrix_status, trained.matrix_label) == ("trained_label", "known_positive")
    assert trained.matrix is None and trained.known_basis == ["matrix:trained_known_positive"]
    absent = _row(result.candidates, "EC:11")
    assert (absent.matrix_status, absent.matrix_label) == ("no_score", None)
    assert result.coverage.txgnn_only_matrix_labels == {"known_positive": 1}


def test_a_known_negative_label_is_flagged_on_a_candidate_not_hidden(sources, frozen, tmp_path):
    # MATRIX trained on EC:3 as a known negative for IPF: its own data says it does not work.
    shards = tmp_path / "neg"
    shards.mkdir()
    labels = [_label(IPF, "CHEBI:1", True), _label(IPF, "CHEBI:3", False)]
    _shard(labels).to_parquet(shards / "a.parquet")
    store = MatrixStore.build(tmp_path / "neg.duckdb", str(shards / "*.parquet"))
    result = combine_candidates(
        replace(sources, store=store), frozen, "idiopathic pulmonary fibrosis"
    )
    row = _row(result.candidates, "EC:3")
    assert (row.matrix_status, row.matrix_label) == ("trained_label", "known_negative")
    assert (row.already_known, row.known_basis) == (False, [])  # shown, with the label visible
    assert result.coverage.txgnn_only_matrix_labels == {"known_positive": 1, "known_negative": 1}


# ---- known controls stay separate -----------------------------------------------------------


def test_known_controls_are_kept_apart_with_the_source_that_says_so(ra):
    assert _ids(ra.known_controls) == {"EC:1", "EC:2"}
    assert not _ids(ra.known_controls) & _ids(ra.candidates)
    assert set(_row(ra.known_controls, "EC:1").known_basis) == {
        "matrix:ec_indications_list",
        "matrix:ec_indications_list_on_label",
        "primekg:indication",
    }
    # MATRIX scored EC:2 and raised no flag; only its own training label says it is known.
    assert _row(ra.known_controls, "EC:2").known_basis == ["matrix:trained_known_positive"]
    assert all(r.already_known for r in ra.known_controls)
    assert not any(r.already_known or r.known_basis for r in ra.candidates)


def test_a_drug_only_primekg_calls_known_is_still_a_control(sources, frozen):
    result = combine_candidates(
        sources, _with_known(frozen, "1", "DB00011"), "rheumatoid arthritis"
    )
    row = _row(result.known_controls, "EC:11")
    assert row.known_basis == ["primekg:indication"] and row.matrix is None
    assert _ids(result.candidates) == {"EC:3", "EC:4"}


def test_a_drug_only_matrix_calls_known_is_still_a_control(sources, frozen):
    # PrimeKG lists nothing for RA here, but MATRIX still flags EC:1.
    quiet = FrozenScores(frozen.record, frozen.frame.assign(known_indication=False))
    result = combine_candidates(sources, quiet, "rheumatoid arthritis")
    row = _row(result.known_controls, "EC:1")
    assert row.known_basis == ["matrix:ec_indications_list", "matrix:ec_indications_list_on_label"]
    assert row.txgnn.known_indication is False


# ---- everything left out says why ------------------------------------------------------------


def test_excluded_drugs_keep_matrix_reason_and_the_held_back_txgnn_scores_stay_visible(ra):
    assert _ids(ra.excluded) == {"EC:5", "EC:6"}
    assert _row(ra.excluded, "EC:5").excluded_reason.startswith("deleted_in_drug_list")
    assert _row(ra.excluded, "EC:6").excluded_reason == "not_in_drug_list"
    assert all(r.matrix and not r.txgnn and not r.eligible for r in ra.excluded)
    # TxGNN's own rows the curated rule held back: the deleted drug and the ambiguous DrugBank id.
    reasons = sorted(o.reason.split(":")[0] for o in ra.txgnn_withheld)
    assert reasons == ["ambiguous_drug_mapping", "deleted_in_drug_list"]
    assert all(o.indication is not None for o in ra.txgnn_withheld)  # scores recoverable
    assert ra.txgnn.n_not_on_curated_list == 1  # Harmaline


def test_a_row_neither_model_scores_is_excluded_with_a_reason(sources, frozen):
    frame = frozen.frame.copy()
    frame.loc[(frame["node_id"] == "1") & (frame["drug_id"] == "DB00011"), "indication"] = float(
        "nan"
    )
    result = combine_candidates(sources, FrozenScores(frozen.record, frame), "rheumatoid arthritis")
    row = _row(result.excluded, "EC:11")
    assert (row.n_models, row.excluded_reason) == (0, "no_score_from_any_model")
    assert "EC:11" not in _ids(result.candidates)


# ---- counts add up and agree with the two inputs ---------------------------------------------


@pytest.mark.parametrize(
    "query", ["rheumatoid arthritis", "alzheimer disease", "NASH", "idiopathic pulmonary fibrosis"]
)
def test_the_counts_agree_with_the_txgnn_coverage_report(sources, frozen, query):
    result = combine_candidates(sources, frozen, query, top_k=None)
    report = txgnn_coverage(sources, frozen, query).coverage
    cand, known = result.coverage.candidates, result.coverage.known_controls
    assert cand.total == len(result.candidates) and known.total == len(result.known_controls)
    assert cand.both + known.both == report.n_shared
    assert cand.txgnn_only + known.txgnn_only == report.n_txgnn_only
    assert cand.matrix_only + known.matrix_only == report.n_matrix_only
    assert (
        sum(result.coverage.txgnn_only_matrix_labels.values())
        == report.n_txgnn_only_matrix_labelled
    )


def test_every_scored_drug_is_in_exactly_one_list(sources, frozen):
    result = combine_candidates(sources, frozen, "rheumatoid arthritis", top_k=None)
    lists = [_ids(result.candidates), _ids(result.known_controls), _ids(result.excluded)]
    assert sum(len(item) for item in lists) == len(set().union(*lists)) == 7
    assert set().union(*lists) == {"EC:1", "EC:2", "EC:3", "EC:4", "EC:5", "EC:6", "EC:11"}


# ---- the disease is resolved once, safely ---------------------------------------------------


def test_an_ambiguous_name_returns_choices_and_no_table(sources, frozen):
    result = combine_candidates(sources, frozen, "RA")  # a synonym of two diseases
    assert result.status == "choose"
    assert {c.mondo_id for c in result.choices} == {RA, MDS}
    assert (result.disease, result.txgnn, result.coverage) == (None, None, None)
    assert not (result.candidates or result.known_controls or result.excluded)


def test_a_close_name_is_a_choice_not_a_guess(sources, frozen):
    result = combine_candidates(sources, frozen, "rheumatoid arthritiss")
    assert result.status == "choose" and result.disease is None and not result.candidates


def test_an_unknown_name_is_unresolved(sources, frozen):
    result = combine_candidates(sources, frozen, "zzzz")
    assert (result.status, result.choices, result.disease) == ("unresolved", [], None)


def test_a_disease_neither_model_scores_is_not_covered(sources, frozen):
    result = combine_candidates(sources, frozen, UNFROZEN)
    assert result.status == "not_covered"
    assert (result.matrix.status, result.txgnn.status) == ("not_covered", "not_in_frozen_table")
    assert result.coverage.candidates == Counts(0, 0, 0, 0)
    assert not result.candidates


def test_a_synonym_and_an_id_reach_the_same_table(sources, frozen):
    by_name = combine_candidates(sources, frozen, "rheumatoid arthritis")
    by_id = combine_candidates(sources, frozen, RA)
    assert by_id.disease.mondo_id == by_name.disease.mondo_id == RA
    assert _ids(by_id.candidates) == _ids(by_name.candidates)


# ---- merged nodes ----------------------------------------------------------------------------


def test_a_merged_node_is_named_and_cannot_name_a_subtype(alz):
    assert alz.primekg_group.member_mondo_ids == [ALZ, ALZ_SIBLING]
    assert (alz.txgnn.node.merged, alz.txgnn.node.subtype_resolvable) == (True, False)
    assert "subtype" in alz.txgnn.node.note


def test_two_members_of_a_merged_node_share_txgnn_scores_but_not_matrix_scores(sources, frozen):
    first = combine_candidates(sources, frozen, ALZ, top_k=None)
    second = combine_candidates(sources, frozen, ALZ_SIBLING, top_k=None)
    tx_first = {r.drug_ec_id: r.txgnn.indication for r in first.candidates if r.txgnn}
    tx_second = {r.drug_ec_id: r.txgnn.indication for r in second.candidates if r.txgnn}
    assert tx_first == tx_second  # the same node, so the same TxGNN rows
    assert _row(first.candidates, "EC:1").matrix is None  # MATRIX scores EC:1 for the sibling only
    assert _row(second.candidates, "EC:1").matrix.score == pytest.approx(9.0)


def test_a_disease_with_no_known_indication_is_flagged_but_still_gets_a_table(sources, frozen):
    result = combine_candidates(sources, frozen, "NASH")
    assert result.txgnn.evidence.low_confidence
    assert "no_known_indications" in result.txgnn.evidence.low_confidence_reasons
    assert result.candidates  # same shape as a covered disease; only the evidence block differs


# ---- options and output ----------------------------------------------------------------------


def test_top_k_cuts_the_list_after_ranking_and_counts_before_it(sources, frozen):
    full = combine_candidates(sources, frozen, "rheumatoid arthritis", top_k=None)
    cut = combine_candidates(sources, frozen, "rheumatoid arthritis", top_k=2)
    assert len(cut.candidates) == 2 and cut.coverage.candidates.total == 3
    assert cut.candidates == full.candidates[:2]


def test_the_raw_variant_changes_matrix_scores_and_ranks_only(sources, frozen):
    transformed = combine_candidates(sources, frozen, "rheumatoid arthritis")
    raw = combine_candidates(sources, frozen, "rheumatoid arthritis", variant="raw")
    before, after = _row(transformed.candidates, "EC:4"), _row(raw.candidates, "EC:4")
    assert (after.matrix.score_variant, after.matrix.score) == ("raw", pytest.approx(0.6))
    assert (before.matrix.rank_in_disease, after.matrix.rank_in_disease) == (6, 4)
    assert _row(raw.candidates, "EC:11").txgnn == _row(transformed.candidates, "EC:11").txgnn
    # The raw order puts EC:4 ahead of EC:3, the reverse of the transformed order and of drug id.
    assert (before.matrix.rank_among_candidates, after.matrix.rank_among_candidates) == (2, 1)
    assert _row(raw.candidates, "EC:3").matrix.rank_among_candidates == 2
    with pytest.raises(ValueError, match="variant"):
        combine_candidates(sources, frozen, "rheumatoid arthritis", variant="bogus")


def test_the_json_is_valid_and_has_no_nan(ra):
    text = to_json(ra)
    assert "NaN" not in text
    parsed = json.loads(text)
    assert parsed["status"] == "ok"
    null_row = next(r for r in parsed["candidates"] if r["drug_ec_id"] == "EC:3")
    assert null_row["txgnn"] is None and null_row["txgnn_status"] == "null_score"


# ---- tracing a joined row back to both inputs ------------------------------------------------


@pytest.fixture
def on_disk(frozen, tmp_path):
    """The frozen table written to real files, so a trace can re-read them."""
    out = tmp_path / "txgnn"
    out.mkdir()
    record = {**frozen.record, "diseases": {}}
    for mondo_id, entry in frozen.record["diseases"].items():
        path = out / f"{mondo_id.replace(':', '_')}.parquet"
        frozen.frame[frozen.frame["node_id"] == entry["node_id"]].drop(
            columns="node_id"
        ).to_parquet(path)
        record["diseases"][mondo_id] = {**entry, "file": path.name, "sha256": sha256(path)}
    return FrozenScores(record, frozen.frame), out


def _trace(row, result, sources, world, scores, out):
    _, matrix_dir, manifest = world
    return trace_combined_row(
        row,
        result,
        sources.drugs,
        scores,
        matrix_dir=matrix_dir,
        manifest_path=manifest,
        scores_dir=out,
    )


def test_a_shared_candidate_traces_to_both_inputs(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    trace = _trace(_row(result.candidates, "EC:3"), result, sources, world, scores, out)
    assert trace.ok, trace.problems
    assert trace.matrix is not None and trace.matrix.ok and trace.matrix.shard.endswith(".parquet")
    assert trace.txgnn_file == "MONDO_0000003.parquet"


def test_a_one_model_row_traces_to_its_one_input(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    only_txgnn = _trace(_row(result.candidates, "EC:1"), result, sources, world, scores, out)
    assert only_txgnn.ok and only_txgnn.matrix is None and only_txgnn.txgnn_file
    ra = combine_candidates(sources, scores, "rheumatoid arthritis")
    only_matrix = _trace(_row(ra.candidates, "EC:4"), ra, sources, world, scores, out)
    assert only_matrix.ok and only_matrix.matrix.ok and only_matrix.txgnn_file is None


def test_a_changed_txgnn_file_fails_the_trace(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    path = out / "MONDO_0000003.parquet"
    frame = pd.read_parquet(path)
    frame.loc[frame["drug_id"] == "DB00003", "indication"] = 0.01
    frame.to_parquet(path)
    trace = _trace(_row(result.candidates, "EC:3"), result, sources, world, scores, out)
    assert not trace.ok
    assert any("SHA-256" in p for p in trace.problems)
    assert any("indication is" in p for p in trace.problems)


@pytest.mark.parametrize(
    ("side", "change", "expected"),
    [
        ("txgnn", {"indication": 0.99}, "indication is"),
        ("txgnn", {"known_indication": True}, "known_indication"),
        ("txgnn", {"rank_native": 7}, "recomputed rank"),
        ("matrix", {"score": 99.0}, "MATRIX"),
        ("matrix", {"rank_in_disease": 9}, "MATRIX"),
    ],
)
def test_a_row_that_no_longer_matches_its_input_fails_the_trace(
    sources,
    world,
    on_disk,
    side,
    change,
    expected,
):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    row = _row(result.candidates, "EC:3")
    changed = replace(row, **{side: replace(getattr(row, side), **change)})
    trace = _trace(changed, result, sources, world, scores, out)
    assert not trace.ok
    assert any(expected in p for p in trace.problems), trace.problems


def test_a_join_through_the_wrong_drug_id_fails_the_trace(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    drugs = sources.drugs.copy()
    drugs.loc[drugs["id"] == "EC:3", "drugbank_id"] = "DB09999"
    _, matrix_dir, manifest = world
    trace = trace_combined_row(
        _row(result.candidates, "EC:3"),
        result,
        drugs,
        scores,
        matrix_dir=matrix_dir,
        manifest_path=manifest,
        scores_dir=out,
    )
    assert not trace.ok and any("drug list gives DB09999" in p for p in trace.problems)


def test_a_trace_needs_the_scores_it_is_checking_against(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    row = _row(result.candidates, "EC:3")
    _, matrix_dir, manifest = world
    missing = trace_combined_row(
        row, result, sources.drugs, None, matrix_dir=matrix_dir, manifest_path=manifest
    )
    assert not missing.ok and any("no frozen scores" in p for p in missing.problems)
    other = FrozenScores({**scores.record, "table_id": "txgnn-dev-scores-other"}, scores.frame)
    wrong = _trace(row, result, sources, world, other, out)
    assert not wrong.ok and any("txgnn-dev-scores-other" in p for p in wrong.problems)


# ---- review pass 1: the trace also checks what a row leaves empty, and more of what it holds ---


def test_every_kind_of_row_in_the_world_traces_clean(sources, world, on_disk):
    scores, out = on_disk
    for query in ("rheumatoid arthritis", "alzheimer disease", "idiopathic pulmonary fibrosis"):
        result = combine_candidates(sources, scores, query, top_k=None)
        for row in [*result.candidates, *result.known_controls]:
            trace = _trace(row, result, sources, world, scores, out)
            assert trace.ok, (query, row.drug_ec_id, trace.problems)


def test_a_dropped_block_is_caught_because_the_input_still_has_the_score(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    row = _row(result.candidates, "EC:3")  # both models score it
    no_matrix = replace(row, matrix=None, matrix_status="no_score", n_models=1)
    no_txgnn = replace(
        row, txgnn=None, txgnn_status="no_score", txgnn_reason="not_a_txgnn_drug", n_models=1
    )
    null_claim = replace(
        row, txgnn=None, txgnn_status="null_score", txgnn_reason="txgnn_score_is_null", n_models=1
    )
    for broken, expected in [
        (no_matrix, "MATRIX scores EC:3"),
        (no_txgnn, "TxGNN has no DB00003"),
        (null_claim, "is null, but the file has one"),
    ]:
        trace = _trace(broken, result, sources, world, scores, out)
        assert not trace.ok and any(expected in p for p in trace.problems), trace.problems


def test_a_row_claiming_a_score_the_input_lacks_is_caught(sources, world, on_disk):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "rheumatoid arthritis", top_k=None)
    row = _row(result.candidates, "EC:11")  # TxGNN only; MATRIX has no row for it
    bogus = replace(row, matrix=_row(result.known_controls, "EC:1").matrix, n_models=2)
    assert any("MATRIX" in p for p in _trace(bogus, result, sources, world, scores, out).problems)


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"txgnn": {"contraindication": 0.5}}, "contraindication"),
        ({"txgnn": {"txgnn_name": "Other"}}, "drug name"),
        ({"txgnn": {"percentile": 1.0}}, "percentile"),
        ({"matrix": {"percentile": 1.0}}, "MATRIX percentile"),
        ({"top": {"drug_name": "Other"}}, "drug list names it"),
        ({"top": {"drugbank_id": "DB09999"}}, "DrugBank id"),
        ({"top": {"matrix_label": "known_negative"}}, "MATRIX label"),
        ({"top": {"n_models": 1}}, "n_models"),
    ],
)
def test_a_wrong_value_anywhere_in_a_row_fails_its_trace(sources, world, on_disk, change, expected):
    scores, out = on_disk
    result = combine_candidates(sources, scores, "alzheimer disease")
    row = _row(result.candidates, "EC:3")
    (where, edit), *_ = change.items()
    changed = (
        replace(row, **edit)
        if where == "top"
        else replace(row, **{where: replace(getattr(row, where), **edit)})
    )
    trace = _trace(changed, result, sources, world, scores, out)
    assert not trace.ok and any(expected in p for p in trace.problems), trace.problems


# ---- review pass 1: small honesty fixes --------------------------------------------------------


def test_a_primekg_indication_on_a_merged_node_is_labelled_as_node_level(sources, frozen):
    merged = combine_candidates(sources, _with_known(frozen, "3_30", "DB00001"), ALZ)
    assert _row(merged.known_controls, "EC:1").known_basis == ["primekg:indication_on_merged_node"]
    plain = combine_candidates(sources, frozen, "rheumatoid arthritis")
    assert "primekg:indication" in _row(plain.known_controls, "EC:1").known_basis


def test_matrix_coverage_is_not_claimed_when_the_disease_never_resolved(sources, frozen):
    for query in ("RA", "zzzz"):
        result = combine_candidates(sources, frozen, query)
        assert result.status in ("choose", "unresolved")
        assert result.matrix.status == "not_checked"
    assert combine_candidates(sources, frozen, UNFROZEN).matrix.status == "not_covered"


def test_a_negative_top_k_is_refused_not_read_as_drop_the_last(sources, frozen):
    with pytest.raises(ValueError, match="top_k"):
        combine_candidates(sources, frozen, "rheumatoid arthritis", top_k=-1)
    assert combine_candidates(sources, frozen, "rheumatoid arthritis", top_k=0).candidates == []
