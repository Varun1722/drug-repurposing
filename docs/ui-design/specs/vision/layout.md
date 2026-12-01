## Layout Analysis — Vision

> Unit `vision` = `main > *:nth-child(3)` = a plain `<section>` with **no `id`** (no anchor target). Page y of the root: 1303 @1440, 1257 @1024, 1480 @768, 1153 @390 (`meta.json`). All `rect`s below are **root-relative** (root top = y 0) unless stated.
> Sources: `elements.<vw>.jsonl` (46 elements, identical path set at all four viewports), `dom.html`, `shot-<vw>-r0.png`, plus my own isolated-Playwright probes against the live site (widths 1920/1440/1024/1023/900/800/799/768/390/360, JS on and JS off, scroll sweeps, IntersectionObserver instrumentation, reduced-motion). Probe scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-layout/probe*.mjs`.

### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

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

### DOM skeleton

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

### Container

- **Root `<section>`** (`r0`): `display:block`; width = viewport; **no** `min/max-width`, **no** `overflow`, **no** `position` (static), **no** `z-index`, **no** background (page bg shows through; `--dl-bg`/ink is only painted on the small graphic boxes), no pseudo-elements. Height is content-sized: 848 / 848 / 788.17 / 890.45 (1440/1024/768/390). Vertical padding (`py-16 phone:py-20 tablet:py-45`): **64px** (<390) · **80px** (390–799) · **180px** (≥800). Horizontal padding (`px-3 tablet:px-8 lg:px-4`): **12px** (<800) · **32px** (800–1023) · **16px** (≥1024) — not monotonic, same as the other sections.
- **Inner wrapper** (`r0.0`): `display:block; width:100%; max-width:1440px; margin-inline:auto`. Content box = viewport − 2×section-padding-x, capped at 1440: 1408 @1440, 992 @1024, 744 @768, 366 @390; @1920 it caps at **1440** and is centred (x = 240). No wrapper padding of its own.
- **h2** (`r0.0.0`): block, `max-width:none` <800, `max-width:56rem` = **896px** ≥800 (`tablet:max-w-4xl`), `text-wrap:balance`; left-aligned (not centred); it does **not** span the wrapper at ≥800 (896 of 1408 @1440; at 800/900 the wrapper is narrower than 896 so it fills it: 736/836).
- **`<ol>`** (`r0.0.1`): block, full wrapper width; `margin-top` 32px (<800) / 48px (≥800, `tablet:mt-12`); `border-top:1px solid rgba(201,212,228,0.08)` (the 1px is *inside* the ol's rect: ol height = 1 + 3 rows). No list-style is visible (Tailwind preflight removes markers); the numerals are separate spans.

### Grid / Flex Config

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

### Breakpoint Behavior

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

### Z-index / Position

- **No `z-index`, no `position:fixed|sticky`, no `isolation`, no `pointer-events` overrides, no pseudo-elements, no transforms on any layout element** (only lottie-web's `translate3d(0,0,0)` on the svg root, which only creates a compositing layer).
- `position:relative` — numeral wrapper (`.0`); containing block for its overlay `absolute left-0 top-0` (`.0.1`). The overlay sits exactly over the invisible sizer (both at x=li.x, y=li.y+16). No offsets beyond `0,0`.
- `overflow:hidden` + `border-radius:8px` on the graphic box (`.2.0`): clips the Lottie to a rounded square (the svg is also `overflow:hidden` via UA default for inner svg). Nothing else clips. Section itself is `overflow:visible`.
- Stacking: nothing overlaps except the numeral overlay/sizer (same box). The page's fixed `#hero > nav` (50px) sits above everything on scroll but the section has no anchor/`scroll-margin`, so it is not involved.

### Measured geometry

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

### Anti-patterns to avoid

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

## Flags for merge

1. **`phone:` is NOT `max-width:799px` in the source — CONFLICT with `clone/src/app/globals.css` and `docs/specs/vision/spacing.md`.** The site's compiled stylesheet (`/_next/static/chunks/013e21c4b4e5cbda.css`) defines `@media (min-width:390px){ .phone\:… }` (31 rules, incl. `.phone\:py-20`), `@media (min-width:800px){ .tablet\:… }`, `@media (min-width:64rem){ .lg\:… }`; the only `(max-width:799px)` rules are custom `.ha-*` (how-it-works) selectors. Measured (JS off, so no layout noise): section padding is `64px 12px` (height 858.45) at 320/375/389 and `80px 12px` (890.45) from 390 up. So `py-16` **does** take effect (<390px) — `spacing.md`'s "base `py-16` never takes effect" is wrong for <390px. Impact: with the clone's current `phone` (max 799), widths 320–389 render 80px instead of 64px; 390/768/1024/1440 are unaffected. **Do not just switch the clone's `phone` to `min-width:390px`**: I compiled it with the clone's Tailwind — a custom variant is always emitted *after* the `tablet:`/`lg:` blocks whatever order it is declared in, so `phone:py-20` would then override `tablet:py-45` at ≥800 (desktop padding 180 → 80). Safe equivalent for this unit: `@custom-variant phone { @media (min-width: 390px) and (max-width: 799px) { @slot; } }` (identical to the source wherever the same property also has a `tablet:` class, as here; other units using `phone:` with no `tablet:` counterpart — e.g. `phone:mt-9`, `phone:-mx-4` — apply at *all* widths ≥390 in the source, so grep them before changing the shared variant). I did not touch `clone/`.
2. **Lottie is client-only (`next/dynamic`, `ssr:false`) — RECON claim of Lottie-in-hero is wrong; it is here** (as the unit brief says). The clone's player must be a `"use client"` component; hydrate-time empty container ⇒ the ≥800 layout collapses (see Anti-patterns) unless a same-size placeholder svg is rendered.
3. **Playback gating spec for the Components/builder agents** (measured above): IO `{root:null, threshold:0}` on the `size-full` box, one per row, sets `data-animation-active="true|false"` (string) and play/pause; pause keeps the frame; `prefers-reduced-motion: reduce` ⇒ never active (frame 0 static). Loop period, easing and per-frame details are owned by `components.md`.
4. **Typography/Colors dependency:** heights above (h2 88/66/99, p 23.09/46.19, h3 24.30, numeral 23.09) assume `text-headline-1` 30/33, `tablet:text-headline-1-lg` 40/44, `text-headline-3` 18/24.3, `text-body` 14/23.1 — these utilities and the `--dl-*` vars (`--dl-fg`, `--dl-fg-secondary`, `--dl-fg-muted`, `--dl-bg`, `--dl-border`) are not yet in `clone/src/app/globals.css` (per `typography.md`). Source h2/h3 render in twkEverett; the clone uses `font-heading` (Space Grotesk) so headline wrapping can differ from the screenshots (check the three line-break sets above at 1440/768/390).
5. **[UNVERIFIED]** Whether `tablet:` regime widths between 800–1023 look right beyond the sample points 800/900/1023 (all measured, consistent with the class math); no screenshot exists for them (only the four captured viewports have `shot-*.png`).
6. Not verified: any behaviour when the page is zoomed/resized live across breakpoints (lottie-web `resize()`); the svg uses `preserveAspectRatio="xMidYMid meet"` inside a square box so no reflow is needed.
