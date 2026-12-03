"""005b: one saved walkthrough of the lock, for a reader who wants to see what each rule did.

It shows a development pair in full (the baselines' ranks for it and the credit each method
earns), because development data is open to inspection. For the untouched evaluation it shows only
why a pair was included or left out, never a rank: reading an untouched pair's rank before the
frozen run would be the peek the lock exists to prevent.

Reads the frozen manifest and the tables written beside it. It runs no freeze.
"""

import argparse
import json
from pathlib import Path

import pandas as pd

from stage1.baselines import MODELS
from stage1.benchmark_lock import MANIFEST, OUT_DIR, matrix_spans
from stage1.benchmark_metrics import hit_credit
from stage1.candidates import LocalSources
from stage1.cohort import COHORT_DIR, load_dev_diseases
from stage1.paths import DATA

EXAMPLE = DATA / "examples" / "benchmark-lock.example.json"
PRIMARY = "w2_matrix_revision"
SPEC_CUTOFF = "w2_spec_cutoff"


def _record(row: pd.Series, keep: list[str]) -> dict:
    return {k: (v.item() if hasattr(v, "item") else v) for k, v in row[keep].items()}


def build_example(drug: str, disease: str, *, out_dir: Path = OUT_DIR, k: int = 50) -> dict:
    manifest = json.loads(MANIFEST.read_text())
    dev = pd.read_csv(out_dir / "development_pairs.csv", keep_default_na=False)
    pick = dev[(dev["drug_name"] == drug) & (dev["disease_name"] == disease)]
    if len(pick) != 1:
        raise SystemExit(f"{drug!r} for {disease!r} is not in the development set")
    pair = pick.iloc[0]
    mondo, ec_id = pair["mondo_id"], pair["ec_id"]

    cohort = pd.read_csv(COHORT_DIR / "cohort_pairs.csv", keep_default_na=False, low_memory=False)
    cohort_row = cohort[(cohort["ec_id"] == ec_id) & (cohort["mondo_id"] == mondo)].iloc[0]

    tables = pd.read_parquet(out_dir / "baseline_tables.parquet")
    disease_rows = tables[tables["disease_mondo"] == mondo]
    n_pool = int(disease_rows["n_pool"].iloc[0])
    methods: dict[str, dict] = {}
    for model in MODELS:
        rows = disease_rows[disease_rows["model"] == model].sort_values("rank")
        mine = rows[rows["drug_ec_id"] == ec_id].iloc[0]
        lo, hi = int(mine["rank_lo"]), int(mine["rank_hi"])
        methods[model] = {
            "table_status": rows["status"].iloc[0],
            "score": float(mine["score"]),
            "rank_span": [lo, hi],
            "tied": lo != hi,
            "percentile": float(mine["percentile"]),
            f"credit_at_{k}": 1.0 if model != "random" else k / n_pool,
            "credit_note": "the exact expectation k / pool size, not one draw"
            if model == "random"
            else None,
            "top_5": [
                {"rank": int(r["rank"]), "drug": r["drug_name"], "score": float(r["score"])}
                for _, r in rows.head(5).iterrows()
            ],
        }
        if model != "random":
            methods[model][f"credit_at_{k}"] = hit_credit(lo, hi, k)
    sources = LocalSources.open_local()
    pool_ids = set(disease_rows[disease_rows["model"] == "random"]["drug_ec_id"])
    for method, variant in (("matrix_transformed", "transformed"), ("matrix_raw", "raw")):
        span = matrix_spans(sources, mondo, pool_ids, variant, load_dev_diseases())[ec_id]
        methods[method] = {
            "rank_span": list(span),
            f"credit_at_{k}": hit_credit(*span, k),
            "note": "MATRIX scores are read for development diseases only",
        }

    result = manifest["development_results"]
    included = pd.read_csv(out_dir / f"evaluation_pairs.{PRIMARY}.csv", keep_default_na=False)
    untouched = included[included["excluded"] == ""].iloc[0]
    left_out = {}
    for name in (SPEC_CUTOFF, PRIMARY):
        pairs = pd.read_csv(out_dir / f"evaluation_pairs.{name}.csv", keep_default_na=False)
        for reason in ("development_group", "retrospective", "not_matrix_scored"):
            hit = pairs[pairs["excluded"].str.startswith(reason)]
            if len(hit) and reason not in left_out:
                left_out[reason] = {
                    "cohort": name,
                    **_record(
                        hit.iloc[0], ["drug_name", "disease_name", "first_public", "excluded"]
                    ),
                }
    cohorts = manifest["cohorts"]
    return {
        "benchmark_id": manifest["benchmark_id"],
        "manifest_hash": manifest["manifest_hash"],
        "development_pair": {
            **_record(pair, ["drug_name", "disease_name", "mondo_id", "group_id", "first_public"]),
            "first_trial": cohort_row["first_trial"],
            "cohort_status_at_2026_03_01": cohort_row["status"],
            "why_not_in_the_primary_cohort": "first posted "
            f"{pair['first_public']}, before the 2026-07-01 cutoff",
            "why_not_in_the_spec_cutoff_evaluation": "rheumatoid arthritis is a development disease",
            "ranking_pool": {
                "size": n_pool,
                "rule": "eligible drugs MATRIX scores for the disease and does not flag known",
            },
            "methods": methods,
        },
        "development_choice": {
            "n_pairs": result["n_pairs"],
            "n_groups": result["n_groups"],
            "recall_at_50_by_method": {m: v["recall_at_50"] for m, v in result["metrics"].items()},
            "comparator": result["comparator"]["chosen"],
            "primary_method": result["primary_method"]["chosen"],
            "caveat": result["caveat"],
        },
        "untouched_pair_shown_without_any_rank": _record(
            untouched,
            ["drug_name", "disease_name", "first_public", "density", "rarity", "popularity"],
        ),
        "pairs_left_out_and_why": left_out,
        "cohort_funnel": {
            name: {
                "cutoff": c["cutoff"],
                "cohort_eligible": c["n_cohort_eligible"],
                "left_out": c["excluded_from_evaluation"]["primary"],
                "evaluation_pairs": c["evaluation"]["n_pairs"],
                "evaluation_groups": c["evaluation"]["n_groups"],
            }
            for name, c in cohorts.items()
        },
        "scorers_at_the_primary_cutoff": {
            name: {"eligible": s["eligible"], "reasons": s["reasons"]}
            for name, s in cohorts[PRIMARY]["scorers"].items()
        },
    }


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Save a walkthrough example of the lock (005b).")
    parser.add_argument("--drug", default="Roflumilast")
    parser.add_argument("--disease", default="Rheumatoid arthritis")
    parser.add_argument("--out", type=Path, default=EXAMPLE)
    args = parser.parse_args(argv)
    example = build_example(args.drug, args.disease)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(example, indent=2))
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
