"""004b: the frozen development score table.

TxGNN's scores for the development diseases were produced once by `docker/txgnn/smoke_test.py`,
one Parquet file per disease. This module pins them. `config/txgnn_dev_scores.json` holds each
file's SHA-256, the checkpoint the scores are tied to, and what the scoring run recorded about each
disease: its known indications, how many of them the model could see, and how much of the disease's
embedding it borrows from similar diseases. `load_frozen_scores` refuses files that no longer match,
so every coverage report reads the same scores and a changed file is an error, not a new answer.

The scores are only as trustworthy as the checkpoint, which 004a found `exploratory`.

Rebuild the record (needs the score files, the two run reports beside them, and the TxGNN weights
for the checkpoint check):  uv run python -m stage1.txgnn_scores
"""

import argparse
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import pandas as pd

from stage1.crosswalk import PrimeKGCrosswalk
from stage1.fetch_reference import sha256
from stage1.paths import ROOT, TXGNN_OUT
from stage1.txgnn_checkpoint import RECORD as CHECKPOINT_RECORD
from stage1.txgnn_checkpoint import CheckpointReport, verify_checkpoint

RECORD = ROOT / "config" / "txgnn_dev_scores.json"
DISEASES_CSV = ROOT / "config" / "test_diseases.csv"
SMOKE_REPORT = "txgnn_smoke_report.csv"  # n_known and in_train per disease, from the scoring run
SIMILAR_DISEASES = "txgnn_similar_diseases.csv"  # borrow_weight per disease, from a second run
SCORE_COLUMNS = {
    "drug_idx",
    "indication",
    "contraindication",
    "rank",
    "known_indication",
    "disease_idx",
    "drug_id",
    "drug_name",
}


class FrozenTableError(ValueError):
    """The score files and the frozen record disagree, or the files cannot be frozen."""


@dataclass(frozen=True)
class FrozenScores:
    record: dict
    frame: pd.DataFrame  # every frozen disease's rows, with a `node_id` column

    @property
    def table_id(self) -> str:
        return self.record["table_id"]

    def entry_for_node(self, node_id: str) -> dict | None:
        """What the scoring run recorded for a PrimeKG disease node, or None if it was not scored."""
        for entry in self.record["diseases"].values():
            if entry["node_id"] == node_id:
                return entry
        return None

    def rows_for_node(self, node_id: str) -> pd.DataFrame:
        return self.frame[self.frame["node_id"] == node_id]


def _table_id(files: dict[str, str]) -> str:
    listing = "\n".join(f"{name} {digest}" for name, digest in sorted(files.items()))
    return "txgnn-dev-scores-" + hashlib.sha256(listing.encode()).hexdigest()[:12]


def _read_scores(path: Path) -> pd.DataFrame:
    frame = pd.read_parquet(path)
    if set(frame.columns) != SCORE_COLUMNS:
        raise FrozenTableError(f"{path.name} has columns {sorted(frame.columns)}")
    if frame["disease_idx"].nunique() != 1:
        raise FrozenTableError(f"{path.name} holds more than one disease")
    if not frame["drug_id"].is_unique:
        raise FrozenTableError(f"{path.name} scores a drug more than once")
    return frame


def _run_facts(scores_dir: Path, name: str) -> tuple[pd.Series, pd.Series]:
    """The two saved run reports, one row per disease name. A missing disease is an error."""
    out = []
    for file in (SMOKE_REPORT, SIMILAR_DISEASES):
        table = pd.read_csv(scores_dir / file).set_index("disease")
        if name not in table.index:
            raise FrozenTableError(f"{file} has no row for {name!r}")
        out.append(table.loc[name])
    return out[0], out[1]


def freeze_scores(
    scores_dir: Path,
    diseases: pd.DataFrame,
    crosswalk: PrimeKGCrosswalk,
    checkpoint: CheckpointReport,
) -> dict:
    """Build the record for every development disease that has a PrimeKG node."""
    if checkpoint.status == "conflict":
        raise FrozenTableError("the checkpoint record conflicts with its files; not freezing")

    entries: dict[str, dict] = {}
    drug_ids: list | None = None
    for row in diseases.dropna(subset=["txgnn_node_id"]).itertuples(index=False):
        path = scores_dir / f"txgnn_{row.mondo_id.replace(':', '_')}.parquet"
        frame = _read_scores(path)
        if drug_ids is None:
            drug_ids = list(frame["drug_id"])
        elif list(frame["drug_id"]) != drug_ids:
            raise FrozenTableError(f"{path.name} scores a different set of drugs")

        node = crosswalk.disease(row.mondo_id)
        if node is None or node.node_id != row.txgnn_node_id:
            raise FrozenTableError(
                f"{row.mondo_id} does not map to PrimeKG node {row.txgnn_node_id}"
            )
        smoke, similar = _run_facts(scores_dir, row.name)
        known = int(frame["known_indication"].sum())
        if known != smoke["n_known"] or similar["known_indications"] != smoke["in_train"]:
            raise FrozenTableError(
                f"{row.name}: the saved run reports disagree on known indications"
            )
        entries[row.mondo_id] = {
            "name": row.name,
            "node_id": node.node_id,
            "file": path.name,
            "bytes": path.stat().st_size,
            "sha256": sha256(path),
            "txgnn_disease_idx": int(frame["disease_idx"].iloc[0]),
            "known_indications": known,  # PrimeKG indication edges, every split
            "known_in_training_graph": int(smoke["in_train"]),  # what the model could see
            "borrow_weight": float(similar["borrow_weight"]),
        }
    if len({e["node_id"] for e in entries.values()}) != len(entries):
        raise FrozenTableError("two development diseases share one PrimeKG node")

    return {
        "table_id": _table_id({e["file"]: e["sha256"] for e in entries.values()}),
        "n_drugs": len(drug_ids or []),
        "checkpoint": {
            "id": checkpoint.checkpoint_id,
            "status_at_freeze": checkpoint.status,
            "clean_temporal_comparison": checkpoint.clean_temporal_comparison,
            "link_basis": "inferred",
            "link_evidence": (
                "No score file records which weights made it. This checkpoint's weights are the "
                "only ones downloaded on this machine, so the tie is inferred."
            ),
        },
        "scoring_run": {
            "split": "full_graph",
            "seed": 1,
            "basis": "observed",
            "evidence": "txgnn_smoke_all.log: 'split prepared (full_graph, seed 1)'. The graph the "
            "model saw when scoring is this split's training graph; that is what "
            "`known_in_training_graph` and `borrow_weight` describe.",
        },
        "diseases": entries,
    }


def load_frozen_scores(record: dict | None = None, scores_dir: Path = TXGNN_OUT) -> FrozenScores:
    record = record or json.loads(RECORD.read_text())
    frames = []
    for entry in record["diseases"].values():
        path = scores_dir / entry["file"]
        if not path.is_file():
            raise FrozenTableError(f"{entry['file']} is not in {scores_dir}")
        if path.stat().st_size != entry["bytes"] or sha256(path) != entry["sha256"]:
            raise FrozenTableError(
                f"{entry['file']} no longer matches frozen table {record['table_id']}"
            )
        frames.append(_read_scores(path).assign(node_id=entry["node_id"]))
    return FrozenScores(record, pd.concat(frames, ignore_index=True))


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Freeze the TxGNN development scores (004b).")
    parser.add_argument("--scores-dir", type=Path, default=TXGNN_OUT)
    parser.add_argument("--out", type=Path, default=RECORD)
    args = parser.parse_args(argv)

    checkpoint = verify_checkpoint(json.loads(CHECKPOINT_RECORD.read_text()))
    record = freeze_scores(
        args.scores_dir,
        pd.read_csv(DISEASES_CSV, dtype=str),
        PrimeKGCrosswalk.from_csv(),
        checkpoint,
    )
    args.out.write_text(json.dumps(record, indent=2) + "\n")
    print(f"{record['table_id']}: {len(record['diseases'])} diseases x {record['n_drugs']} drugs")
    print(f"checkpoint {checkpoint.checkpoint_id}: {checkpoint.status}")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
