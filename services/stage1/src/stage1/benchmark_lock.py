"""005b: lock a fair comparison before anyone looks at a result.

`config/benchmark_spec.json` declares the rules. This module applies them to the pinned data and
writes `config/benchmark_manifest.json`, which pins everything slice 006 must not change:

  cohorts      005a's cohort rebuilt at each declared cutoff, with its hash, and the evaluation
               split of it (development diseases out, MATRIX-testable pairs only, retrospective
               pairs out), each with a hash and its strata
  scorers      which scorer may enter a clean comparison at each cutoff, by a mechanical rule
  baselines    random, popularity and similar-disease borrowing as candidate tables over the one
               ranking pool, with a hash per baseline
  development  the comparator and the primary method, chosen on the development diseases by the
               rule written down first, with the numbers and the size of the set it rests on
  protocol     the primary metric, the threshold, the bootstrap, the strata and the budget

`verify` rebuilds all of it from the pinned inputs and says what differs from the manifest.

The untouched diseases' model scores are never read here. MATRIX scores are read only for the
development diseases, and `matrix_spans` refuses any other.
"""

import argparse
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import pandas as pd

from stage1.baselines import (
    MODELS,
    RANDOM,
    BaselineTable,
    Knowledge,
    baseline_tables,
    live_drugs,
    load_knowledge,
    models_hash,
    rank_spans,
    tables_to_frame,
)
from stage1.benchmark_metrics import (
    Positive,
    group_recall,
    paired_bootstrap,
    random_expectation,
    summarise,
)
from stage1.candidates import ALL_ROWS, VARIANT_COLUMNS, LocalSources
from stage1.cohort import (
    DEV_DISEASES,
    SPEC_PATH,
    CohortResult,
    CohortSpec,
    Pair,
    PrimeKGDrugDisease,
    build_cohort,
    cohort_hash,
    eligible_pairs,
    load_dev_diseases,
    load_spec,
    open_snapshot_info,
)
from stage1.paths import DATA, RAW, ROOT
from stage1.trials_fetch import SNAPSHOT, read_trials, sha256_file
from stage1.txgnn_checkpoint import RECORD as CHECKPOINT_RECORD
from stage1.txgnn_checkpoint import CheckpointReport, verify_checkpoint

BENCHMARK_SPEC = ROOT / "config" / "benchmark_spec.json"
MANIFEST = ROOT / "config" / "benchmark_manifest.json"
OUT_DIR = DATA / "benchmark"
MATRIX_MANIFEST = RAW / "matrix_manifest.json"

MATRIX_METHODS = {"matrix_transformed": "transformed", "matrix_raw": "raw"}
# Why an otherwise eligible cohort pair is not in the evaluation, in the order one is named.
EXCLUSION_ORDER = ("development_group", "not_matrix_scored", "retrospective", "related_disease")
DECIMALS = 6


class BenchmarkError(RuntimeError):
    """The pinned data and the declared rules disagree. The freeze stops rather than guess."""


# --- the declared rules ----------------------------------------------------------------------


def load_benchmark_spec(path: Path = BENCHMARK_SPEC) -> dict:
    return json.loads(path.read_text())


def spec_hash(raw: dict) -> str:
    return hashlib.sha256(json.dumps(raw, sort_keys=True).encode()).hexdigest()


@dataclass(frozen=True)
class Variant:
    name: str
    cutoff: date
    include_retrospective: bool
    drop_related_disease: bool
    primary: bool


def variants(bspec: dict) -> list[Variant]:
    cohort = bspec["cohort"]
    out = []
    for raw, primary in [(cohort["primary"], True), *((v, False) for v in cohort["variants"])]:
        out.append(
            Variant(
                raw["name"],
                date.fromisoformat(raw["cutoff"]),
                raw["include_retrospective"],
                raw["drop_related_disease"],
                primary,
            )
        )
    return out


# --- strata ----------------------------------------------------------------------------------


def density_bin(n_known: int) -> str:
    return "none" if n_known == 0 else "few" if n_known <= 9 else "many"


def popularity_bin(n_groups: int) -> str:
    return "low" if n_groups <= 1 else "medium" if n_groups <= 7 else "high"


def rarity_bin(prevalence: str | None) -> str:
    """Rare means under 10 in 100,000. A missing or non-numeric entry is `unknown`, never rare."""
    match = re.match(r"^\s*(<)?\s*([\d.,]+)", prevalence or "")
    if not match:
        return "unknown"
    return "rare" if match.group(1) or float(match.group(2).replace(",", "")) < 10 else "not_rare"


# --- cohorts and splits ----------------------------------------------------------------------


@dataclass(frozen=True)
class EvalPair:
    ec_id: str
    mondo_id: str
    group_id: str
    drug_name: str
    disease_name: str
    first_public: str
    first_trial: str
    merged_node: bool
    related_disease: bool
    retrospective: bool
    density: str
    rarity: str
    popularity: str

    @property
    def line(self) -> str:
        return "|".join(
            [
                self.ec_id,
                self.mondo_id,
                self.group_id,
                self.first_public,
                self.density,
                self.rarity,
                self.popularity,
                str(self.related_disease),
                str(self.retrospective),
            ]
        )


def pairs_hash(pairs: list[EvalPair]) -> str:
    return hashlib.sha256("\n".join(sorted(p.line for p in pairs)).encode()).hexdigest()


def eval_pair(pair: Pair, known: Knowledge, sources: LocalSources) -> EvalPair:
    match = sources.lookup.resolve(pair.mondo_id).best
    return EvalPair(
        ec_id=pair.ec_id,
        mondo_id=pair.mondo_id,
        group_id=pair.group_id,
        drug_name=pair.drug_name,
        disease_name=pair.disease_name,
        first_public=pair.first_public,
        first_trial=pair.first_trial,
        merged_node=pair.merged_node,
        related_disease=bool(pair.related_disease_earlier_trials),
        retrospective=pair.retrospective,
        density=density_bin(len(known.drugs_of.get(pair.group_id, ()))),
        rarity=rarity_bin(match.prevalence_world if match else None),
        popularity=popularity_bin(len(known.groups_of.get(pair.ec_id, ()))),
    )


@dataclass
class Split:
    variant: Variant
    cohort_spec_hash: str
    cohort_hash: str  # 005a's hash over the cohort-eligible pairs at this cutoff
    n_cohort_eligible: int
    included: list[EvalPair]
    excluded: list[tuple[EvalPair, list[str]]]  # each with every reason it carries

    def counts(self) -> dict:
        primary = Counter(reasons[0] for _, reasons in self.excluded)
        anyone = Counter(r for _, reasons in self.excluded for r in reasons)
        return {
            "primary": {k: primary[k] for k in EXCLUSION_ORDER if primary[k]},
            "any": {k: anyone[k] for k in EXCLUSION_ORDER if anyone[k]},
        }


def split_variant(
    variant: Variant, result: CohortResult, known: Knowledge, sources: LocalSources
) -> Split:
    included, excluded = [], []
    eligible = eligible_pairs(result)
    for pair in eligible:
        reasons = [
            code
            for code, hit in (
                ("development_group", pair.development_group),
                ("not_matrix_scored", not pair.matrix_scored),
                ("retrospective", pair.retrospective and not variant.include_retrospective),
                (
                    "related_disease",
                    bool(pair.related_disease_earlier_trials) and variant.drop_related_disease,
                ),
            )
            if hit
        ]
        item = eval_pair(pair, known, sources)
        if reasons:
            excluded.append((item, reasons))
        else:
            included.append(item)
    return Split(
        variant=variant,
        cohort_spec_hash=result.spec.spec_hash,
        cohort_hash=cohort_hash(eligible),
        n_cohort_eligible=len(eligible),
        included=sorted(included, key=lambda p: (p.first_public, p.ec_id, p.mondo_id)),
        excluded=sorted(excluded, key=lambda x: (x[0].first_public, x[0].ec_id, x[0].mondo_id)),
    )


def development_pairs(
    result: CohortResult, dev_ids: set[str], known: Knowledge, sources: LocalSources
) -> list[EvalPair]:
    """Pairs for the development diseases themselves that no model holds and a trial tests alone."""
    keep = [
        p
        for p in result.pairs
        if p.mondo_id in dev_ids
        and not p.known_basis
        and not p.matrix_trial_basis
        and p.n_single_agent_trials > 0
        and p.matrix_scored
    ]
    return sorted((eval_pair(p, known, sources) for p in keep), key=lambda p: (p.mondo_id, p.ec_id))


STRATA_DIMS = {
    "disease_density": lambda p: p.density,
    "rarity": lambda p: p.rarity,
    "drug_popularity": lambda p: p.popularity,
    "related_disease_earlier_trial": lambda p: "yes" if p.related_disease else "no",
    "merged_node": lambda p: "yes" if p.merged_node else "no",
}


def strata_counts(pairs: list[EvalPair]) -> dict:
    out = {}
    for dim, label in STRATA_DIMS.items():
        bins: dict[str, list[EvalPair]] = defaultdict(list)
        for p in pairs:
            bins[label(p)].append(p)
        out[dim] = {
            name: {"pairs": len(items), "groups": len({p.group_id for p in items})}
            for name, items in sorted(bins.items())
        }
    return out


# --- scorers ---------------------------------------------------------------------------------


def txgnn_cutoff_reason(checkpoint: CheckpointReport, cutoff: date) -> str | None:
    """Why the checkpoint's recorded data cutoff does not clear this cutoff, or None if it does."""
    recorded = (checkpoint.record.get("training") or {}).get("data_cutoff")
    try:
        stops = date.fromisoformat(str(recorded)[:10])
    except ValueError:
        return "the record gives no data cutoff, so it cannot be shown to predate the evaluation"
    if stops > cutoff:
        return f"its training data runs to {stops}, after this cutoff {cutoff}"
    return None


def scorer_eligibility(
    bspec: dict, cutoff: date, matrix_upload: date, checkpoint: CheckpointReport
) -> dict:
    """Which scorer may enter a clean comparison at this cutoff. Mechanical, with the reasons.

    A scorer that is not listed here is not eligible: use `is_eligible`, never `.get(...)`.
    """
    declared = date.fromisoformat(bspec["scorers"]["matrix"]["bound"])
    if declared != matrix_upload:
        raise BenchmarkError(
            f"the spec bounds MATRIX's cutoff at {declared} but the pinned revision was uploaded "
            f"{matrix_upload}; declare the bound again as a new benchmark"
        )
    snapshot_ok = matrix_upload <= cutoff
    snapshot_reasons = (
        []
        if snapshot_ok
        else [
            (
                f"its graph cutoff is bounded only by its upload date {matrix_upload}, which "
                f"is after this cutoff {cutoff}, so it cannot be shown to predate the evaluation"
            )
        ]
    )
    txgnn_reasons = list(checkpoint.reasons)
    if checkpoint.clean_temporal_comparison == "eligible":
        later = txgnn_cutoff_reason(checkpoint, cutoff)
        txgnn_reasons += [later] if later else []
    return {
        "matrix": {
            "eligible": snapshot_ok,
            "upper_bound_on_graph_cutoff": matrix_upload.isoformat(),
            "reasons": snapshot_reasons,
        },
        "txgnn": {
            "eligible": checkpoint.clean_temporal_comparison == "eligible" and not txgnn_reasons,
            "checkpoint_id": checkpoint.checkpoint_id,
            "status": checkpoint.status,
            "reasons": txgnn_reasons,
        },
        # The baselines read the MATRIX snapshot's known positives, so they carry its bound.
        "baselines": {"eligible": snapshot_ok, "reasons": list(snapshot_reasons)},
    }


def is_eligible(scorers: dict, name: str) -> bool:
    """Deny by default: a scorer the rule does not name is out."""
    return bool(scorers.get(name, {}).get("eligible", False))


# --- rankings --------------------------------------------------------------------------------


def matrix_spans(
    sources: LocalSources,
    mondo_id: str,
    pool_ids: set[str],
    variant: str,
    development_diseases: set[str],
) -> dict[str, tuple[int, int]]:
    """MATRIX's tie-aware rank spans over the pool. Development diseases only, by construction."""
    if mondo_id not in development_diseases:
        raise PermissionError(
            f"{mondo_id} is not a development disease: the benchmark does not read MATRIX "
            "scores for an untouched disease before it is frozen"
        )
    return read_matrix_spans(sources, mondo_id, pool_ids, variant)


def read_matrix_spans(
    sources: LocalSources, mondo_id: str, pool_ids: set[str], variant: str
) -> dict[str, tuple[int, int]]:
    """MATRIX's tie-aware rank spans over the pool. No guard: callers decide who may read."""
    column = VARIANT_COLUMNS[variant]
    frame = sources.store.top_drugs(mondo_id, n=ALL_ROWS, by=column)
    scores = {
        ec_id: float(score)
        for ec_id, score in zip(frame["source_ec_id"], frame[column])
        if ec_id in pool_ids
    }
    return {ec_id: (lo, hi) for ec_id, (_, lo, hi) in rank_spans(scores).items()}


def index_tables(tables: list[BaselineTable]) -> dict[tuple[str, str], tuple[dict, int]]:
    return {
        (t.model, t.disease_mondo): (
            {r.drug_ec_id: (r.rank_lo, r.rank_hi) for r in t.rows},
            t.n_pool,
        )
        for t in tables
    }


def positives_for(
    pairs: list[EvalPair], spans: dict[str, tuple[dict, int]]
) -> tuple[list[Positive], int]:
    """A method's rank span for each pair. A drug outside its pool is a miss and is counted."""
    out, outside = [], 0
    for p in pairs:
        by_drug, n_pool = spans.get(p.mondo_id, ({}, 0))
        span = by_drug.get(p.ec_id)
        outside += span is None
        out.append(Positive(p.group_id, p.mondo_id, p.ec_id, n_pool, *(span or (None, None))))
    return out, outside


# --- the development choice ------------------------------------------------------------------


def best_of(order: list[str], values: dict[str, float]) -> str:
    """The highest value; a tie to nine decimals goes to the earlier name in `order`."""
    return max(order, key=lambda name: (round(values[name], 9), -order.index(name)))


def clean(value):
    if isinstance(value, float):
        return None if math.isnan(value) else round(value, DECIMALS)
    if isinstance(value, dict):
        return {k: clean(v) for k, v in value.items()}
    return value


def method_positives(
    pairs: list[EvalPair], tables: list[BaselineTable], read_matrix, label: str = "development"
) -> dict[str, list[Positive]]:
    """Each method's rank span for each pair, in pair order. 005b's choice and 006's run share this.

    `read_matrix(mondo_id, pool_ids, variant)` is the only way MATRIX scores are read, so the
    caller decides which diseases it may open. A pair outside a baseline's pool stops the run.
    """
    baseline_spans = index_tables(tables)
    by_method: dict[str, list[Positive]] = {}
    for model in MODELS:
        spans = {m: v for (name, m), v in baseline_spans.items() if name == model}
        positives, outside = positives_for(pairs, spans)
        if outside:
            raise BenchmarkError(f"{outside} {label} pairs are outside the ranking pool")
        by_method[model] = positives
    by_method[RANDOM] = random_expectation(by_method[RANDOM])

    pools = {m: {r for r in v[0]} for (name, m), v in baseline_spans.items() if name == RANDOM}
    for method, variant in MATRIX_METHODS.items():
        spans = {
            mondo: (read_matrix(mondo, pools[mondo], variant), len(pools[mondo]))
            for mondo in sorted({p.mondo_id for p in pairs})
        }
        by_method[method], _ = positives_for(pairs, spans)
    return by_method


def evaluate_development(
    bspec: dict,
    dev_pairs: list[EvalPair],
    tables: list[BaselineTable],
    sources: LocalSources,
    dev_ids: set[str],
) -> dict:
    ks = bspec["metrics"]["ks"]
    boot = bspec["bootstrap"]
    selection = bspec["selection"]

    by_method = method_positives(
        dev_pairs,
        tables,
        lambda mondo, pool, variant: matrix_spans(sources, mondo, pool, variant, dev_ids),
    )

    metrics = {method: summarise(positives, ks) for method, positives in by_method.items()}
    primary_key = f"recall_at_{bspec['metrics']['primary_k']}"
    recall = {m: metrics[m][primary_key] for m in metrics}

    comparator_order = selection["comparator"]["candidates"]
    primary_order = selection["primary_method"]["candidates"]
    comparator = best_of(comparator_order, recall)
    primary = best_of(primary_order, recall)

    per_group = {m: group_recall(by_method[m], bspec["metrics"]["primary_k"]) for m in by_method}
    versus = {
        m: paired_bootstrap(
            per_group[m], per_group[comparator], resamples=boot["resamples"], seed=boot["seed"]
        )
        for m in by_method
        if m != comparator
    }
    groups = {p.group_id for p in dev_pairs}
    return clean(
        {
            "n_pairs": len(dev_pairs),
            "n_diseases": len({p.mondo_id for p in dev_pairs}),
            "n_groups": len(groups),
            "metric": selection["comparator"]["metric"],
            "metrics": metrics,
            "paired_vs_comparator_recall_at_50": versus,
            "comparator": {
                "chosen": comparator,
                "rule": selection["comparator"]["rule"],
                "candidates": {m: recall[m] for m in comparator_order},
            },
            "primary_method": {
                "chosen": primary,
                "rule": selection["primary_method"]["rule"],
                "candidates": {m: recall[m] for m in primary_order},
            },
            "caveat": selection["caveat"],
        }
    )


# --- the freeze ------------------------------------------------------------------------------


@dataclass
class Inputs:
    sources: LocalSources
    edges: PrimeKGDrugDisease
    trials: list
    base_spec: CohortSpec
    dev_ids: set[str]
    matrix_upload: date
    checkpoint: CheckpointReport
    snapshot: dict  # the trial snapshot's own record
    pins: dict  # file hashes the manifest records
    published_cohort_hash: str | None = None  # 005a's published number, when it is on disk


def load_inputs(bspec: dict) -> Inputs:
    manifest = open_snapshot_info()
    if not manifest or sha256_file(SNAPSHOT) != manifest["sha256"]:
        raise BenchmarkError("the trial snapshot is missing or does not match its manifest")
    matrix = json.loads(MATRIX_MANIFEST.read_text())
    return Inputs(
        sources=LocalSources.open_local(),
        edges=PrimeKGDrugDisease.from_kg_csv(),
        trials=list(read_trials()),
        base_spec=load_spec(SPEC_PATH),
        dev_ids=load_dev_diseases(),
        matrix_upload=date.fromisoformat(matrix["last_modified"][:10]),
        checkpoint=verify_checkpoint(json.loads(CHECKPOINT_RECORD.read_text())),
        snapshot={k: manifest.get(k) for k in ("data_timestamp", "n_trials", "sha256", "filter")},
        pins={
            "trial_snapshot_sha256": manifest["sha256"],
            "development_diseases_sha256": sha256_file(DEV_DISEASES),
            "txgnn_checkpoint_record_sha256": sha256_file(CHECKPOINT_RECORD),
            "primekg_kg_sha256": json.loads(CHECKPOINT_RECORD.read_text())["graph"]["files"][
                "kg.csv"
            ]["sha256"],
        },
        published_cohort_hash=bspec["cohort"].get("published_cohort_hash"),
    )


def cohort_spec_at(base: CohortSpec, cutoff: date, name: str) -> CohortSpec:
    """005a's rules with the cutoff moved. The cutoff the file declares is returned untouched."""
    if cutoff == base.cutoff:
        return base
    raw = {**base.raw, "cutoff": cutoff.isoformat(), "cohort_id": f"{base.raw['cohort_id']}@{name}"}
    return CohortSpec(raw=raw, cutoff=cutoff, boundaries=base.boundaries)


def compute_freeze(inputs: Inputs, bspec: dict) -> tuple[dict, dict]:
    """Everything the manifest holds, rebuilt from the pinned inputs. Returns (manifest, artefacts)."""
    sources, edges = inputs.sources, inputs.edges
    known = load_knowledge(sources)
    live = live_drugs(sources.drugs)
    seed = bspec["baselines"]["random"]["seed"]

    results: dict[date, CohortResult] = {}
    for v in variants(bspec):
        if v.cutoff not in results:
            spec = cohort_spec_at(inputs.base_spec, v.cutoff, v.name)
            results[v.cutoff] = build_cohort(
                inputs.trials, sources, edges, spec, inputs.dev_ids, snapshot=inputs.snapshot
            )
    base_hash = cohort_hash(eligible_pairs(results[inputs.base_spec.cutoff]))
    if inputs.published_cohort_hash and base_hash != inputs.published_cohort_hash:
        raise BenchmarkError(
            f"the rebuilt cohort hash {base_hash[:12]} is not the published one "
            f"{inputs.published_cohort_hash[:12]}; the inputs have changed since 005a"
        )

    splits = {v.name: split_variant(v, results[v.cutoff], known, sources) for v in variants(bspec)}
    dev_pairs = development_pairs(results[inputs.base_spec.cutoff], inputs.dev_ids, known, sources)

    for split in splits.values():
        leaked = [p for p in split.included if p.mondo_id in inputs.dev_ids]
        if leaked:
            raise BenchmarkError(f"{len(leaked)} development diseases reached the evaluation")

    diseases = sorted(inputs.dev_ids | {p.mondo_id for s in splits.values() for p in s.included})
    tables: list[BaselineTable] = []
    for mondo_id in diseases:
        tables += baseline_tables(
            sources, known, mondo_id, seed=seed, neighbours=edges.neighbours, live=live
        )
    spans = index_tables(tables)
    for name, split in splits.items():
        for model in MODELS:
            _, outside = positives_for(
                split.included, {m: v for (mod, m), v in spans.items() if mod == model}
            )
            if outside:
                raise BenchmarkError(f"{outside} pairs of {name} are outside the ranking pool")

    development = evaluate_development(bspec, dev_pairs, tables, sources, inputs.dev_ids)

    cohorts = {}
    for name, split in splits.items():
        v = split.variant
        scorers = scorer_eligibility(bspec, v.cutoff, inputs.matrix_upload, inputs.checkpoint)
        groups = {p.group_id for p in split.included}
        cohorts[name] = {
            "cutoff": v.cutoff.isoformat(),
            "primary": v.primary,
            "include_retrospective": v.include_retrospective,
            "drop_related_disease": v.drop_related_disease,
            "cohort_spec_hash": split.cohort_spec_hash,
            "cohort_hash": split.cohort_hash,
            "n_cohort_eligible": split.n_cohort_eligible,
            "excluded_from_evaluation": split.counts(),
            "evaluation": {
                "n_pairs": len(split.included),
                "n_diseases": len({p.mondo_id for p in split.included}),
                "n_groups": len(groups),
                "n_distinct_trials": len({p.first_trial for p in split.included}),
                "n_distinct_drugs": len({p.ec_id for p in split.included}),
                "pairs_hash": pairs_hash(split.included),
                "enough_groups_for_a_claim": len(groups) >= bspec["threshold"]["minimum_groups"],
                "strata": strata_counts(split.included),
            },
            "scorers": scorers,
            "clean_matrix_comparison": scorers["matrix"]["eligible"],
        }

    manifest = {
        "benchmark_id": bspec["benchmark_id"],
        "frozen_on": bspec["frozen_on"],
        "spec_hash": spec_hash(bspec),
        "inputs": {
            **inputs.pins,
            "cohort_spec_hash": inputs.base_spec.spec_hash,
            "matrix_revision": sources.snapshot.matrix_revision,
            "matrix_upload": inputs.matrix_upload.isoformat(),
            "drug_list_revision": sources.snapshot.drug_list_revision,
            "disease_list_revision": sources.snapshot.disease_list_revision,
            "txgnn_checkpoint_id": inputs.checkpoint.checkpoint_id,
        },
        "reproduces_005a": {
            "published_cohort_hash": inputs.published_cohort_hash,
            "rebuilt_cohort_hash": base_hash,
            "match": inputs.published_cohort_hash == base_hash
            if inputs.published_cohort_hash
            else None,
        },
        "cohorts": cohorts,
        "development": {
            "n_diseases_declared": len(inputs.dev_ids),
            "n_pairs": development["n_pairs"],
            "n_diseases": development["n_diseases"],
            "n_groups": development["n_groups"],
            "pairs_hash": pairs_hash(dev_pairs),
        },
        "baselines": {
            "knowledge": {
                "n_pairs": known.n_pairs,
                "n_from_labels": known.n_from_labels,
                "n_from_flags": known.n_from_flags,
                "n_dropped_not_a_live_drug": known.n_dropped,
            },
            "seed": seed,
            "n_diseases": len(diseases),
            "diseases_hash": hashlib.sha256("\n".join(diseases).encode()).hexdigest(),
            "tables": {
                model: {
                    "n_tables": sum(t.model == model for t in tables),
                    "n_no_evidence": sum(t.model == model and t.status != "ok" for t in tables),
                    "hash": models_hash(t for t in tables if t.model == model),
                }
                for model in MODELS
            },
        },
        "development_results": development,
        "locked": {
            "comparator": development["comparator"]["chosen"],
            "primary_method": development["primary_method"]["chosen"],
            "primary_metric": bspec["metrics"]["primary"],
            "primary_k": bspec["metrics"]["primary_k"],
            "ks": bspec["metrics"]["ks"],
            "threshold": bspec["threshold"],
            "bootstrap": bspec["bootstrap"],
            "budget": bspec["budget"],
            "tie_rule": bspec["baselines"]["tie_rule"],
            "ranking_population": bspec["baselines"]["population"],
            "scorers_out_of_a_clean_comparison": {
                name: [s for s in ("matrix", "txgnn") if not c["scorers"][s]["eligible"]]
                for name, c in cohorts.items()
            },
        },
    }
    manifest["manifest_hash"] = manifest_hash(manifest)
    artefacts = {
        "tables": tables,
        "splits": splits,
        "development_pairs": dev_pairs,
        "known": known,
        "results": results,
    }
    return manifest, artefacts


def manifest_hash(manifest: dict) -> str:
    body = {k: v for k, v in manifest.items() if k != "manifest_hash"}
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def differences(stored, rebuilt, path: str = "") -> list[str]:
    """Where two manifests differ, as readable paths."""
    if isinstance(stored, dict) and isinstance(rebuilt, dict):
        out = []
        for key in sorted(set(stored) | set(rebuilt)):
            where = f"{path}.{key}" if path else key
            if key not in stored:
                out.append(f"{where}: not in the stored manifest")
            elif key not in rebuilt:
                out.append(f"{where}: not rebuilt")
            else:
                out += differences(stored[key], rebuilt[key], where)
        return out
    return [] if stored == rebuilt else [f"{path}: stored {stored!r}, rebuilt {rebuilt!r}"]


def verify_with_artefacts(stored: dict, inputs: Inputs, bspec: dict) -> tuple[list[str], dict]:
    """Rebuild everything from the pinned inputs; return what differs and the rebuilt artefacts."""
    problems = []
    if stored.get("manifest_hash") != manifest_hash(stored):
        problems.append("manifest_hash: the stored manifest was edited after it was frozen")
    if stored.get("spec_hash") != spec_hash(bspec):
        problems.append("spec_hash: the rules file is not the one the manifest was frozen with")
    rebuilt, artefacts = compute_freeze(inputs, bspec)
    return problems + differences(stored, rebuilt), artefacts


def verify_manifest(stored: dict, inputs: Inputs, bspec: dict) -> list[str]:
    """Rebuild everything from the pinned inputs; return what differs. Empty means it matches."""
    return verify_with_artefacts(stored, inputs, bspec)[0]


def write_artefacts(manifest: dict, artefacts: dict, out_dir: Path = OUT_DIR) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    tables_to_frame(artefacts["tables"]).to_parquet(out_dir / "baseline_tables.parquet")
    for name, split in artefacts["splits"].items():
        rows = [{**p.__dict__, "excluded": ""} for p in split.included] + [
            {**p.__dict__, "excluded": ";".join(reasons)} for p, reasons in split.excluded
        ]
        pd.DataFrame(rows).to_csv(out_dir / f"evaluation_pairs.{name}.csv", index=False)
    pd.DataFrame([p.__dict__ for p in artefacts["development_pairs"]]).to_csv(
        out_dir / "development_pairs.csv", index=False
    )
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Lock a fair comparison (005b).")
    sub = parser.add_subparsers(dest="command", required=True)
    freeze = sub.add_parser("freeze", help="build the manifest and write it to config/")
    freeze.add_argument("--spec", type=Path, default=BENCHMARK_SPEC)
    freeze.add_argument("--manifest", type=Path, default=MANIFEST)
    freeze.add_argument("--out", type=Path, default=OUT_DIR)
    check = sub.add_parser("verify", help="rebuild everything and compare it with the manifest")
    check.add_argument("--spec", type=Path, default=BENCHMARK_SPEC)
    check.add_argument("--manifest", type=Path, default=MANIFEST)
    args = parser.parse_args(argv)

    bspec = load_benchmark_spec(args.spec)
    inputs = load_inputs(bspec)
    if args.command == "freeze":
        if args.manifest.exists():
            raise SystemExit(
                f"{args.manifest} already exists. A frozen manifest is never rewritten: declare "
                "a new benchmark_id in the spec, or delete the file on purpose."
            )
        manifest, artefacts = compute_freeze(inputs, bspec)
        write_artefacts(manifest, artefacts, args.out)
        args.manifest.write_text(json.dumps(manifest, indent=2) + "\n")
        locked = manifest["locked"]
        print(f"frozen {manifest['benchmark_id']}  manifest {manifest['manifest_hash'][:16]}")
        print(f"  comparator {locked['comparator']}, primary method {locked['primary_method']}")
        for name, cohort in manifest["cohorts"].items():
            e = cohort["evaluation"]
            print(
                f"  {name:<24} cutoff {cohort['cutoff']}  {e['n_pairs']} pairs, "
                f"{e['n_groups']} groups  cohort {cohort['cohort_hash'][:12]}"
            )
        return 0

    stored = json.loads(args.manifest.read_text())
    problems = verify_manifest(stored, inputs, bspec)
    if problems:
        print(f"{args.manifest.name} does NOT match a rebuild:")
        for line in problems:
            print(f"  {line}")
        return 1
    print(f"{args.manifest.name} matches a full rebuild ({stored['manifest_hash'][:16]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
