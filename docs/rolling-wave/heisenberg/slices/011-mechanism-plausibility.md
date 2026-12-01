---
slice: 011-mechanism-plausibility
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 011. Check whether each candidate's mechanism fits the disease

## Purpose

Separate a model's explanation from a therapeutic mechanism, and make contradictions visible.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan section 4.4). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: B (v1 extended: the rest of the disease-first workflow, tested)
- Depends on: 010
- Relative size: medium

Draft scope:

- For each supported path, record the direction of modulation, species, tissue or cell context and the sign of the disease effect.
- Corroborate with curated drug mechanisms (ChEMBL) and genetic or functional evidence (Open Targets). A drug that inhibits a target whose loss worsens the disease shows a visible contradiction, not a line in prose.
- TxGNN explanation paths, generated with the corrected neighbour selection from Stage 1 spec section 10 and labelled as model explanations (resemblance), not mechanism.

Draft done-when:

- Each shortlisted candidate has a mechanism record or a typed `unresolved` state.
- A contradiction fixture is surfaced in the dossier.
- Recovery of curated mechanism paths reported as a rate (DrugMechDB; its licence is unchecked).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
