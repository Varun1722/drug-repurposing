"""007d known-treatment overlap: the pure ranking on hand-built knowledge, and the wrapper on the
hand-built world of 003a. Written from the 007d contract and its shared interface, not from the code.

The pure ranking is checked against the committed hand computation
(tests/fixtures/treatment_overlap_tiny.json) and against Gate A's comparator,
`baselines.similar_disease_scores`, a second code path. The wrapper is checked on 003a's world:
RA's node `1` knows drugs 1 and 2, IPF (no PrimeKG node) knows drug 1, nothing else is known.
The wrapper's per-member fields (S1 `trained_negative_for`, S2 `known_for_mondo_ids`) are checked
against the knowledge loaded with no crosswalk, where every MATRIX target is its own group.
"""

import json
import math
import shutil
import threading
import time
from dataclasses import asdict, replace
from pathlib import Path

import duckdb
import pytest
from test_baselines import knowledge
from test_candidates import ALZ, ALZ_SIBLING, IPF, MASH, RA, REVISION, _label, world  # noqa: F401
from test_matrix_store import _shard

from stage1 import baselines
from stage1 import treatment_overlap as overlap_module
from stage1.baselines import (
    PoolDrug,
    group_similarity,
    load_knowledge,
    rank_spans,
    similar_disease_scores,
)
from stage1.matrix_store import MatrixStore
from stage1.treatment_overlap import (
    DUCKDB_MEMORY_LIMIT,
    DUCKDB_THREADS,
    InvariantError,
    OverCapError,
    QueryTimeoutError,
    configure_duckdb,
    load_knowledge_bounded,
    rank_by_overlap,
    to_json,
    treatment_overlap,
)

TINY = json.loads(
    (Path(__file__).parent / "fixtures" / "treatment_overlap_tiny.json").read_text(encoding="utf-8")
)
T = TINY["target_group"]
EXPECTED = TINY["expected"]
TINY_KNOWN = replace(
    knowledge({group: set(drugs) for group, drugs in TINY["knowledge"]["drugs_of"].items()}),
    n_dropped=TINY["knowledge"]["n_dropped"],
)
LIVE = TINY["live"]
POOL = TINY["common_pool"]

NO_KNOWN = "no_known_drug_for_the_disease"
NO_SIMILAR = "no_similar_disease"
NO_OTHER_DRUG = "no_similar_disease_knows_another_drug"

NODES_SHA = "ab" * 32
LAST_MODIFIED = "2026-07-01T10:24:15+00:00"

# The pure ranking knows no labels, so its trained-negative fields (if any) are the wrapper's to
# check; here only the fields the hand computation fixes are compared.
ROW_KEYS = ("drug_ec_id", "score", "rank", "rank_lo", "rank_hi", "tied", "in_common_pool",
            "donor_group_ids")  # fmt: skip
DONOR_KEYS = ("group_id", "n_known", "n_shared", "jaccard")
POPULATION_KEYS = ("n_live", "n_controls", "n_universe", "n_supported", "n_unsupported",
                   "n_returned")  # fmt: skip


def comparator(known, target_group, drugs) -> dict[str, float]:
    """Gate A's own scores for these drugs, rounded the way the contract compares them."""
    scores = similar_disease_scores(
        known, target_group, [PoolDrug(d, d, None, None) for d in drugs]
    )
    return {d: round(s, baselines.SCORE_DECIMALS) for d, s in scores.items()}


def pick(obj, keys) -> dict:
    whole = asdict(obj)
    return {k: whole[k] for k in keys}


def rows_of(ranking) -> list[dict]:
    return [pick(row, ROW_KEYS) for row in ranking.rows]


def donors_of(ranking) -> list[dict]:
    return [pick(donor, DONOR_KEYS) for donor in ranking.donors]


def population_of(ranking) -> dict:
    return pick(ranking.population, POPULATION_KEYS)


# --- the hand-built fixture, every number ----------------------------------------------------


@pytest.mark.parametrize("top_k", ["10", "2", "0"])
def test_the_hand_built_world_gives_every_hand_computed_number(top_k):
    case = EXPECTED["by_top_k"][top_k]
    ranking = rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=int(top_k))
    assert (ranking.status, ranking.reason) == ("ok", None)
    assert ranking.controls == EXPECTED["controls"]
    assert ranking.n_donors == EXPECTED["n_donors"]
    assert rows_of(ranking) == case["rows"]
    assert [d.group_id for d in ranking.donors] == case["donor_group_ids"]
    by_id = {d["group_id"]: d for d in EXPECTED["donors"]}
    assert donors_of(ranking) == [by_id[g] for g in case["donor_group_ids"]]
    assert population_of(ranking) == {**EXPECTED["population"], "n_returned": case["n_returned"]}
    assert asdict(ranking.common_pool) == EXPECTED["common_pool"]


def test_a_cut_inside_a_tie_keeps_the_lowest_id_and_shows_the_tie_continues():
    rows = rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=2).rows
    assert [r.drug_ec_id for r in rows] == ["EC:00004", "EC:00006"]
    assert (rows[1].rank, rows[1].rank_lo, rows[1].rank_hi, rows[1].tied) == (2, 2, 3, True)


def test_every_universe_drug_agrees_with_the_comparator_and_score_zero_is_never_returned():
    ranking = rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=100)
    universe = sorted(set(LIVE) - set(EXPECTED["controls"]))
    gate_a = comparator(TINY_KNOWN, T, universe)
    assert {r.drug_ec_id: r.score for r in ranking.rows} == {d: s for d, s in gate_a.items() if s}
    assert sorted(d for d, s in gate_a.items() if s == 0) == EXPECTED["unsupported"]
    assert all(r.score > 0 for r in ranking.rows)
    assert ranking.population.n_unsupported == len(EXPECTED["unsupported"])
    # The tie spans are the comparator's own spans over the supported drugs.
    spans = rank_spans({d: s for d, s in gate_a.items() if s})
    assert {r.drug_ec_id: (r.rank, r.rank_lo, r.rank_hi) for r in ranking.rows} == spans


def test_the_self_group_and_a_group_sharing_nothing_are_never_donors():
    ranking = rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=100)
    donors = {d.group_id for d in ranking.donors}
    assert set(EXPECTED["not_donors"]).isdisjoint(donors)
    assert all(set(EXPECTED["not_donors"]).isdisjoint(r.donor_group_ids) for r in ranking.rows)
    assert set(group_similarity(TINY_KNOWN, T)) == donors  # every donor sits behind some row here


def test_no_control_and_no_drug_outside_the_live_list_is_a_row():
    # Suppose a donor knew a drug that is not live (the loader drops such pairs; this one did not).
    known = knowledge(
        {g: set(v) | ({"EC:00010"} if g == "MONDO:0000002" else set())
         for g, v in TINY["knowledge"]["drugs_of"].items()}
    )  # fmt: skip
    rows = rank_by_overlap(known, T, LIVE, POOL, top_k=100).rows
    ids = {r.drug_ec_id for r in rows}
    assert "EC:00010" not in ids
    assert ids.isdisjoint(EXPECTED["controls"])


def test_a_merged_node_makes_its_siblings_drugs_controls_and_never_donates_to_itself():
    # Two MONDO ids folded into PrimeKG node N: one knows X, its sibling knows Y.
    merge = {"M1": "N", "M2": "N"}
    pairs = [("M1", "X"), ("M2", "Y"), ("O", "X"), ("O", "Z"), ("P", "Y")]
    by_group: dict[str, set[str]] = {}
    for mondo, drug in pairs:
        by_group.setdefault(merge.get(mondo, mondo), set()).add(drug)
    known = knowledge(by_group)
    ranking = rank_by_overlap(known, "N", ["W", "X", "Y", "Z"], ["W", "Y", "Z"], top_k=10)
    assert ranking.controls == ["X", "Y"]  # the sibling's drug Y is a control, not a candidate
    assert ranking.n_donors == 2  # O (1/3) and P (1/2); P carries only the control Y
    assert donors_of(ranking) == [{"group_id": "O", "n_known": 2, "n_shared": 1, "jaccard": 1 / 3}]
    assert rows_of(ranking) == [
        {"drug_ec_id": "Z", "score": 0.333333333, "rank": 1, "rank_lo": 1, "rank_hi": 1,
         "tied": False, "in_common_pool": True, "donor_group_ids": ["O"]}
    ]  # fmt: skip
    assert population_of(ranking) == {
        "n_live": 4, "n_controls": 2, "n_universe": 2, "n_supported": 1, "n_unsupported": 1,
        "n_returned": 1,
    }  # fmt: skip
    assert asdict(ranking.common_pool) == {
        "n_pool": 3, "n_supported": 1, "n_unsupported": 1, "n_controls": 1
    }  # fmt: skip


# --- no evidence, each for its own reason ----------------------------------------------------


def test_a_disease_with_no_known_drug_is_no_evidence_with_no_rows_and_no_zero_scores():
    ranking = rank_by_overlap(TINY_KNOWN, "MONDO:0000099", LIVE, POOL, top_k=10)
    assert (ranking.status, ranking.reason) == ("no_evidence", NO_KNOWN)
    assert ranking.rows == [] and ranking.donors == [] and ranking.controls == []
    assert ranking.n_donors == 0
    assert population_of(ranking) == {
        "n_live": 9, "n_controls": 0, "n_universe": 9, "n_supported": 0, "n_unsupported": 9,
        "n_returned": 0,
    }  # fmt: skip
    assert asdict(ranking.common_pool) == {
        "n_pool": 3, "n_supported": 0, "n_unsupported": 3, "n_controls": 0
    }  # fmt: skip


def test_known_drugs_but_no_group_sharing_one_is_no_similar_disease():
    ranking = rank_by_overlap(knowledge({"T": {"A"}, "S": {"B"}}), "T", ["A", "B"], ["B"], top_k=10)
    assert (ranking.status, ranking.reason) == ("no_evidence", NO_SIMILAR)
    assert ranking.controls == ["A"] and ranking.n_donors == 0
    assert ranking.rows == [] and ranking.donors == []
    assert (ranking.population.n_supported, ranking.population.n_unsupported) == (0, 1)


def test_donors_that_share_only_controls_are_no_similar_disease_knows_another_drug():
    known = knowledge({"T": {"A", "B"}, "S": {"A"}, "U": {"B"}})
    ranking = rank_by_overlap(known, "T", ["A", "B", "C"], ["C"], top_k=10)
    assert (ranking.status, ranking.reason) == ("no_evidence", NO_OTHER_DRUG)
    assert ranking.n_donors == 2  # counted, but behind no returned row
    assert ranking.rows == [] and ranking.donors == []
    assert ranking.controls == ["A", "B"]
    assert (ranking.population.n_supported, ranking.population.n_unsupported) == (0, 1)


# --- ties ------------------------------------------------------------------------------------


def test_two_drugs_reached_through_different_donor_sets_with_equal_sums_tie():
    # T knows a, b, c, d. S1 {a, b, x}: 2/5. S2 {a, y} and S3 {b, y}: 1/5 each, so y sums to 2/5.
    known = knowledge({"T": {"a", "b", "c", "d"}, "S1": {"a", "b", "x"}, "S2": {"a", "y"},
                       "S3": {"b", "y"}})  # fmt: skip
    ranking = rank_by_overlap(known, "T", ["a", "b", "c", "d", "x", "y"], [], top_k=10)
    assert [
        (r.drug_ec_id, r.score, r.rank, r.rank_lo, r.rank_hi, r.tied) for r in ranking.rows
    ] == [
        ("x", 0.4, 1, 1, 2, True),
        ("y", 0.4, 2, 1, 2, True),
    ]
    assert [r.donor_group_ids for r in ranking.rows] == [["S1"], ["S2", "S3"]]
    assert [d.group_id for d in ranking.donors] == ["S1", "S2", "S3"]


def test_a_sum_that_differs_from_its_tie_in_the_last_bits_still_ties():
    # T knows t1..t3. A: 1/10, B: 1/5 (both carry p); C: 3/10 (carries q). Fillers are not live.
    known = knowledge({
        "T": {"t1", "t2", "t3"},
        "A": {"t1", "p", *(f"f{i}" for i in range(6))},
        "B": {"t2", "p", "g0"},
        "C": {"t1", "t2", "t3", "q", *(f"h{i}" for i in range(6))},
    })  # fmt: skip
    assert math.fsum([1 / 10, 1 / 5]) != 3 / 10  # the premise: the raw sums differ
    ranking = rank_by_overlap(known, "T", ["p", "q", "t1", "t2", "t3"], [], top_k=10)
    assert [(r.drug_ec_id, r.score, r.rank_lo, r.rank_hi, r.tied) for r in ranking.rows] == [
        ("p", 0.3, 1, 2, True),
        ("q", 0.3, 1, 2, True),
    ]


@pytest.mark.parametrize("top_k", [-1, 101])
def test_top_k_outside_0_to_100_is_refused(top_k):
    with pytest.raises(ValueError):
        rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=top_k)


def test_a_score_the_comparator_disagrees_with_is_an_invariant_error_not_a_result(monkeypatch):
    real = similar_disease_scores

    def off(known, target_group, pool):
        return {d: s + 1e-6 for d, s in real(known, target_group, pool).items()}

    monkeypatch.setattr(baselines, "similar_disease_scores", off)
    monkeypatch.setattr(overlap_module, "similar_disease_scores", off, raising=False)
    with pytest.raises(InvariantError):
        rank_by_overlap(TINY_KNOWN, T, LIVE, POOL, top_k=10)


# --- the wrapper on 003a's world -------------------------------------------------------------


@pytest.fixture
def sources(world):  # noqa: F811
    return world[0]


@pytest.fixture
def shards(world):  # noqa: F811
    return world[1] / "data" / "scores"


def run(sources, query: str, *, top_k: int = 10, known=None) -> dict:
    known = known if known is not None else load_knowledge(sources)
    result = treatment_overlap(
        sources, known, query, top_k=top_k, nodes_sha256=NODES_SHA,
        matrix_last_modified=LAST_MODIFIED,
    )  # fmt: skip
    return json.loads(to_json(result))


def with_labels(tmp_path, shards, sources, name: str, *labels):
    """A copy of the world whose MATRIX snapshot carries extra training labels."""
    copy = tmp_path / name
    shutil.copytree(shards, copy)
    _shard(list(labels)).to_parquet(copy / "z.parquet")
    return replace(sources, store=MatrixStore.build(tmp_path / f"{name}.duckdb", str(copy / "*")))


def known_by_member(sources) -> dict[str, frozenset[str]]:
    """Known drugs per MATRIX target: the same loader with no crosswalk, so nothing is merged."""
    return load_knowledge(replace(sources, crosswalk=None)).drugs_of


WIRE_KEYS = {
    "schema_version", "source", "query", "status", "reason", "disease", "choices", "group",
    "snapshot", "settings", "knowledge", "population", "common_pool", "n_donors", "donors", "rows",
    "controls",
}  # fmt: skip
SETTINGS = {
    "top_k_max": 100,
    "score_decimals": 9,
    "similarity": "jaccard",
    "donor_exclusions": ["self_group"],
    "tie_break": "score_desc_then_drug_ec_id_asc",
    "controls_basis": "matrix_snapshot_known_positives",
}


def drug(n: int, name: str) -> dict:
    return {"drug_ec_id": f"EC:{n}", "drug_name": name, "drug_curie": f"CHEBI:{n}",
            "drugbank_id": f"DB{n:05d}"}  # fmt: skip


def control(n: int, name: str, *known_for: str) -> dict:
    return {**drug(n, name), "known_for_mondo_ids": list(known_for)}


def assert_unresolved_shape(out: dict) -> None:
    assert out["reason"] is None and out["disease"] is None and out["group"] is None
    assert out["population"] is None and out["common_pool"] is None and out["n_donors"] is None
    assert out["donors"] == [] and out["rows"] == [] and out["controls"] == []
    assert out["snapshot"] and out["settings"] and out["knowledge"]


def assert_controls_are_the_members_known_drugs(sources, out: dict) -> None:
    """S2: each control names exactly the members it is known for; their union is the controls."""
    by_member = known_by_member(sources)
    members = out["group"]["member_mondo_ids"]
    expected = {}
    for member in members:
        for ec_id in by_member.get(member, ()):
            expected.setdefault(ec_id, []).append(member)
    assert {c["drug_ec_id"]: c["known_for_mondo_ids"] for c in out["controls"]} == {
        ec_id: sorted(found) for ec_id, found in expected.items()
    }
    assert all(c["known_for_mondo_ids"] for c in out["controls"])


def test_an_ambiguous_name_asks_to_choose_and_ranks_nothing(sources):
    out = run(sources, "RA")
    assert out["status"] == "choose"
    assert {c["mondo_id"] for c in out["choices"]} == {RA, "MONDO:0000002"}
    assert_unresolved_shape(out)


def test_a_close_name_is_offered_as_a_choice_never_picked(sources):
    out = run(sources, "rheumatoid arthritiss")
    assert out["status"] == "choose" and out["choices"][0]["mondo_id"] == RA
    assert_unresolved_shape(out)


def test_a_name_that_matches_nothing_is_unresolved(sources):
    out = run(sources, "zzzz")
    assert (out["status"], out["choices"]) == ("unresolved", [])
    assert_unresolved_shape(out)


def test_a_disease_with_no_primekg_node_is_its_own_group_and_borrows_from_others(sources):
    out = run(sources, "idiopathic pulmonary fibrosis")
    assert (out["status"], out["reason"]) == ("ok", None)
    assert out["disease"]["mondo_id"] == IPF
    assert out["group"] == {"group_id": IPF, "basis": "mondo_id", "member_mondo_ids": [IPF]}
    assert out["controls"] == [control(1, "Sulfasalazine", IPF)]
    # RA's node knows drugs 1 and 2 and shares drug 1: Jaccard 1 / (1 + 2 - 1).
    assert out["donors"] == [
        {"group_id": "1", "basis": "primekg_node", "name": "ra", "n_known": 2, "n_shared": 1,
         "jaccard": 0.5}
    ]  # fmt: skip
    assert out["n_donors"] == 1
    assert out["rows"] == [
        {**drug(2, "Prednisolone"), "score": 0.5, "rank": 1, "rank_lo": 1, "rank_hi": 1,
         "tied": False, "in_common_pool": False, "trained_negative_for": [],
         "donor_group_ids": ["1"]}
    ]  # fmt: skip
    # Live: drugs 1-4 (5 is deleted, 6 is not on the list). MATRIX scores nothing for IPF.
    assert out["population"] == {"n_live": 4, "n_controls": 1, "n_universe": 3, "n_supported": 1,
                                 "n_unsupported": 2, "n_returned": 1,
                                 "n_trained_negative": 0}  # fmt: skip
    assert out["common_pool"] == {"n_pool": 0, "n_supported": 0, "n_unsupported": 0,
                                  "n_controls": 0}  # fmt: skip


def test_donors_that_know_only_controls_leave_a_primekg_disease_with_no_evidence(sources):
    out = run(sources, "rheumatoid arthritis")
    assert (out["status"], out["reason"]) == ("no_evidence", NO_OTHER_DRUG)
    assert out["group"] == {"group_id": "1", "basis": "primekg_node", "member_mondo_ids": [RA]}
    # Drug 1 by its flag on RA's scored row, drug 2 by RA's positive label.
    assert out["controls"] == [control(1, "Sulfasalazine", RA), control(2, "Prednisolone", RA)]
    assert out["n_donors"] == 1 and out["donors"] == [] and out["rows"] == []
    # RA's negative label is on UMLS:X, which no live drug carries: no trained negative.
    assert out["population"] == {"n_live": 4, "n_controls": 2, "n_universe": 2, "n_supported": 0,
                                 "n_unsupported": 2, "n_returned": 0,
                                 "n_trained_negative": 0}  # fmt: skip
    # The pool is drugs 2, 3 and 4 (drug 1 is flagged); drug 2 is a control.
    assert out["common_pool"] == {"n_pool": 3, "n_supported": 0, "n_unsupported": 2,
                                  "n_controls": 1}  # fmt: skip
    assert_controls_are_the_members_known_drugs(sources, out)


@pytest.mark.parametrize(
    ("query", "group", "basis", "members"),
    [
        ("Alzheimer disease", "3_30", "primekg_node", [ALZ, ALZ_SIBLING]),
        ("NASH", MASH, "mondo_id", [MASH]),
    ],
)
def test_a_disease_absent_from_the_knowledge_is_no_evidence_without_a_score(
    sources, query, group, basis, members
):
    out = run(sources, query)
    assert (out["status"], out["reason"]) == ("no_evidence", NO_KNOWN)
    assert out["group"] == {"group_id": group, "basis": basis, "member_mondo_ids": members}
    assert out["controls"] == [] and out["donors"] == [] and out["rows"] == []
    assert out["n_donors"] == 0
    assert out["population"]["n_supported"] == 0 and out["population"]["n_returned"] == 0
    assert out["population"]["n_trained_negative"] == 0
    assert '"score"' not in to_json(
        treatment_overlap(sources, load_knowledge(sources), query, top_k=10,
                          nodes_sha256=NODES_SHA, matrix_last_modified=LAST_MODIFIED)
    )  # fmt: skip


def test_a_merged_node_on_the_world_keeps_its_siblings_drugs_as_controls(tmp_path, shards, sources):
    # Alzheimer disease knows drug 3; its PrimeKG sibling knows drug 1 and was trained negative
    # for drug 2.
    merged = with_labels(
        tmp_path, shards, sources, "merged",
        _label(ALZ, "CHEBI:3", True), _label(ALZ_SIBLING, "CHEBI:1", True),
        _label(ALZ_SIBLING, "CHEBI:2", False),
    )  # fmt: skip
    out = run(merged, "Alzheimer disease")
    assert out["status"] == "ok"
    assert out["group"]["member_mondo_ids"] == [ALZ, ALZ_SIBLING]
    # S2: the sibling-only control names only the sibling.
    assert out["controls"] == [control(1, "Sulfasalazine", ALZ_SIBLING),
                               control(3, "Teriflunomide", ALZ)]  # fmt: skip
    assert_controls_are_the_members_known_drugs(merged, out)
    # Node 1 {1, 2}: 1/3. IPF {1}: 1/2, but it carries only the control drug 1.
    assert out["n_donors"] == 2
    assert out["donors"] == [
        {"group_id": "1", "basis": "primekg_node", "name": "ra", "n_known": 2, "n_shared": 1,
         "jaccard": 1 / 3}
    ]  # fmt: skip
    assert [
        (r["drug_ec_id"], r["score"], r["trained_negative_for"], r["donor_group_ids"])
        for r in out["rows"]
    ] == [("EC:2", 0.333333333, [ALZ_SIBLING], ["1"])]
    assert out["population"]["n_trained_negative"] == 1
    assert all(
        g not in ("3_30", ALZ, ALZ_SIBLING) for r in out["rows"] for g in r["donor_group_ids"]
    )
    # MATRIX scores drug 3 for Alzheimer disease, unflagged: it is in the pool, and a control.
    assert out["common_pool"] == {"n_pool": 1, "n_supported": 0, "n_unsupported": 0,
                                  "n_controls": 1}  # fmt: skip


def test_a_trained_negative_is_ranked_names_its_members_and_is_counted(tmp_path, shards, sources):
    # IPF was trained negative for drug 2 (a supported row) and drug 4 (supported by no donor);
    # MASH, not a member, was trained negative for drug 3.
    negatives = with_labels(
        tmp_path, shards, sources, "negatives",
        _label(IPF, "CHEBI:2", False), _label(IPF, "CHEBI:4", False),
        _label(MASH, "CHEBI:3", False),
    )  # fmt: skip
    out = run(negatives, "idiopathic pulmonary fibrosis")
    assert out["status"] == "ok"
    # Not a known use: drug 2 keeps its row and its score, and says what MATRIX was trained on.
    assert [(r["drug_ec_id"], r["score"], r["trained_negative_for"]) for r in out["rows"]] == [
        ("EC:2", 0.5, [IPF])
    ]
    assert [c["drug_ec_id"] for c in out["controls"]] == ["EC:1"]
    # Counted over the universe, so the unsupported drug 4 counts too; drug 3 does not.
    assert out["population"]["n_trained_negative"] == 2
    assert out["population"]["n_universe"] == 3


def test_a_trained_negative_past_top_k_is_still_counted(tmp_path, shards, sources):
    negatives = with_labels(tmp_path, shards, sources, "cut", _label(IPF, "CHEBI:2", False))
    out = run(negatives, "idiopathic pulmonary fibrosis", top_k=0)
    assert (out["status"], out["rows"]) == ("ok", [])
    assert out["population"]["n_trained_negative"] == 1


def test_a_donor_from_another_vocabulary_is_kept_with_its_basis_and_no_name(
    tmp_path, shards, sources
):
    # A MATRIX target that is neither a MONDO id nor a PrimeKG node knows drugs 1 and 4.
    other = with_labels(
        tmp_path, shards, sources, "umls",
        _label("UMLS:C0000001", "CHEBI:1", True), _label("UMLS:C0000001", "CHEBI:4", True),
    )  # fmt: skip
    out = run(other, "idiopathic pulmonary fibrosis")
    assert out["donors"] == [
        {"group_id": "1", "basis": "primekg_node", "name": "ra", "n_known": 2, "n_shared": 1,
         "jaccard": 0.5},
        {"group_id": "UMLS:C0000001", "basis": "other_vocabulary", "name": None, "n_known": 2,
         "n_shared": 1, "jaccard": 0.5},
    ]  # fmt: skip
    assert [(r["drug_ec_id"], r["rank_lo"], r["rank_hi"], r["donor_group_ids"])
            for r in out["rows"]] == [
        ("EC:2", 1, 2, ["1"]),
        ("EC:4", 1, 2, ["UMLS:C0000001"]),
    ]  # fmt: skip


def test_a_known_pair_on_a_drug_that_is_not_live_is_dropped_counted_and_never_a_link(sources):
    before = run(sources, "idiopathic pulmonary fibrosis")
    assert [r["drug_ec_id"] for r in before["rows"]] == ["EC:2"]
    drugs = sources.drugs.copy()
    drugs.loc[drugs["id"] == "EC:2", "deleted"] = True  # RA's labelled drug 2 leaves the list
    gone = replace(sources, drugs=drugs)
    after = run(gone, "idiopathic pulmonary fibrosis", known=load_knowledge(gone))
    assert after["knowledge"]["n_dropped_not_live"] == 1
    assert (after["status"], after["reason"]) == ("no_evidence", NO_OTHER_DRUG)
    assert after["rows"] == [] and "EC:2" not in json.dumps(after["controls"])
    assert after["population"]["n_live"] == 3


def test_one_label_added_to_a_copy_of_the_world_changes_the_result(tmp_path, shards, sources):
    before = run(sources, "rheumatoid arthritis")
    assert before["status"] == "no_evidence"
    more = with_labels(tmp_path, shards, sources, "more", _label(IPF, "CHEBI:3", True))
    after = run(more, "rheumatoid arthritis")
    assert after != before
    assert (after["status"], after["reason"]) == ("ok", None)
    assert after["knowledge"]["n_pairs"] == before["knowledge"]["n_pairs"] + 1
    # IPF now knows {1, 3} and shares drug 1 with RA's {1, 2}: 1/3, carried to drug 3.
    assert after["donors"] == [{"group_id": IPF, "basis": "mondo_id",
                                "name": "Idiopathic pulmonary fibrosis", "n_known": 2,
                                "n_shared": 1, "jaccard": 1 / 3}]  # fmt: skip
    assert [(r["drug_ec_id"], r["score"], r["in_common_pool"]) for r in after["rows"]] == [
        ("EC:3", 0.333333333, True)
    ]


def test_the_result_echoes_its_snapshot_pins_settings_and_knowledge(sources):
    out = run(sources, "idiopathic pulmonary fibrosis", top_k=3)
    assert set(out) == WIRE_KEYS
    assert (out["schema_version"], out["source"]) == (1, "treatment_overlap")
    assert out["query"] == "idiopathic pulmonary fibrosis"
    assert out["snapshot"] == {
        "matrix_revision": REVISION,
        "matrix_last_modified": LAST_MODIFIED,
        "drug_list_revision": "drug-rev",
        "disease_list_revision": "disease-rev",
        "nodes_sha256": NODES_SHA,
    }
    assert out["settings"] == {"top_k": 3, **SETTINGS}
    # RA's flagged drug 1, RA's labelled drug 2, IPF's labelled drug 1.
    assert out["knowledge"] == {"n_pairs": 3, "n_from_labels": 2, "n_from_flags": 1,
                                "n_dropped_not_live": 0}  # fmt: skip


def test_top_k_zero_is_ok_with_no_rows_and_no_donors(sources):
    out = run(sources, "idiopathic pulmonary fibrosis", top_k=0)
    assert (out["status"], out["rows"], out["donors"]) == ("ok", [], [])
    assert out["population"]["n_supported"] == 1 and out["population"]["n_returned"] == 0
    assert out["n_donors"] == 1


def test_a_result_over_the_byte_cap_fails_and_is_never_truncated(monkeypatch, sources):
    result = treatment_overlap(
        sources, load_knowledge(sources), "idiopathic pulmonary fibrosis", top_k=10,
        nodes_sha256=NODES_SHA, matrix_last_modified=LAST_MODIFIED,
    )  # fmt: skip
    size = len(to_json(result).encode("utf-8"))
    monkeypatch.setattr(overlap_module, "RESULT_BYTES_MAX", size)
    assert len(to_json(result).encode("utf-8")) == size  # exactly at the cap is allowed
    monkeypatch.setattr(overlap_module, "RESULT_BYTES_MAX", size - 1)
    with pytest.raises(OverCapError):
        to_json(result)


# --- DuckDB limits and the knowledge query interrupt -----------------------------------------


def test_configure_duckdb_sets_a_1gb_memory_limit_and_2_threads():
    assert (DUCKDB_MEMORY_LIMIT, DUCKDB_THREADS) == ("1GB", 2)
    con, reference = duckdb.connect(), duckdb.connect()
    reference.execute("SET memory_limit = '1GB'")
    configure_duckdb(con)

    def setting(c, name):
        return c.execute("SELECT current_setting(?)", [name]).fetchone()[0]

    assert setting(con, "memory_limit") == setting(reference, "memory_limit")
    assert setting(con, "threads") == 2
    con.close()
    reference.close()


class SlowStore:
    """A store whose known-pairs query runs for minutes unless interrupted."""

    def __init__(self, sql: str):
        self.con = duckdb.connect()
        self.sql = sql

    def known_pairs(self):
        return self.con.execute(self.sql).df()


LONG_QUERY = "SELECT count(*) FROM range(1000000) a, range(1000000) b WHERE a.range * b.range = 7"


def timers_alive() -> list[threading.Thread]:
    return [t for t in threading.enumerate() if isinstance(t, threading.Timer) and t.is_alive()]


def test_a_long_knowledge_query_is_interrupted_and_raises_query_timeout(sources):
    slow = replace(sources, store=SlowStore(LONG_QUERY))
    started = time.monotonic()
    with pytest.raises(QueryTimeoutError) as raised:
        load_knowledge_bounded(slow, timeout_s=0.2)
    assert time.monotonic() - started < 5
    assert isinstance(raised.value.__cause__, duckdb.InterruptException)


def test_a_query_that_fails_for_another_reason_raises_its_own_error(sources):
    broken = replace(sources, store=SlowStore("SELECT * FROM no_such_table"))
    with pytest.raises(duckdb.CatalogException):
        load_knowledge_bounded(broken, timeout_s=30)


def test_a_quick_knowledge_load_is_the_plain_load_and_leaves_no_timer_running(sources):
    assert load_knowledge_bounded(sources, timeout_s=30) == load_knowledge(sources)
    deadline = time.monotonic() + 2
    while timers_alive() and time.monotonic() < deadline:
        time.sleep(0.01)
    assert timers_alive() == []
