# more-tools — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/more-tools/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/more-tools/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **`phone:` definition conflict (important).** `docs/qa/sections/README.md` and `dim-layout.md` (and `docs/specs/how-it-works/layout.md`) say `phone:` = `max-width:799px`. The compiled source CSS says otherwise: `.phone\:py-16{…}` and `.phone\:break-words{…}` are inside `@media (min-width:390px)`, and `clone/src/app/globals.css` already documents/implements it as `--breakpoint-phone: 24.375rem` (min-width 390). For this unit the 4-viewport results are identical either way (768 and 390 both get `phone:py-16`; ≥800 is overridden by `tablet:py-45`), but sub-390px widths differ (py 56 vs 64) — trust the compiled CSS/globals.css.
2. **Tokens missing in the clone.** The class strings use source-only utilities that `clone/src/app/globals.css` does not define: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-headline-3`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `decoration-fg-muted/50`, `hover:decoration-fg-secondary`, and the custom properties `--de-bg`, `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-panel-bg` (clone has only `--de-border`, `--de-border-subtle`, `--de-panel-hover`, `--de-reject`, `--de-canvas-*`). Source definitions (compiled CSS): `text-headline-1` 1.875rem/lh 1.1/ls -0.02em · `text-headline-1-lg` 2.5rem · `text-body-lg` 1.125rem/lh 1.65 · `text-body` 0.875rem/lh 1.65 · `text-label-mono` 0.6875rem/lh 1.3/ls 0.14em · `text-headline-3` 1.125rem/lh 1.35; `--de-fg`→`--bios-color-fg` (#c9d4e4), `--de-fg-secondary`/`--de-fg-muted`→`--bios-color-muted` (#939aa6, identical), `--de-green/blue/purple`→bios green `#8edc87` / blue `#42a8d4` / purple `#b68cf2`, `--de-bg`→bios-ink `#050608`, `--de-panel-bg`→`--bios-dark-surface` (`rgb(15,15,15)`). Layout heights depend on these line-heights (h2 is overridden to `leading-[1.16]`, p to `leading-[1.72]`); Typography/Colors dims own the final definitions — the builder must supply equivalents or inline the computed px.
3. **Heading font stand-in risk.** `h2` and card `h3` use `twkEverett`; the clone maps to Space Grotesk (`font-heading`). Line-wrap counts in the table (h2: 1 line @1440/768, 2 lines @1024/390; h3 "Bioinformatic Databases": 2 lines @1024 and @390) may differ with the stand-in; `text-balance` on the h2 will re-balance. Check these wraps in the clone; the section height is sensitive to h2 wraps only at 1024/390 (±46.4 / ±34.8px). The `font-mono` = Red Hat Mono is a true match.
4. **Global outline-colour difference.** Clone `globals.css` has `@layer base { * { @apply border-border outline-ring/50 } }`, which would tint the link's focus ring green/50 %. The source has no such rule (computed `outline-color` = currentColor; focus ring is the UA default `auto 1px`, `rgb(153,200,255)`). Minor; relevant only to a11y fidelity.
5. **Screenshot artefact.** `shot-1440-r0.png` shows no caret (blink caught in its "off" phase / paused); it exists at x=330,y=289.9 (8.2×17.9) at all four viewports.
6. **Not verified:** caret behaviour on real touch devices / iOS (Playwright desktop Chromium only); the `hover:` state of the link was measured only on desktop; the exact `phone:`-only cases below 390px were inferred from CSS, not measured. Reduced-motion was tested via `reducedMotion:'reduce'` context emulation only.
7. Assets: none needed beyond `docs/qa/sections/more-tools/svgs/0..3.svg` (inline Lucide icons — could equally use the `lucide-react` `Database`, `SquareDashedMousePointer`, `Video`, `Target` components at size 20, stroke-width 1.5, if the package is present in `clone/`).

### Typography agent
1. **Missing utilities/tokens in `clone/`** (grep of `clone/src` finds none): `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`. Exact rules are in "CSS Variables / tokens"; either add them as `@utility` + `--color-fg/-secondary/-muted` (fg `#c9d4e4`, both secondary and muted `#939aa6`) or use the clone-ready translation table (existing `text-bios-fg` / `text-bios-muted` give the same colors). This affects every section that reuses these classes (`software`, `how-it-works`, hero...).
2. **Missing `--de-*` variables in `clone/src/app/globals.css`**: the clone's `:root` defines only `--de-panel-hover/-border/-border-subtle/-reject/-canvas-*`. This unit also needs `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-bg #050608`, `--de-panel-bg #0f0f0f`, `--de-blue #42a8d4`, `--de-purple #b68cf2`. (The clone's comment says `--de-panel` is intentionally undefined; **`--de-panel-bg` is a different, defined token** and is used by the terminal card, `#0f0f0f`.) For the Colors agent to confirm.
3. **Font-weight mismatch with the stand-in**: source paints h2 (`font-light`) and h3 (`font-medium`) with twkEverett **Regular 400** because only 400/700 faces exist. Space Grotesk (variable 300-700) will render a visibly lighter h2 and heavier h3 if the classes are ported verbatim. Closest match is weight 400 for both (`font-normal` on `font-heading`, or constrain the `Space_Grotesk({ weight: "400" })` import if no section needs other heading weights). Widths are within ~2% of the source, so line-wrapping is unaffected (measured, see Responsive). Same caveat applies to `Software.tsx` / how-it-works which already use `font-light` + `font-heading`.
4. **The command is static**: unit brief's "is it typed out?" answer is **no**; do not build a typewriter or count-up. Only the caret blinks, gated by `data-animation-active` (IntersectionObserver-style, true while the terminal is in view) and `prefers-reduced-motion: no-preference`.
5. **`hover.json` understates the link hover**: text color is unchanged but `text-decoration-color` transitions from 50% alpha to solid over 0.15s. Hover rules are `@media (hover:hover)` only.
6. **Glyph fallbacks are platform-dependent**: `▍` is painted by the OS monospace fallback (Menlo on the capture machine) and `→` by Arial through `"Geist Fallback"`; neither exists in the webfont subsets. Expect small cross-platform differences in the caret bar's width/height; keep the literal characters (do not draw them as SVG/CSS) to stay faithful. The clone's `next/font` Geist/Red Hat Mono use the same latin subset ranges, so the same fallback path applies.
7. **`phone:break-words` on the command span is a no-op** (only `overflow-wrap`); the effective rule at every width is `word-break: break-all`. Port both classes verbatim anyway.
8. **768px is the phone layout** (`tablet:` starts at 800): h2 30px, terminal stacks, tiles 2x2. Layout agent: the stat row wraps to 2 rows only at 390 (3 + 2 items); at 768 it is one row below the command.
9. No conflicts found with `docs/RECON.md` (its section-3 description matches). Unverified: which element the visibility observer targets, and whether the paused caret resets to 0 when scrolled away.

### Colors agent
1. **`hover.json` is incomplete for the link.** Text color truly doesn't change (`--text-muted` = `--text-secondary` = `#939aa6`), but the underline animates rgba(.5) to opaque over 150 ms `cubic-bezier(0.4,0,0.2,1)`. Components/Animation fragments should record this hover as the unit's only interactive color change.
2. **Clone gaps in shared `globals.css`:** no `--de-bg/--de-panel-bg/--de-fg/--de-fg-secondary/--de-fg-muted/--de-green/--de-blue/--de-purple`, no `text-fg` / `text-fg-secondary` / `text-fg-muted` / `decoration-fg-muted` utilities, no `.bento-caret` rule or `@keyframes bento-caret`, no `html { color-scheme: dark }`. Also missing typography utilities (`text-headline-1`, `text-body-lg`, `text-label-mono`, ...) are for the Typography fragment. Suggested snippet is in CSS Custom Properties. The `legibility-curve` and `software` fragments already flagged the same `text-fg*` gap, so it likely needs one shared fix.
3. **Do not substitute look-alike tokens:** the 4th icon color `#e0a44b` is a literal (not `--color-bios-amber` `#f59e0b`); the divider color is `--de-border` `#ffffff1a` (not `--color-bios-border` `#c9d4e41f`); the terminal fill is `#0f0f0f` = `--color-bios-surface` (note the *source's* `--bios-color-surface` is `#edecec`, unrelated).
4. **Rounding on chip fills:** chip 4 computes to exactly `rgb(49.28, 36.08, 16.5)` and renders `rgb(49, 36, 17)`; keep the `color-mix(...)` string rather than a hex so it matches in any engine.
5. **Focus ring:** source uses the UA default (`auto 1px`, `rgb(153,200,255)` in Chromium/Linux with `color-scheme: dark`). The clone's base layer `* { @apply outline-ring/50 }` recolors every focus ring to `--ring` at 50% (green), and without `color-scheme: dark` the UA ring may be near-black on `#050608`. Decide globally; not a section-level fix. Cross-platform ring color `[UNVERIFIED]`.
6. **`custom-css.css` extraction is truncated** (the `@media (prefers-reduced-motion: no-preference) {` block has no closing brace). I reconstructed it from computed styles: under `reduce` the animation is `none`; under `no-preference` it is the 1.05 s `step-end` infinite blink, paused via `[data-animation-active="false"]`.
7. **Behavior for the Animation/Components agents (answers unit brief item 1 in part):** the terminal is static text, not typed, not looped; the stat row does not count up or fade in; the only motion is the caret blink, gated by an in-view flag that flips `data-animation-active` `false` to `true` (caret entering the viewport bottom edge) and back (scrolled away). Exact IntersectionObserver threshold/rootMargin `[UNVERIFIED]` (only bracketed to "caret at y=900 of 900" true, "caret at 3900" false).
8. Section has **no own background**; if the builder gives `<section>` any `bg-*` it will diverge from neighbors. Everything sits on `body { background: #050608 }`.

### Spacing agent
1. **768 is NOT a `tablet:` viewport.** `tablet:` starts at 800 (README, verified here: 799 and 768 render identically, 800 flips). At 768 this unit shows the *phone* profile: single-column header (gap-y 12), stacked terminal row (pad 12), 2×2 grid of **371.5px squares** with pad 16, root height 1129.97. Any layout/RECON assumption that 768 is a "tablet 4-col" layout is wrong; the 4-col layout starts at 800 (and at 800–~849 the terminal row still wraps its command and stats).
2. **Inert classes.** `tablet:gap-y-5` (header is a single row ≥800), `gap-x-12` at <800 (single column), and `flex flex-col gap-6` on the sub-copy wrapper (one child) never produce visible spacing. Port them verbatim anyway; do not "fix" them. `gap-x-12` (48px) is live only at 800–1023.
3. **Frame/divider trick** (`overflow-hidden` frame + grid `-ml-px -mt-px` + cells with only `border-l border-t`) is load-bearing for pixel accuracy (257 / 744 / 366 frame heights, 351.75 / 247.75 / 371.5 / 182.5 cell widths). Components/Layout must not replace it with `gap` + `divide-*`.
4. **`mt-auto` is derived** and varies per card when a title wraps (1024, 800, 390); don't hard-code. Likewise `aspect-square` (<800) and `min-h-64` (≥800) define card height.
5. **Layout stability confirmed** (1440, sampled every 250ms for 6s after scrolling the section into view, plus the load-time capture): command text, stats text, terminal height (51.88) and root height (813.88) never change — no typing effect and no count-up, so no layout shift; only the caret's `opacity` toggles (0/1) and `data-animation-active` flips `false → true` once the section is in view (the paused/running rule is in `custom-css.css`). Typography/Components agents own the wording of that behaviour; spacing needs nothing dynamic.
6. Whitespace facts the builder needs for pixel parity: one literal space between `$` and the command (8.14px); **no** space between the command and the caret (only `ml-1`); one literal space between each stat number and its label; one literal space before the `→` in the link.
7. `letter-spacing` on `text-label-mono` computes to **1.54px** (0.14em × 11px) — it contributes to every mono width above (Typography should confirm the token; spacing numbers assume it).
8. The 800–1023 profile was **not** in the extracted JSONL; its values above come from my Playwright run (`measure.json`). The ~850 wrap threshold for the terminal row is derived arithmetic, not sampled. Section root heights other than the four captured (e.g. 893.66 @800, 820.97 @360, 1160.97 @799) are also from that run.
9. RECON.md row 3 lists this section at 3478–4322 (844 tall) — consistent with the 1024 root height (844.83); the 1440 root is 813.88 (unit brief: 3610–4424).

### Components, Content & Behavior agent
1. **`phone:` definition conflict.** `docs/qa/sections/README.md` says `phone:` = `max-width: 799px`; the source's compiled CSS has `.phone\:*` inside `@media (min-width: 390px)` (e.g. `.phone\:py-16`, `.phone\:break-words`), which matches the clone's `globals.css` comment (min-width:390px). No effect on this unit's four viewports (all classes resolve identically), but layout/spacing agents should not describe `phone:` as "below 800".
2. **Missing tokens/utilities in `clone/src/app/globals.css`** that this unit's verbatim class strings need: CSS vars `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-bg`, `--de-panel-bg` (only `--de-border`, `--de-panel-hover`, etc. exist today; software's `content.ts` explicitly avoided adding them globally), and utilities `text-label-mono` (11px / lh 1.3 / ls .14em), `text-headline-1` (1.875rem, lh 1.1, ls −.02em) + `tablet:text-headline-1-lg`, `text-headline-3` (18px, lh 1.35), `text-body` (14px, lh 1.65), `text-body-lg` (18px, lh 1.65), `text-fg` (#c9d4e4), `text-fg-secondary` (#939aa6), `text-fg-muted` (#939aa6), `decoration-fg-muted/50`, `hover:decoration-fg-secondary`. Typography/Colors fragments should own the exact values; the builder must add them (or scope them to this section) before class strings port 1:1. Note `text-fg-muted` and `text-fg-secondary` resolve to the SAME colour, so the link's `hover:text-fg-secondary` is a visual no-op.
3. **Add `color-scheme: dark` to the clone's `:root`** (source has it; `clone/src` has none). Without it the link's default keyboard-focus ring renders in the light-scheme colour instead of the source's `rgb(153,200,255) auto 1px`, and native form/scrollbar chrome differs.
4. **Extraction screenshot caret inconsistency** (visible at 1024/768/390, absent at 1440) is a paused-animation artefact, not a design difference; caret is visible at rest. See Animation section.
5. **Contradicts the unit brief's guess** that the command might be typed out / the stat row animated: verified static (see Interaction states). Also the four tiles are not interactive (no hover) and the link's hover is an underline-alpha change, not an arrow shift.
6. **Font fallbacks are OS-dependent** and load-bearing for the caret/arrow metrics: `▍` (Menlo on macOS, absent from Red Hat Mono) and `→` (Arial, absent from Geist). Other OSes will fall back differently in both source and clone; not a bug. Unverified: exact fallback face on Windows/Linux.
7. Icon stroke width is 1.5, not Lucide's default 2 (see Assets) — easy to miss, visibly different weight.
8. Not verified: `:active` pressed state of the link (no CSS rule found; not clicked to avoid navigating), and the 390/768 caret activation boundaries (logic is viewport-independent per the hook code; measured only at 1440×900).

---

# Layout

### Layout Analysis — More-tools ("More useful tools for scientists")

> Source: `main > *:nth-child(5)` of https://ai.bio.xyz/ (a bare `<section>`, **no `id`**, no `aria-*`, no `data-*` from the site).
> Its neighbours in `<main>`: 4th child = `#software` (above), 6th child = `#hardware` (below, intentionally skipped in the clone).
> Numbers come from `docs/qa/sections/more-tools/elements.<vw>.jsonl` and were re-verified with isolated headless-Chromium Playwright
> scripts (scratch: `.../scratchpad/more-tools-layout/probe1..5.mjs`; every run asserted `window.innerWidth`). Rects are **root-relative**
> (section top-left = 0,0) unless stated. Page-y of the root: 3610 (1440) · 3610 (1024) · 3123 (768) · 2974 (390).

#### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

**The whole section is STATIC except one thing: a blinking caret glyph (`▍`) after the command. The command is NOT typed out. The stats do NOT count up. Nothing reveals on scroll. Cards and the terminal have no hover/click behaviour.**

| Part | Mode | Evidence |
|---|---|---|
| Heading, sub-copy, terminal text, stat row, 4 tool cards | **static** | Text present in SSR DOM at load (`$ bios design --target GLP1R --n 100▍`, `100 DESIGNS / 3 ENGINES / 6 FILTERS / ~35 MIN / $8 COMPUTE`). Sampled every 100 ms for 3 s off-screen + 22 s in view + scroll-away + scroll-back (probe1): `cmdText` and `stats` strings never changed (one distinct value only). Element-rect/innerText hash before vs after 12 s in view: IDENTICAL (probe5). No opacity/transform/filter/visibility differs from default on any element at load, at +0/150/400/1000/3000 ms after scrolling in (probe5) → **no entrance animation, no IntersectionObserver reveal.** |
| Caret `▍` (`r0.0.1.0.0.2`) | **timer-driven CSS blink, gated by an IntersectionObserver** (the only client component in the section — the site's `CommandCaret`) | `.bento-caret` animation `bento-caret 1.05s step-end infinite`; keyframes `@keyframes bento-caret { 50% { opacity: 0 } }` → visible 0–525 ms, hidden 525–1050 ms (measured: opacity trace 1,1,1,1,1,0,0,0,0,0 at 100 ms sampling, period ≈ 1.05 s). Only `getAnimations({subtree:true})` entry in the whole section is this one (probe5). |
| `<a>` "Open Science Index →" (`r0.0.3.0`) | **hover-driven** (underline colour only) + UA focus ring | see "Link behaviour" below |
| Everything else | none | The only `<a>/<button>/[tabindex]/[role]` in the section is that one link (probe3). Cards: computed `cursor:auto`, bg/border/transform/shadow identical at rest vs hover (probe3). |

**Caret gating (what the builder must reproduce).** `data-animation-active` starts `"false"` (SSR + first client render); CSS pauses the animation while it is `"false"`. The site's hook `useAnimationActivity(ref)` (no options) returns `active = inView && pageVisible && !reducedMotion`:
```
inView        = IntersectionObserver({ root: null, rootMargin: undefined(=0px), threshold: 0 /* amount "some" */ })  observing the CARET SPAN ITSELF (8x18px), NOT the section.
                ↑ measured (probe3, 900px-tall viewport): caret top 901 → false/paused; 899 → true/running; caret top -10 (bottom +7.9) → true; caret top -19 (fully above) → false.
pageVisible   = !document.hidden  (updated on `visibilitychange`; initial true)
reducedMotion = false during SSR/hydration, then real `prefers-reduced-motion: reduce` (framer-motion useReducedMotion)
active        = inView && pageVisible && !reducedMotion     → attribute data-animation-active={active} ("true"/"false")
```
Observed transitions (probe1/probe3): load with section off-screen → `false/paused`; scroll caret into viewport → `true/running` (already running 30 ms after the scroll, probe5); scroll away → `false/paused` (animation **pauses at its current phase**, it does not reset, so a paused caret can be frozen invisible — this is why `shot-1440-r0.png` shows no caret while 1024/768/390 do; it is not a layout difference). Scrolling back re-activates. With `prefers-reduced-motion: reduce` (probe3-B): `animation-name: none`, `data-animation-active="false"`, caret permanently visible (opacity 1).

Exact CSS (from `custom-css.css` + `anims.json`; put in `globals.css`):
```css
@media (prefers-reduced-motion: no-preference) {
  .bento-caret { animation: bento-caret 1.05s step-end 0s infinite normal none running; }
  .bento-caret[data-animation-active="false"] { animation-play-state: paused; }
}
@keyframes bento-caret { 50% { opacity: 0; } }
```
(The site already ships this same hook in other units, e.g. `#software`; if the clone has an equivalent activity hook, reuse it and set `amount`/`margin` to undefined.)

**Link behaviour (probe3, 1440):** rest `color: rgb(147,154,166)`, `text-decoration-color: oklab(0.6844 -0.0029 -0.0191 / 0.5)` (= that grey at 50 % alpha, from `decoration-fg-muted/50`), `text-underline-offset: 4px`, `cursor: pointer`. Hover (after 500 ms): text colour **unchanged** (`hover:text-fg-secondary` resolves to the same `rgb(147,154,166)`, because `--de-fg-secondary`/`--text-secondary` = `--bios-color-muted`), decoration colour → `rgb(147,154,166)` (alpha 50 % → 100 %). Transition = Tailwind `transition-colors`: `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-* 0.15s cubic-bezier(0.4,0,0.2,1)`. **No arrow movement** (the `→` span has `transform: none` at rest and hover; its rect is identical). Keyboard focus-visible: no custom class; UA default `outline: rgb(153,200,255) auto 1px`, `outline-offset: 1px`. `target="_blank" rel="noopener noreferrer"`, `href="https://index.bio.xyz"` (verbatim).

#### DOM skeleton

`aria-hidden` / decorative nodes are marked (D).

```
section  cls="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45"                              r0
└─ div  cls="mx-auto w-full max-w-[1440px]"                                                         r0.0
   ├─ div  cls="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 "   r0.0.0   (header grid; note trailing space in cls)
   │   ├─ h2  cls="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg"   r0.0.0.0
   │   │       "More useful tools for scientists"
   │   └─ div  cls="flex flex-col gap-6"                                                            r0.0.0.1
   │       └─ p  cls="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary"       r0.0.0.1.0
   │             "Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis."
   ├─ div  cls="mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]"  r0.0.1   (terminal card outer)
   │   └─ div  cls="flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4"   r0.0.1.0
   │       ├─ p  cls="min-w-0 break-words leading-relaxed"                                          r0.0.1.0.0   (command line)
   │       │   ├─ span cls="text-[var(--de-green)]"  "$"                                            r0.0.1.0.0.0
   │       │   │  " "   ← a literal space text node between the `$` span and the command span
   │       │   ├─ span cls="break-all phone:break-words"  "bios design --target GLP1R --n 100"      r0.0.1.0.0.1
   │       │   └─ span cls="bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]" data-animation-active="false"  "▍"   r0.0.1.0.0.2   (U+258D; NO whitespace between it and the command span; the 4px gap is ml-1)
   │       └─ p  cls="flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]"   r0.0.1.0.1   (stat row)
   │           ×5 span  (no class)                                                                  r0.0.1.0.1.{0..4}
   │              └─ span cls="text-[var(--de-fg)]" "100"  , " " , "designs"   (number span, a space, then the lowercase label as a separate text node; CSS `uppercase` on the <p> renders DESIGNS)
   │           items: [100|designs] [3|engines] [6|filters] [~35|min] [$8|compute]
   ├─ div  cls="mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]"          r0.0.2   (tools frame)
   │   └─ div  cls="-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4"                              r0.0.2.0 (tools grid, pulled 1px up/left under the frame's overflow clip)
   │       ×4 div  cls="flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8"   r0.0.2.0.{0..3}   (NOT links/buttons — plain divs)
   │          ├─ div  cls="flex h-[50px] w-[50px] items-center justify-center rounded-[8px]" style="background-color:color-mix(in srgb, <ACCENT> 22%, #000)"   .0   (icon tile)
   │          │    └─ svg 20x20 (D, aria-hidden="true", class="lucide lucide-<name>", style="color:<ACCENT>")   .0.0    → docs/qa/sections/more-tools/svgs/N.svg
   │          └─ div  cls="mt-auto"                                                                 .1   (text block, bottom-aligned)
   │               ├─ p  cls="font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono"   .1.0
   │               └─ h3 cls="mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]"        .1.1
   │        card map (DOM order):
   │          r0.0.2.0.0  ACCENT=var(--de-blue)   svg 0 lucide-database                    p "Retrieve"  h3 "Bioinformatic Databases"
   │          r0.0.2.0.1  ACCENT=var(--de-purple) svg 1 lucide-square-dashed-mouse-pointer p "Segment"   h3 "Segment Anything"
   │          r0.0.2.0.2  ACCENT=var(--de-green)  svg 2 lucide-video                       p "Track"     h3 "Track Video"
   │          r0.0.2.0.3  ACCENT=#e0a44b (literal hex, not a var)  svg 3 lucide-target     p "Analyze"   h3 "Target Analysis"
   └─ div  cls="mt-4 flex justify-end"                                                              r0.0.3
       └─ a  cls="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary"
             href="https://index.bio.xyz" target="_blank" rel="noopener noreferrer"                 r0.0.3.0
             "Open Science Index " + <span aria-hidden="true">→</span> (D)                          r0.0.3.0.0
```
Icon tile background = `color-mix(in srgb, ACCENT 22%, #000)` → computed `color(srgb 0.0569 0.1449 0.1829)` (blue), `(0.1570 0.1208 0.2088)` (purple), `(0.1225 0.1898 0.1165)` (green), `(0.1933 0.1415 0.0647)` (amber). Icon stroke colour = ACCENT (`rgb(66,168,212)` / `rgb(182,140,242)` / `rgb(142,220,135)` / `rgb(224,164,75)`), `stroke-width 1.5`, 24×24 viewBox rendered at 20×20 (copy `svgs/0..3.svg` verbatim; they are stock Lucide icons: `database`, `square-dashed-mouse-pointer`, `video`, `target`).

#### Container

- **Root `<section>`** (`r0`): `display:block`, width = viewport (1440/1024/768/390), no min/max width, `position: static`, `overflow: visible`, **background transparent** (`rgba(0,0,0,0)`; page bg is `rgb(5,6,8)` = `bios-ink` from `<body>`). **No background layers, no pseudo-elements, no canvas, no absolutely positioned children, no z-index anywhere in the unit** (grep of all four `elements.*.jsonl`: zero `position`/`zIndex`/`before`/`after`/`hidden` records).
  - Padding (measured): 1440 → `180px 16px`; 1024 → `180px 16px`; 768 → `64px 12px`; 390 → `64px 12px`.
  - Vertical padding classes: `py-14` (56px) base → `phone:py-16` (64px) → `tablet:py-45` (180px = 45×4px). **Height is content-driven** (padding + wrapper): 813.9 / 844.8 / 1130 / 867. Never set a height.
  - Horizontal padding is **non-monotonic** (12 → 32 → 16): `px-3` (12) below 800; `tablet:px-8` (32) for 800–1023; `lg:px-4` (16) ≥1024. Verified at 799/800/850/900/1023/1024/1280/1440/1920.
- **Inner wrapper** (`r0.0`): `mx-auto w-full max-w-[1440px]`, `display:block`. Because side padding is 16px at lg, content width = 1408 @1440 (NOT 1440). At 1920 it caps at 1440 and centres (x=240; header cols 688+64+688). Content widths: 1408 / 992 / 744 / 366 (1440/1024/768/390); 736 @800; 959 @1023.
- **Frames**: the terminal card (`r0.0.1`) and the tools frame (`r0.0.2`) are both `border:1px solid rgba(255,255,255,0.1)` (`--de-border` = `#ffffff1a`), `border-radius:6px`. Terminal frame bg `rgb(15,15,15)` (`--de-panel-bg`); tool cells bg `rgb(5,6,8)` (`--de-bg`, same as page → they look unfilled); tools frame itself has no bg. `overflow:hidden` **only on the tools frame** (it clips the -1px grid pull and rounds the corners). The terminal frame is `overflow: visible` and does not scroll (`scrollWidth == clientWidth == 1406`, probe3).

#### Grid / Flex Config

**1. Header grid `r0.0.0`** — `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16`
- `align-items: flex-start` (Tailwind v4 `items-start`), so columns never stretch.
- 1440: `gridTemplateColumns: 672px 672px`, `columnGap 64px`, `rowGap 20px`, 1 row 61.9px. h2 at x=16 w=672; sub column at x=752 w=672.
- 1024: `464px 464px`, col-gap 64, row-gap 20; row 92.86px (both cells 92.8: h2 wraps to 2 lines via `text-balance`; p wraps to 3 lines).
- 768 / 390 (<800): `grid-cols-1` → `744px` / `366px`, `rowGap 12px` (`gap-y-3`); 2 rows: h2 (34.8 @768 one line; 69.6 @390 two lines) then sub column. `columnGap` computes 48px but is inert (one column).
- 800–1023: `tablet:grid-cols-2` with `gap-x-12` = 48px (e.g. 344px+344px @800; 455.5px+455.5px @1023). ≥1024: gap 64.
- `tablet:grid-cols-2` = `repeat(2, minmax(0,1fr))` — equal halves.
- Sub column `r0.0.0.1`: `flex flex-col gap-6` (24px), contains only the `<p>`. Keep the wrapper (it's the second grid item; the `<p>` inside is capped by `max-w-[48ch]` = 572.83px, so at 1440/768 the `<p>` is 572.8 wide inside a 672/744 column; at 1024/390 the column is narrower than 48ch so `<p>` fills it).

**2. Terminal row `r0.0.1.0`** — `flex flex-col gap-2 p-3 … tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4`
- <800: `flex-direction: column`, `gap 8px`, `padding 12px`, default `align-items: stretch`; two stacked paragraphs. ≥800: `row`, `align-items:center`, `justify-content: space-between`, padding 16px.
- Children: command `<p>` (`min-w-0 break-words`, may shrink) and stats `<p>` (`flex flex-wrap`). Command `<p>` is `display:block` with inline children: `$` (inline) · space · command span (inline; `word-break: break-all` + `overflow-wrap: break-word` from `phone:break-words`) · caret (`inline-block`, `margin-left 4px`, `translate: 0 -1px`; the utility sets the CSS `translate` property, so computed `transform` stays `none`).
- Line-height `leading-relaxed` = 1.625 → 17.875px on 11px text (command `<p>` height 17.9). Stats `<p>` line-height 14.3px (`text-label-mono` 1.3). Caret box = 8.17 × 17.875.
- **Stat row `r0.0.1.0.1`**: `display:flex; flex-wrap: wrap; column-gap 16px; row-gap 4px`. 1440 item x/w: designs 968.5/89.5 · engines 1074.1/73.3 · filters 1163.3/73.3 · min 1252.6/57.0 · compute 1325.6/81.4 (right edge 1407 = frame inner-right − 16 padding). Row is right-aligned only because of `justify-between` on the parent, not `justify-end` on itself.
- At 390 the stat row wraps into 2 lines (32.6px = 2×14.3 + 4): line 1 `100 DESIGNS · 3 ENGINES · 6 FILTERS` (x=25,130.5,219.8), line 2 `~35 MIN · $8 COMPUTE` (x=25, 98). At 768 it stays on one line (width 718 ≥ 438.5).
- **Intermediate widths (probe2/4):** in the 800–849px window the row-direction terminal is too narrow (needs ≥ 305.2 + 8 + 438.5 = 751.7px of inner width, reached at viewport 850): command `<p>` shrinks (w≈293 @820) and **breaks mid-word onto 2 lines (35.8px)** thanks to `break-all`, stats wrap to 2 lines (32.6px); terminal frame height 69.8px, root height 893.7. From 850px up it is the single-line 51.9px frame.

**3. Tools grid `r0.0.2.0`** — `-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4` (no gap; `gap:normal`)
- `margin: -1px 0 0 -1px`. Frame content width = wrapper − 2 (border). Grid width = frame content + 1 (the −1px left margin widens it): 1407 @1440, 991 @1024, 743 @768, 365 @390.
- ≥800: `repeat(4, minmax(0,1fr))` → `351.75px ×4` @1440, `247.75px ×4` @1024, `183.75px ×4` @800; single row 256px.
- <800: `repeat(2, minmax(0,1fr))` → `371.5px ×2` (rows `371.5px ×2`) @768; `182.5px ×2` (rows `182.5px ×2`) @390; 2 rows because the cells are squares.
- **Divider technique (do not "fix"):** cells carry only `border-l border-t`; the grid is pulled 1px up/left so each cell's leftmost/topmost border falls under the frame's `overflow:hidden` clip; the frame's own 1px border supplies the outer left/top/right/bottom lines; the cells' `border-l`/`border-t` supply the interior vertical/horizontal dividers. There is no `border-r`/`border-b` anywhere.

**4. Tool cell** `flex aspect-square min-h-0 flex-col … p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8`
- `display:flex; flex-direction:column`, `align-items: stretch`, no gap. Children: icon tile (50×50, `flex items-center justify-center`, radius 8px, holds the 20×20 svg centred: svg at +15/+15 inside tile) and text block `mt-auto` (auto top margin pushes it to the bottom → text is **bottom-anchored**; its top margin computes to whatever slack is left: 96.75px @1440, 244.25px @768, etc.).
- ≥800: `aspect-ratio:auto`, `min-height:256px` (`min-h-64`), padding 32px, border-box height = max(256, content) = **256** in every measured case (content min = 1+32+50+44.25(or 66.75)+32 ≤ 182 < 256). Width from the grid.
- <800: `aspect-ratio: 1 / 1`, `min-height:0`, padding 16px → cell height = cell width (371.5 @768, 182.5 @390). This is what makes the root 1130px tall at 768.
- Text block: `p` (label, 13.75px line = `leading-tight` 1.25 × 11px) then `h3` with `mt-2` (8px); `h3` line-height 22.5px (`leading-tight` × 18px); `[overflow-wrap:anywhere]`. At narrow cells the h3 wraps to 2 lines (45px): "Bioinformatic Databases" wraps at 1024 (col text width 182.75) and at 390 (149.5); "Segment Anything" wraps at 390 only. Wrapping never changes cell size (fixed by min-h/aspect), only shifts the label upward (bottom-anchored).

**5. Link row `r0.0.3`** — `mt-4 flex justify-end` → the `<a>` is a flex item (blockified: computed `display:block`), pinned to the right edge of the wrapper: `x = wrapperRight − 145.9`. Link is `whitespace-nowrap`, text-body 14px (line 23.1px), underline with 4px offset. Same at all viewports (never centred, never full-width).

#### Breakpoint Behavior

Regimes. **`tablet:` = `@media (min-width:800px)`, `lg:` = `@media (min-width:64rem)` (1024px), and — verified in the site's compiled CSS (`013e21c4b4e5cbda.css`: `.phone\:py-16` and `.phone\:break-words` sit inside `@media (min-width:390px)`) — `phone:` = `@media (min-width:390px)`, NOT `max-width:799px`.** (The README and dim-layout brief say max-width; that is wrong — see Flags.) So: 1440 = tablet+lg · 1024 = tablet+lg (lg starts exactly at 1024) · **768 = below `tablet:`, above `lg:` — base + `phone:` regime** · 390 = base + `phone:` (390 is the exact `phone:` threshold).

| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
| Regime / active variants | `tablet:` + `lg:` | `tablet:` + `lg:` | base + `phone:` | base + `phone:` |
| Root height | **813.9** | **844.8** | **1130.0** | **867.0** |
| Root padding (y / x) | 180 / 16 (`tablet:py-45`, `lg:px-4`) | 180 / 16 | 64 / 12 (`phone:py-16`, `px-3`) | 64 / 12 |
| Wrapper content width | 1408 | 992 | 744 | 366 |
| Header layout | 2 cols `672 672`, gap-x 64, gap-y 20 | 2 cols `464 464`, gap-x 64 | 1 col `744`, gap-y 12 (sub-copy under h2) | 1 col `366`, gap-y 12 |
| h2 size / lines | 40px / 1 line (46.4) | 40px / **2 lines** (92.8) | 30px / 1 line (34.8) | 30px / **2 lines** (69.6) |
| Sub `<p>` | 572.8w (48ch cap), 2 lines, 61.9h | 464w, 3 lines, 92.9h | 572.8w, 2 lines, 61.9h | 366w, 4 lines, 123.8h |
| Terminal frame (h) | 51.9, row, centred, space-between | 51.9, row | **66.2**, column, gap 8, p 12 | **84.5**, column, gap 8, p 12 |
| Stat row | 1 line, right side | 1 line, right side (x=552.5) | 1 line, under command (y=243.6 root) | **2 lines** (3 + 2 items) |
| Tools grid | 4 cols × 351.75, cells **256h** (`min-h-64`, `aspect-auto`) | 4 cols × 247.75, cells 256h | **2×2** cells **371.5 square** (`aspect-square`) | **2×2** cells **182.5 square** |
| Cell padding | 32 | 32 | 16 | 16 |
| Tools frame height | 257 | 257 | 744 | 366 |
| Link row | right-aligned, y=610.8 | right, y=641.7 | right, y=1042.9 | right, y=779.9 |
| `display:none` flips | none | none | none | none |
| Reorder / hide | nothing is hidden or reordered at any width; DOM order is the visual order | | | |

Other measured widths (probe2/4): **1920** root 813.9, wrapper caps at 1440 centred (x=240), cards 359.75 × 256 · **1280** root 844.8 (h2 wraps, col 592) · **1023 / 900** px-8 (32), gap-x 48, root 844.8 · **850** root 875.8 (single-line terminal, sub `<p>` 4 lines) · **849 / 800** root 893.7 (terminal wraps, see above) · **799** (still `phone:`) root 1161.0, cells 387 square, wrapper 775. For viewports < 390 `phone:py-16` stops applying (py falls back to `py-14` = 56px) [inferred from the min-width:390 rule, not measured].

Vertical stack arithmetic (root-relative), useful for checking:
- 1440: 180 pad + 61.9 header + 32 (`mt-8`) + 51.9 terminal + 12 (`mt-3`) + 257 tools + 16 (`mt-4`) + 23.1 link + 180 pad = **813.9** ✓
- 1024: 180 + 92.9 + 32 + 51.9 + 12 + 257 + 16 + 23.1 + 180 = **844.8** ✓
- 768: 64 + 108.7 (34.8 + 12 + 61.9) + 32 + 66.2 + 12 + 744 + 16 + 23.1 + 64 = **1130** ✓
- 390: 64 + 205.4 (69.6 + 12 + 123.8) + 32 + 84.5 + 12 + 366 + 16 + 23.1 + 64 = **867** ✓
- Terminal frame height = 2 (border) + 2×padding + content (1440: 2+32+17.9 = 51.9 with the 17.875px command line as the tallest child; 768: 2+24+17.9+8+14.3 = 66.2; 390: 2+24+17.9+8+32.6 = 84.5).

#### Z-index / Position

- **None.** Every element is `position: static`; no z-index, no `isolation`, no stacking contexts, no `pointer-events` overrides, no fixed/sticky/absolute. The only clipping is `overflow: hidden` on the tools frame `r0.0.2` (to hide the −1px grid pull and clip cell corners to the 6px frame radius).
- The caret is `inline-block` with `translate: 0 -1px` (does not create an overlap issue).
- The section is a plain block in `<main>`'s flow between `#software` and `#hardware`; it does not overlap either neighbour (root 3610 → 4424 @1440, `#hardware` starts at 4424).

#### Measured geometry

Root-relative, viewport 1440 (`x, y, w, h`):

| Element (path) | x | y | w | h |
|---|---|---|---|---|
| section (`r0`) | 0 | 0 | 1440 | 813.9 |
| wrapper (`r0.0`) | 16 | 180 | 1408 | 453.9 |
| header grid (`r0.0.0`) | 16 | 180 | 1408 | 61.9 |
| h2 (`r0.0.0.0`) | 16 | 180 | 672 | 46.4 |
| sub column (`r0.0.0.1`) / p (`.0`) | 752 | 180 | 672 / 572.8 | 61.9 |
| terminal frame (`r0.0.1`) | 16 | 273.9 | 1408 | 51.9 |
| terminal row (`r0.0.1.0`) | 17 | 274.9 | 1406 | 49.9 |
| command `<p>` (`r0.0.1.0.0`) | 33 | 290.9 | 305.2 | 17.9 |
| `$` / command / caret spans | 33 / 49.3 / 330 | 291.9 / 291.9 / 289.9 | 8.1 / 276.8 / 8.2 | 14 / 14 / 17.9 |
| stat row (`r0.0.1.0.1`) | 968.5 | 292.7 | 438.5 | 14.3 |
| stat items x (w) | 968.5 (89.5) · 1074.1 (73.3) · 1163.3 (73.3) · 1252.6 (57.0) · 1325.6 (81.4) | 292.7 | – | 14.3 |
| tools frame (`r0.0.2`) | 16 | 337.8 | 1408 | 257 |
| tools grid (`r0.0.2.0`) | 16 | 337.8 | 1407 | 256 |
| cell 0 / 1 / 2 / 3 | 16 / 367.8 / 719.5 / 1071.3 | 337.8 | 351.8 each | 256 |
| icon tile (cell x + 33) | 49 / 400.8 / 752.5 / 1104.3 | 370.8 | 50 | 50 |
| svg (tile + 15) | 64 / 415.8 / 767.5 / 1119.3 | 385.8 | 20 | 20 |
| text block (`mt-auto`, cell x + 33) | 49 / 400.8 / 752.5 / 1104.3 | 517.5 | 286.8 | 44.3 |
| label `<p>` | (same x) | 517.5 | 286.8 | 13.75 |
| h3 | (same x) | 539.3 | 286.8 | 22.5 |
| link row (`r0.0.3`) | 16 | 610.8 | 1408 | 23.1 |
| `<a>` | 1278.1 | 610.8 | 145.9 | 23.1 |
| arrow span | 1409.3 | 612.8 | 14.7 | 18 |

Key rects at other widths:

| Element | 1024 (x,y,w,h) | 768 (x,y,w,h) | 390 (x,y,w,h) |
|---|---|---|---|
| section | 0,0,1024,844.8 | 0,0,768,1130 | 0,0,390,867 |
| wrapper | 16,180,992,484.8 | 12,64,744,1002 | 12,64,366,739 |
| header grid | 16,180,992,92.9 | 12,64,744,108.7 | 12,64,366,205.4 |
| h2 | 16,180,464,92.8 | 12,64,744,34.8 | 12,64,366,69.6 |
| sub column / p | 544,180,464,92.9 / same | 12,110.8,744,61.9 / p w572.8 | 12,145.6,366,123.8 / p w366 |
| terminal frame | 16,304.9,992,51.9 | 12,204.7,744,66.2 | 12,301.4,366,84.5 |
| command `<p>` | 33,321.9,305.2,17.9 | 25,217.7,718,17.9 | 25,314.4,340,17.9 |
| caret | 330,320.9,8.2,17.9 | 322,216.7,8.2,17.9 | 322,313.4,8.2,17.9 |
| stat row | 552.5,323.6,438.5,14.3 | 25,243.6,718,14.3 | 25,340.3,340,32.6 |
| tools frame | 16,368.7,992,257 | 12,282.9,744,744 | 12,397.9,366,366 |
| tools grid | 16,368.7,991,256 | 12,282.9,743,743 | 12,397.9,365,365 |
| cells (x,y) w×h | (16 / 263.8 / 511.5 / 759.3, 368.7) 247.8×256 | (12,282.9) (383.5,282.9) (12,654.4) (383.5,654.4) 371.5×371.5 | (12,397.9) (194.5,397.9) (12,580.4) (194.5,580.4) 182.5×182.5 |
| icon tile (cell 0) | 49,401.7,50,50 | 29,299.9,50,50 | 29,414.9,50,50 |
| text block cell 0 / cell 1 | 49,526,182.8,66.8 / 296.8,548.5,182.8,44.3 | 29,594.1,338.5,44.3 (all cells single-line, mt-auto 244.25) | 29,497.6,149.5,66.8 / 211.5,497.6,149.5,66.8 (row 2: y=702.6, h44.3) |
| link row / `<a>` | 16,641.7,992,23.1 / 862.1,641.7,145.9,23.1 | 12,1042.9,744,23.1 / 610.1,1042.9,145.9,23.1 | 12,779.9,366,23.1 / 232.1,779.9,145.9,23.1 |

#### Anti-patterns to avoid

- **Do not type the command out, animate the stats, or add any scroll reveal / fade-in.** The text is in the initial HTML; the only motion is the caret blink. (Sampled 25 s; nothing else changes.)
- **Do not put the IntersectionObserver on the section.** It observes the caret span itself, threshold 0, no rootMargin; caret pauses (frozen at current phase) when off-screen and under `prefers-reduced-motion: reduce`. Do not restart the animation on re-entry; toggle `animation-play-state` only.
- **Do not make the four tool cards links/buttons or give them hover states** — they're plain `<div>`s with `cursor:auto` and zero computed-style change on hover. Only the "Open Science Index →" link is interactive.
- **Do not give the cards a fixed height at ≥800** — height is `min-height:256px` (`min-h-64`) with `aspect-ratio:auto`; **do not use `aspect-square` at ≥800**, and **do not use `min-h-64` below 800** (there `min-h-0` + `aspect-ratio:1/1` makes the cells 371.5/182.5 squares, which is what sets the 1130/867 root height).
- **Do not draw the grid dividers with `border-r`/`border-b` or `gap` + background.** Use the source trick verbatim: frame `overflow-hidden border`, inner grid `-ml-px -mt-px`, cells `border-l border-t`. Otherwise the outer edge doubles up to 2px or the widths (351.75 = 1407/4) drift.
- **Do not bottom-align with fixed offsets** — the text block uses `mt-auto` in a column flex cell; label+title sit on the cell's bottom padding line even when the h3 wraps to two lines (label then rises).
- **Do not use `vh`/`min-h-screen`/fixed heights on the section.** Its height is padding + content only (813.9 / 844.8 / 1130 / 867).
- **Do not make horizontal padding monotonic.** It is 12 → 32 (800–1023) → 16 (≥1024) by design (`px-3 tablet:px-8 lg:px-4`). Vertical: 56 (<390) / 64 (390–799) / 180 (≥800).
- **Do not treat `phone:` as `max-width:799px`** (it is `min-width:390px` in the compiled source and in `clone/src/app/globals.css`; every `phone:` class here only sets a value that `tablet:` later overrides or that is harmless at ≥390).
- **Do not centre the header columns or the link** — header grid is `items-start`; link row is `justify-end`.
- **Do not remove `break-all` from the command span or `min-w-0` from its `<p>`** — the 800–849px wrap behaviour (command breaking mid-word onto a 2nd line) depends on them.
- **Do not put whitespace between the command span and the caret** (the 4px gap is `ml-1`); **do** keep the literal space between `$` and the command.
- **Do not center the stat row with `justify-end`/`ml-auto`** — right alignment comes from `justify-between` on the parent; below 800 it must be left-aligned under the command.
- **Do not add an `id` or `aria-labelledby`** — the source has none (nav does not link to this section).
- **Do not redraw the icons** — use `svgs/0..3.svg` (Lucide, stroke-width 1.5, 20×20 in a 50×50 tile). The amber accent is the literal `#e0a44b`, not a token.

### Flags for merge

1. **`phone:` definition conflict (important).** `docs/qa/sections/README.md` and `dim-layout.md` (and `docs/specs/how-it-works/layout.md`) say `phone:` = `max-width:799px`. The compiled source CSS says otherwise: `.phone\:py-16{…}` and `.phone\:break-words{…}` are inside `@media (min-width:390px)`, and `clone/src/app/globals.css` already documents/implements it as `--breakpoint-phone: 24.375rem` (min-width 390). For this unit the 4-viewport results are identical either way (768 and 390 both get `phone:py-16`; ≥800 is overridden by `tablet:py-45`), but sub-390px widths differ (py 56 vs 64) — trust the compiled CSS/globals.css.
2. **Tokens missing in the clone.** The class strings use source-only utilities that `clone/src/app/globals.css` does not define: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-headline-3`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `decoration-fg-muted/50`, `hover:decoration-fg-secondary`, and the custom properties `--de-bg`, `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-panel-bg` (clone has only `--de-border`, `--de-border-subtle`, `--de-panel-hover`, `--de-reject`, `--de-canvas-*`). Source definitions (compiled CSS): `text-headline-1` 1.875rem/lh 1.1/ls -0.02em · `text-headline-1-lg` 2.5rem · `text-body-lg` 1.125rem/lh 1.65 · `text-body` 0.875rem/lh 1.65 · `text-label-mono` 0.6875rem/lh 1.3/ls 0.14em · `text-headline-3` 1.125rem/lh 1.35; `--de-fg`→`--bios-color-fg` (#c9d4e4), `--de-fg-secondary`/`--de-fg-muted`→`--bios-color-muted` (#939aa6, identical), `--de-green/blue/purple`→bios green `#8edc87` / blue `#42a8d4` / purple `#b68cf2`, `--de-bg`→bios-ink `#050608`, `--de-panel-bg`→`--bios-dark-surface` (`rgb(15,15,15)`). Layout heights depend on these line-heights (h2 is overridden to `leading-[1.16]`, p to `leading-[1.72]`); Typography/Colors dims own the final definitions — the builder must supply equivalents or inline the computed px.
3. **Heading font stand-in risk.** `h2` and card `h3` use `twkEverett`; the clone maps to Space Grotesk (`font-heading`). Line-wrap counts in the table (h2: 1 line @1440/768, 2 lines @1024/390; h3 "Bioinformatic Databases": 2 lines @1024 and @390) may differ with the stand-in; `text-balance` on the h2 will re-balance. Check these wraps in the clone; the section height is sensitive to h2 wraps only at 1024/390 (±46.4 / ±34.8px). The `font-mono` = Red Hat Mono is a true match.
4. **Global outline-colour difference.** Clone `globals.css` has `@layer base { * { @apply border-border outline-ring/50 } }`, which would tint the link's focus ring green/50 %. The source has no such rule (computed `outline-color` = currentColor; focus ring is the UA default `auto 1px`, `rgb(153,200,255)`). Minor; relevant only to a11y fidelity.
5. **Screenshot artefact.** `shot-1440-r0.png` shows no caret (blink caught in its "off" phase / paused); it exists at x=330,y=289.9 (8.2×17.9) at all four viewports.
6. **Not verified:** caret behaviour on real touch devices / iOS (Playwright desktop Chromium only); the `hover:` state of the link was measured only on desktop; the exact `phone:`-only cases below 390px were inferred from CSS, not measured. Reduced-motion was tested via `reducedMotion:'reduce'` context emulation only.
7. Assets: none needed beyond `docs/qa/sections/more-tools/svgs/0..3.svg` (inline Lucide icons — could equally use the `lucide-react` `Database`, `SquareDashedMousePointer`, `Video`, `Target` components at size 20, stroke-width 1.5, if the package is present in `clone/`).

---

# Typography

### Typography — More Tools

> Unit `more-tools` = `<section>` at `main > *:nth-child(5)` ("More useful tools for scientists"), 814px tall @1440.
> Sources: `docs/qa/sections/more-tools/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, the four `shot-*-r0.png`, `docs/qa/sections/_fonts.json`, `docs/qa/styles.json`.
> Extra values were **measured live** on https://ai.bio.xyz/ with isolated Playwright scripts (scratchpad `more-tools-typography/{a,b,c,d,e,f}.mjs`): full computed type stack at all four viewports, the site's own utility-class CSS rules, CDP `CSS.getPlatformFontsForNode` (which font file actually paints each node), caret/typing sampling every 50 ms, and hover state. Anything not marked otherwise is one of those measurements or the extracted data.
> Path notation: `r0.0.2.0.N.1.0` means N = 0..3 (the four tool tiles).

#### Headline facts

1. **The terminal command is static, not typed.** The full string `$ bios design --target GLP1R --n 100▍` is server-rendered and present at t=0, on-screen or off-screen, on load and after reload. The stat row is also static (no count-up, no fade; opacity 1 from the first sample). The **only** motion in the unit's text is the block caret's blink (see Text Treatments).
2. **Only 3 families and 4 distinct text-owning size tiers**: twkEverett (h2, 4x h3), Geist (lead paragraph, link), Red Hat Mono (everything in the terminal card and the 4 eyebrows). Sizes: 40/30px (h2), 18px (lead, h3), 14px (link), 11px (all mono).
3. **twkEverett is loaded at weights 400 and 700 only.** `font-light` (300) on the h2 and `font-medium` (500) on the h3s both paint **TWKEverett-Regular** (CDP confirmed). See Flags.

#### Type Scale (exact computed values, 1440px)

Colors below are the computed value; `--de-*` / `--text-*` custom properties resolve as: `--de-fg` `#c9d4e4` = `rgb(201, 212, 228)`, `--de-fg-secondary` = `--de-fg-muted` = `--text-secondary` = `--text-muted` `#939aa6` = `rgb(147, 154, 166)`, `--de-green` `#8edc87` = `rgb(142, 220, 135)`, `--text-primary` `#c9d4e4`.

| # | Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `h2` (`r0.0.0.0`) | More useful tools for scientists | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 (paints as Regular 400) | 46.4px (=1.16 x 40) | normal (0; `tracking-normal` beats the utility's -0.02em) | none | rgb(201, 212, 228) | twkEverett (`--bios-font-display`) |
| 2 | lead `p` (`r0.0.0.1.0`) | Run the whole pipeline from a single command... | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (=1.72 x 18) | normal | none | rgb(147, 154, 166) | Geist |
| 3 | terminal card inner row (`r0.0.1.0`) — sets the **inherited base** for rows 4-7; owns no text itself | — | `flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4` | 11px | 400 | 14.3px (=1.3 x 11) | 1.54px (=0.14em) | none | rgb(147, 154, 166) | Red Hat Mono |
| 4 | command line `p` (`r0.0.1.0.0`) — container of 5a/5b/5c | `$ bios design --target GLP1R --n 100▍` | `min-w-0 break-words leading-relaxed` | 11px | 400 | **17.875px** (=`leading-relaxed` 1.625 x 11) | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono |
| 5a | prompt `span` (`r0.0.1.0.0.0`) | `$` | `text-[var(--de-green)]` | 11px | 400 | 17.875px | 1.54px | none | **rgb(142, 220, 135)** | Red Hat Mono |
| 5b | command `span` (`r0.0.1.0.0.1`) | bios design --target GLP1R --n 100 | `break-all phone:break-words` | 11px | 400 | 17.875px | 1.54px | none | rgb(147, 154, 166) | Red Hat Mono |
| 5c | caret `span` (`r0.0.1.0.0.2`) | `▍` (U+258D LEFT THREE EIGHTHS BLOCK) | `bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]` | 11px | 400 | 17.875px | 1.54px | none | **rgb(201, 212, 228)** | glyph absent from Red Hat Mono's subsets -> painted by **Menlo** (macOS system-mono fallback; `SF Mono`/`ui-monospace` earlier in stack). Box 8.2 x 17.9px |
| 6 | stat row `p` (`r0.0.1.0.1`) — container | `100 DESIGNS 3 ENGINES ...` | `flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]` | 11px | 400 | 14.3px | 1.54px | **uppercase** | rgb(147, 154, 166) | Red Hat Mono (inherited `font-mono`) |
| 6a | stat label `span` x5 (`r0.0.1.0.1.0` designs, `.1` engines, `.2` filters, `.3` min, `.4` compute) | designs / engines / filters / min / compute | *(no class)* | 11px | 400 | 14.3px | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| 6b | stat number `span` x5 (`r0.0.1.0.1.{0..4}.0`) | 100 / 3 / 6 / ~35 / $8 | `text-[var(--de-fg)]` | 11px | 400 | 14.3px | 1.54px | uppercase (no effect on digits) | **rgb(201, 212, 228)** | Red Hat Mono |
| 7 | tile eyebrow `p` x4 (`r0.0.2.0.N.1.0`) | Retrieve / Segment / Track / Analyze | `font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono` | 11px | 400 | **13.75px** (=`leading-tight` 1.25 x 11) | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| 8 | tile title `h3` x4 (`r0.0.2.0.N.1.1`) | Bioinformatic Databases / Segment Anything / Track Video / Target Analysis | `mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` | 18px | 500 (paints as Regular 400) | **22.5px** (=`leading-tight` 1.25 x 18; overrides utility's 1.35) | normal | none | rgb(201, 212, 228) | twkEverett |
| 9 | outbound link `a` (`r0.0.3.0`) | Open Science Index → | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` | 14px | 400 | 23.1px (=1.65 x 14) | normal | none | rgb(147, 154, 166) | Geist |
| 9a | arrow `span` (`r0.0.3.0.0`, `aria-hidden="true"`) | `→` (U+2192) | *(no class)* | 14px | 400 | 23.1px | normal | none | rgb(147, 154, 166) (inherits) | glyph not in Geist's loaded subsets -> painted by **Arial** via the `"Geist Fallback"` face (`src: local("Arial")`, `size-adjust:104.76%`); box 14.7 x 18px |

Notes on the table:
- Geist / Red Hat Mono / twkEverett rows above are what CDP reported as the actually-used platform font (`Geist-Regular`, `RedHatMono-Regular`, `TWKEverett-Regular`), not just the first name in the stack.
- Every text-owning record carries `font-weight: 400` unless listed; nothing in this unit uses 600/700, italics, or `font-variation-settings`.
- The terminal card's advance per mono character = 6.6px glyph + 1.54px tracking = **8.14px**. Check: command (34 chars) box = 276.8px; `$` box = 8.1px; the literal space between `$` and the command = 8.14px.
- Row 3 is a layout wrapper, but it is what supplies `font-family`, `font-size`, `line-height`, `letter-spacing` and `color` to rows 4-6 by inheritance; keep those classes on it or repeat them.

#### Font Families

- **Geist (`font-sans`, `--bios-font-sans`)**: lead paragraph (row 2) and the outbound link + arrow (rows 9/9a). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Also the tail of the display stack.
- **Red Hat Mono (`font-mono`, `--bios-font-mono`)**: the whole terminal card (rows 3-6b) and the four tile eyebrows (row 7). Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Fallback face: `"Red Hat Mono Fallback"` = `local("Arial")`, `size-adjust:134.59%`, ascent 75.64%, descent 22.66%.
- **twkEverett (`--bios-font-display` / `--font-display`; project -> `font-heading` = Space Grotesk)**: the section h2 (row 1) and the four tile h3s (row 8). Resolved stack, verbatim from computed style: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Note that the source applies this stack from the base `h1-h3` rules, **not** via a `font-display`/`font-heading` class in the class string; the h2/h3 class strings contain no font-family utility. Fallback face: `"twkEverett Fallback"` = `local("Arial")`, `size-adjust:109.91%`, ascent 91.9%, descent 19.2%.
- `_fonts.json` faces: twkEverett **400** (`TWKEverett_Regular` otf, loaded) and **700** (`TWKEverett_Bold`, never loaded on this page). `document.fonts.check('300 40px twkEverett')` and `('500 18px twkEverett')` are both `true` because both resolve to the 400 face; `('700 18px twkEverett')` is `false` (not loaded).
- Verified per node with CDP: h2 -> `TWKEverett-Regular` (32 glyphs); h3s -> `TWKEverett-Regular`; lead -> `Geist-Regular`; `$`, command, stat, eyebrow -> `RedHatMono-Regular`; caret -> `Menlo-Regular` (not a custom font); link text -> `Geist-Regular` and its `→` -> `ArialMT`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-kerning`, `text-rendering`: all computed defaults (`normal` / `normal` / `normal` / `auto` / `auto`) on every text node. **No tabular-nums** (the stat digits rely on the mono font's fixed advance). `-webkit-font-smoothing: antialiased` on all text (global; the clone's `<html class="antialiased">` already provides it).

#### CSS Variables / tokens

The unit's type classes are **site-custom utilities** defined in the site stylesheet (`013e21c4b4e5cbda.css`, `@layer utilities`). Rules copied verbatim from the live CSSOM:

```css
.text-headline-1        { font-size: 1.875rem;  line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }  /* 30px */
.tablet\:text-headline-1-lg  /* @media (min-width:800px) */
                        { font-size: 2.5rem;    line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }  /* 40px */
.text-headline-3        { font-size: 1.125rem;  line-height: var(--tw-leading,1.35); }                                            /* 18px */
.text-body-lg           { font-size: 1.125rem;  line-height: var(--tw-leading,1.65); }                                            /* 18px */
.text-body              { font-size: 0.875rem;  line-height: var(--tw-leading,1.65); }                                            /* 14px */
.text-label-mono        { font-size: 0.6875rem; line-height: var(--tw-leading,1.3);  letter-spacing: var(--tw-tracking,.14em); }  /* 11px / 1.54px */
.tablet\:text-label-mono { /* same declarations as .text-label-mono, min-width:800px; redundant here */ }
```

How the per-element overrides resolve (Tailwind `leading-*` / `tracking-*` write `--tw-leading` / `--tw-tracking`, which these utilities read):
- h2: `leading-[1.16]` -> `--tw-leading:1.16` -> 46.4px @40px, 34.8px @30px; `tracking-normal` -> `--tw-tracking:var(--tracking-normal)` = `0em` -> letter-spacing computes to `normal`. (Without `tracking-normal` the utility would give -0.02em = -0.8px / -0.6px, as in `how-it-works`.)
- lead p: `leading-[1.72]` overrides `text-body-lg`'s 1.65.
- tile h3: `leading-tight` (`--leading-tight` = 1.25) overrides `text-headline-3`'s 1.35.
- eyebrow `p`: `leading-tight` overrides `text-label-mono`'s 1.3 -> 13.75px. Stat row `p` has no leading class -> keeps 1.3 -> 14.3px. Command `p` uses `leading-relaxed` (1.625).
- Theme tokens referenced: `--font-light: 300`, `--font-medium: 500` (`--font-weight-light/medium`), `--tracking-normal: 0em`, `--leading-tight: 1.25`, `--leading-relaxed: 1.625`, `--text-primary #c9d4e4`, `--text-secondary #939aa6`, `--text-muted #939aa6`.
- Color utilities: `.text-fg { color: var(--text-primary) }`, `.text-fg-secondary { color: var(--text-secondary) }`, `.text-fg-muted { color: var(--text-muted) }`; `.hover\:text-fg-secondary:hover` and `.hover\:decoration-fg-secondary:hover` exist only inside `@media (hover: hover)`.
- `--de-*` (scoped to the unit's design-engine palette, defined in the source's `:root`): `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-border #ffffff1a`, `--de-panel-bg #0f0f0f`, `--de-bg #050608`, `--de-blue #42a8d4`, `--de-purple #b68cf2`. Only the text colors above matter to typography.
- `custom-css.css` for this unit contains only the caret rules (below); no other non-utility typography CSS.

**Clone-ready translation** (the clone precedent in `Software.tsx` writes arbitrary px + `font-heading` + `text-bios-fg`; either define the utilities above in `globals.css` as `@utility` blocks and keep the source classes verbatim, or use this table):

| Element | Clone classes (equivalent computed result) |
|---|---|
| h2 | `text-balance font-heading text-[30px] font-light leading-[1.16] tracking-normal text-bios-fg tablet:text-[40px]` (identical to Software's h2) |
| lead p | `max-w-[48ch] text-pretty text-[18px] leading-[1.72] text-bios-muted` |
| terminal row | `font-mono text-[11px] leading-[1.3] tracking-[0.14em] text-[var(--de-fg-secondary)]` (+ layout classes) |
| command p | `min-w-0 break-words leading-relaxed` |
| eyebrow p | `font-mono text-[11px] leading-tight tracking-[0.14em] uppercase text-[var(--de-fg-muted)]` |
| tile h3 | `mt-2 font-heading text-[18px] font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` (see weight flag) |
| link | `whitespace-nowrap text-[14px] leading-[1.65] text-bios-muted underline decoration-bios-muted/50 underline-offset-4 transition-colors hover:text-bios-muted hover:decoration-bios-muted` |

#### Responsive Type Changes

Breakpoints: `tablet:` = min-width 800px, so **768 behaves as the phone layout** and **1024 as the desktop type scale**. Only the h2 changes size; every other text style is pixel-identical at all four widths. What changes elsewhere is the *wrapping* (line counts below, derived from element heights / line-height).

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| h2 font-size / line-height / letter-spacing | 40px / 46.4px / normal | 40px / 46.4px / normal | 30px / 34.8px / normal | 30px / 34.8px / normal | `text-headline-1` (30px) base; `tablet:text-headline-1-lg` (40px) from 800px; `leading-[1.16]` scales with size |
| h2 lines (box: w x h) | 1 (672 x 46.4) | 2 (464 x 92.8) balanced: "More useful tools / for scientists" | 1 (744 x 34.8) | 2 (366 x 69.6) balanced: "More useful tools / for scientists" | grid cols: 2 x 672 / 2 x 464 / 1 x 744 / 1 x 366 |
| lead p size / line-height | 18px / 30.96px | same | same | same | no responsive class |
| lead p lines (box) | 2 (572.8 x 61.9) | 3 (464 x 92.9) | 2 (572.8 x 61.9) | 4 (366 x 123.8) | `max-w-[48ch]` = 572.83px cap; column narrower than cap at 1024 and 390 |
| command line 11px / 17.875px / 1.54px | same | same | same | same | fits on 1 line at all four widths (box 305-340px wide) |
| stat row 11px / 14.3px / 1.54px uppercase | 1 row, right-aligned (x 968.5-1407) | 1 row, right-aligned (x 552.5-991) | 1 row, **below** the command (x 25-743) | **2 rows** (h 32.6): `100 DESIGNS  3 ENGINES  6 FILTERS` / `~35 MIN  $8 COMPUTE` | `flex-col` below tablet, `tablet:flex-row justify-between`; `flex-wrap gap-x-4 gap-y-1` (row pitch 14.3 + 4 = 18.3px) |
| eyebrow 11px / 13.75px / 1.54px | same | same | same | same | `tablet:text-label-mono` is a redundant no-op |
| h3 18px / 22.5px | 4 x 1 line (col text width 286.8) | "Bioinformatic Databases" **2 lines** (h 45); other 3 single (col 182.8) | 4 x 1 line (col 338.5) | "Bioinformatic Databases" and "Segment Anything" **2 lines** (h 45); "Track Video", "Target Analysis" single (col 149.5) | tile inner width; no size change |
| link 14px / 23.1px | same | same | same | same | `whitespace-nowrap`, right-aligned by `flex justify-end` |

Natural single-line widths (nowrap, live, twkEverett -> Space Grotesk stand-in at the same size), which decide those wraps:
- h2 @40px: 593.6 -> 603.5px (wraps at 1024, fits at 1440); h2 @30px: 445.2 -> 452.6px (fits 744, wraps in 366).
- h3 @18px: "Bioinformatic Databases" 215.0 -> 212.9; "Segment Anything" 162.9 -> 162.6; "Target Analysis" 132.7 -> 131.5; "Track Video" 101.8 -> 99.2.
- Verdict: every wrap decision above is identical with Space Grotesk (closest margin: "Target Analysis" 131.5 vs the 149.5px column at 390, and "Segment Anything" 162.6 vs 182.8px at 1024).

#### Text Treatments

- **text-transform: uppercase** on the stat row (label and number spans inherit it) and on the four eyebrows. The DOM strings are lowercase / sentence case (`designs`, `Retrieve`); uppercase is CSS-only. Reproduce it with CSS, not by uppercasing the source strings (matters for copy/paste and screen readers).
- **Letter-spaced mono microcopy**: all Red Hat Mono text is `letter-spacing: 1.54px` (0.14em) at 11px, including the command and caret (there is no tracking reset on the command line).
- **text-wrap**: h2 `balance` (computed `text-wrap: balance`); lead `pretty`; everything else default `wrap`; the link is `nowrap` (`white-space: nowrap`).
- **max-width in ch**: lead p `max-w-[48ch]` = 572.83px at 18px Geist (1 ch = 11.93px).
- **Word breaking**: command span `break-all` (`word-break: break-all`, computed `break-all` at all four widths) inside a `p.break-words` (`overflow-wrap: break-word`); `phone:break-words` on the span is a no-op because it only sets `overflow-wrap`, not `word-break`. h3 `[overflow-wrap:anywhere]`. No `text-overflow`, no `-webkit-line-clamp`, no truncation anywhere in the unit.
- **No gradient text, no `text-shadow`, no `background-clip:text`, no italics, no small-caps, no tabular numerals.**
- **Underlined link**: `text-decoration-line: underline`, `text-underline-offset: 4px`, thickness `auto`; underline color `decoration-fg-muted/50` = computed `oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` (= `#939aa6` at 50% alpha, `color-mix(in oklab, var(--text-muted) 50%, transparent)`). The underline runs under the trailing `→` too (arrow span is an inline child of the `<a>`).
- **Link hover** (pointer devices only, `@media (hover:hover)`): text color **does not change** (`text-fg-muted` and `hover:text-fg-secondary` are the same `#939aa6`); the underline color goes from 50% alpha to solid `rgb(147, 154, 166)`. Transition = Tailwind `transition-colors`: `0.15s cubic-bezier(0.4, 0, 0.2, 1)` over `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*`. (`hover.json` says "NO visible computed-style change" because it diffed `color` only; the `text-decoration-color` change was measured directly.) No arrow translation.
- **Blinking block caret** (`▍`, row 5c): `.bento-caret` in `custom-css.css`:
  ```css
  @media (prefers-reduced-motion: no-preference) { .bento-caret { animation: 1.05s step-end 0s infinite normal none running bento-caret; } }
  .bento-caret[data-animation-active="false"] { animation-play-state: paused; }
  @keyframes bento-caret { 50% { opacity: 0; } }
  ```
  Measured behavior: cycle **1.05s, `step-end`, infinite**; opacity 1 for 0-525ms, 0 for 525-1050ms (hard on/off, no fade; 50% duty). The Web Animation reports keyframes offset 0 -> opacity 1, 0.5 -> 0, 1 -> 1, each with `steps(1)` easing. **Trigger:** the `data-animation-active` attribute starts `"false"` (animation `paused` at `currentTime 0`, caret solid visible) and is flipped to `"true"` by JS when the terminal enters the viewport; flipped back to `"false"` when it leaves. Measured scroll boundaries at 1440x900 (25px steps): flips true between scrollY 2975 and 3000 (card top edge crosses the viewport bottom, i.e. as soon as it is 0-16px visible), flips false between 3900 and 3925 (card bottom exits the viewport top). Consistent with an `IntersectionObserver` at threshold ~0 (which element is observed, caret or card, is **[UNVERIFIED]**; both fit). Reloading with the section already on-screen: flag goes true at ~0.2s after inject/DOMContentLoaded and the blink begins. With `prefers-reduced-motion: reduce`: no animation at all (`animation-name: none`), caret stays solid at opacity 1, `data-animation-active` stays `"false"`. Whether the paused caret resets to `currentTime 0` or freezes mid-cycle after scrolling away is **[UNVERIFIED]**.
  Caret box: `inline-block`, `ml-1` (4px left margin, so glyph box starts 3.9px after the command's last char; no space character between the command span and caret span), `-translate-y-px` (`translate: 0 -1px`), color `--de-fg` (brighter than the dimmer command text).
- **Typing / count-up: none.** Sampled every 50 ms: (a) load at top, scroll gradually to the section over 3.4s, 24s total; (b) scroll to section, `reload()`, sample for 12s. In both, `p.min-w-0` textContent equals `$ bios design --target GLP1R --n 100▍` in the first sample and never changes; the stat `p` text/opacity never changes.

#### Verbatim text inventory

DOM order. `Rendered` = what the user sees after CSS `text-transform`. No `sr-only` text, no `aria-label`, no `alt`, no `title` attributes, and no tooltips exist in this unit (`grep` of `dom.html`: 0 matches). The four tile SVGs are decorative (`aria-hidden="true"`) with no `<title>`. The only aria attribute in the unit is `aria-hidden="true"` on the four SVGs and on the arrow span.

| # | Path | DOM string (exact) | Rendered | Notes |
|---|---|---|---|---|
| 1 | `r0.0.0.0` (h2) | `More useful tools for scientists` | same | |
| 2 | `r0.0.0.1.0` (p) | `Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis.` | same | one text node, no inline markup |
| 3 | `r0.0.1.0.0.0` | `$` | `$` | color `--de-green` |
| 4 | text node in `r0.0.1.0.0` | ` ` (one literal space between `$` and the command) | 8.14px gap | |
| 5 | `r0.0.1.0.0.1` | `bios design --target GLP1R --n 100` | same | |
| 6 | `r0.0.1.0.0.2` | `▍` | `▍` | no space before it; `ml-1` gives the gap |
| 7 | `r0.0.1.0.1.0.0` + text | `100` + ` ` + `designs` | `100 DESIGNS` | number span, literal space, then text node `designs` (React inserts an empty comment between) |
| 8 | `r0.0.1.0.1.1.0` + text | `3` + ` ` + `engines` | `3 ENGINES` | |
| 9 | `r0.0.1.0.1.2.0` + text | `6` + ` ` + `filters` | `6 FILTERS` | |
| 10 | `r0.0.1.0.1.3.0` + text | `~35` + ` ` + `min` | `~35 MIN` | tilde is ASCII `~` |
| 11 | `r0.0.1.0.1.4.0` + text | `$8` + ` ` + `compute` | `$8 COMPUTE` | |
| 12 | `r0.0.2.0.0.1.0` | `Retrieve` | `RETRIEVE` | |
| 13 | `r0.0.2.0.0.1.1` | `Bioinformatic Databases` | same | |
| 14 | `r0.0.2.0.1.1.0` | `Segment` | `SEGMENT` | |
| 15 | `r0.0.2.0.1.1.1` | `Segment Anything` | same | |
| 16 | `r0.0.2.0.2.1.0` | `Track` | `TRACK` | |
| 17 | `r0.0.2.0.2.1.1` | `Track Video` | same | |
| 18 | `r0.0.2.0.3.1.0` | `Analyze` | `ANALYZE` | |
| 19 | `r0.0.2.0.3.1.1` | `Target Analysis` | same | |
| 20 | `r0.0.3.0` (a) | `Open Science Index ` (trailing literal space) + `<span aria-hidden="true">→</span>` | `Open Science Index →` | `href="https://index.bio.xyz"`, `target="_blank"`, `rel="noopener noreferrer"` (verbatim from `attrs`); arrow is U+2192 |

Tile order and icon pairing (for the builder; icons are not typography): Retrieve = `lucide-database` (`#42a8d4`), Segment = `lucide-square-dashed-mouse-pointer` (`#b68cf2`), Track = `lucide-video` (`#8edc87`), Analyze = `lucide-target` (`#e0a44b`).

Assets needed: none (no images or font files beyond the shared Geist / Red Hat Mono / stand-in heading font already in `clone/`).

### Flags for merge

1. **Missing utilities/tokens in `clone/`** (grep of `clone/src` finds none): `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body`, `text-body-lg`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`. Exact rules are in "CSS Variables / tokens"; either add them as `@utility` + `--color-fg/-secondary/-muted` (fg `#c9d4e4`, both secondary and muted `#939aa6`) or use the clone-ready translation table (existing `text-bios-fg` / `text-bios-muted` give the same colors). This affects every section that reuses these classes (`software`, `how-it-works`, hero...).
2. **Missing `--de-*` variables in `clone/src/app/globals.css`**: the clone's `:root` defines only `--de-panel-hover/-border/-border-subtle/-reject/-canvas-*`. This unit also needs `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-bg #050608`, `--de-panel-bg #0f0f0f`, `--de-blue #42a8d4`, `--de-purple #b68cf2`. (The clone's comment says `--de-panel` is intentionally undefined; **`--de-panel-bg` is a different, defined token** and is used by the terminal card, `#0f0f0f`.) For the Colors agent to confirm.
3. **Font-weight mismatch with the stand-in**: source paints h2 (`font-light`) and h3 (`font-medium`) with twkEverett **Regular 400** because only 400/700 faces exist. Space Grotesk (variable 300-700) will render a visibly lighter h2 and heavier h3 if the classes are ported verbatim. Closest match is weight 400 for both (`font-normal` on `font-heading`, or constrain the `Space_Grotesk({ weight: "400" })` import if no section needs other heading weights). Widths are within ~2% of the source, so line-wrapping is unaffected (measured, see Responsive). Same caveat applies to `Software.tsx` / how-it-works which already use `font-light` + `font-heading`.
4. **The command is static**: unit brief's "is it typed out?" answer is **no**; do not build a typewriter or count-up. Only the caret blinks, gated by `data-animation-active` (IntersectionObserver-style, true while the terminal is in view) and `prefers-reduced-motion: no-preference`.
5. **`hover.json` understates the link hover**: text color is unchanged but `text-decoration-color` transitions from 50% alpha to solid over 0.15s. Hover rules are `@media (hover:hover)` only.
6. **Glyph fallbacks are platform-dependent**: `▍` is painted by the OS monospace fallback (Menlo on the capture machine) and `→` by Arial through `"Geist Fallback"`; neither exists in the webfont subsets. Expect small cross-platform differences in the caret bar's width/height; keep the literal characters (do not draw them as SVG/CSS) to stay faithful. The clone's `next/font` Geist/Red Hat Mono use the same latin subset ranges, so the same fallback path applies.
7. **`phone:break-words` on the command span is a no-op** (only `overflow-wrap`); the effective rule at every width is `word-break: break-all`. Port both classes verbatim anyway.
8. **768px is the phone layout** (`tablet:` starts at 800): h2 30px, terminal stacks, tiles 2x2. Layout agent: the stat row wraps to 2 rows only at 390 (3 + 2 items); at 768 it is one row below the command.
9. No conflicts found with `docs/RECON.md` (its section-3 description matches). Unverified: which element the visibility observer targets, and whether the paused caret resets to 0 when scrolled away.

---

# Colors

### Colors — More-tools ("More useful tools for scientists")

Root `main > *:nth-child(5)` (`r0`, `<section>`). Sources: `docs/qa/sections/more-tools/elements.1440.jsonl` (paths below are its `p` values), `dom.html`, `custom-css.css`, `anims.json`, `hover.json`, `svgs/0-3.svg`, `docs/qa/styles.json`, `clone/src/app/globals.css`, plus isolated headless-Chromium probes (Playwright, own context; viewports asserted via `window.innerWidth` = 1440/1024/768/390). Screenshot pixels were sampled with Pillow from a 1440x900 capture to confirm composited values.

**Headline result:** this section is flat and static. It has no gradient, no `background-image`, no `box-shadow`, no `filter`, no `backdrop-filter`, no `mix-blend-mode`, no `text-shadow`, no pseudo-element content, and no element with `opacity != 1` (the caret's blink is the only opacity animation). Verified by walking every descendant's computed style at all four viewports (`eff: []`). **Colors are identical at 1440/1024/768/390** (diffed by `path`; the only per-breakpoint differences are layout, see the layout fragment).

#### Palette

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

#### Backgrounds

Bottom to top (all solid; no gradient, image, noise, mesh, blend):
1. `html` `background-color: rgba(0, 0, 0, 0)` (transparent). `color-scheme: dark` (computed on `html`, see Dark/light section).
2. `body` (`class="min-h-full flex flex-col"`) `background-color: rgb(5, 6, 8)` (`#050608`). This is the only opaque backdrop the section sits on.
3. `main` (`flex w-full flex-1 flex-col overflow-x-clip`) transparent. `r0` `<section>` transparent (`px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`, no `bg-*` class): **do not add a background to the section**, it is the body's `#050608` showing through, on every viewport.
4. Terminal card `r0.0.1`, class `mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]`: `background-color: rgb(15, 15, 15)` (`#0f0f0f`), `background-image: none`. Inner row `r0.0.1.0` has no background.
5. Tools grid: wrapper `r0.0.2` (`mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]`) has **no background** (transparent); inner grid `r0.0.2.0` (`-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4`) none; each tile `r0.0.2.0.N` (`… bg-[var(--de-bg)] …`) `background-color: rgb(5, 6, 8)`, i.e. identical to the page, so the tile fill is visually invisible. It still belongs in the port (it masks the wrapper's clipped edge and matches the source class string).
6. Icon chips `r0.0.2.0.N.0` (`flex h-[50px] w-[50px] items-center justify-center rounded-[8px]`) with **inline style** `background-color:color-mix(in srgb, <accent> 22%, #000)` (values in Palette). These are the only colored fills in the unit. Chip radius 8px.

No `background-image: url()` assets are used; nothing to add to `clone/public/`. `before`/`after` pseudo styles: none on any element in this unit (probed `::before`/`::after` `content` on the section and all descendants: none).

#### Borders, Shadows, Effects

| Element (path) | Border | Notes |
|---|---|---|
| Terminal card `r0.0.1` | `1px solid rgba(255, 255, 255, 0.1)` all four sides (`border border-[color:var(--de-border)]`), radius `6px` | renders `(39,39,39)` over its `#0f0f0f` fill |
| Tools wrapper `r0.0.2` | `1px solid rgba(255, 255, 255, 0.1)` all four sides, radius `6px`, `overflow-hidden` | clips the tiles; no fill of its own, renders `(30,31,33)` |
| Tile `r0.0.2.0.N` (N=0..3) | `border-top: 1px solid rgba(255, 255, 255, 0.1)`, `border-left: 1px solid rgba(255, 255, 255, 0.1)`; right/bottom `0px` (`border-l border-t border-[color:var(--de-border)]`) | Geometry trick: grid is shifted `-ml-px -mt-px`, so the first column's left border and first row's top border fall on/under the wrapper's own border and are clipped by `overflow-hidden`; only the wrapper's border shows at left/top/right/bottom edges, and interior lines are the tiles' left/top borders. Same color everywhere, so at 4-col (>=800px: 3 vertical dividers), 2x2 (<800px: 1 vertical + 1 horizontal divider) all lines are one identical `(30,31,33)` |
| Icon chip | none | |
| Link | none (underline only, see Interactive) | |

Everything else: `box-shadow: none`, `filter: none`, `backdrop-filter: none`, `mix-blend-mode: normal`, `text-shadow: none`, `opacity: 1` (probed on every descendant at 4 viewports). Translucent layers with alpha < 1: only the `rgba(255,255,255,0.1)` borders and the `/0.5` link underline (plus the caret's keyframed opacity, below). Outline: every element reports `outline: <currentColor> none 3px` at rest (no visible ring).

Focus ring (link, keyboard `:focus-visible`, measured in headless Chromium/Linux with `color-scheme: dark`): `outline: rgb(153, 200, 255) auto 1px`, `outline-offset: 1px`. This is the UA default; the site defines no author focus style (rest outline color is `currentColor`, not a ring token). Platform ring color may differ on macOS/Windows `[UNVERIFIED across platforms]`.

#### Interactive state colors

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

#### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie. Four inline `<svg>` (Lucide icons; copy the files verbatim from `docs/qa/sections/more-tools/svgs/`): each is `width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"` with the color set by an inline `style="color:…"` on the `<svg>`; child shapes have no fill/stroke attributes of their own (computed `fill: none`, `stroke = currentColor`, `stroke-width: 1.5px`). No gradients, no opacity, no `<defs>`.

| svg file | Lucide class | inline `style` | computed stroke (`currentColor`) | tile |
|---|---|---|---|---|
| `svgs/0.svg` | `lucide-database` | `color:var(--de-blue)` | `rgb(66, 168, 212)` | `r0.0.2.0.0.0.0` |
| `svgs/1.svg` | `lucide-square-dashed-mouse-pointer` | `color:var(--de-purple)` | `rgb(182, 140, 242)` | `r0.0.2.0.1.0.0` |
| `svgs/2.svg` | `lucide-video` | `color:var(--de-green)` | `rgb(142, 220, 135)` | `r0.0.2.0.2.0.0` |
| `svgs/3.svg` | `lucide-target` | `color:#e0a44b` | `rgb(224, 164, 75)` | `r0.0.2.0.3.0.0` |

Pixel check: sampled stroke pixels in the 1440 screenshot hit exactly the strokes above (e.g. `(66,168,212)` on chip `(15,37,47)`).
In the clone, `lucide-react` icons (`Database`, `SquareDashedMousePointer`, `Video`, `Target`) with `size={20}` `strokeWidth={1.5}` render the same markup; set color via `style={{color: …}}` or `text-bios-blue/purple/green` and `style={{color:'#e0a44b'}}`. Keep the inline `color-mix(...)` chip fills exactly as in the source.

#### CSS Custom Properties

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

#### Dark/light, transparency, blur

- The unit does not depend on `prefers-color-scheme`. Verified: with `colorScheme: 'light'` and `'dark'` emulation, every computed `color`, `background-color`, `border-top-color`, `stroke`, `text-decoration-color` in the section (plus `body`) is byte-identical; the loaded stylesheets contain 0 `@media (prefers-color-scheme …)` rules. The site is permanently dark; `html` computes `color-scheme: dark` in both.
- `backdrop-filter` / blur / `filter`: **none** anywhere in the unit.
- Translucency: only `rgba(255,255,255,0.1)` borders, the `/0.5` link underline (→ 1.0 on hover), and the caret's 1 to 0 opacity blink.

### Flags for merge

1. **`hover.json` is incomplete for the link.** Text color truly doesn't change (`--text-muted` = `--text-secondary` = `#939aa6`), but the underline animates rgba(.5) to opaque over 150 ms `cubic-bezier(0.4,0,0.2,1)`. Components/Animation fragments should record this hover as the unit's only interactive color change.
2. **Clone gaps in shared `globals.css`:** no `--de-bg/--de-panel-bg/--de-fg/--de-fg-secondary/--de-fg-muted/--de-green/--de-blue/--de-purple`, no `text-fg` / `text-fg-secondary` / `text-fg-muted` / `decoration-fg-muted` utilities, no `.bento-caret` rule or `@keyframes bento-caret`, no `html { color-scheme: dark }`. Also missing typography utilities (`text-headline-1`, `text-body-lg`, `text-label-mono`, ...) are for the Typography fragment. Suggested snippet is in CSS Custom Properties. The `legibility-curve` and `software` fragments already flagged the same `text-fg*` gap, so it likely needs one shared fix.
3. **Do not substitute look-alike tokens:** the 4th icon color `#e0a44b` is a literal (not `--color-bios-amber` `#f59e0b`); the divider color is `--de-border` `#ffffff1a` (not `--color-bios-border` `#c9d4e41f`); the terminal fill is `#0f0f0f` = `--color-bios-surface` (note the *source's* `--bios-color-surface` is `#edecec`, unrelated).
4. **Rounding on chip fills:** chip 4 computes to exactly `rgb(49.28, 36.08, 16.5)` and renders `rgb(49, 36, 17)`; keep the `color-mix(...)` string rather than a hex so it matches in any engine.
5. **Focus ring:** source uses the UA default (`auto 1px`, `rgb(153,200,255)` in Chromium/Linux with `color-scheme: dark`). The clone's base layer `* { @apply outline-ring/50 }` recolors every focus ring to `--ring` at 50% (green), and without `color-scheme: dark` the UA ring may be near-black on `#050608`. Decide globally; not a section-level fix. Cross-platform ring color `[UNVERIFIED]`.
6. **`custom-css.css` extraction is truncated** (the `@media (prefers-reduced-motion: no-preference) {` block has no closing brace). I reconstructed it from computed styles: under `reduce` the animation is `none`; under `no-preference` it is the 1.05 s `step-end` infinite blink, paused via `[data-animation-active="false"]`.
7. **Behavior for the Animation/Components agents (answers unit brief item 1 in part):** the terminal is static text, not typed, not looped; the stat row does not count up or fade in; the only motion is the caret blink, gated by an in-view flag that flips `data-animation-active` `false` to `true` (caret entering the viewport bottom edge) and back (scrolled away). Exact IntersectionObserver threshold/rootMargin `[UNVERIFIED]` (only bracketed to "caret at y=900 of 900" true, "caret at 3900" false).
8. Section has **no own background**; if the builder gives `<section>` any `bg-*` it will diverge from neighbors. Everything sits on `body { background: #050608 }`.

---

# Spacing

### Spacing — More-tools

> Section: `main > *:nth-child(5)` ("More useful tools for scientists"). Source data: `docs/qa/sections/more-tools/elements.{1440,1024,768,390}.jsonl`
> (paths `r0…` below are from those files), cross-checked and extended with an isolated Playwright run
> (`scratchpad/more-tools-spacing/measure.mjs` → `measure.json`, `wide.mjs` → `wide.json`) at 1920 / 1500 / 1472 / 1440 / 1024 / 1023 / 900 / 800 / 799 / 768 / 390 / 360.
> The Playwright numbers match the static capture to ≤0.01px wherever the two overlap. All px are **computed values**.
> Site is Tailwind v4 with `--spacing: .25rem` (`docs/qa/styles.json`), so `N` in `p-N`/`mt-N`/`gap-N`/`py-45` = `N × 4px`.
> **Breakpoint reminder (README, verified):** `phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px`, all step-ups.
> **The 768 capture therefore lies in the `phone:` profile, not the `tablet:` profile** (see Flags).

#### Section container

Root `r0` — `<section>` class: `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45`

| viewport | active variants | padding-top/bottom | padding-left/right | computed `padding` (r0) |
|---|---|---|---|---|
| 1440 | `lg:px-4`, `tablet:py-45` | **180px** | **16px** | `180px 16px 180px 16px` |
| 1024 | `lg:px-4`, `tablet:py-45` | **180px** | **16px** | `180px 16px 180px 16px` |
| 768 | `phone:py-16` only | **64px** | **12px** | `64px 12px 64px 12px` |
| 390 | `phone:py-16` only | **64px** | **12px** | `64px 12px 64px 12px` |

Un-captured profiles, measured with Playwright (so the builder gets every step of the variant chain):

| viewport | py | px | class producing it |
|---|---|---|---|
| < 390 (360 measured) | **56px** | 12px | base `py-14`, `px-3` (root height 820.97 @360) |
| 390–799 (799 measured) | 64px | 12px | `phone:py-16` |
| 800–1023 (800, 900, 1023 measured) | **180px** | **32px** | `tablet:py-45`, `tablet:px-8` (only range where `px-8` shows) |
| ≥ 1024 | 180px | 16px | `lg:px-4` overrides `tablet:px-8` (source order: phone < tablet < lg) |

Root has no fixed height: `display:block`, height is content + padding. Measured root heights: **813.875 / 844.828 / 1129.969 / 866.969** at 1440 / 1024 / 768 / 390 (= unit brief 814 / 845 / 1130 / 867 ✓).

**Inner wrapper** `r0.0` — `mx-auto w-full max-w-[1440px]` (`display:block`, no padding, no margin other than auto).
Effective width = `min(1440, viewport − 2×section-px)`:

| viewport | 1920 | 1500 | 1472 | 1440 | 1024 | 1023 | 900 | 800 | 768 | 390 | 360 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| wrapper width | 1440 | 1440 | 1440 | **1408** | **992** | 959 | 836 | 736 | **744** | **366** | 336 |
| wrapper x | 240 | 30 | 16 | 16 | 16 | 32 | 32 | 32 | 12 | 12 | 12 |

The 1440px cap first binds at viewport 1472 (1440 + 2×16); above that the wrapper is centred by `mx-auto` and the section padding stops mattering horizontally. At the 1440 capture the cap does **not** bind (content is 1408).

#### Component spacing

Path / class string are verbatim from `elements.1440.jsonl`; px are computed at the viewport named. "—" = 0 / not set.

| Component (path) | padding | margin | gap (row / col) | class string |
|---|---|---|---|---|
| Section (`r0`) | 1440,1024: `180 16`; 768,390: `64 12` | — | — | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45` |
| Inner wrapper (`r0.0`) | — | auto L/R | — | `mx-auto w-full max-w-[1440px]` |
| Header grid (`r0.0.0`) | — | — | 1440: `20 / 64`; 1024: `20 / 64`; 768,390: `12 / 48` (col-gap inert, single column) | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16` |
| H2 (`r0.0.0.0`) | — | — | — | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` |
| Sub-copy wrapper (`r0.0.0.1`) | — | — | `24 / 24` (**inert**, one child) | `flex flex-col gap-6` |
| Sub-copy `p` (`r0.0.0.1.0`) | — | — | — | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` (max-width computes to 572.832px) |
| Terminal frame (`r0.0.1`) | — (border 1px `rgba(255,255,255,0.1)`, radius 6px) | **`32px 0 0 0`** | — | `mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]` |
| Terminal row (`r0.0.1.0`) | 1440,1024: `16`; 768,390: `12` (all four sides) | — | `8 / 8` (both axes, all viewports) | `flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4` |
| Command `p` (`r0.0.1.0.0`) | — | — | — | `min-w-0 break-words leading-relaxed` (line-height 17.875px = 1.625 × 11) |
| `$` span (`r0.0.1.0.0.0`) | — | — | — | `text-[var(--de-green)]` (8.1px wide incl. letter-spacing 1.54px) |
| literal space between `$` and command | — | — | — | text node, not a class: `$` ends x=41.1, command starts x=49.3 → 8.2px = 1 mono char (6.6 + 1.54 letter-spacing) |
| Command span (`r0.0.1.0.0.1`) | — | — | — | `break-all phone:break-words` |
| Caret (`r0.0.1.0.0.2`) | — | **`0 0 0 4px`** (`ml-1`); `-translate-y-px` (visual shift up 1px, no layout effect) | — | `bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]` (box 8.17 × 17.875, in flow, no whitespace before it: command ends 326.1, caret x=330 = +4) |
| Stats `p` (`r0.0.1.0.1`) | — | — | **`4 / 16`** (`gap-y-1 gap-x-4`; row-gap only visible when it wraps) | `flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]` (line-height 14.3px = 1.3 × 11) |
| Stat item span ×5 (`r0.0.1.0.1.{0-4}`) | — | — | — | (no class). Each is `<span>{num}</span>{" "}label`; the space between number and label is a literal text-node space (8.14px). "100 designs" = 11 mono chars × 8.14 = 89.5px ✓ |
| Tools frame (`r0.0.2`) | — (border 1px, radius 6px, `overflow:hidden`) | **`12px 0 0 0`** | — | `mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]` |
| Tools grid (`r0.0.2.0`) | — | **`-1px 0 0 -1px`** | — (no gap; dividers are cell borders) | `-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4` |
| Tool cell ×4 (`r0.0.2.0.{0-3}`) | 1440,1024: `32`; 768,390: `16` (all sides) | — | — (flex-col) | `flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8` |
| Icon box ×4 (`r0.0.2.0.N.0`) | — | — | — | `flex h-[50px] w-[50px] items-center justify-center rounded-[8px]` + inline `style="background-color:color-mix(in srgb, <color> 22%, #000)"` |
| Icon svg ×4 (`r0.0.2.0.N.0.0`) | — | — | — | `lucide lucide-…` with attrs `width="20" height="20"` (inline `style="color:…"`); centred in the 50px box → 15px each side |
| Text block ×4 (`r0.0.2.0.N.1`) | — | **`mt-auto`** (computed, see below) | — | `mt-auto` |
| Label `p` ×4 (`r0.0.2.0.N.1.0`) | — | — | — | `font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono` (line-height 13.75px = 1.25 × 11) |
| Title `h3` ×4 (`r0.0.2.0.N.1.1`) | — | **`8px 0 0 0`** (`mt-2`) | — | `mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]` (18px / 22.5px = 1.25) |
| Link row (`r0.0.3`) | — | **`16px 0 0 0`** | — | `mt-4 flex justify-end` |
| Outbound link (`r0.0.3.0`) | — (no padding: hit area = text box 145.9 × 23.09) | — | — | `whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary` — `href="https://index.bio.xyz" target="_blank" rel="noopener noreferrer"` |
| Arrow span (`r0.0.3.0.0`) | — | — | — | `aria-hidden="true"`, no class; text `→` 14.7 × 18; preceded by a literal space inside the `<a>` (link width 145.906 = "Open Science Index" + space + arrow) |

**Cell geometry (identical at every viewport, all derived).** Cell content-box inset from the cell's outer edge = 1px (`border-l`/`border-t`) + padding. So the icon box top-left is at cell-x + 1 + pad, cell-y + 1 + pad (1440: cell (16, 337.78) → icon (49, 370.78) ✓ rects; card 2: (367.75, 337.78) → (400.75, 370.78) ✓).
**`mt-auto` is derived**, never hard-code it: `mt-auto = cellHeight − 1 (border-t) − 2×pad − 50 (icon) − textBlockHeight`.
Text block height = 13.75 (label) + 8 (`mt-2`) + h3 = **44.25** with a one-line title, **66.75** with a two-line title (h3 = 22.5 × lines).

| viewport | cell w × h | pad | title lines (card 0 / 1 / 2 / 3) | `mt-auto` (card 0 / 1 / 2 / 3) |
|---|---|---|---|---|
| 1440 | 351.75 × 256 | 32 | 1 / 1 / 1 / 1 | 96.75 / 96.75 / 96.75 / 96.75 |
| 1024 | 247.75 × 256 | 32 | 2 / 1 / 1 / 1 | 74.25 / 96.75 / 96.75 / 96.75 |
| 768 | 371.5 × 371.5 | 16 | 1 / 1 / 1 / 1 | 244.25 (all) |
| 390 | 182.5 × 182.5 | 16 | 2 / 2 / 1 / 1 | 32.75 / 32.75 / 55.25 / 55.25 |

**Divider mechanics (spacing-critical, replicate exactly).** No `gap`, no `divide-*`. Every cell has only `border-l` + `border-t`; the grid is pulled up/left by 1px (`-mt-px -ml-px`) and the frame is `overflow-hidden` with its own 1px border. The first-row top borders and first-column left borders land on/under the frame's border and are clipped by the frame's padding-box, leaving only the inner dividers (col 2–4 left borders; row 2 top borders at <800). Consequences: grid width = frame content width + 1 (1407 in a 1406 content box @1440), frame height = grid height − 1 + 2 = **257** for a 256 grid (**744** @768, **366** @390). Cell widths = `(frameOuterWidth − 1) / cols` → 351.75 @1440, 247.75 @1024, 371.5 @768, 182.5 @390. Visible inset of the icon from the frame's inner edge is 32px (cell border clipped), 33px from the frame's outer edge.

#### Vertical rhythm

Root-relative y (root top = 0) at **1440** (`measure.json`, same as `elements.1440.jsonl`):

1. `0 → 180.00` — section padding-top (`tablet:py-45`, padding).
2. `180.00 → 241.91` — **header grid**, 61.91 tall. h2 (180 → 226.39, 46.39 = 40px × 1.16) and sub-copy `p` (180 → 241.91, 2 lines × 30.96) sit **side by side**, both top-aligned (`items-start`); no vertical gap between them at ≥800.
3. `241.91 → 273.91` — **32.00** gap: `mt-8` on terminal frame (margin).
4. `273.91 → 325.79` — **terminal frame**, 51.88 = 1 + 1 + 49.88 (row: 16 + 17.875 + 16). Command line 290.91–308.79; stats line 292.69–306.99 (vertically centred by `items-center`, 1.79px offset).
5. `325.79 → 337.78` — **12.00** gap: `mt-3` on tools frame (margin).
6. `337.78 → 594.78` — **tools frame**, 257 (256 grid − 1 + 2 borders). Inside: icon 370.78–420.78; `mt-auto` gap 96.75 (420.78 → 517.53); label 517.53–531.28; +8 (`mt-2`); h3 539.28–561.78; padding-bottom 32 → 593.78.
7. `594.78 → 610.78` — **16.00** gap: `mt-4` on link row (margin).
8. `610.78 → 633.87` — link row 23.09 (line-height 1.65 × 14px = 23.1).
9. `633.87 → 813.88` — section padding-bottom 180 (padding).

Check: 180 + 61.91 + 32 + 51.88 + 12 + 257 + 16 + 23.09 + 180 = 813.88 ✓. All inter-block spacing is **margin-top on the following block** (32 / 12 / 16), except the header where the (inert at ≥800) `gap-y` applies. No flex/grid gap is used between the four stacked blocks.

Same stack at the other viewports (only heights change; margins are constant 32 / 12 / 16):

| block | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| padding-top | 180 | 180 | 64 | 64 |
| header grid (h2 → sub) | 61.91 (side by side) | 92.86 (side by side; h2 wraps to 2 lines, sub 3 lines) | 108.70 = 34.80 + **12** + 61.91 (stacked) | 205.41 = 69.59 + **12** + 123.81 (stacked; h2 2 lines, sub 4 lines) |
| → terminal (`mt-8`) | 32 | 32 | 32 | 32 |
| terminal frame | 51.88 | 51.88 | 66.17 (row 64.17 = 24 + 17.875 + 8 + 14.3) | 84.47 (row 82.47 = 24 + 17.875 + 8 + 32.59; stats wrap to 2 lines) |
| → tools (`mt-3`) | 12 | 12 | 12 | 12 |
| tools frame | 257 | 257 | 744 | 366 |
| → link (`mt-4`) | 16 | 16 | 16 | 16 |
| link row | 23.09 | 23.09 | 23.09 | 23.09 |
| padding-bottom | 180 | 180 | 64 | 64 |
| **root height** | **813.88** | **844.83** | **1129.97** | **866.97** |

Header stacking (<800): h2 y 64 → 98.80 (768) then `gap-y-3` = 12 → sub y 110.80 ✓; 390: h2 2 lines 64 → 133.59, +12 → sub 145.59 ✓.

#### Spacing scale detected

Unique layout-spacing values in this unit (px, ascending) with the Tailwind step (`--spacing` = 4px):

```
1px    (border / -ml-px -mt-px offsets)
4px    (1)   ml-1, gap-y-1
8px    (2)   gap-2, mt-2
12px   (3)   px-3, p-3, mt-3, gap-y-3
16px   (4)   px-4, p-4, mt-4, gap-x-4
20px   (5)   tablet:gap-y-5   (inert: header grid is single-row at >=800)
24px   (6)   gap-6            (inert: single child)
32px   (8)   mt-8, p-8, px-8
48px   (12)  gap-x-12         (effective only 800–1023)
56px   (14)  py-14            (<390 only)
64px   (16)  py-16, lg:gap-x-16
180px  (45)  tablet:py-45
```

Non-scale / arbitrary: `50px` icon box, `20px` svg, `256px` (`min-h-64`, step 64), `48ch` (= 572.832px at 18px Geist), radii `6px` / `8px` (not spacing). Fractional spacing-like results that are **derived**, not authored: 8.14px (one mono char + 1.54px letter-spacing), 13.75 / 14.3 / 17.875 / 22.5 / 30.96 line-heights.

#### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Section py | 180 | 180 | 64 | 64 (56 below 390) | `py-14 phone:py-16 tablet:py-45` |
| Section px | 16 | 16 | 12 | 12 (32 only at 800–1023) | `px-3 tablet:px-8 lg:px-4` |
| Wrapper width | 1408 | 992 | 744 | 366 | `w-full max-w-[1440px]` + section px |
| Header grid columns | 672 + 672 | 464 + 464 | 744 (1 col) | 366 (1 col) | `grid-cols-1 tablet:grid-cols-2` |
| Header column-gap | 64 | 64 | 48 (inert) | 48 (inert) | `gap-x-12 lg:gap-x-16` (48 at 800–1023) |
| Header row-gap | 20 (inert) | 20 (inert) | **12 (live)** | **12 (live)** | `gap-y-3 tablet:gap-y-5` |
| Sub-copy `p` width | 572.83 | 464 | 572.83 | 366 | `max-w-[48ch]` vs column width |
| Terminal row direction | row | row | column | column | `flex-col tablet:flex-row` |
| Terminal row padding | 16 | 16 | 12 | 12 | `p-3 tablet:p-4` |
| Terminal row gap | 8 | 8 | 8 (live: cmd → stats) | 8 (live) | `gap-2` |
| Stats layout | 1 line, right-aligned (`justify-between`) | 1 line | 1 line, left | **2 lines** (3 + 2 items), row-gap 4 | `flex-wrap`, column width |
| Tools grid columns | 4 × 351.75 | 4 × 247.75 | 2 × 371.5 | 2 × 182.5 | `grid-cols-2 tablet:grid-cols-4` |
| Tool cell sizing | `aspect-auto`, `min-h 256` → 256 tall | same → 256 | `aspect-square` → 371.5 tall | `aspect-square` → 182.5 tall | `aspect-square min-h-0 tablet:aspect-auto tablet:min-h-64` |
| Tool cell padding | 32 | 32 | 16 | 16 | `p-4 tablet:p-8` |
| Tools frame height | 257 | 257 | 744 | 366 | derived (rows × cell − 1 + 2) |
| Icon box / svg | 50 / 20 | 50 / 20 | 50 / 20 | 50 / 20 | fixed, no variant |
| Terminal → tools → link margins | 32 / 12 / 16 | 32 / 12 / 16 | 32 / 12 / 16 | 32 / 12 / 16 | fixed, no variant |

Additional profiles (Playwright), for completeness:

| viewport | section (py / px) | header grid | terminal row | tools grid |
|---|---|---|---|---|
| 360 | 56 / 12 | 1 col, gap-y 12 | column, pad 12 | 2 × 167.5 squares (`mt-auto` 17.75 / 17.75 / 40.25 / 40.25) |
| 799 | 64 / 12 | 1 col, 12 | column, pad 12 | 2 × 387 squares (`mt-auto` 259.75) — cells are at their tallest here |
| 800 | 180 / 32 | 2 × 344, col-gap 48, row 20 (inert) | **row**, pad 16; command wraps to 2 lines (35.75) and stats wrap to 2 lines (32.59) → row 67.75, frame 69.75 | 4 × 183.75, 256 tall; titles wrap (cards 0, 1, 3 two-line → `mt-auto` 74.25; card 2 one-line 96.75) |
| 900 | 180 / 32 | 2 × 394, col-gap 48 | row, pad 16, no wrap (49.88) | 4 × 208.75, 256 tall |
| 1023 | 180 / 32 | 2 × 455.5, col-gap 48 | row, no wrap | 4 × 239.5, 256 tall |
| ≥1472 | 180 / 16 | 2 × 688, col-gap 64 (wrapper capped at 1440) | row | 4 × ((1440 − 1) / 4 = 359.75), 256 tall |

Terminal row un-wraps once `viewport − 98 ≥ 305.22 + 8 + 438.47` ⇒ viewport ≳ 850 (derived arithmetic; 800 wraps, 900 does not — threshold itself not sampled).

#### Sizes that behave like spacing

**Fixed (hard-code as classes):**
- Icon box: `h-[50px] w-[50px]` → 50 × 50 at every viewport; radius `rounded-[8px]`. Inline `svg` is `width="20" height="20"` → centred with 15px margins (from `items-center justify-center`, not from padding).
- `tablet:min-h-64` = **256px** cell floor (≥800). It is the only reason the desktop cells are 256 tall (content needs just 32+1+50+…+32 ≈ 181.75 with a 2-line title).
- `max-w-[48ch]` on the sub-copy: computes to **572.832px** at 18px Geist. It is font-derived; port the class, do not write `572.8px`. It only binds when the column is wider than that (1440, 768).
- Frame radii `rounded-[6px]` (both frames); borders 1px `var(--de-border)` = `#ffffff1a`.
- Caret: inline-block, content `▍`, box 8.17 × 17.875 (glyph advance + 1.54 letter-spacing), always occupies space; the blink animates **opacity only** (`bento-caret`, 1.05s steps) so it never shifts layout.

**Derived (never hard-code):**
- Cell height <800: `aspect-square` with `min-h-0` — equals cell width (182.5 @390, 371.5 @768, 387 @799). `min-h-0` stops content from stretching the square. (Below ~320px the 50px icon + text block would overflow the square; not observed at ≥360.)
- Cell height ≥800: `max(256, content)`; grid rows auto-size.
- Cell width: `(frameOuterWidth − 1) / columns`.
- `mt-auto` gap in each cell (formula above) — differs card-to-card when one title wraps (1024, 390, 800).
- Tools frame height: derived from rows (257 / 744 / 366).
- Header grid height: `max(h2, sub)` side by side ≥800; `h2 + 12 + sub` stacked.
- Terminal frame height: row content + padding + 2 border (row height = 2×pad + max(cmd, stats) when row, 2×pad + cmd + 8 + stats when column).
- Command / stats widths are text-driven (305.22 / 438.47 @≥800; command `p` is full-width block when stacked).
- Section root height: sum of blocks + padding (no `min-height`, no `h-*`).
- Link hit area: no padding, no inset hit-box — the `<a>` is exactly its text box (145.906 × 23.094); the underline sits 4px below baseline (`underline-offset-4`).
- Interactivity: only the link is interactive (`hover.json`: computed-style change is colour/decoration only, no layout change). Tool cells and terminal are static `div`s; no hover spacing.

#### Tailwind mapping

| px | class(es) used in this unit |
|---|---|
| 1 | `border`, `border-l`, `border-t`, `-ml-px`, `-mt-px` |
| 4 | `ml-1`, `gap-y-1` |
| 8 | `gap-2`, `mt-2` |
| 12 | `px-3`, `p-3`, `mt-3`, `gap-y-3` |
| 16 | `px-4` (`lg:`), `p-4`, `tablet:p-4`, `mt-4`, `gap-x-4` |
| 20 | `tablet:gap-y-5` (inert) |
| 24 | `gap-6` (inert) |
| 32 | `mt-8`, `tablet:p-8`, `tablet:px-8` |
| 48 | `gap-x-12` |
| 56 | `py-14` |
| 64 | `phone:py-16`, `lg:gap-x-16` |
| 180 | `tablet:py-45` (Tailwind v4 dynamic step: 45 × 4) |
| 256 | `tablet:min-h-64` |
| 50 | `h-[50px] w-[50px]` |
| 572.832 | `max-w-[48ch]` |
| 1440 | `max-w-[1440px]` |

Consolidated, copy-ready spacing classes per element (all are verbatim source classes — the clone defines the same `phone:`/`tablet:`/`lg:` variants):

```
section      px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45
wrapper      mx-auto w-full max-w-[1440px]
header grid  grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16
sub wrapper  flex flex-col gap-6
sub p        max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary
term frame   mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]
term row     flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4
cmd p        min-w-0 break-words leading-relaxed
caret        bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]
stats p      flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]
tools frame  mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]
tools grid   -ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4
tool cell    flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8
icon box     flex h-[50px] w-[50px] items-center justify-center rounded-[8px]
text block   mt-auto
label        font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono
title        mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]
link row     mt-4 flex justify-end
link         whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary
```

Assets needed: none for spacing (icons are inline lucide SVGs, `docs/qa/sections/more-tools/svgs/0.svg`–`3.svg`: database, square-dashed-mouse-pointer, video, target).

### Flags for merge

1. **768 is NOT a `tablet:` viewport.** `tablet:` starts at 800 (README, verified here: 799 and 768 render identically, 800 flips). At 768 this unit shows the *phone* profile: single-column header (gap-y 12), stacked terminal row (pad 12), 2×2 grid of **371.5px squares** with pad 16, root height 1129.97. Any layout/RECON assumption that 768 is a "tablet 4-col" layout is wrong; the 4-col layout starts at 800 (and at 800–~849 the terminal row still wraps its command and stats).
2. **Inert classes.** `tablet:gap-y-5` (header is a single row ≥800), `gap-x-12` at <800 (single column), and `flex flex-col gap-6` on the sub-copy wrapper (one child) never produce visible spacing. Port them verbatim anyway; do not "fix" them. `gap-x-12` (48px) is live only at 800–1023.
3. **Frame/divider trick** (`overflow-hidden` frame + grid `-ml-px -mt-px` + cells with only `border-l border-t`) is load-bearing for pixel accuracy (257 / 744 / 366 frame heights, 351.75 / 247.75 / 371.5 / 182.5 cell widths). Components/Layout must not replace it with `gap` + `divide-*`.
4. **`mt-auto` is derived** and varies per card when a title wraps (1024, 800, 390); don't hard-code. Likewise `aspect-square` (<800) and `min-h-64` (≥800) define card height.
5. **Layout stability confirmed** (1440, sampled every 250ms for 6s after scrolling the section into view, plus the load-time capture): command text, stats text, terminal height (51.88) and root height (813.88) never change — no typing effect and no count-up, so no layout shift; only the caret's `opacity` toggles (0/1) and `data-animation-active` flips `false → true` once the section is in view (the paused/running rule is in `custom-css.css`). Typography/Components agents own the wording of that behaviour; spacing needs nothing dynamic.
6. Whitespace facts the builder needs for pixel parity: one literal space between `$` and the command (8.14px); **no** space between the command and the caret (only `ml-1`); one literal space between each stat number and its label; one literal space before the `→` in the link.
7. `letter-spacing` on `text-label-mono` computes to **1.54px** (0.14em × 11px) — it contributes to every mono width above (Typography should confirm the token; spacing numbers assume it).
8. The 800–1023 profile was **not** in the extracted JSONL; its values above come from my Playwright run (`measure.json`). The ~850 wrap threshold for the terminal row is derived arithmetic, not sampled. Section root heights other than the four captured (e.g. 893.66 @800, 820.97 @360, 1160.97 @799) are also from that run.
9. RECON.md row 3 lists this section at 3478–4322 (844 tall) — consistent with the 1024 root height (844.83); the 1440 root is 813.88 (unit brief: 3610–4424).

---

# Components, Content & Behavior

### Components — More-tools

> Unit `more-tools` = `main > *:nth-child(5)` of https://ai.bio.xyz/, heading "More useful tools for scientists".
> Page y 3610–4424 @1440 (root heights 814 / 845 / 1130 / 867 at 1440 / 1024 / 768 / 390).
> Sources: `docs/qa/sections/more-tools/{dom.html,elements.*.jsonl,svgs/,anims.json,hover.json,custom-css.css,content.txt,shot-*.png}`,
> the site's compiled CSS/JS chunks (fetched read-only, used to confirm behaviour — no minified code is pasted here), the raw SSR HTML
> (`curl https://ai.bio.xyz/`), and isolated Playwright runs (own headless Chromium, `innerWidth` asserted = 1440 before trusting numbers).
>
> **Headline finding: this unit is almost entirely static. There is exactly ONE dynamic thing — the blinking `▍` caret — and it is a
> pure-CSS blink whose play-state is toggled by a tiny client component. The command is NOT typed out, the stats do NOT count up, nothing
> fades in on scroll, and nothing is clickable except the single outbound link.** The section is a Server Component with one client leaf.

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| `MoreToolsSection` | Layout wrapper: `<section>` + `max-w-[1440px]` container | Plain element (Server Component) | none (content is static) | No |
| `SectionHeader` (`h2` + intro `p`) | Text block, 2-col grid ≥800px | Plain elements, inline in `MoreToolsSection` | `title: string`, `intro: string` | No |
| `TerminalCard` | Static "terminal" strip: prompt line + stat row | Plain `<div>` (NOT a shadcn Card — bespoke border/bg via `--de-*` vars) | `command: string`, `stats: Stat[]` | No (contains one client leaf, below) |
| `CommandCaret` | Blinking `▍` glyph; toggles `data-animation-active` from viewport visibility | Custom, ~15 lines: `useRef` + `useAnimationActivity` hook + CSS class `bento-caret` | none | **Yes — the only client component in the unit** |
| `StatRow` (5 stats) | Repeated inline list: bright number + muted label | One component mapped over a data array (plain `<p>` of `<span>`s) | `stats: { value: string; label: string }[]` | No |
| `ToolGrid` | 2×2 → 1×4 bordered grid | Plain `<div>` grid (Server Component) | `tools: Tool[]` | No |
| `ToolTile` ×4 | Static tile: icon chip top, eyebrow + title bottom. **Not** a link/button, no handlers, no hover | Plain `<div>` (repeated, data-driven) | `eyebrow: string`, `title: string`, `icon: LucideIcon`, `color: string` (CSS colour incl. `var(--de-blue)`) | No |
| `IconChip` | 50×50 rounded chip, tinted bg + 20px stroked icon | Plain `<div>` + `lucide-react` icon inside `ToolTile` (or a private sub-component) | `color: string`, `icon` | No |
| `OutboundLink` ("Open Science Index →") | Underlined text link, external, new tab | Plain `<a>` (NOT Next `<Link>`, NOT shadcn `Button` — it is not button-styled; external URL) | `href`, `label` | No |

Data arrays (verbatim, in DOM order):

```ts
const STATS = [
  { value: "100", label: "designs" },
  { value: "3",   label: "engines" },
  { value: "6",   label: "filters" },
  { value: "~35", label: "min" },
  { value: "$8",  label: "compute" },
];
const TOOLS = [
  { eyebrow: "Retrieve", title: "Bioinformatic Databases", icon: "Database",                 color: "var(--de-blue)"   },
  { eyebrow: "Segment",  title: "Segment Anything",        icon: "SquareDashedMousePointer", color: "var(--de-purple)" },
  { eyebrow: "Track",    title: "Track Video",             icon: "Video",                    color: "var(--de-green)"  },
  { eyebrow: "Analyze",  title: "Target Analysis",         icon: "Target",                   color: "#e0a44b"          }, // literal hex, NOT a var (--de-amber is undefined on the site)
];
```

#### shadcn / Radix detection

None. `dom.html` contains no `data-radix-*`, no `data-state`, no `cmdk-*`/`vaul-*`, no `role=`, no `tabindex`, no `aria-*` other than
`aria-hidden="true"` (4 icon SVGs + the `→` span). The only `data-*` attribute in the unit is `data-animation-active` on the caret.
The source did not use a primitive → the clone must not either: **plain elements only** (no `Card`, `Button`, `Tooltip`, `Tabs`).
The four tiles are `<div>`s, so there is no `Link`/`Button` to style. `lucide-react` (already `^1.48.0` in `clone/package.json`) is the icon source (see Assets).

#### DOM structure (verbatim)

`dom.html` verbatim, svgs collapsed to a marker (full paths in `svgs/N.svg`). Class strings are authoritative Tailwind v4 and port over 1:1
(`tablet:` = min-width 800px, `lg:` = 1024px, `phone:` = min-width 390px — see Flags):

```html
<section class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-45">              <!-- no id, no aria-label, no aria-labelledby -->
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
      <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">More useful tools for scientists</h2>
      <div class="flex flex-col gap-6">
        <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis.</p>
      </div>
    </div>

    <!-- TERMINAL CARD -->
    <div class="mt-8 rounded-[6px] border border-[color:var(--de-border)] bg-[var(--de-panel-bg)]">
      <div class="flex flex-col gap-2 p-3 font-mono text-label-mono text-[var(--de-fg-secondary)] tablet:flex-row tablet:items-center tablet:justify-between tablet:p-4">
        <p class="min-w-0 break-words leading-relaxed">
          <span class="text-[var(--de-green)]">$</span> <span class="break-all phone:break-words">bios design --target GLP1R --n 100</span>
          <span data-animation-active="false" class="bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]">▍</span>
        </p>
        <p class="flex flex-wrap gap-x-4 gap-y-1 text-label-mono uppercase text-[var(--de-fg-muted)]">
          <span><span class="text-[var(--de-fg)]">100</span> <!-- -->designs</span>
          <span><span class="text-[var(--de-fg)]">3</span> <!-- -->engines</span>
          <span><span class="text-[var(--de-fg)]">6</span> <!-- -->filters</span>
          <span><span class="text-[var(--de-fg)]">~35</span> <!-- -->min</span>
          <span><span class="text-[var(--de-fg)]">$8</span> <!-- -->compute</span>
        </p>
      </div>
    </div>

    <!-- TOOL GRID: outer box gives the rounded border + clips; inner grid is pulled -1px so tile border-l/border-t become inner dividers only -->
    <div class="mt-3 overflow-hidden rounded-[6px] border border-[color:var(--de-border)]">
      <div class="-ml-px -mt-px grid grid-cols-2 tablet:grid-cols-4">
        <!-- tile (x4, identical structure; only eyebrow/title/icon/colour differ) -->
        <div class="flex aspect-square min-h-0 flex-col border-l border-t border-[color:var(--de-border)] bg-[var(--de-bg)] p-4 tablet:aspect-auto tablet:min-h-64 tablet:p-8">
          <div class="flex h-[50px] w-[50px] items-center justify-center rounded-[8px]" style="background-color:color-mix(in srgb, var(--de-blue) 22%, #000)">
            <svg …lucide-database… style="color:var(--de-blue)" aria-hidden="true">…</svg>   <!-- svgs/0.svg -->
          </div>
          <div class="mt-auto">
            <p class="font-mono text-label-mono leading-tight uppercase text-[var(--de-fg-muted)] tablet:text-label-mono">Retrieve</p>
            <h3 class="mt-2 text-headline-3 font-medium leading-tight text-[var(--de-fg)] [overflow-wrap:anywhere]">Bioinformatic Databases</h3>
          </div>
        </div>
        <!-- tile 2: icon svgs/1.svg lucide-square-dashed-mouse-pointer, chip bg color-mix(in srgb, var(--de-purple) 22%, #000), style="color:var(--de-purple)"; p "Segment"; h3 "Segment Anything" -->
        <!-- tile 3: icon svgs/2.svg lucide-video,                       chip bg color-mix(in srgb, var(--de-green)  22%, #000), style="color:var(--de-green)";  p "Track";   h3 "Track Video" -->
        <!-- tile 4: icon svgs/3.svg lucide-target,                      chip bg color-mix(in srgb, #e0a44b          22%, #000), style="color:#e0a44b";           p "Analyze"; h3 "Target Analysis" -->
      </div>
    </div>

    <div class="mt-4 flex justify-end">
      <a href="https://index.bio.xyz" target="_blank" rel="noopener noreferrer" class="whitespace-nowrap text-body text-fg-muted underline decoration-fg-muted/50 underline-offset-4 transition-colors hover:text-fg-secondary hover:decoration-fg-secondary">Open Science Index <span aria-hidden="true">→</span></a>
    </div>
  </div>
</section>
```

Structure notes a builder can't get from the class strings alone:
- **Whitespace is significant.** `<span>$</span>` and the command span are separated by ONE literal space text node (`</span> <span`); the caret span follows the command span with NO space (its gap is `ml-1` = 4px). In each stat, `<span>NUMBER</span>`+ space + label are three text nodes (`{value} {label}` in JSX; React inserts `<!-- -->`). Keep the space or the stat gaps change.
- **DOM text case ≠ rendered case.** Stat labels are lowercase in the DOM (`designs`) and tile eyebrows are Capitalised (`Retrieve`); both render UPPERCASE via `uppercase`. `content.txt` (innerText) therefore shows `100 DESIGNS`, `RETRIEVE`. Author the DOM lowercase/Capitalised exactly as above so copy/paste and screen-readers match the source.
- Heading outline: one `h2`, four `h3` (tile titles). Each tile's eyebrow `<p>` precedes its `h3` in DOM order.
- Focusable order: **one tab stop** in the whole unit — the `<a>` (measured: Tab from the `h2` lands on `A https://index.bio.xyz`, `:focus-visible` true; the next Tab leaves the section to `https://ai.bio.xyz/blog/introducing-bios`). Tiles, terminal and caret are not focusable. No `tabindex` anywhere.
- The terminal `<p>` is plain text: no `role="img"`, no `aria-label`, no `aria-live`, no `<code>`/`<pre>`; caret is a plain `<span>` with no `aria-hidden` (screen readers read "▍" — replicate as-is for parity, or add `aria-hidden` as an accepted a11y improvement; visual/behavioural parity is unaffected).
- Link: `href="https://index.bio.xyz"` (verbatim; note **no trailing slash, no path**), `target="_blank"`, `rel="noopener noreferrer"`. It is an **external domain**, so the build-time "map missing routes to `https://ai.bio.xyz/…`" rule does not apply — keep the URL as-is. The trailing `→` is `<span aria-hidden="true">→</span>` inside the link (it is underlined with the text; it does not move on hover).

Measured rects (page-relative to the section top; from `elements.*.jsonl`) for orientation — layout dimension owns the class-level detail:

| Element (path) | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| root `r0` h | 813.9 | 844.8 | 1130.0 | 867.0 |
| header grid `r0.0.0` cols | 672 + 672, gap-x 64 | 464 + 464, gap-x 64 | 1 col 744 | 1 col 366 |
| `h2` `r0.0.0.0` h | 46.4 (1 line) | 92.8 (2 lines) | 34.8 (30px type, 1 line) | 69.6 (30px type, 2 lines) |
| terminal card `r0.0.1` h | 51.9 | 51.9 | 66.2 | 84.5 |
| stat row `r0.0.1.0.1` | right-aligned, 1 line (h 14.3) | right-aligned, 1 line | below command, 1 line | below command, **wraps to 2 lines** (h 32.6: 3 stats / 2 stats) |
| tool grid `r0.0.2.0` | 4 cols × 351.75, tile h 256 | 4 cols × 247.75, tile h 256 | 2 cols × 371.5, tile 371.5² | 2 cols × 182.5, tile 182.5² |
| tile padding | 32 | 32 | 16 | 16 |
| `h3` title lines | 1 each | tile 1 wraps to 2 (h 45); others 1 | 1 each | tiles 1 & 2 wrap to 2 (h 45) |
| link `r0.0.3.0` | x 1278.1, w 145.9 (right edge = container edge) | x 862.1 | x 610.1 | x 232.1 |

Reflow summary (why the heights are what they are): ≥800px (`tablet:`) the header becomes 2 columns, the terminal card becomes a single row (command left, stats right, `tablet:p-4`), and the tile grid becomes 4 columns of `tablet:aspect-auto tablet:min-h-64 tablet:p-8` (256px-tall) tiles. Below 800px (this includes the 768 capture — it is **not** on the tablet layout) the header stacks, the card stacks (`flex-col gap-2 p-3`), and tiles become a 2×2 grid of `aspect-square p-4` squares, which is why 768px is the tallest state (2 × 371.5px rows). Section padding: `py-45`(180) at ≥800, `phone:py-16`(64) below; `px-3`(12) → `tablet:px-8`(32) → `lg:px-4`(16) (so 1024 and 1440 both get 16, 768/390 get 12).

#### Interaction states — measured, not assumed

Every state below was exercised in isolated Chromium runs (scroll in/out, hover, `Tab`, `prefers-reduced-motion: reduce`, simulated tab-hidden).

**1. `.bento-caret` (`▍`, path `r0.0.1.0.0.2`) — the only animated element**

| State | Trigger | DOM / style | Detail |
|---|---|---|---|
| Inactive ("paused") | SSR + initial hydration; caret fully outside the viewport; tab hidden; reduced-motion | `data-animation-active="false"`; CSS `animation-play-state: paused` | Renders as **visible** `▍` (opacity 1) if paused at phase 0 (SSR, initial, reduced-motion). If paused mid-cycle it freezes at whatever phase it had (currentTime is preserved: measured 5633 ms frozen 5633 ms → resumed from 5633). |
| Active (blinking) | Caret span intersects the viewport (IntersectionObserver `threshold: 0`, `rootMargin: 0px`, observing the caret span itself — 8×18px) AND `document.hidden === false` AND not reduced-motion | `data-animation-active="true"`; `animation: 1.05s step-end 0s infinite normal none running bento-caret` | Hard on/off blink, **no fade**: opacity 1 for 0–525 ms, 0 for 525–1050 ms, repeating. Measured flips at animation-time 533 / 16 ms (rAF-quantised) every ~525 ms. |
| Reduced-motion | `prefers-reduced-motion: reduce` | `data-animation-active="false"`, computed `animation-name: none`, 0 animations, opacity `1` | The `animation` rule only exists inside `@media (prefers-reduced-motion: no-preference)`, so the caret is a **static visible block**. Verified. |

Activation boundaries (1440×900, caret page-y 3899.8–3917.7, sweep in 2px steps then 10/40px): flips to `true` when `scrollY ≥ caretTop − 900` (i.e. the instant the caret's top edge touches the viewport bottom; at −2px it is still `false`); flips to `false` when `scrollY ≥ caretBottom` (last pixel leaves the top; at −2px still `true`). No debounce; the attribute flips within one IO callback (≤ ~100 ms in test). Scrolling away and back resumes the same phase. Hidden-tab path verified by dispatching `visibilitychange` with `document.hidden=true` → `false`, then back → `true`.

Page-load timing: with the section already on-screen at load (1440×4700 viewport, sampled every 250 ms for 24 s) the text `$ bios design --target GLP1R --n 100▍` is present at first paint (55 ms) and **never changes**; the only DOM mutation in 24 s is `data-animation-active` flipping `false→true` once, at hydration (~1.47 s). Starting off-screen: identical text at all times; same single attribute mutation when scrolled into view. **There is no typing, erasing, retyping, count-up, fade or reveal**; `section.getAnimations({subtree:true})` returns exactly 1 animation (the caret) at all times.

**2. "Open Science Index →" link (`r0.0.3.0`)**

| State | Trigger | Style | Timing |
|---|---|---|---|
| Rest | — | `color: rgb(147,154,166)` (#939aa6); `text-decoration: underline`, `text-decoration-color: oklab(0.684402 -0.00289336 -0.0191464 / 0.5)` = #939aa6 at **50% alpha**; `text-underline-offset: 4px`; `cursor: pointer` | — |
| Hover | pointer over the link (incl. the arrow) | **Text colour does NOT change** (`hover:text-fg-secondary` resolves to the same #939aa6 as `text-fg-muted` — measured identical at t=0…300ms). What changes: underline colour goes 50%→**100% alpha** `rgb(147,154,166)` (`hover:decoration-fg-secondary`). Arrow does **not** translate (`transform: none`, x stays 1409.33). | `transition-colors`: **150 ms**, `cubic-bezier(0.4, 0, 0.2, 1)` (transition-property includes `text-decoration-color`); measured alpha 0.50 → 0.52 (10 ms) → 0.92 (100 ms) → 1.0 (≥150 ms). Reverses at the same duration on leave. |
| Focus-visible | keyboard `Tab` | **No custom focus style**: the browser default ring — computed `outline: rgb(153, 200, 255) auto 1px`, `outline-offset: 1px`, `box-shadow: none`. The colour is Chromium's dark-scheme default ring because the site sets `color-scheme: dark` on `:root` (found in its compiled CSS). | instant |
| Active / visited | click / after visit | No `active:`/`visited:` utilities in the class string; nothing found in compiled CSS for this class combination. Opens in a new tab (`target="_blank"`). | — |

`hover.json` reports "NO visible computed-style change" for this link — that is because it diffed `color` only and both hover/rest colours are the same value; the underline-alpha change above is real and is the entire hover effect.

**3. Tiles, terminal card, stat row, heading, intro**: **static**. Hover measured on `.aspect-square` tile #1 after 500 ms: `background-color`, `border-color`, `transform`, `box-shadow`, `cursor` (`auto`), chip bg, icon transform and `h3` colour are all identical to rest. Terminal card: `cursor: auto`, `user-select: auto` (text is selectable). No click, keyboard or scroll behaviour on any of them. The `transition: all` computed on them is just Tailwind's preflight default with no property ever changing — **do not add hover styles**.

Autoplay/loop: the caret blink is the only loop (infinite). Nothing is mirrored elsewhere on the page. Nothing pauses on user interaction (only viewport / tab-visibility / reduced-motion gate it).

#### Animation / canvas / Lottie / SVG-motion analysis

There is no canvas, Lottie, SMIL, rAF loop, scroll-scrubbed or Framer-Motion animation in this unit. `anims.json` (Web Animations at load) lists exactly one `CSSAnimation`. The keyframes are:

```css
/* source: docs/qa/sections/more-tools/custom-css.css (port verbatim into clone globals.css) */
@media (prefers-reduced-motion: no-preference) {
  .bento-caret { animation: 1.05s step-end 0s infinite normal none running bento-caret; }
}
.bento-caret[data-animation-active="false"] { animation-play-state: paused; }
@keyframes bento-caret { 50% { opacity: 0; } }   /* implicit 0% / 100% = opacity 1 (element's base value) */
```

Measured: `getComputedTiming()` → `duration 1050`, `delay 0`, `iterations Infinity`, `direction normal`, `easing linear` at the effect level, keyframe `easing: steps(1)` per interval (that is what `step-end` becomes) → hard flip at 50%; keyframes read back as offsets 0 / 0.5 / 1 with opacity 1 / 0 / 1. The "▍" glyph is `U+258D LEFT THREE EIGHTHS BLOCK`.

How the clone reproduces it (the source's mechanism, ported):

```
useAnimationActivity(ref):            // generic hook — the source uses it in hero, pipeline, footer etc. too
  inView      = false                 // initial state (so SSR/first render => "false")
  IntersectionObserver(el, { threshold: 0 /* "some" */, rootMargin: "0px" })
     entry.isIntersecting -> inView = true ; else -> inView = false      // not `once`; re-toggles every time
  pageVisible = !document.hidden ; on "visibilitychange" => pageVisible = !document.hidden
  reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches (hydration-safe: false on server/first client render)
  return { inView, pageVisible, reducedMotion, active: inView && pageVisible && !reducedMotion }

CommandCaret():
  ref = useRef<HTMLSpanElement>()
  active = useAnimationActivity(ref).active
  return <span ref={ref} data-animation-active={active} className="bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]">▍</span>
     // React renders the boolean as the string "true"/"false"; CSS keys off the literal string "false"
```

- Observed element = the caret span itself (default options, no `amount`, no `margin`). Do not observe the section.
- Off-screen behaviour: paused (via CSS `animation-play-state`), preserving phase. On resize: nothing to recompute. DPR: irrelevant (text glyph).
- Glyph rendering detail (Chromium/macOS, CDP `getPlatformFontsForNode`): `▍` is **not** in Red Hat Mono, so it falls back to **Menlo** (`Menlo-Regular`); the glyph box is 8.17 × 14 px at (x 330.05, y 300.80) inside a 8.17 × 17.875 inline-block (`-translate-y-px` lifts it 1px). Keep the literal character (do not substitute a CSS-drawn block) so per-OS fallback matches the source. The `→` in the link falls back to **Arial** (Geist lacks the arrow), 14.67 × 18 px box.
- **Screenshot artefact — do not chase it:** the extraction screenshots show the caret at 1024/768/390 but not at 1440. They were captured with the animation *paused* (`anims.json` `playState: "paused"`), and at 1440 it happened to be frozen in the hidden half of the cycle. At rest the caret is visible (opacity 1). Diff the clone against a caret-visible frame.

#### Content (verbatim)

DOM order. (Nothing is hidden/collapsed; there are no alternate states or tooltips; no `alt`, no `title`, no `aria-label`s in this unit.)

1. `h2`: `More useful tools for scientists`
2. `p` (intro): `Run the whole pipeline from a single command, or call any tool inline: public databases, image segmentation, target analysis.`
3. Terminal line (`p`): `$` + space + `bios design --target GLP1R --n 100` + `▍`  → innerText `$ bios design --target GLP1R --n 100▍`
   - `$` green (`--de-green`), command in the parent colour (`--de-fg-secondary`), caret `--de-fg`.
4. Stat row (`p`, DOM text → rendered): `100 designs` → `100 DESIGNS` · `3 engines` → `3 ENGINES` · `6 filters` → `6 FILTERS` · `~35 min` → `~35 MIN` · `$8 compute` → `$8 COMPUTE`
5. Tiles (eyebrow `p` DOM text → rendered / `h3` text):
   1. `Retrieve` → `RETRIEVE` / `Bioinformatic Databases`
   2. `Segment` → `SEGMENT` / `Segment Anything`
   3. `Track` → `TRACK` / `Track Video`
   4. `Analyze` → `ANALYZE` / `Target Analysis`
6. Link text: `Open Science Index` + space + `→` (`aria-hidden`), `href="https://index.bio.xyz"`, `target="_blank"`, `rel="noopener noreferrer"`.

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `docs/qa/sections/more-tools/svgs/0.svg` — Lucide `database` (`ellipse` + 2 `path`) | Tile 1 icon, `style="color:var(--de-blue)"` | Not in `icons.tsx` (that file deliberately omits the Lucide icons) → use `Database` from `lucide-react` (`^1.48.0`, installed; paths verified identical to the svg) | 20×20 in a 50×50 chip | n/a |
| `svgs/1.svg` — Lucide `square-dashed-mouse-pointer` (9 paths) | Tile 2, `color:var(--de-purple)` | `SquareDashedMousePointer` from `lucide-react` (verified identical paths) | 20×20 | n/a |
| `svgs/2.svg` — Lucide `video` (`path` + `rect rx=2`) | Tile 3, `color:var(--de-green)` | `Video` from `lucide-react` (verified) | 20×20 | n/a |
| `svgs/3.svg` — Lucide `target` (3 `circle`) | Tile 4, `color:#e0a44b` | `Target` from `lucide-react` (verified) | 20×20 | n/a |

**Icon attribute gotcha:** the source renders all four with `width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`. Lucide's default `stroke-width` is **2**, so the clone must pass `strokeWidth={1.5}` (and `size={20}`, `aria-hidden`) or the icons render visibly heavier. Colour is set via inline `style={{ color: … }}` on the svg (stroke = `currentColor`).

Chip background (inline style, verbatim): `background-color:color-mix(in srgb, <colour> 22%, #000)` with `<colour>` = `var(--de-blue)` / `var(--de-purple)` / `var(--de-green)` / `#e0a44b`; radius `rounded-[8px]`, size `h-[50px] w-[50px]`, `flex items-center justify-center`. Computed chip #1: `color(srgb 0.0569412 0.144941 0.182902)`.

No raster/video/canvas/Lottie/font assets specific to this unit. Nothing to download. Fonts used: Red Hat Mono (`font-mono`, terminal + eyebrows + stats), TWK Everett (`h2`, `h3` → `font-heading` stand-in), Geist (intro, link). Measured `--de-*` values on this section (for reference; colours agent owns them): `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-blue #42a8d4`, `--de-purple #b68cf2`, `--de-bg #050608`, `--de-panel-bg #0f0f0f`, `--de-border #ffffff1a`; `--de-amber` is **undefined** (hence the literal `#e0a44b`).

#### Suggested file/component breakdown

```
clone/src/components/sections/more-tools/
  index.tsx          // <MoreToolsSection/> — Server Component; header + <TerminalCard/> + <ToolGrid/> + <OutboundLink/>
  content.ts         // STATS, TOOLS (icon component refs + colours), copy strings, link href — plain data
  terminal-card.tsx  // Server Component; renders prompt line + <CommandCaret/> + stat row
  command-caret.tsx  // "use client" — the ONLY client boundary (useRef + useAnimationActivity, renders the span)
  tool-grid.tsx      // Server Component; maps TOOLS -> tiles (tile + icon chip can be one small local component)
clone/src/hooks/use-animation-activity.ts   // "use client" generic hook (shared: hero, pipeline, footer units use the same pattern) — coordinate with other units; create once
clone/src/app/globals.css                   // add the .bento-caret rules + @keyframes bento-caret (verbatim above)
```

Client boundary: exactly at `<CommandCaret/>`. Everything else (including `TerminalCard`, which merely *imports* the client leaf) stays a Server Component — matching the source, whose SSR HTML already contains the full command, stats, tiles and link, with the caret emitted as `data-animation-active="false"`. If `use-animation-activity` is not shared by then, inline a 20-line local copy in `command-caret.tsx`; it must not observe anything except the caret span.

### Flags for merge

1. **`phone:` definition conflict.** `docs/qa/sections/README.md` says `phone:` = `max-width: 799px`; the source's compiled CSS has `.phone\:*` inside `@media (min-width: 390px)` (e.g. `.phone\:py-16`, `.phone\:break-words`), which matches the clone's `globals.css` comment (min-width:390px). No effect on this unit's four viewports (all classes resolve identically), but layout/spacing agents should not describe `phone:` as "below 800".
2. **Missing tokens/utilities in `clone/src/app/globals.css`** that this unit's verbatim class strings need: CSS vars `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-bg`, `--de-panel-bg` (only `--de-border`, `--de-panel-hover`, etc. exist today; software's `content.ts` explicitly avoided adding them globally), and utilities `text-label-mono` (11px / lh 1.3 / ls .14em), `text-headline-1` (1.875rem, lh 1.1, ls −.02em) + `tablet:text-headline-1-lg`, `text-headline-3` (18px, lh 1.35), `text-body` (14px, lh 1.65), `text-body-lg` (18px, lh 1.65), `text-fg` (#c9d4e4), `text-fg-secondary` (#939aa6), `text-fg-muted` (#939aa6), `decoration-fg-muted/50`, `hover:decoration-fg-secondary`. Typography/Colors fragments should own the exact values; the builder must add them (or scope them to this section) before class strings port 1:1. Note `text-fg-muted` and `text-fg-secondary` resolve to the SAME colour, so the link's `hover:text-fg-secondary` is a visual no-op.
3. **Add `color-scheme: dark` to the clone's `:root`** (source has it; `clone/src` has none). Without it the link's default keyboard-focus ring renders in the light-scheme colour instead of the source's `rgb(153,200,255) auto 1px`, and native form/scrollbar chrome differs.
4. **Extraction screenshot caret inconsistency** (visible at 1024/768/390, absent at 1440) is a paused-animation artefact, not a design difference; caret is visible at rest. See Animation section.
5. **Contradicts the unit brief's guess** that the command might be typed out / the stat row animated: verified static (see Interaction states). Also the four tiles are not interactive (no hover) and the link's hover is an underline-alpha change, not an arrow shift.
6. **Font fallbacks are OS-dependent** and load-bearing for the caret/arrow metrics: `▍` (Menlo on macOS, absent from Red Hat Mono) and `→` (Arial, absent from Geist). Other OSes will fall back differently in both source and clone; not a bug. Unverified: exact fallback face on Windows/Linux.
7. Icon stroke width is 1.5, not Lucide's default 2 (see Assets) — easy to miss, visibly different weight.
8. Not verified: `:active` pressed state of the link (no CSS rule found; not clicked to avoid navigating), and the 390/768 caret activation boundaries (logic is viewport-independent per the hook code; measured only at 1440×900).

---

## Screenshot Reference
`docs/qa/sections/more-tools/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
