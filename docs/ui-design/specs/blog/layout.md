## Layout Analysis — Blog

> Section `#blog` ("Research notes and logs."), sits between `section#how-it-works` (previous sibling) and `section#faq` (next sibling), both inside `<main class="flex w-full flex-1 flex-col overflow-x-clip">`.
> Sources: `docs/qa/sections/blog/{elements.<vw>.jsonl,dom.html,custom-css.css,hover.json,anims.json,shot-<vw>-r0.png}` plus isolated Playwright runs against `https://ai.bio.xyz/` (scripts in the scratchpad `blog-layout/`: `widths.mjs`, `css.mjs`, `behav.mjs`; `window.innerWidth` asserted each run). Paths (`r0.0.1…`) are element `p` values from the jsonl.
> Root height: 989.72 / 1004.41 / 1270.98 / 917.28 px at 1440 / 1024 / 768 / 390 (matches `meta.json`).

### Interaction model (DECIDED)

The section is **static + hover-only**. No JS-driven behavior of any kind.

| Part | Mode | Evidence |
|---|---|---|
| Section, header, grid, cards | **static** | `anims.json`: no running animations, no keyframes. Snapshot of every element's `opacity/transform/visibility/filter` and full `outerHTML` (minus srcset) before scrolling, after scrolling `#blog` into view, and after 12 s idle: **identical** (opacity 1, transform none, visibility visible). **No reveal-on-scroll, no timers, no rAF.** |
| Cover images | **lazy-load only** | `loading="lazy" decoding="async"` (`next/image` `fill`). Before scroll `img.complete=false, currentSrc=""`; after scroll `complete=true`, `currentSrc=…&w=384&q=75`. No fade-in — the `<img>` has no opacity transition and `bg-[var(--blog-cover)]` (#050608) is identical to the card, so nothing pops. |
| Card (whole card = one `<a>`) | **hover-driven (pointer devices only)** | Class `hover:border-border-strong` and `group-hover:*` variants are compiled inside `@media (hover: hover)` (verified in the source stylesheet) — on touch nothing happens. |
| ↳ card border | hover | `rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)`, `transition-colors` = `0.15s cubic-bezier(0.4,0,0.2,1)` (hover.json path `r0.0.1.0.0`; 133 ms sample 0.133 → settles 0.18). |
| ↳ title `h3` | hover | `group-hover:text-green`: `rgb(201,212,228)` → `rgb(142,220,135)`, 0.15s cubic-bezier(0.4,0,0.2,1). |
| ↳ cover `img` | hover | `group-hover:scale-[1.03]` → CSS `scale: 1.03` (individual `scale` property, NOT `transform`). `transition-transform duration-500` → `transition: transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)`. Scale origin = center (`transform-origin: 50% 50%`); measured img rect at rest `454×282.75`, hover settled `467.62×291.23` at x10.19 (=17−6.81). It is clipped by the cover's `overflow-hidden` — **cover rect never changes** (454×283.75). Reverse transition runs at the same 500 ms. |
| ↳ tag / excerpt / cover border / card bg | none | no computed-style change on hover (no lift, no shadow, no underline, no arrow). Card bg stays `rgb(5,6,8)`. |
| "Blog →" link | hover classes exist but **no visible change** | `hover:text-fg-secondary hover:decoration-fg-secondary`, but in the dark theme `--text-secondary` == `--text-muted` == `rgb(147,154,166)` (measured rest vs hover +400 ms: color and decoration-color unchanged). `hover.json` says `NO visible computed-style change`. Keep the classes verbatim; do not invent a hover color. The `→` span has no transform/transition. |
| Focus | keyboard | Default browser focus ring only: `:focus-visible` → `outline: auto 1px`, `outline-offset: 1px`, color = currentColor `rgb(201,212,228)`; no custom `focus-visible:` classes. Tab order: card 1 → card 2 → "Blog →". |

**Whole card is one `<a>`** (`a.group`) — there is no separate "Read"/CTA link. Three `<a>` total; hrefs verbatim: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog`.

**Truncation — resolved (the brief's `…` is not in the site):**
- Title `h3` has `line-clamp-2` and it **is effective** (tested by injecting 6× the title → exactly 2 lines, 48.59 px). Note the computed `display` reads `flow-root` (blockified flex item); clamp still works. Real titles only ever wrap to 2 lines (see 1024/390 below), so the clamp never actually cuts a character.
- Excerpt `p` has `hidden … tablet:line-clamp-2 tablet:block`. In the compiled CSS (and in Tailwind 4.3.3 used by `clone/`, verified by compiling the class list with `@tailwindcss/node`) `.tablet\:line-clamp-2` is emitted **before** `.tablet\:block`, so `display: block` wins over `display: -webkit-box` and **the clamp is defeated**. The excerpt is shown in full (injected 3× text → 11 lines, `scrollHeight == clientHeight`). Full text is in the DOM; **not JS-truncated, not CSS-clamped.** `…` appears only in the dispatch brief's abbreviation. Keep the class string verbatim (it reproduces this) but **assert computed `display:block` and 4 lines @1440 in QA**.
- Below 800px the excerpt is `display:none` (`hidden`), still present in the DOM.

### DOM skeleton

```
main.flex.w-full.flex-1.flex-col.overflow-x-clip
└─ section#blog  (r0)  cls="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45"
   └─ div  (r0.0)  cls="mx-auto w-full max-w-[1440px]"
      ├─ div  (r0.0.0)  HEADER GRID  cls="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 "
      │  ├─ h2  (r0.0.0.0)  cls="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg"
      │  │     text: "Research notes and logs."
      │  └─ div  (r0.0.0.1)  cls="flex flex-col gap-6"        (single child; the gap-6 is inert)
      │     └─ p  (r0.0.0.1.0)  cls="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary"
      │           text: "Papers, lab notebooks, features we shipped, and the things that didn't work."
      ├─ div  (r0.0.1)  cls="mt-10"
      │  └─ div  (r0.0.1.0)  CARDS  cls="flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 "
      │     ├─ a  (r0.0.1.0.0)  CARD 1  href="/blog/designing-medicine-one-binder-at-a-time"
      │     │     cls="group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong"
      │     │  ├─ div  (…0.0)  COVER  cls="relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]"
      │     │  │  └─ img  (…0.0.0)  cls="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
      │     │  │        alt="" loading="lazy" decoding="async" data-nimg="fill"
      │     │  │        style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent"
      │     │  │        sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"   (decorative — empty alt)
      │     │  └─ div  (…0.1)  BODY  cls="flex min-w-0 flex-1 flex-col p-4 tablet:p-5"
      │     │     ├─ h3  (…1.0)  cls="line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3"
      │     │     │       text: "Designing Medicine, One Binder at a Time"
      │     │     ├─ p   (…1.1)  TAG  cls="mt-2 font-mono text-label-mono uppercase text-fg-muted"
      │     │     │       DOM text is lowercase "announcement" — uppercased by the `uppercase` class (innerText shows ANNOUNCEMENT)
      │     │     └─ p   (…1.2)  EXCERPT  cls="mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block"
      │     │             text: "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment."
      │     └─ a  (r0.0.1.0.1)  CARD 2  ×1 identical structure, href="/blog/introducing-bios"
      │           h3: "Introducing BIOS"   tag: "announcement"
      │           excerpt: "Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer."
      └─ div  (r0.0.2)  cls="mt-6 flex justify-end"
         └─ a  (r0.0.2.0)  href="/blog"
               cls="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
               text: "Blog " + <span aria-hidden="true">→</span>   (r0.0.2.0.0, decorative)
```

Card ↔ image mapping (verified against `srcset` in `dom.html` and by viewing both local files):
- **Card 1** ("Designing Medicine…") ← `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` (blurred green vertical-streak "forest"). Source URL: `https://cdn.sanity.io/images/u5m1n653/production/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format`.
- **Card 2** ("Introducing BIOS") ← `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` (two hands / lightning). Source URL: same host/path with `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format`.
- Despite the `-1600x905`/`-1600x896` filenames, the local files are **already the crop result: 1200×630 each (aspect 1.905)** (`sips` checked). Nothing more to crop.
- `next/image` request params in the source: `fill`, `sizes="(max-width: 800px) 100vw, (max-width: 1024px) 50vw, 360px"`, default quality 75 (`&q=75`), srcset widths 384/640/750/828/1080/1200/1920/2048/3840/5120/6016/7680, `loading="lazy"`. At 1440 the browser fetched `w=384` (natural 359×189 per jsonl) and upscales it to 454 CSS px — the source is intentionally soft. Port the `sizes` string verbatim.

### Container

- **Root** `<section id="blog" class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45">`: `display:block`, `position:static`, width = viewport (1440/1024/768/390), `overflow: visible`, **no `min-height`/fixed height** (content-sized), **no background** (`rgba(0,0,0,0)` — the page/body bg `rgb(5,6,8)` shows through), no z-index, no `isolation`. There are no background layers/canvases/pseudo-elements; the section is a single flat layer.
- **`blog-theme` scope** (custom CSS, `custom-css.css`): only defines custom properties — it does not set any layout property.
  - `.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink); }`
  - `[data-theme="light"] .blog-theme { … }` — **never applies** (`<html data-theme="dark">`, site is permanently dark).
  - Resolved values measured on the live `#blog` (dark): `--bg #050608`, `--blog-card #050608`, `--blog-cover #050608`, `--blog-cover-muted #050608`, `--blog-pill-bg #c9d4e4`, `--blog-pill-fg #050608`, `--pl-border #c9d4e41f` (= `rgba(201,212,228,0.12)`), `--border-strong #c9d4e42e` (= 0.18), `--text-primary #c9d4e4`, `--green #8edc87`. `--blog-cover-muted`, `--blog-pill-*` are **unused** in this section's markup (no pill; the tag is plain mono text).
  - Net effect vs neighbours: cards/covers are the same color as the page (`#050608`); cards are distinguished only by the 1px `rgba(201,212,228,0.12)` border.
- **Inner wrapper** `div.mx-auto.w-full.max-w-[1440px]`: `max-width:1440px`, centered. Horizontal section padding steps **12 → 32 → 16 px** (non-monotonic, same as `#how-it-works`):

  | viewport | padding-x | class | padding-y | class |
  |---|---|---|---|---|
  | < 390 | 12 | `px-3` | 64 | `py-16` |
  | 390–799 | 12 | `px-3` | 80 | `phone:py-20` |
  | 800–1023 | 32 | `tablet:px-8` | **180** | `tablet:py-45` |
  | ≥ 1024 | 16 | `lg:px-4` | 180 | `tablet:py-45` |

  Wrapper width: 1408 @1440, 992 @1024, 744 @768, 366 @390; for viewports ≥ 1472 it caps at 1440 (verified @1500 wrapper x=30, @1920 x=240, cards then 466.66 px each).

### Grid / Flex Config

| Node (path) | Display | Template / direction | Gap (row / col) | Align / justify | Notes |
|---|---|---|---|---|---|
| `r0.0.0` header grid | `grid` | `grid-cols-1` (<800: 1 col = full width, implicit rows `34.8px 61.9px` @768/390) → `tablet:grid-cols-2` = `repeat(2,minmax(0,1fr))`: **672px 672px** @1440, **464px 464px** @1024, 344px 344px @800 | `gap-y-3` **12px** (<800) → `tablet:gap-y-5` **20px** (≥800); `gap-x-12` **48px** (<1024, only matters ≥800) → `lg:gap-x-16` **64px** (≥1024) | `items-start` (`align-items:flex-start`) | Children: h2 (col 1), `div.flex.flex-col.gap-6` (col 2, or row 2 when stacked). Children are top-aligned, not stretched. |
| `r0.0.0.1` | `flex`, `flex-direction:column` | — | `gap-6` 24px (one child, inert) | default stretch | The `p` inside is capped by `max-w-[48ch]` = **572.83px** (Geist 18px), left-aligned in the column (not centered): @1440 col is 672 → p 572.8; @1024 col 464 → p 464; @768 col 744 → p 572.8; @390 p 366. |
| `r0.0.1.0` card grid | `flex` col (<800) → `tablet:grid` (≥800) | <800: `flex-col`; 800–1023: `tablet:grid-cols-2` = `repeat(2,minmax(0,1fr))` → 358px×2 @800, 408px×2 @900, 469.5px×2 @1023; ≥1024: `lg:grid-cols-3` = `repeat(3,minmax(0,1fr))` → **456px 456px 456px** @1440 (`gridTemplateRows` = one auto row `480.72px`), 317.33/317.33/317.34 @1024 | `gap-3` **12px** (<800) → `tablet:gap-5` **20px** row+col (≥800) | grid default `align-items:stretch` → cards in a row are **equal height** (tallest sets it) | **Only 2 posts but 3 columns at ≥1024: the 3rd column is empty** (x 968–1424 @1440). Cards do NOT stretch/center to fill; do not switch to `grid-cols-2` at lg. |
| `a.group` card (r0.0.1.0.0/.1) | `flex`, `flex-direction:column` | — | — | default stretch | `overflow:hidden`, `border-radius:6px`, `border:1px solid rgba(201,212,228,0.12)`, `background-color:rgb(5,6,8)`, `cursor:pointer`. Box-sizing border-box: cover width = card − 2px. |
| cover `div` (…0.0) | `block`, `position:relative` | — | — | — | `aspect-ratio: 2 / 1` (<800) → `8 / 5` (≥800); `width:100%`, `flex-shrink:0` (never squashed by the flex column); `border-bottom:1px solid rgba(201,212,228,0.12)`; `overflow:hidden`. `aspect-ratio` applies to the **border-box**, so the img (content box) is 1px shorter than the cover (see geometry). |
| cover `img` (…0.0.0) | `block`, `position:absolute` | — | — | — | `next/image fill`: inline `position:absolute;height:100%;width:100%;inset:0`; `object-fit:cover`, `object-position:50% 50%` (default center). Box-to-image crop: image is 1.905:1; in the 8:5 (1.6) box it fills height and crops ≈8% off each side; in the 2:1 box it fills width and crops ≈2.4% off top and bottom. |
| body `div` (…0.1) | `flex`, column | — | — | — | `flex:1 1 0%` (`flex-1`, computed `flex-basis:0%`) so it absorbs leftover height in the stretched card; `min-w-0`; padding **16px** (<800, `p-4`) / **20px** (≥800, `tablet:p-5`). Children are normal-flow blocks: h3 → tag (`mt-2` 8px) → excerpt (`mt-4` 16px). No `mt-auto`; when a card is stretched the extra space sits at the **bottom** (visible under card 2 at 1024). |
| link row `r0.0.2` | `flex` | row | — | `justify-end` | `mt-6` 24px above; link is `whitespace-nowrap`, `display:block`, width = content (47.41px), right edge = wrapper right edge. Arrow `<span aria-hidden>` is `inline` (14.7 × 18 px box). |

### Breakpoint Behavior

Regimes (min-width step-ups): `phone:` ≥390 · `tablet:` ≥800 · `lg:` ≥1024. **1440 = phone+tablet+lg; 1024 = phone+tablet+lg (exactly at lg); 768 = phone only — 768 is BELOW `tablet:` (800), not above it (the dispatch text "above `tablet:`" is wrong; verified: at 768 and 799 every `tablet:` rule is inert and the layout is the single-column stack); 390 = phone only.**

| Aspect | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Regime | phone·tablet·lg | phone·tablet·lg | phone (below tablet) | phone (exactly at 390) |
| Root height | 989.72 | 1004.41 | 1270.98 | 917.28 |
| Section padding (y / x) | 180 / 16 (`tablet:py-45`, `lg:px-4`) | 180 / 16 | 80 / 12 (`phone:py-20`, `px-3`) | 80 / 12 |
| Wrapper content width | 1408 | 992 | 744 | 366 |
| Header grid | 2 cols 672 + 64 + 672 | 2 cols 464 + 64 + 464 | 1 col 744 (rows 34.8 + 12 + 61.9) | 1 col 366 (same rows) |
| Header grid height | 61.9 | 92.8 (h2 wraps to 2 lines: "Research" / "notes and logs." via `text-balance`) | 108.7 | 108.7 |
| h2 size (`text-headline-1` → `tablet:text-headline-1-lg`) | 40 / 46.4 | 40 / 46.4 | 30 / 34.8 | 30 / 34.8 |
| Sub-paragraph | 572.8 × 61.9 (2 lines), x=752 | 464 × 61.9 (2 lines), x=544 | 572.8 × 61.9 (2 lines) | 366 × 61.9 (2 lines) |
| Header → cards gap | `mt-10` 40 | 40 | 40 | 40 |
| Cards container | grid 3 cols (`lg:grid-cols-3`), 2nd row none, gap 20 | grid 3 cols 317.3, gap 20 | flex-col, gap 12 | flex-col, gap 12 |
| Cards visible | 2 (col 1–2; col 3 empty) | 2 (col 1–2; col 3 empty) | 2 stacked full width | 2 stacked full width |
| Card size | 456 × 480.7 each | 317.3 × 464.5 each (equal, stretched) | 744 × 451.6 each | 366 × 286.9 / 366 × 262.6 (heights differ — card 1 title wraps to 2 lines, no equal-height because flex-col not grid) |
| Cover aspect / size | 8/5 → 454 × 283.75 | 8/5 → 315.3 × 197.1 | 2/1 → 742 × 371 | 2/1 → 364 × 182 |
| Body padding | 20 | 20 | 16 | 16 |
| Title lines (18px/24.3) | 1 (24.3) | card1: 2 lines (48.6), card2: 1 | 1 | card1: 2 lines (48.6), card2: 1 |
| Excerpt (`hidden` → `tablet:block`) | shown, 4 lines (92.4) | shown, card1 6 lines (138.6), card2 5 lines (115.5) | **display:none** | **display:none** |
| Link row | right-aligned, y=786.6 | right-aligned, y=801.3 | right-aligned, y=1167.9 | right-aligned, y=814.2 |

Intermediate regimes measured live (not covered by the four extraction viewports):

| vw | pad y/x | header | cards | cover | excerpt | root h |
|---|---|---|---|---|---|---|
| 360–389 | 64 / 12 (`phone:` inactive) | 1 col | flex-col | 2/1 (@360: 334×167) | none | 890.1 @360, 905.1 @375, 884.3 @389 |
| 600 | 80 / 12 | 1 col | flex-col | 2/1 574×287 | none | 1103 |
| 799 | 80 / 12 | 1 col | flex-col | 2/1 773×386.5 | none | 1302 |
| **800** (tablet cutover) | **180 / 32** | 2 cols 344+48+344 | **2 cols** 358+20+358 | **8/5** 356×222.5 | shown, 5 lines (115.5) | 1006.7 |
| 900 | 180 / 32 | 2 cols 394 | 2 cols 408 | 8/5 406×253.8 | shown, 5 lines | 1013.7 |
| 1023 | 180 / 32 | 2 cols 455.5 (gap 48) | 2 cols 469.5 | 8/5 467.5×292.2 | shown, 4 lines | 1029 |
| 1024 (lg cutover) | 180 / **16** | 2 cols 464 (gap **64**) | **3 cols** 317.3 | 8/5 | shown | 1004.4 |
| 1280 | 180 / 16 | 2 cols 592 | 3 cols 402.7 | 8/5 400.7×250.4 | 5 lines | 1003.8 |
| ≥1472 | 180 / 16, wrapper capped 1440 | 2 cols 688 | 3 cols 466.66 | 8/5 464.7×290.4 | 4 lines | 996.4 |

Height contributions are all content-driven; the section height therefore *changes with excerpt line-wrap* (e.g. 1004 @1024 vs 990 @1440). Do not hard-code heights.

### Z-index / Position

- The only positioning in the section: **cover `div` = `position:relative`** (containing block for the img) and **img = `position:absolute; inset:0; width/height:100%`** (inline style from `next/image fill`). No `top/left` offsets on any relative element, no fixed/sticky elements, no `z-index` anywhere, no `isolation`, no `pointer-events` overrides, no pseudo-elements (`before/after` absent in the jsonl).
- Clipping: cover `overflow:hidden` clips the hover-scaled image; card `overflow:hidden` + `border-radius:6px` clips the cover's top corners (cover has no own radius). Section itself is not clipped (`overflow:visible`); horizontal overflow is handled by the parent `main.overflow-x-clip`.
- Stacking: hovered image scales *inside* the cover without leaving it — no z-index needed, and no shadow to layer.
- Every text node is normal flow; `h3` is a flex item of the body column (`display` computes to `flow-root`).

### Measured geometry

Root-relative coordinates (root `#blog` top = y 0, left = x 0), from `elements.<vw>.jsonl` (rects are `getBoundingClientRect`, so fractional).

**1440** (section 1440 × 989.72; page y 7396 → 8386)

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section (r0) | 0 | 0 | 1440 | 989.72 |
| wrapper (r0.0) | 16 | 180 | 1408 | 629.72 |
| header grid (r0.0.0) | 16 | 180 | 1408 | 61.91 |
| h2 (r0.0.0.0) | 16 | 180 | 672 | 46.39 |
| sub-p (r0.0.0.1.0) | 752 | 180 | 572.83 | 61.91 |
| cards wrapper `mt-10` (r0.0.1) / grid (r0.0.1.0) | 16 | 281.9 | 1408 | 480.72 |
| card 1 (r0.0.1.0.0) | 16 | 281.9 | 456 | 480.72 |
| card 1 cover (…0.0) | 17 | 282.9 | 454 | 283.75 |
| card 1 img (…0.0.0) | 17 | 282.9 | 454 | 282.75 |
| card 1 body (…0.1) | 17 | 566.7 | 454 | 194.97 |
| card 1 h3 | 37 | 586.7 | 414 | 24.30 |
| card 1 tag | 37 | 619.0 | 414 | 14.30 |
| card 1 excerpt | 37 | 649.3 | 414 | 92.38 |
| card 2 (r0.0.1.0.1) | 492 | 281.9 | 456 | 480.72 |
| card 2 cover / img | 493 | 282.9 | 454 | 283.75 / 282.75 |
| card 2 body / h3 / tag / excerpt | 493 / 513 / 513 / 513 | 566.7 / 586.7 / 619.0 / 649.3 | 454 / 414 / 414 / 414 | 194.97 / 24.30 / 14.30 / 92.38 |
| (empty 3rd grid column) | 968 | 281.9 | 456 | — |
| link row (r0.0.2) | 16 | 786.6 | 1408 | 23.09 |
| "Blog →" link (r0.0.2.0) | 1376.6 | 786.6 | 47.41 | 23.09 |
| arrow span | 1409.3 | 788.6 | 14.7 | 18 |

Vertical budget @1440: 180 (pad) + 61.91 (header) + 40 (`mt-10`) + 480.72 (cards) + 24 (`mt-6`) + 23.09 (link) + 180 (pad) = 989.72. Card height = 1 border + 283.75 cover (incl. its 1px bottom border) + body 194.97 (20 + 24.3 + 8 + 14.3 + 16 + 92.38 + 20) + 1 border.

**1024** (section 1024 × 1004.41)

| Element | x | y | w | h |
|---|---|---|---|---|
| header grid / h2 (2 lines) | 16 | 180 | 992 / 464 | 92.78 |
| sub-p | 544 | 180 | 464 | 61.91 |
| cards grid | 16 | 312.8 | 992 | 464.53 |
| card 1 / card 2 | 16 / 353.3 | 312.8 | 317.33 | 464.53 (both) |
| cover / img | card+1 | 313.8 | 315.33 | 197.08 / 196.08 |
| body | card+1 | 510.9 | 315.33 | 265.45 |
| card 1 h3 (2 lines) / tag / excerpt (6 lines) | 37 | 530.9 / 587.5 / 617.8 | 275.33 | 48.59 / 14.30 / 138.56 |
| card 2 h3 / tag / excerpt (5 lines) | 374.3 | 530.9 / 563.2 / 593.5 | 275.33 | 24.30 / 14.30 / 115.47 |
| link | 960.6 | 801.3 | 47.41 | 23.09 |

**768** (section 768 × 1270.98): wrapper x12 y80 w744; header grid 744 × 108.70 (h2 744×34.80 at y80; sub-p 572.83×61.91 at y126.8); cards grid x12 y228.7 744×915.19; card 1 x12 y228.7 744×451.59 (cover 742×371 at x13 y229.7; img 742×370; body y600.7 742×78.59 pad 16; h3 y616.7 710×24.3; tag y649.0 710×14.3; excerpt `display:none`); card 2 x12 y692.3 744×451.59 (12px gap); link x708.6 y1167.9 47.41×23.09.

**390** (section 390 × 917.28): wrapper x12 y80 w366; header grid 366 × 108.70; cards grid x12 y228.7 366×561.48; card 1 x12 y228.7 366×286.89 (cover 364×182 at y229.7; img 364×181; body y411.7 364×102.89; h3 2 lines 332×48.59 at y427.7; tag y484.3); card 2 x12 y527.6 366×262.59 (cover y528.6; body y710.6 364×78.59; h3 y726.6 332×24.3; tag y758.9); link x330.6 y814.2 47.41×23.09.

### Anti-patterns to avoid

- **Do not add a reveal/fade/slide-in animation, `IntersectionObserver`, or stagger** — the source section has none (verified before/after scroll and 12 s idle).
- **Do not clamp the excerpt to 2 lines** and do not append `…`: the source shows the full text (4 lines @1440). Port `tablet:line-clamp-2 tablet:block` verbatim (it renders `display:block`) and check computed `display:block`, height 92.4 @1440.
- **Do not make the excerpt visible below 800px** (768 is *below* `tablet:` → `display:none`); do not "fix" 768 to two columns.
- **Do not use `grid-cols-2` at ≥1024** or center the two cards: it is `lg:grid-cols-3` with an empty third column; cards are 456px @1440, not 692px.
- **Do not set card or cover heights.** Card height is content-driven (equal within a grid row via stretch); cover height comes only from `aspect-[2/1]` / `tablet:aspect-[8/5]` (border-box, so img is 1px shorter). Never use `h-[…]`, `vh`, or `min-h` for the section.
- **Do not put the image in `background-image` or as a plain `<img>` with fixed size** — use `next/image fill` inside the `relative` cover with `object-cover`, and keep the hover scale on the `<img>` (with cover `overflow-hidden`), not on the card.
- **Do not add a separate CTA/"Read more" or turn the title into its own link** — the whole card is one `<a>`; hover states use `group` on it.
- **Do not add hover lift, shadow, card background change, tag pill, or arrow motion** — only border → 0.18 alpha, title → `#8edc87`, image scale 1.03.
- **Do not animate hover on touch** — keep utilities from the framework so `@media (hover:hover)` gating is preserved (Tailwind v4's `hover:`/`group-hover:` already do this).
- **Do not use a monotonic padding scheme:** x-padding is 12 → 32 → 16 (`px-3 tablet:px-8 lg:px-4`); y is 64 (<390) → 80 (390–799) → 180 (≥800).
- **Do not center or widen the sub-paragraph**: it is left-aligned in column 2 with `max-w-[48ch]`.
- **Do not render the tag in uppercase text** — DOM text is lowercase `announcement`, uppercased by CSS only.
- **Do not add a light-theme block** for `blog-theme` — it never applies on the permanently dark site.

### Assets needed

- No new assets: both cover images are already in `clone/public/images/` as 1200×630 crops (see mapping above); if re-fetching is ever needed use the exact Sanity URLs with `rect`, `w=1200&h=630&q=85&fit=crop&auto=format` listed in the DOM-skeleton section. No SVGs/icons in this section (the `→` is a text glyph in a span).

## Flags for merge

1. **Regime correction:** the dispatch note "768 is below `lg:` and above `tablet:`" is wrong for this site — `tablet:` is `min-width:800px`, so 768 is in the phone-only regime (1-col cards, no excerpt, 30px h2, `py-20`/`px-3`). The 800–1023 band (2-col cards, px-8, py-45) isn't one of the four extraction viewports; numbers for it are in the "Intermediate regimes" table (measured live at 800/900/1023).
2. **Excerpt is not clamped** (see Interaction model) — Typography/Components must not add an ellipsis or `line-clamp-2` effect; the brief's `…` is an abbreviation artifact. Clone's Tailwind 4.3.3 reproduces the same class order (verified), so the verbatim class string is correct.
3. **Custom utilities missing in `clone/src/app/globals.css`** (Typography/Colors agents own the final values, but layout heights depend on them): `text-headline-1` (`font-size:1.875rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)`), `tablet:text-headline-1-lg` (`2.5rem`, same lh/ls), `text-headline-3` (`1.125rem; lh var(--tw-leading,1.35)`), `text-body` (`0.875rem; lh var(--tw-leading,1.65)`), `text-body-lg` (`1.125rem; lh 1.65`), `text-label-mono` (`0.6875rem; lh var(--tw-leading,1.3); ls var(--tw-tracking,.14em)`), plus color utilities `text-fg` (`var(--text-primary)` #c9d4e4), `text-fg-secondary` and `text-fg-muted` (both resolve to rgb(147,154,166) in dark), `text-green` (#8edc87), `border-border-strong` (`--border-strong` #c9d4e42e), `decoration-fg-muted/50`, and the variables `--pl-border` (= #c9d4e41f), `--blog-card`/`--blog-cover` (= #050608). None of these exist in the clone yet (grep found no `text-headline`/`text-body` etc. anywhere in `clone/src`). Computed line-heights that must come out: h2 46.4/34.8 (`leading-[1.16]`), sub-p 30.96 (`leading-[1.72]`), h3 24.3, tag 14.3, excerpt/link 23.1.
4. **Colors:** `hover.json` confirms the hover deltas listed above; `--text-secondary` == `--text-muted` in dark, hence the "Blog →" link has no visible hover change.
5. **Global base conflict:** the clone's `@layer base { * { @apply border-border outline-ring/50 } }` would tint the keyboard focus ring green/50 instead of the source's currentColor `rgb(201,212,228)` default ring, and `border-border` is overridden here by the explicit border color classes (fine). Minor; mention to whoever owns globals.
6. **Not verified:** the exact focus-ring color the UA draws (`outline: auto 1px` computed color reads `rgb(201,212,228)`); behavior of `next/image` srcset selection in the clone (source picked `w=384` at DPR 1 @1440 because `sizes` ends `360px`) — keep `sizes` verbatim to get the same soft rendering; did not test print/`prefers-reduced-motion` (no animation exists, but the 500 ms image scale has no `motion-reduce:` guard in the source).
