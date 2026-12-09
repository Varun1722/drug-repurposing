"""004a: say exactly which TxGNN checkpoint produced a score, and how far that claim can be trusted.

`config/txgnn_checkpoint.json` is the declared record: the weights' hashes, the graph's hashes, the
model version, and the training split and seed, each with the basis for believing it. This module
checks the record against the files on disk and against the container scripts that load the
weights, and it gives one answer:

  conflict     something that was checked disagrees with the record (a hash, the model config, or a
               script that would load the weights with another split or seed)
  exploratory  nothing disagrees, but part of the record cannot be verified (here: the split and
               seed come from a file name, and the data cutoff is unknown)
  verified     everything is observed or documented

A checkpoint that is not `verified` stays usable for exploration but is excluded from a clean
temporal comparison (005, 006).
"""

import argparse
import ast
import json
import pickle
from dataclasses import asdict, dataclass
from pathlib import Path

from stage1.fetch_reference import sha256
from stage1.paths import RAW, ROOT

RECORD = ROOT / "config" / "txgnn_checkpoint.json"
BUNDLE_DIR = RAW / "txgnn_weights"
GRAPH_DIR = RAW / "txgnn_primekg"
SCRIPT_DIR = ROOT / "docker" / "txgnn"

# What TxData.prepare_split uses when a script does not say (TxGNN 0.0.3, commit 0e0203c).
LIBRARY_DEFAULTS = {"split": "complex_disease", "seed": 42}
# Positions of split and seed in prepare_split(split, disease_eval_idx, seed, ...).
PREPARE_SPLIT_POSITIONS = {"split": 0, "seed": 2}

# A basis we can stand behind. "inferred" (from a name or a date) and "unknown" are not.
SOLID_BASES = {"observed", "documented"}

MATCH, CONFLICT, UNVERIFIED = "match", "conflict", "unverified"


@dataclass(frozen=True)
class Finding:
    check: str
    outcome: str  # match | conflict | unverified
    detail: str


@dataclass(frozen=True)
class CheckpointReport:
    checkpoint_id: str
    status: str  # verified | exploratory | conflict
    clean_temporal_comparison: str  # eligible | excluded
    reasons: list[str]  # why it is excluded; empty when eligible
    findings: list[Finding]
    record: dict  # the declared record, copied so a saved report stands alone


class _PlainPickle(pickle.Unpickler):
    """Reads plain values only. TxGNN itself calls pickle.load, which would run code in the file."""

    def find_class(self, module, name):
        raise pickle.UnpicklingError(f"refusing to load {module}.{name}")


def read_plain_pickle(path: Path) -> dict:
    with open(path, "rb") as f:
        return _PlainPickle(f).load()


def script_settings(path: Path) -> dict:
    """The split and seed a container script loads TxGNN with, read from its source.

    A literal in `prepare_split(...)` wins. A value that comes from the command line is read from
    that option's default. A `prepare_split` call that says nothing gets the library's own default.
    """
    tree = ast.parse(path.read_text(encoding="utf-8"))
    cli_defaults: dict = {}
    calls: list[ast.Call] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call) or not isinstance(node.func, ast.Attribute):
            continue
        if node.func.attr == "prepare_split":
            calls.append(node)
        elif node.func.attr == "add_argument" and node.args:
            first = node.args[0]
            if isinstance(first, ast.Constant) and first.value in ("--split", "--seed"):
                for kw in node.keywords:
                    if kw.arg == "default" and isinstance(kw.value, ast.Constant):
                        cli_defaults[first.value[2:]] = kw.value.value

    found: dict = {}
    for call in calls:
        for key, position in PREPARE_SPLIT_POSITIONS.items():
            given = {kw.arg: kw.value for kw in call.keywords}.get(key)
            if given is None and len(call.args) > position:
                given = call.args[position]
            if given is None:
                found[key] = LIBRARY_DEFAULTS[key]  # not passed: the library fills it in
            elif isinstance(given, ast.Constant):
                found[key] = given.value
            elif key in cli_defaults:
                found[key] = cli_defaults[key]  # passed from the command line
    return found


def _file_finding(label: str, path: Path, declared: dict) -> Finding:
    if not path.is_file():
        return Finding(label, UNVERIFIED, f"{path.name} is not on this machine")
    if path.stat().st_size != declared["bytes"]:
        return Finding(
            label,
            CONFLICT,
            f"{path.name} is {path.stat().st_size} bytes, record says {declared['bytes']}",
        )
    if sha256(path) != declared["sha256"]:
        return Finding(label, CONFLICT, f"{path.name} does not match its recorded SHA-256")
    return Finding(label, MATCH, f"{path.name} matches its recorded SHA-256")


def _config_finding(record: dict, bundle_dir: Path) -> Finding:
    path = bundle_dir / "TxGNNExplorer" / "config.pkl"
    if not path.is_file():
        return Finding("model_config", UNVERIFIED, "config.pkl is not on this machine")
    try:
        actual = read_plain_pickle(path)
    except (pickle.UnpicklingError, EOFError, ValueError) as err:
        return Finding("model_config", CONFLICT, f"config.pkl is not plain values: {err}")
    if actual != record["model_config"]:
        changed = sorted(
            k
            for k in actual.keys() | record["model_config"].keys()
            if actual.get(k) != record["model_config"].get(k)
        )
        return Finding("model_config", CONFLICT, f"config.pkl differs from the record in {changed}")
    return Finding("model_config", MATCH, "config.pkl holds exactly the recorded model settings")


def _script_findings(record: dict, script_dir: Path) -> list[Finding]:
    training = record["training"]
    findings = []
    for path in sorted(script_dir.glob("*.py")):
        settings = script_settings(path)
        if not settings:
            continue
        wrong = [
            f"{key} is {value!r}, the record says {training[key]!r}"
            for key, value in settings.items()
            if value != training[key]
        ]
        if wrong:
            findings.append(
                Finding(
                    f"script:{path.name}",
                    CONFLICT,
                    f"{path.name} would load the weights with a different split or "
                    f"seed: {'; '.join(wrong)}",
                )
            )
        else:
            findings.append(
                Finding(
                    f"script:{path.name}",
                    MATCH,
                    f"{path.name} uses split {settings.get('split')!r}, "
                    f"seed {settings.get('seed')!r}, as recorded",
                )
            )
    return findings


def _basis_finding(check: str, what: str, value, basis: str, evidence: str = "") -> Finding:
    if value is not None and basis in SOLID_BASES:
        return Finding(check, MATCH, f"{what} is {value} ({basis})")
    if value is None:
        return Finding(check, UNVERIFIED, f"{what} is not known")
    return Finding(check, UNVERIFIED, f"{what} ({value}) is only {basis}. {evidence}".strip())


def verify_checkpoint(
    record: dict,
    *,
    bundle_dir: Path = BUNDLE_DIR,
    graph_dir: Path = GRAPH_DIR,
    script_dir: Path = SCRIPT_DIR,
) -> CheckpointReport:
    findings = [
        _file_finding(f"weights:{name}", bundle_dir / name, declared)
        for name, declared in record["weights"]["files"].items()
    ]
    findings.append(_config_finding(record, bundle_dir))
    findings += [
        _file_finding(f"graph:{name}", graph_dir / name, declared)
        for name, declared in record["graph"]["files"].items()
    ]
    findings += _script_findings(record, script_dir)

    training = record["training"]
    split_seed = f"{training['split']!r} split with seed {training['seed']!r}"
    findings += [
        _basis_finding(
            "training:split_and_seed",
            "the training split and seed",
            split_seed,
            training["basis"],
            training["evidence"],
        ),
        _basis_finding(
            "training:data_cutoff",
            "the date the training data stops",
            training["data_cutoff"],
            training["data_cutoff_basis"],
        ),
        _basis_finding(
            "graph:release",
            "the PrimeKG release",
            record["graph"]["release"],
            record["graph"]["release_basis"],
        ),
    ]

    if any(f.outcome == CONFLICT for f in findings):
        status = "conflict"
    elif any(f.outcome == UNVERIFIED for f in findings):
        status = "exploratory"
    else:
        status = "verified"
    reasons = [f"{f.check}: {f.detail}" for f in findings if f.outcome != MATCH]
    return CheckpointReport(
        checkpoint_id=record["checkpoint_id"],
        status=status,
        clean_temporal_comparison="eligible" if status == "verified" else "excluded",
        reasons=reasons,
        findings=findings,
        record=record,
    )


def to_json(report: CheckpointReport) -> str:
    return json.dumps(asdict(report), indent=2)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check the TxGNN checkpoint record (004a).")
    parser.add_argument("--record", type=Path, default=RECORD)
    parser.add_argument("--out", type=Path, help="write the full report here as JSON")
    args = parser.parse_args(argv)

    report = verify_checkpoint(json.loads(args.record.read_text()))
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(to_json(report))
    print(f"{report.checkpoint_id}: {report.status}")
    for f in report.findings:
        print(f"  {f.outcome:<10} {f.check:<34} {f.detail}")
    print(f"clean temporal comparison: {report.clean_temporal_comparison}")
    if args.out:
        print(f"wrote {args.out}")
    return 1 if report.status == "conflict" else 0


if __name__ == "__main__":
    raise SystemExit(main())
