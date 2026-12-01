## Components — Hero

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

### Component inventory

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

### shadcn / Radix detection

**None.** `dom.html` contains no `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, and no `role=` attributes at all. The stepper buttons are bespoke class strings
(not a shadcn `Button` variant): use plain `<button type="button">` with the exact classes below. `clone/src/components/ui/button.tsx` should **not** be used.
Data attributes that do exist (all non-Radix): `data-animation-active`, `data-hero-mesh`, `data-paper-shader` (added by the shader lib), `data-animation-canvas="hero-matrix"`, `data-nimg="fill"` (next/image).

---

### DOM structure (verbatim)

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

### Interaction states — measured, not assumed

Everything below was exercised in isolated Chromium (1440×900) **[live]** unless tagged.

#### Featured-news card `<a>`
| State | Trigger | Change | Duration / easing |
|---|---|---|---|
| rest | — | border `rgba(201,212,228,0.16)` (`color(srgb .788235 .831372 .894118 / .16)`), bg `rgba(5,6,8,0.55)`, `backdrop-filter: blur(12px)`, radius 14px, cursor pointer | — |
| hover | pointer over the `<a>` | border alpha 0.16 → **0.32** (`rgba(201,212,228,.32)`, computed as `oklab(0.866416 -0.00534779 -0.0245877 / 0.32)`); thumbnail `scale` 1 → **1.04** (Tailwind v4 uses the `scale` property; `transform` stays `none`); title/excerpt colours unchanged | border: `transition-colors` = **150ms** `cubic-bezier(0.4,0,0.2,1)`; image: `transition-transform` = **500ms** `cubic-bezier(0.4,0,0.2,1)` (transitions `transform, translate, scale, rotate`) |
| focus-visible | keyboard focus | UA focus ring only: `outline: rgb(201,212,228) auto 1px; outline-offset: 1px` (no author focus style on the link) | instant |
| active/pressed | mouse down | no style | — |
| slide 2 click | click | opens `https://ai.bio.xyz/blog/introducing-bios` in a **new tab** (popup event observed); main page stays put | — |
| slide 1 click | click | **[code]** client-side navigation to `/blog/designing-medicine-one-binder-at-a-time` (`next/link`); not exercised live (would leave the page) | — |

`hover.json` agrees (only border-colour diffs on the link, only bg on the button; it does not capture the image `scale`).

#### Stepper buttons (`Next featured item`, `Previous featured item`)
| State | Trigger | Change | Timing |
|---|---|---|---|
| rest | — | bg transparent, colour `rgb(201,212,228)`, 44×45.5px each (`min-h-11 min-w-11 grow`), 1px separator `rgba(201,212,228,.16)` between | — |
| hover | pointer | bg → `rgba(201,212,228,0.12)` | 150ms `cubic-bezier(0.4,0,0.2,1)` |
| focus-visible | Tab | `box-shadow: 0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (`ring-2 ring-white ring-offset-2 ring-offset-[#050608]`) **plus** UA `outline: rgb(201,212,228) auto 1px` (offset 0) — both are present in the computed style | instant |
| activate | click / **Enter** / **Space** (native button) | see state machine | — |
| ArrowLeft/Right, Escape | — | **no handlers** (ArrowLeft tested: no change) | — |
| disabled | — | never disabled (2 slides, wraps) | — |

#### Carousel state machine (2 slides)
State = `{ index ∈ {0,1}, dir ∈ {"next","prev"} }`, initial `{0, "next"}`.
- **Next** (`›`): `index = (index+1) % 2`, `dir="next"`. **Prev** (`‹`): `index = (index-1+2) % 2`, `dir="prev"`. Wrap-around confirmed both ways (0→1→0 with Next; 0→1 with Prev).
- Transition style (**[live]** `getAnimations()`): the card's inner content `div` has `key={index}`, so on every click it **re-mounts** (thumbnail `<img>` re-mounts too) and re-plays a CSS animation — `hero-featured-in-right` for Next, `hero-featured-in-left` for Prev: `0.62s cubic-bezier(0.65,0,0.35,1) both`, **opacity 0→1 and `translateX(±32px)→0`** (`+32px` = enters from the right, `-32px` from the left). **No outgoing animation, no cross-fade, no slide of the container**: the old content is removed instantly, the new one animates in. The bordered card, the stepper and the label never animate.
- The same `hero-featured-in-right` also plays once on initial load (SSR class present, no delay, starts with the other hero CSS animations).
- **Autoplay: none.** Idle test 50s (title sampled 1×/s → only slide 1 ever shown) + 12s idle after clicking → no change; the hero modules contain no `setInterval/setTimeout`. Hence no pause-on-hover/focus logic, no timers to cancel, nothing to mirror.
- **Not mirrored anywhere** (no URL/hash/state elsewhere on the page). No swipe/drag/wheel handling.
- Analytics side effects in source (PostHog `HeroCarouselNavigated {direction,to_index}`, `FeaturedNewsClicked`): **omit** in the clone.
- Text per state — see *Content*. At 390 both slides show the title on 2 lines; at 768 the title is 1 line; excerpt is 2 lines (`line-clamp-2`) at every width.

#### Non-interactive states
- Section `data-animation-active`: `"false"` in SSR → `"true"` once in view & page visible & motion allowed. `"false"` again when the hero scrolls out (tested by scrolling to y=2500: attribute flips, rain canvas frames and WebGL draws freeze, SMIL paused, CSS `spin`/`morph` play-state `paused`; scrolling back resumes with no restart — counts continue from where they stopped) or the tab is hidden.
- No hover/press states exist on the background, headline, or subtitle. No cursor effects.

---

### Animation / canvas / Lottie / SVG-motion analysis

**No Lottie.** Layer stack (bottom → top), all inside `.hero-load-in`:

| z | Layer | Technique | Blend / filter |
|---|---|---|---|
| 1 | Mesh gradient | **WebGL2** canvas (Paper Shaders `MeshGradient`), CSS box 1440×802 | none; no CSS blur/filter — all softness is in the shader |
| 2 | Rain wrapper `.hero-matrix-morph` (24s opacity envelope) containing `canvas.hero-matrix-rain` (z1, `mix-blend-mode: screen`) and `.hero-matrix-fog` (z2) | **Canvas 2D** + CSS gradient | canvas `screen` (see note on isolation); fog = `linear-gradient(#76c47829 0%, #76c4780f 24%, #0000 44%)` (= `rgba(118,196,120,.16)` → `.06` @24% → transparent @44%, top→bottom) |
| 3 | Vignette | CSS | `radial-gradient(ellipse 80% 70% at 50% 50%, color-mix(in srgb, var(--glass-stage-bg) 28%, transparent), var(--glass-stage-bg))` (bg = `#050608`) |
| 4 | Symbol | inline SVG | `mix-blend-mode: overlay` on the `<svg>` |
| 5 | Foreground | HTML | — |

> The whole stack sits in `.hero-load-in` (`will-change: opacity`, so it is its own stacking context: blend modes resolve **inside** it). The rain wrapper also animates `opacity`, which makes it a stacking context too — so the canvas's `screen` blends against the wrapper contents, not the mesh. **[UNVERIFIED reasoning]** — keep the exact nesting (canvas *inside* `.hero-matrix-morph`) and it will match whichever way the browser resolves it.

#### 1. Mesh gradient (WebGL)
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

#### 2. Matrix rain (Canvas 2D)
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

#### 3. Symbol (BIOS-mark outline)
- **Geometry:** wrapper `absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto`, inline `aspect-ratio:29 / 32; transform: translate(-45.4%, -50.3%)` → 610.5×673.7 @1440 (84% of 802), 675.8×745.7 @768, 343.2×378.7 @390, 610.5×673.7 @1024. The `<svg viewBox="0 0 29 32">` fills it; path is the BIOS mark (identical `d` to `BiosMark`/`BiosMarkAnimated`).
- **Strokes:** two identical paths (length 156.84 user units), `stroke-width 1` + `vector-effect: non-scaling-stroke` (always 1 CSS px), `stroke-linejoin: round`, `fill: none`. Path 1: `stroke="var(--glass-stage-muted)"` `stroke-opacity 0.55` (`--glass-stage-muted` = `color-mix(in srgb,#c9d4e4 48%,transparent)`, so effective ≈ `rgba(201,212,228,0.26)`). Path 2: `stroke="url(#bios-glance)"` (the moving glint).
- **Spin (CSS):** `.hero-symbol-backdrop svg { mix-blend-mode: overlay; animation: 200s linear infinite hero-symbol-spin }`, `0%{rotate(0deg)} 100%{rotate(360deg)}`, `transform-origin: 45.4% 50.3%` (inline). **[live]** angle = 360·t/200 exactly (55.5° at t=30.8s). One full turn per 200s (1.8°/s). Clock starts at activation (paused-until-active, same reason as the rain). `reduce`: `animation:none`. Paused with `[data-animation-active=false]`.
- **Glint (SMIL):** `<linearGradient id="bios-glance" x1=0 y1=0 x2=1 y2=1>` (objectBoundingBox) stops: `0 #fff/0`, `.38 #fff/0`, `.5 #fff/1`, `.62 #fff/0`, `1 #fff/0`, containing `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite">` (linear). **[live]** `gradientTransform.animVal.e = f = -1.2 + 2.4·((t mod 3.6)/3.6)` at 6 samples. Derived: the white band (triangular, 24% of the bbox diagonal wide) crosses the outline during `t mod 3.6 ∈ ≈[0.87s, 2.73s]` (≈1.9s visible, ≈1.7s dark), moving along the (1,1) diagonal of the *rotated* symbol; where the band intersects the 1px path you see a bright arc segment — this is the "bright dashed arc on the lower blob" in the extraction screenshot (not a stroke-dash animation; there is no `stroke-dashoffset`). Because the gradient lives in the svg's user space it rotates with the symbol. Not rendered under `reduce` (`animateTransform` omitted).
- `svg.pauseAnimations()` when `!(active && !reduced)`, `unpauseAnimations()` otherwise (**[live]** `animationsPaused()` true off-screen). `BiosMarkAnimated` in the clone does not do this — add the ref/effect.

#### 4. `hero-load-in` and the load choreography — **[live]** all CSS animations share one `startTime` (first style resolution of the SSR HTML), the rain/spin start when activated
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

#### 5. Reduced motion / off-screen / resize summary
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

#### 6. Responsive re-flow (data from `elements.<vw>.jsonl`, live probes)
- **Background:** mesh canvas always fills the section (backing 2880×1604 @1440 and 1536×1852 @768 **[live]**; 780×1492 @390 expected from the lib's 2× minimum, not measured at DPR1); composition anchors to the short side, so it is re-composed, not cropped/scaled. The rain canvas fills the section at ≥768px and **does not exist at <768px** (tier LOW). Symbol wrapper: `w-[88vw]` (below 1024px, height from aspect-ratio) → 84% of section height at `lg:` (≥1024px).
- **Foreground:** ≥1024px (`lg:`): 12-col grid, headline block `col-span-7` (bottom padding 72px), card block `col-span-5` (bottom padding 40px, card `max-w-sm` = 384px, right-aligned). <1024px: single column `grid-cols-1 items-end gap-y-12` (48px), headline block above, card block below at full width (720px @768, 342px @390).
- Headline `60px/60px` @1024 and 1440 (`lg:text-display-xl`) → `44px/46.64px` @768 and @390 (`phone:text-display-md`; the 800–1023px `tablet:text-display-lg` size is not among the 4 extraction viewports — see `typography.md`), subtitle `max-w-md` (448px) below 800px, `tablet:max-w-xl` (576px) ≥800px; `<br>` only ≥800px, so subtitle wraps naturally at 390.
- Card at 390: link 288px, text column 194px → title 2 lines; at 768: link 666px, text 572px → title 1 line. Stepper always 46px wide, 94px tall.

---

### Content (verbatim)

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

### Assets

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

### Suggested file/component breakdown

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

## Flags for merge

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
