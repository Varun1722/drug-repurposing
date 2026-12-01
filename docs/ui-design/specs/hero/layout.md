## Layout Analysis — Hero

> Unit `hero` = `#hero > section.glass-stage` (`aria-label="Hero"`). All numbers are copied from
> `docs/qa/sections/hero/elements.<vw>.jsonl` (path ids like `r0.1.0.0` are those files' `p` field) and
> cross-checked with isolated headless-Chromium (Playwright) probes at 1440x900, 1024x900, 900x900, 800/799,
> 768x1024, 390x844, 1920x1080 (scratch: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/hero-layout/`).
> Behavior claims marked **[SRC]** were read from the site's shipped chunk `/_next/static/chunks/94bf4344c74907c3.js`
> (components `HeroLiquid`, `HeroMatrixRain`, `HeroFeaturedCarousel`, `useAnimationActivity`) and then confirmed live.
> The unit brief says "768 is above `tablet:`": **that is wrong**. `tablet:` = `min-width: 800px`, `phone:` = `max-width: 799px`,
> so **768 and 390 are both in the `phone:` regime** (no `tablet:`, no `lg:`). See Breakpoint Behavior.

---

### Interaction model (DECIDE THIS)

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

### DOM skeleton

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

### Container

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

### Grid / Flex Config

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

### Breakpoint Behavior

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

### Z-index / Position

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

### Measured geometry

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

### Anti-patterns to avoid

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

## Flags for merge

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
