---
slice: 009-first-evidence-dossier
status: pending
created: 2026-12-01
updated: 2026-12-01
---

# 009. Show evidence and counter-evidence for the top candidates, without docking

## Purpose

Let a researcher inspect why each candidate might work, what argues against it, and what is still unknown.

## Readiness Notes

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S3). Not yet grilled; the contract is written when this slice is prepared.

- Depends on: 005, 008
- Relative size: large

Draft scope:

- Top 10 dossiers for one disease, built from structured sources: ChEMBL (exists), Open Targets, ClinicalTrials.gov, openFDA, PubMed with a real XML parser instead of regexes, and Exa for gaps.
- A counter-evidence pass for every candidate; typed missing states (`not_found`, `not_queried`, `unavailable`, `ambiguous`, `unsupported`); cited prose limited to retrieved evidence.
- The results panel shows the dossier. The drug detail view removed in 001 is rebuilt here with named scores.
- LLM candidate suggestions become a separately labelled exploratory channel. Docking stops being the default path but stays in the code for 011.

Draft done-when:

- Complete source lineage for each of the ten.
- Unavailable sources shown as unresolved, never as safe or inactive.
- A claim set a reviewer can audit independently.

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
