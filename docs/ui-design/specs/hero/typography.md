## Typography — Hero

> Unit: `#hero > section.glass-stage` (`aria-label="Hero"`), 802px tall @1440.
> Sources: `docs/qa/sections/hero/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, `docs/qa/sections/_fonts.json`, `docs/qa/styles.json`, plus isolated Playwright runs against the live site (stylesheet `cssRules` dump, computed styles at 1440/1024/900/800/799/768/390/375/360, `Range`-rect line-break extraction, carousel click-through, font-face width tests). Scratch scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/hero-typography/`.
> Every text node in the hero inherits `color: var(--glass-stage-fg)` = `#c9d4e4` = `rgb(201, 212, 228)` from `.glass-stage` (`custom-css.css`). The only other text color is `--glass-stage-muted` = `color-mix(in srgb, #c9d4e4 48%, transparent)` (computed: `color(srgb 0.788235 0.831373 0.894118 / 0.48)`, i.e. `rgba(201, 212, 228, 0.48)`).
> Global text rendering: `html.antialiased` (`-webkit-font-smoothing: antialiased`; the clone's `layout.tsx` already has `antialiased`). No `font-feature-settings`, `font-variation-settings`, `font-variant-numeric`, `text-rendering`, `hyphens`, `word-break` or `text-shadow` anywhere in the hero (all `normal`/`auto`/`none` — verified on h1, subtitle, label, title, excerpt, glyphs).

### Type Scale (exact computed values, 1440px)

One row per distinct text style. All rows: `text-transform: none` unless stated, `text-decoration: none`, `font-style: normal`, `text-align: start` unless stated.

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **H1** `r0.1.0.0.0` (`<h1>`); its sr-only span `r0.1.0.0.0.0` (same stack, `clip-path: inset(50%)`); every `.hero-letter` span under `r0.1.0.0.0.1.*` inherits the identical stack | "Design new medicines from a prompt." (sr-only) / "Design new" · "medicines from" · "a prompt." (visual, 3 rows) | `text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl` | 60px | 300 (renders the 400 face, see Font Families) | 60px (1.0) | -1.8px (-0.03em) | none | rgb(201, 212, 228) | twkEverett (`TWKEverett_Regular.otf`, weight-400 face) |
| **Subtitle** `r0.1.0.0.1` (`<p>`) | "BIOS reads the literature, designs the binder, and builds it in the lab." | `hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl` | 18px | 400 | 25.2px (1.4) | normal | none | rgb(201, 212, 228) | Geist |
| **Eyebrow label** `r0.1.0.1.0.0.0.0` (`<span>`) | "Featured news" (renders "FEATURED NEWS") | `font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]` | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | color(srgb 0.788235 0.831373 0.894118 / 0.48) | Red Hat Mono |
| **Card title** `r0.1.0.1.0.0.1.0.0.1.0` (`<span>`, slide 1; slide 2 uses the identical classes) | "Designing Medicine, One Binder at a Time" | `line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]` | 14px | 600 | 19.25px (1.375) | normal | none | rgb(201, 212, 228) | Geist |
| **Card excerpt** `r0.1.0.1.0.0.1.0.0.1.1` (`<span>`) | "Announcing a pipeline that designs a…" | `line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]` | 12px | 300 | 16.5px (1.375) | normal | none | color(srgb 0.788235 0.831373 0.894118 / 0.48) | Geist |
| **Stepper glyphs** `r0.1.0.1.0.0.1.1.0.0` (`›`) and `r0.1.0.1.0.0.1.1.2.0` (`‹`), each an `aria-hidden` `<span>` in a `<button>` | "›" / "‹" | (span has no class) — parent button: `grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` | 16px | 400 | 16px (`leading-none`) | normal | none | rgb(201, 212, 228) | Geist; `text-align: center`; glyph box 5.297px x 16px |

Cross-check arithmetic: 60 x 1.0 = 60; 18 x 1.4 = 25.2; 11 x 1.3 = 14.3 and 11 x 0.14 = 1.54; 14 x 1.375 = 19.25; 12 x 1.375 = 16.5. `-webkit-text-fill-color` shows up in the extract for the two muted elements but is only the reflection of `color` (no gradient / `background-clip:text` anywhere).

Measured 1440 geometry of the H1 rows (rest state, TWK Everett Regular, 60px, -1.8px tracking) — useful to judge the stand-in font:

| Row | Word widths (px) | Row content width | Space Grotesk 300/400 @60px/-1.8px (measured in isolation) |
|---|---|---|---|
| 1 "Design new" | Design 193.297 · new 119.8 | 326.3 (x 32 -> 358.3) | 314.6 / 314.1 |
| 2 "medicines from" | medicines 282.5 · from 129.8 | 425.6 (x 32 -> 457.6) | 422.0 / 421.8 |
| 3 "a prompt." | a 33.2 · prompt. 217.8 | 264.2 (x 32 -> 296.2) | 261.7 / 262.7 |

The word gap is 13.2px (space advance 15px minus 1.8px tracking). The stand-in is 11.7 / 3.6 / 2.5px narrower per row — no tracking compensation is needed.

### Font Families

- **twkEverett** (`--bios-font-display`, class `font-display`) -> project **`font-heading`** (Space Grotesk stand-in): the H1 only (`r0.1.0.0.0` and its sr-only/visual children). Computed stack (verbatim): `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Fallback face `twkEverett Fallback` = `local("Arial")` with `size-adjust: 109.91%; ascent-override: 91.9%; descent-override: 19.2%; line-gap-override: 0%`.
  - **Weight caveat (verified):** `_fonts.json` shows only two `@font-face` rules for twkEverett: weight **400** (`TWKEverett_Regular-s.p.76f6cc7e.otf`) and weight **700** (Bold). There is no 300 face. Width test of "medicines from" at 60px/-1.8px: weight 300 = 423.547px, 400 = 423.547px, 500 = 423.547px, 700 = 445.563px, so `font-light` (300) **renders the Regular 400 face** (no synthesis; `font-synthesis: weight style small-caps` only synthesizes bolder). Visually the source headline is Regular-weight. Space Grotesk in the clone is a variable 300-700 font, so `font-heading font-light` would render a true Light and look thinner than the source. See Flags.
- **Geist** (`--bios-font-sans`, default `font-sans`): subtitle, card title, card excerpt, stepper glyphs `›` `‹` (U+203A / U+2039, inside Geist's latin subset U+2000-206F). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Variable font (`100 900`), so 300 / 400 / 600 are genuine weights. `Geist Fallback` = `local("Arial")`, `size-adjust: 104.76%; ascent-override: 95.94%; descent-override: 28.16%`.
- **Red Hat Mono** (`--bios-font-mono`, `font-mono`): only the "Featured news" eyebrow. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Advance width 0.6em (13 chars x (6.6 + 1.54) = 105.8px, matching the measured rect). `Red Hat Mono Fallback` = `local("Arial")`, `size-adjust: 134.59%`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`: all `normal` on every text element in the unit (verified). `font-optical-sizing: auto`, `font-kerning: auto`, `font-stretch: 100%`.
- The section contains no numerals-as-design-elements (no stat numbers, no tabular figures); the only digits are "$7" in the slide-1 excerpt.

### CSS Variables / tokens

Resolved on `:root` (`docs/qa/styles.json` -> `css_custom_properties`, re-read live):

| Token | Resolved value |
|---|---|
| `--glass-stage-bg` | `#050608` |
| `--glass-stage-fg` | `#c9d4e4` |
| `--glass-stage-muted` | `color-mix(in srgb, #c9d4e4 48%, transparent)` |
| `--bios-font-sans` | `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` |
| `--bios-font-mono` | `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace` |
| `--bios-font-display` (= `--font-display`) | `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` |
| `--font-weight-light / -normal / -semibold` | 300 / 400 / 600 |
| `--leading-snug` | 1.375 |

Source custom utilities used by this unit (read from the live stylesheet `@layer utilities`, exact rules):

```css
.font-display      { font-family: var(--bios-font-display); }
.text-display      { font-size: 2.375rem;  line-height: var(--tw-leading,1.06); letter-spacing: var(--tw-tracking,-.03em); } /* 38px */
@media (min-width: 390px)  { .phone\:text-display-md  { font-size: 2.75rem; line-height: var(--tw-leading,1.06); letter-spacing: var(--tw-tracking,-.03em); } } /* 44px */
@media (min-width: 800px)  { .tablet\:text-display-lg { font-size: 3.5rem;  line-height: var(--tw-leading,1.02); letter-spacing: var(--tw-tracking,-.03em); } } /* 56px */
@media (min-width: 64rem)  { .lg\:text-display-xl     { font-size: 3.75rem; line-height: var(--tw-leading,1);    letter-spacing: var(--tw-tracking,-.03em); } } /* 60px */
.text-body-lg      { font-size: 1.125rem;  line-height: var(--tw-leading,1.65); }                                              /* 18px; overridden by leading-[1.4] */
.text-label-mono   { font-size: 0.6875rem; line-height: var(--tw-leading,1.3);  letter-spacing: var(--tw-tracking,.14em); }   /* 11px */
.leading-snug      { --tw-leading: var(--leading-snug); line-height: var(--leading-snug); }
.line-clamp-2      { -webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden; }
.sr-only           { clip-path: inset(50%); white-space: nowrap; border-width: 0; width: 1px; height: 1px; margin: -1px; padding: 0; position: absolute; overflow: hidden; }
```

None of `text-display*`, `text-body-lg`, `text-label-mono` exist in `clone/src/app/globals.css` (it only defines `--font-heading`). Either add them as `@utility` blocks with the exact values above, or use the arbitrary-value mapping below (both give identical computed values):

| Source class | Clone-ready equivalent (arbitrary values) |
|---|---|
| `font-display` | `font-heading` |
| `text-display` | `text-[38px] leading-[1.06] tracking-[-0.03em]` |
| `phone:text-display-md` | `text-[44px] leading-[1.06] tracking-[-0.03em]` (from 390px up, see Flags re: `phone:` semantics) |
| `tablet:text-display-lg` | `tablet:text-[56px] tablet:leading-[1.02] tablet:tracking-[-0.03em]` |
| `lg:text-display-xl` | `lg:text-[60px] lg:leading-[1] lg:tracking-[-0.03em]` |
| `text-body-lg leading-[1.4]` | `text-[18px] leading-[1.4]` |
| `text-label-mono` | `text-[11px] leading-[1.3] tracking-[0.14em]` |

`tracking` is in `em`, so it scales with the size: 38 -> -1.14px, 44 -> -1.32px, 56 -> -1.68px, 60 -> -1.8px (all measured).

### Responsive Type Changes

Source breakpoints (from the compiled stylesheet, verified): `phone:` = `@media (min-width: 390px)`, `tablet:` = `@media (min-width: 800px)`, `lg:` = `@media (min-width: 64rem)` (1024px). All are min-width, mobile-first.

| Element | 1440 | 1024 | 768 | 390 | Responsible classes |
|---|---|---|---|---|---|
| H1 (`r0.1.0.0.0` + letters) | 60px / 300 / 60px / -1.8px | 60px / 300 / 60px / -1.8px | 44px / 300 / 46.64px / -1.32px | 44px / 300 / 46.64px / -1.32px | `text-display phone:text-display-md tablet:text-display-lg lg:text-display-xl` |
| Subtitle (`r0.1.0.0.1`) | 18px / 400 / 25.2px / normal; box 576 wide, `mt` 24px | same size; box 543.328 wide (col-span-7 is narrower than max-w-xl 576) | 18px / 400 / 25.2px; box 448 wide (`max-w-md`), `mt` 20px | same size; box 342 wide (container-limited), `mt` 20px | `mt-5 max-w-md ... tablet:mt-6 tablet:max-w-xl` |
| Eyebrow label | 11 / 400 / 14.3 / 1.54, uppercase | identical | identical | identical | none |
| Card title | 14 / 600 / 19.25; box 236 wide | 14 / 600 / 19.25; box 228.656 | 14 / 600 / 19.25; box 572 | 14 / 600 / 19.25; box 194 | none (only width changes) |
| Card excerpt | 12 / 300 / 16.5; box 236 | 12 / 300 / 16.5; box 228.656 | 12 / 300 / 16.5; box 572 | 12 / 300 / 16.5; box 194 | none (only width changes) |
| Stepper glyphs | 16 / 400 / 16 | identical | identical | identical | none |

Off-sample widths measured live (Playwright, `window.innerWidth` asserted), because the H1 has two more steps than the four sampled viewports show:

| viewport | H1 font-size / line-height / letter-spacing | H1 box height (3 rows) |
|---|---|---|
| 360 and 375 (below 390) | 38px / 40.28px / -1.14px (`text-display` base) | 80.5 |
| 390 to 799 | 44px / 46.64px / -1.32px | 139.9 (3 x 46.64) |
| 800 to 1023 | **56px / 57.12px / -1.68px** (`tablet:text-display-lg`) | 171.4 (3 x 57.12) |
| 1024 and up | 60px / 60px / -1.8px | 180 (3 x 60) |

Line-break behavior (extracted with per-character `Range` rects; first two lines are the visible ones for clamped text; the clamped line ends in `…`):

| Text | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| H1 rows | fixed 3 rows on every width: "Design new" / "medicines from" / "a prompt." (each word wrapper is `inline-block whitespace-nowrap`; rows are block-level, so they never reflow) | same | same | same |
| Subtitle | "BIOS reads the literature, designs the binder," / "and builds it in the lab." (forced by `<br class="hidden tablet:block">`, shown at >= 800) | same | "BIOS reads the literature, designs the binder, and" / "builds it in the lab." (br hidden, natural wrap in 448px) | "BIOS reads the literature, designs the" / "binder, and builds it in the lab." |
| Slide 1 title | "Designing Medicine, One Binder at" / "a Time" | "Designing Medicine, One Binder" / "at a Time" | 1 line: "Designing Medicine, One Binder at a Time" | "Designing Medicine, One" / "Binder at a Time" |
| Slide 1 excerpt (visible lines) | "Announcing a pipeline that designs a" / "therapeutic peptide binder in under an ho…" (ellipsis position read from `shot-1440-r0.png`) | "Announcing a pipeline that designs a" / "therapeutic peptide binder in under an…" | "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the" / "autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and…" | "Announcing a pipeline that designs" / "a therapeutic peptide binder in…" |
| Slide 2 title ("Literature Agent") | 1 line | 1 line | 1 line | 1 line |
| Slide 2 excerpt (visible lines) | "Today we're launching BIOS, a powerful AI" / "Scientist. BIOS coordinates specialized…" | same as 1440 | "Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature" / "search and data analysis, planning and executing multi-step research workflows while you steer." (fits in 2 lines, no ellipsis) | "Today we're launching BIOS, a" / "powerful AI Scientist. BIOS…" |

At 800-1023 the card spans the whole row (like 768), so the title is 1 line and the excerpt runs 2 long lines (900px: "...and the autonomous " / "robotic lab ... idea and experiment." with no clamp needed for slide 1 at that width).

### Text Treatments

- **text-transform / letter-spaced eyebrow:** only "Featured news" -> `uppercase` (source DOM string is mixed case; CSS renders "FEATURED NEWS"), tracking +0.14em (1.54px), 11px Red Hat Mono, muted 48% color. Every other text is `none`.
- **Tight display tracking:** H1 -0.03em at every size (-1.14 / -1.32 / -1.68 / -1.8px). Subtitle, card title and excerpt have `letter-spacing: normal`.
- **`text-wrap: pretty`:** H1 (`text-pretty`) and subtitle (`text-pretty`). Computed `textWrap: pretty` (the H1 rows and letters compute `nowrap pretty`). No `balance`. No `max-width` in `ch`: subtitle is capped in rem (`max-w-md` = 28rem = 448px, `tablet:max-w-xl` = 36rem = 576px).
- **Line clamp:** card title and excerpt both `line-clamp-2` (`-webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden`; Chromium reports computed `display: flow-root`). Slide-1 title occupies 2 lines (38.5px) at 1440/1024/390 and 1 line (19.25px) at 768; slide-2 title is always 1 line (19.25px). Excerpt is always clamped to exactly 2 lines (33px); underlying text is 6 lines (slide 1) / 5 lines (slide 2) at 1440. The text column has `min-h-[4.75rem]` (76px).
- **H1 duplicated in `innerText` (answered):** the `<h1>` contains (a) `<span class="sr-only">Design new medicines from a prompt.</span>` (accessible name; 1px clipped box at `x 31, y 434.6`) and (b) `<span aria-hidden="true" class="block">` holding the visual, split copy: 3 `.hero-row` > `.hero-row-clip` > `.hero-row-inner` > word wrappers (`inline-block whitespace-nowrap`, separated by a literal single space text node `</span> <span ...>`) > one `.hero-letter` `<span>` per glyph. `innerText` therefore returns the sentence once from the sr-only span and once per row.
- **Per-letter reveal (CSS-only, no JS timing; delays are inline custom properties):**
  - `.hero-row { display:grid; grid-template-rows:1fr }`; under `@media (prefers-reduced-motion: no-preference)` it becomes `grid-template-rows:0fr; animation: hero-row-open 0.46s cubic-bezier(0.22,1,0.36,1) var(--row-delay,0s) both` (keyframe: `100% { grid-template-rows: 1fr }`, `will-change: grid-template-rows`).
  - `.hero-row-clip { min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden }` (the 0.14em = 8.4px @60px keeps descenders of "g" / "p" from being clipped: clip box 68.4px tall, net row height 60px).
  - `.hero-row-inner { display:block }`; no-preference: `transform: translateY(0.5em); animation: hero-row-rise 0.46s cubic-bezier(0.22,1,0.36,1) var(--row-delay,0s) both` (keyframe `100% { transform: translateY(0px) }`, `will-change: transform`).
  - `.hero-letter { display:inline-block }`; no-preference: `opacity:0; transform: translateY(0.6em); animation: hero-letter-rise 0.44s cubic-bezier(0.22,1,0.36,1) var(--letter-delay,0s) both` (keyframe `100% { opacity:1; transform: translateY(0px) }`, `will-change: transform, opacity`).
  - Delay rule (all 30 non-space glyphs, index n = 0..29 across the whole headline; verified against every inline `--letter-delay`): `--letter-delay = 60ms + 38ms x n + 700ms x rowIndex`; `--row-delay` = the first letter's delay of that row. Row delays: **60ms / 1102ms / 2296ms**. Row 1: D 60, e 98, s 136, i 174, g 212, n 250, n 288, e 326, w 364. Row 2: m 1102, e 1140, d 1178, i 1216, c 1254, i 1292, n 1330, e 1368, s 1406, f 1444, r 1482, o 1520, m 1558. Row 3: a 2296, p 2334, r 2372, o 2410, m 2448, p 2486, t 2524, `.` 2562. Last glyph finishes at 2562 + 440 = 3002ms.
  - `prefers-reduced-motion: reduce`: none of the above applies (letters/rows render immediately at rest).
- **Subtitle reveal:** `.hero-subtitle { animation: hero-subtitle-in 0.6s ease-out var(--subtitle-delay,1.5s) both; will-change: opacity }` (`0% { opacity:0 } 100% { opacity:1 }`); `--subtitle-delay` is not set anywhere, so 1.5s; reduced-motion: none.
- **Card text motion:** the card content wrapper (`div.hero-featured-in-right`, thumbnail + title + excerpt together, `r0.1.0.1.0.0.1.0.0`) animates `0.62s cubic-bezier(0.65,0,0.35,1) both`: `hero-featured-in-right` = `0% { opacity:0; transform: translate(32px) } 100% { opacity:1; transform: translate(0) }`; `hero-featured-in-left` is the same with `translate(-32px)`. Verified live: clicking `›` (Next) leaves/keeps the class `hero-featured-in-right`, clicking `‹` (Previous) switches it to `hero-featured-in-left`; the new slide's text is already in the DOM 150ms after the click (instant swap, then the wrapper animates in). Reduced motion: no animation.
- **Hover/focus on text:** none change a typographic value. `hover.json`: card `<a>` border alpha 0.16 -> 0.32; stepper `<button>` background transparent -> `color(srgb 0.788235 0.831373 0.894118 / 0.12)`; the thumbnail `img` scales 1.04 over 500ms (`group-hover:scale-[1.04]`). No underline/color change on title or excerpt.
- **No** gradient text, `background-clip:text`, `text-shadow`, blinking caret, tabular numerals, `text-overflow: ellipsis` outside line-clamp, `white-space: pre`, `::first-line`/`::first-letter`, or `::before/::after` generated text on any element in this unit (`before`/`after` are empty in every record).

### Verbatim text inventory

DOM order. Path = extraction path (`elements.1440.jsonl`). Hidden/`aria-hidden` items marked.

1. `r0` `<section aria-label="Hero" data-animation-active="true">` — aria-label: `Hero`
2. `r0.0.3.0.0.0` inline `<svg aria-hidden="true">` (the blob-curve motif) contains `<title>BIOS symbol</title>` — title text: `BIOS symbol` (not exposed: parent svg is `aria-hidden`)
3. `r0.1.0.0.0` `<h1>`
   - `r0.1.0.0.0.0` `<span class="sr-only">`: `Design new medicines from a prompt.`
   - `r0.1.0.0.0.1` `<span aria-hidden="true" class="block">` visual copy:
     - row 1 (`r0.1.0.0.0.1.0`): `Design` (`r0.1.0.0.0.1.0.0.0.0`, letters `.0`..`.5` = D e s i g n) + space + `new` (`r0.1.0.0.0.1.0.0.0.1`, letters `.0`..`.2` = n e w)
     - row 2 (`r0.1.0.0.0.1.1`): `medicines` (`...1.0.0.0`, 9 letters) + space + `from` (`...1.0.0.1`, 4 letters)
     - row 3 (`r0.1.0.0.0.1.2`): `a` (`...2.0.0.0`, 1 letter) + space + `prompt.` (`...2.0.0.1`, 7 glyphs incl. the period)
4. `r0.1.0.0.1` `<p class="hero-subtitle">`: `BIOS reads the literature, designs the binder,` + (space) + `<br class="hidden tablet:block">` (`r0.1.0.0.1.0`) + `and builds it in the lab.` — single text string (with a React `<!-- -->` comment after the comma): `BIOS reads the literature, designs the binder, and builds it in the lab.`; `innerText` at >= 800px: `BIOS reads the literature, designs the binder,\nand builds it in the lab.`
5. `r0.1.0.1.0.0.0.0` `<span>` eyebrow: `Featured news` (displayed `FEATURED NEWS` via `uppercase`)
6. Carousel, exactly **2 slides** that alternate (`›` advances, `‹` goes back; verified over 7 forward clicks: 1,2,1,2,...). Each slide is an `<a>` + `<img alt="">` (decorative, empty alt) + two spans:
   - **Slide 1** (`r0.1.0.1.0.0.1.0`, initial): `href="/blog/designing-medicine-one-binder-at-a-time"` (no `target`/`rel`)
     - title `r0.1.0.1.0.0.1.0.0.1.0`: `Designing Medicine, One Binder at a Time`
     - excerpt `r0.1.0.1.0.0.1.0.0.1.1`: `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.`
     - img `alt=""`, source `https://cdn.sanity.io/images/u5m1n653/production/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` (= `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` in the clone)
   - **Slide 2** (same DOM positions after `›`): `href="https://ai.bio.xyz/blog/introducing-bios"`, `target="_blank"`, `rel="noreferrer"`
     - title: `Literature Agent`
     - excerpt: `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` (apostrophe is U+0027, straight)
     - img `alt=""`, source `https://cdn.sanity.io/images/u5m1n653/production/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` (= `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp`)
7. Stepper buttons (`r0.1.0.1.0.0.1.1`, a 2-button vertical stack with a 1px `<span aria-hidden>` divider between them):
   - `r0.1.0.1.0.0.1.1.0` `<button type="button" aria-label="Next featured item">` containing `<span aria-hidden="true">›</span>` (U+203A)
   - `r0.1.0.1.0.0.1.1.2` `<button type="button" aria-label="Previous featured item">` containing `<span aria-hidden="true">‹</span>` (U+2039)
8. No `title` attributes, tooltips, or other `aria-label`s exist in the hero (verified by DOM query). The two `<canvas>` elements carry no text (one has `aria-hidden="true"`; the mesh canvas has none) and the nav is out of scope.

## Flags for merge

1. **`phone:` variant mismatch (affects layout/spacing agents too).** The source's compiled `phone:` variant is `@media (min-width: 390px)` (31 rules, all min-width), NOT `max-width: 799px` as the clone's `globals.css` `@custom-variant phone` assumes. Consequence in the source: at < 390px (360/375 measured) the H1 falls back to `text-display` = 38px / 40.28px / -1.14px, and `phone:py-8` on the hero content wrapper would not apply. In the clone, `phone:text-display-md` would wrongly stay 44px below 390px. To match exactly, write the H1 as `text-display min-[390px]:text-display-md tablet:text-display-lg lg:text-display-xl` (or the arbitrary-value equivalents in the table above) instead of relying on the clone's `phone:` variant. [UNVERIFIED: that Tailwind v4's variant ordering emits `min-[390px]` before `tablet:` in the clone build; check the h1 at 799px = 44px and 800px = 56px after building.]
2. **twkEverett weight.** Computed weight is 300 but only 400/700 faces are declared, so the source headline renders Regular (400). The stand-in should be `font-heading` at weight **400** (`font-normal`) rather than `font-light` for a visually matching stroke weight [UNVERIFIED visually in the clone; measured advance widths of Space Grotesk 300 vs 400 differ by about 1px or less per row, so this is purely a stroke-weight call]. `docs/specs/how-it-works` and the built `how-it-works` / `software` sections use `font-heading ... font-light` on headings that have the same source behavior, so this needs one project-wide decision.
3. **Missing utilities in the clone.** `text-display*`, `text-body-lg`, `text-label-mono` (and, for other units, `text-headline-1/-1-lg/-3`) are not defined in `clone/src/app/globals.css`. Add `@utility` blocks with the exact rules in "CSS Variables / tokens" or use the arbitrary-value mapping; the Layout/Components agents should not assume these classes resolve.
4. **Carousel has exactly 2 slides and slide 2 is "Literature Agent"** (not "Introducing BIOS"), linking to the absolute URL `https://ai.bio.xyz/blog/introducing-bios` with `target="_blank" rel="noreferrer"`; slide 1's href is the relative `/blog/designing-medicine-one-binder-at-a-time` (map to `https://ai.bio.xyz/blog/...` at build time). Autoplay interval and pause-on-hover were not measured by the typography pass (Components agent owns it); this pass only confirmed `›`/`‹` alternate the two slides, `›` uses `hero-featured-in-right` and `‹` uses `hero-featured-in-left`, and both keep the same wrapper element.
5. **H1 height changes during load.** Rows start collapsed (`grid-template-rows: 0fr`) and open at 60 / 1102 / 2296ms, so the H1 block grows upward (it is bottom-aligned via `justify-end`) over the first ~2.8s; rest-state heights are 180px (>= 1024), 171.36px (800-1023), 139.92px (390-799). The Layout agent should not size the hero from the mid-animation state (my 1024 run caught 176.4px mid-open).
6. **Off-sample breakpoints matter for the H1:** 800-1023px is 56px / 57.12px / -1.68px, which none of the four extraction viewports exercise (it was verified separately at 800 and 900).
7. **RECON.md discrepancy (not typography):** the hero background mesh is a `<canvas>` inside a `data-paper-shader` wrapper (2880x1604 backing store @1440, DPR 2), not a Lottie as `docs/RECON.md` guesses; the matrix rain is a second canvas (`data-animation-canvas="hero-matrix"`, 1440x802). Left for the Layout/Components agents to detail.
8. **No assets needed for typography.** Geist and Red Hat Mono are already loaded by `layout.tsx` via `next/font/google`; twkEverett stays substituted by Space Grotesk (commercial font, deliberately not redistributed).
9. Ellipsis character positions in the clamped excerpts depend on the exact glyph widths of Geist at 12px/300; the line starts listed in "Responsive Type Changes" are exact (`Range` rects), while the truncation point at 1440 ("under an ho…") is read off the screenshot.
