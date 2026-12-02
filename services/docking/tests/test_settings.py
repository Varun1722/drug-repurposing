"""002c: every result says how its pose was produced, and what is recorded is what ran.

No Modal, gnina, fpocket or RDKit is needed (see conftest.py).
Run: uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q
"""

import gzip
import subprocess
import sys
import types
from pathlib import Path

import pytest

import gnina_worker as w
from test_scores import recorded_event

FIXTURES = Path(__file__).parent / "fixtures"
SETTINGS_KEYS = {
    "bindingSite", "exhaustiveness", "posesRequested", "posesReturned", "cnnMode", "cnnScoring", "seed", "engine",
}


def flag(cmd: list[str], name: str) -> str:
    return cmd[cmd.index(name) + 1]


def test_a_cocrystallized_ligand_box_from_a_real_pdb_is_recorded_with_its_ligand():
    # 8A27 has a co-crystallized ligand (KY9), so tier 1 picks it and fpocket is never asked.
    box = w._determine_box(FIXTURES / "8A27.pdb")
    site = w.run_settings(box, 10)["bindingSite"]
    assert site["method"] == "cocrystallized_ligand"
    assert site["ligand"] == "KY9"
    assert site["pocketRank"] is None
    assert site["center"] == [box["center_x"], box["center_y"], box["center_z"]]
    assert site["size"] == [box["size_x"], box["size_y"], box["size_z"]]


def test_the_gnina_command_is_built_from_the_settings_that_are_saved():
    box = w._determine_box(FIXTURES / "8A27.pdb")
    settings = w.run_settings(box, 10)
    cmd = w.gnina_command(Path("r.pdb"), Path("l.sdf"), Path("o.sdf.gz"), settings)
    site = settings["bindingSite"]
    assert [float(flag(cmd, f"--center_{a}")) for a in "xyz"] == site["center"]
    assert [float(flag(cmd, f"--size_{a}")) for a in "xyz"] == site["size"]
    assert int(flag(cmd, "--exhaustiveness")) == settings["exhaustiveness"] == w.EXHAUSTIVENESS
    assert int(flag(cmd, "--num_modes")) == settings["posesRequested"] == 10
    assert flag(cmd, "--cnn") == settings["cnnMode"] == "fast"
    assert flag(cmd, "--cnn_scoring") == settings["cnnScoring"] == "rescore"
    assert int(flag(cmd, "--seed")) == settings["seed"] == 42


@pytest.mark.parametrize("asked, used", [(0, 1), (10, 10), (50, w.MAX_POSES)])
def test_the_recorded_pose_request_is_the_clamped_number_gnina_was_given(asked, used):
    settings = w.run_settings(w._blind_box(FIXTURES / "8A27.pdb"), asked)
    assert settings["posesRequested"] == used
    assert flag(w.gnina_command(Path("r"), Path("l"), Path("o"), settings), "--num_modes") == str(used)


def test_a_predicted_pocket_is_recorded_with_its_rank_and_no_ligand():
    box = {"center_x": 1.0, "center_y": 2.0, "center_z": 3.0, "size_x": 15.0, "size_y": 15.0, "size_z": 15.0,
           "method": "pocket_prediction", "pocket_rank": 4}
    site = w.run_settings(box, 10)["bindingSite"]
    assert (site["method"], site["ligand"], site["pocketRank"]) == ("pocket_prediction", None, 4)


def test_a_blind_box_says_blind():
    assert w.run_settings(w._blind_box(FIXTURES / "8A27.pdb"), 10)["bindingSite"]["method"] == "blind_docking"


def test_poses_returned_counts_what_gnina_gave_back_not_what_was_asked():
    by_name = {r["name"]: r["settings"] for r in recorded_event()["results"]}
    assert (by_name["Baricitinib"]["posesRequested"], by_name["Baricitinib"]["posesReturned"]) == (10, 3)
    assert (by_name["Aspirin"]["posesRequested"], by_name["Aspirin"]["posesReturned"]) == (10, 1)


def test_every_result_in_the_event_carries_the_full_settings():
    for result in recorded_event()["results"]:
        assert set(result["settings"]) == SETTINGS_KEYS
        assert result["settings"]["bindingSite"]["method"] == "pocket_prediction"
        assert result["settings"]["engine"] == "gnina v1.3.3"


def test_the_gnina_version_is_the_first_line_it_prints(monkeypatch):
    w.gnina_version.cache_clear()
    calls = []

    def fake_run(cmd, **kwargs):
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, 0, stdout="\n  gnina v1.3.3 HEAD:abc1234   Built Feb 1 2025.\nmore\n", stderr="")

    monkeypatch.setattr(w.subprocess, "run", fake_run)
    assert w.gnina_version() == "gnina v1.3.3 HEAD:abc1234   Built Feb 1 2025."
    assert w.gnina_version() == "gnina v1.3.3 HEAD:abc1234   Built Feb 1 2025."
    assert calls == [["gnina", "--version"]], "read once per container"


@pytest.mark.parametrize("outcome", ["missing binary", "nonzero exit", "silent"])
def test_a_gnina_version_that_cannot_be_read_is_none_not_a_guess(monkeypatch, outcome):
    w.gnina_version.cache_clear()

    def fake_run(cmd, **kwargs):
        if outcome == "missing binary":
            raise FileNotFoundError("gnina")
        code = 1 if outcome == "nonzero exit" else 0
        out = "error: unknown option" if outcome == "nonzero exit" else ""
        return subprocess.CompletedProcess(cmd, code, stdout=out, stderr="")

    monkeypatch.setattr(w.subprocess, "run", fake_run)
    assert w.gnina_version() is None


def test_dock_one_runs_exactly_the_command_its_saved_settings_describe(monkeypatch):
    # _dock_one with GNINA, RDKit and the ligand embedding stood in for: the argv GNINA receives is
    # rebuilt from the settings _dock_one returns, so the two cannot drift apart.
    w.gnina_version.cache_clear()
    ran = []

    def fake_run(cmd, **kwargs):
        if cmd[:2] == ["gnina", "--version"]:
            return subprocess.CompletedProcess(cmd, 0, stdout="gnina v1.3.3\n", stderr="")
        ran.append(cmd)
        with gzip.open(cmd[cmd.index("-o") + 1], "wb") as out:
            out.write(b"")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    class Pose:
        def __init__(self, props):
            self.props = props

        def GetPropsAsDict(self):
            return self.props

    chem = types.SimpleNamespace(ForwardSDMolSupplier=lambda _: [Pose({"CNNscore": 0.5}), None, Pose({"CNNscore": 0.75})])
    monkeypatch.setitem(sys.modules, "rdkit", types.SimpleNamespace(Chem=chem))
    monkeypatch.setattr(w, "_embed_ligand", lambda smiles, path: None)
    monkeypatch.setattr(w.subprocess, "run", fake_run)

    box = w._determine_box(FIXTURES / "8A27.pdb")
    result = w._dock_one(FIXTURES / "8A27.pdb", box, "Aspirin", "CC(=O)Oc1ccccc1C(=O)O", 10)
    [cmd] = ran
    receptor, ligand, out = (Path(cmd[cmd.index(f)+1]) for f in ("-r", "-l", "-o"))
    assert cmd == w.gnina_command(receptor, ligand, out, result["settings"])
    assert result["settings"]["bindingSite"]["ligand"] == "KY9"
    assert (result["settings"]["posesRequested"], result["settings"]["posesReturned"]) == (10, 2)
    assert result["settings"]["engine"] == "gnina v1.3.3"
