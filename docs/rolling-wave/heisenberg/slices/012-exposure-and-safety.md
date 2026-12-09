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

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 012a

**Verify indication and label risks.** Requires 010c.

Own label retrieval here. Reuse the ChEMBL stage adapter and consult jurisdiction-specific approval evidence. Record form, jurisdiction, date, withdrawal and context-specific contraindications.

**Review and test.** Inspect a withdrawal or conflicting market status. A label with no verified approval record leaves approval unresolved. Preserve each policy exclusion and reason.

- Lane: science/security
- Limits and options: declare jurisdiction, as-of date and eligible statuses; cap labels/pages and retries per form to estimate requests and deadline.
- Invariants and placement: TS checks form, indication, jurisdiction and effective date both at lookup and policy readback. Distinguish observed hazard, contraindication and unknown; absence of evidence is not safety.
- Dropped data and gate: surface conflicting, missing and excluded records with reasons; independently verify the conflicting-market case against dated sources. Formal check: none.

### 012b

**Compare exposure with measured activity.** Requires 012a.

Use public human PK and assay data for a named formulation, route and active moiety. Preserve units, free or total concentration, tissue, and exposure assumptions. Modelled ADMET may fill a named gap only with its domain and uncertainty recorded.

**Review and test.** Inspect one compatible comparison and one mismatched or missing measurement. The latter yields unresolved and a predicted alert is distinguishable from an observed hazard.

- Lane: science/security
- Limits and options: cap PK records and assays per form, hence possible comparisons; pin sources, unit conversions, assay conditions and exposure duration.
- Invariants and placement: TS checks comparability before computing and before displaying a comparison; incompatible tissue, route, moiety or free/total basis cannot yield a margin. Record endpoint, units, version, domain and uncertainty for predictions.
- Dropped data and gate: name each incompatible or missing field; independently trace one compatible pair and one rejected comparison. An uncertain prediction set is not a risk percentage. Formal check: none.

## Design reference

[House MD v3 §§6–8](../../../house-md-v3-plan.md#6-what-the-researcher-sees).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
