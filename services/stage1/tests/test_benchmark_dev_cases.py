"""005b on the real pinned data. Skipped if the data or the frozen manifest is absent.

The frozen numbers are checked against files read a second way (DuckDB straight on the MATRIX
tables, the cohort CSV, the node file), not through the modules that built them.
"""

import json

import duckdb
import pandas as pd
import pytest

from stage1.baselines import MODELS, live_drugs, load_knowledge, popularity_scores, ranking_pool
from stage1.benchmark_lock import (
    BENCHMARK_SPEC,
    MANIFEST,
    OUT_DIR,
    compute_freeze,
    load_benchmark_spec,
    load_inputs,
    matrix_spans,
    spec_hash,
)
from stage1.candidates import LocalSources
from stage1.cohort import COHORT_DIR, KG_CSV, load_dev_diseases
from stage1.matrix_store import MatrixStore
from stage1.paths import DB
from stage1.trials_fetch import SNAPSHOT

pytestmark = pytest.mark.skipif(
    not (SNAPSHOT.exists() and KG_CSV.exists() and MANIFEST.exists() and OUT_DIR.exists()),
    reason="pinned data, the frozen manifest or its tables are not on this machine",
)

PRIMARY, SPEC_CUTOFF = "w2_matrix_revision", "w2_spec_cutoff"


@pytest.fixture(scope="module")
def manifest():
    return json.loads(MANIFEST.read_text())


@pytest.fixture(scope="module")
def spec():
    return load_benchmark_spec()


def test_the_manifest_belongs_to_the_rules_file_and_to_itself(manifest, spec):
    assert manifest["spec_hash"] == spec_hash(spec)
    assert manifest["benchmark_id"] == spec["benchmark_id"] == "benchmark-005b"
    assert BENCHMARK_SPEC.exists()


def test_the_published_numbers(manifest):
    primary, spec_cutoff = manifest["cohorts"][PRIMARY], manifest["cohorts"][SPEC_CUTOFF]
    assert primary["cutoff"] == "2026-07-01" and spec_cutoff["cutoff"] == "2026-03-01"
    assert (primary["n_cohort_eligible"], spec_cutoff["n_cohort_eligible"]) == (65, 144)
    assert primary["evaluation"]["n_pairs"] == 44 and primary["evaluation"]["n_groups"] == 41
    assert spec_cutoff["evaluation"]["n_pairs"] == 113
    assert primary["excluded_from_evaluation"]["primary"] == {
        "development_group": 3,
        "not_matrix_scored": 6,
        "retrospective": 12,
    }
    assert primary["evaluation"]["enough_groups_for_a_claim"] is True
    assert (
        primary["evaluation"]["n_distinct_trials"] <= 44
        and primary["evaluation"]["n_distinct_drugs"] <= 44
    )
    assert manifest["locked"]["primary_k"] == 50
    assert manifest["development"]["n_pairs"] == 52 and manifest["development"]["n_groups"] == 15
    assert manifest["locked"]["comparator"] == "similar_disease"
    assert manifest["locked"]["primary_method"] == "matrix_raw"


def test_the_spec_cutoff_cohort_is_exactly_the_one_005a_published(manifest):
    published = json.loads((COHORT_DIR / "reference_cohort.json").read_text())
    assert manifest["reproduces_005a"]["match"] is True
    assert manifest["cohorts"][SPEC_CUTOFF]["cohort_hash"] == published["cohort_hash"]
    # The later cutoff, derived by a full rebuild, has as many cohort pairs as 005a's boundary
    # count for it, which was derived another way (same rules, a different date).
    boundary = published["boundaries"]["matrix_revision_date"]
    assert manifest["cohorts"][PRIMARY]["n_cohort_eligible"] == boundary["eligible_pairs"] == 65


def test_txgnn_is_out_of_every_clean_comparison_and_matrix_is_in_only_from_its_upload(manifest):
    for cohort in manifest["cohorts"].values():
        txgnn = cohort["scorers"]["txgnn"]
        assert txgnn["eligible"] is False and txgnn["status"] == "exploratory" and txgnn["reasons"]
    assert manifest["cohorts"][PRIMARY]["scorers"]["matrix"]["eligible"] is True
    spec_cutoff = manifest["cohorts"][SPEC_CUTOFF]["scorers"]["matrix"]
    assert spec_cutoff["eligible"] is False and "2026-07-01" in spec_cutoff["reasons"][0]
    assert manifest["inputs"]["matrix_upload"] == "2026-07-01"
    assert len(manifest["inputs"]["primekg_kg_sha256"]) == 64
    baselines = manifest["cohorts"][SPEC_CUTOFF]["scorers"]["baselines"]
    assert baselines["eligible"] is False  # they carry MATRIX's bound
    assert manifest["cohorts"][PRIMARY]["scorers"]["baselines"]["eligible"] is True


@pytest.mark.parametrize(
    "name", [PRIMARY, SPEC_CUTOFF, "with_retrospective", "without_related_disease"]
)
def test_no_development_disease_or_its_merged_group_is_in_any_evaluation(name):
    pairs = pd.read_csv(OUT_DIR / f"evaluation_pairs.{name}.csv", keep_default_na=False)
    included = pairs[pairs["excluded"] == ""]
    dev = load_dev_diseases()
    cohort = pd.read_csv(COHORT_DIR / "cohort_pairs.csv", low_memory=False)
    dev_groups = set(cohort[cohort["development_group"]]["group_id"].astype(str))
    assert not set(included["mondo_id"]) & dev
    assert not set(included["group_id"].astype(str)) & dev_groups
    # Every pair left out for that reason really is in a development group.
    left_out = pairs[pairs["excluded"].str.contains("development_group")]
    assert set(left_out["group_id"].astype(str)) <= dev_groups


def test_every_primary_pair_is_new_testable_and_not_retrospective(manifest):
    pairs = pd.read_csv(OUT_DIR / f"evaluation_pairs.{PRIMARY}.csv", keep_default_na=False)
    included = pairs[pairs["excluded"] == ""]
    assert len(included) == 44
    assert (included["first_public"] >= "2026-07-01").all()
    assert not included["retrospective"].astype(bool).any()
    cohort = pd.read_csv(COHORT_DIR / "cohort_pairs.csv", low_memory=False)
    scored = cohort.set_index(["ec_id", "mondo_id"])["matrix_scored"]
    assert all(scored.loc[(r.ec_id, r.mondo_id)] for r in included.itertuples())


def test_every_evaluation_pair_is_in_the_ranking_pool_of_every_baseline():
    tables = pd.read_parquet(OUT_DIR / "baseline_tables.parquet")
    for name in (PRIMARY, SPEC_CUTOFF):
        pairs = pd.read_csv(OUT_DIR / f"evaluation_pairs.{name}.csv", keep_default_na=False)
        for r in pairs[pairs["excluded"] == ""].itertuples():
            for model in MODELS:
                rows = tables[(tables["model"] == model) & (tables["disease_mondo"] == r.mondo_id)]
                assert r.ec_id in set(rows["drug_ec_id"])


def test_the_ranking_pool_is_what_matrix_scores_unflagged_read_straight_from_duckdb():
    con = duckdb.connect(str(DB / "matrix.duckdb"), read_only=True)
    sources = LocalSources.open_local()
    live = live_drugs(sources.drugs)
    tables = pd.read_parquet(OUT_DIR / "baseline_tables.parquet")
    for mondo in ["MONDO:0008383", "MONDO:0004975", "MONDO:0007739"]:
        direct = con.execute(
            """
            SELECT DISTINCT source_ec_id FROM scores WHERE target = ? AND NOT (
                coalesce(is_known_positive, false) OR coalesce(ec_indications_list, false)
                OR coalesce(ec_indications_list_on_label, false)
                OR coalesce(ec_indications_list_off_label, false) OR coalesce(off_label, false))
            """,
            [mondo],
        ).fetchall()
        expected = {r[0] for r in direct if r[0] in live}
        got = set(
            tables[(tables["model"] == "random") & (tables["disease_mondo"] == mondo)]["drug_ec_id"]
        )
        assert got == expected and len(got) > 1000


def test_popularity_for_one_disease_matches_a_count_made_another_way():
    sources = LocalSources.open_local()
    known = load_knowledge(sources)
    live = live_drugs(sources.drugs)
    con = duckdb.connect(str(DB / "matrix.duckdb"), read_only=True)
    crosswalk = sources.crosswalk
    # Distinct disease nodes each live drug is a known positive for, straight from the two tables.
    drugs = sources.drugs
    curie_to_ec = {c: i for c, i in zip(drugs["translator_id"], drugs["id"], strict=True) if i in live}
    rows = con.execute(
        "SELECT source, target FROM labels WHERE is_known_positive UNION "
        "SELECT source, target FROM scores WHERE is_known_positive OR ec_indications_list "
        "OR ec_indications_list_on_label OR ec_indications_list_off_label OR off_label"
    ).fetchall()
    groups: dict[str, set[str]] = {}
    for curie, mondo in rows:
        ec = curie_to_ec.get(curie)
        if ec is None:
            continue
        node = crosswalk.disease(mondo)
        groups.setdefault(ec, set()).add(node.node_id if node else mondo)
    target = crosswalk.disease("MONDO:0008383").node_id
    pool = ranking_pool(sources, "MONDO:0008383", live)
    scores = popularity_scores(known, target, pool)
    for drug in pool[:200]:
        assert scores[drug.ec_id] == len(groups.get(drug.ec_id, set()) - {target})


def test_a_full_rebuild_reads_matrix_scores_for_development_diseases_only(manifest, monkeypatch):
    """The acceptance check: rebuild everything, match the manifest, and watch what is read."""
    read = []
    real = MatrixStore.top_drugs

    def spy(self, mondo_id, *args, **kwargs):
        read.append(mondo_id)
        return real(self, mondo_id, *args, **kwargs)

    monkeypatch.setattr(MatrixStore, "top_drugs", spy)
    rebuilt, _ = compute_freeze(load_inputs(load_benchmark_spec()), load_benchmark_spec())
    assert rebuilt == manifest
    assert set(read) and set(read) <= load_dev_diseases()


def test_matrix_scores_of_an_untouched_disease_are_refused_on_the_real_store():
    sources = LocalSources.open_local()
    with pytest.raises(PermissionError):
        matrix_spans(sources, "MONDO:0016318", {"EC:00229"}, "raw", load_dev_diseases())


def test_the_walkthrough_shows_ranks_for_a_development_pair_and_refuses_an_untouched_one():
    from stage1.benchmark_example import build_example

    example = build_example("Roflumilast", "Rheumatoid arthritis")
    methods = example["development_pair"]["methods"]
    assert set(methods) == {*MODELS, "matrix_transformed", "matrix_raw"}
    assert methods["random"]["credit_at_50"] == pytest.approx(50 / 1667)
    assert methods["similar_disease_ontology"]["rank_span"][1] == 1667  # a tie spans the pool
    # The untouched pair is described by its stratum only: no rank, no method, no score.
    assert set(example["untouched_pair_shown_without_any_rank"]) == {
        "drug_name", "disease_name", "first_public", "density", "rarity", "popularity"
    }  # fmt: skip
    pairs = pd.read_csv(OUT_DIR / f"evaluation_pairs.{PRIMARY}.csv", keep_default_na=False)
    one = pairs[pairs["excluded"] == ""].iloc[0]
    with pytest.raises(SystemExit, match="not in the development set"):
        build_example(one["drug_name"], one["disease_name"])
