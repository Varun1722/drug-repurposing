"""007c runner: record one Gate B development profile's comparison as wire v1 JSON.

Reads only pinned local files (spec v2 locations), checks each pin and date, reads one zip
member, masks it with 013p's mask, checks the matcher's input and the explanation for leaks,
then writes `json.dumps(sort_keys=True, indent=2, ensure_ascii=False) + "\\n"`. The answer is
read for the runner only (family mask, leak checks), never handed to the matcher.

    uv run python -m stage1.profile_record --case PMID_27977582_male_child \\
        --mode universe_full --protocol-version 2 --out <path>

Contract: docs/rolling-wave/heisenberg/slices/007-evidence-records.md, section 007c.
"""

import argparse
import copy
import dataclasses
import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path, PurePosixPath

import duckdb

from stage1 import profile_match
from stage1.candidates import LocalSources
from stage1.gate_b_freeze import PACKET_BYTES_MAX
from stage1.gate_b_freeze import _input_path as _spec_input_path
from stage1.gate_b_freeze import _read_pin as _spec_read_pin
from stage1.gate_b_protocol import (
    _strings,
    load_protocol,
    mask_leaks,
    mask_phenopacket,
    paths,
    read_json,
)
from stage1.paths import RAW, ROOT
from stage1.profile_match import (
    CARDS_MAX,
    SETTINGS,
    InvariantError,
    ProfileError,
    card_extras,
    check_cards,
    compare,
    load_ontology,
    load_universe,
    map_omim,
    withhold,
)
from stage1.treatment_overlap import (
    DUCKDB_MEMORY_LIMIT,
    DUCKDB_THREADS,
    KNOWLEDGE_QUERY_S_MAX,
    configure_duckdb,
    load_knowledge_bounded,
    treatment_overlap,
)

RECORD_BYTES_MAX = 256 * 1024  # committed, parsed by the page and the TypeScript tests
MODES = ("universe_full", "family_withheld")
PROTOCOL_VERSION = 2  # the only version with an annotation universe and a profile mask
PURPOSE = "development"  # 007c tunes on development cases only
DISEASE_LIST_ROWS_MAX = 100_000  # the pinned disease list has 23,224 rows
REPORTED_VARIANTS_MAX = 50  # a phenopacket reports a handful of variants
# The spec v2 inputs this run reads, in the order the wire lists them.
PIN_NAMES = (
    "hpo_ontology",
    "hpo_annotations",
    "phenopacket_store",
    "every_cure_disease_list",
    "every_cure_drug_list",
    "matrix_scores",
    "primekg_nodes",
)
REPO_ROOT = ROOT.parents[1]
HPO_VERSION = "2026-09-01"  # the page shows the licence's acknowledgement sentence with it
# The LICENSE file of Phenopacket Store release 0.1.27, verbatim (BSD-3-Clause asks that it travel
# with a redistribution, and this file redistributes one masked phenopacket and its variants).
PHENOPACKET_STORE_LICENSE = """BSD 3-Clause License

Copyright (c) 2022, Monarch Initiative

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
"""
LICENCES = [
    {
        "source": "Human Phenotype Ontology (hp.json and phenotype.hpoa)",
        "licence": "HPO licence (https://human-phenotype-ontology.github.io/license.html)",
        "notice": f"HPO release v{HPO_VERSION}; term names and annotation rows are shown "
        'unaltered. The Gate B spec\'s pin note "not altered and not redistributed here" '
        "describes 013p's use of these files; 007c commits unaltered HPO term names and "
        "annotation rows in this record under decision D8 (slice 007), with the version shown.",
    },
    {
        "source": "Phenopacket Store 0.1.27",
        "licence": "BSD-3-Clause",
        "notice": "The masked profile and the reported variants come from one phenopacket of "
        "this release, distributed under its licence:\n\n" + PHENOPACKET_STORE_LICENSE,
    },
    {
        "source": "Every Cure disease list and drug list",
        "licence": "CC BY 4.0",
        "notice": "Disease names, MONDO crossreferences and drug names: Every Cure, licensed "
        "under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).",
    },
    {
        "source": "MATRIX snapshot known positives",
        "licence": "Research use; the model card states no licence.",
        "notice": "Donor drugs are the known positives of the pinned MATRIX snapshot; research "
        "use, no licence stated.",
    },
]


# --- pinned inputs ----------------------------------------------------------------------------


def input_path(item: dict) -> Path:
    """An input's spec v2 location: a URL's file under gate_b/raw, else under services/stage1."""
    return _spec_input_path(item)


def check_pin(item: dict, path: Path) -> dict:
    """The file's sha256 or revision against the spec's pin; the wire's pins entry."""
    name = item["name"]
    if not path.is_file():
        raise ProfileError("invalid", f"input_pin: {name} is missing at {path}")
    read = _spec_read_pin(item, path)
    if read != item["pin"]["value"]:
        raise ProfileError(
            "invalid", f"input_pin: {name} reads {read}, pinned {item['pin']['value']}"
        )
    return {
        "name": name,
        "version": item["version"],
        "pin": {"kind": item["pin"]["kind"], "value": read},
        "first_available": item["first_available"],
        "licence": item["licence"],
    }


def _file_sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()  # our two source files, a few kB


def _matcher_pins() -> list[dict]:
    files = [Path(profile_match.__file__), Path(__file__)]
    return [
        {"path": f.resolve().relative_to(REPO_ROOT).as_posix(), "sha256": _file_sha256(f)}
        for f in files
    ]


# --- the case -------------------------------------------------------------------------------


def read_packet(zip_path: Path, case_id: str) -> dict:
    """Only the member whose stem is the case id; no other member's bytes are read."""
    with zipfile.ZipFile(zip_path) as archive:
        members = [
            info
            for info in archive.infolist()
            if info.filename.endswith(".json") and PurePosixPath(info.filename).stem == case_id
        ]
        if len(members) != 1:
            raise ProfileError("invalid", f"packet: {len(members)} zip members named {case_id}")
        if members[0].file_size > PACKET_BYTES_MAX:
            raise ProfileError("over_cap", f"packet: {members[0].file_size} bytes")
        packet = json.loads(archive.read(members[0]))
    if not isinstance(packet, dict) or packet.get("id") != case_id:
        raise ProfileError("invalid", f"packet: the member named {case_id} has another id")
    return packet


def _text(value, where: str) -> str:
    if not isinstance(value, str):
        raise ProfileError("invalid", f"reported_genetics: {where} is not a string")
    return value


def _optional_text(value, where: str) -> str | None:
    return None if value is None else _text(value, where)


def _variant(genomic: dict) -> dict:
    variant = genomic.get("variantInterpretation")
    if isinstance(variant, dict):
        descriptor = variant.get("variationDescriptor") or {}
        gene = descriptor.get("geneContext") or {}
        expressions = [
            {"syntax": _text(e.get("syntax"), "syntax"), "value": _text(e.get("value"), "value")}
            for e in descriptor.get("expressions") or []
        ]
        state = descriptor.get("allelicState")
        acmg = variant.get("acmgPathogenicityClassification")
    else:  # a gene-only interpretation
        gene, expressions, state, acmg = genomic.get("gene") or {}, [], None, None
    allelic_state = None
    if state is not None:
        allelic_state = {
            "id": _text(state.get("id"), "allelicState.id"),
            "label": _text(state.get("label"), "allelicState.label"),
        }
    return {
        "gene_symbol": _text(gene.get("symbol"), "gene symbol"),
        "hgnc_id": _text(gene.get("valueId"), "gene id"),
        "expressions": expressions,
        "allelic_state": allelic_state,
        "acmg_class": _optional_text(acmg, "acmg class"),
        "interpretation_status": _optional_text(genomic.get("interpretationStatus"), "status"),
    }


def reported_genetics(packet: dict) -> dict:
    """The packet's reported variants, never the interpretation's disease."""
    variants = []
    for interpretation in packet.get("interpretations") or []:
        diagnosis = interpretation.get("diagnosis") or {}
        for genomic in diagnosis.get("genomicInterpretations") or []:
            if len(variants) == REPORTED_VARIANTS_MAX:
                raise ProfileError("over_cap", f"reported_genetics: over {REPORTED_VARIANTS_MAX}")
            variants.append(_variant(genomic))
    return {"label": "reported", "used_in_rank": False, "variants": variants}


# --- leak checks ------------------------------------------------------------------------------


def check_matcher_input(view: dict, answer: dict, *, case_id: str, study_ids: list[str]) -> None:
    if set(view) != {"profile_id", "subject", "phenotypicFeatures"}:
        raise InvariantError(f"mask_input: the view has keys {sorted(view)}")
    leaks = mask_leaks(view, answer, case_id=case_id, study_ids=study_ids)
    if leaks:
        raise InvariantError("mask_input: " + "; ".join(leaks))


def _annotations(card: dict) -> list[dict]:
    parts = (card.get("shared"), card.get("mismatch"), card.get("discriminator"))
    return [part["annotation"] for part in parts if part and "annotation" in part]


def _exempted(result: dict) -> dict:
    """The result without the fields that may name a card's own source disease.

    A TAS row's `reference` cites its own disease's OMIM entry, so that one citation is exempt
    too; any other reference is checked.
    """
    out = copy.deepcopy({key: value for key, value in result.items() if key != "reported_genetics"})
    for card in out.get("cards", []):
        own = card.pop("disease", {}).get("omim_id")
        card.pop("mapping", None)
        for annotation in _annotations(card):
            annotation.pop("database_id", None)
            annotation.pop("disease_name", None)
            cited = annotation.get("reference", "").split(";")
            annotation["reference"] = ";".join(ref for ref in cited if ref != own)
    return out


def _names(value) -> list[str]:
    return [value] if isinstance(value, str) else list(value)


def _check_withheld(result: dict, withheld: dict) -> None:
    """Every withheld id and every name of it, as a whole token, nowhere outside the genetics."""
    needles = dict.fromkeys(
        needle.lower()
        for disease_id, names in withheld.items()
        for needle in (disease_id, *_names(names))
        if needle
    )
    patterns = [
        (needle, re.compile(rf"(?<![0-9a-z]){re.escape(needle)}(?![0-9a-z])")) for needle in needles
    ]
    outside = {key: value for key, value in result.items() if key != "reported_genetics"}
    for path, text in _strings(outside):
        lowered = text.lower()
        for needle, pattern in patterns:
            if pattern.search(lowered):
                raise InvariantError(f"family_withheld: {needle!r} at {path}")


def check_explanation(
    result: dict, answer: dict, *, case_id: str, study_ids: list[str], withheld: dict
) -> None:
    """`withheld`: each withheld OMIM id and each MONDO id mapped to it -> its name or names."""
    for card in result.get("cards", []):
        for annotation in _annotations(card):
            if annotation["database_id"] != card["disease"]["omim_id"]:
                raise InvariantError(
                    f"annotation_disease: rank {card['rank']} cites {annotation['database_id']}"
                )
    leaks = mask_leaks(_exempted(result), answer, case_id=case_id, study_ids=study_ids)
    if leaks:
        raise InvariantError("mask_output: " + "; ".join(leaks))
    for path, text in _strings(result.get("reported_genetics", {})):
        if "OMIM:" in text.upper() or "MONDO:" in text.upper():
            raise InvariantError(f"mask_output: reported_genetics names a disease id at {path}")
    _check_withheld(result, withheld)


# --- mapping and donor drugs ------------------------------------------------------------------


def _disease_list_rows(path: Path) -> list[tuple]:
    con = duckdb.connect(config={"memory_limit": DUCKDB_MEMORY_LIMIT, "threads": DUCKDB_THREADS})
    try:
        rows = con.execute(
            "SELECT id, name, crossreferences, deleted FROM read_parquet(?) ORDER BY id LIMIT ?",
            [str(path), DISEASE_LIST_ROWS_MAX + 1],
        ).fetchall()
    finally:
        con.close()
    if len(rows) > DISEASE_LIST_ROWS_MAX:
        raise ProfileError("over_cap", f"disease_list: over {DISEASE_LIST_ROWS_MAX} rows")
    return rows


def _donor_results(mondo_ids: list[str], nodes_sha256: str) -> dict[str, dict]:
    """007d's treatment-overlap result (controls only, top_k 0) for each mapped card disease."""
    if not mondo_ids:
        return {}
    manifest = json.loads((RAW / "matrix_manifest.json").read_text(encoding="utf-8"))
    sources = LocalSources.open_local()
    try:
        configure_duckdb(sources.store.con)
        known = load_knowledge_bounded(sources, timeout_s=KNOWLEDGE_QUERY_S_MAX)
        out = {}
        for mondo_id in mondo_ids:  # at most CARDS_MAX
            result = treatment_overlap(
                sources,
                known,
                mondo_id,
                top_k=0,
                nodes_sha256=nodes_sha256,
                matrix_last_modified=manifest["last_modified"],
            )
            out[mondo_id] = dataclasses.asdict(result)
    finally:
        sources.store.close()
    return out


def _with_extras(cards: list[dict], mapping: dict, pins: dict[str, dict]) -> list:
    one = [
        mapping[c["disease"]["omim_id"]]
        for c in cards
        if len(mapping.get(c["disease"]["omim_id"], [])) == 1
    ]
    donors = _donor_results(sorted({m[0][0] for m in one}), pins["primekg_nodes"]["pin"]["value"])
    return [
        {**card, **card_extras(card["disease"]["omim_id"], mapping=mapping, donors=donors)}
        for card in cards
    ]


# --- the run ----------------------------------------------------------------------------------


def _universe(spec_inputs: dict[str, dict]):
    with open(input_path(spec_inputs["hpo_ontology"]), encoding="utf-8") as handle:
        ontology = load_ontology(json.load(handle))
    with open(input_path(spec_inputs["hpo_annotations"]), encoding="utf-8", newline="") as handle:
        universe = load_universe(handle, ontology)
    return ontology, universe


def _withheld(universe, answer: dict, mode: str, mapping: dict) -> dict[str, list[str]]:
    """Withheld OMIM ids and the MONDO ids mapped to them -> every name each goes by."""
    if mode == "universe_full":
        return {}
    out: dict[str, list[str]] = {}
    for disease_id in answer["family_diagnosis_ids"]:
        disease = universe.diseases.get(disease_id)
        names = list(disease.names) if disease is not None else []
        if disease_id == answer["diagnosis_id"]:
            names.append(answer["diagnosis_label"])
        out[disease_id] = names
        for mondo_id, mondo_name in mapping.get(disease_id, []):
            out.setdefault(mondo_id, []).append(mondo_name)
    return out


def _protocol_and_inputs(case_id: str, protocol_version: int):
    if protocol_version != PROTOCOL_VERSION:
        raise ProfileError(
            "invalid", f"protocol_version: {protocol_version} is not {PROTOCOL_VERSION}"
        )
    manifest_path, answer_key_path, spec_path = paths(PROTOCOL_VERSION)
    protocol = load_protocol(
        manifest_path, answer_key_path, spec_path, predecessor_path=paths(PROTOCOL_VERSION - 1)[0]
    )
    protocol.require_cases([case_id], purpose=PURPOSE)  # before the zip is opened
    spec_inputs = {item["name"]: item for item in read_json(spec_path)["inputs"]}
    pins = {name: check_pin(spec_inputs[name], input_path(spec_inputs[name])) for name in PIN_NAMES}
    protocol.require_inputs(list(pins.values()))
    return protocol, spec_inputs, pins


def record(case_id: str, *, mode: str, protocol_version: int) -> dict:
    if mode not in MODES:
        raise ProfileError("invalid", f"mode: {mode!r} is not one of {MODES}")
    protocol, spec_inputs, pins = _protocol_and_inputs(case_id, protocol_version)
    packet = read_packet(input_path(spec_inputs["phenopacket_store"]), case_id)
    answer = protocol.answers([case_id], purpose=PURPOSE)[case_id]
    (case,) = [c for c in protocol.cases("profile", purpose=PURPOSE) if c["case_id"] == case_id]
    study_ids = case["study_ids"]
    view = mask_phenopacket(
        packet, protocol_id=protocol.manifest["protocol_id"], protocol_version=protocol.version
    )
    check_matcher_input(view, answer, case_id=case_id, study_ids=study_ids)

    ontology, universe = _universe(spec_inputs)
    mapping = map_omim(_disease_list_rows(input_path(spec_inputs["every_cure_disease_list"])))
    withheld = _withheld(universe, answer, mode, mapping)
    universe = withhold(universe, answer["family_diagnosis_ids"] if withheld else [])
    if set(withheld) & set(universe.diseases):
        raise InvariantError("family_withheld: a withheld disease reached the matcher")
    compared = compare(view, ontology, universe, cards_max=CARDS_MAX)

    profile = compared["profile"]
    result = {
        "schema_version": 1,
        "kind": "profile_comparison",
        "mode": mode,
        "profile": {
            "profile_id": view["profile_id"],
            "protocol": {
                "id": protocol.manifest["protocol_id"],
                "version": protocol.version,
                "manifest_hash": protocol.manifest["manifest_hash"],
            },
            "partition": PURPOSE,
            **profile,
        },
        "reported_genetics": reported_genetics(packet),  # read after the rank
        "universe": compared["universe"],
        "pins": {"inputs": list(pins.values()), "matcher": _matcher_pins()},
        "settings": dict(SETTINGS),
        "outcome": compared["outcome"],
        "abstain_reason": compared["abstain_reason"],
        "n_ranked": compared["n_ranked"],
        "cards": _with_extras(compared["cards"], mapping, pins),
        "licences": copy.deepcopy(LICENCES),
    }
    check_cards(result)
    check_explanation(result, answer, case_id=case_id, study_ids=study_ids, withheld=withheld)
    return result


def to_json(result: dict) -> str:
    text = json.dumps(result, sort_keys=True, indent=2, ensure_ascii=False) + "\n"
    n_bytes = len(text.encode("utf-8"))
    if n_bytes > RECORD_BYTES_MAX:
        raise ProfileError("over_cap", f"record_bytes: {n_bytes} over {RECORD_BYTES_MAX}")
    return text


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="stage1.profile_record", description=__doc__.splitlines()[0]
    )
    parser.add_argument("--case", required=True)
    parser.add_argument("--mode", required=True, choices=MODES)
    parser.add_argument("--protocol-version", required=True, type=int)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args(argv)
    text = to_json(record(args.case, mode=args.mode, protocol_version=args.protocol_version))
    with open(args.out, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
