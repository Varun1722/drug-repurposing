---
slice: 008-benchmark-lock
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 008. Build the ground truth and baselines, then freeze the benchmark

## Purpose

Fix the test before anyone looks at results, so the evaluation in 010 means something.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2c). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 007
- Relative size: medium

Draft scope:

- T5: ground truth from ClinicalTrials.gov, with the 100-pair mapping audit.
- T6: random, popularity and similar-disease baselines in the same table format as model output.
- A benchmark manifest (cutoffs, grouping rules, exclusions, metrics, analysis plan) written before any result is examined. The existing 20-disease set stays development data.

Draft done-when:

- A frozen benchmark manifest.
- Baseline tables in the model-table format.
- Mapping precision reported from the audit.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
