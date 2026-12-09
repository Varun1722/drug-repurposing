"""005a: audit a random sample of the cohort's mappings and publish the precision.

`sample` draws pairs from the eligible cohort with a fixed seed and writes a sheet: for each pair
the registry's own words (title, conditions, interventions, arms) next to what the mapper chose.
A judge fills three columns from the registry's words alone:

  drug_ok       the mapped drug is the intervention's active ingredient (salt, formulation or
                brand differences are fine; a different drug or a class is not)
  disease_ok    the mapped disease is the condition itself (a broader or narrower disease is no)
  tested_ok     in this trial the drug is an evaluated treatment for that condition, not
                background therapy, a comparator, or a drug that belongs to another listed condition

Each is `y`, `n` or `unsure`. A pair is correct only if all three are `y`. `score` turns the filled
sheet into precision with a Wilson 95% interval. The sheet names the cohort it was drawn from and says who judged it; the judge never sees
a model ranking.
"""

import argparse
import csv
import json
import math
import random
from collections import Counter
from pathlib import Path

from stage1.cohort import COHORT_DIR, CohortResult, Pair, csv_safe
from stage1.trials_fetch import Trial, read_trials

SHEET_COLUMNS = [
    "audit_id",
    "cohort_hash",
    "nct_id",
    "title",
    "conditions",
    "condition_mapped",
    "mapped_disease",
    "interventions",
    "intervention_mapped",
    "mapped_drug",
    "arms",
    "drug_ok",
    "disease_ok",
    "tested_ok",
    "note",
]
VERDICTS = ("y", "n", "unsure")
JUDGED = ("drug_ok", "disease_ok", "tested_ok")


def draw_sample(pairs: list[Pair], size: int, seed: int) -> list[Pair]:
    """Pairs in a fixed order, so the same cohort and seed always give the same sample."""
    ordered = sorted(pairs, key=lambda p: (p.ec_id, p.mondo_id))
    return random.Random(seed).sample(ordered, min(size, len(ordered)))


def _arm_text(trial: Trial) -> str:
    return " | ".join(
        f"{a.type or 'no type'}: {a.label} [{'; '.join(a.intervention_names)}]" for a in trial.arms
    )


def sheet_rows(sample: list[Pair], trials_by_nct: dict[str, Trial], cohort_hash: str) -> list[dict]:
    rows = []
    for number, pair in enumerate(sample, start=1):
        ref = pair.trials[0]  # the earliest trial: the one that makes the pair new
        trial = trials_by_nct[ref.nct_id]
        rows.append(
            {
                "audit_id": number,
                "cohort_hash": cohort_hash,
                "nct_id": ref.nct_id,
                "title": trial.title,
                "conditions": " ; ".join(trial.conditions),
                "condition_mapped": ref.condition_text,
                "mapped_disease": f"{pair.mondo_id} {pair.disease_name}",
                "interventions": " ; ".join(f"{i.type}: {i.name}" for i in trial.interventions),
                "intervention_mapped": ref.intervention_name,
                "mapped_drug": f"{pair.ec_id} {pair.drug_name}",
                "arms": _arm_text(trial),
                "drug_ok": "",
                "disease_ok": "",
                "tested_ok": "",
                "note": "",
            }
        )
    return rows


def write_sheet(rows: list[dict], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=SHEET_COLUMNS)
        writer.writeheader()
        writer.writerows({k: csv_safe(v) for k, v in row.items()} for row in rows)


def wilson(successes: int, n: int, z: float = 1.96) -> tuple[float, float]:
    if n == 0:
        return 0.0, 0.0
    p = successes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return max(0.0, centre - half), min(1.0, centre + half)


def score_sheet(path: Path, *, judge: str) -> dict:
    """Precision from a filled sheet. A blank or unrecognised verdict is an error, not a pass."""
    with open(path, encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for row in rows:
        for column in JUDGED:
            if row[column] not in VERDICTS:
                raise ValueError(f"audit row {row['audit_id']}: {column} is {row[column]!r}")
    hashes = {row["cohort_hash"] for row in rows}
    if len(hashes) != 1 or "" in hashes:
        raise ValueError(f"the sheet must name exactly one cohort hash, it has {sorted(hashes)}")
    n = len(rows)
    out: dict = {"judge": judge, "n_audited": n, "cohort_hash": hashes.pop()}
    for column in JUDGED:
        counts = Counter(row[column] for row in rows)
        low, high = wilson(counts["y"], n)
        out[column] = {
            "y": counts["y"],
            "n": counts["n"],
            "unsure": counts["unsure"],
            "precision": round(counts["y"] / n, 3) if n else None,
            "wilson95": [round(low, 3), round(high, 3)],
        }
    correct = [row for row in rows if all(row[c] == "y" for c in JUDGED)]
    low, high = wilson(len(correct), n)
    out["pair_correct"] = {
        "y": len(correct),
        "precision": round(len(correct) / n, 3) if n else None,
        "wilson95": [round(low, 3), round(high, 3)],
    }
    out["failures"] = [
        {
            "audit_id": row["audit_id"],
            "nct_id": row["nct_id"],
            "mapped": f"{row['mapped_drug']} / {row['mapped_disease']}",
            "verdicts": {c: row[c] for c in JUDGED},
            "note": row["note"],
        }
        for row in rows
        if row not in correct
    ]
    return out


def main(argv: list[str] | None = None) -> None:
    from stage1.candidates import LocalSources
    from stage1.cohort import (
        PrimeKGDrugDisease,
        build_cohort,
        cohort_hash,
        eligible_pairs,
        load_dev_diseases,
        load_spec,
        open_snapshot_info,
    )

    parser = argparse.ArgumentParser(description="Audit the cohort's mappings (005a).")
    sub = parser.add_subparsers(dest="command", required=True)
    s = sub.add_parser("sample", help="write the sheet for a judge to fill")
    s.add_argument("--out", type=Path, default=COHORT_DIR / "audit_sample.csv")
    c = sub.add_parser("score", help="precision from a filled sheet")
    c.add_argument("sheet", type=Path)
    c.add_argument("--judge", required=True, help="who or what judged it, written into the result")
    c.add_argument("--out", type=Path, default=COHORT_DIR / "audit_results.json")
    args = parser.parse_args(argv)

    if args.command == "score":
        result = score_sheet(args.sheet, judge=args.judge)
        args.out.write_text(json.dumps(result, indent=2))
        print(json.dumps({k: v for k, v in result.items() if k != "failures"}, indent=2))
        return

    spec = load_spec()
    result: CohortResult = build_cohort(
        read_trials(),
        LocalSources.open_local(),
        PrimeKGDrugDisease.from_kg_csv(),
        spec,
        load_dev_diseases(),
        snapshot=open_snapshot_info(),
    )
    audit = spec.raw["audit"]
    sample = draw_sample(eligible_pairs(result), audit["sample_size"], audit["seed"])
    wanted = {p.trials[0].nct_id for p in sample}
    trials = {t.nct_id: t for t in read_trials() if t.nct_id in wanted}
    write_sheet(sheet_rows(sample, trials, cohort_hash(eligible_pairs(result))), args.out)
    print(f"wrote {args.out} ({len(sample)} pairs of {len(eligible_pairs(result))} eligible)")


if __name__ == "__main__":
    main()
