"""005b: the metrics the benchmark freezes, exactly as 006 will compute them.

A method gives each positive a span of ranks in the ranking pool (a tie occupies several ranks, a
method that does not score the drug gives it none). Everything here reads those spans, so a tie
never helps or hurts a method by the order it happened to be written in.

- Recall@k credits a positive with the share of its span inside the top k. That is the exact
  expectation if tied drugs were shuffled, so no method gains from an arbitrary order.
- MRR credits a positive with the mean of 1/rank over its span, for the same reason.
- A drug a method does not score counts as a miss, and `coverage` says how often that happened.
  Missing is never a zero score, but it cannot be a hit.
- The unit is the disease group (a merged PrimeKG node counts once). Positives in a group are
  averaged first, then groups are averaged.
- The bootstrap resamples groups and uses the same draw for both methods, so it measures their
  difference, not each one's noise.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from statistics import median

import numpy as np

from stage1.baselines import percentile


@dataclass(frozen=True)
class Positive:
    """One reference positive and the span of ranks a method gave it."""

    group_id: str
    mondo_id: str
    ec_id: str
    n_pool: int
    lo: int | None  # None when the method has no score for the drug
    hi: int | None


def hit_credit(lo: int, hi: int, k: int) -> float:
    """The share of the ranks `lo..hi` that fall in the top k."""
    return min(max((k - lo + 1) / (hi - lo + 1), 0.0), 1.0)


def reciprocal_rank(lo: int, hi: int) -> float:
    """Mean of 1/rank over the ranks `lo..hi`."""
    return sum(1 / r for r in range(lo, hi + 1)) / (hi - lo + 1)


def _by_group(positives: Sequence[Positive], credit) -> dict[str, float]:
    sums: dict[str, list[float]] = {}
    for p in positives:
        sums.setdefault(p.group_id, []).append(0.0 if p.lo is None else credit(p))
    return {group: sum(values) / len(values) for group, values in sorted(sums.items())}


def group_recall(positives: Sequence[Positive], k: int) -> dict[str, float]:
    return _by_group(positives, lambda p: hit_credit(p.lo, p.hi, k))


def group_mrr(positives: Sequence[Positive]) -> dict[str, float]:
    return _by_group(positives, lambda p: reciprocal_rank(p.lo, p.hi))


def macro(per_group: dict[str, float]) -> float:
    return sum(per_group.values()) / len(per_group) if per_group else float("nan")


def summarise(positives: Sequence[Positive], ks: Sequence[int]) -> dict:
    """Every frozen metric for one method on one set of positives."""
    scored = [p for p in positives if p.lo is not None]
    percentiles = [percentile(p.lo, p.hi, p.n_pool) for p in scored]
    return {
        "n_positives": len(positives),
        "n_groups": len({p.group_id for p in positives}),
        "coverage": len(scored) / len(positives) if positives else float("nan"),
        **{f"recall_at_{k}": macro(group_recall(positives, k)) for k in ks},
        "mrr": macro(group_mrr(positives)),
        "median_percentile": median(percentiles) if percentiles else None,
    }


def random_expectation(positives: Sequence[Positive]) -> list[Positive]:
    """The random baseline's exact expectation: every drug in the pool tied for every rank."""
    return [Positive(p.group_id, p.mondo_id, p.ec_id, p.n_pool, 1, p.n_pool) for p in positives]


def paired_bootstrap(
    a: dict[str, float], b: dict[str, float], *, resamples: int, seed: int
) -> dict:
    """Mean of (a - b) over groups with a 95% interval from resampling the groups."""
    if set(a) != set(b):
        raise ValueError("a paired comparison needs both methods on the same groups")
    groups = sorted(a)
    if not groups:
        return {"n_groups": 0, "estimate": None, "low": None, "high": None}
    diff = np.array([a[g] - b[g] for g in groups])
    draws = np.random.default_rng(seed).integers(0, len(groups), size=(resamples, len(groups)))
    means = diff[draws].mean(axis=1)
    low, high = np.percentile(means, [2.5, 97.5])
    return {
        "n_groups": len(groups),
        "estimate": float(diff.mean()),
        "low": float(low),
        "high": float(high),
    }


def cluster_bootstrap(
    diffs: Sequence[float],
    groups: Sequence[str],
    clusters: Sequence[str],
    *,
    resamples: int,
    seed: int,
) -> dict:
    """Mean over groups of the mean pair difference, with a 95% interval from resampling clusters.

    One trial can supply several pairs and several groups, so the groups are not independent. This
    draws whole clusters (the pair's first trial) with replacement, keeps every pair of a drawn
    cluster once per draw, averages the pair differences within each group, then averages the
    groups, each weighted by how often its pairs were drawn (a group whose only trial is drawn
    twice counts twice, as in `paired_bootstrap`). Without resampling, the estimate equals
    `paired_bootstrap`'s, and when every group has one pair and its own trial, and the sorted
    group and cluster ids line up, the two intervals are the same draws.
    """
    if not (len(diffs) == len(groups) == len(clusters)):
        raise ValueError("one difference, group and cluster per pair")
    if not diffs:
        return {"n_clusters": 0, "estimate": None, "low": None, "high": None}
    cluster_ids, group_ids = sorted(set(clusters)), sorted(set(groups))
    row = {c: i for i, c in enumerate(cluster_ids)}
    col = {g: i for i, g in enumerate(group_ids)}
    total = np.zeros((len(cluster_ids), len(group_ids)))
    count = np.zeros_like(total)
    for d, g, c in zip(diffs, groups, clusters):
        total[row[c], col[g]] += d
        count[row[c], col[g]] += 1

    pairs_in_group = count.sum(axis=0)

    def macro_of(draws_of_cluster: np.ndarray) -> np.ndarray:
        """Group means weighted by how often the group's pairs were drawn, per original pair."""
        num, den = draws_of_cluster @ total, draws_of_cluster @ count
        weight = den / pairs_in_group
        with np.errstate(invalid="ignore", divide="ignore"):
            mean = np.where(den > 0, num / den, 0.0)
        return (weight * mean).sum(axis=1) / weight.sum(axis=1)

    estimate = float(macro_of(np.ones((1, len(cluster_ids))))[0])
    draws = np.random.default_rng(seed).integers(
        0, len(cluster_ids), size=(resamples, len(cluster_ids))
    )
    weights = np.zeros((resamples, len(cluster_ids)))
    for i in range(len(cluster_ids)):
        weights[:, i] = (draws == i).sum(axis=1)
    low, high = np.percentile(macro_of(weights), [2.5, 97.5])
    return {
        "n_clusters": len(cluster_ids),
        "estimate": estimate,
        "low": float(low),
        "high": float(high),
    }
