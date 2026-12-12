"""010c: choose the 007c development case for the analogue transfer by a rule fixed in advance.

Walks the Gate B development profile cases in the seeded order 007c used (spec seed, key = case
id) and keeps the first that meets 007c's D1 criteria (checking at most `cases_max` such cases
and running stage 1 at most `stage1_runs_max` times, else `none_within_cap`) and whose
`family_withheld` cards hold a known donor drug that (b) the Gate B guard accepts for its donor
disease and (c) is a `known_controls` row of the donor disease's stage 1 result
(`combine_candidates`, raw variant). The guard refuses a donor that is, or whose PrimeKG group
holds, a calibration or held-out dossier case, a member of a PrimeKG node in such a case's
family, or whose group is such a family node (v3 manifest). Criterion (c) is 010c's Amendment 6,
made after the approved rule picked a case whose only donor drug stage 1 does not score.

    uv run python -m stage1.profile_select --protocol-version 2 --out <path> \
        [--cases-max 50] [--stage1-runs-max 100]

Contract: docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c.
"""

import argparse
import dataclasses
import json
import sys
from pathlib import Path

from stage1.candidates import LocalSources
from stage1.combine import combine_candidates
from stage1.gate_b_protocol import load_protocol, mask_phenopacket, paths, read_json, seeded_order
from stage1.paths import RAW
from stage1.profile_match import (
    CARDS_MAX,
    InvariantError,
    ProfileError,
    card_extras,
    compare,
    map_omim,
    withhold,
)
from stage1.profile_record import (
    PIN_NAMES,
    PROTOCOL_VERSION,
    PURPOSE,
    _disease_list_rows,
    _universe,
    _withheld,
    check_matcher_input,
    check_pin,
    input_path,
    read_packet,
    reported_genetics,
)
from stage1.treatment_overlap import (
    KNOWLEDGE_QUERY_S_MAX,
    configure_duckdb,
    load_knowledge_bounded,
    treatment_overlap,
)
from stage1.txgnn_scores import load_frozen_scores

PROFILE_SELECT_CASES_MAX = 1_053  # the v2 development profile cases
CASES_MAX_DEFAULT = 50  # Amendment 6: at most 50 D1-qualifying cases have their cards checked
STAGE1_RUNS_MAX_DEFAULT = 100  # local stage 1 runs, one per distinct donor MONDO id
STAGE1_RUNS_MAX = 1_000  # the option's ceiling
GUARD_MANIFEST_VERSION = 3  # the manifest whose calibration and held-out dossiers the guard keeps
DONOR_VARIANT = "raw"  # the stage 1 variant the donor run reads
DONOR_TOP_K = 0  # combine_candidates cuts only `candidates`; every known control is returned
FIRST_PICK_CASE_ID = "PMID_34612517_F2_II_2"  # the approved rule's pick, refused by Amendment 6
AMENDMENT = (
    "docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010c, "
    "Amendments (2026-12-11, during the build), 6: Donor drug must be scored"
)
RULE = (
    "first development profile case in Gate B's seeded order (spec seed, key = case id) that "
    "meets 007c's D1 criteria (annotation_cites_case_study false; >= 5 observed and >= 2 "
    "explicitly absent findings; >= 1 onset; >= 1 reported variant; diagnosis maps to exactly "
    "one MONDO id that MATRIX scores) and whose family_withheld cards include >= 1 "
    "donor_drugs.status known whose donor the Gate B guard accepts and whose listed donor drugs "
    "include >= 1 known_controls row of the donor disease's stage 1 result (combine_candidates, "
    "raw variant); at most cases_max D1-qualifying cases checked and stage1_runs_max stage 1 "
    "runs (one per distinct donor MONDO id), else none_within_cap"
)
D1_OBSERVED_MIN = 5
D1_ABSENT_MIN = 2


def _family_members(family_id: str) -> list[str]:
    """`primekg:467_468` -> MONDO:0000467, MONDO:0000468, as the TypeScript guard expands it."""
    node_id = family_id.removeprefix("primekg:")
    return [f"MONDO:{int(part):07d}" for part in node_id.split("_")]


def guard_blocked_ids(manifest: dict) -> set[str]:
    """Case ids, family ids and family-node member MONDO ids of every calibration and held-out
    dossier case."""
    out: set[str] = set()
    for case in manifest["cases"]:
        if case["track"] != "dossier" or case["partition"] == "development":
            continue
        out.add(case["case_id"])
        for family_id in case["family_ids"]:
            out.add(family_id)
            out.update(_family_members(family_id))
    return out


def guard_refuses(donor_mondo_id: str, group: dict, guard_blocked: set[str]) -> bool:
    if donor_mondo_id in guard_blocked:
        return True
    if any(mondo_id in guard_blocked for mondo_id in group["member_mondo_ids"]):
        return True
    return group["basis"] == "primekg_node" and f"primekg:{group['group_id']}" in guard_blocked


def _meets_d1_packet(packet: dict) -> bool:
    """007c's packet criteria, counted on the raw packet as 007c counted them."""
    features = packet.get("phenotypicFeatures", [])
    observed = sum(1 for feature in features if not feature.get("excluded"))
    absent = sum(1 for feature in features if feature.get("excluded"))
    onset = sum(1 for feature in features if "onset" in feature)
    return (
        observed >= D1_OBSERVED_MIN
        and absent >= D1_ABSENT_MIN
        and onset >= 1
        and len(reported_genetics(packet)["variants"]) >= 1
    )


def _protocol(protocol_version: int):
    """The v2 protocol, its development profile cases and answers, the spec and checked pins."""
    if protocol_version != PROTOCOL_VERSION:
        raise ProfileError(
            "invalid", f"protocol_version: {protocol_version} is not {PROTOCOL_VERSION}"
        )
    manifest_path, answer_key_path, spec_path = paths(PROTOCOL_VERSION)
    protocol = load_protocol(
        manifest_path, answer_key_path, spec_path, predecessor_path=paths(PROTOCOL_VERSION - 1)[0]
    )
    cases = {c["case_id"]: c for c in protocol.cases("profile", purpose=PURPOSE)}
    if len(cases) > PROFILE_SELECT_CASES_MAX:
        raise ProfileError("over_cap", f"cases: {len(cases)} over {PROFILE_SELECT_CASES_MAX}")
    protocol.require_cases(sorted(cases), purpose=PURPOSE)  # before the zip is opened
    spec = read_json(spec_path)
    spec_inputs = {item["name"]: item for item in spec["inputs"]}
    pins = {name: check_pin(spec_inputs[name], input_path(spec_inputs[name])) for name in PIN_NAMES}
    protocol.require_inputs(list(pins.values()))
    return protocol, cases, spec, spec_inputs, pins


class _Walk:
    """Inputs loaded once for the whole walk; the ontology and universe on first use."""

    def __init__(self, protocol, cases: dict, spec_inputs: dict, pins: dict, sources):
        self.protocol = protocol
        self.cases = cases
        self.answers = protocol.answers(sorted(cases), purpose=PURPOSE)
        self.spec_inputs = spec_inputs
        self.zip_path = input_path(spec_inputs["phenopacket_store"])
        self.mapping = map_omim(
            _disease_list_rows(input_path(spec_inputs["every_cure_disease_list"]))
        )
        self.sources = sources
        configure_duckdb(sources.store.con)
        self.known = load_knowledge_bounded(sources, timeout_s=KNOWLEDGE_QUERY_S_MAX)
        self.nodes_sha256 = pins["primekg_nodes"]["pin"]["value"]
        manifest = json.loads((RAW / "matrix_manifest.json").read_text(encoding="utf-8"))
        self.matrix_last_modified = manifest["last_modified"]
        self.donors: dict[str, dict] = {}
        self.ontology = self.universe = None

    def d1_packet(self, case_id: str) -> dict | None:
        """The case's packet when it meets every D1 criterion, else None."""
        answer = self.answers[case_id]
        mondo = self.mapping.get(answer["diagnosis_id"], [])
        if answer["annotation_cites_case_study"] or len(mondo) != 1:
            return None
        if not (self.sources.store.coverage([mondo[0][0]])["n_drugs"] > 0).any():
            return None
        packet = read_packet(self.zip_path, case_id)
        return packet if _meets_d1_packet(packet) else None

    def family_withheld_cards(self, case_id: str, packet: dict) -> list[dict]:
        """The `family_withheld` cards with their donor drugs, as `profile_record.record` builds them."""
        answer = self.answers[case_id]
        view = mask_phenopacket(
            packet,
            protocol_id=self.protocol.manifest["protocol_id"],
            protocol_version=self.protocol.version,
        )
        check_matcher_input(
            view, answer, case_id=case_id, study_ids=self.cases[case_id]["study_ids"]
        )
        if self.universe is None:
            self.ontology, self.universe = _universe(self.spec_inputs)
        withheld = _withheld(self.universe, answer, "family_withheld", self.mapping)
        reduced = withhold(self.universe, answer["family_diagnosis_ids"])
        if set(withheld) & set(reduced.diseases):
            raise InvariantError("family_withheld: a withheld disease reached the matcher")
        cards = compare(view, self.ontology, reduced, cards_max=CARDS_MAX)["cards"]
        for card in cards:
            mondo = self.mapping.get(card["disease"]["omim_id"], [])
            if len(mondo) == 1 and mondo[0][0] not in self.donors:
                self.donors[mondo[0][0]] = dataclasses.asdict(
                    treatment_overlap(
                        self.sources,
                        self.known,
                        mondo[0][0],
                        top_k=0,
                        nodes_sha256=self.nodes_sha256,
                        matrix_last_modified=self.matrix_last_modified,
                    )
                )
        return [
            {
                **card,
                **card_extras(card["disease"]["omim_id"], mapping=self.mapping, donors=self.donors),
            }
            for card in cards
        ]


def _scored_ec_ids(stage1: dict, mondo_id: str) -> set[str]:
    """The EC ids of the donor disease's stage 1 `known_controls`."""
    disease = stage1["disease"]
    if stage1["status"] in ("choose", "unresolved") or disease["mondo_id"] != mondo_id:
        raise InvariantError(
            f"donor_stage1: {mondo_id} resolved to {disease and disease['mondo_id']}"
        )
    return {row["drug_ec_id"] for row in stage1["known_controls"]}


def _card_verdicts(
    case_id: str, cards: list[dict], guard_blocked: set[str], stage1_of
) -> tuple[list[dict], list[dict], list[dict]]:
    """Known-donor cards split three ways: qualifying, refused by the guard, drug not scored."""
    qualifying, guarded, not_scored = [], [], []
    for card in cards:
        drugs = card["donor_drugs"]
        if drugs["status"] != "known":
            continue
        donor_mondo_id = card["mapping"]["mondo"][0]["mondo_id"]
        entry = {
            "case_id": case_id,
            "rank": card["rank"],
            "omim_id": card["disease"]["omim_id"],
            "donor_mondo_id": donor_mondo_id,
            "group_id": drugs["group"]["group_id"],
            "n_total": drugs["n_total"],
        }
        if guard_refuses(donor_mondo_id, drugs["group"], guard_blocked):
            guarded.append(entry)
            continue
        listed = [drug["drug_ec_id"] for drug in drugs["drugs"]]
        scored = _scored_ec_ids(stage1_of(donor_mondo_id), donor_mondo_id)
        if any(ec_id in scored for ec_id in listed):
            qualifying.append({**entry, "scored_drug_ec_ids": [e for e in listed if e in scored]})
        else:
            not_scored.append({**entry, "drug_ec_ids": listed, "reason": "donor_drug_not_scored"})
    return qualifying, guarded, not_scored


def _check_first_pick(walk, guard_blocked: set[str], stage1_of) -> dict:
    """The approved rule's pick, re-judged under Amendment 6: it must fail on (c) alone."""
    packet = walk.d1_packet(FIRST_PICK_CASE_ID)
    if packet is None:
        raise InvariantError(f"first_pick: {FIRST_PICK_CASE_ID} no longer meets D1")
    cards = walk.family_withheld_cards(FIRST_PICK_CASE_ID, packet)
    qualifying, guarded, not_scored = _card_verdicts(
        FIRST_PICK_CASE_ID, cards, guard_blocked, stage1_of
    )
    if qualifying or guarded or not not_scored:
        raise InvariantError(f"first_pick: {FIRST_PICK_CASE_ID} is not refused by (c) alone")
    return {"case_id": FIRST_PICK_CASE_ID, "cards": not_scored}


class _Stage1RunsSpent(Exception):
    """The walk reached `stage1_runs_max`; it ends `none_within_cap`."""


class _Stage1:
    """One local stage 1 result per distinct donor MONDO id, at most `runs_max` runs."""

    def __init__(self, sources, scores, runs_max: int):
        self.sources = sources
        self.scores = scores
        self.runs_max = runs_max
        self.results: dict[str, dict] = {}

    def __call__(self, mondo_id: str) -> dict:
        if mondo_id not in self.results:
            if len(self.results) >= self.runs_max:
                raise _Stage1RunsSpent
            self.results[mondo_id] = dataclasses.asdict(
                combine_candidates(
                    self.sources, self.scores, mondo_id, variant=DONOR_VARIANT, top_k=DONOR_TOP_K
                )
            )
        return self.results[mondo_id]


def _bounded(name: str, value: int, high: int) -> None:
    if not 1 <= value <= high:
        raise ProfileError("invalid", f"{name}: {value} is not 1..{high}")


def select_case(
    *,
    protocol_version: int,
    guard_blocked: set[str],
    cases_max: int,
    stage1_runs_max: int,
    require_known_donor: bool = True,
) -> dict:
    """`cases_max` bounds the D1-qualifying cases whose cards are checked; `stage1_runs_max` the
    local stage 1 runs. `require_known_donor=False` drops criteria (b) and (c): the walk must
    then reproduce 007c's pick."""
    _bounded("cases_max", cases_max, PROFILE_SELECT_CASES_MAX)
    _bounded("stage1_runs_max", stage1_runs_max, STAGE1_RUNS_MAX)
    protocol, cases, spec, spec_inputs, pins = _protocol(protocol_version)
    sources = LocalSources.open_local()
    try:
        walk = _Walk(protocol, cases, spec_inputs, pins, sources)
        stage1 = _Stage1(
            sources, load_frozen_scores() if require_known_donor else None, stage1_runs_max
        )
        guarded: list[dict] = []
        not_scored: list[dict] = []
        pick, qualifying, walked, d1_examined, stopped_by = None, [], 0, 0, "cases_exhausted"
        for case_id in seeded_order(spec["seed"], sorted(cases)):
            if d1_examined == cases_max:
                stopped_by = "cases_max"
                break
            walked += 1
            packet = walk.d1_packet(case_id)
            if packet is None:
                continue
            d1_examined += 1
            if not require_known_donor:
                return {"case_id": case_id, "cases_walked": walked, "rule": RULE}
            try:
                qualifying, refused, unscored = _card_verdicts(
                    case_id, walk.family_withheld_cards(case_id, packet), guard_blocked, stage1
                )
            except _Stage1RunsSpent:
                stopped_by = "stage1_runs_max"
                break
            guarded += refused
            not_scored += unscored
            if qualifying:
                pick, stopped_by = case_id, "picked"
                break
        walk_runs = len(stage1.results)
        stage1.runs_max = STAGE1_RUNS_MAX  # the first-pick record is not part of the bounded walk
        first_pick = _check_first_pick(walk, guard_blocked, stage1)
    finally:
        sources.store.close()
    return {
        "outcome": "picked" if pick else "none_within_cap",
        "stopped_by": stopped_by,
        "case_id": pick,
        "cards_qualifying": qualifying if pick else [],
        "cases_walked": walked,
        "d1_examined": d1_examined,
        "cases_max": cases_max,
        "stage1_runs": walk_runs,
        "stage1_runs_max": stage1_runs_max,
        "skipped_guarded": len(guarded),
        "skipped_guarded_cards": guarded,
        "skipped_not_scored": len(not_scored),
        "skipped_not_scored_cards": not_scored,
        "first_pick_rejected": first_pick,
        "rule": RULE,
        "rule_amended_after_first_pick": True,
        "amendment": AMENDMENT,
        "donor_stage1": {
            "function": "stage1.combine.combine_candidates",
            "variant": DONOR_VARIANT,
            "top_k": DONOR_TOP_K,
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="stage1.profile_select", description=__doc__.splitlines()[0]
    )
    parser.add_argument("--protocol-version", required=True, type=int)
    parser.add_argument("--cases-max", type=int, default=CASES_MAX_DEFAULT)
    parser.add_argument("--stage1-runs-max", type=int, default=STAGE1_RUNS_MAX_DEFAULT)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)
    guard_blocked = guard_blocked_ids(read_json(paths(GUARD_MANIFEST_VERSION)[0]))
    report = select_case(
        protocol_version=args.protocol_version,
        guard_blocked=guard_blocked,
        cases_max=args.cases_max,
        stage1_runs_max=args.stage1_runs_max,
    )
    with open(args.out, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(json.dumps(report, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
