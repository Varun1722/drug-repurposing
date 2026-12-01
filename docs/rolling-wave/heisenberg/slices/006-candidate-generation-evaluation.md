---
slice: 006-candidate-generation-evaluation
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 006. Evaluate candidate generation against simpler methods and choose the default models

## Purpose

Answer the first v1 test: does candidate generation add useful information beyond simpler methods?

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 006

**Decide which candidate method to use.** Requires 005b, 002c, 002d.

Run the locked comparison on eligible W2 and W1 cohorts. Compare MATRIX raw/transformed, eligible TxGNN and prespecified fusion against baselines. Report coverage, Recall@10/50/100, MRR and intervals by split group.

**Review and test.** Record the gate A decision with error analysis and density, rarity and popularity strata. Show the paired Recall@50 difference and interval. Retain a baseline or record insufficient evidence when warranted.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S4 (T7, candidate generation)).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
