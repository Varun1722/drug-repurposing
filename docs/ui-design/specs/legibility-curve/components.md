# Components — Legibility curve ("Biology's legibility curve")

Unit `legibility-curve` · root `main > *:nth-child(2)` · dimension COMPONENTS / CONTENT / BEHAVIOR.
Sources: `docs/qa/sections/legibility-curve/*`, the site's own compiled component source (chunk `94bf4344c74907c3.js`, module `ActivityTimeline` — read for *logic only*, paraphrased below as prose/pseudocode) and its compiled stylesheet (`013e21c4b4e5cbda.css`), plus isolated Playwright runs at 1440 / 1024 / 768 / 390 (touch at 390). Every number below marked "measured" came from a live run; every "code" value was cross-checked live.

**Headline: the whole unit is one small client-side state machine.** Nothing is canvas, Lottie or images. The 1,800 "cells" are two stacked CSS grids whose colours come from a *deterministic formula* (independent of the selected year) — fully reproduced in `docs/qa/assets/legibility-curve/cells.json` (0 mismatches vs the live DOM at all 4 widths). Interaction changes only: dot classes, tooltip, a bottom row/panel, a `clip-path` on the overlay grid + curve, and tick-label opacity.

---

## Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| `LegibilityCurve` (section root) | section + state owner | custom, plain elements. `<section aria-labelledby="science-activity-title" data-animation-active={active}>` | none (content from `content.ts`) | **Yes** — owns hover/selected/active state, timers, IntersectionObserver, `matchMedia`, Esc key listener |
| Heading row (`h2#science-activity-title` + range `span` "1665–2026") | static markup | plain elements | none | No (rendered inside the client root; may be a server child passed as `children`, not required) |
| `Chart` (`.sci-monitor` > `.sci-chart` + tick row) | composite | custom | `config` (desktop/phone), `hovered`, `selected`, `revealCol` N, `stars[]`, handlers | Yes (child of root) |
| `DotMatrix` (BASE grid + OVERLAY grid) | 2 CSS grids × (cols×rows) `span`s | custom, `useMemo` per config; pure generator in `cells.ts` | `config`, `revealPct`, `stars` | Yes (only because it lives under the client root; the generator itself is pure) |
| `Curve` (inline `<svg>`: 10 droplines + polyline path) | inline SVG (`svgs/0.svg`) | custom JSX generated from milestone data (do not hard-code the path) | `MILESTONES`, `revealPct` | with Chart |
| `Marker` × 10 (dot + optional tooltip + 45px hit `button`) | repeated item (one component + data array) | custom | milestone, `isHovered(active)`, `isSelected`, `isFuture`, `flip`, `index` | with Chart |
| `MarkerTooltip` (`S` in source) | custom popover (NOT a Radix Tooltip) | plain `span`s, CSS-only positioning; rendered only for the single "hovered" year | `year,label,detail,col,flip` | with Chart |
| `TickRow` (10 year labels under the chart) | repeated item | plain `span`s, `aria-hidden` | milestones, `hovered`, `revealCol` | with Chart |
| `MomentList` (`ul` with exactly one `li`) | list | plain `ul/li` | the single milestone whose year == `hovered` | with root |
| `MomentPanel` (`E` in source) | detail panel, `aria-live="polite"`, fade-in, Close button, source link | plain elements; **remounted (key = year) on every selection** so the fade replays | `item`, `story`, `onClose` | with root |
| `useAnimationActivity(ref)` | hook | IntersectionObserver (threshold 0 / "some", no margin) + `document.hidden` + `prefers-reduced-motion` → `{ inView, pageVisible, reducedMotion, active }`, `active = inView && pageVisible && !reducedMotion` | ref | hook file, `"use client"` |
| `useShootingStars` | hook | 2200 ms interval, see below | `enabled`, `isMilestoneCol`, `revealCol`, `config` | hook |
| `useIsPhone` | hook | `matchMedia("(max-width: 799.98px)")` + `change` listener; `false` on first render/SSR | — | hook |

Fixed data (`content.ts`): `MILESTONES` (10 × {col, level, year, label, chartDetail, listDetail}), `STORIES` (10 × {summary, sourceLabel, sourceHref}). See **Content**.

## shadcn / Radix detection

None. The DOM has no `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, and no `role` attributes at all. The only ARIA: `aria-labelledby` (section→h2), `aria-hidden="true"` on both grids, the SVG and the tick row, `aria-pressed` + `aria-label` on the 10 marker buttons, `aria-live="polite"` + `aria-label="Close moment"` in the selected-panel. **Use plain elements** — do not reach for shadcn `Tooltip`/`Toggle`/`Collapsible` (they would change positioning, delays and DOM). The tooltip is a purely CSS-positioned `span`, shown/hidden by React state, no portal, no delay.

---

## DOM structure (verbatim)

Class strings are Tailwind v4 and port over verbatim (`tablet:` = min-width 800px). Indentation added by me; the live DOM has none.

```html
<section aria-labelledby="science-activity-title" data-animation-active="true|false"
         class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="mb-3 flex items-baseline justify-between gap-4 phone:mb-4 tablet:mb-5">
      <h2 id="science-activity-title"
          class="max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3">Biology's legibility curve</h2>
      <span class="font-mono text-body uppercase tracking-[0.14em] text-fg-muted">1665–2026</span>
    </div>

    <div class="sci-monitor w-full ">                                   <!-- className arg is "" → note trailing space -->
      <div class="sci-chart relative min-h-[128px] phone:min-h-[152px] tablet:min-h-0 sci-animate">
        <!-- [0] BASE grid -->
        <div class="grid w-full gap-[6px]" style="grid-template-columns:repeat(90, minmax(0, 1fr))" aria-hidden="true">
          <span class="aspect-square w-full rounded-[1px]" style="background:var(--sci-activity-empty)"></span> …×900
        </div>
        <!-- [1] OVERLAY grid, clipped by reveal -->
        <div class="absolute inset-0 grid w-full gap-[6px]"
             style="grid-template-columns:repeat(90, minmax(0, 1fr));clip-path:inset(0 0.00% 0 0)" aria-hidden="true">
          <span class="aspect-square w-full rounded-[1px]" style="background:#8edc87"></span>   <!-- coloured cell -->
          <span class="aspect-square w-full rounded-[1px]"></span>                              <!-- empty cell: no style attr -->
          …×900
        </div>
        <!-- [2] curve, wipes in at load -->
        <div class="sci-timeline-reveal pointer-events-none absolute inset-0 z-10">
          <div class="h-full w-full" style="clip-path:inset(0 0.00% 0 0)">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="h-full w-full overflow-visible" aria-hidden="true"> … svgs/0.svg … </svg>
          </div>
        </div>
        <!-- [3..12] 10 marker wrappers, DOM order 1665 … 2026 -->
        <div class="absolute z-20 -translate-x-1/2 -translate-y-1/2"
             style="left:clamp(22px, 5%, calc(100% - 22px));top:96%">
          <span class="sci-key-dot block h-[9px] w-[9px] rounded-full transition-[background,box-shadow,opacity] duration-150 {is-active} {is-selected} {is-future}"
                style="animation-delay:0.25s;--pulse-delay:0.00s"></span>
          <!-- ONLY when this year == hovered(m): tooltip -->
          <span class="pointer-events-none absolute z-30 hidden tablet:block {H} {V}">
            <span class="flex max-w-[min(260px,calc(100vw-1.5rem))] flex-col gap-1 whitespace-normal rounded-[5px] border border-[color:var(--sci-border)] bg-[var(--sci-panel)] px-3 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] tablet:max-w-none tablet:whitespace-nowrap">
              <span class="flex items-baseline gap-2 font-mono text-body">
                <span class="text-[#ff8a3d]">{year}</span>
                <span class="text-[var(--sci-fg)]">{label}</span>
              </span>
              <span class="text-body text-[var(--sci-fg-muted)]">{chartDetail}</span>
            </span>
            <span class="absolute size-1.5 rotate-45 border-[color:var(--sci-border)] bg-[var(--sci-panel)] {AH} {AV}"></span>   <!-- arrow -->
          </span>
          <button type="button" data-milestone="1665" aria-pressed="false"
                  aria-label="1665: Cells observed. Activate to travel to this moment."
                  class="sci-key-hit absolute inset-[-18px] cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"></button>
        </div>
        … ×10
      </div>

      <!-- tick row: sibling of .sci-chart, INSIDE .sci-monitor -->
      <div class="relative mt-3 hidden h-5 tablet:block" aria-hidden="true">
        <span class="absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 {T}" style="left:5%">1665</span> …×10
      </div>
    </div>

    <div class="mt-8 min-h-12">
      <!-- state A (nothing selected): -->
      <div class="max-w-xl">
        <ul class="flex flex-col gap-2 ">
          <li class="flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100">
            <span class="w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]">2020</span>
            <span class="flex flex-1 flex-wrap items-baseline gap-x-2">
              <span class="transition-colors duration-150 text-[var(--ml-fg)]">Structure prediction</span>
              <span class="text-body text-[var(--ml-fg-muted)]">AlphaFold folds the proteome</span>
            </span>
          </li>
        </ul>
      </div>
      <!-- state B (a year is selected): MomentPanel — see Interaction states -->
    </div>
  </div>
</section>
```

Placeholders: `H` = `left-[-6px]` (col < 14) · `right-[-6px]` (col > 76) · `left-1/2 -translate-x-1/2` (else). `V` = `top-full mt-2.5` (flip, level > 0.62) · `bottom-full mb-2.5`. `AH` = `left-[7px]` · `right-[7px]` · `left-1/2 -translate-x-1/2` (same three cases). `AV` = flip: `bottom-full translate-y-[4px] border-l border-t` · else: `top-full -translate-y-[4px] border-b border-r`. `T` (tick label) — see state table.

Marker wrapper position (all viewports): `left: clamp(22px, {X}%, calc(100% - 22px)); top: {Y}%` with `X=(col+0.5)/90*100`, `Y=12+(1-level)*70` (table in **Content**). The wrapper is 9×9 (only the dot is in flow; tooltip/button are absolute); `::after` pulse ring and the 45×45 button (`inset-[-18px]`) hang off it.

**Notes**
- `<button>` (not `<a>`) for all 10 markers; source link and Close in the panel are `<a target="_blank">` / `<button>`.
- The tooltip lives *between* the dot `span` and the `button` in each wrapper (DOM order: dot, tooltip?, button).
- The tick row is `aria-hidden`; the row is NOT clickable (only markers are).
- Focusable order (measured, Tab): 10 marker buttons in DOM order 1665→2026, then — only when a year is selected — the source link (`a`), then `button[aria-label="Close moment"]`. No `tabindex` anywhere. Section is not focusable.
- SSR / first-paint DOM (curl of the page, measured): `data-animation-active="false"`, class `sci-animate` present, **desktop (90×10) grid**, `<ul class="flex flex-col gap-2 "></ul>` **empty**, no `is-active` anywhere, `.mt-8.min-h-12` keeps 48px height. Autoplay content only appears after hydration + IntersectionObserver.

---

## Interaction states — measured, not assumed

### State model (code, every branch exercised live)

```
hovered  n   : year | null    -- set by pointerenter (MOUSE only) on a marker button or on the bottom <li>;
                                 cleared by pointerleave (any pointer type)
selected l   : year | null    -- click/tap/Enter/Space toggles: (l === year) ? null : year ; Esc or Close button → null
active   a   : year | null    -- autoplay cursor, initially null
counter  c   : ref, next autoplay index      lastHovered d : ref
shown    m   = n ?? l ?? a     -- drives: dot `is-active`, tooltip, tick-label orange, bottom <li>
revealCol N  = (l && l !== "2026") ? col(l) : 90        -- "2026 selected" == whole curve, like nothing selected
future(col)  = col > N
```

`onHover(year|null)` handler (also used by the `<li>`): if `year !== null` → `d = year`. If `year === null && d` → `a = d; c = indexOf(d) + 1` (autoplay *resumes from the marker you just left*, then continues to the next). Then `n = year`.

### Autoplay (measured + code)
| Item | Value |
|---|---|
| Runs when | `active && l === null && n === null` where `active = inView && !document.hidden && !reducedMotion` |
| First activation | fires **immediately** on first activation only (`h` ref): shows index `c % 10` (= **1665**, "Cells observed") — measured: below-fold section showed nothing for ≥ 4 s, then 1665 immediately on scroll-in |
| Interval | `setInterval(tick, 2600)` (**2600 ms**; verified by intercepting `setInterval` args = 2600 and by mean of 12 consecutive changes = 2.56 s; headless single-interval samples jitter 1.8–4.1 s because the main thread stalls — do NOT copy the jitter) |
| Order | 1665 → 1859 → 1869 → 1953 → 1977 → 2001 → 2012 → 2020 → 2024 → 2026 → 1665 … (indices 0..9 modulo 10; loops forever; measured ≥ 2 full cycles) |
| Per-tick effect | `a = years[c % 10]; c += 1`. Nothing else changes (no cell/curve change) — the chart is fully revealed; only dot `is-active`, tooltip, orange tick label and the one-row bottom list change |
| Pauses on | hover of any marker (mouse) or of the bottom `<li>` (measured: stayed on the same year ≥ 6 s); any selection (measured: stayed ≥ 3.5 s after Enter). **Keyboard focus alone does NOT pause it** (measured: autoplay kept advancing while a marker button had focus) |
| Resumes | on hover-leave (from hovered index + 1, first change **≥ 2600 ms after leaving**, no immediate tick: measured) and on deselect (no immediate tick; resumes from the current `a`. `a` is written by every hover-leave, so for a mouse user who clicked a marker and moved away, autoplay continues from the clicked year + 1; for a keyboard user `a` is unchanged from before the selection — measured: Space-deselect returned to 2001, the pre-selection frame) |
| Out of view | IntersectionObserver (`threshold: 0`, default root) → `data-animation-active="false"`; interval cleared; state retained; on re-entry **no immediate tick** — next change after 2600 ms. Page hidden (`visibilitychange`) also stops it |
| Reduced motion | `prefers-reduced-motion: reduce` (measured with emulation): `sci-animate` class removed, **no autoplay at all** (list stays empty, no `is-active`), no pulse/wipe/dot-in/shooting stars, reveal clip-path change is instant (duration 0). Hover and click still work normally |

### Marker dot — 10 markers, every state (CSS in `custom-css.css` + compiled sheet; live-verified)
| State | Class(es) | Computed style |
|---|---|---|
| rest | `sci-key-dot` | bg `rgb(255, 107, 0)`; box-shadow `rgba(255,107,0,0.18) 0 0 0 3px, rgba(255,107,0,0.5) 0 0 10px 1px`; opacity 1; 9×9, radius 9999px |
| future (`col > N`, only while an earlier year is selected) | `+ is-future` | opacity **0.3**, box-shadow **none**, bg unchanged |
| hovered / autoplay-active (`year == m`) | `+ is-active` | opacity 1; bg `rgb(255, 138, 61)`; box-shadow `rgba(255,107,0,0.3) 0 0 0 4px, rgba(255,107,0,0.72) 0 0 16px 3px` |
| selected | `+ is-selected` (also `is-active` while it is `m`) | opacity 1; bg `rgb(255, 138, 61)`; box-shadow `rgba(255,107,0,0.45) 0 0 0 4px, rgba(255,107,0,0.8) 0 0 18px 4px` (rule order: future < active < selected, so selected wins; `is-active` beats `is-future` — a hovered future dot is fully opaque with glow: measured `2024:is-active+is-future`) |
| transition | `transition-[background,box-shadow,opacity] duration-150` | 150 ms, `cubic-bezier(0.4, 0, 0.2, 1)` (measured in `anims.json`) |
| pulse ring `::after` | `.sci-animate .sci-key-dot:not(.is-selected)::after` | `content:""; position:absolute; inset:-3px; border:1px solid rgba(255,107,0,0.6); border-radius:9999px; opacity:0` at rest; animation `sci-key-pulse 2.4s ease-out infinite`, `animation-delay: var(--pulse-delay)`; keyframes 0% `opacity:.7; transform:scale(.8)` → 100% `opacity:0; transform:scale(2.3)`. Paused via `[data-animation-active="false"] … ::after{animation-play-state:paused}`. Not shown on the selected dot. Runs on `is-future`/`is-active` dots too |
| load-in | `.sci-animate .sci-key-dot` | `animation: .45s ease backwards sci-dot-in` with inline `animation-delay: (0.2 + X/100*0.9).toFixed(2)s` = 0.25, 0.32, 0.38, 0.54, 0.65, 0.77, 0.89, 0.99, 1.04, 1.09 s; keyframes 0% `opacity:0; transform:scale(0)` → 100% `opacity:1; transform:scale(1)`. Plays at **page load**, not on scroll-into-view (CSS runs when the DOM mounts; a below-fold section has finished it by the time the user arrives — identical on the original) |
| `--pulse-delay` | inline per marker | `(0.2*i).toFixed(2)s` = 0.00, 0.20, … 1.80 s |

### Marker hit `button.sci-key-hit`
- Hit area: 45×45 (9 + 2×18), `rounded-full`, transparent, `cursor:pointer`. On phone widths adjacent hit areas overlap at the left cluster (1665/1859/1869 are only 24.8 px apart at 390; later DOM order wins — keep DOM order).
- **Hover** (mouse only — `pointerType === "mouse"`; touch pointerenter is ignored): sets `hovered`. `hover.json` says "NO visible computed-style change" — correct: there is no CSS `:hover`; everything is JS state (dot → `is-active`, tooltip, orange tick, bottom list row). Measured: hover previews **without selecting** (overlay/curve clip unchanged, panel unchanged); tooltip appears with no delay.
- **Focus (Tab)**: `:focus-visible` → `outline: 2px solid rgb(255, 138, 61); outline-offset: 2px` (custom CSS) **plus** Tailwind ring: box-shadow `rgb(5, 6, 8) 0 0 0 2px, rgb(255, 255, 255) 0 0 0 4px` (`ring-2 ring-white ring-offset-2 ring-offset-bg`, bg = `#050608`). Both are on at once. Border radius 9999px. Focus does NOT show the tooltip or change `hovered`.
- **Activate** (click, tap, Enter, Space — native button): toggles `selected` (below). aria-label flips: unselected `"{year}: {label}. Activate to travel to this moment."`, selected `"{year}: {label}. Showing this moment; activate to return to present."`; `aria-pressed` = `"true"`/`"false"`. Arrow keys do nothing (measured).
- Click on empty chart / cells does nothing (cells are `aria-hidden`, curve is `pointer-events-none`).

### Tooltip (`MarkerTooltip`) — one at a time, for `m`
- Shown for whatever year == `m` (= hovered ?? selected ?? autoplay-active), so **during autoplay the tooltip follows the cursor along the curve**, and when a year is selected it stays on the selected marker. While a year is selected and another marker is hovered, the *hovered* marker's tooltip replaces the selected one's (measured: only 1 tooltip in DOM at any time).
- **Hidden below 800 px** (`hidden tablet:block`; the node exists but `display:none` — measured at 768 mouse and 390 touch). No tooltip on touch widths.
- Positioning (measured @1440, chart 1408×151.19; offsets are relative to the dot centre): 
  | year | col | H anchor | V | tooltip left→ right rel. to dot centre | above/below |
  |---|---|---|---|---|---|
  | 1665 | 4 | `left-[-6px]` | above | −10.5 … +192.9 (w 203.4) | above |
  | 1859 | 11 | `left-[-6px]` | above | −10.5 … +276.8 (w 287.3) | above |
  | 1869 | 17 | centred | above | ±95.2 (w 190.3) | above |
  | 1953 | 33 | centred | above | ±129.8 (w 259.6) | above |
  | 1977 | 44 | centred | above | ±111.5 (w 223.1) | above |
  | 2001 | 57 | centred | above | ±90.1 (w 180.1) | above |
  | 2012 | 68 | centred | above | ±121.3 (w 242.6) | above |
  | 2020 | 78 | `right-[-6px]` | above | −225.1 … +10.5 (w 235.6) | above |
  | 2024 | 84 | `right-[-6px]` | **below** (flip) | −199.9 … +10.5 (w 210.4) | below |
  | 2026 | 89 | `right-[-6px]` | **below** (flip) | −225.1 … +10.5 (w 235.6) | below |
  Height 68.2 for all (2×23.1 text + gap-1 + py-2 + 1px borders). The 2020 tooltip pokes 11.6 px above the chart top into the heading gap (no clipping, no `overflow-hidden` on ancestors). The tooltip is `pointer-events-none` so it never intercepts the pointer.
- Arrow: 6×6 square rotated 45°, same fill/border as the box, offset `left-[7px]`/`right-[7px]`/centred; above → `top-full -translate-y-[4px]` with `border-b border-r`; below → `bottom-full translate-y-[4px]` with `border-l border-t`.
- Tokens: `--sci-panel` = `#1a1c20` (rgb(26,28,32)); `--sci-border` = `#c9d4e41f` (rgba(201,212,228,0.12)); `--sci-fg` = `#c9d4e4`; `--sci-fg-muted` = `#939aa6` (all = `--bios-*` dark values; light-theme overrides exist in source but the clone is permanently dark).
- Text: year `#ff8a3d` mono 14px; label `--sci-fg` mono 14px; detail `--sci-fg-muted` **sans (Geist)** 14px/23.1px. Detail text is the **chart** detail (differs from list detail for 2026 — see Content).

### Tick labels (`TickRow`, ≥ 800 px only)
| State | Classes on each label `span` | Computed |
|---|---|---|
| default, reached (`col ≤ N`) | `text-[var(--sci-fg-muted)] opacity-60` | color `rgb(147,154,166)`, opacity .6 |
| `year == m` (hover / autoplay / selected) | `text-[#ff8a3d]` (no opacity class) | color `rgb(255,138,61)`, opacity 1 |
| future (`col > N`, not `m`) | `text-[var(--sci-fg-muted)] opacity-25` | opacity .25 |
| transition | `transition-colors duration-150` | 150 ms (opacity not transitioned → snaps) |
Base: `absolute -translate-x-1/2 font-mono text-label-mono` (11px/14.3px, letter-spacing 1.54px), `left: {X}%` (NOT clamped, unlike the markers: at 390 the row is hidden anyway). Hidden `<800px` (`hidden tablet:block`, so hidden at 768 too).

### Selecting a year (click / tap / Enter / Space) — content of every state captured
All 10 clicked live at 1440; results (measured after 900 ms):

| Selected | overlay & curve `clip-path` (X = right inset) | markers `is-future` | orange tick | panel root height @1440 |
|---|---|---|---|---|
| none / 2026 | `inset(0 0% 0 0)` | none | (autoplay year) / 2026 | 501.28 default; 584.34 for 2026 |
| 1665 | `inset(0px 95% 0px 0px)` | 1859…2026 | 1665 | 554.66 |
| 1859 | `87.22%` | 1869…2026 | 1859 | 554.66 |
| 1869 | `80.56%` | 1953…2026 | 1869 | 554.66 |
| 1953 | `62.78%` | 1977…2026 | 1953 | 554.66 |
| 1977 | `50.56%` | 2001…2026 | 1977 | 554.66 |
| 2001 | `36.11%` | 2012…2026 | 2001 | 554.66 |
| 2012 | `23.89%` | 2020…2026 | 2012 | 554.66 |
| 2020 | `12.78%` | 2024, 2026 | 2020 | 584.34 |
| 2024 | `6.11%` | 2026 | 2024 | 554.66 |
| 2026 | `0%` (`revealThroughYear` becomes null) | none | 2026 | 584.34 |

Formula: `X = N >= 90 ? 0 : (1 − (N + 0.5)/90) × 100` with `N = col`. Animated by a motion value: **0.55 s, cubic-bezier(0.4, 0, 0.2, 1)**, applied to **both** the overlay grid's `clip-path` and the curve wrapper's `clip-path` in sync (source uses framer-motion; the clone has no such dependency — a CSS `transition: clip-path .55s cubic-bezier(.4,0,.2,1)` on both elements with the same inline `inset()` value is equivalent; reduced motion → no transition). Initial value `inset(0 0.00% 0 0)`. The BASE grid is never clipped, so the dim grid stays; only the coloured "staircase" recedes left-to-right and the curve is truncated at the selected marker. Cells/curve are NOT re-drawn, no per-cell delay.

Also on select: `is-selected` on that dot (pulse ring removed from it), `aria-pressed="true"`, autoplay stops, shooting stars are restricted to columns `≤ N`, the bottom row (`MomentList`) is replaced by `MomentPanel`. Click the same marker again → deselect (toggle): dot returns to rest/active, clip animates back to 0%, autoplay resumes from the current `a` (see Autoplay → Resumes; no immediate tick, next change after 2600 ms). Clicking another marker switches selection directly (panel remounts, fade replays).

Leave-state details (measured): selecting 1665 when hovering 1977 then hovering 2024 (future) / 1665 while 1977 stays selected: hovered marker shows tooltip + `is-active` (also for future dots, which then become opaque) while `is-selected` dot keeps its selected look; the panel below remains the *selected* year's.

### `MomentPanel` (state B, selected) — `E`
```html
<div aria-live="polite"
     class="relative grid gap-x-6 gap-y-4 pr-10 motion-safe:animate-fade-in tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12">
  <div>
    <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span class="font-mono text-body-lg text-green tablet:text-headline-3">{year}</span>
      <h3 class="text-headline-3 text-fg">{label}</h3>
    </div>
    <p class="mt-2 text-body text-fg-muted">{listDetail}</p>          <!-- the LIST detail (differs from tooltip for 2026), see Content -->
  </div>
  <div class="max-w-4xl">
    <p class="text-body text-fg-secondary tablet:text-body-lg">{story.summary}</p>
    <a href="{sourceHref}" target="_blank" rel="noreferrer noopener"
       class="mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6">
      {sourceLabel}
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 12L12 4M12 4H6M12 4V10" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </a>
  </div>
  <button type="button" aria-label="Close moment"
          class="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M18 6L6 18M6 6L18 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
  </button>
</div>
```
- Enter: `motion-safe:animate-fade-in` = `animation: .4s ease-out both fade-in` (`@keyframes fade-in {0%{opacity:0} to{opacity:1}}`), only under `prefers-reduced-motion: no-preference`; replays on every selection (component keyed by year).
- The `.mt-8.min-h-12` wrapper grows (layout shift; page below moves): section height @1440 501.28 → 554.66 (2-line summary) / 584.34 (3-line: 2020, 2026); @1024 455 → 567.78; @768 553.97 → 662.94 (1665, 1953) / 686.03 (2020, 2026); @390 406.88 → 580.34 (1665, 2020) / 557.25 (1953) / 614.03 (2026). Two-column at ≥800 (left 352px `22rem`, right `1fr`, gap 48px; panel measured x=16, right col x=416 w=896 @1440 / w=552 @1024); single column (326px @390, 704px @768) below 800.
- Measured computed (1440, 2026): year `span` mono 18px `rgb(142,220,135)` lh 24.3; `h3` twkEverett→`font-heading` 18px lh 24.3 `rgb(201,212,228)`; left `p` 14px lh 23.1 `rgb(147,154,166)`; summary `p` 18px lh 29.7 `rgb(147,154,166)`; link mono 11px, letter-spacing 1.54px, `rgb(142,220,135)`; link hover → **opacity 0.7** (`transition-opacity`, 150 ms default); Close 44×44, colour `rgb(147,154,166)`, hover → color `rgb(201,212,228)` + bg `rgba(255,255,255,0.05)` (`hover:bg-white/5`, `transition-colors`).
- **Close**: the `×` button or **Escape** (a `keydown` listener on `document`, registered only while a year is selected). After Escape the panel unmounts and focus falls to `<body>` (measured with focus on the Close button — no focus restoration; Close-click behaves the same since the same node unmounts).
- Source links (`target="_blank" rel="noreferrer noopener"`) — see Content; 2026's link is the relative `/blog/designing-medicine-one-binder-at-a-time`.

### Bottom row `MomentList` (state A) — behavior
Single `li` for year `m`: year `span` `w-14 shrink-0` mono 14px `text-[var(--ml-accent)]` = `rgb(142,220,135)` (#8edc87); label `text-[var(--ml-fg)]` = `rgb(201,212,228)` in Geist 18px/29.7px; detail `text-body text-[var(--ml-fg-muted)]` 14px/23.1px `rgb(147,154,166)` (baseline-aligned, wraps under `flex-wrap gap-x-2`). Always looks "active" (it is only rendered for `m`, so the `opacity-30` de-emphasis branch never triggers). Row swaps content (no animation) on each autoplay tick. Hovering the row = hovering that year (pauses autoplay, moves the tooltip to that marker — a no-op visually because it is already `m`). The row has `cursor-default` and is not clickable.

### Responsive behavior (measured 390 touch / 768 mouse / 1024 / 1440)
| Aspect | ≥ 800 (1024, 1440) | < 800 (768, 390) |
|---|---|---|
| Grid config | 90 cols × 10 rows, `gap-[6px]`, `rounded-[1px]`, `K=7.5` — 900 cells × 2 grids (1,868 elements incl. 68 others) | **44 cols × 18 rows**, `gap-px`, `rounded-[2px]`, `K=6.4` — 792 × 2 (1,652 elements) |
| How produced | `matchMedia("(max-width: 799.98px)")` (React state + `change` listener) switches config **after mount**; SSR/first paint is always the desktop config, so phones briefly show 90×10 then re-render 44×18 (same in the clone: replicate or accept the flash) | |
| Cell size (measured) | 1440: 9.70 px; 1024: 5.09 px (gap 6) | 768: 15.92 px; 390: 7.33 px (gap 1) |
| Chart height | 1440: 151.19; 1024: ~104.9 (`tablet:min-h-0`, grid-driven) | 768: 303.88; 390: 152 (`phone:min-h-[152px]` floors it) |
| Tooltip | shown (see above) | **`display:none`** (node still rendered) — no preview on touch or narrow mouse |
| Tick row | shown (`mt-3 h-5`) | hidden |
| Marker positions | e.g. 1440: dot centres x = 70.39, 179.91, 273.77, 524.08, 696.17, 899.55, 1071.64, 1228.08, 1321.95, 1386; y = 145.13 … 7.55 (relative to chart) | 390: x = 22 (clamped), 46.8, 71.2, 136.2, 181, 233.8, 278.6, 319.2, 343.6, 344 (clamped `calc(100% − 22px)`); y = 145.9 … 7.6. 768: x = 37.2 (clamp not hit), … 722 |
| Panel | two-column | single column, `max-w-4xl` cell, Close stays absolute top-right |
| Touch | — | tap = click → select; `pointerenter` from touch is ignored so no hover state, no autoplay pause from touch; markers 45 px targets |
| Selected marker `is-future` dimming | same | same (measured at 390) |

---

## Animation / canvas / Lottie / SVG-motion analysis

No canvas, no Lottie, no video. Everything is CSS animation + React state + 2 grids + 1 SVG.

### 1. Static cell map (the "1,800 cells") — algorithmic, state-independent
Machine-readable: **`docs/qa/assets/legibility-curve/cells.json`** (palette, both configs' overlay maps as digit strings of length cols×rows, base-sprinkle indices, column heights, milestone table, curve path). Reproduce with this pseudocode (verified: **0 mismatches** vs `elements.1440.jsonl` (900+900 cells), and vs live DOM at 768 and 390 (792+792 each); `Math.sin` in JS is the reference — use JS in the clone):
```
b(row,col) = abs(43758.5453 * sin(12.9898*row + 78.233*col)) % 1          // stateless pseudo-random
w(col)     = cols==90 ? col : col/(cols-1)*89                            // map phone cols to 0..89 scale
k(col)     = round( (exp(w(col)/89*K) - 1) / (exp(K) - 1) * rows )       // bar height in cells (K 7.5 desktop, 6.4 phone)
palette    = {1:"rgba(24, 58, 22, 0.92)", 2:"rgba(36, 82, 34, 0.94)", 3:"rgba(72, 138, 68, 0.82)", 4:"#8edc87"}

BASE cell(row,col)    -> b > 0.985 ? palette[1] : var(--sci-activity-empty) (#1a1c20)       // same in every state
OVERLAY cell(row,col):
   n = rows-1-row                       // distance from the bottom row (row 0 is the TOP row)
   if n >= k(col):  b > 0.985 ? level 1 : empty (no background)      // above the bar: only the ~1.5 % (b > 0.985) sprinkle
   else  s = k-1-n                       // depth below the bar top
        s==0 -> 4 ;  s==1 -> (b>0.55 ? 4 : 3) ;  s==2 -> 3 ;  s==3 -> (b>0.4 ? 2 : 1) ;  else (b>0.75 ? 2 : 1)
```
Desktop column heights `k`: cols 0–53 → 0; 54–66 → 1; 67–72 → 2; 73–76 → 3; 77–79 → 4; 80–81 → 5; 82–83 → 6; 84–85 → 7; 86–87 → 8; 88 → 9; 89 → 10. Phone (44 cols): 0–19 → 0; 20–26 → 1; 27–29 → 2; 30–32 → 3; 33 → 4; 34–35 → 5; 36 → 6; 37 → 7; 38 → 9; 39 → 10; 40 → 12; 41 → 13; 42 → 16; 43 → 18. Base sprinkles: desktop 11 cells, phone 8 (indices in the JSON). Overlay level counts desktop: 770 empty, level 1 = 38, level 2 = 16, level 3 = 33, level 4 (#8edc87) = 43; phone: 658 empty, L1 56, L2 23, L3 24, L4 31.
Cells carry `transition: all` (= no transition, 0 s) and no per-cell delay; the only per-cell animation is the shooting star below.

### 2. Curve `Curve` SVG (`svgs/0.svg`)
`viewBox="0 0 100 100" preserveAspectRatio="none"`, `h-full w-full overflow-visible`, stretched over the chart box. Contents: 10 × `<line class="sci-dropline" x1=x x2=x y1={Y} y2="100" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke">` then `<path class="sci-key-line" d="M5.00 96.00 L12.78 92.50 L19.44 89.00 L37.22 79.90 L49.44 76.40 L63.89 71.50 L76.11 61.00 L87.22 47.00 L93.89 33.00 L99.44 5.00" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke">`. Generate as `points: x=(col+0.5)/90*100, y=12+(1−level)*70`, `toFixed(2)`. Styles (compiled sheet, dark): `.sci-key-line{stroke:#ffebdfb3; filter:drop-shadow(0 0 2px #ff8a3d8c)}` (rgba(255,235,223,0.70), shadow rgba(255,138,61,0.55)); `.sci-dropline{stroke:#ffffff52}` (rgba(255,255,255,0.32)). The *x* markers positions use the same X% but the markers are HTML (clamped), the curve is not — at 390 the 1665/2026 dots are clamped 22 px from the edges while the line endpoints sit at 5%/99.44%.
- **Load animation**: `.sci-animate .sci-timeline-reveal{animation: 1.3s cubic-bezier(0.4,0,0.2,1) forwards sci-wipe}` (`@keyframes sci-wipe {0%{clip-path:inset(0 100% 0 0)} 100%{clip-path:inset(0)}}`): the curve + droplines wipe left→right on load (completes before the section is usually seen). The inner wrapper's inline `clip-path` (selection reveal) is independent.
- Re-draw on state change: no — only the inner clip (0.55 s) changes.

### 3. Shooting stars (the only "ambient" motion in the grid)
Driven by React state + CSS, only while `active` (in view, page visible, not reduced motion). Behaviour (measured @1440 over 16 s; formula from code):
```
every 2200 ms (setInterval; effect re-created when N or config changes):
    pick a column: up to 12 random tries → first col with k(col) > 0  AND  w(col) <= N  AND  round(w(col)) is NOT a milestone col
    (milestone cols on the 90-scale: 4,11,17,33,44,57,68,78,84,89) ; if none found → skip this tick
    targetRow = rows - k(col)            // top cell of that column's bar
    mark cells rows targetRow..rows-1 of that column in the OVERLAY grid with:
         animation: sci-shooting-star 720ms ease-out {(rows-1-row)*55}ms 1 none          // bottom row starts at 0 ms; wave travels UP, 55 ms per row
    remove the marks after (rows-1-targetRow)*55 + 720 ms
```
Keyframes (compiled sheet): `0% { background-color:#eafff2; box-shadow:0 0 8px #57e086f2 }  22% { background-color:#8df2b2; box-shadow:0 0 5px #57e08699 }  55% { background-color:#57e08673 }` then returns to the cell's own inline colour (no `to` frame, `fill: none`). Observed bursts (col:rows): 86:2–9, 71:8–9, 60:9, 85:3–9, 86:2–9, 74:7–9, 86:2–9, 75:7–9 at 10.9, 13.4, 14.9, 17.0, 19.3, 21.6, 23.8, 26.0 s (≈ every 2.2 s; occasional skipped ticks when 12 random tries all miss). While a year is selected, stars only appear in already-revealed columns (`w ≤ N`); with 1665 selected (N=4) no eligible column → none. No stars when `data-animation-active=false` or reduced motion. Same logic and constants in the phone config (44×18, `K=6.4`, 55 ms/row).

### 4. Schedule summary
| Thing | Driver | Params | Loop | Off-screen | Reduced motion |
|---|---|---|---|---|---|
| Autoplay tick | `setInterval` in effect | 2600 ms, 10-item round robin, immediate first tick | infinite | paused (IO + visibility) | disabled |
| Pulse ring | CSS `sci-key-pulse` | 2.4 s ease-out, delay 0.2·i s | infinite | `animation-play-state: paused` when `data-animation-active=false` | class removed |
| Dot pop-in | CSS `sci-dot-in` | .45 s ease backwards, delay .25–1.09 s | once at load | n/a | class removed |
| Curve wipe | CSS `sci-wipe` | 1.3 s cubic-bezier(.4,0,.2,1) forwards | once at load | n/a | class removed |
| Reveal clip | motion value → `clip-path` | .55 s cubic-bezier(.4,0,.2,1) | per selection change | n/a | 0 s |
| Shooting star | state + CSS | 2200 ms spawn, 720 ms/cell, 55 ms stagger | infinite | stopped | stopped |
| Dot/tick/list colour | CSS transitions | 150 ms cubic-bezier(.4,0,.2,1) | — | — | (no override) |
| Panel fade-in | CSS `fade-in` | .4 s ease-out both | per selection | — | disabled by `motion-safe:` |
Resize: crossing 799.98 px swaps config (cells regenerate; `revealCol` and selection persist). DPR: no canvas, nothing to handle. No sound: the source has a hover/click "sound" hook (`sound` prop) but the section passes none — implement nothing.

---

## Content (verbatim)

Heading: `Biology's legibility curve` (straight apostrophe). Range label: `1665–2026` (en dash; rendered uppercase mono, no case change needed). No alt text (no images). No `<title>` tooltips.

`MILESTONES` — `col`, `level` → X% / Y% (from the code; X=(col+0.5)/90·100, Y=12+(1−level)·70; matches inline styles):

| # | year | label | tooltip detail (chart) | bottom-list detail (M) | col | level | X% | Y% | tooltip H / V |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 1665 | Cells observed | Hooke names the living unit | Hooke names the living unit | 4 | −0.2 | 5 | 96 | left / above |
| 1 | 1859 | Natural selection | Darwin frames descent with modification | (same) | 11 | −0.15 | 12.777777777777777 | 92.5 | left / above |
| 2 | 1869 | DNA isolated | Miescher extracts nuclein | (same) | 17 | −0.1 | 19.444444444444446 | 89 | centre / above |
| 3 | 1953 | Double helix | Watson & Crick resolve the structure | (same) | 33 | 0.03 | 37.22222222222222 | 79.89999999999999 | centre / above |
| 4 | 1977 | DNA sequencing | Sanger learns to read the code | (same) | 44 | 0.08 | 49.44444444444444 | 76.4 | centre / above |
| 5 | 2001 | Human genome | 3B base pairs, first draft | (same) | 57 | 0.15 | 63.888888888888886 | 71.5 | centre / above |
| 6 | 2012 | CRISPR editing | Programmable molecular scissors | (same) | 68 | 0.3 | 76.11111111111111 | 61 | centre / above |
| 7 | 2020 | Structure prediction | AlphaFold folds the proteome | (same) | 78 | 0.5 | 87.22222222222223 | 47 | right / above |
| 8 | 2024 | Generative design | Models write novel proteins | (same) | 84 | 0.7 | 93.88888888888889 | 33 | right / **below** |
| 9 | 2026 | Programmable biology | **1,000 candidates → ~2 hrs · $35** | **Prompt → drug candidate** | 89 | 1.1 | 99.44444444444444 | 4.999999999999994 | right / **below** |

Only 2026's tooltip detail differs from the list/panel detail (measured: hover 2026 → tooltip `1,000 candidates → ~2 hrs · $35`, bottom row `Prompt → drug candidate`; select 2026 → panel left `p` `Prompt → drug candidate`).

Marker `aria-label`s (rest / selected): `{year}: {label}. Activate to travel to this moment.` / `{year}: {label}. Showing this moment; activate to return to present.` — e.g. `1665: Cells observed. Activate to travel to this moment.`.

`STORIES` (selected-panel right column; `sourceHref` all `target="_blank" rel="noreferrer noopener"`):

| year | summary (verbatim) | sourceLabel | sourceHref |
|---|---|---|---|
| 1665 | Looking at cork through an early microscope, Robert Hooke saw a lattice of tiny chambers and called them “cells.” His Micrographia made the microscope an instrument of biology and gave life its basic unit. | Hooke, Micrographia (1665) | https://www.gutenberg.org/ebooks/15491 |
| 1859 | Darwin's On the Origin of Species argued that species change across generations through natural selection: descent with modification, connecting every living thing to a common past. | Darwin, On the Origin of Species (1859) | https://www.gutenberg.org/ebooks/1228 |
| 1869 | Friedrich Miescher isolated a phosphorus-rich substance from cell nuclei and called it “nuclein,” the molecule we now call DNA. Its role in heredity took another 75 years to uncover. | Dahm, Developmental Biology (2005) | https://pubmed.ncbi.nlm.nih.gov/15689351/ |
| 1953 | Building on Rosalind Franklin's X-ray diffraction, Watson and Crick resolved DNA's double-helix structure, its two complementary strands showing how genetic information is stored and copied. | Watson & Crick, Nature (1953) | https://www.nature.com/articles/171737a0 |
| 1977 | Frederick Sanger's chain-termination method made it possible to read the exact order of bases in DNA, the foundation of every genome project since. | Sanger et al., PNAS (1977) | https://www.pnas.org/doi/10.1073/pnas.74.12.5463 |
| 2001 | The Human Genome Project and Celera published the first drafts of the ~3 billion base pairs of human DNA, making our species' code a shared, public resource. | Human Genome Sequencing Consortium, Nature (2001) | https://www.nature.com/articles/35057062 |
| 2012 | Doudna and Charpentier showed CRISPR-Cas9 could be programmed to cut DNA at a chosen sequence. Editing the genome became as simple as specifying a target, a Nobel-winning tool that reshaped biology. | Jinek et al., Science (2012) | https://www.science.org/doi/10.1126/science.1225829 |
| 2020 | At CASP14, DeepMind's AlphaFold predicted protein structures from sequence with near-experimental accuracy, cracking a 50-year challenge. Structure, and so function, could now be inferred computationally at scale. | Jumper et al., Nature (2021) | https://www.nature.com/articles/s41586-021-03819-2 |
| 2024 | Generative models began designing proteins that don't exist in nature: new binders, enzymes, and scaffolds written from a functional spec. The 2024 Nobel Prize in Chemistry recognized computational protein design. | Nobel Prize in Chemistry (2024) | https://www.nobelprize.org/prizes/chemistry/2024/summary/ |
| 2026 | BIOS turns one prompt into a literature search, a binder design, and a plan to build it, compressing the path from question to drug candidate. A full run screens 1,000 candidates in about 2 hours for $35; a focused 100-candidate run takes 35 minutes and $8. | Designing Medicine, One Binder at a Time | /blog/designing-medicine-one-binder-at-a-time (relative; map to `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time` if the clone has no such route; it has `target="_blank"` like the rest) |

Text present only in non-default states: the entire `STORIES` table and the panel's `Close moment` aria-label are absent from the initial DOM (`content.txt` shows only the autoplay snapshot `2020 / Structure prediction / AlphaFold folds the proteome`). The `content.txt` snapshot itself is one arbitrary autoplay frame — **not** a default. Quotes in 1665 and 1869 are curly (`“cells.”`, `“nuclein,”`); all other apostrophes are straight `'`.

---

## Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `svgs/0.svg` (curve: 10 droplines + polyline) | `Curve` inside `.sci-timeline-reveal` | inline SVG, generate from milestone data (path string given above) | 100%×100% of `.sci-chart` (1408×151.19 @1440, 992×~104.9 @1024, 744×303.88 @768, 366×152 @390), stretched (`preserveAspectRatio="none"`) | n/a |
| Arrow-up-right icon (10×10, viewBox 0 0 16 16, path `M4 12L12 4M12 4H6M12 4V10`, stroke 2, round caps/joins) | source link in `MomentPanel` (only in state B — not in `svgs/`) | not in `clone/src/components/icons.tsx` (`BiosMark`, `BiosMarkAnimated`, `BiosWordmark`, `BioWordmark`, `SyncIcon` — none applicable). Inline it verbatim | 10×10 | n/a |
| Close-X icon (14×14, viewBox 0 0 24 24, path `M18 6L6 18M6 6L18 18`, stroke 2, round caps/joins) | `Close moment` button (state B) | not in icons.tsx — inline verbatim | 14×14 in a 44×44 button | n/a |
| `docs/qa/assets/legibility-curve/cells.json` | cell generator reference/test fixture | **created** by this agent (4.9 KB) | — | — |
No raster images, fonts beyond the existing `font-mono`/`font-sans`/`font-heading` stack (h2/h3 render in twkEverett → `font-heading`; year/label in tooltip and tick labels `font-mono` = Red Hat Mono; li label and details Geist). **Assets needed: none.**

CSS to add to `globals.css` (from `custom-css.css` + compiled sheet, dark theme; class names are used in JSX so keep them):
```css
:root{--sci-activity-empty:#1a1c20;--sci-panel:#1a1c20;--sci-border:#c9d4e41f;--sci-fg:#c9d4e4;--sci-fg-muted:#939aa6;
      --ml-accent:#8edc87;--ml-fg:#c9d4e4;--ml-fg-secondary:#939aa6;--ml-fg-muted:#939aa6}
@keyframes sci-shooting-star{0%{background-color:#eafff2;box-shadow:0 0 8px #57e086f2}22%{background-color:#8df2b2;box-shadow:0 0 5px #57e08699}55%{background-color:#57e08673}}
.sci-key-line{stroke:#ffebdfb3;filter:drop-shadow(0 0 2px #ff8a3d8c)}
.sci-dropline{stroke:#ffffff52}
.sci-key-dot{background:#ff6b00;box-shadow:0 0 0 3px #ff6b002e,0 0 10px 1px #ff6b0080}
.sci-key-dot.is-future{opacity:.3;box-shadow:none}
.sci-key-dot.is-active{opacity:1;background:#ff8a3d;box-shadow:0 0 0 4px #ff6b004d,0 0 16px 3px #ff6b00b8}
.sci-key-dot.is-selected{opacity:1;background:#ff8a3d;box-shadow:0 0 0 4px #ff6b0073,0 0 18px 4px #ff6b00cc}
.sci-key-dot::after{content:"";opacity:0;border:1px solid #ff6b0099;border-radius:9999px;position:absolute;inset:-3px}
.sci-key-hit:focus-visible{outline-offset:2px;outline:2px solid #ff8a3d}
.sci-timeline-reveal{clip-path:inset(0)}
.sci-animate .sci-timeline-reveal{animation:1.3s cubic-bezier(.4,0,.2,1) forwards sci-wipe}
.sci-animate .sci-key-dot{animation:.45s backwards sci-dot-in}
.sci-animate .sci-key-dot:not(.is-selected)::after{animation:2.4s ease-out infinite sci-key-pulse;animation-delay:var(--pulse-delay,0s)}
[data-animation-active=false] .sci-key-dot:not(.is-selected)::after{animation-play-state:paused}
@keyframes sci-wipe{0%{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}
@keyframes sci-dot-in{0%{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
@keyframes sci-key-pulse{0%{opacity:.7;transform:scale(.8)}to{opacity:0;transform:scale(2.3)}}
@keyframes fade-in{0%{opacity:0}to{opacity:1}}   /* + motion-safe:animate-fade-in = .4s ease-out both fade-in */
```
(The hex-alpha values equal the `rgba()` values in `custom-css.css`: `#ff6b002e`=rgba(255,107,0,.18), `#ff6b0080`=.5, `#ff6b004d`=.3, `#ff6b00b8`=.72, `#ff6b0073`=.45, `#ff6b00cc`=.8, `#ff6b0099`=.6.) `--sci-*`/`--ml-*` values are the dark-theme resolutions of `--bios-dark-panel`, `--bios-border-default`, `--bios-color-fg`, `--bios-color-muted`, `--bios-color-green`.

---

## Suggested file/component breakdown

```
clone/src/components/sections/legibility-curve/
  index.ts                  // export { LegibilityCurve }
  content.ts                // MILESTONES (with chartDetail + listDetail), STORIES — verbatim from Content        (no "use client")
  cells.ts                  // pure: CONFIG {desktop,phone}, b(), k(), overlayLevel(), baseIsSprinkle(), PALETTE   (no "use client"; unit-testable against docs/qa/assets/legibility-curve/cells.json)
  geometry.ts               // pure: markerX(col), markerY(level), curvePath(), revealInsetPct(N), tooltip placement rules
  useAnimationActivity.ts   // "use client" hook
  useIsPhone.ts             // "use client" hook (matchMedia, false on first render)
  useLegibilityState.ts     // "use client" hook: hovered/selected/active + counter/lastHovered refs + 2600 ms autoplay + Esc listener
  useShootingStars.ts       // "use client" hook
  DotMatrix.tsx             // BASE + OVERLAY grids (memoised per config); overlay style clipPath + transition
  Curve.tsx                 // <svg> from geometry.ts
  Marker.tsx                // wrapper + dot + tooltip + button
  MarkerTooltip.tsx
  TickRow.tsx
  MomentList.tsx / MomentPanel.tsx
  LegibilityCurve.tsx       // "use client" — the ONLY mandatory client boundary (section root)
```
**Client boundary:** put `"use client"` on `LegibilityCurve.tsx` (the `<section>` itself). Everything below it can be plain modules imported into that client tree; `content.ts`, `cells.ts`, `geometry.ts` stay server-safe/pure. The page (`app/page.tsx`) imports `LegibilityCurve` as a normal child of `<main>` — it must be `main > *:nth-child(2)` (between the hero and the vision section) for the unit selector to keep working.

Implementation notes for the builder:
1. First render must equal the SSR snapshot: `active=false`, `sci-animate` on, desktop config, empty `<ul>`; then `useEffect` flips to phone config if `matchMedia` matches and starts autoplay once in view. Read `prefers-reduced-motion` hydration-safely (source: reduced only after mount) and drop `sci-animate` when true.
2. Markers' inline `animation-delay` and `--pulse-delay` must be inline styles (`(0.2 + X/100*0.9).toFixed(2)+"s"`, `(0.2*i).toFixed(2)+"s"`).
3. `key={selectedYear}` on `MomentPanel`; render the `MomentList` ul even when empty (SSR keeps `min-h-12`).
4. Overlay and curve-wrapper `clipPath` share one value: `inset(0 ${x.toFixed(2)}% 0 0)`; add `transition: clip-path .55s cubic-bezier(.4,0,.2,1)` (skip under reduced motion) instead of adding framer-motion.
5. Test `cells.ts` against `cells.json` (`overlay` string per config, `baseSprinkleIndices`).

---

## Flags for merge

- **`phone:` definition.** `docs/qa/sections/README.md` says `phone:` = max-width 799px, but `clone/src/app/globals.css` (and the compiled source CSS: `@media (min-width:390px)`) define `phone:` as **min-width 390**. This unit's classes (`phone:py-16`, `phone:mb-4`, `phone:min-h-[152px]`, `phone:max-w-none`) only make sense with the min-width meaning; the *JS* breakpoint that swaps the grid is separate (`max-width: 799.98px`). Layout agent: 390 → `py-16`, ≥800 → `py-24`.
- **Screenshots/`content.txt`/`elements.*.jsonl` are one random autoplay frame** (2020 in the DOM dump, 1859/1869/1977 in the four PNGs, in-flight transitions on 2012/2020). Do not treat any of them as a "default state" — the true default is empty/not-yet-started, then 1665 on first view. Geometry from them is still valid; per-marker `is-active` styling in `elements.*.jsonl` is a snapshot.
- **Section height changes by state** (501.28→554.66/584.34 @1440; see table). Layout agent should record the *idle* height (501.28 / 455 / 553.97 / 406.88) and the builder must let `.mt-8.min-h-12` grow; the page below reflows.
- **Cell map is fully algorithmic and state-independent**, includes a base grid (identical always) and an overlay grid (clipped by a `clip-path` only). Colors dimension: use the 5-entry palette above (`rgba(24,58,22,.92)`, `rgba(36,82,34,.94)`, `rgba(72,138,68,.82)`, `#8edc87`, empty `#1a1c20`); orange marker palette `#ff6b00`/`#ff8a3d`; curve stroke `rgba(255,235,223,.70)`; tooltip bg `#1a1c20` border `rgba(201,212,228,.12)`.
- **Token gaps in the clone:** `globals.css` has no `text-body`(14px/1.65) `text-body-lg`(18px/1.65) `text-headline-3`(18px/1.35 at all widths incl. `tablet:`) `text-label-mono`(11px/1.3, tracking .14em) `text-fg`(#c9d4e4) `text-fg-muted`(#939aa6) `text-fg-secondary`(#939aa6) `text-green`(#8edc87) `bg-bg`/`ring-offset-bg`(#050608) utilities or the `--sci-*`/`--ml-*` vars; they must be added (or class strings translated to `text-bios-*`). Typography/Colors agents own the numbers; I list the names because class strings are meant to port verbatim.
- **Not verified / limitations:** (1) headless timer jitter prevents a tighter than "≈2.6 s mean, 2600 ms nominal" claim on wall-clock intervals, but the 2600/2200/55/720 constants come from the code and were confirmed by intercepting `setInterval` args and by observed cadence. (2) The mixed touch case "mouse hovered earlier, then a touch tap" (leave handler would move `active`) was not exercised. (3) Light theme (`[data-theme=light]` variable overrides exist in the source) is intentionally not specified — clone is dark-only. (4) `sci-key-line`/`sci-dropline` colors are from the compiled stylesheet (SVG children aren't in `elements.*.jsonl`), not from a computed-style read.
- **Extraction gap:** `custom-css.css` lacks `.sci-key-line`, `.sci-dropline`, `@keyframes sci-shooting-star`, `@keyframes sci-key-pulse`, `--sci-*`, `--ml-*`, `fade-in`; all are in the CSS block above (source: compiled `_next/static/chunks/013e21c4b4e5cbda.css`).
- **Hit-area overlap on phone widths** (45 px buttons, 24.8 px apart for 1665/1859/1869 at 390): later marker wins where they overlap — keep the source DOM order.
- **Blog link:** 2026's source link is `/blog/designing-medicine-one-binder-at-a-time` (same-origin, `target=_blank`); confirm with the `blog` unit whether the clone should point at `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time`.
- **Scratch:** `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-components/` (Playwright scripts `autoplay/timing/timing2/hover/click/kbd/mobile/stars/rm/mix/panel*.mjs`, `gen.py`, downloaded JS chunks). Not needed by the builder.
