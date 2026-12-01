"""003a: check one candidate row against the pinned MATRIX shards, not the DuckDB store.

The store is built from the shards, so reading the store back proves nothing. This reads the raw
Parquet files named in the manifest, recomputes the row's rank from them, and checks the shard's
SHA-256 against the manifest.
"""

import json
from dataclasses import dataclass
from pathlib import Path

import duckdb

from stage1.candidates import TRIAL_FLAGS, VARIANT_COLUMNS, Candidate
from stage1.fetch_reference import sha256
from stage1.matrix_store import KNOWN_FLAGS
from stage1.paths import RAW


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
    manifest = json.loads(manifest_path.read_text())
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
