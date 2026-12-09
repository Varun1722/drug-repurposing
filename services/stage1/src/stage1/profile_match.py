"""007c: compare one masked public profile with the diseases of the pinned HPO annotation universe.

Pure: no files, network or DuckDB. The rank is Gate B v2's baseline arm verbatim (Resnik
best-match average, symmetric, over the observed findings only; information content over the
annotation-universe diseases). Absent findings never enter the score: they appear only as card
contradictions. The matcher never names an identity; a researcher does (`outcome` is
`analogues` or `abstain`).

Contract: docs/rolling-wave/heisenberg/slices/007-evidence-records.md, section 007c.
"""

import copy
import csv
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import NamedTuple

FEATURES_MAX = 300  # development maximum 187; above is refused, never truncated
CARDS_MAX = 10
DONOR_DRUGS_MAX = 20  # listed per card; the rest counted in n_total
BORROWED_MAX = 5  # Gate B's borrowed-drug slots per decision
SCORE_DECIMALS = 9
ONTOLOGY_TERMS_MAX = 50_000  # hp.json v2026-09-01 has 20,482 HP classes
UNIVERSE_DISEASES_MAX = 20_000  # the pinned universe has 8,463
UNIVERSE_ROWS_MAX = 500_000  # the pinned universe has 149,069
DISEASE_TERMS_MAX = 1_000  # the largest pinned disease has 227 distinct terms

SETTINGS = {
    "similarity": "resnik_bma_symmetric_observed_only",
    "ic_basis": "annotation_universe_diseases",
    "mica_tie_break": "more_ancestors_then_lowest_id",
    "score_decimals": SCORE_DECIMALS,
    "tie_break": "score_desc_then_omim_id_asc",
    "identity_rule": "never_named_by_matcher",
    "cards_max": CARDS_MAX,
    "features_max": FEATURES_MAX,
    "donor_drugs_max": DONOR_DRUGS_MAX,
    "borrowed_max": BORROWED_MAX,
}

PHENOTYPIC_ABNORMALITY = "HP:0000118"
HP_IRI = re.compile(r"http://purl\.obolibrary\.org/obo/HP_(\d{7})")
ZERO_FREQUENCY = re.compile(r"0/\d+")  # zero of n patients
DROP_REASONS = ("not_omim", "not_aspect_p", "not_qualifier", "zero_frequency")
ROW_FIELDS = ("database_id", "disease_name", "qualifier", "hpo_id", "reference", "evidence")
ROW_FIELDS += ("onset", "frequency", "aspect")


class ProfileError(ValueError):
    """Outside data refused: `kind` is `over_cap` or `invalid`."""

    def __init__(self, kind: str, message: str):
        if kind not in ("over_cap", "invalid"):
            raise ValueError(f"unknown ProfileError kind {kind!r}")
        super().__init__(message)
        self.kind = kind


class InvariantError(Exception):
    """Our own output broke a rule; raised, never `assert`, so `python -O` keeps it."""


@dataclass(frozen=True)
class Ontology:
    names: dict[str, str]  # every HP class, deprecated included
    deprecated: frozenset[str]
    ancestors: dict[str, frozenset[str]]  # each term is its own ancestor
    systems: tuple[str, ...]  # the children of Phenotypic abnormality, in id order


class Row(NamedTuple):
    """One annotation row's verbatim fields, "" where empty."""

    database_id: str
    disease_name: str
    hpo_id: str
    reference: str
    evidence: str
    onset: str
    frequency: str


@dataclass(frozen=True)
class Disease:
    name: str
    rows: dict[str, Row]  # term -> its evidence row (the first in file order)
    n_rows: int
    names: tuple[str, ...] = ()  # every distinct disease_name of its rows, in file order


@dataclass(frozen=True)
class Universe:
    diseases: dict[str, Disease]
    dropped_rows: dict[str, int]
    n_withheld: int = 0
    n_rows: int = field(init=False)

    def __post_init__(self) -> None:
        object.__setattr__(self, "n_rows", sum(d.n_rows for d in self.diseases.values()))


# --- loading -----------------------------------------------------------------------------------


def _hp_id(iri) -> str | None:
    match = HP_IRI.fullmatch(iri) if isinstance(iri, str) else None
    return f"HP:{match.group(1)}" if match else None


def _classes(graph: dict) -> tuple[dict[str, str], set[str]]:
    names: dict[str, str] = {}
    deprecated: set[str] = set()
    for node in graph.get("nodes", []):
        term = _hp_id(node.get("id"))
        if term is None or node.get("type") != "CLASS":
            continue
        if len(names) == ONTOLOGY_TERMS_MAX:
            raise ProfileError("over_cap", f"ontology_terms: over {ONTOLOGY_TERMS_MAX} HP classes")
        if not isinstance(node.get("lbl"), str):
            raise ProfileError("invalid", f"ontology: {term} has no label")
        names[term] = node["lbl"]
        if node.get("meta", {}).get("deprecated") is True:
            deprecated.add(term)
    return names, deprecated


def _parents(graph: dict, names: dict[str, str]) -> dict[str, list[str]]:
    parents: dict[str, list[str]] = {term: [] for term in names}
    for edge in graph.get("edges", []):
        sub, obj = _hp_id(edge.get("sub")), _hp_id(edge.get("obj"))
        if edge.get("pred") != "is_a" or sub is None or obj is None:
            continue
        if sub not in names or obj not in names:
            raise ProfileError("invalid", f"ontology: is_a edge {sub} -> {obj} names no class")
        parents[sub].append(obj)
    return parents


def _closure(term: str, parents: dict[str, list[str]]) -> frozenset[str]:
    """The term and every ancestor: an explicit stack, so depth never meets a recursion limit."""
    seen = {term}
    stack = [term]
    while stack:
        for parent in parents[stack.pop()]:
            if parent not in seen:
                seen.add(parent)
                stack.append(parent)
    return frozenset(seen)


def load_ontology(obographs: dict) -> Ontology:
    graphs = obographs.get("graphs") if isinstance(obographs, dict) else None
    if not isinstance(graphs, list) or len(graphs) != 1:
        raise ProfileError("invalid", "ontology: expected one obographs graph")
    names, deprecated = _classes(graphs[0])
    if PHENOTYPIC_ABNORMALITY not in names:
        raise ProfileError("invalid", f"ontology: no {PHENOTYPIC_ABNORMALITY}")
    parents = _parents(graphs[0], names)
    systems = sorted(term for term, ups in parents.items() if PHENOTYPIC_ABNORMALITY in ups)
    return Ontology(
        names=names,
        deprecated=frozenset(deprecated),
        ancestors={term: _closure(term, parents) for term in names},
        systems=tuple(systems),
    )


def _drop_reason(row: dict) -> str | None:
    """The first test a row fails, in the contract's order."""
    if not row["database_id"].startswith("OMIM:"):
        return "not_omim"
    if row["aspect"] != "P":
        return "not_aspect_p"
    if row["qualifier"] == "NOT":
        return "not_qualifier"
    if ZERO_FREQUENCY.fullmatch(row["frequency"]):
        return "zero_frequency"
    return None


def _kept_row(row: dict, ontology: Ontology) -> Row:
    term = row["hpo_id"]
    if term not in ontology.names:
        raise ProfileError("invalid", f"annotation: {term} of {row['database_id']} not in hp.json")
    if term in ontology.deprecated:
        raise ProfileError("invalid", f"annotation: {term} of {row['database_id']} is obsolete")
    return Row(*(row[key] for key in Row._fields))


def load_universe(lines: Iterable[str], ontology: Ontology) -> Universe:
    """Gate B v2's annotation universe, read as `gate_b_freeze.annotation_universe` reads it."""
    reader = csv.DictReader(
        (line for line in lines if not line.startswith("#")), delimiter="\t", quoting=csv.QUOTE_NONE
    )
    if not set(ROW_FIELDS) <= set(reader.fieldnames or ()):
        raise ProfileError("invalid", f"annotation: phenotype.hpoa lacks columns {ROW_FIELDS}")
    dropped = dict.fromkeys(DROP_REASONS, 0)
    names: dict[str, list[str]] = {}  # every distinct disease_name, in file order
    rows: dict[str, dict[str, Row]] = {}
    counts: dict[str, int] = {}
    n_kept = 0
    for raw in reader:  # bounded by UNIVERSE_ROWS_MAX kept rows below
        row = {key: raw.get(key) or "" for key in ROW_FIELDS}
        reason = _drop_reason(row)
        if reason is not None:
            dropped[reason] += 1
            continue
        n_kept += 1
        if n_kept > UNIVERSE_ROWS_MAX:
            raise ProfileError("over_cap", f"universe_rows: over {UNIVERSE_ROWS_MAX} rows")
        disease = row["database_id"]
        if disease not in names:
            if len(names) == UNIVERSE_DISEASES_MAX:
                raise ProfileError(
                    "over_cap", f"universe_diseases: over {UNIVERSE_DISEASES_MAX} diseases"
                )
            names[disease], rows[disease], counts[disease] = [], {}, 0
        if row["disease_name"] not in names[disease]:
            names[disease].append(row["disease_name"])
        counts[disease] += 1
        terms = rows[disease]
        if row["hpo_id"] not in terms:
            if len(terms) == DISEASE_TERMS_MAX:
                raise ProfileError("over_cap", f"disease_terms: {disease} over {DISEASE_TERMS_MAX}")
            terms[row["hpo_id"]] = _kept_row(row, ontology)
    # A disease's name is its first row's; OMIM:168500's rows carry two (pinned file), and the
    # family-withheld check needs every one.
    diseases = {
        key: Disease(names[key][0], rows[key], counts[key], tuple(names[key])) for key in names
    }
    return Universe(diseases=diseases, dropped_rows=dropped)


def withhold(universe: Universe, disease_ids: Iterable[str]) -> Universe:
    ids = set(disease_ids)
    kept = {key: disease for key, disease in universe.diseases.items() if key not in ids}
    return Universe(
        diseases=kept,
        dropped_rows=dict(universe.dropped_rows),
        n_withheld=universe.n_withheld + len(universe.diseases) - len(kept),
    )


# --- the profile ------------------------------------------------------------------------------


def _unmatched_reason(term, ontology: Ontology) -> str | None:
    if term is None:
        return "no_term_id"
    if term not in ontology.names:
        return "not_in_ontology"
    if term in ontology.deprecated:
        return "obsolete"
    if PHENOTYPIC_ABNORMALITY not in ontology.ancestors[term]:
        return "not_phenotypic_abnormality"
    return None


def _features(view) -> list[dict]:
    features = view.get("phenotypicFeatures") if isinstance(view, dict) else None
    if not isinstance(features, list) or not isinstance(view.get("subject"), dict):
        raise ProfileError("invalid", "view: no phenotypicFeatures list or subject")
    if len(features) > FEATURES_MAX:
        raise ProfileError("over_cap", f"features: {len(features)} over {FEATURES_MAX}")
    for index, feature in enumerate(features):
        if not isinstance(feature, dict) or not isinstance(feature.get("type", {}), dict):
            raise ProfileError("invalid", f"view: feature {index} is not a feature")
        term = feature.get("type", {}).get("id")
        if term is not None and not isinstance(term, str):
            raise ProfileError("invalid", f"view: feature {index} has a non-string term id")
    return features


@dataclass
class Profile:
    findings: list[dict]  # matched, in view order
    unmatched: list[dict]
    observed: dict[str, int]  # distinct observed term -> its first finding index
    absent: dict[str, int]  # distinct absent term -> its first finding index
    by_index: dict[int, dict]


def _profile(features: list[dict], ontology: Ontology, ic: dict[str, float]) -> Profile:
    profile = Profile([], [], {}, {}, {})
    for index, feature in enumerate(features):
        term = feature.get("type", {}).get("id")
        excluded = feature.get("excluded") is True
        reason = _unmatched_reason(term, ontology)
        if reason is not None:
            entry = {"index": index, "hpo_id": term, "excluded": excluded, "reason": reason}
            profile.unmatched.append(entry)
            continue
        finding = {
            "label": "observed",
            "index": index,
            "hpo_id": term,
            "term": ontology.names[term],
            "excluded": excluded,
            "ic": _round(ic[term]),
        }
        if "onset" in feature:
            finding["onset"] = copy.deepcopy(feature["onset"])
        profile.findings.append(finding)
        profile.by_index[index] = finding
        (profile.absent if excluded else profile.observed).setdefault(term, index)
    return profile


def _conflicts(profile: Profile, ontology: Ontology) -> list[dict]:
    observed = [f for f in profile.findings if not f["excluded"]]
    absent = [f for f in profile.findings if f["excluded"]]
    return [
        {"observed_index": o["index"], "absent_index": a["index"]}
        for o in observed
        for a in absent
        if a["hpo_id"] in ontology.ancestors[o["hpo_id"]]
    ]


def _not_assessed(profile: Profile, ontology: Ontology) -> list[dict]:
    matched = [ontology.ancestors[f["hpo_id"]] for f in profile.findings]
    return [
        {"hpo_id": system, "term": ontology.names[system]}
        for system in ontology.systems
        if not any(system in closure for closure in matched)
    ]


# --- information content and similarity -------------------------------------------------------


def _round(value: float) -> float:
    return round(value, SCORE_DECIMALS)


def _information_content(ontology: Ontology, universe: Universe) -> dict[str, float]:
    """IC(t) = -ln(n(t)/N) over the universe diseases; n(t) = 0 gives ln N."""
    n_diseases = len(universe.diseases)
    if n_diseases == 0:
        raise ProfileError("invalid", "universe: no diseases")
    counts = dict.fromkeys(ontology.names, 0)
    for disease in universe.diseases.values():
        for term in _disease_closure(disease, ontology):
            counts[term] += 1
    # -log keeps the sign of zero that the hand computation writes for n(t) = N (-0.0).
    return {
        term: -math.log(n / n_diseases) if n else math.log(n_diseases) for term, n in counts.items()
    }


def _disease_closure(disease: Disease, ontology: Ontology) -> set[str]:
    out: set[str] = set()
    for term in disease.rows:
        out |= ontology.ancestors[term]
    return out


class Mica(NamedTuple):
    term: str
    ic: float


class Similarity:
    """MICA lookups for a fixed set of profile terms, cached per (profile term, disease term)."""

    def __init__(self, terms: Iterable[str], ontology: Ontology, ic: dict[str, float]):
        self._ontology, self._ic = ontology, ic
        # Highest IC first; ties: more ancestors (more specific), then lowest id.
        self._order = {
            t: sorted(ontology.ancestors[t], key=lambda a: (-ic[a], -len(ontology.ancestors[a]), a))
            for t in terms
        }
        self._cache: dict[tuple[str, str], Mica] = {}  # profile terms x universe terms

    def mica(self, t: str, u: str) -> Mica:
        key = (t, u)
        found = self._cache.get(key)
        if found is None:
            ancestors = self._ontology.ancestors[u]
            term = next((a for a in self._order[t] if a in ancestors), None)
            if term is None:
                raise ProfileError("invalid", f"ontology: {t} and {u} share no ancestor")
            found = self._cache[key] = Mica(term, self._ic[term])
        return found

    def best_ic(self, t: str, terms: Iterable[str]) -> float:
        return max(self.mica(t, u).ic for u in terms)

    def best(self, t: str, terms: list[str]) -> tuple[float, str]:
        """Best-match IC of t over `terms` (sorted), and the lowest-id term attaining it."""
        found_ic, found_u = -math.inf, ""
        for u in terms:
            value = self.mica(t, u).ic
            if value > found_ic:
                found_ic, found_u = value, u
        return found_ic, found_u


def _scores(similarity: Similarity, observed: list[str], disease: Disease) -> tuple[float, float]:
    terms = list(disease.rows)
    # sum() starts at int 0, so a sum of -0.0 terms is 0.0, as the hand computation writes it.
    to_disease = sum(similarity.best_ic(t, terms) for t in observed) / len(observed)
    to_profile = sum(max(similarity.mica(t, u).ic for t in observed) for u in terms) / len(terms)
    return to_disease, to_profile


# --- cards ------------------------------------------------------------------------------------


def _annotation(row: Row, ontology: Ontology) -> dict:
    return {
        "label": "curated",
        "source": "hpo_annotations",
        "database_id": row.database_id,
        "disease_name": row.disease_name,
        "hpo_id": row.hpo_id,
        "term": ontology.names[row.hpo_id],
        "reference": row.reference,
        "evidence": row.evidence,
        "frequency": row.frequency,
        "onset": row.onset,
    }


def _mica(mica: Mica, ontology: Ontology) -> dict:
    return {
        "label": "computed",
        "hpo_id": mica.term,
        "term": ontology.names[mica.term],
        "ic": _round(mica.ic),
    }


@dataclass
class Context:
    ontology: Ontology
    ic: dict[str, float]
    similarity: Similarity
    profile: Profile


def _matched(ctx: Context, t: str, disease: Disease) -> dict:
    """The finding for t, the disease term attaining its best match, and their MICA."""
    _, u = ctx.similarity.best(t, sorted(disease.rows))
    return {
        "finding": copy.deepcopy(ctx.profile.by_index[ctx.profile.observed[t]]),
        "annotation": _annotation(disease.rows[u], ctx.ontology),
        "mica": _mica(ctx.similarity.mica(t, u), ctx.ontology),
    }


def _shared(ctx: Context, disease: Disease) -> dict:
    terms = sorted(disease.rows)
    best = {t: _round(ctx.similarity.best_ic(t, terms)) for t in ctx.profile.observed}
    t = min(best, key=lambda term: (-best[term], -_round(ctx.ic[term]), term))
    return _matched(ctx, t, disease)


def _mismatch(ctx: Context, disease: Disease) -> dict:
    contradictions = [
        (-ctx.ic[e], e, u)
        for e in ctx.profile.absent
        for u in disease.rows
        if e in ctx.ontology.ancestors[u]
    ]
    if contradictions:
        _, e, u = min(contradictions)
        return {
            "kind": "contradiction",
            "finding": copy.deepcopy(ctx.profile.by_index[ctx.profile.absent[e]]),
            "annotation": _annotation(disease.rows[u], ctx.ontology),
        }
    terms = sorted(disease.rows)
    best = {t: _round(ctx.similarity.best_ic(t, terms)) for t in ctx.profile.observed}
    # Only a finding matched below its own IC is unexplained; "none" then means every one matched.
    inexact = [t for t in best if best[t] < _round(ctx.ic[t])]
    if inexact:
        t = min(inexact, key=lambda term: (best[term], term))
        return {"kind": "unexplained", **_matched(ctx, t, disease)}
    return {"kind": "none", "reason": "every_observed_finding_matched_exactly"}


def _discriminator(ctx: Context, disease: Disease, others: list[set[str]]) -> dict:
    ancestors = ctx.ontology.ancestors
    candidates = []
    for u in disease.rows:
        below = any(u in ancestors[t] for t in ctx.profile.observed)
        above = any(e in ancestors[u] for e in ctx.profile.absent)
        if not below and not above:
            n_with = sum(1 for closure in others if u in closure)
            candidates.append((n_with, -ctx.ic[u], u))
    if not candidates:
        return {"kind": "none", "reason": "every_annotated_finding_assessed"}
    n_with, _, u = min(candidates)
    return {
        "kind": "unassessed",
        "annotation": _annotation(disease.rows[u], ctx.ontology),
        "ic": _round(ctx.ic[u]),
        "n_other_cards_with": n_with,
    }


def _ranked(ctx: Context, universe: Universe) -> list[tuple[float, str, float, float]]:
    observed = sorted(ctx.profile.observed)
    out = []
    for omim_id, disease in universe.diseases.items():
        to_disease, to_profile = _scores(ctx.similarity, observed, disease)
        score = _round((to_disease + to_profile) / 2)
        out.append((score, omim_id, _round(to_disease), _round(to_profile)))
    out.sort(key=lambda item: (-item[0], item[1]))
    return out


def _spans(ranked: list[tuple]) -> list[tuple[int, int]]:
    spans: list[tuple[int, int]] = []
    start = 0
    for position in range(1, len(ranked) + 1):
        if position == len(ranked) or ranked[position][0] != ranked[start][0]:
            spans += [(start + 1, position)] * (position - start)
            start = position
    return spans


def _cards(ctx: Context, universe: Universe, cards_max: int) -> list[dict]:
    ranked = _ranked(ctx, universe)
    spans = _spans(ranked)
    top = ranked[:cards_max]
    closures = [_disease_closure(universe.diseases[item[1]], ctx.ontology) for item in top]
    cards = []
    for position, (score, omim_id, to_disease, to_profile) in enumerate(top):
        disease = universe.diseases[omim_id]
        others = closures[:position] + closures[position + 1 :]
        cards.append(
            {
                "rank": position + 1,
                "rank_lo": spans[position][0],
                "rank_hi": spans[position][1],
                "disease": {"label": "curated", "omim_id": omim_id, "name": disease.name},
                "resemblance": {
                    "label": "computed",
                    "score": score,
                    "profile_to_disease": to_disease,
                    "disease_to_profile": to_profile,
                },
                "shared": _shared(ctx, disease),
                "mismatch": _mismatch(ctx, disease),
                "discriminator": _discriminator(ctx, disease, others),
            }
        )
    return cards


def compare(view: dict, ontology: Ontology, universe: Universe, *, cards_max: int) -> dict:
    """The wire's profile parts, universe, outcome and cards (without mapping and donor drugs)."""
    if not 1 <= cards_max <= CARDS_MAX:
        raise ProfileError("invalid", f"cards_max: {cards_max} not in 1..{CARDS_MAX}")
    features = _features(view)
    ic = _information_content(ontology, universe)
    profile = _profile(features, ontology, ic)
    result = {
        "profile": {
            "subject": copy.deepcopy(view["subject"]),
            "findings": profile.findings,
            "unmatched": profile.unmatched,
            "conflicts": _conflicts(profile, ontology),
            "not_assessed_systems": _not_assessed(profile, ontology),
        },
        "universe": {
            "n_diseases": len(universe.diseases),
            "n_rows": universe.n_rows,
            "n_withheld": universe.n_withheld,
            "dropped_rows": dict(universe.dropped_rows),
        },
        "n_ranked": len(universe.diseases),
    }
    if not profile.observed:
        return {
            **result,
            "outcome": "abstain",
            "abstain_reason": "no_matched_observed_finding",
            "cards": [],
        }
    ctx = Context(ontology, ic, Similarity(profile.observed, ontology, ic), profile)
    result = {**result, "outcome": "analogues", "abstain_reason": None}
    result["cards"] = _cards(ctx, universe, cards_max)
    check_cards(result)
    return result


# --- mapping and donor drugs ------------------------------------------------------------------


def map_omim(
    rows: Iterable[tuple[str, str | None, str | None, bool | None]],
) -> dict[str, list[tuple[str, str]]]:
    """OMIM id -> sorted [(MONDO id, name)] from the disease list's crossreferences."""
    found: dict[str, set[tuple[str, str]]] = {}
    for mondo_id, name, crossreferences, deleted in rows:
        if deleted is True or not crossreferences:
            continue
        for reference in crossreferences.split(";"):
            reference = reference.strip()
            if reference.startswith("OMIM:"):
                if not isinstance(name, str):
                    raise ProfileError("invalid", f"disease_list: {mondo_id} has no name")
                found.setdefault(reference, set()).add((mondo_id, name))
    return {omim_id: sorted(pairs) for omim_id, pairs in found.items()}


def _mapping_status(n_mondo: int) -> str:
    if n_mondo == 0:
        return "none"
    if n_mondo == 1:
        return "one"
    return "many"


def _donor_drugs(result: dict) -> dict:
    if result.get("status") not in ("ok", "no_evidence") or not isinstance(
        result.get("group"), dict
    ):
        raise ProfileError("invalid", f"donors: {result.get('query')} has no answered result")
    controls = sorted(result["controls"], key=lambda control: control["drug_ec_id"])
    group = result["group"]
    return {
        "label": "curated",
        "status": "known" if controls else "no_known_drug",
        "group": {
            "group_id": group["group_id"],
            "basis": group["basis"],
            "member_mondo_ids": list(group["member_mondo_ids"]),
        },
        "n_total": len(controls),
        # Only identity and the known uses pass: no score, rank or percentile of any source.
        "drugs": [
            {
                "drug_ec_id": control["drug_ec_id"],
                "drug_name": control["drug_name"],
                "known_for_mondo_ids": list(control["known_for_mondo_ids"]),
            }
            for control in controls[:DONOR_DRUGS_MAX]
        ],
    }


def card_extras(omim_id: str, *, mapping: dict, donors: dict[str, dict]) -> dict:
    mondo = mapping.get(omim_id, [])
    status = _mapping_status(len(mondo))
    if status == "one":
        if mondo[0][0] not in donors:
            raise ProfileError("invalid", f"donors: no treatment-overlap result for {mondo[0][0]}")
        donor_drugs = _donor_drugs(donors[mondo[0][0]])
    else:
        donor_status = "no_mapping" if status == "none" else "ambiguous_mapping"
        donor_drugs = {
            "label": "curated",
            "status": donor_status,
            "group": None,
            "n_total": 0,
            "drugs": [],
        }
    return {
        "mapping": {
            "label": "curated",
            "status": status,
            "mondo": [{"mondo_id": mondo_id, "name": name} for mondo_id, name in mondo],
        },
        "donor_drugs": donor_drugs,
    }


# --- our own output, checked before it is written ---------------------------------------------


def _check_order(cards: list[dict]) -> None:
    for position, card in enumerate(cards):
        if card["rank"] != position + 1:
            raise InvariantError(f"rank_order: card {position} has rank {card['rank']}")
        if position:
            before = cards[position - 1]
            key = (-card["resemblance"]["score"], card["disease"]["omim_id"])
            if key <= (-before["resemblance"]["score"], before["disease"]["omim_id"]):
                raise InvariantError(f"rank_order: rank {card['rank']} out of order")
        if not card["rank_lo"] <= card["rank"] <= card["rank_hi"]:
            raise InvariantError(f"rank_span: rank {card['rank']} outside its span")
        for other in cards[:position]:
            same = other["resemblance"]["score"] == card["resemblance"]["score"]
            if same != ((other["rank_lo"], other["rank_hi"]) == (card["rank_lo"], card["rank_hi"])):
                raise InvariantError(f"rank_span: ranks {other['rank']} and {card['rank']}")


def _card_parts(card: dict) -> list[tuple[str, dict]]:
    """(expected kind, finding) and annotations of one card's shared, mismatch, discriminator."""
    parts = [("observed", card["shared"])]
    kind = card["mismatch"]["kind"]
    if kind != "none":
        parts.append(("absent" if kind == "contradiction" else "observed", card["mismatch"]))
    if card["discriminator"]["kind"] != "none":
        parts.append(("none", card["discriminator"]))
    return parts


def _check_findings(card: dict, by_index: dict[int, dict]) -> None:
    omim_id = card["disease"]["omim_id"]
    for expected, part in _card_parts(card):
        if part["annotation"]["database_id"] != omim_id:
            raise InvariantError(f"annotation_disease: rank {card['rank']} cites another disease")
        if expected == "none":
            continue
        finding = part["finding"]
        if (finding["excluded"] is True) != (expected == "absent"):
            raise InvariantError(f"finding_kind: rank {card['rank']} has an {expected} mismatch")
        own = by_index.get(finding["index"])
        if own is None or any(own[key] != finding[key] for key in ("hpo_id", "term", "excluded")):
            raise InvariantError(f"finding_index: rank {card['rank']} index {finding['index']}")


def _check_extras(card: dict) -> None:
    mapping, donor = card["mapping"], card["donor_drugs"]
    sizes = {"none": (0, 0), "one": (1, 1), "many": (2, None)}[mapping["status"]]
    n_mondo = len(mapping["mondo"])
    if n_mondo < sizes[0] or (sizes[1] is not None and n_mondo > sizes[1]):
        raise InvariantError(f"mapping_status: rank {card['rank']}")
    allowed = {"none": ("no_mapping",), "many": ("ambiguous_mapping",)}
    allowed_status = allowed.get(mapping["status"], ("known", "no_known_drug"))
    known = donor["n_total"] > 0
    if donor["status"] not in allowed_status or (donor["status"] == "known") != known:
        raise InvariantError(f"donor_status: rank {card['rank']}")
    if len(donor["drugs"]) > min(DONOR_DRUGS_MAX, donor["n_total"]):
        raise InvariantError(f"donor_status: rank {card['rank']} lists too many drugs")
    # Pair check: the donor group is the group of the card's own mapped MONDO id.
    if mapping["status"] == "one":
        group = donor["group"]
        if group is None or mapping["mondo"][0]["mondo_id"] not in group["member_mondo_ids"]:
            raise InvariantError(f"donor_status: rank {card['rank']} group lacks its MONDO id")


def check_cards(result: dict) -> None:
    """The card rules; mapping and donor rules too once `card_extras` has run."""
    cards = result["cards"]
    expected = {"abstain": "no_matched_observed_finding", "analogues": None}
    if (result["outcome"] == "abstain") != (not cards):
        raise InvariantError("outcome: abstain with cards, or analogues with none")
    if result["abstain_reason"] != expected.get(result["outcome"], "unknown outcome"):
        raise InvariantError(f"outcome: {result['outcome']} with reason {result['abstain_reason']}")
    _check_order(cards)
    by_index = {finding["index"]: finding for finding in result["profile"]["findings"]}
    for card in cards:
        _check_findings(card, by_index)
        if "mapping" in card:
            _check_extras(card)
