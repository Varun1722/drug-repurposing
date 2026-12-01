---
slice: 003-candidate-service
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 003. Serve ranked drug candidates for a disease from MATRIX and TxGNN

## Purpose

Finish Stage 1 task T4: resolve a disease safely and return ranked candidates with each model's own scores, known-treatment flags and provenance.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 003a

**Trace a MATRIX candidate.** Requires 002a.

Use the existing MONDO resolver and MATRIX store locally. For rheumatoid arthritis as a development example, return drug identity, score variant, within-disease rank, eligibility, known-use flags and snapshot ID. Keep known controls separately.

**Review and test.** Trace one row back to the pinned data. Exercise five development inputs including a normal query, synonym, ambiguous name, merged node and uncovered disease. Return choices for ambiguity and a coverage result for no matches.

### 003b

**Combine the candidate tables.** Requires 003a, 004b.

Join by normalized drug and disease identifiers and retain each method’s own scores, ranks, percentiles, flags and versions. Support the MATRIX-only case.

**Review and test.** Trace a shared candidate to both inputs. A drug covered by only one model survives the join and known controls stay separate.

### 003c

**Serve the candidate table.** Requires 003b.

Expose the settled Python contract through async submit/poll and a thin TypeScript adapter. Preserve the local function as the scientific reference.

**Review and test.** Submit one disease via the adapter and compare the returned table with local output. An unknown job or failed scorer returns an explicit status.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2a).

## Implementation Notes

- **003a (branch `feat/003a-trace-matrix-candidate`, from `feat/new-agent`, which holds 001 and 002a).** Python only, under `services/stage1/`.
  - `candidates.py`: `matrix_candidates(sources, query, variant="transformed", top_k=100)`. It uses the existing `DiseaseLookup` and `MatrixStore` and the Every Cure drug list. A query ends in one of four states: `ok`, `choose` (an ambiguous or close name returns choices and no table), `not_covered` (the disease resolved but MATRIX scores no drug for it; the result is a coverage count) or `unresolved`.
  - Each row carries drug identity (EC id, name, CURIE, DrugBank id), the score variant (`transformed` or `raw`) with its score, `rank_in_disease` (among every drug MATRIX scored for the disease), `rank_among_candidates`, `eligible` with a reason, `already_known`, the known-use flags and the four trial flags. The result carries `snapshot_id` (the MATRIX revision from `matrix_manifest.json`) and the disease-list and drug-list revisions.
  - Known controls stay apart: `known_controls` are scored drugs MATRIX flags as already known; `unscored_known` are the training labels, which have no score and are never shown as zero.
  - `trace.py`: `trace_candidate` re-reads the raw pinned shards (not the DuckDB store), compares score, flags and drug id, recomputes the rank, and checks the shard's SHA-256 and the revision against the manifest.
  - Run it: `uv run python -m stage1.candidates "rheumatoid arthritis" --out data/examples/rheumatoid-arthritis.matrix.json` (about 3 seconds).
  - **Decisions made here, each open to change:**
    - "Merged node" means a PrimeKG merged disease node (Alzheimer disease is one node of 21 MONDO ids). The disease list has no deleted or replaced ids, so there is no MONDO-merge case to test. MATRIX is keyed by MONDO id, so the answer stays for that one id; `primekg_group` names the group so 003b does not conflate it with TxGNN's answer.
    - Eligibility is deliberately narrow: a drug is eligible if the drug list has a live (not deleted) entry. 5 of MATRIX's 1,748 drugs are deleted in that list; 4 of them are scored for rheumatoid arthritis and land in `excluded` with the list's own reason. It says nothing about approval or safety (002d, 012). The wider compound policy is still open.
    - `candidates` means "eligible and not flagged as known", not "novel". The flags are sparse: prednisolone, prednisone and methylprednisolone are all candidates for rheumatoid arthritis.
- **Found, not fixed:**
  - The MATRIX dataset card declares no licence. The project records licences before anything is redistributed, so the saved example is written under the git-ignored `data/` and is not committed.
  - Label rows carry no drug id, only a CURIE. For rheumatoid arthritis 68 of 119 labels resolve to a drug-list name; the rest are shown by CURIE alone. Some labelled "known positive" look odd (choline, dinoprostone); they are shown as MATRIX recorded them.
  - Some `deleted_reason` texts in the drug list look wrong (Ertapenem is "synonym of ergometrine"; Clomifene is "synonym of Clofedanol"). Excluding on the list's word is conservative, but it may exclude a real drug. Audit before the eligibility policy settles.
  - The DuckDB store does not record which revision it was built from. Only `trace_candidate` links a row to the pinned revision.
  - A null flag in a future MATRIX revision would raise in `bool(...)`. The pinned snapshot has none in 39.4 million scored rows.

## Test Notes

- **003a:**
  - `services/stage1/tests/test_candidates.py` (20 tests, a hand-built world of five diseases, six drugs and two shards; always runs). It covers the five inputs (normal, synonym, ambiguous, merged node, uncovered), a close typo and a nonsense query, the raw variant, `top_k`, deleted and absent drugs, unscored labels, JSON output, and `trace_candidate` catching a changed score, flag, rank, missing row, wrong revision and a shard that no longer matches its hash.
  - `services/stage1/tests/test_candidates_dev_cases.py` (10 tests on the real pinned data; skipped if the data is not on the machine; about 14 seconds). Rheumatoid arthritis returns 1,682 scored drugs, 11 known controls, 4 excluded, and 95 known positives and 24 known negatives with no score. Every one of its 1,682 ranks, in both variants, is recomputed from the raw Parquet files and matches. A candidate, a control and a raw-variant row trace to a shard whose SHA-256 matches the manifest. Idiopathic pulmonary fibrosis resolves, sits inside MATRIX's official filter, and has no scores.
  - Fourteen deliberate breakages (auto-picking an ambiguous or close match, no control split, deleted drugs eligible, variant ignored, uncovered reported as ok, candidate rank equal to disease rank, merged-node group dropped, negative labels uncounted, `top_k` ignored, and four trace checks removed) were put in one at a time. Each was caught by a test; none survived.
  - Whole stage1 suite: 66 pass (36 before), `ruff check` and `ruff format --check` clean.
- Not covered: Python tests do not run in CI; TxGNN and the join (003b); the service and TypeScript adapter (003c); any disease other than the five inputs; speed beyond one disease; a MATRIX revision other than the pinned one.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
