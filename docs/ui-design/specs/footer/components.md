## Components — Footer (API CTA + final CTA + site footer)

> Unit `footer`: three DOM roots under `<main>` — `r0` `main > *:nth-child(11)` (`<section aria-label="Build with the BIOS API">`, 353px @1440),
> `r1` `main > *:nth-child(12)` (`<section aria-label="Get started">`, 896px), `r2` `main > *:nth-child(13)` (`<footer>`, 503px).
> Geometry / type / color / spacing live in the sibling fragments (`layout.md`, `typography.md`, `colors.md`, `spacing.md`). This file = what the pieces are, what they do, and all copy.
>
> How this was established: `dom.html`, `elements.1440.jsonl`, `hover.json`, `custom-css.css`, `svgs/`, screenshots (all 4 viewports), **plus** the site's compiled chunks (the two chunks that contain `closing-cta`, decoded for the canvas/SVG logic) **plus** isolated Playwright runs (`prefers-color-scheme` dark *and* light, `reducedMotion`, DPR 1/2, resize, pointer sweeps, CDP listener inspection, canvas draw-call hooks, per-pixel canvas comparison). Raw parameters: `docs/qa/assets/footer/pixel-grid.params.json`; dark-palette SVG snapshot: `docs/qa/assets/footer/cta-penta.dark.svg`.

### Headline answers

1. **`canvas.cc-pixel-grid` is purely ambient — NOT pointer-reactive.** RECON's open question is answered: no pointer/mouse/touch listener on the canvas, stage or SVG (CDP `getEventListeners` → `[]`), `pointer-events: none`, an 8 s pointer sweep produced no attraction (37% of spark cells near the pointer path vs 46% expected by area). It draws (a) a slowly drifting value-noise "dot field" (1×1px dots on a 6px pitch, alpha ≤ 0.10) and (b) short-lived random-walk "growth bolts" (1.1–1.8 s) — both in the brand green `142, 220, 135`, at ~30 fps, only while the stage is in the viewport.
2. **The pentagon is animated** (SMIL, not CSS): whole figure rotates 360° / 240 s, 8 one-pixel "floaters" ride the 5 Bézier edges, 5 node ripples pulse (4.5 s), a light "glance" sweeps the edges (3.6 s). All SMIL is paused whenever the stage is off-screen / tab hidden / reduced-motion.
3. **⚠ The pentagon's palette depends on the visitor's OS colour scheme** (site quirk, see Flags): OS-dark → strokes `#939AA6` α .35 / .5 + white glance; OS-light (Playwright/headless default, i.e. the RECON screenshots and `svgs/0.svg`) → strokes `#3d3d3d` α .42 / .48 + `#0a0a0a` glance (nearly invisible on the `#050608` stage). The canvas is always the dark values.

---

### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **ApiCta** (r0: eyebrow + H2 + body + outline pill link) | Static section | Plain `<section>/<h2>/<p>/<a>`. Pill link is a plain `<a>` (source has **no** click listener on it — it is not a tracked link). Do **not** use shadcn `Button` (`clone/src/components/ui/button.tsx` is the stock cva: `rounded-lg`, `outline-none`, `h-8`, token colours — nothing matches the pill, everything would be overridden). | `{ heading, body, eyebrow, cta: {label, href} }` | No |
| **ClosingCta** (r1: stage frame + H2 + "Try BIOS" pill) | Static section shell | Plain elements; `.cc-stage` frame is a normal div. | `{ ariaLabel: "Get started", heading: string[] (2 lines), cta: {label, href, external} }` | No (server) — only its visuals child is client |
| **ClosingCtaVisuals** (wrapper `div[data-animation-active]`) | Animation controller | Custom. Owns `useAnimationActivity(ref)` → `{active, reducedMotion}` and passes both to the two visuals. Renders `<div data-animation-active={active} className="pointer-events-none absolute inset-0">`. | none | **Yes — the client boundary sits here** |
| **ProtocolPentagon** (SVG, id prefix `cta-penta`) | Custom SVG + SMIL | Custom; generate from formulas below (or paste `cta-penta.dark.svg` as JSX). Generic in the source: props `active, reducedMotion, idPrefix ("bios-penta" default; footer passes `"cta-penta"`), svgClassName`. Calls `svg.pauseAnimations()` / `unpauseAnimations()` in an effect on `[active, reducedMotion]`. | `active: boolean, reducedMotion: boolean, idPrefix: string, svgClassName: string, palette: "dark" \| "light"` | Yes (effect + theme hook) |
| **PixelGrid** (`canvas[data-animation-canvas="closing-cta"]`) | Custom `<canvas>` 2D | Custom rAF loop; pure math split into a testable module (see pseudocode). | `active: boolean, reducedMotion: boolean` | Yes |
| **PrimaryPill "Try BIOS"** | `<a>` (external) | Plain `<a target="_blank" rel="noreferrer">`. | `{ href: "https://chat.bio.xyz/", label: "Try BIOS" }` | No |
| **SiteFooter** (r2) | Static `<footer>` | Plain `<footer>` with two `<nav>`; no primitive. | `{ platform: LinkItem[], ecosystem: LinkItem[], year, locations }` | No |
| **FooterLinkColumn** (`<nav aria-label>` + `<p>` label + `<ul>`) — used ×2 | Repeated group | ONE component with a data array. | `{ label: "Platform"\|"Ecosystem", links: {label, href, external?}[] }` | No |
| **Wordmark link** ("BIOS home") | `<a>` + inline SVG | Reuse `BiosWordmark` from `clone/src/components/icons.tsx` (**path data identical**, verified) — pass `className="h-5"` (icon default is `h-4`, source is `h-5 w-auto` = 20px). | — | No |
| **"by Bio" pill** | `<a>` + span + inline SVG | Reuse `BioWordmark` (**path identical**, verified). Source classes on the svg: `h-3.5 w-auto text-green transition-colors group-hover:text-bg` — icon's default `text-bios-green group-hover:text-bios-ink` resolve to the same colours (`#8edc87` / `#050608`) but prefer the source token names. | — | No |
| **Legal/location row** | Two `<span>` | Plain. | `{ copyright: "© 2026 BIO", locations: "Berlin · Bengaluru" }` | No |

### shadcn / Radix detection

None. `dom.html` has zero `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`; the only ARIA in the unit is `aria-label` (×7), `aria-hidden="true"` (×2: pentagon wrapper, canvas) and `role="img"` (×2: the wordmark SVGs). No `tabindex`, no `role=dialog/menu/tab`. Everything is plain elements → clone with plain elements. (Tailwind `ring-*` focus styles are hand-written classes, not a primitive.)

---

### DOM structure (verbatim)

Notation: `<!--svg:N-->` = inline svg → `docs/qa/sections/footer/svgs/N.svg`. Class strings are verbatim from the source (Tailwind v4; `tablet:` = ≥800px, `phone:` = ≥390px, `lg:` = ≥1024px).

```html
<!-- r0: main > *:nth-child(11) -->
<section aria-label="Build with the BIOS API" class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
      <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Build with the BIOS API</h2>
      <div class="flex flex-col gap-6">
        <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.</p>
        <div class="flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2">
          <span>Developers</span>
          <a href="/developers" class="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4">Read the skill</a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- r1: main > *:nth-child(12) -->
<section aria-label="Get started" class="pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]">
      <!-- visuals (z-order: svg wrapper first, canvas second, both below the content stack) -->
      <div data-animation-active="false" class="pointer-events-none absolute inset-0">
        <div aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center">
          <!--svg:0  <svg viewBox="0 0 400 400" fill="none" preserveAspectRatio="xMidYMid meet"
                          class="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto"> -->
        </div>
        <canvas data-animation-canvas="closing-cta" aria-hidden="true" class="cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full" width="1408" height="688"></canvas>
      </div>
      <!-- content -->
      <div class="relative z-[4] flex flex-col items-center gap-8">
        <h2 class="max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg">Bring medicines<br>to patients faster</h2>
        <div class="flex flex-wrap items-center justify-center gap-3">
          <a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]">Try BIOS</a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- r2: main > *:nth-child(13) -->
<footer class="mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4">
  <div class="mx-auto max-w-[1440px] py-14 lg:py-20">
    <div class="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
      <div class="flex flex-col">
        <div class="flex items-center gap-3">
          <a aria-label="BIOS home" class="inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg" href="/">
            <!--svg:1  <svg viewBox="0 0 74.9841 16" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS"> -->
          </a>
          <a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label="by Bio" class="group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
            <span class="font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg">by</span>
            <!--svg:2  <svg viewBox="0 0 140 40" class="h-3.5 w-auto text-green transition-colors group-hover:text-bg" fill="currentColor" role="img" aria-label="Bio"> -->
          </a>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16">
        <nav aria-label="Platform" class="flex flex-col">
          <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Platform</p>
          <ul class="mt-4 flex flex-col gap-2">
            <li><a href="https://ai.bio.xyz/blog/introducing-bios" class="LINK">Vision</a></li>
            <li><a href="/blog" class="LINK">Blog</a></li>
            <li><a href="/agent-harness-atlas" class="LINK">Atlas</a></li>
            <li><a href="/developers" class="LINK">Developers</a></li>
            <li><a href="/contact" class="LINK">Contact</a></li>
          </ul>
        </nav>
        <nav aria-label="Ecosystem" class="flex flex-col">
          <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Ecosystem</p>
          <ul class="mt-4 flex flex-col gap-2">
            <li><a href="https://openlabs.bio.xyz" target="_blank" rel="noreferrer" class="LINK">OpenLabs</a></li>
            <li><a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer" class="LINK">BIOS Chat</a></li>
            <li><a href="https://index.bio.xyz" target="_blank" rel="noreferrer" class="LINK">OS Index</a></li>
          </ul>
        </nav>
      </div>
    </div>
    <div class="mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between">
      <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">© 2026 BIO</span>
      <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Berlin · Bengaluru</span>
    </div>
  </div>
</footer>
<!-- LINK = "inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
     (identical on all 8 links; source attribute order differs per link — irrelevant) -->
```

Notes:
- Landmarks: `<footer>` (contentinfo) is a **child of `<main>`** (the 13th) — keep the same nesting if the page composes sections inside `<main>` (a11y quirk of the source; harmless). Two named `<nav>`s inside it. `<h2>` ×2 (r0, r1); footer column titles are `<p>`, not headings.
- Focus order = DOM order (measured with real Tab presses): Read the skill → Try BIOS → BIOS home → by Bio → Vision → Blog → Atlas → Developers → Contact → OpenLabs → BIOS Chat → OS Index. No `tabindex` anywhere; canvas/pentagon are not focusable (`aria-hidden`, `pointer-events-none`).
- Text case: DOM text is sentence-case ("Developers", "Read the skill", "Platform", "Berlin · Bengaluru"); it is **rendered uppercase by CSS** (`uppercase` on the r0 flex row — inherited by both the eyebrow span *and* the link —, and on the footer labels/legal spans). Keep the DOM text as written, do not upper-case in content.
- `<br>` in the r1 H2 is real at every viewport (two lines at 1440/1024/768/390; 88px tall @≥800, 66px @<800).
- Path map (for cross-referencing `elements.*.jsonl`): r0 h2 `r0.0.0.0`, body `r0.0.0.1.0`, eyebrow `r0.0.0.1.1.0`, link `r0.0.0.1.1.1`; r1 stage `r1.0.0`, visuals wrapper `r1.0.0.0`, svg `r1.0.0.0.0.0`, canvas `r1.0.0.0.1`, content `r1.0.0.1`, h2 `r1.0.0.1.0`, button `r1.0.0.1.1.0`; r2 logo link `r2.0.0.0.0.0`, by-Bio pill `r2.0.0.0.0.1`, Platform nav `r2.0.0.1.0`, Ecosystem nav `r2.0.0.1.1`, legal row `r2.0.1`.

---

### Interaction states — measured, not assumed

No click/tab/toggle/carousel/accordion logic exists in this unit; the only dynamic behaviours are link hover/focus states and the ambient animations. Everything below was exercised live (hover via `hover.json` + computed styles; focus via real `Tab` presses so `:focus-visible` matched; click on "Try BIOS" verified to open `https://chat.bio.xyz/` in a new tab while the page stays on `https://ai.bio.xyz/`).

All hover/focus transitions below: **150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`, no delay** (Tailwind `transition-colors` = `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*`; "Try BIOS" = `transition-[filter]` → `filter 0.15s cubic-bezier(0.4,0,0.2,1)`). Cursor `pointer` on every link; `text-decoration: none` always (no underline in any state).

| Element (path) | State | Trigger | Change (from → to) | Notes |
|---|---|---|---|---|
| **"Read the skill"** (`r0.0.0.1.1.1`) | rest | — | text `rgb(201,212,228)` (`text-fg`), bg transparent, border 1px `neutral-700` (computed `lab(27.036 0 0)` ≈ #404040) | pill `rounded-full`, 148×44 @≥800, full-width 50px tall @<800 |
| | hover | pointer | text → `rgb(0,0,0)`, bg → `rgb(255,255,255)`, border-color → `rgb(255,255,255)` | (`hover:border-white hover:bg-white hover:text-black`) inverts to a solid white pill; no arrow/icon, no transform |
| | focus-visible | Tab | **no custom ring** (class string has no `focus-visible:*`) → only the browser default `outline: auto 1px` | port class string verbatim ⇒ same UA ring |
| **"Try BIOS"** (`r1.0.0.1.1.0`) | rest | — | bg `rgb(201,212,228)` (`var(--cc-stage-fg)`), text `rgb(5,6,8)` (`var(--cc-stage-bg)`) | 113.1×44 |
| | hover | pointer | `filter: none → brightness(1.08)` (only property that changes) | 150 ms, same easing |
| | focus-visible | Tab | `box-shadow: 0 0 0 2px rgb(5,6,8) [offset ring], 0 0 0 4px rgb(255,255,255) [ring]` (+ UA `outline: auto` also present) | `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[var(--cc-stage-bg)]` |
| | click | click | opens `https://chat.bio.xyz/` in a new tab (`target=_blank rel=noreferrer`) | source has an invisible `click` listener (analytics; payload [UNVERIFIED] — not reproducible/needed) |
| **BIOS home logo link** (`r2.0.0.0.0.0`) | hover | pointer | **none** (`NO visible computed-style change`, hover.json) | colour is static `text-white` (#fff) |
| | focus-visible | Tab | ring: `0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (+UA outline auto) | `transition: all 0s` (none) |
| **"by Bio" pill** (`r2.0.0.0.0.1`, `group`) | hover | pointer | pill bg `rgba(0,0,0,0) → rgb(142,220,135)` (#8edc87 = `bg-green`); pill border-color `white/15 → rgb(142,220,135)`; child `<span>by` colour `white/60 → rgb(5,6,8)`; child svg `currentColor rgb(142,220,135) → rgb(5,6,8)` | all children have own `transition-colors` (150 ms, same easing) — the whole pill "fills green" and its contents invert to the bg colour |
| | focus-visible | Tab | same white ring/offset as above | |
| **8 footer text links** (`r2.0.0.1.0.1.*`, `r2.0.0.1.1.1.*`) | rest | — | colour `rgb(147,154,166)` (`text-fg-secondary`), 14px mono, `min-h-8` (32px tap target) | |
| | hover | pointer | colour → `rgb(201,212,228)` (`text-fg`) | nothing else changes (no underline, no arrow) |
| | focus-visible | Tab | ring `0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (+UA outline auto) | |
| **Touch (390 / 768)** | — | — | no hover styles are needed; targets: footer links 32px tall, r0 link 50px, "Try BIOS" 44px | no mobile-specific interaction variants exist |

Mirrored state elsewhere: **none** (no shared/global state; link `aria-current` is never set — the footer does not highlight the current route).

Autoplay / timers in this unit are the ambient animations only (next section). Pointer/scroll interaction with them: **none** except the scroll-into-view gate.

---

### Animation / canvas / Lottie / SVG-motion analysis

No Lottie, no CSS `@keyframes`/Web Animations in this unit (`anims.json`: `running: []`, `keyframes: []`; `custom-css.css` has only the `.cc-stage` transition and the `.cc-pixel-grid` blend rules). All motion is **SMIL inside the pentagon SVG** + **one rAF-driven 2D canvas**.

#### A. Activity gating (shared by both visuals) — `useAnimationActivity(ref)` on `div[data-animation-active]`

```
active = inView && pageVisible && !reducedMotion
inView      : IntersectionObserver on the wrapper (== the whole stage box), threshold 0, no rootMargin, no `once`
              -> true as soon as 1 px of the stage is inside the viewport (verified: active at 5 px visible), false again when it leaves
pageVisible : !document.hidden, updated on `visibilitychange`
reducedMotion: matchMedia('(prefers-reduced-motion)') — read only after hydration (SSR/first paint = false)
attribute   : data-animation-active="true|false" mirrors `active` (initially "false" in the SSR/first-paint DOM)
```
The footer uses the default `amount` (= 0), **not** `0.2`. (Existing clone hook: `clone/src/components/sections/vision/use-animation-activity.ts` already implements exactly this — reuse/copy with defaults.)

#### B. Pentagon SVG (`cta-penta-*`) — all SMIL, paused by JS

Container/size: see the DOM above. Rendered box @1440/1024 = **720×720 at (x 360|152, y 80 rel. to section)** = 16px taller than the 688px stage on each side (clipped by `.cc-stage { overflow:hidden }`, nothing visible is lost); @800–1023 620×620; @768 440×440; @390 322.08×322.08. The wrapper `div.absolute.inset-0.grid.place-items-center` is required (the `%` height only resolves against it). `viewBox="0 0 400 400"`, `preserveAspectRatio="xMidYMid meet"`, `fill="none"`. All strokes `stroke-width="1"` + `vector-effect="non-scaling-stroke"` (always 1 device px).

Playback control (in an effect, `[active, reducedMotion]`): `if (active && !reducedMotion) svg.unpauseAnimations() else svg.pauseAnimations()`. Effect: the SMIL timeline starts paused at t≈0 on mount and only advances while the stage is in view (measured: `svg.getCurrentTime()` = 0.28 s on first activation, 14.6 s after 14 s in view; 0 canvas/SMIL progress while off-screen — `animationsPaused() === true`). It never resets: scroll away and back resumes where it left off.
Reduced motion: the source **omits** every `<animate*>` element and all 8 floaters entirely (verified: 0 animate elements, 0 rects) and keeps the animations paused → a static figure.

Geometry (generator formulas — the markup is 100% derivable, so build it in code with an `idPrefix`; all numbers `.toFixed(2)`):
```
C = (200,200);  R = 148
V[k] = ( 200 + R*cos θk , 200 + R*sin θk ),  θk = -π/2 + 2π·k/5 ,  k = 0..4        // top vertex first, clockwise
E[k] = "M V[k] L V[k+1 mod 5]"                                                        // straight edges
Curve[k]: edge = V[k+1]-V[k];  n = unit(-edge.y, edge.x);  flip n so n · (mid(edge) - C) >= 0   // outward normal
          c1 = V[k] + edge/3   + 38·n
          c2 = V[k] + edge·2/3 - 38·n                                                   // S-shaped bow
          d  = "M V[k] C c1 c2 V[k+1]"       // ids: `${idPrefix}-curve-${k}` (inside <defs>, unstroked, used only as motion paths)
Diamond[k] (polygon at each vertex): φ = atan2(200 - V.y, 200 - V.x) (toward centre); (n,o)=(cos φ, sin φ); s=-o; L = 7√2
          P0 = V ;  P2 = V + (n,o)·L ;  M = mid(P0,P2)
          points = P0, M + 3.5·(s,n), P2, M - 3.5·(s,n)
Floaters i = 0..7:  curve = i % 5 ; offset = 5 + i % 4 (negated when i is odd) ; dur = 14 + (i % 5)·2.2 s
                    begin = 1.35·i s ; bob = 2.6 + (i % 3)·0.35 s
```
Measured concrete values: `dur` = 14, 16.2, 18.4, 20.6, 22.8, 14, 16.2, 18.4 s; `begin` = 0, 1.35, 2.7, 4.05, 5.4, 6.75, 8.1, 9.45 s; bob `values="0,-5; 0,5; 0,-5"` etc. (offsets 5,-6,7,-8,5,-6,7,-8 with the sign convention `0,${-n}; 0,${n}; 0,${-n}`).

Palette (`palette` prop) — chosen by the site's own hook (see Flags):
| Item | **dark** (OS prefers dark) | **light** (OS prefers light / headless default = `svgs/0.svg`) |
|---|---|---|
| curves (5, S-bows) stroke / opacity | `#939AA6` / **0.35** | `#3d3d3d` / **0.42** |
| straight edges (5) stroke / opacity | `#939AA6` / **0.5** | `#3d3d3d` / **0.48** |
| "glance" gradient stop colour | `#ffffff` | `#0a0a0a` |
| floaters fill, diamonds stroke, node fill/ripple | `rgba(142, 220, 135, …)` — **identical in both** (floaters .9, diamonds .65, node dot .9, ripple stroke .5) | same |

Layer order inside the rotating `<g>` (paint order, back → front): 5 curves → 8 floater groups → 5 straight edges (α above) → 5 "glance" edges (`stroke="url(#${idPrefix}-glance)"`) → 5 diamonds → 5 node groups (dot `r=2.4` + ripple circle `r=6`).

Animations (all `repeatCount="indefinite"`):
| Target | Element | Parameters |
|---|---|---|
| whole figure `<g>` | `animateTransform type=rotate` | `from="0 200 200" to="360 200 200" dur="240s"` (linear, clockwise, 1.5°/s) — floaters/diamonds/nodes/curves all rotate together |
| glance gradient | `animateTransform attributeName=gradientTransform type=translate` | `from="-1.2 -1.2" to="1.2 1.2" dur="3.6s"`; gradient `x1=0 y1=0 x2=1 y2=1` (objectBoundingBox), stops `0 α0 · .38 α0 · .5 α.9 · .62 α0 · 1 α0`. The purely horizontal bottom edge (`286.99→113.01 @ y 319.73`) has a zero-height bbox, so the gradient never paints there — inherent to the markup, do not "fix" |
| floater `i` | `animateMotion rotate="auto" dur=… begin=…` with `<mpath href="#${idPrefix}-curve-${curve}">`; inner `<g>` with `animateTransform type=translate values="0,-n; 0,n; 0,-n" dur=bob`; content `<rect x=-.5 y=-.5 width=1 height=1 fill="rgba(142, 220, 135,0.9)">` | a 1×1 px square travelling along the S-curve, bobbing ±n px perpendicular to the path |
| node ripple `k` | `<animate attributeName=r values="4;9;4" dur="4.5s" begin="${0.9*k}s">` + `<animate attributeName=stroke-opacity values="0.55;0;0.55" dur="4.5s" begin="${0.9*k}s">` | staggered 0.9 s per vertex (0, .9, 1.8, 2.7, 3.6 s) |

Off-screen: paused. Resize: pure CSS/viewBox scaling (no JS). `id`s must stay unique per page (`cta-penta-glance`, `cta-penta-curve-0..4`).

#### C. `canvas.cc-pixel-grid` — ambient dot field + growth bolts (rAF, ~30 fps)

What it draws (both in RGB `142, 220, 135`, `fillRect(…, 1, 1)` 1×1 px dots, clear + full redraw every frame):
1. **Dot field:** every *other* 3-px cell (6 px pitch, dot at `3i+1, 3j+1`), alpha from drifting value noise, max **0.10**, dropped below 0.012 → ≈ 11,900–12,500 dots per frame @1408×688 (≈1.2 % of pixels), a faint drifting "cloud" (visible only as a very subtle dotted texture on `#050608`).
2. **Growth bolts:** occasional random-walk "lightning" polylines, drawn as scattered 1×1 dots, max alpha **0.15**, each living 1.1–1.8 s (≤ 79 dots in one frame measured; typically 0–2 alive at once — number alive not counted directly; none until ~1.2 s of accumulated in-view time).

Canvas/DPR: CSS size = the stage (`absolute inset-0 h-full w-full`); backing = `round(clientWidth·dpr) × round(clientHeight·dpr)` with `dpr = min(devicePixelRatio, 2)` (measured: 1408×688 @1440 DPR1, **2816×1376** @DPR2, 992×688 @1024, 744×480 @768, 366×480 @390, and it follows live resizes 1440→700→1100); `ctx.setTransform(dpr,0,0,dpr,0,0)` so all coordinates are CSS px. A `ResizeObserver` on the canvas re-sizes the backing (which clears it) and redraws immediately at the current clock. CSS: `mix-blend-mode: screen` (the `[data-theme="light"] .cc-pixel-grid { multiply; opacity .92 }` rule is dead code — do not port).

Clock/loop:
```
effect [active, reducedMotion]:
  if reducedMotion:            draw(0) once; return               // static noise field, no bolts
  if !active:                  draw(clock) once; return           // frozen frame (bolts frozen mid-life)
  last = performance.now()                                        // no jump after being off-screen
  rAF loop:  if (now - last < 33) { requeue; return }             // => ~30 fps (measured avg 35.7 ms in headless)
             clock += (now - last)/1000 ; last = now ; draw(clock)
clock and the bolt list / nextSpawn are refs that persist across activations
```
Pseudocode of `draw(t)` (all constants measured/verified — the noise formula was checked pixel-for-pixel against the live canvas at t=0: **11,936 / 11,936 dots exact, 0 mismatches**):
```
clearRect(0,0,cssW,cssH)
gx = ceil(cssW/3);  gy = ceil(cssH/3)
NOISE_PEAK = 0.10 ; BOLT_PEAK = 0.15          // "dark". (light-theme values .15/.2025 are unreachable: this component
                                              //  reads html[data-theme], which is permanently "dark")

// 1) dot field
for j in 0..gy step 2:  for i in 0..gx step 2:
    n = vn(0.022*i + 0.05*t , 0.028*j - 0.035*t)*0.72 + vn(0.08*i - 0.02*t , 0.075*j + 0.045*t)*0.28
    a = pow( max(0, n - 0.28) / 0.72 , 2.2 ) * NOISE_PEAK
    if a >= 0.012: fillStyle = `rgba(142, 220, 135, ${a.toFixed(4)})`; fillRect(3*i+1, 3*j+1, 1, 1)
  where hash(x,y) = frac( sin(127.1*x + 311.7*y) * 43758.5453 ),  s(u)=u*u*(3-2u)
        vn(x,y)   = bilinear( hash at floor(x),floor(y) corners ; weights s(fx), s(fy) )

// 2) spawn (refs: bolts[], nextSpawn = 1.2 initially)
if t >= nextSpawn:
    bolt = trySpawn(gx, gy, t, bolts)                     // may return null
    nextSpawn = t + ( random() < 0.25 ? 0.35 : 1.4 * (0.7 + 2.2*random()) )   // 25%: 0.35 s ; else 0.98–4.06 s
trySpawn:
    repeat up to 8x: ox = floor(gx*(0.08+0.84*random())); oy = floor(gy*(0.10+0.60*random()))
                     accept if every live bolt b has |b.ox-ox| + |b.oy-oy| > 55      // cells; else return null
    heading = random()*2π ; len = 48 + floor(56*random())
    walk(ox,oy, heading, len, step0=0, depth=0)
    if random() < 0.4: walk(ox,oy, heading + π*(0.55+0.5*random()), floor(len/2), step0=0, depth=1)
    if no cells: return null
    return { cells, maxStep, origin:{ox,oy}, start:t, dur: 1.1 + 0.7*random(), seed: floor(1e4*random()) }
walk(x0,y0, h, len, stepOffset, depth):
    x=x0; y=y0
    for k in 0..len-1:
        step = stepOffset + k
        h += (random()-0.5)*0.45 ;  if random() < 0.07: h += (random()<0.5 ? -1 : 1) * 0.9
        x += cos h ; y += sin h ; cx = round(x) ; cy = round(y)
        if cx<0 || cy<0 || cx>gx || cy>gy: return                              // stop at the border
        if (cx,cy) not visited: mark visited ; if random() < 0.55: cells.push({x:cx, y:cy, step})
        if depth < 2 && k > 6 && random() < 0.035:
            walk(cx,cy, h + (random()<0.5?-1:1)*(0.6+0.7*random()), floor(len*(0.4+0.35*random())), step+1, depth+1)

// 3) render bolts (iterate last→first)
tick = floor(30*t)
for bolt in bolts:
    p = (t - bolt.start)/bolt.dur
    if p >= 1: remove ; continue ;  if p < 0: continue
    reveal = p/0.62 * bolt.maxStep                        // grows over the first 62 % of life
    fade   = p < 0.62 ? 1 : 1 - (p-0.62)/0.38             // then fades out
    for (idx, c) in bolt.cells:
        if c.step > reveal || hash(3*idx + bolt.seed, tick) < 0.3: continue   // 30 % per-cell per-tick flicker dropout
        a = BOLT_PEAK * fade * (0.4 + 0.6*hash(idx + bolt.seed, tick))
        fillStyle = `rgba(142, 220, 135, ${a.toFixed(3)})` ; fillRect(3*c.x+1, 3*c.y+1, 1, 1)
```
Determinism: the dot field is fully deterministic in `t` (no randomness); bolts use unseeded `Math.random()` (each visit differs). Builder note: for testing, isolate `hash / vn / noiseAlpha / walk` in a pure module (`pixel-grid-math.ts`) and inject `random`.

Behaviour matrix (all measured): in view → ~28–30 fps; **off-screen / tab hidden → 0 draw calls** (2 s off-screen = 0 frames); **reduced motion → 1 static frame** (+1 per resize); resize → immediate redraw at current clock; DPR 2 → backing ×2 (cap 2, so DPR 3 also ×2); pointer/scroll position → no effect on the drawing.

---

### Content (verbatim)

**r0 — API CTA** (`<section aria-label="Build with the BIOS API">`)
- Eyebrow (DOM text; displayed uppercase): `Developers`
- H2: `Build with the BIOS API`
- Body: `Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.`
- Link (DOM text; displayed uppercase): `Read the skill` → `href="/developers"` (no `target`, no `rel`)
- innerText order in `content.txt` reads H2, body, `DEVELOPERS`, `READ THE SKILL` (the eyebrow visually sits *left of* the button on one row at ≥800, above it when stacked).

**r1 — Final CTA** (`<section aria-label="Get started">`)
- H2: `Bring medicines` + `<br>` + `to patients faster`
- Button: `Try BIOS` → `href="https://chat.bio.xyz/"` `target="_blank"` `rel="noreferrer"`
- Pentagon wrapper `aria-hidden="true"`; canvas `aria-hidden="true"` (no alt/title/desc; no text in the SVG).
- No hidden or alternate-state text in this unit (no collapsed panels, tooltips, or non-default states).

**r2 — Footer**
- Logo link: `aria-label="BIOS home"` → `href="/"`; inner svg `role="img" aria-label="BIOS"`
- Pill: `aria-label="by Bio"` → `href="https://bio.xyz"` `target="_blank"` `rel="noreferrer"`; text `by` (displayed `BY`); inner svg `role="img" aria-label="Bio"`
- `<nav aria-label="Platform">`, label `Platform` (displayed `PLATFORM`), links:

| Text | href | target / rel |
|---|---|---|
| Vision | `https://ai.bio.xyz/blog/introducing-bios` | none |
| Blog | `/blog` | none |
| Atlas | `/agent-harness-atlas` | none |
| Developers | `/developers` | none |
| Contact | `/contact` | none |

- `<nav aria-label="Ecosystem">`, label `Ecosystem` (displayed `ECOSYSTEM`), links:

| Text | href | target / rel |
|---|---|---|
| OpenLabs | `https://openlabs.bio.xyz` | `_blank` / `noreferrer` |
| BIOS Chat | `https://chat.bio.xyz/` | `_blank` / `noreferrer` |
| OS Index | `https://index.bio.xyz` | `_blank` / `noreferrer` |

  ("OS Index" = the Open Science Index → `https://index.bio.xyz`, external.)
- Legal row: `© 2026 BIO` (displayed `© 2026 BIO`, uppercase no-op) and `Berlin · Bengaluru` (middle dot U+00B7; displayed `BERLIN · BENGALURU`). Static text — the year is hard-coded, not computed.
- Build-time href mapping (per common.md): relative routes `/developers`, `/blog`, `/agent-harness-atlas`, `/contact` → `https://ai.bio.xyz/…` unless the clone has them; `/` (BIOS home) → `/` (clone home). Absolute URLs stay verbatim. `rel="noreferrer"` implies noopener.

---

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `svgs/0.svg` → pentagon (`cta-penta-*`, 10,147 B as captured in the OS-**light** palette) | r1 stage, first visual layer | **NEEDED as a component** (`ProtocolPentagon`, generate from formulas above). Dark-palette snapshot saved: `docs/qa/assets/footer/cta-penta.dark.svg` (10,107 B; differs from `svgs/0.svg` only in the 5 gradient stop colours, 5 curve strokes/opacities and 5 edge strokes/opacities). Not covered by `icons.tsx` (its header comment explicitly excluded "the footer CTA pentagon") | 720×720 @≥1024 · 620×620 @800–1023 · 440×440 @768 · 322.08×322.08 @390 | `preserveAspectRatio="xMidYMid meet"` (viewBox 400×400) |
| `svgs/1.svg` → BIOS wordmark | r2 logo link | **Covered:** `BiosWordmark` in `clone/src/components/icons.tsx` (all 4 path `d` strings identical); use `className="h-5"` (default there is `h-4`) | 93.7×20 (`h-5 w-auto`, viewBox 74.9841×16) | n/a |
| `svgs/2.svg` → "Bio" lockup | r2 "by Bio" pill | **Covered:** `BioWordmark` (path `d` identical) | 49×14 (`h-3.5 w-auto`, viewBox 140×40) | n/a |
| Raster images | — | none in this unit (no `<img>`, no CSS `background-image`) | — | — |
| Fonts | H2 = twkEverett (stand-in `font-heading`/`font-display` per README), body Geist, labels/links Red Hat Mono | already in clone | — | — |
| Data | `docs/qa/assets/footer/pixel-grid.params.json`, `docs/qa/assets/footer/cta-penta.dark.svg` | saved | — | — |

Assets needed from the network: **none.**

---

### Suggested file/component breakdown

`clone/src/components/sections/footer/`
- `index.ts` — exports `ApiCta`, `ClosingCta`, `SiteFooter` (page composes them as the 11th/12th/13th children of `<main>`).
- `content.ts` — typed data: `apiCta`, `closingCta` (`heading: ["Bring medicines","to patients faster"]`), `platformLinks`, `ecosystemLinks` (`{label, href, external?}`), `legal`.
- `ApiCta.tsx` — server component (r0).
- `ClosingCta.tsx` — server component (r1): stage div (`cc-stage …` classes), `<ClosingCtaVisuals />`, content stack with H2 (`<br>`) and the "Try BIOS" `<a>`.
- `ClosingCtaVisuals.tsx` — **`"use client"`; this is the only client boundary of the unit.** Renders `div[data-animation-active]`, calls the activity hook, renders `<ProtocolPentagon idPrefix="cta-penta" svgClassName="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto" …/>` then `<PixelGrid …/>` (that DOM order = z-order).
- `ProtocolPentagon.tsx` — `"use client"` (ref + `pauseAnimations()` effect + palette hook). Keep it generic (`idPrefix`, `svgClassName`) — the source component is shared by other sections.
- `pentagon-geometry.ts` — pure functions producing vertices/curves/diamonds/floater config (unit-testable; matches the formulas above).
- `PixelGrid.tsx` — `"use client"` canvas component (rAF loop, ResizeObserver, refs for clock/bolts/nextSpawn).
- `pixel-grid-math.ts` — pure `hash`, `valueNoise`, `noiseAlpha`, `growBolt(random)`, `renderBolt`, so the algorithm is testable against the fixtures in `pixel-grid.params.json`.
- `use-animation-activity.ts` — copy of / import from `sections/vision/use-animation-activity.ts` (defaults; **no** `amount: 0.2`).
- `SiteFooter.tsx` — server component (r2); `FooterLinkColumn` (data-driven `<nav>`+`<ul>`) as a small local component or inline map.
- CSS (add to `globals.css` or a `footer.css`): tokens `--cc-stage-bg: #050608; --cc-stage-fg: #c9d4e4;` (`docs/qa/styles.json`); `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s }`; `.cc-pixel-grid { mix-blend-mode: screen }`. Skip the `[data-theme="light"] .cc-pixel-grid` rule.
- Testing hooks worth adding: `data-animation-active` and `data-animation-canvas="closing-cta"` (present in the source; QA scripts key on them).

---

## Flags for merge

1. **⚠ Palette quirk (needs a decision from the merger).** The pentagon's `useBiosTheme` reads `localStorage["bios-theme"]` then `prefers-color-scheme` and **ignores `html[data-theme]`** (the site is permanently `data-theme="dark"`; no writer for the theme exists — see `specs/hero/colors.md`). So: OS-dark visitors get the visible `#939AA6` α.35/.5 + white-glance figure (screenshot: brighter grey pentagon), OS-light visitors (and headless Playwright default — i.e. the `shot-*-r1.png` and `svgs/0.svg` ground truth) get `#3d3d3d` α.42/.48 + `#0a0a0a` glance (almost invisible on `#050608`). The initial state before hydration is "dark", so light-OS users see a one-frame switch. **Recommendation:** implement `palette` as a prop and replicate the source hook exactly (localStorage → `prefers-color-scheme`) so clone-vs-live diffs are zero in both OS settings; if the merger wants "always dark, as designed", hard-code `dark`. The *canvas* (`isLightTheme()` = `data-theme`) is always dark. Colors agent: the light values above are the ones in `svgs/0.svg`.
2. **Canvas is ambient, not mouse-reactive** (answers RECON open question at `docs/RECON.md:114`); can be closed. Also update RECON's "~992×688" — the canvas equals the stage: 1408×688 @1440, 992×688 @1024, 744×480 @768, 366×480 @390 (backing ×dpr, cap 2).
3. **Hook parameter:** the note in `clone/src/components/sections/vision/use-animation-activity.ts` ("footer-CTA units use `{ amount: 0.2 }`") is **wrong for the footer** — `ClosingCtaVisuals` calls the hook with defaults (IO threshold 0; measured active at 5 px visible). (I did not check pipeline.)
4. **768px is below `tablet:` (800px)**: at 768 the r1 stage is the mobile layout (min-h 480, `px-3`, pentagon 440px, H2 30px/33px). The `r1` height drop 896 → 624 happens at <800 (not <1024): 800–1023 is a third state (section 864 = 96 + **656** + 112, stage inset 32px, pentagon 620px). Likewise the footer switches to row layout only at `lg` (≥1024); 800–1023 = stacked layout with `px-8` and `tablet:gap-x-16` (footer 524.9px). Layout agent should reflect these breakpoints (measured at 800, 900, 1023).
5. Headless-only artifact to know about: `IntersectionObserver` callbacks were delivered ~0.6–0.9 s after a scroll in headless Chromium, so QA scripts must wait ≥1 s after scrolling before asserting `data-animation-active`/canvas activity.
6. The SVG element is 16px taller than the stage on both sides at ≥1024 (720 in 688) — relies on `overflow-hidden rounded-[32px]` of `.cc-stage`; keep both the `isolate` and overflow classes.
7. `footer` is nested in `<main>` in the source (13th child). "BIOS home" logo → `/`; "Vision" link is a full `https://ai.bio.xyz/blog/introducing-bios` URL (same origin, no target). 11 of the 12 anchors carry an invisible `click` listener (analytics, payload [UNVERIFIED]); "Read the skill" is the only one without — no visible behaviour, do not replicate.
8. Not verified: exact appearance of the canvas at DPR 2 pixel-for-pixel (dots stay 1 CSS px = 2 device px; logic identical); behaviour when the OS toggles `prefers-color-scheme` live (the hook subscribes to `change` and to `data-theme` mutations, so the SVG palette would swap live).
