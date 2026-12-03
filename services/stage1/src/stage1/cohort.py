"""005a: the public reference cohort, drug-disease pairs that researchers went on to test.

ClinicalTrials.gov trials -> Every Cure drugs and MONDO diseases -> pairs -> exclusions.

A pair is a reference positive when a phase 2 or 3 trial of the drug for the condition was first
posted on or after the cutoff, the drug is tested alone in an experimental arm, and nothing
earlier already covers it: no earlier public trial, no MATRIX label, flag or trial outcome, and no
PrimeKG edge. The rules live in `config/cohort_spec.json`. Mapping is by exact name or synonym
only, an ambiguous name is never resolved, and every excluded pair keeps its reason.

This builds the cohort and checks it against the pinned data. It runs no model and reads no model
ranking, so nothing here can be tuned to a result (005b freezes the comparison).
"""

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
from datetime import date
from pathlib import Path

import pandas as pd

from stage1.candidates import TRIAL_FLAGS, LocalSources
from stage1.crosswalk import PrimeKGCrosswalk
from stage1.disease_lookup import DiseaseLookup, normalise
from stage1.matrix_store import KNOWN_FLAGS
from stage1.paths import DATA, RAW, ROOT
from stage1.trials_fetch import MANIFEST as SNAPSHOT_MANIFEST
from stage1.trials_fetch import SNAPSHOT, Trial, read_trials, sha256_file

SPEC_PATH = ROOT / "config" / "cohort_spec.json"
DEV_DISEASES = ROOT / "config" / "test_diseases.csv"
KG_CSV = RAW / "txgnn_primekg" / "kg.csv"
COHORT_DIR = DATA / "cohort"

# Exclusion codes in the order a pair's primary reason is chosen.
KNOWN, PRIOR_TRIAL, PRIOR_MATRIX, COMBINATION = (
    "known_to_a_model",
    "prior_disclosure_trial",
    "prior_disclosure_matrix_trial",
    "combination_only",
)
EXCLUSION_ORDER = (KNOWN, PRIOR_TRIAL, PRIOR_MATRIX, COMBINATION)
PRIMEKG_RELATIONS = ("indication", "off-label use", "contraindication")
# What counts as an active agent in an arm. A radiation, procedure or device given with the drug
# means the drug is not tested alone. Behavioural, dietary, diagnostic and "other" entries do not.
ACTIVE_TYPES = (
    "drug",
    "biological",
    "combination product",
    "radiation",
    "procedure",
    "device",
    "genetic",
)
# A trial lists a drug under one of these types; any of them is history for prior disclosure.
LISTED_TYPES = ("DRUG", "BIOLOGICAL", "COMBINATION_PRODUCT")
PLACEBO_WORDS = ("placebo", "sham", "vehicle", "saline", "dummy")
COMBINATION_MARKS = (" + ", " plus ", " combined with ")


# --- the declared spec -----------------------------------------------------------------------


@dataclass(frozen=True)
class CohortSpec:
    raw: dict
    cutoff: date
    boundaries: dict[str, date]

    @property
    def spec_hash(self) -> str:
        return hashlib.sha256(json.dumps(self.raw, sort_keys=True).encode()).hexdigest()


def load_spec(path: Path = SPEC_PATH) -> CohortSpec:
    raw = json.loads(path.read_text())
    return CohortSpec(
        raw=raw,
        cutoff=date.fromisoformat(raw["cutoff"]),
        boundaries={k: date.fromisoformat(v["date"]) for k, v in raw["boundaries"].items()},
    )


# --- mapping ---------------------------------------------------------------------------------


@dataclass(frozen=True)
class DrugMatch:
    status: str  # ok | ambiguous | deleted | none
    ec_ids: tuple[str, ...]
    matched_text: str | None


class DrugIndex:
    """Exact normalised name and synonym lookup over the Every Cure drug list."""

    def __init__(self, drugs: pd.DataFrame):
        self._live: dict[str, set[str]] = defaultdict(set)
        self._deleted: dict[str, set[str]] = defaultdict(set)
        for row in drugs.itertuples(index=False):
            target = self._deleted if row.deleted else self._live
            names = [row.name, *(row.synonyms if row.synonyms is not None else [])]
            for name in names:
                key = normalise(str(name))
                if key:
                    target[key].add(row.id)

    def match(self, name: str, other_names: list[str]) -> DrugMatch:
        live: dict[str, str] = {}
        gone: dict[str, str] = {}
        for text in (name, *other_names):
            key = normalise(text)
            for ec_id in self._live.get(key, ()):
                live.setdefault(ec_id, text)
            for ec_id in self._deleted.get(key, ()):
                gone.setdefault(ec_id, text)
        if len(live) == 1:
            ec_id, text = next(iter(live.items()))
            return DrugMatch("ok", (ec_id,), text)
        if len(live) > 1:
            return DrugMatch("ambiguous", tuple(sorted(live)), None)
        if gone:
            return DrugMatch("deleted", tuple(sorted(gone)), None)
        return DrugMatch("none", (), None)


@dataclass(frozen=True)
class ConditionMatch:
    status: str  # ok | ambiguous | none
    mondo_ids: tuple[str, ...]
    match_type: str | None  # name | synonym | id


def match_condition(lookup: DiseaseLookup, text: str) -> ConditionMatch:
    result = lookup.resolve_exact(text)
    if result.status == "exact":
        return ConditionMatch("ok", (result.matches[0].mondo_id,), result.matches[0].match_type)
    if result.status == "ambiguous":
        return ConditionMatch("ambiguous", tuple(m.mondo_id for m in result.matches), None)
    return ConditionMatch("none", (), None)


def _is_placebo(name: str) -> bool:
    lowered = name.lower()
    return any(word in lowered for word in PLACEBO_WORDS)


def _arm_agents(names: list[str]) -> list[str]:
    """The active agents an arm lists (drugs, biologicals, radiation, ...), placebo dropped."""
    agents = []
    for entry in names:
        kind, _, name = entry.partition(": ")
        if kind.lower() in ACTIVE_TYPES and name and not _is_placebo(name):
            agents.append(name)
    return agents


@dataclass(frozen=True)
class DrugUse:
    ec_id: str
    intervention_name: str
    matched_text: str
    single_agent: bool
    partners: tuple[str, ...]  # the other active agents it shares an experimental arm with


@dataclass(frozen=True)
class Note:
    kind: str  # see NOTE_KINDS
    text: str
    detail: str = ""


NOTE_KINDS = (
    "no_experimental_arm",
    "unmapped_intervention",
    "ambiguous_intervention",
    "deleted_drug",
    "combination_named",
    "unmapped_condition",
    "ambiguous_condition",
)


@dataclass
class TrialMapping:
    nct_id: str
    first_posted: str
    drugs: list[DrugUse] = field(default_factory=list)
    diseases: list[tuple[str, str]] = field(default_factory=list)  # (mondo id, condition text)
    notes: list[Note] = field(default_factory=list)
    # Never a pair on their own, but an earlier trial that might cover a pair must stop it looking
    # new, so they count as possible prior disclosure: drugs a name could have meant (ambiguous),
    # and drugs the trial lists in a role that is not "tested" (a comparator, a trial with no
    # arms, a combination product).
    possible_drugs: list[tuple[str, str]] = field(default_factory=list)  # (ec id, name)
    listed_drugs: list[tuple[str, str]] = field(default_factory=list)  # (ec id, name)
    possible_diseases: list[tuple[str, str]] = field(default_factory=list)  # (mondo id, text)


def map_trial(
    trial: Trial,
    drugs: DrugIndex,
    lookup: DiseaseLookup,
    *,
    cache: dict | None = None,
) -> TrialMapping:
    """Map one trial. Only drugs in an experimental arm are 'tested'; the rest are context."""
    cache = {} if cache is None else cache
    out = TrialMapping(trial.nct_id, trial.first_posted)

    # Experimental arms: which agents sit in each, by the name the registry gives the intervention.
    experimental = [
        _arm_agents(arm.intervention_names) for arm in trial.arms if arm.type == "EXPERIMENTAL"
    ]
    if not experimental:
        out.notes.append(Note("no_experimental_arm", trial.nct_id))
    tested = {name for agents in experimental for name in agents}

    matches: dict[str, DrugMatch] = {}
    for item in trial.interventions:
        if item.type in LISTED_TYPES:
            key = ("drug", item.name, tuple(item.other_names))
            if key not in cache:
                cache[key] = drugs.match(item.name, item.other_names)
            matches[item.name] = cache[key]
    # Which drug each agent name in an arm is: a generic and a brand of one drug are one agent.
    ec_of = {n: m.ec_ids[0] for n, m in matches.items() if m.status == "ok"}

    by_ec: dict[str, DrugUse] = {}
    for item in trial.interventions:
        found = matches.get(item.name)
        if found is None:
            continue
        if item.type not in ("DRUG", "BIOLOGICAL") or item.name not in tested:
            # Listed, not tested: no pair, but it is history.
            if found.status == "ok":
                out.listed_drugs.append((found.ec_ids[0], item.name))
            elif found.status == "ambiguous":
                out.possible_drugs += [(ec_id, item.name) for ec_id in found.ec_ids]
            continue
        if found.status == "none":
            kind = (
                "combination_named"
                if any(mark in f" {item.name.lower()} " for mark in COMBINATION_MARKS)
                else "unmapped_intervention"
            )
            out.notes.append(Note(kind, item.name))
            continue
        if found.status in ("ambiguous", "deleted"):
            kind = "ambiguous_intervention" if found.status == "ambiguous" else "deleted_drug"
            out.notes.append(Note(kind, item.name, ", ".join(found.ec_ids)))
            if found.status == "ambiguous":
                out.possible_drugs += [(ec_id, item.name) for ec_id in found.ec_ids]
            continue
        ec_id = found.ec_ids[0]
        arms_with = [agents for agents in experimental if item.name in agents]
        partners = sorted({a for agents in arms_with for a in agents if ec_of.get(a) != ec_id})
        alone = any(all(ec_of.get(a) == ec_id for a in agents) for agents in arms_with)
        use = DrugUse(ec_id, item.name, found.matched_text or item.name, alone, tuple(partners))
        previous = by_ec.get(ec_id)
        if previous is None:
            by_ec[ec_id] = use
        else:  # the same drug under two names: single agent if either arm is, partners pooled
            by_ec[ec_id] = DrugUse(
                ec_id,
                previous.intervention_name,
                previous.matched_text,
                previous.single_agent or use.single_agent,
                tuple(sorted(set(previous.partners) | set(use.partners))),
            )
    out.drugs = sorted(by_ec.values(), key=lambda u: u.ec_id)
    out.listed_drugs = [(ec, n) for ec, n in out.listed_drugs if ec not in by_ec]

    seen: set[str] = set()
    for condition in trial.conditions:
        key = ("condition", condition)
        if key not in cache:
            cache[key] = match_condition(lookup, condition)
        found_c: ConditionMatch = cache[key]
        if found_c.status == "none":
            out.notes.append(Note("unmapped_condition", condition))
        elif found_c.status == "ambiguous":
            out.notes.append(Note("ambiguous_condition", condition, ", ".join(found_c.mondo_ids)))
            out.possible_diseases += [(m, condition) for m in found_c.mondo_ids]
        elif found_c.mondo_ids[0] not in seen:
            seen.add(found_c.mondo_ids[0])
            out.diseases.append((found_c.mondo_ids[0], condition))
    return out


# --- PrimeKG drug-disease edges --------------------------------------------------------------


class PrimeKGDrugDisease:
    """The drug-disease edges of the graph the TxGNN checkpoint scored with, by relation."""

    def __init__(self, edges: pd.DataFrame, hierarchy: pd.DataFrame | None = None):
        self._relations: dict[tuple[str, str], set[str]] = defaultdict(set)
        for row in edges.itertuples(index=False):
            self._relations[(row.drugbank_id, row.node_id)].add(row.relation)
        # PrimeKG's disease parent-child edges (columns `a`, `b`), read as one undirected hop.
        self._near: dict[str, set[str]] = defaultdict(set)
        if hierarchy is not None:
            for row in hierarchy.itertuples(index=False):
                self._near[row.a].add(row.b)
                self._near[row.b].add(row.a)

    @classmethod
    def from_kg_csv(cls, path: Path = KG_CSV) -> "PrimeKGDrugDisease":
        import duckdb

        relations = ", ".join(f"'{r}'" for r in PRIMEKG_RELATIONS)
        frame = (
            duckdb.connect()
            .execute(
                f"""
            SELECT DISTINCT x_id AS drugbank_id, y_id AS node_id, relation
            FROM read_csv(?, header=true, all_varchar=true, quote='"', escape='"')
            WHERE x_type = 'drug' AND y_type = 'disease' AND relation IN ({relations})
            """,
                [str(path)],
            )
            .df()
        )
        con = duckdb.connect()
        hierarchy = con.execute(
            """
            SELECT DISTINCT x_id AS a, y_id AS b
            FROM read_csv(?, header=true, all_varchar=true, quote='"', escape='"')
            WHERE relation = 'disease_disease'
            """,
            [str(path)],
        ).df()
        return cls(frame, hierarchy)

    def neighbours(self, node_id: str | None) -> set[str]:
        """Disease nodes one parent-child step from this one, either way."""
        return set() if node_id is None else set(self._near.get(node_id, ()))

    def relations(self, drugbank_id: str | None, node_id: str | None) -> list[str]:
        if drugbank_id is None or node_id is None:
            return []
        return sorted(self._relations.get((drugbank_id, node_id), ()))


# --- pairs -----------------------------------------------------------------------------------


@dataclass(frozen=True)
class TrialRef:
    nct_id: str
    first_posted: str
    single_agent: bool
    condition_text: str
    intervention_name: str
    partners: tuple[str, ...]
    start_date: str | None = None


@dataclass(frozen=True)
class Pair:
    ec_id: str
    drug_name: str
    drugbank_id: str | None
    mondo_id: str
    disease_name: str
    group_id: str  # the PrimeKG node, or the MONDO id when PrimeKG has no node
    group_name: str
    merged_node: bool
    group_size: int
    development_disease: bool
    development_group: bool
    first_public: str  # the earliest first-posted date of any trial of the pair
    first_trial: str
    n_trials: int
    n_single_agent_trials: int
    trials: list[TrialRef]
    earlier_trials: list[str]  # trials of the pair first posted before the cutoff
    # Trials before the cutoff whose ambiguous drug or condition name might have meant this pair.
    # They make the pair prior-disclosed: an unresolved name never makes a pair look newer.
    possible_earlier_trials: list[str]
    possible_first_public: str | None  # the earliest date of any such trial, at any date
    # Earlier trials of this drug for a disease one parent-child step from this one in PrimeKG
    # ("NCT...@MONDO:..."). A flag, not an exclusion: a subtype tested after its parent is a
    # weaker positive, and 005b decides what to do with that.
    related_disease_earlier_trials: list[str]
    # The first trial's start date is before the cutoff: registered late, so the work is older
    # than its first public record. A flag, not an exclusion (the spec dates by first posting).
    retrospective: bool
    status: str  # eligible | excluded | before_cutoff (every trial older than the cutoff)
    primary_reason: str | None
    reasons: list[str]
    known_basis: list[str]  # why a model already knows the pair
    matrix_trial_basis: list[str]
    matrix_scored: bool  # MATRIX has a score row for the pair (it is testable for MATRIX)
    txgnn_drug_in_graph: bool
    txgnn_disease_in_graph: bool


@dataclass
class CohortResult:
    spec: CohortSpec
    pairs: list[Pair]  # every pair with a trial on or after the earliest boundary
    mapping_notes: dict[str, int]
    funnel: dict[str, int]
    unmapped_top: list[tuple[str, int]]
    ambiguous_conditions: list[dict]
    boundary_counts: dict[str, dict[str, int]]
    snapshot: dict
    sources_revisions: dict


def _static_reasons(
    known: list[str], matrix_trial: list[str], single_agent_trials: int
) -> list[str]:
    reasons = []
    if known:
        reasons.append(KNOWN)
    if matrix_trial:
        reasons.append(PRIOR_MATRIX)
    if single_agent_trials == 0:
        reasons.append(COMBINATION)
    return reasons


def _drug_rows(drugs: pd.DataFrame) -> dict[str, dict]:
    return {
        row.id: {
            "name": row.name,
            "drugbank": None if pd.isna(row.drugbank_id) else row.drugbank_id,
            "curie": row.translator_id,
        }
        for row in drugs.itertuples(index=False)
    }


def load_dev_diseases(path: Path = DEV_DISEASES) -> set[str]:
    return set(pd.read_csv(path)["mondo_id"])


def build_cohort(
    trials,
    sources: LocalSources,
    edges: PrimeKGDrugDisease,
    spec: CohortSpec,
    dev_diseases: set[str],
    *,
    snapshot: dict | None = None,
) -> CohortResult:
    if sources.crosswalk is None:
        raise ValueError("the cohort needs the PrimeKG crosswalk for grouping and the node check")
    crosswalk: PrimeKGCrosswalk = sources.crosswalk
    drug_index = DrugIndex(sources.drugs)
    drug_rows = _drug_rows(sources.drugs)
    lookup = sources.lookup
    earliest = min([spec.cutoff, *spec.boundaries.values()])
    cache: dict = {}

    notes: Counter = Counter()
    unmapped: Counter = Counter()
    ambiguous: list[dict] = []
    funnel: Counter = Counter()
    # pair -> list of TrialRef, over every trial, whatever its date
    evidence: dict[tuple[str, str], list[TrialRef]] = defaultdict(list)
    possible: dict[tuple[str, str], list[TrialRef]] = defaultdict(list)

    for trial in trials:
        mapping = map_trial(trial, drug_index, lookup, cache=cache)
        in_window = date.fromisoformat(_full_date(trial.first_posted)) >= spec.cutoff
        if in_window:
            funnel["trials_in_window"] += 1
            funnel["with_a_tested_drug_mapped"] += bool(mapping.drugs)
            funnel["with_a_condition_mapped"] += bool(mapping.diseases)
            funnel["with_a_pair"] += bool(mapping.drugs and mapping.diseases)
            for note in mapping.notes:
                notes[note.kind] += 1
                if note.kind in ("unmapped_condition", "unmapped_intervention"):
                    unmapped[(note.kind, note.text)] += 1
                if note.kind in ("ambiguous_condition", "ambiguous_intervention", "deleted_drug"):
                    ambiguous.append({"nct_id": trial.nct_id, **asdict(note)})
        for use in mapping.drugs:
            for mondo_id, condition in mapping.diseases:
                evidence[(use.ec_id, mondo_id)].append(
                    TrialRef(
                        trial.nct_id,
                        trial.first_posted,
                        use.single_agent,
                        condition,
                        use.intervention_name,
                        use.partners,
                        trial.start_date,
                    )
                )
        mapped = {(u.ec_id, m) for u in mapping.drugs for m, _ in mapping.diseases}
        drug_names = (
            [(u.ec_id, u.intervention_name) for u in mapping.drugs]
            + mapping.possible_drugs
            + mapping.listed_drugs
        )
        for ec_id, name in drug_names:
            for mondo_id, condition in [*mapping.diseases, *mapping.possible_diseases]:
                if (ec_id, mondo_id) not in mapped:
                    possible[(ec_id, mondo_id)].append(
                        TrialRef(trial.nct_id, trial.first_posted, False, condition, name, ())
                    )

    # Only pairs with a trial on or after the earliest boundary can ever be a positive.
    live = {
        key: refs
        for key, refs in evidence.items()
        if max(_full_date(r.first_posted) for r in refs) >= earliest.isoformat()
    }
    keys = sorted(live)

    def members_of(key):
        node = crosswalk.disease(key[1])
        return node.member_mondo_ids if node else (key[1],)

    # MATRIX is keyed by one MONDO id, but PrimeKG answers for the whole node: a label on a sibling
    # of a merged node is something a model saw about this pair's node, so every member is read.
    asked = sorted({(k[0], member) for k in keys for member in members_of(k)})
    frame = pd.DataFrame(
        {
            "ec_id": [a[0] for a in asked],
            "curie": [drug_rows[a[0]]["curie"] for a in asked],
            "mondo": [a[1] for a in asked],
        }
    )
    flag_columns = (*KNOWN_FLAGS, *TRIAL_FLAGS)
    if asked:
        status = sources.store.pair_status(frame, flag_columns)
    else:  # an empty frame has no column types for DuckDB to read
        status = pd.DataFrame(columns=["ec_id", "mondo", "scored", "label", *flag_columns])
    status = status.groupby(["ec_id", "mondo"], as_index=False).agg(
        {
            "scored": "max",
            "label": lambda s: next((v for v in s if isinstance(v, str)), None),
            **{c: "max" for c in flag_columns},
        }
    )
    matrix = {(r.ec_id, r.mondo): r for r in status.itertuples(index=False)}
    dev_groups = {
        (crosswalk.disease(m).node_id if crosswalk.disease(m) else m) for m in dev_diseases
    }

    pairs: list[Pair] = []
    for key in keys:
        ec_id, mondo_id = key
        refs = sorted(live[key], key=lambda r: (_full_date(r.first_posted), r.nct_id))
        drug = drug_rows[ec_id]
        record = lookup._records[mondo_id]
        node = crosswalk.disease(mondo_id)
        m = matrix[key]
        known: list[str] = []
        matrix_trial: list[str] = []
        for member in members_of(key):
            row = matrix.get((ec_id, member))
            if row is None:
                continue
            tag = "" if member == mondo_id else f"@{member}"
            if isinstance(row.label, str):
                known.append(f"matrix:label_{row.label}{tag}")
            known += [f"matrix:{flag}{tag}" for flag in KNOWN_FLAGS if getattr(row, flag)]
            matrix_trial += [f"matrix:{flag}{tag}" for flag in TRIAL_FLAGS if getattr(row, flag)]
        merged = bool(node and node.grouped)
        for relation in edges.relations(drug["drugbank"], node.node_id if node else None):
            known.append(f"primekg:{relation}" + ("_on_merged_node" if merged else ""))
        cutoff_text = spec.cutoff.isoformat()
        related: list[str] = []
        for near in sorted(edges.neighbours(node.node_id if node else None)):
            near_node = crosswalk.node(near)
            for member in near_node.member_mondo_ids if near_node else ():
                before = [
                    r.nct_id
                    for r in evidence.get((ec_id, member), [])
                    if _full_date(r.first_posted) < cutoff_text
                ]
                related += [f"{n}@{member}" for n in sorted(before)[:3]]

        first = refs[0]
        first_date = _full_date(first.first_posted)
        earlier = [r.nct_id for r in refs if _full_date(r.first_posted) < spec.cutoff.isoformat()]
        n_single = sum(r.single_agent for r in refs)
        maybe = sorted(possible.get(key, []), key=lambda r: (_full_date(r.first_posted), r.nct_id))
        maybe_earlier = [
            r.nct_id for r in maybe if _full_date(r.first_posted) < spec.cutoff.isoformat()
        ]
        # A pair whose trials are all older than the cutoff is simply outside the window.
        in_window = max(_full_date(r.first_posted) for r in refs) >= spec.cutoff.isoformat()
        reasons = _static_reasons(known, matrix_trial, n_single) if in_window else []
        if in_window and (first_date < spec.cutoff.isoformat() or maybe_earlier):
            reasons.append(PRIOR_TRIAL)
        reasons.sort(key=EXCLUSION_ORDER.index)
        group_id = node.node_id if node else mondo_id
        pairs.append(
            Pair(
                ec_id=ec_id,
                drug_name=drug["name"],
                drugbank_id=drug["drugbank"],
                mondo_id=mondo_id,
                disease_name=record.name,
                group_id=group_id,
                group_name=node.node_name if node else record.name,
                merged_node=merged,
                group_size=len(node.member_mondo_ids) if node else 1,
                development_disease=mondo_id in dev_diseases,
                development_group=group_id in dev_groups,
                first_public=first.first_posted,
                first_trial=first.nct_id,
                n_trials=len(refs),
                n_single_agent_trials=n_single,
                trials=refs,
                earlier_trials=earlier,
                possible_earlier_trials=maybe_earlier,
                possible_first_public=_full_date(maybe[0].first_posted) if maybe else None,
                related_disease_earlier_trials=related,
                retrospective=bool(first.start_date) and _full_date(first.start_date) < cutoff_text,
                status=(
                    "before_cutoff" if not in_window else "excluded" if reasons else "eligible"
                ),
                primary_reason=reasons[0] if reasons else None,
                reasons=reasons,
                known_basis=known,
                matrix_trial_basis=matrix_trial,
                matrix_scored=bool(m.scored),
                txgnn_drug_in_graph=crosswalk.drug(drug["drugbank"]) is not None,
                txgnn_disease_in_graph=node is not None,
            )
        )

    # How many pairs would be clean at each boundary: same static rules, a different date.
    boundary_counts: dict[str, dict[str, int]] = {}
    for name, boundary in {"cutoff": spec.cutoff, **spec.boundaries}.items():
        cut = boundary.isoformat()
        in_window = [p for p in pairs if _last_posted(p) >= cut]
        clean = [
            p
            for p in in_window
            if not _static_reasons(p.known_basis, p.matrix_trial_basis, p.n_single_agent_trials)
            and _effective_first(p) >= cut
        ]
        boundary_counts[name] = {
            "date": boundary.isoformat(),
            "pairs_with_a_trial_on_or_after": len(in_window),
            "eligible_pairs": len(clean),
            "eligible_diseases": len({p.mondo_id for p in clean}),
            "eligible_groups": len({p.group_id for p in clean}),
        }

    unmapped_top = [(f"{kind}: {text}", n) for (kind, text), n in unmapped.most_common(25)]
    return CohortResult(
        spec=spec,
        pairs=pairs,
        mapping_notes=dict(sorted(notes.items())),
        funnel=dict(funnel),
        unmapped_top=unmapped_top,
        ambiguous_conditions=ambiguous,
        boundary_counts=boundary_counts,
        snapshot=snapshot or {},
        sources_revisions={
            "matrix": sources.snapshot.matrix_revision,
            "drug_list": sources.snapshot.drug_list_revision,
            "disease_list": sources.snapshot.disease_list_revision,
        },
    )


def _full_date(value: str) -> str:
    """The registry gives YYYY-MM-DD for first-posted dates; pad a bare month to its first day."""
    return value + "-01" if len(value) == 7 else value


def _effective_first(pair: Pair) -> str:
    """The earliest date anything real or possible covers the pair."""
    dates = [_full_date(pair.first_public)]
    if pair.possible_first_public:
        dates.append(pair.possible_first_public)
    return min(dates)


def _last_posted(pair: Pair) -> str:
    return max(_full_date(r.first_posted) for r in pair.trials)


# --- reading the result ----------------------------------------------------------------------


def eligible_pairs(result: CohortResult) -> list[Pair]:
    return [p for p in result.pairs if p.status == "eligible"]


def cohort_hash(pairs: list[Pair]) -> str:
    """Over each eligible pair, its first-public date and its group (the split unit)."""
    lines = sorted(
        f"{p.ec_id}|{p.mondo_id}|{_full_date(p.first_public)}|{p.group_id}" for p in pairs
    )
    return hashlib.sha256("\n".join(lines).encode()).hexdigest()


def manifest_hash(report: dict) -> str:
    """One hash over what 005b freezes: the cohort, the declared rules, the data and its sources."""
    parts = {
        "cohort_hash": report["cohort_hash"],
        "spec_hash": report["spec_hash"],
        "snapshot_sha256": report["snapshot"].get("sha256"),
        "sources": report["sources"],
    }
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode()).hexdigest()


def summarise(result: CohortResult) -> dict:
    spec = result.spec
    window = [p for p in result.pairs if p.status != "before_cutoff"]
    eligible = eligible_pairs(result)
    by_reason = Counter(p.primary_reason or "eligible" for p in window)
    any_reason = Counter(r for p in window for r in p.reasons)
    report = {
        "cohort_id": spec.raw["cohort_id"],
        "status": spec.raw["status"],
        "spec_hash": spec.spec_hash,
        "cutoff": spec.cutoff.isoformat(),
        "snapshot": result.snapshot,
        "sources": result.sources_revisions,
        "funnel": result.funnel,
        "mapping_notes": result.mapping_notes,
        "pairs_in_window": len(window),
        "eligible_pairs": len(eligible),
        "eligible_diseases": len({p.mondo_id for p in eligible}),
        "eligible_groups": len({p.group_id for p in eligible}),
        "eligible_drugs": len({p.ec_id for p in eligible}),
        "eligible_on_merged_nodes": sum(p.merged_node for p in eligible),
        "eligible_in_development_groups": sum(p.development_group for p in eligible),
        "excluded_by_primary_reason": {
            k: v for k, v in sorted(by_reason.items()) if k != "eligible"
        },
        "excluded_by_any_reason": dict(sorted(any_reason.items())),
        "eligible_matrix_scored": sum(p.matrix_scored for p in eligible),
        "eligible_txgnn_drug_and_disease_in_graph": sum(
            p.txgnn_drug_in_graph and p.txgnn_disease_in_graph for p in eligible
        ),
        "boundaries": result.boundary_counts,
        "eligible_with_related_disease_earlier_trial": sum(
            bool(p.related_disease_earlier_trials) for p in eligible
        ),
        "eligible_retrospectively_registered": sum(p.retrospective for p in eligible),
        "cohort_hash": cohort_hash(eligible),
        "unmapped_top": result.unmapped_top,
    }
    report["manifest_hash"] = manifest_hash(report)
    return report


def csv_safe(value):
    """Stop a spreadsheet reading registry text as a formula.

    Titles, conditions and drug names are written by anyone who registers a trial. A cell that
    starts with `=`, `+`, `-`, `@`, a tab or a carriage return would be evaluated by Excel or
    Sheets, so such a string gets a leading quote. Numbers and booleans pass through.
    """
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return value


PAIR_COLUMNS = [
    "status",
    "primary_reason",
    "reasons",
    "ec_id",
    "drug_name",
    "drugbank_id",
    "mondo_id",
    "disease_name",
    "group_id",
    "merged_node",
    "development_group",
    "first_public",
    "first_trial",
    "n_trials",
    "n_single_agent_trials",
    "earlier_trials",
    "possible_earlier_trials",
    "known_basis",
    "matrix_trial_basis",
    "matrix_scored",
]


def write_outputs(result: CohortResult, out_dir: Path, report: dict) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "reference_cohort.json").write_text(json.dumps(report, indent=2))
    with open(out_dir / "cohort_pairs.csv", "w", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(PAIR_COLUMNS)
        for p in result.pairs:
            row = asdict(p)
            writer.writerow(
                [
                    csv_safe(";".join(v) if isinstance(v, list) else v)
                    for v in (row[c] for c in PAIR_COLUMNS)
                ]
            )
    with open(out_dir / "mapping_exclusions.csv", "w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["nct_id", "kind", "text", "detail"])
        writer.writeheader()
        writer.writerows(
            {k: csv_safe(v) for k, v in row.items()} for row in result.ambiguous_conditions
        )


def attach_audit(report: dict, audit_file: Path) -> None:
    """Add the saved audit to the report. One drawn from another cohort is shown but marked so."""
    if audit_file.exists():
        audit = json.loads(audit_file.read_text())
        audit["is_this_cohort"] = audit.get("cohort_hash") == report["cohort_hash"]
        report["audit"] = audit


def open_snapshot_info(path: Path = SNAPSHOT_MANIFEST) -> dict:
    return json.loads(path.read_text()) if path.exists() else {}


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Build the public reference cohort (005a).")
    parser.add_argument("--spec", type=Path, default=SPEC_PATH)
    parser.add_argument("--out", type=Path, default=COHORT_DIR)
    args = parser.parse_args(argv)

    spec = load_spec(args.spec)
    manifest = open_snapshot_info()
    if not manifest:
        raise SystemExit("no snapshot manifest: run `python -m stage1.trials_fetch` first")
    if sha256_file(SNAPSHOT) != manifest["sha256"]:
        raise SystemExit("the trial snapshot does not match its manifest; fetch it again")
    sources = LocalSources.open_local()
    result = build_cohort(
        read_trials(),
        sources,
        PrimeKGDrugDisease.from_kg_csv(),
        spec,
        load_dev_diseases(),
        snapshot={k: manifest.get(k) for k in ("data_timestamp", "n_trials", "sha256", "filter")},
    )
    report = summarise(result)
    attach_audit(report, args.out / "audit_results.json")
    write_outputs(result, args.out, report)
    print(
        json.dumps(
            {k: v for k, v in report.items() if k not in ("unmapped_top", "audit")}, indent=2
        )
    )


if __name__ == "__main__":
    main()
