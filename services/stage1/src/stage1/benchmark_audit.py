"""Re-check the recorded Gate A pairs against the raw sources, by code separate from the filters.

The cohort's filters decided which pairs are eligible, and hashes prove a rebuild is the same.
Neither proves the filters were right: a filter bug rebuilds itself and still matches. This module
re-derives each eligibility rule from the raw files (MATRIX's `scores` and `labels`, PrimeKG's
kg.csv, the Every Cure drug list, the PrimeKG crosswalk) and names every row that breaks one. It
imports no filtering helper from cohort.py, benchmark_lock.py, benchmark_run.py or baselines.py;
only file locations and the crosswalk's id mapping are shared.

Rule 7 (the baselines see only pre-cutoff data) is checked in two parts. The baselines' knowledge
is the MATRIX snapshot's known positives (training labels with is_known_positive, and scored rows
with a known flag) plus, for the ontology baseline, PrimeKG's disease hierarchy.
  baseline_snapshot_bound        a cohort may claim a clean comparison, or be the primary cohort,
                                 only if the snapshot's upload date is on or before its cutoff.
  baseline_scores_from_snapshot  each evaluation positive's popularity, similar_disease and
                                 ontology score in the stored tables is recomputed from those
                                 sources alone, so the tables read nothing else.
Not checkable from stored artefacts: MATRIX's own graph cutoff (only the upload date is recorded,
an upper bound, not the date its knowledge stops); PrimeKG's release date (the checkpoint record
gives none), which dates the hierarchy the ontology baseline reads; and the stored scores of pool
drugs other than the positives, which are not recomputed.

Run: `uv run python -m stage1.benchmark_audit`. Exits 1 when any check finds a violation.
"""

import json
import math
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import duckdb
import pandas as pd

from stage1.benchmark_lock import MATRIX_MANIFEST, OUT_DIR
from stage1.candidates import DRUG_PARQUET
from stage1.cohort import DEV_DISEASES, KG_CSV
from stage1.crosswalk import DEFAULT_NODES, PrimeKGCrosswalk
from stage1.paths import DB, ROOT

RESULT = ROOT / "config" / "gate_a_result.json"
EVALUATION_CSV = OUT_DIR / "gate_a_pairs.csv"
DEVELOPMENT_CSV = OUT_DIR / "development_pairs.csv"
TABLES_PARQUET = OUT_DIR / "baseline_tables.parquet"
MATRIX_DB = DB / "matrix.duckdb"

# The joins touch a few hundred pairs against a streamed scan of the 39.5M score rows, so nothing
# spills and no temp_directory is set.
DUCKDB_MEMORY_LIMIT = "4GB"
DUCKDB_THREADS = 4
# Gate A has 251 rows and development 52; a file far larger is the wrong file, not a bigger run.
PAIRS_MAX = 10_000
# The pinned snapshot holds about 28,000 known-positive rows; check 7 loads them whole.
KNOWN_ROWS_MAX = 1_000_000
# The kg.csv relations read here (drug-disease and disease_disease) are about 150,000 rows.
PRIMEKG_ROWS_MAX = 1_000_000
SCORE_TOLERANCE = 1e-9  # stored baseline scores are rounded to 9 decimals
VIOLATIONS_SHOWN_MAX = 20  # per check, on the command line

# Restated from the eligibility rules, not imported, so a change there cannot silently agree here.
KNOWN_FLAGS = (
    "is_known_positive",
    "ec_indications_list",
    "ec_indications_list_on_label",
    "ec_indications_list_off_label",
    "off_label",
)
PRIMEKG_RELATIONS = ("indication", "off-label use", "contraindication")
POPULARITY, SIMILAR, ONTOLOGY = "popularity", "similar_disease", "similar_disease_ontology"
PAIR_COLUMNS = ("ec_id", "mondo_id", "group_id", "first_public", "merged_node")
NOT_CHECKED = (
    "not checkable from stored artefacts: MATRIX's graph cutoff (only its upload date, an upper "
    "bound), PrimeKG's release date (the ontology baseline's hierarchy), and the stored baseline "
    "scores of pool drugs other than the positives"
)


class AuditError(RuntimeError):
    """An input file is missing, malformed or larger than the audit's limits."""


@dataclass(frozen=True)
class Violation:
    row: str
    reason: str


@dataclass(frozen=True)
class CheckResult:
    name: str
    # Rows the check could actually look up (its positive space), not the input count: a join whose
    # key stops matching would otherwise report "0 violations" over rows it never saw.
    rows_checked: int
    violations: list[Violation]


@dataclass(frozen=True)
class PrimeKG:
    relations: dict[tuple[str, str], set[str]]  # (DrugBank id, disease node id) -> relations
    near: dict[str, set[str]]  # disease node id -> nodes one hierarchy step away, either way


@dataclass(frozen=True)
class Known:
    """The baselines' knowledge, re-derived: known positives of live drugs, by disease group."""

    groups_of: dict[str, set[str]]
    drugs_of: dict[str, set[str]]


@dataclass(frozen=True)
class AuditInputs:
    evaluation: pd.DataFrame  # gate_a_pairs.csv, every column a string
    development: pd.DataFrame  # development_pairs.csv, every column a string
    cutoffs: dict[str, date]  # cohort -> cutoff
    clean: dict[str, bool]  # cohort -> the result claims a clean comparison
    primary_cohort: str
    dev_diseases: frozenset[str]
    drugs: pd.DataFrame  # the Every Cure drug list
    crosswalk: PrimeKGCrosswalk
    matrix_upload: date
    tables: pd.DataFrame  # stored baseline scores


# --- reading ---------------------------------------------------------------------------------


def read_pairs(path: Path, columns: tuple[str, ...]) -> pd.DataFrame:
    frame = pd.read_csv(path, dtype=str, keep_default_na=False)
    missing = sorted(set(columns) - set(frame.columns))
    if missing:
        raise AuditError(f"{path} lacks columns {missing}")
    if len(frame) > PAIRS_MAX:
        raise AuditError(f"{path} has {len(frame)} rows, over the audit's limit of {PAIRS_MAX}")
    return frame


def load_inputs() -> AuditInputs:
    result = json.loads(RESULT.read_text(encoding="utf-8"))
    matrix = json.loads(MATRIX_MANIFEST.read_text(encoding="utf-8"))
    try:
        cohorts = result["cohorts"]
        cutoffs = {name: date.fromisoformat(c["cutoff"]) for name, c in cohorts.items()}
        clean = {name: bool(c["clean_comparison"]) for name, c in cohorts.items()}
        primary = result["primary_cohort"]
        upload = date.fromisoformat(matrix["last_modified"][:10])
    except KeyError as missing:
        raise AuditError(f"{RESULT.name} or {MATRIX_MANIFEST.name} lacks {missing}") from missing
    tables = pd.read_parquet(
        TABLES_PARQUET, columns=["model", "disease_mondo", "drug_ec_id", "score"]
    )
    return AuditInputs(
        evaluation=read_pairs(EVALUATION_CSV, ("cohort", *PAIR_COLUMNS)),
        development=read_pairs(DEVELOPMENT_CSV, PAIR_COLUMNS),
        cutoffs=cutoffs,
        clean=clean,
        primary_cohort=primary,
        dev_diseases=frozenset(pd.read_csv(DEV_DISEASES, dtype=str)["mondo_id"]),
        drugs=pd.read_parquet(
            DRUG_PARQUET, columns=["id", "translator_id", "drugbank_id", "deleted"]
        ),
        crosswalk=PrimeKGCrosswalk.from_csv(DEFAULT_NODES),
        matrix_upload=upload,
        tables=tables,
    )


def connect(path: Path | str) -> duckdb.DuckDBPyConnection:
    read_only = str(path) != ":memory:"
    return duckdb.connect(
        str(path),
        read_only=read_only,
        config={"memory_limit": DUCKDB_MEMORY_LIMIT, "threads": DUCKDB_THREADS},
    )


def load_primekg(con: duckdb.DuckDBPyConnection, kg_csv: Path) -> PrimeKG:
    relations = ", ".join(f"'{r}'" for r in PRIMEKG_RELATIONS)
    rows = con.execute(
        f"""
        SELECT x_id, x_type, y_id, relation
        FROM read_csv(?, header=true, all_varchar=true, quote='"', escape='"')
        WHERE relation = 'disease_disease'
           OR (relation IN ({relations})
               AND ((x_type = 'drug' AND y_type = 'disease')
                    OR (x_type = 'disease' AND y_type = 'drug')))
        LIMIT {PRIMEKG_ROWS_MAX + 1}
        """,
        [str(kg_csv)],
    ).fetchall()
    if len(rows) > PRIMEKG_ROWS_MAX:
        raise AuditError(f"{kg_csv} has over {PRIMEKG_ROWS_MAX} drug-disease and hierarchy rows")
    found: dict[tuple[str, str], set[str]] = defaultdict(set)
    near: dict[str, set[str]] = defaultdict(set)
    for x_id, x_type, y_id, relation in rows:
        if relation == "disease_disease":
            near[x_id].add(y_id)
            near[y_id].add(x_id)
        elif x_type == "drug":
            found[(x_id, y_id)].add(relation)
        else:  # PrimeKG stores each edge both ways; the disease-first copy is the same edge
            found[(y_id, x_id)].add(relation)
    return PrimeKG(dict(found), dict(near))


def load_known(
    con: duckdb.DuckDBPyConnection, drugs: pd.DataFrame, crosswalk: PrimeKGCrosswalk
) -> Known:
    flags = " OR ".join(f"coalesce({flag}, false)" for flag in KNOWN_FLAGS)
    rows = con.execute(
        f"""
        SELECT source, source_ec_id, target FROM labels WHERE coalesce(is_known_positive, false)
        UNION ALL
        SELECT source, source_ec_id, target FROM scores WHERE {flags}
        LIMIT {KNOWN_ROWS_MAX + 1}
        """
    ).fetchall()
    if len(rows) > KNOWN_ROWS_MAX:
        raise AuditError(f"MATRIX holds over {KNOWN_ROWS_MAX} known-positive rows")
    live = drugs[~drugs["deleted"].astype(bool)]
    by_curie = dict(zip(live["translator_id"], live["id"], strict=True))
    live_ids = set(live["id"])
    groups_of: dict[str, set[str]] = defaultdict(set)
    drugs_of: dict[str, set[str]] = defaultdict(set)
    for curie, ec_id, mondo_id in rows:
        drug = ec_id if ec_id is not None else by_curie.get(curie)  # label rows carry only a curie
        if drug in live_ids:  # a drug off the list is in no ranking pool, so it lends no score
            group = group_of(crosswalk, mondo_id)
            groups_of[drug].add(group)
            drugs_of[group].add(drug)
    return Known(dict(groups_of), dict(drugs_of))


# --- shared helpers --------------------------------------------------------------------------


def group_of(crosswalk: PrimeKGCrosswalk, mondo_id: str) -> str:
    node = crosswalk.disease(mondo_id)
    if node is None:
        return mondo_id
    return node.node_id


def pair_rows(evaluation: pd.DataFrame, development: pd.DataFrame) -> pd.DataFrame:
    """Both pair files as one frame, each row named by its file, cohort and pair."""
    named = [
        evaluation.assign(
            row=evaluation["cohort"] + ":" + evaluation["ec_id"] + "|" + evaluation["mondo_id"]
        ),
        development.assign(
            row="development:" + development["ec_id"] + "|" + development["mondo_id"]
        ),
    ]
    return pd.concat([f[["row", *PAIR_COLUMNS]] for f in named], ignore_index=True)


def member_rows(pairs: pd.DataFrame, crosswalk: PrimeKGCrosswalk) -> pd.DataFrame:
    """One row per pair and MONDO member of its PrimeKG node: a sibling's label counts too."""
    records = []
    for row in pairs.itertuples(index=False):
        node = crosswalk.disease(row.mondo_id)
        members = node.member_mondo_ids if node else (row.mondo_id,)
        records += [(row.row, row.ec_id, row.mondo_id, member) for member in members]
    return pd.DataFrame(records, columns=["row", "ec_id", "mondo_id", "member"])


def query_with(con: duckdb.DuckDBPyConnection, frame: pd.DataFrame, sql: str) -> list[tuple]:
    """Run `sql` with `frame` registered as `asked`. Results are bounded by the frame's rows."""
    if frame.empty:  # an empty frame has no column types for DuckDB to read
        return []
    con.register("asked", frame)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.unregister("asked")


def where(mondo_id: str, member: str) -> str:
    if member == mondo_id:
        return mondo_id
    return f"{member}, a member of {mondo_id}'s merged node"


# --- the checks ------------------------------------------------------------------------------


def parse_day(value: str) -> date | None:
    """A bare month is read as its first day, the earliest it can be, so it never looks later."""
    text = value + "-01" if len(value) == 7 else value
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def check_cutoff(evaluation: pd.DataFrame, cutoffs: dict[str, date]) -> CheckResult:
    violations = []
    for row in evaluation.itertuples(index=False):
        label = f"{row.cohort}:{row.ec_id}|{row.mondo_id}"
        cutoff = cutoffs.get(row.cohort)
        first = parse_day(row.first_public)
        if cutoff is None:
            violations.append(Violation(label, f"cohort {row.cohort!r} is not in the result"))
        elif first is None:
            violations.append(Violation(label, f"first_public {row.first_public!r} is no date"))
        elif first < cutoff:
            violations.append(Violation(label, f"first public {first}, before cutoff {cutoff}"))
    return CheckResult("first_public_after_cutoff", len(evaluation), violations)


def check_matrix_labels(
    con: duckdb.DuckDBPyConnection,
    pairs: pd.DataFrame,
    drugs: pd.DataFrame,
    crosswalk: PrimeKGCrosswalk,
) -> CheckResult:
    asked = member_rows(pairs, crosswalk)
    asked["curie"] = asked["ec_id"].map(dict(zip(drugs["id"], drugs["translator_id"], strict=True)))
    violations = [
        Violation(row, "drug is not on the Every Cure list, so its label cannot be looked up")
        for row in sorted(set(asked.loc[~asked["ec_id"].isin(drugs["id"]), "row"]))
    ]
    # Label rows carry the drug's curie and leave source_ec_id empty, so the curie is the key.
    hits = query_with(
        con,
        asked,
        """
        SELECT DISTINCT a.row, a.mondo_id, a.member, l.source,
            coalesce(l.is_known_positive, false) AS positive
        FROM asked a JOIN labels l
          ON l.target = a.member AND (l.source = a.curie OR l.source_ec_id = a.ec_id)
        ORDER BY a.row, a.member, l.source
        """,
    )
    for row, mondo_id, member, source, positive in hits:
        kind = "known positive" if positive else "known negative"
        violations.append(
            Violation(row, f"MATRIX label ({kind}, {source}) on {where(mondo_id, member)}")
        )
    # A pair with no curie (and no source_ec_id, empty in this snapshot) cannot match any label.
    looked_up = asked.loc[asked["curie"].notna(), "row"].nunique()
    return CheckResult("not_in_matrix_labels", looked_up, violations)


def check_matrix_flags(
    con: duckdb.DuckDBPyConnection, pairs: pd.DataFrame, crosswalk: PrimeKGCrosswalk
) -> CheckResult:
    asked = member_rows(pairs, crosswalk)
    columns = ", ".join(f"coalesce(s.{flag}, false)" for flag in KNOWN_FLAGS)
    any_flag = " OR ".join(f"coalesce(s.{flag}, false)" for flag in KNOWN_FLAGS)
    hits = query_with(
        con,
        asked,
        f"""
        SELECT a.row, a.mondo_id, a.member, {columns}
        FROM asked a JOIN scores s ON s.source_ec_id = a.ec_id AND s.target = a.member
        WHERE {any_flag}
        ORDER BY a.row, a.member
        """,
    )
    violations = []
    for row, mondo_id, member, *values in hits:
        set_flags = [flag for flag, value in zip(KNOWN_FLAGS, values, strict=True) if value]
        violations.append(Violation(row, f"MATRIX flags {set_flags} on {where(mondo_id, member)}"))
    # Only a pair with a scores row (on some member) has flags to read.
    scored = query_with(
        con,
        asked,
        """
        SELECT count(DISTINCT a.row)
        FROM asked a JOIN scores s ON s.source_ec_id = a.ec_id AND s.target = a.member
        """,
    )
    return CheckResult("no_matrix_known_flag", scored[0][0] if scored else 0, violations)


def check_primekg_edges(
    pairs: pd.DataFrame, drugs: pd.DataFrame, crosswalk: PrimeKGCrosswalk, primekg: PrimeKG
) -> CheckResult:
    listed = drugs.dropna(subset=["drugbank_id"])
    drugbank = dict(zip(listed["id"], listed["drugbank_id"], strict=True))
    violations = []
    looked_up = 0
    for row in pairs.itertuples(index=False):
        node = crosswalk.disease(row.mondo_id)
        drug = drugbank.get(row.ec_id)
        if node is None or drug is None:
            continue  # PrimeKG has no edge for a drug or disease it does not hold
        looked_up += 1
        # The node answers for every MONDO member of a merged node, this one included.
        found = primekg.relations.get((drug, node.node_id))
        if found:
            merged = " (merged node)" if node.grouped else ""
            violations.append(
                Violation(row.row, f"PrimeKG {sorted(found)} edge {drug} -> {node.node_id}{merged}")
            )
    return CheckResult("not_a_primekg_edge", looked_up, violations)


def check_split_overlap(
    evaluation: pd.DataFrame,
    development: pd.DataFrame,
    dev_diseases: frozenset[str],
    crosswalk: PrimeKGCrosswalk,
) -> CheckResult:
    dev_mondo = set(dev_diseases) | set(development["mondo_id"])
    dev_groups = {group_of(crosswalk, mondo_id) for mondo_id in dev_mondo}
    violations = []
    for row in evaluation.itertuples(index=False):
        label = f"{row.cohort}:{row.ec_id}|{row.mondo_id}"
        group = group_of(crosswalk, row.mondo_id)
        if row.mondo_id in dev_mondo:
            violations.append(Violation(label, "disease is a development disease"))
        if group in dev_groups:
            violations.append(Violation(label, f"group {group} holds a development disease"))
    return CheckResult("development_evaluation_disjoint", len(evaluation), violations)


def check_merged_node(pairs: pd.DataFrame, crosswalk: PrimeKGCrosswalk) -> CheckResult:
    violations = []
    for row in pairs.itertuples(index=False):
        node = crosswalk.disease(row.mondo_id)
        grouped = node is not None and node.grouped
        group = group_of(crosswalk, row.mondo_id)
        if row.merged_node != str(grouped):
            violations.append(
                Violation(row.row, f"merged_node {row.merged_node}, crosswalk says {grouped}")
            )
        if row.group_id != group:
            violations.append(
                Violation(row.row, f"group_id {row.group_id}, crosswalk says {group}")
            )
    return CheckResult("merged_node_matches_crosswalk", len(pairs), violations)


def check_baseline_bound(
    cutoffs: dict[str, date], clean: dict[str, bool], primary: str, matrix_upload: date
) -> CheckResult:
    violations = []
    for name, cutoff in sorted(cutoffs.items()):
        if matrix_upload <= cutoff:
            continue  # the snapshot, and so everything the baselines know, predates the cutoff
        late = f"MATRIX snapshot uploaded {matrix_upload}, after cutoff {cutoff}"
        if clean.get(name, True):
            violations.append(Violation(f"cohort:{name}", f"claims a clean comparison; {late}"))
        if name == primary:
            violations.append(Violation(f"cohort:{name}", f"is the primary cohort; {late}"))
    return CheckResult("baseline_snapshot_bound", len(cutoffs), violations)


def similarity(known: Known, group: str) -> dict[str, float]:
    """Jaccard overlap of known drugs between this group and each group sharing one."""
    own = known.drugs_of.get(group, set())
    shared: Counter = Counter(
        other for drug in own for other in known.groups_of.get(drug, ()) if other != group
    )
    return {g: n / (len(own) + len(known.drugs_of[g]) - n) for g, n in shared.items()}


def expected_scores(known: Known, primekg: PrimeKG, group: str, drug: str) -> dict[str, float]:
    groups = known.groups_of.get(drug, set())
    near = primekg.near.get(group, set()) - {group}
    similar = similarity(known, group)
    return {
        POPULARITY: float(len(groups - {group})),
        SIMILAR: math.fsum(similar[g] for g in groups if g in similar),
        ONTOLOGY: float(len(groups & near)),
    }


def check_baseline_scores(
    evaluation: pd.DataFrame,
    tables: pd.DataFrame,
    known: Known,
    primekg: PrimeKG,
    crosswalk: PrimeKGCrosswalk,
) -> CheckResult:
    wanted = tables[
        tables["model"].isin((POPULARITY, SIMILAR, ONTOLOGY))
        & tables["disease_mondo"].isin(set(evaluation["mondo_id"]))
    ]
    stored = {
        (m, d, e): s
        for m, d, e, s in zip(
            wanted["model"],
            wanted["disease_mondo"],
            wanted["drug_ec_id"],
            wanted["score"],
            strict=True,
        )
    }
    violations = []
    for row in evaluation.itertuples(index=False):
        label = f"{row.cohort}:{row.ec_id}|{row.mondo_id}"
        group = group_of(crosswalk, row.mondo_id)
        for model, score in expected_scores(known, primekg, group, row.ec_id).items():
            kept = stored.get((model, row.mondo_id, row.ec_id))
            if kept is None:
                violations.append(Violation(label, f"no stored {model} score"))
            elif abs(kept - score) > SCORE_TOLERANCE:
                violations.append(
                    Violation(label, f"stored {model} score {kept}, the snapshot gives {score:.9f}")
                )
    return CheckResult("baseline_scores_from_snapshot", len(evaluation), violations)


# --- the run ---------------------------------------------------------------------------------


def run_audit(
    inputs: AuditInputs, con: duckdb.DuckDBPyConnection, kg_csv: Path
) -> list[CheckResult]:
    pairs = pair_rows(inputs.evaluation, inputs.development)
    primekg = load_primekg(con, kg_csv)
    known = load_known(con, inputs.drugs, inputs.crosswalk)
    return [
        check_cutoff(inputs.evaluation, inputs.cutoffs),
        check_matrix_labels(con, pairs, inputs.drugs, inputs.crosswalk),
        check_matrix_flags(con, pairs, inputs.crosswalk),
        check_primekg_edges(pairs, inputs.drugs, inputs.crosswalk, primekg),
        check_split_overlap(
            inputs.evaluation, inputs.development, inputs.dev_diseases, inputs.crosswalk
        ),
        check_merged_node(pairs, inputs.crosswalk),
        check_baseline_bound(
            inputs.cutoffs, inputs.clean, inputs.primary_cohort, inputs.matrix_upload
        ),
        check_baseline_scores(inputs.evaluation, inputs.tables, known, primekg, inputs.crosswalk),
    ]


def main() -> int:
    inputs = load_inputs()
    con = connect(MATRIX_DB)
    try:
        results = run_audit(inputs, con, KG_CSV)
    finally:
        con.close()
    for result in results:
        print(
            f"{result.name:<32} rows {result.rows_checked:>4}  violations {len(result.violations)}"
        )
        for violation in result.violations[:VIOLATIONS_SHOWN_MAX]:
            print(f"    {violation.row}: {violation.reason}")
        hidden = len(result.violations) - VIOLATIONS_SHOWN_MAX
        if hidden > 0:
            print(f"    ... and {hidden} more")
    print(NOT_CHECKED)
    return 1 if any(result.violations for result in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
