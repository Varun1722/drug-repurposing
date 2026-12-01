## Typography — Nav

> Unit: `#hero > nav` (`<nav aria-label="Primary" class="fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]">`), fixed 50px bar at every viewport.
> Sources: `docs/qa/sections/nav/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `svgs/`, plus isolated Playwright runs of my own (scripts in scratchpad `nav-typography/`, all asserted `window.innerWidth`): compiled-CSS rule dump, width sweeps, and an opened-drawer capture at 390 and 768 (the drawer is **not in the extraction dump** — it is mounted only while open, `#mobile-nav` absent from `dom.html`).
> The whole bar is **one text family (Red Hat Mono)**. The bar itself has no headings, no Geist text, no TWK Everett text. TWK Everett only appears in the mobile drawer.
> Drawer paths below use my own `drawer.*` notation (drawer root = `div#mobile-nav`), not `r0.*`.

### Type Scale (exact computed values, 1440px)

All rows: `font-weight 400`, `text-transform none` unless stated. Computed values are `getComputedStyle()` from the live site.

| Element (path) | Text | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved) |
|---|---|---|---|---|---|---|---|---|---|
| Desktop nav link ×7 (`r0.0.0.1.0` … `r0.0.0.1.6`; visible ≥800px only) | "Software", "Hardware", "Research Agent", "Blog", "Atlas", "Developers", "Contact" | `flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6` | 14px | 400 | 23.1px | normal | none | `rgb(255, 255, 255)` (`text-white`) | `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace` → face **Red Hat Mono** |
| "Try BIOS" CTA (`r0.0.1.0`; visible at every viewport) | "Try BIOS" | `flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body` | 14px (see note 1) | 400 | 23.1px | **1.96px** (= 0.14em × 14px) | none (mixed case as written) | `rgb(19, 18, 10)` (`#13120a`) on bg `rgb(237, 236, 236)` | same Red Hat Mono stack |
| Logo symbol `svg` (`r0.0.0.0.0`) | (graphic, not text) | `h-5 w-auto` | — | — | — | — | — | `fill: currentColor` = `rgb(255, 255, 255)` | — |
| Logo wordmark `svg` "B/OS" (`r0.0.0.0.1`) | (graphic, not text — `aria-label="BIOS"`) | `h-4 w-auto` | — | — | — | — | — | `currentColor` = `rgb(255, 255, 255)` | — |
| **Drawer only (<800px, when open)** link label `span` (`drawer.0.0.N.0.0`) | "Software" … "Developers" (6 labels) | link `<a>`: `group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]`; span: `min-w-0 break-words` | `clamp(30px, 8vw, 44px)` → **31.2px @390, 44px @768** | 400 | ×1.05 → **32.76px @390, 46.2px @768** | normal | none | `rgb(255, 255, 255)` (hover: `rgba(255,255,255,0.7)`) | `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` → face **twkEverett 400** (project `font-heading` stand-in) |
| Drawer row slash glyph `span` (`drawer.0.0.N.0.1`, `aria-hidden="true"`) | "/" | `font-mono text-body text-white/28 transition-transform group-hover:translate-x-1` | 14px | 400 | 23.1px | normal | none | `rgba(255, 255, 255, 0.28)` (computed `oklab(0.999994 0.0000455678 0.0000200868 / 0.28)`) | Red Hat Mono stack |
| Drawer eyebrow `p` (`drawer.0.1.0`) | "Direct" (rendered "DIRECT") | `mb-3 font-mono text-label-mono uppercase text-white/35` | 11px | 400 | 14.3px | 1.54px (0.14em × 11px) | **uppercase** | `rgba(255, 255, 255, 0.35)` | Red Hat Mono stack |
| Drawer CTA pill `a` (`drawer.0.1.1`) | "Contact" (rendered "CONTACT") | `inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none` | 11px | 400 | 14.3px | 1.54px | **uppercase** | `rgb(255, 255, 255)`; hover/focus-visible `rgb(0, 0, 0)` on `rgb(255,255,255)` | Red Hat Mono stack |

Notes:
1. **`text-label-mono … phone:text-body` resolves to `text-body` metrics at every viewport ≥390px.** The compiled source rules are `.text-label-mono{font-size:.6875rem;line-height:var(--tw-leading,1.3);letter-spacing:var(--tw-tracking,.14em)}` (11px / 14.3px / 0.14em) and `.phone\:text-body{font-size:.875rem;line-height:var(--tw-leading,1.65)}` inside `@media (min-width: 390px)`. `text-body` does not set `letter-spacing`, so the 0.14em from `text-label-mono` survives → **14px / 23.1px / 1.96px** at 390, 768, 1024, 1440 (matches the four `elements.*.jsonl` dumps). Below 390px the CTA is **11px / 14.3px / 1.54px** (measured at 320, 360, 375, 389: width 105.1px; from 390 up: width 122.9px). See "Flags for merge" — the clone's `phone:` variant is defined differently.
2. Mono advance is exactly 0.6em (8.4px per glyph at 14px), which cross-checks every box width: "Software" = 8×8.4 = 67.2 + 2×24 pad + 1px `divide-x` border = 116.2px; "Research Agent" 14×8.4 = 117.6 + 49 = 166.6px; "Try BIOS" 8×(8.4+1.96) = 82.88 + 2×20 pad = 122.9px (the CTA's text block includes a trailing 1.96px of letter-spacing after the final "S", so the glyphs sit ~1px left of true centre — same in the clone if the same classes are used).
3. Desktop link colour does **not** change on hover/focus — only `background-color` goes to `rgba(255,255,255,0.07)` over 0.15s (`transition-colors`: `cubic-bezier(0.4,0,0.2,1)`), per `hover.json`. CTA hover is only `filter: brightness(1.08)` over 0.15s; text colour unchanged.
4. Body copy default (`Geist`, 16px/24px, `antialiased`) is inherited by the `nav`/wrapper `div`s but no text node in the bar is rendered with it — every link sets `font-mono` itself.

### Font Families

- **Red Hat Mono → `font-mono`** (`.font-mono{font-family:var(--bios-font-mono)}`, `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`): all 7 desktop links, the "Try BIOS" CTA, and in the drawer the "/" glyphs, the "Direct" eyebrow, and the "Contact" pill. Loaded as a variable font (`300 700`, latin subset `U+0-FF…`, `f83ae72729216bf9-s.p.85b4f8e7.woff2`); `document.fonts.check('400 14px "Red Hat Mono"')` and `('400 11px "Red Hat Mono"')` → `true`. Fallback: `"Red Hat Mono Fallback"` (= `local("Arial")` with `size-adjust:134.59%`, ascent 75.64% / descent 22.66%) → `"SF Mono"`, `ui-monospace`, `Menlo`, `monospace`. All copy is ASCII, so only the latin subset is ever needed.
- **twkEverett → `font-display` → project `font-heading` (Space Grotesk stand-in)**: only the six drawer link labels. Stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (`--font-display` / `--bios-font-display`). Only weight 400 is used (the source ships `twkEverett 400` loaded; 700 is declared but unused here). Because the stand-in has different advance widths, do not assert the source's measured label widths (e.g. "Research Agent" = 241.4px @390 / 340.4px @768); the labels are single-line at every drawer width so no wrap risk (verified 320→799, 1 line each).
- **Geist (`font-sans`)**: not used for any nav text. It is only the inherited body default and the 3rd/6th fallback in the Everett stack.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`: all `normal`. `font-variant-ligatures: normal`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `font-style: normal`, `font-stretch: 100%`. No `font-variation-settings` on the variable Red Hat Mono — weight is the plain 400 axis value.
- Global smoothing: `<html class="… h-full antialiased">` → `-webkit-font-smoothing: antialiased` applies to the bar (computed on links). The clone's root layout must carry `antialiased` too.

### CSS Variables / tokens

Nothing unit-specific is in `custom-css.css` (`/* no custom-class rules found */`). The two typography utilities the bar depends on are **custom `@utility` rules of the source** (found by dumping the live compiled sheet; they are not stock Tailwind and are **not yet defined in `clone/src/app/globals.css`**):

```css
/* source, verbatim values */
.text-body        { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }                         /* 14px / 23.1px */
.text-label-mono  { font-size: 0.6875rem; line-height: var(--tw-leading, 1.3);  letter-spacing: var(--tw-tracking, .14em); } /* 11px / 14.3px / 1.54px */
.phone\:text-body { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }   /* @media (min-width: 390px) */
/* also exist in the source, not used by this unit: text-body-lg (1.125rem/1.65), text-body-sm (0.8125rem/1.55), tablet:text-label-mono, tablet:text-body-lg */
```

Tailwind v4 port (`@utility`), needed for the class strings above to work verbatim:

```css
@utility text-body       { font-size: .875rem;  line-height: var(--tw-leading, 1.65); }
@utility text-label-mono { font-size: .6875rem; line-height: var(--tw-leading, 1.3); letter-spacing: var(--tw-tracking, .14em); }
```

Related tokens (from `docs/qa/styles.json` → `css_custom_properties`): `--bios-font-sans` `"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono` (above); `--bios-font-display` = `--font-display` (Everett stack above); `--font-mono` → `var(--bios-font-mono)`. `text-white/28`, `text-white/35`, `text-white/70`, `bg-white/[0.07]`, `border-white/10|20`, `divide-white/10` are stock Tailwind opacity modifiers on `--color-white: #fff`; computed as `oklab(0.999994 0.0000455678 0.0000200868 / α)` = `rgba(255,255,255,α)`.

### Responsive Type Changes

Bar (closed) — measured from `elements.<vw>.jsonl` and re-checked by a width sweep:

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Desktop nav links (`r0.0.0.1.*`) — size/line-height/tracking | 14px / 23.1px / normal | 14px / 23.1px / normal | **hidden** (`hidden … tablet:flex` → `display:none`); computed style still 14px / 23.1px | hidden; same |
| Desktop nav link horizontal padding (not type, but drives wrapping) | `lg:px-6` = 24px | `lg:px-6` = 24px | (`px-3` = 12px, hidden) | (12px, hidden) |
| "Try BIOS" CTA — size / line-height / tracking | 14px / 23.1px / 1.96px | 14px / 23.1px / 1.96px | 14px / 23.1px / 1.96px | 14px / 23.1px / 1.96px |
| "Try BIOS" CTA below 390px (320–389, verified) | — | — | — | **11px / 14.3px / 1.54px**, box 105.1px wide (`phone:text-body` stops applying) |

Breakpoints that matter for text (verified by a 320→1920 sweep): links appear at **`tablet:` = min-width 800px** (not `lg:`); `lg:` (min-width 1024px) only widens link padding 12→24px; CTA typography flips at **389→390px** via `phone:`. Nothing about the type changes at 800 or 1024 — only padding/wrapping.

Wrapping consequence of the padding change (no `whitespace-nowrap` anywhere — links are shrinkable flex items, so text wraps with `line-height:23.1px`, two lines = 46.2px inside the 50px bar, vertically centred by `items-center`). Measured with `Range.getClientRects()` on "Research Agent" over every integer width 800→1200:

| viewport width | "Research Agent" | note |
|---|---|---|
| 800–959px | **2 lines** ("Research" / "Agent") | link shrinks to 92.2px (12px padding) |
| 960–1023px | 1 line | 142.3–142.6px wide |
| 1024–1095px | **2 lines** | `lg:px-6` kicks in and the row overflows; link 116.2px wide at 1024 |
| ≥1096px | 1 line | 166.6px wide from 1120px up |

All other links ("Software", "Hardware", "Blog", "Atlas", "Developers", "Contact") stay one line at every width ≥800. This is source behaviour (screenshots `shot-1024-r0.png` shows it) and should be reproduced, not "fixed". Also at 800–876px and 1024–1028px the CTA's right edge lies outside the viewport (clipped: at 800px only "Try" is visible; at 1024px the CTA ends at x=1029). Layout agent should own this; recorded here because it affects readable text.

Drawer (opens only at <800px, via the hamburger):

| Element | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Drawer link label | n/a (drawer unreachable: trigger is `tablet:hidden`) | n/a | 44px / 46.2px (`clamp` hits 2.75rem max) | 31.2px / 32.76px (8vw) |
| Drawer slash "/" | n/a | n/a | 14px / 23.1px | 14px / 23.1px |
| Drawer "Direct" eyebrow, "Contact" pill | n/a | n/a | 11px / 14.3px / 1.54px | 11px / 14.3px / 1.54px |

Drawer link-label size across widths (`clamp(1.875rem,8vw,2.75rem)`, `leading-[1.05]`): 320→375px = 30px / 31.5px; 390px = 31.2 / 32.76; 430px = 34.4 / 36.12; 500px = 40 / 42; ≥550px = 44 / 46.2 (measured 320, 360, 375, 390, 430, 500, 550, 600, 700, 799). The eyebrow/pill never change size (11px / 14.3px / 1.54px at every width).

### Text Treatments

- `text-transform`: none on the whole bar. The **drawer** "Direct" and "Contact" use `uppercase` (DOM text is "Direct" / "Contact"; rendered "DIRECT" / "CONTACT"). The CTA "Try BIOS" is *not* uppercased (renders "Try BIOS").
- Letter-spacing: only the CTA (bar) and the two drawer micro-labels are tracked, all `0.14em` (1.96px at 14px, 1.54px at 11px). Bar links and drawer link labels are `normal`. Drawer labels have no negative tracking (unlike hero headings).
- No gradient text (`-webkit-text-fill-color` equals `color` everywhere), no `text-shadow` (`none`), no `text-decoration` (`none`; links are not underlined, not on hover/focus), no `text-wrap`/`balance` (`wrap`), no `max-width` in `ch`, no truncation / `text-overflow` (`clip`) / line-clamp, no blinking cursor, no tabular numerals, no italics, `text-indent 0`, `word-spacing 0`, `hyphens: manual`, `white-space: normal`.
- Wrapping: see Responsive table — "Research Agent" is allowed to wrap onto two lines at 800–959px and 1024–1095px (don't add `whitespace-nowrap`). Drawer labels have `break-words` (`overflow-wrap: break-word`) and `min-w-0` so they can wrap inside a 342px row at 390px if a label is ever too long; none is.
- Drawer hover (measured): link `hover:text-white/70` → `rgba(255,255,255,0.7)`, 0.15s `cubic-bezier(0.4,0,0.2,1)`; the "/" glyph nudges right by 4px (`group-hover:translate-x-1`, uses the CSS `translate` property; transition list includes `transform, translate, scale, rotate` at 0.15s); "Contact" pill on hover/focus-visible: bg `#fff`, border `#fff`, text `#000`.
- Focus: desktop links `focus-visible:bg-white/[0.07] focus-visible:outline-none` (no text change); drawer links `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]`; hamburger `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]`.
- No animation on any text in the bar (`anims.json`: none running). The drawer root has `animate-fade-in` (opacity fade of the whole overlay, not per-text) — component/animation agents own duration.

### Verbatim text inventory

DOM order. Path = `data-wc-path`/`p` in `elements.*.jsonl` (`r0` = the `<nav>`).

Bar (always in DOM):

| # | path | kind | string |
|---|---|---|---|
| 1 | `r0` | `nav` `aria-label` | `Primary` |
| 2 | `r0.0.0.0` | logo `<a>` `aria-label`, `href` | `BIOS home`, `/` |
| 3 | `r0.0.0.0.0` | svg `role="img"` `aria-label` | `BIOS symbol` |
| 4 | `r0.0.0.0.1` | svg `role="img"` `aria-label` | `BIOS` |
| 5 | `r0.0.0.1.0` | link text / `href` | `Software` / `/#software` |
| 6 | `r0.0.0.1.1` | link text / `href` | `Hardware` / `/#hardware` |
| 7 | `r0.0.0.1.2` | link text / `href` | `Research Agent` / `/#how-it-works` |
| 8 | `r0.0.0.1.3` | link text / `href` | `Blog` / `/blog` |
| 9 | `r0.0.0.1.4` | link text / `href` | `Atlas` / `/agent-harness-atlas` |
| 10 | `r0.0.0.1.5` | link text / `href` | `Developers` / `/developers` |
| 11 | `r0.0.0.1.6` | link text / `href` | `Contact` / `/contact` |
| 12 | `r0.0.1.0` | CTA text / `href` | `Try BIOS` / `https://chat.bio.xyz/` |
| 13 | `r0.0.2.0` | hamburger `<button type="button">` `aria-label`, `aria-expanded`, `aria-controls` (closed state) | `Open menu`, `false`, `mobile-nav` |
| 14 | `r0.0.2.0.0` | hamburger svg | `aria-hidden="true"` (no text) |

No `title`, `alt`, `sr-only` or tooltip text exists in the bar (checked with `[title],[alt]` query and by `dom.html`). `content.txt` reads exactly `Software, Hardware, Research Agent, Blog, Atlas, Developers, Contact, Try BIOS` (one per line).

Drawer (mounted only while open, `<800px`; captured live at 390 and 768, identical DOM at both):

| # | path | kind | string |
|---|---|---|---|
| D1 | `drawer` (`div#mobile-nav`) | `role="dialog" aria-modal="true" aria-label` | `Mobile navigation` |
| D2 | `drawer.0` | `nav` `aria-label` | `Mobile` |
| D3 | `drawer.0.0.0` | link text / `href` | `Software` / `/#software` |
| D4 | `drawer.0.0.1` | link text / `href` | `Hardware` / `/#hardware` |
| D5 | `drawer.0.0.2` | link text / `href` | `Research Agent` / `/#how-it-works` |
| D6 | `drawer.0.0.3` | link text / `href` | `Blog` / `/blog` |
| D7 | `drawer.0.0.4` | link text / `href` | `Atlas` / `/agent-harness-atlas` |
| D8 | `drawer.0.0.5` | link text / `href` | `Developers` / `/developers` |
| — | `drawer.0.0.N.0.1` (×6) | trailing decorative glyph, `aria-hidden="true"` | `/` |
| D9 | `drawer.0.1.0` | eyebrow `<p>` | `Direct` |
| D10 | `drawer.0.1.1` | pill `<a>` text / `href` | `Contact` / `/contact` |
| D11 | hamburger button while open | `aria-label`, `aria-expanded` | `Close menu`, `true` (icon swaps to an X; `aria-controls="mobile-nav"` unchanged) |

Note the drawer list has **6** links (no "Contact" in the list — Contact is only the bottom pill) and no "Try BIOS" (it stays in the top bar). Captures: `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png`.

## Flags for merge

1. **BLOCKING for the builder — `phone:` variant mismatch.** `clone/src/app/globals.css` (and `docs/qa/sections/README.md`) define `@custom-variant phone { @media (max-width: 799px) }`. The source's compiled sheet has **no** such rule: every `phone:` utility (31 rules) sits in `@media (min-width: 390px)`, `tablet:` (127) in `(min-width: 800px)`, `lg:` (49) in `(min-width: 64rem)`. RECON's "(max-width: 799px)" claim is wrong for class-prefixed utilities. Impact here: "Try BIOS" (`text-label-mono … phone:text-body`) would render 11px/14.3px at ≥800px in the clone instead of 14px/23.1px (button 105px instead of 123px wide), and the mobile widths would be right by luck. Fix: replace the custom variant with `--breakpoint-phone: 24.375rem;` (390px) in `@theme` and delete the `@custom-variant phone` block. Other already-built sections that use `phone:` should be re-audited against this.
2. **Missing utilities in the clone:** `text-body` and `text-label-mono` (and `text-body-lg`, `text-body-sm` for other units) are custom `@utility` rules and don't exist in `globals.css` — snippets above. Without them the verbatim class strings silently produce 16px/24px Geist-sized text.
3. **`font-display` has no clone mapping.** Drawer labels use `font-display`; the project only has `font-heading` (Space Grotesk stand-in). Either add `--font-display: var(--font-space-grotesk), …` or translate to `font-heading` in the drawer. Weight stays 400.
4. **Root must carry `antialiased`** (`<html class="… h-full antialiased">` in source) — bar text is grayscale-smoothed.
5. **Wrap/clipping quirks are source behaviour** and follow from the flex row + `lg:px-6` + no `whitespace-nowrap`: "Research Agent" wraps (800–959px, 1024–1095px); CTA is clipped at 800–876px and 1024–1028px. Layout agent should confirm; reproducing them requires identical link paddings and flex shrink (`min-w-0`/`shrink-0` as in the class strings) and the same mono glyph widths (they are — Red Hat Mono is the real face in the clone).
6. Breakpoint answer for the unit brief: the link bar / hamburger switch is `tablet:` (800px), **not** `lg:` (1024px); `lg:` only widens link padding and shifts logo left padding (`tablet:pl-8 lg:pl-4`). RECON's "below ~1024px" is inaccurate — the drawer trigger is `tablet:hidden`, so the drawer exists only at <800px.
7. Not verified (outside my dimension, noted for others): drawer open/close animation timing (`animate-fade-in`), scroll-lock, Escape/backdrop handling, focus trap — I only captured typography and hover states. No scroll-spy typography was checked.
8. Colors agent: drawer background is `#050608` (`bg-[#050608]`, distinct from the bar's `#0a0a0a`); micro-label opacities used by text are white/28 (slash), white/35 ("Direct"), white/70 (link hover).
