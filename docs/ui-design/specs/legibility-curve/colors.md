## Colors — Legibility Curve

Unit: `main > *:nth-child(2)` = `<section aria-labelledby="science-activity-title">` ("Biology's legibility curve").
Sources: `docs/qa/sections/legibility-curve/{elements.1440.jsonl (non-cell rows via `grep -v aspect-square`), dom.html, custom-css.css, anims.json, hover.json, svgs/0.svg, shot-*.png}`, `docs/qa/styles.json`, the site's compiled CSS (`/_next/static/chunks/013e21c4b4e5cbda.css`, fetched and grepped for every `.sci-*` rule), the component source in `/_next/static/chunks/*.js` (read for the cell/curve algorithm; described below in prose/pseudocode, not pasted), plus isolated-Playwright probes at 1440 / 1024 / 800 / 799 / 768 / 390 (`window.innerWidth` asserted each time; scratchpad `legibility-curve-colors/`). Where a probe read a *mid-transition* computed value (headless frames throttle transitions), the value quoted here is the class-driven **target** from the compiled CSS, cross-checked by force-finishing the transitions (`getAnimations().finish()`).

**Headline findings**
1. The 1,800 grid cells are **algorithmic, not per-year**: the colour map is a pure function of (row, col, breakpoint config). It never changes with the hovered/selected year — only a **clip-path** over the overlay layer changes (selected year hides everything to the right of that column), plus transient **shooting-star flashes** (§Canvas / cells). Fully specified + validated with 0 mismatches; a compact map is in "Cell grid" below (and `docs/qa/assets/legibility-curve/cells.json`, written by another agent, is byte-identical to my derivation).
2. Orange (`#ff6b00` / `#ff8a3d`) is used **only** for the 10 markers, their glow/ring/pulse, the curve's glow, active axis labels and the tooltip year. Everything else is the BIOS neutral set (`#c9d4e4` / `#939aa6` / `#1a1c20`) and green (`#8edc87` family) — no gradients, no images, no blend modes, no backdrop-filter anywhere in the unit.
3. Source utilities `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-green`, `ring-offset-bg` are compiled aliases for values that exist in the clone as `bios-*` tokens; the `--sci-*` / `--ml-*` custom properties and the `.sci-*` classes do **not** exist in `clone/src/app/globals.css` and must be added (§CSS Custom Properties).

---

### Palette

`Token` column = what exists in `clone/src/app/globals.css` (`@theme` → utilities, e.g. `text-bios-fg`) or **NEW**.

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page background behind the section | `#050608` = `rgb(5, 6, 8)` (`--bg`; section itself is `rgba(0,0,0,0)`) | `bg-bios-ink` / `--background` | body; `r0` (transparent) |
| Heading text | `#c9d4e4` = `rgb(201, 212, 228)` (`text-fg` → `--text-primary`) | `text-bios-fg` (write `text-bios-fg` in the clone; do not write `text-fg`) | `r0.0.0.0` h2 |
| Range label "1665–2026" | `#939aa6` = `rgb(147, 154, 166)` (`text-fg-muted`) | `text-bios-muted` | `r0.0.0.1` |
| Empty cell (base layer) | `#1a1c20` = `rgb(26, 28, 32)` via `var(--sci-activity-empty)` (=`--bios-dark-panel`) | `bg-bios-panel` (exact match) | `r0.0.1.0.0.*` (889 @1440) |
| Cell level 1 (dimmest green) | `rgba(24, 58, 22, 0.92)` (= `#183a16eb`) | **NEW** (`--sci-cell-1`, see below; source hard-codes it in JS `style={{background:…}}`) | base-layer sprinkles + overlay `r0.0.1.0.1.*` |
| Cell level 2 | `rgba(36, 82, 34, 0.94)` (= `#245222f0`) | **NEW** (`--sci-cell-2`) | overlay |
| Cell level 3 | `rgba(72, 138, 68, 0.82)` (= `#488a44d1`) | **NEW** (`--sci-cell-3`) | overlay |
| Cell level 4 (bright / leading edge) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` / `--color-bios-green` (exact; use `bg-bios-green`) | overlay |
| Shooting-star flash peak | `#eafff2` = `rgb(234, 255, 242)` | **NEW** (keyframe literal) | transient, overlay cells |
| Shooting-star 22 % | `#8df2b2` = `rgb(141, 242, 178)` | **NEW** (keyframe literal) | transient |
| Shooting-star glow / tail | `#57e086f2` = `rgba(87, 224, 134, 0.95)` · `#57e08699` = `rgba(87, 224, 134, 0.6)` · `#57e08673` = `rgba(87, 224, 134, 0.45)` | **NEW** (keyframe literals) | transient |
| Marker dot — idle | `#ff6b00` = `rgb(255, 107, 0)` | **NEW** (`--sci-orange`) — do **not** substitute `bios-amber #f59e0b` | `r0.0.1.0.{3..12}.0` |
| Marker dot — active / selected | `#ff8a3d` = `rgb(255, 138, 61)` | **NEW** (`--sci-orange-hi`) | `is-active` / `is-selected` dots; active axis label; tooltip year (`text-[#ff8a3d]`) |
| Marker glow / ring rgba(255,107,0,α) | α = 0.18, 0.5 (idle) · 0.3, 0.72 (active) · 0.45, 0.8 (selected) · 0.6 (pulse ring border) | **NEW** | see Borders, Shadows, Effects |
| Curve stroke | `#ffebdfb3` = `rgba(255, 235, 223, 0.7)` (computed `rgba(255, 235, 223, 0.7)`) | **NEW** (`--sci-curve`) | `svg path.sci-key-line` (`r0.0.1.0.2.0.0`) |
| Curve glow | `drop-shadow(0 0 2px #ff8a3d8c)` = `rgba(255, 138, 61, 0.55)` | **NEW** | same path |
| Drop lines | `#ffffff52` = `rgba(255, 255, 255, 0.32)` | **NEW** (`--sci-dropline`) | `svg line.sci-dropline` ×10 |
| Axis label — idle | `#939aa6` @ opacity 0.6 (`text-[var(--sci-fg-muted)] opacity-60`) | `text-bios-muted opacity-60` | `r0.0.1.1.{0..9}` |
| Axis label — future (after selected year) | `#939aa6` @ opacity 0.25 (`opacity-25`) | `text-bios-muted opacity-25` | same |
| Axis label — active | `#ff8a3d`, opacity 1 (no opacity class) | **NEW** (`text-[#ff8a3d]`) | same |
| Tooltip panel bg / arrow bg | `#1a1c20` (`--sci-panel`) | `bg-bios-panel` (exact) | tooltip `r0.0.1.0.<n>.1.0` / `.1.1` |
| Tooltip / arrow border | `#c9d4e41a` = `rgba(201, 212, 228, 0.1)` (`--sci-border`) | **NEW** (`--sci-border`). Near-miss: `border-bios-border-subtle` = `#c9d4e414` (0.078) and `border-bios-border` = `#c9d4e41f` (0.122) — neither is exact | tooltip box + arrow |
| Tooltip year | `#ff8a3d` | **NEW** | tooltip |
| Tooltip title | `#c9d4e4` (`--sci-fg`) | `text-bios-fg` | tooltip |
| Tooltip detail | `#939aa6` (`--sci-fg-muted`) | `text-bios-muted` | tooltip |
| Tooltip shadow | `0 8px 24px -12px rgba(0,0,0,0.6)` | **NEW** (arbitrary value `shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]`) | tooltip box |
| Caption year (idle one-liner) | `#8edc87` (`--ml-accent`) | `text-bios-green` | `r0.0.2.0.0.0.0` |
| Caption title | `#c9d4e4` (`--ml-fg`) | `text-bios-fg` | `r0.0.2.0.0.0.1.0` |
| Caption detail | `#939aa6` (`--ml-fg-muted`) | `text-bios-muted` | `r0.0.2.0.0.0.1.1` |
| Selected panel: year, source link (+ arrow svg stroke `currentColor`) | `#8edc87` (`text-green` → `--green`) | `text-bios-green` | `.mt-8 > div span.font-mono`, `a` |
| Selected panel: `h3` | `#c9d4e4` (`text-fg`) | `text-bios-fg` | `.mt-8 h3` |
| Selected panel: `p` (detail) / `p` (summary) | `#939aa6` (`text-fg-muted` / `text-fg-secondary` → `--text-secondary`, same value) | `text-bios-muted` | `.mt-8 p` ×2 |
| Close button icon (rest → hover) | `#939aa6` → `#c9d4e4` | `text-bios-muted hover:text-bios-fg` | `.mt-8 button[aria-label="Close moment"]` |
| Close button bg (rest → hover) | transparent → `#ffffff0d` = `rgba(255, 255, 255, 0.05)` (`hover:bg-white/5`) | `hover:bg-white/5` (stock Tailwind) | same |
| Focus ring (all buttons) | `0 0 0 2px #050608, 0 0 0 4px #fff` (`ring-2 ring-white ring-offset-2 ring-offset-bg`) | `ring-white ring-offset-bios-ink` | marker hit buttons, close button |
| Marker focus outline | `2px solid #ff8a3d`, `outline-offset: 2px` | **NEW** (`.sci-key-hit:focus-visible`) | marker hit buttons `r0.0.1.0.{3..12}.1` |

---

### Backgrounds

**Section / wrappers:** no background on `r0`, `r0.0`, `r0.0.1` (`.sci-monitor`), `r0.0.1.0` (`.sci-chart`) — all computed `backgroundColor: rgba(0, 0, 0, 0)`, `backgroundImage: none`, no border/shadow/filter. The visible background is the body's `#050608`. No gradient, mesh, noise, image, or `url()` in this unit (nothing to add to `clone/public`).

**Stacking order, bottom → top** (all inside `.sci-chart`, `relative`):

| # | Layer | Path | Colour content |
|---|---|---|---|
| 0 | page background | body | `#050608` |
| 1 | **Layer A — base grid** (in flow, defines chart height) | `r0.0.1.0.0` (`grid w-full gap-[6px]`; 900 cells @≥800, 792 @<800) | every cell `#1a1c20`, except ≈1 % "sprinkle" cells (`b(row,col) > 0.985`) which are `rgba(24, 58, 22, 0.92)`. **Identical in every state** (never clipped). |
| 2 | **Layer B — overlay grid** (`absolute inset-0 grid`, framer-motion `clip-path`) | `r0.0.1.0.1` (same tracks/cell count) | cells `transparent`/unset except the "curve fill": 130 coloured cells @≥800 (134 @<800), colours = levels 1–4 below. Clipped by `clip-path: inset(0 X% 0 0)` (X animates, see Effects). Sits **exactly over** layer A (same rects), so an overlay cell replaces the base cell colour; overlay cells with no style show the base cell through. |
| 3 | curve + drop lines SVG | `r0.0.1.0.2` (`sci-timeline-reveal … z-10`) > `div` (clip-path, same X) > `svg` | stroke/glow, no fill (`fill: none`) |
| 4 | marker wrappers | `r0.0.1.0.{3..12}` (`absolute z-20`) | dot (bg + box-shadow), `::after` pulse ring, transparent hit `button`, tooltip (`z-30` inside the wrapper) |
| 5 | (below chart, normal flow) | `r0.0.1.1` axis labels; `r0.0.2` caption / selected panel | text only |

**Cell grid — exact default state (validated).** Rule (also the whole spec — no per-year data):

```
b(r,c)   = abs(43758.5453 * sin(12.9898*r + 78.233*c)) mod 1              # deterministic noise, identical every load
config   = window ≥ 800px ? {cols:90, rows:10, K:7.5, gap:6px, radius:1px}
                          : {cols:44, rows:18, K:6.4, gap:1px, radius:2px}   # JS matchMedia('(max-width: 799.98px)'); SSR/first paint = desktop config
w(c)     = cols==90 ? c : c/(cols-1)*89
k(c)     = round( (exp(w(c)/89*K) - 1) / (exp(K) - 1) * rows )              # column height in cells (0 → no fill)
levels   = {1:'rgba(24, 58, 22, 0.92)', 2:'rgba(36, 82, 34, 0.94)', 3:'rgba(72, 138, 68, 0.82)', 4:'#8edc87'}
LAYER A cell(r,c):  b > 0.985 ? levels[1] : 'var(--sci-activity-empty)'   # #1a1c20
LAYER B cell(r,c):  n = rows-1-r                                            # 0 = bottom row
    if n >= k(c):          b > 0.985 ? levels[1] : (no background)          # sprinkle repeated above the fill
    else: d = k(c)-1-n     # 0 = top cell of that column's fill
        d==0 → 4 ; d==1 → (b>0.55 ? 4 : 3) ; d==2 → 3 ; d==3 → (b>0.4 ? 2 : 1) ; d>=4 → (b>0.75 ? 2 : 1)
```

Cell counts @1440/1024/800 (desktop): layer A 889 empty + 11 sprinkles; layer B 770 blank, 38 × L1, 16 × L2, 33 × L3, 43 × L4 = 130 coloured. @768/390/799 (phone): layer A 784 empty + 8 sprinkles; layer B 658 blank, 56 × L1, 23 × L2, 24 × L3, 31 × L4 = 134 coloured. Verified against live computed `backgroundColor` for **all** cells of both layers at 1440, 800, 1024, 799, 768, 390 — the only differences were cells caught mid star-flash.

Layer-A sprinkle (row,col): desktop `(0,62) (1,31) (2,40) (2,71) (3,48) (3,75) (5,11) (5,17) (5,40) (7,42) (9,73)`; phone `(1,31) (2,40) (5,11) (5,17) (5,40) (7,42) (10,37) (14,9)`. Fill first appears at col 54 (desktop, height 1) / col 20 (phone). Desktop column heights `k(c)`: `0` ×54 (cols 0–53), `1` ×13 (54–66), `2` ×6 (67–72), `3` ×4 (73–76), `4` ×3 (77–79), `5` ×2, `6` ×2, `7` ×2, `8` ×2 (80–87), `9` (88), `10` (89). Full arrays (both configs) are in `cells.json` (`columnHeights`).

Layer B map, `.`=blank, `d`=L1 `rgba(24,58,22,.92)`, `m`=L2, `M`=L3, `G`=L4 `#8edc87`, `_`=no style. Row 0 = top. **Desktop 90 × 10:**
```
______________________________________________________________d__________________________G
_______________________________d________________________________________________________GM
________________________________________d______________________________d______________GGMM
________________________________________________d__________________________d________GGMMMm
__________________________________________________________________________________GGMGMMmd
___________d_____d______________________d_______________________________________GGMMMMdmdd
_____________________________________________________________________________GGGMMMMdmdddd
__________________________________________d______________________________GGGGMMGMMmmddmddm
___________________________________________________________________GGGGGGMGGGMMMdmddmmddmd
______________________________________________________GGGGGGGGGGGGGMGMGMMMMMMmddmdddddmddm
```
**Phone 44 × 18:**
```
___________________________________________G
_______________________________d___________M
________________________________________d_GM
__________________________________________Md
__________________________________________Md
___________d_____d______________________dGmd
________________________________________GMdm
________________________________________MMmm
_______________________________________GMmdd
______________________________________GMmddm
_____________________________________dGMmmdd
_____________________________________GMmdddm
____________________________________GGdddmdd
__________________________________GGGMdmdddm
_________d_______________________GMGMddddddd
______________________________GGGMMMddmmmddd
___________________________GGGGGMMmmdddddmdd
____________________GGGGGGGGMMMMMmdddmdddmdd
```
Source markup writes these as inline `style="background:#8edc87"` / `style="background:rgba(72, 138, 68, 0.82)"` etc. (React `style={{background: …}}`), base blanks as `style="background:var(--sci-activity-empty)"`. Cells have **no transition** (`transition: all` = the 0 s default) and no border/shadow of their own.

---

### Borders, Shadows, Effects

| Element | Property | Exact value | Notes |
|---|---|---|---|
| Cells (A and B) | `border-radius` | `1px` @≥800 (`rounded-[1px]`), `2px` @<800 (`rounded-[2px]`) | no border, no shadow, no opacity change |
| Marker dot `.sci-key-dot` (`r0.0.1.0.<n>.0`), idle | `background` | `#ff6b00` | `transition: background 0.15s, box-shadow 0.15s, opacity 0.15s` all `cubic-bezier(0.4,0,0.2,1)` (`transition-[background,box-shadow,opacity] duration-150`) |
| | `box-shadow` | `rgba(255,107,0,0.18) 0 0 0 3px, rgba(255,107,0,0.5) 0 0 10px 1px` (source hex: `0 0 0 3px #ff6b002e,0 0 10px 1px #ff6b0080`) | |
| `.is-active` (hover-preview **or** autoplay pick; also tooltip shown) | `opacity` / `background` / `box-shadow` | `1` / `#ff8a3d` / `rgba(255,107,0,0.3) 0 0 0 4px, rgba(255,107,0,0.72) 0 0 16px 3px` (`#ff6b004d`, `#ff6b00b8`) | |
| `.is-selected` (clicked) | same trio | `1` / `#ff8a3d` / `rgba(255,107,0,0.45) 0 0 0 4px, rgba(255,107,0,0.8) 0 0 18px 4px` (`#ff6b0073`, `#ff6b00cc`) | pulse ring is **disabled** on selected (`:not(.is-selected)::after`) |
| `.is-future` (marker right of the selected year; `col > N`) | `opacity` / `box-shadow` | `0.3` / `none` (bg stays `#ff6b00`) | CSS order in stylesheet: `.is-future`, then `.is-active`, then `.is-selected` (same specificity ⇒ later wins). **Verified:** a hovered future marker (`is-active is-future`) renders `opacity 1`, `#ff8a3d`, active shadow. |
| Dot `::after` (pulse ring) | border / geometry / anim | `1px solid rgba(255,107,0,0.6)` (`#ff6b0099`), `border-radius: 9999px`, `position:absolute; inset:-3px` (⇒ 15 × 15 around the 9 × 9 dot), resting `opacity: 0` | `sci-key-pulse 2.4s ease-out infinite`, `animation-delay: var(--pulse-delay)` = `0.2s × index` (0.00 … 1.80 s); keyframes `0% {opacity:.7; transform:scale(.8)}` → `100% {opacity:0; transform:scale(2.3)}`. Applies to every non-selected dot (including the active one). Paused (`animation-play-state: paused`) when `[data-animation-active="false"]` (section off-screen). Only present with `.sci-animate` (i.e. not reduced-motion). |
| Dot entrance | animation | `sci-dot-in 0.45s ease backwards`, `animation-delay = 0.2 + xPercent/100 × 0.9` s → 0.25, 0.32, 0.38, 0.54, 0.65, 0.77, 0.89, 0.99, 1.04, 1.09 s | `0% {opacity:0; transform:scale(0)}` → `100% {opacity:1; transform:scale(1)}`; colour-neutral |
| Marker hit `button.sci-key-hit` | focus-visible | `outline: 2px solid #ff8a3d; outline-offset: 2px` **plus** Tailwind ring `box-shadow: 0 0 0 2px #050608, 0 0 0 4px #fff` | `rounded-full`, transparent, `inset-[-18px]` (45 × 45); hover: `hover.json` = "NO visible computed-style change" on the button itself (the hover effect is the dot/label/tooltip via React state) |
| Curve `path.sci-key-line` | `stroke` / `stroke-width` / `filter` | `rgba(255,235,223,0.7)` (`#ffebdfb3`) / `1.5` (non-scaling) / `drop-shadow(0 0 2px rgba(255,138,61,0.55))` (`#ff8a3d8c`) | `fill: none`, round joins/caps; path `d` = `M5.00 96.00 L12.78 92.50 L19.44 89.00 L37.22 79.90 L49.44 76.40 L63.89 71.50 L76.11 61.00 L87.22 47.00 L93.89 33.00 L99.44 5.00` in a `0 0 100 100` viewBox (`preserveAspectRatio="none"`, `overflow-visible`) |
| Drop lines `line.sci-dropline` ×10 | `stroke` / width / dash | `rgba(255,255,255,0.32)` (`#ffffff52`) / `1` / `2 3` (non-scaling) | from each marker's `y` down to `y2=100` |
| Reveal wipe (load) | `clip-path` animation on `.sci-timeline-reveal` | `sci-wipe 1.3s cubic-bezier(0.4,0,0.2,1) forwards`: `inset(0 100% 0 0)` → `inset(0)` | curve + drop lines only; runs once at hydration; under `.sci-animate` |
| Year-reveal clip (select) | `clip-path` on layer B **and** on the SVG's inner `div` | `inset(0 X% 0 0)`, `X = N ≥ 90 ? 0 : (1 − (N + 0.5)/90) × 100`, N = selected marker's `col` (4, 11, 17, 33, 44, 57, 68, 78, 84, 89 for 1665 … 2026; 2026 ⇒ N=90 ⇒ X=0). Verified: 1665 → `inset(0px 95% 0px 0px)`, 1859 → `87.22%`, deselect/2026 → `0%`. Tween: framer-motion `animate(value, X, {duration: 0.55, ease: [0.4,0,0.2,1]})` (duration 0 if reduced-motion) | Layer A is never clipped ⇒ right of the selected year only the empty/sprinkle base is visible. **No colour changes** — pure mask. |
| Tooltip box | `background` / `border` / `box-shadow` | `#1a1c20` / `1px solid rgba(201,212,228,0.1)` / `0 8px 24px -12px rgba(0,0,0,0.6)`; `border-radius: 5px` | `pointer-events-none`, only ≥800px (`hidden tablet:block`) |
| Tooltip arrow | `background` / border | `#1a1c20` / `rgba(201,212,228,0.1)`, 6 × 6 rotated 45°: above-marker variant borders `b`+`r`; below-marker variant (`flip`, markers with level > 0.62 = 2024, 2026) borders `l`+`t` | |
| Axis labels | `opacity` | `0.6` (idle), `0.25` (future), `1` (active/orange) | `transition-colors duration-150` (colour only; opacity flips instantly) |
| Selected panel (`.mt-8 > div[aria-live=polite]`) | entrance | `animation: 0.4s ease-out both fade-in` (`0%{opacity:0}` → `100%{opacity:1}`), only when `prefers-reduced-motion: no-preference` (`motion-safe:animate-fade-in`) | |
| Panel source link | hover | `opacity: 1 → 0.7`, `transition: opacity 0.15s cubic-bezier(0.4,0,0.2,1)` | colour unchanged |

No `mix-blend-mode`, no `backdrop-filter`, no `filter` other than the curve's `drop-shadow`, no `text-shadow`, no `opacity` on wrappers.

---

### Interactive state colors

`hover.json` covers only one element — `button.sci-key-hit` (`r0.0.1.0.3.1`) — and reports **"NO visible computed-style change"**. The real hover language is React state (`onPointerEnter` on the hit button, mouse only; `pointerType === "mouse"`) that swaps classes on the dot, label, tooltip and caption; all transitions `150ms cubic-bezier(0.4,0,0.2,1)`. Verified by probes.

| Element | Idle | Active (hover preview / autoplay) | Selected (click) | Future (right of selected) |
|---|---|---|---|---|
| Dot bg | `#ff6b00` | `#ff8a3d` | `#ff8a3d` | `#ff6b00` |
| Dot shadow | `rgba(255,107,0,.18) 0 0 0 3px, rgba(255,107,0,.5) 0 0 10px 1px` | `rgba(255,107,0,.3) 0 0 0 4px, rgba(255,107,0,.72) 0 0 16px 3px` | `rgba(255,107,0,.45) 0 0 0 4px, rgba(255,107,0,.8) 0 0 18px 4px` | `none` |
| Dot opacity | 1 | 1 | 1 | 0.3 (but 1 if it is also hovered/active) |
| Dot pulse ring | pulsing | pulsing | none | pulsing (at dot opacity 0.3) |
| Axis label | `#939aa6` @0.6 | `#ff8a3d` @1 | `#ff8a3d` @1 (it is the active one; hovering a different marker moves orange there and leaves the selected label `#939aa6` @0.6) | `#939aa6` @0.25 |
| Tooltip | hidden | shown on the **active** marker (year `#ff8a3d`, title `#c9d4e4`, detail `#939aa6`) | shown only on the active marker (selected marker keeps `is-active` when nothing else is hovered ⇒ its tooltip stays) | — |
| Caption (one-liner `li`) | year `#8edc87`, title `#c9d4e4`, detail `#939aa6`, `li` opacity 1 (list is filtered to the single active milestone, so the "dimmed sibling" `opacity-30` branch never renders) | same | replaced by the selected panel (year `#8edc87` `text-body-lg` → `tablet:text-headline-3`, h3 `#c9d4e4`, detail `#939aa6`, summary `#939aa6`, source link `#8edc87` hover opacity 0.7, close button `#939aa6` → hover `#c9d4e4` + bg `rgba(255,255,255,0.05)`) | — |
| Layer-B clip | `inset(0 0% 0 0)` | unchanged | `inset(0 X% 0 0)` per year (table above) | — |

Additional state details, measured:
- **Autoplay** (`hovered` = idle pick): 2 600 ms `setInterval` cycling the 10 milestones in order (1665 → … → 2026 → 1665), first pick immediate on mount; paused while any marker is hovered or one is selected; on pointer-leave the last-hovered marker stays the active pick and the next tick advances to the following one; off when the section is out of view / reduced-motion. (Measured intervals in headless ranged 1.2–4.4 s because of timer throttling; the code constant is 2 600.) Colour effect: the dot/label/tooltip/caption of the *current* pick get the "active" column above, the previous pick returns to idle over 150 ms.
- **Selected click** toggles (`u(t => t === e ? null : e)`); selecting 2026 ≙ N=90 ⇒ no `is-future`, no clip; pressing Escape closes the panel.
- Selecting a year does **not** recolour any cell — only the overlay mask and the marker classes change.
- `aria-label` flips to `"<year>: <label>. Showing this moment; activate to return to present."` and `aria-pressed="true"` on the selected marker (no visual style tied to `aria-pressed`).
- **Focus**: markers → orange 2 px outline (offset 2) + `#050608`/`#fff` ring (both drawn). Close button → same Tailwind ring, and the UA `outline: auto` in `rgb(201, 212, 228)` (computed `rgb(201, 212, 228) auto 1px`).
- Touch: `onPointerEnter` ignores non-mouse pointers ⇒ on phones only autoplay + tap-select change colours; tooltip and axis labels are `display:none` below 800 px.

---

### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie. One inline SVG (`svgs/0.svg`, `viewBox="0 0 100 100"`): 10 `line.sci-dropline` (`stroke-width="1" stroke-dasharray="2 3"`, colours come from the class: `rgba(255,255,255,0.32)`) + 1 `path.sci-key-line` (`fill="none" stroke-width="1.5"`, colour/filter from class). No gradients, no `fill` colours. Drop-line x positions (%): 5, 12.78, 19.44, 37.22, 49.44, 63.89, 76.11, 87.22, 93.89, 99.44 (y1 = 96, 92.5, 89, 79.9, 76.4, 71.5, 61, 47, 33, 5).

**Shooting-star flash** (the only per-cell animation; DOM cells, not canvas). Source keyframes (from compiled CSS; measured via `getKeyframes()` on live cells):
```
@keyframes sci-shooting-star {
  0%   { background-color: #eafff2; box-shadow: 0 0 8px #57e086f2; }   /* rgb(234,255,242); rgba(87,224,134,.95) 0 0 8px 0 */
  22%  { background-color: #8df2b2; box-shadow: 0 0 5px #57e08699; }   /* rgb(141,242,178); rgba(87,224,134,.6) 0 0 5px 0 */
  55%  { background-color: #57e08673; }                                /* rgba(87,224,134,.451) — shadow eases to none */
  /* no `to`: end frame = the cell's own background, box-shadow: none */
}
```
Applied per cell as inline `animation: sci-shooting-star 720ms ease-out <delay>ms 1 none` (ease-out per keyframe interval, fill-mode `none`), where `delay = (rows − 1 − row) × 55 ms` (bottom cell first ⇒ the flash climbs the column). Spawn rule: every 2 200 ms, up to 12 random-column tries; a column qualifies if `k(col) > 0`, `w(col) ≤ N` (i.e. inside the revealed area) and `round(w(col))` is **not** one of the 10 milestone columns; star covers rows `≥ rows − k(col)` of that column (the whole filled stack, top→bottom); removed after `(rows−1−targetRow)×55 + 720` ms. Only when motion is enabled (section in view, not reduced-motion). Each star is one column's whole fill stack (`k(col)` cells, 1–10 on desktop), and 0–2 stars overlap at any instant; end colour of each star cell equals its normal level colour (e.g. `rgb(142,220,135)` for level 4). Sampled mid-flight values seen in probes (`rgb(234,255,242)`, `rgba(87,224,134,0.45)`, `rgba(98,228,143,0.51)`, …) all interpolate these keyframes.

---

### CSS Custom Properties

Resolved on `:root` (`getComputedStyle(document.documentElement)`); site is `<html data-theme="dark">`.

| Property | Resolved value | Defined via | Read by (this unit) | In `globals.css`? |
|---|---|---|---|---|
| `--bg` | `#050608` | `--ide-bg` | `ring-offset-bg` (focus rings) | as `--color-bios-ink` / `--background` — use `ring-offset-bios-ink` |
| `--sci-fg` | `#c9d4e4` | `--bios-color-fg` | tooltip title | not registered — equals `--color-bios-fg` |
| `--sci-fg-muted` | `#939aa6` | `--bios-color-muted` | tooltip detail, axis labels | not registered — equals `--color-bios-muted` |
| `--sci-panel` | `#1a1c20` | `--bios-dark-panel` | tooltip box + arrow bg | not registered — equals `--color-bios-panel` |
| `--sci-border` | `#c9d4e41a` | literal in the dark theme block (overrides `--bios-border-default` #c9d4e41f) | tooltip box + arrow border | **NEW** |
| `--sci-activity-empty` | `#1a1c20` | `--bios-dark-panel` | every base-layer cell (inline `background:var(--sci-activity-empty)`) | **NEW** (or inline `#1a1c20`/`bg-bios-panel`) |
| `--sci-green` | `#8edc87` | `--bios-color-green` | **not read** in this unit's markup (defined only) | not registered (= `--color-bios-green`) |
| `--sci-ch-grey` | `#939aa6` | `--bios-color-muted` | **not read** | — |
| `--ml-accent` | `#8edc87` | `--bios-color-green` | caption year | equals `--color-bios-green` |
| `--ml-fg` | `#c9d4e4` | `--bios-color-fg` | caption title | equals `--color-bios-fg` |
| `--ml-fg-muted` | `#939aa6` | `--bios-color-muted` | caption detail | equals `--color-bios-muted` |
| `--ml-fg-secondary` | `#939aa6` | `--bios-color-muted` | only the non-active list-row title (never rendered here) | — |
| `--pulse-delay` | inline per marker: `0.00s, 0.20s, … 1.80s` | inline style | dot `::after` animation-delay | n/a (inline) |
| `--text-primary` / `--text-secondary` / `--text-muted` / `--green` | `#c9d4e4` / `#939aa6` / `#939aa6` / `#8edc87` | behind `text-fg` / `text-fg-secondary` / `text-fg-muted` / `text-green` in the selected panel | selected panel text | map to `text-bios-fg` / `text-bios-muted` / `text-bios-muted` / `text-bios-green` |

Recommended additions (plain `:root` custom properties, same convention as the `--de-*` block; NOT `@theme`, because the source consumes them via arbitrary values / raw CSS):
```css
:root {
  --sci-fg: #c9d4e4;  --sci-fg-muted: #939aa6;  --sci-panel: #1a1c20;
  --sci-border: #c9d4e41a;  --sci-activity-empty: #1a1c20;
  --ml-accent: #8edc87; --ml-fg: #c9d4e4; --ml-fg-muted: #939aa6;
}
```
Custom CSS to port **verbatim** (from the compiled stylesheet; identical to `custom-css.css` plus the rules that file omitted — `.sci-key-line`, `.sci-dropline` and `@keyframes sci-shooting-star` were not in that dump):
```css
.sci-key-line { stroke: #ffebdfb3; filter: drop-shadow(0 0 2px #ff8a3d8c); }
.sci-dropline { stroke: #ffffff52; }
.sci-key-dot { background: #ff6b00; box-shadow: 0 0 0 3px #ff6b002e, 0 0 10px 1px #ff6b0080; }
.sci-key-dot.is-future   { opacity: .3; box-shadow: none; }
.sci-key-dot.is-active   { opacity: 1; background: #ff8a3d; box-shadow: 0 0 0 4px #ff6b004d, 0 0 16px 3px #ff6b00b8; }
.sci-key-dot.is-selected { opacity: 1; background: #ff8a3d; box-shadow: 0 0 0 4px #ff6b0073, 0 0 18px 4px #ff6b00cc; }
.sci-key-dot::after { content: ""; opacity: 0; border: 1px solid #ff6b0099; border-radius: 9999px; position: absolute; inset: -3px; }
.sci-key-hit:focus-visible { outline-offset: 2px; outline: 2px solid #ff8a3d; }
.sci-timeline-reveal { clip-path: inset(0); }
.sci-animate .sci-timeline-reveal { animation: 1.3s cubic-bezier(.4,0,.2,1) forwards sci-wipe; }
.sci-animate .sci-key-dot { animation: .45s backwards sci-dot-in; }
.sci-animate .sci-key-dot:not(.is-selected)::after { animation: 2.4s ease-out infinite sci-key-pulse; animation-delay: var(--pulse-delay, 0s); }
[data-animation-active=false] .sci-key-dot:not(.is-selected)::after { animation-play-state: paused; }
@keyframes sci-wipe   { 0% { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
@keyframes sci-dot-in { 0% { opacity: 0; transform: scale(0); } to { opacity: 1; transform: scale(1); } }
@keyframes sci-key-pulse { 0% { opacity: .7; transform: scale(.8); } to { opacity: 0; transform: scale(2.3); } }
@keyframes sci-shooting-star {
  0% { background-color: #eafff2; box-shadow: 0 0 8px #57e086f2; }
  22% { background-color: #8df2b2; box-shadow: 0 0 5px #57e08699; }
  55% { background-color: #57e08673; }
}
```
(`.sci-key-dot.is-*` order matters — keep `is-future` before `is-active` before `is-selected`. The dot inline `animation-delay` = `0.2 + x/100×0.9` s and `--pulse-delay` = `0.2×index` s are set per element in markup.)

The source also ships `[data-theme=light]` overrides for these classes (`.sci-key-line{stroke:#b45309eb;filter:drop-shadow(0 0 1px #ea580c66)}`, `.sci-dropline{stroke:#0a0a0a42}`, light `--sci-*`/`--ml-*` values); the live site is always `data-theme="dark"`, so **do not port them**.

---

### Dark/light, transparency, blur

- Permanently dark: `<html data-theme="dark">`, computed `color-scheme: dark`; the compiled CSS has **zero** `prefers-color-scheme` rules (only `prefers-reduced-motion`). `[data-theme=light]` rules exist but are never activated on the homepage.
- `backdrop-filter`: none. `filter`: only the curve `drop-shadow` above. `mix-blend-mode`: none.
- Translucent layers (alpha < 1): cell levels 1–3 (`0.92`, `0.94`, `0.82` — they sit over the base cell / `#050608`, i.e. overlay cells composite over a `#1a1c20` base cell, not over the page bg); marker glow rgba orange; pulse ring `0.6→0`; curve stroke `0.7`; drop lines `0.32`; tooltip border `0.1`, tooltip shadow `0.6`; axis labels via `opacity` (`0.6`/`0.25`); close-button hover bg `0.05`; star flash colours.
- Colour-mix note: Tailwind v4 compiles `hover:bg-white/5` to `color-mix(in oklab, #fff 5%, transparent)` (computed `oklab(0.999994 … / 0.05)`) with a `#ffffff0d` fallback; stock Tailwind v4 in the clone reproduces this.

---

## Flags for merge

1. **Cell map is algorithmic and viewport-dependent, not year-dependent.** Desktop config (≥ 800 px, incl. 1024): 90 × 10 = 900 cells/layer, `gap-[6px]`, `rounded-[1px]`; phone config (< 800 px, incl. 768/390): 44 × 18 = 792 cells/layer, `gap-px`, `rounded-[2px]`. The switch is **JS `matchMedia('(max-width: 799.98px)')`** (SSR renders the desktop config first), so it is an actual DOM change (1,868 → 1,652 elements), not CSS hiding. Layout/Components: two-layer structure (base grid in flow + overlay grid absolutely positioned) must be reproduced. `docs/qa/assets/legibility-curve/cells.json` (written by another agent) matches my derivation exactly (levels string == mine, sprinkle indices == mine) — I did **not** overwrite it; the ASCII maps above are an independent check. It intentionally stores a rule + compact map, not 1,800 records.
2. **Hidden state the brief didn't list — the year *selection* panel** (click → panel replaces the caption; overlay clip; `is-future` markers, `opacity-25` labels). Colours for it are specified above; layout/typography are the other agents' (typography.md already documents the panel).
3. **Shooting-star flashes** (`sci-shooting-star`, 720 ms, one every 2.2 s on a random qualifying column) are JS-driven per-cell animations that a static clone will lack; the keyframes are in the CSS block and the spawn rule is in §Canvas. Not extractable from `hover.json`/`anims.json` (they were not running at capture time). Animation agent should decide whether to implement.
4. **`.sci-key-line`, `.sci-dropline`, `.sci-monitor`, `.sci-chart` are absent from `custom-css.css`** (the extractor skipped them) — the values in this file come from the compiled CSS (`013e21c4b4e5cbda.css`). `.sci-monitor`/`.sci-chart` have no rules at all (pure hooks). Any other unit whose `custom-css.css` looks incomplete for SVG-child classes should be re-checked the same way.
5. **Conflict to resolve with `docs/RECON.md` / README:** README says `phone:` = `max-width: 799px` (and `clone/src/app/globals.css` defines it so), but the typography agent found the live `phone:*` utilities compile to `min-width: 390px`. For *colours* this is irrelevant (no `phone:`-prefixed colour utility here); the only breakpoint-dependent colour behaviour (grid config) is JS `< 800`.
6. **Token gaps for Phase 4:** add `--sci-border #c9d4e41a` (no exact `bios-border-*` match; 0.10 alpha vs 0.078/0.122), the orange pair `#ff6b00` / `#ff8a3d` (nothing in the palette is close — `bios-amber #f59e0b` is a different hue, don't substitute), the 4 cell-level colours, the curve/dropline rgba's and the star keyframe colours. Everything else maps to existing `bios-*` tokens (`bios-panel` = tooltip/empty-cell `#1a1c20` exactly; `bios-green` = `#8edc87` exactly; `bios-fg`/`bios-muted` exact).
7. **Close-button focus outline:** the source shows the UA `outline: auto` in `#c9d4e4` (from a global `outline-color`), whereas the clone's `@layer base { * { @apply … outline-ring/50 } }` would tint it `bios-green` @50 %. Cosmetic; add `outline-[#c9d4e4]` on that button (or a local override) if pixel parity for keyboard focus matters.
8. **Verified vs. unverified.** Verified by probe: every hex/rgba above (computed or compiled-CSS target), cell maps at 6 widths, clip values for 1665/1859/2026/deselect, hover/selected/future dot + label + tooltip + caption colours, close-button hover, focus rings, autoplay is 2 600 ms in code. `[UNVERIFIED]`: exact interpolated colour of a cell at an arbitrary instant mid-star (only keyframes are known; interpolation is the browser's default in sRGB for `background-color` and `box-shadow`); pixel-level appearance of the 0.3-opacity future dot's glow-less state beyond the CSS rule (rule is exact). No touch-device (real pointer-type) run was done — mouse-only gating was read from source, confirmed only by the absence of tooltips at 390/768 emulation (`display:none`).
9. **Idle snapshots in `elements.*.jsonl` are moving**: marker `is-active`, label orange, caption text, tooltip presence and 1–5 cells' colours (star flashes: e.g. cell `r0.0.1.0.1.<i>` at row 9 col 76 read `rgb(234,255,242)`) differ per capture. Use the state tables above, not the dumps, for those.
