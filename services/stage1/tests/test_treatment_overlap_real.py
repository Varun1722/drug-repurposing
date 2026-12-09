"""007d on the real pinned snapshot: rheumatoid arthritis replays the recorded fixture exactly, and
every score is Gate A's comparator. Skipped when the pinned data is not on this machine."""

import hashlib
import json
import re
from dataclasses import replace
from pathlib import Path

import pytest

from stage1 import serve
from stage1.baselines import (
    SCORE_DECIMALS,
    PoolDrug,
    group_id,
    group_similarity,
    live_drugs,
    load_knowledge,
    rank_spans,
    ranking_pool,
    similar_disease_scores,
)
from stage1.candidates import DRUG_PARQUET, LocalSources
from stage1.crosswalk import DEFAULT_NODES
from stage1.disease_lookup import DEFAULT_PARQUET
from stage1.paths import DB, RAW
from stage1.serve import TreatmentOverlapRequest

REQUIRED = (
    DB / "matrix.duckdb",
    RAW / "matrix_manifest.json",
    RAW / "reference_manifest.json",
    DRUG_PARQUET,
    DEFAULT_PARQUET,
    DEFAULT_NODES,
)
pytestmark = pytest.mark.skipif(
    not all(path.is_file() for path in REQUIRED),
    reason="the pinned MATRIX snapshot, drug and disease lists or PrimeKG nodes are not on disk",
)

RECORDED = (
    Path(__file__).resolve().parents[3]
    / "heisenberg"
    / "tests"
    / "fixtures"
    / "treatment-overlap-ra.recorded.json"
)
RA_QUERY = "rheumatoid arthritis"


@pytest.fixture(scope="module")
def ra10() -> dict:
    return serve.run_overlap_local(TreatmentOverlapRequest(query=RA_QUERY, top_k=10))


@pytest.fixture(scope="module")
def ra100() -> dict:
    return serve.run_overlap_local(TreatmentOverlapRequest(query=RA_QUERY, top_k=100))


@pytest.fixture(scope="module")
def reference():
    """The pinned sources and knowledge, opened here, for the comparator's second code path."""
    sources = LocalSources.open_local()
    yield sources, load_knowledge(sources), live_drugs(sources.drugs)
    sources.store.close()


def canonical_sha(result: dict) -> tuple[str, int]:
    text = json.dumps(result, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    data = text.encode("utf-8")
    return hashlib.sha256(data).hexdigest(), len(data)


def overlap(query: str, top_k: int) -> dict:
    return serve.run_overlap_local(TreatmentOverlapRequest(query=query, top_k=top_k))


def trained_negatives(sources, live, members) -> dict[str, list[str]]:
    """Live drug -> the members MATRIX has a negative training label for, read from the store."""
    by_curie = {info["curie"]: ec_id for ec_id, info in live.items() if info["curie"]}
    marks = ", ".join("?" for _ in members)
    rows = sources.store.con.execute(
        "SELECT DISTINCT source, target FROM labels "
        f"WHERE NOT coalesce(is_known_positive, false) AND target IN ({marks})",
        list(members),
    ).fetchall()
    found: dict[str, set[str]] = {}
    for curie, target in rows:
        if curie in by_curie:
            found.setdefault(by_curie[curie], set()).add(target)
    return {ec_id: sorted(targets) for ec_id, targets in found.items()}


def assert_trained_negatives(result: dict, sources, live) -> None:
    """S1 against the store: every row names its members, and the universe count is exact."""
    negatives = trained_negatives(sources, live, result["group"]["member_mondo_ids"])
    for row in result["rows"]:
        assert row["trained_negative_for"] == negatives.get(row["drug_ec_id"], [])
    controls = {c["drug_ec_id"] for c in result["controls"]}
    assert result["population"]["n_trained_negative"] == len(set(negatives) - controls)


@pytest.fixture(scope="module")
def by_member(reference):
    """Known drugs per MATRIX target: the same loader with no crosswalk, so nothing is merged."""
    sources, _, _ = reference
    return load_knowledge(replace(sources, crosswalk=None)).drugs_of


def test_the_real_snapshot_recomputes_the_recorded_ra_result_exactly(ra10):
    assert RECORDED.is_file(), f"recorded fixture missing: {RECORDED}"
    recorded = json.loads(RECORDED.read_text(encoding="utf-8"))
    provenance = recorded["provenance"]
    assert provenance["request"] == {"query": RA_QUERY, "top_k": 10}
    assert canonical_sha(recorded["result"]) == (
        provenance["result_sha256"],
        provenance["result_bytes"],
    )
    assert ra10 == recorded["result"]


def test_the_snapshot_holds_the_contract_counts(ra10):
    assert ra10["status"] == "ok"
    assert ra10["snapshot"]["matrix_revision"].startswith("d6b121bf")
    assert (
        ra10["snapshot"]["matrix_last_modified"]
        == json.loads((RAW / "matrix_manifest.json").read_text(encoding="utf-8"))["last_modified"]
    )
    assert (
        ra10["snapshot"]["nodes_sha256"] == hashlib.sha256(DEFAULT_NODES.read_bytes()).hexdigest()
    )
    assert ra10["knowledge"] == {"n_pairs": 19324, "n_from_labels": 16366, "n_from_flags": 2958,
                                 "n_dropped_not_live": 8680}  # fmt: skip
    assert ra10["population"]["n_live"] == 1926
    assert ra10["population"]["n_controls"] <= 76


def test_every_ra_score_at_top_k_100_is_the_comparator_score(ra100, reference):
    sources, known, live = reference
    mondo = ra100["disease"]["mondo_id"]
    group = group_id(sources.crosswalk, mondo)
    assert ra100["group"]["group_id"] == group

    controls = sorted(known.drugs_of.get(group, frozenset()) & set(live))
    assert [c["drug_ec_id"] for c in ra100["controls"]] == controls
    universe = sorted(set(live) - set(controls))
    gate_a = {
        d: round(s, SCORE_DECIMALS)
        for d, s in similar_disease_scores(
            known, group, [PoolDrug(d, d, None, None) for d in universe]
        ).items()
    }
    supported = {d: s for d, s in gate_a.items() if s > 0}

    population = ra100["population"]
    assert population["n_live"] == len(live)
    assert population["n_controls"] == len(controls)
    assert population["n_universe"] == len(universe)
    assert population["n_supported"] == len(supported)
    assert population["n_unsupported"] == sum(s == 0 for s in gate_a.values())
    assert population["n_returned"] == min(100, len(supported)) == len(ra100["rows"])

    # The rows are the comparator's own order and spans over every supported drug.
    spans = rank_spans(supported)
    order = sorted(supported, key=lambda d: (-supported[d], d))[:100]
    assert [r["drug_ec_id"] for r in ra100["rows"]] == order
    for row in ra100["rows"]:
        assert row["score"] == supported[row["drug_ec_id"]]
        assert (row["rank"], row["rank_lo"], row["rank_hi"]) == spans[row["drug_ec_id"]]
        assert row["tied"] == (row["rank_lo"] != row["rank_hi"])


def test_ra_donors_are_the_comparator_neighbours_and_never_its_own_group(ra100, reference):
    _, known, _ = reference
    group = ra100["group"]["group_id"]
    similarity = group_similarity(known, group)
    assert ra100["n_donors"] == len(similarity)
    donors = ra100["donors"]
    assert all(d["group_id"] != group for d in donors)
    assert all(g != group for r in ra100["rows"] for g in r["donor_group_ids"])
    rank = {d["group_id"]: i for i, d in enumerate(donors)}
    assert [d["group_id"] for d in donors] == sorted(rank, key=lambda g: (-similarity[g], g))
    for d in donors:
        assert d["jaccard"] == similarity[d["group_id"]]
        assert d["n_known"] == len(known.drugs_of[d["group_id"]])
    for row in ra100["rows"]:
        carriers = known.groups_of[row["drug_ec_id"]] & set(similarity)
        assert set(row["donor_group_ids"]) == carriers  # every donor, never truncated
        assert row["donor_group_ids"] == sorted(carriers, key=lambda g: (-similarity[g], g))
    used = {g for r in ra100["rows"] for g in r["donor_group_ids"]}
    assert set(rank) == used


def test_ra_common_pool_coverage_counts_the_comparator_pool(ra100, reference):
    sources, known, live = reference
    pool = {d.ec_id for d in ranking_pool(sources, ra100["disease"]["mondo_id"], live)}
    controls = {c["drug_ec_id"] for c in ra100["controls"]}
    group = ra100["group"]["group_id"]
    scored = similar_disease_scores(
        known, group, [PoolDrug(d, d, None, None) for d in sorted(pool - controls)]
    )
    supported = {d for d, s in scored.items() if round(s, SCORE_DECIMALS) > 0}
    assert ra100["common_pool"] == {
        "n_pool": len(pool),
        "n_supported": len(supported),
        "n_unsupported": len(pool - controls) - len(supported),
        "n_controls": len(pool & controls),
    }
    for row in ra100["rows"]:
        assert row["in_common_pool"] == (row["drug_ec_id"] in pool)


def test_ra_at_top_k_100_fits_under_the_byte_cap(ra100):
    assert len(json.dumps(ra100).encode("utf-8")) <= 512 * 1024


# --- the amended wire fields (S1 trained negatives, S2 controls per member, S3 donor basis) -----


def test_ra_trained_negatives_are_ranked_and_named_cyclophosphamide_among_them(ra100, reference):
    sources, _, live = reference
    by_id = {r["drug_ec_id"]: r for r in ra100["rows"]}
    assert by_id["EC:00412"]["trained_negative_for"] == ["MONDO:0008383"]  # cyclophosphamide
    assert_trained_negatives(ra100, sources, live)
    shown = sum(bool(r["trained_negative_for"]) for r in ra100["rows"])
    assert shown <= ra100["population"]["n_trained_negative"] <= ra100["population"]["n_universe"]


def test_parkinson_disease_shows_haloperidol_as_a_trained_negative_of_its_members(reference):
    sources, _, live = reference
    result = overlap("MONDO:0005180", 20)
    assert result["disease"]["mondo_id"] == "MONDO:0005180"
    assert result["group"]["basis"] == "primekg_node"
    rows = [r for r in result["rows"] if r["drug_name"].lower() == "haloperidol"]
    assert len(rows) == 1 and rows[0]["trained_negative_for"]
    assert set(rows[0]["trained_negative_for"]) <= set(result["group"]["member_mondo_ids"])
    assert_trained_negatives(result, sources, live)


def test_depressive_disorder_controls_name_the_members_they_are_known_for(by_member):
    result = overlap("MONDO:0002050", 0)
    members = result["group"]["member_mondo_ids"]
    assert result["disease"]["mondo_id"] == "MONDO:0002050" and len(members) > 1
    expected: dict[str, list[str]] = {}
    for member in members:
        for ec_id in by_member.get(member, ()):
            expected.setdefault(ec_id, []).append(member)
    assert {c["drug_ec_id"]: c["known_for_mondo_ids"] for c in result["controls"]} == {
        ec_id: sorted(found) for ec_id, found in expected.items()
    }
    assert all(c["known_for_mondo_ids"] for c in result["controls"])
    sibling_only = [
        c for c in result["controls"] if "MONDO:0002050" not in c["known_for_mondo_ids"]
    ]
    assert sibling_only, "some controls are known only for a sibling of depressive disorder"


def test_ra_donors_carry_a_basis_that_agrees_with_their_id(ra100, reference):
    sources, _, _ = reference
    bases = set()
    for donor in ra100["donors"]:
        group = donor["group_id"]
        if sources.crosswalk.node(group) is not None:
            basis = "primekg_node"
        elif re.fullmatch(r"MONDO:\d{7}", group):
            basis = "mondo_id"
        else:
            basis = "other_vocabulary"
        assert donor["basis"] == basis, group
        if basis == "other_vocabulary":
            assert donor["name"] is None, group
        bases.add(basis)
    assert "other_vocabulary" in bases  # S3: kept as donors because the comparator keeps them
