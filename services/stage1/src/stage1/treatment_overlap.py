"""007d: known-treatment overlap, served as its own product retrieval source.

For one disease that resolves exactly, rank drugs by how much the disease's known drugs overlap
with other diseases' known drugs: Jaccard of the two known-drug sets (pinned MATRIX snapshot),
summed over the donor diseases that know each drug. This is Gate A's comparator
(`baselines.similar_disease_scores`), served with its own rank and native population, the donor
contributions behind every score, and its coverage of the common eligible pool. It is not a fused
score, not a phenotype match and not an independent confirmation: its knowledge is MATRIX's own
labels and flags. Known drugs are returned as controls, never as rows, each naming the group
members MATRIX knows it for. A MATRIX trained negative is not a known use: it stays ranked, and
its row names the members it was trained negative for.

Contract: docs/rolling-wave/heisenberg/slices/007-evidence-records.md, section 007d.
"""

import json
import math
import re
import threading
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass

from stage1 import baselines
from stage1.baselines import Knowledge, PoolDrug
from stage1.candidates import LocalSources
from stage1.disease_lookup import DiseaseMatch
from stage1.matrix_store import KNOWN_FLAGS

SOURCE = "treatment_overlap"
SCHEMA_VERSION = 1
TOP_K_MAX = 100  # Deep's 100 eligible candidates
# RA at top_k 100 is about 160 KB, each row carrying its full donor list; never truncated.
RESULT_BYTES_MAX = 512 * 1024
# The knowledge query takes about 1.7 s on this machine; past this it is interrupted.
KNOWLEDGE_QUERY_S_MAX = 30.0
DUCKDB_MEMORY_LIMIT = "1GB"  # a job peaks at about 0.7 GB RSS
DUCKDB_THREADS = 2
NO_KNOWN = "no_known_drug_for_the_disease"  # comparator's words
NO_SIMILAR = "no_similar_disease"  # comparator's words
NO_OTHER_DRUG = "no_similar_disease_knows_another_drug"
# The largest merged node in the pinned PrimeKG node.csv has 87 MONDO members; the per-member
# label query takes one parameter per member, so a group past this is refused, not queried.
GROUP_MEMBERS_MAX = 128
MONDO_ID = re.compile(r"^MONDO:\d{7}$")
SETTINGS = {
    "top_k_max": TOP_K_MAX,
    "score_decimals": baselines.SCORE_DECIMALS,
    "similarity": "jaccard",
    "donor_exclusions": ["self_group"],
    "tie_break": "score_desc_then_drug_ec_id_asc",
    "controls_basis": "matrix_snapshot_known_positives",
}


class InvariantError(Exception):
    """Our own output broke a contract rule: a bug. Raised explicitly, so `-O` cannot strip it."""


class OverCapError(Exception):
    """The result JSON is over RESULT_BYTES_MAX; it is refused, never truncated."""


class QueryTimeoutError(Exception):
    """The knowledge query was interrupted after its time limit."""


@dataclass(frozen=True)
class Donor:
    group_id: str
    n_known: int
    n_shared: int
    jaccard: float


@dataclass(frozen=True)
class OverlapRow:
    drug_ec_id: str
    score: float
    rank: int
    rank_lo: int
    rank_hi: int
    tied: bool
    in_common_pool: bool
    donor_group_ids: list[str]  # in the donors' order (jaccard desc, then group_id)


@dataclass(frozen=True)
class Population:
    n_live: int
    n_controls: int
    n_universe: int  # live minus controls
    n_supported: int  # universe drugs some donor knows (score > 0)
    n_unsupported: int
    n_returned: int


@dataclass(frozen=True)
class PoolCoverage:
    n_pool: int
    n_supported: int
    n_unsupported: int
    n_controls: int


@dataclass(frozen=True)
class OverlapRanking:
    status: str  # ok | no_evidence
    reason: str | None  # None iff ok
    controls: list[str]
    n_donors: int
    donors: list[Donor]  # only those behind returned rows
    rows: list[OverlapRow]
    population: Population
    common_pool: PoolCoverage


@dataclass(frozen=True)
class OverlapResult:
    """Fields are the wire keys of the contract's "Wire result, version 1", in order."""

    schema_version: int
    source: str
    query: str
    status: str  # ok | choose | unresolved | no_evidence
    reason: str | None
    disease: DiseaseMatch | None
    choices: list[DiseaseMatch]
    group: dict | None
    snapshot: dict
    settings: dict
    knowledge: dict
    population: dict | None  # Population's fields, then n_trained_negative
    common_pool: PoolCoverage | None
    n_donors: int | None
    donors: list[dict]
    rows: list[dict]
    controls: list[dict]


# --- the ranking (pure) -----------------------------------------------------------------------


def _check_top_k(top_k: int) -> None:
    if isinstance(top_k, bool) or not isinstance(top_k, int) or not 0 <= top_k <= TOP_K_MAX:
        raise ValueError(f"top_k must be an integer from 0 to {TOP_K_MAX}, got {top_k!r}")


def _require(ok: bool, message: str) -> None:
    if not ok:
        raise InvariantError(message)


def _scores(
    known: Knowledge, universe: set[str], similarity: dict[str, float], position: dict[str, int]
) -> tuple[dict[str, float], dict[str, list[str]]]:
    """Supported universe drugs -> rounded score, and -> the donors that carry them, in order."""
    scores: dict[str, float] = {}
    carriers: dict[str, list[str]] = {}
    for ec_id in universe:
        donors = sorted(
            (g for g in known.groups_of.get(ec_id, ()) if g in similarity),
            key=position.__getitem__,
        )
        score = round(math.fsum(similarity[g] for g in donors), baselines.SCORE_DECIMALS)
        if score > 0:
            scores[ec_id] = score
            carriers[ec_id] = donors
    return scores, carriers


def _status(
    own: frozenset[str], similarity: dict[str, float], scores: dict
) -> tuple[str, str | None]:
    if not own:
        return baselines.NO_EVIDENCE, NO_KNOWN
    if not similarity:
        return baselines.NO_EVIDENCE, NO_SIMILAR
    if not scores:
        return baselines.NO_EVIDENCE, NO_OTHER_DRUG
    return baselines.OK, None


def rank_by_overlap(
    known: Knowledge,
    target_group: str,
    live: Iterable[str],
    common_pool: Iterable[str],
    *,
    top_k: int,
) -> OverlapRanking:
    """Pure. Rank the live drugs that are not the group's known drugs by summed donor Jaccard."""
    _check_top_k(top_k)
    live_set = set(live)
    pool = list(common_pool)
    pool_set = set(pool)
    if len(pool_set) != len(pool):
        raise ValueError("common_pool lists a drug more than once")
    own = known.drugs_of.get(target_group, frozenset())
    # Knowledge holds live drugs only, so a non-live known drug means the inputs disagree.
    _require(own <= live_set, f"{len(own - live_set)} known drugs of {target_group} are not live")
    universe = live_set - own
    similarity = baselines.group_similarity(known, target_group)
    donor_order = sorted(similarity, key=lambda g: (-similarity[g], g))
    position = {g: i for i, g in enumerate(donor_order)}
    scores, carriers = _scores(known, universe, similarity, position)
    spans = baselines.rank_spans(scores)
    order = sorted(scores, key=lambda ec_id: spans[ec_id][0])
    rows = [
        OverlapRow(
            drug_ec_id=ec_id,
            score=scores[ec_id],
            rank=spans[ec_id][0],
            rank_lo=spans[ec_id][1],
            rank_hi=spans[ec_id][2],
            tied=spans[ec_id][1] != spans[ec_id][2],
            in_common_pool=ec_id in pool_set,
            donor_group_ids=carriers[ec_id],
        )
        for ec_id in order[:top_k]
    ]
    shown = {g for row in rows for g in row.donor_group_ids}
    donors = [
        Donor(g, len(known.drugs_of[g]), len(own & known.drugs_of[g]), similarity[g])
        for g in donor_order
        if g in shown
    ]
    status, reason = _status(own, similarity, scores)
    ranking = OverlapRanking(
        status=status,
        reason=reason,
        controls=sorted(own),
        n_donors=len(similarity),
        donors=donors,
        rows=rows,
        population=Population(
            n_live=len(live_set),
            n_controls=len(own),
            n_universe=len(universe),
            n_supported=len(scores),
            n_unsupported=len(universe) - len(scores),
            n_returned=len(rows),
        ),
        common_pool=PoolCoverage(
            n_pool=len(pool_set),
            n_supported=len(pool_set & scores.keys()),
            n_unsupported=len((pool_set & universe) - scores.keys()),
            n_controls=len(pool_set & own),
        ),
    )
    _check_comparator(known, target_group, universe, scores)
    _check_donors(ranking, target_group, similarity)
    _check_rows(ranking, universe, scores, order)
    _check_counts(ranking, top_k)
    return ranking


# --- invariants on our own output (InvariantError, never `assert`) ----------------------------


def _check_comparator(
    known: Knowledge, target_group: str, universe: set[str], scores: dict[str, float]
) -> None:
    """Every universe drug's score agrees with the comparator, a second code path (0 = unsupported)."""
    # The comparator reads only `ec_id` from a pool drug.
    pool = [PoolDrug(ec_id, ec_id, None, None) for ec_id in universe]
    reference = baselines.similar_disease_scores(known, target_group, pool)
    wrong = sorted(
        ec_id
        for ec_id in universe
        if round(reference[ec_id], baselines.SCORE_DECIMALS) != scores.get(ec_id, 0.0)
    )
    _require(not wrong, f"scores disagree with similar_disease_scores for {wrong[:5]}")


def _check_donors(ranking: OverlapRanking, target_group: str, similarity: dict) -> None:
    _require(target_group not in similarity, f"the self group {target_group} is a donor")
    n_self = ranking.population.n_controls
    keys = [(-d.jaccard, d.group_id) for d in ranking.donors]
    _require(keys == sorted(set(keys)), "donors are not unique in (jaccard desc, group_id) order")
    for d in ranking.donors:
        _require(d.n_shared >= 1, f"donor {d.group_id} shares no known drug")
        _require(0 < d.jaccard <= 1, f"donor {d.group_id} jaccard {d.jaccard} outside (0, 1]")
        formula = d.n_shared / (n_self + d.n_known - d.n_shared)
        _require(d.jaccard == formula, f"donor {d.group_id} jaccard is not its formula")


def _check_rows(
    ranking: OverlapRanking, universe: set[str], scores: dict[str, float], order: list[str]
) -> None:
    """Rows are universe drugs in order, ranks are positions, spans cover exactly the equal scores."""
    _require(order == sorted(scores, key=lambda e: (-scores[e], e)), "order is not score, id")
    jaccard = {d.group_id: d.jaccard for d in ranking.donors}
    position = {d.group_id: i for i, d in enumerate(ranking.donors)}
    for index, row in enumerate(ranking.rows):
        _require(row.drug_ec_id in universe, f"{row.drug_ec_id} is a control or not live")
        _require(row.rank == index + 1 and order[index] == row.drug_ec_id, "rows out of order")
        indices = [position[g] for g in row.donor_group_ids]
        _require(
            bool(indices) and indices == sorted(set(indices)),
            f"{row.drug_ec_id} donors are empty or out of the donors' order",
        )
        total = round(math.fsum(jaccard[g] for g in row.donor_group_ids), baselines.SCORE_DECIMALS)
        _require(row.score == total > 0, f"{row.drug_ec_id} score is not its donors' sum")
        tie = [p + 1 for p, ec_id in enumerate(order) if scores[ec_id] == row.score]
        _require(
            (row.rank_lo, row.rank_hi) == (tie[0], tie[-1]) and len(tie) == tie[-1] - tie[0] + 1,
            f"{row.drug_ec_id} span does not cover its tie",
        )
        _require(row.tied == (row.rank_lo != row.rank_hi), f"{row.drug_ec_id} tied flag wrong")


def _check_counts(ranking: OverlapRanking, top_k: int) -> None:
    p, pool = ranking.population, ranking.common_pool
    _require(p.n_supported + p.n_unsupported == p.n_universe, "supported + unsupported != universe")
    _require(p.n_universe + p.n_controls == p.n_live, "universe + controls != live")
    _require(p.n_returned == len(ranking.rows) == min(top_k, p.n_supported), "n_returned wrong")
    _require(len(ranking.controls) == p.n_controls, "controls != n_controls")
    _require(
        pool.n_supported + pool.n_unsupported + pool.n_controls <= pool.n_pool, "pool parts > pool"
    )
    shown = {g for row in ranking.rows for g in row.donor_group_ids}
    _require(shown == {d.group_id for d in ranking.donors}, "a donor is behind no returned row")
    _require(ranking.n_donors >= len(ranking.donors), "more donors shown than exist")
    if ranking.status == baselines.OK:
        _require(ranking.reason is None and p.n_supported > 0, "ok without a supported drug")
    else:
        _require(
            ranking.reason is not None and not ranking.rows and not ranking.donors,
            "no_evidence with a row or a donor",
        )
        _require(p.n_supported == 0, "no_evidence with a supported drug")


# --- the served result ------------------------------------------------------------------------


def _drug(ec_id: str, live: dict[str, dict]) -> dict:
    info = live[ec_id]
    return {
        "drug_ec_id": ec_id,
        "drug_name": info["name"],
        "drug_curie": info["curie"],
        "drugbank_id": info["drugbank_id"],
    }


def _row(row: OverlapRow, live: dict[str, dict], trained_negative_for: list[str]) -> dict:
    return {
        **_drug(row.drug_ec_id, live),
        "score": row.score,
        "rank": row.rank,
        "rank_lo": row.rank_lo,
        "rank_hi": row.rank_hi,
        "tied": row.tied,
        "in_common_pool": row.in_common_pool,
        "trained_negative_for": trained_negative_for,
        "donor_group_ids": row.donor_group_ids,
    }


def _donor_basis(sources: LocalSources, group_id: str) -> str:
    """MATRIX targets are not all MONDO ids; the comparator keeps the others as donors (S3)."""
    if sources.crosswalk is not None and sources.crosswalk.node(group_id) is not None:
        return "primekg_node"
    if MONDO_ID.match(group_id):
        return "mondo_id"
    return "other_vocabulary"


def _donor(sources: LocalSources, donor: Donor) -> dict:
    basis = _donor_basis(sources, donor.group_id)
    name = None
    if basis == "primekg_node":
        name = sources.crosswalk.node(donor.group_id).node_name
    elif basis == "mondo_id":
        match = sources.lookup.resolve_exact(donor.group_id).best
        if match is not None and match.mondo_id == donor.group_id:
            name = match.name
    return {
        "group_id": donor.group_id,
        "basis": basis,
        "name": name,
        "n_known": donor.n_known,
        "n_shared": donor.n_shared,
        "jaccard": donor.jaccard,
    }


def _group(sources: LocalSources, mondo_id: str) -> dict:
    node = sources.crosswalk.disease(mondo_id) if sources.crosswalk else None
    if node is not None:
        return {
            "group_id": node.node_id,
            "basis": "primekg_node",
            "member_mondo_ids": list(node.member_mondo_ids),
        }
    return {"group_id": mondo_id, "basis": "mondo_id", "member_mondo_ids": [mondo_id]}


@dataclass(frozen=True)
class MemberLabels:
    """What MATRIX holds for each member of one group, by the rules of `baselines.load_knowledge`."""

    known_for: dict[str, list[str]]  # live drug -> members it is a known positive for
    trained_negative_for: dict[str, list[str]]  # drug CURIE -> members it is trained negative for


def _member_labels(
    sources: LocalSources, members: list[str], live: dict[str, dict]
) -> MemberLabels:
    """Per-member known positives and trained negatives, read with one bounded query each."""
    if not 1 <= len(members) <= GROUP_MEMBERS_MAX:
        raise ValueError(f"a group has {len(members)} members; 1 to {GROUP_MEMBERS_MAX} allowed")
    marks = ", ".join("?" for _ in members)
    flagged = " OR ".join(f"coalesce({flag}, false)" for flag in KNOWN_FLAGS)
    con = sources.store.con
    positives = con.execute(
        f"""
        SELECT source, source_ec_id, target FROM labels
        WHERE coalesce(is_known_positive, false) AND target IN ({marks})
        UNION ALL
        SELECT source, source_ec_id, target FROM scores WHERE ({flagged}) AND target IN ({marks})
        """,
        [*members, *members],
    ).fetchall()
    negatives = con.execute(
        f"SELECT DISTINCT source, target FROM labels "
        f"WHERE NOT coalesce(is_known_positive, false) AND target IN ({marks})",
        members,
    ).fetchall()
    # The same drug mapping as load_knowledge: a label row carries only the CURIE.
    by_curie = {info["curie"]: ec for ec, info in live.items() if info["curie"]}
    known_for: dict[str, set[str]] = defaultdict(set)
    for source, source_ec_id, target in positives:
        ec_id = source_ec_id if isinstance(source_ec_id, str) else by_curie.get(source)
        if ec_id in live:
            known_for[ec_id].add(target)
    negative_for: dict[str, set[str]] = defaultdict(set)
    for source, target in negatives:
        if isinstance(source, str):
            negative_for[source].add(target)
    return MemberLabels(
        known_for={ec: sorted(m) for ec, m in known_for.items()},
        trained_negative_for={curie: sorted(m) for curie, m in negative_for.items()},
    )


def _check_members(
    ranking: OverlapRanking, members: list[str], labels: MemberLabels, n_trained_negative: int
) -> None:
    """Pair check: the per-member reading gives back exactly the self set Knowledge holds."""
    _require(
        sorted(labels.known_for) == ranking.controls,
        "the members' known drugs disagree with the group's known drugs in Knowledge",
    )
    allowed = set(members)
    for lists in (labels.known_for.values(), labels.trained_negative_for.values()):
        for found in lists:
            _require(bool(found) and set(found) <= allowed, "a label names a non-member")
    _require(0 <= n_trained_negative <= ranking.population.n_universe, "n_trained_negative")


def _unanswered(shared: dict, status: str, choices: list[DiseaseMatch]) -> OverlapResult:
    return OverlapResult(
        **shared,
        status=status,
        reason=None,
        disease=None,
        choices=choices,
        group=None,
        population=None,
        common_pool=None,
        n_donors=None,
        donors=[],
        rows=[],
        controls=[],
    )


def treatment_overlap(
    sources: LocalSources,
    known: Knowledge,
    query: str,
    *,
    top_k: int,
    nodes_sha256: str,
    matrix_last_modified: str,
    live: dict[str, dict] | None = None,
) -> OverlapResult:
    """Resolve the query to one disease, then rank by known-treatment overlap for its group."""
    _check_top_k(top_k)
    snapshot = sources.snapshot
    shared = {
        "schema_version": SCHEMA_VERSION,
        "source": SOURCE,
        "query": query,
        "snapshot": {
            "matrix_revision": snapshot.matrix_revision,
            "matrix_last_modified": matrix_last_modified,
            "drug_list_revision": snapshot.drug_list_revision,
            "disease_list_revision": snapshot.disease_list_revision,
            "nodes_sha256": nodes_sha256,
        },
        "settings": {"top_k": top_k, **SETTINGS},
        "knowledge": {
            "n_pairs": known.n_pairs,
            "n_from_labels": known.n_from_labels,
            "n_from_flags": known.n_from_flags,
            "n_dropped_not_live": known.n_dropped,
        },
    }
    resolved = sources.lookup.resolve(query)
    if resolved.status in ("ambiguous", "close"):
        # Never pick for the caller: even one close match is a guess about what they meant.
        return _unanswered(shared, "choose", resolved.matches)
    if resolved.status == "none":
        return _unanswered(shared, "unresolved", [])

    disease = resolved.best
    live = live if live is not None else baselines.live_drugs(sources.drugs)
    group = _group(sources, disease.mondo_id)
    _require(
        group["group_id"] == baselines.group_id(sources.crosswalk, disease.mondo_id),
        "group disagrees with baselines.group_id",
    )
    pool = [d.ec_id for d in baselines.ranking_pool(sources, disease.mondo_id, live)]
    ranking = rank_by_overlap(known, group["group_id"], live, pool, top_k=top_k)
    members = group["member_mondo_ids"]
    labels = _member_labels(sources, members, live)

    def negative_for(ec_id: str) -> list[str]:
        return labels.trained_negative_for.get(live[ec_id]["curie"], [])

    # A trained negative is not a known use: it stays ranked, named and counted (S1).
    controls = set(ranking.controls)
    n_trained_negative = sum(bool(negative_for(ec_id)) for ec_id in live if ec_id not in controls)
    _check_members(ranking, members, labels, n_trained_negative)
    return OverlapResult(
        **shared,
        status=ranking.status,
        reason=ranking.reason,
        disease=disease,
        choices=[],
        group=group,
        population={**asdict(ranking.population), "n_trained_negative": n_trained_negative},
        common_pool=ranking.common_pool,
        n_donors=ranking.n_donors,
        donors=[_donor(sources, d) for d in ranking.donors],
        rows=[_row(r, live, negative_for(r.drug_ec_id)) for r in ranking.rows],
        controls=[
            {**_drug(ec_id, live), "known_for_mondo_ids": labels.known_for[ec_id]}
            for ec_id in ranking.controls
        ],
    )


def to_json(result: OverlapResult) -> str:
    text = json.dumps(asdict(result))
    n_bytes = len(text.encode("utf-8"))
    if n_bytes > RESULT_BYTES_MAX:
        raise OverCapError(f"result is {n_bytes} bytes, over the {RESULT_BYTES_MAX} byte cap")
    return text


# --- the call site's resource limits ----------------------------------------------------------


def configure_duckdb(con) -> None:
    con.execute(f"SET memory_limit = '{DUCKDB_MEMORY_LIMIT}'")
    con.execute(f"SET threads = {DUCKDB_THREADS}")


def load_knowledge_bounded(sources: LocalSources, *, timeout_s: float) -> Knowledge:
    """`baselines.load_knowledge`, with its DuckDB query interrupted after `timeout_s`."""
    fired = threading.Event()

    def interrupt() -> None:
        fired.set()
        sources.store.con.interrupt()

    timer = threading.Timer(timeout_s, interrupt)
    timer.start()
    try:
        return baselines.load_knowledge(sources)
    except Exception as err:
        if fired.is_set():
            raise QueryTimeoutError(f"knowledge query interrupted after {timeout_s} s") from err
        raise
    finally:
        timer.cancel()
