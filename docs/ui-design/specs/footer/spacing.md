## Spacing — Footer (API CTA `r0` + final CTA `r1` + site `<footer>` `r2`)

> Sources: `docs/qa/sections/footer/elements.{1440,1024,768,390}.jsonl` (paths `r0.*`, `r1.*`, `r2.*`, `rect.y` root-relative),
> `dom.html`, `meta.json`, `hover.json`, `custom-css.css`, the 12 screenshots (all viewports viewed), plus an **isolated Playwright
> probe** (`window.innerWidth` asserted each run) at 375 / 389 / 390 / 767 / 799 / 800 / 900 / 1023 / 1024 / 1920 to fill the gaps the
> four captured viewports leave (script + raw output: scratchpad `footer-spacing/probe.mjs`, `probe.json`).
> All px values are computed. `custom-css.css` contains **no spacing** (only `.cc-stage` colours/transition and `.cc-pixel-grid` blend mode), and
> nothing is set by inline style — every spacing value below comes from a Tailwind class.

### Which variants are active where (read this first)

`phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px` (README, corrected).

| viewport range | active variants | consequence |
|---|---|---|
| < 390 (e.g. 375) | base only | `py-14` (56) / r1 `pt-14 pb-16` (56/64) |
| 390 – 799 (**390 and 768 are both here**) | `phone:` | 390 and 768 are the *same* spacing profile (mobile). 768 is **not** "tablet". |
| 800 – 1023 (not among the four captured widths) | `phone:` `tablet:` | intermediate profile — verified by probe at 800/900/1023 |
| ≥ 1024 (1024, 1440, 1920) | `phone:` `tablet:` `lg:` | desktop |

---

### Section container

Outer padding per root (the `<section>`/`<footer>` element itself). No margin between roots — the three roots are
vertically contiguous (`meta.json` 1440: r0 y=9179 h=353 → r1 y=9532 h=896 → r2 y=10428 h=503). `<footer>` has `mt-auto`, which computes to `0px`.

| root | class string (verbatim) | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|---|
| **r0** `section` (API CTA) | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` | top/bot **96**, L/R **16** | 96 / 16 | 64 / 12 | 64 / 12 |
| **r1** `section` (final CTA) | `pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ` | top **96**, bottom **112**, L/R **16** | 96 / 112 / 16 | 64 / 80 / 12 | 64 / 80 / 12 |
| **r2** `footer` (outer) | `mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4` | top/bot **0**, L/R **16**, `border-top` **1px** | 0 / 16 / 1px | 0 / 12 / 1px | 0 / 12 / 1px |
| **r2.0** (footer inner) | `mx-auto max-w-[1440px] py-14 lg:py-20` | top/bot **80**, L/R 0 | 80 / 0 | **56** / 0 | 56 / 0 |

Horizontal padding by range (r0, r1, r2 all identical): `px-3` = **12** (<800) → `tablet:px-8` = **32** (800–1023) → `lg:px-4` = **16** (≥1024). It gets *smaller* at `lg`; that is correct, not a typo.
Vertical (r0): 56 (<390) → 64 (390–799) → 96 (≥800). Vertical (r1): pt/pb 56/64 (<390) → 64/80 (390–799) → 96/112 (≥800).

**Inner wrapper** (r0.0 and r1.0: `mx-auto w-full max-w-[1440px]`; r2.0: `mx-auto max-w-[1440px] py-14 lg:py-20`, a block so it fills the same width) — no horizontal padding of its own; the section's `px-*` provides it.

| viewport | wrapper width (= viewport − 2×side padding, capped 1440) | x |
|---|---|---|
| 1920 (probe) | **1440** (cap binds; `mx-auto` → 224px margins each side) | 240 |
| 1440 | 1408 (cap does **not** bind) | 16 |
| 1024 | 992 | 16 |
| 900 (probe) | 836 | 32 |
| 800 (probe) | 736 | 32 |
| 768 | 744 | 12 |
| 390 | 366 | 12 |
| 375 (probe) | 351 | 12 |

**Root heights (measured):** r0 353 / 384 / 368 / 430 · r1 896 / 896 / 624 / 624 · r2 503 / 503 / 525 / 525 (1440 / 1024 / 768 / 390). Unit total 1440: 352.86 + 896 + 502.59 = 1751.45 (brief: ~1,752 ✓).

---

### Component spacing

`—` = none/0. Padding is `T R B L` when it differs. Heights include 1px borders (Tailwind preflight `border-box`).

#### r0 — API CTA

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | `96 16 96 16` @1440/1024; `64 12` @768/390 | — | — | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` |
| Wrapper (`r0.0`) | — | `mx-auto` (0 ≤1440; 224 each side @1920) | — | `mx-auto w-full max-w-[1440px]` |
| 2-col grid (`r0.0.0`) | — | — | **row 20 / col 64** @1440,1024; **row 12 / col 48** @768,390 (col-gap unused when 1 col); 800–1023: row 20 / col 48 | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` (trailing space is verbatim) |
| Heading h2 (`r0.0.0.0`) | — | — | — | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` — 30px/34.8 (<800), 40px/46.4 (≥800); box h = 34.80 / 46.39 (1 line) / 92.78 (2 lines) |
| Right column (`r0.0.0.1`) | — | — | **24** (col) | `flex flex-col gap-6` |
| Body p (`r0.0.0.1.0`) | — | — | — | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` — 18px/30.96; `max-width` computes to **572.832px**; h = 92.86 (3 lines @1440, 768) / 123.81 (4 lines @1024) / 154.77 (5 lines @390) |
| Link row (`r0.0.0.1.1`) | — | — | **8** (row, ≥800) / **12** (col, <800) | `flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2` — h 44 (≥800) / 76.30 (<800 = 14.30 + 12 + 50) |
| "Developers" eyebrow span (`r0.0.0.1.1.0`) | — | — | — | (no class; inherits from row) — 11px/14.3, w 81.41 (≥800) / full row (<800) |
| "Read the skill" link (`r0.0.0.1.1.1`) | **`0 16`** (≥800) / **`0 20`** (<800); `border 1px` | — | — | `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4` — **h 44 / w 147.97** (≥800), **h 50 / w = row (366 @390, 744 @768)** (<800) |

#### r1 — Final CTA

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r1`) | T 96 · R 16 · B 112 · L 16 @1440/1024; `64 12 80 12` @768/390 | — | — | `pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ` |
| Wrapper (`r1.0`) | — | `mx-auto` | — | `mx-auto w-full max-w-[1440px]` |
| Stage (`r1.0.0`) | **`0 24`** (≥800) / **`0 12`** (<800) | — | — | `cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]` — h **688 / 688 / 480 / 480** (all `min-height`-driven; content is only 164/142 tall); radius **32px** at every width |
| Decorative layer (`r1.0.0.0`) | — | — | — | `pointer-events-none absolute inset-0` (= stage box; `data-animation-active="false"`) |
| SVG centring grid (`r1.0.0.0.0`) | — | — | — | `pointer-events-none absolute inset-0 grid place-items-center` (= stage box) |
| Pentagon svg (`r1.0.0.0.0.0`) | — | — | — | `h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto` — **720×720** @1440/1024, **440×440** @768, **322.08×322.08** @390 (derived, see Sizes) |
| Canvas (`r1.0.0.0.1`) | — | — | — | `cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full` — always exactly the stage box (1408×688 / 992×688 / 744×480 / 366×480) |
| Content stack (`r1.0.0.1`) | — | — | **32** | `relative z-[4] flex flex-col items-center gap-8` — 315.33×164 @≥800 (236.5×142 <800), vertically centred by the stage |
| Heading h2 (`r1.0.0.1.0`) | — | — | — | `max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg` — 30px/33 (<800) → h 66; 40px/44 (≥800) → h 88 (two lines split by `<br>`); `max-width` 672 never binds |
| Button row (`r1.0.0.1.1`) | — | — | **12** (single child → no visible effect) | `flex flex-wrap items-center justify-center gap-3` — h 44 |
| "Try BIOS" button (`r1.0.0.1.1.0`) | **`0 24`** (all widths) | — | — | `inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]` — **113.125×44** at every width (w = 24 + 65.125 text + 24) |

#### r2 — Site footer

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Footer (`r2`) | `0 16` @≥1024, `0 32` @800–1023, `0 12` @<800; `border-top 1px` | `mt-auto` → 0 | — | `mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4` |
| Inner (`r2.0`) | `80 0` (≥1024) / `56 0` (<1024) | `mx-auto` | — | `mx-auto max-w-[1440px] py-14 lg:py-20` |
| Main flex (`r2.0.0`) | — | — | **64** (row, ≥1024) / **48** (col, <1024) | `flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16` — h 222.30 (≥1024, tallest child) / 294.30 (<1024 = 24 + 48 + 222.30) |
| Brand block (`r2.0.0.0`) | — | — | — | `flex flex-col` — 195×24 (≥1024) / full-width×24 (<1024) |
| Brand row (`r2.0.0.0.0`) | — | — | **12** | `flex items-center gap-3` — 195×24 |
| Logo link (`r2.0.0.0.0.0`) | — | — | — | `inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — 93.72×20 (svg `h-5 w-auto`, viewBox 74.9841×16) |
| "by Bio" pill (`r2.0.0.0.0.1`) | **`4 8`** (`py-1 px-2`); `border 1px` | — | **6** | `group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — **89.28×24** (= 1+8+16.28+6+49+8+1 wide; 1+4+14+4+1 tall) |
| "by" span (`…0.1.0`) | — | — | — | `font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg` — 16.28×11 |
| Bio wordmark svg (`…0.1.1`) | — | — | — | `h-3.5 w-auto text-green transition-colors group-hover:text-bg` — 49×14 (viewBox 140×40) |
| Link grid (`r2.0.0.1`) | — | — | **row 40 / col 64** (≥800) ; **row 40 / col 48** (<800) — row-gap has no visible effect (one row) | `grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16` — 232×222.30 (≥1024, shrink-wrapped flex item; tracks 84 + 84); full width when stacked (tracks 348+348 @768, 159+159 @390) |
| Nav column (`r2.0.0.1.0`, `r2.0.0.1.1`) | — | — | — | `flex flex-col` — h 222.30 (Platform) — the Ecosystem column is stretched to the same height by the grid |
| Column label p (`…1.x.0`) | — | — | — | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` — 11px/14.3 → h 14.30 |
| Link list ul (`…1.x.1`) | — | **`mt 16`** (`mt-4`) | **8** | `mt-4 flex flex-col gap-2` — h 192 (5 links: 5×32 + 4×8) / 112 (3 links: 3×32 + 2×8) |
| List item li | — | — | — | (no class) — h 32, derived from its link |
| Footer link a (10 links) | — | — | — | `inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — **h 32** (`min-h-8`), w = text width (Vision 50.41, Blog 33.61, Atlas 42, Developers 84, Contact 58.81, OpenLabs 67.20, BIOS Chat 75.61, OS Index 67.20); 14px/23.1 text is shorter than the box |
| Bottom bar (`r2.0.1`) | **`24 0 0 0`** (`pt-6`); `border-top 1px` | **`mt 80`** (≥1024) / **`mt 56`** (<1024) | **8** (col, <1024; row-mode gap 8 is set but `justify-between` spreads) | `mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between` — h 39.30 (=1+24+14.30) ≥1024 / 61.59 (=1+24+14.30+8+14.30) <1024 |
| "© 2026 BIO" / "Berlin · Bengaluru" spans (`r2.0.1.0`, `r2.0.1.1`) | — | — | — | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` — each h 14.30; widths 81.41 / 146.53 (≥1024), full row (<1024) |

---

### Vertical rhythm

Coordinates are root-relative `rect.y` (`elements.1440.jsonl`). "gap" = bottom of one block to top of the next.

**r0 — API CTA @1440 (root h 352.86)**
1. Section top pad → content: **96** — `py-24` (`tablet:py-24`); h2 and p wrapper both start at y=96 (`items-start`, two grid columns).
2. Right column, top to bottom: p (y 96 → 188.86, h 92.86) → **24** (`gap-6` on the flex column) → link row (y 212.86 → 256.86, h 44).
3. Left column: h2 only (y 96 → 142.39, h 46.39); nothing below it — the grid row height (160.86) is set by the right column.
4. Content bottom (256.86) → section bottom: **96** — `py-24` bottom.
5. Inside the link row: span (81.41 wide) → **8** (`tablet:gap-2`) → button (x 841.41, w 147.97). Span is vertically centred on the 44px button (`items-center`).
6. Column gutter (h2 col ↔ right col): **64** — `lg:gap-x-16`; right col starts at x=752 = 16 + 672 + 64.
- @1024: identical structure; p is 4 lines so column = 191.81; root 383.81 = 96 + 191.81 + 96.
- @390/768 (stacked): 64 pad → h2 (34.80) → **12** (`gap-y-3`) → right col (starts y=110.80) → p → **24** → link row (span 14.30 → **12** (`gap-3`) → button 50) → 64 pad. @390: p 110.80→265.57, row 289.57→365.87, root 429.86.

**r1 — Final CTA @1440 (root h 896)**
1. Section top → stage top: **96** — `tablet:pt-24`.
2. Stage: y 96 → 784 (h **688**, `lg:min-h-[688px]`).
3. Inside the stage the 164px content stack is centred (`justify-center`): **262** above (y 96→358) and **262** below (y 522→784).
4. Stack: h2 (y 358 → 446, h 88) → **32** (`gap-8`) → button row (y 478 → 522, h 44).
5. Stage bottom → section bottom: **112** — `tablet:pb-28` (so the stage sits 16px above the section's vertical centre).
6. Pentagon svg box y 80 → 800 (720): it pokes **16 above and 16 below** the stage (stage 96→784) and is clipped by `overflow-hidden`.
- @768/390: 64 → stage (480) → 80; stack 142 (h2 66 + 32 + 44) centred with 169 above/below (y 233 → 375); svg 440 (y 84→524, 20 inset) / 322.08 (y 143→465, 79 inset).

**r2 — Footer @1440 (root h 502.59)**
1. Top border: **1px** (y 0 → 1).
2. Inner top pad: **80** (`lg:py-20`) → main row at y=81.
3. Main row (h 222.30): brand row (y 81 → 105, h 24) at left, link grid at right (x 1192 → 1424); both top-aligned (`lg:items-start`). Logo is 20px tall inside the 24px row (y 83 → 103).
4. Per nav column: label (y 81 → 95.30, h 14.30) → **16** (`mt-4`) → first link at y=111.30; links pitch **40** (32 box + 8 `gap-2`); last Platform link ends y=303.30.
5. Main row bottom (303.30) → bottom-bar top: **80** (`lg:mt-20`) — the bar's 1px border is at y=383.30.
6. Bottom bar: 1px border → **24** (`pt-6`) → text (y 408.30 → 422.60).
7. Text bottom → footer bottom: **80** (inner `lg:py-20`) → 502.59.
- @768/390: inner pad **56** → brand row (y 57→81) → **48** (`gap-12`) → link grid (y 129 → 351.30; label→links same 16/8/32 rhythm) → **56** (`mt-14`) → bar border (y 407.30) → 24 → © (y 432.30) → **8** (`gap-2`) → Berlin line (y 454.60 → 468.89) → **56** → 524.89.

---

### Spacing scale detected

Padding / margin / gap values used by this unit, ascending (Tailwind step in parentheses; px = step × 4):

`1px (border)`, `4px (1)`, `6px (1.5)`, `8px (2)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `32px (8)`, `40px (10)`, `48px (12)`, `56px (14)`, `64px (16)`, `80px (20)`, `96px (24)`, `112px (28)`

Fixed dimensions that act as spacing (not on the step scale or given as arbitrary values): `14px (h-3.5)`, `20px (h-5)`, `32px (min-h-8)`, `44px (h-11 / min-h-11)`, `50px (h-[50px])`, `480px / 656px / 688px (min-h-[…])`, `32px radius (rounded-[32px])`, `48ch (= 572.832px)`, `672px (max-w-2xl)`, `1440px (max-w-[1440px])`. `px-4` on r0 link = 16, `px-5` = 20, `px-6` = 24.

---

### Responsive spacing changes

Captured viewports:

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| r0 padding T/B | 96 | 96 | 64 | 64 | `py-14 phone:py-16 tablet:py-24` |
| r0/r1/r2 padding L/R | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` |
| r0 grid columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | `grid-cols-1 … tablet:grid-cols-2` |
| r0 grid col-gap | 64 | 64 | 48 (unused) | 48 (unused) | `gap-x-12 lg:gap-x-16` |
| r0 grid row-gap | 20 | 20 | 12 | 12 | `gap-y-3 tablet:gap-y-5` |
| r0 h2 box height | 46.39 | 46.39 | 34.80 | 34.80 | `text-headline-1` / `tablet:text-headline-1-lg` + `leading-[1.16]` |
| r0 p width × height | 572.83 × 92.86 | 464 × 123.81 | 572.83 × 92.86 | 366 × 154.77 | `max-w-[48ch]` vs column width |
| r0 link-row direction / gap | row / 8 | row / 8 | col / 12 | col / 12 | `flex-col gap-3 tablet:flex-row tablet:gap-2` |
| r0 link button h × w × px | 44 × 147.97 × 16 | 44 × 147.97 × 16 | 50 × 744 × 20 | 50 × 366 × 20 | `h-[50px] w-full px-5 tablet:h-11 tablet:w-auto tablet:px-4` |
| r0 root height | 352.86 | 383.81 | 367.95 | 429.86 | derived |
| r1 padding T / B | 96 / 112 | 96 / 112 | 64 / 80 | 64 / 80 | `pt-14 phone:pt-16 tablet:pt-24` / `pb-16 phone:pb-20 tablet:pb-28` |
| r1 stage min-h (= height) | 688 | 688 | 480 | 480 | `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` |
| r1 stage padding L/R | 24 | 24 | 12 | 12 | `px-3 tablet:px-6` |
| r1 svg size | 720 | 720 | 440 | 322.08 | `w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto` |
| r1 h2 height / stack height | 88 / 164 | 88 / 164 | 66 / 142 | 66 / 142 | `text-headline-1` / `tablet:text-headline-1-lg` (gap-8 constant) |
| r1 root height | 896 | 896 | 624 | 624 | derived (= pt + stage + pb) |
| r2 inner padding T/B | 80 | 80 | 56 | 56 | `py-14 lg:py-20` |
| r2 main layout / gap | row / 64 | row / 64 | col / 48 | col / 48 | `flex-col gap-12 lg:flex-row lg:gap-16` |
| r2 link-grid col-gap / tracks | 64 / 84+84 | 64 / 84+84 | 48 / 348+348 | 48 / 159+159 | `gap-x-12 tablet:gap-x-16` (+ content-shrink at `lg`) |
| r2 bottom-bar margin-top / direction | 80 / row | 80 / row | 56 / col | 56 / col | `mt-14 lg:mt-20`, `flex-col lg:flex-row` |
| r2 root height | 502.59 | 502.59 | 524.89 | 524.89 | derived |

Intermediate widths (isolated Playwright probe; `innerWidth` asserted) — the profiles the four captures miss:

| Element | 375 | 800 | 900 | 1023 | 1920 |
|---|---|---|---|---|---|
| r0 padding T/B · L/R | 56 · 12 | 96 · 32 | 96 · 32 | 96 · 32 | 96 · 16 (wrapper 1440, x=240) |
| r0 grid | 1 col, gap 12 | 2 × 344, row 20 / col **48** | 2 × 394, 20 / 48 | 2 × 455.5, 20 / 48 | 2 × 688, 20 / 64 |
| r0 h2 height | 34.80 | **92.78** (wraps to 2 lines) | 92.78 | 46.39 (1 line) | 46.39 |
| r0 root height | 413.86 | 414.77 | 383.81 | 383.81 | 352.86 |
| r1 padding T/B | 56 / 64 | 96 / 112 | 96 / 112 | 96 / 112 | 96 / 112 |
| r1 stage h · px | 480 · 12 | **656** · 24 | 656 · 24 | 656 · 24 | 688 · 24 |
| r1 svg | 308.88 (88% of 351) | **620** | 620 | 620 | 720 |
| r1 root height | **600** | **864** | 864 | 864 | 896 |
| r2 inner pad T/B | 56 | 56 | 56 | 56 | 80 |
| r2 outer px | 12 | 32 | 32 | 32 | 16 |
| r2 main / link-grid | col gap 48 / tracks 151.5 ×2, col-gap 48 | col gap 48 / tracks 336 ×2, col-gap **64** | col / 386 ×2 / 64 | col / 447.5 ×2 / 64 (still stacked) | row gap 64 / 84 ×2 / 64 |
| r2 root height | 524.89 | 524.89 | 524.89 | 524.89 | 502.59 |

Other in-between facts: 389 vs 390 flips r0 padding 56→64, r1 600→624 (`phone:` at 390). At 799→800 the r0 grid goes 1→2 columns and r1 stage 480→656. r2 stacks until 1024 (verified at 1023: still column, `py-14`).
The r0 h2 wrap threshold (single line once the column is ≥ ≈453px wide, i.e. viewport ≳ 1018px) is estimated from the 1440 screenshot text extent (x 17→469) — **[UNVERIFIED exact threshold]**, and it depends on the TWK Everett metrics (clone uses the Space Grotesk stand-in).

---

### Sizes that behave like spacing

**Fixed by class (safe to hardcode via the class):**
- r1 stage height: `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` — it *is* min-height-driven at every width (content is 164/142). Root height (896/864/624/600) is then derived from `pt + stage + pb`.
- r1 `rounded-[32px]` (32px at all widths). `overflow-hidden` + `isolate` on the stage.
- r0 link button height: `h-[50px]` (<800) vs `tablet:h-11` = 44 (≥800) — a hard `height`, not min-height. r1 button `min-h-11` = 44 (min-height; text-height 14.3 is smaller so 44 binds).
- Footer link rows: `min-h-8` = **32px** each (li derived from link). Hit target width = text width only (inline-flex, not stretched). Logo link 93.72×20; "by Bio" pill 89.28×24 — small targets, replicate as-is.
- Icon boxes: footer logo svg `h-5 w-auto` (20px tall), Bio wordmark `h-3.5 w-auto` (14px tall). Width derives from viewBox (74.9841/16 × 20 = 93.72; 140/40 × 14 = 49) — use the class, do not hardcode width.
- r0 link-row / r1 button-row `gap`: `gap-2` (8) / `gap-3` (12); r1 button row `gap-3` and r2 link-grid `gap-y-10` (40) have **no visible effect** (single child / single row) — copy the classes anyway.
- Focus rings: `focus-visible:ring-2 … ring-offset-2` = 2px ring + 2px offset drawn with box-shadow **outside** the box (4px halo). No layout effect. No hover state changes any size (`hover.json`: only colours / `filter: brightness(1.08)`).

**Derived (do NOT hardcode; reproduce the classes/structure):**
- **Pentagon svg size.** `h-auto w-[min(88%,440px)]` (<800): width = min(88% of stage width, 440) → 322.08 @390, 308.88 @375, 440 @768 (cap reached at stage width ≥ 500). `tablet:w-[min(88%,620px)]` (800–1023): 620 flat (88% of 736–959 > 620). `lg:h-[min(108%,720px)] lg:w-auto` (≥1024): height = min(108% of the 688px grid box = 743, 720) = **720**, width from the 1:1 viewBox (`0 0 400 400`). The `%` height only resolves because the svg's wrapper is the `absolute inset-0 grid place-items-center` box — keep that wrapper.
- **Centring.** SVG sits centred in the stage: x = (stageW − svgW)/2 (e.g. 344px from stage-left @1440), y = (stageH − svgH)/2 → **−16px** (overflow) @≥1024, +20 @768, +18 @800–1023, +78.96 @390.
- **Canvas** `cc-pixel-grid`: `absolute inset-0 h-full w-full` = stage box, so CSS size 1408×688 / 992×688 / 744×480 / 366×480; its backing store (`width="1408" height="688"` attrs at DPR 1) is set by JS — not a spacing concern.
- **Content stack** (315.33×164 @≥800; 236.5×142 <800): shrink-wraps to the widest heading line (`items-center` in a flex column); centred in the stage by `justify-center` + `items-center`. The `<br>` in the h2 forces the two-line break.
- **Heights of r0 / r2 text blocks** come from text wrapping and `line-height`: r0 p = 3/4/3/5 lines × 30.96 at 1440/1024/768/390 (`max-w-[48ch]` = 572.832px is a **`ch` of Geist 18px** — the clone must load Geist or the wrap, and thus r0's height, shifts). r0 h2 is 1 line (46.39) at ≥~1018 and ≥1440, 2 lines (92.78) at 800–~1010.
- **Footer link-grid track width at ≥1024**: the grid is a shrink-wrapped flex item; `grid-cols-2` makes both tracks equal to the widest link (Developers, 10 × 8.4px Red Hat Mono 14px = **84px**), giving 84 + 64 + 84 = 232. Don't hardcode 84.
- **`w-full`** on the r0 link (<800) = full column; `tablet:w-auto` (≥800) = text + 2×16 padding + 2×1 border → 147.97.
- **`mx-auto`** is only visible ≥ 1440+2×padding (1472px+): 224px margins at 1920.
- `aspect-ratio` values reported on the canvas (`auto 1408 / 688`) are just the intrinsic-size hint from its `width`/`height` attributes; no `aspect-*` utility is used anywhere in this unit.

---

### Tailwind mapping

Exact px → class for every value used (v4: `n × 4px`):

| px | class(es) in this unit |
|---|---|
| 1 | `border` / `border-t` (footer top, bottom bar top, r0 link, pill) |
| 4 | `py-1` (pill) |
| 6 | `gap-1.5` (pill) |
| 8 | `px-2` (pill), `gap-2` (link list, bottom bar), `tablet:gap-2` (r0 link row) |
| 12 | `px-3` (sections/stage), `gap-3` (r0 link row <800, brand row, r1 button row), `gap-y-3` (r0 grid <800) |
| 14 | `h-3.5` (Bio wordmark svg) |
| 16 | `px-4` (`lg:px-4` sections; `tablet:px-4` r0 link), `mt-4` (link list) |
| 20 | `px-5` (r0 link <800), `tablet:gap-y-5` (r0 grid row-gap), `h-5` (logo svg height) |
| 24 | `px-6` (r1 button; `tablet:px-6` stage), `pt-6` (bottom bar), `gap-6` (r0 right col) |
| 32 | `px-8` (`tablet:px-8`), `gap-8` (r1 stack), `min-h-8` (footer links) |
| 40 | `gap-y-10` (footer link grid) |
| 44 | `tablet:h-11` (r0 link), `min-h-11` (r1 button) |
| 48 | `gap-x-12` (r0 grid, footer link grid), `gap-12` (footer main <1024) |
| 50 | `h-[50px]` (r0 link <800) — arbitrary |
| 56 | `py-14` (r0 <390; footer inner <1024), `pt-14` (r1 <390), `mt-14` (bottom bar <1024) |
| 64 | `py-16` (`phone:py-16` r0), `pt-16` / `phone:pt-16` (r1), `pb-16` (r1 <390), `lg:gap-x-16` (r0 grid), `tablet:gap-x-16` (footer link grid), `lg:gap-16` (footer main) |
| 80 | `phone:pb-20` (r1), `lg:py-20` (footer inner), `lg:mt-20` (bottom bar) |
| 96 | `tablet:py-24` (r0), `tablet:pt-24` (r1) |
| 112 | `tablet:pb-28` (r1) |
| 480 / 656 / 688 | `min-h-[480px]` / `tablet:min-h-[656px]` / `lg:min-h-[688px]` |
| 32 (radius) | `rounded-[32px]` |
| 572.832 | `max-w-[48ch]` (r0 p) |
| 672 | `max-w-2xl` (r1 h2, non-binding) |
| 1440 | `max-w-[1440px]` (all wrappers) |
| 88% / 108% caps | `w-[min(88%,440px)]`, `tablet:w-[min(88%,620px)]`, `lg:h-[min(108%,720px)]` |
| 20 / 14 (svg heights) | `h-5`, `h-3.5` |
| z-index | `z-[4]` on r1 content stack (not spacing) |

---

## Flags for merge

1. **Brief correction — r1 height "drops below 1024" is wrong.** There are *three* steps: **896** (≥1024) → **864** (800–1023: stage `tablet:min-h-[656px]`) → **624** (390–799) → **600** (<390). The 624 drop happens at **800**, not 1024. Likewise the "768" capture is **not** a tablet layout: `tablet:` starts at 800, so 768 ≡ 390 spacing-wise (only widths differ). Layout agent: r0 goes 1→2 columns at 800, r2 stays stacked until 1024.
2. **Coverage gap filled by probe, not by the static data:** everything for 800–1023 and <390 and >1440 comes from an isolated Playwright run (values above), not from `elements.*.jsonl`. `docs/qa/sections/footer/` has no capture for those widths. Screenshots for 800–1023 don't exist.
3. **Fonts drive several "spacing" outputs.** `max-w-[48ch]` (572.832px) is a Geist-18px `ch`; r0 p line count (3/4/3/5) sets r0's height. r0 h2 wrapping at 800–~1010 depends on TWK Everett metrics; the clone's Space Grotesk stand-in may wrap at a different width (line-height is fixed by `leading-[1.16]`, so heights stay per-line-exact but the line count could differ). Footer link-grid 84px tracks depend on Red Hat Mono 14px. Typography agent should confirm the clone loads Geist / Red Hat Mono via `next/font` with the same metrics.
4. **No-op spacing classes (copy verbatim, but they do nothing):** r2 link grid `gap-y-10` (40), r1 `flex-wrap gap-3` (single button), r0 grid `gap-x-12`/`lg:gap-x-16` when stacked.
5. **Colours/border:** footer `border-t` and bottom-bar `border-t` are `1px` `border-border-default` (`rgba(201, 212, 228, 0.12)`, `#c9d4e41f`) — colour agent owns the value, but the 1px is part of the heights (footer 502.59 = 1 + 501.59). `border-neutral-700` on r0 link computes to `lab(27.036 0 0)`.
6. **Pentagon svg overflows the stage by 16px top/bottom at ≥1024** (720 in 688) and relies on the stage's `overflow-hidden rounded-[32px]` for clipping; z-order for components/layout: svg wrapper (`absolute inset-0`, first) → canvas (`absolute inset-0`, second, `mix-blend-mode: screen`) → content stack (`relative z-[4]`). The canvas backing store (1408×688 @DPR1) is JS-set; components agent owns the resize/DPR behaviour.
7. **Asymmetric r1 padding** (`pt-24` 96 vs `pb-28` 112) is intentional; keep both classes.
8. **Nothing to add to `clone/public/`** for spacing; no spacing-related assets. Hrefs are untouched by this dimension (see components spec).
9. **Not verified:** exact h2 wrap threshold (~1018px, estimated); hover/focus states cause no size change (per `hover.json`) but focus-ring rendering was not captured.
