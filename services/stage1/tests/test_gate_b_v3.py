"""013r: Gate B protocol v3 (one judge, qualification waived), its checks and its freeze.

Shapes follow tests/test_gate_b_v2.py: the small world of gate_b_world.py, with v3 drawn on the small
v2 freeze. Each stored-side edit recomputes what follows from it (counts, judge budget, hashes) so
only the rule under test trips. The frozen real files are checked at the end (skipped without them).
"""

import copy

import pytest
from gate_b_world import (
    DOSSIER_APPENDED,
    FROZEN_ON,
    K,
    SMALL_JUDGE_LINES_V3,
    SMALL_JUDGE_TOTAL_V3,
    add_cases,
    case_by_id,
    cases_of,
    codes,
    freeze,
    freeze_v3,
    key_bytes,
    real_spec_v3,
    recount_dossier,
    recount_profile,
    refused_v3,
    rehash,
    small_world,
    with_rules,
    write_files_v2,
)
from test_gate_b_v2 import dossier_row, development_profile_family

from stage1.gate_b_freeze import compute_freeze
from stage1.gate_b_protocol import (
    SUPPORTED_VERSIONS,
    check_protocol,
    judge_calls,
    load_protocol,
    load_version,
    paths,
    promote_permitted,
    rules_shape_violations,
)


@pytest.fixture(scope="module")
def frozen_v3():
    """Read-only in this module: a test that edits takes its own `freeze_v3()`."""
    return freeze_v3()


# --- the small v3 freeze ---------------------------------------------------------------------


def test_v3_manifest_loads_with_its_v2_predecessor(frozen_v3, tmp_path):
    manifest, key, spec, predecessor = frozen_v3
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=predecessor)
    assert report.violations == []
    protocol = load_protocol(**write_files_v2(tmp_path, manifest, key, spec, predecessor))
    assert protocol.version == 3
    assert "reviewer_time" not in manifest


def test_v3_keeps_every_v2_case_and_adds_none(frozen_v3):
    manifest, _, _, predecessor = frozen_v3
    assert manifest["cases"] == predecessor["cases"]  # the appended diseases carried over
    held_out = {case["case_id"] for case in cases_of(manifest, "dossier", "held_out")}
    assert set(DOSSIER_APPENDED) <= held_out


def test_v3_judge_budget_is_one_judge_per_line(frozen_v3):
    manifest, _, spec, _ = frozen_v3
    lines = [
        (
            row["name"],
            row["cases_from"],
            row["cases"],
            row["arms"],
            row["items_per_case"],
            row["models"],
            row["calls"],
        )
        for row in manifest["judge_budget"]["lines"]
    ]
    assert lines == SMALL_JUDGE_LINES_V3
    assert manifest["judge_budget"]["total_calls"] == SMALL_JUDGE_TOTAL_V3
    assert manifest["judge_budget"] == judge_calls(manifest)
    assert {line["name"] for line in spec["judge_budget"]["lines"]}.isdisjoint(
        {"qualification", "prompt_pilot_medfact_1", "prompt_pilot_medfact"}
    )


def test_v3_contamination_rows_are_the_specs(frozen_v3):
    manifest, _, spec, _ = frozen_v3
    stored = {row["what"]: row for row in manifest["contamination"]}
    for named in spec["contamination_rows"]:
        assert stored[named["what"]]["note"] == named["note"]
    for gone in ("judge_benchmark_in_training_data", "judge_benchmark_label_noise"):
        assert gone not in stored
    for new in ("judge_qualification_waived_post_hoc", "single_judge_no_second_opinion"):
        assert stored[new]["count"] is None


def test_v3_never_permits_promote(tmp_path):
    manifest, key, spec, predecessor = freeze_v3()
    assert manifest["promote_permitted"] is False
    assert promote_permitted(spec) is False
    manifest["promote_permitted"] = True
    assert refused_v3(tmp_path, rehash(manifest), key, spec, predecessor) == {"promote_permitted"}


def test_v3_freeze_without_its_predecessor_is_refused(frozen_v3):
    _, _, spec, _ = frozen_v3
    with pytest.raises(Exception) as error:
        compute_freeze(copy.deepcopy(spec), small_world(spec), frozen_on=FROZEN_ON)
    assert "cases_changed" in str(error.value)


def test_v3_judge_budget_edit_is_caught(frozen_v3, tmp_path):
    manifest, key, spec, predecessor = copy.deepcopy(frozen_v3)
    manifest["judge_budget"]["total_calls"] += 1
    assert refused_v3(tmp_path, rehash(manifest), key, spec, predecessor) == {"judge_budget"}


# --- (f) cases_changed -----------------------------------------------------------------------


def test_a_v2_appended_disease_missing_is_cases_changed(tmp_path):
    """K1 removed; held_out_cases goes to 1 so held-out (3) is still held_out_cases + appended."""
    manifest, key, _, predecessor = freeze_v3()
    manifest["cases"].remove(case_by_id(manifest, K[0]))
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    spec = with_rules(
        manifest, lambda rules: rules["tracks"]["dossier"]["selection"].update(held_out_cases=1)
    )
    assert refused_v3(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def test_a_v2_case_moved_is_cases_changed(tmp_path):
    manifest, key, spec, predecessor = freeze_v3()
    for case in development_profile_family(manifest):
        case["partition"] = "calibration"
    recount_profile(manifest)
    assert refused_v3(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_a_v2_case_with_other_family_ids_is_cases_changed(tmp_path):
    manifest, key, spec, predecessor = freeze_v3()
    for case in development_profile_family(manifest):
        case["family_ids"] = ["pps:" + "0" * 16]
    recount_profile(manifest)
    assert refused_v3(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_a_new_disease_is_cases_changed(tmp_path):
    """K3 added as a held-out case; held_out_cases goes to 3 so the sizes agree: only the new case
    (v3 appends none) is wrong."""
    manifest, key, _, predecessor = freeze_v3()
    first_available = case_by_id(manifest, K[3])["first_available"]
    row = dossier_row(K[2], "held_out", ["primekg:303", "primekg:393"], first_available)
    add_cases(manifest, [row])
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    spec = with_rules(
        manifest, lambda rules: rules["tracks"]["dossier"]["selection"].update(held_out_cases=3)
    )
    assert refused_v3(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def test_v3_checked_against_the_v1_manifest_is_cases_changed(frozen_v3):
    manifest, key, spec, _ = frozen_v3
    v1, _, _ = freeze()
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=v1)
    assert codes(report.violations) == {"cases_changed"}
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=None)
    assert codes(report.violations) == {"cases_changed"}


# --- (j) the shape ---------------------------------------------------------------------------


def edited(edit) -> list[str]:
    spec = copy.deepcopy(real_spec_v3())
    edit(spec)
    return rules_shape_violations(spec)


def test_the_real_v3_spec_has_the_shape():
    assert rules_shape_violations(real_spec_v3()) == []


def test_a_second_judge_is_a_shape_violation():
    def add(spec):
        roles = spec["annotators"]["roles"]
        roles.insert(1, {**roles[0], "role": "judge_2", "env": "GATE_B_JUDGE_2"})

    assert codes(edited(add)) == {"schema"}


def test_a_medfact_qualification_block_is_a_shape_violation():
    def add(spec):
        spec["judges"]["qualification"] = {"dataset": "medfact_bench"}

    found = edited(add)
    assert codes(found) == {"schema"}
    assert any("qualification" in line for line in found)


@pytest.mark.parametrize("missing", ["qualification_waiver", "prompts", "calls"])
def test_a_v3_spec_without_its_judge_blocks_is_a_shape_violation(missing):
    assert codes(edited(lambda spec: spec["judges"].pop(missing))) == {"schema"}


def test_a_waiver_model_without_a_provider_is_a_shape_violation():
    def drop(spec):
        del spec["judges"]["qualification_waiver"]["models"][0]["provider"]

    assert codes(edited(drop)) == {"schema"}


def test_a_refusal_option_other_than_raise_is_a_shape_violation():
    assert codes(edited(lambda spec: spec["judges"]["calls"].update(refused="store"))) == {"schema"}
    assert codes(edited(lambda spec: spec["judges"]["calls"].pop("refused"))) == {"schema"}


def test_a_budget_line_for_the_medfact_draw_or_two_models_is_a_shape_violation():
    def medfact(spec):
        spec["judge_budget"]["lines"][0]["cases_from"] = "judges.qualification"

    def two(spec):
        spec["judge_budget"]["lines"][0]["models"] = 2

    assert codes(edited(medfact)) == {"schema"}
    assert codes(edited(two)) == {"schema"}


# --- (i) the earlier versions and the real v3 files ------------------------------------------


def test_supported_versions_include_v3():
    assert SUPPORTED_VERSIONS == (1, 2, 3)
    assert [p.name for p in paths(3)] == [
        "protocol_manifest.v3.json",
        "answer_key.v3.json",
        "protocol_spec.v3.json",
    ]


def test_v1_and_v2_files_still_load():
    assert load_version(1).version == 1
    assert load_version(2).version == 2


V3_FILES = all(path.exists() for path in paths(3))


@pytest.mark.skipif(not V3_FILES, reason="the v3 freeze is not in this checkout")
def test_the_frozen_v3_files_are_v2s_cases_with_a_1940_call_budget():
    v3, v2 = load_version(3), load_version(2)
    assert v3.manifest["cases"] == v2.manifest["cases"]
    assert v3.manifest["frozen_on"] == "2026-12-10"
    assert v3.manifest["rules"]["supersedes"]["manifest_hash"] == v2.manifest["manifest_hash"]
    assert v3.manifest["judge_budget"]["total_calls"] == 1940
    assert v3.manifest["promote_permitted"] is False
    assert len(cases_of(v3.manifest, "dossier", "held_out")) == 40
