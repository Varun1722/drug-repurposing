## Typography — More Tools

> Unit `more-tools` = `<section>` at `main > *:nth-child(5)` ("More useful tools for scientists"), 814px tall @1440.
> Sources: `docs/qa/sections/more-tools/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, the four `shot-*-r0.png`, `docs/qa/sections/_fonts.json`, `docs/qa/styles.json`.
> Extra values were **measured live** on https://ai.bio.xyz/ with isolated Playwright scripts (scratchpad `more-tools-typography/{a,b,c,d,e,f}.mjs`): full computed type stack at all four viewports, the site's own utility-class CSS rules, CDP `CSS.getPlatformFontsForNode` (which font file actually paints each node), caret/typing sampling every 50 ms, and hover state. Anything not marked otherwise is one of those measurements or the extracted data.
> Path notation: `r0.0.2.0.N.1.0` means N = 0..3 (the four tool tiles).

### Headline facts

1. **The terminal command is static, not typed.** The full string `$ bios design --target GLP1R --n 100▍` is server-rendered and present at t=0, on-screen or off-screen, on load and after reload. The stat row is also static (no count-up, no fade; opacity 1 from the first sample). The **only** motion in the unit's text is the block caret's blink (see Text Treatments).
2. **Only 3 families and 4 distinct text-owning size tiers**: twkEverett (h2, 4x h3), Geist (lead paragraph, link), Red Hat Mono (everything in the terminal card and the 4 eyebrows). Sizes: 40/30px (h2), 18px (lead, h3), 14px (link), 11px (all mono).
3. **twkEverett is loaded at weights 400 and 700 only.** `font-light` (300) on the h2 and `font-medium` (500) on the h3s both paint **TWKEverett-Regular** (CDP confirmed). See Flags.

### Type Scale (exact computed values, 1440px)

Colors below are the computed value; `--de-*` / `--text-*` custom properties resolve as: `--de-fg` `#c9d4e4` = `rgb(201, 212, 228)`, `--de-fg-secondary` = `--de-fg-muted` = `--text-secondary` = `--text-muted` `#939aa6` = `rgb(147, 154, 166)`, `--de-green` `#8edc87` = `rgb(142, 220, 135)`, `--text-primary` `#c9d4e4`.

| # | Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `h2` (`r0.0.0.0`) | More useful tools for scientists | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 (paints as Regular 400) | 46.4px (=1.16 x 40) | normal (0; `tracking-normal` beats the utility's -0.02em) | none | rgb(201, 212, 228) | twkEverett (`--bios-font-display`) |
| 2 | lead `p` (`r0.0.0.1.0`) | Run the whole pipeline from a single command... | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (=1.72 x 18) | normal | none | rgb(147, 154, 166) | Geist |
| 3 | terminal card inner row (`r0.0.1.0`) — sets the **inherited base** for rows 4-7; owns no text itself | — | `flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4` | 11px | 400 | 14.3px (=1.3 x 11) | 1.54px (=0.14em) | none | rgb(147, 154, 166) | Red Hat Mono |
| 4 | command line `p` (`r0.0.1.0.0`) — container of 5a/5b/5c | `$ bios design --target GLP1R --n 100▍` | `min-w-0 break-words leading-relaxed` | 11px | 400 | **17.875px** (=`leading-relaxed` 1.625 x 11) | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono |
| 5a | prompt `span` (`r0.0.1.0.0.0`) | `$` | `text-[var(--de-green)]` | 11px | 400 | 17.875px | 1.54px | none | **rgb(142, 220, 135)** | Red Hat Mono |
| 5b | command `span` (`r0.0.1.0.0.1`) | bios design --target GLP1R --n 100 | `break-all phone:break-words` | 11px | 400 | 17.875px | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono |
| 5c | caret `span` (`r0.0.1.0.0.2`) | `▍` (U+258D LEFT THREE EIGHTHS BLOCK) | `bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]` | 11px | 400 | 17.875px | 1.54px | none | **rgb(201, 212, 228)** | glyph absent from Red Hat Mono's subsets -> painted by **Menlo** (macOS system-mono fallback; `SF Mono`/`ui-monospace` earlier in stack). Box 8.2 x 17.9px |
| 6 | stat row `p` (`r0.0.1.0.1`) — container | `100 DESIGNS 3 ENGINES ...` | `flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]` | 11px | 400 | 14.3px | 1.54px | **uppercase** | rgb(147, 154, 166) | Red Hat Mono (inherited `font-mono`) |
| 6a | stat label `span` x5 (`r0.0.1.0.1.0` designs, `.1` engines, `.2` filters, `.3` min, `.4` compute) | designs / engines / filters / min / compute | *(no class)* | 11px | 400 | 14.3px | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| 6b | stat number `span` x5 (`r0.0.1.0.1.{0..4}.0`) | 100 / 3 / 6 / ~35 / $8 | `text-[var(--de-fg)]` | 11px | 400 | 14.3px | 1.54px | uppercase (no effect on digits) | **rgb(201, 212, 228)** | Red Hat Mono |
| 7 | tile eyebrow `p` x4 (`r0.0.2.0.N.1.0`) | Retrieve / Segment / Track / Analyze | `font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono` | 11px | 400 | **13.75px** (=`leading-tight` 1.25 x 11) | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| 8 | tile title `h3` x4 (`r0.0.2.0.N.1.1`) | Bioinformatic Databases / Segment Anything / Track Video / Target Analysis | `mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` | 18px | 500 (paints as Regular 400) | **22.5px** (=`leading-tight` 1.25 x 18; overrides utility's 1.35) | normal | none | rgb(201, 212, 228) | twkEverett |
| 9 | outbound link `a` (`r0.0.3.0`) | Open Science Index → | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` | 14px | 400 | 23.1px (=1.65 x 14) | normal | none | rgb(147, 154, 166) | Geist |
| 9a | arrow `span` (`r0.0.3.0.0`, `aria-hidden="true"`) | `→` (U+2192) | *(no class)* | 14px | 400 | 23.1px | normal | none | rgb(147, 154, 166) (inherits) | glyph not in Geist's loaded subsets -> painted by **Arial** via the `"Geist Fallback"` face (`src: local("Arial")`, `size-adjust:104.76%`); box 14.7 x 18px |

Notes on the table:
- Geist / Red Hat Mono / twkEverett rows above are what CDP reported as the actually-used platform font (`Geist-Regular`, `RedHatMono-Regular`, `TWKEverett-Regular`), not just the first name in the stack.
- Every text-owning record carries `font-weight: 400` unless listed; nothing in this unit uses 600/700, italics, or `font-variation-settings`.
- The terminal card's advance per mono character = 6.6px glyph + 1.54px tracking = **8.14px**. Check: command (34 chars) box = 276.8px; `$` box = 8.1px; the literal space between `$` and the command = 8.14px.
- Row 3 is a layout wrapper, but it is what supplies `font-family`, `font-size`, `line-height`, `letter-spacing` and `color` to rows 4-6 by inheritance; keep those classes on it or repeat them.

### Font Families

- **Geist (`font-sans`, `--bios-font-sans`)**: lead paragraph (row 2) and the outbound link + arrow (rows 9/9a). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Also the tail of the display stack.
- **Red Hat Mono (`font-mono`, `--bios-font-mono`)**: the whole terminal card (rows 3-6b) and the four tile eyebrows (row 7). Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Fallback face: `"Red Hat Mono Fallback"` = `local("Arial")`, `size-adjust:134.59%`, ascent 75.64%, descent 22.66%.
- **twkEverett (`--bios-font-display` / `--font-display`; project -> `font-heading` = Space Grotesk)**: the section h2 (row 1) and the four tile h3s (row 8). Resolved stack, verbatim from computed style: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Note that the source applies this stack from the base `h1-h3` rules, **not** via a `font-display`/`font-heading` class in the class string; the h2/h3 class strings contain no font-family utility. Fallback face: `"twkEverett Fallback"` = `local("Arial")`, `size-adjust:109.91%`, ascent 91.9%, descent 19.2%.
- `_fonts.json` faces: twkEverett **400** (`TWKEverett_Regular` otf, loaded) and **700** (`TWKEverett_Bold`, never loaded on this page). `document.fonts.check('300 40px twkEverett')` and `('500 18px twkEverett')` are both `true` because both resolve to the 400 face; `('700 18px twkEverett')` is `false` (not loaded).
- Verified per node with CDP: h2 -> `TWKEverett-Regular` (32 glyphs); h3s -> `TWKEverett-Regular`; lead -> `Geist-Regular`; `$`, command, stat, eyebrow -> `RedHatMono-Regular`; caret -> `Menlo-Regular` (not a custom font); link text -> `Geist-Regular` and its `→` -> `ArialMT`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-kerning`, `text-rendering`: all computed defaults (`normal` / `normal` / `normal` / `auto` / `auto`) on every text node. **No tabular-nums** (the stat digits rely on the mono font's fixed advance). `-webkit-font-smoothing: antialiased` on all text (global; the clone's `<html class="antialiased">` already provides it).

### CSS Variables / tokens

The unit's type classes are **site-custom utilities** defined in the site stylesheet (`013e21c4b4e5cbda.css`, `@layer utilities`). Rules copied verbatim from the live CSSOM:

```css
.text-headline-1        { font-size: 1.875rem;  line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }  /* 30px */
.tablet\:text-headline-1-lg  /* @media (min-width:800px) */
                        { font-size: 2.5rem;    line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }  /* 40px */
.text-headline-3        { font-size: 1.125rem;  line-height: var(--tw-leading,1.35); }                                            /* 18px */
.text-body-lg           { font-size: 1.125rem;  line-height: var(--tw-leading,1.65); }                                            /* 18px */
.text-body              { font-size: 0.875rem;  line-height: var(--tw-leading,1.65); }                                            /* 14px */
.text-label-mono        { font-size: 0.6875rem; line-height: var(--tw-leading,1.3);  letter-spacing: var(--tw-tracking,.14em); }  /* 11px / 1.54px */
.tablet\:text-label-mono { /* same declarations as .text-label-mono, min-width:800px; redundant here */ }
```

How the per-element overrides resolve (Tailwind `leading-*` / `tracking-*` write `--tw-leading` / `--tw-tracking`, which these utilities read):
- h2: `leading-[1.16]` -> `--tw-leading:1.16` -> 46.4px @40px, 34.8px @30px; `tracking-normal` -> `--tw-tracking:var(--tracking-normal)` = `0em` -> letter-spacing computes to `normal`. (Without `tracking-normal` the utility would give -0.02em = -0.8px / -0.6px, as in `how-it-works`.)
- lead p: `leading-[1.72]` overrides `text-body-lg`'s 1.65.
- tile h3: `leading-tight` (`--leading-tight` = 1.25) overrides `text-headline-3`'s 1.35.
- eyebrow `p`: `leading-tight` overrides `text-label-mono`'s 1.3 -> 13.75px. Stat row `p` has no leading class -> keeps 1.3 -> 14.3px. Command `p` uses `leading-relaxed` (1.625).
- Theme tokens referenced: `--font-light: 300`, `--font-medium: 500` (`--font-weight-light/medium`), `--tracking-normal: 0em`, `--leading-tight: 1.25`, `--leading-relaxed: 1.625`, `--text-primary #c9d4e4`, `--text-secondary #939aa6`, `--text-muted #939aa6`.
- Color utilities: `.text-fg { color: var(--text-primary) }`, `.text-fg-secondary { color: var(--text-secondary) }`, `.text-fg-muted { color: var(--text-muted) }`; `.hover\:text-fg-secondary:hover` and `.hover\:decoration-fg-secondary:hover` exist only inside `@media (hover: hover)`.
- `--de-*` (scoped to the unit's design-engine palette, defined in the source's `:root`): `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-border #ffffff1a`, `--de-panel-bg #0f0f0f`, `--de-bg #050608`, `--de-blue #42a8d4`, `--de-purple #b68cf2`. Only the text colors above matter to typography.
- `custom-css.css` for this unit contains only the caret rules (below); no other non-utility typography CSS.

**Clone-ready translation** (the clone precedent in `Software.tsx` writes arbitrary px + `font-heading` + `text-bios-fg`; either define the utilities above in `globals.css` as `@utility` blocks and keep the source classes verbatim, or use this table):

| Element | Clone classes (equivalent computed result) |
|---|---|
| h2 | `text-balance font-heading text-[30px] font-light leading-[1.16] tracking-normal text-bios-fg tablet:text-[40px]` (identical to Software's h2) |
| lead p | `max-w-[48ch] text-pretty text-[18px] leading-[1.72] text-bios-muted` |
| terminal row | `font-mono text-[11px] leading-[1.3] tracking-[0.14em] text-[var(--de-fg-secondary)]` (+ layout classes) |
| command p | `min-w-0 break-words leading-relaxed` |
| eyebrow p | `font-mono text-[11px] leading-tight tracking-[0.14em] uppercase text-[var(--de-fg-muted)]` |
| tile h3 | `mt-2 font-heading text-[18px] font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` (see weight flag) |
| link | `whitespace-nowrap text-[14px] leading-[1.65] text-bios-muted underline decoration-bios-muted/50 underline-offset-4 transition-colors hover:text-bios-muted hover:decoration-bios-muted` |

### Responsive Type Changes

Breakpoints: `tablet:` = min-width 800px, so **768 behaves as the phone layout** and **1024 as the desktop type scale**. Only the h2 changes size; every other text style is pixel-identical at all four widths. What changes elsewhere is the *wrapping* (line counts below, derived from element heights / line-height).

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| h2 font-size / line-height / letter-spacing | 40px / 46.4px / normal | 40px / 46.4px / normal | 30px / 34.8px / normal | 30px / 34.8px / normal | `text-headline-1` (30px) base; `tablet:text-headline-1-lg` (40px) from 800px; `leading-[1.16]` scales with size |
| h2 lines (box: w x h) | 1 (672 x 46.4) | 2 (464 x 92.8) balanced: "More useful tools / for scientists" | 1 (744 x 34.8) | 2 (366 x 69.6) balanced: "More useful tools / for scientists" | grid cols: 2 x 672 / 2 x 464 / 1 x 744 / 1 x 366 |
| lead p size / line-height | 18px / 30.96px | same | same | same | no responsive class |
| lead p lines (box) | 2 (572.8 x 61.9) | 3 (464 x 92.9) | 2 (572.8 x 61.9) | 4 (366 x 123.8) | `max-w-[48ch]` = 572.83px cap; column narrower than cap at 1024 and 390 |
| command line 11px / 17.875px / 1.54px | same | same | same | same | fits on 1 line at all four widths (box 305-340px wide) |
| stat row 11px / 14.3px / 1.54px uppercase | 1 row, right-aligned (x 968.5-1407) | 1 row, right-aligned (x 552.5-991) | 1 row, **below** the command (x 25-743) | **2 rows** (h 32.6): `100 DESIGNS  3 ENGINES  6 FILTERS` / `~35 MIN  $8 COMPUTE` | `flex-col` below tablet, `tablet:flex-row justify-between`; `flex-wrap gap-x-4 gap-y-1` (row pitch 14.3 + 4 = 18.3px) |
| eyebrow 11px / 13.75px / 1.54px | same | same | same | same | `tablet:text-label-mono` is a redundant no-op |
| h3 18px / 22.5px | 4 x 1 line (col text width 286.8) | "Bioinformatic Databases" **2 lines** (h 45); other 3 single (col 182.8) | 4 x 1 line (col 338.5) | "Bioinformatic Databases" and "Segment Anything" **2 lines** (h 45); "Track Video", "Target Analysis" single (col 149.5) | tile inner width; no size change |
| link 14px / 23.1px | same | same | same | same | `whitespace-nowrap`, right-aligned by `flex justify-end` |

Natural single-line widths (nowrap, live, twkEverett -> Space Grotesk stand-in at the same size), which decide those wraps:
- h2 @40px: 593.6 -> 603.5px (wraps at 1024, fits at 1440); h2 @30px: 445.2 -> 452.6px (fits 744, wraps in 366).
- h3 @18px: "Bioinformatic Databases" 215.0 -> 212.9; "Segment Anything" 162.9 -> 162.6; "Target Analysis" 132.7 -> 131.5; "Track Video" 101.8 -> 99.2.
- Verdict: every wrap decision above is identical with Space Grotesk (closest margin: "Target Analysis" 131.5 vs the 149.5px column at 390, and "Segment Anything" 162.6 vs 182.8px at 1024).

### Text Treatments

- **text-transform: uppercase** on the stat row (label and number spans inherit it) and on the four eyebrows. The DOM strings are lowercase / sentence case (`designs`, `Retrieve`); uppercase is CSS-only. Reproduce it with CSS, not by uppercasing the source strings (matters for copy/paste and screen readers).
- **Letter-spaced mono microcopy**: all Red Hat Mono text is `letter-spacing: 1.54px` (0.14em) at 11px, including the command and caret (there is no tracking reset on the command line).
- **text-wrap**: h2 `balance` (computed `text-wrap: balance`); lead `pretty`; everything else default `wrap`; the link is `nowrap` (`white-space: nowrap`).
- **max-width in ch**: lead p `max-w-[48ch]` = 572.83px at 18px Geist (1 ch = 11.93px).
- **Word breaking**: command span `break-all` (`word-break: break-all`, computed `break-all` at all four widths) inside a `p.break-words` (`overflow-wrap: break-word`); `phone:break-words` on the span is a no-op because it only sets `overflow-wrap`, not `word-break`. h3 `[overflow-wrap:anywhere]`. No `text-overflow`, no `-webkit-line-clamp`, no truncation anywhere in the unit.
- **No gradient text, no `text-shadow`, no `background-clip:text`, no italics, no small-caps, no tabular numerals.**
- **Underlined link**: `text-decoration-line: underline`, `text-underline-offset: 4px`, thickness `auto`; underline color `decoration-fg-muted/50` = computed `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` (= `#939aa6` at 50% alpha, `color-mix(in oklab, var(--text-muted) 50%, transparent)`). The underline runs under the trailing `→` too (arrow span is an inline child of the `<a>`).
- **Link hover** (pointer devices only, `@media (hover:hover)`): text color **does not change** (`text-fg-muted` and `hover:text-fg-secondary` are the same `#939aa6`); the underline color goes from 50% alpha to solid `rgb(147, 154, 166)`. Transition = Tailwind `transition-colors`: `0.15s cubic-bezier(0.4, 0, 0.2, 1)` over `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*`. (`hover.json` says "NO visible computed-style change" because it diffed `color` only; the `text-decoration-color` change was measured directly.) No arrow translation.
- **Blinking block caret** (`▍`, row 5c): `.bento-caret` in `custom-css.css`:
  ```css
  @media (prefers-reduced-motion: no-preference) { .bento-caret { animation: 1.05s step-end 0s infinite normal none running bento-caret; } }
  .bento-caret[data-animation-active="false"] { animation-play-state: paused; }
  @keyframes bento-caret { 50% { opacity: 0; } }
  ```
  Measured behavior: cycle **1.05s, `step-end`, infinite**; opacity 1 for 0-525ms, 0 for 525-1050ms (hard on/off, no fade; 50% duty). The Web Animation reports keyframes offset 0 -> opacity 1, 0.5 -> 0, 1 -> 1, each with `steps(1)` easing. **Trigger:** the `data-animation-active` attribute starts `"false"` (animation `paused` at `currentTime 0`, caret solid visible) and is flipped to `"true"` by JS when the terminal enters the viewport; flipped back to `"false"` when it leaves. Measured scroll boundaries at 1440x900 (25px steps): flips true between scrollY 2975 and 3000 (card top edge crosses the viewport bottom, i.e. as soon as it is 0-16px visible), flips false between 3900 and 3925 (card bottom exits the viewport top). Consistent with an `IntersectionObserver` at threshold ~0 (which element is observed, caret or card, is **[UNVERIFIED]**; both fit). Reloading with the section already on-screen: flag goes true at ~0.2s after inject/DOMContentLoaded and the blink begins. With `prefers-reduced-motion: reduce`: no animation at all (`animation-name: none`), caret stays solid at opacity 1, `data-animation-active` stays `"false"`. Whether the paused caret resets to `currentTime 0` or freezes mid-cycle after scrolling away is **[UNVERIFIED]**.
  Caret box: `inline-block`, `ml-1` (4px left margin, so glyph box starts 3.9px after the command's last char; no space character between the command span and caret span), `-translate-y-px` (`translate: 0 -1px`), color `--de-fg` (brighter than the dimmer command text).
- **Typing / count-up: none.** Sampled every 50 ms: (a) load at top, scroll gradually to the section over 3.4s, 24s total; (b) scroll to section, `reload()`, sample for 12s. In both, `p.min-w-0` textContent equals `$ bios design --target GLP1R --n 100▍` in the first sample and never changes; the stat `p` text/opacity never changes.

### Verbatim text inventory

DOM order. `Rendered` = what the user sees after CSS `text-transform`. No `sr-only` text, no `aria-label`, no `alt`, no `title` attributes, and no tooltips exist in this unit (`grep` of `dom.html`: 0 matches). The four tile SVGs are decorative (`aria-hidden="true"`) with no `<title>`. The only aria attribute in the unit is `aria-hidden="true"` on the four SVGs and on the arrow span.

| # | Path | DOM string (exact) | Rendered | Notes |
|---|---|---|---|---|
| 1 | `r0.0.0.0` (h2) | `More useful tools for scientists` | same | |
| 2 | `r0.0.0.1.0` (p) | `Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis.` | same | one text node, no inline markup |
| 3 | `r0.0.1.0.0.0` | `$` | `$` | color `--de-green` |
| 4 | text node in `r0.0.1.0.0` | ` ` (one literal space between `$` and the command) | 8.14px gap | |
| 5 | `r0.0.1.0.0.1` | `bios design --target GLP1R --n 100` | same | |
| 6 | `r0.0.1.0.0.2` | `▍` | `▍` | no space before it; `ml-1` gives the gap |
| 7 | `r0.0.1.0.1.0.0` + text | `100` + ` ` + `designs` | `100 DESIGNS` | number span, literal space, then text node `designs` (React inserts an empty comment between) |
| 8 | `r0.0.1.0.1.1.0` + text | `3` + ` ` + `engines` | `3 ENGINES` | |
| 9 | `r0.0.1.0.1.2.0` + text | `6` + ` ` + `filters` | `6 FILTERS` | |
| 10 | `r0.0.1.0.1.3.0` + text | `~35` + ` ` + `min` | `~35 MIN` | tilde is ASCII `~` |
| 11 | `r0.0.1.0.1.4.0` + text | `$8` + ` ` + `compute` | `$8 COMPUTE` | |
| 12 | `r0.0.2.0.0.1.0` | `Retrieve` | `RETRIEVE` | |
| 13 | `r0.0.2.0.0.1.1` | `Bioinformatic Databases` | same | |
| 14 | `r0.0.2.0.1.1.0` | `Segment` | `SEGMENT` | |
| 15 | `r0.0.2.0.1.1.1` | `Segment Anything` | same | |
| 16 | `r0.0.2.0.2.1.0` | `Track` | `TRACK` | |
| 17 | `r0.0.2.0.2.1.1` | `Track Video` | same | |
| 18 | `r0.0.2.0.3.1.0` | `Analyze` | `ANALYZE` | |
| 19 | `r0.0.2.0.3.1.1` | `Target Analysis` | same | |
| 20 | `r0.0.3.0` (a) | `Open Science Index ` (trailing literal space) + `<span aria-hidden="true">→</span>` | `Open Science Index →` | `href="https://index.bio.xyz"`, `target="_blank"`, `rel="noopener noreferrer"` (verbatim from `attrs`); arrow is U+2192 |

Tile order and icon pairing (for the builder; icons are not typography): Retrieve = `lucide-database` (`#42a8d4`), Segment = `lucide-square-dashed-mouse-pointer` (`#b68cf2`), Track = `lucide-video` (`#8edc87`), Analyze = `lucide-target` (`#e0a44b`).

Assets needed: none (no images or font files beyond the shared Geist / Red Hat Mono / stand-in heading font already in `clone/`).

## Flags for merge

1. **Missing utilities/tokens in `clone/`** (grep of `clone/src` finds none): `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`. Exact rules are in "CSS Variables / tokens"; either add them as `@utility` + `--color-fg/-secondary/-muted` (fg `#c9d4e4`, both secondary and muted `#939aa6`) or use the clone-ready translation table (existing `text-bios-fg` / `text-bios-muted` give the same colors). This affects every section that reuses these classes (`software`, `how-it-works`, hero...).
2. **Missing `--de-*` variables in `clone/src/app/globals.css`**: the clone's `:root` defines only `--de-panel-hover/-border/-border-subtle/-reject/-canvas-*`. This unit also needs `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-bg #050608`, `--de-panel-bg #0f0f0f`, `--de-blue #42a8d4`, `--de-purple #b68cf2`. (The clone's comment says `--de-panel` is intentionally undefined; **`--de-panel-bg` is a different, defined token** and is used by the terminal card, `#0f0f0f`.) For the Colors agent to confirm.
3. **Font-weight mismatch with the stand-in**: source paints h2 (`font-light`) and h3 (`font-medium`) with twkEverett **Regular 400** because only 400/700 faces exist. Space Grotesk (variable 300-700) will render a visibly lighter h2 and heavier h3 if the classes are ported verbatim. Closest match is weight 400 for both (`font-normal` on `font-heading`, or constrain the `Space_Grotesk({ weight: "400" })` import if no section needs other heading weights). Widths are within ~2% of the source, so line-wrapping is unaffected (measured, see Responsive). Same caveat applies to `Software.tsx` / how-it-works which already use `font-light` + `font-heading`.
4. **The command is static**: unit brief's "is it typed out?" answer is **no**; do not build a typewriter or count-up. Only the caret blinks, gated by `data-animation-active` (IntersectionObserver-style, true while the terminal is in view) and `prefers-reduced-motion: no-preference`.
5. **`hover.json` understates the link hover**: text color is unchanged but `text-decoration-color` transitions from 50% alpha to solid over 0.15s. Hover rules are `@media (hover:hover)` only.
6. **Glyph fallbacks are platform-dependent**: `▍` is painted by the OS monospace fallback (Menlo on the capture machine) and `→` by Arial through `"Geist Fallback"`; neither exists in the webfont subsets. Expect small cross-platform differences in the caret bar's width/height; keep the literal characters (do not draw them as SVG/CSS) to stay faithful. The clone's `next/font` Geist/Red Hat Mono use the same latin subset ranges, so the same fallback path applies.
7. **`phone:break-words` on the command span is a no-op** (only `overflow-wrap`); the effective rule at every width is `word-break: break-all`. Port both classes verbatim anyway.
8. **768px is the phone layout** (`tablet:` starts at 800): h2 30px, terminal stacks, tiles 2x2. Layout agent: the stat row wraps to 2 rows only at 390 (3 + 2 items); at 768 it is one row below the command.
9. No conflicts found with `docs/RECON.md` (its section-3 description matches). Unverified: which element the visibility observer targets, and whether the paused caret resets to 0 when scrolled away.
