# House MD evidence driven repurposing plan revision 2

> Superseded by the [canonical House MD v3 plan](house-md-v3-plan.md). This revision is retained for historical rationale, not current scope or delivery status.

30 November 2026 · Proposed implementation plan · Public datasets only

## 1. Outcome and scope

House MD should help a researcher select a small set of existing drugs worth investigating for a specified disease, understand why each might work, see what argues against it, and identify the next evidence needed. The central product is a reproducible candidate dossier with inspectable evidence and uncertainty. A fluent report is one view of that dossier.

The recommended next milestone is **one dependable disease-first path from normalized intake to a versioned, evidence-backed shortlist, evaluated against simple baselines on frozen public data**. Drug-first and target-first entry points follow on the same infrastructure. More models, agents or simulations are adopted only when they improve a measured decision.

**Confirmed constraint:** public datasets only for the next few months. No wet-lab or CRO access is assumed. Public retrospective validation can establish benchmark performance and evidence quality; it cannot experimentally validate our new hypotheses. Preserve an experiment handoff format for future collaborators, without making external experiments a prerequisite for completing this phase.

This is **revision 2 of the overall plan**, not a declaration that the old target-first product milestone called “v2” is complete or now first priority. Read alongside [roadmap](roadmap.md), and [source-by-source review](house-md-v2-source-review.md).

### Decisions this revision proposes

| Topic | Proposed decision |
|---|---|
| Primary audience | Researchers evaluating repurposing hypotheses. |
| First delivery | Disease-first, existing approved/clinical-stage compounds, evidence retrieval and public-data evaluation. |
| Architecture | Retain TypeScript orchestration and Python chemistry/model services. Move workflow authority off the browser. |
| Candidate generation | Curated database evidence and frozen model outputs propose candidates. LLM suggestions are a separately labeled exploratory channel, never an uncited authoritative source. |
| Docking | Optional, target-qualified supporting analysis; a missing structure never prevents an evidence dossier. |
| Ranking | Preserve separate scores and evidence dimensions. Do not invent a universal probability of repurposing success. |
| Experimental learning | Public assay ingestion now; collaborator result ingestion later. Version and validate every update. |
| Patient context | Disease subtype, biomarkers, tissue and population constraints for research. No patient treatment recommender. |
| Budget | CPU-first and existing model reuse. No bulk screening, new training or GPU dependency for the first milestone. |

## 2. Why these six sources change the design

The [source review](house-md-v2-source-review.md) evaluates each requested link, its limits and concrete implications. The combined design response is:

1. **Separate scientific questions.** Target relevance, binding, modulation, cellular response, exposure and clinical outcomes require different evidence and benchmarks.
2. **Close a real feedback loop.** Store assay observations and outcomes in a reusable form; distinguish them from software completion and generated interpretations.
3. **Use bounded scientific workers.** Persist state and complete task briefs, keep large artifacts outside model context, and verify completion with deterministic checks.
4. **Treat computation as conditional.** Add a stage only when it addresses a named uncertainty and has an independent check. More simulations do not automatically strengthen a hypothesis.
5. **Test shortcuts before celebrating accuracy.** Compare with popularity, chemical similarity and other simple baselines; investigate source overlap and training contamination.

These are project recommendations informed by the sources, not claims that any source has validated House MD. Recursion's platform description is an architectural reference; the weekend campaign is an execution case report; the multiscale stack is partly a research agenda. Repuragent provides inspectable engineering patterns. Walters' critique and the underlying experimental benchmark study motivate explicit falsification controls.

## 3. Current implementation and reconciliation

Code baseline inspected: `e0f087831ecc9bde515f783768f38757cf2a7ab9`. Existing untracked user files are outside this plan's edits. This assessment inspected code and documentation; it did not rerun remote services, model inference or scientific benchmarks.

| Current behavior and code | Consequence | Revision 2 action |
|---|---|---|
| [Browser controller](../heisenberg/app/page.tsx) runs disease review, structure retrieval, docking, expansion and report stages. | Research depends on a browser session and a structure-first route. | Durable server workflow; a dossier path that does not require docking. |
| [Review route](../heisenberg/app/api/review/route.ts) extracts candidates from generated literature prose and PubChem searches. Abstracts are truncated to 500 characters. | Evidence can be lost before extraction; candidate provenance is not a first-class record. | Extract typed claims from preserved primary records and relevant passages. |
| [UI](../heisenberg/app/page.tsx) assigns protein confidence as `90 - i * 5`; docking scores appear as percent confidence. | Display values imply unsupported certainty. | Remove positional confidence; use explicit score names and evidence states. |
| [Docking worker](../services/docking/gnina_worker.py) returns GNINA pose and affinity scores; ranking uses CNN pose score. | Pose plausibility can be mistaken for therapeutic potential. | Preserve score semantics, compare ranking methods and calibrate only defined endpoints. |
| [PDB lookup](../heisenberg/lib/pdb.ts) uses human-only text search with X-ray/resolution filters; CIF fallback has no conversion. | Organism/chain selection and format handling can invalidate a structural run. | Identifier-based structure selection and explicit preparation contract. |
| [ChEMBL adapter](../heisenberg/lib/chembl.ts) resolves stage by InChIKey and handles some withdrawal cases. | A useful foundation, but approval jurisdiction/indication and molecular forms remain more detailed than one stage value. | Separate status, market, indication, molecular form and evidence date. Preserve existing verified behavior. |
| [Stage classifier](../heisenberg/lib/stage.ts) keeps six classes (disease-purposed, repurposing, investigational, preclinical, withdrawn, unknown) and the report groups them in four; withdrawn and unknown are set aside, never a repurposing block (002d). | "Approved" is any regulator per ChEMBL and "mainstream" is the literature review's claim, neither checked against an indication. | Separate status, market and indication when 010 adds real indication data. |
| [Stage 1](../services/stage1/src/stage1/) has disease lookup, crosswalks and MATRIX store; [TxGNN scripts](../services/stage1/docker/txgnn/) support scoring/explanations. | Scientific foundations exist but the candidate API, benchmark and UI connection are unfinished. | Finish these contracts before adding another graph model. |
| [Reports](../heisenberg/app/api/report/route.ts) require docking results; [paper generation](../heisenberg/app/api/paper/route.ts) rewrites truncated summaries. | Reports are not reproducible renderings of complete evidence. | Render canonical tables and manifests; constrain prose to identified evidence. |

### Resolve conflicting older instructions before implementation

- The README and roadmap choose **TypeScript orchestration**, while older planning tables proposed Python orchestration. Retain the newer architectural decision.
- Stage 1 records CPU smoke-test success but retains an older “CPU is unproven” risk. Preserve measured results and remove stale wording when updating that specification.
- The TxGNN smoke script defaults to `complex_disease`, seed 42; the spec describes an example `full_graph` checkpoint and uncertain seed. A validated manifest must settle the configuration; a filename or plausible rankings are insufficient.
- Replace the Stage 1 assertion that post-cutoff trial start dates guarantee unseen trials. Registration, earlier phases and publications can predate the start date.
- Small exploratory lists do not establish that TxGNN never generalizes to unseen diseases. Restate those observations as concerns about this checkpoint/configuration pending controlled evaluation.
- A source being public or this project being open does not resolve licenses. Keep source/model terms with versions before redistribution.

## 4. Scientific architecture

```mermaid
flowchart TD
    A[Disease and context] --> D[Resolve entities and define hypothesis]
    B[Drug and formulation] --> D
    C[Target sequence or structure] --> D
    D --> E[Retrieve candidates and preserve method scores]
    E --> F[Retrieve evidence and counter evidence]
    F --> G[Check mechanism direction and biological context]
    G --> H[Assess exposure safety and feasibility]
    H --> I[Prioritize with explicit uncertainty]
    G --> J[Optional qualified structural analysis]
    J --> I
    I --> K[Versioned dossier and next evidence request]
    K --> L[Public assay and outcome ingestion]
    L --> M[Independent evaluation and versioned updates]
```

All stages write to a shared evidence store and immutable artifact storage. Evaluation uses a separate frozen dataset and cannot access later evidence through live search or workflow memory.

### 4.1 Intake and entity resolution

Resolve diseases to MONDO with original text, matched synonym, mapping method and ambiguity. Preserve model-specific merged nodes and all member diseases. Never silently choose the first close match. Ask the user when a choice changes the scientific question; a disease unavailable in a model is a coverage result, not a reason to substitute another disease.

A public research profile can enter without a diagnosis. Compare its observed findings with pinned disease annotations; show the matching, conflicting and unassessed findings for each analogue. Researcher-confirmed identity joins the name path. Otherwise retain the profile ID and the named donor for each borrowed hypothesis; no donor model score belongs to the profile. See the [profile-to-analogue walkthrough](rolling-wave/heisenberg/slices/007-evidence-records.md#007c).

Resolve drugs using stable source IDs, parent structure and form-specific identifiers. Preserve stereochemistry, salt, prodrug, active metabolite, combination product and formulation relationships. Parent-level deduplication must not erase differences relevant to exposure or activity. Non-small-molecule candidates need their own identity and analysis paths.

Target input includes UniProt/sequence identity, organism, isoform/mutation, chain and relevant tissue. Store whether the hypothesis concerns direct binding, pathway modulation, symptomatic action or phenotypic rescue. These are different questions even when they involve the same drug–disease pair.

### 4.2 Candidate generation

Finish `generate_candidates`. Preserve MATRIX raw/transformed variants, TxGNN outputs, model versions, native ranks, coverage and known-pair flags. Restrict the default product view to the declared compound universe. Retain research compounds and known treatments as explicit optional groups, with known treatments useful as controls.

Compare models on both their common eligible universe and their full native coverage. Report how many candidates disappear through mapping, unavailable scores or eligibility filtering. Missing predictions are not zero scores or negative evidence.

Keep each source's rank as the reason a drug was retrieved. Do not compute a weighted retrieval score or fuse ranks for the shortlist. Records with shared graph or study origins are not independent support.

### 4.3 Evidence and counter-evidence retrieval

Use structured APIs for structured records and Exa for discovery and targeted gap filling. Initial adapters: PubMed/PMC where accessible, ChEMBL, Open Targets, ClinicalTrials.gov and drug-label sources. Record release, query, retrieval time and original identifiers. Cache raw responses under their source terms.

Every shortlist candidate receives an explicit counter-evidence pass: unfavorable results, relevant safety restrictions, conflicting mechanism, failed target engagement, inadequate exposure and disease-context mismatch. A stopped trial must carry its actual reason; recruitment failure, commercial withdrawal, futility and toxicity are distinct. A null result requires endpoint, comparator, population and uncertainty, rather than a universal “does not work” label.

Search results locate evidence; search snippets are insufficient for decisive claims. Retrieve the pertinent passage or structured result and retain it. Preserve retractions, corrections, registry/publication links and duplicate-study relationships. Do not treat multiple publications of one trial as independent replications.

Source failures produce typed states: `not_found`, `not_queried`, `unavailable`, `ambiguous`, `unsupported`. None means “safe” or “inactive.” A blocked decisive source leaves the corresponding conclusion unresolved.

### 4.4 Mechanistic plausibility

For each supported path, record direction of modulation, species, tissue/cell context and the sign of the disease effect. A transporter link, shared side effect or graph resemblance path is a model explanation, not automatically a therapeutic mechanism. Keep both views where useful.

Use curated drug mechanisms and genetic/functional evidence to corroborate hypotheses. [Open Targets](https://platform-docs.opentargets.org/evidence) provides standardized evidence and direction annotations; the project must still assess whether the context matches. A drug inhibiting a target whose loss worsens disease should trigger a visible contradiction, not disappear inside a prose synthesis.

### 4.5 Exposure and safety

For existing medicines, retrieve observed human PK and relevant labels before predicting generic ADMET. Match proposed route, formulation, duration, tissue, active moiety and population. Preserve assay units, endpoint type, protein conditions and species. Never substitute a docking affinity estimate for measured potency.

An exposure/potency comparison is meaningful only with compatible quantities and justified assumptions. Total plasma concentration, unbound plasma concentration and intracellular/tissue exposure are not interchangeable. For valid comparisons, show inputs and uncertainty ranges; otherwise mark exposure unresolved. The [kinase-inhibitor study](https://www.cell.com/cell-reports-medicine/fulltext/S2666-3791(23)00404-4) illustrates why realistic concentrations and serum effects can change repurposing conclusions, without supplying a universal cutoff.

Use separate states for observed hazard, predicted alert, lack of evidence and clinical contraindication in a particular context. Maintain approval and withdrawal by jurisdiction and date. A default shortlist can exclude ineligible or withdrawn products by policy, but retain their evidence and exclusion reason. Rescue exceptions require an explicit research rationale.

ADMET models fill named gaps. Each adapter supplies endpoint definition, units, training/calibration provenance, domain indicators, version and uncertainty. For conformal classifiers, preserve endpoint-specific labels; `{hERG inhibitor, non-inhibitor}` means ambiguity, not a 50% risk estimate or a verdict on overall safety. For regressors, preserve interval and confidence level. [CPSign](https://link.springer.com/article/10.1186/s13321-024-00870-9) explains these outputs and the conditions behind their coverage. Do not train a new solubility model per campaign when no suitable independent dataset exists.

### 4.6 Optional structural work

Run a structural branch only when a direct interaction is a meaningful hypothesis and target/pocket controls are available. The campaign specification defines the question, expected decision value, controls, candidate count and budget before jobs start.

Required preparation includes format validation and CIF conversion; organism/chain/sequence checks; relevant biological assembly; alternate conformations; protonation/tautomers; missing pocket residues; metals/cofactors; and a recorded water/ligand policy. Choose the site from target biology and controls, not merely the largest hetero-residue. Preserve original and prepared structures with hashes.

Retain actual pose coordinates, input identities, box definition, engine version, parameters, seeds and failure artifacts. Validate stereochemistry, geometry and clashes, using [PoseBusters](https://pmc.ncbi.nlm.nih.gov/articles/PMC10901501/) or equivalent checks. Geometry passing is necessary evidence about a pose, not proof of activity.

Use redocking where a reference exists, plus relevant measured actives/inactives and ligand-only similarity baselines. Keep GNINA pose score, CNN affinity and Vina score separate. GNINA's own [virtual-screening study](https://pmc.ncbi.nlm.nih.gov/articles/PMC8659095/) distinguishes pose quality from affinity. Per-target calibrated performance must precede any screening-confidence claim.

Do not infer fold selectivity from docking-score differences across proteins. Selectivity requires matched experimental measurements or a separately validated quantitative method. Short MD can diagnose instability under a stated protocol; lack of unbinding does not prove affinity, selectivity or efficacy. MD, additional engines and free-energy work remain gated extensions, with ablation evidence and explicit compute limits.

### 4.7 Ranking and dossier

Prefer a transparent decision table over a single composite confidence number. Show model rank, mechanism support, experimental support, contradictions, exposure, safety, missingness and novelty separately. Order by declared eligibility rules, evidence strata and a versioned ranking policy; unresolved candidates remain visible in a separate investigation queue.

The dossier includes: exact hypothesis and entities; source-specific scores; supporting and conflicting records; assumptions; exclusions; coverage and failures; structural controls if run; next evidence needed; and a run manifest. Every claim is labeled observed, curated, predicted, inferred or unverified. A citation link passing validation is necessary but does not prove that the passage supports the claim.

Lead with “drug, subtype, proposed effect, endpoint”: distinguish symptom relief, disease modification and unknown. Show the strongest applicable finding for and against that same claim, or the search state if none was found. Prefer direct, independently sourced evidence in the relevant population and endpoint over indirect analogies; retain conflicting studies side by side. Show the decisive unknown separately. End with investigate, defer or set aside and the observation that would change that decision; a model rank cannot override a documented contradiction.

Generate canonical results tables and methods from structured records. Use the LLM for bounded explanation with evidence IDs, then check claim support. Reports and scientific-paper exports share the same facts. Avoid automatic claims of novelty, patentability, freedom to operate, clinical benefit or experimental validation.

## 5. Data contracts and durable execution

### 5.1 Minimum records

| Record | Required fields |
|---|---|
| `RunManifest` | Run ID, input/context, code commit, workflow/prompt/model versions, data snapshots, container/dependency hashes, policy, budget, timestamps, parent run. |
| `EntityMapping` | Input, canonical ID, source IDs, exact/ambiguous/merged state, mapping version, form/organism details, reviewed choice. |
| `CandidateHypothesis` | Drug–disease–context identifiers, hypothesis type, desired modulation, proposer, eligibility/known-use status, per-model scores/ranks and coverage. |
| `EvidenceRecord` | Record ID/URL, passage or raw-artifact pointer, study/assay ID, source version, publication/availability/retrieval dates, context, direction, effect and units, evidence class, provenance lineage. |
| `ClaimRecord` | Assertion, claim type, evidence IDs, supporting passage/field, context, verified/unverified state, validator and reviewer outcomes. |
| `PredictionRecord` | Endpoint and units, model/checkpoint hash, input hash, preprocessing version, score semantics, interval/set, applicability and failure state. |
| `StageResult` | Input/output hashes, artifact locations, execution state, validator report, scientific-review state, warnings, costs and elapsed time. |
| `DecisionRecord` | Included/deferred/excluded state, policy version, evidence IDs, rationale, unresolved questions and next discriminating check. |
| `OutcomeRecord` | Public assay/trial source, measurement conditions, controls, replicates/uncertainty, positive/null/negative/inconclusive result, eligibility for future evaluation. |

Store raw data and normalized data separately. Source evidence can be updated or retracted without erasing the historical run. A rerender should use stored evidence; a refreshed analysis is a new run/version. Preserve licensing metadata and restrict redistribution where required.

### 5.2 Execution model

Use a durable TypeScript workflow with persisted stages and Python job APIs. Keep DuckDB/Parquet for bulk model and reference data; use the app's Postgres store for run-specific claims, evidence links and decisions. Render the selected dossier's typed, directed edges from those records. A graph database is not required to draw them; consider a rebuildable graph index only if measured, open-ended traversal queries justify another service.

Stage states include `pending`, `running`, `succeeded`, `failed`, `cancelled`, `blocked` and `skipped`. Separately track `artifact_validated` and `scientific_review_status`. A supervisor cannot mark scientific acceptance merely because a tool returned without error.

Use idempotency keys derived from inputs, stage/configuration and versions. Persist remote job IDs before polling, reconcile uncertain submissions, and recover completed artifacts after restart. Make retries bounded; avoid retrying invalid inputs; distinguish retryable outages from biological absence. Enforce cancellation, rate limits, concurrency, deadlines and cost reservations at the orchestrator.

Select the workflow engine through one recovery exercise: interrupt a run during retrieval, remote submission, polling and export; recover without lost provenance or duplicate expensive work. Compare the candidates already listed in the roadmap rather than choosing by popularity.

### 5.3 Agent context and memory

Each task brief contains objective, exact artifact/evidence IDs, expected schema, constraints, budget, stop condition and acceptance check. Return compact summaries plus artifact references. Do not repeatedly place full tables, papers, structures or transcripts in model context.

Maintain a small versioned SOP corpus with exact-term and semantic retrieval, section citations and a retrieval benchmark. Retrieved SOPs are source material; they do not override user instructions or execution policy.

Keep three stores separate: execution recipes/failure lessons, scientific evidence, and held-out evaluation data. A “successful workflow” may teach how to prepare a file; it cannot become evidence that a compound treats a disease. Evaluation outcomes cannot enter retrieval or episodic memory used to predict the same held-out cases.

Use deterministic services for normalization, scoring and data validation. Add specialist LLM workers for distinct evidence tasks only if ablation shows lower factual error, better coverage or less cost. A second model's agreement alone is not scientific verification. Keep code execution inside explicit isolated services; an AST allowlist alone is not the isolation boundary.

## 6. Evaluation that tests the intended claim

### 6.1 Separate evaluation tracks

| Track | What is measured | Appropriate reference | What it cannot establish |
|---|---|---|---|
| Entity and evidence quality | Mapping accuracy, source retrieval, claim support, contradiction recall. | Independently annotated public records, including hard negatives. | Therapeutic efficacy. |
| Candidate retrieval | Rank of held-out drug–disease associations or future investigation. | Frozen known-use sets and first-public-availability trial cohorts, separately reported. | A trial's success merely because it started. |
| Outcome evidence | Recovery/interpretation of positive, null and negative outcomes. | Adjudicated trial or assay results with context and endpoint. | General patient-level treatment advice. |
| Structural screening | Pose validity and enrichment of measured activity. | Suitable experimental actives/inactives and reference complexes. | Cellular rescue or clinical success from docking alone. |
| Property prediction | Error, coverage, interval width/set size and domain robustness. | Independent endpoint-specific data with compatible assays. | Human safety from a single predicted endpoint. |
| Operational reliability | Resume, idempotency, budgets, cancellation and source-failure behavior. | Fault-injection scenarios and artifact checks. | Biological validity. |

### 6.2 Freeze before tuning

Create a benchmark manifest before examining test results: tasks, entities, evidence cutoff, data/model hashes, grouping rules, exclusions, metrics and analysis plan. Use development, calibration and held-out evaluation partitions. The existing 20-disease fixture set is development material, since it has already shaped the design; do not relabel it as an untouched test set.

Audit model training data and source provenance where available. If a checkpoint cutoff or overlap cannot be established, label contamination risk and restrict claims; do not pretend a newer trial start date repairs it. A scorer with unresolved provenance may remain an exploratory retrieval source, but is excluded from a comparison claiming clean temporal generalization. S4 must report that exclusion and can proceed with eligible methods rather than manufacture a comparable test. Use registration and first-public-availability dates, earlier indications/trials, publications, shared graph edges, synonyms and merged disease nodes in the audit. A modern LLM may know later outcomes even when retrieval is date-filtered: historical model-only evaluation and live LLM research evaluation must be reported separately.

Group near-duplicate diseases and merged nodes; inspect drug/scaffold and target-family overlap when testing chemical/target generalization. Use the grouping appropriate to the task rather than imposing one split everywhere. Do not count unknown drug–disease pairs as confirmed negatives; label negative sampling assumptions and incomplete ascertainment.

For a strictly prospective public-data assessment, lock predictions now and assess newly released public outcomes later. That is a later observation period, not a result this implementation can claim today.

### 6.3 Baselines and falsification

- Disease-first: random, drug popularity, similar-disease borrowing, MATRIX raw, MATRIX transformed, TxGNN eligible-universe output, optional rank fusion.
- Structure-first: random, ligand similarity, a simple ligand-only model, Vina, current GNINA pose ranking and candidate affinity rankings.
- Perturbation evidence, if added: compare against simple expression-signature baselines and cytotoxicity/general-stress controls in matched cell contexts.
- Test whether predictions persist after removing the information the method claims to use, where the intervention is technically meaningful. Evaluate the resulting failure pattern; do not treat every perturbation as a valid causal experiment.

[Walters' critique](https://patwalters.github.io/Please-Stop-Fishing/) and [Chen et al.](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0220113) show why biased decoys can reward shortcuts. Use DUD-E only for clearly limited diagnostics. Consider [LIT-PCBA](https://lab.drugdesign.unistra.fr/publications/2020_tran-nguyen_1/) for suitable structural tasks, with version, assay and overlap audits; do not treat its title as a guarantee of universal unbiasedness.

### 6.4 Metrics and release rules

Report per-disease Recall@10/50/100 and MRR on the declared positive set, with coverage and known-negative retrieval. Use paired bootstrap intervals at the independent grouping unit used in the split: disease families or merged-node groups where appropriate, individual diseases only when justified. Stratify by data density, disease family and popularity; small strata remain descriptive. Where positives are incompletely known, avoid presenting unlabeled top candidates as proven errors or successes.

For structure screens report early enrichment, AUPRC with its prevalence baseline, pose validity and failed-preparation counts. For regression/conformal outputs report error, empirical coverage and interval width or set informativeness. Calibration measures apply only to a well-defined endpoint and suitable held-out labels; a graph score or evidence grade is not automatically a probability.

**Proposed engineering gates:** 100% exported candidates reference a manifest; 100% typed claim records have resolvable evidence IDs or an unverified label; zero positional confidence values; zero silent ambiguous mappings; all tested restart cases recover without duplicate completed jobs; all source failures preserve missingness. Check these deterministically where possible. Free prose needs separate claim-detection and support review: a validator cannot establish completeness or entailment merely by checking IDs. Report unsupported-prose rates from independently annotated samples.

**Proposed scientific release process:** measure and select baselines using development data only, then agree and freeze an improvement target and audit sample size before tuning the new method. Lock the comparator, primary metric and candidate policy before opening the final test set. A suggested initial retrieval gate is a positive lower bound on the paired 95% bootstrap interval for Recall@50 improvement over that locked simple baseline, with coverage and major-stratum regressions disclosed. This is a provisional decision rule, not a performance promise. If the data are too small to support it, report uncertainty and do not promote a superior-prediction claim.

Predeclare a primary model variant and treat other variants as secondary comparisons with an appropriate multiplicity policy. Do not select the winning held-out score and present it as a prespecified result; further tuning requires a new untouched test set.

For evidence extraction, independently review a stratified public-record set covering negation, combinations, ambiguous entities, adverse outcomes, withdrawn products and assay units. Set the acceptable error threshold before evaluation. Until independent annotations exist, claim only structural traceability and automated integrity, not verified scientific correctness.

Run old and new paths on the same frozen cases and budgets for at least one full cycle. Retain the simpler path when added complexity does not provide measured value. Negative findings become documented regression cases.

## 7. Delivery plan and acceptance artifacts

The S-numbers below identify design scope. Follow the [rolling-wave PR delivery order](rolling-wave/heisenberg/project.md#delivery-order) to implement it. Original v1 has two evaluation gates, followed by target-first v2 (S6) and its evaluation. Drug-first (S5) and additional biological evidence (S7) are optional after that decision. Estimates below are relative sizes and design dependencies. A slice is complete when its artifacts and checks are reviewable. All scientific data acquisition remains public and within source terms.

| Slice | User outcome and changes | Acceptance artifact | Dependency / size |
|---|---|---|---|
| **S0 Scientific honesty** | Scores and status labels mean what they say. Remove positional confidence and therapeutic-looking docking percentages; preserve score identity; separate unknown/withdrawn/approved-for-indication; log actual method parameters. | Before/after fixtures and checks for score semantics, status categories and unsupported report claims. | First / small–medium |
| **S1 Run and evidence foundation** | A run survives restart and retains its evidence. Add manifests, typed evidence/artifacts, durable state, idempotent job adapter and bounded task briefs. | One restartable recorded-data run; failure/retry/cancel exercise; canonical JSON and rendered dossier. | S0 / medium |
| **S2 Candidate service and benchmark lock** | Disease resolves safely and returns honest model rankings. Finish Stage 1 T4, validate checkpoint config, eligibility and known-pair filtering; freeze evaluation protocol and baselines T5–T6. | Five development cases including ambiguous, merged and uncovered inputs; versioned benchmark manifest and candidate tables. | S1 / medium |
| **S3 First evidence dossier** | Top candidates expose support, contradictions, approval context and exposure gaps without docking. Add structured adapters and bounded Exa retrieval; deterministic tables and cited prose. | One disease, top 10 dossiers, complete source lineage, explicit unavailable/unresolved states and an independently auditable claim set. | S2 / medium–large |
| **S4 Independent public-data evaluation** | Researchers see when the method adds value and when it fails. Run frozen baseline comparison, mapping/evidence audit and old/new comparison; complete T7. | Reproducible evaluation package, intervals, error analysis, coverage and explicit promote/retain/reject decision. | Protocol frozen at S2; S3 for full-path evaluation / medium |
| **S5 Drug-first discovery** | An existing medicine returns candidate indications through the same evidence system. Add reverse candidate query, disease-aware ranking and separate indication benchmark. | Frozen drug-first cases, exclusions and comparable dossiers; no assumption that disease-first calibration transfers. | S4 / medium |
| **S6 Qualified target-first branch** | A suitable target returns a controlled structural shortlist. Add target intake, chemistry preparation, retained poses, controls and relevant activity benchmarks. | Target-specific control report, pose artifacts, baseline comparison and cost accounting; reject unsupported structural claims. | S1 + S4 / large |
| **S7 Additional biological evidence** | Relevant cellular/phenotypic observations can strengthen or contradict mechanisms. Add a narrow public perturbation adapter and context-aware evaluation. | Demonstrated incremental value on held-out matched-context cases, or a documented decision to defer. | S4; dataset feasibility gate / large |

The first useful milestone is S0–S4. S5–S7 are independently gated extensions, not a promise to implement every idea at once. Add Fast/Deep/Report user policies once their shared execution contracts are stable.

### Concrete first vertical slice

1. Pick one disease with enough public drug, mechanism, trial and exposure records for development; keep it out of the held-out benchmark.
2. Resolve the disease and retrieve top 100 eligible model candidates plus explicit known-treatment controls.
3. Build dossiers for a bounded top 10 and preserve the full candidate table. Investigate counter-evidence for every dossier.
4. Export raw/normalized evidence, scores, missingness, decisions and manifest. The dossier must complete even when no structure is available.
5. Interrupt and recover the workflow. Verify deterministic tables and evidence references against stored artifacts.
6. Compare the frozen method with prespecified baselines on a separate evaluation set. Do not pick the development disease because its output looks impressive.

### Initial runtime budgets to measure

Proposed local research limits: Fast uses cached candidate scores and at most 10 minutes of bounded retrieval; Deep allows at most 60 minutes, 100 eligible candidates and 10 full dossiers; Report renders stored results and makes no silent new searches. These are starting caps, not latency guarantees.

Before paid calls, show a provider-rate-based estimate and enforce a configured spend ceiling; stop with a partial dossier at the ceiling. No automatic GPU escalation. Structure campaigns require a separate estimate based on ligand count × targets × preparations × seeds. Cache hits, failures and retries remain visible in cost accounting. Revisit caps after measuring the first complete slice.

## 8. Modes and future extensions

| Mode | Behavior | Invariant |
|---|---|---|
| Fast | Resolve input, read cached scores, retrieve bounded high-value evidence and display missingness. | Same evidence semantics and source requirements as Deep. |
| Deep Research | Investigate disagreements, mechanisms, counter-evidence and exposure gaps; invoke qualified optional analyses within budget. | More depth does not permit weaker claims or unbounded execution. |
| Scientific Report | Render a frozen dossier, methods, limitations, source ledger and reproducibility bundle. | Writing cannot add facts or manufacture missing experimental results. |

Useful later ideas include a contradiction inbox, source-update impact tracking, counterfactual ranking views, and a next-evidence recommendation based on which uncertainty could change a decision. Implement transparent rules first; claiming formal value-of-information optimization requires validated probabilities and costs.

Delay whole-proteome screening, de novo chemistry, routine MD, per-run property-model training, autonomous patent conclusions, virtual-patient models and agent swarms. The [scientific-stack perspective](https://scalingbiotech.substack.com/p/the-emerging-scientific-stack-for) motivates compatible interfaces, while its linked [AI Virtual Cell agenda](https://arxiv.org/abs/2409.11654) still calls for substantial data and evaluation. Model composition must preserve uncertainty and be evaluated end to end.

## 9. Public data feedback and handoff

Ingest public assay/outcome records with stable identifiers, timestamps, controls, readouts, units, concentration, duration and cell/species context. Distinguish binding, functional modulation, phenotypic response and toxicity. Keep null/inconclusive observations and failures, not just hits.

Preserve a locked evaluation set. New observations may inform the next model version only after the current version is scored. Do not tune repeatedly on the same public benchmark and continue calling it held out. Deduplicate across source families and record first availability.

A future experiment package should contain candidate identity/form, rationale, critical uncertainty, suggested assay class, reference controls, concentration rationale and an outcome template. Under the current public-only scope this is a research handoff proposal, not a claim that an experiment was performed or that the shortlist is experimentally validated.

## 10. Decisions still needed and definition of done

Already settled: public datasets only; disease-first priority; existing model reuse; preserve TypeScript/Python boundary; no automatic expensive training or screening.

Resolve during the relevant slice: development disease and independent benchmark cohort; product jurisdiction and eligible compound policy; human/adjudicated reference annotations; checkpoint and graph provenance; provider spend ceiling; workflow engine selected by recovery tests; licenses for model/data reuse. These are specific decisions to surface when they affect execution, not reasons to delay the documentation or integrity work.

The first milestone is done when a researcher can reproduce the shortlist, trace its claims, inspect evidence against it, identify missing evidence, compare it with a simple baseline, and resume its computation after interruption. No clinical or efficacy claim follows solely from that milestone.

### Research-quality review

| Standard | How this plan satisfies it |
|---|---|
| Outcome over task | Optimize a defensible next research decision, measured with dossiers and held-out evaluation. |
| Raw inputs | Preserve primary records, assay context, structures and immutable manifests. |
| Methods over vocabulary | Use mapping audits, negative controls, applicability checks, benchmark baselines and failure injection. |
| Independent verification | Deterministic integrity checks plus externally sourced outcomes and independently annotated claims. Model agreement is insufficient. |
| Range | Combine medicinal chemistry, pharmacology, evidence synthesis, statistics and workflow engineering methods; include skeptical review. |
| Reproducibility | Version input data, preprocessing, code, models, policies and artifacts. |
| Honest limitations | Public-only validation, uncertain labels, unresolved exposure, model coverage and contamination are visible. |
| Controlled scope | Bounded CPU-first slices, explicit paid-call ceilings and no external publication or deployment as part of planning. |
