"""005a on the real pinned data: the ClinicalTrials.gov snapshot, MATRIX, PrimeKG. Skipped if absent.

The expectations are recomputed from the raw files here (a second DuckDB read of the MATRIX tables
and of kg.csv), not through the cohort module.
"""

import json
from collections import Counter

import duckdb
import pytest

from stage1.candidates import LocalSources
from stage1.cohort import (
    KG_CSV,
    KNOWN,
    PRIOR_TRIAL,
    PrimeKGDrugDisease,
    build_cohort,
    cohort_hash,
    eligible_pairs,
    load_dev_diseases,
    load_spec,
    summarise,
)
from stage1.trace_cohort import trace_cohort_pair
from stage1.trials_fetch import MANIFEST, SNAPSHOT, read_trials, sha256_file

pytestmark = pytest.mark.skipif(
    not (SNAPSHOT.exists() and KG_CSV.exists()),
    reason="pinned trial snapshot or PrimeKG not on this machine",
)


@pytest.fixture(scope="module")
def real():
    trials = list(read_trials())
    sources = LocalSources.open_local()
    spec = load_spec()
    result = build_cohort(
        trials, sources, PrimeKGDrugDisease.from_kg_csv(), spec, load_dev_diseases()
    )
    return trials, sources, spec, result


def test_the_snapshot_is_the_one_the_manifest_names():
    manifest = json.loads(MANIFEST.read_text())
    assert sha256_file(SNAPSHOT) == manifest["sha256"]
    assert manifest["n_trials"] == manifest["api_total_count"] == 118_145
    assert manifest["first_posted_through"] == "2026-12-02"


def test_cohort_counts_match_the_published_numbers(real):
    _, _, _, result = real
    report = summarise(result)
    assert report["funnel"]["trials_in_window"] == 5_187
    assert report["pairs_in_window"] == 1_108
    assert report["eligible_pairs"] == 144 and report["eligible_diseases"] == 127
    assert report["excluded_by_primary_reason"] == {
        "combination_only": 179,
        "known_to_a_model": 340,
        PRIOR_TRIAL: 445,
    }
    assert report["boundaries"]["txgnn_weights_file_date"]["eligible_pairs"] == 807
    assert report["cohort_hash"] == cohort_hash(eligible_pairs(result))
    # every window pair got exactly one status
    assert Counter(p.status for p in result.pairs if p.status != "before_cutoff") == {
        "eligible": 144,
        "excluded": 964,
    }


def test_no_eligible_pair_is_known_to_matrix_or_primekg_by_an_independent_read(real):
    _, sources, spec, result = real
    pairs = eligible_pairs(result)
    store = sources.store.con
    curie = dict(zip(sources.drugs["id"], sources.drugs["translator_id"], strict=True))
    for p in pairs:
        node = sources.crosswalk.disease(p.mondo_id)
        for member in node.member_mondo_ids if node else (p.mondo_id,):
            flagged = store.execute(
                "SELECT count(*) FROM scores WHERE source_ec_id = ? AND target = ? AND ("
                "coalesce(is_known_positive,false) OR coalesce(ec_indications_list,false) OR "
                "coalesce(ec_indications_list_on_label,false) OR "
                "coalesce(ec_indications_list_off_label,false) "
                "OR coalesce(off_label,false) OR coalesce(trial_sig_better,false) OR "
                "coalesce(trial_non_sig_better,false) OR coalesce(trial_sig_worse,false) OR "
                "coalesce(trial_non_sig_worse,false))",
                [p.ec_id, member],
            ).fetchone()[0]
            labelled = store.execute(
                "SELECT count(*) FROM labels WHERE source = ? AND target = ?",
                [curie[p.ec_id], member],
            ).fetchone()[0]
            assert flagged == 0 and labelled == 0, (p.drug_name, p.disease_name, member)
        assert p.first_public >= spec.cutoff.isoformat() and p.earlier_trials == []
        assert p.possible_earlier_trials == []
    # PrimeKG: read every drug-disease edge again and look for each eligible pair's node
    edges = (
        duckdb.connect()
        .execute(
            "SELECT x_id, y_id FROM read_csv(?, header=true, all_varchar=true, quote='\"', escape='\"') "
            "WHERE x_type='drug' AND y_type='disease' AND relation IN "
            "('indication','off-label use','contraindication')",
            [str(KG_CSV)],
        )
        .fetchall()
    )
    edge_set = set(edges)
    for p in pairs:
        node = sources.crosswalk.disease(p.mondo_id)
        assert (
            node is None or p.drugbank_id is None or (p.drugbank_id, node.node_id) not in edge_set
        )


def test_an_eligible_a_prior_disclosure_and_a_known_pair_trace_to_the_raw_files(real):
    trials, sources, spec, result = real
    eligible = eligible_pairs(result)[:5]
    prior = next(p for p in result.pairs if p.primary_reason == PRIOR_TRIAL)
    known = next(
        p
        for p in result.pairs
        if p.primary_reason == KNOWN and p.known_basis[0].startswith("primekg")
    )
    for pair in [*eligible, prior, known]:
        assert trace_cohort_pair(pair, trials, sources, spec) == [], (
            pair.drug_name,
            pair.disease_name,
        )
    assert prior.earlier_trials and all(n.startswith("NCT") for n in prior.earlier_trials)


def test_a_forged_eligible_pair_is_caught_on_real_data(real):
    from dataclasses import replace

    trials, sources, spec, result = real
    prior = next(p for p in result.pairs if p.primary_reason == PRIOR_TRIAL)
    forged = replace(prior, status="eligible", reasons=[])
    problems = trace_cohort_pair(forged, trials, sources, spec)
    assert any("before the cutoff" in x for x in problems)
    known = next(
        p
        for p in result.pairs
        if p.primary_reason == KNOWN and p.known_basis[0].startswith("matrix")
    )
    assert trace_cohort_pair(replace(known, status="eligible", reasons=[]), trials, sources, spec)


def test_the_cases_the_review_found_are_excluded(real):
    _, _, _, result = real

    def get(drug, disease):
        return next(
            p
            for p in result.pairs
            if p.drug_name == drug and p.disease_name.lower() == disease.lower()
        )

    # earlier phase 2/3 trials where the drug was a comparator or the trial lists no arms
    for drug, disease in [
        ("Magnesium sulfate", "Cerebral palsy"),
        ("Tamoxifen", "Prostate cancer"),
        ("Ketamine", "Epilepsy"),
    ]:
        pair = get(drug, disease)
        assert pair.status == "excluded" and PRIOR_TRIAL in pair.reasons, (drug, disease)
        assert pair.possible_earlier_trials
    # MATRIX trained on the drug for a sibling in the same merged PrimeKG node
    bendamustine = get("Bendamustine", "B-cell non-hodgkin lymphoma")
    assert bendamustine.status == "excluded" and KNOWN in bendamustine.reasons
    assert "matrix:label_known_positive@MONDO:0018908" in bendamustine.known_basis
    # the ambiguous-name trial that once hid an earlier trial of Acalabrutinib
    assert "NCT07257055" in get("Acalabrutinib", "Mantle cell lymphoma").possible_earlier_trials


def test_the_published_flags_and_hashes(real):
    _, _, _, result = real
    report = summarise(result)
    assert report["eligible_with_related_disease_earlier_trial"] == 19
    assert report["eligible_retrospectively_registered"] == 17
    assert len(report["manifest_hash"]) == 64 and report["manifest_hash"] != report["cohort_hash"]
