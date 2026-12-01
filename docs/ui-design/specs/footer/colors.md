## Colors — Footer (API CTA `r0` + final CTA `r1` + site footer `r2`)

Sources: `docs/qa/sections/footer/{elements.1440.jsonl, hover.json, custom-css.css, dom.html, svgs/0-2.svg}`, `docs/qa/styles.json`, the site's two compiled stylesheets, plus isolated Playwright probes (scratchpad `footer-colors/`): `CanvasRenderingContext2D` draw-call hooks on `canvas[data-animation-canvas="closing-cta"]`, pixel sampling of `.cc-stage` screenshots, `prefers-color-scheme: dark|light` A/B runs, hover/focus computed-style reads (`window.innerWidth === 1440` asserted every run). To get exact canvas/SVG parameters I also **read the site's public JS chunk for the closing-CTA visuals** (`PixelGrid`, `ProtocolPentagon`) and cross-checked every number against the hooked draw calls; the spec below describes it in prose/pseudocode only.

Every color in this unit is a non-responsive class: `elements.{1024,768,390}.jsonl` show **no color/opacity difference by path vs 1440** (only geometry changes). One color table covers all four viewports.

Element paths: `r0` = `main > *:nth-child(11)` (API CTA), `r1` = `:nth-child(12)` (final CTA / stage), `r2` = `<footer>`.

### Palette

Site semantic utilities used by this unit (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `bg-bg`, `text-bg`, `text-green`, `border-border-default`, `hover:border-green`, `hover:bg-green`, `ring-offset-bg`) resolve to the site's `--text-primary / --text-secondary / --text-muted / --bg / --green / --border-default` (all aliases of `--bios-color-*`, see CSS Custom Properties). **The clone's `globals.css` defines none of those utility names** — port by substituting the token utility in the "clone class" column (values are identical).

| Role | Exact value | Existing token / utility in globals.css | Source class → clone class | Used on (paths) |
|---|---|---|---|---|
| Page / stage / footer background (ink) | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--color-bios-ink`) | `bg-bg` → `bg-bios-ink`; `--cc-stage-bg` → `bg-bios-ink` | `r1.0.0` (`.cc-stage` bg), `r2` (footer bg), `body` (`background:var(--bg)`), also text color on filled CTA (`r1.0.0.1.1.0`) and on hovered "by Bio" pill (`r2.0.0.0.0.1.0/.1`) |
| Primary foreground | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` / `bg-bios-fg` | `text-fg` → `text-bios-fg`; `text-[var(--cc-stage-fg)]` → `text-bios-fg`; `bg-[var(--cc-stage-fg)]` → `bg-bios-fg` | `r0.0.0.0` (H2), `r0.0.0.1.1.1` (outline CTA label, rest), `r1.0.0.1.0` (H2), `r1.0.0.1.1.0` (**background** of "Try BIOS"), hover text of all 8 footer links |
| Secondary / muted foreground (`--text-secondary` = `--text-muted`, identical) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` | `text-fg-secondary`, `text-fg-muted` → `text-bios-muted` | `r0.0.0.1.0` (lead `<p>`), `r0.0.0.1.1` + `r0.0.0.1.1.0` (eyebrow "DEVELOPERS"), `r2.0.0.1.0.0` / `r2.0.0.1.1.0` (column headings), 8 footer links `r2.0.0.1.0.1.{0-4}.0`, `r2.0.0.1.1.1.{0-2}.0` (rest), `r2.0.1.0` / `r2.0.1.1` (© / BERLIN · BENGALURU) |
| Green (accent) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` / `bg-bios-green` / `border-bios-green` | `text-green` → `text-bios-green`; `hover:bg-green` → `hover:bg-bios-green`; `hover:border-green` → `hover:border-bios-green` | `r2.0.0.0.0.1.1` ("Bio" mark, rest), hover fill+border of `r2.0.0.0.0.1` pill, canvas dots (`rgba(142,220,135,α)`), pentagon nodes/kites/floaters/rings |
| Pure white | `#ffffff` = `rgb(255, 255, 255)` | Tailwind default `white` (`text-white`, `ring-white`, `hover:bg-white`, `hover:border-white`) | verbatim | `r2.0.0.0.0.0` (BIOS wordmark link `text-white` → svg `currentColor`), hover fill/border of `r0.0.0.1.1.1`, focus ring outer 2px on all links + Try BIOS, pentagon glint stop-color (dark scheme) |
| Pure black | `#000000` | Tailwind default `black` (`hover:text-black`) | verbatim | hover label of `r0.0.0.1.1.1` |
| Outline-button border (rest) | `lab(27.036 0 0)` → sRGB `rgb(64, 64, 64)` = `#404040` (site's `--color-neutral-700`) | Tailwind default `neutral-700` (≈ `oklch(37.1% 0 0)`, same sRGB) | `border-neutral-700` verbatim | `r0.0.0.1.1.1` |
| Divider / footer top border | `rgba(201, 212, 228, 0.12)` = `#c9d4e41f` (alpha 31/255; computed prints 0.12) | `border-bios-border` (`--color-bios-border` = `#c9d4e41f`) | `border-border-default` → `border-bios-border` | `r2` (`border-t`), `r2.0.1` (`border-t`); over #050608 composites to ≈ `rgb(29, 31, 35)` |
| "by" pill border (rest) | `rgba(255, 255, 255, 0.15)` (= `#ffffff26`; computed `oklab(0.999994 … / 0.15)`) | NEW-ish — Tailwind `white/15` (no bios token) | `border-white/15` verbatim | `r2.0.0.0.0.1`; composites to ≈ `rgb(43, 43, 45)` |
| "by" label (rest) | `rgba(255, 255, 255, 0.6)` (= `#fff9`) | Tailwind `white/60` | `text-white/60` verbatim | `r2.0.0.0.0.1.0`; composites to ≈ `rgb(155, 155, 156)` |
| Filled-CTA text | `#050608` | `text-bios-ink` | `text-[var(--cc-stage-bg)]` → `text-bios-ink` | `r1.0.0.1.1.0` |
| Canvas dot color | `rgba(142, 220, 135, α)`, α 0.012–0.15 (see Canvas section) | `bios-green` RGB (`GREEN_RGB = "142, 220, 135"` in source) | JS-driven | `r1.0.0.0.1` |
| Pentagon edge/curve stroke | **dark OS scheme:** `#939AA6` (`--color-bios-muted`); **light OS scheme:** `#3d3d3d` — see SVG section | `bios-muted` (dark) / **NEW** `#3d3d3d` (light) | attr, not class | `r1.0.0.0.0.0` |

No other colors exist in the unit (no gradients, no images, no shadows, no scrims). Total distinct opaque colors: 5 (`#050608`, `#c9d4e4`, `#939aa6`, `#8edc87`, `#fff`/`#000`) + `#404040` + the alpha variants above.

### Backgrounds

- **Page**: `body { background: var(--bg) }` = `#050608`; `<html data-theme="dark">`, `color-scheme: dark`.
- **`r0` section / `r1` section wrappers / `r0`–`r1` inner containers**: transparent (`backgroundColor` absent from `s`, i.e. `rgba(0,0,0,0)`), so the page `#050608` shows through.
- **`r1.0.0` `.cc-stage`** (`cc-stage relative isolate … overflow-hidden rounded-[32px]`): `background-color: rgb(5, 6, 8)` from `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color 0.3s, color 0.3s }` (custom-css.css). **Identical to the page color, so the 32px-rounded card has no visible edge** — no border, no shadow, no gradient, no outline (verified: no border/box-shadow keys on `r1.0.0`). Keep `overflow-hidden rounded-[32px] isolate` anyway (they clip the SVG and scope the canvas blend).
- **`r2` footer**: `background-color: rgb(5, 6, 8)` (`bg-bg`), opaque, + `border-top: 1px solid rgba(201, 212, 228, 0.12)`.
- **No `background-image` anywhere in the unit** (no gradient strings, no `url()`), no noise/mesh layer, no `::before`/`::after` pseudo backgrounds (none reported in the data). The only "gradient" is SVG-internal (`#cta-penta-glance`, stroke-only — see SVG section).
- **Stacking order inside the stage, bottom → top** (DOM order; `.cc-stage` is `isolate`, so the canvas' `screen` blend only sees layers inside the stage):
  1. `.cc-stage` background `#050608`
  2. Pentagon SVG (`r1.0.0.0.0.0`) in `div.absolute.inset-0.grid.place-items-center`
  3. `canvas.cc-pixel-grid` (`r1.0.0.0.1`), `position:absolute; inset:0`, **`mix-blend-mode: screen`** (custom-css.css `.cc-pixel-grid { mix-blend-mode: screen; }`)
  4. Content column `div.relative.z-[4]` (H2 + "Try BIOS"), opaque text over everything.
  Layers 2–3 sit in `div[data-animation-active].pointer-events-none.absolute.inset-0`.

### Borders, Shadows, Effects

| Element (path) | Border | Shadow / filter / blend / opacity |
|---|---|---|
| `r0.0.0.1.1.1` "Read the skill" | `1px solid rgb(64, 64, 64)` (`border border-neutral-700`), `rounded-full` | none at rest |
| `r1.0.0.1.1.0` "Try BIOS" | none | none at rest (`transition-[filter]`); hover `filter: brightness(1.08)` |
| `r2` footer | top `1px solid rgba(201, 212, 228, 0.12)` | none |
| `r2.0.1` meta row | top `1px solid rgba(201, 212, 228, 0.12)` (`border-t border-border-default pt-6`) | none |
| `r2.0.0.0.0.1` "by Bio" pill | `1px solid rgba(255, 255, 255, 0.15)`, `rounded-full` | none |
| `r1.0.0.0.1` canvas | none | `mix-blend-mode: screen`; `opacity` 1 (light-theme rule `opacity:.92`/`multiply` exists in CSS but is unreachable, see Dark/light) |
| Everything else | none | `box-shadow: none`, `text-shadow: none`, `filter: none`, `backdrop-filter: none` |

- **Focus rings (box-shadow)** on the 8 footer links, the BIOS wordmark link, the "by Bio" pill and "Try BIOS" (`focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg`; for Try BIOS the offset color is `var(--cc-stage-bg)`, same value): measured computed `box-shadow` = `0 0 0 2px rgb(5, 6, 8), 0 0 0 4px rgb(255, 255, 255)` (offset ring `#050608` 2px, then white ring out to 4px). "Read the skill" (`r0.0.0.1.1.1`) has **no ring classes** — it shows only the browser's default focus outline (below).
- All elements also report `outline: <currentColor> none 3px` at rest (site base rule); on `:focus-visible` the UA supplies `outline: auto 1px` colored the UA focus-ring color, measured `rgb(153, 200, 255)` (Chromium's `color-scheme: dark` default). Nothing custom.
- Translucent layers with alpha < 1: the `rgba(201,212,228,.12)` dividers, `white/15` border, `white/60` label, and the canvas/SVG greens listed below. **No `opacity` property, gradient overlay, scrim or blur exists in the unit.**

### Interactive state colors

Transitions: every `transition-colors` element uses **150ms `cubic-bezier(0.4, 0, 0.2, 1)`** over `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` (Tailwind v4 default; ports verbatim). "Try BIOS" uses `transition-[filter]` = `filter 0.15s cubic-bezier(0.4, 0, 0.2, 1)`.

| Element (path) — classes | State | From → To (computed) |
|---|---|---|
| "Read the skill" `r0.0.0.1.1.1` — `… border border-neutral-700 … text-fg transition-colors hover:border-white hover:bg-white hover:text-black …` | `:hover` | `color` `rgb(201, 212, 228)` → `rgb(0, 0, 0)`; `background-color` `rgba(0, 0, 0, 0)` → `rgb(255, 255, 255)`; all four `border-*-color` `lab(27.036 0 0)` (`rgb(64,64,64)`) → `rgb(255, 255, 255)` (hover.json) |
| "Try BIOS" `r1.0.0.1.1.0` — `… bg-[var(--cc-stage-fg)] … text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] …` | `:hover` | only `filter` `none` → `brightness(1.08)` (hover.json). `color`/`background-color` do not change. Pixel-verified rendered fill `rgb(201, 212, 228)` → `rgb(217, 229, 246)` (= 201/212/228 × 1.08) |
| BIOS wordmark link `r2.0.0.0.0.0` — `text-white` | `:hover` | **NO visible computed-style change** (hover.json) |
| "by Bio" pill `r2.0.0.0.0.1` — `group … border border-white/15 … transition-colors hover:border-green hover:bg-green` | `:hover` | pill `background-color` `rgba(0, 0, 0, 0)` → `rgb(142, 220, 135)`; pill `border-*-color` `rgba(255, 255, 255, 0.15)` → `rgb(142, 220, 135)`; child span "by" `color` `rgba(255, 255, 255, 0.6)` → `rgb(5, 6, 8)` (`group-hover:text-bg`); child svg `color`/`fill` `rgb(142, 220, 135)` → `rgb(5, 6, 8)` (`group-hover:text-bg`). Re-verified by direct hover read (all four values) |
| Footer links (8) `… font-mono text-body text-fg-secondary transition-colors hover:text-fg …` | `:hover` | `color` `rgb(147, 154, 166)` → `rgb(201, 212, 228)` (hover.json measured on "Vision" `r2.0.0.1.0.1.0.0`; the other 7 have the identical class string, so identical) |
| All above ring-bearing elements | `:focus-visible` | `box-shadow` none → `0 0 0 2px rgb(5, 6, 8), 0 0 0 4px rgb(255, 255, 255)` (+ UA outline, above). No color transition on focus (ring is not in the transition list) |
| Everything | `:active`, selected, expanded, disabled | No `active:`/`aria-*`/`data-*` variants in any class string in the unit — **no change**. |

Section H2s, lead paragraph, eyebrow, column headings, meta row: static, no hover.

### Canvas / SVG / Lottie colors

#### `canvas.cc-pixel-grid` (`r1.0.0.0.1`) — ambient, **not** pointer-reactive

Answer to RECON's open question: **pure ambient**. The element and its parents are `pointer-events-none`, and the component (source read) registers no mouse/pointer/touch handling. Measured: 87 frames in 3 s with no pointer; moving the pointer to centre/left/right/out of the stage produced changes no larger than the time-drift between frames (mean |Δα| per cell ≈ 0.002–0.004 either way; no local spike at the pointer).

Facts measured with a `fillRect` hook (1440 viewport, DPR 1): canvas backing `1408×688` = CSS size (source: `dpr = min(devicePixelRatio, 2)`, backing = `round(css·dpr)`, `setTransform(dpr,0,0,dpr,0,0)`, `ResizeObserver` re-sizes and redraws immediately); every frame = one `clearRect(0,0,1408,688)` then **≈ 11,950–12,600 `fillRect(x, y, 1, 1)`** calls, all `globalAlpha = 1`, `globalCompositeOperation = source-over`, every `fillStyle` = `rgba(142, 220, 135, α)`; x ∈ {1, 7, 13, …} and y ∈ {1, 7, 13, …} (pitch **6 CSS px**, 1 px inset); frame interval 35–37 ms (source caps at ~30 fps: skips a rAF tick when < 33 ms since last draw). Effect is only alive while in view + tab visible + `prefers-reduced-motion` not set; otherwise it paints one static frame (reduced motion: time 0, no bursts) and stops.

Two layers, both the same color `rgba(142, 220, 135, α)`, no trails (canvas cleared every frame):

1. **Drifting speckle field (dark theme)** — for every even cell index `n ∈ [0..ceil(W/3)]`, `t ∈ [0..ceil(H/3)]` step 2 (so a dot every 6 px), with `T` = seconds since start (accumulated rAF dt):
   ```
   v = 0.72*N(0.022*n + 0.05*T, 0.028*t − 0.035*T) + 0.28*N(0.08*n − 0.02*T, 0.075*t + 0.045*T)
   α = 0.10 * ( max(0, v − 0.28) / 0.72 ) ^ 2.2          // 0.10 = dark-theme peak; skip dot if α < 0.012
   fillStyle = rgba(142,220,135, α.toFixed(4)); fillRect(3*n + 1, 3*t + 1, 1, 1)
   ```
   `N` = 2-D value noise, lattice hash `frac(43758.5453 * sin(127.1*x + 311.7*y))`, smoothstep `s(f)=f²(3−2f)` bilinear interpolation. Measured field: α ∈ [0.012, 0.10] (Chromium quantizes to 8-bit: serialized values 0.01, 0.016, 0.02, 0.024, 0.027, 0.03, …); mean α ≈ 0.030; ~44 % of grid cells drawn; big empty patches where noise < threshold; the pattern drifts slowly (mean |Δα| ≈ 0.002 over 1 s, ≈ 0.007 over 4 s, decorrelated by ~10 s).
2. **Tendril bursts** — random-walk "circuit traces" that grow, hold, then fade. First burst not before `T = 1.2 s`; afterwards the next spawn is scheduled `0.35 s` later with 25 % probability, else `1.4·(0.7 + 2.2·rand)` s (0.98–4.06 s). Each burst: origin `x ∈ 8–92 %`, `y ∈ 10–70 %` of the 3-px cell grid (must be > 55 cells Manhattan from live bursts, 8 tries); walk of 48–103 steps, heading jitter ±0.225 rad/step with a 7 % chance of a ±0.9 rad kink, each visited cell kept with p = 0.55; up to two levels of side-branches (3.5 %/step after step 6); 40 % chance of a second walk from the same origin. Duration `1.1 + 0.7·rand` s: the growth front advances over the first 62 % of the life, then the whole burst fades linearly to 0 over the last 38 %. Per drawn cell per frame: dropped if `hash(3*i+seed, floor(30*T)) < 0.3`; else `α = 0.15 * fade * (0.4 + 0.6*hash(i+seed, floor(30*T)))` (so **0.06–0.15**), `fillRect(3*x+1, 3*y+1, 1, 1)` (bursts live on the 3-px lattice, not only the 6-px one).

Effective on-screen color (canvas `screen` over `#050608`; `out = Cb + α·Cs·(1−Cb)` per channel; last three rows pixel-sampled from `.cc-stage` screenshots): 

| α | composited |
|---|---|
| 0.012 (min drawn) | `rgb(7, 9, 10)` (measured) |
| 0.030 (mean) | `rgb(9, 12, 12)` (measured) |
| 0.070 | `rgb(15, 22, 18)` (measured brightest speckle in one frame) |
| 0.100 (field max) | ≈ `rgb(19, 28, 21)` (computed) |
| 0.150 (burst max) | `rgb(27, 39, 28)` (measured) |

So the grid is a ~1–2 % luminance texture. **Do not brighten it** to make it "visible" — it is that faint on the live site (`shot-*-r1.png` barely shows it).

#### Pentagon SVG (`r1.0.0.0.0.0`, `svgs/0.svg`, `viewBox="0 0 400 400"`, root `fill="none"`)

Geometry is another agent's job; colors, layered inside one rotating `<g>` (`animateTransform rotate 0→360 about 200,200, 240 s, linear, infinite`), bottom → top in DOM order:

| Layer | Stroke / fill | Notes |
|---|---|---|
| 5 curved edges (`M … C …`, ids `cta-penta-curve-0..4`) | stroke = **T**, `stroke-opacity` **0.35** (dark scheme) / 0.42 (light scheme), `stroke-width 1`, `vector-effect: non-scaling-stroke` | composited over #050608: dark ≈ `rgb(55, 58, 63)`, light ≈ `rgb(29, 29, 30)` |
| 8 floaters (1×1 unit `rect`, `x=y=-0.5`) riding the curves via `animateMotion` (14 s / 16.2 s / 18.4 s / 20.6 s / 22.8 s, `rotate=auto`, begin 1.35 s × i) with a perpendicular bob (`translate 0,−k ↔ 0,k`, 2.6–3.3 s) | `fill="rgba(142, 220, 135,0.9)"` | ≈ `rgb(128, 199, 122)` |
| 5 straight edges (`M … L …`, `stroke-linejoin: round`) | stroke = **T**, `stroke-opacity` **0.5** (dark) / 0.48 (light) | dark ≈ `rgb(76, 80, 87)`, light ≈ `rgb(32, 32, 33)` |
| 5 "glance" overlays on the same straight edges | `stroke="url(#cta-penta-glance)"`, width 1, non-scaling | `linearGradient id="cta-penta-glance" x1=0 y1=0 x2=1 y2=1` (objectBoundingBox): stops `0 → G@0`, `0.38 → G@0`, `0.5 → G@0.9`, `0.62 → G@0`, `1 → G@0` with **G = `#ffffff` (dark) / `#0a0a0a` (light)**; `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite">` — a narrow glint (peak α 0.9 ≈ `rgb(237, 237, 238)` in dark) sweeping diagonally each edge every 3.6 s. On the horizontal bottom edge the bbox has zero height, so by SVG rules the gradient stroke does not paint there `[UNVERIFIED visually]` |
| 5 kite polygons at each vertex (4 pts, ≈ 7√2 long) | `stroke="rgba(142, 220, 135,0.65)"`, width 1, `fill="none"` | ≈ `rgb(94, 145, 91)` |
| 5 node dots (`r=2.4`) | `fill="rgba(142, 220, 135,0.9)"` | ≈ `rgb(128, 199, 122)` |
| 5 pulse rings (`r=6` base, `fill` none) | `stroke="rgba(142, 220, 135,0.5)"` × animated `stroke-opacity` `0.55 ; 0 ; 0.55` (4.5 s, begin 0.9 s × i, linear) → effective peak α 0.275 (≈ `rgb(43, 65, 43)`) fading to 0; `r` animates `4 ; 9 ; 4` | top-most layer |

**Theme quirk (important):** the pentagon component picks **T** and **G** via `useBiosTheme()`, which does **not** read `<html data-theme>`. It reads `localStorage['bios-theme']` (never written anywhere on the site) and otherwise `matchMedia('(prefers-color-scheme: dark)')`, starting from `"dark"` before hydration. I A/B-tested with Playwright:

| OS scheme | T | curve / edge stroke-opacity | G | `data-theme` / page bg |
|---|---|---|---|---|
| `dark` | `#939AA6` | 0.35 / 0.5 | `#ffffff` | dark / `#050608` |
| `light` (headless-Chromium default) | `#3d3d3d` | 0.42 / 0.48 | `#0a0a0a` | dark / `#050608` (unchanged) |

`docs/qa/sections/footer/svgs/0.svg` and every `shot-*-r1.png` were captured in **light-scheme headless**, so they show the dim `#3d3d3d` variant. A dark-OS visitor sees the brighter `#939AA6` variant (verified; another agent already saved that markup at `docs/qa/assets/footer/cta-penta.dark.svg`). All green layers are identical in both variants. **Recommendation:** implement the dark variant (T=`#939AA6`, 0.35 / 0.5, G=`#ffffff`) unconditionally — the clone is permanently dark; the light variant would render a near-invisible outline on `#050608`.

#### Other inline SVGs

- `r2.0.0.0.0.0.0` (`svgs/1.svg`, BIOS wordmark): single `fill="currentColor"`, no explicit fill/stroke on paths; color from parent link `text-white` → `rgb(255, 255, 255)`; no hover change. Reuse `BiosWordmark` (uses `currentColor`) with `text-white`.
- `r2.0.0.0.0.1.1` (`svgs/2.svg`, "Bio" mark, `viewBox="0 0 140 40"`): single `fill="currentColor"`; `text-green` → `rgb(142, 220, 135)`, `group-hover:text-bg` → `rgb(5, 6, 8)`, `transition-colors` 150 ms. Reuse `BioWordmark`.
- No Lottie in this unit.

### CSS Custom Properties

Resolved on `:root` (`<html data-theme="dark">`):

| Property | Resolved value | Read by | In clone `globals.css`? |
|---|---|---|---|
| `--cc-stage-bg` | `#050608` (`var(--bios-color-ink)`; `:root,[data-theme=dark]`) | `.cc-stage` background, "Try BIOS" text, ring-offset | **NEW** — not registered. Either add `--cc-stage-bg: var(--color-bios-ink)` (+ `--cc-stage-fg`) to `:root`, or use `bg-bios-ink` / `text-bios-ink` directly |
| `--cc-stage-fg` | `#c9d4e4` (`var(--bios-color-fg)`) | H2 color, "Try BIOS" fill, `.cc-stage { color }` | **NEW** (as above) → `text-bios-fg` / `bg-bios-fg` |
| `--bg` (via `--ide-bg`) | `#050608` | `bg-bg`, `text-bg`, `ring-offset-bg`, body | equals `--color-bios-ink` |
| `--text-primary` (via `--ide-fg`) | `#c9d4e4` | `text-fg` | equals `--color-bios-fg` |
| `--text-secondary`, `--text-muted` (via `--ide-muted`) | `#939aa6` (both) | `text-fg-secondary`, `text-fg-muted` | equals `--color-bios-muted` |
| `--green` (via `--ide-green`) | `#8edc87` | `text-green`, `hover:bg-green`, `hover:border-green` | equals `--color-bios-green` |
| `--border-default` (via `--bios-border-default`) | `#c9d4e41f` | `border-border-default` | equals `--color-bios-border` |
| `--color-white` / `--color-black` | `#fff` / `#000` | `text-white`, `ring-white`, `hover:bg-white`, `hover:text-black` | Tailwind defaults |
| `--color-neutral-700` | `lab(27.036% 0 0)` ≈ `#404040` | `border-neutral-700` | Tailwind default (`oklch(37.1% 0 0)`, same sRGB) |
| Unreachable light-theme overrides | `--cc-stage-bg: #c8e8b8`, `--cc-stage-fg: #0a0a0a` (`[data-theme=light]`) | — | do **not** port |

Unrelated tokens in `styles.json` (`--glass-stage-*`, `--rl-*`, `--pl-*`, `--de-*`, …) are not read by this unit.

### Dark/light, transparency, blur

- The unit is **permanently dark**: `<html data-theme="dark" style color-scheme: dark>` is server-rendered; grep of both compiled stylesheets finds **no `@media (prefers-color-scheme)`**; nothing in the JS chunks writes `data-theme` or `bios-theme` (there is no theme toggle). The `[data-theme=light]` rules that exist (`--cc-stage-* : #c8e8b8 / #0a0a0a`, `.cc-pixel-grid { mix-blend-mode: multiply; opacity: .92 }`, canvas `isLightTheme()` branch with α peaks 0.15 / 0.2025) are dead code for the clone.
- The **one** place OS color scheme leaks in is the pentagon's stroke/glint palette (see the table above) — a real `prefers-color-scheme` dependency via JS.
- Transparency inventory: dividers `rgba(201,212,228,.12)`, pill border `rgba(255,255,255,.15)`, pill label `rgba(255,255,255,.6)`, canvas dots α 0.012–0.15 (screen-blended), SVG greens α 0.9 / 0.65 / 0.5 (ring ×0.55 animated), SVG neutral strokes α 0.35–0.5, glint α 0.9.
- **`backdrop-filter` / blur: none** anywhere in the unit (no element reports `backdropFilter`, `filter` only appears on hover for "Try BIOS", no blur in the SVG).

## Flags for merge

1. **Pentagon palette depends on OS scheme (JS), not on `data-theme`.** Provided extraction/screenshots = light-scheme variant (`#3d3d3d`, .42/.48, glint `#0a0a0a`); real dark-OS visitors get `#939AA6`, .35/.5, glint `#fff`. I recommend hard-coding the dark variant; expect the recorded `shot-*-r1.png` lines to look ~2.5× dimmer than the clone (edge ≈ `rgb(32,32,33)` vs `rgb(76,80,87)`). Layout/Components should use `docs/qa/assets/footer/cta-penta.dark.svg` (already matches) or regenerate from these values.
2. **RECON open question answered:** `cc-pixel-grid` is purely ambient (drifting value-noise speckle + random tendril bursts), no pointer reaction. Full parameters above; Animation/Components can port the pseudocode 1:1. Sampled at 1440/DPR 1 only — the rules are viewport-independent in source (cell count follows `clientWidth/Height`, DPR capped at 2), not re-sampled at 1024/768/390 `[UNVERIFIED by measurement]`.
3. The canvas is ~1–2 % luminance (peak composite `rgb(27,39,28)` on `rgb(5,6,8)`): any screenshot diff will barely notice it; still implement (`mix-blend-mode: screen` is essential, it is what keeps the dots from tinting the SVG/heading).
4. The clone lacks the site's semantic utilities (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `bg-bg`, `text-bg`, `text-green`, `border-border-default`, `hover:bg-green`, `hover:border-green`, `ring-offset-bg`) and `--cc-stage-*`; Phase-4 should substitute the bios token utilities from the Palette table (identical values) or add `--cc-stage-bg/fg` to `:root`. `neutral-700`, `white/15`, `white/60`, `ring-white` are Tailwind defaults and port verbatim.
5. Clone's base layer sets `* { @apply … outline-ring/50 }` (shadcn), which would tint the UA `outline: auto` focus ring green/50 %; the source shows the UA default `rgb(153,200,255)` (plus the 2px/4px ring on ring-bearing elements). Minor; only matters for keyboard-focus screenshots. "Read the skill" has *no* ring classes on the source — do not add one.
6. "Try BIOS" text is **not** uppercased and its hover is `filter: brightness(1.08)` (not a color swap) — do not model it after the "Read the skill" invert-to-white hover.
7. Unverified: the glint on the horizontal bottom pentagon edge (zero-height bbox → likely not painted) — visual check by the Animation agent.
