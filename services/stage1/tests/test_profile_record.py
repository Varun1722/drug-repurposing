"""007c: the runner (stage1.profile_record) on the Gate B development case and its guards.

Written from the contract (docs/rolling-wave/heisenberg/slices/007-evidence-records.md, 007c) and the
implementer's answers to interface questions the contract leaves open (noted where used); the
implementation was not read. "Failure case N" is the 007c contract's numbering.

The case is Gate B development material: the protocol is loaded only through `load_protocol` and
read only with purpose "development". Tests that record the real case are skipped when the pinned
downloads are not on this machine; the purpose guard and the leak checks need only the frozen
protocol.
"""

import copy
import json
import shutil
import socket
import zipfile
from pathlib import Path

import duckdb
import pytest

import stage1.gate_b_protocol as gate_b_protocol
from stage1 import profile_match as pm
from stage1 import profile_record as pr
from stage1.gate_b_protocol import GATE_B, ProtocolError, load_protocol, paths
from stage1.paths import DB, ROOT

CASE = "PMID_27977582_male_child"
PROFILE_ID = "49cd7222fdb10536"
REPO = ROOT.parents[1]
RECORDED = REPO / "heisenberg" / "lib" / "recorded"
TINY_WIRE = REPO / "heisenberg" / "tests" / "fixtures" / "profile-comparison.tiny.json"
TINY_VIEW = ROOT / "tests" / "fixtures" / "profile_tiny" / "view.json"
RAW = GATE_B / "raw"
HPOA = RAW / "phenotype.hpoa"
REQUIRED = (RAW / "all_phenopackets.zip", RAW / "hp.json", HPOA, DB / "matrix.duckdb")
PINNED_INPUTS = {
    "hpo_ontology",
    "hpo_annotations",
    "phenopacket_store",
    "every_cure_disease_list",
    "every_cure_drug_list",
    "matrix_scores",
    "primekg_nodes",
}

needs_protocol = pytest.mark.skipif(
    not all(Path(path).is_file() for path in paths(2)), reason="Gate B protocol v2 is not frozen"
)
needs_downloads = pytest.mark.skipif(
    not all(path.is_file() for path in REQUIRED) or not all(Path(p).is_file() for p in paths(2)),
    reason="the pinned phenopackets, HPO files or MATRIX snapshot are not on this machine",
)


def _refuse(*args, **kwargs):
    raise AssertionError("007c must not touch the network")


def _block_sockets(patch: pytest.MonkeyPatch) -> None:
    for name in ("socket", "create_connection", "getaddrinfo"):
        patch.setattr(socket, name, _refuse)


def _invariant(prefix: str, call, *args, **kwargs) -> None:
    with pytest.raises(pm.InvariantError) as caught:
        call(*args, **kwargs)
    assert str(caught.value).startswith(prefix), str(caught.value)


# --- the protocol, read for development only ---------------------------------------------------


@pytest.fixture(scope="module")
def protocol():
    manifest, answer_key, spec = paths(2)
    return load_protocol(manifest, answer_key, spec, predecessor_path=paths(1)[0])


@pytest.fixture(scope="module")
def answer(protocol) -> dict:
    return protocol.answers([CASE], purpose="development")[CASE]


@pytest.fixture(scope="module")
def study_ids(protocol) -> list[str]:
    (case,) = [c for c in protocol.cases("profile", purpose="development") if c["case_id"] == CASE]
    return case["study_ids"]


@pytest.fixture(scope="module")
def spec_inputs() -> dict[str, dict]:
    spec = json.loads(Path(paths(2)[2]).read_text(encoding="utf-8"))
    return {item["name"]: item for item in spec["inputs"]}


# --- failure case 8: the purpose guard -------------------------------------------------------


@needs_protocol
@pytest.mark.parametrize("partition", ["calibration", "held_out"])
def test_a_case_outside_development_is_refused_before_the_zip_is_opened(
    protocol, partition, monkeypatch
):
    case_id = next(
        c["case_id"]
        for c in protocol.manifest["cases"]
        if c["partition"] == partition and c["track"] == "profile"
    )
    opened = []

    def refuse_zip(*args, **kwargs):
        opened.append(args)
        raise AssertionError("the phenopacket zip was opened")

    monkeypatch.setattr(zipfile, "ZipFile", refuse_zip)
    if hasattr(pr, "ZipFile"):  # `from zipfile import ZipFile`
        monkeypatch.setattr(pr, "ZipFile", refuse_zip)
    with pytest.raises(ProtocolError) as caught:
        pr.record(case_id, mode="universe_full", protocol_version=2)
    assert opened == []
    assert any(v.startswith("purpose:") for v in caught.value.violations), caught.value.violations


@needs_protocol
def test_an_unknown_case_is_refused(monkeypatch):
    monkeypatch.setattr(zipfile, "ZipFile", _refuse)
    with pytest.raises(ProtocolError) as caught:
        pr.record("PMID_0000000_nobody", mode="universe_full", protocol_version=2)
    assert any(v.startswith("unknown_case:") for v in caught.value.violations)


def test_case_mode_and_protocol_version_are_required_arguments():
    try:
        code = pr.main(["--case", CASE, "--mode", "universe_full"])
    except SystemExit as stop:
        code = stop.code
    assert code not in (0, None)


# --- failure case 6: masking at matcher input --------------------------------------------------


def _tiny_view() -> dict:
    return json.loads(TINY_VIEW.read_text(encoding="utf-8"))


@needs_protocol
def test_a_clean_view_passes_the_matcher_input_check(answer, study_ids):
    pr.check_matcher_input(_tiny_view(), answer, case_id=CASE, study_ids=study_ids)


@needs_protocol
@pytest.mark.parametrize("what", ["diagnosis_label", "diagnosis_id", "cohort", "study", "case_id"])
def test_a_view_with_a_withheld_value_put_back_is_refused(answer, study_ids, what):
    view = _tiny_view()
    if what == "study":
        view["phenotypicFeatures"].append({"description": f"see {study_ids[0]}"})
    elif what == "case_id":
        view["profile_id"] = CASE
    elif what == "cohort":
        view["phenotypicFeatures"][0]["type"]["id"] = answer["cohort"]
    else:
        view["subject"]["sex"] = answer[what]
    _invariant(
        "mask_input:", pr.check_matcher_input, view, answer, case_id=CASE, study_ids=study_ids
    )


@needs_downloads
def test_record_refuses_a_leaky_view_before_compare_runs(answer, monkeypatch):
    real_mask = gate_b_protocol.mask_phenopacket

    def leaky_mask(packet, **kwargs):
        view = real_mask(packet, **kwargs)
        view["subject"]["sex"] = answer["diagnosis_label"]
        return view

    compared = []

    def compare_spy(*args, **kwargs):
        compared.append(args)
        raise AssertionError("compare ran on a leaky view")

    monkeypatch.setattr(gate_b_protocol, "mask_phenopacket", leaky_mask)
    if hasattr(pr, "mask_phenopacket"):
        monkeypatch.setattr(pr, "mask_phenopacket", leaky_mask)
    monkeypatch.setattr(pm, "compare", compare_spy)
    if hasattr(pr, "compare"):
        monkeypatch.setattr(pr, "compare", compare_spy)
    _block_sockets(monkeypatch)
    _invariant("mask_input:", pr.record, CASE, mode="universe_full", protocol_version=2)
    assert compared == []


# --- the real case, recorded once per mode with sockets blocked ---------------------------------


@pytest.fixture(scope="module")
def recorded() -> dict[str, dict]:
    with pytest.MonkeyPatch.context() as patch:
        _block_sockets(patch)
        return {mode: pr.record(CASE, mode=mode, protocol_version=2) for mode in pr.MODES}


def _hpoa_names(ids: set[str]) -> dict[str, list[str]]:
    """id -> every distinct disease_name its pinned annotation rows give, in file order."""
    out: dict[str, list[str]] = {}
    with open(HPOA, encoding="utf-8") as lines:
        for line in lines:
            fields = line.split("\t")
            if fields[0] in ids and fields[1] not in out.setdefault(fields[0], []):
                out[fields[0]].append(fields[1])
    return out


def _disease_list_rows(path: Path) -> list[tuple]:
    con = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    try:
        return con.execute(
            "SELECT id, name, crossreferences, deleted FROM read_parquet(?)", [str(path)]
        ).fetchall()
    finally:
        con.close()


@pytest.fixture(scope="module")
def withheld(answer, spec_inputs) -> dict[str, list[str]]:
    """check_explanation's `withheld` (shape from the implementer, 2026-12-09): every withheld OMIM
    id with its annotation names (and the diagnosis label for the diagnosis), and every MONDO id the
    disease list maps them to, with its list name."""
    omim_ids = {*answer["family_diagnosis_ids"], answer["diagnosis_id"]}
    out = _hpoa_names(omim_ids)
    out.setdefault(answer["diagnosis_id"], []).append(answer["diagnosis_label"])
    mapping = pm.map_omim(_disease_list_rows(pr.input_path(spec_inputs["every_cure_disease_list"])))
    for omim_id in sorted(omim_ids):
        for mondo_id, name in mapping.get(omim_id, []):
            out.setdefault(mondo_id, []).append(name)
    return out


def _outside_genetics(result: dict) -> str:
    rest = {key: value for key, value in result.items() if key != "reported_genetics"}
    return json.dumps(rest, ensure_ascii=False)


# --- failure case 11: replay ---------------------------------------------------------------------


@needs_downloads
@pytest.mark.parametrize("mode", ["universe_full", "family_withheld"])
def test_both_recorded_files_replay_byte_for_byte_without_network(recorded, mode):
    path = RECORDED / f"profile-comparison.{PROFILE_ID}.{mode}.json"
    assert pr.to_json(recorded[mode]).encode("utf-8") == path.read_bytes()


@needs_downloads
def test_a_pinned_file_one_byte_off_is_refused(spec_inputs, tmp_path):
    # Interface (implementer, 2026-12-09): `check_pin(item, path)` checks one spec v2 input and
    # returns its wire pins entry; `input_path(item)` is where record() reads it.
    item = spec_inputs["hpo_ontology"]
    real = pr.input_path(item)
    assert pr.check_pin(item, real) == {
        key: item[key] for key in ("name", "version", "pin", "first_available", "licence")
    }
    copied = tmp_path / "hp.json"
    shutil.copyfile(real, copied)
    data = bytearray(copied.read_bytes())
    data[-1] ^= 1
    copied.write_bytes(bytes(data))
    with pytest.raises(pm.ProfileError) as caught:
        pr.check_pin(item, copied)
    assert caught.value.kind == "invalid"
    assert str(caught.value).startswith("input_pin:")


@needs_downloads
def test_record_reads_its_pinned_files_through_the_pin_check(spec_inputs, tmp_path, monkeypatch):
    real_path = pr.input_path
    copied = tmp_path / "hp.json"
    shutil.copyfile(real_path(spec_inputs["hpo_ontology"]), copied)
    with open(copied, "a", encoding="utf-8") as tail:
        tail.write(" ")

    def one_off(item):
        return copied if item["name"] == "hpo_ontology" else real_path(item)

    monkeypatch.setattr(pr, "input_path", one_off)
    _block_sockets(monkeypatch)
    with pytest.raises(pm.ProfileError) as caught:
        pr.record(CASE, mode="universe_full", protocol_version=2)
    assert caught.value.kind == "invalid"
    assert str(caught.value).startswith("input_pin:")


@needs_protocol
def test_a_missing_pinned_file_is_refused(spec_inputs, tmp_path):
    with pytest.raises(pm.ProfileError) as caught:
        pr.check_pin(spec_inputs["hpo_annotations"], tmp_path / "phenotype.hpoa")
    assert caught.value.kind == "invalid"
    assert str(caught.value).startswith("input_pin:")


# --- the real results ------------------------------------------------------------------------------


@needs_downloads
def test_the_real_universe_full_result(recorded):
    result = recorded["universe_full"]
    assert result["schema_version"] == 1
    assert result["kind"] == "profile_comparison"
    assert result["mode"] == "universe_full"
    assert result["profile"]["profile_id"] == PROFILE_ID
    assert result["profile"]["partition"] == "development"
    assert result["profile"]["protocol"]["version"] == 2
    assert result["universe"]["n_diseases"] == 8_463
    assert result["universe"]["n_rows"] == 149_069
    assert result["universe"]["n_withheld"] == 0
    assert result["n_ranked"] == 8_463
    assert result["outcome"] == "analogues"
    assert len(result["cards"]) == pm.CARDS_MAX
    assert result["settings"] == pm.SETTINGS
    assert {item["name"] for item in result["pins"]["inputs"]} == PINNED_INPUTS
    assert [m["path"] for m in result["pins"]["matcher"]] == [
        "services/stage1/src/stage1/profile_match.py",
        "services/stage1/src/stage1/profile_record.py",
    ]
    genetics = result["reported_genetics"]
    assert (genetics["label"], genetics["used_in_rank"]) == ("reported", False)
    assert genetics["variants"]
    text = json.dumps(genetics)
    assert "OMIM:" not in text and "MONDO:" not in text


@needs_downloads
def test_the_real_family_withheld_result_names_no_identity(recorded, answer, withheld):
    result = recorded["family_withheld"]
    family = [*answer["family_diagnosis_ids"], answer["diagnosis_id"]]
    assert result["outcome"] == "analogues"
    assert result["abstain_reason"] is None
    assert result["cards"]
    n_withheld = result["universe"]["n_withheld"]
    assert 1 <= n_withheld <= len(answer["family_diagnosis_ids"])
    assert result["n_ranked"] == 8_463 - n_withheld
    text = _outside_genetics(result)
    for disease_id in family:
        assert disease_id not in text
    names = {name.lower() for names in withheld.values() for name in names}
    assert not [c for c in result["cards"] if c["disease"]["name"].lower() in names]


# --- failure case 7: masking at explanation output ----------------------------------------------


@needs_downloads
def test_both_real_results_pass_the_explanation_check(recorded, answer, study_ids, withheld):
    pr.check_explanation(
        recorded["universe_full"], answer, case_id=CASE, study_ids=study_ids, withheld={}
    )
    pr.check_explanation(
        recorded["family_withheld"], answer, case_id=CASE, study_ids=study_ids, withheld=withheld
    )


@needs_downloads
@pytest.mark.parametrize(
    ("place", "what"),
    [
        (("shared", "mica", "term"), "cohort"),
        (("shared", "finding", "term"), "study"),
        (("shared", "mica", "term"), "case_id"),
        (("shared", "annotation", "reference"), "study"),
    ],
)
def test_a_card_carrying_a_withheld_value_is_refused(recorded, answer, study_ids, place, what):
    result = copy.deepcopy(recorded["universe_full"])
    value = {"cohort": answer["cohort"], "study": study_ids[0], "case_id": CASE}[what]
    target = result["cards"][0]
    for key in place[:-1]:
        target = target[key]
    target[place[-1]] = value
    _invariant(
        "mask_output:",
        pr.check_explanation,
        result,
        answer,
        case_id=CASE,
        study_ids=study_ids,
        withheld={},
    )


@needs_downloads
def test_an_annotation_naming_another_disease_is_refused(recorded, answer, study_ids):
    result = copy.deepcopy(recorded["universe_full"])
    cards = result["cards"]
    cards[0]["shared"]["annotation"]["database_id"] = cards[1]["disease"]["omim_id"]
    _invariant(
        "annotation_disease:",
        pr.check_explanation,
        result,
        answer,
        case_id=CASE,
        study_ids=study_ids,
        withheld={},
    )


@needs_downloads
def test_the_reference_exemption_is_only_for_the_cards_own_disease(recorded, answer, study_ids):
    # A card may name the true disease only as its own source disease: on any other card the
    # diagnosis id is a leak, even in an annotation's reference.
    result = copy.deepcopy(recorded["universe_full"])
    card = next(c for c in result["cards"] if c["disease"]["omim_id"] != answer["diagnosis_id"])
    card["shared"]["annotation"]["reference"] = answer["diagnosis_id"]
    _invariant(
        "mask_output:",
        pr.check_explanation,
        result,
        answer,
        case_id=CASE,
        study_ids=study_ids,
        withheld={},
    )


@needs_downloads
def test_reported_genetics_naming_a_disease_id_is_refused(recorded, answer, study_ids):
    result = copy.deepcopy(recorded["universe_full"])
    result["reported_genetics"]["variants"][0]["gene_symbol"] = "MONDO:0000001"
    _invariant(
        "mask_output:",
        pr.check_explanation,
        result,
        answer,
        case_id=CASE,
        study_ids=study_ids,
        withheld={},
    )


def _first_with_group(result: dict) -> dict:
    return next(c for c in result["cards"] if c["donor_drugs"]["group"] is not None)


# Each edit names a withheld disease somewhere a card is otherwise allowed to name a disease.
FAMILY_LEAKS = {
    "disease_id": lambda r, omim, name, mondo, mname: r["cards"][0]["disease"].update(name=omim),
    "disease_name_upper": lambda r, omim, name, mondo, mname: r["cards"][0]["disease"].update(
        name=name.upper()
    ),
    "disease_name_subtype": lambda r, omim, name, mondo, mname: r["cards"][0]["disease"].update(
        name=f"{name}, type 1"
    ),
    "mapping": lambda r, omim, name, mondo, mname: r["cards"][0]["mapping"].update(
        mondo=[{"mondo_id": mondo, "name": mname}]
    ),
    "annotation_name": lambda r, omim, name, mondo, mname: r["cards"][0]["shared"][
        "annotation"
    ].update(disease_name=name),
    "donor_group": lambda r, omim, name, mondo, mname: _first_with_group(r)["donor_drugs"]["group"][
        "member_mondo_ids"
    ].append(mondo),
}


@needs_downloads
@pytest.mark.parametrize("how", sorted(FAMILY_LEAKS))
def test_a_family_withheld_result_naming_the_withheld_disease_is_refused(
    recorded, answer, study_ids, withheld, how
):
    # The card's disease block, mapping and annotation names are exempt from the mask-leak scan,
    # so only the family rule sees these.
    result = copy.deepcopy(recorded["family_withheld"])
    omim = answer["diagnosis_id"]
    mondo = next(key for key in withheld if key.startswith("MONDO:"))
    FAMILY_LEAKS[how](result, omim, withheld[omim][0], mondo, withheld[mondo][0])
    _invariant(
        "family_withheld:",
        pr.check_explanation,
        result,
        answer,
        case_id=CASE,
        study_ids=study_ids,
        withheld=withheld,
    )


# --- failure case 10: the recorded file cap -------------------------------------------------------


def test_to_json_writes_the_wire_bytes():
    text = TINY_WIRE.read_text(encoding="utf-8")
    assert pr.to_json(json.loads(text)) == text


def test_a_result_over_256_kib_is_over_cap():
    result = json.loads(TINY_WIRE.read_text(encoding="utf-8"))
    result["licences"][0]["notice"] = "x" * pr.RECORD_BYTES_MAX
    with pytest.raises(pm.ProfileError) as caught:
        pr.to_json(result)
    assert caught.value.kind == "over_cap"
    assert pr.RECORD_BYTES_MAX == 256 * 1024
    assert pr.MODES == ("universe_full", "family_withheld")


# --- the runner's own guards (review round 1) -------------------------------------------------


@pytest.mark.parametrize(
    ("kwargs", "prefix"),
    [
        ({"mode": "universe_full", "protocol_version": 1}, "protocol_version:"),
        ({"mode": "family", "protocol_version": 2}, "mode:"),
    ],
)
def test_record_refuses_another_protocol_version_or_mode_before_reading(
    kwargs, prefix, monkeypatch
):
    monkeypatch.setattr(pr, "load_protocol", _refuse, raising=False)
    monkeypatch.setattr(zipfile, "ZipFile", _refuse)
    with pytest.raises(pm.ProfileError) as caught:
        pr.record(CASE, **kwargs)
    assert caught.value.kind == "invalid"
    assert str(caught.value).startswith(prefix)


def _zip(path: Path, members: dict[str, dict]) -> Path:
    with zipfile.ZipFile(path, "w") as archive:
        for name, packet in members.items():
            archive.writestr(name, json.dumps(packet))
    return path


def test_read_packet_reads_the_member_named_after_the_case(tmp_path):
    path = _zip(
        tmp_path / "packets.zip",
        {f"store/{CASE}.json": {"id": CASE}, "store/PMID_1_other.json": {"id": "PMID_1_other"}},
    )
    assert pr.read_packet(path, CASE) == {"id": CASE}


@pytest.mark.parametrize(
    "members",
    [
        {f"store/{CASE}.json": {"id": "PMID_1_other"}},  # named after the case, holds another
        {"store/PMID_1_other.json": {"id": CASE}},  # no member named after the case
        {f"a/{CASE}.json": {"id": CASE}, f"b/{CASE}.json": {"id": CASE}},  # two
    ],
    ids=["another_id", "no_member", "two_members"],
)
def test_read_packet_refuses_a_member_that_is_not_exactly_the_case(tmp_path, members):
    path = _zip(tmp_path / "packets.zip", members)
    with pytest.raises(pm.ProfileError) as caught:
        pr.read_packet(path, CASE)
    assert caught.value.kind == "invalid"
    assert str(caught.value).startswith("packet:")


def _variant(n: int) -> dict:
    return {
        "subjectOrBiosampleId": "proband",
        "interpretationStatus": "CAUSATIVE",
        "variantInterpretation": {
            "acmgPathogenicityClassification": "PATHOGENIC",
            "variationDescriptor": {
                "id": f"var{n}",
                "geneContext": {"valueId": "HGNC:99999", "symbol": "TINY1"},
                "expressions": [{"syntax": "hgvs.c", "value": f"NM_000000.1:c.{n}G>A"}],
                "allelicState": {"id": "GENO:0000135", "label": "heterozygous"},
            },
        },
    }


def _packet_with_variants(n: int) -> dict:
    # Split over two interpretations: the cap counts variants across all of them.
    half = n // 2
    return {
        "id": CASE,
        "interpretations": [
            {
                "id": "i1",
                "diagnosis": {"genomicInterpretations": [_variant(k) for k in range(half)]},
            },
            {
                "id": "i2",
                "diagnosis": {"genomicInterpretations": [_variant(k) for k in range(half, n)]},
            },
        ],
    }


def test_reported_variants_over_the_cap():
    assert pr.REPORTED_VARIANTS_MAX == 50
    genetics = pr.reported_genetics(_packet_with_variants(50))
    assert len(genetics["variants"]) == 50
    with pytest.raises(pm.ProfileError) as caught:
        pr.reported_genetics(_packet_with_variants(51))
    assert caught.value.kind == "over_cap"


def test_disease_list_rows_over_the_cap(tmp_path, monkeypatch):
    # 100,001 real rows would be a 100k-row parquet for one check, so the cap is lowered to 2 and
    # three rows are written. `_disease_list_rows(path)` is private (implementer, 2026-12-09).
    path = tmp_path / "disease_list.parquet"
    con = duckdb.connect(config={"memory_limit": "1GB", "threads": 2})
    try:
        con.execute(
            "COPY (SELECT * FROM (VALUES"
            " ('MONDO:0100001', 'one', 'OMIM:100001', false),"
            " ('MONDO:0100002', 'two', 'OMIM:100002', false),"
            " ('MONDO:0100003', 'three', 'OMIM:100003', false)"
            ") AS t(id, name, crossreferences, deleted)) TO ? (FORMAT parquet)",
            [str(path)],
        )
    finally:
        con.close()
    monkeypatch.setattr(pr, "DISEASE_LIST_ROWS_MAX", 3)
    assert len(list(pr._disease_list_rows(path))) == 3
    monkeypatch.setattr(pr, "DISEASE_LIST_ROWS_MAX", 2)
    with pytest.raises(pm.ProfileError) as caught:
        pr._disease_list_rows(path)
    assert caught.value.kind == "over_cap"


@needs_downloads
def test_an_input_first_available_after_the_cutoff_is_refused_before_the_zip(monkeypatch):
    real = pr.check_pin

    def late(item, path):
        entry = real(item, path)
        if entry["name"] == "hpo_annotations":
            entry = {**entry, "first_available": "2099-01-01"}
        return entry

    monkeypatch.setattr(pr, "check_pin", late)
    monkeypatch.setattr(zipfile, "ZipFile", _refuse)
    _block_sockets(monkeypatch)
    with pytest.raises(ProtocolError):
        pr.record(CASE, mode="universe_full", protocol_version=2)


@needs_downloads
def test_record_runs_the_card_checks(monkeypatch):
    real = pr.card_extras

    def one_without_mondo(omim_id, **kwargs):
        extras = real(omim_id, **kwargs)
        extras["mapping"] = {"label": "curated", "status": "one", "mondo": []}
        return extras

    monkeypatch.setattr(pr, "card_extras", one_without_mondo)
    _block_sockets(monkeypatch)
    _invariant("mapping_status:", pr.record, CASE, mode="universe_full", protocol_version=2)


@needs_downloads
def test_record_runs_the_explanation_check(answer, monkeypatch):
    licences = copy.deepcopy(pr.LICENCES)
    licences[0]["notice"] += f" Collected by {answer['cohort']}."
    monkeypatch.setattr(pr, "LICENCES", licences)
    _block_sockets(monkeypatch)
    _invariant("mask_output:", pr.record, CASE, mode="universe_full", protocol_version=2)


@needs_downloads
def test_record_refuses_a_family_mask_that_withholds_nothing(monkeypatch):
    monkeypatch.setattr(pr, "withhold", lambda universe, disease_ids: universe)
    _block_sockets(monkeypatch)
    _invariant("family_withheld:", pr.record, CASE, mode="family_withheld", protocol_version=2)
