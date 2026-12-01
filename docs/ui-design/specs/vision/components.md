## Components — Vision

> Unit `vision`: `main > *:nth-child(3)`, "The vision: from a design on screen to a vial in your hand." — `<section>` with NO `id` and NO `aria-label`
> (not linked from the nav). Root height 848 / 848 / 788.2 / 890.5 px @ 1440 / 1024 / 768 / 390.
> Geometry, type and color live in the sibling fragments; this file owns component boundaries, behavior, motion and content.
>
> **How this was established** (so a builder knows what is measured vs. read):
> - The **source code** for this section was located in the site's own JS chunks (`_next/static/chunks/94bf4344c74907c3.js`, module `17441`; Lottie JSON data in `0199cf37cff15407.js`, modules `92167` / `88767` / `13155`; lottie runtime in `e1ab73f9273623e2.js`). Constants below (IO options, scramble timings, colors) are read from that source **and** confirmed live with isolated Playwright runs (scripts in the scratchpad `vision-components/`).
> - The three Lottie JSON files were extracted to `docs/qa/assets/vision/` and **verified numerically** against the live SVG: 91 live samples (100 ms apart, 9 s) per animation, each matched to the extracted JSON rendered by `lottie-web` 5.13.0 (both the full and the `lottie_light` build). Element counts match exactly (18 / 13 / 19 SVG nodes), RMS attribute residual <= 0.016 (float rounding), frame rate 59.999 fps, period 4.000 s.

### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **Vision** (`<section>` + `<h2>` + `<ol>`) | Section shell | Plain elements; server component. Source class strings port verbatim (see DOM). | none (static `HEADING`, `STEPS` in `content.ts`) | No |
| **VisionRow** (`<li>`, ×3) | Repeated list row = number + title + body + figure. ONE component, data array. | Plain `<li>`; server component (or inline `.map` in `Vision.tsx`). | `{ index: "01"\|"02"\|"03", title, body, variant: "fold"\|"chain"\|"body" }` | No |
| **ScrambleNumber** (the "01/02/03") | Custom text-scramble reveal ("decode" effect), fires once when scrolled into view. `aria-hidden`. | Custom hook + span pair (see Interaction §1). **No** shadcn/Radix primitive. | `text: string`, `className`, `startDelay: number` (= `90 * rowIndex` ms) | **Yes** (rAF, IntersectionObserver, `matchMedia`) |
| **VisionFigure** (the 84/72 px animated graphic, ×3) | `lottie-web` SVG-renderer Lottie animation in a fixed square tile; play/pause driven by visibility. | Custom `"use client"` component wrapping `lottie-web` (`lottie_light` build), see Animation §. | `variant: "fold"\|"chain"\|"body"` (selects JSON), `label: string` (row title → `aria-label`) | **Yes** |
| **useAnimationActivity** (hook) | Shared "is this animated thing active?" hook: `active = inView && pageVisible && !reducedMotion`. The source uses the **same** hook in the pipeline and footer-CTA units too. | Native `IntersectionObserver` + `visibilitychange` + `matchMedia('(prefers-reduced-motion: reduce)')`. Put in `clone/src/lib/use-animation-activity.ts` so other units reuse it. | `(ref, { amount?: number, margin?: string, initial?: boolean })` -> `{ inView, pageVisible, reducedMotion, active }` | **Yes** (hook) |

No links, buttons, inputs, tabs, tooltips, popovers or modals exist in this section. **Rows are not interactive** (see Interaction §3).

### shadcn / Radix detection

None. Searched the section DOM and the section's source for `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role=*`: **zero** matches (no `role` attribute anywhere in the section; the only `aria-*`/`data-*` attributes are `aria-hidden="true"` on the three number spans, `aria-label="<title>"` on the three Lottie host divs, and `data-animation-active` on the three Lottie wrapper divs). The clone should use **plain elements**. Do not reach for `Accordion`/`Tabs`/`Card`.

Animation stack actually used by the source (corrects `docs/RECON.md`): **`lottie-web` 5.13.0** (via a `lottie-react`-style wrapper with `renderer:"svg"`) for the three figures, plus **framer-motion/motion primitives** (`useInView`-equivalent, `useReducedMotion`) bundled inside `useAnimationActivity`. These figures are the **only** Lottie consumer in the whole bundle (`animationData` appears in exactly one app module, `17441`); hero and footer-CTA motion is SMIL/canvas, not Lottie.

### DOM structure (verbatim)

Class strings are authoritative Tailwind v4 (the clone defines the same `tablet:` / `phone:` variants — port as-is). Computed px @1440 underneath as cross-check. `data-wc-path` attributes in `dom.html` are extraction artifacts — do not emit them.

```html
<section class="py-16 phone:py-20 tablet:py-45 px-3 tablet:px-8 lg:px-4 ">         <!-- no id, no aria-label -->
  <div class="mx-auto w-full max-w-[1440px]">
    <h2 class="max-w-none text-balance text-headline-1 font-light text-[var(--dl-fg)] tablet:max-w-4xl tablet:text-headline-1-lg">The vision: from a design on screen to a vial in your hand.</h2>
    <ol class="mt-8 border-t border-[var(--dl-border)] tablet:mt-12">
      <!-- ×3, identical structure -->
      <li class="grid grid-cols-[2.5rem_1fr] gap-x-4 gap-y-4 border-b border-[var(--dl-border)] py-4 tablet:grid-cols-[2.5rem_1fr_auto] tablet:items-start tablet:gap-x-6 tablet:gap-y-0">
        <!-- (1) number: ScrambleNumber output -->
        <span class="relative inline-block shrink-0 whitespace-nowrap row-start-1 font-mono text-body tabular-nums text-[var(--dl-fg-muted)]" aria-hidden="true">
          <span class="invisible block select-none whitespace-nowrap">01</span>                 <!-- width sizer: always the REAL text -->
          <span class="absolute left-0 top-0 whitespace-nowrap">                                <!-- visible overlay: one inline-block span per char -->
            <span class="inline-block">0</span><span class="inline-block">1</span>
          </span>
        </span>
        <!-- (2) text -->
        <div class="row-start-1 flex min-w-0 flex-col gap-2">
          <h3 class="text-headline-3 font-light text-[var(--dl-fg)]">Design</h3>
          <p class="max-w-none text-body text-[var(--dl-fg-secondary)] tablet:max-w-xl">Model a target, design a binder, and watch it fold on screen.</p>
        </div>
        <!-- (3) figure wrapper -->
        <div class="col-span-2 tablet:col-span-1 tablet:col-start-3 tablet:row-start-1 tablet:justify-self-end">
          <div class="aspect-square w-full max-w-[72px] shrink-0 overflow-hidden rounded-md bg-[var(--dl-bg)] tablet:max-w-[84px]">   <!-- VisionFigure "tile" -->
            <div data-animation-active="false" class="size-full">                                   <!-- wrapper owned by VisionFigure; attr is "true"/"false" -->
              <div aria-label="Design" class="size-full">                                           <!-- lottie host; label = row title; NO role -->
                <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 208 208" width="208" height="208" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;transform:translate3d(0px,0px,0px);content-visibility:visible">…lottie-web output…</svg>
              </div>
            </div>
          </div>
        </div>
      </li>
      <!-- row 2: "02" / Build / …   row 3: "03" / Treat / … -->
    </ol>
  </div>
</section>
```

Facts about the structure:
- **Tag semantics:** `<section>` > `<h2>` + `<ol>` > `<li>` > `<h3>` + `<p>`. `<ol>` has computed `list-style-type: none` (Tailwind preflight) — no visible markers; the visible "01/02/03" are separate `aria-hidden` decorative spans (not `<li>` markers, not a CSS counter).
- **Focus order:** none. `a, button, input, select, textarea, [tabindex], [contenteditable]` count inside the section = **0**. Keyboard/Tab passes straight through.
- **Accessibility tree** (Playwright `ariaSnapshot`): `heading[2]`, `list` > 3 × `listitem` { `heading[3]`, `paragraph`, `img` }. The `img` is Chrome's mapping of the bare `<svg>`; the `aria-label` sits on its **parent generic div** so it does not give the `img` an accessible name (source quirk — replicate as-is, it costs nothing).
- **No hrefs, no `target`/`rel`, no alt text, no `title` tooltips, no `<script>`/JSON-LD in this section.**
- **SSR shape:** the source loads the Lottie via `next/dynamic(..., { ssr: false })` with no `loading` fallback, so the server HTML has the empty `div[data-animation-active="false"] > …` (the `svg` appears after hydration). The tile is a fixed `aspect-square` box, so there is **no layout shift**. The clone should mirror that: reserve the square in server markup, mount lottie in `useEffect`.
- **Number spans:** `<span class="invisible block …">01</span>` (sizer) keeps the box at the true text width (the outer span is also stretched to the 2.5rem = 40 px grid column: rect 40 × 23.1 @ >=800 px); the `absolute left-0 top-0` overlay is what visibly changes during the scramble. `textContent` of the outer span is therefore `"0101"` (both spans) — do not "fix" this.
- **Computed cross-checks @1440** (path -> value): `r0.0.0` h2 40px / 44px / -0.8px / 300, `text-wrap: balance`, box 896 × 88 · `r0.0.1` ol margin-top 48px, `border-top: 1px solid rgba(201,212,228,0.08)` · `r0.0.1.0` li grid `40px 1236px 84px`, column-gap 24px, padding 16px 0, `border-bottom: 1px solid rgba(201,212,228,0.08)`, height 117 · number: Red Hat Mono 14px/23.1px, `rgb(147,154,166)`, tabular-nums · h3 18px/24.3px/300, `rgb(201,212,228)` · p 14px/23.1px Geist, `rgb(147,154,166)`, max-w 576px · tile `r0.0.1.0.2.0`: 84 × 84, `background-color: rgb(5,6,8)`, `border-radius: 8px`, `overflow: hidden`, `aspect-ratio: 1/1`. (Custom utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body` and vars `--dl-fg` #c9d4e4, `--dl-fg-secondary` / `--dl-fg-muted` #939aa6, `--dl-border` #c9d4e414 (= rgba(201,212,228,0.08)), `--dl-bg` #050608 are **not defined in `clone/src/app/globals.css` yet** — see Flags.)

**Responsive layout of a row (this is what makes the root 890.5 px tall at 390):**

| Viewport | Layout mode | Row grid | Figure | Row height | Root height |
|---|---|---|---|---|---|
| 1440 / 1024 (>= 800 `tablet:`) | 3 columns `2.5rem 1fr auto`, `items-start`, `gap-x-6 gap-y-0` | figure in col 3, row 1, `justify-self-end` | 84 × 84, right-aligned (1440: x=1340; 1024: x=924) | 117 = 16 + **84** + 16 + 1 (figure is taller than the 55.4 px text, so it drives the height) | 848 = 180 + 88 (h2) + 48 + 352 (ol) + 180 |
| 768 (`phone:` < 800) | 2 columns `2.5rem 1fr`, `gap-x-4 gap-y-4` | figure `col-span-2`, auto-placed in **row 2**, left-aligned under the number column | **72 × 72**, x=12 | 176.4 = 16 + 55.4 + **16 + 72** + 16 + 1 | 788.2 = 80 + 66 + 32 + 530.2 + 80 |
| 390 (`phone:`) | same as 768 but body text wraps to 2 lines (310 px column) | same | 72 × 72, x=12 | 199.5 = 16 + **78.5** + 16 + 72 + 16 + 1 | 890.5 = 80 + 99 (3-line h2 @30/33px) + 32 + 599.5 + 80 |

So the 390 growth (890.5 vs 788.2 at 768) is: the 3-line heading (+33 px) plus 2-line body copy (+23.1 px per row x 3 rows). The growth vs 1440 (848) comes from the figure dropping **below** the text in every row: row content height goes from one 84 px band to 166.5 px (78.5 text + 16 gap + 72 figure), i.e. row height 117 -> 199.5 (+82.5 px per row), partly offset by smaller section padding (180 -> 80 px top/bottom) and smaller type. The graphic never hides and never changes DOM order; only grid placement and size (84 -> 72 px) change at the 800 px breakpoint (768 is on the **mobile** side).

### Interaction states — measured, not assumed

**Rows / headings / text / tile: no interaction states.** Measured with Playwright (1440 px, hover + click): `getComputedStyle` diff of `li`, `h3`, `p`, number span, tile and lottie host at rest vs. pointer over the row vs. pointer over the figure = **no change** (`hover.json` is `[]`; `cursor: auto` everywhere; `filter/transform/opacity/box-shadow` unchanged). CDP `DOMDebugger.getEventListeners` on section, `ol`, `li`, tile, lottie host and `svg`: **zero listeners**. Click on row and figure: URL/hash unchanged. Not focusable (0 focusables). **No reveal-on-scroll** for heading/rows/figures: on a fresh load at `scrollY=0` (section 1300 px below the fold) `li` and `h2` computed `opacity: 1`, `transform: none`, no inline `style` on any of them (only the three Lottie `svg` roots have inline style). The section is fully painted, un-dimmed, before it is ever scrolled into view. Mobile (390/768/1024) behaves identically.

There are exactly **two** dynamic behaviors, both self-triggered by visibility:

**1. ScrambleNumber ("01" / "02" / "03") — one-shot text-scramble reveal**
- **Idle / initial state:** shows the real text (`01`, `02`, `03`), fully visible from first paint (no blank/hidden state).
- **Trigger:** `IntersectionObserver` on the outer number span, options `{ threshold: 0.4, rootMargin: "0px 0px -6% 0px" }` (confirmed by wrapping `IntersectionObserver` live: options logged verbatim; `rootBounds.bottom` = 846 at a 900 px viewport, 794 @ 390x844 -> bottom margin is 6% of the viewport height). It fires when >= 40% of the ~40 × 23 px span is inside the viewport minus the bottom 6%: observed at span `top` ≈ 831–834 px (viewport 900). Fires **once per page load per row**, then `disconnect()`s. Scrolling away/back or hovering does **not** replay (`replayOnHover` is off; `playOnActive` off; `playOnMount` off). Each row has its own observer, so rows fire independently as they enter.
- **Start delay:** `startDelay = 90 × rowIndex` ms after the IO callback (row 1: 0, row 2: 90, row 3: 180). During the delay the text is still the real digits. Measured on the live page: row "02" first random frame ≈ 100 ms after the IO callback; row "03" ≈ 200 ms.
- **Scramble phase (rAF-driven, re-randomised every frame ≈ 16.7 ms):** every character not yet "locked" is replaced with a random character from this alphabet (source constant, in order): `A–Z`, `a–z`, `0–9`, then `! @ # $ % & * - _ = + < > ? / | \ ~ ░ ▒ ▓`. Character `j` locks (becomes its real digit and stays) at `lockAt[j] = 120 + j × (38 + ⌊34·r1⌋) + ⌊90·r2⌋` ms after the scramble starts (`r1, r2` fresh `Math.random()` per char per run) -> char 0 locks at 120–209 ms, char 1 at 158–280 ms. A space would lock immediately (n/a here). The effect is over when all chars are locked (≈ 0.12–0.28 s of visible scrambling). Measured live: row "02": random frames 115 ms -> `0$` (char 0 locked) at 264 ms -> final `02` at 332 ms in the same recording (≈ 217 ms of scrambling); row "03": 214 ms -> final `03` at 397 ms (≈ 183 ms). The two lock windows overlap (char 0: 120–209 ms, char 1: 158–280 ms), so either digit may lock first; the clone just uses the same formula.
- **No width jitter:** monospace (Red Hat Mono 14 px) + invisible real-text sizer means the box never resizes (measured 40 × 23.1 constant).
- **Reduced motion (`prefers-reduced-motion: reduce`):** the hook returns immediately, sets the real text, and **never creates the observer** -> digits static.
- **Easing / duration:** none (discrete character swaps, no CSS transition). Nothing else on the number animates (color stays `rgb(147,154,166)`).
- Not mirrored anywhere else on the page.

**2. VisionFigure (Lottie) — visibility-gated autoplay loop**
| State | `data-animation-active` | What the user sees | How it is entered |
|---|---|---|---|
| **Paused at start** | `"false"` | Static frame 0 pose (see Animation §, "Frame 0"). Present at SSR/hydration and for every figure that has never been in view. | Initial. |
| **Playing** | `"true"` | Continuous seamless loop, **4.000 s** (240 frames at 60 fps), infinite. | The tile's wrapper (`div[data-animation-active]`) is intersecting the viewport (`IntersectionObserver`, `amount` = default "some" -> `threshold: 0`, **no `rootMargin`**: i.e. any single pixel of the 84/72 px tile) **and** `document.hidden === false` **and** not reduced motion. |
| **Paused mid-loop** | `"false"` | Frozen exactly where it was. | Tile leaves the viewport, or the tab becomes hidden (`visibilitychange`). |
| **Reduced motion** | stays `"false"` | Static frame 0 forever; `loop:false`, `autoplay:false`, never `play()`ed. | `prefers-reduced-motion: reduce` (checked after hydration to avoid an SSR mismatch). |

Measured live (1440x900, section scrolled in, then out, then in): flags `true,true,true` in view -> `false,false,false` ~1.2 s after scrolling to `scrollY=0` -> back `true` within one frame batch of returning. Animation frames recovered from live SVG samples: while in view frame advanced **6.00 frames per 100 ms** (59.999 fps fit, period 4.000 s, 2.0 wraps in 8.94 s); while scrolled away the frame stayed **91** in both samples 0.7 s apart (frozen); on return it **resumed at frame 91** (not restarted). All three figures ran in lock-step (same frame at every sample) because they entered view together; **each figure has its own independent play state**, so a figure that enters view later starts at frame 0 at that moment (phase offset between rows is normal when scrolling in slowly). Under emulated `prefers-reduced-motion: reduce` every sample (108 over 11 s, in view) matched frame 0 exactly and `data-animation-active` stayed `"false"`.

No hover / focus / keyboard / click / pointer reaction exists on the figure (see top of this section). No timers other than lottie's own rAF loop and the scramble's rAF loop. Nothing is mirrored elsewhere (no scroll-spy, no URL/hash).

### Animation / canvas / Lottie / SVG-motion analysis

**What it is:** three **Lottie (Bodymovin v5.7.0) JSON animations**, each 208 × 208 units, 240 frames @ 60 fps = **4.000 s** loop, `assets: []` (no embedded images), `ip=0`, `op=240`, `w=h=208`, drawn by **lottie-web 5.13.0 `renderer:"svg"`** into three `<svg viewBox="0 0 208 208">` (no canvas). All strokes: 2 units, `round` cap and join, no fills. There is **no `.json` network request** (data is bundled in the JS chunk); the clone should bundle the JSON too (import it, ~4 KB each).

**Playback options (source, `useLottie`-style wrapper):** `renderer:"svg"` (default `rendererSettings`: `preserveAspectRatio: "xMidYMid meet"`, `progressiveLoad:false`, `hideOnTransparent:true`, `contentVisibility:"visible"`), `loop: !reducedMotion` (i.e. `true`), `autoplay: false`, speed 1, no `initialSegment`, no hover/interactivity code. After `DOMLoaded` and whenever `active` changes: `active ? anim.play() : anim.pause()`. Lottie is created once per figure (re-created only if the theme changes; the clone is dark-only so never). Because `lottie-web` mutates the object it is given, the source passes a `structuredClone` of the imported JSON — do the same.

**Theme recolor (the JSON in the bundle is a template):** in the bundle every stroke color is a white placeholder `[1,1,1,1]`; at runtime each layer's stroke color is overwritten by layer name (`nm`). **Dark theme** (`<html data-theme="dark">` is what the live page has; the clone is dark) colors:

| Layer `nm` | Stroke |
|---|---|
| `strand`, `core` | `#8EDC87` = `rgb(142,220,135)` (green) |
| `dot-a`, `wave-mid` | `#42A8D4` = `rgb(66,168,212)` (blue) |
| `wave-top` | `#DEDE38` = `rgb(222,222,56)` (yellow) |
| `needle` | `#D97396` = `rgb(217,115,150)` (pink/red) |
| every other layer (`dot-b`, `target`, `wave-low`, `ripple-a/b/c`) | `#ffffff` = `rgb(255,255,255)` (their visible brightness comes from the layer/keyframe opacity) |

(Light-theme palette exists in the source — green `#4a9a38`, blue `#2a7fa8`, pink `#b04568`, yellow `#6b6b14`, neutral `#0a0a0a` — but is **not needed**: the clone has no light theme.) These colors were verified against the frozen live SVGs (`svgs/0–2.svg`). **Deliver:** `docs/qa/assets/vision/{design,build,treat}.dark.json` already have the dark colors baked in -> the builder can load them directly with no recolor code. Raw templates are `{design,build,treat}.json`.

**Easing:** every eased keyframe uses Lottie tangents `o=(0.55, 0)`, `i=(0.45, 1)` -> CSS-equivalent `cubic-bezier(0.55, 0, 0.45, 1)`; the linear pieces (trim-offset rotation, ripples) use `o=(0,0)`, `i=(1,1)`.

**Rendered scale:** 208 units -> 84 px at >= 800 px (×0.4038, stroke 2 -> 0.81 px) and -> 72 px below 800 px (×0.3462, stroke 0.69 px). `overflow:hidden` + `rounded-md` (8 px) on the tile; a layer-level `clipPath` also clips to the 208 × 208 comp.

#### Row 1 — "Design" = `fold` (`design.json`; SVG node count 18; host `aria-label="Design"`)
Layers (comp centre = (104,104); listed top-to-bottom as in the JSON; the SVG DOM order is reversed):
- **`dot-a`** — blue 7 × 7 circle (stroke only). Position keys: f0 (24,124) -> f100 (104,68) -> hold to f140 -> f240 (24,124); eased.
- **`dot-b`** — white 7 × 7 circle. f0 (184,124) -> f100 (104,113) -> hold to f140 -> f240 (184,124); eased.
- **`strand`** (green, layer centre (104,104)) — a 7-vertex open bezier that **morphs**: f0 a horizontal sine squiggle 160 units wide (vertices x = −80,−55,−28,0,28,55,80; y = 20,−18,16,−20,16,−18,20, with 10-unit horizontal handles) -> f100 a **folded spiral coil** (vertices (0,−36),(31.5,0),(0,27),(−22.5,0),(0,−18),(13.5,0),(0,9); spiral radius 36 -> 9) -> hold to f140 -> f240 back to the sine. Reads as a peptide "folding on screen" while the two end dots (blue left, white right) slide in toward the fold and back out. Eased (0.55,0,0.45,1).
- **`target`** — two white arcs (ellipse 168 × 168 = r 84, trim paths 6%–36% and 56%–86%, i.e. two 108° arcs 180° apart) that **rotate clockwise** (on screen) one full turn per loop (trim offset 0° -> 360°, linear, f0->f240; verified: arc start point moves bottom-left -> left -> top-left). Layer opacity breathes 30% -> 85% (f100) -> hold to f140 -> 30% (f240), eased.
- Frame 0 pose (what a reduced-motion user or a not-yet-seen figure shows): sine squiggle across the tile with the blue dot at its left end (24,124), white dot at right end (184,124), two dim arcs at 30% opacity.

#### Row 2 — "Build" = `chain` (`build.json`; 13 nodes; `aria-label="Build"`)
Three horizontal sine waves 180 units wide (vertices x = −90…90 step 30, y alternating ∓amplitude, horizontal handles 10.926), stacked at y = 70 (**yellow**, ±11), 104 (**blue**, ±13), 138 (**white**, ±11). Each has a **trim path 0% -> 58%** whose **offset rotates linearly 360° per loop** (top 0°->360°, mid 120°->480°, low 240°->600°): a 58%-long window slides along the wave and wraps around (so at times the wave shows as two pieces, e.g. `M40.5,-4.9 C… 90,-11 M-90,-11 C…`), the three windows 120° (= 1.333 s) out of phase. Additionally each wave's **vertical scale breathes** (eased) — `wave-top` 100% -> 140% (f80) -> 100% (f160) -> 100% (f240); `wave-mid` 114% -> 126% -> 114% -> 114%; `wave-low` 128% -> 112% -> 128% -> 128% (keys f0/f80/f160/f240). Visual: three coloured waves with travelling "chain/assembly-line" gaps, amplitudes gently pulsing.

#### Row 3 — "Treat" = `body` (`treat.json`; 19 nodes; `aria-label="Treat"`)
- **`needle`** — pink vertical line from (0,−92) to (0,−18) (74 units, top edge of the tile to just outside the core), trim animated: start% keys f0:0, f60:0, f120:100, f180:0, f240:0; end% keys f0:0, f60:100, f120:100, f180:100, f240:0 (all eased). Sequence: **descend** (f0–60: line grows from the top edge toward the core) -> **erase from tail** (f60–120: tail catches up, gone at f120) -> **ascend** (f120–180: line grows back outward from the core to the top edge) -> **retract** (f180–240: shrinks toward the top edge, gone at f240). Two needle strokes per loop.
- **`core`** — green ring, 12 units (r 6) at centre, scale 100% -> 150% (f60) -> 100% (f120) -> 150% (f180) -> 100% (f240), eased: **two pulses per loop** (2 s period).
- **`ripple-a/b/c`** — white rings, 164 units (r 82) at centre, **linear** scale 12% -> 100% and opacity 75% -> 0 over 120 frames (2 s) then instantly reset. `ripple-b` (mid-flight at f0: scale 41.3%, opacity 45.6%; fresh expansions start at f80 and f200) and `ripple-c` (mid-flight at f0: scale 70.7%, opacity 16.2%; fresh expansions start at f40 and f160) each run **two staggered cycles per loop**, 40 frames (0.667 s) apart; **`ripple-a` runs only one expansion (f0→f120)** and then rests at scale 12% / opacity 75% (a static small ring just outside the core) until f240 (JSON quirk of the source — reproduced automatically by using the extracted JSON; do not "fix" it). Loop is seamless (f240 == f0 for all layers).
- Frame 0 pose: small green core ring with three faint concentric white rings (opacities ≈ 0.11 / 0.38 / 0.67 of white in the mid-flight ripples) and no needle.

**Verification result (numeric, not visual only):** for each of the 91 in-view live samples x 3 animations, the nearest frame of the JSON re-rendered by `lottie-web` matched with RMS residual <= 0.016 over all transform/opacity/`d` numbers; SVG element counts identical; the montage at frames 0/30/60/100/120/140/190/225 (scratchpad `montage.png`) looks identical to the screenshots in `shot-*-r0.png`. The `lottie_light` build reproduces the same numbers as the full build (trim paths, ellipses, shapes, keyframed paths are all supported; no expressions/effects/images in these files).

**Resize / DPR:** vector SVG with fixed `viewBox`; only CSS size changes (84 <-> 72 px across the 800 px breakpoint) — no re-render, no `ResizeObserver`, no DPR logic. **Off-screen / hidden tab:** paused (see states). **Reduced motion:** static frame 0.

**Builder decision — recommended implementation (state for the merge):**
- Dependency: **`lottie-web@5.13.0`** (exact version found in the live bundle; `npm view lottie-web dist-tags` -> `latest: 5.13.0`, MIT). Do **not** add `lottie-react` (the site's wrapper adds nothing needed here) and do **not** add `framer-motion`/`motion` (only its `useInView`/`useReducedMotion` behavior is used; replicate natively).
- Import the **light** SVG-only build: `import lottie from "lottie-web/build/player/lottie_light"` (ships `lottie_light.d.ts`; 168 KB minified / ~46 KB gzip per cdnjs vs. 306 KB / ~76 KB for the full build; also valid: `lottie_svg`, 243 KB min). Load it **inside `useEffect` via dynamic `import()`** so it is client-only (lottie-web touches `window/document` at import time) and code-split — this mirrors the source's `ssr:false` dynamic import.
- Data: copy `docs/qa/assets/vision/{design,build,treat}.dark.json` to `clone/src/components/sections/vision/lottie/` and import them (`resolveJsonModule` is already on in `clone/tsconfig.json`); combined ~13.6 KB raw.
- Pseudocode:
```
useAnimationActivity(ref, {}) -> { active, reducedMotion }           // IO threshold 0, no margin; visibilitychange; matchMedia
useEffect(() => {                                                     // deps: [variant, reducedMotion]
  let cancelled = false, anim
  import("lottie-web/build/player/lottie_light").then(({ default: lottie }) => {
    if (cancelled || !hostRef.current) return
    anim = lottie.loadAnimation({ container: hostRef.current, renderer: "svg",
      loop: !reducedMotion, autoplay: false, animationData: structuredClone(DATA[variant]) })
    animRef.current = anim
    anim.addEventListener("DOMLoaded", sync)                          // sync = () => activeRef.current ? anim.play() : anim.pause()
  })
  return () => { cancelled = true; animRef.current = null; anim?.destroy() }   // StrictMode-safe
}, [variant, reducedMotion])
useEffect(() => { activeRef.current = active; active ? animRef.current?.play() : animRef.current?.pause() }, [active])
// markup: <div ref=wrapRef data-animation-active={active} class="size-full"><div ref=hostRef aria-label={label} class="size-full"/></div>
```
  `pause()` then `play()` continues from the paused frame (verified live), which is the required behavior.
- **Acceptance checks for the builder:** (a) svg node counts 18 / 13 / 19 after `DOMLoaded`; (b) `anim.goToAndStop(0,true)` gives the frame-0 poses above; (c) loop period 4.0 s; (d) `data-animation-active` flips `false` -> `true` when the tile scrolls into view and back when it leaves; frame is preserved across pause; (e) with `prefers-reduced-motion: reduce` the frame never leaves 0.

**ScrambleNumber pseudocode (native, no framer-motion):**
```
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%&*-_=+<>?/|\\~░▒▓"
run(startDelay):                              // called once by the IO callback
  token = ++runId; cancelAnimationFrame(raf)
  plan = [...text].map((ch, j) => ({ ch, lockAt: ch === " " ? 0 : 120 + j*(38 + floor(34*rand())) + floor(90*rand()) }))
  t0 = performance.now() + startDelay
  frame(now): if (token !== runId) return
    t = now - t0; if (t < 0) { raf = rAF(frame); return }              // still showing the real text
    done = true; out = plan.map(p => (p.ch === " " || t >= p.lockAt) ? p.ch : (done = false, CHARS[floor(rand()*CHARS.length)]))
    setDisplayed(out.join("")); if (!done) raf = rAF(frame)
IO: new IntersectionObserver(([e]) => { if (e.isIntersecting && !fired) { fired = true; run(startDelay); io.disconnect() } },
                             { threshold: 0.4, rootMargin: "0px 0px -6% 0px" }).observe(outerSpan)
reduced motion: skip everything, always render the real text.
```
Render `displayed` as `[...displayed].map(c => <span class="inline-block">{c}</span>)` inside the `absolute left-0 top-0` overlay; keep the `invisible block` real-text sizer.

### Content (verbatim)

DOM order. All text is visible by default (no collapsed/hidden/tab-only/alternate-slide text exists in this section). Hrefs: **none**.

| # | Element | Text (verbatim) |
|---|---|---|
| — | `<h2>` | `The vision: from a design on screen to a vial in your hand.` |
| 1 | number (aria-hidden) | `01` |
| 1 | `<h3>` | `Design` |
| 1 | `<p>` | `Model a target, design a binder, and watch it fold on screen.` |
| 1 | figure host `aria-label` | `Design` |
| 2 | number (aria-hidden) | `02` |
| 2 | `<h3>` | `Build` |
| 2 | `<p>` | `BIOS hardware turns the best designs into real vials, unattended.` |
| 2 | figure host `aria-label` | `Build` |
| 3 | number (aria-hidden) | `03` |
| 3 | `<h3>` | `Treat` |
| 3 | `<p>` | `A validated candidate becomes a therapy. The loop closes.` |
| 3 | figure host `aria-label` | `Treat` |

`content.ts` (source data model): `STEPS = [{ index:"01", title:"Design", body:"Model a target, design a binder, and watch it fold on screen.", animation:"fold" }, { index:"02", title:"Build", body:"BIOS hardware turns the best designs into real vials, unattended.", animation:"chain" }, { index:"03", title:"Treat", body:"A validated candidate becomes a therapy. The loop closes.", animation:"body" }]`. Row -> animation mapping: Design -> `fold` (squiggle-in-circle, green/blue/white), Build -> `chain` (three waves yellow/blue/white), Treat -> `body` (rings + red/pink tick + green core). No alt text, tooltips or title attributes.

Line-wrap facts (from measurements, for a visual check): @1440/1024 heading wraps to 2 lines (`The vision: from a design on` / `screen to a vial in your hand.`); @768 also 2 lines (30px type); @390 3 lines (`The vision: from a` / `design on screen to` / `a vial in your hand.`). Body copy: 1 line at >= 768; at 390 rows 1–3 wrap to 2 lines (`…and watch it` / `fold on screen.`; `…into real` / `vials, unattended.`; `…therapy. The` / `loop closes.`).

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `docs/qa/assets/vision/design.dark.json` (4,404 B; template `design.json` 4,301 B; Lottie `nm:"fold"`) | Row 1 figure | **Extracted here; must be copied into the clone** (`clone/src/components/sections/vision/lottie/design.dark.json`). Source: bundled in `https://ai.bio.xyz/_next/static/chunks/0199cf37cff15407.js` module 92167 (no separate URL). | 84 × 84 px @ >= 800; 72 × 72 px below | n/a (SVG `viewBox 0 0 208 208`, `preserveAspectRatio xMidYMid meet`) |
| `docs/qa/assets/vision/build.dark.json` (3,507 B; template `build.json` 3,404 B; `nm:"chain"`) | Row 2 figure | as above; module 88767 | same | n/a |
| `docs/qa/assets/vision/treat.dark.json` (5,689 B; template `treat.json` 5,586 B; `nm:"body"`) | Row 3 figure | as above; module 13155 | same | n/a |
| npm dep `lottie-web@5.13.0` (import `lottie-web/build/player/lottie_light`) | VisionFigure | **NEEDED** (`npm i lottie-web@5.13.0` in `clone/`) | — | — |
| `svgs/0.svg`, `1.svg`, `2.svg` | — | **Do NOT copy**: each is one frozen runtime frame of lottie-web output (ids `__lottie_element_N`, `data-wc-path`). Regenerated at runtime from the JSON. | — | — |
| Icons / images / fonts | — | None in this unit. `clone/src/components/icons.tsx` (`BiosMark*`, `BiosWordmark`, `SyncIcon`) does not apply. Fonts (Geist, Red Hat Mono, `font-heading` stand-in) already exist. | — | — |

### Suggested file/component breakdown

```
clone/src/lib/use-animation-activity.ts               "use client" hook — shared with pipeline/footer units
clone/src/components/sections/vision/
  index.ts                     export { Vision } from "./Vision"
  Vision.tsx                   SERVER component: <section>, <h2>, <ol>, maps STEPS -> VisionRow (classes verbatim from DOM above)
  VisionRow.tsx                SERVER component: <li> grid; renders <ScrambleNumber/>, text block, and <VisionFigure/> inside the tile div
  ScrambleNumber.tsx           "use client"  (rAF + IO + reduced-motion; renders sizer + overlay spans)
  VisionFigure.tsx             "use client"  (lottie_light dynamic import, data-animation-active wrapper, aria-label host)
  content.ts                   HEADING, STEPS (index/title/body/animation)
  lottie/{design,build,treat}.dark.json
```
- **Client boundary:** only `ScrambleNumber` and `VisionFigure` (leaf components) plus the hook are `"use client"`. `Vision`, `VisionRow`, headings and copy stay server-rendered. `VisionFigure` must render the empty `div[data-animation-active="false"] > div[aria-label]` on the server (fixed `aspect-square` tile reserves the space) and mount lottie only in an effect.
- Use `Vision` as `<Vision />` in place of the 3rd child of `main` (between legibility-curve and `#software`); the section carries no `id`.

## Flags for merge

1. **Missing tokens in `clone/src/app/globals.css`** (grep found none): type utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body`, and CSS vars `--dl-fg` #c9d4e4, `--dl-fg-secondary` #939aa6, `--dl-fg-muted` #939aa6, `--dl-border` #c9d4e414 (rgba 201,212,228,0.08), `--dl-bg` #050608 (values from `docs/qa/styles.json`). Typography/Colors fragments must define them (or the builder must map to existing `bios-*` tokens). Computed cross-check @1440: h2 40/44px -0.8px w300 (30/33px, -0.6px below 800), h3 18/24.3px w300, body & number 14/23.1px. Confirm clone `rounded-md` resolves to **8px** (tile radius).
2. **RECON.md corrections:** (a) Lottie is used **only** in this section, not the hero (`animationData` has exactly one consumer in the bundle); hero/footer-CTA motion is SMIL/canvas. (b) "No Framer Motion" is not strictly true: the bundle contains motion's `useInView`/`useReducedMotion` logic (inside `useAnimationActivity`), which is also used by pipeline and footer-CTA — reimplement natively; **share the hook** across units (`use-animation-activity.ts`).
3. **Pipeline/footer agents:** `useAnimationActivity(ref, { amount, margin, initial })` returns `{inView, pageVisible, reducedMotion, active = inView && pageVisible && !reducedMotion}`; the pipeline uses `{ amount: 0.2 }`. Vision uses defaults (threshold 0, no margin, initial false).
4. **Dark-only assumption:** live `<html data-theme="dark">`; the source also supports a light theme (localStorage `bios-theme`, `prefers-color-scheme`) with a different Lottie palette. The clone bakes in the dark colors; if a light theme is ever added, the recolor table above plus the light palette in the analysis section is the spec.
5. **Unverified / caveats:** (a) Viewports 800–1023 px (`tablet:` but not `lg:`) were not measured; `tablet:px-8` (32 px) applies there by class. (b) The `document.hidden` pause path is from source, not exercised live (headless can't hide the tab); IO/reduced-motion/scroll-away paths were exercised. (c) ScrambleNumber's row-0 scramble was seen only coarsely in one run because the headless page was very janky at that scroll position (rows 2 and 3 gave clean per-frame traces; the code path is identical for all rows, `startDelay = 0` for row 0). (d) Randomness (scramble characters, lockAt jitter) is non-deterministic by design; visual QA should compare timing windows, not exact glyphs.
6. **Reduced-motion:** figures freeze on frame 0 (not blank), numbers never scramble — the clone must keep those exact fallbacks.
7. Scratchpad evidence (not deliverables): `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/vision-components/` (`extract.mjs`, `live*.mjs`, `verify*.mjs`, `montage.png`, `samples-*.json`, `verify.json`).
