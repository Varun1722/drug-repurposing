"""The Gate A audit: each check passes on a clean tiny world and names a planted leak.

The world: drugs EC:1-3 live and EC:9 deleted; disease nodes "10", merged "20_21", "30" and the
development disease "40". Known positives: EC:1 for 30 (a label), EC:3 for 30 and 10 (flags).
PrimeKG's hierarchy joins 10 and 30. So for the positive EC:1 on MONDO:0000010 the baselines give
popularity 1, similar_disease 0.5 (Jaccard of {EC:3} and {EC:1, EC:3}) and ontology 1.
"""

from dataclasses import replace
from datetime import date

import pandas as pd
import pytest

from stage1.benchmark_audit import (
    DEVELOPMENT_CSV,
    EVALUATION_CSV,
    KG_CSV,
    MATRIX_DB,
    RESULT,
    TABLES_PARQUET,
    AuditInputs,
    connect,
    load_inputs,
    run_audit,
)
from stage1.candidates import DRUG_PARQUET
from stage1.crosswalk import DEFAULT_NODES, PrimeKGCrosswalk

M10, M20, M21, M30, M40 = (f"MONDO:00000{n}" for n in (10, 20, 21, 30, 40))
CUTOFF = date(2026, 7, 1)
KG_HEADER = "relation,display_relation,x_index,x_id,x_type,x_name,x_source,y_index,y_id,y_type"
KG_CLEAN = [
    "disease_disease,parent-child,0,10,disease,a,MONDO,1,30,disease",
    "indication,indication,2,DB003,drug,c,DrugBank,1,30,disease",
]
FLAGS = (
    "is_known_positive",
    "ec_indications_list",
    "ec_indications_list_on_label",
    "ec_indications_list_off_label",
    "off_label",
)


def nodes() -> PrimeKGCrosswalk:
    rows = [
        (0, "10", "disease", "ten"),
        (1, "20_21", "disease", "twenty"),
        (2, "30", "disease", "thirty"),
        (3, "40", "disease", "forty"),
        (4, "DB001", "drug", "one"),
    ]
    return PrimeKGCrosswalk(
        pd.DataFrame(rows, columns=["node_index", "node_id", "node_type", "node_name"])
    )


def evaluation(first_public: str = "2026-07-02", merged: str = "True") -> pd.DataFrame:
    return pd.DataFrame(
        [
            ("main", "10", M10, "EC:1", first_public, "False"),
            ("main", "20_21", M20, "EC:2", "2026-07", merged),
        ],
        columns=["cohort", "group_id", "mondo_id", "ec_id", "first_public", "merged_node"],
    )


def development(mondo_id: str = M40, group_id: str = "40") -> pd.DataFrame:
    return pd.DataFrame(
        [("EC:3", mondo_id, group_id, "2025-01-01", "False")],
        columns=["ec_id", "mondo_id", "group_id", "first_public", "merged_node"],
    )


def tables(popularity: float = 1.0) -> pd.DataFrame:
    rows = [
        ("popularity", M10, "EC:1", popularity),
        ("similar_disease", M10, "EC:1", 0.5),
        ("similar_disease_ontology", M10, "EC:1", 1.0),
        ("popularity", M20, "EC:2", 0.0),
        ("similar_disease", M20, "EC:2", 0.0),
        ("similar_disease_ontology", M20, "EC:2", 0.0),
    ]
    return pd.DataFrame(rows, columns=["model", "disease_mondo", "drug_ec_id", "score"])


def inputs(**changes) -> AuditInputs:
    drugs = pd.DataFrame(
        [
            ("EC:1", "CHEBI:1", "DB001", False),
            ("EC:2", "CHEBI:2", "DB002", False),
            ("EC:3", "CHEBI:3", "DB003", False),
            ("EC:9", "CHEBI:9", None, True),
        ],
        columns=["id", "translator_id", "drugbank_id", "deleted"],
    )
    base = AuditInputs(
        evaluation=evaluation(),
        development=development(),
        cutoffs={"main": CUTOFF},
        clean={"main": True},
        primary_cohort="main",
        dev_diseases=frozenset({M40}),
        drugs=drugs,
        crosswalk=nodes(),
        matrix_upload=CUTOFF,
        tables=tables(),
    )
    return replace(base, **changes)


@pytest.fixture
def con():
    con = connect(":memory:")
    flags = ", ".join(f"{f} BOOLEAN" for f in FLAGS)
    con.execute(
        f"CREATE TABLE scores (source VARCHAR, source_ec_id VARCHAR, target VARCHAR, {flags})"
    )
    con.execute(
        f"CREATE TABLE labels (source VARCHAR, source_ec_id VARCHAR, target VARCHAR, {flags})"
    )
    con.execute(
        """
        INSERT INTO scores VALUES
            ('CHEBI:1', 'EC:1', 'MONDO:0000010', false, false, false, false, NULL),
            ('CHEBI:2', 'EC:2', 'MONDO:0000020', NULL, NULL, NULL, NULL, NULL),
            ('CHEBI:3', 'EC:3', 'MONDO:0000030', true, false, false, false, false),
            ('CHEBI:3', 'EC:3', 'MONDO:0000010', false, true, false, false, false)
        """
    )
    con.execute(
        """
        INSERT INTO labels VALUES
            ('CHEBI:1', NULL, 'MONDO:0000030', true, NULL, NULL, NULL, NULL),
            ('CHEBI:9', NULL, 'MONDO:0000010', true, NULL, NULL, NULL, NULL)
        """
    )
    yield con
    con.close()


def kg(tmp_path, *extra: str):
    path = tmp_path / "kg.csv"
    path.write_text("\n".join([KG_HEADER, *KG_CLEAN, *extra]) + "\n", encoding="utf-8")
    return path


def violations(results, name: str) -> list[str]:
    (result,) = [r for r in results if r.name == name]
    return [f"{v.row}: {v.reason}" for v in result.violations]


def test_clean_world_passes_every_check(con, tmp_path):
    results = run_audit(inputs(), con, kg(tmp_path))
    assert [r.name for r in results if r.violations] == []
    assert {r.name: r.rows_checked for r in results}["not_in_matrix_labels"] == 3


def test_first_public_before_cutoff_is_named(con, tmp_path):
    results = run_audit(inputs(evaluation=evaluation("2026-06-30")), con, kg(tmp_path))
    assert violations(results, "first_public_after_cutoff") == [
        "main:EC:1|MONDO:0000010: first public 2026-06-30, before cutoff 2026-07-01"
    ]


def test_label_on_a_merged_sibling_is_named(con, tmp_path):
    con.execute(
        "INSERT INTO labels VALUES ('CHEBI:2', NULL, 'MONDO:0000021', false, true, NULL, NULL, NULL)"
    )
    found = violations(run_audit(inputs(), con, kg(tmp_path)), "not_in_matrix_labels")
    assert found == [
        "main:EC:2|MONDO:0000020: MATRIX label (known negative, CHEBI:2) on MONDO:0000021, "
        "a member of MONDO:0000020's merged node"
    ]


def test_known_flag_on_the_pair_is_named(con, tmp_path):
    con.execute(
        "UPDATE scores SET off_label = true WHERE source_ec_id = 'EC:1' AND target = 'MONDO:0000010'"
    )
    found = violations(run_audit(inputs(), con, kg(tmp_path)), "no_matrix_known_flag")
    assert found == ["main:EC:1|MONDO:0000010: MATRIX flags ['off_label'] on MONDO:0000010"]


def test_primekg_edge_on_a_merged_node_is_named(con, tmp_path):
    edge = "indication,indication,5,20_21,disease,b,MONDO,6,DB002,drug"  # stored disease-first
    found = violations(run_audit(inputs(), con, kg(tmp_path, edge)), "not_a_primekg_edge")
    assert found == [
        "main:EC:2|MONDO:0000020: PrimeKG ['indication'] edge DB002 -> 20_21 (merged node)"
    ]


def test_development_disease_sharing_a_group_is_named(con, tmp_path):
    leaked = inputs(development=development(M21, "20_21"))
    found = violations(run_audit(leaked, con, kg(tmp_path)), "development_evaluation_disjoint")
    assert found == ["main:EC:2|MONDO:0000020: group 20_21 holds a development disease"]


def test_unflagged_merged_node_is_named(con, tmp_path):
    results = run_audit(inputs(evaluation=evaluation(merged="False")), con, kg(tmp_path))
    assert violations(results, "merged_node_matches_crosswalk") == [
        "main:EC:2|MONDO:0000020: merged_node False, crosswalk says True"
    ]


def test_snapshot_after_cutoff_may_not_claim_a_clean_comparison(con, tmp_path):
    late = date(2026, 7, 2)
    found = violations(
        run_audit(inputs(matrix_upload=late), con, kg(tmp_path)), "baseline_snapshot_bound"
    )
    assert len(found) == 2  # it claims clean and it is the primary cohort
    # Disclosed as not clean and not primary: the result already says so, which is no leak.
    disclosed = inputs(
        cutoffs={"main": CUTOFF, "early": date(2026, 3, 1)},
        clean={"main": True, "early": False},
    )
    assert violations(run_audit(disclosed, con, kg(tmp_path)), "baseline_snapshot_bound") == []


def test_baseline_score_not_explained_by_the_snapshot_is_named(con, tmp_path):
    results = run_audit(inputs(tables=tables(popularity=2.0)), con, kg(tmp_path))
    assert violations(results, "baseline_scores_from_snapshot") == [
        "main:EC:1|MONDO:0000010: stored popularity score 2.0, the snapshot gives 1.000000000"
    ]


needs_data = pytest.mark.skipif(
    not all(
        p.exists()
        for p in (
            MATRIX_DB,
            KG_CSV,
            DRUG_PARQUET,
            DEFAULT_NODES,
            RESULT,
            EVALUATION_CSV,
            DEVELOPMENT_CSV,
            TABLES_PARQUET,
        )
    ),
    reason="the pinned data or the recorded Gate A result is not on this machine",
)


@needs_data
def test_recorded_gate_a_result_has_no_violation():
    con = connect(MATRIX_DB)
    try:
        results = run_audit(load_inputs(), con, KG_CSV)
    finally:
        con.close()
    assert {r.name: [v.row for v in r.violations] for r in results if r.violations} == {}
    # Positive space: a key that stops matching lowers a count instead of passing as "0 violations".
    # 7 of the 303 pairs have a disease without a PrimeKG node, so that check can look up only 296.
    assert {r.name: r.rows_checked for r in results} == {
        "first_public_after_cutoff": 251,
        "not_in_matrix_labels": 303,
        "no_matrix_known_flag": 303,
        "not_a_primekg_edge": 296,
        "development_evaluation_disjoint": 251,
        "merged_node_matches_crosswalk": 303,
        "baseline_snapshot_bound": 4,
        "baseline_scores_from_snapshot": 251,
    }
