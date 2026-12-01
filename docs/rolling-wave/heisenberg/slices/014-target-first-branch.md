---
slice: 014-target-first-branch
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 014. Return a controlled structural shortlist for a specified target

## Purpose

The original v2: protein, sequence or structure in, candidate drugs out, on the same evidence system.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 014a

**Define target intake and freeze controls.** Requires 013b.

Accept a qualified target structure or sequence and record identity, chain and structure provenance. Fix the public measured-activity benchmark, controls, holdout and baselines before tuning.

**Review and test.** Inspect a resolved human target and an ambiguous or unsupported input. A missing usable structure yields a stated coverage limit. Verify the frozen evaluation manifest.

### 014b

**Prepare a reproducible structural input.** Requires 014a.

Record pocket choice and prepare a small curated ligand set and receptor, including format conversion and structure normalization. Use historical preparation fixtures referenced in 001.

**Review and test.** Inspect the original and prepared identities and hashes. A malformed structure is rejected with its preparation reason.

### 014c

**Retain and check docking poses.** Requires 014b.

Run a bounded controlled screen, save coordinates and keep GNINA pose score, CNN affinity and Vina score separate. Write artifacts into the existing dossier format.

**Review and test.** Inspect a reference control and a failed or implausible pose. Check the control outcome, saved coordinates, named units and failed-job count.

### 014d

**Evaluate original v2.** Requires 014c.

Run the locked structural benchmark including random, ligand similarity, Vina and current GNINA ranking. Report measured-activity enrichment, control outcomes, valid poses and cost.

**Review and test.** Produce a reproducible control report and a written gate C decision on where the method earns use. Limit conclusions to the tested target contexts.

## Design reference

Carried over from the shaped plan (`docs/house-md-v2-plan.md`, plan id S6).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
