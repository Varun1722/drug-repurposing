## Typography — Footer (API CTA `r0` + final CTA `r1` + site footer `r2`)

> Sources: `docs/qa/sections/footer/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `custom-css.css`, `docs/qa/styles.json`, `docs/qa/sections/_fonts.json`, plus one isolated Playwright probe (`scratchpad/footer-typography/probe.mjs`, `probe.json`) that re-read computed styles, rendered line breaks (per-character `Range` rects) and the platform font actually painted (CDP `CSS.getPlatformFontsForNode`) at all four viewports (`window.innerWidth` asserted). Paths are `r<root>.<child…>`; `r0` = `main > *:nth-child(11)`, `r1` = `:nth-child(12)`, `r2` = `<footer>`.
> The whole unit uses exactly **3 families, 1 display weight (300) and 1 text weight (400)**; there is no bold/medium text, no italics, no gradient text, no text-shadow, no underline anywhere.

### Type Scale (exact computed values, 1440px)

All rows: `font-style: normal`, `text-decoration-line: none`, `text-shadow: none`, `word-spacing: 0`, `font-kerning: auto`, `font-variant-numeric/feature/variation: normal`, `-webkit-font-smoothing: antialiased` (from `<html class="antialiased">`).

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **API H2** `r0.0.0.0` (`<h2>`) | Build with the BIOS API | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 | 46.4px (1.16) | normal (`tracking-normal` = `--tracking-normal: 0em`; computed `normal`) | none | rgb(201, 212, 228) `#c9d4e4` | **twkEverett** → paints `TWKEverett-Regular` (only the 400 face is loaded; weight 300 snaps to it, no synthetic) |
| **API lead paragraph** `r0.0.0.1.0` (`<p>`) | Run deep research, literature search, and… | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (1.72) | normal | none | rgb(147, 154, 166) `#939aa6` | **Geist** (`Geist-Regular`, variable 100–900) |
| **Eyebrow** `r0.0.0.1.1.0` (`<span>` — no classes; styles come from wrapper `r0.0.0.1.1`: `flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2`) | Developers → renders "DEVELOPERS" | *(inherited)* `font-mono text-label-mono uppercase text-fg-muted` | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | rgb(147, 154, 166) | **Red Hat Mono** (`RedHatMono-Regular`) |
| **Outline CTA label** `r0.0.0.1.1.1` (`<a href="/developers">`) | Read the skill → renders "READ THE SKILL" | `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4` | 11px | 400 | 14.3px | 1.54px | **uppercase — inherited from wrapper `r0.0.0.1.1`, NOT from the `<a>`'s own classes** | rgb(201, 212, 228) | Red Hat Mono |
| **Final-CTA H2** `r1.0.0.1.0` (`<h2>`, contains a `<br>`) | Bring medicines / to patients faster | `max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg` (inside `text-center` stage `r1.0.0`) | 40px | 300 | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) (`--cc-stage-fg` `#c9d4e4`) | twkEverett → `TWKEverett-Regular`; `text-align: center` |
| **Filled CTA label** `r1.0.0.1.1.0` (`<a href="https://chat.bio.xyz/">`) | Try BIOS | `inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]` | 11px | 400 | 14.3px | 1.54px | **none** (mixed case "Try BIOS" — this one is NOT uppercased; `text-label-mono` never sets a transform) | rgb(5, 6, 8) `#050608` (`--cc-stage-bg`) on bg rgb(201, 212, 228) | Red Hat Mono; computed `text-align: center` |
| **"by" pill label** `r2.0.0.0.0.1.0` (`<span>`) | by → renders "BY" | `font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg` | 11px | 400 | **11px (`leading-none` = 1)** | 1.54px | uppercase | `rgba(255, 255, 255, 0.6)` (computed `oklab(0.999994 0.0000455677 0.0000200868 / 0.6)`; `.text-white\/60` = `rgba(255,255,255,.6)`) | Red Hat Mono |
| **Footer column headings** `r2.0.0.1.0.0` ("Platform"), `r2.0.0.1.1.0` ("Ecosystem") (`<p>`) | Platform / Ecosystem → "PLATFORM" / "ECOSYSTEM" | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` | 11px | 400 | 14.3px | 1.54px (0.14em) | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| **Footer meta line** `r2.0.1.0` ("© 2026 BIO"), `r2.0.1.1` ("Berlin · Bengaluru" → "BERLIN · BENGALURU") (`<span>`) | © 2026 BIO / Berlin · Bengaluru | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` (identical to column headings) | 11px | 400 | 14.3px | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono (`©` U+00A9 and `·` U+00B7 both painted by Red Hat Mono — CDP-verified, no fallback face) |
| **Footer links (8)** `r2.0.0.1.0.1.{0..4}.0` (Vision, Blog, Atlas, Developers, Contact), `r2.0.0.1.1.1.{0..2}.0` (OpenLabs, BIOS Chat, OS Index) (`<a>`) | Vision, Blog, … | `inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` | **14px** | 400 | 23.1px (1.65) — box is `min-h-8` = 32px, text vertically centred | normal | none | rgb(147, 154, 166) → hover rgb(201, 212, 228) | Red Hat Mono (mixed case, no tracking) |

Non-text-owning but typographically relevant: the two logo SVGs (`r2.0.0.0.0.0.0` BIOS wordmark, `r2.0.0.0.0.1.1` "Bio" mark) are drawn paths, not font text — see Components/Layout.

Derived type-scale ratios (for a Tailwind port): `text-headline-1` = 30px×1.1 / −0.02em; `tablet:text-headline-1-lg` = 40px×1.1 / −0.02em; `text-body-lg` = 18px×1.65 (overridden here by `leading-[1.72]` → 30.96px); `text-body` = 14px×1.65 = 23.1px; `text-label-mono` = 11px×1.3 = 14.3px / 0.14em.

### Font Families

- **twkEverett** (`--font-display`; **applied by the element rule `h1, h2, h3 { font-family: var(--font-display) }`, not by a class** — the two H2s carry no `font-*` family utility): `r0.0.0.0` and `r1.0.0.1.0` only. Computed stack (verbatim): `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Loaded faces: `twkEverett 400` only (`TWKEverett_Regular…otf`); the 700 face is declared but never loaded. `document.fonts.check('300 40px twkEverett')` = `true`; CDP shows `TWKEverett-Regular` painted at `font-weight: 300`. → Clone: `font-heading` (Space Grotesk stand-in; keep `font-light`, as the existing Software/How-it-works headings do). `twkEverett Fallback` = `local(Arial)` with `size-adjust 109.91%`, `ascent-override 91.9%`, `descent-override 19.2%`.
- **Geist** (`font-sans`, `--font-sans`, inherited from `body`): only `r0.0.0.1.0` (API lead paragraph). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. `Geist Fallback` = `local(Arial)`, `size-adjust 104.76%`, `ascent-override 95.94%`, `descent-override 28.16%`.
- **Red Hat Mono** (`font-mono` → `--bios-font-mono`): every other text node — eyebrow, both CTA labels, "by", column headings, all 8 footer links, both meta lines. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Face is variable 300–700; only 400 is used. `Red Hat Mono Fallback` = `local(Arial)`, `size-adjust 134.59%`, `ascent-override 75.64%`, `descent-override 22.66%`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-optical-sizing`, `text-rendering`, `font-stretch`: all default (`normal` / `auto` / `100%`) on every text node — verified by probe. `-webkit-font-smoothing: antialiased` comes from `<html class="… h-full antialiased">` (the clone's `layout.tsx` already has `antialiased`).

### CSS Variables / tokens

Custom utilities this unit uses (site `@layer utilities`, read from the CSSOM; **not** in `custom-css.css`, **not** yet in `clone/src/app/globals.css`):

| Utility | Source rule (verbatim) | Resolved |
|---|---|---|
| `text-headline-1` | `font-size: 1.875rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 30px / 33px / −0.6px |
| `tablet:text-headline-1-lg` (`@media (min-width: 800px)`) | `font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 40px / 44px / −0.8px |
| `text-body-lg` | `font-size: 1.125rem; line-height: var(--tw-leading,1.65);` | 18px / 29.7px (here overridden to 30.96px) |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |

Tailwind-stock utilities with the measured rules: `.leading-[1.16] { --tw-leading:1.16; line-height:1.16 }`, `.leading-[1.72] { --tw-leading:1.72; line-height:1.72 }`, `.tracking-normal { --tw-tracking:var(--tracking-normal); letter-spacing:var(--tracking-normal) }` (`--tracking-normal: 0em`), `.tracking-[0.14em] { --tw-tracking:.14em; letter-spacing:.14em }`, `.font-light { font-weight: var(--font-weight-light) }` (300), `.leading-none` (1), `.text-balance`, `.text-pretty`, `.uppercase`, `.max-w-[48ch] { max-width: 48ch }`.

Keep the `var(--tw-leading, …)` / `var(--tw-tracking, …)` indirection when adding these to `globals.css` — `leading-[1.16]`/`leading-[1.72]`/`tracking-normal`/`leading-none` rely on it to override the utility's default (same note as `docs/specs/pipeline/typography.md`). Drop-in (identical to the shared block other units use):

```css
@utility text-headline-1    { font-size: 1.875rem;  line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;    line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-body-lg       { font-size: 1.125rem;  line-height: var(--tw-leading, 1.65); }
@utility text-body          { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }
@utility text-label-mono    { font-size: 0.6875rem; line-height: var(--tw-leading, 1.3);  letter-spacing: var(--tw-tracking, 0.14em); }
```
(`text-body-lg` is new relative to the other units' shared block — flag below.) If the builder prefers explicit px (as `Software.tsx` does), the equivalent literal classes are listed in "Responsive Type Changes".

Color / font tokens read by this unit's text (`:root`, dark-only): `--text-primary` `#c9d4e4` (`text-fg`), `--text-secondary` `#939aa6` (`text-fg-secondary`), `--text-muted` `#939aa6` (`text-fg-muted`), `--cc-stage-fg` `#c9d4e4`, `--cc-stage-bg` `#050608`, `--green` `#8edc87` (hover fill of the "by" pill), `--bg` `#050608` (`text-bg`), `--color-white` `#fff`, `--font-display`, `--font-sans`, `--bios-font-mono`. Clone equivalents: `text-fg` → `text-bios-fg`; `text-fg-secondary`/`text-fg-muted` → `text-bios-muted`; `text-bg` → `text-bios-ink`; `text-green` → `text-bios-green`; `--cc-stage-*` are not defined in the clone (define on the stage element, or use literals `#c9d4e4` / `#050608`). (Colors agent owns final token mapping.)

### Responsive Type Changes

The **only** width-driven type step in this unit is the `tablet:` (≥800px) switch on the two H2s. `phone:` (390) and `lg:` (1024) never change any font-size/line-height/letter-spacing; 1024 renders identically to 1440 for type, and 390 identically to 768. (Layout does change — see rows for boxes.) Values are computed px from `elements.<vw>.jsonl`.

| Element | 1440 | 1024 | 768 | 390 | Class causing it |
|---|---|---|---|---|---|
| API H2 `r0.0.0.0` (fs / lh / ls) | 40 / 46.4 / normal | 40 / 46.4 / normal | 30 / 34.8 / normal | 30 / 34.8 / normal | base `text-headline-1` (30px) → `tablet:text-headline-1-lg` (40px); `leading-[1.16] tracking-normal` at all widths. Explicit-px port: `text-[30px] tablet:text-[40px] leading-[1.16] tracking-normal` |
| API H2 box width / lines | 672 / 1 line (text 455px) | 464 / 1 line (455px) | 744 / 1 line (341.3px) | 366 / 1 line (341.3px) | grid cols (layout agent) |
| API lead `r0.0.0.1.0` (fs / lh / ls) | 18 / 30.96 / normal | 18 / 30.96 / normal | 18 / 30.96 / normal | 18 / 30.96 / normal | no responsive classes |
| API lead box width / height / lines | 572.8 / 92.9 / 3 | 464 / 123.8 / 4 | 572.8 / 92.9 / 3 | 366 / 154.8 / 5 | width = `min(column, 48ch = 572.832px)` |
| Eyebrow `r0.0.0.1.1.0` | 11 / 14.3 / 1.54 | same | same | same | — (wrapper only flips `flex-col`→`tablet:flex-row`) |
| "Read the skill" `r0.0.0.1.1.1` (type) | 11 / 14.3 / 1.54, uppercase | same | same | same | type never changes; **box** is `h-[50px] w-full` (768: 744×50, 390: 366×50, text centred by `justify-center`) below 800px and `tablet:h-11 tablet:w-auto tablet:px-4` (148×44) from 800px |
| Final-CTA H2 `r1.0.0.1.0` (fs / lh / ls) | 40 / 44 / −0.8 | 40 / 44 / −0.8 | 30 / 33 / −0.6 | 30 / 33 / −0.6 | `text-headline-1` → `tablet:text-headline-1-lg`. Explicit-px port: `text-[30px] leading-[33px] tracking-[-0.6px] tablet:text-[40px] tablet:leading-[44px] tablet:tracking-[-0.8px]` |
| Final-CTA H2 box / lines | 315.3×88, 2 lines ("Bring medicines" 300.3px / "to patients faster" 315.3px) | 315.3×88, same | 236.5×66 (225.2px / 236.5px) | 236.5×66, same | `<br>` forces the break at every width; `max-w-2xl` (672px) never binds |
| "Try BIOS" `r1.0.0.1.1.0` | 11 / 14.3 / 1.54, no transform | same | same | same | button 113.1×44 at every width (text 65.1px + `px-6`×2) |
| "by" `r2.0.0.0.0.1.0` | 11 / **11** / 1.54, uppercase | same | same | same | — |
| Column headings `r2.0.0.1.{0,1}.0` | 11 / 14.3 / 1.54 | same | same | same | box width changes (84 → 348 @768 → 159 @390) but type does not |
| Footer links ×8 | 14 / 23.1 / normal | same | same | same | box always 32px tall (`min-h-8`) |
| Meta lines `r2.0.1.{0,1}` | 11 / 14.3 / 1.54, uppercase | same | same | same | ≥1024: one row, `justify-between` (right line right-aligned at x=1277.5–1424 @1440); <1024: stacked `flex-col gap-2`, both left-aligned |

**Measured line breaks of the API lead paragraph** (from per-character rects; `text-wrap: pretty` in Chromium — reproduce with the same Geist metrics and it will break identically; line widths in px):
- 1440 (572.8 box): "Run deep research, literature search, and sandboxed data analysis" (540.9) / "over REST or MCP with a BIOS API key. The agent skill documents" (538) / "every endpoint, tool, and workflow." (285.3)
- 1024 (464 box): "Run deep research, literature search, and sandboxed" (429.4) / "data analysis over REST or MCP with a BIOS API" (394.1) / "key. The agent skill documents every endpoint, tool," (422.1) / "and workflow." (114.1)
- 768 (572.8 box): identical breaks to 1440.
- 390 (366 box): "Run deep research, literature search, and" (334.8) / "sandboxed data analysis over REST or" (311.5) / "MCP with a BIOS API key. The agent" (294.5) / "skill documents every endpoint, tool," (300.3) / "and workflow." (114.1)

### Text Treatments

- **`text-transform: uppercase`** on: eyebrow (`r0.0.0.1.1.0`), "Read the skill" (inherited from wrapper `r0.0.0.1.1` — the builder must keep `uppercase` on the wrapper `div`, or add it to the `<a>`), "by", both column headings, both meta lines. **NOT uppercase:** both H2s, "Try BIOS", and the 8 footer links. Source strings are mixed-case (`Developers`, `Read the skill`, `by`, `Platform`, `Ecosystem`, `Berlin · Bengaluru`); only CSS uppercases them, so `innerText`/`content.txt` shows `DEVELOPERS`, `READ THE SKILL`, `BY`, `PLATFORM`, `ECOSYSTEM`, `BERLIN · BENGALURU`.
- **Letter-spaced micro-labels:** every 11px Red Hat Mono node has +1.54px (0.14em) tracking — including the *non-uppercase* "Try BIOS" (so it reads "T r y  B I O S"-wide). The 14px footer links have **no** tracking (`normal`). Both H2s: r0 `normal`, r1 −0.8px/−0.6px.
- **`text-wrap`:** `balance` on API H2 (`r0.0.0.0`; no visible effect — single line at all four widths); `pretty` on the API lead (`r0.0.0.1.0`; affects breaks above). Everything else `wrap`.
- **`max-width` in ch:** API lead `max-w-[48ch]` = **572.832px** at 18px Geist (1ch = 11.934px). Binds at 1440 and 768 (column ≥ 572.8); at 1024 (464) and 390 (366) the column is narrower so the box equals the column. Final-CTA H2 `max-w-2xl` = 672px (never binding; content is 315.3px at ≥800, 236.5px below).
- **Explicit line break:** final-CTA H2 markup is `Bring medicines<br>to patients faster` (no space, no `sr-only` duplicate). `textContent` = `Bring medicinesto patients faster`; `innerText` = `Bring medicines\nto patients faster`. Keep the literal `<br />` in JSX. It is `text-align: center` (parent `text-center`, `items-center`).
- **No** gradient text (`-webkit-text-fill-color` equals `color` on every node; `background-clip` is `border-box`), **no** text-shadow, **no** truncation/line-clamp/ellipsis (`white-space: normal`, `overflow-wrap: normal`, `hyphens: manual`), **no** blinking cursor, **no** text underline (links: `text-decoration-line: none` at rest and on hover), **no** `font-variant-numeric` (the "2026" in the meta line is just mono digits).
- **Hover / focus typography (color only; no size/weight/tracking/decoration change):**
  - "Read the skill" `r0.0.0.1.1.1`: color rgb(201, 212, 228) → rgb(0, 0, 0); background rgba(0,0,0,0) → rgb(255,255,255); border → rgb(255,255,255); `transition-colors` (0.15s cubic-bezier(0.4, 0, 0.2, 1)).
  - Footer links (8): color rgb(147, 154, 166) → rgb(201, 212, 228) (`hover:text-fg`); 0.15s cubic-bezier(0.4, 0, 0.2, 1); no underline (probe re-confirmed on `/blog`).
  - "by" pill `r2.0.0.0.0.1`: label color rgba(255,255,255,0.6) → rgb(5, 6, 8) (`group-hover:text-bg`) while the pill fill goes to rgb(142, 220, 135) and the "Bio" svg to rgb(5, 6, 8).
  - "Try BIOS": text color unchanged (rgb(5, 6, 8)); only `filter: brightness(1.08)` on the whole button, `transition-[filter]` 0.15s.
  - Logo link `r2.0.0.0.0.0`: no computed change. `focus-visible` on all of the above is a `ring-2 ring-white ring-offset-2` box ring only (no text change).
  - `@keyframes`/animations affecting text: none (`anims.json` is empty). The final-CTA canvas/SVG animate but carry no text.

### Verbatim text inventory

DOM order (`dom.html`). "Visible" = as rendered (after `uppercase`); "Source" = the literal string in the DOM.

| # | Path | Source string | Rendered / notes |
|---|---|---|---|
| 1 | `r0` `<section aria-label>` | `Build with the BIOS API` | aria-label only (not visible) |
| 2 | `r0.0.0.0` `<h2>` | `Build with the BIOS API` | as-is |
| 3 | `r0.0.0.1.0` `<p>` | `Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.` | as-is |
| 4 | `r0.0.0.1.1.0` `<span>` | `Developers` | "DEVELOPERS" |
| 5 | `r0.0.0.1.1.1` `<a href="/developers">` | `Read the skill` | "READ THE SKILL" |
| 6 | `r1` `<section aria-label>` | `Get started` | aria-label only |
| 7 | `r1.0.0.0.0` (pentagon SVG wrapper) | *(none)* | `aria-hidden="true"`; svg `r1.0.0.0.0.0` has no `<title>`, `<text>` or `<desc>` |
| 8 | `r1.0.0.0.1` `<canvas data-animation-canvas="closing-cta">` | *(none)* | `aria-hidden="true"`, no fallback text |
| 9 | `r1.0.0.1.0` `<h2>` | `Bring medicines` `<br>` `to patients faster` | two lines, as-is |
| 10 | `r1.0.0.1.1.0` `<a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer">` | `Try BIOS` | as-is (not uppercased) |
| 11 | `r2.0.0.0.0.0` `<a href="/" aria-label>` | *(icon only)* | aria-label `BIOS home`; inner `<svg role="img" aria-label="BIOS" viewBox="0 0 74.9841 16">` (`r2.0.0.0.0.0.0`) |
| 12 | `r2.0.0.0.0.1` `<a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label>` | `by` + svg | aria-label `by Bio`; span text `by` (`r2.0.0.0.0.1.0`) renders "BY"; inner `<svg role="img" aria-label="Bio" viewBox="0 0 140 40">` (`r2.0.0.0.0.1.1`) |
| 13 | `r2.0.0.1.0` `<nav aria-label>` | `Platform` | aria-label `Platform` |
| 14 | `r2.0.0.1.0.0` `<p>` | `Platform` | "PLATFORM" |
| 15 | `r2.0.0.1.0.1.0.0` `<a href="https://ai.bio.xyz/blog/introducing-bios">` | `Vision` | same tab, absolute URL (no `target`/`rel`) |
| 16 | `r2.0.0.1.0.1.1.0` `<a href="/blog">` | `Blog` | — |
| 17 | `r2.0.0.1.0.1.2.0` `<a href="/agent-harness-atlas">` | `Atlas` | — |
| 18 | `r2.0.0.1.0.1.3.0` `<a href="/developers">` | `Developers` | — |
| 19 | `r2.0.0.1.0.1.4.0` `<a href="/contact">` | `Contact` | — |
| 20 | `r2.0.0.1.1` `<nav aria-label>` | `Ecosystem` | aria-label `Ecosystem` |
| 21 | `r2.0.0.1.1.0` `<p>` | `Ecosystem` | "ECOSYSTEM" |
| 22 | `r2.0.0.1.1.1.0.0` `<a href="https://openlabs.bio.xyz" target="_blank" rel="noreferrer">` | `OpenLabs` | — |
| 23 | `r2.0.0.1.1.1.1.0` `<a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer">` | `BIOS Chat` | — |
| 24 | `r2.0.0.1.1.1.2.0` `<a href="https://index.bio.xyz" target="_blank" rel="noreferrer">` | `OS Index` | destination `https://index.bio.xyz` |
| 25 | `r2.0.1.0` `<span>` | `© 2026 BIO` | "© 2026 BIO" |
| 26 | `r2.0.1.1` `<span>` | `Berlin · Bengaluru` (U+00B7 middle dot, single spaces) | "BERLIN · BENGALURU" |

Notes: no `sr-only` text, no `alt`s, no `title` attributes and no tooltips exist in this unit (grep of `dom.html`). The `content.txt` line `BY` preceding `PLATFORM` is the uppercased "by" pill label, not extra copy. Order in `dom.html` puts the logo + "by" pill (row 11–12) before the two `<nav>`s; visually the logo cluster is on the left and the nav columns on the right at ≥1024.

## Flags for merge

1. **Missing shared utility `text-body-lg`.** The other units' drop-in block defines `text-headline-1`, `text-headline-1-lg`, `text-body`, `text-label-mono` but not `text-body-lg` (18px, `line-height: var(--tw-leading,1.65)`), which the API lead paragraph needs (the `leading-[1.72]` override then gives 30.96px). None of these utilities exist in `clone/src/app/globals.css` yet — whoever merges must add them once (block above), or the builder uses explicit px.
2. **`uppercase` on "Read the skill" is inherited** from its wrapper `div` (`r0.0.0.1.1`), not from the link's classes; "Try BIOS" is deliberately *not* uppercase even though it shares `font-mono text-label-mono`. Components/Layout agents: keep the wrapper classes on the API-CTA row.
3. **Heading font-family comes from the `h1,h2,h3` element rule**, not a class. In the clone that means adding `font-heading` to both H2s. twkEverett only ships weight 400 (Regular) and the site renders it at `font-weight: 300` without synthesis, so it looks like Regular; Space Grotesk 300 (`font-light`) will look slightly lighter than the source — same trade-off already accepted in the Software / How-it-works headings. Consider `font-normal` if visual weight parity matters more than class parity (decision for the merger; not verified visually).
4. **API H2 vs final-CTA H2 differ in leading/tracking:** `r0` overrides to `leading-[1.16] tracking-normal` (46.4px / 0), `r1` uses the utility defaults (44px / −0.8px). At 768/390 they are 34.8px/0 and 33px/−0.6px respectively. `r0` H2 markup is byte-identical to the Software section's H2 classes (`Software.tsx` already ports them).
5. **CSS variables used by text classes (`--cc-stage-fg`, `--cc-stage-bg`, `--text-*`) are not defined in the clone.** `text-[var(--cc-stage-fg)]` / `bg-[var(--cc-stage-fg)]` / `text-[var(--cc-stage-bg)]` resolve to `#c9d4e4` / `#050608`; `.cc-stage` also sets `color: var(--cc-stage-fg); background: var(--cc-stage-bg); transition: background-color .3s, color .3s` (`custom-css.css`). The site's `[data-theme="light"]` variants in that file are unreachable (site is permanently `data-theme="dark"`).
6. **`Vision` link href is absolute** (`https://ai.bio.xyz/blog/introducing-bios`, same tab, no `rel`) while the sibling internal links are relative; keep verbatim (build-time route mapping may rewrite it to the same URL).
7. `text-wrap: pretty` line breaks were measured in headless Chromium; if the clone's Geist (next/font) subset or engine differs, breaks could differ by a word — compare against the four break lists above.
8. Nothing here required guessing; no `[UNVERIFIED]` values. Hover of "Read the skill" comes from `hover.json` (not re-driven); footer link hover re-confirmed live.
