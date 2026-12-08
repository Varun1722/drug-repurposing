---
slice: 016-perturbation-evidence
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 016. Add a narrow public perturbation evidence source

## Purpose

Optional after Gate C. No adapter until a public, appropriately licensed dataset can address a named decision in matched cellular context with stress and cytotoxicity controls.

## Planned pull requests

Scoped outlines, not approved contracts; [delivery order](../project.md#delivery-order) is unchanged. Agree numerical limits and independently test the failure cases before science sign-off.

### 016a

**Check perturbation data feasibility if needed.** Requires 014d.

Inspect feasibility only: specify the decision that could change; match compound/form, cell identity, dose and duration; verify vehicle, stress and cytotoxicity controls and applicable artifact terms.

- Lane: science/security
- Limits and budgets / explicit options: one pinned public dataset, bounded sample and inspection time; predeclare acceptable contexts, units and controls.
- Invariants / placement: Python offline inspection; an independent reviewer traces matched rows and control IDs to the source. No production ingestion.
- Failure cases / dropped data: demo a dose/time mismatch and absent viability control; report counts and reasons, not negative observations.
- Formal check: none; record go/defer with terms, coverage and suitability for a held-out comparison. Defer blocks 016b.

### 016b

**Test incremental perturbation evidence.** Requires 016a.

Only on a feasibility go, add one adapter and compare decisions with and without perturbation evidence on identical held-out cases and budgets. An observed cellular response is not proof of human benefit.

- Lane: science/security
- Limits and budgets / explicit options: freeze cases, matching tolerances, stress/cytotoxicity thresholds, reviewer slots, spend and acceptable incremental gain/error before review.
- Invariants / placement: Python normalizes data; TS renders matched observation and controls. Check form, context, units, source and control status at emission and dossier readback.
- Failure cases / dropped data: demo a cytotoxic or stress-associated signal and unmatched context; flag confounding and retain missing/excluded counts and reasons, never present them as therapeutic reversal.
- Formal check: none; independently compare held-out decision changes, errors, coverage and costs. Retain only on prespecified benefit; otherwise leave the extension off.

## Design reference

[Canonical v3 plan §§6, 8–9](../../../house-md-v3-plan.md).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
