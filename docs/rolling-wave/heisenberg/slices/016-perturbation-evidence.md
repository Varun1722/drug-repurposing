---
slice: 016-perturbation-evidence
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 016. Add a narrow public perturbation evidence source

## Purpose

An optional extension. Run only if a suitable dataset passes a feasibility check.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 016a

**Check perturbation data feasibility if needed.** Requires 014d.

After gate C, specify the decision a cellular observation could change and inspect a narrow public dataset for matching cell, dose, duration and controls.

**Review and test.** Inspect one context match and one mismatch. Record a go or defer decision with terms and coverage before adapter work.

### 016b

**Test incremental perturbation evidence.** Requires 016a.

For a feasible dataset, add one adapter and run a prespecified matched-context comparison with and without its evidence.

**Review and test.** Show held-out changes in decisions and errors alongside stress controls and missingness. Keep the extension only if the comparison justifies it.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S7).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
