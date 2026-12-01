# Software — Combined Spec

> Merged from `docs/specs/software/{layout,typography,colors,spacing,components}.md`
> (Phase 3.2). Section: `#software`, the "Generate → Filter → Shortlist" design-engine chart.
> All 5 dimension agents verified independently against the live DOM at https://ai.bio.xyz/
> this session — nothing below is read off a screenshot or the static manifest alone.

## Cross-Agent Corrections & Resolved Discrepancies

These came up independently across two or more of the 5 dimension passes (or against this
project's earlier RECON.md/manifest capture) and are resolved here so Phase 4 doesn't have to
re-litigate them:

1. **The chart is `<canvas>`, not SVG or a charting library.** Independently confirmed by both
   the Layout and Components agents (`document.querySelectorAll('#software svg').length === 0`,
   one `<canvas data-animation-canvas="design-engine">`; no d3/PIXI/THREE/Konva/paper/p5/
   createjs/fabric/Zdog on `window`). It's a hand-rolled 2D canvas renderer. Text, numbers, and
   all 9 click targets are separate absolutely-positioned HTML layers on top — see Components.

2. **Autoplay is time-based, not scroll-linked — treat as resolved.** The Colors agent noted the
   chart's selection "appeared to shift on its own between clicks, consistent with
   scroll-position-driven auto-highlighting" and flagged it for Layout/Components to verify.
   Neither found evidence of scroll-linkage, and this project's own earlier live test (a
   3-second idle wait with zero scroll input still changed the selection) already established
   time-based autoplay. The Components agent additionally found **18 overlapping click targets**
   (9 chart-overlay + 9 list-row buttons for the same 9 states) — the most likely explanation for
   the Colors agent's observation is a misclick between two of those targets, not real
   scroll-linkage. Build autoplay as a timer, not a scroll listener.

3. **Y-offset discrepancies across this project's own docs are a tooling artifact, not a real
   content change.** `RECON.md` recorded `#software` at y≈1973–3478; this session's Layout agent
   independently re-measured 2151/2105/2144/2038 at 1440/1024/768/390px and traced the mismatch
   to the shared Browser-pane's `resize_window` tool silently drifting to stale widths while 5
   parallel agents drove the same pane concurrently. **Use this session's re-verified numbers**,
   and if re-verifying later, batch resize+wait+measurement into one `browser_batch` call and
   assert `window.innerWidth` before trusting any other number from that call.

4. **twkEverett is used well beyond the hero.** Both the Typography and Components agents
   independently confirmed (`document.fonts.check(...)` + `getComputedStyle`) that this
   section's H2 headline AND the 3 engine list-item names (RFdiffusion3/BoltzGen/PXDesign, 14px)
   render in twkEverett, not Geist. Combined with the same finding in How-it-works (see that
   spec), twkEverett is BIOS's general heading/prominent-label face sitewide — apply the clone's
   `font-heading` (Space Grotesk substitute) to every section headline and to these engine names,
   not just the hero.

5. **New CSS custom properties needed before this section can render correctly.** Of the 19
   `--de-*` tokens the Colors agent found, 8 are exact-hex duplicates of tokens already in
   `clone/src/app/globals.css` and can be aliased; **10 are genuinely new** and must be added:
   `--de-panel-hover` (#131313), `--de-border` (#ffffff1a — white-based alpha, do **not** alias to
   the existing blue-tinted `--bios-border`), `--de-border-subtle` (#ffffff0f, same caveat),
   `--de-reject` (#ffffffe0), and 5 canvas-only tokens: `--de-canvas-glow` (#8edc8708),
   `--de-canvas-line` (#c9d4e41a), `--de-canvas-line-soft` (#c9d4e40f), `--de-canvas-line-active`
   (#8edc8780), `--de-canvas-line-dim` (#c9d4e408), `--de-canvas-grid` (#c9d4e409). `--de-panel`
   is referenced on the live site but **undefined** (a real authoring bug there) — omit it
   entirely in the clone too; don't invent a fill color for it.

6. **Custom breakpoints needed in `globals.css`.** This section (and How-it-works) both depend on
   a site-specific `tablet` breakpoint at exactly `(min-width: 800px)` and a `phone` variant at
   `(max-width: 799px)` — confirmed directly in the compiled source stylesheet by the Layout
   agent. Neither exists yet in the clone's Tailwind theme (confirmed via search — no `tablet:`/
   `phone:` variant is used anywhere in `clone/src/` today). These must be added under `@theme`
   before Phase 4 can author this section's responsive classes 1:1. Standard `lg:` (1024px) is
   already available via Tailwind's default scale.

7. **Mobile (<800px) is not a 3-way stack — it's a completely different, static layout.** Below
   the tablet breakpoint, the chart becomes non-interactive (pointer-events:none, hit-target
   overlay `display:none`) and the ENGINES list, FILTERS list, and description panel are all
   `display:none` in full — replaced by one static overview card whose copy does not change
   (confirmed static across a 14-second idle wait, vs. ≤3s desktop autoplay). Don't build a
   responsive "stack the three columns" mobile variant; build a genuinely different, simpler
   mobile component.

8. **The "ENGINES"/"FILTERS" accordion is dead scaffolding.** Real `aria-expanded` toggle
   plumbing exists but produces no visible effect at any breakpoint (desktop: header is
   `pointer-events-none` and the list is always full height; mobile: the whole `<section>`
   including the header is `hidden`). Replicate the markup for DOM parity if you want it, but
   don't spend time wiring real show/hide behavior — it does nothing on the live site either.

9. **Animation timing (exact particle count, easing) is explicitly unverified, not guessed.** The
   Components agent's Browser pane was backgrounded for its entire session, which paused the
   site's own canvas draw loop at a compositor level (verified not spoofable via `document.hidden`
   tricks). The chart's static scaffold (lane positions, dash/band structure, per-lane
   independence, colors) is confirmed with high confidence; exact particle density/speed/easing
   is marked `[UNCLEAR — environment constraint]` in the Components doc below. **Do one live
   visual pass with the Browser pane foregrounded before final polish on this component.**

---

## Layout

# Layout Analysis — Software

Scope: structure, containers, grid/flex mechanics, breakpoints, position/z-index. Colors,
typography, and exact spacing-scale/Tailwind-token mapping are owned by the other dimension
specs in this folder (`colors.md`, `typography.md`, `spacing.md`) — cross-checked against all
three below and everything here is consistent with their independent findings.

**Verification method**: every fact below was confirmed live this session via
`getComputedStyle`/`getBoundingClientRect` queries against `https://ai.bio.xyz/#software`
(Claude Browser MCP), not read off a screenshot or inferred from class names alone. Class names
are quoted verbatim from the live DOM. See the tooling gotcha in Anti-Patterns #9 — it affects
how you should trust ANY "measured at 1440px" claim from this cloning effort, not just this doc.

## Container

- **`<section id="software">`** itself has **no max-width** — it's full viewport width. Its own
  classes are `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`, i.e. it supplies the
  section's horizontal/vertical padding directly on the `<section>`, not on an inner wrapper.
  Padding is responsive (see Breakpoint Behavior) and the horizontal side has a **non-monotonic**
  override: `tablet:px-8` (32px) at ≥800px gets *reduced* to `lg:px-4` (16px) at ≥1024px. Don't
  "fix" this thinking it's a mistake — it's confirmed live at both 1024 and 1440.
- **Actual content container**: `<div class="mx-auto w-full max-w-[1440px]">` — this is the
  element that centers and caps content. `margin: 0 auto`, `width: 100%`, `max-width: 1440px`.
  Because the section's own padding is subtracted first, this div never actually *hits* 1440px
  in practice at realistic viewport widths (it renders at 1408px at a 1440px viewport, since
  1440 − 16×2 = 1408 < 1440). Rendered content width by viewport: **1408px @1440, 992px @1024,
  744px @768, 366px @390.**
- **Headline + paragraph is CSS GRID, not flex** (worth calling out explicitly since it's easy to
  assume flex for a two-item side-by-side row):
  `<div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16">`
  - **Below 800px**: `grid-cols-1` — headline and paragraph **stack**, h2 first (DOM order),
    paragraph second, with `gap-y-3` (12px) between them.
  - **≥800px**: `tablet:grid-cols-2` — two **equal** columns (confirmed `1fr 1fr` behavior:
    672px/672px @1440, 464px/464px @1024 — always exactly half the content width minus the
    gap), h2 left, paragraph right, `items-start` (top-aligned, not stretched/centered).
  - **The 1→2 column breakpoint is 800px, a site-specific custom breakpoint
    (`--breakpoint-tablet: 800px`), not Tailwind's stock `md:768px`.** Verified live: at exactly
    768px viewport width the layout is still single-column/mobile. This is the single most
    important number in this whole document — get it wrong and the section reflows one
    increment too early everywhere.
  - Column-gap is itself responsive within the "desktop" state: 48px (800–1023px, inferred from
    the `gap-x-12` base class — not a width this session tested directly) → **64px** at ≥1024px
    (`lg:gap-x-16`, confirmed live at both 1024 and 1440).

## Grid / Flex Config

**Below the headline row**, everything is a vertical flex stack:
`div.mt-8.tablet:mt-20` (32px mobile / 80px ≥800px top margin) wraps
`div.flex.flex-col.gap-6.tablet:gap-10` (24px mobile / 40px ≥800px gap) with exactly two
children, in order: **(1) the chart block, (2) the two-column detail explorer.**

### Chart block

The chart lives inside its own bordered/padded card (`rounded-[6px] border`, confirmed by
cross-referencing `spacing.md`'s `p-4 tablet:p-5` finding against this session's measured
effective content width — the numbers reconcile exactly). Inside that card:

1. **Header row**:
   `div.mb-4.flex.flex-col.items-start.gap-1.tablet:flex-row.tablet:items-baseline.tablet:justify-between.tablet:gap-4`
   — flex, **column** (stacked) below 800px, **row + `justify-between`** (spread apart) at
   ≥800px. Two `<span>`s: left = the "GENERATE → FILTER → SHORTLIST"-style label, right = the
   "100 → 10" counter, right-aligned flush to the card's right edge at desktop width.

2. **Chart area** — this answers the "how is it sized" question directly:
   `div.relative.-mx-1.h-[min(300px,46vw)].min-h-[220px].pointer-events-none.tablet:h-[min(360px,40vw)].tablet:min-h-[260px].tablet:pointer-events-auto`
   - **Width**: fluid/auto — fills its parent, then bleeds 4px past the card's own padding on
     each side via `-mx-1` (negative margin). Not a fixed px width.
   - **Height**: **not aspect-ratio, not an SVG viewBox** — it's a CSS `min()` expression
     clamped by a `min-height` floor:
     - `<800px`: `height: min(300px, 46vw)`, floored at `min-height: 220px`. Measured: **300px
       @768** (46vw=353px, so the 300px cap wins), **220px @390** (46vw=179px, so the
       `min-height` floor overrides it — the formula would want to shrink further but can't).
     - `≥800px`: `height: min(360px, 40vw)`, floored at `min-height: 260px`. Measured: **360px
       @1024 and @1440** (40vw is 410px/576px respectively at those widths, so the 360px cap
       wins both times — you will not see this height change again above 1024px).
   - **Interactivity gate**: `pointer-events: none` below 800px, `auto` at ≥800px — the chart is
     inert/decorative below the tablet breakpoint (see Anti-Patterns #4).
   - **Rendering surface is a `<canvas>`, confirmed live** (`<canvas class="absolute inset-0
     size-full">`) — this resolves the open question in RECON.md. It is not SVG.
   - Layered on top, two more `position:absolute` children of this same relative box:
     - **Hit-target overlay** (`div.absolute.inset-0.z-10.hidden.select-none.tablet:block`) —
       `display:none` below 800px, `block` at ≥800px. Contains **9 real `<button>` elements**,
       each `aria-label="Isolate <Name>"`, invisible (`bg-transparent`) but real click targets
       laid out with absolute positioning + percentage insets: 3 stacked vertically on the left
       for the engines (RFdiffusion3/BoltzGen/PXDesign, ~69px vertical pitch), and 6 spread
       horizontally for the filters (Structural/Agreement/Physics/Selectivity/Dynamics/
       Developability, ~180px horizontal pitch at 1440, each stretched `top-[12%] bottom-[18%]`
       of the chart's height). This overlay is a **separate DOM layer from the canvas**, not
       hit-testing inside the canvas or SVG shapes.
     - **Text/label overlay** (`div.pointer-events-none.absolute.inset-0`) — column headers
       ("ENGINES"/"FILTERS"/"SHORTLIST"), 6 vertical divider lines with their numeric values
       (50/31/22/16/12/10) positioned along the plot width, the "10" shortlist badge on the far
       right, small per-engine stat rows, and a bottom-left legend
       (`div.absolute.bottom-2.left-3.flex.flex-wrap.gap-x-3.gap-y-1`) with 3 spans — "PASSES" /
       "REJECTED" / "ENGINE LANES" — the third of which is itself `hidden tablet:inline-flex`
       (legend goes 2→3 items at the same 800px breakpoint, though moot below 800px since the
       whole overlay is hidden anyway).

   **Stacking inside this one box, bottom to top**: canvas (auto z-index) → text/label overlay
   (auto z-index, `pointer-events-none` so it never blocks clicks) → hit-target overlay
   (`z-10`, only element in the whole section with a non-auto z-index).

### Two-column detail explorer

`div.grid.gap-y-10.tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)].tablet:items-stretch.tablet:gap-x-12.tablet:gap-y-0`

- **Below 800px**: no base `grid-cols-*` class → implicit single column, items stack, `gap-y-10`
  (40px) between them.
- **≥800px**: explicit **two-column grid, and the columns are asymmetric** —
  `minmax(0,1fr) minmax(0,1.1fr)`, right column ~10% wider than left. Confirmed by measurement,
  not just the class name: **647.6px / 712.4px @1440**, **449.5px / 494.5px @1024** — don't
  build this as an even `grid-cols-2` split or two equal flex-basis columns. Column-gap is
  **48px at both 1024 and 1440** (no `lg:` override on this particular gap, unlike the headline
  row's gap above it — don't assume the two grids share a breakpoint recipe just because they're
  visually stacked). Row-gap is 0 at ≥800px, `items-stretch` (both columns forced to equal
  height = whichever is taller).

**Left column** — `div.flex.flex-col.gap-4.tablet:gap-6` (16px mobile / 24px ≥800px stack gap),
**three children in DOM order**:

1. A mobile-only static overview card (`p-4 tablet:hidden` — hidden ≥800px).
2. An `<section class="rounded-[6px] border tablet:border-0 hidden tablet:block">` for
   "ENGINES" — header button + a `<ul class="mt-4 flex flex-col">` of 3 `<li>` rows. Each row is
   its own 2-column grid, `grid-cols-[minmax(0,1fr)_minmax(5.5rem,auto)]` — flexible
   name/description on the left, a right-aligned badge in a ≥88px column.
3. The same `<section>` pattern again for "FILTERS", 6 `<li>` rows instead of 3.

**The entire `<section>` for both #2 and #3 — header button included, not just the list — is
`hidden` below 800px.** See Anti-Patterns #5/#6 for why this matters more than it looks.

**Right column** — `div.rounded-[6px].border.bg-panel.p-4.hidden.tablet:block`, the description
panel. **Only exists visually at ≥800px**; below that it's `display:none` in full (not
restyled/stacked — removed from the visual layout entirely, so the grid effectively collapses to
just the left column's single mobile card below 800px).

## Breakpoint Behavior

Tested live at all four required widths (`resize_window` + `getComputedStyle`, `window.innerWidth`
re-verified inside every measurement — see Anti-Patterns #9 for why that re-check matters):

| Property | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Section padding (T/B · L/R) | 180px · 16px | 180px · 16px | 64px · 12px | 64px · 12px |
| Content width (inner container) | 1408px | 992px | 744px | 366px |
| Headline+paragraph | 2-col grid, 672/672px | 2-col grid, 464/464px | **1-col, stacked** | 1-col, stacked |
| Headline/paragraph col-gap | 64px | 64px | — (1 col) | — (1 col) |
| Headline-pair → chart margin-top | 80px | 80px | 32px | 32px |
| Chart-block ↔ explorer gap | 40px | 40px | 24px | 24px |
| Chart height | 360px | 360px | 300px | 220px (min-height floor) |
| Chart interactive (pointer-events) | auto | auto | **none** | **none** |
| Chart hit-target overlay | visible | visible | **`display:none`** | **`display:none`** |
| Legend items shown | 3 | 3 | n/a (overlay hidden) | n/a (overlay hidden) |
| Explorer grid | 2 col, 647.6/712.4px | 2 col, 449.5/494.5px | **1 col, stacked** | 1 col, stacked |
| Explorer row-gap (mobile) / col-gap (desktop) | col-gap 48px | col-gap 48px | row-gap 40px | row-gap 40px |
| ENGINES/FILTERS `<section>`s | visible, static height | visible, static height | **`display:none`** | **`display:none`** |
| Description panel (right column) | visible | visible | **`display:none`** | **`display:none`** |
| Mobile overview card | `display:none` | `display:none` | **visible** | **visible** |
| Horizontal overflow | — | — | — | none (`scrollWidth === clientWidth === 390`) |

**What reflows/stacks/disappears, in plain terms:**
- **1440 → 1024**: nothing structural changes. Same column counts, same gaps, same chart height,
  same interactivity. Only raw column *widths* shrink to fit the narrower container. This is
  true across the whole section — see `spacing.md`'s independent confirmation that "everything
  snaps to desktop values already at 1024px."
- **1024 → 768**: this is the one real structural break, and it happens because 768 < 800
  (custom tablet breakpoint), not because of anything to do with 1024/`lg`. Headline+paragraph
  stacks to 1 column. The chart stops being clickable and its hit-target/label overlay
  disappears (canvas keeps animating, nothing else). The engines/filters accordion
  `<section>`s vanish completely (not just collapse — removed from layout). The description
  panel vanishes. In their place, a single static mobile overview card appears. Section padding
  drops sharply (180→64px vertical, 16→12px horizontal).
- **768 → 390**: no further structural change — same single-column, same hidden overlay/panel,
  same visible mobile card. The only numeric change is the chart height hitting its
  `min-height:220px` floor instead of the `min(300px,46vw)` formula's cap.

## Z-index / Position

**Confirmed zero `position: sticky` and zero `position: fixed`** anywhere in `#software` —
independently re-verified this session by iterating every single descendant (191 elements) and
reading `getComputedStyle(el).position`, at three different viewport widths (1440, 1024, and
either 1024/390 depending on tooling state — see Anti-Patterns #9). Count was 0 every time. This
corroborates the task brief's existing claim rather than just trusting it.

Position usage that **does** exist, all mundane:
- `position: static` — the overwhelming majority of elements (default).
- `position: relative` — exactly two roles: (a) the chart area box (`-mx-1 h-[min(...)]...`),
  which exists purely to give its absolutely-positioned children (canvas + both overlays) a
  containing block; (b) a couple of small inline `<span>` wrappers around chart header text,
  each anchoring one absolutely-positioned duplicate span (an overflow/measurement trick, not
  layout-significant).
- `position: absolute` — everything inside the chart area (canvas, both overlay divs, all 9
  "Isolate" buttons, the 6 divider lines + value labels, the shortlist badge, the legend row).
  **All of it is positioned relative to that one chart-area box**, not to the section or the
  viewport. There is no absolute-positioned element anywhere in this section that escapes its
  local containing block.
- `z-index` — only ever declared once in the whole section: `z-10` on the hit-target overlay, to
  sit above the canvas. Every other element is `z-index: auto`. There is no complex stacking
  puzzle here.

## Anti-patterns to avoid

1. **Don't hardcode this section's absolute page Y-offset.** It shifts with viewport width
   because the hero above it reflows: measured `top` was 2151px @1440, 2105px @1024, 2144px
   @768, 2038px @390 in this session — and none of those match `docs/RECON.md`'s recorded
   "1973–3478 @1440w" for this same section (see #9 for the likely cause). Anchor on `#software`
   and normal document flow; never assume a fixed pixel offset from the top of the page.
2. **Headline+paragraph is CSS Grid, not flexbox**, and the 1→2 column switch is a **custom
   800px breakpoint**, not Tailwind's default `md:768px`. A builder who reaches for `md:` here
   (a very natural instinct) will make the section go 2-column 32px too early, and it'll look
   right at a glance but be verifiably wrong at exactly 768px — a width real QA will test.
3. **Don't build the funnel chart as SVG.** It's a `<canvas>` for the animation, with a
   *separate* absolutely-positioned HTML `<button>` overlay for click targets — not SVG shapes
   with hit-testing, not click handlers on canvas coordinates. Also don't size it with
   `aspect-ratio` or a viewBox scale — it's a fluid-width box with a height set by a clamped CSS
   `min()` expression with a `min-height` floor (two different formulas above/below 800px).
4. **Don't make the chart clickable below 800px.** Both `pointer-events: none` on the chart box
   and `display:none` on the entire hit-target overlay are in force below the tablet breakpoint.
   Mobile only ever shows the ambient canvas animation — there is nothing to click, and no
   engine/filter labels are even present to click on.
5. **Don't build a working accordion for "ENGINES"/"FILTERS."** The markup has full accordion
   scaffolding — `aria-expanded`, a `+`/`−`-style icon, a real click handler that does flip
   `aria-expanded` between `true`/`false` (verified live with a delayed re-check; a naive
   synchronous check right after `.click()` misses the state change because React re-renders
   asynchronously). **None of this ever produces a visible expand/collapse for a real user**:
   at ≥800px the header has `pointer-events-none` and the list is unconditionally rendered at
   full height regardless of `aria-expanded`; below 800px the header button *is* clickable but
   it and its list sit inside a `<section>` that is itself `hidden` in full. Don't spend build
   time wiring real show/hide behavior here — replicate the dead scaffolding if you want
   pixel/DOM parity, but don't expect (or debug towards) it doing anything visible.
6. **Don't reuse the desktop description panel as a "stacked mobile version."** Below 800px the
   two-column explorer does not become a 3-way stack of (engines list, filters list, live
   description panel). It becomes ONE static overview card with fixed copy, and the engines
   list, filters list, and description panel are all simply removed from the layout. Verified
   live: that mobile card's text was byte-identical before and after a 14-second idle wait,
   while the task brief's confirmed desktop autoplay changes state within 3 seconds — treat the
   mobile card as static content, not a live mirror of chart selection state. (This is a
   behavior/content fact more than a layout one, but it directly determines whether the mobile
   layout needs to reserve space for a *changing* card — it doesn't.)
7. **The explorer's two columns are asymmetric (`1fr` / `1.1fr`), not equal.** Confirmed by
   measurement (647.6px vs 712.4px @1440). A plain `grid-cols-2` or a 50/50 flex split will be
   visibly off, especially at 1440 where the ~65px difference is easy to notice.
8. **Section horizontal padding gets *smaller* at a wider breakpoint** (`tablet:px-8`=32px at
   ≥800px, overridden down to `lg:px-4`=16px at ≥1024px). This reads like a bug if you're
   porting classes by hand — it isn't; both 1024 and 1440 measured 16px live.
9. **Tooling gotcha for whoever re-verifies any of this**: the Browser-pane `resize_window` tool
   can silently report success while the page is actually still rendering at a stale width —
   observed repeatedly this session (asked for 1440, `window.innerWidth` read back 1024;
   resize_window's own confirmation message can't be trusted). Two fixes that worked reliably:
   (a) chain `resize_window` → a short `wait` → the measurement inside **one** `browser_batch`
   call rather than separate round-trips, and (b) use a dedicated tab (`tabs_create`) rather
   than the default fronted tab, since with 5 dimension agents running in parallel against a
   shared browser context this session, other agents' `navigate`/`resize_window` calls on their
   own tabs were transiently changing which tab was "active" and being measured. **Always
   assert `window.innerWidth` matches what you asked for, inside the same batch, before trusting
   any other number from that call** — this is almost certainly why `docs/RECON.md`'s Software
   Y-offset doesn't match this session's re-verified number at the same nominal width.

---

## Typography

## Typography — Software

> Extracted live from `https://ai.bio.xyz/#software` via `getComputedStyle()` at 1440×900 (unless noted), cross-checked at 1024/768/390. All values below are computed/rendered values, not source CSS guesses. Section DOM range confirmed at `#software`, ~y=1973–3478 @1440w (per `docs/RECON.md`).

### Type Scale (exact computed values)

All font-sizes/line-heights are computed px. "font-family" is the resolved first-in-stack family (full fallback stacks in [Font Families](#font-families)).

#### Headline & intro

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| H2 headline ("Software: Design binders with state-of-the-art AI") | 40px | 300 | 46.4px | normal (0em) | twkEverett |
| Intro paragraph ("Three AI models generate candidates…") | 18px | 400 | 30.96px | normal | Geist |

#### Chart — labels, axes, legend

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Top process legend ("GENERATE → FILTER → SHORTLIST") | 12px | 400 | 18px | 1.68px | Red Hat Mono |
| Top-right counter ("100 → 10") | 12px | 400 | 18px | 1.68px | Red Hat Mono |
| In-chart column corner labels ("ENGINES", "FILTERS") | 11px | 400 | 16.5px | 1.32px | Red Hat Mono |
| In-chart column corner label ("SHORTLIST", green accent) | 11px | 400 | 16.5px | 1.32px | Red Hat Mono |
| Chart lane engine names (RFdiffusion3 / BoltzGen / PXDesign, on the lanes themselves — hidden below tablet bp) | 10px | 400 | 15px | 1.32px | Red Hat Mono |
| Chart filter counts, intermediate 5 of 6 ("50","31","22","16","12" — `leading-none`) | 13px | 400 | 13px | 1.32px | Red Hat Mono |
| Chart filter count, final/shortlist ("10" — no `leading-none`) | 13px | 400 | 19.5px | 1.32px | Red Hat Mono |
| Chart filter axis labels ("Structural","Agreement","Physics","Selectivity","Dynamics","Developability") | 10px | 400 | 12.5px | 1.32px | Red Hat Mono |
| Chart mini-legend ("passes","rejected","engine lanes") | 10px | 400 | 15px | 0.8px | Red Hat Mono |

Note on color: the "50" and final "10" counts render in the green accent (`rgb(142,220,135)`) while "31/22/16/12" render in default-fg (`rgb(201,212,228)`) — this looked state-dependent (tied to the continuous particle-flow animation RECON.md documents), not a fixed per-column rule. Treat as a Colors-dimension concern; the font metrics above are stable regardless of color state.

#### Engine / Filter list (below chart, left column)

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| List section header ("ENGINES", "FILTERS") | 12px | 400 | 16px | 1.68px | Red Hat Mono |
| Engine list item name (RFdiffusion3 / BoltzGen / PXDesign) | 14px | **500** | 19.25px | normal | **twkEverett** |
| Engine list item short-code (diffusion / generative / transformer) | 11px | 400 | 14.6667px | 1.1px | Red Hat Mono |
| Filter list item name (Structural / Agreement / Physics / Selectivity / Dynamics / Developability) | 16px | 400 | 22px | normal | Geist |
| Filter list item short-code (Boltz-2 / ESMFold2 / PRODIGY / Boltz-2 ×8 / MD / ADMET) | 12px | 400 | 16.5px | 0.96px | Red Hat Mono |

#### Description panel — right column, per-item state (click "Isolate X")

Engine panels (name + description only, no metrics fields):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Heading (engine name, e.g. "RFdiffusion3") — rendered as `<a>` | 18px | 400 | 24.75px | normal | **Red Hat Mono** |
| Subtitle ("Generator · diffusion" / "Generator · generative" / "Generator · transformer") | 11px | 400 | 14.6667px | 1.54px | Red Hat Mono |
| Body description | 14px | 400 | 22.75px | normal | Geist |

Filter panels (heading + optional subtitle + compute badge + definition-list of fields — semantic `<dt>`/`<dd>`):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Heading (full name, e.g. "Structural confidence") — plain `<p>`, not a link | 18px | 400 | 22.5px | normal | **Geist** |
| Compute badge ("GPU" / "CPU" / "GPU · HEAVY" / "CPU · LIGHT") | 10px | 400 | 15px | 1px | Red Hat Mono |
| Subtitle callout (e.g. "ipSAE · primary gate" — **Structural filter only**, others omit it) | 10px | 400 | 13.3333px | 1.4px | Red Hat Mono |
| Field label (`<dt>`: "Models / Tools", "Key metrics", "Catches") | 10px | 400 | 13.3333px | 1.4px | Red Hat Mono |
| Field value (`<dd>`/`<a>`: Models/Tools value, Key metrics value) | 14px | 400 | 22.75px | normal | Geist |
| Field value (`<dd>`: Catches value — brighter color than the other two values, same metrics) | 14px | 400 | 22.75px | normal | Geist |

Default/idle panel (shown before any isolate interaction / between autoplay cycles):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Eyebrow label ("The design engine") | 11px | 400 | 14.6667px | 1.54px | Red Hat Mono |
| Tagline ("Generate → 6 orthogonal filters → shortlist → wet lab") | 18px | 400 | 24.75px | normal | Geist |
| Long-form paragraph ("The core gate follows the Overath architecture…") | 14px | 400 | 22.75px | normal | Geist |
| Helper microcopy ("Select an engine or filter for detail.") | 11px | 400 | 14.6667px | normal | Red Hat Mono |

**Important — heading font-family differs by item type.** Engine panel headings compute to **Red Hat Mono**; filter panel headings compute to **Geist**. Same 18px size, different family AND different line-height ratio (24.75px / 1.375 for engines vs 22.5px / 1.25 for filters at desktop — they converge to the same 1.375 ratio at mobile, see Responsive section). Don't assume one shared "panel heading" style — implement two.

---

### Font Families

Three families are in play in this section, confirmed via `getComputedStyle().fontFamily` AND `document.fonts.check(...)` (both returned `true` for all three at the sizes/weights used):

- **Geist** — `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` — body copy: intro paragraph, filter list item names, all description-panel body/field text (engine descriptions, filter Models/Tools & Key metrics & Catches values, filter panel headings, default-panel tagline/paragraph).
- **Red Hat Mono** — `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace` — every small uppercase/tracked micro-label: chart legends, axis labels, mini-legend, list section headers, engine/filter short-codes, engine panel heading + subtitle, filter compute badge + subtitle + dt field labels, default-panel eyebrow + helper line. This confirms the task brief's hypothesis — **yes**, the small uppercase labels are Red Hat Mono.
- **twkEverett** — `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` — the H2 headline, **and** the engine list item names (RFdiffusion3/BoltzGen/PXDesign at 14px/500).

**Correction to the brief's "known site-wide facts":** twkEverett is *not* hero-headline-only. Computed styles show the Software section's H2 (class includes `text-headline-1 … tablet:text-headline-1-lg`) resolves to the twkEverett stack, matching the sitewide `h1`/`h3` samples in `docs/qa/styles.json`. I verified with `document.fonts.check('300 40px twkEverett')` → `true` and `document.fonts.ready` listing `twkEverett`/`twkEverett Fallback` as loaded FontFace entries — the font is actually self-hosted and rendering, not silently falling back to Geist. It also appears, distinctly, on the engine list item names at a much smaller size (14px/500) — a second, easy-to-miss usage. Any headline-tier text in this section (`text-headline-*`/`text-display*` utility classes) should be assumed display-font unless individually verified otherwise; the "hero only" assumption in the brief is incorrect and should be corrected in any shared notes.

**Weights actually observed in this section:** 300 (H2 only), 400 (everything else — the overwhelming default), 500 (engine list item names only). The sitewide global scale in `docs/qa/styles.json` lists 300/600 — **600 does not appear anywhere in the Software section** in my sampling; don't apply a semibold weight here without a specific new observation.

---

### Responsive Type Changes

Tested at 1440 (base), 1024, 768, 390. **The only breakpoint that matters for this section's typography is the custom `800px` "tablet" cutoff** (`--breakpoint-tablet: 800px` in `docs/qa/styles.json`) — 1440 and 1024 are pixel-identical for every element sampled (both ≥800px), and 768/390 are pixel-identical to each other (both <800px, and there is no additional `phone:`-tier reduction inside this section the way the hero H1 has one). Treat it as a single mobile/desktop pair, not four distinct breakpoints.

| Element | ≥800px (1440/1024) | <800px (768/390) |
|---|---|---|
| H2 headline | 40px / 300 / 46.4px | 30px / 300 / 34.8px |
| Intro paragraph | 18px / 30.96px | 18px / 30.96px (no change) |
| In-chart corner labels ("ENGINES"/"FILTERS"/"SHORTLIST", chart lane names) | 11px / 10px, visible | `display: none` — hidden entirely below 800px |
| List section header ("ENGINES"/"FILTERS") | 12px / 16px | 12px / 16px (no change) |
| Engine list item name | 14px / 500 / 19.25px | 16px / 500 / 22px |
| Engine list item short-code | 11px / 14.6667px / 1.1px | 12px / 16px / 1.2px |
| Filter list item name | 16px / 22px | 16px / 22px (no change) |
| Description panel — engine heading | 18px / 24.75px (1.375 ratio) | 20px / 27.5px (1.375 ratio — same ratio, size only) |
| Description panel — engine subtitle | 11px / 14.6667px / 1.54px | 12px / 16px / 1.68px |
| Description panel — filter heading | 18px / 22.5px (**1.25 ratio**) | 20px / 27.5px (**1.375 ratio — ratio also changes**, not just size) |
| Description panel — compute badge (GPU/CPU) | 10px / 15px / 1px | 11px / 16.5px / 1.1px |
| Description panel — filter subtitle / dt field labels | 10px / 13.3333px / 1.4px | 12px / 16px / 1.68px |
| Description panel — field values / body text | 14px / 22.75px (1.625 ratio) | 16px / 27.2px (1.7 ratio — ratio also changes) |

All directly re-measured at all 4 widths except the engine-panel mobile row, which was re-verified once at 390px on a dedicated tab (isolated from other agents' concurrent browser sessions — see note below) to confirm it follows the same token pattern as the filter panel.

**Tooling note:** this browser session is shared with sibling dimension agents (Layout/Colors/Spacing/Components) working the same section in parallel — viewport size and active tab shifted unexpectedly mid-task several times. I mitigated by pinning later reads to a dedicated tab (`tab-4`) and re-asserting `resize_window` immediately before each measurement. All values in this doc were captured with a verified `window.innerWidth` matching the stated breakpoint at read time.

---

### Text Treatments

- **Uppercase + tracked labels are the section's dominant motif.** Every Red Hat Mono micro-label uses `text-transform: uppercase` (source text is often mixed/lowercase, e.g. `"engines"`, `"Structural"`, `"The design engine"` — the visual all-caps is purely CSS). Letter-spacing clusters into a few clean em-based tokens that scale with font-size rather than fixed px:
  - **0.14em** — top chart legend, "100 → 10", engine-panel subtitle, filter dt field labels, filter subtitle callout (10px×1.4px, 11px×1.54px, 12px×1.68px are the same token at different base sizes).
  - **0.12em** — in-chart corner labels, chart axis engine names, chart filter axis labels, list section headers behave close to this band (11px×1.32px; the 12px list-header uses 1.68px which is actually the 0.14em token, not 0.12em — headers and corner-labels are NOT the same token despite similar look, confirm against source before merging into one CSS class).
  - **0.1em** — engine list short-code (11px×1.1px desktop, 12px×1.2px mobile).
  - **0.08em** — filter list short-code (12px×0.96px), chart mini-legend (10px×0.8px).
  - twkEverett and Geist text (headline, body, engine list names, filter list names, panel headings/values) use `letter-spacing: normal` throughout — tracking is exclusively a Red Hat Mono/uppercase-label device in this section.
- **No gradient text, no text-shadow** observed anywhere in this section.
- **Color is used as a secondary emphasis channel layered on the type scale**, not a substitute for it (full palette is the Colors agent's scope, flagging only what's needed to implement text correctly):
  - Each engine has a fixed identity accent applied to its name/heading when isolated: RFdiffusion3 = green `rgb(142,220,135)`, BoltzGen = blue `rgb(66,168,212)`, PXDesign = purple `rgb(182,140,242)`. Non-isolated engines fall back to muted `rgb(147,154,166)`.
  - Filter headings do **not** get a per-item accent color — always default-fg `rgb(201,212,228)` regardless of which filter is isolated.
  - Within a filter panel's field values specifically: a linked tool name (`<a>`, e.g. "Boltz-2", "ESMFold2-Fast", "mmseqs2", "Foldseek") is green `rgb(142,220,135)`; a plain Models/Tools or Key-metrics value is muted `rgb(147,154,166)`; the Catches value is brighter default-fg `rgb(201,212,228)` — same 14px/22.75px Geist metrics in all three cases, color only.
- **Semantic structure**: filter panels use a real `<dl>`/`<dt>`/`<dd>` definition list for the Models/Tools, Key metrics, and Catches fields. Engine panels use plain `<p>` tags (no dl) since they only ever have name + one description line. Build these as two distinct sub-components, not one generic "panel" with conditionally-hidden fields.
- **Tabular numbers**: all chart numeric counts (50/31/22/16/12/10) carry `tabular-nums` (fixed-width digits) — matters for the funnel-chart alignment during the particle animation.

---

### Exact Copy (verbatim)

Quoted exactly as read from computed `textContent`; the visual all-caps you'll see on the live labels below is CSS `text-transform: uppercase`, not the underlying source casing — source casing is preserved here.

**Headline / intro**
> "Software: Design binders with state-of-the-art AI"
> "Three AI models generate candidates, then six filters cut a hundred designs down to the ten most likely to work — about 35 minutes and $8 of compute per run."

**Chart**
- Top legend: "GENERATE → FILTER → SHORTLIST"
- Top-right counter: "100 → 10"
- Column corner labels: "engines" / "filters" / "shortlist" (last one green)
- Filter axis (count + label pairs, left to right): "50 STRUCTURAL", "31 AGREEMENT", "22 PHYSICS", "16 SELECTIVITY", "12 DYNAMICS", "10 DEVELOPABILITY" (source casing: "Structural","Agreement","Physics","Selectivity","Dynamics","Developability")
- Mini-legend: "passes" / "rejected" / "engine lanes"

**Engine list** (name — short-code — full aria-label description, all verified against on-screen panel text)
- RFdiffusion3 — diffusion — "De novo backbone diffusion: explores structural space in parallel with other engines."
- BoltzGen — generative — "Generative binder proposals conditioned on the resolved target structure."
- PXDesign — transformer — "Transformer-based design: sequence–structure co-design for peptide binders."

**Engine description-panel content** (heading / subtitle / body — captured by clicking each "Isolate [Engine]" button)

| Engine | Panel heading | Subtitle | Body |
|---|---|---|---|
| RFdiffusion3 | RFdiffusion3 | Generator · diffusion | De novo backbone diffusion: explores structural space in parallel with other engines. |
| BoltzGen | BoltzGen | Generator · generative | Generative binder proposals conditioned on the resolved target structure. |
| PXDesign | PXDesign | Generator · transformer | Transformer-based design: sequence–structure co-design for peptide binders. |

**Filter list** (name — short-code)
- Structural — Boltz-2
- Agreement — ESMFold2
- Physics — PRODIGY
- Selectivity — Boltz-2 ×8
- Dynamics — MD
- Developability — ADMET

**Filter description-panel content** (captured by clicking each "Isolate [Filter] filter" button — heading / compute badge / subtitle (Structural only) / Models·Tools / Key metrics / Catches)

1. **Structural** → heading: "Structural confidence" · badge: "GPU" · subtitle: "ipSAE · primary gate" · Models/Tools: "Boltz-2" · Key metrics: "ipSAE (primary), iPTM, pLDDT, refold RMSD, PAE" · Catches: "Designs that don't fold or form a coherent interface."
2. **Agreement** → heading: "Cross-model agreement" · badge: "GPU" · (no subtitle) · Models/Tools: "ESMFold2-Fast · 3-seed ensemble" · Key metrics: "Interface RMSD vs Boltz-2 pose" · Catches: "Boltz-2 hallucinations: e.g. a GLP-1R binder placed +22Å away."
3. **Physics** → heading: "Physics energetics" · badge: "CPU" · (no subtitle) · Models/Tools: "PRODIGY + FreeSASA" · Key metrics: "ΔG, buried ΔSASA, ΔG/ΔSASA" · Catches: "Shallow, nonspecific interfaces with no driving force."
4. **Selectivity** → heading: "Selectivity" · badge: "GPU" · (no subtitle) · Models/Tools: "Boltz-2 × 8 paralogs (mmseqs2 + Foldseek, 398-GPCR DB)" · Key metrics: "Δ-ipSAE ≥ 0" · Catches: "Binders that hit the whole receptor family."
5. **Dynamics** → heading: "MD simulation" · badge: "GPU · HEAVY" · (no subtitle) · Models/Tools: "Dynamic physics · membrane-embedded" · Key metrics: "Complex stability over time" · Catches: "Complexes that look right statically but fall apart dynamically."
6. **Developability** → heading: "ADMET / developability" · badge: "CPU · LIGHT" · (no subtitle) · Models/Tools: "Solubility · aggregation · half-life · immunogenicity · protease stability" · Key metrics: "Per-property developability flags" · Catches: "Peptides that don't survive the body."

**Default/idle panel** (shown pre-interaction / between autoplay cycles)
> Eyebrow: "The design engine"
> Tagline: "Generate → 6 orthogonal filters → shortlist → wet lab"
> Paragraph: "The core gate follows the Overath architecture: one DL confidence metric plus one orthogonal physicochemical descriptor, with cross-model agreement as the false-positive filter. Filters 1–4 are the fast core (<1 hr, <$7, mostly CPU). MD and ADMET are deeper validation that runs on the survivors."
> Helper: "Select an engine or filter for detail."

No text was unreadable or cut off — every string above was read directly from `element.textContent`, not transcribed from a screenshot.

---

## Colors

# Colors — Software

Section: `#software` (BIOS chart "GENERATE → FILTER → SHORTLIST"), ~y=2150–3609 @ 1440px.

All values below were read live from `https://ai.bio.xyz/` via `getComputedStyle()` on the actual
chart/list/panel DOM nodes (not estimated from screenshots), plus `getImageData()` pixel sampling
of the `<canvas>` element for the chart-drawn (non-HTML) parts. Interaction states were captured by
clicking the real "Isolate …" controls in the DOM.

## Palette

| Role | Value | Used on |
|------|-------|---------|
| Section headline text | `#c9d4e4` `rgb(201,212,228)` — global `text-fg` (**not** a `--de-*` token) | h2 "Software: Design binders with state-of-the-art AI" |
| Section body/intro text | `#939aa6` `rgb(147,154,166)` — global `text-fg-secondary` | p "Three AI models generate candidates…" |
| Chart header caption | `var(--de-fg-muted)` → `#939aa6` | "GENERATE → FILTER → SHORTLIST" / "100 → 10" small mono readout above the chart (uniform color across all characters — not per-character colored) |
| Chart/detail panel background | **transparent** — `rgba(0,0,0,0)`, confirmed via `getComputedStyle` AND `canvas.getImageData` (corner alpha ≈ 0) | Chart outer box, description panel box — both let the page background (`#050608`) show through (see Backgrounds) |
| Chart/detail panel border | `var(--de-border)` → `#ffffff1a` = `rgba(255,255,255,0.102)` | Chart outer box border, description panel border, GPU/CPU spec badge border, mobile-only ENGINES/FILTERS accordion border |
| Chart gridlines (canvas) | `var(--de-canvas-grid)` → `#c9d4e409` = `rgba(201,212,228,0.035)` | The 6 vertical filter-column gridlines (STRUCTURAL/AGREEMENT/PHYSICS/SELECTIVITY/DYNAMICS/DEVELOPABILITY) |
| Chart connector line (default) | `var(--de-canvas-line)` → `#c9d4e41a` = `rgba(201,212,228,0.102)` | Base opacity of the engine→filter→shortlist lane lines |
| Chart connector line (soft) | `var(--de-canvas-line-soft)` → `#c9d4e40f` = `rgba(201,212,228,0.059)` | Softer lane-line variant |
| Chart connector line (dim) | `var(--de-canvas-line-dim)` → `#c9d4e408` = `rgba(201,212,228,0.031)` | Dimmed lane-line variant (non-isolated lanes when something else is isolated) |
| Chart connector line (active) | `var(--de-canvas-line-active)` → `#8edc8780` = `rgba(142,220,135,0.502)` | The highlighted/isolated lane's connector line (green at 50%) |
| **Engine lane 1 — RFdiffusion3** | `var(--de-green)` → `#8edc87` = `rgb(142,220,135)` | Canvas dot + label dot (`shadow-[0_0_6px_var(--de-green)]` glow), lane line, list-item name when isolated, detail-panel title/link + status dot when isolated |
| **Engine lane 2 — BoltzGen** | `var(--de-blue)` → `#42a8d4` = `rgb(66,168,212)` | Same roles as above, blue lane |
| **Engine lane 3 — PXDesign** | `var(--de-purple)` → `#b68cf2` = `rgb(182,140,242)` | Same roles as above, purple lane |
| "Passes" particle | `var(--de-green)` → `#8edc87` | Legend swatch: `<span class="size-1 rounded-full bg-[var(--de-green)]">` + "passes" label; canvas flow particles that survive a filter (same token) |
| "Rejected" particle | `var(--de-reject)` → `#ffffffe0` = `rgba(255,255,255,0.878)` | Legend swatch: `<span class="h-4 w-px bg-[var(--de-reject)]">` (a vertical **tick**, not a dot) + "rejected" label; canvas particles dropped by a filter |
| SHORTLIST column label | `var(--de-green)` → `#8edc87` | "shortlist" header text inside the canvas-overlay column headers (engines/filters headers are `--de-fg-muted`; shortlist alone is green) |
| Legend "engine lanes" swatch | `var(--de-blue)` + `var(--de-purple)` dots | `<span>…engine lanes</span>` legend entry (uses 2 of the 3 lane colors as its icon) |
| Unselected engine name (list) | `var(--de-fg-muted)` → `#939aa6` | "RFdiffusion3" / "BoltzGen" / "PXDesign" row label, default state |
| Unselected engine type (list) | `var(--de-fg-secondary)` → `#939aa6` | "diffusion" / "generative" / "transformer" row label (uppercase), default state |
| Unselected filter name (list) | `var(--de-fg-secondary)` → `#939aa6` | "Structural" / "Agreement" / … row label, default state |
| Unselected filter model (list) | `var(--de-fg-muted)` → `#939aa6` | "Boltz-2" / "ESMFold2" / … row label, default state |
| **Selected/isolated engine name** | `var(--de-green\|blue\|purple)` matching its lane | Row label brightens from muted gray to the full lane color |
| Selected engine's type label | `var(--de-fg)` → `#c9d4e4` | Brightens from `fg-secondary` to full bright `fg` (does **not** turn the lane color — only the name does) |
| **Selected/isolated filter name** | `var(--de-fg)` → `#c9d4e4` | Brightens to bright neutral (filters are never lane-colored, unlike engines) |
| Selected filter's model label | `var(--de-green)` → `#8edc87` | Always turns green regardless of which filter is isolated |
| List-item row divider | `var(--de-border-subtle)` → `#ffffff0f` = `rgba(255,255,255,0.059)` | 1px top-border between consecutive `<li>` rows |
| List-item hover background | `var(--de-panel-hover)` → `#131313` = `rgb(19,19,19)` | `<li>` row hover, **mobile/sub-tablet only** (`tablet:hover:bg-transparent` disables it ≥800px) |
| Description panel background | attempted `var(--de-panel)` → **undefined**, resolves to `rgba(0,0,0,0)` (transparent) | See "Backgrounds" — likely a dead/unused token on the live site |
| Description panel border | `var(--de-border)` → `#ffffff1a` | Panel outer border |
| Description panel divider | `var(--de-border-subtle)` → `#ffffff0f` | 1px rule under the panel's title block |
| Description panel eyebrow (engine card) | `var(--de-fg-muted)` → `#939aa6` | e.g. "Generator · diffusion" caption under an engine's title |
| Description panel eyebrow (filter card) | `var(--de-green)` → `#8edc87` | e.g. "ipSAE · primary gate" caption under a filter's title — **opposite treatment** from the engine card (green, not muted) |
| Description panel title (filter card) | `var(--de-fg)` → `#c9d4e4` | e.g. "Structural confidence" |
| Description panel body copy | `var(--de-fg-secondary)` → `#939aa6` | Descriptive paragraph / `<dd>` values |
| Description panel resource link | `var(--de-green)` → `#8edc87` | e.g. "RFdiffusion3", "Boltz-2" links (`underline-offset-2 hover:underline`), with an inline document/external-link SVG icon using `stroke="currentColor"` (inherits the same green) |
| Status dot (description panel) | `bg-[var(--de-green\|blue\|purple)]` + `shadow-[0_0_6px_var(--de-X)]` | 8px dot next to an isolated engine's title, colored to match its lane |
| "GPU"/"CPU" spec badge | border `var(--de-border)` (`#ffffff1a`), text `var(--de-fg-muted)` (`#939aa6`), **no** background fill | Small `rounded-md border px-2 py-1` chip in the filter detail panel (e.g. "GPU"). This is the closest thing to the brief's "CPU-style icon badge" — it is a **text-only chip, no icon/SVG graphic** |
| Focus ring | `var(--de-green)` → `#8edc87`, ring-offset color `var(--de-bg)` → `#050608` | `focus-visible:ring-2 ring-[var(--de-green)] ring-offset-2 ring-offset-[var(--de-bg)]` on every list button and canvas hit-area button |

### Interaction states verified (Isolate buttons)

The chart exposes 9 real, labeled hit-targets confirmed via `aria-label` (not just visual hover):
`Isolate RFdiffusion3`, `Isolate BoltzGen`, `Isolate PXDesign`, `Isolate Structural filter`,
`Isolate Agreement filter`, `Isolate Physics filter`, `Isolate Selectivity filter`,
`Isolate Dynamics filter`, `Isolate Developability filter`. Clicking each and reading the
resulting classes confirmed:

- Isolating an **engine** (e.g. RFdiffusion3): its list name → `text-[var(--de-green)]` (its lane
  color), its type label → `text-[var(--de-fg)]` (brightens, does not tint). The description panel
  shows that engine's title (sometimes a link, e.g. RFdiffusion3 → `index.bio.xyz`, sometimes plain
  text, e.g. BoltzGen has no link) in the lane color, plus a matching glowing status dot, an eyebrow
  caption in **muted gray**, a divider, and body copy in `fg-secondary`.
- Isolating a **filter** (e.g. Structural): its list name → `text-[var(--de-fg)]` (bright neutral,
  never colored), its model label → `text-[var(--de-green)]` (always green). The description panel
  shows the filter's title in bright `fg`, an eyebrow caption in **green** (inverse of the engine
  card), a "GPU"/"CPU" badge top-right, a divider, and a `<dl>` of Models/Tools with green resource
  links.
- Isolating anything resets the *other* group (isolating a filter returns all 3 engines to their
  default muted state, and vice versa) — engines and filters are mutually-exclusive selections.
- All unselected/default rows share one pair of values: name/type text is `#939aa6`, whether the
  class used is `--de-fg-muted` or `--de-fg-secondary` (both resolve to the identical hex — they're
  semantic aliases, not visually distinct).

## Backgrounds

- **Chart background:** No fill at all. Both the chart's outer `<div>` (`rounded-[6px] border
  border-[color:var(--de-border)] p-4`) and the `<canvas>` itself are transparent —
  `getComputedStyle(...).backgroundColor` = `rgba(0,0,0,0)`, and `canvas.getImageData()` at multiple
  corner points returned effectively alpha-0 pixels. The visible dark background is simply the
  page/section background showing through: `#050608` (`rgb(5,6,8)`), same as `--de-bg` and the
  clone's existing `--bios-dark-bg` / `--color-bios-ink`.
- **Canvas glow effect:** `--de-canvas-glow: #8edc8708` (`rgba(142,220,135,0.031)`, i.e. BIOS green
  at ~3% alpha) is a soft ambient bloom rendered directly on the canvas (not CSS). Confirmed by
  sampling a horizontal strip of canvas pixels: alpha rises smoothly from ~0.004 at the edges to a
  peak of **0.031** (=8/255, an exact match for the token's alpha byte) near the chart's horizontal
  center, with the sampled RGB skewing green (`~128,191,128`) at the peak — consistent with a
  low-alpha green radial gradient or a large-blur canvas shadow centered behind the active lane. It
  reads as a faint green haze, not a hard shape.
- **No background-image, gradient, or noise texture** was found anywhere in the section's computed
  styles or canvas sampling beyond the glow described above.
- The one exception to "no fill" is `--de-panel-bg: #0f0f0f` and `--de-panel-hover: #131313`, which
  exist as tokens but **`--de-panel-bg` is not actually consumed by anything in this section's DOM**
  — only `--de-panel-hover` is used (mobile list-row hover). Do not assume the chart or detail panel
  render on top of `#0f0f0f`; they render on top of the page background.

## CSS Custom Properties

All 19 `--de-*` tokens found in `docs/qa/styles.json`, re-verified live via
`getComputedStyle(document.getElementById('software')).getPropertyValue('--de-x')` — every one
resolves identically whether read from `:root`/`<html>` or from the `#software` element itself, so
these are plain global custom properties (the `de-` prefix is a naming convention for "design
engine" chart, not an actual CSS scope/shadow-root).

| Token | Resolved value | Overlaps an existing `--bios-*` / clone token? |
|---|---|---|
| `--de-blue` | `#42a8d4` | = `--color-bios-blue` (already in `globals.css`) |
| `--de-green` | `#8edc87` | = `--color-bios-green` (already in `globals.css`) |
| `--de-purple` | `#b68cf2` | = `--color-bios-purple` (already in `globals.css`) |
| `--de-fg` | `#c9d4e4` | = `--color-bios-fg` (already in `globals.css`) |
| `--de-fg-secondary` | `#939aa6` | = `--color-bios-muted` (already in `globals.css`) |
| `--de-fg-muted` | `#939aa6` | = `--color-bios-muted` (identical hex to `de-fg-secondary` too — 3-way alias) |
| `--de-bg` | `#050608` | = `--color-bios-ink` / `--bios-dark-bg` (already in `globals.css`) |
| `--de-panel-bg` | `#0f0f0f` | = `--color-bios-surface` (already in `globals.css`) — **but unused within this section**, see Backgrounds |
| `--de-panel` | *(empty/undefined)* | **No equivalent — not defined anywhere.** Referenced by `bg-[var(--de-panel)]` on 2 elements; resolves to transparent. Treat as a live-site authoring bug; do **not** invent a fill color for it in the clone, or you'll introduce a visible regression vs. the real site. |
| `--de-panel-hover` | `#131313` | **New** — no existing `--bios-*` match (closest is `--bios-dark-fill` `#1f1f1f`, which is visibly lighter/wrong) |
| `--de-border` | `#ffffff1a` (`rgba(255,255,255,0.102)`) | **New — do not reuse `--bios-border-default`.** That token is `#c9d4e41f` (cool blue-tinted alpha); this one is pure white alpha. Different color family despite similar magnitude. |
| `--de-border-subtle` | `#ffffff0f` (`rgba(255,255,255,0.059)`) | **New — do not reuse `--bios-border-subtle`** (`#c9d4e414`, cool-tinted). Same issue as above. |
| `--de-reject` | `#ffffffe0` (`rgba(255,255,255,0.878)`) | **New**, no equivalent |
| `--de-canvas-glow` | `#8edc8708` (`rgba(142,220,135,0.031)`) | **New**, no equivalent |
| `--de-canvas-line` | `#c9d4e41a` (`rgba(201,212,228,0.102)`) | **New**, no equivalent |
| `--de-canvas-line-soft` | `#c9d4e40f` (`rgba(201,212,228,0.059)`) | **New**, no equivalent |
| `--de-canvas-line-active` | `#8edc8780` (`rgba(142,220,135,0.502)`) | **New**, no equivalent |
| `--de-canvas-line-dim` | `#c9d4e408` (`rgba(201,212,228,0.031)`) | **New**, no equivalent |
| `--de-canvas-grid` | `#c9d4e409` (`rgba(201,212,228,0.035)`) | **New**, no equivalent |

**Action for the Tailwind/globals.css build:** 8 of the 19 tokens are exact-hex duplicates of colors
the clone already exposes as `--color-bios-*` (`bg-bios-*`/`text-bios-*` utilities) — those can be
aliased (`--de-blue: var(--color-bios-blue);` etc.) rather than re-declared. The other **10 are
genuinely new, chart-scoped values** (`de-panel-hover`, `de-border`, `de-border-subtle`, `de-reject`,
and the 5 `de-canvas-*` line/grid/glow tokens) that don't exist in `globals.css` today and need to be
added as plain CSS custom properties for this section to render correctly — they're consumed via
arbitrary-value syntax (`bg-[var(--de-x)]`) on the live site, not via generated Tailwind utility
classes, so adding them as plain `:root` (or section-scoped) custom properties matches the source
more faithfully than registering them under `@theme`. `--de-panel` should be **omitted entirely**
(left undefined) to match the live site's transparent result.

## Transparency / Blur

- **No `backdrop-filter` and no CSS `filter`** anywhere in the section — swept every element's
  computed style; both returned empty. There is no frosted-glass/blur panel effect in this section.
- Translucency here is achieved entirely through **alpha-channel hex colors** (8-digit hex customs
  properties), not through blur:
  - Borders: `#ffffff1a` (~10%), `#ffffff0f` (~6%)
  - Rejected-particle mark: `#ffffffe0` (~88%, i.e. a near-solid off-white tick, not very transparent)
  - Canvas lines/grid: `#c9d4e41a` (~10%), `#c9d4e40f` (~6%), `#c9d4e408` (~3%), `#c9d4e409` (~3.5%)
  - Canvas glow / active lane: `#8edc8708` (~3% green), `#8edc8780` (~50% green)
- **Glow (bloom) is done via `box-shadow`, not blur/alpha, for the small HTML dots.** Both the
  chart's lane-indicator dots and the description-panel status dot use
  `box-shadow: 0 0 6px 0 <color>` (0 spread, 6px blur) resolving to the **fully opaque** lane color
  (e.g. `rgb(142,220,135)` for green, confirmed via computed `boxShadow`) — the soft look comes
  purely from the 6px blur radius, the shadow color itself carries no alpha.
- The one genuinely blur-like effect is the canvas-drawn **`--de-canvas-glow`** ambient haze
  described under Backgrounds — that one is real alpha-based softness (~3% green), pixel-confirmed,
  and is the closest thing to a "glow" effect in this section.

---

## Spacing

## Spacing — Software

> Source: live `getComputedStyle()` / `getBoundingClientRect()` reads on https://ai.bio.xyz/ `#software`
> (viewport 1440×900 unless noted). Cross-checked against `docs/qa/styles.json` → `spacing_scale`.
> Tailwind spacing unit on this site is `--spacing: .25rem` (4px), i.e. utility `N` = `N*4px`.

### Section Container

`<section id="software">` classes: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`

| Property | Mobile <~phone (inferred from class, not empirically hit) | ≥phone, <800px (390 & 768 tested) | 800–1023px tablet band (inferred from class — no width in this band was tested directly) | ≥1024px lg (1024 & 1440 tested) |
|---|---|---|---|---|
| padding-top / bottom | 56px (`py-14`) | 64px (`phone:py-16`) | 180px (`tablet:py-45`) | 180px (unchanged — same class, no `lg:` override) |
| padding-left / right | 12px (`px-3`) | 12px (`px-3`) | 32px (`tablet:px-8`) | **16px** (`lg:px-4` overrides the tablet value) |

- Inner container: `div.mx-auto.w-full.max-w-[1440px]` — max-width **1440px**, no additional padding/margin of its own (`padding: 0`, `margin-left/right: 0`); horizontal inset comes entirely from the section's own `px-*`. At 1440px viewport the inner container renders at **1408px** wide (1440 − 16×2).
- Confirmed via direct measurement at 1440px: `paddingTop/Bottom: 180px`, `paddingLeft/Right: 16px`.

### Component Spacing

| Component | padding | margin | gap |
|---|---|---|---|
| Headline+paragraph grid (`div.grid` wrapping h2 + p) | — | — | column-gap **64px** (`lg:gap-x-16`; 48px `gap-x-12` below 1024px) · row-gap **20px** (`tablet:gap-y-5`; 12px `gap-y-3` below 800px) |
| H2 headline | — | `0` | — |
| Paragraph wrapper (`div.flex.flex-col.gap-6`) | — | — | 24px (`gap-6`) — only one `<p>` present, so this gap does not currently render visually; reserved for a second paragraph |
| Headline-pair → chart block | — | margin-top **80px** (`tablet:mt-20`; 32px `mt-8` below 800px) | — |
| Chart container → engines/filters+description row | — | — | **40px** (`tablet:gap-10`; 24px `gap-6` below 800px) — both are children of one `flex flex-col` wrapper |
| **Chart outer container** (`div.rounded-[6px].border.p-4.tablet:p-5`) | **20px** all sides (`tablet:p-5`; 16px `p-4` below 800px) | — | border-radius 6px, `border` 1px `rgba(255,255,255,.1)` |
| Chart header row ("GENERATE → FILTER → SHORTLIST" / "100 → 10") | — | margin-bottom **16px** (`mb-4`) to canvas | internal gap 16px, `justify-content: space-between` |
| Chart canvas/overlay area | — | `-4px` each side (`-mx-1`, intentional bleed past the box's own padding) | height `min(360px, …)` at desktop, `min(300px,46vw)`/300px at mobile |
| Chart column headers ("ENGINES"/"FILTERS"/"SHORTLIST") | — | positioned `top: 6%` of the 360px canvas area (≈21.6px) | — |
| Chart engine rows (canvas hover zones for RFdiffusion3/BoltzGen/PXDesign) | row height 50.4px | — | **≈18px** vertical pitch between rows — canvas/JS-computed (percentage-based `top`/`translate`), not a Tailwind gap token |
| Chart filter-tick columns (Structural…Developability number+label) | — | number→label gap **4px** (`mt-1`) | **≈178px** horizontal pitch between the 6 columns at 1440px — canvas/JS-computed (evenly distributed across the plot width), not a fixed gap token |
| Chart legend row ("passes · rejected · engine lanes") | — | `bottom: 8px` (`bottom-2`), `left: 16px` (`tablet:left-4`; 12px `left-3` below 800px) from canvas edges | gap **12px** horizontal / **4px** vertical wrap (`gap-x-3 gap-y-1`) |
| **Engines-list items** (RFdiffusion3 / BoltzGen / PXDesign rows) | 6px top/bottom (`tablet:py-1.5`; 12px `py-3` + 44px min-height + top border below 800px) | `0` between rows (rows are flush/contiguous — the rhythm comes from padding+line-height, not a gap) | internal 16px (`tablet:gap-4`) between the name/type block and the right-aligned category badge |
| **Filters-list items** (6 rows: Structural…Developability) | same as engines-list items: 6px top/bottom at desktop, contiguous rows | `0` between rows | internal 16px (`tablet:gap-4`) between name/model and right-aligned metric badge |
| "ENGINES" / "FILTERS" label row (accordion header, static label at desktop) | 0 horizontal at desktop (`tablet:px-0`; 12px `px-3` at mobile) | — | min-height 48px (`min-h-12`) |
| Label row → its list | — | margin-top **16px** (`mt-4`, on the `<ul>`) | — |
| **Engines-list block → Filters-list block** (gap within left column) | — | — | **24px** (`tablet:gap-6`; 16px `gap-4` below 800px) |
| **List column ↔ Description panel column** (the two grid columns) | — | — | **48px** (`tablet:gap-x-12`) column-gap at ≥800px; below 800px the grid becomes single-column and the two stack with **40px** row-gap (`gap-y-10`) instead |
| **Description panel** (`div.rounded-[6px].border.bg-panel.p-4`) | **16px** all sides (`p-4`, not responsive) | — | — |
| Description panel: heading row (title+subtitle vs. compute badge) | — | — | 16px (`gap-4`), `justify-content: space-between`, `align-items: flex-start` |
| Description panel: title → subtitle ("Structural confidence" → "ipSAE · primary gate") | — | margin-top **4px** (`mt-1`) | — |
| Description panel: heading block → divider rule | — | divider `my-4` = **16px** top **and** bottom (1px height line) | — |
| Description panel: **MODELS/TOOLS → KEY METRICS → CATCHES** (the `<dl>` of blocks) | — | — | **16px** (`gap-4`, flex-col) between each block |
| Description panel: each block's label → value ("Models / Tools" → "Boltz-2", etc.) | — | margin-top **4px** (`mt-1`) | — |
| Description panel: "GPU" compute badge | 4px top/bottom (visible padding on the pill) | — | — |

### Spacing Scale Detected

Ascending, in px (Tailwind-token values found in this section):

**4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 180**

Non-token, canvas/JS-computed rhythms observed inside the chart (do not force these into fixed gap utilities — replicate via even distribution / percentage math instead):
- ~18px vertical pitch between the 3 engine hover-rows
- ~178px horizontal pitch between the 6 filter-tick columns at 1440px (scales with container width — it's `plotWidth / 5` between 6 evenly-spaced points, not a fixed px gap)

Cross-check against `docs/qa/styles.json` → `spacing_scale`: this section reuses the same family the rest of the site uses (`8px`, `12px`, `16px`, `40px 16px`, `96px 16px`, gaps `4px/6px/8px/12px/16px`), plus two larger values specific to this section's generous section padding (`80px`, `180px`) not seen in the smaller sampled elements.

### Responsive Spacing Changes

Two effective breakpoints govern this section: a **custom `tablet` breakpoint at 800px** (`--breakpoint-tablet: 800px`), and standard Tailwind **`lg` at 1024px**. A third, smaller "phone" step bumps section vertical padding once between the smallest sizes and 767px.

Tested at 1440 (baseline above), 1024, 768, and 390 — confirmed live via `resize_window` + `getComputedStyle`:

| Property | 390px | 768px | 1024px | 1440px |
|---|---|---|---|---|
| Section padding-top/bottom | 64px | 64px | **180px** | 180px |
| Section padding-left/right | 12px | 12px | **16px** | 16px |
| Headline/paragraph grid columns | 1 col (stacked) | 1 col (stacked) | 2 col | 2 col |
| Headline/paragraph column-gap | 48px | 48px | 64px | 64px |
| Headline/paragraph row-gap | 12px | 12px | 20px | 20px |
| Headline-pair → chart margin-top | 32px | 32px | 80px | 80px |
| Chart-block → list/description gap | 24px | 24px | 40px | 40px |
| Chart container padding | 16px | 16px | 20px | 20px |
| List/description grid | 1 col, row-gap 40px | 1 col, row-gap 40px | 2 col, column-gap 48px, row-gap 0 | 2 col, column-gap 48px, row-gap 0 |
| Engines-list ↔ Filters-list gap | 16px | 16px | 24px | 24px |
| Engines/Filters list rendering | single combined accordion panel (`listCol` mobile child, `p-4`=16px, hidden ≥tablet) | same as 390 | two separate `<section>` blocks, borders removed, static labels | same as 1024 |
| List row vertical padding | 12px (`py-3`) + 44px min-height + top border | same as 390 | 6px (`py-1.5`), no border, no min-height clamp | same as 1024 |

Key takeaway for the builder: **everything in this section snaps to its desktop values already at 1024px** — the only property that changes between 1024 and 1440 is column *widths* (content reflow), not padding/margin/gap. All the responsive branching happens at the 800px `tablet:` breakpoint (plus one `lg:` bump at 1024px for section horizontal padding and the headline-pair column-gap, both of which land on the same final value as everything else tested at 1024px and up).

### Tailwind Mapping

| Exact value | Tailwind utility | Where used |
|---|---|---|
| 4px | `gap-1` / `mt-1` | description-panel title→subtitle, dt→dd, chart number→label |
| 6px | `py-1.5` | engines/filters list-row vertical padding (desktop) |
| 8px | `bottom-2` | chart legend offset from canvas bottom |
| 12px | `px-3` / `gap-x-3` / `left-3` / `gap-y-3` | section h-padding (mobile), legend item gap, headline-pair row-gap (mobile) |
| 16px | `p-4` / `gap-4` / `mt-4` / `mb-4` / `left-4` | description panel padding, list-row internal gap, label→list margin, chart header→canvas margin, legend left offset (desktop) |
| 20px | `p-5` / `gap-y-5` | chart container padding (desktop), headline-pair row-gap (desktop) |
| 24px | `gap-6` | engines-list↔filters-list gap (desktop), paragraph-wrapper gap, chart-block↔list gap (mobile) |
| 32px | `px-8` / `mt-8` | section h-padding (tablet, pre-lg), headline-pair→chart margin (mobile) |
| 40px | `gap-10` / `gap-y-10` | chart-block↔list gap (desktop), list↔description stack gap (mobile) |
| 48px | `gap-x-12` | headline-pair column-gap (mobile), list-column↔description-column gap (desktop) |
| 56px | `py-14` | section v-padding (smallest mobile) |
| 64px | `py-16` / `gap-x-16` | section v-padding (phone), headline-pair column-gap (desktop/lg) |
| 80px | `mt-20` | headline-pair→chart margin (desktop) |
| 180px | `py-45` | section v-padding (desktop, ≥800px) |

Non-token (build with flex/absolute-position math, not a gap utility):
- `-mx-1` (−4px) canvas bleed past the chart container's own padding
- ~18px engine-row pitch and ~178px filter-column pitch inside the canvas overlay — both computed from container height/width divided evenly, not literal spacing classes

Note for the builder: this site's Tailwind `--spacing` base unit is **4px** (not the default 0.25rem-as-generic-rem — confirmed identical value), so any `N` utility not listed above (e.g. an odd value you spot elsewhere) is simply `N*4px`.

---

## Components & Content

# Components — Software

Section: `#software` (H2 "Software: Design binders with state-of-the-art AI"), roughly y=2150–3609
at a 1440px viewport. Verified against the live DOM at https://ai.bio.xyz/ (`javascript_tool`,
`find`, `read_page`) at a 1440×900 viewport, cross-checked against `docs/site-manifest.json`
(`sections[8]`, id="software") and `docs/RECON.md`. All quoted strings, class names, attribute
values and hrefs below were pulled directly from live `outerHTML`/`innerText`, not transcribed
from a screenshot, unless a note says otherwise.

---

## Component Inventory

| Component | Type | shadcn equivalent | Props needed |
|---|---|---|---|
| Section headline | `<h2>` | — (typography primitive) | `title: string` |
| Intro paragraph | `<p>` | — | `body: string` |
| **Design-engine chart card** | Custom — bordered card wrapping a `<canvas>` + absolutely-positioned HTML overlay | No shadcn equivalent (closest primitive: `Card` for the outer border, everything inside is bespoke) | `selected: 'rfd'\|'boltz'\|'px'\|'g1'..'g6'\|null`, `engines[]`, `filters[]`, `onSelect(id)` |
| — Chart header labels (×2) | Per-character `<span>` readout ("GENERATE → FILTER → SHORTLIST", "100 → 10") | — | `text: string` (component renders one char-span per character) |
| — Chart canvas | `<canvas data-animation-canvas="design-engine">` | — | `width`, `height` (backing-store px), `dpr`, `selected`, particle/engine state |
| — Chart hit-target overlay | 9× invisible `<button aria-label="Isolate …">` absolutely positioned over the canvas | Closest: `ToggleGroupItem` (Radix), but rendered invisible/borderless — purely a click/focus target | `id`, `label`, `positionStyle {left,top,width,height}`, `onSelect` |
| — Chart text/legend overlay | `pointer-events-none` HTML layer: axis labels ("engines"/"filters"/"shortlist"), per-engine name+dot, per-filter count+label, shortlist convergence glyph, legend row | — | derived from `engines[]`/`filters[]` + `selected` (drives dim/highlight, see Interaction States) |
| **Engine/Filter explorer** | Custom two-column grid (`grid tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]`) | — | `engines[]`, `filters[]`, `selected`, `onSelect` |
| — Mobile active-item card | Bordered card, `tablet:hidden` (mobile only), duplicates the desktop panel content inline above the lists | `Card` | `activeItem` |
| — ENGINES list section | `<section>` containing a mobile-only accordion trigger (`<button aria-expanded>`, "+" glyph) + `<ul>` of 3 toggle `<button>`s | `Accordion`/`AccordionItem` (mobile only) wrapping a custom single-select list (NOT `Tabs` — all rows stay visible/mounted at once, only one is "active" at a time — closer to a `RadioGroup`/`ToggleGroup` with no visible pressed style) | `items: {id,name,tag}[]`, `selected`, `onSelect` |
| — FILTERS list section | Same shape as ENGINES, 6 items | Same as above | `items: {id,name,tag}[]`, `selected`, `onSelect` |
| — List row button | `<li><button aria-label="…">` — name + right-aligned tag | `ToggleGroupItem`/plain list-row button | `id`, `name`, `tag`, `ariaLabel`, `selected` |
| **Description panel** | Bordered card, desktop-only (`hidden tablet:block`), 3 interchangeable content templates keyed by `selected` | `Card` (`CardHeader`+`CardContent`, roughly) | `mode: 'overview'\|'engine'\|'filter'`, plus the corresponding content object |
| — Overview template | eyebrow + headline + divider + body + hint line | — | `eyebrow, headline, body, hint` |
| — Engine template | title (link for RFdiffusion3 only, plain text otherwise) + colored status dot + eyebrow ("Generator · type") + divider + description | — | `name, href?, accentVar, type, description` |
| — Filter template | title + optional eyebrow (Structural only) + compute badge chip + divider + `<dl>` (Models/Tools, Key metrics, Catches) | `Card` + `dl`-based definition list | `name, eyebrow?, badge, modelsToolsNodes (text+links), keyMetrics, catches` |
| Resource link (inline) | `<a target="_blank" rel="noopener noreferrer">` + trailing external-link glyph SVG | `Button variant="link"` | `href, label` |
| Compute badge chip | `<span>` pill, e.g. "GPU", "CPU · LIGHT" | `Badge variant="outline"` | `label` |

---

## Rendering Technology — CONFIRMED

**The chart is `<canvas>`, not SVG.** Directly verified:

```js
document.querySelectorAll('#software canvas').length // 1
document.querySelectorAll('#software svg').length     // 0
```

```html
<canvas data-animation-canvas="design-engine" class="absolute inset-0 size-full"
        aria-hidden="true" width="2748" height="720"></canvas>
```

- Backing store `2748×720`, CSS size `1374×360` at a 1440px viewport inside a `1248px`-wide
  section → `devicePixelRatio` on the test machine was `2`, and `2748/2 = 1374`, `720/2 = 360`,
  confirming the standard "size canvas at `cssSize * dpr`, then `ctx.scale(dpr, dpr)`" crisp-canvas
  pattern. Replicate this exactly (resize handler must re-read `devicePixelRatio` and reset both
  the attribute size and the CSS size).
- `data-animation-canvas="design-engine"` is a bespoke data-hook, not a library signature.
- **No known canvas/charting library detected.** Checked `window.d3`, `.PIXI`, `.THREE`, `.Konva`,
  `.paper`, `.p5`, `.createjs`, `.fabric`, `.Zdog` — all `undefined`. This confirms RECON.md's
  suspicion: it's a **hand-rolled 2D canvas renderer**, almost certainly a `ctx.clearRect` +
  manual-draw `requestAnimationFrame` loop. Build it the same way (plain `CanvasRenderingContext2D`
  calls) — do not reach for a canvas library.
- **Critical architecture point for the rebuild:** the canvas draws *only* the abstract lane
  paths / dashes / glow / particles. **All text, numbers, dots, and the 9 click targets are
  separate absolutely-positioned HTML elements layered on top**, using percentage-based inline
  `style` (e.g. `style="left:19.5%;width:7%"`, `style="left:12px;top:33%;width:98px;height:14%"`).
  There are three stacked layers inside the chart's relative-positioned wrapper div:
  1. `<canvas>` — particle/line rendering only, `aria-hidden="true"`.
  2. `<div class="absolute inset-0 z-10 hidden select-none tablet:block">` — the 9 interactive
     hit-target `<button>`s (invisible, `bg-transparent`). This whole layer is `hidden` below the
     `tablet:` breakpoint, i.e. **click-isolate is desktop/tablet-only; on mobile the chart has no
     click targets at all** (matches the outer wrapper's `pointer-events-none …
     tablet:pointer-events-auto`).
  3. `<div class="pointer-events-none absolute inset-0 … uppercase" aria-hidden="true">` — all
     text/number/legend/dot overlays, `pointer-events-none` so it never blocks the button layer
     beneath the z-10 layer (DOM order is canvas → buttons(z-10) → text; the text layer has no
     z-index so it paints after/above the buttons in stacking order but is inert to pointer events).
  Build the clone with this same 3-layer split — it's what makes hit-testing (layer 2) cheap
  instead of doing manual canvas hit-testing.

---

## Interaction States Needed

One shared selection state (`data-de-select` value: `rfd`, `boltz`, `px`, `g1`…`g6`, or `null`
for the idle/overview default) drives the chart highlight, the list rows, **and** the description
panel simultaneously. **Confirmed by direct test**: clicking the *list* row button for Selectivity
(`<button data-de-select="g4">` inside the `<ul>`, not the chart-overlay button) produced the
byte-identical panel output as clicking the chart-overlay "Isolate Selectivity filter" button —
both the 9 chart-overlay buttons and the 9 list-row buttons are wired to one shared state keyed by
`data-de-select`, exactly as RECON.md's interaction model implies but not explicitly re-tested
until now.

- **Idle / mount default ("Overview") — CONFIRMED, exact text captured live:** before any
  autoplay tick or click, the panel shows a distinct 4-part template (eyebrow "The design engine",
  headline, body, hint — see Content section) that is structurally different from both the
  engine and filter templates. This is a genuine third panel template, not just "item 0 of 9."
- **Autoplay-cycling state**: per the task's already-confirmed session findings (trusted, not
  re-litigated here), the chart auto-cycles through the 9 engine/filter items on a timer when
  idle. Not independently re-verified live in this pass — see Animation Mechanics limitation below.
- **Selected/pinned state (click)**: clicking any of the 18 buttons (9 chart-overlay + 9 list-row,
  same 9 logical ids) sets `selected` and (per the trusted session notes) pauses autoplay.
- **Hover — button layer (chart-overlay "Isolate" buttons)**: **no CSS hover state exists.** Full
  class list: `absolute -translate-y-1/2 cursor-pointer rounded-md bg-transparent outline-none
  focus-visible:ring-2 focus-visible:ring-[var(--de-green)]` (engine buttons; filter buttons drop
  `rounded-md`/`-translate-y-1/2` and use `top-[12%] bottom-[18%] -translate-x-1/2` instead). There
  is no `hover:` utility anywhere in the class list — only `focus-visible:ring-2
  focus-visible:ring-[var(--de-green)]`. Any mouse-hover "preview" behavior, if it exists, would
  have to be implemented in JS (canvas redraw on `pointerenter`) — **not verified live this
  session** (see limitation below). Build without a hover effect on these unless a later live pass
  finds one.
- **Hover — list row buttons**: class list includes `hover:bg-[var(--de-panel-hover)]`
  (`#131313`) **but it's explicitly cancelled at `tablet:` and up** via `tablet:hover:bg-transparent`.
  At the 1440px target viewport this means **list rows also show no hover background** — the
  `hover:bg-[var(--de-panel-hover)]` only applies below the tablet breakpoint (a11y/touch
  affordance, effectively dead on desktop). Only `focus-visible:ring-2
  focus-visible:ring-[var(--de-green)] focus-visible:ring-offset-2
  focus-visible:ring-offset-[var(--de-bg)]` gives visible feedback on desktop.
- **Hover — resource links** ("Boltz-2", "ESMFold2-Fast", "mmseqs2", "Foldseek", "RFdiffusion3"
  panel title): `underline-offset-2 hover:underline` — **this one genuinely underlines on hover.**
  Color `text-[var(--de-green)]`. All open `target="_blank" rel="noopener noreferrer"` to
  `https://index.bio.xyz/resources/{slug}`, each followed by an inline external-link glyph SVG
  (`aria-hidden="true"`, 24×24 viewBox, stroke-based "file with folded corner + two lines" —
  visually a generic Lucide-style "file" icon, not necessarily a byte-identical Lucide import).
- **Focus** (keyboard): every interactive button in this section uses the same treatment —
  `focus-visible:ring-2 focus-visible:ring-[var(--de-green)]`, and the list rows + mobile accordion
  trigger add `focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--de-bg)]`. No
  `:focus` (non-`:focus-visible`) styling — mouse clicks never show the ring, only keyboard focus.
- **Mobile-only accordion** (ENGINES/FILTERS section headers): `<button aria-expanded="false">`
  with a "+" glyph (`aria-hidden="true"`, hidden at `tablet:`), toggling a sibling content div
  that is `hidden` by default and `tablet:block`. **At the 1440px target viewport this accordion
  is completely inert**: the trigger button gets `tablet:pointer-events-none` and the list content
  is unconditionally visible via `tablet:block`. Only build the accordion behavior for
  sub-tablet widths; at desktop, ENGINES/FILTERS are static non-interactive section labels above
  an always-expanded list.
- **Compute badge chip** (filters only): static, no interactive states — `rounded-md
  border border-[color:var(--de-border)] px-2 py-1`.

---

## Animation Mechanics

**Layer facts (verified via canvas pixel sampling, `getImageData`, not guessed):**
- Per engine lane, at the sampled y-centerlines (33% / 52% / 71% of the chart's CSS height, which
  match the overlay buttons' own `top` values exactly), the canvas draws: a small bright marker at
  the lane's origin (≈x=110 css px, right at the edge of the 98px-wide engine-label hit box), a
  short run of small evenly-spaced dash segments immediately after the origin and again just
  before the shortlist convergence point (a dash/dot stroke pattern, not solid), and — spanning
  almost the full checkpoint zone in between — one wide, soft-edged bright band per lane.
- That wide band is present on **all three lanes simultaneously**, including during the idle
  "Overview" panel state (i.e. with **no** engine or filter isolated), and its brightness differs
  per lane at any given instant (sampled during Overview: RFdiffusion3 avg luminance 74/peak 199,
  BoltzGen avg 159/peak 215, PXDesign avg 118/peak 255, on a 0–255 scale). Because this shows up on
  every lane at once even with nothing isolated, the most consistent reading is that **each lane
  is continuously and independently emitting/animating its own particle stream** and the "band" is
  what many small, closely-spaced moving particles integrate into as a static snapshot — not a
  fixed "this lane is highlighted" indicator. This is consistent with, and adds pixel-level
  evidence for, the task's already-confirmed note that "a continuous particle-flow animation runs
  regardless of selection state."
- The "GENERATE → FILTER → SHORTLIST" and "100 → 10" header labels are each built from one
  `<span class="inline-block">` per character (37 char-spans total) absolutely positioned over an
  invisible full-string sizer span — the standard scaffold for a per-character stagger-reveal or
  scramble-in text effect. At rest they measured `opacity:1; transform:none` — consistent with
  either "the reveal already finished before this was checked" or "this instance is static
  boilerplate from a shared text component." Not resolved either way (see limitation below).

**Limitation — please read before trusting exact particle counts/timing:** this session's Browser
pane was backgrounded for the entire live-animation-observation window. Directly confirmed:
`document.hidden === true` and `document.visibilityState === 'hidden'` throughout; `computer`
screenshot calls failed outright ("the page is not compositing frames"); and sampling the exact
same canvas row via `getImageData` at t=0/500/1000/1500/3000/4500ms produced **byte-identical**
pixel data every single time (full-row brightness checksums matched exactly across all samples
spanning 4.5s). A bare `requestAnimationFrame` I scheduled myself fired with 0ms delay (so rAF
itself isn't globally throttled by the browser here), and spoofing `document.hidden = false` +
dispatching a synthetic `visibilitychange` event did **not** unfreeze the canvas either — so
whatever gates the site's own draw loop when backgrounded is not a simple, page-context-defeatable
`document.hidden` check (most likely a real compositor-level suspension for an occluded tab, or an
`IntersectionObserver` tied to an actual paint that never re-fired).

**Net effect:** I can confirm the animation's static scaffold (lane positions, dash-vs-band
structure, colors, that all three lanes animate independently and simultaneously) with high
confidence, but **cannot** independently confirm from this session: exact particle count per lane,
whether particles loop continuously vs. restart once per autoplay cycle, particle size/speed, or
easing curves. Per the task brief, treat "a continuous particle-flow animation runs regardless of
selection state" (already confirmed earlier this session via live interaction testing, before the
pane was backgrounded) as ground truth for the *behavior model*, but have whoever builds this
component do one live visual pass — with the Browser pane actually foregrounded — to nail down
particle density/speed/easing before final polish. Mark exact particle-per-lane count and easing
as **[UNCLEAR — not independently re-verifiable live this session; environment constraint (pane
backgrounded), not a site ambiguity]** rather than a guessed number.

---

## DOM Structure (verbatim)

Nesting from `<section id="software">` down to the chart (depth ≈9, confirmed via DOM walk):

```
section#software.px-3.tablet:px-8.lg:px-4.py-14.phone:py-16.tablet:py-45
└── div.mx-auto.w-full.max-w-[1440px]
    ├── div.grid.grid-cols-1.items-start.gap-x-12.gap-y-3.tablet:grid-cols-2...
    │   ├── h2.text-balance.text-headline-1.font-light.leading-[1.16].tracking-normal.text-fg.tablet:text-headline-1-lg
    │   │     "Software: Design binders with state-of-the-art AI"
    │   └── div.flex.flex-col.gap-6
    │         └── p.max-w-[48ch].text-pretty.text-body-lg.leading-[1.72].text-fg-secondary
    │               "Three AI models generate candidates, then six filters cut a hundred designs
    │                down to the ten most likely to work — about 35 minutes and $8 of compute per run."
    └── div.mt-8.tablet:mt-20
        └── div.flex.flex-col.gap-6.tablet:gap-10       (2 children)
            ├── div.rounded-[6px].border.border-[color:var(--de-border)].p-4.tablet:p-5   ← CHART CARD
            │   ├── div.mb-4.flex.flex-col…tablet:flex-row…   (header row, 2 char-span labels)
            │   │   ├── span[aria-hidden=true] → invisible sizer + per-char spans: "GENERATE → FILTER → SHORTLIST"
            │   │   └── span[aria-hidden=true] → invisible sizer + per-char spans: "100 → 10"
            │   └── div.relative.-mx-1.h-[min(300px,46vw)]…tablet:pointer-events-auto
            │       ├── canvas[data-animation-canvas="design-engine"][aria-hidden=true] width=2748 height=720
            │       ├── div.absolute.inset-0.z-10.hidden.select-none.tablet:block   ← 9 hit-target buttons
            │       │   ├── button[aria-label="Isolate RFdiffusion3"][data-de-select="rfd"]
            │       │   ├── button[aria-label="Isolate BoltzGen"][data-de-select="boltz"]
            │       │   ├── button[aria-label="Isolate PXDesign"][data-de-select="px"]
            │       │   ├── button[aria-label="Isolate Structural filter"][data-de-select="g1"]
            │       │   ├── button[aria-label="Isolate Agreement filter"][data-de-select="g2"]
            │       │   ├── button[aria-label="Isolate Physics filter"][data-de-select="g3"]
            │       │   ├── button[aria-label="Isolate Selectivity filter"][data-de-select="g4"]
            │       │   ├── button[aria-label="Isolate Dynamics filter"][data-de-select="g5"]
            │       │   └── button[aria-label="Isolate Developability filter"][data-de-select="g6"]
            │       └── div.pointer-events-none.absolute.inset-0.font-mono.text-[11px].uppercase…[aria-hidden=true]
            │           ├── div "engines" / div "filters" / div.text-[var(--de-green)] "shortlist"
            │           ├── 3× (label span + colored glow-dot span) — RFdiffusion3/green, BoltzGen/blue, PXDesign/purple
            │           ├── 6× (gradient divider line + count <p> + label <p>) — 50/Structural … 10/Developability
            │           ├── 1× extra dashed divider at left:58.5% (right after Selectivity — see note below)
            │           ├── shortlist convergence glyph (3 stacked bars, decreasing width/opacity) + "10"
            │           └── legend row: "passes" (dot) / "rejected" (tick) / "engine lanes" (2 dots, tablet+ only)
            └── div.grid.gap-y-10.tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]…   ← EXPLORER (2 children)
                ├── div.flex.flex-col.gap-4.tablet:gap-6                                (left column)
                │   ├── div…bg-[var(--de-panel)].p-4.tablet:hidden                     ← mobile active-item card
                │   ├── section.rounded-[6px]…tablet:border-0                          ← ENGINES
                │   │   ├── button[aria-expanded="false"] "ENGINES" + "+" (mobile accordion trigger)
                │   │   └── div.hidden.tablet:block → ul.mt-4.flex.flex-col (3× li > button[data-de-select][aria-label])
                │   └── section.rounded-[6px]…tablet:border-0                          ← FILTERS
                │       ├── button[aria-expanded="false"] "FILTERS" + "+"
                │       └── div.hidden.tablet:block → ul.mt-4.flex.flex-col (6× li > button[data-de-select][aria-label])
                └── div.rounded-[6px].border…bg-[var(--de-panel)].p-4.hidden.tablet:block  ← DESKTOP DESCRIPTION PANEL
                    └── div > div  (one of 3 templates: Overview / Engine / Filter — see Content)
```

Notes on the tree above:
- The dashed divider at `left:58.5%` sits exactly at the **Selectivity** checkpoint position — it
  visually separates filters 1–4 (Structural/Agreement/Physics/Selectivity, the "fast core, <1hr,
  <$7, mostly CPU" per the Overview copy) from filters 5–6 (Dynamics=MD, Developability=ADMET, the
  "deeper validation" pair). This is a deliberate visual grouping, not decoration — replicate it at
  the same position.
- Every filter checkpoint's count `<p>` uses `text-[var(--de-fg)]` (neutral) **except** Structural's
  "50", which uses `text-[var(--de-green)]`. Captured at a single point in time (autoplay/selection
  state at capture may affect this) — worth a live re-check before assuming it's permanently green.
- All 9 list-row `<button>` elements carry a full-sentence `aria-label` that is **wordier and
  differently-phrased than the visible panel copy** for filters (see Content section — both strings
  are real and both should be replicated: the `aria-label` for screen readers, the panel `<dl>` for
  sighted users).
- ARIA landmarks: `<section id="software">` itself has no `role`/`aria-label` (relies on the `<h2>`
  for its accessible name via document outline). The canvas and both `aria-hidden="true"` overlay
  layers (buttons' text-layer sibling, and the header char-span labels) are removed from the
  accessibility tree entirely — the *only* accessible entry points into the chart are the 9
  `aria-label="Isolate …"` buttons themselves plus the mirrored list-row buttons/`aria-label`s.

---

## Content (verbatim)

### Headline + intro
- H2: **"Software: Design binders with state-of-the-art AI"**
- Intro paragraph: **"Three AI models generate candidates, then six filters cut a hundred designs
  down to the ten most likely to work — about 35 minutes and $8 of compute per run."**

### Chart header labels
- **"GENERATE → FILTER → SHORTLIST"**
- **"100 → 10"**

### Chart overlay text (source strings; displayed uppercase via inherited CSS `uppercase`, source case shown here)
- Axis labels: **"engines"**, **"filters"**, **"shortlist"**
- Engine lanes (label / right-tag, source case, both lowercase in source): RFdiffusion3 /
  **"diffusion"**; BoltzGen / **"generative"**; PXDesign / **"transformer"**
- Filter checkpoints (count / label): **50 / Structural**, **31 / Agreement**, **22 / Physics**,
  **16 / Selectivity**, **12 / Dynamics**, **10 / Developability**
- Shortlist convergence badge: **"10"**
- Legend (source lowercase, uppercase via inherited CSS): **"passes"**, **"rejected"**,
  **"engine lanes"**

### ENGINES list — right-aligned tags (visible, list view)
diffusion / generative / transformer (same three values as the chart lane tags above).

### FILTERS list — right-aligned tags (visible, list view)
**Boltz-2** (Structural) / **ESMFold2** (Agreement) / **PRODIGY** (Physics) / **Boltz-2 ×8**
(Selectivity) / **MD** (Dynamics) / **ADMET** (Developability)

> Note: these short list-view tags are **not always identical** to the fuller "Models / Tools"
> text in the description panel (e.g. list shows "ESMFold2", panel shows "ESMFold2-Fast · 3-seed
> ensemble"; list shows "Boltz-2 ×8", panel shows "Boltz-2 × 8 paralogs (mmseqs2 + Foldseek,
> 398-GPCR DB)"). Both are real, both verbatim below — don't collapse them into one string.

### List-row `aria-label`s (screen-reader copy — verbatim, distinct phrasing from the panel copy)

**Engines:**
1. "RFdiffusion3. De novo backbone diffusion: explores structural space in parallel with other engines."
2. "BoltzGen. Generative binder proposals conditioned on the resolved target structure."
3. "PXDesign. Transformer-based design: sequence–structure co-design for peptide binders."

**Filters:**
1. "Structural · Boltz-2. ipSAE gate: folds must be coherent and interfaces plausible. Catches: won't fold."
2. "Agreement · ESMFold2. Cross-model check: disagreement flags poses Boltz-2 invents. Catches: hallucinations."
3. "Physics · PRODIGY. Buried surface and ΔG: shallow contacts drop here. Catches: weak interface."
4. "Selectivity · Boltz-2 ×8. Family-wide Δ-ipSAE margin against the target's paralogs, reported per design. Catches: binds everything."
5. "Dynamics · MD. Membrane-embedded stability over time: survivors only. Catches: falls apart."
6. "Developability · ADMET. Solubility, aggregation, immunogenicity: body-ready candidates. Catches: undruggable."

### Description panel — Overview / idle-default state (verbatim, confirmed via fresh page load before any interaction)

> **THE DESIGN ENGINE**
> Generate → 6 orthogonal filters → shortlist → wet lab
>
> The core gate follows the Overath architecture: one DL confidence metric plus one orthogonal
> physicochemical descriptor, with cross-model agreement as the false-positive filter. Filters 1–4
> are the fast core (<1 hr, <$7, mostly CPU). MD and ADMET are deeper validation that runs on the
> survivors.
>
> Select an engine or filter for detail.

(Source eyebrow text is "The design engine", sentence case, displayed uppercase via CSS.)

### Description panel — all 3 engines (verbatim, clicked through each "Isolate <Engine>" button)

**RFdiffusion3** — title is a hyperlink to `https://index.bio.xyz/resources/rfdiffusion3`
(the only engine whose name links out)
- Eyebrow: "Generator · diffusion"
- Description: "De novo backbone diffusion: explores structural space in parallel with other engines."
- Accent color token: `--de-green`

**BoltzGen** — title is plain text, not linked
- Eyebrow: "Generator · generative"
- Description: "Generative binder proposals conditioned on the resolved target structure."
- Accent color token: `--de-blue`

**PXDesign** — title is plain text, not linked
- Eyebrow: "Generator · transformer"
- Description: "Transformer-based design: sequence–structure co-design for peptide binders."
- Accent color token: `--de-purple`

### Description panel — all 6 filters (verbatim, clicked through each "Isolate <Filter>" button)

**1. Structural confidence**
- Eyebrow (Structural is the *only* filter with this extra line): "ipSAE · primary gate"
- Badge: "GPU"
- Models / Tools: **"Boltz-2"** — link → `https://index.bio.xyz/resources/boltz`
- Key metrics: "ipSAE (primary), iPTM, pLDDT, refold RMSD, PAE"
- Catches: "Designs that don't fold or form a coherent interface."

**2. Cross-model agreement**
- Badge: "GPU"
- Models / Tools: **"ESMFold2-Fast · 3-seed ensemble"** — "ESMFold2-Fast" links → `https://index.bio.xyz/resources/esmfold`, " · 3-seed ensemble" is plain text
- Key metrics: "Interface RMSD vs Boltz-2 pose"
- Catches: "Boltz-2 hallucinations: e.g. a GLP-1R binder placed +22Å away."

**3. Physics energetics**
- Badge: "CPU"
- Models / Tools: **"PRODIGY + FreeSASA"** — plain text, no links
- Key metrics: "ΔG, buried ΔSASA, ΔG/ΔSASA"
- Catches: "Shallow, nonspecific interfaces with no driving force."

**4. Selectivity**
- Badge: "GPU"
- Models / Tools: **"Boltz-2 × 8 paralogs (mmseqs2 + Foldseek, 398-GPCR DB)"** — "Boltz-2" links →
  `https://index.bio.xyz/resources/boltz`, "mmseqs2" links → `https://index.bio.xyz/resources/mmseqs2`,
  "Foldseek" links → `https://index.bio.xyz/resources/foldseek`, remaining text plain
- Key metrics: "Δ-ipSAE ≥ 0"
- Catches: "Binders that hit the whole receptor family."

**5. MD simulation**
- Badge: "GPU · HEAVY"
- Models / Tools: **"Dynamic physics · membrane-embedded"** — plain text, no links
- Key metrics: "Complex stability over time"
- Catches: "Complexes that look right statically but fall apart dynamically."

**6. ADMET / developability**
- Badge: "CPU · LIGHT"
- Models / Tools: **"Solubility · aggregation · half-life · immunogenicity · protease stability"** — plain text, no links
- Key metrics: "Per-property developability flags"
- Catches: "Peptides that don't survive the body."

(`dt` labels are literally source-cased "Models / Tools", "Key metrics", "Catches" — mixed/title
case in the DOM, uppercased only via a CSS class. Store source case, apply the transform in CSS.)

### Resolved color tokens referenced by this component (for cross-reference with the Colors spec)
`--de-green:#8edc87` · `--de-blue:#42a8d4` · `--de-purple:#b68cf2` · `--de-fg:#c9d4e4` ·
`--de-fg-muted:#939aa6` · `--de-fg-secondary:#939aa6` · `--de-border:#ffffff1a` ·
`--de-border-subtle:#ffffff0f` · `--de-panel-hover:#131313` · `--de-bg:#050608` ·
`--de-reject:#ffffffe0`. These are global `:root` custom properties (not component-scoped despite
the `de-` prefix). `--de-panel` (used by `bg-[var(--de-panel)]`) resolved to an **empty/undefined**
value on the live site — `bg-[var(--de-panel)]` therefore paints transparent, and the panel's
visible boundary comes entirely from its `1px solid var(--de-border)` outline, not a fill color.
Replicate this (no panel background fill) rather than guessing a fill color.

---

## Screenshot Reference

No fresh screenshot was saved to disk for this pass — all 5 agents worked via live
`getComputedStyle`/`getBoundingClientRect`/`getImageData` extraction rather than visual capture
(more precise for exact values, per their own methodology notes). `docs/screenshots/desktop.png`
(from Phase 1) still covers this section at its old, now-superseded Y-offset — re-crop or
re-capture before Phase 4 visual QA rather than trusting that crop's boundaries.

## Phase 3.3 Quality Checklist

- [x] All 5 dimension fragments present and non-empty
- [x] Typography values are exact px (not rem/em) — computed values only, verified live
- [x] Colors are exact rgb()/hex, not CSS variable names alone (var names retained for
      cross-reference, but every one resolved to a real value)
- [x] Spacing scale listed in ascending order (4/6/8/12/16/20/24/32/40/48/56/64/80/180px)
- [x] All interactive states listed per component (idle/overview, autoplay-cycling,
      selected-via-click, hover, focus — all covered; chart-overlay buttons confirmed to have
      no hover state, only focus-visible)
- [x] All text content verbatim (all 3 engines + all 6 filters' full panel content, both the
      visible copy and the differently-phrased aria-labels, captured by clicking through every
      "Isolate X" control — nothing marked [UNCLEAR] except animation timing, which is an
      environment limitation, not unreadable content)
- [x] Responsive changes documented at 1440/1024/768/390
- [x] Assets reference downloaded files in `public/`, not original URLs — N/A this pass (no
      raster images in this section; the chart is canvas-drawn, not an image asset)
- [x] Interaction model decided: chart selection is timer-driven autoplay + click-to-pin (NOT
      scroll-linked — see Correction #2 above), zero sticky/fixed positioning confirmed across
      all 191 descendants, mobile (<800px) is a genuinely different static layout, not a
      responsive stack of the desktop one
