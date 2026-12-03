"""005a: check one cohort pair against the raw pinned files, not against the builder's bookkeeping.

`trace_cohort_pair` returns a list of problems; an empty list means every claim the pair makes
holds. It re-reads what the pair cites and re-derives what the builder decided:

  trials   each cited trial is in the snapshot with the cited first-posted date; the drug and the
           condition it cites are really in that trial and resolve to this pair; the single-agent
           claim matches the arms
  history  scanning the whole snapshot with plain string matches finds exactly the pair's trials,
           so an earlier trial the builder missed (a prior disclosure) is caught
  models   an eligible pair has no MATRIX label, no known flag and no trial flag (read from the
           store's own tables), and no PrimeKG edge (read straight from kg.csv)

It does not re-judge the mapping rules themselves (exact name or synonym); the audit does that.
"""

from pathlib import Path

import duckdb

from stage1.candidates import TRIAL_FLAGS, LocalSources
from stage1.cohort import (
    KG_CSV,
    LISTED_TYPES,
    PRIMEKG_RELATIONS,
    CohortSpec,
    Pair,
    _arm_agents,
    _full_date,
)
from stage1.disease_lookup import normalise
from stage1.matrix_store import KNOWN_FLAGS
from stage1.trials_fetch import Trial


def _live_name_owners(drugs) -> dict[str, set[str]]:
    owners: dict[str, set[str]] = {}
    for row in drugs[~drugs["deleted"].astype(bool)].itertuples(index=False):
        for n in [row.name, *(row.synonyms if row.synonyms is not None else [])]:
            key = normalise(str(n))
            if key:
                owners.setdefault(key, set()).add(row.id)
    return owners


def _kg_relations(kg_csv: Path, drugbank_id: str, node_id: str) -> list[str]:
    relations = ", ".join(f"'{r}'" for r in PRIMEKG_RELATIONS)
    rows = (
        duckdb.connect()
        .execute(
            f"""
        SELECT DISTINCT relation FROM read_csv(?, header=true, all_varchar=true, quote='"', escape='"')
        WHERE x_type = 'drug' AND y_type = 'disease' AND x_id = ? AND y_id = ?
          AND relation IN ({relations})
        """,
            [str(kg_csv), drugbank_id, node_id],
        )
        .fetchall()
    )
    return sorted(r[0] for r in rows)


def _alone(trial: Trial, name: str, ec_id: str, drugs_named) -> bool:
    """In some experimental arm that has `name`, every agent is this one drug (any name of it)."""
    by_name = {i.name: i for i in trial.interventions}

    def is_this_drug(agent: str) -> bool:
        item = by_name.get(agent)
        return item is not None and drugs_named(item) == {ec_id}

    arms = (_arm_agents(arm.intervention_names) for arm in trial.arms if arm.type == "EXPERIMENTAL")
    return any(agents and all(map(is_this_drug, agents)) for agents in arms if name in agents)


def trace_cohort_pair(
    pair: Pair,
    trials: list[Trial],
    sources: LocalSources,
    spec: CohortSpec,
    *,
    kg_csv: Path = KG_CSV,
) -> list[str]:
    problems: list[str] = []
    by_nct = {t.nct_id: t for t in trials}
    lookup = sources.lookup
    owners = _live_name_owners(sources.drugs)

    def drugs_named(item) -> set[str]:
        """Every live drug any of the intervention's names belongs to."""
        found: set[str] = set()
        for text in (item.name, *item.other_names):
            found |= owners.get(normalise(text), set())
        return found

    # 1. the cited trials
    for ref in pair.trials:
        trial = by_nct.get(ref.nct_id)
        if trial is None:
            problems.append(f"{ref.nct_id}: not in the snapshot")
            continue
        if trial.first_posted != ref.first_posted:
            problems.append(
                f"{ref.nct_id}: first posted {trial.first_posted}, pair says {ref.first_posted}"
            )
        if ref.condition_text not in trial.conditions:
            problems.append(f"{ref.nct_id}: condition {ref.condition_text!r} is not in the trial")
        else:
            found = lookup.resolve_exact(ref.condition_text)
            if found.status != "exact" or found.matches[0].mondo_id != pair.mondo_id:
                problems.append(
                    f"{ref.nct_id}: condition {ref.condition_text!r} is not {pair.mondo_id}"
                )
        item = next((i for i in trial.interventions if i.name == ref.intervention_name), None)
        if item is None or item.type not in ("DRUG", "BIOLOGICAL"):
            problems.append(f"{ref.nct_id}: no drug intervention named {ref.intervention_name!r}")
        elif drugs_named(item) != {pair.ec_id}:
            problems.append(
                f"{ref.nct_id}: {ref.intervention_name!r} does not name only {pair.ec_id}"
            )
        alone = _alone(trial, ref.intervention_name, pair.ec_id, drugs_named)
        if alone != ref.single_agent:
            problems.append(
                f"{ref.nct_id}: single-agent claim is {ref.single_agent}, arms say {alone}"
            )

    # 2. the whole history, by plain string matching: no trial missed, none invented. A strict hit
    # names this drug alone and this disease alone. A loose hit could have meant them (a name two
    # drugs share, a condition two diseases share); those before the cutoff must be listed as
    # possible prior disclosures, and the builder must not have paired them.
    strict: set[str] = set()
    loose: set[str] = set()
    for trial in trials:
        tested = {
            name
            for a in trial.arms
            if a.type == "EXPERIMENTAL"
            for name in _arm_agents(a.intervention_names)
        }
        # Any role counts as history: a comparator, a trial with no arms, a combination product.
        # Only a drug in an experimental arm, naming this drug alone, can make the pair.
        named = [
            (i.name in tested and i.type in ("DRUG", "BIOLOGICAL"), drugs_named(i))
            for i in trial.interventions
            if i.type in LISTED_TYPES
        ]
        drug_strict = any(is_tested and hit == {pair.ec_id} for is_tested, hit in named)
        drug_loose = any(pair.ec_id in hit for _, hit in named)
        if not drug_loose:
            continue
        for c in trial.conditions:
            found = lookup.resolve_exact(c)
            ids = {m.mondo_id for m in found.matches}
            if found.status == "exact" and ids == {pair.mondo_id}:
                (strict if drug_strict else loose).add(trial.nct_id)
            elif found.status == "ambiguous" and pair.mondo_id in ids:
                loose.add(trial.nct_id)
    cited = {r.nct_id for r in pair.trials}
    if strict != cited:
        problems.append(
            f"the snapshot has trials {sorted(strict - cited)} that the pair does not cite "
            f"and the pair cites {sorted(cited - strict)} that a plain match does not find"
        )
    cutoff = spec.cutoff.isoformat()
    possible = {
        n for n in loose - strict if n in by_nct and _full_date(by_nct[n].first_posted) < cutoff
    }
    if possible != set(pair.possible_earlier_trials):
        problems.append(
            f"possible earlier trials are {sorted(possible)}, the pair lists "
            f"{sorted(pair.possible_earlier_trials)}"
        )
    dates = [_full_date(by_nct[n].first_posted) for n in strict if n in by_nct]
    if dates and min(dates) != _full_date(pair.first_public):
        problems.append(f"earliest first-posted is {min(dates)}, pair says {pair.first_public}")

    if pair.status != "eligible":
        return problems

    # 3. an eligible pair is new and unknown
    if _full_date(pair.first_public) < spec.cutoff.isoformat():
        problems.append(f"first public {pair.first_public} is before the cutoff {spec.cutoff}")
    if pair.earlier_trials or pair.possible_earlier_trials:
        listed = pair.earlier_trials + pair.possible_earlier_trials
        problems.append(f"an eligible pair lists earlier trials {listed}")
    store = sources.store
    flags = ", ".join([*KNOWN_FLAGS, *TRIAL_FLAGS])
    curie = sources.drugs.loc[sources.drugs["id"] == pair.ec_id, "translator_id"].iloc[0]
    node0 = sources.crosswalk.disease(pair.mondo_id) if sources.crosswalk else None
    # PrimeKG answers for the whole node, so MATRIX is read for every member of a merged node.
    for member in node0.member_mondo_ids if node0 else (pair.mondo_id,):
        row = store.con.execute(
            f"SELECT {flags} FROM scores WHERE source_ec_id = ? AND target = ?",
            [pair.ec_id, member],
        ).fetchone()
        if row is not None:
            raised = [name for name, v in zip([*KNOWN_FLAGS, *TRIAL_FLAGS], row, strict=True) if v]
            if raised:
                problems.append(f"MATRIX raises {raised} for the pair at {member}")
        label = store.con.execute(
            "SELECT count(*) FROM labels WHERE source = ? AND target = ?", [curie, member]
        ).fetchone()[0]
        if label:
            problems.append(f"MATRIX trained on the pair at {member} (a label row exists)")
    node = sources.crosswalk.disease(pair.mondo_id) if sources.crosswalk else None
    if pair.drugbank_id and node and Path(kg_csv).exists():
        edges = _kg_relations(kg_csv, pair.drugbank_id, node.node_id)
        if edges:
            problems.append(f"PrimeKG holds {edges} for {pair.drugbank_id} and node {node.node_id}")
    return problems
