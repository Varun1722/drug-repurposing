## Layout Analysis — Pipeline (`#pipeline`, "From prompt to vial, one pipeline")

> Sources: `docs/qa/sections/pipeline/{elements.<vw>.jsonl, dom.html, shot-<vw>-r0.png, meta.json}` plus isolated Playwright probes
> (scratch: `.../scratchpad/pipeline-layout/probe*.mjs`) run at 320/375/389/390/600/767/768/799/800/900/1023/1024/1280/1440/1920/2560,
> and a `CanvasRenderingContext2D` hook + read of the site's own chunk `_next/static/chunks/94bf4344c74907c3.js`
> (module `23206` = `PipelineLoopCirculation`, module `99234` = `IterativeLoopGroup`, module `2914` = `useAnimationActivity`).
> All rects are **root-relative** (root = `#pipeline` top-left = 0,0) unless stated. Section page-y @1440 = 5308.

### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

| Part | Model | Evidence |
|---|---|---|
| Heading, sub-copy, panel, 9 stage cards, `→` arrows, terminal line | **static** | 0 DOM mutations in 20 s in view (MutationObserver, subtree+attributes+characterData); all opacity 1, no transforms, no scroll-reveal (sampled at 150 ms from first scroll-in); `getAnimations({subtree:true})` = `[]`; `anims.json` empty. |
| Stage cards (desktop tree) | **hover-driven, CSS-only, cosmetic** — border colour only | `transition-colors duration-150` + `hover:border-[color:var(--pl-border-strong)]`. Measured: pre-loop card (01) border `rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)`; in-loop cards (04, 09) `rgba(0,0,0,0)` → `rgba(201,212,228,0.18)`. No transform, no bg change, `cursor: auto`, cards are `<div>`s (not focusable, no handlers — `tabIndex`/`onclick` scan of `#pipeline *` = none). Mobile list rows have no hover style. `hover.json` is `[]` (extractor found no interactive elements). |
| Sync icon (`.pipeline-loop-icon`) | **static** | `animation-name: none`, `transform: none` on span and svg; no CSS rule for `.pipeline-loop-icon` exists in any stylesheet (`custom-css.css` = "no custom-class rules found"; full CSSOM walk for `pipeline|loop|animation-active` found only the unrelated hero/bento/sci-key pause rules). It does **not** rotate. |
| **Loop-box outline + particles** (`<canvas data-animation-canvas="pipeline">`) | **rAF-canvas, viewport-gated, NOT pointer-reactive** | Detailed below. |
| Mobile list (< 800 px) | **static** | plain `<ul>`; no JS. |

**The canvas is the entire visual of the "ITERATIVE LOOP" box border** — the loop group has *no CSS border*; the dashed green outline, the corner dots, the travelling arrowhead and the particle flow are all drawn on the canvas.

#### Canvas activation (`data-animation-active`)
`data-animation-active` on the loop group (`r0.0.2.1.2`) = `"true"|"false"` string, set by `useAnimationActivity(ref, {amount: 0.2})`:
`active = inView && pageVisible && !prefersReducedMotion`
- `inView`: `IntersectionObserver` on the **loop group element itself**, `threshold: 0.2` (≥20 % of its area intersecting the viewport), non-`once` (flips back to false on scroll-away). Measured: `false` at page top, `true` ≈0.8 s after scrolling the section in, `false` again ≤0.6 s after scrolling away.
- `pageVisible`: `!document.hidden` (via `visibilitychange`).
- `reducedMotion`: framer-motion `useReducedMotion()` (`prefers-reduced-motion`).
- When `active` is false the rAF loop is cancelled (effect cleanup, deps `[active, reducedMotion]`); one static frame is drawn. State (dash phase, particles) lives in refs and **persists** across activate/deactivate.
- Inside the `tablet:hidden`/`hidden … tablet:flex` split, **both trees are always in the DOM** (91 elements at every viewport). Below 800 px the canvas sits inside `display:none` (clientWidth 0 → `IntersectionObserver` never intersects → never active, and the sim guard `w>0&&h>0` also blocks). Keep the same "render both, CSS-switch" structure (a `matchMedia` swap would diverge from the source DOM).

#### Canvas sizing / DPR
- Wrapper `div.pointer-events-none.absolute.inset-0.overflow-hidden[aria-hidden]` (`r0.0.2.1.2.0`) → `canvas.absolute.inset-0.size-full` (`r0.0.2.1.2.0.0`); CSS size = loop group size (912.97×59.16 @1440).
- Backing store: `canvas.width = clientWidth * s`, `canvas.height = clientHeight * s`, `s = min(devicePixelRatio || 1, 2)`; `clientWidth/Height` are **integers** (913×59 @1440 DPR1 → attrs `width="913" height="59"`; measured 1826×118 @DPR2). `ctx.setTransform(s,0,0,s,0,0)`; all drawing in CSS px. A `ResizeObserver` on the wrapper re-sizes + redraws when width/height/dpr change.
- The wrapper's `overflow-hidden` clips the canvas: the corner dots (centre y = 0.625) and reject ticks (extend ±8 px around y ≈ 0.625 ± 3) are **half-clipped by the top edge** — this is why the screenshot shows half-dots/short downward ticks on the top border. Do not remove `overflow-hidden`, do not offset the canvas.

#### Canvas drawing (authoritative; from source + verified by call-hook)
Constants: `GREEN = "#8edc87"` (= `--pl-green`). `w,h` = canvas CSS-px size (integers). `inset = 0.625`.
```
rad      = min(5.375, (w-1.25)/2 - 0.5, (h-1.25)/2 - 0.5)        // 5.375 whenever h ≥ ~13
topLen   = max(0, w - 1.25 - 2*rad)                              // 901 @1440
sideLen  = max(0, h - 1.25 - 2*rad)                              // 47  @1440
total    = 2*topLen + 2*sideLen + 4*(π/2)*rad                    // ≈1929.8 @1440
topFrac  = topLen/total                                          // ≈0.4669 @1440
pt(f)    = point on the rounded-rect path at fraction f∈[0,1), CLOCKWISE, starting at the
           top edge just after the top-left corner: (inset+rad, inset) → right along the top
           → top-right arc → down the right side → bottom edge right→left → bottom-left arc
           → up the left side → top-left arc → back to start.
```
Per frame `draw(w,h)`:
1. `clearRect(0,0,w,h)`.
2. **Dashed outline**: `lineWidth = 1.25`; `setLineDash([5,7])`; `lineDashOffset = -dashPhase`; path = `roundRect(0.625, 0.625, w-1.25, h-1.25, rad)` (fallback for no `roundRect`: `moveTo/lineTo/arcTo` same rect); `strokeStyle = getComputedStyle(<wrapper div>).color` → inherited from the loop group's **inline style** `color: color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))` = computed `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` (≈ rgba(142,220,135,0.43)); `stroke()`; then `setLineDash([])`.
3. **Two anchor dots** (solid `#8edc87`, alpha 1): at `pt(0)` = (6, 0.625) radius **2.2**; at `pt(topFrac)` = (907, 0.625) radius **1.9** (the "intake" at top-left, "exit" at top-right of the top edge).
4. **Travelling arrowhead**: `p = (0.0035 * dashPhase) % 1`; position `pt(p)`; heading `atan2(pt(p) - pt(max(0,p-0.012)))`; `save; translate; rotate(heading); globalAlpha 0.8; fill triangle (0,0) (-6,-3) (-6,3) in #8edc87; restore`. With `dashPhase` advancing 28 px/s → **0.098 laps/s = one lap per ≈10.2 s** (≈189 px/s at 1440).
5. **Particles** (`for p of particles`): `globalAlpha = max(0, p.alpha)`; if `p.state === "reject"`: `fillStyle = "rgba(255,255,255,0.88)"; fillRect(p.x-0.5, p.y-8, 1, 16)` (a 1×16 px white vertical tick; measured only `1x16` fillRects); else `fillStyle = #8edc87; arc(p.x, p.y, p.r, 0, 2π); fill()`. Reset `globalAlpha = 1`.

Per rAF tick (only when `active && !reducedMotion && w>0 && h>0`; otherwise the tick just redraws):
```
dt = min((now - lastNow)/1000, 0.05); lastNow = now
dashPhase += 28*dt                       // outline "marching ants" AND arrowhead progress (single clock)
spawnAcc  += dt
while spawnAcc >= 0.055:                 // one particle per 55 ms ≈ 18.2/s
    spawnAcc -= 0.055
    t0 = random() * topFrac * 0.15       // starts in the first 15 % of the top edge (x ≈ 6…141 @1440)
    push { loopT:t0, speed: 0.085 + 0.04*random(),        // laps/s (≈164–241 px/s @1440)
           r: 1.1 + 0.7*random(), alpha: 0.7 + 0.3*random(),
           state:"loop", passed:[false×6], x,y = pt(t0) }
for each particle (iterate backwards):
    if state == "loop":
        prev = loopT; loopT += speed*dt; if loopT >= 1: loopT -= 1
        (x,y) = pt(loopT)
        if loopT < topFrac:                                       // on the top edge only
            for gate e in 0..5:  gx = (e+0.5)/6 * topFrac
                if !passed[e] && prev < gx && loopT >= gx:
                    passed[e] = true
                    if random() > PASS[e]:  state = "reject"; (x,y) = (pt(gx).x, pt(gx).y + (random()-0.5)*6)
    else /* reject */:  alpha -= 1.8*dt; if alpha <= 0: remove      // ≤ ~0.55 s fade, does not move
if particles.length > 140: drop the oldest (front) until 140
PASS = [0.50, 0.62, 0.71, 0.74, 0.78, 0.84]      // reject chance at gate e = 1 - PASS[e]
```
The 6 gates sit at top-edge x ≈ 81 / 231 / 381 / 531 / 681 / 831 px (canvas-local, 1440) — i.e. roughly the centres of stage columns 04…09 (verified: histogram of `fillRect` x over 20 s clusters at exactly those six values, most at the first gate). Only ≈10.7 % (Π PASS) of particles survive all six gates and circulate the whole box indefinitely (until the 140-cap evicts them); reject ticks appear along the **top edge only**. Green dots after the last gate flow down the right edge, back along the bottom, up the left edge.

`prefers-reduced-motion`: no rAF; one static frame with a fixed set of 48 particles: each has 16 % chance to be a `reject` tick at a random gate (alpha 0.35–0.90, y jitter ±3) else a green dot `r = 1.4`, alpha 0.5–0.85, evenly spaced at `f = i/48*0.98`. Dash phase 0.
Measured: ~56 fps headless, draw calls/frame ≤ 60 (≤ 31 at DPR2 short run). **No pointer listeners**: wrapper is `pointer-events-none`; mouse sweeps over the box do not alter the cadence.

### DOM skeleton

Two parallel trees inside the panel; exactly one is visible: `<800px` list (`tablet:hidden`) vs `≥800px` flow (`hidden … tablet:flex`). `aria-hidden` nodes: every `→` arrow span, the canvas wrapper, the sync svg.

```
section#pipeline  (r0)  cls="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 "
└─ div  (r0.0)  cls="mx-auto w-full max-w-[1440px]"
   ├─ h2 (r0.0.0)  cls="max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg"
   │     "From prompt to vial, one pipeline"
   ├─ p  (r0.0.1)  cls="mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]"   "Nine stages, learning from every run."
   └─ div PANEL (r0.0.2)  cls="mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10"
      │
      ├─ div MOBILE (r0.0.2.0)  cls="p-3 phone:p-4 tablet:hidden"                         ← visible < 800px only
      │  └─ ul (r0.0.2.0.0)  cls="flex flex-col"
      │     ├─ li ×3 (01–03; r0.0.2.0.0.0–.2)
      │     │    cls="flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 "
      │     │    ├─ span cls="w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]"   "01"
      │     │    └─ span cls="text-sm font-light leading-snug text-[var(--pl-fg)]"                  "Target definition"
      │     └─ li ×6 (04–09; r0.0.2.0.0.3–.8)   ← in-loop rows: full-bleed tinted
      │          cls="flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 -mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4"
      │          ├─ span cls="w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-green)]"    "04"
      │          └─ span cls="text-sm font-light leading-snug text-[var(--pl-fg)]"                  "Binder generation"
      │
      ├─ div DESKTOP FLOW (r0.0.2.1)  cls="hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex"   ← visible ≥ 800px
      │  ├─ div PRE-LOOP GROUP (r0.0.2.1.0)  cls="flex min-w-0 flex-1 items-stretch gap-1"
      │  │  ├─ div CARD WRAP ×3 (01,02,03)  cls="relative min-w-0 flex-1"
      │  │  │  └─ div CARD  cls="relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5 border-[color:var(--pl-border)] bg-[var(--pl-bg)]"
      │  │  │     ├─ span cls="font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]"   "01"
      │  │  │     └─ span cls="text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs"          "Target definition"
      │  │  └─ span ARROW ×2 (between 01→02, 02→03)  aria-hidden="true"  "→"
      │  │        cls="flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3"
      │  ├─ span ARROW (r0.0.2.1.1; direct child of the flow row, between the two groups)  same cls as above, "→"
      │  └─ div LOOP GROUP (r0.0.2.1.2)  data-animation-active="true|false"
      │        cls="relative flex min-w-0 flex-[2.1] flex-col items-stretch gap-1 overflow-visible rounded-md px-2 py-0 bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))] phone:gap-1 phone:px-2.5 tablet:flex-row tablet:gap-1 tablet:px-1.5 tablet:py-0"
      │        style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"        ← canvas strokeStyle is read from this
      │        ├─ div CANVAS WRAP (r0.0.2.1.2.0)  aria-hidden  cls="pointer-events-none absolute inset-0 overflow-hidden"
      │        │  └─ canvas (r0.0.2.1.2.0.0)  data-animation-canvas="pipeline"  cls="absolute inset-0 size-full"   [width/height set by JS]
      │        ├─ p LABEL (r0.0.2.1.2.1)  cls="absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]"
      │        │  ├─ span cls="pipeline-loop-icon inline-flex size-[18px] shrink-0 items-center justify-center"
      │        │  │  └─ svg viewBox="0 0 16 16" fill="none" cls="size-4" aria-hidden   (= svgs/0.svg = clone `SyncIcon`, identical paths)
      │        │  └─ text "iterative loop"   (rendered uppercase via CSS: "ITERATIVE LOOP")
      │        └─ div CARD ROW (r0.0.2.1.2.2)  cls="relative z-10 flex min-w-0 flex-1 flex-col items-stretch gap-1 tablet:flex-row tablet:gap-1"
      │           ├─ div CARD WRAP ×6 (04…09)  cls="relative min-w-0 flex-1"
      │           │  └─ div CARD  same cls as pre-loop card but the last two tokens are  "border-transparent bg-transparent"
      │           │     ├─ span cls="font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-green)]"   "04"
      │           │     └─ span (title, same cls as above)  "Binder generation"
      │           └─ span ARROW ×5 (between 04→05 … 08→09; none after 09)  same cls as above
      │
      └─ p TERMINAL (r0.0.2.2)  cls="break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6"
         ├─ span cls="text-[var(--pl-green)]"  "$"
         ├─ text " bios design "a stable GLP-1R agonist""      (space + text node, then:)
         └─ span cls="text-[var(--pl-fg-secondary)]"  " → ETA "
            └─ span cls="text-[var(--pl-green)]"  "~50 min"
```
Card titles in order: 01 Target definition · 02 Data retrieval · 03 Annotation · 04 Binder generation · 05 Scoring & filtering · 06 Validation · 07 Candidate selection · 08 Wet-lab synthesis · 09 Feedback loop. Numerals 01–03 use `--pl-yellow`; 04–09 use `--pl-green` (both trees).
The `→` between 03 and 04 is **outside both groups** (child of the flow row, r0.0.2.1.1), so it sits in the 2 px gap column just left of the loop box.
There is **no** arrow after 09, and **no** arrow glyph in the mobile list.

### Container

- **Root `<section id="pipeline">`**: `display:block`, `position: static`, width = viewport, no `min/max-width`, no `overflow` set, **no own background** (page bg shows through; no background layer/pseudo-elements). Padding (computed): 1440 & 1024 `180px 16px`; 768 & 390 `80px 12px`. Full class list `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4` → vertical 64px (<390) / 80px (390–799) / 180px (≥800); horizontal 12px (<800) / **32px (800–1023)** / **16px (≥1024)** — non-monotonic, same as the other sections.
- **Inner wrapper** `mx-auto w-full max-w-[1440px]`: content width = `min(1440, viewport − 2·padX)`: 1408 @1440, 992 @1024, 744 @768, 366 @390. At viewports > 1472 the wrapper stops at 1440 and is centred (1920 → x=240; 2560 → x=560); the **panel then is 1440 wide, but the h2 stays 896 (`max-w-4xl`) and the sub-copy 512 (`max-w-lg`)**.
- No horizontal padding on the wrapper itself.
- **Panel** `div.mt-8.phone:mt-10.overflow-visible.rounded-[6px].border`: `display:block`, 1px `rgba(201,212,228,0.12)` border, radius **6px**, `overflow: visible` (the loop label `-top-7` and the `-mx` mobile row tints must not clip; the tints are full-bleed *because* margins equal the padding, so they end exactly at the border's inner edge), no background, no padding (padding is inside the two child trees), height = content (never fixed).

### Grid / Flex Config

No CSS grid anywhere in this unit. Everything is flexbox.

**Mobile list (`< 800px`)** — `ul.flex.flex-col` (no gap; separation is each `li`'s `border-t`):
- `li`: `display:flex; align-items: baseline; gap: 12px`; `padding 10px 0` (`py-2.5`); `border-top: 1px solid rgba(201,212,228,0.12)` except `:first-child` (`first:border-t-0`).
- child 1 numeral: `width 24px; flex-shrink:0` (`w-6 shrink-0`); child 2 title takes remaining width (block, wraps).
- rows 04–09: `margin 0 -12px` / `0 -16px` (`-mx-3` <390 / `phone:-mx-4` ≥390) with matching `padding 10px 12|16px` → row box = panel inner width; bg `color-mix(in srgb, #8edc87 10%, #050608)` (computed `color(srgb 0.0733333 0.107451 0.0811765)`).
- List container `div.p-3.phone:p-4` → padding 12px (<390) / 16px (≥390).

**Desktop flow (`≥ 800px`)** — outer row `r0.0.2.1`: `display:flex; align-items:stretch; gap:2px` (`gap-0.5`); `padding: 40px 24px 80px 24px` (`pt-10 px-6 pb-20`); `width:100%`; `min-width:0`; `overflow:visible`. **Three flex children**, in order:

| child | classes → computed | role |
|---|---|---|
| PRE-LOOP GROUP | `flex min-w-0 flex-1` → `flex: 1 1 0%` | holds cards 01–03 |
| ARROW | `w-2 tablet:w-3` → `flex:0 1 auto`(shrink-0) width **12px** | `→` |
| LOOP GROUP | `flex-[2.1]` → `flex: 2.1 1 0%`, `padding 0 6px` (`tablet:px-1.5`), `border-radius 8px` | holds 04–09 |

  **Resulting widths — it is NOT a 1 : 2.1 split of the free space.** `flex-basis: 0%` in `border-box` floors the loop group's base size at its own horizontal padding (12px), so:
  `free = rowInner − 12 (arrow) − 4 (2 gaps) − 12 (loop padding)`; `preLoop = free · 1/3.1`; `loop = 12 + free · 2.1/3.1`.
  Check @1440 (rowInner 1358): free = 1330 → pre-loop **429.03**, loop **912.97** ✓ (measured). @1024 (rowInner 942): free 914 → **294.84** / **631.16** ✓.
- **Pre-loop group** `display:flex; align-items: stretch; gap: 4px` (`gap-1`); children: card-wrap, arrow, card-wrap, arrow, card-wrap. Card-wraps `flex:1 1 0%; min-width:0; position:relative`; arrows 12px (`shrink-0`). Card width = `(group − 2·12 − 4·4)/3` → 129.67 @1440 (group 429.03), 84.94 @1024.
- **Loop group** `position:relative; display:flex; flex-direction: row` (≥800; `flex-col` below is dead code because the tree is hidden), `align-items: stretch`, `gap: 4px`, `padding 0 6px`, `overflow: visible`, `border-radius 8px`, bg `color-mix(in srgb, #8edc87 5%, #050608)` = `color(srgb 0.0464706 0.0654902 0.0562745)`. **No border.** Three absolutely/relatively stacked children: canvas wrap (abs, inset 0, no z-index), label `p` (abs, z-20), card row (relative, z-10).
- **Loop card row** `display:flex; flex-direction:row; align-items:stretch; gap:4px; flex:1 1 0%; min-width:0`; children: card-wrap ×6 with 5 arrows between (11 children). Card width = `(row − 5·12 − 10·4)/6` → 133.48–133.5 @1440 (row 900.97), 86.5 @1024 (row 619.16).
- **Card-wrap** `relative min-w-0 flex-1` (block); its child **card** is `display:flex; flex-direction:column; gap:6px; height:100%; width:100%; border:1px solid; border-radius:8px; padding:10px` (≥800; `tablet:px-2.5 tablet:py-2.5`), text-align left. Card height is content-driven and equalised by `align-items:stretch` → all 9 cards share the tallest card's height (59.16 @1440 with 1-line titles; 75.66 @1024 where the tallest title wraps to 2 lines; 92.16 @800/900 with 3-line titles).
- **Arrow** `display:flex; align-items:center; justify-content:center; align-self:center; width 12px (`w-2` = 8px base, `phone:w-2.5` = 10px ≥390, `tablet:w-3` = 12px ≥800; only the 12px value is ever visible)`; glyph 11px Red Hat Mono, `line-height:none` → height 11px; vertically centred on the row (y = 364.2 @1440, card mid = 369.7).
- **Terminal `p`**: `display:block`; `border-top 1px`, padding `12px 24px` (≥800, `tablet:px-6`) / `12px 16px` (390–799, `phone:px-4`) / `12px 12px` (<390); `break-words`; line-height `leading-relaxed` = 17.875px @11px font → 1 line = 42.875 px total; wraps to 2 lines @390 (break falls **before** the `→`: line 1 = `$ bios design "a stable GLP-1R agonist"`, line 2 = `→ ETA ~50 min`) = 60.75px (also 2 lines, 60.8px, at 320/375/389).

### Breakpoint Behavior

Regimes: `phone:` = ≥390px, `tablet:` = ≥800px (verified 799→list, 800→flow), `lg:` = ≥1024px. So **1440 and 1024 are in the same regime for this section's markup** (phone+tablet+lg all on; the only lg effect is section `px-4` — 1024 is exactly `lg`), **768 is *below* `tablet:` and above `phone:`** (list layout, 80px vertical padding, `phone:` tweaks on), **390 is exactly `phone:`** (list layout, `phone:` tweaks on, 2-line h2).

| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
| Regime | phone+tablet+lg | phone+tablet+lg | phone only | phone only (boundary) |
| Root height | **703.125** | **719.625** | **706.219** | **757.094** |
| Section padding (Y / X) | 180 / 16 | 180 / 16 | 80 / 12 | 80 / 12 |
| Wrapper width (x) | 1408 (16) | 992 (16) | 744 (12) | 366 (12) |
| h2 | 40px/44px, ls −0.8px (`tablet:text-headline-1-lg`), w 896 (`tablet:max-w-4xl`), 1 line, h 44 | same as 1440 | 30px/33px, ls −0.6px (`text-headline-1`), w 744 (`max-w-none`), 1 line, h 33 | 30px/33px, w 366, **2 lines** (`text-balance`: "From prompt to / vial, one pipeline"), h 66 |
| Sub `p` | y 236, w 512 | y 236, w 512 | y 125, w 512 | y 158, w 366 (`max-w-lg` 512 > 366) |
| Panel mt / top y | 40 / 299.1 | 40 / 299.1 | 40 / 188.1 | 40 / 221.1 |
| Panel size | 1408 × 224.03 | 992 × 240.53 | 744 × 438.13 | 366 × 456.00 |
| Stage layout | **horizontal flow**, single row: [3 cards] → [loop box: 6 cards] | same, cards' titles wrap to 2 lines | **vertical list** (9 rows) | vertical list (9 rows) |
| `.tablet:hidden` mobile block | `display:none` | `display:none` | `display:block` (742 × 393.25) | `display:block` (364 × 393.25) |
| `hidden … tablet:flex` desktop block | `display:flex` (1406 × 179.16) | `display:flex` (990 × 195.66) | `display:none` | `display:none` |
| Canvas | live, 913 × 59 | live, 631 × 76 | in `display:none` (0×0), inactive | same |
| "ITERATIVE LOOP" label | shown (abs, x 502) | shown (x 367.8) | hidden (inside `display:none`) — list rows 04–09 carry a green tint instead, no label, no dashed border | same as 768 |
| `→` arrows | 8 spans (2 in pre-loop group, 1 between groups, 5 in loop row), 12 × 11 px | same | none | none |
| Card / row size | card 129.7/133.5 × 59.2 | card 84.9/86.5 × 75.7 | row 710 (742 tinted) × 39.25/40.25 | row 332 (364 tinted) × 39.25/40.25 |
| Card/row padding | 10 (`tablet:p-2.5`) | 10 | row `10px 0` / tinted `10px 16px` | same |
| Numeral / title type | 11px mono / 12px (`tablet:text-[11px]`, `tablet:text-xs`) | same | 12px mono / 14px (`text-xs`, `text-sm`), title lh 19.25 | same |
| Terminal `p` | y 479.3, 1406 × 42.9, px 24 | y 495.8, 990 × 42.9, px 24 | y 582.3, 742 × 42.9, px 16, 1 line | y 615.3, 364 × 60.75, px 16, **2 lines** |

**Intermediate widths (measured, not in the 4 target set — needed so 800–1023 doesn't break):**
| vw | regime | root h | notes |
|---|---|---|---|
| <390 (320/375/389) | list, `py-16`(64), `p-3`, `-mx-3 px-3`, panel `mt-8`(32) | 709.1 | h2 2 lines (66px); terminal 2 lines (60.8px) at 320/375/389 |
| 390–799 | list, `py-20`(80), `phone:p-4` | 757.1 @390 (2-line h2) · 706.2 @600–799 (1-line h2) | h2 wraps to 2 lines at 390 (366px wide) and is 1 line at 600 (576px); the exact wrap width between was not bisected |
| 800 / 900 | flow, section px **32**, py 180 | **736.1** | cards 57.4–68.9 wide × 92.2 tall (3-line titles); **titles overflow their cards** (`overflow: visible`, words wider than content box, e.g. "definition" 50px > 35px) — this is native behaviour, reproduce by not adding `overflow-hidden`/`truncate`/`break-all` |
| 1023 | flow, px 32 | 719.6 | cards 81–83 × 75.7 |
| 1280 | flow, px 16 | 719.6 | cards 112.5/115.4; only 4 titles wrap |
| 1440 / 1920 / 2560 | flow | 703.1 | all 9 titles 1 line @1440 (1280: 4 of 9 wrap; wrap threshold not bisected); cards 133.1/137.1 @1920+ (wrapper capped at 1440) |

### Z-index / Position

| Element | position | offsets | z-index | notes |
|---|---|---|---|---|
| section, wrapper, panel, both trees | static / static / static | — | auto | panel `overflow: visible`; no `isolation`, no stacking contexts created except by the items below |
| card-wraps, cards | `relative` | — | auto | `relative` only so their own stacking is above the canvas when inside the loop row |
| Loop group | `relative` | — | auto | containing block for canvas wrap + label; `overflow: visible` |
| Canvas wrap | `absolute; inset:0` | 0 all sides | auto (paints **below** card row) | `pointer-events:none; overflow:hidden; aria-hidden` — clips canvas to the loop box |
| Canvas | `absolute; inset:0; size-full` | 0 | auto | draws behind card text; never intercepts pointer |
| **Loop label `p`** | `absolute` | `top:-28px` (`-top-7`), `left:16px` (`left-4`) relative to loop group → rect (502, 312.1) @1440, 140×18 | **20** | sits *above* the loop box in the flow row's 40px top padding; 10px clear gap above the box (label bottom 330.1 vs box top 340.1); not clipped because loop group & panel are `overflow:visible`; higher than card row (z-10) |
| Loop card row | `relative` | — | **10** | above canvas wrap so labels/text render over the dashed border and particles |
| Cards (hover) | — | — | — | hover only changes border-color; no z-change |

No `fixed`, `sticky`, or `transform`-created stacking contexts anywhere in the unit.

### Measured geometry

**1440 (root-relative; y measured from `#pipeline` top; borders are 1px so panel-inner starts +1)**

| node | path | x | y | w | h |
|---|---|---|---|---|---|
| section | r0 | 0 | 0 | 1440 | 703.125 |
| wrapper | r0.0 | 16 | 180 | 1408 | 343.125 |
| h2 | r0.0.0 | 16 | 180 | 896 | 44 |
| sub p | r0.0.1 | 16 | 236 | 512 | 23.09 |
| panel | r0.0.2 | 16 | 299.1 | 1408 | 224.03 |
| desktop flow row | r0.0.2.1 | 17 | 300.1 | 1406 | 179.16 |
| pre-loop group | r0.0.2.1.0 | 41 | 340.1 | 429.03 | 59.16 |
| card 01 / 02 / 03 | …0.0.0 / 0.2.0 / 0.4.0 | 41 / 190.7 / 340.4 | 340.1 | 129.67 / 129.69 / 129.67 | 59.16 |
| arrows in pre-loop | r0.0.2.1.0.1 / .3 | 174.7 / 324.4 | 364.2 | 12 | 11 |
| arrow 03→loop | r0.0.2.1.1 | 472 | 364.2 | 12 | 11 |
| **loop group = canvas wrap = canvas** | r0.0.2.1.2(.0(.0)) | 486 | 340.1 | 912.97 | 59.16 |
| loop label p | r0.0.2.1.2.1 | 502 | 312.1 | 139.97 | 18 |
| label icon span / svg | …1.0 / …1.0.0 | 502 / 503 | 312.1 / 313.1 | 18 / 16 | 18 / 16 |
| loop card row | r0.0.2.1.2.2 | 492 | 340.1 | 900.97 | 59.16 |
| cards 04…09 (x) | …2.{0,2,4,6,8,10}.0 | 492 · 645.5 · 799 · 952.5 · 1106 · 1259.5 | 340.1 | 133.5 (133.48/133.5) | 59.16 |
| arrows in loop (x) | …2.{1,3,5,7,9} | 629.5 · 783 · 936.5 · 1090 · 1243.5 | 364.2 | 12 | 11 |
| card numeral / title spans | …0.0 / …0.1 | card.x+11 | 351.1 / 371.8 | card.w−22 | 14.66 / 16.5 |
| terminal p | r0.0.2.2 | 17 | 479.3 | 1406 | 42.88 |
| `$` / `→ ETA` / `~50 min` spans | r0.0.2.2.0 / .1 / .1.0 | 41 / 358.5 / 423.7 | 493.3 | 8.1 / 122.2 / 57 | 14 |

Card pitch inside loop = 153.5 (133.5 card + 4 gap + 12 arrow + 4 gap). Dashed-outline path (canvas-local): rect (0.625, 0.625) → (912.375, 58.375), r 5.375.

**1024** — section 1024 × 719.6; wrapper (16, 180) 992 × 359.6; h2 896 × 44; sub y 236; panel (16, 299.1) 992 × 240.5; flow row (17, 300.1) 990 × 195.7; pre-loop group (41, 340.1) 294.84 × 75.66; cards 01/02/03 x 41 / 145.9 / 250.9, w 84.94/85/85; arrows y 372.4, x 129.9 / 234.9 / 337.8; loop group (351.8, 340.1) 631.16 × 75.66; label (367.8, 312.1); loop cards x 357.8 · 464.4 · 570.9 · 677.4 · 783.9 · 890.5, w 86.5, h 75.66; loop arrows x 448.4 · 554.9 · 661.4 · 767.9 · 874.5; terminal (17, 495.8) 990 × 42.9. Title spans wrap (`Target definition` = 2 lines, 33px tall; `Wet-lab synthesis` 2 lines; `Scoring & filtering` 2 lines; `Annotation`, `Validation` 1 line).

**768** — section 768 × 706.2; wrapper (12, 80) 744 × 546.2; h2 744 × 33; sub (12, 125) 512 × 23.1; panel (12, 188.1) 744 × 438.1; mobile block (13, 189.1) 742 × 393.25; ul (29, 205.1) 710 × 361.25; rows 01–03 (x 29, w 710) y 205.1 / 244.3 / 284.6, h 39.25 / 40.25 / 40.25; rows 04–09 (x 13, w 742, h 40.25) y 324.8 · 365.1 · 405.3 · 445.6 · 485.8 · 526.1; terminal (13, 582.3) 742 × 42.9.

**390** — section 390 × 757.1; wrapper (12, 80) 366 × 597.1; h2 366 × 66 (2 lines); sub (12, 158) 366 × 23.1; panel (12, 221.1) 366 × 456; mobile block (13, 222.1) 364 × 393.25; ul (29, 238.1) 332 × 361.25; rows 01–03 (x 29, w 332) y 238.1 / 277.3 / 317.6; rows 04–09 (x 13, w 364, h 40.25) y 357.8 · 398.1 · 438.3 · 478.6 · 518.8 · 559.1; numeral span 24×16 at x 29, title at x 65 in every row (padding 16 + 24 + 12 gap; tinted rows have their content inset by the same 16px), title h 19.25; terminal (13, 615.3) 364 × 60.75, its 2nd line y 647.2.

### Anti-patterns to avoid

- **Do not draw the loop box border with CSS** (`border-dashed`, `outline`, SVG, `animate` on `stroke-dashoffset`). It is one `<canvas>`; the dashes march at 28 px/s and the outline colour is *read from computed `color`* of the wrapper. A CSS dashed border will not match dash geometry (`[5,7]`, 1.25px, r 5.375) and can't host the particles.
- **Do not size the canvas with a fixed pixel size** or a `vh` value — it is `absolute inset-0 size-full` and backing-store = `clientWidth/Height × min(dpr,2)` with a `ResizeObserver`.
- **Do not run the rAF loop unconditionally.** Gate on IntersectionObserver `threshold 0.2` of the loop group + `document.hidden` + reduced-motion; draw one static frame when inactive; cancel rAF on cleanup.
- **Do not make it pointer-reactive**; the source has no pointer handling. Keep `pointer-events-none`.
- **Do not give the panel, flow row, loop group, or cards `overflow:hidden`** — label sits outside the loop group's box (`-top-7`) and at 800–~1000 px card titles intentionally overflow their cards.
- **Do not hard-code card widths or a 3:6 column count as `grid-cols-9`.** Widths come from nested flex (`flex-1` + `basis 0%`, arrows fixed 12px, groups `flex-1` vs `flex-[2.1]`). The loop group is `912.97` @1440 *not* `2.1/3.1 × 1358 = 920`; the padding floor matters.
- **Do not give the card row a fixed height**; height is content-sized (59.16 / 75.66 / 92.16 depending on title wrapping) plus `pt-10 pb-20` (40/80 — the empty 80px under the cards is real and is what makes the panel 224px tall).
- **Do not render the desktop flow below 800px, and do not scale it down** (no horizontal scroll, no wrap, no rotated arrows). Below 800 px it is a completely different vertical list with **no arrows, no dashed loop box, no label, no canvas visible**; the loop stages are marked only by the full-bleed green-tinted rows.
- **Do not put an arrow after card 09**, and do not put the 03→04 arrow inside either group.
- **Do not center-align card content or add `cursor:pointer`** — cards are static `<div>`s, left-aligned, `cursor:auto`; hover changes only border-colour (150 ms).
- **Do not use `sm:`/`md:` or default Tailwind breakpoints.** Use `phone:` (390), `tablet:` (800), `lg:` (1024) exactly as quoted.
- **Do not rotate or animate the sync icon**; it is static.
- **Do not apply `max-w-[1440px]` as content width** — content is 1408 @1440 (section px-4 inside).
- **Do not use a section-level background/`overflow-hidden`**; the root has neither.

## Flags for merge

1. **RECON.md is wrong** about this being a "short connective section" (already noted in the brief): it is a 703px panel with a 9-stage flow, the ITERATIVE LOOP box and a rAF canvas.
2. **Tokens/utilities the source classes rely on that are not (yet) in `clone/src/app/globals.css`** (grep found none): `--pl-bg #050608`, `--pl-fg #c9d4e4`, `--pl-fg-secondary #939aa6`, `--pl-fg-muted #939aa6`, `--pl-fg-arrow #939aa6b3`, `--pl-border #c9d4e41f` (0.12), `--pl-border-strong #c9d4e42e` (0.18), `--pl-green #8edc87`, `--pl-yellow #dede38` (values measured from `getComputedStyle(#pipeline)`); typography utilities `text-headline-1` (30/33, ls −0.6px), `text-headline-1-lg` (40/44, ls −0.8px), `text-body` (14/23.1, weight 400), `text-label-mono` (11px, lh 14.3px, ls 1.54px). Colors/Typography agents should own the definitions; layout only needs them to resolve to the numbers in this file. Label `p` is `font-medium uppercase`; terminal `p` `leading-relaxed` computes to 17.875px.
3. `rounded-md` must resolve to **8px** (cards, loop group). Clone already maps `--radius-md: 0.5rem` — OK. Panel uses the literal `rounded-[6px]`.
4. `py-45` (=180px) requires Tailwind v4's dynamic spacing scale — fine in the clone (v4).
5. `flex-[2.1]` must compile to `flex: 2.1 1 0%` (computed `flex-grow 2.1, basis 0%`); it does in v4.
6. **Reusable hook**: `useAnimationActivity(ref, {amount})` = IntersectionObserver + `visibilitychange` + `useReducedMotion` → `{inView, pageVisible, reducedMotion, active}`; the same hook drives the hero/closing-CTA canvases (`data-animation-canvas="hero-matrix" | "design-engine" | "closing-cta"` live in the same chunks). If another unit's agent specifies it, build it once (`clone/src/lib/`) and reuse.
7. Canvas colour handoff: the wrapper must **not** set its own `color`; it must inherit from the loop group's inline `color: color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))` — that computed value is the dashed-border stroke. The particle/dot/arrowhead colour is the hard-coded `#8edc87` (not read from CSS).
8. Colors agent: reject ticks are `rgba(255,255,255,0.88)`; loop-group bg is `color-mix(in srgb, var(--pl-green) 5%, var(--pl-bg))`, mobile in-loop rows use 10 %.
9. Not verified: canvas behaviour at DPR 2 beyond dimensions (1826×118 confirmed, drawing is DPR-agnostic via `setTransform`); exact behaviour if the loop group is < ~13px tall (irrelevant here); whether `next/font` fallback metrics change title wrapping widths at 800–1000px (title wrap counts above were measured with the real fonts; clone uses stand-in `font-heading` only for the h2, cards use Geist/Red Hat Mono so wrap counts should match).
10. JSON-LD/anchors/hrefs: none in this unit (no links, no buttons). `id="pipeline"` is the anchor target used by the nav.
