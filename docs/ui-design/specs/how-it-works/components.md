## Components — How-it-works

> Section: `#how-it-works` (`aria-label="How BIOS works"`), nav label "Research Agent", roughly
> y=5869–7369 @ 1440px viewport (~1500px tall). Layout/grid/sticky mechanics are covered in
> `layout.md`; type scale in `typography.md`; palette in `colors.md`. This doc covers component
> boundaries, props, interaction states, icon/diagram assets, and verbatim DOM + content.
>
> All findings below are live-verified on `https://ai.bio.xyz/` via `getComputedStyle`,
> `outerHTML`/`getBoundingClientRect` inspection, and repeated scroll+screenshot passes — not
> read off the static manifest or assumed from the sitewide RECON pass. Two RECON.md assumptions
> needed correction for this section specifically; both are called out inline below.

### Component Inventory

| Component | Type | shadcn equivalent | Props needed |
|---|---|---|---|
| **Sticky copy panel** (headline + intro + CTA) | Layout/content block, `position: sticky` on `tablet:` (≥800px) only | None — plain `<div>`, no card/border/shadow styling (fully transparent, per `colors.md`) | `headline: string`, `description: string`, `ctaLabel: string`, `ctaHref: string` |
| **"Learn more" pill button** | Link styled as a pill/outline button | `Button` (`variant="outline"`, `asChild` wrapping a Next.js `Link`, since `href` is a real URL not a client action) — **needs a custom hover override**, shadcn's stock `outline` variant does not invert to solid on hover | `href: string`, `label: string` (children) |
| **Step list** (`<ol>`) | Semantic ordered list, plain vertical stack (no carousel/accordion behavior) | None — no shadcn primitive fits; do not reach for `Accordion`/`Stepper`, there is no collapse/expand or click interaction here | `steps: StepData[]` |
| **Step item** (`<li>`: "01 Plan" … "05 Discover") | List item = index label + heading + paragraph + diagram, with a one-time scroll-reveal | None | `index: string` (pre-formatted `"01"`–`"05"`, not a number needing padding logic — see Content section), `title: string`, `description: string`, `diagram: ReactNode` (or `variant` — see below) |
| **Step diagram** (the animated inline SVG) | Custom hand-drawn micro-illustration, one unique shape per step, `viewBox="0 0 360 84"` | None — **not an icon component**, not Lucide (see Icons section) | `variant: 'plan' \| 'search' \| 'analyze' \| 'synthesize' \| 'discover'`, `active: boolean` (drives the draw-in + pulse; see Interaction States) |

Notes on props:
- The step `index` span renders literal `"01"`–`"05"` text (`font-mono text-label-mono`), not a CSS counter — pass it as a pre-formatted string per step, don't derive it with `String(i+1).padStart(2,'0')` inside the render if the parent already has a static array; either works, but the source is static markup, not a generated counter.
- `diagram` is the one place this section needs real custom illustration work — there is no shared "icon" prop pattern (like swapping a Lucide `name`) because all 5 diagrams are structurally different (different element counts/shapes, not a recolored/rotated variant of one base icon). Build 5 small diagram sub-components (or one component with a `switch(variant)`), not a generic icon map.

### Interaction States Needed

**Short answer: not "all 5 look the same" — but also not a single active/current-step spotlight.** There are two independent, differently-scoped animation states layered on the plain scrolling stack. This directly answers (and refines) the interaction-model question the skill wants nailed down before building:

**1. Text block reveal — per-step, one-time, permanent (opacity + translateY)**

- Every `<li>` starts, on load, at inline style `opacity:0; transform:translateY(18px)`.
- The first time a step scrolls near/into the viewport, it animates to `opacity:1; transform:none` and **stays there permanently** — confirmed by scrolling an already-revealed step back above the viewport, and all the way back to the very top of the page (`scrollY=0`, section nowhere near view): opacity remained `1`. This is a fire-once reveal, not a scroll-scrubbed or reversible one.
- Caught mid-transition directly: at one sampled frame, `Plan`'s inline style read `opacity: 0; transform: translateY(15.0294px);` — a genuine interpolated value, confirming this animates smoothly (not an instant class toggle) over a short duration.
- Text color itself does **not** change between reached/not-reached — `h3`/`p` computed `color` was identical (`rgb(201,212,228)` / `rgb(147,154,166)`) regardless of the parent `<li>`'s opacity. The "dimming" is purely the wrapping `<li>`'s own opacity, not a text-color shift. This matches `colors.md`'s independent finding (no per-step color/box-shadow/accent difference) and `layout.md`'s independent reveal timing confirmation — both are corroborated here with the additional mid-transition sample.
- Cause of the animation is almost certainly an `IntersectionObserver`-backed "reveal on scroll into view, once" pattern (Framer Motion `whileInView` + `viewport:{once:true}` is the idiomatic match for this exact signature: inline `opacity`/`transform` written directly onto the element, arbitrary interpolated values, fire-once semantics). `layout.md` independently confirmed `animationName: "none"` (ruling out CSS `@keyframes`/scroll-timeline), which is consistent.
- **Practical/methodology note for whoever builds or re-verifies this**: this only becomes observable in automation if the browser is given an actual paint/composite frame between scrolling and reading state — a purely synchronous `scrollTo()` + immediate `getComputedStyle()` read (even in a loop with `await setTimeout`) consistently reported `opacity:0` for everything, no matter how far scrolled, until a real render pass (e.g. a screenshot capture) was interleaved. Not a site bug — a headless-automation timing artifact worth knowing if this needs re-testing later.

**2. Diagram "active" state — per-step, re-triggerable, NOT permanent (separate from #1)**

This is a second, narrower, independently-gated state that the sibling specs flagged but couldn't pin down (`colors.md`: *"this diagram's content is injected at runtime... unreliable to capture via automation... flag this for the Animation specialist"*) — resolved here:

- Each step's diagram wrapper is `<div data-animation-active="false">` around the `<svg>`. This flips to `data-animation-active="true"` — and the `<svg>` fills with actual `<path>`/`<line>`/`<circle>` children — only while that step is **substantially** in view (more than just "any pixel visible," since the plain text-reveal above fires earlier/more generously than this does).
- Unlike the text reveal, this **is** reversible: scroll a step's diagram out of the active window and `data-animation-active` reverts to `"false"` with the `<svg>` emptied back to `<svg viewBox="0 0 360 84" class="w-full" aria-hidden="true"></svg>` (zero children). Confirmed repeatedly — e.g. `Plan`/`Search` both went from fully-drawn (populated, `anim:"true"`) back to empty (`anim:"false"`) once scrolled well past, while their *text* stayed permanently revealed from state #1.
- It is possible for **more than one step to be active simultaneously** (e.g. `Plan` and `Search` both showed `anim:"true"` with populated SVGs at the same scroll position, since both were fully visible together in a 900px-tall viewport) — this is not a single "current step" spotlight/carousel indicator. `layout.md` is correct that there's no `aria-current` or single-active-step class; this diagram toggle is a finer-grained, per-item "am I sufficiently visible" flag, not a shared index.
- **The animation itself, while active, is a genuine draw-in + loop**, built with the classic SVG `stroke-dasharray`/`stroke-dashoffset` line-drawing technique: each path's `stroke-dasharray` equals its own total length, and `stroke-dashoffset` animates from that same value (fully undrawn) down to `0` (fully drawn). Caught mid-draw directly, e.g. Plan's central branch: `stroke-dasharray="246.4" stroke-dashoffset="246.4"` (0% drawn, just triggered) progressing toward `stroke-dashoffset="0"` (fully drawn, as seen in the settled screenshot). Endpoint markers additionally pulse/ping after drawing completes — e.g. Synthesize's terminal circle: `<circle r="10" stroke="var(--sci-green)" opacity="0.008…">`, i.e. a ring that scales/fades in a loop (caught near the faded-out end of one cycle); Discover's terminal ring showed the same pattern with an explicit `transform: scale(0.657…)` inline style, confirming an animating scale+opacity "ping," not a static ring.
- **Color source, resolved (corrects `colors.md`'s open question):** the diagrams use `var(--sci-green)`, `var(--sci-ch-grey)`, `var(--sci-border)` — a **separate token namespace from `--rl-*`**, not `--rl-accent` as guessed. Resolved values: `--sci-green = #8edc87` (numerically identical to `--rl-accent`/`--color-bios-green`, just a differently-named variable — likely shared with the Software section's hand-rolled particle-flow chart per `RECON.md`, both probably drawing from one internal "sci-chart" component), `--sci-ch-grey = #939aa6` (same value as `--rl-fg-secondary`/muted text), `--sci-border = #c9d4e41a` (≈10% alpha, close to but distinct from `--rl-border`'s ≈12% alpha). For the clone: safe to map `--sci-green`→`--color-bios-green`, `--sci-ch-grey`→`--color-bios-muted`, and use a dedicated ~10% alpha foreground border for the diagram baseline (not necessarily reusing `--rl-border` exactly).

**Correction to RECON.md, explained:** RECON's sitewide scan found "near-zero reveal/fade/animate class matches" and concluded no JS-driven reveal sitewide. That scan checked for class *names* (e.g. `.reveal`, `.fade-in`). This section's animation is real but invisible to that method because it's driven by **inline styles set directly on the element** (`style="opacity:0;transform:translateY(18px)"`), not a toggled CSS class — so a class-name grep would correctly find nothing while the effect is still very real. Build this section *with* the reveal; don't carry the sitewide "no reveal" finding in here uncorrected.

**Second correction (smaller, adjacent finding):** RECON.md's sitewide claim "Hover states — uniformly a CSS filter transition (0.15s). Not color/background swaps" does **not** hold for this section's "Learn more" button: its classes are `transition-colors hover:border-white hover:bg-white hover:text-black` — an explicit color/background/border swap (transparent→white fill, light-gray text→black text), not a `filter`. Worth flagging since a builder relying on the sitewide hover note would under-build this specific control.

### Icons

**Not Lucide, not a shared icon component.** Each step has a bespoke, hand-drawn inline SVG diagram (`viewBox="0 0 360 84"`, `aria-hidden="true"`, contained in a `max-w-[260px]` → `tablet:max-w-[360px]` wrapper) — five structurally distinct micro-illustrations, not five icons from one set:

| Step | Diagram shape (verified from live SVG markup + settled screenshots) |
|---|---|
| **01 Plan** | A short stub line from a start dot that splits into **3 branches** (fork/trident): top and bottom branches drawn in the muted grey (`--sci-ch-grey`), the middle (straight, horizontal) branch highlighted in green (`--sci-green`) — each branch terminates in a small square/node outline. Reads as "one question splits into multiple agent hand-offs," matching the copy. |
| **02 Search** | A start dot with **4 dashed concentric arcs** fanning outward (expanding "search radius" rings), several small candidate dots scattered along the arcs, and one green line connecting the start dot to a single highlighted result dot (with a soft ring around it). Reads as "searching scattered sources, converging on the relevant one." |
| **03 Analyze** | A dashed horizontal baseline with **~27 evenly-spaced vertical tick marks** of varying height (bar-chart/waveform silhouette), plus a smooth green curve traced across the top of the ticks. Reads as a histogram/analysis waveform. |
| **04 Synthesize** | **4 thin grey curves fanning in from the left** at different heights, converging to a single point, then continuing as one solid green line to a terminal dot with a pulsing ring. Reads as "many inputs converge into one answer." |
| **05 Discover** | A flat green segment that transitions into an **ascending curve** trending up and to the right, ending at a dot with a pulsing ring. Reads as an upward/open-ended trend — "each loop goes deeper." |

All five share the same drawing technique (`stroke-dasharray`/`stroke-dashoffset` line-draw + a pulsing terminal ring — see Interaction States #2) and the same 3-color system (`--sci-green` active/highlight, `--sci-ch-grey` muted/secondary paths, `--sci-border` dashed guide lines). Build these as one small custom SVG-diagram component per step (path data captured live, available on request from this session's raw DOM dumps if needed) — there is no "icon name" to look up in `lucide-react`, this is bespoke chart-like artwork consistent with the Software section's hand-rolled particle chart (`RECON.md`).

### DOM Structure (verbatim)

```
<section id="how-it-works" aria-label="How BIOS works" class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16">

      <!-- LEFT: sticky copy panel -->
      <div class="tablet:sticky tablet:top-[74px]">
        <h2 class="max-w-md text-balance text-headline-1 font-light text-[var(--rl-fg)] tablet:text-headline-1-lg">
          A literature agent that does the reading
        </h2>
        <p class="mt-3 max-w-md text-body text-[var(--rl-fg-secondary)] tablet:mt-4">
          Ask a research question. BIOS plans the work, reads the papers, runs the analysis,
          and gives you a cited answer, then suggests what to do next. You steer.
        </p>
        <div class="mt-6">
          <a href="https://ai.bio.xyz/blog/introducing-bios"
             class="inline-flex h-[50px] w-full items-center justify-center rounded-full border
                    border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors
                    hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4">
            Learn more
          </a>
        </div>
      </div>

      <!-- RIGHT: steps -->
      <ol class="flex flex-col">
        <li class="border-t border-[color:var(--rl-border)] py-4 first:border-t-0 first:pt-0 tablet:py-8"
            style="opacity:0;transform:translateY(18px)">  <!-- ×5, initial state shown -->
          <div class="flex items-start gap-4 phone:gap-5 tablet:items-center tablet:gap-8">
            <span class="font-mono text-label-mono text-[var(--rl-fg-muted)]">01</span>
            <h3 class="text-pretty text-headline-3 font-light text-[var(--rl-fg)] tablet:text-headline-1">Plan</h3>
          </div>
          <div class="mt-3 max-w-2xl pl-0 phone:pl-[calc(1.25rem+2ch)] tablet:mt-4 tablet:pl-[calc(2rem+2ch)]">
            <p class="text-body text-[var(--rl-fg-secondary)]">
              BIOS breaks your question into steps and hands each one to the right agent.
            </p>
            <div class="mt-4 w-full max-w-[260px] tablet:mt-6 tablet:max-w-[360px]">
              <div data-animation-active="false">
                <svg viewBox="0 0 360 84" class="w-full" aria-hidden="true"><!-- populated only while active --></svg>
              </div>
            </div>
          </div>
        </li>
        <!-- ...4 more <li> for Search/02, Analyze/03, Synthesize/04, Discover/05, identical shape -->
      </ol>

    </div>
  </div>
</section>
```

Structural notes:
- **Nesting depth**: `section` → `div.mx-auto` → `div.grid` → `ol` → `li` → `div.mt-3` → `div.mt-4` → `div[data-animation-active]` → `svg` = **9 levels** from the section to the diagram wrapper (10 including drawn `<path>`/`<line>`/`<circle>` children). The sticky-panel side is shallow by comparison: `section` → `div.mx-auto` → `div.grid` → `div.tablet:sticky` → `h2`/`p`/`div.mt-6 > a` = **4–5 levels**.
- **Semantic elements**: the step list is a real `<ol>`/`<li>` (ordered list — implicit ARIA `list`/`listitem` roles, no explicit `role=` attributes needed or present), not a `<div>` soup. Headings are properly nested `h2` (section headline) → `h3` (each step title) — no heading level skipped.
- **ARIA**: only two explicit ARIA attributes in the whole section — `aria-label="How BIOS works"` on the `<section>` itself, and `aria-hidden="true"` on every step's decorative `<svg>` (correctly hidden from assistive tech, since the diagrams carry no independent information not already in the paragraph copy).
- **"Learn more" is a real anchor** (`<a href="https://ai.bio.xyz/blog/introducing-bios">`), not a `<button>` — it's a genuine navigation link to a blog post, so implement with `next/link` (or a plain `<a>` if it should hard-navigate/leave the SPA shell), not an `onClick` handler.
- **The step-number span, heading, and body paragraph are siblings/cousins, not one flat text block** — the number+title pair sits in its own flex row (`flex items-start gap-4 … tablet:items-center tablet:gap-8`), and the body paragraph + diagram sit in a second block below it, indented via `pl-[calc(2rem+2ch)]` at tablet+ so the paragraph text aligns under the title rather than under the number.

### Content (verbatim)

Read directly from live `textContent` (not paraphrased); re-confirmed against scrolled screenshots for every step.

- **Headline (`h2`):** "A literature agent that does the reading"
- **Intro paragraph (`p`):** "Ask a research question. BIOS plans the work, reads the papers, runs the analysis, and gives you a cited answer, then suggests what to do next. You steer."
- **"Learn more" button:** "Learn more" — `href="https://ai.bio.xyz/blog/introducing-bios"`

| # | Title (`h3`) | Body copy (`p`) |
|---|---|---|
| 01 | **Plan** | "BIOS breaks your question into steps and hands each one to the right agent." |
| 02 | **Search** | "It searches papers, patents, clinical trials, and biology databases for what matters." |
| 03 | **Analyze** | "Analysis agents run the numbers: Python, statistics, and data processing over the evidence." |
| 04 | **Synthesize** | "Everything comes back as one cited answer you can question and refine." |
| 05 | **Discover** | "BIOS proposes new directions and experiments, so each loop goes deeper." |

All five body-copy strings are single sentences, no truncation, no "[UNCLEAR]" — every string above was legible and cross-checked twice (once via `outerHTML` text extraction, once visually via full-resolution screenshot at 1440px).
