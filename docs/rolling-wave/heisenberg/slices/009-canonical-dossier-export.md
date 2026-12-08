---
slice: 009-canonical-dossier-export
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 009. Export one canonical dossier per run

## Purpose

Make the stored records the single source for every report view.

## Planned pull requests

Pending outline, not an implementation approval. See the [delivery table](../project.md#delivery-order).

### 009

**Export the recorded dossier.** Requires 008c.

Render canonical JSON and a readable view from the same stored candidate, claim, decision and manifest. Lock one versioned prediction with its evidence IDs, timestamp, policy and disconfirming check; append a separately dated independent public outcome referencing that prediction. Preserve positive, null, negative or inconclusive observations, controls and uncertainty; registration is not efficacy. Corrections append a linked entry, never rewrite the locked prediction or earlier export.

- Lane: science/security
- Limits and budgets: one recorded run/prediction/outcome demo; cap entries and serialized bytes per export. Report mode spends zero search/LLM/GPU calls.
- Invariants: authorize run scope; verify manifest, artifact hashes and evidence links before rendering and on readback. Pinned revision/order/timestamps yield identical bytes; later entries appear only in a new revision.
- Failure cases: interrupted export, attempted overwrite, dangling reference, restricted artifact, oversized export; fail explicitly or omit restricted content with reason, never emit a partial file as complete.
- Placement: TS server and existing Postgres path; append-only registry records and immutable export reference. Explicit options: schema revision, as-of registry revision, ordering, rights policy and byte/entry caps. Dropped data: record exclusions/rights and unverified claims. Formal check: none; independent replay/immutability tests.

**Review and test.** Export the same revision twice offline, including after interrupted export and after appending an outcome. Compare JSON bytes, follow the readable evidence pointer, verify the original prediction is unchanged, then open the new revision and see the observation. Neither replay nor report rendering performs live search.

## Design reference

[Canonical v3 §§6–8](../../../house-md-v3-plan.md#6-what-the-researcher-sees).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
