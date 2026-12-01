# House MD source review for plan revision 2

Reviewed 30 November 2026. Companion to [the implementation plan](house-md-v2-plan.md). All six requested pages were retrieved as text through Exa. Article figures, embedded demonstrations and reported experiments were not independently reproduced. The recommendations below distinguish source claims from project design decisions.

## 1. An Introduction to AI in Drug Discovery

[Amee Kapadia, Cantos Ventures, 8 March 2022](https://medium.com/cantos-ventures/an-introduction-to-ai-in-drug-discovery-546889ebedd).

**Source contribution.** This introductory essay separates target identification and validation, hit discovery, and lead optimization. It contrasts phenotype-driven and target-driven discovery and explains how chemistry, sequence and imaging data serve different tasks. It is useful for deciding which scientific question each pipeline stage answers.

**Limits.** This is an investor-oriented overview from 2022, not a validation study or current industry census. Its broad claims about AI advantage, screening throughput and deep learning should not determine implementation choices. In particular, deep learning does not inherently remove the need for labels. Historical clinical-approval commentary must remain dated.

**House MD decision.** Define separate output claims for target relevance, target modulation, cellular response, exposure and clinical evidence. Keep repurposing existing medicines distinct from optimizing new analogues: changing a molecule starts a different development problem. Physicochemical heuristics are contextual annotations, not universal rejection rules for existing drugs.

## 2. Recursion platform

[Recursion OS platform description](https://www.recursion.com/platform), accessed 30 November 2026.

**Source contribution.** Recursion describes a connected experimental and computational system: generate biological data, build models, test predictions, and feed experimental results back into later work. Its platform spans discovery and clinical development and emphasizes fit-for-purpose data generation.

**Limits.** The page is a company's description of its own platform. Its scale and efficiency claims do not establish comparative clinical success, and its proprietary datasets and laboratory infrastructure are not resources House MD can assume it possesses.

**House MD decision.** Adopt the experiment-to-data feedback contract at an achievable scale. Begin with public assay data and an explicit handoff package; later accept collaborator results with controls, replicates and assay conditions. Separate operational learning from biological learning. A successful software run is not a successful biological experiment. Model updates require a new version and evaluation rather than silently absorbing every result.

## 3. Repuragent

[pharmbio/repuragent](https://github.com/pharmbio/repuragent/), accessed 30 November 2026.

**Source contribution.** The README describes a proof-of-concept system with planning, supervisory, research, prediction, data and report roles. Version 2 introduces a persisted plan, specialist briefs, a task monitor and hybrid SOP retrieval. SQLite checkpoints preserve conversations; pretrained CPSign models provide ADMET predictions. The cited research is a preprint.

**Limits.** A persisted plan is not, by itself, proof that task completion is verified. Conversation persistence is not equivalent to idempotent scientific execution. ADMET model availability is not evidence of calibration for our candidate library. Local persistence does not imply that inputs never reach remote model providers.

**House MD decision.** Reuse the ideas of explicit task state, narrow work briefs, protocol retrieval and inspectable predictions. Preserve our TypeScript orchestration and isolated Python services. Prefer a small number of bounded workers over free-form agent debate; authoritative state and acceptance gates belong in code. Validate provenance, model domain, licenses and execution boundaries before adopting code or model artifacts.

### What the code inspection adds

The independent review inspected current `main`; these links are moving references, not pinned release guarantees. No Repuragent runtime or model benchmark was executed.

| Code finding | Design consequence |
|---|---|
| [SQLite checkpointer](https://github.com/pharmbio/repuragent/blob/main/backend/db/checkpointer.py) and [graph construction](https://github.com/pharmbio/repuragent/blob/main/core/agents/agentic_system.py) persist graph state. | Adopt restartable orchestration, while separately persisting scientific jobs and artifacts. |
| [Handoff validation](https://github.com/pharmbio/repuragent/blob/main/core/agents/handoff.py) requires complete briefs and rejects dangling references. Handoffs are serialized around shared state. | Use explicit inputs, expected outputs and constraints. Do not assume multiple agents imply safe parallelism. |
| [Python tool](https://github.com/pharmbio/repuragent/blob/main/core/tools/python_executor.py) caps returned data to avoid context/checkpoint bloat. | Pass artifact references and compact summaries instead of large tables. |
| [SOP retriever](https://github.com/pharmbio/repuragent/blob/main/backend/sop_rag/sop_retriever.py) combines BM25 and dense parent-document retrieval. | Evaluate a small versioned protocol corpus before adopting retrieval weights. |
| [Plan store](https://github.com/pharmbio/repuragent/blob/main/backend/utils/plan_store.py) validates step IDs/status and writes state; [plan tools](https://github.com/pharmbio/repuragent/blob/main/core/tools/plan_tools.py) instruct the supervisor when to update. | Status validation does not inspect scientific content. Require independent artifact validators. |
| [Prediction wrapper](https://github.com/pharmbio/repuragent/blob/main/core/tools/prediction_tools.py) exposes conformal outputs but maps an ambiguous two-label set to `0.5`; its lipophilicity path uses RDKit Crippen logP. | Preserve label sets explicitly and distinguish calculated descriptors from learned predictions. |
| Some [knowledge-graph edges](https://github.com/pharmbio/repuragent/blob/main/backend/kgg/api_utils.py#L781) identify a source family rather than an underlying observation. | Require record-level provenance, context and source versions. |

The reviewed restricted interpreter provides application controls; this review did not establish an operating-system isolation boundary or audit security. House MD should retain isolated scientific services. Model licenses, training sets and endpoint-specific calibration need separate checks before reuse.

## 4. Running a computational drug repurposing project with Codex over a weekend

[Ash Jogalekar, 12 June 2026](https://medchemash.substack.com/p/running-a-computational-drug-repurposing).

**Source contribution.** The author reports an IL-17 campaign combining compound retrieval, preparation, docking across related targets, property and patent triage, short MD, solubility modeling and an inspectable final report. Scientific operating instructions, persistent project artifacts and failure handling were central. The author explicitly treats the proposed compounds as unvalidated hypotheses and flags a withdrawn drug among them.

**Limits.** This is a workflow case report, not evidence of experimentally confirmed binding, selectivity or successful repurposing. The requested fold selectivity is an objective, not a measured result. Lack of a direct database activity record does not establish novelty. A patent search does not establish freedom to operate.

**House MD decision.** Build reproducible campaign artifacts, denominators for failed work and reviewable visual evidence. Require a scientific reason before adding expensive MD or a new property model. Prioritize known exposure and safety evidence early. Never translate docking-score differences into fold selectivity or short trajectory stability into measured affinity.

## 5. The emerging scientific stack for digital drug discovery

[Jesse Johnson, 4 March 2026](https://scalingbiotech.substack.com/p/the-emerging-scientific-stack-for).

**Source contribution.** The essay frames molecular interactions, cellular responses and tissue/organism effects as different modeling problems with explicit interfaces. It argues that combining models could enable more informative screening, while acknowledging that the full stack remains partly speculative.

**Limits.** Compatible model inputs and outputs do not establish that prediction errors remain controlled when models are composed. A plausible molecular interaction cannot automatically become evidence of cellular rescue or clinical benefit. The linked [AI Virtual Cell perspective](https://arxiv.org/abs/2409.11654) is a research agenda, not an available validated patient simulator.

**House MD decision.** Preserve the biological scale, tissue, perturbation, dose, duration and uncertainty of every result. Add empirical perturbation evidence where relevant data exist. Delay virtual-cell and QSP integration until a specific use case, dataset and independent benchmark justify it. Do not convert a chain of predictions into an apparently observed mechanism.

## 6. Please Stop Fishing in the Bathtub

[Pat Walters, 7 February 2026](https://patwalters.github.io/Please-Stop-Fishing/).

**Source contribution.** Walters demonstrates how DUD-E's analogue/decoy structure can let simple ligand-based models perform impressively without learning the intended target interaction. He calls for stronger baselines and runnable research code. The underlying [Chen et al. 2019 study](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0220113) independently tests these biases, including protein-information controls.

**Limits.** This does not show that every docking method or every graph model is useless. It shows that a benchmark must test the claimed capability. The same general concern should be investigated in graph models through popularity, related-disease and training-overlap controls; that extension is our design inference.

**House MD decision.** Make negative controls, simple baselines, overlap audits and independent test sets part of the release gate. DUD-E may support explicitly limited diagnostics, but cannot establish novel-target ML generalization. Avoid promoting a complex method that merely repeats a cheaper baseline.

## Additional primary sources used to resolve design questions

| Source | Supported use in the plan | Important boundary |
|---|---|---|
| [Chen et al. 2019](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0220113) | Audit analogue/decoy shortcuts; compare ligand-only and protein-aware methods. | Benchmark success alone does not identify what the model learned. |
| [LIT-PCBA authors and original study](https://lab.drugdesign.unistra.fr/publications/2020_tran-nguyen_1/) | Consider experimentally tested actives/inactives with realistic hit prevalence. | Inspect assay context and training overlap; this is not a universal repurposing benchmark. |
| [PoseBusters](https://pmc.ncbi.nlm.nih.gov/articles/PMC10901501/) | Validate chemical identity, geometry and receptor clashes alongside pose RMSD. | Passing geometry checks does not demonstrate binding or therapeutic action. |
| [CPSign paper](https://link.springer.com/article/10.1186/s13321-024-00870-9) | Preserve conformal sets/intervals and assess coverage and informativeness. | Coverage guarantees depend on assumptions such as exchangeability; domain shift can break them. |
| [AI Virtual Cell perspective](https://arxiv.org/abs/2409.11654) | Define future multiscale interfaces and evaluation requirements. | Proposed capabilities must not be presented as validated product features. |
| [GNINA virtual screening study](https://pmc.ncbi.nlm.nih.gov/articles/PMC8659095/) | Distinguish pose score and predicted affinity; benchmark candidate-ranking choices. | Neither output is a probability of therapeutic success. |
| [Exposure and kinase-inhibitor repurposing study](https://www.cell.com/cell-reports-medicine/fulltext/S2666-3791(23)00404-4) | Prioritize experimentally relevant concentrations and serum effects. | No universal exposure/potency threshold follows across diseases and assays. |
| [Open Targets evidence documentation](https://platform-docs.opentargets.org/evidence) | Retrieve standardized target–disease evidence with direction-of-effect annotations. | Association and direction annotations require context-specific interpretation. |
| [openFDA labeling documentation](https://open.fda.gov/apis/drug/label/) | Retrieve labeled indications, warnings and other sections. | Label presence is not proof of regulatory approval; retain version and product identity. |

## How the sources change the previous proposal

1. Replace a broad feature list with measurable scientific decisions and independent promotion gates.
2. Treat the report as a rendered view of an evidence store and run record, not the main scientific artifact.
3. Put exposure, contraindication review and candidate identity before expensive structural escalation.
4. Preserve distinct hypotheses for direct binding, pathway modulation and phenotypic rescue.
5. Add a feedback interface immediately, but make claims of biological learning conditional on actual experimental data.
6. Retain the ambition of three entry points while validating one useful disease-first vertical slice before expanding.
