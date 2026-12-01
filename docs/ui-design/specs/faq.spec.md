# faq — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/faq/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/faq/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
- **Custom utilities not in `clone/src/app/globals.css`:** the source classes `text-headline-1` (30px/34.8px, lh 1.16), `text-headline-1-lg` (40px/46.4px), `text-headline-3` (18px/24.3px, lh 1.35, weight 300), `text-body-lg` (18px/29.7px, lh 1.65, weight 400), `text-fg` (`rgb(201, 212, 228)`), `text-fg-secondary` and `text-fg-muted` (both computed `rgb(147, 154, 166)` here — Colors agent to confirm they are the same or different tokens), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` (`rgb(5, 6, 8)`) do not exist in the clone (only `bios-*` token utilities do). Typography/Colors fragments must supply the mapping; I only cross-checked computed px/colors.
- `font-heading` note: the h2 computes `twkEverett` (source heading font → clone `font-heading`); the question/answer text is **Geist** (`font-sans`); the `+` is Red Hat Mono (`font-mono`). h2/question weight 300, answer 400.
- Spacing/Components agents: the **tablet-band padding 32px is real and non-monotonic** (12 → 32 → 16); `mt-10` → `tablet:mt-14`; button `py-6` → `tablet:py-7`; the answer bottom padding lives on the `<p>`.
- The h2 `id` for `aria-labelledby="faq-title"` is on the inner `<span id="faq-title">`, not the `<h2>`.
- `docs/qa/assets/faq/jsonld.json` already existed (written by another agent) and contains the FAQPage; I did not overwrite it. I confirmed the rendered `#faq` script's Q/A text is identical to the DOM answer text for all 6 pairs (`dom.html`).
- Not verified: close-animation was sampled only at 1440 (assumed identical at other widths — same class swap); hash/deep-link auto-open of a row was not tested; the closed-panel text remains in the accessibility tree (no `hidden`/`inert`) — replicate as-is or note it as an a11y quirk, not a bug to "fix" silently.
- Scratch probes and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-layout/` (`probe1..5.mjs`, `probe1.out.json`, `probe2.out.json`).

### Typography agent
1. **Missing utilities in `clone/`.** `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-balance` (built-in) are not defined in `clone/src/app/globals.css`. Same situation as the other unit specs; use the clone-mapping table above (arbitrary px + `text-bios-fg` / `text-bios-muted`) or add the `@utility` rules from "CSS Variables / tokens". Colors: both `text-fg-muted` and `text-fg-secondary` = `#939aa6` = `text-bios-muted`; `text-fg` = `#c9d4e4` = `text-bios-fg`.
2. **Stand-in weight (h2).** The source h2 says `font-light` (300) but twkEverett has no 300 face, so it paints Regular 400. The clone's `font-heading` is Space Grotesk loaded as the variable font (300-700) by `next/font/google`, so `font-light` there paints a genuinely lighter Light 300. Advance widths are essentially identical (measured "Frequently asked questions": Space Grotesk 300 = 537.7px @40px, 400 = 537.6px; twkEverett = 531.3px) so wrapping is unaffected either way. For a closer visual match use `font-normal` (400) on this h2; `Software.tsx` and `how-it-works` currently use `font-light` - make a page-wide decision, don't diverge silently per section. All three wrap decisions hold with Space Grotesk: 40px -> single line in 672px, wraps in 464px; 30px (403.3px) -> single line in 744px, wraps in 366px.
3. **The question labels are Geist, not the display font** (they are `<span>`s in a `<button>`, so the base `h1,h2,h3 { font-family: var(--font-display) }` rule does not reach them). Do not put `font-heading` on them. Only the h2 is display type.
4. **Fragile wrap at 390px (Q2).** "Which models and tools does BIOS use?" measures 326.5px against a 327.6px slot (366 = 390 - 2 x 12 padding, minus `gap-6` 24, minus the 14.4px `+` box), i.e. **1.1px of slack**. Anything that changes the slot (padding, gap, glyph width, a different mono font for the `+`, a scrollbar) will push it onto 2 lines and add 24.3px to that row. Keep `px-3` at the section, `gap-6`, `shrink-0` on the glyph, Red Hat Mono 24px for `+`, and real Geist Light 300 for the questions. In the source only Q3 and Q4 (0-indexed: "How long does a design run take, and what does it cost?" and "Can I use BIOS as a literature research agent?") wrap at 390.
5. **Row height is set by the `+` glyph box, not the question text** (glyph = `mt-0.5` 2px + `leading-none` 24px = 26px tall; the question is 24.3px). Button = 28+26+28 = 82px @tablet+, 24+26+24 = 74px below 800px (matches `elements.*.jsonl`). This is a Layout/Spacing concern but originates in the type values above (24px / `leading-none`).
6. **The `+` becomes `x` via the CSS `rotate` property** (`rotate-45` -> `rotate: 45deg`), not `transform`; `transition-transform` in Tailwind v4 covers `transform, translate, scale, rotate` (0.3s, `cubic-bezier(0, 0, 0.2, 1)`). Any Components-agent recreation using `transform: rotate(45deg)` is visually identical, but a check via `getComputedStyle().transform` will read `none` on the source.
7. **No conflict with `docs/RECON.md`** that I am aware of for typography (not consulted line-by-line; I read the RECON claims only as quoted in `unit-faq.md`). The JSON-LD Q/A text is confirmed identical to the visible DOM text; `jsonld.json` was already present in `docs/qa/assets/faq/` (produced by another agent) and I did not modify it.
8. **Not verified here (outside the typography dimension):** whether multiple items can be open simultaneously (I only opened one item from the all-closed state; `aria-expanded` read `false, true, false, false, false, false`), keyboard navigation, focus-visible ring appearance, and the closed/open row+panel heights beyond what falls out of the type values. Those belong to the Components/Layout fragments. Probe scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-typography/` (`probe*.mjs`, `probe.json`, `probe2.json`).

### Colors agent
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

### Spacing agent
- **Token utilities missing from the clone:** the source uses theme utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `border-border-default`, `ring-offset-bg`. A grep of `clone/src` finds none of them (the clone's globals define `bios-*` colours only). Layout depends on their **line-heights**: headline-1 = 40px/46.4px (≥800) and 30px/34.8px (<800) (the `leading-[1.16]` class is also explicit), headline-3 = 18px/24.3px (1.35), body-lg = 18px/29.7px (1.65). Typography/colors agents must define them (or the builder must inline px) — otherwise item pitch (83/75px) and panel heights won't match. Colours seen: border `rgba(201, 212, 228, 0.12)`, title `rgb(201, 212, 228)`, icon `rgb(147, 154, 166)`, answer `rgb(147, 154, 166)`, ring offset `rgb(5, 6, 8)`.
- **Layout dimension:** at ≥800px the heading sits in a 2-col grid but it is the only child — the right column is empty, and the list is a full-width sibling *below* the grid (not beside the heading). The 1024 height increase is heading wrap only (explained above). Don't "fix" it by giving the heading `max-w-none`.
- **Components/behaviour (verified while measuring):** multiple items can be open simultaneously; each toggles independently; open = panel `grid-rows-[1fr]` + icon class `rotate-45` (the "+" glyph is not swapped); `aria-expanded` flips `"false"` → `"true"`. Icon rotation uses the CSS `rotate` property (Tailwind v4), so `getComputedStyle(...).transform` stays `none`. Keyboard focus ring measured; hover changes nothing.
- **Not verified:** wrapper centring above a 1472px viewport (derived from `max-w-[1440px] mx-auto` only); the 800–1023 band was measured only at 800 and 900 (px 32, heading columns 344/394px, both wrap to 2 lines).
- **RECON check:** the `grid-template-rows: 0fr ↔ 1fr` mechanism claimed in the unit brief (`docs/RECON.md` itself not read) is confirmed (`grid-rows-[0fr]` / `grid-rows-[1fr]`, transition `grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)`). The panel is hand-rolled — no `data-state` / `data-radix-*` attributes were present.

### Components, Content & Behavior agent
1. **Class tokens the clone does not define yet** (typography/colors/spacing agents must resolve): `text-headline-1` (→ 30 px / lh 34.8 px computed at <800 px), `tablet:text-headline-1-lg` (→ 40 px / lh 46.4 px; note `leading-[1.16]` in the class string wins the line-height), `text-headline-3` (→ 18 px / weight 300 explicit via `font-light` / lh 24.3 px), `text-body-lg` (→ 18 px / weight 400 / lh 29.7 px), `text-fg` (`rgb(201, 212, 228)`), `text-fg-muted` (`rgb(147, 154, 166)`), `text-fg-secondary` (`rgb(147, 154, 166)` — same value as muted), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` / page background (`rgb(5, 6, 8)`). `grep` of `clone/src/app/globals.css` finds none of the `headline-*`/`body-lg`/`fg-*`/`border-default` utilities; the clone has `text-bios-*`/`border-bios-*` equivalents instead — either alias or translate to those tokens, but keep the computed values above.
2. **Heading font:** the `<h2>` class string has no font class yet computes `twkEverett`; the clone needs `font-heading` explicitly on the `<h2>` (or a base rule). Questions and answers compute **Geist** (`font-sans`), not the heading font.
3. **Layout agent:** the header grid's second column at ≥800 px is empty (only the `<h2>` child); the h2 is column-1-only, which is what makes it wrap at 1024 (see the explanation above). Trailing space in the grid `class` (`"… lg:gap-x-16 "`) is meaningless.
4. **Source a11y quirk kept for parity:** collapsed answers are neither `hidden` nor `inert` nor `aria-hidden` (they stay in the accessibility tree). Decide at merge whether to keep parity (my default) or add `inert` to the closed `.overflow-hidden` wrapper. No visual impact either way.
5. **Not in source (do not add):** hover color change, Escape/Arrow/Home/End handling, `prefers-reduced-motion` override, scroll reveal, URL state. Optional deviation only if the owner wants: `motion-reduce:transition-none` on panel + icon.
6. **Cross-unit facts discovered:** (a) a page-level `Organization` JSON-LD sits in `<body>` (saved to `docs/qa/assets/faq/jsonld-organization.json`; `name` "BIOS", `url` https://ai.bio.xyz, `logo` https://ai.bio.xyz/bio-logo.svg, `sameAs` bio.xyz / chat.bio.xyz / index.bio.xyz / openlabs.bio.xyz) — belongs to app layout/metadata, not this section; (b) tab order continues from `faq-button-5` into the footer unit's first links ("Read the skill", "Try BIOS"); (c) `<title>` is "BIOS · Design new medicines from a prompt", `<html lang="en">`, body background `rgb(5, 6, 8)`.
7. **`docs/RECON.md` claim verified, with a correction of detail:** the panel does animate via `grid-template-rows: 0fr ↔ 1fr` (300 ms, `cubic-bezier(0, 0, 0.2, 1)`); the `+` does **not** swap to `−` — it is the same `+` glyph rotated 45° via the standalone CSS `rotate` property (Tailwind v4 `rotate-45`), rendering as `×`. RECON lists root y 8373 / h 840 (a different viewport than the 1440 shot); measured here: 8386 / 793.4 @1440, 8505 / 839.8 @1024.
8. **Nothing unverified** in this dimension. Not measured: mid-transition behavior when clicking a row while its own transition is in flight (standard CSS transition retargeting, no JS involved, so no special handling expected).

---

# Layout

### Layout Analysis — FAQ

> Section `#faq` (page y 8386 @1440, root h 793.4). Data: `docs/qa/sections/faq/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, screenshots (all four viewports viewed), plus **live isolated-Playwright probes** (click / keyboard / animation sampling / width sweep 375→1920 / all-six-open heights). Paths are `r0…` root-relative; y values are root-relative unless stated. Everything in this section is in **normal flow**: no `position` other than `static`, no `z-index`, no background, no transforms at rest, no CSS animations (`anims.json` empty).

#### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)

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

#### DOM skeleton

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

#### Container

- **Root** `<section id="faq">` `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` (r0): `display:block`, full-bleed width = viewport (1440/1024/768/390), no `max-width`, no `overflow`, no `position`, **no background** (transparent over the page bg `rgb(5,6,8)`), height = content (auto). Computed padding: 1440 `96px 16px`; 1024 `96px 16px`; 768 `64px 12px`; 390 `64px 12px`.
- **Inner wrapper** `mx-auto w-full max-w-[1440px]` (r0.1): `max-width:1440px`. Because the section already has side padding, the **content width is `min(1440, vw − 2·padX)`**: 1408 @1440, 992 @1024, 744 @768, 366 @390. The 1440 cap only bites above vw 1472 (verified: 1600 → wrapper x=80 w=1440; 1920 → x=240 w=1440). Do not assume 1440 content width.
- **Horizontal padding is non-monotonic** (verified by sweep 375→1920): `<800px` 12px (`px-3`) → `800–1023px` 32px (`tablet:px-8`) → `≥1024px` 16px (`lg:px-4` overrides back down).
- **Vertical padding** (sweep): `<390px` 56px (`py-14`, verified at 375 & 389) → `390–799px` 64px (`phone:py-16`) → `≥800px` 96px (`tablet:py-24`).

#### Grid / Flex Config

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

#### Breakpoint Behavior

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

#### Z-index / Position

None. Every element is `position: static`; no `z-index`, `isolation`, `pointer-events`, `transform` (at rest), `opacity`, or background on any of the 48 records (checked the full 1440 dump; only `cursor: pointer` on the 6 buttons). Clipping: the only `overflow` is `overflow:hidden` on each panel inner div (r0.1.1.i.1.0) — it clips the answer `<p>` (and its `pb-6`) to the animating row track. Focus ring is a `box-shadow` on the button (not clipped: neither wrapper nor list has overflow). The rotated icon paints outside its 14.4×24 box by ≈6px each side but nothing clips it. No sticky/fixed anywhere in this unit.

#### Measured geometry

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

#### Anti-patterns to avoid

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

### Flags for merge

- **Custom utilities not in `clone/src/app/globals.css`:** the source classes `text-headline-1` (30px/34.8px, lh 1.16), `text-headline-1-lg` (40px/46.4px), `text-headline-3` (18px/24.3px, lh 1.35, weight 300), `text-body-lg` (18px/29.7px, lh 1.65, weight 400), `text-fg` (`rgb(201, 212, 228)`), `text-fg-secondary` and `text-fg-muted` (both computed `rgb(147, 154, 166)` here — Colors agent to confirm they are the same or different tokens), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` (`rgb(5, 6, 8)`) do not exist in the clone (only `bios-*` token utilities do). Typography/Colors fragments must supply the mapping; I only cross-checked computed px/colors.
- `font-heading` note: the h2 computes `twkEverett` (source heading font → clone `font-heading`); the question/answer text is **Geist** (`font-sans`); the `+` is Red Hat Mono (`font-mono`). h2/question weight 300, answer 400.
- Spacing/Components agents: the **tablet-band padding 32px is real and non-monotonic** (12 → 32 → 16); `mt-10` → `tablet:mt-14`; button `py-6` → `tablet:py-7`; the answer bottom padding lives on the `<p>`.
- The h2 `id` for `aria-labelledby="faq-title"` is on the inner `<span id="faq-title">`, not the `<h2>`.
- `docs/qa/assets/faq/jsonld.json` already existed (written by another agent) and contains the FAQPage; I did not overwrite it. I confirmed the rendered `#faq` script's Q/A text is identical to the DOM answer text for all 6 pairs (`dom.html`).
- Not verified: close-animation was sampled only at 1440 (assumed identical at other widths — same class swap); hash/deep-link auto-open of a row was not tested; the closed-panel text remains in the accessibility tree (no `hidden`/`inert`) — replicate as-is or note it as an a11y quirk, not a bug to "fix" silently.
- Scratch probes and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-layout/` (`probe1..5.mjs`, `probe1.out.json`, `probe2.out.json`).

---

# Typography

### Typography — FAQ

> Section: `#faq` (`<section id="faq" aria-labelledby="faq-title">`), page y 8386–9179 @1440 (root h 793.39 / 839.78 / 653.80 / 733.78 at 1440 / 1024 / 768 / 390).
> Structure of text nodes: **one `h2`** (with an inner `<span id="faq-title">`), then **6 accordion items**, each = `<button>` holding two `<span>`s (question text + `+` glyph) and a collapsed panel holding one `<p>` (answer). That is **4 distinct text styles** in total.
>
> Sources: `elements.<vw>.jsonl` (all four viewports), `dom.html`, `docs/qa/styles.json`, `sections/_fonts.json`, plus an isolated headless-Chromium Playwright probe (computed styles, `document.fonts.check`, CDP `CSS.getPlatformFontsForNode`, per-line break extraction, open-state re-measure, CSSOM rule dump) run at 1440/1024/768/390 with `window.innerWidth` asserted each time. Everything is live-computed, nothing estimated.
>
> Path key: item `N` (0–5) → wrapper `r0.1.1.N`, button `r0.1.1.N.0`, question span `r0.1.1.N.0.0`, `+` span `r0.1.1.N.0.1`, panel `r0.1.1.N.1`, inner overflow div `r0.1.1.N.1.0`, answer `p` `r0.1.1.N.1.0.0`.

#### Type Scale (exact computed values, 1440px)

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| Section heading `h2` (`r0.1.0.0`; text lives in inner `span#faq-title` `r0.1.0.0.0`, which has no classes and inherits everything) | Frequently asked questions | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 (**paints as TWK Everett Regular 400**, only 400/700 faces exist) | 46.4px (= 1.16 x 40) | normal (0; `tracking-normal` beats the utility's -0.02em) | none | rgb(201, 212, 228) `#c9d4e4` | twkEverett (`--bios-font-display`) |
| Question label `span` x6 (`r0.1.1.N.0.0`, N=0..5; type comes from the parent `<button>`, the span itself has no class) | What is BIOS? (+5 others, see inventory) | on the button `r0.1.1.N.0`: `flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7` (type-relevant part: `text-headline-3 font-light text-fg text-left`) | 18px | 300 (**true Geist Light**, CDP: `Geist-Light`) | 24.3px (= 1.35 x 18, from `text-headline-3`) | normal | none | rgb(201, 212, 228) `#c9d4e4` | Geist |
| Toggle glyph `span` x6 (`r0.1.1.N.0.1`) | `+` | `mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out` (+ ` rotate-45` appended when the item is open); `aria-hidden="true"` | 24px | 300 (inherited from the button's `font-light`; **true Red Hat Mono Light instance**, CDP: `RedHatMono-Regular_Light`) | 24px (= `leading-none`, 1 x 24) | normal | none | rgb(147, 154, 166) `#939aa6` | Red Hat Mono |
| Answer `p` x6 (`r0.1.1.N.1.0.0`) | BIOS is an AI platform for drug discovery... (+5 others) | `max-w-[68ch] pb-6 text-body-lg text-fg-secondary` | 18px | 400 (inherited default; CDP: `Geist-Regular`) | 29.7px (= 1.65 x 18, from `text-body-lg`; Chrome lays lines out at 29.6875px) | normal | none | rgb(147, 154, 166) `#939aa6` | Geist |

Cross-checks on the numbers:
- `40 x 1.16 = 46.4`, `18 x 1.35 = 24.3`, `18 x 1.65 = 29.7`, `24 x 1 = 24` - all match the computed `lineHeight`.
- `max-w-[68ch]` resolved to `811.512px` (`ch` = the advance of "0" in Geist Regular 18px = 11.934px; 68 x 11.934 = 811.51). Computed on all 6 `p`s at every viewport (it only *binds* at >= 1024 where the column is wider than 811.5px).
- Inherited base (not set on any FAQ element, from `body`/`html`): `body { font-family: var(--font-sans); color: var(--text-primary) }`, `html { line-height: 1.5 }`, body computes to Geist 16px / 24px / `normal` / `rgb(201, 212, 228)`. The `button` element is reset by preflight to `font: inherit; letter-spacing: inherit; color: inherit`, so it takes Geist from `body` (that is why the question is Geist, **not** the display font).
- The h2 owns the *block* (`r0.1.0.0`: 672 x 46.39 at 1440) and the inner inline `span` owns the glyphs (531.28 wide at 1440; its `getClientRects` height is 48 = the font content-area, not the line box).
- No element in the unit has `text-transform`, `text-decoration`, `text-shadow`, `font-style: italic`, `word-spacing`, `text-indent` or a non-`normal` letter-spacing (all probed: `none` / `normal` / `0px`).

#### Font Families

| Text | Family | Why (verified) | Resolved stack (verbatim computed) |
|---|---|---|---|
| Section `h2` | **twkEverett** (-> project `font-heading`, Space Grotesk stand-in) | Comes from the site's **unlayered** base rule `h1, h2, h3 { font-family: var(--font-display) }` - the class string has **no** font-family utility. CDP platform font: `TWK Everett` / `TWKEverett-Regular` (25-26 glyphs). | `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |
| Question label | **Geist** (`font-sans`) | Inherited from `body { font-family: var(--font-sans) }` through the preflight-reset `<button>`. CDP: `Geist` / `Geist-Light` (13 glyphs for "What is BIOS?"). | `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |
| `+` glyph | **Red Hat Mono** (`font-mono`) | `font-mono` = `var(--bios-font-mono)`. CDP: `Red Hat Mono` / `RedHatMono-Regular_Light`, 1 glyph. | `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace` |
| Answer `p` | **Geist** (`font-sans`) | Inherited from body. CDP: `Geist-Regular` (221-224 glyphs). | `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` |

Font-face facts (`_fonts.json`, and `document.fonts.check` in the probe):
- **Geist**: variable `100 900` (5 unicode-range subsets, `font-display: swap`). `check('300 18px Geist')` and `('400 18px Geist')` both `true`. Fallback face `"Geist Fallback"` = `local("Arial")`, `size-adjust: 104.76%`, `ascent-override: 95.94%`, `descent-override: 28.16%`, `line-gap-override: 0%`.
- **Red Hat Mono**: variable `300 700`. `check('300 24px "Red Hat Mono"')` `true`. Fallback `"Red Hat Mono Fallback"` = `local("Arial")`, `size-adjust: 134.59%`, ascent 75.64%, descent 22.66%.
- **twkEverett**: only **400** (`TWKEverett_Regular.otf`, loaded) and **700** (`TWKEverett_Bold.otf`, not loaded on this page). The h2's weight 300 has no 300 face, so it falls to **Regular 400**. `check('300 40px twkEverett')` = `true` and `('400 40px twkEverett')` = `true` (both resolve to the 400 face), `('700 40px twkEverett')` = `false`. Fallback `"twkEverett Fallback"` = `local("Arial")`, `size-adjust: 109.91%`, ascent 91.9%, descent 19.2%.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-kerning`, `text-rendering`, `font-optical-sizing`: all default (`normal` / `normal` / `normal` / `auto` / `auto` / `auto`) on every text node. **No tabular-nums, no OpenType features, no variation settings** - the answer text contains digits ("35 minutes", "$8", "RFdiffusion3", "Boltz-2") and they use default proportional figures.
- `-webkit-font-smoothing: antialiased` on all text (global; `<html class="... antialiased">`, the clone's `<html>` already has `antialiased`). `font-synthesis: weight style small-caps` (default). `hyphens: manual` (default; no hyphenation).

#### CSS Variables / tokens

None of the classes below are unique to this unit; they are the site's shared type utilities. Rules copied verbatim from the live CSSOM (probe `document.styleSheets`, `@layer utilities` unless noted):

```css
.text-headline-1        { font-size: 1.875rem; line-height: var(--tw-leading,1.1);  letter-spacing: var(--tw-tracking,-.02em); }   /* 30px */
@media (min-width: 800px) {
  .tablet\:text-headline-1-lg { font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em); } /* 40px */
}
.text-headline-3        { font-size: 1.125rem; line-height: var(--tw-leading,1.35); }                                             /* 18px */
.text-body-lg           { font-size: 1.125rem; line-height: var(--tw-leading,1.65); }                                             /* 18px */
.text-2xl               { font-size: var(--text-2xl); line-height: var(--tw-leading,var(--text-2xl--line-height)); }               /* 24px */
.font-light             { --tw-font-weight: var(--font-weight-light); font-weight: var(--font-weight-light); }                     /* 300 */
.font-mono              { font-family: var(--bios-font-mono); }
.leading-\[1\.16\]      { --tw-leading: 1.16; line-height: 1.16; }
.leading-none           { --tw-leading: 1;    line-height: 1; }
.tracking-normal        { --tw-tracking: var(--tracking-normal); letter-spacing: var(--tracking-normal); }                         /* 0em -> computes "normal" */
.text-balance           { text-wrap: balance; }
.max-w-\[68ch\]         { max-width: 68ch; }
.text-fg                { color: var(--text-primary); }      /* #c9d4e4 */
.text-fg-muted          { color: var(--text-muted); }        /* #939aa6 */
.text-fg-secondary      { color: var(--text-secondary); }    /* #939aa6 */
.rotate-45              { rotate: 45deg; }                   /* the CSS `rotate` property, NOT transform */
.transition-transform   { transition-property: transform, translate, scale, rotate; transition-timing-function: var(--tw-ease,...); transition-duration: var(--tw-duration,...); }
.duration-300           { --tw-duration: .3s; transition-duration: .3s; }
.ease-out               { --tw-ease: var(--ease-out); transition-timing-function: var(--ease-out); }   /* computes cubic-bezier(0, 0, 0.2, 1) */

/* base rules that decide the families */
@layer base { h1, h2, h3, h4, h5, h6 { font-size: inherit; font-weight: inherit; } }
@layer base { button, input, select, optgroup, textarea { font: inherit; letter-spacing: inherit; color: inherit; opacity: 1; background-color: transparent; border-radius: 0; } }
h1, h2, h3 { font-family: var(--font-display); }                           /* unlayered */
body       { background: var(--bg); color: var(--text-primary); font-family: var(--font-sans); }
```

How the h2 resolves: `text-headline-1` sets 30px + `letter-spacing: var(--tw-tracking,-.02em)`; `tablet:text-headline-1-lg` re-sets 40px from 800px; `leading-[1.16]` writes `--tw-leading: 1.16` which both utilities read (so 46.4px @40 and 34.8px @30); `tracking-normal` writes `--tw-tracking: 0em` (so the -0.02em never applies; compare `how-it-works` where the same class pair is used *without* `tracking-normal` and gets -0.8px).

Custom-property values used here (`docs/qa/styles.json` `css_custom_properties`):
- `--text-primary: #c9d4e4`, `--text-secondary: #939aa6`, `--text-muted: #939aa6` (secondary and muted are the same value).
- `--bios-font-sans: "Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`; `--bios-font-mono: "Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`; `--bios-font-display` / `--font-display` / `--font-twk-everett`: `"twkEverett","twkEverett Fallback",Geist,ui-sans-serif,system-ui,sans-serif,"Geist","Geist Fallback",ui-sans-serif,system-ui,sans-serif`.
- `--font-weight-light: 300`, `--tracking-normal: 0em`, `--text-2xl: 1.5rem`, `--text-2xl--line-height: calc(2/1.5)` (overridden to 1 by `leading-none`).
- `custom-css.css` for this unit: "no custom-class rules found" - **all** FAQ typography is expressible with the utilities above; there is no bespoke CSS and no inline style on any text node.

**Clone mapping** (the clone's `globals.css` defines none of `text-headline-*`, `text-body-lg`, `text-fg*`; only `--font-heading/-sans/-mono` and `text-bios-fg` `#c9d4e4` / `text-bios-muted` `#939aa6`). Either add `@utility` blocks with the exact rules above and keep the source classes verbatim, or use this table (identical computed results):

| Element | Clone classes |
|---|---|
| h2 (`span#faq-title` inside) | `text-balance font-heading text-[30px] font-light leading-[1.16] tracking-normal text-bios-fg tablet:text-[40px]` (identical to `Software.tsx`'s h2; weight see Flags) |
| question button (type part) | `text-left text-[18px] leading-[1.35] font-light text-bios-fg` + `font-sans` (inherits Geist from body) |
| `+` span | `mt-0.5 shrink-0 font-mono text-2xl leading-none text-bios-muted transition-transform duration-300 ease-out` (+ `rotate-45` when open) |
| answer `p` | `max-w-[68ch] pb-6 text-[18px] leading-[1.65] text-bios-muted` |

#### Responsive Type Changes

`tablet:` = `min-width: 800px`, so **768 uses the phone scale and 1024 the desktop scale**. There are no `phone:` or `lg:` type classes on any text node here (the only `phone:`/`lg:` classes in the unit are spacing: `phone:py-16`, `lg:px-4`, `lg:gap-x-16`). Only the h2 changes size; everything else is byte-identical at all four widths (18px / 24.3px, 24px / 24px, 18px / 29.7px).

| Element | 1440 | 1024 | 768 | 390 | Cause |
|---|---|---|---|---|---|
| h2 font-size / line-height / letter-spacing | 40px / 46.4px / normal | 40px / 46.4px / normal | 30px / 34.8px / normal | 30px / 34.8px / normal | `text-headline-1` (30px) base, `tablet:text-headline-1-lg` (40px) at >= 800px; `leading-[1.16]` scales the line-height (30 x 1.16 = 34.8) |
| h2 box (w x h) / lines | 672 x 46.39 / 1 line | 464 x 92.78 / **2 lines** `Frequently` / `asked questions` | 744 x 34.80 / 1 line | 366 x 69.59 / **2 lines** `Frequently` / `asked questions` | grid column: `tablet:grid-cols-2` -> 2 x 672 (1440), 2 x 464 (1024); single column 744 (768) / 366 (390). The h2 sits alone in the first column |
| h2 natural (nowrap) text width | 531.28px (fits 672) | 531.28px vs 464 -> wraps | 398.47px (fits 744) | 398.47px vs 366 -> wraps | 40px = 531.28, 30px = 398.47 (inner span widths, twkEverett) |
| Question 18px / 24.3px / Geist Light | 1 line each | 1 line each | 1 line each | 1 line each **except Q3 and Q4 (0-indexed), which wrap to 2** (span h 48.59) | span width available at 390 = 366 - 24 (gap-6) - 14.4 (`+` glyph) = **327.6px** |
| `+` 24px / 24px | 14.4 x 24 box | same | same | same | Red Hat Mono advance = 0.6em = 14.4px |
| Answer `p` 18px / 29.7px, `max-w-[68ch]` | width 811.5 (cap binds; column 1408) | width 811.5 (cap binds; column 992) | width **744** (column narrower than cap) | width **366** | `max-w-[68ch]` = 811.512px |
| Answer line counts, items 0-5 | 3, 4, 3, 2, 3, 2 | 3, 4, 3, 2, 3, 2 | 3, 4, 3, 2, 3, 2 | **6, 8, 7, 4, 6, 4** | wrap only |
| Answer `p` box heights (line count x 29.6875 + 24 padding-bottom), items 0-5 | 113.06 / 142.75 / 113.06 / 83.38 / 113.06 / 83.38 | same as 1440 | same as 1440 | 202.12 / 261.50 / 231.81 / 142.75 / 202.12 / 142.75 | (the `p` includes its `pb-6`) |

Natural single-line widths of the questions (Geist Light 18px, measured), which decide the wraps: Q0 114.6, Q1 264.8, Q2 **326.5**, Q3 456.2, Q4 370.5, Q5 258.0 px. Q3 (456.2) and Q4 (370.5) exceed the 327.6px available at 390 -> wrap; **Q2 (326.5) fits by only 1.1px**, see Flags.

Line-break text (so the builder can eyeball parity; produced from live per-character rects):

- h2 @1024 and @390: `Frequently` | `asked questions` (from `text-wrap: balance`; the second line is the wider one).
- Questions that wrap at 390 (0-indexed, same numbering as the inventory): Q3 `How long does a design run take, and` | `what does it cost?`; Q4 `Can I use BIOS as a literature research` | `agent?`.
- Answers @1440 and @1024 (811.5px wide):
  - 0: `BIOS is an AI platform for drug discovery. From a single prompt it reads the literature, designs` / `candidate protein binders with state-of-the-art models, filters them down to the most promising,` / `and helps take them into the lab.`
  - 1: `Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six` / `orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity,` / `molecular dynamics, and developability — cut roughly a hundred designs down to the ten most` / `likely to work.`
  - 2: `BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all` / `catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image` / `segmentation, and target-analysis tools inline.`
  - 3: `A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes` / `for about $8 of compute.`
  - 4: `Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials, and biology` / `databases, runs the analysis, and returns one cited answer you can question and refine — then` / `proposes new directions to explore.`
  - 5: `You can start chatting with BIOS at chat.bio.xyz. For partnerships, demos, or research` / `collaborations, reach the team through the contact page.`
- Answers @768 (744px wide):
  - 0: `BIOS is an AI platform for drug discovery. From a single prompt it reads the literature,` / `designs candidate protein binders with state-of-the-art models, filters them down to the` / `most promising, and helps take them into the lab.`
  - 1: `Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then` / `six orthogonal filters — structural confidence, cross-model agreement, physics energetics,` / `selectivity, molecular dynamics, and developability — cut roughly a hundred designs down` / `to the ten most likely to work.`
  - 2: `BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and` / `Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics` / `databases, image segmentation, and target-analysis tools inline.`
  - 3: `A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35` / `minutes for about $8 of compute.`
  - 4: `Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials,` / `and biology databases, runs the analysis, and returns one cited answer you can question` / `and refine — then proposes new directions to explore.`
  - 5: identical to 1440 (2 lines).
- Answers @390 (366px wide):
  - 0: `BIOS is an AI platform for drug discovery.` / `From a single prompt it reads the literature,` / `designs candidate protein binders with` / `state-of-the-art models, filters them down` / `to the most promising, and helps take them` / `into the lab.`
  - 1: `Three generative models (RFdiffusion3,` / `BoltzGen, and PXDesign) propose` / `candidates, then six orthogonal filters —` / `structural confidence, cross-model` / `agreement, physics energetics, selectivity,` / `molecular dynamics, and developability —` / `cut roughly a hundred designs down to the` / `ten most likely to work.`
  - 2: `BIOS runs open models including` / `RFdiffusion3, Boltz-2, ESMFold2, mmseqs2,` / `and Foldseek, all catalogued on the BIO` / `Index (index.bio.xyz). It also exposes` / `bioinformatics databases, image` / `segmentation, and target-analysis tools` / `inline.`
  - 3: `A typical run turns about a hundred` / `candidate designs into a shortlist of ten in` / `roughly 35 minutes for about $8 of` / `compute.`
  - 4: `Yes. BIOS plans a research question into` / `steps, searches papers, patents, clinical` / `trials, and biology databases, runs the` / `analysis, and returns one cited answer you` / `can question and refine — then proposes` / `new directions to explore.`
  - 5: `You can start chatting with BIOS at` / `chat.bio.xyz. For partnerships, demos, or` / `research collaborations, reach the team` / `through the contact page.`

Why root height goes **up** 793 -> 840 from 1440 to 1024 (Delta 46.39px): the h2 wraps to two lines at 1024 (natural width 531.28px > 464px column), adding exactly one 46.4px line; the list height (499px) and padding (96 + 96) are unchanged. At 768 the root is shorter (653.8) because padding drops to 64 + 64 (`phone:py-16`), the h2 is 34.8px on one line, the list top margin drops to 40px (`mt-10`) and each row is 74px (`py-6`) instead of 82px (`tablet:py-7`); at 390 the same sum plus the h2's second line (+34.8) and the two wrapped questions (+24.3 each) gives 733.78.

#### Text Treatments

- **`text-transform`**: `none` on every node. No uppercase/eyebrow/label styling in this unit (unlike more-tools/pipeline); the only mono text is the single `+` glyph.
- **Letter-spacing**: `normal` everywhere (h2 via `tracking-normal`, which overrides the `text-headline-1` utility's -0.02em; the button resets `letter-spacing: inherit`).
- **`text-wrap`**: `balance` on the h2 only (`text-balance`); questions and answers are `wrap` (the default; **no** `text-pretty`). Answers are constrained by `max-w-[68ch]` (= 811.512px at Geist Regular 18px) and left-aligned; the question buttons are `text-left`.
- **Gradient text / text-shadow / decoration**: none. `-webkit-text-fill-color` equals `color` on every node (rgb(201, 212, 228) for h2 and question; rgb(147, 154, 166) for `+` and answer). No `text-shadow`, no underline, no `line-clamp`, no `text-overflow` (computed `clip` = default), no `white-space` other than `normal`.
- **Weights**: 300 on h2, question and `+` (via `font-light` on the h2 and on the button); 400 on the answer. The 300 is *visible* on Geist (Geist Light) and on Red Hat Mono (Light instance) but *not* on the h2 (TWK Everett has no 300 face; it paints Regular 400).
- **State-dependent type** (probed by clicking item 1 at 1440 and 390, and by hovering item 2): **no typographic property changes on open or on hover.** Question stays rgb(201, 212, 228) / 300 / Geist; the `+` stays rgb(147, 154, 166) / 300 / 24px; answer text has the same style closed and open. The only text-adjacent change on open is that the `+` span gets ` rotate-45` appended to its class (computed `rotate: 45deg`, computed `transform: none` because Tailwind v4 uses the `rotate` property) with `transition: transform, translate, scale, rotate 0.3s cubic-bezier(0, 0, 0.2, 1)` - so the `+` turns into a `x`. Hover produced no computed-style change on the button, question or glyph (`hover.json`: "NO visible computed-style change"; re-confirmed live).
- **Colour split**: question = `text-fg` (#c9d4e4, bright), `+` and answer = muted/secondary (#939aa6). Both `text-fg-muted` and `text-fg-secondary` resolve to the identical hex, and they are used for different elements (`+` = `fg-muted`, answer = `fg-secondary`).
- **No blinking cursor, no tabular numerals, no numeric counter, no truncation, no drop caps.** Nothing animates typographically (no `@keyframes`; `anims.json` is empty).
- **Special characters**: em dash `—` (U+2014) appears in answers 1 and 4 (with normal spaces around it); Geist covers it (Latin subset includes U+2000-206F). Plain ASCII apostrophes/quotes only; there are no smart quotes, no `&nbsp;`.
- Collapsed answers are **in the DOM at rest** (panel `grid-rows-[0fr]`, inner `overflow-hidden`); the `p` still lays out at full height inside the 0-high panel (its rect is e.g. 113.1px tall at `y`=281.4 inside a 0px panel), so text measurement of closed panels via `getBoundingClientRect()` works.

#### Verbatim text inventory

DOM order. 19 text nodes (1 heading + 6 questions + 6 `+` glyphs + 6 answers) plus the ARIA/attribute strings. There are no `sr-only` elements, no `alt`s, no `title` tooltips, no `aria-label`s in this unit; the only accessible-name wiring is `aria-labelledby`. I confirmed programmatically (via `textContent`, at 1440 / 1024 / 768 / 390) that **all 6 question strings and all 6 answer strings match `docs/qa/assets/faq/jsonld.json` (`FAQPage.mainEntity[].name` / `.acceptedAnswer.text`) character-for-character**, including the em dashes.

| # | Path | Element | Text (verbatim) |
|---|---|---|---|
| - | `r0` | `section#faq` | attributes: `id="faq"`, `aria-labelledby="faq-title"` (no visible text of its own; first child of the section in the live DOM is the JSON-LD `<script>`, stripped from `dom.html`) |
| 1 | `r0.1.0.0` / `r0.1.0.0.0` | `h2` > `span#faq-title` | Frequently asked questions |
| 2 | `r0.1.1.0.0.0` | question 0 `span` (button `#faq-button-0`) | What is BIOS? |
| 3 | `r0.1.1.0.0.1` | `+` `span[aria-hidden="true"]` | + |
| 4 | `r0.1.1.0.1.0.0` | answer 0 `p` (panel `#faq-panel-0`) | BIOS is an AI platform for drug discovery. From a single prompt it reads the literature, designs candidate protein binders with state-of-the-art models, filters them down to the most promising, and helps take them into the lab. |
| 5 | `r0.1.1.1.0.0` | question 1 | How does BIOS design a binder? |
| 6 | `r0.1.1.1.0.1` | `+` | + |
| 7 | `r0.1.1.1.1.0.0` | answer 1 | Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity, molecular dynamics, and developability — cut roughly a hundred designs down to the ten most likely to work. |
| 8 | `r0.1.1.2.0.0` | question 2 | Which models and tools does BIOS use? |
| 9 | `r0.1.1.2.0.1` | `+` | + |
| 10 | `r0.1.1.2.1.0.0` | answer 2 | BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image segmentation, and target-analysis tools inline. |
| 11 | `r0.1.1.3.0.0` | question 3 | How long does a design run take, and what does it cost? |
| 12 | `r0.1.1.3.0.1` | `+` | + |
| 13 | `r0.1.1.3.1.0.0` | answer 3 | A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes for about $8 of compute. |
| 14 | `r0.1.1.4.0.0` | question 4 | Can I use BIOS as a literature research agent? |
| 15 | `r0.1.1.4.0.1` | `+` | + |
| 16 | `r0.1.1.4.1.0.0` | answer 4 | Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials, and biology databases, runs the analysis, and returns one cited answer you can question and refine — then proposes new directions to explore. |
| 17 | `r0.1.1.5.0.0` | question 5 | How do I get started with BIOS? |
| 18 | `r0.1.1.5.0.1` | `+` | + |
| 19 | `r0.1.1.5.1.0.0` | answer 5 | You can start chatting with BIOS at chat.bio.xyz. For partnerships, demos, or research collaborations, reach the team through the contact page. |

Answer 2 and 5 contain "index.bio.xyz" and "chat.bio.xyz" as **plain text, not links** (no `<a>` in the unit; `dom.html` contains no anchors). Do not linkify them.

Accessibility-string wiring (per item N = 0..5), verbatim from `dom.html`:
- button: `type="button" id="faq-button-N" aria-expanded="false" aria-controls="faq-panel-N"` (becomes `aria-expanded="true"` when open; verified)
- panel: `id="faq-panel-N" role="region" aria-labelledby="faq-button-N"`
- `+` span: `aria-hidden="true"` (so the button's accessible name is just the question text)
- h2 inner span: `id="faq-title"` (target of the section's `aria-labelledby`)

### Flags for merge

1. **Missing utilities in `clone/`.** `text-headline-1`, `tablet:text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `text-balance` (built-in) are not defined in `clone/src/app/globals.css`. Same situation as the other unit specs; use the clone-mapping table above (arbitrary px + `text-bios-fg` / `text-bios-muted`) or add the `@utility` rules from "CSS Variables / tokens". Colors: both `text-fg-muted` and `text-fg-secondary` = `#939aa6` = `text-bios-muted`; `text-fg` = `#c9d4e4` = `text-bios-fg`.
2. **Stand-in weight (h2).** The source h2 says `font-light` (300) but twkEverett has no 300 face, so it paints Regular 400. The clone's `font-heading` is Space Grotesk loaded as the variable font (300-700) by `next/font/google`, so `font-light` there paints a genuinely lighter Light 300. Advance widths are essentially identical (measured "Frequently asked questions": Space Grotesk 300 = 537.7px @40px, 400 = 537.6px; twkEverett = 531.3px) so wrapping is unaffected either way. For a closer visual match use `font-normal` (400) on this h2; `Software.tsx` and `how-it-works` currently use `font-light` - make a page-wide decision, don't diverge silently per section. All three wrap decisions hold with Space Grotesk: 40px -> single line in 672px, wraps in 464px; 30px (403.3px) -> single line in 744px, wraps in 366px.
3. **The question labels are Geist, not the display font** (they are `<span>`s in a `<button>`, so the base `h1,h2,h3 { font-family: var(--font-display) }` rule does not reach them). Do not put `font-heading` on them. Only the h2 is display type.
4. **Fragile wrap at 390px (Q2).** "Which models and tools does BIOS use?" measures 326.5px against a 327.6px slot (366 = 390 - 2 x 12 padding, minus `gap-6` 24, minus the 14.4px `+` box), i.e. **1.1px of slack**. Anything that changes the slot (padding, gap, glyph width, a different mono font for the `+`, a scrollbar) will push it onto 2 lines and add 24.3px to that row. Keep `px-3` at the section, `gap-6`, `shrink-0` on the glyph, Red Hat Mono 24px for `+`, and real Geist Light 300 for the questions. In the source only Q3 and Q4 (0-indexed: "How long does a design run take, and what does it cost?" and "Can I use BIOS as a literature research agent?") wrap at 390.
5. **Row height is set by the `+` glyph box, not the question text** (glyph = `mt-0.5` 2px + `leading-none` 24px = 26px tall; the question is 24.3px). Button = 28+26+28 = 82px @tablet+, 24+26+24 = 74px below 800px (matches `elements.*.jsonl`). This is a Layout/Spacing concern but originates in the type values above (24px / `leading-none`).
6. **The `+` becomes `x` via the CSS `rotate` property** (`rotate-45` -> `rotate: 45deg`), not `transform`; `transition-transform` in Tailwind v4 covers `transform, translate, scale, rotate` (0.3s, `cubic-bezier(0, 0, 0.2, 1)`). Any Components-agent recreation using `transform: rotate(45deg)` is visually identical, but a check via `getComputedStyle().transform` will read `none` on the source.
7. **No conflict with `docs/RECON.md`** that I am aware of for typography (not consulted line-by-line; I read the RECON claims only as quoted in `unit-faq.md`). The JSON-LD Q/A text is confirmed identical to the visible DOM text; `jsonld.json` was already present in `docs/qa/assets/faq/` (produced by another agent) and I did not modify it.
8. **Not verified here (outside the typography dimension):** whether multiple items can be open simultaneously (I only opened one item from the all-closed state; `aria-expanded` read `false, true, false, false, false, false`), keyboard navigation, focus-visible ring appearance, and the closed/open row+panel heights beyond what falls out of the type values. Those belong to the Components/Layout fragments. Probe scripts and raw outputs: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-typography/` (`probe*.mjs`, `probe.json`, `probe2.json`).

---

# Colors

### Colors — FAQ (`#faq`)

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

#### Palette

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

#### Backgrounds

- `#faq` section (`r0`), container (`r0.1`), grid (`r0.1.0`), list wrapper (`r0.1.1`), items, buttons, panels, answer text:
  `background-color: rgba(0, 0, 0, 0)` (transparent), `background-image: none`. Verified live on section, item wrapper, button, icon, label,
  panel and `<p>` in both closed and open states.
- The visible background is the page's flat `body { background-color: rgb(5, 6, 8) }` (`#050608`, `bg-bios-ink`), `background-image: none`.
  `html` is transparent; `color-scheme: dark`. No gradient, glow, mesh, noise, image or blend layer exists in this section (the hero's
  green radial glow / mesh does not extend down here).
- Stacking order bottom -> top: `body` `#050608` -> hairline borders (`rgba(201,212,228,0.12)`) and text. That is the entire stack.
- No pseudo-elements: `before`/`after` keys are absent on all 48 records at 1440 (checked; 0 hits).
- The open-state answer panel has **no** tint, card, or highlighted background — verified (`panel0` and `p0` bg `rgba(0,0,0,0)` open).

#### Borders, Shadows, Effects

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

#### Interactive state colors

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

#### Canvas / SVG / Lottie colors

None. `svgs/` is empty (meta: 0 svgs), there is no `<canvas>`, `<video>`, `<img>`, or Lottie in this unit. The `+` affordance is a **text glyph**
(`<span aria-hidden="true">+</span>` in Red Hat Mono 24px), colored with `text-fg-muted` = `#939aa6`, not an icon; it "becomes" `x` by CSS
`rotate: 45deg`. Do not replace it with an SVG (its color/size come from `color`/`font-size`).

Related non-visual data: the JSON-LD `FAQPage` script (`docs/qa/assets/faq/jsonld.json`) has no color content.

#### CSS Custom Properties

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

#### Dark/light, transparency, blur

- Permanently dark: `color-scheme: dark` on `html`; no `prefers-color-scheme` rule affects this unit (`custom-css.css` empty, no light variants in any
  class string; the `--bios-light-*` tokens in `styles.json` are unused here). No `meta[name=theme-color]` / `meta[name=color-scheme]` tags.
- Blur: **none.** `backdrop-filter: none` and `filter: none` on all 48 elements (data) and on all sampled live elements.
- Transparency: only the 12% divider. Nothing else has alpha.
- Pixel-verified: the divider renders as `rgb(28, 31, 35)` on `#050608` (`#c9d4e4` at 0.1216 alpha: 5+(201-5)*0.1216 = 28.8, etc.).

### Flags for merge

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

---

# Spacing

### Spacing — FAQ

> Unit `faq` (`#faq`, "Frequently asked questions"), https://ai.bio.xyz/. Sources: `docs/qa/sections/faq/elements.{1440,1024,768,390}.jsonl`
> (paths `r0…` below), `dom.html`, and an isolated-Playwright verification run (widths 1440/1024/900/800/799/768/390/375; open-state
> at 1440/768/390; script + raw output in the scratchpad `faq-spacing/`). All px are **computed** values. Every class string is copied
> verbatim from `cls`. Breakpoint reminder: `phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px`
> (so at **768px `phone:` is on and `tablet:` is off**). Tailwind base `--spacing: .25rem` (`docs/qa/styles.json`), so step *n* = 4n px.

#### Section container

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

#### Component spacing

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

#### Vertical rhythm

1440px, `y` from section top (`r0`), collapsed state — every gap is verified to sum to 793.39:

1. **0 → 96 (96px)** — section `padding-top` (`tablet:py-24`).
2. **96 → 142.4: `h2`, 46.4px** (one line, `leading-[1.16]` × 40px). Grid container `r0.1.0` is the same 46.4px (single row).
3. **142.4 → 198.4 (56px)** — `margin-top` on the list wrapper (`tablet:mt-14`). Not a gap/padding: the heading grid has no bottom spacing. (<800: `mt-10` = 40px.)
4. **198.4 → 199.4 (1px)** — list `border-top` (rgba(201, 212, 228, 0.12)).
5. **Items 0–5 (pitch 83px)**, item tops at y = 199.4 / 282.4 / 365.4 / 448.4 / 531.4 / 614.4. Each item = 28px pad-top + 26px row content + 28px pad-bottom (=82 button) + 0px collapsed panel + 1px `border-b`. There is **no gap/margin between items** — only the shared 1px hairlines.
6. **697.4 → 793.4 (96px)** — section `padding-bottom` (last item's `border-b` ends at 697.4).

Open state (verified by click, 1440): panel height animates 0 → **`p` height** (= wrapped lines × 29.7px + 24px `pb-6`). The answer text starts flush at the button's bottom edge (`p` has no top padding or margin), so title-text-bottom → answer-text-top = 28px button `pb-7` + 1.7px = 29.7px; answer-text-bottom → item hairline = 24px. Measured open heights at 1440 and 768 (clicked; 1024 identical per the collapsed `p` rects in `elements.1024.jsonl`): item 0 **113.06** (3 lines), item 1 **142.75** (4), item 2 **113.06** (3), item 3 **83.4** (2), item 4 **113.06** (3), item 5 **83.4** (2). At 390 (366px wide `p`): **202.13 / 261.5 / 231.8 / 142.8 / 202.13 / 142.8** (6/8/7/4/6/4 lines). Item 0 open at 1440 → item 196.06, section **906.45** (= 793.39 + 113.06); items 0+1 open → section **1049.20**. At 768 item 0 open → 766.86; at 390 → 935.91. Items open **independently** (opening item 1 did not close item 0; both `aria-expanded="true"`); closing both returns exactly to the base height. Icon: `rotate-45` (CSS `rotate: 45deg`, not `transform`), layout box unchanged (14.4×24), only the visual bbox grows to ~27.2px.

Timing that affects layout: panel `transition: grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)` (`duration-300 ease-out`); icon `transition-property: transform, translate, scale, rotate; 0.3s` (`ease-out`); button `transition-colors` 0.15s cubic-bezier(0.4, 0, 0.2, 1). Hover produces **no** computed-style change (`hover.json`).

#### Spacing scale detected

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

#### Responsive spacing changes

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

#### Sizes that behave like spacing

- **Fixed:** none of substance. No `w-*`/`h-*`/`min-h-*`/`aspect-*` utilities exist in the unit; `w-full` on the wrapper and button are the only sizing classes. Icon box is font-derived.
- **Icon "+" box** 14.4 × 24px: derived from `text-2xl` (24px) + `leading-none` (line-height 24px) + Red Hat Mono advance (0.6em = 14.4px). `shrink-0` keeps it from squeezing; it sits flush right (x = wrapper right − 14.4, e.g. 1409.6 at 1440). It defines the 26px minimum row height (2px margin + 24px). Do not hard-code a width/height on it — use the font metrics (Red Hat Mono/`font-mono`); if the stand-in font's advance differs, the box just changes width slightly with no layout impact.
- **Title `span`:** no width class, `display:block`; its wrap width is *derived* (`wrapper − 24px gap − 14.4px icon`). Its 24.3px height = `text-headline-3` line-height (1.35 × 18px). Item heights therefore follow the clone's typography tokens — the builder's `text-headline-3` MUST yield 24.3px line-height, or item pitch drifts from 83/75.
- **Answer `p`:** `max-w-[68ch]` (811.512px @ Geist 18px) is a **derived measure — keep `68ch`, do not hard-code 811.5px**. Line-height 29.7px (`text-body-lg`, 1.65 × 18px) drives panel height: lines × 29.7 + 24.
- **Panel height:** derived — `grid-rows-[0fr]` ↔ `grid-rows-[1fr]` with `overflow-hidden` child. Never set a px/`max-height` on it; opening must push everything below down by the natural content height (see measured values above).
- **Heading column width:** derived from `grid-cols-2` minus gap (`(wrapper − gap)/2`: 672 @1440, 464 @1024, 394 @900, 344 @800). This is what triggers the 1024 wrap, so keep the 2-col grid (with one child) instead of `max-w` on the heading, or the wrap point will move.
- **Hit targets:** the entire button (`w-full`, full wrapper width × 82/74/96.6px) is the click target, `cursor-pointer`; there is **no** inset/negative-inset hit area and no separate target for the icon.
- **Focus ring (no layout impact):** `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-bg` → computed `box-shadow: rgb(5, 6, 8) 0 0 0 2px, rgb(255, 255, 255) 0 0 0 4px` (verified with keyboard Tab at 1440); `outline` is removed. The ring extends 4px outside the button box, i.e. into the section's horizontal padding (16px / 12px), so it is not clipped.

#### Tailwind mapping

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

### Flags for merge

- **Token utilities missing from the clone:** the source uses theme utilities `text-headline-1`, `text-headline-1-lg`, `text-headline-3`, `text-body-lg`, `text-fg`, `text-fg-muted`, `text-fg-secondary`, `border-border-default`, `ring-offset-bg`. A grep of `clone/src` finds none of them (the clone's globals define `bios-*` colours only). Layout depends on their **line-heights**: headline-1 = 40px/46.4px (≥800) and 30px/34.8px (<800) (the `leading-[1.16]` class is also explicit), headline-3 = 18px/24.3px (1.35), body-lg = 18px/29.7px (1.65). Typography/colors agents must define them (or the builder must inline px) — otherwise item pitch (83/75px) and panel heights won't match. Colours seen: border `rgba(201, 212, 228, 0.12)`, title `rgb(201, 212, 228)`, icon `rgb(147, 154, 166)`, answer `rgb(147, 154, 166)`, ring offset `rgb(5, 6, 8)`.
- **Layout dimension:** at ≥800px the heading sits in a 2-col grid but it is the only child — the right column is empty, and the list is a full-width sibling *below* the grid (not beside the heading). The 1024 height increase is heading wrap only (explained above). Don't "fix" it by giving the heading `max-w-none`.
- **Components/behaviour (verified while measuring):** multiple items can be open simultaneously; each toggles independently; open = panel `grid-rows-[1fr]` + icon class `rotate-45` (the "+" glyph is not swapped); `aria-expanded` flips `"false"` → `"true"`. Icon rotation uses the CSS `rotate` property (Tailwind v4), so `getComputedStyle(...).transform` stays `none`. Keyboard focus ring measured; hover changes nothing.
- **Not verified:** wrapper centring above a 1472px viewport (derived from `max-w-[1440px] mx-auto` only); the 800–1023 band was measured only at 800 and 900 (px 32, heading columns 344/394px, both wrap to 2 lines).
- **RECON check:** the `grid-template-rows: 0fr ↔ 1fr` mechanism claimed in the unit brief (`docs/RECON.md` itself not read) is confirmed (`grid-rows-[0fr]` / `grid-rows-[1fr]`, transition `grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)`). The panel is hand-rolled — no `data-state` / `data-radix-*` attributes were present.

---

# Components, Content & Behavior

### Components — FAQ (`#faq`)

> Section: `<section id="faq" aria-labelledby="faq-title">`, page y 8386–9179 @1440 (h 793.4). Heading + 6-row accordion, all collapsed on load.
> Everything below was measured live on https://ai.bio.xyz/ with isolated headless Chromium (Playwright; `window.innerWidth` asserted 1440 / 1024 / 768 / 390) on top of `docs/qa/sections/faq/*`. Scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-components/s1…s6.mjs`.
> Extracted data: `docs/qa/assets/faq/jsonld.json` (raw `FAQPage` JSON-LD, byte-exact), `docs/qa/assets/faq/jsonld-organization.json` (the page-level `Organization` JSON-LD, not part of this unit — see Flags).

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| `Faq` (section shell: `<section id="faq">`, JSON-LD `<script>`, heading grid, list wrapper) | Section / layout | Plain elements, server component | `items: FaqItem[]` (imported from `content.ts`) | No |
| `FaqJsonLd` (the `<script type="application/ld+json">`, **first child of the section**) | Structured data | Plain `<script dangerouslySetInnerHTML>` built from the same `items` array (all 6 Q/A verified identical to the DOM text) | `items` | No |
| Heading `<h2>` with `<span id="faq-title">` | Heading | Plain `<h2>`; the `id` sits on an inner `<span>`, and the `<section>` points at it via `aria-labelledby` | text | No |
| `FaqItem` × 6 (row = bordered `<div>` wrapping button + panel) — ONE component, mapped over data | Disclosure / accordion row | **Hand-rolled** (see next section). Native `<button>` + `role="region"` panel, animated with `grid-template-rows` 0fr↔1fr | `index: number`, `question: string`, `answer: string` | **Yes** — owns `open` boolean (`useState(false)`), the only client code in the unit |
| `+` / `×` affordance (`<span aria-hidden>` inside each button) | Decorative glyph | Plain `<span>`; **same `+` character rotated 45deg via CSS `rotate`** — there is no swapped glyph and no SVG | `open` (from parent) | (inside `FaqItem`) |

Repeated-item data (verbatim, `content.ts`):
```ts
export const faqItems = [
  { question: 'What is BIOS?', answer: '…' },  // 6 entries — exact strings in "Content (verbatim)" below
] as const;
```
No links, images, icons or SVGs exist in this unit (`<a>` count inside `#faq` = 0; `svgCount` = 0; the answers that mention `chat.bio.xyz`, `index.bio.xyz` and "the contact page" are **plain text, not anchors**).

#### shadcn / Radix detection

- **Result: hand-rolled. Not Radix, not shadcn.** Evidence: zero `data-*` attributes anywhere in the unit (checked on all 6 buttons + 6 panels: `dataAttrs: []`), no `data-state` / `data-orientation` / `data-radix-*` / `cmdk-*` / `vaul-*`, no `hidden` / `inert` / `aria-hidden` on panels, no `aria-disabled`, no heading wrapper around the buttons. State is carried only by `aria-expanded` on the button plus a swapped Tailwind class on the panel and icon.
- **Recommendation: replicate hand-rolled**, do NOT use `radix-ui` `Accordion`/`Collapsible`, because: (1) Radix `Accordion.Trigger` must sit inside an `Accordion.Header` (renders an `<h3>`) — the source has no heading around the buttons, which would change the DOM/outline; (2) Radix `Content` sets `hidden` and `data-state` on closed panels and animates height through `--radix-accordion-content-height` keyframes — the source instead keeps the panel mounted and un-`hidden` and animates a CSS grid track, which needs `forceMount` + overrides to imitate; (3) Radix Accordion `type="single"` closes siblings — the source is independent per row (equivalent to `type="multiple"`). A 30-line component matches the source exactly with less risk.
- If someone insists on Radix later: `Accordion type="multiple"` with `forceMount` on `Content`, `asChild` on the header to drop the `<h3>`, and CSS `grid-rows` driven by `[data-state]`. Not recommended.

#### DOM structure (verbatim)

Order and nesting (tag / key attributes), unchanged across all four viewports (same 48 elements, same paths at 1440/1024/768/390):

```html
<section id="faq" aria-labelledby="faq-title"
         class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
  <script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[…]}</script>  <!-- r0.0, no attrs other than type; first child -->
  <div class="mx-auto w-full max-w-[1440px]">                                                                        <!-- r0.1 -->
    <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">       <!-- r0.1.0 (note trailing space in class) -->
      <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">
        <span id="faq-title">Frequently asked questions</span>
      </h2>                                                                                                           <!-- r0.1.0.0 ; second grid column is EMPTY (only child) -->
    </div>
    <div class="mt-10 border-t border-border-default tablet:mt-14">                                                   <!-- r0.1.1 : the list -->
      <!-- ×6, i = 0..5 -->
      <div class="border-b border-border-default">                                                                    <!-- r0.1.1.i : row -->
        <button type="button" id="faq-button-{i}" aria-expanded="false" aria-controls="faq-panel-{i}"
                class="flex w-full cursor-pointer items-start justify-between gap-6 py-6 text-left text-headline-3 font-light text-fg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg tablet:py-7">
          <span>{question}</span>
          <span class="mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out {open ? 'rotate-45' : ''}" aria-hidden="true">+</span>
        </button>
        <div id="faq-panel-{i}" role="region" aria-labelledby="faq-button-{i}"
             class="grid transition-[grid-template-rows] duration-300 ease-out {open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}">
          <div class="overflow-hidden">
            <p class="max-w-[68ch] pb-6 text-body-lg text-fg-secondary">{answer}</p>
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
```

- **Exact class strings that change with state** (measured by reading `getAttribute('class')` before/after a click):
  - closed icon: `"mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out "` (trailing space — the source is a template literal with an empty conditional)
  - open icon: `"mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out rotate-45"`
  - closed panel: `"grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[0fr]"`
  - open panel: `"grid transition-[grid-template-rows] duration-300 ease-out grid-rows-[1fr]"`
  - Button classes never change with state; only `aria-expanded` flips `"false"` ↔ `"true"`.
- **ARIA wiring:** section = named region (`aria-labelledby="faq-title"` → the `<span>` inside the `<h2>`; accessible name "Frequently asked questions"). Each button `aria-controls` its panel id; each panel is `role="region"` with `aria-labelledby` pointing back at its button. `+` glyph is `aria-hidden="true"`. No `aria-live`. Accessible-tree snapshot (Playwright `ariaSnapshot`): `button "<question>"` gains `[expanded]` when open.
- **Source quirk (measure, don't assume):** closed panels are **not** `hidden`/`inert`/`aria-hidden` — the `<p>` has `visibility: visible; opacity: 1` and is present in the accessibility tree while collapsed (all 6 answers are announced/readable by AT even when closed). It is visually clipped only by the 0-height grid track + `overflow-hidden`. The `<p>` retains its full natural height inside (`pH` = 113.06 etc. while the panel is 0). Replicate as-is for parity; adding `inert` to the closed `.overflow-hidden` div would be a harmless a11y improvement (nothing inside is focusable) but is a deviation — decide at merge.
- **Focusable order:** the only tabbable elements inside `#faq` are the 6 buttons, in DOM order (`faq-button-0` → `…-5`); no `tabindex` attributes anywhere; panels/paragraphs are not focusable. Tab from `faq-button-5` proceeds to the next section's first link (`A: "Read the skill"`, then `A: "Try BIOS"` — the footer-unit CTAs). Shift+Tab from `faq-button-0` goes to the previous section's last link (a `text-body … underline` blog link).
- **`<a>` vs `<button>`:** all six triggers are `<button type="button">`. There are no `href`s in this unit.

#### Interaction states — measured, not assumed

Trigger for every state below = click (or Enter/Space when the button has keyboard focus). Native `<button>` semantics; there is no custom key handler.

| Element | State | Trigger | Resulting change | Duration / easing / delay |
|---|---|---|---|---|
| Row (any of 6) | **Closed (default, all rows on load)** | initial | `aria-expanded="false"`; panel `grid-rows-[0fr]` (computed `grid-template-rows: 0px`, panel height 0); icon un-rotated (`rotate: none`, glyph `+`) | — |
| Row | **Open** | click / Enter / Space on the button | `aria-expanded="true"`; panel class → `grid-rows-[1fr]` (track grows to the paragraph's natural height, e.g. `113.062px` for item 0 @1440); icon gains class `rotate-45` → computed `rotate: 45deg` so the `+` glyph reads as `×` (verified visually in screenshot: same glyph, rotated). Text colors do **not** change (button `rgb(201, 212, 228)`, icon `rgb(147, 154, 166)`, `<p>` `rgb(147, 154, 166)` in both states); border/background unchanged | **Panel:** `transition-property: grid-template-rows; duration 300ms; timing cubic-bezier(0, 0, 0.2, 1)` (= Tailwind `ease-out`); delay 0. **Icon:** `transition-property: transform, translate, scale, rotate; duration 300ms; cubic-bezier(0, 0, 0.2, 1)`; delay 0 (actually animates the `rotate` property — `getAnimations()` reports `transitionProperty: "rotate"`). Both start on the same frame |
| Row | **Closing** (click on an open row) | click / Enter / Space | reverse of the above, same 300 ms ease-out (rotation 45deg → `none`, height back to 0) | 300 ms, same curve |
| Rows relative to each other | **Multi-open** | click row A then row B | **Independent.** Clicking item 1 while item 0 is open leaves item 0 open (`aria-expanded` read: `true,true,false,false,false,false`); clicking item 1 again closes only item 1. All 6 can be open at once. No auto-close, no "at least one open" rule | — |
| Button | **Hover** | pointer over the whole 1408 px-wide button | **No visible change.** `hover.json`: `NO visible computed-style change`; independently re-measured after 400 ms hover: button `color rgb(201, 212, 228)`, bg `rgba(0, 0, 0, 0)`, icon color `rgb(147, 154, 166)`, row bg transparent, row border-bottom `rgba(201, 212, 228, 0.12)`, opacity 1. Only `cursor: pointer` | `transition-colors` present on the button (150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`) but nothing animates because no color differs. Clone must NOT invent a hover color |
| Button | **`:focus-visible`** (keyboard Tab) | Tab / Shift+Tab into the button | outline suppressed (`outline-style: none`), replaced by Tailwind ring: computed `box-shadow: rgba(0,0,0,0) 0 0 0 0, rgba(0,0,0,0) 0 0 0 0, rgb(5, 6, 8) 0px 0px 0px 2px, rgb(255, 255, 255) 0px 0px 0px 4px, rgba(0,0,0,0) 0 0 0 0` = 2 px page-bg-colored offset gap (`ring-offset-2`, offset color `bg` = `#050608`) then a 2 px **white** ring (`ring-2 ring-white`) → outer edge 4 px outside the button box. The button box is the full row width (x 16 → 1424 @1440), so the ring is a wide white rectangle (x 12 → 1428, h 82 + 8) as seen in screenshot | box-shadow set with the button's `transition-colors` list (which doesn't include `box-shadow`) → effectively instant |
| Button | **Mouse-click focus** | mouse click | `:focus-visible` is **false** → no ring; `box-shadow: none` (browser heuristic for `<button>`; standard) | — |
| Button | **Keyboard: Enter, Space** | Enter / Space with focus | toggle exactly like a click (measured: Enter → `true,…`; Space → `false,…`) | 300 ms |
| Button | **Keyboard: Arrow ↓, Home, End, Escape** | keys | **Not handled.** Focus stays on the same button after ArrowDown/Home/End (page merely scrolls via native key behavior); Escape does not close an open row (`aria-expanded` stayed `true`). No roving tabindex. Tab order is the plain DOM order above | — |
| Section / page | **State mirroring / persistence** | any toggle | None: `location.href`/hash unchanged, no other DOM on the page reflects the state, nothing stored (no autoplay, no timers, nothing pauses) | — |

**Layout effect of opening (verified at every viewport)** — opening row N adds exactly the paragraph's natural height to the section; rows below shift down (no overlap, no scroll jump). Row heights are unchanged by open state.

| Quantity | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|
| Section height, all closed | 793.39 | 839.78 | 653.80 | 733.78 |
| + item 0 open | 906.45 | 952.84 | 766.86 | 935.91 |
| + items 0 and 1 open | 1049.20 | 1095.59 | 909.61 | 1197.41 |
| All 6 open | 1442.08 | 1488.47 | 1302.48 | 1916.84 |
| Closed row (button + 1px border-b) | 83 | 83 | 75 | 75 (96.6 + 1 = 97.6 for the two rows whose question wraps to 2 lines) |
| Button height (py-7/py-6 + icon block 26 = mt-0.5 2 + 24) | 82 | 82 | 74 | 74 / 96.59 for rows 3 and 4 |
| Panel height when open, items 0–5 | 113.06, 142.75, 113.06, 83.38, 113.06, 83.38 | same as 1440 | same as 1440 | 202.13, 261.50, 231.81, 142.75, 202.13, 142.75 |
| `<p>` width | 811.5 (capped by `max-w-[68ch]` = 811.512px) | 811.5 | 744 (fills container, below the cap) | 366 |

(Panel height = `<p>` height = lines × 29.7 px line-height + 24 px `pb-6`; 3 lines = 113.06, 4 = 142.75, 2 = 83.38, 6 = 202.13, 7 = 231.81, 8 = 261.50.)

**Why root height rises 793 → 840 from 1440 to 1024** (answers the unit brief): at ≥800 px the header grid is `tablet:grid-cols-2` with the `<h2>` as its only child, so the heading lives in the left column only. At 1440 the column is 672 px wide and "Frequently asked questions" (40 px, 531.3 px wide) fits on one line (h 46.4). At 1024 the column is 464 px, the heading wraps to two lines (h 92.8) → +46.4 px = 839.78 − 793.39 ✓. Below 800 px (768, 390) the grid is single-column: heading is 744 / 366 px wide at 30 px type (`text-headline-1` base; `tablet:text-headline-1-lg` = 40 px only from 800 px), so it fits on one line at 768 (h 34.8) and wraps to two at 390 (h 69.6). Section vertical padding: 96 px (≥800), 64 px (390–799).

#### Animation / canvas / Lottie / SVG-motion analysis

There is **no canvas, Lottie, SVG-motion, scroll-reveal or autoplay** in this unit (`anims.json`: no running animations, no keyframes; `document.getAnimations()` scoped to `#faq` = 0 at rest; no element has opacity ≠ 1; no reveal/motion `data-*` attributes; `custom-css.css`: "no custom-class rules found"). The only motion is two CSS transitions fired on click:

1. **Panel height — CSS grid-track transition (RECON claim verified).** `.grid` wrapper with `transition: grid-template-rows 0.3s cubic-bezier(0, 0, 0.2, 1)`; class swap `grid-rows-[0fr]` ↔ `grid-rows-[1fr]`; inner `.overflow-hidden` child is the grid item (its `overflow:hidden` gives it an automatic min-size of 0 so the 0fr track can collapse fully). Interpolation is in Chromium's native `grid-template-rows` track interpolation (px values in between). Measured on item 3 (closing, 83.38 px → 0): t=33 ms 67.5 · 66 ms 46.6 · 100 ms 32.0 · 133 ms 21.3 · 166 ms 13.4 · 200 ms 7.7 · 233 ms 3.7 · 266 ms 1.3 · 300 ms 0.1 · 333 ms 0. Opening is the mirror (measured on item 0: 113.06 px reached at ~300 ms). The `pb-6` padding is inside the clipped child so it is revealed/hidden along with the text, no separate padding animation.
2. **Icon rotation.** `rotate: 45deg` on open (Tailwind v4 `rotate-45` compiles to the standalone `rotate` property, NOT `transform: rotate()` — computed `transform` stays `none`, computed `rotate` is `45deg`). Measured open samples (ms → deg): 11 → 8.6 · 44 → 19.9 · 78 → 27.7 · 110 → 33.5 · 144 → 37.8 · 177 → 40.9 · 211 → 43.0 · 244 → 44.3 · 278 → 44.9 · 311 → 45. Closing: 45 → 36.4 (33 ms) → 25.1 (66) → 17.3 (100) → 11.5 (133) → 7.2 (166) → 4.1 (200) → 2.0 (233) → 0.7 (266) → 0.07 (300) → `none`. Transform origin = element center (7.20 px 12 px on the 14.41 × 24 px glyph box), so the `+` pivots in place into `×`.

**Reproduction recipe (React + Tailwind v4, ports verbatim):**
```tsx
'use client';
const [open, setOpen] = useState(false);            // per-row, independent
<button aria-expanded={open} aria-controls={`faq-panel-${i}`} id={`faq-button-${i}`} onClick={() => setOpen(o => !o)} …same classes…>
  <span>{question}</span>
  <span className={`mt-0.5 shrink-0 font-mono text-2xl leading-none text-fg-muted transition-transform duration-300 ease-out ${open ? 'rotate-45' : ''}`} aria-hidden="true">+</span>
</button>
<div id={`faq-panel-${i}`} role="region" aria-labelledby={`faq-button-${i}`}
     className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
  <div className="overflow-hidden"><p className="max-w-[68ch] pb-6 text-body-lg text-fg-secondary">{answer}</p></div>
</div>
```
- `ease-out` in Tailwind v4 = `cubic-bezier(0, 0, 0.2, 1)` (matches measured). Do not substitute `ease` or `ease-in-out`.
- **Resize:** nothing is JS-measured, so resize is free — open panels re-flow with the container (line counts at each viewport are in the table above).
- **`prefers-reduced-motion: reduce`:** measured with `reducedMotion: 'reduce'` emulation — panel and icon durations remain `0.3s`; the source has no `motion-reduce:` variants and no global reduced-motion override. Parity = keep as is. (Optional improvement: add `motion-reduce:transition-none` to both; flagged, not in source.)
- **Off-screen:** no observers/timers; nothing to pause.

#### Content (verbatim)

All copy in DOM order. The visible DOM text matches the JSON-LD `FAQPage` exactly for all 6 pairs (string-equal, checked with `textContent`). Only the H2 and the six questions are visible by default; the six answers are visible only when the row is open (present in the DOM the whole time).

- Section `aria-labelledby="faq-title"` (accessible name "Frequently asked questions"); no `aria-label` strings on anything else; no `alt`, `title`, tooltip or `placeholder` text in the unit; no hrefs.
- **H2:** `Frequently asked questions`

| # | Button id / panel id | Question (button text) | Answer (`<p>` text — hidden until open) |
|---|---|---|---|
| 0 | `faq-button-0` / `faq-panel-0` | What is BIOS? | BIOS is an AI platform for drug discovery. From a single prompt it reads the literature, designs candidate protein binders with state-of-the-art models, filters them down to the most promising, and helps take them into the lab. |
| 1 | `faq-button-1` / `faq-panel-1` | How does BIOS design a binder? | Three generative models (RFdiffusion3, BoltzGen, and PXDesign) propose candidates, then six orthogonal filters — structural confidence, cross-model agreement, physics energetics, selectivity, molecular dynamics, and developability — cut roughly a hundred designs down to the ten most likely to work. |
| 2 | `faq-button-2` / `faq-panel-2` | Which models and tools does BIOS use? | BIOS runs open models including RFdiffusion3, Boltz-2, ESMFold2, mmseqs2, and Foldseek, all catalogued on the BIO Index (index.bio.xyz). It also exposes bioinformatics databases, image segmentation, and target-analysis tools inline. |
| 3 | `faq-button-3` / `faq-panel-3` | How long does a design run take, and what does it cost? | A typical run turns about a hundred candidate designs into a shortlist of ten in roughly 35 minutes for about $8 of compute. |
| 4 | `faq-button-4` / `faq-panel-4` | Can I use BIOS as a literature research agent? | Yes. BIOS plans a research question into steps, searches papers, patents, clinical trials, and biology databases, runs the analysis, and returns one cited answer you can question and refine — then proposes new directions to explore. |
| 5 | `faq-button-5` / `faq-panel-5` | How do I get started with BIOS? | You can start chatting with BIOS at chat.bio.xyz. For partnerships, demos, or research collaborations, reach the team through the contact page. |

Typographic details that must be copied byte-for-byte: the dashes in answers 1 and 4 are **em dashes `—` (U+2014) with a normal space on each side** (3 in total: two in answer 1, one in answer 4); no smart quotes or non-breaking spaces; the `+` icon glyph is the ASCII plus `U+002B`.

**JSON-LD (`#faq > script[type="application/ld+json"]`, first child of the section)** — saved raw at `docs/qa/assets/faq/jsonld.json` (1997 chars / 2003 bytes, compact, no whitespace). Shape: `{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":<question>,"acceptedAnswer":{"@type":"Answer","text":<answer>}}, … ×6]}` — key order `@context`, `@type`, `mainEntity`; each `Question` has `@type`, `name`, `acceptedAnswer`; `Answer` has `@type`, `text`. The 6 `name`/`text` strings are identical to the table above. Generating it in the clone with `JSON.stringify({...})` from the same `faqItems` array yields the same compact form (em dashes emitted literally, not `—`, as in the source).

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| — (no images, icons, inline SVGs, fonts beyond the site fonts, videos, canvases in this unit) | — | n/a (`svgCount: 0`, `svgs/` empty; `icons.tsx` not needed) | — | — |
| `docs/qa/assets/faq/jsonld.json` | Source of truth for the JSON-LD `<script>` | in `docs/qa/assets/faq/` (extracted) | — | — |
| `docs/qa/assets/faq/jsonld-organization.json` | Page-level `Organization` JSON-LD (lives in `<body>` child idx 3, **not** inside `#faq`) | extracted for the layout/global owner | — | — |

Fonts used by this unit (already in the clone): h2 `twkEverett` → `font-heading` (stand-in Space Grotesk); questions/answers Geist (`font-sans`); `+` glyph Red Hat Mono (`font-mono`).

#### Suggested file/component breakdown

```
clone/src/components/sections/faq/
  index.ts            // export { Faq } from './Faq'
  Faq.tsx             // SERVER component: <section id="faq" aria-labelledby="faq-title" …>, <FaqJsonLd/>, header grid + <h2><span id="faq-title">, list wrapper mapping faqItems → <FaqItem index question answer/>
  FaqItem.tsx         // "use client" — the ONLY client file. useState(false); button + panel exactly as in the recipe above
  FaqJsonLd.tsx       // server: <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify({…faqItems})}}/> — must render as the section's first child
  content.ts          // faqItems: readonly {question, answer}[] — the 6 verbatim pairs
```
- **Client boundary:** put `"use client"` on `FaqItem.tsx` only (state is per row and rows do not coordinate, so no shared parent state/context is needed). The section, heading, list wrapper and JSON-LD stay server-rendered, which also keeps the JSON-LD and (collapsed) answer text in the initial HTML for crawlers, as in the source.
- Use deterministic index-based ids (`faq-button-${i}`, `faq-panel-${i}`) passed from the server map — do **not** use `useId()` (would not match the source ids and could differ between SSR/CSR). `faq-title` is a fixed id.
- Do not add `hidden`/`inert`/`data-state`; do not add a hover style, Escape/arrow handling, URL/hash sync or auto-close-others behavior — the source has none.

### Flags for merge

1. **Class tokens the clone does not define yet** (typography/colors/spacing agents must resolve): `text-headline-1` (→ 30 px / lh 34.8 px computed at <800 px), `tablet:text-headline-1-lg` (→ 40 px / lh 46.4 px; note `leading-[1.16]` in the class string wins the line-height), `text-headline-3` (→ 18 px / weight 300 explicit via `font-light` / lh 24.3 px), `text-body-lg` (→ 18 px / weight 400 / lh 29.7 px), `text-fg` (`rgb(201, 212, 228)`), `text-fg-muted` (`rgb(147, 154, 166)`), `text-fg-secondary` (`rgb(147, 154, 166)` — same value as muted), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` / page background (`rgb(5, 6, 8)`). `grep` of `clone/src/app/globals.css` finds none of the `headline-*`/`body-lg`/`fg-*`/`border-default` utilities; the clone has `text-bios-*`/`border-bios-*` equivalents instead — either alias or translate to those tokens, but keep the computed values above.
2. **Heading font:** the `<h2>` class string has no font class yet computes `twkEverett`; the clone needs `font-heading` explicitly on the `<h2>` (or a base rule). Questions and answers compute **Geist** (`font-sans`), not the heading font.
3. **Layout agent:** the header grid's second column at ≥800 px is empty (only the `<h2>` child); the h2 is column-1-only, which is what makes it wrap at 1024 (see the explanation above). Trailing space in the grid `class` (`"… lg:gap-x-16 "`) is meaningless.
4. **Source a11y quirk kept for parity:** collapsed answers are neither `hidden` nor `inert` nor `aria-hidden` (they stay in the accessibility tree). Decide at merge whether to keep parity (my default) or add `inert` to the closed `.overflow-hidden` wrapper. No visual impact either way.
5. **Not in source (do not add):** hover color change, Escape/Arrow/Home/End handling, `prefers-reduced-motion` override, scroll reveal, URL state. Optional deviation only if the owner wants: `motion-reduce:transition-none` on panel + icon.
6. **Cross-unit facts discovered:** (a) a page-level `Organization` JSON-LD sits in `<body>` (saved to `docs/qa/assets/faq/jsonld-organization.json`; `name` "BIOS", `url` https://ai.bio.xyz, `logo` https://ai.bio.xyz/bio-logo.svg, `sameAs` bio.xyz / chat.bio.xyz / index.bio.xyz / openlabs.bio.xyz) — belongs to app layout/metadata, not this section; (b) tab order continues from `faq-button-5` into the footer unit's first links ("Read the skill", "Try BIOS"); (c) `<title>` is "BIOS · Design new medicines from a prompt", `<html lang="en">`, body background `rgb(5, 6, 8)`.
7. **`docs/RECON.md` claim verified, with a correction of detail:** the panel does animate via `grid-template-rows: 0fr ↔ 1fr` (300 ms, `cubic-bezier(0, 0, 0.2, 1)`); the `+` does **not** swap to `−` — it is the same `+` glyph rotated 45° via the standalone CSS `rotate` property (Tailwind v4 `rotate-45`), rendering as `×`. RECON lists root y 8373 / h 840 (a different viewport than the 1440 shot); measured here: 8386 / 793.4 @1440, 8505 / 839.8 @1024.
8. **Nothing unverified** in this dimension. Not measured: mid-transition behavior when clicking a row while its own transition is in flight (standard CSS transition retargeting, no JS involved, so no special handling expected).

---

## Screenshot Reference
`docs/qa/sections/faq/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
