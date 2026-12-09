"""013p, failure case 19: the committed frozen files themselves.

Written from the contract only. The manifest and the answer key are read through `load_protocol`,
never opened by the author. The last test rebuilds the freeze from the real pinned data and is
skipped where the downloads or `data/raw` are absent.
"""

import json
import re
from collections import Counter
from pathlib import Path

import pytest

from stage1.gate_b_freeze import compute_freeze, load_world
from stage1.gate_b_protocol import (
    ANSWER_KEY,
    MANIFEST,
    SPEC,
    ProtocolError,
    answer_key_bytes,
    check_protocol,
    load_protocol,
    manifest_hash,
    reviewer_minutes,
    spec_hash,
)

STAGE1 = Path(__file__).resolve().parents[1]
RHEUMATOID_ARTHRITIS = "MONDO:0008383"
CUTOFF = "2026-12-09"
PACKETS = 10_377  # Phenopacket Store 0.1.27
UNIVERSE = 5_903  # MATRIX-scored, clinically recognised, official-filter diseases
DEVELOPMENT_IN_UNIVERSE = 11
# Measured before the freeze (contract, selection rules); the remaining 275 were acceptable before
# related_to_selected, and 35 of them are drawn.
DOSSIER_DROPPED = {
    "no_primekg_node": 479,
    "gate_a_evaluation_disease": 42,
    "no_known_drug": 2_478,
}
# The contract states only the sum of the two related reasons: 5,903 - 11 - 479 - 42 - 2,478 - 275.
RELATED_TO_GATE_A_OR_DEVELOPMENT = 2_618
ACCEPTABLE_BEFORE_RELATED_TO_SELECTED = 275


@pytest.fixture(scope="module")
def protocol():
    return load_protocol()


@pytest.fixture(scope="module")
def manifest(protocol):
    return protocol.manifest


def cases_of(manifest: dict, track: str, partition: str | None = None) -> list[dict]:
    return [
        case
        for case in manifest["cases"]
        if case["track"] == track and partition in (None, case["partition"])
    ]


def dropped_counts(manifest: dict, track: str) -> dict:
    return {row["reason"]: row["count"] for row in manifest["dropped"] if row["track"] == track}


def test_19_paths_are_the_three_files_under_gate_b():
    assert Path(MANIFEST).resolve() == STAGE1 / "gate_b" / "protocol_manifest.v1.json"
    assert Path(ANSWER_KEY).resolve() == STAGE1 / "gate_b" / "answer_key.v1.json"
    assert Path(SPEC).resolve() == STAGE1 / "gate_b" / "protocol_spec.v1.json"


def test_19_frozen_files_load_clean(manifest):
    spec = json.loads(Path(SPEC).read_text(encoding="utf-8"))
    report = check_protocol(manifest, answer_key=Path(ANSWER_KEY).read_bytes(), spec=spec)
    assert report.violations == []
    assert all(count > 0 for count in report.checked.values()), report.checked
    assert manifest["rules"] == spec
    assert manifest["spec_hash"] == spec_hash(spec)
    assert manifest["manifest_hash"] == manifest_hash(manifest)
    stored = Path(MANIFEST).read_text(encoding="utf-8")
    assert stored == json.dumps(manifest, indent=2) + "\n"


def test_19_dossier_partitions_are_20_5_and_30(manifest):
    sizes = {p: len(cases_of(manifest, "dossier", p)) for p in manifest["counts"]["dossier"]}
    assert sizes == {"development": 20, "calibration": 5, "held_out": 30}
    counts = manifest["counts"]["dossier"]
    assert {partition: row["cases"] for partition, row in counts.items()} == sizes
    assert len(manifest["gate_a"]["development_mondo_ids"]) == 20
    development = {case["case_id"] for case in cases_of(manifest, "dossier", "development")}
    assert development == set(manifest["gate_a"]["development_mondo_ids"])


def test_19_rheumatoid_arthritis_is_the_demonstration_case(manifest):
    flagged = [case for case in manifest["cases"] if case["demonstration"]]
    assert [(c["case_id"], c["track"], c["partition"]) for c in flagged] == [
        (RHEUMATOID_ARTHRITIS, "dossier", "development")
    ]


def test_19_cutoff_and_dates(manifest):
    assert manifest["rules"]["cutoff"] == CUTOFF
    # ISO dates compare as text.
    assert all(case["first_available"] <= CUTOFF for case in manifest["cases"])
    assert all(item["first_available"] <= CUTOFF for item in manifest["inputs"])
    assert {case["first_available"] for case in cases_of(manifest, "profile")} == {"2026-06-09"}
    assert {case["first_available"] for case in cases_of(manifest, "dossier")} == {"2026-08-03"}


def test_19_promote_is_not_permitted(manifest):
    assert manifest["promote_permitted"] is False
    roles = manifest["rules"]["annotators"]["roles"]
    assert len(roles) >= 1
    assert all(role["state"] == "not_secured" and role["reason"] for role in roles)


def test_19_transfer_audit_has_50_held_out_cases_of_50_families(manifest):
    ids = manifest["transfer_audit_case_ids"]
    held = {case["case_id"]: case for case in cases_of(manifest, "profile", "held_out")}
    assert len(ids) == len(set(ids)) == 50
    assert set(ids) <= set(held)
    assert len({tuple(held[case_id]["family_ids"]) for case_id in ids}) == 50


def test_19_reviewer_time_is_8250_minutes(manifest):
    time = manifest["reviewer_time"]
    assert time["total_minutes"] == 8_250
    assert time["adjudication_minutes"] == 1_200
    assert {line["name"]: line["minutes"] for line in time["lines"]} == {
        "dossier_arm_reviews": 1_800,
        "dossier_reference_annotation": 2_700,
        "profile_transfer_audit": 1_500,
        "calibration_pilot_reviews": 600,
        "calibration_pilot_reference": 450,
    }
    assert reviewer_minutes(manifest) == time


def test_19_no_gate_a_evaluation_disease_among_the_cases(manifest):
    evaluation = set(manifest["gate_a"]["evaluation_mondo_ids"])
    assert len(evaluation) == 120
    development = set(manifest["gate_a"]["development_mondo_ids"])
    assert len(development) == 20
    assert not evaluation & development
    assert not evaluation & {case["case_id"] for case in manifest["cases"]}
    evaluation_families = set(manifest["gate_a"]["evaluation_family_ids"])
    assert len(evaluation_families) >= 1
    drawn = cases_of(manifest, "dossier", "calibration") + cases_of(manifest, "dossier", "held_out")
    assert not any(evaluation_families & set(case["family_ids"]) for case in drawn)


def test_19_profile_family_cap_of_5_holds(manifest):
    per_family = Counter(tuple(case["family_ids"]) for case in cases_of(manifest, "profile"))
    assert 1 <= max(per_family.values()) <= 5
    assert manifest["rules"]["tracks"]["profile"]["selection"]["cases_per_family_max"] == 5


def test_19_partitions_share_no_family_and_no_study(manifest):
    for track in ("profile", "dossier"):
        families, studies = {}, {}
        for case in cases_of(manifest, track):
            for family_id in case["family_ids"]:
                families.setdefault(family_id, set()).add(case["partition"])
            for study_id in case["study_ids"]:
                studies.setdefault(study_id, set()).add(case["partition"])
        assert len(families) >= 1
        assert all(len(partitions) == 1 for partitions in families.values())
        assert all(len(partitions) == 1 for partitions in studies.values())
    assert len({s for case in cases_of(manifest, "profile") for s in case["study_ids"]}) > 100


def test_19_profile_split_can_reach_its_floors(manifest):
    counts = manifest["counts"]["profile"]
    thresholds = manifest["rules"]["thresholds"]
    assert all(row["cases"] >= 1 for row in counts.values())
    assert counts["held_out"]["families"] >= thresholds["error_gate_families_min"] == 35
    assert counts["held_out"]["families"] >= thresholds["promotion"]["families_min"] == 30
    held = {tuple(case["family_ids"]) for case in cases_of(manifest, "profile", "held_out")}
    assert len(held) == counts["held_out"]["families"]


def test_19_kept_and_dropped_sum_to_the_packets_and_to_the_universe(manifest):
    profile = dropped_counts(manifest, "profile")
    assert set(profile) <= {
        "no_observed_feature",
        "diagnosis_not_in_annotations",
        "over_family_cap",
    }
    assert len(cases_of(manifest, "profile")) + sum(profile.values()) == PACKETS
    dossier = dropped_counts(manifest, "dossier")
    for reason, count in DOSSIER_DROPPED.items():
        assert dossier[reason] == count, reason
    related = dossier["related_to_gate_a_evaluation"] + dossier["related_to_development"]
    assert related == RELATED_TO_GATE_A_OR_DEVELOPMENT
    assert "family_too_broad" not in dossier  # the measured reasons already sum to the universe
    drawn = 30 + 5
    remaining = dossier.get("related_to_selected", 0) + dossier.get("not_drawn", 0)
    assert remaining == ACCEPTABLE_BEFORE_RELATED_TO_SELECTED - drawn
    assert DEVELOPMENT_IN_UNIVERSE + drawn + sum(dossier.values()) == UNIVERSE


def test_19_inputs_carry_the_pins_the_rules_name(manifest):
    rules = {item["name"]: item for item in manifest["rules"]["inputs"]}
    assert {item["name"] for item in manifest["inputs"]} == set(rules)
    for item in manifest["inputs"]:
        assert item["pin"] == rules[item["name"]]["pin"]
        assert item["first_available"] == rules[item["name"]]["first_available"]
        assert isinstance(item["bytes"], int) and item["bytes"] > 0


def test_19_answers_are_handed_out_for_locked_evaluation_only(protocol, manifest):
    held = [case["case_id"] for case in cases_of(manifest, "profile", "held_out")]
    answers = protocol.answers(held, purpose="locked_evaluation")
    assert set(answers) == set(held)
    for purpose in ("development", "calibration"):
        with pytest.raises(ProtocolError) as refused:
            protocol.answers(held[:1], purpose=purpose)
        assert any(v.startswith("purpose") for v in refused.value.violations)
        assert all(row["partition"] != "held_out" for row in protocol.cases("profile", purpose=purpose))


def test_19_case_rows_name_no_diagnosis(protocol, manifest):
    """Failure case 11 on the frozen files. A gene symbol can be a substring of anything, so the
    cohort is compared with whole values; an OMIM id is distinctive enough to search for."""
    profile = cases_of(manifest, "profile")
    ids = [case["case_id"] for case in profile]
    answers = protocol.answers(ids, purpose="locked_evaluation")
    hidden = {a[field] for a in answers.values() for field in ("diagnosis_id", "diagnosis_label", "cohort")}
    family_id = re.compile(r"pps:[0-9a-f]{16}")
    for case in profile:
        assert all(family_id.fullmatch(value) for value in case["family_ids"])
        assert not hidden & {*case["family_ids"], *case["study_ids"], case["case_id"]}
    rows = json.dumps(manifest["cases"])
    assert not [d for d in {a["diagnosis_id"] for a in answers.values()} if d in rows]
    assert not hidden & set(manifest)


def test_19_rebuild_from_the_pinned_inputs_gives_the_stored_files(manifest):
    raw = STAGE1 / "gate_b" / "raw"
    if not (raw / "all_phenopackets.zip").exists() or not (STAGE1 / "data" / "raw").exists():
        pytest.skip("gate_b/raw/all_phenopackets.zip or data/raw is absent")
    spec = json.loads(Path(SPEC).read_text(encoding="utf-8"))
    rebuilt, answer_key = compute_freeze(spec, load_world(spec), frozen_on=manifest["frozen_on"])
    assert rebuilt == manifest
    assert answer_key_bytes(answer_key) == Path(ANSWER_KEY).read_bytes()
