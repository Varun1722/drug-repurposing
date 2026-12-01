# Components — Software

Section: `#software` (H2 "Software: Design binders with state-of-the-art AI"), roughly y=2150–3609
at a 1440px viewport. Verified against the live DOM at https://ai.bio.xyz/ (`javascript_tool`,
`find`, `read_page`) at a 1440×900 viewport, cross-checked against `docs/site-manifest.json`
(`sections[8]`, id="software") and `docs/RECON.md`. All quoted strings, class names, attribute
values and hrefs below were pulled directly from live `outerHTML`/`innerText`, not transcribed
from a screenshot, unless a note says otherwise.

---

## Component Inventory

| Component | Type | shadcn equivalent | Props needed |
|---|---|---|---|
| Section headline | `<h2>` | — (typography primitive) | `title: string` |
| Intro paragraph | `<p>` | — | `body: string` |
| **Design-engine chart card** | Custom — bordered card wrapping a `<canvas>` + absolutely-positioned HTML overlay | No shadcn equivalent (closest primitive: `Card` for the outer border, everything inside is bespoke) | `selected: 'rfd'\|'boltz'\|'px'\|'g1'..'g6'\|null`, `engines[]`, `filters[]`, `onSelect(id)` |
| — Chart header labels (×2) | Per-character `<span>` readout ("GENERATE → FILTER → SHORTLIST", "100 → 10") | — | `text: string` (component renders one char-span per character) |
| — Chart canvas | `<canvas data-animation-canvas="design-engine">` | — | `width`, `height` (backing-store px), `dpr`, `selected`, particle/engine state |
| — Chart hit-target overlay | 9× invisible `<button aria-label="Isolate …">` absolutely positioned over the canvas | Closest: `ToggleGroupItem` (Radix), but rendered invisible/borderless — purely a click/focus target | `id`, `label`, `positionStyle {left,top,width,height}`, `onSelect` |
| — Chart text/legend overlay | `pointer-events-none` HTML layer: axis labels ("engines"/"filters"/"shortlist"), per-engine name+dot, per-filter count+label, shortlist convergence glyph, legend row | — | derived from `engines[]`/`filters[]` + `selected` (drives dim/highlight, see Interaction States) |
| **Engine/Filter explorer** | Custom two-column grid (`grid tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]`) | — | `engines[]`, `filters[]`, `selected`, `onSelect` |
| — Mobile active-item card | Bordered card, `tablet:hidden` (mobile only), duplicates the desktop panel content inline above the lists | `Card` | `activeItem` |
| — ENGINES list section | `<section>` containing a mobile-only accordion trigger (`<button aria-expanded>`, "+" glyph) + `<ul>` of 3 toggle `<button>`s | `Accordion`/`AccordionItem` (mobile only) wrapping a custom single-select list (NOT `Tabs` — all rows stay visible/mounted at once, only one is "active" at a time — closer to a `RadioGroup`/`ToggleGroup` with no visible pressed style) | `items: {id,name,tag}[]`, `selected`, `onSelect` |
| — FILTERS list section | Same shape as ENGINES, 6 items | Same as above | `items: {id,name,tag}[]`, `selected`, `onSelect` |
| — List row button | `<li><button aria-label="…">` — name + right-aligned tag | `ToggleGroupItem`/plain list-row button | `id`, `name`, `tag`, `ariaLabel`, `selected` |
| **Description panel** | Bordered card, desktop-only (`hidden tablet:block`), 3 interchangeable content templates keyed by `selected` | `Card` (`CardHeader`+`CardContent`, roughly) | `mode: 'overview'\|'engine'\|'filter'`, plus the corresponding content object |
| — Overview template | eyebrow + headline + divider + body + hint line | — | `eyebrow, headline, body, hint` |
| — Engine template | title (link for RFdiffusion3 only, plain text otherwise) + colored status dot + eyebrow ("Generator · type") + divider + description | — | `name, href?, accentVar, type, description` |
| — Filter template | title + optional eyebrow (Structural only) + compute badge chip + divider + `<dl>` (Models/Tools, Key metrics, Catches) | `Card` + `dl`-based definition list | `name, eyebrow?, badge, modelsToolsNodes (text+links), keyMetrics, catches` |
| Resource link (inline) | `<a target="_blank" rel="noopener noreferrer">` + trailing external-link glyph SVG | `Button variant="link"` | `href, label` |
| Compute badge chip | `<span>` pill, e.g. "GPU", "CPU · LIGHT" | `Badge variant="outline"` | `label` |

---

## Rendering Technology — CONFIRMED

**The chart is `<canvas>`, not SVG.** Directly verified:

```js
document.querySelectorAll('#software canvas').length // 1
document.querySelectorAll('#software svg').length     // 0
```

```html
<canvas data-animation-canvas="design-engine" class="absolute inset-0 size-full"
        aria-hidden="true" width="2748" height="720"></canvas>
```

- Backing store `2748×720`, CSS size `1374×360` at a 1440px viewport inside a `1248px`-wide
  section → `devicePixelRatio` on the test machine was `2`, and `2748/2 = 1374`, `720/2 = 360`,
  confirming the standard "size canvas at `cssSize * dpr`, then `ctx.scale(dpr, dpr)`" crisp-canvas
  pattern. Replicate this exactly (resize handler must re-read `devicePixelRatio` and reset both
  the attribute size and the CSS size).
- `data-animation-canvas="design-engine"` is a bespoke data-hook, not a library signature.
- **No known canvas/charting library detected.** Checked `window.d3`, `.PIXI`, `.THREE`, `.Konva`,
  `.paper`, `.p5`, `.createjs`, `.fabric`, `.Zdog` — all `undefined`. This confirms RECON.md's
  suspicion: it's a **hand-rolled 2D canvas renderer**, almost certainly a `ctx.clearRect` +
  manual-draw `requestAnimationFrame` loop. Build it the same way (plain `CanvasRenderingContext2D`
  calls) — do not reach for a canvas library.
- **Critical architecture point for the rebuild:** the canvas draws *only* the abstract lane
  paths / dashes / glow / particles. **All text, numbers, dots, and the 9 click targets are
  separate absolutely-positioned HTML elements layered on top**, using percentage-based inline
  `style` (e.g. `style="left:19.5%;width:7%"`, `style="left:12px;top:33%;width:98px;height:14%"`).
  There are three stacked layers inside the chart's relative-positioned wrapper div:
  1. `<canvas>` — particle/line rendering only, `aria-hidden="true"`.
  2. `<div class="absolute inset-0 z-10 hidden select-none tablet:block">` — the 9 interactive
     hit-target `<button>`s (invisible, `bg-transparent`). This whole layer is `hidden` below the
     `tablet:` breakpoint, i.e. **click-isolate is desktop/tablet-only; on mobile the chart has no
     click targets at all** (matches the outer wrapper's `pointer-events-none …
     tablet:pointer-events-auto`).
  3. `<div class="pointer-events-none absolute inset-0 … uppercase" aria-hidden="true">` — all
     text/number/legend/dot overlays, `pointer-events-none` so it never blocks the button layer
     beneath the z-10 layer (DOM order is canvas → buttons(z-10) → text; the text layer has no
     z-index so it paints after/above the buttons in stacking order but is inert to pointer events).
  Build the clone with this same 3-layer split — it's what makes hit-testing (layer 2) cheap
  instead of doing manual canvas hit-testing.

---

## Interaction States Needed

One shared selection state (`data-de-select` value: `rfd`, `boltz`, `px`, `g1`…`g6`, or `null`
for the idle/overview default) drives the chart highlight, the list rows, **and** the description
panel simultaneously. **Confirmed by direct test**: clicking the *list* row button for Selectivity
(`<button data-de-select="g4">` inside the `<ul>`, not the chart-overlay button) produced the
byte-identical panel output as clicking the chart-overlay "Isolate Selectivity filter" button —
both the 9 chart-overlay buttons and the 9 list-row buttons are wired to one shared state keyed by
`data-de-select`, exactly as RECON.md's interaction model implies but not explicitly re-tested
until now.

- **Idle / mount default ("Overview") — CONFIRMED, exact text captured live:** before any
  autoplay tick or click, the panel shows a distinct 4-part template (eyebrow "The design engine",
  headline, body, hint — see Content section) that is structurally different from both the
  engine and filter templates. This is a genuine third panel template, not just "item 0 of 9."
- **Autoplay-cycling state**: per the task's already-confirmed session findings (trusted, not
  re-litigated here), the chart auto-cycles through the 9 engine/filter items on a timer when
  idle. Not independently re-verified live in this pass — see Animation Mechanics limitation below.
- **Selected/pinned state (click)**: clicking any of the 18 buttons (9 chart-overlay + 9 list-row,
  same 9 logical ids) sets `selected` and (per the trusted session notes) pauses autoplay.
- **Hover — button layer (chart-overlay "Isolate" buttons)**: **no CSS hover state exists.** Full
  class list: `absolute -translate-y-1/2 cursor-pointer rounded-md bg-transparent outline-none
  focus-visible:ring-2 focus-visible:ring-[var(--de-green)]` (engine buttons; filter buttons drop
  `rounded-md`/`-translate-y-1/2` and use `top-[12%] bottom-[18%] -translate-x-1/2` instead). There
  is no `hover:` utility anywhere in the class list — only `focus-visible:ring-2
  focus-visible:ring-[var(--de-green)]`. Any mouse-hover "preview" behavior, if it exists, would
  have to be implemented in JS (canvas redraw on `pointerenter`) — **not verified live this
  session** (see limitation below). Build without a hover effect on these unless a later live pass
  finds one.
- **Hover — list row buttons**: class list includes `hover:bg-[var(--de-panel-hover)]`
  (`#131313`) **but it's explicitly cancelled at `tablet:` and up** via `tablet:hover:bg-transparent`.
  At the 1440px target viewport this means **list rows also show no hover background** — the
  `hover:bg-[var(--de-panel-hover)]` only applies below the tablet breakpoint (a11y/touch
  affordance, effectively dead on desktop). Only `focus-visible:ring-2
  focus-visible:ring-[var(--de-green)] focus-visible:ring-offset-2
  focus-visible:ring-offset-[var(--de-bg)]` gives visible feedback on desktop.
- **Hover — resource links** ("Boltz-2", "ESMFold2-Fast", "mmseqs2", "Foldseek", "RFdiffusion3"
  panel title): `underline-offset-2 hover:underline` — **this one genuinely underlines on hover.**
  Color `text-[var(--de-green)]`. All open `target="_blank" rel="noopener noreferrer"` to
  `https://index.bio.xyz/resources/{slug}`, each followed by an inline external-link glyph SVG
  (`aria-hidden="true"`, 24×24 viewBox, stroke-based "file with folded corner + two lines" —
  visually a generic Lucide-style "file" icon, not necessarily a byte-identical Lucide import).
- **Focus** (keyboard): every interactive button in this section uses the same treatment —
  `focus-visible:ring-2 focus-visible:ring-[var(--de-green)]`, and the list rows + mobile accordion
  trigger add `focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--de-bg)]`. No
  `:focus` (non-`:focus-visible`) styling — mouse clicks never show the ring, only keyboard focus.
- **Mobile-only accordion** (ENGINES/FILTERS section headers): `<button aria-expanded="false">`
  with a "+" glyph (`aria-hidden="true"`, hidden at `tablet:`), toggling a sibling content div
  that is `hidden` by default and `tablet:block`. **At the 1440px target viewport this accordion
  is completely inert**: the trigger button gets `tablet:pointer-events-none` and the list content
  is unconditionally visible via `tablet:block`. Only build the accordion behavior for
  sub-tablet widths; at desktop, ENGINES/FILTERS are static non-interactive section labels above
  an always-expanded list.
- **Compute badge chip** (filters only): static, no interactive states — `rounded-md
  border border-[color:var(--de-border)] px-2 py-1`.

---

## Animation Mechanics

**Layer facts (verified via canvas pixel sampling, `getImageData`, not guessed):**
- Per engine lane, at the sampled y-centerlines (33% / 52% / 71% of the chart's CSS height, which
  match the overlay buttons' own `top` values exactly), the canvas draws: a small bright marker at
  the lane's origin (≈x=110 css px, right at the edge of the 98px-wide engine-label hit box), a
  short run of small evenly-spaced dash segments immediately after the origin and again just
  before the shortlist convergence point (a dash/dot stroke pattern, not solid), and — spanning
  almost the full checkpoint zone in between — one wide, soft-edged bright band per lane.
- That wide band is present on **all three lanes simultaneously**, including during the idle
  "Overview" panel state (i.e. with **no** engine or filter isolated), and its brightness differs
  per lane at any given instant (sampled during Overview: RFdiffusion3 avg luminance 74/peak 199,
  BoltzGen avg 159/peak 215, PXDesign avg 118/peak 255, on a 0–255 scale). Because this shows up on
  every lane at once even with nothing isolated, the most consistent reading is that **each lane
  is continuously and independently emitting/animating its own particle stream** and the "band" is
  what many small, closely-spaced moving particles integrate into as a static snapshot — not a
  fixed "this lane is highlighted" indicator. This is consistent with, and adds pixel-level
  evidence for, the task's already-confirmed note that "a continuous particle-flow animation runs
  regardless of selection state."
- The "GENERATE → FILTER → SHORTLIST" and "100 → 10" header labels are each built from one
  `<span class="inline-block">` per character (37 char-spans total) absolutely positioned over an
  invisible full-string sizer span — the standard scaffold for a per-character stagger-reveal or
  scramble-in text effect. At rest they measured `opacity:1; transform:none` — consistent with
  either "the reveal already finished before this was checked" or "this instance is static
  boilerplate from a shared text component." Not resolved either way (see limitation below).

**Limitation — please read before trusting exact particle counts/timing:** this session's Browser
pane was backgrounded for the entire live-animation-observation window. Directly confirmed:
`document.hidden === true` and `document.visibilityState === 'hidden'` throughout; `computer`
screenshot calls failed outright ("the page is not compositing frames"); and sampling the exact
same canvas row via `getImageData` at t=0/500/1000/1500/3000/4500ms produced **byte-identical**
pixel data every single time (full-row brightness checksums matched exactly across all samples
spanning 4.5s). A bare `requestAnimationFrame` I scheduled myself fired with 0ms delay (so rAF
itself isn't globally throttled by the browser here), and spoofing `document.hidden = false` +
dispatching a synthetic `visibilitychange` event did **not** unfreeze the canvas either — so
whatever gates the site's own draw loop when backgrounded is not a simple, page-context-defeatable
`document.hidden` check (most likely a real compositor-level suspension for an occluded tab, or an
`IntersectionObserver` tied to an actual paint that never re-fired).

**Net effect:** I can confirm the animation's static scaffold (lane positions, dash-vs-band
structure, colors, that all three lanes animate independently and simultaneously) with high
confidence, but **cannot** independently confirm from this session: exact particle count per lane,
whether particles loop continuously vs. restart once per autoplay cycle, particle size/speed, or
easing curves. Per the task brief, treat "a continuous particle-flow animation runs regardless of
selection state" (already confirmed earlier this session via live interaction testing, before the
pane was backgrounded) as ground truth for the *behavior model*, but have whoever builds this
component do one live visual pass — with the Browser pane actually foregrounded — to nail down
particle density/speed/easing before final polish. Mark exact particle-per-lane count and easing
as **[UNCLEAR — not independently re-verifiable live this session; environment constraint (pane
backgrounded), not a site ambiguity]** rather than a guessed number.

---

## DOM Structure (verbatim)

Nesting from `<section id="software">` down to the chart (depth ≈9, confirmed via DOM walk):

```
section#software.px-3.tablet:px-8.lg:px-4.py-14.phone:py-16.tablet:py-45
└── div.mx-auto.w-full.max-w-[1440px]
    ├── div.grid.grid-cols-1.items-start.gap-x-12.gap-y-3.tablet:grid-cols-2...
    │   ├── h2.text-balance.text-headline-1.font-light.leading-[1.16].tracking-normal.text-fg.tablet:text-headline-1-lg
    │   │     "Software: Design binders with state-of-the-art AI"
    │   └── div.flex.flex-col.gap-6
    │         └── p.max-w-[48ch].text-pretty.text-body-lg.leading-[1.72].text-fg-secondary
    │               "Three AI models generate candidates, then six filters cut a hundred designs
    │                down to the ten most likely to work — about 35 minutes and $8 of compute per run."
    └── div.mt-8.tablet:mt-20
        └── div.flex.flex-col.gap-6.tablet:gap-10       (2 children)
            ├── div.rounded-[6px].border.border-[color:var(--de-border)].p-4.tablet:p-5   ← CHART CARD
            │   ├── div.mb-4.flex.flex-col…tablet:flex-row…   (header row, 2 char-span labels)
            │   │   ├── span[aria-hidden=true] → invisible sizer + per-char spans: "GENERATE → FILTER → SHORTLIST"
            │   │   └── span[aria-hidden=true] → invisible sizer + per-char spans: "100 → 10"
            │   └── div.relative.-mx-1.h-[min(300px,46vw)]…tablet:pointer-events-auto
            │       ├── canvas[data-animation-canvas="design-engine"][aria-hidden=true] width=2748 height=720
            │       ├── div.absolute.inset-0.z-10.hidden.select-none.tablet:block   ← 9 hit-target buttons
            │       │   ├── button[aria-label="Isolate RFdiffusion3"][data-de-select="rfd"]
            │       │   ├── button[aria-label="Isolate BoltzGen"][data-de-select="boltz"]
            │       │   ├── button[aria-label="Isolate PXDesign"][data-de-select="px"]
            │       │   ├── button[aria-label="Isolate Structural filter"][data-de-select="g1"]
            │       │   ├── button[aria-label="Isolate Agreement filter"][data-de-select="g2"]
            │       │   ├── button[aria-label="Isolate Physics filter"][data-de-select="g3"]
            │       │   ├── button[aria-label="Isolate Selectivity filter"][data-de-select="g4"]
            │       │   ├── button[aria-label="Isolate Dynamics filter"][data-de-select="g5"]
            │       │   └── button[aria-label="Isolate Developability filter"][data-de-select="g6"]
            │       └── div.pointer-events-none.absolute.inset-0.font-mono.text-[11px].uppercase…[aria-hidden=true]
            │           ├── div "engines" / div "filters" / div.text-[var(--de-green)] "shortlist"
            │           ├── 3× (label span + colored glow-dot span) — RFdiffusion3/green, BoltzGen/blue, PXDesign/purple
            │           ├── 6× (gradient divider line + count <p> + label <p>) — 50/Structural … 10/Developability
            │           ├── 1× extra dashed divider at left:58.5% (right after Selectivity — see note below)
            │           ├── shortlist convergence glyph (3 stacked bars, decreasing width/opacity) + "10"
            │           └── legend row: "passes" (dot) / "rejected" (tick) / "engine lanes" (2 dots, tablet+ only)
            └── div.grid.gap-y-10.tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]…   ← EXPLORER (2 children)
                ├── div.flex.flex-col.gap-4.tablet:gap-6                                (left column)
                │   ├── div…bg-[var(--de-panel)].p-4.tablet:hidden                     ← mobile active-item card
                │   ├── section.rounded-[6px]…tablet:border-0                          ← ENGINES
                │   │   ├── button[aria-expanded="false"] "ENGINES" + "+" (mobile accordion trigger)
                │   │   └── div.hidden.tablet:block → ul.mt-4.flex.flex-col (3× li > button[data-de-select][aria-label])
                │   └── section.rounded-[6px]…tablet:border-0                          ← FILTERS
                │       ├── button[aria-expanded="false"] "FILTERS" + "+"
                │       └── div.hidden.tablet:block → ul.mt-4.flex.flex-col (6× li > button[data-de-select][aria-label])
                └── div.rounded-[6px].border…bg-[var(--de-panel)].p-4.hidden.tablet:block  ← DESKTOP DESCRIPTION PANEL
                    └── div > div  (one of 3 templates: Overview / Engine / Filter — see Content)
```

Notes on the tree above:
- The dashed divider at `left:58.5%` sits exactly at the **Selectivity** checkpoint position — it
  visually separates filters 1–4 (Structural/Agreement/Physics/Selectivity, the "fast core, <1hr,
  <$7, mostly CPU" per the Overview copy) from filters 5–6 (Dynamics=MD, Developability=ADMET, the
  "deeper validation" pair). This is a deliberate visual grouping, not decoration — replicate it at
  the same position.
- Every filter checkpoint's count `<p>` uses `text-[var(--de-fg)]` (neutral) **except** Structural's
  "50", which uses `text-[var(--de-green)]`. Captured at a single point in time (autoplay/selection
  state at capture may affect this) — worth a live re-check before assuming it's permanently green.
- All 9 list-row `<button>` elements carry a full-sentence `aria-label` that is **wordier and
  differently-phrased than the visible panel copy** for filters (see Content section — both strings
  are real and both should be replicated: the `aria-label` for screen readers, the panel `<dl>` for
  sighted users).
- ARIA landmarks: `<section id="software">` itself has no `role`/`aria-label` (relies on the `<h2>`
  for its accessible name via document outline). The canvas and both `aria-hidden="true"` overlay
  layers (buttons' text-layer sibling, and the header char-span labels) are removed from the
  accessibility tree entirely — the *only* accessible entry points into the chart are the 9
  `aria-label="Isolate …"` buttons themselves plus the mirrored list-row buttons/`aria-label`s.

---

## Content (verbatim)

### Headline + intro
- H2: **"Software: Design binders with state-of-the-art AI"**
- Intro paragraph: **"Three AI models generate candidates, then six filters cut a hundred designs
  down to the ten most likely to work — about 35 minutes and $8 of compute per run."**

### Chart header labels
- **"GENERATE → FILTER → SHORTLIST"**
- **"100 → 10"**

### Chart overlay text (source strings; displayed uppercase via inherited CSS `uppercase`, source case shown here)
- Axis labels: **"engines"**, **"filters"**, **"shortlist"**
- Engine lanes (label / right-tag, source case, both lowercase in source): RFdiffusion3 /
  **"diffusion"**; BoltzGen / **"generative"**; PXDesign / **"transformer"**
- Filter checkpoints (count / label): **50 / Structural**, **31 / Agreement**, **22 / Physics**,
  **16 / Selectivity**, **12 / Dynamics**, **10 / Developability**
- Shortlist convergence badge: **"10"**
- Legend (source lowercase, uppercase via inherited CSS): **"passes"**, **"rejected"**,
  **"engine lanes"**

### ENGINES list — right-aligned tags (visible, list view)
diffusion / generative / transformer (same three values as the chart lane tags above).

### FILTERS list — right-aligned tags (visible, list view)
**Boltz-2** (Structural) / **ESMFold2** (Agreement) / **PRODIGY** (Physics) / **Boltz-2 ×8**
(Selectivity) / **MD** (Dynamics) / **ADMET** (Developability)

> Note: these short list-view tags are **not always identical** to the fuller "Models / Tools"
> text in the description panel (e.g. list shows "ESMFold2", panel shows "ESMFold2-Fast · 3-seed
> ensemble"; list shows "Boltz-2 ×8", panel shows "Boltz-2 × 8 paralogs (mmseqs2 + Foldseek,
> 398-GPCR DB)"). Both are real, both verbatim below — don't collapse them into one string.

### List-row `aria-label`s (screen-reader copy — verbatim, distinct phrasing from the panel copy)

**Engines:**
1. "RFdiffusion3. De novo backbone diffusion: explores structural space in parallel with other engines."
2. "BoltzGen. Generative binder proposals conditioned on the resolved target structure."
3. "PXDesign. Transformer-based design: sequence–structure co-design for peptide binders."

**Filters:**
1. "Structural · Boltz-2. ipSAE gate: folds must be coherent and interfaces plausible. Catches: won't fold."
2. "Agreement · ESMFold2. Cross-model check: disagreement flags poses Boltz-2 invents. Catches: hallucinations."
3. "Physics · PRODIGY. Buried surface and ΔG: shallow contacts drop here. Catches: weak interface."
4. "Selectivity · Boltz-2 ×8. Family-wide Δ-ipSAE margin against the target's paralogs, reported per design. Catches: binds everything."
5. "Dynamics · MD. Membrane-embedded stability over time: survivors only. Catches: falls apart."
6. "Developability · ADMET. Solubility, aggregation, immunogenicity: body-ready candidates. Catches: undruggable."

### Description panel — Overview / idle-default state (verbatim, confirmed via fresh page load before any interaction)

> **THE DESIGN ENGINE**
> Generate → 6 orthogonal filters → shortlist → wet lab
>
> The core gate follows the Overath architecture: one DL confidence metric plus one orthogonal
> physicochemical descriptor, with cross-model agreement as the false-positive filter. Filters 1–4
> are the fast core (<1 hr, <$7, mostly CPU). MD and ADMET are deeper validation that runs on the
> survivors.
>
> Select an engine or filter for detail.

(Source eyebrow text is "The design engine", sentence case, displayed uppercase via CSS.)

### Description panel — all 3 engines (verbatim, clicked through each "Isolate <Engine>" button)

**RFdiffusion3** — title is a hyperlink to `https://index.bio.xyz/resources/rfdiffusion3`
(the only engine whose name links out)
- Eyebrow: "Generator · diffusion"
- Description: "De novo backbone diffusion: explores structural space in parallel with other engines."
- Accent color token: `--de-green`

**BoltzGen** — title is plain text, not linked
- Eyebrow: "Generator · generative"
- Description: "Generative binder proposals conditioned on the resolved target structure."
- Accent color token: `--de-blue`

**PXDesign** — title is plain text, not linked
- Eyebrow: "Generator · transformer"
- Description: "Transformer-based design: sequence–structure co-design for peptide binders."
- Accent color token: `--de-purple`

### Description panel — all 6 filters (verbatim, clicked through each "Isolate <Filter>" button)

**1. Structural confidence**
- Eyebrow (Structural is the *only* filter with this extra line): "ipSAE · primary gate"
- Badge: "GPU"
- Models / Tools: **"Boltz-2"** — link → `https://index.bio.xyz/resources/boltz`
- Key metrics: "ipSAE (primary), iPTM, pLDDT, refold RMSD, PAE"
- Catches: "Designs that don't fold or form a coherent interface."

**2. Cross-model agreement**
- Badge: "GPU"
- Models / Tools: **"ESMFold2-Fast · 3-seed ensemble"** — "ESMFold2-Fast" links → `https://index.bio.xyz/resources/esmfold`, " · 3-seed ensemble" is plain text
- Key metrics: "Interface RMSD vs Boltz-2 pose"
- Catches: "Boltz-2 hallucinations: e.g. a GLP-1R binder placed +22Å away."

**3. Physics energetics**
- Badge: "CPU"
- Models / Tools: **"PRODIGY + FreeSASA"** — plain text, no links
- Key metrics: "ΔG, buried ΔSASA, ΔG/ΔSASA"
- Catches: "Shallow, nonspecific interfaces with no driving force."

**4. Selectivity**
- Badge: "GPU"
- Models / Tools: **"Boltz-2 × 8 paralogs (mmseqs2 + Foldseek, 398-GPCR DB)"** — "Boltz-2" links →
  `https://index.bio.xyz/resources/boltz`, "mmseqs2" links → `https://index.bio.xyz/resources/mmseqs2`,
  "Foldseek" links → `https://index.bio.xyz/resources/foldseek`, remaining text plain
- Key metrics: "Δ-ipSAE ≥ 0"
- Catches: "Binders that hit the whole receptor family."

**5. MD simulation**
- Badge: "GPU · HEAVY"
- Models / Tools: **"Dynamic physics · membrane-embedded"** — plain text, no links
- Key metrics: "Complex stability over time"
- Catches: "Complexes that look right statically but fall apart dynamically."

**6. ADMET / developability**
- Badge: "CPU · LIGHT"
- Models / Tools: **"Solubility · aggregation · half-life · immunogenicity · protease stability"** — plain text, no links
- Key metrics: "Per-property developability flags"
- Catches: "Peptides that don't survive the body."

(`dt` labels are literally source-cased "Models / Tools", "Key metrics", "Catches" — mixed/title
case in the DOM, uppercased only via a CSS class. Store source case, apply the transform in CSS.)

### Resolved color tokens referenced by this component (for cross-reference with the Colors spec)
`--de-green:#8edc87` · `--de-blue:#42a8d4` · `--de-purple:#b68cf2` · `--de-fg:#c9d4e4` ·
`--de-fg-muted:#939aa6` · `--de-fg-secondary:#939aa6` · `--de-border:#ffffff1a` ·
`--de-border-subtle:#ffffff0f` · `--de-panel-hover:#131313` · `--de-bg:#050608` ·
`--de-reject:#ffffffe0`. These are global `:root` custom properties (not component-scoped despite
the `de-` prefix). `--de-panel` (used by `bg-[var(--de-panel)]`) resolved to an **empty/undefined**
value on the live site — `bg-[var(--de-panel)]` therefore paints transparent, and the panel's
visible boundary comes entirely from its `1px solid var(--de-border)` outline, not a fill color.
Replicate this (no panel background fill) rather than guessing a fill color.
