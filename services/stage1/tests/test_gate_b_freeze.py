"""013p: compute_freeze selection rules, determinism and write_freeze.

Written from the contract only, on the small hand-built spec and world of gate_b_world.py, so
every expectation here is hand-computed. "Failure case N" is the contract's numbering.
"""

import copy
import dataclasses
import hashlib
import json
import re
from collections import Counter

import pytest
from gate_b_world import (
    ACCEPTABLE,
    C_ELIGIBLE,
    CITING_CASE_IDS,
    DEV_NO_NODE,
    DEV_OUTSIDE,
    DISEASES,
    DOSSIER_CALIBRATION,
    DOSSIER_CASES_IN_UNIVERSE,
    DOSSIER_DROPPED,
    DOSSIER_HELD_OUT,
    DOSSIER_WALK,
    EV_MISSING,
    EV_NO_NODE,
    FROZEN_ON,
    GATE_A_DEVELOPMENT,
    GATE_A_EVALUATION,
    GATE_A_FAMILY_NODES,
    PACKETS,
    PROFILE_CALIBRATION_FAMILIES,
    PROFILE_DROPPED,
    PROFILE_FAMILIES,
    PROFILE_HELD_OUT_FAMILIES,
    PROFILE_KEPT,
    RA,
    RELATED_TO_NOT_DRAWN,
    S2,
    UNIVERSE,
    A1,
    A2,
    B1,
    B2,
    D1,
    D2,
    K,
    case_by_id,
    cases_of,
    codes,
    freeze,
    key_bytes,
    raised_codes,
    seeded,
    small_spec,
    small_world,
    write_files,
)

from stage1.gate_b_freeze import compute_freeze, write_freeze
from stage1.gate_b_protocol import (
    ProtocolError,
    check_protocol,
    load_protocol,
    manifest_hash,
    spec_hash,
)

MANIFEST_KEYS = {
    "protocol_id",
    "protocol_version",
    "frozen_on",
    "spec_hash",
    "rules",
    "inputs",
    "gate_a",
    "cases",
    "transfer_audit_case_ids",
    "dropped",
    "counts",
    "contamination",
    "reviewer_time",
    "promote_permitted",
    "answer_key_sha256",
    "manifest_hash",
}
CASE_KEYS = {
    "case_id",
    "track",
    "partition",
    "family_ids",
    "study_ids",
    "demonstration",
    "first_available",
}
PROFILE_FAMILY_ID = re.compile(r"pps:[0-9a-f]{16}")
PACKET_BY_ID = {packet.case_id: packet for packet in PACKETS}
OTHER_SEED = 7


@pytest.fixture(scope="module")
def frozen():
    """Read-only in this module: a test that edits takes its own `freeze()`."""
    return freeze()


def dropped_counts(manifest: dict, track: str) -> dict:
    return {row["reason"]: row["count"] for row in manifest["dropped"] if row["track"] == track}


def family_of(manifest: dict, packet) -> str:
    (family_id,) = case_by_id(manifest, packet.case_id)["family_ids"]
    return family_id


def profile_partitions(manifest: dict) -> dict:
    return {case["case_id"]: case["partition"] for case in cases_of(manifest, "profile")}


# --- the manifest's shape ---------------------------------------------------------------------------


def test_manifest_shape_and_hashes(frozen):
    manifest, key, spec = frozen
    assert set(manifest) == MANIFEST_KEYS
    assert all(set(case) == CASE_KEYS for case in manifest["cases"])
    assert (manifest["protocol_id"], manifest["protocol_version"]) == ("gate-b-protocol", 1)
    assert manifest["frozen_on"] == FROZEN_ON
    assert manifest["rules"] == spec
    assert manifest["spec_hash"] == spec_hash(spec)
    assert manifest["manifest_hash"] == manifest_hash(manifest)
    assert manifest["answer_key_sha256"] == hashlib.sha256(key_bytes(key)).hexdigest()
    assert manifest["inputs"] == small_world(spec).inputs
    assert json.loads(json.dumps(manifest)) == manifest  # plain JSON all the way down


def test_cases_are_sorted_by_track_then_case_id(frozen):
    manifest, _, _ = frozen
    tracks = [case["track"] for case in manifest["cases"]]
    assert len(list(dict.fromkeys(tracks))) == len({*tracks}) == 2
    assert tracks == sorted(tracks, key=tracks.index)  # each track is one block
    for track in ("profile", "dossier"):
        ids = [case["case_id"] for case in cases_of(manifest, track)]
        assert ids == sorted(ids)
        assert len(ids) == len(set(ids))
    for case in manifest["cases"]:
        assert case["family_ids"] == sorted(case["family_ids"])
        assert len(case["family_ids"]) >= 1
        assert case["study_ids"] == sorted(case["study_ids"])


def test_gate_a_block(frozen):
    manifest, _, spec = frozen
    gate_a = manifest["gate_a"]
    assert set(gate_a) == {
        "evaluation_mondo_ids",
        "evaluation_family_ids",
        "development_mondo_ids",
        "files",
    }
    assert set(gate_a["evaluation_mondo_ids"]) == GATE_A_EVALUATION
    assert set(gate_a["development_mondo_ids"]) == GATE_A_DEVELOPMENT
    assert gate_a["files"] == small_world(spec).gate_a_files
    # The union of the evaluation diseases' family ids: EV_IN's node, its three neighbours, and
    # mondo:<id> for the one with no node and the one missing from world.diseases.
    families = set(gate_a["evaluation_family_ids"])
    assert {f for f in families if f.startswith("primekg:")} == GATE_A_FAMILY_NODES
    others = sorted(families - GATE_A_FAMILY_NODES)
    assert len(others) == 2
    for family_id, mondo_id in zip(others, sorted([EV_MISSING, EV_NO_NODE]), strict=True):
        assert family_id.startswith("mondo:")
        assert family_id.endswith(mondo_id.split(":")[1])


# --- failure case 2: profile families -----------------------------------------------------------------


def test_02_cohorts_joined_only_by_a_pmid_or_a_disease_are_one_family(frozen):
    manifest, _, _ = frozen
    for left, right in ((A1, A2), (B1, B2)):
        assert left.cohort != right.cohort
        assert family_of(manifest, left) == family_of(manifest, right)
        partitions = {case_by_id(manifest, p.case_id)["partition"] for p in (left, right)}
        assert len(partitions) == 1


def test_02_components_are_found_over_all_packets(frozen):
    """D1 and D2 are joined only by a packet that leaves for having no observed finding."""
    manifest, _, _ = frozen
    assert family_of(manifest, D1) == family_of(manifest, D2)


def test_02_profile_family_ids_are_opaque_and_one_per_component(frozen):
    manifest, _, _ = frozen
    families = Counter(family_of(manifest, PACKET_BY_ID[c["case_id"]]) for c in cases_of(manifest, "profile"))
    assert len(families) == PROFILE_FAMILIES
    assert all(PROFILE_FAMILY_ID.fullmatch(family_id) for family_id in families)
    # Family C keeps 5 and every other family keeps both of its eligible cases.
    assert sorted(families.values()) == [2] * (PROFILE_FAMILIES - 1) + [5]


@pytest.mark.parametrize("seed", [20261209, OTHER_SEED])
def test_profile_families_are_split_in_seeded_order(seed):
    """The first floor(0.4 x 20) = 8 families are held-out, the next floor(0.2 x 20) = 4
    calibration, the last 8 development."""
    spec = small_spec()
    spec["seed"] = seed
    manifest, _, _ = freeze(spec)
    partition_of = {c["family_ids"][0]: c["partition"] for c in cases_of(manifest, "profile")}
    ordered = sorted(partition_of, key=lambda family_id: seeded(seed, family_id))
    held = PROFILE_HELD_OUT_FAMILIES
    calibration = held + PROFILE_CALIBRATION_FAMILIES
    assert [partition_of[f] for f in ordered[:held]] == ["held_out"] * held
    assert [partition_of[f] for f in ordered[held:calibration]] == ["calibration"] * 4
    assert [partition_of[f] for f in ordered[calibration:]] == ["development"] * 8
    for case in cases_of(manifest, "profile"):
        assert case["partition"] == partition_of[case["family_ids"][0]]


def test_profile_case_rows(frozen):
    manifest, _, _ = frozen
    for case in cases_of(manifest, "profile"):
        packet = PACKET_BY_ID[case["case_id"]]
        assert case["study_ids"] == sorted(packet.pmids)
        assert case["demonstration"] is False
        assert case["first_available"] == "2026-06-09"  # the phenopacket_store input's date


# --- failure case 5 (profile): who leaves, and the sums -----------------------------------------------


def test_05_profile_cases_leave_with_their_first_reason_and_the_sums_hold(frozen):
    manifest, _, _ = frozen
    assert dropped_counts(manifest, "profile") == PROFILE_DROPPED
    kept = cases_of(manifest, "profile")
    assert len(kept) == PROFILE_KEPT
    assert len(kept) + sum(PROFILE_DROPPED.values()) == len(PACKETS)
    kept_ids = {case["case_id"] for case in kept}
    assert all(PACKET_BY_ID[case_id].observed_terms > 0 for case_id in kept_ids)
    assert not {p.case_id for p in PACKETS if p.disease_id in ("OMIM:400009", "OMIM:500002")} & kept_ids


def test_05_family_cap_of_5_keeps_the_first_five_in_seeded_case_order(frozen):
    """The case with no observed finding leaves first, so the cap sees seven and drops two."""
    manifest, _, spec = frozen
    ordered = sorted((p.case_id for p in C_ELIGIBLE), key=lambda c: seeded(spec["seed"], c))
    kept = {c["case_id"] for c in cases_of(manifest, "profile")} & {p.case_id for p in C_ELIGIBLE}
    assert kept == set(ordered[:5])
    per_family = Counter(c["family_ids"][0] for c in cases_of(manifest, "profile"))
    assert max(per_family.values()) == 5


@pytest.mark.parametrize(("cap", "over"), [(5, 2), (6, 1), (7, 0)])
def test_05_family_cap_boundary(cap, over):
    spec = small_spec()
    spec["tracks"]["profile"]["selection"]["cases_per_family_max"] = cap
    manifest, _, _ = freeze(spec)
    # A reason with nothing dropped has no row: every `dropped` count is at least 1.
    assert dropped_counts(manifest, "profile").get("over_family_cap", 0) == over
    assert len(cases_of(manifest, "profile")) == PROFILE_KEPT + 2 - over


def test_dropped_rows_are_one_per_track_and_reason_sorted_and_positive(frozen):
    manifest, _, _ = frozen
    rows = manifest["dropped"]
    assert all(set(row) == {"track", "reason", "count"} for row in rows)
    assert all(isinstance(row["count"], int) and row["count"] >= 1 for row in rows)
    keys = [(row["track"], row["reason"]) for row in rows]
    assert len(keys) == len(set(keys))
    for track in ("profile", "dossier"):
        reasons = [reason for row_track, reason in keys if row_track == track]
        assert reasons == sorted(reasons)
    tracks = [track for track, _ in keys]
    assert tracks == sorted(tracks, key=tracks.index)


# --- transfer audit -----------------------------------------------------------------------------------


def test_transfer_audit_takes_the_first_kept_case_of_the_first_held_out_families(frozen):
    manifest, _, spec = frozen
    seed = spec["seed"]
    held = cases_of(manifest, "profile", "held_out")
    families = sorted({c["family_ids"][0] for c in held}, key=lambda f: seeded(seed, f))
    expected = set()
    for family_id in families[:2]:  # transfer_audit_cases is 2 in the small spec
        members = [c["case_id"] for c in held if c["family_ids"] == [family_id]]
        expected.add(min(members, key=lambda case_id: seeded(seed, case_id)))
    assert len(manifest["transfer_audit_case_ids"]) == 2
    assert set(manifest["transfer_audit_case_ids"]) == expected


# --- failure cases 4 and 5 (dossier): the seeded draw --------------------------------------------------


def test_dossier_walk_order_is_the_hand_computed_one():
    """Guards the fixture: the expectations below assume this order under seed 20261209."""
    seed = small_spec()["seed"]
    assert seed == 20261209
    assert sorted(ACCEPTABLE, key=lambda mondo_id: seeded(seed, mondo_id)) == DOSSIER_WALK


def test_04_05_dossier_draw(frozen):
    """Failure cases 4 and 5: a Gate A evaluation disease, a disease one step from one or sharing a
    parent with one, a disease related to a development disease, one with no PrimeKG node and one
    with no known drug are never drawn."""
    manifest, _, _ = frozen
    partition_of = {case["case_id"]: case["partition"] for case in cases_of(manifest, "dossier")}
    assert partition_of == {
        **dict.fromkeys(GATE_A_DEVELOPMENT, "development"),
        **dict.fromkeys(DOSSIER_HELD_OUT, "held_out"),
        **dict.fromkeys(DOSSIER_CALIBRATION, "calibration"),
    }


def test_05_dossier_diseases_are_counted_under_their_first_reason(frozen):
    manifest, _, _ = frozen
    assert dropped_counts(manifest, "dossier") == DOSSIER_DROPPED


def test_05_dossier_kept_and_dropped_sum_to_the_universe(frozen):
    manifest, _, _ = frozen
    in_universe = {d.mondo_id for d in DISEASES if d.in_universe}
    assert len(in_universe) == UNIVERSE
    kept = [c for c in cases_of(manifest, "dossier") if c["case_id"] in in_universe]
    assert len(kept) == DOSSIER_CASES_IN_UNIVERSE
    assert len(kept) + sum(dropped_counts(manifest, "dossier").values()) == UNIVERSE


def test_05_known_drug_flag_decides_the_draw():
    """K4 is held-out in the base world; without a known drug it is never drawn."""
    diseases = [
        dataclasses.replace(d, known_drug=False) if d.mondo_id == K[3] else d for d in DISEASES
    ]
    spec = small_spec()
    manifest, _, _ = freeze(spec, small_world(spec, diseases=diseases))
    assert K[3] not in {case["case_id"] for case in cases_of(manifest, "dossier")}
    assert dropped_counts(manifest, "dossier")["no_known_drug"] == 3
    assert dropped_counts(manifest, "dossier")["not_drawn"] == 2


def test_05_family_too_broad_is_over_the_maximum_not_at_it():
    """BROAD has 4 family ids: over a maximum of 3, not over a maximum of 4 (then it has no known
    drug, the next reason)."""
    spec = small_spec()
    spec["tracks"]["dossier"]["selection"]["family_ids_max"] = 4
    manifest, _, _ = freeze(spec)
    dropped = dropped_counts(manifest, "dossier")
    assert "family_too_broad" not in dropped
    assert dropped["no_known_drug"] == 3


def test_dossier_case_rows(frozen):
    manifest, _, _ = frozen
    assert case_by_id(manifest, RA)["family_ids"] == ["primekg:101", "primekg:190", "primekg:504"]
    assert case_by_id(manifest, DEV_OUTSIDE)["family_ids"] == ["primekg:103", "primekg:506"]
    assert case_by_id(manifest, S2)["family_ids"] == ["primekg:403", "primekg:490"]
    (no_node_family,) = case_by_id(manifest, DEV_NO_NODE)["family_ids"]
    assert no_node_family.startswith("mondo:")
    assert no_node_family.endswith(DEV_NO_NODE.split(":")[1])
    for case in cases_of(manifest, "dossier"):
        assert case["study_ids"] == []
        assert case["first_available"] == "2026-08-03"  # the every_cure_disease_list input's date
        assert case["demonstration"] is (case["case_id"] == RA)
    drawn = cases_of(manifest, "dossier", "held_out") + cases_of(manifest, "dossier", "calibration")
    family_ids = [family_id for case in drawn for family_id in case["family_ids"]]
    assert len(family_ids) == len(set(family_ids))  # every drawn case is its own family


def test_development_disease_missing_from_the_world_stops_the_freeze():
    spec = small_spec()
    world = small_world(spec, diseases=[d for d in DISEASES if d.mondo_id != DEV_NO_NODE])
    with pytest.raises(ProtocolError):
        compute_freeze(spec, world, frozen_on=FROZEN_ON)


# --- counts, contamination, the answer key ----------------------------------------------------------


def test_counts_recompute_from_the_cases(frozen):
    manifest, _, _ = frozen
    counts = manifest["counts"]
    assert set(counts) == {"profile", "dossier"}
    for track in counts:
        assert set(counts[track]) == {"development", "calibration", "held_out"}
        for partition, row in counts[track].items():
            cases = cases_of(manifest, track, partition)
            assert set(row) == {"cases", "families", "studies"}
            assert row["cases"] == len(cases)
            assert row["studies"] == len({s for case in cases for s in case["study_ids"]})
    profile = counts["profile"]
    assert [profile[p]["families"] for p in ("held_out", "calibration", "development")] == [8, 4, 8]
    assert sum(row["cases"] for row in profile.values()) == PROFILE_KEPT
    dossier = counts["dossier"]
    assert [dossier[p]["cases"] for p in ("development", "calibration", "held_out")] == [3, 1, 2]
    assert all(row["families"] >= 1 for row in dossier.values())


def test_answer_key_holds_one_answer_per_profile_case(frozen):
    manifest, key, _ = frozen
    assert set(key) == {"protocol_id", "protocol_version", "answers"}
    assert (key["protocol_id"], key["protocol_version"]) == ("gate-b-protocol", 1)
    assert set(key["answers"]) == {case["case_id"] for case in cases_of(manifest, "profile")}
    for case_id, answer in key["answers"].items():
        packet = PACKET_BY_ID[case_id]
        assert answer == {
            "diagnosis_id": packet.disease_id,
            "diagnosis_label": packet.disease_label,
            "cohort": packet.cohort,
            # True when the pinned annotation of that disease cites one of the case's papers.
            "annotation_cites_case_study": case_id in CITING_CASE_IDS,
        }


def held_out_citing(manifest: dict, key: dict) -> int:
    return sum(
        key["answers"][case["case_id"]]["annotation_cites_case_study"]
        for case in cases_of(manifest, "profile", "held_out")
    )


def test_contamination_rows(frozen):
    manifest, _, _ = frozen
    rows = manifest["contamination"]
    assert len(rows) >= 1
    for row in rows:
        assert set(row) == {"what", "count", "note"}
        assert row["count"] is None or isinstance(row["count"], int)
        assert isinstance(row["what"], str) and row["what"]
        assert isinstance(row["note"], str) and row["note"]
    assert len({row["what"] for row in rows}) == len(rows)
    # Not countable: the two tracks' families are not compared, and the row says so in the
    # contract's own word.
    not_checked = [row for row in rows if "not_checked" in row["what"] + row["note"]]
    assert len(not_checked) >= 1
    assert all(row["count"] is None for row in not_checked)


def test_contamination_counts_held_out_cases_whose_paper_the_annotation_cites():
    """The one count rule the contract gives. Three worlds that differ only in what the annotation
    cites, so the partitions are the same and exactly one row's count must follow the citations:
    the base world (some held-out cases cited, some not), no citation at all (0), and every
    disease's annotation citing every paper of its cases (every held-out case)."""
    spec = small_spec()
    nothing = dict.fromkeys(small_world(spec).annotation_pmids_by_disease, frozenset())
    everything = {
        disease_id: frozenset(pmid for p in PACKETS if p.disease_id == disease_id for pmid in p.pmids)
        for disease_id in nothing
    }
    expected, counts = [], []
    for annotation_pmids in (None, nothing, everything):
        world = small_world(spec)
        if annotation_pmids is not None:
            world = dataclasses.replace(world, annotation_pmids_by_disease=annotation_pmids)
        manifest, key, _ = freeze(spec, world)
        cited = {c for c, answer in key["answers"].items() if answer["annotation_cites_case_study"]}
        if annotation_pmids is None:
            assert cited == set(CITING_CASE_IDS) & set(key["answers"])
        expected.append(held_out_citing(manifest, key))
        counts.append({row["what"]: row["count"] for row in manifest["contamination"]})
    held_out_cases = len(cases_of(manifest, "profile", "held_out"))  # the same in the three worlds
    assert 0 < expected[0] < held_out_cases  # the base world tells held-out cited from all held-out
    assert expected[1:] == [0, held_out_cases]
    following = [what for what in counts[0] if [row.get(what) for row in counts] == expected]
    assert len(following) == 1, counts


def test_11_manifest_carries_no_diagnosis_label_or_cohort(frozen):
    """Failure case 11: profile family ids are opaque and no row or key names an answer."""
    manifest, key, _ = frozen
    text = json.dumps(manifest).lower()
    answers = list(key["answers"].values())
    assert len(answers) == PROFILE_KEPT
    for answer in answers:
        for field in ("diagnosis_id", "diagnosis_label", "cohort"):
            assert answer[field].lower() not in text
    assert "omim:" not in text
    assert "qx" not in text  # every cohort and label of the small world carries it


# --- failure case 8: write_freeze --------------------------------------------------------------------


def test_08_write_freeze_writes_the_two_files_a_load_accepts(frozen, tmp_path):
    manifest, key, spec = frozen
    paths = write_files(tmp_path, manifest, key, spec)
    paths["manifest_path"].unlink()
    paths["answer_key_path"].unlink()
    assert write_freeze(manifest, key, paths["manifest_path"], paths["answer_key_path"]) is None
    expected = json.dumps(manifest, indent=2) + "\n"
    assert paths["manifest_path"].read_text(encoding="utf-8") == expected
    assert paths["answer_key_path"].read_bytes() == key_bytes(key)
    assert load_protocol(**paths).manifest == manifest


@pytest.mark.parametrize("existing", [("manifest_path",), ("answer_key_path",), ("manifest_path", "answer_key_path")])
def test_08_write_freeze_refuses_an_existing_file(frozen, tmp_path, existing):
    manifest, key, spec = frozen
    paths = write_files(tmp_path, manifest, key, spec)
    for name in ("manifest_path", "answer_key_path"):
        if name in existing:
            paths[name].write_text("an earlier freeze\n", encoding="utf-8")
        else:
            paths[name].unlink()
    found = raised_codes(
        lambda: write_freeze(manifest, key, paths["manifest_path"], paths["answer_key_path"])
    )
    assert found == {"already_frozen"}
    for name in ("manifest_path", "answer_key_path"):
        if name in existing:
            assert paths[name].read_text(encoding="utf-8") == "an earlier freeze\n"
        else:
            assert not paths[name].exists()  # refused before anything is written


# --- failure case 9: determinism ----------------------------------------------------------------------


def test_09_same_spec_and_world_give_the_same_bytes(frozen):
    manifest, key, _ = frozen
    again, key_again, _ = freeze()
    assert json.dumps(again, indent=2) == json.dumps(manifest, indent=2)
    assert key_bytes(key_again) == key_bytes(key)


def test_09_another_seed_gives_another_partition(frozen):
    """20 families split 8/4/8: 20! / (8! 4! 8!) = 62 million splits, so equal by chance is
    negligible. Family ids do not depend on the seed."""
    manifest, _, _ = frozen
    spec = small_spec()
    spec["seed"] = OTHER_SEED
    other, _, _ = freeze(spec)
    assert {c["family_ids"][0] for c in cases_of(other, "profile")} == {
        c["family_ids"][0] for c in cases_of(manifest, "profile")
    }
    held = {c["family_ids"][0] for c in cases_of(manifest, "profile", "held_out")}
    other_held = {c["family_ids"][0] for c in cases_of(other, "profile", "held_out")}
    assert held != other_held
    assert other["manifest_hash"] != manifest["manifest_hash"]


def test_09_order_of_packets_and_diseases_changes_nothing(frozen):
    manifest, key, spec = frozen
    packets = sorted(PACKETS, key=lambda p: seeded(3, p.case_id))
    diseases = sorted(DISEASES, key=lambda d: seeded(3, d.mondo_id))
    assert packets != PACKETS and diseases != DISEASES
    for world in (
        small_world(spec, packets=packets, diseases=diseases),
        small_world(spec, packets=PACKETS[::-1], diseases=DISEASES[::-1]),
    ):
        shuffled, shuffled_key, _ = freeze(spec, world)
        assert json.dumps(shuffled, indent=2) == json.dumps(manifest, indent=2)
        assert key_bytes(shuffled_key) == key_bytes(key)


def test_09_compute_freeze_is_pure():
    spec = small_spec()
    world = small_world(spec)
    before = (copy.deepcopy(spec), copy.deepcopy(world))
    compute_freeze(spec, world, frozen_on=FROZEN_ON)
    assert (spec, world) == before


def test_frozen_on_is_an_argument_and_changes_only_itself_and_the_hash(frozen):
    manifest, _, spec = frozen
    other, _ = compute_freeze(spec, small_world(spec), frozen_on="2026-12-08")
    assert other["frozen_on"] == "2026-12-08"
    differing = {k for k in manifest if manifest[k] != other[k]}
    assert differing == {"frozen_on", "manifest_hash"}


# --- the freeze checks its own output (failure cases 14 and 17) ----------------------------------------


def test_freeze_output_passes_its_own_check(frozen):
    manifest, key, spec = frozen
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec)
    assert codes(report.violations) == set()


def test_14_freeze_refuses_a_floor_its_own_cases_cannot_reach():
    """8 held-out profile families against families_min 9."""
    spec = small_spec()
    spec["thresholds"]["promotion"]["families_min"] = 9
    found = raised_codes(lambda: compute_freeze(spec, small_world(spec), frozen_on=FROZEN_ON))
    assert "floor_unreachable" in found


def test_14_freeze_refuses_too_few_transfer_audit_slots():
    """The contract's 30 x 5 = 150 against 200, at the small sizes: 2 x 5 = 10 against 11."""
    spec = small_spec()
    spec["thresholds"]["claims_min"] = 11
    found = raised_codes(lambda: compute_freeze(spec, small_world(spec), frozen_on=FROZEN_ON))
    assert "floor_unreachable" in found


def test_17_freeze_refuses_an_empty_partition():
    """Without K1 to K5 and the disease related to K3, only S2 can be drawn: one held-out case and
    no calibration case."""
    spec = small_spec()
    gone = {*K, RELATED_TO_NOT_DRAWN}
    world = small_world(spec, diseases=[d for d in DISEASES if d.mondo_id not in gone])
    found = raised_codes(lambda: compute_freeze(spec, world, frozen_on=FROZEN_ON))
    assert "empty_partition" in found


def test_04_freeze_refuses_a_development_disease_that_is_a_gate_a_evaluation_disease():
    """Failure case 4, at freeze: the two Gate A sets are disjoint in a valid world; a development
    disease listed as an evaluation disease is a case that is a Gate A evaluation disease."""
    assert not GATE_A_EVALUATION & GATE_A_DEVELOPMENT
    spec = small_spec()
    world = dataclasses.replace(
        small_world(spec), gate_a_evaluation_mondo_ids=GATE_A_EVALUATION | {DEV_OUTSIDE}
    )
    found = raised_codes(lambda: compute_freeze(spec, world, frozen_on=FROZEN_ON))
    assert "gate_a_case" in found


def test_04_freeze_refuses_a_world_with_no_gate_a_evaluation_disease():
    """Failure case 4, at freeze: a Gate A rule with nothing to compare never passes. Both lists of
    the manifest would be empty, so both rules refuse."""
    spec = small_spec()
    world = dataclasses.replace(small_world(spec), gate_a_evaluation_mondo_ids=frozenset())
    found = raised_codes(lambda: compute_freeze(spec, world, frozen_on=FROZEN_ON))
    assert {"gate_a_case", "gate_a_related"} <= found


def test_05_disease_related_only_to_a_not_drawn_disease(frozen):
    """Failure case 5: `related_to_selected` is a shared family id with an accepted disease, drawn
    or not. RELATED_TO_NOT_DRAWN shares parent 393 with K3 alone; K3 is walked before it and is
    accepted after the three places are filled, so K3 is `not_drawn` and this one is
    `related_to_selected`, with S1."""
    manifest, _, _ = frozen
    dropped = dropped_counts(manifest, "dossier")
    assert (dropped["related_to_selected"], dropped["not_drawn"]) == (2, 3)
    assert RELATED_TO_NOT_DRAWN not in {case["case_id"] for case in cases_of(manifest, "dossier")}
    in_universe = sum(d.in_universe for d in DISEASES)
    kept = DOSSIER_CASES_IN_UNIVERSE
    assert kept + sum(dropped.values()) == in_universe == UNIVERSE
    # Without K3 nothing accepted shares its parent: it is accepted itself, after the three places.
    spec = small_spec()
    world = small_world(spec, diseases=[d for d in DISEASES if d.mondo_id != K[2]])
    without_k3 = dropped_counts(freeze(spec, world)[0], "dossier")
    assert (without_k3["related_to_selected"], without_k3["not_drawn"]) == (1, 3)
    assert DOSSIER_CASES_IN_UNIVERSE + sum(without_k3.values()) == UNIVERSE - 1


@pytest.mark.parametrize("frozen_on", ["yesterday", "2026-13-40", ""])
def test_freeze_refuses_a_frozen_on_that_is_not_a_date(frozen_on):
    spec = small_spec()
    found = raised_codes(lambda: compute_freeze(spec, small_world(spec), frozen_on=frozen_on))
    assert "schema" in found
