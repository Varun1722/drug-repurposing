---
slice: 005-benchmark-lock
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 005. Build the ground truth and baselines, then freeze the benchmark

## Purpose

Fix the test before anyone looks at results, so the evaluations in 006 and 013 mean something.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 005a

**Build the public reference cohort.** Requires 003c.

Map ClinicalTrials.gov records to eligible drug–disease pairs. Specify endpoint, first public availability, grouping and exclusions. Audit 100 sampled mappings and reconcile actual cohort overlaps with the manifests from 004a.

**Review and test.** Inspect one accepted pair and one excluded prior disclosure or ambiguous mapping. Publish mapping precision, cohort counts and exclusions without inspecting final model rankings.

### 005b

**Lock a fair comparison.** Requires 005a.

Implement random, popularity and similar-disease borrowing in the candidate-table format. Use development data to choose the comparator and primary method. Freeze cohort hashes, splits, cutoff, primary metric, threshold, secondary variants and budget.

**Review and test.** Rebuild the baseline tables and verify the manifest. The 20 development diseases are excluded from untouched evaluation. A scorer with unresolved provenance has an explicit exclusion rule.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2c).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
