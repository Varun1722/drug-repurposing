---
slice: 010-evidence-and-counter-evidence-dossier
status: pending
created: 2026-12-01
updated: 2026-12-11
---

# 010. Show evidence and counter-evidence for the top candidates, without docking

## Purpose

Let a researcher inspect why each candidate might work, what argues against it, and what is still unknown.

## Planned pull requests

Pending outlines, not approved contracts. Use the [delivery table](../project.md#delivery-order) for cross-file order.

### 010a

**Trace a trial finding.** Requires 009 and 013p.

Connect ClinicalTrials.gov for one candidate and condition. Preserve the study, intervention, status, outcome and actual stopping reason as evidence.

**Review and test.** Inspect one stopped trial and its source. Recruitment failure must not become a negative efficacy finding. A timeout is distinguishable from zero matches.

- Lane: science/security
- Limits and options: pin registry release, cutoff, query, page cap and deadline; estimate calls from pages × retries before approval.
- Invariants and placement: TS validates registry IDs, first-public and retrieval dates before Postgres write and on replay. Keep registration, reported outcome and stopping reason separate.
- Dropped data and gate: record inaccessible pages and unmatched interventions; independently check the stopped-trial and timeout cases above against the registry. Formal check: none.

**Contract (approved 2026-12-10, decisions D1 to D8 answered).** For one saved candidate and its run's disease, search ClinicalTrials.gov once under pinned options, fetch each listed study record, and store the search with every request it made and every response byte for byte as one immutable, run-scoped record; reopen it offline with every check re-run. Each study keeps registration, intervention match, status, reported outcome and stopping reason as separate fields, each located in the stored registry JSON (007b's locator rule: the value is re-read at its path on write and on read). Nothing here reads a stopping reason, a status or a registration as an efficacy result: the record has no efficacy, direction or result field. No LLM, Exa, paid or stage 1 call; no claim, dossier entry, route or page (D3, D8); no deploy, no Neon write (migration 0014 is applied by the user after merge). Frozen Stage 1 files, `services/stage1/config/`, `gate_b/` and `services/stage1/data` are not edited.

Scouting before this draft (2026-12-10, disclosed: 6 free GETs and the terms page): `/api/v2/version` gave `apiVersion` 2.0.5, `dataTimestamp` 2026-12-10T10:00:05; `query.intr=azathioprine&query.cond=rheumatoid arthritis` 14 studies (one stopped with a reason, below); `teriflunomide` 0; `leflunomide` with a stopped-status filter 6; one study record (NCT02281799).

**Registry and query (D1).** ClinicalTrials.gov REST API v2; three GET endpoints, JSON; URLs built by one function, which a test compares with the fixture's recorded URLs:
1. `/api/v2/version` → `{ apiVersion, dataTimestamp }`, read once, at the start of the search, and recorded as `registry_at_start`: the registry version when the search began. The registry appears to refresh once a day (`dataTimestamp` 10:00:05; an inference), so a search that runs across a refresh may read records from two versions; the record says "at start", not "the version of every record". The registry keeps no dated snapshots, so a replay is only ever from stored bytes.
2. `/api/v2/studies?query.intr=<drug_name>&query.cond=<disease name>&filter.advanced=AREA[StudyFirstPostDate]RANGE[MIN,<cutoff>]&fields=NCTId&countTotal=true&pageSize=<page_size>&format=json`, plus `pageToken` for later pages: the listed ids and `totalCount`.
3. `/api/v2/studies/<NCT id>?format=json`: the full record of each listed id, at most `studies_max`.

The registry's search expands terms and searches other fields, so a listed study is a query match, not an intervention or condition match; both are re-derived from the record (rules below). Scouting shows why: NCT02281799, listed for azathioprine and rheumatoid arthritis, names pancreatitis and inflammatory bowel disease as its conditions.

**Fixture (D2; recorded 2026-12-10T17:16Z by `heisenberg/scripts/record-010a.ts`: 18 calls, each answered 200 on its first attempt).** `heisenberg/tests/fixtures/ctgov-010a/` (820 KB): every response byte for byte (`version.<drug>.json`, `search.<drug>.p1.json`, `NCT<id>.json`, the largest 242,039 bytes) and `capture.<drug>.json` (options, terms with attribution, and per request: URL, `retrieved_at`, HTTP status, attempts, bytes, sha256, file). Both searches read `apiVersion` 2.0.5, `dataTimestamp` 2026-12-10T10:00:05 (the date ClinicalTrials.gov processed the data). Responses unmodified; a dated snapshot, which may not be current.
- Azathioprine (`EC:00147`, the saved run's known control; 007a's three-row fixture) × "Rheumatoid arthritis" (`MONDO:0008383`): `totalCount` 14, all 14 records fetched. Interventions: 5 name azathioprine (NCT01941095, NCT02281799, NCT03414502, NCT03449758, NCT07138898), 9 do not (among them NCT04066803 "MTX, Folic Acid, DMARDs" and NCT00531817 "Permitted DMARDs"). Conditions: 10 list rheumatoid arthritis exactly, 4 do not (NCT01033656, NCT02281799, NCT07138898, NCT07843381). Stopped: one, NCT02281799 (WITHDRAWN, `whyStopped` "No Participants Enrolled", conditions pancreatitis and inflammatory bowel diseases, no posted results). Posted results: 5 (NCT00531817, NCT00720798, NCT01646385, NCT01941095, NCT03449758). In NCT01941095 and NCT03449758 azathioprine sits in the experimental arm named for tocilizumab or sarilumab: an arm's type is the arm's, not the drug's role.
- Teriflunomide (`EC:01600`, the 009 prediction's candidate) × "Rheumatoid arthritis": `totalCount` 0, the real zero-match case.

**Calls and limits (D6).** Explicit options, no defaults, recorded in the record and hashed: `cutoff` 2026-12-09 (Gate B's); `page_size` 100 (≤ 100); `pages_max` 2 (≤ 5); `studies_max` 20 (≤ 20); `attempts_max` 3 (≤ 3); `attempt_timeout_ms` 10,000; `deadline_ms` 60,000 (≤ 120,000, and never past the run's own 008c deadline); `pace_ms` 1,500 between requests (about 40 a minute; no rate limit is published on the API pages, checked 2026-12-10); `response_bytes_max` 1 MiB (007b's artifact cap), counted while streaming, never truncated. Options are refused unless the caps fit the deadline without retries: (1 + `pages_max` + `studies_max`) × `pace_ms` ≤ `deadline_ms` (23 × 1.5 s = 34.5 s ≤ 60 s). Also pinned: search record ≤ 256 KiB canonical; trial searches per candidate ≤ 5 (trigger).
- Estimate per search: `calls_max` = (1 version + `pages_max` + `studies_max`) × `attempts_max` = (1 + 2 + 20) × 3 = 69 attempts, ≤ 69 MiB read, ≤ 23 artifacts stored. All free: 0 µUSD, no spend reservation.
- Recording the fixture: 1 + 1 + 14 (azathioprine) + 1 + 1 (teriflunomide) = **18 calls expected, at most 54** with retries; about 30 s at the pace. Demo: one live timeout run (≤ 2 requests × 3 attempts) and the independent registry checks (≤ 3): **at most 9**.
- 008c: before every attempt the live search calls `readRunHalt(db, runId)`; a cancelled, unapproved, stopped or late run gets no further attempt, and the search ends `stopped` with 008c's own word (`cancelled`, `deadline`, `approval_required`, `budget_exhausted`). The recorder runs outside any run; its halt function returns null, with a comment naming this approval. Trial calls are not added to `RunEstimate` (free, and no workflow step makes them yet; roadmap, 010c).

**States (each its own word, never inferred from another).**
- Per request: `fetched`; `timeout` (an attempt's timeout or the search deadline ended it: retry.ts's kind `timeout`); `inaccessible` (a non-200 status after retries, a connection failure, or a body that is not UTF-8 JSON or fails its schema; with the HTTP status, retry.ts's kind and a scrubbed snippet of at most 160 characters); `oversized` (over `response_bytes_max`; nothing stored); `invalid_record` (a study whose NCT id or a required date fails validation: its bytes are stored, the bad value is never used as an id or a date); `not_requested`, with reason `page_cap`, `study_cap`, `deadline` or `stopped`.
- Search outcome, derived from the request states by one pure function and re-derived on read: `zero_matches` (page 1 fetched, `totalCount` 0); `matches` (every listed id within the caps fetched); `incomplete` (`totalCount` known; each page or study not fetched is listed with its state); `timeout`, `inaccessible`, `oversized`, `stopped` (page 1 not fetched: `total_count` null, never 0).

**Search JSON, version 1** (`trial_searches.search`; sha256 over 007a's canonical JSON):
```
{ schema_version: 1, registry: "clinicaltrials.gov/api/v2",
  options: { cutoff, query: { intervention, condition }, page_size, pages_max, studies_max, attempts_max,
             attempt_timeout_ms, deadline_ms, pace_ms, response_bytes_max },
  calls_max,                                          // attempts made ≤ calls_max
  registry_at_start: { api_version, data_timestamp } | null,   // /version, read once at the start; null when that request was not fetched
  terms: { licence, url, last_updated, attribution },
  requests: [{ kind: "version" | "page" | "study", url, nct_id | null, state, reason | null, attempts,
               http_status | null, retrieved_at | null, artifact: { sha256, bytes } | null }],
  outcome: { state, total_count | null, ids_listed: count, ids_fetched: count },
  studies: [StudyV1],                                 // one per fetched study, by NCT id
  dropped: [{ nct_id, reason }] }                     // after_cutoff, duplicate_id, invalid_record
StudyV1 = { nct_id: Located,
  registration: { brief_title, first_submitted, first_posted, first_posted_type, last_update_posted: Located,
                  phases: Located[], conditions: Located[], condition_match: "exact" | "none", updated_after_cutoff: boolean },
  intervention: { state: "matched", matches: [{ name: Located, matched_on: "name" | "other_name", type: Located, arm_types: Located[] }] }
              | { state: "unmatched", names: Located[] },
  status: { overall_status: Located, status_verified: Located },
  stopping_reason: { state: "pinned", value: Located } | { state: "not_reported" | "not_applicable", reason },
  reported_outcome: { state: "posted", results_first_posted: Located, primary_outcomes: [{ title: Located, type: Located }] }
                  | { state: "not_posted", reason } }
Located = { path: (string | number)[], value }        // value equals the stored artifact's value at path
```
Rules beyond the schema (applied when building, re-applied on read):
- Matching is exact and case-insensitive after trimming. An intervention matches when its `name` or one of its `otherNames` equals `query.intervention`; its arms' types come from `armGroups` by label, verbatim. A condition matches when one listed condition equals the run's disease name. No fuzzy match, stemming or synonym list; unmatched names are kept verbatim.
- `stopping_reason` is `pinned` only from `whyStopped`, verbatim. A stopped status (`TERMINATED`, `WITHDRAWN`, `SUSPENDED`) without one is `not_reported`; any other status is `not_applicable`. Code never classifies a stopping reason.
- `reported_outcome` is `posted` only when `hasResults` is true and the results section is present; it locates outcome titles and types, never numbers, effects or directions.
- Status words and stopping reasons are the registry's own, verbatim (008b).
- Ids: `^NCT\d{8}$`; a study record's id equals the id its page listed and its URL asked for; an id listed twice is dropped once as `duplicate_id`.
- Dates: `first_submitted`, `first_posted`, `last_update_posted` and `results_first_posted` are calendar dates (`YYYY-MM-DD`, real days); `status_verified` is the registry's `YYYY-MM`. `first_posted ≤ cutoff`, else the study is dropped `after_cutoff` (the query filter is the first check, this the second). `updated_after_cutoff` is true when `last_update_posted > cutoff`: the stored content may postdate the cutoff. Every `retrieved_at` is an ISO datetime with offset, not before its study's `first_posted` and not after the save. `data_timestamp` is `YYYY-MM-DDTHH:MM:SS` (the registry gives no zone), stored verbatim.
- The query names the candidate: `query.intervention` equals the candidate row's `drug_name`, `query.condition` its manifest's `disease.name`.

**Forward rule for 010c** (stated now, enforced there): a 009 outcome entry citing a trial is `observation_kind: "trial_registration"`, `result: "registration_only"`, unless it cites `reported_outcome` fields; a status or stopping reason is never the basis of `negative` or `null_result`.

**Storage (D3, D4): migration `0014_trial_searches`** (read it and apply it once to a fresh PGlite before review; adds one table and triggers, changes no row).
- `trial_searches`: `id uuid pk` · `run_id → runs on delete cascade` · `candidate_id`, `FK (candidate_id, run_id) → candidate_hypotheses (id, run_id) on delete cascade` · `search jsonb` · `search_sha256` · `created_at` · `unique (id, run_id)` · `unique (candidate_id, search_sha256)`.
- Triggers: no update and delete only by cascade (0013's `dossier_immutable_fn`); `trial_searches_candidate_cap` (AFTER INSERT, candidate row locked `FOR NO KEY UPDATE`) at most 5 per candidate, else `over_cap`.
- Raw bytes go to 007b's `evidence_artifacts` (hash-addressed and CHECKed; `ON CONFLICT DO NOTHING`; inserted in sha256 order).
- Save: one statement (owner, candidate, and the query checks above in SQL; artifacts and row; `ON CONFLICT DO NOTHING`, then the replay's row); a refusal's reason from one fresh read (tigerstyle §4.7). Read: one statement; every artifact re-hashed; the record rebuilt from the stored artifacts and request metadata and compared byte for byte with the stored JSON; ids and dates re-validated.
- Export: schema revision 1 does not carry trial searches, and its `not_exported` list cannot change without changing the bytes of stored revisions. So `exportDossier` refuses a run that holds a trial search (`unsupported_version`; checked again in the guarded insert; nothing written). 010c carries them in revision 2 (roadmap).

**Functions** (names are the contract between the implementer and the independent test author):
```ts
// lib/ctgov.ts: the only module that calls the network
CTGOV_API = "https://clinicaltrials.gov/api/v2"
TRIAL_PAGE_SIZE_MAX = 100; TRIAL_PAGES_MAX = 5; TRIAL_STUDIES_MAX = 20; TRIAL_ATTEMPTS_MAX = 3; TRIAL_DEADLINE_MS_MAX = 120_000
TRIAL_RESPONSE_BYTES_MAX = EVIDENCE_ARTIFACT_BYTES_MAX; TRIAL_SEARCH_BYTES_MAX = 256 * 1024; TRIAL_SEARCHES_PER_CANDIDATE_MAX = 5
ctgovUrls(options) → { version: string; page(token: string | null): string; study(nctId: string): string }
searchTrials(options, deps: { fetch, now, sleep, halt: () => Promise<RunHalt | null> }) → Promise<TrialCapture>
// TrialCapture = { options, requests: [{ kind, url, nct_id, state, reason, attempts, http_status, retrieved_at, bytes: Uint8Array | null }] }
// lib/trial-records.ts: pure build, save and read; never calls fetch
buildTrialSearch(capture, terms) → TrialSearchV1   // the query names the drug and disease; the save ties them to the candidate (Amendment 1)
saveTrialSearch(db, ownerId, runId, { candidateId, capture, terms }) → { searchId } | null
getTrialSearches(db, ownerId, runId, candidateId) → SavedTrialSearch[] | null       // [] for none; in created order
TrialRecordError kinds: invalid | restricted | over_cap | unsupported_version | conflict
```
`null` means: not the caller's run, candidate not in it, or a non-uuid id; nothing written. Options outside their limits, a malformed cutoff or an empty query are refused `invalid` before any request.

- Lane: science/security (what a researcher reads about a trial; leakage into Gate B; a live source). Models: Opus 5.5 for the implementer, the independent test author and both reviewers (the user's override of the Fable row); Haiku only for mechanical chores.
- Limits and budgets: above. Per search ≤ 69 attempts, ≤ 69 MiB read, ≤ 23 artifacts; the fixture's measured size is reported at recording.
- Invariants (where checked twice): (I1) each `Located` value equals the stored artifact's value at its path: build and read. (I2) the stored record equals its rebuild from the stored artifacts and request metadata: two code paths. (I3) ids and dates validated at build and read; a stored row edited to a malformed id or date trips its own assert. (I4) the outcome comes from request states only; `timeout` has no `total_count`; `zero_matches` needs a fetched page 1. (I5) attempts ≤ `calls_max`; no request after a halt; every request within `deadline_ms`. (I6) no field is derived from status, stopping reason or registration as efficacy, and the record has no result or direction field. (I7) the query names the candidate's drug and the run's disease: SQL at save, asserted at read.
- Failure cases (each a test; every refusal also checks nothing was written; storage through PGlite and the neon-http stand-in):
  1. **Stopped trial with a recruitment reason:** NCT02281799 keeps `WITHDRAWN` and "No Participants Enrolled" verbatim, `reported_outcome` `not_posted`, `condition_match` `none`; a crafted `TERMINATED` record with "Slow enrollment" and posted results keeps both, separately; neither record carries a result, direction or efficacy word.
  2. **Timeout against zero matches:** page 1 timing out gives `timeout` with `total_count` null; the teriflunomide fixture gives `zero_matches` with 0; both saved and reread as different outcomes; a deadline reached mid-search gives `incomplete` with the unrequested studies listed `deadline`.
  3. **Inaccessible page:** a 500 after retries, a 404 study, a non-JSON body and a body failing its schema each give `inaccessible` with status and kind, listed; the other studies are kept.
  4. **Unmatched intervention:** NCT04066803 keeps `unmatched` with every name verbatim; an `otherNames` match gives `matched_on: "other_name"`.
  5. **Malformed id or date:** a listed `NCT123`, a record id differing from its URL's, `first_posted` 2014-02-30 or 2014-11 give `invalid_record` (bytes stored, no id or date used); a malformed cutoff refused with zero fetch calls; a stored row edited to a malformed id, `first_posted` or `retrieved_at` trips its own read assert (each alone).
  6. **Oversized page:** a body over 1 MiB, with and without `content-length`, gives `oversized`; nothing stored or truncated; the read stops after the cap.
  7. **Replay with no network:** with global `fetch` throwing, `getTrialSearches` through a new connection and `buildTrialSearch` over the fixture return identical bytes; 0 fetch calls.
  8. **Caps and halts:** `totalCount` over `page_size × pages_max` gives `page_cap`; more ids than `studies_max` gives `study_cap`; a cancelled, unapproved or late run stops before the next attempt; attempts never exceed `calls_max`.
  9. **Cutoff:** a study first posted after the cutoff is dropped `after_cutoff`; a study updated after it is flagged.
  10. **Storage:** a replayed save returns the same id; `UPDATE` and direct `DELETE` refused; a sixth search `over_cap`; another owner's run null; a query naming another drug or disease refused; a licence off the allowlist `restricted`; a run export holding a trial search refused; an edited `Located` value or record trips its read assert.
- Placement: TypeScript only. The implementer owns `lib/ctgov.ts`, `lib/trial-records.ts`, `lib/db-schema.ts`, `drizzle/0014_trial_searches.sql` and its meta, `lib/evidence-records.ts` (the allowlist, D5), `lib/dossier-export.ts` (the refusal) and `scripts/demo-010a.ts`. The independent test author owns every new file under `tests/` and `scripts/readback-010a.ts`, and never reads the implementation. The main session owns the fixtures, the recorder `scripts/record-010a.ts`, this file and `docs/roadmap.md`. No Python, protocol (008a/008c), `retry.ts`, `spend.ts` or `runs.ts` change.
- Dropped data: `dropped` (`after_cutoff`, `duplicate_id`, `invalid_record`, each with its id); requests `not_requested` with their reason; failed requests with status and kind; unmatched interventions and conditions verbatim; nothing truncated (over a cap is a recorded state or a refusal); the export refuses rather than omits.
- Held-out data (013p, D7): rheumatoid arthritis is Gate B v3's demonstration case in the development partition; a test reads the frozen v3 manifest and fails if the fixture's disease is a calibration or held-out case. The cutoff is Gate B's. No runtime guard in 010a, because nothing but the recorder and the demo calls `searchTrials`; the guard arrives with the first route or workflow step (roadmap, 010c).
- Rights (D5): ClinicalTrials.gov's Terms and Conditions (last updated 2023-01-31; read in a browser 2026-12-10) are not CC0. Data are free to all; a distribution should attribute ClinicalTrials.gov, keep the data current, display the date ClinicalTrials.gov processed them, and state modifications; no proprietary claim; outside the US the data carry an international copyright, and some data may be subject to third parties' copyright.
- Formal check: none. Independent checks against the registry instead (demo).

**Gate and demo.** Independent tests from this contract; the `heisenberg/` gates (`pnpm lint`; `npx next typegen && npx tsc --noEmit`, then `git show HEAD:heisenberg/next-env.d.ts > heisenberg/next-env.d.ts`; `pnpm test`); `services/stage1` `uv run ruff check` and `uv run pytest` (confirming only); migration 0014 read and applied once to a fresh PGlite; no page (D8). Two Opus reviewers (science and wording: stopping reason against efficacy, timeout against zero, missingness, registration is not efficacy, no leak into 013p's held-out data; correctness and trust boundary: id and date validation on write and replay, caps and deadline, no live call on replay), each running `ponytail-review` plus the six tigerstyle §12 checks and deleting each check alone to see a test fail. Demo: NCT02281799 traced from the search to its stored record, its stopping reason kept and not read as efficacy; a live timeout (1 ms attempt timeout) and the zero-match search reported differently; an offline replay with `fetch` throwing; independent checks against the registry: the stopped trial's status and reason through a second path (the API's CSV format), and the timed-out query rerun at normal settings showing 14, not 0.

**Decisions (user, 2026-12-10).**
- D1, registry and endpoint: API v2, `/version` once at search start, the id search, then one `/studies/<NCT id>` per listed id, so every record is the source record byte for byte. Rejected: full records inside the search page (a page can pass the 1 MiB cap); a slimmed page with `fields=` only (1–2 calls, but it keeps only the fields asked for, not the source record, and leaves 010c less). The version read at the start is called `registry_at_start`, not a release pin for every record.
- D2, what to record: Azathioprine × rheumatoid arthritis (stopped trial NCT02281799, condition-unmatched, kept as is) and Teriflunomide × rheumatoid arthritis (the real zero-match search). Rejected: a new leflunomide candidate fixture (NCT00521924); teriflunomide alone with crafted stopped trials only.
- D3, how a trial becomes evidence: a run-scoped trial search record with located fields; no claim or dossier entry in 010a; 009's revision-1 export refuses a run holding one until 010c's revision 2. Rejected: a global record without a run link; 007b claim and evidence rows now.
- D4, migration: `0014_trial_searches`, as above.
- D5, rights: "ClinicalTrials.gov terms 2023-01-31" joins `REDISTRIBUTABLE_LICENCES`; the fixture is committed with attribution, `dataTimestamp` as the processing date, "unmodified", and "a dated snapshot, which may not be current". The user checked `lib/dossier-export.ts`: a rights policy can only narrow the allowlist and an export omits what its policy does not name, so nothing is exported by default; 007b evidence rows may also be saved under these terms, which 010c needs. "Keep data current" cannot hold for an immutable snapshot; the dated label and `dataTimestamp` say so. Rejected: owner-only storage (the committed fixture is already a distribution, and it adds a second restricted path); git-ignored records (CI would never replay real registry bytes; this fixture is about 16 small records, unlike 005a's bulk snapshot).
- D6, limits: as proposed, except `pace_ms` 1,500 (was 1,000): about 40 requests a minute, to stay under an unpublished rate limit.
- D7, held-out data: a test now that the fixture's disease is a Gate B v3 development (demonstration) case; the runtime guard arrives with the first route or workflow step (010c).
- D8, no page in 010a; 010c renders trial searches.

**Amendments (2026-12-10, during the build and after review).**
1. `buildTrialSearch(capture, terms)`: the query in `capture.options` names the drug and disease; `saveTrialSearch` ties them to the candidate in SQL, and read assert 4 re-checks it.
2. The live search has its own retry loop instead of `fetchWithRetry`, which calls the global `fetch` and would bypass the injected one; it reuses retry.ts's `classifyStatus`, `bodySnippet` and `scrub`. `pace_ms` replaces jittered backoff; `Retry-After` is not honoured. Every request passes `redirect: "error"`. A 404 is kind `not_found`.
3. `dropped` entries are `{ nct_id, reason, detail }`, with `invalid_id` (a listed id that is not an NCT id; `nct_id` null) beside `duplicate_id`, `invalid_record` and `after_cutoff`. Pages past `pages_max` are one `not_requested "page_cap"` request. A page listing more than `page_size` ids, or with no `totalCount` on page 1, is `inaccessible "bad_response"`. A page or study that fails to parse keeps its bytes as an artifact.
4. `zero_matches` needs `totalCount` 0 and no listed id; a duplicate listed id leaves `ids_listed` below `total_count`, so the outcome is `incomplete`. The version request does not count toward `matches`.
5. A halt seen between retries ends that request `not_requested "stopped: <word>"`, keeping its attempts and status.
6. An intervention match carries `arms: [{ label, type | null }]` (each arm that lists it), not bare arm types: an arm's type is the arm's, not the drug's role.
7. The build re-checks the search's own limits (pair check for I5): no request with attempts after a stop or the deadline, and the `retrieved_at` values span at most `deadline_ms`. "Not after the save" allows `TRIAL_CLOCK_SKEW_MS_MAX` = 5 minutes between the app clock and the database clock.
8. A search's stored bodies total at most `TRIAL_SEARCH_ARTIFACT_BYTES_MAX` = 8 MiB (remaining requests `not_requested "bytes_cap"`), so a candidate's read at the caps (5 searches, base64) stays under neon-http's 64 MB response limit; a module assert ties the constants.
9. `data_timestamp` must be a real local datetime; `status_verified` a real `YYYY-MM`; a record with results needs a valid `results_first_posted`; `first_posted` after the retrieval's day is `invalid_record`.
10. The attribution text says only what is stored: "Source: ClinicalTrials.gov, a U.S. Government database of the National Library of Medicine. Every stored response body is unmodified, byte for byte; registry_at_start holds the registry's dataTimestamp, read once at the start of the search (the date ClinicalTrials.gov processed the data), or null when it was not read. A dated snapshot, which may not be current." The two fixture captures carry the same text; the registry bytes are unchanged.
11. `trial_searches` has an index on `run_id` (the export's check and the run cascade).

### 010b

**Trace a literature claim.** Requires 010a.

Parse PubMed XML with a maintained parser and index passages by PMID. Use Exa to locate primary records for gaps. Store an unresolved state when a source cannot substantiate the claim.

**Review and test.** Round-trip a structured abstract including a negated finding. Two discovery links to the same study do not count as independent observations.

- Lane: science/security
- Limits and options: bound discovery queries, XML bytes and passages per study; estimate request time and retained bytes from these caps.
- Invariants and placement: TS links a claim to the underlying passage and study, not a discovery snippet; check identifiers on ingest and readback. Preserve corrections, retractions and duplicate-study lineage.
- Dropped data and gate: mark unavailable, superseded or non-entailing records with reasons. Independently trace a negated passage and duplicate study as above. Formal check: none.

### 010c

**Inspect disease-first dossiers and one analogue transfer.** Requires 010b and 007c.

Use the Gate A selector and bounded retrieval for **at most ten** eligible full dossiers. Lead with candidate/form, exact disease/profile and subtype, proposed effect and endpoint. Search separately for contrary evidence; show the strongest applicable contradiction beside support, unknowns and next independent check. Distinguish observed, curated, predicted, inferred and unverified claims. Keep LLM suggestions exploratory.

**Review and test.** Complete one disease run with no structure or docking job. Open a candidate, trace its claims and inspect the status of an unavailable source. A short candidate list retains its actual count.

For the 007c public profile, trace one drug from its donor disease. State whether the donor evidence concerns symptom relief, disease modification or an unknown endpoint. Show the best supporting observation, best counter-observation, both study contexts, and the most important missing link in transferring the claim. Separate a model prediction from those observations. If no defensible transfer exists, show the rejection reason, not a replacement drug. Record the decision and what would change it. Mechanism and exposure questions not resolved by this slice stay open for 011 and 012.

- Lane: science/security
- Limits and options: set candidate, hop, edge and source-call caps and run deadline; estimate read volume from candidates × edges. At caps, expose partial coverage.
- Invariants and placement: TS stores run-scoped typed, directed edges in Postgres. Click through disease/profile, donor, target, tissue, drug and study where supported, ending at a specific passage or structured field. Check claim, edge and evidence IDs on write and render; shared graph lineage is not independent support.
- Dropped data and gate: record exclusions and absent links; demonstrate investigate, defer, set aside or abstain from the recorded evidence, with no minimum shortlist. Independently trace the no-docking run and unsupported transfer above. Formal check: none.

## Design reference

[House MD v3 §§6–9](../../../house-md-v3-plan.md#6-what-the-researcher-sees).

## Implementation Notes

- 010a (branch `feat/010a-trace-trial-finding` from `feat/new-agent` at `e665b50`; commits: the contract with the recorded fixture `1d0b6ab`, then code, tests and review fixes `c612dde`). TypeScript only; no Python, protocol (008a/008c), `retry.ts`, `spend.ts`, `runs.ts` or frozen file changed. Opus 5.5 built, tested and reviewed it; the test author never read the implementation.
  - `lib/ctgov.ts`: one bounded search (version, id pages, one record per listed id) with its own retry loop, a streamed byte cap, a per-search byte budget and a 008c halt read before every attempt; every request kept with its state and reason. `lib/trial-records.ts`: a pure build from the capture (located fields, match rules, outcome, dropped list), a one-statement save that ties the query to the candidate in SQL, and a one-statement read that re-validates ids and dates and rebuilds the record from the stored bytes.
  - Migration `0014_trial_searches`: one table (immutable through 0013's `dossier_immutable_fn`, at most 5 per candidate by trigger, indexed by run). `exportDossier` refuses a run holding a trial search until 010c's revision 2. Not applied to Neon.
  - Amendments 1–11 in the contract record what the build and the review decided (the two-argument build, the own retry loop, `arms` with labels, the byte budget against neon-http's 64 MB response, the clock-skew allowance, the attribution text).

## Test Notes

- 010a: an independent Opus test author wrote 182 tests from the contract, the interface file and the review-fix list (`ctgov` 43, `trial-records` 139; storage and read checks run through PGlite and the neon-http stand-in; global `fetch` throws and is counted in every storage and replay test) and `scripts/readback-010a.ts`; each contract failure case 1–10 and each of the 11 read-side asserts has a test that breaks only the stored side.
- Gates on `c612dde`: `pnpm lint` 0; `next typegen` + `tsc --noEmit` 0; `pnpm test` 2,381 of 2,381; `drizzle-kit check` clean; `ruff` clean; stage 1 `pytest` 1,255 passed, 27 skipped (nothing there changed); migration 0014 read and applied to a fresh PGlite. `formal/job-protocol/check.sh` not run: no covered file changed.
- Demo (user sign-off 2026-12-11): NCT02281799 traced from the Azathioprine × rheumatoid arthritis search to its stored record (WITHDRAWN, "No Participants Enrolled" pinned verbatim, no posted results, condition unmatched); a live 1 ms-timeout search saved and reread as `timeout` with no count, beside Teriflunomide's `zero_matches` 0; offline replay through a new connection with `fetch` throwing, byte-identical, 0 calls; the readback re-derived both searches. Independent checks against the registry: the timed-out query rerun at normal settings lists 14; NCT02281799 through the API's CSV format is WITHDRAWN with no results, conditions pancreatitis and IBD. The CSV has no `whyStopped` column, so the stopping reason was confirmed only from the stored JSON. Live calls: 18 recording, 7 at the demo (the timeout run twice, 3 checks).
- Not covered: two connections at once on real Postgres (roadmap §9.6); Neon itself; `Retry-After`.

## Review Notes

### 010a review (2026-12-10, two Opus reviewers, one pass)

Science and wording; correctness and trust boundary. Each ran `ponytail-review`, the six tigerstyle §12 checks and single-check deletions in a private copy (the correctness reviewer 171, 96 green before the fixes). No Must, so no second pass. Fourteen fixes (F1–F14), each with a test from the fix list alone.

1. Should, fixed `[kind: dropped-data]`: a cancel between retries vanished (the request kept its HTTP failure); and a page that failed to parse lost its bytes.
2. Should, fixed `[kind: contract-drift]`: an intervention's arm types were stored without the arm, inviting "azathioprine was the experimental drug" (NCT01941095's arm is named for tocilizumab); now `arms` with labels.
3. Should, fixed `[kind: frozen-text]`: the attribution hashed into every record said every response was stored and named the version request's date; reworded to what is stored.
4. Should, fixed `[kind: unchecked-pair]`: "no request after a stop; all within the deadline" was enforced only while searching; the build and the read now re-check it.
5. Should, fixed `[kind: trust-boundary-clock]`: `retrieved_at` (app clock) was compared with the database clock with no allowance; 5 minutes now.
6. Should, fixed `[kind: limits-disagree]`: a candidate's read at the caps (5 × 23 MiB, base64) passed neon-http's 64 MB response; an 8 MiB per-search byte budget and a module assert tie the constants.
7. Should, fixed `[kind: overclaim]`: a page with `totalCount` 0 that listed an id was recorded as `zero_matches`.
8. Should, fixed `[kind: missing-test]`: about 100 checks survived deletion (capture-input rules, study rejections, the export's guarded-insert refusal, orphan artifacts on refusal); tests T6, T12–T15 target them. The deletion run was not repeated after the fixes, so the remaining survivors are not counted.
9. Nice, fixed: `data_timestamp` checked by shape only `[kind: date-validation]`; redirects followed `[kind: provenance]`; a page listing more than `page_size` ids threw instead of being recorded `[kind: unbounded-input]`; no index on `run_id` `[kind: scale]`; wording on stopped statuses `[kind: wording]`; four dead checks `[kind: lean]`; the Gate B test hard-coded the disease id `[kind: held-out-leak]`.
10. Not fixed, roadmap: the CT.gov licence is not scoped by source and 007b's terms carry no attribution `[kind: rights-scope]`; a rejecting or hung halt read loses the capture `[kind: catch-loses-data]`. The independent registry checks were run by the main session at the demo `[kind: gate-gap]`.

`ponytail-review` ran on the final diff, fixes included, before the code commit and found nothing further.

## Completion Learnings

- A registry search is a query match, not a finding: ClinicalTrials.gov's `query.cond` and `query.intr` expand terms, so 4 of the 14 studies listed for azathioprine and rheumatoid arthritis list another condition and 9 name no azathioprine intervention. Re-derive the match from the record and keep the unmatched ones; an arm's type is the arm's, not the drug's role.
- Keep "what happened to each request" apart from "what the registry said": a timeout, an inaccessible page and zero matches only stayed distinct because the outcome is derived from per-request states, and `total_count` is null, never 0, when page 1 was not parsed. A halt between retries and a page listing ids with `totalCount` 0 were the two places this slipped.
- An invariant the producer enforces is half a pair until the consumer re-checks it: the search stopped after a halt and kept to its deadline, but the build accepted a capture that did neither until the review. Stored request metadata is input to the rebuild, so the read checks it too.
- Limits need to agree across layers you do not own: the per-search caps fit each save, but five searches read back in one statement passed neon-http's 64 MB response. Tie such constants with a module assert.
- Promoted: date-validation → tigerstyle §8 ("A date is checked as a date"; it recurred after 009's free-text date comparison). unchecked-pair, dropped-data, contract-drift, frozen-text, limits-disagree, overclaim, missing-test and wording recurred and are already promoted (§4.5, §4.6, §4.3, §8, §3, §8); each instance is locked by a test. trust-boundary-clock, held-out-leak, unbounded-input, provenance, scale, rights-scope and catch-loses-data are first occurrences, locked by tests or on the roadmap; lean is taste and not promoted.
