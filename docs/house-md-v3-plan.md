# House MD v3: from disease evidence to a research decision

**Canonical product and scientific plan.** This revision supersedes [revision 2](house-md-v2-plan.md). Read this document first. “v3” is the document revision, not a released product. In older slice names, “v1” means disease-first and “v2” means target-first. The [delivery table](rolling-wave/heisenberg/project.md#delivery-order) owns PR order and implementation status; the [roadmap](roadmap.md) owns platform work; the [v2 source review](house-md-v2-source-review.md) retains technical detail and research provenance. When scope or scientific policy changes, update this plan first. Historical benchmarks and their decision rules are not rewritten to match it.

## 1. Problem, user and scope

A researcher has a disease, a set of findings without a diagnosis, a human protein or a compound. Associations, assays, human exposure, labels and trial results live in different places. A graph rank does not tell the researcher whether a drug helps the relevant subtype, reaches the relevant tissue, or already failed for the same endpoint. A newly described disease is not itself a molecule and is not evidence that a new drug is necessary.

House MD answers two independent questions: **Which existing candidates deserve investigation?** And, **given a testable objective, which different molecules might address it better than the best existing comparator?** Both can run, either can run alone, and neither need return a candidate. The product is a versioned dossier explaining the next research decision, not a list of treatments. A short, defensible list beats a full page of scores.

| Earlier assumption | v3 decision |
|---|---|
| Disease name or target is the starting point | Four inputs; distinguish confirmed identity, resemblance and unresolved identity. Disease-first still ships first. |
| Combine graph scores into a confidence grade | Keep separate retrieval ranks and one evidence review per claim. No weighted score, vote or universal probability. |
| Retire existing candidates before generating new ones | Retrieval and design are parallel research tracks. A promising known compound may be both candidate and comparator. An empty search is not a design brief. |
| Dock everything, or discard docking when adding generation | Retain known-neighbour screening. Reuse one optional GNINA evaluator for retrieved **and** proposed small molecules. Protein binders are a separate future capability. |
| Target-first implies pathogen-first or large library screens | The first controlled target case is a qualified **human** target, consistent with [014a](rolling-wave/heisenberg/slices/014-target-first-branch.md#014a). The historical pathogen campaign is not the v3 delivery plan. |

**Boundaries:** open research tool; public, appropriately licensed data only. No patient-level treatment advice, wet-lab/CRO access, trial enrollment, experimental validation of new structures, or autonomous claims of novelty, safety, regulatory status or efficacy. CPU-first; reuse models. No mandatory GPU, bulk docking, new model training or design service for the first milestone. Subtype, tissue, biomarkers and population describe the research question, not a personal prescription.

## 2. Architecture: four inputs, two tracks, one review

```mermaid
flowchart TD
    IN["Researcher input"] --> D["Disease name or ID: resolve MONDO"]
    IN --> P["Public clinical profile: compare findings, onset and course"]
    IN --> T["Human protein: verify identity, tissue and disease link"]
    IN --> C["Compound: resolve exact molecular form"]
    P -->|Identity confirmed| D
    P -->|Analogue only| DONOR["Name the donor disease and the conflicting findings"]
    P -->|No defensible match| GAP["Record the gap; do not invent a candidate"]
    subgraph R["Track A: find existing candidates"]
        DR["MATRIX lookup, known-treatment baseline and eligible exploratory TxGNN ranks"]
        AR["Drugs used or studied for the donor disease"]
        TR["Measured exact-target ligands; label related-target evidence separately"]
        CR["Known chemical neighbours and their measured activities"]
        K["Existing candidates and controls; retain source ranks and coverage"]
        DR --> K
        AR --> K
        TR --> K
        CR --> K
    end
    D --> DR
    DONOR --> AR
    T --> TR
    C --> CR
    subgraph B["Track B: design against a testable objective"]
        BR["Approved design brief: claim, desired action, comparator, constraints and independent check"]
        SM["Proposed: design a small molecule from a measured series or credible pocket"]
        PB["Future: design a protein binder in a separate sequence and interface worker"]
        BR --> SM
        BR --> PB
    end
    T -.->|Independent evidence supports a brief| BR
    C -.->|Independent evidence supports a brief| BR
    K -.->|Existing candidate can also be the comparator| BR
    K -->|Small molecules| Q{"Would a controlled structural comparison help?"}
    SM --> Q
    Q -->|Yes| GN["Shared GNINA worker: poses and named predictions"]
    Q -->|No| REV["Review the exact claim: support, counter-evidence and decisive unknown"]
    GN --> REV
    PB --> PR["Binder-specific review: fold, interface and evidence of function"]
    PR --> REV
    K -->|No defensible candidate| GAP
    GAP --> OUT["Versioned dossier: investigate, defer, set aside or abstain"]
    REV --> OUT
    OUT --> REG["Lock the prediction; append later independent public outcomes"]
```

The arrows describe evidence dependencies, not mandatory jobs. An unresolved profile can still come with an independently supported target; lack of a disease match blocks borrowing, not that target route. A design brief can exist before a repurposing result. A researcher may keep an existing symptomatic candidate while investigating a separate disease-modification claim.

## 3. What exists and what is planned

| State | Capability |
|---|---|
| In the repo | Browser-led docking-first flow, PubChem neighbour/class expansion, Modal GNINA worker, sign-in and run storage. The local Stage 1 service and TypeScript adapter return candidate tables; that is not yet the integrated disease-first dossier UI. Implementation is not a claim that every migration or worker version is deployed. |
| Frozen result | Gate A is complete. MATRIX lookup, treatment-overlap controls and exploratory TxGNN development outputs exist. Model reuse does not imply a live inference endpoint. |
| Next delivery | Persist reproducible evidence, compare a public profile with disease analogues, integrate the server-side workflow and ship a dossier that completes without docking. Gate B evaluates the whole flow. |
| Gated extensions | Controlled human-target screening (Gate C); optional reverse drug-to-indication search and perturbation evidence. Small-molecule design is a proposed experiment, not a current worker. Protein-binder design has no delivery commitment or backing engine. |

## 4. Intake and candidate retrieval

| Input | Resolution and retrieval contract | Failure or ambiguity |
|---|---|---|
| Disease name or ID | Preserve the original term, synonym, MONDO ID, mapping method and subtype. Read MATRIX for that exact ID. Map separately to PrimeKG for TxGNN and record all members of a merged node. | Ask if ambiguity changes the claim. A node-level indication may belong to a sibling diagnosis. No TxGNN node does not invalidate MATRIX; missing coverage is not a zero or a negative. |
| Public, possibly unnamed profile | Use a versioned profile, such as a public Phenopacket, and pinned HPO disease annotations. Compare specific findings, onset and course. Show present, explicitly absent, conflicting and unassessed features. Keep genetic evidence separate: a variant is not a phenotype or a protein structure. | Researcher confirms identity → same candidates as name entry. Analogue only → keep profile ID, donor disease, transfer rationale and contradictions. No match → abstain. Never attach a donor's MATRIX or TxGNN rank to the profile. |
| Human target sequence or structure | Resolve UniProt, organism, isoform/variant, chain, tissue and relevance to the endpoint. Retrieve measured ChEMBL, BindingDB or PubChem BioAssay records on the exact target first. Use sequence/structure similarity (e.g. BLAST or Foldseek) to identify related targets, not to transfer activity as a fact. | A sequence may support identity without yielding a suitable pocket. Unsupported mapping, tissue or direction remains explicit. No structure is needed to review measured data. |
| Small molecule | Preserve parent and form-specific IDs, stereochemistry, salt, prodrug, active metabolite, formulation and combination membership. Resolve PubChem/ChEMBL identities; use shape or RDKit fingerprint similarity to retrieve known neighbours. Retrieve each neighbour's own targets, measurements and indications. | Similarity is not activity. Do not merge forms with different exposure or let a neighbour inherit the seed's approval. Reverse indication search requires its own benchmark. |

**Three disease retrieval sources, three meanings:**

- **MATRIX** is a lookup in pinned bulk data, not an inference worker. Preserve native raw/transformed values and score semantics, rank, percentile population, training labels and snapshot. Distinguish “trained on this pair and withheld a score” from “no mapping” and “not scored.”
- **Known-treatment baseline** compares the disease's set of known drug associations with donor sets using Jaccard overlap, then sums the similarities of donors carrying each candidate drug. No known drugs means no disease-specific signal. This is a retrieval baseline, **not** the HPO matcher for a new profile.
- **TxGNN** is a pretrained graph model. The candidate service reads frozen outputs for 19 of the 20 development diseases; that is saved coverage, not the size of its graph. The checkpoint is exploratory: graph release and training cutoff are unresolved. A future on-demand CPU job may rank the graph's drug nodes for a mapped disease node. Key any bounded cache by graph, checkpoint, node and scoring configuration; do not precompute every disease or require permanent caching per query. Preserve the exact output used by a recorded run independently of cache eviction.

**Candidate policy:** default to eligible approved/clinical-stage compounds under a declared jurisdiction and date; separate known-use controls, research-only compounds, withdrawn and unknown status. Preserve preclinical and investigational distinctions. Group candidates by stable identity without erasing form-level evidence. Report both common eligible and native model coverage, disagreements, failures and missingness. MATRIX and TxGNN share graph lineage; two appearances are two retrieval reasons, not two independent observations. An LLM may suggest a separately labelled exploratory lead, never supply its factual evidence or approval status.

## 5. Design and structural evaluation

**Opening a design campaign is a research decision, not an automatic fallback.** Record the disease/subtype and endpoint, human target and desired action, tissue, comparator and measured starting evidence, property to improve, property to preserve, counter-evidence, budget and independent check that could disprove the proposal. Require researcher approval. If there is no testable brief, return what is missing. This is a different decision from whether an existing candidate is worth pursuing.

**First design pilot:** choose one retrospective public human-target case with a measured ligand series, compatible assays and a documented limitation. Freeze the available data and holdout before choosing examples. Compare (1) retrieving existing analogues, (2) simple analogue enumeration and (3) one pretrained ligand-guided generator, such as [REINVENT 4](https://doi.org/10.1186/s13321-024-00812-5), under equal evaluation budgets and reviewer slots. No new model training. Pocket-conditioned proposals are a later comparison only with a credible site and controls. For each proposal store its exact structure, parent/comparator, method/version/seed, duplicate check against named snapshots, feasibility, property tradeoffs and failure reasons. A previously unlisted structure is not proof of chemical or patent novelty. It inherits no measurements, human exposure, safety or approval from its parent.

**Retain known-neighbour screening.** A [prospective FXR study](https://pubmed.ncbi.nlm.nih.gov/25228339/) used known ligands, shape retrieval and docking to choose 59 catalogue compounds for assay; four showed activity in the initial assay and two were confirmed as antagonists in cells. This supports keeping retrieval, not a claim that GNINA improves every search. Compare *similarity alone* with *similarity plus docking* for the same target, compounds, budget and review slots. If docking adds no demonstrated value, keep retrieval and skip docking by default.

**One optional small-molecule docking worker.** GNINA changes the pose of a supplied molecule, not its chemical identity. Use it for either source of small molecules only when a direct interaction matters, a relevant receptor state/pocket is credible and controls are available. Record question, candidate count, budget, site justification, organism, chain, assembly, structure quality and missing residues. Validate file format and CIF conversion, ligand form, stereochemistry, protonation, cofactors/waters and alternate conformations. Hash originals and preparations; retain pose coordinates, box, settings, seed, version and failures. A blind fallback in the existing worker does not qualify a campaign. Redock a reference where available, inspect geometry and clashes, and compare against measured actives/inactives, ligand similarity, a ligand-only baseline and Vina. Keep GNINA pose score, CNN affinity and Vina score distinct. Neither a plausible pose nor agreement between scores establishes binding, functional direction, cross-target selectivity or disease benefit. Do not require a second docking engine, MD, or a structure for a dossier.

**Future protein-binder design** designs an amino-acid sequence intended to bind a target interface. It may reuse a brief, known binders as comparators, job contracts and dossier records. It needs its own scientific worker, fold/interface controls and evaluation of measured binding and function. It is not a mode of GNINA and not a prerequisite for small-molecule work.

## 6. What the researcher sees

Lead each dossier with **candidate and form → exact disease/profile and subtype → proposed effect → endpoint**. Distinguish symptom relief, disease modification and unknown. Show existing use, potential repurposing, or proposed new structure. Then answer:

1. **Why was it retrieved or proposed?** Show each source rank and population or the design objective and comparator. Provide a bounded, clickable path through disease, donor, gene/target, tissue, drug and study where supported. A model explanation is not a causal mechanism.
2. **What supports this claim?** Link to the pertinent passage or structured field, not a search snippet. Record study/assay, comparator, effect, units, species, tissue, population, direction and dates. Classify each assertion as observed, curated, predicted, inferred or unverified. Direct evidence in the relevant setting and evidence borrowed from an analogue stay distinct.
3. **What argues against it?** Make a separate search for wrong direction, failed engagement, incompatible exposure, adverse findings, contraindications and null/negative trials. Show the strongest applicable contradiction alongside support. A trial stopped for recruitment is not a toxicity or futility finding. Preserve corrections, retractions and duplicate-study lineage. No contrary evidence found is not proof of safety.
4. **Is the exposure comparison meaningful?** For existing medicines use observed human PK, labels and measured potency before predicted ADMET. Match active moiety, route, duration, tissue, unbound versus total concentration and assay conditions. If incompatible, show the gap. Distinguish measured hazard, contraindication, predicted alert and unknown. Any property model needs an endpoint, units, domain, version and uncertainty; an ambiguous prediction set is not a risk percentage.
5. **What would change the decision?** Name the decisive unknown, next independent measurement or record, and decide **investigate, defer, set aside or abstain**. If only three candidates merit review, show three. Preserve excluded candidates and reasons. Reports and paper exports render the same canonical evidence; generated prose cannot add facts.

Use structured sources for structured questions: ClinicalTrials.gov for registrations, results and stopping reasons; labels/openFDA for indication and safety in the stated jurisdiction; PubMed/PMC for primary reports; ChEMBL, BindingDB and PubChem BioAssay for activities; Open Targets and curated mechanisms such as DrugMechDB for direction and context. Use Exa for discovery or named gaps, then retrieve the underlying record. EC-KG, PrimeKG and RTX-KG2 supply versioned graph context, not independent confirmation of their own source. DrugCentral, Broad Repurposing Hub and ReFRAME are candidate library sources, not blanket redistribution rights. Pin terms per artifact, including upstream terms and model weights; keep restricted artifacts out of exports. Preserve `not_queried`, `not_found`, `unavailable`, `ambiguous` and `unsupported` separately.

## 7. Execution and data contracts

| Layer | Responsibility and boundary |
|---|---|
| Browser and server TypeScript | Browser displays progress, evidence paths and approvals. Server owns authorization, run state, source HTTP lookups, LLM calls, policy, budget and exports. Inngest is the chosen durable engine; 008a must demonstrate recovery before relying on it. The LLM explains evidence IDs; independent review checks entailment. |
| Python scientific jobs | Normalize chemistry and structure, query analytical data, run models and docking, and perform offline evaluation. New design methods are separate jobs. Use the submit/poll contract; authenticate service-to-service traffic before exposure. Do not use the loopback research service as a public endpoint. |
| Reference and artifact storage | DuckDB/Parquet for pinned mappings, rankings and reference datasets. Store permitted raw records, large structures, poses and manifests as immutable, hash-addressed artifacts; pass references, not base64 tables through workflow memory. |
| Run and evidence storage | Existing Neon Postgres path; TypeScript writes run-scoped records, claims, evidence and typed directed edges. Render a bounded candidate neighbourhood from these records. Add a rebuildable graph index only if measured arbitrary traversal demand justifies it; no separate graph database as scientific authority. |

**Minimum records** (logical contracts, not necessarily one SQL table each):

| Record | What must survive replay |
|---|---|
| `RunManifest`, `EntityMapping` | Inputs/context, source IDs and reviewed mappings, code/data/model/prompt/preprocessing/policy hashes, versions, timestamps, budget and parent run. Preserve ambiguous and merged identities. |
| `CandidateHypothesis`, design brief/proposal | Claim, desired effect, eligibility/known-use status, form, source ranks and coverage; for design, comparator, origin, constraints, method and proposed structure. Keep inherited rationale distinct from direct evidence. |
| `EvidenceRecord`, `ClaimRecord` | Raw artifact/passage, source and study identifiers, release, first availability and retrieval dates, direction, effect, units, conditions, provenance, claim links, validator and reviewer state. |
| `PredictionRecord`, `StageResult` | Input and checkpoint hashes, endpoint/score semantics, applicability and interval/set; job ID, artifacts, settings, costs, warnings and elapsed time. Execution success, artifact validation and scientific acceptance are separate states. |
| `DecisionRecord`, `OutcomeRecord` | Policy, verdict, rationale, evidence IDs, disconfirming check; append later public assay or trial observations with controls, uncertainty and positive/null/negative/inconclusive status. Trial registration and efficacy are different outcomes. |

Bound each step by schema, inputs, stop condition, deadline, cancellation, concurrency and cost. Persist/reconcile job IDs and idempotency keys so interruption during submit, poll or export cannot duplicate expensive work. Retry outages, not invalid inputs or absent biology. Fast starts with cached scores and up to 10 minutes of bounded retrieval; Deep starts with up to 60 minutes, 100 eligible candidates and **at most** ten full dossiers; Report rerenders stored inputs without live search. These are proposed caps, not latency promises. Estimate paid work before approval and return an explicit partial result at the ceiling. Keep execution recipes, scientific evidence and held-out evaluation data separate, including LLM context. No automatic GPU escalation.

## 8. Evaluation and release decisions

**What we know now.** The [frozen Gate A result](../services/stage1/config/gate_a_result.json) used 44 eligible drug–disease pairs, 41 disease groups and 31 trials, dated by first public posting after the primary July 1, 2026 cutoff. Group Recall@50 was 2.4% for MATRIX raw and 9.1% for known-treatment borrowing: difference −6.7 percentage points (paired 95% interval −16.6 to +2.6). Decision: **insufficient evidence of superiority**, not “the baseline wins,” and not a phenotype-matching success rate. Trial entry is evidence of investigation, not benefit. The MATRIX upload date is an upper bound on its graph cutoff. TxGNN was excluded, not defeated: checkpoint provenance is unresolved and there were no untouched-disease scores. No fusion result. Retain raw MATRIX as a labelled source and borrowing as a baseline.

**Freeze before tuning.** Lock task, eligible universe, cutoff/first availability, model and data hashes, comparator, budget, split/grouping, exclusions, primary metric and threshold before inspecting held-out outcomes. Use separate development, calibration and test partitions; the 20 development diseases are not a test set. Audit shared edges, treatment labels, earlier trials, publications, aliases, merged nodes and related families. Unknown pairs are not measured negatives. Keep live LLM research out of historical replay. When training provenance is unknown, report contamination risk and exclude the scorer from clean temporal claims. For prospective evaluation, register predictions now and append later public outcomes. A new graph release or annotation is a new run; it cannot improve the old prediction retroactively.

| Question | Fair comparison and release evidence |
|---|---|
| Disease retrieval | Compare raw/transformed MATRIX and eligible scorers with random, popularity, treatment-overlap and hierarchy baselines on a common pool; separately report native coverage. Use tie-aware per-group Recall@10/50/100 and MRR, density/cold-start/merged/popularity strata and paired intervals. Gate A's predeclared positive lower bound on Recall@50 improvement was not met. |
| Profile identity vs analogue transfer | Mask diagnosis labels on public profiles. Evaluate exact recovery separately from abstention when the disease family is held out. Change an explicit negative to unassessed; verify that it is no longer a contradiction. Audit donor-to-profile drug transfer independently of phenotype similarity. |
| Evidence and end-to-end workflow | Compare the complete dossier with the candidate table alone on identical frozen cases and budgets. Independently annotate claim support, direction, contraindications, units, missingness and contradiction recall; freeze acceptable error before review. Inspect curated mechanism paths, source overlap, faithfulness and stability rather than counting agreement. Report unsupported prose, coverage and review costs. |
| Structural and design decisions | For a human target, compare random, ligand-only similarity/model, Vina and GNINA on measured actives/inactives. Report early enrichment, AUPRC with prevalence, top-k recovery, pose validity, preparation failures and cost. Audit decoys, scaffold and target-family leakage; test a distinct target before claiming transfer. For design use the three equal-budget comparators in §5; report known duplicates, diversity, failures, constraints met and tradeoffs. Use held-out comparable measurements where available; unmeasured proposals remain unverified. Never validate a generator against only its own reward or docking score. |
| Property and operational claims | Validate error, interval coverage/width or set informativeness for a defined endpoint only. Fault-inject interrupted retrieval, submit, poll and export; source outage, cancellation and spend limits. A clean restart verifies software behavior, not scientific correctness. |

Every exported candidate must resolve to a manifest; every typed claim to evidence or an explicit unverified state. No positional confidence, silent ambiguous mapping, lost missingness or duplicate completed job on tested restart paths. Preserve failures and negative findings. Do not promote a more expensive method without a prespecified, relevant gain over the simpler one. If evidence or sample size is insufficient, report that outcome and retain the simpler path.

## 9. Delivery order and definition of done

Runtime parallelism is **not** build order. Deliver the dependable disease-first path first; do not hold it up for a generator, a graph database or a protein structure.

| Milestone | Acceptance artifact / decision |
|---|---|
| **A · 001–006: candidate service and frozen evaluation** | Recorded Gate A above. Preserve the result and its exclusions. Do not reopen that test set to optimize a new method. |
| **B · 007–013: first researcher-facing dossier** | Next: 007a saves one reproducible candidate; 007b traces a claim; [007c](rolling-wave/heisenberg/slices/007-evidence-records.md#007c) shows one masked public profile and distinguishes identity, analogue and abstention. Demonstrate same candidates for a confirmed name/profile, no transferred score for an analogy, and replay from pinned inputs. In 008–009 interrupt, resume and export. In [010c](rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md#010c) follow one donor transfer through support, contradiction and next check; 011–012 add direction and exposure/safety. Gate B (013) records promote, retain or reject after independent review, equal-budget comparison and fault tests. A dossier must complete without docking. |
| **C · 014: qualified target-first retrieval and screening** | Freeze the human-target case and controls, prepare inputs, retain poses and compare retrieval alone with retrieval plus docking. Gate C records per-target evidence, failures, cost and whether docking adds value. Existing compounds stay eligible even if design is later enabled. |
| **After C · optional, separately gated** | 015: reverse drug-to-indication query and independent benchmark. 016: matched-context public perturbation evidence with stress/cytotoxicity controls. Small-molecule design pilot: one public measured series, approved brief, frozen comparison and auditable proposal or justified empty result. It is not a numbered or completed slice. A separate binder capability needs its own justified case, contract, controls and release decision; do not enable a placeholder service. |

**Open decisions at the point of use:** compound eligibility/jurisdiction; input annotations and independent reviewers for Gate B; checkpoint/graph provenance and source redistribution rights; configured spend ceiling; first target, assay comparability and structural controls for Gate C; design comparator, budget and acceptance rule before a pilot. Routine MD, whole-proteome screening, per-run property-model training, virtual patients, autonomous patent analysis and agent swarms remain outside committed scope.

**Done for the first milestone:** a researcher can reproduce a disease shortlist, inspect evidence against each exact claim, distinguish missing from negative evidence, see why one candidate or none advanced, recover from interruption, and inspect a frozen comparison with a simple baseline. Public outcomes and later collaborator measurements may enter as *new* versioned observations. A future experiment handoff names the candidate/form, critical uncertainty, comparator, assay class and outcome fields; it is not a performed experiment or a recommendation to treat a patient.
