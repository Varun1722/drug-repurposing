---
slice: 012-exposure-and-safety
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 012. Show approval, exposure and safety status for each candidate

## Purpose

Say what is known about whether the drug reaches the disease at a useful dose and what it is known to do to patients.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan section 4.5). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: B (v1 extended: the rest of the disease-first workflow, tested)
- Depends on: 010
- Relative size: medium to large

Draft scope:

- Observed human pharmacokinetics and labels before any predicted ADMET. Match route, formulation, active moiety and population.
- Separate states for observed hazard, predicted alert, lack of evidence and a contraindication in a particular context.
- Approval and withdrawal by jurisdiction and date. The default shortlist excludes ineligible or withdrawn products by policy but keeps the evidence and the reason.
- An exposure-versus-potency comparison only where the quantities are compatible and the inputs shown; otherwise mark exposure unresolved. Predicted ADMET fills a named gap only, with endpoint, units, provenance, applicability and uncertainty.

Draft done-when:

- Each shortlisted candidate shows approval status by jurisdiction and date, label contraindications, and exposure either compared with justified inputs or marked unresolved.
- Exclusions keep their reason.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
