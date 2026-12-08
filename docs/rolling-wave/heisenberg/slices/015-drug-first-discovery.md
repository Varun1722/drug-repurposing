---
slice: 015-drug-first-discovery
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 015. Return candidate indications for an existing medicine

## Purpose

Optional after Gate C and only for a documented reverse indication question. Exact compound intake and known-neighbour evidence in 014 do not depend on this search.

## Planned pull requests

Scoped outlines, not approved contracts; [delivery order](../project.md#delivery-order) is unchanged. Agree numerical limits and independently test the failure cases before science sign-off.

### 015a

**Reverse the candidate query if needed.** Requires 014d.

Resolve an existing medicine and exact form, then retrieve eligible disease hypotheses with known uses as separate controls. An indication observed for a neighbour is not the seed's indication. Keep each drug-specific source rank and its disease population visible.

- Lane: science/security
- Limits and budgets / explicit options: one resolved input, pinned release, jurisdiction/date, disease pool, row cap and deadline.
- Invariants / placement: Python queries pinned analytical ranks; TS checks drug/form, disease IDs and source population again at dossier readback.
- Failure cases / dropped data: demo ambiguous forms, known use and missing coverage; retain resolution and exclusion reasons, never substitute a parent or a zero.
- Formal check: none; independently trace one returned rank to its source. Retrieval is not release approval.

### 015b

**Evaluate drug-first rankings.** Requires 015a.

Freeze a separate drug-first task before selecting variants: eligible drugs/forms and diseases, grouped split, cutoff, known-use exclusions, simple comparator, primary top-k metric and minimum useful gain. Disease-first Gate A is not validation for this query.

- Lane: science/security
- Limits and budgets / explicit options: equal disease pool, budget and reviewer slots; pin snapshots, k, tie rules and coverage denominator.
- Invariants / placement: Python offline evaluation; independent audit checks locked vs scored rows, shared labels and group separation. Do not treat unstudied diseases as measured negatives.
- Failure cases / dropped data: demo a leaked known use and an uncovered drug; invalidate leakage and report native/common coverage and exclusions by reason.
- Formal check: none; record held-out comparison with uncertainty, costs and promote/retain/defer decision; insufficient evidence does not promote.

## Design reference

[Canonical v3 plan §§4, 8–9](../../../house-md-v3-plan.md).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
