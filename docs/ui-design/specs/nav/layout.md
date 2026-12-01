# Layout Analysis — Nav (top navigation bar)

Source: `docs/qa/sections/nav/` (`elements.<vw>.jsonl`, `dom.html`, `shot-<vw>-r0.png`) plus isolated Playwright runs against https://ai.bio.xyz/
(scripts in the scratchpad `nav-layout/`; every number below is either from the jsonl or measured by those scripts, with `window.innerWidth` asserted).
Screenshots of the open drawer: `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png`.
Paths (`r0.0.1`, …) are the `p` field of the jsonl. The `nav` root is `r0`.

## Interaction model (DECIDE THIS)

| Part | Model | Evidence / mechanism |
|---|---|---|
| Bar (`r0`) | **static** | `position: fixed; top:0; inset-x:0; h 50px`, bg `rgb(10,10,10)`, hairline inset shadow. Scrolled to 0/200/2000/3700/5400/7500/8500/9500/10030 at 1440: bg, boxShadow, height (50), top (0), transform, backdrop-filter, opacity, z-index all identical. No scroll listener, no transparent→solid change. |
| Active link / scroll-spy | **none** | No `aria-current`, every link keeps `rgba(0,0,0,0)` bg + `rgb(255,255,255)` text at every scroll position (checked at the 9 offsets above). Do not build a highlight. |
| Desktop links (`tablet:` ≥800) | **hover-driven** (CSS only) | `hover:bg-white/[0.07] focus-visible:bg-white/[0.07]`, `transition-colors` = `0.15s cubic-bezier(0.4,0,0.2,1)` (hover.json `r0.0.0.1.0`: bg `rgba(0,0,0,0)` → `oklab(...)/0.07`). Logo `<a>`: no change on hover (hover.json `r0.0.0.0`). |
| "Try BIOS" CTA | **hover-driven** (CSS only) | `transition-[filter] duration-150 hover:brightness-[1.08]` (hover.json `r0.0.1.0`: `filter none → brightness(1.08)`; computed transition `filter 0.15s cubic-bezier(0.4,0,0.2,1)`). |
| Hash links `/#software`, `/#hardware`, `/#how-it-works` | **click → Next `<Link>` hash navigation + native smooth scroll** | Click is `defaultPrevented` by the Next router, which calls `history.pushState(… '/#hardware')` then `scrollIntoView()`; `html { scroll-behavior: smooth }` does the animation. Measured at 1440: URL becomes `/#software` etc.; final `scrollY` = section top exactly (2151 / 4424 / 6011) with `scroll-margin-top: 0px`, i.e. **the section top lands at viewport y=0, under the 50px bar** (no offset). Sampled every 120 ms: `#software` (0→2151) arrives in ≈0.5 s, `#how-it-works` (0→6011) in ≈0.6–0.7 s (browser smooth-scroll, not JS-tweened). |
| Route links `/blog`, `/agent-harness-atlas`, `/developers`, `/contact` | **click → client-side route transition** | `<Link>`; a `window.__marker` set before clicking `/blog` survived → no document reload. The same nav is rendered on `/blog` (parent is a plain `div.relative`, not `#hero`), so hash hrefs are absolute (`/#software`) so they work from other routes. |
| "Try BIOS" | **click → external, same tab** | `href="https://chat.bio.xyz/"`, no `target`, no `rel`. |
| Hamburger (`<800` only) | **click-driven** (React state toggle) | Toggles the drawer; `aria-expanded` `false↔true`, `aria-label` `"Open menu"↔"Close menu"`, icon swaps (3 lines ↔ X, instant, no transition). |
| Mobile drawer | **click-driven, conditionally mounted, one-shot CSS fade-in** | `#mobile-nav` is **not in the DOM while closed** (`aria-controls="mobile-nav"` dangles). On open it is inserted into `div.tablet:hidden` (the hamburger's wrapper `r0.0.2`) in the same frame as the state change. Only running animation: `fade-in` 0.4 s `ease-out`, `opacity 0→1`, `fill: both`, 1 iteration, no delay, on the drawer container only (children do not stagger). **No exit animation**: removed within 2 ms of the closing event. |
| Drawer side effects | measured | (a) `document.body.style.overflow = "hidden"` inline while open (inline style removed on close; `<html>` untouched); wheel scrolling over drawer and over bar does nothing (scrollY 1000 → 1000) and the page's scroll position is preserved (open at scrollY 3000 → still 3000 after toggle-close). (b) Focus moves to the **first drawer link** ("Software") on open. (c) Focus is trapped: Tab sequence measured `/#software → /#hardware → /#how-it-works → /blog → /agent-harness-atlas → /developers → /contact → /#software …`; Shift+Tab from the first link → `/contact`. The hamburger, logo and "Try BIOS" are **not** reachable by Tab while open. (d) **Escape** closes and restores focus to the hamburger (`activeElement` = `BUTTON "Open menu"`). (e) Clicking the hamburger (now X) closes it, focus stays on the button. (f) Clicking any drawer nav link closes the drawer immediately (body unlock included) and Next performs the navigation/scroll. (g) Clicking the **logo** while open does NOT close it (`/` is the current page; drawer stayed open). (h) No backdrop element; the drawer itself covers the whole area under the bar, so there is no outside-click path. |
| Resize while open | source quirk | Going 768→800 with the drawer open: `#mobile-nav` stays mounted, hidden only because its parent `div.tablet:hidden` becomes `display:none`; `aria-expanded` stays `true` and `body{overflow:hidden}` stays (scroll stays locked at desktop width); shrinking back to 768 shows the drawer still open. Faithful reproduction happens automatically if the drawer is mounted inside `div.tablet:hidden` and driven by plain state. Do not add a resize listener unless told to. |
| Reduced motion | `[UNVERIFIED]` | The class is plain `animate-fade-in` (not `motion-safe:`); I did not emulate `prefers-reduced-motion`. |

## DOM skeleton

Desktop / closed state (`dom.html`, identical tree at all four viewports; 19 elements). Only `display` flips per breakpoint.

```
nav  r0        "fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]"   aria-label="Primary"
└─ div r0.0    "relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]"
   ├─ div r0.0.0     "flex h-full items-center divide-x divide-white/10"                        (logo + link group)
   │  ├─ a r0.0.0.0  "flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4"   href="/"  aria-label="BIOS home"
   │  │  ├─ svg r0.0.0.0.0  "h-5 w-auto"  viewBox="0 0 29 32"      role="img" aria-label="BIOS symbol"   (svgs/0.svg == clone BiosMark)
   │  │  └─ svg r0.0.0.0.1  "h-4 w-auto"  viewBox="0 0 74.9841 16"  role="img" aria-label="BIOS"          (svgs/1.svg == clone BiosWordmark)
   │  └─ div r0.0.0.1   "hidden h-full items-center divide-x divide-white/10 tablet:flex"      (7 links; display:none below 800)
   │     └─ a ×7 r0.0.0.1.0..6   "flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6"
   │           (the Developers link has `href` before `class` in the source; irrelevant)
   │           texts/hrefs in order: Software `/#software` · Hardware `/#hardware` · Research Agent `/#how-it-works` · Blog `/blog` · Atlas `/agent-harness-atlas` · Developers `/developers` · Contact `/contact`
   ├─ div r0.0.1     "ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4"
   │  └─ a r0.0.1.0  "flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body"
   │                 href="https://chat.bio.xyz/"   text "Try BIOS"
   └─ div r0.0.2     "tablet:hidden"                                          (display:block <800, none ≥800)
      └─ button r0.0.2.0  "relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
            type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-nav"
         └─ svg r0.0.2.0.0  width=20 height=20 viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"
                (closed: `<line x1=3 y1=6 x2=17 y2=6/>` `<line x1=3 y1=10 x2=17 y2=10/>` `<line x1=3 y1=14 x2=17 y2=14/>`; svgs/2.svg)
                (open:   `<line x1=5 y1=5 x2=15 y2=15/>` `<line x1=15 y1=5 x2=5 y2=15/>`; same svg attributes; `aria-label` on the button becomes "Close menu")
```

Drawer (only exists in the DOM while open; **inserted as a child of `r0.0.2`**, the `tablet:hidden` div, after the button). Captured live at 390 and 768:

```
div #mobile-nav   role="dialog" aria-modal="true" aria-label="Mobile navigation"
   "fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]"
└─ nav            aria-label="Mobile"     "flex min-h-full flex-col px-6 pb-7 pt-9"
   ├─ div         "flex flex-col"                                                 (6 links)
   │  └─ a ×6     "group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
   │     │        hrefs/text in order: `/#software` Software · `/#hardware` Hardware · `/#how-it-works` Research Agent · `/blog` Blog · `/agent-harness-atlas` Atlas · `/developers` Developers   (NO Contact here)
   │     └─ span  "flex min-w-0 items-center justify-between gap-4"
   │        ├─ span  "min-w-0 break-words"                                          (label)
   │        └─ span  aria-hidden="true"  "font-mono text-body text-white/28 transition-transform group-hover:translate-x-1"    text "/"
   └─ div         "mt-auto pt-10"
      ├─ p        "mb-3 font-mono text-label-mono uppercase text-white/35"       text "Direct"
      └─ a        "inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none"
                  href="/contact"   text "Contact"
```

Decorative / a11y notes: the "/" glyph span and the hamburger `svg` are `aria-hidden`; the logo svgs carry `role="img"` + `aria-label` inside an `<a aria-label="BIOS home">`. "Try BIOS" is **not** in the drawer (it stays in the top bar).

## Container

- **Root `nav` (`r0`)**: `display:block; position:fixed; top:0; left/right:0 (inset-x-0); z-index:30; height:50px; width:100vw-equivalent (1440/1024/768/390)`; bg `rgb(10, 10, 10)`; `box-shadow: inset 0 -1px 0 rgba(255,255,255,0.1)` (the 1px hairline occupies the bottom-most pixel row, y=49; computed as the 5th shadow layer). No overflow set (visible), no `backdrop-filter`, no border. It spans the full viewport width at every size, including >1440 (measured at 1920: bar bg/hairline full width).
- **Ancestors**: `div#hero.relative` (position:relative, z-index auto, no transform/filter/contain, so the fixed bar is viewport-anchored and **`#hero` does not create a stacking context**) → `main.flex.w-full.flex-1.flex-col.overflow-x-clip` (`overflow-x: clip`, no transform → does not clip/contain the fixed bar) → `body.min-h-full.flex.flex-col`. The bar overlays the top 50px of the page; `#hero > section` starts at page y=0 (README: hero 0–802), so **do not add `padding-top: 50px` to body/main**.
- **Inner row (`r0.0`)**: `display:flex; align-items:center; position:relative; height:50px; width:100%`; `margin-inline:auto`; `max-width:none` below 800, `tablet:max-w-[1440px]` (max-width 1440px) from 800. At viewports >1440 the row is centered (at 1920 the logo starts at x=240, CTA right edge at 1664) while the bar background stays full-bleed. **No horizontal padding on the row**; horizontal insets come from the logo link's left padding (`pl-3` <800, `tablet:pl-8` 800–1023, `lg:pl-4` ≥1024) and the CTA wrapper's right padding (`tablet:pr-8` 800–1023, `lg:pr-4` ≥1024, none <800).
- **Dividers**: `divide-x divide-white/10` on `r0.0.0` and on `r0.0.0.1` = `border-right: 1px solid rgba(255,255,255,0.1)` on every child except the last of each group (computed `oklab(0.999994 0.0000455678 0.0000200868 / 0.1)`). Consequences: logo `<a>` always has a 1px right border (visible as a vertical line at x≈139–140 even at 768/390 where the link group is hidden, because the hidden `div` is still its next sibling); links 1–6 have it; **Contact (last) does not**; the CTA has none (it is a filled block).

## Grid / Flex Config

No CSS grid in this unit. Flex containers (all `flex-direction: row`, `flex-wrap: nowrap`, `align-items: center`, heights `100%` = 50px):

| Container (path) | Classes that matter | Measured @1440 | Notes |
|---|---|---|---|
| `r0.0` row | `flex items-center h-full w-full mx-auto tablet:max-w-[1440px]` | 1440×50 | `justify-content: normal`; children: `r0.0.0`, `r0.0.1`, `r0.0.2` |
| `r0.0.0` logo+links group | `flex h-full items-center divide-x` | w 956.5 (= 144.1 + 812.4) | flex-shrink 1 (default) — it (and its links) absorb the squeeze at 800–1095 |
| logo `a` `r0.0.0.0` | `flex items-center gap-2.5 pr-6 pl-3 tablet:pl-8 lg:pl-4` | w 144.1: pad `0 24px 0 16px`, border-right 1px, gap 10px, symbol 18.125×20 @x16, wordmark 74.97×16 @x44.1 | width = pl + 18.125 + 10 + 74.969 + 24 + 1 |
| links group `r0.0.0.1` | `hidden … tablet:flex` | x144.1 w812.4 | `display:none` <800 |
| each link | `flex h-full items-center px-3 lg:px-6` | `justify-content` normal (text is left-aligned inside the padding box); line-height 23.1px | flex-shrink 1 → can shrink to min-content (this is what makes "Research Agent" wrap) |
| CTA wrapper `r0.0.1` | `ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4` | x1301.1 w138.9 (`margin-left` computed 344.578px from `auto`; `padding-right` 16px) | `min-w-0` lets it shrink below content; `ml-auto` pushes it (and everything after) to the right edge |
| CTA `a` `r0.0.1.0` | `flex h-full shrink-0 items-center justify-center px-5` | w 122.9 = 20 + 82.9 + 20 (text 8 chars × (8.4 + 1.96 letter-spacing)) | `shrink-0` → never shrinks; it overflows its wrapper instead |
| hamburger wrapper `r0.0.2` | `tablet:hidden` | `display:block` <800: 50×50 at right edge; `none` ≥800 | plain block, not flex |
| hamburger `button` | `relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center` | 50×50, icon 20×20 centered (offset 15,15) | |
| drawer `nav` `Mobile` | `flex min-h-full flex-col px-6 pb-7 pt-9` | see Measured geometry | column; first child = link list, second child `mt-auto pt-10` pinned to bottom by `margin-top:auto` |
| drawer link inner `span` | `flex min-w-0 items-center justify-between gap-4` | label left, "/" glyph right at container's right edge (x = vw−24) | |

Order of the three row children in the DOM (and visually, left→right): group (`r0.0.0`) · CTA wrapper (`r0.0.1`, `ml-auto`) · hamburger wrapper (`r0.0.2`). Below 800 that gives `[logo|<free space>|Try BIOS|☰]`.

## Breakpoint Behavior

**Regimes.** The bar flips at the custom **`tablet:` = `min-width: 800px`** (source `--breakpoint-tablet: 800px`), **not** at ~1024px as `docs/RECON.md` states. Sweep of 37 widths from 320→1920 (step 32 then 1px around the edges): 799 = hamburger, 800 = full link row (verified at 799/800/801). `lg:` = `min-width: 1024px` (`64rem`) only changes padding (px-3→px-6, pl-8→pl-4, pr-8→pr-4). Correction to the brief: **768 is *below* `tablet:` (800px)** — it is in the same "mobile" regime as 390; only 800–1023 is the "tablet, pre-`lg`" regime.

| Aspect | 1440px (`tablet:`+`lg:`) | 1024px (`tablet:`+`lg:`, first px of `lg:`) | 768px (<800, hamburger) | 390px (<800, hamburger) |
|---|---|---|---|---|
| Root height / position | 50px fixed | 50px fixed | 50px fixed | 50px fixed |
| Row max-width | 1440 (`tablet:max-w-[1440px]`), full width here | 1440 cap, full width (1024) | none | none |
| Desktop links group | `display:flex` (`tablet:flex`) | flex | **`display:none`** (`hidden`) | **none** |
| Hamburger wrapper | **`display:none`** (`tablet:hidden`) | none | **block, 50×50** | **block, 50×50** |
| Logo `a` padding | `0 24 0 16` (`lg:pl-4`) → 144.1 wide | `0 24 0 16` → 144.1 | `0 24 0 12` (`pl-3`) → 140.1 | `0 24 0 12` → 140.1 |
| Link padding-x | 24px (`lg:px-6`) | 24px | n/a (hidden; still `12px` = `px-3`) | n/a |
| CTA wrapper padding-right | 16px (`lg:pr-4`) | 16px | 0 | 0 |
| CTA text size | 14px / ls 1.96px (`phone:text-body` active since ≥390; it overrides `text-label-mono`'s 11px) | same | same | same (390 ≥ 390) |
| "Research Agent" | 1 line, w166.6 | **2 lines**, w116.2 | hidden | hidden |
| CTA position | x1301.1–1424 (16px gutter right) | x906.1–1029.0 → **5px past the viewport edge (clipped)** | x595.1–718 | x217.1–340 |
| Hamburger | — | — | x718–768 | x340–390 |
| Drawer (when open) | n/a | n/a | 768×974, links 44px | 390×794, links 31.2px |

Variants that cause each change: link row show/hide and hamburger show/hide = `hidden … tablet:flex` and `tablet:hidden` (800px); logo left padding = `pl-3` → `tablet:pl-8` → `lg:pl-4`; link padding = `px-3` → `lg:px-6`; CTA wrapper right padding = none → `tablet:pr-8` → `lg:pr-4`; row cap = `tablet:max-w-[1440px]`; CTA font-size = `text-label-mono` (11px) → `phone:text-body` (14px) at ≥390.

**Intermediate widths (sweep results — these reproduce automatically from the classes; do not "fix" them):**

| Viewport | What the bar does |
|---|---|
| 320–389 | Hamburger regime. CTA is **11px / letter-spacing 1.54px** (only `text-label-mono` applies below 390), w105.1: at 320 CTA x164.9–270, hamburger 270–320; at 352 CTA x196.9–302. |
| 390–799 | Hamburger regime, CTA 14px, w122.9, always flush against the 50px hamburger (`ml-auto`). No overflow anywhere in this range. |
| 800–876 | **CTA clipped by the viewport**: link group is at its min-content width (754.1: logo 160.1 + 7 links 92.2/92.2/92.2/58.6/67/109/82.8), CTA x754.1–877.0 → 77px cut off at 800, 27px at 850, 1px at 876. No page scroll (`scrollWidth == innerWidth`; fixed bar). |
| 800–959 | "Research Agent" wraps to 2 lines ("Research" / "Agent"); link padding `px-3` (12px), logo `pl-8` (32 → logo a 160.1 wide), wrapper `pr-8`. Research Agent link width / CTA x (measured): 92.2 / 754.1 for 800–900 (all links at min-content), 108.4 / 770.3 @920, 115.3 / 777.3 @928, 130.1 (CTA x not sampled) @945, 142.6 = one line / 805.1 @960. |
| 960–1023 | Research Agent on one line (w142.6, `px-3`). Links: 92.2/92.2/142.6/58.6/67/109/82.8; logo 160.1; CTA x805.1→ at 1023: x868.1–991.0 (wrapper 154.9). |
| 1024–1028 | `lg:` kicks in (`px-6`, `pl-4`, `pr-4`): row is over-full, so the group shrinks (906.1) and Research Agent wraps (w116.2) and the CTA overflows the viewport by 5 → 1px. |
| 1029–1095 | Research Agent still 2 lines, width grows 116.2 → 166.2 (2 lines until ≈1096); CTA fully visible with a growing right gutter. |
| ≥1096 (1100+) | Everything single-line, no squeeze; from 1120 the CTA wrapper is at its natural 138.9 and positions are the 1440 ones minus (1440−vw) on the right side. |
| >1440 | Row capped at 1440 and centered; bg full width (1920: logo x240, links start x384.1, CTA x1541.1–1664). |

## Z-index / Position

| Element | Position / offsets | z | Stacking notes |
|---|---|---|---|
| `nav` r0 | `fixed; top:0; left:0; right:0; height 50px` | **30** | Creates a stacking context (fixed + z-index). Containing block = viewport (no transformed ancestor). Its ancestors `#hero`/`main`/`body` are not stacking contexts, so `z-30` competes with the page's root-level positioned content. |
| Row `r0.0` | `relative` (no z) | auto | Not a stacking context; exists only so absolutely-positioned children could anchor (none do). |
| Hamburger `button` | `relative` | 30 (inside nav's context) | Painted above the drawer's top edge region — but the drawer starts at y=50 so they never overlap; the z-30 exists so the button stays clickable/above the drawer. |
| Drawer `#mobile-nav` | `fixed; inset-x:0; bottom:0; top:50px` (height = viewport − 50, **not** `100vh`/`dvh`; 794 @844, 974 @1024, 450 @500) | **20** | A `position:fixed` child of `div.tablet:hidden` inside the nav; lives in the nav's stacking context (z-30 over the page), z-20 below the button (z-30). `overflow-y:auto` (content scrolls inside the drawer only; the inner `nav` is `min-h-full`, so when taller than the drawer — e.g. 390×500 → inner 568.8 vs drawer 450 — `mt-auto` resolves to 0 and the drawer scrolls). Opaque `#050608`, `pointer-events:auto`; nothing is dimmed or blurred behind it. |
| Drawer link "/" glyph | in flow | — | `group-hover:translate-x-1` (4px) with `transition-transform` (default 0.15s ease). |
| Page content vs bar | — | — | Page has exactly one other `z-30` element: `span.pointer-events-none.absolute.z-30.hidden.tablet:block.left-1/2…bottom-full…` (legibility-curve, page y≈996). It ties with the bar's `z-30` and comes later in DOM order, so it would paint over the bar only if it scrolled into the top 50px; it is `pointer-events-none`. Other page z-indices ≤ 20; `tablet:sticky tablet:top-[74px]` (how-it-works panel, z auto) sits below the bar. Keep the bar at exactly `z-30`. |
| `pointer-events` / `isolation` | none set | | The bar and its links receive events normally. |
| `overflow` | bar: visible; drawer: `overflow-y:auto` (computed `overflow: auto`) | | The bar itself does not clip; the CTA's overflow at 800–876 / 1024–1028 is clipped only by the viewport. |

## Measured geometry

Root-relative (nav top = 0). x, y, w, h in px. From `elements.<vw>.jsonl` unless marked (m) = measured with the Playwright scripts.

**1440 × 900 (closed bar)**

| Element | path | x | y | w | h |
|---|---|---|---|---|---|
| nav / row | r0, r0.0 | 0 | 0 | 1440 | 50 |
| logo+links group | r0.0.0 | 0 | 0 | 956.5 | 50 |
| logo `a` | r0.0.0.0 | 0 | 0 | 144.1 | 50 |
| symbol svg | r0.0.0.0.0 | 16 | 15 | 18.1 | 20 |
| wordmark svg | r0.0.0.0.1 | 44.1 | 17 | 75.0 | 16 |
| links wrapper | r0.0.0.1 | 144.1 | 0 | 812.4 | 50 |
| Software | r0.0.0.1.0 | 144.1 | 0 | 116.2 | 50 |
| Hardware | r0.0.0.1.1 | 260.3 | 0 | 116.2 | 50 |
| Research Agent | r0.0.0.1.2 | 376.5 | 0 | 166.6 | 50 |
| Blog | r0.0.0.1.3 | 543.1 | 0 | 82.6 | 50 |
| Atlas | r0.0.0.1.4 | 625.7 | 0 | 91.0 | 50 |
| Developers | r0.0.0.1.5 | 716.7 | 0 | 133.0 | 50 |
| Contact | r0.0.0.1.6 | 849.7 | 0 | 106.8 | 50 |
| CTA wrapper | r0.0.1 | 1301.1 | 0 | 138.9 | 50 |
| Try BIOS | r0.0.1.0 | 1301.1 | 0 | 122.9 | 50 |
| hamburger wrapper/button | r0.0.2 / .0 | — (display:none, rect 0×0) | | | |

Vertical dividers (1px, rgba(255,255,255,0.1)) sit at x = 143.1, 259.3, 375.5, 542.1, 624.7, 715.7, 848.7 (right edge of each element except Contact), i.e. `x + w − 1`.

**1024 × 900 (m + jsonl)**: logo 0–144.1; Software 144.1/116.2; Hardware 260.3/116.2; Research Agent 376.5/**116.2 (2 lines)**; Blog 492.7/82.6; Atlas 575.3/91; Developers 666.3/133; Contact 799.3/106.8 (group ends 906.1); CTA wrapper x906.1 w117.9; CTA x906.1 w122.9 (right edge **1029.0**).

**768 × 1024 / 390 × 844 (closed bar)**

| Element | 768: x, y, w, h | 390: x, y, w, h |
|---|---|---|
| logo `a` (border-right at its last px) | 0, 0, 140.1, 50 | 0, 0, 140.1, 50 |
| symbol svg | 12, 15, 18.1, 20 | 12, 15, 18.1, 20 |
| wordmark svg | 40.1, 17, 75, 16 | 40.1, 17, 75, 16 |
| link group (hidden) | 0×0 | 0×0 |
| CTA wrapper (`margin-left` auto = 455.0 / 77.0) | 595.1, 0, 122.9, 50 | 217.1, 0, 122.9, 50 |
| Try BIOS | 595.1, 0, 122.9, 50 | 217.1, 0, 122.9, 50 |
| hamburger wrapper + button | 718, 0, 50, 50 | 340, 0, 50, 50 |
| hamburger icon svg | 733, 15, 20, 20 | 355, 15, 20, 20 |

**Drawer open (m)**

| Element | 390×844 | 768×1024 | 390×500 |
|---|---|---|---|
| `#mobile-nav` | 0, 50, 390, 794 | 0, 50, 768, 974 | 0, 50, 390, 450 (scrollHeight 569) |
| inner `nav` (`min-h-full`, pad `36 24 28`) | 0, 50, 390, 794 | 0, 50, 768, 974 | 0, 50, 390, 568.8 |
| link list wrapper | 24, 86, 342, 394.5 | 24, 86, 720, 475.1 | — |
| link font-size / line-height (`clamp(1.875rem,8vw,2.75rem)` × `leading-[1.05]`) | 31.2px / 32.76px | 44px / 46.2px | 31.2px |
| link height (16 + lh + 16 + 1 border) | 65.75 | 79.19 | 65.75 |
| link tops (Software → Developers) | 86, 151.75, 217.5, 283.25, 349, 414.75 | 86, 165.19, 244.38, 323.56, 402.75, 481.94 | same as 390 |
| "/" glyph | x357.6 w8.4 h23.1 (right edge = 366 = vw−24) | right edge = 744 | — |
| bottom block (`mt-auto pt-10`) | 24, 705.7, 342, 110.3 (margin-top 225.2) | 24, 885.7, 720, 110.3 (margin-top 324.6) | 24, 480.5, 342, 110.3 (margin-top 0) |
| "Direct" label (11px, 14.3 lh, `mb-3`) | 24, 745.7, 342, 14.3 | 24, 925.7 | — |
| Contact pill (`h-11`, `w-full`) | 24, 772, 342, 44 | 24, 952, 720, 44 | 24, 546.8, 342, 44 |
| Bottom gap below pill | 28 (=pb-7) | 28 | 28 |

The clamp: 8vw hits the 30px floor below 375px and the 44px cap from 550px up, so at 390 it is 31.2px and at 768 it is 44px (verified).

## Anti-patterns to avoid

- **Do not switch to the hamburger at `lg:`/1024px.** The flip is `tablet:` (800px). 800–1023 shows the full link row.
- **Do not treat `phone:` as `max-width: 799px`.** In the source `phone:` = `min-width: 390px` (see Flags). The CTA's `phone:text-body` is what makes "Try BIOS" 14px at 390–1920.
- **Do not make the bar transparent→solid, blurred, shrinking, or hide-on-scroll-down.** It is a constant `#0a0a0a`, 50px, no `backdrop-filter`, at every scroll offset. No scroll-spy, no `aria-current`, no active-link style.
- **Do not add `whitespace-nowrap`, `shrink-0`, `truncate` or hidden-at-1024 rules to the links** to "clean up" the tight range; the classes produce the source's wrapped "Research Agent" (800–1095) and the CTA overflow (800–876, 1024–1028). Only the CTA is `shrink-0`.
- **Do not add `padding-top: 50px` (or `scroll-margin-top`) to compensate for the bar.** The hero starts at y=0 under the bar, and hash targets land at viewport y=0 (`scroll-margin-top: 0px`).
- **Do not give the row horizontal padding or a `max-width` below 800.** Insets come only from the logo link's `pl-*` and the CTA wrapper's `pr-*`; the 1440 cap applies only from `tablet:` up and only to the inner row, not the bar background.
- **Do not render the drawer while closed** (no hidden/`display:none`/`translate` off-canvas version) and do not give it a slide, scale, stagger or exit animation — it is mounted on open with one 0.4 s `ease-out` opacity fade and unmounted instantly. Mount it *inside* the `tablet:hidden` wrapper.
- **Do not size the drawer with `100vh`/`100dvh`/`h-screen`.** It is `fixed inset-x-0 top-[50px] bottom-0`; the inner `nav` is `min-h-full` flex-col with `mt-auto` on the bottom block; scrolling is `overflow-y-auto` on the drawer.
- **Do not put "Contact" in the drawer link list or "Try BIOS" in the drawer.** The list has 6 links; Contact is the outlined pill under a "Direct" label; "Try BIOS" stays in the top bar (drawer top is 50px below it).
- **Do not use a full-viewport backdrop/overlay element or click-outside handler**, and do not lock scroll on `<html>`. The lock is `body.style.overflow = "hidden"` (inline), released on any close path.
- **Do not use `filter`-based hover on the text links.** Links use a 0.15s background tint (`hover:bg-white/[0.07]`); only the CTA uses `filter: brightness(1.08)`. The logo has no hover state.
- **Do not add a hover style to the logo, or drop its right border**; and do not add a right border to Contact/the CTA (`divide-x` only on non-last children).
- **Do not hand-roll the hash scroll** (no `scrollTo` + offset math, no custom easing). Use `next/link` on the exact hrefs and keep `html { scroll-behavior: smooth }`.
- **Do not change the z-order**: bar `z-30`, hamburger `z-30`, drawer `z-20`.

## Flags for merge

1. **`@custom-variant phone` in `clone/src/app/globals.css` is wrong** (currently `@media (max-width: 799px)`; the comment there claims it was confirmed). In the source's compiled CSS every one of the 31 `.phone\:*` rules sits under `@media (min-width: 390px)`; the only `(max-width: 799px)` rules belong to `.ha-*` (Atlas page) selectors. Direct evidence in this unit: the CTA (`text-label-mono … phone:text-body`) computes to **14px at 1440 and 1024** (would be 11px if `phone:` were max-width-799) and to 11px only below 390. Fix = `--breakpoint-phone: 390px` in `@theme` (delete the `@custom-variant`), order phone < tablet < lg. This also affects the already-built `software/` and `how-it-works/` sections that use `phone:` — someone should re-check them.
2. **Breakpoint correction vs `docs/RECON.md` §Key Behaviors #1 and the unit brief:** hamburger threshold is 800px (`tablet:`), not ~1024px; 768 is inside the hamburger regime (below 800), not above `tablet:`. Drawer colour is `#050608` (`bg-bios-ink`), not `#0a0a0a`/pure black.
3. **Missing utilities in the clone that this unit needs** (custom rules in the source CSS, not core Tailwind): `text-body` (`font-size:.875rem; line-height:var(--tw-leading,1.65)`), `text-label-mono` (`font-size:.6875rem; line-height:var(--tw-leading,1.3); letter-spacing:var(--tw-tracking,.14em)`), `animate-fade-in` (`animation: fade-in .4s ease-out 0s 1 normal both` + `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}`), and `font-display` (`var(--bios-font-display)` = twkEverett → use `font-heading` stand-in; drawer link glyph metrics will differ slightly from the source). None of these exist in `globals.css` today (grep found no `text-body`/`text-label-mono`). Typography/components agents should define them once, globally.
4. **Source quirks preserved by the classes (say "don't fix" to the builder unless the user asks):** CTA clipped by up to 77px at 800–876 and up to 5px at 1024–1028; "Research Agent" wraps to 2 lines 800–959 and 1024–1095; drawer not closed by resize (body scroll lock persists at desktop width) and not closed by clicking the logo.
5. **`/#hardware` anchor:** Hardware is intentionally skipped in the clone, so the nav's `/#hardware` (top bar and drawer) will not scroll anywhere unless a `#hardware` element exists. Recommend a stub anchor at the correct page position (source: `#hardware` top at page y 4424 @1440) or map it at build time.
6. **`/#how-it-works` vs label:** the "Research Agent" link goes to `#how-it-works` (not a `#research-agent` anchor). Section tops at 1440: `#software` 2151, `#hardware` 4424, `#how-it-works` 6011.
7. **Icons:** `svgs/0.svg` and `svgs/1.svg` path data is byte-identical to `clone/src/components/icons.tsx` `BiosMark` (`h-5 w-auto`) and `BiosWordmark` (`h-4 w-auto`) — reuse unchanged; the nav uses the static `BiosMark`, not `BiosMarkAnimated`. The hamburger/X icon is inline (`svgs/2.svg` + the 2-line X quoted above), not a lucide icon.
8. **Z-order tie:** one `z-30` `pointer-events-none` element in the legibility-curve section (page y≈996) ties with the bar; it comes later in DOM, so give the nav no higher/lower z than 30 and don't wrap that section in a new stacking context that changes the tie.
9. **Timing not exactly pinned:** the delay between clicking a drawer hash link and the smooth scroll starting is determined by Next's router (measured 0.3–1.2 s in headless runs; `pushState` and `scrollIntoView()` fire in the same tick); the clone gets the same behaviour from `next/link` — don't add a delay. Landing offsets can differ from the anchor by a few px when lazily-sized content above the target changes height (seen at 390 for `#how-it-works`).
10. **`[UNVERIFIED]`:** `prefers-reduced-motion` behavior of the drawer fade; hover/focus computed values for drawer links and the Contact pill (only class strings recorded here — typography/colors agents should take their computed values); exact per-pixel focus-ring appearance of the hamburger.
