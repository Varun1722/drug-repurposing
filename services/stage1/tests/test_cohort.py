"""005a on the 003a hand-built world: trials mapped to pairs, exclusions, boundaries, the trace."""

import csv
import json
from dataclasses import replace
from datetime import date

import numpy as np
import pandas as pd
import pytest
from test_candidates import ALZ, IPF, MASH, MDS, RA, world  # noqa: F401  (world is a fixture)

from stage1.cohort import (
    COMBINATION,
    KNOWN,
    PRIOR_MATRIX,
    PRIOR_TRIAL,
    CohortSpec,
    DrugIndex,
    PrimeKGDrugDisease,
    build_cohort,
    cohort_hash,
    eligible_pairs,
    map_trial,
    summarise,
    write_outputs,
)
from stage1.trace_cohort import trace_cohort_pair
from stage1.trials_fetch import Arm, Intervention, Trial

CUTOFF = date(2026, 3, 1)
EARLY = date(2025, 1, 1)
SPEC = CohortSpec(
    raw={"cohort_id": "test", "status": "test", "cutoff": CUTOFF.isoformat()},
    cutoff=CUTOFF,
    boundaries={"early": EARLY, "w2": CUTOFF},
)


def trial(nct, posted, conditions, arms, interventions=None, title="t"):
    """`arms` is a list of (type, [intervention entries like 'Drug: X']); interventions follow."""
    names = interventions or [
        Intervention("DRUG", e.split(": ", 1)[1], [])
        for _, entries in arms
        for e in entries
        if e.startswith(("Drug: ", "Biological: "))
    ]
    return Trial(
        nct_id=nct,
        title=title,
        status="RECRUITING",
        phases=["PHASE2"],
        start_date=posted[:7],
        first_submitted=posted,
        first_posted=posted,
        conditions=conditions,
        interventions=names,
        arms=[Arm(f"arm {i}", kind, entries) for i, (kind, entries) in enumerate(arms)],
    )


def exp(*names):
    return ("EXPERIMENTAL", [f"Drug: {n}" for n in names])


def comparator(*names):
    return ("ACTIVE_COMPARATOR", [f"Drug: {n}" for n in names])


@pytest.fixture
def cohort_sources(world):  # noqa: F811
    sources, _, _ = world
    drugs = sources.drugs.copy()
    drugs["synonyms"] = [np.array([], dtype=object)] * len(drugs)
    drugs.loc[drugs["id"] == "EC:4", "synonyms"] = pd.Series(
        [np.array(["FB-1", "Shared"], dtype=object)], index=drugs.index[drugs["id"] == "EC:4"]
    )
    drugs.loc[drugs["id"] == "EC:3", "synonyms"] = pd.Series(
        [np.array(["Shared"], dtype=object)], index=drugs.index[drugs["id"] == "EC:3"]
    )
    return replace(sources, drugs=drugs)


@pytest.fixture
def edges():
    # Teriflunomide (DB00003) is a PrimeKG indication for node 3_30, Alzheimer's merged node.
    return PrimeKGDrugDisease(
        pd.DataFrame([{"drugbank_id": "DB00003", "node_id": "3_30", "relation": "indication"}])
    )


TRIALS = [
    # accepted: Felbinac alone for RA, first posted after the cutoff, MATRIX scores it unflagged
    trial(
        "NCT01",
        "2026-04-01",
        ["Rheumatoid arthritis"],
        [exp("Felbinac", "Placebo"), comparator("Prednisolone")],
    ),
    # prior disclosure: an older trial of the same pair
    trial("NCT02", "2025-06-01", ["Idiopathic pulmonary fibrosis"], [exp("Felbinac")]),
    trial("NCT03", "2026-05-01", ["Idiopathic pulmonary fibrosis"], [exp("Felbinac")]),
    # known to MATRIX: indications-list flag (Sulfasalazine, RA)
    trial("NCT04", "2026-04-02", ["Rheumatoid arthritis"], [exp("Sulfasalazine")]),
    # known to MATRIX: trained label (and a trial flag) (Prednisolone, RA)
    trial("NCT05", "2026-04-03", ["Rheumatoid arthritis"], [exp("Prednisolone")]),
    # known to PrimeKG on a merged node: Teriflunomide, Alzheimer's via a synonym
    trial("NCT06", "2026-04-04", ["Alzheimer's disease"], [exp("Teriflunomide")]),
    # combination only: two active agents in the one experimental arm
    trial("NCT07", "2026-04-05", ["NASH"], [exp("Felbinac", "Teriflunomide")]),
    # an ambiguous condition (RA is a synonym of two diseases) and an unmapped one
    trial("NCT08", "2026-04-06", ["RA", "Hodgkin"], [exp("Felbinac")]),
    # deleted drug
    trial("NCT09", "2026-04-07", ["Rheumatoid arthritis"], [exp("Ergonovine")]),
    # only a comparator arm: nothing is tested
    trial("NCT10", "2026-04-08", ["Rheumatoid arthritis"], [comparator("Felbinac")]),
    # a combination written as one name
    trial("NCT11", "2026-04-09", ["Rheumatoid arthritis"], [exp("Felbinac + Teriflunomide")]),
    # two drugs share a synonym, so the name is ambiguous
    trial("NCT12", "2026-04-10", ["Rheumatoid arthritis"], [exp("Shared")]),
    # mapped through the registry's other name
    trial(
        "NCT13",
        "2026-04-11",
        ["Alzheimer disease"],
        [exp("Code-9")],
        interventions=[Intervention("DRUG", "Code-9", ["Felbinac"])],
    ),
    # a device is never a drug, even in an experimental arm
    trial(
        "NCT14",
        "2026-04-12",
        ["Rheumatoid arthritis"],
        [("EXPERIMENTAL", ["Device: Felbinac"])],
        interventions=[Intervention("DEVICE", "Felbinac", [])],
    ),
    # a pair that only ever had an old trial: outside the window
    trial("NCT15", "2025-02-01", ["Myelodysplastic syndrome"], [exp("Felbinac")]),
]


def build(cohort_sources, edges, trials=TRIALS, dev=frozenset()):
    return build_cohort(trials, cohort_sources, edges, SPEC, set(dev))


def pair_of(result, ec, mondo):
    return next(p for p in result.pairs if (p.ec_id, p.mondo_id) == (ec, mondo))


# --- mapping ---------------------------------------------------------------------------------


def test_accepted_pair_is_eligible_with_its_evidence(cohort_sources, edges):
    result = build(cohort_sources, edges)
    p = pair_of(result, "EC:4", RA)
    assert p.status == "eligible" and p.reasons == []
    assert p.first_public == "2026-04-01" and p.first_trial == "NCT01"
    assert p.n_single_agent_trials == 1  # the placebo in its arm does not make it a combination
    assert p.trials[0].condition_text == "Rheumatoid arthritis"
    assert p.matrix_scored is True


def test_prior_trial_excludes_and_names_the_earlier_trial(cohort_sources, edges):
    p = pair_of(build(cohort_sources, edges), "EC:4", IPF)
    assert p.status == "excluded" and p.primary_reason == PRIOR_TRIAL
    assert p.earlier_trials == ["NCT02"] and p.first_trial == "NCT02"


def test_known_to_matrix_by_flag_and_by_label(cohort_sources, edges):
    result = build(cohort_sources, edges)
    flagged = pair_of(result, "EC:1", RA)
    assert flagged.primary_reason == KNOWN and "matrix:ec_indications_list" in flagged.known_basis
    labelled = pair_of(result, "EC:2", RA)
    assert (
        labelled.primary_reason == KNOWN and "matrix:label_known_positive" in labelled.known_basis
    )
    assert labelled.matrix_trial_basis == ["matrix:trial_sig_better"]
    assert labelled.reasons == [KNOWN, PRIOR_MATRIX]


def test_known_to_primekg_on_a_merged_node_says_so(cohort_sources, edges):
    p = pair_of(build(cohort_sources, edges), "EC:3", ALZ)
    assert p.primary_reason == KNOWN
    assert p.known_basis == ["primekg:indication_on_merged_node"]
    assert p.merged_node is True and p.group_id == "3_30" and p.group_size == 2


def test_combination_only_is_excluded_not_dropped(cohort_sources, edges):
    result = build(cohort_sources, edges)
    for ec in ("EC:4", "EC:3"):
        p = pair_of(result, ec, MASH)
        assert p.primary_reason == COMBINATION and p.trials[0].partners


def test_ambiguous_deleted_unmapped_and_combination_names_are_noted_never_paired(
    cohort_sources, edges
):
    result = build(cohort_sources, edges)
    kinds = result.mapping_notes
    assert kinds["ambiguous_condition"] == 1  # "RA"
    assert kinds["unmapped_condition"] >= 1  # "Hodgkin"
    assert kinds["deleted_drug"] == 1
    assert kinds["no_experimental_arm"] == 1
    assert kinds["combination_named"] == 1
    assert kinds["ambiguous_intervention"] == 1  # "Shared"
    assert not [p for p in result.pairs if p.ec_id == "EC:5"]
    assert {a["nct_id"] for a in result.ambiguous_conditions} >= {"NCT08", "NCT09", "NCT12"}
    # NCT08's ambiguous "RA" made no pair: the only RA/Felbinac pair is NCT01's
    assert [r.nct_id for r in pair_of(result, "EC:4", RA).trials] == ["NCT01"]


def test_registry_other_names_map_and_devices_do_not(cohort_sources, edges):
    result = build(cohort_sources, edges)
    alz = pair_of(result, "EC:4", ALZ)
    assert alz.trials[0].intervention_name == "Code-9"
    assert [r.nct_id for r in pair_of(result, "EC:4", RA).trials] == ["NCT01"]  # not NCT14


def test_a_pair_with_only_old_trials_is_before_the_cutoff_not_excluded(cohort_sources, edges):
    p = pair_of(build(cohort_sources, edges), "EC:4", MDS)
    assert p.status == "before_cutoff" and p.reasons == []


def test_a_comparator_only_drug_is_not_tested(cohort_sources, edges):
    result = build(cohort_sources, edges)
    # Prednisolone is only a comparator in NCT01, so NCT01 makes no Prednisolone/RA pair;
    # the pair that exists comes from NCT05 alone.
    assert [r.nct_id for r in pair_of(result, "EC:2", RA).trials] == ["NCT05"]


def test_map_trial_exact_only(cohort_sources):
    index = DrugIndex(cohort_sources.drugs)
    typo = trial("N", "2026-04-01", ["rheumatoid arthritiss"], [exp("Felbinacc")])
    out = map_trial(typo, index, cohort_sources.lookup)
    assert out.drugs == [] and out.diseases == []  # a near miss is never accepted


# --- counts, boundaries, hash ----------------------------------------------------------------


def test_summary_counts_and_funnel(cohort_sources, edges):
    result = build(cohort_sources, edges)
    report = summarise(result)
    eligible = {(p.ec_id, p.mondo_id) for p in eligible_pairs(result)}
    assert eligible == {("EC:4", RA), ("EC:4", ALZ)}
    assert report["eligible_pairs"] == 2
    assert report["funnel"]["trials_in_window"] == 13  # NCT02 and NCT15 are older
    assert report["excluded_by_primary_reason"] == {
        COMBINATION: 2,
        KNOWN: 3,
        PRIOR_TRIAL: 1,
    }
    assert report["excluded_by_any_reason"][PRIOR_MATRIX] == 1


def test_boundary_counts_use_the_same_rules_with_another_date(cohort_sources, edges):
    counts = summarise(build(cohort_sources, edges))["boundaries"]
    assert counts["w2"]["eligible_pairs"] == counts["cutoff"]["eligible_pairs"] == 2
    # From 2025-01-01 the old trials count as new: IPF and MDS join, and the NCT02/NCT03 pair is
    # new again because nothing earlier exists.
    assert counts["early"]["eligible_pairs"] == 4


def test_cohort_hash_follows_the_eligible_pairs(cohort_sources, edges):
    result = build(cohort_sources, edges)
    again = build(cohort_sources, edges, trials=list(reversed(TRIALS)))
    assert cohort_hash(eligible_pairs(result)) == cohort_hash(eligible_pairs(again))
    fewer = build(cohort_sources, edges, trials=[t for t in TRIALS if t.nct_id != "NCT01"])
    assert cohort_hash(eligible_pairs(fewer)) != cohort_hash(eligible_pairs(result))


def test_grouping_and_development_flags(cohort_sources, edges):
    result = build(cohort_sources, edges, dev={ALZ})
    # the Alzheimer sibling shares its node; only ALZ itself is a development disease
    alz = pair_of(result, "EC:4", ALZ)
    assert alz.development_disease and alz.development_group
    ra = pair_of(result, "EC:4", RA)
    assert not ra.development_disease and not ra.development_group
    assert ra.group_id == "1" and ra.merged_node is False


def test_a_disease_without_a_primekg_node_is_its_own_group(cohort_sources, edges):
    p = pair_of(build(cohort_sources, edges), "EC:4", IPF)
    assert p.group_id == IPF and p.txgnn_disease_in_graph is False


def test_missing_crosswalk_is_refused(cohort_sources, edges):
    with pytest.raises(ValueError):
        build_cohort(TRIALS, replace(cohort_sources, crosswalk=None), edges, SPEC, set())


def test_outputs_are_written(cohort_sources, edges, tmp_path):
    result = build(cohort_sources, edges)
    write_outputs(result, tmp_path, summarise(result))
    assert json.loads((tmp_path / "reference_cohort.json").read_text())["eligible_pairs"] == 2
    rows = list(csv.DictReader((tmp_path / "cohort_pairs.csv").open()))
    assert {r["status"] for r in rows} == {"eligible", "excluded", "before_cutoff"}
    assert any(r["primary_reason"] == KNOWN and "primekg" in r["known_basis"] for r in rows)
    assert len(list(csv.DictReader((tmp_path / "mapping_exclusions.csv").open()))) >= 3


# --- the trace -------------------------------------------------------------------------------


def trace(result, cohort_sources, pair, trials=TRIALS, kg_csv=None):
    kwargs = {"kg_csv": kg_csv} if kg_csv else {"kg_csv": "/nonexistent.csv"}
    return trace_cohort_pair(pair, trials, cohort_sources, SPEC, **kwargs)


def test_trace_is_clean_for_every_pair_in_the_world(cohort_sources, edges):
    result = build(cohort_sources, edges)
    for p in result.pairs:
        assert trace(result, cohort_sources, p) == [], (p.ec_id, p.mondo_id)


def test_trace_catches_a_wrong_first_public_date(cohort_sources, edges):
    result = build(cohort_sources, edges)
    p = replace(pair_of(result, "EC:4", RA), first_public="2026-09-09")
    assert any("earliest first-posted" in x for x in trace(result, cohort_sources, p))


def test_trace_catches_a_missed_earlier_trial(cohort_sources, edges):
    # Drop NCT02 from what the builder saw but not from the snapshot the trace reads: the
    # builder would have called the pair new; the trace finds the earlier trial.
    shortened = [t for t in TRIALS if t.nct_id != "NCT02"]
    result = build(cohort_sources, edges, trials=shortened)
    p = pair_of(result, "EC:4", IPF)
    assert p.status == "eligible"
    assert any("NCT02" in x for x in trace(result, cohort_sources, p))


def test_trace_catches_an_invented_trial_and_a_wrong_condition(cohort_sources, edges):
    result = build(cohort_sources, edges)
    p = pair_of(result, "EC:4", RA)
    fake = replace(p.trials[0], nct_id="NCT99")
    assert any(
        "not in the snapshot" in x for x in trace(result, cohort_sources, replace(p, trials=[fake]))
    )
    wrong = replace(p, mondo_id=MASH)
    assert trace(result, cohort_sources, wrong)


def test_trace_catches_a_false_single_agent_claim(cohort_sources, edges):
    result = build(cohort_sources, edges)
    p = pair_of(result, "EC:4", MASH)
    lie = replace(p.trials[0], single_agent=True)
    assert any("single-agent" in x for x in trace(result, cohort_sources, replace(p, trials=[lie])))


def test_trace_catches_a_known_pair_called_eligible(cohort_sources, edges, tmp_path):
    result = build(cohort_sources, edges)
    forged = replace(pair_of(result, "EC:1", RA), status="eligible", reasons=[])
    assert any("MATRIX raises" in x for x in trace(result, cohort_sources, forged))
    label = replace(pair_of(result, "EC:2", RA), status="eligible", reasons=[])
    problems = trace(result, cohort_sources, label)
    assert any("label row" in x for x in problems)
    kg = tmp_path / "kg.csv"
    kg.write_text(
        "relation,display_relation,x_index,x_id,x_type,x_name,x_source,y_index,y_id,y_type,y_name,y_source\n"
        "indication,indication,1,DB00003,drug,Teriflunomide,DrugBank,2,3_30,disease,alz,MONDO\n"
    )
    alz = replace(pair_of(result, "EC:3", ALZ), status="eligible", reasons=[])
    assert any("PrimeKG holds" in x for x in trace(result, cohort_sources, alz, kg_csv=kg))


def test_trace_catches_a_date_before_the_cutoff_on_an_eligible_pair(cohort_sources, edges):
    result = build(cohort_sources, edges)
    old = pair_of(result, "EC:4", IPF)
    forged = replace(old, status="eligible", reasons=[])
    problems = trace(result, cohort_sources, forged)
    assert any("before the cutoff" in x for x in problems)
    assert any("earlier trials" in x for x in problems)


# --- the primekg reader ----------------------------------------------------------------------


def test_primekg_reader_reads_the_three_relations_and_both_quotes(tmp_path):
    kg = tmp_path / "kg.csv"
    kg.write_text(
        "relation,display_relation,x_index,x_id,x_type,x_name,x_source,y_index,y_id,y_type,y_name,y_source\n"
        'indication,indication,1,DB1,drug,"A, B",DrugBank,2,10,disease,d,MONDO\n'
        "off-label use,off-label use,1,DB2,drug,x,DrugBank,2,10_11,disease,d,MONDO\n"
        "contraindication,contraindication,1,DB3,drug,x,DrugBank,2,12,disease,d,MONDO\n"
        "indication,indication,2,10,disease,d,MONDO,1,DB1,drug,x,DrugBank\n"
        "drug_protein,carrier,1,DB1,drug,x,DrugBank,3,9,gene/protein,g,NCBI\n"
    )
    edges = PrimeKGDrugDisease.from_kg_csv(kg)
    assert edges.relations("DB1", "10") == ["indication"]
    assert edges.relations("DB2", "10_11") == ["off-label use"]
    assert edges.relations("DB3", "12") == ["contraindication"]
    assert edges.relations("DB1", "9") == []
    assert edges.relations(None, "10") == []


# --- an unresolved name never makes a pair look newer -----------------------------------------


def test_an_earlier_trial_with_an_ambiguous_drug_name_blocks_the_pair(cohort_sources, edges):
    # "Shared" is a name of both Felbinac and Teriflunomide, so the builder refuses to pair it, but
    # an older trial of "Shared" for RA might be Felbinac for RA, so that pair is not new.
    old = trial("NCT20", "2025-06-01", ["Rheumatoid arthritis"], [exp("Shared")])
    result = build(cohort_sources, edges, trials=[*TRIALS, old])
    p = pair_of(result, "EC:4", RA)
    assert p.status == "excluded" and p.primary_reason == PRIOR_TRIAL
    assert p.possible_earlier_trials == ["NCT20"] and p.earlier_trials == []
    assert trace(result, cohort_sources, p, trials=[*TRIALS, old]) == []
    # the same trial without the ambiguity would not have blocked anything else
    assert pair_of(result, "EC:4", ALZ).status == "eligible"


def test_an_earlier_trial_with_an_ambiguous_condition_blocks_every_candidate_disease(
    cohort_sources, edges
):
    # "RA" is a synonym of rheumatoid arthritis and of myelodysplastic syndrome.
    old = trial("NCT21", "2025-06-01", ["RA"], [exp("Felbinac")])
    result = build(cohort_sources, edges, trials=[*TRIALS, old])
    assert pair_of(result, "EC:4", RA).possible_earlier_trials == ["NCT21"]
    assert pair_of(result, "EC:4", RA).status == "excluded"


def test_a_possible_trial_after_the_cutoff_does_not_block(cohort_sources, edges):
    later = trial("NCT22", "2026-06-01", ["Rheumatoid arthritis"], [exp("Shared")])
    result = build(cohort_sources, edges, trials=[*TRIALS, later])
    p = pair_of(result, "EC:4", RA)
    assert p.status == "eligible" and p.possible_earlier_trials == []


def test_boundary_counts_also_respect_possible_trials(cohort_sources, edges):
    old = trial("NCT20", "2025-06-01", ["Rheumatoid arthritis"], [exp("Shared")])
    counts = summarise(build(cohort_sources, edges, trials=[*TRIALS, old]))["boundaries"]
    assert counts["w2"]["eligible_pairs"] == 1  # RA/Felbinac is no longer new
    assert counts["early"]["eligible_pairs"] == 4  # but from 2025-01-01 the old trial is the first


def test_the_trace_catches_a_possible_trial_the_pair_forgot(cohort_sources, edges):
    old = trial("NCT20", "2025-06-01", ["Rheumatoid arthritis"], [exp("Shared")])
    result = build(cohort_sources, edges)  # built without the old trial
    p = pair_of(result, "EC:4", RA)
    assert p.status == "eligible"
    assert trace(result, cohort_sources, p, trials=[*TRIALS, old])


# --- survivors of the first round of deliberate breakages -------------------------------------


def test_a_trial_posted_on_the_cutoff_day_is_new_and_the_day_before_is_not(cohort_sources, edges):
    on_day = trial("NCT30", "2026-03-01", ["Rheumatoid arthritis"], [exp("Felbinac")])
    day_before = trial("NCT31", "2026-02-28", ["Rheumatoid arthritis"], [exp("Felbinac")])
    assert pair_of(build(cohort_sources, edges, trials=[on_day]), "EC:4", RA).status == "eligible"
    only_before = build(cohort_sources, edges, trials=[day_before])
    assert pair_of(only_before, "EC:4", RA).status == "before_cutoff"
    both = build(cohort_sources, edges, trials=[day_before, on_day])
    assert pair_of(both, "EC:4", RA).primary_reason == PRIOR_TRIAL


def test_the_cohort_hash_depends_on_the_first_public_date(cohort_sources, edges):
    a = build(
        cohort_sources,
        edges,
        trials=[trial("N1", "2026-04-01", ["Rheumatoid arthritis"], [exp("Felbinac")])],
    )
    b = build(
        cohort_sources,
        edges,
        trials=[trial("N1", "2026-04-02", ["Rheumatoid arthritis"], [exp("Felbinac")])],
    )
    assert [p.ec_id for p in eligible_pairs(a)] == [p.ec_id for p in eligible_pairs(b)]
    assert cohort_hash(eligible_pairs(a)) != cohort_hash(eligible_pairs(b))


def test_a_drug_only_in_a_non_experimental_arm_makes_no_pair(cohort_sources, edges):
    arms = [("OTHER", ["Drug: Felbinac"]), ("NO_INTERVENTION", [])]
    result = build(
        cohort_sources, edges, trials=[trial("N2", "2026-04-01", ["Rheumatoid arthritis"], arms)]
    )
    assert result.pairs == [] and result.mapping_notes["no_experimental_arm"] == 1


def test_trace_catches_a_condition_text_the_trial_does_not_have(cohort_sources, edges):
    result = build(cohort_sources, edges)
    p = pair_of(result, "EC:4", RA)
    # lower case resolves to the same disease, but the trial never wrote it that way
    forged = replace(p, trials=[replace(p.trials[0], condition_text="rheumatoid arthritis")])
    assert any("is not in the trial" in x for x in trace(result, cohort_sources, forged))


# --- review fixes: history in any role, merged-node members, flags, the hash -------------------


def comb(*names):
    return ("EXPERIMENTAL", [f"Combination Product: {n}" for n in names])


def test_an_earlier_trial_listing_the_drug_in_any_role_blocks_the_pair(cohort_sources, edges):
    comparator_trial = trial(
        "NCT40",
        "2025-06-01",
        ["Rheumatoid arthritis"],
        [exp("Teriflunomide"), comparator("Felbinac")],
    )
    no_arms = trial(
        "NCT41",
        "2025-06-02",
        ["Idiopathic pulmonary fibrosis"],
        [],
        interventions=[Intervention("DRUG", "Felbinac", [])],
    )
    product = trial(
        "NCT42",
        "2025-06-03",
        ["Alzheimer disease"],
        [comb("Felbinac")],
        interventions=[Intervention("COMBINATION_PRODUCT", "Felbinac", [])],
    )
    def now(n, c):
        return trial(n, "2026-05-01", [c], [exp("Felbinac")])

    new = [
        now("NCT43", "Rheumatoid arthritis"),
        now("NCT44", "Idiopathic pulmonary fibrosis"),
        now("NCT45", "Alzheimer disease"),
    ]
    result = build(cohort_sources, edges, trials=[comparator_trial, no_arms, product, *new])
    for mondo, nct in [(RA, "NCT40"), (IPF, "NCT41"), (ALZ, "NCT42")]:
        p = pair_of(result, "EC:4", mondo)
        assert p.status == "excluded" and p.primary_reason == PRIOR_TRIAL, mondo
        assert p.possible_earlier_trials == [nct] and p.earlier_trials == []
    # the same drug listed only AFTER the cutoff does not block
    later = trial(
        "NCT46",
        "2026-06-01",
        ["Rheumatoid arthritis"],
        [exp("Teriflunomide"), comparator("Felbinac")],
    )
    ok = build(cohort_sources, edges, trials=[later, now("NCT47", "Rheumatoid arthritis")])
    assert pair_of(ok, "EC:4", RA).status == "eligible"


def test_the_trace_sees_history_in_any_role(cohort_sources, edges):
    old = trial(
        "NCT40",
        "2025-06-01",
        ["Rheumatoid arthritis"],
        [exp("Teriflunomide"), comparator("Felbinac")],
    )
    new = trial("NCT43", "2026-05-01", ["Rheumatoid arthritis"], [exp("Felbinac")])
    result = build(cohort_sources, edges, trials=[new])  # built without the old trial
    p = pair_of(result, "EC:4", RA)
    assert p.status == "eligible"
    assert any("possible earlier" in x for x in trace(result, cohort_sources, p, trials=[old, new]))


def test_matrix_knowledge_on_a_sibling_of_a_merged_node_makes_the_pair_known(
    cohort_sources, tmp_path
):
    # ALZ and MONDO:30 share PrimeKG node "3_30". MATRIX flags Felbinac for the sibling and trained
    # on Teriflunomide (CHEBI:3) for it; neither is recorded for ALZ itself.
    from test_candidates import ALZ_SIBLING, _label, _pair
    from test_matrix_store import _shard

    from stage1.matrix_store import MatrixStore

    shards = tmp_path / "s"
    shards.mkdir()
    rows = [
        _pair(ALZ, 4, 0.5, 1.0),
        _pair(ALZ_SIBLING, 4, 0.5, 1.0, ec_indications_list=True),
        _pair(ALZ, 3, 0.5, 1.0),
        _label(ALZ_SIBLING, "CHEBI:3", True),
    ]
    _shard(rows).to_parquet(shards / "a.parquet")
    store = MatrixStore.build(tmp_path / "m2.duckdb", str(shards / "*.parquet"))
    sources = replace(cohort_sources, store=store)
    no_edges = PrimeKGDrugDisease(pd.DataFrame(columns=["drugbank_id", "node_id", "relation"]))
    trials = [
        trial("NCT60", "2026-04-01", ["Alzheimer disease"], [exp("Felbinac", "Placebo")]),
        trial("NCT61", "2026-04-02", ["Alzheimer disease"], [exp("Teriflunomide")]),
    ]
    result = build_cohort(trials, sources, no_edges, SPEC, set())
    flagged = pair_of(result, "EC:4", ALZ)
    assert flagged.primary_reason == KNOWN
    assert flagged.known_basis == [f"matrix:ec_indications_list@{ALZ_SIBLING}"]
    labelled = pair_of(result, "EC:3", ALZ)
    assert labelled.known_basis == [f"matrix:label_known_positive@{ALZ_SIBLING}"]
    assert (
        labelled.matrix_scored is True
    )  # its own row is a plain score; the label is the sibling's
    # the trace reads every member too, so a forged eligible pair is caught
    for pair in (flagged, labelled):
        forged = replace(pair, status="eligible", reasons=[])
        problems = trace_cohort_pair(forged, trials, sources, SPEC, kg_csv="/nonexistent.csv")
        assert any(ALZ_SIBLING in x for x in problems), problems


def test_the_hash_covers_the_group_and_the_manifest_hash_covers_the_pins(cohort_sources, edges):
    result = build(cohort_sources, edges)
    pairs = eligible_pairs(result)
    regrouped = [replace(pairs[0], group_id="elsewhere"), *pairs[1:]]
    assert cohort_hash(pairs) != cohort_hash(regrouped)
    a = summarise(replace(result, snapshot={"sha256": "a"}))
    b = summarise(replace(result, snapshot={"sha256": "b"}))
    c = summarise(replace(result, sources_revisions={"matrix": "other"}))
    assert a["cohort_hash"] == b["cohort_hash"]
    assert len({a["manifest_hash"], b["manifest_hash"], c["manifest_hash"]}) == 3


def test_related_disease_and_retrospective_flags_are_reported_not_excluded(cohort_sources):
    hierarchy = pd.DataFrame([{"a": "1", "b": "3_30"}])  # RA's node is next to Alzheimer's node
    near = PrimeKGDrugDisease(
        pd.DataFrame(columns=["drugbank_id", "node_id", "relation"]), hierarchy
    )
    old = trial("NCT50", "2025-06-01", ["Alzheimer disease"], [exp("Felbinac")])
    new = replace(
        trial("NCT51", "2026-05-01", ["Rheumatoid arthritis"], [exp("Felbinac")]),
        start_date="2024-05",
    )
    result = build_cohort([old, new], cohort_sources, near, SPEC, set())
    p = pair_of(result, "EC:4", RA)
    assert p.status == "eligible"  # a flag, not an exclusion
    assert p.related_disease_earlier_trials == [f"NCT50@{ALZ}"]
    assert p.retrospective is True
    assert near.neighbours("3_30") == {"1"} and near.neighbours(None) == set()
    report = summarise(result)
    assert report["eligible_with_related_disease_earlier_trial"] == 1
    assert report["eligible_retrospectively_registered"] == 1
    # a unit with no hierarchy and a start date after the cutoff has neither flag
    plain = build(
        cohort_sources,
        PrimeKGDrugDisease(pd.DataFrame(columns=["drugbank_id", "node_id", "relation"])),
    )
    q = pair_of(plain, "EC:4", RA)
    assert q.related_disease_earlier_trials == [] and q.retrospective is False


def test_radiation_with_the_drug_is_not_alone_but_a_generic_and_a_brand_name_are(
    cohort_sources, edges
):
    with_radiation = trial(
        "NCT70",
        "2026-04-01",
        ["Rheumatoid arthritis"],
        [("EXPERIMENTAL", ["Drug: Felbinac", "Radiation: IMRT"])],
        interventions=[Intervention("DRUG", "Felbinac", []), Intervention("RADIATION", "IMRT", [])],
    )
    two_names = trial(
        "NCT71",
        "2026-04-02",
        ["Idiopathic pulmonary fibrosis"],
        [("EXPERIMENTAL", ["Drug: Felbinac", "Drug: FB-1"])],
    )
    result = build(cohort_sources, edges, trials=[with_radiation, two_names])
    ra = pair_of(result, "EC:4", RA)
    assert ra.primary_reason == COMBINATION and ra.trials[0].partners == ("IMRT",)
    ipf = pair_of(result, "EC:4", IPF)
    assert ipf.status == "eligible" and ipf.trials[0].partners == ()
    for pair in (ra, ipf):
        problems = trace(result, cohort_sources, pair, trials=[with_radiation, two_names])
        assert problems == [], problems


def test_building_without_a_snapshot_manifest_is_refused(monkeypatch):
    from stage1 import cohort

    monkeypatch.setattr(cohort, "open_snapshot_info", dict)
    with pytest.raises(SystemExit, match="no snapshot manifest"):
        cohort.main([])


def test_an_audit_of_another_cohort_is_marked_not_passed_off(tmp_path):
    from stage1.cohort import attach_audit

    saved = tmp_path / "audit_results.json"
    saved.write_text(json.dumps({"cohort_hash": "abc", "pair_correct": {"precision": 0.8}}))
    same, other = {"cohort_hash": "abc"}, {"cohort_hash": "xyz"}
    attach_audit(same, saved)
    attach_audit(other, saved)
    assert same["audit"]["is_this_cohort"] is True and other["audit"]["is_this_cohort"] is False
    none = {"cohort_hash": "abc"}
    attach_audit(none, tmp_path / "missing.json")
    assert "audit" not in none


def test_the_pair_and_exclusion_csvs_neutralise_formula_like_text(cohort_sources, edges, tmp_path):
    result = build(cohort_sources, edges)
    result.pairs[0] = replace(result.pairs[0], drug_name="=HYPERLINK(1)")
    result.ambiguous_conditions.append(
        {"nct_id": "N", "kind": "ambiguous_condition", "text": "@cmd", "detail": "-x"}
    )
    write_outputs(result, tmp_path, summarise(result))
    with (tmp_path / "cohort_pairs.csv").open(newline="") as f:
        assert "'=HYPERLINK(1)" in {r["drug_name"] for r in csv.DictReader(f)}
    with (tmp_path / "mapping_exclusions.csv").open(newline="") as f:
        last = list(csv.DictReader(f))[-1]
    assert last["text"] == "'@cmd" and last["detail"] == "'-x"
