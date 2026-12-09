"""013p: check_protocol, load_protocol, the guards, the mask and reviewer time.

Written from the contract only. Each read-side check is tripped by breaking the stored side: a
valid manifest from `compute_freeze` on the small spec and world (gate_b_world.py), one edit,
`manifest_hash` recomputed. "Failure case N" is the contract's numbering.
"""

import copy
import hashlib
import json
from datetime import date, timedelta

import pytest
from gate_b_world import (
    DEV_NO_NODE,
    DOSSIER_HELD_OUT,
    EV_IN,
    RA,
    SMALL_ADJUDICATION_MINUTES,
    SMALL_LINE_MINUTES,
    SMALL_TOTAL_MINUTES,
    add_cases,
    case_by_id,
    cases_of,
    codes,
    freeze,
    key_bytes,
    raised_codes,
    real_spec,
    recount_profile,
    refused,
    rehash,
    small_spec,
    small_world,
    with_key,
    with_rules,
    write_files,
)

from stage1 import benchmark_lock
from stage1.gate_b_freeze import compute_freeze
from stage1.gate_b_protocol import (
    MANIFEST_CASES_MAX,
    PARTITIONS,
    PURPOSES,
    TRACKS,
    ProtocolError,
    answer_key_bytes,
    check_protocol,
    load_protocol,
    manifest_hash,
    mask_leaks,
    mask_phenopacket,
    reviewer_minutes,
    spec_hash,
)

CHECKED_KEYS = {
    "cases",
    "family_ids",
    "study_ids",
    "dated_items",
    "gate_a_ids",
    "arms",
    "annotator_roles",
    "reviewer_time_lines",
}
CUTOFF = date(2026, 12, 9)
DAY_AFTER = (CUTOFF + timedelta(days=1)).isoformat()


@pytest.fixture
def frozen():
    """A fresh valid (manifest, answer key, spec) for every test."""
    return freeze()


def held_out_case_with_sibling(manifest: dict) -> dict:
    """A held-out profile case whose family keeps another held-out case and whose papers no other
    case shares, so moving it breaks the family rule and not the study rule."""
    held = cases_of(manifest, "profile", "held_out")
    for case in held:
        siblings = [c for c in held if c is not case and c["family_ids"] == case["family_ids"]]
        elsewhere = {s for c in manifest["cases"] if c is not case for s in c["study_ids"]}
        if siblings and not elsewhere & set(case["study_ids"]):
            return case
    raise AssertionError("the small world gives every held-out family a second case")


# --- the valid manifest ------------------------------------------------------------------------


def test_constants_are_the_contract_s():
    assert PARTITIONS == ("development", "calibration", "held_out")
    assert TRACKS == ("profile", "dossier")
    assert PURPOSES == {
        "development": ("development",),
        "calibration": ("development", "calibration"),
        "locked_evaluation": ("development", "calibration", "held_out"),
    }
    assert MANIFEST_CASES_MAX == 20_000
    # Gate A's hashes, re-exported and not copied.
    assert manifest_hash is benchmark_lock.manifest_hash
    assert spec_hash is benchmark_lock.spec_hash


def test_17_valid_manifest_is_clean_and_every_rule_could_have_matched(frozen, tmp_path):
    """Failure case 17, second half: a check that cannot match anything passes silently."""
    manifest, key, spec = frozen
    report = check_protocol(manifest, answer_key=key_bytes(key), spec=spec)
    assert report.violations == []
    assert set(report.checked) == CHECKED_KEYS
    assert all(isinstance(n, int) and n > 0 for n in report.checked.values()), report.checked
    assert report.checked["cases"] == len(manifest["cases"])
    protocol = load_protocol(**write_files(tmp_path, manifest, key, spec))
    assert protocol.manifest == manifest


def test_answer_key_bytes_are_the_file_s_bytes(frozen):
    manifest, key, _ = frozen
    assert answer_key_bytes(key) == key_bytes(key)
    assert manifest["answer_key_sha256"] == hashlib.sha256(key_bytes(key)).hexdigest()


def test_protocol_error_keeps_and_shows_its_violations():
    error = ProtocolError(["family_overlap: pps:0123 in development and held_out"])
    assert isinstance(error, RuntimeError)
    assert error.violations == ["family_overlap: pps:0123 in development and held_out"]
    assert "family_overlap: pps:0123" in str(error)


# --- failure case 1: partitions share no family and no study --------------------------------------


def test_01_held_out_case_moved_to_development_is_a_family_overlap(frozen, tmp_path):
    manifest, key, spec = frozen
    held_out_case_with_sibling(manifest)["partition"] = "development"
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "family_overlap" in found
    assert "study_overlap" not in found


def test_01_two_partitions_sharing_one_pmid_is_a_study_overlap(frozen, tmp_path):
    manifest, key, spec = frozen
    held = cases_of(manifest, "profile", "held_out")[0]
    development = cases_of(manifest, "profile", "development")[0]
    development["study_ids"] = sorted({*development["study_ids"], held["study_ids"][0]})
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "study_overlap" in found
    assert "family_overlap" not in found


def test_01_dossier_cases_in_two_partitions_sharing_a_family_id(frozen, tmp_path):
    manifest, key, spec = frozen
    held, calibration = (cases_of(manifest, "dossier", p)[0] for p in ("held_out", "calibration"))
    calibration["family_ids"] = sorted({*calibration["family_ids"], held["family_ids"][0]})
    assert "family_overlap" in refused(tmp_path, rehash(manifest), key, spec)


# --- failure case 3: the demonstration case ---------------------------------------------------------


@pytest.mark.parametrize("partition", ["calibration", "held_out"])
def test_03_demonstration_case_outside_development(frozen, tmp_path, partition):
    manifest, key, spec = frozen
    case_by_id(manifest, RA)["partition"] = partition
    assert "demonstration_not_development" in refused(tmp_path, rehash(manifest), key, spec)


def test_03_held_out_case_flagged_demonstration(frozen, tmp_path):
    manifest, key, spec = frozen
    cases_of(manifest, "dossier", "held_out")[0]["demonstration"] = True
    assert "demonstration_not_development" in refused(tmp_path, rehash(manifest), key, spec)


def test_03_named_demonstration_case_not_flagged(frozen, tmp_path):
    manifest, key, spec = frozen
    case_by_id(manifest, RA)["demonstration"] = False
    assert "demonstration_not_development" in refused(tmp_path, rehash(manifest), key, spec)


def test_03_named_demonstration_case_missing(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["cases"].remove(case_by_id(manifest, RA))
    assert "demonstration_not_development" in refused(tmp_path, rehash(manifest), key, spec)


# --- failure case 4: Gate A evaluation diseases ---------------------------------------------------


@pytest.mark.parametrize("partition", ["development", "calibration", "held_out"])
def test_04_gate_a_evaluation_disease_as_a_case_in_any_partition(frozen, tmp_path, partition):
    manifest, key, spec = frozen
    case = cases_of(manifest, "dossier", partition)[0]
    ids = manifest["gate_a"]["evaluation_mondo_ids"]
    manifest["gate_a"]["evaluation_mondo_ids"] = sorted([*ids, case["case_id"]])
    assert "gate_a_case" in refused(tmp_path, rehash(manifest), key, spec)


def test_04_gate_a_evaluation_disease_written_in_as_a_case(frozen, tmp_path):
    manifest, key, spec = frozen
    row = copy.deepcopy(cases_of(manifest, "dossier", "development")[0])
    row.update(case_id=EV_IN, family_ids=["primekg:201"], demonstration=False)
    add_cases(manifest, [row])
    assert "gate_a_case" in refused(tmp_path, rehash(manifest), key, spec)


@pytest.mark.parametrize("partition", ["calibration", "held_out"])
@pytest.mark.parametrize("family_id", ["primekg:201", "primekg:290"])  # one step; shared parent
def test_04_case_related_to_gate_a_written_in_by_hand(frozen, tmp_path, partition, family_id):
    manifest, key, spec = frozen
    assert family_id in manifest["gate_a"]["evaluation_family_ids"]
    case = cases_of(manifest, "dossier", partition)[0]
    case["family_ids"] = sorted([*case["family_ids"], family_id])
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "gate_a_related" in found
    assert "gate_a_case" not in found


def test_04_gate_a_related_reads_the_stored_family_list(frozen, tmp_path):
    manifest, key, spec = frozen
    case = cases_of(manifest, "dossier", "held_out")[0]
    manifest["gate_a"]["evaluation_family_ids"].append(case["family_ids"][0])
    manifest["gate_a"]["evaluation_family_ids"].sort()
    assert "gate_a_related" in refused(tmp_path, rehash(manifest), key, spec)


def test_04_development_case_may_be_related_to_gate_a(frozen):
    """The rule names calibration and held-out only."""
    manifest, key, spec = frozen
    case = case_by_id(manifest, RA)
    case["family_ids"] = sorted([*case["family_ids"], "primekg:290"])
    report = check_protocol(rehash(manifest), answer_key=key_bytes(key), spec=spec)
    assert "gate_a_related" not in codes(report.violations)


# --- failure case 6: first availability against the cutoff ------------------------------------------


def set_input_date(manifest: dict, value: str) -> dict:
    """One input's date changed in the rules and in the manifest's inputs alike (so `input_pin`
    stays quiet); returns the matching spec."""
    index = next(i for i, item in enumerate(manifest["inputs"]) if item["name"] == "hpo_ontology")
    manifest["inputs"][index]["first_available"] = value
    return with_rules(
        manifest, lambda rules: rules["inputs"][index].update(first_available=value)
    )


def test_06_input_dated_the_day_after_the_cutoff(frozen, tmp_path):
    manifest, key, _ = frozen
    spec = set_input_date(manifest, DAY_AFTER)
    found = refused(tmp_path, manifest, key, spec)
    assert "post_cutoff" in found
    assert "input_pin" not in found


def test_06_input_dated_on_the_cutoff_day_is_accepted(frozen, tmp_path):
    manifest, key, _ = frozen
    spec = set_input_date(manifest, CUTOFF.isoformat())
    assert check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations == []
    load_protocol(**write_files(tmp_path, manifest, key, spec))


def test_06_input_dated_unknown(frozen, tmp_path):
    manifest, key, _ = frozen
    spec = set_input_date(manifest, "unknown")
    found = refused(tmp_path, manifest, key, spec)
    assert "first_available_missing" in found
    assert "post_cutoff" not in found


def test_06_input_with_no_date(frozen, tmp_path):
    manifest, key, spec = frozen
    del manifest["inputs"][1]["first_available"]
    assert "first_available_missing" in refused(tmp_path, rehash(manifest), key, spec)


@pytest.mark.parametrize("track", ["profile", "dossier"])
def test_06_case_dated_the_day_after_the_cutoff(frozen, tmp_path, track):
    manifest, key, spec = frozen
    cases_of(manifest, track, "development")[0]["first_available"] = DAY_AFTER
    assert "post_cutoff" in refused(tmp_path, rehash(manifest), key, spec)


def test_06_case_dated_on_the_cutoff_day_is_accepted(frozen):
    manifest, key, spec = frozen
    cases_of(manifest, "profile", "held_out")[0]["first_available"] = CUTOFF.isoformat()
    report = check_protocol(rehash(manifest), answer_key=key_bytes(key), spec=spec)
    assert not {"post_cutoff", "first_available_missing"} & codes(report.violations)


@pytest.mark.parametrize("value", ["unknown", "", "2026-13-01", None])
def test_06_case_date_that_is_not_a_date(frozen, tmp_path, value):
    manifest, key, spec = frozen
    cases_of(manifest, "profile", "held_out")[0]["first_available"] = value
    assert "first_available_missing" in refused(tmp_path, rehash(manifest), key, spec)


def test_06_case_with_no_date(frozen, tmp_path):
    manifest, key, spec = frozen
    del cases_of(manifest, "dossier", "held_out")[0]["first_available"]
    assert "first_available_missing" in refused(tmp_path, rehash(manifest), key, spec)


def test_06_require_inputs_at_consumption(frozen, tmp_path):
    """A post-cutoff annotation release is refused where it is read."""
    manifest, key, spec = frozen
    protocol = load_protocol(**write_files(tmp_path, manifest, key, spec))
    release = {"name": "hpo_annotations", "first_available": CUTOFF.isoformat()}
    assert protocol.require_inputs([release]) is None
    assert protocol.require_inputs([]) is None
    late = {"name": "hpo_annotations", "first_available": DAY_AFTER}
    assert "post_cutoff" in raised_codes(lambda: protocol.require_inputs([release, late]))
    for undated in ({"name": "hpo_annotations"}, {"name": "x", "first_available": "unknown"}):
        found = raised_codes(lambda record=undated: protocol.require_inputs([record]))
        assert "first_available_missing" in found


def test_input_pin_is_the_one_the_rules_name(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["inputs"][0]["pin"]["value"] = "0" * 64
    assert "input_pin" in refused(tmp_path, rehash(manifest), key, spec)


def test_input_date_is_the_one_the_rules_name(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["inputs"][1]["first_available"] = "2026-09-02"  # before the cutoff, not the rules'
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "input_pin" in found
    assert "post_cutoff" not in found


# --- failure case 7: the three hashes ---------------------------------------------------------------


def test_07_any_edit_without_rehashing(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["frozen_on"] = "2026-12-08"
    assert refused(tmp_path, manifest, key, spec) == {"manifest_hash"}


def test_07_edited_stored_hash(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["manifest_hash"] = "0" * 64
    assert refused(tmp_path, manifest, key, spec) == {"manifest_hash"}


def edit_threshold(rules):
    rules["thresholds"]["acceptable_error_upper"] = 0.6


def edit_cutoff(rules):
    rules["cutoff"] = "2027-01-01"


def edit_baseline(rules):
    rules["tracks"]["profile"]["arms"][1]["definition"] = "Cosine similarity over HPO terms."


@pytest.mark.parametrize("edit", [edit_threshold, edit_cutoff, edit_baseline])
def test_07_edited_rules_with_the_manifest_hash_recomputed(frozen, tmp_path, edit):
    manifest, key, spec = frozen
    edit(manifest["rules"])
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "spec_hash" in found
    assert "manifest_hash" not in found


@pytest.mark.parametrize("edit", [edit_threshold, edit_cutoff, edit_baseline])
def test_07_edited_rules_that_hash_but_are_not_the_spec_file(frozen, tmp_path, edit):
    manifest, key, spec = frozen
    with_rules(manifest, edit)  # spec_hash and manifest_hash both follow the edit
    found = refused(tmp_path, manifest, key, spec)
    assert "spec_hash" in found
    assert "manifest_hash" not in found


def test_07_edited_answer_key(frozen, tmp_path):
    manifest, key, spec = frozen
    edited = copy.deepcopy(key)
    next(iter(edited["answers"].values()))["diagnosis_id"] = "OMIM:999999"
    assert refused(tmp_path, manifest, edited, spec) == {"answer_key_hash"}


def test_07_answer_key_file_reformatted(frozen, tmp_path):
    """The hash is over the file's bytes, not over its parsed content."""
    manifest, key, spec = frozen
    paths = write_files(tmp_path, manifest, key, spec)
    paths["answer_key_path"].write_text(json.dumps(key), encoding="utf-8")
    assert raised_codes(lambda: load_protocol(**paths)) == {"answer_key_hash"}


def test_07_stored_answer_key_hash_edited(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["answer_key_sha256"] = "0" * 64
    assert refused(tmp_path, rehash(manifest), key, spec) == {"answer_key_hash"}


# --- failure case 10: the guards --------------------------------------------------------------------


@pytest.fixture
def protocol(frozen, tmp_path):
    manifest, key, spec = frozen
    return load_protocol(**write_files(tmp_path, manifest, key, spec))


@pytest.mark.parametrize("track", ["profile", "dossier"])
def test_10_cases_returns_only_the_partitions_the_purpose_may_read(protocol, track):
    stored = cases_of(protocol.manifest, track)
    for purpose, partitions in (
        ("development", {"development"}),
        ("calibration", {"development", "calibration"}),
        ("locked_evaluation", {"development", "calibration", "held_out"}),
    ):
        rows = protocol.cases(track, purpose=purpose)
        assert {row["partition"] for row in rows} == partitions
        assert all(row["track"] == track for row in rows)
        expected = [row["case_id"] for row in stored if row["partition"] in partitions]
        assert sorted(row["case_id"] for row in rows) == sorted(expected)


def test_10_answers_follow_the_purpose(protocol, frozen):
    _, key, _ = frozen
    ids = {
        partition: [case["case_id"] for case in cases_of(protocol.manifest, "profile", partition)]
        for partition in PARTITIONS
    }
    development = protocol.answers(ids["development"], purpose="development")
    assert development == {case_id: key["answers"][case_id] for case_id in ids["development"]}
    assert set(next(iter(development.values()))) == {
        "diagnosis_id",
        "diagnosis_label",
        "cohort",
        "annotation_cites_case_study",
    }
    assert set(protocol.answers(ids["calibration"], purpose="calibration")) == set(
        ids["calibration"]
    )
    assert set(protocol.answers(ids["held_out"], purpose="locked_evaluation")) == set(
        ids["held_out"]
    )
    for purpose, partition in (
        ("development", "calibration"),
        ("development", "held_out"),
        ("calibration", "held_out"),
    ):
        mixed = [ids["development"][0], ids[partition][0]]
        assert "purpose" in raised_codes(lambda m=mixed, p=purpose: protocol.answers(m, purpose=p))


def test_10_unknown_purpose(protocol):
    development = cases_of(protocol.manifest, "profile", "development")[0]["case_id"]
    for call in (
        lambda: protocol.cases("profile", purpose="tuning"),
        lambda: protocol.answers([development], purpose="tuning"),
        lambda: protocol.require_cases([development], purpose="tuning"),
    ):
        assert "purpose" in raised_codes(call)


def test_10_case_id_not_in_the_manifest(protocol):
    for call in (
        lambda: protocol.answers(["PMID_0_individual_nobody"], purpose="locked_evaluation"),
        lambda: protocol.require_cases(["PMID_0_individual_nobody"], purpose="locked_evaluation"),
    ):
        assert "unknown_case" in raised_codes(call)


def test_10_a_disease_case_has_no_answer(protocol):
    assert "unknown_case" in raised_codes(lambda: protocol.answers([RA], purpose="development"))


def test_10_require_cases(protocol):
    held = [case["case_id"] for case in cases_of(protocol.manifest, "profile", "held_out")]
    calibration = cases_of(protocol.manifest, "dossier", "calibration")[0]["case_id"]
    assert "purpose" in raised_codes(
        lambda: protocol.require_cases(held[:1], purpose="development")
    )
    assert "purpose" in raised_codes(
        lambda: protocol.require_cases([RA, sorted(DOSSIER_HELD_OUT)[0]], purpose="calibration")
    )
    assert "purpose" in raised_codes(
        lambda: protocol.require_cases([calibration], purpose="development")
    )
    assert protocol.require_cases([RA, calibration], purpose="calibration") is None
    assert protocol.require_cases([*held, RA, calibration], purpose="locked_evaluation") is None


# --- failure case 12: the mask ----------------------------------------------------------------------

CASE_ID = "PMID_1001_individual_a1"
ANSWER = {
    "diagnosis_id": "OMIM:100001",
    "diagnosis_label": "Qxlabel syndrome 100001",
    "cohort": "QXA1",
    "annotation_cites_case_study": True,
}
STUDY_IDS = ["PMID:1001"]
ONSET = {"age": {"iso8601duration": "P2Y"}}
LAST_ENCOUNTER = {"age": {"iso8601duration": "P4Y6M"}}
REFERENCE = {"id": "PMID:1001", "description": "Qxlabel syndrome 100001 in QXA1"}


def phenopacket() -> dict:
    """The diagnosis in `diseases`, `interpretations`, `id`, a free-text field and an unknown key."""
    disease = {"id": "OMIM:100001", "label": "Qxlabel syndrome 100001"}
    return {
        "id": CASE_ID,
        "subject": {
            "id": "QXA1 family 3 proband",
            "sex": "FEMALE",
            "timeAtLastEncounter": LAST_ENCOUNTER,
            "description": "Qxlabel syndrome 100001, reported in PMID:1001",
        },
        "phenotypicFeatures": [
            {
                "type": {"id": "HP:0001250", "label": "Seizure"},
                "onset": ONSET,
                "description": "typical of Qxlabel syndrome 100001",
                "evidence": [{"evidenceCode": {"id": "ECO:0000033"}, "reference": REFERENCE}],
            },
            {"type": {"id": "HP:0000252", "label": "Microcephaly"}, "excluded": True},
        ],
        "measurements": [{"assay": {"id": "LOINC:2157-6"}, "value": {"quantity": {"value": 9}}}],
        "diseases": [{"term": disease, "onset": ONSET}],
        "interpretations": [
            {
                "id": CASE_ID,
                "progressStatus": "SOLVED",
                "diagnosis": {
                    "disease": disease,
                    "genomicInterpretations": [
                        {"interpretationStatus": "CAUSATIVE", "gene": {"symbol": "QXA1"}}
                    ],
                },
            }
        ],
        "metaData": {"createdBy": "curator", "externalReferences": [REFERENCE]},
        "curatorNote": "Qxlabel syndrome 100001 confirmed",
        "aBrandNewKey": {"diagnosis": "OMIM:100001"},
    }


def masked() -> dict:
    return mask_phenopacket(phenopacket(), protocol_id="gate-b-protocol", protocol_version=1)


def test_12_mask_is_built_from_the_allowlist():
    packet = phenopacket()
    view = mask_phenopacket(packet, protocol_id="gate-b-protocol", protocol_version=1)
    profile_id = hashlib.sha256(f"gate-b-protocol:1:{CASE_ID}".encode()).hexdigest()[:16]
    assert view == {
        "profile_id": profile_id,
        "subject": {"sex": "FEMALE", "timeAtLastEncounter": LAST_ENCOUNTER},
        "phenotypicFeatures": [
            # An unassessed `excluded` stays absent; an explicitly absent finding stays excluded.
            {"type": {"id": "HP:0001250"}, "onset": ONSET},
            {"type": {"id": "HP:0000252"}, "excluded": True},
        ],
    }
    assert packet == phenopacket()  # the packet itself is not edited
    assert mask_leaks(view, ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS) == []


def test_12_mask_returns_no_diagnosis_gene_paper_or_case_id():
    text = json.dumps(masked()).lower()
    for withheld in ("omim:100001", "qxlabel", "qxa1", "pmid", CASE_ID.lower(), "seizure"):
        assert withheld not in text
    for key in ("diseases", "interpretations", "metaData", "measurements", "aBrandNewKey", "id"):
        assert key not in masked()


def test_12_profile_id_depends_on_the_protocol_version():
    other = mask_phenopacket(phenopacket(), protocol_id="gate-b-protocol", protocol_version=2)
    assert other["profile_id"] != masked()["profile_id"]
    assert len(other["profile_id"]) == 16


def test_12_packet_without_optional_fields_gets_no_invented_key():
    feature = {"type": {"id": "HP:0000001"}}
    bare = {"id": CASE_ID, "subject": {"id": "p1"}, "phenotypicFeatures": [feature]}
    view = mask_phenopacket(bare, protocol_id="gate-b-protocol", protocol_version=1)
    assert view["phenotypicFeatures"] == [{"type": {"id": "HP:0000001"}}]
    assert not {"sex", "timeAtLastEncounter", "id"} & set(view.get("subject", {}))


def put_back_pmid(view):
    view["phenotypicFeatures"][0]["evidence"] = [{"reference": {"id": "PMID:1001"}}]


def put_back_cohort(view):
    view["subject"]["id"] = "qxa1 family 3 proband"  # lower case: the comparison ignores case


def put_back_label(view):
    view["phenotypicFeatures"][0]["description"] = "typical of QXLABEL SYNDROME 100001"


def put_back_diagnosis_id(view):
    view["diseases"] = [{"term": {"id": "OMIM:100001"}}]


def put_back_case_id(view):
    view["id"] = CASE_ID


@pytest.mark.parametrize(
    "put_back",
    [put_back_pmid, put_back_cohort, put_back_label, put_back_diagnosis_id, put_back_case_id],
)
def test_12_mask_leaks_reports_what_was_put_back(put_back):
    view = masked()
    put_back(view)
    leaks = mask_leaks(view, ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS)
    assert len(leaks) >= 1
    assert all(isinstance(leak, str) for leak in leaks)


def test_12_mask_leaks_reports_each_leak():
    view = masked()
    put_back_cohort(view)
    put_back_diagnosis_id(view)
    assert len(mask_leaks(view, ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS)) >= 2


def test_12_mask_leaks_catches_the_unmasked_packet():
    assert mask_leaks(phenopacket(), ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS)


# --- failure case 13: arms --------------------------------------------------------------------------


def second_method(arms):
    arms.append({"name": "second_method", "role": "method", "definition": "Another method."})


def no_baseline(arms):
    arms[:] = [arm for arm in arms if arm["role"] != "baseline"]


def no_method(arms):
    arms[:] = [arm for arm in arms if arm["role"] != "method"]


def duplicate_name(arms):
    arms.append({**arms[1], "definition": "The same name again."})


def own_budget(arms):
    arms[0]["budget"] = {"review_minutes_per_case_arm": 60}


def unknown_role(arms):
    """A third arm, so one method and one baseline are still there and only the role is wrong."""
    arms.append({"name": "third_arm", "role": "control", "definition": "Neither role."})


def no_definition(arms):
    del arms[1]["definition"]


ARM_EDITS = [
    second_method,
    no_baseline,
    no_method,
    duplicate_name,
    own_budget,
    unknown_role,
    no_definition,
]


@pytest.mark.parametrize("track", ["profile", "dossier"])
@pytest.mark.parametrize("edit", ARM_EDITS)
def test_13_arms(frozen, tmp_path, track, edit):
    manifest, key, _ = frozen
    spec = with_rules(manifest, lambda rules: edit(rules["tracks"][track]["arms"]))
    assert "arms" in refused(tmp_path, manifest, key, spec)
    # The freeze checks its own output, so the same spec is refused before anything is written.
    assert "arms" in raised_codes(
        lambda: compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")
    )


def test_13_two_baselines_are_allowed(frozen):
    manifest, key, _ = frozen
    extra = {"name": "second_baseline", "role": "baseline", "definition": "Another baseline."}
    spec = with_rules(manifest, lambda rules: rules["tracks"]["profile"]["arms"].append(extra))
    assert check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations == []


# --- failure case 14: floors and thresholds that can never be met -----------------------------------


def set_threshold(manifest: dict, **values) -> dict:
    return with_rules(manifest, lambda rules: rules["thresholds"].update(values))


def test_14_fewer_held_out_families_than_families_min(frozen, tmp_path):
    """The small world has 8 held-out profile families (and 2 held-out dossier cases) against 9."""
    manifest, key, _ = frozen
    spec = with_rules(
        manifest, lambda rules: rules["thresholds"]["promotion"].update(families_min=9)
    )
    assert "floor_unreachable" in refused(tmp_path, manifest, key, spec)


def test_14_promotion_floor_of_the_dossier_track_alone(frozen, tmp_path):
    """families_min 3: the profile track has 8 held-out families, the dossier track 2. Every other
    floor is untouched, so this is the dossier promotion floor and nothing else."""
    manifest, key, _ = frozen
    spec = with_rules(
        manifest, lambda rules: rules["thresholds"]["promotion"].update(families_min=3)
    )
    assert refused(tmp_path, manifest, key, spec) == {"floor_unreachable"}
    assert "floor_unreachable" in raised_codes(
        lambda: compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")
    )


def one_held_out_profile_family_spec() -> dict:
    """A spec whose own constants agree with one held-out profile family: floor(0.05 x 20) = 1
    held-out family; 1 transfer-audit case x 5 slots = 5 >= claims_min 4; error_gate_families_min 1
    with z^2 / (1 + z^2) = 0.793 <= 0.8; families_min 1 against 1 profile family and 2 dossier
    cases."""
    spec = small_spec()
    spec["tracks"]["profile"]["selection"]["shares"]["held_out"] = 0.05
    spec["tracks"]["profile"]["selection"]["transfer_audit_cases"] = 1
    spec["thresholds"].update(acceptable_error_upper=0.8, error_gate_families_min=1)
    spec["thresholds"]["promotion"]["families_min"] = 1
    return spec


def test_14_promotion_floor_of_the_profile_track_alone(tmp_path):
    """families_min 2 against 1 held-out profile family and 2 held-out dossier cases. The error
    gate's own floor (1) is met, so this is the profile promotion floor and nothing else."""
    manifest, key, spec = freeze(one_held_out_profile_family_spec())
    assert manifest["counts"]["profile"]["held_out"]["families"] == 1
    assert check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations == []
    spec = with_rules(
        manifest, lambda rules: rules["thresholds"]["promotion"].update(families_min=2)
    )
    assert refused(tmp_path, manifest, key, spec) == {"floor_unreachable"}
    assert "floor_unreachable" in raised_codes(
        lambda: compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")
    )


def test_14_fewer_held_out_profile_families_than_the_error_gate_minimum(frozen, tmp_path):
    manifest, key, _ = frozen
    spec = set_threshold(manifest, error_gate_families_min=9)
    assert "floor_unreachable" in refused(tmp_path, manifest, key, spec)
    manifest, key, _ = freeze()
    spec = set_threshold(manifest, error_gate_families_min=8)  # exactly the 8 held-out families
    assert check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations == []


def test_14_fewer_audit_slots_than_claims_min(frozen, tmp_path):
    """The contract's 30 x 5 = 150 against 200, at the small sizes: 2 transfer-audit cases x 5
    borrowed-drug slots = 10 against 11."""
    manifest, key, _ = frozen
    spec = set_threshold(manifest, claims_min=11)
    assert "floor_unreachable" in refused(tmp_path, manifest, key, spec)
    manifest, key, _ = freeze()
    spec = set_threshold(manifest, claims_min=10)
    assert check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations == []


def test_14_fewer_dossier_reviewer_slots_than_claims_min(frozen, tmp_path):
    """D1: 2 held-out dossier cases x 1 reviewer slot = 2 against claims_min 4."""
    manifest, key, _ = frozen
    spec = with_rules(
        manifest,
        lambda rules: rules["tracks"]["dossier"]["budget"].update(reviewer_slots_per_case=1),
    )
    assert "floor_unreachable" in refused(tmp_path, manifest, key, spec)


@pytest.mark.parametrize(("families_min", "reachable"), [(30, False), (34, False), (35, True)])
def test_14_error_gate_minimum_at_0_10(frozen, families_min, reachable):
    """z^2 / (n + z^2) with z^2 = 3.8415: 30 -> 0.1135, 34 -> 0.1015, 35 -> 0.0989 against 0.10.
    (The small world has 8 held-out families, so `floor_unreachable` also fires; not this test's.)"""
    manifest, key, _ = frozen
    spec = set_threshold(
        manifest, acceptable_error_upper=0.1, claims_min=200, error_gate_families_min=families_min
    )
    found = codes(check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations)
    assert ("threshold_unreachable" not in found) == reachable


@pytest.mark.parametrize(("claims_min", "reachable"), [(34, False), (35, True)])
def test_14_claims_minimum_at_0_10(frozen, claims_min, reachable):
    manifest, key, _ = frozen
    spec = set_threshold(
        manifest, acceptable_error_upper=0.1, claims_min=claims_min, error_gate_families_min=35
    )
    found = codes(check_protocol(manifest, answer_key=key_bytes(key), spec=spec).violations)
    assert ("threshold_unreachable" not in found) == reachable


def test_14_unreachable_threshold_is_refused_at_freeze_and_at_load(frozen, tmp_path):
    """Small sizes: 3.8415 / (3 + 3.8415) = 0.56 > 0.5."""
    manifest, key, _ = frozen
    spec = set_threshold(manifest, error_gate_families_min=3)
    assert refused(tmp_path, manifest, key, spec) == {"threshold_unreachable"}
    assert "threshold_unreachable" in raised_codes(
        lambda: compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")
    )


# --- failure case 15: reviewer time -----------------------------------------------------------------


def test_15_small_manifest_reviewer_time_is_the_hand_sum(frozen):
    manifest, _, _ = frozen
    stored = manifest["reviewer_time"]
    assert reviewer_minutes(manifest) == stored
    assert {line["name"]: (line["cases"], line["minutes"]) for line in stored["lines"]} == (
        SMALL_LINE_MINUTES
    )
    assert stored["adjudication_minutes"] == SMALL_ADJUDICATION_MINUTES
    assert stored["total_minutes"] == SMALL_TOTAL_MINUTES
    assert set(stored) == {"lines", "adjudication_minutes", "total_minutes"}
    assert set(stored["lines"][0]) == {
        "name",
        "cases",
        "arms",
        "reviewers",
        "minutes_per_review",
        "minutes",
    }


def test_15_line_minutes_that_are_not_the_product(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["reviewer_time"]["lines"][0]["minutes"] += 1
    assert "reviewer_time" in refused(tmp_path, rehash(manifest), key, spec)


def test_15_total_that_is_not_the_sum_plus_adjudication(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["reviewer_time"]["total_minutes"] += 1
    assert refused(tmp_path, rehash(manifest), key, spec) == {"reviewer_time"}


def test_15_adjudication_that_is_not_the_share(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["reviewer_time"]["adjudication_minutes"] += 10
    manifest["reviewer_time"]["total_minutes"] += 10  # the total still adds up
    assert refused(tmp_path, rehash(manifest), key, spec) == {"reviewer_time"}


def test_15_line_cases_that_are_not_the_manifest_s_held_out_count(frozen, tmp_path):
    """3 cases where the manifest holds 2; every product and sum below is consistent with 3:
    3x2x1x30 = 180, adjudication round(0.2 x (180 + 180 + 60)) = 84, total 714."""
    manifest, key, spec = frozen
    time = manifest["reviewer_time"]
    assert time["lines"][0]["name"] == "dossier_arm_reviews"
    time["lines"][0].update(cases=3, minutes=180)
    time.update(adjudication_minutes=84, total_minutes=714)
    assert refused(tmp_path, rehash(manifest), key, spec) == {"reviewer_time"}


def case_row(case_id: str, track: str, partition: str) -> dict:
    return {
        "case_id": case_id,
        "track": track,
        "partition": partition,
        "family_ids": [f"family:{case_id}"],
        "study_ids": [],
        "demonstration": False,
        "first_available": "2026-08-03",
    }


def test_15_reviewer_time_at_the_frozen_sizes_is_8250_minutes():
    """30x2x1x30 = 1,800; 30x1x2x45 = 2,700; 50x2x1x15 = 1,500; 5x2x2x30 = 600; 5x1x2x45 = 450;
    adjudication 0.2 x (1,800 + 2,700 + 1,500) = 1,200; total 8,250 minutes = 137.5 hours."""
    profile = [case_row(f"p{i:02d}", "profile", "held_out") for i in range(60)]
    dossier = [case_row(f"MONDO:{i:07d}", "dossier", "held_out") for i in range(30)]
    dossier += [case_row(f"MONDO:1{i:06d}", "dossier", "calibration") for i in range(5)]
    dossier += [case_row(f"MONDO:2{i:06d}", "dossier", "development") for i in range(20)]
    manifest = {
        "rules": real_spec(),
        "cases": profile + dossier,
        "transfer_audit_case_ids": [row["case_id"] for row in profile[:50]],
    }
    estimate = reviewer_minutes(manifest)
    assert {line["name"]: (line["cases"], line["minutes"]) for line in estimate["lines"]} == {
        "dossier_arm_reviews": (30, 1_800),
        "dossier_reference_annotation": (30, 2_700),
        "profile_transfer_audit": (50, 1_500),
        "calibration_pilot_reviews": (5, 600),
        "calibration_pilot_reference": (5, 450),
    }
    assert estimate["adjudication_minutes"] == 1_200
    assert estimate["total_minutes"] == 8_250
    assert estimate["total_minutes"] / 60 == 137.5


# --- failure case 16: annotators and promote_permitted ----------------------------------------------


def secure_every_role(rules):
    rules["annotators"]["roles"] = [
        {"role": role["role"], "state": "secured", "name": f"Person {index}"}
        for index, role in enumerate(rules["annotators"]["roles"])
    ]


def test_16_every_role_not_secured_never_permits_promote(frozen, tmp_path):
    manifest, key, spec = frozen
    assert manifest["promote_permitted"] is False
    manifest["promote_permitted"] = True
    assert refused(tmp_path, rehash(manifest), key, spec) == {"promote_permitted"}


def test_16_every_role_secured_with_a_name_permits_promote(tmp_path):
    spec = small_spec()
    secure_every_role(spec)
    manifest, key, _ = freeze(spec)
    assert manifest["promote_permitted"] is True
    manifest["promote_permitted"] = False
    assert refused(tmp_path, rehash(manifest), key, spec) == {"promote_permitted"}


def test_16_one_role_not_secured_is_enough_to_forbid_promote():
    spec = small_spec()
    secure_every_role(spec)
    spec["annotators"]["roles"][2] = {
        "role": "adjudicator",
        "state": "not_secured",
        "reason": "No independent adjudicator was named.",
    }
    manifest, _, _ = freeze(spec)
    assert manifest["promote_permitted"] is False


def drop_reason(roles):
    del roles[0]["reason"]


def secured_without_name(roles):
    roles[0] = {"role": roles[0]["role"], "state": "secured"}


def unknown_state(roles):
    roles[0]["state"] = "promised"


@pytest.mark.parametrize("edit", [drop_reason, secured_without_name, unknown_state])
def test_16_role_without_its_reason_or_name(frozen, tmp_path, edit):
    manifest, key, _ = frozen
    spec = with_rules(manifest, lambda rules: edit(rules["annotators"]["roles"]))
    assert "schema" in refused(tmp_path, manifest, key, spec)


# --- failure case 17: an empty partition ------------------------------------------------------------


@pytest.mark.parametrize(("track", "partition"), [("dossier", "calibration"), ("profile", "held_out")])
def test_17_track_with_an_empty_partition(frozen, tmp_path, track, partition):
    manifest, key, spec = frozen
    emptied = cases_of(manifest, track, partition)
    manifest["cases"] = [case for case in manifest["cases"] if case not in emptied]
    assert "empty_partition" in refused(tmp_path, rehash(manifest), key, spec)


# --- failure case 18 and the rest of `schema` -------------------------------------------------------


def dossier_development_rows(manifest: dict, numbers: range) -> list[dict]:
    """Rows that break no rule but the cap's: each its own family, no study, no answer needed."""
    template = case_by_id(manifest, DEV_NO_NODE)
    return [
        {**template, "case_id": f"MONDO:9{i:06d}", "family_ids": [f"primekg:9{i:06d}"]}
        for i in numbers
    ]


def test_18_more_cases_than_manifest_cases_max(frozen, tmp_path):
    """The boundary: MANIFEST_CASES_MAX rows are not `schema`, one more is. The added rows are
    dossier development rows, so the only `schema` rule they can reach is the cap (they do trip
    `gate_a_development` and `counts`, at the cap and over it alike)."""
    manifest, key, spec = frozen
    extra = MANIFEST_CASES_MAX - len(manifest["cases"])
    add_cases(manifest, dossier_development_rows(manifest, range(extra)))
    assert len(manifest["cases"]) == MANIFEST_CASES_MAX
    at_cap = check_protocol(rehash(manifest), answer_key=key_bytes(key), spec=spec)
    assert "schema" not in codes(at_cap.violations)
    add_cases(manifest, dossier_development_rows(manifest, range(extra, extra + 1)))
    assert len(manifest["cases"]) == MANIFEST_CASES_MAX + 1
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)


def test_18_duplicate_case_id(frozen, tmp_path):
    manifest, key, spec = frozen
    add_cases(manifest, [copy.deepcopy(cases_of(manifest, "profile", "development")[0])])
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)


def unknown_case_key(manifest):
    manifest["cases"][0]["diagnosis_id"] = "OMIM:100001"


def missing_case_key(manifest):
    del manifest["cases"][0]["demonstration"]


def unknown_track(manifest):
    manifest["cases"][0]["track"] = "trial"


def unknown_partition(manifest):
    manifest["cases"][0]["partition"] = "test"


def empty_family_ids(manifest):
    manifest["cases"][0]["family_ids"] = []


def family_ids_not_a_list(manifest):
    manifest["cases"][0]["family_ids"] = manifest["cases"][0]["family_ids"][0]


def demonstration_not_a_bool(manifest):
    manifest["cases"][0]["demonstration"] = "no"


def unknown_top_level_key(manifest):
    manifest["answers"] = {}


def missing_top_level_key(manifest):
    del manifest["contamination"]


def cases_not_a_list(manifest):
    manifest["cases"] = {case["case_id"]: case for case in manifest["cases"]}


@pytest.mark.parametrize(
    "edit",
    [
        unknown_case_key,
        missing_case_key,
        unknown_track,
        unknown_partition,
        empty_family_ids,
        family_ids_not_a_list,
        demonstration_not_a_bool,
        unknown_top_level_key,
        missing_top_level_key,
        cases_not_a_list,
    ],
)
def test_18_schema(frozen, tmp_path, edit):
    manifest, key, spec = frozen
    edit(manifest)
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)


# --- transfer audit and counts ----------------------------------------------------------------------


def test_transfer_audit_id_that_is_not_a_held_out_profile_case(frozen, tmp_path):
    manifest, key, spec = frozen
    development = cases_of(manifest, "profile", "development")[0]["case_id"]
    manifest["transfer_audit_case_ids"][0] = development
    assert "transfer_audit" in refused(tmp_path, rehash(manifest), key, spec)


def test_transfer_audit_id_that_is_a_held_out_dossier_case(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["transfer_audit_case_ids"][0] = cases_of(manifest, "dossier", "held_out")[0]["case_id"]
    assert "transfer_audit" in refused(tmp_path, rehash(manifest), key, spec)


def test_transfer_audit_count_other_than_the_rules(frozen, tmp_path):
    manifest, key, spec = frozen
    manifest["transfer_audit_case_ids"].pop()
    assert "transfer_audit" in refused(tmp_path, rehash(manifest), key, spec)


def test_transfer_audit_two_ids_from_one_family(frozen, tmp_path):
    manifest, key, spec = frozen
    first, second = manifest["transfer_audit_case_ids"]
    family = case_by_id(manifest, first)["family_ids"]
    sibling = next(
        case["case_id"]
        for case in cases_of(manifest, "profile", "held_out")
        if case["family_ids"] == family and case["case_id"] != first
    )
    manifest["transfer_audit_case_ids"] = sorted([first, sibling])
    assert second != sibling
    assert "transfer_audit" in refused(tmp_path, rehash(manifest), key, spec)


@pytest.mark.parametrize("field", ["cases", "families", "studies"])
def test_counts_that_do_not_recompute(frozen, tmp_path, field):
    manifest, key, spec = frozen
    manifest["counts"]["profile"]["held_out"][field] += 1
    assert refused(tmp_path, rehash(manifest), key, spec) == {"counts"}


# --- added after review: the Gate A block (failure case 4) -------------------------------------------


@pytest.mark.parametrize(
    ("emptied", "code", "other"),
    [
        ("evaluation_mondo_ids", "gate_a_case", "gate_a_related"),
        ("evaluation_family_ids", "gate_a_related", "gate_a_case"),
    ],
)
def test_04_emptied_gate_a_list_is_refused(frozen, tmp_path, emptied, code, other):
    """A Gate A rule with nothing to compare never passes."""
    manifest, key, spec = frozen
    manifest["gate_a"][emptied] = []
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert code in found
    assert other not in found


def test_04_development_disease_moved_to_held_out_with_counts_recomputed(frozen, tmp_path):
    """DEV_NO_NODE has one family id that no other case shares, so it is one family however
    families are counted: development loses a case and a family and held-out gains them. Counts and
    reviewer time follow the rows, so what is left is the development list (and 3 held-out cases
    against the rules' 2, which is `counts`)."""
    manifest, key, spec = frozen
    case = case_by_id(manifest, DEV_NO_NODE)
    assert len(case["family_ids"]) == 1
    case["partition"] = "held_out"
    counts = manifest["counts"]["dossier"]
    for partition, step in (("development", -1), ("held_out", 1)):
        counts[partition]["cases"] += step
        counts[partition]["families"] += step
    manifest["reviewer_time"] = reviewer_minutes(manifest)
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "gate_a_development" in found
    assert found <= {"gate_a_development", "counts"}


def development_id_replaced(ids):
    ids[ids.index(DEV_NO_NODE)] = "MONDO:0009999"


def development_id_removed(ids):
    ids.remove(DEV_NO_NODE)


def development_id_added(ids):
    ids.append("MONDO:0009999")


@pytest.mark.parametrize(
    "edit", [development_id_replaced, development_id_removed, development_id_added]
)
def test_04_development_list_that_is_not_the_development_cases(frozen, tmp_path, edit):
    manifest, key, spec = frozen
    edit(manifest["gate_a"]["development_mondo_ids"])
    manifest["gate_a"]["development_mondo_ids"].sort()
    assert refused(tmp_path, rehash(manifest), key, spec) == {"gate_a_development"}


def test_gate_a_files_are_the_pinned_inputs(frozen, tmp_path):
    manifest, key, spec = frozen
    pins = {item["name"]: item["pin"]["value"] for item in manifest["inputs"]}
    files = manifest["gate_a"]["files"]
    assert len(files) >= 1
    assert all(row["sha256"] == pins[row["name"]] for row in files)
    files[0]["sha256"] = "0" * 64
    assert refused(tmp_path, rehash(manifest), key, spec) == {"input_pin"}


def test_dossier_draw_sizes_are_the_rules(frozen, tmp_path):
    """The one calibration case moved to held-out. It is the whole calibration partition, so its
    stored counts move with it and the stored counts agree with the rows; 3 held-out and 0
    calibration cases are still not the rules' 2 and 1 (and calibration is now empty)."""
    manifest, key, spec = frozen
    (case,) = cases_of(manifest, "dossier", "calibration")
    case["partition"] = "held_out"
    counts = manifest["counts"]["dossier"]
    for field in ("cases", "families", "studies"):
        counts["held_out"][field] += counts["calibration"][field]
        counts["calibration"][field] = 0
    manifest["reviewer_time"] = reviewer_minutes(manifest)
    found = refused(tmp_path, rehash(manifest), key, spec)
    assert "counts" in found
    assert found <= {"counts", "empty_partition"}


# --- added after review: the answer key's content ----------------------------------------------------


def answer_removed(key):
    del key["answers"][next(iter(key["answers"]))]


def answer_for_a_dossier_case(key):
    key["answers"][RA] = copy.deepcopy(next(iter(key["answers"].values())))


def extra_key_in_an_answer(key):
    next(iter(key["answers"].values()))["gene"] = "QXA1"


def missing_key_in_an_answer(key):
    del next(iter(key["answers"].values()))["cohort"]


def answers_not_an_object(key):
    key["answers"] = sorted(key["answers"])


def wrong_protocol_version(key):
    key["protocol_version"] = 2


@pytest.mark.parametrize(
    "edit",
    [
        answer_removed,
        answer_for_a_dossier_case,
        extra_key_in_an_answer,
        missing_key_in_an_answer,
        answers_not_an_object,
        wrong_protocol_version,
    ],
)
def test_answer_key_content_is_checked(frozen, tmp_path, edit):
    """The key is edited and both hashes follow it, so only its content can be refused."""
    manifest, key, spec = frozen
    edit(key)
    found = refused(tmp_path, with_key(manifest, key), key, spec)
    assert "schema" in found
    assert not {"answer_key_hash", "manifest_hash"} & found


@pytest.mark.parametrize("field", ["diagnosis_id", "cohort"])
def test_01_answer_key_with_one_diagnosis_or_cohort_in_two_partitions(frozen, tmp_path, field):
    """The second path for `family_overlap`: the stored family ids are untouched and disjoint."""
    manifest, key, spec = frozen
    held = cases_of(manifest, "profile", "held_out")[0]["case_id"]
    development = cases_of(manifest, "profile", "development")[0]["case_id"]
    key["answers"][held][field] = key["answers"][development][field]
    assert refused(tmp_path, with_key(manifest, key), key, spec) == {"family_overlap"}


def held_out_case_sharing_its_answer(manifest: dict, key: dict) -> dict:
    """A held-out profile case outside the transfer audit whose diagnosis and cohort another
    held-out case has too, and whose papers no other case shares."""
    answers = key["answers"]
    held = cases_of(manifest, "profile", "held_out")
    for case in held:
        mine = answers[case["case_id"]]
        twins = [
            other
            for other in held
            if other is not case
            and answers[other["case_id"]]["diagnosis_id"] == mine["diagnosis_id"]
            and answers[other["case_id"]]["cohort"] == mine["cohort"]
        ]
        elsewhere = {s for c in manifest["cases"] if c is not case for s in c["study_ids"]}
        in_audit = case["case_id"] in manifest["transfer_audit_case_ids"]
        if twins and not in_audit and not elsewhere & set(case["study_ids"]):
            return case
    raise AssertionError("the small world has at least three held-out families of two such cases")


def test_01_case_moved_under_a_new_family_id_is_caught_through_the_answer_key(frozen, tmp_path):
    """One case of a held-out family gets a family id of its own and moves to development; counts
    follow. No stored family id and no study is in two partitions any more, but its diagnosis and
    its cohort are: one case of them stayed held-out."""
    manifest, key, spec = frozen
    case = held_out_case_sharing_its_answer(manifest, key)
    case.update(partition="development", family_ids=["pps:" + "0" * 16])
    recount_profile(manifest)
    for kind in ("family_ids", "study_ids"):
        seen = {}
        for row in cases_of(manifest, "profile"):
            for value in row[kind]:
                seen.setdefault(value, set()).add(row["partition"])
        assert all(len(partitions) == 1 for partitions in seen.values())
    assert refused(tmp_path, rehash(manifest), key, spec) == {"family_overlap"}


# --- added after review: stored rows no test broke ---------------------------------------------------


def dropped_row_twice(manifest):
    manifest["dropped"].insert(1, copy.deepcopy(manifest["dropped"][0]))


def dropped_count_of_zero(manifest):
    manifest["dropped"][0]["count"] = 0


def dropped_unknown_track(manifest):
    manifest["dropped"][0]["track"] = "trial"


@pytest.mark.parametrize(
    "edit", [dropped_row_twice, dropped_count_of_zero, dropped_unknown_track]
)
def test_dropped_rows_are_checked(frozen, tmp_path, edit):
    manifest, key, spec = frozen
    edit(manifest)
    assert "counts" in refused(tmp_path, rehash(manifest), key, spec)


@pytest.mark.parametrize(
    ("field", "value"), [("protocol_id", "gate-b-protocol-2"), ("protocol_version", 2)]
)
def test_manifest_identity_unlike_the_rules(frozen, tmp_path, field, value):
    manifest, key, spec = frozen
    assert manifest[field] == spec[field] != value
    manifest[field] = value
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)


@pytest.mark.parametrize("value", ["yesterday", "2026-13-40", "", 20261209, None])
def test_frozen_on_that_is_not_a_date(frozen, tmp_path, value):
    manifest, key, spec = frozen
    manifest["frozen_on"] = value
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)


def input_removed(inputs):
    del inputs[1]


def input_extra(inputs):
    inputs.append({**copy.deepcopy(inputs[1]), "name": "extra_source"})


def input_twice(inputs):
    inputs.insert(2, copy.deepcopy(inputs[1]))


def licence_changed(inputs):
    inputs[1]["licence"] = "CC0"


def licence_removed(inputs):
    del inputs[1]["licence"]


def location_changed(inputs):
    inputs[1]["location"] = "https://example.org/hp.json"


def location_removed(inputs):
    del inputs[1]["location"]


@pytest.mark.parametrize(
    "edit",
    [
        input_removed,
        input_extra,
        input_twice,
        licence_changed,
        licence_removed,
        location_changed,
        location_removed,
    ],
)
def test_input_must_equal_the_rules_input(frozen, tmp_path, edit):
    """The stored inputs are the rules' inputs, each once, equal once `bytes` is removed. The input
    edited is hpo_ontology: no case date and no Gate A file hangs on it."""
    manifest, key, spec = frozen
    assert manifest["inputs"][1]["name"] == "hpo_ontology"
    edit(manifest["inputs"])
    assert refused(tmp_path, rehash(manifest), key, spec) == {"input_pin"}


def test_16_no_annotator_role_at_all(frozen, tmp_path):
    """`all()` over no role is true; an empty role list is `schema`, whatever the stored flag."""
    manifest, key, _ = frozen
    spec = with_rules(manifest, lambda rules: rules["annotators"].update(roles=[]))
    assert manifest["promote_permitted"] is False
    assert "schema" in refused(tmp_path, manifest, key, spec)
    manifest["promote_permitted"] = True
    assert "schema" in refused(tmp_path, rehash(manifest), key, spec)
    assert "schema" in raised_codes(
        lambda: compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")
    )


def cutoff_not_a_date(rules):
    rules["cutoff"] = "next spring"


def unknown_cases_from(rules):
    rules["reviewer_time"]["lines"][0]["cases_from"] = "dossier.development"


def adjudication_of_no_line(rules):
    rules["reviewer_time"]["adjudication"]["of"] = ["no_such_line"]


@pytest.mark.parametrize("edit", [cutoff_not_a_date, unknown_cases_from, adjudication_of_no_line])
def test_spec_shape_is_checked(frozen, tmp_path, edit):
    """A spec the checks cannot read is refused as a ProtocolError, at load and at freeze, and never
    as a KeyError or a ValueError from inside a check."""
    manifest, key, _ = frozen
    spec = with_rules(manifest, edit)
    assert "schema" in refused(tmp_path, manifest, key, spec)
    with pytest.raises(ProtocolError):
        compute_freeze(spec, small_world(spec), frozen_on="2026-12-09")


# --- added after review: the guards (failure case 10) ------------------------------------------------


def test_10_cases_of_an_unknown_track(protocol):
    with pytest.raises(ProtocolError):
        protocol.cases("trial", purpose="development")


def test_10_returned_rows_and_answers_are_copies(protocol):
    stored_hash = manifest_hash(protocol.manifest)
    held = cases_of(protocol.manifest, "profile", "held_out")[0]["case_id"]
    for row in protocol.cases("profile", purpose="locked_evaluation"):
        row["partition"] = "development"
        row["family_ids"].append("pps:ffffffffffffffff")
    answers = protocol.answers([held], purpose="locked_evaluation")
    answer = copy.deepcopy(answers[held])
    answers[held]["diagnosis_id"] = "OMIM:999999"
    del answers[held]["cohort"]

    assert protocol.answers([held], purpose="locked_evaluation")[held] == answer
    rows = protocol.cases("profile", purpose="locked_evaluation")
    assert {row["partition"] for row in rows} == set(PARTITIONS)
    assert all(len(row["family_ids"]) == 1 for row in rows)
    development = protocol.cases("profile", purpose="development")
    assert all(row["partition"] == "development" for row in development)
    assert held not in {row["case_id"] for row in development}
    assert "purpose" in raised_codes(lambda: protocol.require_cases([held], purpose="development"))
    assert "purpose" in raised_codes(lambda: protocol.answers([held], purpose="development"))
    assert manifest_hash(protocol.manifest) == stored_hash == protocol.manifest["manifest_hash"]


# --- added after review: the mask (failure case 12) --------------------------------------------------


def test_12_onset_keeps_ids_and_durations_only():
    """The mask copies leaves: a label or a note beside a kept leaf does not ride along."""
    packet = {
        "id": CASE_ID,
        "subject": {
            "sex": "MALE",
            "timeAtLastEncounter": {
                "age": {"iso8601duration": "P4Y", "note": "seen at the QXA1 clinic"},
                "timestamp": "2020-01-01T00:00:00Z",
            },
        },
        "phenotypicFeatures": [
            {
                "type": {"id": "HP:0001250"},
                "onset": {
                    "ontologyClass": {"id": "HP:0003577", "label": "Congenital onset"},
                    "note": "as reported in PMID:1001",
                },
            },
            {
                "type": {"id": "HP:0000252"},
                "onset": {"gestationalAge": {"weeks": 30, "days": 2, "comment": "QXA1"}},
            },
            {
                "type": {"id": "HP:0001263"},
                "onset": {"age": {"iso8601duration": "P2Y"}},
                "excluded": False,
            },
        ],
    }
    view = mask_phenopacket(packet, protocol_id="gate-b-protocol", protocol_version=1)
    assert view["subject"] == {
        "sex": "MALE",
        "timeAtLastEncounter": {"age": {"iso8601duration": "P4Y"}},
    }
    assert view["phenotypicFeatures"] == [
        {"type": {"id": "HP:0001250"}, "onset": {"ontologyClass": {"id": "HP:0003577"}}},
        {"type": {"id": "HP:0000252"}, "onset": {"gestationalAge": {"weeks": 30, "days": 2}}},
        {"type": {"id": "HP:0001263"}, "onset": {"age": {"iso8601duration": "P2Y"}}, "excluded": False},
    ]
    assert mask_leaks(view, ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS) == []


def test_12_values_of_another_shape_are_withheld():
    """`type.id` and `sex` pass only as strings, `excluded` only as a bool, and a kept path that
    holds an object or a list where a leaf belongs passes nothing."""
    hidden = "Qxlabel syndrome 100001"
    packet = {
        "id": CASE_ID,
        "subject": {"sex": {"label": hidden}, "timeAtLastEncounter": hidden},
        "phenotypicFeatures": [
            {"type": {"id": {"label": hidden}}},
            {"type": {"id": "HP:0000252"}, "excluded": hidden, "onset": [hidden]},
            {
                "type": {"id": "HP:0001250"},
                "onset": {
                    "age": {"iso8601duration": {"text": hidden}},
                    "ontologyClass": {"id": [hidden]},
                    "gestationalAge": hidden,
                },
            },
        ],
    }
    view = mask_phenopacket(packet, protocol_id="gate-b-protocol", protocol_version=1)
    assert hidden not in json.dumps(view)
    assert not {"sex", "timeAtLastEncounter"} & set(view.get("subject", {}))
    for feature in view.get("phenotypicFeatures", []):
        assert isinstance(feature.get("excluded", False), bool)
        assert isinstance(feature.get("type", {}).get("id", ""), str)
    assert mask_leaks(view, ANSWER, case_id=CASE_ID, study_ids=STUDY_IDS) == []


NEUTRAL_CASE_ID = "individual_zz9_proband"  # carries no study id, unlike a real case id


def diagnosis_id_as_a_value(view):
    view["subject"]["note"] = "diagnosed with omim:100001"


def diagnosis_label_as_a_value(view):
    view["subject"]["note"] = "Qxlabel syndrome 100001"


def cohort_as_a_value(view):
    view["subject"]["note"] = "QXA1"


def case_id_as_a_value(view):
    view["subject"]["note"] = f"see {NEUTRAL_CASE_ID}"


def study_id_as_a_value(view):
    view["phenotypicFeatures"][0]["reference"] = "PMID:1001"


def study_id_in_its_case_id_form(view):
    view["phenotypicFeatures"][0]["reference"] = "PMID_1001_figure_2"


def diagnosis_id_as_a_key(view):
    view["phenotypicFeatures"][0]["OMIM:100001"] = True


def cohort_as_a_key(view):
    view["QXA1"] = {"sex": "FEMALE"}


@pytest.mark.parametrize(
    "put_back",
    [
        diagnosis_id_as_a_value,
        diagnosis_label_as_a_value,
        cohort_as_a_value,
        case_id_as_a_value,
        study_id_as_a_value,
        study_id_in_its_case_id_form,
        diagnosis_id_as_a_key,
        cohort_as_a_key,
    ],
)
def test_12_mask_leaks_finds_each_needle_alone(put_back):
    """One needle per view and no other present, so each comparison is seen to work by itself."""
    view = masked()
    assert mask_leaks(view, ANSWER, case_id=NEUTRAL_CASE_ID, study_ids=STUDY_IDS) == []
    put_back(view)
    leaks = mask_leaks(view, ANSWER, case_id=NEUTRAL_CASE_ID, study_ids=STUDY_IDS)
    assert len(leaks) == 1


def view_of(features: list[dict], subject: dict | None = None) -> dict:
    packet = {"id": CASE_ID, "subject": subject or {}, "phenotypicFeatures": features}
    return mask_phenopacket(packet, protocol_id="gate-b-protocol", protocol_version=1)


def kept_type_ids(view: dict) -> list[str]:
    return [f["type"]["id"] for f in view.get("phenotypicFeatures", []) if "id" in f.get("type", {})]


SEIZURE = {"id": "HP:0001250"}


def test_12_kept_values_must_look_like_what_they_are():
    """A kept field passes only a value of its own kind, so free text or a disease id cannot ride
    in it: an HPO id is `HP:` + seven digits, a duration is ISO 8601, weeks and days are
    non-negative integers, sex is one of the four phenopacket values."""
    # type.id: a disease id and a short HPO id are withheld; the well-formed one passes.
    view = view_of([{"type": {"id": "OMIM:154700"}}, {"type": {"id": "HP:12"}}, {"type": SEIZURE}])
    assert kept_type_ids(view) == ["HP:0001250"]
    assert "OMIM" not in json.dumps(view) and '"HP:12"' not in json.dumps(view)

    # sex: free text is withheld; each of the four values passes.
    view = view_of([{"type": SEIZURE}], {"sex": "male, with Marfan syndrome"})
    assert "sex" not in view.get("subject", {})
    assert "Marfan" not in json.dumps(view)
    for sex in ("UNKNOWN_SEX", "FEMALE", "MALE", "OTHER_SEX"):
        assert view_of([{"type": SEIZURE}], {"sex": sex})["subject"] == {"sex": sex}

    # A duration, in onset and in timeAtLastEncounter alike.
    free_text = {"age": {"iso8601duration": "about three years (see PMID:1)"}}
    view = view_of([{"type": SEIZURE, "onset": free_text}], {"timeAtLastEncounter": free_text})
    assert kept_type_ids(view) == ["HP:0001250"]
    assert "iso8601duration" not in json.dumps(view) and "PMID" not in json.dumps(view)
    duration = {"age": {"iso8601duration": "P3Y6M"}}
    view = view_of([{"type": SEIZURE, "onset": duration}], {"timeAtLastEncounter": duration})
    assert view["phenotypicFeatures"] == [{"type": SEIZURE, "onset": duration}]
    assert view["subject"] == {"timeAtLastEncounter": duration}

    # An onset given as a term: a disease id is withheld, an HPO id passes.
    view = view_of([{"type": SEIZURE, "onset": {"ontologyClass": {"id": "OMIM:154700"}}}])
    assert kept_type_ids(view) == ["HP:0001250"]
    assert "OMIM" not in json.dumps(view)
    congenital = {"ontologyClass": {"id": "HP:0003577"}}
    view = view_of([{"type": SEIZURE, "onset": congenital}], {"timeAtLastEncounter": congenital})
    assert view["phenotypicFeatures"] == [{"type": SEIZURE, "onset": congenital}]
    assert view["subject"] == {"timeAtLastEncounter": congenital}

    # Weeks and days: a negative number and a bool are withheld, key and all; the other leaf stays.
    for weeks in (-1, True):
        onset = {"gestationalAge": {"weeks": weeks, "days": 0}}
        view = view_of([{"type": SEIZURE, "onset": onset}])
        assert view["phenotypicFeatures"] == [
            {"type": SEIZURE, "onset": {"gestationalAge": {"days": 0}}}
        ]
    onset = {"gestationalAge": {"weeks": 30, "days": False}}
    view = view_of([{"type": SEIZURE, "onset": onset}])
    assert view["phenotypicFeatures"] == [
        {"type": SEIZURE, "onset": {"gestationalAge": {"weeks": 30}}}
    ]
