"""004a on a tiny hand-built checkpoint: a few small files, a record that describes them, and scripts."""

import json
import pickle
from dataclasses import replace

import pytest

from stage1.fetch_reference import sha256
from stage1.txgnn_checkpoint import (
    RECORD,
    SCRIPT_DIR,
    CheckpointReport,
    _script_findings,
    main,
    read_plain_pickle,
    script_settings,
    to_json,
    verify_checkpoint,
)

CONFIG = {"n_hid": 8, "proto": True, "walk_mode": "bit"}
MATCHING_SCRIPT = (
    "import argparse\nap = argparse.ArgumentParser()\n"
    'ap.add_argument("--split", default="full_graph")\nap.add_argument("--seed", type=int, default=1)\n'
    "data.prepare_split(split=args.split, seed=args.seed)\n"
)


def _entry(path):
    return {"bytes": path.stat().st_size, "sha256": sha256(path)}


@pytest.fixture
def world(tmp_path):
    """Files on disk, a record that matches them, and one script that loads the weights."""
    bundle, graph, scripts = tmp_path / "bundle", tmp_path / "graph", tmp_path / "scripts"
    (bundle / "TxGNNExplorer").mkdir(parents=True)
    graph.mkdir()
    scripts.mkdir()
    (bundle / "example_weights.download").write_bytes(b"a zip, pretend")
    (bundle / "TxGNNExplorer" / "model.pt").write_bytes(b"weights, pretend")
    (bundle / "TxGNNExplorer" / "config.pkl").write_bytes(pickle.dumps(CONFIG))
    (graph / "node.csv").write_text("node_id\n1\n")
    (graph / "kg.csv").write_text("relation\nindication\n")
    (scripts / "smoke_test.py").write_text(MATCHING_SCRIPT)
    record = {
        "checkpoint_id": "txgnn-test",
        "weights": {
            "files": {
                name: _entry(bundle / name)
                for name in (
                    "example_weights.download",
                    "TxGNNExplorer/model.pt",
                    "TxGNNExplorer/config.pkl",
                )
            }
        },
        "model_config": dict(CONFIG),
        "graph": {
            "files": {name: _entry(graph / name) for name in ("node.csv", "kg.csv")},
            "release": None,
            "release_basis": "unknown",
        },
        "training": {
            "split": "full_graph",
            "seed": 1,
            "basis": "inferred",
            "evidence": "a file name",
            "data_cutoff": None,
            "data_cutoff_basis": "unknown",
        },
    }
    dirs = {"bundle_dir": bundle, "graph_dir": graph, "script_dir": scripts}
    return record, dirs


def _verify(world):
    record, dirs = world
    return verify_checkpoint(record, **dirs)


def _outcomes(report):
    return {f.check: f.outcome for f in report.findings}


def test_files_match_but_split_is_only_inferred_so_it_stays_exploratory(world):
    report = _verify(world)
    assert report.status == "exploratory"
    assert report.clean_temporal_comparison == "excluded"
    outcomes = _outcomes(report)
    assert outcomes["weights:TxGNNExplorer/model.pt"] == "match"
    assert outcomes["model_config"] == "match"
    assert outcomes["script:smoke_test.py"] == "match"
    assert outcomes["training:split_and_seed"] == "unverified"
    assert outcomes["training:data_cutoff"] == "unverified"
    assert outcomes["graph:release"] == "unverified"
    assert any("only inferred" in reason and "a file name" in reason for reason in report.reasons)


def test_a_fully_documented_checkpoint_is_verified_and_eligible(world):
    record, dirs = world
    record["training"].update(
        basis="documented", data_cutoff="2021-04", data_cutoff_basis="documented"
    )
    record["graph"].update(release="v2.1", release_basis="observed")
    report = verify_checkpoint(record, **dirs)
    assert report.status == "verified"
    assert report.clean_temporal_comparison == "eligible"
    assert report.reasons == []


def test_a_missing_value_is_reported_as_unknown_even_if_its_basis_sounds_solid(world):
    record, dirs = world
    record["training"].update(data_cutoff=None, data_cutoff_basis="documented")
    finding = next(
        f for f in verify_checkpoint(record, **dirs).findings if f.check == "training:data_cutoff"
    )
    assert (finding.outcome, finding.detail) == (
        "unverified",
        "the date the training data stops is not known",
    )


def test_a_file_of_the_wrong_length_is_reported_by_size_without_hashing_it(world):
    _, dirs = world
    (dirs["bundle_dir"] / "example_weights.download").write_bytes(b"short")
    finding = next(
        f for f in _verify(world).findings if f.check == "weights:example_weights.download"
    )
    assert finding.outcome == "conflict"
    assert "bytes" in finding.detail and "SHA-256" not in finding.detail


def test_a_known_cutoff_alone_does_not_verify_an_inferred_split(world):
    record, dirs = world
    record["training"].update(data_cutoff="2021-04", data_cutoff_basis="documented")
    record["graph"].update(release="v2.1", release_basis="observed")
    report = verify_checkpoint(record, **dirs)
    assert report.status == "exploratory"
    assert [r.split(":")[0] for r in report.reasons] == ["training"]


@pytest.mark.parametrize("name", ["TxGNNExplorer/model.pt", "example_weights.download"])
def test_weights_that_differ_from_their_hash_are_a_conflict(world, name):
    record, dirs = world
    (dirs["bundle_dir"] / name).write_bytes(b"other bytes!!!!")  # same length as neither
    report = verify_checkpoint(record, **dirs)
    assert report.status == "conflict"
    assert _outcomes(report)[f"weights:{name}"] == "conflict"
    assert report.clean_temporal_comparison == "excluded"


def test_same_size_different_content_is_caught_by_the_hash_not_the_size(world):
    _, dirs = world
    path = dirs["bundle_dir"] / "TxGNNExplorer" / "model.pt"
    path.write_bytes(b"x" * path.stat().st_size)
    finding = next(
        f for f in _verify(world).findings if f.check == "weights:TxGNNExplorer/model.pt"
    )
    assert finding.outcome == "conflict"
    assert "SHA-256" in finding.detail


def test_a_missing_file_cannot_be_verified_but_is_not_a_conflict(world):
    record, dirs = world
    (dirs["graph_dir"] / "kg.csv").unlink()
    report = verify_checkpoint(record, **dirs)
    assert report.status == "exploratory"
    assert _outcomes(report)["graph:kg.csv"] == "unverified"
    assert "not on this machine" in next(r for r in report.reasons if "kg.csv" in r)


def test_a_changed_model_config_names_the_setting(world):
    record, dirs = world
    (dirs["bundle_dir"] / "TxGNNExplorer" / "config.pkl").write_bytes(
        pickle.dumps({**CONFIG, "n_hid": 16})
    )
    report = verify_checkpoint(record, **dirs)
    finding = next(f for f in report.findings if f.check == "model_config")
    assert (finding.outcome, "n_hid" in finding.detail) == ("conflict", True)


def test_a_config_that_would_run_code_is_refused_and_never_run(world, tmp_path):
    record, dirs = world
    marker = tmp_path / "ran"

    class Evil:
        def __reduce__(self):
            return (marker.write_text, ("pwned",))

    (dirs["bundle_dir"] / "TxGNNExplorer" / "config.pkl").write_bytes(pickle.dumps(Evil()))
    report = verify_checkpoint(record, **dirs)
    assert _outcomes(report)["model_config"] == "conflict"
    assert not marker.exists()


def test_read_plain_pickle_reads_plain_values(tmp_path):
    path = tmp_path / "c.pkl"
    path.write_bytes(pickle.dumps({"a": [1, 2.5, None, True, "x"]}))
    assert read_plain_pickle(path) == {"a": [1, 2.5, None, True, "x"]}


# The old smoke script took TxGNN's own defaults, which are a different split and seed.
OLD_SMOKE_DEFAULTS = MATCHING_SCRIPT.replace(
    'default="full_graph"', 'default="complex_disease"'
).replace("default=1", "default=42")


def test_a_script_whose_defaults_disagree_with_the_record_is_flagged(world):
    record, dirs = world
    (dirs["script_dir"] / "smoke_test.py").write_text(OLD_SMOKE_DEFAULTS)
    report = verify_checkpoint(record, **dirs)
    assert report.status == "conflict"
    finding = next(f for f in report.findings if f.check == "script:smoke_test.py")
    assert finding.outcome == "conflict"
    assert "'complex_disease'" in finding.detail and "42" in finding.detail


@pytest.mark.parametrize(
    ("source", "expected"),
    [
        ('data.prepare_split(split="full_graph", seed=1)', {"split": "full_graph", "seed": 1}),
        ('data.prepare_split("random", None, 7)', {"split": "random", "seed": 7}),
        ('data.prepare_split(split="full_graph")', {"split": "full_graph", "seed": 42}),
        ("data.prepare_split()", {"split": "complex_disease", "seed": 42}),
        (MATCHING_SCRIPT, {"split": "full_graph", "seed": 1}),
        (OLD_SMOKE_DEFAULTS, {"split": "complex_disease", "seed": 42}),
        ("print('no split here')", {}),
    ],
)
def test_script_settings_reads_what_the_script_would_use(tmp_path, source, expected):
    path = tmp_path / "s.py"
    path.write_text(source)
    assert script_settings(path) == expected


@pytest.mark.parametrize(
    "source",
    [
        'data.prepare_split(split="full_graph", seed=2)',
        'data.prepare_split(split="random", seed=1)',
        "data.prepare_split()",
    ],
)
def test_each_way_of_loading_with_another_split_or_seed_is_a_conflict(world, source):
    record, dirs = world
    (dirs["script_dir"] / "other.py").write_text(source)
    assert _outcomes(verify_checkpoint(record, **dirs))["script:other.py"] == "conflict"


def test_a_script_that_never_loads_a_split_is_not_listed(world):
    record, dirs = world
    (dirs["script_dir"] / "explain.py").write_text("print('explain')")
    assert "script:explain.py" not in _outcomes(verify_checkpoint(record, **dirs))


def test_the_report_carries_the_record_and_leaves_it_unchanged(world):
    record, dirs = world
    before = json.dumps(record, sort_keys=True)
    report = verify_checkpoint(record, **dirs)
    assert json.dumps(record, sort_keys=True) == before
    saved = json.loads(to_json(report))
    assert saved["status"] == "exploratory"
    assert saved["record"] == record
    assert {f["outcome"] for f in saved["findings"]} <= {"match", "conflict", "unverified"}
    assert isinstance(report, CheckpointReport) and replace(report, status="x").status == "x"


def test_the_command_line_exits_non_zero_only_on_a_conflict(world, tmp_path, monkeypatch, capsys):
    record, dirs = world
    path = tmp_path / "record.json"
    path.write_text(json.dumps(record))
    monkeypatch.setattr("stage1.txgnn_checkpoint.BUNDLE_DIR", dirs["bundle_dir"])
    monkeypatch.setattr("stage1.txgnn_checkpoint.GRAPH_DIR", dirs["graph_dir"])
    monkeypatch.setattr("stage1.txgnn_checkpoint.SCRIPT_DIR", dirs["script_dir"])
    monkeypatch.setattr(
        "stage1.txgnn_checkpoint.verify_checkpoint",
        lambda rec, _orig=verify_checkpoint: _orig(rec, **dirs),
    )
    out = tmp_path / "out" / "report.json"
    assert main(["--record", str(path), "--out", str(out)]) == 0
    assert json.loads(out.read_text())["status"] == "exploratory"
    assert "clean temporal comparison: excluded" in capsys.readouterr().out

    (dirs["script_dir"] / "smoke_test.py").write_text(OLD_SMOKE_DEFAULTS)
    assert main(["--record", str(path)]) == 1


# --- the committed record and the real container scripts (no downloaded data needed) ---


@pytest.fixture(scope="module")
def committed():
    return json.loads(RECORD.read_text())


def test_the_committed_record_names_itself_after_the_model_hash(committed):
    model = committed["weights"]["files"]["TxGNNExplorer/model.pt"]["sha256"]
    assert committed["checkpoint_id"] == f"txgnn-{model[:12]}"


def test_the_committed_record_is_honest_about_what_is_only_inferred(committed):
    training = committed["training"]
    assert training["basis"] == "inferred"
    assert training["data_cutoff"] is None
    assert committed["graph"]["release"] is None
    assert committed["known_unknowns"]


def test_every_container_script_loads_the_weights_the_way_the_record_says(committed):
    findings = _script_findings(committed, SCRIPT_DIR)
    assert {f.check for f in findings} >= {"script:smoke_test.py", "script:similar_diseases.py"}
    assert [f for f in findings if f.outcome != "match"] == []
