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
