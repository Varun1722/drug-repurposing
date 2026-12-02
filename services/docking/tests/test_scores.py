"""002b: the worker reports GNINA's three scores under their real names, and a missing one as missing.

No Modal, gnina or RDKit is needed (see conftest.py): the functions under test take the SDF
properties GNINA wrote and return what goes into the job events.
Run: uv run --python 3.11 --with pytest --with pydantic pytest services/docking/tests -q
"""

import json
from pathlib import Path

import pytest

import gnina_worker as w

FIXTURES = Path(__file__).parent / "fixtures"
THREE = {"poseScore", "cnnAffinity", "vinaAffinity"}


def recorded_event() -> dict:
    """The target_complete event for the fixed GNINA output, built with the worker's own functions."""
    data = json.loads((FIXTURES / "gnina_outputs.json").read_text())
    results = []
    settings = w.run_settings(data["box"], data["posesRequested"])
    for lig in data["ligands"]:
        poses = [w.shape_pose(p) for p in lig["poses"]]
        result = w.docked_result(lig["name"], poses, settings, data["engine"])
        results.append(w.result_event_fields(result, lig, data["protein"], data["pdbId"], data["round"]))
    results.sort(key=lambda r: r["poseScore"], reverse=True)
    return {"type": "target_complete", "protein": data["protein"], "results": results}


def test_pose_gets_the_three_gnina_properties_under_their_real_names():
    pose = w.shape_pose({"CNNscore": 0.875, "CNNaffinity": 6.25, "minimizedAffinity": -8.5, "other": 1})
    assert pose == {"poseScore": 0.875, "cnnAffinity": 6.25, "vinaAffinity": -8.5}


def test_a_score_gnina_did_not_write_is_none_not_zero():
    assert w.shape_pose({}) == {"poseScore": None, "cnnAffinity": None, "vinaAffinity": None}
    only_pose = w.shape_pose({"CNNscore": 0.5})
    assert only_pose == {"poseScore": 0.5, "cnnAffinity": None, "vinaAffinity": None}


def test_a_real_zero_stays_zero():
    # 0.0 is a legitimate pose score and a legitimate affinity: only "not written" is unknown.
    pose = w.shape_pose({"CNNscore": 0.0, "CNNaffinity": 0.0, "minimizedAffinity": 0.0})
    assert pose == {"poseScore": 0.0, "cnnAffinity": 0.0, "vinaAffinity": 0.0}


@pytest.mark.parametrize("bad", ["nan", "inf", float("nan"), float("inf"), "not a number", [], None])
def test_a_value_that_is_not_a_finite_number_is_unknown(bad):
    assert w.shape_pose({"CNNaffinity": bad})["cnnAffinity"] is None


def test_numbers_that_arrive_as_text_are_read_as_numbers():
    assert w.shape_pose({"CNNscore": "0.75"})["poseScore"] == 0.75


def test_the_best_pose_is_chosen_by_pose_score_and_its_own_three_numbers_are_reported():
    poses = [
        {"poseScore": 0.5, "cnnAffinity": 6.0, "vinaAffinity": -9.0},
        {"poseScore": 0.875, "cnnAffinity": None, "vinaAffinity": -7.0},
        {"poseScore": 0.25, "cnnAffinity": 7.0, "vinaAffinity": -10.0},
    ]
    result = w.shape_result("X", poses)
    # The 0.875 pose wins even though other poses have a better affinity, and a missing CNN affinity
    # on the winning pose is not filled in from another pose.
    assert (result["poseScore"], result["cnnAffinity"], result["vinaAffinity"]) == (0.875, None, -7.0)
    assert [p["poseScore"] for p in result["allPoses"]] == [0.875, 0.5, 0.25]


def test_a_pose_with_no_pose_score_ranks_last_and_can_never_be_the_best():
    poses = [
        {"poseScore": None, "cnnAffinity": 9.0, "vinaAffinity": -12.0},
        {"poseScore": 0.125, "cnnAffinity": 5.0, "vinaAffinity": -6.0},
    ]
    result = w.shape_result("X", poses)
    assert result["poseScore"] == 0.125
    assert result["allPoses"][-1]["poseScore"] is None


def test_a_ligand_with_no_pose_score_at_all_fails_instead_of_getting_a_made_up_one():
    poses = [{"poseScore": None, "cnnAffinity": 5.0, "vinaAffinity": -6.0}]
    with pytest.raises(RuntimeError, match="Baricitinib"):
        w.shape_result("Baricitinib", poses)


def test_fixed_gnina_output_gives_exactly_the_recorded_worker_event():
    # worker_events.json is also what the web tests feed through the reader, the database and the views.
    assert recorded_event() == json.loads((FIXTURES / "worker_events.json").read_text())


def test_the_event_uses_only_the_real_names():
    for result in recorded_event()["results"]:
        assert THREE <= set(result)
        assert not [k for k in result if "confidence" in k.lower()]
        for pose in result["allPoses"]:
            assert set(pose) == THREE


def test_a_missing_number_reaches_the_event_as_null():
    by_name = {r["name"]: r for r in recorded_event()["results"]}
    assert by_name["Aspirin"]["vinaAffinity"] is None
    assert by_name["Baricitinib"]["allPoses"][-1]["cnnAffinity"] is None
