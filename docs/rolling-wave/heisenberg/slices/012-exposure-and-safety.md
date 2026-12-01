---
slice: 012-exposure-and-safety
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 012. Show approval, exposure and safety status for each candidate

## Purpose

Say what is known about whether the drug reaches the disease at a useful dose and what it is known to do to patients.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 012a

**Verify indication and label risks.** Requires 010c.

Own label retrieval here. Reuse the ChEMBL stage adapter and consult jurisdiction-specific approval evidence. Record form, jurisdiction, date, withdrawal and context-specific contraindications.

**Review and test.** Inspect a withdrawal or conflicting market status. A label with no verified approval record leaves approval unresolved. Preserve each policy exclusion and reason.

### 012b

**Compare exposure with measured activity.** Requires 012a.

Use public human PK and assay data for a named formulation, route and active moiety. Preserve units, free or total concentration, tissue, and exposure assumptions. Modelled ADMET may fill a named gap only with its domain and uncertainty recorded.

**Review and test.** Inspect one compatible comparison and one mismatched or missing measurement. The latter yields unresolved and a predicted alert is distinguishable from an observed hazard.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan section 4.5).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
