## Components — Pipeline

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

### Component inventory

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

### shadcn / Radix detection

None. No `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=` or `tabindex` anywhere in the section. The only ARIA is `aria-hidden="true"` on: the 8 arrow spans, the canvas wrapper `div`, and the sync `svg`. The clone should use plain elements — no `Button`, `Card`, `Tabs`, `Accordion` etc. (cards are static `div`s; the mobile list is a plain `ul`).

### DOM structure (verbatim)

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

### Interaction states — measured, not assumed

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

### Animation / canvas / Lottie / SVG-motion analysis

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

### Content (verbatim)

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

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| inline SVG `svgs/0.svg` (sync / circular-arrows icon; `viewBox="0 0 16 16"`, two `stroke="currentColor"` `stroke-width="1.35"` round-cap/round-join paths, `class="size-4"`) | `iterative loop` label, inside an 18×18 `span.pipeline-loop-icon` | **Covered by the existing `SyncIcon` in `clone/src/components/icons.tsx`** (path data, stroke width, caps, viewBox, default `size-4` verified identical). Render `<SyncIcon />` inside the 18×18 flex-centred span; color inherits the label's `text-[var(--pl-green)]` (`rgb(142,220,135)`) | svg 16×16 centred in 18×18 (`x502 y312.1`) | n/a |
| `<canvas data-animation-canvas="pipeline">` | loop group background/overlay | generated at runtime (no file) | 913×59 CSS px @1440 (631×76 @1024) | n/a |
| Fonts | Red Hat Mono (`font-mono`: numerals, label, terminal, arrows), Geist (`font-sans`: subtitle, labels), twkEverett→`font-heading` (h2) | already in the clone | — | — |
| `docs/qa/assets/pipeline/loop-*.png` (5 files) | **reference only** — visual comparison frames of the canvas states | created by this agent (not for `clone/public`) | DPR 2 crops of the loop box + label (~1.3–1.9k px wide) | — |

No downloads needed for `clone/public/`; no raster/vector images in this unit.

### Suggested file/component breakdown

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

## Flags for merge

1. **Canvas draws the dashed border (critical for Layout/Colors).** The loop group has no CSS border; do not give it `border-dashed`. The outline color = the group's inline `color` (`color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))`, computed `color(srgb .599478 .856967 .596586 / .42902)`) read by JS each frame — the inline `style` must stay on the group `div`. The group's own CSS: `bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]` (computed `color(srgb .0464706 .0654902 .0562745)`), `rounded-md` (8 px).
2. **RECON.md corrections:** section is not "short/connective"; it is 703 px with a canvas animation, two DOM trees and a `tablet:` (800 px) switch; there are 8 arrows as text glyphs, and one arrow sits between card 03 and the loop group outside both groups.
3. **Clone `globals.css` lacks the section's tokens and custom type utilities** (grep of `clone/src/app/globals.css` found no `--pl-*`, `text-headline-1(-lg)`, `text-body`, `text-label-mono`). Dark-theme `--pl-*` values (from `docs/qa/styles.json`): `--pl-fg #c9d4e4`, `--pl-fg-secondary #939aa6`, `--pl-fg-muted #939aa6`, `--pl-fg-arrow #939aa6b3`, `--pl-border #c9d4e41f` (= `rgba(201,212,228,.12)`), `--pl-border-strong #c9d4e42e` (= `.18`), `--pl-bg #050608`, `--pl-raised #1a1c20`, `--pl-green #8edc87`, `--pl-yellow #dede38` (`--pl-yellow` has no light override). The source also defines `[data-theme=light]` overrides (`--pl-fg #0a0a0a`, `--pl-fg-secondary #3d3d3d`, `--pl-fg-muted #757575`, `--pl-fg-arrow #757575b3`, `--pl-border #0000001a`, `--pl-border-strong #00000029`, `--pl-bg #fff`, `--pl-raised #fdfdfd`, `--pl-green #72d45a`) — only relevant if the clone ever ships a light theme; the canvas green `#8edc87` is hard-coded and would not follow it.
4. **Shared hook:** `useAnimationActivity` must accept `{ amount }` (pipeline uses `0.2`) and return `{ inView, pageVisible, reducedMotion, active }` (same file the vision/legibility/more-tools specs propose). The `IntersectionObserver` is bidirectional (no `once`).
5. **Reference screenshots vs cold load:** `docs/qa/sections/pipeline/shot-*-r0.png` show particles/ticks frozen from the scroll pass; a fresh load shows border + 2 end dots + arrowhead only until the section is first ≥20 % visible.
6. **Font-size cross-check** (Typography agent owns it): h2 40/44 px `-0.8px` weight 300 @1440; subtitle 14/23.1 px; numerals 11 px mono (`tablet:text-[11px]`), card labels 12 px (`tablet:text-xs`); label + terminal 11 px mono `letter-spacing 1.54px`, terminal line-height 17.875 px. Mobile list: numeral `text-xs` (12 px), label `text-sm` (14 px).
7. **Unverified / not measured:** (a) exact IntersectionObserver flip latency (observed 1–3 frames up to ~300 ms depending on load); (b) behavior under Safari/Firefox (canvas `color(srgb …)` strokeStyle parsed fine in Chromium; if another engine rejects it, fall back to `rgba(153,219,152,0.429)`); (c) the long-run eviction cliff after ~60 s of continuous activity (cap 140) was inferred from code + 50 s trace reaching 135 dots, not watched to eviction.
8. Stage cards are intentionally **not** interactive; do not add `role="button"`, `tabIndex`, cursor-pointer or click handlers, and do not add an "active stage" highlight — the source has none.
