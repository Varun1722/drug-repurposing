"""003b on the real pinned data. Skipped when the data is not on this machine.

The expected sets are recomputed here from the raw MATRIX shards, the saved TxGNN files and the
drug list with plain pandas and DuckDB, not through the module's own mapping, so a mistake in the
join cannot agree with itself. The numbers describe the pinned snapshot (MATRIX revision d6b121bf,
drug list 25640b38, frozen table ebfafbbe).
"""

import duckdb
import pandas as pd
import pytest

from stage1.candidates import DRUG_PARQUET, LocalSources
from stage1.combine import combine_candidates
from stage1.crosswalk import DEFAULT_NODES
from stage1.disease_lookup import DEFAULT_PARQUET
from stage1.matrix_store import KNOWN_FLAGS
from stage1.paths import DB, RAW, TXGNN_OUT
from stage1.trace import trace_combined_row
from stage1.txgnn_coverage import txgnn_coverage
from stage1.txgnn_scores import SMOKE_REPORT, load_frozen_scores

pytestmark = pytest.mark.skipif(
    not all(
        p.exists()
        for p in (
            DB / "matrix.duckdb",
            DRUG_PARQUET,
            DEFAULT_PARQUET,
            DEFAULT_NODES,
            TXGNN_OUT / SMOKE_REPORT,
            RAW / "matrix_manifest.json",
        )
    ),
    reason="MATRIX store, reference data or the saved TxGNN scores are not on this machine",
)
RA = "MONDO:0008383"
PARKINSON, PARKINSON_MEMBER = "MONDO:0005180", "MONDO:0011764"
RETT = "MONDO:0010726"
IPF = "MONDO:0800504"
NO_NODE = "MONDO:0800331"  # MATRIX scores it; PrimeKG has no node for it
NOT_FROZEN = "MONDO:0003752"  # PrimeKG has a node; the frozen table never scored it


@pytest.fixture(scope="module")
def sources():
    return LocalSources.open_local()


@pytest.fixture(scope="module")
def scores():
    return load_frozen_scores()


@pytest.fixture(scope="module")
def ra(sources, scores):
    return combine_candidates(sources, scores, RA, top_k=None)


@pytest.fixture(scope="module")
def results(sources, scores):
    return {
        m: combine_candidates(sources, scores, m, top_k=None) for m in scores.record["diseases"]
    }


def _ids(rows):
    return {row.drug_ec_id for row in rows}


def _raw_recount(sources, mondo_id, txgnn_file):
    """Who scores what for one disease, from the raw files only."""
    shards = str(RAW / "matrix_scores" / "data" / "scores" / "*.parquet")
    flags = " OR ".join(f"coalesce({flag}, false)" for flag in KNOWN_FLAGS)
    scored = duckdb.execute(
        f"SELECT source_ec_id, ({flags}) AS known FROM read_parquet(?) "
        "WHERE target = ? AND untransformed_treat_score IS NOT NULL",
        [shards, mondo_id],
    ).df()
    labels = duckdb.execute(
        "SELECT source, is_known_positive FROM read_parquet(?) "
        "WHERE target = ? AND untransformed_treat_score IS NULL",
        [shards, mondo_id],
    ).df()

    drugs = sources.drugs
    live = drugs[~drugs["deleted"].astype(bool)]
    by_curie = drugs.set_index("translator_id")["id"]
    # A DrugBank id maps to a drug only if exactly one live entry holds it.
    owners = live.dropna(subset=["drugbank_id"]).groupby("drugbank_id")["id"].apply(list)
    mapped = {bank: ids[0] for bank, ids in owners.items() if len(ids) == 1}
    tx = pd.read_parquet(TXGNN_OUT / txgnn_file)
    tx = tx[tx["drug_id"].isin(mapped)].assign(ec=lambda f: f["drug_id"].map(mapped))

    matrix_live = set(scored["source_ec_id"]) & set(live["id"])
    positives = {
        by_curie[c]
        for c in labels.loc[labels["is_known_positive"].astype(bool), "source"]
        if c in by_curie
    }
    known = set(scored.loc[scored["known"].astype(bool), "source_ec_id"]) | positives
    known |= set(tx.loc[tx["known_indication"].astype(bool), "ec"])
    return {
        "matrix_live": matrix_live,
        "tx_scored": set(tx.loc[tx["indication"].notna(), "ec"]),
        "known": known,
        "labelled": {by_curie[c] for c in labels["source"] if c in by_curie},
    }


def test_rheumatoid_arthritis_counts_match_what_004b_found(ra):
    assert ra.status == "ok"
    cand, known = ra.coverage.candidates, ra.coverage.known_controls
    # 004b: 1,483 shared, 158 TxGNN only (66 of them MATRIX training labels), 195 MATRIX only.
    assert cand.both + known.both == 1483
    assert cand.txgnn_only + known.txgnn_only == 158
    assert cand.matrix_only + known.matrix_only == 195
    assert ra.coverage.txgnn_only_matrix_labels == {"known_positive": 45, "known_negative": 21}
    assert (cand.total, known.total) == (1774, 62)
    assert ra.coverage.n_excluded == 4 and ra.coverage.n_txgnn_withheld == 5


def test_the_partition_agrees_with_an_independent_recount_from_the_raw_files(ra, sources):
    raw = _raw_recount(sources, RA, "txgnn_MONDO_0008383.parquet")
    table = [*ra.candidates, *ra.known_controls]
    both = {r.drug_ec_id for r in table if r.matrix and r.txgnn}
    tx_only = {r.drug_ec_id for r in table if not r.matrix and r.txgnn}
    matrix_only = {r.drug_ec_id for r in table if r.matrix and not r.txgnn}
    assert both == raw["matrix_live"] & raw["tx_scored"]
    assert tx_only == raw["tx_scored"] - raw["matrix_live"]
    assert matrix_only == raw["matrix_live"] - raw["tx_scored"]
    # A drug is a control exactly when MATRIX flags it, MATRIX trained on it as a positive, or
    # PrimeKG lists it for the disease.
    assert _ids(ra.known_controls) == (raw["matrix_live"] | raw["tx_scored"]) & raw["known"]
    # Trained labels are the "known to MATRIX but not scored" drugs: none is also scored.
    assert not {r.drug_ec_id for r in table if r.matrix} & raw["labelled"]


def test_trained_labels_are_shown_not_read_as_absent(ra):
    labelled = [r for r in [*ra.candidates, *ra.known_controls] if r.matrix_label]
    assert len(labelled) == 66 and all(r.matrix is None for r in labelled)
    assert {r.matrix_status for r in labelled} == {"trained_label"}
    # A trained positive is a control. A trained negative stays a candidate, with its label shown.
    assert {r.matrix_label for r in ra.known_controls if r.matrix_label} == {"known_positive"}
    negatives = [r for r in ra.candidates if r.matrix_label == "known_negative"]
    assert len(negatives) == 21 and all(r.txgnn is not None for r in negatives)


def test_primekg_indications_are_split_out_of_the_head_of_txgnns_list(ra):
    # 004b: 28 of the 50 best curated TxGNN rows are PrimeKG known indications. They are controls
    # here, so the candidate view does not present a recalled training edge as a prediction.
    head_known = [r for r in ra.known_controls if r.txgnn and r.txgnn.rank_eligible <= 50]
    head_cand = [r for r in ra.candidates if r.txgnn and r.txgnn.rank_eligible <= 50]
    assert (len(head_known), len(head_cand)) == (28, 22)
    assert all("primekg:indication" in r.known_basis for r in head_known)
    assert not any(r.txgnn.known_indication for r in ra.candidates if r.txgnn)


def test_one_row_of_each_kind_traces_back_to_both_inputs(ra, sources, scores):
    rows = [
        next(r for r in ra.candidates if r.matrix and r.txgnn),
        next(r for r in ra.known_controls if r.matrix and r.txgnn),
        next(r for r in ra.candidates if r.txgnn and not r.matrix and not r.matrix_label),
        next(r for r in ra.candidates if r.matrix and not r.txgnn),
        next(r for r in ra.candidates if r.matrix_label == "known_negative"),
    ]
    for row in rows:
        trace = trace_combined_row(row, ra, sources.drugs, scores)
        assert trace.ok, (row.drug_ec_id, trace.problems)
        assert (trace.matrix is not None) == (row.matrix is not None)
        assert (trace.txgnn_file is not None) == (row.txgnn is not None)
    # The shared candidate was found in a real shard whose hash matched the manifest.
    shared = trace_combined_row(rows[0], ra, sources.drugs, scores)
    assert (
        shared.matrix.shard.endswith(".parquet")
        and shared.txgnn_file == "txgnn_MONDO_0008383.parquet"
    )


def test_a_row_altered_after_the_join_fails_its_trace_on_real_data(ra, sources, scores):
    from dataclasses import replace

    row = next(r for r in ra.candidates if r.matrix and r.txgnn)
    bent = replace(row, txgnn=replace(row.txgnn, indication=row.txgnn.indication + 0.001))
    assert not trace_combined_row(bent, ra, sources.drugs, scores).ok
    bent = replace(row, matrix=replace(row.matrix, score=row.matrix.score + 0.001))
    assert not trace_combined_row(bent, ra, sources.drugs, scores).ok


def test_the_join_counts_match_txgnn_coverage_for_every_frozen_disease(results, sources, scores):
    assert len(results) == 19
    for mondo_id, result in results.items():
        report = txgnn_coverage(sources, scores, mondo_id).coverage
        cand, known = result.coverage.candidates, result.coverage.known_controls
        assert result.status == "ok" and result.txgnn.status == "ok", mondo_id
        assert cand.both + known.both == report.n_shared, mondo_id
        assert cand.txgnn_only + known.txgnn_only == report.n_txgnn_only, mondo_id
        assert cand.matrix_only + known.matrix_only == report.n_matrix_only, mondo_id
        assert sum(result.coverage.txgnn_only_matrix_labels.values()) == (
            report.n_txgnn_only_matrix_labelled
        ), mondo_id


def test_a_disease_with_no_primekg_node_gets_the_matrix_table_and_says_so(sources, scores):
    result = combine_candidates(sources, scores, NO_NODE, top_k=None)
    assert (result.status, result.matrix.status, result.txgnn.status) == (
        "ok",
        "ok",
        "not_in_txgnn_graph",
    )
    assert result.candidates and all(r.matrix and not r.txgnn for r in result.candidates)
    assert {r.txgnn_reason for r in result.candidates} == {"not_in_txgnn_graph"}
    assert result.coverage.candidates.both == result.coverage.candidates.txgnn_only == 0


def test_a_disease_the_frozen_table_never_scored_gets_the_matrix_table_and_says_so(sources, scores):
    result = combine_candidates(sources, scores, NOT_FROZEN, top_k=None)
    assert (result.status, result.txgnn.status) == ("ok", "not_in_frozen_table")
    assert result.txgnn.evidence is None and result.txgnn.node is not None
    assert {r.txgnn_reason for r in result.candidates} == {"not_in_frozen_table"}


def test_a_disease_no_model_scores_is_not_covered(sources, scores):
    result = combine_candidates(sources, scores, IPF)
    assert (result.status, result.matrix.status, result.txgnn.status) == (
        "not_covered",
        "not_covered",
        "not_in_txgnn_graph",
    )
    assert not (result.candidates or result.known_controls or result.excluded)


def test_a_merged_node_gives_every_member_the_same_txgnn_scores(sources, scores):
    first = combine_candidates(sources, scores, PARKINSON, top_k=None)
    second = combine_candidates(sources, scores, PARKINSON_MEMBER, top_k=None)
    assert len(first.primekg_group.member_mondo_ids) == 18
    assert (first.txgnn.node.merged, first.txgnn.node.subtype_resolvable) == (True, False)

    def tx(result):
        return {r.drug_ec_id: r.txgnn.indication for r in result.candidates if r.txgnn}

    first_tx, second_tx = tx(first), tx(second)
    common = first_tx.keys() & second_tx.keys()
    assert len(common) > 1000 and all(first_tx[k] == second_tx[k] for k in common)


def test_a_disease_without_known_indications_has_the_same_table_shape_and_a_flag(results):
    rett, ra = results[RETT], results[RA]
    assert rett.txgnn.evidence.low_confidence
    assert set(rett.txgnn.evidence.low_confidence_reasons) == {
        "no_known_indications",
        "mostly_borrowed",
    }
    assert not ra.txgnn.evidence.low_confidence
    assert rett.coverage.candidates.both > 1000  # nothing in the table itself shows the weakness
    assert rett.txgnn.source.checkpoint_status == "exploratory"
    assert rett.txgnn.source.clean_temporal_comparison == "excluded"
