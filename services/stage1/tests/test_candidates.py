"""003a on a tiny hand-built world: five diseases, six drugs, two MATRIX shards."""

import json
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest
from test_matrix_store import _shard  # builds a frame with MATRIX's columns

from stage1.candidates import TRIAL_FLAGS, LocalSources, Snapshot, matrix_candidates, to_json
from stage1.crosswalk import PrimeKGCrosswalk
from stage1.disease_lookup import DiseaseLookup
from stage1.fetch_reference import sha256
from stage1.matrix_store import KNOWN_FLAGS, MatrixStore
from stage1.trace import trace_candidate

RA, MDS, ALZ, ALZ_SIBLING, IPF, MASH = (f"MONDO:{n:07d}" for n in (1, 2, 3, 30, 4, 5))
REVISION = "rev-matrix-1"


def _disease(mondo_id, name, synonyms=()):
    return {
        "id": mondo_id,
        "name": name,
        "synonyms": np.array(list(synonyms), dtype=object),
        "official_matrix_filter": True,
        "prevalence_world": None,
        "deleted": False,
    }


def _drug(n, name, deleted=False, reason=None, new_id=None):
    return {
        "id": f"EC:{n}",
        "name": name,
        "translator_id": f"CHEBI:{n}",
        "drugbank_id": f"DB{n:05d}",
        "deleted": deleted,
        "deleted_reason": reason,
        "new_id": new_id,
    }


# The real file has no null flag on any scored row, so the fixture sets every flag too.
NO_FLAGS = {flag: False for flag in (*KNOWN_FLAGS, *TRIAL_FLAGS, "is_known_negative")}


def _pair(disease, n, raw, transformed, **flags):
    return {
        **NO_FLAGS,
        "target": disease,
        "source": f"CHEBI:{n}",
        "source_ec_id": f"EC:{n}",
        "untransformed_treat_score": raw,
        "transformed_treat_score": transformed,
        **flags,
    }


def _label(disease, curie, positive):
    return {
        "target": disease,
        "source": curie,
        "source_ec_id": None,
        "untransformed_treat_score": float("nan"),
        "transformed_treat_score": float("nan"),
        "is_known_positive": positive,
        "is_known_negative": not positive,
        "y": int(positive),
    }


@pytest.fixture
def world(tmp_path):
    shards = tmp_path / "matrix_scores" / "data" / "scores"
    shards.mkdir(parents=True)
    # Transformed order for RA: 6, 5, 3, 1, 2, 4. Raw order: 2, 6, 5, 4, 3, 1.
    # Drug 1 is flagged as known. Drug 5 is deleted from the drug list; drug 6 is not in it.
    scored = [
        _pair(RA, 1, 0.20, 3.0, ec_indications_list=True, ec_indications_list_on_label=True),
        _pair(RA, 2, 0.95, 2.0, trial_sig_better=True),
        _pair(RA, 3, 0.50, 4.0),
        _pair(RA, 4, 0.60, 1.0),
        _pair(RA, 5, 0.70, 5.0),
        _pair(RA, 6, 0.80, 6.0),
        _pair(ALZ, 3, 0.40, 2.0),
        _pair(ALZ_SIBLING, 1, 0.90, 9.0),  # another disease PrimeKG folds into Alzheimer's node
        _pair(MASH, 2, 0.30, 1.5),
    ]
    labels = [
        _label(RA, "CHEBI:2", True),  # named through the drug list
        _label(RA, "UMLS:X", False),  # no drug-list entry, so no name
        _label(IPF, "CHEBI:1", True),  # IPF has a label but no score
    ]
    _shard(scored[:5]).to_parquet(shards / "a.parquet")
    _shard(scored[5:] + labels).to_parquet(shards / "b.parquet")

    manifest = tmp_path / "matrix_manifest.json"
    manifest.write_text(
        json.dumps(
            {
                "revision": REVISION,
                "shards": {p.name: {"sha256": sha256(p)} for p in sorted(shards.glob("*.parquet"))},
            }
        )
    )
    diseases = pd.DataFrame(
        [
            _disease(RA, "Rheumatoid arthritis", ["RA"]),
            _disease(MDS, "Myelodysplastic syndrome", ["RA"]),
            _disease(ALZ, "Alzheimer disease", ["Alzheimer's disease"]),
            _disease(IPF, "Idiopathic pulmonary fibrosis"),
            _disease(MASH, "Metabolic dysfunction-associated steatohepatitis", ["NASH"]),
        ]
    )
    drugs = pd.DataFrame(
        [
            _drug(1, "Sulfasalazine"),
            _drug(2, "Prednisolone"),
            _drug(3, "Teriflunomide"),
            _drug(4, "Felbinac"),
            _drug(5, "Ergonovine", deleted=True, reason="synonym of EC:4", new_id="EC:4"),
        ]
    )
    nodes = pd.DataFrame(
        [
            {"node_index": 1, "node_id": "1", "node_type": "disease", "node_name": "ra"},
            {"node_index": 2, "node_id": "3_30", "node_type": "disease", "node_name": "alz"},
        ]
    )
    sources = LocalSources(
        store=MatrixStore.build(tmp_path / "m.duckdb", str(shards / "*.parquet")),
        lookup=DiseaseLookup(diseases),
        drugs=drugs,
        snapshot=Snapshot(REVISION, "disease-rev", "drug-rev"),
        crosswalk=PrimeKGCrosswalk(nodes),
    )
    return sources, tmp_path / "matrix_scores", manifest


def _ids(rows):
    return [row.drug_ec_id for row in rows]


# --- the five development inputs -------------------------------------------------------------


def test_normal_query_splits_candidates_controls_and_exclusions(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis")
    assert result.status == "ok"
    assert result.disease.mondo_id == RA
    assert result.score_variant == "transformed"
    assert _ids(result.candidates) == ["EC:3", "EC:2", "EC:4"]
    assert _ids(result.known_controls) == ["EC:1"]
    assert _ids(result.excluded) == ["EC:6", "EC:5"]


def test_synonym_resolves_and_says_so(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "NASH")
    assert result.status == "ok"
    assert result.disease.mondo_id == MASH
    assert result.disease.match_type == "synonym"
    assert _ids(result.candidates) == ["EC:2"]


def test_ambiguous_name_returns_choices_and_no_candidates(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "RA")
    assert result.status == "choose"
    assert {choice.mondo_id for choice in result.choices} == {RA, MDS}
    assert result.disease is None and result.coverage is None
    assert not (result.candidates or result.known_controls or result.excluded)


def test_merged_node_stays_one_disease_and_names_the_group(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "Alzheimer's disease")
    assert result.status == "ok"
    assert result.disease.mondo_id == ALZ
    # The sibling's drug-1 row (score 9.0) must not leak into the answer for Alzheimer disease.
    assert _ids(result.candidates) == ["EC:3"]
    assert result.coverage.n_scored_drugs == 1
    assert result.primekg_group.member_mondo_ids == [ALZ, ALZ_SIBLING]


def test_uncovered_disease_returns_coverage_not_candidates_or_an_error(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "idiopathic pulmonary fibrosis")
    assert result.status == "not_covered"
    assert result.disease.mondo_id == IPF
    assert result.coverage.n_scored_drugs == 0
    assert result.coverage.n_unscored_known_positive == 1  # MATRIX knows a label, has no score
    assert not (result.candidates or result.known_controls or result.excluded)


# --- what each row says -----------------------------------------------------------------------


def test_ranks_count_every_scored_drug_but_candidate_ranks_skip_the_rest(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis")
    assert [
        (c.drug_ec_id, c.rank_in_disease, c.rank_among_candidates) for c in result.candidates
    ] == [
        ("EC:3", 3, 1),
        ("EC:2", 5, 2),
        ("EC:4", 6, 3),
    ]
    assert result.known_controls[0].rank_in_disease == 4
    assert result.known_controls[0].rank_among_candidates is None
    assert result.coverage.n_scored_drugs == 6


def test_raw_variant_orders_by_the_raw_score_and_says_so(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis", variant="raw")
    assert _ids(result.candidates) == ["EC:2", "EC:4", "EC:3"]
    assert {c.score_variant for c in result.candidates} == {"raw"}
    assert result.candidates[0].score == 0.95


def test_a_drug_the_list_deleted_or_lacks_is_excluded_with_its_reason(world):
    sources, _, _ = world
    missing, deleted = matrix_candidates(sources, "rheumatoid arthritis").excluded
    assert (missing.eligible, missing.eligibility_reason) == (False, "not_in_drug_list")
    assert missing.drug_name is None and missing.drugbank_id is None
    assert deleted.eligibility_reason == "deleted_in_drug_list: synonym of EC:4 (replaced by EC:4)"
    assert deleted.drug_name == "Ergonovine"  # still named: the reason is shown, not hidden


def test_known_flags_and_trial_flags_are_carried_per_row(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis")
    control = result.known_controls[0]
    assert control.already_known
    assert control.known_flags["ec_indications_list_on_label"] is True
    assert control.known_flags["off_label"] is False
    prednisolone = result.candidates[1]
    assert not prednisolone.already_known
    assert prednisolone.trial_flags["trial_sig_better"] is True
    assert prednisolone.drugbank_id == "DB00002"


def test_unscored_known_labels_keep_no_score_and_name_only_what_the_list_knows(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis")
    assert [(u.drug_curie, u.drug_ec_id, u.drug_name, u.label) for u in result.unscored_known] == [
        ("CHEBI:2", "EC:2", "Prednisolone", "known_positive"),
        ("UMLS:X", None, None, "known_negative"),
    ]
    assert (
        result.coverage.n_unscored_known_positive,
        result.coverage.n_unscored_known_negative,
    ) == (1, 1)


def test_top_k_cuts_candidates_but_coverage_keeps_the_full_count(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis", top_k=2)
    assert _ids(result.candidates) == ["EC:3", "EC:2"]
    assert result.coverage.n_candidates == 3
    assert _ids(result.known_controls) == ["EC:1"]


def test_result_carries_the_snapshot_and_serialises_to_plain_json(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis")
    assert result.snapshot_id == REVISION
    assert result.reference_revisions == {"disease_list": "disease-rev", "drug_list": "drug-rev"}
    assert json.loads(to_json(result))["candidates"][0]["drug_ec_id"] == "EC:3"


# --- queries that must not be guessed ---------------------------------------------------------


def test_a_close_match_is_offered_as_a_choice_never_picked(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritiss")
    assert result.status == "choose"
    assert result.choices[0].mondo_id == RA
    assert result.disease is None and not result.candidates


def test_a_query_that_matches_nothing_is_unresolved(world):
    sources, _, _ = world
    result = matrix_candidates(sources, "zzzz")
    assert (result.status, result.choices, result.disease) == ("unresolved", [], None)


def test_an_unknown_variant_is_rejected(world):
    sources, _, _ = world
    with pytest.raises(ValueError, match="variant"):
        matrix_candidates(sources, "rheumatoid arthritis", variant="mean")


def test_without_a_crosswalk_no_group_is_reported(world):
    sources, _, _ = world
    sources.crosswalk = None
    assert matrix_candidates(sources, "Alzheimer's disease").primekg_group is None


# --- tracing a row to the pinned shards -------------------------------------------------------


def _trace(world, candidate, **kwargs):
    _, matrix_dir, manifest = world
    return trace_candidate(
        candidate,
        kwargs.pop("mondo_id", RA),
        snapshot_id=kwargs.pop("snapshot_id", REVISION),
        matrix_dir=matrix_dir,
        manifest_path=manifest,
    )


@pytest.mark.parametrize("variant", ["transformed", "raw"])
def test_every_returned_row_traces_to_a_pinned_shard(world, variant):
    sources, _, _ = world
    result = matrix_candidates(sources, "rheumatoid arthritis", variant=variant)
    rows = [*result.candidates, *result.known_controls, *result.excluded]
    assert len(rows) == 6
    for row in rows:
        trace = _trace(world, row)
        assert trace.ok, trace.problems
        assert trace.shard.endswith(".parquet")


def test_trace_catches_a_score_a_flag_a_rank_and_a_missing_row(world):
    sources, _, _ = world
    row = matrix_candidates(sources, "rheumatoid arthritis").candidates[0]
    assert "transformed_treat_score" in _trace(world, replace(row, score=row.score + 1)).problems[0]
    flags = {**row.known_flags, "off_label": True}
    assert "off_label" in _trace(world, replace(row, known_flags=flags)).problems[0]
    assert "recomputed rank is 3" in _trace(world, replace(row, rank_in_disease=1)).problems[0]
    gone = _trace(world, replace(row, drug_ec_id="EC:99"))
    assert not gone.ok and gone.shard is None and "found 0 raw rows" in gone.problems[0]


def test_trace_catches_a_wrong_snapshot_and_a_shard_that_no_longer_matches(world):
    sources, _, manifest = world
    row = matrix_candidates(sources, "rheumatoid arthritis").candidates[0]
    assert "rev-other" in _trace(world, row, snapshot_id="rev-other").problems[0]

    data = json.loads(manifest.read_text())
    for entry in data["shards"].values():
        entry["sha256"] = "0" * 64
    manifest.write_text(json.dumps(data))
    assert "does not match its manifest SHA-256" in _trace(world, row).problems[0]
