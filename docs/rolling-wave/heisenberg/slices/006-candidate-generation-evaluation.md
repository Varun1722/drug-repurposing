---
slice: 006-candidate-generation-evaluation
status: done
created: 2026-12-01
updated: 2026-12-03
---

# 006. Evaluate candidate generation against simpler methods and choose the default models

## Purpose

Answer the first v1 test: does candidate generation add useful information beyond simpler methods?

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 006

**Decide which candidate method to use.** Requires 005b, 002c, 002d.

Run the locked comparison on eligible W2 and W1 cohorts. Compare MATRIX raw/transformed, eligible TxGNN and prespecified fusion against baselines. Report coverage, Recall@10/50/100, MRR and intervals by split group.

**Review and test.** Record the gate A decision with error analysis and density, rarity and popularity strata. Show the paired Recall@50 difference and interval. Retain a baseline or record insufficient evidence when warranted.

## Original Slice Contract

**Behaviour.** One locked pass of the frozen benchmark (`config/benchmark_manifest.json`) over the primary cohort (2026-07-01, 44 pairs in 41 groups) and the three secondary W2 variants, written once as `config/gate_a_result.json`, with a mechanical Gate A outcome.

**Acceptance criteria**

1. The run first rebuilds the frozen manifest from the pinned inputs and stops on any difference. It refuses to overwrite a stored result. MATRIX scores are read only for the diseases of the frozen evaluation pairs.
2. For each cohort it reports, for random, popularity, similar-disease borrowing, the hierarchy variant, MATRIX raw and MATRIX transformed: coverage, Recall@10/50/100, tie-aware MRR, median percentile and paired intervals against the locked comparator.
3. For the primary cohort it shows the paired Recall@50 difference (primary method minus comparator) with its 95% interval, the same interval resampled by first trial, the density, rarity and popularity strata (a stratum under 5 groups is a count only), every stratum where the primary method is worse, the cold-start behaviour of the similar-disease baselines, and a pair-level error analysis.
4. TxGNN is reported excluded with the manifest's reasons and is not scored; rank fusion is reported not run because it needs TxGNN; W1 is reported not run because the frozen benchmark declares no W1 cohort and its only intended scorer is ineligible.
5. The outcome comes from one function written and tested before the real run: not a clean comparison, too few groups, primary beats comparator (lower bound above zero), comparator better (upper bound below zero), or insufficient evidence. Each outcome carries its pre-declared consequence for the default model.
6. The development pairs run through the same code reproduce the manifest's development numbers exactly.

**Scope boundaries.** No new model scoring, no TxGNN run, no change to the spec, cohort, baselines or manifest, no second locked pass, no tuning after the result. Python only, under `services/stage1/`.

**Execution Fit.** `agent`. Parallel Work Chunks: serial/local-only. One pipeline sharing one set of types, as in 005. One independent correctness reviewer after the tests.

**Expected intermediate state.** The repo stays green throughout; no accepted breakage.

**Verification intent.** Hand-computed unit tests for the clustered bootstrap, the stratified run and the decision function; a world test of the whole run on the 005b hand-built world; development reproduction and a stored-result check on the real data; deliberate breakages.

**Risks.** The sample is small (41 groups) and the development choice rests on 15; the likely outcome is insufficient evidence, and that must be reported as such. The result must be computed once, by code and rules fixed beforehand.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S4 (T7, candidate generation)).

## Implementation Notes

- **006 (branch `feat/006-decide-candidate-method`, from `feat/new-agent`, which holds 005b).** Python only, under `services/stage1/`. No network pull, no new model scoring, no change to the spec, cohort, baselines or manifest (a full rebuild still matches `adbd62bb…`).
  - **Execution shape: local, one independent review subagent (Sonnet) before the run.** One pipeline sharing one set of types, so no disjoint work to hand out. The review ran *before* the locked pass on purpose: a bug found after a result exists would force a second look at untouched data. The rolling-wave skills were read from `~/.config/rolling-wave/skills`; this repo has no copy.
  - `benchmark_run.py`: `run` verifies the frozen manifest by a full rebuild, reads MATRIX scores only for the diseases of the frozen evaluation pairs (`evaluation_reader`, each read once), scores random, popularity, similar-disease, hierarchy, MATRIX raw and MATRIX transformed on the primary cohort and the three secondary W2 variants, and writes `config/gate_a_result.json` once (a second pass is refused; `run` takes no paths so it cannot write elsewhere). `check` verifies the stored result's hash, then recomputes and names every difference.
  - `decide`, a pure function written and tested before the run: not a clean comparison, then fewer than 30 groups, then a lower bound strictly above zero (win), an upper bound strictly below zero (baseline better), otherwise insufficient evidence. Each outcome's consequence for the default model is declared in `OUTCOMES`. It reads the interval as stored (six decimals).
  - Reported per cohort: coverage, Recall@10/50/100, tie-aware MRR, median percentile, paired Recall@50 differences, and the primary-minus-comparator interval resampled by first trial (`cluster_bootstrap`, new in `benchmark_metrics.py`). Primary cohort only: density, rarity, popularity, related-disease and merged-node strata (a stratum under 5 groups is a count), the strata where MATRIX is worse, cold-start behaviour, and a pair-level error analysis ("found" = at least half the rank span inside the top 50, so a baseline that ties the whole pool does not find everything).
  - Surgical edits to 005b's `benchmark_lock.py`: `read_matrix_spans` (the unguarded reader, the old `matrix_spans` still guards development diseases), `STRATA_DIMS`, `method_positives` (shared by the development choice and the locked run, so one code path), `verify_with_artefacts`.
  - `benchmark_run_example.py`: the saved walkthrough `data/examples/gate-a.example.json`. The pair is chosen by a stated rule, not by taste.
  - **Not run, with reasons in the result:** TxGNN (excluded by the scorer rule; scores exist for 19 development diseases, none in an evaluation), rank fusion (needs TxGNN on the same diseases; zero overlap, checked by code), W1 (the frozen benchmark declares no W1 cohort and TxGNN is the scorer it was for; a W1 cohort would be a new benchmark).
  - **The locked pass:** one run, 26 seconds, 2026-12-03. Result hash `53e8a6c8…`; manifest hash `adbd62bb…`. The rerun audit (`check`) reproduces it exactly.
  - **Decision (Gate A): insufficient evidence.** Primary cohort (2026-07-01): 44 pairs, 41 groups, 31 trials, 29 drugs. Recall@50: MATRIX raw 0.024, similar-disease borrowing (the comparator) 0.091, random 0.029, popularity 0.000, hierarchy 0.079, MATRIX transformed 0.024. Primary minus comparator: **-0.067, 95% interval -0.166 to +0.026** (resampled by trial: -0.177 to +0.025). The interval includes zero and the point estimate favours the baseline. No claim of superiority. Consequence declared beforehand: MATRIX raw is carried into milestone B as a working candidate source labelled "not shown to beat similar-disease borrowing", and that baseline stays the reference the dossier is judged against at gate B.
  - **Error analysis.** MATRIX raw finds 1 of 44 pairs in the top 50 (Anakinra for myelodysplastic syndrome, rank 44 of 1,731); the comparator finds 4 (Glofitamab, Sotatercept, Atorvastatin, Eplerenone); 39 are found by neither. MATRIX raw ranks six more between 56 and 97, which is why its Recall@100 (0.171) is far above its Recall@50. Every stratum with 5 or more groups has MATRIX at or below the comparator; the largest gap is the 6 groups whose drug had an earlier trial for a parent or child disease (-0.507, -0.838 to -0.173), which similar-disease borrowing is built to find. Without those pairs (secondary variant, 38 pairs in 36 groups) the two are level: Recall@50 0.028 against 0.033, difference -0.006 (-0.088 to +0.078). On the 7 cold-start groups (no known drug) the comparator ties the pool (0.029, the same as random) and MATRIX raw finds none.
  - **Secondary cohorts, not clean unless stated.** 2026-03-01 (113 pairs, 98 groups; not a clean MATRIX comparison): MATRIX transformed +0.031 (-0.049 to +0.111) and raw +0.012 (-0.064 to +0.086) over the comparator. With retrospective pairs (clean, 56 pairs): raw -0.018 (-0.126 to +0.088). None is a claim.

## Test Notes

- **006:** 516 stage1 tests pass (450 before), `ruff check` and `ruff format --check` clean.
  - `tests/test_benchmark_run.py` (47 tests, hand-made rankings and the 005b hand-built world). The outcome rule at every edge (lower bound exactly zero is not a win, 29 and 30 groups, a missing estimate, each unclean case and deny-by-default, an upper bound of exactly zero); the strata (the 5-group floor at 4 and 5, equal strata not "worse", no number for a small stratum); cold start (the locked primary method, tables counted for evaluation diseases only); the error analysis (the half-span rule, a baseline that ties the pool of 400 does not find a pair); one cohort end to end on rankings made by hand (recall, MRR, the 9 paired comparisons, the trial interval with 2 clusters over 4 groups); the reader refuses a non-evaluation disease and reads each score once; a forged manifest stops the run before any score is read; MATRIX is read for the evaluation disease and never the development one; rerun equals stored, an edited result is named; write-once for the result and the pairs table; the command line cannot write a second pass elsewhere or read scores before a stored result exists; the decision is given the rounded numbers it stores.
  - `tests/test_benchmark_metrics.py` (+5). The trial bootstrap estimate by hand (0.75), equal to the group bootstrap when every group has its own trial, wider than it when groups share a trial (3 of 6 groups from one trial: lower bound 0, against above 0), reproducible, one cluster has no spread, input lengths checked.
  - `tests/test_benchmark_run_cases.py` (11 tests, real pinned data). The development pairs go through the run's own code and reproduce the manifest's development metrics and paired interval exactly (the plumbing check on open data); the untouched reader refuses a non-development disease; once the pass exists: the result is bound to the manifest and its own hash, every cohort's pairs, groups, trials and drugs equal the manifest, the decision equals `decide` on the stored numbers, TxGNN/fusion/W1 are reported not run, and **Recall@50 and MRR for all six methods in all four cohorts are recomputed from the pair table by separate hand-written code**, one MATRIX rank per variant equals a direct DuckDB read, and a rerun reproduces the stored result.
  - **Twenty-seven deliberate breakages**, each put in alone against the fast tests (a win at a lower bound of zero, the floor off by one, unclean comparisons ignored, an upper bound of zero a loss, the stratum floor at 4, "worse" including equal, the reader guard removed, the cache removed, clustering by group not trial, the trial difference reversed, verification skipped, no-evidence inverted and not limited to evaluation diseases, overwrite allowed, the command-line guard removed, fusion overlap tolerated, the check comparing `recorded`, paired comparisons dropped to one, TxGNN marked scored, quadrants swapped, the primary at k=10, "found" as any credit, cold start with fixed names, the decision on unrounded numbers, the cluster weight, an absolute difference, random not an expectation). Four survived the first round (the stratum floor, "worse" with equal, only the gate comparison, the primary at k=10) and one after the review fixes (the decision on unrounded numbers); each got a test and was caught on the next round.
- **Not covered (006):** the run on another machine or another numpy, DuckDB or pandas (the intervals depend on the numpy in `uv.lock`); Python tests do not run in CI; a human re-judgement of any pair; TxGNN, rank fusion and W1 (reported not run, not computed).

## Review Notes

### 006 review pass 1 (2026-12-03, before the locked pass, uncommitted working tree on `feat/006-decide-candidate-method`)

One independent correctness reviewer (Sonnet) read the code and tests with a hard rule not to read any untouched score. It found nothing that could change the claim or the numbers (the outcome rule, the weighting of the trial bootstrap, the peeking guard, the not-run statements and the 005b refactor all held). Six findings, all fixed with tests before the run:

- `run` could write a second pass elsewhere with `--result`; `check` read every untouched score before noticing there was no stored result. Now `run` takes no paths, and `check` verifies the stored file first.
- The error analysis called a pair "found" if any rank of its span was in the top 50, so a baseline tying the whole pool "found" everything. Now at least half the span.
- Cold start named `matrix_raw` instead of the locked primary method; the stratum-worse list was not rounded like the rest; the decision was fed unrounded numbers while the result stores six decimals (a lower bound of 4e-7 would have shown as a win next to a stored 0.0); the coverage sentence was not derived from the computed coverage. All fixed. Also: a note that strata count pairs (a group can sit in two bins), a corrected docstring on when the two bootstraps give the same draws, and the pairs table now also blocks a second pass.
- Not fixed, recorded: the result does not check its own `recorded.code_sha256` (edited code is caught only if numbers change); the pairs CSV is outside the result hash.

### 006 review pass 2 (2026-12-03, after the locked pass, local contract pass, 0 reviewers)

A reviewer was not worth another spend: the numbers are reproduced by independent code in the tests, and the only open questions are about interpretation, not code. Contract criteria 1 to 6 are met (the rebuild gate, the reader guard, write-once; all six methods in four cohorts; strata, trial interval, worse strata, cold start and error analysis; TxGNN, fusion and W1 reported not run; the outcome from `decide`; development reproduction). Looked at on the result:

- The primary result is not a surprise from the development choice (+0.011 on 15 groups) but it does go the other way: MATRIX is below the comparator on the point estimate. It is not significant, so Gate A is "insufficient evidence", not "baseline better".
- The comparator's lead sits in two places that favour it by construction: the 6 related-disease groups (similar-disease borrowing finds a drug already tried for a parent or child disease) and the 7 cold-start groups, where it earns the same 50/pool tie credit as random. The related-disease variant is a tie, so the decision rests on a definition of "new" that lets the baseline borrow. This is a finding about the benchmark, not a defect, and it argues for reading the primary result together with the `without_related_disease` variant.
- A degenerate stratum interval (the 7 cold-start groups: every group has the same value, so the bootstrap has zero width) can read as false precision. It is a count of 7, not a result.
- The decision's consequence for the default model is the one declared in `OUTCOMES` before the run; it is the author's proposal and can be overturned by the owner of the roadmap.

## Completion Learnings

006 is complete. Milestone A has its written Gate A decision.

- **Gate A: insufficient evidence, with the point estimate against the model.** MATRIX raw Recall@50 0.024 against 0.091 for similar-disease borrowing: -0.067 (-0.166 to +0.026) on 41 groups, 31 trials. No default model is shown to beat the baseline. The roadmap proceeds (007 onward) with MATRIX raw as a labelled working candidate source and the baseline as the reference for gate B. TxGNN and rank fusion are not part of the decision: excluded by rule and unscored on untouched diseases.
- **The benchmark is what limits the answer.** 44 pairs and 41 groups cannot separate a model from a baseline unless the gap is large; the model's Recall@50 is one found pair. The comparator wins on pairs it is built to find (a drug already tried for a related disease) and ties the pool on cold-start diseases. Read the `without_related_disease` variant beside the primary: level at 0.028 and 0.033.
- **The answer is the same in shape across variants.** No cohort, clean or not, shows MATRIX beating the comparator with an interval above zero. On the larger non-clean 2026-03-01 cohort MATRIX raw is +0.012 (-0.064 to +0.086), which is not a result either.
- **What would change the answer** (new manifests, not edits): confirming MATRIX's real graph cutoff with Every Cure (an earlier primary cutoff, a larger cohort); a TxGNN provenance resolution and a container scoring run on untouched diseases (so TxGNN and fusion can join); a third data source for positives beyond ClinicalTrials.gov phase 2 and 3.
- **Review before the run paid off.** Pre-run review found a second-pass hole in the command line and an error-analysis definition that flattered a baseline, both invisible to the tests; neither could have changed the result, but the first would have made "run once" a convention. Rules, outcome consequences and code were fixed before any untouched score was read, and the result records the hashes of the code that made it.
- **Not done:** a second review pass on the fixes; a human re-judgement; any change to the benchmark in response to the result; committing (the rules, code and result are uncommitted, so only this transcript shows the order); CI for the Python tests; resolving the numpy dependency of the stored intervals.
