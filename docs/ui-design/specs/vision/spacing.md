## Spacing — Vision

> Section: `main > *:nth-child(3)` ("The vision: from a design on screen to a vial in your hand."), root path `r0`.
> Sources: `docs/qa/sections/vision/elements.{1440,1024,768,390}.jsonl` (computed style + `rect`, `y` relative to the section top),
> plus an isolated-Playwright probe of the live site at 390/768/799/800/900/1023/1024/1440/1920 (scratch: `.../scratchpad/vision-spacing/probe*.mjs`).
> All px are **computed** values. Every class string below is verbatim from the data and ports over unchanged (`tablet:` >= 800px, `phone:` <= 799px, `lg:` >= 1024px; verified live at 799 vs 800 and 1023 vs 1024).
> The section element itself has **no background** (`rgba(0,0,0,0)`); page bg is `rgb(5, 6, 8)` = `--dl-bg` `#050608`.

### Section container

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

### Component spacing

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

### Vertical rhythm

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

### Spacing scale detected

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

### Responsive spacing changes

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

### Sizes that behave like spacing

- **Graphic box (72 / 84)** — the size is a *clamp*, not a set width: `w-full max-w-[72px] tablet:max-w-[84px] aspect-square`. Height is derived from width by `aspect-square` (do not add a height). Inner holders are `size-full`; the SVG is `width:100%; height:100%` with viewBox 208x208 (scale 84/208 = 0.404 at >=800, 72/208 = 0.346 below).
- **The 84px box only exists because the lottie SVG gives the `auto` grid track an intrinsic size.** The third track is `auto` and the box is `w-full` (a percentage of a shrink-to-fit cell), so the track's width comes from the SVG's intrinsic 208px (`width="208"`), which `max-w-[84px]` then clamps. Probed live at 1440: with the SVG removed (empty container, i.e. what a React client component renders before lottie-web mounts), the track collapses to **0px** (`40px 1320px 0px`), the graphic cell to 0x0, and the row height drops from 117 to **88.39px** (text 55.39 + 32 + 1) — the row would jump by 28.6px and the text column would widen by 84 + 24px once the animation mounts. With the SVG present but `width`/`height` attributes removed (viewBox only) the layout is unchanged (84px). At <800 the cell spans the full row, so no collapse there (72x72 holds either way).
  **Builder rule:** give the box a definite width at >=800 so the layout does not depend on lottie having mounted. Verified live (emulated by inline `width:84px` on the box with the SVG removed): adding `tablet:w-[84px]` to the box's class string (i.e. `aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:w-[84px] tablet:max-w-[84px]`) reproduces columns `40px 1236px 84px`, cell 84x84, row 117px at 1440 and the untouched 72x72 / 199.48px row at 390. (Alternative: `tablet:min-w-[84px]`.) Also keep the lottie mount synchronous with SSR-reserved space so there is no CLS at <800 either (the 72px box is definite there via `aspect-square` + `max-w`, so it is fine).
- **Row height** is derived, never fixed: >=800 it is set by the 84px graphic (the text column is only 55.39px tall), so any change to the graphic size changes the row pitch. <800 it is text-row + 16 + 72 + 16 padding x2 + 1 border.
- **Number column** = `2.5rem` = 40px fixed track; the digits are 14px mono (8.41px each, 16.81px for two) inside it. The invisible "01" ghost span exists purely so the cell has height; the visible digits are `absolute left-0 top-0`.
- **Text column** is `1fr` with `min-w-0` (so long copy can't blow out the track): 1236 @1440, 820 @1024, 688 @768, 310 @390 — derived from the viewport.
- **Hit targets**: none. Rows are plain `<li>` (no `<a>`/`<button>`, no `inset-[-Npx]` hit areas, no hover style change).
- **min-heights / aspect ratios**: only `aspect-square` (1 / 1) on the graphic box. No `min-h-*`.
- **`shrink-0`** appears on the number cell and graphic box; it is a no-op inside these grid items but harmless to keep.

### Tailwind mapping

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

## Flags for merge

- **[Layout/Components] Auto-column collapse:** see "Sizes that behave like spacing". Without an intrinsic-size child (lottie not yet mounted, or a placeholder div) the >=800 graphic column is 0px wide and rows are 88.39px tall instead of 117. Use the recommended `tablet:w-[84px]` addition (verified equivalent) or reserve the space with a sized placeholder. The verbatim class string alone is **not** safe in a client-rendered lottie component.
- **[Typography/builder] Missing utilities in the clone:** `clone/src/app/globals.css` does not define `text-headline-1` (30px / 33px / -0.6px), `text-headline-1-lg` (40px / 44px / -0.8px), `text-headline-3` (18px / 24.3px), `text-body` (14px / 23.1px), or the `--dl-*` vars (`--dl-fg #c9d4e4`, `--dl-fg-secondary #939aa6`, `--dl-fg-muted #939aa6`, `--dl-bg #050608`, `--dl-border #c9d4e414`). The spacing above assumes those line-heights (h2 88/66/99px, description 23.09/46.19px). If the line-heights differ, every height in the rhythm section shifts.
- **[Layout] Wrapping drives the 390 height:** the description `p` wraps to 2 lines at 390 (310px column) for rows 1–3 ("Model a target… fold on screen.", "BIOS hardware… unattended.", "A validated candidate… loop closes."), and the H2 wraps to 3 lines. At 768 the descriptions are one line and the H2 is two lines. Breakpoint at exactly 800px verified; section px is 32px between 800 and 1023 (not present in the four captures).
- **[Layout] Row order/placement:** `row-start-1` on the number cell and text column keeps them on row 1 at <800 while the graphic cell (no row-start below `tablet`) auto-places on row 2, spanning both columns and left-aligned — that is what puts the graphic *below* the text on mobile.
- **[Colors] Border:** `rgba(201, 212, 228, 0.08)` (= `--dl-border`, `#c9d4e414`); graphic box bg `rgb(5, 6, 8)` = same as page bg (invisible box, only the radius/clip matters).
- **[Components] Lottie:** `svg` root attrs are lottie-web SVG-renderer defaults (`viewBox 0 0 208 208`, `width/height 208`, `preserveAspectRatio xMidYMid meet`, style `width:100%; height:100%; transform: translate3d(0,0,0)`), so `lottie-web` with default `rendererSettings` reproduces the intrinsic size the auto column relies on; the holder carries `data-animation-active="false"` in the static capture (playback control is the Components agent's domain).
- **Not verified:** `docs/RECON.md` was not cross-checked. Nothing conflicts with the unit brief; the brief's row heights (848 / 848 / 788 / 890) are reproduced exactly by the arithmetic above.
