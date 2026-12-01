## Colors — Hero

Unit `hero` = `#hero > section.glass-stage` on https://ai.bio.xyz/ (1440×802 @1440).
Sources: `docs/qa/sections/hero/{elements.*.jsonl,hover.json,anims.json,custom-css.css,dom.html,svgs/0.svg}`, the
site's compiled CSS (`/_next/static/chunks/013e21c4b4e5cbda.css`, read for `:root`, `[data-theme=light]`, `.glass-stage`,
`.hero-*`) and the site's own JS chunk (`chunks/94bf4344c74907c3.js`, modules 79431 / 5376 / 74100 / 38620 / 96115) —
read to extract the colour *algorithms*, not pasted. Everything measured in isolated headless Chromium (Playwright):
`WebGL2RenderingContext.uniform4fv('u_colors')` capture, `CanvasRenderingContext2D` hooks on the rain canvas
(`fillRect/fillText/addColorStop`), computed-style/hover/focus probes, layer-isolation screenshots and a synthetic
blend-mode test. Element paths (`r0.…`) are from `elements.1440.jsonl`.

**Big picture (read this first).**
1. There is **no image, no CSS background-image, no noise/grain** in the hero. The whole "aurora" is (a) a **WebGL
   Paper-Shaders `MeshGradient`** whose 8 colours are **re-sampled every frame from `/hero-matrix-field.png`** and slowly
   drift **green → blue → green over a 149.6 s cycle**, (b) a **2-D canvas of vertical "matrix rain" streaks** whose colours
   are sampled from the *same PNG*, (c) a CSS **fog** gradient, (d) a CSS **radial vignette**, (e) an SVG **outline motif**
   with a travelling white glint. `/hero-matrix-field.png` is **never painted** — it is decoded in an offscreen
   160×90 canvas and used only as a colour lookup table (see Canvas section).
2. A static screenshot (`shot-1440-r0.png`) only shows the **green phase** (blue amount ≈ 0.02–0.1). After ~30 s the mesh
   turns steel-blue and by ~90 s is saturated blue (#0b67ff-ish). The clone must reproduce the drift, not just the
   first frame.
3. `mix-blend-mode: screen` (rain canvas) and `overlay` (symbol svg) are **visual no-ops** in this DOM (each sits in an
   isolated stacking context with a transparent backdrop) — proven below. Keep the wrapper structure exactly so they
   stay no-ops.

### Palette

Legend: **NEW** = not in `clone/src/app/globals.css`. The site aliases three hero-scoped variables (`--glass-stage-bg|fg|muted`,
see CSS Custom Properties) and all hero classes read those; port the classes verbatim and define the three variables.

| Role | Exact value | Existing token / utility in globals.css (or NEW) | Used on (paths) |
|---|---|---|---|
| Section base background (`--glass-stage-bg`) | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` / `--color-bios-ink` (exact) | `r0` (`.glass-stage`, computed `backgroundColor: rgb(5, 6, 8)`); end stop of vignette; source colour of card bg; focus-ring offset |
| Foreground / primary text (`--glass-stage-fg`) | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` / `--color-bios-fg` (exact) | h1 letters `r0.1.0.0.0.1.<row>.0.0.<word>.<letter>` (each `.hero-letter`, computed `color: rgb(201, 212, 228)`); sr-only `r0.1.0.0.0.0`; subhead `r0.1.0.0.1`; card title `r0.1.0.1.0.0.1.0.0.1.0`; chevrons `r0.1.0.1.0.0.1.1.0.0` and `r0.1.0.1.0.0.1.1.2.0`; border/hover mixes |
| Muted text (`--glass-stage-muted`) | `color-mix(in srgb, #c9d4e4 48%, transparent)` → `rgba(201, 212, 228, 0.48)` (computed `color(srgb 0.788235 0.831373 0.894118 / 0.48)`; `-webkit-text-fill-color` same) | **NEW** (do **not** substitute `text-bios-muted` = `#939aa6`, which is opaque and a different colour) | "FEATURED NEWS" label `r0.1.0.1.0.0.0.0`; excerpt `r0.1.0.1.0.0.1.0.0.1.1`; svg base stroke colour |
| Card / stepper glass fill | `color-mix(in srgb, #050608 55%, transparent)` → `rgba(5, 6, 8, 0.55)` (computed `color(srgb 0.0196078 0.0235294 0.0313726 / 0.55)`) | **NEW** | card `a` `r0.1.0.1.0.0.1.0`; stepper wrapper `r0.1.0.1.0.0.1.1` |
| Card / stepper border, divider (rest) | `color-mix(in srgb, #c9d4e4 16%, transparent)` → `rgba(201, 212, 228, 0.16)` (computed `color(srgb 0.788235 0.831372 0.894118 / 0.16)`) | **NEW** (`border-bios-border` = `#c9d4e41f` ≈ α 0.122, `border-bios-border-strong` = `#c9d4e42e` ≈ α 0.180 — neither equals 0.16) | 1px border on `r0.1.0.1.0.0.1.0` and `r0.1.0.1.0.0.1.1`; divider `r0.1.0.1.0.0.1.1.1` (`h-px` `backgroundColor`, same value) |
| Card border (hover) | `color-mix(in srgb, #c9d4e4 32%, transparent)` → `rgba(201, 212, 228, 0.32)` | **NEW** | `r0.1.0.1.0.0.1.0:hover` |
| Stepper button hover fill | `color-mix(in srgb, #c9d4e4 12%, transparent)` → `rgba(201, 212, 228, 0.12)` | **NEW** (≈ `bg-bios-border` but that is α 0.1216; keep the arbitrary value from the class) | `r0.1.0.1.0.0.1.1.0:hover`, `r0.1.0.1.0.0.1.1.2:hover` |
| Focus ring (buttons) | ring `#ffffff` 2px, offset 2px filled `#050608` → computed `box-shadow: rgb(5,6,8) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` | ring = Tailwind `white`; offset `#050608` = `bios-ink` (classes port verbatim) | `r0.1.0.1.0.0.1.1.0`, `r0.1.0.1.0.0.1.1.2` (`focus-visible:`) |
| Vignette centre stop | `color-mix(in srgb, #050608 28%, transparent)` → `rgba(5, 6, 8, 0.28)` | **NEW** | `r0.0.2` |
| Fog gradient stops | `rgba(118, 196, 120, 0.16)` (0%), `rgba(118, 196, 120, 0.06)` (24%), `rgba(0, 0, 0, 0)` (44%) | **NEW** (`#76c478`) | `r0.0.1.0.1` `.hero-matrix-fog` |
| Symbol base stroke | `stroke: var(--glass-stage-muted)` (α .48) × `stroke-opacity: .55` → effective `rgba(201, 212, 228, 0.264)` | uses NEW muted | `svgs/0.svg` path #1 (in `r0.0.3.0.0.0`) |
| Symbol glint stroke | `url(#bios-glance)`: white `#ffffff`, stop-opacity `0 / 0 / 1 / 0 / 0` at offsets `0 / .38 / .5 / .62 / 1` | **NEW** (inline in the svg) | `svgs/0.svg` path #2 |
| Mesh fallback palette | `bg #050608`, `panel #1A1C20`, `warm #360B06`, `green #8EDC87`, `blue #42A8D4` | `bios-ink`, `bios-panel`, **`#360b06` NEW**, `bios-green`, `bios-blue` | only the 4-colour pre-load fallback (≈ first 0.1–0.5 s) |
| Blue drift target (mesh + rain) | `[38, 92, 236]` = `#265cec` | **NEW** | mesh colours and every rain colour (`BLUE_TARGET`) |
| Green-shift target | `[56, 198, 92]` = `#38c65c`, luminance cap 210 | **NEW** | mesh + rain sampler (`greenShift`, see Canvas) |
| Rain constants (fallback / pane colours) | head `[140,232,132]` `#8ce884`; trail `[110,200,112]` `#6ec870`; pane `[96,200,110]` `#60c86e`; pane highlight `[178,244,168]` `#b2f4a8` | **NEW** | rain canvas (`r0.0.1.0.0`) — see Canvas section for which are used when |
| Foreground chevron / title (unchanged on hover) | `#c9d4e4` | `text-bios-fg` | buttons, card title — **no** colour change on hover |

The main mesh/rain colours are **computed at runtime**, not fixed hex — the tables and algorithm in
"Canvas / SVG / Lottie colors" are the source of truth. A machine-readable timeline is in
`docs/qa/assets/hero/mesh-colors-timeline.json` (colours every 5 s over one full cycle).

### Backgrounds

Layer stack, **bottom → top**, all inside `#hero > section.glass-stage` (`relative isolate`). The four background layers
live in one wrapper `r0.0` = `.hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden`
(full-bleed = viewport width; 1440×802 @1440).

| # | Element / path | Exact class / CSS | Colour content |
|---|---|---|---|
| 0 | `r0` `section.glass-stage` | `.glass-stage { background: var(--glass-stage-bg); color: var(--glass-stage-fg); transition: background-color .3s, color .3s }` | flat `#050608`. Visible on its own before the load-in fade completes. |
| — | `r0.0` `.hero-load-in` wrapper | `@keyframes hero-load-in { 0% {opacity:0} 100% {opacity:1} }`; `animation: 2.6s cubic-bezier(0.4,0,0.2,1) 0s 1 normal both running hero-load-in; will-change: opacity` (`prefers-reduced-motion: reduce` → `animation: none`) | fades **all 4 layers below together** from #050608 to full effect over 2.6 s |
| 1 | `r0.0.0` `absolute inset-0 z-[1]` → `r0.0.0.0` `[data-hero-mesh] pointer-events-none absolute inset-0 z-1` → `r0.0.0.0.0` `div[data-paper-shader] style="width:100%;height:100%"` → `r0.0.0.0.0.0` `<canvas>` | Paper wrapper CSS (injected): `[data-paper-shader]{isolation:isolate;position:relative} [data-paper-shader] canvas{contain:strict;display:block;position:absolute;inset:0;z-index:-1;width:100%;height:100%}`. Canvas backing store 2880×1604 @1440 (always 2× CSS: Paper `minPixelRatio = 2`; 2048×1604 @1024, 1536×1852 @768, 780×1492 @390). | WebGL mesh gradient, 8 sampled colours, drifting green→blue (see Canvas). Opaque-ish: shader outputs alpha 1 (all colour alphas are 1). |
| 2 | `r0.0.1` `absolute inset-0 z-[2]` → `r0.0.1.0` `.hero-matrix-morph absolute inset-0` | `.hero-matrix-morph { opacity:0; animation: 24s ease-in-out 0s infinite normal none running hero-matrix-morph }`; `@keyframes hero-matrix-morph { 0%,10% {opacity:0} 35%,65% {opacity:1} 88%,100% {opacity:0} }`; paused when `[data-animation-active="false"]`; `prefers-reduced-motion: reduce` → `opacity:1; animation:none` | group opacity envelope for rain + fog (below). Timeline: 0–2.4 s hidden; 2.4→8.4 s ease-in-out 0→1; 8.4–15.6 s fully visible; 15.6→21.12 s ease-in-out 1→0; 21.12–24 s hidden. The **fog fades with the rain** (it is inside the group). |
| 2a | `r0.0.1.0.0` `canvas.hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full` (`data-animation-canvas="hero-matrix"`) | `.hero-matrix-rain { z-index:1; mix-blend-mode: screen }` (visual no-op, see Effects). Backing store 1440×802 @1440 at DPR 1 (`min(devicePixelRatio, tier.dprMax)`). | vertical streaks + faint translucent "panes"; colours from the PNG (see Canvas). **Absent at viewport ≤767 px** (tier `low` → `enableMatrixRain:false`: the whole `hero-matrix-morph` div incl. fog is not rendered at 390). |
| 2b | `r0.0.1.0.1` `div.hero-matrix-fog pointer-events-none absolute inset-0` | `.hero-matrix-fog { z-index:2; background: linear-gradient(rgba(118, 196, 120, 0.16) 0%, rgba(118, 196, 120, 0.06) 24%, rgba(0, 0, 0, 0) 44%) }` (default direction = `to bottom`; stops are % of the section height: 0 / 192 px / 353 px @802) | a soft green wash across the top 44 % (α .16 → .06 → 0) |
| 3 | `r0.0.2` | `absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]` → `radial-gradient(ellipse 80% 70% at 50% 50%, rgba(5,6,8,0.28), rgb(5,6,8))` (Chrome serialises it as `radial-gradient(80% 70%, color(srgb 0.0196078 0.0235294 0.0313726 / 0.28), rgb(5, 6, 8))`) | dark vignette. Ellipse radii = 80 % × 70 % of the box: 1152 × 561 px @1440×802 (312 × 522 @390×746). α grows linearly 0.28 → 1 from centre to the ellipse; at 1440×802 the edge midpoints are α ≈ 0.73 (left/right) and ≈ 0.79 (top/bottom); corners ≈ 0.96. |
| 4 | `r0.0.3` `absolute inset-0 z-[4]` → `.hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center` → `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto` (`style="aspect-ratio:29 / 32; transform:translate(-45.4%, -50.3%)"`) → svg | see "SVG colors". `.hero-symbol-backdrop svg { mix-blend-mode: overlay; animation: 200s linear 0s infinite normal none running hero-symbol-spin }` (visual no-op). | 1 px outline of the BIOS symbol, rotating 360° / 200 s |
| 5 | `r0.1` `relative z-[5] …` | content layer | text, card, stepper (see Palette) |

Notes for the builder:
- **No `background-image: url()`** anywhere in the hero; **no noise/grain layer** (`grainMixer: 0`, `grainOverlay: 0`).
- **No CSS `filter`, `backdrop-filter` (other than the card blur), or `box-shadow` (other than the focus ring).**
- Stacking contexts matter: `r0.0.1` (z-2), `r0.0.3` (z-4), the animated `hero-matrix-morph`, the `hero-load-in` wrapper (opacity animation + `will-change`), the transformed symbol div and the Paper wrapper (`isolation:isolate`) each isolate their children. That is why the two blend modes do nothing.
- The section's `background` and `color` transition `0.3s` (`transition: background-color 0.3s, color 0.3s`) — only observable if the theme variables change (never, see Dark/light).

### Borders, Shadows, Effects

| Element (path) | Property | Exact value |
|---|---|---|
| Card `a` `r0.1.0.1.0.0.1.0` | `border` | `1px solid rgba(201, 212, 228, 0.16)` on all four sides (`border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]`) |
| | `background-color` | `rgba(5, 6, 8, 0.55)` (`bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)]`) |
| | `backdrop-filter` | `blur(12px)` (`backdrop-blur-md`, `--blur-md: 12px`) — blurs the mesh/rain/vignette/svg layers behind it |
| | `border-radius` | `14px` (`rounded-xl`), `overflow: hidden`, `padding: 8px` |
| Stepper wrapper `r0.1.0.1.0.0.1.1` | same border, bg, backdrop-filter, radius | identical to the card (`1px solid rgba(201,212,228,.16)`, `rgba(5,6,8,.55)`, `blur(12px)`, `14px`) |
| Stepper divider `r0.1.0.1.0.0.1.1.1` | `height: 1px; background-color` | `rgba(201, 212, 228, 0.16)` |
| Stepper buttons `r0.1.0.1.0.0.1.1.0` / `.2` | rest `background-color` | `rgba(0, 0, 0, 0)` (transparent) |
| | focus-visible | `box-shadow: 0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (`focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]`), **plus** the UA `outline: auto 1px` (measured computed `outline: rgb(201, 212, 228) auto 1px`, offset 0). Do **not** add `outline-none`. |
| Card link `r0.1.0.1.0.0.1.0` | focus-visible | UA outline only (measured `outline: rgb(201, 212, 228) auto 1px`, offset 1px, no box-shadow). No `focus-visible:` classes on the link. |
| Thumbnail `r0.1.0.1.0.0.1.0.0.0` | `border-radius` | `8px` (`rounded-md`), `overflow:hidden`; the `<img>` has no overlay, tint, filter or opacity change (`filter: none; opacity: 1`) |
| Rain canvas `r0.0.1.0.0` | `mix-blend-mode` | `screen` — **no visual effect** (verified) |
| Symbol svg `r0.0.3.0.0.0` | `mix-blend-mode` | `overlay` — **no visual effect** (verified) |
| Rain group `r0.0.1.0` | `opacity` | animated 0 ↔ 1 (see Backgrounds) |
| Background wrapper `r0.0` | `opacity` | 0 → 1 over 2.6 s on load |
| Text (all) | `text-shadow`, `filter`, `mix-blend-mode`, `opacity` | none / none / normal / 1 (h1/subhead/card/etc. carry only the load-in entrance animations, which animate `opacity` 0→1 and `transform`, not colour) |

**Blend-mode proof (synthetic replica of the exact nesting: opaque green base → `z-2` wrapper → animated-opacity group → `mix-blend-mode:screen` child; and `z-4` wrapper → `overlay` child; 50 % alpha bars).** Pixel results are identical for
`screen`/`overlay` vs `normal` in all four variants (with/without the opacity animation and the `will-change` wrapper): rain bar `(100,186,111)`, symbol bar `(131,176,159)` — the plain source-over values. Additionally, on the live page toggling `.hero-matrix-rain` / `.hero-symbol-backdrop svg` to `normal` produced no difference above frame-to-frame noise. → In the clone either keep both blend modes (harmless) or drop them, **but keep the wrapper stacking contexts**; if the wrappers are flattened the blends become live and the hero will look wrong.

**Other translucent layers (α < 1)**, all listed for completeness: vignette `rgba(5,6,8,0.28→1)`; fog `rgba(118,196,120,0.16/0.06/0)`; card & stepper fill `rgba(5,6,8,0.55)`; borders/divider `rgba(201,212,228,0.16)` (hover 0.32); muted text `rgba(201,212,228,0.48)`; symbol stroke `rgba(201,212,228,0.264)`; rain pane/streak alphas (Canvas section).

### Interactive state colors

`hover.json` (only 2 distinct interactive class strings exist; the two stepper buttons share a class string, so one entry covers both):

| Element | Property | Rest → Hover | Transition |
|---|---|---|---|
| Card link `r0.1.0.1.0.0.1.0` | `border-top/right/bottom/left-color` | `rgba(201,212,228,0.16)` (`color(srgb 0.788235 0.831372 0.894118 / 0.16)`) → `rgba(201,212,228,0.32)` (`color(srgb 0.788235 0.831373 0.894118 / 0.32)`) | `transition-colors` = `0.15s cubic-bezier(0.4, 0, 0.2, 1)` (measured computed `transitionDuration: 0.15s`, `transitionTimingFunction: cubic-bezier(0.4, 0, 0.2, 1)`) |
| Card link | `background-color` | unchanged, stays `rgba(5,6,8,0.55)` | — |
| Card title / excerpt / label | `color` | **no change** (`hover.json` shows only the border) | — |
| Thumbnail `<img>` | colour | **no colour change**. Hover effect is `group-hover:scale-[1.04]` with `transition-transform duration-500` (measured `transition-duration: 0.5s`). `hover.json` reports nothing for it (Tailwind v4 `scale-*` uses the individual `scale` property, not `transform`; measured `transform: none`). Not a colour matter; Components agent should verify the scale. | 0.5 s (default easing `cubic-bezier(0.4,0,0.2,1)`) |
| Stepper buttons `r0.1.0.1.0.0.1.1.0` / `.2` | `background-color` | `rgba(0,0,0,0)` → `rgba(201,212,228,0.12)` (`color(srgb 0.788235 0.831373 0.894118 / 0.12)`) — measured after 400 ms hover | same `0.15s cubic-bezier(0.4,0,0.2,1)` |
| Stepper buttons | `color` (chevron) | unchanged `#c9d4e4` | — |
| Stepper wrapper / divider | any | no change | — |

Focus / active / selected (by inspection + measured): buttons — `focus-visible` ring as in Effects; card link — UA outline only; no `:active` colour classes; no selected/expanded state (the carousel item change only replays `hero-featured-in-right` / `hero-featured-in-left`: `0.62s cubic-bezier(0.65,0,0.35,1) both`, `opacity 0→1` with `translate(±32px)→0`; no colour change; `hero-featured-in-left` is `0%{opacity:0;transform:translate(-32px)} to{opacity:1;transform:translate(0)}`).
h1, subhead, label, canvases, svg: not interactive, no hover/focus colours. The canvases are `pointer-events-none`.

### Canvas / SVG / Lottie colors

No Lottie in this unit. Three colour engines: WebGL mesh, 2-D rain canvas, SVG.

#### A. Mesh canvas (`r0.0.0.0.0.0`) — Paper Shaders `MeshGradient`

- Component: `@paper-design/shaders-react` `MeshGradient` (npm latest at time of writing: `0.0.81`; the site's bundled fragment shader is identical to that package's `mesh-gradient` shader — same `u_colors[10]`, `firstFrameOffset = 41.5`, `pow(dist, 3.5)`). Props: `speed={0.6 * (active ? 1 : 0)}`, `colors={<8 hex strings, updated ≤30 fps>}`, `distortion={0.9}`, `swirl={1}`, `grainMixer={0}`, `grainOverlay={0}`, `style={{width:'100%',height:'100%'}}`; other props default (`fit: "contain"`, `scale: 1`, `rotation: 0`, offsets 0, `originX/Y: .5`). Captured live uniforms: `u_distortion 0.9, u_swirl 1, u_grainMixer 0, u_grainOverlay 0, u_fit 1, u_scale 1, u_pixelRatio 1, u_resolution [2880,1604], u_colorsCount 8` (4 only before the PNG loads).
- The site holds `colors` in React state and recomputes them in a rAF loop throttled to ≥33 ms (~30 fps): `t += (now - prev)/1000` (real seconds since mount while `data-animation-active="true"`), `colors = sampleFieldMeshColors(t, samples)`. When `prefers-reduced-motion` the colours are computed once at the current `t` (0 on first paint) and `speed` is 0.
- **Colour source**: `samples` = `getImageData` of `/hero-matrix-field.png` drawn to a **160×90** offscreen canvas (`drawImage(img, 0, 0, 160, 90)`, `willReadFrequently`). Until it loads (≈0.1–0.5 s) the **4-colour fallback** is used.

Implementable algorithm (dark theme only; ported 1:1 from the site and **validated against live `u_colors` captures — exact match, L1 error 0–1 over 8 colours at three time points**):

```
BLUE_TARGET = [38, 92, 236]
blueAmount(t)   = 0.85 * (0.5 + 0.5 * sin(0.042 * t + 4.2))          // 0 … 0.85, period 149.6 s
POINTS = [[.50,.05],[.16,.22],[.46,.28],[.74,.25],[.30,.52],[.62,.50],[.40,.74],[.50,.93]]   // (x,y) in 0..1 of the 160x90 sample image

pixel(S, x, y) = S.data at ( round(clamp01(x)*(159)), round(clamp01(y)*(89)) )          // nearest, RGB only
greenShift([r,g,b], isTop):
    mx=max(r,g,b); mn=min(r,g,b)
    a = min(1, max(0, (mx+mn)/2/255 - 0.45) * (1 - (mx==0 ? 0 : (mx-mn)/mx)) * (isTop ? 1.1 : 2.6))
    o = r + (56  - r)*a ;  l = g + (198 - g)*a ;  u = b + (92 - b)*a
    if isTop:  l = min(255, l + 12)
    else:      m = max(o,l,u); if m > 210: o,l,u *= 210/m
    return [o,l,u]
toBlue(c, k)   = c + (BLUE_TARGET - c) * k                      // per channel
saturate(c, s) = avg + (c - avg) * s   (per channel, clamp 0..255, avg = mean(r,g,b))

meshColors(t, S):                                               // returns 8 hex strings, in POINTS order
    k = blueAmount(t)
    for i, (px,py) in POINTS:
        x = px + 0.06  * cos(0.08 * t + 1.3 * i)
        y = py + 0.045 * sin(0.10 * t + 0.7 * i)
        s = 1.62 + 0.12 * sin(0.18 * t + i)
        rgb = saturate( toBlue( greenShift( pixel(S, x, y), i == 0 ), k ), s )
        out[i] = '#' + hex2(round(r)) + hex2(round(g)) + hex2(round(b))

fallbackColors(t)   // only while S == null (also the very first render, t=0)
    o = .5+.5*sin(.125*t+2); l = .22+.28*sin(.067*t+1.7); u = .12+.2*sin(.044*t+3.1)
    return ['#050608', mix('#1A1C20','#360B06', .08+.06*o), mix('#1A1C20','#8EDC87', l), mix('#8EDC87','#42A8D4', u+o*.15)]
    // at t=0: ['#050608', '#1e1a1c', '#547c53', '#79ce9c']
```
(`mix(a,b,f)` = per-channel `round(a + (b-a)*f)`.)

Base sample colours (PNG at 160×90, un-shifted, `t=0` point positions): p0 `(235,240,238)`, p1 `(131,167,167)`, p2 `(93,100,62)`, p3 `(86,115,99)`, p4 `(68,76,36)`, p5 `(52,68,30)`, p6 `(24,35,15)`, p7 `(2,6,6)`.
Exact colours passed to the shader (8 per row, order p0…p7; full 5 s-step timeline in `docs/qa/assets/hero/mesh-colors-timeline.json`):

| t (s) | blueAmount | colours |
|---|---|---|
| 0 | 0.055 | `#72fba3 #5aaa7b #6c7e22 #386248 #2c3f1f #153222 #1d311b #081d1d` |
| 10 | 0.002 | `#79ffa3 #58a78c #6c7b24 #4f7a63 #3f5815 #25421c #1c3b06 #0a1b0e` |
| 20 | 0.023 | `#7cf4a8 #5cc095 #678142 #5a9a81 #3a5b16 #2e4417 #172f1b #010b0e` |
| 30 | 0.113 | `#6eebad #48cc98 #617d6d #4d8990 #42522e #163335 #102c27 #000c28` |
| 40 | 0.258 | `#4fdac2 #35b9b8 #377289 #316773 #1a4158 #0e3459 #082c57 #001c5c` |
| 50 | 0.432 | `#39b7dc #3192cd #2b64a2 #1c57a7 #083b8f #003392 #01328e #002687` |
| 60 | 0.605 | `#2e94ee #2173ea #1454cc #0952d8 #003cc4 #0948c0 #063eb7 #0033b6` |
| 75 | 0.797 | `#076cff #0359ff #0853ff #0955fe #0c4eed #0047f5 #0041fd #003dff` |
| 90 | 0.847 | `#0b67ff #0b60ff #0e58ff #0058ff #0049ff #0046ff #0045ff #0042fa` |
| 105 | 0.734 | `#147cff #0371ff #1056f8 #0752f2 #0a4bdf #0245dc #003fe1 #0039ed` |
| 120 | 0.503 | `#31a8e8 #2986e0 #2159a6 #1b5aae #0d46ab #003cab #0338a1 #03329f` |
| 135 | 0.242 | `#5fcfc4 #4080a3 #285c6d #2c6d8d #1a405b #2d515d #113251 #082254` |
| 149.6 | 0.055 | `#71fba8 #51ac98 #64815a #558e82 #475926 #1d3b27 #11291a #041119` (= start of the next cycle) |

Pixel-level truth: the shader is an inverse-distance-weighted blend (`dist^3.5`) of the 8 colours at 8 Lissajous-moving points, warped by `distortion 0.9` and `swirl 1`; the colour *positions* are handled entirely by the library — the builder only feeds `colors`. Because `fit: contain` with a 1:1 box, the colour field is laid out in a centred square of side `min(w,h)` (802 px @1440) and extends beyond it, which is why the blobs cluster in the centre and the edges fall to near-black under the vignette.

Reference composite pixel values from `shot-1440-r0.png` (green phase; **time-dependent**, use only for order-of-magnitude QA; the section, nav hidden, at scrollTop 0): `(720,401) #50a87d`, `(560,420) #438e67`, `(1100,401) #225647`, `(300,401) #1e3636`, `(850,300) #1a3532`, `(792,700) #27513f`, `(720,60) #11241f`, `(100,100) #0e1d1a`, `(1340,100) #080d10`, `(100,700) #080e0e`, `(1340,700) #0b1010`, corners `#091010`. At 390 the mesh is nearly black-green (`(195,373) #0a190f`, `(340,700) #080b09`) because the square colour box is only 390 px wide.

#### B. Rain canvas (`r0.0.1.0.0`, `data-animation-canvas="hero-matrix"`)

Draws every frame (`clearRect` → panes → streaks). Colours are **derived from the same PNG samples**, so they share the green-shift/blue-drift functions above. Time `T` = its own accumulated seconds (`+= min(dt, 0.1)` per frame, starts 0; blue amount `k = blueAmount(T)`), frame throttle 33 ms (`high` tier) / 45 ms (others). Dark theme constants:
`HEAD=[140,232,132]`, `TRAIL=[110,200,112]`, `PANE=[96,200,110]`, `PANE_HI=[178,244,168]` — each passed through `toBlue(c, k)` (so e.g. with `k=0.0536` measured panes are `rgba(92.89, 194.21, 116.76, …)` and highlights `rgba(170.49, 235.85, 171.65, …)` — **matches `toBlue` exactly**). `HEAD`/`TRAIL` are only used if the PNG sample fails to load; normally head/trail colours come from `sampleStreak`.

```
sampleStreak(S, xFrac, yFrac, T, sat = 1.66):                       // yFrac = clamp01(3*rowIndex / canvasHeight)
    return saturate( toBlue( greenShift(pixel(S, xFrac, yFrac), yFrac < 0.12), blueAmount(T) ), sat )

// 1) panes (14 @ medium tier, 28 @ high, 0 @ low; deterministic hash of index): each is a vertical strip x∈[px, px+w], w = 12 + rand²·92 px
[a,o,l] = toBlue(PANE, k);  [u,c,h] = toBlue(PANE_HI, k)
for pane d:  p = .5 + .5*sin(T*d.speed + d.phase)                     // d.speed = .12+.4*rand
    A = (.045 + .11*p)                                                  // 0.045 … 0.155
    fillRect(d.x, 0, d.w, H) with linear gradient (0→H):  0: rgba(a,o,l,0), d.mid (.3–.7): rgba(a,o,l,A), 1: rgba(a,o,l,0)
    gy = ((T*(.05+.12*d.speed) + d.phase) % 1.4 - .2) * H ;  hw = .2*H ; B = .05 + .07*p       // 0.05 … 0.12
    fillRect(d.x, gy-hw, d.w, 2*hw) with gradient: 0: rgba(u,c,h,0), .5: rgba(u,c,h,B), 1: rgba(u,c,h,0)

// 2) streaks: column i at x = 3*i px, each 3.6 px-high segments every 3 px going up from head row; length 14…83 rows; speed 12…42 rows/s
f = .8 (head alpha) ; g = .3 (trail alpha)
for stream a (sorted by depth): xFrac = x/W ; yFrac = clamp01(3*floor(a.y)/H)
    T0 = sampleStreak(S, xFrac, yFrac, T)            // 1.66 saturation
    R  = sampleStreak(S, xFrac, yFrac, T, 1.5)       // trail colour (1.5 saturation)
    HEADRGB = T0 + (255 - T0) * ((.42 + .32*(1-yFrac)) * (.7 + .3*a.depth))       // lerp toward WHITE
    for seg t = 0..length:
        alpha = (t==0) ? min(1, f * (a.sparkle ? 1.08 : 1)) : g * (1 - t/length)^1.7
        alpha *= (.78 + .22*noise(a.seed + t, floor(30*T) + 7)) * (.5 + .5*a.depth) ; skip if alpha < .012
        depthScale = (.82 + .28*a.depth)  (head)   |  (.85 + .3*noise(a.seed+3t, floor(30*T)+2)) * (.82 + .28*a.depth)  (trail)
        globalAlpha = alpha ; fillStyle = rgb(round(baseRGB*depthScale))  // base = HEADRGB for t==0 else R
        if head && a.sparkle && tier != low:  fillText(random glyph from "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ0123456789ACGTアカサタナハマ", x-.5, y) with font "600 4px ui-monospace, SFMono-Regular, Menlo, monospace"
        else fillRect(x, y, (head ? 1.8 : 1.2) * (.75 + .7*a.depth), 3.6)
```

**Measured (frame 8, 1440×802, tier `high`, 14 632 draws)** — for QA: head segments (α ≥ 0.3; 330 of them) have α 0.32–0.79 (median 0.55) and colours R 62–237 / G 70–255 / B 77–252 (per-channel medians `138 / 151 / 137`); trail segments have α 0.012–0.283 (median 0.08) and colours R 0–154 / G 5–255 / B 15–215 (per-channel medians `40 / 64 / 37`). Head-colour formula validated against measured `fillStyle`s: median L1 error 0.9, 90th percentile 1.7 (max 25 on a few outliers). Sparkle glyphs: `fillText` colours like `#70826e`, `#546260`, `#5c6558` at α 0.35–0.43 (≈ desaturated head colour). The typical overall look: dim green-teal 1–3 px vertical hairlines, brighter (near-white-green) 1–2.6 px "heads" with occasional glyphs, slowly fading in/out with the 24 s morph envelope.

Tier facts that affect colour density (not hue): `low` (viewport ≤767 px, <6 cores, <6 GB, save-data) = **no rain, no fog**; `medium` (<10 cores or <8 GB) = 14 panes, stride 2, ≤520 streams, DPR≤1.25; `high` = 28 panes, stride 1, ≤1100 streams, DPR≤1.5. Playwright on the extraction host resolves to `high`. `prefers-reduced-motion: reduce` = rain enabled but drawn once (static frame at T=0), morph `opacity:1`, load-in disabled.

#### C. SVG motif (`svgs/0.svg` → `r0.0.3.0.0.0`, `viewBox 0 0 29 32`, `fill="none"`)

- `<title>BIOS symbol</title>`, `aria-hidden="true"`; two `<path>` elements with **identical `d`** (single closed blob-curve outline), both `stroke-width="1" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"`:
  1. Base outline: `stroke="var(--glass-stage-muted)" stroke-opacity="0.55"` → effective **rgba(201, 212, 228, 0.264)**. Measured on pure `#050608`: a rendered hairline pixel of `rgb(55,58,64)` (= 5+196·.264 … anti-aliased).
  2. Glint: `stroke="url(#bios-glance)"` where
     `<linearGradient id="bios-glance" x1="0" y1="0" x2="1" y2="1">` (objectBoundingBox units) with stops
     `offset 0 → #ffffff opacity 0`, `0.38 → #ffffff 0`, `0.5 → #ffffff 1`, `0.62 → #ffffff 0`, `1 → #ffffff 0`, and
     `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite"/>` (SMIL, linear, no `begin` offset).
     Result: a white band sweeps diagonally (top-left → bottom-right) across the outline once per 3.6 s; it is only on the shape while the gradient's centre lies inside the bounding box — about 40 % of the cycle (measured: bright frames at 0–0.5 s and again ≈3.2–4.3 s apart, pure `rgb(55,58,64)` in between). Peak measured stroke pixel `rgb(236,236,237)` (1 px anti-aliased hairline; nominal `#ffffff`).
  The component's `n` flag is `"light" === useBiosTheme()`: it switches the base `stroke-opacity` to `0.52` and the glint stop colour to `#0a0a0a` **in light theme only** — dead code here (always dark → `0.55` / `#ffffff`). The SMIL glint is paused (`svg.pauseAnimations()`) when the hero is off-screen (`data-animation-active="false"`) or under `prefers-reduced-motion` (the glint then freezes at its start state, i.e. gradient translated by `-1.2 -1.2` → not on the shape, so only the base outline shows).
- SVG element: `class="h-full w-full"`, `style="transform-origin:45.4% 50.3%"`; spin `@keyframes hero-symbol-spin {0%{transform:rotate(0deg)} 100%{transform:rotate(360deg)}}`, `200s linear infinite` (paused when `data-animation-active="false"`; disabled under reduced motion). Copy the path data from `docs/qa/sections/hero/svgs/0.svg` verbatim; do not redraw.
- Size (colour-relevant only because the stroke is non-scaling): 610.5 × 673.7 px @1440 (`lg:h-[84%]`), 610.5 × 673.7 @1024, 675.8 × 745.7 @768 (`w-[88vw]`), 343.2 × 378.7 @390. Colours identical at all viewports.

### CSS Custom Properties

Read by this unit (resolved values from the site's compiled CSS; `getComputedStyle` at `:root`):

| Name | Resolved value (dark, the only active theme) | Defined in site as | In clone `globals.css`? |
|---|---|---|---|
| `--glass-stage-bg` | `#050608` | `:root{--glass-stage-bg:var(--bios-color-ink)}` | **NEW** — define `:root{--glass-stage-bg: var(--color-bios-ink)}` |
| `--glass-stage-fg` | `#c9d4e4` | `:root{--glass-stage-fg:var(--bios-color-fg)}` | **NEW** — `var(--color-bios-fg)` |
| `--glass-stage-muted` | `color-mix(in srgb, #c9d4e4 48%, transparent)` (styles.json prints it as `color-mix(in srgb,#c9d4e4/**/48%,transparent)`) | `:root{--glass-stage-muted:var(--bios-color-fg)}` then, `@supports (color: color-mix(in lab, red, red))`, `color-mix(in srgb, var(--bios-color-fg) 48%, transparent)` | **NEW** — `color-mix(in srgb, var(--color-bios-fg) 48%, transparent)` |
| `--bios-color-ink` / `--bios-color-fg` | `#050608` / `#c9d4e4` | `:root` | present as `--color-bios-ink` / `--color-bios-fg` (different prefix) |
| `--color-white`, `--blur-md` | `#fff`, `12px` | Tailwind v4 theme | Tailwind built-ins (available) |
| `--tw-ring-color`, `--tw-ring-offset-width`, `--tw-ring-offset-color`, `--tw-ring-shadow` | `#ffffff`, `2px`, `#050608`, — | generated by `focus-visible:ring-*` | generated by Tailwind (same classes) |
| `--row-delay`, `--letter-delay`, `--subtitle-delay` | timing only (inline `style`), no colour | inline | n/a (Typography/Animation agents) |

Site light-theme values that exist but are **dormant** (see next section): `[data-theme=light]{--glass-stage-bg:#c8e8b8;--glass-stage-fg:#0a0a0a;--glass-stage-muted:#0a0a0a85}`, `[data-theme="light"] .hero-symbol-backdrop svg{mix-blend-mode:soft-light;opacity:.72}`, `[data-theme="light"] .hero-matrix-rain{mix-blend-mode:multiply;opacity:1}`, `[data-theme="light"] .hero-matrix-fog{background:linear-gradient(rgba(196,230,188,.42) 0%, rgba(196,230,188,.18) 26%, rgba(196,230,188,0) 46%)}`, light mesh palette `{bg:#c8e8b8, panel:#a8dc90, warm:#8FD63C, green:#72d45a, blue:#3a9ec6}`, light rain constants `[40,118,48] [64,148,70] [96,200,110]→[58,148,72] [178,244,168]→[120,196,118]`. **Do not build these.**

### Dark/light, transparency, blur

- **Permanently dark — confirmed.** `<html lang="en" data-theme="dark" … >` is server-rendered (the exact string in the HTML response) and `color-scheme: dark` is set on `:root`. The bundle *contains* a `useBiosTheme`/`isLightTheme` reader (`document.documentElement.dataset.theme`, `localStorage["bios-theme"]`, `prefers-color-scheme`) and light CSS branches, but there is **no writer**: grep of every loaded chunk and the HTML finds no `setItem("bios-theme"`, no `dataset.theme =`, no `setAttribute("data-theme"`, and no toggle UI. Verified with two Playwright contexts, `colorScheme: 'light'` and `'dark'` (`matchMedia('(prefers-color-scheme: light)').matches` = `true` / `false` respectively): in both, `html[data-theme]` stayed `dark`, section bg `rgb(5, 6, 8)`, h1 letter `rgb(201, 212, 228)`, rain canvas `mix-blend-mode: screen`, and the first 8-colour mesh upload was the same dark-palette green set (`#73fba5 #5aab7a …` vs `#72fba3 #5aaa7b …`, the 1-level difference is only the start-time offset). `isLightTheme()` (the function the mesh and rain use) reads only `data-theme`, so the hero cannot enter light mode. The `@media (prefers-color-scheme)` rule is not used in any hero CSS.
- Only `prefers-reduced-motion` alters colours/behaviour: `.hero-load-in`, `.hero-symbol-backdrop svg`, `.hero-matrix-morph` (→ `opacity:1`), `.hero-subtitle`, `.hero-featured-in-*`, row/letter animations are switched off; the mesh/rain draw static frames (details above).
- **Every blur / backdrop-filter in the unit:** exactly two, both `backdrop-filter: blur(12px)` (`backdrop-blur-md`): the card link `r0.1.0.1.0.0.1.0` and the stepper `r0.1.0.1.0.0.1.1`. No `filter: blur()` anywhere; the "blur" of the mesh is intrinsic to the shader (distortion + inverse-distance weighting) and to the tiny 160×90 colour lookup.
- Transparency inventory: see "Other translucent layers" above.

## Flags for merge

1. **`/hero-matrix-field.png` is never painted.** It is a colour lookup table read by (a) the mesh (`sampleFieldMeshColors`, 8 points/frame) and (b) the rain canvas (`sampleStreak`, per streak). It is fetched several times (`_network.json` lists 5 requests) because both consumers call `loadHeroFieldSamples()` independently. Clone: load once, `drawImage` to a 160×90 canvas, share the `ImageData`. It is a same-origin file in `clone/public/` (already present) — no CORS/taint issue.
2. **New dependency needed:** `@paper-design/shaders-react` (latest `0.0.81`; peer `react ^18||^19`) for `MeshGradient`. It ships its own WebGL2 renderer and injects `@layer paper-shaders` CSS (`[data-paper-shader]{isolation:isolate;position:relative} … canvas{z-index:-1;…}`). Alternative is porting the ~100-line GLSL above; the package is the faithful option. Requires WebGL2 (the site falls back to plain background if unavailable — [UNVERIFIED: exact fallback markup]).
3. **The colour drift is real and slow** (149.6 s period, blue amount 0 → 0.85). Layout/Animation agents: the mesh `colors` array and the rain colours must be recomputed each frame from an elapsed-seconds counter (mesh: real seconds ≤30 fps; rain: dt clamped to 0.1 s per frame). `docs/qa/assets/hero/mesh-colors-timeline.json` is a QA oracle.
4. **Keep stacking contexts exactly** (z-1/z-2/z-3/z-4 absolute wrappers, `hero-load-in` wrapper with `will-change:opacity`, animated `hero-matrix-morph`); `screen` and `overlay` are only no-ops because of them. If a builder removes the wrappers, rain will look brighter and the outline will over-brighten.
5. **`custom-css.css` in `docs/qa/sections/hero/` is missing closing braces** for its nested `@media` blocks (extraction artifact — the `@media (prefers-reduced-motion…) { … }` rules are concatenated without `}`); the values above were re-read from the site's compiled stylesheet. Don't paste that file verbatim.
6. **Conflict with clone `globals.css` base layer:** `@layer base { * { @apply border-border outline-ring/50 } }` changes default `outline-color` (green @50 %) and default `border-color` for all elements. In the source the UA focus outline on the card link/buttons is `outline: auto 1px` with computed colour `rgb(201, 212, 228)` (currentcolor) — the clone will show a green-tinted UA ring instead. Not verified visually; decide whether to override (`outline-color: currentcolor` on the hero) — Components agent.
7. **Mesh only renders one square-ish colour field** (Paper `fit: contain`): at 390×746 the coloured area is a 390 px square centred vertically, the rest goes near-black under the vignette; nothing crops or re-scales differently per breakpoint beyond that. Rain canvas + fog do not exist at ≤767 px (tier `low`), present at 768/1024/1440.
8. **`hover.json` does not capture the thumbnail zoom** (`group-hover:scale-[1.04]`, 500 ms; Tailwind v4 uses the `scale` property) — hand this to Components; not a colour.
9. Palette conflicts to respect: `text-bios-muted` (#939aa6) ≠ hero muted text (rgba(201,212,228,.48)); `border-bios-border` (#c9d4e41f) ≠ hero border (rgba(201,212,228,.16)). Use the arbitrary-value classes from the source verbatim and define `--glass-stage-*` on `:root`.
10. [UNVERIFIED] Exact `-webkit-focus-ring-color` rendering of the UA outline on the source (only computed values were read, no pixel probe of the focus ring). [UNVERIFIED] Which tier the *original extraction screenshots* used for the rain (host resolves to `high`; screenshots consistent with it but tier is not recorded in the data).
