## Colors — More-tools ("More useful tools for scientists")

Root `main > *:nth-child(5)` (`r0`, `<section>`). Sources: `docs/qa/sections/more-tools/elements.1440.jsonl` (paths below are its `p` values), `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, `svgs/0-3.svg`, `docs/qa/styles.json`, `clone/src/app/globals.css`, plus isolated headless-Chromium probes (Playwright, own context; viewports asserted via `window.innerWidth` = 1440/1024/768/390). Screenshot pixels were sampled with Pillow from a 1440x900 capture to confirm composited values.

**Headline result:** this section is flat and static. It has no gradient, no `background-image`, no `box-shadow`, no `filter`, no `backdrop-filter`, no `mix-blend-mode`, no `text-shadow`, no pseudo-element content, and no element with `opacity != 1` (the caret's blink is the only opacity animation). Verified by walking every descendant's computed style at all four viewports (`eff: []`). **Colors are identical at 1440/1024/768/390** (diffed by `path`; the only per-breakpoint differences are layout, see the layout fragment).

### Palette

| Role | Exact value | Existing token / utility in globals.css (or "NEW") | Used on (paths) |
|---|---|---|---|
| Page / section backdrop (section itself is transparent) | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--color-bios-ink`) = `bg-background`. Source reads it from `body` bg. | `body` (ancestor), visible behind `r0`, `r0.0` … |
| Tool-tile fill (`--de-bg`) | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink`; source class `bg-[var(--de-bg)]` (`--de-bg` **not registered** in clone, see CSS Custom Properties) | `r0.0.2.0.{0,1,2,3}` |
| Terminal card fill (`--de-panel-bg`) | `#0f0f0f` = `rgb(15, 15, 15)` | `bg-bios-surface` (`--color-bios-surface: #0f0f0f`); source class `bg-[var(--de-panel-bg)]` (**not registered**) | `r0.0.1` |
| Headline text (`text-fg` → `--text-primary`) | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg`; `text-fg` utility **missing** in clone | `r0.0.0.0` (h2) |
| Sub-paragraph text (`text-fg-secondary` → `--text-secondary`) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted`; `text-fg-secondary` utility **missing** | `r0.0.0.1.0` (p) |
| Terminal default text (`--de-fg-secondary`) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` | `r0.0.1.0` (inherited by `.0.0` p and command span `.0.0.1`) |
| Terminal command text | `#939aa6` = `rgb(147, 154, 166)` (inherited, no own color class) | `text-bios-muted` | `r0.0.1.0.0.1` ("bios design --target GLP1R --n 100") |
| Prompt `$` (`--de-green`) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` (`--color-bios-green`) | `r0.0.1.0.0.0` |
| Block caret `▍` (`--de-fg`) | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` | `r0.0.1.0.0.2` |
| Stat labels ("designs/engines/filters/min/compute") (`--de-fg-muted`) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` | `r0.0.1.0.1` (class) → computed on `r0.0.1.0.1.{0..4}` |
| Stat numbers "100 / 3 / 6 / ~35 / $8" (`--de-fg`) | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` | `r0.0.1.0.1.{0..4}.0` |
| Tile eyebrow ("RETRIEVE" …) (`--de-fg-muted`) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` | `r0.0.2.0.{0..3}.1.0` |
| Tile title ("Bioinformatic Databases" …) (`--de-fg`) | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` | `r0.0.2.0.{0..3}.1.1` |
| Icon 1 stroke (database) (`--de-blue`) | `#42a8d4` = `rgb(66, 168, 212)` | `text-bios-blue` (`--color-bios-blue`) | `r0.0.2.0.0.0.0` |
| Icon 2 stroke (square-dashed-mouse-pointer) (`--de-purple`) | `#b68cf2` = `rgb(182, 140, 242)` | `text-bios-purple` | `r0.0.2.0.1.0.0` |
| Icon 3 stroke (video) (`--de-green`) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` | `r0.0.2.0.2.0.0` |
| Icon 4 stroke (target), **literal hex, not a token** | `#e0a44b` = `rgb(224, 164, 75)` | **NEW** (literal in source inline style `color:#e0a44b`). **Not** `--color-bios-amber` (`#f59e0b`), do not substitute. | `r0.0.2.0.3.0.0` |
| Icon chip 1 fill = `color-mix(in srgb, var(--de-blue) 22%, #000)` | computed `color(srgb 0.0569412 0.144941 0.182902)` = exact rgb(14.52, 36.96, 46.64); **renders `rgb(15, 37, 47)` / `#0f252f`** (pixel-sampled) | inline style, port verbatim (Chrome resolves `color-mix`) | `r0.0.2.0.0.0` |
| Icon chip 2 fill = `color-mix(in srgb, var(--de-purple) 22%, #000)` | `color(srgb 0.15702 0.120784 0.208784)` = rgb(40.04, 30.8, 53.24); **renders `rgb(40, 31, 53)` / `#281f35`** | inline style, verbatim | `r0.0.2.0.1.0` |
| Icon chip 3 fill = `color-mix(in srgb, var(--de-green) 22%, #000)` | `color(srgb 0.12251 0.189804 0.116471)` = rgb(31.24, 48.4, 29.7); **renders `rgb(31, 48, 30)` / `#1f301e`** | inline style, verbatim | `r0.0.2.0.2.0` |
| Icon chip 4 fill = `color-mix(in srgb, #e0a44b 22%, #000)` | `color(srgb 0.193255 0.14149 0.0647059)` = rgb(49.28, 36.08, 16.5); **renders `rgb(49, 36, 17)` / `#312411`** | inline style, verbatim (uses the literal `#e0a44b`) | `r0.0.2.0.3.0` |
| Border on terminal card, tool grid, tile dividers (`--de-border`) | `#ffffff1a` → computed `rgba(255, 255, 255, 0.1)` | **`--de-border` already registered** in `globals.css :root` (= `#ffffff1a`). Use `border-[color:var(--de-border)]` verbatim. Do **not** use `border-bios-border` (`#c9d4e41f`, different). | `r0.0.1`, `r0.0.2`, `r0.0.2.0.{0..3}` |
| Link text (`text-fg-muted` → `--text-muted`) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted`; `text-fg-muted` utility **missing** | `r0.0.3.0` (a), `r0.0.3.0.0` (arrow span, inherits) |
| Link underline, rest (`decoration-fg-muted/50`) | computed `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` = `rgba(147, 154, 166, 0.5)` | Tailwind v4 `decoration-<color>/50` (needs `--color-fg-muted` defined, or write `decoration-bios-muted/50`) | `r0.0.3.0` |
| Link underline, hover (`hover:decoration-fg-secondary`) | `rgb(147, 154, 166)` (alpha 1) | `hover:decoration-bios-muted` | `r0.0.3.0` |

`-webkit-text-fill-color` equals `color` on every text element (no gradient/clip text), so nothing to port there.

Composited values actually rendered (Pillow on a 1440x900 shot, DPR 1):
| Region | Rendered pixel |
|---|---|
| Page bg, tile fill | `(5, 6, 8)` |
| Terminal card fill | `(15, 15, 15)` |
| Terminal card 1px border (painted over its own `#0f0f0f` fill because `background-clip` is `border-box`) | `(39, 39, 39)` |
| Tool-grid outer border and all interior tile dividers (over `#050608`) | `(30, 31, 33)` |
| Link underline rest (rgba .5 over `#050608`) | `(76, 80, 87)`; hover = `(147, 154, 166)` |

WCAG contrast for reference (computed, not measured on page): `#c9d4e4` on `#050608` 13.53:1; `#939aa6` on `#050608` 7.16:1; `#939aa6` on `#0f0f0f` 6.77:1; `#c9d4e4` on `#0f0f0f` 12.8:1; icon strokes on their chips 5.9 / 6.0 / 8.5 / 6.9:1 (blue / purple / green / amber).

### Backgrounds

Bottom to top (all solid; no gradient, image, noise, mesh, blend):
1. `html` `background-color: rgba(0, 0, 0, 0)` (transparent). `color-scheme: dark` (computed on `html`, see Dark/light section).
2. `body` (`class="min-h-full flex flex-col"`) `background-color: rgb(5, 6, 8)` (`#050608`). This is the only opaque backdrop the section sits on.
3. `main` (`flex w-full flex-1 flex-col overflow-x-clip`) transparent. `r0` `<section>` transparent (`px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`, no `bg-*` class): **do not add a background to the section**, it is the body's `#050608` showing through, on every viewport.
4. Terminal card `r0.0.1`, class `mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]`: `background-color: rgb(15, 15, 15)` (`#0f0f0f`), `background-image: none`. Inner row `r0.0.1.0` has no background.
5. Tools grid: wrapper `r0.0.2` (`mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]`) has **no background** (transparent); inner grid `r0.0.2.0` (`-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4`) none; each tile `r0.0.2.0.N` (`… bg-[var(--de-bg)] …`) `background-color: rgb(5, 6, 8)`, i.e. identical to the page, so the tile fill is visually invisible. It still belongs in the port (it masks the wrapper's clipped edge and matches the source class string).
6. Icon chips `r0.0.2.0.N.0` (`flex h-[50px] w-[50px] items-center justify-center rounded-[8px]`) with **inline style** `background-color:color-mix(in srgb, <accent> 22%, #000)` (values in Palette). These are the only colored fills in the unit. Chip radius 8px.

No `background-image: url()` assets are used; nothing to add to `clone/public/`. `before`/`after` pseudo styles: none on any element in this unit (probed `::before`/`::after` `content` on the section and all descendants: none).

### Borders, Shadows, Effects

| Element (path) | Border | Notes |
|---|---|---|
| Terminal card `r0.0.1` | `1px solid rgba(255, 255, 255, 0.1)` all four sides (`border border-[color:var(--de-border)]`), radius `6px` | renders `(39,39,39)` over its `#0f0f0f` fill |
| Tools wrapper `r0.0.2` | `1px solid rgba(255, 255, 255, 0.1)` all four sides, radius `6px`, `overflow-hidden` | clips the tiles; no fill of its own, renders `(30,31,33)` |
| Tile `r0.0.2.0.N` (N=0..3) | `border-top: 1px solid rgba(255, 255, 255, 0.1)`, `border-left: 1px solid rgba(255, 255, 255, 0.1)`; right/bottom `0px` (`border-l border-t border-[color:var(--de-border)]`) | Geometry trick: grid is shifted `-ml-px -mt-px`, so the first column's left border and first row's top border fall on/under the wrapper's own border and are clipped by `overflow-hidden`; only the wrapper's border shows at left/top/right/bottom edges, and interior lines are the tiles' left/top borders. Same color everywhere, so at 4-col (>=800px: 3 vertical dividers), 2x2 (<800px: 1 vertical + 1 horizontal divider) all lines are one identical `(30,31,33)` |
| Icon chip | none | |
| Link | none (underline only, see Interactive) | |

Everything else: `box-shadow: none`, `filter: none`, `backdrop-filter: none`, `mix-blend-mode: normal`, `text-shadow: none`, `opacity: 1` (probed on every descendant at 4 viewports). Translucent layers with alpha < 1: only the `rgba(255,255,255,0.1)` borders and the `/0.5` link underline (plus the caret's keyframed opacity, below). Outline: every element reports `outline: <currentColor> none 3px` at rest (no visible ring).

Focus ring (link, keyboard `:focus-visible`, measured in headless Chromium/Linux with `color-scheme: dark`): `outline: rgb(153, 200, 255) auto 1px`, `outline-offset: 1px`. This is the UA default; the site defines no author focus style (rest outline color is `currentColor`, not a ring token). Platform ring color may differ on macOS/Windows `[UNVERIFIED across platforms]`.

### Interactive state colors

Only one interactive element exists (`r0.0.3.0`, the outbound link). Tiles (`r0.0.2.0.N`) and the terminal card are static `div`s: hovered both, computed `background-color`, `border-top-color`, `filter`, `box-shadow`, `cursor` are unchanged (`cursor: auto`, `transition: all 0s`); no `hover:` classes on them.

| Element | State | From | To | Transition |
|---|---|---|---|---|
| `r0.0.3.0` link text `color` | hover (`hover:text-fg-secondary`) | `rgb(147, 154, 166)` | `rgb(147, 154, 166)` | **no visible change** (`--text-muted` and `--text-secondary` are both `#939aa6`); matches `hover.json` |
| `r0.0.3.0` `text-decoration-color` | hover (`hover:decoration-fg-secondary`) | `rgba(147, 154, 166, 0.5)` (`oklab(0.684402 -0.00289336 -0.0191464 / 0.5)`) | `rgb(147, 154, 166)` (alpha 1) | `transition-colors`: `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` all `0.15s cubic-bezier(0.4, 0, 0.2, 1)`. Measured mid-flight at +60 ms: alpha 0.8478 (consistent with that easing) |
| `r0.0.3.0.0` arrow `→` | hover | `rgb(147, 154, 166)` | `rgb(147, 154, 166)` | no change; no transform/translate on the arrow |
| `r0.0.3.0` background / border | hover | transparent / none | unchanged | none |

**Correction to `hover.json`:** it reports `NO visible computed-style change` for this link, but its diff misses `text-decoration-color`. Measured directly with a real pointer hover: the underline goes from 50% to 100% opacity (rendered `(76,80,87)` to `(147,154,166)`). Text color is truly unchanged.

Focus: UA default ring above (no `focus-visible:` classes). Active/pressed: no `active:` classes, no change. Selected/expanded: n/a (no stateful controls).

**Caret (`r0.0.1.0.0.2`, class `bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]`, `data-animation-active="false"` at load):**
- Custom CSS (`custom-css.css`; the extracted file lacks the closing `}` of the `@media` block, structure below is reconstructed and confirmed by the reduced-motion probe):
  ```css
  @media (prefers-reduced-motion: no-preference) {
    .bento-caret { animation: 1.05s step-end 0s infinite normal none running bento-caret; }
  }
  .bento-caret[data-animation-active="false"] { animation-play-state: paused; }
  @keyframes bento-caret { 50% { opacity: 0; } }   /* 0% and 100% = computed opacity 1 */
  ```
- Color/opacity behavior, measured: opacity is `1` for 0.525 s then `0` for 0.525 s (period 1.05 s, hard `steps(1)` switches, no fade), infinite. Caret color `#c9d4e4` never changes, only opacity.
- Runs only while the section is on screen: JS sets `data-animation-active="true"` when the caret enters the viewport (already `true` with the caret at y=900 in a 900px-tall viewport, i.e. at the bottom edge; first observed ~340 ms after the scroll) and back to `false`/paused when scrolled away (paused mid-cycle, so the frozen opacity can be 0 off-screen). Initial/paused opacity is `1` (solid).
- `prefers-reduced-motion: reduce`: `animation-name: none`, `data-animation-active` stays `"false"`, caret is permanently solid at opacity 1 (verified with `reducedMotion: 'reduce'`).
- Not typed, not counted: the terminal text and the stat row were identical before entering the viewport and for 4 s after (no typing, no count-up, no fade-in/translate reveal; `getAnimations({subtree:true})` on the section returns only `bento-caret`).

### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie. Four inline `<svg>` (Lucide icons; copy the files verbatim from `docs/qa/sections/more-tools/svgs/`): each is `width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"` with the color set by an inline `style="color:…"` on the `<svg>`; child shapes have no fill/stroke attributes of their own (computed `fill: none`, `stroke = currentColor`, `stroke-width: 1.5px`). No gradients, no opacity, no `<defs>`.

| svg file | Lucide class | inline `style` | computed stroke (`currentColor`) | tile |
|---|---|---|---|---|
| `svgs/0.svg` | `lucide-database` | `color:var(--de-blue)` | `rgb(66, 168, 212)` | `r0.0.2.0.0.0.0` |
| `svgs/1.svg` | `lucide-square-dashed-mouse-pointer` | `color:var(--de-purple)` | `rgb(182, 140, 242)` | `r0.0.2.0.1.0.0` |
| `svgs/2.svg` | `lucide-video` | `color:var(--de-green)` | `rgb(142, 220, 135)` | `r0.0.2.0.2.0.0` |
| `svgs/3.svg` | `lucide-target` | `color:#e0a44b` | `rgb(224, 164, 75)` | `r0.0.2.0.3.0.0` |

Pixel check: sampled stroke pixels in the 1440 screenshot hit exactly the strokes above (e.g. `(66,168,212)` on chip `(15,37,47)`).
In the clone, `lucide-react` icons (`Database`, `SquareDashedMousePointer`, `Video`, `Target`) with `size={20}` `strokeWidth={1.5}` render the same markup; set color via `style={{color: …}}` or `text-bios-blue/purple/green` and `style={{color:'#e0a44b'}}`. Keep the inline `color-mix(...)` chip fills exactly as in the source.

### CSS Custom Properties

Resolved on `:root` and on the section (identical; plain `:root` tokens, not section-scoped), via `getComputedStyle().getPropertyValue` at all four viewports:

| Property | Resolved value | Read by | Registered in clone `globals.css`? |
|---|---|---|---|
| `--de-bg` | `#050608` | tile fills (`bg-[var(--de-bg)]`) | **No.** Add or use `bg-bios-ink` |
| `--de-panel-bg` | `#0f0f0f` | terminal card fill | **No.** Add or use `bg-bios-surface` |
| `--de-fg` | `#c9d4e4` | caret, stat numbers, tile titles | **No.** Add or use `text-bios-fg` |
| `--de-fg-secondary` | `#939aa6` | terminal row default text | **No.** Add or use `text-bios-muted` |
| `--de-fg-muted` | `#939aa6` | stat labels, tile eyebrows | **No.** Add or use `text-bios-muted` |
| `--de-green` | `#8edc87` | `$` prompt, icon 3 | **No.** = `--color-bios-green` |
| `--de-blue` | `#42a8d4` | icon 1 + chip 1 | **No.** = `--color-bios-blue` |
| `--de-purple` | `#b68cf2` | icon 2 + chip 2 | **No.** = `--color-bios-purple` |
| `--de-border` | `#ffffff1a` | all borders | **Yes** (`:root`) |
| `--text-primary` | `#c9d4e4` | `text-fg` (h2) | No; `text-fg` utility absent (see Flags) |
| `--text-secondary` | `#939aa6` | `text-fg-secondary` (sub p, link hover) | No; utility absent |
| `--text-muted` | `#939aa6` | `text-fg-muted` (link), `decoration-fg-muted/50` | No; utility absent |
| `--de-panel` | undefined on the live site (not used by this unit) | n/a | n/a (intentionally omitted in clone) |

Minimal additions to make the source class strings port verbatim (for the Phase-4 builder / shared-file owner; this fragment does not edit `clone/`):
```css
:root {
  --de-bg: #050608; --de-panel-bg: #0f0f0f;
  --de-fg: #c9d4e4; --de-fg-secondary: #939aa6; --de-fg-muted: #939aa6;
  --de-green: #8edc87; --de-blue: #42a8d4; --de-purple: #b68cf2;
}
@theme { --color-fg: #c9d4e4; --color-fg-secondary: #939aa6; --color-fg-muted: #939aa6; }
```
Alternative (as the `software` section already does, `clone/src/components/sections/software/content.ts`): substitute the equivalent existing utilities from the Palette table. Both give identical pixels. Only `#e0a44b` and the four `color-mix` chip fills need literal values either way.

### Dark/light, transparency, blur

- The unit does not depend on `prefers-color-scheme`. Verified: with `colorScheme: 'light'` and `'dark'` emulation, every computed `color`, `background-color`, `border-top-color`, `stroke`, `text-decoration-color` in the section (plus `body`) is byte-identical; the loaded stylesheets contain 0 `@media (prefers-color-scheme …)` rules. The site is permanently dark; `html` computes `color-scheme: dark` in both.
- `backdrop-filter` / blur / `filter`: **none** anywhere in the unit.
- Translucency: only `rgba(255,255,255,0.1)` borders, the `/0.5` link underline (→ 1.0 on hover), and the caret's 1 to 0 opacity blink.

## Flags for merge

1. **`hover.json` is incomplete for the link.** Text color truly doesn't change (`--text-muted` = `--text-secondary` = `#939aa6`), but the underline animates rgba(.5) to opaque over 150 ms `cubic-bezier(0.4,0,0.2,1)`. Components/Animation fragments should record this hover as the unit's only interactive color change.
2. **Clone gaps in shared `globals.css`:** no `--de-bg/--de-panel-bg/--de-fg/--de-fg-secondary/--de-fg-muted/--de-green/--de-blue/--de-purple`, no `text-fg` / `text-fg-secondary` / `text-fg-muted` / `decoration-fg-muted` utilities, no `.bento-caret` rule or `@keyframes bento-caret`, no `html { color-scheme: dark }`. Also missing typography utilities (`text-headline-1`, `text-body-lg`, `text-label-mono`, ...) are for the Typography fragment. Suggested snippet is in CSS Custom Properties. The `legibility-curve` and `software` fragments already flagged the same `text-fg*` gap, so it likely needs one shared fix.
3. **Do not substitute look-alike tokens:** the 4th icon color `#e0a44b` is a literal (not `--color-bios-amber` `#f59e0b`); the divider color is `--de-border` `#ffffff1a` (not `--color-bios-border` `#c9d4e41f`); the terminal fill is `#0f0f0f` = `--color-bios-surface` (note the *source's* `--bios-color-surface` is `#edecec`, unrelated).
4. **Rounding on chip fills:** chip 4 computes to exactly `rgb(49.28, 36.08, 16.5)` and renders `rgb(49, 36, 17)`; keep the `color-mix(...)` string rather than a hex so it matches in any engine.
5. **Focus ring:** source uses the UA default (`auto 1px`, `rgb(153,200,255)` in Chromium/Linux with `color-scheme: dark`). The clone's base layer `* { @apply outline-ring/50 }` recolors every focus ring to `--ring` at 50% (green), and without `color-scheme: dark` the UA ring may be near-black on `#050608`. Decide globally; not a section-level fix. Cross-platform ring color `[UNVERIFIED]`.
6. **`custom-css.css` extraction is truncated** (the `@media (prefers-reduced-motion: no-preference) {` block has no closing brace). I reconstructed it from computed styles: under `reduce` the animation is `none`; under `no-preference` it is the 1.05 s `step-end` infinite blink, paused via `[data-animation-active="false"]`.
7. **Behavior for the Animation/Components agents (answers unit brief item 1 in part):** the terminal is static text, not typed, not looped; the stat row does not count up or fade in; the only motion is the caret blink, gated by an in-view flag that flips `data-animation-active` `false` to `true` (caret entering the viewport bottom edge) and back (scrolled away). Exact IntersectionObserver threshold/rootMargin `[UNVERIFIED]` (only bracketed to "caret at y=900 of 900" true, "caret at 3900" false).
8. Section has **no own background**; if the builder gives `<section>` any `bg-*` it will diverge from neighbors. Everything sits on `body { background: #050608 }`.
