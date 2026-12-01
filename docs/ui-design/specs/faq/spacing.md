## Spacing — FAQ

> Unit `faq` (`#faq`, "Frequently asked questions"), https://ai.bio.xyz/. Sources: `docs/qa/sections/faq/elements.{1440,1024,768,390}.jsonl`
> (paths `r0…` below), `dom.html`, and an isolated-Playwright verification run (widths 1440/1024/900/800/799/768/390/375; open-state
> at 1440/768/390; script + raw output in the scratchpad `faq-spacing/`). All px are **computed** values. Every class string is copied
> verbatim from `cls`. Breakpoint reminder: `phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px`
> (so at **768px `phone:` is on and `tablet:` is off**). Tailwind base `--spacing: .25rem` (`docs/qa/styles.json`), so step *n* = 4n px.

### Section container

Root `r0` — `<section id="faq" aria-labelledby="faq-title">`
class: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24`

| viewport | padding top/bottom | padding left/right | resolving classes | root height |
|---|---|---|---|---|
| 1440 | **96px** | **16px** | `tablet:py-24`, `lg:px-4` (lg wins over `tablet:px-8` — declared later) | 793.39 |
| 1024 | **96px** | **16px** | `tablet:py-24`, `lg:px-4` | 839.78 |
| 800–1023 (verified at 800 and 900) | 96px | **32px** | `tablet:py-24`, `tablet:px-8` | 839.78 |
| 768 | **64px** | **12px** | `phone:py-16`, `px-3` | 653.80 |
| 390 | **64px** | **12px** | `phone:py-16`, `px-3` | 733.78 |
| <390 (verified at 375) | 56px | 12px | `py-14`, `px-3` | 740.38 |

Padding is symmetric top/bottom (no asymmetry anywhere). Section has no margin, no border, no fixed/min height — height is 100% content-derived.

Inner wrapper `r0.1`: `mx-auto w-full max-w-[1440px]` — **no padding, no margin other than auto**. Effective width = viewport − 2×section px: **1408 / 992 / 744 / 366** at 1440/1024/768/390 (x = 16/16/12/12). The 1440px cap is **not** what limits width at a 1440px viewport (16px section padding already does); it only binds at viewports > 1472px (1440 + 2×16), where the wrapper centres via `mx-auto` `[UNVERIFIED — derived from classes; not measured above 1440]`. Builder: keep `max-w-[1440px]`, do not hard-code 1408.

### Component spacing

Coordinates: `y` relative to the `#faq` top, 1440px viewport, all panels collapsed.

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | 96px 16px (1440) — see table above | 0 | – | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` |
| Wrapper (`r0.1`) | 0 | `0 auto` | – | `mx-auto w-full max-w-[1440px]` |
| Heading grid (`r0.1.0`) | 0 | 0 | col-gap **64px** (≥1024) / **48px** (<1024); row-gap **20px** (≥800) / **12px** (<800) — *row-gap has no visible effect: the grid has exactly one child (single row); col-gap only sets the width of the two `1fr` columns* | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` (note trailing space in source) |
| Heading `h2` (`r0.1.0.0`) | 0 | 0 | – | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` — height = lines × line-height (46.4px @40px, 34.8px @30px); child `span#faq-title` is inline, no spacing |
| List wrapper (`r0.1.1`) | 0 | margin-top **56px** (≥800) / **40px** (<800); `border-top: 1px solid rgba(201, 212, 228, 0.12)` | – | `mt-10 border-t border-border-default tablet:mt-14` |
| Item (`r0.1.1.{0-5}`) | 0 | 0 | – | `border-b border-border-default` — `border-bottom: 1px solid rgba(201, 212, 228, 0.12)`; item height = button + panel + 1px |
| Button row (`r0.1.1.{i}.0`) | **28px 0** (≥800) / **24px 0** (<800); **no horizontal padding** | 0 | col-gap **24px** (title ↔ icon) | `flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7` |
| Title `span` (`…0.0`) | 0 | 0 | – | *(no class)* — `display:block`, 18px / 24.3px; wraps within `366 − 24 − 14.4 = 327.6px` at 390 (items 3 and 4 → 2 lines, 48.6px) |
| Icon `span` "+" (`…0.1`) | 0 | margin-top **2px** | – | `mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out ` (open state appends `rotate-45`; closed has a trailing space) — box **14.4 × 24px** (Red Hat Mono 0.6em glyph; `leading-none` → 24px line-height) |
| Panel (`…1`) | 0 | 0 | – | `grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[0fr]` (open: `grid-rows-[1fr]`); attrs `id="faq-panel-i" role="region" aria-labelledby="faq-button-i"` |
| Panel inner (`…1.0`) | 0 | 0 | – | `overflow-hidden` (this is what lets the `0fr` row collapse to 0 — no padding/margin on it, so nothing leaks) |
| Answer `p` (`…1.0.0`) | **0 0 24px 0** (bottom only) | 0 | – | `max-w-[68ch] pb-6 text-body-lg text-fg-secondary` — max-width **811.512px** (68ch @ Geist 18px), 18px / 29.7px |

Row geometry inside the button (1440): content box = 82 − 56 = **26px**, set by the icon (`mt-0.5` 2px + 24px), *not* the 24.3px title line. So the title text sits at button-top + 28px, the icon box at button-top + 30px, and the visual gap under a one-line title is 28 + 1.7 = 29.7px. `items-start` keeps both top-aligned (title y=227.4, icon y=229.4 for item 0). At 390 the two-line titles (48.6px) exceed the icon, so height = 48.6 + 48 = 96.6px.

### Vertical rhythm

1440px, `y` from section top (`r0`), collapsed state — every gap is verified to sum to 793.39:

1. **0 → 96 (96px)** — section `padding-top` (`tablet:py-24`).
2. **96 → 142.4: `h2`, 46.4px** (one line, `leading-[1.16]` × 40px). Grid container `r0.1.0` is the same 46.4px (single row).
3. **142.4 → 198.4 (56px)** — `margin-top` on the list wrapper (`tablet:mt-14`). Not a gap/padding: the heading grid has no bottom spacing. (<800: `mt-10` = 40px.)
4. **198.4 → 199.4 (1px)** — list `border-top` (rgba(201, 212, 228, 0.12)).
5. **Items 0–5 (pitch 83px)**, item tops at y = 199.4 / 282.4 / 365.4 / 448.4 / 531.4 / 614.4. Each item = 28px pad-top + 26px row content + 28px pad-bottom (=82 button) + 0px collapsed panel + 1px `border-b`. There is **no gap/margin between items** — only the shared 1px hairlines.
6. **697.4 → 793.4 (96px)** — section `padding-bottom` (last item's `border-b` ends at 697.4).

Open state (verified by click, 1440): panel height animates 0 → **`p` height** (= wrapped lines × 29.7px + 24px `pb-6`). The answer text starts flush at the button's bottom edge (`p` has no top padding or margin), so title-text-bottom → answer-text-top = 28px button `pb-7` + 1.7px = 29.7px; answer-text-bottom → item hairline = 24px. Measured open heights at 1440 and 768 (clicked; 1024 identical per the collapsed `p` rects in `elements.1024.jsonl`): item 0 **113.06** (3 lines), item 1 **142.75** (4), item 2 **113.06** (3), item 3 **83.4** (2), item 4 **113.06** (3), item 5 **83.4** (2). At 390 (366px wide `p`): **202.13 / 261.5 / 231.8 / 142.8 / 202.13 / 142.8** (6/8/7/4/6/4 lines). Item 0 open at 1440 → item 196.06, section **906.45** (= 793.39 + 113.06); items 0+1 open → section **1049.20**. At 768 item 0 open → 766.86; at 390 → 935.91. Items open **independently** (opening item 1 did not close item 0; both `aria-expanded="true"`); closing both returns exactly to the base height. Icon: `rotate-45` (CSS `rotate: 45deg`, not `transform`), layout box unchanged (14.4×24), only the visual bbox grows to ~27.2px.

Timing that affects layout: panel `transition: grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)` (`duration-300 ease-out`); icon `transition-property: transform, translate, scale, rotate; 0.3s` (`ease-out`); button `transition-colors` 0.15s cubic-bezier(0.4, 0, 0.2, 1). Hover produces **no** computed-style change (`hover.json`).

### Spacing scale detected

Ascending, with Tailwind step (all multiples of `--spacing` 4px, plus hairlines and one `ch` unit):

- `1px` — `border-t` / `border-b` (hairlines)
- `2px (0.5)` — icon `mt-0.5`; also the focus-ring widths (`ring-2`, `ring-offset-2`)
- `12px (3)` — `px-3` (<800), `gap-y-3` (<800, no visible effect)
- `16px (4)` — `lg:px-4` (≥1024)
- `20px (5)` — `tablet:gap-y-5` (≥800, no visible effect)
- `24px (6)` — button `gap-6`, `pb-6` on answer, `py-6` (<800)
- `28px (7)` — `tablet:py-7` on button (≥800)
- `32px (8)` — `tablet:px-8` (800–1023)
- `40px (10)` — `mt-10` (<800)
- `48px (12)` — `gap-x-12` (<1024, only affects heading column width)
- `56px (14)` — `tablet:mt-14` (≥800); `py-14` (<390)
- `64px (16)` — `phone:py-16` (390–799); `lg:gap-x-16` (≥1024)
- `96px (24)` — `tablet:py-24` (≥800)
- `68ch` = 811.512px — `max-w-[68ch]` (answer measure; Geist @18px → 11.934px/ch)

### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section padding-y (`r0`) | 96 | 96 | 64 | 64 | `phone:py-16` → `tablet:py-24` (also 56 at <390 via `py-14`) |
| Section padding-x (`r0`) | 16 | 16 | 12 | 12 | `px-3` → `tablet:px-8` (32, 800–1023) → `lg:px-4` (16) |
| Wrapper width (`r0.1`) | 1408 | 992 | 744 | 366 | derived: viewport − 2×padding-x |
| Heading grid columns (`r0.1.0`) | `672px 672px` | `464px 464px` | `744px` (1 col) | `366px` (1 col) | `grid-cols-1` → `tablet:grid-cols-2` |
| Heading grid col-gap | 64 | 64 | 48 | 48 | `gap-x-12` → `lg:gap-x-16` (48 at 800–1023) |
| Heading grid row-gap | 20 | 20 | 12 | 12 | `gap-y-3` → `tablet:gap-y-5` (no visible effect, single child) |
| `h2` box (w × h) | 672 × 46.4 (1 line) | 464 × 92.8 (2 lines) | 744 × 34.8 (1 line) | 366 × 69.6 (2 lines) | width derived from grid; lines from wrapping (see below); type size 40 → 30px |
| List `margin-top` (`r0.1.1`) | 56 | 56 | 40 | 40 | `mt-10` → `tablet:mt-14` |
| Button `padding-y` (`…0`) | 28 | 28 | 24 | 24 | `py-6` → `tablet:py-7` |
| Button height (1-line row) | 82 | 82 | 74 | 74 | derived (26 + 2×py) |
| Item height (1-line / 2-line title) | 83 / – | 83 / – | 75 / – | 75 / 97.59 | derived (button + 1px border); 2-line titles only at 390 (items 3, 4) |
| Icon y-offset from button top | 30 | 30 | 26 | 26 | py + `mt-0.5` |
| List height (`r0.1.1`) | 499 | 499 | 451 | 496.19 | 6 items + 1px top border |
| Answer `p` width | 811.51 (cap) | 811.51 (cap) | 744 (full) | 366 (full) | `max-w-[68ch]` vs wrapper width |
| Answer text lines (items 0–5) | 3/4/3/2/3/2 | 3/4/3/2/3/2 | 3/4/3/2/3/2 | 6/8/7/4/6/4 | wrapping |
| **Root height** | **793.39** | **839.78** | **653.80** | **733.78** | sum of the above |

Why 1440 → 1024 **grows** by 46.39px (793.39 → 839.78): only the heading changes — at ≥800px it lives in a 2-column grid (`tablet:grid-cols-2`) so the `h2` is confined to half of the wrapper. At 1440 that column is 672px and "Frequently asked questions" (531.3px wide) fits on one line; at 1024 the column is 464px (< 531.3) so it wraps to two lines (`text-balance` → "Frequently / asked questions", 314.2px wide): +1 × 46.4px line. Everything else (padding 96, mt 56, 6 × 83 + 1) is identical. The same wrap occurs at 800–1023 (columns 344–464px). Below 800 the grid is 1-col so the heading is full width again: 768 (744px) is one line (398.5px wide at 30px), 390 (366px) wraps again (+34.8px). Accounting: 1024 → 768 is −186 = −64 (padding) −58 (heading 92.8 → 34.8) −16 (mt) −48 (6 × 8px button padding); 768 → 390 is +80 = +34.8 (heading wrap) + 45.2 (2 × 22.6px title wraps on items 3 and 4).

### Sizes that behave like spacing

- **Fixed:** none of substance. No `w-*`/`h-*`/`min-h-*`/`aspect-*` utilities exist in the unit; `w-full` on the wrapper and button are the only sizing classes. Icon box is font-derived.
- **Icon "+" box** 14.4 × 24px: derived from `text-2xl` (24px) + `leading-none` (line-height 24px) + Red Hat Mono advance (0.6em = 14.4px). `shrink-0` keeps it from squeezing; it sits flush right (x = wrapper right − 14.4, e.g. 1409.6 at 1440). It defines the 26px minimum row height (2px margin + 24px). Do not hard-code a width/height on it — use the font metrics (Red Hat Mono/`font-mono`); if the stand-in font's advance differs, the box just changes width slightly with no layout impact.
- **Title `span`:** no width class, `display:block`; its wrap width is *derived* (`wrapper − 24px gap − 14.4px icon`). Its 24.3px height = `text-headline-3` line-height (1.35 × 18px). Item heights therefore follow the clone's typography tokens — the builder's `text-headline-3` MUST yield 24.3px line-height, or item pitch drifts from 83/75.
- **Answer `p`:** `max-w-[68ch]` (811.512px @ Geist 18px) is a **derived measure — keep `68ch`, do not hard-code 811.5px**. Line-height 29.7px (`text-body-lg`, 1.65 × 18px) drives panel height: lines × 29.7 + 24.
- **Panel height:** derived — `grid-rows-[0fr]` ↔ `grid-rows-[1fr]` with `overflow-hidden` child. Never set a px/`max-height` on it; opening must push everything below down by the natural content height (see measured values above).
- **Heading column width:** derived from `grid-cols-2` minus gap (`(wrapper − gap)/2`: 672 @1440, 464 @1024, 394 @900, 344 @800). This is what triggers the 1024 wrap, so keep the 2-col grid (with one child) instead of `max-w` on the heading, or the wrap point will move.
- **Hit targets:** the entire button (`w-full`, full wrapper width × 82/74/96.6px) is the click target, `cursor-pointer`; there is **no** inset/negative-inset hit area and no separate target for the icon.
- **Focus ring (no layout impact):** `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-bg` → computed `box-shadow: rgb(5, 6, 8) 0 0 0 2px, rgb(255, 255, 255) 0 0 0 4px` (verified with keyboard Tab at 1440); `outline` is removed. The ring extends 4px outside the button box, i.e. into the section's horizontal padding (16px / 12px), so it is not clipped.

### Tailwind mapping

Exact px → class as used in this unit (copy the classes; do not recompute):

| px | class (where) |
|---|---|
| 2px | `mt-0.5` (icon), `ring-2`, `ring-offset-2` |
| 12px | `px-3` (section, <800); `gap-y-3` (grid, <800) |
| 16px | `lg:px-4` (section, ≥1024) |
| 20px | `tablet:gap-y-5` (grid, ≥800) |
| 24px | `gap-6` (button); `py-6` (button, <800); `pb-6` (answer `p`) |
| 28px | `tablet:py-7` (button, ≥800) |
| 32px | `tablet:px-8` (section, 800–1023) |
| 40px | `mt-10` (list, <800) |
| 48px | `gap-x-12` (grid, <1024) |
| 56px | `tablet:mt-14` (list, ≥800); `py-14` (section, <390) |
| 64px | `phone:py-16` (section, 390–799); `lg:gap-x-16` (grid, ≥1024) |
| 96px | `tablet:py-24` (section, ≥800) |
| 1px | `border-t` (list), `border-b` (each item), colour `border-border-default` = `#c9d4e41f` = rgba(201, 212, 228, 0.12) |
| 1440px | `max-w-[1440px]` (wrapper) |
| 68ch | `max-w-[68ch]` (answer `p`) |

Resolved class skeleton to reproduce (spacing-bearing parts only; type/colour classes as quoted in the table above):

```
section#faq        px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24
 div               mx-auto w-full max-w-[1440px]
  div (grid)       grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16
   h2              text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg
  div (list)       mt-10 border-t border-border-default tablet:mt-14
   div (item)×6    border-b border-border-default
    button         flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left … tablet:py-7
     span + span   (title) + mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out [rotate-45]
    div (panel)    grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[0fr] | grid-rows-[1fr]
     div           overflow-hidden
      p            max-w-[68ch] pb-6 text-body-lg text-fg-secondary
```

## Flags for merge

- **Token utilities missing from the clone:** the source uses theme utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `border-border-default`, `ring-offset-bg`. A grep of `clone/src` finds none of them (the clone's globals define `bios-*` colours only). Layout depends on their **line-heights**: headline-1 = 40px/46.4px (≥800) and 30px/34.8px (<800) (the `leading-[1.16]` class is also explicit), headline-3 = 18px/24.3px (1.35), body-lg = 18px/29.7px (1.65). Typography/colors agents must define them (or the builder must inline px) — otherwise item pitch (83/75px) and panel heights won't match. Colours seen: border `rgba(201, 212, 228, 0.12)`, title `rgb(201, 212, 228)`, icon `rgb(147, 154, 166)`, answer `rgb(147, 154, 166)`, ring offset `rgb(5, 6, 8)`.
- **Layout dimension:** at ≥800px the heading sits in a 2-col grid but it is the only child — the right column is empty, and the list is a full-width sibling *below* the grid (not beside the heading). The 1024 height increase is heading wrap only (explained above). Don't "fix" it by giving the heading `max-w-none`.
- **Components/behaviour (verified while measuring):** multiple items can be open simultaneously; each toggles independently; open = panel `grid-rows-[1fr]` + icon class `rotate-45` (the "+" glyph is not swapped); `aria-expanded` flips `"false"` → `"true"`. Icon rotation uses the CSS `rotate` property (Tailwind v4), so `getComputedStyle(...).transform` stays `none`. Keyboard focus ring measured; hover changes nothing.
- **Not verified:** wrapper centring above a 1472px viewport (derived from `max-w-[1440px] mx-auto` only); the 800–1023 band was measured only at 800 and 900 (px 32, heading columns 344/394px, both wrap to 2 lines).
- **RECON check:** the `grid-template-rows: 0fr ↔ 1fr` mechanism claimed in the unit brief (`docs/RECON.md` itself not read) is confirmed (`grid-rows-[0fr]` / `grid-rows-[1fr]`, transition `grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)`). The panel is hand-rolled — no `data-state` / `data-radix-*` attributes were present.
