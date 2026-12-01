# hero — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/hero/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/hero/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **Breakpoint regime correction:** the dispatch brief says 768 is above `tablet:`. It is not (`tablet:` >= 800). 768 and 390 both use `phone:`; verified padding 12/py 32/44px h1/hidden `br`/subtitle `max-w-md`. Other agents should key their 768 rows on the phone regime.
2. **Tokens the clone does not have yet** (`clone/src/app/globals.css` only defines the three `--font-*`): `text-display`, `text-display-md` (44/46.64/-1.32), `text-display-lg` (56 @900), `text-display-xl` (60/60/-1.8), `font-display` (the source's twkEverett family; the clone's `font-heading` = Space Grotesk stand-in should back it), `text-body-lg` (18/25.2, overridden by `leading-[1.4]`), `text-label-mono` (11/14.3, ls 1.54), and the `--glass-stage-*` vars: `--glass-stage-bg #050608`, `--glass-stage-fg #c9d4e4`, `--glass-stage-muted color-mix(in srgb,#c9d4e4 48%,transparent)` (from `docs/qa/styles.json` lines 74-76). Also the `.glass-stage`, `.hero-*` rules and 8 `@keyframes` from `docs/qa/sections/hero/custom-css.css` / `anims.json` (custom-css.css shows some `@media` blocks unclosed by the extractor - the intent is clear from the semantics above; the light-theme `[data-theme="light"]` variants can be dropped if the clone is dark-only).
3. **New dependency needed:** the mesh is `@paper-design/shaders-react`-style `MeshGradient` (not in `clone/package.json`; version [UNVERIFIED] - look it up via exa/ask, don't guess) or a hand-written WebGL2 fragment shader. Same for framer-motion-style `useInView` (can be a 10-line IntersectionObserver).
4. **Rain/mesh drawing detail is only summarized here** (Mechanism notes). Components/Colors agents own exact drawing/colors; the important layout-owned facts are: canvases fill the 100vw layer, mesh backing store 2x CSS px, rain backing store = CSS px x min(DPR, 1.5 high / 1.25 medium), mount gate (>= 768 px and capable device), activity gate (`data-animation-active`) pauses CSS + JS + SMIL.
5. **`mix-blend-mode` groups:** overlay (svg) and screen (rain canvas) rely on the isolated wrapper stacking contexts; do not simplify the DOM (see Z-index / Position).
6. **Carousel:** 2 slides only in the clone data; slide 2 title is "Literature Agent" (href = introducing-bios, external, new tab). The local images in `clone/public/images/` are already the 1200x630 Sanity crops (verified with PIL), so plain `object-cover` in the 64x64 box reproduces the source. Slide 2 image file: `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp`.
7. **Hrefs:** slide 1 `/blog/designing-medicine-one-binder-at-a-time` (per common.md rule, map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time if the route doesn't exist); slide 2 already absolute.
8. **`<main>` must be `overflow-x: clip`** (`flex w-full flex-1 flex-col overflow-x-clip`) so the `w-screen` bg layer doesn't create horizontal scroll when a classic scrollbar makes `100vw` > `clientWidth` (not observable in headless; behavior inferred from the source class and main's computed `overflow-x: clip`).
9. **Not verified:** exact IntersectionObserver edge (threshold 0 => "any pixel visible", confirmed at scrollY 500 = true / 1200 = false, not bisected); real-GPU mesh frame pacing (headless SwiftShader delivered ~1 frame / 2.4 s); the rain visual at `medium` tier vs `high` (extraction machine = high); tablet band 800-1023 was probed only at 900 and 800/799 (thresholds), not with screenshots. Radii are computed values from the data (card/stepper `rounded-xl` = 14px, thumb `rounded-md` = 8px) - the clone's `--radius-*` theme must map these (Tailwind defaults would give 12/6).
10. **Extraction artefact:** `elements.1440.jsonl` omits `zIndex: 1` for `r0.0.0`/`r0.0.0.0` (extractor drops a "1" value); live `getComputedStyle` confirmed both are `z-index: 1`.
11. **Analytics:** both carousel buttons and the card fire `captureEvent(...)` in the source (`HeroCarouselNavigated`, `FeaturedNewsClicked`); no visual effect - omit.

### Typography agent
1. **`phone:` variant mismatch (affects layout/spacing agents too).** The source's compiled `phone:` variant is `@media (min-width: 390px)` (31 rules, all min-width), NOT `max-width: 799px` as the clone's `globals.css` `@custom-variant phone` assumes. Consequence in the source: at < 390px (360/375 measured) the H1 falls back to `text-display` = 38px / 40.28px / -1.14px, and `phone:py-8` on the hero content wrapper would not apply. In the clone, `phone:text-display-md` would wrongly stay 44px below 390px. To match exactly, write the H1 as `text-display min-[390px]:text-display-md tablet:text-display-lg lg:text-display-xl` (or the arbitrary-value equivalents in the table above) instead of relying on the clone's `phone:` variant. [UNVERIFIED: that Tailwind v4's variant ordering emits `min-[390px]` before `tablet:` in the clone build; check the h1 at 799px = 44px and 800px = 56px after building.]
2. **twkEverett weight.** Computed weight is 300 but only 400/700 faces are declared, so the source headline renders Regular (400). The stand-in should be `font-heading` at weight **400** (`font-normal`) rather than `font-light` for a visually matching stroke weight [UNVERIFIED visually in the clone; measured advance widths of Space Grotesk 300 vs 400 differ by about 1px or less per row, so this is purely a stroke-weight call]. `docs/specs/how-it-works` and the built `how-it-works` / `software` sections use `font-heading ... font-light` on headings that have the same source behavior, so this needs one project-wide decision.
3. **Missing utilities in the clone.** `text-display*`, `text-body-lg`, `text-label-mono` (and, for other units, `text-headline-1/-1-lg/-3`) are not defined in `clone/src/app/globals.css`. Add `@utility` blocks with the exact rules in "CSS Variables / tokens" or use the arbitrary-value mapping; the Layout/Components agents should not assume these classes resolve.
4. **Carousel has exactly 2 slides and slide 2 is "Literature Agent"** (not "Introducing BIOS"), linking to the absolute URL `https://ai.bio.xyz/blog/introducing-bios` with `target="_blank" rel="noreferrer"`; slide 1's href is the relative `/blog/designing-medicine-one-binder-at-a-time` (map to `https://ai.bio.xyz/blog/...` at build time). Autoplay interval and pause-on-hover were not measured by the typography pass (Components agent owns it); this pass only confirmed `›`/`‹` alternate the two slides, `›` uses `hero-featured-in-right` and `‹` uses `hero-featured-in-left`, and both keep the same wrapper element.
5. **H1 height changes during load.** Rows start collapsed (`grid-template-rows: 0fr`) and open at 60 / 1102 / 2296ms, so the H1 block grows upward (it is bottom-aligned via `justify-end`) over the first ~2.8s; rest-state heights are 180px (>= 1024), 171.36px (800-1023), 139.92px (390-799). The Layout agent should not size the hero from the mid-animation state (my 1024 run caught 176.4px mid-open).
6. **Off-sample breakpoints matter for the H1:** 800-1023px is 56px / 57.12px / -1.68px, which none of the four extraction viewports exercise (it was verified separately at 800 and 900).
7. **RECON.md discrepancy (not typography):** the hero background mesh is a `<canvas>` inside a `data-paper-shader` wrapper (2880x1604 backing store @1440, DPR 2), not a Lottie as `docs/RECON.md` guesses; the matrix rain is a second canvas (`data-animation-canvas="hero-matrix"`, 1440x802). Left for the Layout/Components agents to detail.
8. **No assets needed for typography.** Geist and Red Hat Mono are already loaded by `layout.tsx` via `next/font/google`; twkEverett stays substituted by Space Grotesk (commercial font, deliberately not redistributed).
9. Ellipsis character positions in the clamped excerpts depend on the exact glyph widths of Geist at 12px/300; the line starts listed in "Responsive Type Changes" are exact (`Range` rects), while the truncation point at 1440 ("under an ho…") is read off the screenshot.

### Colors agent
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

### Spacing agent
1. **Root height is viewport-height dependent** (`12 + clamp(540, 100dvh − 110, 1080)`), verified live at 8 heights. The "802px @1440" in the brief and `meta.json` is only the value at a 900px-tall viewport. Layout/builder must use the class strings, not 802; every later section's y-offset shifts with it.
2. **`hero-matrix-morph` wrapper (rain canvas + fog) is absent at ≤767px** (`.hero-matrix-morph`, `.hero-matrix-rain`, `.hero-matrix-fog` not in DOM at 767/640/500/390; present at 768/799). JS-gated; exact media query not read from source, only the 767/768 boundary was bisected. `r0.0.1` (z-[2]) remains as an empty div. Layout/animation agents must gate the rain canvas the same way.
3. **The 800–1023px band is a third layout** (single column like phone, but `tablet:` spacing: 32px side padding, 40px layer py, `h1` 56px/57.12, `mt-6`, `max-w-xl`, forced `<br>`), and **`lg:` (≥1024) is what switches to the 12-col grid and adds the 72/40px bottom paddings**. The extracted 1024/768 data cannot reveal this; my values come from the live probe at 800/900/1023.
4. **Dead base classes**: `py-6` on the content layer never applies (superseded by `phone:py-8` / `tablet:py-10` at all widths). Copy the string verbatim anyway; do not "fix" it.
5. **Symbol backdrop is not centered**: inline `translate(-45.4%, -50.3%)` (and svg `transform-origin: 45.4% 50.3%`), not `-50%/-50%`. Its height at ≥1024 is `84%` of the section height, so it scales with viewport height; below 1024 it is `88vw` wide.
6. **`h1` row structure fixes the line breaks** (3 hard rows: "Design new" / "medicines from" / "a prompt."), plus an `sr-only` span carrying the full sentence — this is why the text appears twice in `innerText`. Heights are therefore always 3 × line-height; the `.hero-row-clip` `0.14em` padding/margin pair is required so descenders aren't clipped without changing height.
7. **Label wrapper height (24px) is inherited body line-height**, not padding; if the clone's body line-height differs from 24px (16px × 1.5) this spacing breaks.
8. **Conflicts with `docs/RECON.md`**: RECON row 1 lists the hero as `#hero` 0–1973 with an "ambient Lottie background" and includes the legibility-curve; the extraction splits it — the hero unit is 0–802 (at 900px tall), the background is a paper-shader canvas + matrix-rain canvas + CSS gradients + one SVG (no Lottie observed in this unit's DOM).
9. **Not verified**: title line count in the card between 800–1023 (expected 1 line; not exercised), focus-ring clipping inside the overflow-hidden stepper, DPR≠1 canvas backing sizes, and the other carousel slides' effect on spacing (card height is pinned to 94px by `min-h-[4.75rem]` + clamp-2 on both text lines, so slide content should not change spacing, but other slides were not opened).
10. Card link `href` recorded verbatim: `/blog/designing-medicine-one-binder-at-a-time` (route not in the clone → map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time).

### Components, Content & Behavior agent
1. **RECON.md conflict:** RECON says the hero background is "ambient Lottie". It is **WebGL Paper-Shaders MeshGradient + Canvas-2D rain + CSS vignette + rotating stroked SVG**; the `__lottie_element_*` ids belong to the vision section. No `lottie-web` needed for the hero.
2. **New dependency:** `@paper-design/shaders-react@0.0.81` (Apache-2.0, latest on npm as of this run; shader source identical to the site's inlined copy). Not in `clone/package.json`. **[UNVERIFIED]** how it behaves when imported in a Next 16 client component during SSR/build — smoke-test; fall back to `next/dynamic(..., {ssr:false})` inside the client file if needed. `clone/AGENTS.md` warns Next 16 differs from training data: builder must read `node_modules/next/dist/docs/` first (esp. client/server boundaries, `next/image`, `next/link`).
3. **Tokens (Colors agent):** the section needs `--glass-stage-bg: #050608`, `--glass-stage-fg: #c9d4e4`, `--glass-stage-muted: color-mix(in srgb,#c9d4e4 48%,transparent)` (all in `:root`). Note `BiosMarkAnimated` hard-codes `stroke="var(--color-bios-muted)"` (`#939aa6`, solid) but the source symbol uses `var(--glass-stage-muted)` (≈`rgba(201,212,228,.48)`); fix by CSS override (author CSS beats the presentation attribute), e.g. `.hero-symbol-backdrop svg path:first-of-type{stroke:var(--glass-stage-muted)}`, or add a prop.
4. **Local cover images are already crops:** despite the `-1600x905`/`-1600x896` filenames both files are **1200×630** (the Sanity `rect`+`fit=crop` result). Use plain `object-cover`. (I initially assumed 1600-wide originals and derived crop offsets — pixel-comparison against the live thumbnail proved that wrong.)
5. **Shared hook:** `useAnimationActivity` (IntersectionObserver ∧ page-visible ∧ ¬reduced-motion → `data-animation-active`) is a shared module in the source (also used by other canvas units); create once in `clone/src/lib/` for the pipeline/footer agents to reuse. Its CSS contract: `[data-animation-active=false] …{animation-play-state:paused}`.
6. **Utilities used but defined elsewhere (Typography/Layout):** `font-display`, `text-display`, `text-display-md/-lg/-xl`, `text-body-lg`, `text-label-mono`, `phone:`/`tablet:` variants, `supports-[height:100dvh]:`. `font-display` → clone `font-heading` (Space Grotesk stand-in). `z-1` is Tailwind v4 numeric z.
7. **Section height depends on viewport height** (`clamp(540px, 100dvh − 110px, 1080px)` + 12px) — Spacing agent has the table; the bg layers use `inset-y-0` so they follow it.
8. **Time-dependent visuals:** mesh + rain + symbol never repeat exactly; reference PNG screenshots are single arbitrary moments (the extraction shots span green → olive/blue looks). Compare algorithms, not pixels. Mesh drifts to full blue near t≈87s of active time.
9. **Quirks to preserve (documented above):** (a) rain tier ordering → HIGH machines at DPR≤1.25 keep a MEDIUM-built rain; (b) `hero-matrix-morph`/spin clocks start at *activation*, other CSS animations at first paint; (c) SSR `data-animation-active="false"`; (d) stepper only when >1 slide; (e) `key={index}` remount replay; (f) no autoplay.
10. **Dark theme only.** The source has full `[data-theme=light]` variants (soft-light symbol, multiply rain, light palette `#c8e8b8`…); not covered — the clone has no theme switch.
11. **Unverified / observations:** (a) reduced-motion headless screenshot showed the static mesh stopping ≈50px above the hero's bottom edge although the mesh canvas measured a full 2880×1604 — could be a headless compositing artefact **[UNVERIFIED]**; (b) blend-context reasoning for `screen`/`overlay` (see note under the layer table) **[UNVERIFIED]**; (c) real-GPU frame rates not measurable (headless software GL ran the rain at ~1–3 fps, so the 33/45ms throttle and speeds are from code, cross-checked only structurally: 481 streams, 14 panes, ~92 glyph heads/frame, y positions multiples of 3px, glyph x = 3·col − 0.5); (d) analytics (PostHog) calls in source omitted.
12. **hrefs:** slide 1 is an in-site route absent from the clone → map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time (source has no `target` on it; slide 2 is already absolute + `_blank`). Site meta description includes ", from a single prompt." whereas `clone/src/app/layout.tsx` omits it (global metadata, not this unit).
13. `docs/qa/assets/hero/featured-news-items.json` (written by me) holds the two slides verbatim; `mesh-colors-timeline.json` (Colors agent) holds mesh reference vectors — my independent port reproduced its `t=0` row exactly.

---

# Layout

### Layout Analysis — Hero

> Unit `hero` = `#hero > section.glass-stage` (`aria-label="Hero"`). All numbers are copied from
> `docs/qa/sections/hero/elements.<vw>.jsonl` (path ids like `r0.1.0.0` are those files' `p` field) and
> cross-checked with isolated headless-Chromium (Playwright) probes at 1440x900, 1024x900, 900x900, 800/799,
> 768x1024, 390x844, 1920x1080 (scratch: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/hero-layout/`).
> Behavior claims marked **[SRC]** were read from the site's shipped chunk `/_next/static/chunks/94bf4344c74907c3.js`
> (components `HeroLiquid`, `HeroMatrixRain`, `HeroFeaturedCarousel`, `useAnimationActivity`) and then confirmed live.
> The unit brief says "768 is above `tablet:`": **that is wrong**. `tablet:` = `min-width: 800px`, `phone:` = `max-width: 799px`,
> so **768 and 390 are both in the `phone:` regime** (no `tablet:`, no `lg:`). See Breakpoint Behavior.

---

#### Interaction model (DECIDE THIS)

Nothing in the hero is scroll-*linked* or pointer-*tracking*. Verified: (a) `addEventListener` hook shows no pointer/mouse/touch listener on any hero element (only React root delegation + window/document); (b) rain-canvas `fillRect` spatial density inside a 150px circle around the cursor is 5.4-6.3% with the mouse parked vs 5.8-6.8% while circling it (circle area is 6.1% of the canvas) = uniform, no pointer effect; (c) mesh screenshots with vs without cursor movement show the same diff pattern as idle.

| Part | Model | Trigger / mechanism (measured) |
|---|---|---|
| Background layer fade (`r0.0`, class `hero-load-in`) | **timer-driven, one-shot CSS** | `animation: 2.6s cubic-bezier(0.4,0,0.2,1) 0s 1 normal both hero-load-in`, keyframes `0%{opacity:0} 100%{opacity:1}`; `will-change: opacity`. Only the background layer fades; foreground text is not affected. Measured: opacity 0 at 0.3 s, 0.99 at ~2.6 s. |
| Headline reveal (`h1`, rows/letters) | **timer-driven, one-shot CSS, no JS at runtime** | Per-row `hero-row-open` (grid-template-rows `0fr -> 1fr`) + `hero-row-inner` rise, per-letter `hero-letter-rise`; delays are inline CSS vars computed at render time (formula below). Whole reveal finishes at 2562 + 440 = **3002 ms**. |
| Subtitle (`p.hero-subtitle`) | **timer-driven, one-shot CSS** | `hero-subtitle-in` 0.6 s ease-out, delay `var(--subtitle-delay, 1.5s)` (var not set -> **1500 ms**), `0%{opacity:0} 100%{opacity:1}`, fill both. Measured opacity 0 at 0.6 s, 1 by 2.6 s. |
| Featured card entrance (`.hero-featured-in-right` on `r0.1.0.1.0.0.1.0.0`) | **timer-driven, one-shot CSS** | `0.62s cubic-bezier(0.65,0,0.35,1) 0s 1 both`, `0%{opacity:0;transform:translate(32px)} 100%{opacity:1;transform:translate(0)}`. Plays at page load (delay 0) and again on every slide change (see carousel). |
| Mesh (`r0.0.0.0`, `data-hero-mesh`) | **rAF WebGL2 canvas, time-driven** | Paper-Shaders `MeshGradient` (`data-paper-shader` div + injected `<style data-paper-shader>`), `speed: 0.6` while active else 0, `distortion 0.9`, `swirl 1`, `grainMixer 0`, `grainOverlay 0`. **Its 8 colors are recomputed in JS every >= 33 ms** (React state via rAF loop) from a 160x90 sample of `/hero-matrix-field.png` (see Mechanism notes) - so the aurora slowly drifts in hue and shape. No pointer dependence. Backing store = 2x CSS px (`minPixelRatio` 2, `maxPixelCount` 8,294,400): 2880x1604 @1440x802. Headless software GL renders ~1 frame per 2.4 s (large step every ~2.4 s) - real GPUs are smooth. |
| Rain (`r0.0.1.0.0` canvas `data-animation-canvas="hero-matrix"`) | **rAF 2D canvas, time-driven, self-throttled** | Full clear + redraw each frame, frame interval **33 ms (tier high) / 45 ms (tier medium)** [SRC]; backing store = `clientWidth x min(devicePixelRatio, dprMax)`; `ResizeObserver` re-inits. **Mounted only when the device tier allows** (not at < 768px, not on `hardwareConcurrency < 6` / `deviceMemory < 6` devices - JS gate, not CSS; see Breakpoint Behavior). |
| Rain wrapper fade (`.hero-matrix-morph`, `r0.0.1.0`) | **timer-driven, infinite CSS loop** | `24s ease-in-out 0s infinite normal none running hero-matrix-morph`; keyframes `0%,10%{opacity:0} 35%,65%{opacity:1} 88%,100%{opacity:0}` (ease-in-out applied per segment). I.e. 0 for 0-2.4 s, ramp to 1 by 8.4 s, hold to 15.6 s, ramp to 0 by 21.12 s, hold 0 to 24 s. Measured live: 0.72 -> 1.0 -> ... -> 0 -> 0.05 -> 0.6 matches. Base style is `opacity: 0`; under `prefers-reduced-motion: reduce` it is `opacity:1`, no animation. |
| Blob-curve symbol (`r0.0.3.0.0.0` svg) | **timer-driven infinite CSS + SMIL** | (1) CSS `.hero-symbol-backdrop svg { animation: 200s linear 0s infinite normal none running hero-symbol-spin }` = `rotate(0 -> 360deg)` about `transform-origin: 45.4% 50.3%` (inline style). (2) SMIL `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite">` on gradient `#bios-glance` = the bright "glint" that travels across the outline. JS calls `svg.pauseAnimations()/unpauseAnimations()` with the activity flag. `mix-blend-mode: overlay` (custom CSS). |
| Activity gate (`section[data-animation-active]`) | **scroll-*observed* (IntersectionObserver), not scroll-linked** | `useAnimationActivity` [SRC] = `useInView(threshold 0 / "some")` AND `!document.hidden` AND `!prefers-reduced-motion`; the attribute is the string `"true"`/`"false"`. `false` => CSS pauses `hero-matrix-morph` + `hero-symbol-spin` (`[data-animation-active="false"] ... {animation-play-state: paused}`), mesh `speed` -> 0, mesh/rain rAF loops stop, SMIL paused. **Verified live:** scrollY 0 -> `true`; 1200 -> `false` (morph & spin `paused`); 500 -> `true` (hero still partly visible); back to 0 -> `true`. |
| Featured-news carousel | **click-driven only (NO autoplay, NO hover-pause, NO keyboard handler)** | React state `[index, dir]`. `›` (aria "Next featured item") -> `(i+1) % n`, dir `next`; `‹` ("Previous featured item") -> `(i-1+n) % n`, dir `prev`. The card's inner div has `key={index}` so it **remounts** and re-runs the entrance animation: dir `next` -> class `hero-featured-in-right` (from +32px), dir `prev` -> `hero-featured-in-left` (from -32px), both 0.62 s `cubic-bezier(0.65,0,0.35,1)`, opacity 0->1. No cross-fade, no exit animation (old content is replaced instantly, new content fades/slides in). **n = 2**, so both buttons just toggle slides (wraps in both directions). Stepper is rendered only if `n > 1`. Idle test: 100 s with zero DOM mutations in the card => no timer. Verified 6 consecutive next-clicks alternate A,B,A,B,A,B; prev-click gives class `hero-featured-in-left`. Keyboard: only native `<button>` (Tab / Enter / Space + `focus-visible` ring); no arrow-key handling in source. |
| Card `<a>` | **click = navigation** | Slide 1: `href="/blog/designing-medicine-one-binder-at-a-time"` (same tab). Slide 2: `href="https://ai.bio.xyz/blog/introducing-bios"` `target="_blank" rel="noreferrer"` (data flag `external: true`). Both fire an analytics `captureEvent` (ignore in clone). |
| Card / stepper hover | **hover-driven CSS** | Card border color alpha 16% -> 32% (`hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]`, `transition-colors`); thumbnail `group-hover:scale-[1.04]` over `duration-500`; stepper button bg -> `color-mix(in srgb, fg 12%, transparent)` (`hover.json`: `rgba(0,0,0,0)` -> `color(srgb 0.788 0.831 0.894 / 0.12)`). Focus: `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[#050608]`. |
| Everything else (grid, h1 box, subtitle box, label) | **static** | - |

**Headline delay formula** [SRC, confirmed against `dom.html`]: title string is `"Design new\nmedicines from\na prompt."`, split on `\n` into 3 **fixed rows** (independent of viewport). For row `r` (0-based) and letter counter `n` (counts letters only, never spaces, running across rows): `--row-delay = 60 + 38*n_at_row_start + 700*r` ms; each letter `--letter-delay = 60 + 38*i + 700*r` ms where `i` is its global letter index. Result: row delays **60 / 1102 / 2296 ms**; letter delays 60, 98, ... 364 (row 1, 9 letters: "Designnew"), 1102 ... 1558 (row 2, 13 letters), 2296 ... 2562 (row 3, 8 letters). Keyframes (`anims.json`, at 60px font; em-based): row `translateY(0.5em -> 0)` 0.46 s `cubic-bezier(0.22,1,0.36,1)`; `grid-template-rows 0fr -> 1fr` same timing; letter `opacity 0->1` + `translateY(0.6em -> 0)` 0.44 s same easing. All under `@media (prefers-reduced-motion: no-preference)`; under `reduce` there is no animation and the rows are simply visible (`grid-template-rows: 1fr`).

**Layout consequence of the reveal (measured on load, 1440x900):** each `.hero-row` starts collapsed (`0fr`, height 0) and opens at its own delay, so the **h1's height grows 0 -> 60 -> 120 -> 180 px and its top edge climbs 615.6 -> 435.6** while the subtitle top stays pinned at y = 639.6 (the column is `justify-end`, bottom-anchored). Sampled: t 320 ms h1 h=0 top=615.6; t 611 ms h=3.9; t 2583 ms h=120 top=495.6; t 3481 ms h=180 top=435.6. Reproduce with the same CSS (do not fake with opacity only).

**Mechanism notes (only what a layout builder needs; Components/Colors agents own the drawing detail):**
- `/hero-matrix-field.png` is **never displayed** (no `<img>`, no CSS background). JS does `new Image(); src="/hero-matrix-field.png"` -> `drawImage(img,0,0,160,90)` onto an off-screen `<canvas>` (`getContext("2d",{willReadFrequently:true})`) -> `getImageData` (160x90). It is loaded twice (mesh component + rain component; 2 requests seen in the hook run). The samples feed (a) the 8 mesh colors: 8 fixed sample points `[.5,.05] [.16,.22] [.46,.28] [.74,.25] [.3,.52] [.62,.5] [.4,.74] [.5,.93]`, each jittered by `0.06*cos(0.08t+1.3k)` / `0.045*sin(0.1t+0.7k)`, pushed toward green `[56,198,92]` and blended toward blue `[38,92,236]` by `0.85*(0.5+0.5*sin(0.042t+4.2))`, desaturation factor `1.62+0.12*sin(0.18t+k)`; (b) per-streak rain colors. `t` = seconds of active animation time (pauses with the gate). Fallback if the PNG fails: 4 fixed theme colors.
- Rain tiers [SRC] (chosen once in `useEffect`): `prefers-reduced-motion: reduce` -> low tier config but rain still drawn once statically (`enableMatrixRain:true`, `skipWebGL:true`); `saveData` or 2g -> low (rain off); `matchMedia("(max-width: 767px)")` or `hardwareConcurrency < 6` or `deviceMemory < 6` -> **low = rain off**; `hardwareConcurrency < 10` or `deviceMemory < 8` -> **medium** {dprMax 1.25, stride 2, maxStreams 520, panes 14, interval 45 ms}; else **high** {dprMax 1.5, stride 1, maxStreams 1100, panes 28, interval 33 ms}. The extraction machine reported `hardwareConcurrency 14`, `deviceMemory 32` => **high tier** (use these values for the clone to match the reference screenshots). Rain = vertical "streams" of 3 px cells (3.6 px-tall, ~1.2 px-wide rects, alpha up to 0.3-0.8 at the head fading `(1-i/len)^1.7`), 20% of streams get a 4px monospace glyph head (`ｱｲｳｴｵ... 0-9 ACGT アカサタナハマ`), plus 28/14 soft vertical "panes" (12-104 px wide gradients pulsing with `sin`), all in `rgba(140,232,132)/(110,200,112)` family lerped toward blue. Stream speed `(12+30*rand)*(0.55+0.9*depth)` px/s; length `14 + floor(70*rand)` cells.

---

#### DOM skeleton

`<div id="hero" class="relative">` (page `main > #hero`; also holds the fixed `<nav>`, not in this unit). `main` = `flex w-full flex-1 flex-col overflow-x-clip`.

```
section  path r0   cls="glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4"  aria-label="Hero" data-animation-active="true|false"
│                  (source passes className "pt-3 px-3 tablet:px-8 lg:px-4"; component adds "glass-stage relative isolate")
├─ div   r0.0      cls="hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden"   [BACKGROUND LAYER, decorative]
│  ├─ div r0.0.0     cls="absolute inset-0 z-[1]"
│  │  └─ div r0.0.0.0   cls="pointer-events-none absolute inset-0 z-1" data-hero-mesh="true" aria-hidden="true"
│  │     └─ div r0.0.0.0.0  data-paper-shader="" style="width:100%;height:100%"   (isolation:isolate; position:relative via injected CSS)
│  │        └─ canvas r0.0.0.0.0.0  width=2880 height=1604 (2x CSS)  -> injected CSS: display:block; position:absolute; inset:0; z-index:-1; w/h 100%; contain:strict
│  ├─ div r0.0.1     cls="absolute inset-0 z-[2]"                      [underlay slot: rain]  (ABSENT DOM below 768px / low-tier: children r0.0.1.* not rendered; wrapper div may render empty)
│  │  └─ div r0.0.1.0   cls="hero-matrix-morph absolute inset-0" aria-hidden="true"
│  │     ├─ canvas r0.0.1.0.0  cls="hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full" data-animation-canvas="hero-matrix" aria-hidden="true"  (custom CSS: z-index:1; mix-blend-mode:screen)  width=1440 height=802 @1440x802 DPR1
│  │     └─ div    r0.0.1.0.1  cls="hero-matrix-fog pointer-events-none absolute inset-0" aria-hidden="true"  (custom CSS: z-index:2; background:linear-gradient(rgba(118,196,120,.16) 0%, rgba(118,196,120,.06) 24%, rgba(0,0,0,0) 44%))
│  ├─ div r0.0.2     cls="absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]" aria-hidden="true"   [vignette]
│  └─ div r0.0.3     cls="absolute inset-0 z-[4]"
│     └─ div r0.0.3.0   cls="hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center" aria-hidden="true"
│        └─ div r0.0.3.0.0  cls="absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto" style="aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)"
│           └─ svg r0.0.3.0.0.0  cls="h-full w-full" viewBox="0 0 29 32" fill="none" preserveAspectRatio="xMidYMid meet" aria-hidden="true" style="transform-origin:45.4% 50.3%"   -> docs/qa/sections/hero/svgs/0.svg (copy verbatim; 2 <path> + <defs><linearGradient id="bios-glance">)
│
└─ div   r0.1      cls="relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]"   [FOREGROUND]
   └─ div r0.1.0   cls="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10"
      ├─ div r0.1.0.0   cls="flex flex-col justify-end lg:col-span-7 lg:pb-[72px]"        [COLUMN A: headline]
      │  ├─ h1 r0.1.0.0.0   cls="text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl"
      │  │  ├─ span r0.1.0.0.0.0  cls="sr-only"  -> "Design new medicines from a prompt."   (screen-reader copy; this is why innerText shows the headline twice)
      │  │  └─ span r0.1.0.0.0.1  cls="block" aria-hidden="true"
      │  │     ├─ span.hero-row  r0.1.0.0.0.1.0  style="--row-delay:60ms"      ×3 rows (row delays 60 / 1102 / 2296 ms)
      │  │     │  └─ span.hero-row-clip r…1.0.0   (display:block; min-height:0; overflow:hidden; padding-bottom:.14em; margin-bottom:-.14em)
      │  │     │     └─ span.hero-row-inner r…1.0.0.0   (display:block)
      │  │     │        ├─ span cls="inline-block whitespace-nowrap"  ← one per WORD, words separated by a literal " " text node
      │  │     │        │  └─ span.hero-letter style="--letter-delay:60ms"  "D"   ×N letters (display:inline-block)
      │  │     │        └─ …
      │  │     row 1: "Design" "new" | row 2: "medicines" "from" | row 3: "a" "prompt."
      │  └─ p r0.1.0.0.1   cls="hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl"
      │        text nodes: "BIOS reads the literature, designs the binder," + " " + <br class="hidden tablet:block"> + "and builds it in the lab."
      └─ div r0.1.0.1   cls="flex flex-col justify-end lg:col-span-5 lg:pb-[40px]"        [COLUMN B: featured news]
         └─ div r0.1.0.1.0   cls="pointer-events-auto"
            └─ div r0.1.0.1.0.0   cls="w-full lg:ml-auto lg:max-w-sm"
               ├─ div r0.1.0.1.0.0.0   cls="mb-3"
               │  └─ span   cls="font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]"  "Featured news"   (rendered uppercase: FEATURED NEWS)
               └─ div r0.1.0.1.0.0.1   cls="flex items-stretch gap-2"
                  ├─ a r0.1.0.1.0.0.1.0   cls="group flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] p-2 backdrop-blur-md transition-colors hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]"  href=<slide.url> [target="_blank" rel="noreferrer" if slide.external]
                  │  └─ div r…0.0   cls="flex min-w-0 flex-1 items-start gap-3 hero-featured-in-right|hero-featured-in-left"  key={index}
                  │     ├─ div r…0.0.0  cls="relative aspect-square w-16 shrink-0 overflow-hidden rounded-md"
                  │     │  └─ img  cls="object-cover transition-transform duration-500 group-hover:scale-[1.04]"  alt=""  (next/image fill, sizes="128px", quality 90; abs-positioned inset 0, 100% x 100%)
                  │     └─ div r…0.0.1  cls="flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1"
                  │        ├─ span cls="line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]"   (title)
                  │        └─ span cls="line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]"   (excerpt; omitted if empty)
                  └─ div r0.1.0.1.0.0.1.1   cls="flex shrink-0 flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] backdrop-blur-md"   (only if slides > 1)
                     ├─ button r…1.1.0  type="button" aria-label="Next featured item"  cls="grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
                     │   └─ span aria-hidden="true"  "›"
                     ├─ span r…1.1.1  aria-hidden="true"  cls="h-px bg-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]"   (divider)
                     └─ button r…1.1.2  aria-label="Previous featured item"  (same cls)  └─ span aria-hidden="true"  "‹"
```

**Carousel data (verbatim from the page's RSC payload, `items`), n = 2:**

| # | title | excerpt | url | external | cover (Sanity, before next/image) | local asset in `clone/public/images/` |
|---|---|---|---|---|---|---|
| 0 | `Designing Medicine, One Binder at a Time` | `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.` | `/blog/designing-medicine-one-binder-at-a-time` | no | `.../7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` | `7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` (file is already the 1200x630 crop) |
| 1 | `Literature Agent` | `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` | `https://ai.bio.xyz/blog/introducing-bios` | **yes** (`target="_blank" rel="noreferrer"`) | `.../89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` | `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` (already 1200x630) |

(The payload also carries `meta` = `announcement · 06/26` / `Vision · ai.bio.xyz`; the hero does **not** render it.) Note the brief guessed slide 2 is "Introducing BIOS" - the visible title is **"Literature Agent"** (the href is the introducing-bios post). Slide 2's title is one line (card text column shows title 19.3px tall + excerpt at y+22.5), yet card height stays 94 px (see Grid/Flex - `min-h-[4.75rem]`).

---

#### Container

**Root `<section class="glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4">`** (`r0`)
- `display:block`, `position:relative`, `isolation:isolate` (own stacking context), width = viewport (1440/1024/768/390), **no** overflow set (visible), no min/max width, `background: var(--glass-stage-bg)` = `#050608` = `rgb(5,6,8)`, `color: var(--glass-stage-fg)` = `#c9d4e4`, `transition: background-color .3s, color .3s` (custom CSS `.glass-stage`).
- Height is **content-sized** = padding-top 12px + foreground box `r0.1` height; **there is no explicit section height**. Foreground box height = `clamp(540px, calc(100svh - 110px), 1080px)` (upgraded to `dvh` when `supports-[height:100dvh]`). Verified: 1440x900 -> section 802 (790+12); 1440x600 -> 552 (540 floor); 1440x1300 -> 1092 (1080 cap); 1920x1080 -> 982; 768x1024 -> 926; 390x844 -> 746; 390x500 -> 552.
- Padding: `pt-3` = 12 px top; horizontal `px-3` (12) / `tablet:px-8` (32, 800-1023) / `lg:px-4` (16, >= 1024). **Non-monotonic: 12 -> 32 -> 16.** No bottom padding on the section.
- Page context: `main.overflow-x-clip` clips the `w-screen` background layer's sub-pixel/scrollbar overhang. The section is at page y = 0 (under the fixed `nav`, z-30, 50 px tall; the hero reserves **no** top offset for it - the headline is bottom-anchored so nothing collides).

**Background layer `r0.0`** = `absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden pointer-events-none` + `hero-load-in` (`will-change: opacity` + running opacity animation => its own stacking context; `position:absolute`, `z-index:auto`). Computed at 1440: left 720, right -720, width 1440 (=100vw), height = section height (802), `overflow: hidden`. It is full-bleed to the viewport even though the section has side padding. It paints **below** the foreground (`r0.1` is `z-[5]`). Layer stack inside it, bottom -> top (all `absolute inset-0`, sizes = 1440x802 at 1440):

| z | node | content | blend / notes |
|---|---|---|---|
| 1 | `r0.0.0` > `r0.0.0.0` (`z-1`) > shader div > canvas | Paper-Shaders MeshGradient (WebGL2) | canvas z-index -1 inside `isolation:isolate` div; 2x backing store |
| 2 | `r0.0.1` > `.hero-matrix-morph` | rain `<canvas>` (z 1, `mix-blend-mode: screen`) + fog div (z 2) | wrapper opacity loops 0-1-0 every 24 s (creates a stacking context; the screen blend is resolved inside it) |
| 3 | `r0.0.2` | radial vignette `radial-gradient(ellipse 80% 70% at 50% 50%, color-mix(in srgb, #050608 28%, transparent), #050608)` | darkens edges, keeps center 28%-transparent-dark |
| 4 | `r0.0.3` > `.hero-symbol-backdrop` | blob-curve SVG, rotating | svg `mix-blend-mode: overlay`; `pointer-events-none` |

**Foreground box `r0.1`**: `relative z-[5] flex items-stretch`, height as above, padding `py-6 / phone:py-8 / tablet:py-10` = **24 (unreachable: `phone:` and `tablet:` together cover every width) -> effectively 32 px below 800, 40 px from 800 up**; horizontal `px-3 / tablet:px-8 / lg:px-4` = 12 / 32 / 16. It is a flex row with a single child (the grid), `items-stretch` so the grid fills its full content height (this matters below 1024, see Grid/Flex).

**Inner wrapper `r0.1.0`** (grid): `mx-auto w-full max-w-[1440px]`. Section gutter + box gutter stack: total side inset = 16+16 = **32 px @>=1024** (1440: grid x=32, w=1376; 1024: x=32, w=960), 32+32 = **64 px @800-1023** (900: grid x=64, w=772), 12+12 = **24 px @<800** (768: x=24, w=720; 390: x=24, w=342). `max-w-[1440px]` only bites above 1472 px viewport: at 1920 the grid is 1440 wide, centered at x=240 (cols 83.328 px).

---

#### Grid / Flex Config

**G1 - `r0.1.0` foreground grid.** `display:grid`.
- `< 1024` (`grid-cols-1`, `items-end`, `gap-y-12` = row-gap 48px, column-gap 0): `grid-template-columns: <container width>px` (1 col: 720 @768, 342 @390, 772 @900); **two implicit rows** (col A then col B stack in DOM order). Because `r0.1` is `items-stretch` and the grid has no explicit height, the **grid is stretched to the full foreground content height** (768: 850 = 914-64; 390: 670 = 734-64), and its `align-content: normal` **stretches both auto rows equally**: free space = 850 - 48 - (210.25 + 130) = 461.75, +230.875 each -> row 1 = **441.125**, row 2 = **360.875** @768; @390: 351.125 / 270.875. `items-end` bottom-aligns each item in its own row track. Result: the headline block ends at the bottom of the *first half* (@768: y 274.9 -> 485.2; @390: 184.9 -> 395.2), the carousel block sits at the bottom of the second row (ends at foreground padding edge: 894 @768, 714 @390).
- `>= 1024` (`lg:grid-cols-12 lg:items-stretch lg:gap-x-10`): 12 equal tracks with `column-gap: 40px`, `row-gap: 48px` (unused, 1 row). `gridTemplateColumns`: **1440 -> `78px x12`** (= (1376 - 11*40)/12), **1024 -> `43.328px x12`** ((960 - 440)/12), 1920 -> `83.328px x12`. `gridTemplateRows`: single row = full height (710 @1440/1024; 890 @1920). Both children `align-self: stretch`.
- Placement: A = `lg:col-span-7` (`grid-column: span 7 / span 7`; 786 px @1440, 543.328 @1024), B = `lg:col-span-5` (550 @1440, 376.656 @1024). B starts at x = 858 @1440 (= 32 + 786 + 40) and 615.3 @1024.

**F1 - column A `r0.1.0.0`**: `flex flex-col justify-end`; `lg:pb-[72px]` (padding-bottom 72 only >= 1024; none below). Children in order: `h1` then `p.hero-subtitle`. Bottom-anchored stack (the text block bottom = column bottom - 72 @lg: 762 - 72 = 690 @1440 = subtitle bottom 639.6 + 50.4).

**F2 - column B `r0.1.0.1`**: `flex flex-col justify-end`; `lg:pb-[40px]`; single child `.pointer-events-auto` (block) -> `w-full lg:ml-auto lg:max-w-sm` (block). At >= 1024 the carousel block is `max-width: 24rem = 384px`, right-aligned by `ml-auto` (computed `margin-left: 166px` @1440, x = 1024 -> 1408); at 1024 the column (376.656) is narrower than 384 so it fills it. Below 1024 it is `w-full` (full column width; @900: 718, i.e. the card + stepper span the whole width - `max-w-sm` is `lg:`-only).

**F3 - label row** `r0.1.0.1.0.0.0` `mb-3` (12 px): a block 24 px tall (inherits body line height 1.5 x 16 -> 24) containing the inline `span` 105.8x14 (11px/14.3px mono, letter-spacing 1.54px, uppercase) whose top is at row top + 6.

**F4 - carousel row** `r0.1.0.1.0.0.1`: `flex items-stretch gap-2` -> `column-gap: 8px`, height = 94 (stretched to the tallest child), width = block width (384 @1440).
- Card `a`: `flex min-w-0 flex-1 items-center` (`flex-basis: 0%`, grow 1, shrink 1, min-width 0), `p-2` (8px) + `border` (1px) + `rounded-xl` (computed **14px**, not Tailwind's default 12px) + `overflow:hidden` + `backdrop-filter: blur(12px)` (`backdrop-blur-md`). Width = block width - 8 - 46 = **330 @1440, 322.656 @1024, 666 @768, 288 @390** (@900 measured `[64,668,718,94]` = 772 - 8 - 46 = 718). Height 94 = 1+8 + 76 + 8+1.
  - Inner `div` (`hero-featured-in-right|left`): `flex min-w-0 flex-1 items-start gap-3` -> `column-gap: 12px`, 312x76 @1440 (card content box = 330 - 18 = 312), children top-aligned.
  - Thumb: `relative aspect-square w-16 shrink-0 overflow-hidden rounded-md` -> **64 x 64** (`rounded-md` computed **8px**, not Tailwind's default 6px - the site overrides the radius scale); `img` `object-cover`, absolute `inset:0`, 100% x 100%.
  - Text column: `flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1` -> `min-height: 76px` (this is what fixes the card at 94 px regardless of title line count), `row-gap: 4px`; width 236 @1440 (312 - 64 - 12), 228.656 @1024, 572 @768, 194 @390. Title `line-clamp-2` (`display:-webkit-box`... computed `flow-root`, `overflow:hidden`, 14px/19.25px, slide 0 = 2 lines = 38.5 px @1440/1024/390, 1 line = 19.25 @768); excerpt `line-clamp-2` 12px/16.5px, 33 px tall (2 lines) at y = title bottom + 4 (`gap-1`): 679.5 @1440 slide 0; on slide 1 (1-line title) it starts at 660.3 (title 19.3 + gap 4 above 637 -> 660.3) and card height stays 94. Excerpt text is always clamped to 2 lines with ellipsis (fixed text, ends "...").
- Stepper `div`: `flex shrink-0 flex-col overflow-hidden rounded-xl border ... backdrop-blur-md` -> **46 px wide** (44 + 2 borders; children `min-w-11` = 44), stretched to 94 tall. Children: button (`grid min-h-11 min-w-11 grow place-items-center px-2.5`, 44 x 45.5 each: (94 - 2 border - 1 divider) / 2 = 45.5), divider `span.h-px` 44x1, button. Glyph spans 5.3x16 (16px/16px), centered (button column track is 24px). Glyph `›` is at x 1382.3 (center of the 44px button + 1 border offset).

**F5 - h1 internals**: h1 is `display:block`; `span.block[aria-hidden]` contains 3 `.hero-row` (`display:grid; grid-template-rows:1fr` at rest, single column track = h1 width); `.hero-row-clip` = `display:block; min-height:0; overflow:hidden; padding-bottom:.14em; margin-bottom:-.14em` (= 8.4 px @60px font, 6.16 @44px: leaves room for descenders while rows abut with line-height 1 -> row pitch = 60 @1440/1024, **46.625** @768/390); `.hero-row-inner` block; words are `inline-block whitespace-nowrap` separated by a real space; letters `inline-block`. Row pitch measured: @1440 rows y = 435.6 / 495.6 / 555.6 (h1 h = 180); @768/390 h1 h = 139.875 (3 x 46.625). The sr-only sibling is `position:absolute; width:1px; height:1px; margin:-1px; overflow:hidden`.

---

#### Breakpoint Behavior

Tailwind variants used: `tablet:` = `@media (min-width: 800px)`, `phone:` = `@media (max-width: 799px)` (custom variant), `lg:` = `@media (min-width: 1024px)`.
Regimes of the four captured widths: **1440** = tablet + lg; **1024** = tablet + lg (1024 is exactly the `lg:` threshold, so `lg:` applies); **768** = **phone only** (768 < 800; neither `tablet:` nor `lg:`); **390** = phone only. Unsampled 800-1023 band (verified at 900x900) = `tablet:` without `lg:`.

| Aspect | 1440px (tablet+lg) | 1024px (tablet+lg) | 768px (phone) | 390px (phone) | 900px (tablet, no lg) [extra probe] |
|---|---|---|---|---|---|
| Viewport used for capture | 1440x900 | 1024x900 | 768x1024 | 390x844 | 900x900 |
| **Root height** (`100svh-110`, clamp 540-1080, +12) | **802** | **802** | **926** | **746** | 802 |
| Foreground box `r0.1` (x,y,w,h) | 16,12,1408,790 | 16,12,992,790 | 12,12,744,914 | 12,12,366,734 | 32,12,836,790 |
| Section `px` / box `px` / box `py` | 16 / 16 / 40 (`lg:px-4`,`lg:px-4`,`tablet:py-10`) | 16 / 16 / 40 | 12 / 12 / 32 (`px-3`, `px-3`, `phone:py-8`) | 12 / 12 / 32 | 32 / 32 / 40 (`tablet:px-8`) |
| Grid | 12 cols x 78 px, gap 40, 1 row 710 | 12 cols x 43.328 px, gap 40, 1 row 710 | **1 col 720**, 2 rows **441.125 + 360.875**, row-gap 48; grid 24,44,720,850 | 1 col 342, rows **351.125 + 270.875**; grid 24,44,342,670 | 1 col 772, rows 388.844 + 273.156; grid 64,52,772,710 |
| Col A (headline+sub) | 32,52,786,710 (span 7, pb 72) | 32,52,543.3,710 (pb 72) | 24,274.9,720,210.3 (bottom of row 1, no pb) | 24,184.9,342,210.3 | 64,195.1,772,245.7 |
| Col B (featured) | 858,52,550,710 (span 5, pb 40) | 615.3,52,376.7,710 | 24,764,720,130 (bottom of row 2) | 24,584,342,130 | 64,632,772,130 |
| Order / stacking | side by side; headline left (cols 1-7), card right (cols 8-12) | same | **stacked**: headline block mid-hero, card at bottom | stacked | stacked |
| h1 font (computed) | 60 / lh 60 / ls -1.8 | 60 / 60 / -1.8 | **44** / lh 46.64 / ls -1.32 (`phone:text-display-md`) | 44 / 46.64 / -1.32 | 56 (`tablet:text-display-lg`) |
| h1 box | 32,435.6,786,180 | 32,435.6,543.3,180 | 24,274.9,720,139.9 | 24,184.9,342,139.9 | 64,195.1,772,171.3 |
| Subtitle (mt, max-w, box) | mt 24 (`tablet:mt-6`), max 576 (`tablet:max-w-xl`), 32,639.6,576,50.4 | mt 24, max 576 (col 543.3 wins), 32,639.6,543.3,50.4 | mt **20** (`mt-5`), max **448** (`max-w-md`), 24,434.8,448,50.4 | mt 20, max 448 (col 342 wins), 24,344.8,342,50.4 | mt 24, max 576, 64,390.5,576,50.4 |
| `<br class="hidden tablet:block">` in subtitle | `display:block` (forces break after "binder,") | block | **`display:none`** (natural wrap: "...binder, and / builds it in the lab." @768; "...designs the / binder, and builds it in the lab." @390) | none | block |
| Carousel block | 1024,592,384,130 (`lg:max-w-sm` + `lg:ml-auto`) | 615.3,592,376.7,130 | 24,764,720,130 (full width) | 24,584,342,130 | 64,632,772,130 (full width) |
| Card `a` (x,y,w,h) | 1024,628,330,94 | 615.3,628,322.7,94 | 24,800,666,94 | 24,620,288,94 | 64,668,718,94 |
| Stepper (x,y,w,h) | 1362,628,46,94 | 946,628,46,94 | 698,800,46,94 | 320,620,46,94 | 790,668,46,94 |
| Card title lines (slide 0) | 2 (236 px col) | 2 (228.7) | **1** (572 px col; title 19.25 tall) | 2 (194) | 1 |
| Symbol box (`r0.0.3.0.0`) | `lg:h-[84%]` of 802 = 673.7 h x 610.5 w (aspect 29/32); x 442.8, y 62.1 | 610.5x673.7; x 234.8, y 62.1 | `w-[88vw]` = 675.8 (aspect) -> h 745.7; x 77.2, y 87.9 | 343.2x378.7; x 39.2, y 182.5 | 792 x 873.9 (88vw = 792); x 90.4, y -38.6 |
| Symbol box transform | `translate(-45.4%,-50.3%)` = (-277.2,-338.9) | same | (-306.8,-375.1) | (-155.8,-190.5) | - |
| Mesh canvas backing store | 2880 x 1604 | 2048 x 1604 | 1536 x 1852 (derived 2x926; measured 1536x1604 at 768x900) | 780 x 1492 | 1800 x 1604 |
| Rain canvas | present, 1440x802 (DPR1) | present 1024x802 | present 768x926 (>= 768 gate) | **absent from DOM** (JS `matchMedia("(max-width: 767px)")` -> low tier; `hero-matrix-morph/canvas/fog` not rendered - meta: elements 87 vs 84) | present |
| Elements whose `display` flips to none | - | - | `br` (hidden below `tablet:`) | `br` + rain subtree removed (not display:none, unmounted) | - |

Threshold checks (live): **rain canvas** absent at 767, present at 768 (JS breakpoint 768, *not* 800); `br`/`tablet:` flips at 799 -> 800 (`brDisp` none -> block, subtitle max-w 448 -> 576); `lg:` grid (12 cols) flips at 1023 -> 1024 (cols 1 -> 12).

Other viewport-height behavior: foreground box uses `svh`/`dvh` (viewport **height**), so section height changes with window height (see Container). Symbol size at lg is `84%` of that height (1440x600 -> 420.2x463.7; 1440x1300 -> 831.3x917.3).

---

#### Z-index / Position

Stacking contexts and z-order (top -> bottom within `section` [`isolate`]):

| Layer | Position | z-index | Stacking-context reason | pointer-events |
|---|---|---|---|---|
| Foreground `r0.1` | relative | **5** | z-index | default (auto) - covers the whole section; only the card/stepper are interactive; wrapper `r0.1.0.1.0` is `pointer-events-auto` (redundant but keep) |
| Background layer `r0.0` | absolute, `inset-y-0 left-1/2 -translate-x-1/2`, `w-screen` | auto | `will-change: opacity` + opacity animation (transform also present) | **none** (inherits to all bg descendants; each also has `pointer-events-none`) |
| `r0.0.3` symbol wrapper | absolute inset-0 | 4 | z-index | (children none) |
| `r0.0.2` vignette | absolute inset-0 | 3 | z-index | none (inherited) |
| `r0.0.1` rain wrapper | absolute inset-0 | 2 | z-index | none |
| `.hero-matrix-morph` | absolute inset-0 | auto | animated opacity | none |
| ...rain `<canvas>` | absolute inset-0 (h-full w-full) | 1 (custom CSS) | - | none; `mix-blend-mode: screen` |
| ...`.hero-matrix-fog` | absolute inset-0 | 2 (custom CSS) | - | none |
| `r0.0.0` mesh wrapper | absolute inset-0 | 1 | z-index | (children none) |
| `r0.0.0.0` mesh | absolute inset-0 | 1 (`z-1`) | - | none |
| shader div | relative (injected CSS) | auto | `isolation:isolate` | - |
| shader canvas | absolute inset-0 (injected CSS) | -1 | `contain: strict` | - |

Other position facts:
- Symbol box `r0.0.3.0.0`: `position:absolute; left:50%; top:50%` inside a `grid place-items-center` `absolute inset-0` layer (the grid centering is a no-op for the abs-pos child), sized by `h-[84%] w-auto` (>= 1024) or `w-[88vw] h-auto` (< 1024) + inline `aspect-ratio: 29 / 32`, then `transform: translate(-45.4%, -50.3%)` (asymmetric optical centering). The svg (100% x 100% of that box) rotates about `45.4% 50.3%` of its own box; rotated bounding box @1440 was 836.3 x 867.2 at x 328.2, y -22.7 (rotation-dependent, ignore for verification). `overflow` is hidden by the *layer* `r0.0`, so the rotating outline is clipped at the section edges.
- Fixed nav (`z-30`, `position:fixed; top:0; height:50px`) is above the hero; the hero's content never scrolls under it in a way that matters because the headline/card are bottom-anchored.
- **Blend modes depend on the wrappers:** `svg { mix-blend-mode: overlay }` sits inside `r0.0.3` (z-[4] stacking context) and the rain canvas `mix-blend-mode: screen` sits inside `.hero-matrix-morph` (animated-opacity stacking context) inside `r0.0.2`. Blending is therefore resolved within those isolated groups; **keep every wrapper `div` exactly as listed** - flattening them changes what these blend against (mesh underneath) and changes the look.
- `overflow`: bg layer `overflow:hidden`; card `a` `overflow:hidden` (+`rounded-xl`), thumb wrapper `overflow:hidden` (+`rounded-md`), stepper `overflow:hidden`; `.hero-row-clip` `overflow:hidden`; titles/excerpts clamp with `overflow:hidden`.

---

#### Measured geometry

Root-relative coordinates (section top-left = 0,0; page y = root y because the section starts at page y 0). Sources: `elements.<vw>.jsonl` `rect`.

**1440 x 900 (section 1440 x 802)**

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section `r0` | 0 | 0 | 1440 | 802 |
| bg layer `r0.0` (and each `absolute inset-0` child) | 0 | 0 | 1440 | 802 |
| mesh canvas `r0.0.0.0.0.0` (backing 2880x1604) | 0 | 0 | 1440 | 802 |
| rain canvas `r0.0.1.0.0` (backing 1440x802) | 0 | 0 | 1440 | 802 |
| symbol box `r0.0.3.0.0` | 442.8 | 62.1 | 610.5 | 673.7 |
| foreground `r0.1` | 16 | 12 | 1408 | 790 |
| grid `r0.1.0` | 32 | 52 | 1376 | 710 |
| col A `r0.1.0.0` | 32 | 52 | 786 | 710 |
| h1 `r0.1.0.0.0` | 32 | 435.6 | 786 | 180 |
| row 1 / 2 / 3 (`hero-row`) | 32 | 435.6 / 495.6 / 555.6 | 786 | 60 each |
| row 1 words: "Design" / "new" | 32 / 238.5 | 435.6 | 193.3 / 119.8 | 60 |
| row 2 words: "medicines" / "from" | 32 / 327.8 | 495.6 | 282.5 / 129.8 | 60 |
| row 3 words: "a" / "prompt." | 32 / 78.4 | 555.6 | 33.2 / 217.8 | 60 |
| subtitle `r0.1.0.0.1` | 32 | 639.6 | 576 | 50.4 (2 lines x 25.2) |
| col B `r0.1.0.1` | 858 | 52 | 550 | 710 |
| carousel wrapper `r0.1.0.1.0` | 858 | 592 | 550 | 130 |
| carousel block `r0.1.0.1.0.0` | 1024 | 592 | 384 | 130 |
| label row / label span | 1024 / 1024 | 592 / 598 | 384 / 105.8 | 24 / 14 |
| carousel row `...1` | 1024 | 628 | 384 | 94 |
| card `a` | 1024 | 628 | 330 | 94 |
| card inner div | 1033 | 637 | 312 | 76 |
| thumb | 1033 | 637 | 64 | 64 |
| text column | 1109 | 637 | 236 | 76 |
| title (slide 0, 2 lines) | 1109 | 637 | 236 | 38.5 |
| excerpt (slide 0) | 1109 | 679.5 | 236 | 33 |
| title / excerpt (slide 1, 1-line title) | 1109 | 637 / 660.3 | 236 | 19.3 / 33 |
| stepper | 1362 | 628 | 46 | 94 |
| next button / divider / prev button | 1363 | 629 / 674.5 / 675.5 | 44 | 45.5 / 1 / 45.5 |
| glyph spans `›` / `‹` | 1382.3 | 643.8 / 690.3 | 5.3 | 16 |

Vertical anchors to assert: col A text block bottom = 690 (= 762 - 72); card row bottom = 722 (= 762 - 40); foreground content bottom edge = 762 = 802 - 40 (py).

**1024 x 900 (section 1024 x 802)** - same y values as 1440; x/w differ: grid 32,52,960,710; col A 32,52,543.3,710; h1 32,435.6,543.3,180; subtitle 32,639.6,543.3,50.4; col B 615.3,52,376.7,710; card 615.3,628,322.7,94; stepper 946,628,46,94; thumb 624.3,637,64,64; text col 700.3,637,228.7,76; symbol 234.8,62.1,610.5,673.7.

**768 x 1024 (section 768 x 926)**

| Element | x | y | w | h |
|---|---|---|---|---|
| foreground `r0.1` | 12 | 12 | 744 | 914 |
| grid `r0.1.0` (rows 441.125 + 360.875) | 24 | 44 | 720 | 850 |
| col A | 24 | 274.9 | 720 | 210.3 |
| h1 (rows at y 274.9 / 321.5 / 368.1, 46.625 each) | 24 | 274.9 | 720 | 139.9 |
| subtitle | 24 | 434.8 | 448 | 50.4 |
| col B / carousel block | 24 | 764 | 720 | 130 |
| label span | 24 | 770 | 105.8 | 14 |
| carousel row | 24 | 800 | 720 | 94 |
| card | 24 | 800 | 666 | 94 |
| thumb | 33 | 809 | 64 | 64 |
| text column | 109 | 809 | 572 | 76 |
| title (1 line) / excerpt | 109 | 809 / 832.3 | 572 | 19.3 / 33 |
| stepper | 698 | 800 | 46 | 94 |
| symbol box | 77.2 | 87.9 | 675.8 | 745.7 |

**390 x 844 (section 390 x 746)**

| Element | x | y | w | h |
|---|---|---|---|---|
| foreground `r0.1` | 12 | 12 | 366 | 734 |
| grid (rows 351.125 + 270.875) | 24 | 44 | 342 | 670 |
| col A | 24 | 184.9 | 342 | 210.3 |
| h1 (rows y 184.9 / 231.5 / 278.1) | 24 | 184.9 | 342 | 139.9 |
| subtitle (2 lines) | 24 | 344.8 | 342 | 50.4 |
| col B / carousel block | 24 | 584 | 342 | 130 |
| card | 24 | 620 | 288 | 94 |
| thumb | 33 | 629 | 64 | 64 |
| text column | 109 | 629 | 194 | 76 |
| title (2 lines) / excerpt | 109 | 629 / 671.5 | 194 | 38.5 / 33 |
| stepper | 320 | 620 | 46 | 94 |
| symbol box | 39.2 | 182.5 | 343.2 | 378.7 |

Extra check points: 900x900 col A 64,195.1,772,245.7 and card 64,668,718,94; 1920x1080: section 1920x982, grid 240,52,1440,890, col A 240,52,823.3,890, h1 240,615.6,823.3,180, card 1296,808,330,94, stepper 1634,808,46,94.

Timeline to assert (1440x900): subtitle opacity 0 until 1.5 s -> 1 at 2.1 s; h1 finished 3.0 s; bg layer opacity 1 at 2.6 s; card slides in 0-0.62 s at load.

---

#### Anti-patterns to avoid

- **Do not give the section a fixed height** (`802px`, `100vh`, `min-h-screen`). Section = `12px + clamp(540px, calc(100svh - 110px), 1080px)` with the `supports-[height:100dvh]` `dvh` override on the foreground box; there is no `min-h` on the section itself.
- **Do not build the < 1024 layout as a plain `flex-col`/`gap`**. It is a 1-column grid with two auto rows that **stretch equally** to fill the box, `items-end` per row: the headline block sits at the bottom of the *first half* of the hero (mid-screen), not glued above the carousel. Keep `grid grid-cols-1 items-end gap-y-12` and let `r0.1` be `flex items-stretch`.
- **Do not reflow the headline.** It is 3 fixed rows ("Design new" / "medicines from" / "a prompt.") at every width; words are `inline-block whitespace-nowrap`. Do not use `text-wrap`/max-width tricks or `<br>`; 44 px font makes "medicines from" fit in 342 px.
- **Do not animate the headline with opacity/transform only.** Rows collapse via `grid-template-rows: 0fr -> 1fr` (so the h1 grows upward from the bottom-anchored column); reproduce the exact keyframes, `will-change`, fill-mode `both` and the 60 / 1102 / 2296 ms row delays, and letter delays `60 + 38i + 700r` ms.
- **Do not flatten or reorder the background wrappers** (`z-[1]`..`z-[4]` divs, `hero-load-in` layer, `hero-matrix-morph`): blend modes (`overlay`, `screen`) resolve inside them. Do not add `isolation`, `filter`, `mix-blend-mode`, or `opacity` to any other node.
- **Do not put the background inside the padded container or clip it to the section gutters**: it is `left-1/2 w-screen -translate-x-1/2` (full-bleed); `<main>` needs `overflow-x: clip`.
- **Do not use `pointer-events` on the background** (whole layer is `pointer-events-none`); do not add pointer-tracking to canvases (none in the original).
- **Do not show `/hero-matrix-field.png`** as an `<img>`/CSS background - it is only sampled (160x90) for colors.
- **Do not mount the rain canvas below 768 px** or on low-tier devices; **do not mount it via CSS `hidden`** at 390 (DOM is absent). The JS gate is `max-width: 767px` (not the 800 `phone:` breakpoint).
- **Do not use `lg:max-w-sm` below 1024**: at 800-1023 and < 800 the card+stepper row is full-width (`w-full`).
- **Do not fix the card height or row heights.** Card = 94 px comes from `p-2` + border + inner `min-h-[4.75rem]` (76 px) - it stays 94 whether the title is 1 or 2 lines. Stepper buttons are `grow` with `min-h-11 min-w-11` (45.5 each).
- **Do not add autoplay, pause-on-hover, swipe, dots, or arrow-key handling** to the carousel. It is 2 slides, click-only, wrap-around via modulo, with remount-driven `hero-featured-in-right|left` (0.62 s). The stepper only renders when `n > 1`.
- **Do not replace the `<br class="hidden tablet:block">`** with a static break: below 800 it must not break.
- **Do not use `vh` in the symbol** `84%` (it is 84% of the *layer height*, i.e. of the section), and keep `w-[88vw]` (vw) below 1024.
- Do not swap the mesh for a static CSS gradient/PNG if you want parity - it is a live WebGL2 MeshGradient with JS-driven colors; a static fallback is acceptable only for `prefers-reduced-motion` (source renders a single static color set at `t = accumulated`).

---

### Flags for merge

1. **Breakpoint regime correction:** the dispatch brief says 768 is above `tablet:`. It is not (`tablet:` >= 800). 768 and 390 both use `phone:`; verified padding 12/py 32/44px h1/hidden `br`/subtitle `max-w-md`. Other agents should key their 768 rows on the phone regime.
2. **Tokens the clone does not have yet** (`clone/src/app/globals.css` only defines the three `--font-*`): `text-display`, `text-display-md` (44/46.64/-1.32), `text-display-lg` (56 @900), `text-display-xl` (60/60/-1.8), `font-display` (the source's twkEverett family; the clone's `font-heading` = Space Grotesk stand-in should back it), `text-body-lg` (18/25.2, overridden by `leading-[1.4]`), `text-label-mono` (11/14.3, ls 1.54), and the `--glass-stage-*` vars: `--glass-stage-bg #050608`, `--glass-stage-fg #c9d4e4`, `--glass-stage-muted color-mix(in srgb,#c9d4e4 48%,transparent)` (from `docs/qa/styles.json` lines 74-76). Also the `.glass-stage`, `.hero-*` rules and 8 `@keyframes` from `docs/qa/sections/hero/custom-css.css` / `anims.json` (custom-css.css shows some `@media` blocks unclosed by the extractor - the intent is clear from the semantics above; the light-theme `[data-theme="light"]` variants can be dropped if the clone is dark-only).
3. **New dependency needed:** the mesh is `@paper-design/shaders-react`-style `MeshGradient` (not in `clone/package.json`; version [UNVERIFIED] - look it up via exa/ask, don't guess) or a hand-written WebGL2 fragment shader. Same for framer-motion-style `useInView` (can be a 10-line IntersectionObserver).
4. **Rain/mesh drawing detail is only summarized here** (Mechanism notes). Components/Colors agents own exact drawing/colors; the important layout-owned facts are: canvases fill the 100vw layer, mesh backing store 2x CSS px, rain backing store = CSS px x min(DPR, 1.5 high / 1.25 medium), mount gate (>= 768 px and capable device), activity gate (`data-animation-active`) pauses CSS + JS + SMIL.
5. **`mix-blend-mode` groups:** overlay (svg) and screen (rain canvas) rely on the isolated wrapper stacking contexts; do not simplify the DOM (see Z-index / Position).
6. **Carousel:** 2 slides only in the clone data; slide 2 title is "Literature Agent" (href = introducing-bios, external, new tab). The local images in `clone/public/images/` are already the 1200x630 Sanity crops (verified with PIL), so plain `object-cover` in the 64x64 box reproduces the source. Slide 2 image file: `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp`.
7. **Hrefs:** slide 1 `/blog/designing-medicine-one-binder-at-a-time` (per common.md rule, map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time if the route doesn't exist); slide 2 already absolute.
8. **`<main>` must be `overflow-x: clip`** (`flex w-full flex-1 flex-col overflow-x-clip`) so the `w-screen` bg layer doesn't create horizontal scroll when a classic scrollbar makes `100vw` > `clientWidth` (not observable in headless; behavior inferred from the source class and main's computed `overflow-x: clip`).
9. **Not verified:** exact IntersectionObserver edge (threshold 0 => "any pixel visible", confirmed at scrollY 500 = true / 1200 = false, not bisected); real-GPU mesh frame pacing (headless SwiftShader delivered ~1 frame / 2.4 s); the rain visual at `medium` tier vs `high` (extraction machine = high); tablet band 800-1023 was probed only at 900 and 800/799 (thresholds), not with screenshots. Radii are computed values from the data (card/stepper `rounded-xl` = 14px, thumb `rounded-md` = 8px) - the clone's `--radius-*` theme must map these (Tailwind defaults would give 12/6).
10. **Extraction artefact:** `elements.1440.jsonl` omits `zIndex: 1` for `r0.0.0`/`r0.0.0.0` (extractor drops a "1" value); live `getComputedStyle` confirmed both are `z-index: 1`.
11. **Analytics:** both carousel buttons and the card fire `captureEvent(...)` in the source (`HeroCarouselNavigated`, `FeaturedNewsClicked`); no visual effect - omit.

---

# Typography

### Typography — Hero

> Unit: `#hero > section.glass-stage` (`aria-label="Hero"`), 802px tall @1440.
> Sources: `docs/qa/sections/hero/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, `docs/qa/sections/_fonts.json`, `docs/qa/styles.json`, plus isolated Playwright runs against the live site (stylesheet `cssRules` dump, computed styles at 1440/1024/900/800/799/768/390/375/360, `Range`-rect line-break extraction, carousel click-through, font-face width tests). Scratch scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/hero-typography/`.
> Every text node in the hero inherits `color: var(--glass-stage-fg)` = `#c9d4e4` = `rgb(201, 212, 228)` from `.glass-stage` (`custom-css.css`). The only other text color is `--glass-stage-muted` = `color-mix(in srgb, #c9d4e4 48%, transparent)` (computed: `color(srgb 0.788235 0.831373 0.894118 / 0.48)`, i.e. `rgba(201, 212, 228, 0.48)`).
> Global text rendering: `html.antialiased` (`-webkit-font-smoothing: antialiased`; the clone's `layout.tsx` already has `antialiased`). No `font-feature-settings`, `font-variation-settings`, `font-variant-numeric`, `text-rendering`, `hyphens`, `word-break` or `text-shadow` anywhere in the hero (all `normal`/`auto`/`none` — verified on h1, subtitle, label, title, excerpt, glyphs).

#### Type Scale (exact computed values, 1440px)

One row per distinct text style. All rows: `text-transform: none` unless stated, `text-decoration: none`, `font-style: normal`, `text-align: start` unless stated.

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **H1** `r0.1.0.0.0` (`<h1>`); its sr-only span `r0.1.0.0.0.0` (same stack, `clip-path: inset(50%)`); every `.hero-letter` span under `r0.1.0.0.0.1.*` inherits the identical stack | "Design new medicines from a prompt." (sr-only) / "Design new" · "medicines from" · "a prompt." (visual, 3 rows) | `text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl` | 60px | 300 (renders the 400 face, see Font Families) | 60px (1.0) | -1.8px (-0.03em) | none | rgb(201, 212, 228) | twkEverett (`TWKEverett_Regular.otf`, weight-400 face) |
| **Subtitle** `r0.1.0.0.1` (`<p>`) | "BIOS reads the literature, designs the binder, and builds it in the lab." | `hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl` | 18px | 400 | 25.2px (1.4) | normal | none | rgb(201, 212, 228) | Geist |
| **Eyebrow label** `r0.1.0.1.0.0.0.0` (`<span>`) | "Featured news" (renders "FEATURED NEWS") | `font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]` | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | color(srgb 0.788235 0.831373 0.894118 / 0.48) | Red Hat Mono |
| **Card title** `r0.1.0.1.0.0.1.0.0.1.0` (`<span>`, slide 1; slide 2 uses the identical classes) | "Designing Medicine, One Binder at a Time" | `line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]` | 14px | 600 | 19.25px (1.375) | normal | none | rgb(201, 212, 228) | Geist |
| **Card excerpt** `r0.1.0.1.0.0.1.0.0.1.1` (`<span>`) | "Announcing a pipeline that designs a…" | `line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]` | 12px | 300 | 16.5px (1.375) | normal | none | color(srgb 0.788235 0.831373 0.894118 / 0.48) | Geist |
| **Stepper glyphs** `r0.1.0.1.0.0.1.1.0.0` (`›`) and `r0.1.0.1.0.0.1.1.2.0` (`‹`), each an `aria-hidden` `<span>` in a `<button>` | "›" / "‹" | (span has no class) — parent button: `grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` | 16px | 400 | 16px (`leading-none`) | normal | none | rgb(201, 212, 228) | Geist; `text-align: center`; glyph box 5.297px x 16px |

Cross-check arithmetic: 60 x 1.0 = 60; 18 x 1.4 = 25.2; 11 x 1.3 = 14.3 and 11 x 0.14 = 1.54; 14 x 1.375 = 19.25; 12 x 1.375 = 16.5. `-webkit-text-fill-color` shows up in the extract for the two muted elements but is only the reflection of `color` (no gradient / `background-clip:text` anywhere).

Measured 1440 geometry of the H1 rows (rest state, TWK Everett Regular, 60px, -1.8px tracking) — useful to judge the stand-in font:

| Row | Word widths (px) | Row content width | Space Grotesk 300/400 @60px/-1.8px (measured in isolation) |
|---|---|---|---|
| 1 "Design new" | Design 193.297 · new 119.8 | 326.3 (x 32 -> 358.3) | 314.6 / 314.1 |
| 2 "medicines from" | medicines 282.5 · from 129.8 | 425.6 (x 32 -> 457.6) | 422.0 / 421.8 |
| 3 "a prompt." | a 33.2 · prompt. 217.8 | 264.2 (x 32 -> 296.2) | 261.7 / 262.7 |

The word gap is 13.2px (space advance 15px minus 1.8px tracking). The stand-in is 11.7 / 3.6 / 2.5px narrower per row — no tracking compensation is needed.

#### Font Families

- **twkEverett** (`--bios-font-display`, class `font-display`) -> project **`font-heading`** (Space Grotesk stand-in): the H1 only (`r0.1.0.0.0` and its sr-only/visual children). Computed stack (verbatim): `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Fallback face `twkEverett Fallback` = `local("Arial")` with `size-adjust: 109.91%; ascent-override: 91.9%; descent-override: 19.2%; line-gap-override: 0%`.
  - **Weight caveat (verified):** `_fonts.json` shows only two `@font-face` rules for twkEverett: weight **400** (`TWKEverett_Regular-s.p.76f6cc7e.otf`) and weight **700** (Bold). There is no 300 face. Width test of "medicines from" at 60px/-1.8px: weight 300 = 423.547px, 400 = 423.547px, 500 = 423.547px, 700 = 445.563px, so `font-light` (300) **renders the Regular 400 face** (no synthesis; `font-synthesis: weight style small-caps` only synthesizes bolder). Visually the source headline is Regular-weight. Space Grotesk in the clone is a variable 300-700 font, so `font-heading font-light` would render a true Light and look thinner than the source. See Flags.
- **Geist** (`--bios-font-sans`, default `font-sans`): subtitle, card title, card excerpt, stepper glyphs `›` `‹` (U+203A / U+2039, inside Geist's latin subset U+2000-206F). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Variable font (`100 900`), so 300 / 400 / 600 are genuine weights. `Geist Fallback` = `local("Arial")`, `size-adjust: 104.76%; ascent-override: 95.94%; descent-override: 28.16%`.
- **Red Hat Mono** (`--bios-font-mono`, `font-mono`): only the "Featured news" eyebrow. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Advance width 0.6em (13 chars x (6.6 + 1.54) = 105.8px, matching the measured rect). `Red Hat Mono Fallback` = `local("Arial")`, `size-adjust: 134.59%`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`: all `normal` on every text element in the unit (verified). `font-optical-sizing: auto`, `font-kerning: auto`, `font-stretch: 100%`.
- The section contains no numerals-as-design-elements (no stat numbers, no tabular figures); the only digits are "$7" in the slide-1 excerpt.

#### CSS Variables / tokens

Resolved on `:root` (`docs/qa/styles.json` -> `css_custom_properties`, re-read live):

| Token | Resolved value |
|---|---|
| `--glass-stage-bg` | `#050608` |
| `--glass-stage-fg` | `#c9d4e4` |
| `--glass-stage-muted` | `color-mix(in srgb, #c9d4e4 48%, transparent)` |
| `--bios-font-sans` | `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` |
| `--bios-font-mono` | `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace` |
| `--bios-font-display` (= `--font-display`) | `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` |
| `--font-weight-light / -normal / -semibold` | 300 / 400 / 600 |
| `--leading-snug` | 1.375 |

Source custom utilities used by this unit (read from the live stylesheet `@layer utilities`, exact rules):

```css
.font-display      { font-family: var(--bios-font-display); }
.text-display      { font-size: 2.375rem;  line-height: var(--tw-leading,1.06); letter-spacing: var(--tw-tracking,-.03em); } /* 38px */
@media (min-width: 390px)  { .phone\:text-display-md  { font-size: 2.75rem; line-height: var(--tw-leading,1.06); letter-spacing: var(--tw-tracking,-.03em); } } /* 44px */
@media (min-width: 800px)  { .tablet\:text-display-lg { font-size: 3.5rem;  line-height: var(--tw-leading,1.02); letter-spacing: var(--tw-tracking,-.03em); } } /* 56px */
@media (min-width: 64rem)  { .lg\:text-display-xl     { font-size: 3.75rem; line-height: var(--tw-leading,1);    letter-spacing: var(--tw-tracking,-.03em); } } /* 60px */
.text-body-lg      { font-size: 1.125rem;  line-height: var(--tw-leading,1.65); }                                              /* 18px; overridden by leading-[1.4] */
.text-label-mono   { font-size: 0.6875rem; line-height: var(--tw-leading,1.3);  letter-spacing: var(--tw-tracking,.14em); }   /* 11px */
.leading-snug      { --tw-leading: var(--leading-snug); line-height: var(--leading-snug); }
.line-clamp-2      { -webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden; }
.sr-only           { clip-path: inset(50%); white-space: nowrap; border-width: 0; width: 1px; height: 1px; margin: -1px; padding: 0; position: absolute; overflow: hidden; }
```

None of `text-display*`, `text-body-lg`, `text-label-mono` exist in `clone/src/app/globals.css` (it only defines `--font-heading`). Either add them as `@utility` blocks with the exact values above, or use the arbitrary-value mapping below (both give identical computed values):

| Source class | Clone-ready equivalent (arbitrary values) |
|---|---|
| `font-display` | `font-heading` |
| `text-display` | `text-[38px] leading-[1.06] tracking-[-0.03em]` |
| `phone:text-display-md` | `text-[44px] leading-[1.06] tracking-[-0.03em]` (from 390px up, see Flags re: `phone:` semantics) |
| `tablet:text-display-lg` | `tablet:text-[56px] tablet:leading-[1.02] tablet:tracking-[-0.03em]` |
| `lg:text-display-xl` | `lg:text-[60px] lg:leading-[1] lg:tracking-[-0.03em]` |
| `text-body-lg leading-[1.4]` | `text-[18px] leading-[1.4]` |
| `text-label-mono` | `text-[11px] leading-[1.3] tracking-[0.14em]` |

`tracking` is in `em`, so it scales with the size: 38 -> -1.14px, 44 -> -1.32px, 56 -> -1.68px, 60 -> -1.8px (all measured).

#### Responsive Type Changes

Source breakpoints (from the compiled stylesheet, verified): `phone:` = `@media (min-width: 390px)`, `tablet:` = `@media (min-width: 800px)`, `lg:` = `@media (min-width: 64rem)` (1024px). All are min-width, mobile-first.

| Element | 1440 | 1024 | 768 | 390 | Responsible classes |
|---|---|---|---|---|---|
| H1 (`r0.1.0.0.0` + letters) | 60px / 300 / 60px / -1.8px | 60px / 300 / 60px / -1.8px | 44px / 300 / 46.64px / -1.32px | 44px / 300 / 46.64px / -1.32px | `text-display phone:text-display-md tablet:text-display-lg lg:text-display-xl` |
| Subtitle (`r0.1.0.0.1`) | 18px / 400 / 25.2px / normal; box 576 wide, `mt` 24px | same size; box 543.328 wide (col-span-7 is narrower than max-w-xl 576) | 18px / 400 / 25.2px; box 448 wide (`max-w-md`), `mt` 20px | same size; box 342 wide (container-limited), `mt` 20px | `mt-5 max-w-md ... tablet:mt-6 tablet:max-w-xl` |
| Eyebrow label | 11 / 400 / 14.3 / 1.54, uppercase | identical | identical | identical | none |
| Card title | 14 / 600 / 19.25; box 236 wide | 14 / 600 / 19.25; box 228.656 | 14 / 600 / 19.25; box 572 | 14 / 600 / 19.25; box 194 | none (only width changes) |
| Card excerpt | 12 / 300 / 16.5; box 236 | 12 / 300 / 16.5; box 228.656 | 12 / 300 / 16.5; box 572 | 12 / 300 / 16.5; box 194 | none (only width changes) |
| Stepper glyphs | 16 / 400 / 16 | identical | identical | identical | none |

Off-sample widths measured live (Playwright, `window.innerWidth` asserted), because the H1 has two more steps than the four sampled viewports show:

| viewport | H1 font-size / line-height / letter-spacing | H1 box height (3 rows) |
|---|---|---|
| 360 and 375 (below 390) | 38px / 40.28px / -1.14px (`text-display` base) | 80.5 |
| 390 to 799 | 44px / 46.64px / -1.32px | 139.9 (3 x 46.64) |
| 800 to 1023 | **56px / 57.12px / -1.68px** (`tablet:text-display-lg`) | 171.4 (3 x 57.12) |
| 1024 and up | 60px / 60px / -1.8px | 180 (3 x 60) |

Line-break behavior (extracted with per-character `Range` rects; first two lines are the visible ones for clamped text; the clamped line ends in `…`):

| Text | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| H1 rows | fixed 3 rows on every width: "Design new" / "medicines from" / "a prompt." (each word wrapper is `inline-block whitespace-nowrap`; rows are block-level, so they never reflow) | same | same | same |
| Subtitle | "BIOS reads the literature, designs the binder," / "and builds it in the lab." (forced by `<br class="hidden tablet:block">`, shown at >= 800) | same | "BIOS reads the literature, designs the binder, and" / "builds it in the lab." (br hidden, natural wrap in 448px) | "BIOS reads the literature, designs the" / "binder, and builds it in the lab." |
| Slide 1 title | "Designing Medicine, One Binder at" / "a Time" | "Designing Medicine, One Binder" / "at a Time" | 1 line: "Designing Medicine, One Binder at a Time" | "Designing Medicine, One" / "Binder at a Time" |
| Slide 1 excerpt (visible lines) | "Announcing a pipeline that designs a" / "therapeutic peptide binder in under an ho…" (ellipsis position read from `shot-1440-r0.png`) | "Announcing a pipeline that designs a" / "therapeutic peptide binder in under an…" | "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the" / "autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and…" | "Announcing a pipeline that designs" / "a therapeutic peptide binder in…" |
| Slide 2 title ("Literature Agent") | 1 line | 1 line | 1 line | 1 line |
| Slide 2 excerpt (visible lines) | "Today we're launching BIOS, a powerful AI" / "Scientist. BIOS coordinates specialized…" | same as 1440 | "Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature" / "search and data analysis, planning and executing multi-step research workflows while you steer." (fits in 2 lines, no ellipsis) | "Today we're launching BIOS, a" / "powerful AI Scientist. BIOS…" |

At 800-1023 the card spans the whole row (like 768), so the title is 1 line and the excerpt runs 2 long lines (900px: "...and the autonomous " / "robotic lab ... idea and experiment." with no clamp needed for slide 1 at that width).

#### Text Treatments

- **text-transform / letter-spaced eyebrow:** only "Featured news" -> `uppercase` (source DOM string is mixed case; CSS renders "FEATURED NEWS"), tracking +0.14em (1.54px), 11px Red Hat Mono, muted 48% color. Every other text is `none`.
- **Tight display tracking:** H1 -0.03em at every size (-1.14 / -1.32 / -1.68 / -1.8px). Subtitle, card title and excerpt have `letter-spacing: normal`.
- **`text-wrap: pretty`:** H1 (`text-pretty`) and subtitle (`text-pretty`). Computed `textWrap: pretty` (the H1 rows and letters compute `nowrap pretty`). No `balance`. No `max-width` in `ch`: subtitle is capped in rem (`max-w-md` = 28rem = 448px, `tablet:max-w-xl` = 36rem = 576px).
- **Line clamp:** card title and excerpt both `line-clamp-2` (`-webkit-line-clamp: 2; -webkit-box-orient: vertical; display: -webkit-box; overflow: hidden`; Chromium reports computed `display: flow-root`). Slide-1 title occupies 2 lines (38.5px) at 1440/1024/390 and 1 line (19.25px) at 768; slide-2 title is always 1 line (19.25px). Excerpt is always clamped to exactly 2 lines (33px); underlying text is 6 lines (slide 1) / 5 lines (slide 2) at 1440. The text column has `min-h-[4.75rem]` (76px).
- **H1 duplicated in `innerText` (answered):** the `<h1>` contains (a) `<span class="sr-only">Design new medicines from a prompt.</span>` (accessible name; 1px clipped box at `x 31, y 434.6`) and (b) `<span aria-hidden="true" class="block">` holding the visual, split copy: 3 `.hero-row` > `.hero-row-clip` > `.hero-row-inner` > word wrappers (`inline-block whitespace-nowrap`, separated by a literal single space text node `</span> <span ...>`) > one `.hero-letter` `<span>` per glyph. `innerText` therefore returns the sentence once from the sr-only span and once per row.
- **Per-letter reveal (CSS-only, no JS timing; delays are inline custom properties):**
  - `.hero-row { display:grid; grid-template-rows:1fr }`; under `@media (prefers-reduced-motion: no-preference)` it becomes `grid-template-rows:0fr; animation: hero-row-open 0.46s cubic-bezier(0.22,1,0.36,1) var(--row-delay,0s) both` (keyframe: `100% { grid-template-rows: 1fr }`, `will-change: grid-template-rows`).
  - `.hero-row-clip { min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden }` (the 0.14em = 8.4px @60px keeps descenders of "g" / "p" from being clipped: clip box 68.4px tall, net row height 60px).
  - `.hero-row-inner { display:block }`; no-preference: `transform: translateY(0.5em); animation: hero-row-rise 0.46s cubic-bezier(0.22,1,0.36,1) var(--row-delay,0s) both` (keyframe `100% { transform: translateY(0px) }`, `will-change: transform`).
  - `.hero-letter { display:inline-block }`; no-preference: `opacity:0; transform: translateY(0.6em); animation: hero-letter-rise 0.44s cubic-bezier(0.22,1,0.36,1) var(--letter-delay,0s) both` (keyframe `100% { opacity:1; transform: translateY(0px) }`, `will-change: transform, opacity`).
  - Delay rule (all 30 non-space glyphs, index n = 0..29 across the whole headline; verified against every inline `--letter-delay`): `--letter-delay = 60ms + 38ms x n + 700ms x rowIndex`; `--row-delay` = the first letter's delay of that row. Row delays: **60ms / 1102ms / 2296ms**. Row 1: D 60, e 98, s 136, i 174, g 212, n 250, n 288, e 326, w 364. Row 2: m 1102, e 1140, d 1178, i 1216, c 1254, i 1292, n 1330, e 1368, s 1406, f 1444, r 1482, o 1520, m 1558. Row 3: a 2296, p 2334, r 2372, o 2410, m 2448, p 2486, t 2524, `.` 2562. Last glyph finishes at 2562 + 440 = 3002ms.
  - `prefers-reduced-motion: reduce`: none of the above applies (letters/rows render immediately at rest).
- **Subtitle reveal:** `.hero-subtitle { animation: hero-subtitle-in 0.6s ease-out var(--subtitle-delay,1.5s) both; will-change: opacity }` (`0% { opacity:0 } 100% { opacity:1 }`); `--subtitle-delay` is not set anywhere, so 1.5s; reduced-motion: none.
- **Card text motion:** the card content wrapper (`div.hero-featured-in-right`, thumbnail + title + excerpt together, `r0.1.0.1.0.0.1.0.0`) animates `0.62s cubic-bezier(0.65,0,0.35,1) both`: `hero-featured-in-right` = `0% { opacity:0; transform: translate(32px) } 100% { opacity:1; transform: translate(0) }`; `hero-featured-in-left` is the same with `translate(-32px)`. Verified live: clicking `›` (Next) leaves/keeps the class `hero-featured-in-right`, clicking `‹` (Previous) switches it to `hero-featured-in-left`; the new slide's text is already in the DOM 150ms after the click (instant swap, then the wrapper animates in). Reduced motion: no animation.
- **Hover/focus on text:** none change a typographic value. `hover.json`: card `<a>` border alpha 0.16 -> 0.32; stepper `<button>` background transparent -> `color(srgb 0.788235 0.831373 0.894118 / 0.12)`; the thumbnail `img` scales 1.04 over 500ms (`group-hover:scale-[1.04]`). No underline/color change on title or excerpt.
- **No** gradient text, `background-clip:text`, `text-shadow`, blinking caret, tabular numerals, `text-overflow: ellipsis` outside line-clamp, `white-space: pre`, `::first-line`/`::first-letter`, or `::before/::after` generated text on any element in this unit (`before`/`after` are empty in every record).

#### Verbatim text inventory

DOM order. Path = extraction path (`elements.1440.jsonl`). Hidden/`aria-hidden` items marked.

1. `r0` `<section aria-label="Hero" data-animation-active="true">` — aria-label: `Hero`
2. `r0.0.3.0.0.0` inline `<svg aria-hidden="true">` (the blob-curve motif) contains `<title>BIOS symbol</title>` — title text: `BIOS symbol` (not exposed: parent svg is `aria-hidden`)
3. `r0.1.0.0.0` `<h1>`
   - `r0.1.0.0.0.0` `<span class="sr-only">`: `Design new medicines from a prompt.`
   - `r0.1.0.0.0.1` `<span aria-hidden="true" class="block">` visual copy:
     - row 1 (`r0.1.0.0.0.1.0`): `Design` (`r0.1.0.0.0.1.0.0.0.0`, letters `.0`..`.5` = D e s i g n) + space + `new` (`r0.1.0.0.0.1.0.0.0.1`, letters `.0`..`.2` = n e w)
     - row 2 (`r0.1.0.0.0.1.1`): `medicines` (`...1.0.0.0`, 9 letters) + space + `from` (`...1.0.0.1`, 4 letters)
     - row 3 (`r0.1.0.0.0.1.2`): `a` (`...2.0.0.0`, 1 letter) + space + `prompt.` (`...2.0.0.1`, 7 glyphs incl. the period)
4. `r0.1.0.0.1` `<p class="hero-subtitle">`: `BIOS reads the literature, designs the binder,` + (space) + `<br class="hidden tablet:block">` (`r0.1.0.0.1.0`) + `and builds it in the lab.` — single text string (with a React `<!-- -->` comment after the comma): `BIOS reads the literature, designs the binder, and builds it in the lab.`; `innerText` at >= 800px: `BIOS reads the literature, designs the binder,\nand builds it in the lab.`
5. `r0.1.0.1.0.0.0.0` `<span>` eyebrow: `Featured news` (displayed `FEATURED NEWS` via `uppercase`)
6. Carousel, exactly **2 slides** that alternate (`›` advances, `‹` goes back; verified over 7 forward clicks: 1,2,1,2,...). Each slide is an `<a>` + `<img alt="">` (decorative, empty alt) + two spans:
   - **Slide 1** (`r0.1.0.1.0.0.1.0`, initial): `href="/blog/designing-medicine-one-binder-at-a-time"` (no `target`/`rel`)
     - title `r0.1.0.1.0.0.1.0.0.1.0`: `Designing Medicine, One Binder at a Time`
     - excerpt `r0.1.0.1.0.0.1.0.0.1.1`: `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.`
     - img `alt=""`, source `https://cdn.sanity.io/images/u5m1n653/production/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` (= `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` in the clone)
   - **Slide 2** (same DOM positions after `›`): `href="https://ai.bio.xyz/blog/introducing-bios"`, `target="_blank"`, `rel="noreferrer"`
     - title: `Literature Agent`
     - excerpt: `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` (apostrophe is U+0027, straight)
     - img `alt=""`, source `https://cdn.sanity.io/images/u5m1n653/production/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` (= `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp`)
7. Stepper buttons (`r0.1.0.1.0.0.1.1`, a 2-button vertical stack with a 1px `<span aria-hidden>` divider between them):
   - `r0.1.0.1.0.0.1.1.0` `<button type="button" aria-label="Next featured item">` containing `<span aria-hidden="true">›</span>` (U+203A)
   - `r0.1.0.1.0.0.1.1.2` `<button type="button" aria-label="Previous featured item">` containing `<span aria-hidden="true">‹</span>` (U+2039)
8. No `title` attributes, tooltips, or other `aria-label`s exist in the hero (verified by DOM query). The two `<canvas>` elements carry no text (one has `aria-hidden="true"`; the mesh canvas has none) and the nav is out of scope.

### Flags for merge

1. **`phone:` variant mismatch (affects layout/spacing agents too).** The source's compiled `phone:` variant is `@media (min-width: 390px)` (31 rules, all min-width), NOT `max-width: 799px` as the clone's `globals.css` `@custom-variant phone` assumes. Consequence in the source: at < 390px (360/375 measured) the H1 falls back to `text-display` = 38px / 40.28px / -1.14px, and `phone:py-8` on the hero content wrapper would not apply. In the clone, `phone:text-display-md` would wrongly stay 44px below 390px. To match exactly, write the H1 as `text-display min-[390px]:text-display-md tablet:text-display-lg lg:text-display-xl` (or the arbitrary-value equivalents in the table above) instead of relying on the clone's `phone:` variant. [UNVERIFIED: that Tailwind v4's variant ordering emits `min-[390px]` before `tablet:` in the clone build; check the h1 at 799px = 44px and 800px = 56px after building.]
2. **twkEverett weight.** Computed weight is 300 but only 400/700 faces are declared, so the source headline renders Regular (400). The stand-in should be `font-heading` at weight **400** (`font-normal`) rather than `font-light` for a visually matching stroke weight [UNVERIFIED visually in the clone; measured advance widths of Space Grotesk 300 vs 400 differ by about 1px or less per row, so this is purely a stroke-weight call]. `docs/specs/how-it-works` and the built `how-it-works` / `software` sections use `font-heading ... font-light` on headings that have the same source behavior, so this needs one project-wide decision.
3. **Missing utilities in the clone.** `text-display*`, `text-body-lg`, `text-label-mono` (and, for other units, `text-headline-1/-1-lg/-3`) are not defined in `clone/src/app/globals.css`. Add `@utility` blocks with the exact rules in "CSS Variables / tokens" or use the arbitrary-value mapping; the Layout/Components agents should not assume these classes resolve.
4. **Carousel has exactly 2 slides and slide 2 is "Literature Agent"** (not "Introducing BIOS"), linking to the absolute URL `https://ai.bio.xyz/blog/introducing-bios` with `target="_blank" rel="noreferrer"`; slide 1's href is the relative `/blog/designing-medicine-one-binder-at-a-time` (map to `https://ai.bio.xyz/blog/...` at build time). Autoplay interval and pause-on-hover were not measured by the typography pass (Components agent owns it); this pass only confirmed `›`/`‹` alternate the two slides, `›` uses `hero-featured-in-right` and `‹` uses `hero-featured-in-left`, and both keep the same wrapper element.
5. **H1 height changes during load.** Rows start collapsed (`grid-template-rows: 0fr`) and open at 60 / 1102 / 2296ms, so the H1 block grows upward (it is bottom-aligned via `justify-end`) over the first ~2.8s; rest-state heights are 180px (>= 1024), 171.36px (800-1023), 139.92px (390-799). The Layout agent should not size the hero from the mid-animation state (my 1024 run caught 176.4px mid-open).
6. **Off-sample breakpoints matter for the H1:** 800-1023px is 56px / 57.12px / -1.68px, which none of the four extraction viewports exercise (it was verified separately at 800 and 900).
7. **RECON.md discrepancy (not typography):** the hero background mesh is a `<canvas>` inside a `data-paper-shader` wrapper (2880x1604 backing store @1440, DPR 2), not a Lottie as `docs/RECON.md` guesses; the matrix rain is a second canvas (`data-animation-canvas="hero-matrix"`, 1440x802). Left for the Layout/Components agents to detail.
8. **No assets needed for typography.** Geist and Red Hat Mono are already loaded by `layout.tsx` via `next/font/google`; twkEverett stays substituted by Space Grotesk (commercial font, deliberately not redistributed).
9. Ellipsis character positions in the clamped excerpts depend on the exact glyph widths of Geist at 12px/300; the line starts listed in "Responsive Type Changes" are exact (`Range` rects), while the truncation point at 1440 ("under an ho…") is read off the screenshot.

---

# Colors

### Colors — Hero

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

#### Palette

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

#### Backgrounds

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

#### Borders, Shadows, Effects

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

#### Interactive state colors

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

#### Canvas / SVG / Lottie colors

No Lottie in this unit. Three colour engines: WebGL mesh, 2-D rain canvas, SVG.

##### A. Mesh canvas (`r0.0.0.0.0.0`) — Paper Shaders `MeshGradient`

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

##### B. Rain canvas (`r0.0.1.0.0`, `data-animation-canvas="hero-matrix"`)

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

##### C. SVG motif (`svgs/0.svg` → `r0.0.3.0.0.0`, `viewBox 0 0 29 32`, `fill="none"`)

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

#### CSS Custom Properties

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

#### Dark/light, transparency, blur

- **Permanently dark — confirmed.** `<html lang="en" data-theme="dark" … >` is server-rendered (the exact string in the HTML response) and `color-scheme: dark` is set on `:root`. The bundle *contains* a `useBiosTheme`/`isLightTheme` reader (`document.documentElement.dataset.theme`, `localStorage["bios-theme"]`, `prefers-color-scheme`) and light CSS branches, but there is **no writer**: grep of every loaded chunk and the HTML finds no `setItem("bios-theme"`, no `dataset.theme =`, no `setAttribute("data-theme"`, and no toggle UI. Verified with two Playwright contexts, `colorScheme: 'light'` and `'dark'` (`matchMedia('(prefers-color-scheme: light)').matches` = `true` / `false` respectively): in both, `html[data-theme]` stayed `dark`, section bg `rgb(5, 6, 8)`, h1 letter `rgb(201, 212, 228)`, rain canvas `mix-blend-mode: screen`, and the first 8-colour mesh upload was the same dark-palette green set (`#73fba5 #5aab7a …` vs `#72fba3 #5aaa7b …`, the 1-level difference is only the start-time offset). `isLightTheme()` (the function the mesh and rain use) reads only `data-theme`, so the hero cannot enter light mode. The `@media (prefers-color-scheme)` rule is not used in any hero CSS.
- Only `prefers-reduced-motion` alters colours/behaviour: `.hero-load-in`, `.hero-symbol-backdrop svg`, `.hero-matrix-morph` (→ `opacity:1`), `.hero-subtitle`, `.hero-featured-in-*`, row/letter animations are switched off; the mesh/rain draw static frames (details above).
- **Every blur / backdrop-filter in the unit:** exactly two, both `backdrop-filter: blur(12px)` (`backdrop-blur-md`): the card link `r0.1.0.1.0.0.1.0` and the stepper `r0.1.0.1.0.0.1.1`. No `filter: blur()` anywhere; the "blur" of the mesh is intrinsic to the shader (distortion + inverse-distance weighting) and to the tiny 160×90 colour lookup.
- Transparency inventory: see "Other translucent layers" above.

### Flags for merge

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

---

# Spacing

### Spacing — Hero

> Unit `hero` = `#hero > section.glass-stage` (`aria-label="Hero"`). Source data: `docs/qa/sections/hero/elements.{1440,1024,768,390}.jsonl`
> (viewports 1440×900, 1024×900, 768×1024, 390×844), `dom.html`, `custom-css.css`, `anims.json`, `docs/qa/styles.json`.
> The four extraction viewports skip the whole 800–1023 px band (768 is `phone:`, 1024 is `lg:`), and the section height
> depends on viewport *height*, so I also probed the live site with an isolated Playwright script at 23 viewport sizes
> (widths 390/500/640/767/768/799/800/900/1023/1024/1280/1440/1920, heights 500–1500). Those measurements are marked **[probe]**.
> All numbers are computed px. Paths `r0…` are from the elements files. Shorthand: `C = r0.1.0.1.0.0` (the featured-news card wrapper).

#### Section container

Three layers matter: the `section` root, the absolutely-positioned background stack (`r0.0`, no spacing of its own), and the
foreground content layer `r0.1` (which carries the real padding and the height).

| Property | 1440 | 1024 | 800–1023 **[probe @800/900/1023]** | 768 | 390 | Class producing it |
|---|---|---|---|---|---|---|
| Root `r0` padding-top | 12px | 12px | 12px | 12px | 12px | `pt-3` (no `pb`, so bottom padding is 0) |
| Root `r0` padding-left/right | 16px | 16px | 32px | 12px | 12px | `px-3 tablet:px-8 lg:px-4` |
| Root height | 802px | 802px | 802px (@900 tall) | 926px | 746px | derived — see below |
| Content layer `r0.1` padding-top/bottom | 40px | 40px | 40px | 32px | 32px | `py-6 phone:py-8 tablet:py-10` (base `py-6` = 24px is **dead**: `phone:` + `tablet:` cover every width) |
| Content layer `r0.1` padding-left/right | 16px | 16px | 32px | 12px | 12px | `px-3 tablet:px-8 lg:px-4` |
| Content layer height | 790px | 790px | 790px | 914px | 734px | `h-[clamp(540px,calc(100svh-110px),1080px)]` then `supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Total side inset (root px + layer px) | 32px | 32px | 64px | 24px | 24px | sum of the two rows above |
| Grid `r0.1.0` width | 1376px | 960px | 772px @900 (672 @800, 895 @1023) | 720px | 342px | `mx-auto w-full max-w-[1440px]` (= viewport − total side inset, until the 1440 cap binds) |
| Grid `r0.1.0` height | 710px | 710px | 710px | 850px | 670px | derived: layer height − 2 × layer padding-y |

- **Root section height is NOT fixed. It is `12px + clamp(540px, 100dvh − 110px, 1080px)`** (12 = root `pt-3`; the layer has `items-stretch` so the grid fills it). The 802/926/746 above exist only because the extraction viewports were 900/1024/844 px tall. **[probe, width 1440]**:

  | viewport height | 500 | 600 | 700 | 900 | 1000 | 1190 | 1300 | 1500 |
  |---|---|---|---|---|---|---|---|---|
  | root height | 552 | 552 | 602 | 802 | 902 | 1092 | 1092 | 1092 |

  (min 540 layer → 552 total; max 1080 layer → 1092 total; linear `vh − 98` in between.) Use the two class strings verbatim (the `supports-[height:100dvh]:` variant replaces `svh` with `dvh` in every modern browser; Tailwind v4 emits the `@supports` rule natively). Do not put a `min-height`/`height` on the `section` itself.
- **Inner wrapper**: `mx-auto grid w-full max-w-[1440px]` (`r0.1.0`). The 1440 cap only binds when the viewport is > 1504 px (1440 + 2×32): **[probe @1920×1080]** grid x=240, w=1440, section height 982. At 1440 the grid is 1376 wide, so the cap is inactive.
- **Background stack** `r0.0`: `hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` → spans the full section height (0–802, including the 12px top padding) and `100vw` width, centered (`left: 720px`, `width: 1440px`, `right: −720px` at 1440). Every child is `absolute inset-0` (fills 1440×802) — no padding/margin. Root padding does **not** inset the background because `absolute` positions against the padding box.
- The nav (separate unit, fixed, 50px) overlays the top of this section; nothing in the hero compensates for it with padding. Grid top is at y=52 at ≥800px (12+40) and y=44 below 800px (12+32).

#### Component spacing

Widths/heights are at 1440 unless stated; “box” = `rect` from `elements.1440.jsonl`.

| Component (path) | box (w×h @1440) | padding | margin | gap | class string |
|---|---|---|---|---|---|
| Section `r0` | 1440×802 | `12px 16px 0px 16px` | 0 | — | `glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4` |
| Background wrapper `r0.0` | 1440×802 | 0 | 0 | — | `hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` |
| BG layers `r0.0.0`, `r0.0.1`, `r0.0.2`, `r0.0.3` and their descendants (`r0.0.0.0` mesh, `r0.0.1.0` morph, `r0.0.1.0.1` fog, `r0.0.3.0` symbol backdrop) | 1440×802 | 0 | 0 | — | `absolute inset-0 z-[1]` / `absolute inset-0 z-[2]` / `absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]` / `absolute inset-0 z-[4]`; mesh `pointer-events-none absolute inset-0 z-1`; morph `hero-matrix-morph absolute inset-0`; fog `hero-matrix-fog pointer-events-none absolute inset-0`; backdrop `hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center` |
| Canvases `r0.0.0.0.0.0` (mesh), `r0.0.1.0.0` (rain) | 1440×802 | 0 | 0 | — | rain: `hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full`; mesh canvas has no class (its wrapper has inline `width:100%;height:100%`, canvas is `position:absolute; z-index:-1`, CSS size = wrapper) |
| Symbol sizer `r0.0.3.0.0` | 610.5×673.67 | 0 | 0 | — | `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto` + inline `aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)` |
| Symbol svg `r0.0.3.0.0.0` | 610.5×673.67 (layout box; rotates) | 0 | 0 | — | `h-full w-full` + inline `transform-origin:45.4% 50.3%`; viewBox `0 0 29 32` |
| Content layer `r0.1` | 1408×790 (x=16,y=12) | `40px 16px 40px 16px` | 0 | — | `relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Grid `r0.1.0` | 1376×710 (x=32,y=52) | 0 | 0 auto (`mx-auto`) | `rowGap 48px`, `columnGap 40px` (col-gap only ≥1024) | `mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10` |
| Left column `r0.1.0.0` | 786×710 (`span 7`) | `0 0 72px 0` (≥1024 only) | 0 | — | `flex flex-col justify-end lg:col-span-7 lg:pb-[72px]` |
| `h1` `r0.1.0.0.0` | 786×180 | 0 | 0 | — | `text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl` (60px / lh 60px @≥1024) |
| sr-only span `r0.1.0.0.0.0` | 1×1 | 0 | `−1px` all sides | — | `sr-only` (stock Tailwind: absolute, 1×1, overflow hidden, clip) |
| Visual copy `r0.1.0.0.0.1` | 786×180 | 0 | 0 | — | `block` (aria-hidden) |
| `.hero-row` `r0.1.0.0.0.1.{0,1,2}` | 786×60 each | 0 | 0 | — | custom CSS (`custom-css.css`): `display:grid; grid-template-rows:1fr` (start state `0fr` during load animation) |
| `.hero-row-clip` `…1.{0,1,2}.0` | 786×68.39 (box) → contributes 60 to layout | `0 0 8.4px 0` (`0.14em` × 60px) | `0 0 −8.4px 0` (`−0.14em`) | — | custom CSS: `min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden` |
| `.hero-row-inner` `…1.{0,1,2}.0.0` | 786×60 | 0 | 0 | — | custom CSS: `display:block` |
| Word wrappers `inline-block whitespace-nowrap`, `.hero-letter` | letter widths vary; h=60 | 0 | 0 | — | `inline-block whitespace-nowrap` / custom `.hero-letter{display:inline-block}`; words separated by a literal space text node |
| Subtitle `p` `r0.1.0.0.1` | 576×50.375 | 0 | `24px 0 0 0` | — | `hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl` (18px / lh 25.2px) |
| `br` `r0.1.0.0.1.0` | 0×23 | — | — | — | `hidden tablet:block` |
| Right column `r0.1.0.1` | 550×710 (`span 5`) | `0 0 40px 0` (≥1024 only) | 0 | — | `flex flex-col justify-end lg:col-span-5 lg:pb-[40px]` |
| Pointer wrapper `r0.1.0.1.0` | 550×130 | 0 | 0 | — | `pointer-events-auto` |
| Card wrapper `C` (`r0.1.0.1.0.0`) | 384×130 | 0 | `0 0 0 166px` (auto, ≥1024 only) | — | `w-full lg:ml-auto lg:max-w-sm` |
| Label wrapper `C.0` | 384×24 | 0 | `0 0 12px 0` | — | `mb-3` (its 24px height = inherited body `line-height:24px`, see below) |
| Label span `C.0.0` | 105.8×14 | 0 | 0 | — | `font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]` (11px, lh 14.3px, ls 1.54px) |
| Card row `C.1` | 384×94 | 0 | 0 | `8px` (row+col) | `flex items-stretch gap-2` |
| Card link `C.1.0` (`a`) | 330×94 | `8px` all sides + `1px` border | 0 | — | `group flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] p-2 backdrop-blur-md transition-colors hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]`; `href="/blog/designing-medicine-one-binder-at-a-time"` |
| Card inner row `C.1.0.0` | 312×76 | 0 | 0 | `12px` | `flex min-w-0 flex-1 items-start gap-3 hero-featured-in-right` (rest transform `translate(0)`; animation `0.62s cubic-bezier(0.65,0,0.35,1) both`, from `translate(32px)`) |
| Thumbnail box `C.1.0.0.0` | 64×64 | 0 | 0 | — | `relative aspect-square w-16 shrink-0 overflow-hidden rounded-md` |
| Thumbnail `img` `C.1.0.0.0.0` | 64×64 | 0 | 0 | — | `object-cover transition-transform duration-500 group-hover:scale-[1.04]` + Next `fill` inline style `position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent` |
| Text column `C.1.0.0.1` | 236×76 | 0 | 0 | `4px` | `flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1` |
| Title `C.1.0.0.1.0` | 236×38.5 (2 lines) | 0 | 0 | — | `line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]` (14px, lh 19.25px) |
| Excerpt `C.1.0.0.1.1` | 236×33 (2 lines) | 0 | 0 | — | `line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]` (12px, lh 16.5px) |
| Stepper box `C.1.1` | 46×94 | `1px` border only | 0 | — | `flex shrink-0 flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] backdrop-blur-md` |
| Next button `C.1.1.0` (`›`) | 44×45.5 | `0 10px` | 0 | — | `grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` (`aria-label="Next featured item"`) |
| Divider `C.1.1.1` | 44×1 | 0 | 0 | — | `h-px bg-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]` (`aria-hidden`) |
| Prev button `C.1.1.2` (`‹`) | 44×45.5 | `0 10px` | 0 | — | identical class string to Next (`aria-label="Previous featured item"`) |
| Arrow glyph spans `C.1.1.0.0`, `C.1.1.2.0` | 5.3×16 | 0 | 0 | — | (no class; 16px font, lh 16px from `text-base leading-none`); centered by `place-items-center` in a 24px grid column (= 44 − 2×10) |

#### Vertical rhythm

**Left column, 1440 (bottom-anchored: `justify-end` + `lg:pb-[72px]`)** — y measured from section top (`rect`, ±0.05):

1. Section top y=0 → content layer top y=12: **12px** — root `pt-3` (padding).
2. Layer top 12 → grid top 52: **40px** — layer `py-10` (padding-top).
3. Grid top 52 → `h1` top 435.625: **383.625px** — *derived free space* (column is `justify-end`; changes with viewport height, never set explicitly).
4. `h1` 435.625 → 615.625: **180px** = 3 × 60px rows (`line-height: 60px`). Each `.hero-row-clip` adds `padding-bottom:0.14em` (8.4px) and cancels it with `margin-bottom:-0.14em`, so net contribution is exactly 60px per row; the 8.4px is only extra clip room for descenders (`g`, `p`) inside `overflow:hidden`.
5. `h1` bottom 615.625 → subtitle top 639.625: **24px** — `p` `mt-6` (`tablet:mt-6`), margin-top on the paragraph (not gap, not padding).
6. Subtitle 639.625 → 690.0: **50.375px** = 2 lines × 25.2px (`text-body-lg leading-[1.4]`, forced 2 lines at ≥800px by `<br class="hidden tablet:block">`).
7. Subtitle bottom 690 → grid bottom 762: **72px** — column `lg:pb-[72px]` (padding-bottom).
8. Grid bottom 762 → section bottom 802: **40px** — layer `py-10` (padding-bottom).

**Right column, 1440 (bottom-anchored: `justify-end` + `lg:pb-[40px]`)**:

1. Grid top 52 → label wrapper top 592: **540px** — derived free space.
2. Label wrapper 592 → 616: **24px** tall — **not** padding: the wrapper `mb-3` div is a block containing one inline `<span>` (11px text), so its height is the *inherited body line-height* (`16px × 1.5 = 24px`, `docs/qa/styles.json` body `lineHeight: 24px`). The span's 14px box sits at y=598 (6px inside). To reproduce, leave the wrapper's line-height inherited (don't set `leading-*` on it and don't put `text-[11px]` on the div).
3. Wrapper bottom 616 → card row top 628: **12px** — `mb-3` (margin-bottom on the label wrapper).
4. Card row 628 → 722: **94px** = `p-2` 8+8 + `border` 1+1 + inner row 76 (`min-h-[4.75rem]` on the text column; content is 75.5px at 1440 so the min-height wins and leaves 0.5px slack under the excerpt).
5. Card bottom 722 → grid bottom 762: **40px** — column `lg:pb-[40px]`.
6. Grid bottom 762 → section bottom 802: **40px** — layer `py-10`.

Cross-column: subtitle bottom (690) sits **32px** above the card-row bottom (722) because pb 72 vs pb 40.

**Inside the card, 1440** (x): a-left 1024 → border 1 → padding 8 → thumbnail 1033–1097 (64) → `gap-3` 12 → text 1109–1345 (236) → padding 8 → border 1 → a-right 1354 → `gap-2` 8 → stepper 1362–1408 (46). (y): a-top 628 → border 1 + padding 8 → content top 637; title 637–675.5; `gap-1` 4; excerpt 679.5–712.5; text column ends 713; + padding 8 + border 1 = 722. Thumbnail (64px) is `items-start`, so it sits at the top of the 76px row (637–701), 12px short of the column bottom.
**Stepper, y**: border 1 → button 629–674.5 (45.5) → divider 674.5–675.5 (1) → button 675.5–721 (45.5) → border 1 → 722. The two buttons split the leftover height equally via `grow` (94 − 2 − 1 = 91 → 45.5 each); `min-h-11` (44px) is only the floor.

**Horizontal rhythm, 1440**: 0 → 16 (root px) → 32 (layer px). Left column x 32–818 (786 = 7 cols) → column-gap 40 → right column x 858–1408 (550 = 5 cols) → 32 (layer px + root px) → 1440. 12 columns × 78px + 11 × 40px = 1376 ✓. Card wrapper is `max-w-sm` (384px) pushed right with `ml-auto` (166px).

**Stacked layout (<1024) — values that differ** (768×1024 probe = 768 data; 390×844 = 390 data):

| | 768 | 390 |
|---|---|---|
| root pt | 12 | 12 |
| layer py | 32 | 32 |
| grid top / height | y=44 / 850 | y=44 / 670 |
| grid rows | 441.125 + 48 gap + 360.875 | 351.125 + 48 gap + 270.875 |
| `h1` top → bottom | 274.875 → 414.75 (139.875 = 3 × 46.625) | 184.875 → 324.75 |
| `h1` → subtitle | `mt-5` 20px | 20px |
| subtitle | 434.75 → 485.125 (50.375) | 344.75 → 395.125 |
| subtitle bottom → label top | 278.875 = 48 gap + 230.875 row slack (derived) | 188.875 = 48 + 140.875 (derived) |
| label wrapper | 764 → 788 (24) | 584 → 608 |
| `mb-3` | 12 | 12 |
| card row | 800 → 894 (94) | 620 → 714 |
| card bottom → section bottom | 32 (layer pb) | 32 |

How the two rows are sized: the grid is `grid-cols-1` with two auto rows, `items-end`, and the grid has a definite height (layer height − padding). `align-content` is the default (`normal` = stretch), so the leftover height (total − content − 48 gap) is split **equally** between the two auto rows, and each column's content is bottom-aligned in its row. E.g. 768: free = 850 − (210.25 + 130) − 48 = 461.75 → 230.875 added to each row (210.25 + 230.875 = 441.125 ✓, 130 + 230.875 = 360.875 ✓). Do not hardcode the gap between headline and news — it is derived from viewport height.

Transient (final state above is what matters): during the load animation the `h1` box grows 0 → 60 → 120 → 180px (rows open via `hero-row-open`, `grid-template-rows: 0fr → 1fr`, 0.46s, delays 60ms / 1102ms / 2296ms) while its **bottom edge stays put** (column is bottom-anchored), so its top edge moves up; the subtitle and card keep fixed positions throughout (their layout boxes are constant — subtitle only fades, card inner row only translates `32px → 0`). **[probe]** at 1440: `h1` top 611.7 (h 3.9) → 587 (28.6) → 555.6 (60) → 495.9 (119.7) → 435.6 (180); subtitle stayed at y=639.6, card at y=628.

#### Spacing scale detected

Base unit: `--spacing: 0.25rem` (4px) (`docs/qa/styles.json`). Unique spacing-relevant values, ascending:

- `1px` — borders (`border`), divider (`h-px`), sr-only 1×1
- `4px` (1) — card text `gap-1`
- `6.16px` / `7.84px` / `8.4px` — `.hero-row-clip` `0.14em` at 44px / 56px / 60px font (em-derived, not on the scale)
- `8px` (2) — `p-2` card padding, `gap-2` card↔stepper
- `10px` (2.5) — `px-2.5` stepper buttons
- `12px` (3) — `pt-3`, `px-3` (root + layer, <800px), `mb-3` label, `gap-3` thumb↔text
- `16px` (4) — `lg:px-4` (root + layer, ≥1024px)
- `20px` (5) — `mt-5` subtitle (<800px)
- `24px` (6) — `tablet:mt-6` subtitle (≥800px); inherited line-height that sizes the label wrapper
- `32px` (8) — `tablet:px-8` (root + layer, 800–1023px), `phone:py-8` layer padding (<800px)
- `40px` (10) — `tablet:py-10` layer padding (≥800px), `lg:gap-x-10` column gap, `lg:pb-[40px]`
- `44px` (11) — `min-h-11 min-w-11` stepper buttons
- `48px` (12) — `gap-y-12` grid row gap
- `64px` (16) — `w-16` thumbnail
- `72px` (18) — `lg:pb-[72px]` (arbitrary in source)
- `76px` (19) — `min-h-[4.75rem]` (arbitrary in source)
- max-widths: `384px` (`max-w-sm`), `448px` (`max-w-md`), `576px` (`max-w-xl`), `1440px` (`max-w-[1440px]`)
- fluid: `88vw`, `84%`, `clamp(540px, 100dvh − 110px, 1080px)`

#### Responsive spacing changes

Breakpoints (clone already defines them): `phone:` = ≤799px, `tablet:` = ≥800px, `lg:` = ≥1024px. The **800–1023** column is **[probe]** (measured at 900 unless noted); 1024/1440 are extraction data.

| Element | 1440 | 1024 | 800–1023 | 768 | 390 | causing variant |
|---|---|---|---|---|---|---|
| Root padding (top / x) | 12 / 16 | 12 / 16 | 12 / 32 | 12 / 12 | 12 / 12 | `pt-3 px-3 tablet:px-8 lg:px-4` |
| Root height | 802 | 802 | 802 (@900 tall) | 926 | 746 | `vh − 98`, clamped 552…1092 |
| Layer padding (y / x) | 40 / 16 | 40 / 16 | 40 / 32 | 32 / 12 | 32 / 12 | `phone:py-8 tablet:py-10`; `px-3 tablet:px-8 lg:px-4` |
| Layer height | 790 | 790 | 790 | 914 | 734 | `h-[clamp(540px,calc(100dvh-110px),1080px)]` |
| Grid width | 1376 | 960 | 772 | 720 | 342 | viewport − side inset |
| Grid columns | 12 (78px each) | 12 (43.328px each) | 1 col | 1 col | 1 col | `grid-cols-1 lg:grid-cols-12` |
| Grid column-gap / row-gap | 40 / 48 | 40 / 48 | — / 48 | — / 48 | — / 48 | `lg:gap-x-10`, `gap-y-12` (row-gap only visible when stacked) |
| Grid `align-items` | stretch | stretch | end | end | end | `items-end lg:items-stretch` |
| Grid rows | 710 | 710 | 388.844 + 273.156 | 441.125 + 360.875 | 351.125 + 270.875 | auto rows share free space equally |
| Left column width / pb | 786 / 72 | 543.328 / 72 | 772 / 0 | 720 / 0 | 342 / 0 | `lg:col-span-7 lg:pb-[72px]` |
| Right column width / pb | 550 / 40 | 376.656 / 40 | 772 / 0 | 720 / 0 | 342 / 0 | `lg:col-span-5 lg:pb-[40px]` |
| `h1` size / height | 60px·60 / 180 | 60px·60 / 180 | 56px·57.12 / 171.33 | 44px·46.64 / 139.875 | 44px·46.64 / 139.875 | `text-display phone:text-display-md tablet:text-display-lg lg:text-display-xl` (always exactly 3 rows) |
| `.hero-row-clip` pad-bottom / margin-bottom | 8.4 / −8.4 | 8.4 / −8.4 | 7.84 / −7.84 | 6.16 / −6.16 | 6.16 / −6.16 | `0.14em` of h1 font-size |
| Subtitle `mt` | 24 | 24 | 24 | 20 | 20 | `mt-5 tablet:mt-6` |
| Subtitle max-w / width | 576 / 576 | 576 / 543.328 | 576 / 576 | 448 / 448 | 448 / 342 | `max-w-md tablet:max-w-xl` |
| Subtitle `<br>` | block | block | block | none | none | `hidden tablet:block` |
| Card wrapper width (`ml`) | 384 (166) | 376.656 (0) | 772 @900 (0) | 720 (0) | 342 (0) | `w-full lg:ml-auto lg:max-w-sm` |
| Card link `a` width | 330 | 322.656 | 718 @900 | 666 | 288 | wrapper − 8 − 46 |
| Text column width | 236 | 228.656 | 624 @900 (computed) | 572 | 194 | `a` − 18 border/padding − 64 − 12 |
| Title lines / height | 2 / 38.5 | 2 / 38.5 | [UNVERIFIED — 1 line expected at ≥600px text width] | 1 / 19.25 | 2 / 38.5 | `line-clamp-2` + column width |
| Excerpt height | 33 | 33 | 33 (2 lines, from `line-clamp-2`; long copy always fills 2 lines) | 33 | 33 | `line-clamp-2` |
| Card row height | 94 | 94 | 94 | 94 | 94 | `min-h-[4.75rem]` floor (constant) |
| Stepper (w × h) / buttons | 46×94 / 44×45.5 | same | same | same | same | fixed by `min-w-11`, stretch, `grow` |
| Card bottom → section bottom | 80 (40+40) | 80 | 40 (layer pb only) | 32 | 32 | `lg:pb-[40px]` + `py-10`; `py-8` |
| Symbol sizer (w × h) | 610.5 × 673.67 | 610.5 × 673.67 | 792 × 873.92 @900 | 675.83 × 745.73 | 343.19 × 378.69 | `w-[88vw]` (<1024, h via aspect 29/32) / `lg:h-[84%] lg:w-auto` |
| Symbol translate (px) | −277.167, −338.857 | −277.167, −338.857 | −359.568, −439.583 @900 | −306.826, −375.104 | −155.807, −190.48 | inline `translate(-45.4%, -50.3%)` (of own size) |
| Rain canvas `r0.0.1.0` wrapper | present | present | present | present | **absent** | JS-gated, threshold between 767 (absent) and 768 (present) **[probe]** |

#### Sizes that behave like spacing

Fixed (safe to hardcode as classes):
- Thumbnail: `w-16` + `aspect-square` = 64×64 at every viewport; `img` fills it (`object-cover`, Next `fill`).
- Stepper buttons: `min-h-11 min-w-11` = 44px touch-target floor; stepper box is always 46px wide (44 + 2 border). Each button's height (45.5) is derived from `grow` — do not hardcode 45.5.
- Card text column floor: `min-h-[4.75rem]` = 76px → the card link is always exactly 94px tall (76 + 16 + 2) regardless of title line count.
- No `inset-[-Npx]` extended hit areas exist in this section. The card is one big link (330×94 @1440); the two buttons are 44×45.5 hit areas.
- Focus ring on the buttons: `ring-2 ring-offset-2` (2px + 2px, `#050608` offset). The stepper box is `overflow-hidden`, so the outer part of the ring is very likely clipped — [UNVERIFIED] (not exercised).

Derived (do NOT hardcode the px):
- **Section height** = `12px + clamp(540px, 100dvh − 110px, 1080px)` (above). Sections below the hero shift with viewport height because of this.
- **Column widths** (786 / 550 @1440): come from the 12-col grid (`repeat(12, 1fr)` with 40px gap). `col-span-7`/`col-span-5`.
- **Space between headline and news block <1024px**, and between grid top and content ≥1024px: pure leftover space (`justify-end`, equal-share auto rows).
- **`h1` height** = 3 × `line-height` (180 / 171.33 / 139.875); the three lines are hard-wired as three `.hero-row` spans, so they never rewrap.
- **Label wrapper 24px** = inherited body line-height.
- **Card wrapper `ml`** (166px @1440, 99.33px @1280, 192.67px @1920) = `auto` margin absorbing `column width − 384`.
- **Card text width** = `a` width − 2 (border) − 16 (padding) − 64 − 12.
- **Background layers**: all `absolute inset-0`, so they equal the section size; canvases use `h-full w-full`. The mesh canvas' backing store is 2× CSS size (2880×1604 @1440; 2048×1604 @1024; 1536×1852 @768; 780×1492 @390); the rain canvas backing store equals CSS size at DPR 1 (1440×802). **[probe: DPR 1]** — backing-store handling under DPR≠1 is an animation-agent concern.
- **Symbol backdrop**: `aspect-ratio: 29 / 32` fixes the box; width is `88vw` below 1024 (768→675.83, 390→343.19, 500→440) and height is `84%` of the *section* height at ≥1024 (0.84 × 802 = 673.67; **[probe]** 1440×500 → 463.67, 1440×1300 → 917.27), so it scales with viewport height too. It is centered at `left:50%; top:50%` of the section (top includes the 12px `pt-3` area) then shifted by the inline `translate(-45.4%, -50.3%)`, i.e. ≈4.6% right and 0.3% up of true center. The svg spins (`hero-symbol-spin`, 200s linear, origin `45.4% 50.3%`), so its bounding rect in the data (836×867 @1440) is the *rotated* extent; the layout box is the sizer's 610.5×673.67.

#### Tailwind mapping

| Exact value | Class (verbatim from source) | Used for |
|---|---|---|
| 12px | `pt-3`, `px-3`, `mb-3`, `gap-3` | root top padding; side padding <800px; label margin; thumb↔text gap |
| 16px | `lg:px-4` | side padding ≥1024px (root and layer) |
| 32px | `tablet:px-8`, `phone:py-8` | side padding 800–1023px; layer y-padding <800px |
| 40px | `tablet:py-10`, `lg:gap-x-10`, `lg:pb-[40px]` | layer y-padding ≥800px; column gap; right-column bottom padding |
| 72px | `lg:pb-[72px]` | left-column bottom padding |
| 48px | `gap-y-12` | grid row gap |
| 20px / 24px | `mt-5` / `tablet:mt-6` | subtitle top margin |
| 8px | `p-2`, `gap-2` | card padding; card↔stepper gap |
| 4px | `gap-1` | title↔excerpt |
| 10px | `px-2.5` | stepper button horizontal padding |
| 44px | `min-h-11 min-w-11` | stepper button floor |
| 64px | `w-16` (+ `aspect-square`) | thumbnail |
| 76px | `min-h-[4.75rem]` | card text column floor |
| 1px | `border`, `h-px` | card/stepper borders, divider |
| 384 / 448 / 576 / 1440 | `lg:max-w-sm` / `max-w-md` / `tablet:max-w-xl` / `max-w-[1440px]` | card wrapper / subtitle (<800) / subtitle (≥800) / grid cap |
| height | `h-[clamp(540px,calc(100svh-110px),1080px)] supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]` | content layer |
| bg wrapper | `absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden` | full-bleed background |
| symbol | `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto` + inline `aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)` | symbol backdrop |
| `.hero-row-clip` | custom CSS `min-height:0; margin-bottom:-0.14em; padding-bottom:0.14em; overflow:hidden` (not Tailwind; copy from `custom-css.css`) | descender room without layout growth |

Full verbatim strings to copy: section `glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4`; layer `relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]`; grid `mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10`; columns `flex flex-col justify-end lg:col-span-7 lg:pb-[72px]` and `flex flex-col justify-end lg:col-span-5 lg:pb-[40px]`. All other strings are in the component table above.

### Flags for merge

1. **Root height is viewport-height dependent** (`12 + clamp(540, 100dvh − 110, 1080)`), verified live at 8 heights. The "802px @1440" in the brief and `meta.json` is only the value at a 900px-tall viewport. Layout/builder must use the class strings, not 802; every later section's y-offset shifts with it.
2. **`hero-matrix-morph` wrapper (rain canvas + fog) is absent at ≤767px** (`.hero-matrix-morph`, `.hero-matrix-rain`, `.hero-matrix-fog` not in DOM at 767/640/500/390; present at 768/799). JS-gated; exact media query not read from source, only the 767/768 boundary was bisected. `r0.0.1` (z-[2]) remains as an empty div. Layout/animation agents must gate the rain canvas the same way.
3. **The 800–1023px band is a third layout** (single column like phone, but `tablet:` spacing: 32px side padding, 40px layer py, `h1` 56px/57.12, `mt-6`, `max-w-xl`, forced `<br>`), and **`lg:` (≥1024) is what switches to the 12-col grid and adds the 72/40px bottom paddings**. The extracted 1024/768 data cannot reveal this; my values come from the live probe at 800/900/1023.
4. **Dead base classes**: `py-6` on the content layer never applies (superseded by `phone:py-8` / `tablet:py-10` at all widths). Copy the string verbatim anyway; do not "fix" it.
5. **Symbol backdrop is not centered**: inline `translate(-45.4%, -50.3%)` (and svg `transform-origin: 45.4% 50.3%`), not `-50%/-50%`. Its height at ≥1024 is `84%` of the section height, so it scales with viewport height; below 1024 it is `88vw` wide.
6. **`h1` row structure fixes the line breaks** (3 hard rows: "Design new" / "medicines from" / "a prompt."), plus an `sr-only` span carrying the full sentence — this is why the text appears twice in `innerText`. Heights are therefore always 3 × line-height; the `.hero-row-clip` `0.14em` padding/margin pair is required so descenders aren't clipped without changing height.
7. **Label wrapper height (24px) is inherited body line-height**, not padding; if the clone's body line-height differs from 24px (16px × 1.5) this spacing breaks.
8. **Conflicts with `docs/RECON.md`**: RECON row 1 lists the hero as `#hero` 0–1973 with an "ambient Lottie background" and includes the legibility-curve; the extraction splits it — the hero unit is 0–802 (at 900px tall), the background is a paper-shader canvas + matrix-rain canvas + CSS gradients + one SVG (no Lottie observed in this unit's DOM).
9. **Not verified**: title line count in the card between 800–1023 (expected 1 line; not exercised), focus-ring clipping inside the overflow-hidden stepper, DPR≠1 canvas backing sizes, and the other carousel slides' effect on spacing (card height is pinned to 94px by `min-h-[4.75rem]` + clamp-2 on both text lines, so slide content should not change spacing, but other slides were not opened).
10. Card link `href` recorded verbatim: `/blog/designing-medicine-one-binder-at-a-time` (route not in the clone → map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time).

---

# Components, Content & Behavior

### Components — Hero

> Unit `hero` = `#hero > section.glass-stage` (`aria-label="Hero"`), 802px tall @1440×900 (height is viewport-height driven, see `spacing.md`).
> Sources: `docs/qa/sections/hero/{dom.html,elements.*.jsonl,anims.json,hover.json,custom-css.css,svgs/0.svg,shot-*.png}`, the site's compiled
> JS chunk `chunks/94bf4344c74907c3.js` (modules `79431`, `5376`, `74100`, `38620`, `96115`, `2914` — read, **not pasted**; everything below is
> prose/pseudocode/measured parameters), the site CSS (`chunks/013e21c4b4e5cbda.css`), the page's RSC payload (carousel data), and isolated
> headless-Playwright runs (scripts in the scratchpad `hero-components/`). Anything marked **[live]** was measured with those scripts; **[code]** was read from
> the bundle and (where stated) cross-checked against live values; **[UNVERIFIED]** is an honest gap.
>
> **Headline finding — RECON.md is wrong about this section.** The hero background is **not Lottie**. It is (1) a WebGL **Paper Shaders `MeshGradient`**, whose
> 8 colours are re-computed ~30×/s from `/hero-matrix-field.png` (the PNG is never displayed — it is a colour source), (2) a **Canvas-2D "matrix rain"**
> (upward-drifting glyph/streak columns, 24s fade envelope), (3) a CSS radial **vignette**, (4) a large **rotating stroked BIOS-mark SVG** with a SMIL "glance" gradient.
> No pointer or scroll interaction exists anywhere in the hero (**[code]** no `mousemove/pointermove/scroll/touch/keydown` listeners in the hero modules; **[live]** unchanged under mouse motion).

---

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client? |
|---|---|---|---|---|
| **Hero** (composition root) | Section composition | Server component that renders `HeroStage` and fills its slots | `content.ts`: `HERO_TITLE`, `HERO_SUBTITLE`, `FEATURED_ITEMS` | no |
| **HeroStage** (`section.glass-stage` + background stack + content grid) | Layout shell + "animation activity" gate | Custom, plain `<section>`. Owns `useAnimationActivity(ref)` → sets `data-animation-active`, passes `active`/`reducedMotion` to Mesh + Symbol | `title: ReactNode`, `subtitle: ReactNode`, `aside: ReactNode`, `underlay: ReactNode`, `className` | **yes** (IntersectionObserver + `visibilitychange` + `matchMedia`) |
| **Load-in layer** (`.hero-load-in`) | Presentational div | Plain `<div>` + CSS keyframes (opacity 0→1, 2.6s) | — | (inside HeroStage) |
| **HeroMesh** (`[data-hero-mesh]`) | WebGL background | `MeshGradient` from **`@paper-design/shaders-react@0.0.81`** (Apache-2.0; its shader source is byte-for-byte the copy the site inlines) + a rAF loop that recomputes the 8 colours from the PNG samples | `active: boolean`, `reducedMotion: boolean` | **yes** |
| **HeroMatrixRain** (`.hero-matrix-morph` > `canvas.hero-matrix-rain` + `.hero-matrix-fog`) | Canvas-2D animation | Custom. Deterministic stream/pane generator + rAF draw loop (pseudocode below). Rendered as the `underlay` slot | none (self-contained; reads the PNG) | **yes** |
| **Vignette** (`z-[3]`) | Presentational div | Plain `<div class="absolute inset-0 z-[3] bg-[radial-gradient(...)]">` | — | no |
| **HeroSymbol** (`.hero-symbol-backdrop`) | Inline SVG, CSS spin + SMIL glint | Reuse `BiosMarkAnimated` from `clone/src/components/icons.tsx` (same 29×32 path — string-equal to `svgs/0.svg`), wrapped in the positioned div; add a `ref` to call `pauseAnimations()/unpauseAnimations()`; **fix its stroke colour** (see Flags) | `active`, `reducedMotion` | **yes** (tiny leaf; or fold the ref-effect into HeroStage) |
| **HeroTitle** (`h1`) | Text with per-letter reveal | Pure function component. Emits `sr-only` full sentence + `aria-hidden` visual copy split into rows → words → letters with computed CSS-var delays (formula below) | `text: string` (`"Design new\nmedicines from\na prompt."`) | no (server) |
| **Subtitle** (`p.hero-subtitle`) | Text | Plain `<p>`; `<br class="hidden tablet:block">` after the first comma-phrase | children | no |
| **FeaturedNews** (label + card link + stepper) | Carousel (2 slides), manual only | Custom. `useState(index)`, `useState(dir)`; plain `<a>` (`next/link` for internal href) + 2 plain `<button>`s | `items: {title, excerpt, cover, url, external?}[]` | **yes** |
| ↳ **FeaturedCard** (`a.group…`) | Link card | inside FeaturedNews | current `item`, `dir` | — |
| ↳ **Stepper** (2 buttons + 1px separator) | Button group | inside FeaturedNews; rendered only when `items.length > 1` | `onNext`, `onPrev` | — |
| `useAnimationActivity(ref)` | Shared hook | New file, e.g. `clone/src/lib/use-animation-activity.ts` (other units — pipeline, footer canvases — use the same hook in the source) | — | yes (hook) |
| `heroField` lib | Pure TS | `loadHeroFieldSamples()`, `sampleFieldMeshColors()`, `sampleStreakRgb()`, `heroBlueAmount()` — shared by Mesh and Rain | — | client-only (uses `Image`/canvas) |

**Not present in this section:** nav (separate unit), CTA buttons (`actions` slot is unused), dots/indicators, Lottie, video, `<img>` background, WebGL text.

---

#### shadcn / Radix detection

**None.** `dom.html` contains no `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, and no `role=` attributes at all. The stepper buttons are bespoke class strings
(not a shadcn `Button` variant): use plain `<button type="button">` with the exact classes below. `clone/src/components/ui/button.tsx` should **not** be used.
Data attributes that do exist (all non-Radix): `data-animation-active`, `data-hero-mesh`, `data-paper-shader` (added by the shader lib), `data-animation-canvas="hero-matrix"`, `data-nimg="fill"` (next/image).

---

#### DOM structure (verbatim)

Row 1 letters shown in full, rows 2–3 abbreviated with `…` (the pattern is generated — formula in *Animation analysis §5*). The long `srcset` that `next/image` emitted is elided.
Whitespace between word spans is a single space text node.

```html
<section aria-label="Hero" data-animation-active="true"            <!-- SSR value is "false"; flips after IntersectionObserver -->
         class="glass-stage relative isolate pt-3 px-3 tablet:px-8 lg:px-4">

  <!-- ─── background stack ─────────────────────────────────────────── -->
  <div class="hero-load-in pointer-events-none absolute inset-y-0 left-1/2 w-screen -translate-x-1/2 overflow-hidden">
    <div class="absolute inset-0 z-[1]">
      <div data-hero-mesh="true" aria-hidden="true" class="pointer-events-none absolute inset-0 z-1">
        <div style="width:100%;height:100%" data-paper-shader="">      <!-- Paper Shaders host; SSR: empty div -->
          <canvas width="2880" height="1604"></canvas>                  <!-- lib-created; z-index:-1, contain:strict -->
        </div>
      </div>
    </div>
    <div class="absolute inset-0 z-[2]">                                <!-- "underlay" slot; present but EMPTY at <768px -->
      <div aria-hidden="true" class="hero-matrix-morph absolute inset-0">
        <canvas data-animation-canvas="hero-matrix" aria-hidden="true"
                class="hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full" width="1440" height="802"></canvas>
        <div aria-hidden="true" class="hero-matrix-fog pointer-events-none absolute inset-0"></div>
      </div>
    </div>
    <div class="absolute inset-0 z-[3] bg-[radial-gradient(ellipse_80%_70%_at_50%_50%,color-mix(in_srgb,var(--glass-stage-bg)_28%,transparent),var(--glass-stage-bg))]" aria-hidden="true"></div>
    <div class="absolute inset-0 z-[4]">
      <div aria-hidden="true" class="hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center">
        <div class="absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto"
             style="aspect-ratio:29 / 32;transform:translate(-45.4%, -50.3%)">
          <svg aria-hidden="true" viewBox="0 0 29 32" fill="none" preserveAspectRatio="xMidYMid meet" class="h-full w-full"
               style="transform-origin:45.4% 50.3%">  <!-- = svgs/0.svg; <title>BIOS symbol</title>, gradient #bios-glance, 2 paths -->
        </div>
      </div>
    </div>
  </div>

  <!-- ─── foreground ───────────────────────────────────────────────── -->
  <div class="relative z-[5] flex h-[clamp(540px,calc(100svh-110px),1080px)] items-stretch px-3 py-6 phone:py-8 tablet:px-8 tablet:py-10 lg:px-4 supports-[height:100dvh]:h-[clamp(540px,calc(100dvh-110px),1080px)]">
    <div class="mx-auto grid w-full max-w-[1440px] grid-cols-1 items-end gap-y-12 lg:grid-cols-12 lg:items-stretch lg:gap-x-10">

      <div class="flex flex-col justify-end lg:col-span-7 lg:pb-[72px]">
        <h1 class="text-pretty font-display text-display font-light text-[var(--glass-stage-fg)] phone:text-display-md tablet:text-display-lg lg:text-display-xl">
          <span class="sr-only">Design new medicines from a prompt.</span>
          <span aria-hidden="true" class="block">
            <span class="hero-row" style="--row-delay:60ms">
              <span class="hero-row-clip"><span class="hero-row-inner">
                <span class="inline-block whitespace-nowrap">
                  <span class="hero-letter" style="--letter-delay:60ms">D</span><span class="hero-letter" style="--letter-delay:98ms">e</span>
                  <span class="hero-letter" style="--letter-delay:136ms">s</span><span class="hero-letter" style="--letter-delay:174ms">i</span>
                  <span class="hero-letter" style="--letter-delay:212ms">g</span><span class="hero-letter" style="--letter-delay:250ms">n</span>
                </span> <span class="inline-block whitespace-nowrap">
                  <span class="hero-letter" style="--letter-delay:288ms">n</span><span class="hero-letter" style="--letter-delay:326ms">e</span><span class="hero-letter" style="--letter-delay:364ms">w</span>
                </span>
              </span></span>
            </span>
            <span class="hero-row" style="--row-delay:1102ms"> … "medicines" (m@1102 … s@1406) " " "from" (f@1444 … m@1558) … </span>
            <span class="hero-row" style="--row-delay:2296ms"> … "a" (a@2296) " " "prompt." (p@2334 r@2372 o@2410 m@2448 p@2486 t@2524 .@2562) … </span>
          </span>
        </h1>
        <p class="hero-subtitle mt-5 max-w-md text-pretty text-body-lg leading-[1.4] text-[var(--glass-stage-fg)] tablet:mt-6 tablet:max-w-xl">BIOS reads the literature, designs the binder,<!-- --> <br class="hidden tablet:block">and builds it in the lab.</p>
      </div>

      <div class="flex flex-col justify-end lg:col-span-5 lg:pb-[40px]">
        <div class="pointer-events-auto">
          <div class="w-full lg:ml-auto lg:max-w-sm">
            <div class="mb-3"><span class="font-mono text-label-mono uppercase text-[var(--glass-stage-muted)]">Featured news</span></div>
            <div class="flex items-stretch gap-2">
              <a class="group flex min-w-0 flex-1 items-center overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] p-2 backdrop-blur-md transition-colors hover:border-[color-mix(in_srgb,var(--glass-stage-fg)_32%,transparent)]"
                 href="/blog/designing-medicine-one-binder-at-a-time">
                <div class="flex min-w-0 flex-1 items-start gap-3 hero-featured-in-right">      <!-- key={index}; class flips to hero-featured-in-left after "prev" -->
                  <div class="relative aspect-square w-16 shrink-0 overflow-hidden rounded-md">
                    <img alt="" loading="lazy" decoding="async" data-nimg="fill" sizes="128px" srcset="…next/image…"
                         class="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                         style="position:absolute;height:100%;width:100%;left:0;top:0;right:0;bottom:0;color:transparent">
                  </div>
                  <div class="flex min-h-[4.75rem] min-w-0 flex-1 flex-col gap-1">
                    <span class="line-clamp-2 text-sm font-semibold leading-snug text-[var(--glass-stage-fg)]">Designing Medicine, One Binder at a Time</span>
                    <span class="line-clamp-2 text-xs font-light leading-snug text-[var(--glass-stage-muted)]">Announcing a pipeline that designs … idea and experiment.</span>
                  </div>
                </div>
              </a>
              <div class="flex shrink-0 flex-col overflow-hidden rounded-xl border border-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)] bg-[color-mix(in_srgb,var(--glass-stage-bg)_55%,transparent)] backdrop-blur-md">
                <button type="button" aria-label="Next featured item" class="grid min-h-11 min-w-11 grow cursor-pointer place-items-center px-2.5 text-base leading-none text-[var(--glass-stage-fg)] transition-colors hover:bg-[color-mix(in_srgb,var(--glass-stage-fg)_12%,transparent)] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"><span aria-hidden="true">›</span></button>
                <span aria-hidden="true" class="h-px bg-[color-mix(in_srgb,var(--glass-stage-fg)_16%,transparent)]"></span>
                <button type="button" aria-label="Previous featured item" class="…identical class string…"><span aria-hidden="true">‹</span></button>
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
  </div>
</section>
```

- **Why the headline text appears twice in `innerText`:** `<span class="sr-only">` holds the whole sentence for AT (the only accessible name of the `h1`); the visible per-letter copy is `aria-hidden`. `innerText` sees both (the sr-only span is 1×1px at `x=31,y=434.6` at 1440).
- **Focusable elements, DOM/Tab order** **[live]**: … nav links (last: "Try BIOS" `https://chat.bio.xyz/`) → **card `<a>`** → **Next `<button>`** → **Previous `<button>`** → (next section) first `<button aria-label="1665: Cells observed. Activate to travel to this moment.">`. No `tabindex` anywhere. Shift+Tab from the card lands on "Try BIOS".
- **Landmarks/live regions:** `section[aria-label="Hero"]` only. The carousel is **not** a `role="region"`/`aria-roledescription="carousel"` and has **no `aria-live`** — slide changes are silent to AT. Replicate as-is.
- **`<a>` vs `<button>`:** slide is an `<a>` (accessible name = title + excerpt text; `<img alt="">` is decorative); stepper is two `<button type="button">` whose visible glyphs (`›` U+203A, `‹` U+2039) are `aria-hidden` spans.
- **Hrefs (verbatim, per slide):** slide 1 `href="/blog/designing-medicine-one-binder-at-a-time"` (no `target`/`rel`; `next/link`); slide 2 `href="https://ai.bio.xyz/blog/introducing-bios"` `target="_blank"` `rel="noreferrer"` (`external: true`). Per `common.md`, slide 1 → `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time.
- **Elements that exist only at some widths:** the rain wrapper (`.hero-matrix-morph` + canvas + fog) is **absent < 768px** (84 elements @390 vs 87 otherwise — the empty `z-[2]` wrapper stays); `<br class="hidden tablet:block">` shows only ≥800px.

---

#### Interaction states — measured, not assumed

Everything below was exercised in isolated Chromium (1440×900) **[live]** unless tagged.

##### Featured-news card `<a>`
| State | Trigger | Change | Duration / easing |
|---|---|---|---|
| rest | — | border `rgba(201,212,228,0.16)` (`color(srgb .788235 .831372 .894118 / .16)`), bg `rgba(5,6,8,0.55)`, `backdrop-filter: blur(12px)`, radius 14px, cursor pointer | — |
| hover | pointer over the `<a>` | border alpha 0.16 → **0.32** (`rgba(201,212,228,.32)`, computed as `oklab(0.866416 -0.00534779 -0.0245877 / 0.32)`); thumbnail `scale` 1 → **1.04** (Tailwind v4 uses the `scale` property; `transform` stays `none`); title/excerpt colours unchanged | border: `transition-colors` = **150ms** `cubic-bezier(0.4,0,0.2,1)`; image: `transition-transform` = **500ms** `cubic-bezier(0.4,0,0.2,1)` (transitions `transform, translate, scale, rotate`) |
| focus-visible | keyboard focus | UA focus ring only: `outline: rgb(201,212,228) auto 1px; outline-offset: 1px` (no author focus style on the link) | instant |
| active/pressed | mouse down | no style | — |
| slide 2 click | click | opens `https://ai.bio.xyz/blog/introducing-bios` in a **new tab** (popup event observed); main page stays put | — |
| slide 1 click | click | **[code]** client-side navigation to `/blog/designing-medicine-one-binder-at-a-time` (`next/link`); not exercised live (would leave the page) | — |

`hover.json` agrees (only border-colour diffs on the link, only bg on the button; it does not capture the image `scale`).

##### Stepper buttons (`Next featured item`, `Previous featured item`)
| State | Trigger | Change | Timing |
|---|---|---|---|
| rest | — | bg transparent, colour `rgb(201,212,228)`, 44×45.5px each (`min-h-11 min-w-11 grow`), 1px separator `rgba(201,212,228,.16)` between | — |
| hover | pointer | bg → `rgba(201,212,228,0.12)` | 150ms `cubic-bezier(0.4,0,0.2,1)` |
| focus-visible | Tab | `box-shadow: 0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (`ring-2 ring-white ring-offset-2 ring-offset-[#050608]`) **plus** UA `outline: rgb(201,212,228) auto 1px` (offset 0) — both are present in the computed style | instant |
| activate | click / **Enter** / **Space** (native button) | see state machine | — |
| ArrowLeft/Right, Escape | — | **no handlers** (ArrowLeft tested: no change) | — |
| disabled | — | never disabled (2 slides, wraps) | — |

##### Carousel state machine (2 slides)
State = `{ index ∈ {0,1}, dir ∈ {"next","prev"} }`, initial `{0, "next"}`.
- **Next** (`›`): `index = (index+1) % 2`, `dir="next"`. **Prev** (`‹`): `index = (index-1+2) % 2`, `dir="prev"`. Wrap-around confirmed both ways (0→1→0 with Next; 0→1 with Prev).
- Transition style (**[live]** `getAnimations()`): the card's inner content `div` has `key={index}`, so on every click it **re-mounts** (thumbnail `<img>` re-mounts too) and re-plays a CSS animation — `hero-featured-in-right` for Next, `hero-featured-in-left` for Prev: `0.62s cubic-bezier(0.65,0,0.35,1) both`, **opacity 0→1 and `translateX(±32px)→0`** (`+32px` = enters from the right, `-32px` from the left). **No outgoing animation, no cross-fade, no slide of the container**: the old content is removed instantly, the new one animates in. The bordered card, the stepper and the label never animate.
- The same `hero-featured-in-right` also plays once on initial load (SSR class present, no delay, starts with the other hero CSS animations).
- **Autoplay: none.** Idle test 50s (title sampled 1×/s → only slide 1 ever shown) + 12s idle after clicking → no change; the hero modules contain no `setInterval/setTimeout`. Hence no pause-on-hover/focus logic, no timers to cancel, nothing to mirror.
- **Not mirrored anywhere** (no URL/hash/state elsewhere on the page). No swipe/drag/wheel handling.
- Analytics side effects in source (PostHog `HeroCarouselNavigated {direction,to_index}`, `FeaturedNewsClicked`): **omit** in the clone.
- Text per state — see *Content*. At 390 both slides show the title on 2 lines; at 768 the title is 1 line; excerpt is 2 lines (`line-clamp-2`) at every width.

##### Non-interactive states
- Section `data-animation-active`: `"false"` in SSR → `"true"` once in view & page visible & motion allowed. `"false"` again when the hero scrolls out (tested by scrolling to y=2500: attribute flips, rain canvas frames and WebGL draws freeze, SMIL paused, CSS `spin`/`morph` play-state `paused`; scrolling back resumes with no restart — counts continue from where they stopped) or the tab is hidden.
- No hover/press states exist on the background, headline, or subtitle. No cursor effects.

---

#### Animation / canvas / Lottie / SVG-motion analysis

**No Lottie.** Layer stack (bottom → top), all inside `.hero-load-in`:

| z | Layer | Technique | Blend / filter |
|---|---|---|---|
| 1 | Mesh gradient | **WebGL2** canvas (Paper Shaders `MeshGradient`), CSS box 1440×802 | none; no CSS blur/filter — all softness is in the shader |
| 2 | Rain wrapper `.hero-matrix-morph` (24s opacity envelope) containing `canvas.hero-matrix-rain` (z1, `mix-blend-mode: screen`) and `.hero-matrix-fog` (z2) | **Canvas 2D** + CSS gradient | canvas `screen` (see note on isolation); fog = `linear-gradient(#76c47829 0%, #76c4780f 24%, #0000 44%)` (= `rgba(118,196,120,.16)` → `.06` @24% → transparent @44%, top→bottom) |
| 3 | Vignette | CSS | `radial-gradient(ellipse 80% 70% at 50% 50%, color-mix(in srgb, var(--glass-stage-bg) 28%, transparent), var(--glass-stage-bg))` (bg = `#050608`) |
| 4 | Symbol | inline SVG | `mix-blend-mode: overlay` on the `<svg>` |
| 5 | Foreground | HTML | — |

> The whole stack sits in `.hero-load-in` (`will-change: opacity`, so it is its own stacking context: blend modes resolve **inside** it). The rain wrapper also animates `opacity`, which makes it a stacking context too — so the canvas's `screen` blends against the wrapper contents, not the mesh. **[UNVERIFIED reasoning]** — keep the exact nesting (canvas *inside* `.hero-matrix-morph`) and it will match whichever way the browser resolves it.

##### 1. Mesh gradient (WebGL)
- **Library:** Paper Shaders `MeshGradient` (`@paper-design/shaders-react`). The site inlines `ShaderMount` + the mesh fragment shader; I diffed it against npm `0.0.81` (latest, Apache-2.0): same shader, same `minPixelRatio = 2`, `maxPixelCount = 8 294 400`. → **Install `@paper-design/shaders-react@0.0.81`** rather than porting GLSL. It is not yet in `clone/package.json`. **[UNVERIFIED]**: SSR/`import` safety under Next 16 (the host renders an empty `div`, the canvas is created in an effect; use it from a `"use client"` file).
- **Props actually passed:** `speed={0.6 * active}` (0.6 while active, 0 otherwise), `colors={<8 hex strings>}`, `distortion={0.9}`, `swirl={1}`, `grainMixer={0}`, `grainOverlay={0}`, `style={{width:"100%",height:"100%"}}`. Everything else is the library default (`fit:"contain"`, `scale:1`, `rotation:0`, `offsetX/Y:0`, `originX/Y:.5`, `worldWidth/Height:0`, `speed`/`frame` semantics as in the lib). Wrapper: `<div data-hero-mesh aria-hidden class="pointer-events-none absolute inset-0 z-1">` (`z-1` = Tailwind v4 numeric z-index utility).
- **Backing store / DPR:** the lib forces a ≥2× render scale: canvas is **2880×1604** for the 1440×802 box @DPR1 (768×926 → 1536×1852), capped at 8.29M px. Renders every rAF while `speed≠0`, one frame when static. Context attrs actually granted: `webgl2`, antialias true, alpha true, premultipliedAlpha true. Do not hand-tune. (Observation **[live]**: under *emulated* DPR 2/3 the backing store reported 1× CSS size — probably a headless `devicePixelContentBoxSize` quirk; irrelevant when using the same lib.)
- **Shader time:** `u_time = 0.6 × (seconds of *active* time)`; inside the shader `t = 0.5·(u_time + 41.5)` (a fixed first-frame phase offset). The blob pattern lives in a **square of side = min(canvas w, h), centred** (fit=contain), so at 1440×802 the blob positions live in the central 802px and the field simply continues (unstretched) beyond it; at 768×926 / 390×746 the square is the viewport width and is vertically centred. This is why each viewport's reference screenshot looks different, and why any single screenshot is one arbitrary moment (the mesh is *never* periodic — see colour drift).
- **Where the colours come from — `/hero-matrix-field.png` (480×271, in `clone/public/`)**: a photograph of vertically motion-blurred green/olive foliage with a pale sky haze on top and dark bottom. It is **never drawn**. JS loads it via `new Image()` (`decoding="async"`, same-origin), draws it into a **160×90** offscreen canvas (`drawImage(img,0,0,160,90)`, `willReadFrequently`), and keeps the `getImageData` (`{data,width:160,height:90}`) as *field samples*. (Loaded once by the mesh and once by the rain; the network log shows 4 requests. Share one memoised promise in the clone.)
- **Colour pipeline** — **[code], verified [live]**: I ported it and compared with the live WebGL `u_colors` uniforms over 20s (best-fit `t` monotonic in wall time, max |Δ| = 1/255). The Colors agent's `docs/qa/assets/hero/mesh-colors-timeline.json` independently holds reference vectors (t=0: `#72fba3 #5aaa7b #6c7e22 #386248 #2c3f1f #153222 #1d311b #081d1d`).

```ts
// t = seconds hero has been mounted AND active (accumulated from rAF deltas, throttled to ≥33ms; frozen while inactive)
const BLUE = [38, 92, 236];
const blueAmount = (t) => 0.85 * (0.5 + 0.5 * Math.sin(0.042 * t + 4.2));   // dark theme; period 149.6s, min 0 @≈12s, max 0.85 @≈87s, 0.0546 @ t=0
const lerp = (c, to, k) => c.map((v, i) => v + (to[i] - v) * k);
const saturate = ([r,g,b], k) => { const m = (r+g+b)/3; return [r,g,b].map(v => clamp(m + (v - m) * k, 0, 255)); };
const px = (S, u, v) => S.rgb[ round(clamp(v,0,1)*89) * 160 + round(clamp(u,0,1)*159) ];        // nearest sample of the 160×90 field

function greenShift([r,g,b], isTopEdge) {                       // pulls pale/desaturated samples toward BIOS green (56,198,92)
  const mx = Math.max(r,g,b), mn = Math.min(r,g,b);
  const a = Math.min(1, Math.max(0, (mx+mn)/2/255 - 0.45) * (1 - (mx === 0 ? 0 : (mx-mn)/mx)) * (isTopEdge ? 1.1 : 2.6));
  let [R,G,B] = [r + (56-r)*a, g + (198-g)*a, b + (92-b)*a];
  if (isTopEdge) G = Math.min(255, G + 12);
  else { const m = Math.max(R,G,B); if (m > 210) { const k = 210/m; R*=k; G*=k; B*=k; } }   // cap brightness at 210
  return [R,G,B];
}

const MESH_POINTS = [[.5,.05],[.16,.22],[.46,.28],[.74,.25],[.3,.52],[.62,.5],[.4,.74],[.5,.93]];
function sampleFieldMeshColors(t, S) {
  if (!S) return bootstrapColors(t);                            // 4 colours until the PNG is decoded (see below)
  const b = blueAmount(t);
  return MESH_POINTS.map(([x,y], n) => {
    const dx = 0.06  * Math.cos(0.08*t + 1.3*n);
    const dy = 0.045 * Math.sin(0.1*t  + 0.7*n);
    const chroma = 1.62 + 0.12 * Math.sin(0.18*t + n);
    return toHex(saturate(lerp(greenShift(px(S, x+dx, y+dy), n === 0), BLUE, b), chroma)); // '#rrggbb', channels rounded
  });
}
// bootstrap (dark palette bg #050608 panel #1A1C20 warm #360B06 green #8EDC87 blue #42A8D4) — verified against the first live uniform update
function bootstrapColors(t) {
  const o = 0.5 + 0.5*Math.sin(0.125*t + 2), g = 0.22 + 0.28*Math.sin(0.067*t + 1.7), bl = 0.12 + 0.2*Math.sin(0.044*t + 3.1);
  return [ '#050608', mix('#1A1C20','#360B06', 0.08 + 0.06*o), mix('#1A1C20','#8EDC87', g), mix('#8EDC87','#42A8D4', bl + 0.15*o) ];
}
```
- **Colour schedule (React):** state `colors` initial = `bootstrapColors(0)`. A rAF effect (deps `[active, reducedMotion, samples]`): if `reducedMotion` → `setColors(sampleFieldMeshColors(elapsed, samples))` once; else if `active` → per rAF, skip if `now - lastTick < 33ms`, `elapsed += (now - prevNow)/1000`, `setColors(sampleFieldMeshColors(elapsed, samples))`. `<MeshGradient speed={active ? 0.6 : 0} …/>` (the `0.6 * !!active` in source). `elapsed` starts at 0 on mount.
- **What it looks like over time:** green/teal aurora at t≈0 → gradually shifts toward saturated cobalt blue, fully blue around t≈87s (one headless screenshot I took landed there), back to green by t≈150s, repeating; blobs drift continuously. There is no "final" look to match — match the algorithm.
- **Reduced motion:** `active=false` ⇒ `speed 0`, colours frozen at `t=0` (8-colour version once samples load), one static frame. **[live]** 6 draw calls total, none afterwards.

##### 2. Matrix rain (Canvas 2D)
Visual: hundreds of 1–2px-wide vertical streaks (tail) with a brighter head cell (20% of heads are 4px glyphs from `ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ0123456789ACGTアカサタナハマ` that re-roll every frame), drifting **upward** at 20–183 px/s, plus 14–28 wide soft vertical "panes" of light with a moving bright sweep. Colours are sampled from the same field PNG (so the streaks look like the foliage tinted BIOS-green, drifting to blue with `blueAmount`). Faint by design: tail alpha ≤ 0.3.

**Envelope (CSS):** wrapper `.hero-matrix-morph { opacity:0; animation: 24s ease-in-out infinite hero-matrix-morph }`, keyframes `0%,10% {opacity:0}  35%,65% {opacity:1}  88%,100% {opacity:0}` ⇒ hidden 0–2.4s, fades in to 8.4s, full 8.4–15.6s, fades out to 21.1s, hidden to 24s, loops. `animation-play-state: paused` when `[data-animation-active=false]`. The 24s clock starts when the hero first becomes active (the animation is created paused because SSR has `data-animation-active="false"`; **[live]** its `startTime` = the activation moment, not first paint). `reduce`: `opacity:1; animation:none`.

**Config tiers** (`navigator` sniffed once in an effect; state initialises to MEDIUM so SSR/first render use it):
```ts
detectTier():
  if (matchMedia('(prefers-reduced-motion: reduce)').matches)           return { ...LOW, enableMatrixRain: true }      // static single frame
  if (navigator.connection?.saveData || effectiveType in ['2g','slow-2g']) return LOW                                   // rain OFF
  const mobile = matchMedia('(max-width: 767px)').matches, cores = navigator.hardwareConcurrency ?? 8, mem = navigator.deviceMemory ?? 8
  if (mobile || cores < 6 || mem < 6)                                    return LOW                                      // rain OFF  ← the ≤767px case
  if (cores < 10 || mem < 8)                                             return MEDIUM
  return HIGH
//            dprMax  stride  maxStreams  panes  rain   frame gap
// LOW          1       3       160         0     off     —
// MEDIUM       1.25    2       520         14    on      45ms
// HIGH         1.5     1       1100        28    on      33ms      (the Mac used for extraction/probes: 14 cores, deviceMemory 32 → HIGH)
```
**Ordering quirk to keep (it changes what you see):** streams/panes are (re)built only inside `resize()`, which runs when `clientWidth`/`clientHeight`/`dpr` differ from the last build. The first build happens with the initial MEDIUM config; after the tier effect flips `cfg` to HIGH the size is unchanged, so **at DPR ≤ 1.25 a HIGH machine keeps the MEDIUM build** (**[live]** 14 panes = 28 `createLinearGradient`/frame, ~15 400 `fillRect` + ~92 `fillText` per frame @1440×802; **[derived]** 481 streams = 241 even + 240 odd columns of the 480 cols). At DPR > 1.25 the clamped dpr changes 1.25 → 1.5 ⇒ **rebuild with HIGH** (**[live]** @DPR2 canvas backing = 2160×1203, i.e. dpr 1.5; up to 1100 streams, 28 panes). Port the same `useState(MEDIUM)` + effect ordering rather than "fixing" it. The throttle uses the *current* tier (33ms HIGH, 45ms otherwise).

**Sizing:** `dpr = min(devicePixelRatio || 1, cfg.dprMax)`; `canvas.width = round(clientWidth*dpr)`, `height` likewise, `ctx.setTransform(dpr,0,0,dpr,0,0)`; canvas CSS `absolute inset-0 h-full w-full` (1440×802 CSS). `ResizeObserver` → rebuild on change (window resize rebuilds with the current tier).

**Deterministic generators** (no `Math.random`):
```ts
const w  = (x)    => fract(43758.5453 * Math.sin(12.9898 * x));
const h2 = (a, b) => fract(43758.5453 * Math.sin(127.1 * a + 311.7 * b));
const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ0123456789ACGTアカサタナハマ";
function newStream(col, rows, seed, depth) {                 // one "column stream"; cell pitch is 3px both axes
  const n = w(seed), s = w(seed+1.7), a = w(seed+3.1), o = w(seed+5.3);
  return { col, y: rows + 16*n, speed: 12 + 30*s /* rows/s */, length: 14 + floor(70*a) /* cells */,
           seed: floor(1000*seed), sparkle: o > 0.8, depth: depth ?? w(seed+7.9) };
}
function buildStreams(width, height, cfg) {                  // called on (re)size
  const cols = ceil(width/3), rows = ceil(height/3); let seed = 1; const out = [];
  const passes = cfg.stride <= 1 ? 3 : 2;
  for (let p = 0; p < passes; p++) {
    const start = cfg.stride <= 1 ? p : p * Math.max(1, floor(cfg.stride/2));
    for (let col = start; col <= cols; col += cfg.stride) {
      if (out.length >= cfg.maxStreams) return sortByDepthAsc(out);
      const s = newStream(col, rows, seed++);
      s.y = w(seed) * (rows + s.length);                     // note: uses the *incremented* seed
      out.push(s);
    }
  }
  return sortByDepthAsc(out);                                // far (low depth) streams drawn first
}
function buildPanes(width, cfg) {                            // vertical light columns
  return range(cfg.panes).map(r => ({ x: w(9.17*r+1)*width, w: 12 + w(9.17*r+2)**2 * 92,
     phase: w(9.17*r+3)*2*PI, speed: 0.12 + 0.4*w(9.17*r+4), mid: 0.3 + 0.4*w(9.17*r+5) }));
}
```
**Per-frame draw** (`time` = accumulated active seconds, `dt` = clamped frame delta):
```ts
loop(now):                                   // rAF; dark theme only
  if (now - lastDrawn < (tier === 'high' ? 33 : 45)) return requestAnimationFrame(loop)
  dt = min((now - prevNow)/1000, 0.1); prevNow = lastDrawn = now; time += dt
  draw(time, dt); requestAnimationFrame(loop)
// inactive (off-screen/hidden): draw ONE frame at current time with dt=0 and stop the loop. reduced-motion: draw once at time=0, dt=0.

draw(time, dt):
  ctx.clearRect(0,0,W,H)                     // W,H = CSS px (transform handles dpr)
  blue = blueAmount(time)                    // same function as the mesh
  if (dt > 0) for each stream s:             // advance (upward)
     s.y -= s.speed * (0.55 + 0.9*s.depth) * dt
     if (s.y + s.length < -2) replace with newStream(s.col, ceil(H/3), seedCounter++ /* starts at 1000 */, s.depth)
  // ── panes (fog columns + travelling sweep) ──
  paneRGB  = lerp([96,200,110],  BLUE, blue);  sweepRGB = lerp([178,244,168], BLUE, blue)
  for each pane d:
     p = 0.5 + 0.5*sin(time*d.speed + d.phase);   a = 0.045 + 0.11*p
     fillRect(d.x, 0, d.w, H) with vertical gradient: rgba(paneRGB,0) @0 → rgba(paneRGB,a) @d.mid → rgba(paneRGB,0) @1
     cy = ((time*(0.05 + 0.12*d.speed) + d.phase) % 1.4 - 0.2) * H;  half = 0.2*H;  sa = 0.05 + 0.07*p
     fillRect(d.x, cy-half, d.w, 2*half) with gradient: rgba(sweepRGB,0) @0 → rgba(sweepRGB,sa) @.5 → rgba(sweepRGB,0) @1
  // ── streams ──
  ctx.font = "600 4px ui-monospace, SFMono-Regular, Menlo, monospace"; textAlign='left'; textBaseline='top'
  sparkleOK = tier !== 'low'; frameK = floor(30*time)
  for each stream s (depth ascending):
     row0 = floor(s.y); x = 3*s.col;  fx = x / W;  fy = clamp(3*row0 / H, 0, 1)
     kh = 0.5 + 0.5*s.depth;  bright = 0.82 + 0.28*s.depth;  wid = 0.75 + 0.7*s.depth
     T = sampleStreakRgb(S, fx, fy, time)            // head colour source, chroma 1.66
     R = sampleStreakRgb(S, fx, fy, time, 1.5)       // tail colour source
     head = lerp(T, [255,255,255], (0.42 + 0.32*(1-fy)) * (0.7 + 0.3*s.depth))
     for t = 0..s.length:                            // t=0 is the head (top); the tail extends DOWN (i = row0 + t) while streams move UP
        i = row0 + t;  if (i < -1 || i > ceil(H/3)+1) continue
        alpha = t===0 ? min(1, 0.8*(s.sparkle ? 1.08 : 1))                       // dark theme
                      : 0.3 * (1 - t/max(1,s.length)) ** 1.7
        alpha *= (0.78 + 0.22*h2(s.seed + t, frameK + 7)) * kh;   if (alpha < 0.012) continue
        y = 3*i
        mul = t===0 ? bright : (0.85 + 0.3*h2(s.seed + 3*t, frameK + 2)) * bright   // NB head uses `bright`, tail uses jittered `mul`
        rgb = (t===0 ? head : R).map(v => round(v * mul))
        ctx.globalAlpha = alpha; ctx.fillStyle = `rgb(${rgb})`
        if (t===0 && s.sparkle && sparkleOK)  ctx.fillText(GLYPHS[ floor(h2(s.seed, frameK + 0.7) * GLYPHS.length) ], x - 0.5, y)
        else ctx.fillRect(x, y, (t===0 ? 1.8 : 1.2) * wid, 3.6)
  ctx.globalAlpha = 1

sampleStreakRgb(S, u, v, time, chroma = 1.66) =
   saturate( lerp( greenShift(px(S,u,v), v < 0.12), BLUE, blueAmount(time) ), chroma )
```
- Head colour pipeline **verified [live]**: for three heads read from a live frame (fillStyle `#80907c`, `#606e63`, `#797c5f`) the ported `sampleStreakRgb → whiten → ×bright` reproduces them within ±3/255 for depth ≈ 0–0.1, `t`≈20–25s.
- **Static/reduced-motion draw:** heads are drawn as rects (tier LOW ⇒ no glyphs), streams at their seeded initial positions, wrapper `opacity:1` — a faint static rain.
- **Pointer:** none. **Scroll:** only via the activity gate. **Resize:** rebuild (above). **Off-screen/hidden tab:** loop stops; wrapper animation paused.

##### 3. Symbol (BIOS-mark outline)
- **Geometry:** wrapper `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto`, inline `aspect-ratio:29 / 32; transform: translate(-45.4%, -50.3%)` → 610.5×673.7 @1440 (84% of 802), 675.8×745.7 @768, 343.2×378.7 @390, 610.5×673.7 @1024. The `<svg viewBox="0 0 29 32">` fills it; path is the BIOS mark (identical `d` to `BiosMark`/`BiosMarkAnimated`).
- **Strokes:** two identical paths (length 156.84 user units), `stroke-width 1` + `vector-effect: non-scaling-stroke` (always 1 CSS px), `stroke-linejoin: round`, `fill: none`. Path 1: `stroke="var(--glass-stage-muted)"` `stroke-opacity 0.55` (`--glass-stage-muted` = `color-mix(in srgb,#c9d4e4 48%,transparent)`, so effective ≈ `rgba(201,212,228,0.26)`). Path 2: `stroke="url(#bios-glance)"` (the moving glint).
- **Spin (CSS):** `.hero-symbol-backdrop svg { mix-blend-mode: overlay; animation: 200s linear infinite hero-symbol-spin }`, `0%{rotate(0deg)} 100%{rotate(360deg)}`, `transform-origin: 45.4% 50.3%` (inline). **[live]** angle = 360·t/200 exactly (55.5° at t=30.8s). One full turn per 200s (1.8°/s). Clock starts at activation (paused-until-active, same reason as the rain). `reduce`: `animation:none`. Paused with `[data-animation-active=false]`.
- **Glint (SMIL):** `<linearGradient id="bios-glance" x1=0 y1=0 x2=1 y2=1>` (objectBoundingBox) stops: `0 #fff/0`, `.38 #fff/0`, `.5 #fff/1`, `.62 #fff/0`, `1 #fff/0`, containing `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite">` (linear). **[live]** `gradientTransform.animVal.e = f = -1.2 + 2.4·((t mod 3.6)/3.6)` at 6 samples. Derived: the white band (triangular, 24% of the bbox diagonal wide) crosses the outline during `t mod 3.6 ∈ ≈[0.87s, 2.73s]` (≈1.9s visible, ≈1.7s dark), moving along the (1,1) diagonal of the *rotated* symbol; where the band intersects the 1px path you see a bright arc segment — this is the "bright dashed arc on the lower blob" in the extraction screenshot (not a stroke-dash animation; there is no `stroke-dashoffset`). Because the gradient lives in the svg's user space it rotates with the symbol. Not rendered under `reduce` (`animateTransform` omitted).
- `svg.pauseAnimations()` when `!(active && !reduced)`, `unpauseAnimations()` otherwise (**[live]** `animationsPaused()` true off-screen). `BiosMarkAnimated` in the clone does not do this — add the ref/effect.

##### 4. `hero-load-in` and the load choreography — **[live]** all CSS animations share one `startTime` (first style resolution of the SSR HTML), the rain/spin start when activated
| Element | Animation | Duration | Delay | Easing | Fill |
|---|---|---|---|---|---|
| `.hero-load-in` (entire bg stack) | `hero-load-in` opacity 0→1 | 2.6s | 0 | `cubic-bezier(.4,0,.2,1)` | both |
| each `.hero-row` | `hero-row-open`: `grid-template-rows 0fr→1fr` (initial `0fr`) | .46s | `--row-delay` | `cubic-bezier(.22,1,.36,1)` | both |
| each `.hero-row-inner` | `hero-row-rise`: `translateY(.5em)→0` | .46s | `--row-delay` | same | both |
| each `.hero-letter` | `hero-letter-rise`: `opacity 0→1`, `translateY(.6em)→0` | .44s | `--letter-delay` | same | both |
| `.hero-subtitle` | `hero-subtitle-in` opacity 0→1 | .6s | `var(--subtitle-delay, 1.5s)` (var unset → **1.5s**) | `ease-out` | both |
| card content `.hero-featured-in-right` | `opacity 0→1`, `translateX(32px)→0` | .62s | 0 | `cubic-bezier(.65,0,.35,1)` | both |

Title delay formula (**[code]**, reproduces every value in `dom.html`): split text on `"\n"` into rows `r`; count letters `n` across the whole title **excluding spaces**; `row-delay = 60 + 38·n_before_row + 700·r` ms; `letter-delay = 60 + 38·i + 700·r` ms where `i` = global letter index. Row 1 (9 letters) starts 60ms; row 2 = 60+342+700 = **1102ms**; row 3 (after 22 letters) = 60+836+1400 = **2296ms**; last letter `.` = 2562ms, ends 3002ms. Words are `inline-block whitespace-nowrap`, separated by a text-node space.
Layout effect (**[live]** sampled h1 height over time): the text column is bottom-anchored (`justify-end`) and rows start at height 0 (`hero-row-clip` has `min-height:0; overflow:hidden; margin-bottom:-.14em; padding-bottom:.14em` to protect descenders), so the h1 **grows upward** row by row (h1 height 0 → 60 → 120 → 180px; top 615.6 → 435.6) while the subtitle stays at y=639.6 (fades in over 1.5–2.1s). All of this only under `prefers-reduced-motion: no-preference`; under `reduce` the rows/letters are simply visible (`opacity:1; transform:none; grid-template-rows:1fr`), no fade on bg/subtitle/card.

##### 5. Reduced motion / off-screen / resize summary
| Thing | `prefers-reduced-motion: reduce` | off-screen or tab hidden | resize |
|---|---|---|---|
| `hero-load-in`, subtitle, letters/rows, featured entrance | `animation:none`, final state | n/a (finished) | — |
| mesh | speed 0, static frame at t=0 colours | speed 0 (loop stops), resumes | lib re-renders on resize |
| rain | wrapper `opacity:1`, one static frame, LOW-style heads | loop stops, one static redraw; morph paused | rebuild streams/panes |
| symbol | no spin, no glint element | spin paused, `pauseAnimations()` | CSS-driven |
| carousel transitions | `animation:none` (content swaps instantly) | — | — |
`prefers-reduced-motion` in the activity hook is read via `matchMedia("(prefers-reduced-motion)")` and only applied after hydration (`useSyncExternalStore` server snapshot = false).

```ts
// useAnimationActivity(ref) — [code]
inView   = IntersectionObserver(ref.current, { threshold: 0 /* "some" */, margin: undefined }) // initial false
pageVisible = !document.hidden  (listens to 'visibilitychange'; initial true)
reducedMotion = hydrated && matchMedia('(prefers-reduced-motion)').matches
return { inView, pageVisible, reducedMotion, active: inView && pageVisible && !reducedMotion }
// section gets data-animation-active={active}
```

##### 6. Responsive re-flow (data from `elements.<vw>.jsonl`, live probes)
- **Background:** mesh canvas always fills the section (backing 2880×1604 @1440 and 1536×1852 @768 **[live]**; 780×1492 @390 expected from the lib's 2× minimum, not measured at DPR1); composition anchors to the short side, so it is re-composed, not cropped/scaled. The rain canvas fills the section at ≥768px and **does not exist at <768px** (tier LOW). Symbol wrapper: `w-[88vw]` (below 1024px, height from aspect-ratio) → 84% of section height at `lg:` (≥1024px).
- **Foreground:** ≥1024px (`lg:`): 12-col grid, headline block `col-span-7` (bottom padding 72px), card block `col-span-5` (bottom padding 40px, card `max-w-sm` = 384px, right-aligned). <1024px: single column `grid-cols-1 items-end gap-y-12` (48px), headline block above, card block below at full width (720px @768, 342px @390).
- Headline `60px/60px` @1024 and 1440 (`lg:text-display-xl`) → `44px/46.64px` @768 and @390 (`phone:text-display-md`; the 800–1023px `tablet:text-display-lg` size is not among the 4 extraction viewports — see `typography.md`), subtitle `max-w-md` (448px) below 800px, `tablet:max-w-xl` (576px) ≥800px; `<br>` only ≥800px, so subtitle wraps naturally at 390.
- Card at 390: link 288px, text column 194px → title 2 lines; at 768: link 666px, text 572px → title 1 line. Stepper always 46px wide, 94px tall.

---

#### Content (verbatim)

**Headline (`h1`)** — accessible/sr-only text: `Design new medicines from a prompt.`
Visual rows (3 rows, each `aria-hidden`): `Design new` / `medicines from` / `a prompt.`

**Subtitle:** `BIOS reads the literature, designs the binder,` + (a `<!-- -->` split, a space, `<br class="hidden tablet:block">`) + `and builds it in the lab.`

**Label (DOM text):** `Featured news` (rendered uppercase via `uppercase`, mono `text-label-mono`).

**Carousel slides** (full data in `docs/qa/assets/hero/featured-news-items.json`):

| # | Title | Excerpt (rendered, `line-clamp-2`) | href / target / rel | Cover (Sanity, crop already baked in local file) |
|---|---|---|---|---|
| 1 | `Designing Medicine, One Binder at a Time` | `Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.` | `/blog/designing-medicine-one-binder-at-a-time` / — / — | `https://cdn.sanity.io/images/u5m1n653/production/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp?rect=0,33,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` → `/images/7149320d…-1600x905.webp` |
| 2 | `Literature Agent` | `Today we're launching BIOS, a powerful AI Scientist. BIOS coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.` | `https://ai.bio.xyz/blog/introducing-bios` / `_blank` / `noreferrer` | `…/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp?rect=0,28,1600,840&w=1200&h=630&q=85&fit=crop&auto=format` → `/images/89332df4…-1600x896.webp` |

(Slide data also carries an unrendered `meta`: slide 1 `announcement · 06/26`, slide 2 `Vision · ai.bio.xyz` — never shown.) Slide 2 is titled **"Literature Agent"**, not "Introducing BIOS" as the unit brief guessed (the URL slug is `introducing-bios`).
**Buttons:** `aria-label="Next featured item"` glyph `›`; `aria-label="Previous featured item"` glyph `‹`. **Images:** `alt=""`. **SVG:** `<title>BIOS symbol</title>` (svg is `aria-hidden`). No tooltips, no other hidden/collapsed text.
Page metadata delivered with this section (global, FYI): `<title>` `BIOS · Design new medicines from a prompt`; description `BIOS reads the literature, designs the binder, and builds it in the lab, from a single prompt.`; og:image `https://ai.bio.xyz/og-image.png`.

---

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `/hero-matrix-field.png` (480×271, 153 301 B) | **Not displayed.** Data source only: `Image → 160×90 canvas → getImageData` for mesh colours and rain streak colours | in `clone/public/` | n/a | n/a |
| `/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` | slide 1 thumbnail | in `clone/public/images/` — **actually 1200×630** (already the Sanity `rect` crop) | 64×64 CSS px, `rounded-md` (8px) | `object-cover` (plain — no extra offset/crop math; verified: pixel comparison against the live thumbnail best-matches a centred cover of this file) |
| `/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` | slide 2 thumbnail | in `clone/public/images/` — 1200×630 | 64×64 | `object-cover` |
| inline SVG `svgs/0.svg` (BIOS symbol, 29×32 viewBox, 2 stroked paths, gradient `#bios-glance`) | `HeroSymbol` | covered by `BiosMarkAnimated` in `clone/src/components/icons.tsx` (path string-equal) — needs stroke-colour fix + SMIL pause (Flags) | 610.5×673.7 (lg), see Geometry | `preserveAspectRatio="xMidYMid meet"` |
| `@paper-design/shaders-react@0.0.81` (npm) | `HeroMesh` | **NEEDED** (`npm i @paper-design/shaders-react@0.0.81`; pulls `@paper-design/shaders@0.0.81`) | canvas 1440×802 CSS | n/a |
| glyph/pixel fonts | rain uses the system monospace stack `ui-monospace, SFMono-Regular, Menlo, monospace` at 4px | no asset | — | — |
| Fonts for text | headline `font-display` (TWK Everett → clone stand-in `font-heading`), body `font-sans`, label `font-mono` | see Typography | — | — |

No Lottie JSON, no video, nothing to save under `docs/qa/assets/hero/` except `featured-news-items.json` (written) and the Colors agent's `mesh-colors-timeline.json`.

---

#### Suggested file/component breakdown

```
clone/src/components/sections/hero/
  index.tsx               // server: <Hero/> → <HeroStage title=… subtitle=… underlay={<HeroMatrixRain/>} aside={<FeaturedNews items={FEATURED_ITEMS}/>}/>
  content.ts              // HERO_TITLE = "Design new\nmedicines from\na prompt."; subtitle strings; FEATURED_ITEMS (from featured-news-items.json, local covers)
  hero-stage.tsx          // "use client" — section shell, useAnimationActivity, bg stack, <HeroMesh/>, underlay slot, vignette, <HeroSymbol/>, content grid slots
  hero-title.tsx          // server (pure) — sr-only + row/word/letter spans with delay CSS vars
  hero-mesh.tsx           // "use client" — MeshGradient + colour rAF loop
  hero-symbol.tsx         // "use client" — wrapper div + BiosMarkAnimated + pauseAnimations effect
  hero-matrix-rain.tsx    // "use client" — canvas, ResizeObserver, tier detection, rAF loop
  matrix-rain-engine.ts   // pure: TIERS, detectTier, newStream, buildStreams, buildPanes, draw(ctx, state, time, dt)
  hero-field.ts           // pure(+Image): loadHeroFieldSamples (memoised), blueAmount, greenShift, sampleFieldMeshColors, sampleStreakRgb
  featured-news.tsx       // "use client" — carousel (label + card + stepper)
clone/src/lib/use-animation-activity.ts   // "use client" hook, shared with pipeline/footer units
clone/src/app/globals.css                 // append the hero keyframes/classes below
```
**Client boundary:** `Hero` (server) → `HeroStage` is the first `"use client"`. Server-rendered `HeroTitle` and the subtitle `<p>` are passed as `title`/`subtitle` **props** (a client component may receive server-rendered nodes), so headline HTML stays server-rendered and the SSR `<h1>` still contains the letter spans (the source SSRs them — the animation starts at first paint, before hydration). `FeaturedNews` and `HeroMatrixRain` are client leaves rendered from the server file. Keep the SSR default `data-animation-active="false"` and let the hook flip it.

**CSS to add to `globals.css`** (authoritative rules from the site CSS; dark theme only — the source's `[data-theme=light]` overrides and the unused `.hero-pixel-grid` are omitted):
```css
.glass-stage{background:var(--glass-stage-bg);color:var(--glass-stage-fg);transition:background-color .3s,color .3s}
.hero-symbol-backdrop svg{mix-blend-mode:overlay;animation:200s linear infinite hero-symbol-spin}
[data-animation-active=false] .hero-symbol-backdrop svg{animation-play-state:paused}
@keyframes hero-symbol-spin{0%{transform:rotate(0)}to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.hero-symbol-backdrop svg{animation:none}}
.hero-matrix-morph{opacity:0;animation:24s ease-in-out infinite hero-matrix-morph}
[data-animation-active=false] .hero-matrix-morph{animation-play-state:paused}
@keyframes hero-matrix-morph{0%,10%{opacity:0}35%,65%{opacity:1}88%,to{opacity:0}}
.hero-matrix-rain{z-index:1;mix-blend-mode:screen}
.hero-matrix-fog{z-index:2;background:linear-gradient(#76c47829 0%,#76c4780f 24%,#0000 44%)}
@media (prefers-reduced-motion:reduce){.hero-matrix-morph{opacity:1;animation:none}}
.hero-load-in{will-change:opacity;animation:2.6s cubic-bezier(.4,0,.2,1) both hero-load-in}
@keyframes hero-load-in{0%{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hero-load-in{animation:none}}
.hero-row{grid-template-rows:1fr;display:grid}
.hero-row-clip{min-height:0;margin-bottom:-.14em;padding-bottom:.14em;overflow:hidden}
.hero-row-inner{display:block}
.hero-letter{display:inline-block}
@media (prefers-reduced-motion:no-preference){
  .hero-row{animation:.46s cubic-bezier(.22,1,.36,1) both hero-row-open;animation-delay:var(--row-delay,0s);will-change:grid-template-rows;grid-template-rows:0fr}
  .hero-row-inner{animation:.46s cubic-bezier(.22,1,.36,1) both hero-row-rise;animation-delay:var(--row-delay,0s);will-change:transform;transform:translateY(.5em)}
  .hero-letter{opacity:0;animation:.44s cubic-bezier(.22,1,.36,1) both hero-letter-rise;animation-delay:var(--letter-delay,0s);will-change:transform,opacity;transform:translateY(.6em)}
}
@keyframes hero-row-open{to{grid-template-rows:1fr}}
@keyframes hero-row-rise{to{transform:translateY(0)}}
@keyframes hero-letter-rise{to{opacity:1;transform:translateY(0)}}
.hero-subtitle{animation:.6s ease-out both hero-subtitle-in;animation-delay:var(--subtitle-delay,1.5s);will-change:opacity}
@keyframes hero-subtitle-in{0%{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hero-subtitle{animation:none}}
.hero-featured-in-right{animation:.62s cubic-bezier(.65,0,.35,1) both hero-featured-in-right}
.hero-featured-in-left{animation:.62s cubic-bezier(.65,0,.35,1) both hero-featured-in-left}
@keyframes hero-featured-in-right{0%{opacity:0;transform:translate(32px)}to{opacity:1;transform:translate(0)}}
@keyframes hero-featured-in-left{0%{opacity:0;transform:translate(-32px)}to{opacity:1;transform:translate(0)}}
@media (prefers-reduced-motion:reduce){.hero-featured-in-right,.hero-featured-in-left{animation:none}}
```

**Featured-news implementation notes:** `key={index}` on the inner content `div` is what replays the animation (do not animate via state flags); toggle `hero-featured-in-right`/`-left` by `dir`. Render the stepper only if `items.length > 1`. Use `next/link` for slide 1, `<a target="_blank" rel="noreferrer">` for slide 2 (`external`). Thumbnail: `<Image fill sizes="128px" alt="" className="object-cover transition-transform duration-500 group-hover:scale-[1.04]">` (or a plain `<img>` with the same absolute-fill style); the local files are 1200×630 already-cropped, so no offset math. Remember Tailwind v4 `group-hover:scale-*` uses the `scale` property (fine as-is).

---

### Flags for merge

1. **RECON.md conflict:** RECON says the hero background is "ambient Lottie". It is **WebGL Paper-Shaders MeshGradient + Canvas-2D rain + CSS vignette + rotating stroked SVG**; the `__lottie_element_*` ids belong to the vision section. No `lottie-web` needed for the hero.
2. **New dependency:** `@paper-design/shaders-react@0.0.81` (Apache-2.0, latest on npm as of this run; shader source identical to the site's inlined copy). Not in `clone/package.json`. **[UNVERIFIED]** how it behaves when imported in a Next 16 client component during SSR/build — smoke-test; fall back to `next/dynamic(..., {ssr:false})` inside the client file if needed. `clone/AGENTS.md` warns Next 16 differs from training data: builder must read `node_modules/next/dist/docs/` first (esp. client/server boundaries, `next/image`, `next/link`).
3. **Tokens (Colors agent):** the section needs `--glass-stage-bg: #050608`, `--glass-stage-fg: #c9d4e4`, `--glass-stage-muted: color-mix(in srgb,#c9d4e4 48%,transparent)` (all in `:root`). Note `BiosMarkAnimated` hard-codes `stroke="var(--color-bios-muted)"` (`#939aa6`, solid) but the source symbol uses `var(--glass-stage-muted)` (≈`rgba(201,212,228,.48)`); fix by CSS override (author CSS beats the presentation attribute), e.g. `.hero-symbol-backdrop svg path:first-of-type{stroke:var(--glass-stage-muted)}`, or add a prop.
4. **Local cover images are already crops:** despite the `-1600x905`/`-1600x896` filenames both files are **1200×630** (the Sanity `rect`+`fit=crop` result). Use plain `object-cover`. (I initially assumed 1600-wide originals and derived crop offsets — pixel-comparison against the live thumbnail proved that wrong.)
5. **Shared hook:** `useAnimationActivity` (IntersectionObserver ∧ page-visible ∧ ¬reduced-motion → `data-animation-active`) is a shared module in the source (also used by other canvas units); create once in `clone/src/lib/` for the pipeline/footer agents to reuse. Its CSS contract: `[data-animation-active=false] …{animation-play-state:paused}`.
6. **Utilities used but defined elsewhere (Typography/Layout):** `font-display`, `text-display`, `text-display-md/-lg/-xl`, `text-body-lg`, `text-label-mono`, `phone:`/`tablet:` variants, `supports-[height:100dvh]:`. `font-display` → clone `font-heading` (Space Grotesk stand-in). `z-1` is Tailwind v4 numeric z.
7. **Section height depends on viewport height** (`clamp(540px, 100dvh − 110px, 1080px)` + 12px) — Spacing agent has the table; the bg layers use `inset-y-0` so they follow it.
8. **Time-dependent visuals:** mesh + rain + symbol never repeat exactly; reference PNG screenshots are single arbitrary moments (the extraction shots span green → olive/blue looks). Compare algorithms, not pixels. Mesh drifts to full blue near t≈87s of active time.
9. **Quirks to preserve (documented above):** (a) rain tier ordering → HIGH machines at DPR≤1.25 keep a MEDIUM-built rain; (b) `hero-matrix-morph`/spin clocks start at *activation*, other CSS animations at first paint; (c) SSR `data-animation-active="false"`; (d) stepper only when >1 slide; (e) `key={index}` remount replay; (f) no autoplay.
10. **Dark theme only.** The source has full `[data-theme=light]` variants (soft-light symbol, multiply rain, light palette `#c8e8b8`…); not covered — the clone has no theme switch.
11. **Unverified / observations:** (a) reduced-motion headless screenshot showed the static mesh stopping ≈50px above the hero's bottom edge although the mesh canvas measured a full 2880×1604 — could be a headless compositing artefact **[UNVERIFIED]**; (b) blend-context reasoning for `screen`/`overlay` (see note under the layer table) **[UNVERIFIED]**; (c) real-GPU frame rates not measurable (headless software GL ran the rain at ~1–3 fps, so the 33/45ms throttle and speeds are from code, cross-checked only structurally: 481 streams, 14 panes, ~92 glyph heads/frame, y positions multiples of 3px, glyph x = 3·col − 0.5); (d) analytics (PostHog) calls in source omitted.
12. **hrefs:** slide 1 is an in-site route absent from the clone → map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` at build time (source has no `target` on it; slide 2 is already absolute + `_blank`). Site meta description includes ", from a single prompt." whereas `clone/src/app/layout.tsx` omits it (global metadata, not this unit).
13. `docs/qa/assets/hero/featured-news-items.json` (written by me) holds the two slides verbatim; `mesh-colors-timeline.json` (Colors agent) holds mesh reference vectors — my independent port reproduced its `t=0` row exactly.

---

## Screenshot Reference
`docs/qa/sections/hero/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
