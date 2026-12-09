---
slice: 013-whole-workflow-evaluation
status: pending
created: 2026-12-01
updated: 2026-12-08
---

# 013. Evaluate the full disease-first workflow and decide whether v1 earns promotion

## Purpose

Answer the second v1 test: can a researcher inspect the shortlist, trace its evidence and see its limits, and does the full path beat the candidate table alone?

## Planned pull requests

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 013p

**Freeze the independent evaluation protocol.** Requires 007b. Before tuning the profile matcher or dossier, register a versioned manifest for Gate B. Separate development, calibration and held-out public cases by disease/family and study; keep demonstration cases out of the test set and do not reuse Gate A test data for tuning. Mask diagnosis labels. Keep held-out answers and annotations out of prompts, retrieval and development.

- Lane: science/security
- Limits and options: predeclare eligible universe, case IDs, grouping, exclusions, source/annotation versions and first-availability cutoff, hashes, independent annotators and adjudication rubric. Lock candidate-table and profile baselines, equal resource budgets and reviewer slots, primary metrics, acceptable error and promotion thresholds before seeing outputs. Estimate reviewer time from cases × arms × reviewers.
- Invariants and placement: Python offline protocol checks partition and date constraints at freeze and consumption. Blinded annotations are independent of predictions. A changed cutoff, case, baseline or threshold requires a new protocol, not an edit to the original.
- Dropped data and gate: list unavailable cases, contamination and unresolved provenance. Demonstrate rejection of an overlapping family and a post-cutoff annotation. The signed freeze permits development-set tuning, never holdout tuning. Formal check: none.

### 013a

**Audit the complete dossier.** Requires 013p, 011b, 012b and 006.

Apply the frozen 013p protocol without retuning. Compare dossier and candidate table on identical cases, budgets and reviewer slots; independently adjudicate claim entailment, direction, contraindications, units, missingness, contradictions and decisions against the underlying records.

**Review and test.** Measure whether reviewers detect unsupported claims, contradictions and exposure gaps, and record denominator and errors. Without independent annotations report only the checks actually completed.

Evaluate the profile path separately on public cases not used in 007c or 010c. Report recovery of a masked known diagnosis and inappropriate confident substitutions when its family is withheld. Separately audit whether each borrowed drug has a source-supported transfer rationale for the stated endpoint at the same review budget. Neither a correct analogue nor a donor trial counts as evidence of benefit in the query profile.

- Lane: science/security
- Limits and options: inherit 013p caps, cutoffs and thresholds; record actual coverage, cost and reviewer time per arm, including abstentions.
- Invariants and placement: Python verifies manifest hashes and group membership on load and in results; compare explicit-negative versus unassessed profile features, confirmed name/profile equivalence, family-held-out abstention and no inherited donor rank. Audit transfer separately from identity.
- Dropped data and gate: account for every excluded case, unsupported claim and unavailable annotation. Show a missed contradiction and its effect on the frozen decision rule; insufficient independent evidence cannot pass. Formal check: none.

### 013b

**Decide whether disease-first is ready.** Requires 013a.

Exercise the full run under interruptions, source failure, cancellation and budget exhaustion. Combine those results with the independent audit in the gate B decision.

**Review and test.** Replay the fault cases. Missingness and completed jobs survive. Record promote, retain or reject and the rationale before beginning milestone C. Before the gate B comparison reuses the benchmark metrics, property-test them (tigerstyle §14): Recall@k and MRR stay between 0 and 1, Recall@k never falls as k grows, the order of tied drugs changes nothing, and with no ties each equals the plain metric. Tests only; the frozen files are not edited.

- Lane: science/security
- Limits and options: bound fault attempts and elapsed time per stage; replay submit, poll and export under the frozen budget. Record actual spend and partial results.
- Invariants and placement: TS persists prediction and decision IDs, cutoff and registration timestamp before outcomes are known. Append separately sourced **later independent outcomes**, linked to the original prediction: public assay/trial, first-public and retrieval dates, controls, uncertainty and positive/null/negative/inconclusive status. Check ordering and lineage on append and Python audit; neither prediction, registration nor a rerun is an efficacy outcome.
- Dropped data and gate: retain unmatched predictions, unavailable outcomes and failed jobs with reasons. Reject an earlier or self-derived “outcome”; demonstrate restart with no duplicated completed work. Gate B records review, fault evidence, costs, threshold decision and researcher sign-off; it does not deploy or activate Gate C.
- Formal check: Hypothesis against frozen metric functions, covering the properties above; demonstrate detection of a deliberately tie-order-dependent variant outside frozen files before relying on the metrics.

## Design reference

[House MD v3 §§7–9](../../../house-md-v3-plan.md#7-execution-and-data-contracts).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
