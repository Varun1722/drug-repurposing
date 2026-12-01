## Typography — Blog

> Unit: `#blog` (`<section id="blog" class="blog-theme px-3 tablet:px-8 lg:px-4 py-16 phone:py-20 tablet:py-45">`), y=7396–8386 @1440 (h=990).
> Data sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl`, `custom-css.css`, `hover.json`, `dom.html`, `content.txt`, the four `shot-*-r0.png`, `docs/qa/styles.json`, `docs/qa/sections/_fonts.json`, plus isolated headless-Chromium (Playwright, Chrome 153) probes in `scratchpad/blog-typography/` (`probe.mjs`, `lines.mjs`, `base.mjs`, `plat.mjs`, `sg.mjs`): live `getComputedStyle`, per-character line-break capture, CDP `CSS.getPlatformFontsForNode`, hover diffs, compiled-stylesheet rule dump. `window.innerWidth` asserted at every viewport.
> All paths are `r0.…` element paths from the jsonl files. Text in this unit is small: 1 h2, 1 lede `<p>`, 2 cards (h3 + tag `<p>` + excerpt `<p>` each), 1 footer link with an arrow span.

### Type Scale (exact computed values, 1440px)

Colour tokens resolve through `.blog-theme`/`:root` variables (`--text-primary`=`#c9d4e4`, `--text-secondary`=`--text-muted`=`#939aa6`, `--green`=`#8edc87`). `blog-theme` changes nothing in the (only, dark) theme; see "CSS Variables / tokens".

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Section heading `h2` (`r0.0.0.0`) | Research notes and logs. | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px (30px <800px) | 300 (renders the **Regular 400** face, see Font Families) | 46.4px (= 1.16 x 40; 34.8px at 30px) | normal (0) | none | `rgb(201, 212, 228)` | `twkEverett` (resolved face: TWK Everett Regular). Set by global `h1,h2,h3{font-family:var(--font-display)}`, not by a class |
| Lede `p` (`r0.0.0.1.0`) | Papers, lab notebooks, features we shipped… | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (= 1.72 x 18) | normal | none | `rgb(147, 154, 166)` | `Geist` (Geist-Regular) |
| Card title `h3` x2 (`r0.0.1.0.0.1.0`, `r0.0.1.0.1.1.0`) | Designing Medicine, One Binder at a Time / Introducing BIOS | `line-clamp-2 text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3` | 18px | 300 (renders Everett Regular 400) | 24.3px (= 1.35 x 18) | normal | none | `rgb(201, 212, 228)`; on card hover `rgb(142, 220, 135)` | `twkEverett` (global heading rule, no class) |
| Category tag `p` x2 (`r0.0.1.0.0.1.1`, `r0.0.1.0.1.1.1`) | announcement (DOM is lowercase; renders ANNOUNCEMENT) | `mt-2 font-mono text-label-mono uppercase text-fg-muted` | 11px | 400 | 14.3px (= 1.3 x 11) | 1.54px (= .14em x 11) | `uppercase` | `rgb(147, 154, 166)` | `Red Hat Mono` (RedHatMono-Regular) |
| Excerpt `p` x2 (`r0.0.1.0.0.1.2`, `r0.0.1.0.1.1.2`) | Announcing a pipeline that designs a… / Today we're launching BIOS, a… | `mt-4 hidden text-body text-fg-secondary tablet:line-clamp-2 tablet:block` | 14px | 400 | 23.1px (= 1.65 x 14) | normal | none | `rgb(147, 154, 166)` | `Geist` (Geist-Regular) |
| Footer link `a` (`r0.0.2.0`) | Blog → | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | `Geist` for "Blog " (5 glyphs) |
| Link arrow `span` (`r0.0.2.0.0`, `aria-hidden="true"`, no class) | → (U+2192) | (none; inherits from `a`) | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | Geist stack, but the glyph is **not in Geist's latin subset** so it renders in `Geist Fallback` = Arial (ArialMT, 1 glyph, box 14.7 x 18px at 1440) |

Decoration on the footer link (computed, `r0.0.2.0`): `text-decoration-line: underline; text-decoration-style: solid; text-decoration-thickness: auto; text-underline-offset: 4px; text-decoration-color: color-mix(in oklab, #939aa6 50%, transparent)` (computed as `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` = `rgba(147, 154, 166, 0.5)`). The underline is drawn continuously under the arrow span too (propagated decoration; the span's own computed `text-decoration-line` is `none`).

Text alignment on every element: `text-align: start` (left in LTR). `-webkit-text-fill-color` equals `color` everywhere (no gradient/stroke).

**Height cross-check (1440, card 1):** card body = 20 (`p-5`) + h3 24.3 + 8 (`mt-2`) + tag 14.3 + 16 (`mt-4`) + excerpt 92.375 (4 x 23.1) + 20 = 194.97 = measured `r0.0.1.0.0.1` h 194.969. Cards 456 x 480.72.

### Font Families

- **twkEverett** (project `font-heading` = Space Grotesk stand-in): section `h2` and both card `h3`. It comes from the **global unlayered rule `h1, h2, h3 { font-family: var(--font-display) }`** (found via `base.mjs`); none of these headings carries a font-family class in the source. **The clone must add `font-heading` to the h2 and both h3s explicitly** (Tailwind preflight only gives `h1..h6 { font-size: inherit; font-weight: inherit }`). Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. CDP `getPlatformFontsForNode` confirms the h2/h3 glyphs are drawn by `TWKEverett-Regular` (custom font, 24 glyphs / 16 glyphs), not the fallback.
- **Geist** (`font-sans`, body default): lede, both excerpts, "Blog" link text. Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. CDP: `Geist-Regular`, variable face (weight range 100–900), used at 400 only here.
- **Red Hat Mono** (`font-mono`): only the two category tags. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. CDP: `RedHatMono-Regular` (face range 300–700; used at 400).
- **Arial via `Geist Fallback`**: the `→` glyph only. `Geist Fallback` = `@font-face { src: local("Arial"); ascent-override: 95.94%; descent-override: 28.16%; line-gap-override: 0%; size-adjust: 104.76% }`. Geist's primary woff2 `unicode-range` includes `U+2191, U+2193` but not `U+2192`, so the arrow falls through. Measured arrow advance 14.7px = 14px x 1.0476 x 1.0em. The clone uses `next/font` Geist (latin subset) and should fall through the same way; if the arrow looks different, hard-set it rather than change Geist.
- Other fallback faces (for reference): `twkEverett Fallback` = Arial, `ascent-override: 91.9%; descent-override: 19.2%; line-gap-override: 0%; size-adjust: 109.91%`; `Red Hat Mono Fallback` = Arial, `ascent-override: 75.64%; descent-override: 22.66%; size-adjust: 134.59%`.
- **TWK Everett has only two faces: 400 (`TWKEverett_Regular…otf`) and 700 (`TWKEverett_Bold…otf`)** (`_fonts.json`). The headings ask for `font-weight: 300`; there is no 300 face, so the browser picks Regular 400 (no synthesis: `font-synthesis: weight style small-caps` only synthesises bold when a heavier weight is requested). Measured with canvas: `"Research notes and logs."` at 40px = **484.88px at weight 300 and at 400 (identical)**, 507.36 at 700, 451.36 in Geist, 498.52 in `twkEverett Fallback`; the live h2 text range measures 484.89px. So the source visually shows Everett Regular; `font-light` is nominal only.
- **Space Grotesk stand-in check** (`sg.mjs`, Google Fonts variable 300–700): `"Research notes and logs."` at 40px = 485.8px (300 and 400 within 0.1px), at 30px = 364.3px; `"Designing Medicine, One Binder at a Time"` at 18px = 356.1px (300) / 356.8px (400); `"Introducing BIOS"` at 18px = 145.0px. These reproduce every source wrap decision (h2 wraps only at 1024 because 485.8 > 464px column; the long h3 fits at 1440 (414px) and 768 (710px), wraps to 2 lines at 1024 (275.33px) and 390 (332px)). Space Grotesk 300 is a genuinely lighter cut than Everett Regular; see Flags.
- **Font features:** none. `font-feature-settings: normal`, `font-variation-settings: normal`, `font-variant-numeric: normal`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `hyphens: manual`, `word-spacing: normal`, `text-indent: 0`. `<html>` has class `antialiased` → `-webkit-font-smoothing: antialiased` (+ `-moz-osx-font-smoothing: grayscale`); the clone's `layout.tsx` already applies `antialiased`.

### CSS Variables / tokens

**The type utilities here are hand-authored (not Tailwind theme scales and not in `styles.json`'s `--text-*`)**. Exact compiled rules (`@layer utilities`, dumped from the live stylesheet in `probe.mjs`; rem at 16px root):

| Utility | Resolved CSS |
|---|---|
| `text-headline-1` | `font-size: 1.875rem (30px); line-height: var(--tw-leading, 1.1); letter-spacing: var(--tw-tracking, -.02em)` |
| `tablet:text-headline-1` | same as above inside `@media (min-width: 800px)` |
| `tablet:text-headline-1-lg` | `@media (min-width: 800px) { font-size: 2.5rem (40px); line-height: var(--tw-leading, 1.1); letter-spacing: var(--tw-tracking, -.02em) }` (the un-prefixed `.text-headline-1-lg` is not emitted in this build) |
| `text-headline-3` and `tablet:text-headline-3` | `font-size: 1.125rem (18px); line-height: var(--tw-leading, 1.35)` (no letter-spacing) |
| `text-body-lg` | `font-size: 1.125rem (18px); line-height: var(--tw-leading, 1.65)` |
| `text-body` | `font-size: 0.875rem (14px); line-height: var(--tw-leading, 1.65)` |
| `text-label-mono` | `font-size: 0.6875rem (11px); line-height: var(--tw-leading, 1.3); letter-spacing: var(--tw-tracking, .14em)` |
| `leading-[1.16]` | `--tw-leading: 1.16; line-height: 1.16` (overrides the 1.1 default via the `--tw-leading` var: 40px -> 46.4px, 30px -> 34.8px) |
| `leading-[1.72]` | `--tw-leading: 1.72; line-height: 1.72` (18px -> 30.96px, overrides body-lg's 1.65) |
| `tracking-normal` | `--tw-tracking: var(--tracking-normal); letter-spacing: var(--tracking-normal)`, `--tracking-normal: 0em`. This **cancels the -0.02em (-0.8px / -0.6px) that `text-headline-1*` would otherwise apply** — the blog h2 has letter-spacing 0, unlike the how-it-works h2 (-0.8px) |
| `font-light` | `font-weight: var(--font-weight-light)` = 300 |
| `text-balance` / `text-pretty` | `text-wrap: balance` / `text-wrap: pretty` |
| `max-w-[48ch]` | `max-width: 48ch` = 572.832px at 18px Geist (1ch = 11.934px) |
| `uppercase` | `text-transform: uppercase` |
| `underline-offset-4` | `text-underline-offset: 4px` |
| `decoration-fg-muted/50` | `text-decoration-color: color-mix(in oklab, var(--text-muted) 50%, transparent)` |
| `hover:decoration-fg-secondary` | `text-decoration-color: var(--text-secondary)` (inside `@media (hover: hover)`) |
| `hover:text-fg-secondary` | `color: var(--text-secondary)` (inside `@media (hover: hover)`) |
| `group-hover:text-green` | `color: var(--green)` (`:is(:where(.group):hover *)`, inside `@media (hover: hover)`) |
| `text-fg` / `text-fg-secondary` / `text-fg-muted` | `color: var(--text-primary)` / `var(--text-secondary)` / `var(--text-muted)` |
| `font-mono` | `font-family: var(--bios-font-mono)` |
| `line-clamp-2`, `tablet:line-clamp-2` | `-webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden` |
| `transition-colors` (Tailwind default) | `transition-property: color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to; duration 0.15s; timing cubic-bezier(0.4, 0, 0.2, 1)` |

Font variables: `--bios-font-sans` = `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` = `--font-display` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--font-twk-everett` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif` (defined, not used by this unit); `--font-weight-light: 300`; `--default-font-family` = the sans stack. Base: `body { background: var(--bg); color: var(--text-primary); font-family: var(--font-sans) }`.

`.blog-theme` scope (`custom-css.css`) — colour only, **no typography rules**:
- Base (dark, the only theme the site runs; `<html data-theme="dark">`): `.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink) }`. Resolved on `#blog`: `--bg #050608`, `--text-primary #c9d4e4`, `--text-secondary #939aa6`, `--text-muted #939aa6`, `--green #8edc87`, `--pl-border #c9d4e41f`, `--border-strong #c9d4e42e`, `--blog-card #050608`, `--blog-cover #050608`, `--blog-pill-bg #c9d4e4`, `--blog-pill-fg #050608`.
- `[data-theme="light"] .blog-theme` would remap `--text-primary #1a1812`, `--text-secondary #57544c`, `--text-muted #87837a`, `--green #1f9e12`, `--bg #f3f1ea`, `--blog-card #fbfaf5`, `--blog-cover #ece9df`, etc. Not reachable in the source (`data-theme` is `dark`; `docs/qa/sections/README.md` says there is no toggle), so **do not implement it**.
- `--blog-pill-bg`/`--blog-pill-fg` (and `bg-[var(--blog-pill-bg)]`, `text-[var(--blog-pill-fg)]`, `--blog-cover-muted`) are compiled utilities but **unused** by the current DOM: the category "tag" is plain mono text, not a pill.

### Responsive Type Changes

Only one type breakpoint matters, `tablet:` = `min-width: 800px`. There is no `phone:` or `lg:` type step on any element here. 1024 behaves like 1440 (both >= 800), 768 like 390 (both < 800).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| h2 `r0.0.0.0` | 40px / 300 / 46.4px / ls normal; 1 line, box 672 x 46.39 | 40px / 300 / 46.4px / normal; **2 lines** (`text-balance`), box 464 x 92.78 | 30px / 300 / 34.8px / normal; 1 line, box 744 x 34.8 | 30px / 300 / 34.8px / normal; 1 line, box 366 x 34.8 (text 364px wide; nearly full) |
| Cause | `tablet:text-headline-1-lg` (40px) + `leading-[1.16]` + `tracking-normal` | same | base `text-headline-1` (30px) + same overrides | same as 768 |
| lede `r0.0.0.1.0` | 18px / 400 / 30.96px; box 572.83 x 61.91 (2 lines) | 18px / 30.96px; box 464 x 61.91 (2 lines) | 18px / 30.96px; box 572.83 x 61.91 (2 lines) | 18px / 30.96px; box 366 x 61.91 (2 lines) |
| Cause | `text-body-lg leading-[1.72]`; never changes. `max-w-[48ch]` (572.83px) caps it at 1440/768; column is narrower than the cap at 1024 (464) and 390 (366) | | | |
| h3 `r0.0.1.0.*.1.0` | 18px / 300 / 24.3px / normal; card A 1 line, box 414 x 24.3 | 18px / 24.3px; card A **2 lines** (48.59), card B 1 line; box 275.33 wide | 18px / 24.3px; 1 line each, box 710 wide | 18px / 24.3px; card A **2 lines** (48.59), card B 1 line; box 332 wide |
| Cause | `text-headline-3` and `tablet:text-headline-3` are the same value; nothing changes with width, only the column width does | | | |
| tag `p` | 11px / 400 / 14.3px / 1.54px / uppercase | identical | identical | identical |
| excerpt `p` | 14px / 400 / 23.1px, **4 lines** (92.375px) in both cards, box 414 wide | 14px / 23.1px, card A **6 lines** (138.56px), card B **5 lines** (115.47px); box 275.33 wide | `display: none` | `display: none` |
| Cause | `hidden` -> `tablet:block` at >= 800px | | `hidden` below 800px | |
| "Blog" link | 14px / 400 / 23.1px, box 47.41 x 23.09, right-aligned | identical | identical | identical |

**Measured wrap map (per-character line-break capture; a trailing space belongs to the line before the break).** Reproduce these breaks; a Space Grotesk h2/h3 preserves them (see Font Families).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| h2 | `Research notes and logs.` | `Research` / `notes and logs.` | `Research notes and logs.` | `Research notes and logs.` |
| lede | `Papers, lab notebooks, features we shipped, and the things that` / `didn't work.` | `Papers, lab notebooks, features we shipped, and the` / `things that didn't work.` | `Papers, lab notebooks, features we shipped, and the things that` / `didn't work.` | `Papers, lab notebooks, features we shipped,` / `and the things that didn't work.` |
| h3 A | 1 line | `Designing Medicine, One` / `Binder at a Time` | 1 line | `Designing Medicine, One Binder at a` / `Time` |
| h3 B | 1 line | 1 line | 1 line | 1 line |
| excerpt A | `Announcing a pipeline that designs a therapeutic peptide binder` / `in under an hour for under $7, and the autonomous robotic lab` / `that synthesizes and validates those designs, closing the loop` / `between idea and experiment.` | `Announcing a pipeline that designs a` / `therapeutic peptide binder in under an` / `hour for under $7, and the autonomous` / `robotic lab that synthesizes and validates` / `those designs, closing the loop between` / `idea and experiment.` | hidden | hidden |
| excerpt B | `Today we're launching BIOS, a powerful AI Scientist. BIOS` / `coordinates specialized subagents for literature search and data` / `analysis, planning and executing multi-step research workflows` / `while you steer.` | `Today we're launching BIOS, a powerful AI` / `Scientist. BIOS coordinates specialized` / `subagents for literature search and data` / `analysis, planning and executing multi-` / `step research workflows while you steer.` | hidden | hidden |

The 1024 excerpt B break `multi-` / `step` is the browser breaking at the hyphen in "multi-step" (`hyphens: manual`, no `&shy;`); it happens naturally at that width in Geist.

### Text Treatments

- **text-transform:** only the category tag: `uppercase` on lowercase DOM text `announcement` (renders `ANNOUNCEMENT`; `innerText` returns `ANNOUNCEMENT`, `textContent` returns `announcement`). Letter-spacing 1.54px (.14em) applies on top. Everything else `none`.
- **text-wrap:** h2 `balance` (only visible at 1024 where it yields `Research` / `notes and logs.` instead of a greedy `Research notes and` / `logs.`); lede `pretty`; everything else default `wrap`; footer link `nowrap` (`whitespace-nowrap`).
- **max-width in ch:** lede `max-w-[48ch]` = 572.832px (Geist 18px). Only relevant at >= 768 up to 1440 where the column is wider than that.
- **Line clamp — important, measured, and different from what the classes suggest:**
  - Card **titles** (`line-clamp-2`): effective (`-webkit-line-clamp: 2`, `overflow: hidden`, Chrome reports `display: flow-root`). No title in the data ever needs more than 2 lines (worst case: 2 lines at 1024 and 390), so **no ellipsis is ever rendered**.
  - Card **excerpts** (`tablet:line-clamp-2 tablet:block`): **NOT clamped.** In the compiled CSS `tablet:block` (`display:block`) comes after `tablet:line-clamp-2` (`display:-webkit-box`) and wins, and `-webkit-line-clamp` only works with `-webkit-box`/`flow-root`. Proof: computed `display: block` with `-webkit-line-clamp: 2`, and the boxes are 92.375px (4 lines) at 1440 and 138.56/115.47px (6/5 lines) at 1024; a control element with the same text at `display:block` also measures 92.375px, whereas `display:-webkit-box` would give 46.19px (2 lines). `overflow: hidden` stays but has no effect.
  - **The `…` in the unit brief is not in the DOM or the render.** `dom.html`, `content.txt`, and screenshots at 1440/1024 all show the full excerpts ending "…closing the loop between idea and experiment." / "…while you steer." with no ellipsis. The clone must render the full text unclamped (4 lines at 1440, 6/5 at 1024). If the clone's Tailwind orders `line-clamp-2` after `block`, it *would* clamp; verify the excerpt is 92.4px tall at 1440, and if not, drop `tablet:line-clamp-2`.
- **Text decoration:** only the footer link (underline, offset 4px, colour at 50% opacity, thickness auto). No gradient text, `background-clip: text`, `text-shadow`, `-webkit-text-stroke`, blinking cursor, tabular numerals, drop caps, or `::first-line`/`::first-letter`/`::before`/`::after` generated content on any text element (checked).
- **Hover typography** (`(hover: hover)` only, all `transition: 0.15s cubic-bezier(0.4, 0, 0.2, 1)` on colour properties):
  - Card `a` hover: h3 `color` `rgb(201, 212, 228)` -> `rgb(142, 220, 135)` (`group-hover:text-green`, `transition-colors` on the h3). Card border `rgba(201, 212, 228, 0.12)` -> `rgba(201, 212, 228, 0.18)` (`hover:border-border-strong`). Tag, excerpt: no change (confirmed). Weight/size/letter-spacing never change. (Image zoom `group-hover:scale-[1.03]`, 500ms, is the layout/components agent's.)
  - "Blog →" hover (`hover.json` says "no visible computed-style change" because it does not diff decoration colour; measured with Playwright): `color` stays `rgb(147, 154, 166)` (`--text-secondary` equals `--text-muted`); **`text-decoration-color` goes from `rgba(147, 154, 166, 0.5)` to `rgb(147, 154, 166)`** (opaque). 0.15s cubic-bezier(0.4, 0, 0.2, 1).
- **Reveal-on-scroll:** no animation on any text (`anims.json`: no running animations, no keyframes); text is fully opaque (`opacity: 1`) at rest.

### Verbatim text inventory

DOM order. No `sr-only` text, no `aria-label`, no `title`, no tooltips in this unit. Both `<img>` have `alt=""` (decorative; images are the layout/components agent's). Apostrophes are straight `'` (U+0027). `<html lang="en">`.

| # | Path | Element | Text (verbatim) | Notes |
|---|---|---|---|---|
| 1 | `r0.0.0.0` | `h2` | `Research notes and logs.` | |
| 2 | `r0.0.0.1.0` | `p` | `Papers, lab notebooks, features we shipped, and the things that didn't work.` | |
| 3 | `r0.0.1.0.0` | `a` card 1 | (no own text) | `href="/blog/designing-medicine-one-binder-at-a-time"`; no aria-label, accessible name from its contents |
| 3a | `r0.0.1.0.0.0.0` | `img` | (alt) `` (empty) | `alt=""` |
| 3b | `r0.0.1.0.0.1.0` | `h3` | `Designing Medicine, One Binder at a Time` | |
| 3c | `r0.0.1.0.0.1.1` | `p` (tag) | `announcement` | DOM lowercase; CSS `uppercase` renders `ANNOUNCEMENT` |
| 3d | `r0.0.1.0.0.1.2` | `p` (excerpt) | `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.` | full text, unclamped; `hidden` below 800px |
| 4 | `r0.0.1.0.1` | `a` card 2 | (no own text) | `href="/blog/introducing-bios"` |
| 4a | `r0.0.1.0.1.0.0` | `img` | (alt) `` (empty) | `alt=""` |
| 4b | `r0.0.1.0.1.1.0` | `h3` | `Introducing BIOS` | |
| 4c | `r0.0.1.0.1.1.1` | `p` (tag) | `announcement` | renders `ANNOUNCEMENT` |
| 4d | `r0.0.1.0.1.1.2` | `p` (excerpt) | `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` | full text, unclamped; `hidden` below 800px |
| 5 | `r0.0.2.0` | `a` | `Blog ` + `<span aria-hidden="true">→</span>` (`textContent` = `Blog →`) | `href="/blog"`. JSX: `Blog <span aria-hidden="true">→</span>` (one space between the word and the span) |
| 5a | `r0.0.2.0.0` | `span` | `→` (U+2192) | `aria-hidden="true"`, no class |

Hrefs, verbatim: `/blog/designing-medicine-one-binder-at-a-time`, `/blog/introducing-bios`, `/blog`. (Routes that do not exist in the clone map to `https://ai.bio.xyz/…` at build time.)

Recommended DOM shape for the text nodes (matches the source; the clone will need the token utilities or their arbitrary-value equivalents, see Flags):

```tsx
<h2 className="text-balance font-heading text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Research notes and logs.</h2>
<p className="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Papers, lab notebooks, features we shipped, and the things that didn't work.</p>
<h3 className="line-clamp-2 font-heading text-headline-3 font-light text-fg transition-colors group-hover:text-green tablet:text-headline-3">…</h3>
<p className="mt-2 font-mono text-label-mono uppercase text-fg-muted">announcement</p>
<p className="mt-4 hidden text-body text-fg-secondary tablet:block">…</p>   {/* tablet:line-clamp-2 is a no-op in the source; omit it */}
```

## Flags for merge

1. **Clone lacks the source's type utilities and colour aliases.** `clone/src/app/globals.css` defines none of `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`. Either add them as `@utility` blocks with the exact CSS in "CSS Variables / tokens" (keep the `var(--tw-leading, …)` / `var(--tw-tracking, …)` indirection so `leading-[1.16]`/`tracking-normal` still win), or translate: `text-headline-1` = `text-[30px] leading-[1.1] tracking-[-0.02em]`; `tablet:text-headline-1-lg` = `tablet:text-[40px]`; `text-headline-3` = `text-[18px] leading-[1.35]`; `text-body` = `text-[14px] leading-[1.65]`; `text-body-lg` = `text-[18px] leading-[1.65]`; `text-label-mono` = `text-[11px] leading-[1.3] tracking-[0.14em]`; `text-fg` -> `text-bios-fg`; `text-fg-secondary`/`text-fg-muted` -> `text-bios-muted` (both `#939aa6`); `group-hover:text-green` -> `group-hover:text-bios-green`; `hover:border-border-strong` -> `hover:border-bios-border-strong` (`#c9d4e42e`); `--pl-border` = `#c9d4e41f` = `bios-border`. Note the h2's `tracking-normal` must survive (letter-spacing 0, not -0.8px).
2. **`font-heading` must be added explicitly** to the h2 and both h3s (source gets Everett from a global `h1,h2,h3` rule, not a class). Same applies to any other section that leans on that global rule (worth grepping other units' `h1/h2/h3` for a missing font-family class).
3. **Weight decision for the Space Grotesk stand-in (cross-section):** source `font-light` (300) actually renders TWK Everett **Regular** (no 300 face exists; measured identical widths). `next/font` Space Grotesk is a variable 300–700 font, so `font-light` renders a truly lighter cut than the source. Built sections (how-it-works) currently use `font-light` + `font-heading`. Widths match either way (485.8 vs 484.9px), so wrapping is unaffected; only stroke weight differs. Pick one convention globally: `font-light` for consistency with built sections, or `font-normal` (400) for closest visual match to Everett Regular. I recommend 400 if fidelity is the priority.
4. **Excerpts are not clamped in the source** (CSS cascade quirk) and the brief's `…` is a truncation artefact of the brief, not the site. The clone must render full text; card heights depend on it (cards 480.72px at 1440, 464.53px at 1024). This affects the layout agent's heights: at 1024 card A body has a 2-line title and 6-line excerpt, card B 1-line title and 5-line excerpt (grid stretch equalises to 464.53px). Do not add `line-clamp` to excerpts.
5. **Tag text is lowercase in the DOM** (`announcement`) with `uppercase`; don't store `ANNOUNCEMENT` in the data unless `uppercase` is also kept (both work visually; lowercase matches the source's `textContent`).
6. **Hover diff gap:** `hover.json` reports no change for the "Blog →" link, but the underline colour animates `rgba(147,154,166,.5)` -> `rgb(147,154,166)` (text colour is identical because `--text-secondary` = `--text-muted`). Components agent should include that.
7. **Arrow glyph** renders in Arial (Geist Fallback) at 14.7px wide because U+2192 is outside Geist's latin unicode-range; keep it as a text `→` in a span with `aria-hidden="true"` (not an SVG) to match.
8. **Light theme scope** (`[data-theme="light"] .blog-theme`) exists in `custom-css.css` but is unreachable; `blog-theme` has no visible effect in the dark theme (`--blog-card`/`--blog-cover` both resolve to `#050608`, the section background). Colours agent: confirm `bg-[var(--blog-card)]` = `rgb(5, 6, 8)` (measured on the card `a` and on the cover wrapper).
9. **Not verified:** keyboard focus-visible styling of the card/link anchors (no focus utilities in the class strings; browser default ring assumed); behaviour in non-Chromium engines for the unclamped-excerpt cascade (`-webkit-line-clamp` on `display:block` is Chromium-specific; measured in Chrome 153 only). Line-break map was measured with the real Everett/Geist/Red Hat Mono faces loaded; with Space Grotesk the h2/h3 breaks were checked by width arithmetic (canvas `measureText`), not by rendering the clone.
