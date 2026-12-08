---
slice: 007-evidence-records
status: pending
created: 2026-12-01
updated: 2026-12-09
---

# 007. Add typed evidence and run records

## Purpose

Give runs a place to keep their evidence, so nothing is lost to truncation or reformatting.

## Planned pull requests

007a is prepared for approval, not approved for implementation. The remaining PRs are outlines; prepare each before build. See the [delivery table](../project.md#delivery-order).

### 007a

**Save one reproducible candidate.** Requires 006.

**Contract for approval.** Given one recorded disease-name case from the development set and one candidate returned by the existing adapter, save and reopen that candidate without consulting a service. Reuse its public, pinned fixture in 007–009. The artifact is the linked `RunManifest`, `EntityMapping` and `CandidateHypothesis` snapshot, not a new ranking. Use the existing run owner/access path; add storage without backfilling or changing the meaning of old runs. No new retrieval, workflow, UI, benchmark, deployment or paid work.

- Lane: science/security
- Limits and budgets: proposed fixture cap: one run, one mapping, one candidate, 256 KiB of serialized metadata; linear validation, one DB transaction, no network/model/LLM calls. Large inputs are hash-addressed references. Reject oversize; never truncate.
- Invariants: preserve original term, resolved MONDO/subtype/method and any merged-node members; preserve compound/form, eligibility context, source-specific native score semantics, rank/population, known-use status and missingness exactly as recorded. Unknown is not zero. Validate on write and compare independently on read.
- Failure cases: missing/wrong-run manifest, inaccessible run, malformed mapping, over-cap record, and aborted write must never yield a partial or misattributed candidate. Legacy runs lacking this record stay readable, with no synthesized evidence.
- Placement: TypeScript in `heisenberg/`, existing run storage and adapter types; additive Postgres migration tested in PGlite. Keep Python and frozen Stage 1 files unchanged.
- Explicit options: pin the input, data/model/code and preprocessing/policy versions or hashes, mapping, budget, timestamp and parent if any; record non-applicable fields as such. Snapshot and manifest must survive cache eviction.
- Dropped data: preserve source omissions, exclusion reason and coverage state (including withheld, unmapped, unscored); the single-candidate fixture is not a complete shortlist or a claim of efficacy.
- Formal check: fast-check generates supported older saved-run shapes from the zod schemas; all still open. A reader requiring the new reference on legacy rows must fail the property. Missing manifest on a **new** candidate must fail separately.

**Gate and demo.** Independent tests from this contract; run TypeScript delivery gates, migration/round-trip on PGlite, the property command and deliberately broken reader. Show input → stored manifest ID → reopened candidate with identical IDs, ranks and missingness, one rejected orphan, and one legacy run opened after migration. Two reviewers (storage correctness and scientific provenance); user approves these bounds/identity choices before build and signs off on the demo. No rerun or reinterpretation of Gate A.

### 007b

**Trace one claim to evidence.** Requires 007a.

Attach one recorded public observation, raw artifact reference and normalized evidence to the example candidate. Give the claim a source pointer or an explicit unverified state.

**Review and test.** Follow the claim to its original field or passage. A dangling reference fails validation. Add stage and decision record fields in the later PR that first writes them.

- Lane: science/security
- Limits and budgets: one public record, one claim, one immutable artifact reference; no live search. Bound stored passage bytes before parsing.
- Invariants: evidence/claim links agree at write and read; direct observations cannot be relabelled as predictions, or vice versa.
- Failure cases: dangling/cross-run evidence, missing field locator or restricted raw copy; reject or explicitly mark unverified with reason.
- Placement: TS/Postgres; store permitted content by hash, normalized record with source/study, release, first-available/retrieved dates, direction, units, conditions and review state.
- Explicit options: pin normalizer, source snapshot and redistribution policy. Dropped data: record omitted passages/unknowns with reason. Formal check: none; independent link/rights tests.

### 007c

**Compare one public profile with disease analogues.** Requires 007b and 013p (Gate B protocol frozen before matcher tuning). Use a published [Phenopacket](https://www.ga4gh.org/product/phenopackets) case as development material. Withhold its diagnosis, disease IDs, revealing free text and any causal interpretation from retrieval. Record present and explicitly absent HPO findings, onset/course and what was not assessed. Pin the HPO ontology, disease annotations, mappings and matcher. Use phenotype semantic similarity as the comparator, not known-treatment overlap. Display reported gene/variant evidence separately; do not mix it into the phenotype rank.

Show a comparison card per analogue: source disease and subtype, most informative shared finding, strongest mismatch, unassessed discriminator, and the evidence for each. Offer “confirm identity”, “use as analogue” and “none fits”. Only confirmation uses the existing name path. Otherwise keep the profile ID; a selected analogue can donate a drug hypothesis but not a diagnosis or model score. Show one selected path from the stored evidence, with distinct labels for observed findings, computed resemblance and borrowed claims.

**Review and test.** Confirming a mapped diagnosis yields the same candidate table as entering its ID. Selecting an analogue retains the donor ID; selecting none yields no borrowed drugs. Repeat with the correct disease family withheld: record any plausible analogues, but never claim a replacement diagnosis. Change an explicitly absent finding to unassessed and check that its contradiction disappears. Replay from the pinned records; do not query today's annotations. Carry the same case into [010c](010-evidence-and-counter-evidence-dossier.md#010c) to review whether drug transfer is justified.

- Lane: science/security
- Limits and budgets: one masked development case, pinned local annotation universe, capped feature and card counts; no live lookup. Explicit options: freeze similarity, family mask, tie-break and thresholds before use.
- Invariants: check masking at matcher input and explanation output; donor scores stay with donors. Failure cases: ambiguity, held-out family, absent→unassessed and donor-rank leakage (demos above).
- Placement: Python comparison, typed TS card/decision; shared fixture checks profile and donor IDs across seam. Dropped data: list unmatched terms, masked inputs by category and excluded donors with reasons, without revealing diagnosis to matcher. Formal check: none; independent replay tests.

### 007d

**Serve known-treatment overlap as a separate product retrieval source.** Requires 007a. For an exact disease, compare its pinned known-drug set with each eligible donor set using Jaccard; sum donor similarities for each candidate carried by those donors. Return a separate source rank, native population, donor contributions and common eligible coverage, not a fused score, phenotype match or independent confirmation. Keep known uses as controls.

- Lane: science/security
- Limits and budgets: one disease per example, bounded read-only snapshot query and top-N response; no GPU/live search. Explicit options: snapshot/cutoff, eligible drug universe, donor exclusions (including self), stable tie-break, DB time/memory and result cap.
- Invariants: check donor contributions against a hand-computed tiny fixture and saved output; empty query drug set means **no disease-specific signal**, not a zero-valued recommendation.
- Failure cases: no known treatments, tied candidates, missing mapping, out-of-snapshot association; show contributions and the empty result with reason.
- Placement: separate Python product query/adapter contract, TS persists ranks and provenance; no change to locked runner, baselines, cohorts or Gate A result. Dropped data: account for ineligible candidates, unmapped inputs and capped rows. Formal check: none; independent arithmetic/coverage and snapshot-replay tests before workflow consumption.

## Design reference

[Canonical v3 §§4, 7–9](../../../house-md-v3-plan.md#4-intake-and-candidate-retrieval).

## Implementation Notes

- None yet.

## Test Notes

- None yet.

## Review Notes

- None yet.

## Completion Learnings

- None yet.
