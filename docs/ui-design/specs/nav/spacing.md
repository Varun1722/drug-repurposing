## Spacing — Nav

> Unit `nav` (`#hero > nav`). Sources: `docs/qa/sections/nav/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `shot-*-r0.png`,
> plus my own isolated-Playwright measurements of the live site (width sweep 320→1600, drawer opened at 390/768/799/360, scroll states, CSS-rule dump).
> All px are computed values. Paths `r0.*` are from the extraction; **`drawer.*` paths are mine** (the drawer is not in the closed-state extraction — it mounts on click).
> Scratch data: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/nav-spacing/` (`sweep.json`, `drawer-{390,768,799,360}.{json,html,png}`).

### Breakpoints that drive nav spacing (read first)

| Variant | Live compiled CSS (verified) | Effect on nav |
|---|---|---|
| `tablet:` | `@media (min-width: 800px)` | **The hamburger ↔ inline-links flip is at exactly 800px** (799 = hamburger, 800 = links; swept). NOT 1024 — `docs/RECON.md` ("below the ~1024px breakpoint") is wrong for the switch. |
| `lg:` | `@media (min-width: 1024px)` (stock) | Only tightens paddings (logo `pl` 32→16, link `px` 12→24, CTA-wrapper `pr` 32→16). Does not flip layout. |
| `phone:` | **`@media (min-width: 390px)`** — 31 rules compiled under it; **none** under `max-width` | Nav uses it once: `phone:text-body` on "Try BIOS". See Flags — this contradicts README + `clone/src/app/globals.css`. |

### Section container

Bar: `fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` (r0). No padding, no margin. Height is **50px at every width and scroll offset** (re-verified at scrollY 0/200/2000/6000: `top:0`, `h:50`, bg `rgb(10,10,10)`, shadow unchanged — no scroll-triggered spacing/style change).
Inner wrapper (r0.0): `relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]` — **no padding of its own**; horizontal gutters are carried by the first/last children (below). Below 800 there is no max-width (`w-full` only). At ≥800 it is capped at 1440 and centred (at a 1600 viewport: wrapper x=80, w=1440, bar bg still spans the full 1600).

| | 1440 | 1024 | 768 | 390 | class producing it |
|---|---|---|---|---|---|
| Bar padding T/B | 0 | 0 | 0 | 0 | none |
| Bar height | 50 | 50 | 50 | 50 | `h-[50px]` |
| Left gutter (logo link `padding-left`) | **16** | **16** | **12** | **12** | `pl-3 tablet:pl-8 lg:pl-4` (800–1023 = 32) |
| Right gutter (CTA wrapper `padding-right`) | **16** | **16** | **0** | **0** | `tablet:pr-8 lg:pr-4` (base 0; 800–1023 = 32) |
| Inner wrapper max-width | 1440 (not binding; w=1440) | none binding (w=1024) | none | none | `tablet:max-w-[1440px]` |
| Inner wrapper width | 1440 | 1024 | 768 | 390 | `w-full` |

The **800–1023** profile (not among the four screenshot widths, but a real range): logo `pl` 32, links `px` 12, CTA-wrapper `pr` 32.

### Component spacing

Horizontal padding is the whole story — every direct child is `h-full` (50px) and content is vertically centred by `items-center`; there is **no vertical padding anywhere in the bar**. Dividers are **1px `border-right`s produced by `divide-x divide-white/10`** (Tailwind v4: `border-inline-end-width:1px` on every child except the last; box-sizing is border-box so the 1px is *inside* the item's width). Colour rgba(255,255,255,0.1).

| Component (path) | padding | margin | gap | class string (verbatim) |
|---|---|---|---|---|
| Bar (r0) | 0 | 0 | — | `fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` |
| Inner wrapper (r0.0) | 0 | 0 (`mx-auto`) | none | `relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]` |
| Left cluster (r0.0.0) | 0 | 0 | none (dividers only) | `flex h-full items-center divide-x divide-white/10` |
| Logo link (r0.0.0.0) | 1440/1024: `0 24 0 16`; 768/390: `0 24 0 12` (800–1023: `0 24 0 32`) + 1px border-right | 0 | **10px** (`gap-2.5`) between mark and wordmark | `flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4` |
| → Mark svg (r0.0.0.0.0) | 0 | 0 | — | `h-5 w-auto` → 18.125×20 at (x=pad-left, y=15) |
| → Wordmark svg (r0.0.0.0.1) | 0 | 0 | — | `h-4 w-auto` → 74.969×16 at (x=pad-left+18.125+10, y=17) |
| Links wrapper (r0.0.0.1) | 0 | 0 | none (dividers) | `hidden h-full items-center divide-x divide-white/10 tablet:flex` (display:none <800) |
| Nav link ×7 (r0.0.0.1.0–.6) | `0 24` (≥1024) / `0 12` (800–1023); + 1px border-right on first 6 (not Contact) | 0 | — | `flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6` |
| CTA wrapper (r0.0.1) | `0 16 0 0` (≥1024) / `0 32 0 0` (800–1023) / `0` (<800) | `margin-left:auto` → 344.578 @1440, 0 @1024, 455.016 @768, 77.016 @390 | — | `ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4` |
| "Try BIOS" CTA (r0.0.1.0) | `0 20` at all widths | 0 | — | `flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body` |
| Hamburger wrapper (r0.0.2) | 0 | 0 | — | `tablet:hidden` (display:block <800; none ≥800) |
| Hamburger button (r0.0.2.0) | 0 | 0 | — | `relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]` |
| → Icon svg (r0.0.2.0.0) | 0 | 0 | — | attrs `width=20 height=20 viewBox="0 0 20 20"`, stroke 1.5, round caps. Open: 3 lines x 3→17 at y=6/10/14 (4px pitch). Close (aria-expanded=true): X from (5,5)-(15,15) and (15,5)-(5,15) |

**Drawer** (measured by clicking the button at 390×844 and 768×1024; identical at 799×900 and 360×640 except where noted). Rendered inside `div.tablet:hidden` (r0.0.2), `role="dialog" aria-modal="true" aria-label="Mobile navigation"`, id `mobile-nav`.

| Component (path) | padding | margin | gap | class string (verbatim) |
|---|---|---|---|---|
| Panel (`drawer`) | 0 | 0 | — | `fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]` → x=0,y=50,w=viewport,h=viewport−50 (794 @390×844; 974 @768×1024) |
| Drawer `<nav aria-label="Mobile">` (`drawer.0`) | **36 24 28 24** (T R B L) | 0 | none | `flex min-h-full flex-col px-6 pb-7 pt-9` |
| Link list (`drawer.0.0`) | 0 | 0 | none (rows carry own padding+border) | `flex flex-col` |
| Link row ×6 (`drawer.0.0.i`) | `16 0` (T/B), + `border-b` 1px white/10 | 0 | — | `group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` |
| → Row inner (`…i.0`) | 0 | 0 | **16px** (`gap-4`) label ↔ "/" | `flex min-w-0 items-center justify-between` + `gap-4` |
| → Label span | 0 | 0 | — | `min-w-0 break-words` |
| → "/" glyph span | 0 | 0 | — | `font-mono text-body text-white/28 transition-transform group-hover:translate-x-1` (8.41×23.09, right edge at panel-right−24; hover shifts **4px** right) |
| Bottom block (`drawer.0.1`) | `40 0 0 0` | `margin-top:auto` → 225.203 @390×844, 324.578 @768×1024, 28.703 @360×640, 200.578 @799×900 (derived) | — | `mt-auto pt-10` |
| "Direct" label `p` | 0 | `0 0 12` | — | `mb-3 font-mono text-label-mono uppercase text-white/35` (11px / lh 14.3px, box h 14.3) |
| "Contact" pill (`a`) | `0 20` + 1px border | 0 | — | `inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none` → 44px tall, full content width (342 @390, 720 @768) |

Drawer rows are the 6 links Software, Hardware, Research Agent, Blog, Atlas, Developers (**no Contact row** — Contact is only the bottom pill).

### Vertical rhythm

**Closed bar (1440, and same at every width).** It is one 50px row — no stacked blocks:
1. Bar `y 0 → 50`, with the 1px hairline occupying `y 49 → 50` (inset box-shadow — paints over content, takes no layout space).
2. Every child is `h-full` = 50px, so the dividers and the CTA's `#edecec` fill run the full `y 0 → 50`.
3. Centred content (from `items-center`, not margins): mark `y 15 → 35` (15px above/below), wordmark `y 17 → 33` (17px above/below), single-line link/CTA text line-box `y 13.45 → 36.55` (line-height 23.1px at `text-body` 14px/1.65), hamburger icon `y 15 → 35`.
4. Two-line "Research Agent" (only when squeezed; see Flags): line-boxes 2 × 23.1 = 46.2px, so `y 1.9 → 48.1` inside the 50px item — it still fits, bar height never changes.
5. Page: the bar **overlays** the page; `#hero` has `padding-top:0` and starts at page y=0 — there is **no spacer** under the fixed bar. Downstream sticky offsets use nav height + 24 (`top-[74px]`, see how-it-works spec).
6. Anchor jumps: `html` has `scroll-behavior:smooth`, `scroll-padding-top:auto`, and target sections have `scroll-margin-top:0px`. Measured: clicking `/#software` from the top ends with `#software` `getBoundingClientRect().top = 0` — the section's first 50px sit *under* the bar (no compensation). [Hardware / Research Agent landed mid-smooth-scroll at my 1.8s sample; they have the same 0px margin CSS, final offset UNVERIFIED but expected 0.]

**Drawer (390×844; y in viewport px).**
1. Bar `0 → 50` (stays visible above the drawer; bar z-30 vs drawer z-20).
2. Drawer panel top `50`; `pt-9` (36) → first row top `86`.
3. Six rows, each 65.75 tall (`py-4` 16 + line-height 32.76 + `py-4` 16 + 1px border): tops 86, 151.75, 217.5, 283.25, 349, 414.75; list ends `480.5`.
4. Flexible gap (`mt-auto` on the bottom block): **225.2px** (derived: 794 − 36 − 394.5 − 40 − 14.3 − 12 − 44 − 28). Collapses to 0 when the viewport is too short; panel then scrolls (`overflow-y-auto` + `min-h-full`).
5. Bottom block top `705.7`; `pt-10` (40) → "Direct" label `745.7 → 760`; `mb-3` (12) → Contact pill `772 → 816` (h 44); `pb-7` (28) → panel bottom `844`.
At 768×1024: row height 79.19 (font 44px → lh 46.2), tops 86, 165.19, 244.38, 323.56, 402.75, 481.94; list ends 561.13; auto gap 324.578; label 925.7; pill 952 → 996; pb 28 → 1024.

### Spacing scale detected

Ascending, with Tailwind step (`--spacing: .25rem` = 4px, confirmed live):
`1px (border / divide-x / border-b)`, `2px (ring-2 / ring-offset-2 — box-shadow, no layout)`, `4px (translate-x-1 hover shift; hamburger line pitch)`, `10px (2.5)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `28px (7)`, `32px (8)`, `36px (9)`, `40px (10)`, `44px (11)`, `50px (arbitrary)`.
Non-scale / derived: `18.125px` (mark width), `74.969px` (wordmark width), link widths, CTA width `122.891px`, `margin-left:auto` values, drawer row heights `65.75/79.19`, `mt-auto` values. All fixed values are 4px-multiples except `10px`, `28px`, `36px` (still on the 0.25rem scale: 2.5, 7, 9).

### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Nav links + wrapper (r0.0.0.1) | `display:flex`, links `px 24` | flex, `px 24` | `display:none` | `display:none` | `hidden … tablet:flex`; `lg:px-6` (12 in 800–1023) |
| Hamburger wrapper (r0.0.2) | none | none | block 50×50 | block 50×50 | `tablet:hidden` |
| Logo link `padding-left` | 16 | 16 | 12 | 12 | `pl-3 tablet:pl-8 lg:pl-4` |
| Logo link width (incl. 1px border) | 144.094 | 144.094 | 140.094 | 140.094 | same |
| CTA wrapper `padding-right` | 16 | 16 | 0 | 0 | `tablet:pr-8 lg:pr-4` |
| CTA wrapper margin-left (auto) | 344.578 | 0 (no free space) | 455.016 | 77.016 | `ml-auto` (derived) |
| CTA link x-range | 1301.11–1424 | 906.13–**1029.02** (5.02px past viewport) | 595.11–718 | 217.11–340 | derived |
| CTA link padding | 0 20 | 0 20 | 0 20 | 0 20 | `px-5` (constant) |
| CTA link width | 122.891 | 122.891 | 122.891 | 122.891 (105.13 if viewport <390) | `phone:text-body` font-size (14px ≥390, 11px <390) |
| Inner wrapper max-width | 1440 | 1440 | none | none | `tablet:max-w-[1440px]` |
| Drawer link font/row height | — | — | 44px → row 79.19 | 31.2px → row 65.75 | `text-[clamp(1.875rem,8vw,2.75rem)]` (30px ≤375, `8vw` between, 44px ≥550) |
| Drawer padding, rows, pill | — | — | 36/24/28/24; py-4; h-44 | same | none (constant) |

**Squeeze behaviour between the fixed points (important — not in the four screenshots).** The links wrapper and CTA wrapper are flex items that can shrink (`min-w-0` on the CTA wrapper, but the CTA link itself is `shrink-0`), so when the bar runs out of width the links compress to their min-content and "Research Agent" wraps:

| viewport | logo | links wrapper w | "Research Agent" | CTA link x-range | note |
|---|---|---|---|---|---|
| 800 | 160.09 | 594.03 | 92.2 wide, **2 lines** | 754.13–877.02 | **CTA clipped: 77px off the right edge** |
| 850 | 160.09 | 594.03 | 2 lines | 754.13–877.02 | clipped 27px |
| 878–959 | 160.09 | 594.03 at 878–~900, growing to ~644 by 959 | 2 lines | 754.13–877.02 at 878–~900, then right gap grows to 32 (e.g. 927.06 @959) | fully on-screen, right gap <32 until ~909 |
| 960–1023 | 160.09 | 644.44 | 142.61, 1 line | right edge = viewport−32 | comfortable |
| 1024 | 144.09 | 762.03 | 116.2, **2 lines** | 906.13–1029.02 | **CTA overshoots right edge by 5.02px** (until 1029) |
| 1030–1095 | 144.09 | 762→812 | 2 lines | right gap grows from 0 (1030) to ~16 (1095) | fits, but `pr-4` not fully honoured until 1096 |
| ≥1096 | 144.09 | 812.44 | 166.61, 1 line | right edge = viewport−16 | steady state; free space → `ml-auto` |

### Sizes that behave like spacing

- **Fixed:** bar height `h-[50px]`; hamburger `h-[50px] w-[50px]` (this 50×50 box is the whole hit target — no `inset-[-Npx]` overhang); drawer `top-[50px]`; icon svgs `h-5`(20)/`h-4`(16); CTA/links `h-full` (=50); Contact pill `h-11` (44).
- **Derived from viewBox (don't hardcode widths):** mark `h-5 w-auto` (viewBox 29×32 → 18.125), wordmark `h-4 w-auto` (viewBox 74.9841×16 → 74.969 rendered).
- **Derived from text (don't hardcode):** each link width = `text-chars × 8.4px` (Red Hat Mono 14px, advance 0.6em) + 48 + 1px border (e.g. Software 8ch → 67.2+48+1 = 116.203; Contact, last child, has no border → 106.812). CTA width = `8 × (8.4 + 1.96 letter-spacing) + 40` = 122.891. Mono metrics must match (same font as source, `font-mono` = Red Hat Mono ✓).
- **Derived by flex:** `ml-auto` free-space margin, drawer bottom-block `mt-auto`, drawer panel height (`top-[50px] bottom-0`), row heights (`py-4` + `leading-[1.05]` × clamped font-size + 1px).
- **Line-heights that feed heights:** `text-body` = 14px / 1.65 (23.1px); `text-label-mono` = 11px / 1.3 (14.3px) / `.14em`. `animate-fade-in` = `0.4s ease-out 0s 1 normal both` (opacity fade; drawer only).
- **Focus rings** (`ring-2` + `ring-offset-2`, offset colour `#0a0a0a` on the bar, `#050608` in the drawer): box-shadow only, no layout impact.
- **Not spacing but affects it:** hover `bg-white/[0.07]` on links and `brightness-[1.08]` on CTA (150ms) never change geometry (`hover.json`).

### Tailwind mapping

| Exact px | Class | Used for |
|---|---|---|
| 1 | `border`, `border-b`, `divide-x` | dividers (nav), drawer row rule, Contact pill border |
| 2 / 2 | `ring-2` / `ring-offset-2` | focus rings |
| 4 | `group-hover:translate-x-1` | "/" hover shift |
| 10 | `gap-2.5` | logo mark ↔ wordmark |
| 12 | `pl-3` / `px-3` / `mb-3` | logo pl (<800); link px (800–1023); "Direct" label margin |
| 16 | `lg:pl-4` / `lg:pr-4` / `py-4` / `gap-4` / `h-4` | logo pl (≥1024); CTA-wrapper pr (≥1024); drawer row T/B; drawer label↔slash gap; wordmark height |
| 20 | `px-5` / `h-5` | CTA & Contact pill horizontal padding; mark height |
| 24 | `pr-6` / `lg:px-6` / `px-6` | logo right pad; link px (≥1024); drawer side padding |
| 28 | `pb-7` | drawer bottom padding |
| 32 | `tablet:pl-8` / `tablet:pr-8` | logo pl and CTA-wrapper pr in 800–1023 |
| 36 | `pt-9` | drawer top padding |
| 40 | `pt-10` | drawer bottom-block top padding |
| 44 | `h-11` | Contact pill height |
| 50 | `h-[50px]`, `w-[50px]`, `top-[50px]` | bar, hamburger, drawer offset |
| 1440 | `tablet:max-w-[1440px]` | inner wrapper cap |
| auto | `mx-auto`, `ml-auto`, `mt-auto` | centring wrapper; push CTA right; push drawer footer down |
| clamp | `text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05]` | drawer link size (drives row height) |
| shadow | `shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` | bar bottom hairline |

Class strings for every element are in the Component spacing tables above and port verbatim, **provided** the two flags below are handled first.

## Flags for merge

1. **BLOCKING — `phone:` variant is wrong in the clone.** Live compiled CSS: `phone:` = `@media (min-width: 390px)` (all 31 `.phone\:*` rules sit under it; `tablet:` = `(min-width: 800px)`). `docs/qa/sections/README.md` and `clone/src/app/globals.css` (`@custom-variant phone { @media (max-width: 799px) }`) say max-width 799. Proof inside this unit: at 1440 "Try BIOS" computes `14px/23.1px/1.96px` (= `text-body` via `phone:text-body`), which is impossible if `phone:` were ≤799 only; at 389px it flips to `11px/14.3px/1.54px` (CTA 105.13 wide vs 122.89). With the clone's current variant the CTA would be 11px at 1440/1024 and sit at the wrong x. Fix: `--breakpoint-phone: 24.375rem;` in `@theme` (Tailwind v4 orders min-width variants by size, so cascade = source), delete the max-width `@custom-variant`, then re-check already-built sections that use `phone:` (`how-it-works/index.tsx`, `step-item.tsx`, `software/Software.tsx`) — their <390 behaviour changes (they currently apply `phone:` at ≤799 including <390). This is a project-wide token; whoever merges should own it.
2. **Nav collapse is at 800, not ~1024** (contradicts `docs/RECON.md` line ~58). Verified 799 → hamburger, 800 → inline links. `lg:` only tightens paddings.
3. **Source layout quirks a verbatim port will reproduce (don't "fix" without a decision):** (a) 800–877px the "Try BIOS" CTA is pushed partly off-screen (77px clipped at 800); (b) 1024–1029px it overshoots the right edge by up to 5.02px; (c) "Research Agent" wraps to two lines at 800–959px and 1024–1095px. These fall out of `min-w-0` wrapper + `shrink-0` CTA + default flex-shrink on links. Requires same font metrics (Red Hat Mono, 14px, 0.6em advance) and `text-body`/`text-label-mono` line-heights.
4. **Utilities missing in the clone:** `text-body`, `text-label-mono`, `font-display` are not defined in `clone/src/app/globals.css` (grep empty). Live definitions: `.text-body{font-size:.875rem;line-height:var(--tw-leading,1.65)}`, `.text-label-mono{font-size:.6875rem;line-height:var(--tw-leading,1.3);letter-spacing:var(--tw-tracking,.14em)}`, `.animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}` (keyframes body not extracted — Components/animation owner to capture). `font-display` in the drawer links should map to `font-heading` (TWK Everett stand-in); its metrics differ from the real face, so drawer label widths (not row heights, which come from `leading-[1.05]`) may differ slightly.
5. **Drawer is not in the static extraction.** I measured it live and did not save screenshots into `docs/qa/sections/nav/` (avoid write races with sibling agents); mine are at `…/scratchpad/nav-spacing/drawer-{390,768,799,360}.png`. Live-only facts other dimensions may need: drawer mounts on click inside `div.tablet:hidden`; button flips to `aria-label="Close menu"`, `aria-expanded="true"`, icon → X; `body` computed overflow is `hidden` while open; drawer disappears at ≥800 because its parent is `tablet:hidden`.
6. UNVERIFIED: final scroll offset for `/#hardware` and `/#how-it-works` clicks (sampled mid-smooth-scroll); `#software` verified at 0. Hardware section is intentionally skipped in the clone but the nav still links `/#hardware` — hrefs verbatim: `/`, `/#software`, `/#hardware`, `/#how-it-works`, `/blog`, `/agent-harness-atlas`, `/developers`, `/contact`, CTA `https://chat.bio.xyz/`.
