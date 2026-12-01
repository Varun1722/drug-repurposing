# legibility-curve — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/legibility-curve/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/legibility-curve/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **`phone:` = min-width 390px** in the source (clone `globals.css` correct; `docs/qa/sections/README.md` + `common.md` say max-width 799px — stale). Every `phone:` class in this unit is active at all four viewports; `tablet:` overrides at ≥800.
2. **Client-side behaviour is essential** (autoplay interval, hover, select, matchMedia grid swap, IntersectionObserver gate, Escape key). Needs a `"use client"` component; reduced-motion removes `sci-animate`, stars and the clip tween.
3. **Selected-state panel is not in the extraction** (only reachable by click). I captured its structure and measurements above and wrote the verbatim copy for all 10 states to `docs/qa/assets/legibility-curve/panel-content.json` (summary, source label, href; 2026 href is site-relative `/blog/designing-medicine-one-binder-at-a-time` → map to `https://ai.bio.xyz/…`). Computed panel type (1440/390): year `Red Hat Mono 18px/24.3px` (390: `/29.7px`), color `rgb(142,220,135)`; h3 `twkEverett→font-heading 18px/24.3px`, `rgb(201,212,228)`; detail `Geist 14px/23.1px`, `rgb(147,154,166)`; summary `Geist 18px/29.7px` (390: `14px/23.1px`), `rgb(147,154,166)`; link `Red Hat Mono 11px/14.3px`, ls `1.54px`, `rgb(142,220,135)`; close button/icon `rgb(147,154,166)`. Colors/Typography agents should not expect these in `elements.*.jsonl`.
4. **Missing from `custom-css.css`** (extractor keyed off class names): `@keyframes sci-shooting-star`, `@keyframes fade-in` (`0%{opacity:0}100%{opacity:1}`; `.motion-safe\:animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}`), `.sci-key-line`, `.sci-dropline` (values given above/inline). Colors/Components should add them to the shared CSS.
5. **2026 tooltip vs caption copy differ** ("1,000 candidates → ~2 hrs · $35" vs "Prompt → drug candidate"); everything else identical between tooltip and caption.
6. `cells.json` (other agent) matches my independent regeneration exactly for the 1440 overlay and base grid (0 mismatches); it is the source of truth for cell colours. Per-column heights `k(col)`: desktop non-zero from col 54; phone non-zero from col 20 (needed to place shooting-star rows).
7. Not verified: real-device touch behaviour beyond Playwright touch emulation at 390 (tap selects; hover ignored — consistent with the source logic); behaviour with `prefers-reduced-motion` (read from source only); the exact autoplay period on a quiet main thread (source = 2600 ms, measured mean 2.66 s under load).
8. Scratch scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-layout/` (`t2/t3` autoplay timing, `t7` hover/click sweep at 1440/1024/768/390, `t8` keyboard/hover-while-selected/resume, `t9` breakpoint sweep, `t12` shooting stars).

### Typography agent
**F1 — BLOCKING for layout/components: the clone's `phone:` variant is wrong for the source.** `clone/src/app/globals.css` defines `@custom-variant phone { @media (max-width: 799px) }` (and README says the same). The **live compiled CSS** defines all 31 `phone:*` utilities as `@media (min-width: 390px)` (checked via CSSOM at 1440px: every `.phone\:*` rule sits under `(min-width: 390px)`; `tablet:` = `(min-width: 800px)`). It is a mobile-first "≥390" step that `tablet:` then overrides. Typography consequence in this unit: `h2` has `max-w-[12rem] … phone:max-w-none` — on the source the 192px cap only exists below 390px; at 1440 `max-width` is computed **`none`** and the heading is one line (209.9px wide, 24.3px tall). With the clone's max-width:799 definition, `phone:max-w-none` would NOT apply at ≥800px, the h2 would be capped at 192px and wrap to two lines (48.6px) with `text-balance`. Same variant is used by `phone:mb-4`, `phone:py-16`, `phone:min-h-[152px]` (their `tablet:` counterparts mask it ≥800px, so only the h2 cap is affected typographically). Fix either globally (`--breakpoint-phone: 24.375rem` / `@custom-variant phone (@media (min-width:390px))`) or locally for this h2 (`max-w-none max-[389px]:max-w-[12rem]`). Whoever owns globals.css / other sections should re-check anything already built with `phone:`.

**F2 — Custom text utilities missing in the clone.** `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono` (exact CSS in the tokens section) and colors `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-green` (plus `--sci-*`, `--ml-*` vars) do not exist in `clone/src/app/globals.css` (grep confirmed). Either add `@utility` definitions verbatim (keep the `var(--tw-leading,…)`/`var(--tw-tracking,…)` indirection so `leading-*`/`tracking-*` still override) or replace with literal classes. Nearest existing tokens: `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `text-bios-green` = #8edc87 — identical values, different names. Colors agent should decide the mapping; the values in this fragment are computed truth.

**F3 — Heading weight vs stand-in font.** Source `h2` is `font-light` (300) but twkEverett has only 400/700 faces, so it renders the **400** face; the `h3` in the selected panel is a true 400. Space Grotesk has a real 300, so `font-heading font-light` will render visibly thinner than the source. Recommend `font-heading font-normal` (400) on this h2 (and h3) for visual parity — builder's call, but the *measured* rendered weight is regular.

**F4 — Selected/detail panel is a whole extra state the section brief did not mention** (unit brief only describes tooltip + one-line caption). It changes the section height (panel 101px tall @1440 for 1665; 161px @1024; 157px @768; 226px @390 vs the 48px `min-h-12` idle caption), swaps the caption `ul` for `div[aria-live=polite]`, and adds text/link/close-button content documented above. Layout/components agents must cover it; its markup and classes are in the inventory + `panel-<vw>.json` in the scratchpad.

**F5 — Idle text in the jsonl dumps is a moving snapshot.** Idle mode autoplays (`is-active` moves; hover previews). The dumps caught 2020 (1440), 1859 (1440 screenshot), 1869, 1977, 2001 at different times. Widths of the caption title/tagline spans and which axis label is orange in the jsonl are therefore arbitrary — use the per-year text table and the class strings, not the jsonl for those values. Axis-year labels 2012/2020 in the 1440 dump show a mid-transition color/opacity mix.

**F6 — Tooltip copy ≠ caption copy for 2026 only**: tooltip `1,000 candidates → ~2 hrs · $35`, caption/panel tagline `Prompt → drug candidate`. Data model needs a separate `tooltip` field (or `tooltip ?? tagline`).

**F7 — Unverified**: hover color of the panel close button (`hover:text-fg` class present; scripted hover didn't show the change); tooltip flip behaviour near edges (tooltip is `right-[-6px]` anchored on the active marker in the 2020 dump; `tipRect` positions were recorded per year but flipping is the layout/components agents' call); autoplay interval/order (not my dimension — Layout/Components should measure). 800–1023px widths not sampled (only 1440/1024/768/390; `tablet:` breakpoint is 800px so 800–1023 behaves like 1024 for type).

### Colors agent
1. **Cell map is algorithmic and viewport-dependent, not year-dependent.** Desktop config (≥ 800 px, incl. 1024): 90 × 10 = 900 cells/layer, `gap-[6px]`, `rounded-[1px]`; phone config (< 800 px, incl. 768/390): 44 × 18 = 792 cells/layer, `gap-px`, `rounded-[2px]`. The switch is **JS `matchMedia('(max-width: 799.98px)')`** (SSR renders the desktop config first), so it is an actual DOM change (1,868 → 1,652 elements), not CSS hiding. Layout/Components: two-layer structure (base grid in flow + overlay grid absolutely positioned) must be reproduced. `docs/qa/assets/legibility-curve/cells.json` (written by another agent) matches my derivation exactly (levels string == mine, sprinkle indices == mine) — I did **not** overwrite it; the ASCII maps above are an independent check. It intentionally stores a rule + compact map, not 1,800 records.
2. **Hidden state the brief didn't list — the year *selection* panel** (click → panel replaces the caption; overlay clip; `is-future` markers, `opacity-25` labels). Colours for it are specified above; layout/typography are the other agents' (typography.md already documents the panel).
3. **Shooting-star flashes** (`sci-shooting-star`, 720 ms, one every 2.2 s on a random qualifying column) are JS-driven per-cell animations that a static clone will lack; the keyframes are in the CSS block and the spawn rule is in §Canvas. Not extractable from `hover.json`/`anims.json` (they were not running at capture time). Animation agent should decide whether to implement.
4. **`.sci-key-line`, `.sci-dropline`, `.sci-monitor`, `.sci-chart` are absent from `custom-css.css`** (the extractor skipped them) — the values in this file come from the compiled CSS (`013e21c4b4e5cbda.css`). `.sci-monitor`/`.sci-chart` have no rules at all (pure hooks). Any other unit whose `custom-css.css` looks incomplete for SVG-child classes should be re-checked the same way.
5. **Conflict to resolve with `docs/RECON.md` / README:** README says `phone:` = `max-width: 799px` (and `clone/src/app/globals.css` defines it so), but the typography agent found the live `phone:*` utilities compile to `min-width: 390px`. For *colours* this is irrelevant (no `phone:`-prefixed colour utility here); the only breakpoint-dependent colour behaviour (grid config) is JS `< 800`.
6. **Token gaps for Phase 4:** add `--sci-border #c9d4e41a` (no exact `bios-border-*` match; 0.10 alpha vs 0.078/0.122), the orange pair `#ff6b00` / `#ff8a3d` (nothing in the palette is close — `bios-amber #f59e0b` is a different hue, don't substitute), the 4 cell-level colours, the curve/dropline rgba's and the star keyframe colours. Everything else maps to existing `bios-*` tokens (`bios-panel` = tooltip/empty-cell `#1a1c20` exactly; `bios-green` = `#8edc87` exactly; `bios-fg`/`bios-muted` exact).
7. **Close-button focus outline:** the source shows the UA `outline: auto` in `#c9d4e4` (from a global `outline-color`), whereas the clone's `@layer base { * { @apply … outline-ring/50 } }` would tint it `bios-green` @50 %. Cosmetic; add `outline-[#c9d4e4]` on that button (or a local override) if pixel parity for keyboard focus matters.
8. **Verified vs. unverified.** Verified by probe: every hex/rgba above (computed or compiled-CSS target), cell maps at 6 widths, clip values for 1665/1859/2026/deselect, hover/selected/future dot + label + tooltip + caption colours, close-button hover, focus rings, autoplay is 2 600 ms in code. `[UNVERIFIED]`: exact interpolated colour of a cell at an arbitrary instant mid-star (only keyframes are known; interpolation is the browser's default in sRGB for `background-color` and `box-shadow`); pixel-level appearance of the 0.3-opacity future dot's glow-less state beyond the CSS rule (rule is exact). No touch-device (real pointer-type) run was done — mouse-only gating was read from source, confirmed only by the absence of tooltips at 390/768 emulation (`display:none`).
9. **Idle snapshots in `elements.*.jsonl` are moving**: marker `is-active`, label orange, caption text, tooltip presence and 1–5 cells' colours (star flashes: e.g. cell `r0.0.1.0.1.<i>` at row 9 col 76 read `rgb(234,255,242)`) differ per capture. Use the state tables above, not the dumps, for those.

### Spacing agent
1. **`phone:` variant conflict (blocking for a verbatim port).** README and `clone/src/app/globals.css` define `phone` as `@media (max-width: 799px)`. The live compiled stylesheet defines `.phone\:*` utilities under `@media (min-width: 390px)` (probe `mq.mjs`: `.phone\:mb-4`, `.phone\:min-h-[152px]`, `.phone\:py-16`, `.phone\:max-w-none`; consistent with the how-it-works note that its `phone:` value "reverts below ~400px"). Verified live at 375: padding 56/12, header mb 12, chart min-h 128, H2 wraps at 192px. Consequences here: (a) `max-w-[12rem] … phone:max-w-none` on the H2: live is `max-width: none` at all viewports ≥390, but with the clone's max-width:799 variant the H2 would be capped at 192px and wrap to 2 lines (48.6 tall vs 24.3) at >=800. (b) `phone:py-16 / phone:mb-4 / phone:min-h-[152px]` resolve identically at 390/768/1024/1440 either way (`tablet:` wins at >=800), and only differ below 390. Fix options: redefine `phone` as `@media (min-width: 390px)` (affects the already-built sections, whose four tested viewports are unaffected), or use `min-[390px]:max-w-none` here. Decision needed at merge.
2. **Grid is a different render, not CSS.** 900 cells per layer (90 × 10, `gap-[6px]`, `rounded-[1px]`) at >=800 vs 792 (44 × 18, `gap-px`, `rounded-[2px]`) at <800; boundary exactly 800px (799 vs 800 probed). Two identical layers (dim + bright/clipped). The builder needs a matchMedia-style switch, not just `hidden`/`tablet:` classes, because the cell count and the inline `grid-template-columns` change. (Colour/state maps and reveal are other agents' areas.)
3. **Section height is state-dependent.** Root heights in the unit brief (501/455/554/407) are the collapsed state. Clicking a marker swaps the one-line caption for an expanded card (`mt-8 min-h-12` wrapper grows to 101–290px depending on width and copy), so the section grows (e.g. 1440 / 1859: 554.7; 2026: 584.3). At 390 the collapsed height alternates 406.9 / 402.1 during autoplay (title + blurb wrap for 8 of 10 states). Autoplay steps ~2.5–2.9 s through the years in order and wraps 2026 → 1665. The expanded card is not in the extraction DOM; its class strings above come from a live probe (its close-button class string was truncated by the probe).
4. **Tooltip vs caption copy differ** for 2026: tooltip second line "1,000 candidates → ~2 hrs · $35", collapsed/expanded caption blurb "Prompt → drug candidate". Content agent should keep both.
5. **Extraction snapshots show different active markers per viewport** (2020 at 1440, 1869 at 1024/768, 1859 at 390; the shot PNGs show yet others), because autoplay was mid-cycle. Only the active marker has a tooltip element in the DOM (rendered between the dot and the button, which shifts the button's child index from `.1` to `.2`).
6. **Unverified:** the exact thresholds that pick the tooltip alignment (left/centre/right) and side (above/below). Only that the assignment is fixed per marker at 800/1024/1440 (left <=12.8%, centre 19.4–76.1%, right >=87.2%; below when Y% <=33, above at 47%). Hover-only preview of the tooltip was not tested. The 800–1023 `tablet:px-8` tier is measured (800/900/1023) but has no screenshot.
7. Label row and last dot are the only elements that reach the container edge; the last label overflows the inner wrapper by ~8.5–10.8px (inside section padding), keep `overflow` default on the section and wrapper.

### Components, Content & Behavior agent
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

---

# Layout

## Layout Analysis — Legibility Curve ("Biology's legibility curve", `main > *:nth-child(2)`)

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

### Interaction model (DECIDE THIS)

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

#### State machine (pseudocode; behaviour only)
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

### DOM skeleton (default state, 1440; paths from `elements.1440.jsonl`)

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

#### Marker data (source arrays; positions are formulas of `col`,`level`)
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

### Container

- **root `<section>`** `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`: `display:block`, `width:100%`, no `min/max-width`, `overflow:visible`, `position:static`, **no own background** (page bg shows through), no stacking context. Padding: 1440 → `96px 16px`; 1024 → `96px 16px`; 768 → `64px 12px`; 390 → `64px 12px`. (At 800–1023: `96px 32px`; at 799: `64px 12px`.)
- **inner wrapper** `r0.0` `mx-auto w-full max-w-[1440px]`: width = viewport − 2×padding capped at 1440 → 1408 / 992 / 744 / 366 (1920 vw → 1440, centered). No further horizontal padding.
- Background-layer stack inside `.sci-chart` (relative, no z-index ⇒ no stacking context of its own): base grid (static) < overlay grid (`absolute inset-0`) < curve layer (`z-10`) < marker wrappers (`z-20`, each is a stacking context) ⊃ tooltip (`z-30` *inside* its marker's context).
- `overflow` is `visible` on section, wrapper, monitor and chart on purpose: tooltips, dot glows and the 2026 x-label (overhangs the wrapper by 8.5px at 1440) must not be clipped. Only `clip-path`s clip: `.sci-timeline-reveal{clip-path:inset(0)}`, its inner div and the overlay grid (`inset(0 X% 0 0)` — this also clips star glow at the grid edge).

### Grid / Flex Config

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

### Breakpoint Behavior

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

### Z-index / Position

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

### Measured geometry (VERIFIED; x = page-x, y = root-relative)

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

### Anti-patterns to avoid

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

### Flags for merge

1. **`phone:` = min-width 390px** in the source (clone `globals.css` correct; `docs/qa/sections/README.md` + `common.md` say max-width 799px — stale). Every `phone:` class in this unit is active at all four viewports; `tablet:` overrides at ≥800.
2. **Client-side behaviour is essential** (autoplay interval, hover, select, matchMedia grid swap, IntersectionObserver gate, Escape key). Needs a `"use client"` component; reduced-motion removes `sci-animate`, stars and the clip tween.
3. **Selected-state panel is not in the extraction** (only reachable by click). I captured its structure and measurements above and wrote the verbatim copy for all 10 states to `docs/qa/assets/legibility-curve/panel-content.json` (summary, source label, href; 2026 href is site-relative `/blog/designing-medicine-one-binder-at-a-time` → map to `https://ai.bio.xyz/…`). Computed panel type (1440/390): year `Red Hat Mono 18px/24.3px` (390: `/29.7px`), color `rgb(142,220,135)`; h3 `twkEverett→font-heading 18px/24.3px`, `rgb(201,212,228)`; detail `Geist 14px/23.1px`, `rgb(147,154,166)`; summary `Geist 18px/29.7px` (390: `14px/23.1px`), `rgb(147,154,166)`; link `Red Hat Mono 11px/14.3px`, ls `1.54px`, `rgb(142,220,135)`; close button/icon `rgb(147,154,166)`. Colors/Typography agents should not expect these in `elements.*.jsonl`.
4. **Missing from `custom-css.css`** (extractor keyed off class names): `@keyframes sci-shooting-star`, `@keyframes fade-in` (`0%{opacity:0}100%{opacity:1}`; `.motion-safe\:animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}`), `.sci-key-line`, `.sci-dropline` (values given above/inline). Colors/Components should add them to the shared CSS.
5. **2026 tooltip vs caption copy differ** ("1,000 candidates → ~2 hrs · $35" vs "Prompt → drug candidate"); everything else identical between tooltip and caption.
6. `cells.json` (other agent) matches my independent regeneration exactly for the 1440 overlay and base grid (0 mismatches); it is the source of truth for cell colours. Per-column heights `k(col)`: desktop non-zero from col 54; phone non-zero from col 20 (needed to place shooting-star rows).
7. Not verified: real-device touch behaviour beyond Playwright touch emulation at 390 (tap selects; hover ignored — consistent with the source logic); behaviour with `prefers-reduced-motion` (read from source only); the exact autoplay period on a quiet main thread (source = 2600 ms, measured mean 2.66 s under load).
8. Scratch scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-layout/` (`t2/t3` autoplay timing, `t7` hover/click sweep at 1440/1024/768/390, `t8` keyboard/hover-while-selected/resume, `t9` breakpoint sweep, `t12` shooting stars).

---

# Typography

### Typography — Legibility curve

> Unit: `main > *:nth-child(2)` (`<section aria-labelledby="science-activity-title" data-animation-active="true">`), 501px tall @1440.
> Sources: `docs/qa/sections/legibility-curve/elements.{1440,1024,768,390}.jsonl` (grid cells filtered out with `grep -v aspect-square`; 68 meaningful elements per viewport), `dom.html`, `custom-css.css`, `docs/qa/styles.json`, `_fonts.json`; plus **isolated Playwright runs** against https://ai.bio.xyz/ (own headless Chromium per run, `window.innerWidth` asserted) for everything the static dump cannot show: the **selected-state detail panel**, tooltip/caption text for all 10 milestones, hover preview, CSS-OM rules behind the custom utilities, `document.fonts.check()`.
> Scratch scripts/outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/legibility-curve-typography/` (`probe1…11.mjs`, `states.json`, `panel-<vw>.json`).

#### IMPORTANT — the unit has THREE text "modes", not one

The extraction dump only captured the **idle** mode (single caption line + tooltip on the active dot). Clicking a marker (`aria-pressed="true"`) swaps the caption `<ul>` for a **detail panel** (year, title `h3`, tagline, ~200-char description, source link, close button). Its typography is specified below as "selected state" (paths prefixed `sel:`). The idle caption/tooltip also **auto-advance** (autoplay `is-active` cursor; captured at different years in each viewport dump: 2020 / 1859 / 1869 / 2001 …), so the year/title/blurb text seen in the jsonl files is arbitrary — the *styles* are what is constant. Hovering a marker previews it (caption + tooltip follow the hovered marker; `hover.json` shows no computed-style change on the button itself).

Modes:
1. **Header row** — `h2` + range label (always).
2. **Chart furniture** — axis year labels (tablet+ only) and the tooltip on the active/hovered marker (tablet+ only; in DOM but `display:none` <800px).
3. **Caption line** (idle, panel closed) **or** **detail panel** (a marker is selected).

---

#### Type Scale (exact computed values, 1440px)

All rows: `text-transform: none` unless stated, `font-style: normal`, `text-align: start`, `-webkit-font-smoothing: antialiased` (inherited from body), `font-variant-numeric/-feature-settings/-variation-settings: normal`, `text-shadow: none`.
Family shorthand: **DISPLAY** = `twkEverett` · **MONO** = `"Red Hat Mono"` · **SANS** = `Geist` (first resolved face; full stacks under "Font Families").

| # | Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | family |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `h2#science-activity-title` (`r0.0.0.0`) | Biology's legibility curve | `max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3` | 18px | 300 (renders with twkEverett 400 face — only 400/700 exist) | 24.3px (1.35) | normal | none | `rgb(201, 212, 228)` (#c9d4e4) | DISPLAY |
| 2 | range label `span` (`r0.0.0.1`) | 1665–2026 | `font-mono text-body uppercase tracking-[0.14em] text-fg-muted` | 14px | 400 | 23.1px (1.65) | 1.96px (0.14em) | **uppercase** (no visible effect on digits) | `rgb(147, 154, 166)` (#939aa6) | MONO |
| 3 | axis year labels ×10 (`r0.0.1.1.0`–`.9`) | 1665 … 2026 | `absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 text-[var(--sci-fg-muted)] opacity-60` (inactive) / `… text-[#ff8a3d]` (active, no `opacity-60`) | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | none | inactive `rgb(147, 154, 166)` @ opacity 0.6; active `rgb(255, 138, 61)` (#ff8a3d) @ opacity 1 | MONO |
| 4 | tooltip year `span` (`r0.0.1.0.<3+N>.1.0.0.0`) | 2020 | `text-[#ff8a3d]` (row parent: `flex items-baseline gap-2 font-mono text-body`) | 14px | 400 | 23.1px | normal | none | `rgb(255, 138, 61)` | MONO |
| 5 | tooltip title `span` (`…1.0.0.1`) | Structure prediction | `text-[var(--sci-fg)]` | 14px | 400 | 23.1px | normal | none | `rgb(201, 212, 228)` | MONO |
| 6 | tooltip blurb `span` (`…1.0.1`) | AlphaFold folds the proteome | `text-body text-[var(--sci-fg-muted)]` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 7 | caption year `span` (`r0.0.2.0.0.0.0`) | 2020 | `w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]` | 14px | 400 | 23.1px | normal | none | `rgb(142, 220, 135)` (#8edc87) | MONO |
| 8 | caption title `span` (`r0.0.2.0.0.0.1.0`) | Structure prediction | `transition-colors duration-150 text-[var(--ml-fg)]` (inherits `text-body-lg` from `li`) | 18px | 400 | 29.7px (1.65) | normal | none | `rgb(201, 212, 228)` | SANS |
| 9 | caption tagline `span` (`r0.0.2.0.0.0.1.1`) | AlphaFold folds the proteome | `text-body text-[var(--ml-fg-muted)]` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 10 | **sel:** panel year `span` (`sel:r0.0.2.0.0.0.0`) | 1665 | `font-mono text-body-lg text-green tablet:text-headline-3` | 18px | 400 | 24.3px (≥800: `text-headline-3`); 29.7px (<800: `text-body-lg`) | normal | none | `rgb(142, 220, 135)` | MONO |
| 11 | **sel:** panel title `h3` (`sel:r0.0.2.0.0.0.1`) | Cells observed | `text-headline-3 text-fg` | 18px | 400 (h3 has no `font-light`; base rule `h1..h6{font-weight:inherit}`) | 24.3px | normal | none | `rgb(201, 212, 228)` | DISPLAY |
| 12 | **sel:** panel tagline `p` (`sel:r0.0.2.0.0.1`) | Hooke names the living unit | `mt-2 text-body text-fg-muted` | 14px | 400 | 23.1px | normal | none | `rgb(147, 154, 166)` | SANS |
| 13 | **sel:** panel description `p` (`sel:r0.0.2.0.1.0`) | Looking at cork through an early microscope… | `text-body text-fg-secondary tablet:text-body-lg` | 18px (≥800) / 14px (<800) | 400 | 29.7px (≥800) / 23.1px (<800) | normal | none | `rgb(147, 154, 166)` | SANS |
| 14 | **sel:** panel source link `a` (`sel:r0.0.2.0.1.1`) | Hooke, Micrographia (1665) | `mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6` | 11px | 400 | 14.3px | 1.54px | none | `rgb(142, 220, 135)`; hover → `opacity: 0.7` (measured) | MONO |

Non-text-owning wrappers that set inherited type (needed so children resolve right):
- caption `li` (`r0.0.2.0.0.0`): `flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100` → 18px / 29.7px (children #8 inherits this; #7 and #9 override with `text-body`).
- tooltip row (`…1.0.0`): `flex items-baseline gap-2 font-mono text-body` → 14px / 23.1px MONO (children #4/#5 inherit; #6's parent box is `flex … flex-col gap-1` with no font set, #6 sets its own `text-body`, and inherits SANS from body).
- panel close button (`sel:r0.0.2.0.2`) and the tooltip's arrow `span` own **no text**.

Mapping of the tokens behind the colors (from `styles.json` `css_custom_properties`, all resolved values verified by computed style):

| token / utility | resolves to |
|---|---|
| `text-fg` → `--text-primary` | `#c9d4e4` = `rgb(201, 212, 228)` |
| `text-fg-muted` → `--text-muted` | `#939aa6` = `rgb(147, 154, 166)` |
| `text-fg-secondary` → `--text-secondary` | `#939aa6` = `rgb(147, 154, 166)` |
| `text-green` → `--green` (`--sci-green`, `--ml-accent`) | `#8edc87` = `rgb(142, 220, 135)` |
| `--sci-fg` / `--ml-fg` | `#c9d4e4` |
| `--sci-fg-muted` / `--ml-fg-muted` / `--ml-fg-secondary` | `#939aa6` |
| `text-[#ff8a3d]` (literal utility, not a token) | `rgb(255, 138, 61)` |

---

#### Font Families

Resolved via `getComputedStyle().fontFamily` and confirmed with `document.fonts.check()` (all `true`) + `[...document.fonts]` loaded list (`Geist 100 900`, `Red Hat Mono 300 700`, `twkEverett 400`; `twkEverett 700` not loaded — unused here).

| Text | Family | How it is selected |
|---|---|---|
| `h2` "Biology's legibility curve" (#1) and selected-panel `h3` (#11) | **twkEverett** (→ project `font-heading` = Space Grotesk stand-in) | No family class on the element. Source **unlayered** rule `h1, h2, h3 { font-family: var(--font-display); }` applies. In the clone add `font-heading` explicitly to both. |
| Range label (#2), axis years (#3), tooltip year + title (#4, #5), caption year (#7), panel year (#10), panel source link (#14) | **Red Hat Mono** (`font-mono`) | `.font-mono { font-family: var(--bios-font-mono) }` |
| Tooltip blurb (#6), caption title + tagline (#8, #9), panel tagline + description (#12, #13) | **Geist** (`font-sans`, inherited from `body { font-family: var(--font-sans) }`) | no class needed |

Full computed stacks (copy exactly if the builder defines them literally):
- DISPLAY: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (`--bios-font-display` / `--font-display`; note the source stack literally repeats the Geist tail).
- MONO: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`
- SANS: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`
- Fallback faces (metric-matched, `@font-face`): `"twkEverett Fallback"` = `local("Arial")`, ascent-override 91.9%, descent-override 19.2%, line-gap-override 0%, size-adjust 109.91%. `"Red Hat Mono Fallback"` = `local("Arial")`, ascent 75.64%, descent 22.66%, line-gap 0%, size-adjust 134.59%. (`next/font` generates the Geist/Red Hat Mono ones in the clone.)
- twkEverett ships only weights **400 and 700**. `font-light` (300) on the `h2` therefore renders the **400** face on the source; Space Grotesk has a real 300 weight and will look lighter (see flags).
- **No** `font-variant-numeric` (no `tabular-nums`), `font-feature-settings`, `font-variation-settings` anywhere in the unit — all `normal` (checked on every text element, incl. year labels). `text-rendering: auto`, `font-kerning: auto`, `text-indent: 0`, `text-decoration: none`, `word-break: normal`.
- `html { font-size: 16px }` (so `0.6875rem` = 11px, `0.875rem` = 14px, `1.125rem` = 18px). `body` has `-webkit-font-smoothing: antialiased`.

---

#### CSS Variables / tokens

Custom text utilities used by this unit (defined by the source stylesheet in `@layer utilities`, read from the CSSOM — **not** in `custom-css.css`, and **not present in `clone/src/app/globals.css`** today; add them, see flags):

| utility | CSS (verbatim from source CSSOM) | resolved @16px root |
|---|---|---|
| `text-headline-3` | `font-size: 1.125rem; line-height: var(--tw-leading,1.35);` | 18px / 24.3px, letter-spacing normal |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-body-lg` | `font-size: 1.125rem; line-height: var(--tw-leading,1.65);` | 18px / 29.7px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |
| `tracking-[0.14em]` (on range label) | `--tw-tracking:.14em; letter-spacing:.14em` | 1.96px at 14px |
| `font-light` | `font-weight: var(--font-weight-light)` | 300 |
| `text-balance` | `text-wrap: balance` | on the h2 only (single line, no visible effect) |
| `tablet:text-headline-3` | same as `text-headline-3` @ `(min-width:800px)` | no-op on the h2 (already 18px) |

(For reference only, same file: `text-headline-1` = 1.875rem / 1.1 / -.02em — unused in this unit.)

Custom-property tokens read by this unit's text: `--sci-fg`, `--sci-fg-muted`, `--sci-panel` (tooltip bg), `--sci-border` (`#c9d4e41a`), `--sci-green`, `--ml-fg`, `--ml-fg-muted`, `--ml-fg-secondary`, `--ml-accent`, `--text-primary`, `--text-secondary`, `--text-muted`, `--green`, `--bios-font-{sans,mono,display}`. No `--bios-font-serif` value (empty).

`custom-css.css` (`sci-key-*`, `sci-timeline-reveal`, …) contains **no typography** — it styles the dot, pulse, hit-area focus ring and clip-path reveal only. Nothing in it sets font/size/color of text.

---

#### Responsive Type Changes

Measured from `elements.<vw>.jsonl` (idle mode) and from Playwright runs (selected panel, tooltip). Viewports 1440 / 1024 / 768 / 390. `tablet:` = ≥800px so 1024 is "tablet+" and 768/390 are the "<800" layout.

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| #1 h2 | 18 / 24.3 / normal, width 209.9 (one line) | same | same | same | `text-headline-3` at all widths (`tablet:text-headline-3` redundant); `phone:max-w-none` removes the 12rem cap at ≥390px — see flag F1 |
| #2 range label | 14 / 23.1 / 1.96px, uppercase | same | same | same | no responsive class |
| #3 axis year labels | 11 / 14.3 / 1.54px, shown | same, shown | **hidden** (`display:none`) | **hidden** | wrapper `relative mt-3 hidden h-5 tablet:block` |
| #4–#6 tooltip | shown (mono 14/23.1 + Geist 14/23.1) | shown, identical type | in DOM, `display:none` | `display:none` | `hidden tablet:block`; box also `max-w-[min(260px,calc(100vw-1.5rem))] whitespace-normal tablet:max-w-none tablet:whitespace-nowrap` (only ≥800 is ever visible, so effectively `nowrap`, no max) |
| #7 caption year | 14 / 23.1, width 56px (`w-14`) | same | same | same | none |
| #8 caption title | 18 / 29.7 | same | same | same | inherited `text-body-lg` |
| #9 caption tagline | 14 / 23.1 | same | same | same | `text-body` |
| caption layout | one line (`flex-wrap`); e.g. 1859: 107px title + 8px gap + tagline fits in 504px | one line | one line (504px measure) | **wraps**: tagline drops under the title when title + 8px + tagline > 294px measure (verified: 1953 → row h 52.78px = 29.69 + 23.09; 2026 → same). Year column stays 56px. | `flex flex-1 flex-wrap items-baseline gap-x-2`; the `li` is 366px wide at 390 |
| #10 sel: panel year | 18 / **24.3** | 18 / **24.3** | 18 / **29.7** | 18 / **29.7** | `text-body-lg` (<800) → `tablet:text-headline-3` (≥800) — same size, line-height changes 29.7→24.3 |
| #11 sel: panel title h3 | 18 / 24.3 | same | same | same | `text-headline-3` always |
| #12 sel: panel tagline | 14 / 23.1 | same | same | same | `text-body` |
| #13 sel: panel description | **18 / 29.7** | **18 / 29.7** | **14 / 23.1** | **14 / 23.1** | `text-body` → `tablet:text-body-lg`. Measure: 896px (`max-w-4xl`) at 1440; 552px at 1024 (grid 22rem + 1fr, `gap-x-12`); 704px at 768; 326px at 390. |
| #14 sel: panel link | 11 / 14.3 / 1.54px | same | same | same | `text-label-mono` always; only `mt-4 → tablet:mt-6` changes |

Nothing scales fluidly (no `clamp()` on type). The section's `h2`/label/body sizes never change across the 4 viewports; only *which* text elements exist/are visible (axis labels + tooltip ≥800px only) and the panel description size change.

---

#### Text Treatments

- **text-transform**: only the range label `1665–2026` is `uppercase` (visually inert on digits/en-dash). Everything else `none`.
- **Letter-spacing**: eyebrow-style wide tracking on the range label (`0.14em` = 1.96px @14px), the axis years and the source link (`text-label-mono` = 0.14em = 1.54px @11px). Body, captions, titles, tooltip are `normal`.
- **text-wrap**: `text-balance` on the h2 only. Everything else default `wrap`; tooltip is `whitespace-nowrap` at ≥800px (`nowrap` verified on the tooltip text spans: computed `white-space: nowrap`).
- **No** gradient text, `background-clip:text`, `-webkit-text-fill-color` (it equals the color on every span; not set independently), `text-shadow`, `line-clamp`, `text-overflow: ellipsis`, `text-decoration`/underline (the panel link is *not* underlined), blinking cursor, tabular numerals, small-caps.
- **Max measures** (all in px, not `ch`): caption container `max-w-xl` = 576px; panel description container `max-w-4xl` = 896px; tooltip `max-w-[min(260px,calc(100vw-1.5rem))]` then `tablet:max-w-none`; `h2` `max-w-[12rem]` (192px) only applies below 390px viewport (F1).
- **Color transitions on text**: `transition-colors duration-150` (150ms, `cubic-bezier(0.4, 0, 0.2, 1)`) on axis years (#3), caption year (#7), caption title (#8). Axis-year **opacity is not transitioned** (`0.6 ↔ 1` flips instantly while color animates 150ms). Caption `li` has `transition-opacity duration-150` with `opacity-100`. Link #14: `transition-opacity`, `hover:opacity-70` (measured 0.7). Close button: `transition-colors`, `text-fg-muted hover:bg-white/5 hover:text-fg` (hover color change `[UNVERIFIED]`: my scripted hover left color at `rgb(147, 154, 166)` after 400ms — likely a pointer-position artefact; class string is authoritative).
- **Active/selected marker text states** (cosmetic, drives which label is orange): active/hovered marker → its axis label goes `#ff8a3d` + opacity 1, all others `#939aa6` + opacity 0.6. Idle extraction snapshots caught 2012/2020 labels mid-transition (orange @ 0.6) — ignore those.
- **Animation of panel text**: panel wrapper carries `motion-safe:animate-fade-in` (keyframes not extracted — components/animation agent).
- Non-ASCII glyphs in copy (verified code points): `–` U+2013 in "1665–2026"; `“` U+201C / `”` U+201D in 1665 and 1869 descriptions; `→` U+2192 in 2026 tagline and tooltip blurb; `·` U+00B7 in 2026 tooltip blurb; `~` is ASCII U+007E; every apostrophe is ASCII `'` U+0027 (including "Biology's").

---

#### Verbatim text inventory

DOM order. `N` = marker index 0–9 (years 1665, 1859, 1869, 1953, 1977, 2001, 2012, 2020, 2024, 2026); marker wrapper = `r0.0.1.0.<3+N>`.

**Header (always)**
| path | string |
|---|---|
| `r0.0.0.0` h2 `#science-activity-title` (section `aria-labelledby`) | `Biology's legibility curve` |
| `r0.0.0.1` span | `1665–2026` |

**Chart furniture**
- SVG `r0.0.1.0.2.0.0` and both cell grids: `aria-hidden="true"`, no text (SVG has no `<title>`/`<text>`).
- Marker buttons `r0.0.1.0.<3+N>.<last>` (`type="button"`, `data-milestone`, `aria-pressed`). **`aria-label` (idle / not selected)** — verbatim:
  - `1665: Cells observed. Activate to travel to this moment.`
  - `1859: Natural selection. Activate to travel to this moment.`
  - `1869: DNA isolated. Activate to travel to this moment.`
  - `1953: Double helix. Activate to travel to this moment.`
  - `1977: DNA sequencing. Activate to travel to this moment.`
  - `2001: Human genome. Activate to travel to this moment.`
  - `2012: CRISPR editing. Activate to travel to this moment.`
  - `2020: Structure prediction. Activate to travel to this moment.`
  - `2024: Generative design. Activate to travel to this moment.`
  - `2026: Programmable biology. Activate to travel to this moment.`
  - **`aria-label` when that marker is selected (`aria-pressed="true"`)**: `<year>: <title>. Showing this moment; activate to return to present.` (measured for all 10, e.g. `1665: Cells observed. Showing this moment; activate to return to present.`)
- Axis labels `r0.0.1.1.0`–`.9` (wrapper `aria-hidden="true"`): `1665`, `1859`, `1869`, `1953`, `1977`, `2001`, `2012`, `2020`, `2024`, `2026`.

**Tooltip** (rendered inside marker wrapper for the active/hovered/selected marker only; `<span>` year · title, then blurb). Tooltip blurb equals the caption/panel *tagline* for every year **except 2026**:
| N | year | title | tooltip blurb |
|---|---|---|---|
| 0 | 1665 | Cells observed | Hooke names the living unit |
| 1 | 1859 | Natural selection | Darwin frames descent with modification |
| 2 | 1869 | DNA isolated | Miescher extracts nuclein |
| 3 | 1953 | Double helix | Watson & Crick resolve the structure |
| 4 | 1977 | DNA sequencing | Sanger learns to read the code |
| 5 | 2001 | Human genome | 3B base pairs, first draft |
| 6 | 2012 | CRISPR editing | Programmable molecular scissors |
| 7 | 2020 | Structure prediction | AlphaFold folds the proteome |
| 8 | 2024 | Generative design | Models write novel proteins |
| 9 | 2026 | Programmable biology | `1,000 candidates → ~2 hrs · $35`  ← **differs from caption/panel tagline** |

**Caption line (idle, panel closed)** `r0.0.2.0.0.0` (`ul > li`): year `span` · title `span` · tagline `span`. Text = year, title, and **tagline** from the table below (2026 tagline is `Prompt → drug candidate`, not the tooltip text; verified on hover and after Close).

**Selected-state detail panel** (`div[aria-live="polite"]` = `sel:r0.0.2.0`) — per milestone (read after clicking each marker):

| year (span) | title (h3) | tagline (p.mt-2) | description (p) | link text | link `href` |
|---|---|---|---|---|---|
| 1665 | Cells observed | Hooke names the living unit | Looking at cork through an early microscope, Robert Hooke saw a lattice of tiny chambers and called them “cells.” His Micrographia made the microscope an instrument of biology and gave life its basic unit. | Hooke, Micrographia (1665) | `https://www.gutenberg.org/ebooks/15491` |
| 1859 | Natural selection | Darwin frames descent with modification | Darwin's On the Origin of Species argued that species change across generations through natural selection: descent with modification, connecting every living thing to a common past. | Darwin, On the Origin of Species (1859) | `https://www.gutenberg.org/ebooks/1228` |
| 1869 | DNA isolated | Miescher extracts nuclein | Friedrich Miescher isolated a phosphorus-rich substance from cell nuclei and called it “nuclein,” the molecule we now call DNA. Its role in heredity took another 75 years to uncover. | Dahm, Developmental Biology (2005) | `https://pubmed.ncbi.nlm.nih.gov/15689351/` |
| 1953 | Double helix | Watson & Crick resolve the structure | Building on Rosalind Franklin's X-ray diffraction, Watson and Crick resolved DNA's double-helix structure, its two complementary strands showing how genetic information is stored and copied. | Watson & Crick, Nature (1953) | `https://www.nature.com/articles/171737a0` |
| 1977 | DNA sequencing | Sanger learns to read the code | Frederick Sanger's chain-termination method made it possible to read the exact order of bases in DNA, the foundation of every genome project since. | Sanger et al., PNAS (1977) | `https://www.pnas.org/doi/10.1073/pnas.74.12.5463` |
| 2001 | Human genome | 3B base pairs, first draft | The Human Genome Project and Celera published the first drafts of the ~3 billion base pairs of human DNA, making our species' code a shared, public resource. | Human Genome Sequencing Consortium, Nature (2001) | `https://www.nature.com/articles/35057062` |
| 2012 | CRISPR editing | Programmable molecular scissors | Doudna and Charpentier showed CRISPR-Cas9 could be programmed to cut DNA at a chosen sequence. Editing the genome became as simple as specifying a target, a Nobel-winning tool that reshaped biology. | Jinek et al., Science (2012) | `https://www.science.org/doi/10.1126/science.1225829` |
| 2020 | Structure prediction | AlphaFold folds the proteome | At CASP14, DeepMind's AlphaFold predicted protein structures from sequence with near-experimental accuracy, cracking a 50-year challenge. Structure, and so function, could now be inferred computationally at scale. | Jumper et al., Nature (2021) | `https://www.nature.com/articles/s41586-021-03819-2` |
| 2024 | Generative design | Models write novel proteins | Generative models began designing proteins that don't exist in nature: new binders, enzymes, and scaffolds written from a functional spec. The 2024 Nobel Prize in Chemistry recognized computational protein design. | Nobel Prize in Chemistry (2024) | `https://www.nobelprize.org/prizes/chemistry/2024/summary/` |
| 2026 | Programmable biology | Prompt → drug candidate | BIOS turns one prompt into a literature search, a binder design, and a plan to build it, compressing the path from question to drug candidate. A full run screens 1,000 candidates in about 2 hours for $35; a focused 100-candidate run takes 35 minutes and $8. | Designing Medicine, One Binder at a Time | `/blog/designing-medicine-one-binder-at-a-time` (internal; also `target="_blank"`) |

Panel structure (all 10): `div.grid` > [ left `div` > (`div.flex.flex-wrap.items-baseline.gap-x-3.gap-y-1` > year `span` + `h3`) + `p.mt-2`; right `div.max-w-4xl` > `p` + `a`; close `button` ]. Every link has `target="_blank" rel="noreferrer noopener"` (verified for 1665, 2024, 2026); the 10×10 arrow `svg` inside the link is `aria-hidden="true"` (path `M4 12L12 4M12 4H6M12 4V10`, `stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`, `viewBox="0 0 16 16"`, gap `gap-1.5` = 6px after the text). Close button: `aria-label="Close moment"`, `type="button"`, contains a 14×14 `svg` `aria-hidden="true"` (an ×).

No `sr-only` text, no `title=` attributes, no `alt` attributes exist in this unit. No other visible or hidden strings.

---

### Flags for merge

**F1 — BLOCKING for layout/components: the clone's `phone:` variant is wrong for the source.** `clone/src/app/globals.css` defines `@custom-variant phone { @media (max-width: 799px) }` (and README says the same). The **live compiled CSS** defines all 31 `phone:*` utilities as `@media (min-width: 390px)` (checked via CSSOM at 1440px: every `.phone\:*` rule sits under `(min-width: 390px)`; `tablet:` = `(min-width: 800px)`). It is a mobile-first "≥390" step that `tablet:` then overrides. Typography consequence in this unit: `h2` has `max-w-[12rem] … phone:max-w-none` — on the source the 192px cap only exists below 390px; at 1440 `max-width` is computed **`none`** and the heading is one line (209.9px wide, 24.3px tall). With the clone's max-width:799 definition, `phone:max-w-none` would NOT apply at ≥800px, the h2 would be capped at 192px and wrap to two lines (48.6px) with `text-balance`. Same variant is used by `phone:mb-4`, `phone:py-16`, `phone:min-h-[152px]` (their `tablet:` counterparts mask it ≥800px, so only the h2 cap is affected typographically). Fix either globally (`--breakpoint-phone: 24.375rem` / `@custom-variant phone (@media (min-width:390px))`) or locally for this h2 (`max-w-none max-[389px]:max-w-[12rem]`). Whoever owns globals.css / other sections should re-check anything already built with `phone:`.

**F2 — Custom text utilities missing in the clone.** `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono` (exact CSS in the tokens section) and colors `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-green` (plus `--sci-*`, `--ml-*` vars) do not exist in `clone/src/app/globals.css` (grep confirmed). Either add `@utility` definitions verbatim (keep the `var(--tw-leading,…)`/`var(--tw-tracking,…)` indirection so `leading-*`/`tracking-*` still override) or replace with literal classes. Nearest existing tokens: `text-bios-fg` = #c9d4e4, `text-bios-muted` = #939aa6, `text-bios-green` = #8edc87 — identical values, different names. Colors agent should decide the mapping; the values in this fragment are computed truth.

**F3 — Heading weight vs stand-in font.** Source `h2` is `font-light` (300) but twkEverett has only 400/700 faces, so it renders the **400** face; the `h3` in the selected panel is a true 400. Space Grotesk has a real 300, so `font-heading font-light` will render visibly thinner than the source. Recommend `font-heading font-normal` (400) on this h2 (and h3) for visual parity — builder's call, but the *measured* rendered weight is regular.

**F4 — Selected/detail panel is a whole extra state the section brief did not mention** (unit brief only describes tooltip + one-line caption). It changes the section height (panel 101px tall @1440 for 1665; 161px @1024; 157px @768; 226px @390 vs the 48px `min-h-12` idle caption), swaps the caption `ul` for `div[aria-live=polite]`, and adds text/link/close-button content documented above. Layout/components agents must cover it; its markup and classes are in the inventory + `panel-<vw>.json` in the scratchpad.

**F5 — Idle text in the jsonl dumps is a moving snapshot.** Idle mode autoplays (`is-active` moves; hover previews). The dumps caught 2020 (1440), 1859 (1440 screenshot), 1869, 1977, 2001 at different times. Widths of the caption title/tagline spans and which axis label is orange in the jsonl are therefore arbitrary — use the per-year text table and the class strings, not the jsonl for those values. Axis-year labels 2012/2020 in the 1440 dump show a mid-transition color/opacity mix.

**F6 — Tooltip copy ≠ caption copy for 2026 only**: tooltip `1,000 candidates → ~2 hrs · $35`, caption/panel tagline `Prompt → drug candidate`. Data model needs a separate `tooltip` field (or `tooltip ?? tagline`).

**F7 — Unverified**: hover color of the panel close button (`hover:text-fg` class present; scripted hover didn't show the change); tooltip flip behaviour near edges (tooltip is `right-[-6px]` anchored on the active marker in the 2020 dump; `tipRect` positions were recorded per year but flipping is the layout/components agents' call); autoplay interval/order (not my dimension — Layout/Components should measure). 800–1023px widths not sampled (only 1440/1024/768/390; `tablet:` breakpoint is 800px so 800–1023 behaves like 1024 for type).

---

# Colors

### Colors — Legibility Curve

Unit: `main > *:nth-child(2)` = `<section aria-labelledby="science-activity-title">` ("Biology's legibility curve").
Sources: `docs/qa/sections/legibility-curve/{elements.1440.jsonl (non-cell rows via `grep -v aspect-square`), dom.html, custom-css.css, anims.json, hover.json, svgs/0.svg, shot-*.png}`, `docs/qa/styles.json`, the site's compiled CSS (`/_next/static/chunks/013e21c4b4e5cbda.css`, fetched and grepped for every `.sci-*` rule), the component source in `/_next/static/chunks/*.js` (read for the cell/curve algorithm; described below in prose/pseudocode, not pasted), plus isolated-Playwright probes at 1440 / 1024 / 800 / 799 / 768 / 390 (`window.innerWidth` asserted each time; scratchpad `legibility-curve-colors/`). Where a probe read a *mid-transition* computed value (headless frames throttle transitions), the value quoted here is the class-driven **target** from the compiled CSS, cross-checked by force-finishing the transitions (`getAnimations().finish()`).

**Headline findings**
1. The 1,800 grid cells are **algorithmic, not per-year**: the colour map is a pure function of (row, col, breakpoint config). It never changes with the hovered/selected year — only a **clip-path** over the overlay layer changes (selected year hides everything to the right of that column), plus transient **shooting-star flashes** (§Canvas / cells). Fully specified + validated with 0 mismatches; a compact map is in "Cell grid" below (and `docs/qa/assets/legibility-curve/cells.json`, written by another agent, is byte-identical to my derivation).
2. Orange (`#ff6b00` / `#ff8a3d`) is used **only** for the 10 markers, their glow/ring/pulse, the curve's glow, active axis labels and the tooltip year. Everything else is the BIOS neutral set (`#c9d4e4` / `#939aa6` / `#1a1c20`) and green (`#8edc87` family) — no gradients, no images, no blend modes, no backdrop-filter anywhere in the unit.
3. Source utilities `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-green`, `ring-offset-bg` are compiled aliases for values that exist in the clone as `bios-*` tokens; the `--sci-*` / `--ml-*` custom properties and the `.sci-*` classes do **not** exist in `clone/src/app/globals.css` and must be added (§CSS Custom Properties).

---

#### Palette

`Token` column = what exists in `clone/src/app/globals.css` (`@theme` → utilities, e.g. `text-bios-fg`) or **NEW**.

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page background behind the section | `#050608` = `rgb(5, 6, 8)` (`--bg`; section itself is `rgba(0,0,0,0)`) | `bg-bios-ink` / `--background` | body; `r0` (transparent) |
| Heading text | `#c9d4e4` = `rgb(201, 212, 228)` (`text-fg` → `--text-primary`) | `text-bios-fg` (write `text-bios-fg` in the clone; do not write `text-fg`) | `r0.0.0.0` h2 |
| Range label "1665–2026" | `#939aa6` = `rgb(147, 154, 166)` (`text-fg-muted`) | `text-bios-muted` | `r0.0.0.1` |
| Empty cell (base layer) | `#1a1c20` = `rgb(26, 28, 32)` via `var(--sci-activity-empty)` (=`--bios-dark-panel`) | `bg-bios-panel` (exact match) | `r0.0.1.0.0.*` (889 @1440) |
| Cell level 1 (dimmest green) | `rgba(24, 58, 22, 0.92)` (= `#183a16eb`) | **NEW** (`--sci-cell-1`, see below; source hard-codes it in JS `style={{background:…}}`) | base-layer sprinkles + overlay `r0.0.1.0.1.*` |
| Cell level 2 | `rgba(36, 82, 34, 0.94)` (= `#245222f0`) | **NEW** (`--sci-cell-2`) | overlay |
| Cell level 3 | `rgba(72, 138, 68, 0.82)` (= `#488a44d1`) | **NEW** (`--sci-cell-3`) | overlay |
| Cell level 4 (bright / leading edge) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` / `--color-bios-green` (exact; use `bg-bios-green`) | overlay |
| Shooting-star flash peak | `#eafff2` = `rgb(234, 255, 242)` | **NEW** (keyframe literal) | transient, overlay cells |
| Shooting-star 22 % | `#8df2b2` = `rgb(141, 242, 178)` | **NEW** (keyframe literal) | transient |
| Shooting-star glow / tail | `#57e086f2` = `rgba(87, 224, 134, 0.95)` · `#57e08699` = `rgba(87, 224, 134, 0.6)` · `#57e08673` = `rgba(87, 224, 134, 0.45)` | **NEW** (keyframe literals) | transient |
| Marker dot — idle | `#ff6b00` = `rgb(255, 107, 0)` | **NEW** (`--sci-orange`) — do **not** substitute `bios-amber #f59e0b` | `r0.0.1.0.{3..12}.0` |
| Marker dot — active / selected | `#ff8a3d` = `rgb(255, 138, 61)` | **NEW** (`--sci-orange-hi`) | `is-active` / `is-selected` dots; active axis label; tooltip year (`text-[#ff8a3d]`) |
| Marker glow / ring rgba(255,107,0,α) | α = 0.18, 0.5 (idle) · 0.3, 0.72 (active) · 0.45, 0.8 (selected) · 0.6 (pulse ring border) | **NEW** | see Borders, Shadows, Effects |
| Curve stroke | `#ffebdfb3` = `rgba(255, 235, 223, 0.7)` (computed `rgba(255, 235, 223, 0.7)`) | **NEW** (`--sci-curve`) | `svg path.sci-key-line` (`r0.0.1.0.2.0.0`) |
| Curve glow | `drop-shadow(0 0 2px #ff8a3d8c)` = `rgba(255, 138, 61, 0.55)` | **NEW** | same path |
| Drop lines | `#ffffff52` = `rgba(255, 255, 255, 0.32)` | **NEW** (`--sci-dropline`) | `svg line.sci-dropline` ×10 |
| Axis label — idle | `#939aa6` @ opacity 0.6 (`text-[var(--sci-fg-muted)] opacity-60`) | `text-bios-muted opacity-60` | `r0.0.1.1.{0..9}` |
| Axis label — future (after selected year) | `#939aa6` @ opacity 0.25 (`opacity-25`) | `text-bios-muted opacity-25` | same |
| Axis label — active | `#ff8a3d`, opacity 1 (no opacity class) | **NEW** (`text-[#ff8a3d]`) | same |
| Tooltip panel bg / arrow bg | `#1a1c20` (`--sci-panel`) | `bg-bios-panel` (exact) | tooltip `r0.0.1.0.<n>.1.0` / `.1.1` |
| Tooltip / arrow border | `#c9d4e41a` = `rgba(201, 212, 228, 0.1)` (`--sci-border`) | **NEW** (`--sci-border`). Near-miss: `border-bios-border-subtle` = `#c9d4e414` (0.078) and `border-bios-border` = `#c9d4e41f` (0.122) — neither is exact | tooltip box + arrow |
| Tooltip year | `#ff8a3d` | **NEW** | tooltip |
| Tooltip title | `#c9d4e4` (`--sci-fg`) | `text-bios-fg` | tooltip |
| Tooltip detail | `#939aa6` (`--sci-fg-muted`) | `text-bios-muted` | tooltip |
| Tooltip shadow | `0 8px 24px -12px rgba(0,0,0,0.6)` | **NEW** (arbitrary value `shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)]`) | tooltip box |
| Caption year (idle one-liner) | `#8edc87` (`--ml-accent`) | `text-bios-green` | `r0.0.2.0.0.0.0` |
| Caption title | `#c9d4e4` (`--ml-fg`) | `text-bios-fg` | `r0.0.2.0.0.0.1.0` |
| Caption detail | `#939aa6` (`--ml-fg-muted`) | `text-bios-muted` | `r0.0.2.0.0.0.1.1` |
| Selected panel: year, source link (+ arrow svg stroke `currentColor`) | `#8edc87` (`text-green` → `--green`) | `text-bios-green` | `.mt-8 > div span.font-mono`, `a` |
| Selected panel: `h3` | `#c9d4e4` (`text-fg`) | `text-bios-fg` | `.mt-8 h3` |
| Selected panel: `p` (detail) / `p` (summary) | `#939aa6` (`text-fg-muted` / `text-fg-secondary` → `--text-secondary`, same value) | `text-bios-muted` | `.mt-8 p` ×2 |
| Close button icon (rest → hover) | `#939aa6` → `#c9d4e4` | `text-bios-muted hover:text-bios-fg` | `.mt-8 button[aria-label="Close moment"]` |
| Close button bg (rest → hover) | transparent → `#ffffff0d` = `rgba(255, 255, 255, 0.05)` (`hover:bg-white/5`) | `hover:bg-white/5` (stock Tailwind) | same |
| Focus ring (all buttons) | `0 0 0 2px #050608, 0 0 0 4px #fff` (`ring-2 ring-white ring-offset-2 ring-offset-bg`) | `ring-white ring-offset-bios-ink` | marker hit buttons, close button |
| Marker focus outline | `2px solid #ff8a3d`, `outline-offset: 2px` | **NEW** (`.sci-key-hit:focus-visible`) | marker hit buttons `r0.0.1.0.{3..12}.1` |

---

#### Backgrounds

**Section / wrappers:** no background on `r0`, `r0.0`, `r0.0.1` (`.sci-monitor`), `r0.0.1.0` (`.sci-chart`) — all computed `backgroundColor: rgba(0, 0, 0, 0)`, `backgroundImage: none`, no border/shadow/filter. The visible background is the body's `#050608`. No gradient, mesh, noise, image, or `url()` in this unit (nothing to add to `clone/public`).

**Stacking order, bottom → top** (all inside `.sci-chart`, `relative`):

| # | Layer | Path | Colour content |
|---|---|---|---|
| 0 | page background | body | `#050608` |
| 1 | **Layer A — base grid** (in flow, defines chart height) | `r0.0.1.0.0` (`grid w-full gap-[6px]`; 900 cells @≥800, 792 @<800) | every cell `#1a1c20`, except ≈1 % "sprinkle" cells (`b(row,col) > 0.985`) which are `rgba(24, 58, 22, 0.92)`. **Identical in every state** (never clipped). |
| 2 | **Layer B — overlay grid** (`absolute inset-0 grid`, framer-motion `clip-path`) | `r0.0.1.0.1` (same tracks/cell count) | cells `transparent`/unset except the "curve fill": 130 coloured cells @≥800 (134 @<800), colours = levels 1–4 below. Clipped by `clip-path: inset(0 X% 0 0)` (X animates, see Effects). Sits **exactly over** layer A (same rects), so an overlay cell replaces the base cell colour; overlay cells with no style show the base cell through. |
| 3 | curve + drop lines SVG | `r0.0.1.0.2` (`sci-timeline-reveal … z-10`) > `div` (clip-path, same X) > `svg` | stroke/glow, no fill (`fill: none`) |
| 4 | marker wrappers | `r0.0.1.0.{3..12}` (`absolute z-20`) | dot (bg + box-shadow), `::after` pulse ring, transparent hit `button`, tooltip (`z-30` inside the wrapper) |
| 5 | (below chart, normal flow) | `r0.0.1.1` axis labels; `r0.0.2` caption / selected panel | text only |

**Cell grid — exact default state (validated).** Rule (also the whole spec — no per-year data):

```
b(r,c)   = abs(43758.5453 * sin(12.9898*r + 78.233*c)) mod 1              # deterministic noise, identical every load
config   = window ≥ 800px ? {cols:90, rows:10, K:7.5, gap:6px, radius:1px}
                          : {cols:44, rows:18, K:6.4, gap:1px, radius:2px}   # JS matchMedia('(max-width: 799.98px)'); SSR/first paint = desktop config
w(c)     = cols==90 ? c : c/(cols-1)*89
k(c)     = round( (exp(w(c)/89*K) - 1) / (exp(K) - 1) * rows )              # column height in cells (0 → no fill)
levels   = {1:'rgba(24, 58, 22, 0.92)', 2:'rgba(36, 82, 34, 0.94)', 3:'rgba(72, 138, 68, 0.82)', 4:'#8edc87'}
LAYER A cell(r,c):  b > 0.985 ? levels[1] : 'var(--sci-activity-empty)'   # #1a1c20
LAYER B cell(r,c):  n = rows-1-r                                            # 0 = bottom row
    if n >= k(c):          b > 0.985 ? levels[1] : (no background)          # sprinkle repeated above the fill
    else: d = k(c)-1-n     # 0 = top cell of that column's fill
        d==0 → 4 ; d==1 → (b>0.55 ? 4 : 3) ; d==2 → 3 ; d==3 → (b>0.4 ? 2 : 1) ; d>=4 → (b>0.75 ? 2 : 1)
```

Cell counts @1440/1024/800 (desktop): layer A 889 empty + 11 sprinkles; layer B 770 blank, 38 × L1, 16 × L2, 33 × L3, 43 × L4 = 130 coloured. @768/390/799 (phone): layer A 784 empty + 8 sprinkles; layer B 658 blank, 56 × L1, 23 × L2, 24 × L3, 31 × L4 = 134 coloured. Verified against live computed `backgroundColor` for **all** cells of both layers at 1440, 800, 1024, 799, 768, 390 — the only differences were cells caught mid star-flash.

Layer-A sprinkle (row,col): desktop `(0,62) (1,31) (2,40) (2,71) (3,48) (3,75) (5,11) (5,17) (5,40) (7,42) (9,73)`; phone `(1,31) (2,40) (5,11) (5,17) (5,40) (7,42) (10,37) (14,9)`. Fill first appears at col 54 (desktop, height 1) / col 20 (phone). Desktop column heights `k(c)`: `0` ×54 (cols 0–53), `1` ×13 (54–66), `2` ×6 (67–72), `3` ×4 (73–76), `4` ×3 (77–79), `5` ×2, `6` ×2, `7` ×2, `8` ×2 (80–87), `9` (88), `10` (89). Full arrays (both configs) are in `cells.json` (`columnHeights`).

Layer B map, `.`=blank, `d`=L1 `rgba(24,58,22,.92)`, `m`=L2, `M`=L3, `G`=L4 `#8edc87`, `_`=no style. Row 0 = top. **Desktop 90 × 10:**
```
______________________________________________________________d__________________________G
_______________________________d________________________________________________________GM
________________________________________d______________________________d______________GGMM
________________________________________________d__________________________d________GGMMMm
__________________________________________________________________________________GGMGMMmd
___________d_____d______________________d_______________________________________GGMMMMdmdd
_____________________________________________________________________________GGGMMMMdmdddd
__________________________________________d______________________________GGGGMMGMMmmddmddm
___________________________________________________________________GGGGGGMGGGMMMdmddmmddmd
______________________________________________________GGGGGGGGGGGGGMGMGMMMMMMmddmdddddmddm
```
**Phone 44 × 18:**
```
___________________________________________G
_______________________________d___________M
________________________________________d_GM
__________________________________________Md
__________________________________________Md
___________d_____d______________________dGmd
________________________________________GMdm
________________________________________MMmm
_______________________________________GMmdd
______________________________________GMmddm
_____________________________________dGMmmdd
_____________________________________GMmdddm
____________________________________GGdddmdd
__________________________________GGGMdmdddm
_________d_______________________GMGMddddddd
______________________________GGGMMMddmmmddd
___________________________GGGGGMMmmdddddmdd
____________________GGGGGGGGMMMMMmdddmdddmdd
```
Source markup writes these as inline `style="background:#8edc87"` / `style="background:rgba(72, 138, 68, 0.82)"` etc. (React `style={{background: …}}`), base blanks as `style="background:var(--sci-activity-empty)"`. Cells have **no transition** (`transition: all` = the 0 s default) and no border/shadow of their own.

---

#### Borders, Shadows, Effects

| Element | Property | Exact value | Notes |
|---|---|---|---|
| Cells (A and B) | `border-radius` | `1px` @≥800 (`rounded-[1px]`), `2px` @<800 (`rounded-[2px]`) | no border, no shadow, no opacity change |
| Marker dot `.sci-key-dot` (`r0.0.1.0.<n>.0`), idle | `background` | `#ff6b00` | `transition: background 0.15s, box-shadow 0.15s, opacity 0.15s` all `cubic-bezier(0.4,0,0.2,1)` (`transition-[background,box-shadow,opacity] duration-150`) |
| | `box-shadow` | `rgba(255,107,0,0.18) 0 0 0 3px, rgba(255,107,0,0.5) 0 0 10px 1px` (source hex: `0 0 0 3px #ff6b002e,0 0 10px 1px #ff6b0080`) | |
| `.is-active` (hover-preview **or** autoplay pick; also tooltip shown) | `opacity` / `background` / `box-shadow` | `1` / `#ff8a3d` / `rgba(255,107,0,0.3) 0 0 0 4px, rgba(255,107,0,0.72) 0 0 16px 3px` (`#ff6b004d`, `#ff6b00b8`) | |
| `.is-selected` (clicked) | same trio | `1` / `#ff8a3d` / `rgba(255,107,0,0.45) 0 0 0 4px, rgba(255,107,0,0.8) 0 0 18px 4px` (`#ff6b0073`, `#ff6b00cc`) | pulse ring is **disabled** on selected (`:not(.is-selected)::after`) |
| `.is-future` (marker right of the selected year; `col > N`) | `opacity` / `box-shadow` | `0.3` / `none` (bg stays `#ff6b00`) | CSS order in stylesheet: `.is-future`, then `.is-active`, then `.is-selected` (same specificity ⇒ later wins). **Verified:** a hovered future marker (`is-active is-future`) renders `opacity 1`, `#ff8a3d`, active shadow. |
| Dot `::after` (pulse ring) | border / geometry / anim | `1px solid rgba(255,107,0,0.6)` (`#ff6b0099`), `border-radius: 9999px`, `position:absolute; inset:-3px` (⇒ 15 × 15 around the 9 × 9 dot), resting `opacity: 0` | `sci-key-pulse 2.4s ease-out infinite`, `animation-delay: var(--pulse-delay)` = `0.2s × index` (0.00 … 1.80 s); keyframes `0% {opacity:.7; transform:scale(.8)}` → `100% {opacity:0; transform:scale(2.3)}`. Applies to every non-selected dot (including the active one). Paused (`animation-play-state: paused`) when `[data-animation-active="false"]` (section off-screen). Only present with `.sci-animate` (i.e. not reduced-motion). |
| Dot entrance | animation | `sci-dot-in 0.45s ease backwards`, `animation-delay = 0.2 + xPercent/100 × 0.9` s → 0.25, 0.32, 0.38, 0.54, 0.65, 0.77, 0.89, 0.99, 1.04, 1.09 s | `0% {opacity:0; transform:scale(0)}` → `100% {opacity:1; transform:scale(1)}`; colour-neutral |
| Marker hit `button.sci-key-hit` | focus-visible | `outline: 2px solid #ff8a3d; outline-offset: 2px` **plus** Tailwind ring `box-shadow: 0 0 0 2px #050608, 0 0 0 4px #fff` | `rounded-full`, transparent, `inset-[-18px]` (45 × 45); hover: `hover.json` = "NO visible computed-style change" on the button itself (the hover effect is the dot/label/tooltip via React state) |
| Curve `path.sci-key-line` | `stroke` / `stroke-width` / `filter` | `rgba(255,235,223,0.7)` (`#ffebdfb3`) / `1.5` (non-scaling) / `drop-shadow(0 0 2px rgba(255,138,61,0.55))` (`#ff8a3d8c`) | `fill: none`, round joins/caps; path `d` = `M5.00 96.00 L12.78 92.50 L19.44 89.00 L37.22 79.90 L49.44 76.40 L63.89 71.50 L76.11 61.00 L87.22 47.00 L93.89 33.00 L99.44 5.00` in a `0 0 100 100` viewBox (`preserveAspectRatio="none"`, `overflow-visible`) |
| Drop lines `line.sci-dropline` ×10 | `stroke` / width / dash | `rgba(255,255,255,0.32)` (`#ffffff52`) / `1` / `2 3` (non-scaling) | from each marker's `y` down to `y2=100` |
| Reveal wipe (load) | `clip-path` animation on `.sci-timeline-reveal` | `sci-wipe 1.3s cubic-bezier(0.4,0,0.2,1) forwards`: `inset(0 100% 0 0)` → `inset(0)` | curve + drop lines only; runs once at hydration; under `.sci-animate` |
| Year-reveal clip (select) | `clip-path` on layer B **and** on the SVG's inner `div` | `inset(0 X% 0 0)`, `X = N ≥ 90 ? 0 : (1 − (N + 0.5)/90) × 100`, N = selected marker's `col` (4, 11, 17, 33, 44, 57, 68, 78, 84, 89 for 1665 … 2026; 2026 ⇒ N=90 ⇒ X=0). Verified: 1665 → `inset(0px 95% 0px 0px)`, 1859 → `87.22%`, deselect/2026 → `0%`. Tween: framer-motion `animate(value, X, {duration: 0.55, ease: [0.4,0,0.2,1]})` (duration 0 if reduced-motion) | Layer A is never clipped ⇒ right of the selected year only the empty/sprinkle base is visible. **No colour changes** — pure mask. |
| Tooltip box | `background` / `border` / `box-shadow` | `#1a1c20` / `1px solid rgba(201,212,228,0.1)` / `0 8px 24px -12px rgba(0,0,0,0.6)`; `border-radius: 5px` | `pointer-events-none`, only ≥800px (`hidden tablet:block`) |
| Tooltip arrow | `background` / border | `#1a1c20` / `rgba(201,212,228,0.1)`, 6 × 6 rotated 45°: above-marker variant borders `b`+`r`; below-marker variant (`flip`, markers with level > 0.62 = 2024, 2026) borders `l`+`t` | |
| Axis labels | `opacity` | `0.6` (idle), `0.25` (future), `1` (active/orange) | `transition-colors duration-150` (colour only; opacity flips instantly) |
| Selected panel (`.mt-8 > div[aria-live=polite]`) | entrance | `animation: 0.4s ease-out both fade-in` (`0%{opacity:0}` → `100%{opacity:1}`), only when `prefers-reduced-motion: no-preference` (`motion-safe:animate-fade-in`) | |
| Panel source link | hover | `opacity: 1 → 0.7`, `transition: opacity 0.15s cubic-bezier(0.4,0,0.2,1)` | colour unchanged |

No `mix-blend-mode`, no `backdrop-filter`, no `filter` other than the curve's `drop-shadow`, no `text-shadow`, no `opacity` on wrappers.

---

#### Interactive state colors

`hover.json` covers only one element — `button.sci-key-hit` (`r0.0.1.0.3.1`) — and reports **"NO visible computed-style change"**. The real hover language is React state (`onPointerEnter` on the hit button, mouse only; `pointerType === "mouse"`) that swaps classes on the dot, label, tooltip and caption; all transitions `150ms cubic-bezier(0.4,0,0.2,1)`. Verified by probes.

| Element | Idle | Active (hover preview / autoplay) | Selected (click) | Future (right of selected) |
|---|---|---|---|---|
| Dot bg | `#ff6b00` | `#ff8a3d` | `#ff8a3d` | `#ff6b00` |
| Dot shadow | `rgba(255,107,0,.18) 0 0 0 3px, rgba(255,107,0,.5) 0 0 10px 1px` | `rgba(255,107,0,.3) 0 0 0 4px, rgba(255,107,0,.72) 0 0 16px 3px` | `rgba(255,107,0,.45) 0 0 0 4px, rgba(255,107,0,.8) 0 0 18px 4px` | `none` |
| Dot opacity | 1 | 1 | 1 | 0.3 (but 1 if it is also hovered/active) |
| Dot pulse ring | pulsing | pulsing | none | pulsing (at dot opacity 0.3) |
| Axis label | `#939aa6` @0.6 | `#ff8a3d` @1 | `#ff8a3d` @1 (it is the active one; hovering a different marker moves orange there and leaves the selected label `#939aa6` @0.6) | `#939aa6` @0.25 |
| Tooltip | hidden | shown on the **active** marker (year `#ff8a3d`, title `#c9d4e4`, detail `#939aa6`) | shown only on the active marker (selected marker keeps `is-active` when nothing else is hovered ⇒ its tooltip stays) | — |
| Caption (one-liner `li`) | year `#8edc87`, title `#c9d4e4`, detail `#939aa6`, `li` opacity 1 (list is filtered to the single active milestone, so the "dimmed sibling" `opacity-30` branch never renders) | same | replaced by the selected panel (year `#8edc87` `text-body-lg` → `tablet:text-headline-3`, h3 `#c9d4e4`, detail `#939aa6`, summary `#939aa6`, source link `#8edc87` hover opacity 0.7, close button `#939aa6` → hover `#c9d4e4` + bg `rgba(255,255,255,0.05)`) | — |
| Layer-B clip | `inset(0 0% 0 0)` | unchanged | `inset(0 X% 0 0)` per year (table above) | — |

Additional state details, measured:
- **Autoplay** (`hovered` = idle pick): 2 600 ms `setInterval` cycling the 10 milestones in order (1665 → … → 2026 → 1665), first pick immediate on mount; paused while any marker is hovered or one is selected; on pointer-leave the last-hovered marker stays the active pick and the next tick advances to the following one; off when the section is out of view / reduced-motion. (Measured intervals in headless ranged 1.2–4.4 s because of timer throttling; the code constant is 2 600.) Colour effect: the dot/label/tooltip/caption of the *current* pick get the "active" column above, the previous pick returns to idle over 150 ms.
- **Selected click** toggles (`u(t => t === e ? null : e)`); selecting 2026 ≙ N=90 ⇒ no `is-future`, no clip; pressing Escape closes the panel.
- Selecting a year does **not** recolour any cell — only the overlay mask and the marker classes change.
- `aria-label` flips to `"<year>: <label>. Showing this moment; activate to return to present."` and `aria-pressed="true"` on the selected marker (no visual style tied to `aria-pressed`).
- **Focus**: markers → orange 2 px outline (offset 2) + `#050608`/`#fff` ring (both drawn). Close button → same Tailwind ring, and the UA `outline: auto` in `rgb(201, 212, 228)` (computed `rgb(201, 212, 228) auto 1px`).
- Touch: `onPointerEnter` ignores non-mouse pointers ⇒ on phones only autoplay + tap-select change colours; tooltip and axis labels are `display:none` below 800 px.

---

#### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie. One inline SVG (`svgs/0.svg`, `viewBox="0 0 100 100"`): 10 `line.sci-dropline` (`stroke-width="1" stroke-dasharray="2 3"`, colours come from the class: `rgba(255,255,255,0.32)`) + 1 `path.sci-key-line` (`fill="none" stroke-width="1.5"`, colour/filter from class). No gradients, no `fill` colours. Drop-line x positions (%): 5, 12.78, 19.44, 37.22, 49.44, 63.89, 76.11, 87.22, 93.89, 99.44 (y1 = 96, 92.5, 89, 79.9, 76.4, 71.5, 61, 47, 33, 5).

**Shooting-star flash** (the only per-cell animation; DOM cells, not canvas). Source keyframes (from compiled CSS; measured via `getKeyframes()` on live cells):
```
@keyframes sci-shooting-star {
  0%   { background-color: #eafff2; box-shadow: 0 0 8px #57e086f2; }   /* rgb(234,255,242); rgba(87,224,134,.95) 0 0 8px 0 */
  22%  { background-color: #8df2b2; box-shadow: 0 0 5px #57e08699; }   /* rgb(141,242,178); rgba(87,224,134,.6) 0 0 5px 0 */
  55%  { background-color: #57e08673; }                                /* rgba(87,224,134,.451) — shadow eases to none */
  /* no `to`: end frame = the cell's own background, box-shadow: none */
}
```
Applied per cell as inline `animation: sci-shooting-star 720ms ease-out <delay>ms 1 none` (ease-out per keyframe interval, fill-mode `none`), where `delay = (rows − 1 − row) × 55 ms` (bottom cell first ⇒ the flash climbs the column). Spawn rule: every 2 200 ms, up to 12 random-column tries; a column qualifies if `k(col) > 0`, `w(col) ≤ N` (i.e. inside the revealed area) and `round(w(col))` is **not** one of the 10 milestone columns; star covers rows `≥ rows − k(col)` of that column (the whole filled stack, top→bottom); removed after `(rows−1−targetRow)×55 + 720` ms. Only when motion is enabled (section in view, not reduced-motion). Each star is one column's whole fill stack (`k(col)` cells, 1–10 on desktop), and 0–2 stars overlap at any instant; end colour of each star cell equals its normal level colour (e.g. `rgb(142,220,135)` for level 4). Sampled mid-flight values seen in probes (`rgb(234,255,242)`, `rgba(87,224,134,0.45)`, `rgba(98,228,143,0.51)`, …) all interpolate these keyframes.

---

#### CSS Custom Properties

Resolved on `:root` (`getComputedStyle(document.documentElement)`); site is `<html data-theme="dark">`.

| Property | Resolved value | Defined via | Read by (this unit) | In `globals.css`? |
|---|---|---|---|---|
| `--bg` | `#050608` | `--ide-bg` | `ring-offset-bg` (focus rings) | as `--color-bios-ink` / `--background` — use `ring-offset-bios-ink` |
| `--sci-fg` | `#c9d4e4` | `--bios-color-fg` | tooltip title | not registered — equals `--color-bios-fg` |
| `--sci-fg-muted` | `#939aa6` | `--bios-color-muted` | tooltip detail, axis labels | not registered — equals `--color-bios-muted` |
| `--sci-panel` | `#1a1c20` | `--bios-dark-panel` | tooltip box + arrow bg | not registered — equals `--color-bios-panel` |
| `--sci-border` | `#c9d4e41a` | literal in the dark theme block (overrides `--bios-border-default` #c9d4e41f) | tooltip box + arrow border | **NEW** |
| `--sci-activity-empty` | `#1a1c20` | `--bios-dark-panel` | every base-layer cell (inline `background:var(--sci-activity-empty)`) | **NEW** (or inline `#1a1c20`/`bg-bios-panel`) |
| `--sci-green` | `#8edc87` | `--bios-color-green` | **not read** in this unit's markup (defined only) | not registered (= `--color-bios-green`) |
| `--sci-ch-grey` | `#939aa6` | `--bios-color-muted` | **not read** | — |
| `--ml-accent` | `#8edc87` | `--bios-color-green` | caption year | equals `--color-bios-green` |
| `--ml-fg` | `#c9d4e4` | `--bios-color-fg` | caption title | equals `--color-bios-fg` |
| `--ml-fg-muted` | `#939aa6` | `--bios-color-muted` | caption detail | equals `--color-bios-muted` |
| `--ml-fg-secondary` | `#939aa6` | `--bios-color-muted` | only the non-active list-row title (never rendered here) | — |
| `--pulse-delay` | inline per marker: `0.00s, 0.20s, … 1.80s` | inline style | dot `::after` animation-delay | n/a (inline) |
| `--text-primary` / `--text-secondary` / `--text-muted` / `--green` | `#c9d4e4` / `#939aa6` / `#939aa6` / `#8edc87` | behind `text-fg` / `text-fg-secondary` / `text-fg-muted` / `text-green` in the selected panel | selected panel text | map to `text-bios-fg` / `text-bios-muted` / `text-bios-muted` / `text-bios-green` |

Recommended additions (plain `:root` custom properties, same convention as the `--de-*` block; NOT `@theme`, because the source consumes them via arbitrary values / raw CSS):
```css
:root {
  --sci-fg: #c9d4e4;  --sci-fg-muted: #939aa6;  --sci-panel: #1a1c20;
  --sci-border: #c9d4e41a;  --sci-activity-empty: #1a1c20;
  --ml-accent: #8edc87; --ml-fg: #c9d4e4; --ml-fg-muted: #939aa6;
}
```
Custom CSS to port **verbatim** (from the compiled stylesheet; identical to `custom-css.css` plus the rules that file omitted — `.sci-key-line`, `.sci-dropline` and `@keyframes sci-shooting-star` were not in that dump):
```css
.sci-key-line { stroke: #ffebdfb3; filter: drop-shadow(0 0 2px #ff8a3d8c); }
.sci-dropline { stroke: #ffffff52; }
.sci-key-dot { background: #ff6b00; box-shadow: 0 0 0 3px #ff6b002e, 0 0 10px 1px #ff6b0080; }
.sci-key-dot.is-future   { opacity: .3; box-shadow: none; }
.sci-key-dot.is-active   { opacity: 1; background: #ff8a3d; box-shadow: 0 0 0 4px #ff6b004d, 0 0 16px 3px #ff6b00b8; }
.sci-key-dot.is-selected { opacity: 1; background: #ff8a3d; box-shadow: 0 0 0 4px #ff6b0073, 0 0 18px 4px #ff6b00cc; }
.sci-key-dot::after { content: ""; opacity: 0; border: 1px solid #ff6b0099; border-radius: 9999px; position: absolute; inset: -3px; }
.sci-key-hit:focus-visible { outline-offset: 2px; outline: 2px solid #ff8a3d; }
.sci-timeline-reveal { clip-path: inset(0); }
.sci-animate .sci-timeline-reveal { animation: 1.3s cubic-bezier(.4,0,.2,1) forwards sci-wipe; }
.sci-animate .sci-key-dot { animation: .45s backwards sci-dot-in; }
.sci-animate .sci-key-dot:not(.is-selected)::after { animation: 2.4s ease-out infinite sci-key-pulse; animation-delay: var(--pulse-delay, 0s); }
[data-animation-active=false] .sci-key-dot:not(.is-selected)::after { animation-play-state: paused; }
@keyframes sci-wipe   { 0% { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
@keyframes sci-dot-in { 0% { opacity: 0; transform: scale(0); } to { opacity: 1; transform: scale(1); } }
@keyframes sci-key-pulse { 0% { opacity: .7; transform: scale(.8); } to { opacity: 0; transform: scale(2.3); } }
@keyframes sci-shooting-star {
  0% { background-color: #eafff2; box-shadow: 0 0 8px #57e086f2; }
  22% { background-color: #8df2b2; box-shadow: 0 0 5px #57e08699; }
  55% { background-color: #57e08673; }
}
```
(`.sci-key-dot.is-*` order matters — keep `is-future` before `is-active` before `is-selected`. The dot inline `animation-delay` = `0.2 + x/100×0.9` s and `--pulse-delay` = `0.2×index` s are set per element in markup.)

The source also ships `[data-theme=light]` overrides for these classes (`.sci-key-line{stroke:#b45309eb;filter:drop-shadow(0 0 1px #ea580c66)}`, `.sci-dropline{stroke:#0a0a0a42}`, light `--sci-*`/`--ml-*` values); the live site is always `data-theme="dark"`, so **do not port them**.

---

#### Dark/light, transparency, blur

- Permanently dark: `<html data-theme="dark">`, computed `color-scheme: dark`; the compiled CSS has **zero** `prefers-color-scheme` rules (only `prefers-reduced-motion`). `[data-theme=light]` rules exist but are never activated on the homepage.
- `backdrop-filter`: none. `filter`: only the curve `drop-shadow` above. `mix-blend-mode`: none.
- Translucent layers (alpha < 1): cell levels 1–3 (`0.92`, `0.94`, `0.82` — they sit over the base cell / `#050608`, i.e. overlay cells composite over a `#1a1c20` base cell, not over the page bg); marker glow rgba orange; pulse ring `0.6→0`; curve stroke `0.7`; drop lines `0.32`; tooltip border `0.1`, tooltip shadow `0.6`; axis labels via `opacity` (`0.6`/`0.25`); close-button hover bg `0.05`; star flash colours.
- Colour-mix note: Tailwind v4 compiles `hover:bg-white/5` to `color-mix(in oklab, #fff 5%, transparent)` (computed `oklab(0.999994 … / 0.05)`) with a `#ffffff0d` fallback; stock Tailwind v4 in the clone reproduces this.

---

### Flags for merge

1. **Cell map is algorithmic and viewport-dependent, not year-dependent.** Desktop config (≥ 800 px, incl. 1024): 90 × 10 = 900 cells/layer, `gap-[6px]`, `rounded-[1px]`; phone config (< 800 px, incl. 768/390): 44 × 18 = 792 cells/layer, `gap-px`, `rounded-[2px]`. The switch is **JS `matchMedia('(max-width: 799.98px)')`** (SSR renders the desktop config first), so it is an actual DOM change (1,868 → 1,652 elements), not CSS hiding. Layout/Components: two-layer structure (base grid in flow + overlay grid absolutely positioned) must be reproduced. `docs/qa/assets/legibility-curve/cells.json` (written by another agent) matches my derivation exactly (levels string == mine, sprinkle indices == mine) — I did **not** overwrite it; the ASCII maps above are an independent check. It intentionally stores a rule + compact map, not 1,800 records.
2. **Hidden state the brief didn't list — the year *selection* panel** (click → panel replaces the caption; overlay clip; `is-future` markers, `opacity-25` labels). Colours for it are specified above; layout/typography are the other agents' (typography.md already documents the panel).
3. **Shooting-star flashes** (`sci-shooting-star`, 720 ms, one every 2.2 s on a random qualifying column) are JS-driven per-cell animations that a static clone will lack; the keyframes are in the CSS block and the spawn rule is in §Canvas. Not extractable from `hover.json`/`anims.json` (they were not running at capture time). Animation agent should decide whether to implement.
4. **`.sci-key-line`, `.sci-dropline`, `.sci-monitor`, `.sci-chart` are absent from `custom-css.css`** (the extractor skipped them) — the values in this file come from the compiled CSS (`013e21c4b4e5cbda.css`). `.sci-monitor`/`.sci-chart` have no rules at all (pure hooks). Any other unit whose `custom-css.css` looks incomplete for SVG-child classes should be re-checked the same way.
5. **Conflict to resolve with `docs/RECON.md` / README:** README says `phone:` = `max-width: 799px` (and `clone/src/app/globals.css` defines it so), but the typography agent found the live `phone:*` utilities compile to `min-width: 390px`. For *colours* this is irrelevant (no `phone:`-prefixed colour utility here); the only breakpoint-dependent colour behaviour (grid config) is JS `< 800`.
6. **Token gaps for Phase 4:** add `--sci-border #c9d4e41a` (no exact `bios-border-*` match; 0.10 alpha vs 0.078/0.122), the orange pair `#ff6b00` / `#ff8a3d` (nothing in the palette is close — `bios-amber #f59e0b` is a different hue, don't substitute), the 4 cell-level colours, the curve/dropline rgba's and the star keyframe colours. Everything else maps to existing `bios-*` tokens (`bios-panel` = tooltip/empty-cell `#1a1c20` exactly; `bios-green` = `#8edc87` exactly; `bios-fg`/`bios-muted` exact).
7. **Close-button focus outline:** the source shows the UA `outline: auto` in `#c9d4e4` (from a global `outline-color`), whereas the clone's `@layer base { * { @apply … outline-ring/50 } }` would tint it `bios-green` @50 %. Cosmetic; add `outline-[#c9d4e4]` on that button (or a local override) if pixel parity for keyboard focus matters.
8. **Verified vs. unverified.** Verified by probe: every hex/rgba above (computed or compiled-CSS target), cell maps at 6 widths, clip values for 1665/1859/2026/deselect, hover/selected/future dot + label + tooltip + caption colours, close-button hover, focus rings, autoplay is 2 600 ms in code. `[UNVERIFIED]`: exact interpolated colour of a cell at an arbitrary instant mid-star (only keyframes are known; interpolation is the browser's default in sRGB for `background-color` and `box-shadow`); pixel-level appearance of the 0.3-opacity future dot's glow-less state beyond the CSS rule (rule is exact). No touch-device (real pointer-type) run was done — mouse-only gating was read from source, confirmed only by the absence of tooltips at 390/768 emulation (`display:none`).
9. **Idle snapshots in `elements.*.jsonl` are moving**: marker `is-active`, label orange, caption text, tooltip presence and 1–5 cells' colours (star flashes: e.g. cell `r0.0.1.0.1.<i>` at row 9 col 76 read `rgb(234,255,242)`) differ per capture. Use the state tables above, not the dumps, for those.

---

# Spacing

### Spacing — legibility-curve ("Biology's legibility curve")

Sources: `docs/qa/sections/legibility-curve/elements.{1440,1024,768,390}.jsonl` (cells sliced out with `grep -v aspect-square`), `custom-css.css`, four `shot-*-r0.png`, plus isolated-Playwright probes (scratchpad `legibility-curve-spacing/`: `widths.mjs`, `tips.mjs`, `cap.mjs`, `auto.mjs`, `mq.mjs`, `wide.mjs`) for widths not in the extraction (375/799/800/900/1023/1279/1920), tooltip offsets, the click-expanded caption and the live media-query definitions. All rects: `x` = page px, `y` = px from the section top (`r0`). "Collapsed" = the default one-line caption (autoplay); "expanded" = the card that appears after a marker click.

**Read Flag 1 first**: the live `phone:` variant is `@media (min-width: 390px)`, not `max-width: 799px`. It changes how a verbatim class port behaves.

#### Section container

Root `r0` = `<section aria-labelledby="science-activity-title">`, class `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`. No margin, no border, no background of its own.

| viewport | padding-top/bottom | padding-left/right | inner width (`r0.0`) | section height (collapsed) | class that wins |
|---|---|---|---|---|---|
| 1440 | 96px | 16px | 1408px | 501.28px | `tablet:py-24`, `lg:px-4` |
| 1024 | 96px | 16px | 992px | 455.03px | `tablet:py-24`, `lg:px-4` |
| 800–1023 (probe: 800, 900, 1023) | 96px | **32px** | 736 / 836 / 959px | 426.59 / 437.69 / 451.44px | `tablet:py-24`, `tablet:px-8` (`lg:` not yet active) |
| 768 (and 799) | 64px | 12px | 744px (799: 775px) | 553.97px (799: 566.63px) | `phone:py-16`, `px-3` |
| 390 | 64px | 12px | 366px | 406.88px (402.1px when the caption is one line, see Vertical rhythm) | `phone:py-16`, `px-3` |
| 375 (live, below 390) | 56px | 12px | 351px | 400.4px | `py-14` (`phone:` inactive) |
| 1920 (probe) | 96px | 16px | **1440px, centred** (`x=240`) | 504.88px | `max-w-[1440px]` reached |

Inner wrapper `r0.0`: `mx-auto w-full max-w-[1440px]`, no padding of its own. The 1440 cap is only reached above a 1472px viewport (1440 + 2×16). Section height = pt + header + mb + monitor + mt + caption + pb (see Vertical rhythm).

#### Component spacing

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 96px 16px (1440) | 0 | – | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` |
| Inner wrapper (`r0.0`) | 0 | auto L/R | – | `mx-auto w-full max-w-[1440px]` |
| Header row (`r0.0.0`) | 0 | bottom **20px** (1440/1024) / **16px** (768/390) | row+col **16px** | `mb-3 flex items-baseline justify-between gap-4 phone:mb-4 tablet:mb-5` |
| H2 (`r0.0.0.0`) | 0 | 0 | – | `max-w-[12rem] text-balance text-headline-3 font-light text-fg phone:max-w-none tablet:text-headline-3` — computed width 209.9 x 24.3 at every viewport >=390, **max-width: none** (Flag 1) |
| Range label (`r0.0.0.1`) | 0 | 0 | – | `font-mono text-body uppercase tracking-[0.14em] text-fg-muted` — 93.25 x 23.1; sits at y+3 vs the H2 only because of `items-baseline` (row height 26.09 = 3 + 23.09) |
| Monitor (`r0.0.1`) | 0 | 0 | – | `sci-monitor w-full ` (no custom CSS for `sci-monitor` / `sci-chart` in `custom-css.css`) |
| Chart box (`r0.0.1.0`) | 0 | 0 | – | `sci-chart relative min-h-[128px] phone:min-h-[152px] tablet:min-h-0 sci-animate` |
| Dim cell layer (`r0.0.1.0.0`) | 0 | 0 | **6px** (>=800) / **1px** (<800) | `grid w-full gap-[6px]` (>=800) / `grid w-full gap-px` (<800); inline `grid-template-columns:repeat(90, minmax(0, 1fr))` (>=800); repeat(44, …) <800 (44 tracks measured) |
| Bright cell layer (`r0.0.1.0.1`) | 0 | 0 | same as above | `absolute inset-0 grid w-full gap-[6px]` / `… gap-px`; inline also `clip-path:inset(0 0.00% 0 0)` |
| Cell (`r0.0.1.0.0.N`, `r0.0.1.0.1.N`) | 0 | 0 | – | `aspect-square w-full rounded-[1px]` (>=800) / `rounded-[2px]` (<800). Square from column width (derived) |
| Curve layer (`r0.0.1.0.2`, `.2.0`, svg `.2.0.0`) | 0 | 0 | – | `sci-timeline-reveal pointer-events-none absolute inset-0 z-10` > `h-full w-full` > svg `h-full w-full overflow-visible` (viewBox 0 0 100 100, preserveAspectRatio none, so it fills the chart box exactly) |
| Marker wrapper (`r0.0.1.0.3` … `.12`) | 0 | 0 | – | `absolute z-20 -translate-x-1/2 -translate-y-1/2`, inline `left:clamp(22px, X%, calc(100% - 22px));top:Y%`. 9 x 9 (content = the dot) |
| Dot (`…N.0`) | 0 | 0 | – | `sci-key-dot block h-[9px] w-[9px] rounded-full transition-[background,box-shadow,opacity] duration-150` (+ `is-active`/`is-selected`/`is-future`). Inline `animation-delay:0.25s…1.09s;--pulse-delay:0.00s…1.80s` |
| Hit button (`…N.1`, or `.2` when a tooltip is present) | 0 | 0 | – | `sci-key-hit absolute inset-[-18px] cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — 45 x 45, centred on the dot |
| Tooltip positioner (`r0.0.1.0.10.1` in the 1440 extract) | 0 | mb/mt **10px** from the dot wrapper | – | `pointer-events-none absolute z-30 hidden tablet:block` + alignment/side classes (table below). Only rendered >=800 |
| Tooltip box | **8px 12px** (`px-3 py-2`) + 1px border | 0 | **4px** between its 2 rows | `flex max-w-[min(260px,calc(100vw-1.5rem))] flex-col gap-1 whitespace-normal rounded-[5px] border border-[color:var(--sci-border)] bg-[var(--sci-panel)] px-3 py-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.6)] tablet:max-w-none tablet:whitespace-nowrap` — always 68.2px tall (23.1 + 4 + 23.1 + 16 + 2) |
| Tooltip row 1 (`…10.1.0.0`) | 0 | 0 | **8px** (year ↔ title) | `flex items-baseline gap-2 font-mono text-body` |
| Tooltip row 2 | 0 | 0 | – | `text-body text-[var(--sci-fg-muted)]` (23.1 tall) |
| Tooltip arrow (`…10.1.1`) | 0 | 0 | – | `absolute size-1.5 rotate-45 border-[color:var(--sci-border)] bg-[var(--sci-panel)] …` = 6 x 6 (bbox 8.5); side variants in the tooltip table |
| Label row (`r0.0.1.1`) | 0 | top **12px** | – | `relative mt-3 hidden h-5 tablet:block` = 20px tall, `display:none` (0 tall, and no 12px margin) <800 |
| Year label (`r0.0.1.1.N`) | 0 | 0 | – | `absolute -translate-x-1/2 font-mono text-label-mono transition-colors duration-150 text-[var(--sci-fg-muted)] opacity-60` (selected: `text-[#ff8a3d]`, no opacity); inline `left:X%` (**no clamp**). 32.56 x 14.3, top-aligned in the 20px row |
| Caption wrapper (`r0.0.2`) | 0 | top **32px** | – | `mt-8 min-h-12` (min 48px) |
| Collapsed caption block (`r0.0.2.0`) | 0 | 0 | – | `max-w-xl` = 576px cap |
| Collapsed list (`r0.0.2.0.0`) | 0 | 0 | **8px** column | `flex flex-col gap-2 ` |
| Collapsed item (`r0.0.2.0.0.0`) | 0 | 0 | **16px** (year ↔ text) | `flex cursor-default items-baseline gap-4 text-body-lg transition-opacity duration-150 opacity-100` — 29.69 tall on one line |
| Collapsed year (`…0.0`) | 0 | 0 | – | `w-14 shrink-0 font-mono text-body transition-colors duration-150 text-[var(--ml-accent)]` — fixed **56px** wide, 23.1 tall, y+5 vs the row (baseline) |
| Collapsed title+blurb wrapper (`…0.1`) | 0 | 0 | col **8px**, row **0** | `flex flex-1 flex-wrap items-baseline gap-x-2` — wraps with no row gap |
| Collapsed title / blurb | 0 | 0 | – | title `transition-colors duration-150 text-[var(--ml-fg)]` (29.69 tall); blurb `text-body text-[var(--ml-fg-muted)]` (23.1 tall, y+5) |
| Expanded card (live probe; not in the extraction) | right **40px** | 0 | col **24px** (<800) / **48px** (>=800), row **16px** | `relative grid gap-x-6 gap-y-4 pr-10 motion-safe:animate-fade-in tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12` |
| Expanded left col | 0 | 0 | – | plain `div` (352px wide >=800) > `div.flex flex-wrap items-baseline gap-x-3 gap-y-1` (year ↔ title **12px**, rows 4px) + `p.mt-2 text-body text-fg-muted` (**8px** below the row) |
| Expanded year / title | 0 | 0 | – | year `font-mono text-body-lg text-green tablet:text-headline-3` (43.2 wide); title `h3.text-headline-3 text-fg` |
| Expanded right col | 0 | 0 | – | `max-w-4xl` (896px cap) > `p.text-body text-fg-secondary tablet:text-body-lg` + link |
| Expanded source link | 0 | top **24px** (>=800) / **16px** (<800) | **6px** (text ↔ 10 x 10 icon) | `mt-4 inline-flex items-center gap-1.5 font-mono text-label-mono text-green transition-opacity hover:opacity-70 tablet:mt-6` |
| Expanded close button | 0 | 0 | – | `absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-white/5 hover:text-fg focus-vi…` (class truncated in probe; add the same `focus-visible` set as the markers) — 44 x 44, icon svg 14 x 14 at (15,15) inside it |

**Marker positions (inline style, identical at every viewport — verified against 1440/1024/768/390 rects):**

| # | year | wrapper path | X% (`left`) | Y% (`top`) | dot rect @1440 (x, y-in-root) | tooltip alignment (>=800) |
|---|---|---|---|---|---|---|
| 1 | 1665 | `r0.0.1.0.3` | 5% | 96% | 81.9, 282.7 | left: `left-[-6px]`, above (`bottom-full mb-2.5`) |
| 2 | 1859 | `.4` | 12.777777777777777% | 92.5% | 191.4, 277.4 | left, above |
| 3 | 1869 | `.5` | 19.444444444444446% | 89% | 285.3, 272.1 | centre: `left-1/2 -translate-x-1/2`, above |
| 4 | 1953 | `.6` | 37.22222222222222% | 79.89999999999999% | 535.6, 258.4 | centre, above |
| 5 | 1977 | `.7` | 49.44444444444444% | 76.4% | 707.7, 253.1 | centre, above |
| 6 | 2001 | `.8` | 63.888888888888886% | 71.5% | 911.0, 245.7 | centre, above |
| 7 | 2012 | `.9` | 76.11111111111111% | 61% | 1083.1, 229.8 | centre, above |
| 8 | 2020 | `.10` | 87.22222222222223% | 47% | 1239.6, 208.6 | right: `right-[-6px]`, above |
| 9 | 2024 | `.11` | 93.88888888888889% | 33% | 1333.5, 187.5 | right, **below** (`top-full mt-2.5`) |
| 10 | 2026 | `.12` | 99.44444444444444% (clamped to `calc(100% - 22px)`) | 4.999999999999994% | 1397.5, 145.1 | right, **below** |

The `left` clamp `clamp(22px, X%, calc(100% - 22px))` matters only at the ends: marker 1 at 390 (5% = 18.3px → 22px) and marker 10 at every viewport (99.44% → 100% − 22px). Y% is a percentage of the chart box height, which is derived (see Sizes).

**Tooltip offsets (verified for all 10 markers at 1440, 1024 and 800; same classes at each):**

| variant | tooltip classes | measured offset from the 9px wrapper | arrow classes |
|---|---|---|---|
| left / above | `left-[-6px] bottom-full mb-2.5` | tooltip left = wrapper left − 6; tooltip bottom = wrapper top − 10 | `left-[7px] top-full -translate-y-[4px] border-b border-r` |
| centre / above | `left-1/2 -translate-x-1/2 bottom-full mb-2.5` | centred on the wrapper; bottom = wrapper top − 10 | `left-1/2 -translate-x-1/2 top-full -translate-y-[4px] border-b border-r` |
| right / above | `right-[-6px] bottom-full mb-2.5` | tooltip right = wrapper right + 6 | `right-[7px] top-full -translate-y-[4px] border-b border-r` |
| right / below | `right-[-6px] top-full mt-2.5` | tooltip top = wrapper bottom + 10 | `right-[7px] bottom-full translate-y-[4px] border-l border-t` |

Tooltip widths (nowrap, content-driven, height always 68.2): 1665 203.4 · 1859 287.3 · 1869 190.3 · 1953 259.6 · 1977 223.1 · 2001 180.1 · 2012 242.6 · 2020 235.6 · 2024 210.4 · 2026 235.6. The side/alignment split is per marker (position-based), not measured against available room: the same marker keeps the same variant at 800, 1024 and 1440.

#### Vertical rhythm

**1440, collapsed (default), y from the section top:**

1. 0 → 96: section padding-top (`tablet:py-24`)
2. 96 → 122.1: header row 26.09 (H2 96 → 120.3; range label 99 → 122.1)
3. 122.1 → 142.1: **20px** = header `tablet:mb-5` (margin)
4. 142.1 → 293.3: chart box 151.19 = 10 rows × 9.72 + 9 × 6 (grid gap). Height is derived from the cells
5. 293.3 → 305.3: **12px** = label row `mt-3` (margin)
6. 305.3 → 325.3: label row `h-5` 20px (label text 305.3 → 319.6, then 5.7px empty). Monitor (`r0.0.1`) is 142.1 → 325.3 = 183.19
7. 325.3 → 357.3: **32px** = caption wrapper `mt-8` (margin)
8. 357.3 → 405.3: caption wrapper `min-h-12` = 48px (the list item itself is 29.69: 357.3 → 387.0, so 18.3px of min-height slack below it)
9. 405.3 → 501.3: section padding-bottom 96

Check: 96 + 26.09 + 20 + 183.19 + 32 + 48 + 96 = 501.28.

**All viewports (collapsed) — same order, different numbers:**

| block | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| padding-top | 96 | 96 | 64 | 64 |
| header row | 26.09 | 26.09 | 26.09 | 26.09 |
| header mb | 20 | 20 | 16 | 16 |
| chart box | 151.19 | 104.94 | 303.88 | 152.00 (min-h; grid content is 149.19) |
| label row incl. its 12px mt | 32 | 32 | 0 (`display:none`) | 0 |
| caption mt | 32 | 32 | 32 | 32 |
| caption height | 48 | 48 | 48 | 52.78 (wrapped) or 48 |
| padding-bottom | 96 | 96 | 64 | 64 |
| **section** | 501.28 | 455.03 | 553.97 | 406.88 / 402.09 |

The 390 caption is 52.78 (title line 29.69 + blurb line 23.09, wrap row-gap 0) for 1665, 1859, 1953, 1977, 2012, 2020, 2024, 2026, and 48 (min-h) for 1869 and 2001 (`auto.mjs`, 60 s sample). So the 390 section height flips between 406.9 and 402.1 as autoplay cycles. At 1440 every state is 48 / 501.3. Autoplay advances roughly every 2.5–2.9 s through the 10 years in order.

**Expanded (after a marker click) — the section grows.** Caption wrapper height at 1440: 101.4 for 1665, 1859, 1869, 1953, 1977, 2001, 2012, 2024; **131.1** for 2020 and 2026. (1859: section 554.66; 2026: section 584.34.) The card is `pr-10` + 2-col grid (352 + 48 + up to 896). Measured wrapper heights by width:

| marker | 1440 | 1024 | 800 | 768 | 390 |
|---|---|---|---|---|---|
| 1665 | 101.4 | 160.8 | 220.1 | – | – |
| 1859 | 101.4 | 131.1 | 230.7 | 157.0 | 213.8 |
| 1869 | 101.4 | 131.1 | 220.1 | – | – |
| 1953 | 101.4 | 131.1 | 220.1 | – | – |
| 1977 | 101.4 | 131.1 | 190.4 | – | – |
| 2001 | 101.4 | 131.1 | 201.0 | – | – |
| 2012 | 101.4 | 160.8 | 249.8 | – | – |
| 2020 | 131.1 | 160.8 | 249.8 | – | – |
| 2024 | 101.4 | 160.8 | 249.8 | – | – |
| 2026 | 131.1 | 160.8 | 290.1 | 180.1 | 259.9 |

Heights are text-wrap-derived (do not hardcode). Expanded internals at 1440 (1859, y in the caption): left col 25.3 (title row) + 8 (`mt-2`) + 23.1 (subtitle) = 56.4; right col p 59.4 (2 lines × 29.7) + 24 (link `tablet:mt-6`) + link line box. <800: single column — left block 60.8 (title row 29.7 + 8 + 23.1), `gap-y-4` 16, right block starts at y 76.8, link `mt-4` (16px), right `p` is `text-body` 14/23.1.

#### Spacing scale detected

Unique layout-affecting values in this section, ascending (Tailwind v4: `--spacing` = 4px, so step = px / 4):

`1px` (`gap-px`, borders) · `4px (1)` · `6px (1.5)` · `7px` (arrow offset, arbitrary) · `8px (2)` · `9px` (dot, arbitrary) · `10px (2.5)` · `12px (3)` · `14px` (icon) · `16px (4)` · `18px` (hit outset, arbitrary) · `20px (5)` · `22px` (clamp inset, arbitrary) · `24px (6)` · `32px (8)` · `40px (10)` · `44px (11)` · `45px` (derived: 9 + 2×18) · `48px (12)` · `56px (14)` · `64px (16)` · `96px (24)` · fixed sizes: `128px`, `152px`, `192px (12rem, ineffective — Flag 1)`, `352px (22rem)`, `576px (max-w-xl)`, `896px (max-w-4xl)`, `1440px`.

#### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y | 96 | 96 | 64 | 64 | `py-14 phone:py-16 tablet:py-24` (<390: 56) |
| Section padding-x | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` (800–1023: 32) |
| Inner width | 1408 | 992 | 744 | 366 | viewport − 2 × padding-x, cap 1440 |
| Header margin-bottom | 20 | 20 | 16 | 16 | `mb-3 phone:mb-4 tablet:mb-5` (<390: 12) |
| Cell grid | 90 × 10, 900 cells/layer | 90 × 10 | 44 × 18, 792 cells/layer | 44 × 18 | different render at exactly 800px (799 → 44 × 18, 800 → 90 × 10); DOM differs, not CSS-hidden |
| Cell gap | 6 | 6 | 1 | 1 | `gap-[6px]` vs `gap-px` (per render) |
| Cell size | 9.70 | 5.08 | 15.92 | 7.33 | (inner − (cols−1)·gap)/cols |
| Cell radius | 1 | 1 | 2 | 2 | `rounded-[1px]` vs `rounded-[2px]` (per render) |
| Chart box height | 151.19 | 104.94 | 303.88 | 152 | grid content; `min-h-[128px] phone:min-h-[152px] tablet:min-h-0` |
| Monitor height | 183.19 | 136.94 | 303.88 | 152 | chart + label row |
| Label row | 20px + 12px mt | 20 + 12 | none | none | `hidden tablet:block` |
| Tooltip | shown | shown | hidden | hidden | `hidden tablet:block` |
| Caption mt / min-h | 32 / 48 | 32 / 48 | 32 / 48 | 32 / 48 | none (constant) |
| Caption (collapsed) height | 48 | 48 | 48 | 52.78 or 48 | text wraps in 294px |
| Expanded card columns | 352 + 48 + ≤896 | same | 1 column, gap-y 16 | 1 column | `tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] tablet:gap-x-12` |
| Expanded link margin-top | 24 | 24 | 16 | 16 | `mt-4 tablet:mt-6` |
| Section height (collapsed) | 501.28 | 455.03 | 553.97 | 406.88 / 402.09 | sum |

Intermediate widths measured live: 800 → 426.59 (cell 2.23, chart 76.5, monitor 108.5); 900 → 437.69; 1023 → 451.44; 1279 → 483.47 (chart 133.38); 1920 → 504.88 (chart 154.78, cell 10.06). At 799 the section is 566.63 tall (the tallest collapsed height; chart 316.53).

#### Sizes that behave like spacing

- **Derived, do not hardcode:** cell width = column width (`aspect-square w-full`), cell height = width, chart height = rows × cell + (rows−1) × gap, monitor height = chart + 12 + 20, marker centres = X% / Y% of the chart box, section height = sum of the blocks, H2 width (209.9, content-driven, single line), header row height (baseline alignment), collapsed-caption and expanded-caption heights (text wrap).
- **Fixed:** dot 9 × 9 (`h-[9px] w-[9px]`); hit box 45 × 45 (`inset-[-18px]`, i.e. 9 + 2 × 18); label row 20px (`h-5`); label text box 32.56 × 14.3 (11px mono, `text-label-mono`); tooltip height 68.2 (from content + `px-3 py-2` + 1px border); arrow 6 × 6 (`size-1.5`, rotated 45°, offset `-translate-y-[4px]` / `translate-y-[4px]`); year column `w-14` = 56; caption `max-w-xl` 576 / `max-w-4xl` 896 / col 1 `22rem` 352; `min-h-12` 48; close button `h-11 w-11` 44 with a 14 × 14 icon; link icon 10 × 10.
- **`sci-key-dot` ring:** `::after` is `position:absolute; inset:-3px; border:1px solid rgba(255,107,0,0.6); border-radius:9999px` (pulse ring, 15 × 15 outer). Box-shadow halos (`0 0 0 3px` / `4px` spread + blur 10–18px) are paint-only, they take no layout space.
- **Chart min-height quirk at 390:** the chart box is forced to 152 by `phone:min-h-[152px]` while the base grid's content is 149.19. The bright layer is `absolute inset-0`, so its 18 auto rows stretch to 7.5px (row pitch 8.5) while the dim layer stays at 7.34375 (pitch 8.34). Cells are still 7.33 tall (`aspect-square`), so the bright cells drift down up to ~2.7px against the dim ones by the last row (base last row y 247.9, bright last row y 250.6). It falls out of the same class strings; do not "fix" it. Only at <800 and only where the grid content is < 152px, i.e. inner width < ~373px (viewports 390–~396px); at 768 the grid content (303.9) exceeds the min-height so nothing stretches.
- **Hit-area overlaps (390):** centre-to-centre spacing is 24.4–24.8px for markers 1–3, so their 45px hit boxes overlap by ~20px horizontally (later DOM sibling wins the overlap); 8/9 overlap by 20.6; 9/10 overlap in a 2.4px vertical strip. At 1024: markers 9/10 overlap (6.4 × 15.6). 1440 and 768 have none. No spacing change is made for this on the live site.
- **Label overflow:** the last year label (`left:99.44444444444444%`, `-translate-x-1/2`, 32.56 wide) extends past the inner wrapper's right edge by ~8.5px at 1440 (label x 1399.9 → 1432.5 vs wrapper right 1424) and ~10.8px at 1024; it stays inside the section's own padding, so no horizontal scroll. Labels are not clamped (dots are).

#### Tailwind mapping

| px | class(es) as used here |
|---|---|
| 1 | `gap-px`, `border` |
| 4 | `gap-1` (tooltip rows), `gap-y-1` (expanded title row), `-translate-y-[4px]`, `translate-y-[4px]` |
| 6 | `gap-[6px]` (cell grid >=800), `gap-1.5` (link icon), `size-1.5` (arrow), `left-[-6px]` / `right-[-6px]` (tooltip) |
| 7 | `left-[7px]` / `right-[7px]` (arrow) |
| 8 | `gap-2` (list rows, tooltip row 1), `gap-x-2` (title ↔ blurb), `mt-2` (expanded subtitle), `py-2` (tooltip) |
| 9 | `h-[9px] w-[9px]` (dot) |
| 10 | `mb-2.5` / `mt-2.5` (tooltip offset), `pr-10` = 40 |
| 12 | `px-3` (section <800, tooltip), `mb-3`, `mt-3` (label row), `gap-x-3` (expanded year ↔ title) |
| 16 | `px-4` (`lg:`), `mb-4` (`phone:`), `mt-4` (link <800), `gap-4` (header row, list item), `gap-y-4` (expanded grid) |
| 18 | `inset-[-18px]` (hit area) |
| 20 | `tablet:mb-5`, `h-5` (label row) |
| 22 | `clamp(22px, X%, calc(100% - 22px))` (inline) |
| 24 | `gap-x-6` (expanded grid <800), `tablet:mt-6` (link), `tablet:py-24` = 96 |
| 32 | `tablet:px-8` (800–1023), `mt-8` (caption) |
| 44 | `h-11 w-11` (close button) |
| 45 | derived (`inset-[-18px]` + 9px dot) |
| 48 | `min-h-12` (caption), `tablet:gap-x-12` (expanded grid) |
| 56 | `py-14` (<390), `w-14` (year column) |
| 64 | `phone:py-16` |
| 96 | `tablet:py-24` |
| 128 / 152 / 0 | `min-h-[128px]` / `phone:min-h-[152px]` / `tablet:min-h-0` |
| 192 | `max-w-[12rem]` (cancelled by `phone:max-w-none` at >=390) |
| 352 | `tablet:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]` |
| 576 | `max-w-xl` |
| 896 | `max-w-4xl` |
| 1440 | `max-w-[1440px]` |

Verbatim class strings for the whole unit are quoted in the Component spacing table; port them as-is once Flag 1 is resolved.

### Flags for merge

1. **`phone:` variant conflict (blocking for a verbatim port).** README and `clone/src/app/globals.css` define `phone` as `@media (max-width: 799px)`. The live compiled stylesheet defines `.phone\:*` utilities under `@media (min-width: 390px)` (probe `mq.mjs`: `.phone\:mb-4`, `.phone\:min-h-[152px]`, `.phone\:py-16`, `.phone\:max-w-none`; consistent with the how-it-works note that its `phone:` value "reverts below ~400px"). Verified live at 375: padding 56/12, header mb 12, chart min-h 128, H2 wraps at 192px. Consequences here: (a) `max-w-[12rem] … phone:max-w-none` on the H2: live is `max-width: none` at all viewports ≥390, but with the clone's max-width:799 variant the H2 would be capped at 192px and wrap to 2 lines (48.6 tall vs 24.3) at >=800. (b) `phone:py-16 / phone:mb-4 / phone:min-h-[152px]` resolve identically at 390/768/1024/1440 either way (`tablet:` wins at >=800), and only differ below 390. Fix options: redefine `phone` as `@media (min-width: 390px)` (affects the already-built sections, whose four tested viewports are unaffected), or use `min-[390px]:max-w-none` here. Decision needed at merge.
2. **Grid is a different render, not CSS.** 900 cells per layer (90 × 10, `gap-[6px]`, `rounded-[1px]`) at >=800 vs 792 (44 × 18, `gap-px`, `rounded-[2px]`) at <800; boundary exactly 800px (799 vs 800 probed). Two identical layers (dim + bright/clipped). The builder needs a matchMedia-style switch, not just `hidden`/`tablet:` classes, because the cell count and the inline `grid-template-columns` change. (Colour/state maps and reveal are other agents' areas.)
3. **Section height is state-dependent.** Root heights in the unit brief (501/455/554/407) are the collapsed state. Clicking a marker swaps the one-line caption for an expanded card (`mt-8 min-h-12` wrapper grows to 101–290px depending on width and copy), so the section grows (e.g. 1440 / 1859: 554.7; 2026: 584.3). At 390 the collapsed height alternates 406.9 / 402.1 during autoplay (title + blurb wrap for 8 of 10 states). Autoplay steps ~2.5–2.9 s through the years in order and wraps 2026 → 1665. The expanded card is not in the extraction DOM; its class strings above come from a live probe (its close-button class string was truncated by the probe).
4. **Tooltip vs caption copy differ** for 2026: tooltip second line "1,000 candidates → ~2 hrs · $35", collapsed/expanded caption blurb "Prompt → drug candidate". Content agent should keep both.
5. **Extraction snapshots show different active markers per viewport** (2020 at 1440, 1869 at 1024/768, 1859 at 390; the shot PNGs show yet others), because autoplay was mid-cycle. Only the active marker has a tooltip element in the DOM (rendered between the dot and the button, which shifts the button's child index from `.1` to `.2`).
6. **Unverified:** the exact thresholds that pick the tooltip alignment (left/centre/right) and side (above/below). Only that the assignment is fixed per marker at 800/1024/1440 (left <=12.8%, centre 19.4–76.1%, right >=87.2%; below when Y% <=33, above at 47%). Hover-only preview of the tooltip was not tested. The 800–1023 `tablet:px-8` tier is measured (800/900/1023) but has no screenshot.
7. Label row and last dot are the only elements that reach the container edge; the last label overflows the inner wrapper by ~8.5–10.8px (inside section padding), keep `overflow` default on the section and wrapper.

---

# Components, Content & Behavior

## Components — Legibility curve ("Biology's legibility curve")

Unit `legibility-curve` · root `main > *:nth-child(2)` · dimension COMPONENTS / CONTENT / BEHAVIOR.
Sources: `docs/qa/sections/legibility-curve/*`, the site's own compiled component source (chunk `94bf4344c74907c3.js`, module `ActivityTimeline` — read for *logic only*, paraphrased below as prose/pseudocode) and its compiled stylesheet (`013e21c4b4e5cbda.css`), plus isolated Playwright runs at 1440 / 1024 / 768 / 390 (touch at 390). Every number below marked "measured" came from a live run; every "code" value was cross-checked live.

**Headline: the whole unit is one small client-side state machine.** Nothing is canvas, Lottie or images. The 1,800 "cells" are two stacked CSS grids whose colours come from a *deterministic formula* (independent of the selected year) — fully reproduced in `docs/qa/assets/legibility-curve/cells.json` (0 mismatches vs the live DOM at all 4 widths). Interaction changes only: dot classes, tooltip, a bottom row/panel, a `clip-path` on the overlay grid + curve, and tick-label opacity.

---

### Component inventory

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

### shadcn / Radix detection

None. The DOM has no `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, and no `role` attributes at all. The only ARIA: `aria-labelledby` (section→h2), `aria-hidden="true"` on both grids, the SVG and the tick row, `aria-pressed` + `aria-label` on the 10 marker buttons, `aria-live="polite"` + `aria-label="Close moment"` in the selected-panel. **Use plain elements** — do not reach for shadcn `Tooltip`/`Toggle`/`Collapsible` (they would change positioning, delays and DOM). The tooltip is a purely CSS-positioned `span`, shown/hidden by React state, no portal, no delay.

---

### DOM structure (verbatim)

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

### Interaction states — measured, not assumed

#### State model (code, every branch exercised live)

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

#### Autoplay (measured + code)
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

#### Marker dot — 10 markers, every state (CSS in `custom-css.css` + compiled sheet; live-verified)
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

#### Marker hit `button.sci-key-hit`
- Hit area: 45×45 (9 + 2×18), `rounded-full`, transparent, `cursor:pointer`. On phone widths adjacent hit areas overlap at the left cluster (1665/1859/1869 are only 24.8 px apart at 390; later DOM order wins — keep DOM order).
- **Hover** (mouse only — `pointerType === "mouse"`; touch pointerenter is ignored): sets `hovered`. `hover.json` says "NO visible computed-style change" — correct: there is no CSS `:hover`; everything is JS state (dot → `is-active`, tooltip, orange tick, bottom list row). Measured: hover previews **without selecting** (overlay/curve clip unchanged, panel unchanged); tooltip appears with no delay.
- **Focus (Tab)**: `:focus-visible` → `outline: 2px solid rgb(255, 138, 61); outline-offset: 2px` (custom CSS) **plus** Tailwind ring: box-shadow `rgb(5, 6, 8) 0 0 0 2px, rgb(255, 255, 255) 0 0 0 4px` (`ring-2 ring-white ring-offset-2 ring-offset-bg`, bg = `#050608`). Both are on at once. Border radius 9999px. Focus does NOT show the tooltip or change `hovered`.
- **Activate** (click, tap, Enter, Space — native button): toggles `selected` (below). aria-label flips: unselected `"{year}: {label}. Activate to travel to this moment."`, selected `"{year}: {label}. Showing this moment; activate to return to present."`; `aria-pressed` = `"true"`/`"false"`. Arrow keys do nothing (measured).
- Click on empty chart / cells does nothing (cells are `aria-hidden`, curve is `pointer-events-none`).

#### Tooltip (`MarkerTooltip`) — one at a time, for `m`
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

#### Tick labels (`TickRow`, ≥ 800 px only)
| State | Classes on each label `span` | Computed |
|---|---|---|
| default, reached (`col ≤ N`) | `text-[var(--sci-fg-muted)] opacity-60` | color `rgb(147,154,166)`, opacity .6 |
| `year == m` (hover / autoplay / selected) | `text-[#ff8a3d]` (no opacity class) | color `rgb(255,138,61)`, opacity 1 |
| future (`col > N`, not `m`) | `text-[var(--sci-fg-muted)] opacity-25` | opacity .25 |
| transition | `transition-colors duration-150` | 150 ms (opacity not transitioned → snaps) |
Base: `absolute -translate-x-1/2 font-mono text-label-mono` (11px/14.3px, letter-spacing 1.54px), `left: {X}%` (NOT clamped, unlike the markers: at 390 the row is hidden anyway). Hidden `<800px` (`hidden tablet:block`, so hidden at 768 too).

#### Selecting a year (click / tap / Enter / Space) — content of every state captured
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

#### `MomentPanel` (state B, selected) — `E`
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

#### Bottom row `MomentList` (state A) — behavior
Single `li` for year `m`: year `span` `w-14 shrink-0` mono 14px `text-[var(--ml-accent)]` = `rgb(142,220,135)` (#8edc87); label `text-[var(--ml-fg)]` = `rgb(201,212,228)` in Geist 18px/29.7px; detail `text-body text-[var(--ml-fg-muted)]` 14px/23.1px `rgb(147,154,166)` (baseline-aligned, wraps under `flex-wrap gap-x-2`). Always looks "active" (it is only rendered for `m`, so the `opacity-30` de-emphasis branch never triggers). Row swaps content (no animation) on each autoplay tick. Hovering the row = hovering that year (pauses autoplay, moves the tooltip to that marker — a no-op visually because it is already `m`). The row has `cursor-default` and is not clickable.

#### Responsive behavior (measured 390 touch / 768 mouse / 1024 / 1440)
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

### Animation / canvas / Lottie / SVG-motion analysis

No canvas, no Lottie, no video. Everything is CSS animation + React state + 2 grids + 1 SVG.

#### 1. Static cell map (the "1,800 cells") — algorithmic, state-independent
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

#### 2. Curve `Curve` SVG (`svgs/0.svg`)
`viewBox="0 0 100 100" preserveAspectRatio="none"`, `h-full w-full overflow-visible`, stretched over the chart box. Contents: 10 × `<line class="sci-dropline" x1=x x2=x y1={Y} y2="100" stroke-width="1" stroke-dasharray="2 3" vector-effect="non-scaling-stroke">` then `<path class="sci-key-line" d="M5.00 96.00 L12.78 92.50 L19.44 89.00 L37.22 79.90 L49.44 76.40 L63.89 71.50 L76.11 61.00 L87.22 47.00 L93.89 33.00 L99.44 5.00" fill="none" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke">`. Generate as `points: x=(col+0.5)/90*100, y=12+(1−level)*70`, `toFixed(2)`. Styles (compiled sheet, dark): `.sci-key-line{stroke:#ffebdfb3; filter:drop-shadow(0 0 2px #ff8a3d8c)}` (rgba(255,235,223,0.70), shadow rgba(255,138,61,0.55)); `.sci-dropline{stroke:#ffffff52}` (rgba(255,255,255,0.32)). The *x* markers positions use the same X% but the markers are HTML (clamped), the curve is not — at 390 the 1665/2026 dots are clamped 22 px from the edges while the line endpoints sit at 5%/99.44%.
- **Load animation**: `.sci-animate .sci-timeline-reveal{animation: 1.3s cubic-bezier(0.4,0,0.2,1) forwards sci-wipe}` (`@keyframes sci-wipe {0%{clip-path:inset(0 100% 0 0)} 100%{clip-path:inset(0)}}`): the curve + droplines wipe left→right on load (completes before the section is usually seen). The inner wrapper's inline `clip-path` (selection reveal) is independent.
- Re-draw on state change: no — only the inner clip (0.55 s) changes.

#### 3. Shooting stars (the only "ambient" motion in the grid)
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

#### 4. Schedule summary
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

### Content (verbatim)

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

### Assets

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

### Suggested file/component breakdown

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

### Flags for merge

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

---

## Screenshot Reference
`docs/qa/sections/legibility-curve/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
