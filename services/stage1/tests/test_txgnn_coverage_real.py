"""004b on the real frozen development scores. Skipped when the data is not on this machine.

The expected numbers are recomputed here with plain pandas and DuckDB, not with the module's own
mapping, so a mistake in the module cannot agree with itself. They describe the pinned snapshot
(MATRIX revision d6b121bf, drug list 25640b38, frozen table ebfafbbe); a re-fetch or a re-score
that changes them should fail here.
"""

import json
import math

import duckdb
import pandas as pd
import pytest

from stage1.candidates import DRUG_PARQUET, LocalSources
from stage1.crosswalk import DEFAULT_NODES, PrimeKGCrosswalk
from stage1.disease_lookup import DEFAULT_PARQUET
from stage1.paths import DB, TXGNN_OUT
from stage1.txgnn_checkpoint import RECORD as CHECKPOINT_RECORD
from stage1.txgnn_checkpoint import CheckpointReport
from stage1.txgnn_coverage import txgnn_coverage
from stage1.txgnn_scores import (
    DEFAULT_RUN_LOG,
    DISEASES_CSV,
    RECORD,
    SMOKE_REPORT,
    freeze_scores,
    load_frozen_scores,
)

pytestmark = pytest.mark.skipif(
    not all(
        p.exists()
        for p in (
            DB / "matrix.duckdb",
            DRUG_PARQUET,
            DEFAULT_PARQUET,
            DEFAULT_NODES,
            TXGNN_OUT / SMOKE_REPORT,
        )
    ),
    reason="MATRIX store, reference data or the saved TxGNN scores are not on this machine",
)
RA = "MONDO:0008383"
ZERO_EDGE = {  # no known indication in TxGNN's graph
    "MONDO:0018076": "tuberculosis",
    "MONDO:0005184": "pancreatic ductal adenocarcinoma",
    "MONDO:0007027": "steatohepatitis",
    "MONDO:0100339": "Friedreich ataxia",
    "MONDO:0010726": "Rett syndrome",
}


@pytest.fixture(scope="module")
def sources():
    return LocalSources.open_local()


@pytest.fixture(scope="module")
def scores():
    return load_frozen_scores()


@pytest.fixture(scope="module")
def results(sources, scores):
    return {mondo: txgnn_coverage(sources, scores, mondo) for mondo in scores.record["diseases"]}


def test_the_committed_record_matches_the_files_and_says_what_it_knows(scores):
    committed = json.loads(RECORD.read_text())
    checkpoint = committed["checkpoint"]
    assert len(scores.record["diseases"]) == 19
    assert checkpoint["id"] == json.loads(CHECKPOINT_RECORD.read_text())["checkpoint_id"]
    assert checkpoint["status_at_freeze"] == "exploratory"
    # The link between these scores and these weights is inferred, so the table is excluded.
    assert checkpoint["link_basis"] == "inferred"
    assert checkpoint["clean_temporal_comparison"] == "excluded"
    assert scores.table_id == committed["table_id"]  # loading re-derived it from the whole record
    run = committed["scoring_run"]  # read from the run's own log, not assumed
    assert (run["split"], run["seed"], run["basis"]) == ("full_graph", 1, "observed")
    assert (run["borrow_weight_split"]["split"], run["borrow_weight_split"]["basis"]) == (
        "full_graph",
        "inferred",
    )


@pytest.mark.skipif(
    not DEFAULT_RUN_LOG.exists(), reason="the scoring run's log is not on this machine"
)
def test_the_committed_record_can_be_rebuilt_exactly():
    committed = json.loads(RECORD.read_text())
    checkpoint = committed["checkpoint"]
    report = CheckpointReport(
        checkpoint["id"],
        checkpoint["status_at_freeze"],
        checkpoint["clean_temporal_comparison"],
        [],
        [],
        {},
    )
    rebuilt = freeze_scores(
        TXGNN_OUT,
        pd.read_csv(DISEASES_CSV, dtype=str),
        PrimeKGCrosswalk.from_csv(),
        report,
        DEFAULT_RUN_LOG,
    )
    assert rebuilt == committed


def test_every_development_disease_accounts_for_every_native_row(results):
    for mondo, result in results.items():
        c = result.coverage
        assert result.status == "ok", mondo
        assert c.n_native == 7957, mondo
        assert c.n_native == c.n_eligible + c.n_omitted, mondo
        assert c.n_curated == c.n_eligible + c.n_unscored_curated, mondo
        assert c.n_matrix_curated == c.n_shared + c.n_matrix_only, mondo
        assert c.n_eligible == c.n_shared + c.n_txgnn_only + c.n_eligible_null_score, mondo
        assert c.n_eligible_null_score == 0, mondo  # the 19 saved files hold no missing score
        assert c.n_txgnn_only_matrix_labelled <= c.n_txgnn_only, mondo
        # MATRIX never scores a pair it trained on, so no row is both.
        assert not any(r.scored_by_matrix and r.matrix_label for r in result.eligible), mondo
        assert all(row.reason for row in result.omitted), mondo


def test_rheumatoid_arthritis_counts_match_an_independent_recount(results, sources):
    ra = results[RA]
    txgnn = pd.read_parquet(TXGNN_OUT / "txgnn_MONDO_0008383.parquet")
    drugs = sources.drugs
    live = drugs[~drugs["deleted"] & drugs["drugbank_id"].notna()]
    live_count = live["drugbank_id"].value_counts()
    ambiguous = set(live_count[live_count > 1].index)
    deleted_only = set(drugs.loc[drugs["deleted"], "drugbank_id"].dropna()) - set(
        live["drugbank_id"]
    )
    on_list = set(drugs["drugbank_id"].dropna())
    expected = set(txgnn["drug_id"]) & (set(live["drugbank_id"]) - ambiguous)

    assert {row.drugbank_id for row in ra.eligible} == expected
    assert ra.coverage.omitted_by_reason == {
        "not_in_drug_list": len(set(txgnn["drug_id"]) - on_list),
        "deleted_in_drug_list": len(set(txgnn["drug_id"]) & deleted_only),
        "ambiguous_drug_mapping": len(set(txgnn["drug_id"]) & ambiguous),
    }
    # A score the rule withholds stays on its omitted row, equal to the saved score.
    saved = txgnn.set_index("drug_id")["indication"]
    assert all(row.indication == pytest.approx(float(saved[row.drug_id])) for row in ra.omitted)
    cysteine = next(row for row in ra.omitted if row.drug_id == "DB00151")
    assert cysteine.reason.startswith("ambiguous_drug_mapping") and cysteine.indication is not None
    # The pinned figures behind the walkthrough.
    c = ra.coverage
    assert (c.n_native, c.n_eligible, c.n_omitted) == (7957, 1641, 6316)
    assert c.omitted_by_reason == {
        "not_in_drug_list": 6311,
        "deleted_in_drug_list": 4,
        "ambiguous_drug_mapping": 1,
    }
    assert (c.n_curated, c.n_unscored_curated) == (1926, 285)
    reasons = pd.Series([u.reason.split(":")[0] for u in ra.unscored_by_txgnn]).value_counts()
    assert reasons.to_dict() == {
        "not_a_txgnn_drug": 230,
        "no_drugbank_id": 53,
        "ambiguous_drug_mapping": 2,
    }


def test_shared_coverage_matches_a_direct_matrix_query(results, sources):
    con = duckdb.connect(str(DB / "matrix.duckdb"), read_only=True)
    matrix_ids = {
        row[0]
        for row in con.execute(
            "SELECT DISTINCT source_ec_id FROM scores WHERE target = ?", [RA]
        ).fetchall()
    }
    labelled = {
        row[0]: "known_positive" if row[1] else "known_negative"
        for row in con.execute(
            "SELECT source, is_known_positive FROM labels WHERE target = ?", [RA]
        ).fetchall()
    }
    con.close()
    live = set(sources.drugs.loc[~sources.drugs["deleted"], "id"])
    ra = results[RA]
    eligible = {row.drug_ec_id for row in ra.eligible}
    assert ra.coverage.n_matrix_curated == len(matrix_ids & live) == 1678
    assert ra.coverage.n_shared == len(matrix_ids & eligible) == 1483
    assert (ra.coverage.n_txgnn_only, ra.coverage.n_matrix_only) == (158, 195)

    # 66 of the 158 "TxGNN only" drugs are pairs MATRIX trained on: it knows them, unscored.
    curie_to_ec = dict(zip(sources.drugs["translator_id"], sources.drugs["id"], strict=True))
    expected = {curie_to_ec[c]: kind for c, kind in labelled.items() if c in curie_to_ec}
    only = [row for row in ra.eligible if not row.scored_by_matrix]
    assert {row.drug_ec_id: row.matrix_label for row in only if row.matrix_label} == {
        ec: kind for ec, kind in expected.items() if ec in eligible and ec not in matrix_ids
    }
    assert ra.coverage.n_txgnn_only_matrix_labelled == 66
    assert sum(row.matrix_label == "known_positive" for row in only) == 45
    assert sum(row.matrix_label == "known_negative" for row in only) == 21


def test_native_ranks_are_the_order_of_the_scores_and_harmaline_is_dropped(results):
    ra = results[RA]
    txgnn = pd.read_parquet(TXGNN_OUT / "txgnn_MONDO_0008383.parquet")
    recomputed = txgnn["indication"].rank(ascending=False, method="first").astype(int)
    assert (recomputed == txgnn["rank"]).all()
    harmaline = next(row for row in ra.omitted if row.drug_name == "Harmaline")
    assert harmaline.reason == "not_in_drug_list" and harmaline.rank_native == 3
    assert [row.drug_name for row in ra.eligible[:3]] == [
        "Azathioprine",
        "Baricitinib",
        "Flucloxacillin",
    ]
    assert [row.rank_eligible for row in ra.eligible[:3]] == [1, 2, 3]


def test_the_zero_edge_diseases_are_exactly_the_flagged_ones(results):
    flagged = {m for m, r in results.items() if r.evidence.low_confidence}
    assert flagged == set(ZERO_EDGE)
    for mondo in ZERO_EDGE:
        e = results[mondo].evidence
        assert (e.known_indications, e.known_in_training_graph, e.borrow_weight) == (0, 0, 0.9)
        assert e.low_confidence_reasons == ["no_known_indications", "mostly_borrowed"]
        # Its table has the same shape as a covered disease: only the evidence block shows it.
        assert results[mondo].coverage.n_eligible == results[RA].coverage.n_eligible
    covered = results[RA].evidence
    assert (covered.known_indications, covered.known_in_training_graph) == (68, 60)
    assert covered.low_confidence is False


def test_recorded_borrow_weights_follow_txgnns_rarity_formula(scores):
    for mondo, entry in scores.record["diseases"].items():
        n = entry["known_in_training_graph"]
        assert entry["borrow_weight"] == pytest.approx(0.7 * math.exp(-0.7 * n) + 0.2, abs=1e-3), (
            mondo
        )


def test_the_known_indication_flag_in_every_table_matches_the_recorded_count(scores):
    for mondo, entry in scores.record["diseases"].items():
        rows = scores.rows_for_node(entry["node_id"])
        assert int(rows["known_indication"].sum()) == entry["known_indications"], mondo
        assert entry["known_in_training_graph"] <= entry["known_indications"], mondo


def test_parkinson_is_a_merged_node_and_another_subtype_gets_the_same_scores(
    sources, scores, results
):
    parkinson = results["MONDO:0005180"]
    assert parkinson.node.merged and not parkinson.node.subtype_resolvable
    assert len(parkinson.node.member_mondo_ids) == 18
    other = next(m for m in parkinson.node.member_mondo_ids if m != "MONDO:0005180")
    sibling = txgnn_coverage(sources, scores, other)
    assert sibling.status == "ok" and sibling.disease.mondo_id == other
    assert sibling.node.node_id == parkinson.node.node_id
    def key(r):
        return [(x.drug_ec_id, x.indication, x.rank_native) for x in r.eligible]

    assert key(sibling) == key(parkinson)


def test_a_disease_with_no_txgnn_node_is_reported_as_such(sources, scores):
    result = txgnn_coverage(sources, scores, "idiopathic pulmonary fibrosis")
    assert result.status == "not_in_txgnn_graph"
    assert result.coverage is None and result.eligible == []
