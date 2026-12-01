---
slice: 004-honest-txgnn
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 004. Validate the TxGNN checkpoint and flag low-confidence rankings

## Purpose

Settle what the TxGNN model actually is, what it may have seen in training, and where it can and cannot be trusted.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 004a

**Identify the TxGNN checkpoint.** Requires 003a.

Record graph, split, seed evidence, weights hash and model version. Reconcile the smoke-script defaults with the checkpoint evidence. Record uncertainty and eligibility for historical evaluation.

**Review and test.** A conflicting configuration is flagged. An unverifiable model remains exploratory and can be excluded from a clean temporal comparison.

### 004b

**Explain TxGNN coverage.** Requires 004a.

Use one frozen development score table to apply curated-drug eligibility and report merged nodes, native and shared coverage, known indication count and borrowing weight.

**Review and test.** Inspect a covered and a zero-edge disease. Every omitted row has a reason and missing scores remain null. Show why a merged-node prediction cannot identify a subtype.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2b).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
