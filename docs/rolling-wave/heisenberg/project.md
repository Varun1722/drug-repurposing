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
- The v1 gate: a benchmark manifest is frozen before results are examined; the method is compared with the locked baselines using paired bootstrap intervals; and a written promote, retain or reject decision exists. The provisional rule is a positive lower bound on the Recall@50 improvement over the locked simple baseline, with coverage and major-stratum regressions disclosed. Too little data means reporting the uncertainty, not claiming superiority.
- Target-first: a target-specific control report, retained poses, a baseline comparison (random, ligand similarity, Vina, current GNINA ranking) and cost accounting. Unsupported structural claims are rejected.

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

Order is delivery order. Plan ids (L, S0 to S7) refer to `docs/house-md-v2-plan.md` section 7. The v1 gate sits after slice 010. Slices 006 to 008 are Python-only until the adapter in 006 and can run beside 003 to 005 in a second worktree; slices that touch `heisenberg/` run one at a time.

| Slice | Status | Purpose | Notes |
| --- | --- | --- | --- |
| 001-remove-legacy | done | Remove the legacy Python CLI and the old single-page UI. | Plan id L. Frees the repo of code nothing uses before new work starts. Merged in PR 16. |
| 002-scientific-honesty | pending | Make scores and status labels mean what they say | Plan id S0. Small and first: every later slice reads these labels. Depends on 001. Widened by 001: the `confidenceScore` field name goes too, and the worker reports its binding-site tier. |
| 003-evidence-records | pending | Add typed evidence and run records | Plan id S1a. Storage first, workflow second: the durable workflow in 004 writes into these tables. Depends on 002. |
| 004-durable-workflow | pending | Run the pipeline on the server so a run survives restart | Plan id S1b. The largest unknown in the foundation, so the engine is chosen by a recovery exercise, not by popularity. Depends on 003. |
| 005-canonical-dossier-export | pending | Export one canonical dossier per run | Plan id S1c. Closes the foundation. A rerender reads stored evidence and makes no new searches. Depends on 004. |
| 006-candidate-service | pending | Serve ranked drug candidates for a disease from MATRIX and TxGNN | Plan id S2a. Python-only until the TypeScript adapter, so it can run beside 003 to 005 in a second worktree. Depends on 001; the adapter needs 004. |
| 007-honest-txgnn | pending | Validate the TxGNN checkpoint and flag low-confidence rankings | Plan id S2b. Needs the candidate service to exist. Depends on 006. |
| 008-benchmark-lock | pending | Build the ground truth and baselines, then freeze the benchmark | Plan id S2c. The protocol must be frozen here, not at evaluation time. Depends on 007. |
| 009-first-evidence-dossier | pending | Show evidence and counter-evidence for the top candidates, without docking | Plan id S3. The first slice a researcher would call useful. Depends on 005 and 008. |
| 010-public-data-evaluation-gate | pending | Evaluate against the frozen baselines and decide whether v1 earns promotion | Plan id S4. No target-first work starts before this decision. Depends on 008 and 009. |
| 011-target-first-branch | pending | Return a controlled structural shortlist for a specified target | Plan id S6. Built after the v1 gate. Reuses the records from 003 and the dossier from 009, and the docking code kept from 001. Depends on 003 and 010. |
| 012-drug-first-discovery | pending | Return candidate indications for an existing medicine | Plan id S5. Gated: built after 011 and only with a demonstrated need. Depends on 010. |
| 013-perturbation-evidence | pending | Add a narrow public perturbation evidence source | Plan id S7. Gated by dataset feasibility. Depends on 010. |

## Cross-Slice Decisions

- Disease-first is built and evaluated before target-first. Basis: direct (user), matching the problem statement.
- The revised plan's safeguards (checkpoint verification, leakage controls, honest score labels, durable run state) go into v1 now, not after target-first. Basis: direct (user); waiting could invalidate earlier conclusions.
- Target-first (011) is built before drug-first (012), which departs from the plan's table order. Basis: direct (user).
- TypeScript orchestrates and Python provides services. Basis: prior (`docs/roadmap.md` section 1).
- Docking is a v2 capability: the code stays, and slice 009 takes it off the default path. Basis: prior (problem statement section 9).
- Candidates come from curated databases and frozen model outputs. LLM suggestions are a separately labelled exploratory channel. Basis: prior (plan section 1).
- Scores stay separate and named; missing predictions are not zero scores or negative evidence; a source failure is a typed state, never "safe" or "inactive". Basis: prior (plan sections 1 and 4).
- Removed code lives in git history at commit `f60f892`; roadmap items that need it cite that commit. Basis: direct (user, 001).
- Models: MATRIX and TxGNN share data through PrimeKG, so their agreement counts as consistency, not independent confirmation. Basis: prior (problem statement section 6).

## Open Questions

Each is safe to settle during the named slice, because that slice is where the answer first matters.

- Which disease is the development case, and which cohort is the independent benchmark? (008)
- Product jurisdiction and the eligible-compound policy (009).
- Human or adjudicated reference annotations for evidence extraction (009, 010).
- Checkpoint and graph provenance, including MATRIX's own graph cutoff (007, 008).
- Provider spend ceiling (004).
- Workflow engine, decided by the recovery exercise (004).
- Licences for model and data reuse (007, 009).
- Branch naming and base branch for later slices. Slice 001 merged into `feat/new-agent`; the project's usual base is `develop`.
- When `feat/new-agent` is promoted to `develop` and then to `main`.

## Potential Risks

- TxGNN's checkpoint configuration is unsettled, and its raw ranking has a hub problem and weak results for diseases with no known indications. Stage 1 spec sections 8 and 10.
- Training-data contamination or unknown checkpoint cutoffs could make a clean temporal-generalization claim impossible; affected scorers are reported as excluded, not repaired.
- MATRIX and TxGNN barely agree at the top of the list, partly because of what each omits. They must be compared on pairs neither trained on.
- Trial start dates are a weak proxy for "unseen", and mapping errors and combination trials add noise.
- The durable workflow engine is unproven until the recovery exercise in 004.
- Docking scores can be mistaken for therapeutic potential if the naming in 002 slips. The misleading `confidenceScore` name is still in the worker events, types and four API routes.
- The removed synchronous `dock` endpoint stays reachable on Modal until `services/docking/gnina_worker.py` is redeployed.
- Public-only validation cannot confirm any new hypothesis experimentally.

## Review Notes

- 001 (PR 16, merged): removed the legacy CLI, the old UI, the `/results-preview` page and the sync docking endpoint. 528 tests, `tsc` and `next build` passed. Drug detail view is gone until 009; there is no unattended run until 004. The Modal worker needs a redeploy to stop serving the old endpoint.
- Environment: use Node 22 (`/opt/homebrew/opt/node@22/bin`); the default Homebrew node is broken on this machine. Check the active GitHub account before pushing.

## Change History

- 2026-12-01: Created the project from `docs/implementation-slices.md` and `docs/house-md-v2-plan.md`. Roadmap of 13 slices; 001 implemented and in review.
- 2026-12-01: Completed 001 (PR 16 merged). Widened 002 with the `confidenceScore` rename and the binding-site tier report. Added the Modal redeploy risk and an open question on promoting `feat/new-agent`.
- 2026-12-01: Prepared 002 as a draft contract. Sized medium, not small to medium. Six decisions open (stored-data rename, rollout order, run-parameter storage, compound classes, report claims, branch and CI).
