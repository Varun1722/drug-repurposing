---
slice: 015-drug-first-discovery
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 015. Return candidate indications for an existing medicine

## Purpose

An optional extension. Run only when a need is shown.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 015a

**Reverse the candidate query if needed.** Requires 014d.

After gate C, document the research need, resolve an existing drug and return eligible diseases with known indications separately.

**Review and test.** Trace a disease rank back to its drug-specific source ranking. Ambiguous drug forms and uncovered drugs return explicit states.

### 015b

**Evaluate drug-first rankings.** Requires 015a.

Freeze a drug-first cohort and comparator before selecting ranking variants. Reuse the evidence dossier for this indication query.

**Review and test.** Record a retain, promote or defer decision from held-out drug-first cases, including coverage and known-use exclusions.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S5).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
