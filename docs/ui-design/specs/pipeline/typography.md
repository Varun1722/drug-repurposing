## Typography — Pipeline

> Section: `<section id="pipeline">` ("From prompt to vial, one pipeline"), 703px tall @1440. Data: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl`, `dom.html`, screenshots (all four viewports viewed), plus isolated Playwright probes (scratchpad `pipeline-typography/`): computed styles, CDP `CSS.getPlatformFontsForNode`, per-character line-break extraction at all four widths, a 20 s style-diff sampler, a canvas `fillText` hook, and a width sweep 799–1440.
>
> **The section has two DOM branches for the same 9 stages** (both are always in the DOM; CSS switches at the `tablet:` breakpoint = `min-width: 800px`):
> - `r0.0.2.0` — vertical list, `tablet:hidden` (visible at 390 and 768).
> - `r0.0.2.1` — horizontal 9-card row + loop box, `hidden … tablet:flex` (visible at 1024 and 1440; from 800px up).
>
> The 1440 record of the list branch has `rect` 0×0 (display:none) but its computed type stack is still present; its values were cross-checked against the visible 768/390 records (identical).

### Type Scale (exact computed values, 1440px)

Desktop-row branch (`r0.0.2.1`, what shows at 1440) and shared elements first; the <800px list branch is the last block of rows.

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **H2** `r0.0.0` | From prompt to vial, one pipeline | `max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` | 40px | 300 | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) `#c9d4e4` | twkEverett (`--font-display`; **from element rule `h1,h2,h3`, not a class**) |
| **Sub** `r0.0.1` | Nine stages, learning from every run. | `mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]` | 14px | 400 | 23.1px (1.65) | normal | none | rgb(147, 154, 166) `#939aa6` | Geist |
| **Card numeral, pre-loop (yellow)** ×3: `r0.0.2.1.0.0.0.0`, `r0.0.2.1.0.2.0.0`, `r0.0.2.1.0.4.0.0` | 01 / 02 / 03 | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]` | 11px | 400 | 14.6667px (1.3333, inherited from `phone:text-xs`) | normal | none | rgb(222, 222, 56) `#dede38` | Red Hat Mono |
| **Card numeral, in-loop (green)** ×6: `r0.0.2.1.2.2.{0,2,4,6,8,10}.0.0` | 04 … 09 | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-green)]` | 11px | 400 | 14.6667px | normal | none | rgb(142, 220, 135) `#8edc87` | Red Hat Mono |
| **Card label** ×9: pre-loop `r0.0.2.1.0.0.0.1`, `r0.0.2.1.0.2.0.1`, `r0.0.2.1.0.4.0.1`; in-loop `r0.0.2.1.2.2.{0,2,4,6,8,10}.0.1` | Target definition … Feedback loop | `text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs` | 12px | 300 | 16.5px (1.375) | normal | none | rgb(201, 212, 228) | Geist |
| **Card arrow** ×8: `r0.0.2.1.0.1`, `r0.0.2.1.0.3`, `r0.0.2.1.1`, `r0.0.2.1.2.2.{1,3,5,7,9}` | → | `flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3` | 11px | 400 | 11px (`leading-none`) | normal | none | rgba(147, 154, 166, 0.7) `#939aa6b3` | declared Red Hat Mono, **glyph actually drawn by Arial** (see Font Families); glyph advance 14.81px in a 12px box (`aria-hidden="true"`) |
| **Loop label** `r0.0.2.1.2.1` (`<p>`; contains the 18px sync icon span + text) | iterative loop → renders "ITERATIVE LOOP" | `absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]` | 11px | 500 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | rgb(142, 220, 135) | Red Hat Mono (text width 113.97px; p box 140×18) |
| **Terminal line** `r0.0.2.2` (`<p>`; its own text node `bios design "a stable GLP-1R agonist"`) | $ bios design "a stable GLP-1R agonist" → ETA ~50 min | `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6` | 11px | 400 | 17.875px (1.625, `leading-relaxed` overrides `text-label-mono`'s 1.3) | 1.54px (0.14em) | none | rgb(147, 154, 166) | Red Hat Mono (the `→` inside falls back to Arial) |
| Terminal `$` `r0.0.2.2.0` | $ | `text-[var(--pl-green)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(142, 220, 135) | Red Hat Mono |
| Terminal `→ ETA` span `r0.0.2.2.1` (text nodes `" "` + `"→ ETA "`) | → ETA | `text-[var(--pl-fg-secondary)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono (`→` = Arial, advance 14.81px + 1.54px tracking = 16.34px) |
| Terminal highlight `r0.0.2.2.1.0` | ~50 min | `text-[var(--pl-green)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(142, 220, 135) | Red Hat Mono (span box 57px wide) |
| **List numeral, pre-loop (yellow)** ×3 `r0.0.2.0.0.{0,1,2}.0` — *visible <800px only* | 01 / 02 / 03 | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]` | 12px | 400 | 16px (1.3333) | normal | none | rgb(222, 222, 56) | Red Hat Mono (box 24×16) |
| **List numeral, in-loop (green)** ×6 `r0.0.2.0.0.{3..8}.0` — *<800px only* | 04 … 09 | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-green)]` | 12px | 400 | 16px | normal | none | rgb(142, 220, 135) | Red Hat Mono |
| **List label** ×9 `r0.0.2.0.0.{0..8}.1` — *<800px only* | Target definition … Feedback loop | `text-sm font-light leading-snug text-[var(--pl-fg)]` | 14px | 300 | 19.25px (1.375) | normal | none | rgb(201, 212, 228) | Geist |

Arithmetic cross-check (all confirmed against the data): `text-xs` = 0.75rem / `calc(1/.75)`; `text-sm` = 0.875rem; `leading-snug` = 1.375; `leading-relaxed` = 1.625; `leading-none` = 1; `font-light` = 300; `font-medium` = 500. The card numeral's odd `14.6667px` is not an authoring choice: `phone:text-xs` (≥390px) sets `line-height: calc(1/.75)` = 1.3333 and `tablet:text-[11px]` (≥800px) only changes `font-size`, so 1.3333 × 11 = 14.6667. **Port the class string verbatim** and Tailwind v4 reproduces it.

Dead classes (never visible, keep verbatim anyway): the desktop-row branch is `display:none` below 800px and `phone:` is always true at ≥800px, so the base `text-[13px]` (label), `text-[11px]`-then-`phone:text-xs` (numeral), `text-[10px]` (arrow), `phone:px-3.5` etc. are always overridden or hidden.

### Font Families

Verified with CDP `CSS.getPlatformFontsForNode` (1440) — the font that actually rendered the glyphs:

| Family | Used by | Evidence |
|---|---|---|
| **twkEverett → clone `font-heading`** (Space Grotesk stand-in) | H2 `r0.0.0` **only** | CDP: `TWK Everett (custom)`, 33 glyphs. Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (= `--bios-font-display` / `--font-display`). |
| **Geist (`font-sans`)** | Sub `r0.0.1`, all 9 card labels (desktop) + all 9 list labels | CDP: `Geist (custom)`, 37 glyphs on the sub, 16 on the sampled label. Stack `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. |
| **Red Hat Mono (`font-mono`)** | numerals (both branches), arrows (declared), loop label, entire terminal line | CDP: `Red Hat Mono (custom)`: numeral 2 glyphs, loop label 14, terminal 45. Stack `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. |

Findings a builder must know:

1. **The H2's display font does not come from a class.** Its `cls` has no `font-heading`/`font-display`. The source stylesheet has an unlayered element rule `h1, h2, h3 { font-family: var(--font-display); }` (plus `@layer base { h1,h2,h3,h4,h5,h6 { font-size: inherit; font-weight: inherit } }`). In the clone either add `font-heading` to the `<h2>` or add the same `h1,h2,h3` rule; without it the H2 renders in Geist.
2. **Weight 300 renders the Regular (400) face.** `@font-face twkEverett` exists only for 400 (loaded) and 700 (never loaded on this page). Requested weight 300 → browser uses the 400 face; no synthetic bolding. The clone's Space Grotesk is a 300–700 variable font, so `font-light` (300) gives a genuinely lighter glyph than the source's 400 — this is the closest-looking match (the vision unit's spec reached the same conclusion; weight 400 looks visibly heavier). **Stand-in check for this unit's copy** (Space Grotesk woff2 from `clone/.next/static/media/0c89a48f…woff2`, `font-weight:300`, `text-wrap:balance`): 40px/44px/-0.8px in 896px → 1 line, 44px tall; 30px/33px/-0.6px in 744px → 1 line, 33px; in 366px → 2 lines `From prompt to ` / `vial, one pipeline`, 66px. All identical to the source at 1440/768/390.
3. **The `→` glyph is NOT drawn by Red Hat Mono.** The site's Red Hat Mono latin subset has `unicode-range` `U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD` — it contains U+2191 and U+2193 but **not U+2192**. CDP confirms the arrow (both the 8 card arrows and the one in the terminal line) is rendered by `Arial:1` via the `Red Hat Mono Fallback` face (`src: local(Arial); size-adjust: 134.59%; ascent-override 75.64%; descent-override 22.66%`). Measured advance of the glyph: **14.81px** (= 11px × 1.3459 × 1.0em) in the card arrow spans, which are only 12px wide (`tablet:w-3`), so it overflows ~1.4px each side (centered). In the terminal: arrow advance 16.34px = 14.81 + 1.54px tracking. Consequence: **render `→` as a plain text character (U+2192) in `font-mono`, do not swap in an SVG/icon**. The clone's `Red_Hat_Mono({subsets:["latin"]})` compiles to the same subset ranges and an identical fallback face (`local(Arial)`, `size-adjust: 134.59%`, same overrides — verified in `clone/.next/dev/static/chunks/…red_hat_mono…css`), so the same fallback behavior is expected; `document.fonts.check('11px "Red Hat Mono"','→')` returns `true` in the source and is misleading — trust the CDP result. (Not verified by rendering the clone; that's a build-time check: card-arrow glyph should measure ≈14.8px.)
4. `font-variant-numeric: tabular-nums` on numerals (both branches). Inert in a monospace face: measured advance is a constant 0.6em ("01" = 13.2px at 11px; the `E` in the terminal = 8.16px = 6.6 + 1.54 tracking). Port verbatim.
5. `font-feature-settings`, `font-variation-settings`, `font-optical-sizing` overrides: none (all computed `normal` / `auto`). `font-kerning: auto`, `font-variant-ligatures: normal`, `text-rendering: auto`, `-webkit-font-smoothing: antialiased` (from the site's body; clone's `<html class="antialiased">` matches). `font-synthesis: weight style small-caps` (default).

Fallback stack summary (source `@font-face` fallbacks, all `local(Arial)`): Geist Fallback `size-adjust 104.76%`, ascent 95.94%, descent 28.16%; Red Hat Mono Fallback `134.59%`, 75.64%, 22.66%; twkEverett Fallback `109.91%`, 91.9%, 19.2%. next/font generates its own equivalents in the clone (nothing to hand-port).

### CSS Variables / tokens

**Custom text utilities** used by this unit (source stylesheet `@layer utilities`, read from the CSSOM via Playwright — they are **not** in `custom-css.css`, which says "no custom-class rules found" for this unit, and **not defined in `clone/src/app/globals.css`**):

| Utility | Source rule (verbatim) | Resolved |
|---|---|---|
| `text-headline-1` | `font-size: 1.875rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 30px / 33px / -0.6px |
| `tablet:text-headline-1-lg` (`.tablet\:text-headline-1-lg`, `@media (min-width:800px)`) | `font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 40px / 44px / -0.8px |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |
| `leading-snug` / `leading-relaxed` / `leading-none` | Tailwind v4 stock: `--tw-leading: var(--leading-snug)` (1.375) / `--leading-relaxed` (1.625) / `1` | — |

Drop-in for the clone (Tailwind v4, shared with the other units; add once in `globals.css`):

```css
@utility text-headline-1    { font-size: 1.875rem;  line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;    line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-body          { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }
@utility text-label-mono    { font-size: 0.6875rem; line-height: var(--tw-leading, 1.3);  letter-spacing: var(--tw-tracking, 0.14em); }
```

**Keep the `var(--tw-leading, …)` indirection.** The terminal `<p>` combines `text-label-mono` with `leading-relaxed`; `leading-relaxed` sets `--tw-leading: 1.625` so the line-height becomes 17.875px. If you instead translate `text-label-mono` to `text-[11px] leading-[1.3] tracking-[0.14em]`, `leading-relaxed` and `leading-[1.3]` become two competing utilities for the same property and the result depends on stylesheet order — then drop `leading-[1.3]` and write `leading-relaxed` alone (or `leading-[17.875px]`). Same for the loop label if `tracking-*`/`leading-*` are ever added.

**Font tokens** (from `docs/qa/styles.json` → `css_custom_properties`): `--bios-font-sans` = `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-serif` = empty. Clone mapping: sans → `font-sans`, mono → `font-mono`, display → `font-heading`. Weights: `--font-weight-light` 300, `--font-weight-normal` 400, `--font-weight-medium` 500.

**Text-color tokens** used by this unit's text (dark theme only; `--pl-*` set on `:root`):

| Token | Value | Text it colors |
|---|---|---|
| `--pl-fg` | `#c9d4e4` rgb(201, 212, 228) | H2, all card/list labels |
| `--pl-fg-secondary` | `#939aa6` rgb(147, 154, 166) | sub paragraph, terminal `→ ETA` span |
| `--pl-fg-muted` | `#939aa6` rgb(147, 154, 166) | terminal `<p>` base color |
| `--pl-fg-arrow` | `#939aa6b3` rgba(147, 154, 166, 0.702) | the 8 card arrows |
| `--pl-yellow` | `#dede38` rgb(222, 222, 56) | numerals 01–03 |
| `--pl-green` | `#8edc87` rgb(142, 220, 135) | numerals 04–09, loop label, terminal `$` and `~50 min` |

Clone equivalents that exist today (identical values): `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `text-bios-green` = #8edc87. `--pl-yellow`, `--pl-fg-arrow` have no clone token; `text-[var(--pl-*)]` classes only resolve if `--pl-*` are defined on `:root` — otherwise substitute literal values from this table (Colors agent decides).

### Responsive Type Changes

Only one text-affecting breakpoint: `tablet:` = `min-width: 800px` (list ↔ row). `phone:` (≥390) never changes anything that is visible here. H2 also steps at `tablet:`. There is **no** separate `lg:` type step; 1024 uses the same sizes as 1440.

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| H2 (font-size / line-height / letter-spacing) | 40 / 44 / -0.8px (`tablet:text-headline-1-lg`) | 40 / 44 / -0.8px | 30 / 33 / -0.6px (base `text-headline-1`) | 30 / 33 / -0.6px |
| H2 box (max-w) and lines | 896×44, 1 line | 896×44, 1 line | 744×33, 1 line (`max-w-none`) | 366×66, **2 lines** `From prompt to` / `vial, one pipeline` |
| Sub | 14 / 23.1 / normal | same | same | same (box 366 wide, 1 line) |
| Numeral | 11 / 14.6667 (desktop row) | 11 / 14.6667 (row) | **12 / 16** (list, `text-xs`, `w-6` = 24px) | 12 / 16 (list) |
| Card/list label | 12 / 16.5 / 300 (row, `tablet:text-xs`) | 12 / 16.5 (row; 7 of 9 wrap to 2 lines) | **14 / 19.25 / 300** (list, `text-sm`) | 14 / 19.25 / 300 (list) |
| Card arrow | 11 / 11, box 12×11 | same | not rendered (branch `display:none`) | not rendered |
| Loop label "ITERATIVE LOOP" | 11 / 14.3 / 1.54px / 500 / uppercase | same | not rendered | not rendered |
| Terminal `<p>` (and `$`, `→ ETA`, `~50 min`) | 11 / 17.875 / 1.54px; 1 line (42.9px tall incl. 24px padding + 1px border-top) | same, 1 line | same, 1 line (`tablet:px-6` no longer applies; `phone:px-4` does) | same type; **wraps to 2 lines** (60.8px tall) |

Measured line breaks (per-character `Range` rects, not inferred):

- **1440**: all 9 labels single-line. Terminal one line.
- **1024** (card content width 62.9px pre-loop / 64.5px in-loop): 2 lines — `Target`/`definition`, `Data`/`retrieval`, `Binder`/`generation`, `Scoring &`/`filtering`, `Candidate`/`selection`, `Wet-lab`/`synthesis`, `Feedback`/`loop`; 1 line — `Annotation`, `Validation`. Label box heights 33px (2 lines) / 16.5px (1 line).
- **768 / 390** (list): every label single-line (`Candidate selection` is the widest, 124.6px).
- **390 terminal**: line 1 `$ bios design "a stable GLP-1R agonist"`, line 2 `→ ETA ~50 min` (the soft break falls at the space before `→`, courtesy of `break-words`).
- **Width sweep (800–1440, same viewport height 900)**: wrapping is purely the natural result of the flex layout, no other breakpoints. Labels wrapped: 800 → 7/9 wrap, and `Scoring & filtering` + `Wet-lab synthesis` wrap to **3 lines**; 860 → same; 900 → `Scoring & filtering` 3 lines, `Wet-lab synthesis` 2; 960–1100 → 7 wrap; 1200 → `Target definition`, `Binder generation`, `Scoring & filtering`, `Candidate selection`, `Wet-lab synthesis`; 1280 → `Binder generation`, `Scoring & filtering`, `Candidate selection`, `Wet-lab synthesis`; 1366 → only `Candidate selection`; 1440 → none. From 800 up to ~959px individual long words (`definition`, `generation`, `Annotation`, `Validation`…) **overflow their card** (`scrollWidth > clientWidth`; card content width 35.4px @800, 41.9 @860, 46.2 @900, 52.6 @960) — source behavior, no `break-words`/hyphenation on the labels; don't "fix" it. Section height @800/860/900 = 736.1px, @960–1366 = 719.6px, @1440 = 703.1px (that's the label-wrap height, useful for Layout).

### Text Treatments

- **`text-transform`**: only the loop label is uppercase (`uppercase` class). DOM text is lowercase `iterative loop`; it renders `ITERATIVE LOOP`. Everything else `none`.
- **Letter-spaced mono labels**: `0.14em` = 1.54px on the loop label and on the terminal line + its three spans (each span computes its own 1.54px). Numerals, card labels, arrows, sub: `normal`. H2: `-0.02em` (-0.8px @40, -0.6px @30).
- **`text-wrap: balance`** on the H2 only (`text-balance`); produces the 2-line 390 break above. Everything else `wrap`. Terminal: `overflow-wrap: break-word` (`break-words`).
- **`text-shadow`**: `none` on every text element. **Gradient text / `background-clip:text`**: none (`background-clip: border-box`, `-webkit-text-fill-color` = the text color). **Truncation / line-clamp / `text-overflow`**: none (`text-overflow: clip`; no ellipsis anywhere). No `max-width` in `ch`; the H2 is `tablet:max-w-4xl` (896px), the sub `max-w-lg` (512px).
- **No cursor, typing, or scramble effect**: a style sampler read `color, font-size, font-weight, letter-spacing, opacity, line-height, text-shadow, width` of every text-bearing element in `#pipeline` every 500 ms for 20 s at 1440 → **0 changes**. The stage cards do not light up in sequence, the terminal line is static text.
- **The section's `<canvas>` (`data-animation-canvas="pipeline"`, 913×59 backing, DPR 1) draws no text**: hooking `fillText`/`strokeText` for 12 s recorded 0 calls on it (it issues `clearRect`, `setLineDash`, `stroke`, `arc`, `fill`, `fillRect` only — ~60 fps). So no canvas font to specify. (An unfiltered hook earlier picked up 280 `fillText` calls with half-width katakana — that is another canvas on the page, the hero matrix, not this unit.)
- **Hover**: cards are `div`s (not links/buttons; `hover.json` is `[]`). Hovering a card changes only the border (`rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)` via `hover:border-[color:var(--pl-border-strong)]`, `transition-colors duration-150`); numeral color, label color and weight are unchanged (measured). No typographic hover state anywhere in the unit.
- Numerals are two-digit zero-padded ordinals `01`–`09` (no "/9"), tabular-nums, in a `w-6` (24px) column in the list branch.
- Terminal line composition (React source shape): `<span green>$</span>{" "}bios design "a stable GLP-1R agonist"<span secondary>{" "}→ ETA <span green>~50 min</span></span>` — mind the single spaces after `$` and before `→`, and the trailing space after `ETA`. Quotes are straight U+0022, the arrow is U+2192, `GLP-1R` uses an ASCII hyphen.

### Verbatim text inventory

DOM order. Both branches contain the 9 stage names; content.txt at 1440 shows only the desktop branch because the list is `display:none` there. No `sr-only` text, no `aria-label`, no `alt`, no `title`/tooltip in this unit; the 8 card arrows, the sync icon svg and the canvas wrapper are `aria-hidden="true"`.

| # | Path | Text (verbatim) |
|---|---|---|
| 1 | `r0.0.0` (h2) | From prompt to vial, one pipeline |
| 2 | `r0.0.1` (p) | Nine stages, learning from every run. |
| — | **List branch** `r0.0.2.0.0` (`<ul>`, `tablet:hidden`); each `<li>` = numeral span + label span | |
| 3 | `r0.0.2.0.0.0.0` / `.1` | 01 / Target definition |
| 4 | `r0.0.2.0.0.1.0` / `.1` | 02 / Data retrieval |
| 5 | `r0.0.2.0.0.2.0` / `.1` | 03 / Annotation |
| 6 | `r0.0.2.0.0.3.0` / `.1` | 04 / Binder generation |
| 7 | `r0.0.2.0.0.4.0` / `.1` | 05 / Scoring & filtering |
| 8 | `r0.0.2.0.0.5.0` / `.1` | 06 / Validation |
| 9 | `r0.0.2.0.0.6.0` / `.1` | 07 / Candidate selection |
| 10 | `r0.0.2.0.0.7.0` / `.1` | 08 / Wet-lab synthesis |
| 11 | `r0.0.2.0.0.8.0` / `.1` | 09 / Feedback loop |
| — | **Row branch** `r0.0.2.1` (`hidden … tablet:flex`) | |
| 12 | `r0.0.2.1.0.0.0.0` / `.0.0.0.1` | 01 / Target definition |
| 13 | `r0.0.2.1.0.1` | → |
| 14 | `r0.0.2.1.0.2.0.0` / `.0.2.0.1` | 02 / Data retrieval |
| 15 | `r0.0.2.1.0.3` | → |
| 16 | `r0.0.2.1.0.4.0.0` / `.0.4.0.1` | 03 / Annotation |
| 17 | `r0.0.2.1.1` | → |
| 18 | `r0.0.2.1.2.1` (loop label `<p>`, after the canvas wrapper `r0.0.2.1.2.0` and inside it the sync icon `r0.0.2.1.2.1.0`) | iterative loop *(displayed uppercase: ITERATIVE LOOP)* |
| 19 | `r0.0.2.1.2.2.0.0.0` / `.0.0.1` | 04 / Binder generation |
| 20 | `r0.0.2.1.2.2.1` | → |
| 21 | `r0.0.2.1.2.2.2.0.0` / `.2.0.1` | 05 / Scoring & filtering |
| 22 | `r0.0.2.1.2.2.3` | → |
| 23 | `r0.0.2.1.2.2.4.0.0` / `.4.0.1` | 06 / Validation |
| 24 | `r0.0.2.1.2.2.5` | → |
| 25 | `r0.0.2.1.2.2.6.0.0` / `.6.0.1` | 07 / Candidate selection |
| 26 | `r0.0.2.1.2.2.7` | → |
| 27 | `r0.0.2.1.2.2.8.0.0` / `.8.0.1` | 08 / Wet-lab synthesis |
| 28 | `r0.0.2.1.2.2.9` | → |
| 29 | `r0.0.2.1.2.2.10.0.0` / `.10.0.1` | 09 / Feedback loop |
| 30 | `r0.0.2.2` (p) with children `r0.0.2.2.0` `$`, text node, `r0.0.2.2.1` (`→ ETA `) ⊃ `r0.0.2.2.1.0` (`~50 min`) | `$ bios design "a stable GLP-1R agonist" → ETA ~50 min` |

(`&` in `Scoring & filtering` is `&amp;` in the HTML source, rendered as a literal ampersand.)

## Flags for merge

1. **Two DOM branches, one switch at `tablet:` (800px).** Layout/Components must build both: a `tablet:hidden` `<ul>` list and a `hidden tablet:flex` row (loop box with canvas + label sits inside the row branch only). At 768 and 390 the loop-box label, canvas and arrows are not rendered at all (`display:none`). Type values differ between branches (list 12/14px; row 11/12px) — see Type Scale.
2. **Utilities to add to `globals.css`:** `text-headline-1`, `text-headline-1-lg` (only used as `tablet:text-headline-1-lg`), `text-body`, `text-label-mono` — exact rules above. Keep `var(--tw-leading, …)` so `leading-relaxed` on the terminal line still overrides (17.875px).
3. **H2 font is applied by an element rule, not a class** (`h1,h2,h3 { font-family: var(--font-display) }`) → the clone's `<h2>` needs `font-heading`. Keep `font-light`; Space Grotesk 300 reproduces the source's line breaks/heights at 1440/768/390 (verified).
4. **`→` must remain a text glyph.** Source draws it with Arial via the Red Hat Mono fallback (advance 14.81px, 12px box); the clone's next/font Red Hat Mono config has the same subset and fallback, so it should match — Components agent should not replace it with an icon. Builder should sanity-check ≈14.8px glyph width in the clone. `document.fonts.check` is unreliable for this; CDP was used.
5. **Naturally-overflowing labels 800–959px**: reproduce source behavior (no `break-words`/`hyphens`); heights 736.1px @800–900, 719.6px @960–1366, 703.1px @1440 (Layout agent: these depend on wrap counts, so use the same font metrics — Geist 12px/300 in `flex-1 min-w-0` cards).
6. **For the Colors agent:** the loop container carries inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` (computed `color(srgb 0.599478 0.856967 0.596586 / 0.42902)`), used via `currentColor` by the dashed border/canvas — **no text inherits it** (all loop text has explicit color classes). `--pl-fg-arrow` is `#939aa6b3` (alpha 0.702; computed `rgba(147,154,166,0.7)`).
7. **Canvas has no text and no typography.** It runs at ~60 fps even though `data-animation-active="false"` was reported on its container (12 s after scrolling into view at 1440) — Components/animation agent should not treat that attribute as an on/off gate without checking. Nothing text-related animates in this unit (0 style changes over 20 s).
8. **Not verified:** rendering of the clone itself (arrow glyph width, 1024 label wraps) — no clone build was inspected beyond its generated `@font-face` CSS. The `pipeline-loop-icon` class has no rules in the source CSSOM (searched selectors containing `pipeline-loop`); it is a bare hook class and carries no typography.
9. `docs/RECON.md` (row 5, "Short connective section") is wrong, as the unit brief already says: the section has a 9-stage row/list, a loop box, a canvas and a terminal line, and uses all three font families (display H2, Geist labels/sub, Red Hat Mono numerals/terminal). RECON has no other typography statement about this unit.
