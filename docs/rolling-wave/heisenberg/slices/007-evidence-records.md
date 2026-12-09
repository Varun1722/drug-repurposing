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

**Contract (approved 2026-12-09).** For one masked public Phenopacket from the Gate B **development** partition, rank the diseases of the pinned HPO annotation universe by phenotype semantic similarity and show a typed card for each of the top 10, then let the researcher confirm an identity, use one card as an analogue, or decide that none fits. Python computes the comparison from pinned local files and writes it as a recorded JSON (wire v1); TypeScript parses it with a strict schema, re-checks it, renders the cards and turns a choice into a typed decision. No served endpoint (serving comes with 008b), no live lookup, no LLM, no paid call, no migration, no frozen-file edit, no 008s file edited.

**Definitions** (every setting is a named constant, echoed in the result's `settings`; "lowest id" is string order, which is numeric order for `HP:` + 7 digits and `OMIM:` + 6):
- *Case (D1):* `PMID_27977582_male_child`, the first profile development case in Gate B's seeded order (seed 20261209, key = case id) that meets criteria fixed before any matcher ran: its study is not cited by the annotation universe for its diagnosis (`annotation_cites_case_study` false), ≥ 5 observed and ≥ 2 explicitly absent findings, ≥ 1 onset, ≥ 1 reported variant, and a diagnosis mapping to exactly one MONDO id that MATRIX scores. 28 of 1,053 development cases qualify. Read only as: `load_protocol(v2 manifest, v2 answer key, v2 spec, predecessor_path=v1 manifest)` → `require_cases([id], purpose="development")` **before** the zip is opened → only the zip member whose stem is the case id (its `id` must equal it). The answer comes from `answers([id], purpose="development")` and is used by the runner only (family mask, leak checks), never passed to the matcher.
- *Profile view:* `mask_phenopacket(packet, protocol_id, protocol_version=2)` (013p's allowlist mask), the matcher's only input. A feature is *absent* when `excluded` is `true`, else observed. It is *unmatched*, listed with its reason and never scored or replaced, when it has no term id (`no_term_id`), its term is not in `hp.json` (`not_in_ontology`), is deprecated (`obsolete`) or is not under *Phenotypic abnormality* HP:0000118 (`not_phenotypic_abnormality`). A *conflict* is an absent term that equals an observed term or is one of its ancestors; it is listed and changes nothing else. Onset per finding and the subject's sex and age at last encounter are copied as the view has them. *Not assessed* = the children of HP:0000118 with no matched finding (observed or absent) at or below them. Term names are read from `hp.json` by id.
- *Universe:* Gate B v2's annotation universe: `phenotype.hpoa` rows with an `OMIM:` id, aspect `P`, no `NOT` qualifier and a frequency that is not `0/\d+` in full, read as `gate_b_freeze.annotation_universe` reads them (tab-separated, no quoting, `#` lines skipped, the `database_id` line as header); 149,069 rows, 8,463 diseases. A dropped row is counted once, under the first test it fails in that order (`not_omim`, `not_aspect_p`, `not_qualifier`, `zero_frequency`). A universe row whose term is missing from or deprecated in `hp.json` is invalid (the pinned files have none). A disease's name is its first row's `disease_name` in file order (one disease, OMIM:168500, has two; annotation rows keep their own); where one term has several rows, the first in file order is its evidence row. Ontology: `hp.json` v2026-09-01, `is_a` edges between `HP:` classes (20,482 terms), closures walked with an explicit stack.
- *Information content:* IC(t) = −ln(n(t) / N), n(t) = universe diseases annotated with t or a descendant, N = universe diseases; n(t) = 0 gives IC(t) = ln N. Recomputed over the reduced universe when the family is withheld (spec v2: one universe "for every arm, for information content, for P2"). MICA(t, u) = the common ancestor (each term is its own ancestor) with the highest IC; ties: the one with more ancestors (more specific), then lowest id.
- *Similarity (D2):* Resnik best-match average, symmetric, over **observed** matched findings only: the Gate B v2 baseline arm's definition, verbatim. score = ½ (mean over profile terms t of max over disease terms u of IC(MICA(t, u)) + mean over u of max over t of the same); each distinct term counts once. Scores and ICs are rounded to 9 decimals when written and before ordering. Absent findings never enter the score; they appear only as contradictions on cards.
- *Order and ties:* score descending, then OMIM id ascending. `rank` = position; `rank_lo`–`rank_hi` = the span of equal scores over every ranked disease. Cards = the first `cards_max` (10) positions; a cut inside a tie keeps the lowest ids and `rank_hi` shows the tie continues (007d's rule). `n_ranked` = universe diseases scored.
- *Identity rule (D3):* the matcher never names an identity. `outcome` is `analogues`, or `abstain` with `no_matched_observed_finding` (no cards). An identity is named only by the researcher's `confirm_identity`. Consequence: P2 cannot fail for this matcher; 013a must audit researcher confirmations separately.
- *Family mask:* mode `family_withheld` removes every disease in the answer's `family_diagnosis_ids` (Gate B P2's withheld list) from the universe before IC and scoring; mode `universe_full` removes none. The runner filters (`withhold`); the matcher receives the filtered universe and only the count of what was removed.
- *Card findings* (each names its evidence):
  - *Most informative shared finding:* the observed term t with the highest best-match IC (ties: higher IC(t), then lowest id); u = the disease term attaining it (ties: lowest id); its MICA; u's evidence row.
  - *Strongest mismatch:* `contradiction` when an absent term e is annotated to the disease as e or a descendant of e: highest IC(e), then lowest e, then lowest u; e's feature and u's row. Else `unexplained`: among the observed terms whose best-match IC is below their own IC(t), the one with the lowest best-match IC (ties: lowest id; u and MICA as for the shared finding; amended after review: the first text picked the lowest match first and could call an inexact card `none`). Else `none` (`every_observed_finding_matched_exactly`).
  - *Unassessed discriminator:* among the disease's terms u that the profile did not assess (no matched observed term at or below u; no matched absent term at or above u), the one in the closures of the fewest **other cards'** diseases, then highest IC(u), then lowest id; its row and that count. Else `none` (`every_annotated_finding_assessed`).
- *Mapping (D5):* OMIM → MONDO from the pinned Every Cure disease list's `crossreferences` (rows not `deleted`): `status` `one` (8,204 of 8,463 universe diseases), `none` (259) or `many` (none today), MONDO ids sorted.
- *Donor drugs (D4):* for a `one` mapping, 007d's treatment-overlap result for that MONDO id (`treatment_overlap(…, top_k=0)`): its `group` and its `controls`, i.e. the MATRIX snapshot known positives of the PrimeKG group, each with `known_for_mondo_ids`. `status` `known` (≥ 1 control), `no_known_drug`, `no_mapping` or `ambiguous_mapping`; the first 20 controls in drug id order, with `n_total`. Only `drug_ec_id`, `drug_name` and `known_for_mondo_ids` are copied: no score, rank or percentile of any source. 1,111 of 8,204 mapped universe diseases have a known drug in their group.
- *Reported genetic evidence:* read from the packet's `interpretations` after the rank is computed: gene symbol, HGNC id, HGVS expressions, allelic state, ACMG class and the source's interpretation status, labelled `reported`, `used_in_rank: false`. Never the interpretation's disease.

**Wire result, version 1** (`json.dumps(result, sort_keys=True, indent=2, ensure_ascii=False) + "\n"`, UTF-8; one file per mode):
```
{ schema_version: 1, kind: "profile_comparison", mode: "universe_full" | "family_withheld",
  profile: { profile_id, protocol: { id, version, manifest_hash }, partition: "development",
             subject: { sex?, timeAtLastEncounter? },                       // the view's leaves, as given
             findings: [Finding],                                           // matched, in view order
             unmatched: [{ index, hpo_id: str | null, excluded, reason }],
             conflicts: [{ observed_index, absent_index }],
             not_assessed_systems: [{ hpo_id, term }] },                    // id order
  reported_genetics: { label: "reported", used_in_rank: false,
             variants: [{ gene_symbol, hgnc_id, expressions: [{ syntax, value }], allelic_state: { id, label } | null,
                          acmg_class: str | null, interpretation_status: str | null }] },
  universe: { n_diseases, n_rows, n_withheld, dropped_rows: { not_omim, not_aspect_p, not_qualifier, zero_frequency } },
  pins: { inputs: [{ name, version, pin: { kind, value }, first_available, licence }],   // spec v2 inputs read: hpo_ontology, hpo_annotations,
                                                    // phenopacket_store, every_cure_disease_list, every_cure_drug_list, matrix_scores, primekg_nodes
          matcher: [{ path, sha256 }] },            // profile_match.py, profile_record.py
  settings: { similarity: "resnik_bma_symmetric_observed_only", ic_basis: "annotation_universe_diseases",
              mica_tie_break: "more_ancestors_then_lowest_id", score_decimals: 9, tie_break: "score_desc_then_omim_id_asc",
              identity_rule: "never_named_by_matcher", cards_max: 10, features_max: 300, donor_drugs_max: 20, borrowed_max: 5 },
  outcome: "analogues" | "abstain", abstain_reason: null | "no_matched_observed_finding", n_ranked,
  cards: [{ rank, rank_lo, rank_hi,
            disease: { label: "curated", omim_id, name },
            mapping: { label: "curated", status: "one" | "none" | "many", mondo: [{ mondo_id, name }] },
            resemblance: { label: "computed", score, profile_to_disease, disease_to_profile },
            shared: { finding: Finding, annotation: Annotation, mica: Mica },
            mismatch: { kind: "contradiction", finding: Finding, annotation: Annotation }
                    | { kind: "unexplained", finding: Finding, annotation: Annotation, mica: Mica }
                    | { kind: "none", reason: "every_observed_finding_matched_exactly" },
            discriminator: { kind: "unassessed", annotation: Annotation, ic, n_other_cards_with }
                         | { kind: "none", reason: "every_annotated_finding_assessed" },
            donor_drugs: { label: "curated", status, group: { group_id, basis, member_mondo_ids } | null, n_total,
                           drugs: [{ drug_ec_id, drug_name, known_for_mondo_ids }] } }],
  licences: [{ source, licence, notice }] }
Finding    = { label: "observed", index, hpo_id, term, excluded, ic, onset? }      // index into the view's phenotypicFeatures
Annotation = { label: "curated", source: "hpo_annotations", database_id, disease_name, hpo_id, term,
               reference, evidence, frequency, onset }                            // verbatim row fields; "" where empty
Mica       = { label: "computed", hpo_id, term, ic }
```

**Python interface** (shared by the build agents):
```py
# stage1.profile_match: pure, no files, network or DuckDB
FEATURES_MAX = 300; CARDS_MAX = 10; DONOR_DRUGS_MAX = 20; BORROWED_MAX = 5; SCORE_DECIMALS = 9
ONTOLOGY_TERMS_MAX = 50_000; UNIVERSE_DISEASES_MAX = 20_000; UNIVERSE_ROWS_MAX = 500_000; DISEASE_TERMS_MAX = 1_000
SETTINGS: dict                                   # the wire `settings`
class ProfileError(ValueError): kind             # "over_cap" | "invalid": outside data
class InvariantError(Exception)                  # our own output broke a rule (raised, never `assert`)
load_ontology(obographs: dict) -> Ontology       # the hp.json object
load_universe(lines: Iterable[str], ontology: Ontology) -> Universe   # phenotype.hpoa lines, "#" and header lines skipped
withhold(universe: Universe, disease_ids: Iterable[str]) -> Universe  # n_withheld = how many were present
compare(view: dict, ontology: Ontology, universe: Universe, *, cards_max: int) -> dict
    # the wire's profile.{subject, findings, unmatched, conflicts, not_assessed_systems}, universe, outcome,
    # abstain_reason, n_ranked, and cards without mapping and donor_drugs
map_omim(rows: Iterable[tuple[str, str | None, str | None, bool | None]]) -> dict[str, list[tuple[str, str]]]
    # (id, name, crossreferences "; "-separated, deleted) -> OMIM id -> sorted [(mondo_id, name)]
card_extras(omim_id: str, *, mapping: dict, donors: dict[str, dict]) -> dict   # {"mapping", "donor_drugs"}; donors: MONDO id -> 007d result dict
# stage1.profile_record: protocol, zip member, mask, mapping, donors, pins, leak checks, write
RECORD_BYTES_MAX = 256 * 1024; MODES = ("universe_full", "family_withheld")
record(case_id: str, *, mode: str, protocol_version: int) -> dict             # the wire result
check_matcher_input(view: dict, answer: dict, *, case_id: str, study_ids: list[str]) -> None
check_explanation(result: dict, answer: dict, *, case_id: str, study_ids: list[str], withheld: dict[str, str]) -> None   # withheld: id -> name
to_json(result: dict) -> str                     # the wire bytes; ProfileError("over_cap") above RECORD_BYTES_MAX
main(argv: list[str] | None = None) -> int       # record --case <id> --mode <mode> --protocol-version 2 --out <path>
```

**Decision (TypeScript, `lib/profile-comparison.ts`):**
```ts
PROFILE_BORROWED_MAX = 5
parseProfileComparison(value: unknown): ProfileComparison   // strict zod (satisfies the types) + re-check; ProfileComparisonError("bad_fixture: <rule>")
decide(comparison, choice: { kind: "confirm_identity"; rank: number } | { kind: "use_as_analogue"; rank: number; borrow: string[] }
                          | { kind: "none_fits" }): ProfileDecision
// ProfileDecision =
//   { kind: "confirm_identity", profile_id, omim_id, mondo_id }                     // card mapping "one" only
// | { kind: "use_as_analogue", profile_id, donor: { omim_id, mondo_id: string | null, group_id: string | null }, borrowed: BorrowedDrug[] }
// | { kind: "none_fits", profile_id, borrowed: [] }
// BorrowedDrug = { label: "borrowed", basis: "matrix_snapshot_known_positive", drug_ec_id, drug_name, known_for_mondo_ids, donor_omim_id }
// ProfileDecisionError { kind: "no_such_card" | "mapping_not_one" | "not_borrowable" | "over_cap" | "duplicate" }
nameRequest(decision: confirm_identity, options: { variant: "transformed" | "raw"; topK: number; matrixOnly: boolean }): CandidateRequest
// = { query: mondo_id, variant, topK, matrixOnly }: exactly the request for typing that MONDO id; no defaults
```

**Details fixed before the build** (so the code and the independent tests meet):
- Python messages start with a code: `ProfileError(kind, message)` with `kind` `over_cap` or `invalid`; `InvariantError` messages start `mask_input:`, `mask_output:`, `family_withheld:`, `annotation_disease:`, `rank_order:`, `rank_span:` or `finding_kind:`. Guards from `gate_b_protocol` raise its `ProtocolError` unchanged.
- TypeScript: `ProfileComparisonError.message` is `bad_fixture: <rule>: <detail>`, `<rule>` one of `schema`, `rank_order` (ranks are not 1…n, or not score descending then OMIM id), `rank_span` (`rank_lo ≤ rank ≤ rank_hi` broken, or equal scores with different spans), `finding_index` (a `Finding` differs from the profile finding at its index), `finding_kind` (a shared or unexplained finding absent, a contradiction's present), `annotation_disease`, `mapping_status`, `donor_status`, `outcome` (`abstain` with cards or a reason mismatch, `analogues` with none), `settings` (any value other than the contract's). `ProfileDecisionError` has `.kind`; `none_fits` given drugs is `not_borrowable`; a `use_as_analogue` donor has `mondo_id` from a `one` mapping else null and `group_id` from `donor_drugs.group` else null.
- The recorded files are `heisenberg/lib/recorded/profile-comparison.49cd7222fdb10536.universe_full.json` and `….family_withheld.json` (profile id from 013p's mask at protocol v2). `record` reads the pinned files at their spec v2 locations (`gate_b/raw/…`, `data/raw/…`, `data/db/matrix.duckdb`); `pins.matcher` paths are relative to the repository root.
- The page offers the name-path request with explicit options `variant: "transformed"`, `topK: 100`, `matrixOnly: false`, shown, not sent (no route calls the service yet). The acknowledgement is the HPO licence's own sentence with version 2026-09-01, plus each `licences` notice.

- Lane: science/security. Models: Opus implementer, Opus independent test author (never reads the implementation), two Opus reviewers (user override of Fable, 2026-12-09); Haiku only for mechanical chores.
- Limits and budgets: one case; features ≤ 300 (development maximum 187), else `over_cap`, never truncated; ontology ≤ 50,000 terms (20,482), universe ≤ 20,000 diseases (8,463), ≤ 500,000 rows (149,069), ≤ 1,000 terms per disease (227), each checked at load; 10 cards; ≤ 20 donor drugs listed per card; ≤ 5 borrowed per decision (Gate B's borrowed-drug slots); recorded file ≤ 256 KiB. Estimate per run: ontology and annotations ≈ 3 s, scoring 8,463 diseases ≈ 3 s, sources and MATRIX knowledge ≈ 5 s, ≤ 10 treatment-overlap calls < 1 s; under 30 s and 1.5 GB (measured at build). DuckDB through 007d's `configure_duckdb` (1 GB, 2 threads) and `load_knowledge_bounded` (30 s). No network: each input's sha256 or revision is checked against spec v2's pin and its date through `Protocol.require_inputs`.
- Invariants (Python raises `InvariantError` before writing; TypeScript re-checks after reading, `bad_fixture`):
  - Matcher input: the view only; `check_matcher_input` (`mask_leaks` empty) runs before `compare`; in `family_withheld` no withheld id is in the universe handed to `compare`.
  - Explanation output: `check_explanation` runs `mask_leaks` over the result with `reported_genetics` removed and, in each card, `disease`, `mapping` and the `database_id` and `disease_name` of its annotations removed, after checking each annotation's `database_id` is the card's own `omim_id` (a card may name the true disease only as its own source disease); an annotation `reference` equal to the card's own `omim_id` is exempt too (OMIM-curated rows cite their entry). In `family_withheld`, no withheld OMIM id and no MONDO id the pinned disease list maps from one appears in any string outside `reported_genetics`, and no name of a withheld disease (every annotation name and the diagnosis label) appears there as a whole token, case-insensitive (amended after review: the first rule compared only card names, by equality). `reported_genetics` holds no `OMIM:` or `MONDO:` string.
  - Cards: ranks are positions, spans cover equal scores, order follows the rule; the shared and unexplained findings are observed, a contradiction's finding is absent; every `Finding` matches the profile finding at its index (id, term, excluded); every annotation's `database_id` is the card's disease; mapping `one` has exactly one MONDO id, `none` zero, `many` two or more; donor `status` agrees with the mapping and `n_total`, and a mapped card's MONDO id is a member of its donor group; `drugs` ≤ 20 and ≤ `n_total`.
  - No `score`, `rank`, `percentile` or any key the schema does not name under `donor_drugs` or a decision (strict schemas); a borrowed drug is on its card; every decision keeps the profile id.
- Failure cases (each is a test):
  1. The hand-built world `tests/fixtures/profile_tiny/` (committed with this contract): every IC, both directions, score, rank, span and card field equals the hand computation in its `expected.*.json`.
  2. Ambiguity: three diseases with equal scores share span 2–4 in id order; `cards_max` 2 cuts inside the tie (`rank_hi` 4); an OMIM id with no MONDO mapping (`no_mapping`) and one with two (`ambiguous_mapping`): `confirm_identity` refused (`mapping_not_one`), both still shown.
  3. Held-out family: `family_withheld` removes the family's diseases from cards and IC; `outcome` stays `analogues` and names no identity; no withheld id or name anywhere outside `reported_genetics`; on the hand-built world and the real case.
  4. Absent → unassessed: removing an absent finding from the view removes its contradiction from every card, leaves every score and the order unchanged, and makes it a discriminator where it is the best one.
  5. Donor-rank leakage: a recorded file or decision with a `score`, `rank` or `percentile` key under donor drugs or borrowed refused; a borrowed drug not on the card, a sixth, a duplicate, or any drug with `none_fits` refused; an analogue keeps the profile id and the donor id; `nameRequest` of a confirmed card equals the request for typing its MONDO id.
  6. Masking at matcher input: a view with the diagnosis label, the cohort, a PMID or the case id put back refused before `compare` runs.
  7. Masking at explanation output: a card carrying the cohort or a PMID outside the exempt fields, an annotation naming another disease, or a `family_withheld` result naming the withheld disease anywhere, refused before writing.
  8. Purpose guard: a calibration or held-out case id refused before the zip is opened.
  9. Unmatched terms: no id, unknown, obsolete and non-phenotype ids listed with their reason and not scored; a conflict listed; a view with no matched observed finding → `abstain`, no cards.
  10. Caps: 301 features, an ontology, universe or disease over its cap, a recorded file over 256 KiB → `over_cap`.
  11. Replay: both recorded files rebuilt from the pinned files with sockets blocked are byte-identical (skipped without the downloads); a pinned file one byte off refused.
  12. TypeScript: the hand-built and both recorded files parse; each read-side rule is tripped alone by one break, its message asserted.
- Placement: Python `stage1/profile_match.py` and `stage1/profile_record.py` (new); tests `tests/test_profile_match.py`, `tests/test_profile_record.py` (real-data tests skipped without the downloads); hand-built world `tests/fixtures/profile_tiny/`. TypeScript `lib/profile-comparison.ts`, `tests/profile-comparison.test.ts` (hand-built wire file `tests/fixtures/profile-comparison.tiny.json`), page `app/(chat-app)/research-center/profiles/page.tsx` and client component `components/profile-comparison.tsx` (D7: the cards, the three choices, the selected path labelled observed / computed / curated / borrowed, the HPO acknowledgement). Seam: the recorded files `heisenberg/lib/recorded/profile-comparison.<profile_id>.<mode>.json`, parsed by the TypeScript tests and the page and rebuilt byte for byte by the Python replay test. Imported, never edited: `gate_b_protocol`, `treatment_overlap`, `candidates`, `crosswalk`; `CandidateRequest` from `lib/candidate-service.ts`.
- Explicit options: case id, mode and protocol version are required CLI arguments; `cards_max` is a required keyword of `compare` (the CLI passes `CARDS_MAX`); every setting is a constant echoed in `settings`; `nameRequest` takes variant, `topK` and `matrixOnly` with no defaults; DuckDB settings at the call site; files opened with `encoding="utf-8"`.
- Dropped data: unmatched profile terms with reasons; annotation rows outside the universe by reason; withheld diseases counted, never listed; diseases past the cards (`n_ranked`); donor drugs past 20 (`n_total`); unmapped or ambiguous OMIM ids (`mapping.status`); the withheld view categories are 013p's, recorded in the protocol.
- Formal check: none. Independent hand-computed, masking and replay tests.
- Gate B consequences, stated now: with D2 the 007c matcher ranks exactly as the baseline arm, so P1 for it is zero by construction and Gate B can only retain the simpler arm; a different matcher is a new contract frozen on development. With D3, P2 cannot fail for the machine (above).

**Decisions (user, 2026-12-09), all as proposed.** D1 the seeded case `PMID_27977582_male_child`. D2 the rank is the Gate B baseline verbatim; absent findings only as card contradictions. D3 the matcher never names an identity. D4 donor drugs are MATRIX snapshot known positives of the donor's PrimeKG group (007d's controls). D5 OMIM → MONDO from the pinned Every Cure disease list. D6 the decision is not persisted: no migration 0010 (009 or 010c persist it). D7 one protected page rendering both recorded files. D8 the recorded files are committed with HPO term names and annotation rows verbatim and unaltered, the HPO version and acknowledgement shown (the HPO licence forbids alteration, not redistribution); the masked view and variant panel with Phenopacket Store's BSD-3-Clause notice (© 2022 Monarch Initiative); Every Cure disease names with CC BY 4.0 attribution; MATRIX known positives as "research use, no licence stated" (as 007a). The genetics panel shows the source's interpretation status too, labelled reported.

**Gate and demo.** Gates once at the join (delivery §4, both rows, plus `benchmark_audit` at 0 violations and `gate_b_freeze verify --version 2` still passing); the page checked in a real browser. Demo: confirming the mapped diagnosis gives the same candidate table as entering its MONDO id (both through the existing name path); choosing an analogue keeps the donor id; choosing none borrows no drugs; the family withheld gives plausible analogues and no identity; an absent finding made unassessed loses its contradiction; both recorded files replayed from the pinned files with no network. Two reviewers (correctness and masking; science: phenotype semantics, leakage, wording); the user signs off on the science.

### 007d

**Serve known-treatment overlap as a separate product retrieval source.** Requires 007a. For an exact disease, compare its pinned known-drug set with each eligible donor set using Jaccard; sum donor similarities for each candidate carried by those donors. Return a separate source rank, native population, donor contributions and common eligible coverage, not a fused score, phenotype match or independent confirmation. Keep known uses as controls.

**Contract (approved 2026-12-09; wire v1 amended after review, S1–S3).** For one disease that resolves exactly, rank drugs by **known-treatment overlap**: Jaccard of the disease's known-drug set (pinned MATRIX snapshot) with each donor's, summed over the donors that carry each drug. This is Gate A's comparator (`baselines.similar_disease_scores`) served to the product as its **own** source: its own rank and native population, the donor contributions behind every score, and how much of the common eligible pool it covers. Not a fused score, not a phenotype match, not an independent confirmation (its knowledge is MATRIX's own labels and flags). Known uses are returned as controls, never as candidates. No known drugs means `no_evidence` (no disease-specific signal) with no rows and no scores, never a row of zeros. Frozen files are imported, never edited.

**Definitions** (all from `stage1.baselines`, imported: `load_knowledge`, `live_drugs`, `group_id`, `group_similarity`, `similar_disease_scores`, `SCORE_DECIMALS`):
- *Snapshot:* MATRIX `d6b121bf…` (uploaded 2026-07-01T10:24:15Z, an upper bound on what it knows; its graph cutoff is unconfirmed), the Every Cure drug and disease list revisions, PrimeKG `node.csv` (for grouping). Knowledge = known positives in that snapshot (16,366 training labels + 2,958 flagged rows = 19,324 pairs on live drugs; 8,680 pairs on drugs that are not live are dropped and counted). No other source of known pairs exists in the computation; the request carries none.
- *Unit (D2):* the disease's PrimeKG node when it has one, else its MONDO id (`group_id`), as the comparator does. Self set = the group's known drugs. The same rule gives donor groups, but MATRIX targets are not all MONDO ids: a donor is a PrimeKG node, a MONDO id, or a target from another vocabulary (UMLS, HP, DOID, NCIT, EFO, OMIM, Orphanet: 1,225 of 3,431 groups), kept as donors because the comparator keeps them (S3). Each donor carries its `basis`; its `name` is null when neither PrimeKG nor the pinned disease list names it.
- *Donors (D4):* every other group sharing ≥ 1 known drug with the self set; Jaccard = `n_shared / (n_self + n_donor − n_shared)`, no threshold. Excluded: the self group only (on a merged node that covers its siblings).
- *Native universe (D3):* live curated drugs (`live_drugs`, 1,926) minus the controls. A drug no donor carries is *unsupported*: counted, never returned, never given a score. A MATRIX trained negative (a label row with `is_known_positive` false for any group member, matched by the drug's CURIE) is not a known use, so it stays in the universe and is ranked, but its row names the members it was trained negative for (`trained_negative_for`) and `population.n_trained_negative` counts them (S1; the project rule "a trained negative stays visible with its label").
- *Controls (D5):* the self set, returned in full (≤ 76 in this snapshot), each with the group members MATRIX knows it for (`known_for_mondo_ids`, from the same labels and flags as the knowledge, per member; their union is the self set) (S2). PrimeKG indications are not consulted; the result says so (`controls_basis`).
- *Common eligible pool:* the comparator's pool, `ranking_pool` (eligible drugs MATRIX scores for this exact MONDO id and does not flag known). Reported as counts: in pool, supported, unsupported, controls.
- *Score and ties:* `round(fsum(Jaccard of carrying donors), 9)`. Order: score descending, then `drug_ec_id` ascending (string order); `rank` is that position; `rank_lo`–`rank_hi` is the tie's span over all supported drugs. `top_k` cuts by `rank`, so a cut inside a tie returns the lowest ids and `rank_hi` shows the tie continues (D6).

**Wire result, version 1** (snake_case, `json.loads(to_json(result))`):
```
{ schema_version: 1, source: "treatment_overlap", query,
  status: "ok" | "choose" | "unresolved" | "no_evidence",
  reason: null | "no_known_drug_for_the_disease" | "no_similar_disease" | "no_similar_disease_knows_another_drug",
  disease: DiseaseMatch | null, choices: DiseaseMatch[],
  group: { group_id, basis: "primekg_node" | "mondo_id", member_mondo_ids } | null,
  snapshot: { matrix_revision, matrix_last_modified, drug_list_revision, disease_list_revision, nodes_sha256 },
  settings: { top_k, top_k_max: 100, score_decimals: 9, similarity: "jaccard", donor_exclusions: ["self_group"],
              tie_break: "score_desc_then_drug_ec_id_asc", controls_basis: "matrix_snapshot_known_positives" },
  knowledge: { n_pairs, n_from_labels, n_from_flags, n_dropped_not_live },
  population: { n_live, n_controls, n_universe, n_supported, n_unsupported, n_returned, n_trained_negative },   // native
  common_pool: { n_pool, n_supported, n_unsupported, n_controls },
  n_donors,
  donors: [{ group_id, basis: "primekg_node" | "mondo_id" | "other_vocabulary", name, n_known, n_shared, jaccard }],
                                                            // donors behind returned rows; jaccard desc, then group_id
  rows: [{ drug_ec_id, drug_name, drug_curie, drugbank_id, score, rank, rank_lo, rank_hi, tied,
           in_common_pool, trained_negative_for, donor_group_ids }],   // donor_group_ids in donors' order; MONDO lists sorted
  controls: [{ drug_ec_id, drug_name, drug_curie, drugbank_id, known_for_mondo_ids }] }   // drug_ec_id order
```
`choose`/`unresolved`: no group, no rows, no controls, counts null. `no_evidence`: group, counts and controls set; `donors` and `rows` empty. The reason words for the first two cases are the comparator's own.

**Seam (D1).** A separate job kind on the existing service: `POST /submit/treatment-overlap {query, top_k}` (strict pydantic, `top_k` required, 0–100); `GET /status/{id}` gains `kind: "candidates" | "treatment_overlap"`. The TypeScript adapter gets `submitTreatmentOverlapJob` and `pollTreatmentOverlapJob`, which refuses a job of the other kind and parses the result with a strict zod schema (`satisfies` the new types) plus an arithmetic re-check (pair check across the seam). `CombinedResult`, 007a's manifest v1 and its strict schemas are **unchanged**: the new result is not a field of the candidate table, so every saved v1 record opens as before and a treatment-overlap result given to `saveRecordedCandidate` is refused `invalid`. Nothing is persisted in 007d; no migration (008a may take 0009). A later PR that stores this result adds its own versioned record.

**Hand-built fixture** (`services/stage1/tests/fixtures/treatment_overlap_tiny.json`, committed with this contract; used by the Python and TypeScript tests). Target group `T` (one MONDO id, no PrimeKG node) knows D1, D2, D3. Donors: A {D1, D2, D4} → 2/4 = 0.5; B {D3, D4, D5} → 1/5 = 0.2; C {D1, D6} → 1/4 = 0.25; E {D2, D7} → 1/4 = 0.25. F {D8} shares nothing: not a donor. D9 is live and known nowhere; D10 is not live and its pair with A is dropped (counted). Expected: D4 0.7 (A + B) rank 1; D6 and D7 0.25, span 2–3, shown D6 then D7; D5 0.2 rank 4; D8 and D9 unsupported (universe 6, supported 4); controls D1–D3; with `top_k` 2 the cut falls inside the tie (D4, D6 returned; D6 `rank_hi` 3).

- Lane: science/security. Models: Opus implementer, Opus independent test author (never reads the implementation), two Opus reviewers (user override, 2026-12-09). Haiku only for mechanical chores.
- Limits and budgets (measured on this machine, RA): per job open sources 3.2 s + knowledge 1.7 s + scoring < 0.1 s ≈ 5 s; peak RSS 0.7 GB; one job at a time (the service's single worker, `MAX_QUEUED` 50). Our DuckDB connection is set explicitly: `memory_limit` 1 GB, `threads` 2; the knowledge query is interrupted after `KNOWLEDGE_QUERY_S_MAX` = 30 s (failed job, reason recorded). `top_k` ≤ 100 (Deep's 100 eligible candidates). Every returned row carries its complete donor list (RA: up to 193); the JSON is ≤ `RESULT_BYTES_MAX` = 512 KiB (RA at 100: ≈ 160 KB), else the job fails with `OverCapError`, never truncated. No GPU, network, LLM or paid call.
- Invariants, asserted in Python before returning (`InvariantError`, since the service may run under `-O`) and re-checked by the adapter after reading (`bad_response`): the self group is never a donor; each donor's `jaccard` equals its formula, in (0, 1], `n_shared` ≥ 1; each row's score equals the rounded sum of its donors' Jaccard **and** `similar_disease_scores` for that drug (the comparator, a second code path); no control and no non-live drug is a row; rows follow the order, ranks are positions, spans cover equal scores; `n_supported + n_unsupported = n_universe`, `n_universe + n_controls = n_live` (controls are live by construction), `n_returned = min(top_k, n_supported)`; `no_evidence` has no rows and no donors; `kind` and `source` match the poller.
- Failure cases (each is a test): the hand-built fixture, every number above; agreement with `similar_disease_scores` for every universe drug (fixture, and RA on the real snapshot, skipped without data); a merged node whose siblings' drugs are controls and which never donates to itself; no known drugs (`no_evidence`, `no_known_drug_for_the_disease`, no rows, no 0); known drugs but no donor (`no_similar_disease`); donors that share only controls (`no_similar_disease_knows_another_drug`); ties: two donor sets with equal sums, a sum that differs in the last bits (0.1 + 0.2 vs 0.3), a `top_k` cut inside a tie; missing mapping: an ambiguous name (`choose`), an unknown name (`unresolved`), a disease with no PrimeKG node (`basis: mondo_id`), a disease absent from the knowledge (`no_evidence`); out-of-snapshot association: a known pair on a non-live drug is dropped and counted, never a donor link; the request refuses any extra field (no way to inject known drugs); one label added to a copy of the hand world changes the result; replay: the real snapshot recomputes the recorded RA fixture exactly; caps: `top_k` −1, 101, `"5"`, `true` or missing → 422 and no job; a result over 512 KiB fails with `OverCapError`; a trained negative is ranked and names the members it was trained negative for, and is counted; a sibling-only control on a merged node lists only that sibling in `known_for_mondo_ids`; a donor from another vocabulary has `basis: other_vocabulary` and a null name; the adapter refuses a `group` that disagrees with the disease (basis, members, id); a DuckDB interrupt fails the job with its reason; seam: polling one kind's job with the other poller is refused; the adapter refuses an unknown field, a score off by 1e-6, a Jaccard that does not match its counts, rows out of order, a wrong span, counts that do not add up (each a test that breaks only that field); 007a: a v1 record still opens and the overlap result is refused by `saveRecordedCandidate`.
- Placement: Python `stage1/treatment_overlap.py` (new; `rank_by_overlap(known, target_group, live, common_pool, *, top_k)` pure, `treatment_overlap(sources, known, query, *, top_k, nodes_sha256, matrix_last_modified, live=None)`, `to_json`; the full interface the build agents shared is in Implementation Notes), tests `tests/test_treatment_overlap*.py` (the real-data file skipped without data), `serve.py` (route and `kind`). TypeScript `lib/candidate-types.ts` (types), `lib/candidate-service.ts` (submit, poll, schema, re-check), `tests/treatment-overlap.test.ts`. Recorded real fixture `heisenberg/tests/fixtures/treatment-overlap-ra.recorded.json` (RA, `top_k` 10, from the service; full-result sha256 and bytes inside; licence note: MATRIX research use, no licence stated; Every Cure lists CC BY 4.0 with attribution). No change to `baselines`, `benchmark_*`, `cohort`, `config/`, Gate A, `db-schema.ts` or migrations.
- Explicit options: `query` and `top_k` are required request fields; every setting that changes a result is a named constant echoed in `settings`; DuckDB memory, threads and the query interrupt are set at the call site.
- Dropped data: pairs on non-live drugs (`n_dropped_not_live`), unsupported drugs (`n_unsupported`), rows past `top_k` (`n_supported − n_returned`), donors behind no returned row (`n_donors − len(donors)`), non-live drugs (`n_live` against the drug list), PrimeKG indications (not consulted, `controls_basis`). Nothing is left out without a count or a stated basis.
- Formal check: none. Independent arithmetic, coverage and snapshot-replay tests; `uv run python -m stage1.benchmark_audit` stays at 0 violations.

**Decisions (user, 2026-12-09), all as proposed.** D1: a separate job kind and result type; `CombinedResult` and 007a's manifest v1 unchanged; nothing persisted and no migration in 007d. D2: the self set is the PrimeKG group, as the comparator. D3: the native universe is every live curated drug minus the controls, with common-pool coverage as counts. D4: donors exclude the self group only, no Jaccard threshold. D5: controls are the snapshot's known positives for the group; PrimeKG indications are not consulted (stated in the result; roadmap §9.5 checkbox to add them). D6: `top_k` required, 0–100; a cut inside a tie keeps the lowest ids and `rank_hi` shows the tie continues. After review (user, 2026-12-09), wire v1 amended before any release: S1 trained negatives stay ranked but each row names the members it was trained negative for, with a count; S2 each control names the members it is known for; S3 donors from other vocabularies stay (the comparator keeps them) and each donor carries its `basis`.

**Gate and demo.** Gates once at the join (delivery §4, both rows, plus the audit). Demo: the hand-built fixture's contributions against the hand computation; RA from the pinned snapshot (donors, top rows with their contributions, native and common coverage); the `no_evidence` case; a tie and how it is broken. Two reviewers (correctness and seam; science: score semantics and leakage); the user signs off on the demo.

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
- **007d (branch `feat/007d-serve-treatment-overlap`, from `feat/new-agent` at `7c1db24`; commits `9061474` contract and hand-built fixture, `01c7f74` code, tests and recorded fixture).** Python and the TypeScript adapter; no route, UI, migration or frozen file changed. Opus built, tested and reviewed it; the tests were written without reading the code.
  - Interface the build agents shared (beyond the wire result above): `stage1/treatment_overlap.py` exports `rank_by_overlap` (pure: `known`, `target_group`, `live`, `common_pool`, `top_k`), `treatment_overlap` (resolve, group, pool, per-member labels), `to_json` (raises `OverCapError` over 512 KiB), `configure_duckdb`, `load_knowledge_bounded` (`threading.Timer` + `con.interrupt()` → `QueryTimeoutError`) and `InvariantError`. `serve.py`: `TreatmentOverlapRequest` (strict, `top_k` required), `run_overlap_local`, `CandidateJobs(runner, overlap_runner)`, `POST /submit/treatment-overlap`, `kind` in every status reply. `lib/candidate-service.ts`: `submitTreatmentOverlapJob`, `pollTreatmentOverlapJob`, `parseTreatmentOverlapResult` (strict zod plus the re-check; `bad_response`); `pollCandidateJob` refuses a present `kind` other than `candidates`.
  - Scores come from frozen `baselines` (`group_similarity`; `similar_disease_scores` as the second path). The per-member labels and flags are read with one bounded query each (`target IN (members)`, at most `GROUP_MEMBERS_MAX` = 128; the largest node has 87), and their union must equal the group's known drugs in `Knowledge`.
  - Choices the contract left open: a duplicate pool id or a non-integer `top_k` is `ValueError`; the pure core's dataclasses carry no labels, so the wrapper adds `trained_negative_for`, `n_trained_negative`, `known_for_mondo_ids` and donor `basis`; a donor named only from PrimeKG (`primekg_node`) or the disease list (`mondo_id`); `member_mondo_ids` keep PrimeKG's node order (equal to the node id's order for all 17,080 nodes).
  - Measured (RA, warm): about 1.6 s submit to done at `top_k` 10 or 100; 146,627 bytes at 100; the largest group in the snapshot is about 173 KB at 100, under the 512 KiB cap.
- **007c (branch `feat/007c-profile-analogue-card`, from `feat/new-agent` at `a7e7801`; commits `d2790fe` and `983ccce` contract and hand-built world, `2c254b6` code, tests and recorded files).** Python, one TypeScript adapter and one page; no route that writes, no migration, no frozen file changed. Opus built, tested and reviewed it; the tests were written without reading the code.
  - `stage1/profile_match.py` is pure (loaders, `compare`, `map_omim`, `card_extras`, `check_cards`); `stage1/profile_record.py` reads one development case through `load_protocol`, checks every input's sha256 against spec v2, masks with `mask_phenopacket`, and runs `check_cards` and `check_explanation` before writing. `lib/profile-comparison.ts` parses the recorded file strictly and re-checks every rule a schema cannot state; `decide` and `nameRequest` turn a choice into a decision. `/research-center/profiles` replays the two recorded files; it calls no service and stores nothing.
  - Choices the contract left open, now written into it: a disease's name is its first row's (only OMIM:168500 has two); an annotation `reference` may name the card's own OMIM id; "unexplained" is the lowest best match among findings matched below their own IC; family_withheld scans withheld OMIM ids, their mapped MONDO ids and every name as whole tokens; the donor group must contain the card's mapped MONDO id.
  - Real case `PMID_27977582_male_child` (profile `49cd7222fdb10536`, Larsen syndrome): universe_full ranks the diagnosis #1 (3.520193441) of 8,463; family_withheld ranks 8,462 with #1 Cervical vertebral dysplasia (OMIM:118005) and no withheld id or name outside reported genetics. All ten cards in both modes have `no_known_drug`, so the borrowing path runs only on the hand-built world.
  - Measured: warm 7–18 s per mode, cold 45.5 s (above the contract's "under 30 s" estimate), peak RSS about 0.7–0.83 GB; each recorded file about 44 KB, under the 256 KiB cap.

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
- **007d:** 70 Python tests (`tests/test_treatment_overlap.py`, `_serve.py`, `_real.py`; the real-data file skips without the pinned data) and 90 TypeScript tests (`tests/treatment-overlap.test.ts`). Every contract failure case is a test; each TypeScript break changes one field and first checks the unbroken result passes. The real-data tests replay the recorded RA result exactly, compare every score with `similar_disease_scores`, and read trained negatives and per-member controls straight from the MATRIX tables.
  - Gates at `01c7f74`: `ruff check` clean; `pytest` 595 passed, 1 skipped; `benchmark_audit` 0 violations on 8 checks; `pnpm lint` 0; `next typegen` + `tsc` 0; `pnpm test` 886/886. No migration.
  - Demo (user sign-off 2026-12-09): the hand-built fixture's Jaccards and sums equal the hand fractions (D4 = 1/2 + 1/5 = 0.7; D6 and D7 1/4, span 2–3); RA (node `8383`): 57 controls, 790 donors, 1,127 of 1,869 supported, 21 trained negatives, common pool 1,096 of 1,667 supported; #1 Prednisolone 14.134490735 from 193 donors; #4 Cyclophosphamide 3.193780637, `trained_negative_for: ["MONDO:0008383"]`; idiopathic pulmonary fibrosis `no_evidence` (`no_known_drug_for_the_disease`, no rows, no zeros); Rett syndrome `no_evidence` (`no_similar_disease`); Desoximetasone, Halcinonide and Prednicarbate tie at 1.26716567, span 21–23, shown in drug id order.
- **Not covered (007d):** DuckDB spilling under the 1 GB limit (no `temp_directory` set; no spill seen); a remote service; the adapter cannot re-check the spans of rows past `top_k` (only Python sees every supported drug).
- **007c:** 114 Python tests (`tests/test_profile_match.py`, `tests/test_profile_record.py`; the real-case tests skip without the pinned downloads) and 61 TypeScript tests (`tests/profile-comparison.test.ts`). Every contract failure case is a test; the hand-built world equals its hand computation in both modes; both recorded files replay byte for byte with sockets blocked; each check-breaking test asserts its message prefix.
  - Gates at `2c254b6`: `ruff check` and `ruff format --check` clean; `pytest` 1248 passed, 4 skipped; `benchmark_audit` 0 violations on 8 checks; `gate_b_freeze verify --version 2` ok; `pnpm lint` 0; `next typegen` + `tsc` 0; `pnpm test` 1059/1059. The page was checked signed in, in Chromium.
  - Demo (user sign-off 2026-12-09): confirming card #1 gives OMIM:150250 → MONDO:0007875, and the body `submitCandidateJob` posts is equal to typing MONDO:0007875; `serve.run_local` returns the same table for both (Larsen syndrome, 100 candidates). Using family_withheld #2 as analogue keeps donor OMIM:108721 / MONDO:0007168 / group `7168_7167_9727_389`; borrowing a drug not on the card is `not_borrowable`; none fits borrows nothing. Dropping Cervical kyphosis moves Larsen's contradiction to Scoliosis; dropping all three absent findings leaves none, with the score unchanged. Both modes re-recorded with sockets blocked are byte-identical.
- **Not covered (007c):** a case whose cards have donor drugs (010c needs one); a withheld disease inside a merged PrimeKG group (the family run would fail loudly, with no handling rule); generic withheld names in the token scan (could refuse a clean result); calibration and held-out cases (refused by design).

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

### 007d review pass 1 (2026-12-09, uncommitted working tree, 2 Opus reviewers)

Correctness and seam; science (score semantics and leakage). The science reviewer matched every non-control score with the frozen Gate A baseline tables for all 125 diseases (215,460 rows); the correctness reviewer ran 3,701 diseases at mixed `top_k` through both the Python checks and the TypeScript re-check. Items 1–3 changed the wire format before release and were approved by the user (S1–S3); every fix has a test; the user signed off on the science in the demo, so there was no second pass.

1. Must, fixed `[kind: dropped-data]` (S1): MATRIX trained negatives were ranked with no label (RA #4 Cyclophosphamide; Parkinson's Haloperidol). Rows now name the members a drug was trained negative for, with a count.
2. Should, fixed `[kind: dropped-data]` (S2): merged-node controls did not say which member they are known for (Depressive disorder: 32 of 71 only for siblings). Each control now lists its members.
3. Should, fixed `[kind: missingness-wording]` (S3): 23% of donor names were null with no reason (UMLS, HP, DOID … targets). Each donor now carries its `basis`; the contract's unit definition is corrected.
4. Should, fixed `[kind: id-mix]`: the adapter accepted a group whose basis, members or disease disagreed with each other; Python checked it only before writing.
5. Should, fixed `[kind: missing-test]`: seven read-side checks had no test that tripped them alone, and three tests tripped a different check than they named.
6. Nice, fixed `[kind: dead-code]`: two adapter checks could never fail; deleted.
7. Nice, fixed `[kind: missing-assert]`: a flipped `in_common_pool` and a duplicated row id were accepted.
8. Nice, fixed `[kind: tautological-test]`: a test that echoed constants and a duplicate 422 test; deleted.
9. Nice, fixed `[kind: contract-drift]`: the contract said `over_cap` where the job reports `OverCapError`.
10. Nice, fixed `[kind: default-option]`: the adapter's `top_k` maximum and tolerances were bare literals; now named.
11. Nice, fixed `[kind: provenance]`: the recorded fixture named a commit without the code and a thinner licence note than 007a's; re-recorded.

`ponytail-review` ran on the final diff, fixes included, before `01c7f74` and found nothing further.

### 007c review pass 1 (2026-12-09, uncommitted working tree, 2 Opus reviewers)

Correctness and masking; science, leakage and wording. The science reviewer recomputed the universe (149,069 rows, 8,463 diseases, every drop count) and the top 10 of both modes with an independent script: identical to 9 decimals. Both reviewers removed each check alone (about 120 experiments). No Must fix; every fix has a test. At the join the family name scan, both halves of the donor-group pair check, the unexplained rule and rounding before ordering were each switched off again, and each failed its test. `ponytail-review` ran on the final diff, fixes included, before `2c254b6` and found nothing further.

1. Should, fixed `[kind: masking-leak]`: family_withheld compared withheld names only to the card name, exactly, and did not scan mapped MONDO ids, so a mapping, annotation name, donor group member or "Larsen syndrome, type 1" passed. It would leak for any diagnosis sharing a MONDO id with another OMIM entry (89 in the pinned disease list); not this case.
2. Should, fixed `[kind: contract-drift]`: read literally, the contract's "unexplained" rule called Atelosteogenesis I "every observed finding matched exactly" with three findings matched below their IC. The code was right; the contract now says what it does.
3. Should, fixed `[kind: missing-test]`: none of Python's 13 card checks, `record`'s explanation check and withheld guard, the packet id, single zip member, date and reference-exemption limits had a test; nor the contradiction and unassessed direction rules, rounding before ordering, or 18 TypeScript read-side checks.
4. Should, fixed `[kind: missingness-wording]`: empty annotation fields were hidden (now "not stated"); "no known drug" read as "no treatment exists" (now "no known positive in the pinned MATRIX snapshot"); "Not assessed" claimed an examination (now "Not reported", "Unreported discriminator").
5. Should, fixed `[kind: claim-overreach]`: an unexplained mismatch whose shared ancestor is Phenotypic abnormality (IC 0) cited the lowest-id annotation as if it were evidence; it now says nothing shares more, and otherwise labels the row "closest annotated term".
6. Nice, fixed `[kind: claim-overreach]`: "the profile's disease family" (FLNB-allelic diseases still rank 2–3) is now "Gate B's family for this case"; the HPO pin's "not redistributed here" contradicted D8 and now has the HPO notice sentence.
7. Nice, fixed `[kind: missing-assert]`: neither side checked that the donor group contains the card's mapped MONDO id; now a Python and TypeScript pair check.
8. Nice, fixed `[kind: dropped-data]`: the Phenopacket Store notice lacked the BSD-3 conditions and disclaimer; a drug known only for a sibling in a merged group was not flagged. Both now shown.

Rulings, accepted: short hpoa rows count under a drop reason (the pinned file has none); allelic diseases staying in family_withheld follow Gate B's P2 list; every confirmation in that mode is wrong by construction, so 013a audits researcher confirmations.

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
- 007d: Serving a frozen comparator is cheapest as an import plus a second-path check (`similar_disease_scores` per drug at run time), not a copy plus an agreement test: the product cannot drift from Gate A without a failed job.
- 007d: A new view over existing data must keep every status the source already distinguishes. The ranking was right and still hid MATRIX trained negatives and sibling-only controls; the science reviewer found both on real diseases, not the fixture.
- 007d: A test for a read-side check must show that check fired. Three tests broke the field they named but tripped an earlier check; running each break and reading the message found them.
- Promoted: id-mix → tigerstyle §8 (recurred: 007a's upper-case run id and fixture hash; 007d's group, members and disease not re-derived after reading). dropped-data → tigerstyle §4.6 (recurred: 007a's attribution; 007d's trained negatives and per-member controls). missing-test, already promoted, recurred as tests that tripped another check → tigerstyle §4.5 now requires each test to trip only the check it names (assert its message, or a break no earlier check can see; 007d's TypeScript tests use the second).
- 007d, not promoted: contract-drift recurred as an error-name wording only (no wrong result possible); dead-code, tautological-test, default-option and provenance are first occurrences, each fixed and locked by a test or the fixture.
- 007c: A whole-token scan over everything outside the exempt block is the masking check that holds; equality on the one field a leak was expected in missed four real paths. Exemptions (the card's own id, reported genetics) need a test of their limit, not only their use.
- 007c: Write the contract's tie and selection rules against the real case before the build: the "unexplained" sentence was wrong on card 4, and only the real-data replay (skipped without downloads) would have caught a literal implementation.
- 007c: Run the deletion experiment at the join, before review: the blind test author covered every failure case and still left about 45 checks untested; both reviewers spent most of their pass finding them.
- Promoted: none new. missing-test, missingness-wording, claim-overreach, contract-drift and missing-assert recurred and are already promoted (tigerstyle §4.5, §8, §8, §4.3, §4.4); each instance is locked by a test. masking-leak is a first occurrence, locked by the six family-leak tests; dropped-data recurred as licence text, which §4.6 already covers.
