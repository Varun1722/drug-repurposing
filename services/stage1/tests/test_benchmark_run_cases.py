"""006 on the real pinned data. Skipped if the data or the frozen manifest is absent.

Two kinds of check. The development pairs go through the same code the locked run uses and must
give the numbers 005b froze (this is the plumbing check, on data that is open to inspection). The
stored result, once the locked pass has been made, is checked against files read a second way: its
own pair table, recomputed by hand-written code, and MATRIX's tables read straight from DuckDB.
"""

import json
from collections import defaultdict

import duckdb
import pandas as pd
import pytest

from stage1.benchmark_lock import (
    MANIFEST,
    OUT_DIR,
    clean,
    compute_freeze,
    load_benchmark_spec,
    load_inputs,
    matrix_spans,
)
from stage1.benchmark_run import (
    ALL_METHODS,
    OUTCOMES,
    PAIRS_CSV,
    PRIMARY_COHORT,
    RESULT,
    body_hash,
    check_result,
    decide,
    evaluate_cohort,
    pair_key,
    run_locked,
)
from stage1.cohort import KG_CSV
from stage1.paths import DB
from stage1.trials_fetch import SNAPSHOT

pytestmark = pytest.mark.skipif(
    not (SNAPSHOT.exists() and KG_CSV.exists() and MANIFEST.exists() and OUT_DIR.exists()),
    reason="pinned data, the frozen manifest or its tables are not on this machine",
)
has_result = pytest.mark.skipif(not RESULT.exists(), reason="the locked pass has not been run")


@pytest.fixture(scope="module")
def manifest():
    return json.loads(MANIFEST.read_text())


@pytest.fixture(scope="module")
def spec():
    return load_benchmark_spec()


@pytest.fixture(scope="module")
def inputs(spec):
    return load_inputs(spec)


@pytest.fixture(scope="module")
def rebuilt(inputs, spec):
    return compute_freeze(inputs, spec)


@pytest.fixture(scope="module")
def stored():
    return json.loads(RESULT.read_text())


# --- plumbing, on the development pairs ------------------------------------------------------


def test_the_run_code_reproduces_the_development_numbers_the_manifest_froze(
    manifest, spec, inputs, rebuilt
):
    """The same method_positives and summarise the locked run uses, on pairs open to inspection."""
    _, artefacts = rebuilt
    dev = artefacts["development_pairs"]
    primary = manifest["cohorts"][PRIMARY_COHORT]
    block, rows = evaluate_cohort(
        spec,
        manifest["locked"],
        {**primary, "name": "development"},
        dev,
        artefacts["tables"],
        lambda mondo, pool, variant: matrix_spans(
            inputs.sources, mondo, pool, variant, inputs.dev_ids
        ),
    )
    frozen = manifest["development_results"]
    assert clean(block["metrics"]) == frozen["metrics"]
    key = pair_key(manifest["locked"]["primary_method"], manifest["locked"]["comparator"])
    assert (
        clean(block["paired_recall_at_50"][key])
        == frozen["paired_vs_comparator_recall_at_50"][manifest["locked"]["primary_method"]]
    )
    assert len(rows) == frozen["n_pairs"] == 52


def test_the_run_refuses_to_read_an_untouched_disease_through_the_development_reader(
    manifest, inputs, rebuilt
):
    _, artefacts = rebuilt
    untouched = artefacts["splits"][PRIMARY_COHORT].included[0].mondo_id
    with pytest.raises(PermissionError, match="not a development disease"):
        matrix_spans(inputs.sources, untouched, {"EC:1"}, "raw", inputs.dev_ids)


# --- the stored result -----------------------------------------------------------------------


@has_result
def test_the_result_belongs_to_the_manifest_and_to_itself(stored, manifest):
    assert stored["manifest_hash"] == manifest["manifest_hash"]
    assert stored["spec_hash"] == manifest["spec_hash"]
    assert stored["result_hash"] == body_hash(stored)
    assert stored["locked"]["comparator"] == manifest["locked"]["comparator"]
    assert stored["locked"]["primary_method"] == manifest["locked"]["primary_method"]


@has_result
def test_every_cohort_has_the_pairs_groups_trials_and_drugs_the_manifest_froze(stored, manifest):
    assert list(stored["cohorts"]) == list(manifest["cohorts"])
    for name, cohort in stored["cohorts"].items():
        frozen = manifest["cohorts"][name]["evaluation"]
        assert cohort["n_pairs"] == frozen["n_pairs"]
        assert cohort["n_groups"] == frozen["n_groups"]
        assert cohort["n_distinct_trials"] == frozen["n_distinct_trials"]
        assert cohort["n_distinct_drugs"] == frozen["n_distinct_drugs"]
        assert cohort["clean_comparison"] == manifest["cohorts"][name]["clean_matrix_comparison"]


@has_result
def test_the_decision_is_what_the_rule_gives_for_the_stored_numbers(stored, manifest, spec):
    primary = stored["cohorts"][PRIMARY_COHORT]
    key = pair_key(stored["locked"]["primary_method"], stored["locked"]["comparator"])
    again = decide(
        spec,
        primary=stored["locked"]["primary_method"],
        comparator=stored["locked"]["comparator"],
        n_groups=primary["n_groups"],
        paired=primary["paired_recall_at_50"][key],
        scorers=manifest["cohorts"][PRIMARY_COHORT]["scorers"],
    )
    decision = stored["decision"]
    assert decision["outcome"] in OUTCOMES
    for field in ("outcome", "estimate", "low", "high", "consequence", "superiority_claimed"):
        assert decision[field] == again[field]
    if decision["outcome"] != "primary_beats_comparator":
        assert decision["superiority_claimed"] is False


@has_result
def test_txgnn_fusion_and_w1_are_reported_not_run_and_nothing_was_scored_for_txgnn(stored):
    not_run = stored["not_run"]
    assert not_run["txgnn"]["scored"] is False and not_run["txgnn"]["eligible"] is False
    assert not_run["txgnn"]["reasons"]
    assert not_run["rank_fusion"]["run"] is False and not_run["w1"]["run"] is False
    for cohort in stored["cohorts"].values():
        assert cohort["txgnn"]["scored"] is False and "txgnn" not in cohort["metrics"]


@has_result
def test_the_spec_cutoff_variant_is_labelled_as_not_a_clean_comparison(stored):
    assert stored["cohorts"][PRIMARY_COHORT]["clean_comparison"] is True
    assert stored["cohorts"]["w2_spec_cutoff"]["clean_comparison"] is False


@has_result
def test_the_metrics_recomputed_from_the_pair_table_by_hand_equal_the_stored_ones(stored):
    """No shared code with the run: group-level Recall@50 and MRR from the rank spans in the CSV."""
    table = pd.read_csv(PAIRS_CSV, keep_default_na=False)
    for name, cohort in stored["cohorts"].items():
        rows = table[table["cohort"] == name]
        assert len(rows) == cohort["n_pairs"]
        for method in ALL_METHODS:
            per_group: dict[str, list[float]] = defaultdict(list)
            mrr: dict[str, list[float]] = defaultdict(list)
            for _, r in rows.iterrows():
                lo, hi = int(r[f"{method}_lo"]), int(r[f"{method}_hi"])
                n = hi - lo + 1
                per_group[r["group_id"]].append(max(0.0, min(1.0, (50 - lo + 1) / n)))
                mrr[r["group_id"]].append(sum(1 / x for x in range(lo, hi + 1)) / n)
            recall = sum(sum(v) / len(v) for v in per_group.values()) / len(per_group)
            assert cohort["metrics"][method]["recall_at_50"] == pytest.approx(recall, abs=1e-6)
            m = sum(sum(v) / len(v) for v in mrr.values()) / len(mrr)
            assert cohort["metrics"][method]["mrr"] == pytest.approx(m, abs=1e-6)


@has_result
def test_one_matrix_rank_per_variant_equals_a_read_straight_from_duckdb(stored):
    table = pd.read_csv(PAIRS_CSV, keep_default_na=False)
    rows = table[table["cohort"] == PRIMARY_COHORT]
    pick = rows.iloc[0]
    con = duckdb.connect(str(DB / "matrix.duckdb"), read_only=True)
    pool = set(
        pd.read_parquet(OUT_DIR / "baseline_tables.parquet").query(
            "model == 'random' and disease_mondo == @pick.mondo_id"
        )["drug_ec_id"]
    )
    for method, column in (
        ("matrix_raw", "untransformed_treat_score"),
        ("matrix_transformed", "transformed_treat_score"),
    ):
        direct = {
            ec: round(float(score), 9)
            for ec, score in con.execute(
                f"SELECT source_ec_id, {column} FROM scores WHERE target = ?", [pick.mondo_id]
            ).fetchall()
            if ec in pool
        }
        mine = direct[pick.ec_id]
        lo = 1 + sum(v > mine for v in direct.values())
        hi = sum(v >= mine for v in direct.values())
        assert (int(pick[f"{method}_lo"]), int(pick[f"{method}_hi"])) == (lo, hi)


@has_result
def test_every_evaluation_disease_is_an_evaluation_disease_and_none_is_a_development_one(
    stored, manifest, inputs
):
    table = pd.read_csv(PAIRS_CSV, keep_default_na=False)
    assert not (set(table["mondo_id"]) & inputs.dev_ids)
    primary = table[table["cohort"] == PRIMARY_COHORT]
    assert len(primary) == manifest["cohorts"][PRIMARY_COHORT]["evaluation"]["n_pairs"]


@has_result
def test_a_rerun_of_the_locked_pass_reproduces_the_stored_result(stored, manifest, spec, inputs):
    """The audit: not a second pass. It checks the stored numbers, it never replaces them."""
    result, _ = run_locked(inputs, spec, manifest)
    assert check_result(stored, result) == []
