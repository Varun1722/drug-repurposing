---
project: heisenberg
status: active
created: 2026-12-01
updated: 2026-12-09
---

# Heisenberg

## Finish Line

Ship one disease-first decision a researcher can reproduce: the exact claim, existing candidates and controls, the strongest evidence on each side, the decisive unknown and what to check next. A confirmed profile joins name-based retrieval; resemblance retains its donor; no defensible match is a valid result. Next, evaluate known-compound retrieval for a qualified human target, **with and without** docking. A novel design is neither required for either release nor the automatic response to an empty search.

## Success Criteria

- A researcher can reproduce a shortlist from its manifest, trace each claim to stored evidence, see what argues against each candidate, see what evidence is missing, and resume an interrupted run.
- Engineering gates hold and are checked deterministically where possible: every exported candidate references a manifest; every typed claim has a resolvable evidence id or an `unverified` label; no positional confidence values anywhere; no silently resolved ambiguous mapping; every tested restart case recovers without duplicating a completed job; every source failure keeps its missingness.
- A dossier completes when no structure is available.
- Gate A is closed: insufficient evidence of superiority; exploratory TxGNN and rank fusion were not scored in the locked decision. Keep the result, rules and input hashes; allocate a **new** PR, artifact version and, for a new performance claim, an untouched evaluation set. Do not revise 001–006 or rerun that holdout to select a method.
- Gate B (end of milestone B, slice 013): the full workflow is compared with the candidate table alone on the same frozen cases and budgets; an independent evidence review with a predeclared error threshold is done; interruption, source-failure and budget fault injection pass; and a written promote, retain or reject decision exists.
- Gate C (014d): on one human target, compare existing-neighbour retrieval alone with retrieval plus GNINA on the same pool, budget and review slots against held-out measured activities. Show coverage, controls, failures, costs and the decision to use docking or skip it for that setting. Binding, modulation, selectivity and efficacy remain distinct.

## Non-Goals

- No clinical recommendation or claim of experimental validation. Evaluate against public observations. A later trial registration, reported benefit and reported failure are different outcomes; append them to a dated prediction, never rewrite what the system knew.
- A single composite probability of repurposing success. Scores stay separate and named.
- De novo design is outside milestones A–C. The canonical plan gates a later small-molecule design pilot separately; protein-binder design remains a distinct future capability. No new graph-model training, per-run property-model training, whole-proteome screening, routine molecular dynamics, virtual-patient models or agent swarms.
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

The [canonical House MD v3 plan](../../house-md-v3-plan.md) defines the product and scientific release policy. This table supplies delivery order and prerequisites for numbered PRs; unnumbered design extensions are not committed slices.

**Start with 007a, not another model.** Carry one recorded candidate through save → evidence → recovery → export. Three follow-on PRs close gaps without reopening A: **007d** makes the benchmark's treatment-overlap comparator available to the product as its own source; **013p** locks Gate B before developing against its cases; **008s** protects the worker seam before the integrated workflow uses it. These IDs are stable; read the rows top to bottom for merge order, not numerical order.

**How to deliver each pending row.** A row is proposed, not approval to build or deploy. At prepare time pin files/owner, demo input, result and failure case, numeric resource estimates/caps and unresolved scientific decisions. The [delivery skill](../../../.claude/skills/heisenberg-delivery/SKILL.md) governs lanes, models, checks, review and sign-off; [TigerStyle](../../../.claude/skills/tigerstyle/SKILL.md) governs invariants, paired read/write checks, external validation, explicit settings, missing/dropped data and limits. Stop for contract approval or a blocking decision. Do not obtain scientific sign-off from green CI.

| Lane | Build and release evidence |
|---|---|
| Science/security — changes a research result, access or spend | Fable; independent contract-only tests in parallel, separate file owners; named scientific/security audit or formal gate. Two to three reviewers (correctness plus science/security), user signs off on demo and numbers. Run the independent Stage 1 audit when outputs/rules change; report the eligible population as well as violations. |
| Feature — plumbing without those effects | Opus; code and failure-case tests together, one reviewer, demo a real input/output and failure. If review reveals an access, cost or scientific decision, raise the lane. |
| Chore — mechanical only | Haiku; independent background worktree and CI. Roadmap cleanup never blocks science unless its failure violates a named gate. |

Run the affected-area gates from delivery §4 at integration. For named ordering models run TLC **before** implementation and exercise an actual recovery; for every-input properties use tests against the real implementation. Record a deliberately broken case caught by each formal check. Review once with `ponytail-review` and TigerStyle §12; repeat for must-fixes affecting science/security. At completion tag findings, promote repeatable failures to the cheapest effective check, record at most five learning bullets and put open items in the roadmap.

**Parallel work means independent files as well as independent dependencies.** For example, after 007b a Gate B protocol author (013p) and a recovery owner (008a) can work in separate worktrees if their declared files do not overlap. After 010c, mechanism (011) and exposure (012) can proceed likewise. PRs sharing a slice file or migration/schema owner run serially. Merge in table order; rebase and rerun gates. Only the integrating session updates this index for merged delivery, never parallel slice branches.

### A · Candidate generation and Gate A — complete, historical order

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

### B · Disease or public profile to a defensible dossier — next

| PR | Walkthrough | Requires |
|---|---|---|
| [007a](slices/007-evidence-records.md#007a) | Save one reproducible candidate (done) | 006 |
| [007b](slices/007-evidence-records.md#007b) | Trace one claim to evidence (done) | 007a |
| [013p](slices/013-whole-workflow-evaluation.md#013p) | Freeze the independent Gate B cases, evidence audit, budgets and decision rule before tuning (done) | 007b |
| [013q](slices/013-whole-workflow-evaluation.md#013q) | Gate B protocol v2: a two-model review panel that must qualify before it judges (done; the qualification run is deferred) | 013p |
| [007d](slices/007-evidence-records.md#007d) | Serve treatment-overlap candidates with their own provenance; no frozen scorer edits (done) | 007a |
| [007c](slices/007-evidence-records.md#007c) | Show profile identity, analogue or abstention without transferring a donor rank (done) | 007b, 013p |
| [008a](slices/008-durable-workflow.md#008a) | Confirm Inngest against the crash/reconciliation model using a local recovery exercise (done) | 007b |
| [008s](slices/008-durable-workflow.md#008s) | Protect and bound the candidate worker seam before remote integration (done) | 008a |
| [008b](slices/008-durable-workflow.md#008b) | Resume an owner-scoped candidate job on the server; persist artifact references (done) | 008a, 008s, 007d |
| [008c](slices/008-durable-workflow.md#008c) | Cancel or stop at the reserved budget without duplicate paid work (done) | 008b |
| [009](slices/009-canonical-dossier-export.md#009) | Lock a dated prediction and export the stored dossier without a live search | 008c |
| [010a](slices/010-evidence-and-counter-evidence-dossier.md#010a) | Trace registration, outcome and stopping reason to their actual trial records | 009, 013p |
| [010b](slices/010-evidence-and-counter-evidence-dossier.md#010b) | Trace a literature claim | 010a |
| [010c](slices/010-evidence-and-counter-evidence-dossier.md#010c) | Inspect disease-first dossiers and one analogue transfer | 010b, 007c |
| [011a](slices/011-mechanism-plausibility.md#011a) | Check mechanism direction | 010c |
| [011b](slices/011-mechanism-plausibility.md#011b) | Distinguish explanation from mechanism | 011a |
| [012a](slices/012-exposure-and-safety.md#012a) | Verify indication and label risks | 010c |
| [012b](slices/012-exposure-and-safety.md#012b) | Compare exposure with measured activity | 012a |
| [013a](slices/013-whole-workflow-evaluation.md#013a) | Audit the dossier, profile outcomes and transfer claims against the locked protocol | 011b, 012b, 006, 013p |
| [013b](slices/013-whole-workflow-evaluation.md#013b) | Decide whether disease-first is ready | 013a |

### C · Human-target and known-compound retrieval; docking must earn its place

| PR | Walkthrough | Requires |
|---|---|---|
| [014a](slices/014-target-first-branch.md#014a) | Resolve a human target; freeze exact-target measurements and independent controls | 013b |
| [014b](slices/014-target-first-branch.md#014b) | Resolve compound forms and known neighbours; prepare only qualified structural inputs | 014a |
| [014c](slices/014-target-first-branch.md#014c) | Reuse GNINA with retained poses and explicit controls; missing pocket skips docking, not review | 014b |
| [014d](slices/014-target-first-branch.md#014d) | Decide retrieval alone versus retrieval plus docking on matched inputs and budgets | 014c |

### D · Optional extensions after gate C

015 and 016 are independent opt-ins after the **recorded Gate C decision**, not automatic next deliveries. Reverse indication search is a different question from retrieving known chemical neighbours in C. A lack of docking benefit is not a reason to discard existing-compound retrieval.

| PR | Walkthrough | Requires |
|---|---|---|
| [015a](slices/015-drug-first-discovery.md#015a) | Reverse the candidate query if needed | 014d |
| [015b](slices/015-drug-first-discovery.md#015b) | Evaluate drug-first rankings | 015a |
| [016a](slices/016-perturbation-evidence.md#016a) | Check perturbation data feasibility if needed | 014d |
| [016b](slices/016-perturbation-evidence.md#016b) | Test incremental perturbation evidence | 016a |

**Unnumbered design decision after C** ([v3 §5](../../house-md-v3-plan.md#5-design-and-structural-evaluation)). Open a science/security slice only if a researcher approves one public human-target case, a measured ligand series, the property to preserve/improve, an existing comparator, a disconfirming measurement, and a spend ceiling. Freeze the holdout, evaluation budget, reviewer slots and acceptance rule first. Compare retrieving existing neighbours, simple enumeration and one pretrained generator; retain structures, forms, provenance, duplicated proposals, limitations and a justified empty result. The deliverable is a comparative dossier and a proceed/retain/stop decision, not a live generator or a hit claim. A useful existing drug may remain a candidate **and** the comparator. Do not require a failed search, 015, 016 or a positive docking result. Protein binders require a separate future case, worker and controls; no PR, shared GNINA mode or placeholder UI now. On-demand TxGNN also has no delivery commitment without a coverage need and versioned resource/provenance policy.

## Cross-Slice Decisions

- A is the frozen retrieval experiment; B is disease/profile review; C tests the incremental value of structural screening; D is opt-in. Each of A, B and C ends with a recorded decision, not an automatic promotion of the method tested.
- Qualified human-target retrieval (014) precedes optional reverse indication search (015). Compound-form input and known neighbours do not depend on reverse disease ranking.
- TypeScript owns orchestration, authorization, Postgres writes and the bounded evidence view. Python interprets science against pinned references (DuckDB/Parquet) or models; pass large structures/poses by hash and reference. No separate graph database or per-request model training is needed for these slices.
- 010 must work without a structure. 014 evaluates GNINA conditionally for small molecules; any future design pilot reuses that worker only for a controlled structural question.
- Candidates come from curated databases and frozen model outputs. LLM suggestions are a separately labelled exploratory channel. Basis: prior (plan section 1).
- Scores stay separate and named; missing predictions are not zero scores or negative evidence; a source failure is a typed state, never "safe" or "inactive". Basis: prior (plan sections 1 and 4).
- Removed code lives in git history at commit `f60f892`; roadmap items that need it cite that commit. Basis: direct (user, 001).
- MATRIX and TxGNN share data through PrimeKG, so their agreement counts as consistency, not independent confirmation..
- Never fuse source ranks in the product. A drug is a known control if MATRIX flags it, MATRIX trained on it as a positive, or PrimeKG lists it for the disease; expose merged-node limitations. A trained negative stays visible with its label. New retrieval sources add provenance, not votes.
- Gate A (006) is recorded as **insufficient evidence**: MATRIX raw Recall@50 0.024 against 0.091 for similar-disease borrowing on 41 groups, difference -0.067 (-0.166 to +0.026). No model combination is shown to beat the baseline. Milestone B proceeds with MATRIX raw as a working candidate source labelled "not shown to beat similar-disease borrowing"; similar-disease borrowing stays the reference for gate B. TxGNN and rank fusion are out of the decision (excluded by rule; unscored on untouched diseases). The consequence was declared before the run and is the author's proposal, open to change by the roadmap owner. Basis: direct (the frozen threshold in 005b; the consequence is 006's).
- The workflow engine is **Inngest, hosted on Inngest Cloud's Free plan**, with the local Inngest Dev Server for development and tests. 008a confirms it with the recovery test instead of choosing; if it fails, reopen the shortlist. Reasons and limits are in [slice 008, Decisions](slices/008-durable-workflow.md#decisions). Basis: direct (user, 2026-12-08).
- Existing formal gates stay with their owners: 007a saved-run compatibility, 008a job reconciliation, 008c cancel/spend ordering, 013b evaluation metrics. Additional checks in pending contracts supplement these; unrelated debt stays in [roadmap §9.6](../../roadmap.md#96-formal-checks-tigerstyle-14).

## Open Questions

Each is safe to settle during the named slice, because that slice is where the answer first matters.

- Rheumatoid arthritis was the development walkthrough, not an untouched outcome case. Historical benchmark and cutoff choices are recorded in 005. For the forward plan:
- 007d/012: pin eligibility rules for the served compound universe; name the jurisdiction for approval claims.
- 013p: secure independent annotations, case custody and reviewers **before** tuning. No independent reviewer, no independent validation claim.
- Checkpoint and graph provenance, including MATRIX's own graph cutoff (004, 005). 004 found the TxGNN checkpoint `exploratory`: its split and seed are inferred from a file name, and its data cutoff and PrimeKG release are unknown.
- Provider spend ceiling (008).
- Inngest is selected; 008a tests recovery locally before 008s/008b expose or rely on a remote service.
- 007c/007d/010/011: check redistribution rights at ingestion. A source lock or citation is not a redistribution licence.
- Branch naming and base branch for later slices. Slice 001 merged into `feat/new-agent`; the project's usual base is `develop`.
- When `feat/new-agent` is promoted to `develop` and then to `main`.

## Potential Risks

The following includes dated risks recorded during 001–006. References to those slices describe what was known then, not instructions to reopen them; the Gate A decision above supersedes pre-run forecasts.

- TxGNN's checkpoint configuration is unsettled, and its raw ranking has a hub problem and weak results for diseases with no known indications..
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
- 2026-12-08: Decided the workflow engine for 008: Inngest on Inngest Cloud's Free plan, with the local Dev Server for development (008 Decisions). 008a now confirms the choice with its recovery test. Also recorded: the TigerStyle follow-ups (`docs/roadmap.md` section 9, including that the Modal docking endpoint is open to anyone with its URL) and the delivery workflow (`.claude/skills/heisenberg-delivery/SKILL.md`: lanes, models, gates, parallel worktrees, learning rule). Order unchanged: 007a is next.
- 2026-12-08: Added formal checks to the delivery workflow (tigerstyle §14; heisenberg-delivery contract block, gates, review and learning rule) and to 007a, 008a, 008c and 013b. Roadmap §9.6 lists the rest, including a suspected race between account deletion and requests in flight; §9.2 gains "unknown must not mean lost" for Stage 1's job table. Order unchanged.
- 2026-12-09: Replanned the pending PRs against v3 and the two delivery skills. Kept completed 001–006 and Gate A frozen; added product baseline (007d), protected seam (008s) and early Gate B protocol (013p). 007a remains next; design stays conditional after Gate C.
- 2026-12-09: Completed 007a on `feat/007a-save-reproducible-candidate`, fast-forwarded into `feat/new-agent` locally (not pushed). Migration 0007 adds `run_manifests` and `candidate_hypotheses`; `lib/candidate-records.ts` saves one recorded stage 1 row with its manifest in one SQL statement and reopens it offline with hash checks. 58 new tests, two fast-check properties, two Opus reviewers (9 findings, all fixed); the user signed off on the demo. Neon is not migrated (roadmap §9.5). Next: 007b; after it, 013p, 007d and 008a can run in parallel worktrees.
- 2026-12-09: Completed 007b on `feat/007b-trace-one-claim`. Migration 0008 adds `evidence_artifacts` (global, hash-addressed, CC0 content only), `claim_records` and `evidence_records`; `lib/evidence-records.ts` links a claim about Teriflunomide to three passages of the stored openFDA ARAVA (leflunomide) label, or saves it unverified with a reason, and reopens it offline with every check re-run. 78 new tests, two Opus reviewers (8 findings, all fixed); the user signed off on the demo. Migrations 0006–0008 applied to the Neon database in `heisenberg/.env`. 007a (with the five landing commits) merged as PR #33 and 007b as PR #34. Next, in parallel worktrees: 013p, 007d and 008a; merge order 013p → 007d → 008a.
- 2026-12-09: Merged 007d (PR #35: known-treatment overlap served as its own stage 1 job kind, with donors, controls and `no_evidence` reasons), 008a (PR #36: TLA+ job-protocol model, `stage_jobs` migration 0009, one Inngest function with an idempotency key and a service-epoch fence, confirmed by a Dev Server recovery), 013p (PR #37: Gate B protocol v1 frozen, manifest `d558f02a…`) and 013q (PR #38: protocol v2 with a two-model review panel; its 2,400-call qualification run is deferred by the user, so no judged Gate B rate is possible until it runs), plus PR #39 (roadmap: 0009 applied to Neon). Migrations 0006–0009 are on the Neon database in `heisenberg/.env`. Gates at `468e8bc`: web 998/998, stage 1 1,134 passed. Next, in parallel worktrees: 007c and 008s; merge order 007c → 008s.
- 2026-12-09: Merged 007c (PR #41: one masked Gate B development Phenopacket compared with disease analogues by pinned phenotype similarity; identity, analogue or none, with donor ids and ranks kept with donors) and 008s (PR #42: the stage 1 job contract is authenticated, versioned and bounded; idempotency keys bound to caller, version and request digest; migration 0010 `stage_jobs.request_sha256`; 008a's model extended). Migration 0010 applied to the Neon database in `heisenberg/.env` after merge (`stage_jobs` was empty). Gates at `a417e2b`: web 1,113 passed; stage 1 1,314 passed, 29 skipped; job-protocol model and its broken variants as expected; Gate B v2 verifies. Next: 008b, alone (008c and 009 follow it in order; C waits for 013b).
- 2026-12-10: Merged 008b (PR #44): the candidate stage runs on the server through the 008s contract and Inngest, survives a closed browser and a restart during polling, and saves the same candidate (007a records) and treatment-overlap record (`overlap_records`, migration 0011) with execution, artifact validation and scientific acceptance kept as separate states; saved candidates are capped at 100 per run. Migration 0011 is on the Neon database in `heisenberg/.env` (12 migrations). Gates at `ac2e278`: web 1,548 passed; stage 1 1,314 passed, 29 skipped; the job-protocol model and its broken variants as expected; Gate B v2 verifies. The Gate B qualification run (013q) is in progress in its own worktree. Next: 008c, alone (009 follows it).
- 2026-12-10: Merged 008c (PR #46): spend, token, deadline and cancellation limits enforced at the server; the estimate is reserved before paid dispatch and reconciled at commit, with no paid step after cancel; mode ceilings recorded per run (migration 0012 `spend_gate`); 008a's model extended with cancellation and parallel calls. Migration 0012 is on the Neon database in `heisenberg/.env` (13 migrations). Gates at `33ae1ba`: web 1,867 passed; stage 1 1,314 passed, 29 skipped; docking 49 passed; job-protocol model and its broken variants as expected; Gate B v2 verifies. The Gate B qualification run (013q) is still in its own worktree. Next: 009, alone (010a follows it).
