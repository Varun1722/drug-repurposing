## Spacing — legibility-curve ("Biology's legibility curve")

Sources: `docs/qa/sections/legibility-curve/elements.{1440,1024,768,390}.jsonl` (cells sliced out with `grep -v aspect-square`), `custom-css.css`, four `shot-*-r0.png`, plus isolated-Playwright probes (scratchpad `legibility-curve-spacing/`: `widths.mjs`, `tips.mjs`, `cap.mjs`, `auto.mjs`, `mq.mjs`, `wide.mjs`) for widths not in the extraction (375/799/800/900/1023/1279/1920), tooltip offsets, the click-expanded caption and the live media-query definitions. All rects: `x` = page px, `y` = px from the section top (`r0`). "Collapsed" = the default one-line caption (autoplay); "expanded" = the card that appears after a marker click.

**Read Flag 1 first**: the live `phone:` variant is `@media (min-width: 390px)`, not `max-width: 799px`. It changes how a verbatim class port behaves.

### Section container

Root `r0` = `<section aria-labelledby="science-activity-title">`, class `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`. No margin, no border, no background of its own.

| viewport | padding-top/bottom | padding-left/right | inner width (`r0.0`) | section height (collapsed) | class that wins |
|---|---|---|---|---|---|
| 1440 | 96px | 16px | 1408px | 501.28px | `tablet:py-24`, `lg:px-4` |
| 1024 | 96px | 16px | 992px | 455.03px | `tablet:py-24`, `lg:px-4` |
| 800–1023 (probe: 800, 900, 1023) | 96px | **32px** | 736 / 836 / 959px | 426.59 / 437.69 / 451.44px | `tablet:py-24`, `tablet:px-8` (`lg:` not yet active) |
| 768 (and 799) | 64px | 12px | 744px (799: 775px) | 553.97px (799: 566.63px) | `phone:py-16`, `px-3` |
| 390 | 64px | 12px | 366px | 406.88px (402.1px when the caption is one line, see Vertical rhythm) | `phone:py-16`, `px-3` |
| 375 (live, below 390) | 56px | 12px | 351px | 400.4px | `py-14` (`phone:` inactive) |
| 1920 (probe) | 96px | 16px | **1440px, centred** (`x=240`) | 504.88px | `max-w-[1440px]` reached |

Inner wrapper `r0.0`: `mx-auto w-full max-w-[1440px]`, no padding of its own. The 1440 cap is only reached above a 1472px viewport (1440 + 2×16). Section height = pt + header + mb + monitor + mt + caption + pb (see Vertical rhythm).

### Component spacing

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 96px 16px (1440) | 0 | – | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` |
| Inner wrapper (`r0.0`) | 0 | auto L/R | – | `mx-auto w-full max-w-[1440px]` |
| Header row (`r0.0.0`) | 0 | bottom **20px** (1440/1024) / **16px** (768/390) | row+col **16px** | `mb-3 flex items-baseline justify-between gap-4 phone:mb-4 tablet:mb-5` |
| H2 (`r0.0.0.0`) | 0 | 0 | – | `max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3` — computed width 209.9 x 24.3 at every viewport >=390, **max-width: none** (Flag 1) |
| Range label (`r0.0.0.1`) | 0 | 0 | – | `font-mono text-body uppercase tracking-[0.14em] text-fg-muted` — 93.25 x 23.1; sits at y+3 vs the H2 only because of `items-baseline` (row height 26.09 = 3 + 23.09) |
| Monitor (`r0.0.1`) | 0 | 0 | – | `sci-monitor w-full ` (no custom CSS for `sci-monitor` / `sci-chart` in `custom-css.css`) |
| Chart box (`r0.0.1.0`) | 0 | 0 | – | `sci-chart relative min-h-[128px] phone:min-h-[152px] tablet:min-h-0 sci-animate` |
| Dim cell layer (`r0.0.1.0.0`) | 0 | 0 | **6px** (>=800) / **1px** (<800) | `grid w-full gap-[6px]` (>=800) / `grid w-full gap-px` (<800); inline `grid-template-columns:repeat(90, minmax(0, 1fr))` (>=800); repeat(44, …) <800 (44 tracks measured) |
| Bright cell layer (`r0.0.1.0.1`) | 0 | 0 | same as above | `absolute inset-0 grid w-full gap-[6px]` / `… gap-px`; inline also `clip-path:inset(0 0.00% 0 0)` |
| Cell (`r0.0.1.0.0.N`, `r0.0.1.0.1.N`) | 0 | 0 | – | `aspect-square w-full rounded-[1px]` (>=800) / `rounded-[2px]` (<800). Square from column width (derived) |
| Curve layer (`r0.0.1.0.2`, `.2.0`, svg `.2.0.0`) | 0 | 0 | – | `sci-timeline-reveal pointer-events-none absolute inset-0 z-10` > `h-full w-full` > svg `h-full w-full overflow-visible` (viewBox 0 0 100 100, preserveAspectRatio none, so it fills the chart box exactly) |
| Marker wrapper (`r0.0.1.0.3` … `.12`) | 0 | 0 | – | `absolute z-20 -translate-x-1/2 -translate-y-1/2`, inline `left:clamp(22px, X%, calc(100% - 22px));top:Y%`. 9 x 9 (content = the dot) |
| Dot (`…N.0`) | 0 | 0 | – | `sci-key-dot block h-[9px] w-[9px] rounded-full transition-[background,box-shadow,opacity] duration-150` (+ `is-active`/`is-selected`/`is-future`). Inline `animation-delay:0.25s…1.09s;--pulse-delay:0.00s…1.80s` |
| Hit button (`…N.1`, or `.2` when a tooltip is present) | 0 | 0 | – | `sci-key-hit absolute inset-[-18px] cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — 45 x 45, centred on the dot |
| Tooltip positioner (`r0.0.1.0.10.1` in the 1440 extract) | 0 | mb/mt **10px** from the dot wrapper | – | `pointer-events-none absolute z-30 hidden tablet:block` + alignment/side classes (table below). Only rendered >=800 |
| Tooltip box | **8px 12px** (`px-3 py-2`) + 1px border | 0 | **4px** between its 2 rows | `flex max-w-[min(260px,calc(100vw-1.5rem))] flex-col gap-1 whitespace-normal rounded-[5px] border border-[color:var(--sci-border)] bg-[var(--sci-panel)] px-3 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] tablet:max-w-none tablet:whitespace-nowrap` — always 68.2px tall (23.1 + 4 + 23.1 + 16 + 2) |
| Tooltip row 1 (`…10.1.0.0`) | 0 | 0 | **8px** (year ↔ title) | `flex items-baseline gap-2 font-mono text-body` |
| Tooltip row 2 | 0 | 0 | – | `text-body text-[var(--sci-fg-muted)]` (23.1 tall) |
| Tooltip arrow (`…10.1.1`) | 0 | 0 | – | `absolute size-1.5 rotate-45 border-[color:var(--sci-border)] bg-[var(--sci-panel)] …` = 6 x 6 (bbox 8.5); side variants in the tooltip table |
| Label row (`r0.0.1.1`) | 0 | top **12px** | – | `relative mt-3 hidden h-5 tablet:block` = 20px tall, `display:none` (0 tall, and no 12px margin) <800 |
| Year label (`r0.0.1.1.N`) | 0 | 0 | – | `absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 text-[var(--sci-fg-muted)] opacity-60` (selected: `text-[#ff8a3d]`, no opacity); inline `left:X%` (**no clamp**). 32.56 x 14.3, top-aligned in the 20px row |
| Caption wrapper (`r0.0.2`) | 0 | top **32px** | – | `mt-8 min-h-12` (min 48px) |
| Collapsed caption block (`r0.0.2.0`) | 0 | 0 | – | `max-w-xl` = 576px cap |
| Collapsed list (`r0.0.2.0.0`) | 0 | 0 | **8px** column | `flex flex-col gap-2 ` |
| Collapsed item (`r0.0.2.0.0.0`) | 0 | 0 | **16px** (year ↔ text) | `flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100` — 29.69 tall on one line |
| Collapsed year (`…0.0`) | 0 | 0 | – | `w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]` — fixed **56px** wide, 23.1 tall, y+5 vs the row (baseline) |
| Collapsed title+blurb wrapper (`…0.1`) | 0 | 0 | col **8px**, row **0** | `flex flex-1 flex-wrap items-baseline gap-x-2` — wraps with no row gap |
| Collapsed title / blurb | 0 | 0 | – | title `transition-colors duration-150 text-[var(--ml-fg)]` (29.69 tall); blurb `text-body text-[var(--ml-fg-muted)]` (23.1 tall, y+5) |
| Expanded card (live probe; not in the extraction) | right **40px** | 0 | col **24px** (<800) / **48px** (>=800), row **16px** | `relative grid gap-x-6 gap-y-4 pr-10 motion-safe:animate-fade-in tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12` |
| Expanded left col | 0 | 0 | – | plain `div` (352px wide >=800) > `div.flex flex-wrap items-baseline gap-x-3 gap-y-1` (year ↔ title **12px**, rows 4px) + `p.mt-2 text-body text-fg-muted` (**8px** below the row) |
| Expanded year / title | 0 | 0 | – | year `font-mono text-body-lg text-green tablet:text-headline-3` (43.2 wide); title `h3.text-headline-3 text-fg` |
| Expanded right col | 0 | 0 | – | `max-w-4xl` (896px cap) > `p.text-body text-fg-secondary tablet:text-body-lg` + link |
| Expanded source link | 0 | top **24px** (>=800) / **16px** (<800) | **6px** (text ↔ 10 x 10 icon) | `mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6` |
| Expanded close button | 0 | 0 | – | `absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-vi…` (class truncated in probe; add the same `focus-visible` set as the markers) — 44 x 44, icon svg 14 x 14 at (15,15) inside it |

**Marker positions (inline style, identical at every viewport — verified against 1440/1024/768/390 rects):**

| # | year | wrapper path | X% (`left`) | Y% (`top`) | dot rect @1440 (x, y-in-root) | tooltip alignment (>=800) |
|---|---|---|---|---|---|---|
| 1 | 1665 | `r0.0.1.0.3` | 5% | 96% | 81.9, 282.7 | left: `left-[-6px]`, above (`bottom-full mb-2.5`) |
| 2 | 1859 | `.4` | 12.777777777777777% | 92.5% | 191.4, 277.4 | left, above |
| 3 | 1869 | `.5` | 19.444444444444446% | 89% | 285.3, 272.1 | centre: `left-1/2 -translate-x-1/2`, above |
| 4 | 1953 | `.6` | 37.22222222222222% | 79.89999999999999% | 535.6, 258.4 | centre, above |
| 5 | 1977 | `.7` | 49.44444444444444% | 76.4% | 707.7, 253.1 | centre, above |
| 6 | 2001 | `.8` | 63.888888888888886% | 71.5% | 911.0, 245.7 | centre, above |
| 7 | 2012 | `.9` | 76.11111111111111% | 61% | 1083.1, 229.8 | centre, above |
| 8 | 2020 | `.10` | 87.22222222222223% | 47% | 1239.6, 208.6 | right: `right-[-6px]`, above |
| 9 | 2024 | `.11` | 93.88888888888889% | 33% | 1333.5, 187.5 | right, **below** (`top-full mt-2.5`) |
| 10 | 2026 | `.12` | 99.44444444444444% (clamped to `calc(100% - 22px)`) | 4.999999999999994% | 1397.5, 145.1 | right, **below** |

The `left` clamp `clamp(22px, X%, calc(100% - 22px))` matters only at the ends: marker 1 at 390 (5% = 18.3px → 22px) and marker 10 at every viewport (99.44% → 100% − 22px). Y% is a percentage of the chart box height, which is derived (see Sizes).

**Tooltip offsets (verified for all 10 markers at 1440, 1024 and 800; same classes at each):**

| variant | tooltip classes | measured offset from the 9px wrapper | arrow classes |
|---|---|---|---|
| left / above | `left-[-6px] bottom-full mb-2.5` | tooltip left = wrapper left − 6; tooltip bottom = wrapper top − 10 | `left-[7px] top-full -translate-y-[4px] border-b border-r` |
| centre / above | `left-1/2 -translate-x-1/2 bottom-full mb-2.5` | centred on the wrapper; bottom = wrapper top − 10 | `left-1/2 -translate-x-1/2 top-full -translate-y-[4px] border-b border-r` |
| right / above | `right-[-6px] bottom-full mb-2.5` | tooltip right = wrapper right + 6 | `right-[7px] top-full -translate-y-[4px] border-b border-r` |
| right / below | `right-[-6px] top-full mt-2.5` | tooltip top = wrapper bottom + 10 | `right-[7px] bottom-full translate-y-[4px] border-l border-t` |

Tooltip widths (nowrap, content-driven, height always 68.2): 1665 203.4 · 1859 287.3 · 1869 190.3 · 1953 259.6 · 1977 223.1 · 2001 180.1 · 2012 242.6 · 2020 235.6 · 2024 210.4 · 2026 235.6. The side/alignment split is per marker (position-based), not measured against available room: the same marker keeps the same variant at 800, 1024 and 1440.

### Vertical rhythm

**1440, collapsed (default), y from the section top:**

1. 0 → 96: section padding-top (`tablet:py-24`)
2. 96 → 122.1: header row 26.09 (H2 96 → 120.3; range label 99 → 122.1)
3. 122.1 → 142.1: **20px** = header `tablet:mb-5` (margin)
4. 142.1 → 293.3: chart box 151.19 = 10 rows × 9.72 + 9 × 6 (grid gap). Height is derived from the cells
5. 293.3 → 305.3: **12px** = label row `mt-3` (margin)
6. 305.3 → 325.3: label row `h-5` 20px (label text 305.3 → 319.6, then 5.7px empty). Monitor (`r0.0.1`) is 142.1 → 325.3 = 183.19
7. 325.3 → 357.3: **32px** = caption wrapper `mt-8` (margin)
8. 357.3 → 405.3: caption wrapper `min-h-12` = 48px (the list item itself is 29.69: 357.3 → 387.0, so 18.3px of min-height slack below it)
9. 405.3 → 501.3: section padding-bottom 96

Check: 96 + 26.09 + 20 + 183.19 + 32 + 48 + 96 = 501.28.

**All viewports (collapsed) — same order, different numbers:**

| block | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| padding-top | 96 | 96 | 64 | 64 |
| header row | 26.09 | 26.09 | 26.09 | 26.09 |
| header mb | 20 | 20 | 16 | 16 |
| chart box | 151.19 | 104.94 | 303.88 | 152.00 (min-h; grid content is 149.19) |
| label row incl. its 12px mt | 32 | 32 | 0 (`display:none`) | 0 |
| caption mt | 32 | 32 | 32 | 32 |
| caption height | 48 | 48 | 48 | 52.78 (wrapped) or 48 |
| padding-bottom | 96 | 96 | 64 | 64 |
| **section** | 501.28 | 455.03 | 553.97 | 406.88 / 402.09 |

The 390 caption is 52.78 (title line 29.69 + blurb line 23.09, wrap row-gap 0) for 1665, 1859, 1953, 1977, 2012, 2020, 2024, 2026, and 48 (min-h) for 1869 and 2001 (`auto.mjs`, 60 s sample). So the 390 section height flips between 406.9 and 402.1 as autoplay cycles. At 1440 every state is 48 / 501.3. Autoplay advances roughly every 2.5–2.9 s through the 10 years in order.

**Expanded (after a marker click) — the section grows.** Caption wrapper height at 1440: 101.4 for 1665, 1859, 1869, 1953, 1977, 2001, 2012, 2024; **131.1** for 2020 and 2026. (1859: section 554.66; 2026: section 584.34.) The card is `pr-10` + 2-col grid (352 + 48 + up to 896). Measured wrapper heights by width:

| marker | 1440 | 1024 | 800 | 768 | 390 |
|---|---|---|---|---|---|
| 1665 | 101.4 | 160.8 | 220.1 | – | – |
| 1859 | 101.4 | 131.1 | 230.7 | 157.0 | 213.8 |
| 1869 | 101.4 | 131.1 | 220.1 | – | – |
| 1953 | 101.4 | 131.1 | 220.1 | – | – |
| 1977 | 101.4 | 131.1 | 190.4 | – | – |
| 2001 | 101.4 | 131.1 | 201.0 | – | – |
| 2012 | 101.4 | 160.8 | 249.8 | – | – |
| 2020 | 131.1 | 160.8 | 249.8 | – | – |
| 2024 | 101.4 | 160.8 | 249.8 | – | – |
| 2026 | 131.1 | 160.8 | 290.1 | 180.1 | 259.9 |

Heights are text-wrap-derived (do not hardcode). Expanded internals at 1440 (1859, y in the caption): left col 25.3 (title row) + 8 (`mt-2`) + 23.1 (subtitle) = 56.4; right col p 59.4 (2 lines × 29.7) + 24 (link `tablet:mt-6`) + link line box. <800: single column — left block 60.8 (title row 29.7 + 8 + 23.1), `gap-y-4` 16, right block starts at y 76.8, link `mt-4` (16px), right `p` is `text-body` 14/23.1.

### Spacing scale detected

Unique layout-affecting values in this section, ascending (Tailwind v4: `--spacing` = 4px, so step = px / 4):

`1px` (`gap-px`, borders) · `4px (1)` · `6px (1.5)` · `7px` (arrow offset, arbitrary) · `8px (2)` · `9px` (dot, arbitrary) · `10px (2.5)` · `12px (3)` · `14px` (icon) · `16px (4)` · `18px` (hit outset, arbitrary) · `20px (5)` · `22px` (clamp inset, arbitrary) · `24px (6)` · `32px (8)` · `40px (10)` · `44px (11)` · `45px` (derived: 9 + 2×18) · `48px (12)` · `56px (14)` · `64px (16)` · `96px (24)` · fixed sizes: `128px`, `152px`, `192px (12rem, ineffective — Flag 1)`, `352px (22rem)`, `576px (max-w-xl)`, `896px (max-w-4xl)`, `1440px`.

### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y | 96 | 96 | 64 | 64 | `py-14 phone:py-16 tablet:py-24` (<390: 56) |
| Section padding-x | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` (800–1023: 32) |
| Inner width | 1408 | 992 | 744 | 366 | viewport − 2 × padding-x, cap 1440 |
| Header margin-bottom | 20 | 20 | 16 | 16 | `mb-3 phone:mb-4 tablet:mb-5` (<390: 12) |
| Cell grid | 90 × 10, 900 cells/layer | 90 × 10 | 44 × 18, 792 cells/layer | 44 × 18 | different render at exactly 800px (799 → 44 × 18, 800 → 90 × 10); DOM differs, not CSS-hidden |
| Cell gap | 6 | 6 | 1 | 1 | `gap-[6px]` vs `gap-px` (per render) |
| Cell size | 9.70 | 5.08 | 15.92 | 7.33 | (inner − (cols−1)·gap)/cols |
| Cell radius | 1 | 1 | 2 | 2 | `rounded-[1px]` vs `rounded-[2px]` (per render) |
| Chart box height | 151.19 | 104.94 | 303.88 | 152 | grid content; `min-h-[128px] phone:min-h-[152px] tablet:min-h-0` |
| Monitor height | 183.19 | 136.94 | 303.88 | 152 | chart + label row |
| Label row | 20px + 12px mt | 20 + 12 | none | none | `hidden tablet:block` |
| Tooltip | shown | shown | hidden | hidden | `hidden tablet:block` |
| Caption mt / min-h | 32 / 48 | 32 / 48 | 32 / 48 | 32 / 48 | none (constant) |
| Caption (collapsed) height | 48 | 48 | 48 | 52.78 or 48 | text wraps in 294px |
| Expanded card columns | 352 + 48 + ≤896 | same | 1 column, gap-y 16 | 1 column | `tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12` |
| Expanded link margin-top | 24 | 24 | 16 | 16 | `mt-4 tablet:mt-6` |
| Section height (collapsed) | 501.28 | 455.03 | 553.97 | 406.88 / 402.09 | sum |

Intermediate widths measured live: 800 → 426.59 (cell 2.23, chart 76.5, monitor 108.5); 900 → 437.69; 1023 → 451.44; 1279 → 483.47 (chart 133.38); 1920 → 504.88 (chart 154.78, cell 10.06). At 799 the section is 566.63 tall (the tallest collapsed height; chart 316.53).

### Sizes that behave like spacing

- **Derived, do not hardcode:** cell width = column width (`aspect-square w-full`), cell height = width, chart height = rows × cell + (rows−1) × gap, monitor height = chart + 12 + 20, marker centres = X% / Y% of the chart box, section height = sum of the blocks, H2 width (209.9, content-driven, single line), header row height (baseline alignment), collapsed-caption and expanded-caption heights (text wrap).
- **Fixed:** dot 9 × 9 (`h-[9px] w-[9px]`); hit box 45 × 45 (`inset-[-18px]`, i.e. 9 + 2 × 18); label row 20px (`h-5`); label text box 32.56 × 14.3 (11px mono, `text-label-mono`); tooltip height 68.2 (from content + `px-3 py-2` + 1px border); arrow 6 × 6 (`size-1.5`, rotated 45°, offset `-translate-y-[4px]` / `translate-y-[4px]`); year column `w-14` = 56; caption `max-w-xl` 576 / `max-w-4xl` 896 / col 1 `22rem` 352; `min-h-12` 48; close button `h-11 w-11` 44 with a 14 × 14 icon; link icon 10 × 10.
- **`sci-key-dot` ring:** `::after` is `position:absolute; inset:-3px; border:1px solid rgba(255,107,0,0.6); border-radius:9999px` (pulse ring, 15 × 15 outer). Box-shadow halos (`0 0 0 3px` / `4px` spread + blur 10–18px) are paint-only, they take no layout space.
- **Chart min-height quirk at 390:** the chart box is forced to 152 by `phone:min-h-[152px]` while the base grid's content is 149.19. The bright layer is `absolute inset-0`, so its 18 auto rows stretch to 7.5px (row pitch 8.5) while the dim layer stays at 7.34375 (pitch 8.34). Cells are still 7.33 tall (`aspect-square`), so the bright cells drift down up to ~2.7px against the dim ones by the last row (base last row y 247.9, bright last row y 250.6). It falls out of the same class strings; do not "fix" it. Only at <800 and only where the grid content is < 152px, i.e. inner width < ~373px (viewports 390–~396px); at 768 the grid content (303.9) exceeds the min-height so nothing stretches.
- **Hit-area overlaps (390):** centre-to-centre spacing is 24.4–24.8px for markers 1–3, so their 45px hit boxes overlap by ~20px horizontally (later DOM sibling wins the overlap); 8/9 overlap by 20.6; 9/10 overlap in a 2.4px vertical strip. At 1024: markers 9/10 overlap (6.4 × 15.6). 1440 and 768 have none. No spacing change is made for this on the live site.
- **Label overflow:** the last year label (`left:99.44444444444444%`, `-translate-x-1/2`, 32.56 wide) extends past the inner wrapper's right edge by ~8.5px at 1440 (label x 1399.9 → 1432.5 vs wrapper right 1424) and ~10.8px at 1024; it stays inside the section's own padding, so no horizontal scroll. Labels are not clamped (dots are).

### Tailwind mapping

| px | class(es) as used here |
|---|---|
| 1 | `gap-px`, `border` |
| 4 | `gap-1` (tooltip rows), `gap-y-1` (expanded title row), `-translate-y-[4px]`, `translate-y-[4px]` |
| 6 | `gap-[6px]` (cell grid >=800), `gap-1.5` (link icon), `size-1.5` (arrow), `left-[-6px]` / `right-[-6px]` (tooltip) |
| 7 | `left-[7px]` / `right-[7px]` (arrow) |
| 8 | `gap-2` (list rows, tooltip row 1), `gap-x-2` (title ↔ blurb), `mt-2` (expanded subtitle), `py-2` (tooltip) |
| 9 | `h-[9px] w-[9px]` (dot) |
| 10 | `mb-2.5` / `mt-2.5` (tooltip offset), `pr-10` = 40 |
| 12 | `px-3` (section <800, tooltip), `mb-3`, `mt-3` (label row), `gap-x-3` (expanded year ↔ title) |
| 16 | `px-4` (`lg:`), `mb-4` (`phone:`), `mt-4` (link <800), `gap-4` (header row, list item), `gap-y-4` (expanded grid) |
| 18 | `inset-[-18px]` (hit area) |
| 20 | `tablet:mb-5`, `h-5` (label row) |
| 22 | `clamp(22px, X%, calc(100% - 22px))` (inline) |
| 24 | `gap-x-6` (expanded grid <800), `tablet:mt-6` (link), `tablet:py-24` = 96 |
| 32 | `tablet:px-8` (800–1023), `mt-8` (caption) |
| 44 | `h-11 w-11` (close button) |
| 45 | derived (`inset-[-18px]` + 9px dot) |
| 48 | `min-h-12` (caption), `tablet:gap-x-12` (expanded grid) |
| 56 | `py-14` (<390), `w-14` (year column) |
| 64 | `phone:py-16` |
| 96 | `tablet:py-24` |
| 128 / 152 / 0 | `min-h-[128px]` / `phone:min-h-[152px]` / `tablet:min-h-0` |
| 192 | `max-w-[12rem]` (cancelled by `phone:max-w-none` at >=390) |
| 352 | `tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]` |
| 576 | `max-w-xl` |
| 896 | `max-w-4xl` |
| 1440 | `max-w-[1440px]` |

Verbatim class strings for the whole unit are quoted in the Component spacing table; port them as-is once Flag 1 is resolved.

## Flags for merge

1. **`phone:` variant conflict (blocking for a verbatim port).** README and `clone/src/app/globals.css` define `phone` as `@media (max-width: 799px)`. The live compiled stylesheet defines `.phone\:*` utilities under `@media (min-width: 390px)` (probe `mq.mjs`: `.phone\:mb-4`, `.phone\:min-h-[152px]`, `.phone\:py-16`, `.phone\:max-w-none`; consistent with the how-it-works note that its `phone:` value "reverts below ~400px"). Verified live at 375: padding 56/12, header mb 12, chart min-h 128, H2 wraps at 192px. Consequences here: (a) `max-w-[12rem] … phone:max-w-none` on the H2: live is `max-width: none` at all viewports ≥390, but with the clone's max-width:799 variant the H2 would be capped at 192px and wrap to 2 lines (48.6 tall vs 24.3) at >=800. (b) `phone:py-16 / phone:mb-4 / phone:min-h-[152px]` resolve identically at 390/768/1024/1440 either way (`tablet:` wins at >=800), and only differ below 390. Fix options: redefine `phone` as `@media (min-width: 390px)` (affects the already-built sections, whose four tested viewports are unaffected), or use `min-[390px]:max-w-none` here. Decision needed at merge.
2. **Grid is a different render, not CSS.** 900 cells per layer (90 × 10, `gap-[6px]`, `rounded-[1px]`) at >=800 vs 792 (44 × 18, `gap-px`, `rounded-[2px]`) at <800; boundary exactly 800px (799 vs 800 probed). Two identical layers (dim + bright/clipped). The builder needs a matchMedia-style switch, not just `hidden`/`tablet:` classes, because the cell count and the inline `grid-template-columns` change. (Colour/state maps and reveal are other agents' areas.)
3. **Section height is state-dependent.** Root heights in the unit brief (501/455/554/407) are the collapsed state. Clicking a marker swaps the one-line caption for an expanded card (`mt-8 min-h-12` wrapper grows to 101–290px depending on width and copy), so the section grows (e.g. 1440 / 1859: 554.7; 2026: 584.3). At 390 the collapsed height alternates 406.9 / 402.1 during autoplay (title + blurb wrap for 8 of 10 states). Autoplay steps ~2.5–2.9 s through the years in order and wraps 2026 → 1665. The expanded card is not in the extraction DOM; its class strings above come from a live probe (its close-button class string was truncated by the probe).
4. **Tooltip vs caption copy differ** for 2026: tooltip second line "1,000 candidates → ~2 hrs · $35", collapsed/expanded caption blurb "Prompt → drug candidate". Content agent should keep both.
5. **Extraction snapshots show different active markers per viewport** (2020 at 1440, 1869 at 1024/768, 1859 at 390; the shot PNGs show yet others), because autoplay was mid-cycle. Only the active marker has a tooltip element in the DOM (rendered between the dot and the button, which shifts the button's child index from `.1` to `.2`).
6. **Unverified:** the exact thresholds that pick the tooltip alignment (left/centre/right) and side (above/below). Only that the assignment is fixed per marker at 800/1024/1440 (left <=12.8%, centre 19.4–76.1%, right >=87.2%; below when Y% <=33, above at 47%). Hover-only preview of the tooltip was not tested. The 800–1023 `tablet:px-8` tier is measured (800/900/1023) but has no screenshot.
7. Label row and last dot are the only elements that reach the container edge; the last label overflows the inner wrapper by ~8.5–10.8px (inside section padding), keep `overflow` default on the section and wrapper.
