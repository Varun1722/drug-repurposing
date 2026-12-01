# Reconnaissance — Scientific Report research flow (chat.bio.xyz)

> Phase 1 of the webcloner run. Source: live `chat.bio.xyz/chat` in the Browser pane, 2026-10-01, logged-in account (free trial). Two real runs observed end-to-end:
> `/chat/747fc907-be39-47ab-b6ff-9cd4ae7c87ab` (ferritin prompt, walked step by step) and `/chat/02d4abf9-0b51-411d-a377-627f2f5c168f` (CRISPR base editing, DOM extracted). **Both runs failed within ~20 s** (Deep Research is broken on this account) — so the *report* UI is not capturable; the flow below ends in the failed state.
> Companion docs: `RECON.md` (shell), `CONVERSATION-RECON.md` (fast chat), `../../specs/chat-scientific-report.spec.md` (composer pills).

## Tech stack (unchanged from RECON.md)
Next.js + Tailwind v4 + shadcn/Radix; Geist body, `twkEverett` display headings; tokens as in `qa/tokens.json` (`--primary` `rgb(142,220,135)`, `--muted` `#141414`, `--muted-foreground` `rgb(161,161,170)`, `--border` `#333`, `--destructive` `#f87171`). Central Icons (round-outlined r2 s1.5), 6 new ones → `qa/icons-research.json`.

## Flow (URL stays `/chat` until Accept)

| # | State | Trigger | URL |
|---|---|---|---|
| 1 | Composer, Scientific Report mode | `+` → Mode → Scientific Report | `/chat` |
| 2 | Toast "Analyzing your query to create a focused research plan." (info icon, top-centre); send button spins | Send | `/chat` |
| 3 | **Questions** (2 of 2 observed): "Help us understand your research goals" | ~15 s | `/chat` |
| 4 | "Generating your research plan…" spinner (~20 s) | Continue to Plan | `/chat` |
| 5 | **Plan review** | — | `/chat` |
| 6 | Accept Plan → "Processing…" (~4 s) | Accept | `/chat` |
| 7 | **Running** chat view | — | `/chat/<uuid>` |
| 8 | **Failed** split view (≈20 s after 7) | — | `/chat/<uuid>` |

"Skip planning" (top-right of the query card) is present on 3–5 (dims on 4 and 6). Not exercised.

## 3 · Questions screen
- Query card: `YOUR RESEARCH QUERY` (12/16 uppercase `tracking-wider` muted, 500) + query text (14/20, `line-clamp-3`, foreground) + `Skip planning →` ghost button right (133×32, 14px muted, radius 8).
- Heading `Help us understand your research goals` (14px) + muted 12px sub `Answer these questions to get a more focused research plan.`
- Progress: two pills — current = long green bar (≈32×6), done/pending = small dot — then `1 of 2` (12px muted).
- Question card (bordered rounded-xl, p-4): row 1 = number chip `1` (round, muted bg) + outline pill `Scope` + right-aligned priority badge `HIGH` (red, outlined, uppercase 12px) / `MEDIUM` (orange). Question text 14px; italic muted 12px rationale; textarea (`Type your answer here...`, ~78px tall, rounded-lg, border; focus = 2px green ring).
- Footer: `← Previous` (outlined, disabled on step 1) · centre `✓ N answered` (12px, only when N>0) · right `Skip →` (green fill) → becomes `Next →` once the current answer is non-empty; on the last step the label is `Continue to Plan →` in both cases.
- Q1 (HIGH, Scope): "Should the report focus primarily on human studies and clinical data, or should it also include findings from preclinical animal models, particularly for the mechanisms section?" / "This will determine whether to focus the literature search on human clinical trials and biomarker studies or to also include foundational mechanistic research from animal models."
- Q2 (MEDIUM, Scope): "Is there a specific time period to prioritize for the literature search, for instance, focusing on studies published in the last 5-10 years?" / "Clarifying the desired time frame will help in scoping the literature review, especially for rapidly evolving areas like clinical trials and MRI techniques."

## 5 · Plan review (computed, 800px viewport; content column 672 wide, x=113)
- `h3` `Research Plan` (twkEverett 14/20 500) + `p` `Review the plan and accept, or provide feedback to refine it.` (12/16 muted).
- `h4` labels `RESEARCH OBJECTIVE` / `INITIAL TASKS (2)` / `FEEDBACK (OPTIONAL)` — 12/16, 500, uppercase, `tracking-wider` (0.6px), muted.
- Objective card: bordered (green-tinted dark bg), p=12/16, text 14px `leading-relaxed` (22.75px), foreground.
- Task card ×2: icon (book, 16px muted) at left; tag `<span class="rounded px-1.5 py-0.5 font-medium text-xs bg-blue-500/10 text-blue-600">LITERATURE</span>` (81×20, radius 4); text `p.text-foreground.text-sm` (20px lh). Cards bordered rounded-lg, p≈16, gap 8.
- Feedback `textarea` (rounded-lg, border, placeholder `Want changes? Describe what you'd like to adjust...`, ~58px) + hint `Press Enter to send feedback, or click Accept to start research` (12px muted).
- `Accept Plan` button: `rounded-md`, 135×36, `px-4 py-2`, bg `rgb(142,220,135)`, text `rgb(5,6,8)`, 14/20 500; trailing chevron; right-aligned. While submitting: spinner + `Processing…`, ~60 % opacity, textarea dims.
- Plan text (account/run specific, used as mock): objective "My goal is to produce a comprehensive scientific report on the role of ferritin and brain iron dysregulation …"; tasks "Synthesize the foundational literature on cellular iron storage and ferroptosis …", "Review clinical studies from 2015-present that use CSF ferritin and quantitative susceptibility mapping (qSM) MRI …".

## 7 · Running chat view (screenshot only — transient)
- Header (49px, `border-b bg-card px-4 py-2`): amber dot + `Researching..` (amber, 14/500) + bar (h-1, `bg-muted`, fill amber, ~30 %) + `1 Oct, 17:30` (12px muted, `hidden md:inline`); right group = panel toggle (active, `bg-primary/10 text-primary`), report icon, share icon, `⋯`.
- Single column while running (no right panel): user bubble right-aligned with `Deep research` pill above; below, centred: ring (≈88px, 2px green arc spinning around a 40px dark rounded square holding the flask icon), `Planning research` (bold 18px), card `CURRENT ACTIVITY • ANALYZING SOURCES` (11px tracked, green dot) over `Extracting key insights from papers` (14px), and a row of 5 round stage icons (flask [active, green ring], document, square, search, circle; others dim).
- Composer disabled: `Please wait for research to complete...` placeholder, `⚡ $19.11 USD`, depth/autonomy pills greyed.

## 8 · Failed view (verbatim DOM below)
Header text flips to `Complete` (green, circle-check) with a **full** green bar although the run failed (source quirk, replicated). The right panel appears (`w-1/2`, `border-l bg-card`) with tabs. Panel tab bar: `border-b` → `div.flex.overflow-x-auto` → `button` per tab: `relative flex cursor-pointer items-center gap-2 whitespace-nowrap px-4 py-3 font-medium text-sm transition-colors text-muted-foreground hover:text-foreground` + icon `h-4 w-4` + label; active tab = `text-foreground` + 2px green underline (`absolute inset-x-0 bottom-0 h-0.5 bg-primary`). Tabs: `Overview` (sparkles) · `Literature 1` · `Literature 2` (book). The strip scrolls horizontally in a narrow pane.
- **Overview** body (`p-4`): `OVERALL OBJECTIVE` (icon in a round chip + 12px tracked label) over a rounded card (`bg-muted/…`, p-4, 16px text) and `CURRENT OBJECTIVE` identical.
- **Literature N** body: header (icon in 40px rounded-xl chip, `Literature Search` 14/500 + green `Depth 1` badge, `Started 17:31:03` 12px muted), divider, `RESEARCH OBJECTIVE` (12px tracked, **green**), objective card.
- Left column: bubble block + failed block, then composer row (`bg-card px-4 py-4 sm:px-6` → `max-w-4xl` → input shell).

```html
<!-- header -->
<div class="flex items-center justify-between border-border border-b bg-card px-4 py-2">
  <div class="flex items-center gap-2 sm:gap-3">
    <div class="flex items-center gap-2 sm:gap-3">
      <div class="flex items-center gap-1.5"><svg class="h-3.5 w-3.5 text-primary"/>IconCircleCheck <span class="font-medium text-primary text-xs sm:text-sm">Complete</span></div>
      <div class="min-w-[50px] max-w-[100px] flex-1 sm:max-w-[140px]"><div class="relative h-1 overflow-hidden rounded-full bg-muted"><div class="absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out bg-primary" style="width:100%"/></div></div>
    </div>
    <span class="hidden text-muted-foreground text-xs md:inline">1 Oct, 20:03</span>
  </div>
  <div class="flex items-center gap-2 sm:gap-3">
    <button title="Hide progress panel" class="…size-9 hover:bg-secondary/80 h-7 w-7 sm:h-8 sm:w-8 bg-primary/10 text-primary"><svg IconSidebarHiddenRightWide class="h-3.5 w-3.5 sm:h-4 sm:w-4"/></button>
    <div class="hidden sm:flex"><span class="inline-flex" data-state="closed"><button disabled class="…size-9 hover:bg-accent … relative h-8 w-8"><svg IconFileText class="h-4 w-4 text-muted-foreground"/></button></span></div>   <!-- tooltip: Paper generation requires at least 3 research iterations … -->
    <div class="hidden sm:flex"><button aria-label="Share" title="Share" class="…size-9 hover:bg-accent … h-8 w-8"><svg IconShareOs/></button></div>
    <button data-slot="dropdown-menu-trigger" class="…size-9 hover:bg-accent … h-8 w-8"><svg IconDotGrid1x3Horizontal/></button>
  </div>
</div>
<!-- user bubble -->
<div class="flex w-full flex-col items-end">
  <div class="mb-1.5 flex flex-wrap items-center justify-end gap-1.5"><span class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 font-medium text-[11px] text-primary"><svg IconSparklesTwo class="h-3 w-3"/>Deep research</span></div>
  <div class="max-w-[85%] rounded-2xl bg-muted px-4 py-3 sm:max-w-[75%]">
    <div class="overflow-hidden whitespace-pre-wrap break-words text-base text-foreground leading-relaxed max-h-60">…</div>
    <button class="mt-1.5 cursor-pointer font-medium text-muted-foreground text-sm transition-colors hover:text-foreground">Show more</button>
  </div>
</div>
<!-- failed block -->
<div class="flex flex-col items-center justify-center px-4 py-12 text-center">
  <div class="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive"><svg IconExclamationTriangle class="h-5 w-5"/></div>
  <p class="font-medium text-foreground text-sm">Research failed</p>
  <p class="mt-1 max-w-md text-muted-foreground text-sm">This research run failed before producing a final answer. Partial results from completed steps remain available.</p>
</div>
<!-- follow-up composer -->
<div class="bg-card px-4 py-4 sm:px-6"><div class="mx-auto max-w-4xl"><div class="flex items-center gap-2">
  <div class="flex flex-1 items-center gap-1 rounded-2xl border bg-card shadow-sm transition-all duration-200 border-border/60 focus-within:border-primary/40 focus-within:shadow-md focus-within:shadow-primary/5 hover:border-primary/30">
    <button title="Attach files" class="ml-1.5 shrink-0 cursor-pointer rounded-lg p-1.5 … text-muted-foreground hover:text-foreground hover:bg-muted/80"><svg IconPaperclip1 class="h-4 w-4"/></button>
    <textarea rows=1 placeholder="Ask a follow-up question..." class="flex-1 resize-none bg-transparent py-2.5 text-sm outline-none placeholder:text-muted-foreground/60 … max-h-40 min-h-[40px]"/>
    <div class="shrink-0 pr-1"><span class="flex items-center gap-0.5 text-xs text-muted-foreground"><svg IconZap class="h-3 w-3"/>$19.13 USD</span></div>
    <button aria-label="Literature mode: Standard" class="flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-border/50 bg-muted/50 px-2 py-1.5 font-medium text-muted-foreground text-xs …"><svg IconSparklesTwo class="h-3.5 w-3.5 text-primary"/><span class="hidden sm:inline">Standard</span><svg IconChevronBottom class="h-3 w-3 opacity-60"/></button>
    <button …>(Smart pill, same classes)</button>
    <button disabled title="Send message" class="… size-9 mr-1.5 h-8 w-8 shrink-0 rounded-lg … bg-muted text-muted-foreground"><svg IconPaperPlane class="h-4 w-4"/></button>
  </div></div>
</div></div>
```

## Menus (Radix)
- `⋯` DropdownMenu: `w-48`, shared shell (`rounded-md border border-border/50 bg-popover p-1 shadow-md`), rows `px-2 py-1.5 text-sm gap-2`, icon `mr-2 h-4 w-4`: `Rename` (IconPencil) · `Add to favorites` (IconStar) · `Copy report` (IconSquareBehindSquare1) · `Branch off` (IconBranch) · separator · `Delete` (IconTrashCan, `data-variant=destructive`, red).
- Share popover (Radix Popover, `w-72 rounded-xl border-0 p-0 shadow-lg bg-card`): `px-4 pt-4 pb-3` → `h3.font-semibold.text-sm` `Share conversation` + `p.mt-1.text-xs.muted` `Includes messages and binder design results.`; `px-2 pb-2 space-y-0.5` → two rows `flex w-full items-center gap-3 rounded-md px-3 py-2.5` — **Private** (IconLock, selected: `bg-primary/10`, label `text-primary`, trailing IconCheckmark1) / **Anyone with the link** (IconGlobe, `hover:bg-muted/50`); footer `border-t p-3` → full-width secondary button (`h-9 bg-secondary`) `IconChainLink2` + `Copy Link`. Popover rect 288×251 at x=472,y=48 (right-aligned under the share button).
- Tooltip on disabled report button: `Paper generation requires at least 3 research iterations to generate discoveries. Continue your research to unlock this feature.`

## Key behaviours (the 5 that can break the clone)
1. Planning is a *mode of `/chat`*, not a route: Send in Scientific Report mode replaces the empty state in place; only Accept navigates to `/chat/<uuid>`.
2. Skip→Next label depends on whether the current answer is non-empty; last step always says `Continue to Plan`.
3. The conversation title/chat exists only after Accept (sidebar shows it under Recents once running).
4. The header keeps `Complete` + full bar on failure; the right panel only exists once the run has ended (no panel while `Researching..`).
5. Long text in the home composer wraps to a full-width textarea with the action row below (`+` · chip … mic · send).

## Interaction-model decisions (settled before building)
- [x] Planning state lives in a small external store (`research-store.ts`), keyed by a pending-session id, so it survives the `/chat` ↔ `/chat/<id>` navigation the same way `conversation-store` does.
- [x] Timings are scripted & shortened-but-felt: analysing toast 1.8 s → questions; plan generation 2.6 s; Accept → Processing 1.4 s → navigate; running 9 s (ring, three activity lines, stage icons advancing) → failed. Constants in one place.
- [x] End state = **failed**, as captured (no mock report). Footer composer stays disabled until failure, then enabled-but-inert like the source's (send disabled).
- [x] Content is mocked: questions/plan are generated from the user's prompt only by echoing the prompt as the objective; the two clarifying questions and task cards are fixed copy (the source varies per prompt).
- [x] Branding stays HOUSE; no data is sent anywhere.

## Out of scope / inferred
Skip planning (navigates straight to accept with the unrefined plan — inferred), feedback-on-plan re-generation (Enter in the feedback box shows the spinner again with the same plan), success state, Literature result cards (empty because the run failed), mobile layout of the right panel (stacked tabs under the header — inferred; the source hides the panel below `sm`).

## Addendum — plan screen, verbatim classes (live re-run 2026-10-12, pay-as-you-go account)
The first walkthrough only had computed values for the questions/plan screens; this re-run (stopped at the plan, Accept not clicked) captured the DOM. **These supersede the approximations in § 5 and in `PlanningFlow.tsx`.**

```html
<div class="mx-auto w-full max-w-2xl space-y-4">                       <!-- 672px column, NOT max-w-3xl -->
  <div class="flex items-start justify-between gap-4 rounded-lg border border-border bg-muted/50 p-4">   <!-- query card -->
    <div class="min-w-0 flex-1 space-y-2"><div>
      <p class="mb-1 font-medium text-muted-foreground text-xs uppercase tracking-wider">Your Research Query</p>
      <p class="line-clamp-3 text-foreground text-sm">…</p></div></div>
    <button data-slot="button" class="inline-flex items-center justify-center whitespace-nowrap text-sm font-medium … h-8 rounded-md px-3 hover:bg-accent dark:hover:bg-accent/50 flex-shrink-0 gap-1 text-muted-foreground hover:text-foreground">Skip planning<svg IconArrowRight class="h-3 w-3"/></button>
  </div>
  <div class="space-y-4">
    <div class="space-y-1"><h3 class="font-medium text-foreground text-sm">Research Plan</h3><p class="text-muted-foreground text-xs">Review the plan and accept, or provide feedback to refine it.</p></div>
    <div class="space-y-2"><h4 class="font-medium text-muted-foreground text-xs uppercase tracking-wider">Research Objective</h4>
      <div class="rounded-md border border-primary/20 bg-primary/5 p-3"><p class="text-foreground text-sm leading-relaxed">…</p></div></div>
    <div class="space-y-2"><h4 …>Initial Tasks (2)</h4><div class="space-y-2">
      <div class="flex items-start gap-3 rounded-md border border-border bg-muted/50 p-3">
        <div class="mt-0.5 flex-shrink-0"><svg IconBook class="h-4 w-4 text-blue-500"/></div>
        <div class="min-w-0 flex-1 space-y-1"><div class="flex items-center gap-2"><span class="rounded px-1.5 py-0.5 font-medium text-xs bg-blue-500/10 text-blue-600">LITERATURE</span></div><p class="text-foreground text-sm">…</p></div></div></div></div>
    <div class="space-y-2"><h4 …>Feedback (optional)</h4><div class="relative"><textarea data-slot="textarea" class="field-sizing-content flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs … md:text-sm dark:bg-input/30 min-h-[60px] resize-none pr-12" placeholder="Want changes? Describe what you'd like to adjust..."/></div>
      <p class="text-muted-foreground text-xs">Press Enter to send feedback, or click Accept to start research</p></div>
    <div class="flex justify-end pt-2"><button data-slot="button" class="… rounded-md text-sm font-medium … h-9 px-4 py-2 bg-primary text-primary-foreground hover:bg-primary/90 gap-2">Accept Plan<svg IconArrowRight class="h-4 w-4"/></button></div>
  </div>
</div>
```
Needs a new icon: `IconArrowRight` (not yet in `central-icons.ts`; `PlanningFlow.tsx` draws an inline arrow instead).

### Live UI drift since 2026-10-01 (same flow, renamed/reworded)
- Brand `B/OS`; sidebar: New Chat · Shared Research · **Deep Research** (was Studies) · Binder runs · **Generated Papers** (was Specimens); account shows plan "Pay as you go".
- Home heading `What are we researching today?` (was `What's the hypothesis?`); Scientific Report helper: `Builds a research plan, runs a multi-stage analysis, and writes a cited report. Choose how often BIOS should pause for your feedback.`
- The two pills are now labelled `Literature: Standard` / `Depth: Smart` (dropdown rows: Standard — "Search scientific literature and summarize the evidence." / Pro — "Add web search and analysis tools to literature research."); a new chat from the Research Center opens with Scientific Report preselected.
- Questions vary per run and the category pill is not always `Scope` (run 2: Q1 `Scope`/HIGH, Q2 `Output`/MEDIUM). Plan generation took ~25 s, analyzing ~20 s.
- Composer with long text: textarea full width on top, `+` / chip / mic / send in a bottom row (matches the clone's wrap fix).

### Live run 2 outcome (2026-10-12, pay-as-you-go account, Accept clicked) — chat `64135043-7af8-4af0-8638-6a5cb3253fae`
**Failed again** (~30 s after Accept): same `Research failed … Partial results from completed steps remain available.` block. The account does not get past failure mode; no report, citations or trial table were produced, and the panel had no partial content (Overview body empty; tabs `Overview` / `Literature 1` / `Literature 2` present).
Differences from run 1 worth replicating later:
- **Running view had the right panel open** (single tab `Literature` with a spinner, body `No literature search data available` with a book icon) and an extra record-style button left of the panel toggle in the header; stage row icons: flask, file, image-ish, search, info-circle (5th). Activity card eyebrow read `CURRENT ACTIVITY · GENERATING REPORT` with line `Compiling comprehensive analysis`.
- Sidebar entry for the chat appears while running with a green dot; `Deep Research` nav item shows a blue dot.
- Header status `Researching...` (orange) → `Complete` (green, bar fills) on failure; cost chip `$19.96 USD` while running → `$19.95 USD` after (a ~$0.01 move; balance shown is the account's).
- Failed view: the panel is closed by default this time (toggle in header re-opens it); first-run panel showed OBJECTIVE cards in Overview, this run's Overview body was empty.

## Addendum — the SUCCESS run: Deep Research mode (live, 2026-10-12) — chat `6fa47196-f183-4621-8762-908713a25eb7`
**Deep Research passes where Scientific Report fails.** Prompt: "My objective is to conduct a comprehensive pan-cancer literature review to synthesize the current understanding of shared molecular mechanisms, key hallmarks, and therapeutic vulnerabilities across various human cancers." Mode chosen from the composer `+` menu (**Research mode**: Fast "Ask questions and use research tools" / Deep Research "Review literature with citations" / Scientific Report). No questions, no plan, no Accept: Send goes straight to `/chat/<uuid>` (≈10 s) and the run streams in the ordinary chat view. Total ≈ 5 min (the label itself said `Thought for 1m 52s · 17 steps`).

### Timeline of states
1. **Thinking row** (asterisk mark + rotating verb: Hypothesizing… Extrapolating… Incubating… Sequencing… Centrifuging… Synthesizing… Cross-referencing… Calibrating… Postulating…), ~every 2–4 s, ≈ 60 s.
2. **Working**: `Thinking… 1m 24s` (bold, spinner) over the stacked trace deck (`animate-trace-deck`, three overlapping pills at 82 % / 91 % / 100 % width): `literature_search`, `search_pubmed`, `literature_agent`, `Literature draft`; a step can **fail without ending the run** (`search_internet` + red `failed` badge, `bg-destructive text-white` badge, mark tinted `bg-destructive`). Elapsed label ticks per second.
3. **Done** (≈ 5 min): header collapses to `Thought for 1m 52s · 17 steps` (chevron `-rotate-90`), trace deck stays below, then the **document card**, then the action footer.

### Finished-message markup (verbatim)
```html
<div class="mt-6 w-full"><div class="mb-4">
  <button class="flex cursor-pointer items-center gap-2 pb-3 font-semibold text-foreground text-sm transition-opacity hover:opacity-80"><svg IconChevronBottom class="h-4 w-4 shrink-0 transition-transform duration-200 -rotate-90"/>Thought for 1m 52s · 17 steps</button>
  <button class="flex w-full animate-trace-deck cursor-pointer flex-col items-center text-left transition-opacity hover:opacity-80">
    <div class="relative -mb-[36px] w-[82%]"><div class="flex min-h-12 items-center gap-3 rounded-full border border-border bg-card px-2"><span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted"><span class="mask-[url(/bios-mark.svg)] mask-center mask-no-repeat mask-contain inline-block size-4 bg-destructive"></span></span><span class="min-w-0 flex-1 truncate text-foreground text-sm">search_internet</span><div class="flex shrink-0 items-center gap-2 pr-3"><span data-slot="badge" class="inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 … border-transparent bg-destructive text-white dark:bg-destructive/60">failed</span></div></div></div>
    <div class="relative -mb-[36px] w-[91%]">…Literature draft (mark animate-pulse bg-foreground)…</div><div class="relative w-full">…literature_agent (mark bg-muted-foreground)…</div></button></div>
  <!-- expanded (click "Thought for…"): chevron un-rotates, deck replaced by -->
  <div class="space-y-2 animate-trace-stagger"><div><div class="flex min-h-12 items-center gap-3 rounded-full border border-border bg-card px-2">…literature_search…</div>
    <div class="mt-2 ml-[25px] min-w-0 border-border border-l-2 py-1 pl-[26px]"><p class="line-clamp-2 text-muted-foreground text-xs">{"query":"…"}</p><div class="mt-1 min-w-0"><p class="line-clamp-2 whitespace-pre-wrap break-all font-mono text-muted-foreground text-xs">…tool output…</p><button class="mt-0.5 cursor-pointer text-muted-foreground text-xs underline-offset-2 hover:text-foreground hover:underline">Show output</button></div></div></div>…</div>
  <button class="group w-full rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/30"><span class="flex items-start gap-3">
    <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><svg IconFileText class="h-4 w-4"/></span>
    <span class="min-w-0 flex-1"><span class="block truncate font-medium text-foreground text-sm">Pan-Cancer Literature Review: Shared Molecular Mechanisms, Hallmarks, and The...</span><span class="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground"><svg IconCircleCheck class="h-3 w-3 text-primary"/>Ready</span></span>
    <span class="inline-flex shrink-0 items-center gap-1 font-medium text-primary text-xs">Open document<svg IconArrowUpRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"/></span></span></button>
  <footer class="mt-2"><div class="flex items-center gap-0.5"> 4 × <button class="cursor-pointer rounded-md p-1 text-muted-foreground/50 transition-colors hover:bg-muted/60 hover:text-muted-foreground"><svg h-3.5 w-3.5/></button>: Copy response (IconSquareBehindSquare1) · Thumbs up · Thumbs down · Regenerate response (IconArrowRotateClockwise)</div></footer>
</div>
```
The title is the first line of the document truncated at ~80 chars + `...`. **The final answer is NOT streamed inline: it is a document artifact** (card → drawer).

### Document drawer (verbatim; opens from "Open document", Radix Sheet from the right)
```html
<div role="dialog" data-slot="sheet-content" class="fixed z-50 flex flex-col bg-background shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=open]:duration-500 data-[state=open]:slide-in-from-right data-[state=closed]:… inset-y-0 right-0 h-full border-l sm:max-w-sm gap-0 p-0 [&>button]:hidden w-[min(720px,85vw)] max-w-none">
 <h2 class="sr-only font-semibold text-foreground" data-slot="sheet-title">…title…</h2>
 <section class="flex h-full min-h-0 flex-col bg-background">
  <header class="flex shrink-0 items-center gap-2 border-border border-b px-4 py-3">
    <button data-slot="dropdown-menu-trigger" class="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted"><svg IconFileText class="h-4 w-4 shrink-0 text-primary"/><span class="min-w-0 flex-1 truncate font-medium text-foreground text-sm">…title…</span></button>   <!-- title is itself a dropdown trigger (contents not inspected) -->
    <span class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2 py-1 text-muted-foreground text-xs"><svg IconCircleCheck class="h-3 w-3 text-primary"/>Ready</span>
    <button aria-label="Download report" data-slot="dropdown-menu-trigger" class="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-2 text-muted-foreground text-sm transition-colors hover:bg-muted hover:text-foreground"><svg IconArrowWallDown class="h-4 w-4"/><span>Download</span><svg IconChevronBottom class="h-3.5 w-3.5"/></button>
    <button aria-label="Close document" class="rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><svg IconCrossMedium class="h-4 w-4"/></button></header>
  <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 sm:px-8"><div><div class="max-w-none break-words"><div class="space-y-4 whitespace-normal [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
     <h1 class="mt-6 mb-3 font-semibold text-xl first:mt-0">…ENTIRE document text…</h1></div></div></div></div></section></div>
```
- Download menu (`w-56`, shared dropdown shell): `Download as PDF` (IconFileDownload) / `Download as Markdown` (IconFileText).
- **Source quirk to replicate or fix**: the document markdown arrives without newlines, so the whole ~13 k-char text renders inside ONE `<h1>` (literal `## Executive Summary`, `---`, `**bold**` visible; bold/italic partly rendered as `<strong>/<em>`). No table, no citations list in this run (the `search_internet` step failed, the model fell back to background knowledge and said so in the closing note).
- Document text opens: "Pan-Cancer Literature Review: Shared Molecular Mechanisms, Hallmarks, and Therapeutic Vulnerabilities ## Executive Summary Pan-cancer analyses have revealed that despite remarkable tissue-specific diversity, human cancers converge on a core set of molecular hallmarks and shared vulnerabilities…" and ends "…This review synthesizes established pan-cancer biology from TCGA Pan-Cancer studies, landmark reviews on cancer hallmarks, and clinically validated tumor-agnostic therapeutic approaches. For specific citation details and the most recent clinical trial data, consultation of primary literature databases is recommended."

### Other drift seen on the way
- Home heading now `What's the research question?` (3rd wording seen: "What's the hypothesis?" → "What are we researching today?" → this). `+` menu header `Research mode` with one-line descriptions. Notifications bell shows a badge + popover item `Research needs attention — Your research run stopped before…` for failed runs; sidebar `Deep Research` item gets a blue dot while a run is live.

### Built in the clone (2026-10-12): document card + drawer for reasoning-mode replies
`AssistantDocument.tsx` (card + Radix Dialog sheet + Download dropdown), wired in `MessageThread.tsx` for `message.kind === "reasoning"` (Deep Research / Scientific Report replies in `/chat/[id]`; Fast replies stay inline). `Markdown.tsx` gained `# ` (document title, live h1 classes) and `*italic*`, plus `documentTitle()`. The mock reply (`mock-content.ts`) now starts with `# Mock research brief: <query>` and an `## Executive Summary`. The document is rendered **properly** (headings, table, lists, rules) instead of the source's single-`<h1>` quirk. Verified in the browser pane: card shows `Writing...` → `Ready · Open document`; drawer opens (overlay, header, Ready badge, Download menu with PDF/Markdown, close button, Escape); sheet is 384 px wide at 931 px viewport, same as live (`sm:max-w-sm` beats `max-w-none`). Not exercised: the two downloads (Markdown = Blob `.md`; PDF = print window of the rendered document). The drawer's title is a non-interactive div (the live one is a dropdown trigger whose contents were not captured). The in-progress `Writing...` card is inferred.
