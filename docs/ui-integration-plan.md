# UI integration plan — draft for review

30 November 2026 · No code changed · Written from a read of `heisenberg/` at `develop` (d50dd4b) and `~/Desktop/Experiments/ui-design/clone`

> **Update 2026-12-01:** the old single-page UI (`/legacy`) and the `/results-preview` review page were removed, with their components. Sections 10 to 15 describe them as they were when written.

**Governing constraint (your instruction):** nothing from the `ui-design` folder is dropped or deleted. The design is the specification. The backend grows to meet it. Where the backend has nothing to offer a screen, that is a question for you, not a licence to cut the screen.

This is a proposal. Section 7 lists what I need from you before any of it starts.

## 1. The two sides

**Design — `ui-design/clone`.** Next 16, React 19, **Tailwind v4**. A marketing site plus a full chat application: sidebar, composer, streaming message thread with a trace deck, research planning flow, NGL structure viewers, a target/binder campaign panel, and a molecular-dynamics tool card. Roughly 100 components. Every byte of data in it is mocked — no `/api` directory, no auth, no fetch to any server.

**Backend — `heisenberg/`.** Next 16, React 19, **Tailwind v3**. A working disease-first pipeline: 13 API routes, two SSE streams, Clerk auth on every route, a Neon/Drizzle run store, an async docking job model on Modal, Sentry and Langfuse wiring, and a test that fails if any route forgets `requireUser()`. Its own UI is three resizable columns of shadcn defaults.

The asymmetry: **the design is a shell with no engine, the app is an engine with no shell.** Their feature sets only partly overlap.

## 2. Direction of the port

**The clone becomes the frontend in full; the backend moves to it.**

Given the constraint, this is the only direction that works. Porting the design *into* `heisenberg/` would mean translating Tailwind v4 down to v3 and re-deriving every component — which is exactly the process that loses detail. Instead:

- `clone/src/**` moves across intact: Tailwind v4, `globals.css`, `@theme inline`, every section, the marketing page, the auth layout, all three NGL viewers.
- `heisenberg/`'s **backend** comes with it unchanged: `app/api/**`, `lib/**`, `drizzle/**`, `proxy.ts`, `instrumentation*.ts`, `scripts/`, `prompts/`, `tests/`. This is version-agnostic TypeScript; the Tailwind version does not touch it.
- `heisenberg/`'s **own UI** — `app/page.tsx` (1,462 lines), the seven panel components, the 70 shadcn `components/ui/*` — is retired, not ported. Its *behaviour* is what matters, and that behaviour gets rebuilt in the design's language. Section 3 is where that behaviour has nowhere obvious to go.

Net: one Next app, Tailwind v4, the clone's component tree, heisenberg's API surface underneath it.

## 3. Where the backend meets the design

### 3a. Screens that map cleanly

| Design screen | Backend today | Work |
|---|---|---|
| Sidebar, chat shell, mobile drawer, ⌘K palette | — | Pure UI, no backend. |
| New chat → composer → streaming reply with trace steps | `/api/review`, `/api/structures` emit `progress`, `proteins`, `drugs`, `warning`, `complete`, `error` over SSE | Replace `conversation-store`'s timer-driven `startRun` (lines 265–336) with `lib/sse.ts`'s `readSSEStream`. The mock already fakes this event shape. |
| Conversation list, rename, favourite, delete | `GET /api/runs`, `GET /api/runs/[id]`, `DELETE /api/runs/[id]` | A run *is* a conversation. Two new columns (`title`, `favorite`) and a migration. Delete route already exists with no UI. |
| Research Center (studies list) | Same `runs` table | A filtered view of the same data. |
| Report / assistant document | `/api/report` and `/api/paper` return markdown | Render through the design's `AssistantDocument` + `Markdown`. PDF export already exists. |
| Login page | Clerk hosted pages | Keep the design's layout, NGL ferritin panel and theme toggle; drive it with a custom Clerk sign-in instead of the inert form. |
| Marketing page, blog | — | Pure UI. Ships as-is. |

### 3b. Backend capability with no screen in the design

This is the reverse gap, and it is the one that blocks slice 1. The current app's **middle column** has no counterpart anywhere in the clone:

- the protein table (name, confidence, structure availability),
- the drug table with per-row checkboxes, select-all, and per-drug simulation status (idle / running / complete / waiting),
- the **Run GNINA** button and the docking round loop,
- **Search similar** (3D-similarity expansion),
- the approve-expansion / skip-expansion gate that the reasoning loop raises mid-run.

The design's thread is a conversation; this is a control surface. The nearest shapes it offers are `TargetPanel` (a resizable 25–75% right panel), `MdToolCard` (an inline card inside the thread) and `BinderCampaignCard`. **Question 1.**

### 3c. Screens with no backend at all

Four of the design's headline features have nothing behind them. Per your instruction none is cut, so each becomes a backend work item:

| Screen | What it needs | Notes |
|---|---|---|
| **Research running view** — 5-stage ring (Planning, Reading papers, Extracting data, Searching sources, Synthesizing), rotating activity line | Our real stages are review → structures → dock → analyze → expand → report → paper, with a user-approved expansion loop that can run 3 docking rounds | Shape mismatch, not a missing API. The mock ring is linear and always ends `failed` — it has no success state and no gate. **Question 2.** |
| **Target analysis panel** — UniProt id, gene, organism, sequence, domains, binding sites, mutagenesis hotspots, co-crystal contacts, ranked residues, AlphaFold entry + PAE image | A real target-analysis route. The mock sleeps 4s and returns a canned MDM2 JSON. `lib/pdb.ts` does RCSB lookup only. | This is `problem-statement.md`'s v2 target-first work, not built. The data sources are all public (UniProt, AlphaFold, PDBe). **Question 3.** |
| **Binder runs** — engines (pxdesign, boltzgen, rfd3, bindcraft2), budget, binder length, off-target strictness, hotspot picking, cost estimate, run timeline | A de-novo peptide binder design service | We have no such capability and it is not on the roadmap. `docs/bios-research.md` records this as BIOS's product; `problem-statement.md:86` lists de-novo design as out of v1. **Question 4.** |
| **Molecular dynamics card** — submit (complex PDB or sequences), depth, poll status + events, stage progress, interface-RMSD chart, MM-GBSA ΔG, H-bond occupancy, movie mp4, trajectory viewer | An MD service behind `submit` / `status` / `events` / `stop` / `artifact` | The seam is already a clean interface (`md/md-types.ts:69`) with the live REST contract documented in `ui-design/docs/chat/authed/MD-RECON.md`. MD needs GPU; our docking worker is deliberately CPU-only (`--no_gpu`). **Question 4.** |
| **Scientific Report planning flow** — clarifying questions → generated plan → feedback → accept | A plan-generation route and plan storage | Genuinely good and we have no equivalent; the app goes straight from a disease name to a review. **Question 5.** |
| **Papers / Specimens, Shared Research** | Static empty states in the clone too | Nothing to preserve yet, but the nav entries stay. What should they hold? |

## 4. The seams that make this tractable

The clone was built with swap points:

- `MdBackend` (`md/md-types.ts:69`) and `TargetBackend` (`target/target-backend.ts:9`) are real interfaces with mock implementations behind a one-line wiring file (`md/backend.ts:4`). Either can be pointed at a live service without touching a component.
- `conversation-store.ts` is a `useSyncExternalStore` module store; `startRun` is the single function a real stream replaces.
- `Composer.onSend(text, mode, {depth, autonomy}, toolId)` is the one send seam for every flow.
- `binder-run.ts`'s `runAt(elapsedSec)` is a pure function of elapsed time, with a comment saying a real service replaces it with job polling — the same shape as `lib/dock-polling.ts`.
- Persistence is sessionStorage throughout, all of it replaced by the `runs` tables.

## 5. Proposed slices

Each ends in something mergeable. 1–5 need no new science.

1. **Monorepo move.** Bring `clone/src/**` in as the app; bring `app/api/**`, `lib/**`, `drizzle/**`, `proxy.ts`, `instrumentation*`, `prompts/`, `scripts/`, `tests/` alongside it. Tailwind v4, one `package.json`, CI green, every design route still renders on mocks. No behaviour change.
2. **Auth.** Clerk middleware over the `(chat-app)` group, `UserButton` into the design's `UserMenu`, custom sign-in behind the design's login layout. The route-coverage test keeps passing.
3. **Conversation = run.** Swap `conversation-store`'s sessionStorage for the runs API; sidebar list, `/chat/[id]` reopens a saved run, rename/favourite/delete.
4. **Live streaming.** `startRun` → `readSSEStream` against `/api/review` and `/api/structures`; real events drive the trace deck and phases. **At the end of this slice the new UI is the real product.**
5. **Control surface (decided: right panel).** A resizable right panel in the `TargetPanel` style holding the protein table, drug table with checkboxes, per-drug docking status, Run GNINA, Search similar, and the approve/skip-expansion gate.
6. **Run view (decided: keep the ring).** Extend the 5-stage ring with our real stages, a success state, a paused-for-approval state, and a docking-round indicator (round N of 3).
7. **Planning flow backend (decided: build).** A plan-generation route (clarifying questions → objective + tasks), feedback regeneration, and plan storage on the run.
8. **Target analysis backend (decided: build).** UniProt + AlphaFold + PDBe behind the existing `TargetBackend` interface, returning the `TargetResult` shape the design already renders.
9. **MD service (decided: build).** `submit` / `status` / `events` / `stop` / `artifact` behind `MdBackend`. Blocked on the GPU question below.
10. **Binder design service (decided: build).** Engines, budget, hotspots, cost model, run timeline. Blocked on the engine and compute questions below. Largest and least certain; last.

## 6. Risks

- **6.1 Tailwind v4 is now the target.** The backend code is unaffected, but anything of heisenberg's that we *do* want to keep visually must be rebuilt, not copied. I've assumed none of it is kept.
- **6.2 Provenance.** The clone is a deliberate visual reproduction of bio.xyz, rebranded HOUSE; the recon docs say so plainly. Nothing is being deleted per your instruction — but before this is public-facing, I'd want your call on how close is acceptable. **Question 6.**
- **6.3 Fonts.** twkEverett is a commercial foundry font, not shipped; `layout.tsx` already substitutes Space Grotesk. Keep the substitute or licence the original.
- **6.4 Two viewer libraries.** The design uses NGL in three places; heisenberg uses 3dmol in one. The 3dmol viewer is part of the retired UI, so NGL wins by default.
- **6.5 Browser-driven pipeline.** `app/page.tsx` drives the whole run from the browser. Roadmap item 2 and the uncommitted `house-md-v2-plan.md` both want that on a durable server workflow. A UI rewrite is the natural moment, but doing both at once doubles the change. I'd keep the browser controller through slice 5 and move it after.
- **6.6 MD needs GPU.** Our Modal docking worker is CPU-only by design and by budget. `house-md-v2-plan.md` states "no GPU dependency for the first milestone".

## 7. Decisions so far

| # | Question | Decision |
|---|---|---|
| 1 | Where the drug table, Run GNINA, docking status and expansion gate live | Right panel, `TargetPanel`-style |
| 2 | Run view with gates and rounds | Keep the 5-stage ring; add real stages, success state, paused-for-approval state and a round indicator |
| 3 | Backends with no implementation | Build all four: target analysis, planning flow, MD, binder design |
| 4 | Provenance of the bio.xyz look | Make-it-ours pass before anything public; nothing in `ui-design` is deleted |

## 8. Decisions from the follow-up questions

| # | Question | Decision |
|---|---|---|
| 1 | GPU for MD and binder design | GPU functions on Modal, kept separate from the CPU-only repurposing and docking path |
| 2 | MD engine | **Deferred.** Kept as a discussion point (section 9) |
| 3 | Binder engines | **Not decided.** Kept as a discussion point (section 9); the UI engine list is untouched until then |
| 4 | Budget | Hard per-run cap; the design's `$20.00 USD` balance stays a display, not a wallet |
| 5 | Planning questions | LLM-generated per query, in the design's shape (category, priority, text, rationale) |
| 6 | Finished run view | Report in the main area plus the ranked drug table in the right panel |
| 7 | Selection during a docking round | Locked until the round ends |
| 8 | Shared research, Papers/Specimens | Stay as empty states; share popover stays visual |
| 9 | Make-it-ours pass | Replaceable: marketing copy, pentagon and pixel-grid motifs, icons and wordmark, landing page section order |

## 9. Discussion points for later

Not blocking slices 1 to 8. Slice 9 (MD) and slice 10 (binder design) wait on these.

- **MD engine.** The design's contract reports `md_mmgbsa_dg`, `md_hbond_occupancy`, an interface RMSD series and `md_stable_pass`. Candidates: OpenMM (Python-native, easy to wrap as a Modal GPU function, MM-GBSA needs an add-on such as MMPBSA.py) or GROMACS (fast, heavier to package). Not chosen.
- **Binder engines.** The design lists pxdesign, boltzgen, rfd3 and bindcraft2. Several are research code; licences and weights need checking before any is committed to. Not chosen.
- **Per-run cost model.** The binder card's `estimate(draft)` is a mock marked `shortcut:`. Real per-engine unit prices wait on the engine and GPU choices.
- **Shared research.** Real shareable run links need a public read route and unguessable ids. Deferred, not rejected.

## 10. Slice 1 status (uncommitted, branch `feat/ui-integration`)

Done: the design is copied verbatim into `heisenberg/` (nothing in `ui-design/` was touched), Tailwind is on v4, and the old app is at `/legacy`.

- **Verbatim:** all of `clone/src` and `clone/public`, plus its `AGENTS.md`/`CLAUDE.md`. Design text specs are in `docs/ui-design/`; screenshots and QA dumps stay in `ui-design/docs`.
- **Replaced by the design's version:** `app/globals.css` (plus one added line: the typography plugin), `lib/utils.ts`, `components/ui/button.tsx`.
- **Hand-merged:** `app/layout.tsx` (design fonts and metadata inside `ClerkProvider`), `package.json`, `postcss.config.mjs`, `proxy.ts` (now protects `/legacy`), `components/ui/pagination.tsx` (local `ButtonProps` type), and the CI workflow (added `next typegen`).
- **Removed:** `tailwind.config.ts` (v3 only; the design's tokens cover the same names).
- **Checks:** 458/458 tests, `tsc` clean, `next build` compiles and prerenders all 24 routes.
- **Not checked:** how any page looks. The preview launcher failed to start any dev server (the existing entry fails the same way).

## 11. Clarification (after slice 1)

- The old Heisenberg UI is replaced completely. Nothing of its look is kept, and it stays at `/legacy` only until its behaviour has a screen in the new design.
- **Backend features with no screen:** I draft screens for them in the design's style (the right-hand panel from section 7). They are first drafts, changed later by you.
- **Screens with no backend:** they stay as they are on their mock data and are listed in [ui-unwired-screens.md](ui-unwired-screens.md). This replaces the earlier decision to build the target analysis, planning flow, MD and binder design backends in this plan. Slices 7 to 10 are therefore on hold, not scheduled.

## 12. Results panel first draft (uncommitted)

The right-hand panel for the old middle column's behaviour, drafted in the design's style. Presentational only: it takes the backend's own display types as props and reports actions through callbacks, so slice 4 wires data in without redesigning it.

- **Code:** `heisenberg/components/sections/chat-app/results/` (panel, protein and drug tables, expansion approval card, action bar, geometry store). No existing design file was edited.
- **Review page:** `/results-preview`, inside the real app shell. It runs on example data (`results/fixtures.ts`, clearly marked as not a real run) and a small simulation (`results/useResultsDemo.ts`). Delete the route, the fixtures and the demo hook once the panel is fed by the pipeline.
- **States covered:** reviewing literature, ready to dock, docking a round, reviewing results, needs approval, searching compounds, round complete, saved run (read-only), warnings and empty.
- **Choices made:** the old positional "confidence" bars are gone; drugs show the real GNINA pose score (0 to 1) and Vina affinity (kcal/mol) with their proper names; selection is locked while a round runs; "Search similar" is hidden on the last round.
- **Not built:** the drug detail view (clicking a docked row only logs an action in the preview), and any wiring to `/api/*`.

## 13. Slice 2 status: sign-in (uncommitted until reviewed)

- **Protected pages:** every page of the design's app (`/chat`, `/chat/*`, `/shared-chats`, `/research-center`, `/binder-runs`, `/papers`), `/results-preview` and `/legacy`. The list is `lib/protected-paths.ts`; a test fails if a page is added under `app/(chat-app)/` without being protected. Static files such as the login page's `/chat/2FHA.pdb` stay public. API routes keep their own `requireUser()` check.
- **Login:** `/login` keeps the design's layout, heading and molecule, with Clerk's sign-in box (Google and GitHub) restyled to match in place of the inert buttons and email form. Hash routing, so it stays one page.
- **After sign-in:** people land on `/chat`; a signed-in visitor opening `/login` is sent to `/chat`. The sign-in and landing URLs are set in code (`lib/auth-urls.ts`, `ClerkProvider`, `proxy.ts`), so Vercel needs no new environment variables.
- **User menu:** shows the Clerk user's name and initial, and Sign out works. The plan label and `$20.00` balance stay placeholders.
- **Sign-in checked:** the signed-in flow (sign-in, landing, user menu) was confirmed working by you after this section was written.
- **Design files edited:** `chat-auth/LoginPanel.tsx` (inert controls replaced), `chat-app/UserMenu.tsx` (real user, sign out), and `app/globals.css` (one more line: the layer order Clerk's styles need). `chat-auth/ClerkSignIn.tsx` is new.

## 14. Slice 3 status: conversation = run (uncommitted)

Saved runs are now conversations. The sidebar, Research Center, search palette, title bar and rename dialog are unchanged: they read the same store, which now also loads the user's runs.

- **Beside the mock chats.** Real runs appear in the same list as the design's mock chats, which keep working as before. The composer still creates mock chats until slice 4, so a real run is made in `/legacy` for now.
- **Database.** `runs` gains `title` (null = show the disease) and `favorite`. Migration `drizzle/0003_run_title_and_favorite.sql` is additive. **It has not been applied to Neon**: run `pnpm db:migrate` with `DATABASE_URL_UNPOOLED` set. Until then `GET /api/runs` answers 503 and the sidebar shows only the mock chats.
- **API.** `PATCH /api/runs/[id]` renames and stars a run (`{ title?, favorite? }`, title 1 to 200 characters or null). Renaming does not change `updated_at`. `DELETE` already existed.
- **Opening a run.** `/chat/[id]` fetches the run and builds the thread (the disease asked, one answer from the saved steps: paper, else report, else review, with a trace of the steps and docking) plus any follow-up chat. The results panel sits beside it, read-only. The composer is replaced by a note until slice 4; regenerate and retry are off for saved runs.
- **Rename, star, delete** take effect at once and are saved on the server; if the server refuses, the change is undone.
- **Research Center** lists saved runs from their rows. A run still marked "running" is shown as running for an hour after its last update, then as stopped, because a closed browser tab leaves it "running" for ever.
- **Design files edited:** `conversation-store.ts`, `ConversationView.tsx`, `MessageThread.tsx`, `TraceDeck.tsx`, `ResearchCenter.tsx`. New: `run-conversation.ts`.
- **Tests:** 36 new (database function, PATCH route, the mapper, the status rule). 494 pass.
- **Not seen in a browser yet.** Checking the sidebar, opening, renaming, starring and deleting needs a signed-in session and a database, so it is deferred to the merge into `develop` (decided). The database function, the PATCH route and the mapper are tested against a real Postgres (PGlite) with the real migrations.

### Checklist when merging to `develop`

1. **Apply migration 0003 to Neon before the new code is deployed.** `GET /api/runs` now selects `title` and `favorite`; deployed before the migration it answers 503, which would also break "My runs" in `/legacy`. Migrating first is safe because the migration only adds columns and the old code ignores them.
2. In the app, signed in: the sidebar lists your runs beside any mock chats; a run opens with its thread and read-only panel; rename, star and delete persist after a reload; a deleted run's link goes back to `/chat`; Research Center lists runs with the right status.
3. Open a run made before this change (it has no title): it shows its disease.

## 15. Slice 4 status: the live pipeline in the new chat (uncommitted)

- **New composer mode, "Drug Repurposing"** (decided; Fast and Deep Research stay mock). Sending in this mode creates a saved run, adds it to the sidebar, opens `/chat/[id]` and starts the pipeline. The text is the disease (up to 200 characters). Errors (daily limit, storage unavailable, too long) show under the composer and keep the prompt.
- **The controller** is `components/sections/chat-app/run-session.ts`: the original page's pipeline (review stream, structure stream, docking batches and polling, reasoning, expansion, report and paper, follow-up chat) moved out of React, calling the same API routes. `run-sessions.ts` keeps live runs per browser tab so they survive moving between pages. `app/legacy/page.tsx` is untouched and still works.
- **What the user sees:** the thread streams a trace per step (review, structures, then per docking round: docking and reading the results; expansion; report) with the review or paper as the answer; the results panel is live with the drug table, per-drug docking status and scores, the expansion approval card, "round N of 3", and the report buttons. Follow-up questions in the composer go to `/api/chat`. Selection locks while a round runs.
- **Deliberate differences from the original page:** an expansion always starts a new docking round (the original only did when the AI proposed it, so "search similar" docked under the old round number); after an expansion only the new compounds are selected (the original also kept the top five, which docked them again); drugs left out for lacking a structure are listed by name.
- **Limits, as in the original:** the run lives in the browser tab. Closing or reloading it stops the run, which is then shown as a saved run that did not finish. A server-side workflow is roadmap item 2. Follow-up questions on a *reopened* saved run still arrive later, because a saved run has no live controller.
- **Tests:** 36 new (the controller against a fake network: review, structures, docking and polling, the reasoning step, expansion approval and refusal, report, questions, failures at each step; and the two expansion rules). 530 pass.
- **Not run for real.** A real run spends OpenAI, Exa and Modal credit and needs `OPENAI_API_KEY`, `EXA_API_KEY`, `GNINA_JOB_API_URL`, `DATABASE_URL`, and the migrations applied, none of which this worktree has. Do this at the merge checklist: start a run in the Drug Repurposing mode with a small disease, approve one expansion, generate the report, ask one question, then reload and confirm the run reopens as a saved run.
