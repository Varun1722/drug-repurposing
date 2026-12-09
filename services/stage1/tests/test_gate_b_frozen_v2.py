"""013q: the committed v2 frozen files themselves.

Written from the contract and the v2 spec only. The v2 manifest and answer key are read through
`load_version(2)`, never opened by the author; every expectation is a number the contract or the
spec states. Skipped where the v2 files are absent (before the freeze).
"""

import json
from pathlib import Path

import pytest

from stage1.gate_b_protocol import judge_calls, load_version, paths

V1_MANIFEST_HASH = "d558f02a7b9513bcbf24da1d6ef2d497a3f1967e37704c5eb880261eee85ed90"
APPENDED = 10
NOT_DRAWN = 135
JUDGE_CALLS = 6_670
UNCITED_HELD_OUT_CASES = 131
UNCITED_HELD_OUT_FAMILIES = 57
CITED_HELD_OUT_CASES = 946
DOSSIER_NO_KNOWN_DRUG = 2_478

pytestmark = pytest.mark.skipif(
    not all(Path(path).exists() for path in paths(2)), reason="protocol v2 is not frozen yet"
)


@pytest.fixture(scope="module")
def v1():
    return load_version(1)


@pytest.fixture(scope="module")
def v2():
    return load_version(2)


@pytest.fixture(scope="module")
def spec():
    return json.loads(Path(paths(2)[2]).read_text(encoding="utf-8"))


def cases_of(manifest: dict, track: str, partition: str | None = None) -> list[dict]:
    return [
        case
        for case in manifest["cases"]
        if case["track"] == track and partition in (None, case["partition"])
    ]


def dropped_counts(manifest: dict, track: str) -> dict:
    return {row["reason"]: row["count"] for row in manifest["dropped"] if row["track"] == track}


def contamination(manifest: dict) -> dict:
    return {row["what"]: row for row in manifest["contamination"]}


def test_v1_files_are_unchanged(v1):
    assert v1.version == 1
    assert v1.manifest["manifest_hash"] == V1_MANIFEST_HASH


def test_v2_loads_clean_with_its_v1_predecessor(v2, spec):
    assert v2.version == 2
    manifest = v2.manifest
    assert manifest["protocol_version"] == 2
    assert manifest["rules"] == spec
    assert spec["supersedes"]["manifest_hash"] == V1_MANIFEST_HASH


def test_every_v1_case_is_kept_as_it_was(v1, v2):
    v2_cases = {case["case_id"]: case for case in v2.manifest["cases"]}
    for case in v1.manifest["cases"]:
        kept = v2_cases[case["case_id"]]
        for field in ("track", "partition", "family_ids"):
            assert kept[field] == case[field], (case["case_id"], field)


def test_exactly_ten_new_cases_all_dossier_held_out(v1, v2):
    old = {case["case_id"] for case in v1.manifest["cases"]}
    new = [case for case in v2.manifest["cases"] if case["case_id"] not in old]
    assert len(new) == APPENDED
    assert all((case["track"], case["partition"]) == ("dossier", "held_out") for case in new)


def test_dossier_partitions_are_20_5_and_40(v1, v2):
    manifest = v2.manifest
    sizes = {p: len(cases_of(manifest, "dossier", p)) for p in manifest["counts"]["dossier"]}
    assert sizes == {"development": 20, "calibration": 5, "held_out": 40}
    assert {p: row["cases"] for p, row in manifest["counts"]["dossier"].items()} == sizes


def test_not_drawn_drops_by_the_ten_appended(v1, v2):
    assert dropped_counts(v2.manifest, "dossier")["not_drawn"] == NOT_DRAWN
    assert dropped_counts(v1.manifest, "dossier")["not_drawn"] == NOT_DRAWN + APPENDED


def test_judge_budget_is_6670_calls_over_the_spec_lines(v2, spec):
    budget = v2.manifest["judge_budget"]
    assert budget == judge_calls(v2.manifest)
    assert budget["total_calls"] == JUDGE_CALLS
    names = [line["name"] for line in spec["judge_budget"]["lines"]]
    assert len(names) == 10
    assert [line["name"] for line in budget["lines"]] == names
    assert "reviewer_time" not in v2.manifest


def test_promote_is_not_permitted(v2):
    assert v2.manifest["promote_permitted"] is False
    assert all(role["state"] == "model" for role in v2.manifest["rules"]["annotators"]["roles"])


def test_uncited_held_out_profile_cases(v2):
    """P1's deciding reading: 131 held-out cases in 57 families whose study the annotation universe
    does not cite; the cited ones are the counted contamination row."""
    held = {case["case_id"]: case for case in cases_of(v2.manifest, "profile", "held_out")}
    answers = v2.answers(sorted(held), purpose="locked_evaluation")
    uncited = [case_id for case_id in held if not answers[case_id]["annotation_cites_case_study"]]
    assert len(uncited) == UNCITED_HELD_OUT_CASES
    assert len({tuple(held[case_id]["family_ids"]) for case_id in uncited}) == (
        UNCITED_HELD_OUT_FAMILIES
    )
    assert len(held) - len(uncited) == CITED_HELD_OUT_CASES


def test_contamination_rows_carry_the_spec_notes(v2, spec):
    rows = v2.manifest["contamination"]
    for wanted in spec["contamination_rows"]:
        matching = [row for row in rows if row["what"] == wanted["what"]]
        assert len(matching) == 1, wanted["what"]
        assert matching[0]["note"] == wanted["note"]
    counts = {what: row["count"] for what, row in contamination(v2.manifest).items()}
    assert counts["held_out_profile_cases_cited_by_annotation"] == CITED_HELD_OUT_CASES
    assert counts["dossier_no_known_drug"] == DOSSIER_NO_KNOWN_DRUG
