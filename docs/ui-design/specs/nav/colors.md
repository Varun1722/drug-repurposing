## Colors — Nav

Source: `docs/qa/sections/nav/` (`elements.1440.jsonl`, `dom.html`, `hover.json`, `svgs/0-2.svg`, `custom-css.css` = empty, `anims.json` = empty, screenshots at 1440/1024/768/390) plus my own isolated-Playwright runs against https://ai.bio.xyz/ for everything the static extract cannot show: the **open mobile drawer** (it is not in the DOM until opened, so the extract has no data for it), keyboard-focus states, mouse-down states, scroll invariance, `prefers-color-scheme: light` emulation, and **pixel sampling** of screenshots (PIL) to confirm composited colors. Scratch scripts/PNGs: `.../scratchpad/nav-colors/` (`probe1-7.mjs`, `drawer-*.png`, `h4-*.png`, `desk-*.png`).

Headline: the whole unit is **achromatic** — white, near-black, one off-white (`#edecec`) — with **zero gradients, zero blur, zero color animation beyond 0.15 s hover fades**. No `--bios-*` variable is read; every color is a Tailwind class or arbitrary value that ports over verbatim. `elements.<1024|768|390>.jsonl` only carry `color`/`opacity` (no backgrounds), but class strings are identical at all viewports and I re-measured backgrounds live at 390 and 768 — values below hold at every width.

### Palette

Composite = the flat color you would eyeball from a screenshot (verified by pixel sample where marked ✔).

| Role | Exact value | Existing token / utility in globals.css | Used on (paths) |
|---|---|---|---|
| Nav bar fill | `#0a0a0a` = `rgb(10, 10, 10)` | **NEW** — no token equals it (`bios-ink` is `#050608`, `bios-surface` `#0f0f0f`). Port as `bg-[#0a0a0a]` ✔ px (10,10,10) | `r0` (`<nav>`) |
| Nav bottom hairline | `rgba(255, 255, 255, 0.1)` inset 0 −1px → composite `rgb(34, 34, 34)` ✔ px (34,34,34) at y=49 | NEW as an arbitrary shadow `shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` (no token; `bios-border-*` are `#c9d4e4` tinted, not white) | `r0` |
| Cell divider (vertical hairlines between logo / links) | `rgba(255, 255, 255, 0.1)` 1px right border (`divide-white/10`) → composite over `#0a0a0a` ≈ `rgb(35, 34, 35)` ✔ px | Tailwind `divide-white/10` (default `--color-white`) — no bios token | `r0.0.0` (logo anchor `r0.0.0.0` gets border-right) and `r0.0.0.1.0`–`.5` (Software … Developers). **`r0.0.0.1.6` Contact has no border** (last child) |
| Logo mark + wordmark | `#ffffff` = `rgb(255, 255, 255)` (`fill="currentColor"` ← `text-white`) | Tailwind `text-white` (`--color-white: #fff`, Tailwind default, not overridden in globals.css) | `r0.0.0.0` (color), `r0.0.0.0.0` (mark svg), `r0.0.0.0.1` (wordmark svg) |
| Desktop link text (all 7) | `#ffffff` (`rgb(255, 255, 255)`; `-webkit-text-fill-color` same) | `text-white` | `r0.0.0.1.0`–`r0.0.0.1.6` |
| Desktop link hover / keyboard-focus fill | `rgba(255, 255, 255, 0.07)` → composite `rgb(27, 27, 27)` ✔ px (27,27,27). Chrome serialises it as `oklab(0.999994 0.0000455678 0.0000200868 / 0.07)` — that is only `color-mix(in oklab, #fff 7%, transparent)`; **do not copy the oklab string**, use the class | `hover:bg-white/[0.07]` + `focus-visible:bg-white/[0.07]` (arbitrary alpha, works in Tailwind v4 as-is) | `r0.0.0.1.0`–`.6` |
| "Try BIOS" CTA fill | `#edecec` = `rgb(237, 236, 236)` ✔ px | **`bg-bios-paper`** (`--color-bios-paper: #edecec`, exact). Source literal is `bg-[#edecec]`; either is byte-identical output | `r0.0.1.0` |
| "Try BIOS" CTA text | `#13120a` = `rgb(19, 18, 10)` | **NEW** — no token. Port `text-[#13120a]` | `r0.0.1.0` |
| Hamburger icon (3 bars / X) | `#ffffff` stroke `currentColor`, 1.5px, round caps, `fill="none"` | `text-white` | `r0.0.2.0` (button), `r0.0.2.0.0` (svg) |
| Hamburger focus-ring offset color | `#0a0a0a` | NEW (`ring-offset-[#0a0a0a]`, same value as nav fill) | `r0.0.2.0` |
| Drawer fill | `#050608` = `rgb(5, 6, 8)` ✔ px (5,6,8) | **`bg-bios-ink`** (`--color-bios-ink: #050608`, exact). Source literal `bg-[#050608]` | `#mobile-nav` (opens only <800px; see below) |
| Drawer link text | `#ffffff` | `text-white` | `#mobile-nav a` × 6 (`.../span > span` label) |
| Drawer link hover text | `rgba(255, 255, 255, 0.7)` (composite on `#050608` ≈ `rgb(180, 180, 181)`) | `hover:text-white/70` | same |
| Drawer link underline | `rgba(255, 255, 255, 0.1)` 1px bottom border → composite `rgb(30, 31, 33)` ✔ px (30,31,33) | `border-b border-white/10` | each of the 6 links (the last one, Developers, keeps its border) |
| Drawer trailing "/" glyph | `rgba(255, 255, 255, 0.28)` (composite ≈ `rgb(75, 76, 77)`) | `text-white/28` (Tailwind emits `rgba(255,255,255,0.28)` with a `color-mix` upgrade under `@supports`) | `span[aria-hidden]` in each drawer link |
| Drawer "DIRECT" label | `rgba(255, 255, 255, 0.35)` (composite ≈ `rgb(93, 93, 95)`) | `text-white/35` | `#mobile-nav p` |
| Drawer "CONTACT" pill — rest | text `#ffffff`; border 1px `rgba(255, 255, 255, 0.2)` → composite `rgb(55, 56, 57)` ✔ px (55,56,57); fill transparent (`rgba(0,0,0,0)`) | `text-white border border-white/20` | `#mobile-nav a[href="/contact"]` |
| Drawer "CONTACT" pill — hover / focus-visible | fill `#ffffff`, border `#ffffff`, text `#000000` (`rgb(0, 0, 0)`) ✔ px (255,255,255) | `hover:border-white hover:bg-white hover:text-black` / `focus-visible:border-white focus-visible:bg-white focus-visible:text-black` (`--color-black: #000` is a Tailwind default) | same |
| Drawer link focus ring | `rgb(255, 255, 255)` 2px ring with a 2px `rgb(5, 6, 8)` gap | `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` | each drawer link |
| Browser-default focus ring (logo link, CTA, hamburger) | `rgb(153, 200, 255)` (`#99c8ff`), `outline: auto 1px`, `outline-offset: 1px` — **user-agent, not authored** (Chrome's `-webkit-focus-ring-color` under `color-scheme: dark`) | n/a — see Flags | `r0.0.0.0`, `r0.0.1.0`, `r0.0.2.0` |

Text inherited but never visible: `r0` computes `color: rgb(201, 212, 228)` (`bios-fg`, from `body`); every text-bearing descendant overrides it, so `bios-fg` never renders in the nav. The drawer root also computes `rgb(201, 212, 228)` for the same reason.

### Backgrounds

Bottom → top:

1. **Page/hero behind the bar** — irrelevant to the nav's own pixels: the bar is fully opaque, so nothing bleeds through. (The hero's dark-green mesh is visible only *below* the bar, y ≥ 50.)
2. **Nav bar**: `background-color: rgb(10, 10, 10)` (`bg-[#0a0a0a]`). `background-image: none`. No gradient, no noise, no blend mode. Constant at every viewport and every scroll offset (see below).
3. **Inset hairline** painted over the bar's bottom row: `box-shadow: rgba(255,255,255,0.1) 0px -1px 0px 0px inset` (computed value lists four transparent Tailwind ring/shadow layers first, then this one — the class alone reproduces it).
4. **Per-cell fills** (only on interaction): desktop link hover/focus `rgba(255,255,255,0.07)`. The fill is painted under the cell's own 1px right border (border-box clip), so the divider over a hovered cell composites to `rgb(50, 50, 50)` ✔ px. CTA: solid `#edecec`, always.
5. **Mobile drawer** (below 800px only, `tablet:hidden`; DOM is inserted on open and **removed** on close): `position: fixed; inset-x: 0; top: 50px; bottom: 0; z-index: 20`, solid `rgb(5, 6, 8)`. **Opaque — no scrim/backdrop layer, no blur, no gradient, no image.** Its top edge meets the bar's hairline row: at x=200, y=49 → `rgb(34,34,34)`, y=50 → `rgb(5,6,8)` ✔.

Bar (`#0a0a0a`) and drawer (`#050608`) are two *different* near-blacks and both are visible together while the drawer is open (see the seam in `drawer-390-open.png`). Keep them distinct.

### Borders, Shadows, Effects

| Element | Property | Value | Class |
|---|---|---|---|
| `r0` nav | box-shadow (inset) | `rgba(255,255,255,0.1) 0 -1px 0 0 inset` | `shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` |
| `r0.0.0.0` logo anchor | border-right | `1px solid rgba(255,255,255,0.1)` | `divide-x divide-white/10` on parent `r0.0.0` |
| `r0.0.0.1.0`–`.5` | border-right | `1px solid rgba(255,255,255,0.1)` | `divide-x divide-white/10` on parent `r0.0.0.1` |
| `r0.0.0.1.6` Contact | border | none (last child) | — |
| `r0.0.1.0` CTA | border | none | — |
| `r0.0.2.0` hamburger (focus-visible) | box-shadow | `rgb(10,10,10) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` (ring-2 + offset-2) plus UA `outline: auto` | `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]` |
| drawer links | border-bottom | `1px solid rgba(255,255,255,0.1)` | `border-b border-white/10` |
| drawer link (focus-visible) | box-shadow | `rgb(5,6,8) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px`; `outline-style: none` | `outline-none focus-visible:ring-2 …ring-offset-[#050608]` |
| drawer CONTACT pill | border | `1px solid rgba(255,255,255,0.2)`, `border-radius: 9999px` | `rounded-full border border-white/20` |

- `filter`: `none` everywhere except CTA hover (`brightness(1.08)`).
- `backdrop-filter`: `none` on every element in the nav **and** the drawer (checked live on `r0`, drawer root, drawer nav).
- `mix-blend-mode`: none. `opacity`: `1` everywhere (no translucent layers via `opacity`; all translucency is alpha inside `rgba`/`text-white/NN`). Drawer root animates `opacity` 0→1 on mount only (see Interactive).
- `text-shadow`, `drop-shadow`: none.
- Translucent colors (alpha < 1) in the unit, complete list: `rgba(255,255,255,0.1)` (hairline, dividers, drawer link borders), `0.07` (link hover fill), `0.2` (CONTACT pill border), `0.28` ("/" glyph), `0.35` ("DIRECT"), `0.7` (drawer link hover text).

### Interactive state colors

`hover.json` covers only two distinct class strings (the 7 desktop links share one; logo; CTA). I verified every link individually (hover + keyboard focus) by pixel sampling. Hover language here is **background-alpha fade for text links** and **`filter: brightness` for the filled CTA**; nothing changes text color on desktop.

**Desktop bar (≥800px)**

| Element | State | From → to | Timing |
|---|---|---|---|
| Text link (`r0.0.0.1.0`–`.6`) | `:hover` | `backgroundColor rgba(0,0,0,0)` → `rgba(255,255,255,0.07)` (composite `rgb(27,27,27)` ✔). `color` stays `#fff`; border unchanged. Verified for all 7 links (hover.json: Software; pixel: all) | `transition-colors` = `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` **0.15s cubic-bezier(0.4, 0, 0.2, 1)** (computed) |
| Text link | `:focus-visible` (keyboard) | same `rgba(255,255,255,0.07)` fill, `outline: none` — no ring ✔ px 27 | same 0.15s |
| Text link | `:active` (mouse down) | no `active:` class; pointer is still hovering → identical to hover (measured) | — |
| Logo link (`r0.0.0.0`) | `:hover` | **no change** (hover.json: "NO visible computed-style change"; pixel (10,10,10)) | none |
| Logo link | `:focus-visible` | no authored style → UA ring `rgb(153,200,255) auto 1px`, offset 1px | instant |
| CTA (`r0.0.1.0`) | `:hover` | `filter none` → `brightness(1.08)` (hover.json). Resulting fill `#edecec` → `rgb(255,255,255)` ✔ px (237×1.08 and 236×1.08 both clamp to 255); text `#13120a` → each channel ×1.08 ≈ `rgb(21, 19, 11)` (computed, not separately sampled). Fill/text hex themselves never change | `transition-[filter] duration-150` → `transition: filter 0.15s cubic-bezier(0.4, 0, 0.2, 1)` (computed) |
| CTA | `:active` (mouse down) | same as hover (`brightness(1.08)`, px 255) | — |
| CTA | `:focus-visible` | fill stays `rgb(237,236,236)` ✔ px; UA ring `rgb(153,200,255) auto 1px` only | instant |
| Hamburger (`r0.0.2.0`, <800px) | `:hover` | **no change** (no hover classes; transparent fill, `#fff` icon) | — |
| Hamburger | `:focus-visible` | adds ring `0 0 0 2px #0a0a0a, 0 0 0 4px #ffffff` **and** the UA `outline: auto` (blue `rgb(153,200,255)`) on top — both visible in `drawer-390-btn-focus.png` | instant |
| Hamburger | open (`aria-expanded="true"`) | icon swaps 3 bars → X (`aria-label` "Open menu" → "Close menu"); color unchanged `#fff` | instant swap |

**Mobile drawer (<800px, measured at 390 and 768 — identical)**

| Element | State | From → to | Timing |
|---|---|---|---|
| Drawer root | mount | `opacity 0 → 1` (`@keyframes fade-in { 0%{opacity:0} 100%{opacity:1} }`, class `animate-fade-in` = `animation: 0.4s ease-out 0s 1 normal both running fade-in`). Only the fill fades; contents fade with it (no per-item stagger) | 0.4s ease-out, plays each time it mounts |
| Drawer root | unmount (close) | removed from the DOM in the same task as the click (MutationObserver: node removed 1 ms after click; 0 running animations). **No exit fade.** | instant |
| Drawer link | `:hover` | text `#ffffff` → `rgba(255,255,255,0.7)`; the "/" glyph keeps `rgba(255,255,255,0.28)` and only translates (`group-hover:translate-x-1`, `transition-transform`, 0.15s same easing — not a color change); border unchanged | color 0.15s cubic-bezier(0.4,0,0.2,1) |
| Drawer link | `:focus-visible` | text stays `#fff`; ring `#fff` 2px with 2px `#050608` gap (`outline-none`); ✔ px ring (255,255,255) 2px wide, gap (5,6,8) | instant |
| Drawer link | `:active` | no `active:` class → hover look while pointer is down | — |
| CONTACT pill | `:hover` | text `#fff` → `#000`; fill `rgba(0,0,0,0)` → `#fff`; border `rgba(255,255,255,0.2)` → `#fff` ✔ px 255 | `transition-colors` 0.15s cubic-bezier(0.4,0,0.2,1) |
| CONTACT pill | `:focus-visible` | identical end-state to hover (`focus-visible:border-white focus-visible:bg-white focus-visible:text-black`, `outline-none`) | same |
| CONTACT pill | `:active` | same as hover (measured `rgb(255,255,255)` fill / `rgb(0,0,0)` text with pointer down) | — |

No selected / current / scroll-spy color exists: no `aria-current` on any link and every link keeps `color rgb(255,255,255)` + transparent fill at scrollY 0 / 200 / 2000 / 6000 / 7400 / 8500 / 9500 (checked live).

**Scroll invariance (1440):** at each of the offsets above, `<nav>` computes `background-color rgb(10,10,10)`, the identical inset shadow, `height 50px`, `opacity 1`, `backdrop-filter none`, `filter none`. Visual check over the dark blog band (`desk-scroll-7400.png`): still `#0a0a0a`. There is no scroll-triggered restyle.

### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie, no gradients, no `<filter>`, no `opacity` attributes in any nav SVG (grep of `svgs/0-2.svg`: only `fill="currentColor"` ×2, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.5"`, `stroke-linecap="round"`).

| SVG | Colors | Notes |
|---|---|---|
| `svgs/0.svg` — BIOS mark, `viewBox="0 0 29 32"`, `h-5 w-auto` (18.125×20) | root `fill="currentColor"` → `rgb(255,255,255)` (from `text-white` on `r0.0.0.0`); 1 `<path>`, no own fill | **Static** (no `#bios-glance` gradient) — the clone's plain `BiosMark` matches; do **not** use `BiosMarkAnimated` |
| `svgs/1.svg` — BIOS wordmark, `viewBox="0 0 74.9841 16"`, `h-4 w-auto` (74.97×16) | root `fill="currentColor"` → `rgb(255,255,255)`; 4 paths, two with `fill-rule/clip-rule="evenodd"` | `BiosWordmark` matches |
| `svgs/2.svg` — hamburger, 20×20, three `<line>`s at y=6/10/14, x 3→17 | `fill="none"`, `stroke="currentColor"` → `rgb(255,255,255)`, `stroke-width 1.5`, `stroke-linecap round` | Open state swaps to X: `<line x1=5 y1=5 x2=15 y2=15>` + `<line x1=15 y1=5 x2=5 y2=15>`, same stroke (captured from the live DOM after click) |

I compared `d=` attributes of `clone/src/components/icons.tsx` `BiosMark` and `BiosWordmark` against `svgs/0.svg` and `svgs/1.svg` programmatically: **1/1 and 4/4 path strings identical**, `fill="currentColor"` and the `h-5`/`h-4 w-auto` classes identical. Both are color-equivalent; no changes needed. The hamburger/X icon is not in `icons.tsx` (inline it).

### CSS Custom Properties

The nav reads **no custom property that resolves to a color the extract can attribute to a `--bios-*` token**; the source uses literal Tailwind values. Values that coincide with tokens:

| Value used | Coincides with | Registered in `globals.css`? |
|---|---|---|
| `#edecec` (CTA fill) | `--bios-color-paper` (source `:root`) → `--color-bios-paper` | Yes → `bg-bios-paper` |
| `#050608` (drawer fill) | `--bios-color-ink` → `--color-bios-ink` | Yes → `bg-bios-ink` |
| `#ffffff` (`text-white`, `ring-white`, `border-white`, `bg-white`, `divide-white`) | Tailwind `--color-white: #fff` (source also lists `--color-white #fff`) | Yes — Tailwind default theme is retained (`@import "tailwindcss"`; `@theme` only adds) |
| `#000000` (`hover:text-black`) | Tailwind `--color-black: #000` | Yes, same reason |
| `#0a0a0a` (bar, ring-offset) | none (`--ha-bg` is `#0a0b0d`, different) | **No — NEW literal** |
| `#13120a` (CTA text) | none | **No — NEW literal** |

Tailwind internals that appear in computed values (`--tw-ring-*`, `--tw-shadow-*`, `--tw-border-style`) are generated by the utilities; nothing to register. Source `:root` sets `color-scheme: dark` (confirmed in its `:root` rule and by `getComputedStyle(html).colorScheme === "dark"`); the clone does **not** — see Flags.

### Dark/light, transparency, blur

- Permanently dark. `prefers-color-scheme: light` emulated (Playwright `emulateMedia`): nav fill `rgb(10,10,10)`, link color `rgb(255,255,255)`, CTA `rgb(237,236,236)`/`rgb(19,18,10)` — **all unchanged**. No `@media (prefers-color-scheme)` dependency anywhere in the unit. (`matchMedia('(prefers-color-scheme: light)')` does flip to true; nothing reads it.)
- `-webkit-tap-highlight-color: rgba(0, 0, 0, 0)` on links (default-transparent, no override).
- **Blur / backdrop-filter: none** — bar and drawer are both solid; the drawer has no backdrop element, so there is nothing to blur.
- Transparency is limited to alpha-white text/borders/fills listed under "Translucent colors" above.

### Assets needed

None. No images, no `background-image`, no canvas data.

### Class strings (verbatim, for the builder) with computed cross-check

```
<nav>                     fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]
  → bg rgb(10,10,10); shadow …rgba(255,255,255,0.1) 0 -1px 0 0 inset
logo cell <div>           flex h-full items-center divide-x divide-white/10
logo <a>                  flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4
  → color rgb(255,255,255); border-right 1px rgba(255,255,255,0.1)
link group <div>          hidden h-full items-center divide-x divide-white/10 tablet:flex
desktop link <a> ×7       flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6
  → color rgb(255,255,255); hover bg rgba(255,255,255,0.07)
CTA <a>                   flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body
  → bg rgb(237,236,236); color rgb(19,18,10); hover filter brightness(1.08)
hamburger <button>        relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]
#mobile-nav <div>         fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]
  → bg rgb(5,6,8); animation fade-in 0.4s ease-out both
drawer <nav>              flex min-h-full flex-col px-6 pb-7 pt-9
drawer link <a> ×6        group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]
  → color rgb(255,255,255); border-bottom rgba(255,255,255,0.1); hover color rgba(255,255,255,0.7)
"/" glyph <span>          font-mono text-body text-white/28 transition-transform group-hover:translate-x-1
  → color rgba(255,255,255,0.28)
"DIRECT" <p>              mb-3 font-mono text-label-mono uppercase text-white/35
  → color rgba(255,255,255,0.35)
CONTACT <a>               inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none
  → rest border rgba(255,255,255,0.2); hover bg #fff / text #000 / border #fff
```

Drawer link order/hrefs (for the color/hover pass): Software `/#software`, Hardware `/#hardware`, Research Agent `/#how-it-works`, Blog `/blog`, Atlas `/agent-harness-atlas`, Developers `/developers`; CONTACT pill `/contact`. "Try BIOS" (`https://chat.bio.xyz/`) stays in the top bar while the drawer is open, unchanged.

## Flags for merge

1. **Clone lacks `color-scheme: dark`; source `:root` has it.** In the source this is what makes the UA focus ring `rgb(153,200,255)` (logo link, CTA, hamburger have *no* authored focus style — they rely on it) and dark native scrollbars. `clone/src/app/globals.css` sets neither `color-scheme` nor any `outline` override except `* { @apply outline-ring/50 }`, which will recolor the UA ring (`outline-color` becomes `bios-green` @ 50%) on those three controls. Fix in Phase 4: add `color-scheme: dark` to `:root`, and either drop `outline-ring/50` for the nav or accept the green ring as a known deviation. (Page-wide concern — Layout/merge owner should decide.)
2. **`animate-fade-in` / `@keyframes fade-in` do not exist in the clone** (`grep fade-in clone/src` → nothing; only `tw-animate-css` is imported, which does not define `animate-fade-in`). Needed for the drawer: `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}` + `--animate-fade-in: fade-in 0.4s ease-out both` in `@theme`. The unit also references a `motion-safe:animate-fade-in` variant in the source stylesheet (same animation) but the drawer uses the un-prefixed class, i.e. it plays regardless of `prefers-reduced-motion`.
3. **Drawer font class is `font-display`** (not `font-heading`) in the source; it renders the TWK Everett stand-in, so map to `font-heading`. Typography agent owns this; I flag it because the drawer link class string above contains it verbatim.
4. **Non-obvious literals to add** (no exact token): `#0a0a0a` (bar fill + hamburger ring-offset) and `#13120a` (CTA text). Everything else maps to existing utilities: `bios-paper`, `bios-ink`, `text-white`, `text-black`, `white/NN` alphas.
5. **Bar `#0a0a0a` vs drawer `#050608` are distinct** and appear together when the drawer is open — do not unify them.
6. **Breakpoint (relevant to when drawer colors apply):** the desktop link group and hamburger flip at `tablet:` (min-width 800px), *not* `lg:` — links `hidden … tablet:flex`, hamburger wrapper `tablet:hidden`. 1024 shows links (with `Research Agent` wrapping to two lines in the extract screenshot); 768 shows hamburger. Layout agent should confirm the exact 799/800 flip; I did not sweep widths.
7. Measurement caveats: headless Chromium here runs the page (heavy canvases) at a low frame rate, so several *mid-transition* computed reads (`oklab(0 0 0 / 0)`, `brightness(1)` after 700 ms) were not trusted. Every state value above is either from `hover.json`, a class-derived computed end-state read after settling at 390/768, or a **pixel sample of a screenshot** (✔). The 0.15 s durations/easing are computed-style values, not frame-timed. The drawer's 0.4 s fade is the computed animation, sampled coarsely (opacity 0.26 → 1 between t≈0 and 286 ms).
8. Not verified by me (other dimensions): body scroll-lock (observed `body { overflow: hidden }` while open, `visible` after close), Escape closes (verified: drawer removed, `aria-expanded="false"`), focus moves to the first drawer link on open (observed `document.activeElement` = `<a href="/#software">`, and it does **not** match `:focus-visible` after a mouse-click open, so no ring shows until the user tabs), and link-click-to-close behavior.
