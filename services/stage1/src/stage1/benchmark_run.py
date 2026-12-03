"""006: the locked run and Gate A.

005b froze the test. This module runs it once, in the order the rules fix:

  1. rebuild the frozen manifest from the pinned inputs and stop on any difference;
  2. read MATRIX's scores for the diseases of the frozen evaluation pairs, and no others;
  3. score random, popularity, similar-disease borrowing, the hierarchy variant, MATRIX raw and
     MATRIX transformed on the primary cohort and on the three secondary W2 variants;
  4. take the outcome from `decide`, a pure function of the frozen threshold.

The result is written once to `config/gate_a_result.json`. A stored result is never rewritten, and
`check` recomputes it and says what differs. Nothing here changes a rule, a cohort or a baseline:
the numbers 005b froze are the numbers this reads.

What is deliberately not run, and why, is in the result: TxGNN (excluded by the scorer rule and
scored for development diseases only), rank fusion (needs TxGNN on the same diseases) and W1 (the
frozen benchmark declares no W1 cohort).
"""

import argparse
import hashlib
import json
from collections import defaultdict
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

from stage1.baselines import MODELS, BaselineTable
from stage1.benchmark_lock import (
    MANIFEST,
    MATRIX_METHODS,
    OUT_DIR,
    STRATA_DIMS,
    BenchmarkError,
    EvalPair,
    Inputs,
    clean,
    differences,
    is_eligible,
    load_benchmark_spec,
    load_inputs,
    method_positives,
    read_matrix_spans,
    verify_with_artefacts,
)
from stage1.benchmark_metrics import (
    Positive,
    cluster_bootstrap,
    group_recall,
    hit_credit,
    paired_bootstrap,
    summarise,
)
from stage1.paths import ROOT
from stage1.txgnn_scores import RECORD as TXGNN_SCORES_RECORD

RESULT = ROOT / "config" / "gate_a_result.json"
PAIRS_CSV = OUT_DIR / "gate_a_pairs.csv"

BASELINES = tuple(MODELS)
ALL_METHODS = (*BASELINES, *MATRIX_METHODS)
PRIMARY_COHORT = "w2_matrix_revision"
FOUND_CREDIT = 0.5  # error analysis: a pair is found when it earns at least this Recall@k credit
MIN_STRATUM_GROUPS = 5  # the spec: a smaller stratum is a count, with no interval
CODE_FILES = ("benchmark_run.py", "benchmark_metrics.py", "benchmark_lock.py", "baselines.py")

# What each outcome means for the default model. Written before the real run, so the result cannot
# bend the consequence. `{primary}` and `{comparator}` are the frozen names.
OUTCOMES = {
    "not_a_clean_comparison": {
        "claim": False,
        "consequence": (
            "No claim. A scorer or baseline in the comparison cannot be shown to predate the "
            "evaluation, so the frozen rule refuses to call this a clean test."
        ),
    },
    "too_few_groups": {
        "claim": False,
        "consequence": (
            "No claim of superiority, whatever the interval. {primary} is carried into milestone B "
            "only as a working candidate source, labelled not shown to beat {comparator}; the "
            "estimate and the interval are the finding."
        ),
    },
    "primary_beats_comparator": {
        "claim": True,
        "consequence": (
            "{primary} beats {comparator} on Recall@50: it is the default candidate source for "
            "milestone B. TxGNN and rank fusion stay exploratory (excluded by the scorer rule), "
            "and the disclosed regressions travel with the decision."
        ),
    },
    "comparator_better": {
        "claim": False,
        "consequence": (
            "{comparator} beats {primary}: retain the baseline as the default and as the "
            "reference every later comparison must beat. {primary} may supply candidates only "
            "where a dossier labels them as not better than {comparator}."
        ),
    },
    "insufficient_evidence": {
        "claim": False,
        "consequence": (
            "The interval includes zero: the data cannot separate {primary} from {comparator}. "
            "No claim of superiority. {primary} is carried into milestone B as a working candidate "
            "source, labelled not shown to beat {comparator}, and {comparator} stays the "
            "reference the dossier is judged against at gate B."
        ),
    },
}

NOT_RUN = {
    "rank_fusion": (
        "Reciprocal rank fusion over MATRIX and TxGNN runs only on diseases both score (the "
        "frozen rule). TxGNN has scores for the development diseases only, and development "
        "diseases are out of every evaluation, so no evaluation disease has both."
    ),
    "w1": (
        "W1 (mid-2022 to 2026-02) was planned for TxGNN and the baselines, with MATRIX excluded "
        "because it trained later. The frozen benchmark declares no W1 cohort, and TxGNN, the scorer "
        "it was for, is excluded by the scorer rule and has no scores for an untouched disease. "
        "A W1 cohort would be a new benchmark, not part of this locked pass."
    ),
}


# --- the outcome -----------------------------------------------------------------------------


def decide(
    bspec: dict, *, primary: str, comparator: str, n_groups: int, paired: dict, scorers: dict
) -> dict:
    """Gate A's outcome from the frozen threshold. Pure: the same numbers always give the same one.

    Order matters: a comparison that is not clean is never a claim, too few groups is never a
    claim, and only then is the interval read. Superiority needs a lower bound strictly above zero.

    The run passes the paired numbers rounded to the six places the result stores, so the stored
    decision never contradicts the stored interval (a lower bound of 4e-7 is stored, and read, as 0).
    """
    scorer = "matrix" if primary in MATRIX_METHODS else primary
    unclean = [name for name in (scorer, "baselines") if not is_eligible(scorers, name)]
    minimum = bspec["threshold"]["minimum_groups"]
    estimate, low, high = paired.get("estimate"), paired.get("low"), paired.get("high")
    if unclean:
        outcome = "not_a_clean_comparison"
    elif n_groups < minimum or estimate is None or low is None or high is None:
        outcome = "too_few_groups"
    elif low > 0:
        outcome = "primary_beats_comparator"
    elif high < 0:
        outcome = "comparator_better"
    else:
        outcome = "insufficient_evidence"
    spec = OUTCOMES[outcome]
    return {
        "outcome": outcome,
        "superiority_claimed": spec["claim"],
        "primary_method": primary,
        "comparator": comparator,
        "metric": f"Recall@{bspec['metrics']['primary_k']}",
        "n_groups": n_groups,
        "minimum_groups": minimum,
        "estimate": estimate,
        "low": low,
        "high": high,
        "not_clean": unclean,
        "consequence": spec["consequence"].format(primary=primary, comparator=comparator),
    }


# --- one cohort ------------------------------------------------------------------------------


def pair_credit(p: Positive, k: int) -> float:
    return 0.0 if p.lo is None else hit_credit(p.lo, p.hi, k)


def comparisons(primary: str, comparator: str) -> list[tuple[str, str]]:
    """Every paired comparison reported: each method against the comparator, the primary method
    against every other baseline and against the MATRIX variant it was chosen over."""
    other_matrix = [m for m in MATRIX_METHODS if m != primary]
    out = [(m, comparator) for m in ALL_METHODS if m != comparator]
    out += [(primary, b) for b in BASELINES if b != comparator]
    out += [(primary, m) for m in other_matrix]
    seen: list[tuple[str, str]] = []
    for pair in out:
        if pair not in seen:
            seen.append(pair)
    return seen


def pair_key(a: str, b: str) -> str:
    return f"{a}__minus__{b}"


def stratified(
    pairs: list[EvalPair],
    by_method: dict[str, list[Positive]],
    locked: dict,
    boot: dict,
) -> dict:
    """Recall@50 by stratum. A stratum under 5 groups is a count, with no number and no interval."""
    k, primary, comparator = locked["primary_k"], locked["primary_method"], locked["comparator"]
    out: dict = {}
    for dim, label in STRATA_DIMS.items():
        bins: dict[str, list[int]] = defaultdict(list)
        for i, p in enumerate(pairs):
            bins[label(p)].append(i)
        out[dim] = {}
        for name, idx in sorted(bins.items()):
            groups = {pairs[i].group_id for i in idx}
            entry: dict = {"pairs": len(idx), "groups": len(groups)}
            if len(groups) >= MIN_STRATUM_GROUPS:
                subset = {m: [by_method[m][i] for i in idx] for m in ALL_METHODS}
                recall = {m: group_recall(subset[m], k) for m in ALL_METHODS}
                entry["recall_at_50"] = {m: sum(v.values()) / len(v) for m, v in recall.items()}
                entry["primary_minus_comparator"] = paired_bootstrap(
                    recall[primary],
                    recall[comparator],
                    resamples=boot["resamples"],
                    seed=boot["seed"],
                )
            out[dim][name] = entry
    return out


def worse_strata(strata: dict) -> list[dict]:
    """Every assessable stratum where the primary method's estimate is below the comparator's."""
    out = []
    for dim, bins in strata.items():
        for name, entry in bins.items():
            diff = entry.get("primary_minus_comparator")
            if diff and diff["estimate"] is not None and diff["estimate"] < 0:
                out.append(
                    clean({"dimension": dim, "stratum": name, "groups": entry["groups"], **diff})
                )
    return out


def cold_start(
    pairs: list[EvalPair],
    by_method: dict[str, list[Positive]],
    tables: list[BaselineTable],
    locked: dict,
) -> dict:
    """How the similar-disease baselines do where they have nothing to borrow."""
    k = locked["primary_k"]
    diseases = {p.mondo_id for p in pairs}
    no_evidence = {
        model: sum(
            t.model == model and t.disease_mondo in diseases and t.status != "ok" for t in tables
        )
        for model in ("similar_disease", "similar_disease_ontology")
    }
    idx = [i for i, p in enumerate(pairs) if p.density == "none"]
    groups = {pairs[i].group_id for i in idx}
    out: dict = {
        "evaluation_diseases": len(diseases),
        "tables_with_no_evidence": no_evidence,
        "pairs_with_no_known_drug_for_the_disease": len(idx),
        "groups_with_no_known_drug": len(groups),
    }
    if len(groups) >= MIN_STRATUM_GROUPS:
        out["recall_at_50"] = {
            m: sum((r := group_recall([by_method[m][i] for i in idx], k)).values()) / len(r)
            for m in dict.fromkeys(("random", *BASELINES[1:], locked["primary_method"]))
        }
    else:
        out["note"] = "fewer than 5 groups: a count only"
    return out


def error_analysis(
    pairs: list[EvalPair], by_method: dict[str, list[Positive]], locked: dict
) -> dict:
    """Pair by pair: who finds what. A pair is found if at least half its rank span is in the top k.

    "Any part of the span" would let a method that ties the whole pool (no evidence) find every pair
    while its Recall@k credit is k / pool, so the cut follows the credit instead.
    """
    k, primary, comparator = locked["primary_k"], locked["primary_method"], locked["comparator"]
    quadrants: dict[str, list[str]] = {
        "both": [],
        "only_primary": [],
        "only_comparator": [],
        "neither": [],
    }
    for i, p in enumerate(pairs):
        a, b = (
            pair_credit(by_method[primary][i], k) >= FOUND_CREDIT,
            pair_credit(by_method[comparator][i], k) >= FOUND_CREDIT,
        )
        key = ("both" if b else "only_primary") if a else ("only_comparator" if b else "neither")
        quadrants[key].append(f"{p.drug_name} for {p.disease_name}")
    return {
        "found_in_top_50": {name: len(items) for name, items in quadrants.items()},
        "only_primary": quadrants["only_primary"],
        "only_comparator": quadrants["only_comparator"],
        "neither": quadrants["neither"],
        "note": "found means at least half of the pair's rank span is inside the top 50",
    }


def pair_rows(
    cohort: str, pairs: list[EvalPair], by_method: dict[str, list[Positive]], k: int
) -> list[dict]:
    rows = []
    for i, p in enumerate(pairs):
        row = {
            "cohort": cohort,
            "group_id": p.group_id,
            "mondo_id": p.mondo_id,
            "disease_name": p.disease_name,
            "ec_id": p.ec_id,
            "drug_name": p.drug_name,
            "first_public": p.first_public,
            "first_trial": p.first_trial,
            "density": p.density,
            "rarity": p.rarity,
            "popularity": p.popularity,
            "related_disease": p.related_disease,
            "merged_node": p.merged_node,
            "n_pool": by_method[ALL_METHODS[0]][i].n_pool,
        }
        for m in ALL_METHODS:
            pos = by_method[m][i]
            row[f"{m}_lo"], row[f"{m}_hi"] = pos.lo, pos.hi
            row[f"{m}_credit_at_{k}"] = round(pair_credit(pos, k), 6)
        rows.append(row)
    return rows


def evaluate_cohort(
    bspec: dict,
    locked: dict,
    cohort: dict,
    pairs: list[EvalPair],
    tables: list[BaselineTable],
    read_matrix,
) -> tuple[dict, list[dict]]:
    """Everything reported for one cohort. `cohort` is its frozen manifest block."""
    k, ks = locked["primary_k"], locked["ks"]
    primary, comparator = locked["primary_method"], locked["comparator"]
    boot = bspec["bootstrap"]
    by_method = method_positives(pairs, tables, read_matrix, "evaluation")

    per_group = {m: group_recall(by_method[m], k) for m in ALL_METHODS}
    paired = {
        pair_key(a, b): paired_bootstrap(
            per_group[a], per_group[b], resamples=boot["resamples"], seed=boot["seed"]
        )
        for a, b in comparisons(primary, comparator)
    }
    credits = {m: [pair_credit(p, k) for p in by_method[m]] for m in (primary, comparator)}
    by_trial = cluster_bootstrap(
        [a - b for a, b in zip(credits[primary], credits[comparator], strict=True)],
        [p.group_id for p in pairs],
        [p.first_trial for p in pairs],
        resamples=boot["resamples"],
        seed=boot["seed"],
    )
    scorers = cohort["scorers"]
    metrics = {m: summarise(by_method[m], ks) for m in ALL_METHODS}
    n_eligible, not_scored = cohort["n_cohort_eligible"], cohort["excluded_from_evaluation"]["any"]
    block = {
        "cutoff": cohort["cutoff"],
        "clean_comparison": is_eligible(scorers, "matrix") and is_eligible(scorers, "baselines"),
        "n_pairs": len(pairs),
        "n_groups": len({p.group_id for p in pairs}),
        "n_distinct_trials": len({p.first_trial for p in pairs}),
        "n_distinct_drugs": len({p.ec_id for p in pairs}),
        "metrics": metrics,
        "coverage_note": (
            (
                "Every method ranks the one shared pool, so each covers every evaluation positive. "
                if all(m["coverage"] == 1.0 for m in metrics.values())
                else "Some method does not cover every evaluation positive: see each method's coverage. "
            )
            + f"MATRIX could not score {not_scored.get('not_matrix_scored', 0)} of {n_eligible} "
            "cohort-eligible pairs; they are out of the evaluation and out of every method."
        ),
        "txgnn": {"eligible": is_eligible(scorers, "txgnn"), "coverage": 0.0, "scored": False},
        "paired_recall_at_50": paired,
        "primary_minus_comparator_by_trial": by_trial,
    }
    rows = pair_rows(cohort["name"], pairs, by_method, k)
    if cohort["primary"]:
        strata = stratified(pairs, by_method, locked, boot)
        block["strata"] = strata
        block["strata_note"] = (
            "Strata count pairs. A group with pairs in two bins of one dimension is in both, so a "
            "dimension's group counts can add up to more than the cohort's groups."
        )
        block["strata_worse_than_comparator"] = worse_strata(strata)
        block["cold_start"] = cold_start(pairs, by_method, tables, locked)
        block["error_analysis"] = error_analysis(pairs, by_method, locked)
    return block, rows


# --- the run ---------------------------------------------------------------------------------


def evaluation_reader(sources, allowed: set[str]):
    """The one way 006 reads MATRIX scores: the frozen evaluation diseases only, each read once."""
    cache: dict[tuple[str, str], dict] = {}

    def read(mondo_id: str, pool_ids: set[str], variant: str):
        if mondo_id not in allowed:
            raise PermissionError(f"{mondo_id} is not a disease of the frozen evaluation")
        if (mondo_id, variant) not in cache:
            cache[(mondo_id, variant)] = read_matrix_spans(sources, mondo_id, pool_ids, variant)
        return cache[(mondo_id, variant)]

    return read


def txgnn_scored_diseases(path: Path = TXGNN_SCORES_RECORD) -> set[str]:
    return set(json.loads(path.read_text())["diseases"])


def not_run_block(manifest: dict, evaluation_diseases: set[str], txgnn_scored: set[str]) -> dict:
    both = sorted(txgnn_scored & evaluation_diseases)
    if both:
        raise BenchmarkError(
            f"{len(both)} evaluation diseases have TxGNN scores, so fusion could run; this "
            "module reports it as not run. Declare and implement it as a new step."
        )
    scorers = manifest["cohorts"][PRIMARY_COHORT]["scorers"]["txgnn"]
    return {
        "txgnn": {
            "scored": False,
            "eligible": scorers["eligible"],
            "status": scorers["status"],
            "reasons": scorers["reasons"],
            "scores_exist_for": f"{len(txgnn_scored)} development diseases, none in the evaluation",
        },
        "rank_fusion": {
            "run": False,
            "diseases_scored_by_both": 0,
            "reason": NOT_RUN["rank_fusion"],
        },
        "w1": {"run": False, "reason": NOT_RUN["w1"]},
    }


def body_hash(result: dict) -> str:
    body = {k: v for k, v in result.items() if k not in ("result_hash", "recorded")}
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def code_hashes() -> dict[str, str]:
    here = Path(__file__).parent
    return {name: hashlib.sha256((here / name).read_bytes()).hexdigest() for name in CODE_FILES}


def run_locked(
    inputs: Inputs, bspec: dict, manifest: dict, txgnn_scored: set[str] | None = None
) -> tuple[dict, pd.DataFrame]:
    """Verify the frozen manifest by a full rebuild, then run Gate A. Returns (result, pair rows)."""
    problems, artefacts = verify_with_artefacts(manifest, inputs, bspec)
    if problems:
        raise BenchmarkError(
            "the manifest does not match a rebuild, so the locked run does not start: "
            + "; ".join(problems[:5])
        )
    locked = manifest["locked"]
    splits, tables = artefacts["splits"], artefacts["tables"]
    evaluation_diseases = {p.mondo_id for s in splits.values() for p in s.included}
    read = evaluation_reader(inputs.sources, evaluation_diseases)

    cohorts, rows = {}, []
    for name, frozen in manifest["cohorts"].items():
        block, cohort_rows = evaluate_cohort(
            bspec,
            locked,
            {**frozen, "name": name},
            splits[name].included,
            tables,
            read,
        )
        cohorts[name] = block
        rows += cohort_rows

    primary = cohorts[PRIMARY_COHORT]
    key = pair_key(locked["primary_method"], locked["comparator"])
    decision = decide(
        bspec,
        primary=locked["primary_method"],
        comparator=locked["comparator"],
        n_groups=primary["n_groups"],
        paired=clean(primary["paired_recall_at_50"][key]),  # the numbers that are stored
        scorers=manifest["cohorts"][PRIMARY_COHORT]["scorers"],
    )
    decision["interval_by_first_trial"] = primary["primary_minus_comparator_by_trial"]
    decision["disclosures"] = {
        "coverage": primary["coverage_note"],
        "strata_worse_than_comparator": primary["strata_worse_than_comparator"],
        "cold_start": primary["cold_start"],
        "scorers_excluded": manifest["locked"]["scorers_out_of_a_clean_comparison"][PRIMARY_COHORT],
        "n_distinct_trials": primary["n_distinct_trials"],
        "n_distinct_drugs": primary["n_distinct_drugs"],
    }
    scored = txgnn_scored_diseases() if txgnn_scored is None else txgnn_scored
    result = clean(
        {
            "run_id": f"{bspec['benchmark_id']}/gate-a",
            "benchmark_id": manifest["benchmark_id"],
            "manifest_hash": manifest["manifest_hash"],
            "spec_hash": manifest["spec_hash"],
            "locked": {
                "comparator": locked["comparator"],
                "primary_method": locked["primary_method"],
                "primary_k": locked["primary_k"],
                "ks": locked["ks"],
            },
            "primary_cohort": PRIMARY_COHORT,
            "decision": decision,
            "cohorts": cohorts,
            "not_run": not_run_block(manifest, evaluation_diseases, scored),
        }
    )
    result["result_hash"] = body_hash(result)
    result["recorded"] = {
        "date": datetime.now(UTC).date().isoformat(),
        "code_sha256": code_hashes(),
    }
    return result, pd.DataFrame(rows)


def write_result(result: dict, rows: pd.DataFrame, path: Path = RESULT, csv: Path = PAIRS_CSV):
    if path.exists() or csv.exists():
        raise SystemExit(
            f"{path} or {csv} already exists. The locked pass is run once: delete the file on purpose "
            "only if the run is to be declared void, and say why in the slice."
        )
    csv.parent.mkdir(parents=True, exist_ok=True)
    rows.to_csv(csv, index=False)
    path.write_text(json.dumps(result, indent=2) + "\n")


def check_result(stored: dict, rebuilt: dict) -> list[str]:
    """Where a rerun differs from the stored result, ignoring who recorded it and when."""
    problems = []
    if stored.get("result_hash") != body_hash(stored):
        problems.append("result_hash: the stored result was edited after it was recorded")

    def keep(r: dict) -> dict:
        return {k: v for k, v in r.items() if k != "recorded"}

    return problems + differences(keep(stored), keep(rebuilt))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Run Gate A on the frozen benchmark (006).")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("run", help="run the locked pass once, on the frozen files and nothing else")
    check = sub.add_parser("check", help="rerun and compare with the stored result")
    check.add_argument("--result", type=Path, default=RESULT)
    args = parser.parse_args(argv)

    # `run` takes no paths: the locked pass is the one on the frozen files, written to RESULT.
    if args.command == "run" and (RESULT.exists() or PAIRS_CSV.exists()):
        raise SystemExit(f"{RESULT} already exists; the locked pass is run once.")
    stored = None
    if args.command == "check":
        if not args.result.exists():
            raise SystemExit(f"{args.result} does not exist: there is nothing to check")
        stored = json.loads(args.result.read_text())
        if stored.get("result_hash") != body_hash(stored):
            print(f"{args.result.name}: the stored result was edited after it was recorded")
            return 1
    bspec = load_benchmark_spec()
    manifest = json.loads(MANIFEST.read_text())
    result, rows = run_locked(load_inputs(bspec), bspec, manifest)
    if args.command == "run":
        write_result(result, rows)
        d = result["decision"]
        print(f"recorded {RESULT.name}  hash {result['result_hash'][:16]}")
        print(f"  outcome: {d['outcome']}  ({d['n_groups']} groups)")
        return 0

    problems = check_result(stored, result)
    if problems:
        print(f"{args.result.name} does NOT match a rerun:")
        for line in problems:
            print(f"  {line}")
        return 1
    print(f"{args.result.name} matches a rerun ({result['result_hash'][:16]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
