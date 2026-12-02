"""004b on a tiny hand-built world: the 003a diseases and drugs plus a hand-made frozen TxGNN table.

TxGNN scores seven drugs for each disease node. Against the curated list they come out as:
  DB00001 Sulfasalazine  curated, mapped          DB00099 Harmaline   not on the list
  DB00002 Prednisolone   curated, mapped          DB00005 Ergonovine  on the list, deleted
  DB00003 Teriflunomide  curated, mapped          DB00007 Cysteine    listed for two drugs
  DB00011 (Old and new)  one deleted and one live entry share the id: the live one wins
The curated list also has drugs TxGNN cannot score: no DrugBank id (EC:12), a DrugBank id TxGNN
has no node for (EC:13, EC:4), and the two drugs that share DB00007 (EC:7, EC:8).
"""

import json
from dataclasses import replace

import numpy as np
import pandas as pd
import pytest
from test_candidates import (
    ALZ,
    ALZ_SIBLING,
    IPF,
    MASH,
    MDS,
    RA,
    _disease,
    _drug,
    world,  # noqa: F401  (a fixture; reached through `sources` below)
)

from stage1.candidates import matrix_candidates
from stage1.crosswalk import PrimeKGCrosswalk
from stage1.disease_lookup import DiseaseLookup
from stage1.txgnn_coverage import MOSTLY_BORROWED, _evidence, to_json, txgnn_coverage
from stage1.txgnn_scores import FrozenScores

UNFROZEN = "MONDO:0000040"  # has a PrimeKG node, but the frozen table never scored it
TXGNN_DRUGS = [  # DrugBank id, PrimeKG's name
    ("DB00001", "Sulfasalazine"),
    ("DB00099", "Harmaline"),
    ("DB00002", "Prednisolone"),
    ("DB00005", "Ergonovine"),
    ("DB00007", "Cysteine"),
    ("DB00011", "Old and new"),
    ("DB00003", "Teriflunomide"),
]


def _txgnn_rows(node_id, indications, known=()):
    scores = pd.Series(indications, dtype="float64")
    return pd.DataFrame(
        {
            "drug_idx": range(len(TXGNN_DRUGS)),
            "indication": scores.astype("float32"),
            "contraindication": np.float32(0.01),
            "rank": scores.rank(ascending=False, method="first", na_option="bottom").astype(int),
            "known_indication": [drug in known for drug, _ in TXGNN_DRUGS],
            "disease_idx": 1,
            "drug_id": [drug for drug, _ in TXGNN_DRUGS],
            "drug_name": [name for _, name in TXGNN_DRUGS],
            "node_id": node_id,
        }
    )


def _entry(node_id, known, in_training, weight):
    return {
        "name": node_id,
        "node_id": node_id,
        "known_indications": known,
        "known_in_training_graph": in_training,
        "borrow_weight": weight,
    }


@pytest.fixture
def frozen():
    record = {
        "table_id": "txgnn-dev-scores-test",
        "checkpoint": {
            "id": "txgnn-test",
            "status_at_freeze": "exploratory",
            "clean_temporal_comparison": "excluded",
        },
        "diseases": {
            RA: _entry("1", 4, 3, 0.286),
            ALZ: _entry("3_30", 2, 2, 0.373),
            MASH: _entry("5", 0, 0, 0.9),
            IPF: _entry("4", 1, 1, 0.548),  # MATRIX trained on a pair here but scores nothing
        },
    }
    frame = pd.concat(
        [
            # Teriflunomide has no score for rheumatoid arthritis: it must stay null.
            _txgnn_rows("1", [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, np.nan], known={"DB00001"}),
            _txgnn_rows("3_30", [0.3, 0.9, 0.2, 0.1, 0.5, 0.4, 0.6]),
            _txgnn_rows("5", [0.2, 0.9, 0.3, 0.1, 0.5, 0.4, 0.6]),
            _txgnn_rows("4", [0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]),
        ],
        ignore_index=True,
    )
    return FrozenScores(record, frame)


@pytest.fixture
def sources(request):
    base, _, _ = request.getfixturevalue("world")
    extra = [
        {**_drug(7, "Cysteine"), "drugbank_id": "DB00007"},
        {**_drug(8, "L-cysteine"), "drugbank_id": "DB00007"},
        {
            **_drug(10, "Old entry", deleted=True, reason="replaced", new_id="EC:11"),
            "drugbank_id": "DB00011",
        },
        {**_drug(11, "New entry"), "drugbank_id": "DB00011"},
        {**_drug(12, "No DrugBank"), "drugbank_id": None},
        {**_drug(13, "Unknown to TxGNN"), "drugbank_id": "DB00013"},
    ]
    drugs = pd.concat([base.drugs, pd.DataFrame(extra)], ignore_index=True)
    diseases = pd.DataFrame(
        [
            _disease(RA, "Rheumatoid arthritis", ["RA"]),
            _disease(MDS, "Myelodysplastic syndrome", ["RA"]),
            _disease(ALZ, "Alzheimer disease", ["Alzheimer's disease"]),
            _disease(ALZ_SIBLING, "Early-onset Alzheimer disease"),
            _disease(IPF, "Idiopathic pulmonary fibrosis"),
            _disease(MASH, "Metabolic dysfunction-associated steatohepatitis", ["NASH"]),
            _disease(UNFROZEN, "Unfrozen disease"),
        ]
    )
    nodes = pd.DataFrame(
        [
            {"node_index": 1, "node_id": "1", "node_type": "disease", "node_name": "ra"},
            {"node_index": 2, "node_id": "3_30", "node_type": "disease", "node_name": "alz"},
            {"node_index": 3, "node_id": "5", "node_type": "disease", "node_name": "mash"},
            {"node_index": 4, "node_id": "40", "node_type": "disease", "node_name": "unfrozen"},
            {"node_index": 5, "node_id": "4", "node_type": "disease", "node_name": "ipf"},
        ]
    )
    return replace(
        base, drugs=drugs, lookup=DiseaseLookup(diseases), crosswalk=PrimeKGCrosswalk(nodes)
    )


@pytest.fixture
def ra(sources, frozen):
    return txgnn_coverage(sources, frozen, "rheumatoid arthritis")


def test_a_covered_disease_names_its_node_scores_and_checkpoint(ra):
    assert ra.status == "ok"
    assert ra.disease.mondo_id == RA
    assert (ra.node.node_id, ra.node.merged, ra.node.subtype_resolvable) == ("1", False, True)
    assert ra.node.note is None
    assert ra.source.table_id == "txgnn-dev-scores-test"
    assert ra.source.checkpoint_id == "txgnn-test"
    assert ra.source.checkpoint_status == "exploratory"
    assert ra.source.clean_temporal_comparison == "excluded"


def test_curated_view_keeps_mapped_drugs_in_txgnn_order(ra):
    kept = {row.drug_ec_id: row for row in ra.eligible}
    assert list(kept) == ["EC:1", "EC:2", "EC:11", "EC:3"]
    first = kept["EC:1"]
    assert (first.drug_name, first.txgnn_name, first.drugbank_id) == (
        "Sulfasalazine",
        "Sulfasalazine",
        "DB00001",
    )
    assert first.indication == pytest.approx(0.9)
    assert first.contraindication == pytest.approx(0.01)
    assert (first.rank_native, first.rank_eligible, first.known_indication) == (1, 1, True)
    # Harmaline (native rank 2) is gone, so Prednisolone is 2nd here but 3rd natively.
    assert (kept["EC:2"].rank_native, kept["EC:2"].rank_eligible) == (3, 2)
    assert kept["EC:2"].known_indication is False


def test_every_native_row_is_kept_or_omitted_with_a_reason(ra):
    kept = {row.drugbank_id for row in ra.eligible}
    omitted = {row.drug_id for row in ra.omitted}
    assert kept | omitted == {drug for drug, _ in TXGNN_DRUGS}
    assert not kept & omitted
    assert all(row.reason for row in ra.omitted)
    by_drug = {row.drug_id: row for row in ra.omitted}
    assert by_drug["DB00099"].reason == "not_in_drug_list"
    assert by_drug["DB00099"].rank_native == 2
    assert by_drug["DB00005"].reason == "deleted_in_drug_list: synonym of EC:4 (replaced by EC:4)"
    assert by_drug["DB00007"].reason == ("ambiguous_drug_mapping: DB00007 is listed for EC:7, EC:8")


def test_the_deleted_reason_is_the_one_the_matrix_table_gives(sources, ra):
    matrix = matrix_candidates(sources, "rheumatoid arthritis")
    ergonovine = next(row for row in matrix.excluded if row.drug_ec_id == "EC:5")
    omitted = next(row for row in ra.omitted if row.drug_id == "DB00005")
    assert omitted.reason == ergonovine.eligibility_reason  # one eligibility rule for both models


def test_a_deleted_entry_never_hides_a_live_one(ra):
    assert "EC:11" in {row.drug_ec_id for row in ra.eligible}
    mentioned = {row.drug_ec_id for row in ra.unscored_by_txgnn} | {
        row.drug_ec_id for row in ra.eligible
    }
    assert "EC:10" not in mentioned


def test_an_ambiguous_drugbank_id_is_reported_not_guessed(ra):
    assert not {"EC:7", "EC:8"} & {row.drug_ec_id for row in ra.eligible}
    unscored = {row.drug_ec_id: row for row in ra.unscored_by_txgnn}
    assert unscored["EC:7"].reason == unscored["EC:8"].reason
    assert unscored["EC:7"].reason.startswith("ambiguous_drug_mapping")


def test_a_missing_score_stays_null_and_is_not_ranked(ra):
    teriflunomide = next(row for row in ra.eligible if row.drug_ec_id == "EC:3")
    assert teriflunomide.indication is None
    assert teriflunomide.rank_eligible is None
    assert teriflunomide.rank_native is None  # the table's rank is not kept for a missing score
    assert [row.rank_eligible for row in ra.eligible if row.indication is not None] == [1, 2, 3]


def test_curated_drugs_txgnn_cannot_score_are_listed_with_a_null_score(ra):
    unscored = {row.drug_ec_id: row for row in ra.unscored_by_txgnn}
    assert set(unscored) == {"EC:4", "EC:7", "EC:8", "EC:12", "EC:13"}
    assert unscored["EC:12"].reason == "no_drugbank_id"
    assert unscored["EC:13"].reason == "not_a_txgnn_drug"
    assert unscored["EC:4"].reason == "not_a_txgnn_drug"
    assert all(row.indication is None for row in ra.unscored_by_txgnn)
    # MATRIX scores EC:4 for rheumatoid arthritis, so this is a drug only MATRIX has.
    assert unscored["EC:4"].scored_by_matrix is True
    assert unscored["EC:13"].scored_by_matrix is False


def test_native_and_shared_coverage_add_up(ra):
    c = ra.coverage
    assert (c.n_native, c.n_eligible, c.n_omitted) == (7, 4, 3)
    assert c.omitted_by_reason == {
        "not_in_drug_list": 1,
        "deleted_in_drug_list": 1,
        "ambiguous_drug_mapping": 1,
    }
    assert (c.n_curated, c.n_unscored_curated) == (9, 5)
    assert (c.n_matrix_curated, c.n_shared, c.n_txgnn_only, c.n_matrix_only) == (4, 2, 1, 2)
    assert c.n_eligible_null_score == 1
    assert c.n_native == c.n_eligible + c.n_omitted
    assert c.n_curated == c.n_eligible + c.n_unscored_curated
    assert c.n_matrix_curated == c.n_shared + c.n_matrix_only
    assert c.n_eligible == c.n_shared + c.n_txgnn_only + c.n_eligible_null_score
    assert c.n_txgnn_only_matrix_labelled == 0  # the one TxGNN-only drug has no MATRIX label
    flagged = {row.drug_ec_id: row.scored_by_matrix for row in ra.eligible}
    assert flagged == {"EC:1": True, "EC:2": True, "EC:11": False, "EC:3": True}


def _with_null_score(frozen, node_id, drug_id):
    frame = frozen.frame.copy()
    frame.loc[(frame["node_id"] == node_id) & (frame["drug_id"] == drug_id), "indication"] = np.nan
    return FrozenScores(frozen.record, frame)


def test_a_null_score_is_neither_shared_nor_txgnn_only(ra):
    # Teriflunomide: MATRIX scores it but TxGNN's score is null, so "both models give a score"
    # does not hold. It counts on the MATRIX side only.
    row = next(r for r in ra.eligible if r.drug_ec_id == "EC:3")
    assert row.scored_by_matrix is True and row.indication is None
    c = ra.coverage
    assert c.n_shared == 2  # Sulfasalazine and Prednisolone
    assert c.n_eligible_null_score == 1
    assert c.n_matrix_only == 2  # Teriflunomide, and EC:4 which TxGNN has no node for


def test_a_null_score_with_a_matrix_label_is_not_counted_as_txgnn_only(sources, frozen):
    # Idiopathic pulmonary fibrosis: MATRIX holds Sulfasalazine as a known positive. If TxGNN's
    # score for it were null, it would be neither a TxGNN score nor a "TxGNN only, labelled" one.
    result = txgnn_coverage(
        sources, _with_null_score(frozen, "4", "DB00001"), "idiopathic pulmonary fibrosis"
    )
    c = result.coverage
    assert (c.n_eligible_null_score, c.n_txgnn_only, c.n_txgnn_only_matrix_labelled) == (1, 3, 0)
    assert c.n_eligible == c.n_shared + c.n_txgnn_only + c.n_eligible_null_score


def test_an_omitted_row_keeps_the_score_the_rule_held_back(ra):
    by_drug = {row.drug_id: row for row in ra.omitted}
    assert by_drug["DB00007"].reason.startswith("ambiguous_drug_mapping")
    assert by_drug["DB00007"].indication == pytest.approx(0.5)  # held back, not lost
    assert by_drug["DB00099"].indication == pytest.approx(0.8)
    assert by_drug["DB00005"].indication == pytest.approx(0.6)


def test_an_omitted_row_with_a_null_score_stays_null_and_unranked(sources, frozen):
    result = txgnn_coverage(
        sources, _with_null_score(frozen, "1", "DB00099"), "rheumatoid arthritis"
    )
    harmaline = next(row for row in result.omitted if row.drug_id == "DB00099")
    assert harmaline.reason == "not_in_drug_list"
    assert harmaline.indication is None and harmaline.rank_native is None


def test_a_drug_matrix_trained_on_is_not_reported_as_unknown_to_matrix(sources, frozen):
    # Idiopathic pulmonary fibrosis: MATRIX scores nothing but holds Sulfasalazine as a known
    # positive. Without the label, all four mapped drugs would read as "TxGNN only".
    result = txgnn_coverage(sources, frozen, "idiopathic pulmonary fibrosis")
    assert result.status == "ok"
    labels = {row.drug_ec_id: row.matrix_label for row in result.eligible}
    assert labels == {"EC:1": "known_positive", "EC:2": None, "EC:11": None, "EC:3": None}
    assert not any(row.scored_by_matrix for row in result.eligible)
    c = result.coverage
    assert (c.n_matrix_curated, c.n_shared, c.n_matrix_only) == (0, 0, 0)
    assert (c.n_txgnn_only, c.n_txgnn_only_matrix_labelled) == (4, 1)


def test_labels_are_matched_by_drug_and_one_with_no_listed_drug_is_ignored(ra):
    # The world also labels rheumatoid arthritis with a CURIE that names no listed drug.
    labels = {row.drug_ec_id: row.matrix_label for row in ra.eligible}
    assert labels["EC:2"] == "known_positive"
    assert [k for k, v in labels.items() if v] == ["EC:2"]


def test_a_disease_with_known_indications_is_not_low_confidence(ra):
    e = ra.evidence
    assert (e.known_indications, e.known_in_training_graph, e.borrow_weight) == (4, 3, 0.286)
    assert e.low_confidence is False and e.low_confidence_reasons == []


def test_a_zero_edge_disease_is_flagged_low_confidence(sources, frozen):
    result = txgnn_coverage(sources, frozen, "NASH")
    assert result.status == "ok"  # it has scores; they just cannot be trusted
    e = result.evidence
    assert (e.known_indications, e.known_in_training_graph, e.borrow_weight) == (0, 0, 0.9)
    assert e.low_confidence is True
    assert e.low_confidence_reasons == ["no_known_indications", "mostly_borrowed"]
    assert (
        result.coverage.n_eligible == 4
    )  # the table is the same shape, so coverage alone hides it


@pytest.mark.parametrize(
    ("in_training", "weight", "reasons"),
    [
        (0, 0.9, ["no_known_indications", "mostly_borrowed"]),
        (1, 0.548, ["mostly_borrowed"]),  # one edge still borrows over half
        (2, 0.373, []),
        (0, MOSTLY_BORROWED, ["no_known_indications"]),  # exactly half is not over half
    ],
)
def test_low_confidence_rule(in_training, weight, reasons):
    entry = _entry("x", 3, in_training, weight)
    assert _evidence(entry).low_confidence_reasons == reasons


def test_the_flag_uses_what_the_model_saw_not_every_known_indication():
    # Three indications exist, but all are held out of the graph the model scored with.
    evidence = _evidence(_entry("x", 3, 0, 0.9))
    assert evidence.known_indications == 3
    assert "no_known_indications" in evidence.low_confidence_reasons


def test_a_merged_node_cannot_say_which_subtype(sources, frozen):
    parent = txgnn_coverage(sources, frozen, ALZ)
    sibling = txgnn_coverage(sources, frozen, ALZ_SIBLING)
    assert parent.disease.mondo_id == ALZ and sibling.disease.mondo_id == ALZ_SIBLING
    assert parent.node.node_id == sibling.node.node_id == "3_30"
    assert parent.node.merged is True
    assert parent.node.subtype_resolvable is False
    assert parent.node.member_mondo_ids == [ALZ, ALZ_SIBLING]
    assert "2 MONDO diseases" in parent.node.note and "one subtype" in parent.node.note

    def scores(result):
        return [
            (r.drug_ec_id, r.indication, r.rank_native, r.known_indication) for r in result.eligible
        ]

    assert scores(parent) == scores(sibling)  # different disease ids, identical predictions
    # What differs is MATRIX, which is keyed by MONDO id and scores each one separately.
    assert [r.scored_by_matrix for r in parent.eligible] != [
        r.scored_by_matrix for r in sibling.eligible
    ]


def test_a_disease_with_no_txgnn_node_has_a_coverage_result_not_zeros(sources, frozen):
    result = txgnn_coverage(sources, frozen, "myelodysplastic syndrome")
    assert result.status == "not_in_txgnn_graph"
    assert result.disease.mondo_id == MDS
    assert result.node is None and result.evidence is None and result.coverage is None
    assert result.eligible == [] and result.omitted == [] and result.unscored_by_txgnn == []


def test_a_node_the_frozen_table_never_scored_is_not_scored_as_zero(sources, frozen):
    result = txgnn_coverage(sources, frozen, UNFROZEN)
    assert result.status == "not_in_frozen_table"
    assert result.node.node_id == "40"
    assert result.evidence is None and result.coverage is None and result.eligible == []


def test_an_ambiguous_name_returns_choices_and_no_table(sources, frozen):
    result = txgnn_coverage(sources, frozen, "RA")
    assert result.status == "choose"
    assert {m.mondo_id for m in result.choices} == {RA, MDS}
    assert result.disease is None and result.coverage is None and result.eligible == []


def test_a_close_name_returns_choices_instead_of_guessing(sources, frozen):
    result = txgnn_coverage(sources, frozen, "rheumatoid arthritiss")  # a typo
    assert result.status == "choose"
    assert RA in {m.mondo_id for m in result.choices}
    assert result.disease is None and result.coverage is None and result.eligible == []


def test_an_unknown_name_is_unresolved(sources, frozen):
    result = txgnn_coverage(sources, frozen, "zzzz qqqq")
    assert result.status == "unresolved"
    assert result.source.table_id == "txgnn-dev-scores-test"


def test_without_the_crosswalk_it_refuses_instead_of_calling_everything_uncovered(sources, frozen):
    with pytest.raises(ValueError, match="crosswalk"):
        txgnn_coverage(replace(sources, crosswalk=None), frozen, "rheumatoid arthritis")


def test_json_output_has_nulls_not_nan(ra):
    def refuse(constant):
        raise AssertionError(f"{constant} in the JSON")

    saved = json.loads(to_json(ra), parse_constant=refuse)
    rows = {row["drug_ec_id"]: row for row in saved["eligible"]}
    assert rows["EC:3"]["indication"] is None and rows["EC:3"]["rank_native"] is None
    assert all(row["indication"] is None for row in saved["unscored_by_txgnn"])
    omitted = {row["drug_id"]: row for row in saved["omitted"]}
    assert omitted["DB00099"]["indication"] == pytest.approx(0.8)
    assert saved["coverage"]["n_native"] == 7
    assert saved["node"]["subtype_resolvable"] is True
