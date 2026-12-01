# How-it-works — Combined Spec

> Merged from `docs/specs/how-it-works/{layout,typography,colors,spacing,components}.md`
> (Phase 3.2). Section: `#how-it-works` (nav label "Research Agent", `aria-label="How BIOS
> works"`) — a sticky-scroll layout: pinned copy panel on the left, 5-step list on the right.
> All 5 dimension agents verified independently against the live DOM at https://ai.bio.xyz/
> this session.

## Cross-Agent Corrections & Resolved Discrepancies

1. **This section has TWO separate scroll-triggered animations, not zero and not one.**
   `RECON.md`'s sitewide scan found near-zero `.reveal`/`.fade`/`.animate` class matches and
   concluded there's essentially no scroll animation on the page. That scan checked class
   *names* — this section's reveal is driven by **inline styles** (`style="opacity:0;
   transform:translateY(18px)"`) set directly on each `<li>`, which a class-name grep correctly
   won't find while the effect is still real. Two independently-gated effects exist, resolved
   across the Colors, Layout, and Components passes:
   - **Text reveal** (headline/title/body per step): one-time, permanent, opacity+translateY,
     confirmed via a caught mid-transition frame (`translateY(15.0294px)`) — never reverses even
     scrolling back to the top of the page.
   - **Diagram draw-in** (the small SVG under each step's body copy): a *separate*,
     re-triggerable `data-animation-active` state — reverses when scrolled away, and multiple
     steps can be active simultaneously (not a single "current step" spotlight). This resolves
     what the Colors agent flagged as unable to pin down ("unreliable to capture via
     automation") — the Components agent got it via `stroke-dasharray`/`stroke-dashoffset`
     inspection mid-draw.
   Build both: a permanent per-item reveal on the text, and a separate re-triggerable draw-in on
   each step's diagram.

2. **twkEverett is used here too, not just the hero.** The Typography agent's brief assumed
   "likely Geist + maybe Red Hat Mono" for this section — that was wrong. The pinned H2 headline
   **and all 5 step `<h3>` titles** render in twkEverett (confirmed via `document.fonts.check()`
   returning `true` and `document.fonts.ready` listing it as a loaded FontFace, not a silent
   Geist fallback). Geist is body-copy-only here; Red Hat Mono is reserved for the step-number
   prefixes and the "Learn more" CTA label. Combined with the same finding in the Software
   section, twkEverett is BIOS's general heading typeface sitewide — apply `font-heading` (this
   clone's Space Grotesk substitute) to every section headline, not just the hero.

3. **A second exception to RECON's "hover states are uniformly a CSS filter transition" claim.**
   The "Learn more" pill button uses a real white/black color-and-background swap
   (`hover:border-white hover:bg-white hover:text-black`), not a `filter`. (The first exception,
   found independently in the Software section's resource links, is `hover:underline` — also not
   a filter.) Treat RECON's filter-transition note as the *default* for most interactive
   elements, not a universal rule — outlined CTA buttons are the confirmed exception.

4. **The sticky panel's pin distance must not be hardcoded.** It is not "section height minus one
   viewport" (that formula predicts ≈484px here — wrong). The only correct relationship is
   `(steps-column height) − (sticky-panel height)`, which is breakpoint- and content-dependent:
   ≈951px at 1440px, ≈1067px at 1024px (the steps column reflows taller there). This falls out
   automatically from a correct CSS Grid + `items-start` + `position: sticky` structure — there
   is no separate spacer `<div>` on the live site creating an artificial scroll-track. Don't add
   one in the clone either.

5. **No new color tokens needed — this section is a pure re-use of the existing palette.** All 7
   `--rl-*` tokens the Colors agent found resolve to values already in `clone/src/app/
   globals.css`: `--rl-fg`→`--color-bios-fg`, `--rl-fg-secondary`/`--rl-fg-muted`→
   `--color-bios-muted`, `--rl-border`→`--color-bios-border`, `--rl-border-strong`→
   `--color-bios-border-strong`, `--rl-accent`→`--color-bios-green`, `--rl-hover`→
   `--color-bios-hover`. The diagrams' own accent tokens (`--sci-green`/`--sci-ch-grey`/
   `--sci-border`, resolved by the Components agent) are numerically identical to
   `--color-bios-green`/`--color-bios-muted` plus a ~10%-alpha foreground border — also no new
   values needed, just possibly a differently-scoped custom property if built as a literally
   separate token from `--bios-border`.

6. **Same custom-breakpoint gap as the Software section.** This section also depends on the
   site's custom `tablet` (800px) and `phone` (max-width 799px) breakpoints, confirmed directly
   in the compiled stylesheet. Not yet in `clone/src/app/globals.css` — needs adding once (shared
   fix for both sections, not two separate fixes).

7. **"1 to 3 steps visible at once" is incidental viewport geometry, not a designed carousel
   state.** With ~230px-tall list items in a 900px-tall viewport, multiple steps are naturally
   visible together. No `aria-current`, no active-step class toggle, no single-item spotlight
   exists in the DOM — don't build one.

---

## Layout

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

---

## Typography

## Typography — How-it-works

> Section: `#how-it-works` (`<section id="how-it-works">`), roughly y=5869–7369 @ 1440px viewport.
> Layout: two-column grid (`grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]` at tablet+). Left column (headline + intro + CTA) is `tablet:sticky tablet:top-[74px]` and stays pinned while the right column — an `<ol>` of 5 `<li>` steps — scrolls past it. No eyebrow/label precedes the headline; the left column is exactly `h2 → p → div>a`.
>
> All values below are **live computed styles** read via `getComputedStyle()` on https://ai.bio.xyz/ (not estimates, not stylesheet source). Verified at 1440px, then re-measured at 1024/768/390px.

### Correction to brief assumption

The brief guessed this section "likely only uses Geist + maybe Red Hat Mono, not the display font." **That's incorrect** — the pinned headline (h2) and all 5 step titles (h3) use the **twkEverett display font**, same as the hero. Geist is used only for body copy (intro paragraph + step body copy), and Red Hat Mono is used only for the two micro-label elements (step numbers, "Learn more" button).

### Type Scale (exact computed values, @1440px)

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Pinned headline (`h2`, "A literature agent...") | 40px | 300 | 44px | -0.8px (≈ -0.02em) | twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif |
| Intro paragraph (`p`, "Ask a research question...") | 14px | 400 | 23.1px | normal (0) | Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif |
| "Learn more" button label (`a`) | 11px | 400 | 14.3px | 1.54px (≈ +0.14em) | "Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace |
| Step number prefix (`span`, "01"–"05") | 11px | 400 | 14.3px | 1.54px (≈ +0.14em) | "Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace |
| Step title (`h3`: Plan/Search/Analyze/Synthesize/Discover) | 30px | 300 | 33px | -0.6px (≈ -0.02em) | twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif |
| Step body copy (`p`, one per step) | 14px | 400 | 23.1px | normal (0) | Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif |

Notes:
- Step titles are rendered as **headings** (`<h3>`), not small-caps labels — same display font/weight family as the section's `h2`, just one step down the scale (30px vs 40px). The "label" styling (mono, small, wide-tracked) is reserved exclusively for the step-number prefix and the CTA, never for the title text itself.
- Colors (for reference, not this agent's scope): headline/step titles use `rgb(201, 212, 228)` (`--rl-fg`); intro + step body copy use `rgb(147, 154, 166)` (`--rl-fg-secondary`); step number uses the same muted `rgb(147, 154, 166)` (`--rl-fg-muted` — same computed value, different token name); "Learn more" label uses the bright `rgb(201, 212, 228)` (`--rl-fg` / `text-fg`).
- The utility classes resolve to a shared scale also used elsewhere on the page: unprefixed `text-headline-1` = 30/33/-0.6, `text-headline-1-lg` = 40/44/-0.8, `text-headline-3` = 18/24.3/normal, `text-body` = 14/23.1/normal, `text-label-mono` = 11/14.3/1.54. This matches `docs/qa/styles.json` → `typography_scale.font_sizes` (11/14/18px all present) and its sampled `h3` element entry (18px/300/24.3px) exactly.

### Font Families

- **Geist** (`--bios-font-sans`) — intro paragraph body copy, all 5 step body-copy paragraphs. This is the only place plain body text appears in this section.
- **Red Hat Mono** (`--bios-font-mono`) — the two-digit step-number prefixes ("01".."05") and the "Learn more" button label. Both share one utility (`font-mono text-label-mono`), differing only in text color token.
- **twkEverett** (`--bios-font-display`, falls back to Geist) — the pinned `h2` headline AND all 5 step `h3` titles. Confirmed via `getComputedStyle().fontFamily` returning `twkEverett, "twkEverett Fallback", Geist, ...` on both elements — this section relies on the display font more than the brief assumed.

No element in this section uses a font-weight other than 300 (light, display headings) or 400 (normal, body/mono). No 600/700 weights appear anywhere in `#how-it-works`.

### Responsive Type Changes

Single breakpoint transition for this section, at the `tablet` breakpoint (`--breakpoint-tablet: 800px`, min-width). Values are identical at 1440 and 1024 (both ≥800px), and identical at 768 and 390 (both <800px) — there is no separate mobile-only (`phone:`) or `lg:` step for these elements (unlike the hero `h1`, which has a 3-tier phone/tablet/lg scale).

| Element | 1440px & 1024px | 768px & 390px |
|---|---|---|
| Headline (`h2`) | 40px / 300 / 44px / -0.8px | 30px / 300 / 33px / -0.6px |
| Intro paragraph | 14px / 400 / 23.1px / normal | 14px / 400 / 23.1px / normal (unchanged) |
| "Learn more" button | 11px / 400 / 14.3px / 1.54px | 11px / 400 / 14.3px / 1.54px (unchanged) |
| Step number prefix | 11px / 400 / 14.3px / 1.54px | 11px / 400 / 14.3px / 1.54px (unchanged) |
| Step title (`h3`) | 30px / 300 / 33px / -0.6px | 18px / 300 / 24.3px / normal |
| Step body copy | 14px / 400 / 23.1px / normal | 14px / 400 / 23.1px / normal (unchanged) |

Only the two display-font headings (headline and step titles) scale down at the tablet breakpoint; both drop exactly one step on the shared type scale (`text-headline-1-lg`→`text-headline-1` for the h2, `text-headline-1`→`text-headline-3` for the h3s) and their letter-spacing relaxes to `normal` once they hit the smaller size. All Geist body copy and all Red Hat Mono micro-labels stay pixel-identical across every tested width (1440/1024/768/390) — no fluid/clamp scaling on this section's body or label text.

### Text Treatments

- `text-transform: none` on every element in this section (headline, step titles, intro, step body, step numbers, "Learn more") — confirmed via computed style, not assumed. "Learn more" renders in its natural mixed case, not uppercase; there is no CSS-driven small-caps or uppercase transform anywhere here.
- **Step-number "counter": confirmed present, but NOT a "01/05"-style fraction.** Each `<li>` carries its own independent two-digit, zero-padded ordinal — `01`, `02`, `03`, `04`, `05` — as a standalone `<span class="font-mono text-label-mono text-[var(--rl-fg-muted)]">`. There is no "current/total" formatting (no "01/05", no "01 of 05") — just a flat per-step counter, set in Red Hat Mono at 11px with wide +1.54px tracking, sitting to the left of (baseline-aligned with, at tablet+) each step's `h3` title.
- The wide positive tracking (+1.54px ≈ +0.14em) is reserved for the two Red Hat Mono micro-copy elements (step numbers, CTA label) — this is the section's "label" treatment. The two display-font headings instead carry tight negative tracking (-0.6px/-0.8px, ≈ -0.02em) typical of large light-weight display type. Body copy (Geist, both intro and step paragraphs) carries no letter-spacing adjustment at all (`normal`).
- No gradient text, no text-shadow, no underline/decoration on any text in this section (the "Learn more" pill's hover state changes background/text color to white-on-black per its class list, not typography).

### Content (verbatim)

Confirmed by reading `textContent` directly off the live DOM for every element (not paraphrased), then re-verified against a scrolled screenshot pass:

- **Headline (h2):** "A literature agent that does the reading"
- **Intro paragraph (p):** "Ask a research question. BIOS plans the work, reads the papers, runs the analysis, and gives you a cited answer, then suggests what to do next. You steer."
- **"Learn more" button:** "Learn more" — is an `<a href="https://ai.bio.xyz/blog/introducing-bios">`, styled as a pill button (`rounded-full border border-neutral-700`), not a `<button>`.
- **Step 01 — Plan:** "BIOS breaks your question into steps and hands each one to the right agent."
- **Step 02 — Search:** "It searches papers, patents, clinical trials, and biology databases for what matters."
- **Step 03 — Analyze:** "Analysis agents run the numbers: Python, statistics, and data processing over the evidence."
- **Step 04 — Synthesize:** "Everything comes back as one cited answer you can question and refine."
- **Step 05 — Discover:** "BIOS proposes new directions and experiments, so each loop goes deeper."

Each step also has a small decorative SVG diagram beneath its body copy (dotted scatter path for Search, bar chart for Analyze, converging lines for Synthesize, etc.) — no text content inside these SVGs; out of scope for typography (component/visual detail).

---

## Colors

## Colors — How-it-works

Source: live DOM inspection of `#how-it-works` on https://ai.bio.xyz/ at 1440×900 viewport
(`getComputedStyle` + canvas-normalized color sampling), cross-checked against
`docs/qa/styles.json` → `css_custom_properties`. Section covers the sticky left panel
("A literature agent that does the reading" + intro + "Learn more") and the 5-step list
(Plan / Search / Analyze / Synthesize / Discover) on the right.

### Palette

| Role | Value | Used on |
|---|---|---|
| Pinned headline text | `#c9d4e4` (`rgb(201, 212, 228)`) | `<h2>` "A literature agent that does the reading" |
| Intro paragraph text | `#939aa6` (`rgb(147, 154, 166)`) | `<p>` "Ask a research question. BIOS plans the work…" |
| "Learn more" button — text (default) | `#c9d4e4` (`rgb(201, 212, 228)`) | `<a>` label, resting state |
| "Learn more" button — border (default) | `#404040` (`rgb(64, 64, 64)`) | `<a>` 1px border, resting state (Tailwind `border-neutral-700`, **not** an `--rl-*` token) |
| "Learn more" button — background (default) | transparent (`rgba(0,0,0,0)`) | `<a>` fill, resting state |
| "Learn more" button — text (hover) | `#000000` | `<a>` label on `:hover` (`hover:text-black`) |
| "Learn more" button — border (hover) | `#ffffff` | `<a>` border on `:hover` (`hover:border-white`) |
| "Learn more" button — background (hover) | `#ffffff` | `<a>` fill on `:hover` (`hover:bg-white`) |
| Step title color (all 5 steps) | `#c9d4e4` (`rgb(201, 212, 228)`) | `<h3>` "Plan" / "Search" / "Analyze" / "Synthesize" / "Discover" — identical for every step, no per-step variation |
| Step body text color (all 5 steps) | `#939aa6` (`rgb(147, 154, 166)`) | `<p>` description under each step title — identical for every step |
| Step number label ("01"–"05") | `#939aa6` (`rgb(147, 154, 166)`) | `<span>` monospace index before each title — same rendered gray as body text, but sourced from a differently-named token (`--rl-fg-muted`, see below) |
| Step divider (border-top between `<li>`s) | `#c9d4e4` @ ~12% alpha → `rgba(201, 212, 228, 0.12)` | `border-top` on each `<li>` except the first |
| "Active step" highlight | **Not present** — see note below | — |

**Active-step highlight — checked and ruled out for text/color.** I scrolled each of the 5
`<li>` steps into view individually and re-read `getComputedStyle` on every step's title,
number, and body text at each scroll position (step centered, steps before it, steps after
it). In every configuration all 5 titles resolve to the same `#c9d4e4`, all 5 numbers/body
copy resolve to the same `#939aa6`, and no step ever gains a distinct class, inline style,
`box-shadow`, `text-shadow`, or accent color while "current." The only per-step scroll
animation is a one-time reveal (`opacity: 0 → 1`, `translateY(18px) → none`) that plays once
when a step first enters the viewport and does not reverse or re-color afterward — it is not
a persistent active/inactive comparison between steps.

One caveat: each step has a small decorative line-diagram (`<svg viewBox="0 0 360 84">`)
under its body text that draws in (a green node + connecting line, plus a lighter
dotted/secondary path) the first time that step scrolls into view. Visually this green
matches `--rl-accent` (`#8edc87`, same value as this project's existing `--color-bios-green`).
However: (a) this diagram's content is injected at runtime (the `<svg>` is empty in the
static DOM — 0 children — and only populates when the browser tab is actively compositing
frames, which made it unreliable to capture via automation), so I could not read an exact
stroke/fill hex off a live DOM node; and (b) I saw this same green treatment on multiple
steps simultaneously (Plan and Search both showed it at once), which is consistent with "one
green node per diagram, always," not "green marks whichever step is currently active." Flag
this for the Animation specialist to confirm the exact draw-in mechanics and stroke color —
from a pure color standpoint it reads as a fixed per-diagram accent, not a scroll-linked
active-state indicator.

### CSS Custom Properties

All values below are scoped custom properties resolved via `getComputedStyle(...).getPropertyValue()`
on both `:root` and elements inside `#how-it-works`; the same values held at both levels
(these are plain `:root`-defined tokens, not shadow-scoped/recomputed).

**Verified in use within `#how-it-works`** (confirmed by counting literal `var(--rl-*)`
occurrences in `document.body.innerHTML` — every occurrence on the whole page falls inside
this section; the counts below are identical whether you scope the search to
`#how-it-works` or the entire document):

| Property | Resolved value | Occurrences (site-wide = section-wide) | Applied to |
|---|---|---|---|
| `--rl-fg` | `#c9d4e4` | 6 | headline `<h2>` (1) + step titles `<h3>` (5) |
| `--rl-fg-secondary` | `#939aa6` | 6 | intro `<p>` (1) + step body `<p>` (5) |
| `--rl-fg-muted` | `#939aa6` | 5 | step number `<span>` (01–05) |
| `--rl-border` | `#c9d4e41f` | 5 | `<li>` `border-top` (used via `border-[color:var(--rl-border)]`) |

This is good evidence for the task's naming guess: `--rl-fg`, `--rl-fg-secondary`,
`--rl-fg-muted`, and `--rl-border` are used **exclusively** inside `#how-it-works` — they
don't appear anywhere else on the homepage — so `rl-*` does read as a namespace scoped to
this "literature agent" section (consistent with "Research Literature" or similar), rather
than a site-wide alias family.

**Defined at `:root` but NOT referenced anywhere in this section's rendered markup**
(verified via `getPropertyValue` returning a value, but 0 substring matches for
`var(--rl-accent)`, `var(--rl-hover)`, `var(--rl-border-strong)` in `document.body.innerHTML`):

| Property | Resolved value | Status |
|---|---|---|
| `--rl-accent` | `#8edc87` | Defined, unused as a class/attribute reference in this section. Visually resembles the green seen in the per-step diagram reveal (see caveat above), but not proven to be the same token — that graphic's color is set at runtime, not via this CSS variable in the markup I could inspect. |
| `--rl-hover` | `#22252b` | Defined, unused — no hover-tinted background in this section (the "Learn more" button's hover state uses literal `white`/`black`, not this token). |
| `--rl-border-strong` | `#c9d4e42e` | Defined, unused — only the plain `--rl-border` (not the "strong" variant) is used for step dividers. |

All seven `--rl-*` tokens are numerically identical to this project's existing
`--color-bios-*` tokens already in `clone/src/app/globals.css`:
`--rl-fg` = `--color-bios-fg`, `--rl-fg-secondary`/`--rl-fg-muted` = `--color-bios-muted`,
`--rl-border` = `--color-bios-border`, `--rl-border-strong` = `--color-bios-border-strong`,
`--rl-accent` = `--color-bios-green`, `--rl-hover` = `--color-bios-hover`. No new color
values are needed for this section — it's a pure re-use of the existing palette.

### Backgrounds

- `#how-it-works` itself: `background-color: transparent`, `background-image: none`.
- Its two wrapper divs (`.mx-auto.max-w-[1440px]` and the two-column grid): also transparent.
- The sticky left panel (`.tablet:sticky.tablet:top-[74px]`, holding the headline/intro/button):
  transparent, and its `::before`/`::after` pseudo-elements both compute `content: none` /
  `background-image: none` — **no gradient or glow behind the pinned panel**.
- Effective visible background for the whole section is the flat page background:
  `body { background-color: #050608 }` (= this project's existing `--color-bios-ink`). No
  radial glow, blob, or texture bleeds into this section — that treatment exists in the hero
  section above (visually confirmed: a soft green radial blur is visible behind the hero
  headline) but does not extend into or repeat within `#how-it-works`.

### Transparency / Blur

- **No `backdrop-filter` anywhere in this section.** I queried every descendant element of
  `#how-it-works` (`querySelectorAll('*')`) and checked `getComputedStyle(el).backdropFilter`
  on each — all resolve to `none`.
- **Low-alpha `rgba()` is real and is how the step dividers are drawn.** `--rl-border`
  (`#c9d4e41f`) resolves at runtime to `rgba(201, 212, 228, 0.122)` — i.e. the section's
  foreground color (`#c9d4e4`) at ~12.2% alpha, not a distinct gray. This is what the faint
  horizontal rule between each step in the list actually is (`border-top: 1px solid
  rgba(201,212,228,0.12)`), and it renders essentially invisible against the `#050608`
  background except as a hairline — confirmed visually in-browser (barely-there separator
  lines between "Analyze"/"Synthesize"/"Discover").
- `--rl-border-strong` (`#c9d4e42e` → `rgba(201,212,228,0.18)`) follows the same
  foreground-at-alpha pattern but, as noted above, is unused in this section — it exists in
  case a stronger divider is ever needed but the shipped design uses the softer 12% variant
  throughout.
- No other low-alpha colors (e.g. tinted overlays, scrims) were found on section, wrapper,
  sticky-panel, or list-item elements.

### Implementation note for the clone

Nothing here requires new tokens in `clone/src/app/globals.css` — map directly to what
already exists:
- headline / step titles → `text-bios-fg`
- intro / step body → `text-bios-muted`
- step number → `text-bios-muted` (same color as body; use a lighter font-weight/tracking
  if you want to visually distinguish it from body copy, since color alone won't)
- step divider → `border-bios-border` (`border-t`)
- "Learn more" default → `border border-neutral-700 text-bios-fg bg-transparent`; hover →
  `hover:bg-white hover:text-black hover:border-white` (literal white/black, do not swap in
  a `--bios-*` token here — the source uses raw white/black, not the paper/ink tokens)
- per-step diagram accent (if reproduced) → `stroke-bios-green` (`#8edc87`) for the
  highlighted node/path

---

## Spacing

## Spacing — How-it-works

> Section: `#how-it-works` ("Research Agent" / literature-agent step list). Measured live at
> `https://ai.bio.xyz/` with `getComputedStyle()` + `getBoundingClientRect()`, cross-checked against
> the static capture in `docs/site-manifest.json` (section index 14) and `docs/qa/styles.json`.
> All values below are **computed pixels**, not source rem/utility guesses.

### Section Container

| Property | 1440px (desktop) | 1024px | Notes |
|---|---|---|---|
| Section padding top/bottom | **96px** | 96px | `py-14 phone:py-16 tablet:py-24` → `tablet:py-24` active ≥800px |
| Section padding left/right | **16px** | 16px | `px-3 tablet:px-8 lg:px-4` → `lg:px-4` active ≥1024px |
| Inner container max-width | `max-w-[1440px]` (class), **1408px effective** | 992px | `mx-auto w-full max-w-[1440px]`. The 1440 cap never actually binds at a 1440px viewport — the section's own 16px side padding already constrains content to `viewport − 32px`, so effective content width = 1408px, not 1440px. Builder note: don't assume 1440px content width just because that's the `max-w-*` value. |
| Section absolute top / height | top ≈ 6011px, height **1384.47px** | — | Confirms the task brief's "~1500px" estimate was in the right ballpark; actual is 1384px at 1440px viewport (measured top differs from the brief's 5869 estimate because it depends on how much content rendered above it — not a spacing discrepancy). |

**Column proportions** (2-col CSS grid, `grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16`):

| Viewport | Sticky panel col | Gap | Step-list col | Ratio check |
|---|---|---|---|---|
| 1440px | **640px** | **64px** | **704px** | 640:704 = 1:1.1 exactly (640+64+704=1408 ✓) |
| 1024px | 441.9px | 64px | 486.1px | 441.9:486.1 = 1:1.1 exactly (+64=992 ✓) |
| <800px (stacked) | 100% (full width) | 24px (row-gap) | 100% (full width) | single column — see Responsive section |

The column split is a **1fr : 1.1fr** grid-template (`minmax(0,1fr) minmax(0,1.1fr)`), i.e. the step-list column is deliberately ~9.5% wider than the sticky panel (52.4% vs 47.6% of the combined column space, gap excluded). Do not build this as a 50/50 split.

### Component Spacing

| Component | padding | margin | gap |
|---|---|---|---|
| Sticky panel (headline+paragraph+button wrapper) | 0 | — | (see rows below — no flex/grid gap; spacing is per-child `margin-top`) |
| → Headline (`h2`) → Paragraph (`p`) | — | `margin-top: 16px` on the `p` (`mt-3 tablet:mt-4`) | — |
| → Paragraph → Button wrapper (`div.mt-6`) | — | `margin-top: 24px` on the wrapper (`mt-6`, no responsive variant) | — |
| **"Learn more" button** (`a`, pill) | **`0px 16px`** (`px-5 tablet:px-4`) — vertical centering comes from fixed `height: 44px` (`tablet:h-11`) + flex `items-center`, not vertical padding | 0 | `gap: normal` (single text node, no icon) |
| Step block header row (number `span` + title `h3`) | 0 | 0 | **`gap: 32px`** (`gap-4 phone:gap-5 tablet:gap-8`) between the "01" mono label and the `h3` title |
| → Header row → body-copy wrapper (**title-to-body gap asked for**) | — | **`margin-top: 16px`** on body wrapper (`mt-3 tablet:mt-4`) | — |
| → Body copy (`p`) → diagram graphic | — | `margin-top: 24px` on diagram wrapper (`mt-4 tablet:mt-6`) | — |
| Step `<li>` itself (**vertical gap BETWEEN consecutive steps**) | **`32px 0px`** each side (`py-4 tablet:py-8`); first item: `0px 0px 32px` (`first:pt-0`, `first:border-t-0`) | 0 | `ol` itself has `gap: normal` — inter-step spacing is 100% padding-driven, not a flex/grid gap |

**How the 64px inter-step gap is built:** the `<ol>` is `flex flex-col` with **no gap** — each `<li>` carries `border-t` + `py-8` (32px top **and** bottom, ≥800px). Consecutive `<li>` boxes sit flush (0px between boxes), so the visual gap between step N's body content and step N+1's title = **32px (N's bottom padding) + 32px (N+1's top padding) = 64px**, with a 1px `border-t` line sitting exactly on the seam, 32px into that gap from the top. The first `<li>` has `first:border-t-0 first:pt-0`, so it starts flush with no leading gap.

**Body-copy indent:** the body wrapper carries `padding-left: 53.216px` (`pl-[calc(2rem+2ch)]`, ≥800px) to align the body paragraph under the `h3` title rather than under the "01" number — an arbitrary calc value, not on the standard spacing scale. Mobile equivalent is `41.216px` (`calc(1.25rem+2ch)`).

**Per-step content height (why the 5 steps are almost perfectly even despite not using a fixed height):**

| Step | `<li>` height | Breakdown |
|---|---|---|
| 01 Plan (first) | **212.09px** | 0 border + 0 pad-top + 180.09 content + 32 pad-bottom |
| 02 Search | **245.09px** | 1 border + 32 pad-top + 180.09 content + 32 pad-bottom |
| 03 Analyze | 245.09px | same breakdown |
| 04 Synthesize | 245.09px | same breakdown |
| 05 Discover | 245.09px | same breakdown |

Content block (180.09px, identical across all 5 steps) = header row `33px` (h3 line-height) + `16px` gap + body copy `23.09px` (one line at this column width) + `24px` gap + diagram graphic `84px` (fixed-height SVG, not content-driven). **This is deliberate, not coincidental** — steps 2–5 are pixel-identical in height because the copy was written to wrap to exactly one line at 704px column width and the diagrams are fixed-size. Only step 1 differs (−33px, from the missing top border+padding). Total: 212.09 + 245.09×4 = 1192.45px ≈ measured `<ol>` height (1192.47px) ✓, and 1192.47 + 96×2 padding = 1384.47px ✓ matches the measured section height exactly.

**Builder implication:** each step needs **~245px of scroll-track** (212px for the first), not an even ~300px/step as the 1500px/5 approximation would suggest — plan scroll-linked reveal thresholds (if any) off these real per-step heights, not an even split.

**Sticky offset:** `tablet:top-[74px]` = nav height (`50px`, from `docs/qa/styles.json` → `elements.nav.height`) + `24px` — i.e. the sticky offset is exactly nav-height + one `gap-6` (24px) spacing token, not an arbitrary number.

### Spacing Scale Detected

Unique computed px values found in this section, ascending (≥800px / tablet+ profile, which covers both 1440px and 1024px identically):

```
16px, 24px, 32px, 44px, 53.216px, 64px, 96px
```

(16 = header-title gap component / button padding / section side padding; 24 = paragraph→button gap, body→diagram gap, sticky-offset increment; 32 = header-row number↔title gap, per-side step padding; 44 = button height; 53.216 = arbitrary calc indent, not on scale; 64 = grid column-gap, total inter-step gap; 96 = section top/bottom padding.)

Mobile-only values (phone: profile, <800px — see Responsive section for the full set):

```
12px, 20px, 41.216px, 50px
```

Combined unique set across all tested breakpoints, ascending:

```
12px, 16px, 20px, 24px, 32px, 41.216px, 44px, 50px, 53.216px, 64px, 96px
```

All non-arbitrary values are exact multiples of Tailwind's default 4px base unit (`--spacing: .25rem` in `docs/qa/styles.json`) — this section does not introduce any custom spacing tokens beyond the two `calc(<rem>+2ch)` indents.

### Responsive Spacing Changes

Checked at 1024px, 768px, and 390px (live `getComputedStyle`). The layout has exactly **two spacing profiles**, split at the custom `tablet` breakpoint (800px, confirmed in `site-manifest.json` → `breakpoints: [799, 800, 1024]`) — 1024px and 1440px are pixel-identical; 768px and 390px are pixel-identical to each other:

| Property | 1024px (= 1440px) | 768px (= 390px) |
|---|---|---|
| Section padding | 96px / 16px | **64px / 12px** (`phone:py-16` / base `px-3`) |
| Grid layout | 2-col grid, `gap: 64px` (column-gap) | **1-col, `gap: 24px`** (becomes row-gap — the base `gap-6`, not `tablet:gap-16`) |
| Sticky panel `position` | `sticky`, `top: 74px` | **`static`** (confirmed: `tablet:sticky tablet:top-[74px]` doesn't apply below 800px — panel stacks inline in normal flow, with the 24px grid row-gap becoming the visible space between panel and step list) |
| Headline (`h2`) font-size / line-height | 40px / 44px | 30px / 33px (loses `tablet:text-headline-1-lg`) |
| Headline→paragraph gap | 16px (`tablet:mt-4`) | **12px** (base `mt-3`) |
| Paragraph→button gap | 24px (`mt-6`) | 24px (unchanged — no responsive variant) |
| Button padding | `0px 16px` (`tablet:px-4`) | **`0px 20px`** (base `px-5`) |
| Button height | 44px (`tablet:h-11`) | **50px** (base `h-[50px]`) |
| Button width | auto (115.4px, hugs content) | **`w-full`** — 100% of container (744px @768, 366px@390) |
| Step `<li>` padding (per side) | 32px (`tablet:py-8`) → 64px total gap | **16px** (base `py-4`) → **32px total gap** |
| Header-row number↔title gap | 32px (`tablet:gap-8`) | **20px** (`phone:gap-5`) |
| Header-row alignment | `align-items: center` | **`align-items: flex-start`** (number sits top-aligned with the title, not vertically centered) |
| Header→body gap | 16px (`tablet:mt-4`) | 12px (base `mt-3`) |
| Body-copy left indent | 53.216px | **41.216px** (`phone:pl-[calc(1.25rem+2ch)]`) |

Notes:
- A third, narrower "phone" tier exists below ~400px (bisected live: `gap-5`/20px still active at 400px, reverts to base `gap-4`/16px at 320px), but it does not add any spacing changes beyond what's already listed — 768px and 390px produced byte-identical computed values for every property above, so the 390px test point already covers this section's mobile floor. Only text-wrap-driven content heights differ between 768 and 390, not the structural padding/margin/gap tokens.
- Because the sticky panel becomes `static` below 800px, "sticky panel width vs step-list width" stops being a meaningful ratio below tablet — both stack at 100% container width, separated by the 24px row-gap.
- The clone project (`clone/src/app/globals.css`) does not yet define custom `tablet`/`phone` breakpoints or use any `tablet:`/`phone:` variants anywhere in `src/` (confirmed via search) — these must be added to `@theme` (e.g. `--breakpoint-tablet: 50rem;` for 800px) before this section's responsive classes can be authored 1:1.

### Tailwind Mapping

Tailwind v4 default scale (`--spacing: 0.25rem` = 4px/unit) covers every value in this section except the two calc() indents. Clone uses stock Tailwind v4 with no spacing overrides in `globals.css`, so these map 1:1:

| Exact value | Tailwind utility | Used for |
|---|---|---|
| 12px | `p-3` / `px-3` / `mt-3` | mobile section side padding; headline→paragraph gap (mobile) |
| 16px | `p-4` / `px-4` / `mt-4` / `gap-4` | section side padding (≥1024px); button padding (≥800px); headline→paragraph gap (≥800px); header→body gap (≥800px); header-row gap (base, <400px) |
| 20px | `px-5` / `gap-5` | button padding (mobile); header-row gap (≥400px, <800px) |
| 24px | `mt-6` / `gap-6` | paragraph→button gap (all breakpoints); grid gap (stacked, <800px); body→diagram gap (≥800px) |
| 32px | `py-8` / `gap-8` | per-side step padding (≥800px, → 64px total inter-step gap); header-row number↔title gap (≥800px) |
| 44px | `h-11` | button height (≥800px) |
| 50px | `h-[50px]` (arbitrary — no bare utility hits 50px) | button height (mobile) |
| 56px | `py-14` | section padding base value — **never observed active**; superseded by `phone:py-16` at every tested width down to 390px |
| 64px | `py-16` / `gap-16` | section top/bottom padding (mobile, `phone:py-16`); grid column-gap (≥800px, `tablet:gap-16`) |
| 96px | `py-24` | section top/bottom padding (≥800px, `tablet:py-24`) |
| 41.216px | `pl-[calc(1.25rem+2ch)]` | body-copy indent (mobile) — arbitrary value, not on scale |
| 53.216px | `pl-[calc(2rem+2ch)]` | body-copy indent (≥800px) — arbitrary value, not on scale |
| 74px | `top-[74px]` | sticky offset (≥800px) — arbitrary value; equals `nav height (50px) + gap-6 (24px)` |
| pill (9999px) | `rounded-full` → maps to clone's `--bios-radius-pill` | "Learn more" button radius (not sm/md/lg/xl — full pill, out of scope for this section's `--bios-radius-*` sm–xl set) |

Full class strings as used on the live site (for direct reuse in the clone, same Tailwind major version):
- Section: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`
- Container: `mx-auto w-full max-w-[1440px]`
- Grid: `grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16`
- Sticky panel: `tablet:sticky tablet:top-[74px]`
- Paragraph: `mt-3 max-w-md text-body text-[var(--rl-fg-secondary)] tablet:mt-4`
- Button wrapper: `mt-6`
- Button: `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4`
- Step `<li>`: `border-t border-[color:var(--rl-border)] py-4 first:border-t-0 first:pt-0 tablet:py-8`
- Header row: `flex items-start gap-4 phone:gap-5 tablet:items-center tablet:gap-8`
- Body wrapper: `mt-3 max-w-2xl pl-0 phone:pl-[calc(1.25rem+2ch)] tablet:mt-4 tablet:pl-[calc(2rem+2ch)]`
- Diagram wrapper: `mt-4 w-full max-w-[260px] tablet:mt-6 tablet:max-w-[360px]`

---

## Components & Content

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

---

## Screenshot Reference

No fresh screenshot saved to disk this pass, same reasoning as the Software spec — live
computed-style extraction was used throughout. The section's reveal-on-scroll and re-triggerable
diagram animations are inherently hard to represent in a single static screenshot anyway; a short
scroll-through video/GIF would serve Phase 4 QA better than a crop when the time comes.

## Phase 3.3 Quality Checklist

- [x] All 5 dimension fragments present and non-empty
- [x] Typography values are exact px, computed — including the twkEverett correction now applied
      consistently across both this section and Software
- [x] Colors are exact rgb()/hex — and explicitly confirmed to need zero new tokens (full mapping
      to existing `--color-bios-*` values provided)
- [x] Spacing scale listed in ascending order (12/16/20/24/32/41.216/44/50/53.216/64/96px)
- [x] All interactive states listed per component (two independently-gated animation states
      resolved and disambiguated; "Learn more" hover states; no active-step indicator, confirmed
      absent rather than assumed)
- [x] All text content verbatim (headline, intro, CTA, and all 5 steps' titles + body copy,
      cross-verified via textContent extraction and scrolled screenshots)
- [x] Responsive changes documented at 1440/1024/768/390 (collapses to exactly 2 profiles at the
      800px tablet breakpoint, confirmed byte-identical within each profile)
- [x] Assets reference downloaded files in `public/` — N/A, the 5 step diagrams are inline
      hand-drawn SVGs built at render time, not static image assets
- [x] Interaction model decided: sticky-scroll layout via plain CSS Grid + `items-start` +
      `position:sticky` (no spacer div, no JS scroll-tracking, pin distance falls out of the
      structure automatically); steps are a plain stack, not a snap-carousel; reveal animation is
      IntersectionObserver-driven and must not be dropped or made reversible
