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

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 010a

**Trace a trial finding.** Requires 009.

Connect ClinicalTrials.gov for one candidate and condition. Preserve the study, intervention, status, outcome and actual stopping reason as evidence.

**Review and test.** Inspect one stopped trial and its source. Recruitment failure must not become a negative efficacy finding. A timeout is distinguishable from zero matches.

### 010b

**Trace a literature claim.** Requires 010a.

Parse PubMed XML with a maintained parser and index passages by PMID. Use Exa to locate primary records for gaps. Store an unresolved state when a source cannot substantiate the claim.

**Review and test.** Round-trip a structured abstract including a negated finding. Two discovery links to the same study do not count as independent observations.

### 010c

**Inspect ten disease-first dossiers.** Requires 010b.

Use the gate A selector and bounded retrieval for ten eligible candidates where available. Expose supporting evidence, counter-evidence and missingness in the result and drug detail views. Keep any LLM suggestions in a labelled exploratory group.

**Review and test.** Complete one disease run with no structure or docking job. Open a candidate, trace its claims and inspect the status of an unavailable source. A short candidate list retains its actual count.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S3).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
