---
slice: 010-evidence-and-counter-evidence-dossier
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 010. Show evidence and counter-evidence for the top candidates, without docking

## Purpose

Let a researcher inspect why each candidate might work, what argues against it, and what is still unknown.

## Planned pull requests

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 010a

**Trace a trial finding.** Requires 009 and 013p.

Connect ClinicalTrials.gov for one candidate and condition. Preserve the study, intervention, status, outcome and actual stopping reason as evidence.

**Review and test.** Inspect one stopped trial and its source. Recruitment failure must not become a negative efficacy finding. A timeout is distinguishable from zero matches.

- Lane: science/security
- Limits and options: pin registry release, cutoff, query, page cap and deadline; estimate calls from pages × retries before approval.
- Invariants and placement: TS validates registry IDs, first-public and retrieval dates before Postgres write and on replay. Keep registration, reported outcome and stopping reason separate.
- Dropped data and gate: record inaccessible pages and unmatched interventions; independently check the stopped-trial and timeout cases above against the registry. Formal check: none.

### 010b

**Trace a literature claim.** Requires 010a.

Parse PubMed XML with a maintained parser and index passages by PMID. Use Exa to locate primary records for gaps. Store an unresolved state when a source cannot substantiate the claim.

**Review and test.** Round-trip a structured abstract including a negated finding. Two discovery links to the same study do not count as independent observations.

- Lane: science/security
- Limits and options: bound discovery queries, XML bytes and passages per study; estimate request time and retained bytes from these caps.
- Invariants and placement: TS links a claim to the underlying passage and study, not a discovery snippet; check identifiers on ingest and readback. Preserve corrections, retractions and duplicate-study lineage.
- Dropped data and gate: mark unavailable, superseded or non-entailing records with reasons. Independently trace a negated passage and duplicate study as above. Formal check: none.

### 010c

**Inspect disease-first dossiers and one analogue transfer.** Requires 010b and 007c.

Use the Gate A selector and bounded retrieval for **at most ten** eligible full dossiers. Lead with candidate/form, exact disease/profile and subtype, proposed effect and endpoint. Search separately for contrary evidence; show the strongest applicable contradiction beside support, unknowns and next independent check. Distinguish observed, curated, predicted, inferred and unverified claims. Keep LLM suggestions exploratory.

**Review and test.** Complete one disease run with no structure or docking job. Open a candidate, trace its claims and inspect the status of an unavailable source. A short candidate list retains its actual count.

For the 007c public profile, trace one drug from its donor disease. State whether the donor evidence concerns symptom relief, disease modification or an unknown endpoint. Show the best supporting observation, best counter-observation, both study contexts, and the most important missing link in transferring the claim. Separate a model prediction from those observations. If no defensible transfer exists, show the rejection reason, not a replacement drug. Record the decision and what would change it. Mechanism and exposure questions not resolved by this slice stay open for 011 and 012.

- Lane: science/security
- Limits and options: set candidate, hop, edge and source-call caps and run deadline; estimate read volume from candidates × edges. At caps, expose partial coverage.
- Invariants and placement: TS stores run-scoped typed, directed edges in Postgres. Click through disease/profile, donor, target, tissue, drug and study where supported, ending at a specific passage or structured field. Check claim, edge and evidence IDs on write and render; shared graph lineage is not independent support.
- Dropped data and gate: record exclusions and absent links; demonstrate investigate, defer, set aside or abstain from the recorded evidence, with no minimum shortlist. Independently trace the no-docking run and unsupported transfer above. Formal check: none.

## Design reference

[House MD v3 §§6–9](../../../house-md-v3-plan.md#6-what-the-researcher-sees).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
