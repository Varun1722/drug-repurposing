---
slice: 011-mechanism-plausibility
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 011. Check whether each candidate's mechanism fits the disease

## Purpose

Separate a model's explanation from a therapeutic mechanism, and make contradictions visible.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 011a

**Check mechanism direction.** Requires 010c.

Join ChEMBL mechanism records to Open Targets disease evidence with target, species, tissue and effect direction. Own these structured mechanism adapters here.

**Review and test.** Display a supported path and a contradiction fixture. Missing direction yields unresolved, with the source visible.

### 011b

**Distinguish explanation from mechanism.** Requires 011a.

Display available TxGNN resemblance paths using the corrected neighbour selection. Check curated path recovery against a held-out DrugMechDB subset after terms review.

**Review and test.** Count recovered and missed curated paths with a denominator. A shared side-effect path remains a model explanation, and candidates lacking a path remain visible.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan section 4.4).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
