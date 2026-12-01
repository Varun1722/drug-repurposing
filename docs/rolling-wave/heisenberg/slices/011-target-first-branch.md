---
slice: 011-target-first-branch
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 011. Return a controlled structural shortlist for a specified target

## Purpose

The original v2: protein, sequence or structure in, candidate drugs out, on the same evidence system.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S6). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 003, 010
- Relative size: large

Draft scope:

- Target intake and chemistry preparation, including the SMILES canonicalization and CIF-to-PDB conversion the removed Python CLI did (commit `f60f892`).
- Retained poses, controls, and relevant measured-activity benchmarks; Vina, GNINA pose score and CNN affinity kept separate.

Draft done-when:

- A target-specific control report and pose artifacts.
- A baseline comparison and cost accounting.
- Unsupported structural claims rejected.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
