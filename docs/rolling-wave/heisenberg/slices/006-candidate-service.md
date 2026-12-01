---
slice: 006-candidate-service
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 006. Serve ranked drug candidates for a disease from MATRIX and TxGNN

## Purpose

Finish Stage 1 task T4: `generate_candidates` with the output contract from the Stage 1 spec.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2a). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 001 (service); 004 (adapter)
- Relative size: medium

Draft scope:

- `generate_candidates` in `services/stage1` with per-model score and rank, known-pair flags and snapshot ids.
- Async submit/poll HTTP API, and a TypeScript adapter that calls it.

Draft done-when:

- Five development diseases, including a merged-node disease and one no model covers, return full tables.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
