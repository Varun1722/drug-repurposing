# Layout Analysis — Legibility Curve ("Biology's legibility curve", `main > *:nth-child(2)`)

Sources: `docs/qa/sections/legibility-curve/*` (extraction), plus isolated-Playwright runs against the live site (scripts in
`scratchpad/legibility-curve-layout/t1…t14.mjs`) and a read of the site's own component logic (`ActivityTimeline`, chunk `94bf4344c74907c3.js`;
described below as prose/pseudocode, not pasted). Everything marked **VERIFIED** was measured live at the stated width (`window.innerWidth` asserted).
Verbatim copy for all 10 states is in `docs/qa/assets/legibility-curve/panel-content.json`; the per-cell dot-matrix rule is in
`docs/qa/assets/legibility-curve/cells.json` (I independently regenerated the 1440 overlay from that rule: 0 mismatches over 900 cells).

**Regime note (read first).** The source's `phone:` variant is `@media (min-width:390px)` (VERIFIED from the compiled CSS: `@media (min-width: 390px) .phone\:max-w-none`),
**not** `max-width:799px`. `docs/qa/sections/README.md` and `common.md` say otherwise; `clone/src/app/globals.css` already has it right. Consequences:
`phone:` is ON at all four viewports; `tablet:` (min 800px) is OFF at 390 and 768, ON at 1024 and 1440; `lg:` (min 1024px) is OFF at 390/768, ON at 1024/1440.
(768 is below `tablet:`, not above it.) The h2's `max-w-[12rem]` is therefore cancelled by `phone:max-w-none` at every viewport (computed `max-width:none`, one line, 209.9px wide) —
do not "fix" this by dropping `phone:max-w-none`.
Separately, the *cell-grid config* is not CSS: it is JS `matchMedia("(max-width: 799.98px)")` (see below).

---

## Interaction model (DECIDE THIS)

The section is **one client component with three pieces of state** (`hovered`, `selected`, `autoYear`) driving everything. Nothing here is CSS-only, canvas or rAF; there are no scroll-linked effects.
The displayed ("current") year is `hovered ?? selected ?? autoYear`. It drives: which dot has `is-active`, which marker renders the tooltip, which x-axis label is orange, and which single line the caption shows.

| Part | Class | Trigger / mechanism (measured) |
|---|---|---|
| Autoplay tour | **timer-driven** | `setInterval(tick, 2600)`; `tick` advances a cursor through the 10 years in order (1665 → … → 2026 → 1665 …) and sets `autoYear`. Effect runs only while `active && selected===null && hovered===null`. **First tick fires immediately** the first time `active` becomes true (→ 1665 at ~1.0 s after load, VERIFIED t2); afterwards no immediate tick on re-activation, first tick 2600 ms later. Measured dwell in headless Chromium jitters 1.5–4.4 s (mean 2.66 s over 36 steps) because the main thread is busy; the source value is 2600 ms. |
| `active` gate | **scroll/visibility-gated** | `active = inView && !document.hidden && !prefers-reduced-motion`. `inView` = IntersectionObserver, `amount:"some"` (threshold 0, no rootMargin) on the `<section>`. Exposed as `data-animation-active="true|false"` on the section. SSR/first paint: `false`. Scrolled away → attr flips to `false`, autoplay stops (VERIFIED: frozen for 15 s off-screen), pulse rings pause via CSS `[data-animation-active="false"] .sci-key-dot:not(.is-selected)::after{animation-play-state:paused}`. |
| Hover preview | **hover-driven (mouse only)** | `pointerenter` on a marker `<button>` (or on the caption `<li>`) with `pointerType==="mouse"` sets `hovered=year`; `pointerleave` sets `hovered=null`. Touch/pen pointers are ignored. Hover **previews without selecting**: dot `is-active`, tooltip, orange label, caption line change; chart reveal (clip) does NOT change. Hover pauses autoplay. On leave: `autoYear := last hovered year`, cursor := its index+1, interval restarts → next year 2600 ms after leave (VERIFIED t8: hover 1869 6 s stayed on 1869; after leave it advanced to 1953). No pause-timer/debounce. |
| Select | **click-driven** | `click` on marker `<button>` (also Enter/Space) toggles `selected` (same year again → `null`). Also touch tap. Selecting: stops autoplay for good (until deselected); animates the chart reveal to that year (below); dots to the right get `is-future`; the caption area swaps from the one-line `<ul>` to a detail panel (`aria-live="polite"`, remounts + fade-in per year). **Root height changes** (caption region grows). Deselect via: click same marker, click the panel's "Close moment" ✕, or `Escape` (document `keydown` listener registered only while `selected!==null`). After deselect the interval restarts (no immediate tick). |
| Chart reveal | **click-driven tween** | `revealThroughYear = selected===2026 ? null : selected`; `N = that milestone's col (else 90)`. Right-inset `X = N>=90 ? 0 : (1-(N+0.5)/90)*100` (%). A single motion value tweens to `X` over **0.55 s, cubic-bezier(0.4,0,0.2,1)** (0 s if reduced-motion) and is applied as `clip-path: inset(0 X% 0 0)` to **both** the overlay cell grid (`r0.0.1.0.1`) **and** the curve's inner wrapper (`r0.0.1.0.2.0`). Base grid is never clipped. Values VERIFIED live: 1665→95%, 1859→87.22%, 1869→80.56%, 1953→62.78%, 1977→50.56%, 2001→36.11%, 2012→23.89%, 2020→12.78%, 2024→6.11%, 2026→0%. Markers with `col>N` get `is-future` (opacity .3, no glow); their x-axis labels get `opacity-25` (instead of `opacity-60`). Hover while selected: hovered marker becomes `is-active` + tooltip, panel stays on the selected year (VERIFIED). |
| Keyboard | **native buttons** | 10 `<button>`s in DOM order are the tab stops; Enter/Space = click. Focus does NOT show the tooltip or pause autoplay (only pointer events do). No arrow-key handling (ArrowLeft is a no-op, VERIFIED). Focus ring = Tailwind `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-bg` **plus** `.sci-key-hit:focus-visible{outline:2px solid #ff8a3d;outline-offset:2px}` (both render; VERIFIED). |
| Shooting stars | **timer-driven** (only while `active`, not reduced-motion) | `setInterval 2200 ms`: picks a random column (≤12 tries) with `k(col)>0`, `w(col) <= N`, and not a milestone column; adds a "star" for `(rows-1-targetRow)*55+720` ms. Overlay cells of that column with `row >= targetRow` (`targetRow = rows-k(col)`) get inline `animation: sci-shooting-star 720ms ease-out ${(rows-1-row)*55}ms 1 none` and `background:#8edc87`. Bottom cell fires first, cascade upward. VERIFIED t12 (e.g. col 81 → rows 5–9, delays 220/165/110/55/0 ms). This keyframe is NOT in `custom-css.css` (extractor missed it; read from the live stylesheet): `@keyframes sci-shooting-star { 0%{background-color:rgb(234,255,242);box-shadow:rgba(87,224,134,.95) 0 0 8px} 22%{background-color:rgb(141,242,178);box-shadow:rgba(87,224,134,.6) 0 0 5px} 55%{background-color:rgba(87,224,134,.45)} }`. |
| Mount animations (not scroll-triggered) | **CSS, fire once at mount** | `.sci-animate` is on `.sci-chart` from first render. Curve layer `.sci-timeline-reveal`: `sci-wipe 1.3s cubic-bezier(.4,0,.2,1) 0s 1 forwards` (`clip-path inset(0 100% 0 0)→inset(0)`). Each `.sci-key-dot`: `sci-dot-in .45s ease 1 backwards`, delay `(0.2 + x%/100*0.9).toFixed(2)s` (inline `animation-delay`: 0.25, 0.32, 0.38, 0.54, 0.65, 0.77, 0.89, 0.99, 1.04, 1.09 s). Non-selected dots' `::after` ring: `sci-key-pulse 2.4s ease-out infinite`, delay = inline `--pulse-delay` = `0.2*i` s (0.00…1.80). (See `custom-css.css`.) They are already finished by the time a user scrolls to the section. |
| Cell grid config | **JS media query** | `matchMedia("(max-width: 799.98px)")` + `change` listener → phone config (44×18) else desktop (90×10). Initial `useState(false)` ⇒ **SSR and first client render are always desktop 90×10**, then it swaps after mount at phone widths (DOM differs: 1,800 vs 1,584 cells). Cell colours are fixed/algorithmic — they do **not** depend on the selected year (only the overlay clip does). |

Default state on load: autoplay running, current year cycles starting at **1665**; nothing selected; at ≥800px the tooltip is visible on the current marker. Pre-hydration SSR: `data-animation-active="false"`, no `is-active` dot, empty caption `<ul>`.
The extraction snapshots (`dom.html`, `shot-*.png`) captured arbitrary autoplay years (1869/2020/1859/2001/1977/1869 in different files) — **they are not "the default"**.

### State machine (pseudocode; behaviour only)
```
years = [1665,1859,1869,1953,1977,2001,2012,2020,2024,2026]
state: hovered=null, selected=null, autoYear=null ; refs: cursor=0, firstTickDone=false, lastHovered=null
active = inView && pageVisible && !reducedMotion            // SSR: false
current = hovered ?? selected ?? autoYear
effect(active, selected, hovered):
  if (!active || selected!=null || hovered!=null) return
  tick = () => { autoYear = years[cursor % 10]; cursor++ }
  if (!firstTickDone) { firstTickDone = true; tick() }
  id = setInterval(tick, 2600); return () => clearInterval(id)
onHover(y|null): if (y) lastHovered=y  else if (lastHovered) { autoYear=lastHovered; cursor=indexOf(lastHovered)+1 } ; hovered=y   // mouse pointers only
onSelect(y): selected = (selected===y ? null : y)
Escape (while selected): selected = null
```

---

## DOM skeleton (default state, 1440; paths from `elements.1440.jsonl`)

```
r0  section  cls="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
             aria-labelledby="science-activity-title" data-animation-active="true|false"
└ r0.0  div  cls="mx-auto w-full max-w-[1440px]"
  ├ r0.0.0  div  cls="mb-3 flex items-baseline justify-between gap-4 phone:mb-4 tablet:mb-5"
  │  ├ r0.0.0.0  h2#science-activity-title  cls="max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3"  "Biology's legibility curve"
  │  └ r0.0.0.1  span  cls="font-mono text-body uppercase tracking-[0.14em] text-fg-muted"  "1665–2026"
  ├ r0.0.1  div  cls="sci-monitor w-full "                               (trailing space is in the source)
  │  ├ r0.0.1.0  div  cls="sci-chart relative min-h-[128px] phone:min-h-[152px] tablet:min-h-0 sci-animate"      ← positioning context for everything below
  │  │  ├ r0.0.1.0.0  div  cls="grid w-full gap-[6px]"  style="grid-template-columns:repeat(90, minmax(0, 1fr))"  aria-hidden   BASE grid, ×900
  │  │  │    └ span cls="aspect-square w-full rounded-[1px]"  style="background:var(--sci-activity-empty)"   (11 of 900 use "background:rgba(24, 58, 22, 0.92)")
  │  │  ├ r0.0.1.0.1  div  cls="absolute inset-0 grid w-full gap-[6px]"  style="grid-template-columns:repeat(90, minmax(0, 1fr));clip-path:inset(0 0.00% 0 0)"  aria-hidden   OVERLAY grid, ×900
  │  │  │    └ span cls="aspect-square w-full rounded-[1px]"  style="background:<level colour>" | no style attr (empty cell)
  │  │  ├ r0.0.1.0.2  div  cls="sci-timeline-reveal pointer-events-none absolute inset-0 z-10"
  │  │  │    └ .0 div cls="h-full w-full" style="clip-path:inset(0 0.00% 0 0)"
  │  │  │         └ .0 svg viewBox="0 0 100 100" preserveAspectRatio="none" cls="h-full w-full overflow-visible" aria-hidden   → svgs/0.svg (10 <line.sci-dropline> + 1 <path.sci-key-line>; path formula in cells.json)
  │  │  └ r0.0.1.0.3 … r0.0.1.0.12   ×10 MARKERS (one per year, DOM order = year order)
  │  │       div  cls="absolute z-20 -translate-x-1/2 -translate-y-1/2"  style="left:clamp(22px, {x}%, calc(100% - 22px));top:{y}%"
  │  │       ├ .0 span cls="sci-key-dot block h-[9px] w-[9px] rounded-full transition-[background,box-shadow,opacity] duration-150 {is-active} {is-selected} {is-future}"  style="animation-delay:{d}s;--pulse-delay:{p}s"
  │  │       ├ .1 span (TOOLTIP, only in the marker whose year === current; then the button becomes .2)
  │  │       │     cls="pointer-events-none absolute z-30 hidden tablet:block {H} {V}"        H ∈ {left-[-6px] | left-1/2 -translate-x-1/2 | right-[-6px]}, V ∈ {bottom-full mb-2.5 | top-full mt-2.5}
  │  │       │     ├ .0 span cls="flex max-w-[min(260px,calc(100vw-1.5rem))] flex-col gap-1 whitespace-normal rounded-[5px] border border-[color:var(--sci-border)] bg-[var(--sci-panel)] px-3 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] tablet:max-w-none tablet:whitespace-nowrap"
  │  │       │     │     ├ span cls="flex items-baseline gap-2 font-mono text-body"  → span cls="text-[#ff8a3d]" {year} + span cls="text-[var(--sci-fg)]" {label}
  │  │       │     │     └ span cls="text-body text-[var(--sci-fg-muted)]" {detail}
  │  │       │     └ .1 span (ARROW) cls="absolute size-1.5 rotate-45 border-[color:var(--sci-border)] bg-[var(--sci-panel)] {AH} {AV}"
  │  │       │            AH ∈ {left-[7px] | left-1/2 -translate-x-1/2 | right-[7px]} (matches H);  AV = "top-full -translate-y-[4px] border-b border-r" (below-box arrow) | "bottom-full translate-y-[4px] border-l border-t" (flipped)
  │  │       └ .1/.2 button type="button" data-milestone="{year}" aria-pressed="{selected?}" cls="sci-key-hit absolute inset-[-18px] cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
  │  │             aria-label = "{year}: {label}. Activate to travel to this moment."   (selected: "{year}: {label}. Showing this moment; activate to return to present.")
  │  └ r0.0.1.1  div  cls="relative mt-3 hidden h-5 tablet:block"  aria-hidden      X-AXIS LABELS (display:none < 800px)
  │       └ ×10 span cls="absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 {LBL}"  style="left:{x}%"   text = year
  │             LBL = "text-[#ff8a3d]" (current) | "text-[var(--sci-fg-muted)] opacity-25" (col > N) | "text-[var(--sci-fg-muted)] opacity-60"
  └ r0.0.2  div  cls="mt-8 min-h-12"                                              CAPTION REGION (min-height, grows)
       ├ (nothing selected) div cls="max-w-xl" → ul cls="flex flex-col gap-2 " → ONE li (the current year; zero li before first activation)
       │     li  cls="flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100"   (mouse pointerenter/leave → same hover state as markers)
       │       ├ span cls="w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]"  {year}
       │       └ span cls="flex flex-1 flex-wrap items-baseline gap-x-2"
       │             ├ span cls="transition-colors duration-150 text-[var(--ml-fg)]" {label}
       │             └ span cls="text-body text-[var(--ml-fg-muted)]" {detail}
       └ (a year is selected) SELECTED PANEL — replaces the block above, remounted per year (`key=year`):
             div aria-live="polite" cls="relative grid gap-x-6 gap-y-4 pr-10 motion-safe:animate-fade-in tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12"
             ├ div                                                                      (left column)
             │   ├ div cls="flex flex-wrap items-baseline gap-x-3 gap-y-1"
             │   │    ├ span cls="font-mono text-body-lg text-green tablet:text-headline-3" {year}
             │   │    └ h3   cls="text-headline-3 text-fg" {label}
             │   └ p cls="mt-2 text-body text-fg-muted" {detail}
             ├ div cls="max-w-4xl"                                                      (right column)
             │   ├ p cls="text-body text-fg-secondary tablet:text-body-lg" {summary}
             │   └ a href={sourceHref} target="_blank" rel="noreferrer noopener" cls="mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6"
             │        {sourceLabel} + svg 10×10 viewBox 0 0 16 16 fill none aria-hidden, path d="M4 12L12 4M12 4H6M12 4V10" stroke=currentColor stroke-width 2 round/round
             └ button type="button" aria-label="Close moment" cls="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
                  svg 14×14 viewBox 0 0 24 24 fill none aria-hidden, path d="M18 6L6 18M6 6L18 18" stroke=currentColor stroke-width 2 round/round
```
Decorative / `aria-hidden`: both cell grids, the curve svg, the x-axis label row. The timeline reveal wrapper is `pointer-events-none`.
CSS custom props on `.sci-monitor` ancestors resolve to: `--sci-activity-empty:#1a1c20; --sci-border:#c9d4e41a; --sci-panel:#1a1c20; --sci-fg:#c9d4e4; --sci-fg-muted:#939aa6; --ml-accent:#8edc87; --ml-fg:#c9d4e4; --ml-fg-muted:#939aa6; --ml-fg-secondary:#939aa6` (VERIFIED computed on the section).
`.sci-key-line{stroke:rgba(255,235,223,.7);filter:drop-shadow(rgba(255,138,61,.55) 0 0 2px)}`, `.sci-dropline{stroke:rgba(255,255,255,.32)}` (also missing from `custom-css.css`; light-theme variants exist but unused).

### Marker data (source arrays; positions are formulas of `col`,`level`)
`left = clamp(22px, ((col+0.5)/90*100)%, calc(100% - 22px))`, `top = (12 + (1-level)*70)%`. The SVG polyline uses the same `x=(col+.5)/90*100`, `y=12+(1-level)*70` in a 0–100 viewBox **without** the 22px clamp.

| i | year | col | level | left % | top % | tooltip H / V | dot `animation-delay` / `--pulse-delay` |
|---|---|---|---|---|---|---|---|
| 0 | 1665 | 4 | -0.20 | 5 | 96 | `left-[-6px]` / above `bottom-full mb-2.5` | 0.25s / 0.00s |
| 1 | 1859 | 11 | -0.15 | 12.777777777777777 | 92.5 | `left-[-6px]` / `bottom-full mb-2.5` | 0.32s / 0.20s |
| 2 | 1869 | 17 | -0.10 | 19.444444444444446 | 89 | `left-1/2 -translate-x-1/2` / `bottom-full mb-2.5` | 0.38s / 0.40s |
| 3 | 1953 | 33 | 0.03 | 37.22222222222222 | 79.89999999999999 | centered / `bottom-full mb-2.5` | 0.54s / 0.60s |
| 4 | 1977 | 44 | 0.08 | 49.44444444444444 | 76.4 | centered / `bottom-full mb-2.5` | 0.65s / 0.80s |
| 5 | 2001 | 57 | 0.15 | 63.888888888888886 | 71.5 | centered / `bottom-full mb-2.5` | 0.77s / 1.00s |
| 6 | 2012 | 68 | 0.30 | 76.11111111111111 | 61 | centered / `bottom-full mb-2.5` | 0.89s / 1.20s |
| 7 | 2020 | 78 | 0.50 | 87.22222222222223 | 47 | `right-[-6px]` / `bottom-full mb-2.5` | 0.99s / 1.40s |
| 8 | 2024 | 84 | 0.70 | 93.88888888888889 | 33 | `right-[-6px]` / **flipped** `top-full mt-2.5` | 1.04s / 1.60s |
| 9 | 2026 | 89 | 1.10 | 99.44444444444444 | 4.999999999999994 | `right-[-6px]` / **flipped** `top-full mt-2.5` | 1.09s / 1.80s |

Rules: horizontal = `col<14 → left`, `col>76 → right`, else centered; flip below the dot when `level > 0.62` (2024, 2026). Tooltip copy per year is in `panel-content.json`
(`chartTooltipDetail`). **2026's tooltip blurb is "1,000 candidates → ~2 hrs · $35" but its caption line and panel blurb are "Prompt → drug candidate"** (VERIFIED both).
Tooltip appears for the *current* year, including autoplay years and the hovered/selected one; only one tooltip exists at a time.

---

## Container

- **root `<section>`** `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`: `display:block`, `width:100%`, no `min/max-width`, `overflow:visible`, `position:static`, **no own background** (page bg shows through), no stacking context. Padding: 1440 → `96px 16px`; 1024 → `96px 16px`; 768 → `64px 12px`; 390 → `64px 12px`. (At 800–1023: `96px 32px`; at 799: `64px 12px`.)
- **inner wrapper** `r0.0` `mx-auto w-full max-w-[1440px]`: width = viewport − 2×padding capped at 1440 → 1408 / 992 / 744 / 366 (1920 vw → 1440, centered). No further horizontal padding.
- Background-layer stack inside `.sci-chart` (relative, no z-index ⇒ no stacking context of its own): base grid (static) < overlay grid (`absolute inset-0`) < curve layer (`z-10`) < marker wrappers (`z-20`, each is a stacking context) ⊃ tooltip (`z-30` *inside* its marker's context).
- `overflow` is `visible` on section, wrapper, monitor and chart on purpose: tooltips, dot glows and the 2026 x-label (overhangs the wrapper by 8.5px at 1440) must not be clipped. Only `clip-path`s clip: `.sci-timeline-reveal{clip-path:inset(0)}`, its inner div and the overlay grid (`inset(0 X% 0 0)` — this also clips star glow at the grid edge).

## Grid / Flex Config

| Container | display / template | gap | notes |
|---|---|---|---|
| `r0.0.0` header row | `flex`, `align-items:baseline` (`items-baseline`), `justify-content:space-between` | 16px (`gap-4`) both axes | h2 left (209.9×24.3), range label right (`shrink` none; right-aligned at container edge). |
| Base grid `r0.0.1.0.0` @≥800 | `grid`, `grid-template-columns:repeat(90,minmax(0,1fr))` (inline), rows auto ⇒ 10 rows | `gap-[6px]` (6px × 6px) | cells `aspect-square w-full` ⇒ rows = column width. 1440: cols alternate 9.70312/9.71875px (≈9.711), rows 10×9.71875. 1024: ≈5.08px. |
| Base grid @≤799 | `repeat(44,minmax(0,1fr))`, 18 rows | `gap-px` (1px) | cell radius `rounded-[2px]`. 768: cols 15.92px, rows 15.9375; 390: cols 7.328/7.344, rows 7.34375. |
| Overlay grid `r0.0.1.0.1` | same template/gap as base, but `absolute inset-0` (box = chart box) | same | Cells identical count/position to base, *except at 390*: chart is `min-h-[152px]` while the base grid's natural height is 149.19px, so the overlay (stretched to 152px) gets 7.5px rows and its square cells drift down up to 2.7px vs base by the last row (VERIFIED: last-row y offset 144.5 vs 141.8). Reproduces automatically with the same classes — do not "fix". |
| Marker wrapper | `position:absolute` in `.sci-chart`, 9×9 box (= dot), translate(-50%,-50%) | — | `left/top` as formulas above. The wrapper is the containing block for the dot's `::after` (15×15, `inset:-3px`), the tooltip and the hit button (`inset-[-18px]` ⇒ **45×45 px** centred on the dot). Adjacent hit boxes overlap at 390 (1665/1859 centres 24.8px apart); later DOM order wins. |
| Tooltip box | `flex`, `flex-direction:column`, `gap:4px` (`gap-1`); padding `8px 12px`; border 1px; radius 5px; `whitespace-nowrap` ≥800 | row 1: `flex items-baseline gap-2` (8px) | Always height **68.19px** (8+23.1+4+23.1+8+2 border); width = content (180.1–287.3px at 1440). `hidden` (display:none) below 800 ⇒ **no tooltip on 390/768**. |
| Caption `ul` | `flex flex-col`, `gap-2` (8px) | 8px | one `li` only. |
| Caption `li` | `flex`, `align-items:baseline`, `gap-4` (16px) | 16px | year `w-14 shrink-0` = 56px; text wrapper `flex flex-1 flex-wrap items-baseline gap-x-2` (8px column gap): **wraps blurb under the label when `label + 8 + blurb` > available width** (390: available 294px → wraps for 8 of 10 years, `li` h 52.8; 1869 and 2001 fit on one line, h 29.7). |
| Selected panel | `display:grid`; ≥800: `grid-template-columns: minmax(0,22rem) minmax(0,1fr)` = 352px + rest, `column-gap 48px` (`tablet:gap-x-12`), `row-gap 16px`; <800: single column, `column-gap 24px` (`gap-x-6`), `row-gap 16px` | as stated | `pr-10` (40px right padding) reserves room for the absolutely positioned 44×44 close button (`absolute right-0 top-0`, sits over the padding). 1440: tracks 352 / 968, right column `max-w-4xl` ⇒ 896px wide at x=416. 1024: 352 / 552. Left column header row: `flex flex-wrap items-baseline gap-x-3 gap-y-1`. |

## Breakpoint Behavior

| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
| Regime | `phone:` on, `tablet:` on, `lg:` on | `phone:` on, `tablet:` on, `lg:` on | `phone:` on, `tablet:` **off** (<800), `lg:` off | `phone:` on (=390), `tablet:` off, `lg:` off |
| Section padding | `py-24 px-4` → 96/16 | `py-24 px-4` → 96/16 (`lg:px-4` beats `tablet:px-8`) | `phone:py-16 px-3` → 64/12 | 64/12 |
| Wrapper width | 1408 | 992 | 744 | 366 |
| Header margin-bottom | `tablet:mb-5` 20px | 20px | `phone:mb-4` 16px | 16px |
| Cell config (JS) | 90×10, gap 6px, r 1px | 90×10, gap 6px, r 1px | **44×18**, gap 1px, r 2px | 44×18, gap 1px, r 2px |
| Cells in DOM | 1800 (2×900) | 1800 | 1584 (2×792) | 1584 |
| Cell size | 9.7×9.7 (rows 9.719) | 5.08×5.08 | 15.92×15.92 | 7.33×7.33 (overlay rows 7.5) |
| `.sci-chart` height | 151.19 (content) | 104.94 | 303.88 (`phone:min-h-[152px]` inactive—content larger) | 152.0 (`phone:min-h-[152px]` wins over 149.19 content) |
| Marker `left` clamp (only these are clamped) | 2026 → 1386px (raw 1400.2) | 2026 → 970px (raw 986.5) | 2026 → 722px (raw 739.8) | 1665 → 22px (raw 18.3), 2026 → 344px (raw 364) |
| X-axis label row `r0.0.1.1` | `tablet:block`, h-5 (20px) + `mt-3` | shown | **`display:none`** | `display:none` |
| Tooltip | shown (`tablet:block`) | shown | `display:none` (element still in DOM; no size) | `display:none` |
| Hover preview | mouse only | mouse only | mouse only (caption + dot state change, no tooltip) | touch: none (taps only select) |
| Caption `li` | single line, 29.7px | single line | single line (`max-w-xl` 576 of 744) | wraps: 52.8px (or 29.7 for 1869/2001) |
| Caption region `mt-8 min-h-12` | 48px | 48px | 48px | 48px min; 52.8px when wrapped |
| Selected panel | 2 cols 352/968 | 2 cols 352/552 | 1 col (704px inner) | 1 col (326px inner) |
| **Root height, nothing selected** | **501.3** | **455.0** | **554.0** | **406.9** (402.1 when current year is 1869/2001) |
| Root height, selected | 554.7 (panel 101.4) / 584.3 (131.1 for 2020, 2026) | 538.1 (131.1: 1859–2001) / 567.8 (160.8: 1665, 2012–2026) | 662.9 (157.0) / 686.0 (180.1: 2020, 2026) | 557.3 (203.2: 1869/1953/1977) · 567.8 (213.8: 1859/2001) · 580.3 (226.3: 1665, 2012, 2020, 2024) · 614.0 (259.9: 2026) |

Other measured widths (root height, nothing selected, VERIFIED t9): 799 → 566.6 (phone config); **800 → 426.6** (desktop config, cells 2.23px, `px-8` 32px, `py-24`); 1023 → 451.4; 1280 → 483.5; 1920 → 504.9. Note the 799→800 discontinuity: config swap plus padding jump.
Panel heights are text-driven (do not hard-code them); the numbers above are checks.

## Z-index / Position

| Element | position / offsets | z | notes |
|---|---|---|---|
| `.sci-chart` | `relative` | auto | containing block for overlay, curve layer, markers. No `overflow`. |
| Overlay grid | `absolute; inset:0` | auto | painted above base grid by DOM order; `clip-path` right-inset only. |
| `.sci-timeline-reveal` | `absolute; inset:0` | 10 | `pointer-events:none`; `clip-path:inset(0)`; contains the svg (`overflow:visible`, `preserveAspectRatio=none`, stroke widths `vector-effect:non-scaling-stroke`: path 1.5px, droplines 1px `stroke-dasharray:2 3`). |
| Marker wrapper (×10) | `absolute; left/top per table; translate -50%/-50%` | 20 | each creates a stacking context; later markers paint above earlier ones' tooltips where they overlap (tooltips are `pointer-events:none`, so this only matters visually). |
| Hit button | `absolute; inset:-18px` inside marker | (auto, after dot/tooltip in DOM) | 45×45 px, `rounded-full`, `cursor:pointer`; the only interactive element besides caption `li` (hover) and panel close/link. |
| Dot `::after` (pulse ring) | `absolute; inset:-3px` → 15×15 around the 9×9 dot | — | `opacity:0` at rest; animated only on non-selected dots while `.sci-animate` and active. |
| Tooltip | `absolute; z-30` in marker | 30 (local) | above: `bottom:100%` + `margin-bottom:10px`; flipped: `top:100%` + `margin-top:10px`. Arrow 6×6 rotated 45°, `translateY(∓4px)`. `pointer-events:none`. |
| Close button (panel) | `absolute; right:0; top:0` | auto | 44×44; panel is `relative`. |
| Nothing is `fixed`/`sticky`; no `isolation` set anywhere in the unit. |

## Measured geometry (VERIFIED; x = page-x, y = root-relative)

**1440, nothing selected (root 1440×501.3, page y 802):**

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| root `r0` | 0 | 0 | 1440 | 501.3 |
| wrapper `r0.0` | 16 | 96 | 1408 | 309.3 |
| header row `r0.0.0` | 16 | 96 | 1408 | 26.1 |
| h2 `r0.0.0.0` | 16 | 96 | 209.9 | 24.3 |
| range label `r0.0.0.1` | 1330.8 | 99 | 93.3 | 23.1 |
| `.sci-monitor` `r0.0.1` | 16 | 142.1 | 1408 | 183.2 |
| `.sci-chart` / both grids / curve layer | 16 | 142.1 | 1408 | 151.2 |
| first cell / last cell (base) | 16 / 1414.3 | 142.1 / 283.6 | 9.7 | 9.7 |
| x-axis row `r0.0.1.1` | 16 | 305.3 | 1408 | 20 |
| x-label 1665 / 2026 | 70.1 / 1399.9 | 305.3 | 32.6 | 14.3 |
| caption region `r0.0.2` | 16 | 357.3 | 1408 | 48 |
| caption `li` | 16 | 357.3 | 576 | 29.7 |

Marker boxes (9×9; x,y top-left) — 1440 / 1024 / 768 / 390:

| year | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| 1665 | 81.9, 282.7 | 61.1, 238.3 | 44.7, 393.3 | 29.5, 247.5 |
| 1859 | 191.4, 277.4 | 138.3, 234.7 | 102.6, 382.7 | 54.3, 242.2 |
| 1869 | 285.3, 272.1 | 204.4, 231.0 | 152.2, 372.0 | 78.7, 236.9 |
| 1953 | 535.6, 258.4 | 380.7, 221.4 | 284.4, 344.4 | 143.7, 223.0 |
| 1977 | 707.7, 253.1 | 502.0, 217.8 | 375.4, 333.8 | 188.5, 217.7 |
| 2001 | 911.0, 245.7 | 645.3, 212.6 | 482.8, 318.9 | 241.3, 210.3 |
| 2012 | 1083.1, 229.8 | 766.5, 201.6 | 573.8, 287.0 | 286.1, 194.3 |
| 2020 | 1239.6, 208.6 | 876.7, 186.9 | 656.4, 244.4 | 326.7, 173.0 |
| 2024 | 1333.5, 187.5 | 942.9, 172.2 | 706.0, 201.9 | 351.1, 151.8 |
| 2026 | 1397.5, 145.1 | 981.5, 142.8 | 729.5, 116.8 | 351.5, 109.2 |

Tooltip box at 1440 (x, y, w; h always 68.2) and the marker it hangs from — 1665: 75.9, 204.5, 203.4 · 1859: 185.4, 199.3, 287.3 · 1869: 194.6, 194.0, 190.3 · 1953: 410.3, 180.2, 259.6 · 1977: 600.6, 174.9, 223.1 · 2001: 825.5, 167.5, 180.1 · 2012: 966.3, 151.6, 242.6 · 2020: 1019.0, 130.5, 235.6 · 2024 (below): 1138.0, 206.5, 210.4 · 2026 (below): 1176.9, 164.1, 235.6.
Identical offsets relative to the marker hold at 1024 (e.g. 1665 tooltip x=55.1 = marker 61.1 − 6).

Selected panel @1440: panel 16, 357.3, 1408×101.4 (131.1 for 2020/2026); left col 352 wide at x=16; right col x=416 w=896; close button x=1380, y=357.3, 44×44; year span at (16, 358.3) 43.2×24.3; h3 at x=71.2; detail `p` y=390.6; summary `p` 59.4 tall (2 lines @ 29.7) or 89.1 (3 lines); source link y = summary bottom + 24px (`tablet:mt-6`), 14.3 tall.
Panel @390: gap between left column (60.8) and right column 16px; summary `p` uses `text-body` (14px/23.1px), link `mt-4` (16px).

## Anti-patterns to avoid

- **Do not** set a fixed height on the chart or section. Chart height = `rows × cell + (rows−1) × gap` where cells are `aspect-square` (1440: 151.19, 1024: 104.94, 800: 76.5, 768: 303.9); at 390 only `phone:min-h-[152px]` matters.
- **Do not** implement the 90×10 ↔ 44×18 switch with CSS media queries/`hidden` twins: the DOM has different cell counts (1800 vs 1584), different `grid-template-columns`, gap and radius. Use a `matchMedia("(max-width: 799.98px)")` state (initial `false`, so SSR = desktop). The boundary is 800px (799.98).
- **Do not** define `phone:` as max-width:799px (see regime note) — it makes the h2 wrap to two lines at ≥800.
- **Do not** drop the marker `clamp(22px, x%, calc(100% - 22px))`; and do not clamp the SVG polyline (it stays at raw `x%`, so the 2026 marker sits ~14px inside the curve's end at 1440 and ~20px inside at 390).
- **Do not** place the tooltip or hit button outside the 9×9 marker wrapper — all offsets (`right-[-6px]`, `bottom-full mb-2.5`, `inset-[-18px]`) are relative to it.
- **Do not** render tooltips below 800px (they are `hidden tablet:block`), and do not render the x-axis label row there either.
- **Do not** run autoplay off wall-clock CSS animation or off scroll position; it is a 2600 ms interval gated by in-view + visibility + reduced-motion and paused by hover/selection. Do not make hover set `selected`, and do not let hover touch the chart clip.
- **Do not** make the caption region a fixed height: it is `min-h-12` (48px) and grows (wrapped caption at 390; selected panel 101–260px). The section height changes on select/deselect — that layout shift is original behaviour.
- **Do not** clip with `overflow:hidden` on section/chart/monitor (would cut tooltips, glows and the 2026 label).
- **Do not** "fix" the 390 overlay-vs-base row mismatch (7.5 vs 7.34px rows) — it comes from `absolute inset-0` inside a `min-h-[152px]` box.
- **Do not** derive cell colours from the selected year or animate cells on selection; only the overlay's `clip-path` (0.55 s) changes.
- **Do not** treat `dom.html`/screenshots' current year as the default; the real first state is 1665 immediately after activation, and the pre-hydration state has no active dot and an empty caption list.
- **Do not** attach hover behaviour to touch pointers; check `pointerType === "mouse"`.

## Flags for merge

1. **`phone:` = min-width 390px** in the source (clone `globals.css` correct; `docs/qa/sections/README.md` + `common.md` say max-width 799px — stale). Every `phone:` class in this unit is active at all four viewports; `tablet:` overrides at ≥800.
2. **Client-side behaviour is essential** (autoplay interval, hover, select, matchMedia grid swap, IntersectionObserver gate, Escape key). Needs a `"use client"` component; reduced-motion removes `sci-animate`, stars and the clip tween.
3. **Selected-state panel is not in the extraction** (only reachable by click). I captured its structure and measurements above and wrote the verbatim copy for all 10 states to `docs/qa/assets/legibility-curve/panel-content.json` (summary, source label, href; 2026 href is site-relative `/blog/designing-medicine-one-binder-at-a-time` → map to `https://ai.bio.xyz/…`). Computed panel type (1440/390): year `Red Hat Mono 18px/24.3px` (390: `/29.7px`), color `rgb(142,220,135)`; h3 `twkEverett→font-heading 18px/24.3px`, `rgb(201,212,228)`; detail `Geist 14px/23.1px`, `rgb(147,154,166)`; summary `Geist 18px/29.7px` (390: `14px/23.1px`), `rgb(147,154,166)`; link `Red Hat Mono 11px/14.3px`, ls `1.54px`, `rgb(142,220,135)`; close button/icon `rgb(147,154,166)`. Colors/Typography agents should not expect these in `elements.*.jsonl`.
4. **Missing from `custom-css.css`** (extractor keyed off class names): `@keyframes sci-shooting-star`, `@keyframes fade-in` (`0%{opacity:0}100%{opacity:1}`; `.motion-safe\:animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}`), `.sci-key-line`, `.sci-dropline` (values given above/inline). Colors/Components should add them to the shared CSS.
5. **2026 tooltip vs caption copy differ** ("1,000 candidates → ~2 hrs · $35" vs "Prompt → drug candidate"); everything else identical between tooltip and caption.
6. `cells.json` (other agent) matches my independent regeneration exactly for the 1440 overlay and base grid (0 mismatches); it is the source of truth for cell colours. Per-column heights `k(col)`: desktop non-zero from col 54; phone non-zero from col 20 (needed to place shooting-star rows).
7. Not verified: real-device touch behaviour beyond Playwright touch emulation at 390 (tap selects; hover ignored — consistent with the source logic); behaviour with `prefers-reduced-motion` (read from source only); the exact autoplay period on a quiet main thread (source = 2600 ms, measured mean 2.66 s under load).
8. Scratch scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-layout/` (`t2/t3` autoplay timing, `t7` hover/click sweep at 1440/1024/768/390, `t8` keyboard/hover-while-selected/resume, `t9` breakpoint sweep, `t12` shooting stars).
