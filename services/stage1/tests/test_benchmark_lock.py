"""005b: the splits, the scorer rule, the development choice, the freeze and its verification.

Runs on the 003a/005a hand-built world, so every number here can be checked by hand. The real
pinned data is covered in test_benchmark_dev_cases.py.
"""

import copy
import json
from dataclasses import replace
from datetime import date

import pytest
from test_candidates import ALZ, IPF, MASH, RA, world  # noqa: F401  (world is a fixture)
from test_cohort import (  # noqa: F401  (cohort_sources and edges are fixtures)
    SPEC,
    TRIALS,
    build,
    cohort_sources,
    edges,
    exp,
    pair_of,
    trial,
)

import stage1.benchmark_lock as lock
from stage1.baselines import ONTOLOGY, POPULARITY, RANDOM, SIMILAR, BaselineRow, BaselineTable
from stage1.benchmark_lock import (
    BenchmarkError,
    EvalPair,
    Inputs,
    Variant,
    best_of,
    compute_freeze,
    density_bin,
    development_pairs,
    differences,
    evaluate_development,
    is_eligible,
    load_benchmark_spec,
    manifest_hash,
    matrix_spans,
    pairs_hash,
    popularity_bin,
    rarity_bin,
    scorer_eligibility,
    split_variant,
    strata_counts,
    verify_manifest,
    write_artefacts,
)
from stage1.cohort import CohortResult
from stage1.txgnn_checkpoint import CheckpointReport

WORLD_TRIALS = [
    *TRIALS,
    # a development-disease pair: Prednisolone alone for NASH, no model holds it
    trial("NCT20", "2025-08-01", ["NASH"], [exp("Prednisolone")]),
    # a second clean pair for RA, first posted after every cutoff used below
    trial("NCT21", "2026-05-10", ["Rheumatoid arthritis"], [exp("Teriflunomide")]),
]
# NCT12 ("Shared", an ambiguous drug name, 2026-04-10) is a possible earlier trial for every RA
# pair at a later cutoff, so the primary cutoff here has to come before it.
UPLOAD = date(2026, 4, 5)


def world_spec() -> dict:
    """The real rules with the cutoffs moved to dates this tiny world has trials on."""
    raw = copy.deepcopy(load_benchmark_spec())
    raw["cohort"]["primary"]["cutoff"] = "2026-04-05"
    raw["cohort"]["variants"][0]["cutoff"] = "2026-03-01"
    raw["cohort"]["variants"][1]["cutoff"] = "2026-04-05"
    raw["cohort"]["variants"][2]["cutoff"] = "2026-04-05"
    raw["scorers"]["matrix"]["bound"] = UPLOAD.isoformat()
    raw["cohort"]["published_cohort_hash"] = None
    raw["threshold"]["minimum_groups"] = 1
    raw["bootstrap"]["resamples"] = 200
    return raw


def checkpoint(status="exploratory"):
    clean = "eligible" if status == "verified" else "excluded"
    reasons = [] if status == "verified" else ["training:split_and_seed: inferred from a file name"]
    return CheckpointReport("ck-1", status, clean, reasons, [], {})


def inputs(cohort_sources, edges, *, dev=(MASH,), trials=WORLD_TRIALS, published=None):
    return Inputs(
        sources=cohort_sources,
        edges=edges,
        trials=trials,
        base_spec=SPEC,
        dev_ids=set(dev),
        matrix_upload=UPLOAD,
        checkpoint=checkpoint(),
        snapshot={"sha256": "snapshot"},
        pins={"trial_snapshot_sha256": "snapshot"},
        published_cohort_hash=published,
    )


@pytest.fixture
def frozen(cohort_sources, edges):
    bspec = world_spec()
    manifest, artefacts = compute_freeze(inputs(cohort_sources, edges), bspec)
    return bspec, manifest, artefacts


# --- strata ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "text, expected",
    [
        ("<1 in 100,000", "rare"),
        ("1-9 in 100,000", "rare"),
        ("10-99 in 100,000", "not_rare"),
        ("1,000-9,999 in 100,000", "not_rare"),
        ("27583.33 in 100,000", "not_rare"),
        ("prevalence not generated because disease is iatrogenic or drug-induced", "unknown"),
        (None, "unknown"),
        ("", "unknown"),
    ],
)
def test_rarity_reads_the_lower_bound_and_never_calls_a_missing_value_rare(text, expected):
    assert rarity_bin(text) == expected


def test_density_and_popularity_bins_sit_on_the_declared_cut_points():
    assert [density_bin(n) for n in (0, 1, 9, 10)] == ["none", "few", "few", "many"]
    assert [popularity_bin(n) for n in (0, 1, 2, 7, 8)] == [
        "low",
        "low",
        "medium",
        "medium",
        "high",
    ]


# --- splits ----------------------------------------------------------------------------------


def split_world(cohort_sources, edges, variant, mutate=None):
    result = build(cohort_sources, edges, WORLD_TRIALS, dev=())
    pairs = [replace(p, **(mutate or {}).get((p.ec_id, p.mondo_id), {})) for p in result.pairs]
    swapped = CohortResult(
        SPEC, pairs, result.mapping_notes, result.funnel, result.unmapped_top,
        result.ambiguous_conditions, result.boundary_counts, result.snapshot, result.sources_revisions,
    )  # fmt: skip
    known = lock.load_knowledge(cohort_sources)
    return split_variant(variant, swapped, known, cohort_sources), swapped


VARIANT = Variant("primary", date(2026, 3, 1), False, False, True)


def test_a_clean_pair_enters_the_evaluation_with_its_strata(cohort_sources, edges):
    split, _ = split_world(cohort_sources, edges, VARIANT)
    assert {(p.ec_id, p.mondo_id) for p in split.included} == {("EC:4", RA), ("EC:3", RA)}
    one = next(p for p in split.included if p.ec_id == "EC:3")
    assert (one.density, one.rarity, one.popularity) == ("few", "unknown", "low")
    assert split.cohort_hash and split.n_cohort_eligible == 3


def test_a_pair_matrix_cannot_score_is_not_testable(cohort_sources, edges):
    split, _ = split_world(cohort_sources, edges, VARIANT)
    out = {(p.ec_id, p.mondo_id): r for p, r in split.excluded}
    assert out == {("EC:4", ALZ): ["not_matrix_scored"]}


def test_retrospective_pairs_are_out_unless_the_variant_keeps_them(cohort_sources, edges):
    mutate = {("EC:3", RA): {"retrospective": True}}
    split, _ = split_world(cohort_sources, edges, VARIANT, mutate)
    assert ("EC:3", RA) in {(p.ec_id, p.mondo_id) for p, _ in split.excluded}
    keep = replace(VARIANT, include_retrospective=True)
    kept, _ = split_world(cohort_sources, edges, keep, mutate)
    assert ("EC:3", RA) in {(p.ec_id, p.mondo_id) for p in kept.included}


def test_related_disease_pairs_stay_and_are_flagged_unless_the_variant_drops_them(
    cohort_sources, edges
):
    mutate = {("EC:3", RA): {"related_disease_earlier_trials": ["NCT99@MONDO:2"]}}
    split, _ = split_world(cohort_sources, edges, VARIANT, mutate)
    flagged = next(p for p in split.included if p.ec_id == "EC:3")
    assert flagged.related_disease is True
    dropped, _ = split_world(
        cohort_sources, edges, replace(VARIANT, drop_related_disease=True), mutate
    )
    assert ("EC:3", RA) in {
        (p.ec_id, p.mondo_id) for p, r in dropped.excluded if r == ["related_disease"]
    }


def test_a_development_group_is_out_and_every_reason_is_kept_in_order(cohort_sources, edges):
    mutate = {("EC:3", RA): {"development_group": True, "retrospective": True}}
    split, _ = split_world(cohort_sources, edges, VARIANT, mutate)
    reasons = next(r for p, r in split.excluded if (p.ec_id, p.mondo_id) == ("EC:3", RA))
    assert reasons == ["development_group", "retrospective"]
    counts = split.counts()
    assert counts["primary"]["development_group"] == 1
    assert counts["any"] == {"development_group": 1, "not_matrix_scored": 1, "retrospective": 1}


def test_the_pairs_hash_follows_the_pairs_and_their_strata(cohort_sources, edges):
    split, _ = split_world(cohort_sources, edges, VARIANT)
    base = pairs_hash(split.included)
    assert base == pairs_hash(list(reversed(split.included)))
    changed = [replace(split.included[0], popularity="high"), *split.included[1:]]
    assert pairs_hash(changed) != base
    assert pairs_hash(split.included[:1]) != base


def test_strata_are_counted_in_pairs_and_in_groups(cohort_sources, edges):
    split, _ = split_world(cohort_sources, edges, VARIANT)
    counts = strata_counts(split.included)
    assert counts["disease_density"]["few"] == {"pairs": 2, "groups": 1}
    assert counts["merged_node"]["no"] == {"pairs": 2, "groups": 1}


# --- the development set ---------------------------------------------------------------------


def test_the_development_set_is_pairs_no_model_holds_that_a_trial_tests_alone(
    cohort_sources, edges
):
    result = build(cohort_sources, edges, WORLD_TRIALS, dev=(RA, MASH))
    known = lock.load_knowledge(cohort_sources)
    got = {
        (p.ec_id, p.mondo_id) for p in development_pairs(result, {RA, MASH}, known, cohort_sources)
    }
    # Felbinac and Teriflunomide for RA and Prednisolone for NASH. Out: the flagged and the labelled
    # RA pairs (known), Felbinac for NASH (a combination), and every pair for another disease.
    assert got == {("EC:4", RA), ("EC:3", RA), ("EC:2", MASH)}


def test_only_the_development_diseases_themselves_count_not_their_merged_siblings(
    cohort_sources, edges
):
    result = build(cohort_sources, edges, WORLD_TRIALS, dev=(ALZ,))
    known = lock.load_knowledge(cohort_sources)
    assert development_pairs(result, {ALZ}, known, cohort_sources) == []  # drug 4 has no ALZ score


# --- the scorer rule -------------------------------------------------------------------------


def test_matrix_enters_a_clean_comparison_only_at_or_after_its_upload_date():
    spec = world_spec()
    after = scorer_eligibility(spec, UPLOAD, UPLOAD, checkpoint())["matrix"]
    before = scorer_eligibility(spec, date(2026, 4, 4), UPLOAD, checkpoint())["matrix"]
    assert after["eligible"] is True and after["reasons"] == []
    assert before["eligible"] is False and "upload date 2026-04-05" in before["reasons"][0]


def test_txgnn_follows_the_checkpoint_verdict_and_keeps_its_reasons():
    spec = world_spec()
    out = scorer_eligibility(spec, date(2026, 5, 1), UPLOAD, checkpoint("exploratory"))["txgnn"]
    assert out["eligible"] is False and out["status"] == "exploratory"
    assert out["reasons"] == ["training:split_and_seed: inferred from a file name"]
    assert scorer_eligibility(spec, date(2026, 5, 1), UPLOAD, verified_checkpoint("2026-01-01"))[
        "txgnn"
    ]["eligible"]


def test_the_baselines_carry_matrix_s_bound_and_a_moved_upload_date_stops_the_freeze():
    spec = world_spec()
    assert scorer_eligibility(spec, date(2026, 5, 1), UPLOAD, checkpoint())["baselines"]["eligible"]
    early = scorer_eligibility(spec, date(2026, 4, 4), UPLOAD, checkpoint())["baselines"]
    assert early["eligible"] is False and "upload date" in early["reasons"][0]
    with pytest.raises(BenchmarkError, match="declare the bound again"):
        scorer_eligibility(spec, date(2026, 5, 1), date(2026, 8, 1), checkpoint())


# --- the development choice ------------------------------------------------------------------


def test_a_tie_goes_to_the_earlier_name_and_a_better_value_wins():
    order = ["random", "popularity", "similar_disease"]
    assert best_of(order, {"random": 0.3, "popularity": 0.3, "similar_disease": 0.3}) == "random"
    assert (
        best_of(order, {"random": 0.1, "popularity": 0.3, "similar_disease": 0.3}) == "popularity"
    )
    assert best_of(order, {"random": 0.1, "popularity": 0.3, "similar_disease": 0.30001}) == (
        "similar_disease"
    )
    assert best_of(order, {"random": 0.2, "popularity": 0.2 + 1e-12, "similar_disease": 0.1}) == (
        "random"
    )  # equal to nine decimals


def eval_pair(group, ec, mondo="MONDO:1"):
    return EvalPair(ec, mondo, group, ec, mondo, "2026-01-01", "NCT1", False, False, False,
                    "few", "unknown", "low")  # fmt: skip


def table(model, mondo, ranks, n_pool=100):
    rows = [
        BaselineRow(ec, ec, None, None, model, 0.0, r, r, r, False, 0.0, 0)
        for ec, r in ranks.items()
    ]
    return BaselineTable(model, mondo, mondo, mondo, "ok", None, n_pool, 0, 0, None, "m", "d", rows)


def test_the_comparator_and_primary_are_picked_on_recall_at_50_not_at_10(monkeypatch):
    # Group one: X ranks the positive 5th, Y 30th. Group two: X 80th, Y 40th.
    # At k=10 X leads (0.5 against 0); at k=50 Y leads (1.0 against 0.5). The rule says k=50.
    pairs = [eval_pair("g1", "EC:1", "MONDO:1"), eval_pair("g2", "EC:2", "MONDO:2")]
    ranks = {
        POPULARITY: {"MONDO:1": {"EC:1": 5}, "MONDO:2": {"EC:2": 80}},
        SIMILAR: {"MONDO:1": {"EC:1": 30}, "MONDO:2": {"EC:2": 40}},
        ONTOLOGY: {"MONDO:1": {"EC:1": 99}, "MONDO:2": {"EC:2": 99}},
        RANDOM: {"MONDO:1": {"EC:1": 1}, "MONDO:2": {"EC:2": 1}},
    }
    tables = [table(m, d, r) for m, by in ranks.items() for d, r in by.items()]
    matrix = {"transformed": {"EC:1": 5, "EC:2": 80}, "raw": {"EC:1": 30, "EC:2": 40}}
    monkeypatch.setattr(
        lock, "matrix_spans",
        lambda sources, mondo, pool, variant, dev: {
            ec: (r, r) for ec, r in matrix[variant].items() if ec.endswith(mondo[-1])
        },
    )  # fmt: skip
    out = evaluate_development(world_spec(), pairs, tables, None, {"MONDO:1", "MONDO:2"})
    assert out["comparator"]["chosen"] == SIMILAR
    assert out["primary_method"]["chosen"] == "matrix_raw"
    assert out["comparator"]["candidates"][SIMILAR] == 1.0
    assert out["comparator"]["candidates"][POPULARITY] == 0.5
    assert out["n_groups"] == 2 and out["caveat"]
    # Random is its exact expectation (50 of 100), not the one draw above.
    assert out["metrics"][RANDOM]["recall_at_50"] == 0.5
    assert SIMILAR not in out["paired_vs_comparator_recall_at_50"]


def test_a_positive_outside_the_pool_stops_the_development_run(monkeypatch):
    pairs = [eval_pair("g1", "EC:9", "MONDO:1")]
    tables = [table(m, "MONDO:1", {"EC:1": 1}) for m in (RANDOM, POPULARITY, SIMILAR, ONTOLOGY)]
    with pytest.raises(BenchmarkError, match="outside the ranking pool"):
        evaluate_development(world_spec(), pairs, tables, None, {"MONDO:1"})


def test_matrix_scores_are_read_for_development_diseases_only(world):
    sources, _, _ = world
    spans = matrix_spans(sources, RA, {"EC:2", "EC:3", "EC:4"}, "transformed", {RA})
    assert spans == {"EC:3": (1, 1), "EC:2": (2, 2), "EC:4": (3, 3)}
    raw = matrix_spans(sources, RA, {"EC:2", "EC:3", "EC:4"}, "raw", {RA})
    assert raw == {"EC:2": (1, 1), "EC:4": (2, 2), "EC:3": (3, 3)}
    with pytest.raises(PermissionError, match="not a development disease"):
        matrix_spans(sources, RA, {"EC:2"}, "transformed", {MASH})


# --- the freeze and its verification ---------------------------------------------------------


def test_the_manifest_pins_the_cohorts_scorers_baselines_and_the_choice(frozen):
    _, manifest, _ = frozen
    cohorts = manifest["cohorts"]
    assert list(cohorts) == ["w2_matrix_revision", "w2_spec_cutoff", "with_retrospective",
                             "without_related_disease"]  # fmt: skip
    primary, spec_cutoff = cohorts["w2_matrix_revision"], cohorts["w2_spec_cutoff"]
    assert primary["cutoff"] == "2026-04-05" and primary["evaluation"]["n_pairs"] == 1
    assert spec_cutoff["cutoff"] == "2026-03-01" and spec_cutoff["evaluation"]["n_pairs"] == 2
    assert primary["cohort_hash"] != spec_cutoff["cohort_hash"]
    # MATRIX is clean only from its upload date on; TxGNN is out whatever the date.
    assert (
        primary["scorers"]["matrix"]["eligible"]
        and not spec_cutoff["scorers"]["matrix"]["eligible"]
    )
    assert not primary["scorers"]["txgnn"]["eligible"] and primary["scorers"]["txgnn"]["reasons"]
    assert spec_cutoff["clean_matrix_comparison"] is False
    assert (
        manifest["locked"]["comparator"] == RANDOM
    )  # a one-pair set ties; the rule picks the first
    assert manifest["locked"]["primary_method"] == "matrix_transformed"
    assert set(manifest["baselines"]["tables"]) == {RANDOM, POPULARITY, SIMILAR, ONTOLOGY}
    assert manifest["development"]["n_pairs"] == 1 and manifest["development"]["n_groups"] == 1
    assert primary["evaluation"]["enough_groups_for_a_claim"] is True  # 1 group, floor 1
    assert manifest["manifest_hash"] == manifest_hash(manifest)


def test_the_development_disease_never_reaches_an_evaluation(frozen):
    _, _, artefacts = frozen
    for split in artefacts["splits"].values():
        assert all(p.mondo_id != MASH for p in split.included)


def test_a_development_disease_in_the_pairs_stops_the_freeze(cohort_sources, edges, monkeypatch):
    real = lock.split_variant

    def leaky(variant, result, known, sources):
        split = real(variant, result, known, sources)
        split.included.append(replace(split.included[0], mondo_id=MASH))
        return split

    monkeypatch.setattr(lock, "split_variant", leaky)
    with pytest.raises(BenchmarkError, match="development diseases reached the evaluation"):
        compute_freeze(inputs(cohort_sources, edges), world_spec())


def test_making_ra_a_development_disease_takes_its_pairs_out_of_every_evaluation(
    cohort_sources, edges
):
    manifest, _ = compute_freeze(inputs(cohort_sources, edges, dev=(RA,)), world_spec())
    for cohort in manifest["cohorts"].values():
        assert cohort["evaluation"]["n_pairs"] == 0
        assert cohort["excluded_from_evaluation"]["primary"]["development_group"] >= 1
    # RA's own pairs became the development set, and the comparator rests on them.
    assert manifest["development"]["n_pairs"] == 2
    assert manifest["development_results"]["n_groups"] == 1


def test_a_freeze_is_deterministic_and_verifies_against_a_rebuild(cohort_sources, edges, frozen):
    bspec, manifest, _ = frozen
    again, _ = compute_freeze(inputs(cohort_sources, edges), bspec)
    assert again == manifest
    assert verify_manifest(manifest, inputs(cohort_sources, edges), bspec) == []


def test_verification_names_a_changed_choice_a_changed_hash_and_a_changed_input(
    cohort_sources, edges, frozen
):
    bspec, manifest, _ = frozen
    forged = copy.deepcopy(manifest)
    forged["locked"]["comparator"] = "popularity"
    problems = verify_manifest(forged, inputs(cohort_sources, edges), bspec)
    assert any("manifest_hash" in p for p in problems)  # edited without re-hashing
    assert any(p.startswith("locked.comparator") for p in problems)

    forged["manifest_hash"] = manifest_hash(forged)  # re-hashed: the rebuild still disagrees
    problems = verify_manifest(forged, inputs(cohort_sources, edges), bspec)
    assert not any("was edited" in p for p in problems)
    assert any(p.startswith("locked.comparator") for p in problems)

    other = world_spec()
    other["bootstrap"]["seed"] = 1
    assert any(
        "spec_hash" in p for p in verify_manifest(manifest, inputs(cohort_sources, edges), other)
    )

    fewer = inputs(cohort_sources, edges, trials=[t for t in WORLD_TRIALS if t.nct_id != "NCT21"])
    assert any("cohort_hash" in p for p in verify_manifest(manifest, fewer, bspec))


def test_a_cohort_that_no_longer_matches_what_005a_published_stops_the_freeze(
    cohort_sources, edges
):
    with pytest.raises(BenchmarkError, match="not the published one"):
        compute_freeze(inputs(cohort_sources, edges, published="0" * 64), world_spec())
    manifest, _ = compute_freeze(inputs(cohort_sources, edges), world_spec())
    good = compute_freeze(
        inputs(cohort_sources, edges, published=manifest["reproduces_005a"]["rebuilt_cohort_hash"]),
        world_spec(),
    )[0]
    assert good["reproduces_005a"]["match"] is True


def test_the_published_cutoff_cohort_is_rebuilt_with_its_own_spec_untouched(frozen):
    _, manifest, _ = frozen
    spec_cutoff = manifest["cohorts"]["w2_spec_cutoff"]
    assert spec_cutoff["cohort_spec_hash"] == SPEC.spec_hash  # no new spec for the same cutoff
    assert manifest["cohorts"]["w2_matrix_revision"]["cohort_spec_hash"] != SPEC.spec_hash


def test_differences_reads_nested_values_and_missing_keys():
    assert differences({"a": {"b": 1}}, {"a": {"b": 1}}) == []
    assert differences({"a": {"b": 1}}, {"a": {"b": 2}}) == ["a.b: stored 1, rebuilt 2"]
    assert differences({"a": 1}, {"b": 1}) == ["a: not rebuilt", "b: not in the stored manifest"]


def test_the_artefacts_are_written_for_review(frozen, tmp_path):
    _, manifest, artefacts = frozen
    write_artefacts(manifest, artefacts, tmp_path)
    names = {p.name for p in tmp_path.iterdir()}
    assert {"baseline_tables.parquet", "manifest.json", "development_pairs.csv",
            "evaluation_pairs.w2_matrix_revision.csv"} <= names  # fmt: skip
    assert json.loads((tmp_path / "manifest.json").read_text()) == manifest


def test_a_combination_only_pair_never_enters_the_development_set(cohort_sources, edges):
    result = build(cohort_sources, edges, WORLD_TRIALS, dev=(RA,))
    known = lock.load_knowledge(cohort_sources)
    pairs = [
        replace(p, n_single_agent_trials=0) if (p.ec_id, p.mondo_id) == ("EC:4", RA) else p
        for p in result.pairs
    ]
    swapped = replace(result, pairs=pairs)
    got = {(p.ec_id, p.mondo_id) for p in development_pairs(swapped, {RA}, known, cohort_sources)}
    assert got == {
        ("EC:3", RA)
    }  # Felbinac for RA is scored and unknown, but no trial tests it alone


def test_an_evaluation_pair_outside_the_ranking_pool_stops_the_freeze(
    cohort_sources, edges, monkeypatch
):
    real = lock.split_variant

    def outside(variant, result, known, sources):
        split = real(variant, result, known, sources)
        # Drug 1 is flagged known for RA, so MATRIX's candidates never hold it.
        split.included.append(replace(split.included[0], ec_id="EC:1"))
        return split

    monkeypatch.setattr(lock, "split_variant", outside)
    with pytest.raises(BenchmarkError, match="outside the ranking pool"):
        compute_freeze(inputs(cohort_sources, edges), world_spec())


def verified_checkpoint(data_cutoff):
    record = {"training": {"data_cutoff": data_cutoff}}
    return CheckpointReport("ck-2", "verified", "eligible", [], [], record)


def test_a_verified_scorer_still_needs_a_data_cutoff_on_or_before_the_benchmark_cutoff():
    spec = world_spec()
    day = date(2026, 7, 1)
    ok = scorer_eligibility(spec, day, UPLOAD, verified_checkpoint("2026-06-30"))["txgnn"]
    assert ok["eligible"] is True and ok["reasons"] == []
    late = scorer_eligibility(spec, day, UPLOAD, verified_checkpoint("2026-12-01"))["txgnn"]
    assert late["eligible"] is False and "after this cutoff" in late["reasons"][0]
    for missing in (None, "unknown", ""):
        gone = scorer_eligibility(spec, day, UPLOAD, verified_checkpoint(missing))["txgnn"]
        assert gone["eligible"] is False and "no data cutoff" in gone["reasons"][0]


def test_a_scorer_the_rule_does_not_name_is_ineligible():
    scorers = scorer_eligibility(world_spec(), date(2026, 5, 1), UPLOAD, checkpoint())
    assert is_eligible(scorers, "matrix") and is_eligible(scorers, "baselines")
    assert not is_eligible(scorers, "txgnn")
    assert not is_eligible(scorers, "rank_fusion") and not is_eligible(scorers, "")


def test_the_manifest_counts_the_trials_and_drugs_behind_the_groups(frozen):
    _, manifest, _ = frozen
    ev = manifest["cohorts"]["w2_spec_cutoff"]["evaluation"]
    assert (ev["n_pairs"], ev["n_groups"]) == (2, 1)
    assert (ev["n_distinct_trials"], ev["n_distinct_drugs"]) == (2, 2)
    assert manifest["locked"]["primary_k"] == 50


def test_the_published_cohort_hash_comes_from_the_tracked_rules_not_a_data_file(
    cohort_sources, edges
):
    spec = world_spec()
    assert spec["cohort"]["published_cohort_hash"] is None  # this world has no published hash
    pinned = load_benchmark_spec()["cohort"]["published_cohort_hash"]
    assert pinned == "19940f13e0ddfe53f9fe8d6eac2797a538239d888126d2ccab04791cb75302d1"


def test_two_pairs_from_one_trial_count_as_one_trial_and_two_drugs(
    cohort_sources, edges, monkeypatch
):
    real = lock.split_variant

    def shared_trial(variant, result, known, sources):
        split = real(variant, result, known, sources)
        split.included[:] = [replace(p, first_trial="NCT-SHARED") for p in split.included]
        return split

    monkeypatch.setattr(lock, "split_variant", shared_trial)
    manifest, _ = compute_freeze(inputs(cohort_sources, edges), world_spec())
    ev = manifest["cohorts"]["w2_spec_cutoff"]["evaluation"]
    assert (ev["n_pairs"], ev["n_distinct_trials"], ev["n_distinct_drugs"]) == (2, 1, 2)
