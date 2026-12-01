---
slice: 007-honest-txgnn
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 007. Validate the TxGNN checkpoint and flag low-confidence rankings

## Purpose

Settle what the TxGNN model actually is and show where it can and cannot be trusted.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2b). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 006
- Relative size: medium

Draft scope:

- Validate the checkpoint config and settle seed and split (the smoke script defaults to `complex_disease` seed 42; the spec describes `full_graph` seed 1).
- Restrict to the curated drug list by default; keep the raw view available.
- Add `n_known_indications`, `borrow_weight` and a low-confidence flag.
- Compare models on the common universe and on full native coverage, and report what mapping and filtering removed.

Draft done-when:

- A checkpoint manifest with hashes.
- Candidate tables that show what was dropped and why.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
