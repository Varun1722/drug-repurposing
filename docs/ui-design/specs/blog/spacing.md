## Spacing — Blog

> Section `#blog` ("Research notes and logs."), root class `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`.
> Sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl` (paths `r0…`), `dom.html`, `custom-css.css`, `hover.json`,
> screenshots at all four viewports, plus an isolated Playwright probe (scratchpad `blog-spacing/probe.mjs`, `reveal.mjs`) at
> 320 / 389 / 390 / 599 / 767 / 799 / 800 / 900 / 1023 / 1024 / 1279 / 1440 / 1920 (`window.innerWidth` asserted each run).
> Tailwind v4 base `--spacing: .25rem` (4px) — `styles.json` line 175. All px are computed values; every class string below is verbatim from `cls`.
> `blog-theme` custom CSS only remaps **colors** (`--blog-card`, `--blog-cover`, `--blog-pill-*`, light-theme palette); it has **no spacing rules**.
> Section has margin 0 at every viewport (no gap to neighbours; `#pipeline` above and `#faq` below abut it).

### Section container

Section `r0` (`display:block`, `box-sizing:border-box`) — `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`

| Viewport | padding T/B | padding L/R | Producing classes | Section height |
|---|---|---|---|---|
| 1440 | **180px** | **16px** | `tablet:py-45` (45×4) · `lg:px-4` | 989.72px |
| 1024 | **180px** | **16px** | `tablet:py-45` · `lg:px-4` | 1004.41px |
| 768 | **80px** | **12px** | `phone:py-20` · `px-3` | 1270.98px |
| 390 | **80px** | **12px** | `phone:py-20` · `px-3` | 917.28px |

Full breakpoint ramp (verified with the probe, not just the four captures):

| Band | py | px | Notes |
|---|---|---|---|
| < 390 (320, 389) | 64px (`py-16`) | 12px (`px-3`) | `phone:` not active |
| 390 – 799 | 80px (`phone:py-20`) | 12px (`px-3`) | 390/599/767/799 identical |
| 800 – 1023 | 180px (`tablet:py-45`) | **32px** (`tablet:px-8`) | 800/900/1023 measured; the 32px band is not in the four standard captures |
| ≥ 1024 | 180px | 16px (`lg:px-4`) | 1024/1279/1440/1920 identical |

Inner wrapper `r0.0`: `mx-auto w-full max-w-[1440px]`, padding 0, margin auto. Width = viewport − 2×px: **1408** @1440, **992** @1024, **744** @768, **366** @390. The 1440px cap binds only from viewport ≥ 1472 (1920 → 1440px wide, centred; probe-verified). At exactly 1440 it does **not** bind (content = 1408).
Content x-range @1440: 16 → 1424.

### Component spacing

Paths are relative to root `r0`; `X` = card index (`r0.0.1.0.0` / `r0.0.1.0.1`). Values are 1440 unless noted; per-viewport deltas are in "Responsive spacing changes".

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section `r0` | 180px 16px 180px 16px | 0 | – | `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45` |
| Container `r0.0` | 0 | 0 auto (`mx-auto`) | – | `mx-auto w-full max-w-[1440px]` |
| Header grid `r0.0.0` (1408×61.91) | 0 | 0 | col **64px**, row **20px** (`grid-template-columns: 672px 672px`) | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` (note trailing space in source) |
| Heading `h2` `r0.0.0.0` (672×46.39) | 0 | 0 | – | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` (40px / 46.4px) |
| Sub wrapper `r0.0.0.1` (672×61.91) | 0 | 0 | 24px (`row-gap`/`column-gap`) — **inert**: single child | `flex flex-col gap-6` |
| Sub paragraph `r0.0.0.1.0` (572.83×61.91) | 0 | 0 | – | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` (18px / 30.96px, 2 lines) |
| Cards wrapper `r0.0.1` (1408×480.72) | 0 | **top 40px** | – | `mt-10` |
| Card grid `r0.0.1.0` | 0 | 0 | col **20px**, row **20px** (`456px 456px 456px`) | `flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3 ` |
| Card `a` `X` (456×480.72) | 0 (children start at border-box + 1px) | 0 | 0 (flex-col, children touch) | `group flex flex-col overflow-hidden rounded-[6px] border border-[color:var(--pl-border)] bg-[var(--blog-card)] transition-colors hover:border-border-strong` — border **1px** all sides, radius 6px |
| Cover `X.0` (454×283.75) | 0 | 0 | – | `relative aspect-[2/1] w-full shrink-0 overflow-hidden border-b border-[color:var(--pl-border)] bg-[var(--blog-cover)] tablet:aspect-[8/5]` — `border-bottom: 1px` (counted inside the 283.75) |
| Image `X.0.0` (454×282.75) | 0 | 0 | – | `object-cover transition-transform duration-500 group-hover:scale-[1.03]` + inline `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent` (next/image `fill`) |
| Card body `X.1` (454×194.97) | **20px** all sides | 0 | 0 (spacing via child margins) | `flex min-w-0 flex-1 flex-col p-4 tablet:p-5` |
| Title `h3` `X.1.0` (414×24.30; ≤2 lines = 48.59) | 0 | 0 | – | `line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3` (18px / 24.3px) |
| Category tag `p` `X.1.1` (414×14.30) | 0 | **top 8px** | – | `mt-2 font-mono text-label-mono uppercase text-fg-muted` (11px / 14.3px) |
| Excerpt `p` `X.1.2` (414×92.38 = 4 lines) | 0 | **top 16px** | – | `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` (14px / 23.1px) |
| "Blog →" row `r0.0.2` (1408×23.09) | 0 | **top 24px** | – | `mt-6 flex justify-end` |
| "Blog →" link `r0.0.2.0` (47.41×23.09) | 0 | 0 | – | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` — href `/blog`; label `Blog ` + `<span aria-hidden="true">→</span>` (`r0.0.2.0.0`, 14.7×18 inline, 768/390 at x=741.3/363.3) |

Card hrefs (whole card is one `<a>`, no separate CTA): X=0 `/blog/designing-medicine-one-binder-at-a-time`, X=1 `/blog/introducing-bios`. Footer link `/blog`.
No dividers or separators besides the 1px `border-b` under the cover. No tooltips, badges (the tag is plain mono text, no padding/pill box), or buttons.

### Vertical rhythm

Measured @1440, y relative to section top (`rect` bottoms → next tops). Sum check: 180 + 61.91 + 40 + 480.72 + 24 + 23.09 + 180 = **989.72** ✓.

1. Section top **0** → header grid top **180** — `padding-top` on section (`tablet:py-45`).
2. Header grid **180 → 241.91** (61.91). Two columns, `items-start`: `h2` 180 → 226.39 (46.39, one line) and sub paragraph 180 → 241.91 (2 × 30.96). **There is no vertical h2→sub gap at ≥800** — they are side-by-side and both start at y=180; the grid row is as tall as the taller cell (the sub). The 20px `row-gap` only shows when they stack (<800: 12px, see below).
3. Header grid bottom 241.91 → cards wrapper top **281.91** = **40px** — `margin-top` on `r0.0.1` (`mt-10`); constant at all viewports.
4. Card `281.91 → 762.63` (480.72), internal stack:
   - 1px border-top (281.91 → 282.91)
   - cover 282.91 → 566.66 (283.75 incl. 1px `border-b`; image 282.75)
   - body top 566.66 → `padding-top` **20px** → h3 top 586.66 (24.30) → bottom 610.96
   - h3 → tag **8px** (`mt-2` on tag) → tag 618.96 → 633.26 (14.30)
   - tag → excerpt **16px** (`mt-4` on excerpt) → 649.26 → 741.64 (92.38, 4 lines × 23.1)
   - excerpt → card inner bottom **20px** (`padding-bottom` of body) → 761.64
   - 1px border-bottom → 762.63
5. Card grid bottom 762.63 → "Blog →" row top **786.63** = **24px** — `margin-top` on `r0.0.2` (`mt-6`).
6. Row 786.63 → 809.72 (23.09) → section bottom **989.72** = **180px** `padding-bottom`.

Horizontal rhythm @1440: cards at x=16 and x=492 (456 wide, **20px** column gap); 3rd grid column (x 968 → 1424) is empty — only two posts. Card text inset = 1px border + 20px padding = x 37 / 513. Header: `h2` x 16 → 688; **64px** column gap; sub column x 752 → 1424, paragraph text width 572.83 (`48ch`) so right edge 1324.83.

Vertical rhythm @768/390 (stacked): section top 0 → grid 80 (`phone:py-20`) → `h2` 80 → 114.8 (34.8) → **12px** (`gap-y-3` row-gap) → sub 126.8 → 188.7 (61.91) → **40px** → cards 228.7 → card→card **12px** (`gap-3`, `flex-col`) → last card bottom → **24px** → Blog row (23.09) → **80px** → end. Card 1 @768 = 228.7 → 680.3; card 2 = 692.3 → 1143.9; row 1167.9 → 1191.0; end 1271.0 ✓. @390: cards 228.7 → 515.6 and 527.6 → 790.2; row 814.2 → 837.3; end 917.3 ✓.

### Spacing scale detected

Ascending, unique across all four viewports and the probe bands (Tailwind step in parens; `--spacing` = 4px):

`1px (border)`, `8px (2)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `32px (8)`, `40px (10)`, `48px (12)`, `64px (16)`, `80px (20)`, `180px (45)`

Non-scale / derived values that appear as sizes: `572.83px` (`max-w-[48ch]`, 1ch = 11.934px in Geist 18px), `6px` radius (`rounded-[6px]`, not spacing), line-heights `14.3 / 23.1 / 24.3 / 30.96 / 46.4 / 34.8px`. 64px only appears as `lg:gap-x-16` (header column gap) and as the sub-390 section `py-16`; 32px only as `tablet:px-8` (800–1023 band).

### Responsive spacing changes

Variants: `phone:` = min-width 390, `tablet:` = min-width 800, `lg:` = min-width 1024. Cells are computed px.

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding T/B | 180 | 180 | 80 | 80 | `py-16 phone:py-20 tablet:py-45` (64 below 390) |
| Section padding L/R | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` (32 at 800–1023) |
| Container width | 1408 | 992 | 744 | 366 | derived (`w-full`, viewport − 2×px; capped 1440 at ≥1472) |
| Header grid columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | `grid-cols-1 tablet:grid-cols-2` |
| Header column-gap | 64 | 64 | 48 (unused, 1 col) | 48 (unused) | `gap-x-12 lg:gap-x-16` (48 used at 800–1023) |
| Header row-gap (h2 → sub when stacked) | 20 (unused) | 20 (unused) | **12** (used) | **12** (used) | `gap-y-3 tablet:gap-y-5` |
| `h2` height / lines | 46.39 / 1 | 92.78 / 2 | 34.80 / 1 | 34.80 / 1 | font-size 40→30 (`text-headline-1` / `tablet:text-headline-1-lg`); wraps at 1024 because the col is 464px |
| Header grid height | 61.91 | 92.78 | 108.70 | 108.70 | derived (content) |
| Header → cards | 40 | 40 | 40 | 40 | `mt-10` (no variant) |
| Card layout | grid, 3 cols | grid, 3 cols | flex-col | flex-col | `flex flex-col … tablet:grid tablet:grid-cols-2 … lg:grid-cols-3` (2 cols at 800–1023) |
| Card gap (row & col) | 20 | 20 | 12 | 12 | `gap-3 tablet:gap-5` |
| Card width | 456 | 317.33 | 744 | 366 | derived (grid `1fr` cols / `w-full` flex item) |
| Card height | 480.72 (both) | 464.53 (both) | 451.59 (both) | 286.89 / 262.59 | derived (content; grid rows stretch, flex-col does not) |
| Cover aspect | 8/5 | 8/5 | 2/1 | 2/1 | `aspect-[2/1] tablet:aspect-[8/5]` |
| Cover height (incl. 1px border-b) | 283.75 | 197.08 | 371.00 | 182.00 | derived from width ÷ aspect (border-box) |
| Card body padding | 20 | 20 | 16 | 16 | `p-4 tablet:p-5` |
| Title → tag | 8 | 8 | 8 | 8 | `mt-2` |
| Tag → excerpt | 16 | 16 | n/a (excerpt `display:none`) | n/a | `mt-4 hidden … tablet:block` |
| Excerpt height (card 1 / 2) | 92.38 / 92.38 (4 lines) | 138.56 / 115.47 (6 / 5 lines) | 0 (hidden) | 0 (hidden) | `hidden tablet:block`; height is content-driven |
| Title lines (card 1) | 1 (24.30) | 2 (48.59) | 1 (24.30) | 2 (48.59) | width-driven; capped at 2 by `line-clamp-2` |
| Cards → "Blog →" row | 24 | 24 | 24 | 24 | `mt-6` |
| Section height | 989.72 | 1004.41 | 1270.98 | 917.28 | derived |

Intermediate probe values (for reference): 800 → container 736, header cols 344/344 gap 48, h2 wraps (92.78), card grid 2 × 358, cover 8/5 = 222.5, body pad 20, section 1006.73. 900 → 836, 394/394, 2 × 408, section 1013.69. 1023 → 959, 455.5/455.5, 2 × 469.5, section 1029.03. 1279 → 3 × 402.33, header grid 61.91 (h2 one line again), section 1003.56. 1920 → container 1440, 3 × 466.66, section 996.38.

### Sizes that behave like spacing

- **Cover box height is derived, not fixed.** `aspect-[2/1]` (<800) / `tablet:aspect-[8/5]` (≥800) applied with `w-full`; aspect-ratio uses the **border-box**, so the 1px `border-b` is included: 454 ÷ 1.6 = 283.75 = 282.75 image + 1px border. The `<img>` is `position:absolute; inset:0; width/height:100%` (padding-box, so 1px shorter than the cover). Do not hardcode 283.75 / 371 / 182.
- **Card widths derived.** ≥1024: `grid-cols-3` = `(container − 40) / 3`; 800–1023: `grid-cols-2`; <800: full width. With only 2 posts the **third column stays empty** at ≥1024 (cards left-aligned, no centring, no span).
- **Card height derived**, grid rows stretch both cards to the taller one; body is `flex-1 min-w-0`, so the shorter card's body gains trailing empty space (visible at 1024: card 2 body 265.45 vs its content ~218). Below 800 the list is `flex-col` (no stretch): card 1 vs 2 differ at 390 (286.89 vs 262.59) because card 1's title wraps to 2 lines.
- **Excerpt is NOT line-clamped.** `tablet:line-clamp-2` is defeated by `tablet:block` (computed `display:block`, `-webkit-line-clamp:2` present but inert, `overflow:hidden`). The full text renders with no ellipsis (4 lines @1440, 5–6 @800–1279 depending on width). Height is content-driven — do not fix it to 2 lines (46.2px). `content.txt` confirms the text is complete. Below 800 it is `display:none` (its `mt-4` disappears with it).
- **Title clamp is effective**: `line-clamp-2` → max height 48.59px (2 × 24.3), extra lines clipped.
- **Header sub-paragraph width**: `max-w-[48ch]` = 572.83px at 1440/768 (Geist 18px; font-dependent — keep the `ch` unit, don't hardcode px). It is narrower than its column only when the column > 572.83 (1440: col 672; 768: col 744); at 1024 the col (464) is the limit; at 390 it's 366 (col).
- **Line-height-driven heights** (depend on the typography tokens, must be reproduced exactly): `text-headline-3` 18px → 24.3px (1.35); `text-label-mono` 11px → 14.3px (1.3); `text-body` 14px → 23.1px (1.65); `text-body-lg` 18px with explicit `leading-[1.72]` → 30.96px; h2 explicit `leading-[1.16]` → 46.4px (40px) / 34.8px (30px).
- **Hit targets:** whole card is the `<a>` (`display:flex`, 456×480.72 @1440), so the click area = card box. "Blog →" link hit area = its text box, 47.41×23.09, **no** expanded hit area, no padding. Focus ring/outline not observed to add spacing (`outline: none 3px`).
- **Hover does not change layout.** `group-hover:scale-[1.03]` sets the individual CSS `scale` property (Tailwind v4 emits `scale:` not `transform`); measured hovered img box 467.62×291.23 (=454×1.03 / 282.75×1.03) but the cover has `overflow-hidden`, so card stays 456×480.72 and the cover 454×283.75. Transition `transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)` (`duration-500`). Card border colour change only (0.15s). `hover.json`: card border `rgba(201,212,228,0.12)` → `0.18`; h3 colour → `rgb(142, 220, 135)`; "Blog →" link no computed change in the captured pass.
- **No reveal-on-scroll spacing shift.** Probe compared before/after scrolling at 1440: section height 989.72 and card-1 offset 281.91 identical; no element has a non-`none` transform, opacity ≠ 1, or hidden visibility. `anims.json` empty. No stagger offsets to reproduce.

### Tailwind mapping

Exact px → class (v4, 4px/step):

| Value | Class | Where |
|---|---|---|
| 1px | `border` / `border-b` | card border (all sides); cover bottom border |
| 6px | `rounded-[6px]` | card radius (not spacing) |
| 8px | `mt-2` | card tag top margin |
| 12px | `px-3` · `gap-y-3` · `gap-3` | section side padding <800; header row-gap <800; card gap <800 |
| 16px | `lg:px-4` · `p-4` · `mt-4` | section side padding ≥1024; card body padding <800; excerpt top margin |
| 20px | `tablet:p-5` · `tablet:gap-y-5` · `tablet:gap-5` | card body padding ≥800; header row-gap ≥800; card grid gap ≥800 |
| 24px | `mt-6` · `gap-6` (inert) | cards → "Blog →" row; sub wrapper |
| 32px | `tablet:px-8` | section side padding 800–1023 only |
| 40px | `mt-10` | header → cards |
| 48px | `gap-x-12` | header column-gap <1024 (used only 800–1023) |
| 64px | `lg:gap-x-16` · `py-16` | header column-gap ≥1024; section `py` <390 |
| 80px | `phone:py-20` | section top/bottom 390–799 |
| 180px | `tablet:py-45` | section top/bottom ≥800 (v4 arbitrary numeric step: 45 × 4) |
| 572.83px | `max-w-[48ch]` | sub paragraph max width |
| 1440px | `max-w-[1440px]` | container cap |
| 2:1 / 8:5 | `aspect-[2/1]` / `tablet:aspect-[8/5]` | cover ratio |

Copy-ready class strings (identical to the source):
- Section: `blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45`
- Container: `mx-auto w-full max-w-[1440px]`
- Header grid: `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16`
- Sub wrapper: `flex flex-col gap-6`
- Cards wrapper: `mt-10`
- Card grid: `flex flex-col gap-3 tablet:grid tablet:grid-cols-2 tablet:gap-5 lg:grid-cols-3`
- Card body: `flex min-w-0 flex-1 flex-col p-4 tablet:p-5`
- Tag: `mt-2 font-mono text-label-mono uppercase text-fg-muted`
- Excerpt: `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` (or drop `tablet:line-clamp-2` — it is a no-op; see flag)
- Blog row: `mt-6 flex justify-end`

## Flags for merge

- **Excerpt clamp is a no-op (contradicts the unit brief's "CSS line-clamp / truncated with …").** `content.txt` and the DOM hold the full, untruncated excerpt; `tablet:block` overrides `tablet:line-clamp-2`'s `display:-webkit-box`, so all lines render (4 @1440). Layout/Typography/Components must not add an ellipsis or a 2-line max-height. If the builder copies the class verbatim, verify in the built CSS that computed `display` is `block` (Tailwind ordering); safest is to omit `tablet:line-clamp-2` on the excerpt only.
- **Padding is 32px at 800–1023 (`tablet:px-8`)**, not captured by the 4 standard viewports; 2-col card grid and 48px header column-gap apply in that band too. Below 390 `py` drops to 64px.
- **Not yet defined in `clone/src`** (grep for `headline-1`, `label-mono`, `text-body`, `pl-border`, `--blog` found nothing): utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-label-mono`, `text-body`, `text-body-lg` and the CSS var `--pl-border` (`#c9d4e41f`); the source's `text-fg*` / `text-green` / `border-border-strong` names likewise need mapping to the clone's `text-bios-*` / `border-bios-*` tokens. Section heights depend on their exact line-heights (see "Sizes that behave like spacing"); Typography/Colors specs must supply them or the section will not hit 990 / 1004 / 1271 / 917.
- **`--pl-border` is not scoped by `blog-theme`** (it is the page-level token, `rgba(201,212,228,0.12)`); card + cover borders both use it. `hover:border-border-strong` resolves to `rgba(201,212,228,0.18)` in the measured dark theme (hover.json) — token naming vs `--pl-border-strong: #c9d4e42e` (0.18) is consistent. Colors dimension owns the values; the `[data-theme="light"] .blog-theme` block is unreachable in the default dark render.
- **Third grid column is intentionally empty** at ≥1024 (3-col grid, 2 posts). Layout dimension: don't switch to 2 cols at lg.
- **`h2` wraps to 2 lines at 800 / 900 / 1023 / 1024** (header col 344–464px) and is one line at 1279 / 1440 (col 591.5+); the exact flip width between 1024 and 1279 was not bisected. When it wraps, the header grid is 92.78px tall (drives section height 1004.41 @1024). Typography owns `text-balance`.
- Unverified: none of the values above are `[UNVERIFIED]`; the `sizes`/srcset/quality of the cover images and cover object-position are outside this dimension.
