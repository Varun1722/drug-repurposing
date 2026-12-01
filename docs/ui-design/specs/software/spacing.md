## Spacing — Software

> Source: live `getComputedStyle()` / `getBoundingClientRect()` reads on https://ai.bio.xyz/ `#software`
> (viewport 1440×900 unless noted). Cross-checked against `docs/qa/styles.json` → `spacing_scale`.
> Tailwind spacing unit on this site is `--spacing: .25rem` (4px), i.e. utility `N` = `N*4px`.

### Section Container

`<section id="software">` classes: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`

| Property | Mobile <~phone (inferred from class, not empirically hit) | ≥phone, <800px (390 & 768 tested) | 800–1023px tablet band (inferred from class — no width in this band was tested directly) | ≥1024px lg (1024 & 1440 tested) |
|---|---|---|---|---|
| padding-top / bottom | 56px (`py-14`) | 64px (`phone:py-16`) | 180px (`tablet:py-45`) | 180px (unchanged — same class, no `lg:` override) |
| padding-left / right | 12px (`px-3`) | 12px (`px-3`) | 32px (`tablet:px-8`) | **16px** (`lg:px-4` overrides the tablet value) |

- Inner container: `div.mx-auto.w-full.max-w-[1440px]` — max-width **1440px**, no additional padding/margin of its own (`padding: 0`, `margin-left/right: 0`); horizontal inset comes entirely from the section's own `px-*`. At 1440px viewport the inner container renders at **1408px** wide (1440 − 16×2).
- Confirmed via direct measurement at 1440px: `paddingTop/Bottom: 180px`, `paddingLeft/Right: 16px`.

### Component Spacing

| Component | padding | margin | gap |
|---|---|---|---|
| Headline+paragraph grid (`div.grid` wrapping h2 + p) | — | — | column-gap **64px** (`lg:gap-x-16`; 48px `gap-x-12` below 1024px) · row-gap **20px** (`tablet:gap-y-5`; 12px `gap-y-3` below 800px) |
| H2 headline | — | `0` | — |
| Paragraph wrapper (`div.flex.flex-col.gap-6`) | — | — | 24px (`gap-6`) — only one `<p>` present, so this gap does not currently render visually; reserved for a second paragraph |
| Headline-pair → chart block | — | margin-top **80px** (`tablet:mt-20`; 32px `mt-8` below 800px) | — |
| Chart container → engines/filters+description row | — | — | **40px** (`tablet:gap-10`; 24px `gap-6` below 800px) — both are children of one `flex flex-col` wrapper |
| **Chart outer container** (`div.rounded-[6px].border.p-4.tablet:p-5`) | **20px** all sides (`tablet:p-5`; 16px `p-4` below 800px) | — | border-radius 6px, `border` 1px `rgba(255,255,255,.1)` |
| Chart header row ("GENERATE → FILTER → SHORTLIST" / "100 → 10") | — | margin-bottom **16px** (`mb-4`) to canvas | internal gap 16px, `justify-content: space-between` |
| Chart canvas/overlay area | — | `-4px` each side (`-mx-1`, intentional bleed past the box's own padding) | height `min(360px, …)` at desktop, `min(300px,46vw)`/300px at mobile |
| Chart column headers ("ENGINES"/"FILTERS"/"SHORTLIST") | — | positioned `top: 6%` of the 360px canvas area (≈21.6px) | — |
| Chart engine rows (canvas hover zones for RFdiffusion3/BoltzGen/PXDesign) | row height 50.4px | — | **≈18px** vertical pitch between rows — canvas/JS-computed (percentage-based `top`/`translate`), not a Tailwind gap token |
| Chart filter-tick columns (Structural…Developability number+label) | — | number→label gap **4px** (`mt-1`) | **≈178px** horizontal pitch between the 6 columns at 1440px — canvas/JS-computed (evenly distributed across the plot width), not a fixed gap token |
| Chart legend row ("passes · rejected · engine lanes") | — | `bottom: 8px` (`bottom-2`), `left: 16px` (`tablet:left-4`; 12px `left-3` below 800px) from canvas edges | gap **12px** horizontal / **4px** vertical wrap (`gap-x-3 gap-y-1`) |
| **Engines-list items** (RFdiffusion3 / BoltzGen / PXDesign rows) | 6px top/bottom (`tablet:py-1.5`; 12px `py-3` + 44px min-height + top border below 800px) | `0` between rows (rows are flush/contiguous — the rhythm comes from padding+line-height, not a gap) | internal 16px (`tablet:gap-4`) between the name/type block and the right-aligned category badge |
| **Filters-list items** (6 rows: Structural…Developability) | same as engines-list items: 6px top/bottom at desktop, contiguous rows | `0` between rows | internal 16px (`tablet:gap-4`) between name/model and right-aligned metric badge |
| "ENGINES" / "FILTERS" label row (accordion header, static label at desktop) | 0 horizontal at desktop (`tablet:px-0`; 12px `px-3` at mobile) | — | min-height 48px (`min-h-12`) |
| Label row → its list | — | margin-top **16px** (`mt-4`, on the `<ul>`) | — |
| **Engines-list block → Filters-list block** (gap within left column) | — | — | **24px** (`tablet:gap-6`; 16px `gap-4` below 800px) |
| **List column ↔ Description panel column** (the two grid columns) | — | — | **48px** (`tablet:gap-x-12`) column-gap at ≥800px; below 800px the grid becomes single-column and the two stack with **40px** row-gap (`gap-y-10`) instead |
| **Description panel** (`div.rounded-[6px].border.bg-panel.p-4`) | **16px** all sides (`p-4`, not responsive) | — | — |
| Description panel: heading row (title+subtitle vs. compute badge) | — | — | 16px (`gap-4`), `justify-content: space-between`, `align-items: flex-start` |
| Description panel: title → subtitle ("Structural confidence" → "ipSAE · primary gate") | — | margin-top **4px** (`mt-1`) | — |
| Description panel: heading block → divider rule | — | divider `my-4` = **16px** top **and** bottom (1px height line) | — |
| Description panel: **MODELS/TOOLS → KEY METRICS → CATCHES** (the `<dl>` of blocks) | — | — | **16px** (`gap-4`, flex-col) between each block |
| Description panel: each block's label → value ("Models / Tools" → "Boltz-2", etc.) | — | margin-top **4px** (`mt-1`) | — |
| Description panel: "GPU" compute badge | 4px top/bottom (visible padding on the pill) | — | — |

### Spacing Scale Detected

Ascending, in px (Tailwind-token values found in this section):

**4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 56, 64, 80, 180**

Non-token, canvas/JS-computed rhythms observed inside the chart (do not force these into fixed gap utilities — replicate via even distribution / percentage math instead):
- ~18px vertical pitch between the 3 engine hover-rows
- ~178px horizontal pitch between the 6 filter-tick columns at 1440px (scales with container width — it's `plotWidth / 5` between 6 evenly-spaced points, not a fixed px gap)

Cross-check against `docs/qa/styles.json` → `spacing_scale`: this section reuses the same family the rest of the site uses (`8px`, `12px`, `16px`, `40px 16px`, `96px 16px`, gaps `4px/6px/8px/12px/16px`), plus two larger values specific to this section's generous section padding (`80px`, `180px`) not seen in the smaller sampled elements.

### Responsive Spacing Changes

Two effective breakpoints govern this section: a **custom `tablet` breakpoint at 800px** (`--breakpoint-tablet: 800px`), and standard Tailwind **`lg` at 1024px**. A third, smaller "phone" step bumps section vertical padding once between the smallest sizes and 767px.

Tested at 1440 (baseline above), 1024, 768, and 390 — confirmed live via `resize_window` + `getComputedStyle`:

| Property | 390px | 768px | 1024px | 1440px |
|---|---|---|---|---|
| Section padding-top/bottom | 64px | 64px | **180px** | 180px |
| Section padding-left/right | 12px | 12px | **16px** | 16px |
| Headline/paragraph grid columns | 1 col (stacked) | 1 col (stacked) | 2 col | 2 col |
| Headline/paragraph column-gap | 48px | 48px | 64px | 64px |
| Headline/paragraph row-gap | 12px | 12px | 20px | 20px |
| Headline-pair → chart margin-top | 32px | 32px | 80px | 80px |
| Chart-block → list/description gap | 24px | 24px | 40px | 40px |
| Chart container padding | 16px | 16px | 20px | 20px |
| List/description grid | 1 col, row-gap 40px | 1 col, row-gap 40px | 2 col, column-gap 48px, row-gap 0 | 2 col, column-gap 48px, row-gap 0 |
| Engines-list ↔ Filters-list gap | 16px | 16px | 24px | 24px |
| Engines/Filters list rendering | single combined accordion panel (`listCol` mobile child, `p-4`=16px, hidden ≥tablet) | same as 390 | two separate `<section>` blocks, borders removed, static labels | same as 1024 |
| List row vertical padding | 12px (`py-3`) + 44px min-height + top border | same as 390 | 6px (`py-1.5`), no border, no min-height clamp | same as 1024 |

Key takeaway for the builder: **everything in this section snaps to its desktop values already at 1024px** — the only property that changes between 1024 and 1440 is column *widths* (content reflow), not padding/margin/gap. All the responsive branching happens at the 800px `tablet:` breakpoint (plus one `lg:` bump at 1024px for section horizontal padding and the headline-pair column-gap, both of which land on the same final value as everything else tested at 1024px and up).

### Tailwind Mapping

| Exact value | Tailwind utility | Where used |
|---|---|---|
| 4px | `gap-1` / `mt-1` | description-panel title→subtitle, dt→dd, chart number→label |
| 6px | `py-1.5` | engines/filters list-row vertical padding (desktop) |
| 8px | `bottom-2` | chart legend offset from canvas bottom |
| 12px | `px-3` / `gap-x-3` / `left-3` / `gap-y-3` | section h-padding (mobile), legend item gap, headline-pair row-gap (mobile) |
| 16px | `p-4` / `gap-4` / `mt-4` / `mb-4` / `left-4` | description panel padding, list-row internal gap, label→list margin, chart header→canvas margin, legend left offset (desktop) |
| 20px | `p-5` / `gap-y-5` | chart container padding (desktop), headline-pair row-gap (desktop) |
| 24px | `gap-6` | engines-list↔filters-list gap (desktop), paragraph-wrapper gap, chart-block↔list gap (mobile) |
| 32px | `px-8` / `mt-8` | section h-padding (tablet, pre-lg), headline-pair→chart margin (mobile) |
| 40px | `gap-10` / `gap-y-10` | chart-block↔list gap (desktop), list↔description stack gap (mobile) |
| 48px | `gap-x-12` | headline-pair column-gap (mobile), list-column↔description-column gap (desktop) |
| 56px | `py-14` | section v-padding (smallest mobile) |
| 64px | `py-16` / `gap-x-16` | section v-padding (phone), headline-pair column-gap (desktop/lg) |
| 80px | `mt-20` | headline-pair→chart margin (desktop) |
| 180px | `py-45` | section v-padding (desktop, ≥800px) |

Non-token (build with flex/absolute-position math, not a gap utility):
- `-mx-1` (−4px) canvas bleed past the chart container's own padding
- ~18px engine-row pitch and ~178px filter-column pitch inside the canvas overlay — both computed from container height/width divided evenly, not literal spacing classes

Note for the builder: this site's Tailwind `--spacing` base unit is **4px** (not the default 0.25rem-as-generic-rem — confirmed identical value), so any `N` utility not listed above (e.g. an odd value you spot elsewhere) is simply `N*4px`.
