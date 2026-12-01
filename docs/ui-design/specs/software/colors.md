# Colors — Software

Section: `#software` (BIOS chart "GENERATE → FILTER → SHORTLIST"), ~y=2150–3609 @ 1440px.

All values below were read live from `https://ai.bio.xyz/` via `getComputedStyle()` on the actual
chart/list/panel DOM nodes (not estimated from screenshots), plus `getImageData()` pixel sampling
of the `<canvas>` element for the chart-drawn (non-HTML) parts. Interaction states were captured by
clicking the real "Isolate …" controls in the DOM.

## Palette

| Role | Value | Used on |
|------|-------|---------|
| Section headline text | `#c9d4e4` `rgb(201,212,228)` — global `text-fg` (**not** a `--de-*` token) | h2 "Software: Design binders with state-of-the-art AI" |
| Section body/intro text | `#939aa6` `rgb(147,154,166)` — global `text-fg-secondary` | p "Three AI models generate candidates…" |
| Chart header caption | `var(--de-fg-muted)` → `#939aa6` | "GENERATE → FILTER → SHORTLIST" / "100 → 10" small mono readout above the chart (uniform color across all characters — not per-character colored) |
| Chart/detail panel background | **transparent** — `rgba(0,0,0,0)`, confirmed via `getComputedStyle` AND `canvas.getImageData` (corner alpha ≈ 0) | Chart outer box, description panel box — both let the page background (`#050608`) show through (see Backgrounds) |
| Chart/detail panel border | `var(--de-border)` → `#ffffff1a` = `rgba(255,255,255,0.102)` | Chart outer box border, description panel border, GPU/CPU spec badge border, mobile-only ENGINES/FILTERS accordion border |
| Chart gridlines (canvas) | `var(--de-canvas-grid)` → `#c9d4e409` = `rgba(201,212,228,0.035)` | The 6 vertical filter-column gridlines (STRUCTURAL/AGREEMENT/PHYSICS/SELECTIVITY/DYNAMICS/DEVELOPABILITY) |
| Chart connector line (default) | `var(--de-canvas-line)` → `#c9d4e41a` = `rgba(201,212,228,0.102)` | Base opacity of the engine→filter→shortlist lane lines |
| Chart connector line (soft) | `var(--de-canvas-line-soft)` → `#c9d4e40f` = `rgba(201,212,228,0.059)` | Softer lane-line variant |
| Chart connector line (dim) | `var(--de-canvas-line-dim)` → `#c9d4e408` = `rgba(201,212,228,0.031)` | Dimmed lane-line variant (non-isolated lanes when something else is isolated) |
| Chart connector line (active) | `var(--de-canvas-line-active)` → `#8edc8780` = `rgba(142,220,135,0.502)` | The highlighted/isolated lane's connector line (green at 50%) |
| **Engine lane 1 — RFdiffusion3** | `var(--de-green)` → `#8edc87` = `rgb(142,220,135)` | Canvas dot + label dot (`shadow-[0_0_6px_var(--de-green)]` glow), lane line, list-item name when isolated, detail-panel title/link + status dot when isolated |
| **Engine lane 2 — BoltzGen** | `var(--de-blue)` → `#42a8d4` = `rgb(66,168,212)` | Same roles as above, blue lane |
| **Engine lane 3 — PXDesign** | `var(--de-purple)` → `#b68cf2` = `rgb(182,140,242)` | Same roles as above, purple lane |
| "Passes" particle | `var(--de-green)` → `#8edc87` | Legend swatch: `<span class="size-1 rounded-full bg-[var(--de-green)]">` + "passes" label; canvas flow particles that survive a filter (same token) |
| "Rejected" particle | `var(--de-reject)` → `#ffffffe0` = `rgba(255,255,255,0.878)` | Legend swatch: `<span class="h-4 w-px bg-[var(--de-reject)]">` (a vertical **tick**, not a dot) + "rejected" label; canvas particles dropped by a filter |
| SHORTLIST column label | `var(--de-green)` → `#8edc87` | "shortlist" header text inside the canvas-overlay column headers (engines/filters headers are `--de-fg-muted`; shortlist alone is green) |
| Legend "engine lanes" swatch | `var(--de-blue)` + `var(--de-purple)` dots | `<span>…engine lanes</span>` legend entry (uses 2 of the 3 lane colors as its icon) |
| Unselected engine name (list) | `var(--de-fg-muted)` → `#939aa6` | "RFdiffusion3" / "BoltzGen" / "PXDesign" row label, default state |
| Unselected engine type (list) | `var(--de-fg-secondary)` → `#939aa6` | "diffusion" / "generative" / "transformer" row label (uppercase), default state |
| Unselected filter name (list) | `var(--de-fg-secondary)` → `#939aa6` | "Structural" / "Agreement" / … row label, default state |
| Unselected filter model (list) | `var(--de-fg-muted)` → `#939aa6` | "Boltz-2" / "ESMFold2" / … row label, default state |
| **Selected/isolated engine name** | `var(--de-green\|blue\|purple)` matching its lane | Row label brightens from muted gray to the full lane color |
| Selected engine's type label | `var(--de-fg)` → `#c9d4e4` | Brightens from `fg-secondary` to full bright `fg` (does **not** turn the lane color — only the name does) |
| **Selected/isolated filter name** | `var(--de-fg)` → `#c9d4e4` | Brightens to bright neutral (filters are never lane-colored, unlike engines) |
| Selected filter's model label | `var(--de-green)` → `#8edc87` | Always turns green regardless of which filter is isolated |
| List-item row divider | `var(--de-border-subtle)` → `#ffffff0f` = `rgba(255,255,255,0.059)` | 1px top-border between consecutive `<li>` rows |
| List-item hover background | `var(--de-panel-hover)` → `#131313` = `rgb(19,19,19)` | `<li>` row hover, **mobile/sub-tablet only** (`tablet:hover:bg-transparent` disables it ≥800px) |
| Description panel background | attempted `var(--de-panel)` → **undefined**, resolves to `rgba(0,0,0,0)` (transparent) | See "Backgrounds" — likely a dead/unused token on the live site |
| Description panel border | `var(--de-border)` → `#ffffff1a` | Panel outer border |
| Description panel divider | `var(--de-border-subtle)` → `#ffffff0f` | 1px rule under the panel's title block |
| Description panel eyebrow (engine card) | `var(--de-fg-muted)` → `#939aa6` | e.g. "Generator · diffusion" caption under an engine's title |
| Description panel eyebrow (filter card) | `var(--de-green)` → `#8edc87` | e.g. "ipSAE · primary gate" caption under a filter's title — **opposite treatment** from the engine card (green, not muted) |
| Description panel title (filter card) | `var(--de-fg)` → `#c9d4e4` | e.g. "Structural confidence" |
| Description panel body copy | `var(--de-fg-secondary)` → `#939aa6` | Descriptive paragraph / `<dd>` values |
| Description panel resource link | `var(--de-green)` → `#8edc87` | e.g. "RFdiffusion3", "Boltz-2" links (`underline-offset-2 hover:underline`), with an inline document/external-link SVG icon using `stroke="currentColor"` (inherits the same green) |
| Status dot (description panel) | `bg-[var(--de-green\|blue\|purple)]` + `shadow-[0_0_6px_var(--de-X)]` | 8px dot next to an isolated engine's title, colored to match its lane |
| "GPU"/"CPU" spec badge | border `var(--de-border)` (`#ffffff1a`), text `var(--de-fg-muted)` (`#939aa6`), **no** background fill | Small `rounded-md border px-2 py-1` chip in the filter detail panel (e.g. "GPU"). This is the closest thing to the brief's "CPU-style icon badge" — it is a **text-only chip, no icon/SVG graphic** |
| Focus ring | `var(--de-green)` → `#8edc87`, ring-offset color `var(--de-bg)` → `#050608` | `focus-visible:ring-2 ring-[var(--de-green)] ring-offset-2 ring-offset-[var(--de-bg)]` on every list button and canvas hit-area button |

### Interaction states verified (Isolate buttons)

The chart exposes 9 real, labeled hit-targets confirmed via `aria-label` (not just visual hover):
`Isolate RFdiffusion3`, `Isolate BoltzGen`, `Isolate PXDesign`, `Isolate Structural filter`,
`Isolate Agreement filter`, `Isolate Physics filter`, `Isolate Selectivity filter`,
`Isolate Dynamics filter`, `Isolate Developability filter`. Clicking each and reading the
resulting classes confirmed:

- Isolating an **engine** (e.g. RFdiffusion3): its list name → `text-[var(--de-green)]` (its lane
  color), its type label → `text-[var(--de-fg)]` (brightens, does not tint). The description panel
  shows that engine's title (sometimes a link, e.g. RFdiffusion3 → `index.bio.xyz`, sometimes plain
  text, e.g. BoltzGen has no link) in the lane color, plus a matching glowing status dot, an eyebrow
  caption in **muted gray**, a divider, and body copy in `fg-secondary`.
- Isolating a **filter** (e.g. Structural): its list name → `text-[var(--de-fg)]` (bright neutral,
  never colored), its model label → `text-[var(--de-green)]` (always green). The description panel
  shows the filter's title in bright `fg`, an eyebrow caption in **green** (inverse of the engine
  card), a "GPU"/"CPU" badge top-right, a divider, and a `<dl>` of Models/Tools with green resource
  links.
- Isolating anything resets the *other* group (isolating a filter returns all 3 engines to their
  default muted state, and vice versa) — engines and filters are mutually-exclusive selections.
- All unselected/default rows share one pair of values: name/type text is `#939aa6`, whether the
  class used is `--de-fg-muted` or `--de-fg-secondary` (both resolve to the identical hex — they're
  semantic aliases, not visually distinct).

## Backgrounds

- **Chart background:** No fill at all. Both the chart's outer `<div>` (`rounded-[6px] border
  border-[color:var(--de-border)] p-4`) and the `<canvas>` itself are transparent —
  `getComputedStyle(...).backgroundColor` = `rgba(0,0,0,0)`, and `canvas.getImageData()` at multiple
  corner points returned effectively alpha-0 pixels. The visible dark background is simply the
  page/section background showing through: `#050608` (`rgb(5,6,8)`), same as `--de-bg` and the
  clone's existing `--bios-dark-bg` / `--color-bios-ink`.
- **Canvas glow effect:** `--de-canvas-glow: #8edc8708` (`rgba(142,220,135,0.031)`, i.e. BIOS green
  at ~3% alpha) is a soft ambient bloom rendered directly on the canvas (not CSS). Confirmed by
  sampling a horizontal strip of canvas pixels: alpha rises smoothly from ~0.004 at the edges to a
  peak of **0.031** (=8/255, an exact match for the token's alpha byte) near the chart's horizontal
  center, with the sampled RGB skewing green (`~128,191,128`) at the peak — consistent with a
  low-alpha green radial gradient or a large-blur canvas shadow centered behind the active lane. It
  reads as a faint green haze, not a hard shape.
- **No background-image, gradient, or noise texture** was found anywhere in the section's computed
  styles or canvas sampling beyond the glow described above.
- The one exception to "no fill" is `--de-panel-bg: #0f0f0f` and `--de-panel-hover: #131313`, which
  exist as tokens but **`--de-panel-bg` is not actually consumed by anything in this section's DOM**
  — only `--de-panel-hover` is used (mobile list-row hover). Do not assume the chart or detail panel
  render on top of `#0f0f0f`; they render on top of the page background.

## CSS Custom Properties

All 19 `--de-*` tokens found in `docs/qa/styles.json`, re-verified live via
`getComputedStyle(document.getElementById('software')).getPropertyValue('--de-x')` — every one
resolves identically whether read from `:root`/`<html>` or from the `#software` element itself, so
these are plain global custom properties (the `de-` prefix is a naming convention for "design
engine" chart, not an actual CSS scope/shadow-root).

| Token | Resolved value | Overlaps an existing `--bios-*` / clone token? |
|---|---|---|
| `--de-blue` | `#42a8d4` | = `--color-bios-blue` (already in `globals.css`) |
| `--de-green` | `#8edc87` | = `--color-bios-green` (already in `globals.css`) |
| `--de-purple` | `#b68cf2` | = `--color-bios-purple` (already in `globals.css`) |
| `--de-fg` | `#c9d4e4` | = `--color-bios-fg` (already in `globals.css`) |
| `--de-fg-secondary` | `#939aa6` | = `--color-bios-muted` (already in `globals.css`) |
| `--de-fg-muted` | `#939aa6` | = `--color-bios-muted` (identical hex to `de-fg-secondary` too — 3-way alias) |
| `--de-bg` | `#050608` | = `--color-bios-ink` / `--bios-dark-bg` (already in `globals.css`) |
| `--de-panel-bg` | `#0f0f0f` | = `--color-bios-surface` (already in `globals.css`) — **but unused within this section**, see Backgrounds |
| `--de-panel` | *(empty/undefined)* | **No equivalent — not defined anywhere.** Referenced by `bg-[var(--de-panel)]` on 2 elements; resolves to transparent. Treat as a live-site authoring bug; do **not** invent a fill color for it in the clone, or you'll introduce a visible regression vs. the real site. |
| `--de-panel-hover` | `#131313` | **New** — no existing `--bios-*` match (closest is `--bios-dark-fill` `#1f1f1f`, which is visibly lighter/wrong) |
| `--de-border` | `#ffffff1a` (`rgba(255,255,255,0.102)`) | **New — do not reuse `--bios-border-default`.** That token is `#c9d4e41f` (cool blue-tinted alpha); this one is pure white alpha. Different color family despite similar magnitude. |
| `--de-border-subtle` | `#ffffff0f` (`rgba(255,255,255,0.059)`) | **New — do not reuse `--bios-border-subtle`** (`#c9d4e414`, cool-tinted). Same issue as above. |
| `--de-reject` | `#ffffffe0` (`rgba(255,255,255,0.878)`) | **New**, no equivalent |
| `--de-canvas-glow` | `#8edc8708` (`rgba(142,220,135,0.031)`) | **New**, no equivalent |
| `--de-canvas-line` | `#c9d4e41a` (`rgba(201,212,228,0.102)`) | **New**, no equivalent |
| `--de-canvas-line-soft` | `#c9d4e40f` (`rgba(201,212,228,0.059)`) | **New**, no equivalent |
| `--de-canvas-line-active` | `#8edc8780` (`rgba(142,220,135,0.502)`) | **New**, no equivalent |
| `--de-canvas-line-dim` | `#c9d4e408` (`rgba(201,212,228,0.031)`) | **New**, no equivalent |
| `--de-canvas-grid` | `#c9d4e409` (`rgba(201,212,228,0.035)`) | **New**, no equivalent |

**Action for the Tailwind/globals.css build:** 8 of the 19 tokens are exact-hex duplicates of colors
the clone already exposes as `--color-bios-*` (`bg-bios-*`/`text-bios-*` utilities) — those can be
aliased (`--de-blue: var(--color-bios-blue);` etc.) rather than re-declared. The other **10 are
genuinely new, chart-scoped values** (`de-panel-hover`, `de-border`, `de-border-subtle`, `de-reject`,
and the 5 `de-canvas-*` line/grid/glow tokens) that don't exist in `globals.css` today and need to be
added as plain CSS custom properties for this section to render correctly — they're consumed via
arbitrary-value syntax (`bg-[var(--de-x)]`) on the live site, not via generated Tailwind utility
classes, so adding them as plain `:root` (or section-scoped) custom properties matches the source
more faithfully than registering them under `@theme`. `--de-panel` should be **omitted entirely**
(left undefined) to match the live site's transparent result.

## Transparency / Blur

- **No `backdrop-filter` and no CSS `filter`** anywhere in the section — swept every element's
  computed style; both returned empty. There is no frosted-glass/blur panel effect in this section.
- Translucency here is achieved entirely through **alpha-channel hex colors** (8-digit hex customs
  properties), not through blur:
  - Borders: `#ffffff1a` (~10%), `#ffffff0f` (~6%)
  - Rejected-particle mark: `#ffffffe0` (~88%, i.e. a near-solid off-white tick, not very transparent)
  - Canvas lines/grid: `#c9d4e41a` (~10%), `#c9d4e40f` (~6%), `#c9d4e408` (~3%), `#c9d4e409` (~3.5%)
  - Canvas glow / active lane: `#8edc8708` (~3% green), `#8edc8780` (~50% green)
- **Glow (bloom) is done via `box-shadow`, not blur/alpha, for the small HTML dots.** Both the
  chart's lane-indicator dots and the description-panel status dot use
  `box-shadow: 0 0 6px 0 <color>` (0 spread, 6px blur) resolving to the **fully opaque** lane color
  (e.g. `rgb(142,220,135)` for green, confirmed via computed `boxShadow`) — the soft look comes
  purely from the 6px blur radius, the shadow color itself carries no alpha.
- The one genuinely blur-like effect is the canvas-drawn **`--de-canvas-glow`** ambient haze
  described under Backgrounds — that one is real alpha-based softness (~3% green), pixel-confirmed,
  and is the closest thing to a "glow" effect in this section.
