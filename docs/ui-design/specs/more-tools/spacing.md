## Spacing — More-tools

> Section: `main > *:nth-child(5)` ("More useful tools for scientists"). Source data: `docs/qa/sections/more-tools/elements.{1440,1024,768,390}.jsonl`
> (paths `r0…` below are from those files), cross-checked and extended with an isolated Playwright run
> (`scratchpad/more-tools-spacing/measure.mjs` → `measure.json`, `wide.mjs` → `wide.json`) at 1920 / 1500 / 1472 / 1440 / 1024 / 1023 / 900 / 800 / 799 / 768 / 390 / 360.
> The Playwright numbers match the static capture to ≤0.01px wherever the two overlap. All px are **computed values**.
> Site is Tailwind v4 with `--spacing: .25rem` (`docs/qa/styles.json`), so `N` in `p-N`/`mt-N`/`gap-N`/`py-45` = `N × 4px`.
> **Breakpoint reminder (README, verified):** `phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px`, all step-ups.
> **The 768 capture therefore lies in the `phone:` profile, not the `tablet:` profile** (see Flags).

### Section container

Root `r0` — `<section>` class: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`

| viewport | active variants | padding-top/bottom | padding-left/right | computed `padding` (r0) |
|---|---|---|---|---|
| 1440 | `lg:px-4`, `tablet:py-45` | **180px** | **16px** | `180px 16px 180px 16px` |
| 1024 | `lg:px-4`, `tablet:py-45` | **180px** | **16px** | `180px 16px 180px 16px` |
| 768 | `phone:py-16` only | **64px** | **12px** | `64px 12px 64px 12px` |
| 390 | `phone:py-16` only | **64px** | **12px** | `64px 12px 64px 12px` |

Un-captured profiles, measured with Playwright (so the builder gets every step of the variant chain):

| viewport | py | px | class producing it |
|---|---|---|---|
| < 390 (360 measured) | **56px** | 12px | base `py-14`, `px-3` (root height 820.97 @360) |
| 390–799 (799 measured) | 64px | 12px | `phone:py-16` |
| 800–1023 (800, 900, 1023 measured) | **180px** | **32px** | `tablet:py-45`, `tablet:px-8` (only range where `px-8` shows) |
| ≥ 1024 | 180px | 16px | `lg:px-4` overrides `tablet:px-8` (source order: phone < tablet < lg) |

Root has no fixed height: `display:block`, height is content + padding. Measured root heights: **813.875 / 844.828 / 1129.969 / 866.969** at 1440 / 1024 / 768 / 390 (= unit brief 814 / 845 / 1130 / 867 ✓).

**Inner wrapper** `r0.0` — `mx-auto w-full max-w-[1440px]` (`display:block`, no padding, no margin other than auto).
Effective width = `min(1440, viewport − 2×section-px)`:

| viewport | 1920 | 1500 | 1472 | 1440 | 1024 | 1023 | 900 | 800 | 768 | 390 | 360 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| wrapper width | 1440 | 1440 | 1440 | **1408** | **992** | 959 | 836 | 736 | **744** | **366** | 336 |
| wrapper x | 240 | 30 | 16 | 16 | 16 | 32 | 32 | 32 | 12 | 12 | 12 |

The 1440px cap first binds at viewport 1472 (1440 + 2×16); above that the wrapper is centred by `mx-auto` and the section padding stops mattering horizontally. At the 1440 capture the cap does **not** bind (content is 1408).

### Component spacing

Path / class string are verbatim from `elements.1440.jsonl`; px are computed at the viewport named. "—" = 0 / not set.

| Component (path) | padding | margin | gap (row / col) | class string |
|---|---|---|---|---|
| Section (`r0`) | 1440,1024: `180 16`; 768,390: `64 12` | — | — | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45` |
| Inner wrapper (`r0.0`) | — | auto L/R | — | `mx-auto w-full max-w-[1440px]` |
| Header grid (`r0.0.0`) | — | — | 1440: `20 / 64`; 1024: `20 / 64`; 768,390: `12 / 48` (col-gap inert, single column) | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16` |
| H2 (`r0.0.0.0`) | — | — | — | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` |
| Sub-copy wrapper (`r0.0.0.1`) | — | — | `24 / 24` (**inert**, one child) | `flex flex-col gap-6` |
| Sub-copy `p` (`r0.0.0.1.0`) | — | — | — | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` (max-width computes to 572.832px) |
| Terminal frame (`r0.0.1`) | — (border 1px `rgba(255,255,255,0.1)`, radius 6px) | **`32px 0 0 0`** | — | `mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]` |
| Terminal row (`r0.0.1.0`) | 1440,1024: `16`; 768,390: `12` (all four sides) | — | `8 / 8` (both axes, all viewports) | `flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4` |
| Command `p` (`r0.0.1.0.0`) | — | — | — | `min-w-0 break-words leading-relaxed` (line-height 17.875px = 1.625 × 11) |
| `$` span (`r0.0.1.0.0.0`) | — | — | — | `text-[var(--de-green)]` (8.1px wide incl. letter-spacing 1.54px) |
| literal space between `$` and command | — | — | — | text node, not a class: `$` ends x=41.1, command starts x=49.3 → 8.2px = 1 mono char (6.6 + 1.54 letter-spacing) |
| Command span (`r0.0.1.0.0.1`) | — | — | — | `break-all phone:break-words` |
| Caret (`r0.0.1.0.0.2`) | — | **`0 0 0 4px`** (`ml-1`); `-translate-y-px` (visual shift up 1px, no layout effect) | — | `bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]` (box 8.17 × 17.875, in flow, no whitespace before it: command ends 326.1, caret x=330 = +4) |
| Stats `p` (`r0.0.1.0.1`) | — | — | **`4 / 16`** (`gap-y-1 gap-x-4`; row-gap only visible when it wraps) | `flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]` (line-height 14.3px = 1.3 × 11) |
| Stat item span ×5 (`r0.0.1.0.1.{0-4}`) | — | — | — | (no class). Each is `<span>{num}</span>{" "}label`; the space between number and label is a literal text-node space (8.14px). "100 designs" = 11 mono chars × 8.14 = 89.5px ✓ |
| Tools frame (`r0.0.2`) | — (border 1px, radius 6px, `overflow:hidden`) | **`12px 0 0 0`** | — | `mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]` |
| Tools grid (`r0.0.2.0`) | — | **`-1px 0 0 -1px`** | — (no gap; dividers are cell borders) | `-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4` |
| Tool cell ×4 (`r0.0.2.0.{0-3}`) | 1440,1024: `32`; 768,390: `16` (all sides) | — | — (flex-col) | `flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8` |
| Icon box ×4 (`r0.0.2.0.N.0`) | — | — | — | `flex h-[50px] w-[50px] items-center justify-center rounded-[8px]` + inline `style="background-color:color-mix(in srgb, <color> 22%, #000)"` |
| Icon svg ×4 (`r0.0.2.0.N.0.0`) | — | — | — | `lucide lucide-…` with attrs `width="20" height="20"` (inline `style="color:…"`); centred in the 50px box → 15px each side |
| Text block ×4 (`r0.0.2.0.N.1`) | — | **`mt-auto`** (computed, see below) | — | `mt-auto` |
| Label `p` ×4 (`r0.0.2.0.N.1.0`) | — | — | — | `font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono` (line-height 13.75px = 1.25 × 11) |
| Title `h3` ×4 (`r0.0.2.0.N.1.1`) | — | **`8px 0 0 0`** (`mt-2`) | — | `mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` (18px / 22.5px = 1.25) |
| Link row (`r0.0.3`) | — | **`16px 0 0 0`** | — | `mt-4 flex justify-end` |
| Outbound link (`r0.0.3.0`) | — (no padding: hit area = text box 145.9 × 23.09) | — | — | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` — `href="https://index.bio.xyz" target="_blank" rel="noopener noreferrer"` |
| Arrow span (`r0.0.3.0.0`) | — | — | — | `aria-hidden="true"`, no class; text `→` 14.7 × 18; preceded by a literal space inside the `<a>` (link width 145.906 = "Open Science Index" + space + arrow) |

**Cell geometry (identical at every viewport, all derived).** Cell content-box inset from the cell's outer edge = 1px (`border-l`/`border-t`) + padding. So the icon box top-left is at cell-x + 1 + pad, cell-y + 1 + pad (1440: cell (16, 337.78) → icon (49, 370.78) ✓ rects; card 2: (367.75, 337.78) → (400.75, 370.78) ✓).
**`mt-auto` is derived**, never hard-code it: `mt-auto = cellHeight − 1 (border-t) − 2×pad − 50 (icon) − textBlockHeight`.
Text block height = 13.75 (label) + 8 (`mt-2`) + h3 = **44.25** with a one-line title, **66.75** with a two-line title (h3 = 22.5 × lines).

| viewport | cell w × h | pad | title lines (card 0 / 1 / 2 / 3) | `mt-auto` (card 0 / 1 / 2 / 3) |
|---|---|---|---|---|
| 1440 | 351.75 × 256 | 32 | 1 / 1 / 1 / 1 | 96.75 / 96.75 / 96.75 / 96.75 |
| 1024 | 247.75 × 256 | 32 | 2 / 1 / 1 / 1 | 74.25 / 96.75 / 96.75 / 96.75 |
| 768 | 371.5 × 371.5 | 16 | 1 / 1 / 1 / 1 | 244.25 (all) |
| 390 | 182.5 × 182.5 | 16 | 2 / 2 / 1 / 1 | 32.75 / 32.75 / 55.25 / 55.25 |

**Divider mechanics (spacing-critical, replicate exactly).** No `gap`, no `divide-*`. Every cell has only `border-l` + `border-t`; the grid is pulled up/left by 1px (`-mt-px -ml-px`) and the frame is `overflow-hidden` with its own 1px border. The first-row top borders and first-column left borders land on/under the frame's border and are clipped by the frame's padding-box, leaving only the inner dividers (col 2–4 left borders; row 2 top borders at <800). Consequences: grid width = frame content width + 1 (1407 in a 1406 content box @1440), frame height = grid height − 1 + 2 = **257** for a 256 grid (**744** @768, **366** @390). Cell widths = `(frameOuterWidth − 1) / cols` → 351.75 @1440, 247.75 @1024, 371.5 @768, 182.5 @390. Visible inset of the icon from the frame's inner edge is 32px (cell border clipped), 33px from the frame's outer edge.

### Vertical rhythm

Root-relative y (root top = 0) at **1440** (`measure.json`, same as `elements.1440.jsonl`):

1. `0 → 180.00` — section padding-top (`tablet:py-45`, padding).
2. `180.00 → 241.91` — **header grid**, 61.91 tall. h2 (180 → 226.39, 46.39 = 40px × 1.16) and sub-copy `p` (180 → 241.91, 2 lines × 30.96) sit **side by side**, both top-aligned (`items-start`); no vertical gap between them at ≥800.
3. `241.91 → 273.91` — **32.00** gap: `mt-8` on terminal frame (margin).
4. `273.91 → 325.79` — **terminal frame**, 51.88 = 1 + 1 + 49.88 (row: 16 + 17.875 + 16). Command line 290.91–308.79; stats line 292.69–306.99 (vertically centred by `items-center`, 1.79px offset).
5. `325.79 → 337.78` — **12.00** gap: `mt-3` on tools frame (margin).
6. `337.78 → 594.78` — **tools frame**, 257 (256 grid − 1 + 2 borders). Inside: icon 370.78–420.78; `mt-auto` gap 96.75 (420.78 → 517.53); label 517.53–531.28; +8 (`mt-2`); h3 539.28–561.78; padding-bottom 32 → 593.78.
7. `594.78 → 610.78` — **16.00** gap: `mt-4` on link row (margin).
8. `610.78 → 633.87` — link row 23.09 (line-height 1.65 × 14px = 23.1).
9. `633.87 → 813.88` — section padding-bottom 180 (padding).

Check: 180 + 61.91 + 32 + 51.88 + 12 + 257 + 16 + 23.09 + 180 = 813.88 ✓. All inter-block spacing is **margin-top on the following block** (32 / 12 / 16), except the header where the (inert at ≥800) `gap-y` applies. No flex/grid gap is used between the four stacked blocks.

Same stack at the other viewports (only heights change; margins are constant 32 / 12 / 16):

| block | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| padding-top | 180 | 180 | 64 | 64 |
| header grid (h2 → sub) | 61.91 (side by side) | 92.86 (side by side; h2 wraps to 2 lines, sub 3 lines) | 108.70 = 34.80 + **12** + 61.91 (stacked) | 205.41 = 69.59 + **12** + 123.81 (stacked; h2 2 lines, sub 4 lines) |
| → terminal (`mt-8`) | 32 | 32 | 32 | 32 |
| terminal frame | 51.88 | 51.88 | 66.17 (row 64.17 = 24 + 17.875 + 8 + 14.3) | 84.47 (row 82.47 = 24 + 17.875 + 8 + 32.59; stats wrap to 2 lines) |
| → tools (`mt-3`) | 12 | 12 | 12 | 12 |
| tools frame | 257 | 257 | 744 | 366 |
| → link (`mt-4`) | 16 | 16 | 16 | 16 |
| link row | 23.09 | 23.09 | 23.09 | 23.09 |
| padding-bottom | 180 | 180 | 64 | 64 |
| **root height** | **813.88** | **844.83** | **1129.97** | **866.97** |

Header stacking (<800): h2 y 64 → 98.80 (768) then `gap-y-3` = 12 → sub y 110.80 ✓; 390: h2 2 lines 64 → 133.59, +12 → sub 145.59 ✓.

### Spacing scale detected

Unique layout-spacing values in this unit (px, ascending) with the Tailwind step (`--spacing` = 4px):

```
1px    (border / -ml-px -mt-px offsets)
4px    (1)   ml-1, gap-y-1
8px    (2)   gap-2, mt-2
12px   (3)   px-3, p-3, mt-3, gap-y-3
16px   (4)   px-4, p-4, mt-4, gap-x-4
20px   (5)   tablet:gap-y-5   (inert: header grid is single-row at >=800)
24px   (6)   gap-6            (inert: single child)
32px   (8)   mt-8, p-8, px-8
48px   (12)  gap-x-12         (effective only 800–1023)
56px   (14)  py-14            (<390 only)
64px   (16)  py-16, lg:gap-x-16
180px  (45)  tablet:py-45
```

Non-scale / arbitrary: `50px` icon box, `20px` svg, `256px` (`min-h-64`, step 64), `48ch` (= 572.832px at 18px Geist), radii `6px` / `8px` (not spacing). Fractional spacing-like results that are **derived**, not authored: 8.14px (one mono char + 1.54px letter-spacing), 13.75 / 14.3 / 17.875 / 22.5 / 30.96 line-heights.

### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section py | 180 | 180 | 64 | 64 (56 below 390) | `py-14 phone:py-16 tablet:py-45` |
| Section px | 16 | 16 | 12 | 12 (32 only at 800–1023) | `px-3 tablet:px-8 lg:px-4` |
| Wrapper width | 1408 | 992 | 744 | 366 | `w-full max-w-[1440px]` + section px |
| Header grid columns | 672 + 672 | 464 + 464 | 744 (1 col) | 366 (1 col) | `grid-cols-1 tablet:grid-cols-2` |
| Header column-gap | 64 | 64 | 48 (inert) | 48 (inert) | `gap-x-12 lg:gap-x-16` (48 at 800–1023) |
| Header row-gap | 20 (inert) | 20 (inert) | **12 (live)** | **12 (live)** | `gap-y-3 tablet:gap-y-5` |
| Sub-copy `p` width | 572.83 | 464 | 572.83 | 366 | `max-w-[48ch]` vs column width |
| Terminal row direction | row | row | column | column | `flex-col tablet:flex-row` |
| Terminal row padding | 16 | 16 | 12 | 12 | `p-3 tablet:p-4` |
| Terminal row gap | 8 | 8 | 8 (live: cmd → stats) | 8 (live) | `gap-2` |
| Stats layout | 1 line, right-aligned (`justify-between`) | 1 line | 1 line, left | **2 lines** (3 + 2 items), row-gap 4 | `flex-wrap`, column width |
| Tools grid columns | 4 × 351.75 | 4 × 247.75 | 2 × 371.5 | 2 × 182.5 | `grid-cols-2 tablet:grid-cols-4` |
| Tool cell sizing | `aspect-auto`, `min-h 256` → 256 tall | same → 256 | `aspect-square` → 371.5 tall | `aspect-square` → 182.5 tall | `aspect-square min-h-0 tablet:aspect-auto tablet:min-h-64` |
| Tool cell padding | 32 | 32 | 16 | 16 | `p-4 tablet:p-8` |
| Tools frame height | 257 | 257 | 744 | 366 | derived (rows × cell − 1 + 2) |
| Icon box / svg | 50 / 20 | 50 / 20 | 50 / 20 | 50 / 20 | fixed, no variant |
| Terminal → tools → link margins | 32 / 12 / 16 | 32 / 12 / 16 | 32 / 12 / 16 | 32 / 12 / 16 | fixed, no variant |

Additional profiles (Playwright), for completeness:

| viewport | section (py / px) | header grid | terminal row | tools grid |
|---|---|---|---|---|
| 360 | 56 / 12 | 1 col, gap-y 12 | column, pad 12 | 2 × 167.5 squares (`mt-auto` 17.75 / 17.75 / 40.25 / 40.25) |
| 799 | 64 / 12 | 1 col, 12 | column, pad 12 | 2 × 387 squares (`mt-auto` 259.75) — cells are at their tallest here |
| 800 | 180 / 32 | 2 × 344, col-gap 48, row 20 (inert) | **row**, pad 16; command wraps to 2 lines (35.75) and stats wrap to 2 lines (32.59) → row 67.75, frame 69.75 | 4 × 183.75, 256 tall; titles wrap (cards 0, 1, 3 two-line → `mt-auto` 74.25; card 2 one-line 96.75) |
| 900 | 180 / 32 | 2 × 394, col-gap 48 | row, pad 16, no wrap (49.88) | 4 × 208.75, 256 tall |
| 1023 | 180 / 32 | 2 × 455.5, col-gap 48 | row, no wrap | 4 × 239.5, 256 tall |
| ≥1472 | 180 / 16 | 2 × 688, col-gap 64 (wrapper capped at 1440) | row | 4 × ((1440 − 1) / 4 = 359.75), 256 tall |

Terminal row un-wraps once `viewport − 98 ≥ 305.22 + 8 + 438.47` ⇒ viewport ≳ 850 (derived arithmetic; 800 wraps, 900 does not — threshold itself not sampled).

### Sizes that behave like spacing

**Fixed (hard-code as classes):**
- Icon box: `h-[50px] w-[50px]` → 50 × 50 at every viewport; radius `rounded-[8px]`. Inline `svg` is `width="20" height="20"` → centred with 15px margins (from `items-center justify-center`, not from padding).
- `tablet:min-h-64` = **256px** cell floor (≥800). It is the only reason the desktop cells are 256 tall (content needs just 32+1+50+…+32 ≈ 181.75 with a 2-line title).
- `max-w-[48ch]` on the sub-copy: computes to **572.832px** at 18px Geist. It is font-derived; port the class, do not write `572.8px`. It only binds when the column is wider than that (1440, 768).
- Frame radii `rounded-[6px]` (both frames); borders 1px `var(--de-border)` = `#ffffff1a`.
- Caret: inline-block, content `▍`, box 8.17 × 17.875 (glyph advance + 1.54 letter-spacing), always occupies space; the blink animates **opacity only** (`bento-caret`, 1.05s steps) so it never shifts layout.

**Derived (never hard-code):**
- Cell height <800: `aspect-square` with `min-h-0` — equals cell width (182.5 @390, 371.5 @768, 387 @799). `min-h-0` stops content from stretching the square. (Below ~320px the 50px icon + text block would overflow the square; not observed at ≥360.)
- Cell height ≥800: `max(256, content)`; grid rows auto-size.
- Cell width: `(frameOuterWidth − 1) / columns`.
- `mt-auto` gap in each cell (formula above) — differs card-to-card when one title wraps (1024, 390, 800).
- Tools frame height: derived from rows (257 / 744 / 366).
- Header grid height: `max(h2, sub)` side by side ≥800; `h2 + 12 + sub` stacked.
- Terminal frame height: row content + padding + 2 border (row height = 2×pad + max(cmd, stats) when row, 2×pad + cmd + 8 + stats when column).
- Command / stats widths are text-driven (305.22 / 438.47 @≥800; command `p` is full-width block when stacked).
- Section root height: sum of blocks + padding (no `min-height`, no `h-*`).
- Link hit area: no padding, no inset hit-box — the `<a>` is exactly its text box (145.906 × 23.094); the underline sits 4px below baseline (`underline-offset-4`).
- Interactivity: only the link is interactive (`hover.json`: computed-style change is colour/decoration only, no layout change). Tool cells and terminal are static `div`s; no hover spacing.

### Tailwind mapping

| px | class(es) used in this unit |
|---|---|
| 1 | `border`, `border-l`, `border-t`, `-ml-px`, `-mt-px` |
| 4 | `ml-1`, `gap-y-1` |
| 8 | `gap-2`, `mt-2` |
| 12 | `px-3`, `p-3`, `mt-3`, `gap-y-3` |
| 16 | `px-4` (`lg:`), `p-4`, `tablet:p-4`, `mt-4`, `gap-x-4` |
| 20 | `tablet:gap-y-5` (inert) |
| 24 | `gap-6` (inert) |
| 32 | `mt-8`, `tablet:p-8`, `tablet:px-8` |
| 48 | `gap-x-12` |
| 56 | `py-14` |
| 64 | `phone:py-16`, `lg:gap-x-16` |
| 180 | `tablet:py-45` (Tailwind v4 dynamic step: 45 × 4) |
| 256 | `tablet:min-h-64` |
| 50 | `h-[50px] w-[50px]` |
| 572.832 | `max-w-[48ch]` |
| 1440 | `max-w-[1440px]` |

Consolidated, copy-ready spacing classes per element (all are verbatim source classes — the clone defines the same `phone:`/`tablet:`/`lg:` variants):

```
section      px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45
wrapper      mx-auto w-full max-w-[1440px]
header grid  grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16
sub wrapper  flex flex-col gap-6
sub p        max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary
term frame   mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]
term row     flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4
cmd p        min-w-0 break-words leading-relaxed
caret        bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]
stats p      flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]
tools frame  mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]
tools grid   -ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4
tool cell    flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8
icon box     flex h-[50px] w-[50px] items-center justify-center rounded-[8px]
text block   mt-auto
label        font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono
title        mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]
link row     mt-4 flex justify-end
link         whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary
```

Assets needed: none for spacing (icons are inline lucide SVGs, `docs/qa/sections/more-tools/svgs/0.svg`–`3.svg`: database, square-dashed-mouse-pointer, video, target).

## Flags for merge

1. **768 is NOT a `tablet:` viewport.** `tablet:` starts at 800 (README, verified here: 799 and 768 render identically, 800 flips). At 768 this unit shows the *phone* profile: single-column header (gap-y 12), stacked terminal row (pad 12), 2×2 grid of **371.5px squares** with pad 16, root height 1129.97. Any layout/RECON assumption that 768 is a "tablet 4-col" layout is wrong; the 4-col layout starts at 800 (and at 800–~849 the terminal row still wraps its command and stats).
2. **Inert classes.** `tablet:gap-y-5` (header is a single row ≥800), `gap-x-12` at <800 (single column), and `flex flex-col gap-6` on the sub-copy wrapper (one child) never produce visible spacing. Port them verbatim anyway; do not "fix" them. `gap-x-12` (48px) is live only at 800–1023.
3. **Frame/divider trick** (`overflow-hidden` frame + grid `-ml-px -mt-px` + cells with only `border-l border-t`) is load-bearing for pixel accuracy (257 / 744 / 366 frame heights, 351.75 / 247.75 / 371.5 / 182.5 cell widths). Components/Layout must not replace it with `gap` + `divide-*`.
4. **`mt-auto` is derived** and varies per card when a title wraps (1024, 800, 390); don't hard-code. Likewise `aspect-square` (<800) and `min-h-64` (≥800) define card height.
5. **Layout stability confirmed** (1440, sampled every 250ms for 6s after scrolling the section into view, plus the load-time capture): command text, stats text, terminal height (51.88) and root height (813.88) never change — no typing effect and no count-up, so no layout shift; only the caret's `opacity` toggles (0/1) and `data-animation-active` flips `false → true` once the section is in view (the paused/running rule is in `custom-css.css`). Typography/Components agents own the wording of that behaviour; spacing needs nothing dynamic.
6. Whitespace facts the builder needs for pixel parity: one literal space between `$` and the command (8.14px); **no** space between the command and the caret (only `ml-1`); one literal space between each stat number and its label; one literal space before the `→` in the link.
7. `letter-spacing` on `text-label-mono` computes to **1.54px** (0.14em × 11px) — it contributes to every mono width above (Typography should confirm the token; spacing numbers assume it).
8. The 800–1023 profile was **not** in the extracted JSONL; its values above come from my Playwright run (`measure.json`). The ~850 wrap threshold for the terminal row is derived arithmetic, not sampled. Section root heights other than the four captured (e.g. 893.66 @800, 820.97 @360, 1160.97 @799) are also from that run.
9. RECON.md row 3 lists this section at 3478–4322 (844 tall) — consistent with the 1024 root height (844.83); the 1440 root is 813.88 (unit brief: 3610–4424).
