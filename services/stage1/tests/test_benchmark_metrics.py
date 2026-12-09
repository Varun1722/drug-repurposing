"""005b metrics: tie-aware recall and MRR, groups as the unit, and a paired bootstrap."""

import pytest

from stage1.benchmark_metrics import (
    Positive,
    cluster_bootstrap,
    group_mrr,
    group_recall,
    hit_credit,
    macro,
    paired_bootstrap,
    random_expectation,
    reciprocal_rank,
    summarise,
)


def pos(group, lo, hi=None, *, n_pool=100, ec="EC:1", mondo="MONDO:1"):
    return Positive(group, mondo, ec, n_pool, lo, lo if hi is None and lo else hi)


def test_a_tie_earns_the_share_of_its_span_inside_the_top_k():
    assert hit_credit(3, 6, 2) == 0.0  # the span starts after k
    assert hit_credit(3, 6, 4) == 0.5  # ranks 3 and 4 of 3..6 are inside
    assert hit_credit(3, 6, 6) == 1.0
    assert hit_credit(1, 1, 1) == 1.0 and hit_credit(2, 2, 1) == 0.0


def test_reciprocal_rank_averages_over_the_span():
    assert reciprocal_rank(1, 1) == 1.0
    assert reciprocal_rank(1, 2) == pytest.approx(0.75)
    assert reciprocal_rank(3, 4) == pytest.approx((1 / 3 + 1 / 4) / 2)


def test_positives_in_a_group_are_averaged_first_so_a_group_counts_once():
    positives = [pos("G1", 1), pos("G1", 90), pos("G2", 90)]
    assert group_recall(positives, 50) == {"G1": 0.5, "G2": 0.0}
    assert macro(group_recall(positives, 50)) == 0.25  # not 1/3, as a pair-level mean would give


def test_a_drug_the_method_does_not_score_is_a_miss_and_lowers_coverage():
    positives = [pos("G1", 1), Positive("G2", "MONDO:2", "EC:2", 100, None, None)]
    assert group_recall(positives, 50) == {"G1": 1.0, "G2": 0.0}
    assert group_mrr(positives) == {"G1": 1.0, "G2": 0.0}
    out = summarise(positives, [10, 50])
    assert (
        out["coverage"] == 0.5 and out["recall_at_50"] == 0.5 and out["median_percentile"] == 100.0
    )


def test_summary_has_every_frozen_metric():
    out = summarise([pos("G1", 4, n_pool=10)], [10, 50, 100])
    assert set(out) == {"n_positives", "n_groups", "coverage", "recall_at_10", "recall_at_50",
                        "recall_at_100", "mrr", "median_percentile"}  # fmt: skip
    assert out["recall_at_10"] == 1.0 and out["mrr"] == 0.25 and out["median_percentile"] == 70.0


def test_random_expectation_is_k_over_the_pool_for_every_k():
    positives = [pos("G1", 7, n_pool=200), pos("G2", 1, n_pool=200)]
    expected = random_expectation(positives)
    for k in (10, 50, 100):
        assert macro(group_recall(expected, k)) == pytest.approx(k / 200)


def test_an_empty_set_has_no_mean_not_zero():
    assert macro({}) != macro({})  # nan: there is nothing to average
    assert summarise([], [50])["n_groups"] == 0


# --- the paired bootstrap --------------------------------------------------------------------


def test_identical_methods_have_a_zero_interval():
    a = {f"G{i}": 0.5 for i in range(20)}
    out = paired_bootstrap(a, dict(a), resamples=500, seed=1)
    assert out["estimate"] == out["low"] == out["high"] == 0.0 and out["n_groups"] == 20


def test_a_method_better_in_every_group_has_a_positive_lower_bound():
    a = {f"G{i}": 0.6 for i in range(30)}
    b = {f"G{i}": 0.2 for i in range(30)}
    out = paired_bootstrap(a, b, resamples=500, seed=1)
    assert out["low"] == pytest.approx(0.4) and out["estimate"] == pytest.approx(0.4)


def test_one_group_carrying_the_difference_gives_an_interval_that_reaches_zero():
    a = {f"G{i}": 1.0 if i == 0 else 0.0 for i in range(10)}
    b = {f"G{i}": 0.0 for i in range(10)}
    out = paired_bootstrap(a, b, resamples=2000, seed=1)
    assert out["estimate"] == pytest.approx(0.1) and out["low"] == 0.0 and out["high"] > 0.2


def test_the_bootstrap_is_reproducible_and_the_seed_matters():
    a = {f"G{i}": (i % 3) / 2 for i in range(12)}
    b = {f"G{i}": (i % 2) / 2 for i in range(12)}
    first = paired_bootstrap(a, b, resamples=1000, seed=5)
    assert first == paired_bootstrap(a, b, resamples=1000, seed=5)
    assert first != paired_bootstrap(a, b, resamples=1000, seed=6)


def test_a_paired_comparison_needs_the_same_groups():
    with pytest.raises(ValueError, match="same groups"):
        paired_bootstrap({"G1": 1.0}, {"G2": 1.0}, resamples=10, seed=1)


# --- 006: resampling by first trial ----------------------------------------------------------


def test_the_trial_bootstrap_estimate_is_the_mean_over_groups_of_the_mean_pair_difference():
    # g1 has two pairs from different trials (1 and 0) and g2 one pair (1): (0.5 + 1) / 2.
    out = cluster_bootstrap(
        [1, 0, 1], ["g1", "g1", "g2"], ["t1", "t2", "t1"], resamples=200, seed=1
    )
    assert out["estimate"] == 0.75 and out["n_clusters"] == 2


def test_the_trial_estimate_equals_the_group_estimate_when_each_group_has_its_own_trial():
    diffs = {"a": 0.5, "b": 0.0, "c": 1.0, "d": -0.5}
    by_group = paired_bootstrap(diffs, {g: 0.0 for g in diffs}, resamples=500, seed=3)
    by_trial = cluster_bootstrap(
        list(diffs.values()), list(diffs), [f"t{g}" for g in diffs], resamples=500, seed=3
    )
    assert by_trial["estimate"] == by_group["estimate"] == 0.25
    # One draw per cluster, the same seed and size: the two resamplings are the same draw.
    assert (by_trial["low"], by_trial["high"]) == (by_group["low"], by_group["high"])


def test_groups_that_share_a_trial_are_not_treated_as_independent():
    # Three groups gain 1 and all come from one trial; three gain nothing, one trial each.
    diffs, groups = [1, 1, 1, 0, 0, 0], ["g1", "g2", "g3", "g4", "g5", "g6"]
    by_group = paired_bootstrap(
        dict(zip(groups, diffs, strict=True)), {g: 0 for g in groups}, resamples=4000, seed=7
    )
    by_trial = cluster_bootstrap(
        diffs, groups, ["A", "A", "A", "B", "C", "D"], resamples=4000, seed=7
    )
    assert by_group["estimate"] == by_trial["estimate"] == 0.5
    # Treating the six groups as independent, "all zeros" is 1 draw in 64 and the lower end stays
    # above zero. Resampling the four trials, trial A is missed 3 times in 8 and the lower end is 0.
    assert by_group["low"] > 0
    assert by_trial["low"] == 0.0 and 0.5 < by_trial["high"] <= 1.0


def test_one_cluster_has_no_spread_and_the_trial_bootstrap_is_reproducible():
    one = cluster_bootstrap([1, 0], ["g1", "g2"], ["t", "t"], resamples=100, seed=1)
    assert (one["low"], one["high"], one["n_clusters"]) == (0.5, 0.5, 1)
    args = ([1, 0, 1, 0], ["a", "b", "c", "d"], ["x", "y", "z", "w"])
    assert cluster_bootstrap(*args, resamples=300, seed=5) == cluster_bootstrap(
        *args, resamples=300, seed=5
    )


def test_the_trial_bootstrap_needs_one_value_per_pair_and_says_so_when_empty():
    with pytest.raises(ValueError, match="one difference, group and cluster per pair"):
        cluster_bootstrap([1], ["g"], [], resamples=10, seed=1)
    assert cluster_bootstrap([], [], [], resamples=10, seed=1)["estimate"] is None
