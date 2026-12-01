# Dimension: TYPOGRAPHY → `docs/specs/<unit>/typography.md`

You are a typography specialist. Every piece of text in the unit gets exact values.

Primary data: elements that own text (`txt`) in `elements.1440.jsonl` — those records always carry the full type stack (`fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `letterSpacing`, `textTransform`, `color`, `textAlign`) — plus `elements.<vw>.jsonl` for responsive sizes, `custom-css.css`, `../_fonts.json`, `docs/qa/styles.json` (`typography_scale`, `--bios-font-*`/`--text-*` custom properties).

Produce exactly this structure:

## Typography — <Unit>

### Type Scale (exact computed values, 1440px)
| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
One row per DISTINCT text style (dedupe identical ones and list the paths). Include eyebrow labels, numerals, button/link labels, captions, terminal/mono text, tooltip text, stat numbers.

### Font Families
- Which text uses Geist (`font-sans`), Red Hat Mono (`font-mono`), and TWK Everett (→ project `font-heading` = Space Grotesk stand-in). Verify with the computed `fontFamily` stack, and with `document.fonts.check()` in an isolated Playwright script if the stack is ambiguous. Give the fallback stack.
- Any `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`.

### CSS Variables / tokens
Any `--bios-font-*`, `--text-*`, `--label-*` variables or custom utility classes (e.g. `text-label-mono…`) this unit uses, with their resolved values — search `custom-css.css` and `styles.json`.

### Responsive Type Changes
| Element | 1440 | 1024 | 768 | 390 |
Compute from `elements.<vw>.jsonl` (font-size / line-height / letter-spacing per breakpoint) with the responsive class that causes it.

### Text Treatments
`text-transform`, gradient text (`background-clip:text` / `-webkit-text-fill-color`), `text-shadow`, `text-wrap` (balance/pretty), `max-width` in `ch`, truncation/line-clamp (`-webkit-line-clamp`, `text-overflow`), blinking cursors, tabular numerals, letter-spaced eyebrows.

### Verbatim text inventory
Every string in the unit, in DOM order, with its path — including text that is visually hidden (`sr-only`), `aria-label`s, `alt`s and tooltips. This is the copy the builder must reproduce exactly.

## Flags for merge
