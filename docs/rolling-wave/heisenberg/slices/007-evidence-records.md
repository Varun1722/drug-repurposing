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

007a and 007b are done (2026-12-09). The remaining PRs (007c, 007d) are outlines; prepare each before build. See the [delivery table](../project.md#delivery-order).

### 007a

**Save one reproducible candidate.** Requires 006.

**Contract (approved 2026-12-09).** Save one candidate that the existing adapter (`heisenberg/lib/candidate-service.ts`) returned for a recorded development case, and reopen it without consulting any service. The artifact is the linked `RunManifest`, `EntityMapping` and `CandidateHypothesis` snapshot, not a new ranking. Use the existing run owner path (every function takes the caller's owner id and filters on it); add storage without backfilling or changing the meaning of old runs. No new retrieval, workflow, route, UI, benchmark, deployment or paid work.

**Fixture** (shared by 007–009): `heisenberg/tests/fixtures/candidate-ra.recorded.json`. Rheumatoid arthritis as the stage 1 service returned it on 2026-12-03 (job `248e1bd2…`, request `transformed`, `top_k` 100, both models), cut to three rows; every other field as recorded; provenance, source-file hash and a licence note inside (MATRIX: research use, no licence stated; TxGNN checkpoint: not stated; Every Cure drug and disease lists: CC BY 4.0). A manifest saved from the fixture hashes the three-row cut; the job's own full result is `provenance.source_result_sha256` (161,187 bytes).
- Teriflunomide `EC:01600` (candidates): both sources ranked; **the example candidate carried into 007b–009**. It is the active metabolite of leflunomide, which is approved for rheumatoid arthritis, yet the table does not mark it as known (known-use flags match exact drug ids). 007a stores it as recorded; 007b traces that claim.
- Azathioprine `EC:00147` (known_controls): MATRIX trained on the pair as a known positive, so MATRIX has no score for it (`matrix: null`, `matrix_status: "trained_label"`; a label row carries no score, unlike TxGNN's withheld rows); TxGNN rank 1.
- Chlophedianol `EC:00369` (excluded): no TxGNN score (`not_eligible`), no DrugBank id, exclusion reason recorded.
- Not exercised by the fixture: a merged disease node (rheumatoid arthritis is one PrimeKG node). Generated data in the property tests covers it.

**Storage** (migration `0007_candidate_records`: two `CREATE TABLE`s; no existing table, column or row changes):
- `run_manifests`: `id uuid pk default random` · `run_id uuid not null → runs.id on delete cascade` · `manifest jsonb not null` · `manifest_sha256 text not null` · `created_at timestamptz not null default now()` · `unique (id, run_id)` · `unique (run_id, manifest_sha256)`.
- `candidate_hypotheses`: `id uuid pk default random` · `run_id uuid not null → runs.id on delete cascade` · `manifest_id uuid not null` · `foreign key (manifest_id, run_id) → run_manifests (id, run_id) on delete cascade` · `list text not null` (`candidates` | `known_controls` | `excluded`) · `drug_ec_id text not null` · `row jsonb not null` · `row_sha256 text not null` · `created_at timestamptz not null default now()` · `unique (manifest_id, list, drug_ec_id)` · index on `run_id`.

**Manifest JSON, version 1** (`run_manifests.manifest`):
```
{ schema_version: 1,
  request: { query, variant, top_k, matrix_only },   // as the service's job record echoes it, all four required
  job_id, recorded_at,                                // ISO-8601 with offset, as given
  result_sha256, result_bytes,                        // canonical JSON of the whole result received
  envelope: <the result without candidates, known_controls and excluded, every other field as received>,
  code: { web: Pin, stage1: Pin }, policy: Pin, budget: Pin, parent_run_id: <uuid> | null }
Pin = { state: "pinned", value: string } | { state: "not_reported" | "not_applicable", reason: string }
```
- `EntityMapping` = `envelope.{query, status, disease, choices, txgnn.node, primekg_group}`. Source pins = `envelope.matrix.{score_variant, snapshot_id, reference_revisions}` and `envelope.txgnn.source`. `CandidateHypothesis` = `(list, row)` linked to its manifest. Nothing is renamed: wire names from `candidate-types.ts`.
- **Canonical JSON** (for every hash and every identity comparison): object keys sorted in JavaScript's default string order, arrays in order, no whitespace, values as `JSON.stringify` writes them (so `-0` is `0`); UTF-8 bytes. Postgres `jsonb` reorders keys, so plain `JSON.stringify` output is not stable across a save. `NaN` and `±Infinity` are invalid input, and so is any string containing `\u0000` or a lone surrogate: `jsonb` cannot store either (checked in PGlite), so they are refused as `invalid` before SQL instead of failing inside it.

**Functions** (`heisenberg/lib/candidate-records.ts`):
```ts
export const CANDIDATE_RECORD_BYTES_MAX = 256 * 1024
saveRecordedCandidate(db: Db, ownerId: string, runId: string, input: {
  request: { query: string; variant: "transformed" | "raw"; top_k: number; matrix_only: boolean }
  jobId: string; recordedAt: string; result: unknown
  pick: { list: "candidates" | "known_controls" | "excluded"; drugEcId: string }
  code: { web: Pin; stage1: Pin }; policy: Pin; budget: Pin; parentRunId: string | null
}): Promise<{ manifestId: string; candidateId: string } | null>
getRunCandidates(db: Db, ownerId: string, runId: string): Promise<SavedCandidate[] | null>
// SavedCandidate = { candidateId, manifestId, runId, list, row: <CombinedRow>, manifest: <RunManifest v1> }
// CandidateRecordError { kind: "invalid" | "no_such_row" | "over_cap" | "unsupported_version" }
```
- Save: validate the whole input first (any failure throws `CandidateRecordError` before SQL; nothing written), then one SQL statement that inserts the manifest only if the run is the caller's and feeds the candidate insert. `null` = the run does not exist, is not the caller's, or `runId` is not a UUID; nothing written. Repeating a save returns the same ids and writes nothing new.
- Read: `null` = not the caller's run (or not a UUID); `[]` = the caller's run with no records (every run saved before 0007). Rows ordered by `list`, then `drug_ec_id`. One SQL statement.

- Lane: science/security. Models: Opus for the implementer, the independent test author and both reviewers (user, 2026-12-09; overrides the delivery skill's Fable default for this PR).
- Limits and budgets: per save one run, one manifest, one candidate. Canonical manifest + row at most `CANDIDATE_RECORD_BYTES_MAX` = 256 KiB (fixture: 14.1 KB manifest envelope + at most 1.0 KB row), else `over_cap`; never truncate. One SQL statement (one Neon HTTP request) per save and per read; validation and hashing linear in bytes; no stage 1, model, LLM or paid call. `shortcut:` no cap on candidates per run; 008b adds it with Deep's 100 (roadmap §9.5).
- Invariants (checked on write; external input, so failures are `invalid`, not asserts): the result parses against a strict zod schema mirroring `candidate-types.ts` (every key required, `null` only where the type allows it, no extra keys, finite numbers, ranks positive integers, counts non-negative integers, percentiles in [0, 100], `MONDO:\d{7}` and `EC:\d+` ids as branded types); `status` is `"ok"` with a non-null `disease`; `request.query = result.query`, `request.variant = result.matrix.score_variant`, `request.matrix_only` implies `result.txgnn.status = "not_run"`; when `txgnn.node` is present, `merged` iff more than one member, `subtype_resolvable = !merged`, and the members include `disease.mondo_id`; the picked drug occurs exactly once in its list (zero is `no_such_row`). Database: `manifest_id not null` and the `(manifest_id, run_id)` foreign key, so no candidate can exist without a manifest of its own run. Read (paired check, `assert` from `lib/assert.ts`): recomputed canonical sha256 of the stored manifest and row equal `manifest_sha256` and `row_sha256`; candidate, manifest and run ids agree; the row's `drug_ec_id` equals the column.
- Failure cases (each is a test): another user's, a missing or a non-UUID run (save `null`, read `null`, nothing written); a candidate whose manifest is missing, null or another run's (the database rejects it); malformed result or mapping (`invalid`, nothing written); over the cap (`over_cap`, nothing written); a statement aborted after the manifest insert (nothing written); a repeated save (same ids, no duplicates); a run saved before 0007 (opens, `[]`, its run detail unchanged by the migration); an unknown `schema_version` (`unsupported_version`: no crash, nothing dropped); reopening with the candidate service unreachable (identical).
- Placement: TypeScript only: `lib/db-schema.ts`, migration 0007, new `lib/candidate-records.ts`. The adapter, routes, UI, Python and frozen Stage 1 files are unchanged. Atomicity comes from one statement because drizzle's neon-http driver throws on `transaction()` and its PGlite driver has no `batch()`; one statement behaves the same on both.
- Explicit options: the request (all four fields, as the service's job record echoes them: it strips whitespace from the query and fills defaults), job id, `recorded_at`, `code.web`, `code.stage1`, `policy`, `budget` and `parent_run_id` are required arguments with no defaults; anything unknown is recorded as `not_reported` or `not_applicable` with a reason. The request must agree with the result: same query and variant, `matrix_only` only with TxGNN `not_run`, and no more candidates than `top_k`.
- Dropped data: the ranked lists are not stored; `result_sha256`, `result_bytes` and the envelope's `coverage` counts stand for them. Rows TxGNN withheld (`txgnn_withheld`), known drugs MATRIX did not score (`unscored_known`), and the row's statuses, reasons and `known_basis` are stored as received.
- Formal check: fast-check 4.11.0 (MIT, new dev dependency). **P1, compatibility:** every run shape the app could have saved before 0007 (hand-written generators covering migrations 0000–0006; no zod schema for saved runs exists) reads the same with and without 0007 and has no candidate records. Harm: an old run that no longer opens, or one that gains synthesized evidence. **P2, fidelity:** every valid recorded result (generated from the v1 schema's shape: every nullable field null or set, merged nodes, extreme doubles, Unicode) reopens canonically identical. Harm: a missing score reopened as 0, or a dropped key. Each property has a permanent test that it fails on a deliberately broken variant (a reader that requires a manifest; a writer that turns a null score into 0). A new candidate with no manifest fails separately, in the database.

**Decisions (user, 2026-12-09).** Unknown fields from a newer Stage 1 are refused, not stored: a field enters the record only through a schema change that says what it means (v3 §4: preserve score semantics). No cap on candidates per run yet. The fixture is committed with its licence note: the MATRIX card states research use and no licence; the TxGNN checkpoint licence is unstated. Neon is checked locally only (PGlite with the real migrations, plus drizzle's neon-http session over PGlite); migrations 0006 and 0007 are applied to Neon when the app is next deployed.

**Gate and demo.** Independent tests from this contract; the `heisenberg/` gates (`pnpm lint`, `npx next typegen && npx tsc --noEmit`, `pnpm test`) and the property command `node --import tsx --test tests/candidate-records.property.test.ts`, including its broken-variant tests. Demo: input → stored manifest id → the candidate reopened through a new database connection with the service unreachable, with identical ids, ranks and missing values; one rejected orphan; one run saved before 0007, opened after it. Two reviewers (storage correctness; scientific provenance); the user signs off on the demo. No rerun or reinterpretation of Gate A.

### 007b

**Trace one claim to evidence.** Requires 007a.

**Contract (approved 2026-12-09).** Attach claims about the example candidate (Teriflunomide `EC:01600`, saved by 007a) to evidence from one recorded public record, and reopen both offline exactly as recorded. A claim either links to passages that a machine check finds at their recorded place in a stored raw artifact (`linked`), or is `unverified` with a reason. Whether a passage supports its claim is not checked here: each evidence row keeps `reviewer_state: "unreviewed"`, and nothing is called "supported". No search, LLM, route, UI, Python or frozen-file change; no stage or decision records (they arrive with the PR that first writes them).

**Fixture** (shared by 007b–009):
- `heisenberg/tests/fixtures/openfda-arava-label.raw.json`: the openFDA drug label response for ARAVA (leflunomide, sanofi-aventis), byte for byte. Set id `320f63f2-fac3-4aee-aff8-85724e00ef52`, SPL version 27, effective 2025-06-04 (DailyMed published it 2025-06-09). Retrieved 2026-12-08T23:59:43Z (`meta.last_updated` 2026-12-08); 107,632 bytes, sha256 `7c4fb0ac…`. CC0 1.0 ([open.fda.gov/license](https://open.fda.gov/license/)). openFDA serves only the latest version, so the stored bytes are the replay copy.
- `heisenberg/tests/fixtures/claim-teriflunomide.recorded.json`: source, terms, dates, normalizer and two claims, with passages checked against the raw file.
  - **Linked:** "Teriflunomide is an active metabolite of leflunomide that is responsible for essentially all of its in vivo activity, and the US label for ARAVA (leflunomide) states that it is indicated for adults with active rheumatoid arthritis." Evidence: `results[0].indications_and_usage[0]` [24, 109), `results[0].pharmacokinetics[0]` [22, 195) and `results[0].description[0]` [15, 71) ("ARAVA (leflunomide) is …", which ties the brand in the indication to the drug in the claim). The text says no more than the three passages: "an" active metabolite, as the label does, and a US label.
  - **Unverified:** "Teriflunomide has been tested in people with rheumatoid arthritis." Reason: not searched; trial records are 010a's.
- The claim records what the label says; it changes no flag, score or rank of the candidate. It traces the gap 007a recorded: known-use flags match exact drug ids, so the parent drug's indication does not reach its active metabolite.

**Storage** (migration `0008_evidence_records`: three `CREATE TABLE`s and `UNIQUE (id, run_id)` on `candidate_hypotheses`, which its primary key already guarantees; no existing row changes; the `UNIQUE` runs first, by hand, because drizzle-kit emits it after the foreign key that needs it):
- `evidence_artifacts(sha256 text PK, bytes int, media_type text, content bytea, created_at; CHECK (sha256 = encode(sha256(content), 'hex') AND bytes = octet_length(content)))`: global and hash-addressed (v3 §7); the database itself refuses content that does not match its key. Written once (`ON CONFLICT DO NOTHING`, artifacts inserted in sha256 order so two concurrent saves cannot deadlock), never updated. Only redistributable public content, no user data, so it outlives run and account deletion; a label stored once serves every run.
- `claim_records(id, run_id→runs cascade, candidate_id, FK (candidate_id, run_id)→candidate_hypotheses(id, run_id) cascade, claim jsonb, claim_sha256, created_at; unique (id, run_id); unique (candidate_id, claim_sha256))`. `claim_sha256 = sha256(canonical({ claim, evidence: [records in ordinal order] }))` and `record_sha256 = sha256(canonical(record))`, so the same text with other evidence is another claim, never a silent merge.
- `evidence_records(id, run_id, claim_id, ordinal, FK (claim_id, run_id)→claim_records(id, run_id) cascade, artifact_sha256→evidence_artifacts(sha256) restrict, record jsonb, record_sha256, created_at; unique (claim_id, ordinal))`. Each row belongs to one claim; a passage cited by two claims is two small rows over one artifact.

**Claim JSON, version 1:** `{ schema_version: 1, text, state: "linked" | "unverified", unverified_reason: string | null }`.

**Evidence JSON, version 1:**
```
{ schema_version: 1,
  assertion_class: "curated",              // set by code from source.kind (openfda_drug_label → curated); never an input
  source: { kind: "openfda_drug_label", url, set_id, spl_id, spl_version, effective_date, source_last_updated, retrieved_at },
  terms: { licence, url },                 // licence must be on REDISTRIBUTABLE_LICENCES = ["CC0-1.0"]
  artifact: { sha256, bytes, media_type },
  locator: { path: (string | number)[], start, end },   // path into the parsed artifact to a string; [start, end) in UTF-16 code units
  passage,                                 // exactly that slice
  dates: { release: Pin, first_available: Pin },
  conditions: Pin, direction: Pin, units: Pin, normalizer: Pin,
  validator: "passage_found", reviewer_state: "unreviewed" }
```
`Pin` is 007a's: `{ state: "pinned", value } | { state: "not_reported" | "not_applicable", reason }`.

**Functions** (`heisenberg/lib/evidence-records.ts`):
```ts
EVIDENCE_ARTIFACT_BYTES_MAX = 1024 * 1024    // checked before decoding or parsing
PASSAGE_CHARS_MAX = 2000; CLAIM_TEXT_CHARS_MAX = 1000; EVIDENCE_PER_CLAIM_MAX = 8
saveClaim(db, ownerId, runId, {
  candidateId, text, state, unverifiedReason,
  evidence: { source, artifact: { bytes: Uint8Array, mediaType: "application/json" }, terms, dates,
              normalizer, locator, passage, conditions, direction, units }[],
}) → { claimId, evidenceIds } | null          // null: not the caller's run, candidate not in that run, or a non-UUID id
getCandidateClaims(db, ownerId, runId, candidateId) → SavedClaim[] | null   // [] for a candidate with none; claims in save order
// SavedClaim = { claimId, runId, candidateId, claim: ClaimV1, evidence: { evidenceId, ordinal (0-based), record: EvidenceV1 }[] }
EvidenceRecordError kinds: invalid | dangling | restricted | over_cap | unsupported_version
```
Each save and each read is one SQL statement, as in 007a (artifacts, claim and evidence in one CTE). Artifact bytes cross the driver as text decoded in SQL (hex or base64), because the neon-http stand-in cannot show how the real driver encodes a binary parameter. The same artifact passed twice is hashed once and stored once.

- Lane: science/security.
- Limits and budgets: one recorded record, two claims, no network. Artifact ≤ 1 MiB (the fixture: 107,632 bytes) by byte length before strict UTF-8 decoding and `JSON.parse`; passage ≤ 2,000 and claim text ≤ 1,000 UTF-16 units; ≤ 8 evidence per claim. Claims per candidate are not capped yet (a `shortcut:` comment; roadmap §9.5, with 009).
- Invariants, each checked at write and again at read: the passage equals the artifact's string at the locator; the artifact's sha256 and byte count match its content; the openFDA source fields match the artifact (`results` has one label; `set_id`, `spl_id` = `id`, `spl_version` = `version`, `effective_date` = `effective_time`, `source_last_updated` = `meta.last_updated`, `terms.url` = `meta.license`); claim, evidence and candidate share one run (foreign keys, then read asserts); `assertion_class` matches the source kind; the licence is on the list; a `linked` claim has 1–8 evidence rows and no reason, an `unverified` claim has none and a non-empty reason. `dates.release` is the SPL effective date; date cutoffs use `first_available`, never `release` (the label became public on DailyMed five days after its effective date).
- Failure cases (each is a test): a locator to a missing field, to a non-string, outside the string or with start ≥ end, or a passage one character off (`dangling`, nothing written); a licence not on the list (`restricted`, nothing written), after which the same claim saves as `unverified` with that reason; an artifact over 1 MiB, refused before parsing even when it is not JSON; a passage, text or evidence count over its cap (`over_cap`); a linked claim with no evidence, an unverified claim with evidence or no reason, an `assertion_class` input, an unknown field, invalid UTF-8, NUL or a lone surrogate (`invalid`); another user's run or candidate, or a candidate from another run (save `null`, read `null`, nothing written); evidence pointing at another run's claim, a missing claim or a missing artifact (the database rejects it); a statement aborted after the claim insert (nothing written, the artifact included); a repeated save (same ids); the same artifact from two runs (stored once); deleting a run (its claims and evidence go, the artifact stays); hand-edited artifact bytes, a hand-edited passage, or a class changed to `predicted` with its hash recomputed (`AssertionError` on read); an unknown `schema_version` (`unsupported_version`); a save and a read through the neon-http stand-in (one client call each); an openFDA source field or `terms.url` that differs from the artifact (`invalid`, nothing written), or one edited by hand with its hashes recomputed (`AssertionError` on read); a licence edited by hand to one not on the list (`AssertionError` on read); one claim over two distinct artifacts, one of them a pooled `Buffer` that starts partway into its memory (each stored row hashes to its key, both passages read back); an artifact row whose content does not match its sha256 (the database rejects it).
- Placement: TypeScript only: `lib/db-schema.ts`, migration 0008, new `lib/evidence-records.ts`. Reuse 007a's canonical JSON and `Pin` from `lib/candidate-records.ts` (export them; no second copy).
- Explicit options: the licence allowlist, the source kind and its class, the caps, the dates, normalizer, conditions, direction and units pins: all required, no defaults. Dropped data: the rest of the label stays in the stored artifact, unparsed; unknowns are `not_reported` or `not_applicable` with a reason; an unverified claim keeps its reason.
- Formal check: none. Independent link and rights tests.

**Decisions (user, 2026-12-09).** Source: the openFDA ARAVA label (CC0), not DailyMed XML or a trial record. Artifacts: global and hash-addressed, not copied per run. Tables: three; a claim–evidence link table waits until one passage must serve many claims (010b at the earliest). Label evidence is `curated`, not `observed`.

**Gate and demo.** Independent tests from this contract; the `heisenberg/` gates. Demo: the fixture → claim and evidence ids → reopened through a new database connection with the network failing, each passage followed to its field in the stored artifact; one dangling locator refused; one restricted source saved as `unverified`; the artifact saved from two runs and stored once. Two reviewers (storage correctness; scientific provenance and rights); the user signs off on the demo.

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

- **007a (branch `feat/007a-save-reproducible-candidate`, from `feat/new-agent` at `3ea9ca4`; commits `f08dc8b` contract and fixture, `0c8f570` code and tests).** TypeScript only; no route, UI, Python or frozen file changed. Opus built, tested and reviewed it (the user's override of the science lane's Fable row); the implementer and the test author worked in parallel and the tests were written without reading the code.
  - `lib/candidate-records.ts`: strict zod schemas mirror `lib/candidate-types.ts` through `satisfies`, so they fail the type check if they drift apart. Beyond the schema, a save refuses a result that disagrees with its request (query, variant, `matrix_only` without TxGNN `not_run`, more candidates than `top_k`), an inconsistent PrimeKG node, and a pick that is missing or appears twice. The save is one CTE statement; the read is one `LEFT JOIN` statement, which tells "not yours" (`null`) from "none" (`[]`).
  - Choices the contract left open: empty pins are refused; `__proto__` keys in records are refused (zod drops them silently); a repeat save's no-op `DO UPDATE` keeps the stored values; a stored v1 record that fails its schema is an `AssertionError` (our own data), and only an unknown version is `unsupported_version`; error paths print non-identifier keys as `[…]`, so record keys stay out of logs; `top_k` 0 is valid; the read lower-cases the run id.
  - Not added: a database `CHECK` on `candidate_hypotheses.list` (the contract says `text`; the read asserts it).
- **007b (branch `feat/007b-trace-one-claim`, from `feat/new-agent` at `689756b`; commits `6ada5ab` contract and fixtures, `14cbb5c` code and tests).** TypeScript only. Opus built, tested and reviewed it; the tests were written without reading the code.
  - `lib/evidence-records.ts`: strict zod input; caps before any decoding; the artifact decoded with a strict UTF-8 decoder and parsed once per distinct `Uint8Array`; openFDA source fields, `terms.url` and the release date compared with the stored bytes; the passage found at its locator. One CTE statement writes artifacts (base64 in a JSON parameter, decoded in SQL, inserted in sha256 order), the claim and its evidence; one statement reads, shipping each artifact once (`row_number() OVER (PARTITION BY sha256)`) and re-running every write check as an assert.
  - Migration 0008: drizzle-kit emitted the `candidate_hypotheses` `UNIQUE (id, run_id)` after the foreign key that needs it (Postgres refuses, 42830); it was moved first by hand. `bytea` is a `customType` (drizzle-orm 0.45.4 has none); no bytes cross the driver as `bytea` in either direction.
  - Choices the contract left open, now written into it: `SavedClaim`'s shape, the `claim_sha256` and `record_sha256` formulas, 0-based ordinals, claims in save order.
  - Applied to Neon on 2026-12-09 with migrations 0006 and 0007, from this branch, to the database in `heisenberg/.env`; a read-only check found all five tables, `runs.tokens` and the new constraints.

## Test Notes

- **007a:** 54 example tests (`tests/candidate-records.test.ts`), 4 property tests (`tests/candidate-records.property.test.ts`, fast-check 4.11.0) and the neon-http stand-in (`tests/_neon-http.ts`: drizzle's neon-http session over PGlite, whose `transaction()` throws and which counts client calls; a save and a read are 1 call each).
  - Every contract failure case is a test, through PGlite and, for reopen, rollback and repeats, through the stand-in. P1 (100 runs) and P2 (50 runs) each fail on their broken variant, and the tests check that they fail for the right reason.
  - P2 found a real bug before review: a `__proto__` key in `known_flags` saved without error and reopened without it (seed 1090614975). It is now refused.
  - Gates at `0c8f570`: `pnpm lint` 0, `next typegen` + `tsc` 0, `pnpm test` 718/718, the property file 4/4 in about 6 s.
  - Demo (user sign-off 2026-12-09), on a throwaway database: a run saved at 0006 read the same after 0007 and had `[]`; the three fixture rows saved under one manifest; an orphan candidate was refused (23503); a new PGlite on the same files, with `fetch` throwing, reopened all three with the same ids, ranks and nulls (Teriflunomide MATRIX rank 6 and TxGNN 2862; Azathioprine `matrix: null`, `trained_label`; Chlophedianol `txgnn: null`, `no_score`).
- **Not covered (007a):** two identical saves at once on a multi-connection Postgres; Neon's HTTP encoding and size limits; P2 through the neon-http stand-in (PGlite driver only). Roadmap §9.5 has the Neon check.
- **007b:** 78 tests in `tests/evidence-records.test.ts`. Every contract failure case is a test; each refused save also checks that no artifact, claim or evidence row was written. Reopen, rollback and repeats also run through the neon-http stand-in (one client call per save and per read).
  - The test author took two details the contract had left out (the `SavedClaim` shape and the hash formulas) from the implementer; both are now in the contract.
  - Gates at `14cbb5c`: `pnpm lint` 0, `next typegen` + `tsc` 0, `pnpm test` 796/796, `drizzle-kit check` clean.
  - Demo (user sign-off 2026-12-09, on applying the migrations), on a throwaway database: the candidate and both claims saved (3 evidence ids, then `[]`); a locator one character off refused as `dangling`, nothing written; a CC-BY-NC-4.0 source refused as `restricted`, then the same text saved `unverified` with that reason; a second run's claim over the same label left one artifact row (1 artifact, 4 claims, 6 evidence); a new PGlite on the same files, with `fetch` throwing, reopened all 3 claims with the same ids, the stored artifact byte-equal to the fixture (107,632 bytes, `7c4fb0ac…`), each passage found in its field, `curated`/`unreviewed`.
- **Not covered (007b):** two concurrent saves on a multi-connection Postgres (the lock order is reasoned, not run); a save and reopen against Neon itself (roadmap §9.5).

## Review Notes

### 007a review pass 1 (2026-12-09, uncommitted working tree, 2 Opus reviewers)

Storage correctness and scientific provenance, `ponytail-review` plus tigerstyle §12. The provenance reviewer ran 6,379 rows from 31 diseases, from today's stage 1 code, through the save's validation: none was wrongly refused. The fixture is a byte-equal cut of the recorded job. Every fix has a test; no Must fix touched science, so there was no second pass.

1. Must, fixed `[kind: id-mix]`: reading a run by its upper-case id threw a false `AssertionError` (Postgres matches any case, the read compared strings).
2. Should, fixed `[kind: missing-test]`: no test deleted a run or an account that had saved candidates; the cascades were untested.
3. Should, fixed `[kind: missingness-wording]`: Azathioprine's MATRIX score was called "withheld". A MATRIX label row has no score; "withheld" is TxGNN's word for a score held back.
4. Should, fixed `[kind: id-mix]`: a manifest saved from the fixture hashes the three-row cut, not the job's result. The fixture now records the job's own hash and size.
5. Should, fixed `[kind: dropped-data]`: the fixture copied Every Cure drug and disease list text without the CC BY 4.0 attribution (checked at both pinned revisions).
6. Nice, fixed `[kind: missing-test]`: no test told UTF-8 bytes from characters at the cap, or changed a stored manifest by hand.
7. Nice, fixed `[kind: missing-assert]`: a candidate without its manifest reported `unsupported_version`; it is now an assert.
8. Nice, fixed `[kind: contract-drift]`: "request as sent" disagreed with the query check (the service strips whitespace); the contract now says "as the service's job record echoes it".
9. Nice, fixed `[kind: missing-assert]`: `top_k` was the one request field not checked against the result.

The fixes were committed (`0c8f570`) before `ponytail-review` ran on them; it ran after the commit and found nothing.

### 007b review pass 1 (2026-12-09, uncommitted working tree, 2 Opus reviewers)

Storage correctness; scientific provenance and rights. The provenance reviewer re-fetched the label: byte-equal to the fixture. Every fix has a test; `ponytail-review` ran on the fixes before the commit and found nothing.

1. Should, fixed `[kind: claim-overreach]`: the claim said "the active metabolite" (the label: "an"), said leflunomide where the indication passage says ARAVA, and did not say US label. Reworded, and the label's description passage ("ARAVA (leflunomide) is …") added as third evidence.
2. Should, fixed `[kind: verified-overclaim]`: the provenance called the text "FDA-approved labeling"; openFDA says FDA neither altered nor verified it and it may differ from the approved labeling.
3. Should, fixed `[kind: missing-test]`: nothing tied the recorded source fields to the stored bytes (a wrong `spl_version` passed every test). Now checked at save (`invalid`) and read (assert), with the release date.
4. Should, fixed `[kind: missingness-wording]`: the `first_available` reason counted 24 earlier versions; DailyMed lists 24 in all, this one included. Reworded with what openFDA and DailyMed each report.
5. Should, fixed `[kind: missing-test]`: no test tripped the read-side licence assert.
6. Should, fixed `[kind: missing-test]`: no test saved two distinct artifacts, or a pooled `Buffer` that starts partway into its memory. Added, plus a database `CHECK` that content matches its sha256 and byte count.
7. Nice, fixed `[kind: lock-order]`: two concurrent saves over the same new artifacts in opposite order could deadlock; artifacts are now inserted in sha256 order.
8. Nice, fixed `[kind: date-semantics]`: `release` (effective 2025-06-04) predates public availability (DailyMed 2025-06-09); the contract now says cutoffs use `first_available`, never `release`.

## Completion Learnings

- Strict schemas plus a property test caught what example tests missed: zod drops a `__proto__` record key without an error. Generate record keys from the whole string space, not only identifiers.
- One SQL statement (a data-modifying CTE) gives atomicity on neon-http, which has no transactions, and PGlite alike; drizzle's neon-http session over PGlite proves it locally. Real Neon is still needed for HTTP limits and concurrency.
- Run `ponytail-review` on the final diff, review fixes included, before the commit. 007a ran it on the fixes only after committing.
- Promoted: missingness-wording → tigerstyle §8 (it recurred: 004 review item 4 said "no TxGNN score exists" for a withheld score; 007a said "withheld" for a missing one).
- Not promoted, first occurrence and each locked by a test: id-mix, missing-test, missing-assert, contract-drift, dropped-data.
- 007b: A located passage is not a supported claim. The machine checks location; the claim text must still say no more than its passages ("an" active metabolite, the brand-to-drug link, the jurisdiction). Review the wording of fixture claims before they are hashed into records later slices inherit.
- 007b: drizzle-kit can emit a constraint after the foreign key that depends on it; read every generated migration and apply it once to a fresh PGlite before review.
- 007b: Pass binary data through SQL as text decoded in SQL (base64 in, `encode` out), so the driver's binary encoding never matters and the neon-http stand-in stays a faithful proxy.
- Promoted: missing-test → tigerstyle §4 item 5 (it recurred: 007a's cascade, byte-cap and manifest-hash gaps; 007b's source-field, read-side licence and multi-artifact gaps). Each read-side half of a pair check gets a test that breaks only the stored side.
- 007b, not promoted (first occurrence, each locked by a test or contract text): claim-overreach, verified-overclaim, lock-order, date-semantics. missingness-wording recurred, but as a wrong count, which the §8 rule already forbids.
