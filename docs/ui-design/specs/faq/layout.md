## Layout Analysis — FAQ

> Section `#faq` (page y 8386 @1440, root h 793.4). Data: `docs/qa/sections/faq/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, screenshots (all four viewports viewed), plus **live isolated-Playwright probes** (click / keyboard / animation sampling / width sweep 375→1920 / all-six-open heights). Paths are `r0…` root-relative; y values are root-relative unless stated. Everything in this section is in **normal flow**: no `position` other than `static`, no `z-index`, no background, no transforms at rest, no CSS animations (`anims.json` empty).

### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

| Part | Model | Evidence |
|---|---|---|
| Section, heading, list | **static** | No animation/transition at load (`anims.json`: none), no reveal classes, no `data-*` attrs, no position/zIndex on any of the 48 elements. |
| Each of 6 rows | **click-driven, independent toggle** (hand-rolled, NOT Radix) | Live: click item 0 → `aria-expanded` 0=true. Click item 1 → **0 stays true, 1 true (multiple open at once)**. Click item 1 again → 1 false, 0 still true. Clicking an open row closes it. All 6 can be open simultaneously (section h 1442.08 @1440). No auto-close, no timers. Default: all 6 `aria-expanded="false"` on load. |
| Panel expand/collapse | **CSS-only `grid-template-rows` 0fr ↔ 1fr** | Panel `class` flips `grid-rows-[0fr]` ↔ `grid-rows-[1fr]`; computed `grid-template-rows` interpolates px: 0 → 4.09 → 22.03 → 42.94 → 62.69 → 79.66 → 98.66 → 109.61 → 113.06 px (samples at t≈4/38/72/105/147/181/220/275 ms; final at ≈323 ms). Transition: `grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)` (`transition-[grid-template-rows] duration-300 ease-out`). Close is symmetric (sampled 83.4 → 67.5 → 38.7 → 26.2 → 13.4 → 7.7 → 3.7 → 0.5 → 0 over ≈316 ms). No JS height measuring. |
| `+` icon | **class-driven rotate, same 300 ms** | Open adds ` rotate-45` (closed class string has a trailing space `…ease-out ` — the conditional slot). Computed open: `rotate: 45deg` (Tailwind v4 individual `rotate` property; `transform` stays `none`), transition `transform/translate/scale/rotate 0.3s cubic-bezier(0, 0, 0.2, 1)`. Glyph stays the character `+` → reads as `×` at 45°. It does NOT swap to `−`. Layout box stays 14.4×24 (only the painted glyph rotates; `getBoundingClientRect` reports the rotated AABB 27.16×27.16 — ignore that when checking layout). |
| Hover | **none** | `hover.json`: `NO visible computed-style change` on the button (only `cursor: pointer`; `transition-colors` is inert because there is no `hover:` class). |
| Keyboard | **native `<button>` only** | Tab/Shift+Tab walk button 0→5 (panels are not tab stops; they hold only a `<p>`). Enter toggles, Space toggles (verified: Enter → true, Space → false). **ArrowDown / End / Home do nothing** (focus stayed on `faq-button-0`). No roving tabindex. |
| Focus-visible | class `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` | Computed on keyboard focus: `box-shadow: 0 0 0 2px rgb(5, 6, 8), 0 0 0 4px rgb(255, 255, 255)` (offset ring in page bg `rgb(5,6,8)`, then white ring), `outline: none`. Not shown on mouse click. |
| Scroll side-effects | none | `scrollY` 8686 before and after opening item 5 (no scrollIntoView, no anchoring jump). Opening pushes everything below down by the panel height (footer etc. reflow). |
| Reduced motion | no FAQ-specific rule | The site's 10 `prefers-reduced-motion` rules only touch hero/bento/contact classes; with `reducedMotion: 'reduce'` the panel and icon still report `transition-duration: 0.3s`. Do not add `motion-reduce:` variants. |

**Radix or hand-rolled?** Hand-rolled: zero `data-state` / `data-radix-*` / `data-orientation` attributes anywhere in `#faq`; closed panels carry no `hidden`/`inert`/`aria-hidden` (the `<p>` text is always in the DOM and merely clipped by a 0-height `overflow-hidden` grid item). **Recommendation for the clone:** a small `"use client"` component with per-row toggle state (e.g. `useState<ReadonlySet<number>>` or one boolean per row), emitting the exact markup/classes below. Do **not** use Radix `Accordion` — it toggles `hidden` on closed content, drives height via `--radix-accordion-content-height`, and adds Arrow/Home/End key handling, none of which the source does. (Radix `Collapsible` with `forceMount` could reproduce it but adds nothing.) Keep it SSR-renderable closed.

### DOM skeleton

`#faq` is a `<section>` whose **first child is `<script type="application/ld+json">` (FAQPage JSON-LD; `r0.0`, stripped from `dom.html`)**, so the visible tree starts at `r0.1`. Keep the script as first child so paths/`:first-child` match. JSON-LD is already saved at `docs/qa/assets/faq/jsonld.json` (not re-written here; a separate Organization JSON-LD lives outside `#faq` and is not part of this unit).

```
section#faq  aria-labelledby="faq-title"                                      r0    (d: block)
  class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24"
├─ script[type=application/ld+json]  (FAQPage)                                r0.0  (display:none, no box)
└─ div  class="mx-auto w-full max-w-[1440px]"                                 r0.1
   ├─ div  class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 "   r0.1.0   (heading grid; ONLY ONE child)
   │  └─ h2  class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg"   r0.1.0.0
   │     └─ span#faq-title  "Frequently asked questions"                     r0.1.0.0.0   (the aria-labelledby target lives on the span, not the h2)
   └─ div  class="mt-10 border-t border-border-default tablet:mt-14"          r0.1.1   (accordion list; NOT a <ul>; no role)
      └─ div  class="border-b border-border-default"   ×6  (item wrapper)     r0.1.1.{0..5}
         ├─ button#faq-button-{i}  type="button" aria-expanded="false" aria-controls="faq-panel-{i}"      r0.1.1.i.0
         │    class="flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7"
         │  ├─ span  (no class)  "<question>"                                r0.1.1.i.0.0
         │  └─ span  class="mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out " aria-hidden="true"   "+"   r0.1.1.i.0.1   (decorative; open state appends " rotate-45")
         └─ div#faq-panel-{i}  role="region" aria-labelledby="faq-button-{i}"  r0.1.1.i.1
              class="grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[0fr]"   (open: grid-rows-[1fr])
            └─ div  class="overflow-hidden"                                   r0.1.1.i.1.0
               └─ p  class="max-w-[68ch] pb-6 text-body-lg text-fg-secondary"  "<answer>"   r0.1.1.i.1.0.0
```

Questions (button span text, verbatim, in order; answers are in `dom.html`/`content.txt` and match the JSON-LD `text` exactly — full Q/A pairs belong to the components/typography fragments): 0 "What is BIOS?" · 1 "How does BIOS design a binder?" · 2 "Which models and tools does BIOS use?" · 3 "How long does a design run take, and what does it cost?" · 4 "Can I use BIOS as a literature research agent?" · 5 "How do I get started with BIOS?".

Decorative / a11y: only the `+` span is `aria-hidden="true"`. Panels are `role="region"` labelled by their button, always exposed (no `hidden`).

### Container

- **Root** `<section id="faq">` `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` (r0): `display:block`, full-bleed width = viewport (1440/1024/768/390), no `max-width`, no `overflow`, no `position`, **no background** (transparent over the page bg `rgb(5,6,8)`), height = content (auto). Computed padding: 1440 `96px 16px`; 1024 `96px 16px`; 768 `64px 12px`; 390 `64px 12px`.
- **Inner wrapper** `mx-auto w-full max-w-[1440px]` (r0.1): `max-width:1440px`. Because the section already has side padding, the **content width is `min(1440, vw − 2·padX)`**: 1408 @1440, 992 @1024, 744 @768, 366 @390. The 1440 cap only bites above vw 1472 (verified: 1600 → wrapper x=80 w=1440; 1920 → x=240 w=1440). Do not assume 1440 content width.
- **Horizontal padding is non-monotonic** (verified by sweep 375→1920): `<800px` 12px (`px-3`) → `800–1023px` 32px (`tablet:px-8`) → `≥1024px` 16px (`lg:px-4` overrides back down).
- **Vertical padding** (sweep): `<390px` 56px (`py-14`, verified at 375 & 389) → `390–799px` 64px (`phone:py-16`) → `≥800px` 96px (`tablet:py-24`).

### Grid / Flex Config

| Element (path) | Class → computed |
|---|---|
| Heading grid r0.1.0 | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` → `display:grid; align-items:flex-start`. **1440:** `gridTemplateColumns: 672px 672px`, rowGap 20px, columnGap 64px. **1024:** `464px 464px`, 20 / 64. **768:** `744px` (single col), rowGap 12px, columnGap 48px. **390:** `366px`, 12 / 48. (800–1023: cols 2, gap 20 / **48**; `lg:gap-x-16` = 64px only ≥1024.) The grid has **one child (the h2)** → it sits in column 1; **column 2 is an empty track** (the section is not a two-column layout: heading is *above* the list at every width, left-aligned). Grid height = h2 height (46.39 / 92.78 / 34.80 / 69.59). |
| h2 r0.1.0.0 | Grid item in col 1: width = column (672 / 464 / 744 / 366). `text-balance` → `text-wrap: balance`. `text-headline-1` = 30px / `leading-[1.16]` = 34.8px; `tablet:text-headline-1-lg` = 40px / 46.4px (≥800). Natural single-line width of "Frequently asked questions": **531.28px @40px**, **398.47px @30px**. |
| List r0.1.1 | `display:block`; `margin-top: 40px` (`mt-10`) → `56px` (`tablet:mt-14`); `border-top: 1px solid rgba(201, 212, 228, 0.12)` (`border-t border-border-default`). |
| Item wrapper r0.1.1.i | `display:block`; `border-bottom: 1px solid rgba(201, 212, 228, 0.12)`. Height = button + panel + 1px border. |
| Button r0.1.1.i.0 | `display:flex; flex-direction:row (default); justify-content:space-between; align-items:flex-start; gap:24px (gap-6, row & column); width:100%`; padding `28px 0` (`tablet:py-7`, ≥800) / `24px 0` (`py-6`, <800); no horizontal padding, no border/background; `text-align:left`; `cursor:pointer`. Children: question `<span>` (flex item, `flex: 0 1 auto`, text wraps; `display` computed block) and icon `<span>` (`shrink-0`, `margin-top:2px`, `display:block` 14.4×24). Question width available = content − 24 − 14.4 (e.g. 327.6 @390). |
| Panel r0.1.1.i.1 | `display:grid` (single implicit column, `gridTemplateColumns: <content width>px`), `grid-template-rows: 0fr` closed → `1fr` open, 300 ms ease-out. Width = full row. |
| Panel inner r0.1.1.i.1.0 | Grid item, `overflow: hidden` (x & y) → auto min-size 0 → collapses to 0 height when the row track is 0fr. |
| Answer p r0.1.1.i.1.0.0 | `display:block; max-width: 68ch` (= **811.512px** at Geist 18px) → left-aligned, width = `min(container, 811.51px)`; `padding-bottom: 24px` (`pb-6`) **inside the `<p>`** (so it collapses away with the panel; no gap when closed). No margin. |

Why button height is 82 / 74 on single-line rows: **it is driven by the icon, not the text** — icon box = `mt-0.5` 2px + 24px line = 26px > question line 24.3px, so height = 2·padY + 26 = **82** (≥800) / **74** (<800). When the question wraps to 2 lines (48.6px) height = 2·24 + 48.6 = **96.6** (only @390, rows 3 and 4).

### Breakpoint Behavior

Regimes (all min-width step-ups): `phone:` ≥390, `tablet:` ≥800, `lg:` ≥1024. **1440** = phone+tablet+lg. **1024** = phone+tablet+lg (exactly at the `lg:` threshold). **768** = phone only (390 ≤ 768 < 800 → tablet classes NOT active; behaves like mobile). **390** = phone only (exactly at the `phone:` threshold; `phone:py-16` active).

| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
| Root height (r0) | 793.39 | 839.78 | 653.80 | 733.78 |
| Section padding (T/R/B/L) | 96 16 96 16 | 96 16 96 16 | 64 12 64 12 | 64 12 64 12 |
| Class causing padding | `tablet:py-24`, `lg:px-4` | `tablet:py-24`, `lg:px-4` | `phone:py-16`, `px-3` | `phone:py-16`, `px-3` |
| Content width | 1408 | 992 | 744 | 366 |
| Heading grid cols | 2 × 672 (col 2 empty) | 2 × 464 (col 2 empty) | 1 × 744 | 1 × 366 |
| Heading grid gap (row / col) | 20 / 64 | 20 / 64 | 12 / 48 | 12 / 48 |
| h2 font / line-height / lines | 40px / 46.4px / 1 | 40px / 46.4px / **2** ("Frequently" / "asked questions", balanced) | 30px / 34.8px / 1 | 30px / 34.8px / **2** ("Frequently" / "asked questions") |
| h2 → list gap (`mt-*`) | 56 (`tablet:mt-14`) | 56 | 40 (`mt-10`) | 40 |
| Button padY / height (1-line) | 28 / 82 | 28 / 82 | 24 / 74 | 24 / 74 (rows 3, 4 wrap → 96.6) |
| Item wrapper height (closed) | 83 ×6 | 83 ×6 | 75 ×6 | 75, 75, 75, **97.6, 97.6**, 75 |
| List height (closed) | 499 | 499 | 451 | 496.2 |
| Answer `<p>` width | 811.5 (68ch cap) | 811.5 | 744 (container-limited) | 366 |
| Answer lines / `<p>` h (closed rows 0–5) | 3,4,3,2,3,2 / 113.06, 142.75, 113.06, 83.38, 113.06, 83.38 | same as 1440 | same as 1440 (744 ≥ needed width) | 6,8,7,4,6,4 / 202.13, 261.50, 231.81, 142.75, 202.13, 142.75 |
| Section height, all 6 open | 1442.08 | 1488.47 | 1302.48 | 1916.84 |
| Elements `display:none` | none | none | none | none |

Threshold behaviours (sweep): `<390` py 56; 390 → 64; **799 → 800** flips py 64→96, px 12→32, grid to 2 cols, h2 30→40px, `mt` 40→56, button padY 24→28; **1023 → 1024** flips only px 32→16 and column-gap 48→64. **Why 1440 → 1024 grows +46.4px**: at 1024 the h2 column is 464px < the 531.28px the 40px headline needs on one line, so `text-balance` wraps it to 2 lines (+46.4) — everything else is identical (py 96, mt 56, list 499). The h2 stays 2 lines for every width from 800 up to ≈1158 (needs column ≥ 531.28 → `(vw − 32 − 64)/2`); measured 1 line at 1279. **1024 → 768 (−186.0)**: py −64, h2 92.8 → 34.8 (−58), mt −16, six rows × −8 = −48. **768 → 390 (+80)**: h2 wraps to 2 lines (+34.8) and rows 3 & 4 wrap their questions (+22.6 each). Heading wraps at 30px whenever vw < ≈422 (column < 398.47). Answer `<p>` width follows `min(container, 811.51)` (e.g. 736 @800, 811.5 from ≈ 836 up).

### Z-index / Position

None. Every element is `position: static`; no `z-index`, `isolation`, `pointer-events`, `transform` (at rest), `opacity`, or background on any of the 48 records (checked the full 1440 dump; only `cursor: pointer` on the 6 buttons). Clipping: the only `overflow` is `overflow:hidden` on each panel inner div (r0.1.1.i.1.0) — it clips the answer `<p>` (and its `pb-6`) to the animating row track. Focus ring is a `box-shadow` on the button (not clipped: neither wrapper nor list has overflow). The rotated icon paints outside its 14.4×24 box by ≈6px each side but nothing clips it. No sticky/fixed anywhere in this unit.

### Measured geometry

Root-relative (`elements.<vw>.jsonl`), all rows closed. Item `i` = 0…5. Icon and question-span rows use the same `i` offsets.

**1440** (root 1440 × 793.4)

| Element | x | y | w | h |
|---|---|---|---|---|
| section r0 | 0 | 0 | 1440 | 793.4 |
| wrapper r0.1 | 16 | 96 | 1408 | 601.4 |
| heading grid r0.1.0 | 16 | 96 | 1408 | 46.4 |
| h2 r0.1.0.0 (text 531.3 wide) | 16 | 96 | 672 | 46.4 |
| list r0.1.1 (border-top at y 198.4) | 16 | 198.4 | 1408 | 499 |
| item wrapper i | 16 | 199.4 + 83·i | 1408 | 83 |
| button i | 16 | 199.4 + 83·i | 1408 | 82 |
| question span i (row 0: 114.6 · 1: 264.8 · 2: 326.5 · 3: 456.2 · 4: 370.5 · 5: 258.0 wide) | 16 | 227.4 + 83·i | (as listed) | 24.3 |
| `+` icon i | 1409.6 | 229.4 + 83·i | 14.4 | 24 |
| panel i (closed) | 16 | 281.4 + 83·i | 1408 | 0 |
| answer p i (clipped; y = panel y) | 16 | 281.4 + 83·i | 811.5 | 113.1 / 142.8 / 113.1 / 83.4 / 113.1 / 83.4 |
| last border-b line | 16 | 697.4 (= 614.4 + 83) | 1408 | 1 (inside 83 wrapper) |

Bottom padding: 697.4 + 96 = 793.4 ✓. Open item 0 alone → root 906.45 (+113.06); open item 1 too → 1049.20 (+142.75); item wrappers below shift down by the panel height, e.g. item 1 wrapper y 395.45 with item 0 open (+113.06).

**1024** (root 1024 × 839.8): wrapper 16/96/992/647.8; grid 16/96/992/92.8; h2 16/96/**464**/92.8; list 16/**244.8**/992/499; item wrapper y = 245.8 + 83·i; button h 82; icon x **993.6**, y = 275.8 + 83·i; panel y = 327.8 + 83·i; answer p w 811.5.

**768** (root 768 × 653.8): wrapper 12/64/744/525.8; grid 12/64/744/34.8; h2 12/64/744/34.8; list 12/**138.8**/744/**451**; item wrapper y = 139.8 + 75·i, h 75; button h **74**; question span y = 163.8 + 75·i; icon x **741.6**, y = 165.8 + 75·i; panel y = 213.8 + 75·i; answer p w **744**.

**390** (root 390 × 733.8): wrapper 12/64/366/605.8; grid 12/64/366/**69.6**; h2 12/64/366/69.6; list 12/**173.6**/366/**496.2**; item wrapper y/h: 174.6/75, 249.6/75, 324.6/75, **399.6/97.6, 497.2/97.6**, 594.8/75; button h 74 / 74 / 74 / **96.6 / 96.6** / 74; question span width **327.6** (= 366 − 24 gap − 14.4 icon); wrapped spans 327.6 × 48.6; icon x **363.6**, y = row top + 26 (row 0: 200.6); answer p w **366**. Tight fit: row 2 "Which models and tools does BIOS use?" has natural width 326.5 vs 327.6 available (1.1px slack) — use the real Geist 300 @18px, otherwise it wraps and every y below shifts by 24.3px.

**All six open** (each panel height = `<p>` height incl. its 24px pb; row = button + panel + 1): @1440/1024/768 panels 113.06 / 142.75 / 113.06 / 83.38 / 113.06 / 83.38 (sum 648.69); @390 panels 202.13 / 261.50 / 231.81 / 142.75 / 202.13 / 142.75 (sum 1183.07).

### Anti-patterns to avoid

- **Do not** build a side-by-side heading | list layout; the heading is always above the list, left-aligned. The heading grid's second column is intentionally empty (keep the 2-col grid classes anyway — they define the h2 width and therefore where it wraps at 800–1158px).
- **Do not** hand-set the h2's line break. The 2-line wrap at 800–1158px and <422px comes from `text-balance` + column width.
- **Do not** use Radix `Accordion` (adds `hidden`, `data-state`, arrow/Home/End nav, height-var animation). **Do not** implement single-open behaviour — opening a row must not close others, and opening never scrolls the page.
- **Do not** animate `height`/`max-height` or toggle `hidden`/`display:none` on panels; the mechanism is `grid-template-rows: 0fr ↔ 1fr` with an `overflow-hidden` child and `p` padding *inside* the child (put `pb-6` on the wrapper instead and a 24px gap stays visible when closed).
- **Do not** put the divider on the button or panel. `border-t` is on the list (1px, once) and `border-b` on each item wrapper (1px ×6); the wrapper height is button + panel + 1px.
- **Do not** give the button a fixed height or a line-height-derived height: 82 / 74 is `2·padY + 26px` (icon `mt-0.5` + 24px), and it grows to 96.6 only when the question wraps (@390).
- **Do not** add hover styles (background, color, icon change). **Do not** add ArrowUp/Down/Home/End handling or `motion-reduce:` variants — the source has neither.
- **Do not** swap the icon `+` for `−`/an SVG, or rotate with an inline `transform`; append `rotate-45` (Tailwind v4 `rotate` property) to the same span, `aria-hidden`, glyph `+` in `font-mono` 24px / `leading-none`.
- **Do not** treat `max-w-[1440px]` as the content width (it is 1408 @1440) or make `px` monotonic (12 → 32 → 16).
- **Do not** cap the answer `<p>` at a px value; use `max-w-[68ch]` (= 811.512px in Geist 18px; container-limited below ≈ 836px viewport width).
- **Do not** use `vh`/min-height for the section; height is content-only (793.4 @1440 closed).
- **Do not** give the section a background, z-index or position; nothing here overlaps.

## Flags for merge

- **Custom utilities not in `clone/src/app/globals.css`:** the source classes `text-headline-1` (30px/34.8px, lh 1.16), `text-headline-1-lg` (40px/46.4px), `text-headline-3` (18px/24.3px, lh 1.35, weight 300), `text-body-lg` (18px/29.7px, lh 1.65, weight 400), `text-fg` (`rgb(201, 212, 228)`), `text-fg-secondary` and `text-fg-muted` (both computed `rgb(147, 154, 166)` here — Colors agent to confirm they are the same or different tokens), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` (`rgb(5, 6, 8)`) do not exist in the clone (only `bios-*` token utilities do). Typography/Colors fragments must supply the mapping; I only cross-checked computed px/colors.
- `font-heading` note: the h2 computes `twkEverett` (source heading font → clone `font-heading`); the question/answer text is **Geist** (`font-sans`); the `+` is Red Hat Mono (`font-mono`). h2/question weight 300, answer 400.
- Spacing/Components agents: the **tablet-band padding 32px is real and non-monotonic** (12 → 32 → 16); `mt-10` → `tablet:mt-14`; button `py-6` → `tablet:py-7`; the answer bottom padding lives on the `<p>`.
- The h2 `id` for `aria-labelledby="faq-title"` is on the inner `<span id="faq-title">`, not the `<h2>`.
- `docs/qa/assets/faq/jsonld.json` already existed (written by another agent) and contains the FAQPage; I did not overwrite it. I confirmed the rendered `#faq` script's Q/A text is identical to the DOM answer text for all 6 pairs (`dom.html`).
- Not verified: close-animation was sampled only at 1440 (assumed identical at other widths — same class swap); hash/deep-link auto-open of a row was not tested; the closed-panel text remains in the accessibility tree (no `hidden`/`inert`) — replicate as-is or note it as an a11y quirk, not a bug to "fix" silently.
- Scratch probes and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-layout/` (`probe1..5.mjs`, `probe1.out.json`, `probe2.out.json`).
