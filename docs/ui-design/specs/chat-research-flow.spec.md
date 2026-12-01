# Scientific Report research flow — Spec

> Phase 3 of the webcloner run. Visual source of truth = `docs/chat/authed/RESEARCH-FLOW-RECON.md` (verbatim class strings, measured values, copy). This file is the **build contract**: state machine, store API, files, timings, layout. Small slice → one merged spec (same precedent as `chat-scientific-report.spec.md`). Branding stays HOUSE; nothing leaves the browser.

## 1 · State machine

```
/chat (NewChat)                                  /chat/<uuid> (ConversationView → ResearchView)
 Composer[Scientific Report] --Send--> analyzing  (toast, composer locked + spinner, text kept)
   --1.8s--> questions(step 0..1) --Continue to Plan--> generating (2.6s) --> plan
   plan --Accept--> accepting ("Processing…", 1.4s) --> createResearchConversation → router.push
   (Skip planning at any of questions/generating/plan → same as Accept with the default plan)
                                                    running (≈9s, ring + activity + stages)  --> failed (terminal)
```
- Planning lives **in place on `/chat`**; the URL changes only on Accept (`router.push('/chat/<id>')`).
- A research conversation exists (and appears in Recents) only after Accept.
- Failed is terminal: header = `Complete` + full bar (source quirk), right panel appears, composer enabled-but-send-disabled.

## 2 · Data model

`conversation-store.ts` additions (additive; fast chats untouched):
```ts
export type ResearchTask = { id: string; kind: "literature"; text: string };
export type ResearchRun = {
  depth: string; autonomy: string;          // ids from CHAT_APP.research
  objective: string; tasks: readonly ResearchTask[];
  status: "running" | "failed";
  startedAt: number; endedAt?: number;
  stage: number;                            // 0..4, active stage icon
  activityIndex: number;                    // index into RESEARCH_FLOW.activity
  cost: string;                             // "$20.00 USD"
};
Conversation.research?: ResearchRun
createResearchConversation(init: { title; objective; tasks; depth; autonomy }): string   // messages = [user(objective)]
patchResearchRun(id, fn: (r: ResearchRun) => ResearchRun): void
```
On hydrate a `running` research run is finalized to `failed`.

`research-store.ts` (new, external store like conversation-store; `useSyncExternalStore`):
```ts
export type PlanningPhase = "analyzing" | "questions" | "generating" | "plan" | "accepting";
export type Planning = { id; query; depth; autonomy; phase: PlanningPhase; step: number;
  answers: readonly string[]; plan: ResearchPlan | null; feedback: string };
usePlanning(): Planning | null
startPlanning(query, depth, autonomy)      // phase analyzing → questions after analyzeMs
setAnswer(step, text); goToStep(step)
continueToPlan()                           // → generating → plan after generateMs
setFeedback(text); submitFeedback()        // → generating → plan (same plan) 
acceptPlan(onAccepted: (convId) => void)   // → accepting → createResearchConversation → timeline → onAccepted
skipPlanning(onAccepted)                   // default plan, straight to accept
cancelPlanning()
```
`research-content.ts` (new): all copy + timings (`RESEARCH_FLOW`): toast, 2 questions (text/rationale/priority), plan builder (`buildPlan(query, answers)`), task copy, activity lines, stage list, tab labels, tooltip, failed copy, menu labels, share copy, mock cost.

## 3 · Files (all in `clone/src/components/sections/chat-app/`)

| File | Owner | Contents |
|---|---|---|
| `research-content.ts`, `research-store.ts`, `conversation-store.ts` (additions) | foundation | above |
| `PlanningFlow.tsx` | builder A | `QueryCard` (+ Skip planning), `QuestionStep`, `GeneratingPlan`, `PlanReview`; drives `usePlanning()`; `onAccepted(id)` prop |
| `ResearchView.tsx`, `ResearchHeader.tsx`, `ResearchPanel.tsx`, `ResearchRunning.tsx` | builder B | header (status/bar/time, panel toggle, report btn + tooltip, share popover, ⋯ menu), left column (bubble w/ Deep research pill + clamp, running panel or failed block, follow-up composer), right panel (tabs Overview / Literature N) |
| `Composer.tsx` (edit) | assembly | long-text wrap (full-width textarea + bottom action row), `onSend(text, mode, opts)` with depth/autonomy, `pending` + `keepOnSend` |
| `NewChat.tsx`, `ConversationView.tsx`, `index.ts` (edit) | assembly | wire planning in place; branch to `ResearchView` when `conversation.research` |

## 4 · Layout & measurements (px at the 800×973 live viewport unless noted)
- Planning column: `mx-auto w-full max-w-3xl px-4 sm:px-6`, content x=113..785 (672) in the live app; top padding ≈ 48; vertical gap between blocks 24–32; page scrolls inside `main` (`overflow-y-auto`).
- Query card: `rounded-xl border border-border bg-card px-4 py-3`, 110 high (3-line clamp), Skip planning button right.
- Question card: `rounded-xl border border-border bg-card p-4`; textarea `min-h-[78px] rounded-lg border border-border bg-background/…`; focus ring `ring-2 ring-primary` (live: green border + soft ring).
- Plan: objective card `rounded-lg border border-primary/20 bg-muted/30 p-3.5`; task cards `rounded-lg border border-border bg-card p-4` with 16px book icon col (gap 12); Accept button `h-9 px-4 rounded-md bg-primary text-primary-foreground`, right-aligned, sticky-ish at the end of content (bottom padding 40).
- ResearchView: `flex h-full flex-col`; header 49px; body `flex flex-1 overflow-hidden`; left `flex flex-1 flex-col sm:w-1/2` (full width while running or panel hidden); right `hidden sm:flex w-1/2 border-l bg-card`; panel only when `status === "failed"` and `panelOpen` (toggle: title `Hide progress panel` / `Show progress panel`).
- Running centre block: ring 88px (`border-2 border-border` track + `border-t-primary` spinning arc), 40px rounded-xl dark tile with `IconLab` (green); title `Planning research` (`font-semibold text-lg`); activity card `rounded-2xl border border-border bg-card px-5 py-4`, eyebrow `CURRENT ACTIVITY • ANALYZING SOURCES` (11px, tracking-[0.2em], muted, green dot); stage row = 5 × 32px round buttons (`border`, active = green border + `bg-primary/10 text-primary`, done = `text-primary`, rest = `text-muted-foreground/60`) with icons Lab, FileText, FocusSquare, MagnifyingGlass, Globe.
- Follow-up composer (running: `Please wait for research to complete...`, disabled; failed: `Ask a follow-up question...`, enabled): classes per recon § 8; cost chip `IconZap` + `$20.00 USD`; Standard/Smart pill buttons non-interactive; send disabled.

## 5 · Timings (`RESEARCH_FLOW.timing`)
`analyzeMs 1800 · generateMs 2600 · acceptMs 1400 · activityMs 2200 · runMs 9000` — constants only; no randomness.

## 6 · Interaction rules
1. Footer button per step: Previous (disabled on step 0) · centre `✓ N answered` iff N>0 · primary = `Skip` when the current answer is blank / `Next` when not; on the last step always `Continue to Plan`.
2. Enter in the plan feedback box (without Shift) submits feedback; `Accept Plan` disabled while `generating`/`accepting`.
3. Escape/outside click closes menus; Delete in ⋯ removes the conversation and returns to `/chat`; Rename edits the title in place via the existing `renameConversation`; Add to favorites toggles `favorite`; Copy report copies the objective; Branch off is inert.
4. Share popover: Private (default, selected) / Anyone with the link (toggles selection); Copy Link copies `location.href` and flips its label to `Copied` for 1.5 s.
5. Report button is `disabled`; hover/focus on its wrapper span shows the tooltip.
6. `Show more` toggles the 240px clamp (`max-h-60`) on the user bubble; button only rendered when content overflows.

## 7 · Anti-goals
No mock report/success state; no network; no copy of branding; don't touch fast-chat/Deep Research behaviour; don't edit `central-icons.ts` by hand (regenerate via `docs/chat/authed/qa/gen-icons.mjs`).
