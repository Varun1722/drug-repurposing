"""005b: three simple baselines for one disease, in the candidate-table format.

A baseline ranks the same drugs the MATRIX table offers for a disease: the drugs on the Every Cure
list that MATRIX scores for it and does not already flag as known (003a's candidates). That is the
one ranking pool, so every method, baseline or model, is compared on the same list of drugs.

What each baseline knows is only what the pinned MATRIX snapshot already holds as known positives
(its training labels and its indication flags), which is older than the benchmark cutoff by the
snapshot's own date. Nothing here reads a MATRIX score, a TxGNN score or a trial, so a baseline
cannot be tuned to a result it never saw. The pairs the cohort calls positives are never in that
knowledge, by the cohort's own exclusion rule.

  random           a fixed pseudo-random order for a seed. The metrics use its exact expectation.
  popularity       drugs known for the most other disease groups first.
  similar_disease  drugs known for the diseases whose known drugs overlap most with this one's
                   (Jaccard, summed over every group that shares a drug). A disease with no known
                   drug has nothing to borrow from, and the table says so.
  similar_disease_ontology
                   drugs known for the diseases one step away in PrimeKG's disease hierarchy. It
                   works for a disease with no known drug, if PrimeKG has the disease.

Ties: tied drugs share the span of ranks they occupy (`rank_lo` to `rank_hi`). The displayed `rank`
breaks a tie by drug id so a table is stable, but the metrics and the percentile use the span, so
no baseline gains from an arbitrary order. Missing is never zero: a drug a baseline knows nothing
about scores 0 and ties with the rest, and the table's `status` says `no_evidence` when every drug
ties.
"""

import argparse
import hashlib
import math
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from dataclasses import dataclass, field

import pandas as pd

from stage1.candidates import LocalSources, _eligibility
from stage1.crosswalk import PrimeKGCrosswalk

RANDOM, POPULARITY, SIMILAR, ONTOLOGY = (
    "random",
    "popularity",
    "similar_disease",
    "similar_disease_ontology",
)
# From the simplest to the one that needs the most. The comparator's tie-break reads this order.
MODELS = (RANDOM, POPULARITY, SIMILAR, ONTOLOGY)
# Scores are compared after rounding, so the order a sum was added in cannot split a tie.
SCORE_DECIMALS = 9
NO_EVIDENCE = "no_evidence"
OK = "ok"


# --- what is already known -------------------------------------------------------------------


@dataclass(frozen=True)
class Knowledge:
    """Known positives in the pinned MATRIX snapshot, by disease group and by drug."""

    drugs_of: dict[str, frozenset[str]]  # disease group id -> curated drugs known for it
    groups_of: dict[str, frozenset[str]]  # curated drug -> disease groups it is known for
    n_pairs: int  # distinct (drug, disease) pairs kept
    n_from_labels: int
    n_from_flags: int
    n_dropped: int  # known pairs whose drug is not a live curated drug (they cannot be ranked)


def group_id(crosswalk: PrimeKGCrosswalk | None, mondo_id: str) -> str:
    """The unit a split and a baseline treat as one disease: its PrimeKG node, else its own id."""
    node = crosswalk.disease(mondo_id) if crosswalk else None
    return node.node_id if node else mondo_id


def live_drugs(drugs: pd.DataFrame) -> dict[str, dict]:
    """Every drug the eligibility rule accepts, with the identity a table row carries."""
    listed = drugs.set_index("id")
    out = {}
    for ec_id in listed.index:
        eligible, _ = _eligibility(ec_id, listed)
        if eligible:
            row = listed.loc[ec_id]
            drugbank = row["drugbank_id"]
            curie = row["translator_id"]
            out[ec_id] = {
                "name": row["name"],
                "curie": None if pd.isna(curie) else curie,
                "drugbank_id": None if pd.isna(drugbank) else drugbank,
            }
    return out


def load_knowledge(sources: LocalSources) -> Knowledge:
    live = live_drugs(sources.drugs)
    by_curie = {info["curie"]: ec for ec, info in live.items() if info["curie"]}
    pairs: dict[tuple[str, str], str] = {}
    dropped = 0
    for row in sources.store.known_pairs().itertuples(index=False):
        ec_id = row.source_ec_id if isinstance(row.source_ec_id, str) else by_curie.get(row.source)
        if ec_id not in live:
            dropped += 1
            continue
        pairs.setdefault((ec_id, row.target), row.via)
    drugs_of: dict[str, set[str]] = defaultdict(set)
    groups_of: dict[str, set[str]] = defaultdict(set)
    for ec_id, mondo_id in pairs:
        group = group_id(sources.crosswalk, mondo_id)
        drugs_of[group].add(ec_id)
        groups_of[ec_id].add(group)
    via = Counter(pairs.values())
    return Knowledge(
        drugs_of={g: frozenset(v) for g, v in drugs_of.items()},
        groups_of={d: frozenset(v) for d, v in groups_of.items()},
        n_pairs=len(pairs),
        n_from_labels=via["label"],
        n_from_flags=via["flag"],
        n_dropped=dropped,
    )


# --- the ranking pool ------------------------------------------------------------------------


@dataclass(frozen=True)
class PoolDrug:
    ec_id: str
    name: str
    curie: str | None
    drugbank_id: str | None


def ranking_pool(sources: LocalSources, mondo_id: str, live: dict[str, dict]) -> list[PoolDrug]:
    """Eligible drugs MATRIX scores for the disease and does not flag as known, in id order."""
    rows = sources.store.pool_rows(mondo_id)
    return [
        PoolDrug(ec_id, live[ec_id]["name"], live[ec_id]["curie"], live[ec_id]["drugbank_id"])
        for ec_id, known in zip(rows["source_ec_id"], rows["already_known"])
        if not known and ec_id in live
    ]


# --- the scores ------------------------------------------------------------------------------


def _unit(seed: int, mondo_id: str, ec_id: str) -> float:
    digest = hashlib.sha256(f"{seed}|{mondo_id}|{ec_id}".encode()).digest()
    return int.from_bytes(digest[:8], "big") / 2**64


def random_scores(seed: int, mondo_id: str, pool: Iterable[PoolDrug]) -> dict[str, float]:
    return {d.ec_id: _unit(seed, mondo_id, d.ec_id) for d in pool}


def popularity_scores(
    known: Knowledge, target_group: str, pool: Iterable[PoolDrug]
) -> dict[str, float]:
    """Disease groups, other than this one, the drug is known for."""
    return {
        d.ec_id: float(len(known.groups_of.get(d.ec_id, frozenset()) - {target_group}))
        for d in pool
    }


def group_similarity(known: Knowledge, target_group: str) -> dict[str, float]:
    """Jaccard overlap of known drugs between this group and every group that shares one."""
    own = known.drugs_of.get(target_group, frozenset())
    shared: Counter = Counter()
    for ec_id in own:
        for group in known.groups_of.get(ec_id, ()):
            if group != target_group:
                shared[group] += 1
    return {group: n / (len(own) + len(known.drugs_of[group]) - n) for group, n in shared.items()}


def similar_disease_scores(
    known: Knowledge, target_group: str, pool: Iterable[PoolDrug]
) -> dict[str, float]:
    similarity = group_similarity(known, target_group)
    # fsum is exact whatever order the groups come in, so a score never depends on iteration.
    return {
        d.ec_id: math.fsum(
            similarity[g] for g in known.groups_of.get(d.ec_id, ()) if g in similarity
        )
        for d in pool
    }


def ontology_scores(
    known: Knowledge, neighbours: set[str], target_group: str, pool: Iterable[PoolDrug]
) -> dict[str, float]:
    """Neighbouring disease groups, one step away in the hierarchy, the drug is known for."""
    near = neighbours - {target_group}
    return {d.ec_id: float(len(known.groups_of.get(d.ec_id, frozenset()) & near)) for d in pool}


# --- ranks and tables ------------------------------------------------------------------------


def rank_spans(scores: dict[str, float]) -> dict[str, tuple[int, int, int]]:
    """Drug -> (display rank, first rank of its tie, last rank of its tie). Higher score is better."""
    rounded = {ec_id: round(score, SCORE_DECIMALS) for ec_id, score in scores.items()}
    order = sorted(rounded, key=lambda ec_id: (-rounded[ec_id], ec_id))
    spans: dict[str, tuple[int, int, int]] = {}
    start = 0
    while start < len(order):
        end = start
        while end + 1 < len(order) and rounded[order[end + 1]] == rounded[order[start]]:
            end += 1
        for position in range(start, end + 1):
            spans[order[position]] = (position + 1, start + 1, end + 1)
        start = end + 1
    return spans


def percentile(lo: int, hi: int, population: int) -> float:
    """100 for the top of a list, falling toward 0; a tie is placed at the middle of its span."""
    return round(100 * (1 - ((lo + hi) / 2 - 1) / population), 2)


@dataclass(frozen=True)
class BaselineRow:
    drug_ec_id: str
    drug_name: str
    drug_curie: str | None
    drugbank_id: str | None
    model: str
    score: float
    rank: int  # display order; a tie is broken by drug id
    rank_lo: int  # the span a tie occupies, which is what a metric reads
    rank_hi: int
    tied: bool
    percentile: float  # over the ranking pool
    support: int  # groups behind the score (popularity, similar disease, ontology); 0 for random


@dataclass(frozen=True)
class BaselineTable:
    model: str
    disease_mondo: str
    disease_name: str
    group_id: str
    status: str  # ok | no_evidence
    reason: str | None  # why there is no evidence, in code
    n_pool: int
    n_known_in_group: int  # known drugs the group has in the snapshot (the knowledge it borrows)
    n_neighbours: int  # groups the score borrowed from (0 for random and popularity)
    seed: int | None
    matrix_revision: str
    drug_list_revision: str
    rows: list[BaselineRow] = field(default_factory=list)

    @property
    def table_hash(self) -> str:
        return table_hash(self)


def table_hash(table: BaselineTable) -> str:
    head = f"{table.model}|{table.disease_mondo}|{table.n_pool}|{table.status}|{table.seed}"
    body = [
        f"{r.drug_ec_id}|{r.score:.{SCORE_DECIMALS}f}|{r.rank_lo}|{r.rank_hi}"
        for r in sorted(table.rows, key=lambda r: r.drug_ec_id)
    ]
    return hashlib.sha256("\n".join([head, *body]).encode()).hexdigest()


def models_hash(tables: Iterable[BaselineTable]) -> str:
    """One hash for a set of tables, whatever order they were built in."""
    lines = sorted(f"{t.model}|{t.disease_mondo}|{t.table_hash}" for t in tables)
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()


def _table(
    model: str,
    sources: LocalSources,
    mondo_id: str,
    pool: list[PoolDrug],
    scores: dict[str, float],
    support: dict[str, int],
    *,
    group: str,
    reason: str | None,
    n_known: int,
    n_neighbours: int,
    seed: int | None,
) -> BaselineTable:
    spans = rank_spans(scores)
    distinct = {round(s, SCORE_DECIMALS) for s in scores.values()}
    no_evidence = reason is not None and len(distinct) <= 1
    name = sources.lookup.resolve(mondo_id).best
    rows = [
        BaselineRow(
            drug_ec_id=d.ec_id,
            drug_name=d.name,
            drug_curie=d.curie,
            drugbank_id=d.drugbank_id,
            model=model,
            score=round(scores[d.ec_id], SCORE_DECIMALS),
            rank=spans[d.ec_id][0],
            rank_lo=spans[d.ec_id][1],
            rank_hi=spans[d.ec_id][2],
            tied=spans[d.ec_id][1] != spans[d.ec_id][2],
            percentile=percentile(spans[d.ec_id][1], spans[d.ec_id][2], len(pool)),
            support=support.get(d.ec_id, 0),
        )
        for d in sorted(pool, key=lambda d: spans[d.ec_id][0])
    ]
    return BaselineTable(
        model=model,
        disease_mondo=mondo_id,
        disease_name=name.name if name and name.mondo_id == mondo_id else mondo_id,
        group_id=group,
        status=NO_EVIDENCE if no_evidence else OK,
        reason=reason if no_evidence else None,
        n_pool=len(pool),
        n_known_in_group=n_known,
        n_neighbours=n_neighbours,
        seed=seed,
        matrix_revision=sources.snapshot.matrix_revision,
        drug_list_revision=sources.snapshot.drug_list_revision,
        rows=rows,
    )


def baseline_tables(
    sources: LocalSources,
    known: Knowledge,
    mondo_id: str,
    *,
    seed: int,
    neighbours: Callable[[str], set[str]],
    live: dict[str, dict] | None = None,
    models: tuple[str, ...] = MODELS,
) -> list[BaselineTable]:
    """The requested baselines for one disease, over its one ranking pool."""
    unknown = set(models) - set(MODELS)
    if unknown:
        raise ValueError(f"unknown baseline {sorted(unknown)}; choose from {list(MODELS)}")
    live = live if live is not None else live_drugs(sources.drugs)
    pool = ranking_pool(sources, mondo_id, live)
    group = group_id(sources.crosswalk, mondo_id)
    n_known = len(known.drugs_of.get(group, ()))
    common = {"group": group, "n_known": n_known}
    out = []
    for model in models:
        if model == RANDOM:
            out.append(
                _table(
                    model, sources, mondo_id, pool, random_scores(seed, mondo_id, pool), {},
                    reason=None, n_neighbours=0, seed=seed, **common,
                )
            )  # fmt: skip
        elif model == POPULARITY:
            scores = popularity_scores(known, group, pool)
            out.append(
                _table(
                    model, sources, mondo_id, pool, scores,
                    {k: int(v) for k, v in scores.items()},
                    reason="no_drug_is_known_elsewhere", n_neighbours=0, seed=None, **common,
                )
            )  # fmt: skip
        elif model == SIMILAR:
            similarity = group_similarity(known, group)
            scores = similar_disease_scores(known, group, pool)
            support = {
                d.ec_id: sum(g in similarity for g in known.groups_of.get(d.ec_id, ()))
                for d in pool
            }
            if n_known == 0:
                reason = "no_known_drug_for_the_disease"
            elif not similarity:
                reason = "no_similar_disease"
            else:
                reason = "no_similar_disease_knows_a_pool_drug"
            out.append(
                _table(
                    model, sources, mondo_id, pool, scores, support,
                    reason=reason, n_neighbours=len(similarity), seed=None, **common,
                )
            )  # fmt: skip
        else:
            near = neighbours(group)
            scores = ontology_scores(known, near, group, pool)
            out.append(
                _table(
                    model, sources, mondo_id, pool, scores,
                    {k: int(v) for k, v in scores.items()},
                    reason="no_ontology_neighbour_with_a_known_drug",
                    n_neighbours=len(near - {group}), seed=None, **common,
                )
            )  # fmt: skip
    return out


def tables_to_frame(tables: Iterable[BaselineTable]) -> pd.DataFrame:
    """One row per (model, disease, drug), for saving and for the metrics."""
    records = []
    for t in tables:
        for r in t.rows:
            records.append(
                {
                    "model": t.model,
                    "disease_mondo": t.disease_mondo,
                    "group_id": t.group_id,
                    "status": t.status,
                    "n_pool": t.n_pool,
                    "drug_ec_id": r.drug_ec_id,
                    "drug_name": r.drug_name,
                    "score": r.score,
                    "rank": r.rank,
                    "rank_lo": r.rank_lo,
                    "rank_hi": r.rank_hi,
                    "percentile": r.percentile,
                    "support": r.support,
                }
            )
    return pd.DataFrame(records)


def main(argv: list[str] | None = None) -> None:
    from stage1.cohort import PrimeKGDrugDisease

    parser = argparse.ArgumentParser(description="The three baselines for one disease (005b).")
    parser.add_argument("query", help="disease name, synonym or MONDO id")
    parser.add_argument("--seed", type=int, default=20261203)
    parser.add_argument("--top", type=int, default=5)
    args = parser.parse_args(argv)

    sources = LocalSources.open_local()
    resolved = sources.lookup.resolve(args.query)
    if resolved.status not in ("exact",) or len(resolved.matches) != 1:
        for match in resolved.matches:
            print(f"  choose? {match.mondo_id}  {match.name}  ({match.match_type})")
        raise SystemExit(f"{args.query!r} did not resolve to one disease")
    disease = resolved.best
    edges = PrimeKGDrugDisease.from_kg_csv()
    known = load_knowledge(sources)
    print(
        f"{disease.mondo_id}  {disease.name}\n"
        f"knowledge: {known.n_pairs} known pairs "
        f"({known.n_from_labels} labels, {known.n_from_flags} flags), snapshot "
        f"{sources.snapshot.matrix_revision[:10]}"
    )
    for table in baseline_tables(
        sources, known, disease.mondo_id, seed=args.seed, neighbours=edges.neighbours
    ):
        print(
            f"\n{table.model}: {table.status}"
            + (f" ({table.reason})" if table.reason else "")
            + f", pool {table.n_pool}, known in group {table.n_known_in_group}, "
            f"neighbours {table.n_neighbours}"
        )
        for row in table.rows[: args.top]:
            span = f"{row.rank_lo}-{row.rank_hi}" if row.tied else str(row.rank)
            print(f"  #{span:<11} {row.score:<14.6g} {row.drug_ec_id}  {row.drug_name}")


if __name__ == "__main__":
    main()
