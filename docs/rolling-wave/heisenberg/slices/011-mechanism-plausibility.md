---
slice: 011-mechanism-plausibility
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 011. Check whether each candidate's mechanism fits the disease

## Purpose

Separate a model's explanation from a therapeutic mechanism, and make contradictions visible.

## Planned pull requests

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 011a

**Check mechanism direction.** Requires 010c.

Join ChEMBL mechanism records to Open Targets disease evidence with target, species, tissue and effect direction. Own these structured mechanism adapters here.

**Review and test.** Display a supported path and a contradiction fixture. Missing direction yields unresolved, with the source visible.

- Lane: science/security
- Limits and options: pin both releases and mapping policy; estimate join size from candidate and target caps, and bound edges per path.
- Invariants and placement: TS validates exact target, action and disease context before writing linked evidence and when rendering direction. A model resemblance cannot supply a missing action.
- Dropped data and gate: retain unsupported mappings and unknown tissue with reasons; independently trace opposite-direction and unresolved examples to source fields. Formal check: none.

### 011b

**Distinguish explanation from mechanism.** Requires 011a.

Display available TxGNN resemblance paths using the corrected neighbour selection. Check curated path recovery against a held-out DrugMechDB subset after terms review.

**Review and test.** Count recovered and missed curated paths with a denominator. A shared side-effect path remains a model explanation, and candidates lacking a path remain visible.

- Lane: science/security
- Limits and options: pin graph, checkpoint, neighbour rule and curated subset; bound path depth and neighbours to estimate worst-case edges per candidate.
- Invariants and placement: Python reads frozen explanations; TS checks path types and lineage against the returned evidence references. Overlapping graph sources are not confirmations.
- Dropped data and gate: count unavailable paths, restricted records and misses separately; independently inspect recovered and missed paths without treating recovery as efficacy. Formal check: none.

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
