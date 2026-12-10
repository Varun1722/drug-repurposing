"""013p: the small hand-built spec and world the Gate B tests share, and the stored-side edits.

Written from the contract only (slice 013, section 013p); the implementation was not read.

The small spec is the real spec file with its sizes shrunk. Its constants agree with each other and
with the world below (otherwise a valid fixture trips `floor_unreachable` or
`threshold_unreachable`):
- 20 profile families: floor(0.4 * 20) = 8 held-out, floor(0.2 * 20) = 4 calibration, 8 development.
  Every family keeps at least two cases, so 8 >= error_gate_families_min (4) and
  promotion.families_min (2).
- z = NormalDist().inv_cdf(0.975), z^2 = 3.8415: 3.8415 / (4 + 3.8415) = 0.4899 <= 0.5, for both
  error_gate_families_min 4 and claims_min 4.
- Audit slots: 2 held-out dossier cases x 10 reviewer slots = 20 and 2 transfer-audit cases x 5
  borrowed-drug slots = 10, both >= claims_min 4.
- 2 held-out dossier cases, each its own family, >= promotion.families_min 2 (exactly at the floor).
- Reviewer time: 2x2x1x30 = 120, 2x1x2x45 = 180, 2x2x1x15 = 60, 1x2x2x30 = 120, 1x1x2x45 = 90,
  adjudication round(0.2 x (120 + 180 + 60)) = 72, total 642 minutes.
"""

import copy
import hashlib
import json
import tempfile
from pathlib import Path

import pytest

from stage1.benchmark_lock import manifest_hash, spec_hash
from stage1.gate_b_freeze import Disease, Packet, World, compute_freeze
from stage1.gate_b_protocol import ProtocolError, check_protocol, load_protocol

REAL_SPEC_PATH = Path(__file__).resolve().parents[1] / "gate_b" / "protocol_spec.v1.json"
FROZEN_ON = "2026-12-09"

PROFILE_FAMILIES = 20
PROFILE_HELD_OUT_FAMILIES = 8
PROFILE_CALIBRATION_FAMILIES = 4
SMALL_TOTAL_MINUTES = 642
SMALL_ADJUDICATION_MINUTES = 72
SMALL_LINE_MINUTES = {
    "dossier_arm_reviews": (2, 120),
    "dossier_reference_annotation": (2, 180),
    "profile_transfer_audit": (2, 60),
    "calibration_pilot_reviews": (1, 120),
    "calibration_pilot_reference": (1, 90),
}


def real_spec() -> dict:
    return json.loads(REAL_SPEC_PATH.read_text(encoding="utf-8"))


def small_spec() -> dict:
    spec = copy.deepcopy(real_spec())
    spec["tracks"]["profile"]["selection"]["transfer_audit_cases"] = 2
    spec["tracks"]["dossier"]["selection"].update(
        held_out_cases=2, calibration_cases=1, family_ids_max=3
    )
    spec["thresholds"].update(acceptable_error_upper=0.5, claims_min=4, error_gate_families_min=4)
    spec["thresholds"]["promotion"]["families_min"] = 2
    return spec


def seeded(seed: int, key: str) -> str:
    """The contract's order: ascending sha256("<seed>:<key>")."""
    return hashlib.sha256(f"{seed}:{key}".encode()).hexdigest()


# --- profile world: 49 packets in 20 families -------------------------------------------------

UNANNOTATED = frozenset({"OMIM:400009", "OMIM:500002"})


def packet(name: str, cohort: str, disease: str, pmids: tuple[str, ...], observed: int = 3):
    number = disease.split(":")[1]
    return Packet(
        case_id=f"PMID_{pmids[0].split(':')[1]}_individual_{name}",
        cohort=cohort,
        disease_id=disease,
        disease_label=f"Qxlabel syndrome {number}",
        pmids=pmids,
        observed_terms=observed,
    )


# Family A: two cohorts and two diseases joined only by PMID:1001.
A1 = packet("a1", "QXA1", "OMIM:100001", ("PMID:1001",))
A2 = packet("a2", "QXA2", "OMIM:100002", ("PMID:1001", "PMID:1002"))
# Family B: two cohorts and two papers joined only by the disease id.
B1 = packet("b1", "QXB1", "OMIM:200001", ("PMID:2001",))
B2 = packet("b2", "QXB2", "OMIM:200001", ("PMID:2002",))
# Family C: one cohort, seven eligible cases (cap 5 keeps five, two are over the cap) and one case
# with no observed finding, which leaves before the cap is applied.
C_ELIGIBLE = [
    packet(f"c{i}", "QXC", "OMIM:300001", ("PMID:3001" if i <= 3 else "PMID:3002",))
    for i in range(1, 8)
]
C_NO_FEATURE = packet("c8", "QXC", "OMIM:300001", ("PMID:3002",), observed=0)
# Family D: cohorts QXD1 and QXD2 are joined only by D_BRIDGE (cohort QXD1, PMID:4002), which has no
# observed finding and leaves; components are found over all packets, so D1 and D2 stay one family.
D1 = packet("d1", "QXD1", "OMIM:400001", ("PMID:4001",))
D2 = packet("d2", "QXD2", "OMIM:400002", ("PMID:4002",))
D_BRIDGE = packet("d3", "QXD1", "OMIM:400003", ("PMID:4003", "PMID:4002"), observed=0)
# No observed finding and an unannotated diagnosis: the first reason is no_observed_feature.
D_BOTH_REASONS = packet("d4", "QXD1", "OMIM:400009", ("PMID:4004",), observed=0)
# Family E: two kept cases and one whose diagnosis has no annotation.
E1 = packet("e1", "QXE", "OMIM:500001", ("PMID:5001",))
E2 = packet("e2", "QXE", "OMIM:500001", ("PMID:5002",))
E_UNANNOTATED = packet("e3", "QXE", "OMIM:500002", ("PMID:5003",))
# Families 6 to 20: one cohort, one disease, two cases with a paper each.
PLAIN = [
    packet(f"p{i:02d}{letter}", f"QXP{i:02d}", f"OMIM:9000{i:02d}", (f"PMID:90{i:02d}{n}",))
    for i in range(6, 21)
    for n, letter in ((1, "a"), (2, "b"))
]

PACKETS = [A1, A2, B1, B2, *C_ELIGIBLE, C_NO_FEATURE, D1, D2, D_BRIDGE, D_BOTH_REASONS]
PACKETS += [E1, E2, E_UNANNOTATED, *PLAIN]
PROFILE_DROPPED = {
    "no_observed_feature": 3,  # c8, d3, d4
    "diagnosis_not_in_annotations": 1,  # e3
    "over_family_cap": 2,  # two of c1..c7
}
PROFILE_KEPT = 43  # 49 packets - 6 dropped

# The annotation cites a case's own paper for a1 and for the first case of each plain family.
ANNOTATION_PMIDS = {p.disease_id: frozenset() for p in PACKETS if p.disease_id not in UNANNOTATED}
ANNOTATION_PMIDS["OMIM:100001"] = frozenset({"PMID:1001"})
ANNOTATION_PMIDS["OMIM:100002"] = frozenset({"PMID:7777"})
for _plain in PLAIN[::2]:
    ANNOTATION_PMIDS[_plain.disease_id] = frozenset(_plain.pmids)
CITING_CASE_IDS = frozenset({A1.case_id} | {p.case_id for p in PLAIN[::2]})

# --- dossier world: 20 diseases in the universe -----------------------------------------------

RA = "MONDO:0008383"  # the demonstration case the spec names
DEV_NO_NODE = "MONDO:0000102"
DEV_OUTSIDE = "MONDO:0000103"  # a development disease outside the universe: still a case
EV_IN = "MONDO:0000201"
EV_MISSING = "MONDO:0000202"  # a Gate A evaluation disease absent from world.diseases
EV_NO_NODE = "MONDO:0000203"  # Gate A evaluation and no node: no_primekg_node comes first
NO_NODE = "MONDO:0000501"
ONE_STEP = "MONDO:0000502"  # one disease_disease step from EV_IN
SHARED_PARENT = "MONDO:0000503"  # shares parent 290 with EV_IN
BOTH = "MONDO:0000504"  # one step from EV_IN and from RA: Gate A comes first
DEV_PARENT = "MONDO:0000505"  # shares parent 190 with RA; also no known drug
DEV_STEP = "MONDO:0000506"  # one step from DEV_OUTSIDE
BROAD = "MONDO:0000507"  # 4 family ids against family_ids_max 3; also no known drug
NO_DRUG_1 = "MONDO:0000508"
NO_DRUG_2 = "MONDO:0000509"
S1 = "MONDO:0000402"  # S1 and S2 share parent 490: the first walked is drawn, the other
S2 = "MONDO:0000403"  # is related_to_selected
K = [f"MONDO:00003{i:02d}" for i in range(1, 6)]  # five unrelated acceptable diseases
# Shares parent 393 with K3 and with nothing else. Its id is chosen so the seed walks it after K3.
RELATED_TO_NOT_DRAWN = "MONDO:0000456"
OUTSIDE = "MONDO:0000601"  # not in the universe, not development: in no count

GATE_A_EVALUATION = frozenset({EV_IN, EV_MISSING, EV_NO_NODE})
GATE_A_DEVELOPMENT = frozenset({RA, DEV_NO_NODE, DEV_OUTSIDE})
GATE_A_FAMILY_NODES = {"primekg:201", "primekg:290", "primekg:502", "primekg:504"}
ACCEPTABLE = [S1, S2, *K, RELATED_TO_NOT_DRAWN]
# Seed 20261209 walks them S2, K4, K5, S1, K2, K1, K3, RELATED_TO_NOT_DRAWN (checked by
# test_dossier_walk_order_is_the_hand_computed_one), so S2 and K4 are held-out, K5 is calibration,
# S1 is related_to_selected (to the drawn S2), K2, K1, K3 are accepted and not_drawn, and
# RELATED_TO_NOT_DRAWN is related_to_selected through K3, an accepted disease that was not drawn.
DOSSIER_HELD_OUT = {S2, K[3]}
DOSSIER_CALIBRATION = {K[4]}
DOSSIER_WALK = [S2, K[3], K[4], S1, K[1], K[0], K[2], RELATED_TO_NOT_DRAWN]
DOSSIER_DROPPED = {
    "no_primekg_node": 2,  # NO_NODE, EV_NO_NODE
    "gate_a_evaluation_disease": 1,  # EV_IN
    "related_to_gate_a_evaluation": 3,  # ONE_STEP, SHARED_PARENT, BOTH
    "related_to_development": 2,  # DEV_PARENT, DEV_STEP
    "family_too_broad": 1,  # BROAD
    "no_known_drug": 2,  # NO_DRUG_1, NO_DRUG_2
    "related_to_selected": 2,  # S1, RELATED_TO_NOT_DRAWN
    "not_drawn": 3,  # K2, K1, K3
}
UNIVERSE = 21  # in-universe diseases: RA, DEV_NO_NODE, the 16 dropped and the 3 drawn
DOSSIER_CASES_IN_UNIVERSE = 5  # RA, DEV_NO_NODE, S2, K4, K5 (DEV_OUTSIDE is the sixth case)


def disease(mondo_id, node_id, neighbours=(), *, in_universe=True, known_drug=True):
    return Disease(
        mondo_id=mondo_id,
        node_id=node_id,
        neighbour_node_ids=tuple(neighbours),
        in_universe=in_universe,
        known_drug=known_drug,
    )


DISEASES = [
    disease(RA, "101", ("190", "504")),
    disease(DEV_NO_NODE, None),
    disease(DEV_OUTSIDE, "103", ("506",), in_universe=False),
    disease(EV_IN, "201", ("290", "502", "504")),
    disease(EV_NO_NODE, None),
    disease(NO_NODE, None, known_drug=False),
    disease(ONE_STEP, "502", ("201",)),
    disease(SHARED_PARENT, "503", ("290",)),
    disease(BOTH, "504", ("201", "101")),
    disease(DEV_PARENT, "505", ("190",), known_drug=False),
    disease(DEV_STEP, "506", ("103",)),
    disease(BROAD, "507", ("571", "572", "573"), known_drug=False),
    disease(NO_DRUG_1, "508", ("580",), known_drug=False),
    disease(NO_DRUG_2, "509", known_drug=False),
    disease(S1, "402", ("490",)),
    disease(S2, "403", ("490",)),
    *[disease(mondo_id, f"30{i}", (f"39{i}",)) for i, mondo_id in enumerate(K, start=1)],
    disease(RELATED_TO_NOT_DRAWN, "456", ("393",)),
    disease(OUTSIDE, "601", in_universe=False),
]


def gate_a_files(spec: dict) -> list[dict]:
    """One row per Gate A input of the spec, named as the input and carrying its pin: the check
    compares each row's sha256 with the pin of the manifest input of that name."""
    return [
        {"name": item["name"], "sha256": item["pin"]["value"]}
        for item in spec["inputs"]
        if item["name"].startswith("gate_a_")
    ]


def small_world(spec: dict, *, packets=None, diseases=None) -> World:
    return World(
        packets=list(PACKETS if packets is None else packets),
        diseases=list(DISEASES if diseases is None else diseases),
        gate_a_evaluation_mondo_ids=GATE_A_EVALUATION,
        gate_a_development_mondo_ids=GATE_A_DEVELOPMENT,
        gate_a_files=gate_a_files(spec),
        inputs=[{**copy.deepcopy(item), "bytes": 1_000} for item in spec["inputs"]],
        annotated_disease_ids=frozenset(ANNOTATION_PMIDS),
        annotation_pmids_by_disease=dict(ANNOTATION_PMIDS),
    )


def freeze(spec: dict | None = None, world: World | None = None) -> tuple[dict, dict, dict]:
    """(manifest, answer key, spec) from `compute_freeze` on the small spec and world."""
    spec = small_spec() if spec is None else spec
    world = small_world(spec) if world is None else world
    manifest, answer_key = compute_freeze(copy.deepcopy(spec), world, frozen_on=FROZEN_ON)
    return manifest, answer_key, spec


# --- reading a manifest -----------------------------------------------------------------------


def codes(violations: list[str]) -> set[str]:
    return {violation.split(":")[0] for violation in violations}


def cases_of(manifest: dict, track: str, partition: str | None = None) -> list[dict]:
    return [
        case
        for case in manifest["cases"]
        if case["track"] == track and partition in (None, case["partition"])
    ]


def case_by_id(manifest: dict, case_id: str) -> dict:
    (case,) = [case for case in manifest["cases"] if case["case_id"] == case_id]
    return case


# --- stored-side edits ------------------------------------------------------------------------


def rehash(manifest: dict) -> dict:
    """After one edit: `manifest_hash` recomputed and nothing else, so the rule under test trips."""
    manifest["manifest_hash"] = manifest_hash(manifest)
    return manifest


def with_rules(manifest: dict, edit) -> dict:
    """Edits `rules` as a new spec would: `spec_hash` and `manifest_hash` follow, and the edited
    spec is returned to pass as `spec`, so neither hash check trips."""
    edit(manifest["rules"])
    manifest["spec_hash"] = spec_hash(manifest["rules"])
    rehash(manifest)
    return copy.deepcopy(manifest["rules"])


def add_cases(manifest: dict, rows: list[dict]) -> None:
    """Adds rows and keeps each track's block sorted by case_id, in the stored track order."""
    tracks = list(dict.fromkeys(case["track"] for case in manifest["cases"]))
    manifest["cases"] = sorted(
        manifest["cases"] + rows, key=lambda case: (tracks.index(case["track"]), case["case_id"])
    )


def recount_profile(manifest: dict) -> dict:
    """`counts.profile` recomputed from the stored rows after an edit that moves or relabels profile
    cases: cases, distinct family ids and distinct study ids of each partition."""
    for partition, row in manifest["counts"]["profile"].items():
        cases = cases_of(manifest, "profile", partition)
        row["cases"] = len(cases)
        row["families"] = len({family_id for case in cases for family_id in case["family_ids"]})
        row["studies"] = len({study_id for case in cases for study_id in case["study_ids"]})
    return manifest


def with_key(manifest: dict, answer_key: dict) -> dict:
    """An edited answer key that the manifest's two hashes follow, so only its content can trip."""
    manifest["answer_key_sha256"] = hashlib.sha256(key_bytes(answer_key)).hexdigest()
    return rehash(manifest)


def key_bytes(answer_key: dict) -> bytes:
    """The contract's answer-key file bytes, written out here and not taken from the code."""
    return (json.dumps(answer_key, indent=2, sort_keys=True) + "\n").encode("utf-8")


def write_files(tmp_path: Path, manifest: dict, answer_key: dict, spec: dict) -> dict:
    """The three files in a fresh folder under tmp_path, as `load_protocol` keyword arguments."""
    folder = Path(tempfile.mkdtemp(dir=tmp_path))
    paths = {
        "manifest_path": folder / "protocol_manifest.v1.json",
        "answer_key_path": folder / "answer_key.v1.json",
        "spec_path": folder / "protocol_spec.v1.json",
    }
    paths["manifest_path"].write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    paths["answer_key_path"].write_bytes(key_bytes(answer_key))
    paths["spec_path"].write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")
    return paths


def refused(tmp_path: Path, manifest: dict, answer_key: dict, spec: dict) -> set[str]:
    """The pair check: the codes `check_protocol` names, which `load_protocol` must also raise."""
    report = check_protocol(manifest, answer_key=key_bytes(answer_key), spec=spec)
    with pytest.raises(ProtocolError) as error:
        load_protocol(**write_files(tmp_path, manifest, answer_key, spec))
    assert codes(error.value.violations) == codes(report.violations)
    return codes(report.violations)


def raised_codes(call) -> set[str]:
    """The codes of the ProtocolError `call` must raise; `str()` shows the violations too."""
    with pytest.raises(ProtocolError) as error:
        call()
    for violation in error.value.violations:
        assert violation in str(error.value)
    return codes(error.value.violations)


# --- 013q: protocol v2 on the same small world ------------------------------------------------
#
# The small v2 spec is the real v2 spec shrunk as the v1 one is, with 2 appended held-out dossier
# diseases and, per MedFact component (5), 3 exam rows + 1 control, 2 spent-pilot rows, and 1 pilot
# row + 1 control. The seed is v1's, so the profile split and the dossier walk are v1's: after S2,
# K4 (held-out) and K5 (calibration) the walk meets S1 (related to S2), then K2 and K1, the two
# appended, then K3, the one disease still `not_drawn`.

REAL_SPEC_V2_PATH = REAL_SPEC_PATH.with_name("protocol_spec.v2.json")
DOSSIER_APPENDED = [K[1], K[0]]  # K2, K1: the next accepted after K5 in seeded order
DOSSIER_HELD_OUT_V2 = DOSSIER_HELD_OUT | set(DOSSIER_APPENDED)
QUALIFICATION_ITEMS = 3  # per component
SPENT_PILOT_ITEMS = 2  # per component
PILOT_ITEMS = 1  # per component
CONTROLS = 1  # exam controls per component
PILOT_CONTROLS = 1  # pilot controls per component
# Each line cases x arms x items_per_case x models, the cases from the small v2 manifest:
# (3 + 1) x 5 = 20 qualification items, 2 x 5 = 10 spent-pilot items, (1 + 1) x 5 = 10 pilot
# items, 4 held-out and 1 calibration dossier cases, 2 transfer-audit cases.
SMALL_JUDGE_LINES = [
    ("qualification", "judges.qualification", 20, 1, 1, 2, 40),
    ("prompt_pilot_medfact_1", "judges.spent_pilot", 10, 1, 1, 2, 20),
    ("prompt_pilot_medfact", "judges.pilot", 10, 1, 1, 2, 20),
    ("d1_claims", "dossier.held_out", 4, 1, 20, 2, 160),
    ("p3_transfer", "profile.transfer_audit", 2, 2, 5, 2, 40),
    ("d2_reference", "dossier.held_out", 4, 1, 10, 2, 80),
    ("d2_review", "dossier.held_out", 4, 2, 1, 1, 8),
    ("calibration_pilot_claims", "dossier.calibration", 1, 1, 20, 2, 40),
    ("calibration_pilot_reference", "dossier.calibration", 1, 1, 10, 2, 20),
    ("calibration_pilot_review", "dossier.calibration", 1, 2, 1, 1, 2),
]
SMALL_JUDGE_TOTAL = 430


def real_spec_v2() -> dict:
    return json.loads(REAL_SPEC_V2_PATH.read_text(encoding="utf-8"))


def small_spec_v2(predecessor: dict) -> dict:
    spec = copy.deepcopy(real_spec_v2())
    spec["tracks"]["profile"]["selection"]["transfer_audit_cases"] = 2
    spec["tracks"]["dossier"]["selection"].update(
        held_out_cases=2, calibration_cases=1, held_out_appended=2, family_ids_max=3
    )
    spec["thresholds"].update(acceptable_error_upper=0.5, claims_min=4, error_gate_families_min=4)
    spec["thresholds"]["promotion"]["families_min"] = 2
    spec["judges"]["qualification"].update(
        items_per_component=QUALIFICATION_ITEMS, pilot_items_per_component=PILOT_ITEMS
    )
    spec["judges"]["qualification"]["spent_pilot"]["items_per_component"] = SPENT_PILOT_ITEMS
    spec["judges"]["qualification"]["controls"].update(
        per_component=CONTROLS, pilot_per_component=PILOT_CONTROLS
    )
    # The small v2 supersedes the small v1 (the check does not read it; kept truthful).
    spec["supersedes"]["manifest_hash"] = predecessor["manifest_hash"]
    return spec


def freeze_v2(world: World | None = None) -> tuple[dict, dict, dict, dict]:
    """(manifest, answer key, spec, predecessor): the small v1 freeze is the predecessor of a v2
    freeze on `world` (the small world by default)."""
    predecessor, _, _ = freeze()
    spec = small_spec_v2(predecessor)
    world = small_world(spec) if world is None else world
    manifest, answer_key = compute_freeze(
        copy.deepcopy(spec), world, frozen_on=FROZEN_ON, predecessor=copy.deepcopy(predecessor)
    )
    return manifest, answer_key, spec, predecessor


def recount_dossier(manifest: dict) -> dict:
    """`counts.dossier` recomputed after an edit: families are the connected components of a
    partition's cases joined by a shared family id."""
    for partition, row in manifest["counts"]["dossier"].items():
        cases = cases_of(manifest, "dossier", partition)
        groups: list[set[str]] = []
        for case in cases:
            ids = set(case["family_ids"])
            joined = [group for group in groups if group & ids]
            groups = [group for group in groups if not group & ids]
            groups.append(ids.union(*joined))
        row["cases"] = len(cases)
        row["families"] = len(groups)
        row["studies"] = len({study_id for case in cases for study_id in case["study_ids"]})
    return manifest


def write_files_v2(
    tmp_path: Path, manifest: dict, answer_key: dict, spec: dict, predecessor: dict
) -> dict:
    """The v2 files and the v1 predecessor manifest in a fresh folder, as `load_protocol` keyword
    arguments."""
    folder = Path(tempfile.mkdtemp(dir=tmp_path))
    paths = {
        "manifest_path": folder / "protocol_manifest.v2.json",
        "answer_key_path": folder / "answer_key.v2.json",
        "spec_path": folder / "protocol_spec.v2.json",
        "predecessor_path": folder / "protocol_manifest.v1.json",
    }
    paths["manifest_path"].write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    paths["answer_key_path"].write_bytes(key_bytes(answer_key))
    paths["spec_path"].write_text(json.dumps(spec, indent=2) + "\n", encoding="utf-8")
    paths["predecessor_path"].write_text(json.dumps(predecessor, indent=2) + "\n", encoding="utf-8")
    return paths


def refused_v2(
    tmp_path: Path, manifest: dict, answer_key: dict, spec: dict, predecessor: dict
) -> set[str]:
    """The v2 pair check: the codes `check_protocol` names, which `load_protocol` must also raise."""
    report = check_protocol(
        manifest, answer_key=key_bytes(answer_key), spec=spec, predecessor=predecessor
    )
    with pytest.raises(ProtocolError) as error:
        load_protocol(**write_files_v2(tmp_path, manifest, answer_key, spec, predecessor))
    assert codes(error.value.violations) == codes(report.violations)
    return codes(report.violations)


# --- 013r: protocol v3 on the same small world ------------------------------------------------
#
# The small v3 spec is the real v3 spec shrunk as the v2 one is. It draws the small v2 cases again
# (same seed, same counts, 2 appended diseases carried over) and appends none. One judge, so the
# judge budget is 4 held-out cases x (20 + 10 + 2) + 2 audit cases x 10 + 1 calibration case x
# (20 + 10 + 2) = 128 + 20 + 32 = 180.

REAL_SPEC_V3_PATH = REAL_SPEC_PATH.with_name("protocol_spec.v3.json")
SMALL_JUDGE_LINES_V3 = [
    ("d1_claims", "dossier.held_out", 4, 1, 20, 1, 80),
    ("p3_transfer", "profile.transfer_audit", 2, 2, 5, 1, 20),
    ("d2_reference", "dossier.held_out", 4, 1, 10, 1, 40),
    ("d2_review", "dossier.held_out", 4, 2, 1, 1, 8),
    ("calibration_pilot_claims", "dossier.calibration", 1, 1, 20, 1, 20),
    ("calibration_pilot_reference", "dossier.calibration", 1, 1, 10, 1, 10),
    ("calibration_pilot_review", "dossier.calibration", 1, 2, 1, 1, 2),
]
SMALL_JUDGE_TOTAL_V3 = 180


def real_spec_v3() -> dict:
    return json.loads(REAL_SPEC_V3_PATH.read_text(encoding="utf-8"))


def small_spec_v3(predecessor: dict) -> dict:
    """The real v3 spec shrunk; `predecessor` is the small v2 manifest it supersedes."""
    spec = copy.deepcopy(real_spec_v3())
    spec["tracks"]["profile"]["selection"]["transfer_audit_cases"] = 2
    spec["tracks"]["dossier"]["selection"].update(
        held_out_cases=2, calibration_cases=1, held_out_appended=2, family_ids_max=3
    )
    spec["thresholds"].update(acceptable_error_upper=0.5, claims_min=4, error_gate_families_min=4)
    spec["thresholds"]["promotion"]["families_min"] = 2
    spec["supersedes"]["manifest_hash"] = predecessor["manifest_hash"]
    return spec


def freeze_v3(world: World | None = None) -> tuple[dict, dict, dict, dict]:
    """(manifest, answer key, spec, predecessor): the small v2 freeze is the predecessor of a v3
    freeze on `world` (the small world by default)."""
    predecessor, _, _, _ = freeze_v2()
    spec = small_spec_v3(predecessor)
    world = small_world(spec) if world is None else world
    manifest, answer_key = compute_freeze(
        copy.deepcopy(spec), world, frozen_on=FROZEN_ON, predecessor=copy.deepcopy(predecessor)
    )
    return manifest, answer_key, spec, predecessor


def refused_v3(
    tmp_path: Path, manifest: dict, answer_key: dict, spec: dict, predecessor: dict
) -> set[str]:
    """The v3 pair check (file names do not matter to the loader): the codes `check_protocol` names, which `load_protocol` must also raise."""
    report = check_protocol(
        manifest, answer_key=key_bytes(answer_key), spec=spec, predecessor=predecessor
    )
    with pytest.raises(ProtocolError) as error:
        load_protocol(**write_files_v2(tmp_path, manifest, answer_key, spec, predecessor))
    assert codes(error.value.violations) == codes(report.violations)
    return codes(report.violations)
