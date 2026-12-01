---
slice: 006-candidate-generation-evaluation
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 006. Evaluate candidate generation against simpler methods and choose the default models

## Purpose

Answer the first v1 test: does candidate generation add useful information beyond simpler methods?

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S4 (T7, candidate generation)). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: A (v1 candidate generation, tested)
- Depends on: 005
- Relative size: medium

Draft scope:

- T7 for candidate generation: MATRIX raw, MATRIX transformed, TxGNN on the eligible universe and optional reciprocal-rank fusion, against the random, popularity and similar-disease baselines, on the frozen benchmark (W2 for both models, W1 for TxGNN alone).
- Per-disease Recall@10/50/100 and MRR with paired bootstrap intervals at the split's grouping unit, stratified by data density, rare versus common and drug popularity. Small strata are described, not tested.
- The mapping audit result and an error analysis.

Draft done-when:

- A reproducible evaluation package.
- A written decision: which model combination becomes the default, or that none beats the baselines. Provisional rule: a positive lower bound on the Recall@50 improvement over the locked baseline; with too little data, report the uncertainty and make no superiority claim.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
