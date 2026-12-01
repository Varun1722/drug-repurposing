---
slice: 013-whole-workflow-evaluation
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 013. Evaluate the full disease-first workflow and decide whether v1 earns promotion

## Purpose

Answer the second v1 test: can a researcher inspect the shortlist, trace its evidence and see its limits, and does the full path beat the candidate table alone?

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 013a

**Audit the complete v1 dossier.** Requires 011b, 012b, 006.

Lock a separate public-record review set, adjudication rubric, error threshold and budget before reading evaluation outputs. Compare dossier and candidate table on the same cases for decisions supported by source evidence.

**Review and test.** Measure whether reviewers detect unsupported claims, contradictions and exposure gaps, and record denominator and errors. Without independent annotations report only the checks actually completed.

### 013b

**Decide whether disease-first is ready.** Requires 013a.

Exercise the full run under interruptions, source failure, cancellation and budget exhaustion. Combine those results with the independent audit in the gate B decision.

**Review and test.** Replay the fault cases. Missingness and completed jobs survive. Record promote, retain or reject and the rationale before beginning milestone C.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S4 (full path)).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
