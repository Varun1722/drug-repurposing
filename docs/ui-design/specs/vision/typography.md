## Typography — Vision

> Unit `vision` = `<section>` = `main > *:nth-child(3)` (page y 1303–2151 @1440). Text inventory is small: one `h2`, three `h3`, three `p`, three mono numerals. **4 distinct text styles.** No links, no buttons, no tooltips, no eyebrow/label, no pointer or scroll-driven text behavior (measured, see Text Treatments).
>
> All values are live computed styles from the extraction data (`docs/qa/sections/vision/elements.<vw>.jsonl`), cross-checked with isolated Playwright runs (1440/1024/768/390, `window.innerWidth` asserted, `document.fonts.ready` awaited). Scratch scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-typography/`.
>
> Section wrapper (for context; layout agent owns it): `<section class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">` → `<div class="mx-auto w-full max-w-[1440px]">` → `h2` + `ol`.

### Type Scale (exact computed values, 1440px)

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Headline `h2` (`r0.0.0`) | "The vision: from a design on…" | `max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` | 40px | 300 (renders the Regular 400 face — see Font Families) | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) = #c9d4e4 | twkEverett (`--bios-font-display`) |
| Row title `h3` ×3 (`r0.0.1.0.1.0` "Design", `r0.0.1.1.1.0` "Build", `r0.0.1.2.1.0` "Treat") | "Design" / "Build" / "Treat" | `text-headline-3 font-light text-[var(--dl-fg)]` | 18px | 300 (renders Regular 400 face) | 24.3px (1.35; box 24.2969px) | normal (0) | none | rgb(201, 212, 228) = #c9d4e4 | twkEverett |
| Row description `p` ×3 (`r0.0.1.0.1.1`, `r0.0.1.1.1.1`, `r0.0.1.2.1.1`) | "Model a target, design a binder…" / "BIOS hardware turns the best…" / "A validated candidate becomes a…" | `max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl` | 14px | 400 | 23.1px (1.65; box 23.0938px) | normal (0) | none | rgb(147, 154, 166) = #939aa6 | Geist (`--bios-font-sans`) |
| Row numeral `span` ×3, `aria-hidden="true"` (containers `r0.0.1.0.0`, `r0.0.1.1.0`, `r0.0.1.2.0`; hidden sizer `…0.0` = "01"/"02"/"03"; visible per-digit spans `…0.1.0`, `…0.1.1` = "0","1" / "0","2" / "0","3") | "01" / "02" / "03" | container: `relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]`; sizer: `invisible block select-none whitespace-nowrap`; overlay: `absolute left-0 top-0 whitespace-nowrap`; digit: `inline-block` | 14px | 400 | 23.1px (1.65; box 23.0938px) | normal (0) | none | rgb(147, 154, 166) = #939aa6 (`-webkit-text-fill-color` identical) | Red Hat Mono (`--bios-font-mono`) |

Other computed properties, identical on all four styles (verified in probe3): `text-align: start`, `text-decoration-line: none`, `text-shadow: none`, `text-indent: 0`, `word-spacing: 0`, `font-style: normal`, `hyphens: manual`, `word-break: normal`, `overflow-wrap: normal`, `text-overflow: clip`, `-webkit-line-clamp: none`, `background-clip: border-box`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `font-feature-settings: normal`, `font-variation-settings: normal`. `h2` additionally `text-wrap: balance`. Body inherits: `font-family: Geist…`, `font-size:16px`, `line-height:24px`, `color: rgb(201, 212, 228)`, `-webkit-font-smoothing: antialiased` (from `antialiased` on `<html>`).

Box sizes at 1440 (cross-check for the builder): `h2` 896×88 at x=16; `h3` 1236×24.3; `p` 576×23.09; numeral container 40×23.09 with the two digit spans each 8.40625px wide (Red Hat Mono advance = 0.6em) → glyphs occupy x=16…32.8 of the 40px column.

### Font Families

- **twkEverett** (→ clone `font-heading` = Space Grotesk stand-in): `h2` (r0.0.0) and all three `h3` (r0.0.1.{0,1,2}.1.0). Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (= `--bios-font-display`). Applied by the site's base rule `h1,h2,h3{font-family:var(--font-display)}` (compiled stylesheet `013e21c4b4e5cbda.css`) — **no `font-*` family class is on these elements**. In the clone give them `font-heading` explicitly.
- **Geist** (`font-sans`, default body face): the three `p` descriptions. Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. No family class on the `p` — inherited from `body`.
- **Red Hat Mono** (`font-mono`): the row numerals only. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`.
- **Face facts (verified, `_fonts.json` + `document.fonts`)**: twkEverett ships **only Regular 400 loaded** (`TWKEverett_Regular-s.p.76f6cc7e.otf`; a 700 face is declared but never loaded here — `document.fonts.check('700 40px twkEverett')` = false). The headings request `font-weight: 300`, there is no 300 face, so the browser uses the **400 face**; `measureText` of the same string is byte-identical at `300 40px twkEverett` and `400 40px twkEverett` (680.7598px) and different at 700 (710.32px). No synthetic bolding/lightening. Geist is the variable 100–900 latin subset (`caa3a2e1cccd8315-s.p.3b6cae6d.woff2`); Red Hat Mono is the variable 300–700 latin subset (`f83ae72729216bf9-s.p.85b4f8e7.woff2`).
- **Source fallback metrics** (`@font-face`): `Geist Fallback` = local Arial, size-adjust 104.76%, ascent 95.94%, descent 28.16%; `Red Hat Mono Fallback` = local Arial, size-adjust 134.59%, ascent 75.64%, descent 22.66%; `twkEverett Fallback` = local Arial, size-adjust 109.91%, ascent 91.9%, descent 19.2%. (next/font in the clone generates its own equivalents — nothing to hand-port.)
- **Stand-in check (Space Grotesk, `font-heading font-light`, weight 300)**: rendered the h2 text at 40px/44px/-0.8px in an 896px `text-wrap:balance` box and at 30px/33px/-0.6px in 744px and 366px boxes → line breaks identical to the source at every width (2 / 2 / 3 lines; exact breaks below) and same box heights (88 / 66 / 99). Weight 300 looks closest to the source's Regular; weight 400 looks visibly heavier. Keep `font-light` with the stand-in.
- `font-variant-numeric`: `tabular-nums` on the numeral container (`font-variant-numeric: tabular-nums`) — visually inert in a monospace face but present in the class list; port it verbatim. No `font-feature-settings`, `font-variation-settings`, `font-optical-sizing` overrides anywhere in the unit.

### CSS Variables / tokens

Utilities used by this unit and their resolved definitions (from the site's compiled stylesheet `_next/static/chunks/013e21c4b4e5cbda.css`; **these are not in `docs/qa/sections/vision/custom-css.css` and are not yet defined in `clone/src/app/globals.css`**):

| Utility | Definition | Resolved |
|---|---|---|
| `text-headline-1` | `font-size:1.875rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)` | 30px / 33px / -0.6px |
| `tablet:text-headline-1-lg` (only exists as `tablet:` variant in source) | `font-size:2.5rem; line-height:var(--tw-leading,1.1); letter-spacing:var(--tw-tracking,-.02em)` | 40px / 44px / -0.8px |
| `text-headline-3` | `font-size:1.125rem; line-height:var(--tw-leading,1.35)` | 18px / 24.3px / normal |
| `text-body` | `font-size:.875rem; line-height:var(--tw-leading,1.65)` | 14px / 23.1px / normal |
| `text-balance` | `text-wrap:balance` | — |
| `font-light` | `font-weight:var(--font-weight-light)` (300) | 300 |
| `tabular-nums` | `font-variant-numeric: tabular-nums` | — |
| `tablet:max-w-4xl` / `tablet:max-w-xl` | `--container-4xl: 56rem` / `--container-xl: 36rem` | 896px / 576px |

Drop-in for the clone (Tailwind v4; place once in `globals.css`, shared with the other sections that already use these names — see `docs/specs/how-it-works/typography.md`):

```css
@utility text-headline-1    { font-size: 1.875rem; line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;   line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-3    { font-size: 1.125rem; line-height: var(--tw-leading, 1.35); }
@utility text-body          { font-size: 0.875rem; line-height: var(--tw-leading, 1.65); }
```

If those utilities are not added, the explicit equivalents (same as the built how-it-works section uses): h2 `text-[30px] leading-[33px] tracking-[-0.6px] tablet:text-[40px] tablet:leading-[44px] tablet:tracking-[-0.8px]`; h3 `text-[18px] leading-[24.3px]`; p/numeral `text-[14px] leading-[23.1px]`.

Color variables the text uses (dark theme, the only one the live page renders; from `styles.json` `css_custom_properties` and the site stylesheet):
- `--dl-fg` = `var(--bios-color-fg)` = `#c9d4e4` (rgb(201, 212, 228)) → h2, h3. Clone equivalent `text-bios-fg`.
- `--dl-fg-secondary` = `var(--bios-color-muted)` = `#939aa6` (rgb(147, 154, 166)) → p. Clone equivalent `text-bios-muted`.
- `--dl-fg-muted` = `var(--bios-color-muted)` = `#939aa6` → numerals. Clone equivalent `text-bios-muted`.
- `--dl-border` = `#c9d4e414` (used by `border-t`/`border-b`, not text); `--dl-bg` = `#050608` (graphic tile bg). `text-[var(--dl-*)]` in the source class strings only resolves in the clone if these `--dl-*` custom properties are defined on `:root`; otherwise substitute the `text-bios-*` utilities above (same values).
- Source `--bios-font-display` / `-sans` / `-mono` stacks as listed in Font Families; clone maps them to `font-heading` / `font-sans` / `font-mono`.
- No `--label-*` / `text-label-mono` in this unit (that utility, 11px/14.3px/0.14em, is used by the how-it-works step numbers, **not** here — the vision numerals are 14px `text-body`, untracked).

### Responsive Type Changes

Only the h2 changes size. The switch is at the `tablet:` breakpoint (min-width 800px), so **768 uses the small (phone) scale**; 1024 uses the large one (no separate `lg:` type step).

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| `h2` font-size / line-height / letter-spacing | 40px / 44px / -0.8px | 40px / 44px / -0.8px | 30px / 33px / -0.6px | 30px / 33px / -0.6px |
| `h2` cause | `text-headline-1` → `tablet:text-headline-1-lg` | same | base `text-headline-1` | base `text-headline-1` |
| `h2` max-width / box | `tablet:max-w-4xl` → 896×88 | 896×88 | `max-w-none` → 744×66 | `max-w-none` → 366×99 |
| `h2` lines (balanced) | 2: "The vision: from a design on" / "screen to a vial in your hand." | 2: same break | 2: same break | 3: "The vision: from a" / "design on screen to" / "a vial in your hand." |
| `h3` (Design/Build/Treat) | 18px / 24.3px / normal, box 1236 wide | same, 820 wide | same, 688 wide | same, 310 wide |
| `p` size / line-height | 14px / 23.1px | 14px / 23.1px | 14px / 23.1px | 14px / 23.1px |
| `p` max-width / box / lines | `tablet:max-w-xl` → 576×23.09, 1 line | 576×23.09, 1 line | `max-w-none` → 688×23.09, 1 line | `max-w-none` → 310×46.19, **2 lines**: "Model a target, design a binder, and watch it" / "fold on screen." · "BIOS hardware turns the best designs into real" / "vials, unattended." · "A validated candidate becomes a therapy. The" / "loop closes." |
| Numeral | 14px / 23.1px, 40px column | same | same (numeral box stretches to row height 55.39 but glyphs stay top-aligned) | same (box 78.48 tall, glyphs top-aligned) |

Type contribution to the 390 height growth (848 → 890): `h2` is 3 lines (99px vs 88px at 1440) and every `p` wraps to 2 lines (46.19px vs 23.09px) — text column height = 24.3 + 8 (`gap-2`) + 46.19 = 78.48px vs 55.39px. (The rest of the growth, i.e. graphic moving below the text at <800px, is layout-dimension territory.)

Per-row line-break check for `h3`/`p` at 768: all single-line (688px column). At 1024/1440 the `p` is capped at 576px yet still single-line (longest line "BIOS hardware turns the best designs into real vials, unattended." fits).

### Text Treatments

- `text-transform: none` everywhere; no uppercase/eyebrow/label treatment in this unit.
- `text-wrap: balance` on the `h2` only (`text-balance`). Heading max-width is `max-w-none` below 800px and `56rem` (896px) from 800px up; body `p` max-width is `36rem` (576px) from 800px up.
- Negative tracking on the h2 only (-0.02em → -0.8px @40px, -0.6px @30px). `h3`, `p`, numerals: `letter-spacing: normal`.
- Tabular numerals: `tabular-nums` on the mono numerals (inert in a monospace face).
- No gradient text, no `text-shadow`, no `text-decoration`, no truncation/line-clamp/ellipsis, no blinking cursor, no `text-indent`, no drop caps, no hyphenation.
- **Numeral construction (typography-relevant).** Each numeral is `aria-hidden` and built as: outer `span.relative.inline-block…` (blockified to `display:block` because it is a grid item, `grid-cols-[2.5rem_…]` → 40px wide) containing (1) an `invisible block select-none` span holding "01"/"02"/"03" purely to size the box (`visibility:hidden`), and (2) an `absolute left-0 top-0` span (16.8125px wide) holding one `inline-block` span **per digit** ("0" then "1"). This is the scaffold of a rolling/odometer-style digit component, but **at rest and under interaction it is completely static**: sampled 189 rAF frames while scrolling the section into view and hovering all three rows — `opacity: 1`, `transform: none`, `color: rgb(147, 154, 166)` on every digit, zero Web Animations (`getAnimations().length === 0`), `transition` only the default. Pixel-identical clone: a single `<span aria-hidden="true" class="font-mono text-body tabular-nums text-[var(--dl-fg-muted)]">01</span>` (text left-aligned at the column's left edge; the 40px column width comes from the grid track, not from the glyphs).
- **No reveal/entrance animation on any text** (h2, h3, p, numerals): with the section off-screen (root top at y=1303 in a 900px viewport) all text is already `opacity: 1; transform: none; filter: none; visibility: visible` and stays so on scroll-in. **No hover state** on text or rows (`hover.json` = `[]`; computed `cursor: auto` on `li`/`h2`/`h3`; no `hover:`/`group` classes in the unit).
- `-webkit-font-smoothing: antialiased` applies (from `html.antialiased`; the clone's `layout.tsx` already sets `antialiased`).

### Verbatim text inventory

DOM order; every string in the unit. No `sr-only` text, no `alt`, no `title=`, no tooltips, no `<title>`/`<text>` inside the three Lottie SVGs (`svgs/0.svg`–`2.svg`, grep-verified).

| # | Path | Element | Text / attribute (verbatim) |
|---|---|---|---|
| 1 | `r0.0.0` | `h2` | The vision: from a design on screen to a vial in your hand. |
| 2 | `r0.0.1.0.0` | numeral container | (`aria-hidden="true"`) |
| 2a | `r0.0.1.0.0.0` | hidden sizer (`invisible`, `visibility:hidden`) | 01 |
| 2b | `r0.0.1.0.0.1.0` / `r0.0.1.0.0.1.1` | visible digit spans | 0 / 1 (renders "01") |
| 3 | `r0.0.1.0.1.0` | `h3` | Design |
| 4 | `r0.0.1.0.1.1` | `p` | Model a target, design a binder, and watch it fold on screen. |
| 5 | `r0.0.1.0.2.0.0.0` | Lottie container `div` | `aria-label="Design"` (no `role`) |
| 6 | `r0.0.1.1.0.0` | hidden sizer | 02 |
| 6b | `r0.0.1.1.0.1.0` / `.1.1` | visible digit spans | 0 / 2 (renders "02"); container `r0.0.1.1.0` is `aria-hidden="true"` |
| 7 | `r0.0.1.1.1.0` | `h3` | Build |
| 8 | `r0.0.1.1.1.1` | `p` | BIOS hardware turns the best designs into real vials, unattended. |
| 9 | `r0.0.1.1.2.0.0.0` | Lottie container `div` | `aria-label="Build"` |
| 10 | `r0.0.1.2.0.0` | hidden sizer | 03 |
| 10b | `r0.0.1.2.0.1.0` / `.1.1` | visible digit spans | 0 / 3 (renders "03"); container `r0.0.1.2.0` is `aria-hidden="true"` |
| 11 | `r0.0.1.2.1.0` | `h3` | Treat |
| 12 | `r0.0.1.2.1.1` | `p` | A validated candidate becomes a therapy. The loop closes. |
| 13 | `r0.0.1.2.2.0.0.0` | Lottie container `div` | `aria-label="Treat"` |

`content.txt` (`innerText`) reads: `The vision: from a design on screen to a vial in your hand.` / `01` / `Design` / `Model a target, design a binder, and watch it fold on screen.` / `02` / `Build` / `BIOS hardware turns the best designs into real vials, unattended.` / `03` / `Treat` / `A validated candidate becomes a therapy. The loop closes.` (the hidden sizer is excluded from `innerText`, so each numeral appears once).

Semantics to keep: `ol > li` (Tailwind preflight removes markers), `h2` → `h3` heading order, numerals `aria-hidden`, Lottie wrapper `div aria-label="<Design|Build|Treat>"`.

## Flags for merge

1. **Undefined utilities in the clone.** Source class strings use `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body` and `text-[var(--dl-fg|--dl-fg-secondary|--dl-fg-muted)]`. None of these exist in `clone/src/app/globals.css` (the built sections used explicit arbitrary values). Either add the four `@utility` blocks above **once** in globals.css (and define `--dl-fg: #c9d4e4; --dl-fg-secondary: #939aa6; --dl-fg-muted: #939aa6; --dl-border: #c9d4e414; --dl-bg: #050608` on `:root`), or the builder must substitute the explicit `text-[..px] leading-[..px] tracking-[..px]` and `text-bios-fg`/`text-bios-muted` equivalents given above. Colors/Layout agents should not redefine them differently. I did not touch `clone/`.
2. **twkEverett weight 300 → Regular 400.** Only the 400 face exists/loads; the headings' `font-light` renders the Regular face. With the Space Grotesk stand-in, keep `font-heading font-light` (300) — measured/visually closest, and reproduces the source's line breaks and box heights at all four widths. Do not "fix" it to 400.
3. **768 is on the phone type scale** (tablet breakpoint is min-width 800px): h2 30/33/-0.6 at 768 and 390, 40/44/-0.8 at 1024 and 1440. The h2 is 3 lines at 390 only; every `p` wraps to 2 lines at 390 only.
4. **Numeral digit-splitting is dead scaffolding** — static in every state I could trigger (scroll-in, hover on each row). Safe to render as plain "01/02/03". If the builder wants to keep the structure, copy the three-span construction verbatim (sizer + absolute overlay + per-digit inline-blocks).
5. **Not verified / out of my scope:** the `data-animation-active` attribute on each graphic wrapper was `"false"` in the extraction snapshot and `"true"` for all three rows after scrolling the section into view (seen in probe2) — the Components agent should treat it as an in-view play gate for the Lottie animations; text has no such gate. `h2 text-balance` line breaks were verified in Chromium only.
6. No conflicts found with `docs/RECON.md` for this unit's text (the RECON Lottie-attribution error noted in the unit brief is not a typography matter). Also note `docs/specs/how-it-works/typography.md` claims `text-label-mono` etc.; those are not used here.
