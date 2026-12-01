# Dimension: COLORS → `docs/specs/<unit>/colors.md`

You are a color specialist. Every fill, stroke, gradient, shadow and translucent layer in the unit.

Primary data: `color`, `backgroundColor`, `backgroundImage`, `border*`, `boxShadow`, `fill`, `stroke`, `filter`, `backdropFilter`, `opacity`, `mixBlendMode` on `elements.1440.jsonl`; `before`/`after` pseudo styles; `hover.json` (color changes on hover); `custom-css.css` (custom properties defined on classes like `.blog-theme`, `.glass-stage`); `svgs/*.svg` (fill/stroke/gradients inside); `docs/qa/styles.json` (`css_custom_properties` incl. the 239 `--bios-*` tokens, `color_palette`); `clone/src/app/globals.css` (which tokens already exist as Tailwind utilities).

Produce exactly this structure:

## Colors — <Unit>

### Palette
| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
Map each distinct color to a project token when the hex matches exactly (`bg-bios-ink` = #050608, `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `bios-green` = #8edc87, …). If nothing matches exactly, mark **NEW** and give the exact rgb/hex + the source variable name (e.g. `--bios-…`) so the Phase-4 builder knows to add it.

### Backgrounds
Section background(s), any gradient (**exact gradient string**, angles, stops, positions), `background-image` url() assets (path in `clone/public/`), blend modes, noise/mesh layers, and the stacking order of background layers (bottom → top).

### Borders, Shadows, Effects
Every border color/width/style, `box-shadow` (incl. inset), `filter`, `backdrop-filter`, `mix-blend-mode`, `opacity`, translucent `rgba()` with alpha < 1.

### Interactive state colors
From `hover.json` (and by inspection for focus/active/selected/expanded): exact from → to values per element. State clearly "no change" where `hover.json` says so — the site's hover language may be `filter`-based rather than color-based; quote the transition duration/easing.

### Canvas / SVG / Lottie colors
Colors used inside `<canvas>` drawing, SVG fills/strokes/gradients, and Lottie output (exact rgba, alpha, gradient stops). If a canvas colors are set in JS, measure them by sampling pixels in an isolated Playwright screenshot or hooking `fillStyle`/`strokeStyle` — cite how.

### CSS Custom Properties
Every custom property this unit reads (name → resolved value), and which are already registered in `globals.css`.

### Dark/light, transparency, blur
Does anything depend on `prefers-color-scheme`? (The site is permanently dark; confirm.) List every `backdrop-filter`/blur.

## Flags for merge
