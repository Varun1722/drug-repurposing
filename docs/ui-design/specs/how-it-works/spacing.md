## Spacing — How-it-works

> Section: `#how-it-works` ("Research Agent" / literature-agent step list). Measured live at
> `https://ai.bio.xyz/` with `getComputedStyle()` + `getBoundingClientRect()`, cross-checked against
> the static capture in `docs/site-manifest.json` (section index 14) and `docs/qa/styles.json`.
> All values below are **computed pixels**, not source rem/utility guesses.

### Section Container

| Property | 1440px (desktop) | 1024px | Notes |
|---|---|---|---|
| Section padding top/bottom | **96px** | 96px | `py-14 phone:py-16 tablet:py-24` → `tablet:py-24` active ≥800px |
| Section padding left/right | **16px** | 16px | `px-3 tablet:px-8 lg:px-4` → `lg:px-4` active ≥1024px |
| Inner container max-width | `max-w-[1440px]` (class), **1408px effective** | 992px | `mx-auto w-full max-w-[1440px]`. The 1440 cap never actually binds at a 1440px viewport — the section's own 16px side padding already constrains content to `viewport − 32px`, so effective content width = 1408px, not 1440px. Builder note: don't assume 1440px content width just because that's the `max-w-*` value. |
| Section absolute top / height | top ≈ 6011px, height **1384.47px** | — | Confirms the task brief's "~1500px" estimate was in the right ballpark; actual is 1384px at 1440px viewport (measured top differs from the brief's 5869 estimate because it depends on how much content rendered above it — not a spacing discrepancy). |

**Column proportions** (2-col CSS grid, `grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16`):

| Viewport | Sticky panel col | Gap | Step-list col | Ratio check |
|---|---|---|---|---|
| 1440px | **640px** | **64px** | **704px** | 640:704 = 1:1.1 exactly (640+64+704=1408 ✓) |
| 1024px | 441.9px | 64px | 486.1px | 441.9:486.1 = 1:1.1 exactly (+64=992 ✓) |
| <800px (stacked) | 100% (full width) | 24px (row-gap) | 100% (full width) | single column — see Responsive section |

The column split is a **1fr : 1.1fr** grid-template (`minmax(0,1fr) minmax(0,1.1fr)`), i.e. the step-list column is deliberately ~9.5% wider than the sticky panel (52.4% vs 47.6% of the combined column space, gap excluded). Do not build this as a 50/50 split.

### Component Spacing

| Component | padding | margin | gap |
|---|---|---|---|
| Sticky panel (headline+paragraph+button wrapper) | 0 | — | (see rows below — no flex/grid gap; spacing is per-child `margin-top`) |
| → Headline (`h2`) → Paragraph (`p`) | — | `margin-top: 16px` on the `p` (`mt-3 tablet:mt-4`) | — |
| → Paragraph → Button wrapper (`div.mt-6`) | — | `margin-top: 24px` on the wrapper (`mt-6`, no responsive variant) | — |
| **"Learn more" button** (`a`, pill) | **`0px 16px`** (`px-5 tablet:px-4`) — vertical centering comes from fixed `height: 44px` (`tablet:h-11`) + flex `items-center`, not vertical padding | 0 | `gap: normal` (single text node, no icon) |
| Step block header row (number `span` + title `h3`) | 0 | 0 | **`gap: 32px`** (`gap-4 phone:gap-5 tablet:gap-8`) between the "01" mono label and the `h3` title |
| → Header row → body-copy wrapper (**title-to-body gap asked for**) | — | **`margin-top: 16px`** on body wrapper (`mt-3 tablet:mt-4`) | — |
| → Body copy (`p`) → diagram graphic | — | `margin-top: 24px` on diagram wrapper (`mt-4 tablet:mt-6`) | — |
| Step `<li>` itself (**vertical gap BETWEEN consecutive steps**) | **`32px 0px`** each side (`py-4 tablet:py-8`); first item: `0px 0px 32px` (`first:pt-0`, `first:border-t-0`) | 0 | `ol` itself has `gap: normal` — inter-step spacing is 100% padding-driven, not a flex/grid gap |

**How the 64px inter-step gap is built:** the `<ol>` is `flex flex-col` with **no gap** — each `<li>` carries `border-t` + `py-8` (32px top **and** bottom, ≥800px). Consecutive `<li>` boxes sit flush (0px between boxes), so the visual gap between step N's body content and step N+1's title = **32px (N's bottom padding) + 32px (N+1's top padding) = 64px**, with a 1px `border-t` line sitting exactly on the seam, 32px into that gap from the top. The first `<li>` has `first:border-t-0 first:pt-0`, so it starts flush with no leading gap.

**Body-copy indent:** the body wrapper carries `padding-left: 53.216px` (`pl-[calc(2rem+2ch)]`, ≥800px) to align the body paragraph under the `h3` title rather than under the "01" number — an arbitrary calc value, not on the standard spacing scale. Mobile equivalent is `41.216px` (`calc(1.25rem+2ch)`).

**Per-step content height (why the 5 steps are almost perfectly even despite not using a fixed height):**

| Step | `<li>` height | Breakdown |
|---|---|---|
| 01 Plan (first) | **212.09px** | 0 border + 0 pad-top + 180.09 content + 32 pad-bottom |
| 02 Search | **245.09px** | 1 border + 32 pad-top + 180.09 content + 32 pad-bottom |
| 03 Analyze | 245.09px | same breakdown |
| 04 Synthesize | 245.09px | same breakdown |
| 05 Discover | 245.09px | same breakdown |

Content block (180.09px, identical across all 5 steps) = header row `33px` (h3 line-height) + `16px` gap + body copy `23.09px` (one line at this column width) + `24px` gap + diagram graphic `84px` (fixed-height SVG, not content-driven). **This is deliberate, not coincidental** — steps 2–5 are pixel-identical in height because the copy was written to wrap to exactly one line at 704px column width and the diagrams are fixed-size. Only step 1 differs (−33px, from the missing top border+padding). Total: 212.09 + 245.09×4 = 1192.45px ≈ measured `<ol>` height (1192.47px) ✓, and 1192.47 + 96×2 padding = 1384.47px ✓ matches the measured section height exactly.

**Builder implication:** each step needs **~245px of scroll-track** (212px for the first), not an even ~300px/step as the 1500px/5 approximation would suggest — plan scroll-linked reveal thresholds (if any) off these real per-step heights, not an even split.

**Sticky offset:** `tablet:top-[74px]` = nav height (`50px`, from `docs/qa/styles.json` → `elements.nav.height`) + `24px` — i.e. the sticky offset is exactly nav-height + one `gap-6` (24px) spacing token, not an arbitrary number.

### Spacing Scale Detected

Unique computed px values found in this section, ascending (≥800px / tablet+ profile, which covers both 1440px and 1024px identically):

```
16px, 24px, 32px, 44px, 53.216px, 64px, 96px
```

(16 = header-title gap component / button padding / section side padding; 24 = paragraph→button gap, body→diagram gap, sticky-offset increment; 32 = header-row number↔title gap, per-side step padding; 44 = button height; 53.216 = arbitrary calc indent, not on scale; 64 = grid column-gap, total inter-step gap; 96 = section top/bottom padding.)

Mobile-only values (phone: profile, <800px — see Responsive section for the full set):

```
12px, 20px, 41.216px, 50px
```

Combined unique set across all tested breakpoints, ascending:

```
12px, 16px, 20px, 24px, 32px, 41.216px, 44px, 50px, 53.216px, 64px, 96px
```

All non-arbitrary values are exact multiples of Tailwind's default 4px base unit (`--spacing: .25rem` in `docs/qa/styles.json`) — this section does not introduce any custom spacing tokens beyond the two `calc(<rem>+2ch)` indents.

### Responsive Spacing Changes

Checked at 1024px, 768px, and 390px (live `getComputedStyle`). The layout has exactly **two spacing profiles**, split at the custom `tablet` breakpoint (800px, confirmed in `site-manifest.json` → `breakpoints: [799, 800, 1024]`) — 1024px and 1440px are pixel-identical; 768px and 390px are pixel-identical to each other:

| Property | 1024px (= 1440px) | 768px (= 390px) |
|---|---|---|
| Section padding | 96px / 16px | **64px / 12px** (`phone:py-16` / base `px-3`) |
| Grid layout | 2-col grid, `gap: 64px` (column-gap) | **1-col, `gap: 24px`** (becomes row-gap — the base `gap-6`, not `tablet:gap-16`) |
| Sticky panel `position` | `sticky`, `top: 74px` | **`static`** (confirmed: `tablet:sticky tablet:top-[74px]` doesn't apply below 800px — panel stacks inline in normal flow, with the 24px grid row-gap becoming the visible space between panel and step list) |
| Headline (`h2`) font-size / line-height | 40px / 44px | 30px / 33px (loses `tablet:text-headline-1-lg`) |
| Headline→paragraph gap | 16px (`tablet:mt-4`) | **12px** (base `mt-3`) |
| Paragraph→button gap | 24px (`mt-6`) | 24px (unchanged — no responsive variant) |
| Button padding | `0px 16px` (`tablet:px-4`) | **`0px 20px`** (base `px-5`) |
| Button height | 44px (`tablet:h-11`) | **50px** (base `h-[50px]`) |
| Button width | auto (115.4px, hugs content) | **`w-full`** — 100% of container (744px @768, 366px@390) |
| Step `<li>` padding (per side) | 32px (`tablet:py-8`) → 64px total gap | **16px** (base `py-4`) → **32px total gap** |
| Header-row number↔title gap | 32px (`tablet:gap-8`) | **20px** (`phone:gap-5`) |
| Header-row alignment | `align-items: center` | **`align-items: flex-start`** (number sits top-aligned with the title, not vertically centered) |
| Header→body gap | 16px (`tablet:mt-4`) | 12px (base `mt-3`) |
| Body-copy left indent | 53.216px | **41.216px** (`phone:pl-[calc(1.25rem+2ch)]`) |

Notes:
- A third, narrower "phone" tier exists below ~400px (bisected live: `gap-5`/20px still active at 400px, reverts to base `gap-4`/16px at 320px), but it does not add any spacing changes beyond what's already listed — 768px and 390px produced byte-identical computed values for every property above, so the 390px test point already covers this section's mobile floor. Only text-wrap-driven content heights differ between 768 and 390, not the structural padding/margin/gap tokens.
- Because the sticky panel becomes `static` below 800px, "sticky panel width vs step-list width" stops being a meaningful ratio below tablet — both stack at 100% container width, separated by the 24px row-gap.
- The clone project (`clone/src/app/globals.css`) does not yet define custom `tablet`/`phone` breakpoints or use any `tablet:`/`phone:` variants anywhere in `src/` (confirmed via search) — these must be added to `@theme` (e.g. `--breakpoint-tablet: 50rem;` for 800px) before this section's responsive classes can be authored 1:1.

### Tailwind Mapping

Tailwind v4 default scale (`--spacing: 0.25rem` = 4px/unit) covers every value in this section except the two calc() indents. Clone uses stock Tailwind v4 with no spacing overrides in `globals.css`, so these map 1:1:

| Exact value | Tailwind utility | Used for |
|---|---|---|
| 12px | `p-3` / `px-3` / `mt-3` | mobile section side padding; headline→paragraph gap (mobile) |
| 16px | `p-4` / `px-4` / `mt-4` / `gap-4` | section side padding (≥1024px); button padding (≥800px); headline→paragraph gap (≥800px); header→body gap (≥800px); header-row gap (base, <400px) |
| 20px | `px-5` / `gap-5` | button padding (mobile); header-row gap (≥400px, <800px) |
| 24px | `mt-6` / `gap-6` | paragraph→button gap (all breakpoints); grid gap (stacked, <800px); body→diagram gap (≥800px) |
| 32px | `py-8` / `gap-8` | per-side step padding (≥800px, → 64px total inter-step gap); header-row number↔title gap (≥800px) |
| 44px | `h-11` | button height (≥800px) |
| 50px | `h-[50px]` (arbitrary — no bare utility hits 50px) | button height (mobile) |
| 56px | `py-14` | section padding base value — **never observed active**; superseded by `phone:py-16` at every tested width down to 390px |
| 64px | `py-16` / `gap-16` | section top/bottom padding (mobile, `phone:py-16`); grid column-gap (≥800px, `tablet:gap-16`) |
| 96px | `py-24` | section top/bottom padding (≥800px, `tablet:py-24`) |
| 41.216px | `pl-[calc(1.25rem+2ch)]` | body-copy indent (mobile) — arbitrary value, not on scale |
| 53.216px | `pl-[calc(2rem+2ch)]` | body-copy indent (≥800px) — arbitrary value, not on scale |
| 74px | `top-[74px]` | sticky offset (≥800px) — arbitrary value; equals `nav height (50px) + gap-6 (24px)` |
| pill (9999px) | `rounded-full` → maps to clone's `--bios-radius-pill` | "Learn more" button radius (not sm/md/lg/xl — full pill, out of scope for this section's `--bios-radius-*` sm–xl set) |

Full class strings as used on the live site (for direct reuse in the clone, same Tailwind major version):
- Section: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`
- Container: `mx-auto w-full max-w-[1440px]`
- Grid: `grid items-start gap-6 tablet:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] tablet:gap-16`
- Sticky panel: `tablet:sticky tablet:top-[74px]`
- Paragraph: `mt-3 max-w-md text-body text-[var(--rl-fg-secondary)] tablet:mt-4`
- Button wrapper: `mt-6`
- Button: `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4`
- Step `<li>`: `border-t border-[color:var(--rl-border)] py-4 first:border-t-0 first:pt-0 tablet:py-8`
- Header row: `flex items-start gap-4 phone:gap-5 tablet:items-center tablet:gap-8`
- Body wrapper: `mt-3 max-w-2xl pl-0 phone:pl-[calc(1.25rem+2ch)] tablet:mt-4 tablet:pl-[calc(2rem+2ch)]`
- Diagram wrapper: `mt-4 w-full max-w-[260px] tablet:mt-6 tablet:max-w-[360px]`
