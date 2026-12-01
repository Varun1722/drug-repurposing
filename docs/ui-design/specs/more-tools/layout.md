## Layout Analysis — More-tools ("More useful tools for scientists")

> Source: `main > *:nth-child(5)` of https://ai.bio.xyz/ (a bare `<section>`, **no `id`**, no `aria-*`, no `data-*` from the site).
> Its neighbours in `<main>`: 4th child = `#software` (above), 6th child = `#hardware` (below, intentionally skipped in the clone).
> Numbers come from `docs/qa/sections/more-tools/elements.<vw>.jsonl` and were re-verified with isolated headless-Chromium Playwright
> scripts (scratch: `.../scratchpad/more-tools-layout/probe1..5.mjs`; every run asserted `window.innerWidth`). Rects are **root-relative**
> (section top-left = 0,0) unless stated. Page-y of the root: 3610 (1440) · 3610 (1024) · 3123 (768) · 2974 (390).

### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

**The whole section is STATIC except one thing: a blinking caret glyph (`▍`) after the command. The command is NOT typed out. The stats do NOT count up. Nothing reveals on scroll. Cards and the terminal have no hover/click behaviour.**

| Part | Mode | Evidence |
|---|---|---|
| Heading, sub-copy, terminal text, stat row, 4 tool cards | **static** | Text present in SSR DOM at load (`$ bios design --target GLP1R --n 100▍`, `100 DESIGNS / 3 ENGINES / 6 FILTERS / ~35 MIN / $8 COMPUTE`). Sampled every 100 ms for 3 s off-screen + 22 s in view + scroll-away + scroll-back (probe1): `cmdText` and `stats` strings never changed (one distinct value only). Element-rect/innerText hash before vs after 12 s in view: IDENTICAL (probe5). No opacity/transform/filter/visibility differs from default on any element at load, at +0/150/400/1000/3000 ms after scrolling in (probe5) → **no entrance animation, no IntersectionObserver reveal.** |
| Caret `▍` (`r0.0.1.0.0.2`) | **timer-driven CSS blink, gated by an IntersectionObserver** (the only client component in the section — the site's `CommandCaret`) | `.bento-caret` animation `bento-caret 1.05s step-end infinite`; keyframes `@keyframes bento-caret { 50% { opacity: 0 } }` → visible 0–525 ms, hidden 525–1050 ms (measured: opacity trace 1,1,1,1,1,0,0,0,0,0 at 100 ms sampling, period ≈ 1.05 s). Only `getAnimations({subtree:true})` entry in the whole section is this one (probe5). |
| `<a>` "Open Science Index →" (`r0.0.3.0`) | **hover-driven** (underline colour only) + UA focus ring | see "Link behaviour" below |
| Everything else | none | The only `<a>/<button>/[tabindex]/[role]` in the section is that one link (probe3). Cards: computed `cursor:auto`, bg/border/transform/shadow identical at rest vs hover (probe3). |

**Caret gating (what the builder must reproduce).** `data-animation-active` starts `"false"` (SSR + first client render); CSS pauses the animation while it is `"false"`. The site's hook `useAnimationActivity(ref)` (no options) returns `active = inView && pageVisible && !reducedMotion`:
```
inView        = IntersectionObserver({ root: null, rootMargin: undefined(=0px), threshold: 0 /* amount "some" */ })  observing the CARET SPAN ITSELF (8x18px), NOT the section.
                ↑ measured (probe3, 900px-tall viewport): caret top 901 → false/paused; 899 → true/running; caret top -10 (bottom +7.9) → true; caret top -19 (fully above) → false.
pageVisible   = !document.hidden  (updated on `visibilitychange`; initial true)
reducedMotion = false during SSR/hydration, then real `prefers-reduced-motion: reduce` (framer-motion useReducedMotion)
active        = inView && pageVisible && !reducedMotion     → attribute data-animation-active={active} ("true"/"false")
```
Observed transitions (probe1/probe3): load with section off-screen → `false/paused`; scroll caret into viewport → `true/running` (already running 30 ms after the scroll, probe5); scroll away → `false/paused` (animation **pauses at its current phase**, it does not reset, so a paused caret can be frozen invisible — this is why `shot-1440-r0.png` shows no caret while 1024/768/390 do; it is not a layout difference). Scrolling back re-activates. With `prefers-reduced-motion: reduce` (probe3-B): `animation-name: none`, `data-animation-active="false"`, caret permanently visible (opacity 1).

Exact CSS (from `custom-css.css` + `anims.json`; put in `globals.css`):
```css
@media (prefers-reduced-motion: no-preference) {
  .bento-caret { animation: bento-caret 1.05s step-end 0s infinite normal none running; }
  .bento-caret[data-animation-active="false"] { animation-play-state: paused; }
}
@keyframes bento-caret { 50% { opacity: 0; } }
```
(The site already ships this same hook in other units, e.g. `#software`; if the clone has an equivalent activity hook, reuse it and set `amount`/`margin` to undefined.)

**Link behaviour (probe3, 1440):** rest `color: rgb(147,154,166)`, `text-decoration-color: oklab(0.6844 -0.0029 -0.0191 / 0.5)` (= that grey at 50 % alpha, from `decoration-fg-muted/50`), `text-underline-offset: 4px`, `cursor: pointer`. Hover (after 500 ms): text colour **unchanged** (`hover:text-fg-secondary` resolves to the same `rgb(147,154,166)`, because `--de-fg-secondary`/`--text-secondary` = `--bios-color-muted`), decoration colour → `rgb(147,154,166)` (alpha 50 % → 100 %). Transition = Tailwind `transition-colors`: `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-* 0.15s cubic-bezier(0.4,0,0.2,1)`. **No arrow movement** (the `→` span has `transform: none` at rest and hover; its rect is identical). Keyboard focus-visible: no custom class; UA default `outline: rgb(153,200,255) auto 1px`, `outline-offset: 1px`. `target="_blank" rel="noopener noreferrer"`, `href="https://index.bio.xyz"` (verbatim).

### DOM skeleton

`aria-hidden` / decorative nodes are marked (D).

```
section  cls="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45"                              r0
└─ div  cls="mx-auto w-full max-w-[1440px]"                                                         r0.0
   ├─ div  cls="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 "   r0.0.0   (header grid; note trailing space in cls)
   │   ├─ h2  cls="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg"   r0.0.0.0
   │   │       "More useful tools for scientists"
   │   └─ div  cls="flex flex-col gap-6"                                                            r0.0.0.1
   │       └─ p  cls="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary"       r0.0.0.1.0
   │             "Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis."
   ├─ div  cls="mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]"  r0.0.1   (terminal card outer)
   │   └─ div  cls="flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4"   r0.0.1.0
   │       ├─ p  cls="min-w-0 break-words leading-relaxed"                                          r0.0.1.0.0   (command line)
   │       │   ├─ span cls="text-[var(--de-green)]"  "$"                                            r0.0.1.0.0.0
   │       │   │  " "   ← a literal space text node between the `$` span and the command span
   │       │   ├─ span cls="break-all phone:break-words"  "bios design --target GLP1R --n 100"      r0.0.1.0.0.1
   │       │   └─ span cls="bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]" data-animation-active="false"  "▍"   r0.0.1.0.0.2   (U+258D; NO whitespace between it and the command span; the 4px gap is ml-1)
   │       └─ p  cls="flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]"   r0.0.1.0.1   (stat row)
   │           ×5 span  (no class)                                                                  r0.0.1.0.1.{0..4}
   │              └─ span cls="text-[var(--de-fg)]" "100"  , " " , "designs"   (number span, a space, then the lowercase label as a separate text node; CSS `uppercase` on the <p> renders DESIGNS)
   │           items: [100|designs] [3|engines] [6|filters] [~35|min] [$8|compute]
   ├─ div  cls="mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]"          r0.0.2   (tools frame)
   │   └─ div  cls="-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4"                              r0.0.2.0 (tools grid, pulled 1px up/left under the frame's overflow clip)
   │       ×4 div  cls="flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8"   r0.0.2.0.{0..3}   (NOT links/buttons — plain divs)
   │          ├─ div  cls="flex h-[50px] w-[50px] items-center justify-center rounded-[8px]" style="background-color:color-mix(in srgb, <ACCENT> 22%, #000)"   .0   (icon tile)
   │          │    └─ svg 20x20 (D, aria-hidden="true", class="lucide lucide-<name>", style="color:<ACCENT>")   .0.0    → docs/qa/sections/more-tools/svgs/N.svg
   │          └─ div  cls="mt-auto"                                                                 .1   (text block, bottom-aligned)
   │               ├─ p  cls="font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono"   .1.0
   │               └─ h3 cls="mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]"        .1.1
   │        card map (DOM order):
   │          r0.0.2.0.0  ACCENT=var(--de-blue)   svg 0 lucide-database                    p "Retrieve"  h3 "Bioinformatic Databases"
   │          r0.0.2.0.1  ACCENT=var(--de-purple) svg 1 lucide-square-dashed-mouse-pointer p "Segment"   h3 "Segment Anything"
   │          r0.0.2.0.2  ACCENT=var(--de-green)  svg 2 lucide-video                       p "Track"     h3 "Track Video"
   │          r0.0.2.0.3  ACCENT=#e0a44b (literal hex, not a var)  svg 3 lucide-target     p "Analyze"   h3 "Target Analysis"
   └─ div  cls="mt-4 flex justify-end"                                                              r0.0.3
       └─ a  cls="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
             href="https://index.bio.xyz" target="_blank" rel="noopener noreferrer"                 r0.0.3.0
             "Open Science Index " + <span aria-hidden="true">→</span> (D)                          r0.0.3.0.0
```
Icon tile background = `color-mix(in srgb, ACCENT 22%, #000)` → computed `color(srgb 0.0569 0.1449 0.1829)` (blue), `(0.1570 0.1208 0.2088)` (purple), `(0.1225 0.1898 0.1165)` (green), `(0.1933 0.1415 0.0647)` (amber). Icon stroke colour = ACCENT (`rgb(66,168,212)` / `rgb(182,140,242)` / `rgb(142,220,135)` / `rgb(224,164,75)`), `stroke-width 1.5`, 24×24 viewBox rendered at 20×20 (copy `svgs/0..3.svg` verbatim; they are stock Lucide icons: `database`, `square-dashed-mouse-pointer`, `video`, `target`).

### Container

- **Root `<section>`** (`r0`): `display:block`, width = viewport (1440/1024/768/390), no min/max width, `position: static`, `overflow: visible`, **background transparent** (`rgba(0,0,0,0)`; page bg is `rgb(5,6,8)` = `bios-ink` from `<body>`). **No background layers, no pseudo-elements, no canvas, no absolutely positioned children, no z-index anywhere in the unit** (grep of all four `elements.*.jsonl`: zero `position`/`zIndex`/`before`/`after`/`hidden` records).
  - Padding (measured): 1440 → `180px 16px`; 1024 → `180px 16px`; 768 → `64px 12px`; 390 → `64px 12px`.
  - Vertical padding classes: `py-14` (56px) base → `phone:py-16` (64px) → `tablet:py-45` (180px = 45×4px). **Height is content-driven** (padding + wrapper): 813.9 / 844.8 / 1130 / 867. Never set a height.
  - Horizontal padding is **non-monotonic** (12 → 32 → 16): `px-3` (12) below 800; `tablet:px-8` (32) for 800–1023; `lg:px-4` (16) ≥1024. Verified at 799/800/850/900/1023/1024/1280/1440/1920.
- **Inner wrapper** (`r0.0`): `mx-auto w-full max-w-[1440px]`, `display:block`. Because side padding is 16px at lg, content width = 1408 @1440 (NOT 1440). At 1920 it caps at 1440 and centres (x=240; header cols 688+64+688). Content widths: 1408 / 992 / 744 / 366 (1440/1024/768/390); 736 @800; 959 @1023.
- **Frames**: the terminal card (`r0.0.1`) and the tools frame (`r0.0.2`) are both `border:1px solid rgba(255,255,255,0.1)` (`--de-border` = `#ffffff1a`), `border-radius:6px`. Terminal frame bg `rgb(15,15,15)` (`--de-panel-bg`); tool cells bg `rgb(5,6,8)` (`--de-bg`, same as page → they look unfilled); tools frame itself has no bg. `overflow:hidden` **only on the tools frame** (it clips the -1px grid pull and rounds the corners). The terminal frame is `overflow: visible` and does not scroll (`scrollWidth == clientWidth == 1406`, probe3).

### Grid / Flex Config

**1. Header grid `r0.0.0`** — `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16`
- `align-items: flex-start` (Tailwind v4 `items-start`), so columns never stretch.
- 1440: `gridTemplateColumns: 672px 672px`, `columnGap 64px`, `rowGap 20px`, 1 row 61.9px. h2 at x=16 w=672; sub column at x=752 w=672.
- 1024: `464px 464px`, col-gap 64, row-gap 20; row 92.86px (both cells 92.8: h2 wraps to 2 lines via `text-balance`; p wraps to 3 lines).
- 768 / 390 (<800): `grid-cols-1` → `744px` / `366px`, `rowGap 12px` (`gap-y-3`); 2 rows: h2 (34.8 @768 one line; 69.6 @390 two lines) then sub column. `columnGap` computes 48px but is inert (one column).
- 800–1023: `tablet:grid-cols-2` with `gap-x-12` = 48px (e.g. 344px+344px @800; 455.5px+455.5px @1023). ≥1024: gap 64.
- `tablet:grid-cols-2` = `repeat(2, minmax(0,1fr))` — equal halves.
- Sub column `r0.0.0.1`: `flex flex-col gap-6` (24px), contains only the `<p>`. Keep the wrapper (it's the second grid item; the `<p>` inside is capped by `max-w-[48ch]` = 572.83px, so at 1440/768 the `<p>` is 572.8 wide inside a 672/744 column; at 1024/390 the column is narrower than 48ch so `<p>` fills it).

**2. Terminal row `r0.0.1.0`** — `flex flex-col gap-2 p-3 … tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4`
- <800: `flex-direction: column`, `gap 8px`, `padding 12px`, default `align-items: stretch`; two stacked paragraphs. ≥800: `row`, `align-items:center`, `justify-content: space-between`, padding 16px.
- Children: command `<p>` (`min-w-0 break-words`, may shrink) and stats `<p>` (`flex flex-wrap`). Command `<p>` is `display:block` with inline children: `$` (inline) · space · command span (inline; `word-break: break-all` + `overflow-wrap: break-word` from `phone:break-words`) · caret (`inline-block`, `margin-left 4px`, `translate: 0 -1px`; the utility sets the CSS `translate` property, so computed `transform` stays `none`).
- Line-height `leading-relaxed` = 1.625 → 17.875px on 11px text (command `<p>` height 17.9). Stats `<p>` line-height 14.3px (`text-label-mono` 1.3). Caret box = 8.17 × 17.875.
- **Stat row `r0.0.1.0.1`**: `display:flex; flex-wrap: wrap; column-gap 16px; row-gap 4px`. 1440 item x/w: designs 968.5/89.5 · engines 1074.1/73.3 · filters 1163.3/73.3 · min 1252.6/57.0 · compute 1325.6/81.4 (right edge 1407 = frame inner-right − 16 padding). Row is right-aligned only because of `justify-between` on the parent, not `justify-end` on itself.
- At 390 the stat row wraps into 2 lines (32.6px = 2×14.3 + 4): line 1 `100 DESIGNS · 3 ENGINES · 6 FILTERS` (x=25,130.5,219.8), line 2 `~35 MIN · $8 COMPUTE` (x=25, 98). At 768 it stays on one line (width 718 ≥ 438.5).
- **Intermediate widths (probe2/4):** in the 800–849px window the row-direction terminal is too narrow (needs ≥ 305.2 + 8 + 438.5 = 751.7px of inner width, reached at viewport 850): command `<p>` shrinks (w≈293 @820) and **breaks mid-word onto 2 lines (35.8px)** thanks to `break-all`, stats wrap to 2 lines (32.6px); terminal frame height 69.8px, root height 893.7. From 850px up it is the single-line 51.9px frame.

**3. Tools grid `r0.0.2.0`** — `-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4` (no gap; `gap:normal`)
- `margin: -1px 0 0 -1px`. Frame content width = wrapper − 2 (border). Grid width = frame content + 1 (the −1px left margin widens it): 1407 @1440, 991 @1024, 743 @768, 365 @390.
- ≥800: `repeat(4, minmax(0,1fr))` → `351.75px ×4` @1440, `247.75px ×4` @1024, `183.75px ×4` @800; single row 256px.
- <800: `repeat(2, minmax(0,1fr))` → `371.5px ×2` (rows `371.5px ×2`) @768; `182.5px ×2` (rows `182.5px ×2`) @390; 2 rows because the cells are squares.
- **Divider technique (do not "fix"):** cells carry only `border-l border-t`; the grid is pulled 1px up/left so each cell's leftmost/topmost border falls under the frame's `overflow:hidden` clip; the frame's own 1px border supplies the outer left/top/right/bottom lines; the cells' `border-l`/`border-t` supply the interior vertical/horizontal dividers. There is no `border-r`/`border-b` anywhere.

**4. Tool cell** `flex aspect-square min-h-0 flex-col … p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8`
- `display:flex; flex-direction:column`, `align-items: stretch`, no gap. Children: icon tile (50×50, `flex items-center justify-center`, radius 8px, holds the 20×20 svg centred: svg at +15/+15 inside tile) and text block `mt-auto` (auto top margin pushes it to the bottom → text is **bottom-anchored**; its top margin computes to whatever slack is left: 96.75px @1440, 244.25px @768, etc.).
- ≥800: `aspect-ratio:auto`, `min-height:256px` (`min-h-64`), padding 32px, border-box height = max(256, content) = **256** in every measured case (content min = 1+32+50+44.25(or 66.75)+32 ≤ 182 < 256). Width from the grid.
- <800: `aspect-ratio: 1 / 1`, `min-height:0`, padding 16px → cell height = cell width (371.5 @768, 182.5 @390). This is what makes the root 1130px tall at 768.
- Text block: `p` (label, 13.75px line = `leading-tight` 1.25 × 11px) then `h3` with `mt-2` (8px); `h3` line-height 22.5px (`leading-tight` × 18px); `[overflow-wrap:anywhere]`. At narrow cells the h3 wraps to 2 lines (45px): "Bioinformatic Databases" wraps at 1024 (col text width 182.75) and at 390 (149.5); "Segment Anything" wraps at 390 only. Wrapping never changes cell size (fixed by min-h/aspect), only shifts the label upward (bottom-anchored).

**5. Link row `r0.0.3`** — `mt-4 flex justify-end` → the `<a>` is a flex item (blockified: computed `display:block`), pinned to the right edge of the wrapper: `x = wrapperRight − 145.9`. Link is `whitespace-nowrap`, text-body 14px (line 23.1px), underline with 4px offset. Same at all viewports (never centred, never full-width).

### Breakpoint Behavior

Regimes. **`tablet:` = `@media (min-width:800px)`, `lg:` = `@media (min-width:64rem)` (1024px), and — verified in the site's compiled CSS (`013e21c4b4e5cbda.css`: `.phone\:py-16` and `.phone\:break-words` sit inside `@media (min-width:390px)`) — `phone:` = `@media (min-width:390px)`, NOT `max-width:799px`.** (The README and dim-layout brief say max-width; that is wrong — see Flags.) So: 1440 = tablet+lg · 1024 = tablet+lg (lg starts exactly at 1024) · **768 = below `tablet:`, above `lg:` — base + `phone:` regime** · 390 = base + `phone:` (390 is the exact `phone:` threshold).

| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
| Regime / active variants | `tablet:` + `lg:` | `tablet:` + `lg:` | base + `phone:` | base + `phone:` |
| Root height | **813.9** | **844.8** | **1130.0** | **867.0** |
| Root padding (y / x) | 180 / 16 (`tablet:py-45`, `lg:px-4`) | 180 / 16 | 64 / 12 (`phone:py-16`, `px-3`) | 64 / 12 |
| Wrapper content width | 1408 | 992 | 744 | 366 |
| Header layout | 2 cols `672 672`, gap-x 64, gap-y 20 | 2 cols `464 464`, gap-x 64 | 1 col `744`, gap-y 12 (sub-copy under h2) | 1 col `366`, gap-y 12 |
| h2 size / lines | 40px / 1 line (46.4) | 40px / **2 lines** (92.8) | 30px / 1 line (34.8) | 30px / **2 lines** (69.6) |
| Sub `<p>` | 572.8w (48ch cap), 2 lines, 61.9h | 464w, 3 lines, 92.9h | 572.8w, 2 lines, 61.9h | 366w, 4 lines, 123.8h |
| Terminal frame (h) | 51.9, row, centred, space-between | 51.9, row | **66.2**, column, gap 8, p 12 | **84.5**, column, gap 8, p 12 |
| Stat row | 1 line, right side | 1 line, right side (x=552.5) | 1 line, under command (y=243.6 root) | **2 lines** (3 + 2 items) |
| Tools grid | 4 cols × 351.75, cells **256h** (`min-h-64`, `aspect-auto`) | 4 cols × 247.75, cells 256h | **2×2** cells **371.5 square** (`aspect-square`) | **2×2** cells **182.5 square** |
| Cell padding | 32 | 32 | 16 | 16 |
| Tools frame height | 257 | 257 | 744 | 366 |
| Link row | right-aligned, y=610.8 | right, y=641.7 | right, y=1042.9 | right, y=779.9 |
| `display:none` flips | none | none | none | none |
| Reorder / hide | nothing is hidden or reordered at any width; DOM order is the visual order | | | |

Other measured widths (probe2/4): **1920** root 813.9, wrapper caps at 1440 centred (x=240), cards 359.75 × 256 · **1280** root 844.8 (h2 wraps, col 592) · **1023 / 900** px-8 (32), gap-x 48, root 844.8 · **850** root 875.8 (single-line terminal, sub `<p>` 4 lines) · **849 / 800** root 893.7 (terminal wraps, see above) · **799** (still `phone:`) root 1161.0, cells 387 square, wrapper 775. For viewports < 390 `phone:py-16` stops applying (py falls back to `py-14` = 56px) [inferred from the min-width:390 rule, not measured].

Vertical stack arithmetic (root-relative), useful for checking:
- 1440: 180 pad + 61.9 header + 32 (`mt-8`) + 51.9 terminal + 12 (`mt-3`) + 257 tools + 16 (`mt-4`) + 23.1 link + 180 pad = **813.9** ✓
- 1024: 180 + 92.9 + 32 + 51.9 + 12 + 257 + 16 + 23.1 + 180 = **844.8** ✓
- 768: 64 + 108.7 (34.8 + 12 + 61.9) + 32 + 66.2 + 12 + 744 + 16 + 23.1 + 64 = **1130** ✓
- 390: 64 + 205.4 (69.6 + 12 + 123.8) + 32 + 84.5 + 12 + 366 + 16 + 23.1 + 64 = **867** ✓
- Terminal frame height = 2 (border) + 2×padding + content (1440: 2+32+17.9 = 51.9 with the 17.875px command line as the tallest child; 768: 2+24+17.9+8+14.3 = 66.2; 390: 2+24+17.9+8+32.6 = 84.5).

### Z-index / Position

- **None.** Every element is `position: static`; no z-index, no `isolation`, no stacking contexts, no `pointer-events` overrides, no fixed/sticky/absolute. The only clipping is `overflow: hidden` on the tools frame `r0.0.2` (to hide the −1px grid pull and clip cell corners to the 6px frame radius).
- The caret is `inline-block` with `translate: 0 -1px` (does not create an overlap issue).
- The section is a plain block in `<main>`'s flow between `#software` and `#hardware`; it does not overlap either neighbour (root 3610 → 4424 @1440, `#hardware` starts at 4424).

### Measured geometry

Root-relative, viewport 1440 (`x, y, w, h`):

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section (`r0`) | 0 | 0 | 1440 | 813.9 |
| wrapper (`r0.0`) | 16 | 180 | 1408 | 453.9 |
| header grid (`r0.0.0`) | 16 | 180 | 1408 | 61.9 |
| h2 (`r0.0.0.0`) | 16 | 180 | 672 | 46.4 |
| sub column (`r0.0.0.1`) / p (`.0`) | 752 | 180 | 672 / 572.8 | 61.9 |
| terminal frame (`r0.0.1`) | 16 | 273.9 | 1408 | 51.9 |
| terminal row (`r0.0.1.0`) | 17 | 274.9 | 1406 | 49.9 |
| command `<p>` (`r0.0.1.0.0`) | 33 | 290.9 | 305.2 | 17.9 |
| `$` / command / caret spans | 33 / 49.3 / 330 | 291.9 / 291.9 / 289.9 | 8.1 / 276.8 / 8.2 | 14 / 14 / 17.9 |
| stat row (`r0.0.1.0.1`) | 968.5 | 292.7 | 438.5 | 14.3 |
| stat items x (w) | 968.5 (89.5) · 1074.1 (73.3) · 1163.3 (73.3) · 1252.6 (57.0) · 1325.6 (81.4) | 292.7 | – | 14.3 |
| tools frame (`r0.0.2`) | 16 | 337.8 | 1408 | 257 |
| tools grid (`r0.0.2.0`) | 16 | 337.8 | 1407 | 256 |
| cell 0 / 1 / 2 / 3 | 16 / 367.8 / 719.5 / 1071.3 | 337.8 | 351.8 each | 256 |
| icon tile (cell x + 33) | 49 / 400.8 / 752.5 / 1104.3 | 370.8 | 50 | 50 |
| svg (tile + 15) | 64 / 415.8 / 767.5 / 1119.3 | 385.8 | 20 | 20 |
| text block (`mt-auto`, cell x + 33) | 49 / 400.8 / 752.5 / 1104.3 | 517.5 | 286.8 | 44.3 |
| label `<p>` | (same x) | 517.5 | 286.8 | 13.75 |
| h3 | (same x) | 539.3 | 286.8 | 22.5 |
| link row (`r0.0.3`) | 16 | 610.8 | 1408 | 23.1 |
| `<a>` | 1278.1 | 610.8 | 145.9 | 23.1 |
| arrow span | 1409.3 | 612.8 | 14.7 | 18 |

Key rects at other widths:

| Element | 1024 (x,y,w,h) | 768 (x,y,w,h) | 390 (x,y,w,h) |
|---|---|---|---|
| section | 0,0,1024,844.8 | 0,0,768,1130 | 0,0,390,867 |
| wrapper | 16,180,992,484.8 | 12,64,744,1002 | 12,64,366,739 |
| header grid | 16,180,992,92.9 | 12,64,744,108.7 | 12,64,366,205.4 |
| h2 | 16,180,464,92.8 | 12,64,744,34.8 | 12,64,366,69.6 |
| sub column / p | 544,180,464,92.9 / same | 12,110.8,744,61.9 / p w572.8 | 12,145.6,366,123.8 / p w366 |
| terminal frame | 16,304.9,992,51.9 | 12,204.7,744,66.2 | 12,301.4,366,84.5 |
| command `<p>` | 33,321.9,305.2,17.9 | 25,217.7,718,17.9 | 25,314.4,340,17.9 |
| caret | 330,320.9,8.2,17.9 | 322,216.7,8.2,17.9 | 322,313.4,8.2,17.9 |
| stat row | 552.5,323.6,438.5,14.3 | 25,243.6,718,14.3 | 25,340.3,340,32.6 |
| tools frame | 16,368.7,992,257 | 12,282.9,744,744 | 12,397.9,366,366 |
| tools grid | 16,368.7,991,256 | 12,282.9,743,743 | 12,397.9,365,365 |
| cells (x,y) w×h | (16 / 263.8 / 511.5 / 759.3, 368.7) 247.8×256 | (12,282.9) (383.5,282.9) (12,654.4) (383.5,654.4) 371.5×371.5 | (12,397.9) (194.5,397.9) (12,580.4) (194.5,580.4) 182.5×182.5 |
| icon tile (cell 0) | 49,401.7,50,50 | 29,299.9,50,50 | 29,414.9,50,50 |
| text block cell 0 / cell 1 | 49,526,182.8,66.8 / 296.8,548.5,182.8,44.3 | 29,594.1,338.5,44.3 (all cells single-line, mt-auto 244.25) | 29,497.6,149.5,66.8 / 211.5,497.6,149.5,66.8 (row 2: y=702.6, h44.3) |
| link row / `<a>` | 16,641.7,992,23.1 / 862.1,641.7,145.9,23.1 | 12,1042.9,744,23.1 / 610.1,1042.9,145.9,23.1 | 12,779.9,366,23.1 / 232.1,779.9,145.9,23.1 |

### Anti-patterns to avoid

- **Do not type the command out, animate the stats, or add any scroll reveal / fade-in.** The text is in the initial HTML; the only motion is the caret blink. (Sampled 25 s; nothing else changes.)
- **Do not put the IntersectionObserver on the section.** It observes the caret span itself, threshold 0, no rootMargin; caret pauses (frozen at current phase) when off-screen and under `prefers-reduced-motion: reduce`. Do not restart the animation on re-entry; toggle `animation-play-state` only.
- **Do not make the four tool cards links/buttons or give them hover states** — they're plain `<div>`s with `cursor:auto` and zero computed-style change on hover. Only the "Open Science Index →" link is interactive.
- **Do not give the cards a fixed height at ≥800** — height is `min-height:256px` (`min-h-64`) with `aspect-ratio:auto`; **do not use `aspect-square` at ≥800**, and **do not use `min-h-64` below 800** (there `min-h-0` + `aspect-ratio:1/1` makes the cells 371.5/182.5 squares, which is what sets the 1130/867 root height).
- **Do not draw the grid dividers with `border-r`/`border-b` or `gap` + background.** Use the source trick verbatim: frame `overflow-hidden border`, inner grid `-ml-px -mt-px`, cells `border-l border-t`. Otherwise the outer edge doubles up to 2px or the widths (351.75 = 1407/4) drift.
- **Do not bottom-align with fixed offsets** — the text block uses `mt-auto` in a column flex cell; label+title sit on the cell's bottom padding line even when the h3 wraps to two lines (label then rises).
- **Do not use `vh`/`min-h-screen`/fixed heights on the section.** Its height is padding + content only (813.9 / 844.8 / 1130 / 867).
- **Do not make horizontal padding monotonic.** It is 12 → 32 (800–1023) → 16 (≥1024) by design (`px-3 tablet:px-8 lg:px-4`). Vertical: 56 (<390) / 64 (390–799) / 180 (≥800).
- **Do not treat `phone:` as `max-width:799px`** (it is `min-width:390px` in the compiled source and in `clone/src/app/globals.css`; every `phone:` class here only sets a value that `tablet:` later overrides or that is harmless at ≥390).
- **Do not centre the header columns or the link** — header grid is `items-start`; link row is `justify-end`.
- **Do not remove `break-all` from the command span or `min-w-0` from its `<p>`** — the 800–849px wrap behaviour (command breaking mid-word onto a 2nd line) depends on them.
- **Do not put whitespace between the command span and the caret** (the 4px gap is `ml-1`); **do** keep the literal space between `$` and the command.
- **Do not center the stat row with `justify-end`/`ml-auto`** — right alignment comes from `justify-between` on the parent; below 800 it must be left-aligned under the command.
- **Do not add an `id` or `aria-labelledby`** — the source has none (nav does not link to this section).
- **Do not redraw the icons** — use `svgs/0..3.svg` (Lucide, stroke-width 1.5, 20×20 in a 50×50 tile). The amber accent is the literal `#e0a44b`, not a token.

## Flags for merge

1. **`phone:` definition conflict (important).** `docs/qa/sections/README.md` and `dim-layout.md` (and `docs/specs/how-it-works/layout.md`) say `phone:` = `max-width:799px`. The compiled source CSS says otherwise: `.phone\:py-16{…}` and `.phone\:break-words{…}` are inside `@media (min-width:390px)`, and `clone/src/app/globals.css` already documents/implements it as `--breakpoint-phone: 24.375rem` (min-width 390). For this unit the 4-viewport results are identical either way (768 and 390 both get `phone:py-16`; ≥800 is overridden by `tablet:py-45`), but sub-390px widths differ (py 56 vs 64) — trust the compiled CSS/globals.css.
2. **Tokens missing in the clone.** The class strings use source-only utilities that `clone/src/app/globals.css` does not define: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-headline-3`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `decoration-fg-muted/50`, `hover:decoration-fg-secondary`, and the custom properties `--de-bg`, `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-panel-bg` (clone has only `--de-border`, `--de-border-subtle`, `--de-panel-hover`, `--de-reject`, `--de-canvas-*`). Source definitions (compiled CSS): `text-headline-1` 1.875rem/lh 1.1/ls -0.02em · `text-headline-1-lg` 2.5rem · `text-body-lg` 1.125rem/lh 1.65 · `text-body` 0.875rem/lh 1.65 · `text-label-mono` 0.6875rem/lh 1.3/ls 0.14em · `text-headline-3` 1.125rem/lh 1.35; `--de-fg`→`--bios-color-fg` (#c9d4e4), `--de-fg-secondary`/`--de-fg-muted`→`--bios-color-muted` (#939aa6, identical), `--de-green/blue/purple`→bios green `#8edc87` / blue `#42a8d4` / purple `#b68cf2`, `--de-bg`→bios-ink `#050608`, `--de-panel-bg`→`--bios-dark-surface` (`rgb(15,15,15)`). Layout heights depend on these line-heights (h2 is overridden to `leading-[1.16]`, p to `leading-[1.72]`); Typography/Colors dims own the final definitions — the builder must supply equivalents or inline the computed px.
3. **Heading font stand-in risk.** `h2` and card `h3` use `twkEverett`; the clone maps to Space Grotesk (`font-heading`). Line-wrap counts in the table (h2: 1 line @1440/768, 2 lines @1024/390; h3 "Bioinformatic Databases": 2 lines @1024 and @390) may differ with the stand-in; `text-balance` on the h2 will re-balance. Check these wraps in the clone; the section height is sensitive to h2 wraps only at 1024/390 (±46.4 / ±34.8px). The `font-mono` = Red Hat Mono is a true match.
4. **Global outline-colour difference.** Clone `globals.css` has `@layer base { * { @apply border-border outline-ring/50 } }`, which would tint the link's focus ring green/50 %. The source has no such rule (computed `outline-color` = currentColor; focus ring is the UA default `auto 1px`, `rgb(153,200,255)`). Minor; relevant only to a11y fidelity.
5. **Screenshot artefact.** `shot-1440-r0.png` shows no caret (blink caught in its "off" phase / paused); it exists at x=330,y=289.9 (8.2×17.9) at all four viewports.
6. **Not verified:** caret behaviour on real touch devices / iOS (Playwright desktop Chromium only); the `hover:` state of the link was measured only on desktop; the exact `phone:`-only cases below 390px were inferred from CSS, not measured. Reduced-motion was tested via `reducedMotion:'reduce'` context emulation only.
7. Assets: none needed beyond `docs/qa/sections/more-tools/svgs/0..3.svg` (inline Lucide icons — could equally use the `lucide-react` `Database`, `SquareDashedMousePointer`, `Video`, `Target` components at size 20, stroke-width 1.5, if the package is present in `clone/`).
