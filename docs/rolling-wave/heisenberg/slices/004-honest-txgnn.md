---
slice: 004-honest-txgnn
status: in progress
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

- **004b (branch `feat/004b-explain-txgnn-coverage`, from `feat/new-agent`, which holds 004a).** Python only, under `services/stage1/`. Nothing is downloaded, trained or run in the container: it reads the score files the T3 smoke run already saved.
  - **Execution shape: local only, no subagents.** The slice is one reporting module that reads a frozen score table, plus a small module that pins that table. Both are tightly coupled to the same eligibility rule and data shapes, so there was no disjoint ownership to hand out.
  - **Branch base.** From `feat/new-agent`, not `develop`: 004b requires 004a, and 004a is merged into `feat/new-agent` only (checked: `origin/develop` does not contain commit `5267993`).
  - `txgnn_scores.py` and `config/txgnn_dev_scores.json` are the frozen table. It is the 19 per-disease Parquet files from the saved smoke run (`data/txgnn_out/`, 7,957 drugs each), pinned by SHA-256 and loaded as one table, id `txgnn-dev-scores-7a4d24c36739`. The record ties the table to checkpoint `txgnn-40be1a9c43f3` (its status when frozen, `exploratory`) and says that tie is `inferred`: no score file records which weights made it. Per disease it holds what the run reported: known indications in PrimeKG (every split), how many were in the graph the model scored with, and the borrowing weight. Freezing refuses a conflicting checkpoint, files that score different drugs or one drug twice, run reports that disagree with the scores, and two diseases on one node. Loading refuses a file that is missing or no longer matches its hash.
  - `txgnn_coverage.py`: `txgnn_coverage(sources, scores, query)` takes a name, synonym or MONDO id through the 003a lookup and ends in one of `ok`, `choose` (ambiguous or close name: choices, no table), `unresolved`, `not_in_txgnn_graph` (no PrimeKG node) or `not_in_frozen_table` (a node the table never scored). An `ok` result carries:
    - `node`: the PrimeKG node, whether it is merged, its member MONDO ids, and `subtype_resolvable` (false when merged) with a note.
    - `evidence`: known indications, how many the model saw, borrowing weight, and a low-confidence flag with its reasons.
    - `coverage`: native, eligible and omitted counts (omitted split by reason), curated and unscored-curated counts, and the shared, TxGNN-only and MATRIX-only counts.
    - `eligible`: every TxGNN row that maps to one curated drug, with the TxGNN score as given (null stays null), its native rank and its rank among eligible rows, whether PrimeKG lists it as a known indication, whether MATRIX scores it too, and whether MATRIX holds the pair as a training label (a trained pair is never scored).
    - `omitted`: every other TxGNN row, each with a reason.
    - `unscored_by_txgnn`: curated drugs TxGNN has no score for, each with a reason and a null score.
  - Run it: `uv run python -m stage1.txgnn_coverage "rheumatoid arthritis" --out data/examples/rheumatoid-arthritis.txgnn-coverage.json` (about 3 seconds). Rebuild the record: `uv run python -m stage1.txgnn_scores` (about 5 seconds; it re-checks the 004a checkpoint).
  - **What it found, for rheumatoid arthritis.** TxGNN scores 7,957 drugs. 1,641 map to one curated drug and 6,316 are omitted: 6,311 are not on the curated list (Harmaline, native rank 3, is one), 4 are deleted from it, and 1 is ambiguous. 285 curated drugs have no TxGNN score (230 have no TxGNN node, 53 have no DrugBank id, 2 are the ambiguous pair). MATRIX scores 1,678 curated drugs for the disease: 1,483 are shared, 158 are TxGNN only and 195 are MATRIX only. Of the 158 TxGNN-only drugs, 66 are pairs MATRIX trained on (45 known positives, 21 known negatives): it knows them but never scores them, so only 92 are truly absent from MATRIX. Reading 158 as "MATRIX has nothing on these" would be wrong, and 003b has to keep the two apart. The disease has 68 known indications, 60 in the graph the model saw, and borrows 0.2.
  - **The two cases the contract asks to inspect.** Rett syndrome has no known indication, borrows 0.9, and is flagged low confidence, yet its table has the same shape as rheumatoid arthritis's (1,641 eligible rows): the evidence block is the only place the weakness shows. Parkinson disease is a merged node of 18 MONDO diseases, and a second member (`MONDO:0011764`) returns exactly the same rows.
  - **Decisions made here, each open to change:**
    - "One frozen development score table" means the 19 saved files pinned together and read as one table, not a new consolidated file: a re-written Parquet would not hash the same twice.
    - Eligibility is 003a's rule, reused. The DrugBank-to-drug mapping adds two rules: a deleted entry never hides a live one, and a DrugBank id the list gives to two live drugs is omitted as `ambiguous_drug_mapping` and listed for both, never resolved. Only DB00151 triggers it (Cysteine `EC:00418`, L-cysteine `EC:01868`).
    - Low confidence means no known indication in the graph the model saw, or a borrowing weight over 0.5. The spec's second condition (best similar-disease similarity under 0.3) is not applied, because the frozen table carries no similarities.
    - The flag uses the count the model saw, not every known indication: held-out edges do not help the model score the disease.
    - Shared means both models give a score. A drug MATRIX holds only as a training label is counted as TxGNN only but marked (`matrix_label`, and `n_txgnn_only_matrix_labelled`), using 003a's own label reader. This was found by checking the example, not planned: the first version reported all 158 as unknown to MATRIX.
    - Shared coverage is for the MONDO disease asked about, because MATRIX is keyed by MONDO id. Two members of a merged node share TxGNN's scores but can differ in what MATRIX scores for each.
    - The checkpoint status is the one recorded at freezing, not re-checked on each run (hashing the 1.58 GB bundle takes about 5 seconds).
  - **Found, not fixed:**
    - The frozen table covers only the 19 development diseases. Any other disease gets `not_in_frozen_table`; scoring more needs the container.
    - The scores' tie to the checkpoint is inferred, so the table is `exploratory` and excluded from a clean temporal comparison, as 004a found for the checkpoint.
    - In TxGNN's raw table many drugs share an identical score: up to 33 of the top 50 rows tie (ulcerative colitis), and ranks among them follow drug order, not evidence. They are mostly experimental compounds the curated list removes. In the curated view at most 4 of the top 50 rows tie (Duchenne muscular dystrophy, Huntington disease and Friedreich ataxia). Ranks among ties are still arbitrary, and `rank_eligible` does not say so.
    - The drug list gives DB00151 to two live drugs (Cysteine and L-cysteine); it looks like a duplicate entry. Audit before the eligibility policy settles, alongside the deleted-reason findings from 003a.
    - The borrowing weights come from a separate container run (`similar_diseases.py`) that is not in the frozen record's own hash chain; they are checked against TxGNN's formula in the tests, not re-derived.

## Test Notes

- **004a:**
  - `services/stage1/tests/test_txgnn_checkpoint.py` (31 tests, a hand-built checkpoint of small files; always runs). Matching files with an inferred split give `exploratory` and `excluded`; a fully documented record gives `verified` and `eligible`; a known cutoff alone does not verify an inferred split. A changed model file, a same-size file with other content and a wrong-length file are each a conflict (the last without hashing it); a missing file is unverified, not a conflict. A changed model setting is named. A config that would run code is refused and the code is not run. Script settings are read from literals, positional arguments, command-line defaults and a bare `prepare_split()`; the old smoke defaults and each other wrong split or seed are conflicts; a script that never loads a split is not listed. The report carries the record and leaves it unchanged, and the command line exits 1 only on a conflict. The committed record's id matches the model hash, still says `inferred` and `unknown` where it should, and every real container script in the repo loads the weights as the record says.
  - `services/stage1/tests/test_txgnn_checkpoint_real.py` (2 tests on the real downloaded files; skipped if the weights are not on the machine; about 5 seconds). Every hash and the model settings match the committed record, and the real checkpoint is `exploratory` and `excluded` for exactly three reasons: the split and seed, the data cutoff and the graph release.
  - Sixteen deliberate breakages (hash not checked, size not checked, an inferred split counted as verified, a missing file made a conflict, the config comparison skipped, `pickle.load` in place of the safe reader, the seed ignored, a bare `prepare_split()` not defaulted, a command-line default ignored, an unknown cutoff ignored, a conflict not outranking an unverified fact, eligibility for an exploratory checkpoint, the positional seed not read, reasons dropped, a missing value treated as known, the graph-release finding dropped) were put in one at a time. Two survived the first pass (size check, the "not known" wording) and got tests; none survives now.
  - Whole stage1 suite: 97 pass (66 before), `ruff check` and `ruff format --check` clean. The old `smoke_test.py` from the previous commit, run through the checker, is reported as a conflict (`split is 'complex_disease', the record says 'full_graph'; seed is 42, the record says 1`).
- Not covered: whether the weights really were trained on `full_graph`, seed 1 (see above); loading the model or scoring anything (the container was only asked for versions and TxGNN's source); the data cutoff; Python tests still do not run in CI; any checkpoint other than this one.
- **004b:**
  - `services/stage1/tests/test_txgnn_scores.py` (15 tests, hand-built score files; always runs). Freezing pins each file's hash and size, records what the run saw per disease, ties the table to the checkpoint and its status, and gives a table id that follows the contents. It refuses a conflicting checkpoint, wrong columns, two diseases in one file, a drug scored twice, a different drug set, a disease missing from a run report, run reports that disagree with the scores, a disease that does not map to its node, and two diseases on one node. Loading refuses a same-size file with other numbers, a file of another size, and a missing file.
  - `services/stage1/tests/test_txgnn_coverage.py` (26 tests, the 003a hand-built world plus a hand-made frozen table in which every awkward case occurs once; always runs). A covered disease names its node, scores and checkpoint. The curated view keeps mapped drugs in TxGNN order with native and eligible ranks. Every native row is kept or omitted with a reason, and the deleted reason equals the one the MATRIX table gives. A deleted entry never hides a live one; a shared DrugBank id is reported and listed for both drugs, not guessed. A missing score stays null, is not ranked, and is `null` (not `NaN`) in the JSON. Curated drugs TxGNN cannot score are listed with a null score and a reason. Native, shared, TxGNN-only and MATRIX-only counts add up. A drug MATRIX trained on is marked, not read as unknown to MATRIX. The zero-edge disease is flagged and the covered one is not; the flag's boundaries (one edge, exactly half) and its use of the count the model saw are pinned. A merged node says it cannot name a subtype, and its two member ids return identical TxGNN rows while their MATRIX overlap differs. A disease with no node, a node the table never scored, an ambiguous name, a close name, an unknown name and a missing crosswalk each give their own result.
  - `services/stage1/tests/test_txgnn_coverage_real.py` (10 tests on the real frozen table, MATRIX store and drug list; skipped if absent; about 9 seconds). Rebuilding the record from the real files gives the committed record exactly. All 19 development diseases account for all 7,957 native rows. Rheumatoid arthritis matches an independent pandas recount (1,641 eligible, 6,316 omitted by reason, 285 unscored curated) and a direct DuckDB query (1,678 / 1,483 / 158 / 195, with 66 of the 158 being MATRIX labels). Native ranks equal the order of the scores, and Harmaline is dropped as not on the list. Exactly five diseases are flagged low confidence. All 19 recorded borrowing weights match 0.7·exp(−0.7·n)+0.2 within 0.001 and every known-indication count matches its table. Parkinson disease is a merged node of 18 and a second member returns identical rows. Idiopathic pulmonary fibrosis has no TxGNN node.
  - Forty-one deliberate breakages were put in one at a time (a reason dropped, a null score made zero or ranked, deleted drugs made eligible, an ambiguous id picked silently, a deleted entry shadowing a live one, the merged flag or note lost, the zero-edge flag or its threshold changed, the flag counting held-out edges, shared counted wrongly, MATRIX-only forgotten, null drugs left out of the list, no-node or unfrozen diseases reported as ok, the crosswalk guard removed, a close name auto-picked, the hash or missing-file check skipped on load, a conflicting checkpoint or disagreeing reports or a wrong node accepted when freezing, the table id ignoring contents, the wrong column read, MATRIX labels ignored or miscounted, and others). One survived the first 37 (a close name auto-picked) and got a test; none survives now. A fixture mistake in the new tests (a node id that does not match its MONDO number) was found by a failing test and fixed in the test.
  - Whole stage1 suite: 148 pass (97 before), `ruff check` and `ruff format --check` clean. The real example (`data/examples/rheumatoid-arthritis.txgnn-coverage.json`, 1.6 MB, git-ignored like 003a's) was read through by hand: the top rows, the four deleted drugs, the shared-id drug and the null-score list match what the tests assert.
  - Not covered: any score from the container (no scoring was run); any disease outside the 19; whether the frozen scores were made by this checkpoint (inferred); TxGNN's rarity formula against its source (only the 19 recorded values); the similarity half of the spec's low-confidence rule; the join with MATRIX (003b); Python tests still do not run in CI.
  - Review focus: the two DrugBank mapping rules, whether the count the model saw is the right basis for the flag, the 0.5 threshold, and the wording of `matrix_label` before 003b builds on it.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
