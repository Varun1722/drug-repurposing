## Colors — Vision

Source: `docs/qa/sections/vision/` (`elements.1440.jsonl`, `dom.html`, `svgs/0-2.svg`, `shot-*.png`, empty `hover.json` / `anims.json` / `custom-css.css`), `docs/qa/styles.json`, plus four isolated-Playwright probes against https://ai.bio.xyz/ (scripts and outputs in `scratchpad/vision-colors/`; every run asserted `window.innerWidth`):

- `sample.mjs`: sampled all three live Lottie SVGs every 100 ms for 9.5 s at 1440 (90 frames) and read each layer's `opacity`, `transform`, `stroke`, `stroke-opacity` and `stroke-width`.
- `probe.mjs`: read computed colors, borders, effects, pseudo-elements, `--dl-*` values and `<html data-theme>` at 1440 (with `colorScheme` dark and light), 1024, 768 and 390.
- `hover.mjs`: hovered `li`, `h3`, `p`, `svg` and `h2`, diffing 10 color and effect properties on every element.
- `verify.mjs`: loaded the Lottie JSON extracted from the JS chunk into lottie-web 5.12.2 (cdnjs, `renderer:'svg'`) and re-applied the site's own recolor step (see "Canvas / SVG / Lottie colors"). Stroke colors matched the live DOM exactly, and every opacity keyframe matched the live min/max.

The Lottie JSON came from the site's JS chunk `_next/static/chunks/0199cf37cff15407.js`, modules `92167` (`fold`), `88767` (`chain`) and `13155` (`body`). The recolor and theme code is in chunk `94bf4344c74907c3.js`.

### Palette

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page background (body) | `rgb(5, 6, 8)` = `#050608` | `bg-bios-ink` (`--color-bios-ink`); also `--background` | `<body>`. `html`, `main` and the section itself are `rgba(0,0,0,0)` (transparent), so this shows through. |
| Graphic-tile background | `rgb(5, 6, 8)` = `#050608` (`var(--dl-bg)`) | `bg-bios-ink`, but the source class is `bg-[var(--dl-bg)]` and needs `--dl-bg` (**NEW** custom property, see CSS Custom Properties) | `r0.0.1.{0,1,2}.2.0` (the 84 px / 72 px rounded tile). Same color as the page, so the tile is invisible except for the 8 px corner clip. |
| Heading / row-title text | `rgb(201, 212, 228)` = `#c9d4e4` (`var(--dl-fg)`) | `text-bios-fg` (`--color-bios-fg`); `--foreground` | `r0.0.0` (h2 "The vision: …"), `r0.0.1.{0,1,2}.1.0` (h3 Design / Build / Treat). `-webkit-text-fill-color` is not set to anything else here, so there is no gradient text. |
| Body-copy text | `rgb(147, 154, 166)` = `#939aa6` (`var(--dl-fg-secondary)`) | `text-bios-muted` (`--color-bios-muted`) | `r0.0.1.{0,1,2}.1.1` (the `<p>` under each title). `-webkit-text-fill-color` is also `rgb(147,154,166)`. |
| Index label "01" / "02" / "03" | `rgb(147, 154, 166)` = `#939aa6` (`var(--dl-fg-muted)`) | `text-bios-muted` | `r0.0.1.{0,1,2}.0`, `.0.0` (invisible spacer) and `.0.1.{0,1}` (the two glyph spans). Same value as body copy, but a different variable (`--dl-fg-muted`). |
| Row divider lines | `rgba(201, 212, 228, 0.08)` = `#c9d4e414` (`var(--dl-border)`; alpha is really 20/255 = 0.0784, and Chrome serialises it as 0.08) | `border-bios-border-subtle` (`--color-bios-border-subtle: #c9d4e414`, exact match) | `r0.0.1` `border-top`; `r0.0.1.{0,1,2}` `border-bottom`. Rendered pixel on `#050608` is `rgb(20, 22, 25)`, read from `shot-1440-r0.png` at y=316 and y=433. |
| Lottie stroke: white (default layer color) | `rgb(255, 255, 255)` = `#ffffff` (opacity animated, see below) | Tailwind stock `white` (`--color-white`, `text-white` etc.). No BIOS token. Best kept as a constant in the Lottie component. | Layers `dot-b`, `target`, `wave-low`, `ripple-a/b/c` (unmapped layer names) |
| Lottie stroke: green | `rgb(142, 220, 135)` = `#8edc87` | `text-bios-green` (`--color-bios-green`), exact match | Layers `strand` (Design), `core` (Treat) |
| Lottie stroke: blue | `rgb(66, 168, 212)` = `#42a8d4` | `text-bios-blue` (`--color-bios-blue`), exact match | Layers `dot-a` (Design), `wave-mid` (Build) |
| Lottie stroke: yellow | `rgb(222, 222, 56)` = `#dede38` | **NEW**. Source variable `--pl-yellow` (`#dede38`, defined on the pipeline section) and the hard-coded JS constant `f.yellow`. Not in globals.css. | Layer `wave-top` (Build) |
| Lottie stroke: pink / red tick | `rgb(217, 115, 150)` = `#d97396` | **NEW**. No CSS variable exists for it anywhere in `styles.json`; it is only the JS constant `f.pink: "#D97396"`. | Layer `needle` (Treat), the small tick above the rings |

Also in the source's JS palette but unused in the dark vision graphics: `lime #D3DC4C`, `greenBright #8FD63C` (= `--color-bios-green-bright`). Skip them.

The section has no accent, hover, error or selected colors. Every non-graphic color is one of the four neutral values above.

### Backgrounds

- Section `r0` (`main > *:nth-child(3)`) is transparent: `background-color: rgba(0,0,0,0)`, `background-image: none`. `main` is also transparent with `background-image: none`.
- The visible background is the page `body` at `#050608` (`bodyImg: none`).
- There is no gradient, mesh, noise, image, `url()` asset or blend mode in this unit. Nothing is needed in `clone/public/`.
- Layer stack, bottom to top:
  1. `body` background `#050608`
  2. section (transparent), `ol`, `li` (all transparent, `backgroundColor: rgba(0,0,0,0)`)
  3. tile `div` `bg-[var(--dl-bg)]` = `#050608`, `rounded-md` (8 px), `overflow-hidden`. It clips the SVG to a rounded square.
  4. lottie-web `<svg viewBox="0 0 208 208">`, stroke-only paths (no fills) painted in DOM order (see Lottie section).
- `--radius-md` in the clone resolves to `0.5rem` = 8 px, so `rounded-md` matches the source's computed `borderRadius: 8px`.
- Sanity check on the screenshot: the pixel at (700, 100) is `(5, 6, 8)`, and the tile corner pixels are also `(5, 6, 8)`.

### Borders, Shadows, Effects

| Element (path) | Property | Value |
|---|---|---|
| `ol` (`r0.0.1`), class `mt-8 border-t border-[var(--dl-border)] tablet:mt-12` | `border-top` | `1px solid rgba(201, 212, 228, 0.08)` |
| each `li` (`r0.0.1.{0,1,2}`), class `… border-b border-[var(--dl-border)] …` | `border-bottom` | `1px solid rgba(201, 212, 228, 0.08)` |
| tile (`r0.0.1.N.2.0`) | border | none (`borderTopWidth: 0px`) |
| tile | `border-radius` | `8px` (`rounded-md`) |
| everything | `box-shadow`, `text-shadow`, `filter`, `backdrop-filter`, `mix-blend-mode`, `outline` | all `none` / `normal`. `outline` is `rgb(201,212,228) none 3px`, style none, so it never paints. |
| everything | `::before` / `::after` | none. A scan of all descendants including svg internals found zero pseudo-elements with content. |
| any element | `opacity` | 1. The only sub-1 alpha values are the Lottie layer opacities listed below. |

The divider is a 1 px line at 8 % alpha of `#c9d4e4`. The row list has no card fill, hover fill or shadow.

**Effective Lottie stroke thickness.** The paths use `stroke-width="2"` in a 208-unit viewBox. That is 2 × 84/208 = 0.808 px in the 84 px tile (1440 and 1024) and 2 × 72/208 = 0.692 px in the 72 px tile (768 and 390). This is why the lines look thin and dim. Do not "fix" it by widening strokes.

### Interactive state colors

- `hover.json` is `[]`: extraction found no interactive elements. There are no `a`, `button` or `[tabindex]` elements inside the unit (focusable count 0 at all 5 probe configs), so there are no focus, active or selected states.
- I hovered `li:nth-child(1)`, `li:nth-child(2) h3`, `li:nth-child(3) svg`, `li:nth-child(1) p` and `h2` at 1440 and diffed `color`, `backgroundColor`, `borderTop/BottomColor`, `opacity`, `filter`, `boxShadow`, `transform`, `textDecorationLine` and `cursor` on every descendant. Result: **no change on any hover, and `cursor: auto`**.
- Transitions: computed `transition-property: all` with `transition-duration: 0s` on every element. Nothing animates via CSS, so there is no easing to port.
- No reveal-on-scroll fade. Before scrolling, `h2` and all `li` were already `opacity: 1` with `transform: none`.
- The only non-Lottie motion is the "01/02/03" text scramble (component `o`, `playOnReveal`, `startDelay: 90*i` ms). It swaps glyphs but never changes their color. Every glyph span stays `rgb(147, 154, 166)`. It is not a color effect, and Typography or Components document its timing.
- The Lottie animations are paused or played by the `data-animation-active` attribute on the wrapper. It goes `"false"` to `"true"` when the section is in view (observed at 1440). This affects motion only, not color.

### Canvas / SVG / Lottie colors

There is no `<canvas>`. The three tile graphics are lottie-web SVG-renderer output, so every stroke is `fill-opacity="0"` (no fill), `stroke-linecap="round"`, `stroke-linejoin="round"`, `stroke-width="2"`, `stroke-opacity="1"`.

**Key finding: the Lottie JSON has no colors.** In the extracted JSON every stroke is `c:{a:0,k:[1,1,1,1]}` (white). The site's component recolors a `structuredClone` of the JSON before handing it to the player. Every `st` (stroke) node inside a layer takes that layer's color, chosen by layer name:

```
theme = "dark"            // always dark on the live site, see Dark/light section
base  = { dark: "#ffffff", light: "#0a0a0a" }
dark  = { green:"#8EDC87", blue:"#42A8D4", pink:"#D97396", yellow:"#DEDE38",
          lime:"#D3DC4C", greenBright:"#8FD63C" }
light = { green:"#4a9a38", greenBright:"#58a828", blue:"#2a7fa8", pink:"#b04568",
          yellow:"#6b6b14", lime:"#7a8420" }
layerColor = { strand:"green", "dot-a":"blue", "wave-mid":"blue",
               "wave-top":"yellow", needle:"pink", core:"green" }
for each layer L in animationData.layers:
   hex = layerColor[L.nm] ? dark[layerColor[L.nm]] : base[theme]
   set every shape node with ty === "st" (recursively through .shapes / .it) to c = {a:0, k:[r/255, g/255, b/255, 1]}
```

If the extracted `docs/qa/assets/vision/*.json` are loaded raw, all three graphics render all-white. The clone must include this recolor step.

lottie-web writes each layer as a `<g opacity="…">` (the layer's `ks.o`) containing `<path stroke="rgb(r,g,b)">`. Numbers below are the layer `opacity` attribute, sampled live and cross-checked against the JSON keyframes. All three animations are 208×208, 60 fps, in-point 0, out-point 240, so one loop is 240 frames = 4.0 s. The shape types used are `gr`, `sh`, `el`, `st`, `tr` and `tm` (trim path). There are no fills (`fl`) and no gradients (`gf` / `gs`), so no gradient stops exist anywhere in this unit.

Layers are listed in **DOM (paint) order, bottom to top**. This is the reverse of the JSON order, because lottie-web renders the first layer on top.

**Tile 1, Design (`fold`, svg 0, `r0.0.1.0.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `target` (two white arcs forming a circle) | `rgb(255,255,255)` | Animated 30 → 85 → 85 → 30 (%): keyframes t=0 (30), t=100 (85), t=140 (85), t=240 (30). Easing between keyframes: cubic-bezier(0.55, 0, 0.45, 1), i.e. `o:{x:[.55],y:[0]}`, `i:{x:[.45],y:[1]}`. Live min/max was 0.30 / 0.85. |
| 2 | `strand` (the wave) | `rgb(142,220,135)` = `#8edc87` | 1 |
| 3 | `dot-b` (small circle) | `rgb(255,255,255)` | 1 |
| 4 | `dot-a` (small circle) | `rgb(66,168,212)` = `#42a8d4` | 1 |

**Tile 2, Build (`chain`, svg 1, `r0.0.1.1.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `wave-low` | `rgb(255,255,255)` | 1 |
| 2 | `wave-mid` | `rgb(66,168,212)` = `#42a8d4` | 1 |
| 3 | `wave-top` | `rgb(222,222,56)` = `#dede38` | 1 |

No opacity animation. Motion is scale-y only (`ks.s`), which is Components' territory.

**Tile 3, Treat (`body`, svg 2, `r0.0.1.2.2.0.0.0.0`)**

| Paint order | Lottie layer | Stroke | Layer opacity |
|---|---|---|---|
| 1 | `ripple-c` | `rgb(255,255,255)` | Piecewise-linear (`i:{x:[1],y:[1]}`, `o:{x:[0],y:[0]}`): t0 16.18% → t40 0 → t40 (jump) 75 → t160 0 → t160 (jump) 75 → t240 16.18. Range 0 to 0.75. |
| 2 | `ripple-b` | `rgb(255,255,255)` | t0 45.59% → t80 0 → t80 (jump) 75 → t200 0 → t200 (jump) 75 → t240 45.59. Range 0 to 0.75. |
| 3 | `ripple-a` | `rgb(255,255,255)` | t0 75% → t120 0 → t120 (jump) 75 → t240 75 (hold). Range 0 to 0.75. |
| 4 | `core` (r=6 circle) | `rgb(142,220,135)` = `#8edc87` | 1 |
| 5 | `needle` (short tick, top) | `rgb(217,115,150)` = `#d97396` | 1 |

Ripple scale runs 12 % → 100 % with the same timing and is not a color property. Each ripple's alpha falls in step with it.

**Poster frame (frame 0), computed from the JSON via `verify.mjs`, not sampled live.**

| Tile | Layer opacity at frame 0 |
|---|---|
| Design | `target` 0.30, others 1 |
| Build | all 1 |
| Treat | `ripple-c` 0.1618, `ripple-b` 0.4559, `ripple-a` 0.75, others 1 |

This is the state before the section is first in view (autoplay is off).

**About `docs/qa/sections/vision/svgs/*.svg`.** They are mid-loop snapshots frozen when the section scrolled out of view. For example, `target` is at 0.3118 and the Treat ripples are at 0.109 / 0.382 / 0.669. Do not copy them as static art; they are not the poster frame.

**Verification.** Live sampling covered 90 frames per SVG. `stroke` and `stroke-width` never changed. Only the opacity and transform values listed above varied. The lottie-web rebuild reproduced the live stroke strings and the opacity extremes: Design 0.30 / 0.85; Treat 0.0040 / 0.7427, 0 / 0.7375 and 0.0125 / 0.75 across the three ripple layers.

### CSS Custom Properties

Every custom property the unit reads is a `--dl-*` token. `--dl-*` is the tokens' own namespace; `styles.json` contains exactly these five. All are defined at `:root` with the same value on the section (`getPropertyValue`).

| Name | Resolved value | Used by (verbatim class) | Registered in `clone/src/app/globals.css`? |
|---|---|---|---|
| `--dl-fg` | `#c9d4e4` | `text-[var(--dl-fg)]` (h2, h3) | **No** |
| `--dl-fg-secondary` | `#939aa6` | `text-[var(--dl-fg-secondary)]` (p) | **No** |
| `--dl-fg-muted` | `#939aa6` | `text-[var(--dl-fg-muted)]` (index label) | **No** |
| `--dl-border` | `#c9d4e414` | `border-[var(--dl-border)]` (ol, li) | **No** |
| `--dl-bg` | `#050608` | `bg-[var(--dl-bg)]` (tile) | **No** |

The clone's Tailwind (v4.3.3, compiled locally with `@tailwindcss/node`) emits the right CSS for the source classes as written: `border-[var(--dl-border)]` becomes `border-color: var(--dl-border)`, `text-[var(--dl-fg)]` becomes `color: var(--dl-fg)`, and `bg-[var(--dl-bg)]` becomes `background-color: var(--dl-bg)`. So the class strings port verbatim, provided these five plain custom properties exist. Add them as plain `:root` custom properties (not `@theme` entries), following the `--de-*` precedent in `globals.css`:

```css
:root {
  --dl-bg: #050608;
  --dl-fg: #c9d4e4;
  --dl-fg-secondary: #939aa6;
  --dl-fg-muted: #939aa6;
  --dl-border: #c9d4e414;
}
```

Each equals an existing token (`--color-bios-ink`, `-fg`, `-muted`, `-muted`, `-border-subtle`). The builder may instead write `var(--color-bios-ink)` etc. as the values. The resolved colors are identical either way.

The Lottie colors (`#dede38`, `#d97396`, and the white/green/blue values above) come from JS constants, not CSS variables. Put them in a `const` map in the Lottie component rather than in CSS.

### Dark/light, transparency, blur

- The site is permanently dark. The served HTML has `<html lang="en" data-theme="dark" …>` hard-coded. It was confirmed with `curl`, and again live, with Playwright `colorScheme: "dark"` and `"light"`. Both gave the same `data-theme="dark"`, `color-scheme: dark`, the same computed colors, and the same `stroke` values.
- Nothing in this unit depends on `prefers-color-scheme` at render time.
- The Lottie component does contain an unused light branch. It reads `document.documentElement.dataset.theme`, then `localStorage["bios-theme"]`, then `prefers-color-scheme`, and starts with the state `"dark"`. In light mode it would use the `light` palette above and base stroke `#0a0a0a`. It is unreachable on the live site (no toggle, and `data-theme` is hard-coded), and I confirmed via `verify.mjs` that the JSON recolors to those values. The clone should hard-code the dark map and drop the theme detection.
- Transparency and blur: no `backdrop-filter`, `filter`, blur or `mix-blend-mode` anywhere in the unit (scanned every descendant at rest). The only translucent values are the 8 % divider and the animated Lottie layer opacities.

## Flags for merge

1. **Components / Lottie**: the extracted JSON is all white. Apply the layer-name recolor above, or the graphics will be monochrome. The JSON lives in `_next/static/chunks/0199cf37cff15407.js` (modules 92167 `fold`, 88767 `chain`, 13155 `body`) as JS object literals with unquoted keys. The player is `lottie-react`, dynamically imported with `ssr:false`, with `autoplay:false` and `loop: !reducedMotion`. It is played and paused by `data-animation-active`. Timing and control belong in the Components fragment.
2. **New colors needed**: `#dede38` (= `--pl-yellow`, which the pipeline unit probably also uses) and `#d97396`. Neither is in `globals.css`. Because they are JS constants in the source, a component-level map is enough.
3. **New CSS custom properties needed**: the five `--dl-*` above. Without them every `text-[var(--dl-…)]` and `border-[var(--dl-border)]` class in the ported markup resolves to nothing.
4. **Tile background equals page background** (`#050608` on `#050608`). Do not add a border or fill to the tile. Its only visible effect is the 8 px clip.
5. **Not verified**: the exact pre-scroll poster frame on the live page. I derived frame 0 from the JSON, and the live SVGs were not read before activation. Also, `--dl-*` light-mode overrides were not tested (`--bios-light-*` tokens exist in `styles.json`), which is irrelevant given the permanent dark theme.
6. **Layout / spacing**: at 390 and 768 the tile shrinks to 72 px (`max-w-[72px]`, no `tablet:` at under 800 px). At 390 it is left-aligned below the text and is not right-aligned. Colors are identical at all four viewports.
