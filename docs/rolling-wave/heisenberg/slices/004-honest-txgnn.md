---
slice: 004-honest-txgnn
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 004. Validate the TxGNN checkpoint and flag low-confidence rankings

## Purpose

Settle what the TxGNN model actually is, what it may have seen in training, and where it can and cannot be trusted.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 004a

**Identify the TxGNN checkpoint.** Requires 003a.

Record graph, split, seed evidence, weights hash and model version. Reconcile the smoke-script defaults with the checkpoint evidence. Record uncertainty and eligibility for historical evaluation.

**Review and test.** A conflicting configuration is flagged. An unverifiable model remains exploratory and can be excluded from a clean temporal comparison.

### 004b

**Explain TxGNN coverage.** Requires 004a.

Use one frozen development score table to apply curated-drug eligibility and report merged nodes, native and shared coverage, known indication count and borrowing weight.

**Review and test.** Inspect a covered and a zero-edge disease. Every omitted row has a reason and missing scores remain null. Show why a merged-node prediction cannot identify a subtype.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2b).

## Implementation Notes

- **004a (branch `feat/004a-identify-txgnn-checkpoint`, from `feat/new-agent`, which holds 001, 002 and 003a).** Python only, under `services/stage1/`. Nothing is downloaded or trained; it reads the weights and graph already on disk.
  - `config/txgnn_checkpoint.json` is the declared record (committed: hashes and facts, no data). Checkpoint id `txgnn-40be1a9c43f3` (the first 12 hex digits of `model.pt`'s SHA-256). It holds the bundle, `model.pt` and `config.pkl` hashes and sizes; the model settings from `config.pkl`; the TxGNN version (0.0.3), code commit (`0e0203c`), torch and DGL versions; the PrimeKG `node.csv` and `kg.csv` hashes and the two Dataverse file ids TxGNN's downloader reads; the training split and seed; and a list of known unknowns. Each uncertain fact carries a basis: `observed`, `documented`, `inferred` or unknown.
  - `txgnn_checkpoint.py`: `verify_checkpoint(record)` checks the record against the files and against the container scripts and returns one of three statuses. `conflict`: something checked disagrees (a hash or size, the model settings, or a script that would load the weights with another split or seed). `exploratory`: nothing disagrees but part of the record cannot be verified. `verified`: everything is observed or documented. Only `verified` is `eligible` for a clean temporal comparison; anything else is `excluded`, with the reasons listed.
  - It reads `config.pkl` with an unpickler that refuses every class, so a file that holds code is a conflict and is not run. (TxGNN's own `load_pretrained` calls plain `pickle.load`.)
  - It reads each container script's split and seed from its source without running it: a literal in `prepare_split(...)`, otherwise the command-line default, otherwise TxGNN's own default (`complex_disease`, seed 42).
  - Run it: `uv run python -m stage1.txgnn_checkpoint --out data/examples/txgnn-checkpoint.json` (about 5 seconds, mostly hashing the 1.58 GB bundle). Exit code 1 only on a conflict.
  - **What it found.** `docker/txgnn/smoke_test.py` defaulted to `complex_disease`, seed 42, which are TxGNN's library defaults. The bundle is named `full_graph_split1_eval.pkl`, and `similar_diseases.py` already used `full_graph`, seed 1. Reconciled: the smoke defaults are now `full_graph` and 1. The recorded smoke runs were not affected, because their logs show `split prepared (full_graph, seed 1)`: the run was started with those options, so only the default was wrong. The checker flags the old file as a conflict and passes the new one.
  - **The real checkpoint comes out `exploratory`, excluded from a clean temporal comparison.** Every hash and the model settings match. Three things stay unverified: the split and seed (inferred from a file name; nothing in `model.pt` or `config.pkl` records them), the date the training data stops, and which PrimeKG release the downloader's file ids point to.
  - **Decisions made here, each open to change:**
    - A name or a date is never enough for `verified`. A basis of `inferred` or unknown keeps the checkpoint exploratory even if every file matches.
    - A file that is missing from this machine is unverified, not a conflict.
    - The licence of the weights is recorded as unchecked (the Google Drive file states none). Redistribution is not part of this slice.
- **Found, not fixed:**
  - `data/raw/txgnn_primekg/edges.csv` is an empty file on this machine (the downloader fetched it, and TxGNN reads `kg.csv` and `node.csv`). It is not in the record.
  - The independent check that would settle the split and seed is not run: score the held-out 5% of a `full_graph`, seed 1 split and compare their ranks with the training edges, using a different seed as the negative control. It needs many diseases (about 20 minutes per 1,000) and the `full_graph` split with seed 1 on every disease with an indication. Left as the way to move this checkpoint from `exploratory` to `verified`.

## Test Notes

- **004a:**
  - `services/stage1/tests/test_txgnn_checkpoint.py` (31 tests, a hand-built checkpoint of small files; always runs). Matching files with an inferred split give `exploratory` and `excluded`; a fully documented record gives `verified` and `eligible`; a known cutoff alone does not verify an inferred split. A changed model file, a same-size file with other content and a wrong-length file are each a conflict (the last without hashing it); a missing file is unverified, not a conflict. A changed model setting is named. A config that would run code is refused and the code is not run. Script settings are read from literals, positional arguments, command-line defaults and a bare `prepare_split()`; the old smoke defaults and each other wrong split or seed are conflicts; a script that never loads a split is not listed. The report carries the record and leaves it unchanged, and the command line exits 1 only on a conflict. The committed record's id matches the model hash, still says `inferred` and `unknown` where it should, and every real container script in the repo loads the weights as the record says.
  - `services/stage1/tests/test_txgnn_checkpoint_real.py` (2 tests on the real downloaded files; skipped if the weights are not on the machine; about 5 seconds). Every hash and the model settings match the committed record, and the real checkpoint is `exploratory` and `excluded` for exactly three reasons: the split and seed, the data cutoff and the graph release.
  - Sixteen deliberate breakages (hash not checked, size not checked, an inferred split counted as verified, a missing file made a conflict, the config comparison skipped, `pickle.load` in place of the safe reader, the seed ignored, a bare `prepare_split()` not defaulted, a command-line default ignored, an unknown cutoff ignored, a conflict not outranking an unverified fact, eligibility for an exploratory checkpoint, the positional seed not read, reasons dropped, a missing value treated as known, the graph-release finding dropped) were put in one at a time. Two survived the first pass (size check, the "not known" wording) and got tests; none survives now.
  - Whole stage1 suite: 97 pass (66 before), `ruff check` and `ruff format --check` clean. The old `smoke_test.py` from the previous commit, run through the checker, is reported as a conflict (`split is 'complex_disease', the record says 'full_graph'; seed is 42, the record says 1`).
- Not covered: whether the weights really were trained on `full_graph`, seed 1 (see above); loading the model or scoring anything (the container was only asked for versions and TxGNN's source); the data cutoff; Python tests still do not run in CI; any checkpoint other than this one.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
