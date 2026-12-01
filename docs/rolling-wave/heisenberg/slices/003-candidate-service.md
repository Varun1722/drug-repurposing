---
slice: 003-candidate-service
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 003. Serve ranked drug candidates for a disease from MATRIX and TxGNN

## Purpose

Finish Stage 1 task T4: resolve a disease safely and return ranked candidates with each model's own scores, known-treatment flags and provenance.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2a). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: A (v1 candidate generation, tested)
- Depends on: 002
- Relative size: medium

Draft scope:

- Disease intake: resolve to MONDO keeping the original text, matched synonym, mapping method and ambiguity. Never silently choose the first close match. A disease missing from a model is a coverage result, not a reason to substitute another one.
- `generate_candidates` in `services/stage1` with per-model score, rank and percentile, class probabilities where a model gives them, and known-pair flags. Known treatments are hidden by default and kept as controls. Snapshot ids give each row its provenance.
- An async submit/poll HTTP API and a TypeScript adapter, using the same pattern as the docking service. The durable workflow in 008 takes over orchestration later.

Draft done-when:

- Five development diseases, including an ambiguous one, a merged-node one and one no model covers, return full tables.
- The default view hides known pairs; each row carries its snapshot ids; a missing prediction is never shown as a zero score.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
