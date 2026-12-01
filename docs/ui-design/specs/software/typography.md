## Typography — Software

> Extracted live from `https://ai.bio.xyz/#software` via `getComputedStyle()` at 1440×900 (unless noted), cross-checked at 1024/768/390. All values below are computed/rendered values, not source CSS guesses. Section DOM range confirmed at `#software`, ~y=1973–3478 @1440w (per `docs/RECON.md`).

### Type Scale (exact computed values)

All font-sizes/line-heights are computed px. "font-family" is the resolved first-in-stack family (full fallback stacks in [Font Families](#font-families)).

#### Headline & intro

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| H2 headline ("Software: Design binders with state-of-the-art AI") | 40px | 300 | 46.4px | normal (0em) | twkEverett |
| Intro paragraph ("Three AI models generate candidates…") | 18px | 400 | 30.96px | normal | Geist |

#### Chart — labels, axes, legend

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Top process legend ("GENERATE → FILTER → SHORTLIST") | 12px | 400 | 18px | 1.68px | Red Hat Mono |
| Top-right counter ("100 → 10") | 12px | 400 | 18px | 1.68px | Red Hat Mono |
| In-chart column corner labels ("ENGINES", "FILTERS") | 11px | 400 | 16.5px | 1.32px | Red Hat Mono |
| In-chart column corner label ("SHORTLIST", green accent) | 11px | 400 | 16.5px | 1.32px | Red Hat Mono |
| Chart lane engine names (RFdiffusion3 / BoltzGen / PXDesign, on the lanes themselves — hidden below tablet bp) | 10px | 400 | 15px | 1.32px | Red Hat Mono |
| Chart filter counts, intermediate 5 of 6 ("50","31","22","16","12" — `leading-none`) | 13px | 400 | 13px | 1.32px | Red Hat Mono |
| Chart filter count, final/shortlist ("10" — no `leading-none`) | 13px | 400 | 19.5px | 1.32px | Red Hat Mono |
| Chart filter axis labels ("Structural","Agreement","Physics","Selectivity","Dynamics","Developability") | 10px | 400 | 12.5px | 1.32px | Red Hat Mono |
| Chart mini-legend ("passes","rejected","engine lanes") | 10px | 400 | 15px | 0.8px | Red Hat Mono |

Note on color: the "50" and final "10" counts render in the green accent (`rgb(142,220,135)`) while "31/22/16/12" render in default-fg (`rgb(201,212,228)`) — this looked state-dependent (tied to the continuous particle-flow animation RECON.md documents), not a fixed per-column rule. Treat as a Colors-dimension concern; the font metrics above are stable regardless of color state.

#### Engine / Filter list (below chart, left column)

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| List section header ("ENGINES", "FILTERS") | 12px | 400 | 16px | 1.68px | Red Hat Mono |
| Engine list item name (RFdiffusion3 / BoltzGen / PXDesign) | 14px | **500** | 19.25px | normal | **twkEverett** |
| Engine list item short-code (diffusion / generative / transformer) | 11px | 400 | 14.6667px | 1.1px | Red Hat Mono |
| Filter list item name (Structural / Agreement / Physics / Selectivity / Dynamics / Developability) | 16px | 400 | 22px | normal | Geist |
| Filter list item short-code (Boltz-2 / ESMFold2 / PRODIGY / Boltz-2 ×8 / MD / ADMET) | 12px | 400 | 16.5px | 0.96px | Red Hat Mono |

#### Description panel — right column, per-item state (click "Isolate X")

Engine panels (name + description only, no metrics fields):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Heading (engine name, e.g. "RFdiffusion3") — rendered as `<a>` | 18px | 400 | 24.75px | normal | **Red Hat Mono** |
| Subtitle ("Generator · diffusion" / "Generator · generative" / "Generator · transformer") | 11px | 400 | 14.6667px | 1.54px | Red Hat Mono |
| Body description | 14px | 400 | 22.75px | normal | Geist |

Filter panels (heading + optional subtitle + compute badge + definition-list of fields — semantic `<dt>`/`<dd>`):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Heading (full name, e.g. "Structural confidence") — plain `<p>`, not a link | 18px | 400 | 22.5px | normal | **Geist** |
| Compute badge ("GPU" / "CPU" / "GPU · HEAVY" / "CPU · LIGHT") | 10px | 400 | 15px | 1px | Red Hat Mono |
| Subtitle callout (e.g. "ipSAE · primary gate" — **Structural filter only**, others omit it) | 10px | 400 | 13.3333px | 1.4px | Red Hat Mono |
| Field label (`<dt>`: "Models / Tools", "Key metrics", "Catches") | 10px | 400 | 13.3333px | 1.4px | Red Hat Mono |
| Field value (`<dd>`/`<a>`: Models/Tools value, Key metrics value) | 14px | 400 | 22.75px | normal | Geist |
| Field value (`<dd>`: Catches value — brighter color than the other two values, same metrics) | 14px | 400 | 22.75px | normal | Geist |

Default/idle panel (shown before any isolate interaction / between autoplay cycles):

| Element | font-size | font-weight | line-height | letter-spacing | font-family |
|---|---|---|---|---|---|
| Eyebrow label ("The design engine") | 11px | 400 | 14.6667px | 1.54px | Red Hat Mono |
| Tagline ("Generate → 6 orthogonal filters → shortlist → wet lab") | 18px | 400 | 24.75px | normal | Geist |
| Long-form paragraph ("The core gate follows the Overath architecture…") | 14px | 400 | 22.75px | normal | Geist |
| Helper microcopy ("Select an engine or filter for detail.") | 11px | 400 | 14.6667px | normal | Red Hat Mono |

**Important — heading font-family differs by item type.** Engine panel headings compute to **Red Hat Mono**; filter panel headings compute to **Geist**. Same 18px size, different family AND different line-height ratio (24.75px / 1.375 for engines vs 22.5px / 1.25 for filters at desktop — they converge to the same 1.375 ratio at mobile, see Responsive section). Don't assume one shared "panel heading" style — implement two.

---

### Font Families

Three families are in play in this section, confirmed via `getComputedStyle().fontFamily` AND `document.fonts.check(...)` (both returned `true` for all three at the sizes/weights used):

- **Geist** — `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` — body copy: intro paragraph, filter list item names, all description-panel body/field text (engine descriptions, filter Models/Tools & Key metrics & Catches values, filter panel headings, default-panel tagline/paragraph).
- **Red Hat Mono** — `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace` — every small uppercase/tracked micro-label: chart legends, axis labels, mini-legend, list section headers, engine/filter short-codes, engine panel heading + subtitle, filter compute badge + subtitle + dt field labels, default-panel eyebrow + helper line. This confirms the task brief's hypothesis — **yes**, the small uppercase labels are Red Hat Mono.
- **twkEverett** — `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif` — the H2 headline, **and** the engine list item names (RFdiffusion3/BoltzGen/PXDesign at 14px/500).

**Correction to the brief's "known site-wide facts":** twkEverett is *not* hero-headline-only. Computed styles show the Software section's H2 (class includes `text-headline-1 … tablet:text-headline-1-lg`) resolves to the twkEverett stack, matching the sitewide `h1`/`h3` samples in `docs/qa/styles.json`. I verified with `document.fonts.check('300 40px twkEverett')` → `true` and `document.fonts.ready` listing `twkEverett`/`twkEverett Fallback` as loaded FontFace entries — the font is actually self-hosted and rendering, not silently falling back to Geist. It also appears, distinctly, on the engine list item names at a much smaller size (14px/500) — a second, easy-to-miss usage. Any headline-tier text in this section (`text-headline-*`/`text-display*` utility classes) should be assumed display-font unless individually verified otherwise; the "hero only" assumption in the brief is incorrect and should be corrected in any shared notes.

**Weights actually observed in this section:** 300 (H2 only), 400 (everything else — the overwhelming default), 500 (engine list item names only). The sitewide global scale in `docs/qa/styles.json` lists 300/600 — **600 does not appear anywhere in the Software section** in my sampling; don't apply a semibold weight here without a specific new observation.

---

### Responsive Type Changes

Tested at 1440 (base), 1024, 768, 390. **The only breakpoint that matters for this section's typography is the custom `800px` "tablet" cutoff** (`--breakpoint-tablet: 800px` in `docs/qa/styles.json`) — 1440 and 1024 are pixel-identical for every element sampled (both ≥800px), and 768/390 are pixel-identical to each other (both <800px, and there is no additional `phone:`-tier reduction inside this section the way the hero H1 has one). Treat it as a single mobile/desktop pair, not four distinct breakpoints.

| Element | ≥800px (1440/1024) | <800px (768/390) |
|---|---|---|
| H2 headline | 40px / 300 / 46.4px | 30px / 300 / 34.8px |
| Intro paragraph | 18px / 30.96px | 18px / 30.96px (no change) |
| In-chart corner labels ("ENGINES"/"FILTERS"/"SHORTLIST", chart lane names) | 11px / 10px, visible | `display: none` — hidden entirely below 800px |
| List section header ("ENGINES"/"FILTERS") | 12px / 16px | 12px / 16px (no change) |
| Engine list item name | 14px / 500 / 19.25px | 16px / 500 / 22px |
| Engine list item short-code | 11px / 14.6667px / 1.1px | 12px / 16px / 1.2px |
| Filter list item name | 16px / 22px | 16px / 22px (no change) |
| Description panel — engine heading | 18px / 24.75px (1.375 ratio) | 20px / 27.5px (1.375 ratio — same ratio, size only) |
| Description panel — engine subtitle | 11px / 14.6667px / 1.54px | 12px / 16px / 1.68px |
| Description panel — filter heading | 18px / 22.5px (**1.25 ratio**) | 20px / 27.5px (**1.375 ratio — ratio also changes**, not just size) |
| Description panel — compute badge (GPU/CPU) | 10px / 15px / 1px | 11px / 16.5px / 1.1px |
| Description panel — filter subtitle / dt field labels | 10px / 13.3333px / 1.4px | 12px / 16px / 1.68px |
| Description panel — field values / body text | 14px / 22.75px (1.625 ratio) | 16px / 27.2px (1.7 ratio — ratio also changes) |

All directly re-measured at all 4 widths except the engine-panel mobile row, which was re-verified once at 390px on a dedicated tab (isolated from other agents' concurrent browser sessions — see note below) to confirm it follows the same token pattern as the filter panel.

**Tooling note:** this browser session is shared with sibling dimension agents (Layout/Colors/Spacing/Components) working the same section in parallel — viewport size and active tab shifted unexpectedly mid-task several times. I mitigated by pinning later reads to a dedicated tab (`tab-4`) and re-asserting `resize_window` immediately before each measurement. All values in this doc were captured with a verified `window.innerWidth` matching the stated breakpoint at read time.

---

### Text Treatments

- **Uppercase + tracked labels are the section's dominant motif.** Every Red Hat Mono micro-label uses `text-transform: uppercase` (source text is often mixed/lowercase, e.g. `"engines"`, `"Structural"`, `"The design engine"` — the visual all-caps is purely CSS). Letter-spacing clusters into a few clean em-based tokens that scale with font-size rather than fixed px:
  - **0.14em** — top chart legend, "100 → 10", engine-panel subtitle, filter dt field labels, filter subtitle callout (10px×1.4px, 11px×1.54px, 12px×1.68px are the same token at different base sizes).
  - **0.12em** — in-chart corner labels, chart axis engine names, chart filter axis labels, list section headers behave close to this band (11px×1.32px; the 12px list-header uses 1.68px which is actually the 0.14em token, not 0.12em — headers and corner-labels are NOT the same token despite similar look, confirm against source before merging into one CSS class).
  - **0.1em** — engine list short-code (11px×1.1px desktop, 12px×1.2px mobile).
  - **0.08em** — filter list short-code (12px×0.96px), chart mini-legend (10px×0.8px).
  - twkEverett and Geist text (headline, body, engine list names, filter list names, panel headings/values) use `letter-spacing: normal` throughout — tracking is exclusively a Red Hat Mono/uppercase-label device in this section.
- **No gradient text, no text-shadow** observed anywhere in this section.
- **Color is used as a secondary emphasis channel layered on the type scale**, not a substitute for it (full palette is the Colors agent's scope, flagging only what's needed to implement text correctly):
  - Each engine has a fixed identity accent applied to its name/heading when isolated: RFdiffusion3 = green `rgb(142,220,135)`, BoltzGen = blue `rgb(66,168,212)`, PXDesign = purple `rgb(182,140,242)`. Non-isolated engines fall back to muted `rgb(147,154,166)`.
  - Filter headings do **not** get a per-item accent color — always default-fg `rgb(201,212,228)` regardless of which filter is isolated.
  - Within a filter panel's field values specifically: a linked tool name (`<a>`, e.g. "Boltz-2", "ESMFold2-Fast", "mmseqs2", "Foldseek") is green `rgb(142,220,135)`; a plain Models/Tools or Key-metrics value is muted `rgb(147,154,166)`; the Catches value is brighter default-fg `rgb(201,212,228)` — same 14px/22.75px Geist metrics in all three cases, color only.
- **Semantic structure**: filter panels use a real `<dl>`/`<dt>`/`<dd>` definition list for the Models/Tools, Key metrics, and Catches fields. Engine panels use plain `<p>` tags (no dl) since they only ever have name + one description line. Build these as two distinct sub-components, not one generic "panel" with conditionally-hidden fields.
- **Tabular numbers**: all chart numeric counts (50/31/22/16/12/10) carry `tabular-nums` (fixed-width digits) — matters for the funnel-chart alignment during the particle animation.

---

### Exact Copy (verbatim)

Quoted exactly as read from computed `textContent`; the visual all-caps you'll see on the live labels below is CSS `text-transform: uppercase`, not the underlying source casing — source casing is preserved here.

**Headline / intro**
> "Software: Design binders with state-of-the-art AI"
> "Three AI models generate candidates, then six filters cut a hundred designs down to the ten most likely to work — about 35 minutes and $8 of compute per run."

**Chart**
- Top legend: "GENERATE → FILTER → SHORTLIST"
- Top-right counter: "100 → 10"
- Column corner labels: "engines" / "filters" / "shortlist" (last one green)
- Filter axis (count + label pairs, left to right): "50 STRUCTURAL", "31 AGREEMENT", "22 PHYSICS", "16 SELECTIVITY", "12 DYNAMICS", "10 DEVELOPABILITY" (source casing: "Structural","Agreement","Physics","Selectivity","Dynamics","Developability")
- Mini-legend: "passes" / "rejected" / "engine lanes"

**Engine list** (name — short-code — full aria-label description, all verified against on-screen panel text)
- RFdiffusion3 — diffusion — "De novo backbone diffusion: explores structural space in parallel with other engines."
- BoltzGen — generative — "Generative binder proposals conditioned on the resolved target structure."
- PXDesign — transformer — "Transformer-based design: sequence–structure co-design for peptide binders."

**Engine description-panel content** (heading / subtitle / body — captured by clicking each "Isolate [Engine]" button)

| Engine | Panel heading | Subtitle | Body |
|---|---|---|---|
| RFdiffusion3 | RFdiffusion3 | Generator · diffusion | De novo backbone diffusion: explores structural space in parallel with other engines. |
| BoltzGen | BoltzGen | Generator · generative | Generative binder proposals conditioned on the resolved target structure. |
| PXDesign | PXDesign | Generator · transformer | Transformer-based design: sequence–structure co-design for peptide binders. |

**Filter list** (name — short-code)
- Structural — Boltz-2
- Agreement — ESMFold2
- Physics — PRODIGY
- Selectivity — Boltz-2 ×8
- Dynamics — MD
- Developability — ADMET

**Filter description-panel content** (captured by clicking each "Isolate [Filter] filter" button — heading / compute badge / subtitle (Structural only) / Models·Tools / Key metrics / Catches)

1. **Structural** → heading: "Structural confidence" · badge: "GPU" · subtitle: "ipSAE · primary gate" · Models/Tools: "Boltz-2" · Key metrics: "ipSAE (primary), iPTM, pLDDT, refold RMSD, PAE" · Catches: "Designs that don't fold or form a coherent interface."
2. **Agreement** → heading: "Cross-model agreement" · badge: "GPU" · (no subtitle) · Models/Tools: "ESMFold2-Fast · 3-seed ensemble" · Key metrics: "Interface RMSD vs Boltz-2 pose" · Catches: "Boltz-2 hallucinations: e.g. a GLP-1R binder placed +22Å away."
3. **Physics** → heading: "Physics energetics" · badge: "CPU" · (no subtitle) · Models/Tools: "PRODIGY + FreeSASA" · Key metrics: "ΔG, buried ΔSASA, ΔG/ΔSASA" · Catches: "Shallow, nonspecific interfaces with no driving force."
4. **Selectivity** → heading: "Selectivity" · badge: "GPU" · (no subtitle) · Models/Tools: "Boltz-2 × 8 paralogs (mmseqs2 + Foldseek, 398-GPCR DB)" · Key metrics: "Δ-ipSAE ≥ 0" · Catches: "Binders that hit the whole receptor family."
5. **Dynamics** → heading: "MD simulation" · badge: "GPU · HEAVY" · (no subtitle) · Models/Tools: "Dynamic physics · membrane-embedded" · Key metrics: "Complex stability over time" · Catches: "Complexes that look right statically but fall apart dynamically."
6. **Developability** → heading: "ADMET / developability" · badge: "CPU · LIGHT" · (no subtitle) · Models/Tools: "Solubility · aggregation · half-life · immunogenicity · protease stability" · Key metrics: "Per-property developability flags" · Catches: "Peptides that don't survive the body."

**Default/idle panel** (shown pre-interaction / between autoplay cycles)
> Eyebrow: "The design engine"
> Tagline: "Generate → 6 orthogonal filters → shortlist → wet lab"
> Paragraph: "The core gate follows the Overath architecture: one DL confidence metric plus one orthogonal physicochemical descriptor, with cross-model agreement as the false-positive filter. Filters 1–4 are the fast core (<1 hr, <$7, mostly CPU). MD and ADMET are deeper validation that runs on the survivors."
> Helper: "Select an engine or filter for detail."

No text was unreadable or cut off — every string above was read directly from `element.textContent`, not transcribed from a screenshot.
