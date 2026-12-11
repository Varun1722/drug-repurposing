"""010c3: the 007c case selector's Gate B guard (stage1.profile_select) and the recorded selection report.

Written from the contract (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c,
"Analogue transfer", D7, Amendments 5 and 6) and the 010c3 brief, by an independent author who did not read the
implementation; the public surface (guard_blocked_ids, guard_refuses, select_case and its return keys) came from the
main session. The guard must match the TypeScript guard (heisenberg/lib/gate-b-guard.ts, Amendment 5): a calibration
or held-out dossier case's MONDO id, any of its family ids, and any MONDO id that is a member of a family node.
"""

import json
from pathlib import Path

import pytest

from stage1 import profile_select as ps

STAGE1 = Path(__file__).resolve().parents[1]
REPO = STAGE1.parents[1]
RECORDED = REPO / "heisenberg" / "lib" / "recorded"
REPORT = json.loads((RECORDED / "profile-selection.010c.json").read_text(encoding="utf-8"))
EXTRACT = json.loads((RECORDED / "gate-b-v3-blocked.json").read_text(encoding="utf-8"))
V3_MANIFEST = STAGE1 / "gate_b" / "protocol_manifest.v3.json"
RAW_ZIP = STAGE1 / "gate_b" / "raw" / "all_phenopackets.zip"
FIRST_PICK = "PMID_34612517_F2_II_2"
PICK = "PMID_30658709_patient"


def _case(case_id: str, partition: str, family_ids: list[str], track: str = "dossier") -> dict:
    return {"case_id": case_id, "track": track, "partition": partition, "family_ids": family_ids}


# A synthetic manifest: one held-out case on a merged node, one calibration case on a single node, a development
# dossier case and a held-out profile case (neither is blocked).
SYNTHETIC = {
    "cases": [
        _case("MONDO:0000468", "held_out", ["primekg:465", "primekg:467_468"]),
        _case("MONDO:0000440", "calibration", ["primekg:440"]),
        _case("MONDO:0008383", "development", ["primekg:8383"]),
        _case("PMID_1_proband", "held_out", ["primekg:9999"], track="profile"),
    ]
}


def _group(group_id: str, basis: str, members: list[str]) -> dict:
    return {"group_id": group_id, "basis": basis, "member_mondo_ids": members}


def _members(family_id: str) -> set[str]:
    # The member rule written out here: "primekg:467_468" holds MONDO:0000467 and MONDO:0000468.
    node = family_id.removeprefix("primekg:")
    return {f"MONDO:{int(part):07d}" for part in node.split("_") if part.isdigit()}


def test_blocked_ids_hold_case_ids_family_ids_and_family_members():
    blocked = ps.guard_blocked_ids(SYNTHETIC)
    assert blocked == {
        "MONDO:0000468",
        "primekg:465",
        "primekg:467_468",
        "MONDO:0000465",
        "MONDO:0000467",
        "MONDO:0000440",
        "primekg:440",
    }


def test_development_and_profile_cases_are_not_blocked():
    blocked = ps.guard_blocked_ids(SYNTHETIC)
    for absent in ("MONDO:0008383", "primekg:8383", "PMID_1_proband", "primekg:9999", "MONDO:0009999"):
        assert absent not in blocked


def test_guard_refuses_a_blocked_donor_by_id_by_member_and_by_node():
    blocked = ps.guard_blocked_ids(SYNTHETIC)
    single = _group("MONDO:0001234", "mondo_id", ["MONDO:0001234"])
    # the held-out case's own id
    assert ps.guard_refuses("MONDO:0000468", _group("MONDO:0000468", "mondo_id", ["MONDO:0000468"]), blocked)
    # a member of a merged family node, on a group of its own (Amendment 5: a single-member node passes a group check)
    assert ps.guard_refuses("MONDO:0000467", _group("MONDO:0000467", "mondo_id", ["MONDO:0000467"]), blocked)
    # a calibration family's single node, by group id
    assert ps.guard_refuses("MONDO:0001234", _group("440", "primekg_node", ["MONDO:0001234"]), blocked)
    # the merged node itself, by group id, its listed members not blocked
    assert ps.guard_refuses("MONDO:0001234", _group("467_468", "primekg_node", ["MONDO:0001234"]), blocked)
    # a group member that is blocked, the donor id itself not
    assert ps.guard_refuses("MONDO:0001234", _group("1234_467", "primekg_node", ["MONDO:0001234", "MONDO:0000467"]), blocked)
    # a development donor on its own group
    assert not ps.guard_refuses("MONDO:0001234", single, blocked)
    assert not ps.guard_refuses("MONDO:0008383", _group("8383", "primekg_node", ["MONDO:0008383"]), blocked)


def test_a_part_of_a_merged_node_is_not_the_node():
    blocked = ps.guard_blocked_ids(SYNTHETIC)
    # "primekg:467" is a piece of "primekg:467_468", not a family id; the node 467 itself is not blocked by node id
    # (its MONDO member is, through the member rule).
    assert not ps.guard_refuses("MONDO:0001234", _group("467", "primekg_node", ["MONDO:0001234"]), blocked)
    # a mondo_id-basis group whose id merely looks like a node id is not read as a node
    assert not ps.guard_refuses("MONDO:0001234", _group("440", "mondo_id", ["MONDO:0001234"]), blocked)


def test_v3_blocked_ids_match_the_typescript_guard_extract():
    blocked = ps.guard_blocked_ids(json.loads(V3_MANIFEST.read_text(encoding="utf-8")))
    cases = EXTRACT["cases"]
    assert len(cases) == 45
    expected = set()
    for c in cases:
        expected.add(c["case_id"])
        for f in c["family_ids"]:
            expected.add(f)
            expected |= _members(f)
    assert blocked == expected


def test_recorded_report_counts_agree():
    r = REPORT
    assert (r["outcome"], r["stopped_by"]) == ("picked", "picked")
    assert r["case_id"] == PICK
    assert r["cards_qualifying"] and all(c["case_id"] == PICK for c in r["cards_qualifying"])
    assert r["skipped_guarded"] == len(r["skipped_guarded_cards"]) == 4
    assert r["skipped_not_scored"] == len(r["skipped_not_scored_cards"]) == 22
    assert r["rule_amended_after_first_pick"] is True
    assert r["d1_examined"] <= r["cases_max"]
    assert r["d1_examined"] <= r["cases_walked"]
    assert r["stage1_runs"] <= r["stage1_runs_max"]
    # one stage 1 run per distinct donor MONDO id: every not-scored card and the qualifying cards
    donors = {c["donor_mondo_id"] for c in r["skipped_not_scored_cards"] + r["cards_qualifying"]}
    assert len(donors) == r["stage1_runs"]
    # every case with a skipped card was D1-examined: at most d1_examined distinct cases
    cases = {c["case_id"] for c in r["skipped_guarded_cards"] + r["skipped_not_scored_cards"]} | {PICK}
    assert len(cases) <= r["d1_examined"]
    assert all(c["reason"] == "donor_drug_not_scored" for c in r["skipped_not_scored_cards"])


def test_recorded_first_pick_is_one_of_the_not_scored_cards():
    first = REPORT["first_pick_rejected"]
    assert first["case_id"] == FIRST_PICK
    assert first["cards"]
    for card in first["cards"]:
        assert card in REPORT["skipped_not_scored_cards"]
    assert [(c["donor_mondo_id"], c["drug_ec_ids"], c["rank"]) for c in first["cards"]] == [("MONDO:0009934", ["EC:01149"], 4)]


def test_recorded_cards_agree_with_the_guard_and_the_recorded_comparison():
    blocked = ps.guard_blocked_ids(json.loads(V3_MANIFEST.read_text(encoding="utf-8")))
    for c in REPORT["skipped_guarded_cards"]:
        node = c["group_id"]
        basis = "mondo_id" if node.startswith("MONDO:") else "primekg_node"
        members = [c["donor_mondo_id"]]
        assert ps.guard_refuses(c["donor_mondo_id"], _group(node, basis, members), blocked), c
    comparison = json.loads((RECORDED / "profile-comparison.932d7275f349f5ed.family_withheld.json").read_text(encoding="utf-8"))
    by_rank = {card["rank"]: card for card in comparison["cards"]}
    for q in REPORT["cards_qualifying"]:
        card = by_rank[q["rank"]]
        donor = card["donor_drugs"]
        assert (card["disease"]["omim_id"], donor["status"], donor["group"]["group_id"]) == (q["omim_id"], "known", q["group_id"])
        assert q["donor_mondo_id"] in donor["group"]["member_mondo_ids"]
        assert set(q["scored_drug_ec_ids"]) <= {d["drug_ec_id"] for d in donor["drugs"]}
        assert not ps.guard_refuses(q["donor_mondo_id"], donor["group"], blocked)
    assert [q["scored_drug_ec_ids"] for q in REPORT["cards_qualifying"]] == [["EC:01711"]]


@pytest.mark.skipif(not RAW_ZIP.exists(), reason="services/stage1/gate_b/raw/ holds no pinned downloads (gitignored)")
def test_select_case_reproduces_the_recorded_report():
    blocked = ps.guard_blocked_ids(json.loads(V3_MANIFEST.read_text(encoding="utf-8")))
    got = ps.select_case(
        protocol_version=2,
        guard_blocked=blocked,
        cases_max=REPORT["cases_max"],
        stage1_runs_max=REPORT["stage1_runs_max"],
    )
    for key in sorted(REPORT):
        assert got[key] == REPORT[key], key
    assert set(got) == set(REPORT)
