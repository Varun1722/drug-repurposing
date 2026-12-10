"""013q: Gate B protocol v2 (model review panel), its checks and its freeze.

Written from the contract (slice 013, section 013q), `gate_b/protocol_spec.v2.json` and the shared
build interface only; the implementation, the prompts and the frozen outputs were not read. Every
expectation on the small world of gate_b_world.py is hand-computed. "Failure case N" is the 013q
contract's numbering. Each stored-side edit recomputes what follows from it (counts, judge budget,
hashes) so only the rule under test trips.
"""

import copy
import dataclasses
import io
import json
from pathlib import Path

import pytest
import stage1.gate_b_freeze as gate_b_freeze
import stage1.gate_b_protocol as gate_b_protocol
from gate_b_world import (
    A1,
    A2,
    ANNOTATION_PMIDS,
    CITING_CASE_IDS,
    D1,
    DISEASES,
    DOSSIER_APPENDED,
    DOSSIER_CALIBRATION,
    DOSSIER_DROPPED,
    DOSSIER_HELD_OUT,
    DOSSIER_HELD_OUT_V2,
    E1,
    E_UNANNOTATED,
    FROZEN_ON,
    GATE_A_DEVELOPMENT,
    PACKETS,
    PLAIN,
    PROFILE_DROPPED,
    RA,
    SMALL_JUDGE_LINES,
    SMALL_JUDGE_TOTAL,
    UNANNOTATED,
    K,
    add_cases,
    case_by_id,
    cases_of,
    codes,
    disease,
    freeze,
    freeze_v2,
    key_bytes,
    raised_codes,
    real_spec_v2,
    recount_dossier,
    recount_profile,
    refused_v2,
    rehash,
    seeded,
    small_spec,
    small_world,
    with_key,
    with_rules,
    write_files_v2,
)

from stage1.gate_b_freeze import annotation_universe, compute_freeze, main
from stage1.gate_b_protocol import (
    ANSWER_KEY,
    MANIFEST,
    SPEC,
    check_protocol,
    judge_calls,
    load_protocol,
    load_version,
    paths,
)

STAGE1 = Path(__file__).resolve().parents[1]
V1_MANIFEST_HASH = "d558f02a7b9513bcbf24da1d6ef2d497a3f1967e37704c5eb880261eee85ed90"


@pytest.fixture(scope="module")
def frozen_v2():
    """Read-only in this module: a test that edits takes its own `freeze_v2()`."""
    return freeze_v2()


def dropped_counts(manifest: dict, track: str) -> dict:
    return {row["reason"]: row["count"] for row in manifest["dropped"] if row["track"] == track}


def contamination_counts(manifest: dict) -> dict:
    return {row["what"]: row["count"] for row in manifest["contamination"]}


def profile_families(manifest: dict, partition: str) -> list[list[dict]]:
    """The kept cases of each profile family of one partition, in stored order."""
    by_family: dict[tuple, list[dict]] = {}
    for case in cases_of(manifest, "profile", partition):
        by_family.setdefault(tuple(case["family_ids"]), []).append(case)
    return list(by_family.values())


def development_profile_family(manifest: dict) -> list[dict]:
    """The cases of one development profile family with at least two kept cases."""
    return next(cases for cases in profile_families(manifest, "development") if len(cases) >= 2)


def dossier_row(case_id: str, partition: str, family_ids: list[str], first_available: str) -> dict:
    return {
        "case_id": case_id,
        "track": "dossier",
        "partition": partition,
        "family_ids": sorted(family_ids),
        "study_ids": [],
        "demonstration": False,
        "first_available": first_available,
    }


def replace_dossier_case(manifest: dict, old_id: str, row: dict) -> None:
    """Swaps one dossier row and keeps the dossier block sorted by case_id, in the stored order."""
    rest = [case for case in manifest["cases"] if case["case_id"] != old_id]
    tracks = list(dict.fromkeys(case["track"] for case in manifest["cases"]))
    manifest["cases"] = sorted(
        [*rest, row], key=lambda case: (tracks.index(case["track"]), case["case_id"])
    )


# --- the small v2 freeze ----------------------------------------------------------------------


def test_v2_manifest_loads_with_its_predecessor(frozen_v2, tmp_path):
    """Failure case 3: the appended diseases load; the v2 pair check is clean on the freeze."""
    manifest, key, spec, predecessor = frozen_v2
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=predecessor)
    assert report.violations == []
    protocol = load_protocol(**write_files_v2(tmp_path, manifest, key, spec, predecessor))
    assert protocol.version == 2
    assert protocol.manifest == manifest
    assert "reviewer_time" not in manifest
    assert "judge_budget" in manifest


def test_v2_freeze_appends_the_next_accepted_diseases_in_seeded_order(frozen_v2):
    manifest, _, _, predecessor = frozen_v2
    partition_of = {case["case_id"]: case["partition"] for case in cases_of(manifest, "dossier")}
    assert partition_of == {
        **dict.fromkeys(GATE_A_DEVELOPMENT, "development"),
        **dict.fromkeys(DOSSIER_HELD_OUT_V2, "held_out"),
        **dict.fromkeys(DOSSIER_CALIBRATION, "calibration"),
    }
    # K2 and K1 come after every predecessor held-out and calibration disease in the walk.
    seed = manifest["rules"]["seed"]
    last_v1 = max(seeded(seed, mondo_id) for mondo_id in DOSSIER_HELD_OUT | DOSSIER_CALIBRATION)
    assert all(seeded(seed, mondo_id) > last_v1 for mondo_id in DOSSIER_APPENDED)
    # not_drawn drops by the two appended; every other dossier reason is v1's.
    assert dropped_counts(manifest, "dossier") == {**DOSSIER_DROPPED, "not_drawn": 1}
    assert dropped_counts(predecessor, "dossier")["not_drawn"] == 3
    assert dropped_counts(manifest, "profile") == dropped_counts(predecessor, "profile")


def test_v2_freeze_keeps_every_v1_case_as_it_was(frozen_v2):
    manifest, _, _, predecessor = frozen_v2
    v2 = {case["case_id"]: case for case in manifest["cases"]}
    for case in predecessor["cases"]:
        assert v2[case["case_id"]] == case
    assert set(v2) - {case["case_id"] for case in predecessor["cases"]} == set(DOSSIER_APPENDED)


def test_v2_freeze_without_a_predecessor_is_refused():
    _, _, spec, _ = freeze_v2()
    world = small_world(spec)
    found = raised_codes(lambda: compute_freeze(copy.deepcopy(spec), world, frozen_on=FROZEN_ON))
    assert "cases_changed" in found


def test_v2_freeze_refuses_a_world_that_would_move_a_v1_case():
    """K4 (a v1 held-out disease) loses its known drug, so the walk would draw K5 as held-out and
    K2 as calibration: v1 cases move."""
    _, _, spec, predecessor = freeze_v2()
    diseases = [
        dataclasses.replace(d, known_drug=False) if d.mondo_id == K[3] else d for d in DISEASES
    ]
    world = small_world(spec, diseases=diseases)
    found = raised_codes(
        lambda: compute_freeze(
            copy.deepcopy(spec), world, frozen_on=FROZEN_ON, predecessor=predecessor
        )
    )
    assert "cases_changed" in found


# --- failure case 3: cases_changed -----------------------------------------------------------


def test_03_checked_without_a_predecessor(frozen_v2):
    manifest, key, spec, _ = frozen_v2
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=None)
    assert codes(report.violations) == {"cases_changed"}


def test_03_v1_case_missing(tmp_path):
    manifest, key, spec, predecessor = freeze_v2()
    gone = development_profile_family(manifest)[0]
    manifest["cases"].remove(gone)
    recount_profile(manifest)
    del key["answers"][gone["case_id"]]
    assert refused_v2(tmp_path, with_key(manifest, key), key, spec, predecessor) == {
        "cases_changed"
    }


def test_03_v1_family_moved_to_another_partition(tmp_path):
    """The whole family moves, so no family or study crosses partitions: only the move is seen."""
    manifest, key, spec, predecessor = freeze_v2()
    for case in development_profile_family(manifest):
        case["partition"] = "calibration"
    recount_profile(manifest)
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_03_v1_family_ids_changed(tmp_path):
    manifest, key, spec, predecessor = freeze_v2()
    for case in development_profile_family(manifest):
        case["family_ids"] = ["pps:" + "0" * 16]
    recount_profile(manifest)
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_03_an_eleventh_appended_disease(tmp_path):
    """K3, the next accepted after K1, added as a third appended case. The rules' held_out_cases
    goes to 3 so held-out (5) is still held_out_cases + held_out_appended: only the number of new
    cases (3, not 2) is wrong."""
    manifest, key, _, predecessor = freeze_v2()
    first_available = case_by_id(manifest, K[3])["first_available"]
    row = dossier_row(K[2], "held_out", ["primekg:303", "primekg:393"], first_available)
    add_cases(manifest, [row])
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    spec = with_rules(
        manifest, lambda rules: rules["tracks"]["dossier"]["selection"].update(held_out_cases=3)
    )
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def test_03_an_appended_disease_out_of_seeded_order(tmp_path):
    """K1 swapped for a disease the seed walks before S2, the first predecessor held-out case."""
    manifest, key, spec, predecessor = freeze_v2()
    seed = spec["seed"]
    first_v1 = min(seeded(seed, mondo_id) for mondo_id in DOSSIER_HELD_OUT | DOSSIER_CALIBRATION)
    early = next(
        f"MONDO:0009{i:03d}" for i in range(1_000) if seeded(seed, f"MONDO:0009{i:03d}") < first_v1
    )
    first_available = case_by_id(manifest, K[0])["first_available"]
    replace_dossier_case(
        manifest, K[0], dossier_row(early, "held_out", ["primekg:999"], first_available)
    )
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_03_appended_between_v1_held_out_and_calibration(tmp_path):
    """K1 swapped for a disease the seed walks after every predecessor held-out case (S2, K4) but
    before the calibration case K5: the draw would have made it calibration, not appended."""
    manifest, key, spec, predecessor = freeze_v2()
    seed = spec["seed"]
    after = max(seeded(seed, mondo_id) for mondo_id in DOSSIER_HELD_OUT)
    (calibration,) = DOSSIER_CALIBRATION
    before = seeded(seed, calibration)
    assert after < before
    between = next(
        f"MONDO:0009{i:03d}"
        for i in range(1_000)
        if after < seeded(seed, f"MONDO:0009{i:03d}") < before
    )
    first_available = case_by_id(manifest, K[0])["first_available"]
    replace_dossier_case(
        manifest, K[0], dossier_row(between, "held_out", ["primekg:999"], first_available)
    )
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"cases_changed"}


def test_03_one_appended_disease_too_few(tmp_path):
    """K1 removed; the rules' held_out_cases goes to 1 so held-out (3) is still held_out_cases +
    held_out_appended: only the number of new cases (1, not 2) is wrong."""
    manifest, key, _, predecessor = freeze_v2()
    manifest["cases"].remove(case_by_id(manifest, K[0]))
    recount_dossier(manifest)
    manifest["judge_budget"] = judge_calls(manifest)
    spec = with_rules(
        manifest, lambda rules: rules["tracks"]["dossier"]["selection"].update(held_out_cases=1)
    )
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def with_predecessor(manifest: dict, predecessor: dict, edit) -> dict:
    """Edits the predecessor and rehashes it, and points the v2 rules' `supersedes` at the new
    hash (the edited spec is returned): the v2 manifest itself is untouched, so only the comparison
    of the two case lists can trip."""
    edit(predecessor)
    rehash(predecessor)
    return with_rules(
        manifest,
        lambda rules: rules["supersedes"].update(manifest_hash=predecessor["manifest_hash"]),
    )


def test_03_v1_case_with_another_track(tmp_path):
    manifest, key, _, predecessor = freeze_v2()
    moved = development_profile_family(manifest)[0]["case_id"]
    spec = with_predecessor(
        manifest, predecessor, lambda pred: case_by_id(pred, moved).update(track="dossier")
    )
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def test_03_new_case_not_a_held_out_dossier_disease(tmp_path):
    """The predecessor loses a two-case development profile family and gains the two appended
    rows, so v2 has exactly two new cases (the right number) and both are development profile
    cases: only "a new case is not a held-out dossier case" trips."""
    manifest, key, _, predecessor = freeze_v2()
    family = next(c for c in profile_families(manifest, "development") if len(c) == 2)
    gone = {case["case_id"] for case in family}
    appended = [copy.deepcopy(case_by_id(manifest, mondo_id)) for mondo_id in DOSSIER_APPENDED]

    def edit(pred):
        pred["cases"] = [case for case in pred["cases"] if case["case_id"] not in gone]
        add_cases(pred, appended)

    spec = with_predecessor(manifest, predecessor, edit)
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=predecessor)
    assert codes(report.violations) == {"cases_changed"}
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


def test_03_predecessor_is_not_the_superseded_manifest(tmp_path):
    """R1: a stored hash other than `supersedes.manifest_hash`, and a predecessor whose case rows
    were edited (in a field the case comparison does not read) without rehashing."""
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(manifest, lambda rules: rules["supersedes"].update(manifest_hash="0" * 64))
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}
    manifest, key, spec, predecessor = freeze_v2()
    predecessor["cases"][0]["first_available"] = "2026-01-01"
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


@pytest.mark.parametrize(
    "predecessor", [{}, [], "manifest", {"cases": "none"}, {"manifest_hash": "0" * 64}]
)
def test_03_predecessor_of_the_wrong_shape_is_refused(frozen_v2, tmp_path, predecessor):
    manifest, key, spec, _ = frozen_v2
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=predecessor)
    assert codes(report.violations) == {"cases_changed"}
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"cases_changed"}


# --- draw sizes and floors ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("field", "value"), [("held_out_cases", 3), ("held_out_appended", 3), ("calibration_cases", 2)]
)
def test_dossier_draw_sizes_are_the_v2_rules(tmp_path, field, value):
    """The valid manifest's 4 held-out cases are held_out_cases (2) + held_out_appended (2), not
    v1's held_out_cases alone; a rule that no longer adds up is `counts`. Raising held_out_appended
    also makes the 2 new cases the wrong number, so `cases_changed` may come with it."""
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(
        manifest, lambda rules: rules["tracks"]["dossier"]["selection"].update({field: value})
    )
    found = refused_v2(tmp_path, manifest, key, spec, predecessor)
    if field == "held_out_appended":
        assert "counts" in found and found <= {"counts", "cases_changed"}
    else:
        assert found == {"counts"}


def set_d1_cap(rules: dict, cap: int) -> None:
    (d1,) = [m for m in rules["tracks"]["dossier"]["metrics"] if m["id"] == "D1"]
    d1["claims_per_case_max"] = cap


def test_d1_floor_is_held_out_cases_times_claims_per_case_max(frozen_v2, tmp_path):
    """4 held-out cases x 1 claim = 4 < claims_min 5: unreachable, although 4 x 10 reviewer slots
    (v1's D1 floor) would reach it and P3's 2 x 5 = 10 does; 4 x 2 = 8 reaches it."""
    manifest, key, _, predecessor = freeze_v2()

    def short(rules):
        set_d1_cap(rules, 1)
        rules["thresholds"]["claims_min"] = 5

    spec = with_rules(manifest, short)
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"floor_unreachable"}
    manifest, key, _, predecessor = copy.deepcopy(frozen_v2)

    def enough(rules):
        set_d1_cap(rules, 2)
        rules["thresholds"]["claims_min"] = 5

    spec = with_rules(manifest, enough)
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec, predecessor=predecessor)
    assert report.violations == []


# --- failure case 10: promote is never permitted; roles ------------------------------------------


def test_10_v2_never_permits_promote(frozen_v2):
    manifest, _, _, _ = frozen_v2
    assert manifest["promote_permitted"] is False
    assert all(role["state"] == "model" for role in manifest["rules"]["annotators"]["roles"])


def test_10_flipping_promote_permitted(tmp_path):
    manifest, key, spec, predecessor = freeze_v2()
    manifest["promote_permitted"] = True
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"promote_permitted"}


def no_env(roles):
    del roles[0]["env"]


def env_not_a_string(roles):
    roles[0]["env"] = 1


def no_model_at_freeze(roles):
    del roles[0]["model_at_freeze"]


def no_family(roles):
    del roles[1]["model_at_freeze"]["family"]


def empty_api_id(roles):
    roles[2]["model_at_freeze"]["api_id"] = ""


def no_provider(roles):
    del roles[0]["model_at_freeze"]["provider"]


@pytest.mark.parametrize(
    "edit", [no_env, env_not_a_string, no_model_at_freeze, no_family, empty_api_id, no_provider]
)
def test_10_model_role_without_env_or_a_complete_model_at_freeze(tmp_path, edit):
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(manifest, lambda rules: edit(rules["annotators"]["roles"]))
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"schema"}


# --- judge_calls and judge_budget ------------------------------------------------------------------


def test_judge_calls_on_the_small_world(frozen_v2):
    manifest, _, _, _ = frozen_v2
    expected = {
        "lines": [
            {
                "name": name,
                "cases_from": cases_from,
                "cases": cases,
                "arms": arms,
                "items_per_case": items,
                "models": models,
                "calls": calls,
            }
            for name, cases_from, cases, arms, items, models, calls in SMALL_JUDGE_LINES
        ],
        "total_calls": SMALL_JUDGE_TOTAL,
    }
    assert sum(line[-1] for line in SMALL_JUDGE_LINES) == SMALL_JUDGE_TOTAL
    assert judge_calls(manifest) == expected
    assert manifest["judge_budget"] == expected


def test_judge_calls_at_the_real_sizes_is_6670(frozen_v2):
    """40 held-out and 5 calibration dossier cases, 50 transfer-audit cases, 5 components of 200
    exam rows + 40 controls, 20 spent-pilot rows and 20 pilot rows + 8 controls:
    2,400 + 200 + 280 + 1,600 + 1,000 + 800 + 80 + 200 + 100 + 10."""
    manifest = copy.deepcopy(frozen_v2[0])
    manifest["rules"] = real_spec_v2()
    rows = [
        dossier_row(f"MONDO:09{i:05d}", "held_out", [f"primekg:9{i}"], "2026-08-03")
        for i in range(40)
    ]
    rows += [
        dossier_row(f"MONDO:08{i:05d}", "calibration", [f"primekg:8{i}"], "2026-08-03")
        for i in range(5)
    ]
    profile = [
        {
            "case_id": f"PMID_9{i}_individual_x",
            "track": "profile",
            "partition": "held_out",
            "family_ids": [f"pps:{i:016x}"],
            "study_ids": [f"PMID:9{i}"],
            "demonstration": False,
            "first_available": "2026-06-09",
        }
        for i in range(50)
    ]
    manifest["cases"] = profile + rows
    manifest["transfer_audit_case_ids"] = [case["case_id"] for case in profile]
    budget = judge_calls(manifest)
    assert {line["name"]: line["calls"] for line in budget["lines"]} == {
        "qualification": 2_400,
        "prompt_pilot_medfact_1": 200,
        "prompt_pilot_medfact": 280,
        "d1_claims": 1_600,
        "p3_transfer": 1_000,
        "d2_reference": 800,
        "d2_review": 80,
        "calibration_pilot_claims": 200,
        "calibration_pilot_reference": 100,
        "calibration_pilot_review": 10,
    }
    cases = {line["name"]: line["cases"] for line in budget["lines"]}
    assert cases["qualification"] == 1_200
    assert cases["prompt_pilot_medfact_1"] == 100
    assert cases["prompt_pilot_medfact"] == 140
    assert budget["total_calls"] == 6_670


def total_edited(budget):
    budget["total_calls"] += 1


def line_edited(budget):
    budget["lines"][2]["calls"] -= 1
    budget["total_calls"] -= 1


def line_cases_edited(budget):
    budget["lines"][2]["cases"] += 1


@pytest.mark.parametrize("edit", [total_edited, line_edited, line_cases_edited])
def test_edited_judge_budget(tmp_path, edit):
    manifest, key, spec, predecessor = freeze_v2()
    edit(manifest["judge_budget"])
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"judge_budget"}


def test_unknown_cases_from(tmp_path):
    """No count can be recomputed for an unknown source; the rule is `schema` (a budget mismatch
    reported beside it is tolerated)."""
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(
        manifest,
        lambda rules: rules["judge_budget"]["lines"][2].update(cases_from="dossier.development"),
    )
    found = refused_v2(tmp_path, manifest, key, spec, predecessor)
    assert "schema" in found
    assert found <= {"schema", "judge_budget"}


# --- answer key v2: family_diagnosis_ids ---------------------------------------------------------


def test_answers_carry_every_diagnosis_of_the_family(frozen_v2):
    """Kept and dropped packets alike: family D keeps d1 and d2 and drops d3 and d4; family E drops
    e3, whose diagnosis has no annotation."""
    _, key, _, _ = frozen_v2
    answers = key["answers"]
    assert answers[A1.case_id]["family_diagnosis_ids"] == ["OMIM:100001", "OMIM:100002"]
    assert answers[D1.case_id]["family_diagnosis_ids"] == [
        "OMIM:400001",
        "OMIM:400002",
        "OMIM:400003",
        "OMIM:400009",
    ]
    assert answers[E1.case_id]["family_diagnosis_ids"] == ["OMIM:500001", "OMIM:500002"]
    assert answers[PLAIN[0].case_id]["family_diagnosis_ids"] == [PLAIN[0].disease_id]
    for answer in answers.values():
        assert answer["diagnosis_id"] in answer["family_diagnosis_ids"]


def family_ids_missing(answer):
    del answer["family_diagnosis_ids"]


def family_ids_unsorted(answer):
    answer["family_diagnosis_ids"] = ["OMIM:100002", "OMIM:100001"]


def family_ids_empty(answer):
    answer["family_diagnosis_ids"] = []


def family_ids_without_own_diagnosis(answer):
    answer["family_diagnosis_ids"] = ["OMIM:100002"]  # a2's, same family and partition


def family_ids_duplicated(answer):
    answer["family_diagnosis_ids"] = ["OMIM:100001", "OMIM:100001", "OMIM:100002"]


@pytest.mark.parametrize(
    "edit",
    [
        family_ids_missing,
        family_ids_unsorted,
        family_ids_empty,
        family_ids_without_own_diagnosis,
        family_ids_duplicated,
    ],
)
def test_family_diagnosis_ids_shape(tmp_path, edit):
    manifest, key, spec, predecessor = freeze_v2()
    edit(key["answers"][A1.case_id])
    assert refused_v2(tmp_path, with_key(manifest, key), key, spec, predecessor) == {"schema"}


def test_family_diagnosis_id_under_two_partitions(tmp_path):
    """Every case of one held-out family names a development case's diagnosis: the family's lists
    still agree (R2), and one id sits under cases of two partitions, whatever the stored family
    ids say."""
    manifest, key, spec, predecessor = freeze_v2()
    family = profile_families(manifest, "held_out")[0]
    developed = cases_of(manifest, "profile", "development")[0]["case_id"]
    other = key["answers"][developed]["diagnosis_id"]
    for case in family:
        answer = key["answers"][case["case_id"]]
        assert other not in answer["family_diagnosis_ids"]
        answer["family_diagnosis_ids"] = sorted({*answer["family_diagnosis_ids"], other})
    assert refused_v2(tmp_path, with_key(manifest, key), key, spec, predecessor) == {
        "family_overlap"
    }


# --- contamination ---------------------------------------------------------------------------------


def test_contamination_rows_are_the_spec_rows(frozen_v2):
    """R14: a spec row naming a v1 row replaces its note in place and keeps its count; the other
    spec rows are appended, counted when their note says "Counted at the freeze", else null. v1's
    other rows keep their v1 text."""
    manifest, _, spec, predecessor = frozen_v2
    rows = manifest["contamination"]
    v1_rows = {row["what"]: row for row in predecessor["contamination"]}
    assert [row["what"] for row in rows[: len(v1_rows)]] == list(v1_rows)
    for wanted in spec["contamination_rows"]:
        (row,) = [row for row in rows if row["what"] == wanted["what"]]
        assert row["note"] == wanted["note"]
        if wanted["what"] in v1_rows:
            assert row["count"] == v1_rows[wanted["what"]]["count"]
        elif wanted["note"].startswith("Counted at the freeze"):
            assert isinstance(row["count"], int)
        else:
            assert row["count"] is None
    named = {row["what"] for row in spec["contamination_rows"]}
    for row in predecessor["contamination"]:
        if row["what"] not in named:
            assert row in rows
    assert len(rows) == len(v1_rows) + len(named - set(v1_rows))


def spec_row_missing(rows, what):
    rows[:] = [row for row in rows if row["what"] != what]


def spec_row_duplicated(rows, what):
    rows.append(copy.deepcopy(next(row for row in rows if row["what"] == what)))


def spec_row_noted_otherwise(rows, what):
    next(row for row in rows if row["what"] == what)["note"] = "Another note."


@pytest.mark.parametrize("edit", [spec_row_missing, spec_row_duplicated, spec_row_noted_otherwise])
@pytest.mark.parametrize(
    "what", ["held_out_profile_cases_cited_by_annotation", "judge_benchmark_label_noise"]
)
def test_contamination_spec_row_missing_duplicated_or_renoted(tmp_path, edit, what):
    manifest, key, spec, predecessor = freeze_v2()
    edit(manifest["contamination"], what)
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"schema"}


def test_held_out_profile_cases_cited_by_annotation(frozen_v2):
    manifest, _, _, _ = frozen_v2
    held = {case["case_id"] for case in cases_of(manifest, "profile", "held_out")}
    expected = len(held & CITING_CASE_IDS)
    assert 0 < expected < len(held)
    assert contamination_counts(manifest)["held_out_profile_cases_cited_by_annotation"] == expected


def letters(number: str) -> str:
    return number.translate(str.maketrans("0123456789", "abcdefghij"))


def sibling_count(frozen_v2, relabel: dict) -> int:
    """Every label made sibling-free ("Qx<letters> disorder"), then `relabel`'s labels on the
    distinct profile diagnoses it names by (partition, position); the freeze is rerun on the
    relabelled world (same partitions) and its sibling count returned."""
    manifest, key, spec, _ = frozen_v2
    partition_of = {case["case_id"]: case["partition"] for case in cases_of(manifest, "profile")}
    by_partition: dict[str, list[str]] = {}
    for case_id, answer in sorted(key["answers"].items()):
        ids = by_partition.setdefault(partition_of[case_id], [])
        if answer["diagnosis_id"] not in ids:
            ids.append(answer["diagnosis_id"])
    labels = {p.disease_id: f"Qx{letters(p.disease_id.split(':')[1])} disorder" for p in PACKETS}
    for (partition, position), label in relabel.items():
        labels[by_partition[partition][position]] = label
    packets = [dataclasses.replace(p, disease_label=labels[p.disease_id]) for p in PACKETS]
    relabelled, _, _, _ = freeze_v2(small_world(spec, packets=packets))
    assert [case["partition"] for case in relabelled["cases"]] == [
        case["partition"] for case in manifest["cases"]
    ]
    return contamination_counts(relabelled)["numbered_sibling_diseases_across_partitions"]


def test_numbered_sibling_diseases_across_partitions(frozen_v2):
    """Three pairs: held-out with development ("type 1" / "type 2"), held-out with calibration
    ("1A" / "B"), and two held-out diagnoses ("3" / "4"), which are in one partition and do not
    count. Two distinct held-out diagnoses count; with no pair, none."""
    assert sibling_count(frozen_v2, {}) == 0
    pairs = {
        ("held_out", 0): "Qxsib syndrome type 1",
        ("development", 0): "Qxsib syndrome type 2",
        ("held_out", 1): "Qxtwo disease 1A",
        ("calibration", 0): "Qxtwo disease B",
        ("held_out", 2): "Qxthree disease 3",
        ("held_out", 3): "Qxthree disease 4",
    }
    assert sibling_count(frozen_v2, pairs) == 2


def test_numbered_siblings_read_roman_numerals(frozen_v2):
    """R4: ", type IX" against ", type XI", "type 2" against a plain "3", and "IIB" against "1A"
    share a stem (three count); "disorder" is not a token, so "Qxbar syndrome disorder" is not a
    sibling of "Qxbar syndrome"."""
    pairs = {
        ("held_out", 0): "Qxnine syndrome, type IX",
        ("development", 0): "Qxnine syndrome, type XI",
        ("held_out", 1): "Qxtwo disease type 2",
        ("calibration", 0): "Qxtwo disease 3",
        ("held_out", 2): "Qxroman disease IIB",
        ("development", 1): "Qxroman disease 1A",
        ("held_out", 3): "Qxbar syndrome disorder",
        ("development", 2): "Qxbar syndrome",
    }
    assert sibling_count(frozen_v2, pairs) == 3
    not_a_token = {("held_out", 3): pairs[("held_out", 3)], ("development", 2): "Qxbar syndrome"}
    assert sibling_count(frozen_v2, not_a_token) == 0


@pytest.mark.parametrize(
    "what",
    ["held_out_profile_cases_cited_by_annotation", "numbered_sibling_diseases_across_partitions"],
)
def test_edited_contamination_count_is_refused(tmp_path, what):
    """R3: both counts are recounted from the answer key and the partitions on read."""
    manifest, key, spec, predecessor = freeze_v2()
    (row,) = [row for row in manifest["contamination"] if row["what"] == what]
    assert isinstance(row["count"], int)
    row["count"] += 1
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {"counts"}


def test_small_world_sibling_count_is_every_held_out_diagnosis(frozen_v2):
    """Every small-world label is "Qxlabel syndrome <number>", one stem: each distinct held-out
    diagnosis has a development sibling."""
    manifest, key, _, _ = frozen_v2
    held = {case["case_id"] for case in cases_of(manifest, "profile", "held_out")}
    expected = len({key["answers"][case_id]["diagnosis_id"] for case_id in held})
    assert contamination_counts(manifest)["numbered_sibling_diseases_across_partitions"] == expected


def test_dossier_neighbours_within_three_steps(frozen_v2):
    """Two out-of-universe bridge diseases (in no count): K4 (held-out, node 304) reaches K5
    (calibration, node 305) by 304-394-395-305, three steps; K2 (appended held-out, node 302)
    reaches RA (development, node 101) by 302-392-702-190-101, four steps. Without them no held-out
    dossier disease is within three steps. One counts."""
    manifest, _, spec, _ = frozen_v2
    assert contamination_counts(manifest)["dossier_neighbours_within_three_steps"] == 0
    bridges = [
        disease("MONDO:0000701", "394", ("304", "395"), in_universe=False),
        disease("MONDO:0000702", "702", ("392", "190"), in_universe=False),
    ]
    bridged, _, _, _ = freeze_v2(small_world(spec, diseases=[*DISEASES, *bridges]))
    assert [case["case_id"] for case in bridged["cases"]] == [
        case["case_id"] for case in manifest["cases"]
    ]
    assert case_by_id(bridged, RA)["partition"] == "development"
    assert case_by_id(bridged, K[1])["partition"] == "held_out"
    assert contamination_counts(bridged)["dossier_neighbours_within_three_steps"] == 1


# --- the v2 annotation universe ---------------------------------------------------------------------

HPOA_COLUMNS = [
    "database_id",
    "disease_name",
    "qualifier",
    "hpo_id",
    "reference",
    "evidence",
    "onset",
    "frequency",
    "sex",
    "modifier",
    "aspect",
    "biocuration",
]


def hpoa_row(database_id, reference, *, qualifier="", frequency="", aspect="P") -> str:
    values = {
        "database_id": database_id,
        "disease_name": "Qx",
        "qualifier": qualifier,
        "hpo_id": "HP:0000001",
        "reference": reference,
        "evidence": "PCS",
        "onset": "",
        "frequency": frequency,
        "sex": "",
        "modifier": "",
        "aspect": aspect,
        "biocuration": "HPO:qx[2026-09-01]",
    }
    return "\t".join(values[column] for column in HPOA_COLUMNS) + "\n"


# a1's paper, and the first paper of three plain families, are cited only by rows v2 does not count;
# e3's diagnosis (OMIM:500002) and ORPHA:500002 have only such rows.
UNCOUNTED_CITES = {
    A1.disease_id: ("qualifier", "NOT"),
    PLAIN[0].disease_id: ("frequency", "0/4"),
    PLAIN[2].disease_id: ("aspect", "C"),
    PLAIN[4].disease_id: ("aspect", "I"),
}


def hpoa_text() -> str:
    lines = ["#description: small\n", "#date: 2026-09-01\n", "\t".join(HPOA_COLUMNS) + "\n"]
    for disease_id, pmids in sorted(ANNOTATION_PMIDS.items()):
        if disease_id in UNCOUNTED_CITES:
            field, value = UNCOUNTED_CITES[disease_id]
            lines.append(hpoa_row(disease_id, disease_id))  # counted, cites no paper
            lines.append(hpoa_row(disease_id, ";".join(sorted(pmids)), **{field: value}))
        else:
            lines.append(hpoa_row(disease_id, ";".join(sorted(pmids)) or disease_id))
    e3 = E_UNANNOTATED.disease_id
    e3_paper = E_UNANNOTATED.pmids[0]
    lines.append(hpoa_row(e3, e3_paper, qualifier="NOT"))
    lines.append(hpoa_row(e3, e3_paper, frequency="0/3"))
    lines.append(hpoa_row(e3, e3_paper, aspect="I"))
    lines.append(hpoa_row("ORPHA:500002", "PMID:5009"))
    return "".join(lines)


def test_v2_annotation_universe_counts_only_p_omim_rows_not_negated_not_zero_frequency():
    spec = real_spec_v2()
    annotated, pmids = annotation_universe(io.StringIO(hpoa_text()), spec)
    assert annotated == frozenset(ANNOTATION_PMIDS)
    assert UNANNOTATED.isdisjoint(annotated) and "ORPHA:500002" not in annotated
    assert pmids.get(A1.disease_id, frozenset()) == frozenset()
    for plain in (PLAIN[0], PLAIN[2], PLAIN[4]):
        assert pmids.get(plain.disease_id, frozenset()) == frozenset()
    assert pmids[PLAIN[6].disease_id] == frozenset(PLAIN[6].pmids)
    assert E_UNANNOTATED.pmids[0] not in pmids.get(E_UNANNOTATED.disease_id, frozenset())


def test_v1_annotation_universe_is_unchanged():
    """v1 keeps aspect P rows that are not NOT, whatever the id or frequency, and reads papers from
    every row."""
    v1_spec = json.loads(Path(SPEC).read_text(encoding="utf-8"))
    annotated, pmids = annotation_universe(io.StringIO(hpoa_text()), v1_spec)
    assert {E_UNANNOTATED.disease_id, "ORPHA:500002"} <= annotated
    assert "PMID:1001" in pmids[A1.disease_id]
    assert pmids[PLAIN[2].disease_id] == frozenset(PLAIN[2].pmids)


def test_v2_uncounted_rows_make_no_diagnosis_eligible_and_cite_no_study(frozen_v2):
    _, base_key, spec, _ = frozen_v2
    annotated, pmids = annotation_universe(io.StringIO(hpoa_text()), spec)
    world = dataclasses.replace(
        small_world(spec), annotated_disease_ids=annotated, annotation_pmids_by_disease=pmids
    )
    manifest, key, _, _ = freeze_v2(world)
    assert dropped_counts(manifest, "profile") == PROFILE_DROPPED
    assert E_UNANNOTATED.case_id not in key["answers"]
    uncited = {A1.case_id} | {p.case_id for p in (PLAIN[0], PLAIN[2], PLAIN[4])}
    cited = {case_id for case_id, a in key["answers"].items() if a["annotation_cites_case_study"]}
    assert cited == (CITING_CASE_IDS - uncited) & set(key["answers"])
    assert set(key["answers"]) == set(base_key["answers"])


# --- failure case 15: v1 still loads --------------------------------------------------------------


def test_15_paths():
    assert paths(1) == (MANIFEST, ANSWER_KEY, SPEC)
    gate_b = STAGE1 / "gate_b"
    assert [Path(p).resolve() for p in paths(2)] == [
        gate_b / "protocol_manifest.v2.json",
        gate_b / "answer_key.v2.json",
        gate_b / "protocol_spec.v2.json",
    ]


def test_15_v1_loads_through_load_version_with_its_frozen_numbers():
    protocol = load_version(1)
    manifest = protocol.manifest
    assert protocol.version == 1
    assert manifest["manifest_hash"] == V1_MANIFEST_HASH
    assert manifest["protocol_version"] == 1
    sizes = {
        p: len(cases_of(manifest, "dossier", p)) for p in ("development", "calibration", "held_out")
    }
    assert sizes == {"development": 20, "calibration": 5, "held_out": 30}
    assert len(manifest["transfer_audit_case_ids"]) == 50
    assert manifest["reviewer_time"]["total_minutes"] == 8_250
    assert manifest["promote_permitted"] is False
    assert case_by_id(manifest, RA)["demonstration"] is True
    assert load_protocol().manifest == manifest


def test_15_load_protocol_on_v1_paths_is_v1():
    protocol = load_protocol(manifest_path=MANIFEST, answer_key_path=ANSWER_KEY, spec_path=SPEC)
    assert protocol.version == 1
    assert protocol.manifest["manifest_hash"] == V1_MANIFEST_HASH


# --- CLI ------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "argv",
    [["fetch"], ["freeze", "--frozen-on", "2026-12-09"], ["verify"], ["verify", "--rebuild"]],
)
def test_cli_version_is_required(argv, capsys):
    with pytest.raises(SystemExit) as stopped:
        main(argv)
    assert stopped.value.code == 2
    assert "--version" in capsys.readouterr().err


# --- review round 1: R2, and rules no other test would miss -----------------------------------------


def test_family_diagnosis_ids_must_agree_within_a_family(tmp_path):
    """R2: a1 and a2 share family A; a1's list cut to its own diagnosis no longer holds a2's and
    differs from a2's list."""
    manifest, key, spec, predecessor = freeze_v2()
    answers = key["answers"]
    assert answers[A2.case_id]["family_diagnosis_ids"] == ["OMIM:100001", "OMIM:100002"]
    answers[A1.case_id]["family_diagnosis_ids"] = [A1.disease_id]
    assert refused_v2(tmp_path, with_key(manifest, key), key, spec, predecessor) == {"schema"}


def reviewer_time_in_manifest(manifest, predecessor):
    manifest["reviewer_time"] = copy.deepcopy(predecessor["reviewer_time"])
    rehash(manifest)
    return copy.deepcopy(manifest["rules"])


def reviewer_time_in_rules(manifest, predecessor):
    return with_rules(
        manifest, lambda rules: rules.update(reviewer_time=predecessor["rules"]["reviewer_time"])
    )


@pytest.mark.parametrize("edit", [reviewer_time_in_manifest, reviewer_time_in_rules])
def test_v2_manifest_with_reviewer_time_is_schema(tmp_path, edit):
    manifest, key, _, predecessor = freeze_v2()
    spec = edit(manifest, predecessor)
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"schema"}


def d1_cap_removed(d1):
    del d1["claims_per_case_max"]


def d1_cap_a_string(d1):
    d1["claims_per_case_max"] = "20"


@pytest.mark.parametrize("edit", [d1_cap_removed, d1_cap_a_string])
def test_rules_without_a_d1_claim_cap_are_schema(tmp_path, edit):
    """No cap, no D1 floor: `schema` (a floor reported unreachable beside it is tolerated)."""
    manifest, key, _, predecessor = freeze_v2()

    def no_cap(rules):
        (d1,) = [m for m in rules["tracks"]["dossier"]["metrics"] if m["id"] == "D1"]
        edit(d1)

    spec = with_rules(manifest, no_cap)
    found = refused_v2(tmp_path, manifest, key, spec, predecessor)
    assert "schema" in found
    assert found <= {"schema", "floor_unreachable"}


@pytest.mark.parametrize("cutoff", ["soon", "2026-13-40", ""])
def test_v2_cutoff_not_a_date_is_schema(tmp_path, cutoff):
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(manifest, lambda rules: rules.update(cutoff=cutoff))
    assert "schema" in refused_v2(tmp_path, manifest, key, spec, predecessor)


def test_no_roles_never_permits_promote(tmp_path):
    """`all()` over no role is true: with no role the stored false is still right (only `schema`),
    and a stored true is `promote_permitted` as well."""
    manifest, key, _, predecessor = freeze_v2()
    spec = with_rules(manifest, lambda rules: rules["annotators"].update(roles=[]))
    assert manifest["promote_permitted"] is False
    assert refused_v2(tmp_path, manifest, key, spec, predecessor) == {"schema"}
    manifest["promote_permitted"] = True
    assert refused_v2(tmp_path, rehash(manifest), key, spec, predecessor) == {
        "schema",
        "promote_permitted",
    }


# --- review round 1: load_version and the CLI on small files ---------------------------------------


def write_version(folder: Path, version: int, manifest: dict, key: dict, spec: dict) -> tuple:
    files = (
        folder / f"protocol_manifest.v{version}.json",
        folder / f"answer_key.v{version}.json",
        folder / f"protocol_spec.v{version}.json",
    )
    files[0].write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    files[1].write_bytes(key_bytes(key))
    files[2].write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")
    return files


def small_folder(tmp_path: Path, monkeypatch, v1: tuple | None = None) -> tuple[dict, dict]:
    """The small v1 freeze (or `v1`) and the small v2 freeze written to tmp_path, with
    `gate_b_protocol.paths` and the CLI's `version_paths` pointed at them. Returns (v1, v2)
    manifests."""
    manifest, key, spec, _ = freeze_v2()
    v1 = freeze() if v1 is None else v1
    files = {
        1: write_version(tmp_path, 1, *v1),
        2: write_version(tmp_path, 2, manifest, key, spec),
    }
    monkeypatch.setattr(gate_b_protocol, "paths", files.__getitem__)
    monkeypatch.setattr(gate_b_freeze, "version_paths", files.__getitem__)
    return v1[0], manifest


def another_valid_v1() -> tuple:
    """A small v1 freeze that passes its own check but is not the one v2 supersedes: the input
    sizes read differ, so its hash does."""
    spec = small_spec()
    world = small_world(spec)
    world = dataclasses.replace(world, inputs=[{**item, "bytes": 2_000} for item in world.inputs])
    return freeze(spec, world)


def test_load_version_2_checks_against_the_stored_v1(tmp_path, monkeypatch):
    v1, v2 = small_folder(tmp_path, monkeypatch)
    assert load_version(1).manifest == v1
    protocol = load_version(2)
    assert (protocol.version, protocol.manifest) == (2, v2)
    other = another_valid_v1()
    assert other[0]["manifest_hash"] != v1["manifest_hash"]
    small_folder(tmp_path, monkeypatch, other)
    assert load_version(1).manifest == other[0]
    assert raised_codes(lambda: load_version(2)) == {"cases_changed"}


def test_load_version_4_is_refused():
    assert raised_codes(lambda: load_version(4)) == {"schema"}


def test_cli_verify_version_2_on_small_files(tmp_path, monkeypatch, capsys):
    _, v2 = small_folder(tmp_path, monkeypatch)
    assert main(["verify", "--version", "2"]) == 0
    assert f"manifest_hash {v2['manifest_hash']}" in capsys.readouterr().out
    small_folder(tmp_path, monkeypatch, another_valid_v1())
    assert main(["verify", "--version", "2"]) == 1
    shown = capsys.readouterr()
    assert "cases_changed" in shown.out + shown.err


class StreamedResponse:
    """A `requests` streamed response that serves `chunks` chunks of 1 MiB."""

    status_code = 200

    def __init__(self, chunks: int):
        self.chunks = chunks
        self.headers: dict = {}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def raise_for_status(self) -> None:
        return None

    def iter_content(self, chunk_size=None, **_):
        for _ in range(self.chunks):
            yield b"\0" * (1 << 20)

    def close(self) -> None:
        return None


def test_fetch_v2_refuses_medfact_over_its_cap(tmp_path, monkeypatch):
    """The MedFact parquet is 14,258,177 bytes; the cap is 50 MB. A download that streams past the
    cap is refused and leaves no file. No network: `requests.get` is faked."""
    (item,) = [item for item in real_spec_v2()["inputs"] if item["name"] == "medfact_bench"]
    cap = gate_b_freeze.DOWNLOAD_BYTES_MAX["medfact_bench"]
    assert 14_258_177 < cap <= 50 * (1 << 20)
    asked = []

    def fake_get(url, *args, **kwargs):
        asked.append(url)
        return StreamedResponse(cap // (1 << 20) + 2)

    monkeypatch.setattr(gate_b_freeze.requests, "get", fake_get)
    folder = tmp_path / "raw"
    folder.mkdir()
    dest = folder / item["location"].rsplit("/", 1)[1]
    found = raised_codes(
        lambda: gate_b_freeze._download(item["location"], dest, cap, item["pin"]["value"])
    )
    assert found == {"input_pin"}
    assert asked == [item["location"]]
    assert list(folder.iterdir()) == []
