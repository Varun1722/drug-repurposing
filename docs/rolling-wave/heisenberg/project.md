---
project: heisenberg
status: active
created: 2026-12-01
updated: 2026-12-03
---

# Heisenberg

## Finish Line

A researcher can enter a disease and get a versioned, evidence-backed shortlist of existing drugs worth investigating. Each candidate shows its model scores, the evidence for it, the evidence against it, the exposure and safety gaps, and a run manifest. The shortlist can be reproduced, an interrupted run resumes, and the method has been compared with simple baselines on frozen public data. The researcher can then enter a suitable target (structure or sequence) and get a controlled structural shortlist on the same evidence system. Neither path makes a clinical or efficacy claim.

## Success Criteria

- A researcher can reproduce a shortlist from its manifest, trace each claim to stored evidence, see what argues against each candidate, see what evidence is missing, and resume an interrupted run.
- Engineering gates hold and are checked deterministically where possible: every exported candidate references a manifest; every typed claim has a resolvable evidence id or an `unverified` label; no positional confidence values anywhere; no silently resolved ambiguous mapping; every tested restart case recovers without duplicating a completed job; every source failure keeps its missingness.
- A dossier completes when no structure is available.
- Gate A (end of milestone A, slice 006): a benchmark manifest is frozen before results are examined; MATRIX raw, MATRIX transformed, TxGNN on the eligible universe and optional rank fusion are compared with random, popularity and similar-disease baselines using paired bootstrap intervals; and a written decision names the default model combination or says that none beats the baselines. The provisional rule is a positive lower bound on the Recall@50 improvement over the locked simple baseline, with coverage and major-stratum regressions disclosed. Too little data means reporting the uncertainty, not claiming superiority.
- Gate B (end of milestone B, slice 013): the full workflow is compared with the candidate table alone on the same frozen cases and budgets; an independent evidence review with a predeclared error threshold is done; interruption, source-failure and budget fault injection pass; and a written promote, retain or reject decision exists.
- Target-first (milestone C): a target-specific control report, retained poses, a baseline comparison (random, ligand similarity, Vina, current GNINA ranking) and cost accounting. Unsupported structural claims are rejected.

## Non-Goals

- Any clinical or efficacy claim, or any claim that a hypothesis is experimentally validated. Validation is public-data and retrospective only.
- A single composite probability of repurposing success. Scores stay separate and named.
- De novo molecule design, training a new graph model, per-run property-model training, whole-proteome screening, routine molecular dynamics, virtual-patient models and agent swarms.
- A patient-level treatment recommender.
- Autonomous conclusions about novelty, patentability or freedom to operate.
- Drug-first discovery and perturbation evidence are optional extensions, not promised.

## Constraints

- Public datasets only for the next few months. No wet-lab or CRO access.
- CPU-first, reuse existing models, no GPU dependency, no bulk screening or training in the first milestone.
- TypeScript orchestrates; Python provides chemistry and model services behind HTTP with an async submit/poll contract.
- Source and model licences are recorded with versions before anything is redistributed.
- Paid calls show a provider-rate estimate first and stop with a partial dossier at a configured spend ceiling.
- Each PR ID in the delivery table is one branch and one pull request. A numbered slice file can contain several lettered PR contracts.

## Assumptions

- Relative slice sizes are estimates, not calendar commitments.
- The existing 20-disease set is development material, not an untouched test set.
- The first milestone's runtime caps (Fast up to 10 minutes, Deep up to 60 minutes, 100 eligible candidates, 10 full dossiers) are starting values to revisit after the first complete slice is measured.

## Delivery order

Read down the tables for the recommended serial walkthrough. The “Requires” column lists prerequisites, so a learner can also see which decisions are independent. Each link opens the PR contract in its original numbered slice file. Section 7 of the [design plan](../../house-md-v2-plan.md) supplies scope and scientific rationale. This table supplies delivery order.

Merge each PR after demonstrating its input, output and failure case. The walkthrough starts with a saved docking score (002a), then uses rheumatoid arthritis as a development example for the first real candidate table (003a). Continue the same recorded candidate through storage, recovery and export in 007–009.

### A · Original v1 candidate generation

| PR | Walkthrough | Requires |
|---|---|---|
| [001](slices/001-remove-legacy.md) | Legacy removal (done) | — |
| [002a](slices/002-scientific-honesty.md#002a) | Read one saved docking score | 001 |
| [003a](slices/003-candidate-service.md#003a) | Trace a MATRIX candidate | 002a |
| [002b](slices/002-scientific-honesty.md#002b) | Preserve the three worker scores | 002a |
| [002c](slices/002-scientific-honesty.md#002c) | Explain how a pose was produced | 002b |
| [002d](slices/002-scientific-honesty.md#002d) | Classify compound status in reports | 002a |
| [004a](slices/004-honest-txgnn.md#004a) | Identify the TxGNN checkpoint | 003a |
| [004b](slices/004-honest-txgnn.md#004b) | Explain TxGNN coverage | 004a |
| [003b](slices/003-candidate-service.md#003b) | Combine the candidate tables | 003a, 004b |
| [003c](slices/003-candidate-service.md#003c) | Serve the candidate table | 003b |
| [005a](slices/005-benchmark-lock.md#005a) | Build the public reference cohort (done) | 003c |
| [005b](slices/005-benchmark-lock.md#005b) | Lock a fair comparison (done) | 005a |
| [006](slices/006-candidate-generation-evaluation.md#006) | Decide which candidate method to use (done) | 005b, 002c, 002d |

### B · Complete and evaluate original v1

| PR | Walkthrough | Requires |
|---|---|---|
| [007a](slices/007-evidence-records.md#007a) | Save one reproducible candidate | 006 |
| [007b](slices/007-evidence-records.md#007b) | Trace one claim to evidence | 007a |
| [008a](slices/008-durable-workflow.md#008a) | Choose a workflow engine by recovery | 007b |
| [008b](slices/008-durable-workflow.md#008b) | Resume one candidate job on the server | 008a |
| [008c](slices/008-durable-workflow.md#008c) | Stop a run within its budget | 008b |
| [009](slices/009-canonical-dossier-export.md#009) | Export the recorded dossier | 008c |
| [010a](slices/010-evidence-and-counter-evidence-dossier.md#010a) | Trace a trial finding | 009 |
| [010b](slices/010-evidence-and-counter-evidence-dossier.md#010b) | Trace a literature claim | 010a |
| [010c](slices/010-evidence-and-counter-evidence-dossier.md#010c) | Inspect ten disease-first dossiers | 010b |
| [011a](slices/011-mechanism-plausibility.md#011a) | Check mechanism direction | 010c |
| [011b](slices/011-mechanism-plausibility.md#011b) | Distinguish explanation from mechanism | 011a |
| [012a](slices/012-exposure-and-safety.md#012a) | Verify indication and label risks | 010c |
| [012b](slices/012-exposure-and-safety.md#012b) | Compare exposure with measured activity | 012a |
| [013a](slices/013-whole-workflow-evaluation.md#013a) | Audit the complete v1 dossier | 011b, 012b, 006 |
| [013b](slices/013-whole-workflow-evaluation.md#013b) | Decide whether disease-first is ready | 013a |

### C · Original v2 target-first discovery

| PR | Walkthrough | Requires |
|---|---|---|
| [014a](slices/014-target-first-branch.md#014a) | Define target intake and freeze controls | 013b |
| [014b](slices/014-target-first-branch.md#014b) | Prepare a reproducible structural input | 014a |
| [014c](slices/014-target-first-branch.md#014c) | Retain and check docking poses | 014b |
| [014d](slices/014-target-first-branch.md#014d) | Evaluate original v2 | 014c |

### D · Optional extensions after gate C

Choose either extension only when its research need is documented. They can be assessed independently.

| PR | Walkthrough | Requires |
|---|---|---|
| [015a](slices/015-drug-first-discovery.md#015a) | Reverse the candidate query if needed | 014d |
| [015b](slices/015-drug-first-discovery.md#015b) | Evaluate drug-first rankings | 015a |
| [016a](slices/016-perturbation-evidence.md#016a) | Check perturbation data feasibility if needed | 014d |
| [016b](slices/016-perturbation-evidence.md#016b) | Test incremental perturbation evidence | 016a |

## Cross-Slice Decisions

- The sequence is v1 candidate generation (A), then the rest of v1 (B), then v2 target-first (C), then extensions (D), with a written test decision after each of A and B. Basis: direct (user).
- Candidate generation is built and tested before the evidence and run foundation. The revised plan's safeguards (honest score labels, checkpoint verification, leakage controls, a frozen benchmark) land inside milestone A, in slices 002, 004 and 005, so development results can be inspected before the locked evaluation. Durable run state belongs to milestone B. Basis: direct (user).
- Target-first (014) is built before drug-first (015), which departs from the plan's table order. Basis: direct (user).
- TypeScript orchestrates and Python provides services. Basis: prior (`docs/roadmap.md` section 1).
- Docking is a v2 capability: the code stays, and slice 010 takes it off the default path. Basis: prior (problem statement section 9).
- Candidates come from curated databases and frozen model outputs. LLM suggestions are a separately labelled exploratory channel. Basis: prior (plan section 1).
- Scores stay separate and named; missing predictions are not zero scores or negative evidence; a source failure is a typed state, never "safe" or "inactive". Basis: prior (plan sections 1 and 4).
- Removed code lives in git history at commit `f60f892`; roadmap items that need it cite that commit. Basis: direct (user, 001).
- MATRIX and TxGNN share data through PrimeKG, so their agreement counts as consistency, not independent confirmation. Basis: prior (problem statement section 6).
- The candidate table keeps each model's score, ranks, percentile and flags in its own block and never fuses them before 006. A drug is a known control if MATRIX flags it, MATRIX trained on it as a positive, or PrimeKG lists it for the disease; a trained negative stays a candidate with its label shown. Basis: direct (003b, building on the plan's "never average raw scores" rule).
- Gate A (006) is recorded as **insufficient evidence**: MATRIX raw Recall@50 0.024 against 0.091 for similar-disease borrowing on 41 groups, difference -0.067 (-0.166 to +0.026). No model combination is shown to beat the baseline. Milestone B proceeds with MATRIX raw as a working candidate source labelled "not shown to beat similar-disease borrowing"; similar-disease borrowing stays the reference for gate B. TxGNN and rank fusion are out of the decision (excluded by rule; unscored on untouched diseases). The consequence was declared before the run and is the author's proposal, open to change by the roadmap owner. Basis: direct (the frozen threshold in 005b; the consequence is 006's).

## Open Questions

Each is safe to settle during the named slice, because that slice is where the answer first matters.

- Rheumatoid arthritis is the proposed walkthrough case (003a). The independent benchmark cohort was settled in 005a (ClinicalTrials.gov phase 2 and 3 drug trials, dated by first posting) and its cutoff in 005b: 2026-07-01 primary, 2026-03-01 secondary.
- The eligible-compound policy (003, for the declared compound universe) and the product jurisdiction for approval status (012).
- Human or adjudicated reference annotations for evidence extraction (010, 013).
- Checkpoint and graph provenance, including MATRIX's own graph cutoff (004, 005). 004 found the TxGNN checkpoint `exploratory`: its split and seed are inferred from a file name, and its data cutoff and PrimeKG release are unknown.
- Provider spend ceiling (008).
- Workflow engine, decided by the recovery exercise (008).
- Licences for model and data reuse (004, 010), and DrugMechDB's licence (011).
- Branch naming and base branch for later slices. Slice 001 merged into `feat/new-agent`; the project's usual base is `develop`.
- When `feat/new-agent` is promoted to `develop` and then to `main`.

## Potential Risks

- TxGNN's checkpoint configuration is unsettled, and its raw ranking has a hub problem and weak results for diseases with no known indications. Stage 1 spec sections 8 and 10.
- Training-data contamination or unknown checkpoint cutoffs could make a clean temporal-generalization claim impossible; affected scorers are reported as excluded, not repaired.
- MATRIX and TxGNN barely agree at the top of the list, partly because of what each omits. They must be compared on pairs neither trained on.
- Trial start dates are a weak proxy for "unseen", and mapping errors and combination trials add noise.
- The durable workflow engine is unproven until the recovery exercise in 008.
- Docking scores can be mistaken for therapeutic potential if the naming in 002 slips. After 002b the misleading `confidenceScore` and `confidenceRaw` names survive only in the compatibility reader (`heisenberg/lib/saved-scores.ts`) and in the legacy `docking_results.confidence` and `affinity` columns, which a later migration drops. The unit of GNINA's `minimizedAffinity` is not stated in the GNINA text read for 002b; "kcal/mol" is the Vina convention.
- Three deploy surfaces move by hand and separately. 002b's order is: Neon migration, then the web deploy, then `modal deploy`. A web build newer than the database cannot save docking results; a worker newer than the web build sends names the old build does not read.
- The removed synchronous `dock` endpoint stays reachable on Modal until `services/docking/gnina_worker.py` is redeployed.
- A drug with no MATRIX score is not necessarily unknown to MATRIX: it never scores a pair it trained on. For rheumatoid arthritis, 66 of the 158 curated drugs that only TxGNN scores are MATRIX training labels (004b records this as `matrix_label`). The 003b join must keep "no score", "trained label" and "absent" apart, or known drugs will look like TxGNN discoveries.
- The head of a TxGNN ranking is mostly drugs it was trained on. For rheumatoid arthritis, 28 of the top 50 curated rows are PrimeKG known indications, and 60 of the disease's 68 known edges were in the graph the model scored with. The frozen table flags a known indication in any split but not whether the model saw that edge, so recalled training edges look like predictions. 003b and 005 need a per-row "seen in training" flag, which means recomputing the `full_graph`, seed 1 split in the container.
- TxGNN scores exist for the 19 development diseases only and stay `exploratory`. Matching to the curated list is by DrugBank id only (DB00151 is on two live drugs; Phosphatidylserine has no id), and tied scores make ranks among the ties arbitrary. Slice 004's completion learnings have the details.
- The candidate table's percentiles are not comparable across models: MATRIX's is over the drugs the pinned shard scores for the disease (not the shard's own `quantile_disease`, which uses a larger population), TxGNN's is over all 7,957 compounds. TxGNN scores also tie heavily (about 2,800 of 7,957 per disease) and tied drugs get distinct ranks. 005 must settle one population and a tie rule before any benchmark reads these numbers.
- A PrimeKG indication is a fact about a node. On a merged node it can belong to a sibling disease, so a drug can leave one subtype's candidates because of another's indication (003b labels these `primekg:indication_on_merged_node`).
- The candidate service (003c) is unauthenticated, loopback-only and keeps jobs in memory; it needs the pinned MATRIX store, reference lists and frozen TxGNN scores on the machine that runs it. Before it is deployed or its errors reach a browser: add auth, ship or mount the data, and map `error.message` (it can carry a local path).
- The reference cohort (005a) is small and precise: 144 eligible pairs (127 diseases, 125 groups) at the provisional 2026-03-01 cutoff, 807 from the TxGNN bundle's file date, 65 from the MATRIX upload date. Mapping is exact-name only, and the audited mapping precision is 83% (74.5 to 89.1) by a model judge, driven by trials that list a patient population as a condition. Expect wide intervals in 006.
- The cutoff decides the cohort size and the cleanliness for each scorer. 005b froze 2026-07-01 (MATRIX's upload date, an upper bound on its still-unconfirmed graph cutoff) as primary: 44 evaluation pairs in 41 groups. TxGNN is excluded from every clean comparison by rule (checkpoint `exploratory`) and has frozen scores for the 19 development diseases only, so Gate A cannot include it until its provenance is resolved and untouched diseases are scored in the container. Confirming MATRIX's real graph cutoff with Every Cure would allow an earlier, larger primary cohort, as a new manifest.
- Anything unresolved must count against newness: an ambiguous name and a drug listed in a comparator arm both hid earlier trials in 005a, and a MATRIX label on a sibling inside a merged PrimeKG node means a model saw the pair. A parent or child disease's earlier trial (19 of 144 eligible pairs) is flagged, not yet excluded.
- The comparator and primary method were chosen on a small, unclean development set (52 pairs, 15 groups; any trial date). On it, MATRIX raw is +0.011 Recall@50 over similar-disease borrowing, interval -0.039 to +0.063, so Gate A may well end as insufficient evidence.
- Gate A has too little power to separate a model from a baseline. 44 pairs in 41 groups; MATRIX raw finds one pair in the top 50 and ranks six more between 56 and 97. The comparator's lead sits on pairs it is built to find (a drug already tried for a parent or child disease: 6 groups, -0.507) and on cold-start diseases where it earns random's tie credit; without the related-disease pairs the two are level (0.028 against 0.033). Do not read the point estimate as "the model is worse" or the interval as "no difference": it is "this benchmark cannot tell". A larger or cleaner cohort needs a new manifest (MATRIX's confirmed cutoff; a TxGNN scoring run).
- The stored Gate A intervals depend on the numpy in `uv.lock` (as the manifest's do), and the result, the rules and the code that produced it are uncommitted, so only the session transcript shows they were fixed before the run. `gate_a_result.json` records the code's hashes. Commit the rules, code and result in that order if the order matters to a reader.
- Public-only validation cannot confirm any new hypothesis experimentally.
- Until slice 010, the app's disease-first path still runs the docking-first pipeline. Milestone A produces candidate tables, not a researcher-facing shortlist.

## Review Notes

- 001 (PR 16, merged): removed the legacy CLI, the old UI, the `/results-preview` page and the sync docking endpoint. 528 tests, `tsc` and `next build` passed. Drug detail view is gone until 010; there is no unattended run until 008. The Modal worker needs a redeploy to stop serving the old endpoint.
- 004a (PR 26, merged): recorded the TxGNN checkpoint and its status (`exploratory`); the smoke script's default split and seed were fixed.
- 004b (pull request into `feat/new-agent`): one independent correctness reviewer found two required fixes (the frozen record was not fully pinned, and an inferred link could have made the table eligible for a clean comparison) and three minor ones (a null score counted as shared, a withheld score not recoverable, the scoring-run split written as a constant). All were fixed with tests and 170 stage1 tests pass. The fixes were closed without a second review pass.
- 003b (working tree on `feat/003b-combine-candidate-tables`, not yet a pull request): one independent correctness reviewer found that the new trace could not catch a missed join or most field changes (fixed with tests), plus three smaller issues (merged-node indication label, a misleading MATRIX status, a negative `top_k`; all fixed) and three accepted ones (percentile populations, a known drug with no score leaving the controls list, TxGNN ties). 243 stage1 tests pass; 45 deliberate breakages all caught. The fixes were closed without a second review pass.
- 003c (working tree on `feat/003c-serve-candidate-table`, not yet a pull request): one independent correctness and API-contract reviewer found no contract defect and five minor ones, all fixed with tests (a `SystemExit` left a job running and filled the queue; a refused submit left a queued job; a non-JSON 404 read as a bad response; the request model coerced types and took a blank or NUL query; the retained-job cap was too high) and one accepted (a 422's reason is lost in the shared snippet helper). 288 stage1 and 653 web tests pass; 33 deliberate breakages all caught. The fixes were closed without a second review pass.
- 005a (working tree on `feat/005a-build-reference-cohort`, not yet a pull request): one independent correctness reviewer hunting for leakage found three required defects (earlier trials where the drug was not in an experimental arm; MATRIX read only for the pair's own MONDO id and not its merged node's members; a parent or child disease's earlier trial) and four smaller ones (the hash did not cover the group or the pins; "drug alone" ignored radiation and devices; the audit sheet carried no cohort hash; a missing snapshot manifest was tolerated). All but the parent/child rule were fixed with tests; that one is flagged and counted (19 of 144) for 005b. The audit was redone on the corrected cohort (83 of 100). 354 stage1 tests pass; 56 deliberate breakages in two rounds, all caught after fixes; all 144 eligible pairs traced to the raw files. The fixes were closed without a second review pass.
- 005b (working tree on `feat/005b-lock-fair-comparison`, not yet a pull request): one independent correctness reviewer found no leakage path (it recomputed the knowledge, a pool, two baselines and the development recalls independently) and two required fixes (the TxGNN scorer rule ignored the cutoff and a scorer it did not name was not denied; the spec's claim that a multi-pair trial counts once was false, 44 pairs come from 31 trials) plus smaller ones (the 005a hash was read from an ignored data file, the primary k was prose). All fixed with tests and the manifest refrozen with identical development results; 450 stage1 tests pass; 39 deliberate breakages all caught after fixes. Recorded, not fixed: the development set is small and unlike the evaluation, and the fixes were closed without a second review pass.
- 006 (working tree on `feat/006-decide-candidate-method`, not yet a pull request): one independent correctness reviewer, run before the locked pass so that no fix could follow a result, found no flaw that could change the claim and six that could weaken the record (a second pass writable elsewhere through `--result`; `check` reading untouched scores before finding there was no stored result; "found" in the error analysis flattering a baseline that ties the pool; cold start naming the method; an unrounded decision next to a rounded interval; a hard-coded coverage sentence). All fixed with tests before the single locked pass. 516 stage1 tests pass; 27 deliberate breakages all caught after fixes. Recorded, not fixed: the result does not verify its own code hashes, the pairs table is outside the result hash, and the fixes were closed without a second review pass.
- Environment: use Node 22 (`/opt/homebrew/opt/node@22/bin`); the default Homebrew node is broken on this machine. Check the active GitHub account before pushing.

## Change History

- 2026-12-01: Created the project from `docs/implementation-slices.md` and `docs/house-md-v2-plan.md`. Roadmap of 13 slices; 001 implemented and in review.
- 2026-12-01: Completed 001 (PR 16 merged). Widened 002 with the `confidenceScore` rename and the binding-site tier report. Added the Modal redeploy risk and an open question on promoting `feat/new-agent`.
- 2026-12-01: Prepared 002 as a draft contract. Sized medium, not small to medium. Six decisions open (stored-data rename, rollout order, run-parameter storage, compound classes, report claims, branch and CI).
- 2026-12-01: Regrouped the roadmap into milestones A to D to follow the v1, v1 extended, v2 sequence. Candidate generation (003 to 006) now comes before the evidence and run foundation (007 to 009), with a test gate after milestones A and B. Added slices for mechanism plausibility (011), exposure and safety (012) and the whole-workflow evaluation (013). 16 slices, renumbered; cross-references in 001 and 002 updated.
- 2026-12-02: Split pending work into individually testable PRs. Added explicit gates after candidate selection (006), complete v1 (013b) and target-first evaluation (014d).
- 2026-12-02: Implemented 002b on `feat/002b-preserve-worker-scores`: the worker, the web types, the database and the reader carry pose score, CNN affinity and Vina affinity as three named numbers, and a missing one is null. Additive migration 0004; the web reads both worker shapes.
- 2026-12-02: Checked 002b live: a real GNINA job through the deployed (old) worker and through a temporary copy of the new one gave the same pose and Vina scores, the new one adding the CNN affinity; migration 0004 was applied to the real Neon database with the backfill checked on old-shaped rows. The new worker was not deployed: `modal deploy` waits for the web deploy.
- 2026-12-02: Implemented 002c on `feat/002c-explain-pose-settings`: every docking result carries the settings it was produced with (binding-site method, box, exhaustiveness, poses requested and returned, CNN mode, seed, GNINA version); the GNINA command is built from that object; saved as sent in `docking_results.dock_settings` (migration 0005, additive); the results panel shows the method, or "Site unknown". Not deployed; no live GNINA run.
- 2026-12-02: Implemented 002d on `feat/002d-classify-compound-status`: the report separates investigational, preclinical, withdrawn and unknown compounds; withdrawn and unknown are set aside and never enter a repurposing block; approval is labelled "any regulator, per ChEMBL"; the conclusion no longer asks for clinical implications. Prompts and stage labels only; no migration, no deploy.
- 2026-12-02: Implemented 004a on `feat/004a-identify-txgnn-checkpoint`: a committed record of the TxGNN checkpoint (hashes, versions, split and seed with their basis) and a checker that reports `conflict`, `exploratory` or `verified`. The real checkpoint is `exploratory`: the split and seed are inferred from a file name. The smoke script's default split and seed were TxGNN's library defaults and conflicted with that evidence; fixed.
- 2026-12-02: Implemented 004b on `feat/004b-explain-txgnn-coverage` (from `feat/new-agent`, because it requires 004a, which `develop` does not have): the 19 saved development score files are pinned as one frozen table tied to the checkpoint, and a coverage report takes one disease to its PrimeKG node, the curated-drug view with a reason for every omitted row, shared coverage with MATRIX (marking pairs MATRIX trained on rather than calling them unknown), and an evidence block (known indications, borrowing weight, low-confidence flag). Merged nodes are marked as unable to identify a subtype; zero-edge diseases are flagged. Python only; no migration, no deploy, no container run.
- 2026-12-03: Completed 004 (004a merged in PR 26; 004b reviewed, fixed and open as a pull request into `feat/new-agent`). Roadmap pressure, order unchanged: 003b must keep "no score", "trained label" and "absent" apart and carry each disease's evidence block; 005 needs a per-row "seen in training" flag for TxGNN. The drug-list audit (DrugBank id matching, DB00151) should land before the eligibility policy is final. Next planned: 003b.
- 2026-12-03: Implemented and closed 003b on `feat/003b-combine-candidate-tables` (from `feat/new-agent`, which holds 003a and 004b): `combine_candidates` joins the MATRIX and TxGNN tables on the curated drug and one MONDO disease, one row per drug with a block per model, known controls kept apart, MATRIX-only tables when TxGNN has no answer, and `trace_combined_row` checks a row against both raw inputs and the join key. For rheumatoid arthritis, 1,774 candidates and 62 controls; the models share no drug in their top 10. Python only; not committed. Roadmap pressure, order unchanged: 003c serves this contract; 005 and 006 must fix the percentile population and a tie rule. Next planned: 003c.
- 2026-12-03: Implemented and closed 003c on `feat/003c-serve-candidate-table` (from `feat/new-agent`): `serve.py` queues `combine_candidates` behind `POST /submit` and `GET /status/{id}` (states queued, running, done, failed, unknown; a failed scorer and an unknown job are explicit statuses) and a thin TypeScript adapter submits, polls and waits. A served table equals the local one field for field, checked live for rheumatoid arthritis. Slice 003 is complete (003a, 003b, 003c). Python and adapter only; no route calls the adapter yet; not committed. Roadmap pressure, order unchanged: 005a is the first consumer; 005 and 006 still must fix the percentile population and a tie rule. Next planned: 005a.
- 2026-12-03: Implemented and closed 005a on `feat/005a-build-reference-cohort` (from `feat/new-agent`, which holds 003c): ClinicalTrials.gov phase 2 and 3 drug trials (118,145, pinned, 15.7 MB) mapped by exact name to Every Cure drugs and MONDO diseases, 1,108 pairs first posted since 2026-03-01, 144 eligible after excluding pairs a model knows (MATRIX labels, flags and trial flags across a merged node; PrimeKG edges), pairs with an earlier public trial in any role or a possible one through an ambiguous name, and combination-only pairs. Mapping precision audited at 83 of 100 (74.5 to 89.1). Counts at three boundaries are published; the cutoff stays provisional. Python only; not committed. Roadmap pressure, order unchanged: 005b needs the cutoff, the comparator, the percentile population and tie rule, and a rule for the parent/child and retrospective flags. Next planned: 005b.
- 2026-12-03: Implemented and closed 005b on `feat/005b-lock-fair-comparison` (from `feat/new-agent`, which holds 005a): random, popularity and two similar-disease baselines as candidate tables over one shared ranking pool; tie-aware metrics at the disease-group level; a rules file written before any result and a frozen manifest (`config/benchmark_manifest.json`, hash `adbd62bb…`) that a full rebuild reproduces. Primary cutoff 2026-07-01 (44 pairs, 41 groups); development diseases out of every evaluation; TxGNN excluded from clean comparison by rule. Comparator: similar-disease borrowing; primary method: MATRIX raw, chosen on 15 development groups. Slice 005 is complete (005a, 005b). Python only; not committed. Roadmap pressure, order unchanged: 006 runs the locked comparison once on the frozen pairs; TxGNN needs provenance and a container scoring run before it can join. Next planned: 006.
- 2026-12-03: Implemented and closed 006 on `feat/006-decide-candidate-method` (from `feat/new-agent`, which holds 005b): `benchmark_run.py` verifies the frozen manifest by a full rebuild, reads MATRIX scores for the evaluation diseases only, and runs the locked comparison once on the primary cohort and the three secondary W2 variants, with strata, a trial-resampled interval, error analysis and a pure outcome rule (`decide`). **Gate A: insufficient evidence.** MATRIX raw Recall@50 0.024 against 0.091 for similar-disease borrowing, difference -0.067 (-0.166 to +0.026) on 44 pairs in 41 groups. TxGNN, rank fusion and W1 were not run (excluded by rule; no untouched scores; no W1 cohort in the frozen benchmark). Milestone A is complete (001 to 006). Python only; not committed. Roadmap pressure, order unchanged: 007a starts milestone B with MATRIX raw as a labelled working source and similar-disease borrowing as the gate B reference; the benchmark's power is the limit, so confirming MATRIX's graph cutoff and a TxGNN scoring run are the levers for a better-powered Gate A (new manifests). Next planned: 007a.
