---
project: heisenberg
status: active
created: 2026-12-01
updated: 2026-12-01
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
- Each slice is one branch and one pull request.

## Assumptions

- Relative slice sizes are estimates, not calendar commitments.
- The existing 20-disease set is development material, not an untouched test set.
- The first milestone's runtime caps (Fast up to 10 minutes, Deep up to 60 minutes, 100 eligible candidates, 10 full dossiers) are starting values to revisit after the first complete slice is measured.

## Broad Roadmap

The order follows the project's own sequence: v1 candidate generation, tested (A); the rest of v1, tested (B); v2 target-first (C); then extensions only where a need is shown (D). Slices are numbered in delivery order. Plan ids (L, S0 to S7) refer to `docs/house-md-v2-plan.md` section 7.

Each milestone ends with a test. Nothing in the next milestone starts before the decision from that test is written down. Milestone C has its own test inside slice 014.

Slice 002 touches `heisenberg/` and the docking worker. Slices 003 to 006 are mostly Python in `services/stage1` (slice 003 also has a small TypeScript adapter), so 002 can run beside them in a second worktree. Slices that touch `heisenberg/` otherwise run one at a time.

### Milestone A: v1 candidate generation, tested

Test at the end (gate A, slice 006): does candidate generation add useful information beyond simpler methods, and which models become the default?

| Slice | Status | Purpose | Notes |
| --- | --- | --- | --- |
| 001-remove-legacy | done | Remove the legacy Python CLI and the old single-page UI. | Plan id L. Frees the repo of code nothing uses before new work starts. Merged in PR 16. |
| 002-scientific-honesty | pending | Make scores and status labels mean what they say. | Plan id S0. Opens milestone A: the safeguards come first, since every later slice reads these labels. Widened by 001 (the `confidenceScore` rename, the binding-site tier report) and prepared as a draft contract with six open decisions. Depends on 001. |
| 003-candidate-service | pending | Serve ranked drug candidates for a disease from MATRIX and TxGNN | Plan id S2a. Starts the real work of milestone A: candidate generation is built and tested before anything is built around it. Depends on 002. |
| 004-honest-txgnn | pending | Validate the TxGNN checkpoint and flag low-confidence rankings | Plan id S2b. The leakage and checkpoint safeguards the revised plan wants before any comparison. Depends on 003. |
| 005-benchmark-lock | pending | Build the ground truth and baselines, then freeze the benchmark | Plan id S2c. The protocol is frozen here, not at evaluation time. Depends on 004. |
| 006-candidate-generation-evaluation | pending | Evaluate candidate generation against simpler methods and choose the default models | Plan id S4 (T7, candidate generation). Gate A. Ends milestone A. Nothing in milestone B starts before the decision. Depends on 005. |

### Milestone B: v1 extended: the rest of the disease-first workflow, tested

Test at the end (gate B, slice 013): can a researcher inspect the shortlist, trace its evidence and see its limits, and does the full path beat the candidate table alone?

| Slice | Status | Purpose | Notes |
| --- | --- | --- | --- |
| 007-evidence-records | pending | Add typed evidence and run records | Plan id S1a. Starts milestone B (v1 extended). Storage first, workflow second: the durable workflow in 008 writes into these tables. Depends on 006. |
| 008-durable-workflow | pending | Run the pipeline on the server so a run survives restart | Plan id S1b. The largest unknown in the foundation, so the engine is chosen by a recovery exercise, not by popularity. Depends on 007. |
| 009-canonical-dossier-export | pending | Export one canonical dossier per run | Plan id S1c. Closes the foundation. A rerender reads stored evidence and makes no new searches. Depends on 008. |
| 010-evidence-and-counter-evidence-dossier | pending | Show evidence and counter-evidence for the top candidates, without docking | Plan id S3. The first slice a researcher would call useful. Mechanism and exposure checks are separate slices (011, 012). Depends on 009. |
| 011-mechanism-plausibility | pending | Check whether each candidate's mechanism fits the disease | Plan section 4.4. Part of the rest of v1: mechanisms. Depends on 010. |
| 012-exposure-and-safety | pending | Show approval, exposure and safety status for each candidate | Plan section 4.5. Part of the rest of v1: exposure and safety. Depends on 010. |
| 013-whole-workflow-evaluation | pending | Evaluate the full disease-first workflow and decide whether v1 earns promotion | Plan id S4 (full path). Gate B. Ends milestone B. No target-first work starts before this decision. Depends on 005, 006 and 012. |

### Milestone C: v2 target-first

Test inside slice 014: does the structural branch help prioritize compounds for the specified target, compared with appropriate baselines?

| Slice | Status | Purpose | Notes |
| --- | --- | --- | --- |
| 014-target-first-branch | pending | Return a controlled structural shortlist for a specified target | Plan id S6. Milestone C, after both v1 gates. Reuses the records from 007 and the dossier work, and the docking code kept from 001. Large; expect to split it into target intake and preparation, controlled docking with retained poses, and the structural benchmark when it is prepared. Depends on 007 and 013. |

### Milestone D: Extensions, selectively

Each extension needs a demonstrated need and its own test before it is built.

| Slice | Status | Purpose | Notes |
| --- | --- | --- | --- |
| 015-drug-first-discovery | pending | Return candidate indications for an existing medicine | Plan id S5. Gated: milestone D, after 014 and only with a demonstrated need. Depends on 013. |
| 016-perturbation-evidence | pending | Add a narrow public perturbation evidence source | Plan id S7. Gated by dataset feasibility. Milestone D. Depends on 013. |

## Cross-Slice Decisions

- The sequence is v1 candidate generation (A), then the rest of v1 (B), then v2 target-first (C), then extensions (D), with a written test decision after each of A and B. Basis: direct (user).
- Candidate generation is built and tested before the evidence and run foundation. The revised plan's safeguards (honest score labels, checkpoint verification, leakage controls, a frozen benchmark) land inside milestone A, in slices 002, 004 and 005, so no result is produced before they exist. Durable run state belongs to milestone B. Basis: direct (user).
- Target-first (014) is built before drug-first (015), which departs from the plan's table order. Basis: direct (user).
- TypeScript orchestrates and Python provides services. Basis: prior (`docs/roadmap.md` section 1).
- Docking is a v2 capability: the code stays, and slice 010 takes it off the default path. Basis: prior (problem statement section 9).
- Candidates come from curated databases and frozen model outputs. LLM suggestions are a separately labelled exploratory channel. Basis: prior (plan section 1).
- Scores stay separate and named; missing predictions are not zero scores or negative evidence; a source failure is a typed state, never "safe" or "inactive". Basis: prior (plan sections 1 and 4).
- Removed code lives in git history at commit `f60f892`; roadmap items that need it cite that commit. Basis: direct (user, 001).
- MATRIX and TxGNN share data through PrimeKG, so their agreement counts as consistency, not independent confirmation. Basis: prior (problem statement section 6).

## Open Questions

Each is safe to settle during the named slice, because that slice is where the answer first matters.

- Which disease is the development case, and which cohort is the independent benchmark? (005)
- The eligible-compound policy (003, for the declared compound universe) and the product jurisdiction for approval status (012).
- Human or adjudicated reference annotations for evidence extraction (010, 013).
- Checkpoint and graph provenance, including MATRIX's own graph cutoff (004, 005).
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
- Docking scores can be mistaken for therapeutic potential if the naming in 002 slips. The misleading `confidenceScore` name is still in the worker events, types and four API routes.
- The removed synchronous `dock` endpoint stays reachable on Modal until `services/docking/gnina_worker.py` is redeployed.
- Public-only validation cannot confirm any new hypothesis experimentally.
- Until slice 010, the app's disease-first path still runs the docking-first pipeline. Milestone A produces candidate tables, not a researcher-facing shortlist.

## Review Notes

- 001 (PR 16, merged): removed the legacy CLI, the old UI, the `/results-preview` page and the sync docking endpoint. 528 tests, `tsc` and `next build` passed. Drug detail view is gone until 010; there is no unattended run until 008. The Modal worker needs a redeploy to stop serving the old endpoint.
- Environment: use Node 22 (`/opt/homebrew/opt/node@22/bin`); the default Homebrew node is broken on this machine. Check the active GitHub account before pushing.

## Change History

- 2026-12-01: Created the project from `docs/implementation-slices.md` and `docs/house-md-v2-plan.md`. Roadmap of 13 slices; 001 implemented and in review.
- 2026-12-01: Completed 001 (PR 16 merged). Widened 002 with the `confidenceScore` rename and the binding-site tier report. Added the Modal redeploy risk and an open question on promoting `feat/new-agent`.
- 2026-12-01: Prepared 002 as a draft contract. Sized medium, not small to medium. Six decisions open (stored-data rename, rollout order, run-parameter storage, compound classes, report claims, branch and CI).
- 2026-12-01: Regrouped the roadmap into milestones A to D to follow the v1, v1 extended, v2 sequence. Candidate generation (003 to 006) now comes before the evidence and run foundation (007 to 009), with a test gate after milestones A and B. Added slices for mechanism plausibility (011), exposure and safety (012) and the whole-workflow evaluation (013). 16 slices, renumbered; cross-references in 001 and 002 updated.
