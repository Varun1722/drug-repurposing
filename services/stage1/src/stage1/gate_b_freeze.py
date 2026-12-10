"""Freeze the Gate B protocol (013p, v2 013q): fetch the public inputs, build the manifest, verify.

    uv run python -m stage1.gate_b_freeze fetch --version N
    uv run python -m stage1.gate_b_freeze freeze --version N --frozen-on YYYY-MM-DD
    uv run python -m stage1.gate_b_freeze verify --version N [--rebuild]

`compute_freeze` is pure and checks its own output with `gate_b_protocol.check_protocol` before
anything is written. No matcher, dossier or review runs here and no score is read.
"""

import argparse
import csv
import re
from collections.abc import Iterable
import hashlib
import json
import math
import sys
import time
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path, PurePosixPath

import duckdb
import pandas as pd
import requests

from stage1 import baselines
from stage1.benchmark_lock import differences, manifest_hash, spec_hash
from stage1.candidates import LocalSources
from stage1.gate_b_protocol import (
    GATE_B,
    SUPPORTED_VERSIONS,
    Components,
    ProtocolError,
    Keys,
    answer_key_bytes,
    check_protocol,
    cited_held_out,
    judge_calls,
    load_version,
    numbered_siblings,
    partition_counts,
    promote_permitted,
    read_bytes,
    read_json,
    reviewer_minutes,
    rules_shape_violations,
    seeded_order,
    shape_violations,
)
from stage1.gate_b_protocol import paths as version_paths
from stage1.paths import ROOT

RAW_DIR = GATE_B / "raw"  # git-ignored downloads; nothing is written under data/

MB = 1_000_000
# One download may take this long in total, and is not retried: a release asset is static.
FETCH_TIMEOUT_S = 120
# Download caps by input name. The zip is 19.4 MB, hp.json 21.9 MB and phenotype.hpoa 35.8 MB.
DOWNLOAD_BYTES_MAX = {
    "phenopacket_store": 100 * MB,
    "hpo_ontology": 200 * MB,
    "hpo_annotations": 200 * MB,
    "medfact_bench": 50 * MB,  # 14,258,177 bytes at the pinned revision
}
CHUNK_BYTES = MB
PACKETS_MAX = 50_000  # 10,377 in release 0.1.27
PACKET_BYTES_MAX = 5 * MB  # one phenopacket, uncompressed; they are a few kB each
DISEASE_ROWS_MAX = 100_000  # the disease list has 23,224 rows
DISEASE_EDGES_MAX = 1_000_000  # PrimeKG has 64,388 disease_disease rows
# DuckDB's defaults are 80% of RAM and every core; the freeze must fit in 2 GB of Python.
DUCKDB_MEMORY_LIMIT = "4GB"
DUCKDB_THREADS = 4

UNIVERSE_LEVEL = "clinically_recognized"
EVALUATION_PAIRS_PREFIX = "gate_a_evaluation_pairs."
DEVELOPMENT_INPUT = "gate_a_development_diseases"

# What the build reads from the spec beyond what the checks read. No default lives in code.
_FREEZE_RULES = Keys(
    {
        "seed": int,
        "tracks": Keys(
            {
                "profile": Keys(
                    {
                        "selection": Keys(
                            {
                                "shares": Keys(
                                    {"held_out": (int, float), "calibration": (int, float)}
                                ),
                                "cases_per_family_max": int,
                                "transfer_audit_cases": int,
                            }
                        )
                    }
                ),
                "dossier": Keys(
                    {
                        "selection": Keys(
                            {
                                "held_out_cases": int,
                                "calibration_cases": int,
                                "family_ids_max": int,
                                "known_drug_required": bool,
                            }
                        )
                    }
                ),
            }
        ),
        "demonstration_cases": [Keys({"track": str, "case_id": str})],
    }
)


@dataclass(frozen=True)
class Packet:
    case_id: str
    cohort: str
    disease_id: str
    disease_label: str
    pmids: tuple[str, ...]
    observed_terms: int


@dataclass(frozen=True)
class Disease:
    mondo_id: str
    node_id: str | None
    neighbour_node_ids: tuple[str, ...]
    in_universe: bool
    known_drug: bool


@dataclass(frozen=True)
class World:
    packets: list[Packet]
    diseases: list[Disease]
    gate_a_evaluation_mondo_ids: frozenset[str]
    gate_a_development_mondo_ids: frozenset[str]
    gate_a_files: list[dict]
    inputs: list[dict]
    annotated_disease_ids: frozenset[str]
    annotation_pmids_by_disease: dict[str, frozenset[str]]


# --- the build (pure) ------------------------------------------------------------------------


def _members(packet: Packet) -> list[str]:
    studies = [f"study:{pmid}" for pmid in packet.pmids]
    return [f"cohort:{packet.cohort}", f"disease:{packet.disease_id}", *studies]


def _profile_families(packets: list[Packet]) -> dict[str, list[Packet]]:
    """Family id -> its packets. A family is a component over cohort, disease id and PMID."""
    groups = Components()
    for packet in packets:
        groups.join(_members(packet))
    members: dict[str, set[str]] = defaultdict(set)
    cases: dict[str, list[Packet]] = defaultdict(list)
    for packet in packets:
        root = groups.find(f"cohort:{packet.cohort}")
        members[root].update(_members(packet))
        cases[root].append(packet)
    out = {}
    for root, names in members.items():
        # Opaque, so the manifest names no gene, disease or paper.
        digest = hashlib.sha256("\n".join(sorted(names)).encode()).hexdigest()
        out[f"pps:{digest[:16]}"] = cases[root]
    if len(out) != len(members):
        raise ProtocolError(["schema: two profile families share one 16-character family id"])
    return out


def _share_count(share: float, total: int) -> int:
    return math.floor(Fraction(str(share)) * total)  # exact: 0.29 * 100 is 28.99… as a float


def _profile_partitions(seed: int, family_ids, shares: dict) -> dict[str, str]:
    ordered = seeded_order(seed, family_ids)
    held_out = _share_count(shares["held_out"], len(ordered))
    calibration = _share_count(shares["calibration"], len(ordered))
    if held_out + calibration > len(ordered):
        raise ProtocolError([f"schema: profile shares {shares} sum to more than every family"])
    out = {}
    for index, family in enumerate(ordered):
        if index < held_out:
            out[family] = "held_out"
        elif index < held_out + calibration:
            out[family] = "calibration"
        else:
            out[family] = "development"
    return out


def _profile_drop_reason(packet: Packet, world: World) -> str | None:
    if packet.observed_terms == 0:
        return "no_observed_feature"
    if packet.disease_id not in world.annotated_disease_ids:
        return "diagnosis_not_in_annotations"
    return None


def _first_available(world: World, name: str) -> str | None:
    """A case's date is its source's; a source the world lacks leaves the date missing."""
    for item in world.inputs:
        if item.get("name") == name:
            return item.get("first_available")
    return None


def _build_profile(
    spec: dict, world: World, dropped: Counter
) -> tuple[list[dict], dict, list[str]]:
    """Profile cases, their answers and the transfer-audit ids."""
    seed = spec["seed"]
    selection = spec["tracks"]["profile"]["selection"]
    v2 = spec["protocol_version"] >= 2
    if len({packet.case_id for packet in world.packets}) != len(world.packets):
        raise ProtocolError(["schema: two phenopackets share a case id"])
    families = _profile_families(world.packets)
    partition_of = _profile_partitions(seed, families, selection["shares"])
    first_available = _first_available(world, "phenopacket_store")
    cases, answers, audit = [], {}, []
    for family in seeded_order(seed, families):  # seeded order, which the transfer audit walks
        by_id = {packet.case_id: packet for packet in families[family]}
        # P2 withholds every diagnosis of the family, kept or dropped
        family_diagnoses = sorted({packet.disease_id for packet in families[family]})
        kept = []
        for case_id in seeded_order(seed, by_id):
            reason = _profile_drop_reason(by_id[case_id], world)
            if reason is None and len(kept) == selection["cases_per_family_max"]:
                reason = "over_family_cap"
            if reason is None:
                kept.append(by_id[case_id])
            else:
                dropped["profile", reason] += 1
        for packet in kept:
            cited = world.annotation_pmids_by_disease.get(packet.disease_id, frozenset())
            cases.append(
                {
                    "case_id": packet.case_id,
                    "track": "profile",
                    "partition": partition_of[family],
                    "family_ids": [family],
                    "study_ids": sorted(packet.pmids),
                    "demonstration": False,
                    "first_available": first_available,
                }
            )
            answers[packet.case_id] = {
                "diagnosis_id": packet.disease_id,
                "diagnosis_label": packet.disease_label,
                "cohort": packet.cohort,
                "annotation_cites_case_study": not cited.isdisjoint(packet.pmids),
            }
            if v2:
                answers[packet.case_id]["family_diagnosis_ids"] = family_diagnoses
        if kept and partition_of[family] == "held_out":
            audit.append(kept[0].case_id)
    return cases, answers, audit[: selection["transfer_audit_cases"]]


def _family_ids(mondo_id: str, disease: Disease | None) -> list[str]:
    """The disease's PrimeKG node and every node one disease_disease step away."""
    if disease is None or disease.node_id is None:
        return [f"mondo:{mondo_id}"]
    return sorted({f"primekg:{node}" for node in (disease.node_id, *disease.neighbour_node_ids)})


def _dossier_drop_reason(
    disease: Disease, family: set[str], blocked: dict, spec: dict
) -> str | None:
    """The first reason that applies, in the contract's order; None accepts the disease."""
    selection = spec["tracks"]["dossier"]["selection"]
    if disease.node_id is None:
        return "no_primekg_node"  # cannot tell whether it is related, which counts against it
    if disease.mondo_id in blocked["gate_a_ids"]:
        return "gate_a_evaluation_disease"
    if family & blocked["gate_a_families"]:
        return "related_to_gate_a_evaluation"
    if family & blocked["development_families"]:
        return "related_to_development"
    if len(family) > selection["family_ids_max"]:
        return "family_too_broad"
    if selection["known_drug_required"] and not disease.known_drug:
        return "no_known_drug"
    if family & blocked["selected_families"]:
        return "related_to_selected"
    return None


def _build_dossier(spec: dict, world: World, dropped: Counter) -> tuple[list[dict], list[str]]:
    """Dossier cases and the Gate A evaluation family ids."""
    selection = spec["tracks"]["dossier"]["selection"]
    by_id = {disease.mondo_id: disease for disease in world.diseases}
    if len(by_id) != len(world.diseases):
        raise ProtocolError(["schema: two diseases share a MONDO id"])
    development = world.gate_a_development_mondo_ids
    missing = sorted(development - set(by_id))
    if missing:
        raise ProtocolError([f"schema: development diseases {missing} are not in the disease list"])
    demonstration = {
        named["case_id"] for named in spec["demonstration_cases"] if named["track"] == "dossier"
    }
    first_available = _first_available(world, "every_cure_disease_list")

    def case(mondo_id: str, partition: str) -> dict:
        return {
            "case_id": mondo_id,
            "track": "dossier",
            "partition": partition,
            "family_ids": _family_ids(mondo_id, by_id[mondo_id]),
            "study_ids": [],
            "demonstration": mondo_id in demonstration,
            "first_available": first_available,
        }

    cases = [case(mondo_id, "development") for mondo_id in development]
    blocked = {
        "gate_a_ids": world.gate_a_evaluation_mondo_ids,
        "gate_a_families": {
            family
            for mondo_id in world.gate_a_evaluation_mondo_ids
            for family in _family_ids(mondo_id, by_id.get(mondo_id))
        },
        "development_families": {family for row in cases for family in row["family_ids"]},
        "selected_families": set(),
    }
    universe = [
        d.mondo_id for d in world.diseases if d.in_universe and d.mondo_id not in development
    ]
    # v2 and v3 append the next accepted diseases of the same order to held-out; v1 has no such rule
    appended = selection["held_out_appended"] if spec["protocol_version"] >= 2 else 0
    drawn = selection["held_out_cases"] + selection["calibration_cases"]
    accepted = 0
    for mondo_id in seeded_order(spec["seed"], universe):
        family = set(_family_ids(mondo_id, by_id[mondo_id]))
        reason = _dossier_drop_reason(by_id[mondo_id], family, blocked, spec)
        if reason is None:
            blocked["selected_families"] |= family
            accepted += 1
            if accepted <= selection["held_out_cases"]:
                cases.append(case(mondo_id, "held_out"))
                continue
            if accepted <= drawn:
                cases.append(case(mondo_id, "calibration"))
                continue
            if accepted <= drawn + appended:
                cases.append(case(mondo_id, "held_out"))
                continue
            reason = "not_drawn"
        dropped["dossier", reason] += 1
    return cases, sorted(blocked["gate_a_families"])


DOSSIER_NEIGHBOUR_STEPS = 3  # the spec's row dossier_neighbours_within_three_steps


def _dossier_neighbours(cases: list[dict], world: World) -> int:
    """Held-out dossier diseases within DOSSIER_NEIGHBOUR_STEPS of a development or calibration one.

    The graph is every disease_disease edge with a listed disease at one end (`World.diseases`).
    """
    graph: dict[str, set[str]] = defaultdict(set)
    node_of = {}
    for disease in world.diseases:
        if disease.node_id is None:
            continue
        node_of[disease.mondo_id] = disease.node_id
        for neighbour in disease.neighbour_node_ids:
            graph[disease.node_id].add(neighbour)
            graph[neighbour].add(disease.node_id)
    dossier = [case for case in cases if case["track"] == "dossier"]
    frontier = {
        node_of[case["case_id"]]
        for case in dossier
        if case["partition"] != "held_out" and case["case_id"] in node_of
    }
    reached = set(frontier)
    for _ in range(DOSSIER_NEIGHBOUR_STEPS):
        frontier = {nxt for node in frontier for nxt in graph.get(node, ())} - reached
        reached |= frontier
    return sum(
        1
        for case in dossier
        if case["partition"] == "held_out" and node_of.get(case["case_id"]) in reached
    )


def _contamination(
    spec: dict, world: World, cases: list[dict], answers: dict, dropped: Counter
) -> list[dict]:
    """Known ways a result could be flattered, with a count where the data gives one."""
    cited = cited_held_out(cases, answers)
    related = (
        dropped["dossier", "related_to_gate_a_evaluation"]
        + dropped["dossier", "related_to_development"]
    )
    rows = [
        {
            "what": "held_out_profile_cases_cited_by_annotation",
            "count": cited,
            "note": "Held-out profile cases with a PMID that the pinned phenotype.hpoa cites for "
            "the case's diagnosis: the annotation may have been written from the case. The answer "
            "key flags each one (annotation_cites_case_study); 013a reports P1 with and without "
            "them.",
        },
        {
            "what": "case_reports_in_llm_training_data",
            "count": None,
            "note": "Published case reports are in LLM training data. The ranking uses no LLM; "
            "an explanation may not see the diagnosis.",
        },
        {
            "what": "cross_track_families",
            "count": None,
            "note": "not_checked: profile and dossier families are not compared across tracks, "
            "because no OMIM to PrimeKG relation is pinned.",
        },
        {
            "what": "primekg_release_date",
            "count": None,
            "note": "PrimeKG's release date is unknown. The TxGNN bundle's files are dated "
            "2023-02-16 (config/txgnn_checkpoint.json); the input's first_available is the date "
            "this copy was downloaded.",
        },
        {
            "what": "dossier_universe_removed_as_related",
            "count": related,
            "note": "Universe diseases removed as related_to_gate_a_evaluation or "
            "related_to_development. A shared neighbour counts, so one broad parent removes many "
            "diseases and the drawn diseases are not a random sample of the universe. Whether "
            "they are less often Mendelian was not measured.",
        },
        {
            "what": "dossier_no_known_drug",
            "count": dropped["dossier", "no_known_drug"],
            "note": "Universe diseases removed as no_known_drug. The draw keeps only diseases "
            "with a known drug, so it says nothing about diseases with no known treatment. It is "
            "not stratified further, so D1's claims_min may still not be reached.",
        },
    ]
    if spec["protocol_version"] < 2:
        return rows
    # v2 keeps v1's rows, takes the spec's note where it names one, and adds the spec's rows.
    notes = {row["what"]: row["note"] for row in spec["contamination_rows"]}
    counted = {
        "numbered_sibling_diseases_across_partitions": numbered_siblings(cases, answers),
        "dossier_neighbours_within_three_steps": _dossier_neighbours(cases, world),
    }
    kept = [{**row, "note": notes.get(row["what"], row["note"])} for row in rows]
    names = {row["what"] for row in rows}
    return kept + [
        {"what": row["what"], "count": counted.get(row["what"]), "note": row["note"]}
        for row in spec["contamination_rows"]
        if row["what"] not in names
    ]


def compute_freeze(
    spec: dict, world: World, *, frozen_on: str, predecessor: dict | None = None
) -> tuple[dict, dict]:
    """The manifest and the answer key. Pure; raises ProtocolError if its own output fails.

    A v2 freeze is checked against `predecessor`, the v1 manifest it extends.
    """
    shape = rules_shape_violations(spec) + shape_violations(spec, _FREEZE_RULES, "rules")
    if shape:
        raise ProtocolError(shape)
    dropped: Counter = Counter()
    profile_cases, answers, audit = _build_profile(spec, world, dropped)
    dossier_cases, gate_a_families = _build_dossier(spec, world, dropped)
    cases = sorted(profile_cases + dossier_cases, key=lambda c: (c["track"], c["case_id"]))
    answer_key = {
        "protocol_id": spec.get("protocol_id"),
        "protocol_version": spec.get("protocol_version"),
        "answers": answers,
    }
    manifest = {
        "protocol_id": spec.get("protocol_id"),
        "protocol_version": spec.get("protocol_version"),
        "frozen_on": frozen_on,
        "spec_hash": spec_hash(spec),
        "rules": spec,
        "inputs": world.inputs,
        "gate_a": {
            "evaluation_mondo_ids": sorted(world.gate_a_evaluation_mondo_ids),
            "evaluation_family_ids": gate_a_families,
            "development_mondo_ids": sorted(world.gate_a_development_mondo_ids),
            "files": world.gate_a_files,
        },
        "cases": cases,
        "transfer_audit_case_ids": audit,
        "dropped": [
            {"track": track, "reason": reason, "count": count}
            for (track, reason), count in sorted(dropped.items())
            if count > 0
        ],
        "contamination": _contamination(spec, world, cases, answers, dropped),
        "answer_key_sha256": hashlib.sha256(answer_key_bytes(answer_key)).hexdigest(),
    }
    manifest["counts"] = partition_counts(cases)
    if spec["protocol_version"] >= 2:
        manifest["judge_budget"] = judge_calls(manifest)
    else:
        manifest["reviewer_time"] = reviewer_minutes(manifest)
    manifest["promote_permitted"] = promote_permitted(spec)
    manifest["manifest_hash"] = manifest_hash(manifest)
    report = check_protocol(
        manifest, answer_key=answer_key_bytes(answer_key), spec=spec, predecessor=predecessor
    )
    if report.violations:
        raise ProtocolError(report.violations)
    return manifest, answer_key


def _refuse_existing(paths: list[Path]) -> None:
    existing = [path for path in paths if Path(path).exists()]
    if existing:
        raise ProtocolError(
            [f"already_frozen: {path} exists and is never rewritten" for path in existing]
        )


def write_freeze(
    manifest: dict, answer_key: dict, manifest_path: Path, answer_key_path: Path
) -> None:
    """Write both files once. A frozen protocol is never rewritten: a change is a new version."""
    _refuse_existing([manifest_path, answer_key_path])
    # "x" refuses a file that appeared since the check above.
    with open(manifest_path, "x", encoding="utf-8") as handle:
        handle.write(json.dumps(manifest, indent=2) + "\n")
    with open(answer_key_path, "xb") as handle:
        handle.write(answer_key_bytes(answer_key))


# --- the pinned inputs -----------------------------------------------------------------------


def _is_url(location: str) -> bool:
    return location.startswith("https://")


def _input_path(item: dict) -> Path:
    location = item["location"]
    if _is_url(location):
        return RAW_DIR / location.rsplit("/", 1)[-1]
    relative = PurePosixPath(location)
    if relative.is_absolute() or ".." in relative.parts:
        raise ProtocolError([f"input_pin: {item['name']} is not a path under services/stage1"])
    return ROOT / relative


def _file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        while chunk := handle.read(CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def _read_pin(item: dict, path: Path) -> str:
    kind = item["pin"]["kind"]
    if kind == "sha256":
        return _file_sha256(path)
    if kind == "revision":
        return str(read_json(path).get("revision"))
    raise ProtocolError([f"input_pin: {item['name']} has unknown pin kind {kind!r}"])


def _pinned_inputs(spec: dict) -> tuple[list[dict], dict[str, Path]]:
    """Every spec input with its size and the pin actually read; any mismatch stops here."""
    inputs, paths, problems = [], {}, []
    for item in spec["inputs"]:
        path = _input_path(item)
        if not path.is_file():
            problems.append(f"input_pin: {item['name']} is missing at {path}")
            continue
        read = _read_pin(item, path)
        if read != item["pin"]["value"]:
            problems.append(
                f"input_pin: {item['name']} reads {read}, pinned {item['pin']['value']}"
            )
        inputs.append(
            {
                **item,
                "pin": {"kind": item["pin"]["kind"], "value": read},
                "bytes": path.stat().st_size,
            }
        )
        paths[item["name"]] = path
    if problems:
        raise ProtocolError(problems)
    return inputs, paths


def _packet(raw: dict, cohort: str, name: str) -> Packet:
    diseases = raw.get("diseases", [])
    if len(diseases) != 1:
        raise ProtocolError([f"schema: phenopacket {name} has {len(diseases)} diagnoses, not one"])
    references = raw.get("metaData", {}).get("externalReferences", [])
    pmids = {ref["id"] for ref in references if str(ref.get("id", "")).startswith("PMID:")}
    features = raw.get("phenotypicFeatures", [])
    return Packet(
        case_id=raw["id"],
        cohort=cohort,
        disease_id=diseases[0]["term"]["id"],
        disease_label=diseases[0]["term"]["label"],
        pmids=tuple(sorted(pmids)),
        observed_terms=sum(1 for feature in features if feature.get("excluded") is not True),
    )


def read_packets(path: Path):
    """Each phenopacket of the release as (raw packet, cohort), in the zip's order."""
    with zipfile.ZipFile(path) as archive:
        members = [info for info in archive.infolist() if info.filename.endswith(".json")]
        if len(members) > PACKETS_MAX:
            raise ProtocolError([f"schema: {len(members)} phenopackets, over {PACKETS_MAX}"])
        for info in members:
            if info.file_size > PACKET_BYTES_MAX:
                raise ProtocolError([f"schema: {info.filename} is {info.file_size} bytes"])
            yield json.loads(archive.read(info)), PurePosixPath(info.filename).parent.name


_ZERO_FREQUENCY = re.compile(r"0/\d+")  # zero of n patients


def annotation_universe(
    lines: Iterable[str], spec: dict
) -> tuple[frozenset[str], dict[str, frozenset[str]]]:
    """Diseases with a phenotype annotation, and the PMIDs the annotation cites per disease.

    v1: a row with aspect P and no NOT qualifier annotates its disease; PMIDs come from every
    row. v2: only rows of the spec's annotation universe count, for both (aspect P, an OMIM id,
    no NOT qualifier, a frequency other than 0/n).
    """
    v2 = spec["protocol_version"] >= 2
    annotated: set[str] = set()
    pmids: dict[str, set[str]] = defaultdict(set)
    rows = csv.DictReader(
        (line for line in lines if not line.startswith("#")),
        delimiter="\t",
        quoting=csv.QUOTE_NONE,
    )
    needed = {"database_id", "qualifier", "reference", "aspect"} | ({"frequency"} if v2 else set())
    if not needed <= set(rows.fieldnames or ()):
        raise ProtocolError([f"schema: phenotype.hpoa lacks columns {sorted(needed)}"])
    for row in rows:  # bounded by the download's byte cap
        phenotype = row["aspect"] == "P" and row["qualifier"] != "NOT"
        if v2:
            phenotype = (
                phenotype
                and row["database_id"].startswith("OMIM:")
                and not _ZERO_FREQUENCY.fullmatch(row["frequency"] or "")
            )
            if not phenotype:
                continue
        if phenotype:
            annotated.add(row["database_id"])
        cited = [ref for ref in row["reference"].split(";") if ref.startswith("PMID:")]
        if cited:
            pmids[row["database_id"]].update(cited)
    return frozenset(annotated), {disease: frozenset(ids) for disease, ids in pmids.items()}


def _neighbours(kg_path: Path) -> dict[str, set[str]]:
    """PrimeKG node id -> the node ids one disease_disease row away, in either direction."""
    con = duckdb.connect(config={"memory_limit": DUCKDB_MEMORY_LIMIT, "threads": DUCKDB_THREADS})
    try:
        rows = con.execute(
            "SELECT x_id, y_id FROM "
            "read_csv(?, header=true, all_varchar=true, quote='\"', escape='\"') "
            "WHERE relation = 'disease_disease' LIMIT ?",
            [str(kg_path), DISEASE_EDGES_MAX + 1],
        ).fetchall()
    finally:
        con.close()
    if len(rows) > DISEASE_EDGES_MAX:
        raise ProtocolError([f"schema: over {DISEASE_EDGES_MAX} disease_disease rows"])
    out: dict[str, set[str]] = defaultdict(set)
    for x_id, y_id in rows:
        if x_id != y_id:
            out[x_id].add(y_id)
            out[y_id].add(x_id)
    return out


def _diseases(list_path: Path, kg_path: Path) -> list[Disease]:
    listed = pd.read_parquet(
        list_path, columns=["id", "level", "official_matrix_filter", "deleted"]
    )
    if len(listed) > DISEASE_ROWS_MAX:
        raise ProtocolError([f"schema: {len(listed)} disease rows, over {DISEASE_ROWS_MAX}"])
    sources = LocalSources.open_local()
    try:
        # Its connection is already open, so the limits are SET; a second connection to the
        # same file with another configuration fails.
        sources.store.con.execute(f"SET memory_limit = '{DUCKDB_MEMORY_LIMIT}'")
        sources.store.con.execute(f"SET threads = {DUCKDB_THREADS}")
        rows = sources.store.con.execute("SELECT DISTINCT target FROM scores").fetchall()
        scored = {row[0] for row in rows}  # one per disease, under DISEASE_ROWS_MAX by the list
        knowledge = baselines.load_knowledge(sources)  # reads known flags and labels, no score
    finally:
        sources.store.close()
    neighbours = _neighbours(kg_path)
    out = []
    for row in listed.itertuples(index=False):
        node = sources.crosswalk.disease(row.id)
        listed_ok = (
            row.level == UNIVERSE_LEVEL and bool(row.official_matrix_filter) and not row.deleted
        )
        group = baselines.group_id(sources.crosswalk, row.id)
        out.append(
            Disease(
                mondo_id=row.id,
                node_id=node.node_id if node else None,
                neighbour_node_ids=tuple(sorted(neighbours.get(node.node_id, ()))) if node else (),
                in_universe=listed_ok and row.id in scored,
                known_drug=bool(knowledge.drugs_of.get(group)),
            )
        )
    return out


def _mondo_ids(path: Path) -> set[str]:
    with open(path, encoding="utf-8", newline="") as handle:
        return {row["mondo_id"] for row in csv.DictReader(handle)}


def load_world(spec: dict) -> World:
    """Read the pinned files. A missing file, a size over its cap or a hash mismatch raises."""
    inputs, paths = _pinned_inputs(spec)
    gate_a_names = [name for name in paths if name.startswith(EVALUATION_PAIRS_PREFIX)]
    if not gate_a_names or DEVELOPMENT_INPUT not in paths:
        raise ProtocolError(["input_pin: the spec names no Gate A evaluation or development file"])
    evaluation: set[str] = set()
    for name in gate_a_names:
        evaluation |= _mondo_ids(paths[name])  # every row, excluded rows included
    # A development disease appears in those files only as a row excluded `development_group`:
    # Gate A never evaluated it, so it is not an evaluation disease.
    development = frozenset(_mondo_ids(paths[DEVELOPMENT_INPUT]))
    pins = {item["name"]: item["pin"]["value"] for item in inputs}
    with open(paths["hpo_annotations"], encoding="utf-8", newline="") as handle:
        annotated, annotation_pmids = annotation_universe(handle, spec)
    packets = [
        _packet(raw, cohort, str(raw.get("id")))
        for raw, cohort in read_packets(paths["phenopacket_store"])
    ]
    return World(
        packets=packets,
        diseases=_diseases(paths["every_cure_disease_list"], paths["primekg_kg"]),
        gate_a_evaluation_mondo_ids=frozenset(evaluation) - development,
        gate_a_development_mondo_ids=development,
        gate_a_files=[
            {"name": name, "sha256": pins[name]} for name in (DEVELOPMENT_INPUT, *gate_a_names)
        ],
        inputs=inputs,
        annotated_disease_ids=annotated,
        annotation_pmids_by_disease=annotation_pmids,
    )


# --- the downloads ---------------------------------------------------------------------------


def _download(url: str, dest: Path, bytes_max: int, sha256: str) -> None:
    """One streamed GET, no retry: over the cap, over the time or a wrong hash keeps nothing."""
    started = time.monotonic()
    digest = hashlib.sha256()
    size = 0
    partial = dest.with_name(dest.name + ".part")
    try:
        with requests.get(url, stream=True, timeout=FETCH_TIMEOUT_S) as response:
            response.raise_for_status()
            with open(partial, "wb") as handle:
                for chunk in response.iter_content(chunk_size=CHUNK_BYTES):
                    size += len(chunk)
                    if size > bytes_max:
                        raise ProtocolError([f"input_pin: {url} is over {bytes_max} bytes"])
                    if time.monotonic() - started > FETCH_TIMEOUT_S:
                        raise ProtocolError([f"input_pin: {url} took over {FETCH_TIMEOUT_S} s"])
                    digest.update(chunk)
                    handle.write(chunk)
        if digest.hexdigest() != sha256:
            raise ProtocolError([f"input_pin: {url} reads {digest.hexdigest()}, pinned {sha256}"])
        partial.replace(dest)
    except requests.RequestException as error:
        raise ProtocolError([f"input_pin: {url} could not be fetched: {error}"]) from error
    finally:
        partial.unlink(missing_ok=True)


def fetch(spec: dict) -> list[str]:
    """Download the spec's URL inputs to gate_b/raw once; returns one line per file."""
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    lines = []
    for item in spec["inputs"]:
        if not _is_url(item["location"]):
            continue
        name, pin = item["name"], item["pin"]
        if name not in DOWNLOAD_BYTES_MAX or pin["kind"] != "sha256":
            raise ProtocolError([f"input_pin: download {name} has no byte cap or no sha256 pin"])
        dest = _input_path(item)
        if dest.is_file() and _file_sha256(dest) == pin["value"]:
            lines.append(f"{name}: already present, {dest.stat().st_size:,} bytes")
            continue
        _download(item["location"], dest, DOWNLOAD_BYTES_MAX[name], pin["value"])
        lines.append(f"{name}: fetched {dest.stat().st_size:,} bytes, sha256 matches")
    return lines


# --- the command line ------------------------------------------------------------------------


def _print_summary(manifest: dict) -> None:
    print(
        f"{manifest['protocol_id']} v{manifest['protocol_version']}, frozen {manifest['frozen_on']}"
    )
    print(f"manifest_hash {manifest['manifest_hash']}")
    for track, partitions in manifest["counts"].items():
        for partition, count in partitions.items():
            print(
                f"  {track:<8} {partition:<12} {count['cases']:>5} cases  "
                f"{count['families']:>4} families  {count['studies']:>5} studies"
            )
    print(f"  transfer audit: {len(manifest['transfer_audit_case_ids'])} cases")
    for row in manifest["dropped"]:
        print(f"  dropped {row['track']:<8} {row['reason']:<30} {row['count']:>6}")
    if "judge_budget" in manifest:
        budget = manifest["judge_budget"]
        for line in budget["lines"]:
            print(f"  judge calls {line['name']:<30} {line['calls']:>6}")
        print(f"  judge calls total {budget['total_calls']}")
    else:
        time_ = manifest["reviewer_time"]
        for line in time_["lines"]:
            print(f"  reviewer time {line['name']:<30} {line['minutes']:>6} min")
        print(
            f"  reviewer time adjudication {time_['adjudication_minutes']} min, total "
            f"{time_['total_minutes']} min ({time_['total_minutes'] / 60:g} reviewer-hours)"
        )
    print(f"  promote_permitted {manifest['promote_permitted']}")


def _predecessor(version: int) -> dict | None:
    """The manifest a version extends, loaded and checked; v1 extends none."""
    return load_version(version - 1).manifest if version > 1 else None


def _freeze(version: int, frozen_on: str) -> int:
    manifest_path, answer_key_path, spec_path = version_paths(version)
    _refuse_existing([manifest_path, answer_key_path])  # before the build; write_freeze again
    started = time.monotonic()
    spec = read_json(spec_path)
    manifest, answer_key = compute_freeze(
        spec, load_world(spec), frozen_on=frozen_on, predecessor=_predecessor(version)
    )
    write_freeze(manifest, answer_key, manifest_path, answer_key_path)
    _print_summary(manifest)
    print(f"frozen in {time.monotonic() - started:.1f} s")
    return 0


def _verify(version: int, rebuild: bool) -> int:
    manifest_path, answer_key_path, spec_path = version_paths(version)
    spec = read_json(spec_path)
    stored = read_json(manifest_path)
    stored_key = read_bytes(answer_key_path)
    predecessor = _predecessor(version)
    report = check_protocol(stored, answer_key=stored_key, spec=spec, predecessor=predecessor)
    problems = list(report.violations)
    if not problems:
        _print_summary(stored)
    print("checked: " + ", ".join(f"{key} {count}" for key, count in report.checked.items()))
    if rebuild and not problems:
        rebuilt, rebuilt_key = compute_freeze(
            spec, load_world(spec), frozen_on=stored["frozen_on"], predecessor=predecessor
        )
        problems += differences(stored, rebuilt)
        if answer_key_bytes(rebuilt_key) != stored_key:
            problems.append("answer_key: the stored answer key is not the rebuilt one")
        if not problems:
            print("a rebuild from the pinned inputs gives the same manifest and answer key")
    for line in problems:
        print(f"VIOLATION {line}")
    return 1 if problems else 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Freeze the Gate B protocol (013p, 013q).")
    sub = parser.add_subparsers(dest="command", required=True)
    fetch_ = sub.add_parser("fetch", help="download the version's public inputs to gate_b/raw")
    freeze = sub.add_parser("freeze", help="build the manifest and the answer key, once")
    freeze.add_argument("--frozen-on", required=True, help="the freeze date, YYYY-MM-DD")
    verify = sub.add_parser("verify", help="check the stored files")
    verify.add_argument("--rebuild", action="store_true", help="also rebuild from the inputs")
    for command in (fetch_, freeze, verify):
        command.add_argument(
            "--version", type=int, required=True, choices=SUPPORTED_VERSIONS, help="protocol"
        )
    args = parser.parse_args(argv)
    try:
        if args.command == "fetch":
            print("\n".join(fetch(read_json(version_paths(args.version)[2]))))
            return 0
        if args.command == "freeze":
            return _freeze(args.version, args.frozen_on)
        return _verify(args.version, args.rebuild)
    except ProtocolError as error:
        for line in error.violations:
            print(f"VIOLATION {line}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
