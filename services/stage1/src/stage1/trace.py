"""Check a candidate row against the pinned inputs, not the stores built from them.

003a: `trace_candidate` reads the raw MATRIX Parquet shards named in the manifest, recomputes the
row's rank from them, and checks the shard's SHA-256 against the manifest. The DuckDB store is
built from the shards, so reading it back would prove nothing.

003b: `trace_combined_row` does that for the MATRIX block, reads the frozen TxGNN score file for
the TxGNN block (hash, score, flag, native rank), and checks that both inputs name the same drug
through the drug list: the join key.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import duckdb
import pandas as pd

from stage1.candidates import TRIAL_FLAGS, VARIANT_COLUMNS, Candidate
from stage1.combine import CombinedResult, CombinedRow, _percentile
from stage1.fetch_reference import sha256
from stage1.matrix_store import KNOWN_FLAGS
from stage1.paths import RAW, TXGNN_OUT
from stage1.txgnn_scores import FrozenScores


@dataclass(frozen=True)
class Trace:
    ok: bool
    shard: str | None  # the file the row was found in
    problems: list[str]


def trace_candidate(
    candidate: Candidate,
    mondo_id: str,
    *,
    snapshot_id: str,
    matrix_dir: Path = RAW / "matrix_scores",
    manifest_path: Path = RAW / "matrix_manifest.json",
) -> Trace:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    problems: list[str] = []
    if manifest["revision"] != snapshot_id:
        problems.append(f"result says revision {snapshot_id}, manifest says {manifest['revision']}")

    shards = str(matrix_dir / "data" / "scores" / "*.parquet")
    column = VARIANT_COLUMNS[candidate.score_variant]
    flags = (*KNOWN_FLAGS, *TRIAL_FLAGS)
    found = duckdb.execute(
        f"SELECT filename, source, {column}, {', '.join(flags)} "
        "FROM read_parquet(?, filename = true) WHERE target = ? AND source_ec_id = ? "
        "AND untransformed_treat_score IS NOT NULL",
        [shards, mondo_id, candidate.drug_ec_id],
    ).fetchall()
    if len(found) != 1:
        return Trace(False, None, [*problems, f"found {len(found)} raw rows, expected 1"])

    shard, source, score, *raw_flags = found[0]
    if source != candidate.drug_curie:
        problems.append(f"drug id is {source} in the shard, {candidate.drug_curie} in the row")
    if score != candidate.score:
        problems.append(f"{column} is {score} in the shard, {candidate.score} in the row")
    shown = {**candidate.known_flags, **candidate.trial_flags}
    problems += [
        f"{name} is {raw} in the shard, {shown[name]} in the row"
        for name, raw in zip(flags, raw_flags, strict=True)
        if raw != shown[name]
    ]

    # Same order the store uses: higher score first, ties broken by drug id.
    (rank,) = duckdb.execute(
        f"SELECT count(*) + 1 FROM read_parquet(?) WHERE target = ? "
        f"AND untransformed_treat_score IS NOT NULL AND "
        f"({column} > ? OR ({column} = ? AND source_ec_id < ?))",
        [shards, mondo_id, score, score, candidate.drug_ec_id],
    ).fetchone()
    if rank != candidate.rank_in_disease:
        problems.append(f"recomputed rank is {rank}, the row says {candidate.rank_in_disease}")

    expected = manifest["shards"].get(Path(shard).name, {}).get("sha256")
    if expected is None:
        problems.append(f"{Path(shard).name} is not in the manifest")
    elif sha256(shard) != expected:
        problems.append(f"{Path(shard).name} does not match its manifest SHA-256")

    return Trace(not problems, shard, problems)


@dataclass(frozen=True)
class CombinedTrace:
    ok: bool
    matrix: Trace | None  # the raw-shard check; None when the row has no MATRIX score
    txgnn_file: str | None  # the frozen score file the TxGNN block was found in
    problems: list[str]


def _matrix_candidate(row: CombinedRow) -> Candidate:
    side = row.matrix
    return Candidate(
        drug_ec_id=row.drug_ec_id,
        drug_name=row.drug_name,
        drug_curie=row.drug_curie,
        drugbank_id=row.drugbank_id,
        score_variant=side.score_variant,
        score=side.score,
        rank_in_disease=side.rank_in_disease,
        rank_among_candidates=None,
        eligible=row.eligible,
        eligibility_reason=row.eligibility_reason,
        already_known=any(side.known_flags.values()),
        known_flags=side.known_flags,
        trial_flags=side.trial_flags,
    )


def _open_txgnn(
    result: CombinedResult, scores: FrozenScores, scores_dir: Path
) -> tuple[Path | None, pd.DataFrame | None, list[str]]:
    """The frozen file for the result's node, re-read from disk after its hash is checked."""
    info = result.txgnn
    if info is None or info.source is None or info.node is None:
        return None, None, ["the result has no TxGNN table"]
    if info.source.table_id != scores.table_id:
        return (
            None,
            None,
            [f"result is from {info.source.table_id}, these scores are {scores.table_id}"],
        )
    entry = scores.entry_for_node(info.node.node_id)
    if entry is None:
        return None, None, [f"node {info.node.node_id} is not in the frozen table"]
    path = scores_dir / entry["file"]
    problems = (
        []
        if sha256(path) == entry["sha256"]
        else [f"{path.name} does not match its frozen SHA-256"]
    )
    return path, pd.read_parquet(path), problems


def _trace_txgnn(
    row: CombinedRow, result: CombinedResult, scores: FrozenScores, scores_dir: Path
) -> tuple[str | None, list[str]]:
    path, raw, problems = _open_txgnn(result, scores, scores_dir)
    if raw is None:
        return None, problems
    side = row.txgnn
    found = raw[raw["drug_id"] == side.drugbank_id]
    if len(found) != 1:
        return path.name, [*problems, f"found {len(found)} raw rows for {side.drugbank_id}"]

    record = found.iloc[0]
    if float(record["indication"]) != side.indication:
        problems.append(f"indication is {record['indication']} in the file, {side.indication} here")
    if float(record["contraindication"]) != side.contraindication:
        problems.append(f"contraindication is {record['contraindication']} in the file")
    if record["drug_name"] != side.txgnn_name:
        problems.append(f"drug name is {record['drug_name']} in the file, {side.txgnn_name} here")
    if bool(record["known_indication"]) != side.known_indication:
        problems.append(f"known_indication is {record['known_indication']} in the file")
    # Recompute the rank from the scores (ties kept in file order), not from the stored column.
    recomputed = raw["indication"].rank(ascending=False, method="first", na_option="bottom")
    rank = int(recomputed[found.index[0]])
    if rank != side.rank_native:
        problems.append(f"recomputed rank is {rank}, the row says {side.rank_native}")
    expected = _percentile(rank, int(raw["indication"].notna().sum()))
    if expected != side.percentile:
        problems.append(f"percentile is {expected} from the file, {side.percentile} here")
    return path.name, problems


def _trace_txgnn_gap(
    row: CombinedRow, result: CombinedResult, scores: FrozenScores, scores_dir: Path, drugbank
) -> list[str]:
    """A row with no TxGNN block: the file must really lack a score for the drug."""
    code = row.txgnn_reason
    if code not in ("no_drugbank_id", "not_a_txgnn_drug", "txgnn_score_is_null"):
        return []  # the other reasons are rules of the join, not facts about the file
    if code == "no_drugbank_id":
        return (
            [] if pd.isna(drugbank) else [f"the row says no DrugBank id; the list gives {drugbank}"]
        )
    _, raw, problems = _open_txgnn(result, scores, scores_dir)
    if raw is None:
        return problems
    found = raw[raw["drug_id"] == drugbank]
    if code == "not_a_txgnn_drug" and len(found):
        problems.append(f"the row says TxGNN has no {drugbank}, but the file scores it")
    if code == "txgnn_score_is_null" and not (len(found) == 1 and found["indication"].isna().all()):
        problems.append(f"the row says TxGNN's score for {drugbank} is null, but the file has one")
    return problems


def _trace_matrix_gap_and_labels(
    row: CombinedRow, mondo_id: str, curie, matrix_dir: Path
) -> list[str]:
    """What the raw shards say about the pair that the MATRIX block cannot: whether MATRIX scores
    the drug at all, how many drugs it scored (the percentile's population), and its label."""
    shards = str(matrix_dir / "data" / "scores" / "*.parquet")
    scored = duckdb.execute(
        "SELECT source_ec_id FROM read_parquet(?) WHERE target = ? "
        "AND untransformed_treat_score IS NOT NULL",
        [shards, mondo_id],
    ).df()["source_ec_id"]
    labels = duckdb.execute(
        "SELECT is_known_positive FROM read_parquet(?) WHERE target = ? AND source = ? "
        "AND untransformed_treat_score IS NULL",
        [shards, mondo_id, curie],
    ).fetchall()
    problems = []
    in_shard = row.drug_ec_id in set(scored)
    if in_shard != (row.matrix is not None):
        problems.append(
            f"MATRIX scores {row.drug_ec_id}: {in_shard}; the row has a block: {row.matrix is not None}"
        )
    if row.matrix is not None:
        expected = _percentile(row.matrix.rank_in_disease, len(scored))
        if expected != row.matrix.percentile:
            problems.append(
                f"MATRIX percentile is {expected} from the shards, {row.matrix.percentile} here"
            )
    raw_label = None if not labels else ("known_positive" if labels[0][0] else "known_negative")
    if raw_label != row.matrix_label:
        problems.append(f"MATRIX label is {raw_label} in the shards, {row.matrix_label} in the row")
    return problems


def trace_combined_row(
    row: CombinedRow,
    result: CombinedResult,
    drugs: pd.DataFrame,
    scores: FrozenScores | None = None,
    *,
    matrix_dir: Path = RAW / "matrix_scores",
    manifest_path: Path = RAW / "matrix_manifest.json",
    scores_dir: Path = TXGNN_OUT,
) -> CombinedTrace:
    """Trace each block of one joined row back to its own input, and the join key between them.

    `drugs` is the raw Every Cure drug list (`LocalSources.drugs`). A TxGNN block needs `scores`.
    Checked from the raw files: each block's values and its percentile, the drug identity, MATRIX's
    label, and the empty side of a one-model row (MATRIX really has no score, TxGNN really has no
    score or a null). Not re-derived: ranks among candidates, `known_basis`, eligibility and which
    list the row sits in, which are the join's own rules.
    """
    problems: list[str] = []
    matrix_trace = None
    if row.matrix is not None:
        matrix_trace = trace_candidate(
            _matrix_candidate(row),
            result.disease.mondo_id,
            snapshot_id=result.matrix.snapshot_id,
            matrix_dir=matrix_dir,
            manifest_path=manifest_path,
        )
        problems += [f"MATRIX: {item}" for item in matrix_trace.problems]

    txgnn_file = None
    if row.txgnn is not None:
        if scores is None:
            problems.append("TxGNN: the row has a TxGNN block but no frozen scores were given")
        else:
            txgnn_file, found = _trace_txgnn(row, result, scores, scores_dir)
            problems += [f"TxGNN: {item}" for item in found]

    if row.n_models != (row.matrix is not None) + (row.txgnn is not None):
        problems.append(
            f"n_models is {row.n_models}, the row has {(row.matrix is not None) + (row.txgnn is not None)} blocks"
        )

    # The join key: the drug list must say that this EC id is the MATRIX curie and the DrugBank id.
    listed = drugs[drugs["id"] == row.drug_ec_id]
    if len(listed) != 1:
        problems.append(f"{row.drug_ec_id} is in the drug list {len(listed)} times, expected once")
        return CombinedTrace(False, matrix_trace, txgnn_file, problems)
    entry = listed.iloc[0]
    if row.matrix is not None and entry["translator_id"] != row.drug_curie:
        problems.append(f"drug list gives {entry['translator_id']}, MATRIX row {row.drug_curie}")
    if row.txgnn is not None and entry["drugbank_id"] != row.txgnn.drugbank_id:
        problems.append(f"drug list gives {entry['drugbank_id']}, TxGNN {row.txgnn.drugbank_id}")
    expected_bank = None if pd.isna(entry["drugbank_id"]) else entry["drugbank_id"]
    if row.drugbank_id != expected_bank:
        problems.append(
            f"drug list gives {expected_bank} as the DrugBank id, the row {row.drugbank_id}"
        )
    if row.drug_name != entry["name"]:
        problems.append(f"drug list names it {entry['name']}, the row {row.drug_name}")
    if row.drug_curie != entry["translator_id"]:
        problems.append(f"drug list gives {entry['translator_id']}, the row {row.drug_curie}")

    # What each input says about the side the row leaves empty, and about MATRIX's label.
    problems += [
        f"MATRIX: {item}"
        for item in _trace_matrix_gap_and_labels(
            row, result.disease.mondo_id, entry["translator_id"], matrix_dir
        )
    ]
    if row.txgnn is None and scores is not None and result.txgnn is not None:
        problems += [
            f"TxGNN: {item}"
            for item in _trace_txgnn_gap(row, result, scores, scores_dir, entry["drugbank_id"])
        ]
    return CombinedTrace(not problems, matrix_trace, txgnn_file, problems)
