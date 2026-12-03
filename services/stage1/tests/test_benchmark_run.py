"""006: the outcome rule, the stratified and error-analysis reports, and the locked run.

The rule and the reports are tested on small hand-made rankings so every number can be checked by
hand. The whole run is tested on the 005b hand-built world. The real data is in
test_benchmark_run_cases.py.
"""

import copy
import json
from dataclasses import replace

import pytest
from test_benchmark_lock import (  # noqa: F401  (frozen, cohort_sources, edges are fixtures)
    MASH,
    RA,
    cohort_sources,
    edges,
    frozen,
    inputs,
    table,
    world,
    world_spec,
)

import stage1.benchmark_run as run
from stage1.benchmark_lock import BenchmarkError, EvalPair
from stage1.benchmark_metrics import Positive
from stage1.benchmark_run import (
    ALL_METHODS,
    OUTCOMES,
    check_result,
    cold_start,
    comparisons,
    decide,
    error_analysis,
    evaluate_cohort,
    evaluation_reader,
    not_run_block,
    pair_key,
    run_locked,
    stratified,
    worse_strata,
    write_result,
)

LOCKED = {
    "primary_k": 50,
    "ks": [10, 50, 100],
    "primary_method": "matrix_raw",
    "comparator": "similar_disease",
}
ELIGIBLE = {"matrix": {"eligible": True}, "baselines": {"eligible": True}}
BOOT = {"resamples": 300, "seed": 11}


# --- the outcome -----------------------------------------------------------------------------


def outcome(*, n=41, est=0.05, low=0.01, high=0.09, scorers=ELIGIBLE, primary="matrix_raw"):
    paired = {"n_groups": n, "estimate": est, "low": low, "high": high}
    return decide(
        world_spec(),
        primary=primary,
        comparator="similar_disease",
        n_groups=n,
        paired=paired,
        scorers=scorers,
    )


def test_a_lower_bound_above_zero_with_enough_groups_is_a_win():
    out = outcome(n=41, low=0.01)
    assert out["outcome"] == "primary_beats_comparator" and out["superiority_claimed"] is True
    assert "default candidate source" in out["consequence"]


def test_a_lower_bound_of_exactly_zero_is_not_a_win():
    # "above zero" is strict: the frozen rule is a positive lower bound.
    assert outcome(low=0.0)["outcome"] == "insufficient_evidence"


def test_an_interval_across_zero_is_insufficient_evidence_and_claims_nothing():
    out = outcome(est=0.011, low=-0.039, high=0.063)
    assert out["outcome"] == "insufficient_evidence" and out["superiority_claimed"] is False
    assert "matrix_raw" in out["consequence"] and "similar_disease" in out["consequence"]
    assert "not shown to beat" in out["consequence"]


def test_an_upper_bound_of_exactly_zero_is_not_a_loss():
    assert outcome(est=-0.05, low=-0.09, high=0.0)["outcome"] == "insufficient_evidence"


def test_an_upper_bound_below_zero_retains_the_baseline():
    out = outcome(est=-0.05, low=-0.09, high=-0.01)
    assert out["outcome"] == "comparator_better" and out["superiority_claimed"] is False
    assert "retain the baseline" in out["consequence"]


def test_too_few_groups_is_never_a_claim_whatever_the_interval_says():
    # The floor in the world's spec is 1, so raise it to the real one (30) and test its edge.
    spec = copy.deepcopy(world_spec())
    spec["threshold"]["minimum_groups"] = 30

    def at(n):
        paired = {"n_groups": n, "estimate": 0.2, "low": 0.1, "high": 0.3}
        return decide(
            spec,
            primary="matrix_raw",
            comparator="similar_disease",
            n_groups=n,
            paired=paired,
            scorers=ELIGIBLE,
        )

    assert at(29)["outcome"] == "too_few_groups" and at(29)["superiority_claimed"] is False
    assert at(30)["outcome"] == "primary_beats_comparator"
    assert at(0)["outcome"] == "too_few_groups"


def test_a_missing_estimate_is_too_few_groups_not_a_crash():
    out = outcome(n=0, est=None, low=None, high=None)
    assert out["outcome"] == "too_few_groups"


@pytest.mark.parametrize(
    "scorers, who",
    [
        ({"matrix": {"eligible": False}, "baselines": {"eligible": True}}, ["matrix"]),
        ({"matrix": {"eligible": True}, "baselines": {"eligible": False}}, ["baselines"]),
        ({"matrix": {"eligible": True}}, ["baselines"]),  # deny by default: not named, out
        ({}, ["matrix", "baselines"]),
    ],
)
def test_a_comparison_that_is_not_clean_is_never_a_claim_even_with_a_great_interval(scorers, who):
    out = outcome(low=0.5, est=0.6, high=0.7, scorers=scorers)
    assert out["outcome"] == "not_a_clean_comparison" and out["superiority_claimed"] is False
    assert out["not_clean"] == who


def test_a_primary_method_that_is_not_matrix_needs_its_own_eligibility():
    out = outcome(low=0.5, est=0.6, high=0.7, primary="txgnn")
    assert (
        out["outcome"] == "not_a_clean_comparison"
        and out["not_clean"] == ["txgnn", "baselines"][:1]
    )


def test_every_outcome_declares_its_consequence_before_any_result():
    assert set(OUTCOMES) == {
        "not_a_clean_comparison",
        "too_few_groups",
        "primary_beats_comparator",
        "comparator_better",
        "insufficient_evidence",
    }
    assert [k for k, v in OUTCOMES.items() if v["claim"]] == ["primary_beats_comparator"]


def test_the_decision_reads_the_frozen_threshold_not_its_own_constant():
    spec = copy.deepcopy(world_spec())
    spec["threshold"]["minimum_groups"] = 100
    paired = {"n_groups": 41, "estimate": 0.2, "low": 0.1, "high": 0.3}
    out = decide(
        spec,
        primary="matrix_raw",
        comparator="similar_disease",
        n_groups=41,
        paired=paired,
        scorers=ELIGIBLE,
    )
    assert out["outcome"] == "too_few_groups" and out["minimum_groups"] == 100


def test_the_comparisons_are_each_method_against_the_comparator_and_the_primary_against_the_rest():
    got = comparisons("matrix_raw", "similar_disease")
    assert ("similar_disease", "similar_disease") not in got
    assert ("matrix_raw", "similar_disease") in got  # the gate's comparison
    assert ("matrix_raw", "random") in got and ("matrix_raw", "popularity") in got
    assert ("matrix_raw", "matrix_transformed") in got
    assert len(got) == len(set(got)) == 9
    assert pair_key("matrix_raw", "similar_disease") == "matrix_raw__minus__similar_disease"


# --- stratified recall, cold start and error analysis ----------------------------------------


def make_pair(i, *, density="few", popularity="low", group=None, trial=None):
    return EvalPair(
        f"EC:{i}", f"MONDO:{i}", group or f"g{i}", f"drug{i}", f"disease{i}", "2026-08-01",
        trial or f"NCT{i}", False, False, False, density, "unknown", popularity,
    )  # fmt: skip


def spans(lo, hi=None, n=100):
    return lambda i, g: Positive(g, f"MONDO:{i}", f"EC:{i}", n, lo, lo if hi is None else hi)


def by_method_for(pairs, primary_lo, comparator_lo):
    """Primary and comparator get the given rank for each pair; every other method ties the pool."""
    out = {m: [] for m in ALL_METHODS}
    for p, a, b in zip(pairs, primary_lo, comparator_lo, strict=True):
        for m in ALL_METHODS:
            lo, hi = {"matrix_raw": (a, a), "similar_disease": (b, b)}.get(m, (1, 100))
            out[m].append(Positive(p.group_id, p.mondo_id, p.ec_id, 100, lo, hi))
    return out


def test_a_stratum_of_five_groups_gets_numbers_and_a_smaller_one_only_a_count():
    # Seven 'few' groups; the primary finds the first five in the top 50 and the comparator the
    # first two. Three 'none' groups: a count and nothing else.
    pairs = [make_pair(i, density="few") for i in range(1, 8)] + [
        make_pair(i, density="none") for i in range(8, 11)
    ]
    a = [10] * 5 + [90] * 2 + [10] * 3
    b = [10] * 2 + [90] * 5 + [90] * 3
    out = stratified(pairs, by_method_for(pairs, a, b), LOCKED, BOOT)
    few, none = out["disease_density"]["few"], out["disease_density"]["none"]
    assert (few["pairs"], few["groups"]) == (7, 7)
    assert few["recall_at_50"]["matrix_raw"] == pytest.approx(5 / 7)
    assert few["recall_at_50"]["similar_disease"] == pytest.approx(2 / 7)
    assert few["recall_at_50"]["random"] == pytest.approx(0.5)  # k / pool: 50 of 100
    assert few["primary_minus_comparator"]["estimate"] == pytest.approx(3 / 7)
    assert (none["pairs"], none["groups"]) == (3, 3)
    assert set(none) == {"pairs", "groups"}  # no number, no interval


def test_the_floor_for_a_stratum_is_exactly_five_groups():
    def groups(n):
        pairs = [make_pair(i, density="none") for i in range(1, n + 1)]
        return stratified(pairs, by_method_for(pairs, [10] * n, [90] * n), LOCKED, BOOT)[
            "disease_density"
        ]["none"]

    assert "recall_at_50" not in groups(4) and "recall_at_50" in groups(5)


def test_a_stratum_where_the_two_are_level_is_not_listed_as_worse():
    pairs = [make_pair(i) for i in range(1, 7)]
    level = stratified(pairs, by_method_for(pairs, [10] * 6, [10] * 6), LOCKED, BOOT)
    assert level["disease_density"]["few"]["primary_minus_comparator"]["estimate"] == 0.0
    assert worse_strata(level) == []


def test_strata_where_the_primary_is_worse_are_listed_only_when_they_can_be_assessed():
    # 'low' popularity: five groups where the comparator wins. 'high': three groups, same story.
    pairs = [make_pair(i, popularity="low") for i in range(1, 6)] + [
        make_pair(i, popularity="high") for i in range(6, 9)
    ]
    a, b = [90] * 8, [10] * 8
    strata = stratified(pairs, by_method_for(pairs, a, b), LOCKED, BOOT)
    worse = worse_strata(strata)
    names = {(w["dimension"], w["stratum"]) for w in worse}
    assert ("drug_popularity", "low") in names
    assert ("drug_popularity", "high") not in names  # three groups: a count only
    assert all(w["estimate"] < 0 for w in worse)
    assert worse_strata(stratified(pairs, by_method_for(pairs, b, a), LOCKED, BOOT)) == []


def test_the_same_pair_is_in_every_dimension_once():
    pairs = [make_pair(i) for i in range(1, 7)]
    strata = stratified(pairs, by_method_for(pairs, [10] * 6, [10] * 6), LOCKED, BOOT)
    for dim, bins in strata.items():
        assert sum(e["pairs"] for e in bins.values()) == 6, dim


def test_cold_start_reports_the_groups_with_no_known_drug_and_each_baseline_there():
    pairs = [make_pair(i, density="none") for i in range(1, 7)] + [make_pair(7, density="few")]
    by = by_method_for(pairs, [10] * 7, [90] * 7)
    out = cold_start(pairs, by, [], LOCKED)
    assert (
        out["groups_with_no_known_drug"] == 6
        and out["pairs_with_no_known_drug_for_the_disease"] == 6
    )
    # The similar-disease baseline cannot beat random where there is nothing to borrow: here it
    # is given rank 90, the value below is what the report states, not an assumption.
    assert out["recall_at_50"]["similar_disease"] == 0.0
    assert out["recall_at_50"]["random"] == pytest.approx(0.5)
    few = cold_start(
        [make_pair(1, density="none")], by_method_for([make_pair(1)], [10], [90]), [], LOCKED
    )
    assert few["note"] == "fewer than 5 groups: a count only" and "recall_at_50" not in few


def test_error_analysis_splits_pairs_by_who_found_them_and_names_the_ones_that_differ():
    pairs = [make_pair(i) for i in range(1, 5)]
    # 1: both find it; 2: only the primary; 3: only the comparator; 4: neither.
    out = error_analysis(pairs, by_method_for(pairs, [5, 5, 90, 90], [5, 90, 5, 90]), LOCKED)
    assert out["found_in_top_50"] == {
        "both": 1,
        "only_primary": 1,
        "only_comparator": 1,
        "neither": 1,
    }
    assert out["only_primary"] == ["drug2 for disease2"]
    assert out["only_comparator"] == ["drug3 for disease3"]
    assert out["neither"] == ["drug4 for disease4"]


def test_a_pair_is_found_when_at_least_half_its_rank_span_is_inside_the_cut():
    pairs = [make_pair(1)]
    for span, found in (((45, 52), True), ((45, 60), False), ((46, 55), True), ((1, 400), False)):
        by = by_method_for(pairs, [90], [90])
        by["matrix_raw"][0] = Positive("g1", "MONDO:1", "EC:1", 400, *span)
        got = error_analysis(pairs, by, LOCKED)["found_in_top_50"]["only_primary"]
        assert got == (1 if found else 0), span


def test_a_baseline_with_no_evidence_does_not_find_every_pair_by_tying_the_whole_pool():
    # The comparator ties a pool of 400 (credit 50/400 = 0.125). It must not be counted as having
    # found a pair the primary method ranked 10th.
    pairs = [make_pair(1)]
    by = by_method_for(pairs, [10], [90])
    by["similar_disease"][0] = Positive("g1", "MONDO:1", "EC:1", 400, 1, 400)
    assert error_analysis(pairs, by, LOCKED)["found_in_top_50"]["only_primary"] == 1


def test_cold_start_reports_the_locked_primary_method_not_a_fixed_name():
    pairs = [make_pair(i, density="none") for i in range(1, 7)]
    by = by_method_for(pairs, [10] * 6, [90] * 6)
    by["matrix_transformed"] = [Positive(p.group_id, p.mondo_id, p.ec_id, 100, 5, 5) for p in pairs]
    other = {**LOCKED, "primary_method": "matrix_transformed"}
    out = cold_start(pairs, by, [], other)
    assert (
        out["recall_at_50"]["matrix_transformed"] == 1.0 and "matrix_raw" not in out["recall_at_50"]
    )


def test_the_decision_reads_the_numbers_as_stored_so_it_never_contradicts_them(
    cohort_sources, edges, frozen
):
    # A lower bound of 4e-7 is stored as 0.0; the decision must then be the one for 0.0.
    from stage1.benchmark_lock import clean

    paired = clean({"n_groups": 41, "estimate": 0.1, "low": 4e-7, "high": 0.2})
    out = decide(
        world_spec(), primary="matrix_raw", comparator="similar_disease",
        n_groups=41, paired=paired, scorers=ELIGIBLE,
    )  # fmt: skip
    assert paired["low"] == 0.0 and out["outcome"] == "insufficient_evidence"


def test_the_stratum_worse_list_is_rounded_like_the_rest_of_the_result():
    pairs = [make_pair(i) for i in range(1, 7)]
    strata = stratified(pairs, by_method_for(pairs, [90] * 6, [10] * 6), LOCKED, BOOT)
    for entry in worse_strata(strata):
        assert all(entry[k] == round(entry[k], 6) for k in ("estimate", "low", "high"))


# --- the reader, the not-run block, the write-once result ------------------------------------


def test_matrix_scores_are_read_for_the_frozen_evaluation_diseases_only_and_each_once(
    world, monkeypatch
):
    sources, _, _ = world
    calls = []
    monkeypatch.setattr(
        run, "read_matrix_spans", lambda s, m, pool, variant: calls.append((m, variant)) or {}
    )
    read = evaluation_reader(sources, {RA})
    read(RA, {"EC:2"}, "raw")
    read(RA, {"EC:2"}, "raw")
    read(RA, {"EC:2"}, "transformed")
    assert calls == [(RA, "raw"), (RA, "transformed")]
    with pytest.raises(PermissionError, match="not a disease of the frozen evaluation"):
        read(MASH, {"EC:2"}, "raw")
    assert len(calls) == 2


def test_txgnn_and_fusion_and_w1_are_reported_not_run_with_the_manifest_s_reasons(frozen):
    _, manifest, _ = frozen
    block = not_run_block(manifest, {RA}, {MASH})
    assert block["txgnn"]["scored"] is False and block["txgnn"]["eligible"] is False
    assert block["txgnn"]["reasons"] == ["training:split_and_seed: inferred from a file name"]
    assert (
        block["rank_fusion"]["run"] is False
        and block["rank_fusion"]["diseases_scored_by_both"] == 0
    )
    assert block["w1"]["run"] is False and "no W1 cohort" in block["w1"]["reason"]


def test_fusion_that_could_run_stops_the_report_instead_of_being_called_not_run(frozen):
    _, manifest, _ = frozen
    with pytest.raises(BenchmarkError, match="fusion could run"):
        not_run_block(manifest, {RA}, {RA})


def locked_run(cohort_sources, edges, frozen, **kw):
    bspec, manifest, _ = frozen
    return run_locked(inputs(cohort_sources, edges), bspec, manifest, set(), **kw)


def test_the_locked_run_scores_every_method_on_every_frozen_cohort(cohort_sources, edges, frozen):
    result, rows = locked_run(cohort_sources, edges, frozen)
    _, manifest, _ = frozen
    assert list(result["cohorts"]) == list(manifest["cohorts"])
    assert result["manifest_hash"] == manifest["manifest_hash"]
    assert result["spec_hash"] == manifest["spec_hash"]
    primary = result["cohorts"]["w2_matrix_revision"]
    assert set(primary["metrics"]) == set(ALL_METHODS)
    # World numbers by hand. RA's pool is EC:2, EC:3, EC:4 and the one evaluation positive is EC:3.
    # MATRIX transformed ranks it 1st, raw 3rd, and every baseline ties the three drugs.
    assert primary["metrics"]["matrix_transformed"]["mrr"] == 1.0
    assert primary["metrics"]["matrix_raw"]["mrr"] == pytest.approx(1 / 3, abs=1e-6)
    assert primary["metrics"]["random"]["mrr"] == pytest.approx((1 + 1 / 2 + 1 / 3) / 3, abs=1e-6)
    assert primary["metrics"]["random"]["median_percentile"] == pytest.approx(66.67)
    assert primary["metrics"]["matrix_raw"]["coverage"] == 1.0
    assert primary["txgnn"] == {"eligible": False, "coverage": 0.0, "scored": False}
    assert len(rows) == sum(c["n_pairs"] for c in result["cohorts"].values())


def test_only_the_primary_cohort_carries_strata_and_the_error_analysis(
    cohort_sources, edges, frozen
):
    result, _ = locked_run(cohort_sources, edges, frozen)
    assert {"strata", "cold_start", "error_analysis"} <= set(
        result["cohorts"]["w2_matrix_revision"]
    )
    assert "strata" not in result["cohorts"]["w2_spec_cutoff"]


def test_a_cohort_that_is_not_a_clean_matrix_comparison_is_labelled_so(
    cohort_sources, edges, frozen
):
    result, _ = locked_run(cohort_sources, edges, frozen)
    assert result["cohorts"]["w2_matrix_revision"]["clean_comparison"] is True
    assert result["cohorts"]["w2_spec_cutoff"]["clean_comparison"] is False


def test_the_decision_in_the_result_is_the_one_decide_gives_for_the_stored_numbers(
    cohort_sources, edges, frozen
):
    bspec, manifest, _ = frozen
    result, _ = locked_run(cohort_sources, edges, frozen)
    primary = result["cohorts"]["w2_matrix_revision"]
    key = pair_key(result["locked"]["primary_method"], result["locked"]["comparator"])
    again = decide(
        bspec,
        primary=result["locked"]["primary_method"],
        comparator=result["locked"]["comparator"],
        n_groups=primary["n_groups"],
        paired=primary["paired_recall_at_50"][key],
        scorers=manifest["cohorts"]["w2_matrix_revision"]["scorers"],
    )
    for field in ("outcome", "estimate", "low", "high", "consequence", "n_groups"):
        assert result["decision"][field] == again[field]
    # One group, a difference of zero: the interval is a point at zero, which is not a win.
    assert result["decision"]["outcome"] == "insufficient_evidence"
    assert result["decision"]["interval_by_first_trial"]["n_clusters"] == 1


def test_matrix_is_read_for_the_evaluation_disease_and_for_no_other_in_the_run(
    cohort_sources, edges, frozen, monkeypatch
):
    seen = []
    real = run.read_matrix_spans
    monkeypatch.setattr(
        run, "read_matrix_spans", lambda s, m, pool, v: seen.append(m) or real(s, m, pool, v)
    )
    locked_run(cohort_sources, edges, frozen)
    assert seen and set(seen) == {RA}
    assert MASH not in seen  # the development disease is not an evaluation disease


def test_a_manifest_that_does_not_match_a_rebuild_stops_the_run_before_any_score_is_read(
    cohort_sources, edges, frozen, monkeypatch
):
    bspec, manifest, _ = frozen
    seen = []
    monkeypatch.setattr(run, "read_matrix_spans", lambda *a: seen.append(a) or {})
    forged = copy.deepcopy(manifest)
    forged["locked"]["comparator"] = "popularity"
    with pytest.raises(BenchmarkError, match="does not match a rebuild"):
        run_locked(inputs(cohort_sources, edges), bspec, forged, set())
    assert seen == []


def test_a_rerun_gives_the_same_result_and_the_check_finds_nothing(cohort_sources, edges, frozen):
    a, _ = locked_run(cohort_sources, edges, frozen)
    b, _ = locked_run(cohort_sources, edges, frozen)
    assert check_result(a, b) == []
    assert a["result_hash"] == b["result_hash"]


def test_the_check_names_an_edited_result_and_a_changed_number_and_ignores_who_ran_it(
    cohort_sources, edges, frozen
):
    a, _ = locked_run(cohort_sources, edges, frozen)
    forged = copy.deepcopy(a)
    forged["decision"]["outcome"] = "primary_beats_comparator"
    problems = check_result(forged, a)
    assert any("edited after it was recorded" in p for p in problems)
    assert any(p.startswith("decision.outcome") for p in problems)
    other = copy.deepcopy(a)
    other["recorded"] = {"date": "2030-01-01", "code_sha256": {}}
    assert check_result(other, a) == []


def test_the_locked_pass_is_written_once(cohort_sources, edges, frozen, tmp_path):
    result, rows = locked_run(cohort_sources, edges, frozen)
    path, csv = tmp_path / "gate_a_result.json", tmp_path / "pairs.csv"
    write_result(result, rows, path, csv)
    assert json.loads(path.read_text())["result_hash"] == result["result_hash"]
    assert len(csv.read_text().splitlines()) == len(rows) + 1
    with pytest.raises(SystemExit, match="run once"):
        write_result(result, rows, path, csv)


def test_the_result_records_the_code_that_produced_it(cohort_sources, edges, frozen):
    result, _ = locked_run(cohort_sources, edges, frozen)
    assert set(result["recorded"]["code_sha256"]) == set(run.CODE_FILES)
    assert all(len(h) == 64 for h in result["recorded"]["code_sha256"].values())


# --- one cohort, end to end, on rankings made by hand ----------------------------------------


def synthetic_cohort(txgnn_eligible=False):
    """Four groups over two trials. Primary finds groups 1 and 2 at rank 10, group 3 at rank 30 and misses group 4 (90);
    the comparator misses all four (90); every other baseline ranks them 60."""
    pairs = [
        make_pair(1, trial="NCT-A"), make_pair(2, trial="NCT-A"),
        make_pair(3, trial="NCT-A"), make_pair(4, trial="NCT-B"),
    ]  # fmt: skip
    ranks = {"random": 1, "popularity": 60, "similar_disease": 90, "similar_disease_ontology": 60}
    tables = [
        table(model, f"MONDO:{i}", {f"EC:{i}": rank}, n_pool=100)
        for model, rank in ranks.items()
        for i in range(1, 5)
    ]
    tables[[t.model for t in tables].index("similar_disease")] = replace(
        tables[[t.model for t in tables].index("similar_disease")], status="no_evidence"
    )
    raw = {1: 10, 2: 10, 3: 30, 4: 90}
    spans_of = {"raw": raw, "transformed": {i: 20 for i in range(1, 5)}}

    def read(mondo, pool, variant):
        i = int(mondo.split(":")[1])
        return {f"EC:{i}": (spans_of[variant][i],) * 2}

    cohort = {
        "name": "w2_matrix_revision", "cutoff": "2026-07-01", "primary": True,
        "scorers": {**ELIGIBLE, "txgnn": {"eligible": txgnn_eligible}},
        "n_cohort_eligible": 5, "excluded_from_evaluation": {"any": {"not_matrix_scored": 1}},
    }  # fmt: skip
    return pairs, tables, read, cohort


def test_one_cohort_end_to_end_on_rankings_made_by_hand():
    pairs, tables, read, cohort = synthetic_cohort()
    block, rows = evaluate_cohort(world_spec(), LOCKED, cohort, pairs, tables, read)
    metrics = block["metrics"]
    assert (block["n_pairs"], block["n_groups"], block["n_distinct_trials"]) == (4, 4, 2)
    assert (
        metrics["matrix_raw"]["recall_at_50"] == 0.75
        and metrics["similar_disease"]["recall_at_50"] == 0.0
    )
    assert metrics["popularity"]["recall_at_50"] == 0.0 and metrics["random"]["recall_at_50"] == 0.5
    assert metrics["matrix_transformed"]["recall_at_10"] == 0.0
    assert metrics["matrix_transformed"]["recall_at_50"] == 1.0
    assert metrics["matrix_raw"]["recall_at_10"] == 0.5  # only the first two are inside the top 10
    assert metrics["matrix_raw"]["mrr"] == pytest.approx((2 / 10 + 1 / 30 + 1 / 90) / 4)
    paired = block["paired_recall_at_50"][pair_key("matrix_raw", "similar_disease")]
    assert paired["estimate"] == 0.75 and paired["n_groups"] == 4  # at k = 50, not at k = 10
    assert set(block["paired_recall_at_50"]) == {
        pair_key(a, b) for a, b in comparisons("matrix_raw", "similar_disease")
    }
    assert (
        block["paired_recall_at_50"][pair_key("matrix_raw", "matrix_transformed")]["estimate"]
        == -0.25
    )
    # Resampled by trial, the unit is the two trials (one of them carries three of the groups).
    by_trial = block["primary_minus_comparator_by_trial"]
    assert by_trial["n_clusters"] == 2 and by_trial["estimate"] == 0.75
    assert by_trial["low"] <= by_trial["estimate"] <= by_trial["high"]
    assert [r["matrix_raw_credit_at_50"] for r in rows] == [1.0, 1.0, 1.0, 0.0]
    assert block["clean_comparison"] is True and block["txgnn"]["scored"] is False
    assert "MATRIX could not score 1 of 5" in block["coverage_note"]


def test_the_cold_start_report_counts_only_the_evaluation_diseases_tables_with_no_evidence():
    pairs, tables, read, cohort = synthetic_cohort()
    block, _ = evaluate_cohort(world_spec(), LOCKED, cohort, pairs, tables, read)
    assert block["cold_start"]["tables_with_no_evidence"] == {
        "similar_disease": 1,
        "similar_disease_ontology": 0,
    }
    outside = [replace(t, disease_mondo="MONDO:99", status="no_evidence") for t in tables]
    assert cold_start(pairs, by_method_for(pairs, [10] * 4, [90] * 4), outside, LOCKED)[
        "tables_with_no_evidence"
    ] == {"similar_disease": 0, "similar_disease_ontology": 0}


def test_a_secondary_cohort_is_labelled_not_clean_and_carries_no_strata():
    pairs, tables, read, cohort = synthetic_cohort()
    cohort = {**cohort, "primary": False, "scorers": {"matrix": {"eligible": False},
              "baselines": {"eligible": False}, "txgnn": {"eligible": False}}}  # fmt: skip
    block, _ = evaluate_cohort(world_spec(), LOCKED, cohort, pairs, tables, read)
    assert block["clean_comparison"] is False
    assert "strata" not in block and "error_analysis" not in block


# --- the walkthrough pair --------------------------------------------------------------------


def test_the_walkthrough_pair_is_chosen_by_a_fixed_rule_not_by_taste():
    import pandas as pd

    from stage1.benchmark_run_example import choose_pair

    def frame(primary, comparator):
        return pd.DataFrame(
            {
                "matrix_raw_credit_at_50": primary,
                "similar_disease_credit_at_50": comparator,
                "n": range(len(primary)),
            }
        )

    pick, clause = choose_pair(
        frame([1.0, 0.0, 1.0], [1.0, 0.0, 0.0]), "matrix_raw", "similar_disease"
    )
    assert pick["n"] == 2 and "primary method finds and the comparator does not" in clause
    pick, clause = choose_pair(frame([0.0, 1.0], [1.0, 1.0]), "matrix_raw", "similar_disease")
    assert pick["n"] == 0 and "comparator finds and the primary method does not" in clause
    pick, clause = choose_pair(frame([1.0, 1.0], [1.0, 1.0]), "matrix_raw", "similar_disease")
    assert pick["n"] == 0 and "agree" in clause


# --- the command line cannot make a second pass or peek ---------------------------------------


def test_run_refuses_when_a_result_exists_and_reads_nothing(monkeypatch, tmp_path):
    made = tmp_path / "gate_a_result.json"
    made.write_text("{}")
    monkeypatch.setattr(run, "RESULT", made)
    monkeypatch.setattr(run, "load_inputs", lambda *_: pytest.fail("inputs were opened"))
    monkeypatch.setattr(run, "run_locked", lambda *_: pytest.fail("a second pass was started"))
    with pytest.raises(SystemExit, match="run once"):
        run.main(["run"])


def test_run_takes_no_paths_so_it_cannot_write_a_second_pass_elsewhere():
    with pytest.raises(SystemExit):
        run.main(["run", "--result", "/tmp/elsewhere.json"])


def test_check_without_a_stored_result_stops_before_any_score_is_read(monkeypatch, tmp_path):
    monkeypatch.setattr(run, "load_inputs", lambda *_: pytest.fail("inputs were opened"))
    monkeypatch.setattr(run, "run_locked", lambda *_: pytest.fail("scores were read"))
    with pytest.raises(SystemExit, match="nothing to check"):
        run.main(["check", "--result", str(tmp_path / "missing.json")])


def test_check_of_an_edited_result_stops_before_any_score_is_read(monkeypatch, tmp_path, capsys):
    path = tmp_path / "gate_a_result.json"
    path.write_text(json.dumps({"decision": {"outcome": "x"}, "result_hash": "0" * 64}))
    monkeypatch.setattr(run, "load_inputs", lambda *_: pytest.fail("inputs were opened"))
    assert run.main(["check", "--result", str(path)]) == 1
    assert "edited after it was recorded" in capsys.readouterr().out


def test_the_walkthrough_is_not_the_only_writer_the_pairs_csv_also_blocks_a_second_pass(
    cohort_sources, edges, frozen, tmp_path
):
    result, rows = locked_run(cohort_sources, edges, frozen)
    (tmp_path / "pairs.csv").write_text("x")
    with pytest.raises(SystemExit, match="already exists"):
        write_result(result, rows, tmp_path / "r.json", tmp_path / "pairs.csv")


def test_the_run_hands_the_decision_the_rounded_numbers_it_stores(
    cohort_sources, edges, frozen, monkeypatch
):
    seen = []
    real = run.decide
    monkeypatch.setattr(run, "decide", lambda *a, **kw: seen.append(kw["paired"]) or real(*a, **kw))
    monkeypatch.setattr(
        run,
        "paired_bootstrap",
        lambda a, b, **kw: {"n_groups": len(a), "estimate": 0.12345678, "low": 4e-7, "high": 0.2},
    )
    result, _ = locked_run(cohort_sources, edges, frozen)
    assert seen == [{"n_groups": 1, "estimate": 0.123457, "low": 0.0, "high": 0.2}]
    assert result["decision"]["outcome"] == "insufficient_evidence"
