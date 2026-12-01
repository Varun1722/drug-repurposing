---
slice: 007-evidence-records
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 007. Add typed evidence and run records

## Purpose

Give runs a place to keep their evidence, so nothing is lost to truncation or reformatting.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S1a). Not yet grilled; the contract is written when this slice is prepared.

- Milestone: B (v1 extended: the rest of the disease-first workflow, tested)
- Depends on: 006
- Relative size: medium

Draft scope:

- Postgres tables and TypeScript types for `RunManifest`, `EvidenceRecord`, `ClaimRecord`, `StageResult` and `DecisionRecord` (house-md-v2-plan.md section 5.1).
- Additive drizzle migration. Raw data and normalized data stored separately.

Draft done-when:

- Records round-trip in the PGlite test setup.
- A claim cannot be saved without an evidence id or an `unverified` label.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
