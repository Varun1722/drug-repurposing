"""Gate B protocol (013p): the checks, the loader, the partition guards and the profile mask.

The same `check_protocol` runs on the freeze's own output before it is written
(`gate_b_freeze.compute_freeze`) and on the stored files at every load (`load_protocol`): the
pair check. Nothing here reads the network or DuckDB.
"""

import copy
import hashlib
import json
import re
import statistics
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

# manifest_hash and spec_hash are Gate A's, re-exported here: Gate B hashes the same way.
from stage1.benchmark_lock import differences, manifest_hash, spec_hash
from stage1.paths import ROOT

GATE_B = ROOT / "gate_b"


def paths(version: int) -> tuple[Path, Path, Path]:
    """(manifest, answer key, spec) of one protocol version."""
    return (
        GATE_B / f"protocol_manifest.v{version}.json",
        GATE_B / f"answer_key.v{version}.json",
        GATE_B / f"protocol_spec.v{version}.json",
    )


MANIFEST, ANSWER_KEY, SPEC = paths(1)
SUPPORTED_VERSIONS = (1, 2, 3)

PARTITIONS = ("development", "calibration", "held_out")
TRACKS = ("profile", "dossier")
# purpose -> the partitions it may read
PURPOSES = {
    "development": ("development",),
    "calibration": ("development", "calibration"),
    "locked_evaluation": ("development", "calibration", "held_out"),
}
# Cases in one manifest: about 3,000 are expected (under 1 MB), so a load stays under a second.
MANIFEST_CASES_MAX = 20_000

CHECKED_KEYS = (
    "cases",
    "family_ids",
    "study_ids",
    "dated_items",
    "gate_a_ids",
    "arms",
    "annotator_roles",
    "reviewer_time_lines",
)
ARM_KEYS = ("name", "role", "definition")
TRANSFER_AUDIT = "profile.transfer_audit"
# judge_budget sources: the manifest's own cases (all v3 has), or v2's MedFact-Bench draw
MANIFEST_SOURCES = ("dossier.held_out", "dossier.calibration", TRANSFER_AUDIT)
JUDGE_SOURCES = (*MANIFEST_SOURCES, "judges.qualification", "judges.spent_pilot", "judges.pilot")
_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")
_ABSENT = object()  # a key that is not there, as distinct from one holding null


class ProtocolError(RuntimeError):
    """The protocol, its inputs or a guard refused; `.violations` holds every reason."""

    def __init__(self, violations: list[str]):
        self.violations = list(violations)
        super().__init__("; ".join(self.violations))


@dataclass
class Report:
    violations: list[str] = field(default_factory=list)  # each "<code>: <detail>"
    # what each rule could have matched: a rule that matched nothing passes silently
    checked: dict[str, int] = field(default_factory=lambda: dict.fromkeys(CHECKED_KEYS, 0))


# --- shapes ----------------------------------------------------------------------------------


# Hand-written although pydantic is installed: it emits the contract's violation codes directly
# and its depth comes from the shape, never from the data.
@dataclass(frozen=True)
class Keys:
    required: dict
    exact: bool = False  # an unknown key is a violation
    optional: tuple[str, ...] = ()


def _type_ok(value, types) -> bool:
    if isinstance(value, bool):  # bool is an int in Python; it is not one here
        return types is bool or (isinstance(types, tuple) and bool in types)
    return isinstance(value, types)


def shape_violations(value, shape, where: str) -> list[str]:
    """`schema` violations of `value` against `shape`; the depth is the shape's, never the data's."""
    if isinstance(shape, Keys):
        if not isinstance(value, dict):
            return [f"schema: {where} is not an object"]
        out = [f"schema: {where}.{key} is missing" for key in shape.required if key not in value]
        if shape.exact:
            known = (*shape.required, *shape.optional)
            out += [f"schema: {where}.{key} is an unknown key" for key in value if key not in known]
        for key, sub in shape.required.items():
            if key in value:
                out += shape_violations(value[key], sub, f"{where}.{key}")
        return out
    if isinstance(shape, list):
        if not isinstance(value, list):
            return [f"schema: {where} is not a list"]
        out = []
        for index, item in enumerate(value):
            out += shape_violations(item, shape[0], f"{where}[{index}]")
        return out
    if _type_ok(value, shape):
        return []
    return [f"schema: {where} has the wrong type ({type(value).__name__})"]


_NUMBER = (int, float)
_CASE = Keys(
    {
        "case_id": str,
        "track": str,
        "partition": str,
        "family_ids": [str],
        "study_ids": [str],
        "demonstration": bool,
    },
    exact=True,
    optional=("first_available",),  # absent is `first_available_missing`, not `schema`
)
_MANIFEST = Keys(
    {
        "protocol_id": str,
        "protocol_version": int,
        "frozen_on": str,
        "spec_hash": str,
        "rules": dict,
        "inputs": [Keys({"name": str})],
        "gate_a": Keys(
            {
                "evaluation_mondo_ids": [str],
                "evaluation_family_ids": [str],
                "development_mondo_ids": [str],
                "files": [Keys({"name": str, "sha256": str}, exact=True)],
            },
            exact=True,
        ),
        "cases": list,  # each row is checked after the cap
        "transfer_audit_case_ids": [str],
        "dropped": [Keys({"track": str, "reason": str, "count": int}, exact=True)],
        "counts": dict,  # compared whole with the recount
        "contamination": [Keys({"what": str, "count": (int, type(None)), "note": str}, exact=True)],
        "reviewer_time": dict,  # compared whole with the recomputed estimate
        "promote_permitted": bool,
        "answer_key_sha256": str,
        "manifest_hash": str,
    },
    exact=True,
)
# Only what the checks read; the rest of the rules is not restricted.
_RULES = Keys(
    {
        "protocol_id": str,
        "protocol_version": int,
        "cutoff": str,
        "tracks": Keys(
            {
                "profile": Keys(
                    {
                        "arms": [dict],
                        "budget": Keys({"borrowed_drug_slots_per_case": int}),
                        "selection": Keys({"transfer_audit_cases": int}),
                    }
                ),
                "dossier": Keys(
                    {
                        "arms": [dict],
                        "budget": Keys({"reviewer_slots_per_case": int}),
                        "selection": Keys({"held_out_cases": int, "calibration_cases": int}),
                    }
                ),
            }
        ),
        "demonstration_cases": [Keys({"track": str, "case_id": str})],
        "thresholds": Keys(
            {
                "acceptable_error_upper": _NUMBER,
                "claims_min": int,
                "error_gate_families_min": int,
                "promotion": Keys({"families_min": int}),
            }
        ),
        "annotators": Keys({"roles": [Keys({"role": str, "state": str})]}),
        "reviewer_time": Keys(
            {
                "lines": [
                    Keys(
                        {
                            "name": str,
                            "cases_from": str,
                            "arms": int,
                            "reviewers": int,
                            "minutes_per_review": int,
                        }
                    )
                ],
                "adjudication": Keys({"share": _NUMBER, "of": [str]}),
            }
        ),
        "inputs": [Keys({"name": str, "pin": Keys({"kind": str, "value": str})})],
    }
)
_ANSWER = Keys(
    {
        "diagnosis_id": str,
        "diagnosis_label": str,
        "cohort": str,
        "annotation_cites_case_study": bool,
    },
    exact=True,
)
_ANSWER_KEY = Keys({"protocol_id": str, "protocol_version": int, "answers": dict}, exact=True)

# v2 (013q): v1's shapes with these changes; the spec's protocol_version selects them.
_MANIFEST_V2 = Keys(
    {**{k: v for k, v in _MANIFEST.required.items() if k != "reviewer_time"}, "judge_budget": dict},
    exact=True,
)
_RULES_V2 = Keys(
    {
        **{k: v for k, v in _RULES.required.items() if k not in ("reviewer_time", "tracks")},
        "seed": int,
        "supersedes": Keys({"manifest_hash": str}),
        "tracks": Keys(
            {
                "profile": _RULES.required["tracks"].required["profile"],
                "dossier": Keys(
                    {
                        "arms": [dict],
                        "metrics": [Keys({"id": str})],
                        "selection": Keys(
                            {
                                "held_out_cases": int,
                                "calibration_cases": int,
                                "held_out_appended": int,
                            }
                        ),
                    }
                ),
            }
        ),
        "judges": Keys(
            {
                "qualification": Keys(
                    {
                        "components": [str],
                        "items_per_component": int,
                        "pilot_items_per_component": int,
                        "spent_pilot": Keys({"items_per_component": int}),
                        "controls": Keys({"per_component": int, "pilot_per_component": int}),
                    }
                )
            }
        ),
        "judge_budget": Keys(
            {
                "lines": [
                    Keys(
                        {
                            "name": str,
                            "cases_from": str,
                            "arms": int,
                            "items_per_case": int,
                            "models": int,
                        }
                    )
                ]
            }
        ),
        "contamination_rows": [Keys({"what": str, "note": str})],
    }
)
_ANSWER_V2 = Keys({**_ANSWER.required, "family_diagnosis_ids": [str]}, exact=True)

# v3 (013r): v2's rules with one judge and a qualification waiver in place of the MedFact exam.
_RULES_V3 = Keys(
    {
        **_RULES_V2.required,
        "judges": Keys(
            {
                "calls": Keys({"refused": str}),
                "prompts": Keys(
                    {"files": [Keys({"role": str, "path": str, "sha256": str, "used_by": [str]})]}
                ),
                "qualification_waiver": Keys(
                    {
                        "waived_by": str,
                        "on": str,
                        "models": [
                            Keys({"role": str, "provider": str, "api_id": str, "effort": str})
                        ],
                        "evidence": [Keys({"path": str, "sha256": str})],
                    }
                ),
            }
        ),
    }
)


# --- small helpers ---------------------------------------------------------------------------


class Components:
    """Union-find over string ids. Iterative, so no depth comes from the data."""

    def __init__(self) -> None:
        self._parent: dict[str, str] = {}

    def find(self, item: str) -> str:
        parent = self._parent
        root = parent.setdefault(item, item)
        while parent[root] != root:
            root = parent[root]
        while parent[item] != root:
            parent[item], item = root, parent[item]
        return root

    def join(self, items: Iterable[str]) -> None:
        first = None
        for item in items:
            root = self.find(item)
            if first is None:
                first = root
            else:
                self._parent[root] = first

    def count(self) -> int:
        return sum(1 for item, parent in self._parent.items() if item == parent)


def _as_date(value) -> date | None:
    if not isinstance(value, str) or not _DATE.fullmatch(value):
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        return None


def _date_violations(items: Iterable[tuple[str, object]], cutoff: date) -> list[str]:
    out = []
    for label, value in items:
        day = _as_date(value)
        if day is None:
            out.append(f"first_available_missing: {label} has first_available {value!r}")
        elif day > cutoff:
            out.append(f"post_cutoff: {label} is first available {value}, after {cutoff}")
    return out


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _seed_digest(seed: int, key: str) -> tuple[str, str]:
    return hashlib.sha256(f"{seed}:{key}".encode()).hexdigest(), key


def seeded_order(seed: int, keys) -> list[str]:
    """Ascending sha256("<seed>:<key>"); the key breaks a tie so the order is total."""
    return sorted(keys, key=lambda key: _seed_digest(seed, key))


def answer_key_bytes(answer_key: dict) -> bytes:
    """The answer-key file's bytes; `answer_key_sha256` is their sha256."""
    return (json.dumps(answer_key, indent=2, sort_keys=True) + "\n").encode("utf-8")


def partition_counts(cases: list[dict]) -> dict:
    """Cases, families and studies per track and partition.

    A family is a group of cases joined by a shared family id, so a dossier case with many
    family ids counts once and a profile family counts only when it kept a case.
    """
    out = {}
    for track in TRACKS:
        out[track] = {}
        for partition in PARTITIONS:
            rows = [c for c in cases if c["track"] == track and c["partition"] == partition]
            families = Components()
            for row in rows:
                families.join(row["family_ids"])
            out[track][partition] = {
                "cases": len(rows),
                "families": families.count(),
                "studies": len({study for row in rows for study in row["study_ids"]}),
            }
    return out


# A diagnosis label's one trailing numbered token: an Arabic number with an optional letter
# ("2", "1A"), a Roman numeral I-XXX with an optional letter ("IX", "IIB") or a single letter,
# optionally after "type", after a comma or a space ("type 1", ", type IX", " B").
_NUMBERED_LABEL = re.compile(
    r"(?P<stem>.*?)(?:,\s*|\s+)(?:type\s+)?"
    r"(?:\d+[a-z]?|(?=[ivx])x{0,3}(?:ix|iv|v?i{0,3})[a-z]?|[a-z])",
    re.IGNORECASE,
)


def numbered_stem(label: str) -> str | None:
    """The label without its trailing numbered token, casefolded; None when it has none."""
    match = _NUMBERED_LABEL.fullmatch(label.strip())
    return None if match is None else match.group("stem").casefold()


def numbered_siblings(cases: list[dict], answers: dict) -> int:
    """Distinct held-out profile diagnoses whose numbered stem is a development or calibration
    profile diagnosis's: siblings (type 1, type 2) the family split may have put apart."""
    held_out, other = set(), set()
    for case in cases:
        if case["track"] != "profile":
            continue
        answer = answers[case["case_id"]]
        stem = numbered_stem(answer["diagnosis_label"])
        if stem is None:
            continue
        if case["partition"] == "held_out":
            held_out.add((answer["diagnosis_id"], stem))
        else:
            other.add(stem)
    return len({diagnosis for diagnosis, stem in held_out if stem in other})


def cited_held_out(cases: list[dict], answers: dict) -> int:
    """Held-out profile cases whose study the annotation file cites for their diagnosis."""
    return sum(
        1
        for case in cases
        if case["track"] == "profile"
        and case["partition"] == "held_out"
        and answers[case["case_id"]]["annotation_cites_case_study"]
    )


def _case_count(cases_from: str, manifest: dict) -> int:
    if cases_from == TRANSFER_AUDIT:
        return len(manifest["transfer_audit_case_ids"])
    track, _, partition = cases_from.partition(".")
    return sum(1 for c in manifest["cases"] if c["track"] == track and c["partition"] == partition)


def _reviewer_time(rules: dict, manifest: dict) -> dict:
    lines = []
    for line in rules["reviewer_time"]["lines"]:
        cases = _case_count(line["cases_from"], manifest)
        row = {
            "name": line["name"],
            "cases": cases,
            "arms": line["arms"],
            "reviewers": line["reviewers"],
            "minutes_per_review": line["minutes_per_review"],
        }
        row["minutes"] = cases * line["arms"] * line["reviewers"] * line["minutes_per_review"]
        lines.append(row)
    adjudication = rules["reviewer_time"]["adjudication"]
    named = sum(row["minutes"] for row in lines if row["name"] in adjudication["of"])
    adjudication_minutes = round(adjudication["share"] * named)
    return {
        "lines": lines,
        "adjudication_minutes": adjudication_minutes,
        "total_minutes": sum(row["minutes"] for row in lines) + adjudication_minutes,
    }


def reviewer_minutes(manifest: dict) -> dict:
    """The reviewer-time estimate, recomputed from the manifest's own rules and cases."""
    return _reviewer_time(manifest["rules"], manifest)


def _medfact_items(rules: dict) -> dict:
    """v2's MedFact-Bench draw counts its rows and controls as cases; v3 has no such draw."""
    if _is_v3(rules):
        return {}
    qualification = rules["judges"]["qualification"]
    components = len(qualification["components"])
    controls = qualification["controls"]
    return {
        "judges.qualification": (qualification["items_per_component"] + controls["per_component"])
        * components,
        "judges.spent_pilot": qualification["spent_pilot"]["items_per_component"] * components,
        "judges.pilot": (
            qualification["pilot_items_per_component"] + controls["pilot_per_component"]
        )
        * components,
    }


def _judge_calls(rules: dict, manifest: dict) -> dict:
    items = _medfact_items(rules)
    lines = []
    for line in rules["judge_budget"]["lines"]:
        source = line["cases_from"]
        cases = items[source] if source in items else _case_count(source, manifest)
        row = {
            "name": line["name"],
            "cases_from": source,
            "cases": cases,
            "arms": line["arms"],
            "items_per_case": line["items_per_case"],
            "models": line["models"],
        }
        row["calls"] = cases * line["arms"] * line["items_per_case"] * line["models"]
        lines.append(row)
    return {"lines": lines, "total_calls": sum(row["calls"] for row in lines)}


def judge_calls(manifest: dict) -> dict:
    """The v2 judge-call budget, recomputed from the manifest's own rules and cases."""
    return _judge_calls(manifest["rules"], manifest)


def promote_permitted(rules: dict) -> bool:
    roles = rules["annotators"]["roles"]
    return bool(roles) and all(role["state"] == "secured" for role in roles)


# --- the rules -------------------------------------------------------------------------------


def _hash_violations(manifest: dict, answer_key: bytes, spec: dict) -> list[str]:
    out = []
    if manifest.get("manifest_hash") != manifest_hash(manifest):
        out.append("manifest_hash: the manifest was edited after it was frozen")
    rules = manifest.get("rules")
    if not isinstance(rules, dict) or spec_hash(rules) != manifest.get("spec_hash"):
        out.append("spec_hash: the manifest's rules do not hash to its spec_hash")
    elif rules != spec:
        out.append("spec_hash: the manifest's rules are not the spec file")
    if manifest.get("answer_key_sha256") != _sha256(answer_key):
        out.append("answer_key_hash: the answer key is not the one the manifest was frozen with")
    return out


def _is_v2(rules) -> bool:
    """v2's rule set, which v3 extends."""
    return isinstance(rules, dict) and rules.get("protocol_version") in (2, 3)


def _is_v3(rules) -> bool:
    return isinstance(rules, dict) and rules.get("protocol_version") == 3


def rules_shape_violations(rules) -> list[str]:
    if _is_v2(rules):
        return _rules_v2_shape_violations(rules)
    out = shape_violations(rules, _RULES, "rules")
    if out:
        return out
    if _as_date(rules["cutoff"]) is None:
        out.append(f"schema: rules.cutoff {rules['cutoff']!r} is not a date")
    sources = {"dossier.held_out", "dossier.calibration", TRANSFER_AUDIT}  # the contract's three
    time = rules["reviewer_time"]
    names = set()
    for line in time["lines"]:
        names.add(line["name"])
        if line["cases_from"] not in sources:
            out.append(f"schema: reviewer_time line {line['name']} counts {line['cases_from']!r}")
    for name in time["adjudication"]["of"]:
        if name not in names:
            out.append(f"schema: adjudication names {name!r}, which is not a reviewer_time line")
    return out


def _v3_shape_violations(rules: dict) -> list[str]:
    """What v3 removes: no second judge, no MedFact exam, no judge counted twice."""
    out = []
    if "qualification" in rules["judges"]:
        out.append("schema: rules.judges.qualification is v2's; v3 has qualification_waiver")
    if any(role["role"] == "judge_2" for role in rules["annotators"]["roles"]):
        out.append("schema: rules.annotators.roles has judge_2; v3 has one judge")
    if rules["judges"]["calls"]["refused"] != "raise":
        out.append("schema: rules.judges.calls.refused is not 'raise'")
    if _as_date(rules["judges"]["qualification_waiver"]["on"]) is None:
        out.append("schema: rules.judges.qualification_waiver.on is not a date")
    out += [
        f"schema: judge_budget line {line['name']} has {line['models']} models; v3 has one judge"
        for line in rules["judge_budget"]["lines"]
        if line["models"] != 1
    ]
    return out


def _rules_v2_shape_violations(rules: dict) -> list[str]:
    out = shape_violations(rules, _RULES_V3 if _is_v3(rules) else _RULES_V2, "rules")
    if out:
        return out
    if _as_date(rules["cutoff"]) is None:
        out.append(f"schema: rules.cutoff {rules['cutoff']!r} is not a date")
    if "reviewer_time" in rules:
        out.append("schema: rules.reviewer_time is v1's; v2 budgets judge calls (judge_budget)")
    sources = MANIFEST_SOURCES if _is_v3(rules) else JUDGE_SOURCES
    for line in rules["judge_budget"]["lines"]:
        if line["cases_from"] not in sources:
            out.append(f"schema: judge_budget line {line['name']} counts {line['cases_from']!r}")
    if _is_v3(rules):
        out += _v3_shape_violations(rules)
    d1 = [metric for metric in rules["tracks"]["dossier"]["metrics"] if metric["id"] == "D1"]
    if len(d1) != 1 or not _type_ok(d1[0].get("claims_per_case_max"), int):
        out.append("schema: rules.tracks.dossier.metrics needs one D1 with claims_per_case_max")
    return out


def _manifest_shape_violations(manifest: dict, shape: Keys) -> list[str]:
    out = shape_violations(manifest, shape, "manifest")
    cases = manifest.get("cases")
    if not isinstance(cases, list):
        return out
    if len(cases) > MANIFEST_CASES_MAX:
        return [*out, f"schema: {len(cases)} cases, over MANIFEST_CASES_MAX {MANIFEST_CASES_MAX}"]
    for index, case in enumerate(cases):
        found = shape_violations(case, _CASE, f"cases[{index}]")
        if not found:
            if case["track"] not in TRACKS:
                found.append(f"schema: cases[{index}] has unknown track {case['track']!r}")
            if case["partition"] not in PARTITIONS:
                found.append(f"schema: cases[{index}] has unknown partition {case['partition']!r}")
        out += found
    return out


def _identity_violations(manifest: dict, rules: dict) -> list[str]:
    out = []
    for key in ("protocol_id", "protocol_version"):
        if manifest[key] != rules[key]:
            out.append(f"schema: {key} is {manifest[key]!r}, the rules say {rules[key]!r}")
    if _as_date(manifest["frozen_on"]) is None:
        out.append(f"schema: frozen_on {manifest['frozen_on']!r} is not a date")
    seen = set()
    for case in manifest["cases"]:
        if case["case_id"] in seen:
            out.append(f"schema: duplicate case_id {case['case_id']}")
        seen.add(case["case_id"])
        if not case["family_ids"]:
            out.append(f"schema: {case['case_id']} has empty family_ids")
    return out


def _model_role_violations(role: dict) -> list[str]:
    model = role.get("model_at_freeze")
    model = model if isinstance(model, dict) else {}
    named = [role.get("env"), *(model.get(key) for key in ("provider", "api_id", "family"))]
    if all(isinstance(value, str) and value.strip() for value in named):
        return []
    return [
        f"schema: model role {role['role']} needs env and model_at_freeze provider, api_id "
        "and family"
    ]


def _role_violations(roles: list[dict], *, v2: bool) -> list[str]:
    out = []
    if not roles:
        out.append("schema: no annotator role is named")
    for role in roles:
        if v2 and role["state"] == "model":
            out += _model_role_violations(role)
            continue
        if role["state"] == "secured":
            needs = "name"
        elif role["state"] == "not_secured":
            needs = "reason"
        else:
            out.append(f"schema: role {role['role']} has unknown state {role['state']!r}")
            continue
        value = role.get(needs)
        if not isinstance(value, str) or not value.strip():
            out.append(f"schema: role {role['role']} is {role['state']} without a {needs}")
    return out


def _overlap_violations(cases: list[dict], key: str, code: str) -> tuple[list[str], int]:
    """Ids of one track found in two partitions, through one id -> partition map."""
    partition_of: dict[tuple[str, str], str] = {}
    reported = set()
    out = []
    for case in cases:
        for item in case[key]:
            slot = (case["track"], item)
            first = partition_of.setdefault(slot, case["partition"])
            if first != case["partition"] and slot not in reported:
                reported.add(slot)
                out.append(
                    f"{code}: {item} is in {first} and {case['partition']} ({case['track']} track)"
                )
    return out, len(partition_of)


def _demonstration_violations(cases: list[dict], rules: dict) -> list[str]:
    out = []
    by_id = {(case["track"], case["case_id"]): case for case in cases}
    for case in cases:
        if case["demonstration"] and case["partition"] != "development":
            out.append(
                f"demonstration_not_development: {case['case_id']} is in {case['partition']}"
            )
    for named in rules["demonstration_cases"]:
        case = by_id.get((named["track"], named["case_id"]))
        if case is None:
            out.append(f"demonstration_not_development: {named['case_id']} is not a case")
        elif not case["demonstration"]:
            out.append(f"demonstration_not_development: {named['case_id']} is not flagged")
    return out


def _gate_a_violations(manifest: dict) -> tuple[list[str], int]:
    gate_a = manifest["gate_a"]
    evaluation = set(gate_a["evaluation_mondo_ids"])
    families = set(gate_a["evaluation_family_ids"])
    out = []
    # A Gate A rule with nothing to compare never passes.
    if not evaluation:
        out.append("gate_a_case: gate_a.evaluation_mondo_ids is empty")
    if not families:
        out.append("gate_a_related: gate_a.evaluation_family_ids is empty")
    for case in manifest["cases"]:
        if case["track"] != "dossier":
            continue
        if case["case_id"] in evaluation:
            out.append(f"gate_a_case: {case['case_id']} is a Gate A evaluation disease")
        shared = families.intersection(case["family_ids"])
        if shared and case["partition"] != "development":
            out.append(
                f"gate_a_related: {case['case_id']} ({case['partition']}) shares "
                f"{min(shared)} with a Gate A evaluation disease"
            )
    return out, len(evaluation) + len(families)


def _gate_a_record_violations(manifest: dict) -> list[str]:
    """What the manifest records about Gate A agrees with its own cases and inputs."""
    gate_a = manifest["gate_a"]
    recorded = set(gate_a["development_mondo_ids"])
    development = {
        case["case_id"]
        for case in manifest["cases"]
        if case["track"] == "dossier" and case["partition"] == "development"
    }
    out = []
    if development != recorded:
        out.append(
            "gate_a_development: the dossier development cases are not "
            f"gate_a.development_mondo_ids; they differ in {sorted(development ^ recorded)}"
        )
    pins = {item["name"]: item.get("pin") for item in manifest["inputs"]}
    for file in gate_a["files"]:
        pin = pins.get(file["name"])
        if not isinstance(pin, dict) or pin.get("value") != file["sha256"]:
            out.append(
                f"input_pin: gate_a file {file['name']} has sha256 {file['sha256']}, "
                "not the pin of the manifest input of that name"
            )
    return out


def _input_pin_violations(stored: list[dict], named: list[dict]) -> list[str]:
    """A manifest input is the rules' input of that name, whole, plus `bytes`."""
    out = []
    by_name = {}
    for item in stored:
        if item["name"] in by_name:
            out.append(f"input_pin: input {item['name']} is listed twice")
        by_name[item["name"]] = item
    for rule in named:
        item = by_name.pop(rule["name"], None)
        if item is None:
            out.append(f"input_pin: input {rule['name']} is not in the manifest")
            continue
        read = {key: value for key, value in item.items() if key != "bytes"}
        differing = sorted(
            key
            for key in read.keys() | rule.keys()
            if read.get(key, _ABSENT) != rule.get(key, _ABSENT)
        )
        if differing:
            out.append(f"input_pin: input {rule['name']} is not the rules' in {differing}")
    out += [f"input_pin: input {name} is not named by the rules" for name in by_name]
    return out


def _arm_violations(rules: dict) -> tuple[list[str], int]:
    out = []
    total = 0
    for track in TRACKS:
        arms = rules["tracks"][track]["arms"]
        total += len(arms)
        names = [arm.get("name") for arm in arms]
        roles = [arm.get("role") for arm in arms]
        for arm in arms:
            if set(arm) != set(ARM_KEYS) or not isinstance(arm["name"], str):
                out.append(
                    f"arms: {track} arm {arm.get('name')!r} has keys {sorted(arm)}, "
                    f"not exactly {list(ARM_KEYS)}"
                )
        if len(set(map(str, names))) != len(names):
            out.append(f"arms: {track} has a duplicate arm name in {names}")
        if roles.count("method") != 1 or roles.count("baseline") < 1:
            out.append(f"arms: {track} needs one method and at least one baseline, has {roles}")
        if set(roles) - {"method", "baseline"}:
            out.append(f"arms: {track} has an unknown arm role in {roles}")
    return out, total


def _floor_violations(manifest: dict, rules: dict, counts: dict) -> list[str]:
    thresholds = rules["thresholds"]
    tracks = rules["tracks"]
    out = []
    for track in TRACKS:
        families = counts[track]["held_out"]["families"]
        needed = thresholds["promotion"]["families_min"]
        if families < needed:
            out.append(
                f"floor_unreachable: {track} has {families} held-out families, "
                f"promotion needs {needed}"
            )
    families = counts["profile"]["held_out"]["families"]
    if families < thresholds["error_gate_families_min"]:
        out.append(
            f"floor_unreachable: profile has {families} held-out families, "
            f"the error gate needs {thresholds['error_gate_families_min']}"
        )
    if _is_v2(rules):
        (d1,) = [metric for metric in tracks["dossier"]["metrics"] if metric["id"] == "D1"]
        d1_per_case = d1["claims_per_case_max"]
    else:
        d1_per_case = tracks["dossier"]["budget"]["reviewer_slots_per_case"]
    slots = {
        "D1": counts["dossier"]["held_out"]["cases"] * d1_per_case,
        "P3": len(manifest["transfer_audit_case_ids"])
        * tracks["profile"]["budget"]["borrowed_drug_slots_per_case"],
    }
    for metric, count in slots.items():
        if count < thresholds["claims_min"]:
            out.append(
                f"floor_unreachable: {metric} has {count} audit slots, "
                f"claims_min is {thresholds['claims_min']}"
            )
    return out


def _threshold_violations(thresholds: dict) -> list[str]:
    """An error gate must be passable with zero errors: the Wilson upper end of 0/n is z²/(n+z²)."""
    z2 = statistics.NormalDist().inv_cdf(0.975) ** 2
    upper = thresholds["acceptable_error_upper"]
    out = []
    for name in ("error_gate_families_min", "claims_min"):
        n = thresholds[name]
        if n < 1 or z2 / (n + z2) > upper:
            out.append(f"threshold_unreachable: {name} {n} cannot pass at {upper} with no error")
    return out


def _transfer_audit_violations(manifest: dict, rules: dict) -> list[str]:
    held_out = {
        case["case_id"]: case
        for case in manifest["cases"]
        if case["track"] == "profile" and case["partition"] == "held_out"
    }
    ids = manifest["transfer_audit_case_ids"]
    wanted = rules["tracks"]["profile"]["selection"]["transfer_audit_cases"]
    out = []
    if len(ids) != wanted:
        out.append(f"transfer_audit: {len(ids)} cases, the rules say {wanted}")
    seen = set()
    for case_id in ids:
        case = held_out.get(case_id)
        if case is None:
            out.append(f"transfer_audit: {case_id} is not a held-out profile case")
            continue
        for family in case["family_ids"]:
            if family in seen:
                out.append(f"transfer_audit: {case_id} is a second case of family {family}")
            seen.add(family)
    return out


def _count_violations(manifest: dict, counts: dict) -> list[str]:
    out = [f"counts: {line}" for line in differences(manifest["counts"], counts, "counts")]
    seen = set()
    for row in manifest["dropped"]:
        slot = (row["track"], row["reason"])
        if row["track"] not in TRACKS or row["count"] < 1 or slot in seen:
            out.append(f"counts: dropped row {row} is not one row per track and reason")
        seen.add(slot)
    for track in TRACKS:
        for partition in PARTITIONS:
            if counts[track][partition]["cases"] == 0:
                out.append(f"empty_partition: {track} has no {partition} case")
    return out


def _draw_size_violations(counts: dict, rules: dict) -> list[str]:
    selection = rules["tracks"]["dossier"]["selection"]
    wanted = {
        "held_out": selection["held_out_cases"],
        "calibration": selection["calibration_cases"],
    }
    if _is_v2(rules):
        wanted["held_out"] += selection["held_out_appended"]
    out = []
    for partition, size in wanted.items():
        cases = counts["dossier"][partition]["cases"]
        if cases != size:
            out.append(f"counts: dossier has {cases} {partition} cases, the rules say {size}")
    return out


def _answer_overlap_violations(cases: list[dict], answers: dict, *, v2: bool) -> list[str]:
    """The second path for `family_overlap`: the answers themselves, whatever the family ids say."""
    first_of: dict[tuple[str, str], dict] = {}
    reported = set()
    out = []
    for case in cases:
        answer = answers.get(case["case_id"])
        if case["track"] != "profile" or not isinstance(answer, dict):
            continue
        slots = [(kind, answer.get(kind)) for kind in ("diagnosis_id", "cohort")]
        if v2 and isinstance(answer.get("family_diagnosis_ids"), list):
            slots += [("diagnosis_id", item) for item in answer["family_diagnosis_ids"]]
        for kind, value in slots:
            if not isinstance(value, str):
                continue  # reported as `schema` by the caller
            slot = (kind, value)
            first = first_of.setdefault(slot, case)
            if first["partition"] != case["partition"] and slot not in reported:
                reported.add(slot)
                out.append(
                    f"family_overlap: the answer key gives one {kind} to {first['case_id']} "
                    f"({first['partition']}) and {case['case_id']} ({case['partition']})"
                )
    return out


def _family_diagnosis_violations(cases: list[dict], answers: dict) -> list[str]:
    """Every profile case of one family carries the same list, holding each case's diagnosis."""
    list_of: dict[str, tuple[str, list]] = {}
    out = []
    for case in cases:
        answer = answers.get(case["case_id"])
        if case["track"] != "profile" or not isinstance(answer, dict):
            continue
        listed = answer["family_diagnosis_ids"]
        for family in case["family_ids"]:
            first_id, first = list_of.setdefault(family, (case["case_id"], listed))
            if listed != first:
                out.append(
                    f"schema: {case['case_id']} and {first_id} share family {family} but not "
                    "family_diagnosis_ids"
                )
            elif answer["diagnosis_id"] not in first:
                out.append(
                    f"schema: family {family}'s family_diagnosis_ids lacks {case['case_id']}'s "
                    "diagnosis_id"
                )
    return out


def _answer_violations(
    manifest: dict, answer_key: bytes, *, v2: bool
) -> tuple[list[str], dict | None]:
    """The answer key's content and its answers (None unless every answer has its shape).

    Only run on bytes whose hash the manifest names.
    """
    try:
        key = json.loads(answer_key)
    except ValueError:
        return ["schema: the answer key is not JSON"], None
    out = shape_violations(key, _ANSWER_KEY, "answer_key")
    if out:
        return out, None
    for name in ("protocol_id", "protocol_version"):
        if key[name] != manifest[name]:
            out.append(f"schema: the answer key's {name} is {key[name]!r}")
    profile = {case["case_id"] for case in manifest["cases"] if case["track"] == "profile"}
    out += [
        f"schema: profile case {case_id} has no answer" for case_id in profile - set(key["answers"])
    ]
    shaped = not out
    for case_id, answer in key["answers"].items():
        if case_id not in profile:
            out.append(f"schema: the answer key holds {case_id}, which is not a profile case")
        found = shape_violations(answer, _ANSWER_V2 if v2 else _ANSWER, f"answers[{case_id}]")
        shaped = shaped and not found
        if v2 and not found:
            family = answer["family_diagnosis_ids"]
            if not family or family != sorted(set(family)) or answer["diagnosis_id"] not in family:
                found.append(
                    f"schema: answers[{case_id}].family_diagnosis_ids is not sorted, unique, "
                    "non-empty and holding the diagnosis_id"
                )
        out += found
    if v2 and shaped:
        out += _family_diagnosis_violations(manifest["cases"], key["answers"])
    out += _answer_overlap_violations(manifest["cases"], key["answers"], v2=v2)
    return out, key["answers"] if shaped else None


def _predecessor_record_violations(predecessor, rules: dict) -> list[str]:
    """The predecessor is the manifest the rules supersede, whole and with case rows."""
    before = f"v{rules['protocol_version'] - 1}"
    if not isinstance(predecessor, dict) or not isinstance(predecessor.get("cases"), list):
        return [f"cases_changed: the {before} manifest is not an object with a list of cases"]
    wanted = rules["supersedes"]["manifest_hash"]
    stored = predecessor.get("manifest_hash")
    if stored != wanted:
        return [
            f"cases_changed: the {before} manifest has hash {stored!r}, the rules supersede {wanted}"
        ]
    try:
        recomputed = manifest_hash(predecessor)
    except (TypeError, ValueError):
        recomputed = None
    if recomputed != stored:
        return [f"cases_changed: the {before} manifest was edited after it was frozen"]
    return [
        f"cases_changed: {before} {line.removeprefix('schema: ')}"
        for index, case in enumerate(predecessor["cases"])
        for line in shape_violations(case, _CASE, f"cases[{index}]")
    ]


def _predecessor_violations(
    manifest: dict, predecessor: dict | None, rules: dict
) -> tuple[list[str], int]:
    """v2 keeps every v1 case as it was and appends held-out diseases; v3 keeps every v2 case."""
    before = f"v{rules['protocol_version'] - 1}"
    if predecessor is None:
        return [f"cases_changed: no {before} manifest was given to check the cases against"], 0
    malformed = _predecessor_record_violations(predecessor, rules)
    if malformed:
        return malformed, 0
    current = {case["case_id"]: case for case in manifest["cases"]}
    earlier = {case["case_id"]: case for case in predecessor["cases"]}
    out = []
    for case_id, old in earlier.items():
        new = current.get(case_id)
        if new is None:
            out.append(f"cases_changed: {before} case {case_id} is missing")
            continue
        changed = [key for key in ("track", "partition", "family_ids") if new[key] != old[key]]
        if changed:
            out.append(f"cases_changed: {before} case {case_id} has another {', '.join(changed)}")
    seed = rules["seed"]
    # The draw walks one seeded order, so an appended disease comes after every v1 drawn one.
    drawn = [
        _seed_digest(seed, case_id)
        for case_id, case in earlier.items()
        if case["track"] == "dossier" and case["partition"] in ("held_out", "calibration")
    ]
    last_drawn = max(drawn) if drawn else None
    added = [case for case_id, case in current.items() if case_id not in earlier]
    for case in added:
        if (case["track"], case["partition"]) != ("dossier", "held_out"):
            out.append(
                f"cases_changed: new case {case['case_id']} is {case['track']} "
                f"{case['partition']}; only held-out dossier diseases are appended"
            )
        elif last_drawn is not None and _seed_digest(seed, case["case_id"]) < last_drawn:
            out.append(
                f"cases_changed: appended {case['case_id']} comes before a {before} drawn disease "
                "in the seeded order"
            )
    # v2 appended the held-out diseases to v1's draw; v3 draws exactly v2's cases and appends none
    wanted = 0 if _is_v3(rules) else rules["tracks"]["dossier"]["selection"]["held_out_appended"]
    if len(added) != wanted:
        out.append(f"cases_changed: {len(added)} new cases, the rules append {wanted}")
    return out, len(earlier)


def _contamination_violations(manifest: dict, rules: dict, answers: dict | None) -> list[str]:
    """The spec's rows with the spec's notes; the counts the answer key gives are recounted."""
    recounted = {}
    if answers is not None:
        recounted = {
            "held_out_profile_cases_cited_by_annotation": cited_held_out(
                manifest["cases"], answers
            ),
            "numbered_sibling_diseases_across_partitions": numbered_siblings(
                manifest["cases"], answers
            ),
        }
    out = []
    for named in rules["contamination_rows"]:
        rows = [row for row in manifest["contamination"] if row["what"] == named["what"]]
        if len(rows) != 1:
            out.append(f"schema: contamination row {named['what']} appears {len(rows)} times")
            continue
        if rows[0]["note"] != named["note"]:
            out.append(f"schema: contamination row {named['what']} has not the spec's note")
        if named["what"] in recounted and rows[0]["count"] != recounted[named["what"]]:
            out.append(
                f"counts: contamination row {named['what']} stores {rows[0]['count']}, "
                f"the answer key gives {recounted[named['what']]}"
            )
    return out


def _v2_violations(
    manifest: dict, spec: dict, predecessor: dict | None, answers: dict | None, checked: dict
) -> list:
    """v2's own rules: the v1 cases kept, the contamination rows and the judge-call budget."""
    del checked["reviewer_time_lines"]
    out, checked["predecessor_cases"] = _predecessor_violations(manifest, predecessor, spec)
    out += _contamination_violations(manifest, spec, answers)
    checked["judge_budget_lines"] = len(spec["judge_budget"]["lines"])
    expected = _judge_calls(spec, manifest)
    out += [
        f"judge_budget: {line}"
        for line in differences(manifest["judge_budget"], expected, "judge_budget")
    ]
    return out


def check_protocol(
    manifest: dict, *, answer_key: bytes, spec: dict, predecessor: dict | None = None
) -> Report:
    """Every violation of the frozen protocol, not only the first.

    The rules are read from `spec`, whose `protocol_version` selects the rule set; a manifest
    whose `rules` differ is `spec_hash`. A manifest or spec whose shape is wrong is reported as
    `schema` and not checked further, because the remaining rules read that shape. A v2
    manifest is also checked against `predecessor`, the v1 manifest it extends.
    """
    report = Report()
    out = report.violations
    if not isinstance(manifest, dict):
        out.append("schema: the manifest is not an object")
        return report
    v2 = _is_v2(spec)
    hashes = _hash_violations(manifest, answer_key, spec)
    out += hashes
    shape = rules_shape_violations(spec) + _manifest_shape_violations(
        manifest, _MANIFEST_V2 if v2 else _MANIFEST
    )
    out += shape
    if shape:
        return report
    cases = manifest["cases"]
    checked = report.checked
    checked["cases"] = len(cases)
    out += _identity_violations(manifest, spec)
    answers = None
    if not any(line.startswith("answer_key_hash") for line in hashes):
        found, answers = _answer_violations(manifest, answer_key, v2=v2)
        out += found

    roles = spec["annotators"]["roles"]
    checked["annotator_roles"] = len(roles)
    out += _role_violations(roles, v2=v2)
    if manifest["promote_permitted"] != promote_permitted(spec):
        out.append(
            f"promote_permitted: stored {manifest['promote_permitted']}, "
            f"the annotator roles give {promote_permitted(spec)}"
        )

    found, checked["family_ids"] = _overlap_violations(cases, "family_ids", "family_overlap")
    out += found
    found, checked["study_ids"] = _overlap_violations(cases, "study_ids", "study_overlap")
    out += found
    out += _demonstration_violations(cases, spec)
    found, checked["gate_a_ids"] = _gate_a_violations(manifest)
    out += found
    out += _gate_a_record_violations(manifest)

    dated = [(f"input {item['name']}", item.get("first_available")) for item in manifest["inputs"]]
    dated += [(f"case {case['case_id']}", case.get("first_available")) for case in cases]
    checked["dated_items"] = len(dated)
    out += _date_violations(dated, _as_date(spec["cutoff"]))
    out += _input_pin_violations(manifest["inputs"], spec["inputs"])

    counts = partition_counts(cases)
    out += _count_violations(manifest, counts)
    out += _draw_size_violations(counts, spec)
    out += _floor_violations(manifest, spec, counts)
    out += _threshold_violations(spec["thresholds"])
    found, checked["arms"] = _arm_violations(spec)
    out += found
    out += _transfer_audit_violations(manifest, spec)

    if v2:
        out += _v2_violations(manifest, spec, predecessor, answers, checked)
        return report
    checked["reviewer_time_lines"] = len(spec["reviewer_time"]["lines"])
    expected = _reviewer_time(spec, manifest)
    out += [
        f"reviewer_time: {line}"
        for line in differences(manifest["reviewer_time"], expected, "reviewer_time")
    ]
    return report


# --- the loader and its guards ---------------------------------------------------------------


class Protocol:
    """A checked manifest. Cases and answers leave only for a purpose that may read them."""

    def __init__(self, manifest: dict, answers: dict[str, dict]):
        self.manifest = manifest
        self.version: int = manifest["protocol_version"]
        self._answers = answers
        self._partition_of = {case["case_id"]: case["partition"] for case in manifest["cases"]}

    def _readable(self, purpose: str) -> tuple[str, ...]:
        if purpose not in PURPOSES:
            raise ProtocolError([f"purpose: unknown purpose {purpose!r}"])
        return PURPOSES[purpose]

    def cases(self, track: str, *, purpose: str) -> list[dict]:
        readable = self._readable(purpose)
        if track not in TRACKS:
            raise ProtocolError([f"schema: unknown track {track!r}"])
        return [
            copy.deepcopy(case)
            for case in self.manifest["cases"]
            if case["track"] == track and case["partition"] in readable
        ]

    def _refusals(self, case_ids: list[str], purpose: str) -> list[str]:
        readable = self._readable(purpose)
        out = []
        for case_id in case_ids:
            partition = self._partition_of.get(case_id)
            if partition is None:
                out.append(f"unknown_case: {case_id!r} is not in the manifest")
            elif partition not in readable:
                out.append(f"purpose: {case_id} is {partition}; purpose {purpose} may not read it")
        return out

    def require_cases(self, case_ids: list[str], *, purpose: str) -> None:
        refusals = self._refusals(case_ids, purpose)
        if refusals:
            raise ProtocolError(refusals)

    def answers(self, case_ids: list[str], *, purpose: str) -> dict[str, dict]:
        refusals = self._refusals(case_ids, purpose)
        refusals += [
            f"unknown_case: {case_id} has no answer"
            for case_id in case_ids
            if case_id in self._partition_of and case_id not in self._answers
        ]
        if refusals:
            raise ProtocolError(refusals)
        return {case_id: copy.deepcopy(self._answers[case_id]) for case_id in case_ids}

    def require_inputs(self, records: list[dict]) -> None:
        """The consumption-side date check: each record is `{name, first_available}`."""
        cutoff = _as_date(self.manifest["rules"]["cutoff"])
        dated = [(f"input {r.get('name')!r}", r.get("first_available")) for r in records]
        refusals = _date_violations(dated, cutoff)
        if refusals:
            raise ProtocolError(refusals)


def read_bytes(path: Path) -> bytes:
    try:
        return Path(path).read_bytes()
    except OSError as error:
        raise ProtocolError([f"schema: cannot read {path}: {error}"]) from error


def read_json(path: Path):
    try:
        return json.loads(read_bytes(path))
    except ValueError as error:
        raise ProtocolError([f"schema: {path} is not JSON: {error}"]) from error


def _load(
    manifest_path: Path, answer_key_path: Path, spec_path: Path, predecessor: dict | None
) -> Protocol:
    manifest = read_json(manifest_path)
    answer_key = read_bytes(answer_key_path)
    spec = read_json(spec_path)
    report = check_protocol(manifest, answer_key=answer_key, spec=spec, predecessor=predecessor)
    if report.violations:
        raise ProtocolError(report.violations)
    return Protocol(manifest, json.loads(answer_key)["answers"])


def load_protocol(
    manifest_path: Path = MANIFEST,
    answer_key_path: Path = ANSWER_KEY,
    spec_path: Path = SPEC,
    predecessor_path: Path | None = None,
) -> Protocol:
    """Read the frozen files and check them again; any violation raises.

    A v2 manifest is checked against `predecessor_path`, the v1 manifest it extends.
    """
    predecessor = None if predecessor_path is None else read_json(predecessor_path)
    return _load(manifest_path, answer_key_path, spec_path, predecessor)


def load_version(version: int) -> Protocol:
    """One stored version; each version above 1 is checked against the previous manifest (v2 against v1, v3 against v2), itself loaded and checked."""
    if version not in SUPPORTED_VERSIONS:
        raise ProtocolError([f"schema: protocol version {version!r} is not {SUPPORTED_VERSIONS}"])
    predecessor = load_version(version - 1).manifest if version > 1 else None
    return _load(*paths(version), predecessor)


# --- the profile mask ------------------------------------------------------------------------

# A kept string must also look like what it is, so free text or a disease id never rides in a
# kept field. Every value of release 0.1.27 fits (224,863 term ids, 2,759 onset classes,
# 14,309 durations, the four sexes).
_HPO_ID = re.compile(r"HP:\d{7}")
_DURATION = re.compile(r"P[0-9YMWDTHS.]+")
SEXES = ("UNKNOWN_SEX", "FEMALE", "MALE", "OTHER_SEX")


def _matches(pattern: re.Pattern, value) -> bool:
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def _is_count(value) -> bool:
    return _type_ok(value, int) and value >= 0


# The leaves of a phenopacket TimeElement that pass: (branch, leaf, check). Every other branch
# (a timestamp, an interval, an age range) and every label is withheld.
TIME_LEAVES = (
    ("age", "iso8601duration", lambda value: _matches(_DURATION, value)),
    ("gestationalAge", "weeks", _is_count),
    ("gestationalAge", "days", _is_count),
    ("ontologyClass", "id", lambda value: _matches(_HPO_ID, value)),
)


def _time_leaves(value) -> dict:
    """The kept leaves of an `onset` or a `timeAtLastEncounter`; empty when none passes."""
    out: dict = {}
    if not isinstance(value, dict):
        return out
    for branch, leaf, passes in TIME_LEAVES:
        inner = value.get(branch)
        if isinstance(inner, dict) and passes(inner.get(leaf)):
            out.setdefault(branch, {})[leaf] = inner[leaf]
    return out


def _masked_feature(feature) -> dict:
    kept: dict = {}
    if not isinstance(feature, dict):
        return kept
    term = feature.get("type")
    if isinstance(term, dict) and _matches(_HPO_ID, term.get("id")):
        kept["type"] = {"id": term["id"]}
    if isinstance(feature.get("excluded"), bool):
        kept["excluded"] = feature["excluded"]
    onset = _time_leaves(feature.get("onset"))
    if onset:
        kept["onset"] = onset
    return kept


def _masked_subject(subject) -> dict:
    kept: dict = {}
    if not isinstance(subject, dict):
        return kept
    if subject.get("sex") in SEXES:
        kept["sex"] = subject["sex"]
    last_encounter = _time_leaves(subject.get("timeAtLastEncounter"))
    if last_encounter:
        kept["timeAtLastEncounter"] = last_encounter
    return kept


def mask_phenopacket(phenopacket: dict, *, protocol_id: str, protocol_version: int) -> dict:
    """The view an arm may read. Each leaf is copied by name and type; nothing else passes."""
    token = f"{protocol_id}:{protocol_version}:{phenopacket['id']}"
    features = phenopacket.get("phenotypicFeatures")
    if not isinstance(features, list):
        features = []
    return {
        "profile_id": _sha256(token.encode("utf-8"))[:16],
        "subject": _masked_subject(phenopacket.get("subject")),
        "phenotypicFeatures": [_masked_feature(feature) for feature in features],
    }


def _strings(view) -> list[tuple[str, str]]:
    """Every string in a view, keys included, with its path; an explicit stack, no recursion."""
    out = []
    stack = [("view", view)]
    while stack:
        path, value = stack.pop()
        if isinstance(value, str):
            out.append((path, value))
        elif isinstance(value, dict):
            for key, item in value.items():
                out.append((f"{path}.{key} (key)", str(key)))
                stack.append((f"{path}.{key}", item))
        elif isinstance(value, list | tuple):
            stack += [(f"{path}[{index}]", item) for index, item in enumerate(value)]
    return out


def mask_leaks(view: dict, answer: dict, *, case_id: str, study_ids: list[str]) -> list[str]:
    """The second code path of the mask: one line per withheld value found in a view's strings."""
    needles = [(key, answer[key]) for key in ("diagnosis_id", "diagnosis_label", "cohort")]
    needles.append(("case_id", case_id))
    for study in study_ids:
        needles.append(("study_id", study))
        needles.append(("study_id", study.replace(":", "_")))  # the form a case id carries
    # Whole tokens only: the cohort MAL is not in the sex MALE.
    patterns = [
        (what, value, re.compile(rf"(?<![0-9a-z]){re.escape(value.lower())}(?![0-9a-z])"))
        for what, value in dict.fromkeys(needles)
        if value
    ]
    out = []
    for path, text in _strings(view):
        lowered = text.lower()
        out += [f"{what} {value!r} at {path}" for what, value, p in patterns if p.search(lowered)]
    return out
