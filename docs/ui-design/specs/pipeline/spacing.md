## Spacing — Pipeline

> Section `#pipeline` ("From prompt to vial, one pipeline"). Sources: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl`,
> `dom.html`, the four `shot-*-r0.png` screenshots, plus one isolated Playwright probe (12 viewport widths: 320, 375, 390, 768, 799,
> 800, 900, 1024, 1279, 1440, 1472, 1920; `window.innerWidth` asserted) to pin the breakpoint boundaries and the sub-390 tier.
> All px are computed values. Paths are `elements.<vw>.jsonl` `p` values. Everything is Tailwind v4 utilities; there are **no custom-class
> rules** (`custom-css.css` is empty) and **no inline spacing** (the only `style=` is a `color:` on the loop group).
> Root section total height: **703.13 / 719.63 / 706.22 / 757.09** px at 1440 / 1024 / 768 / 390 — all *derived* from content, nothing is fixed-height.

**Critical structural fact:** the DOM contains **two parallel stage renderings** inside the panel (`r0.0.2`):
1. `r0.0.2.0` — vertical list, `p-3 phone:p-4 tablet:hidden` (visible **< 800px**, i.e. at 768 and 390).
2. `r0.0.2.1` — horizontal flow row, `hidden … tablet:flex` (visible **≥ 800px**, i.e. at 1024 and 1440).
`tablet:` = `min-width: 800px` (probe: 799 → list, 800 → row). **768 gets the mobile list, not the desktop row.** Build both branches exactly as in the source; do not try to make one responsive tree.

---

### Section container

| Viewport | Top / bottom | Left / right | Producing classes |
|---|---|---|---|
| 1440 | **180px** | **16px** | `tablet:py-45` (45 × 4 = 180) · `lg:px-4` |
| 1024 | **180px** | **16px** | `tablet:py-45` · `lg:px-4` (overrides `tablet:px-8`) |
| 768 | **80px** | **12px** | `phone:py-20` · `px-3` (tablet not reached) |
| 390 | **80px** | **12px** | `phone:py-20` · `px-3` |

Section class string (verbatim, `r0`): `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4`

Full step table (probe-verified, not just the four viewports):

| Range | py | px |
|---|---|---|
| < 390 (320, 375 measured) | 64px (`py-16`) | 12px (`px-3`) |
| 390 – 799 | 80px (`phone:py-20`) | 12px (`px-3`) |
| 800 – 1023 (800, 900 measured) | 180px (`tablet:py-45`) | **32px** (`tablet:px-8`) |
| ≥ 1024 | 180px | 16px (`lg:px-4`) |

Inner wrapper (`r0.0`): `mx-auto w-full max-w-[1440px]`, no padding of its own.
- Effective content width = `viewport − 2×px` (1408 @1440, 992 @1024, 744 @768, 366 @390).
- The 1440px cap only binds at viewport ≥ **1472** (1440 + 2×16). Probe: 1472 → wrapper x=16, w=1440; 1920 → x=240, w=1440 (`margin: 0 224px` auto). At exactly 1440 the cap does **not** bind (wrapper is 1408).

Wrapper height (derived): 343.13 / 359.63 / 546.22 / 597.09.

---

### Component spacing

Values are the ≥800 "row" profile unless a viewport is named. `border` = 1px everywhere it appears (box-sizing is border-box, so 1px is inside each stated rect).

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 180 16 (1440/1024) · 80 12 (768/390) | 0 | – | `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4` |
| Wrapper (`r0.0`) | 0 | `0 auto` | – | `mx-auto w-full max-w-[1440px]` |
| H2 (`r0.0.0`) | 0 | 0 | – | `max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` (max-w-4xl = **896px** at ≥800; width 896 @1440/1024, 744 @768, 366 @390) |
| Sub `p` (`r0.0.1`) | 0 | `12px 0 0` | – | `mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]` (max-w-lg = **512px**; 366 wide @390) |
| Panel (`r0.0.2`) | 0 | `40px 0 0` (32px below 390) | – | `mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10` (radius 6px) |
| **Desktop row** (`r0.0.2.1`) | **`40px 24px 80px 24px`** | 0 | **2px** (`gap-0.5`) | `hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex` |
| Group 1 — cards 01-03 (`r0.0.2.1.0`) | 0 | 0 | **4px** (`gap-1`) | `flex min-w-0 flex-1 items-stretch gap-1` |
| Card wrapper (`r0.0.2.1.0.0`, `.2`, `.4`; in loop `r0.0.2.1.2.2.{0,2,4,6,8,10}`) | 0 | 0 | – | `relative min-w-0 flex-1` |
| **Stage card** (`r0.0.2.1.0.0.0` …) | **10px all sides** (`tablet:px-2.5 tablet:py-2.5`) + 1px border | 0 | **6px** (`tablet:gap-1.5`), column | `relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5` + pre-loop `border-[color:var(--pl-border)] bg-[var(--pl-bg)]` / in-loop `border-transparent bg-transparent` (radius 8px) |
| Card numeral (`…0.0.0.0`) | 0 | 0 | – | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]` (in-loop: `text-[var(--pl-green)]`). 11px / 14.66px line |
| Card label (`…0.0.0.1`) | 0 | 0 | – | `text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs`. 12px / 16.5px line at ≥800 |
| **Arrow** (`r0.0.2.1.0.1`, `.3`, in-loop `…2.2.{1,3,5,7,9}`; outer `r0.0.2.1.1`) | 0 | 0 | – | `flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3` → **12 × 11 px** box at ≥800 (glyph `→`, text not SVG) |
| **Loop group** (`r0.0.2.1.2`) | **`0 6px`** (`tablet:px-1.5 tablet:py-0`) | 0 | **4px** (`phone:gap-1` / `tablet:gap-1`) | `relative flex min-w-0 flex-[2.1] flex-col items-stretch gap-1 overflow-visible rounded-md px-2 py-0 bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))] phone:gap-1 phone:px-2.5 tablet:flex-row tablet:gap-1 tablet:px-1.5 tablet:py-0`; `data-animation-active="false"`; inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` (radius 8px) |
| Canvas wrapper (`r0.0.2.1.2.0`) | 0 | 0 | – | `pointer-events-none absolute inset-0 overflow-hidden` |
| Canvas (`r0.0.2.1.2.0.0`) | 0 | 0 | – | `absolute inset-0 size-full` (CSS box = the loop group's padding box exactly: 912.97 × 59.16 @1440) |
| **"ITERATIVE LOOP" label** (`r0.0.2.1.2.1`) | 0 | 0 (positioned) | **8px** (`gap-2`) | `absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]` → top **−28px**, left **16px** from the loop group; box 139.97 × 18 |
| Loop icon box (`r0.0.2.1.2.1.0`) | 0 | 0 | – | `pipeline-loop-icon inline-flex size-[18px] shrink-0 items-center justify-center` (18 × 18) |
| Loop icon svg (`…1.0.0`, `svgs/0.svg`) | – | – | – | `size-4` (16 × 16; sits 1px inside the 18px box) |
| Inner stage row (`r0.0.2.1.2.2`) | 0 | 0 | **4px** | `relative z-10 flex min-w-0 flex-1 flex-col items-stretch gap-1 tablet:flex-row tablet:gap-1` |
| **Terminal line** (`r0.0.2.2`) | **`12px 24px`** (≥800) · `12px 16px` (390–799) · `12px 12px` (<390) | 0 | – | `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6` (11px / 17.875px line; `border-top` 1px) |
| Mobile list wrapper (`r0.0.2.0`) | **16px all** (390–799) · 12px (<390) | 0 | – | `p-3 phone:p-4 tablet:hidden` |
| Mobile `ul` (`r0.0.2.0.0`) | 0 | 0 | none (no gap; separators are `border-t`) | `flex flex-col` |
| Mobile `li`, pre-loop 01-03 (`r0.0.2.0.0.{0,1,2}`) | `10px 0` | 0 | **12px** (`gap-3`) | `flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0` (first has no top border) |
| Mobile `li`, in-loop 04-09 (`r0.0.2.0.0.{3..8}`) | **`10px 16px`** (390–799; `10px 12px` <390) | **`0 -16px`** (`0 -12px` <390) | 12px | `flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 -mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4` |
| Mobile numeral (`…li.0`) | 0 | 0 | – | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]` (in-loop `text-[var(--pl-green)]`); **fixed 24px column**, 12/16px |
| Mobile label (`…li.1`) | 0 | 0 | – | `text-sm font-light leading-snug text-[var(--pl-fg)]` (14 / 19.25px) |

Component dimensions measured (1440 | 1024 | 800):
| Element | 1440 | 1024 | 800 |
|---|---|---|---|
| Stage card w × h | 129.67 × 59.16 (pre-loop) · 133.48 × 59.16 (in-loop) | 84.94 × 75.66 · 86.52 × 75.66 | 57.42 × 92.16 |
| Row height (`r0.0.2.1`) | 179.16 | 195.66 | 212.16 |
| Loop group w × h | 912.97 × 59.16 | 631.16 × 75.66 | 457.73 × 92.16 |
| Group 1 w | 429.03 | 294.84 | (derived) |
| Terminal h | 42.88 | 42.88 | 42.88 |
| Panel h | 224.03 | 240.53 | 257.03 |

---

### Vertical rhythm

**1440** (y relative to the section top; rect measured, rounded 2 dp). Section = 703.13.

1. Section padding-top **180px** (`tablet:py-45`) → H2 top y=180
2. H2 `r0.0.0`: y=180, h=**44px** (one line, 40px/44px) → bottom 224
3. **12px** gap — `mt-3` margin-top on the sub `p`
4. Sub `p`: y=236, h=**23.09px** (14px/23.1px, one line) → bottom 259.09
5. **40px** gap — margin-top on the panel (`phone:mt-10`; base `mt-8` = 32px only applies < 390)
6. Panel `r0.0.2`: y=299.09, h=**224.03px** → bottom 523.12. Inside (1px border top/bottom):
   1. border 1px → row top y=300.09
   2. Row `padding-top` **40px** (`pt-10`) → cards top y=340.09. The "ITERATIVE LOOP" label lives in this band: label y=312.09–330.09 (top = group top − 28px; **12px** below row top, **10px** above the group/cards top)
   3. Cards h=**59.16px** = 1 border + 10 pad + 14.66 numeral + 6 gap + 16.5 label + 10 pad + 1 border → bottom 399.25 (all 9 cards and the loop group have the same height; `items-stretch`)
   4. Row `padding-bottom` **80px** (`pb-20`) — an **empty band** (nothing is drawn in it in the static capture) → row bottom 479.25. Reproduce it as padding, do not collapse it.
   5. Terminal `border-top` 1px (y=479.25) → 12px `py-3` → text line box (17.875px) → 12px → bottom 522.13
   6. Panel `border-bottom` 1px → 523.12
7. Section padding-bottom **180px** → 703.13.

Producing mechanism: heading→sub = **margin** (`mt-3` on the `p`); sub→panel = **margin** (`phone:mt-10` on the panel div); everything inside the panel is **padding** (row `pt-10 pb-20`, terminal `py-3`) — there are no `gap`/`space-y` utilities between stacked blocks. The wrapper `r0.0` is `display:block`.

**1024** — identical structure and offsets; only card/row height changes (cards wrap to 2 label lines): H2 y=180 h=44 · p y=236 h=23.09 · panel y=299.09 h=240.53 · row h=195.66 (40 + 75.66 + 80) · terminal y=495.75 · section 719.63.

**768 (mobile list)**: section pad-top 80 → H2 y=80 h=**33** (30px/33px, one line) → 12 → p y=125 (h 23.09) → 40 → panel y=188.09 h=438.13: border 1 → list wrapper pad **16** → `ul` y=205.09 h=361.25 → wrapper pad 16 → terminal border-top y=582.34 h=42.88 → border 1 → panel bottom 626.22 → pad-bottom 80 → 706.22.

**390 (mobile list)**: pad-top 80 → H2 y=80 h=**66** (two lines, `text-balance`: "From prompt to / vial, one pipeline") → 12 → p y=158 → 40 → panel y=221.09 h=456: list wrapper y=222.09 (pad 16) → `ul` y=238.09 h=361.25 → terminal y=615.34 h=**60.75** (two lines: 1 + 12 + 35.75 + 12) → panel bottom 677.09 → pad 80 → 757.09.

Mobile `ul` internal rhythm (both 768 and 390): li heights **39.25** (first, no border) then **40.25** ×8 = 361.25. Each li = (1px border-top) + 10 + 19.25 (label line) + 10. The numeral is baseline-aligned (`items-baseline`) so its 16px box sits 2px lower than the label box (numeral y = label y + 2). The green-tinted loop rows bleed to the panel's inner border edge (li x=13, w=742 @768 / w=364 @390 — i.e. `ul` width + 32); the pre-loop rows and their separators stay inset 16px. The last li has no bottom padding beyond its own 10px, so tint stops **16px** above the terminal divider (wrapper `pb-4`).

---

### Spacing scale detected

Unique values in this section (all viewports, incl. hidden-branch classes), ascending:

`1px (border)`, `2px (0.5)`, `4px (1)`, `6px (1.5)`, `8px (2)`, `10px (2.5)`, `12px (3)`, `14px (3.5)`, `16px (4)`, `18px (arbitrary icon box)`, `24px (6)`, `28px (7, as -top-7)`, `32px (8)`, `40px (10)`, `64px (16)`, `80px (20)`, `180px (45)`.

Off the 4px grid (Tailwind half-steps): 2, 6, 10, 14 (0.5 / 1.5 / 2.5 / 3.5). 18px is an arbitrary `size-[18px]`.
`14px` (`phone:px-3.5`) and `8px`/`10px` loop-group paddings (`px-2`, `phone:px-2.5`) are computed on elements hidden at that width — they never render (see Flags).

---

### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y | 180 | 180 | 80 | 80 | `tablet:py-45` / `phone:py-20` (<390: 64 via `py-16`) |
| Section padding-x | 16 | 16 | 12 | 12 | `lg:px-4` / `px-3` (800–1023: 32 via `tablet:px-8`) |
| Wrapper content width | 1408 | 992 | 744 | 366 | derived |
| H2 → sub margin | 12 | 12 | 12 | 12 | `mt-3` (none) |
| H2 font / line / height | 40/44 → 44 | 40/44 → 44 | 30/33 → 33 | 30/33 → 66 (wraps) | `tablet:text-headline-1-lg` |
| H2 max-width | 896 | 896 | none (744) | none (366) | `tablet:max-w-4xl` |
| Sub → panel margin | 40 | 40 | 40 | 40 | `phone:mt-10` (<390: 32 via `mt-8`) |
| Stage layout | row (`tablet:flex`) | row | **vertical list** | **vertical list** | `hidden … tablet:flex` / `tablet:hidden` |
| Row padding (T/R/B/L) | 40 24 80 24 | 40 24 80 24 | n/a (hidden) | n/a | `px-6 pt-10 pb-20` (no variants) |
| List wrapper padding | n/a | n/a | 16 | 16 | `p-3 phone:p-4` (<390: 12) |
| Stage card padding | 10 | 10 | n/a (hidden branch: 12 14) | n/a | `tablet:px-2.5 tablet:py-2.5` |
| Arrow slot width | 12 | 12 | n/a | n/a | `tablet:w-3` (phone: 10, base: 8 — hidden) |
| Loop group padding-x | 6 | 6 | n/a | n/a | `tablet:px-1.5` |
| Loop group / flow gap | 4 (arrows 2 at row level) | 4 / 2 | n/a | n/a | `gap-1`, `gap-0.5` |
| Mobile li vertical padding | n/a | n/a | 10 | 10 | `py-2.5` |
| Mobile in-loop li bleed (margin / padding-x) | n/a | n/a | −16 / 16 | −16 / 16 | `-mx-3 px-3 phone:-mx-4 phone:px-4` (<390: −12 / 12) |
| Terminal padding-x | 24 | 24 | 16 | 16 | `px-3 phone:px-4 tablet:px-6` (<390: 12) |
| Terminal height | 42.88 | 42.88 | 42.88 | 60.75 (wraps to 2 lines) | derived (`leading-relaxed`) |
| Panel height | 224.03 | 240.53 | 438.13 | 456.00 | derived |
| Section height | 703.13 | 719.63 | 706.22 | 757.09 | derived |

Additional probe points (row profile just past the breakpoint): 800 → padding 180/32, cards 57.42 × 92.16 (labels wrap to 3 lines), row 212.16, panel 257.03, section 736.13; 900 → cards 68.17 wide, same heights. Sub-390 (375 and 320 give identical spacing): section 64/12, panel `mt` 32, list wrapper 12, li bleed ±12, terminal `12px 12px`; panel 448, section 709.09.

---

### Sizes that behave like spacing

**Fixed:**
- Arrow slot: `w-3` = **12px** wide × **11px** tall (`leading-none` on `text-[11px]`), `self-center`, `shrink-0`. Vertically centered on the row (arrow y=364.17 for a row spanning 340.09–399.25).
- Loop icon box: `size-[18px]`; svg `size-4` (16px), centered (1px inset).
- Loop label position: `absolute -top-7 left-4` relative to the loop group (`relative`) — i.e. label box straddles above the group's top edge; group has `overflow-visible` so it isn't clipped. Label height (18) is driven by the 18px icon box (its own line-height is 14.3px).
- Mobile numeral column: `w-6` = **24px**, `shrink-0` (label starts at li-content-x + 24 + 12 = +36px: x=65 @768/390).
- Panel radius `6px` (`rounded-[6px]`); card and loop group radius `8px` (`rounded-md`) — same-size borders (1px, `rgba(201,212,228,0.12)`) so borders never shift layout on hover (`hover:border-…-strong` only recolors).
- No fixed `height`, `min-height` or `aspect-ratio` anywhere in the unit.

**Derived — do not hardcode:**
- **All card widths.** `flex-1` (`flex: 1 1 0%`) cards and arrows (`shrink-0`, 12px) fill the row; the loop group is `flex-[2.1]` (`flex: 2.1 1 0%`) next to group 1's `flex-1`. Because the loop group has 12px horizontal padding and box-sizing is border-box, its flex base size is 12px, so: `group1 = (rowInner − 48 − 12 − 4 − 12) / 3.1`, `loopGroup = 12 + 2.1 × group1`. Check @1440 (rowInner = 1406): group1 = 429.03, loop = 912.97 ✓. Card width in group 1 = (429.03 − 24 (2 arrows) − 16 (4 gaps of 4px)) / 3 = 129.67; in-loop card = (900.97 − 60 − 40) / 6 = 133.48 ✓.
- **Card / row / loop-group height** — content-driven with `items-stretch`: tallest card wins (label wraps: 1 line → 59.16, 2 lines → 75.66, 3 lines → 92.16). Card height = 2 (border) + 20 (pad) + 14.66 + 6 + n × 16.5.
- **Canvas box** = `absolute inset-0 size-full` inside a `absolute inset-0 overflow-hidden` wrapper → always the loop group's full padding box (912.97 × 59.16 @1440, 631.16 × 75.66 @1024). The `width`/`height` attributes seen in the data (913×59, 631×76) are the JS-set backing-store size at DPR 1 (rounded), not a CSS size — never hardcode 913×59 in CSS.
- Section, wrapper, panel, terminal (1 vs 2 lines at 390) heights.
- Container content width, H2 width (`tablet:max-w-4xl`), sub width (`max-w-lg` capped).
- Mobile li heights: 39.25 / 40.25 = padding + one-line 19.25 (labels never wrap at 390: widest is "Candidate selection" ≈ 130px in a ≥ 296px slot).

---

### Tailwind mapping

| Exact px | Utility | Used for |
|---|---|---|
| 1 | `border` / `border-t` | panel, card, terminal top divider, li top dividers |
| 2 | `gap-0.5` | desktop row gap (between group 1 ↔ outer arrow ↔ loop group) |
| 4 | `gap-1` | group 1 gap, loop group gap, inner stage row gap (card ↔ arrow) |
| 6 | `gap-1.5` / `tablet:px-1.5` | card numeral↔label gap; loop group padding-x |
| 8 | `gap-2` (also `w-2`, `px-2` hidden-branch) | label↔icon gap |
| 10 | `tablet:px-2.5 tablet:py-2.5` / `py-2.5` / `w-2.5` | stage card padding (≥800); mobile li padding-y; arrow width (phone tier, hidden) |
| 12 | `mt-3` / `gap-3` / `px-3` / `py-3` / `tablet:w-3` / `px-3` | H2→sub; mobile li gap; base wrapper/terminal padding-x (<390); terminal padding-y; arrow slot ≥800 |
| 14 | `phone:px-3.5` | hidden-branch card padding-x (never visible) |
| 16 | `p-4` / `px-4` / `left-4` / `size-4` / `phone:-mx-4 phone:px-4` | mobile list wrapper (390–799); label left offset; svg; mobile in-loop bleed; terminal padding-x (390–799); section padding-x (≥1024) |
| 18 | `size-[18px]` | loop icon box |
| 24 | `px-6` / `w-6` / `tablet:px-6` | desktop row padding-x; mobile numeral column; terminal padding-x (≥800) |
| 28 | `-top-7` | label offset above loop group |
| 32 | `mt-8` / `tablet:px-8` | panel top margin (<390); section padding-x 800–1023 |
| 40 | `pt-10` / `phone:mt-10` | desktop row padding-top; panel top margin (≥390) |
| 64 | `py-16` | section padding-y (<390) |
| 80 | `pb-20` / `phone:py-20` | desktop row padding-bottom; section padding-y 390–799 |
| 180 | `tablet:py-45` | section padding-y (≥800) — Tailwind v4 arbitrary numeric step (45 × 4px) |
| 512 | `max-w-lg` | sub paragraph max-width |
| 896 | `tablet:max-w-4xl` | H2 max-width (≥800) |
| 1440 | `max-w-[1440px]` | wrapper cap (binds at viewport ≥ 1472) |
| flex 2.1 | `flex-[2.1]` | loop group flex-grow vs group 1's `flex-1` |

Verbatim class strings to copy (already listed per element above): section `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4`; wrapper `mx-auto w-full max-w-[1440px]`; panel `mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10`; desktop row `hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex`; terminal `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6`.

## Flags for merge

- **Two DOM trees.** The panel renders both the mobile list (`tablet:hidden`) and the desktop row (`hidden … tablet:flex`). Layout/Components agents must not merge them. The list shows at **768** (tablet breakpoint is 800px; probe: 799 list / 800 row). Any RECON note implying a "tablet" layout at 768 is wrong for this unit.
- **Dead responsive classes in the desktop branch.** Card `phone:px-3.5 phone:py-3`, numeral `phone:text-xs`, label `text-[13px] phone:text-sm`, arrow `phone:w-2.5` and loop-group `px-2 phone:px-2.5` all apply only 390–799 (or <390), where that whole branch is `display:none`. The elements JSON at 768/390 still reports them (e.g. card `12px 14px`), but they never render. Keep the classes verbatim for fidelity; do not treat those computed values as visible.
- **Canvas dependence on spacing (for the Components/animation owner).** The canvas is exactly the loop group's padding box; the dashed rounded border and edge ticks are presumably drawn *by the canvas* (in-loop cards are `border-transparent bg-transparent`, and no DOM border exists on the group). So the dashed outline sits at the group's outer edge (x=486.03 … 1399 @1440, y=340.09 … 399.25), cards inset 6px horizontally and 0px vertically from it. I did not inspect the canvas drawing (out of scope for spacing); its strokes must be drawn against a size-full box, not a hardcoded 913×59.
- **The 80px empty band** under the cards (row `pb-20`) and the 40px band above them are real padding, not transforms; the label occupies part of the top band (label top = row top + 12px). If the canvas/animation owner finds anything drawn in the bottom band (e.g. a feedback arc using `overflow-visible`), keep the padding as is.
- **`--pl-*` variables** (`--pl-fg`, `--pl-border`, `--pl-green`, …) are not spacing but every class here references them; the Colors agent must define them on the section root (`.pipeline-root`-style scope per builder brief) — they are not in `@theme` today.
- **Sub-390 tier** (py-16, panel `mt-8`, 12px list padding, ±12 bleed, terminal `px-3`) is unlisted in the four required viewports; documented above because `phone:` is a real 390px step-up, so the source's base classes govern < 390.
- `docs/RECON.md` row 5 ("short connective section", 5149–5869) is inaccurate: at 1440 the section is 703.13px tall (page y 5308–6011 per README) and contains the full panel described here.
- Unverified: exact wrap points of card labels between 800 and 1023 beyond the measured 800 / 900 / 1024 samples (heights 92.16 / 92.16 / 75.66 seen); if pixel parity is needed there, rely on the same classes rather than hardcoding heights.
