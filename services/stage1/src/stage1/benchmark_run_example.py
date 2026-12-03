"""006: one saved walkthrough of the locked run, for a reader who wants to see what it did.

It follows one evaluation pair from the frozen cohort to the gate: why the pair was in the test,
where each method ranked its drug in the one shared pool, what credit that earned, how the pair's
group enters Recall@50, and how the cohort's numbers become the outcome.

The pair is chosen by a rule fixed here, not by taste: in the primary cohort, the first pair (in
first-posting order) that the primary method finds in its top 50 and the comparator does not; if
there is none, the first that the comparator finds and the primary does not; if none again, the
first pair. It reads the stored result and its pair table, and MATRIX's scores for that one disease
(the locked pass has been made, so the untouched evaluation is open). It runs no evaluation.
"""

import argparse
import json
from pathlib import Path

import pandas as pd

from stage1.benchmark_lock import MANIFEST, OUT_DIR, read_matrix_spans
from stage1.benchmark_run import PAIRS_CSV, PRIMARY_COHORT, RESULT, pair_key
from stage1.candidates import LocalSources
from stage1.paths import DATA

EXAMPLE = DATA / "examples" / "gate-a.example.json"
K = 50


def choose_pair(rows: pd.DataFrame, primary: str, comparator: str) -> tuple[pd.Series, str]:
    """The walkthrough pair and the rule clause that picked it."""
    a, b = rows[f"{primary}_credit_at_{K}"] > 0, rows[f"{comparator}_credit_at_{K}"] > 0
    for mask, clause in (
        (a & ~b, "first pair the primary method finds and the comparator does not"),
        (b & ~a, "first pair the comparator finds and the primary method does not"),
    ):
        if mask.any():
            return rows[mask].iloc[0], clause
    return rows.iloc[0], "first pair (the methods agree on every pair)"


def build_example(
    result: dict, manifest: dict, rows: pd.DataFrame, tables: pd.DataFrame, sources: LocalSources
) -> dict:
    locked = result["locked"]
    primary, comparator = locked["primary_method"], locked["comparator"]
    cohort = result["cohorts"][PRIMARY_COHORT]
    frozen = manifest["cohorts"][PRIMARY_COHORT]
    mine = rows[rows["cohort"] == PRIMARY_COHORT]
    pair, clause = choose_pair(mine, primary, comparator)
    mondo, group = pair["mondo_id"], pair["group_id"]

    pool_rows = tables[(tables["disease_mondo"] == mondo) & (tables["model"] == "random")]
    names = dict(zip(pool_rows["drug_ec_id"], pool_rows["drug_name"], strict=True))
    n_pool = int(pool_rows["n_pool"].iloc[0])

    methods = {}
    for method in cohort["metrics"]:
        lo, hi = int(pair[f"{method}_lo"]), int(pair[f"{method}_hi"])
        methods[method] = {
            "rank_span": [lo, hi],
            "tied": lo != hi,
            f"credit_at_{K}": float(pair[f"{method}_credit_at_{K}"]),
            "group_recall_at_50": float(
                mine[mine["group_id"] == group][f"{method}_credit_at_{K}"].mean()
            ),
        }
        if method == "random":
            methods[method]["note"] = "the exact expectation, K / pool size, not one draw"
    for method in (comparator, "popularity"):
        top = tables[(tables["disease_mondo"] == mondo) & (tables["model"] == method)]
        methods[method]["top_5"] = [
            {"rank": int(r["rank"]), "drug": r["drug_name"]}
            for _, r in top.sort_values("rank").head(5).iterrows()
        ]
    raw = read_matrix_spans(sources, mondo, set(names), "raw")
    methods["matrix_raw"]["top_5"] = [
        {"rank": span[0], "drug": names[drug]}
        for drug, span in sorted(raw.items(), key=lambda kv: kv[1])[:5]
    ]

    key = pair_key(primary, comparator)
    return {
        "run_id": result["run_id"],
        "result_hash": result["result_hash"],
        "manifest_hash": manifest["manifest_hash"],
        "pair_choice_rule": clause,
        "pair": {
            "drug": pair["drug_name"],
            "disease": pair["disease_name"],
            "group_id": group,
            "first_public": pair["first_public"],
            "first_trial": pair["first_trial"],
            "strata": {k: pair[k] for k in ("density", "rarity", "popularity")}
            | {"related_disease": bool(pair["related_disease"])},
        },
        "how_it_got_into_the_test": {
            "cutoff": frozen["cutoff"],
            "cohort_eligible_pairs": frozen["n_cohort_eligible"],
            "left_out_before_scoring": frozen["excluded_from_evaluation"]["primary"],
            "evaluation_pairs": frozen["evaluation"]["n_pairs"],
            "evaluation_groups": frozen["evaluation"]["n_groups"],
        },
        "ranking_pool": {
            "size": n_pool,
            "rule": "eligible drugs MATRIX scores for the disease and does not flag as known",
        },
        "methods": methods,
        "from_this_group_to_the_gate": {
            "metric": f"Recall@{K}, averaged over groups",
            "cohort_recall_at_50": {
                m: cohort["metrics"][m][f"recall_at_{K}"] for m in cohort["metrics"]
            },
            "primary_minus_comparator": cohort["paired_recall_at_50"][key],
            "resampled_by_first_trial": cohort["primary_minus_comparator_by_trial"],
            "decision": {
                k: result["decision"][k]
                for k in ("outcome", "n_groups", "minimum_groups", "superiority_claimed")
            },
        },
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Save the Gate A walkthrough (006).")
    parser.add_argument("--out", type=Path, default=EXAMPLE)
    args = parser.parse_args(argv)
    example = build_example(
        json.loads(RESULT.read_text()),
        json.loads(MANIFEST.read_text()),
        pd.read_csv(PAIRS_CSV, keep_default_na=False),
        pd.read_parquet(OUT_DIR / "baseline_tables.parquet"),
        LocalSources.open_local(),
    )
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(example, indent=2) + "\n")
    print(f"saved {args.out}: {example['pair']['drug']} for {example['pair']['disease']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
