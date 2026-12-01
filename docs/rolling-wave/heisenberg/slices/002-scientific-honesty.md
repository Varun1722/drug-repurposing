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

## Review Notes

- None yet.

## Completion Learnings

- None yet.
