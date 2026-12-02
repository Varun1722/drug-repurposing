"""004a on the real downloaded checkpoint. Skipped when the weights are not on this machine."""

import json

import pytest

from stage1.txgnn_checkpoint import BUNDLE_DIR, GRAPH_DIR, RECORD, verify_checkpoint

pytestmark = pytest.mark.skipif(
    not (BUNDLE_DIR / "TxGNNExplorer" / "model.pt").is_file()
    or not (GRAPH_DIR / "kg.csv").is_file(),
    reason="TxGNN weights and PrimeKG are not downloaded",
)


@pytest.fixture(scope="module")
def report():
    return verify_checkpoint(json.loads(RECORD.read_text()))


def test_the_real_files_match_the_committed_record(report):
    by_check = {f.check: f for f in report.findings}
    for check in (
        "weights:example_weights.download",
        "weights:TxGNNExplorer/model.pt",
        "weights:TxGNNExplorer/config.pkl",
        "graph:node.csv",
        "graph:kg.csv",
        "model_config",
    ):
        assert by_check[check].outcome == "match", by_check[check].detail


def test_the_real_checkpoint_is_exploratory_and_excluded_from_a_clean_comparison(report):
    assert report.status == "exploratory"
    assert report.clean_temporal_comparison == "excluded"
    assert [r.split(":", 1)[0] + ":" + r.split(":")[1] for r in report.reasons] == [
        "training:split_and_seed",
        "training:data_cutoff",
        "graph:release",
    ]
