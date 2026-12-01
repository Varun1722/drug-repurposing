# vision — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/vision/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/vision/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **`phone:` is NOT `max-width:799px` in the source — CONFLICT with `clone/src/app/globals.css` and `docs/specs/vision/spacing.md`.** The site's compiled stylesheet (`/_next/static/chunks/013e21c4b4e5cbda.css`) defines `@media (min-width:390px){ .phone\:… }` (31 rules, incl. `.phone\:py-20`), `@media (min-width:800px){ .tablet\:… }`, `@media (min-width:64rem){ .lg\:… }`; the only `(max-width:799px)` rules are custom `.ha-*` (how-it-works) selectors. Measured (JS off, so no layout noise): section padding is `64px 12px` (height 858.45) at 320/375/389 and `80px 12px` (890.45) from 390 up. So `py-16` **does** take effect (<390px) — `spacing.md`'s "base `py-16` never takes effect" is wrong for <390px. Impact: with the clone's current `phone` (max 799), widths 320–389 render 80px instead of 64px; 390/768/1024/1440 are unaffected. **Do not just switch the clone's `phone` to `min-width:390px`**: I compiled it with the clone's Tailwind — a custom variant is always emitted *after* the `tablet:`/`lg:` blocks whatever order it is declared in, so `phone:py-20` would then override `tablet:py-45` at ≥800 (desktop padding 180 → 80). Safe equivalent for this unit: `@custom-variant phone { @media (min-width: 390px) and (max-width: 799px) { @slot; } }` (identical to the source wherever the same property also has a `tablet:` class, as here; other units using `phone:` with no `tablet:` counterpart — e.g. `phone:mt-9`, `phone:-mx-4` — apply at *all* widths ≥390 in the source, so grep them before changing the shared variant). I did not touch `clone/`.
2. **Lottie is client-only (`next/dynamic`, `ssr:false`) — RECON claim of Lottie-in-hero is wrong; it is here** (as the unit brief says). The clone's player must be a `"use client"` component; hydrate-time empty container ⇒ the ≥800 layout collapses (see Anti-patterns) unless a same-size placeholder svg is rendered.
3. **Playback gating spec for the Components/builder agents** (measured above): IO `{root:null, threshold:0}` on the `size-full` box, one per row, sets `data-animation-active="true|false"` (string) and play/pause; pause keeps the frame; `prefers-reduced-motion: reduce` ⇒ never active (frame 0 static). Loop period, easing and per-frame details are owned by `components.md`.
4. **Typography/Colors dependency:** heights above (h2 88/66/99, p 23.09/46.19, h3 24.30, numeral 23.09) assume `text-headline-1` 30/33, `tablet:text-headline-1-lg` 40/44, `text-headline-3` 18/24.3, `text-body` 14/23.1 — these utilities and the `--dl-*` vars (`--dl-fg`, `--dl-fg-secondary`, `--dl-fg-muted`, `--dl-bg`, `--dl-border`) are not yet in `clone/src/app/globals.css` (per `typography.md`). Source h2/h3 render in twkEverett; the clone uses `font-heading` (Space Grotesk) so headline wrapping can differ from the screenshots (check the three line-break sets above at 1440/768/390).
5. **[UNVERIFIED]** Whether `tablet:` regime widths between 800–1023 look right beyond the sample points 800/900/1023 (all measured, consistent with the class math); no screenshot exists for them (only the four captured viewports have `shot-*.png`).
6. Not verified: any behaviour when the page is zoomed/resized live across breakpoints (lottie-web `resize()`); the svg uses `preserveAspectRatio="xMidYMid meet"` inside a square box so no reflow is needed.

### Typography agent
1. **Undefined utilities in the clone.** Source class strings use `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body` and `text-[var(--dl-fg|--dl-fg-secondary|--dl-fg-muted)]`. None of these exist in `clone/src/app/globals.css` (the built sections used explicit arbitrary values). Either add the four `@utility` blocks above **once** in globals.css (and define `--dl-fg: #c9d4e4; --dl-fg-secondary: #939aa6; --dl-fg-muted: #939aa6; --dl-border: #c9d4e414; --dl-bg: #050608` on `:root`), or the builder must substitute the explicit `text-[..px] leading-[..px] tracking-[..px]` and `text-bios-fg`/`text-bios-muted` equivalents given above. Colors/Layout agents should not redefine them differently. I did not touch `clone/`.
2. **twkEverett weight 300 → Regular 400.** Only the 400 face exists/loads; the headings' `font-light` renders the Regular face. With the Space Grotesk stand-in, keep `font-heading font-light` (300) — measured/visually closest, and reproduces the source's line breaks and box heights at all four widths. Do not "fix" it to 400.
3. **768 is on the phone type scale** (tablet breakpoint is min-width 800px): h2 30/33/-0.6 at 768 and 390, 40/44/-0.8 at 1024 and 1440. The h2 is 3 lines at 390 only; every `p` wraps to 2 lines at 390 only.
4. **Numeral digit-splitting is dead scaffolding** — static in every state I could trigger (scroll-in, hover on each row). Safe to render as plain "01/02/03". If the builder wants to keep the structure, copy the three-span construction verbatim (sizer + absolute overlay + per-digit inline-blocks).
5. **Not verified / out of my scope:** the `data-animation-active` attribute on each graphic wrapper was `"false"` in the extraction snapshot and `"true"` for all three rows after scrolling the section into view (seen in probe2) — the Components agent should treat it as an in-view play gate for the Lottie animations; text has no such gate. `h2 text-balance` line breaks were verified in Chromium only.
6. No conflicts found with `docs/RECON.md` for this unit's text (the RECON Lottie-attribution error noted in the unit brief is not a typography matter). Also note `docs/specs/how-it-works/typography.md` claims `text-label-mono` etc.; those are not used here.

### Colors agent
1. **Components / Lottie**: the extracted JSON is all white. Apply the layer-name recolor above, or the graphics will be monochrome. The JSON lives in `_next/static/chunks/0199cf37cff15407.js` (modules 92167 `fold`, 88767 `chain`, 13155 `body`) as JS object literals with unquoted keys. The player is `lottie-react`, dynamically imported with `ssr:false`, with `autoplay:false` and `loop: !reducedMotion`. It is played and paused by `data-animation-active`. Timing and control belong in the Components fragment.
2. **New colors needed**: `#dede38` (= `--pl-yellow`, which the pipeline unit probably also uses) and `#d97396`. Neither is in `globals.css`. Because they are JS constants in the source, a component-level map is enough.
3. **New CSS custom properties needed**: the five `--dl-*` above. Without them every `text-[var(--dl-…)]` and `border-[var(--dl-border)]` class in the ported markup resolves to nothing.
4. **Tile background equals page background** (`#050608` on `#050608`). Do not add a border or fill to the tile. Its only visible effect is the 8 px clip.
5. **Not verified**: the exact pre-scroll poster frame on the live page. I derived frame 0 from the JSON, and the live SVGs were not read before activation. Also, `--dl-*` light-mode overrides were not tested (`--bios-light-*` tokens exist in `styles.json`), which is irrelevant given the permanent dark theme.
6. **Layout / spacing**: at 390 and 768 the tile shrinks to 72 px (`max-w-[72px]`, no `tablet:` at under 800 px). At 390 it is left-aligned below the text and is not right-aligned. Colors are identical at all four viewports.

### Spacing agent
- **[Layout/Components] Auto-column collapse:** see "Sizes that behave like spacing". Without an intrinsic-size child (lottie not yet mounted, or a placeholder div) the >=800 graphic column is 0px wide and rows are 88.39px tall instead of 117. Use the recommended `tablet:w-[84px]` addition (verified equivalent) or reserve the space with a sized placeholder. The verbatim class string alone is **not** safe in a client-rendered lottie component.
- **[Typography/builder] Missing utilities in the clone:** `clone/src/app/globals.css` does not define `text-headline-1` (30px / 33px / -0.6px), `text-headline-1-lg` (40px / 44px / -0.8px), `text-headline-3` (18px / 24.3px), `text-body` (14px / 23.1px), or the `--dl-*` vars (`--dl-fg #c9d4e4`, `--dl-fg-secondary #939aa6`, `--dl-fg-muted #939aa6`, `--dl-bg #050608`, `--dl-border #c9d4e414`). The spacing above assumes those line-heights (h2 88/66/99px, description 23.09/46.19px). If the line-heights differ, every height in the rhythm section shifts.
- **[Layout] Wrapping drives the 390 height:** the description `p` wraps to 2 lines at 390 (310px column) for rows 1–3 ("Model a target… fold on screen.", "BIOS hardware… unattended.", "A validated candidate… loop closes."), and the H2 wraps to 3 lines. At 768 the descriptions are one line and the H2 is two lines. Breakpoint at exactly 800px verified; section px is 32px between 800 and 1023 (not present in the four captures).
- **[Layout] Row order/placement:** `row-start-1` on the number cell and text column keeps them on row 1 at <800 while the graphic cell (no row-start below `tablet`) auto-places on row 2, spanning both columns and left-aligned — that is what puts the graphic *below* the text on mobile.
- **[Colors] Border:** `rgba(201, 212, 228, 0.08)` (= `--dl-border`, `#c9d4e414`); graphic box bg `rgb(5, 6, 8)` = same as page bg (invisible box, only the radius/clip matters).
- **[Components] Lottie:** `svg` root attrs are lottie-web SVG-renderer defaults (`viewBox 0 0 208 208`, `width/height 208`, `preserveAspectRatio xMidYMid meet`, style `width:100%; height:100%; transform: translate3d(0,0,0)`), so `lottie-web` with default `rendererSettings` reproduces the intrinsic size the auto column relies on; the holder carries `data-animation-active="false"` in the static capture (playback control is the Components agent's domain).
- **Not verified:** `docs/RECON.md` was not cross-checked. Nothing conflicts with the unit brief; the brief's row heights (848 / 848 / 788 / 890) are reproduced exactly by the arithmetic above.

### Components, Content & Behavior agent
1. **Missing tokens in `clone/src/app/globals.css`** (grep found none): type utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, and CSS vars `--dl-fg` #c9d4e4, `--dl-fg-secondary` #939aa6, `--dl-fg-muted` #939aa6, `--dl-border` #c9d4e414 (rgba 201,212,228,0.08), `--dl-bg` #050608 (values from `docs/qa/styles.json`). Typography/Colors fragments must define them (or the builder must map to existing `bios-*` tokens). Computed cross-check @1440: h2 40/44px -0.8px w300 (30/33px, -0.6px below 800), h3 18/24.3px w300, body & number 14/23.1px. Confirm clone `rounded-md` resolves to **8px** (tile radius).
2. **RECON.md corrections:** (a) Lottie is used **only** in this section, not the hero (`animationData` has exactly one consumer in the bundle); hero/footer-CTA motion is SMIL/canvas. (b) "No Framer Motion" is not strictly true: the bundle contains motion's `useInView`/`useReducedMotion` logic (inside `useAnimationActivity`), which is also used by pipeline and footer-CTA — reimplement natively; **share the hook** across units (`use-animation-activity.ts`).
3. **Pipeline/footer agents:** `useAnimationActivity(ref, { amount, margin, initial })` returns `{inView, pageVisible, reducedMotion, active = inView && pageVisible && !reducedMotion}`; the pipeline uses `{ amount: 0.2 }`. Vision uses defaults (threshold 0, no margin, initial false).
4. **Dark-only assumption:** live `<html data-theme="dark">`; the source also supports a light theme (localStorage `bios-theme`, `prefers-color-scheme`) with a different Lottie palette. The clone bakes in the dark colors; if a light theme is ever added, the recolor table above plus the light palette in the analysis section is the spec.
5. **Unverified / caveats:** (a) Viewports 800–1023 px (`tablet:` but not `lg:`) were not measured; `tablet:px-8` (32 px) applies there by class. (b) The `document.hidden` pause path is from source, not exercised live (headless can't hide the tab); IO/reduced-motion/scroll-away paths were exercised. (c) ScrambleNumber's row-0 scramble was seen only coarsely in one run because the headless page was very janky at that scroll position (rows 2 and 3 gave clean per-frame traces; the code path is identical for all rows, `startDelay = 0` for row 0). (d) Randomness (scramble characters, lockAt jitter) is non-deterministic by design; visual QA should compare timing windows, not exact glyphs.
6. **Reduced-motion:** figures freeze on frame 0 (not blank), numbers never scramble — the clone must keep those exact fallbacks.
7. Scratchpad evidence (not deliverables): `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-components/` (`extract.mjs`, `live*.mjs`, `verify*.mjs`, `montage.png`, `samples-*.json`, `verify.json`).

---

# Layout

### Layout Analysis — Vision

> Unit `vision` = `main > *:nth-child(3)` = a plain `<section>` with **no `id`** (no anchor target). Page y of the root: 1303 @1440, 1257 @1024, 1480 @768, 1153 @390 (`meta.json`). All `rect`s below are **root-relative** (root top = y 0) unless stated.
> Sources: `elements.<vw>.jsonl` (46 elements, identical path set at all four viewports), `dom.html`, `shot-<vw>-r0.png`, plus my own isolated-Playwright probes against the live site (widths 1920/1440/1024/1023/900/800/799/768/390/360, JS on and JS off, scroll sweeps, IntersectionObserver instrumentation, reduced-motion). Probe scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-layout/probe*.mjs`.

#### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

| Part | Model | Evidence |
|---|---|---|
| `<h2>` headline, `<ol>`, the 3 `<li>` rows, numerals `01/02/03`, `<h3>`, `<p>` | **STATIC.** No reveal-on-scroll, no hover, no click, no timer. | Loaded at `scrollY=0` with the section 1303px below the fold: every text node already `opacity:1; transform:none; filter:none; visibility:visible`. A `MutationObserver` on the whole section (excluding svg internals) over a 15 s session recorded only (a) the Lottie mount and (b) the `data-animation-active` toggles below. `anims.json` = no CSS animations/keyframes. `custom-css.css` = empty. |
| Rows as controls | **Not interactive.** `li` has no `role`, `tabindex`, handler, `<a>` or `<button>` anywhere in the section; `cursor:auto`; clicking a row leaves URL and DOM unchanged. | `hover.json` = `[]`; my hover probe on row 2 (computed color/bg/opacity/transform/border/cursor of every non-svg descendant, rest vs hover) = **no difference**. |
| The 3 Lottie graphics (`svgs/0,1,2.svg`) | **rAF-driven Lottie (lottie-web SVG renderer), IN-VIEW-GATED, client-only mount.** Details below. | See below. |

**Lottie graphic behaviour (measured):**
1. **Client-only mount.** The SSR HTML contains only `<div data-animation-active="false" class="size-full"><!--$!--><template data-dgst="BAILOUT_TO_CLIENT_SIDE_RENDERING"></template><!--/$--></div>` — i.e. a `next/dynamic(..., { ssr:false })` player. The `<div aria-label="Design|Build|Treat" class="size-full">` + `<svg>` only appear after a JS chunk loads: 1.8–2.8 s after navigation in headless runs (up to ~16 s on a slow-network run), **regardless of scroll position** (mounted while off-screen, showing frame 0 with `data-animation-active="false"`).
2. **Gate = `data-animation-active` on `div.size-full` (`r0.0.1.N.2.0.0`).** Three separate `IntersectionObserver`s (one per row) with options `{ root: null, threshold: 0 }` (no `rootMargin`), observing that 84×84 (phone: 72×72) `div`, **not** the `li`. The site's shared in-view hook sets the attribute string `"true"` on enter and `"false"` on leave. Confirmed by a 6px-step scroll sweep at innerHeight 900: row 0 activates at the first step where its graphic top (page y 1636) is 898px from viewport top (2px visible), row 1 and row 2 likewise 117px later each; deactivation is symmetric (graphic fully off-screen). The three rows therefore start/stop **independently**.
3. **Play/pause, not restart.** In view the SVG mutates every frame (11 distinct frames in 3 s sampling, 10/10 at 300 ms steps). On leaving the viewport it **freezes on the current frame** (identical outerHTML at +0.4 s and +1.9 s; frozen frame ≠ frame 0) and on re-entry continues from that frame (first sample after re-entry == frozen frame; never equals frame 0 again).
4. **`prefers-reduced-motion: reduce` ⇒ never activates.** With Playwright `reducedMotion:'reduce'`: `data-animation-active` stays `"false"` for all three even when fully in view, and the SVG stays on frame 0 (1 distinct frame over 3 s). The clone must gate on `matchMedia('(prefers-reduced-motion: reduce)')` the same way.
5. No pointer interaction, no click, no scroll-linked (scrub) behaviour — scroll only flips the in-view boolean. Loop/period/easing/frame data: see `docs/specs/vision/components.md` and the extracted JSON in `docs/qa/assets/vision/{design-fold,build-chain,treat-body}.json` (each `w:208,h:208,fr:60,ip:0,op:240`; that JSON `w/h` is the svg `viewBox="0 0 208 208"` / `width="208" height="208"`).
6. Row → animation: row 1 "Design" → `svgs/0.svg` (green squiggle in circle), row 2 "Build" → `svgs/1.svg` (three waves), row 3 "Treat" → `svgs/2.svg` (rings + red tick). `svgs/*.svg` and the `shot-*.png` files are a frozen frame captured after the extractor's scroll pass (animations pause when they leave view), so they are **not necessarily frame 0**.

#### DOM skeleton

`aria-hidden`/decorative nodes are marked (D). Paths from `elements.*.jsonl`.

```
section  r0            class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 "        (trailing space is in the source)
└─ div   r0.0          class="mx-auto w-full max-w-[1440px]"
   ├─ h2 r0.0.0        class="max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg"
   │     "The vision: from a design on screen to a vial in your hand."
   └─ ol r0.0.1        class="mt-8 border-t border-[var(--dl-border)] tablet:mt-12"
      └─ li ×3 (r0.0.1.0 / .1 / .2)   class="grid grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4 border-b border-[var(--dl-border)] py-4 tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0"
         ├─ span r0.0.1.N.0   (D) aria-hidden="true"   class="relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]"
         │   ├─ span .0.0     class="invisible block select-none whitespace-nowrap"      → "01" | "02" | "03"   (in-flow width/height sizer)
         │   └─ span .0.1     class="absolute left-0 top-0 whitespace-nowrap"            (overlay that actually paints the number)
         │       ├─ span .0.1.0  class="inline-block" → "0"
         │       └─ span .0.1.1  class="inline-block" → "1" | "2" | "3"
         ├─ div  r0.0.1.N.1   class="row-start-1 flex min-w-0 flex-col gap-2"
         │   ├─ h3 .1.0       class="text-headline-3 font-light text-[var(--dl-fg)]"     → "Design" | "Build" | "Treat"
         │   └─ p  .1.1       class="max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl"
         │        "Model a target, design a binder, and watch it fold on screen."
         │        "BIOS hardware turns the best designs into real vials, unattended."
         │        "A validated candidate becomes a therapy. The loop closes."
         └─ div  r0.0.1.N.2   class="col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end"   (graphic cell)
             └─ div .2.0      class="aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:max-w-[84px]"   (graphic box)
                 └─ div .2.0.0   data-animation-active="false"|"true"  class="size-full"      ← IntersectionObserver target
                     └─ div .2.0.0.0   aria-label="Design"|"Build"|"Treat"  class="size-full"   ← lottie-web container (no role)
                         └─ svg  viewBox="0 0 208 208" width="208" height="208" preserveAspectRatio="xMidYMid meet"
                                 style="width:100%;height:100%;transform:translate3d(0px,0px,0px);content-visibility:visible"   (lottie-web output)
```

Repeat unit = the `li` (×3, identical classes; only text, digits, `aria-label`, svg differ). The numeral is a `sizer + absolutely-positioned per-character overlay` pair; **no animation is attached to the per-digit spans** (opacity 1 / transform none / no CSS animation, before and after scrolling into view) — port the DOM as-is or collapse to one `<span>` with the same box (40px wide column, 23.09px tall @14px/23.1px).

#### Container

- **Root `<section>`** (`r0`): `display:block`; width = viewport; **no** `min/max-width`, **no** `overflow`, **no** `position` (static), **no** `z-index`, **no** background (page bg shows through; `--dl-bg`/ink is only painted on the small graphic boxes), no pseudo-elements. Height is content-sized: 848 / 848 / 788.17 / 890.45 (1440/1024/768/390). Vertical padding (`py-16 phone:py-20 tablet:py-45`): **64px** (<390) · **80px** (390–799) · **180px** (≥800). Horizontal padding (`px-3 tablet:px-8 lg:px-4`): **12px** (<800) · **32px** (800–1023) · **16px** (≥1024) — not monotonic, same as the other sections.
- **Inner wrapper** (`r0.0`): `display:block; width:100%; max-width:1440px; margin-inline:auto`. Content box = viewport − 2×section-padding-x, capped at 1440: 1408 @1440, 992 @1024, 744 @768, 366 @390; @1920 it caps at **1440** and is centred (x = 240). No wrapper padding of its own.
- **h2** (`r0.0.0`): block, `max-width:none` <800, `max-width:56rem` = **896px** ≥800 (`tablet:max-w-4xl`), `text-wrap:balance`; left-aligned (not centred); it does **not** span the wrapper at ≥800 (896 of 1408 @1440; at 800/900 the wrapper is narrower than 896 so it fills it: 736/836).
- **`<ol>`** (`r0.0.1`): block, full wrapper width; `margin-top` 32px (<800) / 48px (≥800, `tablet:mt-12`); `border-top:1px solid rgba(201,212,228,0.08)` (the 1px is *inside* the ol's rect: ol height = 1 + 3 rows). No list-style is visible (Tailwind preflight removes markers); the numerals are separate spans.

#### Grid / Flex Config

**Row `li` (×3) — CSS Grid.** (`r0.0.1.N`)

| | ≥800 (`tablet:`) — measured 1440 / 1024 | <800 (base) — measured 768 / 390 |
|---|---|---|
| class producing it | `tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0` | `grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4` |
| `gridTemplateColumns` | 1440: `40px 1236px 84px` · 1024: `40px 820px 84px` (1236 = 1408−40−84−2×24; 820 = 992−40−84−48) | 768: `40px 688px` · 390: `40px 310px` |
| `gridTemplateRows` | `84px` (one row; graphic is taller than text) | 768: `55.3906px 72px` · 390: `78.4844px 72px` (row 1 = text, row 2 = graphic) |
| `columnGap` / `rowGap` | 24px / 0 | 16px / 16px |
| `alignItems` | `flex-start` (all items top-aligned — graphic is **not** vertically centred against the text) | `normal` (stretch; text/number cells fill row 1) |
| padding / border | `16px 0` / `border-bottom:1px solid rgba(201,212,228,0.08)` (border is outside the padding: li height = 16+row+16+1) | same |
| li height | **117px** = 16 + 84 + 16 + 1 | 768: **176.39** = 16+55.39+16+72+16+1 · 390: **199.48** = 16+78.48+16+72+16+1 |

Children placement:
- **Numeral** (`.0`): `row-start-1`, auto column → col 1 (40px). `relative inline-block` is blockified by the grid (computed `display:block`); width 40px; height = text line 23.09px at ≥800 (top-aligned); at <800 it stretches to row-1 height (55.39/78.48) but paints only at the top.
- **Text cell** (`.1`): `row-start-1`, auto column → col 2. `flex flex-col gap-2` (`rowGap:8px`), `min-w-0`. h3 24.30px tall + 8px + p (23.09px = 1 line; 46.19px = 2 lines) → cell height 55.39 (1-line p) / 78.48 (2-line p).
- **Graphic cell** (`.2`): ≥800: `col-start-3 row-start-1 col-span-1 justify-self-end` → pinned to the far right of the row (right edge = wrapper right edge: 1424 @1440, 1008 @1024), top-aligned. <800: `col-span-2` with no `row-start` → auto-placed on **row 2**, spanning both columns, so it starts at the **left edge of the li (x = li.x, under the numeral column, not aligned with the text column)**.
- **Graphic box** (`.2.0`): `aspect-square w-full max-w-[72px] tablet:max-w-[84px]` → 84×84 at ≥800, 72×72 at <800, `overflow:hidden`, `border-radius:8px` (`rounded-md` = `--bios-radius-md`), `background-color:rgb(5,6,8)` (`bg-[var(--dl-bg)]`). Inside: two `size-full` divs → svg at 100%×100% (`viewBox 208×208`, so the Lottie is scaled 84/208 = 0.4038 (≥800) or 72/208 = 0.3462 (<800)).
- **Sizing subtlety (important for the clone):** the ≥800 third track is `auto`, and the graphic cell is shrink-wrapped by `justify-self-end`. Its width therefore comes **only from the mounted svg's intrinsic width** (attr `width=208`, clamped by the box's `max-w-[84px]`). Before the Lottie mounts the cell is empty ⇒ track = **0px**, box = 0×0, li = **88.39px**, section = **762.17px @1440** (measured with JS disabled), then it jumps to 84px/117px/848px on mount (an 85.8px layout shift in the source). <800 is unaffected (row-2 cell stretches; box = 72×72 even when empty). See Anti-patterns for how to avoid reproducing the shift.

#### Breakpoint Behavior

Regimes: **768 is `phone:`-side and below `tablet:` (800) and below `lg:` (1024)** → base + `phone:` classes only. **1024 is `lg:` and `tablet:`**. 1440 same as 1024 with a wider wrapper. (Source `phone:` is `min-width:390px`, not `max-width:799px` — see Flags.)

| Aspect | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Regime | `tablet:` + `lg:` | `tablet:` + `lg:` | base + `phone:` (390–799) | base + `phone:` (390–799) |
| Root height | 848 | 848 | 788.17 | 890.45 |
| Section padding (y / x) | 180 / 16 (`tablet:py-45`, `lg:px-4`) | 180 / 16 | 80 / 12 (`phone:py-20`, `px-3`) | 80 / 12 |
| Wrapper x / width | 16 / 1408 | 16 / 992 | 12 / 744 | 12 / 366 |
| h2 size / lines / height | 40px/44px, −0.8px; 2 lines; 88px; width 896 | same (2 lines, 88px, width 896) | 30px/33px, −0.6px; 2 lines; 66px; width 744 | 30px/33px; **3 lines**; 99px; width 366 |
| h2 line breaks (source font) | "The vision: from a design on" / "screen to a vial in your hand." | same | same | "The vision: from a" / "design on screen to" / "a vial in your hand." |
| `ol` margin-top / height | 48 / 352 | 48 / 352 | 32 / 530.17 | 32 / 599.45 |
| Row columns | `40 · 1236 · 84` (3, gap 24) | `40 · 820 · 84` | `40 · 688` (2, gap 16) | `40 · 310` |
| Graphic position | col 3, right-aligned, top-aligned with text | col 3, right-aligned | **row 2, left-aligned at li.x**, below text, 16px gap | same as 768 |
| Graphic size | 84×84 | 84×84 | 72×72 | 72×72 |
| Description `p` | 1 line, width 576 (`tablet:max-w-xl`) | 1 line, width 576 | 1 line, width 688 (`max-w-none`) | **2 lines** (310 wide) |
| Row height | 117 | 117 | 176.39 | 199.48 |
| Elements hidden (`display:none`) | none | none | none | none |

Why 390 is taller (890 vs 768's 788): vs 768 the h2 gains a 3rd line (+33px) and each of the three descriptions wraps to a 2nd line (+23.09px × 3 = +69.3px) ⇒ 788.17 + 33 + 69.3 = 890.45 (the graphic's row-2 stacking and 72px size are identical to 768). Why 768 is shorter than 1440 (788 vs 848): −200 (py 180→80) −22 (h2 88→66) −16 (ol margin 48→32) +178.2 (each stacked row is 59.39px taller than the 117px 3-column row: 176.39) = −59.83.

Additional widths I probed (JS on, mounted) so the builder is not guessing between the four captured viewports:

| viewport | section pad (y/x) | wrapper x/w | h2 w×h | li cols | root h |
|---|---|---|---|---|---|
| 1920 | 180 / 16 | 240 / **1440** (cap hit) | 896×88 | `40px 1268px 84px` | 848 |
| 1023 | 180 / **32** | 32 / 959 | 896×88 | `40px 787px 84px` | 848 |
| 900 | 180 / 32 | 32 / 836 | 836×88 | `40px 664px 84px` | 848 |
| 800 | 180 / 32 | 32 / 736 | 736×88 (2 lines) | `40px 564px 84px`; `p` width 564 (< 576) | 848 |
| 799 | 80 / 12 | 12 / 775 | 775×66 | `40px 719px` (stacked) | 788.17 |
| 360 | **64** / 12 | 12 / 336 | 336×99 | `40px 280px` | **858.45** |
| 389 | **64** / 12 | — | — | — | **858.45** (390 → 890.45 at the `phone:` min-width:390 step) |

Cut-overs: 799→800 (stacked → 3-col, py 80→180, px 12→32); 1023→1024 (px 32→16); 389→390 (py 64→80).

#### Z-index / Position

- **No `z-index`, no `position:fixed|sticky`, no `isolation`, no `pointer-events` overrides, no pseudo-elements, no transforms on any layout element** (only lottie-web's `translate3d(0,0,0)` on the svg root, which only creates a compositing layer).
- `position:relative` — numeral wrapper (`.0`); containing block for its overlay `absolute left-0 top-0` (`.0.1`). The overlay sits exactly over the invisible sizer (both at x=li.x, y=li.y+16). No offsets beyond `0,0`.
- `overflow:hidden` + `border-radius:8px` on the graphic box (`.2.0`): clips the Lottie to a rounded square (the svg is also `overflow:hidden` via UA default for inner svg). Nothing else clips. Section itself is `overflow:visible`.
- Stacking: nothing overlaps except the numeral overlay/sizer (same box). The page's fixed `#hero > nav` (50px) sits above everything on scroll but the section has no anchor/`scroll-margin`, so it is not involved.

#### Measured geometry

Root-relative (y=0 is the top of `main > *:nth-child(3)`).

**1440 × 900**

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section `r0` | 0 | 0 | 1440 | 848 |
| wrapper `r0.0` | 16 | 180 | 1408 | 488 |
| h2 `r0.0.0` | 16 | 180 | 896 | 88 |
| ol `r0.0.1` | 16 | 316 | 1408 | 352 |
| li 1 `r0.0.1.0` | 16 | 317 | 1408 | 117 |
| li 2 `r0.0.1.1` | 16 | 434 | 1408 | 117 |
| li 3 `r0.0.1.2` | 16 | 551 | 1408 | 117 |
| numeral cell `r0.0.1.0.0` (row 1) | 16 | 333 | 40 | 23.09 |
| numeral overlay `…0.1` | 16 | 333 | 16.81 | 23.09 |
| text cell `r0.0.1.0.1` | 80 | 333 | 1236 | 55.39 |
| h3 `…1.0` | 80 | 333 | 1236 | 24.30 |
| p `…1.1` | 80 | 365.30 | 576 | 23.09 |
| graphic cell/box/svg (row 1) | 1340 | 333 | 84 | 84 |
| graphic box row 2 / row 3 | 1340 | 450 / 567 | 84 | 84 |
| hairlines (1px) | y = 316 (ol top), 433, 550, 667 (li bottoms) | | | |

**1024 × 900:** identical y's and heights to 1440; x/w change: wrapper 16/992, ol 16/992, li 16/992, text cell 80 / w 820, graphic box **x = 924** (84×84), p still 576 wide, h2 still 896×88.

**768 × 1024** (li 1 shown; li 2 at y 355.4, li 3 at y 531.8; each 744×176.39)

| Element | x | y | w | h |
|---|---|---|---|---|
| section | 0 | 0 | 768 | 788.17 |
| wrapper | 12 | 80 | 744 | 628.17 |
| h2 | 12 | 80 | 744 | 66 |
| ol | 12 | 178 | 744 | 530.17 |
| li 1 | 12 | 179 | 744 | 176.39 |
| numeral cell | 12 | 195 | 40 | 55.39 |
| text cell / h3 / p | 68 | 195 / 195 / 227.30 | 688 | 55.39 / 24.30 / 23.09 |
| graphic cell (spans 2 cols) | 12 | 266.4 | 744 | 72 |
| graphic box / svg | 12 | 266.4 | 72 | 72 |
| graphic box li 2 / li 3 | 12 | 442.8 / 619.2 | 72 | 72 |

**390 × 844** (li 1; li 2 at y 411.5, li 3 at y 611; each 366×199.48)

| Element | x | y | w | h |
|---|---|---|---|---|
| section | 0 | 0 | 390 | 890.45 |
| wrapper | 12 | 80 | 366 | 730.45 |
| h2 | 12 | 80 | 366 | 99 |
| ol | 12 | 211 | 366 | 599.45 |
| li 1 | 12 | 212 | 366 | 199.48 |
| numeral cell | 12 | 228 | 40 | 78.48 |
| text cell / h3 / p | 68 | 228 / 228 / 260.30 | 310 | 78.48 / 24.30 / 46.19 |
| graphic cell | 12 | 322.5 | 366 | 72 |
| graphic box / svg | 12 | 322.5 | 72 | 72 |
| graphic box li 2 / li 3 | 12 | 522 / 721.5 | 72 | 72 |

`p` wraps @390: "Model a target, design a binder, and watch it" / "fold on screen." · "BIOS hardware turns the best designs into real" / "vials, unattended." · "A validated candidate becomes a therapy. The" / "loop closes." (read from `shot-390-r0.png`; the stand-in font may break differently — check against the screenshot.)

#### Anti-patterns to avoid

- **Do not vertically centre the graphic** against the text at ≥800. Both are top-aligned at li.y+16 (`tablet:items-start`); the 84px graphic simply out-heights the 55px text block and sets the row height (117px). Do not hard-set the row height to 117 — it is `16 + max(text, graphic) + 16 + 1`.
- **Do not right-align the graphic <800.** It is left-aligned at the li's left edge on row 2 (x=12), under the numeral column, not under the text column (x=68) and not at the right.
- **Do not give the graphic column a fixed `84px` and forget the phone layout** — at <800 the cell is `col-span-2` on row 2 and the box is 72×72 (`max-w-[72px]`), sized by `w-full` against the full-width cell.
- **Do not reproduce the mount-time collapse.** With `next/dynamic(ssr:false)` and an empty container, the ≥800 `auto` track is 0px until the Lottie mounts (li 88px → 117px, section 762 → 848 @1440: an 85.8px CLS). In the clone render a same-size placeholder in the container until lottie-web takes over: `<svg viewBox="0 0 208 208" width="208" height="208" style="width:100%;height:100%" aria-hidden="true"/>` (verified in isolation: `auto` track + that svg ⇒ `40px 1236px 84px`, box 84×84, exactly like the mounted live page); then clear it (`container.replaceChildren()`) before `lottie.loadAnimation`. An explicit `tablet:grid-cols-[2.5rem_1fr_84px]` alone is **not** enough — the shrink-wrapped cell/box stays 0×0 without intrinsic content.
- **Do not make the number a single mono span with a different width.** The number column is a fixed `2.5rem` (40px) track; the text starts at x = 80 (≥800) / 68 (<800). Keep the 40px track even if the digits are collapsed to one span.
- **Do not use `vh`/fixed heights for the section.** Height is entirely content + padding (848 is a consequence, not an input). Do not add `min-h-screen`.
- **Do not start the Lottie on mount.** Autoplay only while the box intersects the viewport (`threshold:0`, no rootMargin, observe the `size-full` box, one observer per row); pause on leave **without** rewinding; never start under `prefers-reduced-motion: reduce` (stays on frame 0).
- **Do not use the wrapper's `max-w-[1440px]` as the content width** — with `lg:px-4` the content box is 1408 at 1440 (it only reaches 1440 at ≥1472px viewport; at 1920 the wrapper is 1440 centred, x=240).
- **Do not "fix" the padding to be monotonic** (12 → 32 → 16) or drop the `px-3 tablet:px-8 lg:px-4` triple.
- **Do not add hover/pointer styling or make rows links.** `cursor:auto`, no hover state exists.
- **Do not `<br>` the headline** unless the stand-in `font-heading` (Space Grotesk) breaks lines differently from the screenshots; the source relies on `text-wrap:balance` within `max-width:56rem` (≥800) / full width (<800): breaks listed in the Breakpoint table.

### Flags for merge

1. **`phone:` is NOT `max-width:799px` in the source — CONFLICT with `clone/src/app/globals.css` and `docs/specs/vision/spacing.md`.** The site's compiled stylesheet (`/_next/static/chunks/013e21c4b4e5cbda.css`) defines `@media (min-width:390px){ .phone\:… }` (31 rules, incl. `.phone\:py-20`), `@media (min-width:800px){ .tablet\:… }`, `@media (min-width:64rem){ .lg\:… }`; the only `(max-width:799px)` rules are custom `.ha-*` (how-it-works) selectors. Measured (JS off, so no layout noise): section padding is `64px 12px` (height 858.45) at 320/375/389 and `80px 12px` (890.45) from 390 up. So `py-16` **does** take effect (<390px) — `spacing.md`'s "base `py-16` never takes effect" is wrong for <390px. Impact: with the clone's current `phone` (max 799), widths 320–389 render 80px instead of 64px; 390/768/1024/1440 are unaffected. **Do not just switch the clone's `phone` to `min-width:390px`**: I compiled it with the clone's Tailwind — a custom variant is always emitted *after* the `tablet:`/`lg:` blocks whatever order it is declared in, so `phone:py-20` would then override `tablet:py-45` at ≥800 (desktop padding 180 → 80). Safe equivalent for this unit: `@custom-variant phone { @media (min-width: 390px) and (max-width: 799px) { @slot; } }` (identical to the source wherever the same property also has a `tablet:` class, as here; other units using `phone:` with no `tablet:` counterpart — e.g. `phone:mt-9`, `phone:-mx-4` — apply at *all* widths ≥390 in the source, so grep them before changing the shared variant). I did not touch `clone/`.
2. **Lottie is client-only (`next/dynamic`, `ssr:false`) — RECON claim of Lottie-in-hero is wrong; it is here** (as the unit brief says). The clone's player must be a `"use client"` component; hydrate-time empty container ⇒ the ≥800 layout collapses (see Anti-patterns) unless a same-size placeholder svg is rendered.
3. **Playback gating spec for the Components/builder agents** (measured above): IO `{root:null, threshold:0}` on the `size-full` box, one per row, sets `data-animation-active="true|false"` (string) and play/pause; pause keeps the frame; `prefers-reduced-motion: reduce` ⇒ never active (frame 0 static). Loop period, easing and per-frame details are owned by `components.md`.
4. **Typography/Colors dependency:** heights above (h2 88/66/99, p 23.09/46.19, h3 24.30, numeral 23.09) assume `text-headline-1` 30/33, `tablet:text-headline-1-lg` 40/44, `text-headline-3` 18/24.3, `text-body` 14/23.1 — these utilities and the `--dl-*` vars (`--dl-fg`, `--dl-fg-secondary`, `--dl-fg-muted`, `--dl-bg`, `--dl-border`) are not yet in `clone/src/app/globals.css` (per `typography.md`). Source h2/h3 render in twkEverett; the clone uses `font-heading` (Space Grotesk) so headline wrapping can differ from the screenshots (check the three line-break sets above at 1440/768/390).
5. **[UNVERIFIED]** Whether `tablet:` regime widths between 800–1023 look right beyond the sample points 800/900/1023 (all measured, consistent with the class math); no screenshot exists for them (only the four captured viewports have `shot-*.png`).
6. Not verified: any behaviour when the page is zoomed/resized live across breakpoints (lottie-web `resize()`); the svg uses `preserveAspectRatio="xMidYMid meet"` inside a square box so no reflow is needed.

---

# Typography

### Typography — Vision

> Unit `vision` = `<section>` = `main > *:nth-child(3)` (page y 1303–2151 @1440). Text inventory is small: one `h2`, three `h3`, three `p`, three mono numerals. **4 distinct text styles.** No links, no buttons, no tooltips, no eyebrow/label, no pointer or scroll-driven text behavior (measured, see Text Treatments).
>
> All values are live computed styles from the extraction data (`docs/qa/sections/vision/elements.<vw>.jsonl`), cross-checked with isolated Playwright runs (1440/1024/768/390, `window.innerWidth` asserted, `document.fonts.ready` awaited). Scratch scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-typography/`.
>
> Section wrapper (for context; layout agent owns it): `<section class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">` → `<div class="mx-auto w-full max-w-[1440px]">` → `h2` + `ol`.

#### Type Scale (exact computed values, 1440px)

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Headline `h2` (`r0.0.0`) | "The vision: from a design on…" | `max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` | 40px | 300 (renders the Regular 400 face — see Font Families) | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) = #c9d4e4 | twkEverett (`--bios-font-display`) |
| Row title `h3` ×3 (`r0.0.1.0.1.0` "Design", `r0.0.1.1.1.0` "Build", `r0.0.1.2.1.0` "Treat") | "Design" / "Build" / "Treat" | `text-headline-3 font-light text-[var(--dl-fg)]` | 18px | 300 (renders Regular 400 face) | 24.3px (1.35; box 24.2969px) | normal (0) | none | rgb(201, 212, 228) = #c9d4e4 | twkEverett |
| Row description `p` ×3 (`r0.0.1.0.1.1`, `r0.0.1.1.1.1`, `r0.0.1.2.1.1`) | "Model a target, design a binder…" / "BIOS hardware turns the best…" / "A validated candidate becomes a…" | `max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl` | 14px | 400 | 23.1px (1.65; box 23.0938px) | normal (0) | none | rgb(147, 154, 166) = #939aa6 | Geist (`--bios-font-sans`) |
| Row numeral `span` ×3, `aria-hidden="true"` (containers `r0.0.1.0.0`, `r0.0.1.1.0`, `r0.0.1.2.0`; hidden sizer `…0.0` = "01"/"02"/"03"; visible per-digit spans `…0.1.0`, `…0.1.1` = "0","1" / "0","2" / "0","3") | "01" / "02" / "03" | container: `relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]`; sizer: `invisible block select-none whitespace-nowrap`; overlay: `absolute left-0 top-0 whitespace-nowrap`; digit: `inline-block` | 14px | 400 | 23.1px (1.65; box 23.0938px) | normal (0) | none | rgb(147, 154, 166) = #939aa6 (`-webkit-text-fill-color` identical) | Red Hat Mono (`--bios-font-mono`) |

Other computed properties, identical on all four styles (verified in probe3): `text-align: start`, `text-decoration-line: none`, `text-shadow: none`, `text-indent: 0`, `word-spacing: 0`, `font-style: normal`, `hyphens: manual`, `word-break: normal`, `overflow-wrap: normal`, `text-overflow: clip`, `-webkit-line-clamp: none`, `background-clip: border-box`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `font-feature-settings: normal`, `font-variation-settings: normal`. `h2` additionally `text-wrap: balance`. Body inherits: `font-family: Geist…`, `font-size:16px`, `line-height:24px`, `color: rgb(201, 212, 228)`, `-webkit-font-smoothing: antialiased` (from `antialiased` on `<html>`).

Box sizes at 1440 (cross-check for the builder): `h2` 896×88 at x=16; `h3` 1236×24.3; `p` 576×23.09; numeral container 40×23.09 with the two digit spans each 8.40625px wide (Red Hat Mono advance = 0.6em) → glyphs occupy x=16…32.8 of the 40px column.

#### Font Families

- **twkEverett** (→ clone `font-heading` = Space Grotesk stand-in): `h2` (r0.0.0) and all three `h3` (r0.0.1.{0,1,2}.1.0). Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (= `--bios-font-display`). Applied by the site's base rule `h1,h2,h3{font-family:var(--font-display)}` (compiled stylesheet `013e21c4b4e5cbda.css`) — **no `font-*` family class is on these elements**. In the clone give them `font-heading` explicitly.
- **Geist** (`font-sans`, default body face): the three `p` descriptions. Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. No family class on the `p` — inherited from `body`.
- **Red Hat Mono** (`font-mono`): the row numerals only. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`.
- **Face facts (verified, `_fonts.json` + `document.fonts`)**: twkEverett ships **only Regular 400 loaded** (`TWKEverett_Regular-s.p.76f6cc7e.otf`; a 700 face is declared but never loaded here — `document.fonts.check('700 40px twkEverett')` = false). The headings request `font-weight: 300`, there is no 300 face, so the browser uses the **400 face**; `measureText` of the same string is byte-identical at `300 40px twkEverett` and `400 40px twkEverett` (680.7598px) and different at 700 (710.32px). No synthetic bolding/lightening. Geist is the variable 100–900 latin subset (`caa3a2e1cccd8315-s.p.3b6cae6d.woff2`); Red Hat Mono is the variable 300–700 latin subset (`f83ae72729216bf9-s.p.85b4f8e7.woff2`).
- **Source fallback metrics** (`@font-face`): `Geist Fallback` = local Arial, size-adjust 104.76%, ascent 95.94%, descent 28.16%; `Red Hat Mono Fallback` = local Arial, size-adjust 134.59%, ascent 75.64%, descent 22.66%; `twkEverett Fallback` = local Arial, size-adjust 109.91%, ascent 91.9%, descent 19.2%. (next/font in the clone generates its own equivalents — nothing to hand-port.)
- **Stand-in check (Space Grotesk, `font-heading font-light`, weight 300)**: rendered the h2 text at 40px/44px/-0.8px in an 896px `text-wrap:balance` box and at 30px/33px/-0.6px in 744px and 366px boxes → line breaks identical to the source at every width (2 / 2 / 3 lines; exact breaks below) and same box heights (88 / 66 / 99). Weight 300 looks closest to the source's Regular; weight 400 looks visibly heavier. Keep `font-light` with the stand-in.
- `font-variant-numeric`: `tabular-nums` on the numeral container (`font-variant-numeric: tabular-nums`) — visually inert in a monospace face but present in the class list; port it verbatim. No `font-feature-settings`, `font-variation-settings`, `font-optical-sizing` overrides anywhere in the unit.

#### CSS Variables / tokens

Utilities used by this unit and their resolved definitions (from the site's compiled stylesheet `_next/static/chunks/013e21c4b4e5cbda.css`; **these are not in `docs/qa/sections/vision/custom-css.css` and are not yet defined in `clone/src/app/globals.css`**):

| Utility | Definition | Resolved |
|---|---|---|
| `text-headline-1` | `font-size:1.875rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)` | 30px / 33px / -0.6px |
| `tablet:text-headline-1-lg` (only exists as `tablet:` variant in source) | `font-size:2.5rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)` | 40px / 44px / -0.8px |
| `text-headline-3` | `font-size:1.125rem; line-height:var(--tw-leading,1.35)` | 18px / 24.3px / normal |
| `text-body` | `font-size:.875rem; line-height:var(--tw-leading,1.65)` | 14px / 23.1px / normal |
| `text-balance` | `text-wrap:balance` | — |
| `font-light` | `font-weight:var(--font-weight-light)` (300) | 300 |
| `tabular-nums` | `font-variant-numeric: tabular-nums` | — |
| `tablet:max-w-4xl` / `tablet:max-w-xl` | `--container-4xl: 56rem` / `--container-xl: 36rem` | 896px / 576px |

Drop-in for the clone (Tailwind v4; place once in `globals.css`, shared with the other sections that already use these names — see `docs/specs/how-it-works/typography.md`):

```css
@utility text-headline-1    { font-size: 1.875rem; line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;   line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-3    { font-size: 1.125rem; line-height: var(--tw-leading, 1.35); }
@utility text-body          { font-size: 0.875rem; line-height: var(--tw-leading, 1.65); }
```

If those utilities are not added, the explicit equivalents (same as the built how-it-works section uses): h2 `text-[30px] leading-[33px] tracking-[-0.6px] tablet:text-[40px] tablet:leading-[44px] tablet:tracking-[-0.8px]`; h3 `text-[18px] leading-[24.3px]`; p/numeral `text-[14px] leading-[23.1px]`.

Color variables the text uses (dark theme, the only one the live page renders; from `styles.json` `css_custom_properties` and the site stylesheet):
- `--dl-fg` = `var(--bios-color-fg)` = `#c9d4e4` (rgb(201, 212, 228)) → h2, h3. Clone equivalent `text-bios-fg`.
- `--dl-fg-secondary` = `var(--bios-color-muted)` = `#939aa6` (rgb(147, 154, 166)) → p. Clone equivalent `text-bios-muted`.
- `--dl-fg-muted` = `var(--bios-color-muted)` = `#939aa6` → numerals. Clone equivalent `text-bios-muted`.
- `--dl-border` = `#c9d4e414` (used by `border-t`/`border-b`, not text); `--dl-bg` = `#050608` (graphic tile bg). `text-[var(--dl-*)]` in the source class strings only resolves in the clone if these `--dl-*` custom properties are defined on `:root`; otherwise substitute the `text-bios-*` utilities above (same values).
- Source `--bios-font-display` / `-sans` / `-mono` stacks as listed in Font Families; clone maps them to `font-heading` / `font-sans` / `font-mono`.
- No `--label-*` / `text-label-mono` in this unit (that utility, 11px/14.3px/0.14em, is used by the how-it-works step numbers, **not** here — the vision numerals are 14px `text-body`, untracked).

#### Responsive Type Changes

Only the h2 changes size. The switch is at the `tablet:` breakpoint (min-width 800px), so **768 uses the small (phone) scale**; 1024 uses the large one (no separate `lg:` type step).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| `h2` font-size / line-height / letter-spacing | 40px / 44px / -0.8px | 40px / 44px / -0.8px | 30px / 33px / -0.6px | 30px / 33px / -0.6px |
| `h2` cause | `text-headline-1` → `tablet:text-headline-1-lg` | same | base `text-headline-1` | base `text-headline-1` |
| `h2` max-width / box | `tablet:max-w-4xl` → 896×88 | 896×88 | `max-w-none` → 744×66 | `max-w-none` → 366×99 |
| `h2` lines (balanced) | 2: "The vision: from a design on" / "screen to a vial in your hand." | 2: same break | 2: same break | 3: "The vision: from a" / "design on screen to" / "a vial in your hand." |
| `h3` (Design/Build/Treat) | 18px / 24.3px / normal, box 1236 wide | same, 820 wide | same, 688 wide | same, 310 wide |
| `p` size / line-height | 14px / 23.1px | 14px / 23.1px | 14px / 23.1px | 14px / 23.1px |
| `p` max-width / box / lines | `tablet:max-w-xl` → 576×23.09, 1 line | 576×23.09, 1 line | `max-w-none` → 688×23.09, 1 line | `max-w-none` → 310×46.19, **2 lines**: "Model a target, design a binder, and watch it" / "fold on screen." · "BIOS hardware turns the best designs into real" / "vials, unattended." · "A validated candidate becomes a therapy. The" / "loop closes." |
| Numeral | 14px / 23.1px, 40px column | same | same (numeral box stretches to row height 55.39 but glyphs stay top-aligned) | same (box 78.48 tall, glyphs top-aligned) |

Type contribution to the 390 height growth (848 → 890): `h2` is 3 lines (99px vs 88px at 1440) and every `p` wraps to 2 lines (46.19px vs 23.09px) — text column height = 24.3 + 8 (`gap-2`) + 46.19 = 78.48px vs 55.39px. (The rest of the growth, i.e. graphic moving below the text at <800px, is layout-dimension territory.)

Per-row line-break check for `h3`/`p` at 768: all single-line (688px column). At 1024/1440 the `p` is capped at 576px yet still single-line (longest line "BIOS hardware turns the best designs into real vials, unattended." fits).

#### Text Treatments

- `text-transform: none` everywhere; no uppercase/eyebrow/label treatment in this unit.
- `text-wrap: balance` on the `h2` only (`text-balance`). Heading max-width is `max-w-none` below 800px and `56rem` (896px) from 800px up; body `p` max-width is `36rem` (576px) from 800px up.
- Negative tracking on the h2 only (-0.02em → -0.8px @40px, -0.6px @30px). `h3`, `p`, numerals: `letter-spacing: normal`.
- Tabular numerals: `tabular-nums` on the mono numerals (inert in a monospace face).
- No gradient text, no `text-shadow`, no `text-decoration`, no truncation/line-clamp/ellipsis, no blinking cursor, no `text-indent`, no drop caps, no hyphenation.
- **Numeral construction (typography-relevant).** Each numeral is `aria-hidden` and built as: outer `span.relative.inline-block…` (blockified to `display:block` because it is a grid item, `grid-cols-[2.5rem_…]` → 40px wide) containing (1) an `invisible block select-none` span holding "01"/"02"/"03" purely to size the box (`visibility:hidden`), and (2) an `absolute left-0 top-0` span (16.8125px wide) holding one `inline-block` span **per digit** ("0" then "1"). This is the scaffold of a rolling/odometer-style digit component, but **at rest and under interaction it is completely static**: sampled 189 rAF frames while scrolling the section into view and hovering all three rows — `opacity: 1`, `transform: none`, `color: rgb(147, 154, 166)` on every digit, zero Web Animations (`getAnimations().length === 0`), `transition` only the default. Pixel-identical clone: a single `<span aria-hidden="true" class="font-mono text-body tabular-nums text-[var(--dl-fg-muted)]">01</span>` (text left-aligned at the column's left edge; the 40px column width comes from the grid track, not from the glyphs).
- **No reveal/entrance animation on any text** (h2, h3, p, numerals): with the section off-screen (root top at y=1303 in a 900px viewport) all text is already `opacity: 1; transform: none; filter: none; visibility: visible` and stays so on scroll-in. **No hover state** on text or rows (`hover.json` = `[]`; computed `cursor: auto` on `li`/`h2`/`h3`; no `hover:`/`group` classes in the unit).
- `-webkit-font-smoothing: antialiased` applies (from `html.antialiased`; the clone's `layout.tsx` already sets `antialiased`).

#### Verbatim text inventory

DOM order; every string in the unit. No `sr-only` text, no `alt`, no `title=`, no tooltips, no `<title>`/`<text>` inside the three Lottie SVGs (`svgs/0.svg`–`2.svg`, grep-verified).

| # | Path | Element | Text / attribute (verbatim) |
|---|---|---|---|
| 1 | `r0.0.0` | `h2` | The vision: from a design on screen to a vial in your hand. |
| 2 | `r0.0.1.0.0` | numeral container | (`aria-hidden="true"`) |
| 2a | `r0.0.1.0.0.0` | hidden sizer (`invisible`, `visibility:hidden`) | 01 |
| 2b | `r0.0.1.0.0.1.0` / `r0.0.1.0.0.1.1` | visible digit spans | 0 / 1 (renders "01") |
| 3 | `r0.0.1.0.1.0` | `h3` | Design |
| 4 | `r0.0.1.0.1.1` | `p` | Model a target, design a binder, and watch it fold on screen. |
| 5 | `r0.0.1.0.2.0.0.0` | Lottie container `div` | `aria-label="Design"` (no `role`) |
| 6 | `r0.0.1.1.0.0` | hidden sizer | 02 |
| 6b | `r0.0.1.1.0.1.0` / `.1.1` | visible digit spans | 0 / 2 (renders "02"); container `r0.0.1.1.0` is `aria-hidden="true"` |
| 7 | `r0.0.1.1.1.0` | `h3` | Build |
| 8 | `r0.0.1.1.1.1` | `p` | BIOS hardware turns the best designs into real vials, unattended. |
| 9 | `r0.0.1.1.2.0.0.0` | Lottie container `div` | `aria-label="Build"` |
| 10 | `r0.0.1.2.0.0` | hidden sizer | 03 |
| 10b | `r0.0.1.2.0.1.0` / `.1.1` | visible digit spans | 0 / 3 (renders "03"); container `r0.0.1.2.0` is `aria-hidden="true"` |
| 11 | `r0.0.1.2.1.0` | `h3` | Treat |
| 12 | `r0.0.1.2.1.1` | `p` | A validated candidate becomes a therapy. The loop closes. |
| 13 | `r0.0.1.2.2.0.0.0` | Lottie container `div` | `aria-label="Treat"` |

`content.txt` (`innerText`) reads: `The vision: from a design on screen to a vial in your hand.` / `01` / `Design` / `Model a target, design a binder, and watch it fold on screen.` / `02` / `Build` / `BIOS hardware turns the best designs into real vials, unattended.` / `03` / `Treat` / `A validated candidate becomes a therapy. The loop closes.` (the hidden sizer is excluded from `innerText`, so each numeral appears once).

Semantics to keep: `ol > li` (Tailwind preflight removes markers), `h2` → `h3` heading order, numerals `aria-hidden`, Lottie wrapper `div aria-label="<Design|Build|Treat>"`.

### Flags for merge

1. **Undefined utilities in the clone.** Source class strings use `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body` and `text-[var(--dl-fg|--dl-fg-secondary|--dl-fg-muted)]`. None of these exist in `clone/src/app/globals.css` (the built sections used explicit arbitrary values). Either add the four `@utility` blocks above **once** in globals.css (and define `--dl-fg: #c9d4e4; --dl-fg-secondary: #939aa6; --dl-fg-muted: #939aa6; --dl-border: #c9d4e414; --dl-bg: #050608` on `:root`), or the builder must substitute the explicit `text-[..px] leading-[..px] tracking-[..px]` and `text-bios-fg`/`text-bios-muted` equivalents given above. Colors/Layout agents should not redefine them differently. I did not touch `clone/`.
2. **twkEverett weight 300 → Regular 400.** Only the 400 face exists/loads; the headings' `font-light` renders the Regular face. With the Space Grotesk stand-in, keep `font-heading font-light` (300) — measured/visually closest, and reproduces the source's line breaks and box heights at all four widths. Do not "fix" it to 400.
3. **768 is on the phone type scale** (tablet breakpoint is min-width 800px): h2 30/33/-0.6 at 768 and 390, 40/44/-0.8 at 1024 and 1440. The h2 is 3 lines at 390 only; every `p` wraps to 2 lines at 390 only.
4. **Numeral digit-splitting is dead scaffolding** — static in every state I could trigger (scroll-in, hover on each row). Safe to render as plain "01/02/03". If the builder wants to keep the structure, copy the three-span construction verbatim (sizer + absolute overlay + per-digit inline-blocks).
5. **Not verified / out of my scope:** the `data-animation-active` attribute on each graphic wrapper was `"false"` in the extraction snapshot and `"true"` for all three rows after scrolling the section into view (seen in probe2) — the Components agent should treat it as an in-view play gate for the Lottie animations; text has no such gate. `h2 text-balance` line breaks were verified in Chromium only.
6. No conflicts found with `docs/RECON.md` for this unit's text (the RECON Lottie-attribution error noted in the unit brief is not a typography matter). Also note `docs/specs/how-it-works/typography.md` claims `text-label-mono` etc.; those are not used here.

---

# Colors

### Colors — Vision

Source: `docs/qa/sections/vision/` (`elements.1440.jsonl`, `dom.html`, `svgs/0-2.svg`, `shot-*.png`, empty `hover.json` / `anims.json` / `custom-css.css`), `docs/qa/styles.json`, plus four isolated-Playwright probes against https://ai.bio.xyz/ (scripts and outputs in `scratchpad/vision-colors/`; every run asserted `window.innerWidth`):

- `sample.mjs`: sampled all three live Lottie SVGs every 100 ms for 9.5 s at 1440 (90 frames) and read each layer's `opacity`, `transform`, `stroke`, `stroke-opacity` and `stroke-width`.
- `probe.mjs`: read computed colors, borders, effects, pseudo-elements, `--dl-*` values and `<html data-theme>` at 1440 (with `colorScheme` dark and light), 1024, 768 and 390.
- `hover.mjs`: hovered `li`, `h3`, `p`, `svg` and `h2`, diffing 10 color and effect properties on every element.
- `verify.mjs`: loaded the Lottie JSON extracted from the JS chunk into lottie-web 5.12.2 (cdnjs, `renderer:'svg'`) and re-applied the site's own recolor step (see "Canvas / SVG / Lottie colors"). Stroke colors matched the live DOM exactly, and every opacity keyframe matched the live min/max.

The Lottie JSON came from the site's JS chunk `_next/static/chunks/0199cf37cff15407.js`, modules `92167` (`fold`), `88767` (`chain`) and `13155` (`body`). The recolor and theme code is in chunk `94bf4344c74907c3.js`.

#### Palette

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page background (body) | `rgb(5, 6, 8)` = `#050608` | `bg-bios-ink` (`--color-bios-ink`); also `--background` | `<body>`. `html`, `main` and the section itself are `rgba(0,0,0,0)` (transparent), so this shows through. |
| Graphic-tile background | `rgb(5, 6, 8)` = `#050608` (`var(--dl-bg)`) | `bg-bios-ink`, but the source class is `bg-[var(--dl-bg)]` and needs `--dl-bg` (**NEW** custom property, see CSS Custom Properties) | `r0.0.1.{0,1,2}.2.0` (the 84 px / 72 px rounded tile). Same color as the page, so the tile is invisible except for the 8 px corner clip. |
| Heading / row-title text | `rgb(201, 212, 228)` = `#c9d4e4` (`var(--dl-fg)`) | `text-bios-fg` (`--color-bios-fg`); `--foreground` | `r0.0.0` (h2 "The vision: …"), `r0.0.1.{0,1,2}.1.0` (h3 Design / Build / Treat). `-webkit-text-fill-color` is not set to anything else here, so there is no gradient text. |
| Body-copy text | `rgb(147, 154, 166)` = `#939aa6` (`var(--dl-fg-secondary)`) | `text-bios-muted` (`--color-bios-muted`) | `r0.0.1.{0,1,2}.1.1` (the `<p>` under each title). `-webkit-text-fill-color` is also `rgb(147,154,166)`. |
| Index label "01" / "02" / "03" | `rgb(147, 154, 166)` = `#939aa6` (`var(--dl-fg-muted)`) | `text-bios-muted` | `r0.0.1.{0,1,2}.0`, `.0.0` (invisible spacer) and `.0.1.{0,1}` (the two glyph spans). Same value as body copy, but a different variable (`--dl-fg-muted`). |
| Row divider lines | `rgba(201, 212, 228, 0.08)` = `#c9d4e414` (`var(--dl-border)`; alpha is really 20/255 = 0.0784, and Chrome serialises it as 0.08) | `border-bios-border-subtle` (`--color-bios-border-subtle: #c9d4e414`, exact match) | `r0.0.1` `border-top`; `r0.0.1.{0,1,2}` `border-bottom`. Rendered pixel on `#050608` is `rgb(20, 22, 25)`, read from `shot-1440-r0.png` at y=316 and y=433. |
| Lottie stroke: white (default layer color) | `rgb(255, 255, 255)` = `#ffffff` (opacity animated, see below) | Tailwind stock `white` (`--color-white`, `text-white` etc.). No BIOS token. Best kept as a constant in the Lottie component. | Layers `dot-b`, `target`, `wave-low`, `ripple-a/b/c` (unmapped layer names) |
| Lottie stroke: green | `rgb(142, 220, 135)` = `#8edc87` | `text-bios-green` (`--color-bios-green`), exact match | Layers `strand` (Design), `core` (Treat) |
| Lottie stroke: blue | `rgb(66, 168, 212)` = `#42a8d4` | `text-bios-blue` (`--color-bios-blue`), exact match | Layers `dot-a` (Design), `wave-mid` (Build) |
| Lottie stroke: yellow | `rgb(222, 222, 56)` = `#dede38` | **NEW**. Source variable `--pl-yellow` (`#dede38`, defined on the pipeline section) and the hard-coded JS constant `f.yellow`. Not in globals.css. | Layer `wave-top` (Build) |
| Lottie stroke: pink / red tick | `rgb(217, 115, 150)` = `#d97396` | **NEW**. No CSS variable exists for it anywhere in `styles.json`; it is only the JS constant `f.pink: "#D97396"`. | Layer `needle` (Treat), the small tick above the rings |

Also in the source's JS palette but unused in the dark vision graphics: `lime #D3DC4C`, `greenBright #8FD63C` (= `--color-bios-green-bright`). Skip them.

The section has no accent, hover, error or selected colors. Every non-graphic color is one of the four neutral values above.

#### Backgrounds

- Section `r0` (`main > *:nth-child(3)`) is transparent: `background-color: rgba(0,0,0,0)`, `background-image: none`. `main` is also transparent with `background-image: none`.
- The visible background is the page `body` at `#050608` (`bodyImg: none`).
- There is no gradient, mesh, noise, image, `url()` asset or blend mode in this unit. Nothing is needed in `clone/public/`.
- Layer stack, bottom to top:
  1. `body` background `#050608`
  2. section (transparent), `ol`, `li` (all transparent, `backgroundColor: rgba(0,0,0,0)`)
  3. tile `div` `bg-[var(--dl-bg)]` = `#050608`, `rounded-md` (8 px), `overflow-hidden`. It clips the SVG to a rounded square.
  4. lottie-web `<svg viewBox="0 0 208 208">`, stroke-only paths (no fills) painted in DOM order (see Lottie section).
- `--radius-md` in the clone resolves to `0.5rem` = 8 px, so `rounded-md` matches the source's computed `borderRadius: 8px`.
- Sanity check on the screenshot: the pixel at (700, 100) is `(5, 6, 8)`, and the tile corner pixels are also `(5, 6, 8)`.

#### Borders, Shadows, Effects

| Element (path) | Property | Value |
|---|---|---|
| `ol` (`r0.0.1`), class `mt-8 border-t border-[var(--dl-border)] tablet:mt-12` | `border-top` | `1px solid rgba(201, 212, 228, 0.08)` |
| each `li` (`r0.0.1.{0,1,2}`), class `… border-b border-[var(--dl-border)] …` | `border-bottom` | `1px solid rgba(201, 212, 228, 0.08)` |
| tile (`r0.0.1.N.2.0`) | border | none (`borderTopWidth: 0px`) |
| tile | `border-radius` | `8px` (`rounded-md`) |
| everything | `box-shadow`, `text-shadow`, `filter`, `backdrop-filter`, `mix-blend-mode`, `outline` | all `none` / `normal`. `outline` is `rgb(201,212,228) none 3px`, style none, so it never paints. |
| everything | `::before` / `::after` | none. A scan of all descendants including svg internals found zero pseudo-elements with content. |
| any element | `opacity` | 1. The only sub-1 alpha values are the Lottie layer opacities listed below. |

The divider is a 1 px line at 8 % alpha of `#c9d4e4`. The row list has no card fill, hover fill or shadow.

**Effective Lottie stroke thickness.** The paths use `stroke-width="2"` in a 208-unit viewBox. That is 2 × 84/208 = 0.808 px in the 84 px tile (1440 and 1024) and 2 × 72/208 = 0.692 px in the 72 px tile (768 and 390). This is why the lines look thin and dim. Do not "fix" it by widening strokes.

#### Interactive state colors

- `hover.json` is `[]`: extraction found no interactive elements. There are no `a`, `button` or `[tabindex]` elements inside the unit (focusable count 0 at all 5 probe configs), so there are no focus, active or selected states.
- I hovered `li:nth-child(1)`, `li:nth-child(2) h3`, `li:nth-child(3) svg`, `li:nth-child(1) p` and `h2` at 1440 and diffed `color`, `backgroundColor`, `borderTop/BottomColor`, `opacity`, `filter`, `boxShadow`, `transform`, `textDecorationLine` and `cursor` on every descendant. Result: **no change on any hover, and `cursor: auto`**.
- Transitions: computed `transition-property: all` with `transition-duration: 0s` on every element. Nothing animates via CSS, so there is no easing to port.
- No reveal-on-scroll fade. Before scrolling, `h2` and all `li` were already `opacity: 1` with `transform: none`.
- The only non-Lottie motion is the "01/02/03" text scramble (component `o`, `playOnReveal`, `startDelay: 90*i` ms). It swaps glyphs but never changes their color. Every glyph span stays `rgb(147, 154, 166)`. It is not a color effect, and Typography or Components document its timing.
- The Lottie animations are paused or played by the `data-animation-active` attribute on the wrapper. It goes `"false"` to `"true"` when the section is in view (observed at 1440). This affects motion only, not color.

#### Canvas / SVG / Lottie colors

There is no `<canvas>`. The three tile graphics are lottie-web SVG-renderer output, so every stroke is `fill-opacity="0"` (no fill), `stroke-linecap="round"`, `stroke-linejoin="round"`, `stroke-width="2"`, `stroke-opacity="1"`.

**Key finding: the Lottie JSON has no colors.** In the extracted JSON every stroke is `c:{a:0,k:[1,1,1,1]}` (white). The site's component recolors a `structuredClone` of the JSON before handing it to the player. Every `st` (stroke) node inside a layer takes that layer's color, chosen by layer name:

```
theme = "dark"            // always dark on the live site, see Dark/light section
base  = { dark: "#ffffff", light: "#0a0a0a" }
dark  = { green:"#8EDC87", blue:"#42A8D4", pink:"#D97396", yellow:"#DEDE38",
          lime:"#D3DC4C", greenBright:"#8FD63C" }
light = { green:"#4a9a38", greenBright:"#58a828", blue:"#2a7fa8", pink:"#b04568",
          yellow:"#6b6b14", lime:"#7a8420" }
layerColor = { strand:"green", "dot-a":"blue", "wave-mid":"blue",
               "wave-top":"yellow", needle:"pink", core:"green" }
for each layer L in animationData.layers:
   hex = layerColor[L.nm] ? dark[layerColor[L.nm]] : base[theme]
   set every shape node with ty === "st" (recursively through .shapes / .it) to c = {a:0, k:[r/255, g/255, b/255, 1]}
```

If the extracted `docs/qa/assets/vision/*.json` are loaded raw, all three graphics render all-white. The clone must include this recolor step.

lottie-web writes each layer as a `<g opacity="…">` (the layer's `ks.o`) containing `<path stroke="rgb(r,g,b)">`. Numbers below are the layer `opacity` attribute, sampled live and cross-checked against the JSON keyframes. All three animations are 208×208, 60 fps, in-point 0, out-point 240, so one loop is 240 frames = 4.0 s. The shape types used are `gr`, `sh`, `el`, `st`, `tr` and `tm` (trim path). There are no fills (`fl`) and no gradients (`gf` / `gs`), so no gradient stops exist anywhere in this unit.

Layers are listed in **DOM (paint) order, bottom to top**. This is the reverse of the JSON order, because lottie-web renders the first layer on top.

**Tile 1, Design (`fold`, svg 0, `r0.0.1.0.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `target` (two white arcs forming a circle) | `rgb(255,255,255)` | Animated 30 → 85 → 85 → 30 (%): keyframes t=0 (30), t=100 (85), t=140 (85), t=240 (30). Easing between keyframes: cubic-bezier(0.55, 0, 0.45, 1), i.e. `o:{x:[.55],y:[0]}`, `i:{x:[.45],y:[1]}`. Live min/max was 0.30 / 0.85. |
| 2 | `strand` (the wave) | `rgb(142,220,135)` = `#8edc87` | 1 |
| 3 | `dot-b` (small circle) | `rgb(255,255,255)` | 1 |
| 4 | `dot-a` (small circle) | `rgb(66,168,212)` = `#42a8d4` | 1 |

**Tile 2, Build (`chain`, svg 1, `r0.0.1.1.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `wave-low` | `rgb(255,255,255)` | 1 |
| 2 | `wave-mid` | `rgb(66,168,212)` = `#42a8d4` | 1 |
| 3 | `wave-top` | `rgb(222,222,56)` = `#dede38` | 1 |

No opacity animation. Motion is scale-y only (`ks.s`), which is Components' territory.

**Tile 3, Treat (`body`, svg 2, `r0.0.1.2.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `ripple-c` | `rgb(255,255,255)` | Piecewise-linear (`i:{x:[1],y:[1]}`, `o:{x:[0],y:[0]}`): t0 16.18% → t40 0 → t40 (jump) 75 → t160 0 → t160 (jump) 75 → t240 16.18. Range 0 to 0.75. |
| 2 | `ripple-b` | `rgb(255,255,255)` | t0 45.59% → t80 0 → t80 (jump) 75 → t200 0 → t200 (jump) 75 → t240 45.59. Range 0 to 0.75. |
| 3 | `ripple-a` | `rgb(255,255,255)` | t0 75% → t120 0 → t120 (jump) 75 → t240 75 (hold). Range 0 to 0.75. |
| 4 | `core` (r=6 circle) | `rgb(142,220,135)` = `#8edc87` | 1 |
| 5 | `needle` (short tick, top) | `rgb(217,115,150)` = `#d97396` | 1 |

Ripple scale runs 12 % → 100 % with the same timing and is not a color property. Each ripple's alpha falls in step with it.

**Poster frame (frame 0), computed from the JSON via `verify.mjs`, not sampled live.**

| Tile | Layer opacity at frame 0 |
|---|---|
| Design | `target` 0.30, others 1 |
| Build | all 1 |
| Treat | `ripple-c` 0.1618, `ripple-b` 0.4559, `ripple-a` 0.75, others 1 |

This is the state before the section is first in view (autoplay is off).

**About `docs/qa/sections/vision/svgs/*.svg`.** They are mid-loop snapshots frozen when the section scrolled out of view. For example, `target` is at 0.3118 and the Treat ripples are at 0.109 / 0.382 / 0.669. Do not copy them as static art; they are not the poster frame.

**Verification.** Live sampling covered 90 frames per SVG. `stroke` and `stroke-width` never changed. Only the opacity and transform values listed above varied. The lottie-web rebuild reproduced the live stroke strings and the opacity extremes: Design 0.30 / 0.85; Treat 0.0040 / 0.7427, 0 / 0.7375 and 0.0125 / 0.75 across the three ripple layers.

#### CSS Custom Properties

Every custom property the unit reads is a `--dl-*` token. `--dl-*` is the tokens' own namespace; `styles.json` contains exactly these five. All are defined at `:root` with the same value on the section (`getPropertyValue`).

| Name | Resolved value | Used by (verbatim class) | Registered in `clone/src/app/globals.css`? |
|---|---|---|---|
| `--dl-fg` | `#c9d4e4` | `text-[var(--dl-fg)]` (h2, h3) | **No** |
| `--dl-fg-secondary` | `#939aa6` | `text-[var(--dl-fg-secondary)]` (p) | **No** |
| `--dl-fg-muted` | `#939aa6` | `text-[var(--dl-fg-muted)]` (index label) | **No** |
| `--dl-border` | `#c9d4e414` | `border-[var(--dl-border)]` (ol, li) | **No** |
| `--dl-bg` | `#050608` | `bg-[var(--dl-bg)]` (tile) | **No** |

The clone's Tailwind (v4.3.3, compiled locally with `@tailwindcss/node`) emits the right CSS for the source classes as written: `border-[var(--dl-border)]` becomes `border-color: var(--dl-border)`, `text-[var(--dl-fg)]` becomes `color: var(--dl-fg)`, and `bg-[var(--dl-bg)]` becomes `background-color: var(--dl-bg)`. So the class strings port verbatim, provided these five plain custom properties exist. Add them as plain `:root` custom properties (not `@theme` entries), following the `--de-*` precedent in `globals.css`:

```css
:root {
  --dl-bg: #050608;
  --dl-fg: #c9d4e4;
  --dl-fg-secondary: #939aa6;
  --dl-fg-muted: #939aa6;
  --dl-border: #c9d4e414;
}
```

Each equals an existing token (`--color-bios-ink`, `-fg`, `-muted`, `-muted`, `-border-subtle`). The builder may instead write `var(--color-bios-ink)` etc. as the values. The resolved colors are identical either way.

The Lottie colors (`#dede38`, `#d97396`, and the white/green/blue values above) come from JS constants, not CSS variables. Put them in a `const` map in the Lottie component rather than in CSS.

#### Dark/light, transparency, blur

- The site is permanently dark. The served HTML has `<html lang="en" data-theme="dark" …>` hard-coded. It was confirmed with `curl`, and again live, with Playwright `colorScheme: "dark"` and `"light"`. Both gave the same `data-theme="dark"`, `color-scheme: dark`, the same computed colors, and the same `stroke` values.
- Nothing in this unit depends on `prefers-color-scheme` at render time.
- The Lottie component does contain an unused light branch. It reads `document.documentElement.dataset.theme`, then `localStorage["bios-theme"]`, then `prefers-color-scheme`, and starts with the state `"dark"`. In light mode it would use the `light` palette above and base stroke `#0a0a0a`. It is unreachable on the live site (no toggle, and `data-theme` is hard-coded), and I confirmed via `verify.mjs` that the JSON recolors to those values. The clone should hard-code the dark map and drop the theme detection.
- Transparency and blur: no `backdrop-filter`, `filter`, blur or `mix-blend-mode` anywhere in the unit (scanned every descendant at rest). The only translucent values are the 8 % divider and the animated Lottie layer opacities.

### Flags for merge

1. **Components / Lottie**: the extracted JSON is all white. Apply the layer-name recolor above, or the graphics will be monochrome. The JSON lives in `_next/static/chunks/0199cf37cff15407.js` (modules 92167 `fold`, 88767 `chain`, 13155 `body`) as JS object literals with unquoted keys. The player is `lottie-react`, dynamically imported with `ssr:false`, with `autoplay:false` and `loop: !reducedMotion`. It is played and paused by `data-animation-active`. Timing and control belong in the Components fragment.
2. **New colors needed**: `#dede38` (= `--pl-yellow`, which the pipeline unit probably also uses) and `#d97396`. Neither is in `globals.css`. Because they are JS constants in the source, a component-level map is enough.
3. **New CSS custom properties needed**: the five `--dl-*` above. Without them every `text-[var(--dl-…)]` and `border-[var(--dl-border)]` class in the ported markup resolves to nothing.
4. **Tile background equals page background** (`#050608` on `#050608`). Do not add a border or fill to the tile. Its only visible effect is the 8 px clip.
5. **Not verified**: the exact pre-scroll poster frame on the live page. I derived frame 0 from the JSON, and the live SVGs were not read before activation. Also, `--dl-*` light-mode overrides were not tested (`--bios-light-*` tokens exist in `styles.json`), which is irrelevant given the permanent dark theme.
6. **Layout / spacing**: at 390 and 768 the tile shrinks to 72 px (`max-w-[72px]`, no `tablet:` at under 800 px). At 390 it is left-aligned below the text and is not right-aligned. Colors are identical at all four viewports.

---

# Spacing

### Spacing — Vision

> Section: `main > *:nth-child(3)` ("The vision: from a design on screen to a vial in your hand."), root path `r0`.
> Sources: `docs/qa/sections/vision/elements.{1440,1024,768,390}.jsonl` (computed style + `rect`, `y` relative to the section top),
> plus an isolated-Playwright probe of the live site at 390/768/799/800/900/1023/1024/1440/1920 (scratch: `.../scratchpad/vision-spacing/probe*.mjs`).
> All px are **computed** values. Every class string below is verbatim from the data and ports over unchanged (`tablet:` >= 800px, `phone:` <= 799px, `lg:` >= 1024px; verified live at 799 vs 800 and 1023 vs 1024).
> The section element itself has **no background** (`rgba(0,0,0,0)`); page bg is `rgb(5, 6, 8)` = `--dl-bg` `#050608`.

#### Section container

Element `r0` — `<section class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">`

| Viewport | padding top/bottom | padding left/right | class that wins | section height |
|---|---|---|---|---|
| 1440 | **180px** | **16px** | `tablet:py-45`, `lg:px-4` | 848px |
| 1024 | **180px** | **16px** | `tablet:py-45`, `lg:px-4` | 848px |
| 768 | **80px** | **12px** | `phone:py-20`, `px-3` | 788.17px |
| 390 | **80px** | **12px** | `phone:py-20`, `px-3` | 890.45px |
| 800–1023 (not in the 4 captures; probed live at 800/900/1023) | 180px | **32px** | `tablet:py-45`, `tablet:px-8` | 848px |
| <=799 (probed at 799) | 80px | 12px | `phone:py-20`, `px-3` | — |

- The base `py-16` (64px) **never takes effect** at any width (overridden by `phone:py-20` below 800 and `tablet:py-45` at/above 800). Keep it anyway so the class string is verbatim.
- `py-45` = 45 x 4px = 180px (Tailwind v4 accepts any integer step; the clone's `globals.css` does not override `--spacing`, so the stock 0.25rem step applies).
- Inner wrapper `r0.0`: `<div class="mx-auto w-full max-w-[1440px]">` — no padding of its own. Rendered width = viewport − 2 x section px: 1408 @1440, 992 @1024, 744 @768, 366 @390; x = 16 / 16 / 12 / 12. The 1440 cap only binds above 1472px viewport width (probed 1920: wrapper 1440px wide, x=240; content stays 1440 and centred).
- Section height is fully derived: `pt + h2 + ol margin-top + ol + pb`. 1440: 180 + 88 + 48 + 352 + 180 = 848. 768: 80 + 66 + 32 + 530.17 + 80 = 788.17. 390: 80 + 99 + 32 + 599.45 + 80 = 890.45. Don't hardcode heights.

#### Component spacing

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 1440/1024: `180px 16px`; 768/390: `80px 12px` | 0 | — | `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ` |
| Inner wrapper (`r0.0`) | 0 | `0 auto` (centred) | — | `mx-auto w-full max-w-[1440px]` |
| H2 (`r0.0.0`) | 0 | 0 (spacing below comes from `ol` margin-top) | — | `max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` (max-width 896px at >=800, none below; height 88 @>=800 = 2 x 44 line-height, 66 @768 = 2 x 33, 99 @390 = 3 x 33) |
| List (`r0.0.1`, `<ol>`) | 0 | `margin-top` **48px** (>=800) / **32px** (<800); border-top 1px `rgba(201, 212, 228, 0.08)` (= `--dl-border` `#c9d4e414`) | — | `mt-8 border-t border-[var(--dl-border)] tablet:mt-12` |
| Row (`r0.0.1.{0,1,2}`, `<li>`) | `16px 0px 16px 0px` at all widths; border-bottom 1px same colour | 0 | >=800: `column-gap 24px`, `row-gap 0`; <800: `16px` both | `grid grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4 border-b border-[var(--dl-border)] py-4 tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0` |
| Number cell (`r0.0.1.N.0`, `<span>`, grid item, col 1, row 1) | 0 | 0 | — | `relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]` (blockified by grid: width = column = **40px**; height 23.09 at >=800, stretched to the text-column height <800 — 55.39 @768, 78.48 @390 — no visual effect) |
| Number ghost (`r0.0.1.N.0.0`) | 0 | 0 | — | `invisible block select-none whitespace-nowrap` (holds "01"/"02"/"03" so the cell has real height) |
| Number animated overlay (`r0.0.1.N.0.1`) | 0 | 0 | — | `absolute left-0 top-0 whitespace-nowrap` (pinned to x=0,y=0 of the cell; 16.81px wide = 2 digits) |
| Digit (`r0.0.1.N.0.1.{0,1}`) | 0 | 0 | — | `inline-block` (each 8.41px wide, 14px mono) |
| Text column (`r0.0.1.N.1`, `<div>`) | 0 | 0 | `row-gap 8px` (flex-col) | `row-start-1 flex min-w-0 flex-col gap-2` |
| Title (`r0.0.1.N.1.0`, `<h3>`) | 0 | 0 | — | `text-headline-3 font-light text-[var(--dl-fg)]` (18px / line-height 24.3px) |
| Description (`r0.0.1.N.1.1`, `<p>`) | 0 | 0 | — | `max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl` (14px / 23.1px; width 576px at >=800, none <800) |
| Graphic cell (`r0.0.1.N.2`, `<div>`) | 0 | 0 | — | `col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end` (>=800: col 3, row 1, right-aligned, 84px wide; <800: spans both columns on an auto-placed **row 2**, full row width, box left-aligned) |
| Graphic box (`r0.0.1.N.2.0`, `<div>`) | 0 | 0 | — | `aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:max-w-[84px]` (72x72 <800; 84x84 >=800; radius 8px; bg `rgb(5, 6, 8)`) |
| Lottie holder 1 (`r0.0.1.N.2.0.0`) | 0 | 0 | — | `size-full` (+ `data-animation-active="false"` in the static capture) |
| Lottie holder 2 (`r0.0.1.N.2.0.0.0`) | 0 | 0 | — | `size-full` (`aria-label="Design"`/`"Build"`/`"Treat"`) |
| Lottie svg (`r0.0.1.N.2.0.0.0.0`) | 0 | 0 | — | no class; attrs `viewBox="0 0 208 208" width="208" height="208" preserveAspectRatio="xMidYMid meet"`, inline `style="width: 100%; height: 100%; transform: translate3d(0px, 0px, 0px); content-visibility: visible;"` (lottie-web default output) |

No dividers other than the `<ol>` border-top and each `<li>` border-bottom (1px, `rgba(201, 212, 228, 0.08)`); no badges, buttons, tooltips or links (`hover.json` is `[]`).

Column tracks (computed `grid-template-columns`): 1440 `40px 1236px 84px`; 1024 `40px 820px 84px`; 800 `40px 564px 84px`; 768 `40px 688px` + rows `55.3906px 72px`; 390 `40px 310px` + rows `78.4844px 72px`.

#### Vertical rhythm

At 1440 (y relative to section top, from `rect`):

1. Section padding-top: 0 → **180** (`tablet:py-45`)
2. H2 block: 180 → 268 (88px, two 44px lines; text-balance)
3. H2 → list: 268 → 316 = **48px** — `margin-top` on the `<ol>` (`tablet:mt-12`), not a gap
4. `<ol>` border-top: 316 → 317 (1px)
5. Row 1 `li` 317 → 434 (117px): 16px padding-top → content starts 333 → row content 84px tall (set by the 84px graphic; the text column is only 55.39px) → 16px padding-bottom → 1px border-bottom at 433–434
   - inside the text column: `h3` 333 → 357.3 (24.3px) · **8px** (`gap-2`, flex column gap) · `p` 365.3 → 388.4 (23.1px) · then 28.6px of empty space under the text (text column is top-aligned, `tablet:items-start`, so it does not centre against the graphic)
   - the number "01" sits at y=333 (same top as the `h3`), 23.09px tall
   - graphic box 333 → 417
6. Row 2 `li` 434 → 551 (same anatomy; h3 450, p 482.3, graphic 450–534)
7. Row 3 `li` 551 → 668 (h3 567, p 599.3, graphic 567–651)
8. `<ol>` ends 668 (352px = 1 + 3 x 117) → section padding-bottom 668 → **848** (180px)

Row pitch = 117px (16 + 84 + 16 + 1). Visible gap from one description's bottom to the next row's title top = 61.6px (28.6 slack under the text + 16 + 1 + 16).

Below 800px each row stacks: `li` = 16 pad + text row + **16px row-gap** + 72px graphic row + 16 pad + 1 border.
- 768: h2 80 → 146 (66); `<ol>` at 178 (mt-8 = **32px**); row 1 179 → 355.39 (176.39px: text row 55.39, graphic 266.39 → 338.39); ol ends 708.17; +80 = 788.17.
- 390: h2 80 → 179 (99, three 33px lines); `<ol>` at 211 (**32px**); row 1 212 → 411.48 (199.48px: text row 78.48 because the `p` wraps to 2 lines (46.19px) — `h3` 24.3 + 8 + `p` 46.19 — graphic 322.48 → 394.48); ol ends 810.45; +80 = 890.45. This wrapping of the `p` (+23.1px per row, x3 = 69.3px) plus the third h2 line (+33px) is the entire growth from 788.17 (768) to 890.45 (390).

#### Spacing scale detected

Ascending, unique, with Tailwind step (px values are computed):

| px | Tailwind | where used |
|---|---|---|
| 1 | `border` | `<ol>` border-top, `<li>` border-bottom |
| 8 | `gap-2` (also `rounded-md` radius 8px) | title→description gap; graphic-box radius |
| 12 | `px-3` | section side padding <800 |
| 16 | `px-4`, `py-4`, `gap-x-4`, `gap-y-4` | section side padding >=1024; row vertical padding; row gaps <800 |
| 24 | `tablet:gap-x-6` | row column gap >=800 |
| 32 | `mt-8`, `tablet:px-8` | ol margin-top <800; section side padding 800–1023 |
| 40 | `2.5rem` (arbitrary; `w-10` equivalent) | number column width |
| 48 | `tablet:mt-12` | ol margin-top >=800 |
| 64 | `py-16` | base section padding (dead, always overridden) |
| 72 | `max-w-[72px]` | graphic box <800 |
| 80 | `phone:py-20` | section top/bottom <800 |
| 84 | `tablet:max-w-[84px]` | graphic box >=800 |
| 180 | `tablet:py-45` | section top/bottom >=800 |

Non-spacing max-widths in play: 576px (`tablet:max-w-xl` = 36rem, description), 896px (`tablet:max-w-4xl` = 56rem, H2), 1440px (`max-w-[1440px]`, wrapper). Fractional heights (23.09, 24.3, 55.39, 78.48, 46.19) are **line-heights x line counts**, not spacing tokens.

#### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y | 180 | 180 | 80 | 80 | `tablet:py-45` / `phone:py-20` |
| Section padding-x | 16 | 16 | 12 | 12 | `lg:px-4` / `tablet:px-8` (800–1023 = 32) / `px-3` |
| Inner wrapper width | 1408 | 992 | 744 | 366 | derived (viewport − 2 x padding-x) |
| H2 max-width / rendered width | 896 / 896 | 896 / 896 | none / 744 | none / 366 | `max-w-none tablet:max-w-4xl` |
| H2 height | 88 (2 lines) | 88 | 66 (2 lines) | 99 (3 lines) | `text-headline-1` (30/33) vs `tablet:text-headline-1-lg` (40/44) + wrapping |
| `<ol>` margin-top | 48 | 48 | 32 | 32 | `mt-8 tablet:mt-12` |
| Row grid template | `40 / 1fr / auto` = 40 / 1236 / 84 | 40 / 820 / 84 | 40 / 688 (2 cols) | 40 / 310 (2 cols) | `grid-cols-[2.5rem_1fr]` → `tablet:grid-cols-[2.5rem_1fr_auto]` |
| Row column-gap | 24 | 24 | 16 | 16 | `gap-x-4 tablet:gap-x-6` |
| Row row-gap | 0 | 0 | 16 | 16 | `gap-y-4 tablet:gap-y-0` |
| Row vertical alignment | `items-start` | `items-start` | stretch (normal) | stretch (normal) | `tablet:items-start` |
| Row padding-y | 16 | 16 | 16 | 16 | `py-4` (constant) |
| Row height | 117 | 117 | 176.39 | 199.48 | derived: >=800 = graphic 84 + 32 + 1; <800 = text row + 16 + 72 + 32 + 1 |
| Description max-width / width | 576 / 576 | 576 / 576 | none / 688 | none / 310 | `max-w-none tablet:max-w-xl` |
| Description height | 23.09 | 23.09 | 23.09 | 46.19 (wraps) | derived from width |
| Graphic cell placement | col 3, row 1, `justify-self-end` | same | row 2, spans 2 cols | row 2, spans 2 cols | `col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end` |
| Graphic cell width | 84 | 84 | 744 (full) | 366 (full) | `auto` track >=800 / span-2 <800 |
| Graphic box size | 84 x 84 | 84 x 84 | 72 x 72 | 72 x 72 | `max-w-[72px] tablet:max-w-[84px]` (+ `aspect-square`) |
| Graphic box x (left edge) | 1340 | 924 | 12 | 12 | right-aligned >=800 (right edge = viewport − padding-x), left-aligned <800 |

#### Sizes that behave like spacing

- **Graphic box (72 / 84)** — the size is a *clamp*, not a set width: `w-full max-w-[72px] tablet:max-w-[84px] aspect-square`. Height is derived from width by `aspect-square` (do not add a height). Inner holders are `size-full`; the SVG is `width:100%; height:100%` with viewBox 208x208 (scale 84/208 = 0.404 at >=800, 72/208 = 0.346 below).
- **The 84px box only exists because the lottie SVG gives the `auto` grid track an intrinsic size.** The third track is `auto` and the box is `w-full` (a percentage of a shrink-to-fit cell), so the track's width comes from the SVG's intrinsic 208px (`width="208"`), which `max-w-[84px]` then clamps. Probed live at 1440: with the SVG removed (empty container, i.e. what a React client component renders before lottie-web mounts), the track collapses to **0px** (`40px 1320px 0px`), the graphic cell to 0x0, and the row height drops from 117 to **88.39px** (text 55.39 + 32 + 1) — the row would jump by 28.6px and the text column would widen by 84 + 24px once the animation mounts. With the SVG present but `width`/`height` attributes removed (viewBox only) the layout is unchanged (84px). At <800 the cell spans the full row, so no collapse there (72x72 holds either way).
  **Builder rule:** give the box a definite width at >=800 so the layout does not depend on lottie having mounted. Verified live (emulated by inline `width:84px` on the box with the SVG removed): adding `tablet:w-[84px]` to the box's class string (i.e. `aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:w-[84px] tablet:max-w-[84px]`) reproduces columns `40px 1236px 84px`, cell 84x84, row 117px at 1440 and the untouched 72x72 / 199.48px row at 390. (Alternative: `tablet:min-w-[84px]`.) Also keep the lottie mount synchronous with SSR-reserved space so there is no CLS at <800 either (the 72px box is definite there via `aspect-square` + `max-w`, so it is fine).
- **Row height** is derived, never fixed: >=800 it is set by the 84px graphic (the text column is only 55.39px tall), so any change to the graphic size changes the row pitch. <800 it is text-row + 16 + 72 + 16 padding x2 + 1 border.
- **Number column** = `2.5rem` = 40px fixed track; the digits are 14px mono (8.41px each, 16.81px for two) inside it. The invisible "01" ghost span exists purely so the cell has height; the visible digits are `absolute left-0 top-0`.
- **Text column** is `1fr` with `min-w-0` (so long copy can't blow out the track): 1236 @1440, 820 @1024, 688 @768, 310 @390 — derived from the viewport.
- **Hit targets**: none. Rows are plain `<li>` (no `<a>`/`<button>`, no `inset-[-Npx]` hit areas, no hover style change).
- **min-heights / aspect ratios**: only `aspect-square` (1 / 1) on the graphic box. No `min-h-*`.
- **`shrink-0`** appears on the number cell and graphic box; it is a no-op inside these grid items but harmless to keep.

#### Tailwind mapping

| px | class(es) used in this section |
|---|---|
| 1px | `border-t` (ol), `border-b` (li) |
| 8px | `gap-2` (text column); `rounded-md` (box radius 8px) |
| 12px | `px-3` (section, base) |
| 16px | `px-4` via `lg:px-4` (section); `py-4` (li); `gap-x-4 gap-y-4` (li <800) |
| 24px | `tablet:gap-x-6` (li >=800) |
| 32px | `mt-8` (ol <800); `tablet:px-8` (section 800–1023) |
| 40px | `grid-cols-[2.5rem_1fr]` / `tablet:grid-cols-[2.5rem_1fr_auto]` |
| 48px | `tablet:mt-12` (ol >=800) |
| 64px | `py-16` (inert) |
| 72px | `max-w-[72px]` (box <800) |
| 80px | `phone:py-20` (section <800) |
| 84px | `tablet:max-w-[84px]` (box >=800); recommended addition `tablet:w-[84px]` |
| 180px | `tablet:py-45` (section >=800) |
| 576px | `tablet:max-w-xl` (description) |
| 896px | `tablet:max-w-4xl` (H2) |
| 1440px | `max-w-[1440px]` (wrapper) |
| row grid template | `tablet:grid-cols-[2.5rem_1fr_auto]` + `tablet:items-start tablet:gap-y-0` |
| graphic placement | `col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end`; number & text: `row-start-1` |

Copy the class strings from "Component spacing" verbatim; nothing here needs recomputing.

### Flags for merge

- **[Layout/Components] Auto-column collapse:** see "Sizes that behave like spacing". Without an intrinsic-size child (lottie not yet mounted, or a placeholder div) the >=800 graphic column is 0px wide and rows are 88.39px tall instead of 117. Use the recommended `tablet:w-[84px]` addition (verified equivalent) or reserve the space with a sized placeholder. The verbatim class string alone is **not** safe in a client-rendered lottie component.
- **[Typography/builder] Missing utilities in the clone:** `clone/src/app/globals.css` does not define `text-headline-1` (30px / 33px / -0.6px), `text-headline-1-lg` (40px / 44px / -0.8px), `text-headline-3` (18px / 24.3px), `text-body` (14px / 23.1px), or the `--dl-*` vars (`--dl-fg #c9d4e4`, `--dl-fg-secondary #939aa6`, `--dl-fg-muted #939aa6`, `--dl-bg #050608`, `--dl-border #c9d4e414`). The spacing above assumes those line-heights (h2 88/66/99px, description 23.09/46.19px). If the line-heights differ, every height in the rhythm section shifts.
- **[Layout] Wrapping drives the 390 height:** the description `p` wraps to 2 lines at 390 (310px column) for rows 1–3 ("Model a target… fold on screen.", "BIOS hardware… unattended.", "A validated candidate… loop closes."), and the H2 wraps to 3 lines. At 768 the descriptions are one line and the H2 is two lines. Breakpoint at exactly 800px verified; section px is 32px between 800 and 1023 (not present in the four captures).
- **[Layout] Row order/placement:** `row-start-1` on the number cell and text column keeps them on row 1 at <800 while the graphic cell (no row-start below `tablet`) auto-places on row 2, spanning both columns and left-aligned — that is what puts the graphic *below* the text on mobile.
- **[Colors] Border:** `rgba(201, 212, 228, 0.08)` (= `--dl-border`, `#c9d4e414`); graphic box bg `rgb(5, 6, 8)` = same as page bg (invisible box, only the radius/clip matters).
- **[Components] Lottie:** `svg` root attrs are lottie-web SVG-renderer defaults (`viewBox 0 0 208 208`, `width/height 208`, `preserveAspectRatio xMidYMid meet`, style `width:100%; height:100%; transform: translate3d(0,0,0)`), so `lottie-web` with default `rendererSettings` reproduces the intrinsic size the auto column relies on; the holder carries `data-animation-active="false"` in the static capture (playback control is the Components agent's domain).
- **Not verified:** `docs/RECON.md` was not cross-checked. Nothing conflicts with the unit brief; the brief's row heights (848 / 848 / 788 / 890) are reproduced exactly by the arithmetic above.

---

# Components, Content & Behavior

### Components — Vision

> Unit `vision`: `main > *:nth-child(3)`, "The vision: from a design on screen to a vial in your hand." — `<section>` with NO `id` and NO `aria-label`
> (not linked from the nav). Root height 848 / 848 / 788.2 / 890.5 px @ 1440 / 1024 / 768 / 390.
> Geometry, type and color live in the sibling fragments; this file owns component boundaries, behavior, motion and content.
>
> **How this was established** (so a builder knows what is measured vs. read):
> - The **source code** for this section was located in the site's own JS chunks (`_next/static/chunks/94bf4344c74907c3.js`, module `17441`; Lottie JSON data in `0199cf37cff15407.js`, modules `92167` / `88767` / `13155`; lottie runtime in `e1ab73f9273623e2.js`). Constants below (IO options, scramble timings, colors) are read from that source **and** confirmed live with isolated Playwright runs (scripts in the scratchpad `vision-components/`).
> - The three Lottie JSON files were extracted to `docs/qa/assets/vision/` and **verified numerically** against the live SVG: 91 live samples (100 ms apart, 9 s) per animation, each matched to the extracted JSON rendered by `lottie-web` 5.13.0 (both the full and the `lottie_light` build). Element counts match exactly (18 / 13 / 19 SVG nodes), RMS attribute residual <= 0.016 (float rounding), frame rate 59.999 fps, period 4.000 s.

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **Vision** (`<section>` + `<h2>` + `<ol>`) | Section shell | Plain elements; server component. Source class strings port verbatim (see DOM). | none (static `HEADING`, `STEPS` in `content.ts`) | No |
| **VisionRow** (`<li>`, ×3) | Repeated list row = number + title + body + figure. ONE component, data array. | Plain `<li>`; server component (or inline `.map` in `Vision.tsx`). | `{ index: "01"\|"02"\|"03", title, body, variant: "fold"\|"chain"\|"body" }` | No |
| **ScrambleNumber** (the "01/02/03") | Custom text-scramble reveal ("decode" effect), fires once when scrolled into view. `aria-hidden`. | Custom hook + span pair (see Interaction §1). **No** shadcn/Radix primitive. | `text: string`, `className`, `startDelay: number` (= `90 * rowIndex` ms) | **Yes** (rAF, IntersectionObserver, `matchMedia`) |
| **VisionFigure** (the 84/72 px animated graphic, ×3) | `lottie-web` SVG-renderer Lottie animation in a fixed square tile; play/pause driven by visibility. | Custom `"use client"` component wrapping `lottie-web` (`lottie_light` build), see Animation §. | `variant: "fold"\|"chain"\|"body"` (selects JSON), `label: string` (row title → `aria-label`) | **Yes** |
| **useAnimationActivity** (hook) | Shared "is this animated thing active?" hook: `active = inView && pageVisible && !reducedMotion`. The source uses the **same** hook in the pipeline and footer-CTA units too. | Native `IntersectionObserver` + `visibilitychange` + `matchMedia('(prefers-reduced-motion: reduce)')`. Put in `clone/src/lib/use-animation-activity.ts` so other units reuse it. | `(ref, { amount?: number, margin?: string, initial?: boolean })` -> `{ inView, pageVisible, reducedMotion, active }` | **Yes** (hook) |

No links, buttons, inputs, tabs, tooltips, popovers or modals exist in this section. **Rows are not interactive** (see Interaction §3).

#### shadcn / Radix detection

None. Searched the section DOM and the section's source for `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=*`: **zero** matches (no `role` attribute anywhere in the section; the only `aria-*`/`data-*` attributes are `aria-hidden="true"` on the three number spans, `aria-label="<title>"` on the three Lottie host divs, and `data-animation-active` on the three Lottie wrapper divs). The clone should use **plain elements**. Do not reach for `Accordion`/`Tabs`/`Card`.

Animation stack actually used by the source (corrects `docs/RECON.md`): **`lottie-web` 5.13.0** (via a `lottie-react`-style wrapper with `renderer:"svg"`) for the three figures, plus **framer-motion/motion primitives** (`useInView`-equivalent, `useReducedMotion`) bundled inside `useAnimationActivity`. These figures are the **only** Lottie consumer in the whole bundle (`animationData` appears in exactly one app module, `17441`); hero and footer-CTA motion is SMIL/canvas, not Lottie.

#### DOM structure (verbatim)

Class strings are authoritative Tailwind v4 (the clone defines the same `tablet:` / `phone:` variants — port as-is). Computed px @1440 underneath as cross-check. `data-wc-path` attributes in `dom.html` are extraction artifacts — do not emit them.

```html
<section class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">         <!-- no id, no aria-label -->
  <div class="mx-auto w-full max-w-[1440px]">
    <h2 class="max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg">The vision: from a design on screen to a vial in your hand.</h2>
    <ol class="mt-8 border-t border-[var(--dl-border)] tablet:mt-12">
      <!-- ×3, identical structure -->
      <li class="grid grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4 border-b border-[var(--dl-border)] py-4 tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0">
        <!-- (1) number: ScrambleNumber output -->
        <span class="relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]" aria-hidden="true">
          <span class="invisible block select-none whitespace-nowrap">01</span>                 <!-- width sizer: always the REAL text -->
          <span class="absolute left-0 top-0 whitespace-nowrap">                                <!-- visible overlay: one inline-block span per char -->
            <span class="inline-block">0</span><span class="inline-block">1</span>
          </span>
        </span>
        <!-- (2) text -->
        <div class="row-start-1 flex min-w-0 flex-col gap-2">
          <h3 class="text-headline-3 font-light text-[var(--dl-fg)]">Design</h3>
          <p class="max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl">Model a target, design a binder, and watch it fold on screen.</p>
        </div>
        <!-- (3) figure wrapper -->
        <div class="col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end">
          <div class="aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:max-w-[84px]">   <!-- VisionFigure "tile" -->
            <div data-animation-active="false" class="size-full">                                   <!-- wrapper owned by VisionFigure; attr is "true"/"false" -->
              <div aria-label="Design" class="size-full">                                           <!-- lottie host; label = row title; NO role -->
                <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 208 208" width="208" height="208" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;transform:translate3d(0px,0px,0px);content-visibility:visible">…lottie-web output…</svg>
              </div>
            </div>
          </div>
        </div>
      </li>
      <!-- row 2: "02" / Build / …   row 3: "03" / Treat / … -->
    </ol>
  </div>
</section>
```

Facts about the structure:
- **Tag semantics:** `<section>` > `<h2>` + `<ol>` > `<li>` > `<h3>` + `<p>`. `<ol>` has computed `list-style-type: none` (Tailwind preflight) — no visible markers; the visible "01/02/03" are separate `aria-hidden` decorative spans (not `<li>` markers, not a CSS counter).
- **Focus order:** none. `a, button, input, select, textarea, [tabindex], [contenteditable]` count inside the section = **0**. Keyboard/Tab passes straight through.
- **Accessibility tree** (Playwright `ariaSnapshot`): `heading[2]`, `list` > 3 × `listitem` { `heading[3]`, `paragraph`, `img` }. The `img` is Chrome's mapping of the bare `<svg>`; the `aria-label` sits on its **parent generic div** so it does not give the `img` an accessible name (source quirk — replicate as-is, it costs nothing).
- **No hrefs, no `target`/`rel`, no alt text, no `title` tooltips, no `<script>`/JSON-LD in this section.**
- **SSR shape:** the source loads the Lottie via `next/dynamic(..., { ssr: false })` with no `loading` fallback, so the server HTML has the empty `div[data-animation-active="false"] > …` (the `svg` appears after hydration). The tile is a fixed `aspect-square` box, so there is **no layout shift**. The clone should mirror that: reserve the square in server markup, mount lottie in `useEffect`.
- **Number spans:** `<span class="invisible block …">01</span>` (sizer) keeps the box at the true text width (the outer span is also stretched to the 2.5rem = 40 px grid column: rect 40 × 23.1 @ >=800 px); the `absolute left-0 top-0` overlay is what visibly changes during the scramble. `textContent` of the outer span is therefore `"0101"` (both spans) — do not "fix" this.
- **Computed cross-checks @1440** (path -> value): `r0.0.0` h2 40px / 44px / -0.8px / 300, `text-wrap: balance`, box 896 × 88 · `r0.0.1` ol margin-top 48px, `border-top: 1px solid rgba(201,212,228,0.08)` · `r0.0.1.0` li grid `40px 1236px 84px`, column-gap 24px, padding 16px 0, `border-bottom: 1px solid rgba(201,212,228,0.08)`, height 117 · number: Red Hat Mono 14px/23.1px, `rgb(147,154,166)`, tabular-nums · h3 18px/24.3px/300, `rgb(201,212,228)` · p 14px/23.1px Geist, `rgb(147,154,166)`, max-w 576px · tile `r0.0.1.0.2.0`: 84 × 84, `background-color: rgb(5,6,8)`, `border-radius: 8px`, `overflow: hidden`, `aspect-ratio: 1/1`. (Custom utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body` and vars `--dl-fg` #c9d4e4, `--dl-fg-secondary` / `--dl-fg-muted` #939aa6, `--dl-border` #c9d4e414 (= rgba(201,212,228,0.08)), `--dl-bg` #050608 are **not defined in `clone/src/app/globals.css` yet** — see Flags.)

**Responsive layout of a row (this is what makes the root 890.5 px tall at 390):**

| Viewport | Layout mode | Row grid | Figure | Row height | Root height |
|---|---|---|---|---|---|
| 1440 / 1024 (>= 800 `tablet:`) | 3 columns `2.5rem 1fr auto`, `items-start`, `gap-x-6 gap-y-0` | figure in col 3, row 1, `justify-self-end` | 84 × 84, right-aligned (1440: x=1340; 1024: x=924) | 117 = 16 + **84** + 16 + 1 (figure is taller than the 55.4 px text, so it drives the height) | 848 = 180 + 88 (h2) + 48 + 352 (ol) + 180 |
| 768 (`phone:` < 800) | 2 columns `2.5rem 1fr`, `gap-x-4 gap-y-4` | figure `col-span-2`, auto-placed in **row 2**, left-aligned under the number column | **72 × 72**, x=12 | 176.4 = 16 + 55.4 + **16 + 72** + 16 + 1 | 788.2 = 80 + 66 + 32 + 530.2 + 80 |
| 390 (`phone:`) | same as 768 but body text wraps to 2 lines (310 px column) | same | 72 × 72, x=12 | 199.5 = 16 + **78.5** + 16 + 72 + 16 + 1 | 890.5 = 80 + 99 (3-line h2 @30/33px) + 32 + 599.5 + 80 |

So the 390 growth (890.5 vs 788.2 at 768) is: the 3-line heading (+33 px) plus 2-line body copy (+23.1 px per row x 3 rows). The growth vs 1440 (848) comes from the figure dropping **below** the text in every row: row content height goes from one 84 px band to 166.5 px (78.5 text + 16 gap + 72 figure), i.e. row height 117 -> 199.5 (+82.5 px per row), partly offset by smaller section padding (180 -> 80 px top/bottom) and smaller type. The graphic never hides and never changes DOM order; only grid placement and size (84 -> 72 px) change at the 800 px breakpoint (768 is on the **mobile** side).

#### Interaction states — measured, not assumed

**Rows / headings / text / tile: no interaction states.** Measured with Playwright (1440 px, hover + click): `getComputedStyle` diff of `li`, `h3`, `p`, number span, tile and lottie host at rest vs. pointer over the row vs. pointer over the figure = **no change** (`hover.json` is `[]`; `cursor: auto` everywhere; `filter/transform/opacity/box-shadow` unchanged). CDP `DOMDebugger.getEventListeners` on section, `ol`, `li`, tile, lottie host and `svg`: **zero listeners**. Click on row and figure: URL/hash unchanged. Not focusable (0 focusables). **No reveal-on-scroll** for heading/rows/figures: on a fresh load at `scrollY=0` (section 1300 px below the fold) `li` and `h2` computed `opacity: 1`, `transform: none`, no inline `style` on any of them (only the three Lottie `svg` roots have inline style). The section is fully painted, un-dimmed, before it is ever scrolled into view. Mobile (390/768/1024) behaves identically.

There are exactly **two** dynamic behaviors, both self-triggered by visibility:

**1. ScrambleNumber ("01" / "02" / "03") — one-shot text-scramble reveal**
- **Idle / initial state:** shows the real text (`01`, `02`, `03`), fully visible from first paint (no blank/hidden state).
- **Trigger:** `IntersectionObserver` on the outer number span, options `{ threshold: 0.4, rootMargin: "0px 0px -6% 0px" }` (confirmed by wrapping `IntersectionObserver` live: options logged verbatim; `rootBounds.bottom` = 846 at a 900 px viewport, 794 @ 390x844 -> bottom margin is 6% of the viewport height). It fires when >= 40% of the ~40 × 23 px span is inside the viewport minus the bottom 6%: observed at span `top` ≈ 831–834 px (viewport 900). Fires **once per page load per row**, then `disconnect()`s. Scrolling away/back or hovering does **not** replay (`replayOnHover` is off; `playOnActive` off; `playOnMount` off). Each row has its own observer, so rows fire independently as they enter.
- **Start delay:** `startDelay = 90 × rowIndex` ms after the IO callback (row 1: 0, row 2: 90, row 3: 180). During the delay the text is still the real digits. Measured on the live page: row "02" first random frame ≈ 100 ms after the IO callback; row "03" ≈ 200 ms.
- **Scramble phase (rAF-driven, re-randomised every frame ≈ 16.7 ms):** every character not yet "locked" is replaced with a random character from this alphabet (source constant, in order): `A–Z`, `a–z`, `0–9`, then `! @ # $ % & * - _ = + < > ? / | \ ~ ░ ▒ ▓`. Character `j` locks (becomes its real digit and stays) at `lockAt[j] = 120 + j × (38 + ⌊34·r1⌋) + ⌊90·r2⌋` ms after the scramble starts (`r1, r2` fresh `Math.random()` per char per run) -> char 0 locks at 120–209 ms, char 1 at 158–280 ms. A space would lock immediately (n/a here). The effect is over when all chars are locked (≈ 0.12–0.28 s of visible scrambling). Measured live: row "02": random frames 115 ms -> `0$` (char 0 locked) at 264 ms -> final `02` at 332 ms in the same recording (≈ 217 ms of scrambling); row "03": 214 ms -> final `03` at 397 ms (≈ 183 ms). The two lock windows overlap (char 0: 120–209 ms, char 1: 158–280 ms), so either digit may lock first; the clone just uses the same formula.
- **No width jitter:** monospace (Red Hat Mono 14 px) + invisible real-text sizer means the box never resizes (measured 40 × 23.1 constant).
- **Reduced motion (`prefers-reduced-motion: reduce`):** the hook returns immediately, sets the real text, and **never creates the observer** -> digits static.
- **Easing / duration:** none (discrete character swaps, no CSS transition). Nothing else on the number animates (color stays `rgb(147,154,166)`).
- Not mirrored anywhere else on the page.

**2. VisionFigure (Lottie) — visibility-gated autoplay loop**
| State | `data-animation-active` | What the user sees | How it is entered |
|---|---|---|---|
| **Paused at start** | `"false"` | Static frame 0 pose (see Animation §, "Frame 0"). Present at SSR/hydration and for every figure that has never been in view. | Initial. |
| **Playing** | `"true"` | Continuous seamless loop, **4.000 s** (240 frames at 60 fps), infinite. | The tile's wrapper (`div[data-animation-active]`) is intersecting the viewport (`IntersectionObserver`, `amount` = default "some" -> `threshold: 0`, **no `rootMargin`**: i.e. any single pixel of the 84/72 px tile) **and** `document.hidden === false` **and** not reduced motion. |
| **Paused mid-loop** | `"false"` | Frozen exactly where it was. | Tile leaves the viewport, or the tab becomes hidden (`visibilitychange`). |
| **Reduced motion** | stays `"false"` | Static frame 0 forever; `loop:false`, `autoplay:false`, never `play()`ed. | `prefers-reduced-motion: reduce` (checked after hydration to avoid an SSR mismatch). |

Measured live (1440x900, section scrolled in, then out, then in): flags `true,true,true` in view -> `false,false,false` ~1.2 s after scrolling to `scrollY=0` -> back `true` within one frame batch of returning. Animation frames recovered from live SVG samples: while in view frame advanced **6.00 frames per 100 ms** (59.999 fps fit, period 4.000 s, 2.0 wraps in 8.94 s); while scrolled away the frame stayed **91** in both samples 0.7 s apart (frozen); on return it **resumed at frame 91** (not restarted). All three figures ran in lock-step (same frame at every sample) because they entered view together; **each figure has its own independent play state**, so a figure that enters view later starts at frame 0 at that moment (phase offset between rows is normal when scrolling in slowly). Under emulated `prefers-reduced-motion: reduce` every sample (108 over 11 s, in view) matched frame 0 exactly and `data-animation-active` stayed `"false"`.

No hover / focus / keyboard / click / pointer reaction exists on the figure (see top of this section). No timers other than lottie's own rAF loop and the scramble's rAF loop. Nothing is mirrored elsewhere (no scroll-spy, no URL/hash).

#### Animation / canvas / Lottie / SVG-motion analysis

**What it is:** three **Lottie (Bodymovin v5.7.0) JSON animations**, each 208 × 208 units, 240 frames @ 60 fps = **4.000 s** loop, `assets: []` (no embedded images), `ip=0`, `op=240`, `w=h=208`, drawn by **lottie-web 5.13.0 `renderer:"svg"`** into three `<svg viewBox="0 0 208 208">` (no canvas). All strokes: 2 units, `round` cap and join, no fills. There is **no `.json` network request** (data is bundled in the JS chunk); the clone should bundle the JSON too (import it, ~4 KB each).

**Playback options (source, `useLottie`-style wrapper):** `renderer:"svg"` (default `rendererSettings`: `preserveAspectRatio: "xMidYMid meet"`, `progressiveLoad:false`, `hideOnTransparent:true`, `contentVisibility:"visible"`), `loop: !reducedMotion` (i.e. `true`), `autoplay: false`, speed 1, no `initialSegment`, no hover/interactivity code. After `DOMLoaded` and whenever `active` changes: `active ? anim.play() : anim.pause()`. Lottie is created once per figure (re-created only if the theme changes; the clone is dark-only so never). Because `lottie-web` mutates the object it is given, the source passes a `structuredClone` of the imported JSON — do the same.

**Theme recolor (the JSON in the bundle is a template):** in the bundle every stroke color is a white placeholder `[1,1,1,1]`; at runtime each layer's stroke color is overwritten by layer name (`nm`). **Dark theme** (`<html data-theme="dark">` is what the live page has; the clone is dark) colors:

| Layer `nm` | Stroke |
|---|---|
| `strand`, `core` | `#8EDC87` = `rgb(142,220,135)` (green) |
| `dot-a`, `wave-mid` | `#42A8D4` = `rgb(66,168,212)` (blue) |
| `wave-top` | `#DEDE38` = `rgb(222,222,56)` (yellow) |
| `needle` | `#D97396` = `rgb(217,115,150)` (pink/red) |
| every other layer (`dot-b`, `target`, `wave-low`, `ripple-a/b/c`) | `#ffffff` = `rgb(255,255,255)` (their visible brightness comes from the layer/keyframe opacity) |

(Light-theme palette exists in the source — green `#4a9a38`, blue `#2a7fa8`, pink `#b04568`, yellow `#6b6b14`, neutral `#0a0a0a` — but is **not needed**: the clone has no light theme.) These colors were verified against the frozen live SVGs (`svgs/0–2.svg`). **Deliver:** `docs/qa/assets/vision/{design,build,treat}.dark.json` already have the dark colors baked in -> the builder can load them directly with no recolor code. Raw templates are `{design,build,treat}.json`.

**Easing:** every eased keyframe uses Lottie tangents `o=(0.55, 0)`, `i=(0.45, 1)` -> CSS-equivalent `cubic-bezier(0.55, 0, 0.45, 1)`; the linear pieces (trim-offset rotation, ripples) use `o=(0,0)`, `i=(1,1)`.

**Rendered scale:** 208 units -> 84 px at >= 800 px (×0.4038, stroke 2 -> 0.81 px) and -> 72 px below 800 px (×0.3462, stroke 0.69 px). `overflow:hidden` + `rounded-md` (8 px) on the tile; a layer-level `clipPath` also clips to the 208 × 208 comp.

##### Row 1 — "Design" = `fold` (`design.json`; SVG node count 18; host `aria-label="Design"`)
Layers (comp centre = (104,104); listed top-to-bottom as in the JSON; the SVG DOM order is reversed):
- **`dot-a`** — blue 7 × 7 circle (stroke only). Position keys: f0 (24,124) -> f100 (104,68) -> hold to f140 -> f240 (24,124); eased.
- **`dot-b`** — white 7 × 7 circle. f0 (184,124) -> f100 (104,113) -> hold to f140 -> f240 (184,124); eased.
- **`strand`** (green, layer centre (104,104)) — a 7-vertex open bezier that **morphs**: f0 a horizontal sine squiggle 160 units wide (vertices x = −80,−55,−28,0,28,55,80; y = 20,−18,16,−20,16,−18,20, with 10-unit horizontal handles) -> f100 a **folded spiral coil** (vertices (0,−36),(31.5,0),(0,27),(−22.5,0),(0,−18),(13.5,0),(0,9); spiral radius 36 -> 9) -> hold to f140 -> f240 back to the sine. Reads as a peptide "folding on screen" while the two end dots (blue left, white right) slide in toward the fold and back out. Eased (0.55,0,0.45,1).
- **`target`** — two white arcs (ellipse 168 × 168 = r 84, trim paths 6%–36% and 56%–86%, i.e. two 108° arcs 180° apart) that **rotate clockwise** (on screen) one full turn per loop (trim offset 0° -> 360°, linear, f0->f240; verified: arc start point moves bottom-left -> left -> top-left). Layer opacity breathes 30% -> 85% (f100) -> hold to f140 -> 30% (f240), eased.
- Frame 0 pose (what a reduced-motion user or a not-yet-seen figure shows): sine squiggle across the tile with the blue dot at its left end (24,124), white dot at right end (184,124), two dim arcs at 30% opacity.

##### Row 2 — "Build" = `chain` (`build.json`; 13 nodes; `aria-label="Build"`)
Three horizontal sine waves 180 units wide (vertices x = −90…90 step 30, y alternating ∓amplitude, horizontal handles 10.926), stacked at y = 70 (**yellow**, ±11), 104 (**blue**, ±13), 138 (**white**, ±11). Each has a **trim path 0% -> 58%** whose **offset rotates linearly 360° per loop** (top 0°->360°, mid 120°->480°, low 240°->600°): a 58%-long window slides along the wave and wraps around (so at times the wave shows as two pieces, e.g. `M40.5,-4.9 C… 90,-11 M-90,-11 C…`), the three windows 120° (= 1.333 s) out of phase. Additionally each wave's **vertical scale breathes** (eased) — `wave-top` 100% -> 140% (f80) -> 100% (f160) -> 100% (f240); `wave-mid` 114% -> 126% -> 114% -> 114%; `wave-low` 128% -> 112% -> 128% -> 128% (keys f0/f80/f160/f240). Visual: three coloured waves with travelling "chain/assembly-line" gaps, amplitudes gently pulsing.

##### Row 3 — "Treat" = `body` (`treat.json`; 19 nodes; `aria-label="Treat"`)
- **`needle`** — pink vertical line from (0,−92) to (0,−18) (74 units, top edge of the tile to just outside the core), trim animated: start% keys f0:0, f60:0, f120:100, f180:0, f240:0; end% keys f0:0, f60:100, f120:100, f180:100, f240:0 (all eased). Sequence: **descend** (f0–60: line grows from the top edge toward the core) -> **erase from tail** (f60–120: tail catches up, gone at f120) -> **ascend** (f120–180: line grows back outward from the core to the top edge) -> **retract** (f180–240: shrinks toward the top edge, gone at f240). Two needle strokes per loop.
- **`core`** — green ring, 12 units (r 6) at centre, scale 100% -> 150% (f60) -> 100% (f120) -> 150% (f180) -> 100% (f240), eased: **two pulses per loop** (2 s period).
- **`ripple-a/b/c`** — white rings, 164 units (r 82) at centre, **linear** scale 12% -> 100% and opacity 75% -> 0 over 120 frames (2 s) then instantly reset. `ripple-b` (mid-flight at f0: scale 41.3%, opacity 45.6%; fresh expansions start at f80 and f200) and `ripple-c` (mid-flight at f0: scale 70.7%, opacity 16.2%; fresh expansions start at f40 and f160) each run **two staggered cycles per loop**, 40 frames (0.667 s) apart; **`ripple-a` runs only one expansion (f0→f120)** and then rests at scale 12% / opacity 75% (a static small ring just outside the core) until f240 (JSON quirk of the source — reproduced automatically by using the extracted JSON; do not "fix" it). Loop is seamless (f240 == f0 for all layers).
- Frame 0 pose: small green core ring with three faint concentric white rings (opacities ≈ 0.11 / 0.38 / 0.67 of white in the mid-flight ripples) and no needle.

**Verification result (numeric, not visual only):** for each of the 91 in-view live samples x 3 animations, the nearest frame of the JSON re-rendered by `lottie-web` matched with RMS residual <= 0.016 over all transform/opacity/`d` numbers; SVG element counts identical; the montage at frames 0/30/60/100/120/140/190/225 (scratchpad `montage.png`) looks identical to the screenshots in `shot-*-r0.png`. The `lottie_light` build reproduces the same numbers as the full build (trim paths, ellipses, shapes, keyframed paths are all supported; no expressions/effects/images in these files).

**Resize / DPR:** vector SVG with fixed `viewBox`; only CSS size changes (84 <-> 72 px across the 800 px breakpoint) — no re-render, no `ResizeObserver`, no DPR logic. **Off-screen / hidden tab:** paused (see states). **Reduced motion:** static frame 0.

**Builder decision — recommended implementation (state for the merge):**
- Dependency: **`lottie-web@5.13.0`** (exact version found in the live bundle; `npm view lottie-web dist-tags` -> `latest: 5.13.0`, MIT). Do **not** add `lottie-react` (the site's wrapper adds nothing needed here) and do **not** add `framer-motion`/`motion` (only its `useInView`/`useReducedMotion` behavior is used; replicate natively).
- Import the **light** SVG-only build: `import lottie from "lottie-web/build/player/lottie_light"` (ships `lottie_light.d.ts`; 168 KB minified / ~46 KB gzip per cdnjs vs. 306 KB / ~76 KB for the full build; also valid: `lottie_svg`, 243 KB min). Load it **inside `useEffect` via dynamic `import()`** so it is client-only (lottie-web touches `window/document` at import time) and code-split — this mirrors the source's `ssr:false` dynamic import.
- Data: copy `docs/qa/assets/vision/{design,build,treat}.dark.json` to `clone/src/components/sections/vision/lottie/` and import them (`resolveJsonModule` is already on in `clone/tsconfig.json`); combined ~13.6 KB raw.
- Pseudocode:
```
useAnimationActivity(ref, {}) -> { active, reducedMotion }           // IO threshold 0, no margin; visibilitychange; matchMedia
useEffect(() => {                                                     // deps: [variant, reducedMotion]
  let cancelled = false, anim
  import("lottie-web/build/player/lottie_light").then(({ default: lottie }) => {
    if (cancelled || !hostRef.current) return
    anim = lottie.loadAnimation({ container: hostRef.current, renderer: "svg",
      loop: !reducedMotion, autoplay: false, animationData: structuredClone(DATA[variant]) })
    animRef.current = anim
    anim.addEventListener("DOMLoaded", sync)                          // sync = () => activeRef.current ? anim.play() : anim.pause()
  })
  return () => { cancelled = true; animRef.current = null; anim?.destroy() }   // StrictMode-safe
}, [variant, reducedMotion])
useEffect(() => { activeRef.current = active; active ? animRef.current?.play() : animRef.current?.pause() }, [active])
// markup: <div ref=wrapRef data-animation-active={active} class="size-full"><div ref=hostRef aria-label={label} class="size-full"/></div>
```
  `pause()` then `play()` continues from the paused frame (verified live), which is the required behavior.
- **Acceptance checks for the builder:** (a) svg node counts 18 / 13 / 19 after `DOMLoaded`; (b) `anim.goToAndStop(0,true)` gives the frame-0 poses above; (c) loop period 4.0 s; (d) `data-animation-active` flips `false` -> `true` when the tile scrolls into view and back when it leaves; frame is preserved across pause; (e) with `prefers-reduced-motion: reduce` the frame never leaves 0.

**ScrambleNumber pseudocode (native, no framer-motion):**
```
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*-_=+<>?/|\\~░▒▓"
run(startDelay):                              // called once by the IO callback
  token = ++runId; cancelAnimationFrame(raf)
  plan = [...text].map((ch, j) => ({ ch, lockAt: ch === " " ? 0 : 120 + j*(38 + floor(34*rand())) + floor(90*rand()) }))
  t0 = performance.now() + startDelay
  frame(now): if (token !== runId) return
    t = now - t0; if (t < 0) { raf = rAF(frame); return }              // still showing the real text
    done = true; out = plan.map(p => (p.ch === " " || t >= p.lockAt) ? p.ch : (done = false, CHARS[floor(rand()*CHARS.length)]))
    setDisplayed(out.join("")); if (!done) raf = rAF(frame)
IO: new IntersectionObserver(([e]) => { if (e.isIntersecting && !fired) { fired = true; run(startDelay); io.disconnect() } },
                             { threshold: 0.4, rootMargin: "0px 0px -6% 0px" }).observe(outerSpan)
reduced motion: skip everything, always render the real text.
```
Render `displayed` as `[...displayed].map(c => <span class="inline-block">{c}</span>)` inside the `absolute left-0 top-0` overlay; keep the `invisible block` real-text sizer.

#### Content (verbatim)

DOM order. All text is visible by default (no collapsed/hidden/tab-only/alternate-slide text exists in this section). Hrefs: **none**.

| # | Element | Text (verbatim) |
|---|---|---|
| — | `<h2>` | `The vision: from a design on screen to a vial in your hand.` |
| 1 | number (aria-hidden) | `01` |
| 1 | `<h3>` | `Design` |
| 1 | `<p>` | `Model a target, design a binder, and watch it fold on screen.` |
| 1 | figure host `aria-label` | `Design` |
| 2 | number (aria-hidden) | `02` |
| 2 | `<h3>` | `Build` |
| 2 | `<p>` | `BIOS hardware turns the best designs into real vials, unattended.` |
| 2 | figure host `aria-label` | `Build` |
| 3 | number (aria-hidden) | `03` |
| 3 | `<h3>` | `Treat` |
| 3 | `<p>` | `A validated candidate becomes a therapy. The loop closes.` |
| 3 | figure host `aria-label` | `Treat` |

`content.ts` (source data model): `STEPS = [{ index:"01", title:"Design", body:"Model a target, design a binder, and watch it fold on screen.", animation:"fold" }, { index:"02", title:"Build", body:"BIOS hardware turns the best designs into real vials, unattended.", animation:"chain" }, { index:"03", title:"Treat", body:"A validated candidate becomes a therapy. The loop closes.", animation:"body" }]`. Row -> animation mapping: Design -> `fold` (squiggle-in-circle, green/blue/white), Build -> `chain` (three waves yellow/blue/white), Treat -> `body` (rings + red/pink tick + green core). No alt text, tooltips or title attributes.

Line-wrap facts (from measurements, for a visual check): @1440/1024 heading wraps to 2 lines (`The vision: from a design on` / `screen to a vial in your hand.`); @768 also 2 lines (30px type); @390 3 lines (`The vision: from a` / `design on screen to` / `a vial in your hand.`). Body copy: 1 line at >= 768; at 390 rows 1–3 wrap to 2 lines (`…and watch it` / `fold on screen.`; `…into real` / `vials, unattended.`; `…therapy. The` / `loop closes.`).

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `docs/qa/assets/vision/design.dark.json` (4,404 B; template `design.json` 4,301 B; Lottie `nm:"fold"`) | Row 1 figure | **Extracted here; must be copied into the clone** (`clone/src/components/sections/vision/lottie/design.dark.json`). Source: bundled in `https://ai.bio.xyz/_next/static/chunks/0199cf37cff15407.js` module 92167 (no separate URL). | 84 × 84 px @ >= 800; 72 × 72 px below | n/a (SVG `viewBox 0 0 208 208`, `preserveAspectRatio xMidYMid meet`) |
| `docs/qa/assets/vision/build.dark.json` (3,507 B; template `build.json` 3,404 B; `nm:"chain"`) | Row 2 figure | as above; module 88767 | same | n/a |
| `docs/qa/assets/vision/treat.dark.json` (5,689 B; template `treat.json` 5,586 B; `nm:"body"`) | Row 3 figure | as above; module 13155 | same | n/a |
| npm dep `lottie-web@5.13.0` (import `lottie-web/build/player/lottie_light`) | VisionFigure | **NEEDED** (`npm i lottie-web@5.13.0` in `clone/`) | — | — |
| `svgs/0.svg`, `1.svg`, `2.svg` | — | **Do NOT copy**: each is one frozen runtime frame of lottie-web output (ids `__lottie_element_N`, `data-wc-path`). Regenerated at runtime from the JSON. | — | — |
| Icons / images / fonts | — | None in this unit. `clone/src/components/icons.tsx` (`BiosMark*`, `BiosWordmark`, `SyncIcon`) does not apply. Fonts (Geist, Red Hat Mono, `font-heading` stand-in) already exist. | — | — |

#### Suggested file/component breakdown

```
clone/src/lib/use-animation-activity.ts               "use client" hook — shared with pipeline/footer units
clone/src/components/sections/vision/
  index.ts                     export { Vision } from "./Vision"
  Vision.tsx                   SERVER component: <section>, <h2>, <ol>, maps STEPS -> VisionRow (classes verbatim from DOM above)
  VisionRow.tsx                SERVER component: <li> grid; renders <ScrambleNumber/>, text block, and <VisionFigure/> inside the tile div
  ScrambleNumber.tsx           "use client"  (rAF + IO + reduced-motion; renders sizer + overlay spans)
  VisionFigure.tsx             "use client"  (lottie_light dynamic import, data-animation-active wrapper, aria-label host)
  content.ts                   HEADING, STEPS (index/title/body/animation)
  lottie/{design,build,treat}.dark.json
```
- **Client boundary:** only `ScrambleNumber` and `VisionFigure` (leaf components) plus the hook are `"use client"`. `Vision`, `VisionRow`, headings and copy stay server-rendered. `VisionFigure` must render the empty `div[data-animation-active="false"] > div[aria-label]` on the server (fixed `aspect-square` tile reserves the space) and mount lottie only in an effect.
- Use `Vision` as `<Vision />` in place of the 3rd child of `main` (between legibility-curve and `#software`); the section carries no `id`.

### Flags for merge

1. **Missing tokens in `clone/src/app/globals.css`** (grep found none): type utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, and CSS vars `--dl-fg` #c9d4e4, `--dl-fg-secondary` #939aa6, `--dl-fg-muted` #939aa6, `--dl-border` #c9d4e414 (rgba 201,212,228,0.08), `--dl-bg` #050608 (values from `docs/qa/styles.json`). Typography/Colors fragments must define them (or the builder must map to existing `bios-*` tokens). Computed cross-check @1440: h2 40/44px -0.8px w300 (30/33px, -0.6px below 800), h3 18/24.3px w300, body & number 14/23.1px. Confirm clone `rounded-md` resolves to **8px** (tile radius).
2. **RECON.md corrections:** (a) Lottie is used **only** in this section, not the hero (`animationData` has exactly one consumer in the bundle); hero/footer-CTA motion is SMIL/canvas. (b) "No Framer Motion" is not strictly true: the bundle contains motion's `useInView`/`useReducedMotion` logic (inside `useAnimationActivity`), which is also used by pipeline and footer-CTA — reimplement natively; **share the hook** across units (`use-animation-activity.ts`).
3. **Pipeline/footer agents:** `useAnimationActivity(ref, { amount, margin, initial })` returns `{inView, pageVisible, reducedMotion, active = inView && pageVisible && !reducedMotion}`; the pipeline uses `{ amount: 0.2 }`. Vision uses defaults (threshold 0, no margin, initial false).
4. **Dark-only assumption:** live `<html data-theme="dark">`; the source also supports a light theme (localStorage `bios-theme`, `prefers-color-scheme`) with a different Lottie palette. The clone bakes in the dark colors; if a light theme is ever added, the recolor table above plus the light palette in the analysis section is the spec.
5. **Unverified / caveats:** (a) Viewports 800–1023 px (`tablet:` but not `lg:`) were not measured; `tablet:px-8` (32 px) applies there by class. (b) The `document.hidden` pause path is from source, not exercised live (headless can't hide the tab); IO/reduced-motion/scroll-away paths were exercised. (c) ScrambleNumber's row-0 scramble was seen only coarsely in one run because the headless page was very janky at that scroll position (rows 2 and 3 gave clean per-frame traces; the code path is identical for all rows, `startDelay = 0` for row 0). (d) Randomness (scramble characters, lockAt jitter) is non-deterministic by design; visual QA should compare timing windows, not exact glyphs.
6. **Reduced-motion:** figures freeze on frame 0 (not blank), numbers never scramble — the clone must keep those exact fallbacks.
7. Scratchpad evidence (not deliverables): `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-components/` (`extract.mjs`, `live*.mjs`, `verify*.mjs`, `montage.png`, `samples-*.json`, `verify.json`).

---

## Screenshot Reference
`docs/qa/sections/vision/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
