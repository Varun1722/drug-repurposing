"""007c: the pure profile matcher (stage1.profile_match) on the hand-built world.

Written from the contract (docs/rolling-wave/heisenberg/slices/007-evidence-records.md, 007c) and
tests/fixtures/profile_tiny/ only; the implementation was not read. "Failure case N" is the 007c
contract's numbering. Every expected number is the hand computation in profile_tiny/README.md.
"""

import copy
import json
from pathlib import Path

import pytest

from stage1 import profile_match as pm

TINY = Path(__file__).parent / "fixtures" / "profile_tiny"
HEADER = (
    "database_id\tdisease_name\tqualifier\thpo_id\treference\tevidence\tonset\tfrequency\tsex\t"
    "modifier\taspect\tbiocuration\n"
)
EXPECTED = (
    ("universe_full", "view.json", 10, False),
    ("cards_max_2", "view.json", 2, False),
    ("family_withheld", "view.json", 10, True),
    ("absent_unassessed", "view.absent_unassessed.json", 10, False),
    ("conflict", "view.conflict.json", 10, False),
    ("single", "view.single.json", 10, False),
    ("abstain", "view.abstain.json", 10, False),
)
WITHHELD_NAMES = ("Tiny disease one", "Tiny disease four")


def _json(name: str):
    return json.loads((TINY / name).read_text(encoding="utf-8"))


def _hpoa_lines() -> list[str]:
    # The lines a file iterator yields, newline kept.
    return (TINY / "phenotype.hpoa").read_text(encoding="utf-8").splitlines(keepends=True)


EXTRAS = _json("extras.json")
ONTOLOGY = pm.load_ontology(_json("hp.json"))


def _universe():
    return pm.load_universe(_hpoa_lines(), ONTOLOGY)


def _mapping() -> dict:
    return pm.map_omim(tuple(row) for row in EXTRAS["disease_list_rows"])


def _plain(value):
    """Tuples to lists, as the wire has them."""
    return json.loads(json.dumps(value))


def _build(view: dict, cards_max: int, universe) -> dict:
    out = pm.compare(view, ONTOLOGY, universe, cards_max=cards_max)
    mapping = _mapping()
    for card in out["cards"]:
        card.update(
            pm.card_extras(card["disease"]["omim_id"], mapping=mapping, donors=EXTRAS["donors"])
        )
    return _plain(out)


def _ranking(result: dict) -> list[tuple]:
    return [
        (c["disease"]["omim_id"], c["rank"], c["rank_lo"], c["rank_hi"], c["resemblance"])
        for c in result["cards"]
    ]


def _hp(n: int) -> str:
    return f"HP:{n:07d}"


def _node(term: str, **extra) -> dict:
    return {
        "id": "http://purl.obolibrary.org/obo/" + term.replace(":", "_"),
        "lbl": f"term {term}",
        "type": "CLASS",
        **extra,
    }


def _edge(sub: str, obj: str) -> dict:
    url = "http://purl.obolibrary.org/obo/"
    return {"sub": url + sub.replace(":", "_"), "pred": "is_a", "obj": url + obj.replace(":", "_")}


def _ontology_json(extra_terms: list[str], *, chain: bool = False) -> dict:
    """Root HP:0000001, Phenotypic abnormality HP:0000118, and the extra terms under it (each the
    child of the one before when `chain`)."""
    nodes = [_node("HP:0000001"), _node("HP:0000118")]
    edges = [_edge("HP:0000118", "HP:0000001")]
    parent = "HP:0000118"
    for term in extra_terms:
        nodes.append(_node(term))
        edges.append(_edge(term, parent))
        if chain:
            parent = term
    return {
        "graphs": [{"id": "http://purl.obolibrary.org/obo/hp.json", "nodes": nodes, "edges": edges}]
    }


def _row(disease: str, term: str, *, name: str = "made-up disease") -> str:
    return f"{disease}\t{name}\t\t{term}\tPMID:1\tPCS\t\t\t\t\tP\tHPO:tiny[2026-01-01]\n"


def _view(terms: list[str]) -> dict:
    return {
        "profile_id": "0123456789abcdef",
        "subject": {},
        "phenotypicFeatures": [{"type": {"id": term}} for term in terms],
    }


def _profile_error(kind: str, call, *args, **kwargs) -> pm.ProfileError:
    with pytest.raises(pm.ProfileError) as caught:
        call(*args, **kwargs)
    assert caught.value.kind == kind, str(caught.value)
    return caught.value


# --- failure case 1: the hand-built world equals its hand computation ---------------------------


@pytest.mark.parametrize(("name", "view", "cards_max", "family"), EXPECTED)
def test_hand_built_world_equals_its_hand_computation(name, view, cards_max, family):
    universe = _universe()
    if family:
        universe = pm.withhold(universe, EXTRAS["withheld_family"])
    assert _build(_json(view), cards_max, universe) == _json(f"expected.{name}.json")


def test_settings_and_constants_are_the_contracts():
    assert pm.SETTINGS == {
        "similarity": "resnik_bma_symmetric_observed_only",
        "ic_basis": "annotation_universe_diseases",
        "mica_tie_break": "more_ancestors_then_lowest_id",
        "score_decimals": 9,
        "tie_break": "score_desc_then_omim_id_asc",
        "identity_rule": "never_named_by_matcher",
        "cards_max": 10,
        "features_max": 300,
        "donor_drugs_max": 20,
        "borrowed_max": 5,
    }
    assert (pm.FEATURES_MAX, pm.CARDS_MAX, pm.DONOR_DRUGS_MAX, pm.BORROWED_MAX) == (300, 10, 20, 5)
    assert pm.SCORE_DECIMALS == 9
    assert pm.ONTOLOGY_TERMS_MAX == 50_000
    assert (pm.UNIVERSE_DISEASES_MAX, pm.UNIVERSE_ROWS_MAX, pm.DISEASE_TERMS_MAX) == (
        20_000,
        500_000,
        1_000,
    )


def test_compare_does_not_touch_its_inputs():
    view, universe = _json("view.json"), _universe()
    before = copy.deepcopy(view)
    first = _plain(pm.compare(view, ONTOLOGY, universe, cards_max=10))
    assert view == before
    assert _plain(pm.compare(view, ONTOLOGY, universe, cards_max=10)) == first


# --- failure case 2: ambiguity ------------------------------------------------------------------


def test_equal_scores_share_one_span_in_id_order():
    result = _build(_json("view.json"), 10, _universe())
    tied = [
        (c["disease"]["omim_id"], c["rank"], c["rank_lo"], c["rank_hi"])
        for c in result["cards"][1:]
    ]
    assert tied == [
        ("OMIM:100001", 2, 2, 4),
        ("OMIM:100003", 3, 2, 4),
        ("OMIM:100004", 4, 2, 4),
    ]
    assert {c["resemblance"]["score"] for c in result["cards"][1:]} == {0.34657359}


def test_a_cut_inside_a_tie_keeps_the_lowest_id_and_shows_the_tie_continues():
    result = _build(_json("view.json"), 2, _universe())
    assert [c["disease"]["omim_id"] for c in result["cards"]] == ["OMIM:100002", "OMIM:100001"]
    assert result["cards"][1]["rank_hi"] == 4
    assert result["n_ranked"] == 4


def test_map_omim_reads_crossreferences_of_live_rows_only():
    # OMIM:100004's only row is deleted; "" and None crossreferences map nothing; other prefixes
    # (UMLS, Orphanet) are not OMIM ids; OMIM:100003 has two MONDO ids, sorted.
    assert _plain(_mapping()) == {
        "OMIM:100001": [["MONDO:0100001", "tiny disease one"]],
        "OMIM:100002": [["MONDO:0100002", "tiny disease two"]],
        "OMIM:100003": [
            ["MONDO:0100031", "tiny disease three a"],
            ["MONDO:0100032", "tiny disease three b"],
        ],
    }


@pytest.mark.parametrize(
    ("omim_id", "status", "mondo", "donor_status"),
    [
        ("OMIM:100004", "none", [], "no_mapping"),
        (
            "OMIM:100003",
            "many",
            [
                {"mondo_id": "MONDO:0100031", "name": "tiny disease three a"},
                {"mondo_id": "MONDO:0100032", "name": "tiny disease three b"},
            ],
            "ambiguous_mapping",
        ),
        ("OMIM:999999", "none", [], "no_mapping"),  # in no disease-list row at all
    ],
)
def test_unmapped_and_ambiguous_ids_have_no_donor_drugs(omim_id, status, mondo, donor_status):
    extras = _plain(pm.card_extras(omim_id, mapping=_mapping(), donors=EXTRAS["donors"]))
    assert extras["mapping"] == {"label": "curated", "status": status, "mondo": mondo}
    assert extras["donor_drugs"] == {
        "label": "curated",
        "status": donor_status,
        "group": None,
        "n_total": 0,
        "drugs": [],
    }


# --- failure case 3: the family withheld ------------------------------------------------------


def test_family_withheld_removes_the_family_from_cards_and_ic():
    full = _universe()
    reduced = pm.withhold(full, EXTRAS["withheld_family"])
    result = _build(_json("view.json"), 10, reduced)
    assert result["outcome"] == "analogues"
    assert result["universe"]["n_withheld"] == 2
    assert result["universe"]["n_diseases"] == 2
    text = json.dumps(result).lower()
    for withheld in [*EXTRAS["withheld_family"], *WITHHELD_NAMES]:
        assert withheld.lower() not in text
    # IC is over the reduced universe: HP:0100021 is now in both remaining diseases (N = 2).
    ics = {f["hpo_id"]: f["ic"] for f in result["profile"]["findings"]}
    assert ics["HP:0100021"] == 0
    # withhold is a copy: the full universe still scores four diseases.
    assert _build(_json("view.json"), 10, full) == _json("expected.universe_full.json")


def test_withhold_counts_only_the_diseases_present():
    reduced = pm.withhold(_universe(), ["OMIM:100001", "OMIM:999999"])
    result = pm.compare(_json("view.json"), ONTOLOGY, reduced, cards_max=10)
    assert result["universe"]["n_withheld"] == 1
    assert result["universe"]["n_diseases"] == 3


# --- failure case 4: absent -> unassessed ------------------------------------------------------


def test_an_absent_finding_made_unassessed_loses_its_contradiction_and_becomes_a_discriminator():
    with_absent = _build(_json("view.json"), 10, _universe())
    view = _json("view.json")
    del view["phenotypicFeatures"][2]  # the one absent finding, HP:0100011
    without = _build(view, 10, _universe())
    assert _ranking(without) == _ranking(with_absent)
    contradicted = [
        c["disease"]["omim_id"]
        for c in with_absent["cards"]
        if c["mismatch"]["kind"] == "contradiction"
    ]
    assert contradicted == ["OMIM:100001", "OMIM:100004"]
    assert all(c["mismatch"]["kind"] != "contradiction" for c in without["cards"])
    for card in without["cards"]:
        if card["disease"]["omim_id"] in contradicted:
            assert card["discriminator"]["kind"] == "unassessed"
            assert card["discriminator"]["annotation"]["hpo_id"] == "HP:0100011"


# --- donor drugs (failure case 5, write side) ---------------------------------------------------


def test_donor_drugs_copy_three_fields_of_the_first_twenty_controls():
    extras = _plain(pm.card_extras("OMIM:100001", mapping=_mapping(), donors=EXTRAS["donors"]))
    donor = extras["donor_drugs"]
    assert donor["status"] == "known"
    assert donor["n_total"] == 22
    assert donor["group"] == EXTRAS["donors"]["MONDO:0100001"]["group"]
    assert len(donor["drugs"]) == 20
    assert [d["drug_ec_id"] for d in donor["drugs"]] == [f"EC:{n:05d}" for n in range(1, 21)]
    for drug in donor["drugs"]:
        assert set(drug) == {"drug_ec_id", "drug_name", "known_for_mondo_ids"}
    assert "EC:00099" not in json.dumps(extras)  # a scored row of 007d, never a control


def test_donor_drugs_are_in_drug_id_order_and_carry_no_score_of_any_source():
    donors = copy.deepcopy(EXTRAS["donors"])
    controls = donors["MONDO:0100001"]["controls"]
    controls.reverse()
    for control in controls:
        control.update(score=0.9, rank=1, percentile=99.0)
    extras = _plain(pm.card_extras("OMIM:100001", mapping=_mapping(), donors=donors))
    drugs = extras["donor_drugs"]["drugs"]
    assert [d["drug_ec_id"] for d in drugs] == [f"EC:{n:05d}" for n in range(1, 21)]
    assert all(set(d) == {"drug_ec_id", "drug_name", "known_for_mondo_ids"} for d in drugs)


def test_a_mapped_disease_with_no_known_drug():
    extras = _plain(pm.card_extras("OMIM:100002", mapping=_mapping(), donors=EXTRAS["donors"]))
    assert extras["donor_drugs"]["status"] == "no_known_drug"
    assert extras["donor_drugs"]["n_total"] == 0
    assert extras["donor_drugs"]["drugs"] == []


# --- card findings, each rule's direction and ties (review round 1) ----------------------------


def _card(result: dict, omim_id: str) -> dict:
    (card,) = [c for c in result["cards"] if c["disease"]["omim_id"] == omim_id]
    return card


def _features(observed: list[str], absent: list[str] = ()) -> dict:
    view = _view(observed)
    view["phenotypicFeatures"] += [{"type": {"id": t}, "excluded": True} for t in absent]
    return view


def test_unexplained_when_the_lowest_best_match_is_exact_and_another_is_not():
    # Contract as amended in review: the unexplained finding is the lowest best match among the
    # observed terms matched below their own IC. On OMIM:100003 HP:0000707 (IC 0) best-matches
    # exactly (MICA itself, IC 0) and HP:0100002 (IC ln 2) only through HP:0000118 (IC 0).
    result = _plain(
        pm.compare(_view(["HP:0000707", "HP:0100002"]), ONTOLOGY, _universe(), cards_max=10)
    )
    mismatch = _card(result, "OMIM:100003")["mismatch"]
    assert mismatch["kind"] == "unexplained"
    assert mismatch["finding"]["hpo_id"] == "HP:0100002"
    assert mismatch["annotation"]["hpo_id"] == "HP:0100012"  # equal MICA IC: lowest u
    assert mismatch["mica"]["hpo_id"] == "HP:0000118"


def test_an_absent_parent_contradicts_a_disease_annotated_with_its_child():
    result = _plain(
        pm.compare(_features(["HP:0100021"], ["HP:0100001"]), ONTOLOGY, _universe(), cards_max=10)
    )
    mismatch = _card(result, "OMIM:100001")["mismatch"]
    assert mismatch["kind"] == "contradiction"
    assert (mismatch["finding"]["hpo_id"], mismatch["finding"]["excluded"]) == ("HP:0100001", True)
    assert mismatch["annotation"]["hpo_id"] == "HP:0100002"
    assert mismatch["annotation"]["reference"] == "PMID:9000001"  # the first row is the evidence


def test_an_absent_child_does_not_contradict_a_disease_annotated_only_with_its_parent():
    lines = [*_hpoa_lines(), _row("OMIM:100005", "HP:0100001")]
    universe = pm.load_universe(lines, ONTOLOGY)
    view = _features(["HP:0100021"], ["HP:0100002"])
    result = _plain(pm.compare(view, ONTOLOGY, universe, cards_max=10))
    assert _card(result, "OMIM:100005")["mismatch"]["kind"] != "contradiction"
    assert _card(result, "OMIM:100001")["mismatch"]["kind"] == "contradiction"  # e itself


def test_an_observed_parent_does_not_assess_its_child():
    # Only HP:0100001 observed: OMIM:100001's HP:0100002 and HP:0100011 are both unassessed, each
    # in one other card (OMIM:100004) with IC ln 2, so the lowest id is the discriminator.
    result = _plain(pm.compare(_view(["HP:0100001"]), ONTOLOGY, _universe(), cards_max=10))
    discriminator = _card(result, "OMIM:100001")["discriminator"]
    assert discriminator["kind"] == "unassessed"
    assert discriminator["annotation"]["hpo_id"] == "HP:0100002"
    assert discriminator["annotation"]["reference"] == "PMID:9000001"
    assert discriminator["n_other_cards_with"] == 1
    assert discriminator["ic"] == 0.693147181


def test_shared_finding_ties_go_to_the_higher_term_ic_before_the_lowest_id():
    # On OMIM:100002 both best-match HP:0100003 through HP:0000924 (IC ln 4/3); IC(HP:0100002) =
    # ln 2 beats IC(HP:0000924) = ln 4/3 although HP:0000924 has the lower id.
    result = _plain(
        pm.compare(_view(["HP:0000924", "HP:0100002"]), ONTOLOGY, _universe(), cards_max=10)
    )
    shared = _card(result, "OMIM:100002")["shared"]
    assert shared["finding"]["hpo_id"] == "HP:0100002"
    assert shared["mica"]["hpo_id"] == "HP:0000924"
    assert shared["annotation"]["hpo_id"] == "HP:0100003"


def test_shared_finding_ties_with_equal_term_ic_go_to_the_lowest_id():
    # On OMIM:100001 HP:0100001 (via MICA HP:0100001) and HP:0100002 (exact) both best-match at
    # ln 2 and both have IC ln 2.
    result = _plain(
        pm.compare(_view(["HP:0100002", "HP:0100001"]), ONTOLOGY, _universe(), cards_max=10)
    )
    shared = _card(result, "OMIM:100001")["shared"]
    assert (shared["finding"]["hpo_id"], shared["finding"]["index"]) == ("HP:0100001", 1)
    assert shared["mica"]["hpo_id"] == "HP:0100001"
    assert shared["annotation"]["hpo_id"] == "HP:0100002"


# --- failure case 9: unmatched terms, conflicts, abstain ---------------------------------------


def test_unmatched_features_are_listed_with_their_reason_and_never_scored():
    result = _build(_json("view.json"), 10, _universe())
    assert [(u["index"], u["hpo_id"], u["reason"]) for u in result["profile"]["unmatched"]] == [
        (3, "HP:0100099", "obsolete"),
        (4, "HP:0000006", "not_phenotypic_abnormality"),
        (5, "HP:0199999", "not_in_ontology"),
        (6, None, "no_term_id"),
    ]
    assert [f["index"] for f in result["profile"]["findings"]] == [0, 1, 2]
    view = _json("view.json")
    view["phenotypicFeatures"] = view["phenotypicFeatures"][:3]
    assert _ranking(_build(view, 10, _universe())) == _ranking(result)


def test_a_conflict_is_listed_and_changes_nothing_else():
    full = _build(_json("view.json"), 10, _universe())
    conflict = _build(_json("view.conflict.json"), 10, _universe())
    assert conflict["profile"]["conflicts"] == [{"observed_index": 1, "absent_index": 7}]
    assert _ranking(conflict) == _ranking(full)


def test_an_absent_ancestor_of_an_observed_term_is_a_conflict():
    view = _json("view.json")
    view["phenotypicFeatures"].append({"type": {"id": "HP:0100001"}, "excluded": True})
    result = pm.compare(view, ONTOLOGY, _universe(), cards_max=10)
    assert _plain(result["profile"]["conflicts"]) == [{"observed_index": 0, "absent_index": 7}]


def test_no_matched_observed_finding_abstains_with_no_cards():
    result = _build(_json("view.abstain.json"), 10, _universe())
    assert result["outcome"] == "abstain"
    assert result["abstain_reason"] == "no_matched_observed_finding"
    assert result["cards"] == []


# --- the card invariants, checked on our own output (review round 1) ---------------------------


def _set_excluded(result: dict, index: int, excluded: bool) -> None:
    """`excluded` on the profile finding at `index` and on every card Finding naming it, so only
    the finding-kind rule can see the change."""
    stack: list = [result]
    while stack:
        item = stack.pop()
        if isinstance(item, list):
            stack += item
        elif isinstance(item, dict):
            if item.get("label") == "observed" and item.get("index") == index:
                item["excluded"] = excluded
            stack += item.values()


def _drop_first_card(r: dict) -> None:
    del r["cards"][0]


def _scores_ascend(r: dict) -> None:
    r["cards"][0]["resemblance"]["score"] = 0.3


def _span_misses_rank(r: dict) -> None:
    r["cards"][0]["rank_lo"] = r["cards"][0]["rank_hi"] = 2


def _equal_scores_other_span(r: dict) -> None:
    r["cards"][1]["rank_hi"] = 3


def _annotation_of_another_disease(r: dict) -> None:
    r["cards"][0]["shared"]["annotation"]["database_id"] = "OMIM:100001"


def _shared_finding_absent(r: dict) -> None:
    _set_excluded(r, 1, True)


def _finding_off_its_index(r: dict) -> None:
    r["cards"][0]["shared"]["finding"]["term"] = "Tiny head finding 2"


def _one_with_two_mondo_ids(r: dict) -> None:
    r["cards"][0]["mapping"]["mondo"].append({"mondo_id": "MONDO:0100099", "name": "another"})


def _unmapped_but_ambiguous(r: dict) -> None:
    r["cards"][3]["donor_drugs"]["status"] = "ambiguous_mapping"


def _more_drugs_than_total(r: dict) -> None:
    r["cards"][1]["donor_drugs"]["n_total"] = 1


def _group_without_the_mapped_id(r: dict) -> None:
    r["cards"][1]["donor_drugs"]["group"]["member_mondo_ids"] = ["MONDO:0100009"]


def _abstain_with_cards(r: dict) -> None:
    r["outcome"], r["abstain_reason"] = "abstain", "no_matched_observed_finding"


def _analogues_with_none(r: dict) -> None:
    r["cards"] = []


def _analogues_with_a_reason(r: dict) -> None:
    r["abstain_reason"] = "no_matched_observed_finding"


# Prefixes from the implementer (2026-12-09): one per rule of the contract's card invariants.
CARD_BREAKS = [
    ("rank_order:", _drop_first_card),
    ("rank_order:", _scores_ascend),
    ("rank_span:", _span_misses_rank),
    ("rank_span:", _equal_scores_other_span),
    ("annotation_disease:", _annotation_of_another_disease),
    ("finding_kind:", _shared_finding_absent),
    ("finding_index:", _finding_off_its_index),
    ("mapping_status:", _one_with_two_mondo_ids),
    ("donor_status:", _unmapped_but_ambiguous),
    ("donor_status:", _more_drugs_than_total),
    ("donor_status:", _group_without_the_mapped_id),
    ("outcome:", _abstain_with_cards),
    ("outcome:", _analogues_with_none),
    ("outcome:", _analogues_with_a_reason),
]


def test_check_cards_passes_the_hand_built_results():
    pm.check_cards(_build(_json("view.json"), 10, _universe()))
    pm.check_cards(_build(_json("view.abstain.json"), 10, _universe()))
    pm.check_cards(_plain(pm.compare(_json("view.json"), ONTOLOGY, _universe(), cards_max=10)))


@pytest.mark.parametrize(("prefix", "brk"), CARD_BREAKS, ids=[b.__name__ for _, b in CARD_BREAKS])
def test_check_cards_refuses_each_broken_rule(prefix, brk):
    result = _build(_json("view.json"), 10, _universe())
    brk(result)
    with pytest.raises(pm.InvariantError) as caught:
        pm.check_cards(result)
    assert str(caught.value).startswith(prefix), str(caught.value)


# --- scores are rounded before they are ordered (review round 1) -------------------------------


@pytest.mark.parametrize("step", [1e-12, -1e-12])
def test_float_noise_below_the_written_decimals_does_not_reorder_a_tie(step, monkeypatch):
    # Private seam named by the implementer: `_scores(similarity, observed, disease)` returns the
    # raw (profile_to_disease, disease_to_profile). Each call drifts by `step` more than the last,
    # far below 9 decimals; one of the two directions disagrees with id order whatever order the
    # diseases are scored in, so ordering on raw floats would move the tie.
    real = pm._scores
    calls = []

    def drifting(*args, **kwargs):
        calls.append(None)
        a, b = real(*args, **kwargs)
        return a + step * len(calls), b + step * len(calls)

    monkeypatch.setattr(pm, "_scores", drifting)
    assert _build(_json("view.json"), 10, _universe()) == _json("expected.universe_full.json")


# --- failure case 10: caps, each checked at load -------------------------------------------------


def test_features_over_the_cap():
    _profile_error(
        "over_cap", pm.compare, _view(["HP:0100002"] * 301), ONTOLOGY, _universe(), cards_max=10
    )
    result = pm.compare(_view(["HP:0100002"] * 300), ONTOLOGY, _universe(), cards_max=10)
    assert result["outcome"] == "analogues"


def test_unmatched_features_count_towards_the_feature_cap():
    view = _view(["HP:0100002"])
    view["phenotypicFeatures"] += [{}] * 300  # no term id: unmatched, still a feature
    _profile_error("over_cap", pm.compare, view, ONTOLOGY, _universe(), cards_max=10)


def test_ontology_over_the_cap():
    # 2 fixed + 49,998 = 50,000 HP classes pass; one more is over.
    terms = [_hp(1_000_000 + n) for n in range(49_998)]
    pm.load_ontology(_ontology_json(terms))
    _profile_error("over_cap", pm.load_ontology, _ontology_json([*terms, _hp(2_000_000)]))


def test_universe_diseases_over_the_cap():
    ontology = pm.load_ontology(_ontology_json(["HP:0100002"]))
    rows = [_row(f"OMIM:{200_000 + n}", "HP:0100002") for n in range(20_000)]
    pm.load_universe([HEADER, *rows], ontology)
    _profile_error(
        "over_cap", pm.load_universe, [HEADER, *rows, _row("OMIM:300000", "HP:0100002")], ontology
    )


def test_universe_rows_over_the_cap():
    # One term may have several rows, so one disease and one term carry 500,001 kept rows.
    ontology = pm.load_ontology(_ontology_json(["HP:0100002"]))
    lines = [HEADER, *([_row("OMIM:100001", "HP:0100002")] * 500_001)]
    _profile_error("over_cap", pm.load_universe, lines, ontology)


def test_disease_terms_over_the_cap():
    terms = [_hp(1_000_000 + n) for n in range(1_001)]
    ontology = pm.load_ontology(_ontology_json(terms))
    pm.load_universe([HEADER, *(_row("OMIM:100001", t) for t in terms[:1_000])], ontology)
    _profile_error(
        "over_cap", pm.load_universe, [HEADER, *(_row("OMIM:100001", t) for t in terms)], ontology
    )


# --- invalid outside data ------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("term", "why"),
    [("HP:0199999", "missing from hp.json"), ("HP:0100099", "deprecated in hp.json")],
)
def test_a_universe_row_with_a_term_missing_or_deprecated_is_invalid(term, why):
    lines = [*_hpoa_lines(), _row("OMIM:100005", term)]
    _profile_error("invalid", pm.load_universe, lines, ONTOLOGY)


def test_annotations_without_their_header_line_are_invalid():
    # Columns are read by header name, as gate_b_freeze.annotation_universe reads them (which
    # also drops a short row as not aspect P), so a file with no header cannot be read.
    lines = [line for line in _hpoa_lines() if not line.startswith("database_id")]
    _profile_error("invalid", pm.load_universe, lines, ONTOLOGY)


@pytest.mark.parametrize("obographs", [{}, {"graphs": []}, {"graphs": "hp"}, []])
def test_an_ontology_that_is_not_obographs_is_invalid(obographs):
    _profile_error("invalid", pm.load_ontology, obographs)


def test_an_is_a_edge_naming_no_class_is_invalid():
    obographs = _json("hp.json")
    obographs["graphs"][0]["edges"].append(_edge("HP:0100002", "HP:0100555"))
    error = _profile_error("invalid", pm.load_ontology, obographs)
    assert str(error).startswith("ontology:")


@pytest.mark.parametrize("cards_max", [0, 11])
def test_cards_max_outside_one_to_ten_is_invalid(cards_max):
    error = _profile_error(
        "invalid", pm.compare, _json("view.json"), ONTOLOGY, _universe(), cards_max=cards_max
    )
    assert str(error).startswith("cards_max:")


def test_a_disease_list_row_with_no_name_is_invalid():
    rows = [*map(tuple, EXTRAS["disease_list_rows"]), ("MONDO:0100005", None, "OMIM:100005", False)]
    error = _profile_error("invalid", pm.map_omim, rows)
    assert str(error).startswith("disease_list:")


def test_a_mapped_id_with_no_treatment_overlap_result_is_invalid():
    error = _profile_error("invalid", pm.card_extras, "OMIM:100001", mapping=_mapping(), donors={})
    assert str(error).startswith("donors:")


def test_a_treatment_overlap_result_with_no_group_is_invalid():
    donors = copy.deepcopy(EXTRAS["donors"])
    donors["MONDO:0100001"]["group"] = None
    error = _profile_error(
        "invalid", pm.card_extras, "OMIM:100001", mapping=_mapping(), donors=donors
    )
    assert str(error).startswith("donors:")


# --- the ontology is walked without recursion --------------------------------------------------


def test_an_ontology_deeper_than_the_recursion_limit():
    # 3,000 levels: a recursive closure would raise RecursionError (default limit 1,000).
    terms = [_hp(1_000_000 + n) for n in range(3_000)]
    ontology = pm.load_ontology(_ontology_json(terms, chain=True))
    universe = pm.load_universe(
        [HEADER, _row("OMIM:100001", terms[-1]), _row("OMIM:100002", terms[0])], ontology
    )
    result = _plain(pm.compare(_view([terms[-1]]), ontology, universe, cards_max=10))
    assert [c["disease"]["omim_id"] for c in result["cards"]] == ["OMIM:100001", "OMIM:100002"]
    # MICA with the shallow disease is terms[0] (in both diseases' closures): IC 0.
    assert result["cards"][1]["resemblance"]["score"] == 0
