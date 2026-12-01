---
slice: 003-candidate-service
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 003. Serve ranked drug candidates for a disease from MATRIX and TxGNN

## Purpose

Finish Stage 1 task T4: resolve a disease safely and return ranked candidates with each model's own scores, known-treatment flags and provenance.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 003a

**Trace a MATRIX candidate.** Requires 002a.

Use the existing MONDO resolver and MATRIX store locally. For rheumatoid arthritis as a development example, return drug identity, score variant, within-disease rank, eligibility, known-use flags and snapshot ID. Keep known controls separately.

**Review and test.** Trace one row back to the pinned data. Exercise five development inputs including a normal query, synonym, ambiguous name, merged node and uncovered disease. Return choices for ambiguity and a coverage result for no matches.

### 003b

**Combine the candidate tables.** Requires 003a, 004b.

Join by normalized drug and disease identifiers and retain each method’s own scores, ranks, percentiles, flags and versions. Support the MATRIX-only case.

**Review and test.** Trace a shared candidate to both inputs. A drug covered by only one model survives the join and known controls stay separate.

### 003c

**Serve the candidate table.** Requires 003b.

Expose the settled Python contract through async submit/poll and a thin TypeScript adapter. Preserve the local function as the scientific reference.

**Review and test.** Submit one disease via the adapter and compare the returned table with local output. An unknown job or failed scorer returns an explicit status.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S2a).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
