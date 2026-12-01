## Typography — Legibility curve

> Unit: `main > *:nth-child(2)` (`<section aria-labelledby="science-activity-title" data-animation-active="true">`), 501px tall @1440.
> Sources: `docs/qa/sections/legibility-curve/elements.{1440,1024,768,390}.jsonl` (grid cells filtered out with `grep -v aspect-square`; 68 meaningful elements per viewport), `dom.html`, `custom-css.css`, `docs/qa/styles.json`, `_fonts.json`; plus **isolated Playwright runs** against https://ai.bio.xyz/ (own headless Chromium per run, `window.innerWidth` asserted) for everything the static dump cannot show: the **selected-state detail panel**, tooltip/caption text for all 10 milestones, hover preview, CSS-OM rules behind the custom utilities, `document.fonts.check()`.
> Scratch scripts/outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-typography/` (`probe1…11.mjs`, `states.json`, `panel-<vw>.json`).

### IMPORTANT — the unit has THREE text "modes", not one

The extraction dump only captured the **idle** mode (single caption line + tooltip on the active dot). Clicking a marker (`aria-pressed="true"`) swaps the caption `<ul>` for a **detail panel** (year, title `h3`, tagline, ~200-char description, source link, close button). Its typography is specified below as "selected state" (paths prefixed `sel:`). The idle caption/tooltip also **auto-advance** (autoplay `is-active` cursor; captured at different years in each viewport dump: 2020 / 1859 / 1869 / 2001 …), so the year/title/blurb text seen in the jsonl files is arbitrary — the *styles* are what is constant. Hovering a marker previews it (caption + tooltip follow the hovered marker; `hover.json` shows no computed-style change on the button itself).

Modes:
1. **Header row** — `h2` + range label (always).
2. **Chart furniture** — axis year labels (tablet+ only) and the tooltip on the active/hovered marker (tablet+ only; in DOM but `display:none` <800px).
3. **Caption line** (idle, panel closed) **or** **detail panel** (a marker is selected).

---

### Type Scale (exact computed values, 1440px)

All rows: `text-transform: none` unless stated, `font-style: normal`, `text-align: start`, `-webkit-font-smoothing: antialiased` (inherited from body), `font-variant-numeric/-feature-settings/-variation-settings: normal`, `text-shadow: none`.
Family shorthand: **DISPLAY** = `twkEverett` · **MONO** = `"Red Hat Mono"` · **SANS** = `Geist` (first resolved face; full stacks under "Font Families").

| # | Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | family |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `h2#science-activity-title` (`r0.0.0.0`) | Biology's legibility curve | `max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3` | 18px | 300 (renders with twkEverett 400 face — only 400/700 exist) | 24.3px (1.35) | normal | none | `rgb(201, 212, 228)` (#c9d4e4) | DISPLAY |
| 2 | range label `span` (`r0.0.0.1`) | 1665–2026 | `font-mono text-body uppercase tracking-[0.14em] text-fg-muted` | 14px | 400 | 23.1px (1.65) | 1.96px (0.14em) | **uppercase** (no visible effect on digits) | `rgb(147, 154, 166)` (#939aa6) | MONO |
| 3 | axis year labels ×10 (`r0.0.1.1.0`–`.9`) | 1665 … 2026 | `absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 text-[var(--sci-fg-muted)] opacity-60` (inactive) / `… text-[#ff8a3d]` (active, no `opacity-60`) | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | none | inactive `rgb(147, 154, 166)` @ opacity 0.6; active `rgb(255, 138, 61)` (#ff8a3d) @ opacity 1 | MONO |
| 4 | tooltip year `span` (`r0.0.1.0.<3+N>.1.0.0.0`) | 2020 | `text-[#ff8a3d]` (row parent: `flex items-baseline gap-2 font-mono text-body`) | 14px | 400 | 23.1px | normal | none | `rgb(255, 138, 61)` | MONO |
| 5 | tooltip title `span` (`…1.0.0.1`) | Structure prediction | `text-[var(--sci-fg)]` | 14px | 400 | 23.1px | normal | none | `rgb(201, 212, 228)` | MONO |
| 6 | tooltip blurb `span` (`…1.0.1`) | AlphaFold folds the proteome | `text-body text-[var(--sci-fg-muted)]` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 7 | caption year `span` (`r0.0.2.0.0.0.0`) | 2020 | `w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]` | 14px | 400 | 23.1px | normal | none | `rgb(142, 220, 135)` (#8edc87) | MONO |
| 8 | caption title `span` (`r0.0.2.0.0.0.1.0`) | Structure prediction | `transition-colors duration-150 text-[var(--ml-fg)]` (inherits `text-body-lg` from `li`) | 18px | 400 | 29.7px (1.65) | normal | none | `rgb(201, 212, 228)` | SANS |
| 9 | caption tagline `span` (`r0.0.2.0.0.0.1.1`) | AlphaFold folds the proteome | `text-body text-[var(--ml-fg-muted)]` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 10 | **sel:** panel year `span` (`sel:r0.0.2.0.0.0.0`) | 1665 | `font-mono text-body-lg text-green tablet:text-headline-3` | 18px | 400 | 24.3px (≥800: `text-headline-3`); 29.7px (<800: `text-body-lg`) | normal | none | `rgb(142, 220, 135)` | MONO |
| 11 | **sel:** panel title `h3` (`sel:r0.0.2.0.0.0.1`) | Cells observed | `text-headline-3 text-fg` | 18px | 400 (h3 has no `font-light`; base rule `h1..h6{font-weight:inherit}`) | 24.3px | normal | none | `rgb(201, 212, 228)` | DISPLAY |
| 12 | **sel:** panel tagline `p` (`sel:r0.0.2.0.0.1`) | Hooke names the living unit | `mt-2 text-body text-fg-muted` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 13 | **sel:** panel description `p` (`sel:r0.0.2.0.1.0`) | Looking at cork through an early microscope… | `text-body text-fg-secondary tablet:text-body-lg` | 18px (≥800) / 14px (<800) | 400 | 29.7px (≥800) / 23.1px (<800) | normal | none | `rgb(147, 154, 166)` | SANS |
| 14 | **sel:** panel source link `a` (`sel:r0.0.2.0.1.1`) | Hooke, Micrographia (1665) | `mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6` | 11px | 400 | 14.3px | 1.54px | none | `rgb(142, 220, 135)`; hover → `opacity: 0.7` (measured) | MONO |

Non-text-owning wrappers that set inherited type (needed so children resolve right):
- caption `li` (`r0.0.2.0.0.0`): `flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100` → 18px / 29.7px (children #8 inherits this; #7 and #9 override with `text-body`).
- tooltip row (`…1.0.0`): `flex items-baseline gap-2 font-mono text-body` → 14px / 23.1px MONO (children #4/#5 inherit; #6's parent box is `flex … flex-col gap-1` with no font set, #6 sets its own `text-body`, and inherits SANS from body).
- panel close button (`sel:r0.0.2.0.2`) and the tooltip's arrow `span` own **no text**.

Mapping of the tokens behind the colors (from `styles.json` `css_custom_properties`, all resolved values verified by computed style):

| token / utility | resolves to |
|---|---|
| `text-fg` → `--text-primary` | `#c9d4e4` = `rgb(201, 212, 228)` |
| `text-fg-muted` → `--text-muted` | `#939aa6` = `rgb(147, 154, 166)` |
| `text-fg-secondary` → `--text-secondary` | `#939aa6` = `rgb(147, 154, 166)` |
| `text-green` → `--green` (`--sci-green`, `--ml-accent`) | `#8edc87` = `rgb(142, 220, 135)` |
| `--sci-fg` / `--ml-fg` | `#c9d4e4` |
| `--sci-fg-muted` / `--ml-fg-muted` / `--ml-fg-secondary` | `#939aa6` |
| `text-[#ff8a3d]` (literal utility, not a token) | `rgb(255, 138, 61)` |

---

### Font Families

Resolved via `getComputedStyle().fontFamily` and confirmed with `document.fonts.check()` (all `true`) + `[...document.fonts]` loaded list (`Geist 100 900`, `Red Hat Mono 300 700`, `twkEverett 400`; `twkEverett 700` not loaded — unused here).

| Text | Family | How it is selected |
|---|---|---|
| `h2` "Biology's legibility curve" (#1) and selected-panel `h3` (#11) | **twkEverett** (→ project `font-heading` = Space Grotesk stand-in) | No family class on the element. Source **unlayered** rule `h1, h2, h3 { font-family: var(--font-display); }` applies. In the clone add `font-heading` explicitly to both. |
| Range label (#2), axis years (#3), tooltip year + title (#4, #5), caption year (#7), panel year (#10), panel source link (#14) | **Red Hat Mono** (`font-mono`) | `.font-mono { font-family: var(--bios-font-mono) }` |
| Tooltip blurb (#6), caption title + tagline (#8, #9), panel tagline + description (#12, #13) | **Geist** (`font-sans`, inherited from `body { font-family: var(--font-sans) }`) | no class needed |

Full computed stacks (copy exactly if the builder defines them literally):
- DISPLAY: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (`--bios-font-display` / `--font-display`; note the source stack literally repeats the Geist tail).
- MONO: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`
- SANS: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`
- Fallback faces (metric-matched, `@font-face`): `"twkEverett Fallback"` = `local("Arial")`, ascent-override 91.9%, descent-override 19.2%, line-gap-override 0%, size-adjust 109.91%. `"Red Hat Mono Fallback"` = `local("Arial")`, ascent 75.64%, descent 22.66%, line-gap 0%, size-adjust 134.59%. (`next/font` generates the Geist/Red Hat Mono ones in the clone.)
- twkEverett ships only weights **400 and 700**. `font-light` (300) on the `h2` therefore renders the **400** face on the source; Space Grotesk has a real 300 weight and will look lighter (see flags).
- **No** `font-variant-numeric` (no `tabular-nums`), `font-feature-settings`, `font-variation-settings` anywhere in the unit — all `normal` (checked on every text element, incl. year labels). `text-rendering: auto`, `font-kerning: auto`, `text-indent: 0`, `text-decoration: none`, `word-break: normal`.
- `html { font-size: 16px }` (so `0.6875rem` = 11px, `0.875rem` = 14px, `1.125rem` = 18px). `body` has `-webkit-font-smoothing: antialiased`.

---

### CSS Variables / tokens

Custom text utilities used by this unit (defined by the source stylesheet in `@layer utilities`, read from the CSSOM — **not** in `custom-css.css`, and **not present in `clone/src/app/globals.css`** today; add them, see flags):

| utility | CSS (verbatim from source CSSOM) | resolved @16px root |
|---|---|---|
| `text-headline-3` | `font-size: 1.125rem; line-height: var(--tw-leading,1.35);` | 18px / 24.3px, letter-spacing normal |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-body-lg` | `font-size: 1.125rem; line-height: var(--tw-leading,1.65);` | 18px / 29.7px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |
| `tracking-[0.14em]` (on range label) | `--tw-tracking:.14em; letter-spacing:.14em` | 1.96px at 14px |
| `font-light` | `font-weight: var(--font-weight-light)` | 300 |
| `text-balance` | `text-wrap: balance` | on the h2 only (single line, no visible effect) |
| `tablet:text-headline-3` | same as `text-headline-3` @ `(min-width:800px)` | no-op on the h2 (already 18px) |

(For reference only, same file: `text-headline-1` = 1.875rem / 1.1 / -.02em — unused in this unit.)

Custom-property tokens read by this unit's text: `--sci-fg`, `--sci-fg-muted`, `--sci-panel` (tooltip bg), `--sci-border` (`#c9d4e41a`), `--sci-green`, `--ml-fg`, `--ml-fg-muted`, `--ml-fg-secondary`, `--ml-accent`, `--text-primary`, `--text-secondary`, `--text-muted`, `--green`, `--bios-font-{sans,mono,display}`. No `--bios-font-serif` value (empty).

`custom-css.css` (`sci-key-*`, `sci-timeline-reveal`, …) contains **no typography** — it styles the dot, pulse, hit-area focus ring and clip-path reveal only. Nothing in it sets font/size/color of text.

---

### Responsive Type Changes

Measured from `elements.<vw>.jsonl` (idle mode) and from Playwright runs (selected panel, tooltip). Viewports 1440 / 1024 / 768 / 390. `tablet:` = ≥800px so 1024 is "tablet+" and 768/390 are the "<800" layout.

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| #1 h2 | 18 / 24.3 / normal, width 209.9 (one line) | same | same | same | `text-headline-3` at all widths (`tablet:text-headline-3` redundant); `phone:max-w-none` removes the 12rem cap at ≥390px — see flag F1 |
| #2 range label | 14 / 23.1 / 1.96px, uppercase | same | same | same | no responsive class |
| #3 axis year labels | 11 / 14.3 / 1.54px, shown | same, shown | **hidden** (`display:none`) | **hidden** | wrapper `relative mt-3 hidden h-5 tablet:block` |
| #4–#6 tooltip | shown (mono 14/23.1 + Geist 14/23.1) | shown, identical type | in DOM, `display:none` | `display:none` | `hidden tablet:block`; box also `max-w-[min(260px,calc(100vw-1.5rem))] whitespace-normal tablet:max-w-none tablet:whitespace-nowrap` (only ≥800 is ever visible, so effectively `nowrap`, no max) |
| #7 caption year | 14 / 23.1, width 56px (`w-14`) | same | same | same | none |
| #8 caption title | 18 / 29.7 | same | same | same | inherited `text-body-lg` |
| #9 caption tagline | 14 / 23.1 | same | same | same | `text-body` |
| caption layout | one line (`flex-wrap`); e.g. 1859: 107px title + 8px gap + tagline fits in 504px | one line | one line (504px measure) | **wraps**: tagline drops under the title when title + 8px + tagline > 294px measure (verified: 1953 → row h 52.78px = 29.69 + 23.09; 2026 → same). Year column stays 56px. | `flex flex-1 flex-wrap items-baseline gap-x-2`; the `li` is 366px wide at 390 |
| #10 sel: panel year | 18 / **24.3** | 18 / **24.3** | 18 / **29.7** | 18 / **29.7** | `text-body-lg` (<800) → `tablet:text-headline-3` (≥800) — same size, line-height changes 29.7→24.3 |
| #11 sel: panel title h3 | 18 / 24.3 | same | same | same | `text-headline-3` always |
| #12 sel: panel tagline | 14 / 23.1 | same | same | same | `text-body` |
| #13 sel: panel description | **18 / 29.7** | **18 / 29.7** | **14 / 23.1** | **14 / 23.1** | `text-body` → `tablet:text-body-lg`. Measure: 896px (`max-w-4xl`) at 1440; 552px at 1024 (grid 22rem + 1fr, `gap-x-12`); 704px at 768; 326px at 390. |
| #14 sel: panel link | 11 / 14.3 / 1.54px | same | same | same | `text-label-mono` always; only `mt-4 → tablet:mt-6` changes |

Nothing scales fluidly (no `clamp()` on type). The section's `h2`/label/body sizes never change across the 4 viewports; only *which* text elements exist/are visible (axis labels + tooltip ≥800px only) and the panel description size change.

---

### Text Treatments

- **text-transform**: only the range label `1665–2026` is `uppercase` (visually inert on digits/en-dash). Everything else `none`.
- **Letter-spacing**: eyebrow-style wide tracking on the range label (`0.14em` = 1.96px @14px), the axis years and the source link (`text-label-mono` = 0.14em = 1.54px @11px). Body, captions, titles, tooltip are `normal`.
- **text-wrap**: `text-balance` on the h2 only. Everything else default `wrap`; tooltip is `whitespace-nowrap` at ≥800px (`nowrap` verified on the tooltip text spans: computed `white-space: nowrap`).
- **No** gradient text, `background-clip:text`, `-webkit-text-fill-color` (it equals the color on every span; not set independently), `text-shadow`, `line-clamp`, `text-overflow: ellipsis`, `text-decoration`/underline (the panel link is *not* underlined), blinking cursor, tabular numerals, small-caps.
- **Max measures** (all in px, not `ch`): caption container `max-w-xl` = 576px; panel description container `max-w-4xl` = 896px; tooltip `max-w-[min(260px,calc(100vw-1.5rem))]` then `tablet:max-w-none`; `h2` `max-w-[12rem]` (192px) only applies below 390px viewport (F1).
- **Color transitions on text**: `transition-colors duration-150` (150ms, `cubic-bezier(0.4, 0, 0.2, 1)`) on axis years (#3), caption year (#7), caption title (#8). Axis-year **opacity is not transitioned** (`0.6 ↔ 1` flips instantly while color animates 150ms). Caption `li` has `transition-opacity duration-150` with `opacity-100`. Link #14: `transition-opacity`, `hover:opacity-70` (measured 0.7). Close button: `transition-colors`, `text-fg-muted hover:bg-white/5 hover:text-fg` (hover color change `[UNVERIFIED]`: my scripted hover left color at `rgb(147, 154, 166)` after 400ms — likely a pointer-position artefact; class string is authoritative).
- **Active/selected marker text states** (cosmetic, drives which label is orange): active/hovered marker → its axis label goes `#ff8a3d` + opacity 1, all others `#939aa6` + opacity 0.6. Idle extraction snapshots caught 2012/2020 labels mid-transition (orange @ 0.6) — ignore those.
- **Animation of panel text**: panel wrapper carries `motion-safe:animate-fade-in` (keyframes not extracted — components/animation agent).
- Non-ASCII glyphs in copy (verified code points): `–` U+2013 in "1665–2026"; `“` U+201C / `”` U+201D in 1665 and 1869 descriptions; `→` U+2192 in 2026 tagline and tooltip blurb; `·` U+00B7 in 2026 tooltip blurb; `~` is ASCII U+007E; every apostrophe is ASCII `'` U+0027 (including "Biology's").

---

### Verbatim text inventory

DOM order. `N` = marker index 0–9 (years 1665, 1859, 1869, 1953, 1977, 2001, 2012, 2020, 2024, 2026); marker wrapper = `r0.0.1.0.<3+N>`.

**Header (always)**
| path | string |
|---|---|
| `r0.0.0.0` h2 `#science-activity-title` (section `aria-labelledby`) | `Biology's legibility curve` |
| `r0.0.0.1` span | `1665–2026` |

**Chart furniture**
- SVG `r0.0.1.0.2.0.0` and both cell grids: `aria-hidden="true"`, no text (SVG has no `<title>`/`<text>`).
- Marker buttons `r0.0.1.0.<3+N>.<last>` (`type="button"`, `data-milestone`, `aria-pressed`). **`aria-label` (idle / not selected)** — verbatim:
  - `1665: Cells observed. Activate to travel to this moment.`
  - `1859: Natural selection. Activate to travel to this moment.`
  - `1869: DNA isolated. Activate to travel to this moment.`
  - `1953: Double helix. Activate to travel to this moment.`
  - `1977: DNA sequencing. Activate to travel to this moment.`
  - `2001: Human genome. Activate to travel to this moment.`
  - `2012: CRISPR editing. Activate to travel to this moment.`
  - `2020: Structure prediction. Activate to travel to this moment.`
  - `2024: Generative design. Activate to travel to this moment.`
  - `2026: Programmable biology. Activate to travel to this moment.`
  - **`aria-label` when that marker is selected (`aria-pressed="true"`)**: `<year>: <title>. Showing this moment; activate to return to present.` (measured for all 10, e.g. `1665: Cells observed. Showing this moment; activate to return to present.`)
- Axis labels `r0.0.1.1.0`–`.9` (wrapper `aria-hidden="true"`): `1665`, `1859`, `1869`, `1953`, `1977`, `2001`, `2012`, `2020`, `2024`, `2026`.

**Tooltip** (rendered inside marker wrapper for the active/hovered/selected marker only; `<span>` year · title, then blurb). Tooltip blurb equals the caption/panel *tagline* for every year **except 2026**:
| N | year | title | tooltip blurb |
|---|---|---|---|
| 0 | 1665 | Cells observed | Hooke names the living unit |
| 1 | 1859 | Natural selection | Darwin frames descent with modification |
| 2 | 1869 | DNA isolated | Miescher extracts nuclein |
| 3 | 1953 | Double helix | Watson & Crick resolve the structure |
| 4 | 1977 | DNA sequencing | Sanger learns to read the code |
| 5 | 2001 | Human genome | 3B base pairs, first draft |
| 6 | 2012 | CRISPR editing | Programmable molecular scissors |
| 7 | 2020 | Structure prediction | AlphaFold folds the proteome |
| 8 | 2024 | Generative design | Models write novel proteins |
| 9 | 2026 | Programmable biology | `1,000 candidates → ~2 hrs · $35`  ← **differs from caption/panel tagline** |

**Caption line (idle, panel closed)** `r0.0.2.0.0.0` (`ul > li`): year `span` · title `span` · tagline `span`. Text = year, title, and **tagline** from the table below (2026 tagline is `Prompt → drug candidate`, not the tooltip text; verified on hover and after Close).

**Selected-state detail panel** (`div[aria-live="polite"]` = `sel:r0.0.2.0`) — per milestone (read after clicking each marker):

| year (span) | title (h3) | tagline (p.mt-2) | description (p) | link text | link `href` |
|---|---|---|---|---|---|
| 1665 | Cells observed | Hooke names the living unit | Looking at cork through an early microscope, Robert Hooke saw a lattice of tiny chambers and called them “cells.” His Micrographia made the microscope an instrument of biology and gave life its basic unit. | Hooke, Micrographia (1665) | `https://www.gutenberg.org/ebooks/15491` |
| 1859 | Natural selection | Darwin frames descent with modification | Darwin's On the Origin of Species argued that species change across generations through natural selection: descent with modification, connecting every living thing to a common past. | Darwin, On the Origin of Species (1859) | `https://www.gutenberg.org/ebooks/1228` |
| 1869 | DNA isolated | Miescher extracts nuclein | Friedrich Miescher isolated a phosphorus-rich substance from cell nuclei and called it “nuclein,” the molecule we now call DNA. Its role in heredity took another 75 years to uncover. | Dahm, Developmental Biology (2005) | `https://pubmed.ncbi.nlm.nih.gov/15689351/` |
| 1953 | Double helix | Watson & Crick resolve the structure | Building on Rosalind Franklin's X-ray diffraction, Watson and Crick resolved DNA's double-helix structure, its two complementary strands showing how genetic information is stored and copied. | Watson & Crick, Nature (1953) | `https://www.nature.com/articles/171737a0` |
| 1977 | DNA sequencing | Sanger learns to read the code | Frederick Sanger's chain-termination method made it possible to read the exact order of bases in DNA, the foundation of every genome project since. | Sanger et al., PNAS (1977) | `https://www.pnas.org/doi/10.1073/pnas.74.12.5463` |
| 2001 | Human genome | 3B base pairs, first draft | The Human Genome Project and Celera published the first drafts of the ~3 billion base pairs of human DNA, making our species' code a shared, public resource. | Human Genome Sequencing Consortium, Nature (2001) | `https://www.nature.com/articles/35057062` |
| 2012 | CRISPR editing | Programmable molecular scissors | Doudna and Charpentier showed CRISPR-Cas9 could be programmed to cut DNA at a chosen sequence. Editing the genome became as simple as specifying a target, a Nobel-winning tool that reshaped biology. | Jinek et al., Science (2012) | `https://www.science.org/doi/10.1126/science.1225829` |
| 2020 | Structure prediction | AlphaFold folds the proteome | At CASP14, DeepMind's AlphaFold predicted protein structures from sequence with near-experimental accuracy, cracking a 50-year challenge. Structure, and so function, could now be inferred computationally at scale. | Jumper et al., Nature (2021) | `https://www.nature.com/articles/s41586-021-03819-2` |
| 2024 | Generative design | Models write novel proteins | Generative models began designing proteins that don't exist in nature: new binders, enzymes, and scaffolds written from a functional spec. The 2024 Nobel Prize in Chemistry recognized computational protein design. | Nobel Prize in Chemistry (2024) | `https://www.nobelprize.org/prizes/chemistry/2024/summary/` |
| 2026 | Programmable biology | Prompt → drug candidate | BIOS turns one prompt into a literature search, a binder design, and a plan to build it, compressing the path from question to drug candidate. A full run screens 1,000 candidates in about 2 hours for $35; a focused 100-candidate run takes 35 minutes and $8. | Designing Medicine, One Binder at a Time | `/blog/designing-medicine-one-binder-at-a-time` (internal; also `target="_blank"`) |

Panel structure (all 10): `div.grid` > [ left `div` > (`div.flex.flex-wrap.items-baseline.gap-x-3.gap-y-1` > year `span` + `h3`) + `p.mt-2`; right `div.max-w-4xl` > `p` + `a`; close `button` ]. Every link has `target="_blank" rel="noreferrer noopener"` (verified for 1665, 2024, 2026); the 10×10 arrow `svg` inside the link is `aria-hidden="true"` (path `M4 12L12 4M12 4H6M12 4V10`, `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`, `viewBox="0 0 16 16"`, gap `gap-1.5` = 6px after the text). Close button: `aria-label="Close moment"`, `type="button"`, contains a 14×14 `svg` `aria-hidden="true"` (an ×).

No `sr-only` text, no `title=` attributes, no `alt` attributes exist in this unit. No other visible or hidden strings.

---

## Flags for merge

**F1 — BLOCKING for layout/components: the clone's `phone:` variant is wrong for the source.** `clone/src/app/globals.css` defines `@custom-variant phone { @media (max-width: 799px) }` (and README says the same). The **live compiled CSS** defines all 31 `phone:*` utilities as `@media (min-width: 390px)` (checked via CSSOM at 1440px: every `.phone\:*` rule sits under `(min-width: 390px)`; `tablet:` = `(min-width: 800px)`). It is a mobile-first "≥390" step that `tablet:` then overrides. Typography consequence in this unit: `h2` has `max-w-[12rem] … phone:max-w-none` — on the source the 192px cap only exists below 390px; at 1440 `max-width` is computed **`none`** and the heading is one line (209.9px wide, 24.3px tall). With the clone's max-width:799 definition, `phone:max-w-none` would NOT apply at ≥800px, the h2 would be capped at 192px and wrap to two lines (48.6px) with `text-balance`. Same variant is used by `phone:mb-4`, `phone:py-16`, `phone:min-h-[152px]` (their `tablet:` counterparts mask it ≥800px, so only the h2 cap is affected typographically). Fix either globally (`--breakpoint-phone: 24.375rem` / `@custom-variant phone (@media (min-width:390px))`) or locally for this h2 (`max-w-none max-[389px]:max-w-[12rem]`). Whoever owns globals.css / other sections should re-check anything already built with `phone:`.

**F2 — Custom text utilities missing in the clone.** `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono` (exact CSS in the tokens section) and colors `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-green` (plus `--sci-*`, `--ml-*` vars) do not exist in `clone/src/app/globals.css` (grep confirmed). Either add `@utility` definitions verbatim (keep the `var(--tw-leading,…)`/`var(--tw-tracking,…)` indirection so `leading-*`/`tracking-*` still override) or replace with literal classes. Nearest existing tokens: `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `text-bios-green` = #8edc87 — identical values, different names. Colors agent should decide the mapping; the values in this fragment are computed truth.

**F3 — Heading weight vs stand-in font.** Source `h2` is `font-light` (300) but twkEverett has only 400/700 faces, so it renders the **400** face; the `h3` in the selected panel is a true 400. Space Grotesk has a real 300, so `font-heading font-light` will render visibly thinner than the source. Recommend `font-heading font-normal` (400) on this h2 (and h3) for visual parity — builder's call, but the *measured* rendered weight is regular.

**F4 — Selected/detail panel is a whole extra state the section brief did not mention** (unit brief only describes tooltip + one-line caption). It changes the section height (panel 101px tall @1440 for 1665; 161px @1024; 157px @768; 226px @390 vs the 48px `min-h-12` idle caption), swaps the caption `ul` for `div[aria-live=polite]`, and adds text/link/close-button content documented above. Layout/components agents must cover it; its markup and classes are in the inventory + `panel-<vw>.json` in the scratchpad.

**F5 — Idle text in the jsonl dumps is a moving snapshot.** Idle mode autoplays (`is-active` moves; hover previews). The dumps caught 2020 (1440), 1859 (1440 screenshot), 1869, 1977, 2001 at different times. Widths of the caption title/tagline spans and which axis label is orange in the jsonl are therefore arbitrary — use the per-year text table and the class strings, not the jsonl for those values. Axis-year labels 2012/2020 in the 1440 dump show a mid-transition color/opacity mix.

**F6 — Tooltip copy ≠ caption copy for 2026 only**: tooltip `1,000 candidates → ~2 hrs · $35`, caption/panel tagline `Prompt → drug candidate`. Data model needs a separate `tooltip` field (or `tooltip ?? tagline`).

**F7 — Unverified**: hover color of the panel close button (`hover:text-fg` class present; scripted hover didn't show the change); tooltip flip behaviour near edges (tooltip is `right-[-6px]` anchored on the active marker in the 2020 dump; `tipRect` positions were recorded per year but flipping is the layout/components agents' call); autoplay interval/order (not my dimension — Layout/Components should measure). 800–1023px widths not sampled (only 1440/1024/768/390; `tablet:` breakpoint is 800px so 800–1023 behaves like 1024 for type).
