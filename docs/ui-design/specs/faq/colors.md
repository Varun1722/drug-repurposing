## Colors — FAQ (`#faq`)

Sources: `docs/qa/sections/faq/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `custom-css.css`
(empty: "no custom-class rules found"), `anims.json` (no animations), `docs/qa/styles.json`
(`css_custom_properties`), `clone/src/app/globals.css`, plus an isolated Playwright run against
https://ai.bio.xyz/ (1440x900, `innerWidth` asserted = 1440) for open / hover / mousedown / keyboard-focus states,
the source's compiled token utilities, and pixel sampling (scripts + raw output in the scratchpad
`faq-colors/`: `probe.mjs`, `probe2.mjs`, `out.txt`).

**Headline finding:** this unit uses exactly **three colors + one ring**, all already in the project palette. There are no
gradients, shadows, filters, backdrop-filters, blend modes, opacity < 1, pseudo-element fills, images, canvas or SVG in
the section. Colors are identical at all four viewports (diffed `color` / `opacity` by path: 0 differences).
No state (hover, open, active) changes any color.

Path key (all relative to root `r0` = `<section id="faq">`; item index N = 0..5):
`r0.1.0.0` h2 · `r0.1.0.0.0` `<span id="faq-title">` · `r0.1.1` list wrapper · `r0.1.1.N` item · `r0.1.1.N.0` button ·
`r0.1.1.N.0.0` question label span · `r0.1.1.N.0.1` `+` span · `r0.1.1.N.1` panel · `r0.1.1.N.1.0` overflow div ·
`r0.1.1.N.1.0.0` answer `<p>`.

### Palette

| Role | Exact value | Existing token / utility in globals.css | Used on (paths) |
|---|---|---|---|
| Page background (section is transparent; this is what shows through) | `#050608` = `rgb(5, 6, 8)` (measured: `body` bg; sampled pixel `5,6,8`) | `--color-bios-ink` -> `bg-bios-ink` (already applied on `body` via `bg-background`); do **not** put a bg on the section | behind everything |
| Primary text (heading, question labels) | `#c9d4e4` = `rgb(201, 212, 228)` | `--color-bios-fg` -> `text-bios-fg` | `r0.1.0.0.0` (h2 span, 40px), `r0.1.1.N.0.0` (6 question labels); also inherited by section/h2/button/panel wrappers; contrast on `#050608` = 13.5:1 |
| Secondary text (answer paragraphs) | `#939aa6` = `rgb(147, 154, 166)` | `--color-bios-muted` -> `text-bios-muted` | `r0.1.1.N.1.0.0` (6 answer `<p>`s); contrast on `#050608` = 7.16:1 |
| Icon glyph `+` / `x` | `#939aa6` = `rgb(147, 154, 166)` (same value as secondary text, different source token) | `--color-bios-muted` -> `text-bios-muted` | `r0.1.1.N.0.1` (6 icon spans) |
| Row hairline dividers (top of list + bottom of every item, 7 lines total) | `rgba(201, 212, 228, 0.12)` = `#c9d4e41f` (0x1f/255 = 0.1216; Chrome prints 0.12). Rendered over ink the 1px line samples as `rgb(28, 31, 35)` (measured, 3 vertical px around the border) | `--color-bios-border` (`#c9d4e41f`) -> `border-bios-border` exact match | `r0.1.1` (`border-t`), `r0.1.1.0` ... `r0.1.1.5` (`border-b`) |
| Focus ring (keyboard only) | ring `#ffffff` = `rgb(255, 255, 255)`; ring gap/offset color `#050608` | white = Tailwind `white`; offset = `--color-bios-ink` -> `ring-offset-bios-ink` | `r0.1.1.N.0` buttons, `:focus-visible` only |

Nothing is **NEW**: no token needs to be added to `globals.css`.

Verbatim source class -> project-utility mapping (the source classes `text-fg`, `text-fg-muted`, `text-fg-secondary`,
`border-border-default`, `ring-offset-bg` are the site's own `@utility`-style aliases, **not** defined in the clone; a verbatim port
of those five would generate nothing. Use the right-hand column, or register aliases — see Flags):

| Source class (verbatim) | Source resolution chain (verified via computed style + `styles.json`) | Clone class |
|---|---|---|
| `text-fg` | `color: var(--text-primary)` -> `--ide-fg` -> `#c9d4e4` | `text-bios-fg` |
| `text-fg-secondary` | `color: var(--text-secondary)` -> `--ide-muted` -> `#939aa6` | `text-bios-muted` |
| `text-fg-muted` | `color: var(--text-muted)` -> `--ide-muted` -> `#939aa6` | `text-bios-muted` |
| `border-border-default` | `border-color: var(--border-default)` -> `--bios-border-default` -> `#c9d4e41f` | `border-bios-border` |
| `focus-visible:ring-white` | `--tw-ring-color: var(--color-white)` -> `#fff` | unchanged: `focus-visible:ring-white` |
| `focus-visible:ring-offset-bg` | `--tw-ring-offset-color: var(--bg)` -> `--ide-bg` -> `#050608` | `focus-visible:ring-offset-bios-ink` |

Per-element color assignment (exact class string from the data, computed value underneath):

- `r0.1.0.0` h2 — cls `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg`
  -> color `rgb(201, 212, 228)` (the h2 box itself inherits; the span `r0.1.0.0.0` reports `rgb(201, 212, 228)`).
- `r0.1.1` — cls `mt-10 border-t border-border-default tablet:mt-14` -> `border-top: 1px solid rgba(201, 212, 228, 0.12)`.
- `r0.1.1.N` — cls `border-b border-border-default` -> `border-bottom: 1px solid rgba(201, 212, 228, 0.12)` (no top/left/right border; widths 0px).
- `r0.1.1.N.0` button — cls `flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7`
  -> `color: rgb(201, 212, 228)`, `background-color: rgba(0, 0, 0, 0)`, border widths 0.
- `r0.1.1.N.0.0` label `<span>` (no cls) -> `rgb(201, 212, 228)` (inherits button).
- `r0.1.1.N.0.1` icon — cls `mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out ` (+ ` rotate-45` when open)
  -> `rgb(147, 154, 166)`.
- `r0.1.1.N.1` panel — cls `grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[0fr]` (`grid-rows-[1fr]` when open) -> no color of its own (inherits `rgb(201, 212, 228)`, but has no text).
- `r0.1.1.N.1.0` — cls `overflow-hidden` -> no color.
- `r0.1.1.N.1.0.0` answer `<p>` — cls `max-w-[68ch] pb-6 text-body-lg text-fg-secondary` -> `rgb(147, 154, 166)`.

The recurring `outline: rgb(201, 212, 228) none 3px` / `rgb(147, 154, 166) none 3px` in the data is only the computed default
(`outline-style: none`, `outline-color: currentColor`); it paints nothing. Likewise `-webkit-text-fill-color` on the muted
elements just equals `color`. Neither needs porting.

### Backgrounds

- `#faq` section (`r0`), container (`r0.1`), grid (`r0.1.0`), list wrapper (`r0.1.1`), items, buttons, panels, answer text:
  `background-color: rgba(0, 0, 0, 0)` (transparent), `background-image: none`. Verified live on section, item wrapper, button, icon, label,
  panel and `<p>` in both closed and open states.
- The visible background is the page's flat `body { background-color: rgb(5, 6, 8) }` (`#050608`, `bg-bios-ink`), `background-image: none`.
  `html` is transparent; `color-scheme: dark`. No gradient, glow, mesh, noise, image or blend layer exists in this section (the hero's
  green radial glow / mesh does not extend down here).
- Stacking order bottom -> top: `body` `#050608` -> hairline borders (`rgba(201,212,228,0.12)`) and text. That is the entire stack.
- No pseudo-elements: `before`/`after` keys are absent on all 48 records at 1440 (checked; 0 hits).
- The open-state answer panel has **no** tint, card, or highlighted background — verified (`panel0` and `p0` bg `rgba(0,0,0,0)` open).

### Borders, Shadows, Effects

| Item | Value | Where |
|---|---|---|
| Border (top of list) | `1px solid rgba(201, 212, 228, 0.12)` | `r0.1.1` |
| Border (bottom of each item) | `1px solid rgba(201, 212, 228, 0.12)` (x6; the last one closes the list) | `r0.1.1.0`-`r0.1.1.5` |
| Buttons / panels / section | no border (all `0px`) | — |
| `box-shadow` (resting, hover, open, mousedown) | `none` | all elements |
| `box-shadow` (keyboard `:focus-visible` on button) | `rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(5, 6, 8) 0px 0px 0px 2px, rgb(255, 255, 255) 0px 0px 0px 4px, rgba(0, 0, 0, 0) 0px 0px 0px 0px` — i.e. 2px `#050608` gap then a 2px `#ffffff` ring, square corners (button has no radius) | `r0.1.1.N.0`, measured via `getComputedStyle` after Tab; `--tw-ring-shadow: 0 0 0 calc(2px + 2px) #fff`, `--tw-ring-offset-shadow: 0 0 0 2px #050608` |
| `outline` | `outline-style: none` on focus-visible (`focus-visible:outline-none`); the UA default `rgb(153, 200, 255)` never paints | button |
| `filter` / `backdrop-filter` / `mix-blend-mode` | `none` / `none` / `normal` on every element | all |
| `opacity` | `1` everywhere (no `opacity` key in any record at any viewport) | all |
| `text-shadow` / `text-decoration` | `none` / `none` | text spans |
| Translucent layers with alpha < 1 | only the divider `rgba(201, 212, 228, 0.12)` | see Borders |

The ring is `:focus-visible` only: a mouse click leaves `:focus` true but `:focus-visible` false and `box-shadow: none` (measured);
Tab / keyboard Enter shows the ring. The ring extends 4px beyond the full-width button box, into the section's horizontal padding
(px 16px at 1440/1024, px 12px below 800px) so it is not clipped by the section.

### Interactive state colors

`hover.json` (1 entry, `r0.1.1.0.0`, the first button): **"NO visible computed-style change"** — confirmed by live re-check on the button,
label, icon and item wrapper (hover closed and hover open): identical `color`, `background-color`, `border-color`, `box-shadow`, `rotate`
to rest. The site's hover language for this unit is: none. There is no hover color, underline, background, or opacity change.

| State | Element | Property | From -> To | Transition |
|---|---|---|---|---|
| hover (closed or open) | button `r0.1.1.N.0` | all color props | no change (`rgb(201, 212, 228)`, bg transparent) | `transition-colors` on button = `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` at `0.15s cubic-bezier(0.4, 0, 0.2, 1)`; harmless no-op since nothing changes |
| hover | icon `r0.1.1.N.0.1` | color | no change (`rgb(147, 154, 166)`) | — |
| mousedown (`:active`) | button + icon | color / bg / shadow | no change (measured with `mouse.down()`: `color rgb(201,212,228)`, bg transparent, shadow none, icon `rgb(147,154,166)`) | — |
| open (`aria-expanded="true"`) | label `r0.1.1.N.0.0` | color | `rgb(201, 212, 228)` -> `rgb(201, 212, 228)` (no change) | — |
| open | icon `r0.1.1.N.0.1` | color | `rgb(147, 154, 166)` -> `rgb(147, 154, 166)` (no change); **only** `rotate: none` -> `rotate: 45deg` (class `rotate-45` appended; glyph `+` becomes a visual `x`) | `transition-transform duration-300 ease-out` = computed `transform 0.3s cubic-bezier(0, 0, 0.2, 1), translate 0.3s ..., scale 0.3s ..., rotate 0.3s ...` |
| open | item wrapper `r0.1.1.N` | border / bg | unchanged (`border-bottom: 1px solid rgba(201, 212, 228, 0.12)`, transparent) | — |
| open | panel `r0.1.1.N.1` | `grid-template-rows` | `0fr` (computed `0px`) -> `1fr` (class `grid-rows-[0fr]` -> `grid-rows-[1fr]`) | `transition-[grid-template-rows] duration-300 ease-out` = `grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)` (geometry, not color) |
| open | answer `<p>` | color | `rgb(147, 154, 166)` (unchanged; text is clipped by `overflow-hidden` while closed, not faded) | — |
| `:focus-visible` (keyboard) | button | `box-shadow` | `none` -> 2px `#050608` gap + 2px `#ffffff` ring (see Effects); text color unchanged | `transition-colors` list above does **not** include `box-shadow`, so the ring appears instantly (0s; measured `transitionProperty` has no box-shadow) |
| `:focus` (mouse) | button | anything | no change | — |
| disabled / selected | — | — | n/a | no disabled state; no `aria-selected`/`data-state` attributes exist (`data-*` attribute scan of `#faq` = empty; hand-rolled, not Radix) |

Multiple items can be open simultaneously (verified: click 0 then 1 -> `aria-expanded` `true,true,false,...`), so open-state colors never conflict.

Text selection / caret: no `::selection` rule found in any stylesheet (computed `::selection` = same `rgb(201, 212, 228)` on transparent —
i.e. UA default highlight). `caret-color` = `currentcolor`; `accent-color: auto`; `-webkit-tap-highlight-color: rgba(0, 0, 0, 0)`.

### Canvas / SVG / Lottie colors

None. `svgs/` is empty (meta: 0 svgs), there is no `<canvas>`, `<video>`, `<img>`, or Lottie in this unit. The `+` affordance is a **text glyph**
(`<span aria-hidden="true">+</span>` in Red Hat Mono 24px), colored with `text-fg-muted` = `#939aa6`, not an icon; it "becomes" `x` by CSS
`rotate: 45deg`. Do not replace it with an SVG (its color/size come from `color`/`font-size`).

Related non-visual data: the JSON-LD `FAQPage` script (`docs/qa/assets/faq/jsonld.json`) has no color content.

### CSS Custom Properties

| Property (source) | Resolved value | Consumed by | Registered in `globals.css`? |
|---|---|---|---|
| `--text-primary` (via `--ide-fg`) | `#c9d4e4` | `.text-fg` (h2, buttons) | No as such; value equals `--color-bios-fg` (use `text-bios-fg`) |
| `--text-secondary` (via `--ide-muted`) | `#939aa6` | `.text-fg-secondary` (answers) | No; value equals `--color-bios-muted` |
| `--text-muted` (via `--ide-muted`) | `#939aa6` | `.text-fg-muted` (icons) | No; value equals `--color-bios-muted` |
| `--border-default` (via `--bios-border-default`) | `#c9d4e41f` | `.border-border-default` (list border-t, item border-b) | No; value equals `--color-bios-border` |
| `--bg` (via `--ide-bg`) | `#050608` | `focus-visible:ring-offset-bg` | No; value equals `--color-bios-ink` |
| `--color-white` | `#fff` | `focus-visible:ring-white` | Tailwind built-in `white` |
| `--tw-ring-color` / `--tw-ring-offset-color` / `--tw-ring-offset-width` (on focus) | `#fff` / `#050608` / `2px` | ring utilities | generated by Tailwind v4 (`ring-2`, `ring-offset-2`) |
| `--tw-ring-offset-color` (`:root` default) | `#fff` | overridden on focus by `ring-offset-bg` | Tailwind default |
| `--tw-shadow`, `--tw-inset-shadow`, `--tw-inset-ring-shadow` | `0 0 #0000` | ring stack | Tailwind default |

`text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body-lg` are typography utilities (size / line-height / tracking only —
no color); they belong to the Typography dimension (source rules: `.text-headline-1 { font-size: 1.875rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em) }`,
`.text-headline-3 { font-size: 1.125rem; line-height: var(--tw-leading,1.35) }`, `.text-body-lg { font-size: 1.125rem; line-height: var(--tw-leading,1.65) }`).
The `--*-fg`/`--*-border` family (`--pl-*`, `--rl-*`, `--ml-*`, `--de-*`, `--ba-*`, `--dl-*`, `--sci-*`) is **not** used in `#faq`
(no `var(--…)` arbitrary values in any class string here).

### Dark/light, transparency, blur

- Permanently dark: `color-scheme: dark` on `html`; no `prefers-color-scheme` rule affects this unit (`custom-css.css` empty, no light variants in any
  class string; the `--bios-light-*` tokens in `styles.json` are unused here). No `meta[name=theme-color]` / `meta[name=color-scheme]` tags.
- Blur: **none.** `backdrop-filter: none` and `filter: none` on all 48 elements (data) and on all sampled live elements.
- Transparency: only the 12% divider. Nothing else has alpha.
- Pixel-verified: the divider renders as `rgb(28, 31, 35)` on `#050608` (`#c9d4e4` at 0.1216 alpha: 5+(201-5)*0.1216 = 28.8, etc.).

## Flags for merge

1. **Token aliases are not in the clone.** The source classes `text-fg`, `text-fg-muted`, `text-fg-secondary`, `border-border-default`, `focus-visible:ring-offset-bg`
   (and section `text-headline-*` / `text-body-lg`) are the site's own utilities and don't exist in `clone/src/app/globals.css`, so the README's "class strings port verbatim"
   holds only for `focus-visible:ring-white/ring-2/ring-offset-2/outline-none`, `transition-*`, `rotate-45`, and layout classes. The Phase-4 builder should either
   substitute `text-bios-fg` / `text-bios-muted` / `border-bios-border` / `focus-visible:ring-offset-bios-ink` (recommended, zero new tokens) or add `--color-fg`,
   `--color-fg-muted`, `--color-fg-secondary`, `--color-border-default`, `--color-bg` aliases to `@theme`. Coordinate with Typography for the `text-headline-*`/`text-body-lg` utilities.
2. **Do not invent hover or open-state styling.** `hover.json` = no change and open/active also change no color; the only visual open cue is the icon's `rotate-45`
   (`+` -> `x`) plus the panel height (Layout/Components agents own the mechanics). A clone with a hover tint or open-row highlight would be wrong.
3. **Focus ring** is `box-shadow`-based (Tailwind `ring-2 ring-white ring-offset-2 ring-offset-<ink>`), square-cornered, keyboard-only, and appears instantly (no box-shadow in
   the button's transition list). Other units in the clone use green rings (`--color-bios-green`); this one is **white**, keep it white.
4. The `+` is a monospace **text glyph** (Red Hat Mono 24px, `leading-none`), not an SVG; keep it as text so its color follows `text-bios-muted` and rotation works from the glyph center
   (`transform-origin` computed `7.203px 12px`).
5. Panel and answer colors cannot be seen closed (panel height 0, `overflow-hidden`), but the `<p>` color is present in the DOM (`rgb(147, 154, 166)`) for all 6 items at all 4 viewports.
6. Open-state screenshot (scratchpad `faq-colors/open-1440.png`) includes the fixed nav overlaid at the top — not part of this unit.
7. No conflict with `docs/RECON.md` found in the data I read (RECON not opened; only the colors dimension was in scope). No `[UNVERIFIED]` values.
