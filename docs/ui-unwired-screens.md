# UI screens that are not connected to a backend

30 November 2026 · Review list, nothing here is deleted

The UI came from the `ui-design` clone and is ahead of the backend. These screens **render and work on mock data only**. Nothing in the backend calls them and nothing in them calls the backend. They are kept as they are on purpose: some will get a backend later, and some may turn out not to be useful. Use this list to look at each one and decide.

"Mock seam" is the single place where a real backend would plug in. Paths are under `heisenberg/components/sections/chat-app/` unless noted.

| Screen | Route | What it shows | Where the fake data comes from (mock seam) | Backend it would need | Your call |
|---|---|---|---|---|---|
| Target analysis panel | `/chat/[id]` (Target Analysis tool) | UniProt entry, domains, binding sites, hotspots, AlphaFold link, structure viewer | `target/target-backend.ts` `analyze()` returns one canned MDM2 result after a 4 s pause | UniProt + AlphaFold + PDBe lookup returning the `TargetResult` shape | keep / build / remove |
| Binder campaign and binder run | `/chat/[id]` (inside the target panel) | Engines, budget, binder length, hotspots, cost estimate, run timeline | `target/target-store.ts` (`estimate`, drafts) and `target/binder-run.ts` `runAt()` (always ends "failed" at 38 s) | A de novo binder design service; GPU | keep / build / remove |
| Binder runs list | `/binder-runs` | Static empty state | None. It does not read the binder-run store | Needs the two above first | keep / build / remove |
| Molecular dynamics card | `/chat/[id]` (Molecular Dynamics tool) | Upload or sequences, progress, RMSD chart, results, trajectory viewer | `md/backend.ts` points at `md/mock-backend.ts` (one line to swap) | An MD service: submit, status, events, stop, artifact; GPU | keep / build / remove |
| Scientific Report planning flow | `/chat` (Scientific Report mode) | Clarifying questions, a generated plan, feedback, accept | `research-store.ts` and `research-content.ts` (two hard-coded questions, canned plan) | A plan-generation route (LLM questions per query) plus plan storage | keep / build / remove |
| Research running view | `/chat/[id]` (a research conversation) | 5-stage ring, activity line, progress | `research-store.ts` `startTimeline` (timers; ends "failed" after 9 s, never succeeds) | Replaced by the real pipeline in slice 6 | slice 6 |
| Papers (Specimens) | `/papers` | Static empty state | None | Undecided what it should hold | keep / build / remove |
| Shared Research | `/shared-chats` | Static empty state | None | Shareable run links (public read route) | keep / build / remove |
| Share popover | inside a research conversation | Private / link toggle, copy | Local UI state only | Same as Shared Research | keep / build / remove |
| Balance and plan | sidebar user menu | `$20.00 USD` and "Free Trial Plan" | `content.ts` constants (the name and sign out are real Clerk since slice 2) | Balance stays a display; the per-run cap is the real limit | decided |
| Notifications bell | `/chat` | Popover | Placeholder content | Undecided | keep / build / remove |
| Segment Anything, Track Video tools | `/chat` tools menu | Tool chips | Chips only, no flow behind them (to verify) | Not on any roadmap | keep / build / remove |

## Already planned to be wired (not on this list)

These are mocks today but slices 3 to 6 of [ui-integration-plan.md](ui-integration-plan.md) connect them: new chat and streaming replies (`conversation-store.ts`), the conversation list and Research Center (the `runs` API), the report view, login (Clerk), and the new control panel for the drug table and docking.

## How to use this list

- Check each screen in the running app. Every one of them still works on its mock data.
- Mark the last column. I will only change a screen if you tell me to.
- When a backend piece lands, swap the mock seam in the table. The screen stays as it is.
