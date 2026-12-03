"""005b baselines: hand-computed scores, tie spans, the one ranking pool, and what they may read."""

import math
from collections import defaultdict
from dataclasses import replace

import pytest
from test_candidates import ALZ, IPF, MASH, RA, world  # noqa: F401  (world is a fixture)

from stage1.baselines import (
    MODELS,
    ONTOLOGY,
    POPULARITY,
    RANDOM,
    SIMILAR,
    Knowledge,
    PoolDrug,
    baseline_tables,
    group_similarity,
    live_drugs,
    load_knowledge,
    models_hash,
    ontology_scores,
    percentile,
    popularity_scores,
    random_scores,
    rank_spans,
    ranking_pool,
    similar_disease_scores,
    tables_to_frame,
)


def knowledge(by_group: dict[str, set[str]]) -> Knowledge:
    groups_of: dict[str, set[str]] = defaultdict(set)
    for group, drugs in by_group.items():
        for drug in drugs:
            groups_of[drug].add(group)
    return Knowledge(
        drugs_of={g: frozenset(v) for g, v in by_group.items()},
        groups_of={d: frozenset(v) for d, v in groups_of.items()},
        n_pairs=sum(len(v) for v in by_group.values()),
        n_from_labels=0,
        n_from_flags=0,
        n_dropped=0,
    )


def pool(*ids):
    return [PoolDrug(i, i, None, None) for i in ids]


# T is the target. Its known drugs are A and B. S1 shares A, S2 shares B, S3 shares nothing.
KNOWN = knowledge({"T": {"A", "B"}, "S1": {"A", "C"}, "S2": {"B", "C", "D"}, "S3": {"E"}})
POOL = pool("A", "B", "C", "D", "E", "F")


# --- ranks and ties --------------------------------------------------------------------------


def test_tied_drugs_share_a_span_and_the_display_rank_breaks_the_tie_by_id():
    spans = rank_spans({"X": 2.0, "B": 1.0, "A": 1.0, "C": 1.0, "Z": 0.0})
    assert spans["X"] == (1, 1, 1)
    assert [spans[d] for d in "ABC"] == [(2, 2, 4), (3, 2, 4), (4, 2, 4)]
    assert spans["Z"] == (5, 5, 5)


def test_a_sum_that_differs_in_the_last_bits_is_still_a_tie():
    assert rank_spans({"a": 0.1 + 0.2, "b": 0.3})["a"][1:] == (1, 2)


def test_percentile_is_100_at_the_top_and_places_a_tie_in_the_middle_of_its_span():
    assert percentile(1, 1, 10) == 100.0
    assert percentile(10, 10, 10) == 10.0
    assert percentile(1, 10, 10) == 55.0  # everything tied sits at the middle


# --- the scores, by hand ---------------------------------------------------------------------


def test_popularity_counts_other_disease_groups_not_the_target_own():
    scores = popularity_scores(KNOWN, "T", POOL)
    assert scores == {"A": 1.0, "B": 1.0, "C": 2.0, "D": 1.0, "E": 1.0, "F": 0.0}


def test_popularity_counts_a_merged_group_once():
    # Three MONDO ids folded into one PrimeKG node arrive here as one group.
    scores = popularity_scores(knowledge({"T": {"A"}, "M": {"A", "B"}}), "T", pool("A", "B"))
    assert scores == {"A": 1.0, "B": 1.0}


def test_similar_disease_weights_by_jaccard_overlap_of_known_drugs():
    similarity = group_similarity(KNOWN, "T")
    assert similarity == {"S1": pytest.approx(1 / 3), "S2": pytest.approx(1 / 4)}
    scores = similar_disease_scores(KNOWN, "T", POOL)
    assert scores["C"] == pytest.approx(1 / 3 + 1 / 4)
    assert scores["A"] == pytest.approx(1 / 3)
    assert scores["B"] == scores["D"] == pytest.approx(1 / 4)
    assert scores["E"] == scores["F"] == 0.0


def test_similar_disease_does_not_depend_on_the_order_groups_are_met():
    # fsum is exact, so the same set of groups in another order gives the very same number.
    drugs = {f"G{i}": {"T0", f"x{i}"} for i in range(40)}
    one = knowledge({"T": {"T0"}, **drugs})
    two = knowledge({"T": {"T0"}, **dict(reversed(list(drugs.items())))})
    assert similar_disease_scores(one, "T", pool("T0")) == similar_disease_scores(
        two, "T", pool("T0")
    )


def test_ontology_counts_neighbouring_groups_and_never_the_target():
    scores = ontology_scores(KNOWN, {"S2", "S3", "T"}, "T", POOL)
    assert scores == {"A": 0.0, "B": 1.0, "C": 1.0, "D": 1.0, "E": 1.0, "F": 0.0}


def test_random_is_fixed_by_its_seed_the_disease_and_the_drug_not_by_pool_order():
    a = random_scores(1, "MONDO:1", POOL)
    assert a == random_scores(1, "MONDO:1", list(reversed(POOL)))
    assert a != random_scores(2, "MONDO:1", POOL)
    assert a != random_scores(1, "MONDO:2", POOL)
    assert all(0.0 <= v < 1.0 for v in a.values())


def test_random_is_uniform_over_the_pool():
    # One drug of ten lands in the top three about three times in ten, over many seeds.
    hits = sum(
        rank_spans(random_scores(seed, "MONDO:1", pool(*"abcdefghij")))["a"][0] <= 3
        for seed in range(3000)
    )
    assert abs(hits / 3000 - 0.3) < 0.03


# --- tables ----------------------------------------------------------------------------------


def tables(world, **kwargs):
    sources, _, _ = world
    known = load_knowledge(sources)
    return (
        sources,
        known,
        baseline_tables(sources, known, RA, seed=7, neighbours=lambda group: {"3_30"}, **kwargs),
    )


def test_knowledge_is_the_snapshot_known_positives_by_label_and_flag(world):
    sources, _, _ = world
    known = load_knowledge(sources)
    # RA's flagged drug 1, RA's labelled drug 2 (named through the drug list), IPF's labelled drug 1.
    assert known.n_pairs == 3 and known.n_from_labels == 2 and known.n_from_flags == 1
    assert known.drugs_of == {"1": frozenset({"EC:1", "EC:2"}), IPF: frozenset({"EC:1"})}
    assert known.groups_of["EC:1"] == frozenset(
        {"1", IPF}
    )  # a disease with no node is its own group
    assert known.n_dropped == 0


def test_the_pool_is_eligible_unflagged_scored_drugs_and_reads_no_score(world):
    sources, _, _ = world
    live = live_drugs(sources.drugs)
    assert [d.ec_id for d in ranking_pool(sources, RA, live)] == ["EC:2", "EC:3", "EC:4"]
    # Drug 1 is flagged known, drug 5 is deleted, drug 6 is not on the list: none can be ranked.
    assert list(sources.store.pool_rows(RA).columns) == ["source_ec_id", "already_known"]


def test_every_baseline_ranks_the_same_pool_and_says_when_it_has_no_evidence(world):
    _, _, built = tables(world)
    by_model = {t.model: t for t in built}
    assert set(by_model) == set(MODELS)
    assert {tuple(sorted(r.drug_ec_id for r in t.rows)) for t in built} == {
        ("EC:2", "EC:3", "EC:4")
    }
    assert by_model[RANDOM].status == "ok" and by_model[RANDOM].seed == 7
    # Nothing here is known for any other disease, so these have nothing to borrow.
    assert by_model[POPULARITY].status == "no_evidence"
    assert by_model[POPULARITY].reason == "no_drug_is_known_elsewhere"
    # IPF shares RA's known drug 1, so RA has a similar disease, but it knows no drug in the pool.
    assert by_model[SIMILAR].status == "no_evidence" and by_model[SIMILAR].n_neighbours == 1
    assert by_model[SIMILAR].reason == "no_similar_disease_knows_a_pool_drug"
    assert by_model[ONTOLOGY].status == "no_evidence"
    # Everything tied: one span covering the whole pool, at the middle percentile.
    row = by_model[POPULARITY].rows[0]
    assert (row.rank_lo, row.rank_hi, row.tied) == (1, 3, True) and row.percentile == 66.67


def test_a_disease_with_no_known_drug_is_a_cold_start_for_similar_disease(world):
    sources, _, _ = world
    empty = Knowledge({}, {}, 0, 0, 0, 0)
    table = baseline_tables(
        sources, empty, RA, seed=1, neighbours=lambda g: set(), models=(SIMILAR,)
    )[0]
    assert table.status == "no_evidence" and table.reason == "no_known_drug_for_the_disease"


def test_a_table_hash_follows_the_seed_and_the_content_not_the_build_order(world):
    sources, known, built = tables(world)
    again = baseline_tables(
        sources, known, RA, seed=7, neighbours=lambda g: {"3_30"}, models=tuple(reversed(MODELS))
    )
    assert models_hash(built) == models_hash(again)
    other = baseline_tables(sources, known, RA, seed=8, neighbours=lambda g: {"3_30"})
    by = {t.model: t.table_hash for t in built}
    assert {t.model: t.table_hash for t in other}[RANDOM] != by[RANDOM]
    assert {t.model: t.table_hash for t in other}[POPULARITY] == by[POPULARITY]


def test_an_unknown_baseline_is_refused(world):
    sources, known, _ = tables(world)
    with pytest.raises(ValueError, match="unknown baseline"):
        baseline_tables(sources, known, RA, seed=1, neighbours=lambda g: set(), models=("magic",))


def test_the_candidate_table_format_carries_identity_rank_span_and_percentile(world):
    _, _, built = tables(world)
    frame = tables_to_frame(built)
    assert {"model", "disease_mondo", "drug_ec_id", "drug_name", "rank", "rank_lo", "rank_hi",
            "percentile", "score", "n_pool"} <= set(frame.columns)  # fmt: skip
    one = next(r for t in built if t.model == RANDOM for r in t.rows if r.rank == 1)
    assert one.drug_name and one.drugbank_id and one.percentile == 100.0 and not one.tied


def test_a_disease_matrix_does_not_score_has_an_empty_pool_and_no_error(world):
    sources, known, _ = tables(world)
    out = baseline_tables(sources, known, IPF, seed=1, neighbours=lambda g: set())
    assert all(t.n_pool == 0 and t.rows == [] for t in out)


def test_a_known_pair_outside_the_live_list_is_dropped_and_counted(world):
    sources, _, _ = world
    drugs = sources.drugs.copy()
    drugs.loc[drugs["id"] == "EC:2", "deleted"] = True  # the labelled drug is now deleted
    known = load_knowledge(replace(sources, drugs=drugs))
    assert known.n_dropped == 1 and "EC:2" not in known.groups_of
    assert not math.isnan(known.n_pairs)
