## Layout Analysis — Footer (API CTA + final CTA + site footer)

> Unit `footer` = the last three children of `<main>` (`main > *:nth-child(11)`, `:nth-child(12)`, `:nth-child(13)`). Data: `docs/qa/sections/footer/` (57 elements/viewport, paths prefixed `r0.` `r1.` `r2.`), plus isolated-Playwright probes (theme, canvas draw-hooks, pointer tests, scroll-gating, extra widths 799/800/900/1023/1920) and the site's own JS chunks (read for the canvas/SVG mechanism; described below in prose + pseudocode, not pasted).
> Regimes: `phone:` = min-width 390, `tablet:` = min-width 800, `lg:` = min-width 1024 (all step-ups). **390px is phone-regime, 768px is phone-regime (below `tablet:`), 1024px is `lg`-regime, 1440px is `lg`-regime.** The 800–1023 band (`tablet:` but not `lg:`) is not one of the four sampled viewports, so I measured it at 800/900/1023 and give it as an extra column.

### Interaction model (DECIDE THIS)

| Part | Class | Evidence / mechanism |
|---|---|---|
| r0 section (eyebrow, h2, p) | **static** | No transforms/opacity/will-change anywhere in r0–r2 before or after scroll (probed); `anims.json` is empty. No scroll-reveal. |
| r0 "Read the skill" link (`r0.0.0.1.1.1`) | **hover-driven, colour only** | `hover:border-white hover:bg-white hover:text-black`, `transition-colors` = `color, background-color, border-color, …` 0.15s `cubic-bezier(0.4,0,0.2,1)`. hover.json: color rgb(201,212,228)→rgb(0,0,0), bg rgba(0,0,0,0)→rgb(255,255,255), border lab(27.036 0 0)→rgb(255,255,255). **No arrow, no size/position change.** |
| `.cc-stage` (stage box) | **static** | `background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s` (`custom-css.css`) — the transition only matters on a theme switch. |
| **Pentagon SVG** (`r1.0.0.0.0.0`) | **timer-driven, pure SMIL — no JS per frame**, IntersectionObserver-gated | All motion is `<animate*>` inside the SVG (see "Pentagon SVG" below). React calls `svg.pauseAnimations()` when not active and `svg.unpauseAnimations()` when active. Measured: at page top `animationsPaused()===true, getCurrentTime()===0`; after scroll into view `paused=false`, time advances 1:1 (1.67s→3.68s over 2s of wall clock); scrolled away → `paused=true` and time freezes (3.70s → 3.70s over 2s). |
| **Canvas `.cc-pixel-grid`** (`r1.0.0.0.1`) | **rAF-canvas, purely AMBIENT — NOT pointer-reactive**, IntersectionObserver-gated | Answers RECON's open question: **pure ambient**. (1) canvas + its wrappers are `pointer-events-none`; (2) the component registers no pointer/mouse/touch listeners (source read; runtime listener hook showed only page-level delegated listeners); (3) measured: with the pointer parked outside the canvas, hovering a fixed point, sweeping a 40-step path through the canvas, then leaving — the field looks the same and the off-lattice "vein" trails spawn at random places unrelated to the pointer (bbox of trail cells nowhere near the path). Details in "Canvas mechanism". |
| "Try BIOS" button (`r1.0.0.1.1.0`) | **hover-driven, filter only** | `transition-[filter]` 0.15s same easing; `hover:brightness-[1.08]` → computed `filter: brightness(1.08)`. Focus: `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[var(--cc-stage-bg)]`. |
| Footer links (`r2…a`) | **hover-driven, colour only** | `hover:text-fg`: rgb(147,154,166)→rgb(201,212,228), 0.15s. Focus ring: `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-bg`. |
| "by Bio" pill (`r2.0.0.0.0.1`) | **hover-driven** | `group … hover:border-green hover:bg-green`; on hover: bg → rgb(142,220,135), border → rgb(142,220,135), inner "by" span colour → rgb(5,6,8) (`group-hover:text-bg`), Bio wordmark svg colour rgb(142,220,135)→rgb(5,6,8) (`group-hover:text-bg`). All 0.15s. |
| BIOS home link (`r2.0.0.0.0.0`) | static | hover.json: NO visible computed-style change. |
| Nothing in the unit is click-driven, scroll-driven (no sticky/parallax/reveal), or timer-driven in JS. | | |

**Activity gating (shared by SVG + canvas)** — module `useAnimationActivity(ref)` on `r1.0.0.0` (the visuals layer `div[data-animation-active]`): `active = inView && pageVisible && !reducedMotion`.
- `inView` = IntersectionObserver, `threshold: 0`, no rootMargin, `amount:"some"` → active as soon as **1px** of the layer intersects the viewport (measured: 2px visible ⇒ `data-animation-active="true"`), inactive as soon as it fully leaves.
- `pageVisible` = `!document.hidden` (visibilitychange).
- `reducedMotion` = `matchMedia('(prefers-reduced-motion: reduce)')` (false during SSR/first render, real value after hydration).
- The layer exposes the state as attribute `data-animation-active="true|false"` (starts `"false"`). Inactive ⇒ SMIL paused; canvas draws **one static frame** (at the last animation time; `t=0` on a fresh page, `t=0` always for reduced-motion) and its rAF loop is cancelled. Measured draw counts: idle at page top = 1 draw; in view ≈ 15 fps headless-loaded (30 fps on light load, see below); scrolled away = 0 further draws (2 s window).

### DOM skeleton

`aria-hidden`/decorative nodes marked `[deco]`. Paths are `elements.*.jsonl` `p` values.

```
main  (class "flex w-full flex-1 flex-col overflow-x-clip")           ← footer + both CTA sections are children 11/12/13 of this
├─ (11) r0  <section aria-label="Build with the BIOS API"
│           class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
│   └─ r0.0  <div class="mx-auto w-full max-w-[1440px]">
│       └─ r0.0.0  <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
│           ├─ r0.0.0.0  <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Build with the BIOS API</h2>
│           └─ r0.0.0.1  <div class="flex flex-col gap-6">
│               ├─ r0.0.0.1.0  <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.</p>
│               └─ r0.0.0.1.1  <div class="flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2">
│                   ├─ r0.0.0.1.1.0  <span>Developers</span>                         (renders "DEVELOPERS" via inherited `uppercase`)
│                   └─ r0.0.0.1.1.1  <a href="/developers" class="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4">Read the skill</a>
│                                       (renders "READ THE SKILL": `uppercase` is inherited from the parent div, not on the <a>)
│
├─ (12) r1  <section aria-label="Get started"
│           class="pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ">
│   └─ r1.0  <div class="mx-auto w-full max-w-[1440px]">
│       └─ r1.0.0  <div class="cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]">
│           ├─ r1.0.0.0  <div data-animation-active="false" class="pointer-events-none absolute inset-0">      [deco layer, IO-gated]
│           │   ├─ r1.0.0.0.0  <div aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center">   [deco]
│           │   │   └─ r1.0.0.0.0.0  <svg viewBox="0 0 400 400" fill="none" preserveAspectRatio="xMidYMid meet"
│           │   │                     class="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto">  (svg #0, 10 147 B — copy `docs/qa/sections/footer/svgs/0.svg`)
│           │   └─ r1.0.0.0.1  <canvas data-animation-canvas="closing-cta" aria-hidden="true"
│           │                    class="cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full" width="1408" height="688">   [deco; width/height attrs are set by JS]
│           └─ r1.0.0.1  <div class="relative z-[4] flex flex-col items-center gap-8">
│               ├─ r1.0.0.1.0  <h2 class="max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg">Bring medicines<br>to patients faster</h2>
│               └─ r1.0.0.1.1  <div class="flex flex-wrap items-center justify-center gap-3">
│                   └─ r1.0.0.1.1.0  <a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer"
│                                      class="inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]">Try BIOS</a>
│
└─ (13) r2  <footer class="mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4">
    └─ r2.0  <div class="mx-auto max-w-[1440px] py-14 lg:py-20">
        ├─ r2.0.0  <div class="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
        │   ├─ r2.0.0.0  <div class="flex flex-col">                                         (brand column)
        │   │   └─ r2.0.0.0.0  <div class="flex items-center gap-3">
        │   │       ├─ r2.0.0.0.0.0  <a aria-label="BIOS home" href="/" class="inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
        │   │       │   └─ r2.0.0.0.0.0.0  <svg viewBox="0 0 74.9841 16" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS">   (svg #1 = `BiosWordmark` in clone/src/components/icons.tsx — path data verified identical)
        │   │       └─ r2.0.0.0.0.1  <a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label="by Bio"
        │   │                          class="group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
        │   │           ├─ r2.0.0.0.0.1.0  <span class="font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg">by</span>
        │   │           └─ r2.0.0.0.0.1.1  <svg viewBox="0 0 140 40" class="h-3.5 w-auto text-green transition-colors group-hover:text-bg" fill="currentColor" role="img" aria-label="Bio">   (svg #2 = `BioWordmark` in icons.tsx — path data verified identical)
        │   └─ r2.0.0.1  <div class="grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16">    (link columns)
        │       ├─ r2.0.0.1.0  <nav aria-label="Platform" class="flex flex-col">
        │       │   ├─ r2.0.0.1.0.0  <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Platform</p>
        │       │   └─ r2.0.0.1.0.1  <ul class="mt-4 flex flex-col gap-2">   ×5 <li> — one full example:
        │       │        <li><a href="/blog" class="inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">Blog</a></li>
        │       └─ r2.0.0.1.1  <nav aria-label="Ecosystem" class="flex flex-col">   (same structure, ×3 <li>)
        └─ r2.0.1  <div class="mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between">
            ├─ r2.0.1.0  <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">© 2026 BIO</span>
            └─ r2.0.1.1  <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Berlin · Bengaluru</span>
```

**Link inventory (10 links + 2 brand links), verbatim** — all footer-link `<a>` share the identical class string shown in the example above; only `href`/`target`/`rel`/text differ:

| Path | Text | href | target | rel |
|---|---|---|---|---|
| r0.0.0.1.1.1 | Read the skill | `/developers` | – | – |
| r1.0.0.1.1.0 | Try BIOS | `https://chat.bio.xyz/` | `_blank` | `noreferrer` |
| r2.0.0.0.0.0 | (BIOS wordmark, aria-label "BIOS home") | `/` | – | – |
| r2.0.0.0.0.1 | by [Bio wordmark] (aria-label "by Bio") | `https://bio.xyz` | `_blank` | `noreferrer` |
| r2.0.0.1.0.1.0.0 | Vision | `https://ai.bio.xyz/blog/introducing-bios` (**absolute URL in source**) | – | – |
| r2.0.0.1.0.1.1.0 | Blog | `/blog` | – | – |
| r2.0.0.1.0.1.2.0 | Atlas | `/agent-harness-atlas` | – | – |
| r2.0.0.1.0.1.3.0 | Developers | `/developers` | – | – |
| r2.0.0.1.0.1.4.0 | Contact | `/contact` | – | – |
| r2.0.0.1.1.1.0.0 | OpenLabs | `https://openlabs.bio.xyz` | `_blank` | `noreferrer` |
| r2.0.0.1.1.1.1.0 | BIOS Chat | `https://chat.bio.xyz/` | `_blank` | `noreferrer` |
| r2.0.0.1.1.1.2.0 | OS Index | `https://index.bio.xyz` | `_blank` | `noreferrer` |

Note: the DOM order of attributes differs between items (`href` first vs `class` first) — irrelevant. `OS Index` → `https://index.bio.xyz`.

### Container

- **Roots.** All three roots are direct children of `<main class="flex w-full flex-1 flex-col overflow-x-clip">` (itself inside `<body class="min-h-full flex flex-col">`). `main` is `display:flex; flex-direction:column` → the roots are full-width flex items (width = viewport). `footer` is the **last child of `main`**, not a sibling of `main`; its `mt-auto` only bites if content is shorter than the viewport (it is not, page height 10 930 @1440) — keep the class anyway. Page bottom = footer bottom (10 428 + 503 = 10 931 ≈ 10 930 page height).
- **r0 `<section>`**: `display:block; width:100%`; padding `96px 16px` @1440/1024 (`py-14 phone:py-16 tablet:py-24`, `px-3 tablet:px-8 lg:px-4`), `64px 12px` @768/390. No background of its own (page bg rgb(5,6,8)). Height is content-sized.
- **r0 inner wrapper** `mx-auto w-full max-w-[1440px]` (`r0.0`): 1408px @1440 (viewport − 2×16), 992 @1024, 744 @768, 366 @390. At viewports > 1472 it caps at 1440 and centres (verified @1920: stage x=240 w=1440).
- **r1 `<section>`**: `display:block`; padding `96px 16px 112px` @1440/1024 (`pt-14 phone:pt-16 tablet:pt-24`, `pb-16 phone:pb-20 tablet:pb-28`, `px-3 tablet:px-8 lg:px-4`), `64px 12px 80px` @768/390. No background of its own.
- **r1 inner wrapper** `mx-auto w-full max-w-[1440px]` (`r1.0`): same widths as r0.0; height = the stage's height.
- **Stage `.cc-stage`** (`r1.0.0`): `display:flex; flex-direction:column; align-items:center; justify-content:center; position:relative; isolation:isolate; overflow:hidden; border-radius:32px; text-align:center`, **`min-height`** 688 (lg) / 656 (tablet, <lg) / 480 (<tablet) and **height = min-height** (content is shorter, so the stage is exactly `min-h`); side padding `24px` (≥800) / `12px` (<800), no vertical padding. Background `var(--cc-stage-bg)` = rgb(5,6,8) (= `--bios-color-ink` #050608), colour `var(--cc-stage-fg)` = rgb(201,212,228) (= `--bios-color-fg` #c9d4e4) (dark theme). Radius is invisible against the identical page bg but it **clips** the SVG and canvas (`overflow:hidden` + 32px radius).
- **Background-layer stacking inside the stage (back → front):** stage bg → SVG wrapper (`r1.0.0.0.0`) → canvas (`r1.0.0.0.1`, `mix-blend-mode: screen`, blends only against stage bg + SVG because `isolate` makes the stage its own stacking context) → content block (`r1.0.0.1`, `z-[4]`).
- **Footer** (`r2`): `display:block; background: bg (rgb(5,6,8)); border-top:1px solid var(--border-default) (#c9d4e41f); padding 0 16px` (≥1024) / `0 32px` (800–1023) / `0 12px` (<800). Inner `r2.0`: `mx-auto max-w-[1440px]`, `padding 80px 0` (lg) / `56px 0` (<lg), width = viewport − side padding, capped at 1440. Footer height 502.6 @≥1024 (= 1 border + 80 + 222.3 + 80 + 39.3 + 80), 524.9 @<1024.

### Grid / Flex Config

**r0 grid** (`r0.0.0`): `display:grid; align-items:flex-start`.
| viewport | `gridTemplateColumns` (computed) | class that produces it | rowGap / columnGap |
|---|---|---|---|
| 1440 | `672px 672px` | `tablet:grid-cols-2` (= `repeat(2,minmax(0,1fr))`) | 20 / 64 (`tablet:gap-y-5` / `lg:gap-x-16`) |
| 1024 | `464px 464px` | same | 20 / 64 |
| 768 | `744px` | `grid-cols-1` | 12 / 48 (`gap-y-3` / `gap-x-12`) |
| 390 | `366px` | `grid-cols-1` | 12 / 48 |
| 800–1023 (extra) | 800: `344px 344px`, 900: `394px 394px`, 1023: `455.5px 455.5px` | `tablet:grid-cols-2` | 20 / **48** (col gap only steps to 64 at `lg:`) |
- Children: `h2` (col 1) and the right block (col 2); each `align-self:flex-start` (not stretched). Right block `r0.0.0.1`: `flex flex-col gap-6` (24px) — `p` (max-w-[48ch] = **572.83px** at 18px), then the CTA row.
- **CTA row** (`r0.0.0.1.1`): `flex`; ≥800: `flex-row items-center gap-2` (8px) → label span `Developers` then the pill link, vertically centred (span y 227.7 vs link y 212.9: centred on the 44px link). <800: `flex-col items-stretch gap-3` (12px): label on its own line, link `w-full` (744 / 366 wide) and `h-[50px]`.

**r1 stage** (`r1.0.0`): flex column, both axes centred. Only in-flow child is `r1.0.0.1` (content block); the visuals layer `r1.0.0.0` is `absolute inset-0` (out of flow).
- Content block `r1.0.0.1`: `flex flex-col items-center gap-8` (32px), `position:relative; z-index:4`; width = shrink-to-fit (315.3 @≥800, 236.5 @<800), height 164 (@≥800: 88 h2 + 32 + 44 btn) / 142 (@<800: 66 + 32 + 44). Stage `justify-content:center` puts it at the exact vertical centre (@1440 y=358 = 96 + (688−164)/2 relative to r1 root).
- `h2` `max-w-2xl` (672px) — never reached because of the forced `<br>`; the two lines are "Bring medicines" / "to patients faster". Width is set by the longer line.
- Button row `r1.0.0.1.1`: `flex flex-wrap items-center justify-center gap-3`; single child, 113.1 × 44.
- SVG wrapper `r1.0.0.0.0`: `grid place-items-center absolute inset-0` (gridTemplateColumns = its own width, one track) — centres the SVG in both axes; SVG sizing by class:
  - <800 (`phone`/base): `h-auto w-[min(88%,440px)]` → **440px @768** (88% of 744 = 654.7 → capped 440), **322.08px @390** (88% of 366). Height auto ⇒ square via viewBox.
  - 800–1023 (`tablet:`): `w-[min(88%,620px)]` → 620px (measured 620 @800/900/1023), h-auto.
  - ≥1024 (`lg:`): `lg:h-[min(108%,720px)] lg:w-auto` → **720×720** @1024/1440/1920 (108% of the 688px track = 743 → capped at 720). Because 720 > 688 the SVG **overflows the stage by 16px top and bottom** and is clipped by the stage's `overflow:hidden`; the outer rotating group's vertices stay inside, so nothing visible is cut.
- Canvas: `absolute inset-0 h-full w-full` → CSS size = the stage's padding box = **1408×688 / 992×688 / 744×480 / 366×480** (and 736×656 @800, 836×656 @900, 959×656 @1023).

**r2 footer top row** (`r2.0.0`): `flex flex-col gap-12` (48) below `lg:`; `lg:flex-row lg:items-start lg:justify-between lg:gap-16` (64) from 1024 up. Children: brand column (left) and link grid (right). At ≥1024 the link grid is shrink-to-fit and pinned to the right edge by `justify-between` (x=1192..1424 @1440; 776..1008 @1024).
- Brand column `r2.0.0.0` (`flex flex-col`) → row `flex items-center gap-3` (12): wordmark link (93.7×20) + "by Bio" pill (89.3×24: `px-2 py-1`, gap-1.5 = 6px; inner "by" 16.3×11 at leading-none, Bio svg 49×14).
- **Link grid** `r2.0.0.1`: `grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16`.
  | viewport | `gridTemplateColumns` | gap (row/col) | why |
  |---|---|---|---|
  | 1440 | `84px 84px` | 40 / 64 | shrink-to-fit inside flex-row: 2 equal `1fr` tracks sized to the widest cell ("Developers" link = 84px) |
  | 1024 | `84px 84px` | 40 / 64 | same |
  | 768 | `348px 348px` | 40 / 48 | grid is full width (flex-col parent stretches): (744−48)/2 |
  | 390 | `159px 159px` | 40 / 48 | (366−48)/2 |
  | 800–1023 (extra) | 800: `336px 336px`, 900: `386px 386px`, 1023: `447.5px 447.5px` | 40 / 64 | full width, `tablet:gap-x-16` |
- Each `<nav>`: `flex flex-col`; label `<p>` (14.3px line box) then `<ul class="mt-4 flex flex-col gap-2">` (margin-top 16, gap 8) of `<li>`s (each `<a>` is `inline-flex min-h-8` = 32px tall). Platform ul = 5×32 + 4×8 = 192px, Ecosystem ul = 3×32 + 2×8 = 112px; nav height = the taller (222.3 = 14.3 + 16 + 192), so the Ecosystem column is stretched to 222.3 but its content ends at 111.3+112.
- **Bottom row** `r2.0.1`: `mt-14 flex flex-col gap-2 border-t border-border-default pt-6` (<lg: stacked, gap 8, margin-top 56); `lg:mt-20 lg:flex-row lg:items-center lg:justify-between` (≥1024: margin-top 80, "© 2026 BIO" left, "Berlin · Bengaluru" right). Height 39.3 (1 border + 24 pad + 14.3) @≥1024 and 61.6 (1 + 24 + 14.3 + 8 + 14.3) @<1024.

### Breakpoint Behavior

| Aspect | 1440px (`lg`) | 1024px (`lg`) | 768px (phone regime, <`tablet:`) | 390px (phone regime, ≥`phone:`) | extra: 800–1023 (`tablet:` not `lg:`) |
|---|---|---|---|---|---|
| **r0 height** | 352.9 | 383.8 | 368.0 | 429.9 | 414.8 @800 (h2 wraps to 2 lines in a 344px column), 383.8 @900/1023 |
| r0 section padding (t/r/b/l) | 96/16/96/16 | 96/16/96/16 | 64/12/64/12 | 64/12/64/12 | 96/32/96/32 |
| r0 columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | 2 (344 / 394 / 455.5) |
| r0 h2 | 40px / lh 46.4 (1 line) | 40 / 46.4 (1 line) | 30 / 34.8 (1 line) | 30 / 34.8 (1 line) | 40 / 46.4 |
| r0 paragraph | 572.8 × 92.9 (3 lines) | 464 × 123.8 (4 lines) | 572.8 × 92.9 (3 lines, capped 48ch) | 366 × 154.8 (5 lines) | — |
| r0 CTA row | row, items-center, gap 8; link 148×44, `px-4` | same | column, items-stretch, gap 12; link **744×50**, `px-5` | column; link **366×50** | row |
| **r1 height** | 896 | 896 | **624** | **624** | **864** |
| r1 section padding | 96/16/112/16 | 96/16/112/16 | 64/12/80/12 | 64/12/80/12 | 96/32/112/32 |
| Stage (w × h) | 1408 × 688 | 992 × 688 | 744 × 480 | 366 × 480 | 736×656 @800 … 959×656 @1023 |
| Stage `min-h` / px | 688 / 24 | 688 / 24 | 480 / 12 | 480 / 12 | 656 / 24 |
| Pentagon SVG | 720×720 @ x360,y80 (overflows ±16px, clipped) | 720×720 @ x152,y80 | 440×440 @ x164,y84 | 322.08×322.08 @ x34,y143 | 620×620 |
| Canvas CSS size / backing (DPR1) | 1408×688 / 1408×688 | 992×688 | 744×480 | 366×480 | 736×656 … |
| Canvas dot lattice (cols × rows) | 236 × 116 = 27 376 | 166 × 116 | 125 × 81 | 62 × 81 | — |
| r1 h2 | 40 / lh 44 / ls −0.8 (2 lines, 315.3 × 88) | same | 30 / 33 / −0.6 (2 lines, 236.5 × 66) | same as 768 | 40 |
| Content block | 315.3 × 164 @ y358 | 315.3 × 164 @ y358 | 236.5 × 142 @ y233 | 236.5 × 142 @ y233 | 315.3 × 164 |
| **r2 height** | 502.6 | 502.6 | **524.9** | **524.9** | 524.9 |
| r2 side padding / inner py | 16 / 80 | 16 / 80 | 12 / 56 | 12 / 56 | 32 / 56 |
| r2 top row | `flex-row justify-between items-start`, gap 64 | same | `flex-col`, gap 48 | `flex-col`, gap 48 | `flex-col`, gap 48 |
| r2 link grid | shrink-to-fit right-aligned 84+64+84 = 232 wide | same (x776) | full-width, 348 + 48 + 348 | full-width, 159 + 48 + 159 | full-width, col gap 64 |
| r2 bottom row | `flex-row justify-between`, mt 80 | same | `flex-col` gap 8, mt 56 | same | same |
| Elements with `display:none` | none | none | none | none | none |

Variant causes: `phone:` (≥390) changes only `py-*` of r0/r1 (56→64 top, r1 pb 64→80); `tablet:` (≥800) does r0 2-col + `gap-y-5` + h2 40px + CTA row-direction + `h-11 w-auto px-4` link, r1 `min-h-[656px]`, `px-6`, SVG `w-[min(88%,620px)]`, side padding 12→32, py→96/112 (r1 pt-24 pb-28), link-grid `gap-x-16`; `lg:` (≥1024) does r0 `gap-x-16`, side padding 32→**16** (non-monotonic: 12 → 32 → 16), r1 `min-h-[688px]`, SVG `h-[min(108%,720px)] w-auto`, footer `flex-row … justify-between`, `py-20`, bottom row `flex-row`, `mt-20`. **No element is hidden at any width; the DOM is identical at all viewports (57 elements, same paths).**

**r1 height drop** (896 → 624): 96+688+112 → 64+480+80. The 864 step in 800–1023 is the intermediate (96+656+112).

### Z-index / Position

| Element | position / z | offsets & containing block | pointer-events / clipping |
|---|---|---|---|
| `.cc-stage` `r1.0.0` | `relative`, `isolation:isolate` (own stacking context, z auto) | containing block for the two absolute layers | `overflow:hidden`, radius 32px |
| visuals layer `r1.0.0.0` | `absolute inset-0` (0/0/0/0 of stage padding box), z auto | same size as stage | `pointer-events-none` |
| SVG wrapper `r1.0.0.0.0` | `absolute inset-0`, z auto, first in DOM (lowest) | grid `place-items:center` | `pointer-events-none`, `aria-hidden` |
| canvas `r1.0.0.0.1` | `absolute inset-0`, z auto, after the SVG wrapper in DOM ⇒ **paints above the SVG** | 1408×688 etc. | `pointer-events-none`; `mix-blend-mode: screen` (dark; `[data-theme=light]` variant: `multiply` + `opacity .92`) |
| content block `r1.0.0.1` | `relative`, **`z-[4]`** | in-flow, centred | interactive (button is clickable); above SVG + canvas |
| everything in r0, r2 | static | – | – |
No fixed/sticky element in this unit (the site nav is fixed but belongs to another unit). No `overflow` clipping besides the stage and `main`'s `overflow-x: clip`.

### Canvas mechanism (`canvas.cc-pixel-grid`) — pseudocode + measured parameters

Source: React component `PixelGrid({active, reducedMotion})` (site chunk; behaviour re-verified with `CanvasRenderingContext2D` hooks). Colour constant `GREEN = "142, 220, 135"`. All draws use **only** `fillRect(x, y, 1, 1)` with a per-dot `fillStyle = rgba(142, 220, 135, α)`; `clearRect` once per frame; no `globalAlpha`, no gradients. Coordinates are CSS px (a `setTransform(dpr,0,0,dpr,0,0)` handles DPR).

```
hash(x,y)   = frac(43758.5453 * sin(127.1*x + 311.7*y))
smooth(t)   = t*t*(3-2*t)
vnoise(x,y) = value noise: a=hash(ix,iy) b=hash(ix+1,iy) c=hash(ix,iy+1) d=hash(ix+1,iy+1),
              fx=smooth(x-ix) fy=smooth(y-iy)  →  a + (b-a)*fx + (c-a)*fy + (a-b-c+d)*fx*fy

draw(t):                                   // t = animation seconds
  w=clientWidth h=clientHeight; clearRect(0,0,w,h)
  peakField = dark ? 0.10 : 0.15 ;  peakTrail = dark ? 0.15 : 0.2025       // dark = html[data-theme!="light"]
  cols=ceil(w/3); rows=ceil(h/3)
  // (A) drifting cloud field — 6px pitch lattice, 1px dots, origin offset +1
  for j in 0..rows step 2: for i in 0..cols step 2:
     n = pow( max(0, 0.72*vnoise(0.022*i + 0.05*t, 0.028*j - 0.035*t)
                   + 0.28*vnoise(0.08*i  - 0.02*t, 0.075*j + 0.045*t) - 0.28) / 0.72, 2.2 ) * peakField
     if n < 0.012: skip
     fillStyle = rgba(GREEN, n.toFixed(4)); fillRect(3*i+1, 3*j+1, 1, 1)
  // (B) random "vein" trails — 3px-pitch lattice (so they sit on x,y ≡ 1 or 4 mod 6)
  if t >= nextSpawn:                       // nextSpawn starts at 1.2
     trail = makeTrail(); if trail: trails.push(trail)
     nextSpawn = t + ( rand()<0.25 ? 0.35 : 1.4*(0.7 + 2.2*rand()) )      // 0.35 s, else 0.98–4.06 s
  frame = floor(30*t)
  for each trail (iterate backwards):
     p = (t - trail.start)/trail.dur; if p>=1 remove; if p<0 continue        // dur = 1.1 + 0.7*rand() s
     reveal = p/0.62 * trail.maxStep;  fade = p<0.62 ? 1 : 1-(p-0.62)/0.38   // grows for 62 % of life, then fades
     for cell e in trail.cells: if cell.step>reveal || hash(3*e+seed, frame) < 0.3: skip   // 30 % flicker
        a = peakTrail*fade*(0.4 + 0.6*hash(e+seed, frame)); fillStyle=rgba(GREEN,a.toFixed(3)); fillRect(3*cell.x+1, 3*cell.y+1, 1, 1)

makeTrail():   // up to 8 attempts: origin ox=floor(cols*(0.08+0.84*rand)), oy=floor(rows*(0.10+0.60*rand)),
               // accepted only if every live trail origin is > 55 (Manhattan, in 3px cells) away; else return null
   heading=rand*2π; len=48+floor(56*rand)
   walk(ox,oy,heading,len, stepBase=0, depth=0)
   if rand<0.4: walk(ox,oy, heading + π*(0.55+0.5*rand), floor(0.5*len), 0, depth=1)
   seed=floor(1e4*rand)
walk(x0,y0,hd,len,stepBase,depth): for k<len:
   hd += (rand-0.5)*0.45; if rand<0.07: hd += (rand<0.5?-1:1)*0.9
   x+=cos(hd); y+=sin(hd); cx=round(x) cy=round(y); if out of [0..cols]×[0..rows]: return
   if cell unseen: mark; if rand<0.55: cells.push({x:cx,y:cy,step:stepBase+k})
   if depth<2 && k>6 && rand<0.035: walk(cx,cy, hd + (rand<0.5?-1:1)*(0.6+0.7*rand), floor(len*(0.4+0.35*rand)), stepBase+k+1, depth+1)
```
- **Lattice extent** (matches measured x = 1 … 1411 at 1440, i.e. up to 3 px past the canvas edge, clipped): cols = floor(ceil(W/3)/2)+1, rows = floor(ceil(H/3)/2)+1 → 236 × 116 at 1408×688. ~12 000 dots/frame drawn (≈ 44 % of lattice pass α ≥ 0.012). Typical α: 0.012 … 0.086 field (median 0.026), trail dots up to 0.15. **The effect is very faint** (dots of ≤ 8.6 % green, 1 px, 1-in-36 density) — it reads as a barely-visible drifting speckle texture and is nearly invisible in still screenshots (`shot-1440-r1.png` shows none).
- **Loop / cadence**: `requestAnimationFrame` loop that **skips a frame if `ts - lastTs < 33` ms** (≈ 30 fps cap on a 60 Hz display, ≈ 33.3 ms steps); animation time is a **wall-clock accumulator** (`time += (ts - lastTs)/1000`), so drift speed is frame-rate independent. Measured: 30 fps (59 draws / 2 s) at 390 light load; ≈ 15–18 fps on the 1440 canvas in headless software rendering (draw callback ≈ 9.5 ms; the drop is raster load, not a source cap — [UNVERIFIED] whether a real GPU browser reaches the 30 fps cap; the source says it will).
- **DPR**: `dpr = min(devicePixelRatio, 2)`; `canvas.width = round(clientWidth*dpr)`, `height` likewise; `ctx.setTransform(dpr,0,0,dpr,0,0)`. Measured at DPR 2: 2816×1376 for 1408×688; at DPR 3 (390): backing 732×960 (capped at 2×). Dots stay 1 CSS px (2 device px at DPR 2).
- **Resize**: `ResizeObserver` on the canvas; when width/height/dpr change it resizes the backing store and immediately redraws (measured: 1440→768 resize gave 1488×960 backing at DPR 2 with the new 744×480 lattice and drawing continued).
- **Off-screen / hidden**: rAF loop cancelled when `active` is false; one static redraw at the last `time`. **Reduced motion**: one static draw at `t=0`, no loop, resize redraws at `t=0`.
- **Randomness**: trails use `Math.random()` — non-deterministic; pixel-diff the stage without the canvas region or accept trail noise. The cloud field is deterministic in `t`.
- Composite: `.cc-pixel-grid { mix-blend-mode: screen }` (dark). The colour/blend belongs to the Colors agent, but the layering (canvas above SVG, under z-4 content, inside the isolated stage) is a layout fact.

### Pentagon SVG (`r1.0.0.0.0.0`, `docs/qa/sections/footer/svgs/0.svg`)
Pure SMIL, `repeatCount="indefinite"`, no JS after mount (except pause/unpause). ViewBox 400×400, centre (200,200), vertices on a 148-radius pentagon: (200.00,52.00) (340.76,154.27) (286.99,319.73) (113.01,319.73) (59.24,154.27). Layers in DOM order inside the outer `<g>`:
1. **Outer `<g>` rotates** `animateTransform rotate 0→360 about (200,200), dur=240s` (linear) — the whole pentagon turns once per 4 min (that's why the QA screenshots show the top node slightly right of centre: the animation had run some seconds before the scroll pass ended).
2. 5 curved edges (`stroke #3d3d3d`*, `stroke-opacity .42`, `stroke-width 1`, `vector-effect: non-scaling-stroke`).
3. **8 packets**: each `<g>` has `animateMotion dur=14 + (i%5)*2.2 s` (14, 16.2, 18.4, 20.6, 22.8, 14, 16.2, 18.4), `begin = 1.35*i s`, `rotate="auto"`, along curve `i%5` via `<mpath href="#cta-penta-curve-N">`; inner `<g>` bobs with `animateTransform translate` (`0,-5;0,5;0,-5` style; ±5…8 px; dur 2.6/2.95/3.3 s) and a 1×1 rect `rgba(142,220,135,.9)`.
4. 5 straight edges (`stroke #3d3d3d`*, opacity .48) + the same 5 edges stroked with `url(#cta-penta-glance)`: a diagonal gradient (`x1=0,y1=0,x2=1,y2=1`, stops at 0/.38/.5/.62/1 with opacity 0/0/.9/0/0, colour `#0a0a0a`*) whose `gradientTransform translate(-1.2 -1.2 → 1.2 1.2)` animates over **3.6 s** — a highlight sweeping across the edges.
5. 5 small kite-shaped polygons at the vertices (`stroke rgba(142,220,135,.65)`, no fill).
6. 5 node groups: dot `r=2.4` fill `rgba(142,220,135,.9)` + ring `r=6`… animated `r` `4;9;4` and `stroke-opacity .55;0;.55`, `dur 4.5 s`, `begin = 0, .9, 1.8, 2.7, 3.6 s` per node.
\* colours depend on the theme hook — see Flags.

### Measured geometry

**1440px** (x = page-x, y = root-relative; root page-y: r0 = 9179, r1 = 9532, r2 = 10428):

| path | element | x | y | w | h |
|---|---|---|---|---|---|
| r0 | section | 0 | 0 | 1440 | 352.9 |
| r0.0 / r0.0.0 | wrapper / grid | 16 | 96 | 1408 | 160.9 |
| r0.0.0.0 | h2 | 16 | 96 | 672 | 46.4 |
| r0.0.0.1 | right column | 752 | 96 | 672 | 160.9 |
| r0.0.0.1.0 | p | 752 | 96 | 572.8 | 92.9 |
| r0.0.0.1.1 | CTA row | 752 | 212.9 | 672 | 44 |
| r0.0.0.1.1.0 | span "Developers" | 752 | 227.7 | 81.4 | 14.3 |
| r0.0.0.1.1.1 | link | 841.4 | 212.9 | 148.0 | 44 |
| r1 | section | 0 | 0 | 1440 | 896 |
| r1.0.0 | stage | 16 | 96 | 1408 | 688 |
| r1.0.0.0.0.0 | svg | 360 | 80 | 720 | 720 |
| r1.0.0.0.1 | canvas | 16 | 96 | 1408 | 688 (backing 1408×688 @DPR1) |
| r1.0.0.1 | content block | 562.3 | 358 | 315.3 | 164 |
| r1.0.0.1.0 | h2 | 562.3 | 358 | 315.3 | 88 |
| r1.0.0.1.1.0 | Try BIOS | 663.4 | 478 | 113.1 | 44 |
| r2 | footer | 0 | 0 | 1440 | 502.6 |
| r2.0 | inner | 16 | 1 | 1408 | 501.6 |
| r2.0.0 | top row | 16 | 81 | 1408 | 222.3 |
| r2.0.0.0.0.0 | BIOS wordmark link | 16 | 83 | 93.7 | 20 |
| r2.0.0.0.0.1 | by Bio pill | 121.7 | 81 | 89.3 | 24 |
| r2.0.0.1 | link grid | 1192 | 81 | 232 | 222.3 |
| r2.0.0.1.0.0 / .1.1.0 | column labels | 1192 / 1340 | 81 | 84 | 14.3 |
| r2.0.0.1.0.1 | Platform ul | 1192 | 111.3 | 84 | 192 |
| r2.0.0.1.0.1.{0..4}.0 | Platform links (Vision 50.4w, Blog 33.6, Atlas 42, Developers 84, Contact 58.8) | 1192 | 111.3, 151.3, 191.3, 231.3, 271.3 | see left | 32 each |
| r2.0.0.1.1.1.{0..2}.0 | Ecosystem links (OpenLabs 67.2w, BIOS Chat 75.6, OS Index 67.2) | 1340 | 111.3, 151.3, 191.3 | see left | 32 each |
| r2.0.1 | bottom row | 16 | 383.3 | 1408 | 39.3 |
| r2.0.1.0 / .1 | © 2026 BIO / Berlin · Bengaluru | 16 / 1277.5 | 408.3 | 81.4 / 146.5 | 14.3 |

**1024px** — roots: r0 y9345 h383.8, r1 y9729 h896, r2 y10625 h502.6. r0: h2 [16,96,464,46.4], right col [544,96,464,191.8], p [544,96,464,123.8], link [633.4,243.8,148,44]. r1: stage [16,96,992,688], svg [152,80,720,720], content [354.3,358,315.3,164], button [455.4,478,113.1,44]. r2: brand [16,81,195,24], link grid [776,81,232,222.3], bottom row [16,383.3,992,39.3].

**768px** — roots: r0 y8979 h368, r1 y9347 h624, r2 y9971 h524.9. r0: h2 [12,64,744,34.8], right col [12,110.8,744,193.2], p [12,110.8,572.8,92.9], label [12,227.7,744,14.3], link [12,254,744,50]. r1: stage [12,64,744,480], svg [164,84,440,440], content [265.8,233,236.5,142], h2 [265.8,233,236.5,66], button [327.4,331,113.1,44]. r2: inner [12,1,744,523.9], top row [12,57,744,294.3], brand [12,57,744,24], link grid [12,129,744,222.3] (cols 348), Platform nav [12,129,348,222.3], Ecosystem nav [408,129,348,222.3], bottom row [12,407.3,744,61.6], © [12,432.3], Berlin [12,454.6].

**390px** — roots: r0 y8431 h429.9, r1 y8860 h624, r2 y9484 h524.9. r0: h2 [12,64,366,34.8], right col [12,110.8,366,255.1], p [12,110.8,366,154.8], label [12,289.6,366,14.3], link [12,315.9,366,50]. r1: stage [12,64,366,480], svg [34,143,322.1,322.1], content [76.8,233,236.5,142], button [138.4,331,113.1,44]. r2: link grid [12,129,366,222.3] (cols 159), Ecosystem nav [219,129,159,222.3], bottom row [12,407.3,366,61.6].

### Anti-patterns to avoid
- Do not give the r1 stage a fixed `height` — it is `min-height` (688/656/480) with content shorter; use exactly the `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` triple. Do not use `vh`/`svh` anywhere.
- Do not add a hover **arrow** or size change to "Read the skill" — hover is colour + border + bg only.
- Do not make the canvas react to the pointer, and do not attach any pointer listeners; it is ambient. Do not run its rAF loop (or SMIL) when off-screen / tab hidden / reduced-motion — gate with IntersectionObserver `threshold:0` + `visibilitychange` exactly as above and render one static frame otherwise.
- Do not scale the canvas backing store above `min(DPR,2)`, do not scale dots up (they are 1 CSS px), do not use a CSS `background` dot pattern instead of the canvas — the dots are alpha-varying and drift.
- Do not put the pentagon `<svg>` above the canvas or above the content (order: svg → canvas → z-4 content), and do not remove the stage's `overflow-hidden`/`rounded-[32px]`: the 720px SVG must overflow-clip 16px top/bottom at ≥1024.
- Do not hide or reorder anything per breakpoint — the DOM is identical at all widths. The footer only reflows (flex-col → flex-row at `lg:`; grid stays `grid-cols-2`).
- Do not apply `uppercase` to the "Read the skill" `<a>` itself or drop it from its parent div (the link inherits it); do **not** uppercase "Try BIOS" (it renders mixed-case).
- Do not "fix" the non-monotonic side padding (12 → 32 → 16 px at <800 / 800–1023 / ≥1024) — it is real and applies to r0, r1 and the footer.
- Do not use `tablet:` for the 768px behaviour: 768 is below the 800px `tablet:` breakpoint (single-column r0, 480px stage, `flex-col` footer).
- Do not rely on `max-w-2xl` to wrap the r1 heading — the line break is the literal `<br>` ("Bring medicines" / "to patients faster"); the h2 shrink-wraps.
- Do not center the footer link grid — at ≥1024 it is `justify-between` to the right edge; below `lg:` it is full-width.
- Do not make the "Vision" footer link relative — the source uses the absolute `https://ai.bio.xyz/blog/introducing-bios`.

## Flags for merge

1. **Theme-dependent SVG colours (Colors agent, blocking decision).** The pentagon SVG's colours come from `useBiosTheme()`, which reads `localStorage["bios-theme"]` else **`prefers-color-scheme`** (initial state `"dark"`), *not* `<html data-theme>` (which is `"dark"` for everyone). Verified: with `colorScheme:'light'` (the extraction environment — hence `svgs/0.svg`, all QA screenshots): edges `#3d3d3d`, glance-gradient stops `#0a0a0a` (invisible on the dark stage); with `colorScheme:'dark'`: edges `#939AA6` (`ETCHED_MUTED`), glance stops `#ffffff` (visible sweep). The extracted `svgs/0.svg` therefore holds the **light-pref** values. Recommendation: implement the same tiny hook (initial `"dark"`, effect reads `localStorage["bios-theme"]` → `matchMedia`) so both cases work, and run the pixel-diff QA under `colorScheme:'light'` to match the screenshots. All other colours in the SVG (`rgba(142,220,135,…)`) are theme-independent. The canvas uses `html[data-theme]` (dark values α 0.10/0.15).
2. **CSS not yet in `clone/`**: `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s }`, `.cc-pixel-grid { mix-blend-mode: screen }` and the vars `--cc-stage-bg: var(--bios-color-ink)` (#050608) / `--cc-stage-fg: var(--bios-color-fg)` (#c9d4e4) (light-theme values `#c8e8b8` / `#0a0a0a`, `.cc-pixel-grid{mix-blend-mode:multiply;opacity:.92}` — only if the clone ever supports light). `grep cc-stage clone/src/app/globals.css` finds nothing. Existing tokens confirmed present: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `border-border-default`, `bg-bg`, `text-green`/`bg-green`.
3. **Utility defaults matter for exact px** (Typography/Spacing agents): r0 h2 overrides line-height/tracking (`leading-[1.16] tracking-normal` → 46.4px/34.8px, no letter-spacing) while r1 h2 uses the utility defaults (`text-headline-1`: lh 1.1 → 44px/33px, ls −0.02em → −0.8/−0.6px). `text-label-mono` gives 11px / lh 1.3 (14.3px) / ls 0.14em (1.54px); the footer column labels/© lines repeat it as `tracking-[0.14em]`. The "by" span overrides to `leading-none` (11px line box).
4. **Footer wordmarks**: `BiosWordmark` (`h-5 w-auto`, currentColor, text-white) and `BioWordmark` (`h-3.5 w-auto`, `text-green`) in `clone/src/components/icons.tsx` have path data identical to svgs 1/2 — reuse; `aria-label` values must be "BIOS" / "Bio" and the parent links "BIOS home" / "by Bio".
5. **Href mapping at build time** (per common brief): `/developers`, `/blog`, `/agent-harness-atlas`, `/contact`, `/` → `https://ai.bio.xyz/…` unless the route exists in the clone; external links keep `target="_blank" rel="noreferrer"`.
6. **Non-determinism for QA**: canvas trails use `Math.random`; SMIL time depends on when the section first became active (paused at t=0 until first in view; the QA screenshots were taken after a scroll pass so the pentagon is mid-rotation and packets are mid-flight). Compare the stage with the canvas/SVG regions masked, or freeze SMIL at t=0.
7. **[UNVERIFIED]** real-GPU frame rate of the canvas (source caps at ≥33 ms/frame; headless software rendering measured 15–18 fps at 1440, 30 fps at 390). `prefers-reduced-motion` behaviour taken from source (not driven in a browser). The 800–1023 numbers were measured at 800/900/1023 (not 1024-adjacent step 1px) — the `lg:` cut is 1024 per compiled CSS.
8. Scratch probes are in `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/footer-layout/` (probe1–5, theme, tab, chain, reveal; `chunk-*.js` are the site's JS, not for the clone).
