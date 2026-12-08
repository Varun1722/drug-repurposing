---
slice: 014-target-first-branch
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 014. Retrieve measured ligands and test whether docking improves selection

## Purpose

Gate C starts with one qualified human target. A sequence can support retrieval without a structure. Compound input retrieves known neighbours, not proposed molecules or reverse indication ranks. Both routes return the existing claim-level dossier.

## Planned pull requests

These are scoped outlines, not approved contracts; [delivery order](../project.md#delivery-order) is unchanged. Freeze numerical caps, estimates and acceptance thresholds at prepare; independently test the failure cases before science sign-off.

### 014a

**Define target intake and freeze controls.** Requires 013b.

Resolve UniProt, organism, isoform/variant, chain where applicable, tissue, disease/endpoint link and desired action. Retrieve measured exact-target activities first (ChEMBL, BindingDB or PubChem BioAssay); show assay, units, direction, conditions and form. Label related-target observations by their actual target and relationship. A homologue's activity is not a measurement on the query. Complete retrieval and review even if no pocket qualifies.

For compound input resolve PubChem/ChEMBL parent and exact form: stereochemistry, salt, prodrug, active metabolite, formulation and combination membership. Use shape or fingerprint similarity for known neighbours; fetch each neighbour's own targets, activities, indications and eligibility. No inherited approval, exposure or potency. This route does not require 015.

- Lane: science/security
- Limits and budgets / explicit options: one human case; pin source snapshots, assay compatibility, retrieval method, candidate/page caps, timeout and review slots. Freeze pool, independent measured active/inactive labels, split, controls, comparators, budget, metric and gain threshold before tuning; keep holdout labels out of retrieval.
- Invariants / placement: TS resolves input and displays evidence; Python performs chemistry and offline evaluation. Check form, target and exact/related status against source records at ingest and dossier readback.
- Failure cases / dropped data: demo ambiguous identity, a related-only assay, a stereoisomer without the seed's evidence and a resolved sequence without a structure. Record each exclusion or missing field with its reason; the last case returns measured evidence without docking.
- Formal check: none; independently audit the locked manifest, mappings and no-structure dossier.

### 014b

**Prepare a reproducible structural input.** Requires 014a.

Prepare only when a direct interaction matters, the relevant receptor state and site are credible and controls exist. A blind box does not qualify. Record organism, chain, assembly, structure quality, missing residues and site rationale; preserve ligand form, stereochemistry, protonation, cofactors/waters and alternate conformations. Reuse applicable 001 fixtures.

- Lane: science/security
- Limits and budgets / explicit options: one receptor state and a capped ligand set; size, CPU and time caps per input; pin conversion, protonation, box and preparation versions.
- Invariants / placement: Python validates formats including CIF conversion; verify original/prepared identity and hashes against the manifest again when the worker reads them.
- Failure cases / dropped data: demo malformed coordinates, changed stereochemistry and unsupported site; retain failures in the denominator, skip structural work with a reason and preserve retrieval.
- Formal check: none; independently inspect prepared controls and hashes before screening.

### 014c

**Retain and check docking poses.** Requires 014b.

Use the existing shared GNINA small-molecule worker on qualified inputs only. Retain coordinates and separate named predictions (CNN pose score, CNN affinity and Vina score with their respective semantics/units); none is measured potency.

- Lane: science/security
- Limits and budgets / explicit options: cap ligands, poses, concurrency, elapsed time and spend; record box, version, seed, scoring settings, elapsed time and artifact hashes.
- Invariants / placement: Python emits poses and control results over the job contract; TS verifies references and identities before dossier display. Execution success is not pose acceptance.
- Failure cases / dropped data: redock a reference where available; inspect geometry/clashes and control performance. Demo a completed job with an implausible pose and a failed job; retain both with reasons, never as inactive labels.
- Formal check: none; independent pose/control review gates structural interpretation.

### 014d

**Decide Gate C for this human target.** Requires 014c.

Compare similarity alone with similarity plus GNINA on the same human target, candidate pool, evaluation budget and review slots; include random, ligand-only and Vina baselines. Judge against independent held-out compatible activity measurements, never docking scores or unmeasured-as-inactive labels.

- Lane: science/security
- Limits and budgets / explicit options: use the frozen split, cutoffs, tie rule, review k and gain threshold. Report early enrichment, AUPRC with prevalence, top-k recovery, uncertainty, control outcomes, pose validity, preparation failures and cost per arm.
- Invariants / placement: Python offline replay; independently reconcile pools, denominators and budgets with the lock; audit decoys, scaffold and target-family leakage. TS renders the recorded decision, not a new ranking.
- Failure cases / dropped data: demo a leaked scaffold and an arm with failed preparations; invalidate leakage, show exclusions and coverage rather than shrinking the common pool after scoring.
- Formal check: none; Gate C records whether docking earns use for this target. No gain, inadequate controls or insufficient evidence → retain retrieval alone by default. Test a distinct target before claiming transfer.

## Design reference

[Canonical v3 plan §§4–5, 8–9](../../../house-md-v3-plan.md).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
