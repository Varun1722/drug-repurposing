# pipeline — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/pipeline/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/pipeline/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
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

### Typography agent
1. **Two DOM branches, one switch at `tablet:` (800px).** Layout/Components must build both: a `tablet:hidden` `<ul>` list and a `hidden tablet:flex` row (loop box with canvas + label sits inside the row branch only). At 768 and 390 the loop-box label, canvas and arrows are not rendered at all (`display:none`). Type values differ between branches (list 12/14px; row 11/12px) — see Type Scale.
2. **Utilities to add to `globals.css`:** `text-headline-1`, `text-headline-1-lg` (only used as `tablet:text-headline-1-lg`), `text-body`, `text-label-mono` — exact rules above. Keep `var(--tw-leading, …)` so `leading-relaxed` on the terminal line still overrides (17.875px).
3. **H2 font is applied by an element rule, not a class** (`h1,h2,h3 { font-family: var(--font-display) }`) → the clone's `<h2>` needs `font-heading`. Keep `font-light`; Space Grotesk 300 reproduces the source's line breaks/heights at 1440/768/390 (verified).
4. **`→` must remain a text glyph.** Source draws it with Arial via the Red Hat Mono fallback (advance 14.81px, 12px box); the clone's next/font Red Hat Mono config has the same subset and fallback, so it should match — Components agent should not replace it with an icon. Builder should sanity-check ≈14.8px glyph width in the clone. `document.fonts.check` is unreliable for this; CDP was used.
5. **Naturally-overflowing labels 800–959px**: reproduce source behavior (no `break-words`/`hyphens`); heights 736.1px @800–900, 719.6px @960–1366, 703.1px @1440 (Layout agent: these depend on wrap counts, so use the same font metrics — Geist 12px/300 in `flex-1 min-w-0` cards).
6. **For the Colors agent:** the loop container carries inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` (computed `color(srgb 0.599478 0.856967 0.596586 / 0.42902)`), used via `currentColor` by the dashed border/canvas — **no text inherits it** (all loop text has explicit color classes). `--pl-fg-arrow` is `#939aa6b3` (alpha 0.702; computed `rgba(147,154,166,0.7)`).
7. **Canvas has no text and no typography.** It runs at ~60 fps even though `data-animation-active="false"` was reported on its container (12 s after scrolling into view at 1440) — Components/animation agent should not treat that attribute as an on/off gate without checking. Nothing text-related animates in this unit (0 style changes over 20 s).
8. **Not verified:** rendering of the clone itself (arrow glyph width, 1024 label wraps) — no clone build was inspected beyond its generated `@font-face` CSS. The `pipeline-loop-icon` class has no rules in the source CSSOM (searched selectors containing `pipeline-loop`); it is a bare hook class and carries no typography.
9. `docs/RECON.md` (row 5, "Short connective section") is wrong, as the unit brief already says: the section has a 9-stage row/list, a loop box, a canvas and a terminal line, and uses all three font families (display H2, Geist labels/sub, Red Hat Mono numerals/terminal). RECON has no other typography statement about this unit.

### Colors agent
- **RECON is wrong (again)**: not a "short connective section" (already noted in the unit brief). Colors-wise the section is fully specified by the `--pl-*` set; **the builder must add those 10 custom properties to `globals.css`** or the verbatim classes will silently resolve to nothing.
- **The dashed green "ITERATIVE LOOP" outline is NOT a CSS border** — it's stroked by the canvas (`lineWidth 1.25`, dash `[5,7]`, animated `lineDashOffset`, stroke = group's computed `color` `rgba(153,219,152,0.429)`). Components/Layout: do not add `border-dashed`; the group has `border-width: 0`. Without the canvas (<800px) there is no outline at all.
- **Canvas is not pointer-reactive and has only 3 style values** (see table). It renders only while `data-animation-active="true"` (viewport intersection); DOM snapshot captured it as `false` because the section was off-screen.
- Components/animation agent: head-triangle ping-pong (x 837 -> ~1 at ~188 px/s at 1440, then reverses), particle trail, gate-tick flash timing and the exact particle spawn/lifetime model are **measured only in part** (positions/radii/alphas exact; spawn rule and wrap/reverse logic `[UNVERIFIED]` — I sampled ~7.4 s at 1440 and ~2 s at 1024, no minified JS read). Gate ticks: 6 per canvas at `x_i = 5.5 + (w-12)/6*(i+0.5)` (verified at two widths).
- Derived colors that have no source variable (keep as `color-mix()` classes): `rgb(12,17,14)` #0c110e (loop fill), `rgb(19,27,21)` #131b15 (mobile loop rows), `rgba(153,219,152,0.429)` (group `color`). All three pixel/computed-verified. Arrow alpha is `0xb3` = 0.702 in the token but Chrome reports `0.7`; use the literal `#939aa6b3`.
- `--pl-yellow #dede38` is a section-local color found nowhere else in `styles.json` `color_palette`; `bios-amber` (#f59e0b) is **not** a substitute.
- Typography/Layout: the mobile/768 list (`tablet:hidden`, <800px) vs desktop row (`hidden tablet:flex`, >=800px) is a hard DOM switch, so **768px shows the list layout**, not a wrapped row; 1024 is already the desktop row (canvas 631x76). Card hover border exists only on the desktop row.
- `docs/qa/sections/pipeline/elements.1440.jsonl` reports 0x0 rects (y = -5308) for the hidden mobile list — expected (it is `display:none` at 1440); its computed colors are still valid for mobile.

### Spacing agent
- **Two DOM trees.** The panel renders both the mobile list (`tablet:hidden`) and the desktop row (`hidden … tablet:flex`). Layout/Components agents must not merge them. The list shows at **768** (tablet breakpoint is 800px; probe: 799 list / 800 row). Any RECON note implying a "tablet" layout at 768 is wrong for this unit.
- **Dead responsive classes in the desktop branch.** Card `phone:px-3.5 phone:py-3`, numeral `phone:text-xs`, label `text-[13px] phone:text-sm`, arrow `phone:w-2.5` and loop-group `px-2 phone:px-2.5` all apply only 390–799 (or <390), where that whole branch is `display:none`. The elements JSON at 768/390 still reports them (e.g. card `12px 14px`), but they never render. Keep the classes verbatim for fidelity; do not treat those computed values as visible.
- **Canvas dependence on spacing (for the Components/animation owner).** The canvas is exactly the loop group's padding box; the dashed rounded border and edge ticks are presumably drawn *by the canvas* (in-loop cards are `border-transparent bg-transparent`, and no DOM border exists on the group). So the dashed outline sits at the group's outer edge (x=486.03 … 1399 @1440, y=340.09 … 399.25), cards inset 6px horizontally and 0px vertically from it. I did not inspect the canvas drawing (out of scope for spacing); its strokes must be drawn against a size-full box, not a hardcoded 913×59.
- **The 80px empty band** under the cards (row `pb-20`) and the 40px band above them are real padding, not transforms; the label occupies part of the top band (label top = row top + 12px). If the canvas/animation owner finds anything drawn in the bottom band (e.g. a feedback arc using `overflow-visible`), keep the padding as is.
- **`--pl-*` variables** (`--pl-fg`, `--pl-border`, `--pl-green`, …) are not spacing but every class here references them; the Colors agent must define them on the section root (`.pipeline-root`-style scope per builder brief) — they are not in `@theme` today.
- **Sub-390 tier** (py-16, panel `mt-8`, 12px list padding, ±12 bleed, terminal `px-3`) is unlisted in the four required viewports; documented above because `phone:` is a real 390px step-up, so the source's base classes govern < 390.
- `docs/RECON.md` row 5 ("short connective section", 5149–5869) is inaccurate: at 1440 the section is 703.13px tall (page y 5308–6011 per README) and contains the full panel described here.
- Unverified: exact wrap points of card labels between 800 and 1023 beyond the measured 800 / 900 / 1024 samples (heights 92.16 / 92.16 / 75.66 seen); if pixel parity is needed there, rely on the same classes rather than hardcoding heights.

### Components, Content & Behavior agent
1. **Canvas draws the dashed border (critical for Layout/Colors).** The loop group has no CSS border; do not give it `border-dashed`. The outline color = the group's inline `color` (`color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))`, computed `color(srgb .599478 .856967 .596586 / .42902)`) read by JS each frame — the inline `style` must stay on the group `div`. The group's own CSS: `bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]` (computed `color(srgb .0464706 .0654902 .0562745)`), `rounded-md` (8 px).
2. **RECON.md corrections:** section is not "short/connective"; it is 703 px with a canvas animation, two DOM trees and a `tablet:` (800 px) switch; there are 8 arrows as text glyphs, and one arrow sits between card 03 and the loop group outside both groups.
3. **Clone `globals.css` lacks the section's tokens and custom type utilities** (grep of `clone/src/app/globals.css` found no `--pl-*`, `text-headline-1(-lg)`, `text-body`, `text-label-mono`). Dark-theme `--pl-*` values (from `docs/qa/styles.json`): `--pl-fg #c9d4e4`, `--pl-fg-secondary #939aa6`, `--pl-fg-muted #939aa6`, `--pl-fg-arrow #939aa6b3`, `--pl-border #c9d4e41f` (= `rgba(201,212,228,.12)`), `--pl-border-strong #c9d4e42e` (= `.18`), `--pl-bg #050608`, `--pl-raised #1a1c20`, `--pl-green #8edc87`, `--pl-yellow #dede38` (`--pl-yellow` has no light override). The source also defines `[data-theme=light]` overrides (`--pl-fg #0a0a0a`, `--pl-fg-secondary #3d3d3d`, `--pl-fg-muted #757575`, `--pl-fg-arrow #757575b3`, `--pl-border #0000001a`, `--pl-border-strong #00000029`, `--pl-bg #fff`, `--pl-raised #fdfdfd`, `--pl-green #72d45a`) — only relevant if the clone ever ships a light theme; the canvas green `#8edc87` is hard-coded and would not follow it.
4. **Shared hook:** `useAnimationActivity` must accept `{ amount }` (pipeline uses `0.2`) and return `{ inView, pageVisible, reducedMotion, active }` (same file the vision/legibility/more-tools specs propose). The `IntersectionObserver` is bidirectional (no `once`).
5. **Reference screenshots vs cold load:** `docs/qa/sections/pipeline/shot-*-r0.png` show particles/ticks frozen from the scroll pass; a fresh load shows border + 2 end dots + arrowhead only until the section is first ≥20 % visible.
6. **Font-size cross-check** (Typography agent owns it): h2 40/44 px `-0.8px` weight 300 @1440; subtitle 14/23.1 px; numerals 11 px mono (`tablet:text-[11px]`), card labels 12 px (`tablet:text-xs`); label + terminal 11 px mono `letter-spacing 1.54px`, terminal line-height 17.875 px. Mobile list: numeral `text-xs` (12 px), label `text-sm` (14 px).
7. **Unverified / not measured:** (a) exact IntersectionObserver flip latency (observed 1–3 frames up to ~300 ms depending on load); (b) behavior under Safari/Firefox (canvas `color(srgb …)` strokeStyle parsed fine in Chromium; if another engine rejects it, fall back to `rgba(153,219,152,0.429)`); (c) the long-run eviction cliff after ~60 s of continuous activity (cap 140) was inferred from code + 50 s trace reaching 135 dots, not watched to eviction.
8. Stage cards are intentionally **not** interactive; do not add `role="button"`, `tabIndex`, cursor-pointer or click handlers, and do not add an "active stage" highlight — the source has none.

---

# Layout

### Layout Analysis — Pipeline (`#pipeline`, "From prompt to vial, one pipeline")

> Sources: `docs/qa/sections/pipeline/{elements.<vw>.jsonl, dom.html, shot-<vw>-r0.png, meta.json}` plus isolated Playwright probes
> (scratch: `.../scratchpad/pipeline-layout/probe*.mjs`) run at 320/375/389/390/600/767/768/799/800/900/1023/1024/1280/1440/1920/2560,
> and a `CanvasRenderingContext2D` hook + read of the site's own chunk `_next/static/chunks/94bf4344c74907c3.js`
> (module `23206` = `PipelineLoopCirculation`, module `99234` = `IterativeLoopGroup`, module `2914` = `useAnimationActivity`).
> All rects are **root-relative** (root = `#pipeline` top-left = 0,0) unless stated. Section page-y @1440 = 5308.

#### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

| Part | Model | Evidence |
|---|---|---|
| Heading, sub-copy, panel, 9 stage cards, `→` arrows, terminal line | **static** | 0 DOM mutations in 20 s in view (MutationObserver, subtree+attributes+characterData); all opacity 1, no transforms, no scroll-reveal (sampled at 150 ms from first scroll-in); `getAnimations({subtree:true})` = `[]`; `anims.json` empty. |
| Stage cards (desktop tree) | **hover-driven, CSS-only, cosmetic** — border colour only | `transition-colors duration-150` + `hover:border-[color:var(--pl-border-strong)]`. Measured: pre-loop card (01) border `rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)`; in-loop cards (04, 09) `rgba(0,0,0,0)` → `rgba(201,212,228,0.18)`. No transform, no bg change, `cursor: auto`, cards are `<div>`s (not focusable, no handlers — `tabIndex`/`onclick` scan of `#pipeline *` = none). Mobile list rows have no hover style. `hover.json` is `[]` (extractor found no interactive elements). |
| Sync icon (`.pipeline-loop-icon`) | **static** | `animation-name: none`, `transform: none` on span and svg; no CSS rule for `.pipeline-loop-icon` exists in any stylesheet (`custom-css.css` = "no custom-class rules found"; full CSSOM walk for `pipeline|loop|animation-active` found only the unrelated hero/bento/sci-key pause rules). It does **not** rotate. |
| **Loop-box outline + particles** (`<canvas data-animation-canvas="pipeline">`) | **rAF-canvas, viewport-gated, NOT pointer-reactive** | Detailed below. |
| Mobile list (< 800 px) | **static** | plain `<ul>`; no JS. |

**The canvas is the entire visual of the "ITERATIVE LOOP" box border** — the loop group has *no CSS border*; the dashed green outline, the corner dots, the travelling arrowhead and the particle flow are all drawn on the canvas.

##### Canvas activation (`data-animation-active`)
`data-animation-active` on the loop group (`r0.0.2.1.2`) = `"true"|"false"` string, set by `useAnimationActivity(ref, {amount: 0.2})`:
`active = inView && pageVisible && !prefersReducedMotion`
- `inView`: `IntersectionObserver` on the **loop group element itself**, `threshold: 0.2` (≥20 % of its area intersecting the viewport), non-`once` (flips back to false on scroll-away). Measured: `false` at page top, `true` ≈0.8 s after scrolling the section in, `false` again ≤0.6 s after scrolling away.
- `pageVisible`: `!document.hidden` (via `visibilitychange`).
- `reducedMotion`: framer-motion `useReducedMotion()` (`prefers-reduced-motion`).
- When `active` is false the rAF loop is cancelled (effect cleanup, deps `[active, reducedMotion]`); one static frame is drawn. State (dash phase, particles) lives in refs and **persists** across activate/deactivate.
- Inside the `tablet:hidden`/`hidden … tablet:flex` split, **both trees are always in the DOM** (91 elements at every viewport). Below 800 px the canvas sits inside `display:none` (clientWidth 0 → `IntersectionObserver` never intersects → never active, and the sim guard `w>0&&h>0` also blocks). Keep the same "render both, CSS-switch" structure (a `matchMedia` swap would diverge from the source DOM).

##### Canvas sizing / DPR
- Wrapper `div.pointer-events-none.absolute.inset-0.overflow-hidden[aria-hidden]` (`r0.0.2.1.2.0`) → `canvas.absolute.inset-0.size-full` (`r0.0.2.1.2.0.0`); CSS size = loop group size (912.97×59.16 @1440).
- Backing store: `canvas.width = clientWidth * s`, `canvas.height = clientHeight * s`, `s = min(devicePixelRatio || 1, 2)`; `clientWidth/Height` are **integers** (913×59 @1440 DPR1 → attrs `width="913" height="59"`; measured 1826×118 @DPR2). `ctx.setTransform(s,0,0,s,0,0)`; all drawing in CSS px. A `ResizeObserver` on the wrapper re-sizes + redraws when width/height/dpr change.
- The wrapper's `overflow-hidden` clips the canvas: the corner dots (centre y = 0.625) and reject ticks (extend ±8 px around y ≈ 0.625 ± 3) are **half-clipped by the top edge** — this is why the screenshot shows half-dots/short downward ticks on the top border. Do not remove `overflow-hidden`, do not offset the canvas.

##### Canvas drawing (authoritative; from source + verified by call-hook)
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

#### DOM skeleton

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

#### Container

- **Root `<section id="pipeline">`**: `display:block`, `position: static`, width = viewport, no `min/max-width`, no `overflow` set, **no own background** (page bg shows through; no background layer/pseudo-elements). Padding (computed): 1440 & 1024 `180px 16px`; 768 & 390 `80px 12px`. Full class list `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4` → vertical 64px (<390) / 80px (390–799) / 180px (≥800); horizontal 12px (<800) / **32px (800–1023)** / **16px (≥1024)** — non-monotonic, same as the other sections.
- **Inner wrapper** `mx-auto w-full max-w-[1440px]`: content width = `min(1440, viewport − 2·padX)`: 1408 @1440, 992 @1024, 744 @768, 366 @390. At viewports > 1472 the wrapper stops at 1440 and is centred (1920 → x=240; 2560 → x=560); the **panel then is 1440 wide, but the h2 stays 896 (`max-w-4xl`) and the sub-copy 512 (`max-w-lg`)**.
- No horizontal padding on the wrapper itself.
- **Panel** `div.mt-8.phone:mt-10.overflow-visible.rounded-[6px].border`: `display:block`, 1px `rgba(201,212,228,0.12)` border, radius **6px**, `overflow: visible` (the loop label `-top-7` and the `-mx` mobile row tints must not clip; the tints are full-bleed *because* margins equal the padding, so they end exactly at the border's inner edge), no background, no padding (padding is inside the two child trees), height = content (never fixed).

#### Grid / Flex Config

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

#### Breakpoint Behavior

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

#### Z-index / Position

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

#### Measured geometry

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

#### Anti-patterns to avoid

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

### Flags for merge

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

---

# Typography

### Typography — Pipeline

> Section: `<section id="pipeline">` ("From prompt to vial, one pipeline"), 703px tall @1440. Data: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl`, `dom.html`, screenshots (all four viewports viewed), plus isolated Playwright probes (scratchpad `pipeline-typography/`): computed styles, CDP `CSS.getPlatformFontsForNode`, per-character line-break extraction at all four widths, a 20 s style-diff sampler, a canvas `fillText` hook, and a width sweep 799–1440.
>
> **The section has two DOM branches for the same 9 stages** (both are always in the DOM; CSS switches at the `tablet:` breakpoint = `min-width: 800px`):
> - `r0.0.2.0` — vertical list, `tablet:hidden` (visible at 390 and 768).
> - `r0.0.2.1` — horizontal 9-card row + loop box, `hidden … tablet:flex` (visible at 1024 and 1440; from 800px up).
>
> The 1440 record of the list branch has `rect` 0×0 (display:none) but its computed type stack is still present; its values were cross-checked against the visible 768/390 records (identical).

#### Type Scale (exact computed values, 1440px)

Desktop-row branch (`r0.0.2.1`, what shows at 1440) and shared elements first; the <800px list branch is the last block of rows.

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **H2** `r0.0.0` | From prompt to vial, one pipeline | `max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` | 40px | 300 | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) `#c9d4e4` | twkEverett (`--font-display`; **from element rule `h1,h2,h3`, not a class**) |
| **Sub** `r0.0.1` | Nine stages, learning from every run. | `mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]` | 14px | 400 | 23.1px (1.65) | normal | none | rgb(147, 154, 166) `#939aa6` | Geist |
| **Card numeral, pre-loop (yellow)** ×3: `r0.0.2.1.0.0.0.0`, `r0.0.2.1.0.2.0.0`, `r0.0.2.1.0.4.0.0` | 01 / 02 / 03 | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]` | 11px | 400 | 14.6667px (1.3333, inherited from `phone:text-xs`) | normal | none | rgb(222, 222, 56) `#dede38` | Red Hat Mono |
| **Card numeral, in-loop (green)** ×6: `r0.0.2.1.2.2.{0,2,4,6,8,10}.0.0` | 04 … 09 | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-green)]` | 11px | 400 | 14.6667px | normal | none | rgb(142, 220, 135) `#8edc87` | Red Hat Mono |
| **Card label** ×9: pre-loop `r0.0.2.1.0.0.0.1`, `r0.0.2.1.0.2.0.1`, `r0.0.2.1.0.4.0.1`; in-loop `r0.0.2.1.2.2.{0,2,4,6,8,10}.0.1` | Target definition … Feedback loop | `text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs` | 12px | 300 | 16.5px (1.375) | normal | none | rgb(201, 212, 228) | Geist |
| **Card arrow** ×8: `r0.0.2.1.0.1`, `r0.0.2.1.0.3`, `r0.0.2.1.1`, `r0.0.2.1.2.2.{1,3,5,7,9}` | → | `flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3` | 11px | 400 | 11px (`leading-none`) | normal | none | rgba(147, 154, 166, 0.7) `#939aa6b3` | declared Red Hat Mono, **glyph actually drawn by Arial** (see Font Families); glyph advance 14.81px in a 12px box (`aria-hidden="true"`) |
| **Loop label** `r0.0.2.1.2.1` (`<p>`; contains the 18px sync icon span + text) | iterative loop → renders "ITERATIVE LOOP" | `absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]` | 11px | 500 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | rgb(142, 220, 135) | Red Hat Mono (text width 113.97px; p box 140×18) |
| **Terminal line** `r0.0.2.2` (`<p>`; its own text node `bios design "a stable GLP-1R agonist"`) | $ bios design "a stable GLP-1R agonist" → ETA ~50 min | `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6` | 11px | 400 | 17.875px (1.625, `leading-relaxed` overrides `text-label-mono`'s 1.3) | 1.54px (0.14em) | none | rgb(147, 154, 166) | Red Hat Mono (the `→` inside falls back to Arial) |
| Terminal `$` `r0.0.2.2.0` | $ | `text-[var(--pl-green)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(142, 220, 135) | Red Hat Mono |
| Terminal `→ ETA` span `r0.0.2.2.1` (text nodes `" "` + `"→ ETA "`) | → ETA | `text-[var(--pl-fg-secondary)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono (`→` = Arial, advance 14.81px + 1.54px tracking = 16.34px) |
| Terminal highlight `r0.0.2.2.1.0` | ~50 min | `text-[var(--pl-green)]` | 11px | 400 | 17.875px | 1.54px | none | rgb(142, 220, 135) | Red Hat Mono (span box 57px wide) |
| **List numeral, pre-loop (yellow)** ×3 `r0.0.2.0.0.{0,1,2}.0` — *visible <800px only* | 01 / 02 / 03 | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]` | 12px | 400 | 16px (1.3333) | normal | none | rgb(222, 222, 56) | Red Hat Mono (box 24×16) |
| **List numeral, in-loop (green)** ×6 `r0.0.2.0.0.{3..8}.0` — *<800px only* | 04 … 09 | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-green)]` | 12px | 400 | 16px | normal | none | rgb(142, 220, 135) | Red Hat Mono |
| **List label** ×9 `r0.0.2.0.0.{0..8}.1` — *<800px only* | Target definition … Feedback loop | `text-sm font-light leading-snug text-[var(--pl-fg)]` | 14px | 300 | 19.25px (1.375) | normal | none | rgb(201, 212, 228) | Geist |

Arithmetic cross-check (all confirmed against the data): `text-xs` = 0.75rem / `calc(1/.75)`; `text-sm` = 0.875rem; `leading-snug` = 1.375; `leading-relaxed` = 1.625; `leading-none` = 1; `font-light` = 300; `font-medium` = 500. The card numeral's odd `14.6667px` is not an authoring choice: `phone:text-xs` (≥390px) sets `line-height: calc(1/.75)` = 1.3333 and `tablet:text-[11px]` (≥800px) only changes `font-size`, so 1.3333 × 11 = 14.6667. **Port the class string verbatim** and Tailwind v4 reproduces it.

Dead classes (never visible, keep verbatim anyway): the desktop-row branch is `display:none` below 800px and `phone:` is always true at ≥800px, so the base `text-[13px]` (label), `text-[11px]`-then-`phone:text-xs` (numeral), `text-[10px]` (arrow), `phone:px-3.5` etc. are always overridden or hidden.

#### Font Families

Verified with CDP `CSS.getPlatformFontsForNode` (1440) — the font that actually rendered the glyphs:

| Family | Used by | Evidence |
|---|---|---|
| **twkEverett → clone `font-heading`** (Space Grotesk stand-in) | H2 `r0.0.0` **only** | CDP: `TWK Everett (custom)`, 33 glyphs. Computed stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (= `--bios-font-display` / `--font-display`). |
| **Geist (`font-sans`)** | Sub `r0.0.1`, all 9 card labels (desktop) + all 9 list labels | CDP: `Geist (custom)`, 37 glyphs on the sub, 16 on the sampled label. Stack `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. |
| **Red Hat Mono (`font-mono`)** | numerals (both branches), arrows (declared), loop label, entire terminal line | CDP: `Red Hat Mono (custom)`: numeral 2 glyphs, loop label 14, terminal 45. Stack `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. |

Findings a builder must know:

1. **The H2's display font does not come from a class.** Its `cls` has no `font-heading`/`font-display`. The source stylesheet has an unlayered element rule `h1, h2, h3 { font-family: var(--font-display); }` (plus `@layer base { h1,h2,h3,h4,h5,h6 { font-size: inherit; font-weight: inherit } }`). In the clone either add `font-heading` to the `<h2>` or add the same `h1,h2,h3` rule; without it the H2 renders in Geist.
2. **Weight 300 renders the Regular (400) face.** `@font-face twkEverett` exists only for 400 (loaded) and 700 (never loaded on this page). Requested weight 300 → browser uses the 400 face; no synthetic bolding. The clone's Space Grotesk is a 300–700 variable font, so `font-light` (300) gives a genuinely lighter glyph than the source's 400 — this is the closest-looking match (the vision unit's spec reached the same conclusion; weight 400 looks visibly heavier). **Stand-in check for this unit's copy** (Space Grotesk woff2 from `clone/.next/static/media/0c89a48f…woff2`, `font-weight:300`, `text-wrap:balance`): 40px/44px/-0.8px in 896px → 1 line, 44px tall; 30px/33px/-0.6px in 744px → 1 line, 33px; in 366px → 2 lines `From prompt to ` / `vial, one pipeline`, 66px. All identical to the source at 1440/768/390.
3. **The `→` glyph is NOT drawn by Red Hat Mono.** The site's Red Hat Mono latin subset has `unicode-range` `U+0-FF, U+131, U+152-153, U+2BB-2BC, U+2C6, U+2DA, U+2DC, U+304, U+308, U+329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD` — it contains U+2191 and U+2193 but **not U+2192**. CDP confirms the arrow (both the 8 card arrows and the one in the terminal line) is rendered by `Arial:1` via the `Red Hat Mono Fallback` face (`src: local(Arial); size-adjust: 134.59%; ascent-override 75.64%; descent-override 22.66%`). Measured advance of the glyph: **14.81px** (= 11px × 1.3459 × 1.0em) in the card arrow spans, which are only 12px wide (`tablet:w-3`), so it overflows ~1.4px each side (centered). In the terminal: arrow advance 16.34px = 14.81 + 1.54px tracking. Consequence: **render `→` as a plain text character (U+2192) in `font-mono`, do not swap in an SVG/icon**. The clone's `Red_Hat_Mono({subsets:["latin"]})` compiles to the same subset ranges and an identical fallback face (`local(Arial)`, `size-adjust: 134.59%`, same overrides — verified in `clone/.next/dev/static/chunks/…red_hat_mono…css`), so the same fallback behavior is expected; `document.fonts.check('11px "Red Hat Mono"','→')` returns `true` in the source and is misleading — trust the CDP result. (Not verified by rendering the clone; that's a build-time check: card-arrow glyph should measure ≈14.8px.)
4. `font-variant-numeric: tabular-nums` on numerals (both branches). Inert in a monospace face: measured advance is a constant 0.6em ("01" = 13.2px at 11px; the `E` in the terminal = 8.16px = 6.6 + 1.54 tracking). Port verbatim.
5. `font-feature-settings`, `font-variation-settings`, `font-optical-sizing` overrides: none (all computed `normal` / `auto`). `font-kerning: auto`, `font-variant-ligatures: normal`, `text-rendering: auto`, `-webkit-font-smoothing: antialiased` (from the site's body; clone's `<html class="antialiased">` matches). `font-synthesis: weight style small-caps` (default).

Fallback stack summary (source `@font-face` fallbacks, all `local(Arial)`): Geist Fallback `size-adjust 104.76%`, ascent 95.94%, descent 28.16%; Red Hat Mono Fallback `134.59%`, 75.64%, 22.66%; twkEverett Fallback `109.91%`, 91.9%, 19.2%. next/font generates its own equivalents in the clone (nothing to hand-port).

#### CSS Variables / tokens

**Custom text utilities** used by this unit (source stylesheet `@layer utilities`, read from the CSSOM via Playwright — they are **not** in `custom-css.css`, which says "no custom-class rules found" for this unit, and **not defined in `clone/src/app/globals.css`**):

| Utility | Source rule (verbatim) | Resolved |
|---|---|---|
| `text-headline-1` | `font-size: 1.875rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 30px / 33px / -0.6px |
| `tablet:text-headline-1-lg` (`.tablet\:text-headline-1-lg`, `@media (min-width:800px)`) | `font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 40px / 44px / -0.8px |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |
| `leading-snug` / `leading-relaxed` / `leading-none` | Tailwind v4 stock: `--tw-leading: var(--leading-snug)` (1.375) / `--leading-relaxed` (1.625) / `1` | — |

Drop-in for the clone (Tailwind v4, shared with the other units; add once in `globals.css`):

```css
@utility text-headline-1    { font-size: 1.875rem;  line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;    line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-body          { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }
@utility text-label-mono    { font-size: 0.6875rem; line-height: var(--tw-leading, 1.3);  letter-spacing: var(--tw-tracking, 0.14em); }
```

**Keep the `var(--tw-leading, …)` indirection.** The terminal `<p>` combines `text-label-mono` with `leading-relaxed`; `leading-relaxed` sets `--tw-leading: 1.625` so the line-height becomes 17.875px. If you instead translate `text-label-mono` to `text-[11px] leading-[1.3] tracking-[0.14em]`, `leading-relaxed` and `leading-[1.3]` become two competing utilities for the same property and the result depends on stylesheet order — then drop `leading-[1.3]` and write `leading-relaxed` alone (or `leading-[17.875px]`). Same for the loop label if `tracking-*`/`leading-*` are ever added.

**Font tokens** (from `docs/qa/styles.json` → `css_custom_properties`): `--bios-font-sans` = `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` = `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-serif` = empty. Clone mapping: sans → `font-sans`, mono → `font-mono`, display → `font-heading`. Weights: `--font-weight-light` 300, `--font-weight-normal` 400, `--font-weight-medium` 500.

**Text-color tokens** used by this unit's text (dark theme only; `--pl-*` set on `:root`):

| Token | Value | Text it colors |
|---|---|---|
| `--pl-fg` | `#c9d4e4` rgb(201, 212, 228) | H2, all card/list labels |
| `--pl-fg-secondary` | `#939aa6` rgb(147, 154, 166) | sub paragraph, terminal `→ ETA` span |
| `--pl-fg-muted` | `#939aa6` rgb(147, 154, 166) | terminal `<p>` base color |
| `--pl-fg-arrow` | `#939aa6b3` rgba(147, 154, 166, 0.702) | the 8 card arrows |
| `--pl-yellow` | `#dede38` rgb(222, 222, 56) | numerals 01–03 |
| `--pl-green` | `#8edc87` rgb(142, 220, 135) | numerals 04–09, loop label, terminal `$` and `~50 min` |

Clone equivalents that exist today (identical values): `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `text-bios-green` = #8edc87. `--pl-yellow`, `--pl-fg-arrow` have no clone token; `text-[var(--pl-*)]` classes only resolve if `--pl-*` are defined on `:root` — otherwise substitute literal values from this table (Colors agent decides).

#### Responsive Type Changes

Only one text-affecting breakpoint: `tablet:` = `min-width: 800px` (list ↔ row). `phone:` (≥390) never changes anything that is visible here. H2 also steps at `tablet:`. There is **no** separate `lg:` type step; 1024 uses the same sizes as 1440.

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| H2 (font-size / line-height / letter-spacing) | 40 / 44 / -0.8px (`tablet:text-headline-1-lg`) | 40 / 44 / -0.8px | 30 / 33 / -0.6px (base `text-headline-1`) | 30 / 33 / -0.6px |
| H2 box (max-w) and lines | 896×44, 1 line | 896×44, 1 line | 744×33, 1 line (`max-w-none`) | 366×66, **2 lines** `From prompt to` / `vial, one pipeline` |
| Sub | 14 / 23.1 / normal | same | same | same (box 366 wide, 1 line) |
| Numeral | 11 / 14.6667 (desktop row) | 11 / 14.6667 (row) | **12 / 16** (list, `text-xs`, `w-6` = 24px) | 12 / 16 (list) |
| Card/list label | 12 / 16.5 / 300 (row, `tablet:text-xs`) | 12 / 16.5 (row; 7 of 9 wrap to 2 lines) | **14 / 19.25 / 300** (list, `text-sm`) | 14 / 19.25 / 300 (list) |
| Card arrow | 11 / 11, box 12×11 | same | not rendered (branch `display:none`) | not rendered |
| Loop label "ITERATIVE LOOP" | 11 / 14.3 / 1.54px / 500 / uppercase | same | not rendered | not rendered |
| Terminal `<p>` (and `$`, `→ ETA`, `~50 min`) | 11 / 17.875 / 1.54px; 1 line (42.9px tall incl. 24px padding + 1px border-top) | same, 1 line | same, 1 line (`tablet:px-6` no longer applies; `phone:px-4` does) | same type; **wraps to 2 lines** (60.8px tall) |

Measured line breaks (per-character `Range` rects, not inferred):

- **1440**: all 9 labels single-line. Terminal one line.
- **1024** (card content width 62.9px pre-loop / 64.5px in-loop): 2 lines — `Target`/`definition`, `Data`/`retrieval`, `Binder`/`generation`, `Scoring &`/`filtering`, `Candidate`/`selection`, `Wet-lab`/`synthesis`, `Feedback`/`loop`; 1 line — `Annotation`, `Validation`. Label box heights 33px (2 lines) / 16.5px (1 line).
- **768 / 390** (list): every label single-line (`Candidate selection` is the widest, 124.6px).
- **390 terminal**: line 1 `$ bios design "a stable GLP-1R agonist"`, line 2 `→ ETA ~50 min` (the soft break falls at the space before `→`, courtesy of `break-words`).
- **Width sweep (800–1440, same viewport height 900)**: wrapping is purely the natural result of the flex layout, no other breakpoints. Labels wrapped: 800 → 7/9 wrap, and `Scoring & filtering` + `Wet-lab synthesis` wrap to **3 lines**; 860 → same; 900 → `Scoring & filtering` 3 lines, `Wet-lab synthesis` 2; 960–1100 → 7 wrap; 1200 → `Target definition`, `Binder generation`, `Scoring & filtering`, `Candidate selection`, `Wet-lab synthesis`; 1280 → `Binder generation`, `Scoring & filtering`, `Candidate selection`, `Wet-lab synthesis`; 1366 → only `Candidate selection`; 1440 → none. From 800 up to ~959px individual long words (`definition`, `generation`, `Annotation`, `Validation`…) **overflow their card** (`scrollWidth > clientWidth`; card content width 35.4px @800, 41.9 @860, 46.2 @900, 52.6 @960) — source behavior, no `break-words`/hyphenation on the labels; don't "fix" it. Section height @800/860/900 = 736.1px, @960–1366 = 719.6px, @1440 = 703.1px (that's the label-wrap height, useful for Layout).

#### Text Treatments

- **`text-transform`**: only the loop label is uppercase (`uppercase` class). DOM text is lowercase `iterative loop`; it renders `ITERATIVE LOOP`. Everything else `none`.
- **Letter-spaced mono labels**: `0.14em` = 1.54px on the loop label and on the terminal line + its three spans (each span computes its own 1.54px). Numerals, card labels, arrows, sub: `normal`. H2: `-0.02em` (-0.8px @40, -0.6px @30).
- **`text-wrap: balance`** on the H2 only (`text-balance`); produces the 2-line 390 break above. Everything else `wrap`. Terminal: `overflow-wrap: break-word` (`break-words`).
- **`text-shadow`**: `none` on every text element. **Gradient text / `background-clip:text`**: none (`background-clip: border-box`, `-webkit-text-fill-color` = the text color). **Truncation / line-clamp / `text-overflow`**: none (`text-overflow: clip`; no ellipsis anywhere). No `max-width` in `ch`; the H2 is `tablet:max-w-4xl` (896px), the sub `max-w-lg` (512px).
- **No cursor, typing, or scramble effect**: a style sampler read `color, font-size, font-weight, letter-spacing, opacity, line-height, text-shadow, width` of every text-bearing element in `#pipeline` every 500 ms for 20 s at 1440 → **0 changes**. The stage cards do not light up in sequence, the terminal line is static text.
- **The section's `<canvas>` (`data-animation-canvas="pipeline"`, 913×59 backing, DPR 1) draws no text**: hooking `fillText`/`strokeText` for 12 s recorded 0 calls on it (it issues `clearRect`, `setLineDash`, `stroke`, `arc`, `fill`, `fillRect` only — ~60 fps). So no canvas font to specify. (An unfiltered hook earlier picked up 280 `fillText` calls with half-width katakana — that is another canvas on the page, the hero matrix, not this unit.)
- **Hover**: cards are `div`s (not links/buttons; `hover.json` is `[]`). Hovering a card changes only the border (`rgba(201,212,228,0.12)` → `rgba(201,212,228,0.18)` via `hover:border-[color:var(--pl-border-strong)]`, `transition-colors duration-150`); numeral color, label color and weight are unchanged (measured). No typographic hover state anywhere in the unit.
- Numerals are two-digit zero-padded ordinals `01`–`09` (no "/9"), tabular-nums, in a `w-6` (24px) column in the list branch.
- Terminal line composition (React source shape): `<span green>$</span>{" "}bios design "a stable GLP-1R agonist"<span secondary>{" "}→ ETA <span green>~50 min</span></span>` — mind the single spaces after `$` and before `→`, and the trailing space after `ETA`. Quotes are straight U+0022, the arrow is U+2192, `GLP-1R` uses an ASCII hyphen.

#### Verbatim text inventory

DOM order. Both branches contain the 9 stage names; content.txt at 1440 shows only the desktop branch because the list is `display:none` there. No `sr-only` text, no `aria-label`, no `alt`, no `title`/tooltip in this unit; the 8 card arrows, the sync icon svg and the canvas wrapper are `aria-hidden="true"`.

| # | Path | Text (verbatim) |
|---|---|---|
| 1 | `r0.0.0` (h2) | From prompt to vial, one pipeline |
| 2 | `r0.0.1` (p) | Nine stages, learning from every run. |
| — | **List branch** `r0.0.2.0.0` (`<ul>`, `tablet:hidden`); each `<li>` = numeral span + label span | |
| 3 | `r0.0.2.0.0.0.0` / `.1` | 01 / Target definition |
| 4 | `r0.0.2.0.0.1.0` / `.1` | 02 / Data retrieval |
| 5 | `r0.0.2.0.0.2.0` / `.1` | 03 / Annotation |
| 6 | `r0.0.2.0.0.3.0` / `.1` | 04 / Binder generation |
| 7 | `r0.0.2.0.0.4.0` / `.1` | 05 / Scoring & filtering |
| 8 | `r0.0.2.0.0.5.0` / `.1` | 06 / Validation |
| 9 | `r0.0.2.0.0.6.0` / `.1` | 07 / Candidate selection |
| 10 | `r0.0.2.0.0.7.0` / `.1` | 08 / Wet-lab synthesis |
| 11 | `r0.0.2.0.0.8.0` / `.1` | 09 / Feedback loop |
| — | **Row branch** `r0.0.2.1` (`hidden … tablet:flex`) | |
| 12 | `r0.0.2.1.0.0.0.0` / `.0.0.0.1` | 01 / Target definition |
| 13 | `r0.0.2.1.0.1` | → |
| 14 | `r0.0.2.1.0.2.0.0` / `.0.2.0.1` | 02 / Data retrieval |
| 15 | `r0.0.2.1.0.3` | → |
| 16 | `r0.0.2.1.0.4.0.0` / `.0.4.0.1` | 03 / Annotation |
| 17 | `r0.0.2.1.1` | → |
| 18 | `r0.0.2.1.2.1` (loop label `<p>`, after the canvas wrapper `r0.0.2.1.2.0` and inside it the sync icon `r0.0.2.1.2.1.0`) | iterative loop *(displayed uppercase: ITERATIVE LOOP)* |
| 19 | `r0.0.2.1.2.2.0.0.0` / `.0.0.1` | 04 / Binder generation |
| 20 | `r0.0.2.1.2.2.1` | → |
| 21 | `r0.0.2.1.2.2.2.0.0` / `.2.0.1` | 05 / Scoring & filtering |
| 22 | `r0.0.2.1.2.2.3` | → |
| 23 | `r0.0.2.1.2.2.4.0.0` / `.4.0.1` | 06 / Validation |
| 24 | `r0.0.2.1.2.2.5` | → |
| 25 | `r0.0.2.1.2.2.6.0.0` / `.6.0.1` | 07 / Candidate selection |
| 26 | `r0.0.2.1.2.2.7` | → |
| 27 | `r0.0.2.1.2.2.8.0.0` / `.8.0.1` | 08 / Wet-lab synthesis |
| 28 | `r0.0.2.1.2.2.9` | → |
| 29 | `r0.0.2.1.2.2.10.0.0` / `.10.0.1` | 09 / Feedback loop |
| 30 | `r0.0.2.2` (p) with children `r0.0.2.2.0` `$`, text node, `r0.0.2.2.1` (`→ ETA `) ⊃ `r0.0.2.2.1.0` (`~50 min`) | `$ bios design "a stable GLP-1R agonist" → ETA ~50 min` |

(`&` in `Scoring & filtering` is `&amp;` in the HTML source, rendered as a literal ampersand.)

### Flags for merge

1. **Two DOM branches, one switch at `tablet:` (800px).** Layout/Components must build both: a `tablet:hidden` `<ul>` list and a `hidden tablet:flex` row (loop box with canvas + label sits inside the row branch only). At 768 and 390 the loop-box label, canvas and arrows are not rendered at all (`display:none`). Type values differ between branches (list 12/14px; row 11/12px) — see Type Scale.
2. **Utilities to add to `globals.css`:** `text-headline-1`, `text-headline-1-lg` (only used as `tablet:text-headline-1-lg`), `text-body`, `text-label-mono` — exact rules above. Keep `var(--tw-leading, …)` so `leading-relaxed` on the terminal line still overrides (17.875px).
3. **H2 font is applied by an element rule, not a class** (`h1,h2,h3 { font-family: var(--font-display) }`) → the clone's `<h2>` needs `font-heading`. Keep `font-light`; Space Grotesk 300 reproduces the source's line breaks/heights at 1440/768/390 (verified).
4. **`→` must remain a text glyph.** Source draws it with Arial via the Red Hat Mono fallback (advance 14.81px, 12px box); the clone's next/font Red Hat Mono config has the same subset and fallback, so it should match — Components agent should not replace it with an icon. Builder should sanity-check ≈14.8px glyph width in the clone. `document.fonts.check` is unreliable for this; CDP was used.
5. **Naturally-overflowing labels 800–959px**: reproduce source behavior (no `break-words`/`hyphens`); heights 736.1px @800–900, 719.6px @960–1366, 703.1px @1440 (Layout agent: these depend on wrap counts, so use the same font metrics — Geist 12px/300 in `flex-1 min-w-0` cards).
6. **For the Colors agent:** the loop container carries inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` (computed `color(srgb 0.599478 0.856967 0.596586 / 0.42902)`), used via `currentColor` by the dashed border/canvas — **no text inherits it** (all loop text has explicit color classes). `--pl-fg-arrow` is `#939aa6b3` (alpha 0.702; computed `rgba(147,154,166,0.7)`).
7. **Canvas has no text and no typography.** It runs at ~60 fps even though `data-animation-active="false"` was reported on its container (12 s after scrolling into view at 1440) — Components/animation agent should not treat that attribute as an on/off gate without checking. Nothing text-related animates in this unit (0 style changes over 20 s).
8. **Not verified:** rendering of the clone itself (arrow glyph width, 1024 label wraps) — no clone build was inspected beyond its generated `@font-face` CSS. The `pipeline-loop-icon` class has no rules in the source CSSOM (searched selectors containing `pipeline-loop`); it is a bare hook class and carries no typography.
9. `docs/RECON.md` (row 5, "Short connective section") is wrong, as the unit brief already says: the section has a 9-stage row/list, a loop box, a canvas and a terminal line, and uses all three font families (display H2, Geist labels/sub, Red Hat Mono numerals/terminal). RECON has no other typography statement about this unit.

---

# Colors

### Colors — Pipeline (`#pipeline`, "From prompt to vial, one pipeline")

Sources: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl` (+ `dom.html`, `svgs/0.svg`, shots), `docs/qa/styles.json`
(`css_custom_properties`), the live site's compiled stylesheet, and isolated Playwright runs (hover/computed-style probes, pixel
sampling of screenshots with PIL, and a hook on `CanvasRenderingContext2D` for the `<canvas data-animation-canvas="pipeline">`).
Scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/pipeline-colors/`.
`custom-css.css` = "no custom-class rules"; `hover.json` = `[]`; `anims.json` = empty (the canvas is JS-driven, not CSS keyframes).

**Everything in this unit is colored through 9 section-scoped custom properties `--pl-*`** (class strings such as
`text-[var(--pl-green)]`, `border-[color:var(--pl-border)]`, `bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))]`). These
do **not** exist in `clone/src/app/globals.css` yet -> see "CSS Custom Properties" for the block to add; once added, every source class ports verbatim.
No `box-shadow`, `filter`, `backdrop-filter`, `opacity`, `mix-blend-mode`, `background-image` or pseudo-element styles exist on any of the 91 elements at any viewport (checked all keys, all 4 viewports: `color`/`opacity` identical by path at 1440/1024/768/390).

#### Palette

| Role | Exact value | Existing token / utility in globals.css | Used on (paths, 1440 tree) |
|---|---|---|---|
| Heading text | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` (`--pl-fg`) | h2 `r0.0.0` |
| Sub-heading | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` (`--pl-fg-secondary`) | p `r0.0.1`; terminal `→ ETA` span `r0.0.2.2.1` |
| Stage label text (all 9) | `#c9d4e4` | `text-bios-fg` (`--pl-fg`) | label spans `r0.0.2.1.0.{0,2,4}.0.1`, `r0.0.2.1.2.2.{0,2,4,6,8}.0.0.1`, mobile `r0.0.2.0.0.N.1` |
| Stage numeral 01-03 (pre-loop) | `#dede38` = `rgb(222, 222, 56)` | **NEW** — `--pl-yellow` (not in globals; no `bios-yellow`/amber match: `bios-amber` is `#f59e0b`) | `r0.0.2.1.0.{0,2,4}.0.0`, mobile `r0.0.2.0.0.{0,1,2}.0` |
| Stage numeral 04-09 (in-loop) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` (`--pl-green`) | `r0.0.2.1.2.2.{0,2,4,6,8}.0.0.0`, mobile `r0.0.2.0.0.{3..8}.0` |
| "ITERATIVE LOOP" label + sync icon | `#8edc87` (icon strokes = `currentColor`) | `text-bios-green` | p `r0.0.2.1.2.1`, span `r0.0.2.1.2.1.0`, svg `r0.0.2.1.2.1.0.0` |
| Terminal `$` and `~50 min` | `#8edc87` | `text-bios-green` | `r0.0.2.2.0`, `r0.0.2.2.1.0` |
| Terminal base text | `#939aa6` (`--pl-fg-muted`, same value as secondary) | `text-bios-muted` | p `r0.0.2.2` (`bios design "a stable GLP-1R agonist"`) |
| `→` connector arrows | `#939aa6b3` -> computed `rgba(147, 154, 166, 0.7)` (alpha 0xb3 = 0.702) | **NEW** — `--pl-fg-arrow` (could be approximated with `text-bios-muted/70`, but source is a literal `#939aa6b3`) | `r0.0.2.1.0.1`, `r0.0.2.1.0.3`, `r0.0.2.1.1`, `r0.0.2.1.2.2.{1,3,5,7,9}` (5 in-loop + 3 pre-loop) |
| Hairline border (panel, pre-loop cards, terminal divider, mobile row dividers) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` | `border-bios-border` (`--pl-border`) | panel `r0.0.2`; cards `r0.0.2.1.0.{0,2,4}.0`; terminal `r0.0.2.2` (border-top); mobile `li` border-top |
| Card hover border | `#c9d4e42e` = `rgba(201, 212, 228, 0.18)` | `border-bios-border-strong` (`--pl-border-strong`) | hover state of all 9 desktop cards (see Interactive) |
| Pre-loop card fill / page bg | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--pl-bg`) | cards `r0.0.2.1.0.{0,2,4}.0` (`bg-[var(--pl-bg)]`); body/section is transparent over `body{#050608}` |
| Loop-group fill (desktop) | `color-mix(in srgb, #8edc87 5%, #050608)` -> `color(srgb 0.0464706 0.0654902 0.0562745)` = **`rgb(12, 17, 14)` = `#0c110e`** (pixel-verified at 1440, `(1380,485)`) | **NEW** — derived; keep the `bg-[color-mix(...)]` class or add `--color-pl-loop-bg: #0c110e` | group `r0.0.2.1.2` |
| Loop rows fill (mobile/768 list, rows 04-09) | `color-mix(in srgb, #8edc87 10%, #050608)` -> `color(srgb 0.0733333 0.107451 0.0811765)` = **`rgb(19, 27, 21)` = `#131b15`** (pixel-verified at 390) | **NEW** — derived | mobile `li` `r0.0.2.0.0.{3..8}` |
| Loop-group `color` (drives the canvas dash stroke) | inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` -> `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` = **`rgba(153, 219, 152, 0.429)`** | **NEW** — derived; keep as inline style | group `r0.0.2.1.2` (`color`, `-webkit-text-fill-color`, and canvas stroke) |
| In-loop card border/fill (rest) | `border-transparent bg-transparent` = `rgba(0, 0, 0, 0)` | Tailwind `border-transparent bg-transparent` | `r0.0.2.1.2.2.{0,2,4,6,8}.0` |
| Canvas: bright dots/particles/head | `#8edc87` at `globalAlpha` 0.70-1.0 | `bios-green` | canvas `r0.0.2.1.2.0.0` (see Canvas section) |
| Canvas: white "gate" ticks | `rgba(255, 255, 255, 0.88)` x `globalAlpha` 0-1 | none (literal) | canvas `r0.0.2.1.2.0.0` |
| `--pl-raised` | `#1a1c20` | = `bg-bios-panel` | **defined at `:root` but not referenced anywhere in this unit** |

Text color is uniform per role: no per-stage variation except the numeral yellow (01-03) vs green (04-09). Stage label text is `#c9d4e4` for all nine (including in-loop), and never changes on hover.

#### Backgrounds

- **Section `#pipeline` (`r0`)**: `background-color: rgba(0,0,0,0)`, `background-image: none`. Effective background is flat `body { background-color: rgb(5, 6, 8) }` (`bg-bios-ink`). No gradient, glow, mesh, noise, or image anywhere in this unit.
- **Panel `r0.0.2`** (`mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10`): transparent fill; 1px `rgba(201,212,228,0.12)` border, radius 6px.
- **Desktop row (`tablet:flex`, >=800px)**: three pre-loop cards with opaque `#050608` fill (visually indistinguishable from the page; only the 1px border shows), then the loop group.
- **Loop group `r0.0.2.1.2`**: `bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]` = flat `rgb(12, 17, 14)`. **It has no CSS border** (`border-width: 0`, `box-shadow: none`): the dashed green outline visible in the screenshots is *painted by the canvas* (below). Radius `rounded-md` = 8px (canvas uses `roundRect` radius 5.375 inset by 0.625 -> visually the same 8px outer corner for 1.25px stroke centered on inset path).
- **Stacking order inside the loop group (bottom -> top)**:
  1. page `#050608` (body) -> panel (transparent)
  2. group fill `rgb(12, 17, 14)` (`r0.0.2.1.2`)
  3. `div.pointer-events-none.absolute.inset-0.overflow-hidden` wrapper containing the `<canvas class="absolute inset-0 size-full">` (dashed border + dots + traveling head + particles + ticks; wrapper `overflow-hidden` clips anything drawn outside the group box, e.g. tick parts at y<0)
  4. content div `relative z-10` with the 5 in-loop cards (transparent) + arrows
  5. label `<p class="absolute -top-7 left-4 z-20 ...">` "ITERATIVE LOOP" (sits *above* the group's top edge, on the panel's `#050608`)
- **Mobile / 768px (<800px, `tablet:hidden` list)**: rows 01-03 transparent; rows 04-09 `rgb(19, 27, 21)` and full-bleed (`-mx-3 phone:-mx-4`, so the tint runs to the panel's inner border edge). Each row has `border-t` `rgba(201,212,228,0.12)` (first row: `first:border-t-0`); composited over the green tint the divider measures `rgb(40, 49, 46)`, over `#050608` it measures `rgb(28, 31, 35)` (pixel-sampled). The desktop row container (`hidden ... tablet:flex`) is `display:none` there, so the canvas is 0x0 and draws nothing.

#### Borders, Shadows, Effects

| Element (path) | Border color / width / style | Notes |
|---|---|---|
| Panel `r0.0.2` | `rgba(201, 212, 228, 0.12)` 1px solid, radius 6px | over `#050608` renders `rgb(28, 31, 35)` |
| Pre-loop cards `r0.0.2.1.0.{0,2,4}.0` | `rgba(201, 212, 228, 0.12)` 1px solid, radius 8px (`rounded-md`) | fill `#050608` |
| In-loop cards `r0.0.2.1.2.2.{0,2,4,6,8}.0` | `rgba(0, 0, 0, 0)` 1px solid (transparent, reserves space so hover doesn't shift layout) | radius 8px |
| Loop group `r0.0.2.1.2` | none (0px) | dashed outline is canvas: `lineWidth 1.25`, dash `[5, 7]`, stroke `rgba(153,219,152,0.429)`, measured composite of a fully-covered dash pixel over `rgb(12,17,14)` = `rgb(72, 104, 73)` |
| Terminal `r0.0.2.2` | `border-top: 1px solid rgba(201, 212, 228, 0.12)` (no other sides) | composite `rgb(28, 31, 35)` |
| Mobile rows `r0.0.2.0.0.N` | `border-top: 1px solid rgba(201, 212, 228, 0.12)` (0px on first row) | see Backgrounds |
| `box-shadow` / `text-shadow` / `filter` / `backdrop-filter` / `mix-blend-mode` / `opacity` | **none anywhere** (`opacity: 1`, `filter: none`, `boxShadow: none`) | confirmed on hover too (computed `shadow: none, filter: none, transform: none`) |
| `outline` | `outline-style: none` everywhere (jsonl shows `rgb(...) none 3px`; not painted) | no focus rings: nothing in the unit is focusable |

Translucent layers (alpha < 1) in this unit, exhaustively: (1) `rgba(201,212,228,0.12)` borders; (2) `rgba(201,212,228,0.18)` hover border; (3) `rgba(147,154,166,0.7)` arrows; (4) `rgba(153,219,152,0.429)` group `color`/canvas dash stroke; (5) canvas particle/head/tick alphas (below); (6) `rgba(0,0,0,0)` transparent borders/fills.

#### Interactive state colors

`hover.json` is `[]` (the extractor found no interactive elements: cards are plain `<div>`s, no `tabindex`, no `role`, `cursor: auto`, no links/buttons in this unit). I measured hover with Playwright at 1440 (rest vs. mouse over the card, 400 ms settle):

| Element | Property | Rest | Hover | Transition |
|---|---|---|---|---|
| Pre-loop cards 01-03 (`r0.0.2.1.0.{0,2,4}.0`) | `border-color` | `rgba(201, 212, 228, 0.12)` | `rgba(201, 212, 228, 0.18)` (`hover:border-[color:var(--pl-border-strong)]`) | `transition-colors duration-150` -> `150ms cubic-bezier(0.4, 0, 0.2, 1)` (property list: color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, `--tw-gradient-*`); sampled `0.173` at 80 ms |
| In-loop cards 04-09 (`r0.0.2.1.2.2.{0,2,4,6,8}.0`) | `border-color` | `rgba(0, 0, 0, 0)` | `rgba(201, 212, 228, 0.18)` | same 150 ms |
| Card fill, numeral color, label color, arrows, group fill, canvas | -- | -- | **no change** (bg stays `rgb(5,6,8)` / transparent; numeral `rgb(222,222,56)` / `rgb(142,220,135)`; label `rgb(201,212,228)`) | -- |
| Loop group / canvas under pointer | -- | -- | **no change** — the set of canvas `fillStyle`/`strokeStyle` values is identical with the pointer over the group (`#8edc87`, `rgba(255,255,255,0.88)`, `color(srgb 0.599478 0.856967 0.596586 / 0.42902)`); the canvas is not pointer-reactive |
| Mobile rows | -- | -- | no `hover:`/`focus:`/`active:` classes -> no state change |

Composited hover border (approx.): over `#050608` -> `rgb(40, 43, 48)`; over the loop fill `rgb(12,17,14)` -> `rgb(46, 52, 53)`.
Tailwind v4 emits `hover:` variants inside `@media (hover: hover)` (confirmed in the source sheet), so touch devices never get the hover border — the clone gets the same for free from Tailwind v4.
Focus / active / selected / expanded: none exist (no focusable elements; no toggles). The only "state" is `data-animation-active="false|true"` on the loop group, flipped by viewport intersection (`true` while in view; `false` when scrolled away, verified); it changes **no** computed color (`color` and `background-color` identical in both states) and only gates the canvas render loop.

#### Canvas / SVG / Lottie colors

**Canvas** `r0.0.2.1.2.0.0` (`data-animation-canvas="pipeline"`), measured by hooking `CanvasRenderingContext2D` (`fillStyle`/`strokeStyle`/`globalAlpha`/path ops logged per frame, ~7.4 s of frames at 1440, ~2 s at 1024, DPR 1 and 2). The complete set of style values it ever assigns is exactly three:

| Style | Value | Where |
|---|---|---|
| `strokeStyle` | `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` (= the group's computed `color`, i.e. `rgba(153,219,152,0.429)`) | dashed border only |
| `fillStyle` | `#8edc87` | corner dots, traveling head triangle, particles |
| `fillStyle` | `rgba(255, 255, 255, 0.88)` | 1x16 vertical "gate" ticks |

No gradients, no `shadowBlur`/`shadowColor`, `globalCompositeOperation` always `source-over`. The stroke color is *read from the element's computed `color`* (so it tracks the inline `color-mix(...)` style); in the clone read `getComputedStyle(group).color` or hard-code `rgba(153,219,152,0.429)`.

Per-frame draw (1440: canvas backing 913x59 @DPR1 = 1826x118 @DPR2, CSS 912.97x59.16; 1024: 631x76; `setTransform(dpr,0,0,dpr,0,0)`; backing = round(css*dpr); ~60 fps rAF, median frame 17 ms; loop runs only while `data-animation-active="true"`):
```
clearRect(0,0,w,h)
setLineDash([5,7]); lineDashOffset -= 0.4676 per frame  (~ -28 px/s, "marching ants"; first frames 0,-0.3136,-0.7812,-1.2488,...)
lineWidth 1.25; strokeStyle = group color;  roundRect(0.625,0.625,w-1.25,h-1.25,5.375); stroke()
setLineDash([])
fillStyle #8edc87, globalAlpha 1:  dot arc(6, 0.625, 2.2)  and  dot arc(w-6, 0.625, 1.9)      // top-left / top-right corner dots (x=6, x=907 @1440)
head triangle: save; translate(x, 0.625); [rotate(0|pi)]; globalAlpha 0.8; (0,0)->(-6,-3)->(-6,3) close; fill #8edc87; restore
   x ping-pongs along the TOP edge between ~0 and ~837+ at ~188 px/s (measured 837 -> 1 in 4.5 s, then back)  [motion detail = Components/animation agent]
particles: 30-52 alive at once, each arc(x, 0.625, r) with r in 1.10-1.79 px, fixed per-particle globalAlpha in 0.70-1.00, fill #8edc87, all on y = 0.625 (the top edge), drifting in the head's wake
gate ticks: 6 of them at x_i = 5.5 + (w-12)/6*(i+0.5)  (1440: 80.58, 230.75, 380.92, 531.08, 681.25, 831.42; 1024: 57.08, 160.25, 263.42, 366.58, 469.75, 572.92),
   fillRect(x_i, y0, 1, 16) with y0 in about -10.4..-4.7 (top part is clipped by the wrapper's overflow-hidden), fillStyle rgba(255,255,255,0.88),
   globalAlpha starts <= ~1.0 and falls linearly 0.03 per frame (0.0018/ms, ~0.55 s lifetime) — a flash when the head crosses a gate
```
Rendered effect (matches the shots): a dashed 1.25px pale-green outline at ~43% alpha, two solid bright-green dots in the top corners, a sparse trail of green specks and short white flashes on the top edge only. Nothing is drawn on the other three edges except the dashed stroke.
At <800px the canvas host is `display:none` (canvas 0x0): nothing is drawn, so the mobile/768 layouts have **no** dashed outline and no particles.

**Inline SVG** `svgs/0.svg` (sync icon, `r0.0.2.1.2.1.0.0`, `viewBox="0 0 16 16" fill="none" class="size-4"`): two `<path>`s, both `stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"`, no fill. `currentColor` resolves to the parent `p`'s `color` = `#8edc87`. Not animated (`animation-name: none`, no `getAnimations()`), no transform. Reuse `SyncIcon` from `clone/src/components/icons.tsx` (verify its path data/stroke-width match `svgs/0.svg`: `M12.5 3.5H9.25M12.5 3.5V6.75M12.5 3.5A5.25 5.25 0 0 0 4.9 4.9` and `M3.5 12.5H6.75M3.5 12.5V9.25M3.5 12.5A5.25 5.25 0 0 0 11.1 11.1`).
**Lottie:** none in this unit.

#### CSS Custom Properties

Defined in the source at `:root, [data-theme="dark"]` (same resolved value on `:root` and on `#pipeline`; the source rule is `--pl-fg: var(--bios-color-fg); --pl-fg-secondary: var(--bios-color-muted); --pl-fg-muted: var(--bios-color-muted); --pl-fg-arrow: #939aa6b3; --pl-border: var(--bios-border-default); --pl-border-strong: var(--bios-border-strong); --pl-bg: var(--bios-color-ink); --pl-raised: var(--bios-dark-panel); --pl-green: var(--bios-color-green); --pl-yellow: #dede38;`).

| Property | Resolved | Read by this unit | In globals.css? |
|---|---|---|---|
| `--pl-fg` | `#c9d4e4` | h2, all stage labels | **no** (= `--color-bios-fg`) |
| `--pl-fg-secondary` | `#939aa6` | sub-heading p, `→ ETA` span | **no** (= `--color-bios-muted`) |
| `--pl-fg-muted` | `#939aa6` | terminal line base color | **no** (= `--color-bios-muted`) |
| `--pl-fg-arrow` | `#939aa6b3` | 8 arrows | **no**, and no equivalent token |
| `--pl-bg` | `#050608` | pre-loop card fill; operand of both `color-mix()` fills | **no** (= `--color-bios-ink`) |
| `--pl-green` | `#8edc87` | numerals 04-09, loop label/icon, `$`, `~50 min`, both mixes, inline `color` | **no** (= `--color-bios-green`) |
| `--pl-yellow` | `#dede38` | numerals 01-03 | **no** — genuinely new color |
| `--pl-border` | `#c9d4e41f` | panel, cards, terminal, list dividers, operand of the inline `color-mix` | **no** (= `--color-bios-border`) |
| `--pl-border-strong` | `#c9d4e42e` | card hover border | **no** (= `--color-bios-border-strong`) |
| `--pl-raised` | `#1a1c20` | *not read* | **no** (= `--color-bios-panel`) |

**Builder action:** add to `clone/src/app/globals.css` `:root` (plain custom properties — they are consumed only via arbitrary-value classes, so don't register them as `@theme` colors, matching the existing `--de-*` precedent):
```css
--pl-fg: var(--color-bios-fg);            --pl-fg-secondary: var(--color-bios-muted);
--pl-fg-muted: var(--color-bios-muted);   --pl-fg-arrow: #939aa6b3;
--pl-border: var(--color-bios-border);    --pl-border-strong: var(--color-bios-border-strong);
--pl-bg: var(--color-bios-ink);           --pl-raised: var(--color-bios-panel);
--pl-green: var(--color-bios-green);      --pl-yellow: #dede38;
```
Then keep the source class strings verbatim (`bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]`, inline `style={{color:'color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))'}}`, etc.). Tailwind v4 compiles the `color-mix()` utilities exactly as the source does.

#### Dark/light, transparency, blur

- The site is permanently dark: `<html data-theme="dark">`, no theme toggle in the DOM, `color-scheme: dark`, **0** `prefers-color-scheme` rules in the source stylesheets, and emulating `prefers-color-scheme: light` leaves `data-theme="dark"` and body `#050608` unchanged (verified). The source CSS *does* contain an orphaned `[data-theme="light"]` block overriding the `--pl-*` set (`--pl-fg #0a0a0a`, `--pl-fg-secondary #3d3d3d`, `--pl-fg-muted #757575`, `--pl-fg-arrow #757575b3`, `--pl-border #0000001a`, `--pl-border-strong #00000029`, `--pl-bg #fff`, `--pl-raised #fdfdfd`, `--pl-green #72d45a`) — nothing on the page ever sets it; **do not implement** (recorded only so nobody mistakes it for live).
- `backdrop-filter` / blur: **none** in this unit (all 91 elements: no `filter`/`backdropFilter` keys at 1440; `filter: none` confirmed on hover).
- Transparency inventory: see "Translucent layers" list above.

### Flags for merge

- **RECON is wrong (again)**: not a "short connective section" (already noted in the unit brief). Colors-wise the section is fully specified by the `--pl-*` set; **the builder must add those 10 custom properties to `globals.css`** or the verbatim classes will silently resolve to nothing.
- **The dashed green "ITERATIVE LOOP" outline is NOT a CSS border** — it's stroked by the canvas (`lineWidth 1.25`, dash `[5,7]`, animated `lineDashOffset`, stroke = group's computed `color` `rgba(153,219,152,0.429)`). Components/Layout: do not add `border-dashed`; the group has `border-width: 0`. Without the canvas (<800px) there is no outline at all.
- **Canvas is not pointer-reactive and has only 3 style values** (see table). It renders only while `data-animation-active="true"` (viewport intersection); DOM snapshot captured it as `false` because the section was off-screen.
- Components/animation agent: head-triangle ping-pong (x 837 -> ~1 at ~188 px/s at 1440, then reverses), particle trail, gate-tick flash timing and the exact particle spawn/lifetime model are **measured only in part** (positions/radii/alphas exact; spawn rule and wrap/reverse logic `[UNVERIFIED]` — I sampled ~7.4 s at 1440 and ~2 s at 1024, no minified JS read). Gate ticks: 6 per canvas at `x_i = 5.5 + (w-12)/6*(i+0.5)` (verified at two widths).
- Derived colors that have no source variable (keep as `color-mix()` classes): `rgb(12,17,14)` #0c110e (loop fill), `rgb(19,27,21)` #131b15 (mobile loop rows), `rgba(153,219,152,0.429)` (group `color`). All three pixel/computed-verified. Arrow alpha is `0xb3` = 0.702 in the token but Chrome reports `0.7`; use the literal `#939aa6b3`.
- `--pl-yellow #dede38` is a section-local color found nowhere else in `styles.json` `color_palette`; `bios-amber` (#f59e0b) is **not** a substitute.
- Typography/Layout: the mobile/768 list (`tablet:hidden`, <800px) vs desktop row (`hidden tablet:flex`, >=800px) is a hard DOM switch, so **768px shows the list layout**, not a wrapped row; 1024 is already the desktop row (canvas 631x76). Card hover border exists only on the desktop row.
- `docs/qa/sections/pipeline/elements.1440.jsonl` reports 0x0 rects (y = -5308) for the hidden mobile list — expected (it is `display:none` at 1440); its computed colors are still valid for mobile.

---

# Spacing

### Spacing — Pipeline

> Section `#pipeline` ("From prompt to vial, one pipeline"). Sources: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl`,
> `dom.html`, the four `shot-*-r0.png` screenshots, plus one isolated Playwright probe (12 viewport widths: 320, 375, 390, 768, 799,
> 800, 900, 1024, 1279, 1440, 1472, 1920; `window.innerWidth` asserted) to pin the breakpoint boundaries and the sub-390 tier.
> All px are computed values. Paths are `elements.<vw>.jsonl` `p` values. Everything is Tailwind v4 utilities; there are **no custom-class
> rules** (`custom-css.css` is empty) and **no inline spacing** (the only `style=` is a `color:` on the loop group).
> Root section total height: **703.13 / 719.63 / 706.22 / 757.09** px at 1440 / 1024 / 768 / 390 — all *derived* from content, nothing is fixed-height.

**Critical structural fact:** the DOM contains **two parallel stage renderings** inside the panel (`r0.0.2`):
1. `r0.0.2.0` — vertical list, `p-3 phone:p-4 tablet:hidden` (visible **< 800px**, i.e. at 768 and 390).
2. `r0.0.2.1` — horizontal flow row, `hidden … tablet:flex` (visible **≥ 800px**, i.e. at 1024 and 1440).
`tablet:` = `min-width: 800px` (probe: 799 → list, 800 → row). **768 gets the mobile list, not the desktop row.** Build both branches exactly as in the source; do not try to make one responsive tree.

---

#### Section container

| Viewport | Top / bottom | Left / right | Producing classes |
|---|---|---|---|
| 1440 | **180px** | **16px** | `tablet:py-45` (45 × 4 = 180) · `lg:px-4` |
| 1024 | **180px** | **16px** | `tablet:py-45` · `lg:px-4` (overrides `tablet:px-8`) |
| 768 | **80px** | **12px** | `phone:py-20` · `px-3` (tablet not reached) |
| 390 | **80px** | **12px** | `phone:py-20` · `px-3` |

Section class string (verbatim, `r0`): `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4`

Full step table (probe-verified, not just the four viewports):

| Range | py | px |
|---|---|---|
| < 390 (320, 375 measured) | 64px (`py-16`) | 12px (`px-3`) |
| 390 – 799 | 80px (`phone:py-20`) | 12px (`px-3`) |
| 800 – 1023 (800, 900 measured) | 180px (`tablet:py-45`) | **32px** (`tablet:px-8`) |
| ≥ 1024 | 180px | 16px (`lg:px-4`) |

Inner wrapper (`r0.0`): `mx-auto w-full max-w-[1440px]`, no padding of its own.
- Effective content width = `viewport − 2×px` (1408 @1440, 992 @1024, 744 @768, 366 @390).
- The 1440px cap only binds at viewport ≥ **1472** (1440 + 2×16). Probe: 1472 → wrapper x=16, w=1440; 1920 → x=240, w=1440 (`margin: 0 224px` auto). At exactly 1440 the cap does **not** bind (wrapper is 1408).

Wrapper height (derived): 343.13 / 359.63 / 546.22 / 597.09.

---

#### Component spacing

Values are the ≥800 "row" profile unless a viewport is named. `border` = 1px everywhere it appears (box-sizing is border-box, so 1px is inside each stated rect).

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 180 16 (1440/1024) · 80 12 (768/390) | 0 | – | `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4` |
| Wrapper (`r0.0`) | 0 | `0 auto` | – | `mx-auto w-full max-w-[1440px]` |
| H2 (`r0.0.0`) | 0 | 0 | – | `max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg` (max-w-4xl = **896px** at ≥800; width 896 @1440/1024, 744 @768, 366 @390) |
| Sub `p` (`r0.0.1`) | 0 | `12px 0 0` | – | `mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]` (max-w-lg = **512px**; 366 wide @390) |
| Panel (`r0.0.2`) | 0 | `40px 0 0` (32px below 390) | – | `mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10` (radius 6px) |
| **Desktop row** (`r0.0.2.1`) | **`40px 24px 80px 24px`** | 0 | **2px** (`gap-0.5`) | `hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex` |
| Group 1 — cards 01-03 (`r0.0.2.1.0`) | 0 | 0 | **4px** (`gap-1`) | `flex min-w-0 flex-1 items-stretch gap-1` |
| Card wrapper (`r0.0.2.1.0.0`, `.2`, `.4`; in loop `r0.0.2.1.2.2.{0,2,4,6,8,10}`) | 0 | 0 | – | `relative min-w-0 flex-1` |
| **Stage card** (`r0.0.2.1.0.0.0` …) | **10px all sides** (`tablet:px-2.5 tablet:py-2.5`) + 1px border | 0 | **6px** (`tablet:gap-1.5`), column | `relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5` + pre-loop `border-[color:var(--pl-border)] bg-[var(--pl-bg)]` / in-loop `border-transparent bg-transparent` (radius 8px) |
| Card numeral (`…0.0.0.0`) | 0 | 0 | – | `font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]` (in-loop: `text-[var(--pl-green)]`). 11px / 14.66px line |
| Card label (`…0.0.0.1`) | 0 | 0 | – | `text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs`. 12px / 16.5px line at ≥800 |
| **Arrow** (`r0.0.2.1.0.1`, `.3`, in-loop `…2.2.{1,3,5,7,9}`; outer `r0.0.2.1.1`) | 0 | 0 | – | `flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3` → **12 × 11 px** box at ≥800 (glyph `→`, text not SVG) |
| **Loop group** (`r0.0.2.1.2`) | **`0 6px`** (`tablet:px-1.5 tablet:py-0`) | 0 | **4px** (`phone:gap-1` / `tablet:gap-1`) | `relative flex min-w-0 flex-[2.1] flex-col items-stretch gap-1 overflow-visible rounded-md px-2 py-0 bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))] phone:gap-1 phone:px-2.5 tablet:flex-row tablet:gap-1 tablet:px-1.5 tablet:py-0`; `data-animation-active="false"`; inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` (radius 8px) |
| Canvas wrapper (`r0.0.2.1.2.0`) | 0 | 0 | – | `pointer-events-none absolute inset-0 overflow-hidden` |
| Canvas (`r0.0.2.1.2.0.0`) | 0 | 0 | – | `absolute inset-0 size-full` (CSS box = the loop group's padding box exactly: 912.97 × 59.16 @1440) |
| **"ITERATIVE LOOP" label** (`r0.0.2.1.2.1`) | 0 | 0 (positioned) | **8px** (`gap-2`) | `absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]` → top **−28px**, left **16px** from the loop group; box 139.97 × 18 |
| Loop icon box (`r0.0.2.1.2.1.0`) | 0 | 0 | – | `pipeline-loop-icon inline-flex size-[18px] shrink-0 items-center justify-center` (18 × 18) |
| Loop icon svg (`…1.0.0`, `svgs/0.svg`) | – | – | – | `size-4` (16 × 16; sits 1px inside the 18px box) |
| Inner stage row (`r0.0.2.1.2.2`) | 0 | 0 | **4px** | `relative z-10 flex min-w-0 flex-1 flex-col items-stretch gap-1 tablet:flex-row tablet:gap-1` |
| **Terminal line** (`r0.0.2.2`) | **`12px 24px`** (≥800) · `12px 16px` (390–799) · `12px 12px` (<390) | 0 | – | `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6` (11px / 17.875px line; `border-top` 1px) |
| Mobile list wrapper (`r0.0.2.0`) | **16px all** (390–799) · 12px (<390) | 0 | – | `p-3 phone:p-4 tablet:hidden` |
| Mobile `ul` (`r0.0.2.0.0`) | 0 | 0 | none (no gap; separators are `border-t`) | `flex flex-col` |
| Mobile `li`, pre-loop 01-03 (`r0.0.2.0.0.{0,1,2}`) | `10px 0` | 0 | **12px** (`gap-3`) | `flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0` (first has no top border) |
| Mobile `li`, in-loop 04-09 (`r0.0.2.0.0.{3..8}`) | **`10px 16px`** (390–799; `10px 12px` <390) | **`0 -16px`** (`0 -12px` <390) | 12px | `flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 -mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4` |
| Mobile numeral (`…li.0`) | 0 | 0 | – | `w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]` (in-loop `text-[var(--pl-green)]`); **fixed 24px column**, 12/16px |
| Mobile label (`…li.1`) | 0 | 0 | – | `text-sm font-light leading-snug text-[var(--pl-fg)]` (14 / 19.25px) |

Component dimensions measured (1440 | 1024 | 800):
| Element | 1440 | 1024 | 800 |
|---|---|---|---|
| Stage card w × h | 129.67 × 59.16 (pre-loop) · 133.48 × 59.16 (in-loop) | 84.94 × 75.66 · 86.52 × 75.66 | 57.42 × 92.16 |
| Row height (`r0.0.2.1`) | 179.16 | 195.66 | 212.16 |
| Loop group w × h | 912.97 × 59.16 | 631.16 × 75.66 | 457.73 × 92.16 |
| Group 1 w | 429.03 | 294.84 | (derived) |
| Terminal h | 42.88 | 42.88 | 42.88 |
| Panel h | 224.03 | 240.53 | 257.03 |

---

#### Vertical rhythm

**1440** (y relative to the section top; rect measured, rounded 2 dp). Section = 703.13.

1. Section padding-top **180px** (`tablet:py-45`) → H2 top y=180
2. H2 `r0.0.0`: y=180, h=**44px** (one line, 40px/44px) → bottom 224
3. **12px** gap — `mt-3` margin-top on the sub `p`
4. Sub `p`: y=236, h=**23.09px** (14px/23.1px, one line) → bottom 259.09
5. **40px** gap — margin-top on the panel (`phone:mt-10`; base `mt-8` = 32px only applies < 390)
6. Panel `r0.0.2`: y=299.09, h=**224.03px** → bottom 523.12. Inside (1px border top/bottom):
   1. border 1px → row top y=300.09
   2. Row `padding-top` **40px** (`pt-10`) → cards top y=340.09. The "ITERATIVE LOOP" label lives in this band: label y=312.09–330.09 (top = group top − 28px; **12px** below row top, **10px** above the group/cards top)
   3. Cards h=**59.16px** = 1 border + 10 pad + 14.66 numeral + 6 gap + 16.5 label + 10 pad + 1 border → bottom 399.25 (all 9 cards and the loop group have the same height; `items-stretch`)
   4. Row `padding-bottom` **80px** (`pb-20`) — an **empty band** (nothing is drawn in it in the static capture) → row bottom 479.25. Reproduce it as padding, do not collapse it.
   5. Terminal `border-top` 1px (y=479.25) → 12px `py-3` → text line box (17.875px) → 12px → bottom 522.13
   6. Panel `border-bottom` 1px → 523.12
7. Section padding-bottom **180px** → 703.13.

Producing mechanism: heading→sub = **margin** (`mt-3` on the `p`); sub→panel = **margin** (`phone:mt-10` on the panel div); everything inside the panel is **padding** (row `pt-10 pb-20`, terminal `py-3`) — there are no `gap`/`space-y` utilities between stacked blocks. The wrapper `r0.0` is `display:block`.

**1024** — identical structure and offsets; only card/row height changes (cards wrap to 2 label lines): H2 y=180 h=44 · p y=236 h=23.09 · panel y=299.09 h=240.53 · row h=195.66 (40 + 75.66 + 80) · terminal y=495.75 · section 719.63.

**768 (mobile list)**: section pad-top 80 → H2 y=80 h=**33** (30px/33px, one line) → 12 → p y=125 (h 23.09) → 40 → panel y=188.09 h=438.13: border 1 → list wrapper pad **16** → `ul` y=205.09 h=361.25 → wrapper pad 16 → terminal border-top y=582.34 h=42.88 → border 1 → panel bottom 626.22 → pad-bottom 80 → 706.22.

**390 (mobile list)**: pad-top 80 → H2 y=80 h=**66** (two lines, `text-balance`: "From prompt to / vial, one pipeline") → 12 → p y=158 → 40 → panel y=221.09 h=456: list wrapper y=222.09 (pad 16) → `ul` y=238.09 h=361.25 → terminal y=615.34 h=**60.75** (two lines: 1 + 12 + 35.75 + 12) → panel bottom 677.09 → pad 80 → 757.09.

Mobile `ul` internal rhythm (both 768 and 390): li heights **39.25** (first, no border) then **40.25** ×8 = 361.25. Each li = (1px border-top) + 10 + 19.25 (label line) + 10. The numeral is baseline-aligned (`items-baseline`) so its 16px box sits 2px lower than the label box (numeral y = label y + 2). The green-tinted loop rows bleed to the panel's inner border edge (li x=13, w=742 @768 / w=364 @390 — i.e. `ul` width + 32); the pre-loop rows and their separators stay inset 16px. The last li has no bottom padding beyond its own 10px, so tint stops **16px** above the terminal divider (wrapper `pb-4`).

---

#### Spacing scale detected

Unique values in this section (all viewports, incl. hidden-branch classes), ascending:

`1px (border)`, `2px (0.5)`, `4px (1)`, `6px (1.5)`, `8px (2)`, `10px (2.5)`, `12px (3)`, `14px (3.5)`, `16px (4)`, `18px (arbitrary icon box)`, `24px (6)`, `28px (7, as -top-7)`, `32px (8)`, `40px (10)`, `64px (16)`, `80px (20)`, `180px (45)`.

Off the 4px grid (Tailwind half-steps): 2, 6, 10, 14 (0.5 / 1.5 / 2.5 / 3.5). 18px is an arbitrary `size-[18px]`.
`14px` (`phone:px-3.5`) and `8px`/`10px` loop-group paddings (`px-2`, `phone:px-2.5`) are computed on elements hidden at that width — they never render (see Flags).

---

#### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y | 180 | 180 | 80 | 80 | `tablet:py-45` / `phone:py-20` (<390: 64 via `py-16`) |
| Section padding-x | 16 | 16 | 12 | 12 | `lg:px-4` / `px-3` (800–1023: 32 via `tablet:px-8`) |
| Wrapper content width | 1408 | 992 | 744 | 366 | derived |
| H2 → sub margin | 12 | 12 | 12 | 12 | `mt-3` (none) |
| H2 font / line / height | 40/44 → 44 | 40/44 → 44 | 30/33 → 33 | 30/33 → 66 (wraps) | `tablet:text-headline-1-lg` |
| H2 max-width | 896 | 896 | none (744) | none (366) | `tablet:max-w-4xl` |
| Sub → panel margin | 40 | 40 | 40 | 40 | `phone:mt-10` (<390: 32 via `mt-8`) |
| Stage layout | row (`tablet:flex`) | row | **vertical list** | **vertical list** | `hidden … tablet:flex` / `tablet:hidden` |
| Row padding (T/R/B/L) | 40 24 80 24 | 40 24 80 24 | n/a (hidden) | n/a | `px-6 pt-10 pb-20` (no variants) |
| List wrapper padding | n/a | n/a | 16 | 16 | `p-3 phone:p-4` (<390: 12) |
| Stage card padding | 10 | 10 | n/a (hidden branch: 12 14) | n/a | `tablet:px-2.5 tablet:py-2.5` |
| Arrow slot width | 12 | 12 | n/a | n/a | `tablet:w-3` (phone: 10, base: 8 — hidden) |
| Loop group padding-x | 6 | 6 | n/a | n/a | `tablet:px-1.5` |
| Loop group / flow gap | 4 (arrows 2 at row level) | 4 / 2 | n/a | n/a | `gap-1`, `gap-0.5` |
| Mobile li vertical padding | n/a | n/a | 10 | 10 | `py-2.5` |
| Mobile in-loop li bleed (margin / padding-x) | n/a | n/a | −16 / 16 | −16 / 16 | `-mx-3 px-3 phone:-mx-4 phone:px-4` (<390: −12 / 12) |
| Terminal padding-x | 24 | 24 | 16 | 16 | `px-3 phone:px-4 tablet:px-6` (<390: 12) |
| Terminal height | 42.88 | 42.88 | 42.88 | 60.75 (wraps to 2 lines) | derived (`leading-relaxed`) |
| Panel height | 224.03 | 240.53 | 438.13 | 456.00 | derived |
| Section height | 703.13 | 719.63 | 706.22 | 757.09 | derived |

Additional probe points (row profile just past the breakpoint): 800 → padding 180/32, cards 57.42 × 92.16 (labels wrap to 3 lines), row 212.16, panel 257.03, section 736.13; 900 → cards 68.17 wide, same heights. Sub-390 (375 and 320 give identical spacing): section 64/12, panel `mt` 32, list wrapper 12, li bleed ±12, terminal `12px 12px`; panel 448, section 709.09.

---

#### Sizes that behave like spacing

**Fixed:**
- Arrow slot: `w-3` = **12px** wide × **11px** tall (`leading-none` on `text-[11px]`), `self-center`, `shrink-0`. Vertically centered on the row (arrow y=364.17 for a row spanning 340.09–399.25).
- Loop icon box: `size-[18px]`; svg `size-4` (16px), centered (1px inset).
- Loop label position: `absolute -top-7 left-4` relative to the loop group (`relative`) — i.e. label box straddles above the group's top edge; group has `overflow-visible` so it isn't clipped. Label height (18) is driven by the 18px icon box (its own line-height is 14.3px).
- Mobile numeral column: `w-6` = **24px**, `shrink-0` (label starts at li-content-x + 24 + 12 = +36px: x=65 @768/390).
- Panel radius `6px` (`rounded-[6px]`); card and loop group radius `8px` (`rounded-md`) — same-size borders (1px, `rgba(201,212,228,0.12)`) so borders never shift layout on hover (`hover:border-…-strong` only recolors).
- No fixed `height`, `min-height` or `aspect-ratio` anywhere in the unit.

**Derived — do not hardcode:**
- **All card widths.** `flex-1` (`flex: 1 1 0%`) cards and arrows (`shrink-0`, 12px) fill the row; the loop group is `flex-[2.1]` (`flex: 2.1 1 0%`) next to group 1's `flex-1`. Because the loop group has 12px horizontal padding and box-sizing is border-box, its flex base size is 12px, so: `group1 = (rowInner − 48 − 12 − 4 − 12) / 3.1`, `loopGroup = 12 + 2.1 × group1`. Check @1440 (rowInner = 1406): group1 = 429.03, loop = 912.97 ✓. Card width in group 1 = (429.03 − 24 (2 arrows) − 16 (4 gaps of 4px)) / 3 = 129.67; in-loop card = (900.97 − 60 − 40) / 6 = 133.48 ✓.
- **Card / row / loop-group height** — content-driven with `items-stretch`: tallest card wins (label wraps: 1 line → 59.16, 2 lines → 75.66, 3 lines → 92.16). Card height = 2 (border) + 20 (pad) + 14.66 + 6 + n × 16.5.
- **Canvas box** = `absolute inset-0 size-full` inside a `absolute inset-0 overflow-hidden` wrapper → always the loop group's full padding box (912.97 × 59.16 @1440, 631.16 × 75.66 @1024). The `width`/`height` attributes seen in the data (913×59, 631×76) are the JS-set backing-store size at DPR 1 (rounded), not a CSS size — never hardcode 913×59 in CSS.
- Section, wrapper, panel, terminal (1 vs 2 lines at 390) heights.
- Container content width, H2 width (`tablet:max-w-4xl`), sub width (`max-w-lg` capped).
- Mobile li heights: 39.25 / 40.25 = padding + one-line 19.25 (labels never wrap at 390: widest is "Candidate selection" ≈ 130px in a ≥ 296px slot).

---

#### Tailwind mapping

| Exact px | Utility | Used for |
|---|---|---|
| 1 | `border` / `border-t` | panel, card, terminal top divider, li top dividers |
| 2 | `gap-0.5` | desktop row gap (between group 1 ↔ outer arrow ↔ loop group) |
| 4 | `gap-1` | group 1 gap, loop group gap, inner stage row gap (card ↔ arrow) |
| 6 | `gap-1.5` / `tablet:px-1.5` | card numeral↔label gap; loop group padding-x |
| 8 | `gap-2` (also `w-2`, `px-2` hidden-branch) | label↔icon gap |
| 10 | `tablet:px-2.5 tablet:py-2.5` / `py-2.5` / `w-2.5` | stage card padding (≥800); mobile li padding-y; arrow width (phone tier, hidden) |
| 12 | `mt-3` / `gap-3` / `px-3` / `py-3` / `tablet:w-3` / `px-3` | H2→sub; mobile li gap; base wrapper/terminal padding-x (<390); terminal padding-y; arrow slot ≥800 |
| 14 | `phone:px-3.5` | hidden-branch card padding-x (never visible) |
| 16 | `p-4` / `px-4` / `left-4` / `size-4` / `phone:-mx-4 phone:px-4` | mobile list wrapper (390–799); label left offset; svg; mobile in-loop bleed; terminal padding-x (390–799); section padding-x (≥1024) |
| 18 | `size-[18px]` | loop icon box |
| 24 | `px-6` / `w-6` / `tablet:px-6` | desktop row padding-x; mobile numeral column; terminal padding-x (≥800) |
| 28 | `-top-7` | label offset above loop group |
| 32 | `mt-8` / `tablet:px-8` | panel top margin (<390); section padding-x 800–1023 |
| 40 | `pt-10` / `phone:mt-10` | desktop row padding-top; panel top margin (≥390) |
| 64 | `py-16` | section padding-y (<390) |
| 80 | `pb-20` / `phone:py-20` | desktop row padding-bottom; section padding-y 390–799 |
| 180 | `tablet:py-45` | section padding-y (≥800) — Tailwind v4 arbitrary numeric step (45 × 4px) |
| 512 | `max-w-lg` | sub paragraph max-width |
| 896 | `tablet:max-w-4xl` | H2 max-width (≥800) |
| 1440 | `max-w-[1440px]` | wrapper cap (binds at viewport ≥ 1472) |
| flex 2.1 | `flex-[2.1]` | loop group flex-grow vs group 1's `flex-1` |

Verbatim class strings to copy (already listed per element above): section `py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4`; wrapper `mx-auto w-full max-w-[1440px]`; panel `mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10`; desktop row `hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex`; terminal `break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6`.

### Flags for merge

- **Two DOM trees.** The panel renders both the mobile list (`tablet:hidden`) and the desktop row (`hidden … tablet:flex`). Layout/Components agents must not merge them. The list shows at **768** (tablet breakpoint is 800px; probe: 799 list / 800 row). Any RECON note implying a "tablet" layout at 768 is wrong for this unit.
- **Dead responsive classes in the desktop branch.** Card `phone:px-3.5 phone:py-3`, numeral `phone:text-xs`, label `text-[13px] phone:text-sm`, arrow `phone:w-2.5` and loop-group `px-2 phone:px-2.5` all apply only 390–799 (or <390), where that whole branch is `display:none`. The elements JSON at 768/390 still reports them (e.g. card `12px 14px`), but they never render. Keep the classes verbatim for fidelity; do not treat those computed values as visible.
- **Canvas dependence on spacing (for the Components/animation owner).** The canvas is exactly the loop group's padding box; the dashed rounded border and edge ticks are presumably drawn *by the canvas* (in-loop cards are `border-transparent bg-transparent`, and no DOM border exists on the group). So the dashed outline sits at the group's outer edge (x=486.03 … 1399 @1440, y=340.09 … 399.25), cards inset 6px horizontally and 0px vertically from it. I did not inspect the canvas drawing (out of scope for spacing); its strokes must be drawn against a size-full box, not a hardcoded 913×59.
- **The 80px empty band** under the cards (row `pb-20`) and the 40px band above them are real padding, not transforms; the label occupies part of the top band (label top = row top + 12px). If the canvas/animation owner finds anything drawn in the bottom band (e.g. a feedback arc using `overflow-visible`), keep the padding as is.
- **`--pl-*` variables** (`--pl-fg`, `--pl-border`, `--pl-green`, …) are not spacing but every class here references them; the Colors agent must define them on the section root (`.pipeline-root`-style scope per builder brief) — they are not in `@theme` today.
- **Sub-390 tier** (py-16, panel `mt-8`, 12px list padding, ±12 bleed, terminal `px-3`) is unlisted in the four required viewports; documented above because `phone:` is a real 390px step-up, so the source's base classes govern < 390.
- `docs/RECON.md` row 5 ("short connective section", 5149–5869) is inaccurate: at 1440 the section is 703.13px tall (page y 5308–6011 per README) and contains the full panel described here.
- Unverified: exact wrap points of card labels between 800 and 1023 beyond the measured 800 / 900 / 1024 samples (heights 92.16 / 92.16 / 75.66 seen); if pixel parity is needed there, rely on the same classes rather than hardcoding heights.

---

# Components, Content & Behavior

### Components — Pipeline

> Section: `<section id="pipeline">`, "From prompt to vial, one pipeline". Page y 5308–6011 @1440 (703 px); root heights
> 703.1 / 719.6 / 706.2 / 757.1 @ 1440 / 1024 / 768 / 390 (also 736.1 @ 800–900, see Layout agent).
> Geometry/spacing/type/color live in the other four fragments; this file covers component boundaries, DOM, states, the
> canvas animation, content and assets.
>
> Everything here is live-verified against `https://ai.bio.xyz/` (isolated Playwright, 1440/1024/768/390 + resize sweep,
> `CanvasRenderingContext2D` call logging over 22 s and 50 s runs, DPR 1/2, `prefers-reduced-motion: reduce`, hover/Tab/
> MutationObserver probes) **and** by reading the site's own client module for the canvas (which was fully readable in the
> shipped chunk; paraphrased into pseudocode below, measured values confirm it). Reference frames saved to
> `docs/qa/assets/pipeline/` (see Assets).
>
> **Two facts that override the earlier assumptions (RECON.md / unit brief):**
> 1. **The dashed green border of the "ITERATIVE LOOP" box is not CSS.** The loop group has *no* border (computed border =
>    none); the dashed outline, the two bright end-dots, the travelling arrowhead, the dots and the white "reject" ticks are
>    **all one `<canvas>`** drawn inside the group. Do not add `border-dashed`.
> 2. **There are two DOM trees**, toggled by `tablet:` (`min-width:800px`, exact: 800 → flow, 799 → list): a vertical
>    `<ul>` list (`< 800px`) and a horizontal flow with the canvas (`≥ 800px`). At `< 800px` the canvas exists but is
>    `display:none` (0×0), draws nothing and runs no rAF.

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| `Pipeline` (`<section id="pipeline">` + container + heading + subtitle + panel) | Section shell | Plain elements, server component | none (copy from `content.ts`) | No |
| `PipelinePanel` (bordered `rounded-[6px]` box holding list/flow + terminal line) | Layout wrapper | Plain `div` | children | No |
| `MobileStageList` (`< 800px` vertical list, 9 rows) | Static list | Plain `<ul>/<li>`; the 9 rows are ONE component mapped over `STAGES` (rows 04-09 get the green full-bleed tint) | `stages: Stage[]` | No |
| `DesktopStageFlow` (`≥ 800px` flex row: pre-loop group · arrow · loop group) | Static flex layout | Plain `div`s; composes `StageCard`, `StageArrow` and passes the six loop cards as `children` into `IterativeLoopGroup` (source does exactly this: RSC children passed into the client wrapper) | `pre: Stage[]` (01-03), `loop: Stage[]` (04-09) | No (but contains the client group) |
| `StageCard` (9 instances, ONE component with data) | Non-interactive card (`<div>`, **not** a button/link; has hover border only) | Plain `div` + `<span>` numeral + `<span>` label. Variant `phase: "pre" \| "loop"` switches border/bg/numeral color | `{ index: "01".."09", label: string, phase: "pre"\|"loop" }` | No |
| `StageArrow` (8 instances) | Decorative glyph | Plain `<span aria-hidden="true">→</span>` (U+2192 text glyph, **not** an SVG) | none | No |
| `IterativeLoopGroup` | Wrapper that owns `data-animation-active` + the canvas + label + children | Custom. `useRef` + `useAnimationActivity(ref, { amount: 0.2 })` → sets `data-animation-active={active}`, renders `<LoopCirculationCanvas active={active}/>`, the label, then `children` | `children: ReactNode` | **Yes** (client boundary starts here) |
| `LoopCirculationCanvas` | Canvas animation (`data-animation-canvas="pipeline"`) | Custom `<canvas>` + rAF; see "Animation" (pseudocode + measured parameters) | `active: boolean` | **Yes** |
| `LoopLabel` (icon + `iterative loop`) | Absolutely positioned label above the group | Plain `<p>`; icon = existing `SyncIcon` in a fixed 18×18 span (no animation) | none | No (rendered inside the client group but has no logic) |
| `TerminalLine` (`$ bios design "…" → ETA ~50 min`) | Static mono line | Plain `<p>` with three colored spans | none | No |
| `loop-geometry.ts` | Pure functions `geom(w,h)`, `pointAt(t,w,h)` | Plain TS module (unit-testable) | — | (imported by the canvas) |
| `useAnimationActivity` (shared hook) | `active = inView && pageVisible && !reducedMotion` | Put in `clone/src/lib/use-animation-activity.ts` (the vision/legibility/more-tools specs propose the same shared file). Pipeline calls it with `{ amount: 0.2 }` | `(ref, { amount?, margin?, initial? })` → `{ inView, pageVisible, reducedMotion, active }` | **Yes** (hook) |

Notes:
- No links, no buttons, no inputs, no images in this unit. Nothing is focusable (60 consecutive Tab presses from the top of the page never landed inside `#pipeline`).
- The `text-left` class on stage cards is vestigial (a former button); keep the class string verbatim but render `div`.
- Suggested data shape (verbatim copy, see Content):
  `STAGES = [{n:"01",label:"Target definition",phase:"pre"}, … {n:"09",label:"Feedback loop",phase:"loop"}]`.

#### shadcn / Radix detection

None. No `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=` or `tabindex` anywhere in the section. The only ARIA is `aria-hidden="true"` on: the 8 arrow spans, the canvas wrapper `div`, and the sync `svg`. The clone should use plain elements — no `Button`, `Card`, `Tabs`, `Accordion` etc. (cards are static `div`s; the mobile list is a plain `ul`).

#### DOM structure (verbatim)

Whitespace-normalised, attributes verbatim from `dom.html` / live DOM. **`[×N]`** marks a repeated block; classes are Tailwind v4 (the clone's `phone:` = min-width 390, `tablet:` = min-width 800 match the source).

```html
<section id="pipeline" class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">
 <div class="mx-auto w-full max-w-[1440px]">
  <h2 class="max-w-none text-balance text-headline-1 font-light text-[var(--pl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg">From prompt to vial, one pipeline</h2>
  <p class="mt-3 max-w-lg text-body text-[var(--pl-fg-secondary)]">Nine stages, learning from every run.</p>

  <div class="mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10">   <!-- PANEL -->

   <!-- ===== A. MOBILE LIST  (display:none from 800px up) ===== -->
   <div class="p-3 phone:p-4 tablet:hidden">
    <ul class="flex flex-col">                                  <!-- no role, list-style none -->
     <!-- rows 01-03 (pre-loop) -->
     <li class="flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 ">
      <span class="w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-yellow)]">01</span>
      <span class="text-sm font-light leading-snug text-[var(--pl-fg)]">Target definition</span>
     </li>                                                      <!-- 02 "Data retrieval", 03 "Annotation" identical -->
     <!-- rows 04-09 (in-loop): extra `-mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4`, numeral color = --pl-green -->
     <li class="flex items-baseline gap-3 border-t border-[color:var(--pl-border)] py-2.5 first:border-t-0 -mx-3 bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))] px-3 phone:-mx-4 phone:px-4">
      <span class="w-6 shrink-0 font-mono text-xs tabular-nums text-[var(--pl-green)]">04</span>
      <span class="text-sm font-light leading-snug text-[var(--pl-fg)]">Binder generation</span>
     </li>                                                      <!-- 05..09 identical pattern -->
    </ul>
   </div>

   <!-- ===== B. DESKTOP FLOW  (display:flex from 800px up) ===== -->
   <div class="hidden w-full min-w-0 items-stretch gap-0.5 overflow-visible px-6 pt-10 pb-20 tablet:flex">

    <!-- B1. pre-loop group: 3 cards + 2 arrows -->
    <div class="flex min-w-0 flex-1 items-stretch gap-1">
     <div class="relative min-w-0 flex-1">
      <div class="relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5 border-[color:var(--pl-border)] bg-[var(--pl-bg)]">
       <span class="font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-yellow)]">01</span>
       <span class="text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs">Target definition</span>
      </div>
     </div>
     <span class="flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3" aria-hidden="true">→</span>
     <!-- card 02 "Data retrieval" · arrow · card 03 "Annotation"  (same markup as card 01, no trailing arrow) -->
    </div>

    <!-- B2. the arrow BETWEEN 03 and 04 is a direct child of the flex row (outside both groups) -->
    <span class="flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3" aria-hidden="true">→</span>

    <!-- B3. ITERATIVE LOOP group  (client component; SSR value data-animation-active="false") -->
    <div data-animation-active="false" class="relative flex min-w-0 flex-[2.1] flex-col items-stretch gap-1 overflow-visible rounded-md px-2 py-0 bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))] phone:gap-1 phone:px-2.5 tablet:flex-row tablet:gap-1 tablet:px-1.5 tablet:py-0" style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))">
     <div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <canvas data-animation-canvas="pipeline" class="absolute inset-0 size-full"></canvas>   <!-- width/height attrs are set by JS (913×59 @1440 DPR1) -->
     </div>
     <p class="absolute -top-7 left-4 z-20 flex items-center gap-2 font-mono text-label-mono font-medium uppercase text-[var(--pl-green)]">
      <span class="pipeline-loop-icon inline-flex size-[18px] shrink-0 items-center justify-center">   <!-- .pipeline-loop-icon has NO CSS rule anywhere: inert marker class -->
       <svg viewBox="0 0 16 16" fill="none" class="size-4" aria-hidden="true"> … svgs/0.svg … </svg>
      </span>iterative loop</p>                                   <!-- DOM text is lowercase; CSS `uppercase` renders ITERATIVE LOOP -->
     <div class="relative z-10 flex min-w-0 flex-1 flex-col items-stretch gap-1 tablet:flex-row tablet:gap-1">
      <div class="relative min-w-0 flex-1">
       <div class="relative flex h-full w-full min-w-0 flex-col gap-1.5 rounded-md border px-3 py-3 text-left transition-colors duration-150 hover:border-[color:var(--pl-border-strong)] phone:px-3.5 phone:py-3 tablet:gap-1.5 tablet:px-2.5 tablet:py-2.5 border-transparent bg-transparent">
        <span class="font-mono text-[11px] tabular-nums phone:text-xs tablet:text-[11px] text-[var(--pl-green)]">04</span>
        <span class="text-[13px] font-light leading-snug text-[var(--pl-fg)] phone:text-sm tablet:text-xs">Binder generation</span>
       </div>
      </div>
      <span class="flex w-2 shrink-0 items-center justify-center self-center font-mono text-[10px] leading-none text-[color:var(--pl-fg-arrow)] phone:w-2.5 phone:text-[11px] tablet:w-3" aria-hidden="true">→</span>
      <!-- cards 05 "Scoring &amp; filtering", 06 "Validation", 07 "Candidate selection", 08 "Wet-lab synthesis", 09 "Feedback loop":
           same card markup as 04 (border-transparent bg-transparent, numeral text-[var(--pl-green)]); an arrow span between each pair (5 arrows total in the group, none after 09) -->
     </div>
    </div>
   </div>

   <!-- ===== C. terminal line ===== -->
   <p class="break-words border-t border-[color:var(--pl-border)] px-3 py-3 font-mono text-label-mono leading-relaxed text-[var(--pl-fg-muted)] phone:px-4 tablet:px-6">
    <span class="text-[var(--pl-green)]">$</span> bios design "a stable GLP-1R agonist"<span class="text-[var(--pl-fg-secondary)]"> → ETA <span class="text-[var(--pl-green)]">~50 min</span></span>
   </p>                                                           <!-- exact JSX: <span green>$</span>{" "}bios design "…"<span secondary>{" "}→ ETA <span green>~50 min</span></span> -->
  </div>
 </div>
</section>
```
(Terminal line text is `$ bios design "a stable GLP-1R agonist" → ETA ~50 min` with single spaces; quotes are straight U+0022, arrow is U+2192 — verified by code point.)

Structure facts a builder needs:
- Flex-row children at ≥800: `[pre-group flex-1] [arrow] [loop-group flex-[2.1]]`; 8 arrows total = 2 (pre) + 1 (between) + 5 (loop). Canvas wrapper is the loop group's FIRST child (under content); content `div` is `z-10`, label `z-20`.
- DOM order (= reading order): h2 → p → mobile `ul` (display:none at ≥800) → flow (display:none <800) → terminal `p`. Both trees are always in the DOM (91 elements at every viewport), so `innerText`/screen readers only see the visible one.
- Measured rects @1440 (relative to section top): panel `x16 y299.1 1408×224`; flow row `x17 y300.1 1406×179.2`; pre cards `x41/190.7/340.4, w≈129.7, h59.2`; loop group `x486 y340.1 913×59.2` (= canvas rect); label `x502 y312.1 140×18`; sync svg `x503 y313.1 16×16` inside 18×18 span at `x502 y312.1`; terminal `p` `x17 y479.3 1406×42.9`. @1024: canvas `631.2×75.7` at `x351.8`; cards `≈85×75.7`. Card text wraps to two lines at ≤ 1200 px (e.g. "Target / definition"); at 1440 every label is one line.

#### Interaction states — measured, not assumed

The section has **exactly two dynamic behaviours**: (1) stage-card hover border, (2) the canvas animation gated by `data-animation-active`. Everything else is static (0 DOM mutations in 20 s of the section in view; no CSS animations/transitions running: `getAnimations({subtree:true})` empty; sync icon `transform:none`, `animation-name:none` at 4 samples over 2 s; terminal text stable; no typing/cursor).

**Stage card hover** (desktop flow only, mouse; the 9 `div.rounded-md.border`)
| Card | Rest | Hover (after settle) |
|---|---|---|
| 01–03 (pre-loop) | `border-top-color: rgba(201, 212, 228, 0.12)` (`--pl-border`), bg `rgb(5, 6, 8)` | `border-color: rgba(201, 212, 228, 0.18)` (`--pl-border-strong`) |
| 04–09 (in loop) | `border-color: rgba(0, 0, 0, 0)` (`border-transparent`), bg transparent | `border-color: rgba(201, 212, 228, 0.18)` — a border fades **in** on a card that had none |

- Transition: `transition-property: color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*` (Tailwind `transition-colors`), **150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`, delay 0 s** (sampled border alpha at 30/60/100/200 ms: pre card 0.133/0.16/0.176/0.18; loop card 0.03/0.125/0.165/0.18).
- Nothing else changes on hover: bg, text colors (numeral `rgb(222,222,56)` / `rgb(142,220,135)`, label `rgb(201,212,228)`), transform, shadow, opacity, cursor (`auto`). Not clickable, not focusable, no tooltip.
- `hover:border-[color:var(--pl-border-strong)]` beats `border-transparent` (Tailwind variant ordering) — port the class string as-is.
- Hovering the loop group, canvas, arrows, terminal line, heading or the ITERATIVE LOOP label: no computed-style change (verified). The canvas has `pointer-events-none` and no pointer listeners → **no pointer reactivity**.
- Focus / keyboard: no focusable elements; no key handlers. Touch: no tap behavior (mobile list rows have no hover/active styles; `transition-duration: 0s`).
- Mobile (<800): rows `li` never change on hover/tap.

**Loop group activity state** (`data-animation-active="true" | "false"`, mirrors nothing else on the page — nav has no scroll-spy/`aria-current`, no link targets `#pipeline`)
| State | Trigger | Effect |
|---|---|---|
| `false` (initial SSR + until first seen) | default; also when `IntersectionObserver` (threshold `0.2` of the loop group) reports < 20 % visible; when `document.hidden`; when `prefers-reduced-motion: reduce`; when `< 800px` (group is `display:none` → never intersects) | rAF loop **not running** (cancelled). Canvas shows one static paint (see "Cold-load vs frozen" below). |
| `true` | loop group ≥ 20 % visible (≈ 11.8 px of its 59 px @1440) **and** tab visible **and** reduced-motion off | rAF loop runs; particles spawn/move, dashes march, arrowhead circulates |
- Measured threshold: scrolling the group in from the bottom of a 900 px viewport, 12 px visible → `false`, 13 px → `true` (≈ 0.2 × 59.16 px). Flip latency ≤ ~1–3 frames typically, up to ~300 ms observed right after load. Scrolling it fully out (above or below) → `false` within one observer tick. Re-enter → `true` again (not one-shot; no `once`).
- State is not mirrored elsewhere. Activity flips do not clear the canvas: the last frame stays painted and **particle state persists** across active↔inactive (kept in a ref); the animation resumes from where it froze (`dt` re-baselined on resume, so no jump).
- Resize breakpoints (live sweep, viewport → canvas backing size): 1440 → 913×59 · 1200 → 750×76 · 1024 → 631×76 · 900 → 525×92 · 801/800 → 458×92 · **799 / 768 / 390 → 0×0** (`display:none`, `active=false`). Returning to ≥800 restores the canvas at the new size (ResizeObserver).

#### Animation / canvas / Lottie / SVG-motion analysis

**Only one animated thing: the loop-box canvas.** No Lottie, no CSS keyframes (`anims.json` empty, `custom-css.css` empty), no SVG motion, no card "active stage" cycling, no marching CSS border, no rotating icon, no typing terminal.

**What it draws** (into a `<canvas>` that exactly fills the loop group, `absolute inset-0 size-full`, CSS box 912.97×59.16 @1440; backing store = `clientWidth × clientHeight` of the *wrapper* (integers 913×59) × `min(devicePixelRatio, 2)`; `ctx.setTransform(dpr,0,0,dpr,0,0)` after every resize; verified backing 1826×118 @DPR2, 1262×152 @1024/DPR2). All coordinates below are in CSS px in that 913×59 space. Draw order each frame: `clearRect` → dashed rounded-rect border → 2 end dots → arrowhead → particles.

Constants:
`GREEN = "#8edc87"` (hard-coded in the canvas, = `rgb(142,220,135)`; does *not* follow `--pl-green` in light theme).
`inset = 0.625`, `lineWidth = 1.25`, corner `rad = min(5.375, (w−1.25)/2 − 0.5, (h−1.25)/2 − 0.5)` (= 5.375 at every real size).

```
geom(w,h):
  rad     = min(5.375, (w-1.25)/2 - .5, (h-1.25)/2 - .5)
  topLen  = max(0, w - 1.25 - 2*rad)            // straight top/bottom run     (901 @913×59)
  vertLen = max(0, h - 1.25 - 2*rad)            // straight left/right run     ( 47 @913×59)
  total   = 2*topLen + 2*vertLen + (π/2)*rad*4  // perimeter of the inset path (1929.77 @913×59)
  topFrac = total>0 ? topLen/total : 0.4        // fraction of perimeter that is the top run (0.46693 @913×59; .44222 @631×76; .41082 @458×92)

pointAt(t, w, h):   // t∈[0,1) walks the inset rounded-rect CLOCKWISE, starting at the START of the top straight (x=inset+rad, y=inset)
  R = w-inset; B = h-inset; arc=(π/2)*rad; d = ((t%1)+1)%1 * total
  top edge  (d ≤ topLen):        (inset+rad+d, inset)
  TR corner (next `arc`):        ang = -π/2 + d/arc*π/2 ; (R-rad+cos*rad, inset+rad+sin*rad)
  right edge (next vertLen):     (R, inset+rad+d)
  BR corner:                     ang = d/arc*π/2       ; (R-rad+cos*rad, B-rad+sin*rad)
  bottom edge (next topLen):     (R-rad-d, B)          // moving LEFT
  BL corner:                     ang = π/2 + d/arc*π/2 ; (inset+rad+cos*rad, B-rad+sin*rad)
  left edge (next vertLen):      (inset, B-rad-d)      // moving UP
  TL corner:                     ang = π + d/arc*π/2   ; (inset+rad+cos*rad, inset+rad+sin*rad)
```
Checks @913×59: `pointAt(0)=(6, 0.625)`, `pointAt(topFrac)=(907, 0.625)`.

**1. Dashed border.** `lineWidth=1.25; setLineDash([5,7]); lineDashOffset = -dashPhase; roundRect(inset, inset, w-2·inset, h-2·inset, rad)` (fallback when `ctx.roundRect` is missing: `moveTo/lineTo/arcTo` path with the same rect+radius); `strokeStyle = getComputedStyle(wrapperDiv).color` **read every frame** = the group's inline `color: color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))` = `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` ≈ `rgba(153, 219, 152, 0.429)`; then `stroke()`, `setLineDash([])`.
`dashPhase += 28·dt` px (measured slope −27.9996 px/s on `lineDashOffset`; verified by cross-correlating the bottom/top pixel rows 120 ms apart: dashes march **clockwise**, i.e. rightward on the top edge, leftward on the bottom edge). Period 12 px (5 on / 7 off) → 2.33 dash-cycles/s. Because the canvas is `overflow-hidden` and the path is inset 0.625, the stroke is fully visible; the CSS box behind it has `rounded-md` = 8 px radius while the canvas outline's outer radius is 6 px (5.375 + 0.625) — keep this mismatch, it is in the source.

**2. Two static "endpoint" dots** (always drawn, full alpha): `arc(pointAt(0), 2.2)` and `arc(pointAt(topFrac), 1.9)`, fill `GREEN` → at (6, 0.625) r 2.2 and (907, 0.625) r 1.9 @1440. These are the bright ticks at the top-left / top-right corners of the box.

**3. Arrowhead** (one, circulates the whole perimeter, clockwise): `p = (0.0035 · dashPhase) % 1` → 0.098 perimeter/s → **period 10.2 s**, ≈ 189 px/s @1440. `head = pointAt(p)`, `tail = pointAt(max(0, p − 0.012))`, `angle = atan2(head.y − tail.y, head.x − tail.x)`; `save(); translate(head); rotate(angle); globalAlpha = 0.8; fill triangle (0,0) (−6,−3) (−6,3) in GREEN; restore(); globalAlpha = 1`. At `dashPhase = 0` (never activated) it sits on the top-left dot pointing right (angle 0).

**4. Particles** (the small green dots and the white vertical "reject" ticks). Each particle: `{loopT, speed, x, y, r, alpha, state: "loop"|"reject", passed[6]}`.
- Spawner (only when `active && !reducedMotion && w>0 && h>0`): accumulator `acc += dt`; `while (acc ≥ 0.055) { acc -= 0.055; spawn }` → ~**18.2 particles/s**. Spawn: `loopT = random() · topFrac · 0.15` (i.e. somewhere on the first 15 % of the top run, x∈[6,141] @1440), `speed = 0.085 + 0.04·random()` perimeter/s (≈ 164–241 px/s @1440; one lap 8–11.8 s), `r = 1.1 + 0.7·random()`, `alpha = 0.7 + 0.3·random()`, `passed = [false×6]`, position `pointAt(loopT)`.
- Step (`dt = min((now − lastNow)/1000, 0.05)`; frame-rate independent, clamped): `prev = loopT; loopT += speed·dt; if (loopT ≥ 1) loopT −= 1; (x,y) = pointAt(loopT)`. While `loopT < topFrac`, for each of 6 **gates** `g = 0..5` at `s_g = (g + 0.5)/6 · topFrac` (x = 6 + (g+.5)/6·901 = 81.1, 231.3, 381.4, 531.6, 681.8, 832.0 @1440): the first time the particle crosses it (`!passed[g] && prev < s_g && loopT ≥ s_g`) set `passed[g]=true` and **reject** it with probability `1 − PASS[g]`, `PASS = [0.50, 0.62, 0.71, 0.74, 0.78, 0.84]` (cumulative survival ≈ 10.7 %; particles spawned past a gate skip it). Rejected particle → `state="reject"`, `(x,y) = pointAt(s_g)` with `y += (random() − 0.5)·6`; then each frame `alpha −= 1.8·dt` and it is removed when `alpha ≤ 0` (≈ 0.4–0.55 s fade).
- Survivors keep looping the whole perimeter indefinitely (they wrap at `loopT ≥ 1`; gates are never re-tested because `passed[]` is set).
- Cap: after each step `if (particles.length > 140) particles.splice(0, length − 140)` (oldest, i.e. longest-lived survivors, vanish abruptly with no fade).
- Draw: for each particle `globalAlpha = max(0, alpha)`; `loop` → filled circle `arc(x, y, r)` in GREEN; `reject` → `fillStyle = "rgba(255, 255, 255, 0.88)"; fillRect(x − 0.5, y − 8, 1, 16)` (1×16 white vertical tick centred on the top edge; the upper half is clipped by the canvas, so a ~8 px tick hangs down from the border). Reset `globalAlpha = 1` at the end.
- Measured (1440, DPR1, 22 s and 50 s runs, rAF median 16.7 ms): live green dots after activation ≈ 25 @4 s, 34 @8 s, 54 @12 s, 61 @16 s, 72 @20 s, 90 @28 s, 103 @40 s, 130 @48 s; max seen 135 (cap 140 includes fading ticks). White ticks visible at once: typically 4–10, max 17; observed tick x positions exactly the gate xs above (±0.5). Dot radii observed 1.105–1.798, alpha 0.70–0.999. Dot y stays on the border path (top/bottom/side), never inside the card area.

**Frame loop / lifecycle (effect deps `[active, reducedMotion]`)**
```
useEffect on mount / when active or reducedMotion changes:
  ctx = canvas.getContext("2d"); alive = true
  resize(): w=wrapper.clientWidth; h=wrapper.clientHeight; s=min(devicePixelRatio||1, 2)
            if (w,h,s changed) { canvas.width=w*s; canvas.height=h*s; ctx.setTransform(s,0,0,s,0,0); draw(w,h) }
  resize()                                   // paints immediately
  if (reducedMotion) { seedStaticField(); draw(); }             // no rAF
  else if (active)   { lastNow = performance.now(); raf(frame) }
  else               { draw() }              // single static paint (already done by resize)
  ResizeObserver(wrapper) -> resize()
  cleanup: alive=false; cancelAnimationFrame; disconnect ResizeObserver
frame(now): if(!alive) return; update as above (only when active && !RM); draw(); raf(frame)
```
- `draw()` early-outs its drawing when `w==0 || h==0` (the `<800px` case): the canvas gets 0×0 and stays blank; no rAF ever starts because `active` is false.
- Off-screen / hidden tab: `active=false` → effect cleanup cancels rAF (zero cost); resumes on return (`lastNow` re-baselined).
- **Cold-load vs frozen state:** before the section is ever active the canvas shows only: dashed border, the two end dots, and the arrowhead sitting at the top-left pointing right — **no particles, no white ticks**. The extraction screenshots (`shot-*-r0.png`) show ticks/dots because the animation had run during the scroll pass and froze when the section left view; a fresh load looks emptier until scrolled in.
- **`prefers-reduced-motion: reduce`** (measured): `data-animation-active` stays `false`; two paints only (border + dots + arrow at start, then the seeded static field); no rAF. Static seed = 48 particles: for `r = 0..47`, `n = r/48 · 0.98`; with probability 0.16 a **reject tick** at a random gate `(floor(6·random)+0.5)/6·topFrac` with `y += (random−.5)·6`, `alpha = 0.35 + 0.55·random`; otherwise a **green dot** at `pointAt(n)`, `r = 1.4`, `alpha = 0.5 + 0.35·random` (observed 41 dots + 7 ticks). Positions are stored once at mount size and are *not* recomputed on resize in the source (stale after a resize in RM); the clone may recompute from `loopT` on resize (harmless improvement).
- DPR: backing store scales by `min(dpr, 2)`; strokes/dots are drawn in CSS px through the transform.
- Hydration: `useAnimationActivity` returns `reducedMotion=false` during SSR/first render and the real value after mount (source uses a `useSyncExternalStore` gate). SSR HTML has `data-animation-active="false"` and a `<canvas>` with no width/height attributes.
- `useAnimationActivity(ref, {amount: 0.2})` internals (port natively, no framer-motion in clone): `inView` = `IntersectionObserver({threshold: 0.2})` on the loop group, toggling both ways; `pageVisible` = `!document.hidden` via `visibilitychange`; `reducedMotion` = `matchMedia("(prefers-reduced-motion)")` (reduce); `active = inView && pageVisible && !reducedMotion`. The canvas component *additionally* reads reduced-motion itself (`useReducedMotion`) to choose the static seed.

Reference frames for visual comparison (DPR 2 crops of the loop box + label): `docs/qa/assets/pipeline/loop-1440-dpr2-t{2,9,30}s.png`, `loop-1440-dpr2-reduced-t1.5s.png`, `loop-1024-dpr2-t6s.png` (randomised; do not expect pixel-identical particles, compare density/positions/colors).

#### Content (verbatim)

DOM order. No links (`href`), no images/alt text, no `title`/tooltips, no `aria-label` in this unit.

- `h2`: `From prompt to vial, one pipeline`
- `p` (subtitle): `Nine stages, learning from every run.`
- Stages (identical text appears in BOTH the mobile `ul` and the desktop flow; numeral = separate `<span>`, label = separate `<span>`):

| # | Label | Phase (numeral color) |
|---|---|---|
| `01` | `Target definition` | pre-loop (`--pl-yellow` `#dede38`) |
| `02` | `Data retrieval` | pre-loop (yellow) |
| `03` | `Annotation` | pre-loop (yellow) |
| `04` | `Binder generation` | in loop (`--pl-green` `#8edc87`) |
| `05` | `Scoring & filtering` (source `&amp;`) | in loop (green) |
| `06` | `Validation` | in loop (green) |
| `07` | `Candidate selection` | in loop (green) |
| `08` | `Wet-lab synthesis` | in loop (green) |
| `09` | `Feedback loop` | in loop (green) |

- Arrows: `→` (U+2192) ×8 in the desktop flow only, `aria-hidden="true"` (none in the mobile list).
- Loop label (desktop flow only): DOM text `iterative loop` (lowercase); rendered `ITERATIVE LOOP` via `uppercase`. Preceded by the sync icon (no text).
- Terminal line: `$ bios design "a stable GLP-1R agonist" → ETA ~50 min` — spans: `$` (green) · ` bios design "a stable GLP-1R agonist"` (inherits muted) · ` → ETA ` (secondary) · `~50 min` (green highlight).
- Hidden/alternate states: none (no collapsed panels, tabs, carousels). Text present only in the *non-visible* tree at each width = the other copy of the nine stage rows (list at ≥800; flow + label + arrows at <800).

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| inline SVG `svgs/0.svg` (sync / circular-arrows icon; `viewBox="0 0 16 16"`, two `stroke="currentColor"` `stroke-width="1.35"` round-cap/round-join paths, `class="size-4"`) | `iterative loop` label, inside an 18×18 `span.pipeline-loop-icon` | **Covered by the existing `SyncIcon` in `clone/src/components/icons.tsx`** (path data, stroke width, caps, viewBox, default `size-4` verified identical). Render `<SyncIcon />` inside the 18×18 flex-centred span; color inherits the label's `text-[var(--pl-green)]` (`rgb(142,220,135)`) | svg 16×16 centred in 18×18 (`x502 y312.1`) | n/a |
| `<canvas data-animation-canvas="pipeline">` | loop group background/overlay | generated at runtime (no file) | 913×59 CSS px @1440 (631×76 @1024) | n/a |
| Fonts | Red Hat Mono (`font-mono`: numerals, label, terminal, arrows), Geist (`font-sans`: subtitle, labels), twkEverett→`font-heading` (h2) | already in the clone | — | — |
| `docs/qa/assets/pipeline/loop-*.png` (5 files) | **reference only** — visual comparison frames of the canvas states | created by this agent (not for `clone/public`) | DPR 2 crops of the loop box + label (~1.3–1.9k px wide) | — |

No downloads needed for `clone/public/`; no raster/vector images in this unit.

#### Suggested file/component breakdown

```
clone/src/components/sections/pipeline/
  index.ts                     // export { Pipeline }
  Pipeline.tsx                 // SERVER: <section id="pipeline">, h2, subtitle, panel, MobileStageList, DesktopStageFlow, TerminalLine
  content.ts                   // TITLE, SUBTITLE, STAGES[{n,label,phase}], TERMINAL parts
  StageCard.tsx                // SERVER: div card (phase → border/bg/numeral color)
  StageArrow.tsx               // SERVER: <span aria-hidden>→</span>
  MobileStageList.tsx          // SERVER: <ul> rows (rows 04-09 get -mx-3 phone:-mx-4 tint)
  DesktopStageFlow.tsx         // SERVER: pre group + arrow + <IterativeLoopGroup>{loop cards+arrows}</IterativeLoopGroup>
  IterativeLoopGroup.tsx       // "use client"  <-- client boundary starts here (ref + useAnimationActivity + data-animation-active + label + children)
  LoopCirculationCanvas.tsx    // "use client"  canvas + rAF + ResizeObserver
  loop-geometry.ts             // pure: geom(w,h), pointAt(t,w,h) (unit-test with the checks above)
  loop-simulation.ts           // pure-ish: spawn(), step(dt), seedStatic(), PASS, constants (unit-testable; inject rng)
clone/src/lib/use-animation-activity.ts   // shared hook ("use client"), shared with vision / legibility / more-tools / footer
```
- Client boundary sits exactly at `IterativeLoopGroup`; the nine cards and arrows stay server-rendered and enter the client component as `children` (matches the source's RSC structure). Everything else is a server component; no state anywhere except the hook and the canvas refs.
- Keep both DOM trees (mobile `ul`, desktop flow) exactly as the source (`tablet:hidden` / `hidden … tablet:flex`); render both from the same `STAGES` array. One-DOM responsive alternatives will not reproduce the two-layout structure (rows with full-bleed tint vs flex cards).
- Provide `--pl-*` tokens (see flags) and add `text-headline-1`, `text-headline-1-lg`, `text-body`, `text-label-mono` type utilities per the Typography fragment.
- Testing: jsdom has no canvas; test `loop-geometry.ts` (values above), `loop-simulation.ts` with a seeded rng (spawn interval 0.055 s, gate crossing, cap 140, reject fade 1.8/s), and the hook with a mocked `IntersectionObserver`. Do not snapshot canvas pixels.

### Flags for merge

1. **Canvas draws the dashed border (critical for Layout/Colors).** The loop group has no CSS border; do not give it `border-dashed`. The outline color = the group's inline `color` (`color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))`, computed `color(srgb .599478 .856967 .596586 / .42902)`) read by JS each frame — the inline `style` must stay on the group `div`. The group's own CSS: `bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]` (computed `color(srgb .0464706 .0654902 .0562745)`), `rounded-md` (8 px).
2. **RECON.md corrections:** section is not "short/connective"; it is 703 px with a canvas animation, two DOM trees and a `tablet:` (800 px) switch; there are 8 arrows as text glyphs, and one arrow sits between card 03 and the loop group outside both groups.
3. **Clone `globals.css` lacks the section's tokens and custom type utilities** (grep of `clone/src/app/globals.css` found no `--pl-*`, `text-headline-1(-lg)`, `text-body`, `text-label-mono`). Dark-theme `--pl-*` values (from `docs/qa/styles.json`): `--pl-fg #c9d4e4`, `--pl-fg-secondary #939aa6`, `--pl-fg-muted #939aa6`, `--pl-fg-arrow #939aa6b3`, `--pl-border #c9d4e41f` (= `rgba(201,212,228,.12)`), `--pl-border-strong #c9d4e42e` (= `.18`), `--pl-bg #050608`, `--pl-raised #1a1c20`, `--pl-green #8edc87`, `--pl-yellow #dede38` (`--pl-yellow` has no light override). The source also defines `[data-theme=light]` overrides (`--pl-fg #0a0a0a`, `--pl-fg-secondary #3d3d3d`, `--pl-fg-muted #757575`, `--pl-fg-arrow #757575b3`, `--pl-border #0000001a`, `--pl-border-strong #00000029`, `--pl-bg #fff`, `--pl-raised #fdfdfd`, `--pl-green #72d45a`) — only relevant if the clone ever ships a light theme; the canvas green `#8edc87` is hard-coded and would not follow it.
4. **Shared hook:** `useAnimationActivity` must accept `{ amount }` (pipeline uses `0.2`) and return `{ inView, pageVisible, reducedMotion, active }` (same file the vision/legibility/more-tools specs propose). The `IntersectionObserver` is bidirectional (no `once`).
5. **Reference screenshots vs cold load:** `docs/qa/sections/pipeline/shot-*-r0.png` show particles/ticks frozen from the scroll pass; a fresh load shows border + 2 end dots + arrowhead only until the section is first ≥20 % visible.
6. **Font-size cross-check** (Typography agent owns it): h2 40/44 px `-0.8px` weight 300 @1440; subtitle 14/23.1 px; numerals 11 px mono (`tablet:text-[11px]`), card labels 12 px (`tablet:text-xs`); label + terminal 11 px mono `letter-spacing 1.54px`, terminal line-height 17.875 px. Mobile list: numeral `text-xs` (12 px), label `text-sm` (14 px).
7. **Unverified / not measured:** (a) exact IntersectionObserver flip latency (observed 1–3 frames up to ~300 ms depending on load); (b) behavior under Safari/Firefox (canvas `color(srgb …)` strokeStyle parsed fine in Chromium; if another engine rejects it, fall back to `rgba(153,219,152,0.429)`); (c) the long-run eviction cliff after ~60 s of continuous activity (cap 140) was inferred from code + 50 s trace reaching 135 dots, not watched to eviction.
8. Stage cards are intentionally **not** interactive; do not add `role="button"`, `tabIndex`, cursor-pointer or click handlers, and do not add an "active stage" highlight — the source has none.

---

## Screenshot Reference
`docs/qa/sections/pipeline/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
