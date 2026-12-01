---
slice: 004-honest-txgnn
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 004. Validate the TxGNN checkpoint and flag low-confidence rankings

## Purpose

Settle what the TxGNN model actually is, what it may have seen in training, and where it can and cannot be trusted.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2b). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: A (v1 candidate generation, tested)
- Depends on: 003
- Relative size: medium

Draft scope:

- Validate the checkpoint config and settle seed and split (the smoke script defaults to `complex_disease` seed 42; the spec describes `full_graph` seed 1; slice 002 records this as open).
- Record the checkpoint's training cutoff and overlap with the test data. Label contamination risk. A scorer whose provenance cannot be established stays an exploratory source and is excluded from any comparison that claims clean temporal generalization.
- Restrict to the curated drug list by default, with the raw view still available.
- Add `n_known_indications`, `borrow_weight` and a low-confidence flag.
- Compare models on the common eligible universe and on full native coverage, and report what mapping and filtering removed.

Draft done-when:

- A checkpoint manifest with hashes.
- A contamination label for each scorer.
- Candidate tables that show what was dropped and why.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
