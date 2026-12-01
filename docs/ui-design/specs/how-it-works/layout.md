## Layout Analysis — How-it-works

> Section: `#how-it-works` (nav label "Research Agent"). All figures below are **live-measured**
> at `https://ai.bio.xyz/` via `getComputedStyle()` + `getBoundingClientRect()` sampling (not read
> off the static `site-manifest.json`, which was captured at a narrower 1280px emulation width and
> under-reports both the section's vertical offset and its content height — use the numbers here,
> not the manifest's raw `bounds`, for this section). Cross-checked against `spacing.md` (sibling
> dimension agent) — container/column numbers agree exactly.

### Container

- **Section** `<section id="how-it-works">`: full-bleed, classes `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`.
- **Inner wrapper** `<div class="mx-auto w-full max-w-[1440px]">`: the same sitewide centering container used by every section. At a 1440px viewport this caps at 1440px but the section's own side padding already eats into it, so effective content width is **1408px**, not 1440 — don't assume the `max-w-[1440px]` figure is the content width.
- **Two-column grid** (direct child of the wrapper, and the direct parent of both columns — important for Sticky Mechanics below): `<div class="grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16">`.
  - Below the custom **tablet breakpoint (800px)**: no `grid-template-columns` is set, so it's an implicit single column — the two children simply stack, `24px` gap between them (`gap-6`).
  - At **≥800px**: explicit 2 columns, `minmax(0,1fr) minmax(0,1.1fr)` — a **1 : 1.1 split**, i.e. the right column is ~9.5% wider than the left (52.4% / 47.6% of the combined column space, gap excluded). Column gap is **64px** (`tablet:gap-16`). Do not build this as an even 50/50 split.
  - `items-start`: columns are top-aligned and **not stretched to equal height** — each column keeps its own natural height. This detail is what makes the sticky mechanic work (see below).
- **Which side is which** (verified via DOM order + live rects at 1440/1024/800px, and via screenshots): the grid has exactly **2 children**.
  1. **LEFT column** = the sticky panel: `<div class="tablet:sticky tablet:top-[74px]">` containing the H2 "A literature agent that does the reading", the intro paragraph, and the "Learn more" button.
  2. **RIGHT column** = `<ol class="flex flex-col">` holding the 5 step `<li>`s (Plan / Search / Analyze / Synthesize / Discover).
- **Measured column widths** (content-box, inside the 1408/992/736px content width):

  | Viewport | Left (sticky) col | Gap | Right (steps) col |
  |---|---|---|---|
  | 1440px | 640px | 64px | 704px |
  | 1024px | 441.9px | 64px | 486.1px |
  | 800px (exact tablet cutover) | 320px | 64px | 352px |

  Ratio holds exactly (640×1.1=704, 441.9×1.1≈486.1, 320×1.1=352) at every breakpoint tested.
- **Horizontal section padding is NOT monotonic with viewport width** — verified live, this surprised me enough to double-check twice:

  | Viewport range | Padding-left/right | Class active |
  |---|---|---|
  | < 800px | 12px | `px-3` (base) |
  | 800px – 1023px | 32px | `tablet:px-8` |
  | ≥ 1024px | **16px** | `lg:px-4` (overrides `tablet:px-8` back down) |

  So padding goes 12 → 32 → 16px as the viewport widens. This is a real, confirmed source behavior (tested at 799/800/1024/1440), not a measurement artifact — a builder who "corrects" this to be monotonically increasing will drift from the source.

### Sticky Mechanics (the critical part)

**Computed values, confirmed live:** `position: sticky`, `top: 74px` — but only when the `tablet:` variant's media query matches.

**Exact breakpoint cutover** (binary-tested by resizing to the two adjacent integer pixel widths, not inferred): 
- **799px viewport → `position: static`** (sticky classes inert, no other class changed)
- **800px viewport → `position: sticky`**, confirmed pinned

This nails down the "tablet" custom breakpoint at exactly **`(min-width: 800px)`** — found directly in the compiled stylesheet's media rules (`https://.../013e21c4b4e5cbda.css`), alongside `(min-width: 1024px)` for `lg:` and `(max-width: 799px)` for `phone:`. These three are the *only* non-motion breakpoints used anywhere in that stylesheet — `phone:` is simply "below tablet," not a third independent tier.

**The containing block / scroll-track — there is no extra wrapper.** This is the part most likely to get built wrong. The sticky `<div>`'s own parent is the 2-column CSS Grid container itself — nothing else sits between them. There is no separate tall spacer/track `<div>` with an explicit `min-height`. The mechanism is entirely:

1. A CSS Grid with a single row, `align-items: start` (columns don't stretch to match each other).
2. One column (right, the steps `<ol>`) is naturally much taller than the other (left, the sticky panel: ~241px content vs. the steps column's 1192px+).
3. Because neither column is stretched, but the **grid row track itself still sizes to the tallest item**, the row's height (and therefore each grid item's containing block / "grid area") equals the *steps column's* height. The short sticky item can then pin-and-scroll inside that tall area exactly like it would inside any other tall parent — no bespoke spacer needed. **If you build the two columns as independent flex/block elements instead of true CSS Grid items sharing one row, you will not get this for free — you'd have to fake the tall containing block manually.**

**Verified pin range at 1440px viewport** (16-point `scrollY` sweep, `html.style.scrollBehavior` forced to `'auto'` first — the site's default `scroll-behavior: smooth` will otherwise race a scripted `scrollTo`, exactly as flagged in RECON.md):

| scrollY | sticky `top` (computed) | State |
|---|---|---|
| 6032 | 74.83px | not yet pinned |
| 6033 | 74.00px | **pin starts** |
| 6100 – 6984 | 74.00px (constant) | pinned |
| 6990 | 68.02px | **unpinned**, now tracking scroll |
| 7050 | 8.02px | unpinned |
| 7299 (grid bottom) | −240.98px | unpinned |

- Grid container: docTop 6106.83px, height 1192.47px → bottom edge at docTop 7299.30px.
- Sticky panel's own height: 241.28px.
- **Pin starts** at `scrollY = gridDocTop − 74 ≈ 6032.83`.
- **Pin ends** at `scrollY = gridBottomDocY − 74 − stickyHeight ≈ 6984.02`.
- **Total pin distance ≈ 951.2px** = `gridHeight (1192.47) − stickyHeight (241.28)`, exactly. Every unpinned sample above matches the linear formula `top = 74 − (scrollY − 6984.02)` to within 0.02px — this is a fully deterministic, pure-CSS effect, confirmed to sub-pixel precision, not something needing JS.

**Correcting a natural but wrong assumption:** the pin distance is *not* "section height minus one viewport" (that would predict ≈484px here — wrong). The only correct formula is **`(right column height) − (left/sticky column height)`**, which is breakpoint- and content-dependent. At 1024px viewport the right column reflows taller (measured 1308px vs. the sticky column's unchanged 241px, since its text is capped by `max-w-md` well under the column width), giving a *different* pin distance (~1067px) at that breakpoint. **Do not hardcode a pin-distance pixel value anywhere in the build** — implement the Grid + `items-start` + `sticky` structure correctly and the correct distance falls out automatically at every breakpoint and with any future copy changes.

**Below 800px** (confirmed at both 799px and 768px, numerically and visually): the sticky div's classes don't match, so it renders `position: static`. The section becomes one plain stacked column, **in DOM order**: the sticky-panel block (headline, intro, button) first, then the `<ol>` of 5 steps immediately below it, full width, no pinning, no scroll-track. Confirmed via measured `docTop` at 768px: sticky panel at 5758, steps `<ol>` at 6003 (i.e. directly below, only the 24px `gap-6` between them) — and via a full-page screenshot at 768px showing exactly that order.

No other `position: sticky|fixed|absolute` elements exist anywhere in this section (only the one flagged in the task brief) — no z-index stacking complexity to worry about here.

### Grid Layout of the 5 Steps

Structure: `<ol class="flex flex-col">` → 5× `<li class="border-t border-[color:var(--rl-border)] py-4 first:border-t-0 first:pt-0 tablet:py-8">`. That's it — a plain flex column, divided by top-borders, with the first item's border/top-padding suppressed. **No** `grid-template-rows`, **no** `scroll-snap-type`, **no** `position: fixed` anywhere in this list or its ancestors.

This directly answers the (a)/(b)/(c) question: it is **(b) — a normal vertical stack that scrolls past naturally** — confirmed at every one of the 16 sampled scroll positions, the steps' rects simply translate up the page 1:1 with scroll, no snapping, no jumps. At 1440px viewport, with step heights of 212–245px against a 900px-tall viewport (minus the 74px sticky offset), **1 to 3 steps are visible simultaneously** at any given scroll position — this is just viewport geometry, and matches the earlier RECON scroll-sampling note about "2-3 steps visible at once." It is not a deliberate one-at-a-time reveal.

**However — layered on top of the plain stack, there is a real per-item scroll-reveal effect that is easy to miss and must not be dropped:**

- Each `<li>` starts in a hidden state: `opacity: 0`, `transform: translateY(18px)` (confirmed on a fresh page load, section off-screen: all 5 report this).
- The first time an item scrolls near/into the viewport, it animates to `opacity: 1`, `transform: none`, and **stays revealed permanently** afterwards — scrolling back up past it, or all the way back to the top of the page, does not re-hide it (verified: scrolled to bring items into view, then back up, then all the way to page top — opacity stayed at 1 throughout for every item once triggered).
- This is **not** a CSS `animation-timeline`/`view-timeline` scroll-driven animation — computed `animationName` is `"none"` on the `<li>` — and it does **not** fire from a plain synchronous `scrollTo` (I had to let a real frame/timeout elapse after scrolling for it to trigger), which points to an `IntersectionObserver`-driven, fire-once, non-reversible reveal, not a continuously-scrubbed effect. Caught it mid-transition live in a screenshot: at `scrollY=6500` (1440px), step "01 Plan" was fully opaque while "02 Search" was visibly translucent/mid-fade directly below it.
- **Layout implication**: build the steps as an ordinary stacked flex/block list first (that's the actual layout) — then layer a per-item, fire-once, IntersectionObserver-triggered `opacity/translateY` transition on top as a separate concern. Do not try to build the reveal itself as a layout mechanism (e.g. don't make it scroll-position-driven via a custom scroll handler computing per-item progress — nothing here reverses or scrubs).

Each `<li>` internally is 2 children: a header row (`flex items-start gap-4 … tablet:items-center tablet:gap-8` — index number + title + a small unique decorative line-graphic) and a description paragraph indented to align under the title. See `typography.md`/`spacing.md`/component spec for the exact type and spacing treatment of these — out of scope for this layout doc beyond noting the 2-child shape.

### Breakpoint Behavior

| | **1440px** | **1024px** | **768px** | **390px** |
|---|---|---|---|---|
| Tablet breakpoint (800px) | above → active | above → active | **below** → inactive | **below** → inactive |
| `lg:` breakpoint (1024px) | above → active | at cutover → active | below → inactive | below → inactive |
| Grid layout | 2-col, `1fr : 1.1fr` | 2-col, `1fr : 1.1fr` | 1-col (stacked) | 1-col (stacked) |
| Column widths | 640px / 704px | 441.9px / 486.1px | n/a — both 100% width | n/a — both 100% width |
| Column/row gap | 64px (column-gap) | 64px (column-gap) | 24px (row-gap, `gap-6`) | 24px (row-gap) |
| Sticky panel `position` | `sticky`, `top:74px` | `sticky`, `top:74px` | `static` | `static` |
| Sticky pin distance | ≈951px (measured) | ≈1067px (derived: 1308−241) | n/a — not sticky | n/a — not sticky |
| Section padding-x | 16px (`lg:px-4`) | 16px (`lg:px-4`) | 12px (`px-3`) | 12px (`px-3`) |
| Section padding-y | 96px (`tablet:py-24`) | 96px (`tablet:py-24`) | 64px (`phone:py-16`) | 64px (`phone:py-16`) |
| Stacking order if stacked | n/a | n/a | sticky-panel block **then** all 5 steps below, DOM order | same as 768px |

390px and 768px are governed by the *same* breakpoint rule (`max-width: 799px` — there is no separate, narrower "mobile-only" layout tier for this section); they differ only in raw width/line-wrapping, not in structure. Directly confirmed: `position:static`, single implicit grid column, `12px`/`64px` padding, and sticky-panel-before-steps DOM order were measured identically at both 390px and 768px.

### Anti-patterns to avoid

1. **Do not build this as 5 separate full-viewport-height "snap" sections.** It is a tall sticky-*sidebar* layout (one CSS Grid, one sticky column, one normal-flow column), not a scrollytelling/pagination component. There is no `scroll-snap-type` anywhere in the source. A snap-based rebuild will fight the real behavior (partial multi-step visibility, non-integer pin distances) at every breakpoint.
2. **Do not add an extra wrapper `<div>` with a manual `min-height` to create the sticky "track."** The real source doesn't have one — the containing block is simply the CSS Grid row itself, sized by the taller (steps) column because of `items-start`. Adding an artificial spacer will desync the pin distance from the actual content height and break the moment either column's content changes.
3. **Do not hardcode the pin distance (e.g. "~951px") as a fixed number.** It is a derived quantity (`right column height − left column height`) that changes across breakpoints (≈951px at 1440px vs. ≈1067px at 1024px, purely from text reflow) and would change again with different English copy or a translation. Build the structural CSS; let the browser compute it.
4. **Do not make the sticky panel stretch to the row's full height** (e.g. via `align-items: stretch` or a flex column with `h-full`). The source explicitly uses `items-start` — the sticky panel keeps its own natural (~241px) height and pins as a short block, it does not grow to fill the tall row. Stretching it would either break the sticky pin math or visually balloon the left column.
5. **Do not treat "1 to 3 steps visible at once" as a designed one-at-a-time carousel state.** It's incidental viewport geometry from ~230px-tall list items in a 900px-tall viewport. Don't build per-step visibility thresholds or an active/current-step indicator unless a different spec explicitly calls for one — nothing in the DOM (no `aria-current`, no active-state class toggling on scroll) suggests the source has one.
6. **Do not skip or flatten the per-step reveal-on-scroll fade.** Even though the *layout* is a plain stack, rendering all 5 steps permanently at `opacity:1` from the start is a visible deviation from the source (verified: they load hidden and fade in once, individually, on first approach). Conversely, don't build it as a reversible/scrubbed animation (e.g. GSAP ScrollTrigger `scrub`) — the source fires once and never hides the item again, even scrolling back to the top of the page.
7. **Don't assume horizontal padding increases monotonically with viewport width when tuning breakpoints.** The real values are 12px → 32px → 16px (390/768 → 800–1023 → 1024+). "Fixing" the 1024px+ value up to 32px because "wider should mean more padding" is a real deviation from source, confirmed by direct testing at 799/800/1024/1440px.
8. **Don't rely on `docs/site-manifest.json`'s raw `bounds` for this section's pixel offsets.** That capture ran at a ~1280px emulation width, not 1440px, so its section `top`/`height` values (5821 / 1407.56) are off from the live 1440px-viewport values (6011 / 1384.47) used throughout this doc — the class names and DOM structure in the manifest are still reliable, just not its absolute pixel measurements.
