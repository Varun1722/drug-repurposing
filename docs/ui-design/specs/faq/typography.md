## Typography — FAQ

> Section: `#faq` (`<section id="faq" aria-labelledby="faq-title">`), page y 8386–9179 @1440 (root h 793.39 / 839.78 / 653.80 / 733.78 at 1440 / 1024 / 768 / 390).
> Structure of text nodes: **one `h2`** (with an inner `<span id="faq-title">`), then **6 accordion items**, each = `<button>` holding two `<span>`s (question text + `+` glyph) and a collapsed panel holding one `<p>` (answer). That is **4 distinct text styles** in total.
>
> Sources: `elements.<vw>.jsonl` (all four viewports), `dom.html`, `docs/qa/styles.json`, `sections/_fonts.json`, plus an isolated headless-Chromium Playwright probe (computed styles, `document.fonts.check`, CDP `CSS.getPlatformFontsForNode`, per-line break extraction, open-state re-measure, CSSOM rule dump) run at 1440/1024/768/390 with `window.innerWidth` asserted each time. Everything is live-computed, nothing estimated.
>
> Path key: item `N` (0–5) → wrapper `r0.1.1.N`, button `r0.1.1.N.0`, question span `r0.1.1.N.0.0`, `+` span `r0.1.1.N.0.1`, panel `r0.1.1.N.1`, inner overflow div `r0.1.1.N.1.0`, answer `p` `r0.1.1.N.1.0.0`.

### Type Scale (exact computed values, 1440px)

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Section heading `h2` (`r0.1.0.0`; text lives in inner `span#faq-title` `r0.1.0.0.0`, which has no classes and inherits everything) | Frequently asked questions | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 (**paints as TWK Everett Regular 400**, only 400/700 faces exist) | 46.4px (= 1.16 x 40) | normal (0; `tracking-normal` beats the utility's -0.02em) | none | rgb(201, 212, 228) `#c9d4e4` | twkEverett (`--bios-font-display`) |
| Question label `span` x6 (`r0.1.1.N.0.0`, N=0..5; type comes from the parent `<button>`, the span itself has no class) | What is BIOS? (+5 others, see inventory) | on the button `r0.1.1.N.0`: `flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7` (type-relevant part: `text-headline-3 font-light text-fg text-left`) | 18px | 300 (**true Geist Light**, CDP: `Geist-Light`) | 24.3px (= 1.35 x 18, from `text-headline-3`) | normal | none | rgb(201, 212, 228) `#c9d4e4` | Geist |
| Toggle glyph `span` x6 (`r0.1.1.N.0.1`) | `+` | `mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out` (+ ` rotate-45` appended when the item is open); `aria-hidden="true"` | 24px | 300 (inherited from the button's `font-light`; **true Red Hat Mono Light instance**, CDP: `RedHatMono-Regular_Light`) | 24px (= `leading-none`, 1 x 24) | normal | none | rgb(147, 154, 166) `#939aa6` | Red Hat Mono |
| Answer `p` x6 (`r0.1.1.N.1.0.0`) | BIOS is an AI platform for drug discovery... (+5 others) | `max-w-[68ch] pb-6 text-body-lg text-fg-secondary` | 18px | 400 (inherited default; CDP: `Geist-Regular`) | 29.7px (= 1.65 x 18, from `text-body-lg`; Chrome lays lines out at 29.6875px) | normal | none | rgb(147, 154, 166) `#939aa6` | Geist |

Cross-checks on the numbers:
- `40 x 1.16 = 46.4`, `18 x 1.35 = 24.3`, `18 x 1.65 = 29.7`, `24 x 1 = 24` - all match the computed `lineHeight`.
- `max-w-[68ch]` resolved to `811.512px` (`ch` = the advance of "0" in Geist Regular 18px = 11.934px; 68 x 11.934 = 811.51). Computed on all 6 `p`s at every viewport (it only *binds* at >= 1024 where the column is wider than 811.5px).
- Inherited base (not set on any FAQ element, from `body`/`html`): `body { font-family: var(--font-sans); color: var(--text-primary) }`, `html { line-height: 1.5 }`, body computes to Geist 16px / 24px / `normal` / `rgb(201, 212, 228)`. The `button` element is reset by preflight to `font: inherit; letter-spacing: inherit; color: inherit`, so it takes Geist from `body` (that is why the question is Geist, **not** the display font).
- The h2 owns the *block* (`r0.1.0.0`: 672 x 46.39 at 1440) and the inner inline `span` owns the glyphs (531.28 wide at 1440; its `getClientRects` height is 48 = the font content-area, not the line box).
- No element in the unit has `text-transform`, `text-decoration`, `text-shadow`, `font-style: italic`, `word-spacing`, `text-indent` or a non-`normal` letter-spacing (all probed: `none` / `normal` / `0px`).

### Font Families

| Text | Family | Why (verified) | Resolved stack (verbatim computed) |
|---|---|---|---|
| Section `h2` | **twkEverett** (-> project `font-heading`, Space Grotesk stand-in) | Comes from the site's **unlayered** base rule `h1, h2, h3 { font-family: var(--font-display) }` - the class string has **no** font-family utility. CDP platform font: `TWK Everett` / `TWKEverett-Regular` (25-26 glyphs). | `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |
| Question label | **Geist** (`font-sans`) | Inherited from `body { font-family: var(--font-sans) }` through the preflight-reset `<button>`. CDP: `Geist` / `Geist-Light` (13 glyphs for "What is BIOS?"). | `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |
| `+` glyph | **Red Hat Mono** (`font-mono`) | `font-mono` = `var(--bios-font-mono)`. CDP: `Red Hat Mono` / `RedHatMono-Regular_Light`, 1 glyph. | `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace` |
| Answer `p` | **Geist** (`font-sans`) | Inherited from body. CDP: `Geist-Regular` (221-224 glyphs). | `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |

Font-face facts (`_fonts.json`, and `document.fonts.check` in the probe):
- **Geist**: variable `100 900` (5 unicode-range subsets, `font-display: swap`). `check('300 18px Geist')` and `('400 18px Geist')` both `true`. Fallback face `"Geist Fallback"` = `local("Arial")`, `size-adjust: 104.76%`, `ascent-override: 95.94%`, `descent-override: 28.16%`, `line-gap-override: 0%`.
- **Red Hat Mono**: variable `300 700`. `check('300 24px "Red Hat Mono"')` `true`. Fallback `"Red Hat Mono Fallback"` = `local("Arial")`, `size-adjust: 134.59%`, ascent 75.64%, descent 22.66%.
- **twkEverett**: only **400** (`TWKEverett_Regular.otf`, loaded) and **700** (`TWKEverett_Bold.otf`, not loaded on this page). The h2's weight 300 has no 300 face, so it falls to **Regular 400**. `check('300 40px twkEverett')` = `true` and `('400 40px twkEverett')` = `true` (both resolve to the 400 face), `('700 40px twkEverett')` = `false`. Fallback `"twkEverett Fallback"` = `local("Arial")`, `size-adjust: 109.91%`, ascent 91.9%, descent 19.2%.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-kerning`, `text-rendering`, `font-optical-sizing`: all default (`normal` / `normal` / `normal` / `auto` / `auto` / `auto`) on every text node. **No tabular-nums, no OpenType features, no variation settings** - the answer text contains digits ("35 minutes", "$8", "RFdiffusion3", "Boltz-2") and they use default proportional figures.
- `-webkit-font-smoothing: antialiased` on all text (global; `<html class="... antialiased">`, the clone's `<html>` already has `antialiased`). `font-synthesis: weight style small-caps` (default). `hyphens: manual` (default; no hyphenation).

### CSS Variables / tokens

None of the classes below are unique to this unit; they are the site's shared type utilities. Rules copied verbatim from the live CSSOM (probe `document.styleSheets`, `@layer utilities` unless noted):

```css
.text-headline-1        { font-size: 1.875rem; line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }   /* 30px */
@media (min-width: 800px) {
  .tablet\:text-headline-1-lg { font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em); } /* 40px */
}
.text-headline-3        { font-size: 1.125rem; line-height: var(--tw-leading,1.35); }                                             /* 18px */
.text-body-lg           { font-size: 1.125rem; line-height: var(--tw-leading,1.65); }                                             /* 18px */
.text-2xl               { font-size: var(--text-2xl); line-height: var(--tw-leading,var(--text-2xl--line-height)); }               /* 24px */
.font-light             { --tw-font-weight: var(--font-weight-light); font-weight: var(--font-weight-light); }                     /* 300 */
.font-mono              { font-family: var(--bios-font-mono); }
.leading-\[1\.16\]      { --tw-leading: 1.16; line-height: 1.16; }
.leading-none           { --tw-leading: 1;    line-height: 1; }
.tracking-normal        { --tw-tracking: var(--tracking-normal); letter-spacing: var(--tracking-normal); }                         /* 0em -> computes "normal" */
.text-balance           { text-wrap: balance; }
.max-w-\[68ch\]         { max-width: 68ch; }
.text-fg                { color: var(--text-primary); }      /* #c9d4e4 */
.text-fg-muted          { color: var(--text-muted); }        /* #939aa6 */
.text-fg-secondary      { color: var(--text-secondary); }    /* #939aa6 */
.rotate-45              { rotate: 45deg; }                   /* the CSS `rotate` property, NOT transform */
.transition-transform   { transition-property: transform, translate, scale, rotate; transition-timing-function: var(--tw-ease,...); transition-duration: var(--tw-duration,...); }
.duration-300           { --tw-duration: .3s; transition-duration: .3s; }
.ease-out               { --tw-ease: var(--ease-out); transition-timing-function: var(--ease-out); }   /* computes cubic-bezier(0, 0, 0.2, 1) */

/* base rules that decide the families */
@layer base { h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; } }
@layer base { button, input, select, optgroup, textarea { font: inherit; letter-spacing: inherit; color: inherit; opacity: 1; background-color: transparent; border-radius: 0; } }
h1, h2, h3 { font-family: var(--font-display); }                           /* unlayered */
body       { background: var(--bg); color: var(--text-primary); font-family: var(--font-sans); }
```

How the h2 resolves: `text-headline-1` sets 30px + `letter-spacing: var(--tw-tracking,-.02em)`; `tablet:text-headline-1-lg` re-sets 40px from 800px; `leading-[1.16]` writes `--tw-leading: 1.16` which both utilities read (so 46.4px @40 and 34.8px @30); `tracking-normal` writes `--tw-tracking: 0em` (so the -0.02em never applies; compare `how-it-works` where the same class pair is used *without* `tracking-normal` and gets -0.8px).

Custom-property values used here (`docs/qa/styles.json` `css_custom_properties`):
- `--text-primary: #c9d4e4`, `--text-secondary: #939aa6`, `--text-muted: #939aa6` (secondary and muted are the same value).
- `--bios-font-sans: "Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono: "Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` / `--font-display` / `--font-twk-everett`: `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`.
- `--font-weight-light: 300`, `--tracking-normal: 0em`, `--text-2xl: 1.5rem`, `--text-2xl--line-height: calc(2/1.5)` (overridden to 1 by `leading-none`).
- `custom-css.css` for this unit: "no custom-class rules found" - **all** FAQ typography is expressible with the utilities above; there is no bespoke CSS and no inline style on any text node.

**Clone mapping** (the clone's `globals.css` defines none of `text-headline-*`, `text-body-lg`, `text-fg*`; only `--font-heading/-sans/-mono` and `text-bios-fg` `#c9d4e4` / `text-bios-muted` `#939aa6`). Either add `@utility` blocks with the exact rules above and keep the source classes verbatim, or use this table (identical computed results):

| Element | Clone classes |
|---|---|
| h2 (`span#faq-title` inside) | `text-balance font-heading text-[30px] font-light leading-[1.16] tracking-normal text-bios-fg tablet:text-[40px]` (identical to `Software.tsx`'s h2; weight see Flags) |
| question button (type part) | `text-left text-[18px] leading-[1.35] font-light text-bios-fg` + `font-sans` (inherits Geist from body) |
| `+` span | `mt-0.5 shrink-0 font-mono text-2xl leading-none text-bios-muted transition-transform duration-300 ease-out` (+ `rotate-45` when open) |
| answer `p` | `max-w-[68ch] pb-6 text-[18px] leading-[1.65] text-bios-muted` |

### Responsive Type Changes

`tablet:` = `min-width: 800px`, so **768 uses the phone scale and 1024 the desktop scale**. There are no `phone:` or `lg:` type classes on any text node here (the only `phone:`/`lg:` classes in the unit are spacing: `phone:py-16`, `lg:px-4`, `lg:gap-x-16`). Only the h2 changes size; everything else is byte-identical at all four widths (18px / 24.3px, 24px / 24px, 18px / 29.7px).

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| h2 font-size / line-height / letter-spacing | 40px / 46.4px / normal | 40px / 46.4px / normal | 30px / 34.8px / normal | 30px / 34.8px / normal | `text-headline-1` (30px) base, `tablet:text-headline-1-lg` (40px) at >= 800px; `leading-[1.16]` scales the line-height (30 x 1.16 = 34.8) |
| h2 box (w x h) / lines | 672 x 46.39 / 1 line | 464 x 92.78 / **2 lines** `Frequently` / `asked questions` | 744 x 34.80 / 1 line | 366 x 69.59 / **2 lines** `Frequently` / `asked questions` | grid column: `tablet:grid-cols-2` -> 2 x 672 (1440), 2 x 464 (1024); single column 744 (768) / 366 (390). The h2 sits alone in the first column |
| h2 natural (nowrap) text width | 531.28px (fits 672) | 531.28px vs 464 -> wraps | 398.47px (fits 744) | 398.47px vs 366 -> wraps | 40px = 531.28, 30px = 398.47 (inner span widths, twkEverett) |
| Question 18px / 24.3px / Geist Light | 1 line each | 1 line each | 1 line each | 1 line each **except Q3 and Q4 (0-indexed), which wrap to 2** (span h 48.59) | span width available at 390 = 366 - 24 (gap-6) - 14.4 (`+` glyph) = **327.6px** |
| `+` 24px / 24px | 14.4 x 24 box | same | same | same | Red Hat Mono advance = 0.6em = 14.4px |
| Answer `p` 18px / 29.7px, `max-w-[68ch]` | width 811.5 (cap binds; column 1408) | width 811.5 (cap binds; column 992) | width **744** (column narrower than cap) | width **366** | `max-w-[68ch]` = 811.512px |
| Answer line counts, items 0-5 | 3, 4, 3, 2, 3, 2 | 3, 4, 3, 2, 3, 2 | 3, 4, 3, 2, 3, 2 | **6, 8, 7, 4, 6, 4** | wrap only |
| Answer `p` box heights (line count x 29.6875 + 24 padding-bottom), items 0-5 | 113.06 / 142.75 / 113.06 / 83.38 / 113.06 / 83.38 | same as 1440 | same as 1440 | 202.12 / 261.50 / 231.81 / 142.75 / 202.12 / 142.75 | (the `p` includes its `pb-6`) |

Natural single-line widths of the questions (Geist Light 18px, measured), which decide the wraps: Q0 114.6, Q1 264.8, Q2 **326.5**, Q3 456.2, Q4 370.5, Q5 258.0 px. Q3 (456.2) and Q4 (370.5) exceed the 327.6px available at 390 -> wrap; **Q2 (326.5) fits by only 1.1px**, see Flags.

Line-break text (so the builder can eyeball parity; produced from live per-character rects):

- h2 @1024 and @390: `Frequently` | `asked questions` (from `text-wrap: balance`; the second line is the wider one).
- Questions that wrap at 390 (0-indexed, same numbering as the inventory): Q3 `How long does a design run take, and` | `what does it cost?`; Q4 `Can I use BIOS as a literature research` | `agent?`.
- Answers @1440 and @1024 (811.5px wide):
  - 0: `BIOS is an AI platform for drug discovery. From a single prompt it reads the literature, designs` / `candidate protein binders with state-of-the-art models, filters them down to the most promising,` / `and helps take them into the lab.`
  - 1: `Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six` / `orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity,` / `molecular dynamics, and developability — cut roughly a hundred designs down to the ten most` / `likely to work.`
  - 2: `BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all` / `catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image` / `segmentation, and target-analysis tools inline.`
  - 3: `A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes` / `for about $8 of compute.`
  - 4: `Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials, and biology` / `databases, runs the analysis, and returns one cited answer you can question and refine — then` / `proposes new directions to explore.`
  - 5: `You can start chatting with BIOS at chat.bio.xyz. For partnerships, demos, or research` / `collaborations, reach the team through the contact page.`
- Answers @768 (744px wide):
  - 0: `BIOS is an AI platform for drug discovery. From a single prompt it reads the literature,` / `designs candidate protein binders with state-of-the-art models, filters them down to the` / `most promising, and helps take them into the lab.`
  - 1: `Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then` / `six orthogonal filters — structural confidence, cross-model agreement, physics energetics,` / `selectivity, molecular dynamics, and developability — cut roughly a hundred designs down` / `to the ten most likely to work.`
  - 2: `BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and` / `Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics` / `databases, image segmentation, and target-analysis tools inline.`
  - 3: `A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35` / `minutes for about $8 of compute.`
  - 4: `Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials,` / `and biology databases, runs the analysis, and returns one cited answer you can question` / `and refine — then proposes new directions to explore.`
  - 5: identical to 1440 (2 lines).
- Answers @390 (366px wide):
  - 0: `BIOS is an AI platform for drug discovery.` / `From a single prompt it reads the literature,` / `designs candidate protein binders with` / `state-of-the-art models, filters them down` / `to the most promising, and helps take them` / `into the lab.`
  - 1: `Three generative models (RFdiffusion3,` / `BoltzGen, and PXDesign) propose` / `candidates, then six orthogonal filters —` / `structural confidence, cross-model` / `agreement, physics energetics, selectivity,` / `molecular dynamics, and developability —` / `cut roughly a hundred designs down to the` / `ten most likely to work.`
  - 2: `BIOS runs open models including` / `RFdiffusion3, Boltz-2, ESMFold2, mmseqs2,` / `and Foldseek, all catalogued on the BIO` / `Index (index.bio.xyz). It also exposes` / `bioinformatics databases, image` / `segmentation, and target-analysis tools` / `inline.`
  - 3: `A typical run turns about a hundred` / `candidate designs into a shortlist of ten in` / `roughly 35 minutes for about $8 of` / `compute.`
  - 4: `Yes. BIOS plans a research question into` / `steps, searches papers, patents, clinical` / `trials, and biology databases, runs the` / `analysis, and returns one cited answer you` / `can question and refine — then proposes` / `new directions to explore.`
  - 5: `You can start chatting with BIOS at` / `chat.bio.xyz. For partnerships, demos, or` / `research collaborations, reach the team` / `through the contact page.`

Why root height goes **up** 793 -> 840 from 1440 to 1024 (Delta 46.39px): the h2 wraps to two lines at 1024 (natural width 531.28px > 464px column), adding exactly one 46.4px line; the list height (499px) and padding (96 + 96) are unchanged. At 768 the root is shorter (653.8) because padding drops to 64 + 64 (`phone:py-16`), the h2 is 34.8px on one line, the list top margin drops to 40px (`mt-10`) and each row is 74px (`py-6`) instead of 82px (`tablet:py-7`); at 390 the same sum plus the h2's second line (+34.8) and the two wrapped questions (+24.3 each) gives 733.78.

### Text Treatments

- **`text-transform`**: `none` on every node. No uppercase/eyebrow/label styling in this unit (unlike more-tools/pipeline); the only mono text is the single `+` glyph.
- **Letter-spacing**: `normal` everywhere (h2 via `tracking-normal`, which overrides the `text-headline-1` utility's -0.02em; the button resets `letter-spacing: inherit`).
- **`text-wrap`**: `balance` on the h2 only (`text-balance`); questions and answers are `wrap` (the default; **no** `text-pretty`). Answers are constrained by `max-w-[68ch]` (= 811.512px at Geist Regular 18px) and left-aligned; the question buttons are `text-left`.
- **Gradient text / text-shadow / decoration**: none. `-webkit-text-fill-color` equals `color` on every node (rgb(201, 212, 228) for h2 and question; rgb(147, 154, 166) for `+` and answer). No `text-shadow`, no underline, no `line-clamp`, no `text-overflow` (computed `clip` = default), no `white-space` other than `normal`.
- **Weights**: 300 on h2, question and `+` (via `font-light` on the h2 and on the button); 400 on the answer. The 300 is *visible* on Geist (Geist Light) and on Red Hat Mono (Light instance) but *not* on the h2 (TWK Everett has no 300 face; it paints Regular 400).
- **State-dependent type** (probed by clicking item 1 at 1440 and 390, and by hovering item 2): **no typographic property changes on open or on hover.** Question stays rgb(201, 212, 228) / 300 / Geist; the `+` stays rgb(147, 154, 166) / 300 / 24px; answer text has the same style closed and open. The only text-adjacent change on open is that the `+` span gets ` rotate-45` appended to its class (computed `rotate: 45deg`, computed `transform: none` because Tailwind v4 uses the `rotate` property) with `transition: transform, translate, scale, rotate 0.3s cubic-bezier(0, 0, 0.2, 1)` - so the `+` turns into a `x`. Hover produced no computed-style change on the button, question or glyph (`hover.json`: "NO visible computed-style change"; re-confirmed live).
- **Colour split**: question = `text-fg` (#c9d4e4, bright), `+` and answer = muted/secondary (#939aa6). Both `text-fg-muted` and `text-fg-secondary` resolve to the identical hex, and they are used for different elements (`+` = `fg-muted`, answer = `fg-secondary`).
- **No blinking cursor, no tabular numerals, no numeric counter, no truncation, no drop caps.** Nothing animates typographically (no `@keyframes`; `anims.json` is empty).
- **Special characters**: em dash `—` (U+2014) appears in answers 1 and 4 (with normal spaces around it); Geist covers it (Latin subset includes U+2000-206F). Plain ASCII apostrophes/quotes only; there are no smart quotes, no `&nbsp;`.
- Collapsed answers are **in the DOM at rest** (panel `grid-rows-[0fr]`, inner `overflow-hidden`); the `p` still lays out at full height inside the 0-high panel (its rect is e.g. 113.1px tall at `y`=281.4 inside a 0px panel), so text measurement of closed panels via `getBoundingClientRect()` works.

### Verbatim text inventory

DOM order. 19 text nodes (1 heading + 6 questions + 6 `+` glyphs + 6 answers) plus the ARIA/attribute strings. There are no `sr-only` elements, no `alt`s, no `title` tooltips, no `aria-label`s in this unit; the only accessible-name wiring is `aria-labelledby`. I confirmed programmatically (via `textContent`, at 1440 / 1024 / 768 / 390) that **all 6 question strings and all 6 answer strings match `docs/qa/assets/faq/jsonld.json` (`FAQPage.mainEntity[].name` / `.acceptedAnswer.text`) character-for-character**, including the em dashes.

| # | Path | Element | Text (verbatim) |
|---|---|---|---|
| - | `r0` | `section#faq` | attributes: `id="faq"`, `aria-labelledby="faq-title"` (no visible text of its own; first child of the section in the live DOM is the JSON-LD `<script>`, stripped from `dom.html`) |
| 1 | `r0.1.0.0` / `r0.1.0.0.0` | `h2` > `span#faq-title` | Frequently asked questions |
| 2 | `r0.1.1.0.0.0` | question 0 `span` (button `#faq-button-0`) | What is BIOS? |
| 3 | `r0.1.1.0.0.1` | `+` `span[aria-hidden="true"]` | + |
| 4 | `r0.1.1.0.1.0.0` | answer 0 `p` (panel `#faq-panel-0`) | BIOS is an AI platform for drug discovery. From a single prompt it reads the literature, designs candidate protein binders with state-of-the-art models, filters them down to the most promising, and helps take them into the lab. |
| 5 | `r0.1.1.1.0.0` | question 1 | How does BIOS design a binder? |
| 6 | `r0.1.1.1.0.1` | `+` | + |
| 7 | `r0.1.1.1.1.0.0` | answer 1 | Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity, molecular dynamics, and developability — cut roughly a hundred designs down to the ten most likely to work. |
| 8 | `r0.1.1.2.0.0` | question 2 | Which models and tools does BIOS use? |
| 9 | `r0.1.1.2.0.1` | `+` | + |
| 10 | `r0.1.1.2.1.0.0` | answer 2 | BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image segmentation, and target-analysis tools inline. |
| 11 | `r0.1.1.3.0.0` | question 3 | How long does a design run take, and what does it cost? |
| 12 | `r0.1.1.3.0.1` | `+` | + |
| 13 | `r0.1.1.3.1.0.0` | answer 3 | A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes for about $8 of compute. |
| 14 | `r0.1.1.4.0.0` | question 4 | Can I use BIOS as a literature research agent? |
| 15 | `r0.1.1.4.0.1` | `+` | + |
| 16 | `r0.1.1.4.1.0.0` | answer 4 | Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials, and biology databases, runs the analysis, and returns one cited answer you can question and refine — then proposes new directions to explore. |
| 17 | `r0.1.1.5.0.0` | question 5 | How do I get started with BIOS? |
| 18 | `r0.1.1.5.0.1` | `+` | + |
| 19 | `r0.1.1.5.1.0.0` | answer 5 | You can start chatting with BIOS at chat.bio.xyz. For partnerships, demos, or research collaborations, reach the team through the contact page. |

Answer 2 and 5 contain "index.bio.xyz" and "chat.bio.xyz" as **plain text, not links** (no `<a>` in the unit; `dom.html` contains no anchors). Do not linkify them.

Accessibility-string wiring (per item N = 0..5), verbatim from `dom.html`:
- button: `type="button" id="faq-button-N" aria-expanded="false" aria-controls="faq-panel-N"` (becomes `aria-expanded="true"` when open; verified)
- panel: `id="faq-panel-N" role="region" aria-labelledby="faq-button-N"`
- `+` span: `aria-hidden="true"` (so the button's accessible name is just the question text)
- h2 inner span: `id="faq-title"` (target of the section's `aria-labelledby`)

## Flags for merge

1. **Missing utilities in `clone/`.** `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-balance` (built-in) are not defined in `clone/src/app/globals.css`. Same situation as the other unit specs; use the clone-mapping table above (arbitrary px + `text-bios-fg` / `text-bios-muted`) or add the `@utility` rules from "CSS Variables / tokens". Colors: both `text-fg-muted` and `text-fg-secondary` = `#939aa6` = `text-bios-muted`; `text-fg` = `#c9d4e4` = `text-bios-fg`.
2. **Stand-in weight (h2).** The source h2 says `font-light` (300) but twkEverett has no 300 face, so it paints Regular 400. The clone's `font-heading` is Space Grotesk loaded as the variable font (300-700) by `next/font/google`, so `font-light` there paints a genuinely lighter Light 300. Advance widths are essentially identical (measured "Frequently asked questions": Space Grotesk 300 = 537.7px @40px, 400 = 537.6px; twkEverett = 531.3px) so wrapping is unaffected either way. For a closer visual match use `font-normal` (400) on this h2; `Software.tsx` and `how-it-works` currently use `font-light` - make a page-wide decision, don't diverge silently per section. All three wrap decisions hold with Space Grotesk: 40px -> single line in 672px, wraps in 464px; 30px (403.3px) -> single line in 744px, wraps in 366px.
3. **The question labels are Geist, not the display font** (they are `<span>`s in a `<button>`, so the base `h1,h2,h3 { font-family: var(--font-display) }` rule does not reach them). Do not put `font-heading` on them. Only the h2 is display type.
4. **Fragile wrap at 390px (Q2).** "Which models and tools does BIOS use?" measures 326.5px against a 327.6px slot (366 = 390 - 2 x 12 padding, minus `gap-6` 24, minus the 14.4px `+` box), i.e. **1.1px of slack**. Anything that changes the slot (padding, gap, glyph width, a different mono font for the `+`, a scrollbar) will push it onto 2 lines and add 24.3px to that row. Keep `px-3` at the section, `gap-6`, `shrink-0` on the glyph, Red Hat Mono 24px for `+`, and real Geist Light 300 for the questions. In the source only Q3 and Q4 (0-indexed: "How long does a design run take, and what does it cost?" and "Can I use BIOS as a literature research agent?") wrap at 390.
5. **Row height is set by the `+` glyph box, not the question text** (glyph = `mt-0.5` 2px + `leading-none` 24px = 26px tall; the question is 24.3px). Button = 28+26+28 = 82px @tablet+, 24+26+24 = 74px below 800px (matches `elements.*.jsonl`). This is a Layout/Spacing concern but originates in the type values above (24px / `leading-none`).
6. **The `+` becomes `x` via the CSS `rotate` property** (`rotate-45` -> `rotate: 45deg`), not `transform`; `transition-transform` in Tailwind v4 covers `transform, translate, scale, rotate` (0.3s, `cubic-bezier(0, 0, 0.2, 1)`). Any Components-agent recreation using `transform: rotate(45deg)` is visually identical, but a check via `getComputedStyle().transform` will read `none` on the source.
7. **No conflict with `docs/RECON.md`** that I am aware of for typography (not consulted line-by-line; I read the RECON claims only as quoted in `unit-faq.md`). The JSON-LD Q/A text is confirmed identical to the visible DOM text; `jsonld.json` was already present in `docs/qa/assets/faq/` (produced by another agent) and I did not modify it.
8. **Not verified here (outside the typography dimension):** whether multiple items can be open simultaneously (I only opened one item from the all-closed state; `aria-expanded` read `false, true, false, false, false, false`), keyboard navigation, focus-visible ring appearance, and the closed/open row+panel heights beyond what falls out of the type values. Those belong to the Components/Layout fragments. Probe scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-typography/` (`probe*.mjs`, `probe.json`, `probe2.json`).
