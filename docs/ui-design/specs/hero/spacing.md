## Spacing — Hero

> Unit `hero` = `#hero > section.glass-stage` (`aria-label="Hero"`). Source data: `docs/qa/sections/hero/elements.{1440,1024,768,390}.jsonl`
> (viewports 1440×900, 1024×900, 768×1024, 390×844), `dom.html`, `custom-css.css`, `anims.json`, `docs/qa/styles.json`.
> The four extraction viewports skip the whole 800–1023 px band (768 is `phone:`, 1024 is `lg:`), and the section height
> depends on viewport *height*, so I also probed the live site with an isolated Playwright script at 23 viewport sizes
> (widths 390/500/640/767/768/799/800/900/1023/1024/1280/1440/1920, heights 500–1500). Those measurements are marked **[probe]**.
> All numbers are computed px. Paths `r0…` are from the elements files. Shorthand: `C = r0.1.0.1.0.0` (the featured-news card wrapper).

### Section container

Three layers matter: the `section` root, the absolutely-positioned background stack (`r0.0`, no spacing of its own), and the
foreground content layer `r0.1` (which carries the real padding and the height).

| Property | 1440 | 1024 | 800–1023 **[probe @800/900/1023]** | 768 | 390 | Class producing it |
|---|---|---|---|---|---|---|
| Root `r0` padding-top | 12px | 12px | 12px | 12px | 12px | `pt-3` (no `pb`, so bottom padding is 0) |
| Root `r0` padding-left/right | 16px | 16px | 32px | 12px | 12px | `px-3 tablet:px-8 lg:px-4` |
| Root height | 802px | 802px | 802px (@900 tall) | 926px | 746px | derived — see below |
| Content layer `r0.1` padding-top/bottom | 40px | 40px | 40px | 32px | 32px | `py-6 phone:py-8 tablet:py-10` (base `py-6` = 24px is **dead**: `phone:` + `tablet:` cover every width) |
| Content layer `r0.1` padding-left/right | 16px | 16px | 32px | 12px | 12px | `px-3 tablet:px-8 lg:px-4` |
| Content layer height | 790px | 790px | 790px | 914px | 734px | `h-[clamp(540px,calc(100svh-110px),1080px)]` then `supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Total side inset (root px + layer px) | 32px | 32px | 64px | 24px | 24px | sum of the two rows above |
| Grid `r0.1.0` width | 1376px | 960px | 772px @900 (672 @800, 895 @1023) | 720px | 342px | `mx-auto w-full max-w-[1440px]` (= viewport − total side inset, until the 1440 cap binds) |
| Grid `r0.1.0` height | 710px | 710px | 710px | 850px | 670px | derived: layer height − 2 × layer padding-y |

- **Root section height is NOT fixed. It is `12px + clamp(540px, 100dvh − 110px, 1080px)`** (12 = root `pt-3`; the layer has `items-stretch` so the grid fills it). The 802/926/746 above exist only because the extraction viewports were 900/1024/844 px tall. **[probe, width 1440]**:

  | viewport height | 500 | 600 | 700 | 900 | 1000 | 1190 | 1300 | 1500 |
  |---|---|---|---|---|---|---|---|---|
  | root height | 552 | 552 | 602 | 802 | 902 | 1092 | 1092 | 1092 |

  (min 540 layer → 552 total; max 1080 layer → 1092 total; linear `vh − 98` in between.) Use the two class strings verbatim (the `supports-[height:100dvh]:` variant replaces `svh` with `dvh` in every modern browser; Tailwind v4 emits the `@supports` rule natively). Do not put a `min-height`/`height` on the `section` itself.
- **Inner wrapper**: `mx-auto grid w-full max-w-[1440px]` (`r0.1.0`). The 1440 cap only binds when the viewport is > 1504 px (1440 + 2×32): **[probe @1920×1080]** grid x=240, w=1440, section height 982. At 1440 the grid is 1376 wide, so the cap is inactive.
- **Background stack** `r0.0`: `hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` → spans the full section height (0–802, including the 12px top padding) and `100vw` width, centered (`left: 720px`, `width: 1440px`, `right: −720px` at 1440). Every child is `absolute inset-0` (fills 1440×802) — no padding/margin. Root padding does **not** inset the background because `absolute` positions against the padding box.
- The nav (separate unit, fixed, 50px) overlays the top of this section; nothing in the hero compensates for it with padding. Grid top is at y=52 at ≥800px (12+40) and y=44 below 800px (12+32).

### Component spacing

Widths/heights are at 1440 unless stated; “box” = `rect` from `elements.1440.jsonl`.

| Component (path) | box (w×h @1440) | padding | margin | gap | class string |
|---|---|---|---|---|---|
| Section `r0` | 1440×802 | `12px 16px 0px 16px` | 0 | — | `glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4` |
| Background wrapper `r0.0` | 1440×802 | 0 | 0 | — | `hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` |
| BG layers `r0.0.0`, `r0.0.1`, `r0.0.2`, `r0.0.3` and their descendants (`r0.0.0.0` mesh, `r0.0.1.0` morph, `r0.0.1.0.1` fog, `r0.0.3.0` symbol backdrop) | 1440×802 | 0 | 0 | — | `absolute inset-0 z-[1]` / `absolute inset-0 z-[2]` / `absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]` / `absolute inset-0 z-[4]`; mesh `pointer-events-none absolute inset-0 z-1`; morph `hero-matrix-morph absolute inset-0`; fog `hero-matrix-fog pointer-events-none absolute inset-0`; backdrop `hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center` |
| Canvases `r0.0.0.0.0.0` (mesh), `r0.0.1.0.0` (rain) | 1440×802 | 0 | 0 | — | rain: `hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full`; mesh canvas has no class (its wrapper has inline `width:100%;height:100%`, canvas is `position:absolute; z-index:-1`, CSS size = wrapper) |
| Symbol sizer `r0.0.3.0.0` | 610.5×673.67 | 0 | 0 | — | `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto` + inline `aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)` |
| Symbol svg `r0.0.3.0.0.0` | 610.5×673.67 (layout box; rotates) | 0 | 0 | — | `h-full w-full` + inline `transform-origin:45.4% 50.3%`; viewBox `0 0 29 32` |
| Content layer `r0.1` | 1408×790 (x=16,y=12) | `40px 16px 40px 16px` | 0 | — | `relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Grid `r0.1.0` | 1376×710 (x=32,y=52) | 0 | 0 auto (`mx-auto`) | `rowGap 48px`, `columnGap 40px` (col-gap only ≥1024) | `mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10` |
| Left column `r0.1.0.0` | 786×710 (`span 7`) | `0 0 72px 0` (≥1024 only) | 0 | — | `flex flex-col justify-end lg:col-span-7 lg:pb-[72px]` |
| `h1` `r0.1.0.0.0` | 786×180 | 0 | 0 | — | `text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl` (60px / lh 60px @≥1024) |
| sr-only span `r0.1.0.0.0.0` | 1×1 | 0 | `−1px` all sides | — | `sr-only` (stock Tailwind: absolute, 1×1, overflow hidden, clip) |
| Visual copy `r0.1.0.0.0.1` | 786×180 | 0 | 0 | — | `block` (aria-hidden) |
| `.hero-row` `r0.1.0.0.0.1.{0,1,2}` | 786×60 each | 0 | 0 | — | custom CSS (`custom-css.css`): `display:grid; grid-template-rows:1fr` (start state `0fr` during load animation) |
| `.hero-row-clip` `…1.{0,1,2}.0` | 786×68.39 (box) → contributes 60 to layout | `0 0 8.4px 0` (`0.14em` × 60px) | `0 0 −8.4px 0` (`−0.14em`) | — | custom CSS: `min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden` |
| `.hero-row-inner` `…1.{0,1,2}.0.0` | 786×60 | 0 | 0 | — | custom CSS: `display:block` |
| Word wrappers `inline-block whitespace-nowrap`, `.hero-letter` | letter widths vary; h=60 | 0 | 0 | — | `inline-block whitespace-nowrap` / custom `.hero-letter{display:inline-block}`; words separated by a literal space text node |
| Subtitle `p` `r0.1.0.0.1` | 576×50.375 | 0 | `24px 0 0 0` | — | `hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl` (18px / lh 25.2px) |
| `br` `r0.1.0.0.1.0` | 0×23 | — | — | — | `hidden tablet:block` |
| Right column `r0.1.0.1` | 550×710 (`span 5`) | `0 0 40px 0` (≥1024 only) | 0 | — | `flex flex-col justify-end lg:col-span-5 lg:pb-[40px]` |
| Pointer wrapper `r0.1.0.1.0` | 550×130 | 0 | 0 | — | `pointer-events-auto` |
| Card wrapper `C` (`r0.1.0.1.0.0`) | 384×130 | 0 | `0 0 0 166px` (auto, ≥1024 only) | — | `w-full lg:ml-auto lg:max-w-sm` |
| Label wrapper `C.0` | 384×24 | 0 | `0 0 12px 0` | — | `mb-3` (its 24px height = inherited body `line-height:24px`, see below) |
| Label span `C.0.0` | 105.8×14 | 0 | 0 | — | `font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]` (11px, lh 14.3px, ls 1.54px) |
| Card row `C.1` | 384×94 | 0 | 0 | `8px` (row+col) | `flex items-stretch gap-2` |
| Card link `C.1.0` (`a`) | 330×94 | `8px` all sides + `1px` border | 0 | — | `group flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] p-2 backdrop-blur-md transition-colors hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]`; `href="/blog/designing-medicine-one-binder-at-a-time"` |
| Card inner row `C.1.0.0` | 312×76 | 0 | 0 | `12px` | `flex min-w-0 flex-1 items-start gap-3 hero-featured-in-right` (rest transform `translate(0)`; animation `0.62s cubic-bezier(0.65,0,0.35,1) both`, from `translate(32px)`) |
| Thumbnail box `C.1.0.0.0` | 64×64 | 0 | 0 | — | `relative aspect-square w-16 shrink-0 overflow-hidden rounded-md` |
| Thumbnail `img` `C.1.0.0.0.0` | 64×64 | 0 | 0 | — | `object-cover transition-transform duration-500 group-hover:scale-[1.04]` + Next `fill` inline style `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent` |
| Text column `C.1.0.0.1` | 236×76 | 0 | 0 | `4px` | `flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1` |
| Title `C.1.0.0.1.0` | 236×38.5 (2 lines) | 0 | 0 | — | `line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]` (14px, lh 19.25px) |
| Excerpt `C.1.0.0.1.1` | 236×33 (2 lines) | 0 | 0 | — | `line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]` (12px, lh 16.5px) |
| Stepper box `C.1.1` | 46×94 | `1px` border only | 0 | — | `flex shrink-0 flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] backdrop-blur-md` |
| Next button `C.1.1.0` (`›`) | 44×45.5 | `0 10px` | 0 | — | `grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` (`aria-label="Next featured item"`) |
| Divider `C.1.1.1` | 44×1 | 0 | 0 | — | `h-px bg-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]` (`aria-hidden`) |
| Prev button `C.1.1.2` (`‹`) | 44×45.5 | `0 10px` | 0 | — | identical class string to Next (`aria-label="Previous featured item"`) |
| Arrow glyph spans `C.1.1.0.0`, `C.1.1.2.0` | 5.3×16 | 0 | 0 | — | (no class; 16px font, lh 16px from `text-base leading-none`); centered by `place-items-center` in a 24px grid column (= 44 − 2×10) |

### Vertical rhythm

**Left column, 1440 (bottom-anchored: `justify-end` + `lg:pb-[72px]`)** — y measured from section top (`rect`, ±0.05):

1. Section top y=0 → content layer top y=12: **12px** — root `pt-3` (padding).
2. Layer top 12 → grid top 52: **40px** — layer `py-10` (padding-top).
3. Grid top 52 → `h1` top 435.625: **383.625px** — *derived free space* (column is `justify-end`; changes with viewport height, never set explicitly).
4. `h1` 435.625 → 615.625: **180px** = 3 × 60px rows (`line-height: 60px`). Each `.hero-row-clip` adds `padding-bottom:0.14em` (8.4px) and cancels it with `margin-bottom:-0.14em`, so net contribution is exactly 60px per row; the 8.4px is only extra clip room for descenders (`g`, `p`) inside `overflow:hidden`.
5. `h1` bottom 615.625 → subtitle top 639.625: **24px** — `p` `mt-6` (`tablet:mt-6`), margin-top on the paragraph (not gap, not padding).
6. Subtitle 639.625 → 690.0: **50.375px** = 2 lines × 25.2px (`text-body-lg leading-[1.4]`, forced 2 lines at ≥800px by `<br class="hidden tablet:block">`).
7. Subtitle bottom 690 → grid bottom 762: **72px** — column `lg:pb-[72px]` (padding-bottom).
8. Grid bottom 762 → section bottom 802: **40px** — layer `py-10` (padding-bottom).

**Right column, 1440 (bottom-anchored: `justify-end` + `lg:pb-[40px]`)**:

1. Grid top 52 → label wrapper top 592: **540px** — derived free space.
2. Label wrapper 592 → 616: **24px** tall — **not** padding: the wrapper `mb-3` div is a block containing one inline `<span>` (11px text), so its height is the *inherited body line-height* (`16px × 1.5 = 24px`, `docs/qa/styles.json` body `lineHeight: 24px`). The span's 14px box sits at y=598 (6px inside). To reproduce, leave the wrapper's line-height inherited (don't set `leading-*` on it and don't put `text-[11px]` on the div).
3. Wrapper bottom 616 → card row top 628: **12px** — `mb-3` (margin-bottom on the label wrapper).
4. Card row 628 → 722: **94px** = `p-2` 8+8 + `border` 1+1 + inner row 76 (`min-h-[4.75rem]` on the text column; content is 75.5px at 1440 so the min-height wins and leaves 0.5px slack under the excerpt).
5. Card bottom 722 → grid bottom 762: **40px** — column `lg:pb-[40px]`.
6. Grid bottom 762 → section bottom 802: **40px** — layer `py-10`.

Cross-column: subtitle bottom (690) sits **32px** above the card-row bottom (722) because pb 72 vs pb 40.

**Inside the card, 1440** (x): a-left 1024 → border 1 → padding 8 → thumbnail 1033–1097 (64) → `gap-3` 12 → text 1109–1345 (236) → padding 8 → border 1 → a-right 1354 → `gap-2` 8 → stepper 1362–1408 (46). (y): a-top 628 → border 1 + padding 8 → content top 637; title 637–675.5; `gap-1` 4; excerpt 679.5–712.5; text column ends 713; + padding 8 + border 1 = 722. Thumbnail (64px) is `items-start`, so it sits at the top of the 76px row (637–701), 12px short of the column bottom.
**Stepper, y**: border 1 → button 629–674.5 (45.5) → divider 674.5–675.5 (1) → button 675.5–721 (45.5) → border 1 → 722. The two buttons split the leftover height equally via `grow` (94 − 2 − 1 = 91 → 45.5 each); `min-h-11` (44px) is only the floor.

**Horizontal rhythm, 1440**: 0 → 16 (root px) → 32 (layer px). Left column x 32–818 (786 = 7 cols) → column-gap 40 → right column x 858–1408 (550 = 5 cols) → 32 (layer px + root px) → 1440. 12 columns × 78px + 11 × 40px = 1376 ✓. Card wrapper is `max-w-sm` (384px) pushed right with `ml-auto` (166px).

**Stacked layout (<1024) — values that differ** (768×1024 probe = 768 data; 390×844 = 390 data):

| | 768 | 390 |
|---|---|---|
| root pt | 12 | 12 |
| layer py | 32 | 32 |
| grid top / height | y=44 / 850 | y=44 / 670 |
| grid rows | 441.125 + 48 gap + 360.875 | 351.125 + 48 gap + 270.875 |
| `h1` top → bottom | 274.875 → 414.75 (139.875 = 3 × 46.625) | 184.875 → 324.75 |
| `h1` → subtitle | `mt-5` 20px | 20px |
| subtitle | 434.75 → 485.125 (50.375) | 344.75 → 395.125 |
| subtitle bottom → label top | 278.875 = 48 gap + 230.875 row slack (derived) | 188.875 = 48 + 140.875 (derived) |
| label wrapper | 764 → 788 (24) | 584 → 608 |
| `mb-3` | 12 | 12 |
| card row | 800 → 894 (94) | 620 → 714 |
| card bottom → section bottom | 32 (layer pb) | 32 |

How the two rows are sized: the grid is `grid-cols-1` with two auto rows, `items-end`, and the grid has a definite height (layer height − padding). `align-content` is the default (`normal` = stretch), so the leftover height (total − content − 48 gap) is split **equally** between the two auto rows, and each column's content is bottom-aligned in its row. E.g. 768: free = 850 − (210.25 + 130) − 48 = 461.75 → 230.875 added to each row (210.25 + 230.875 = 441.125 ✓, 130 + 230.875 = 360.875 ✓). Do not hardcode the gap between headline and news — it is derived from viewport height.

Transient (final state above is what matters): during the load animation the `h1` box grows 0 → 60 → 120 → 180px (rows open via `hero-row-open`, `grid-template-rows: 0fr → 1fr`, 0.46s, delays 60ms / 1102ms / 2296ms) while its **bottom edge stays put** (column is bottom-anchored), so its top edge moves up; the subtitle and card keep fixed positions throughout (their layout boxes are constant — subtitle only fades, card inner row only translates `32px → 0`). **[probe]** at 1440: `h1` top 611.7 (h 3.9) → 587 (28.6) → 555.6 (60) → 495.9 (119.7) → 435.6 (180); subtitle stayed at y=639.6, card at y=628.

### Spacing scale detected

Base unit: `--spacing: 0.25rem` (4px) (`docs/qa/styles.json`). Unique spacing-relevant values, ascending:

- `1px` — borders (`border`), divider (`h-px`), sr-only 1×1
- `4px` (1) — card text `gap-1`
- `6.16px` / `7.84px` / `8.4px` — `.hero-row-clip` `0.14em` at 44px / 56px / 60px font (em-derived, not on the scale)
- `8px` (2) — `p-2` card padding, `gap-2` card↔stepper
- `10px` (2.5) — `px-2.5` stepper buttons
- `12px` (3) — `pt-3`, `px-3` (root + layer, <800px), `mb-3` label, `gap-3` thumb↔text
- `16px` (4) — `lg:px-4` (root + layer, ≥1024px)
- `20px` (5) — `mt-5` subtitle (<800px)
- `24px` (6) — `tablet:mt-6` subtitle (≥800px); inherited line-height that sizes the label wrapper
- `32px` (8) — `tablet:px-8` (root + layer, 800–1023px), `phone:py-8` layer padding (<800px)
- `40px` (10) — `tablet:py-10` layer padding (≥800px), `lg:gap-x-10` column gap, `lg:pb-[40px]`
- `44px` (11) — `min-h-11 min-w-11` stepper buttons
- `48px` (12) — `gap-y-12` grid row gap
- `64px` (16) — `w-16` thumbnail
- `72px` (18) — `lg:pb-[72px]` (arbitrary in source)
- `76px` (19) — `min-h-[4.75rem]` (arbitrary in source)
- max-widths: `384px` (`max-w-sm`), `448px` (`max-w-md`), `576px` (`max-w-xl`), `1440px` (`max-w-[1440px]`)
- fluid: `88vw`, `84%`, `clamp(540px, 100dvh − 110px, 1080px)`

### Responsive spacing changes

Breakpoints (clone already defines them): `phone:` = ≤799px, `tablet:` = ≥800px, `lg:` = ≥1024px. The **800–1023** column is **[probe]** (measured at 900 unless noted); 1024/1440 are extraction data.

| Element | 1440 | 1024 | 800–1023 | 768 | 390 | causing variant |
|---|---|---|---|---|---|---|
| Root padding (top / x) | 12 / 16 | 12 / 16 | 12 / 32 | 12 / 12 | 12 / 12 | `pt-3 px-3 tablet:px-8 lg:px-4` |
| Root height | 802 | 802 | 802 (@900 tall) | 926 | 746 | `vh − 98`, clamped 552…1092 |
| Layer padding (y / x) | 40 / 16 | 40 / 16 | 40 / 32 | 32 / 12 | 32 / 12 | `phone:py-8 tablet:py-10`; `px-3 tablet:px-8 lg:px-4` |
| Layer height | 790 | 790 | 790 | 914 | 734 | `h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Grid width | 1376 | 960 | 772 | 720 | 342 | viewport − side inset |
| Grid columns | 12 (78px each) | 12 (43.328px each) | 1 col | 1 col | 1 col | `grid-cols-1 lg:grid-cols-12` |
| Grid column-gap / row-gap | 40 / 48 | 40 / 48 | — / 48 | — / 48 | — / 48 | `lg:gap-x-10`, `gap-y-12` (row-gap only visible when stacked) |
| Grid `align-items` | stretch | stretch | end | end | end | `items-end lg:items-stretch` |
| Grid rows | 710 | 710 | 388.844 + 273.156 | 441.125 + 360.875 | 351.125 + 270.875 | auto rows share free space equally |
| Left column width / pb | 786 / 72 | 543.328 / 72 | 772 / 0 | 720 / 0 | 342 / 0 | `lg:col-span-7 lg:pb-[72px]` |
| Right column width / pb | 550 / 40 | 376.656 / 40 | 772 / 0 | 720 / 0 | 342 / 0 | `lg:col-span-5 lg:pb-[40px]` |
| `h1` size / height | 60px·60 / 180 | 60px·60 / 180 | 56px·57.12 / 171.33 | 44px·46.64 / 139.875 | 44px·46.64 / 139.875 | `text-display phone:text-display-md tablet:text-display-lg lg:text-display-xl` (always exactly 3 rows) |
| `.hero-row-clip` pad-bottom / margin-bottom | 8.4 / −8.4 | 8.4 / −8.4 | 7.84 / −7.84 | 6.16 / −6.16 | 6.16 / −6.16 | `0.14em` of h1 font-size |
| Subtitle `mt` | 24 | 24 | 24 | 20 | 20 | `mt-5 tablet:mt-6` |
| Subtitle max-w / width | 576 / 576 | 576 / 543.328 | 576 / 576 | 448 / 448 | 448 / 342 | `max-w-md tablet:max-w-xl` |
| Subtitle `<br>` | block | block | block | none | none | `hidden tablet:block` |
| Card wrapper width (`ml`) | 384 (166) | 376.656 (0) | 772 @900 (0) | 720 (0) | 342 (0) | `w-full lg:ml-auto lg:max-w-sm` |
| Card link `a` width | 330 | 322.656 | 718 @900 | 666 | 288 | wrapper − 8 − 46 |
| Text column width | 236 | 228.656 | 624 @900 (computed) | 572 | 194 | `a` − 18 border/padding − 64 − 12 |
| Title lines / height | 2 / 38.5 | 2 / 38.5 | [UNVERIFIED — 1 line expected at ≥600px text width] | 1 / 19.25 | 2 / 38.5 | `line-clamp-2` + column width |
| Excerpt height | 33 | 33 | 33 (2 lines, from `line-clamp-2`; long copy always fills 2 lines) | 33 | 33 | `line-clamp-2` |
| Card row height | 94 | 94 | 94 | 94 | 94 | `min-h-[4.75rem]` floor (constant) |
| Stepper (w × h) / buttons | 46×94 / 44×45.5 | same | same | same | same | fixed by `min-w-11`, stretch, `grow` |
| Card bottom → section bottom | 80 (40+40) | 80 | 40 (layer pb only) | 32 | 32 | `lg:pb-[40px]` + `py-10`; `py-8` |
| Symbol sizer (w × h) | 610.5 × 673.67 | 610.5 × 673.67 | 792 × 873.92 @900 | 675.83 × 745.73 | 343.19 × 378.69 | `w-[88vw]` (<1024, h via aspect 29/32) / `lg:h-[84%] lg:w-auto` |
| Symbol translate (px) | −277.167, −338.857 | −277.167, −338.857 | −359.568, −439.583 @900 | −306.826, −375.104 | −155.807, −190.48 | inline `translate(-45.4%, -50.3%)` (of own size) |
| Rain canvas `r0.0.1.0` wrapper | present | present | present | present | **absent** | JS-gated, threshold between 767 (absent) and 768 (present) **[probe]** |

### Sizes that behave like spacing

Fixed (safe to hardcode as classes):
- Thumbnail: `w-16` + `aspect-square` = 64×64 at every viewport; `img` fills it (`object-cover`, Next `fill`).
- Stepper buttons: `min-h-11 min-w-11` = 44px touch-target floor; stepper box is always 46px wide (44 + 2 border). Each button's height (45.5) is derived from `grow` — do not hardcode 45.5.
- Card text column floor: `min-h-[4.75rem]` = 76px → the card link is always exactly 94px tall (76 + 16 + 2) regardless of title line count.
- No `inset-[-Npx]` extended hit areas exist in this section. The card is one big link (330×94 @1440); the two buttons are 44×45.5 hit areas.
- Focus ring on the buttons: `ring-2 ring-offset-2` (2px + 2px, `#050608` offset). The stepper box is `overflow-hidden`, so the outer part of the ring is very likely clipped — [UNVERIFIED] (not exercised).

Derived (do NOT hardcode the px):
- **Section height** = `12px + clamp(540px, 100dvh − 110px, 1080px)` (above). Sections below the hero shift with viewport height because of this.
- **Column widths** (786 / 550 @1440): come from the 12-col grid (`repeat(12, 1fr)` with 40px gap). `col-span-7`/`col-span-5`.
- **Space between headline and news block <1024px**, and between grid top and content ≥1024px: pure leftover space (`justify-end`, equal-share auto rows).
- **`h1` height** = 3 × `line-height` (180 / 171.33 / 139.875); the three lines are hard-wired as three `.hero-row` spans, so they never rewrap.
- **Label wrapper 24px** = inherited body line-height.
- **Card wrapper `ml`** (166px @1440, 99.33px @1280, 192.67px @1920) = `auto` margin absorbing `column width − 384`.
- **Card text width** = `a` width − 2 (border) − 16 (padding) − 64 − 12.
- **Background layers**: all `absolute inset-0`, so they equal the section size; canvases use `h-full w-full`. The mesh canvas' backing store is 2× CSS size (2880×1604 @1440; 2048×1604 @1024; 1536×1852 @768; 780×1492 @390); the rain canvas backing store equals CSS size at DPR 1 (1440×802). **[probe: DPR 1]** — backing-store handling under DPR≠1 is an animation-agent concern.
- **Symbol backdrop**: `aspect-ratio: 29 / 32` fixes the box; width is `88vw` below 1024 (768→675.83, 390→343.19, 500→440) and height is `84%` of the *section* height at ≥1024 (0.84 × 802 = 673.67; **[probe]** 1440×500 → 463.67, 1440×1300 → 917.27), so it scales with viewport height too. It is centered at `left:50%; top:50%` of the section (top includes the 12px `pt-3` area) then shifted by the inline `translate(-45.4%, -50.3%)`, i.e. ≈4.6% right and 0.3% up of true center. The svg spins (`hero-symbol-spin`, 200s linear, origin `45.4% 50.3%`), so its bounding rect in the data (836×867 @1440) is the *rotated* extent; the layout box is the sizer's 610.5×673.67.

### Tailwind mapping

| Exact value | Class (verbatim from source) | Used for |
|---|---|---|
| 12px | `pt-3`, `px-3`, `mb-3`, `gap-3` | root top padding; side padding <800px; label margin; thumb↔text gap |
| 16px | `lg:px-4` | side padding ≥1024px (root and layer) |
| 32px | `tablet:px-8`, `phone:py-8` | side padding 800–1023px; layer y-padding <800px |
| 40px | `tablet:py-10`, `lg:gap-x-10`, `lg:pb-[40px]` | layer y-padding ≥800px; column gap; right-column bottom padding |
| 72px | `lg:pb-[72px]` | left-column bottom padding |
| 48px | `gap-y-12` | grid row gap |
| 20px / 24px | `mt-5` / `tablet:mt-6` | subtitle top margin |
| 8px | `p-2`, `gap-2` | card padding; card↔stepper gap |
| 4px | `gap-1` | title↔excerpt |
| 10px | `px-2.5` | stepper button horizontal padding |
| 44px | `min-h-11 min-w-11` | stepper button floor |
| 64px | `w-16` (+ `aspect-square`) | thumbnail |
| 76px | `min-h-[4.75rem]` | card text column floor |
| 1px | `border`, `h-px` | card/stepper borders, divider |
| 384 / 448 / 576 / 1440 | `lg:max-w-sm` / `max-w-md` / `tablet:max-w-xl` / `max-w-[1440px]` | card wrapper / subtitle (<800) / subtitle (≥800) / grid cap |
| height | `h-[clamp(540px,calc(100svh-110px),1080px)] supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` | content layer |
| bg wrapper | `absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` | full-bleed background |
| symbol | `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto` + inline `aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)` | symbol backdrop |
| `.hero-row-clip` | custom CSS `min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden` (not Tailwind; copy from `custom-css.css`) | descender room without layout growth |

Full verbatim strings to copy: section `glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4`; layer `relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]`; grid `mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10`; columns `flex flex-col justify-end lg:col-span-7 lg:pb-[72px]` and `flex flex-col justify-end lg:col-span-5 lg:pb-[40px]`. All other strings are in the component table above.

## Flags for merge

1. **Root height is viewport-height dependent** (`12 + clamp(540, 100dvh − 110, 1080)`), verified live at 8 heights. The "802px @1440" in the brief and `meta.json` is only the value at a 900px-tall viewport. Layout/builder must use the class strings, not 802; every later section's y-offset shifts with it.
2. **`hero-matrix-morph` wrapper (rain canvas + fog) is absent at ≤767px** (`.hero-matrix-morph`, `.hero-matrix-rain`, `.hero-matrix-fog` not in DOM at 767/640/500/390; present at 768/799). JS-gated; exact media query not read from source, only the 767/768 boundary was bisected. `r0.0.1` (z-[2]) remains as an empty div. Layout/animation agents must gate the rain canvas the same way.
3. **The 800–1023px band is a third layout** (single column like phone, but `tablet:` spacing: 32px side padding, 40px layer py, `h1` 56px/57.12, `mt-6`, `max-w-xl`, forced `<br>`), and **`lg:` (≥1024) is what switches to the 12-col grid and adds the 72/40px bottom paddings**. The extracted 1024/768 data cannot reveal this; my values come from the live probe at 800/900/1023.
4. **Dead base classes**: `py-6` on the content layer never applies (superseded by `phone:py-8` / `tablet:py-10` at all widths). Copy the string verbatim anyway; do not "fix" it.
5. **Symbol backdrop is not centered**: inline `translate(-45.4%, -50.3%)` (and svg `transform-origin: 45.4% 50.3%`), not `-50%/-50%`. Its height at ≥1024 is `84%` of the section height, so it scales with viewport height; below 1024 it is `88vw` wide.
6. **`h1` row structure fixes the line breaks** (3 hard rows: "Design new" / "medicines from" / "a prompt."), plus an `sr-only` span carrying the full sentence — this is why the text appears twice in `innerText`. Heights are therefore always 3 × line-height; the `.hero-row-clip` `0.14em` padding/margin pair is required so descenders aren't clipped without changing height.
7. **Label wrapper height (24px) is inherited body line-height**, not padding; if the clone's body line-height differs from 24px (16px × 1.5) this spacing breaks.
8. **Conflicts with `docs/RECON.md`**: RECON row 1 lists the hero as `#hero` 0–1973 with an "ambient Lottie background" and includes the legibility-curve; the extraction splits it — the hero unit is 0–802 (at 900px tall), the background is a paper-shader canvas + matrix-rain canvas + CSS gradients + one SVG (no Lottie observed in this unit's DOM).
9. **Not verified**: title line count in the card between 800–1023 (expected 1 line; not exercised), focus-ring clipping inside the overflow-hidden stepper, DPR≠1 canvas backing sizes, and the other carousel slides' effect on spacing (card height is pinned to 94px by `min-h-[4.75rem]` + clamp-2 on both text lines, so slide content should not change spacing, but other slides were not opened).
10. Card link `href` recorded verbatim: `/blog/designing-medicine-one-binder-at-a-time` (route not in the clone → map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time).
