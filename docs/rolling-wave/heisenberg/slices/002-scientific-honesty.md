---
slice: 002-scientific-honesty
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 002. Make scores and status labels mean what they say

## Purpose

Stop the app from implying certainty it does not have, before any new evidence is built on top of it.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S0). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 001
- Relative size: small to medium

Draft scope:

- Docking scores carry their real names (GNINA pose score, CNN affinity, Vina). Replace the "N% confidence" wording in `api/chat`, `api/analyze`, `api/report` and `api/expand`.
- Split stage categories in `lib/stage.ts` so unknown, withdrawn and approved-for-indication are not folded into `novel`.
- Log the actual docking parameters used, including which binding-site tier the worker chose (the job events do not report it today).
- Rename the `confidenceScore` field in the worker's job events, the TypeScript types and the `api/analyze`, `api/report`, `api/expand` and `api/chat` routes, so the data no longer carries the misleading name (learned in 001).
- Fix stale statements in the docs: problem-statement tables that still propose Python orchestration, the Stage 1 "CPU is unproven" risk, the TxGNN seed and config wording, the assertion that post-cutoff trial start dates guarantee unseen trials, and the claim that TxGNN never generalizes (house-md-v2-plan.md section 3 lists them).

Draft done-when:

- Before/after fixtures for score names and stage categories.
- A check that no output labels a docking score as a confidence percentage.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
