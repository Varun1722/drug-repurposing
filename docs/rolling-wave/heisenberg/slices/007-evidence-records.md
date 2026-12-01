---
slice: 007-evidence-records
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 007. Add typed evidence and run records

## Purpose

Give runs a place to keep their evidence, so nothing is lost to truncation or reformatting.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 007a

**Save one reproducible candidate.** Requires 006.

Store a minimal run manifest and a candidate snapshot for one recorded development case using an additive Postgres migration. Reuse the same example in 007–009.

**Review and test.** Round-trip the record in PGlite. A missing manifest reference fails and older saved runs still open.

### 007b

**Trace one claim to evidence.** Requires 007a.

Attach one recorded public observation, raw artifact reference and normalized evidence to the example candidate. Give the claim a source pointer or an explicit unverified state.

**Review and test.** Follow the claim to its original field or passage. A dangling reference fails validation. Add stage and decision record fields in the later PR that first writes them.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S1a).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
