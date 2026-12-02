---
slice: 002-scientific-honesty
status: pending
created: 2026-12-01
updated: 2026-12-02
---

# 002. Make scores and status labels mean what they say

## Purpose

Stop the app from implying certainty it does not have, before any new evidence is built on top of it. Outcome: a researcher reading any screen, chat answer or report can tell what each docking number measures, which binding-site method produced it, and what stage each compound is really in, and nothing the app says claims more than the numbers show.

## Planned pull requests

Each ID below is a pending PR. Use the [delivery table](../project.md#delivery-order) for the order across files.

### 002a

**Read one saved docking score.** Requires 001.

Read legacy database rows and summary JSON through a compatibility reader. Give the pose score its scientific name from saved run through view, chat context and report. Remove the unused positional protein confidence and misleading deck percentage.

**Review and test.** Reopen a recorded run and compare its value before and after rendering. An absent affinity stays absent. Assert that the deterministic inputs to chat and reports contain no confidence percentage.

### 002b

**Preserve the three worker scores.** Requires 002a.

Introduce named pose score, CNN affinity and Vina affinity fields through the worker event, typed reader and storage. Verify units against GNINA documentation. Prefer an additive migration and dual-read rollout pending the storage decision.

**Review and test.** Round-trip fixed worker output through empty and populated databases. Old and new payloads yield the same historical pose score. A missing score remains unknown.

### 002c

**Explain how a pose was produced.** Requires 002b.

Carry the binding-site method, box, exhaustiveness, requested and returned pose counts, CNN mode, seed and engine version through one job into a saved result.

**Review and test.** Replay a recorded job through save and reopen. The displayed pocket method matches the worker and a legacy result with missing settings displays unknown.

### 002d

**Classify compound status in reports.** Requires 002a.

Distinguish investigational, withdrawn, unknown and other stages. Qualify regulator and indication wording. Correct prompts and stale documentation with the related behavior change.

**Review and test.** Exercise every Stage with mainstream, other and absent categories. Inspect deterministic report inputs for unsupported implications. Unknown and withdrawn compounds never enter a repurposing block by default.

## Preparation notes

The earlier draft below records the affected files, migration risks, six open decisions and verification commands. Its W1–W5 ordering and combined acceptance criteria describe the original umbrella proposal. Use the PRs above for delivery. Resolve compatibility and release sequencing before changing the wire or stored format, and decide parameter placement in 002c and compound categories in 002d.

<details>
<summary>Original preparation record (1 December 2026)</summary>


Prepared 2026-12-01. Six decisions (D1 to D6, under User-Facing Decisions) are open; the contract below assumes the recommended answer to each and is marked where it depends on one.

### Behavior

- Every docking number carries its real name and unit end to end: the worker's job events, the TypeScript types, the database, the saved-run view, the chat context, the report tables and the prompts. The GNINA CNN pose score (`poseScore`), the CNN affinity (`cnnAffinity`) and the Vina score (`vinaAffinity`, kcal/mol) are separate fields. Nothing is called "confidence" and nothing is shown as a percentage. *(names are a default; storage depends on D1)*
- Each docking result records how it was produced: binding-site method (co-crystallized ligand, predicted pocket or blind), box centre and size, exhaustiveness, number of poses, CNN mode, seed and GNINA version. A reopened saved run still has it. *(placement depends on D3)*
- The invented per-protein "confidence" (`90 - i * 5`) no longer exists in the data.
- Compound classes keep unknown, withdrawn, investigational and preclinical apart, and the report stops presenting withdrawn or unknown-stage compounds as "novel" candidates. "Approved" is labelled as any regulator per ChEMBL, and "mainstream for this disease" is labelled as the literature review's claim, not a verified indication. *(depends on D4)*
- Report, paper, analysis and chat prompts no longer ask the model for clinical implications or confidence figures. The report states what the numbers do not show. *(depends on D5)*
- The five stale statements named in `docs/house-md-v2-plan.md` section 3 are corrected without settling the open science questions behind them.

### Acceptance Criteria

- A search of `heisenberg/` and `services/docking/` finds no `confidenceScore`, `confidence_score`, `confidenceRaw` or `confidence_raw`, apart from the migration history and a documented compatibility reader if D2 keeps one.
- A fixture test follows one recorded worker result through the types, a database row, the saved-run view, the chat context string and the report overview strings, and asserts each name and unit. A second assertion fails on `% confidence` or a docking score under a "confidence" label.
- A static test scans every `prompts/**/*.prompt` file and fails if a docking score is called "confidence" or if a prompt asks for clinical or safety implications.
- An exhaustive table test covers all seven `Stage` values with "mainstream", other and no category. Withdrawn and unknown never land in a candidate block of the report input.
- A pytest (local) covers the worker's result shaping: the three scores and the full parameter set come out of fixed GNINA output, with no Modal or `gnina` needed.
- The migration applies to an empty database and to a copy that has saved runs, and keeps their score values.
- The docs search for the old phrases comes back empty, and the TxGNN checkpoint discrepancy is recorded as open for slice 004.
- `pnpm test`, `npx next typegen`, `npx tsc --noEmit` and `pnpm build` pass.

### Verification

- The tests above, the type check and the build, as in CI (`.github/workflows/web-tests.yml`).
- Before and after fixtures of the deterministic text the app sends to the model (overview tables, chat context). Model-written prose cannot be checked by a script, so it is reported as not covered, unless D5 adds an output scan.
- Optional, paid, asked first: one live run after the Modal redeploy to read the real worker events and one real report. Cost to be estimated before it runs.

### Expected Intermediate State

- Each chunk leaves tests and the type check green. The worker chunk can merge before the TypeScript chunk if the TypeScript reader accepts both field names (D2). Without that, the worker, migration and web deploy must go in one agreed order.

### Likely Approach

1. W1 worker (Python): rename fields, carry the box method and run parameters, add `cnnAffinity`, pull result shaping into a function that needs no Modal, add the pytest.
2. W2 data path (TypeScript): rename through `types.ts`, `run-session.ts`, `runs.ts`, `run-view.ts`, `run-expansion.ts`, `display-types.ts` and the four routes; one drizzle migration; delete the dead `Protein.confidence`.
3. W3 stage classes: widen `classifyCompound`, regroup the report input, add the input to the report prompt.
4. W4 wording: chat context, analysis payload, the prompts, the `/deck` mock number, the banned-wording tests (and the output scan if D5 says yes).
5. W5 docs: the five statements and the two problem-statement lines.

### Execution Fit

- Suggested owner: agent, with the user deciding D1 to D6 first.
- Reason: broad but well-bounded edits with a compiler and a test suite as judge.
- Human handoff: run `pnpm db:migrate` and `modal deploy` (both are by hand today), and approve any paid live run.
- Agent fallback: W1 and W5 can go to a second worktree because they touch no web files. The rename pass is mechanical (the type check is the judge) and a cheap model can do it from an exact name map. The classifier, prompts, migration and doc wording need a stronger model.
- Timebox: two sessions. The plan called this small to medium; the count below says medium.

### Parallel Work Chunks

- W1 (worker) and W5 (docs) are independent of everything else.
- W2, W3 and W4 touch the same routes and tests, so they run in order: W2, then W3, then W4.

### Scope Boundaries

- Included: `services/docking/gnina_worker.py` and its first test; the 20 TypeScript files that name the docking score (about 47 lines, 8 of them tests); `lib/db-schema.ts` plus one migration; `lib/stage.ts` and the report input; the prompts that mention docking scores, confidence or clinical implications; `app/deck/page.tsx` (public page, mock "Confidence 87%"); `docs/problem-statement.md`, `docs/stage1-spec.md`.
- Excluded: any change to how docking results are ranked (stays by pose score, now labelled; ranking comparison is slice 014); typed evidence and missingness records (007); validating the TxGNN checkpoint (004); checking indications against real data, so "mainstream" stays a literature label until 010; the binder-design pages, whose "structural confidence" means named metrics (pLDDT, ipTM); a Python CI job (see D6).

### Risks

- Three deploy surfaces move by hand and separately: the Neon migration, `modal deploy`, and Vercel. A rename breaks whichever one goes first unless D1 and D2 are answered for it.
- Saved runs hold the old names in two places: the `docking_results.confidence` column and `runs.summary.top[].confidence` JSON. Old rows must still open.
- The checks guard the text the app sends to the model and the prompt instructions, not what the model writes back.
- "Mainstream" is still the literature review's label. Relabelling it is not verifying it.
- The worker has no tests and CI runs no Python. New worker code is covered only where someone runs pytest.
- One ranked table mixes scores from different binding-site methods. This slice reports the method; it does not fix the comparison.
- Deploying the worker also closes the open item from slice 001 (the old `dock` endpoint on Modal).

### User-Facing Decisions

Recommended answers first. None is settled until the user says so.

- D1. Stored data: rename the database columns and back-fill the saved-run JSON (recommended), keep the column names behind a mapping, or add new columns and drop the old ones later.
- D2. Rollout: accept a short break window with a fixed order, or let the TypeScript reader accept both field names for one release (recommended for the Modal to web wire).
- D3. Where run parameters live: on each docking result in a new nullable column plus the job event (recommended), or only in the event, or wait for 007's manifest. And whether blind-site results get a visible "lower trust" flag.
- D4. Compound classes: six in the classifier and four report sections (recommended), or fewer. How "mainstream" and "any regulator" are labelled.
- D5. Report claims: replace "Clinical Implications" with "What these numbers do not show", drop the model's own "confidence level" column, and add a warn-only scan of the generated report (recommended), or change the prompts only.
- D6. Process: branch from `feat/new-agent` (has 001, 6 commits ahead of `develop`) or wait for `develop`; local pytest only, or a Python CI job.

## Readiness Notes

- Grounded in the shaped plan (`docs/house-md-v2-plan.md`, plan id S0), the learnings from 001, and a targeted search of the files this slice touches. It is a scope check of this slice, not a code review.
- Depends on: 001 (done). Relative size: medium.
- Milestone: A (v1 candidate generation). Slice cross-references were renumbered on 2026-12-01 when the roadmap was regrouped into milestones.
- Findings that change the plan's draft:
  - The worker already knows the binding-site method (`box["method"]`) and drops it. It also captures CNN affinity per pose and surfaces it nowhere.
  - `Stage` already has `unknown` and `withdrawn`; `chembl.ts` separates them with care. The collapse is only in `classifyCompound` and the report prompt that calls section C "Novel / Research Compounds".
  - `Protein.confidence` is dead data: the screen that drew it is gone.
  - The score lives in a database column and in saved JSON, so a rename needs a migration.
  - Of the five stale doc statements, two are narrower in the docs than the plan says. `stage1-spec.md:201` already limits the "does not generalise" claim to five zero-edge diseases; the edit is a rewording, not a retraction. The TxGNN smoke script defaults to `complex_disease`, seed 42, while `similar_diseases.py` and the spec use `full_graph`, seed 1; this slice records that as open.
  - `/deck` is a public page showing "Confidence 87%" beside a drug name.
- Ambition check: outcome stated; the judge is a test suite and recorded fixtures, not a model; GNINA's definitions and units are checked against its documentation during W1, not assumed; no replacement of a ranking or report format beyond labels, so a side-by-side of deterministic output is enough.

</details>

## Implementation Notes

- **002a (branch `feat/002a-read-saved-docking-score`, from `feat/new-agent`, which holds 001; `develop` does not yet).**
  - `heisenberg/lib/saved-scores.ts` is the compatibility reader. `readSavedScores` turns a stored row (`confidence`, `affinity`) into `poseScore` and `affinity`, and a missing affinity is `null`. `readSummary` reads `runs.summary.top[]` saved under either `confidence` or `poseScore`.
  - Named `poseScore` from reopened row to view (`Drug.poseScore`), chat context (`pose score 0.88`, no percentage), report tables (`Pose score` header plus one legend line), analysis payload (`pose_score`) and the prompt lines that called it "confidence" (analysis, report, paper abstract). The literature prompt's evidence "Confidence level" is not a docking number and is unchanged.
  - One rule sentence ("The pose score rates the docked pose only: never call it a confidence, never call a result "high-confidence", and never describe it as a probability that a drug binds or works.") is in the eight prompts that see docking numbers: `analysis/reasoning_decision`, `chat/answer`, `paper/abstract`, `paper/conclusion_from_full_text`, `paper/results`, `report/conclusion`, `report/methodology`, `report/results`. It was added after the first live run showed the model still writing "high-confidence" on its own.
  - Removed `Protein.confidence` (`90 - i * 5`) and the `/deck` mock "Confidence 87%".
  - `runToView` no longer turns a missing affinity into `0`; `DockingResult.confidenceRaw` is `number | null`.
  - `summary.top` is now written as `poseScore`. Nothing renders `summary.top` today, so the dual read has no screen yet.
- **Left for 002b on purpose:** the `docking_results.confidence` column, the worker event fields `confidenceScore` and `confidenceRaw`, `DockingResult`'s field names, the CNN affinity, and verifying units against GNINA documentation.
- **Found, not fixed:**
  - The worker defaults a missing GNINA affinity to `0.0` (`props.get("minimizedAffinity", 0.0)` in `services/docking/gnina_worker.py`), so a real run never stores an absent affinity as null. Only an already-null row stays null. 002b should make the worker report missing as missing.
  - `prompts/report/methodology.prompt` still says "higher = better predicted binding" about the pose score. That is a stronger claim than the score supports; check it against GNINA documentation in 002b.
  - A chat page loaded before this deploy still sends `confidence`; the route leaves that score out ("no pose score") instead of failing or guessing.
- **002b (branch `feat/002b-preserve-worker-scores`, from `feat/new-agent`, which holds 002a; `develop` does not yet).**
  - **Execution shape: local and serial.** One rename that runs wire to types to storage with the type check as judge, so there was no disjoint ownership to hand out. Two pieces went to subagents: the GNINA documentation lookup (a cheap fetch agent) and the final review.
  - **Decisions taken here, not settled with the user (change them and the code follows):** D1 additive migration, old columns kept as mirrors and dropped by a later migration; D2 the web reads both worker shapes and the worker sends only the new one; a missing number is `null` everywhere; a ligand for which GNINA wrote no pose score fails with an error event instead of getting one (the pose score is the ranking key).
  - **Worker (`services/docking/gnina_worker.py`).** Three plain functions that need no Modal or `gnina`: `shape_pose` (reads the three SDF properties, `None` for absent or not a finite number, never `0.0`), `shape_result` (best pose by pose score, a pose with none ranks last and cannot be best) and `result_event_fields` (one ligand's entry in the job events). Events and every pose now carry `poseScore`, `cnnAffinity`, `vinaAffinity`. `GNINA_SCORE_PROPERTIES` and the comment above it say what each number measures.
  - **Units, checked against GNINA's own text (a cheap fetch agent read the GNINA README and the 1.0 and 1.3 papers).** `CNNscore` is the CNN's probability that the pose is a good one, within 2 Å RMSD of a true pose (1.0 paper, Methods): documented. `CNNaffinity` is a pK, higher = tighter (1.0 paper, Methods): documented. **`minimizedAffinity`'s unit is not stated in the README or either paper**, so "kcal/mol, more negative = tighter" is the Vina/smina convention and is labelled as unverified in the code, the README and the panel comment. The UI tooltip on the Vina number still says kcal/mol.
  - **Wire (`lib/saved-scores.ts`, `lib/dock-jobs.ts`).** `readDockStatus` accepts a status response with the new names, the old ones (`confidenceScore`, `confidenceRaw`, no CNN affinity) or a mix, and `pollDockJob` applies it, so the status route and the saver of a finished job both see only the new names. A result with no pose score under either name is dropped, not given one. The `analyze`, `report` and `expand` routes read their request bodies through the same function, so a page opened before the deploy can still ask for a report instead of crashing on `undefined.toFixed`.
  - **Types.** `DockingResult` is now `poseScore: number`, `cnnAffinity: number | null`, `vinaAffinity: number | null`. The panel's `DockMetrics.affinity` became `vinaAffinity`, because it would otherwise sit next to a `cnnAffinity` and mean one of them without saying which. The CNN affinity is saved but not shown on any screen.
  - **Storage.** Migration `0004_named_docking_scores.sql` adds nullable `pose_score`, `cnn_affinity`, `vina_affinity` to `docking_results` and copies each old row's `confidence` to `pose_score` and `affinity` to `vina_affinity` (the CNN affinity was never saved, so it stays null). `saveDockResults` writes the three real columns and still writes the legacy `confidence` and `affinity` (the first is NOT NULL), so a web build from before the migration reads new rows. `readSavedScores` prefers the real columns and falls back to the legacy ones; the two sorts (`getRunDetail`, `refreshDockSummary`) use `coalesce(pose_score, confidence)`.
  - **Wording.** `prompts/report/methodology.prompt` said the pose score means "higher = better predicted binding"; it now says the network rates the pose more likely to be a good one (within 2 Å of a true binding pose) and not how strongly the drug binds. `lib/prompts.generated.ts` regenerated.
  - **Docs.** `services/docking/README.md` has the three-score table, the null rule and the deploy order.
  - **Rollout order matters: Neon migration (`pnpm db:migrate`), then the web deploy, then `modal deploy`.** A web build that is newer than the database cannot reopen saved runs (the run query asks for the new columns, so it fails with a 503) and cannot save results (the saver reports a warning and never throws, so the job stays "running"). A worker deployed before the web build sends names the old build does not read. `modal deploy` should also wait until no docking job is in flight, because a job that straddles it can pair the old orchestrator with new per-ligand containers, which use different result keys.
- **Found, not fixed (002b):**
  - Per-pose keys in saved `poses` changed from `cnn_score`, `cnn_affinity`, `vina_affinity` to the three real names. Nothing reads them, so rows saved before keep the old keys unread; a reader will be needed if a later slice shows poses.
  - A browser tab opened before the deploy and still polling a job when it lands sends old names (handled) but reads new names from `/api/dock/status`, which it does not understand. Reload the tab; there is one user and the window is one job long.
  - `prompts/report/conclusion.prompt` still asks for "the strongest predicted binding" from pose-score data. That is the same overstatement and belongs to 002d's wording pass.
  - The legacy `confidence` and `affinity` columns are dropped by a later migration, once nothing older than 0004 is deployed. That is not part of this PR. That migration must first re-run `UPDATE docking_results SET pose_score = confidence, vina_affinity = affinity WHERE pose_score IS NULL`, because an older web build keeps writing rows with the real columns empty until it is gone.
  - Rows saved by the old worker may hold a fake `0.0` Vina affinity (the old worker turned a missing score into `0.0`, as 002a found). The migration copies it to `vina_affinity` as 0, and it cannot be told apart from a real 0. Historical affinities of exactly 0 should be read as unreliable.

## Test Notes

- **002a:** `heisenberg/tests/saved-score.test.ts` (11 tests, on a real Postgres through PGlite, the real route handlers and a stubbed model).
  - Reopens a recorded run and compares one value in the database row, the table row, the kept result and the panel metrics.
  - An absent affinity stays `null` through reopen and into the panel.
  - Chat, report and analysis requests, read from the body sent to the model, contain no `confiden…` and no percentage. The eight docking prompts must contain the rule sentence, and no prompt in the analysis, chat, paper or report folders uses "confidence" outside it.
  - Summaries saved as `confidence` and as `poseScore` read the same; an entry with no score is dropped, not invented.
  - Each of seven old behaviours was put back one at a time and the matching test failed.
- Whole suite: 566 pass (555 before), `npx tsc --noEmit` clean, `pnpm build` passes. Node 22 is required (`engines`); the Homebrew `node` on this machine is 25.9.0 and fails to start, so the commands ran with `/opt/homebrew/opt/node@22/bin` first on `PATH`.
- **Live check (2 December 2026, once, by hand):** the real chat, analyze and report handlers against GLM-5.3 (reasoning set to low), two fixture drugs, an in-memory database. Five calls, all HTTP 200, about 40 seconds, 2,651 prompt and 3,181 completion tokens. The model used "pose score" throughout, labelled its tables "Pose score", and the chat answer said the score "is not a probability that the drug works". It still wrote "high-confidence predicted binding mode" twice in the report (once under "Clinical Implications") and "how confidently the docking model predicts" once in chat. A script cannot catch that, and the second belongs to 002d's "Clinical Implications" change. No Modal, Neon or Clerk was used.
  - **After the rule sentence was added, two more live runs** (same setup, 5 calls and about 6,100 tokens each): no line in the chat answer, the analysis or the report mentioned "confidence" or a percentage. Both chat answers called the score a pose-quality rating and said it is not a probability that the drug binds. Two runs is a small sample of a model that varies; the "Clinical Implications" section still appears in the report and is 002d's.
- Not covered: the browser screens against a real saved run (needs Clerk and a database), and any live Modal docking run (the worker is unchanged in 002a).
- **002b:** `heisenberg/tests/worker-scores.test.ts` (13 tests) and `services/docking/tests/test_scores.py` (17 tests, Python 3.11 through `uv`, no Modal, `gnina` or RDKit: `conftest.py` stands in for Modal).
  - **Fixed worker output, shared by both sides.** `services/docking/tests/fixtures/gnina_outputs.json` is a fixed GNINA output as RDKit's `GetPropsAsDict()` reads it (two ligands; one pose with no `CNNaffinity`, one ligand with no `minimizedAffinity`). The Python test builds the job event from it with the worker's own functions and asserts it equals `worker_events.json`. The web test feeds that same file through the reader, the database and the views, so the two sides are tied to one recorded event. It is shaped like real output but was not produced by a real `gnina` run.
  - Worker: three numbers under real names; absent, text that is not a number, `nan` and `inf` give `None`; a real `0.0` stays `0.0`; best pose chosen by pose score and its own three numbers reported; a pose with no pose score ranks last; no pose score at all raises; the event and every pose use only the real names.
  - Web, empty database: each score in its own column and mirrored in the legacy columns; a missing score is `null` in the real and the legacy column; the same three numbers in the view and the results panel.
  - Web, database that already had saved runs: the schema is built up to 0003, two rows are saved the old way, 0004 is applied. Each row has its pose score and Vina score under the real names, the CNN affinity is `null` (not 0), a never-saved affinity stays `null`, and an old row and its migrated copy read as the same scores. A row an older web build writes after the migration (real columns empty) still reads, sorts and summarises. A migrated row saved again fills in the real columns.
  - Web, old and new payloads: the frozen old-format event and the recorded new one give the same pose score; the old Vina score is kept and the CNN affinity is `null`; the same through the `complete` event and through `saveFinishedDockJob`; a pose score of exactly 0 is kept and a result with none is dropped; a request body with the old names still gets a report.
  - Each of seven old behaviours was put back one at a time and the matching test failed: worker default `0.0`; reader ignoring the old name; a missing CNN affinity becoming 0; a missing Vina score becoming 0 in the legacy column; migration without the backfill; the report route not reading old names; the sort ignoring the legacy column.
  - One of my own tests was wrong first: it reused one job id, and the job insert ignores a repeated id, so three of four saves did nothing. Fixed with an id per test.
- Whole suite: 579 pass (566 before), 17 worker tests pass, `npx tsc --noEmit` clean, `pnpm build` passes (Node 22 first on `PATH`, as in 002a). A blanket rename of `confidenceScore` also rewrote a string in a 002a test that asserts the old name is absent; caught by that test failing and restored.
- **Live check, 2 December 2026** (the real Neon database from `heisenberg/.env`, the real Modal workspace, real GNINA; the job was Aspirin and Ibuprofen against `8A27.pdb`, about 30 seconds each time):
  - Old worker, as deployed since 23 September: its events carry `confidenceScore` and `confidenceRaw` only, and no CNN affinity. The new web client read them as `poseScore` 0.2529161 and 0.3528585, Vina -5.17123 and -7.59927, CNN affinity `null`.
  - New worker, started with `modal serve` on a temporary URL (the deployed app was not touched): the same two ligands got the same pose scores and Vina scores as the old worker (all 10 poses of each, number for number) plus the CNN affinity (4.7569217682 and 5.7832984924), which equals the old worker's per-pose `cnn_affinity` for the best pose. Every pose uses only the three real names.
  - Neon, migration 0004: two old-shaped rows were inserted into a temporary run first, then `pnpm db:migrate` applied 0004 (5 rows in `drizzle.__drizzle_migrations`). `pose_score` and `vina_affinity` were filled from the two legacy columns, `cnn_affinity` stayed `null`, a never-saved affinity stayed `null`, and the web app read them back in the same order with the same numbers. The new worker's results then saved into all five columns, and the old worker's events saved over them kept the same pose score with a `null` CNN affinity. The temporary run was deleted: `runs` is back to 1 row and `docking_results` to 0.
  - Left applied: **0004 is now on that Neon database.** It is additive, so a web build from before it still works against it. The temporary Modal app was stopped; the deployed `gnina-worker` was not redeployed, so production still runs the old worker.
  - Also seen: the old worker did record a CNN affinity per pose in `allPoses` (`cnn_affinity`); only the per-ligand event field was missing. Rows saved before 0004 therefore still hold a CNN affinity in their `poses` JSON, which no reader uses. Reading it would be a separate, small change.
- Not covered: `modal deploy` of the new worker (it would replace the live one, and a web build from before this slice cannot read its names); the web deploy; the browser screens against a real saved run (needs a signed-in Clerk session); the unit of `minimizedAffinity` (not stated in GNINA's published text).

## Review Notes

- **002b, 2 December 2026.** One local contract pass plus one independent reviewer (a mid-cost model, read-only, given the diff and the contract but not my conclusions). One reviewer was enough: the diff is a migration and a wire format but mostly mechanical, and every claim in it was already tested by putting the old behaviour back.
  - **No important findings.** The reviewer found no path where a missing number becomes 0, no case where the Python shaping raises or mis-ranks, and `coalesce(pose_score, confidence)` never returns null (the legacy column is NOT NULL). It walked the rollout combinations: old or new web build with a migrated database and old or new worker all work, except two that break by design: a new web build on an unmigrated database, and an old web build with the new worker. Only migration, then web, then `modal deploy` is safe.
  - **Acted on.** The README gave only "web, then worker"; it now says migration first and `modal deploy` only with no job in flight. The notes above now say a web build ahead of the database also cannot reopen saved runs, that the later column-dropping migration must re-run the backfill for rows older builds wrote, and that historical Vina affinities of exactly 0 are unreliable. `refreshDockSummary` selects a raw SQL expression, which skips the number mapping a typed `real` column gets; it now uses `.mapWith(Number)`. A generated `next-env.d.ts` change from my build was reverted.
  - **Kept as it is, on purpose.** The `methodology.prompt` rewording was flagged as outside the four contract items. It stays because 002a's notes assigned it to 002b ("check it against GNINA documentation in 002b") and the 002b contract says to verify against GNINA documentation. The stale browser tab that is mid-job when the deploy lands is not given old-name aliases in `/api/dock/status`: that would keep the misleading names on the wire, which this slice removes. One user, one job long, reload fixes it.

## Completion Learnings

- None yet.
