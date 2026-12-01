## Colors — Pipeline (`#pipeline`, "From prompt to vial, one pipeline")

Sources: `docs/qa/sections/pipeline/elements.{1440,1024,768,390}.jsonl` (+ `dom.html`, `svgs/0.svg`, shots), `docs/qa/styles.json`
(`css_custom_properties`), the live site's compiled stylesheet, and isolated Playwright runs (hover/computed-style probes, pixel
sampling of screenshots with PIL, and a hook on `CanvasRenderingContext2D` for the `<canvas data-animation-canvas="pipeline">`).
Scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/pipeline-colors/`.
`custom-css.css` = "no custom-class rules"; `hover.json` = `[]`; `anims.json` = empty (the canvas is JS-driven, not CSS keyframes).

**Everything in this unit is colored through 9 section-scoped custom properties `--pl-*`** (class strings such as
`text-[var(--pl-green)]`, `border-[color:var(--pl-border)]`, `bg-[color-mix(in_srgb,var(--pl-green)_10%,var(--pl-bg))]`). These
do **not** exist in `clone/src/app/globals.css` yet -> see "CSS Custom Properties" for the block to add; once added, every source class ports verbatim.
No `box-shadow`, `filter`, `backdrop-filter`, `opacity`, `mix-blend-mode`, `background-image` or pseudo-element styles exist on any of the 91 elements at any viewport (checked all keys, all 4 viewports: `color`/`opacity` identical by path at 1440/1024/768/390).

### Palette

| Role | Exact value | Existing token / utility in globals.css | Used on (paths, 1440 tree) |
|---|---|---|---|
| Heading text | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` (`--pl-fg`) | h2 `r0.0.0` |
| Sub-heading | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` (`--pl-fg-secondary`) | p `r0.0.1`; terminal `→ ETA` span `r0.0.2.2.1` |
| Stage label text (all 9) | `#c9d4e4` | `text-bios-fg` (`--pl-fg`) | label spans `r0.0.2.1.0.{0,2,4}.0.1`, `r0.0.2.1.2.2.{0,2,4,6,8}.0.0.1`, mobile `r0.0.2.0.0.N.1` |
| Stage numeral 01-03 (pre-loop) | `#dede38` = `rgb(222, 222, 56)` | **NEW** — `--pl-yellow` (not in globals; no `bios-yellow`/amber match: `bios-amber` is `#f59e0b`) | `r0.0.2.1.0.{0,2,4}.0.0`, mobile `r0.0.2.0.0.{0,1,2}.0` |
| Stage numeral 04-09 (in-loop) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` (`--pl-green`) | `r0.0.2.1.2.2.{0,2,4,6,8}.0.0.0`, mobile `r0.0.2.0.0.{3..8}.0` |
| "ITERATIVE LOOP" label + sync icon | `#8edc87` (icon strokes = `currentColor`) | `text-bios-green` | p `r0.0.2.1.2.1`, span `r0.0.2.1.2.1.0`, svg `r0.0.2.1.2.1.0.0` |
| Terminal `$` and `~50 min` | `#8edc87` | `text-bios-green` | `r0.0.2.2.0`, `r0.0.2.2.1.0` |
| Terminal base text | `#939aa6` (`--pl-fg-muted`, same value as secondary) | `text-bios-muted` | p `r0.0.2.2` (`bios design "a stable GLP-1R agonist"`) |
| `→` connector arrows | `#939aa6b3` -> computed `rgba(147, 154, 166, 0.7)` (alpha 0xb3 = 0.702) | **NEW** — `--pl-fg-arrow` (could be approximated with `text-bios-muted/70`, but source is a literal `#939aa6b3`) | `r0.0.2.1.0.1`, `r0.0.2.1.0.3`, `r0.0.2.1.1`, `r0.0.2.1.2.2.{1,3,5,7,9}` (5 in-loop + 3 pre-loop) |
| Hairline border (panel, pre-loop cards, terminal divider, mobile row dividers) | `#c9d4e41f` = `rgba(201, 212, 228, 0.12)` | `border-bios-border` (`--pl-border`) | panel `r0.0.2`; cards `r0.0.2.1.0.{0,2,4}.0`; terminal `r0.0.2.2` (border-top); mobile `li` border-top |
| Card hover border | `#c9d4e42e` = `rgba(201, 212, 228, 0.18)` | `border-bios-border-strong` (`--pl-border-strong`) | hover state of all 9 desktop cards (see Interactive) |
| Pre-loop card fill / page bg | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--pl-bg`) | cards `r0.0.2.1.0.{0,2,4}.0` (`bg-[var(--pl-bg)]`); body/section is transparent over `body{#050608}` |
| Loop-group fill (desktop) | `color-mix(in srgb, #8edc87 5%, #050608)` -> `color(srgb 0.0464706 0.0654902 0.0562745)` = **`rgb(12, 17, 14)` = `#0c110e`** (pixel-verified at 1440, `(1380,485)`) | **NEW** — derived; keep the `bg-[color-mix(...)]` class or add `--color-pl-loop-bg: #0c110e` | group `r0.0.2.1.2` |
| Loop rows fill (mobile/768 list, rows 04-09) | `color-mix(in srgb, #8edc87 10%, #050608)` -> `color(srgb 0.0733333 0.107451 0.0811765)` = **`rgb(19, 27, 21)` = `#131b15`** (pixel-verified at 390) | **NEW** — derived | mobile `li` `r0.0.2.0.0.{3..8}` |
| Loop-group `color` (drives the canvas dash stroke) | inline `style="color:color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))"` -> `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` = **`rgba(153, 219, 152, 0.429)`** | **NEW** — derived; keep as inline style | group `r0.0.2.1.2` (`color`, `-webkit-text-fill-color`, and canvas stroke) |
| In-loop card border/fill (rest) | `border-transparent bg-transparent` = `rgba(0, 0, 0, 0)` | Tailwind `border-transparent bg-transparent` | `r0.0.2.1.2.2.{0,2,4,6,8}.0` |
| Canvas: bright dots/particles/head | `#8edc87` at `globalAlpha` 0.70-1.0 | `bios-green` | canvas `r0.0.2.1.2.0.0` (see Canvas section) |
| Canvas: white "gate" ticks | `rgba(255, 255, 255, 0.88)` x `globalAlpha` 0-1 | none (literal) | canvas `r0.0.2.1.2.0.0` |
| `--pl-raised` | `#1a1c20` | = `bg-bios-panel` | **defined at `:root` but not referenced anywhere in this unit** |

Text color is uniform per role: no per-stage variation except the numeral yellow (01-03) vs green (04-09). Stage label text is `#c9d4e4` for all nine (including in-loop), and never changes on hover.

### Backgrounds

- **Section `#pipeline` (`r0`)**: `background-color: rgba(0,0,0,0)`, `background-image: none`. Effective background is flat `body { background-color: rgb(5, 6, 8) }` (`bg-bios-ink`). No gradient, glow, mesh, noise, or image anywhere in this unit.
- **Panel `r0.0.2`** (`mt-8 overflow-visible rounded-[6px] border border-[color:var(--pl-border)] phone:mt-10`): transparent fill; 1px `rgba(201,212,228,0.12)` border, radius 6px.
- **Desktop row (`tablet:flex`, >=800px)**: three pre-loop cards with opaque `#050608` fill (visually indistinguishable from the page; only the 1px border shows), then the loop group.
- **Loop group `r0.0.2.1.2`**: `bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]` = flat `rgb(12, 17, 14)`. **It has no CSS border** (`border-width: 0`, `box-shadow: none`): the dashed green outline visible in the screenshots is *painted by the canvas* (below). Radius `rounded-md` = 8px (canvas uses `roundRect` radius 5.375 inset by 0.625 -> visually the same 8px outer corner for 1.25px stroke centered on inset path).
- **Stacking order inside the loop group (bottom -> top)**:
  1. page `#050608` (body) -> panel (transparent)
  2. group fill `rgb(12, 17, 14)` (`r0.0.2.1.2`)
  3. `div.pointer-events-none.absolute.inset-0.overflow-hidden` wrapper containing the `<canvas class="absolute inset-0 size-full">` (dashed border + dots + traveling head + particles + ticks; wrapper `overflow-hidden` clips anything drawn outside the group box, e.g. tick parts at y<0)
  4. content div `relative z-10` with the 5 in-loop cards (transparent) + arrows
  5. label `<p class="absolute -top-7 left-4 z-20 ...">` "ITERATIVE LOOP" (sits *above* the group's top edge, on the panel's `#050608`)
- **Mobile / 768px (<800px, `tablet:hidden` list)**: rows 01-03 transparent; rows 04-09 `rgb(19, 27, 21)` and full-bleed (`-mx-3 phone:-mx-4`, so the tint runs to the panel's inner border edge). Each row has `border-t` `rgba(201,212,228,0.12)` (first row: `first:border-t-0`); composited over the green tint the divider measures `rgb(40, 49, 46)`, over `#050608` it measures `rgb(28, 31, 35)` (pixel-sampled). The desktop row container (`hidden ... tablet:flex`) is `display:none` there, so the canvas is 0x0 and draws nothing.

### Borders, Shadows, Effects

| Element (path) | Border color / width / style | Notes |
|---|---|---|
| Panel `r0.0.2` | `rgba(201, 212, 228, 0.12)` 1px solid, radius 6px | over `#050608` renders `rgb(28, 31, 35)` |
| Pre-loop cards `r0.0.2.1.0.{0,2,4}.0` | `rgba(201, 212, 228, 0.12)` 1px solid, radius 8px (`rounded-md`) | fill `#050608` |
| In-loop cards `r0.0.2.1.2.2.{0,2,4,6,8}.0` | `rgba(0, 0, 0, 0)` 1px solid (transparent, reserves space so hover doesn't shift layout) | radius 8px |
| Loop group `r0.0.2.1.2` | none (0px) | dashed outline is canvas: `lineWidth 1.25`, dash `[5, 7]`, stroke `rgba(153,219,152,0.429)`, measured composite of a fully-covered dash pixel over `rgb(12,17,14)` = `rgb(72, 104, 73)` |
| Terminal `r0.0.2.2` | `border-top: 1px solid rgba(201, 212, 228, 0.12)` (no other sides) | composite `rgb(28, 31, 35)` |
| Mobile rows `r0.0.2.0.0.N` | `border-top: 1px solid rgba(201, 212, 228, 0.12)` (0px on first row) | see Backgrounds |
| `box-shadow` / `text-shadow` / `filter` / `backdrop-filter` / `mix-blend-mode` / `opacity` | **none anywhere** (`opacity: 1`, `filter: none`, `boxShadow: none`) | confirmed on hover too (computed `shadow: none, filter: none, transform: none`) |
| `outline` | `outline-style: none` everywhere (jsonl shows `rgb(...) none 3px`; not painted) | no focus rings: nothing in the unit is focusable |

Translucent layers (alpha < 1) in this unit, exhaustively: (1) `rgba(201,212,228,0.12)` borders; (2) `rgba(201,212,228,0.18)` hover border; (3) `rgba(147,154,166,0.7)` arrows; (4) `rgba(153,219,152,0.429)` group `color`/canvas dash stroke; (5) canvas particle/head/tick alphas (below); (6) `rgba(0,0,0,0)` transparent borders/fills.

### Interactive state colors

`hover.json` is `[]` (the extractor found no interactive elements: cards are plain `<div>`s, no `tabindex`, no `role`, `cursor: auto`, no links/buttons in this unit). I measured hover with Playwright at 1440 (rest vs. mouse over the card, 400 ms settle):

| Element | Property | Rest | Hover | Transition |
|---|---|---|---|---|
| Pre-loop cards 01-03 (`r0.0.2.1.0.{0,2,4}.0`) | `border-color` | `rgba(201, 212, 228, 0.12)` | `rgba(201, 212, 228, 0.18)` (`hover:border-[color:var(--pl-border-strong)]`) | `transition-colors duration-150` -> `150ms cubic-bezier(0.4, 0, 0.2, 1)` (property list: color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, `--tw-gradient-*`); sampled `0.173` at 80 ms |
| In-loop cards 04-09 (`r0.0.2.1.2.2.{0,2,4,6,8}.0`) | `border-color` | `rgba(0, 0, 0, 0)` | `rgba(201, 212, 228, 0.18)` | same 150 ms |
| Card fill, numeral color, label color, arrows, group fill, canvas | -- | -- | **no change** (bg stays `rgb(5,6,8)` / transparent; numeral `rgb(222,222,56)` / `rgb(142,220,135)`; label `rgb(201,212,228)`) | -- |
| Loop group / canvas under pointer | -- | -- | **no change** — the set of canvas `fillStyle`/`strokeStyle` values is identical with the pointer over the group (`#8edc87`, `rgba(255,255,255,0.88)`, `color(srgb 0.599478 0.856967 0.596586 / 0.42902)`); the canvas is not pointer-reactive |
| Mobile rows | -- | -- | no `hover:`/`focus:`/`active:` classes -> no state change |

Composited hover border (approx.): over `#050608` -> `rgb(40, 43, 48)`; over the loop fill `rgb(12,17,14)` -> `rgb(46, 52, 53)`.
Tailwind v4 emits `hover:` variants inside `@media (hover: hover)` (confirmed in the source sheet), so touch devices never get the hover border — the clone gets the same for free from Tailwind v4.
Focus / active / selected / expanded: none exist (no focusable elements; no toggles). The only "state" is `data-animation-active="false|true"` on the loop group, flipped by viewport intersection (`true` while in view; `false` when scrolled away, verified); it changes **no** computed color (`color` and `background-color` identical in both states) and only gates the canvas render loop.

### Canvas / SVG / Lottie colors

**Canvas** `r0.0.2.1.2.0.0` (`data-animation-canvas="pipeline"`), measured by hooking `CanvasRenderingContext2D` (`fillStyle`/`strokeStyle`/`globalAlpha`/path ops logged per frame, ~7.4 s of frames at 1440, ~2 s at 1024, DPR 1 and 2). The complete set of style values it ever assigns is exactly three:

| Style | Value | Where |
|---|---|---|
| `strokeStyle` | `color(srgb 0.599478 0.856967 0.596586 / 0.42902)` (= the group's computed `color`, i.e. `rgba(153,219,152,0.429)`) | dashed border only |
| `fillStyle` | `#8edc87` | corner dots, traveling head triangle, particles |
| `fillStyle` | `rgba(255, 255, 255, 0.88)` | 1x16 vertical "gate" ticks |

No gradients, no `shadowBlur`/`shadowColor`, `globalCompositeOperation` always `source-over`. The stroke color is *read from the element's computed `color`* (so it tracks the inline `color-mix(...)` style); in the clone read `getComputedStyle(group).color` or hard-code `rgba(153,219,152,0.429)`.

Per-frame draw (1440: canvas backing 913x59 @DPR1 = 1826x118 @DPR2, CSS 912.97x59.16; 1024: 631x76; `setTransform(dpr,0,0,dpr,0,0)`; backing = round(css*dpr); ~60 fps rAF, median frame 17 ms; loop runs only while `data-animation-active="true"`):
```
clearRect(0,0,w,h)
setLineDash([5,7]); lineDashOffset -= 0.4676 per frame  (~ -28 px/s, "marching ants"; first frames 0,-0.3136,-0.7812,-1.2488,...)
lineWidth 1.25; strokeStyle = group color;  roundRect(0.625,0.625,w-1.25,h-1.25,5.375); stroke()
setLineDash([])
fillStyle #8edc87, globalAlpha 1:  dot arc(6, 0.625, 2.2)  and  dot arc(w-6, 0.625, 1.9)      // top-left / top-right corner dots (x=6, x=907 @1440)
head triangle: save; translate(x, 0.625); [rotate(0|pi)]; globalAlpha 0.8; (0,0)->(-6,-3)->(-6,3) close; fill #8edc87; restore
   x ping-pongs along the TOP edge between ~0 and ~837+ at ~188 px/s (measured 837 -> 1 in 4.5 s, then back)  [motion detail = Components/animation agent]
particles: 30-52 alive at once, each arc(x, 0.625, r) with r in 1.10-1.79 px, fixed per-particle globalAlpha in 0.70-1.00, fill #8edc87, all on y = 0.625 (the top edge), drifting in the head's wake
gate ticks: 6 of them at x_i = 5.5 + (w-12)/6*(i+0.5)  (1440: 80.58, 230.75, 380.92, 531.08, 681.25, 831.42; 1024: 57.08, 160.25, 263.42, 366.58, 469.75, 572.92),
   fillRect(x_i, y0, 1, 16) with y0 in about -10.4..-4.7 (top part is clipped by the wrapper's overflow-hidden), fillStyle rgba(255,255,255,0.88),
   globalAlpha starts <= ~1.0 and falls linearly 0.03 per frame (0.0018/ms, ~0.55 s lifetime) — a flash when the head crosses a gate
```
Rendered effect (matches the shots): a dashed 1.25px pale-green outline at ~43% alpha, two solid bright-green dots in the top corners, a sparse trail of green specks and short white flashes on the top edge only. Nothing is drawn on the other three edges except the dashed stroke.
At <800px the canvas host is `display:none` (canvas 0x0): nothing is drawn, so the mobile/768 layouts have **no** dashed outline and no particles.

**Inline SVG** `svgs/0.svg` (sync icon, `r0.0.2.1.2.1.0.0`, `viewBox="0 0 16 16" fill="none" class="size-4"`): two `<path>`s, both `stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"`, no fill. `currentColor` resolves to the parent `p`'s `color` = `#8edc87`. Not animated (`animation-name: none`, no `getAnimations()`), no transform. Reuse `SyncIcon` from `clone/src/components/icons.tsx` (verify its path data/stroke-width match `svgs/0.svg`: `M12.5 3.5H9.25M12.5 3.5V6.75M12.5 3.5A5.25 5.25 0 0 0 4.9 4.9` and `M3.5 12.5H6.75M3.5 12.5V9.25M3.5 12.5A5.25 5.25 0 0 0 11.1 11.1`).
**Lottie:** none in this unit.

### CSS Custom Properties

Defined in the source at `:root, [data-theme="dark"]` (same resolved value on `:root` and on `#pipeline`; the source rule is `--pl-fg: var(--bios-color-fg); --pl-fg-secondary: var(--bios-color-muted); --pl-fg-muted: var(--bios-color-muted); --pl-fg-arrow: #939aa6b3; --pl-border: var(--bios-border-default); --pl-border-strong: var(--bios-border-strong); --pl-bg: var(--bios-color-ink); --pl-raised: var(--bios-dark-panel); --pl-green: var(--bios-color-green); --pl-yellow: #dede38;`).

| Property | Resolved | Read by this unit | In globals.css? |
|---|---|---|---|
| `--pl-fg` | `#c9d4e4` | h2, all stage labels | **no** (= `--color-bios-fg`) |
| `--pl-fg-secondary` | `#939aa6` | sub-heading p, `→ ETA` span | **no** (= `--color-bios-muted`) |
| `--pl-fg-muted` | `#939aa6` | terminal line base color | **no** (= `--color-bios-muted`) |
| `--pl-fg-arrow` | `#939aa6b3` | 8 arrows | **no**, and no equivalent token |
| `--pl-bg` | `#050608` | pre-loop card fill; operand of both `color-mix()` fills | **no** (= `--color-bios-ink`) |
| `--pl-green` | `#8edc87` | numerals 04-09, loop label/icon, `$`, `~50 min`, both mixes, inline `color` | **no** (= `--color-bios-green`) |
| `--pl-yellow` | `#dede38` | numerals 01-03 | **no** — genuinely new color |
| `--pl-border` | `#c9d4e41f` | panel, cards, terminal, list dividers, operand of the inline `color-mix` | **no** (= `--color-bios-border`) |
| `--pl-border-strong` | `#c9d4e42e` | card hover border | **no** (= `--color-bios-border-strong`) |
| `--pl-raised` | `#1a1c20` | *not read* | **no** (= `--color-bios-panel`) |

**Builder action:** add to `clone/src/app/globals.css` `:root` (plain custom properties — they are consumed only via arbitrary-value classes, so don't register them as `@theme` colors, matching the existing `--de-*` precedent):
```css
--pl-fg: var(--color-bios-fg);            --pl-fg-secondary: var(--color-bios-muted);
--pl-fg-muted: var(--color-bios-muted);   --pl-fg-arrow: #939aa6b3;
--pl-border: var(--color-bios-border);    --pl-border-strong: var(--color-bios-border-strong);
--pl-bg: var(--color-bios-ink);           --pl-raised: var(--color-bios-panel);
--pl-green: var(--color-bios-green);      --pl-yellow: #dede38;
```
Then keep the source class strings verbatim (`bg-[color-mix(in_srgb,var(--pl-green)_5%,var(--pl-bg))]`, inline `style={{color:'color-mix(in srgb, var(--pl-green) 35%, var(--pl-border))'}}`, etc.). Tailwind v4 compiles the `color-mix()` utilities exactly as the source does.

### Dark/light, transparency, blur

- The site is permanently dark: `<html data-theme="dark">`, no theme toggle in the DOM, `color-scheme: dark`, **0** `prefers-color-scheme` rules in the source stylesheets, and emulating `prefers-color-scheme: light` leaves `data-theme="dark"` and body `#050608` unchanged (verified). The source CSS *does* contain an orphaned `[data-theme="light"]` block overriding the `--pl-*` set (`--pl-fg #0a0a0a`, `--pl-fg-secondary #3d3d3d`, `--pl-fg-muted #757575`, `--pl-fg-arrow #757575b3`, `--pl-border #0000001a`, `--pl-border-strong #00000029`, `--pl-bg #fff`, `--pl-raised #fdfdfd`, `--pl-green #72d45a`) — nothing on the page ever sets it; **do not implement** (recorded only so nobody mistakes it for live).
- `backdrop-filter` / blur: **none** in this unit (all 91 elements: no `filter`/`backdropFilter` keys at 1440; `filter: none` confirmed on hover).
- Transparency inventory: see "Translucent layers" list above.

## Flags for merge

- **RECON is wrong (again)**: not a "short connective section" (already noted in the unit brief). Colors-wise the section is fully specified by the `--pl-*` set; **the builder must add those 10 custom properties to `globals.css`** or the verbatim classes will silently resolve to nothing.
- **The dashed green "ITERATIVE LOOP" outline is NOT a CSS border** — it's stroked by the canvas (`lineWidth 1.25`, dash `[5,7]`, animated `lineDashOffset`, stroke = group's computed `color` `rgba(153,219,152,0.429)`). Components/Layout: do not add `border-dashed`; the group has `border-width: 0`. Without the canvas (<800px) there is no outline at all.
- **Canvas is not pointer-reactive and has only 3 style values** (see table). It renders only while `data-animation-active="true"` (viewport intersection); DOM snapshot captured it as `false` because the section was off-screen.
- Components/animation agent: head-triangle ping-pong (x 837 -> ~1 at ~188 px/s at 1440, then reverses), particle trail, gate-tick flash timing and the exact particle spawn/lifetime model are **measured only in part** (positions/radii/alphas exact; spawn rule and wrap/reverse logic `[UNVERIFIED]` — I sampled ~7.4 s at 1440 and ~2 s at 1024, no minified JS read). Gate ticks: 6 per canvas at `x_i = 5.5 + (w-12)/6*(i+0.5)` (verified at two widths).
- Derived colors that have no source variable (keep as `color-mix()` classes): `rgb(12,17,14)` #0c110e (loop fill), `rgb(19,27,21)` #131b15 (mobile loop rows), `rgba(153,219,152,0.429)` (group `color`). All three pixel/computed-verified. Arrow alpha is `0xb3` = 0.702 in the token but Chrome reports `0.7`; use the literal `#939aa6b3`.
- `--pl-yellow #dede38` is a section-local color found nowhere else in `styles.json` `color_palette`; `bios-amber` (#f59e0b) is **not** a substitute.
- Typography/Layout: the mobile/768 list (`tablet:hidden`, <800px) vs desktop row (`hidden tablet:flex`, >=800px) is a hard DOM switch, so **768px shows the list layout**, not a wrapped row; 1024 is already the desktop row (canvas 631x76). Card hover border exists only on the desktop row.
- `docs/qa/sections/pipeline/elements.1440.jsonl` reports 0x0 rects (y = -5308) for the hidden mobile list — expected (it is `display:none` at 1440); its computed colors are still valid for mobile.
