"""004b: the frozen development score table, on hand-built score files."""

import numpy as np
import pandas as pd
import pytest

from stage1.crosswalk import PrimeKGCrosswalk
from stage1.txgnn_checkpoint import CheckpointReport
from stage1.txgnn_scores import (
    SCORE_COLUMNS,
    FrozenTableError,
    freeze_scores,
    load_frozen_scores,
)

DRUGS = ["DB00001", "DB00002", "DB00003", "DB00004"]


def _scores(disease_idx, indications, known=(), drugs=DRUGS):
    return pd.DataFrame(
        {
            "drug_idx": np.arange(len(drugs)),
            "indication": np.array(indications, dtype="float32"),
            "contraindication": np.zeros(len(drugs), dtype="float32"),
            "rank": np.arange(1, len(drugs) + 1),
            "known_indication": [i in known for i in range(len(drugs))],
            "disease_idx": disease_idx,
            "drug_id": drugs,
            "drug_name": [f"drug {d}" for d in drugs],
        }
    )


def _checkpoint(status="exploratory"):
    eligible = "eligible" if status == "verified" else "excluded"
    return CheckpointReport("txgnn-test", status, eligible, [], [], {})


@pytest.fixture
def world(tmp_path):
    """Two scored diseases (one with known indications, one with none) and one without a node."""
    out = tmp_path / "txgnn_out"
    out.mkdir()
    _scores(10, [0.9, 0.5, 0.2, 0.1], known={0, 1}).to_parquet(out / "txgnn_MONDO_0000001.parquet")
    _scores(20, [0.4, 0.4, 0.3, 0.2]).to_parquet(out / "txgnn_MONDO_0000002.parquet")
    pd.DataFrame(
        {
            "disease": ["Disease A", "Disease B"],
            "n_known": [2, 0],
            "in_train": [1, 0],
            "in_valid": [1, 0],
            "in_test": [0, 0],
        }
    ).to_csv(out / "txgnn_smoke_report.csv", index=False)
    pd.DataFrame(
        {
            "disease": ["Disease A", "Disease B"],
            "known_indications": [1, 0],
            "borrow_weight": [0.548, 0.9],
        }
    ).to_csv(out / "txgnn_similar_diseases.csv", index=False)
    diseases = pd.DataFrame(
        {
            "mondo_id": ["MONDO:0000001", "MONDO:0000002", "MONDO:0000003"],
            "name": ["Disease A", "Disease B", "Disease C"],
            "txgnn_node_id": ["1", "2_22", None],
        }
    )
    nodes = pd.DataFrame(
        [
            {"node_index": 1, "node_id": "1", "node_type": "disease", "node_name": "a"},
            {"node_index": 2, "node_id": "2_22", "node_type": "disease", "node_name": "b"},
        ]
    )
    return out, diseases, PrimeKGCrosswalk(nodes)


def _freeze(world, checkpoint=None):
    out, diseases, crosswalk = world
    return freeze_scores(out, diseases, crosswalk, checkpoint or _checkpoint())


def test_freeze_pins_each_file_and_records_what_the_run_saw(world):
    record = _freeze(world)
    a, b = record["diseases"]["MONDO:0000001"], record["diseases"]["MONDO:0000002"]
    assert (a["known_indications"], a["known_in_training_graph"], a["borrow_weight"]) == (
        2,
        1,
        0.548,
    )
    assert (b["known_indications"], b["known_in_training_graph"], b["borrow_weight"]) == (0, 0, 0.9)
    assert a["node_id"] == "1" and b["node_id"] == "2_22"
    assert len(a["sha256"]) == 64 and a["bytes"] > 0
    assert record["n_drugs"] == 4
    assert "MONDO:0000003" not in record["diseases"]  # no PrimeKG node, nothing to freeze


def test_freeze_ties_the_table_to_the_checkpoint_and_its_status(world):
    record = _freeze(world)
    assert record["checkpoint"]["id"] == "txgnn-test"
    assert record["checkpoint"]["status_at_freeze"] == "exploratory"
    assert record["checkpoint"]["clean_temporal_comparison"] == "excluded"
    assert record["checkpoint"]["link_basis"] == "inferred"  # nothing in a score file says so
    verified = _freeze(world, _checkpoint("verified"))["checkpoint"]
    assert verified["clean_temporal_comparison"] == "eligible"


def test_a_conflicting_checkpoint_is_not_frozen(world):
    with pytest.raises(FrozenTableError, match="conflicts"):
        _freeze(world, _checkpoint("conflict"))


def test_table_id_follows_the_file_contents(world):
    first = _freeze(world)["table_id"]
    assert _freeze(world)["table_id"] == first
    out = world[0]
    _scores(10, [0.9, 0.5, 0.2, 0.11], known={0, 1}).to_parquet(out / "txgnn_MONDO_0000001.parquet")
    assert _freeze(world)["table_id"] != first


def test_load_returns_one_table_with_each_rows_node(world):
    record = _freeze(world)
    frozen = load_frozen_scores(record, world[0])
    assert frozen.table_id == record["table_id"]
    assert len(frozen.frame) == 8
    assert set(frozen.frame["node_id"]) == {"1", "2_22"}
    assert len(frozen.rows_for_node("1")) == 4
    assert frozen.entry_for_node("2_22")["name"] == "Disease B"
    assert frozen.entry_for_node("99") is None  # a node that was never scored
    assert frozen.rows_for_node("99").empty


def test_load_refuses_a_file_changed_after_freezing(world):
    record = _freeze(world)
    path = world[0] / "txgnn_MONDO_0000001.parquet"
    changed = _scores(10, [0.9, 0.5, 0.2, 0.15], known={0, 1})  # same size, other numbers
    changed.to_parquet(path)
    assert path.stat().st_size == record["diseases"]["MONDO:0000001"]["bytes"]
    with pytest.raises(FrozenTableError, match="no longer matches"):
        load_frozen_scores(record, world[0])


def test_load_refuses_a_file_of_another_size(world):
    record = _freeze(world)
    path = world[0] / "txgnn_MONDO_0000001.parquet"
    path.write_bytes(path.read_bytes() + b"x")
    with pytest.raises(FrozenTableError, match="no longer matches"):
        load_frozen_scores(record, world[0])


def test_load_refuses_a_missing_file_instead_of_scoring_without_it(world):
    record = _freeze(world)
    (world[0] / "txgnn_MONDO_0000002.parquet").unlink()
    with pytest.raises(FrozenTableError, match="is not in"):
        load_frozen_scores(record, world[0])


def test_freeze_refuses_files_that_do_not_hold_one_disease_of_scores(world):
    out = world[0]
    wrong_columns = _scores(20, [0.4, 0.4, 0.3, 0.2]).drop(columns=["contraindication"])
    wrong_columns.to_parquet(out / "txgnn_MONDO_0000002.parquet")
    with pytest.raises(FrozenTableError, match="columns"):
        _freeze(world)

    two_diseases = pd.concat([_scores(20, [0.1] * 4), _scores(21, [0.1] * 4)])
    two_diseases.to_parquet(out / "txgnn_MONDO_0000002.parquet")
    with pytest.raises(FrozenTableError, match="more than one disease"):
        _freeze(world)

    twice = _scores(20, [0.1] * 4, drugs=["DB00001", "DB00001", "DB00003", "DB00004"])
    twice.to_parquet(out / "txgnn_MONDO_0000002.parquet")
    with pytest.raises(FrozenTableError, match="more than once"):
        _freeze(world)


def test_freeze_refuses_a_file_that_scores_a_different_set_of_drugs(world):
    other = _scores(20, [0.1] * 4, drugs=["DB00001", "DB00002", "DB00003", "DB00009"])
    other.to_parquet(world[0] / "txgnn_MONDO_0000002.parquet")
    with pytest.raises(FrozenTableError, match="different set of drugs"):
        _freeze(world)


def test_freeze_refuses_a_disease_missing_from_a_run_report(world):
    out = world[0]
    report = pd.read_csv(out / "txgnn_smoke_report.csv")
    report[report["disease"] != "Disease B"].to_csv(out / "txgnn_smoke_report.csv", index=False)
    with pytest.raises(FrozenTableError, match="no row for 'Disease B'"):
        _freeze(world)


def test_freeze_refuses_run_reports_that_disagree_with_the_scores(world):
    out = world[0]
    report = pd.read_csv(out / "txgnn_smoke_report.csv")
    report.loc[0, "n_known"] = 3  # the score file has two known indications for Disease A
    report.to_csv(out / "txgnn_smoke_report.csv", index=False)
    with pytest.raises(FrozenTableError, match="disagree"):
        _freeze(world)


def test_freeze_refuses_a_disease_that_does_not_map_to_its_node(world):
    out, diseases, crosswalk = world
    diseases.loc[0, "txgnn_node_id"] = "7"
    with pytest.raises(FrozenTableError, match="does not map"):
        freeze_scores(out, diseases, crosswalk, _checkpoint())


def test_freeze_refuses_two_diseases_on_one_node(world):
    out, diseases, _ = world
    nodes = pd.DataFrame(
        [{"node_index": 1, "node_id": "1_2", "node_type": "disease", "node_name": "ab"}]
    )
    diseases["txgnn_node_id"] = ["1_2", "1_2", None]
    _scores(20, [0.4, 0.4, 0.3, 0.2]).to_parquet(out / "txgnn_MONDO_0000002.parquet")
    with pytest.raises(FrozenTableError, match="share one PrimeKG node"):
        freeze_scores(out, diseases, PrimeKGCrosswalk(nodes), _checkpoint())


def test_the_score_columns_are_the_ones_the_smoke_script_writes():
    assert SCORE_COLUMNS == set(_scores(1, [0.1] * 4).columns)
