## Colors — Blog

Unit `#blog` on https://ai.bio.xyz/ ("Research notes and logs." + 2 post cards + "Blog →" link).
Sources: `docs/qa/sections/blog/elements.{1440,1024,768,390}.jsonl`, `hover.json`, `custom-css.css`, `dom.html`, `anims.json`,
`docs/qa/styles.json`, plus my own isolated-Playwright probes (1440×900, `window.innerWidth` asserted = 1440; scripts in
`scratchpad/blog-colors/probe*.mjs`) for things the static dump does not carry: compiled utility rules (`.text-fg { color: var(--text-primary) }` …),
`text-decoration-color`, individual `scale` property, focus ring, `prefers-color-scheme` emulation, pseudo-element/effect sweep, pre-scroll state.

**Headline result:** this section is *colour-plain*. Everything is one of five flat values — `#050608` surface, `#c9d4e4` text,
`#939aa6` secondary text, `#c9d4e41f` hairline (→ `#c9d4e42e` on hover), `#8edc87` hover accent. **No gradients, no shadows, no filters, no
backdrop-blur, no blend modes, no overlays on the cover images, no pseudo-elements, no canvas/SVG/Lottie, no opacity < 1.**
The `blog-theme` scope re-maps nothing visible in the (only-ever-active) dark theme — see "CSS Custom Properties".

### Palette

Computed values are from `elements.1440.jsonl` (`s.color`, `s.backgroundColor`, `s.borderTop…`) and confirmed by probe. Section-root `#blog` (r0) has **no**
`backgroundColor` (transparent); the page's `<body>` paints `rgb(5, 6, 8)` behind it (ancestor chain: `SECTION#blog` transparent → `MAIN` transparent → `BODY` `rgb(5, 6, 8)`).

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page surface behind the section | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--color-bios-ink`) — already applied to `<body>` by `@layer base` | `<body>` (section r0 itself is transparent) |
| Card surface | `#050608` = `rgb(5, 6, 8)` (source class `bg-[var(--blog-card)]` → `--blog-card: var(--bg)` → `#050608`) | `bg-bios-ink` | r0.0.1.0.0, r0.0.1.0.1 (the two `<a>` cards) |
| Cover "placeholder" surface (visible until the lazy `<img>` decodes; no fade-in) | `#050608` = `rgb(5, 6, 8)` (source `bg-[var(--blog-cover)]` → `--blog-cover: var(--bg)`) | `bg-bios-ink` | r0.0.1.0.0.0, r0.0.1.0.1.0 (the `aspect-[2/1] tablet:aspect-[8/5]` wrapper divs) |
| Primary text (h2 + card titles) | `#c9d4e4` = `rgb(201, 212, 228)` (source `text-fg` → `var(--text-primary)`) | `text-bios-fg` (`--color-bios-fg`) | h2 r0.0.0.0 ("Research notes and logs."); h3 r0.0.1.0.0.1.0, r0.0.1.0.1.1.0 (rest state) |
| Secondary text (sub-paragraph, excerpts) | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-secondary` → `var(--text-secondary)`) | `text-bios-muted` (`--color-bios-muted`) | sub `<p>` r0.0.0.1.0; excerpts r0.0.1.0.0.1.2, r0.0.1.0.1.1.2 |
| Category tag text ("ANNOUNCEMENT") | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-muted` → `var(--text-muted)`; same hex as secondary) | `text-bios-muted` | r0.0.1.0.0.1.1, r0.0.1.0.1.1.1 |
| "Blog →" link text + arrow | `#939aa6` = `rgb(147, 154, 166)` (source `text-fg-muted`; `hover:text-fg-secondary` is the *same* hex → no text change) | `text-bios-muted` | a r0.0.2.0, span r0.0.2.0.0 (arrow `→` inherits) |
| "Blog →" underline, rest | `color-mix(in oklab, #939aa6 50%, transparent)` — computed `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` ≡ **`rgba(147, 154, 166, 0.5)`** (source `decoration-fg-muted/50`) | `decoration-bios-muted/50` (Tailwind v4 emits the same color-mix) | r0.0.2.0 |
| "Blog →" underline, hover | `#939aa6` = `rgb(147, 154, 166)` full alpha (source `hover:decoration-fg-secondary`) | `hover:decoration-bios-muted` | r0.0.2.0 |
| Card border (all 4 sides) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` (source `border-[color:var(--pl-border)]` → `--pl-border: #c9d4e41f`; 0x1f/255 = 0.1216) | `border-bios-border` (`--color-bios-border: #c9d4e41f`) — exact match. `--pl-border` itself is **NEW** (not registered) | r0.0.1.0.0, r0.0.1.0.1 |
| Cover divider (`border-b`, 1px, under the image) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` (same `--pl-border`) | `border-bios-border` | r0.0.1.0.0.0, r0.0.1.0.1.0 |
| Card border, hover | `#c9d4e42e` = `rgba(201, 212, 228, 0.18)` (source `hover:border-border-strong` → `var(--border-strong)`; 0x2e/255 = 0.1804) | `hover:border-bios-border-strong` (`--color-bios-border-strong: #c9d4e42e`) | r0.0.1.0.0, r0.0.1.0.1 |
| Card-title hover accent | `#8edc87` = `rgb(142, 220, 135)` (source `group-hover:text-green` → `var(--green)`) | `group-hover:text-bios-green` (`--color-bios-green: #8edc87`) | h3 r0.0.1.0.0.1.0, r0.0.1.0.1.1.0 |
| Image `color` (inline `color:transparent`, next/image boilerplate) | `transparent` | n/a — inherited from `next/image` inline style; irrelevant visually | img r0.0.1.0.0.0.0, r0.0.1.0.1.0.0 |

**Class-porting warning.** The source colour utilities `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`,
`decoration-fg-muted/50`, `hover:decoration-fg-secondary`, `bg-[var(--blog-card)]`, `bg-[var(--blog-cover)]`, `border-[color:var(--pl-border)]` are **not defined
in `clone/src/app/globals.css`** (it only has `--color-bios-*` + shadcn aliases). These classes cannot be pasted verbatim — translate as in the
column above. (`border-border` *does* exist in the clone via shadcn `--color-border: var(--border)` = `#c9d4e41f`, but there is no `border-border-strong`.)
Compiled source rules (probe): `.text-fg{color:var(--text-primary)}`, `.text-fg-secondary{color:var(--text-secondary)}`, `.text-fg-muted{color:var(--text-muted)}`,
`.text-green{color:var(--green)}`, `.border-border-strong{border-color:var(--border-strong)}`, `.decoration-fg-muted/50{text-decoration-color:color-mix(in oklab,var(--text-muted) 50%,transparent)}`.

Same values at 1024 / 768 / 390: `color` keys in `elements.{1024,768,390}.jsonl` are identical to 1440 for every path (h2 `rgb(201, 212, 228)`, all `<p>`/link/arrow `rgb(147, 154, 166)`),
and the class strings contain no width-conditional colour variants (only layout/type variants). At 768/390 the excerpt `<p>` is `display:none` (`hidden tablet:block`) — colour irrelevant there.

### Backgrounds

- **Section (`#blog`, r0):** no background — transparent over `<body>` `#050608`. No `background-image`, no gradient, no mesh/noise, no blend mode
  (probe over `#blog` + all descendants: `backgroundImage: none` everywhere; `custom-css.css` defines no background rules for `.blog-theme`).
- **Card (`<a>`):** solid `#050608` (`rgb(5, 6, 8)`) — visually identical to the page, so the card reads as an outlined box only because of its 1px `rgba(201,212,228,0.12)` border.
- **Cover wrapper:** solid `#050608` beneath the photo. It is only ever visible pre-load (lazy img; verified `img.complete=false, naturalWidth=0` until scrolled into view, then it appears with **no opacity/fade transition** — computed `opacity: 1` before, during and after).
- **Cover images** (`<img>`, `object-cover`, absolutely fills the padded box 454×282.75 @1440): real photos, **no overlay/scrim/gradient on top** (no sibling/child/pseudo layer exists — `dom.html` shows the wrapper `<div>` contains only the `<img>`). Local copies in `clone/public/images/`:
  - Card 1 (`/blog/designing-medicine-one-binder-at-a-time`): `7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp` — file is actually **1200×630** px (already the Sanity `rect=0,33,1600,840&w=1200&h=630` crop; the `1600x905` in the name is the original asset). Sampled tones after cover-fit to 454×283: overall `#435241`, top 12% strip `#d4e0de` (pale blue-white sky), bottom 12% `#050d09`, centre `#2f3c1c`.
  - Card 2 (`/blog/introducing-bios`): `89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp` — also **1200×630**. Overall `#474e41`, top strip `#485347`, bottom strip `#2e3429`, centre `#707e69`.
  (Sample numbers are a sanity check for the builder — Lanczos-resized averages from the local files via PIL, not from the live DOM.)
- **Stacking order (bottom → top), per card:** `<body>` `#050608` → card `<a>` `#050608` + 1px border → cover wrapper `#050608` (+1px bottom hairline) → `<img>` photo. Nothing above the photo.

### Borders, Shadows, Effects

| Element (path) | Property | Value |
|---|---|---|
| Card `<a>` (r0.0.1.0.0, r0.0.1.0.1) | `border` | `1px solid rgba(201, 212, 228, 0.12)` all four sides (`#c9d4e41f`) |
| Card `<a>` | `border-radius` | `6px` (`rounded-[6px]`) — not a colour, listed for completeness; `overflow: hidden` clips the photo to it |
| Cover wrapper (r0.0.1.0.x.0) | `border-bottom` | `1px solid rgba(201, 212, 228, 0.12)`; other sides none (does **not** change on card hover — probe: stays `0.12` while card border goes `0.18`) |
| Text underline (r0.0.2.0) | `text-decoration` | `underline`, thickness `auto`, `text-underline-offset: 4px`, colour per Palette |
| All elements | `box-shadow` | `none` (probe over every node in `#blog`) |
| All elements | `filter` / `backdrop-filter` | `none` / `none` — **no blur anywhere in this unit** |
| All elements | `mix-blend-mode` | `normal` |
| All elements | `opacity` | `1` (no element < 1; `opacity` key absent from every viewport's element dump) |
| All elements | `text-shadow` | `none` |
| All elements | `::before` / `::after` | none generated (`before`/`after` absent in all records; probe found zero pseudo-elements with `content`) |
| Translucent layers (alpha < 1) | — | Only: card/divider border `rgba(201,212,228,0.12)` → hover `0.18`, and the underline `rgba(147,154,166,0.5)` |
| Outline (rest) | `outline` | `none` (computed shows `rgb(201, 212, 228) none 3px` = UA default `currentColor`, style none — no ring) |

### Interactive state colors

`hover.json` (2 entries), extended by my probe (mid-transition sampled at ~80 ms, settled at 900 ms):

| Trigger → element | Property | From → To | Transition |
|---|---|---|---|
| Hover **card** `<a>` (r0.0.1.0.0 / r0.0.1.0.1) | `border-color` (4 sides) | `rgba(201, 212, 228, 0.12)` → `rgba(201, 212, 228, 0.18)` (`#c9d4e41f` → `#c9d4e42e`) | `transition-colors`: `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` **0.15s `cubic-bezier(0.4, 0, 0.2, 1)`** (mid-sample @~80ms: `0.133` ✔) |
| Hover card → its **h3** (`group-hover:text-green`) | `color` (and same-valued border/outline/text-decoration colours) | `rgb(201, 212, 228)` → `rgb(142, 220, 135)` (`#c9d4e4` → `#8edc87`) | `transition-colors` 0.15s `cubic-bezier(0.4, 0, 0.2, 1)` (mid-sample: `rgb(191, 213, 212)`) |
| Hover card → **cover `<img>`** (`group-hover:scale-[1.03]`) | `scale` (individual CSS property; computed `transform` stays `none`) | `none` → `1.03` | `transition-transform duration-500`: `transform, translate, scale, rotate` **0.5s `cubic-bezier(0.4, 0, 0.2, 1)`**. Zoom is clipped by the wrapper's `overflow-hidden`. Colour/filter of the image: no change. |
| Hover card → tag `<p>` (`text-fg-muted`), excerpt `<p>` (`text-fg-secondary`), cover divider, card background | — | **no change** (`#939aa6` stays, divider stays `0.12`, bg stays `#050608`) | — |
| Hover **"Blog →"** `<a>` (r0.0.2.0) | `text-decoration-color` | `rgba(147, 154, 166, 0.5)` (`oklab(0.684402 -0.00289336 -0.0191464 / 0.5)`) → `rgb(147, 154, 166)` | `transition-colors` 0.15s `cubic-bezier(0.4, 0, 0.2, 1)` |
| Hover "Blog →" | `color` | `rgb(147, 154, 166)` → `rgb(147, 154, 166)` — **no change** (`hover:text-fg-secondary` and `text-fg-muted` resolve to the same `#939aa6`). Note `hover.json` reports the link as "NO visible computed-style change" because its differ ignores `text-decoration-color`; the underline *does* brighten (probe). | — |
| Focus (keyboard `:focus-visible`) on card / on "Blog" link | outline | **No custom focus style** in the section, `blog-theme`, or `custom-css.css`. Browser-default ring: `outline: auto 1px`, `outline-offset: 1px`; computed colour `rgb(193, 210, 233)` on the card (kbd), `rgb(147, 154, 166)` on the link. No `box-shadow`/border change on focus. | none |
| Active (mouse-down) on card | — | no change (border, title, bg all as rest) | — |
| `::selection` | — | no custom selection colours (computed transparent/unset) | — |
| Tap highlight | `-webkit-tap-highlight-color` | `rgba(0, 0, 0, 0)` | — |

Hover language of this section: **border-brightening + green title + slow image zoom** (colour-based, plus `scale`; no `filter`).
The whole card is one `<a>` (group), so the h3 turns green and the image zooms whenever the pointer is anywhere over the card. Both cards behave identically (second card probed: border `0.18`, h3 `rgb(142, 220, 135)`, scale `1.03`).

### Canvas / SVG / Lottie colors

None. `svgs/` is empty, 0 `<canvas>`, 0 `<svg>`, `anims.json` = `{"animationNamesUsed": [], "running": [], "keyframes": []}`. The only glyph is the `→` (U+2192) in
`<span aria-hidden="true">` r0.0.2.0.0, a text character in Geist coloured `#939aa6` by inheritance (not an icon).

### CSS Custom Properties

`custom-css.css` (whole file, verbatim rules):
```
.blog-theme { --blog-card: var(--bg); --blog-cover: var(--bg); --blog-cover-muted: var(--bg); --blog-pill-bg: var(--bios-color-fg); --blog-pill-fg: var(--bios-color-ink); }
[data-theme="light"] .blog-theme { --bg: #f3f1ea; --hover: #e7e4da; --active: #dcd8cc; --border-subtle: #d9d5c8; --border-default: #d2cdbe; --border-strong: #c4beac; --text-primary: #1a1812; --text-secondary: #57544c; --text-muted: #87837a; --green: #1f9e12; --green-deep: #1f9e12; --blog-card: #fbfaf5; --blog-cover: #ece9df; --blog-cover-muted: #f0ede3; --blog-pill-bg: #1a1812; --blog-pill-fg: #f3f1ea; }
```
Resolved on `#blog` (probe, `getComputedStyle(#blog).getPropertyValue`):

| Property | Resolved value | Read by this unit? | Registered in clone `globals.css`? |
|---|---|---|---|
| `--bg` | `#050608` | yes, via `--blog-card`/`--blog-cover` | **No** (equivalent: `--color-bios-ink`) |
| `--blog-card` | `#050608` | yes — card `bg-[var(--blog-card)]` | **No** → use `bg-bios-ink` |
| `--blog-cover` | `#050608` | yes — cover wrapper `bg-[var(--blog-cover)]` | **No** → use `bg-bios-ink` |
| `--blog-cover-muted` | `#050608` | **no** — defined, referenced by nothing in the DOM | No (skip) |
| `--blog-pill-bg` | `#c9d4e4` (`var(--bios-color-fg)`) | **no** — there is no pill; the tag is bare text (`p`, no background/padding/border) | No (skip) |
| `--blog-pill-fg` | `#050608` (`var(--bios-color-ink)`) | **no** | No (skip) |
| `--pl-border` | `#c9d4e41f` | yes — card border + cover divider | **No** → use `border-bios-border` (same hex) |
| `--border-strong` | `#c9d4e42e` | yes — `hover:border-border-strong` | **No** → `hover:border-bios-border-strong` |
| `--text-primary` | `#c9d4e4` | yes — `text-fg` (h2, h3) | **No** → `text-bios-fg` |
| `--text-secondary` | `#939aa6` | yes — `text-fg-secondary` (sub, excerpts, link hover) | **No** → `text-bios-muted` |
| `--text-muted` | `#939aa6` | yes — `text-fg-muted` (tag, link, underline) | **No** → `text-bios-muted` |
| `--green` | `#8edc87` | yes — `group-hover:text-green` | **No** → `text-bios-green` (`--color-bios-green: #8edc87` ✔) |
| `--hover` / `--active` / `--border-subtle` / `--border-default` / `--green-deep` | `#22252b` / `#2a2e36` / `#c9d4e414` / `#c9d4e41f` / `#8fd63c` | no (only re-declared in the dead light block) | n/a |
| `--bios-color-fg` / `--bios-color-ink` | `#c9d4e4` / `#050608` | only inside the unused `--blog-pill-*` | n/a (`--color-bios-fg`/`-ink` exist) |

Recommended Phase-4 approach: **do not port any of these variables**; write the section with the bios utilities from the Palette table. If a scope class is wanted for
parity, a single `--pl-border`-style alias is unnecessary — every resolved value already exists as a `--color-bios-*` token, so **no NEW tokens are required for this unit.**

### Dark/light, transparency, blur

- The site is permanently dark: `<html data-theme="dark">` (static; also `color-scheme: dark` computed on the section and `<html>`). No stylesheet contains a `prefers-color-scheme` media rule (probe walked every `CSSMediaRule`: 0 matches), and re-loading with Playwright `colorScheme: 'light'` yields identical values (body `rgb(5, 6, 8)`, card `rgb(5, 6, 8)`, h2 `rgb(201, 212, 228)`, `--bg: #050608`, card border `rgba(201, 212, 228, 0.12)`).
- The `[data-theme="light"] .blog-theme { … }` block in `custom-css.css` (cream `#f3f1ea` palette, cards `#fbfaf5`, covers `#ece9df`, green `#1f9e12`, pill `#1a1812`/`#f3f1ea`) is **dead code** on the live site — nothing sets `data-theme="light"`. **Do not port it.**
- `backdrop-filter` / `filter: blur()` occurrences in this unit: **none**.
- Translucent values: only the two border alphas (`0.12` rest / `0.18` hover) and the `0.5`-alpha underline; text colours are opaque (`-webkit-text-fill-color` equals `color`).

## Flags for merge

1. **Class-string porting is not verbatim for colours.** The clone's `globals.css` lacks `text-fg`, `text-fg-secondary`, `text-fg-muted`, `text-green`, `border-border-strong`, `decoration-fg-*`, and the `--bg`/`--blog-*`/`--pl-border` variables. Use the Palette-table translations (`text-bios-fg`, `text-bios-muted`, `group-hover:text-bios-green`, `border-bios-border`, `hover:border-bios-border-strong`, `bg-bios-ink`, `decoration-bios-muted/50 hover:decoration-bios-muted`). All resolved values match existing `--color-bios-*` tokens exactly — no NEW token needed. Other dimensions' agents quoting `text-fg*` classes for this unit should be told the same.
2. **Focus ring:** the source has no custom focus style (UA `outline: auto 1px`, offset 1px). The clone's global `* { @apply outline-ring/50 }` (in `@layer base`) sets `outline-color` to `rgba(142, 220, 135, 0.5)` on everything, so keyboard focus on the cards / "Blog" link will show a green-tinted ring instead of the source's neutral UA ring. Low visual impact; decide at merge whether to leave it (accessible) or reset `outline-color` on these anchors.
3. **`hover.json` under-reports the "Blog →" link** as "no change": its `text-decoration-color` does go `rgba(147,154,166,0.5)` → `rgb(147,154,166)` on hover (probe). Text colour genuinely does not change.
4. **Image `scale`, not `transform`:** hover zoom is Tailwind v4's individual `scale: 1.03` property (computed `transform` stays `none`); in the clone `group-hover:scale-[1.03]` + `transition-transform duration-500` reproduces it. Components/animation agents: transition is `transform, translate, scale, rotate 0.5s cubic-bezier(0.4,0,0.2,1)`.
5. **Local cover files are 1200×630**, not 1600×905/896 (file names carry the original Sanity asset size). They are already the `w=1200&h=630` crops the source requested (`fit=crop`, `rect=0,33,1600,840` / `rect=0,28,1600,840`, `q=85`); `object-cover` into the 454×282.75 box (1440) crops ~42px left/right. Don't crop again.
6. **Unused variables:** `--blog-pill-bg/fg` and `--blog-cover-muted` are defined by `.blog-theme` but nothing in the current DOM uses them (no pill). Tag is plain uppercase text (`announcement` in DOM, rendered uppercase by CSS).
7. **Reveal-on-scroll (colour side):** none — element `opacity` is `1`/`transform: none` before, at 100 ms and 1.6 s after scrolling into view; images lazy-load and pop in over the `#050608` placeholder with no fade. (Layout/animation agents: nothing to implement for reveal in this unit as far as opacity/transform go.)
8. Nothing here conflicts with `docs/RECON.md` (not consulted); not verified: pixel colour of the live photos (only sampled from the local `webp` files, which match the shot-1440 screenshot visually).
