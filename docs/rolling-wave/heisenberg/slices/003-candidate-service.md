---
slice: 003-candidate-service
status: pending
created: 2026-12-01
updated: 2026-12-03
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

- **003b (branch `feat/003b-combine-candidate-tables`, from `feat/new-agent`, which holds 003a and 004b).** Python only, under `services/stage1/`.
  - **Execution shape: local only, no implementation subagents.** The contract is one join module (`combine.py`) on top of two finished modules, plus a trace helper. It reuses their types and output, so there is no disjoint ownership to hand out. Prepared in place: the contract was already concrete, so the slice went from `pending` straight to `in progress`; decisions are recorded below as they are made.
  - `combine.py`: `combine_candidates(sources, scores, query, variant="transformed", top_k=100)`. It calls `matrix_candidates` (003a) and `txgnn_coverage` (004b) and lines their answers up; it scores nothing and adds no mapping rule. A query ends in `ok`, `choose` (ambiguous or close name: choices, no table), `unresolved` or `not_covered` (neither model scores any drug). `scores=None` runs MATRIX only.
  - **Join key.** The curated drug (Every Cure id) and one MONDO disease. MATRIX already uses both; TxGNN reaches them through 004b's DrugBank-to-drug mapping and the disease's PrimeKG node. One row per drug, with a `matrix` block and a `txgnn` block that each keep that model's own score, ranks and percentile.
  - Each row carries: drug identity; `n_models`; the MATRIX block (variant, score, `rank_in_disease`, percentile, rank among the table's candidates, known and trial flags); the TxGNN block (indication, contraindication, `rank_native`, `rank_eligible`, percentile, rank among the table's candidates, known-indication edge); `eligible` and its reason; `already_known` with `known_basis`. The result carries the MATRIX revision and reference revisions, the TxGNN table id, checkpoint id and status, the node (merged or not, with its note), the evidence block, the PrimeKG group, per-list counts, the excluded rows, TxGNN rows held back by 004b's rule, and MATRIX's unscored training labels.
  - Run it: `uv run python -m stage1.combine "rheumatoid arthritis" --out data/examples/rheumatoid-arthritis.combined.json` (about 4 seconds; `--matrix-only` skips TxGNN).
  - `trace.py`: `trace_combined_row` checks the MATRIX block with 003a's raw-shard trace, reads the frozen TxGNN file again (hash against the record, score, known flag, rank recomputed from the scores), and checks that the drug list gives this Every Cure id both the MATRIX CURIE and the TxGNN DrugBank id, so the join key itself is traced.
  - **What it found, for rheumatoid arthritis.** The table counts agree with 004b: 1,483 drugs both models score, 158 only TxGNN scores (66 of them MATRIX training labels: 45 known positives and 21 known negatives), 195 only MATRIX scores. Of 1,836 scored drugs, 1,774 are candidates and 62 are known controls (MATRIX alone flagged 11 in 003a): the other 51 are trained positives and PrimeKG indications. Of TxGNN's 50 best curated rows, 28 are known controls and 22 are candidates. The two models share no drug in their top 10 candidates, 6 in the top 50 and 13 in the top 100. 4 drugs are excluded and 5 TxGNN rows are held back (4 deleted drugs and the ambiguous DB00151).
  - **Decisions made here, each open to change:**
    - **One row per drug, wide, not one row per model.** The spec's table has a `model` column; a wide row keeps the two answers next to each other and makes "scored by one model only" a plain fact (`n_models`). The long form is a reshape of this.
    - **No fused score and no combined rank.** The two scales differ and the fusion choice belongs to 006. The display order (more models first, then the better of the two ranks within the table, then drug id) is for reading and for `top_k`; it is not a score and nothing uses it.
    - **Known means MATRIX flags it, MATRIX trained on it as a positive, or PrimeKG lists it for the disease**, and `known_basis` names which. This is wider than 003a's controls (MATRIX flags only). A drug known in one source and unflagged in the other is a control, not a candidate. It also takes the recalled training edges out of the head of TxGNN's list, which 004b flagged; the per-row "seen in training" flag still needs the container.
    - **A trained negative stays a candidate with its label shown** (`matrix_status: trained_label`, `matrix_label: known_negative`). MATRIX's own data says it does not work; hiding it would lose that, and calling it known would put it in the wrong list.
    - **Three kinds of "no score" are never merged.** MATRIX: `scored`, `trained_label`, `no_score`. TxGNN: `scored`, `null_score`, `no_score` with 004b's reason code, `not_available` with the disease-level reason (`not_run`, `not_in_txgnn_graph`, `not_in_frozen_table`). A missing score is null, not zero.
    - **Percentile** is 100 for the best drug on a model's own list, over that model's own population: all drugs MATRIX scored for the disease, and all drugs TxGNN scored for the node (7,957, experimental compounds included). The curated-only TxGNN rank is `rank_eligible`.
    - **Rank among candidates** is each model's own order within this table's candidate rows, so it is not 003a's `rank_among_candidates` (that one only excluded MATRIX's flags).
    - **A row neither model scores** (a TxGNN null with no MATRIX row) goes to `excluded` with `no_score_from_any_model`. None exists in the real data.
    - **TxGNN rows 004b omitted** are not copied (6,311 not on the curated list are only counted). The five that are on the list but held back are in `txgnn_withheld` with their scores.
    - The test file imports the 003a and 004b fixtures; `pyproject.toml` ignores ruff's F811 for that one file.
  - **Review pass 1 fixes (2026-12-03; local, no subagents: the changes are in `combine.py` and `trace.py` and share one set of fields).**
    - `trace_combined_row` now also checks, from the raw files: each block's other fields and percentile (TxGNN's contraindication, name and percentile; MATRIX's percentile over the drugs the shard scores for the disease), the row's name, CURIE and DrugBank id against the drug list, `n_models`, MATRIX's label, and the empty side of a one-model row (MATRIX really has no scored row; TxGNN's file really lacks the drug, or holds a null for it). Ranks among candidates, `known_basis`, eligibility and list placement are the join's own rules and are not re-derived; the docstring says so.
    - A PrimeKG indication on a merged node is `primekg:indication_on_merged_node`, since the edge is for the node and may belong to a sibling disease (ALS type 7 sits in a 24-member node; Edaravone was a control for it on that basis alone).
    - `MatrixInfo.status` is `not_checked` when the disease did not resolve (`choose`, `unresolved`), not `not_covered`.
    - A negative `top_k` raises (it used to drop the last candidates).
    - The MATRIX percentile comment no longer calls the list "MATRIX's own".
- **Found, not fixed (003b):**
  - The two models almost never agree at the top. That is expected (they share PrimeKG), but a reader of the table sees it first; 005 and 006 decide what, if anything, to do with it.
  - TxGNN's native percentile is over all 7,957 drugs, mostly experimental compounds, so almost every curated drug has a high percentile (Mefenamic acid is native rank 37, percentile 99.55). Read `rank_eligible` or `rank_among_candidates` for comparison within the curated list.
  - TxGNN scores exist for 19 development diseases only. Every other disease gets the MATRIX table with `not_in_frozen_table`; scoring more needs the container.
  - Display order and `top_k` favour whichever model ranks a drug well, so a drug only one model likes can head the table. Fusion (006) may replace it.
  - The MATRIX percentile is computed over the drugs the pinned shard scores for the disease (1,682 for rheumatoid arthritis). The shard also carries `rank_disease` and `quantile_disease`, which use a larger population (`rank_disease` runs to 15,714) and are not monotone in the transformed score. They are not carried, because 003a's `Candidate` does not expose them and their definition is unverified. The two blocks' percentiles also use different populations (curated-size for MATRIX, all 7,957 compounds for TxGNN). Compare ranks within the table, not percentiles across models, until 005 settles the population.
  - TxGNN scores tie heavily (about 2,800 of 7,957 per disease; 127 at exactly 0.5 for rheumatoid arthritis), and tied drugs get distinct `rank_native` and percentile by file order. In the curated rows 18 sit in tied groups, none in the top 100. As in 004b, the ranks among ties are arbitrary and the table does not say so.
  - A known drug with no score from any model (a trained positive with a null TxGNN score and no MATRIX row) leaves `known_controls` and sits in `excluded` with `already_known` true; its label is still in `unscored_known`. Not reachable in the real data.
  - The disease-agreement guard (`MATRIX and TxGNN resolved ... to different diseases`) is unreachable today, since both are called with the same resolved MONDO id; it has no test.

## Test Notes

- **003a:**
  - `services/stage1/tests/test_candidates.py` (20 tests, a hand-built world of five diseases, six drugs and two shards; always runs). It covers the five inputs (normal, synonym, ambiguous, merged node, uncovered), a close typo and a nonsense query, the raw variant, `top_k`, deleted and absent drugs, unscored labels, JSON output, and `trace_candidate` catching a changed score, flag, rank, missing row, wrong revision and a shard that no longer matches its hash.
  - `services/stage1/tests/test_candidates_dev_cases.py` (10 tests on the real pinned data; skipped if the data is not on the machine; about 14 seconds). Rheumatoid arthritis returns 1,682 scored drugs, 11 known controls, 4 excluded, and 95 known positives and 24 known negatives with no score. Every one of its 1,682 ranks, in both variants, is recomputed from the raw Parquet files and matches. A candidate, a control and a raw-variant row trace to a shard whose SHA-256 matches the manifest. Idiopathic pulmonary fibrosis resolves, sits inside MATRIX's official filter, and has no scores.
  - Fourteen deliberate breakages (auto-picking an ambiguous or close match, no control split, deleted drugs eligible, variant ignored, uncovered reported as ok, candidate rank equal to disease rank, merged-node group dropped, negative labels uncounted, `top_k` ignored, and four trace checks removed) were put in one at a time. Each was caught by a test; none survived.
  - Whole stage1 suite: 66 pass (36 before), `ruff check` and `ruff format --check` clean.
- Not covered: Python tests do not run in CI; TxGNN and the join (003b); the service and TypeScript adapter (003c); any disease other than the five inputs; speed beyond one disease; a MATRIX revision other than the pinned one.
- **003b:**
  - `services/stage1/tests/test_combine.py` (61 tests, the 003a and 004b hand-built world; always runs). A shared candidate keeps each model's own score, ranks and percentile and has no combined field. TxGNN-only and MATRIX-only drugs survive with the reason the other model has no score (null score, not a TxGNN drug). A MATRIX-only table comes out three ways: no scores given, a node the frozen table never scored, and no PrimeKG node; the reverse (TxGNN scores, MATRIX has none) also gives a table. A trained label is `trained_label`, an absent drug is `no_score`; a trained positive is a control and a trained negative stays a candidate with its label. Controls are split from candidates by MATRIX flag, trained positive and PrimeKG indication, each alone. Excluded drugs and TxGNN's held-back rows keep their reasons; a null score with no MATRIX row is excluded with a reason. Counts agree with `txgnn_coverage` for four diseases and every scored drug is in exactly one list. Ambiguous, close and unknown names give choices or unresolved; a disease no model scores is `not_covered`. A merged node says it cannot name a subtype and its two members share TxGNN scores but not MATRIX scores. `top_k`, the raw variant, JSON without NaN, and each model's rank among candidates (checked in an order that differs from drug id) are pinned. The trace passes for a shared row and a one-model row and fails for a changed TxGNN file, a changed score, flag or rank, a changed MATRIX score or rank, a wrong drug id in the list, missing scores and another table id.
  - `services/stage1/tests/test_combine_dev_cases.py` (12 tests on the real pinned data; skipped if absent; about 40 seconds). The expected sets are recomputed from the raw MATRIX shards, the saved TxGNN files and the drug list, not through the module. Rheumatoid arthritis matches 004b (1,483 / 158 / 195, 45 and 21 trained labels) and the independent partition (both, TxGNN only, MATRIX only, and exactly which drugs are controls). 28 of TxGNN's 50 best curated rows are controls. Five rows of different kinds trace to real shards and files, and a row bent after the join fails. All 19 development diseases match `txgnn_coverage`. A disease with no node and one the table never scored give MATRIX-only tables; idiopathic pulmonary fibrosis is `not_covered`; Parkinson disease's merged node gives its members identical TxGNN scores; Rett syndrome has a table of the usual shape with its low-confidence flag.
  - Thirty-one deliberate breakages (PrimeKG indication ignored, trained positive ignored, any label counted as known, percentile off by one, a null called no score, trained label read as no score, `top_k` ignored, ineligible drugs as candidates, no-score rows dropped, TxGNN-only rows dropped, variant ignored, null score counted in the percentile population, held-back rows dropped, label counts dropped, `scores=None` reported as ok, a choose result carried on, ranks by drug id for either model, controls in the candidates, a known negative called known, the absent reason lost, evidence dropped, the revision dropped, and seven trace checks removed) were put in one at a time. One survived the first pass (ranks among candidates sorted by drug id gave the same order in the fixture) and got two tests; none survives now.
  - Whole stage1 suite: 243 pass (170 before) after review pass 1, `ruff check` and `ruff format --check` clean. The real example (`data/examples/rheumatoid-arthritis.combined.json`, git-ignored like the others) was read through by hand: a shared candidate (Mefenamic acid), a TxGNN-only control (Azathioprine), a trained negative still shown as a candidate, and the five held-back rows match what the tests assert.
  - After review pass 1, 14 tests were added (every kind of row in the world traces clean; a dropped block, a false null claim and a false "no TxGNN drug" claim are caught because the input still has the score; each wrong block value, name, DrugBank id, label and `n_models` fails the trace; the merged-node label; `not_checked`; a negative `top_k`), and fourteen more breakages of those fixes (each new trace check removed, the merged label, `not_checked`, the `top_k` check) were each caught. Forty-five breakages in all; none survives.
- Not covered: any score from the container (no scoring was run); any disease outside the 19 for TxGNN; whether the frozen scores came from this checkpoint (inferred, so every table is `exploratory`); a per-row "seen in training" flag; the disease-agreement guard; speed beyond one disease; Python tests still do not run in CI; the service and adapter (003c).

## Review Notes

### 003b review pass 1 (2026-12-03, uncommitted working tree on `feat/003b-combine-candidate-tables`)

- **Reviewers: 1 (correctness, Sonnet).** One lens dominated: data-flow and provenance correctness in a join with no auth or public surface. The same session wrote the code and the tests, so a reviewer was asked only for defects the 59 passing tests and 31 breakages would miss, after 004's lesson that provenance claims need an independent read. Every finding was re-run on the real data before it was recorded here.
- **Contract: met.** Rows join on the curated drug and one MONDO disease; each model's score, ranks, percentile, flags and versions stay in its own block; a MATRIX-only table comes out three ways; a shared candidate traces to both inputs; a drug only one model scores survives; known controls are a separate list. Intermediate state: Python only and additive, as 003b promised.
- **Checked clean by the reviewer, on all 19 frozen diseases and every member of a merged node:** no drug is in two lists; no DrugBank id or CURIE is shared by two rows; MATRIX's `source` and `source_ec_id` match the drug list for all 1,748 drugs; the JSON is strict; the ambiguous DB00151 is held back.
- **Fixed (code and tests changed):**
  1. The trace passed when a model block was dropped, when the other input still held the score, and when many fields were wrong (contraindication, name, percentiles, DrugBank id, label, `n_models`). It now checks them, and the empty side of a one-model row.
  2. `primekg:indication` was presented as a fact about the MONDO disease; on a merged node it is the node's. Now labelled `_on_merged_node`.
  3. `MatrixInfo.status` said `not_covered` for a name that never resolved. Now `not_checked`.
  4. A negative `top_k` silently dropped the last candidates. Now refused.
- **Accepted, recorded (not fixed):**
  5. The MATRIX percentile is not the shard's `quantile_disease`, and the two blocks use different populations (Implementation Notes, "Found, not fixed"). The comment was corrected; the choice is open to change before 005.
  6. A known drug with no score from any model leaves the controls list. Not reachable today; its label is kept.
  7. Tied TxGNN scores get distinct ranks and percentiles. Same finding as 004b.
- **Residual risk:** none of this has been re-reviewed after the fixes (they have their own tests and breakages). The trace does not re-derive ranks among candidates, `known_basis`, eligibility or list placement, so those rest on the unit tests and the independent recount in `test_combine_dev_cases.py`.
- **State:** closed on 2026-12-03 at the user's request. See Completion Learnings.

## Completion Learnings

- **003b closed 2026-12-03.** Python only, on `feat/003b-combine-candidate-tables` (from `feat/new-agent`); not yet committed or opened as a pull request. This file stays `pending` because 003c is still to do. Review pass 1's fixes were not reviewed a second time.
- **What the join showed for rheumatoid arthritis.** 1,774 candidates and 62 known controls (003a alone flagged 11): the rest are MATRIX trained positives and PrimeKG indications, so 28 of TxGNN's 50 best curated rows moved out of the candidates. The two models share no drug in their top 10 candidates, 6 in the top 50 and 13 in the top 100. Agreement at the top is the exception, and the table makes that the first thing a reader sees.
- **For 003c.** Serve `combine_candidates` and keep it as the scientific reference. The result is large (the 1,836-row example is about 2 MB of JSON), so the adapter should page or trim by `top_k` and keep the counts. Carry `txgnn.status`, the table id and checkpoint status through the adapter; an unknown disease for TxGNN is `ok` with `not_in_frozen_table`, not an error.
- **For 005 and 006.** Decide the percentile population before any benchmark reads it (the shard's `quantile_disease` or the pinned list, and one population for both models). TxGNN's `rank_eligible` and `rank_among_candidates` are the comparable ranks; its native percentile is inflated by experimental compounds. Tied TxGNN scores need a tie rule. A per-row "seen in training" flag still needs the container, though PrimeKG indications are now controls, not candidates.
- **Process.** The author's 31 breakages missed that the trace could not catch a missed join or most field changes; one independent reviewer found it. A trace helper is a claim about provenance: test it by removing each input fact, not only by changing the row. Keep one independent read on any trace or provenance code.
