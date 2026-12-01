# footer — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/footer/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/footer/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
1. **Pentagon palette — DECISION: replicate the source hook exactly.** Implement the palette as the source does (`localStorage["bios-theme"]` → else `prefers-color-scheme`, ignoring `html[data-theme]`; subscribe to `change`; initial pre-hydration state "dark"). Both palettes must exist. This keeps clone-vs-live identical for both OS settings; the reference shots (`shot-*-r1.png`, `svgs/0.svg`) are the *light-preference* variant because headless Chromium defaults to light, so the pixel diff must be run with the default (light) color scheme. Do NOT hard-code dark. The canvas is unaffected (always dark).
2. **Canvas is ambient, not pointer-reactive** (settled by three agents). Its size equals the stage: 1408×688 @1440, 992×688 @1024, 744×480 @768, 366×480 @390 (backing ×dpr, cap 2). Ignore RECON's "~992×688".
3. **Animation-activity hook:** the footer calls it with DEFAULTS (IntersectionObserver threshold 0), not `{ amount: 0.2 }`. Create a unit-local `use-animation-activity.ts` inside `sections/footer/`; do NOT import from `sections/vision/` or any other unit's folder (those are in flight; cross-unit imports are not allowed).
4. **CSS goes in the unit stylesheet, not globals.css.** Where the components fragment says "add to `globals.css` or a `footer.css`", use `footer.css` (`--cc-stage-bg/fg`, `.cc-stage`, `.cc-pixel-grid { mix-blend-mode: screen }`; skip the `[data-theme="light"]` rule). The shared foundation (type utilities incl. `text-body-lg`, `text-fg*`, `bg-bg`, `border-border-default`, `text-green`, `--cc-*` excluded) already exists in globals.css.
5. **Breakpoints:** 768px is BELOW `tablet:` (800px). r1 heights are 896 (≥1024) / 864 (800–1023) / 624 (390–799) / 600 (<390); the site footer is `flex-col` below `lg` and row from `lg` (≥1024). The r1 "drops below 1024" statement in the unit brief was wrong; the spacing/layout fragments have the measured values.
6. **The 11 invisible analytics `click` listeners on the footer anchors are not replicated.** Hrefs/targets/rels are verbatim; "Vision" is the absolute `https://ai.bio.xyz/blog/introducing-bios`; the "BIOS home" logo link → `/`.
7. Testing hooks to keep: `data-animation-active` on the visuals wrapper and `data-animation-canvas="closing-cta"` on the canvas. In headless QA, wait ≥1 s after a scroll before asserting activity (IO callbacks arrive late).
8. The footer `<footer>` element is the 13th child of `<main>` and is part of this unit's three roots: `ApiCta` (r0), `ClosingCta` (r1), `SiteFooter` (r2) render as a fragment in that order with no wrapper element.

## Flags collected from dimension agents

### Layout agent
1. **Theme-dependent SVG colours (Colors agent, blocking decision).** The pentagon SVG's colours come from `useBiosTheme()`, which reads `localStorage["bios-theme"]` else **`prefers-color-scheme`** (initial state `"dark"`), *not* `<html data-theme>` (which is `"dark"` for everyone). Verified: with `colorScheme:'light'` (the extraction environment — hence `svgs/0.svg`, all QA screenshots): edges `#3d3d3d`, glance-gradient stops `#0a0a0a` (invisible on the dark stage); with `colorScheme:'dark'`: edges `#939AA6` (`ETCHED_MUTED`), glance stops `#ffffff` (visible sweep). The extracted `svgs/0.svg` therefore holds the **light-pref** values. Recommendation: implement the same tiny hook (initial `"dark"`, effect reads `localStorage["bios-theme"]` → `matchMedia`) so both cases work, and run the pixel-diff QA under `colorScheme:'light'` to match the screenshots. All other colours in the SVG (`rgba(142,220,135,…)`) are theme-independent. The canvas uses `html[data-theme]` (dark values α 0.10/0.15).
2. **CSS not yet in `clone/`**: `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s }`, `.cc-pixel-grid { mix-blend-mode: screen }` and the vars `--cc-stage-bg: var(--bios-color-ink)` (#050608) / `--cc-stage-fg: var(--bios-color-fg)` (#c9d4e4) (light-theme values `#c8e8b8` / `#0a0a0a`, `.cc-pixel-grid{mix-blend-mode:multiply;opacity:.92}` — only if the clone ever supports light). `grep cc-stage clone/src/app/globals.css` finds nothing. Existing tokens confirmed present: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `border-border-default`, `bg-bg`, `text-green`/`bg-green`.
3. **Utility defaults matter for exact px** (Typography/Spacing agents): r0 h2 overrides line-height/tracking (`leading-[1.16] tracking-normal` → 46.4px/34.8px, no letter-spacing) while r1 h2 uses the utility defaults (`text-headline-1`: lh 1.1 → 44px/33px, ls −0.02em → −0.8/−0.6px). `text-label-mono` gives 11px / lh 1.3 (14.3px) / ls 0.14em (1.54px); the footer column labels/© lines repeat it as `tracking-[0.14em]`. The "by" span overrides to `leading-none` (11px line box).
4. **Footer wordmarks**: `BiosWordmark` (`h-5 w-auto`, currentColor, text-white) and `BioWordmark` (`h-3.5 w-auto`, `text-green`) in `clone/src/components/icons.tsx` have path data identical to svgs 1/2 — reuse; `aria-label` values must be "BIOS" / "Bio" and the parent links "BIOS home" / "by Bio".
5. **Href mapping at build time** (per common brief): `/developers`, `/blog`, `/agent-harness-atlas`, `/contact`, `/` → `https://ai.bio.xyz/…` unless the route exists in the clone; external links keep `target="_blank" rel="noreferrer"`.
6. **Non-determinism for QA**: canvas trails use `Math.random`; SMIL time depends on when the section first became active (paused at t=0 until first in view; the QA screenshots were taken after a scroll pass so the pentagon is mid-rotation and packets are mid-flight). Compare the stage with the canvas/SVG regions masked, or freeze SMIL at t=0.
7. **[UNVERIFIED]** real-GPU frame rate of the canvas (source caps at ≥33 ms/frame; headless software rendering measured 15–18 fps at 1440, 30 fps at 390). `prefers-reduced-motion` behaviour taken from source (not driven in a browser). The 800–1023 numbers were measured at 800/900/1023 (not 1024-adjacent step 1px) — the `lg:` cut is 1024 per compiled CSS.
8. Scratch probes are in `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/footer-layout/` (probe1–5, theme, tab, chain, reveal; `chunk-*.js` are the site's JS, not for the clone).

### Typography agent
1. **Missing shared utility `text-body-lg`.** The other units' drop-in block defines `text-headline-1`, `text-headline-1-lg`, `text-body`, `text-label-mono` but not `text-body-lg` (18px, `line-height: var(--tw-leading,1.65)`), which the API lead paragraph needs (the `leading-[1.72]` override then gives 30.96px). None of these utilities exist in `clone/src/app/globals.css` yet — whoever merges must add them once (block above), or the builder uses explicit px.
2. **`uppercase` on "Read the skill" is inherited** from its wrapper `div` (`r0.0.0.1.1`), not from the link's classes; "Try BIOS" is deliberately *not* uppercase even though it shares `font-mono text-label-mono`. Components/Layout agents: keep the wrapper classes on the API-CTA row.
3. **Heading font-family comes from the `h1,h2,h3` element rule**, not a class. In the clone that means adding `font-heading` to both H2s. twkEverett only ships weight 400 (Regular) and the site renders it at `font-weight: 300` without synthesis, so it looks like Regular; Space Grotesk 300 (`font-light`) will look slightly lighter than the source — same trade-off already accepted in the Software / How-it-works headings. Consider `font-normal` if visual weight parity matters more than class parity (decision for the merger; not verified visually).
4. **API H2 vs final-CTA H2 differ in leading/tracking:** `r0` overrides to `leading-[1.16] tracking-normal` (46.4px / 0), `r1` uses the utility defaults (44px / −0.8px). At 768/390 they are 34.8px/0 and 33px/−0.6px respectively. `r0` H2 markup is byte-identical to the Software section's H2 classes (`Software.tsx` already ports them).
5. **CSS variables used by text classes (`--cc-stage-fg`, `--cc-stage-bg`, `--text-*`) are not defined in the clone.** `text-[var(--cc-stage-fg)]` / `bg-[var(--cc-stage-fg)]` / `text-[var(--cc-stage-bg)]` resolve to `#c9d4e4` / `#050608`; `.cc-stage` also sets `color: var(--cc-stage-fg); background: var(--cc-stage-bg); transition: background-color .3s, color .3s` (`custom-css.css`). The site's `[data-theme="light"]` variants in that file are unreachable (site is permanently `data-theme="dark"`).
6. **`Vision` link href is absolute** (`https://ai.bio.xyz/blog/introducing-bios`, same tab, no `rel`) while the sibling internal links are relative; keep verbatim (build-time route mapping may rewrite it to the same URL).
7. `text-wrap: pretty` line breaks were measured in headless Chromium; if the clone's Geist (next/font) subset or engine differs, breaks could differ by a word — compare against the four break lists above.
8. Nothing here required guessing; no `[UNVERIFIED]` values. Hover of "Read the skill" comes from `hover.json` (not re-driven); footer link hover re-confirmed live.

### Colors agent
1. **Pentagon palette depends on OS scheme (JS), not on `data-theme`.** Provided extraction/screenshots = light-scheme variant (`#3d3d3d`, .42/.48, glint `#0a0a0a`); real dark-OS visitors get `#939AA6`, .35/.5, glint `#fff`. I recommend hard-coding the dark variant; expect the recorded `shot-*-r1.png` lines to look ~2.5× dimmer than the clone (edge ≈ `rgb(32,32,33)` vs `rgb(76,80,87)`). Layout/Components should use `docs/qa/assets/footer/cta-penta.dark.svg` (already matches) or regenerate from these values.
2. **RECON open question answered:** `cc-pixel-grid` is purely ambient (drifting value-noise speckle + random tendril bursts), no pointer reaction. Full parameters above; Animation/Components can port the pseudocode 1:1. Sampled at 1440/DPR 1 only — the rules are viewport-independent in source (cell count follows `clientWidth/Height`, DPR capped at 2), not re-sampled at 1024/768/390 `[UNVERIFIED by measurement]`.
3. The canvas is ~1–2 % luminance (peak composite `rgb(27,39,28)` on `rgb(5,6,8)`): any screenshot diff will barely notice it; still implement (`mix-blend-mode: screen` is essential, it is what keeps the dots from tinting the SVG/heading).
4. The clone lacks the site's semantic utilities (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `bg-bg`, `text-bg`, `text-green`, `border-border-default`, `hover:bg-green`, `hover:border-green`, `ring-offset-bg`) and `--cc-stage-*`; Phase-4 should substitute the bios token utilities from the Palette table (identical values) or add `--cc-stage-bg/fg` to `:root`. `neutral-700`, `white/15`, `white/60`, `ring-white` are Tailwind defaults and port verbatim.
5. Clone's base layer sets `* { @apply … outline-ring/50 }` (shadcn), which would tint the UA `outline: auto` focus ring green/50 %; the source shows the UA default `rgb(153,200,255)` (plus the 2px/4px ring on ring-bearing elements). Minor; only matters for keyboard-focus screenshots. "Read the skill" has *no* ring classes on the source — do not add one.
6. "Try BIOS" text is **not** uppercased and its hover is `filter: brightness(1.08)` (not a color swap) — do not model it after the "Read the skill" invert-to-white hover.
7. Unverified: the glint on the horizontal bottom pentagon edge (zero-height bbox → likely not painted) — visual check by the Animation agent.

### Spacing agent
1. **Brief correction — r1 height "drops below 1024" is wrong.** There are *three* steps: **896** (≥1024) → **864** (800–1023: stage `tablet:min-h-[656px]`) → **624** (390–799) → **600** (<390). The 624 drop happens at **800**, not 1024. Likewise the "768" capture is **not** a tablet layout: `tablet:` starts at 800, so 768 ≡ 390 spacing-wise (only widths differ). Layout agent: r0 goes 1→2 columns at 800, r2 stays stacked until 1024.
2. **Coverage gap filled by probe, not by the static data:** everything for 800–1023 and <390 and >1440 comes from an isolated Playwright run (values above), not from `elements.*.jsonl`. `docs/qa/sections/footer/` has no capture for those widths. Screenshots for 800–1023 don't exist.
3. **Fonts drive several "spacing" outputs.** `max-w-[48ch]` (572.832px) is a Geist-18px `ch`; r0 p line count (3/4/3/5) sets r0's height. r0 h2 wrapping at 800–~1010 depends on TWK Everett metrics; the clone's Space Grotesk stand-in may wrap at a different width (line-height is fixed by `leading-[1.16]`, so heights stay per-line-exact but the line count could differ). Footer link-grid 84px tracks depend on Red Hat Mono 14px. Typography agent should confirm the clone loads Geist / Red Hat Mono via `next/font` with the same metrics.
4. **No-op spacing classes (copy verbatim, but they do nothing):** r2 link grid `gap-y-10` (40), r1 `flex-wrap gap-3` (single button), r0 grid `gap-x-12`/`lg:gap-x-16` when stacked.
5. **Colours/border:** footer `border-t` and bottom-bar `border-t` are `1px` `border-border-default` (`rgba(201, 212, 228, 0.12)`, `#c9d4e41f`) — colour agent owns the value, but the 1px is part of the heights (footer 502.59 = 1 + 501.59). `border-neutral-700` on r0 link computes to `lab(27.036 0 0)`.
6. **Pentagon svg overflows the stage by 16px top/bottom at ≥1024** (720 in 688) and relies on the stage's `overflow-hidden rounded-[32px]` for clipping; z-order for components/layout: svg wrapper (`absolute inset-0`, first) → canvas (`absolute inset-0`, second, `mix-blend-mode: screen`) → content stack (`relative z-[4]`). The canvas backing store (1408×688 @DPR1) is JS-set; components agent owns the resize/DPR behaviour.
7. **Asymmetric r1 padding** (`pt-24` 96 vs `pb-28` 112) is intentional; keep both classes.
8. **Nothing to add to `clone/public/`** for spacing; no spacing-related assets. Hrefs are untouched by this dimension (see components spec).
9. **Not verified:** exact h2 wrap threshold (~1018px, estimated); hover/focus states cause no size change (per `hover.json`) but focus-ring rendering was not captured.

### Components, Content & Behavior agent
1. **⚠ Palette quirk (needs a decision from the merger).** The pentagon's `useBiosTheme` reads `localStorage["bios-theme"]` then `prefers-color-scheme` and **ignores `html[data-theme]`** (the site is permanently `data-theme="dark"`; no writer for the theme exists — see `specs/hero/colors.md`). So: OS-dark visitors get the visible `#939AA6` α.35/.5 + white-glance figure (screenshot: brighter grey pentagon), OS-light visitors (and headless Playwright default — i.e. the `shot-*-r1.png` and `svgs/0.svg` ground truth) get `#3d3d3d` α.42/.48 + `#0a0a0a` glance (almost invisible on `#050608`). The initial state before hydration is "dark", so light-OS users see a one-frame switch. **Recommendation:** implement `palette` as a prop and replicate the source hook exactly (localStorage → `prefers-color-scheme`) so clone-vs-live diffs are zero in both OS settings; if the merger wants "always dark, as designed", hard-code `dark`. The *canvas* (`isLightTheme()` = `data-theme`) is always dark. Colors agent: the light values above are the ones in `svgs/0.svg`.
2. **Canvas is ambient, not mouse-reactive** (answers RECON open question at `docs/RECON.md:114`); can be closed. Also update RECON's "~992×688" — the canvas equals the stage: 1408×688 @1440, 992×688 @1024, 744×480 @768, 366×480 @390 (backing ×dpr, cap 2).
3. **Hook parameter:** the note in `clone/src/components/sections/vision/use-animation-activity.ts` ("footer-CTA units use `{ amount: 0.2 }`") is **wrong for the footer** — `ClosingCtaVisuals` calls the hook with defaults (IO threshold 0; measured active at 5 px visible). (I did not check pipeline.)
4. **768px is below `tablet:` (800px)**: at 768 the r1 stage is the mobile layout (min-h 480, `px-3`, pentagon 440px, H2 30px/33px). The `r1` height drop 896 → 624 happens at <800 (not <1024): 800–1023 is a third state (section 864 = 96 + **656** + 112, stage inset 32px, pentagon 620px). Likewise the footer switches to row layout only at `lg` (≥1024); 800–1023 = stacked layout with `px-8` and `tablet:gap-x-16` (footer 524.9px). Layout agent should reflect these breakpoints (measured at 800, 900, 1023).
5. Headless-only artifact to know about: `IntersectionObserver` callbacks were delivered ~0.6–0.9 s after a scroll in headless Chromium, so QA scripts must wait ≥1 s after scrolling before asserting `data-animation-active`/canvas activity.
6. The SVG element is 16px taller than the stage on both sides at ≥1024 (720 in 688) — relies on `overflow-hidden rounded-[32px]` of `.cc-stage`; keep both the `isolate` and overflow classes.
7. `footer` is nested in `<main>` in the source (13th child). "BIOS home" logo → `/`; "Vision" link is a full `https://ai.bio.xyz/blog/introducing-bios` URL (same origin, no target). 11 of the 12 anchors carry an invisible `click` listener (analytics, payload [UNVERIFIED]); "Read the skill" is the only one without — no visible behaviour, do not replicate.
8. Not verified: exact appearance of the canvas at DPR 2 pixel-for-pixel (dots stay 1 CSS px = 2 device px; logic identical); behaviour when the OS toggles `prefers-color-scheme` live (the hook subscribes to `change` and to `data-theme` mutations, so the SVG palette would swap live).

---

# Layout

### Layout Analysis — Footer (API CTA + final CTA + site footer)

> Unit `footer` = the last three children of `<main>` (`main > *:nth-child(11)`, `:nth-child(12)`, `:nth-child(13)`). Data: `docs/qa/sections/footer/` (57 elements/viewport, paths prefixed `r0.` `r1.` `r2.`), plus isolated-Playwright probes (theme, canvas draw-hooks, pointer tests, scroll-gating, extra widths 799/800/900/1023/1920) and the site's own JS chunks (read for the canvas/SVG mechanism; described below in prose + pseudocode, not pasted).
> Regimes: `phone:` = min-width 390, `tablet:` = min-width 800, `lg:` = min-width 1024 (all step-ups). **390px is phone-regime, 768px is phone-regime (below `tablet:`), 1024px is `lg`-regime, 1440px is `lg`-regime.** The 800–1023 band (`tablet:` but not `lg:`) is not one of the four sampled viewports, so I measured it at 800/900/1023 and give it as an extra column.

#### Interaction model (DECIDE THIS)

| Part | Class | Evidence / mechanism |
|---|---|---|
| r0 section (eyebrow, h2, p) | **static** | No transforms/opacity/will-change anywhere in r0–r2 before or after scroll (probed); `anims.json` is empty. No scroll-reveal. |
| r0 "Read the skill" link (`r0.0.0.1.1.1`) | **hover-driven, colour only** | `hover:border-white hover:bg-white hover:text-black`, `transition-colors` = `color, background-color, border-color, …` 0.15s `cubic-bezier(0.4,0,0.2,1)`. hover.json: color rgb(201,212,228)→rgb(0,0,0), bg rgba(0,0,0,0)→rgb(255,255,255), border lab(27.036 0 0)→rgb(255,255,255). **No arrow, no size/position change.** |
| `.cc-stage` (stage box) | **static** | `background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s` (`custom-css.css`) — the transition only matters on a theme switch. |
| **Pentagon SVG** (`r1.0.0.0.0.0`) | **timer-driven, pure SMIL — no JS per frame**, IntersectionObserver-gated | All motion is `<animate*>` inside the SVG (see "Pentagon SVG" below). React calls `svg.pauseAnimations()` when not active and `svg.unpauseAnimations()` when active. Measured: at page top `animationsPaused()===true, getCurrentTime()===0`; after scroll into view `paused=false`, time advances 1:1 (1.67s→3.68s over 2s of wall clock); scrolled away → `paused=true` and time freezes (3.70s → 3.70s over 2s). |
| **Canvas `.cc-pixel-grid`** (`r1.0.0.0.1`) | **rAF-canvas, purely AMBIENT — NOT pointer-reactive**, IntersectionObserver-gated | Answers RECON's open question: **pure ambient**. (1) canvas + its wrappers are `pointer-events-none`; (2) the component registers no pointer/mouse/touch listeners (source read; runtime listener hook showed only page-level delegated listeners); (3) measured: with the pointer parked outside the canvas, hovering a fixed point, sweeping a 40-step path through the canvas, then leaving — the field looks the same and the off-lattice "vein" trails spawn at random places unrelated to the pointer (bbox of trail cells nowhere near the path). Details in "Canvas mechanism". |
| "Try BIOS" button (`r1.0.0.1.1.0`) | **hover-driven, filter only** | `transition-[filter]` 0.15s same easing; `hover:brightness-[1.08]` → computed `filter: brightness(1.08)`. Focus: `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[var(--cc-stage-bg)]`. |
| Footer links (`r2…a`) | **hover-driven, colour only** | `hover:text-fg`: rgb(147,154,166)→rgb(201,212,228), 0.15s. Focus ring: `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-bg`. |
| "by Bio" pill (`r2.0.0.0.0.1`) | **hover-driven** | `group … hover:border-green hover:bg-green`; on hover: bg → rgb(142,220,135), border → rgb(142,220,135), inner "by" span colour → rgb(5,6,8) (`group-hover:text-bg`), Bio wordmark svg colour rgb(142,220,135)→rgb(5,6,8) (`group-hover:text-bg`). All 0.15s. |
| BIOS home link (`r2.0.0.0.0.0`) | static | hover.json: NO visible computed-style change. |
| Nothing in the unit is click-driven, scroll-driven (no sticky/parallax/reveal), or timer-driven in JS. | | |

**Activity gating (shared by SVG + canvas)** — module `useAnimationActivity(ref)` on `r1.0.0.0` (the visuals layer `div[data-animation-active]`): `active = inView && pageVisible && !reducedMotion`.
- `inView` = IntersectionObserver, `threshold: 0`, no rootMargin, `amount:"some"` → active as soon as **1px** of the layer intersects the viewport (measured: 2px visible ⇒ `data-animation-active="true"`), inactive as soon as it fully leaves.
- `pageVisible` = `!document.hidden` (visibilitychange).
- `reducedMotion` = `matchMedia('(prefers-reduced-motion: reduce)')` (false during SSR/first render, real value after hydration).
- The layer exposes the state as attribute `data-animation-active="true|false"` (starts `"false"`). Inactive ⇒ SMIL paused; canvas draws **one static frame** (at the last animation time; `t=0` on a fresh page, `t=0` always for reduced-motion) and its rAF loop is cancelled. Measured draw counts: idle at page top = 1 draw; in view ≈ 15 fps headless-loaded (30 fps on light load, see below); scrolled away = 0 further draws (2 s window).

#### DOM skeleton

`aria-hidden`/decorative nodes marked `[deco]`. Paths are `elements.*.jsonl` `p` values.

```
main  (class "flex w-full flex-1 flex-col overflow-x-clip")           ← footer + both CTA sections are children 11/12/13 of this
├─ (11) r0  <section aria-label="Build with the BIOS API"
│           class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
│   └─ r0.0  <div class="mx-auto w-full max-w-[1440px]">
│       └─ r0.0.0  <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
│           ├─ r0.0.0.0  <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Build with the BIOS API</h2>
│           └─ r0.0.0.1  <div class="flex flex-col gap-6">
│               ├─ r0.0.0.1.0  <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.</p>
│               └─ r0.0.0.1.1  <div class="flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2">
│                   ├─ r0.0.0.1.1.0  <span>Developers</span>                         (renders "DEVELOPERS" via inherited `uppercase`)
│                   └─ r0.0.0.1.1.1  <a href="/developers" class="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4">Read the skill</a>
│                                       (renders "READ THE SKILL": `uppercase` is inherited from the parent div, not on the <a>)
│
├─ (12) r1  <section aria-label="Get started"
│           class="pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ">
│   └─ r1.0  <div class="mx-auto w-full max-w-[1440px]">
│       └─ r1.0.0  <div class="cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]">
│           ├─ r1.0.0.0  <div data-animation-active="false" class="pointer-events-none absolute inset-0">      [deco layer, IO-gated]
│           │   ├─ r1.0.0.0.0  <div aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center">   [deco]
│           │   │   └─ r1.0.0.0.0.0  <svg viewBox="0 0 400 400" fill="none" preserveAspectRatio="xMidYMid meet"
│           │   │                     class="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto">  (svg #0, 10 147 B — copy `docs/qa/sections/footer/svgs/0.svg`)
│           │   └─ r1.0.0.0.1  <canvas data-animation-canvas="closing-cta" aria-hidden="true"
│           │                    class="cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full" width="1408" height="688">   [deco; width/height attrs are set by JS]
│           └─ r1.0.0.1  <div class="relative z-[4] flex flex-col items-center gap-8">
│               ├─ r1.0.0.1.0  <h2 class="max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg">Bring medicines<br>to patients faster</h2>
│               └─ r1.0.0.1.1  <div class="flex flex-wrap items-center justify-center gap-3">
│                   └─ r1.0.0.1.1.0  <a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer"
│                                      class="inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]">Try BIOS</a>
│
└─ (13) r2  <footer class="mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4">
    └─ r2.0  <div class="mx-auto max-w-[1440px] py-14 lg:py-20">
        ├─ r2.0.0  <div class="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
        │   ├─ r2.0.0.0  <div class="flex flex-col">                                         (brand column)
        │   │   └─ r2.0.0.0.0  <div class="flex items-center gap-3">
        │   │       ├─ r2.0.0.0.0.0  <a aria-label="BIOS home" href="/" class="inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
        │   │       │   └─ r2.0.0.0.0.0.0  <svg viewBox="0 0 74.9841 16" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS">   (svg #1 = `BiosWordmark` in clone/src/components/icons.tsx — path data verified identical)
        │   │       └─ r2.0.0.0.0.1  <a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label="by Bio"
        │   │                          class="group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
        │   │           ├─ r2.0.0.0.0.1.0  <span class="font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg">by</span>
        │   │           └─ r2.0.0.0.0.1.1  <svg viewBox="0 0 140 40" class="h-3.5 w-auto text-green transition-colors group-hover:text-bg" fill="currentColor" role="img" aria-label="Bio">   (svg #2 = `BioWordmark` in icons.tsx — path data verified identical)
        │   └─ r2.0.0.1  <div class="grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16">    (link columns)
        │       ├─ r2.0.0.1.0  <nav aria-label="Platform" class="flex flex-col">
        │       │   ├─ r2.0.0.1.0.0  <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Platform</p>
        │       │   └─ r2.0.0.1.0.1  <ul class="mt-4 flex flex-col gap-2">   ×5 <li> — one full example:
        │       │        <li><a href="/blog" class="inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">Blog</a></li>
        │       └─ r2.0.0.1.1  <nav aria-label="Ecosystem" class="flex flex-col">   (same structure, ×3 <li>)
        └─ r2.0.1  <div class="mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between">
            ├─ r2.0.1.0  <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">© 2026 BIO</span>
            └─ r2.0.1.1  <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Berlin · Bengaluru</span>
```

**Link inventory (10 links + 2 brand links), verbatim** — all footer-link `<a>` share the identical class string shown in the example above; only `href`/`target`/`rel`/text differ:

| Path | Text | href | target | rel |
|---|---|---|---|---|
| r0.0.0.1.1.1 | Read the skill | `/developers` | – | – |
| r1.0.0.1.1.0 | Try BIOS | `https://chat.bio.xyz/` | `_blank` | `noreferrer` |
| r2.0.0.0.0.0 | (BIOS wordmark, aria-label "BIOS home") | `/` | – | – |
| r2.0.0.0.0.1 | by [Bio wordmark] (aria-label "by Bio") | `https://bio.xyz` | `_blank` | `noreferrer` |
| r2.0.0.1.0.1.0.0 | Vision | `https://ai.bio.xyz/blog/introducing-bios` (**absolute URL in source**) | – | – |
| r2.0.0.1.0.1.1.0 | Blog | `/blog` | – | – |
| r2.0.0.1.0.1.2.0 | Atlas | `/agent-harness-atlas` | – | – |
| r2.0.0.1.0.1.3.0 | Developers | `/developers` | – | – |
| r2.0.0.1.0.1.4.0 | Contact | `/contact` | – | – |
| r2.0.0.1.1.1.0.0 | OpenLabs | `https://openlabs.bio.xyz` | `_blank` | `noreferrer` |
| r2.0.0.1.1.1.1.0 | BIOS Chat | `https://chat.bio.xyz/` | `_blank` | `noreferrer` |
| r2.0.0.1.1.1.2.0 | OS Index | `https://index.bio.xyz` | `_blank` | `noreferrer` |

Note: the DOM order of attributes differs between items (`href` first vs `class` first) — irrelevant. `OS Index` → `https://index.bio.xyz`.

#### Container

- **Roots.** All three roots are direct children of `<main class="flex w-full flex-1 flex-col overflow-x-clip">` (itself inside `<body class="min-h-full flex flex-col">`). `main` is `display:flex; flex-direction:column` → the roots are full-width flex items (width = viewport). `footer` is the **last child of `main`**, not a sibling of `main`; its `mt-auto` only bites if content is shorter than the viewport (it is not, page height 10 930 @1440) — keep the class anyway. Page bottom = footer bottom (10 428 + 503 = 10 931 ≈ 10 930 page height).
- **r0 `<section>`**: `display:block; width:100%`; padding `96px 16px` @1440/1024 (`py-14 phone:py-16 tablet:py-24`, `px-3 tablet:px-8 lg:px-4`), `64px 12px` @768/390. No background of its own (page bg rgb(5,6,8)). Height is content-sized.
- **r0 inner wrapper** `mx-auto w-full max-w-[1440px]` (`r0.0`): 1408px @1440 (viewport − 2×16), 992 @1024, 744 @768, 366 @390. At viewports > 1472 it caps at 1440 and centres (verified @1920: stage x=240 w=1440).
- **r1 `<section>`**: `display:block`; padding `96px 16px 112px` @1440/1024 (`pt-14 phone:pt-16 tablet:pt-24`, `pb-16 phone:pb-20 tablet:pb-28`, `px-3 tablet:px-8 lg:px-4`), `64px 12px 80px` @768/390. No background of its own.
- **r1 inner wrapper** `mx-auto w-full max-w-[1440px]` (`r1.0`): same widths as r0.0; height = the stage's height.
- **Stage `.cc-stage`** (`r1.0.0`): `display:flex; flex-direction:column; align-items:center; justify-content:center; position:relative; isolation:isolate; overflow:hidden; border-radius:32px; text-align:center`, **`min-height`** 688 (lg) / 656 (tablet, <lg) / 480 (<tablet) and **height = min-height** (content is shorter, so the stage is exactly `min-h`); side padding `24px` (≥800) / `12px` (<800), no vertical padding. Background `var(--cc-stage-bg)` = rgb(5,6,8) (= `--bios-color-ink` #050608), colour `var(--cc-stage-fg)` = rgb(201,212,228) (= `--bios-color-fg` #c9d4e4) (dark theme). Radius is invisible against the identical page bg but it **clips** the SVG and canvas (`overflow:hidden` + 32px radius).
- **Background-layer stacking inside the stage (back → front):** stage bg → SVG wrapper (`r1.0.0.0.0`) → canvas (`r1.0.0.0.1`, `mix-blend-mode: screen`, blends only against stage bg + SVG because `isolate` makes the stage its own stacking context) → content block (`r1.0.0.1`, `z-[4]`).
- **Footer** (`r2`): `display:block; background: bg (rgb(5,6,8)); border-top:1px solid var(--border-default) (#c9d4e41f); padding 0 16px` (≥1024) / `0 32px` (800–1023) / `0 12px` (<800). Inner `r2.0`: `mx-auto max-w-[1440px]`, `padding 80px 0` (lg) / `56px 0` (<lg), width = viewport − side padding, capped at 1440. Footer height 502.6 @≥1024 (= 1 border + 80 + 222.3 + 80 + 39.3 + 80), 524.9 @<1024.

#### Grid / Flex Config

**r0 grid** (`r0.0.0`): `display:grid; align-items:flex-start`.
| viewport | `gridTemplateColumns` (computed) | class that produces it | rowGap / columnGap |
|---|---|---|---|
| 1440 | `672px 672px` | `tablet:grid-cols-2` (= `repeat(2,minmax(0,1fr))`) | 20 / 64 (`tablet:gap-y-5` / `lg:gap-x-16`) |
| 1024 | `464px 464px` | same | 20 / 64 |
| 768 | `744px` | `grid-cols-1` | 12 / 48 (`gap-y-3` / `gap-x-12`) |
| 390 | `366px` | `grid-cols-1` | 12 / 48 |
| 800–1023 (extra) | 800: `344px 344px`, 900: `394px 394px`, 1023: `455.5px 455.5px` | `tablet:grid-cols-2` | 20 / **48** (col gap only steps to 64 at `lg:`) |
- Children: `h2` (col 1) and the right block (col 2); each `align-self:flex-start` (not stretched). Right block `r0.0.0.1`: `flex flex-col gap-6` (24px) — `p` (max-w-[48ch] = **572.83px** at 18px), then the CTA row.
- **CTA row** (`r0.0.0.1.1`): `flex`; ≥800: `flex-row items-center gap-2` (8px) → label span `Developers` then the pill link, vertically centred (span y 227.7 vs link y 212.9: centred on the 44px link). <800: `flex-col items-stretch gap-3` (12px): label on its own line, link `w-full` (744 / 366 wide) and `h-[50px]`.

**r1 stage** (`r1.0.0`): flex column, both axes centred. Only in-flow child is `r1.0.0.1` (content block); the visuals layer `r1.0.0.0` is `absolute inset-0` (out of flow).
- Content block `r1.0.0.1`: `flex flex-col items-center gap-8` (32px), `position:relative; z-index:4`; width = shrink-to-fit (315.3 @≥800, 236.5 @<800), height 164 (@≥800: 88 h2 + 32 + 44 btn) / 142 (@<800: 66 + 32 + 44). Stage `justify-content:center` puts it at the exact vertical centre (@1440 y=358 = 96 + (688−164)/2 relative to r1 root).
- `h2` `max-w-2xl` (672px) — never reached because of the forced `<br>`; the two lines are "Bring medicines" / "to patients faster". Width is set by the longer line.
- Button row `r1.0.0.1.1`: `flex flex-wrap items-center justify-center gap-3`; single child, 113.1 × 44.
- SVG wrapper `r1.0.0.0.0`: `grid place-items-center absolute inset-0` (gridTemplateColumns = its own width, one track) — centres the SVG in both axes; SVG sizing by class:
  - <800 (`phone`/base): `h-auto w-[min(88%,440px)]` → **440px @768** (88% of 744 = 654.7 → capped 440), **322.08px @390** (88% of 366). Height auto ⇒ square via viewBox.
  - 800–1023 (`tablet:`): `w-[min(88%,620px)]` → 620px (measured 620 @800/900/1023), h-auto.
  - ≥1024 (`lg:`): `lg:h-[min(108%,720px)] lg:w-auto` → **720×720** @1024/1440/1920 (108% of the 688px track = 743 → capped at 720). Because 720 > 688 the SVG **overflows the stage by 16px top and bottom** and is clipped by the stage's `overflow:hidden`; the outer rotating group's vertices stay inside, so nothing visible is cut.
- Canvas: `absolute inset-0 h-full w-full` → CSS size = the stage's padding box = **1408×688 / 992×688 / 744×480 / 366×480** (and 736×656 @800, 836×656 @900, 959×656 @1023).

**r2 footer top row** (`r2.0.0`): `flex flex-col gap-12` (48) below `lg:`; `lg:flex-row lg:items-start lg:justify-between lg:gap-16` (64) from 1024 up. Children: brand column (left) and link grid (right). At ≥1024 the link grid is shrink-to-fit and pinned to the right edge by `justify-between` (x=1192..1424 @1440; 776..1008 @1024).
- Brand column `r2.0.0.0` (`flex flex-col`) → row `flex items-center gap-3` (12): wordmark link (93.7×20) + "by Bio" pill (89.3×24: `px-2 py-1`, gap-1.5 = 6px; inner "by" 16.3×11 at leading-none, Bio svg 49×14).
- **Link grid** `r2.0.0.1`: `grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16`.
  | viewport | `gridTemplateColumns` | gap (row/col) | why |
  |---|---|---|---|
  | 1440 | `84px 84px` | 40 / 64 | shrink-to-fit inside flex-row: 2 equal `1fr` tracks sized to the widest cell ("Developers" link = 84px) |
  | 1024 | `84px 84px` | 40 / 64 | same |
  | 768 | `348px 348px` | 40 / 48 | grid is full width (flex-col parent stretches): (744−48)/2 |
  | 390 | `159px 159px` | 40 / 48 | (366−48)/2 |
  | 800–1023 (extra) | 800: `336px 336px`, 900: `386px 386px`, 1023: `447.5px 447.5px` | 40 / 64 | full width, `tablet:gap-x-16` |
- Each `<nav>`: `flex flex-col`; label `<p>` (14.3px line box) then `<ul class="mt-4 flex flex-col gap-2">` (margin-top 16, gap 8) of `<li>`s (each `<a>` is `inline-flex min-h-8` = 32px tall). Platform ul = 5×32 + 4×8 = 192px, Ecosystem ul = 3×32 + 2×8 = 112px; nav height = the taller (222.3 = 14.3 + 16 + 192), so the Ecosystem column is stretched to 222.3 but its content ends at 111.3+112.
- **Bottom row** `r2.0.1`: `mt-14 flex flex-col gap-2 border-t border-border-default pt-6` (<lg: stacked, gap 8, margin-top 56); `lg:mt-20 lg:flex-row lg:items-center lg:justify-between` (≥1024: margin-top 80, "© 2026 BIO" left, "Berlin · Bengaluru" right). Height 39.3 (1 border + 24 pad + 14.3) @≥1024 and 61.6 (1 + 24 + 14.3 + 8 + 14.3) @<1024.

#### Breakpoint Behavior

| Aspect | 1440px (`lg`) | 1024px (`lg`) | 768px (phone regime, <`tablet:`) | 390px (phone regime, ≥`phone:`) | extra: 800–1023 (`tablet:` not `lg:`) |
|---|---|---|---|---|---|
| **r0 height** | 352.9 | 383.8 | 368.0 | 429.9 | 414.8 @800 (h2 wraps to 2 lines in a 344px column), 383.8 @900/1023 |
| r0 section padding (t/r/b/l) | 96/16/96/16 | 96/16/96/16 | 64/12/64/12 | 64/12/64/12 | 96/32/96/32 |
| r0 columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | 2 (344 / 394 / 455.5) |
| r0 h2 | 40px / lh 46.4 (1 line) | 40 / 46.4 (1 line) | 30 / 34.8 (1 line) | 30 / 34.8 (1 line) | 40 / 46.4 |
| r0 paragraph | 572.8 × 92.9 (3 lines) | 464 × 123.8 (4 lines) | 572.8 × 92.9 (3 lines, capped 48ch) | 366 × 154.8 (5 lines) | — |
| r0 CTA row | row, items-center, gap 8; link 148×44, `px-4` | same | column, items-stretch, gap 12; link **744×50**, `px-5` | column; link **366×50** | row |
| **r1 height** | 896 | 896 | **624** | **624** | **864** |
| r1 section padding | 96/16/112/16 | 96/16/112/16 | 64/12/80/12 | 64/12/80/12 | 96/32/112/32 |
| Stage (w × h) | 1408 × 688 | 992 × 688 | 744 × 480 | 366 × 480 | 736×656 @800 … 959×656 @1023 |
| Stage `min-h` / px | 688 / 24 | 688 / 24 | 480 / 12 | 480 / 12 | 656 / 24 |
| Pentagon SVG | 720×720 @ x360,y80 (overflows ±16px, clipped) | 720×720 @ x152,y80 | 440×440 @ x164,y84 | 322.08×322.08 @ x34,y143 | 620×620 |
| Canvas CSS size / backing (DPR1) | 1408×688 / 1408×688 | 992×688 | 744×480 | 366×480 | 736×656 … |
| Canvas dot lattice (cols × rows) | 236 × 116 = 27 376 | 166 × 116 | 125 × 81 | 62 × 81 | — |
| r1 h2 | 40 / lh 44 / ls −0.8 (2 lines, 315.3 × 88) | same | 30 / 33 / −0.6 (2 lines, 236.5 × 66) | same as 768 | 40 |
| Content block | 315.3 × 164 @ y358 | 315.3 × 164 @ y358 | 236.5 × 142 @ y233 | 236.5 × 142 @ y233 | 315.3 × 164 |
| **r2 height** | 502.6 | 502.6 | **524.9** | **524.9** | 524.9 |
| r2 side padding / inner py | 16 / 80 | 16 / 80 | 12 / 56 | 12 / 56 | 32 / 56 |
| r2 top row | `flex-row justify-between items-start`, gap 64 | same | `flex-col`, gap 48 | `flex-col`, gap 48 | `flex-col`, gap 48 |
| r2 link grid | shrink-to-fit right-aligned 84+64+84 = 232 wide | same (x776) | full-width, 348 + 48 + 348 | full-width, 159 + 48 + 159 | full-width, col gap 64 |
| r2 bottom row | `flex-row justify-between`, mt 80 | same | `flex-col` gap 8, mt 56 | same | same |
| Elements with `display:none` | none | none | none | none | none |

Variant causes: `phone:` (≥390) changes only `py-*` of r0/r1 (56→64 top, r1 pb 64→80); `tablet:` (≥800) does r0 2-col + `gap-y-5` + h2 40px + CTA row-direction + `h-11 w-auto px-4` link, r1 `min-h-[656px]`, `px-6`, SVG `w-[min(88%,620px)]`, side padding 12→32, py→96/112 (r1 pt-24 pb-28), link-grid `gap-x-16`; `lg:` (≥1024) does r0 `gap-x-16`, side padding 32→**16** (non-monotonic: 12 → 32 → 16), r1 `min-h-[688px]`, SVG `h-[min(108%,720px)] w-auto`, footer `flex-row … justify-between`, `py-20`, bottom row `flex-row`, `mt-20`. **No element is hidden at any width; the DOM is identical at all viewports (57 elements, same paths).**

**r1 height drop** (896 → 624): 96+688+112 → 64+480+80. The 864 step in 800–1023 is the intermediate (96+656+112).

#### Z-index / Position

| Element | position / z | offsets & containing block | pointer-events / clipping |
|---|---|---|---|
| `.cc-stage` `r1.0.0` | `relative`, `isolation:isolate` (own stacking context, z auto) | containing block for the two absolute layers | `overflow:hidden`, radius 32px |
| visuals layer `r1.0.0.0` | `absolute inset-0` (0/0/0/0 of stage padding box), z auto | same size as stage | `pointer-events-none` |
| SVG wrapper `r1.0.0.0.0` | `absolute inset-0`, z auto, first in DOM (lowest) | grid `place-items:center` | `pointer-events-none`, `aria-hidden` |
| canvas `r1.0.0.0.1` | `absolute inset-0`, z auto, after the SVG wrapper in DOM ⇒ **paints above the SVG** | 1408×688 etc. | `pointer-events-none`; `mix-blend-mode: screen` (dark; `[data-theme=light]` variant: `multiply` + `opacity .92`) |
| content block `r1.0.0.1` | `relative`, **`z-[4]`** | in-flow, centred | interactive (button is clickable); above SVG + canvas |
| everything in r0, r2 | static | – | – |
No fixed/sticky element in this unit (the site nav is fixed but belongs to another unit). No `overflow` clipping besides the stage and `main`'s `overflow-x: clip`.

#### Canvas mechanism (`canvas.cc-pixel-grid`) — pseudocode + measured parameters

Source: React component `PixelGrid({active, reducedMotion})` (site chunk; behaviour re-verified with `CanvasRenderingContext2D` hooks). Colour constant `GREEN = "142, 220, 135"`. All draws use **only** `fillRect(x, y, 1, 1)` with a per-dot `fillStyle = rgba(142, 220, 135, α)`; `clearRect` once per frame; no `globalAlpha`, no gradients. Coordinates are CSS px (a `setTransform(dpr,0,0,dpr,0,0)` handles DPR).

```
hash(x,y)   = frac(43758.5453 * sin(127.1*x + 311.7*y))
smooth(t)   = t*t*(3-2*t)
vnoise(x,y) = value noise: a=hash(ix,iy) b=hash(ix+1,iy) c=hash(ix,iy+1) d=hash(ix+1,iy+1),
              fx=smooth(x-ix) fy=smooth(y-iy)  →  a + (b-a)*fx + (c-a)*fy + (a-b-c+d)*fx*fy

draw(t):                                   // t = animation seconds
  w=clientWidth h=clientHeight; clearRect(0,0,w,h)
  peakField = dark ? 0.10 : 0.15 ;  peakTrail = dark ? 0.15 : 0.2025       // dark = html[data-theme!="light"]
  cols=ceil(w/3); rows=ceil(h/3)
  // (A) drifting cloud field — 6px pitch lattice, 1px dots, origin offset +1
  for j in 0..rows step 2: for i in 0..cols step 2:
     n = pow( max(0, 0.72*vnoise(0.022*i + 0.05*t, 0.028*j - 0.035*t)
                   + 0.28*vnoise(0.08*i  - 0.02*t, 0.075*j + 0.045*t) - 0.28) / 0.72, 2.2 ) * peakField
     if n < 0.012: skip
     fillStyle = rgba(GREEN, n.toFixed(4)); fillRect(3*i+1, 3*j+1, 1, 1)
  // (B) random "vein" trails — 3px-pitch lattice (so they sit on x,y ≡ 1 or 4 mod 6)
  if t >= nextSpawn:                       // nextSpawn starts at 1.2
     trail = makeTrail(); if trail: trails.push(trail)
     nextSpawn = t + ( rand()<0.25 ? 0.35 : 1.4*(0.7 + 2.2*rand()) )      // 0.35 s, else 0.98–4.06 s
  frame = floor(30*t)
  for each trail (iterate backwards):
     p = (t - trail.start)/trail.dur; if p>=1 remove; if p<0 continue        // dur = 1.1 + 0.7*rand() s
     reveal = p/0.62 * trail.maxStep;  fade = p<0.62 ? 1 : 1-(p-0.62)/0.38   // grows for 62 % of life, then fades
     for cell e in trail.cells: if cell.step>reveal || hash(3*e+seed, frame) < 0.3: skip   // 30 % flicker
        a = peakTrail*fade*(0.4 + 0.6*hash(e+seed, frame)); fillStyle=rgba(GREEN,a.toFixed(3)); fillRect(3*cell.x+1, 3*cell.y+1, 1, 1)

makeTrail():   // up to 8 attempts: origin ox=floor(cols*(0.08+0.84*rand)), oy=floor(rows*(0.10+0.60*rand)),
               // accepted only if every live trail origin is > 55 (Manhattan, in 3px cells) away; else return null
   heading=rand*2π; len=48+floor(56*rand)
   walk(ox,oy,heading,len, stepBase=0, depth=0)
   if rand<0.4: walk(ox,oy, heading + π*(0.55+0.5*rand), floor(0.5*len), 0, depth=1)
   seed=floor(1e4*rand)
walk(x0,y0,hd,len,stepBase,depth): for k<len:
   hd += (rand-0.5)*0.45; if rand<0.07: hd += (rand<0.5?-1:1)*0.9
   x+=cos(hd); y+=sin(hd); cx=round(x) cy=round(y); if out of [0..cols]×[0..rows]: return
   if cell unseen: mark; if rand<0.55: cells.push({x:cx,y:cy,step:stepBase+k})
   if depth<2 && k>6 && rand<0.035: walk(cx,cy, hd + (rand<0.5?-1:1)*(0.6+0.7*rand), floor(len*(0.4+0.35*rand)), stepBase+k+1, depth+1)
```
- **Lattice extent** (matches measured x = 1 … 1411 at 1440, i.e. up to 3 px past the canvas edge, clipped): cols = floor(ceil(W/3)/2)+1, rows = floor(ceil(H/3)/2)+1 → 236 × 116 at 1408×688. ~12 000 dots/frame drawn (≈ 44 % of lattice pass α ≥ 0.012). Typical α: 0.012 … 0.086 field (median 0.026), trail dots up to 0.15. **The effect is very faint** (dots of ≤ 8.6 % green, 1 px, 1-in-36 density) — it reads as a barely-visible drifting speckle texture and is nearly invisible in still screenshots (`shot-1440-r1.png` shows none).
- **Loop / cadence**: `requestAnimationFrame` loop that **skips a frame if `ts - lastTs < 33` ms** (≈ 30 fps cap on a 60 Hz display, ≈ 33.3 ms steps); animation time is a **wall-clock accumulator** (`time += (ts - lastTs)/1000`), so drift speed is frame-rate independent. Measured: 30 fps (59 draws / 2 s) at 390 light load; ≈ 15–18 fps on the 1440 canvas in headless software rendering (draw callback ≈ 9.5 ms; the drop is raster load, not a source cap — [UNVERIFIED] whether a real GPU browser reaches the 30 fps cap; the source says it will).
- **DPR**: `dpr = min(devicePixelRatio, 2)`; `canvas.width = round(clientWidth*dpr)`, `height` likewise; `ctx.setTransform(dpr,0,0,dpr,0,0)`. Measured at DPR 2: 2816×1376 for 1408×688; at DPR 3 (390): backing 732×960 (capped at 2×). Dots stay 1 CSS px (2 device px at DPR 2).
- **Resize**: `ResizeObserver` on the canvas; when width/height/dpr change it resizes the backing store and immediately redraws (measured: 1440→768 resize gave 1488×960 backing at DPR 2 with the new 744×480 lattice and drawing continued).
- **Off-screen / hidden**: rAF loop cancelled when `active` is false; one static redraw at the last `time`. **Reduced motion**: one static draw at `t=0`, no loop, resize redraws at `t=0`.
- **Randomness**: trails use `Math.random()` — non-deterministic; pixel-diff the stage without the canvas region or accept trail noise. The cloud field is deterministic in `t`.
- Composite: `.cc-pixel-grid { mix-blend-mode: screen }` (dark). The colour/blend belongs to the Colors agent, but the layering (canvas above SVG, under z-4 content, inside the isolated stage) is a layout fact.

#### Pentagon SVG (`r1.0.0.0.0.0`, `docs/qa/sections/footer/svgs/0.svg`)
Pure SMIL, `repeatCount="indefinite"`, no JS after mount (except pause/unpause). ViewBox 400×400, centre (200,200), vertices on a 148-radius pentagon: (200.00,52.00) (340.76,154.27) (286.99,319.73) (113.01,319.73) (59.24,154.27). Layers in DOM order inside the outer `<g>`:
1. **Outer `<g>` rotates** `animateTransform rotate 0→360 about (200,200), dur=240s` (linear) — the whole pentagon turns once per 4 min (that's why the QA screenshots show the top node slightly right of centre: the animation had run some seconds before the scroll pass ended).
2. 5 curved edges (`stroke #3d3d3d`*, `stroke-opacity .42`, `stroke-width 1`, `vector-effect: non-scaling-stroke`).
3. **8 packets**: each `<g>` has `animateMotion dur=14 + (i%5)*2.2 s` (14, 16.2, 18.4, 20.6, 22.8, 14, 16.2, 18.4), `begin = 1.35*i s`, `rotate="auto"`, along curve `i%5` via `<mpath href="#cta-penta-curve-N">`; inner `<g>` bobs with `animateTransform translate` (`0,-5;0,5;0,-5` style; ±5…8 px; dur 2.6/2.95/3.3 s) and a 1×1 rect `rgba(142,220,135,.9)`.
4. 5 straight edges (`stroke #3d3d3d`*, opacity .48) + the same 5 edges stroked with `url(#cta-penta-glance)`: a diagonal gradient (`x1=0,y1=0,x2=1,y2=1`, stops at 0/.38/.5/.62/1 with opacity 0/0/.9/0/0, colour `#0a0a0a`*) whose `gradientTransform translate(-1.2 -1.2 → 1.2 1.2)` animates over **3.6 s** — a highlight sweeping across the edges.
5. 5 small kite-shaped polygons at the vertices (`stroke rgba(142,220,135,.65)`, no fill).
6. 5 node groups: dot `r=2.4` fill `rgba(142,220,135,.9)` + ring `r=6`… animated `r` `4;9;4` and `stroke-opacity .55;0;.55`, `dur 4.5 s`, `begin = 0, .9, 1.8, 2.7, 3.6 s` per node.
\* colours depend on the theme hook — see Flags.

#### Measured geometry

**1440px** (x = page-x, y = root-relative; root page-y: r0 = 9179, r1 = 9532, r2 = 10428):

| path | element | x | y | w | h |
|---|---|---|---|---|---|
| r0 | section | 0 | 0 | 1440 | 352.9 |
| r0.0 / r0.0.0 | wrapper / grid | 16 | 96 | 1408 | 160.9 |
| r0.0.0.0 | h2 | 16 | 96 | 672 | 46.4 |
| r0.0.0.1 | right column | 752 | 96 | 672 | 160.9 |
| r0.0.0.1.0 | p | 752 | 96 | 572.8 | 92.9 |
| r0.0.0.1.1 | CTA row | 752 | 212.9 | 672 | 44 |
| r0.0.0.1.1.0 | span "Developers" | 752 | 227.7 | 81.4 | 14.3 |
| r0.0.0.1.1.1 | link | 841.4 | 212.9 | 148.0 | 44 |
| r1 | section | 0 | 0 | 1440 | 896 |
| r1.0.0 | stage | 16 | 96 | 1408 | 688 |
| r1.0.0.0.0.0 | svg | 360 | 80 | 720 | 720 |
| r1.0.0.0.1 | canvas | 16 | 96 | 1408 | 688 (backing 1408×688 @DPR1) |
| r1.0.0.1 | content block | 562.3 | 358 | 315.3 | 164 |
| r1.0.0.1.0 | h2 | 562.3 | 358 | 315.3 | 88 |
| r1.0.0.1.1.0 | Try BIOS | 663.4 | 478 | 113.1 | 44 |
| r2 | footer | 0 | 0 | 1440 | 502.6 |
| r2.0 | inner | 16 | 1 | 1408 | 501.6 |
| r2.0.0 | top row | 16 | 81 | 1408 | 222.3 |
| r2.0.0.0.0.0 | BIOS wordmark link | 16 | 83 | 93.7 | 20 |
| r2.0.0.0.0.1 | by Bio pill | 121.7 | 81 | 89.3 | 24 |
| r2.0.0.1 | link grid | 1192 | 81 | 232 | 222.3 |
| r2.0.0.1.0.0 / .1.1.0 | column labels | 1192 / 1340 | 81 | 84 | 14.3 |
| r2.0.0.1.0.1 | Platform ul | 1192 | 111.3 | 84 | 192 |
| r2.0.0.1.0.1.{0..4}.0 | Platform links (Vision 50.4w, Blog 33.6, Atlas 42, Developers 84, Contact 58.8) | 1192 | 111.3, 151.3, 191.3, 231.3, 271.3 | see left | 32 each |
| r2.0.0.1.1.1.{0..2}.0 | Ecosystem links (OpenLabs 67.2w, BIOS Chat 75.6, OS Index 67.2) | 1340 | 111.3, 151.3, 191.3 | see left | 32 each |
| r2.0.1 | bottom row | 16 | 383.3 | 1408 | 39.3 |
| r2.0.1.0 / .1 | © 2026 BIO / Berlin · Bengaluru | 16 / 1277.5 | 408.3 | 81.4 / 146.5 | 14.3 |

**1024px** — roots: r0 y9345 h383.8, r1 y9729 h896, r2 y10625 h502.6. r0: h2 [16,96,464,46.4], right col [544,96,464,191.8], p [544,96,464,123.8], link [633.4,243.8,148,44]. r1: stage [16,96,992,688], svg [152,80,720,720], content [354.3,358,315.3,164], button [455.4,478,113.1,44]. r2: brand [16,81,195,24], link grid [776,81,232,222.3], bottom row [16,383.3,992,39.3].

**768px** — roots: r0 y8979 h368, r1 y9347 h624, r2 y9971 h524.9. r0: h2 [12,64,744,34.8], right col [12,110.8,744,193.2], p [12,110.8,572.8,92.9], label [12,227.7,744,14.3], link [12,254,744,50]. r1: stage [12,64,744,480], svg [164,84,440,440], content [265.8,233,236.5,142], h2 [265.8,233,236.5,66], button [327.4,331,113.1,44]. r2: inner [12,1,744,523.9], top row [12,57,744,294.3], brand [12,57,744,24], link grid [12,129,744,222.3] (cols 348), Platform nav [12,129,348,222.3], Ecosystem nav [408,129,348,222.3], bottom row [12,407.3,744,61.6], © [12,432.3], Berlin [12,454.6].

**390px** — roots: r0 y8431 h429.9, r1 y8860 h624, r2 y9484 h524.9. r0: h2 [12,64,366,34.8], right col [12,110.8,366,255.1], p [12,110.8,366,154.8], label [12,289.6,366,14.3], link [12,315.9,366,50]. r1: stage [12,64,366,480], svg [34,143,322.1,322.1], content [76.8,233,236.5,142], button [138.4,331,113.1,44]. r2: link grid [12,129,366,222.3] (cols 159), Ecosystem nav [219,129,159,222.3], bottom row [12,407.3,366,61.6].

#### Anti-patterns to avoid
- Do not give the r1 stage a fixed `height` — it is `min-height` (688/656/480) with content shorter; use exactly the `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` triple. Do not use `vh`/`svh` anywhere.
- Do not add a hover **arrow** or size change to "Read the skill" — hover is colour + border + bg only.
- Do not make the canvas react to the pointer, and do not attach any pointer listeners; it is ambient. Do not run its rAF loop (or SMIL) when off-screen / tab hidden / reduced-motion — gate with IntersectionObserver `threshold:0` + `visibilitychange` exactly as above and render one static frame otherwise.
- Do not scale the canvas backing store above `min(DPR,2)`, do not scale dots up (they are 1 CSS px), do not use a CSS `background` dot pattern instead of the canvas — the dots are alpha-varying and drift.
- Do not put the pentagon `<svg>` above the canvas or above the content (order: svg → canvas → z-4 content), and do not remove the stage's `overflow-hidden`/`rounded-[32px]`: the 720px SVG must overflow-clip 16px top/bottom at ≥1024.
- Do not hide or reorder anything per breakpoint — the DOM is identical at all widths. The footer only reflows (flex-col → flex-row at `lg:`; grid stays `grid-cols-2`).
- Do not apply `uppercase` to the "Read the skill" `<a>` itself or drop it from its parent div (the link inherits it); do **not** uppercase "Try BIOS" (it renders mixed-case).
- Do not "fix" the non-monotonic side padding (12 → 32 → 16 px at <800 / 800–1023 / ≥1024) — it is real and applies to r0, r1 and the footer.
- Do not use `tablet:` for the 768px behaviour: 768 is below the 800px `tablet:` breakpoint (single-column r0, 480px stage, `flex-col` footer).
- Do not rely on `max-w-2xl` to wrap the r1 heading — the line break is the literal `<br>` ("Bring medicines" / "to patients faster"); the h2 shrink-wraps.
- Do not center the footer link grid — at ≥1024 it is `justify-between` to the right edge; below `lg:` it is full-width.
- Do not make the "Vision" footer link relative — the source uses the absolute `https://ai.bio.xyz/blog/introducing-bios`.

### Flags for merge

1. **Theme-dependent SVG colours (Colors agent, blocking decision).** The pentagon SVG's colours come from `useBiosTheme()`, which reads `localStorage["bios-theme"]` else **`prefers-color-scheme`** (initial state `"dark"`), *not* `<html data-theme>` (which is `"dark"` for everyone). Verified: with `colorScheme:'light'` (the extraction environment — hence `svgs/0.svg`, all QA screenshots): edges `#3d3d3d`, glance-gradient stops `#0a0a0a` (invisible on the dark stage); with `colorScheme:'dark'`: edges `#939AA6` (`ETCHED_MUTED`), glance stops `#ffffff` (visible sweep). The extracted `svgs/0.svg` therefore holds the **light-pref** values. Recommendation: implement the same tiny hook (initial `"dark"`, effect reads `localStorage["bios-theme"]` → `matchMedia`) so both cases work, and run the pixel-diff QA under `colorScheme:'light'` to match the screenshots. All other colours in the SVG (`rgba(142,220,135,…)`) are theme-independent. The canvas uses `html[data-theme]` (dark values α 0.10/0.15).
2. **CSS not yet in `clone/`**: `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s }`, `.cc-pixel-grid { mix-blend-mode: screen }` and the vars `--cc-stage-bg: var(--bios-color-ink)` (#050608) / `--cc-stage-fg: var(--bios-color-fg)` (#c9d4e4) (light-theme values `#c8e8b8` / `#0a0a0a`, `.cc-pixel-grid{mix-blend-mode:multiply;opacity:.92}` — only if the clone ever supports light). `grep cc-stage clone/src/app/globals.css` finds nothing. Existing tokens confirmed present: `text-headline-1`, `text-headline-1-lg`, `text-body-lg`, `text-body`, `text-label-mono`, `text-fg`, `text-fg-secondary`, `text-fg-muted`, `border-border-default`, `bg-bg`, `text-green`/`bg-green`.
3. **Utility defaults matter for exact px** (Typography/Spacing agents): r0 h2 overrides line-height/tracking (`leading-[1.16] tracking-normal` → 46.4px/34.8px, no letter-spacing) while r1 h2 uses the utility defaults (`text-headline-1`: lh 1.1 → 44px/33px, ls −0.02em → −0.8/−0.6px). `text-label-mono` gives 11px / lh 1.3 (14.3px) / ls 0.14em (1.54px); the footer column labels/© lines repeat it as `tracking-[0.14em]`. The "by" span overrides to `leading-none` (11px line box).
4. **Footer wordmarks**: `BiosWordmark` (`h-5 w-auto`, currentColor, text-white) and `BioWordmark` (`h-3.5 w-auto`, `text-green`) in `clone/src/components/icons.tsx` have path data identical to svgs 1/2 — reuse; `aria-label` values must be "BIOS" / "Bio" and the parent links "BIOS home" / "by Bio".
5. **Href mapping at build time** (per common brief): `/developers`, `/blog`, `/agent-harness-atlas`, `/contact`, `/` → `https://ai.bio.xyz/…` unless the route exists in the clone; external links keep `target="_blank" rel="noreferrer"`.
6. **Non-determinism for QA**: canvas trails use `Math.random`; SMIL time depends on when the section first became active (paused at t=0 until first in view; the QA screenshots were taken after a scroll pass so the pentagon is mid-rotation and packets are mid-flight). Compare the stage with the canvas/SVG regions masked, or freeze SMIL at t=0.
7. **[UNVERIFIED]** real-GPU frame rate of the canvas (source caps at ≥33 ms/frame; headless software rendering measured 15–18 fps at 1440, 30 fps at 390). `prefers-reduced-motion` behaviour taken from source (not driven in a browser). The 800–1023 numbers were measured at 800/900/1023 (not 1024-adjacent step 1px) — the `lg:` cut is 1024 per compiled CSS.
8. Scratch probes are in `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/footer-layout/` (probe1–5, theme, tab, chain, reveal; `chunk-*.js` are the site's JS, not for the clone).

---

# Typography

### Typography — Footer (API CTA `r0` + final CTA `r1` + site footer `r2`)

> Sources: `docs/qa/sections/footer/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `custom-css.css`, `docs/qa/styles.json`, `docs/qa/sections/_fonts.json`, plus one isolated Playwright probe (`scratchpad/footer-typography/probe.mjs`, `probe.json`) that re-read computed styles, rendered line breaks (per-character `Range` rects) and the platform font actually painted (CDP `CSS.getPlatformFontsForNode`) at all four viewports (`window.innerWidth` asserted). Paths are `r<root>.<child…>`; `r0` = `main > *:nth-child(11)`, `r1` = `:nth-child(12)`, `r2` = `<footer>`.
> The whole unit uses exactly **3 families, 1 display weight (300) and 1 text weight (400)**; there is no bold/medium text, no italics, no gradient text, no text-shadow, no underline anywhere.

#### Type Scale (exact computed values, 1440px)

All rows: `font-style: normal`, `text-decoration-line: none`, `text-shadow: none`, `word-spacing: 0`, `font-kerning: auto`, `font-variant-numeric/feature/variation: normal`, `-webkit-font-smoothing: antialiased` (from `<html class="antialiased">`).

| Element (path) | Text (first ~6 words) | Classes (verbatim) | font-size | font-weight | line-height | letter-spacing | text-transform | color | font-family (resolved first face) |
|---|---|---|---|---|---|---|---|---|---|
| **API H2** `r0.0.0.0` (`<h2>`) | Build with the BIOS API | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` | 40px | 300 | 46.4px (1.16) | normal (`tracking-normal` = `--tracking-normal: 0em`; computed `normal`) | none | rgb(201, 212, 228) `#c9d4e4` | **twkEverett** → paints `TWKEverett-Regular` (only the 400 face is loaded; weight 300 snaps to it, no synthetic) |
| **API lead paragraph** `r0.0.0.1.0` (`<p>`) | Run deep research, literature search, and… | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` | 18px | 400 | 30.96px (1.72) | normal | none | rgb(147, 154, 166) `#939aa6` | **Geist** (`Geist-Regular`, variable 100–900) |
| **Eyebrow** `r0.0.0.1.1.0` (`<span>` — no classes; styles come from wrapper `r0.0.0.1.1`: `flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2`) | Developers → renders "DEVELOPERS" | *(inherited)* `font-mono text-label-mono uppercase text-fg-muted` | 11px | 400 | 14.3px (1.3) | 1.54px (0.14em) | **uppercase** | rgb(147, 154, 166) | **Red Hat Mono** (`RedHatMono-Regular`) |
| **Outline CTA label** `r0.0.0.1.1.1` (`<a href="/developers">`) | Read the skill → renders "READ THE SKILL" | `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4` | 11px | 400 | 14.3px | 1.54px | **uppercase — inherited from wrapper `r0.0.0.1.1`, NOT from the `<a>`'s own classes** | rgb(201, 212, 228) | Red Hat Mono |
| **Final-CTA H2** `r1.0.0.1.0` (`<h2>`, contains a `<br>`) | Bring medicines / to patients faster | `max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg` (inside `text-center` stage `r1.0.0`) | 40px | 300 | 44px (1.1) | -0.8px (-0.02em) | none | rgb(201, 212, 228) (`--cc-stage-fg` `#c9d4e4`) | twkEverett → `TWKEverett-Regular`; `text-align: center` |
| **Filled CTA label** `r1.0.0.1.1.0` (`<a href="https://chat.bio.xyz/">`) | Try BIOS | `inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]` | 11px | 400 | 14.3px | 1.54px | **none** (mixed case "Try BIOS" — this one is NOT uppercased; `text-label-mono` never sets a transform) | rgb(5, 6, 8) `#050608` (`--cc-stage-bg`) on bg rgb(201, 212, 228) | Red Hat Mono; computed `text-align: center` |
| **"by" pill label** `r2.0.0.0.0.1.0` (`<span>`) | by → renders "BY" | `font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg` | 11px | 400 | **11px (`leading-none` = 1)** | 1.54px | uppercase | `rgba(255, 255, 255, 0.6)` (computed `oklab(0.999994 0.0000455677 0.0000200868 / 0.6)`; `.text-white\/60` = `rgba(255,255,255,.6)`) | Red Hat Mono |
| **Footer column headings** `r2.0.0.1.0.0` ("Platform"), `r2.0.0.1.1.0` ("Ecosystem") (`<p>`) | Platform / Ecosystem → "PLATFORM" / "ECOSYSTEM" | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` | 11px | 400 | 14.3px | 1.54px (0.14em) | uppercase | rgb(147, 154, 166) | Red Hat Mono |
| **Footer meta line** `r2.0.1.0` ("© 2026 BIO"), `r2.0.1.1` ("Berlin · Bengaluru" → "BERLIN · BENGALURU") (`<span>`) | © 2026 BIO / Berlin · Bengaluru | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` (identical to column headings) | 11px | 400 | 14.3px | 1.54px | uppercase | rgb(147, 154, 166) | Red Hat Mono (`©` U+00A9 and `·` U+00B7 both painted by Red Hat Mono — CDP-verified, no fallback face) |
| **Footer links (8)** `r2.0.0.1.0.1.{0..4}.0` (Vision, Blog, Atlas, Developers, Contact), `r2.0.0.1.1.1.{0..2}.0` (OpenLabs, BIOS Chat, OS Index) (`<a>`) | Vision, Blog, … | `inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` | **14px** | 400 | 23.1px (1.65) — box is `min-h-8` = 32px, text vertically centred | normal | none | rgb(147, 154, 166) → hover rgb(201, 212, 228) | Red Hat Mono (mixed case, no tracking) |

Non-text-owning but typographically relevant: the two logo SVGs (`r2.0.0.0.0.0.0` BIOS wordmark, `r2.0.0.0.0.1.1` "Bio" mark) are drawn paths, not font text — see Components/Layout.

Derived type-scale ratios (for a Tailwind port): `text-headline-1` = 30px×1.1 / −0.02em; `tablet:text-headline-1-lg` = 40px×1.1 / −0.02em; `text-body-lg` = 18px×1.65 (overridden here by `leading-[1.72]` → 30.96px); `text-body` = 14px×1.65 = 23.1px; `text-label-mono` = 11px×1.3 = 14.3px / 0.14em.

#### Font Families

- **twkEverett** (`--font-display`; **applied by the element rule `h1, h2, h3 { font-family: var(--font-display) }`, not by a class** — the two H2s carry no `font-*` family utility): `r0.0.0.0` and `r1.0.0.1.0` only. Computed stack (verbatim): `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. Loaded faces: `twkEverett 400` only (`TWKEverett_Regular…otf`); the 700 face is declared but never loaded. `document.fonts.check('300 40px twkEverett')` = `true`; CDP shows `TWKEverett-Regular` painted at `font-weight: 300`. → Clone: `font-heading` (Space Grotesk stand-in; keep `font-light`, as the existing Software/How-it-works headings do). `twkEverett Fallback` = `local(Arial)` with `size-adjust 109.91%`, `ascent-override 91.9%`, `descent-override 19.2%`.
- **Geist** (`font-sans`, `--font-sans`, inherited from `body`): only `r0.0.0.1.0` (API lead paragraph). Stack: `Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif`. `Geist Fallback` = `local(Arial)`, `size-adjust 104.76%`, `ascent-override 95.94%`, `descent-override 28.16%`.
- **Red Hat Mono** (`font-mono` → `--bios-font-mono`): every other text node — eyebrow, both CTA labels, "by", column headings, all 8 footer links, both meta lines. Stack: `"Red Hat Mono", "Red Hat Mono Fallback", "SF Mono", ui-monospace, Menlo, monospace`. Face is variable 300–700; only 400 is used. `Red Hat Mono Fallback` = `local(Arial)`, `size-adjust 134.59%`, `ascent-override 75.64%`, `descent-override 22.66%`.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`, `font-optical-sizing`, `text-rendering`, `font-stretch`: all default (`normal` / `auto` / `100%`) on every text node — verified by probe. `-webkit-font-smoothing: antialiased` comes from `<html class="… h-full antialiased">` (the clone's `layout.tsx` already has `antialiased`).

#### CSS Variables / tokens

Custom utilities this unit uses (site `@layer utilities`, read from the CSSOM; **not** in `custom-css.css`, **not** yet in `clone/src/app/globals.css`):

| Utility | Source rule (verbatim) | Resolved |
|---|---|---|
| `text-headline-1` | `font-size: 1.875rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 30px / 33px / −0.6px |
| `tablet:text-headline-1-lg` (`@media (min-width: 800px)`) | `font-size: 2.5rem; line-height: var(--tw-leading,1.1); letter-spacing: var(--tw-tracking,-.02em);` | 40px / 44px / −0.8px |
| `text-body-lg` | `font-size: 1.125rem; line-height: var(--tw-leading,1.65);` | 18px / 29.7px (here overridden to 30.96px) |
| `text-body` | `font-size: 0.875rem; line-height: var(--tw-leading,1.65);` | 14px / 23.1px |
| `text-label-mono` | `font-size: 0.6875rem; line-height: var(--tw-leading,1.3); letter-spacing: var(--tw-tracking,.14em);` | 11px / 14.3px / 1.54px |

Tailwind-stock utilities with the measured rules: `.leading-[1.16] { --tw-leading:1.16; line-height:1.16 }`, `.leading-[1.72] { --tw-leading:1.72; line-height:1.72 }`, `.tracking-normal { --tw-tracking:var(--tracking-normal); letter-spacing:var(--tracking-normal) }` (`--tracking-normal: 0em`), `.tracking-[0.14em] { --tw-tracking:.14em; letter-spacing:.14em }`, `.font-light { font-weight: var(--font-weight-light) }` (300), `.leading-none` (1), `.text-balance`, `.text-pretty`, `.uppercase`, `.max-w-[48ch] { max-width: 48ch }`.

Keep the `var(--tw-leading, …)` / `var(--tw-tracking, …)` indirection when adding these to `globals.css` — `leading-[1.16]`/`leading-[1.72]`/`tracking-normal`/`leading-none` rely on it to override the utility's default (same note as `docs/specs/pipeline/typography.md`). Drop-in (identical to the shared block other units use):

```css
@utility text-headline-1    { font-size: 1.875rem;  line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-headline-1-lg { font-size: 2.5rem;    line-height: var(--tw-leading, 1.1);  letter-spacing: var(--tw-tracking, -0.02em); }
@utility text-body-lg       { font-size: 1.125rem;  line-height: var(--tw-leading, 1.65); }
@utility text-body          { font-size: 0.875rem;  line-height: var(--tw-leading, 1.65); }
@utility text-label-mono    { font-size: 0.6875rem; line-height: var(--tw-leading, 1.3);  letter-spacing: var(--tw-tracking, 0.14em); }
```
(`text-body-lg` is new relative to the other units' shared block — flag below.) If the builder prefers explicit px (as `Software.tsx` does), the equivalent literal classes are listed in "Responsive Type Changes".

Color / font tokens read by this unit's text (`:root`, dark-only): `--text-primary` `#c9d4e4` (`text-fg`), `--text-secondary` `#939aa6` (`text-fg-secondary`), `--text-muted` `#939aa6` (`text-fg-muted`), `--cc-stage-fg` `#c9d4e4`, `--cc-stage-bg` `#050608`, `--green` `#8edc87` (hover fill of the "by" pill), `--bg` `#050608` (`text-bg`), `--color-white` `#fff`, `--font-display`, `--font-sans`, `--bios-font-mono`. Clone equivalents: `text-fg` → `text-bios-fg`; `text-fg-secondary`/`text-fg-muted` → `text-bios-muted`; `text-bg` → `text-bios-ink`; `text-green` → `text-bios-green`; `--cc-stage-*` are not defined in the clone (define on the stage element, or use literals `#c9d4e4` / `#050608`). (Colors agent owns final token mapping.)

#### Responsive Type Changes

The **only** width-driven type step in this unit is the `tablet:` (≥800px) switch on the two H2s. `phone:` (390) and `lg:` (1024) never change any font-size/line-height/letter-spacing; 1024 renders identically to 1440 for type, and 390 identically to 768. (Layout does change — see rows for boxes.) Values are computed px from `elements.<vw>.jsonl`.

| Element | 1440 | 1024 | 768 | 390 | Class causing it |
|---|---|---|---|---|---|
| API H2 `r0.0.0.0` (fs / lh / ls) | 40 / 46.4 / normal | 40 / 46.4 / normal | 30 / 34.8 / normal | 30 / 34.8 / normal | base `text-headline-1` (30px) → `tablet:text-headline-1-lg` (40px); `leading-[1.16] tracking-normal` at all widths. Explicit-px port: `text-[30px] tablet:text-[40px] leading-[1.16] tracking-normal` |
| API H2 box width / lines | 672 / 1 line (text 455px) | 464 / 1 line (455px) | 744 / 1 line (341.3px) | 366 / 1 line (341.3px) | grid cols (layout agent) |
| API lead `r0.0.0.1.0` (fs / lh / ls) | 18 / 30.96 / normal | 18 / 30.96 / normal | 18 / 30.96 / normal | 18 / 30.96 / normal | no responsive classes |
| API lead box width / height / lines | 572.8 / 92.9 / 3 | 464 / 123.8 / 4 | 572.8 / 92.9 / 3 | 366 / 154.8 / 5 | width = `min(column, 48ch = 572.832px)` |
| Eyebrow `r0.0.0.1.1.0` | 11 / 14.3 / 1.54 | same | same | same | — (wrapper only flips `flex-col`→`tablet:flex-row`) |
| "Read the skill" `r0.0.0.1.1.1` (type) | 11 / 14.3 / 1.54, uppercase | same | same | same | type never changes; **box** is `h-[50px] w-full` (768: 744×50, 390: 366×50, text centred by `justify-center`) below 800px and `tablet:h-11 tablet:w-auto tablet:px-4` (148×44) from 800px |
| Final-CTA H2 `r1.0.0.1.0` (fs / lh / ls) | 40 / 44 / −0.8 | 40 / 44 / −0.8 | 30 / 33 / −0.6 | 30 / 33 / −0.6 | `text-headline-1` → `tablet:text-headline-1-lg`. Explicit-px port: `text-[30px] leading-[33px] tracking-[-0.6px] tablet:text-[40px] tablet:leading-[44px] tablet:tracking-[-0.8px]` |
| Final-CTA H2 box / lines | 315.3×88, 2 lines ("Bring medicines" 300.3px / "to patients faster" 315.3px) | 315.3×88, same | 236.5×66 (225.2px / 236.5px) | 236.5×66, same | `<br>` forces the break at every width; `max-w-2xl` (672px) never binds |
| "Try BIOS" `r1.0.0.1.1.0` | 11 / 14.3 / 1.54, no transform | same | same | same | button 113.1×44 at every width (text 65.1px + `px-6`×2) |
| "by" `r2.0.0.0.0.1.0` | 11 / **11** / 1.54, uppercase | same | same | same | — |
| Column headings `r2.0.0.1.{0,1}.0` | 11 / 14.3 / 1.54 | same | same | same | box width changes (84 → 348 @768 → 159 @390) but type does not |
| Footer links ×8 | 14 / 23.1 / normal | same | same | same | box always 32px tall (`min-h-8`) |
| Meta lines `r2.0.1.{0,1}` | 11 / 14.3 / 1.54, uppercase | same | same | same | ≥1024: one row, `justify-between` (right line right-aligned at x=1277.5–1424 @1440); <1024: stacked `flex-col gap-2`, both left-aligned |

**Measured line breaks of the API lead paragraph** (from per-character rects; `text-wrap: pretty` in Chromium — reproduce with the same Geist metrics and it will break identically; line widths in px):
- 1440 (572.8 box): "Run deep research, literature search, and sandboxed data analysis" (540.9) / "over REST or MCP with a BIOS API key. The agent skill documents" (538) / "every endpoint, tool, and workflow." (285.3)
- 1024 (464 box): "Run deep research, literature search, and sandboxed" (429.4) / "data analysis over REST or MCP with a BIOS API" (394.1) / "key. The agent skill documents every endpoint, tool," (422.1) / "and workflow." (114.1)
- 768 (572.8 box): identical breaks to 1440.
- 390 (366 box): "Run deep research, literature search, and" (334.8) / "sandboxed data analysis over REST or" (311.5) / "MCP with a BIOS API key. The agent" (294.5) / "skill documents every endpoint, tool," (300.3) / "and workflow." (114.1)

#### Text Treatments

- **`text-transform: uppercase`** on: eyebrow (`r0.0.0.1.1.0`), "Read the skill" (inherited from wrapper `r0.0.0.1.1` — the builder must keep `uppercase` on the wrapper `div`, or add it to the `<a>`), "by", both column headings, both meta lines. **NOT uppercase:** both H2s, "Try BIOS", and the 8 footer links. Source strings are mixed-case (`Developers`, `Read the skill`, `by`, `Platform`, `Ecosystem`, `Berlin · Bengaluru`); only CSS uppercases them, so `innerText`/`content.txt` shows `DEVELOPERS`, `READ THE SKILL`, `BY`, `PLATFORM`, `ECOSYSTEM`, `BERLIN · BENGALURU`.
- **Letter-spaced micro-labels:** every 11px Red Hat Mono node has +1.54px (0.14em) tracking — including the *non-uppercase* "Try BIOS" (so it reads "T r y  B I O S"-wide). The 14px footer links have **no** tracking (`normal`). Both H2s: r0 `normal`, r1 −0.8px/−0.6px.
- **`text-wrap`:** `balance` on API H2 (`r0.0.0.0`; no visible effect — single line at all four widths); `pretty` on the API lead (`r0.0.0.1.0`; affects breaks above). Everything else `wrap`.
- **`max-width` in ch:** API lead `max-w-[48ch]` = **572.832px** at 18px Geist (1ch = 11.934px). Binds at 1440 and 768 (column ≥ 572.8); at 1024 (464) and 390 (366) the column is narrower so the box equals the column. Final-CTA H2 `max-w-2xl` = 672px (never binding; content is 315.3px at ≥800, 236.5px below).
- **Explicit line break:** final-CTA H2 markup is `Bring medicines<br>to patients faster` (no space, no `sr-only` duplicate). `textContent` = `Bring medicinesto patients faster`; `innerText` = `Bring medicines\nto patients faster`. Keep the literal `<br />` in JSX. It is `text-align: center` (parent `text-center`, `items-center`).
- **No** gradient text (`-webkit-text-fill-color` equals `color` on every node; `background-clip` is `border-box`), **no** text-shadow, **no** truncation/line-clamp/ellipsis (`white-space: normal`, `overflow-wrap: normal`, `hyphens: manual`), **no** blinking cursor, **no** text underline (links: `text-decoration-line: none` at rest and on hover), **no** `font-variant-numeric` (the "2026" in the meta line is just mono digits).
- **Hover / focus typography (color only; no size/weight/tracking/decoration change):**
  - "Read the skill" `r0.0.0.1.1.1`: color rgb(201, 212, 228) → rgb(0, 0, 0); background rgba(0,0,0,0) → rgb(255,255,255); border → rgb(255,255,255); `transition-colors` (0.15s cubic-bezier(0.4, 0, 0.2, 1)).
  - Footer links (8): color rgb(147, 154, 166) → rgb(201, 212, 228) (`hover:text-fg`); 0.15s cubic-bezier(0.4, 0, 0.2, 1); no underline (probe re-confirmed on `/blog`).
  - "by" pill `r2.0.0.0.0.1`: label color rgba(255,255,255,0.6) → rgb(5, 6, 8) (`group-hover:text-bg`) while the pill fill goes to rgb(142, 220, 135) and the "Bio" svg to rgb(5, 6, 8).
  - "Try BIOS": text color unchanged (rgb(5, 6, 8)); only `filter: brightness(1.08)` on the whole button, `transition-[filter]` 0.15s.
  - Logo link `r2.0.0.0.0.0`: no computed change. `focus-visible` on all of the above is a `ring-2 ring-white ring-offset-2` box ring only (no text change).
  - `@keyframes`/animations affecting text: none (`anims.json` is empty). The final-CTA canvas/SVG animate but carry no text.

#### Verbatim text inventory

DOM order (`dom.html`). "Visible" = as rendered (after `uppercase`); "Source" = the literal string in the DOM.

| # | Path | Source string | Rendered / notes |
|---|---|---|---|
| 1 | `r0` `<section aria-label>` | `Build with the BIOS API` | aria-label only (not visible) |
| 2 | `r0.0.0.0` `<h2>` | `Build with the BIOS API` | as-is |
| 3 | `r0.0.0.1.0` `<p>` | `Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.` | as-is |
| 4 | `r0.0.0.1.1.0` `<span>` | `Developers` | "DEVELOPERS" |
| 5 | `r0.0.0.1.1.1` `<a href="/developers">` | `Read the skill` | "READ THE SKILL" |
| 6 | `r1` `<section aria-label>` | `Get started` | aria-label only |
| 7 | `r1.0.0.0.0` (pentagon SVG wrapper) | *(none)* | `aria-hidden="true"`; svg `r1.0.0.0.0.0` has no `<title>`, `<text>` or `<desc>` |
| 8 | `r1.0.0.0.1` `<canvas data-animation-canvas="closing-cta">` | *(none)* | `aria-hidden="true"`, no fallback text |
| 9 | `r1.0.0.1.0` `<h2>` | `Bring medicines` `<br>` `to patients faster` | two lines, as-is |
| 10 | `r1.0.0.1.1.0` `<a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer">` | `Try BIOS` | as-is (not uppercased) |
| 11 | `r2.0.0.0.0.0` `<a href="/" aria-label>` | *(icon only)* | aria-label `BIOS home`; inner `<svg role="img" aria-label="BIOS" viewBox="0 0 74.9841 16">` (`r2.0.0.0.0.0.0`) |
| 12 | `r2.0.0.0.0.1` `<a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label>` | `by` + svg | aria-label `by Bio`; span text `by` (`r2.0.0.0.0.1.0`) renders "BY"; inner `<svg role="img" aria-label="Bio" viewBox="0 0 140 40">` (`r2.0.0.0.0.1.1`) |
| 13 | `r2.0.0.1.0` `<nav aria-label>` | `Platform` | aria-label `Platform` |
| 14 | `r2.0.0.1.0.0` `<p>` | `Platform` | "PLATFORM" |
| 15 | `r2.0.0.1.0.1.0.0` `<a href="https://ai.bio.xyz/blog/introducing-bios">` | `Vision` | same tab, absolute URL (no `target`/`rel`) |
| 16 | `r2.0.0.1.0.1.1.0` `<a href="/blog">` | `Blog` | — |
| 17 | `r2.0.0.1.0.1.2.0` `<a href="/agent-harness-atlas">` | `Atlas` | — |
| 18 | `r2.0.0.1.0.1.3.0` `<a href="/developers">` | `Developers` | — |
| 19 | `r2.0.0.1.0.1.4.0` `<a href="/contact">` | `Contact` | — |
| 20 | `r2.0.0.1.1` `<nav aria-label>` | `Ecosystem` | aria-label `Ecosystem` |
| 21 | `r2.0.0.1.1.0` `<p>` | `Ecosystem` | "ECOSYSTEM" |
| 22 | `r2.0.0.1.1.1.0.0` `<a href="https://openlabs.bio.xyz" target="_blank" rel="noreferrer">` | `OpenLabs` | — |
| 23 | `r2.0.0.1.1.1.1.0` `<a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer">` | `BIOS Chat` | — |
| 24 | `r2.0.0.1.1.1.2.0` `<a href="https://index.bio.xyz" target="_blank" rel="noreferrer">` | `OS Index` | destination `https://index.bio.xyz` |
| 25 | `r2.0.1.0` `<span>` | `© 2026 BIO` | "© 2026 BIO" |
| 26 | `r2.0.1.1` `<span>` | `Berlin · Bengaluru` (U+00B7 middle dot, single spaces) | "BERLIN · BENGALURU" |

Notes: no `sr-only` text, no `alt`s, no `title` attributes and no tooltips exist in this unit (grep of `dom.html`). The `content.txt` line `BY` preceding `PLATFORM` is the uppercased "by" pill label, not extra copy. Order in `dom.html` puts the logo + "by" pill (row 11–12) before the two `<nav>`s; visually the logo cluster is on the left and the nav columns on the right at ≥1024.

### Flags for merge

1. **Missing shared utility `text-body-lg`.** The other units' drop-in block defines `text-headline-1`, `text-headline-1-lg`, `text-body`, `text-label-mono` but not `text-body-lg` (18px, `line-height: var(--tw-leading,1.65)`), which the API lead paragraph needs (the `leading-[1.72]` override then gives 30.96px). None of these utilities exist in `clone/src/app/globals.css` yet — whoever merges must add them once (block above), or the builder uses explicit px.
2. **`uppercase` on "Read the skill" is inherited** from its wrapper `div` (`r0.0.0.1.1`), not from the link's classes; "Try BIOS" is deliberately *not* uppercase even though it shares `font-mono text-label-mono`. Components/Layout agents: keep the wrapper classes on the API-CTA row.
3. **Heading font-family comes from the `h1,h2,h3` element rule**, not a class. In the clone that means adding `font-heading` to both H2s. twkEverett only ships weight 400 (Regular) and the site renders it at `font-weight: 300` without synthesis, so it looks like Regular; Space Grotesk 300 (`font-light`) will look slightly lighter than the source — same trade-off already accepted in the Software / How-it-works headings. Consider `font-normal` if visual weight parity matters more than class parity (decision for the merger; not verified visually).
4. **API H2 vs final-CTA H2 differ in leading/tracking:** `r0` overrides to `leading-[1.16] tracking-normal` (46.4px / 0), `r1` uses the utility defaults (44px / −0.8px). At 768/390 they are 34.8px/0 and 33px/−0.6px respectively. `r0` H2 markup is byte-identical to the Software section's H2 classes (`Software.tsx` already ports them).
5. **CSS variables used by text classes (`--cc-stage-fg`, `--cc-stage-bg`, `--text-*`) are not defined in the clone.** `text-[var(--cc-stage-fg)]` / `bg-[var(--cc-stage-fg)]` / `text-[var(--cc-stage-bg)]` resolve to `#c9d4e4` / `#050608`; `.cc-stage` also sets `color: var(--cc-stage-fg); background: var(--cc-stage-bg); transition: background-color .3s, color .3s` (`custom-css.css`). The site's `[data-theme="light"]` variants in that file are unreachable (site is permanently `data-theme="dark"`).
6. **`Vision` link href is absolute** (`https://ai.bio.xyz/blog/introducing-bios`, same tab, no `rel`) while the sibling internal links are relative; keep verbatim (build-time route mapping may rewrite it to the same URL).
7. `text-wrap: pretty` line breaks were measured in headless Chromium; if the clone's Geist (next/font) subset or engine differs, breaks could differ by a word — compare against the four break lists above.
8. Nothing here required guessing; no `[UNVERIFIED]` values. Hover of "Read the skill" comes from `hover.json` (not re-driven); footer link hover re-confirmed live.

---

# Colors

### Colors — Footer (API CTA `r0` + final CTA `r1` + site footer `r2`)

Sources: `docs/qa/sections/footer/{elements.1440.jsonl, hover.json, custom-css.css, dom.html, svgs/0-2.svg}`, `docs/qa/styles.json`, the site's two compiled stylesheets, plus isolated Playwright probes (scratchpad `footer-colors/`): `CanvasRenderingContext2D` draw-call hooks on `canvas[data-animation-canvas="closing-cta"]`, pixel sampling of `.cc-stage` screenshots, `prefers-color-scheme: dark|light` A/B runs, hover/focus computed-style reads (`window.innerWidth === 1440` asserted every run). To get exact canvas/SVG parameters I also **read the site's public JS chunk for the closing-CTA visuals** (`PixelGrid`, `ProtocolPentagon`) and cross-checked every number against the hooked draw calls; the spec below describes it in prose/pseudocode only.

Every color in this unit is a non-responsive class: `elements.{1024,768,390}.jsonl` show **no color/opacity difference by path vs 1440** (only geometry changes). One color table covers all four viewports.

Element paths: `r0` = `main > *:nth-child(11)` (API CTA), `r1` = `:nth-child(12)` (final CTA / stage), `r2` = `<footer>`.

#### Palette

Site semantic utilities used by this unit (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `bg-bg`, `text-bg`, `text-green`, `border-border-default`, `hover:border-green`, `hover:bg-green`, `ring-offset-bg`) resolve to the site's `--text-primary / --text-secondary / --text-muted / --bg / --green / --border-default` (all aliases of `--bios-color-*`, see CSS Custom Properties). **The clone's `globals.css` defines none of those utility names** — port by substituting the token utility in the "clone class" column (values are identical).

| Role | Exact value | Existing token / utility in globals.css | Source class → clone class | Used on (paths) |
|---|---|---|---|---|
| Page / stage / footer background (ink) | `#050608` = `rgb(5, 6, 8)` | `bg-bios-ink` (`--color-bios-ink`) | `bg-bg` → `bg-bios-ink`; `--cc-stage-bg` → `bg-bios-ink` | `r1.0.0` (`.cc-stage` bg), `r2` (footer bg), `body` (`background:var(--bg)`), also text color on filled CTA (`r1.0.0.1.1.0`) and on hovered "by Bio" pill (`r2.0.0.0.0.1.0/.1`) |
| Primary foreground | `#c9d4e4` = `rgb(201, 212, 228)` | `text-bios-fg` / `bg-bios-fg` | `text-fg` → `text-bios-fg`; `text-[var(--cc-stage-fg)]` → `text-bios-fg`; `bg-[var(--cc-stage-fg)]` → `bg-bios-fg` | `r0.0.0.0` (H2), `r0.0.0.1.1.1` (outline CTA label, rest), `r1.0.0.1.0` (H2), `r1.0.0.1.1.0` (**background** of "Try BIOS"), hover text of all 8 footer links |
| Secondary / muted foreground (`--text-secondary` = `--text-muted`, identical) | `#939aa6` = `rgb(147, 154, 166)` | `text-bios-muted` | `text-fg-secondary`, `text-fg-muted` → `text-bios-muted` | `r0.0.0.1.0` (lead `<p>`), `r0.0.0.1.1` + `r0.0.0.1.1.0` (eyebrow "DEVELOPERS"), `r2.0.0.1.0.0` / `r2.0.0.1.1.0` (column headings), 8 footer links `r2.0.0.1.0.1.{0-4}.0`, `r2.0.0.1.1.1.{0-2}.0` (rest), `r2.0.1.0` / `r2.0.1.1` (© / BERLIN · BENGALURU) |
| Green (accent) | `#8edc87` = `rgb(142, 220, 135)` | `text-bios-green` / `bg-bios-green` / `border-bios-green` | `text-green` → `text-bios-green`; `hover:bg-green` → `hover:bg-bios-green`; `hover:border-green` → `hover:border-bios-green` | `r2.0.0.0.0.1.1` ("Bio" mark, rest), hover fill+border of `r2.0.0.0.0.1` pill, canvas dots (`rgba(142,220,135,α)`), pentagon nodes/kites/floaters/rings |
| Pure white | `#ffffff` = `rgb(255, 255, 255)` | Tailwind default `white` (`text-white`, `ring-white`, `hover:bg-white`, `hover:border-white`) | verbatim | `r2.0.0.0.0.0` (BIOS wordmark link `text-white` → svg `currentColor`), hover fill/border of `r0.0.0.1.1.1`, focus ring outer 2px on all links + Try BIOS, pentagon glint stop-color (dark scheme) |
| Pure black | `#000000` | Tailwind default `black` (`hover:text-black`) | verbatim | hover label of `r0.0.0.1.1.1` |
| Outline-button border (rest) | `lab(27.036 0 0)` → sRGB `rgb(64, 64, 64)` = `#404040` (site's `--color-neutral-700`) | Tailwind default `neutral-700` (≈ `oklch(37.1% 0 0)`, same sRGB) | `border-neutral-700` verbatim | `r0.0.0.1.1.1` |
| Divider / footer top border | `rgba(201, 212, 228, 0.12)` = `#c9d4e41f` (alpha 31/255; computed prints 0.12) | `border-bios-border` (`--color-bios-border` = `#c9d4e41f`) | `border-border-default` → `border-bios-border` | `r2` (`border-t`), `r2.0.1` (`border-t`); over #050608 composites to ≈ `rgb(29, 31, 35)` |
| "by" pill border (rest) | `rgba(255, 255, 255, 0.15)` (= `#ffffff26`; computed `oklab(0.999994 … / 0.15)`) | NEW-ish — Tailwind `white/15` (no bios token) | `border-white/15` verbatim | `r2.0.0.0.0.1`; composites to ≈ `rgb(43, 43, 45)` |
| "by" label (rest) | `rgba(255, 255, 255, 0.6)` (= `#fff9`) | Tailwind `white/60` | `text-white/60` verbatim | `r2.0.0.0.0.1.0`; composites to ≈ `rgb(155, 155, 156)` |
| Filled-CTA text | `#050608` | `text-bios-ink` | `text-[var(--cc-stage-bg)]` → `text-bios-ink` | `r1.0.0.1.1.0` |
| Canvas dot color | `rgba(142, 220, 135, α)`, α 0.012–0.15 (see Canvas section) | `bios-green` RGB (`GREEN_RGB = "142, 220, 135"` in source) | JS-driven | `r1.0.0.0.1` |
| Pentagon edge/curve stroke | **dark OS scheme:** `#939AA6` (`--color-bios-muted`); **light OS scheme:** `#3d3d3d` — see SVG section | `bios-muted` (dark) / **NEW** `#3d3d3d` (light) | attr, not class | `r1.0.0.0.0.0` |

No other colors exist in the unit (no gradients, no images, no shadows, no scrims). Total distinct opaque colors: 5 (`#050608`, `#c9d4e4`, `#939aa6`, `#8edc87`, `#fff`/`#000`) + `#404040` + the alpha variants above.

#### Backgrounds

- **Page**: `body { background: var(--bg) }` = `#050608`; `<html data-theme="dark">`, `color-scheme: dark`.
- **`r0` section / `r1` section wrappers / `r0`–`r1` inner containers**: transparent (`backgroundColor` absent from `s`, i.e. `rgba(0,0,0,0)`), so the page `#050608` shows through.
- **`r1.0.0` `.cc-stage`** (`cc-stage relative isolate … overflow-hidden rounded-[32px]`): `background-color: rgb(5, 6, 8)` from `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color 0.3s, color 0.3s }` (custom-css.css). **Identical to the page color, so the 32px-rounded card has no visible edge** — no border, no shadow, no gradient, no outline (verified: no border/box-shadow keys on `r1.0.0`). Keep `overflow-hidden rounded-[32px] isolate` anyway (they clip the SVG and scope the canvas blend).
- **`r2` footer**: `background-color: rgb(5, 6, 8)` (`bg-bg`), opaque, + `border-top: 1px solid rgba(201, 212, 228, 0.12)`.
- **No `background-image` anywhere in the unit** (no gradient strings, no `url()`), no noise/mesh layer, no `::before`/`::after` pseudo backgrounds (none reported in the data). The only "gradient" is SVG-internal (`#cta-penta-glance`, stroke-only — see SVG section).
- **Stacking order inside the stage, bottom → top** (DOM order; `.cc-stage` is `isolate`, so the canvas' `screen` blend only sees layers inside the stage):
  1. `.cc-stage` background `#050608`
  2. Pentagon SVG (`r1.0.0.0.0.0`) in `div.absolute.inset-0.grid.place-items-center`
  3. `canvas.cc-pixel-grid` (`r1.0.0.0.1`), `position:absolute; inset:0`, **`mix-blend-mode: screen`** (custom-css.css `.cc-pixel-grid { mix-blend-mode: screen; }`)
  4. Content column `div.relative.z-[4]` (H2 + "Try BIOS"), opaque text over everything.
  Layers 2–3 sit in `div[data-animation-active].pointer-events-none.absolute.inset-0`.

#### Borders, Shadows, Effects

| Element (path) | Border | Shadow / filter / blend / opacity |
|---|---|---|
| `r0.0.0.1.1.1` "Read the skill" | `1px solid rgb(64, 64, 64)` (`border border-neutral-700`), `rounded-full` | none at rest |
| `r1.0.0.1.1.0` "Try BIOS" | none | none at rest (`transition-[filter]`); hover `filter: brightness(1.08)` |
| `r2` footer | top `1px solid rgba(201, 212, 228, 0.12)` | none |
| `r2.0.1` meta row | top `1px solid rgba(201, 212, 228, 0.12)` (`border-t border-border-default pt-6`) | none |
| `r2.0.0.0.0.1` "by Bio" pill | `1px solid rgba(255, 255, 255, 0.15)`, `rounded-full` | none |
| `r1.0.0.0.1` canvas | none | `mix-blend-mode: screen`; `opacity` 1 (light-theme rule `opacity:.92`/`multiply` exists in CSS but is unreachable, see Dark/light) |
| Everything else | none | `box-shadow: none`, `text-shadow: none`, `filter: none`, `backdrop-filter: none` |

- **Focus rings (box-shadow)** on the 8 footer links, the BIOS wordmark link, the "by Bio" pill and "Try BIOS" (`focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg`; for Try BIOS the offset color is `var(--cc-stage-bg)`, same value): measured computed `box-shadow` = `0 0 0 2px rgb(5, 6, 8), 0 0 0 4px rgb(255, 255, 255)` (offset ring `#050608` 2px, then white ring out to 4px). "Read the skill" (`r0.0.0.1.1.1`) has **no ring classes** — it shows only the browser's default focus outline (below).
- All elements also report `outline: <currentColor> none 3px` at rest (site base rule); on `:focus-visible` the UA supplies `outline: auto 1px` colored the UA focus-ring color, measured `rgb(153, 200, 255)` (Chromium's `color-scheme: dark` default). Nothing custom.
- Translucent layers with alpha < 1: the `rgba(201,212,228,.12)` dividers, `white/15` border, `white/60` label, and the canvas/SVG greens listed below. **No `opacity` property, gradient overlay, scrim or blur exists in the unit.**

#### Interactive state colors

Transitions: every `transition-colors` element uses **150ms `cubic-bezier(0.4, 0, 0.2, 1)`** over `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-from/via/to` (Tailwind v4 default; ports verbatim). "Try BIOS" uses `transition-[filter]` = `filter 0.15s cubic-bezier(0.4, 0, 0.2, 1)`.

| Element (path) — classes | State | From → To (computed) |
|---|---|---|
| "Read the skill" `r0.0.0.1.1.1` — `… border border-neutral-700 … text-fg transition-colors hover:border-white hover:bg-white hover:text-black …` | `:hover` | `color` `rgb(201, 212, 228)` → `rgb(0, 0, 0)`; `background-color` `rgba(0, 0, 0, 0)` → `rgb(255, 255, 255)`; all four `border-*-color` `lab(27.036 0 0)` (`rgb(64,64,64)`) → `rgb(255, 255, 255)` (hover.json) |
| "Try BIOS" `r1.0.0.1.1.0` — `… bg-[var(--cc-stage-fg)] … text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] …` | `:hover` | only `filter` `none` → `brightness(1.08)` (hover.json). `color`/`background-color` do not change. Pixel-verified rendered fill `rgb(201, 212, 228)` → `rgb(217, 229, 246)` (= 201/212/228 × 1.08) |
| BIOS wordmark link `r2.0.0.0.0.0` — `text-white` | `:hover` | **NO visible computed-style change** (hover.json) |
| "by Bio" pill `r2.0.0.0.0.1` — `group … border border-white/15 … transition-colors hover:border-green hover:bg-green` | `:hover` | pill `background-color` `rgba(0, 0, 0, 0)` → `rgb(142, 220, 135)`; pill `border-*-color` `rgba(255, 255, 255, 0.15)` → `rgb(142, 220, 135)`; child span "by" `color` `rgba(255, 255, 255, 0.6)` → `rgb(5, 6, 8)` (`group-hover:text-bg`); child svg `color`/`fill` `rgb(142, 220, 135)` → `rgb(5, 6, 8)` (`group-hover:text-bg`). Re-verified by direct hover read (all four values) |
| Footer links (8) `… font-mono text-body text-fg-secondary transition-colors hover:text-fg …` | `:hover` | `color` `rgb(147, 154, 166)` → `rgb(201, 212, 228)` (hover.json measured on "Vision" `r2.0.0.1.0.1.0.0`; the other 7 have the identical class string, so identical) |
| All above ring-bearing elements | `:focus-visible` | `box-shadow` none → `0 0 0 2px rgb(5, 6, 8), 0 0 0 4px rgb(255, 255, 255)` (+ UA outline, above). No color transition on focus (ring is not in the transition list) |
| Everything | `:active`, selected, expanded, disabled | No `active:`/`aria-*`/`data-*` variants in any class string in the unit — **no change**. |

Section H2s, lead paragraph, eyebrow, column headings, meta row: static, no hover.

#### Canvas / SVG / Lottie colors

##### `canvas.cc-pixel-grid` (`r1.0.0.0.1`) — ambient, **not** pointer-reactive

Answer to RECON's open question: **pure ambient**. The element and its parents are `pointer-events-none`, and the component (source read) registers no mouse/pointer/touch handling. Measured: 87 frames in 3 s with no pointer; moving the pointer to centre/left/right/out of the stage produced changes no larger than the time-drift between frames (mean |Δα| per cell ≈ 0.002–0.004 either way; no local spike at the pointer).

Facts measured with a `fillRect` hook (1440 viewport, DPR 1): canvas backing `1408×688` = CSS size (source: `dpr = min(devicePixelRatio, 2)`, backing = `round(css·dpr)`, `setTransform(dpr,0,0,dpr,0,0)`, `ResizeObserver` re-sizes and redraws immediately); every frame = one `clearRect(0,0,1408,688)` then **≈ 11,950–12,600 `fillRect(x, y, 1, 1)`** calls, all `globalAlpha = 1`, `globalCompositeOperation = source-over`, every `fillStyle` = `rgba(142, 220, 135, α)`; x ∈ {1, 7, 13, …} and y ∈ {1, 7, 13, …} (pitch **6 CSS px**, 1 px inset); frame interval 35–37 ms (source caps at ~30 fps: skips a rAF tick when < 33 ms since last draw). Effect is only alive while in view + tab visible + `prefers-reduced-motion` not set; otherwise it paints one static frame (reduced motion: time 0, no bursts) and stops.

Two layers, both the same color `rgba(142, 220, 135, α)`, no trails (canvas cleared every frame):

1. **Drifting speckle field (dark theme)** — for every even cell index `n ∈ [0..ceil(W/3)]`, `t ∈ [0..ceil(H/3)]` step 2 (so a dot every 6 px), with `T` = seconds since start (accumulated rAF dt):
   ```
   v = 0.72*N(0.022*n + 0.05*T, 0.028*t − 0.035*T) + 0.28*N(0.08*n − 0.02*T, 0.075*t + 0.045*T)
   α = 0.10 * ( max(0, v − 0.28) / 0.72 ) ^ 2.2          // 0.10 = dark-theme peak; skip dot if α < 0.012
   fillStyle = rgba(142,220,135, α.toFixed(4)); fillRect(3*n + 1, 3*t + 1, 1, 1)
   ```
   `N` = 2-D value noise, lattice hash `frac(43758.5453 * sin(127.1*x + 311.7*y))`, smoothstep `s(f)=f²(3−2f)` bilinear interpolation. Measured field: α ∈ [0.012, 0.10] (Chromium quantizes to 8-bit: serialized values 0.01, 0.016, 0.02, 0.024, 0.027, 0.03, …); mean α ≈ 0.030; ~44 % of grid cells drawn; big empty patches where noise < threshold; the pattern drifts slowly (mean |Δα| ≈ 0.002 over 1 s, ≈ 0.007 over 4 s, decorrelated by ~10 s).
2. **Tendril bursts** — random-walk "circuit traces" that grow, hold, then fade. First burst not before `T = 1.2 s`; afterwards the next spawn is scheduled `0.35 s` later with 25 % probability, else `1.4·(0.7 + 2.2·rand)` s (0.98–4.06 s). Each burst: origin `x ∈ 8–92 %`, `y ∈ 10–70 %` of the 3-px cell grid (must be > 55 cells Manhattan from live bursts, 8 tries); walk of 48–103 steps, heading jitter ±0.225 rad/step with a 7 % chance of a ±0.9 rad kink, each visited cell kept with p = 0.55; up to two levels of side-branches (3.5 %/step after step 6); 40 % chance of a second walk from the same origin. Duration `1.1 + 0.7·rand` s: the growth front advances over the first 62 % of the life, then the whole burst fades linearly to 0 over the last 38 %. Per drawn cell per frame: dropped if `hash(3*i+seed, floor(30*T)) < 0.3`; else `α = 0.15 * fade * (0.4 + 0.6*hash(i+seed, floor(30*T)))` (so **0.06–0.15**), `fillRect(3*x+1, 3*y+1, 1, 1)` (bursts live on the 3-px lattice, not only the 6-px one).

Effective on-screen color (canvas `screen` over `#050608`; `out = Cb + α·Cs·(1−Cb)` per channel; last three rows pixel-sampled from `.cc-stage` screenshots): 

| α | composited |
|---|---|
| 0.012 (min drawn) | `rgb(7, 9, 10)` (measured) |
| 0.030 (mean) | `rgb(9, 12, 12)` (measured) |
| 0.070 | `rgb(15, 22, 18)` (measured brightest speckle in one frame) |
| 0.100 (field max) | ≈ `rgb(19, 28, 21)` (computed) |
| 0.150 (burst max) | `rgb(27, 39, 28)` (measured) |

So the grid is a ~1–2 % luminance texture. **Do not brighten it** to make it "visible" — it is that faint on the live site (`shot-*-r1.png` barely shows it).

##### Pentagon SVG (`r1.0.0.0.0.0`, `svgs/0.svg`, `viewBox="0 0 400 400"`, root `fill="none"`)

Geometry is another agent's job; colors, layered inside one rotating `<g>` (`animateTransform rotate 0→360 about 200,200, 240 s, linear, infinite`), bottom → top in DOM order:

| Layer | Stroke / fill | Notes |
|---|---|---|
| 5 curved edges (`M … C …`, ids `cta-penta-curve-0..4`) | stroke = **T**, `stroke-opacity` **0.35** (dark scheme) / 0.42 (light scheme), `stroke-width 1`, `vector-effect: non-scaling-stroke` | composited over #050608: dark ≈ `rgb(55, 58, 63)`, light ≈ `rgb(29, 29, 30)` |
| 8 floaters (1×1 unit `rect`, `x=y=-0.5`) riding the curves via `animateMotion` (14 s / 16.2 s / 18.4 s / 20.6 s / 22.8 s, `rotate=auto`, begin 1.35 s × i) with a perpendicular bob (`translate 0,−k ↔ 0,k`, 2.6–3.3 s) | `fill="rgba(142, 220, 135,0.9)"` | ≈ `rgb(128, 199, 122)` |
| 5 straight edges (`M … L …`, `stroke-linejoin: round`) | stroke = **T**, `stroke-opacity` **0.5** (dark) / 0.48 (light) | dark ≈ `rgb(76, 80, 87)`, light ≈ `rgb(32, 32, 33)` |
| 5 "glance" overlays on the same straight edges | `stroke="url(#cta-penta-glance)"`, width 1, non-scaling | `linearGradient id="cta-penta-glance" x1=0 y1=0 x2=1 y2=1` (objectBoundingBox): stops `0 → G@0`, `0.38 → G@0`, `0.5 → G@0.9`, `0.62 → G@0`, `1 → G@0` with **G = `#ffffff` (dark) / `#0a0a0a` (light)**; `<animateTransform attributeName="gradientTransform" type="translate" from="-1.2 -1.2" to="1.2 1.2" dur="3.6s" repeatCount="indefinite">` — a narrow glint (peak α 0.9 ≈ `rgb(237, 237, 238)` in dark) sweeping diagonally each edge every 3.6 s. On the horizontal bottom edge the bbox has zero height, so by SVG rules the gradient stroke does not paint there `[UNVERIFIED visually]` |
| 5 kite polygons at each vertex (4 pts, ≈ 7√2 long) | `stroke="rgba(142, 220, 135,0.65)"`, width 1, `fill="none"` | ≈ `rgb(94, 145, 91)` |
| 5 node dots (`r=2.4`) | `fill="rgba(142, 220, 135,0.9)"` | ≈ `rgb(128, 199, 122)` |
| 5 pulse rings (`r=6` base, `fill` none) | `stroke="rgba(142, 220, 135,0.5)"` × animated `stroke-opacity` `0.55 ; 0 ; 0.55` (4.5 s, begin 0.9 s × i, linear) → effective peak α 0.275 (≈ `rgb(43, 65, 43)`) fading to 0; `r` animates `4 ; 9 ; 4` | top-most layer |

**Theme quirk (important):** the pentagon component picks **T** and **G** via `useBiosTheme()`, which does **not** read `<html data-theme>`. It reads `localStorage['bios-theme']` (never written anywhere on the site) and otherwise `matchMedia('(prefers-color-scheme: dark)')`, starting from `"dark"` before hydration. I A/B-tested with Playwright:

| OS scheme | T | curve / edge stroke-opacity | G | `data-theme` / page bg |
|---|---|---|---|---|
| `dark` | `#939AA6` | 0.35 / 0.5 | `#ffffff` | dark / `#050608` |
| `light` (headless-Chromium default) | `#3d3d3d` | 0.42 / 0.48 | `#0a0a0a` | dark / `#050608` (unchanged) |

`docs/qa/sections/footer/svgs/0.svg` and every `shot-*-r1.png` were captured in **light-scheme headless**, so they show the dim `#3d3d3d` variant. A dark-OS visitor sees the brighter `#939AA6` variant (verified; another agent already saved that markup at `docs/qa/assets/footer/cta-penta.dark.svg`). All green layers are identical in both variants. **Recommendation:** implement the dark variant (T=`#939AA6`, 0.35 / 0.5, G=`#ffffff`) unconditionally — the clone is permanently dark; the light variant would render a near-invisible outline on `#050608`.

##### Other inline SVGs

- `r2.0.0.0.0.0.0` (`svgs/1.svg`, BIOS wordmark): single `fill="currentColor"`, no explicit fill/stroke on paths; color from parent link `text-white` → `rgb(255, 255, 255)`; no hover change. Reuse `BiosWordmark` (uses `currentColor`) with `text-white`.
- `r2.0.0.0.0.1.1` (`svgs/2.svg`, "Bio" mark, `viewBox="0 0 140 40"`): single `fill="currentColor"`; `text-green` → `rgb(142, 220, 135)`, `group-hover:text-bg` → `rgb(5, 6, 8)`, `transition-colors` 150 ms. Reuse `BioWordmark`.
- No Lottie in this unit.

#### CSS Custom Properties

Resolved on `:root` (`<html data-theme="dark">`):

| Property | Resolved value | Read by | In clone `globals.css`? |
|---|---|---|---|
| `--cc-stage-bg` | `#050608` (`var(--bios-color-ink)`; `:root,[data-theme=dark]`) | `.cc-stage` background, "Try BIOS" text, ring-offset | **NEW** — not registered. Either add `--cc-stage-bg: var(--color-bios-ink)` (+ `--cc-stage-fg`) to `:root`, or use `bg-bios-ink` / `text-bios-ink` directly |
| `--cc-stage-fg` | `#c9d4e4` (`var(--bios-color-fg)`) | H2 color, "Try BIOS" fill, `.cc-stage { color }` | **NEW** (as above) → `text-bios-fg` / `bg-bios-fg` |
| `--bg` (via `--ide-bg`) | `#050608` | `bg-bg`, `text-bg`, `ring-offset-bg`, body | equals `--color-bios-ink` |
| `--text-primary` (via `--ide-fg`) | `#c9d4e4` | `text-fg` | equals `--color-bios-fg` |
| `--text-secondary`, `--text-muted` (via `--ide-muted`) | `#939aa6` (both) | `text-fg-secondary`, `text-fg-muted` | equals `--color-bios-muted` |
| `--green` (via `--ide-green`) | `#8edc87` | `text-green`, `hover:bg-green`, `hover:border-green` | equals `--color-bios-green` |
| `--border-default` (via `--bios-border-default`) | `#c9d4e41f` | `border-border-default` | equals `--color-bios-border` |
| `--color-white` / `--color-black` | `#fff` / `#000` | `text-white`, `ring-white`, `hover:bg-white`, `hover:text-black` | Tailwind defaults |
| `--color-neutral-700` | `lab(27.036% 0 0)` ≈ `#404040` | `border-neutral-700` | Tailwind default (`oklch(37.1% 0 0)`, same sRGB) |
| Unreachable light-theme overrides | `--cc-stage-bg: #c8e8b8`, `--cc-stage-fg: #0a0a0a` (`[data-theme=light]`) | — | do **not** port |

Unrelated tokens in `styles.json` (`--glass-stage-*`, `--rl-*`, `--pl-*`, `--de-*`, …) are not read by this unit.

#### Dark/light, transparency, blur

- The unit is **permanently dark**: `<html data-theme="dark" style color-scheme: dark>` is server-rendered; grep of both compiled stylesheets finds **no `@media (prefers-color-scheme)`**; nothing in the JS chunks writes `data-theme` or `bios-theme` (there is no theme toggle). The `[data-theme=light]` rules that exist (`--cc-stage-* : #c8e8b8 / #0a0a0a`, `.cc-pixel-grid { mix-blend-mode: multiply; opacity: .92 }`, canvas `isLightTheme()` branch with α peaks 0.15 / 0.2025) are dead code for the clone.
- The **one** place OS color scheme leaks in is the pentagon's stroke/glint palette (see the table above) — a real `prefers-color-scheme` dependency via JS.
- Transparency inventory: dividers `rgba(201,212,228,.12)`, pill border `rgba(255,255,255,.15)`, pill label `rgba(255,255,255,.6)`, canvas dots α 0.012–0.15 (screen-blended), SVG greens α 0.9 / 0.65 / 0.5 (ring ×0.55 animated), SVG neutral strokes α 0.35–0.5, glint α 0.9.
- **`backdrop-filter` / blur: none** anywhere in the unit (no element reports `backdropFilter`, `filter` only appears on hover for "Try BIOS", no blur in the SVG).

### Flags for merge

1. **Pentagon palette depends on OS scheme (JS), not on `data-theme`.** Provided extraction/screenshots = light-scheme variant (`#3d3d3d`, .42/.48, glint `#0a0a0a`); real dark-OS visitors get `#939AA6`, .35/.5, glint `#fff`. I recommend hard-coding the dark variant; expect the recorded `shot-*-r1.png` lines to look ~2.5× dimmer than the clone (edge ≈ `rgb(32,32,33)` vs `rgb(76,80,87)`). Layout/Components should use `docs/qa/assets/footer/cta-penta.dark.svg` (already matches) or regenerate from these values.
2. **RECON open question answered:** `cc-pixel-grid` is purely ambient (drifting value-noise speckle + random tendril bursts), no pointer reaction. Full parameters above; Animation/Components can port the pseudocode 1:1. Sampled at 1440/DPR 1 only — the rules are viewport-independent in source (cell count follows `clientWidth/Height`, DPR capped at 2), not re-sampled at 1024/768/390 `[UNVERIFIED by measurement]`.
3. The canvas is ~1–2 % luminance (peak composite `rgb(27,39,28)` on `rgb(5,6,8)`): any screenshot diff will barely notice it; still implement (`mix-blend-mode: screen` is essential, it is what keeps the dots from tinting the SVG/heading).
4. The clone lacks the site's semantic utilities (`text-fg`, `text-fg-secondary`, `text-fg-muted`, `bg-bg`, `text-bg`, `text-green`, `border-border-default`, `hover:bg-green`, `hover:border-green`, `ring-offset-bg`) and `--cc-stage-*`; Phase-4 should substitute the bios token utilities from the Palette table (identical values) or add `--cc-stage-bg/fg` to `:root`. `neutral-700`, `white/15`, `white/60`, `ring-white` are Tailwind defaults and port verbatim.
5. Clone's base layer sets `* { @apply … outline-ring/50 }` (shadcn), which would tint the UA `outline: auto` focus ring green/50 %; the source shows the UA default `rgb(153,200,255)` (plus the 2px/4px ring on ring-bearing elements). Minor; only matters for keyboard-focus screenshots. "Read the skill" has *no* ring classes on the source — do not add one.
6. "Try BIOS" text is **not** uppercased and its hover is `filter: brightness(1.08)` (not a color swap) — do not model it after the "Read the skill" invert-to-white hover.
7. Unverified: the glint on the horizontal bottom pentagon edge (zero-height bbox → likely not painted) — visual check by the Animation agent.

---

# Spacing

### Spacing — Footer (API CTA `r0` + final CTA `r1` + site `<footer>` `r2`)

> Sources: `docs/qa/sections/footer/elements.{1440,1024,768,390}.jsonl` (paths `r0.*`, `r1.*`, `r2.*`, `rect.y` root-relative),
> `dom.html`, `meta.json`, `hover.json`, `custom-css.css`, the 12 screenshots (all viewports viewed), plus an **isolated Playwright
> probe** (`window.innerWidth` asserted each run) at 375 / 389 / 390 / 767 / 799 / 800 / 900 / 1023 / 1024 / 1920 to fill the gaps the
> four captured viewports leave (script + raw output: scratchpad `footer-spacing/probe.mjs`, `probe.json`).
> All px values are computed. `custom-css.css` contains **no spacing** (only `.cc-stage` colours/transition and `.cc-pixel-grid` blend mode), and
> nothing is set by inline style — every spacing value below comes from a Tailwind class.

#### Which variants are active where (read this first)

`phone:` = `min-width:390px`, `tablet:` = `min-width:800px`, `lg:` = `min-width:1024px` (README, corrected).

| viewport range | active variants | consequence |
|---|---|---|
| < 390 (e.g. 375) | base only | `py-14` (56) / r1 `pt-14 pb-16` (56/64) |
| 390 – 799 (**390 and 768 are both here**) | `phone:` | 390 and 768 are the *same* spacing profile (mobile). 768 is **not** "tablet". |
| 800 – 1023 (not among the four captured widths) | `phone:` `tablet:` | intermediate profile — verified by probe at 800/900/1023 |
| ≥ 1024 (1024, 1440, 1920) | `phone:` `tablet:` `lg:` | desktop |

---

#### Section container

Outer padding per root (the `<section>`/`<footer>` element itself). No margin between roots — the three roots are
vertically contiguous (`meta.json` 1440: r0 y=9179 h=353 → r1 y=9532 h=896 → r2 y=10428 h=503). `<footer>` has `mt-auto`, which computes to `0px`.

| root | class string (verbatim) | 1440 | 1024 | 768 | 390 |
|---|---|---|---|---|---|
| **r0** `section` (API CTA) | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` | top/bot **96**, L/R **16** | 96 / 16 | 64 / 12 | 64 / 12 |
| **r1** `section` (final CTA) | `pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ` | top **96**, bottom **112**, L/R **16** | 96 / 112 / 16 | 64 / 80 / 12 | 64 / 80 / 12 |
| **r2** `footer` (outer) | `mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4` | top/bot **0**, L/R **16**, `border-top` **1px** | 0 / 16 / 1px | 0 / 12 / 1px | 0 / 12 / 1px |
| **r2.0** (footer inner) | `mx-auto max-w-[1440px] py-14 lg:py-20` | top/bot **80**, L/R 0 | 80 / 0 | **56** / 0 | 56 / 0 |

Horizontal padding by range (r0, r1, r2 all identical): `px-3` = **12** (<800) → `tablet:px-8` = **32** (800–1023) → `lg:px-4` = **16** (≥1024). It gets *smaller* at `lg`; that is correct, not a typo.
Vertical (r0): 56 (<390) → 64 (390–799) → 96 (≥800). Vertical (r1): pt/pb 56/64 (<390) → 64/80 (390–799) → 96/112 (≥800).

**Inner wrapper** (r0.0 and r1.0: `mx-auto w-full max-w-[1440px]`; r2.0: `mx-auto max-w-[1440px] py-14 lg:py-20`, a block so it fills the same width) — no horizontal padding of its own; the section's `px-*` provides it.

| viewport | wrapper width (= viewport − 2×side padding, capped 1440) | x |
|---|---|---|
| 1920 (probe) | **1440** (cap binds; `mx-auto` → 224px margins each side) | 240 |
| 1440 | 1408 (cap does **not** bind) | 16 |
| 1024 | 992 | 16 |
| 900 (probe) | 836 | 32 |
| 800 (probe) | 736 | 32 |
| 768 | 744 | 12 |
| 390 | 366 | 12 |
| 375 (probe) | 351 | 12 |

**Root heights (measured):** r0 353 / 384 / 368 / 430 · r1 896 / 896 / 624 / 624 · r2 503 / 503 / 525 / 525 (1440 / 1024 / 768 / 390). Unit total 1440: 352.86 + 896 + 502.59 = 1751.45 (brief: ~1,752 ✓).

---

#### Component spacing

`—` = none/0. Padding is `T R B L` when it differs. Heights include 1px borders (Tailwind preflight `border-box`).

##### r0 — API CTA

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r0`) | `96 16 96 16` @1440/1024; `64 12` @768/390 | — | — | `px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24` |
| Wrapper (`r0.0`) | — | `mx-auto` (0 ≤1440; 224 each side @1920) | — | `mx-auto w-full max-w-[1440px]` |
| 2-col grid (`r0.0.0`) | — | — | **row 20 / col 64** @1440,1024; **row 12 / col 48** @768,390 (col-gap unused when 1 col); 800–1023: row 20 / col 48 | `grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ` (trailing space is verbatim) |
| Heading h2 (`r0.0.0.0`) | — | — | — | `text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg` — 30px/34.8 (<800), 40px/46.4 (≥800); box h = 34.80 / 46.39 (1 line) / 92.78 (2 lines) |
| Right column (`r0.0.0.1`) | — | — | **24** (col) | `flex flex-col gap-6` |
| Body p (`r0.0.0.1.0`) | — | — | — | `max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary` — 18px/30.96; `max-width` computes to **572.832px**; h = 92.86 (3 lines @1440, 768) / 123.81 (4 lines @1024) / 154.77 (5 lines @390) |
| Link row (`r0.0.0.1.1`) | — | — | **8** (row, ≥800) / **12** (col, <800) | `flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2` — h 44 (≥800) / 76.30 (<800 = 14.30 + 12 + 50) |
| "Developers" eyebrow span (`r0.0.0.1.1.0`) | — | — | — | (no class; inherits from row) — 11px/14.3, w 81.41 (≥800) / full row (<800) |
| "Read the skill" link (`r0.0.0.1.1.1`) | **`0 16`** (≥800) / **`0 20`** (<800); `border 1px` | — | — | `inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4` — **h 44 / w 147.97** (≥800), **h 50 / w = row (366 @390, 744 @768)** (<800) |

##### r1 — Final CTA

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Section (`r1`) | T 96 · R 16 · B 112 · L 16 @1440/1024; `64 12 80 12` @768/390 | — | — | `pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ` |
| Wrapper (`r1.0`) | — | `mx-auto` | — | `mx-auto w-full max-w-[1440px]` |
| Stage (`r1.0.0`) | **`0 24`** (≥800) / **`0 12`** (<800) | — | — | `cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]` — h **688 / 688 / 480 / 480** (all `min-height`-driven; content is only 164/142 tall); radius **32px** at every width |
| Decorative layer (`r1.0.0.0`) | — | — | — | `pointer-events-none absolute inset-0` (= stage box; `data-animation-active="false"`) |
| SVG centring grid (`r1.0.0.0.0`) | — | — | — | `pointer-events-none absolute inset-0 grid place-items-center` (= stage box) |
| Pentagon svg (`r1.0.0.0.0.0`) | — | — | — | `h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto` — **720×720** @1440/1024, **440×440** @768, **322.08×322.08** @390 (derived, see Sizes) |
| Canvas (`r1.0.0.0.1`) | — | — | — | `cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full` — always exactly the stage box (1408×688 / 992×688 / 744×480 / 366×480) |
| Content stack (`r1.0.0.1`) | — | — | **32** | `relative z-[4] flex flex-col items-center gap-8` — 315.33×164 @≥800 (236.5×142 <800), vertically centred by the stage |
| Heading h2 (`r1.0.0.1.0`) | — | — | — | `max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg` — 30px/33 (<800) → h 66; 40px/44 (≥800) → h 88 (two lines split by `<br>`); `max-width` 672 never binds |
| Button row (`r1.0.0.1.1`) | — | — | **12** (single child → no visible effect) | `flex flex-wrap items-center justify-center gap-3` — h 44 |
| "Try BIOS" button (`r1.0.0.1.1.0`) | **`0 24`** (all widths) | — | — | `inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]` — **113.125×44** at every width (w = 24 + 65.125 text + 24) |

##### r2 — Site footer

| Component (path) | padding | margin | gap | class string |
|---|---|---|---|---|
| Footer (`r2`) | `0 16` @≥1024, `0 32` @800–1023, `0 12` @<800; `border-top 1px` | `mt-auto` → 0 | — | `mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4` |
| Inner (`r2.0`) | `80 0` (≥1024) / `56 0` (<1024) | `mx-auto` | — | `mx-auto max-w-[1440px] py-14 lg:py-20` |
| Main flex (`r2.0.0`) | — | — | **64** (row, ≥1024) / **48** (col, <1024) | `flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16` — h 222.30 (≥1024, tallest child) / 294.30 (<1024 = 24 + 48 + 222.30) |
| Brand block (`r2.0.0.0`) | — | — | — | `flex flex-col` — 195×24 (≥1024) / full-width×24 (<1024) |
| Brand row (`r2.0.0.0.0`) | — | — | **12** | `flex items-center gap-3` — 195×24 |
| Logo link (`r2.0.0.0.0.0`) | — | — | — | `inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — 93.72×20 (svg `h-5 w-auto`, viewBox 74.9841×16) |
| "by Bio" pill (`r2.0.0.0.0.1`) | **`4 8`** (`py-1 px-2`); `border 1px` | — | **6** | `group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — **89.28×24** (= 1+8+16.28+6+49+8+1 wide; 1+4+14+4+1 tall) |
| "by" span (`…0.1.0`) | — | — | — | `font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg` — 16.28×11 |
| Bio wordmark svg (`…0.1.1`) | — | — | — | `h-3.5 w-auto text-green transition-colors group-hover:text-bg` — 49×14 (viewBox 140×40) |
| Link grid (`r2.0.0.1`) | — | — | **row 40 / col 64** (≥800) ; **row 40 / col 48** (<800) — row-gap has no visible effect (one row) | `grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16` — 232×222.30 (≥1024, shrink-wrapped flex item; tracks 84 + 84); full width when stacked (tracks 348+348 @768, 159+159 @390) |
| Nav column (`r2.0.0.1.0`, `r2.0.0.1.1`) | — | — | — | `flex flex-col` — h 222.30 (Platform) — the Ecosystem column is stretched to the same height by the grid |
| Column label p (`…1.x.0`) | — | — | — | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` — 11px/14.3 → h 14.30 |
| Link list ul (`…1.x.1`) | — | **`mt 16`** (`mt-4`) | **8** | `mt-4 flex flex-col gap-2` — h 192 (5 links: 5×32 + 4×8) / 112 (3 links: 3×32 + 2×8) |
| List item li | — | — | — | (no class) — h 32, derived from its link |
| Footer link a (10 links) | — | — | — | `inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg` — **h 32** (`min-h-8`), w = text width (Vision 50.41, Blog 33.61, Atlas 42, Developers 84, Contact 58.81, OpenLabs 67.20, BIOS Chat 75.61, OS Index 67.20); 14px/23.1 text is shorter than the box |
| Bottom bar (`r2.0.1`) | **`24 0 0 0`** (`pt-6`); `border-top 1px` | **`mt 80`** (≥1024) / **`mt 56`** (<1024) | **8** (col, <1024; row-mode gap 8 is set but `justify-between` spreads) | `mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between` — h 39.30 (=1+24+14.30) ≥1024 / 61.59 (=1+24+14.30+8+14.30) <1024 |
| "© 2026 BIO" / "Berlin · Bengaluru" spans (`r2.0.1.0`, `r2.0.1.1`) | — | — | — | `font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted` — each h 14.30; widths 81.41 / 146.53 (≥1024), full row (<1024) |

---

#### Vertical rhythm

Coordinates are root-relative `rect.y` (`elements.1440.jsonl`). "gap" = bottom of one block to top of the next.

**r0 — API CTA @1440 (root h 352.86)**
1. Section top pad → content: **96** — `py-24` (`tablet:py-24`); h2 and p wrapper both start at y=96 (`items-start`, two grid columns).
2. Right column, top to bottom: p (y 96 → 188.86, h 92.86) → **24** (`gap-6` on the flex column) → link row (y 212.86 → 256.86, h 44).
3. Left column: h2 only (y 96 → 142.39, h 46.39); nothing below it — the grid row height (160.86) is set by the right column.
4. Content bottom (256.86) → section bottom: **96** — `py-24` bottom.
5. Inside the link row: span (81.41 wide) → **8** (`tablet:gap-2`) → button (x 841.41, w 147.97). Span is vertically centred on the 44px button (`items-center`).
6. Column gutter (h2 col ↔ right col): **64** — `lg:gap-x-16`; right col starts at x=752 = 16 + 672 + 64.
- @1024: identical structure; p is 4 lines so column = 191.81; root 383.81 = 96 + 191.81 + 96.
- @390/768 (stacked): 64 pad → h2 (34.80) → **12** (`gap-y-3`) → right col (starts y=110.80) → p → **24** → link row (span 14.30 → **12** (`gap-3`) → button 50) → 64 pad. @390: p 110.80→265.57, row 289.57→365.87, root 429.86.

**r1 — Final CTA @1440 (root h 896)**
1. Section top → stage top: **96** — `tablet:pt-24`.
2. Stage: y 96 → 784 (h **688**, `lg:min-h-[688px]`).
3. Inside the stage the 164px content stack is centred (`justify-center`): **262** above (y 96→358) and **262** below (y 522→784).
4. Stack: h2 (y 358 → 446, h 88) → **32** (`gap-8`) → button row (y 478 → 522, h 44).
5. Stage bottom → section bottom: **112** — `tablet:pb-28` (so the stage sits 16px above the section's vertical centre).
6. Pentagon svg box y 80 → 800 (720): it pokes **16 above and 16 below** the stage (stage 96→784) and is clipped by `overflow-hidden`.
- @768/390: 64 → stage (480) → 80; stack 142 (h2 66 + 32 + 44) centred with 169 above/below (y 233 → 375); svg 440 (y 84→524, 20 inset) / 322.08 (y 143→465, 79 inset).

**r2 — Footer @1440 (root h 502.59)**
1. Top border: **1px** (y 0 → 1).
2. Inner top pad: **80** (`lg:py-20`) → main row at y=81.
3. Main row (h 222.30): brand row (y 81 → 105, h 24) at left, link grid at right (x 1192 → 1424); both top-aligned (`lg:items-start`). Logo is 20px tall inside the 24px row (y 83 → 103).
4. Per nav column: label (y 81 → 95.30, h 14.30) → **16** (`mt-4`) → first link at y=111.30; links pitch **40** (32 box + 8 `gap-2`); last Platform link ends y=303.30.
5. Main row bottom (303.30) → bottom-bar top: **80** (`lg:mt-20`) — the bar's 1px border is at y=383.30.
6. Bottom bar: 1px border → **24** (`pt-6`) → text (y 408.30 → 422.60).
7. Text bottom → footer bottom: **80** (inner `lg:py-20`) → 502.59.
- @768/390: inner pad **56** → brand row (y 57→81) → **48** (`gap-12`) → link grid (y 129 → 351.30; label→links same 16/8/32 rhythm) → **56** (`mt-14`) → bar border (y 407.30) → 24 → © (y 432.30) → **8** (`gap-2`) → Berlin line (y 454.60 → 468.89) → **56** → 524.89.

---

#### Spacing scale detected

Padding / margin / gap values used by this unit, ascending (Tailwind step in parentheses; px = step × 4):

`1px (border)`, `4px (1)`, `6px (1.5)`, `8px (2)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `32px (8)`, `40px (10)`, `48px (12)`, `56px (14)`, `64px (16)`, `80px (20)`, `96px (24)`, `112px (28)`

Fixed dimensions that act as spacing (not on the step scale or given as arbitrary values): `14px (h-3.5)`, `20px (h-5)`, `32px (min-h-8)`, `44px (h-11 / min-h-11)`, `50px (h-[50px])`, `480px / 656px / 688px (min-h-[…])`, `32px radius (rounded-[32px])`, `48ch (= 572.832px)`, `672px (max-w-2xl)`, `1440px (max-w-[1440px])`. `px-4` on r0 link = 16, `px-5` = 20, `px-6` = 24.

---

#### Responsive spacing changes

Captured viewports:

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| r0 padding T/B | 96 | 96 | 64 | 64 | `py-14 phone:py-16 tablet:py-24` |
| r0/r1/r2 padding L/R | 16 | 16 | 12 | 12 | `px-3 tablet:px-8 lg:px-4` |
| r0 grid columns | 2 × 672 | 2 × 464 | 1 × 744 | 1 × 366 | `grid-cols-1 … tablet:grid-cols-2` |
| r0 grid col-gap | 64 | 64 | 48 (unused) | 48 (unused) | `gap-x-12 lg:gap-x-16` |
| r0 grid row-gap | 20 | 20 | 12 | 12 | `gap-y-3 tablet:gap-y-5` |
| r0 h2 box height | 46.39 | 46.39 | 34.80 | 34.80 | `text-headline-1` / `tablet:text-headline-1-lg` + `leading-[1.16]` |
| r0 p width × height | 572.83 × 92.86 | 464 × 123.81 | 572.83 × 92.86 | 366 × 154.77 | `max-w-[48ch]` vs column width |
| r0 link-row direction / gap | row / 8 | row / 8 | col / 12 | col / 12 | `flex-col gap-3 tablet:flex-row tablet:gap-2` |
| r0 link button h × w × px | 44 × 147.97 × 16 | 44 × 147.97 × 16 | 50 × 744 × 20 | 50 × 366 × 20 | `h-[50px] w-full px-5 tablet:h-11 tablet:w-auto tablet:px-4` |
| r0 root height | 352.86 | 383.81 | 367.95 | 429.86 | derived |
| r1 padding T / B | 96 / 112 | 96 / 112 | 64 / 80 | 64 / 80 | `pt-14 phone:pt-16 tablet:pt-24` / `pb-16 phone:pb-20 tablet:pb-28` |
| r1 stage min-h (= height) | 688 | 688 | 480 | 480 | `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` |
| r1 stage padding L/R | 24 | 24 | 12 | 12 | `px-3 tablet:px-6` |
| r1 svg size | 720 | 720 | 440 | 322.08 | `w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto` |
| r1 h2 height / stack height | 88 / 164 | 88 / 164 | 66 / 142 | 66 / 142 | `text-headline-1` / `tablet:text-headline-1-lg` (gap-8 constant) |
| r1 root height | 896 | 896 | 624 | 624 | derived (= pt + stage + pb) |
| r2 inner padding T/B | 80 | 80 | 56 | 56 | `py-14 lg:py-20` |
| r2 main layout / gap | row / 64 | row / 64 | col / 48 | col / 48 | `flex-col gap-12 lg:flex-row lg:gap-16` |
| r2 link-grid col-gap / tracks | 64 / 84+84 | 64 / 84+84 | 48 / 348+348 | 48 / 159+159 | `gap-x-12 tablet:gap-x-16` (+ content-shrink at `lg`) |
| r2 bottom-bar margin-top / direction | 80 / row | 80 / row | 56 / col | 56 / col | `mt-14 lg:mt-20`, `flex-col lg:flex-row` |
| r2 root height | 502.59 | 502.59 | 524.89 | 524.89 | derived |

Intermediate widths (isolated Playwright probe; `innerWidth` asserted) — the profiles the four captures miss:

| Element | 375 | 800 | 900 | 1023 | 1920 |
|---|---|---|---|---|---|
| r0 padding T/B · L/R | 56 · 12 | 96 · 32 | 96 · 32 | 96 · 32 | 96 · 16 (wrapper 1440, x=240) |
| r0 grid | 1 col, gap 12 | 2 × 344, row 20 / col **48** | 2 × 394, 20 / 48 | 2 × 455.5, 20 / 48 | 2 × 688, 20 / 64 |
| r0 h2 height | 34.80 | **92.78** (wraps to 2 lines) | 92.78 | 46.39 (1 line) | 46.39 |
| r0 root height | 413.86 | 414.77 | 383.81 | 383.81 | 352.86 |
| r1 padding T/B | 56 / 64 | 96 / 112 | 96 / 112 | 96 / 112 | 96 / 112 |
| r1 stage h · px | 480 · 12 | **656** · 24 | 656 · 24 | 656 · 24 | 688 · 24 |
| r1 svg | 308.88 (88% of 351) | **620** | 620 | 620 | 720 |
| r1 root height | **600** | **864** | 864 | 864 | 896 |
| r2 inner pad T/B | 56 | 56 | 56 | 56 | 80 |
| r2 outer px | 12 | 32 | 32 | 32 | 16 |
| r2 main / link-grid | col gap 48 / tracks 151.5 ×2, col-gap 48 | col gap 48 / tracks 336 ×2, col-gap **64** | col / 386 ×2 / 64 | col / 447.5 ×2 / 64 (still stacked) | row gap 64 / 84 ×2 / 64 |
| r2 root height | 524.89 | 524.89 | 524.89 | 524.89 | 502.59 |

Other in-between facts: 389 vs 390 flips r0 padding 56→64, r1 600→624 (`phone:` at 390). At 799→800 the r0 grid goes 1→2 columns and r1 stage 480→656. r2 stacks until 1024 (verified at 1023: still column, `py-14`).
The r0 h2 wrap threshold (single line once the column is ≥ ≈453px wide, i.e. viewport ≳ 1018px) is estimated from the 1440 screenshot text extent (x 17→469) — **[UNVERIFIED exact threshold]**, and it depends on the TWK Everett metrics (clone uses the Space Grotesk stand-in).

---

#### Sizes that behave like spacing

**Fixed by class (safe to hardcode via the class):**
- r1 stage height: `min-h-[480px] tablet:min-h-[656px] lg:min-h-[688px]` — it *is* min-height-driven at every width (content is 164/142). Root height (896/864/624/600) is then derived from `pt + stage + pb`.
- r1 `rounded-[32px]` (32px at all widths). `overflow-hidden` + `isolate` on the stage.
- r0 link button height: `h-[50px]` (<800) vs `tablet:h-11` = 44 (≥800) — a hard `height`, not min-height. r1 button `min-h-11` = 44 (min-height; text-height 14.3 is smaller so 44 binds).
- Footer link rows: `min-h-8` = **32px** each (li derived from link). Hit target width = text width only (inline-flex, not stretched). Logo link 93.72×20; "by Bio" pill 89.28×24 — small targets, replicate as-is.
- Icon boxes: footer logo svg `h-5 w-auto` (20px tall), Bio wordmark `h-3.5 w-auto` (14px tall). Width derives from viewBox (74.9841/16 × 20 = 93.72; 140/40 × 14 = 49) — use the class, do not hardcode width.
- r0 link-row / r1 button-row `gap`: `gap-2` (8) / `gap-3` (12); r1 button row `gap-3` and r2 link-grid `gap-y-10` (40) have **no visible effect** (single child / single row) — copy the classes anyway.
- Focus rings: `focus-visible:ring-2 … ring-offset-2` = 2px ring + 2px offset drawn with box-shadow **outside** the box (4px halo). No layout effect. No hover state changes any size (`hover.json`: only colours / `filter: brightness(1.08)`).

**Derived (do NOT hardcode; reproduce the classes/structure):**
- **Pentagon svg size.** `h-auto w-[min(88%,440px)]` (<800): width = min(88% of stage width, 440) → 322.08 @390, 308.88 @375, 440 @768 (cap reached at stage width ≥ 500). `tablet:w-[min(88%,620px)]` (800–1023): 620 flat (88% of 736–959 > 620). `lg:h-[min(108%,720px)] lg:w-auto` (≥1024): height = min(108% of the 688px grid box = 743, 720) = **720**, width from the 1:1 viewBox (`0 0 400 400`). The `%` height only resolves because the svg's wrapper is the `absolute inset-0 grid place-items-center` box — keep that wrapper.
- **Centring.** SVG sits centred in the stage: x = (stageW − svgW)/2 (e.g. 344px from stage-left @1440), y = (stageH − svgH)/2 → **−16px** (overflow) @≥1024, +20 @768, +18 @800–1023, +78.96 @390.
- **Canvas** `cc-pixel-grid`: `absolute inset-0 h-full w-full` = stage box, so CSS size 1408×688 / 992×688 / 744×480 / 366×480; its backing store (`width="1408" height="688"` attrs at DPR 1) is set by JS — not a spacing concern.
- **Content stack** (315.33×164 @≥800; 236.5×142 <800): shrink-wraps to the widest heading line (`items-center` in a flex column); centred in the stage by `justify-center` + `items-center`. The `<br>` in the h2 forces the two-line break.
- **Heights of r0 / r2 text blocks** come from text wrapping and `line-height`: r0 p = 3/4/3/5 lines × 30.96 at 1440/1024/768/390 (`max-w-[48ch]` = 572.832px is a **`ch` of Geist 18px** — the clone must load Geist or the wrap, and thus r0's height, shifts). r0 h2 is 1 line (46.39) at ≥~1018 and ≥1440, 2 lines (92.78) at 800–~1010.
- **Footer link-grid track width at ≥1024**: the grid is a shrink-wrapped flex item; `grid-cols-2` makes both tracks equal to the widest link (Developers, 10 × 8.4px Red Hat Mono 14px = **84px**), giving 84 + 64 + 84 = 232. Don't hardcode 84.
- **`w-full`** on the r0 link (<800) = full column; `tablet:w-auto` (≥800) = text + 2×16 padding + 2×1 border → 147.97.
- **`mx-auto`** is only visible ≥ 1440+2×padding (1472px+): 224px margins at 1920.
- `aspect-ratio` values reported on the canvas (`auto 1408 / 688`) are just the intrinsic-size hint from its `width`/`height` attributes; no `aspect-*` utility is used anywhere in this unit.

---

#### Tailwind mapping

Exact px → class for every value used (v4: `n × 4px`):

| px | class(es) in this unit |
|---|---|
| 1 | `border` / `border-t` (footer top, bottom bar top, r0 link, pill) |
| 4 | `py-1` (pill) |
| 6 | `gap-1.5` (pill) |
| 8 | `px-2` (pill), `gap-2` (link list, bottom bar), `tablet:gap-2` (r0 link row) |
| 12 | `px-3` (sections/stage), `gap-3` (r0 link row <800, brand row, r1 button row), `gap-y-3` (r0 grid <800) |
| 14 | `h-3.5` (Bio wordmark svg) |
| 16 | `px-4` (`lg:px-4` sections; `tablet:px-4` r0 link), `mt-4` (link list) |
| 20 | `px-5` (r0 link <800), `tablet:gap-y-5` (r0 grid row-gap), `h-5` (logo svg height) |
| 24 | `px-6` (r1 button; `tablet:px-6` stage), `pt-6` (bottom bar), `gap-6` (r0 right col) |
| 32 | `px-8` (`tablet:px-8`), `gap-8` (r1 stack), `min-h-8` (footer links) |
| 40 | `gap-y-10` (footer link grid) |
| 44 | `tablet:h-11` (r0 link), `min-h-11` (r1 button) |
| 48 | `gap-x-12` (r0 grid, footer link grid), `gap-12` (footer main <1024) |
| 50 | `h-[50px]` (r0 link <800) — arbitrary |
| 56 | `py-14` (r0 <390; footer inner <1024), `pt-14` (r1 <390), `mt-14` (bottom bar <1024) |
| 64 | `py-16` (`phone:py-16` r0), `pt-16` / `phone:pt-16` (r1), `pb-16` (r1 <390), `lg:gap-x-16` (r0 grid), `tablet:gap-x-16` (footer link grid), `lg:gap-16` (footer main) |
| 80 | `phone:pb-20` (r1), `lg:py-20` (footer inner), `lg:mt-20` (bottom bar) |
| 96 | `tablet:py-24` (r0), `tablet:pt-24` (r1) |
| 112 | `tablet:pb-28` (r1) |
| 480 / 656 / 688 | `min-h-[480px]` / `tablet:min-h-[656px]` / `lg:min-h-[688px]` |
| 32 (radius) | `rounded-[32px]` |
| 572.832 | `max-w-[48ch]` (r0 p) |
| 672 | `max-w-2xl` (r1 h2, non-binding) |
| 1440 | `max-w-[1440px]` (all wrappers) |
| 88% / 108% caps | `w-[min(88%,440px)]`, `tablet:w-[min(88%,620px)]`, `lg:h-[min(108%,720px)]` |
| 20 / 14 (svg heights) | `h-5`, `h-3.5` |
| z-index | `z-[4]` on r1 content stack (not spacing) |

---

### Flags for merge

1. **Brief correction — r1 height "drops below 1024" is wrong.** There are *three* steps: **896** (≥1024) → **864** (800–1023: stage `tablet:min-h-[656px]`) → **624** (390–799) → **600** (<390). The 624 drop happens at **800**, not 1024. Likewise the "768" capture is **not** a tablet layout: `tablet:` starts at 800, so 768 ≡ 390 spacing-wise (only widths differ). Layout agent: r0 goes 1→2 columns at 800, r2 stays stacked until 1024.
2. **Coverage gap filled by probe, not by the static data:** everything for 800–1023 and <390 and >1440 comes from an isolated Playwright run (values above), not from `elements.*.jsonl`. `docs/qa/sections/footer/` has no capture for those widths. Screenshots for 800–1023 don't exist.
3. **Fonts drive several "spacing" outputs.** `max-w-[48ch]` (572.832px) is a Geist-18px `ch`; r0 p line count (3/4/3/5) sets r0's height. r0 h2 wrapping at 800–~1010 depends on TWK Everett metrics; the clone's Space Grotesk stand-in may wrap at a different width (line-height is fixed by `leading-[1.16]`, so heights stay per-line-exact but the line count could differ). Footer link-grid 84px tracks depend on Red Hat Mono 14px. Typography agent should confirm the clone loads Geist / Red Hat Mono via `next/font` with the same metrics.
4. **No-op spacing classes (copy verbatim, but they do nothing):** r2 link grid `gap-y-10` (40), r1 `flex-wrap gap-3` (single button), r0 grid `gap-x-12`/`lg:gap-x-16` when stacked.
5. **Colours/border:** footer `border-t` and bottom-bar `border-t` are `1px` `border-border-default` (`rgba(201, 212, 228, 0.12)`, `#c9d4e41f`) — colour agent owns the value, but the 1px is part of the heights (footer 502.59 = 1 + 501.59). `border-neutral-700` on r0 link computes to `lab(27.036 0 0)`.
6. **Pentagon svg overflows the stage by 16px top/bottom at ≥1024** (720 in 688) and relies on the stage's `overflow-hidden rounded-[32px]` for clipping; z-order for components/layout: svg wrapper (`absolute inset-0`, first) → canvas (`absolute inset-0`, second, `mix-blend-mode: screen`) → content stack (`relative z-[4]`). The canvas backing store (1408×688 @DPR1) is JS-set; components agent owns the resize/DPR behaviour.
7. **Asymmetric r1 padding** (`pt-24` 96 vs `pb-28` 112) is intentional; keep both classes.
8. **Nothing to add to `clone/public/`** for spacing; no spacing-related assets. Hrefs are untouched by this dimension (see components spec).
9. **Not verified:** exact h2 wrap threshold (~1018px, estimated); hover/focus states cause no size change (per `hover.json`) but focus-ring rendering was not captured.

---

# Components, Content & Behavior

### Components — Footer (API CTA + final CTA + site footer)

> Unit `footer`: three DOM roots under `<main>` — `r0` `main > *:nth-child(11)` (`<section aria-label="Build with the BIOS API">`, 353px @1440),
> `r1` `main > *:nth-child(12)` (`<section aria-label="Get started">`, 896px), `r2` `main > *:nth-child(13)` (`<footer>`, 503px).
> Geometry / type / color / spacing live in the sibling fragments (`layout.md`, `typography.md`, `colors.md`, `spacing.md`). This file = what the pieces are, what they do, and all copy.
>
> How this was established: `dom.html`, `elements.1440.jsonl`, `hover.json`, `custom-css.css`, `svgs/`, screenshots (all 4 viewports), **plus** the site's compiled chunks (the two chunks that contain `closing-cta`, decoded for the canvas/SVG logic) **plus** isolated Playwright runs (`prefers-color-scheme` dark *and* light, `reducedMotion`, DPR 1/2, resize, pointer sweeps, CDP listener inspection, canvas draw-call hooks, per-pixel canvas comparison). Raw parameters: `docs/qa/assets/footer/pixel-grid.params.json`; dark-palette SVG snapshot: `docs/qa/assets/footer/cta-penta.dark.svg`.

#### Headline answers

1. **`canvas.cc-pixel-grid` is purely ambient — NOT pointer-reactive.** RECON's open question is answered: no pointer/mouse/touch listener on the canvas, stage or SVG (CDP `getEventListeners` → `[]`), `pointer-events: none`, an 8 s pointer sweep produced no attraction (37% of spark cells near the pointer path vs 46% expected by area). It draws (a) a slowly drifting value-noise "dot field" (1×1px dots on a 6px pitch, alpha ≤ 0.10) and (b) short-lived random-walk "growth bolts" (1.1–1.8 s) — both in the brand green `142, 220, 135`, at ~30 fps, only while the stage is in the viewport.
2. **The pentagon is animated** (SMIL, not CSS): whole figure rotates 360° / 240 s, 8 one-pixel "floaters" ride the 5 Bézier edges, 5 node ripples pulse (4.5 s), a light "glance" sweeps the edges (3.6 s). All SMIL is paused whenever the stage is off-screen / tab hidden / reduced-motion.
3. **⚠ The pentagon's palette depends on the visitor's OS colour scheme** (site quirk, see Flags): OS-dark → strokes `#939AA6` α .35 / .5 + white glance; OS-light (Playwright/headless default, i.e. the RECON screenshots and `svgs/0.svg`) → strokes `#3d3d3d` α .42 / .48 + `#0a0a0a` glance (nearly invisible on the `#050608` stage). The canvas is always the dark values.

---

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **ApiCta** (r0: eyebrow + H2 + body + outline pill link) | Static section | Plain `<section>/<h2>/<p>/<a>`. Pill link is a plain `<a>` (source has **no** click listener on it — it is not a tracked link). Do **not** use shadcn `Button` (`clone/src/components/ui/button.tsx` is the stock cva: `rounded-lg`, `outline-none`, `h-8`, token colours — nothing matches the pill, everything would be overridden). | `{ heading, body, eyebrow, cta: {label, href} }` | No |
| **ClosingCta** (r1: stage frame + H2 + "Try BIOS" pill) | Static section shell | Plain elements; `.cc-stage` frame is a normal div. | `{ ariaLabel: "Get started", heading: string[] (2 lines), cta: {label, href, external} }` | No (server) — only its visuals child is client |
| **ClosingCtaVisuals** (wrapper `div[data-animation-active]`) | Animation controller | Custom. Owns `useAnimationActivity(ref)` → `{active, reducedMotion}` and passes both to the two visuals. Renders `<div data-animation-active={active} className="pointer-events-none absolute inset-0">`. | none | **Yes — the client boundary sits here** |
| **ProtocolPentagon** (SVG, id prefix `cta-penta`) | Custom SVG + SMIL | Custom; generate from formulas below (or paste `cta-penta.dark.svg` as JSX). Generic in the source: props `active, reducedMotion, idPrefix ("bios-penta" default; footer passes `"cta-penta"`), svgClassName`. Calls `svg.pauseAnimations()` / `unpauseAnimations()` in an effect on `[active, reducedMotion]`. | `active: boolean, reducedMotion: boolean, idPrefix: string, svgClassName: string, palette: "dark" \| "light"` | Yes (effect + theme hook) |
| **PixelGrid** (`canvas[data-animation-canvas="closing-cta"]`) | Custom `<canvas>` 2D | Custom rAF loop; pure math split into a testable module (see pseudocode). | `active: boolean, reducedMotion: boolean` | Yes |
| **PrimaryPill "Try BIOS"** | `<a>` (external) | Plain `<a target="_blank" rel="noreferrer">`. | `{ href: "https://chat.bio.xyz/", label: "Try BIOS" }` | No |
| **SiteFooter** (r2) | Static `<footer>` | Plain `<footer>` with two `<nav>`; no primitive. | `{ platform: LinkItem[], ecosystem: LinkItem[], year, locations }` | No |
| **FooterLinkColumn** (`<nav aria-label>` + `<p>` label + `<ul>`) — used ×2 | Repeated group | ONE component with a data array. | `{ label: "Platform"\|"Ecosystem", links: {label, href, external?}[] }` | No |
| **Wordmark link** ("BIOS home") | `<a>` + inline SVG | Reuse `BiosWordmark` from `clone/src/components/icons.tsx` (**path data identical**, verified) — pass `className="h-5"` (icon default is `h-4`, source is `h-5 w-auto` = 20px). | — | No |
| **"by Bio" pill** | `<a>` + span + inline SVG | Reuse `BioWordmark` (**path identical**, verified). Source classes on the svg: `h-3.5 w-auto text-green transition-colors group-hover:text-bg` — icon's default `text-bios-green group-hover:text-bios-ink` resolve to the same colours (`#8edc87` / `#050608`) but prefer the source token names. | — | No |
| **Legal/location row** | Two `<span>` | Plain. | `{ copyright: "© 2026 BIO", locations: "Berlin · Bengaluru" }` | No |

#### shadcn / Radix detection

None. `dom.html` has zero `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`; the only ARIA in the unit is `aria-label` (×7), `aria-hidden="true"` (×2: pentagon wrapper, canvas) and `role="img"` (×2: the wordmark SVGs). No `tabindex`, no `role=dialog/menu/tab`. Everything is plain elements → clone with plain elements. (Tailwind `ring-*` focus styles are hand-written classes, not a primitive.)

---

#### DOM structure (verbatim)

Notation: `<!--svg:N-->` = inline svg → `docs/qa/sections/footer/svgs/N.svg`. Class strings are verbatim from the source (Tailwind v4; `tablet:` = ≥800px, `phone:` = ≥390px, `lg:` = ≥1024px).

```html
<!-- r0: main > *:nth-child(11) -->
<section aria-label="Build with the BIOS API" class="px-3 tablet:px-8 lg:px-4 py-14 phone:py-16 tablet:py-24">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="grid grid-cols-1 items-start gap-x-12 gap-y-3 tablet:grid-cols-2 tablet:gap-y-5 lg:gap-x-16 ">
      <h2 class="text-balance text-headline-1 font-light leading-[1.16] tracking-normal text-fg tablet:text-headline-1-lg">Build with the BIOS API</h2>
      <div class="flex flex-col gap-6">
        <p class="max-w-[48ch] text-pretty text-body-lg leading-[1.72] text-fg-secondary">Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.</p>
        <div class="flex flex-col items-stretch gap-3 font-mono text-label-mono uppercase text-fg-muted tablet:flex-row tablet:items-center tablet:gap-2">
          <span>Developers</span>
          <a href="/developers" class="inline-flex h-[50px] w-full items-center justify-center rounded-full border border-neutral-700 px-5 font-mono text-label-mono text-fg transition-colors hover:border-white hover:bg-white hover:text-black tablet:h-11 tablet:w-auto tablet:px-4">Read the skill</a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- r1: main > *:nth-child(12) -->
<section aria-label="Get started" class="pt-14 pb-16 phone:pt-16 phone:pb-20 tablet:pt-24 tablet:pb-28 px-3 tablet:px-8 lg:px-4 ">
  <div class="mx-auto w-full max-w-[1440px]">
    <div class="cc-stage relative isolate flex min-h-[480px] flex-col items-center justify-center overflow-hidden rounded-[32px] px-3 text-center tablet:min-h-[656px] tablet:px-6 lg:min-h-[688px]">
      <!-- visuals (z-order: svg wrapper first, canvas second, both below the content stack) -->
      <div data-animation-active="false" class="pointer-events-none absolute inset-0">
        <div aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center">
          <!--svg:0  <svg viewBox="0 0 400 400" fill="none" preserveAspectRatio="xMidYMid meet"
                          class="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto"> -->
        </div>
        <canvas data-animation-canvas="closing-cta" aria-hidden="true" class="cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full" width="1408" height="688"></canvas>
      </div>
      <!-- content -->
      <div class="relative z-[4] flex flex-col items-center gap-8">
        <h2 class="max-w-2xl text-headline-1 font-light text-[var(--cc-stage-fg)] tablet:text-headline-1-lg">Bring medicines<br>to patients faster</h2>
        <div class="flex flex-wrap items-center justify-center gap-3">
          <a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer" class="inline-flex min-h-11 items-center rounded-full bg-[var(--cc-stage-fg)] px-6 font-mono text-label-mono text-[var(--cc-stage-bg)] transition-[filter] hover:brightness-[1.08] focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--cc-stage-bg)]">Try BIOS</a>
        </div>
      </div>
    </div>
  </div>
</section>

<!-- r2: main > *:nth-child(13) -->
<footer class="mt-auto border-t border-border-default bg-bg px-3 tablet:px-8 lg:px-4">
  <div class="mx-auto max-w-[1440px] py-14 lg:py-20">
    <div class="flex flex-col gap-12 lg:flex-row lg:items-start lg:justify-between lg:gap-16">
      <div class="flex flex-col">
        <div class="flex items-center gap-3">
          <a aria-label="BIOS home" class="inline-flex items-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg" href="/">
            <!--svg:1  <svg viewBox="0 0 74.9841 16" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS"> -->
          </a>
          <a href="https://bio.xyz" target="_blank" rel="noreferrer" aria-label="by Bio" class="group inline-flex items-center gap-1.5 rounded-full border border-white/15 px-2 py-1 transition-colors hover:border-green hover:bg-green focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg">
            <span class="font-mono text-label-mono uppercase leading-none text-white/60 transition-colors group-hover:text-bg">by</span>
            <!--svg:2  <svg viewBox="0 0 140 40" class="h-3.5 w-auto text-green transition-colors group-hover:text-bg" fill="currentColor" role="img" aria-label="Bio"> -->
          </a>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-x-12 gap-y-10 tablet:gap-x-16">
        <nav aria-label="Platform" class="flex flex-col">
          <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Platform</p>
          <ul class="mt-4 flex flex-col gap-2">
            <li><a href="https://ai.bio.xyz/blog/introducing-bios" class="LINK">Vision</a></li>
            <li><a href="/blog" class="LINK">Blog</a></li>
            <li><a href="/agent-harness-atlas" class="LINK">Atlas</a></li>
            <li><a href="/developers" class="LINK">Developers</a></li>
            <li><a href="/contact" class="LINK">Contact</a></li>
          </ul>
        </nav>
        <nav aria-label="Ecosystem" class="flex flex-col">
          <p class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Ecosystem</p>
          <ul class="mt-4 flex flex-col gap-2">
            <li><a href="https://openlabs.bio.xyz" target="_blank" rel="noreferrer" class="LINK">OpenLabs</a></li>
            <li><a href="https://chat.bio.xyz/" target="_blank" rel="noreferrer" class="LINK">BIOS Chat</a></li>
            <li><a href="https://index.bio.xyz" target="_blank" rel="noreferrer" class="LINK">OS Index</a></li>
          </ul>
        </nav>
      </div>
    </div>
    <div class="mt-14 flex flex-col gap-2 border-t border-border-default pt-6 lg:mt-20 lg:flex-row lg:items-center lg:justify-between">
      <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">© 2026 BIO</span>
      <span class="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">Berlin · Bengaluru</span>
    </div>
  </div>
</footer>
<!-- LINK = "inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
     (identical on all 8 links; source attribute order differs per link — irrelevant) -->
```

Notes:
- Landmarks: `<footer>` (contentinfo) is a **child of `<main>`** (the 13th) — keep the same nesting if the page composes sections inside `<main>` (a11y quirk of the source; harmless). Two named `<nav>`s inside it. `<h2>` ×2 (r0, r1); footer column titles are `<p>`, not headings.
- Focus order = DOM order (measured with real Tab presses): Read the skill → Try BIOS → BIOS home → by Bio → Vision → Blog → Atlas → Developers → Contact → OpenLabs → BIOS Chat → OS Index. No `tabindex` anywhere; canvas/pentagon are not focusable (`aria-hidden`, `pointer-events-none`).
- Text case: DOM text is sentence-case ("Developers", "Read the skill", "Platform", "Berlin · Bengaluru"); it is **rendered uppercase by CSS** (`uppercase` on the r0 flex row — inherited by both the eyebrow span *and* the link —, and on the footer labels/legal spans). Keep the DOM text as written, do not upper-case in content.
- `<br>` in the r1 H2 is real at every viewport (two lines at 1440/1024/768/390; 88px tall @≥800, 66px @<800).
- Path map (for cross-referencing `elements.*.jsonl`): r0 h2 `r0.0.0.0`, body `r0.0.0.1.0`, eyebrow `r0.0.0.1.1.0`, link `r0.0.0.1.1.1`; r1 stage `r1.0.0`, visuals wrapper `r1.0.0.0`, svg `r1.0.0.0.0.0`, canvas `r1.0.0.0.1`, content `r1.0.0.1`, h2 `r1.0.0.1.0`, button `r1.0.0.1.1.0`; r2 logo link `r2.0.0.0.0.0`, by-Bio pill `r2.0.0.0.0.1`, Platform nav `r2.0.0.1.0`, Ecosystem nav `r2.0.0.1.1`, legal row `r2.0.1`.

---

#### Interaction states — measured, not assumed

No click/tab/toggle/carousel/accordion logic exists in this unit; the only dynamic behaviours are link hover/focus states and the ambient animations. Everything below was exercised live (hover via `hover.json` + computed styles; focus via real `Tab` presses so `:focus-visible` matched; click on "Try BIOS" verified to open `https://chat.bio.xyz/` in a new tab while the page stays on `https://ai.bio.xyz/`).

All hover/focus transitions below: **150 ms, `cubic-bezier(0.4, 0, 0.2, 1)`, no delay** (Tailwind `transition-colors` = `color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*`; "Try BIOS" = `transition-[filter]` → `filter 0.15s cubic-bezier(0.4,0,0.2,1)`). Cursor `pointer` on every link; `text-decoration: none` always (no underline in any state).

| Element (path) | State | Trigger | Change (from → to) | Notes |
|---|---|---|---|---|
| **"Read the skill"** (`r0.0.0.1.1.1`) | rest | — | text `rgb(201,212,228)` (`text-fg`), bg transparent, border 1px `neutral-700` (computed `lab(27.036 0 0)` ≈ #404040) | pill `rounded-full`, 148×44 @≥800, full-width 50px tall @<800 |
| | hover | pointer | text → `rgb(0,0,0)`, bg → `rgb(255,255,255)`, border-color → `rgb(255,255,255)` | (`hover:border-white hover:bg-white hover:text-black`) inverts to a solid white pill; no arrow/icon, no transform |
| | focus-visible | Tab | **no custom ring** (class string has no `focus-visible:*`) → only the browser default `outline: auto 1px` | port class string verbatim ⇒ same UA ring |
| **"Try BIOS"** (`r1.0.0.1.1.0`) | rest | — | bg `rgb(201,212,228)` (`var(--cc-stage-fg)`), text `rgb(5,6,8)` (`var(--cc-stage-bg)`) | 113.1×44 |
| | hover | pointer | `filter: none → brightness(1.08)` (only property that changes) | 150 ms, same easing |
| | focus-visible | Tab | `box-shadow: 0 0 0 2px rgb(5,6,8) [offset ring], 0 0 0 4px rgb(255,255,255) [ring]` (+ UA `outline: auto` also present) | `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[var(--cc-stage-bg)]` |
| | click | click | opens `https://chat.bio.xyz/` in a new tab (`target=_blank rel=noreferrer`) | source has an invisible `click` listener (analytics; payload [UNVERIFIED] — not reproducible/needed) |
| **BIOS home logo link** (`r2.0.0.0.0.0`) | hover | pointer | **none** (`NO visible computed-style change`, hover.json) | colour is static `text-white` (#fff) |
| | focus-visible | Tab | ring: `0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (+UA outline auto) | `transition: all 0s` (none) |
| **"by Bio" pill** (`r2.0.0.0.0.1`, `group`) | hover | pointer | pill bg `rgba(0,0,0,0) → rgb(142,220,135)` (#8edc87 = `bg-green`); pill border-color `white/15 → rgb(142,220,135)`; child `<span>by` colour `white/60 → rgb(5,6,8)`; child svg `currentColor rgb(142,220,135) → rgb(5,6,8)` | all children have own `transition-colors` (150 ms, same easing) — the whole pill "fills green" and its contents invert to the bg colour |
| | focus-visible | Tab | same white ring/offset as above | |
| **8 footer text links** (`r2.0.0.1.0.1.*`, `r2.0.0.1.1.1.*`) | rest | — | colour `rgb(147,154,166)` (`text-fg-secondary`), 14px mono, `min-h-8` (32px tap target) | |
| | hover | pointer | colour → `rgb(201,212,228)` (`text-fg`) | nothing else changes (no underline, no arrow) |
| | focus-visible | Tab | ring `0 0 0 2px rgb(5,6,8), 0 0 0 4px rgb(255,255,255)` (+UA outline auto) | |
| **Touch (390 / 768)** | — | — | no hover styles are needed; targets: footer links 32px tall, r0 link 50px, "Try BIOS" 44px | no mobile-specific interaction variants exist |

Mirrored state elsewhere: **none** (no shared/global state; link `aria-current` is never set — the footer does not highlight the current route).

Autoplay / timers in this unit are the ambient animations only (next section). Pointer/scroll interaction with them: **none** except the scroll-into-view gate.

---

#### Animation / canvas / Lottie / SVG-motion analysis

No Lottie, no CSS `@keyframes`/Web Animations in this unit (`anims.json`: `running: []`, `keyframes: []`; `custom-css.css` has only the `.cc-stage` transition and the `.cc-pixel-grid` blend rules). All motion is **SMIL inside the pentagon SVG** + **one rAF-driven 2D canvas**.

##### A. Activity gating (shared by both visuals) — `useAnimationActivity(ref)` on `div[data-animation-active]`

```
active = inView && pageVisible && !reducedMotion
inView      : IntersectionObserver on the wrapper (== the whole stage box), threshold 0, no rootMargin, no `once`
              -> true as soon as 1 px of the stage is inside the viewport (verified: active at 5 px visible), false again when it leaves
pageVisible : !document.hidden, updated on `visibilitychange`
reducedMotion: matchMedia('(prefers-reduced-motion)') — read only after hydration (SSR/first paint = false)
attribute   : data-animation-active="true|false" mirrors `active` (initially "false" in the SSR/first-paint DOM)
```
The footer uses the default `amount` (= 0), **not** `0.2`. (Existing clone hook: `clone/src/components/sections/vision/use-animation-activity.ts` already implements exactly this — reuse/copy with defaults.)

##### B. Pentagon SVG (`cta-penta-*`) — all SMIL, paused by JS

Container/size: see the DOM above. Rendered box @1440/1024 = **720×720 at (x 360|152, y 80 rel. to section)** = 16px taller than the 688px stage on each side (clipped by `.cc-stage { overflow:hidden }`, nothing visible is lost); @800–1023 620×620; @768 440×440; @390 322.08×322.08. The wrapper `div.absolute.inset-0.grid.place-items-center` is required (the `%` height only resolves against it). `viewBox="0 0 400 400"`, `preserveAspectRatio="xMidYMid meet"`, `fill="none"`. All strokes `stroke-width="1"` + `vector-effect="non-scaling-stroke"` (always 1 device px).

Playback control (in an effect, `[active, reducedMotion]`): `if (active && !reducedMotion) svg.unpauseAnimations() else svg.pauseAnimations()`. Effect: the SMIL timeline starts paused at t≈0 on mount and only advances while the stage is in view (measured: `svg.getCurrentTime()` = 0.28 s on first activation, 14.6 s after 14 s in view; 0 canvas/SMIL progress while off-screen — `animationsPaused() === true`). It never resets: scroll away and back resumes where it left off.
Reduced motion: the source **omits** every `<animate*>` element and all 8 floaters entirely (verified: 0 animate elements, 0 rects) and keeps the animations paused → a static figure.

Geometry (generator formulas — the markup is 100% derivable, so build it in code with an `idPrefix`; all numbers `.toFixed(2)`):
```
C = (200,200);  R = 148
V[k] = ( 200 + R*cos θk , 200 + R*sin θk ),  θk = -π/2 + 2π·k/5 ,  k = 0..4        // top vertex first, clockwise
E[k] = "M V[k] L V[k+1 mod 5]"                                                        // straight edges
Curve[k]: edge = V[k+1]-V[k];  n = unit(-edge.y, edge.x);  flip n so n · (mid(edge) - C) >= 0   // outward normal
          c1 = V[k] + edge/3   + 38·n
          c2 = V[k] + edge·2/3 - 38·n                                                   // S-shaped bow
          d  = "M V[k] C c1 c2 V[k+1]"       // ids: `${idPrefix}-curve-${k}` (inside <defs>, unstroked, used only as motion paths)
Diamond[k] (polygon at each vertex): φ = atan2(200 - V.y, 200 - V.x) (toward centre); (n,o)=(cos φ, sin φ); s=-o; L = 7√2
          P0 = V ;  P2 = V + (n,o)·L ;  M = mid(P0,P2)
          points = P0, M + 3.5·(s,n), P2, M - 3.5·(s,n)
Floaters i = 0..7:  curve = i % 5 ; offset = 5 + i % 4 (negated when i is odd) ; dur = 14 + (i % 5)·2.2 s
                    begin = 1.35·i s ; bob = 2.6 + (i % 3)·0.35 s
```
Measured concrete values: `dur` = 14, 16.2, 18.4, 20.6, 22.8, 14, 16.2, 18.4 s; `begin` = 0, 1.35, 2.7, 4.05, 5.4, 6.75, 8.1, 9.45 s; bob `values="0,-5; 0,5; 0,-5"` etc. (offsets 5,-6,7,-8,5,-6,7,-8 with the sign convention `0,${-n}; 0,${n}; 0,${-n}`).

Palette (`palette` prop) — chosen by the site's own hook (see Flags):
| Item | **dark** (OS prefers dark) | **light** (OS prefers light / headless default = `svgs/0.svg`) |
|---|---|---|
| curves (5, S-bows) stroke / opacity | `#939AA6` / **0.35** | `#3d3d3d` / **0.42** |
| straight edges (5) stroke / opacity | `#939AA6` / **0.5** | `#3d3d3d` / **0.48** |
| "glance" gradient stop colour | `#ffffff` | `#0a0a0a` |
| floaters fill, diamonds stroke, node fill/ripple | `rgba(142, 220, 135, …)` — **identical in both** (floaters .9, diamonds .65, node dot .9, ripple stroke .5) | same |

Layer order inside the rotating `<g>` (paint order, back → front): 5 curves → 8 floater groups → 5 straight edges (α above) → 5 "glance" edges (`stroke="url(#${idPrefix}-glance)"`) → 5 diamonds → 5 node groups (dot `r=2.4` + ripple circle `r=6`).

Animations (all `repeatCount="indefinite"`):
| Target | Element | Parameters |
|---|---|---|
| whole figure `<g>` | `animateTransform type=rotate` | `from="0 200 200" to="360 200 200" dur="240s"` (linear, clockwise, 1.5°/s) — floaters/diamonds/nodes/curves all rotate together |
| glance gradient | `animateTransform attributeName=gradientTransform type=translate` | `from="-1.2 -1.2" to="1.2 1.2" dur="3.6s"`; gradient `x1=0 y1=0 x2=1 y2=1` (objectBoundingBox), stops `0 α0 · .38 α0 · .5 α.9 · .62 α0 · 1 α0`. The purely horizontal bottom edge (`286.99→113.01 @ y 319.73`) has a zero-height bbox, so the gradient never paints there — inherent to the markup, do not "fix" |
| floater `i` | `animateMotion rotate="auto" dur=… begin=…` with `<mpath href="#${idPrefix}-curve-${curve}">`; inner `<g>` with `animateTransform type=translate values="0,-n; 0,n; 0,-n" dur=bob`; content `<rect x=-.5 y=-.5 width=1 height=1 fill="rgba(142, 220, 135,0.9)">` | a 1×1 px square travelling along the S-curve, bobbing ±n px perpendicular to the path |
| node ripple `k` | `<animate attributeName=r values="4;9;4" dur="4.5s" begin="${0.9*k}s">` + `<animate attributeName=stroke-opacity values="0.55;0;0.55" dur="4.5s" begin="${0.9*k}s">` | staggered 0.9 s per vertex (0, .9, 1.8, 2.7, 3.6 s) |

Off-screen: paused. Resize: pure CSS/viewBox scaling (no JS). `id`s must stay unique per page (`cta-penta-glance`, `cta-penta-curve-0..4`).

##### C. `canvas.cc-pixel-grid` — ambient dot field + growth bolts (rAF, ~30 fps)

What it draws (both in RGB `142, 220, 135`, `fillRect(…, 1, 1)` 1×1 px dots, clear + full redraw every frame):
1. **Dot field:** every *other* 3-px cell (6 px pitch, dot at `3i+1, 3j+1`), alpha from drifting value noise, max **0.10**, dropped below 0.012 → ≈ 11,900–12,500 dots per frame @1408×688 (≈1.2 % of pixels), a faint drifting "cloud" (visible only as a very subtle dotted texture on `#050608`).
2. **Growth bolts:** occasional random-walk "lightning" polylines, drawn as scattered 1×1 dots, max alpha **0.15**, each living 1.1–1.8 s (≤ 79 dots in one frame measured; typically 0–2 alive at once — number alive not counted directly; none until ~1.2 s of accumulated in-view time).

Canvas/DPR: CSS size = the stage (`absolute inset-0 h-full w-full`); backing = `round(clientWidth·dpr) × round(clientHeight·dpr)` with `dpr = min(devicePixelRatio, 2)` (measured: 1408×688 @1440 DPR1, **2816×1376** @DPR2, 992×688 @1024, 744×480 @768, 366×480 @390, and it follows live resizes 1440→700→1100); `ctx.setTransform(dpr,0,0,dpr,0,0)` so all coordinates are CSS px. A `ResizeObserver` on the canvas re-sizes the backing (which clears it) and redraws immediately at the current clock. CSS: `mix-blend-mode: screen` (the `[data-theme="light"] .cc-pixel-grid { multiply; opacity .92 }` rule is dead code — do not port).

Clock/loop:
```
effect [active, reducedMotion]:
  if reducedMotion:            draw(0) once; return               // static noise field, no bolts
  if !active:                  draw(clock) once; return           // frozen frame (bolts frozen mid-life)
  last = performance.now()                                        // no jump after being off-screen
  rAF loop:  if (now - last < 33) { requeue; return }             // => ~30 fps (measured avg 35.7 ms in headless)
             clock += (now - last)/1000 ; last = now ; draw(clock)
clock and the bolt list / nextSpawn are refs that persist across activations
```
Pseudocode of `draw(t)` (all constants measured/verified — the noise formula was checked pixel-for-pixel against the live canvas at t=0: **11,936 / 11,936 dots exact, 0 mismatches**):
```
clearRect(0,0,cssW,cssH)
gx = ceil(cssW/3);  gy = ceil(cssH/3)
NOISE_PEAK = 0.10 ; BOLT_PEAK = 0.15          // "dark". (light-theme values .15/.2025 are unreachable: this component
                                              //  reads html[data-theme], which is permanently "dark")

// 1) dot field
for j in 0..gy step 2:  for i in 0..gx step 2:
    n = vn(0.022*i + 0.05*t , 0.028*j - 0.035*t)*0.72 + vn(0.08*i - 0.02*t , 0.075*j + 0.045*t)*0.28
    a = pow( max(0, n - 0.28) / 0.72 , 2.2 ) * NOISE_PEAK
    if a >= 0.012: fillStyle = `rgba(142, 220, 135, ${a.toFixed(4)})`; fillRect(3*i+1, 3*j+1, 1, 1)
  where hash(x,y) = frac( sin(127.1*x + 311.7*y) * 43758.5453 ),  s(u)=u*u*(3-2u)
        vn(x,y)   = bilinear( hash at floor(x),floor(y) corners ; weights s(fx), s(fy) )

// 2) spawn (refs: bolts[], nextSpawn = 1.2 initially)
if t >= nextSpawn:
    bolt = trySpawn(gx, gy, t, bolts)                     // may return null
    nextSpawn = t + ( random() < 0.25 ? 0.35 : 1.4 * (0.7 + 2.2*random()) )   // 25%: 0.35 s ; else 0.98–4.06 s
trySpawn:
    repeat up to 8x: ox = floor(gx*(0.08+0.84*random())); oy = floor(gy*(0.10+0.60*random()))
                     accept if every live bolt b has |b.ox-ox| + |b.oy-oy| > 55      // cells; else return null
    heading = random()*2π ; len = 48 + floor(56*random())
    walk(ox,oy, heading, len, step0=0, depth=0)
    if random() < 0.4: walk(ox,oy, heading + π*(0.55+0.5*random()), floor(len/2), step0=0, depth=1)
    if no cells: return null
    return { cells, maxStep, origin:{ox,oy}, start:t, dur: 1.1 + 0.7*random(), seed: floor(1e4*random()) }
walk(x0,y0, h, len, stepOffset, depth):
    x=x0; y=y0
    for k in 0..len-1:
        step = stepOffset + k
        h += (random()-0.5)*0.45 ;  if random() < 0.07: h += (random()<0.5 ? -1 : 1) * 0.9
        x += cos h ; y += sin h ; cx = round(x) ; cy = round(y)
        if cx<0 || cy<0 || cx>gx || cy>gy: return                              // stop at the border
        if (cx,cy) not visited: mark visited ; if random() < 0.55: cells.push({x:cx, y:cy, step})
        if depth < 2 && k > 6 && random() < 0.035:
            walk(cx,cy, h + (random()<0.5?-1:1)*(0.6+0.7*random()), floor(len*(0.4+0.35*random())), step+1, depth+1)

// 3) render bolts (iterate last→first)
tick = floor(30*t)
for bolt in bolts:
    p = (t - bolt.start)/bolt.dur
    if p >= 1: remove ; continue ;  if p < 0: continue
    reveal = p/0.62 * bolt.maxStep                        // grows over the first 62 % of life
    fade   = p < 0.62 ? 1 : 1 - (p-0.62)/0.38             // then fades out
    for (idx, c) in bolt.cells:
        if c.step > reveal || hash(3*idx + bolt.seed, tick) < 0.3: continue   // 30 % per-cell per-tick flicker dropout
        a = BOLT_PEAK * fade * (0.4 + 0.6*hash(idx + bolt.seed, tick))
        fillStyle = `rgba(142, 220, 135, ${a.toFixed(3)})` ; fillRect(3*c.x+1, 3*c.y+1, 1, 1)
```
Determinism: the dot field is fully deterministic in `t` (no randomness); bolts use unseeded `Math.random()` (each visit differs). Builder note: for testing, isolate `hash / vn / noiseAlpha / walk` in a pure module (`pixel-grid-math.ts`) and inject `random`.

Behaviour matrix (all measured): in view → ~28–30 fps; **off-screen / tab hidden → 0 draw calls** (2 s off-screen = 0 frames); **reduced motion → 1 static frame** (+1 per resize); resize → immediate redraw at current clock; DPR 2 → backing ×2 (cap 2, so DPR 3 also ×2); pointer/scroll position → no effect on the drawing.

---

#### Content (verbatim)

**r0 — API CTA** (`<section aria-label="Build with the BIOS API">`)
- Eyebrow (DOM text; displayed uppercase): `Developers`
- H2: `Build with the BIOS API`
- Body: `Run deep research, literature search, and sandboxed data analysis over REST or MCP with a BIOS API key. The agent skill documents every endpoint, tool, and workflow.`
- Link (DOM text; displayed uppercase): `Read the skill` → `href="/developers"` (no `target`, no `rel`)
- innerText order in `content.txt` reads H2, body, `DEVELOPERS`, `READ THE SKILL` (the eyebrow visually sits *left of* the button on one row at ≥800, above it when stacked).

**r1 — Final CTA** (`<section aria-label="Get started">`)
- H2: `Bring medicines` + `<br>` + `to patients faster`
- Button: `Try BIOS` → `href="https://chat.bio.xyz/"` `target="_blank"` `rel="noreferrer"`
- Pentagon wrapper `aria-hidden="true"`; canvas `aria-hidden="true"` (no alt/title/desc; no text in the SVG).
- No hidden or alternate-state text in this unit (no collapsed panels, tooltips, or non-default states).

**r2 — Footer**
- Logo link: `aria-label="BIOS home"` → `href="/"`; inner svg `role="img" aria-label="BIOS"`
- Pill: `aria-label="by Bio"` → `href="https://bio.xyz"` `target="_blank"` `rel="noreferrer"`; text `by` (displayed `BY`); inner svg `role="img" aria-label="Bio"`
- `<nav aria-label="Platform">`, label `Platform` (displayed `PLATFORM`), links:

| Text | href | target / rel |
|---|---|---|
| Vision | `https://ai.bio.xyz/blog/introducing-bios` | none |
| Blog | `/blog` | none |
| Atlas | `/agent-harness-atlas` | none |
| Developers | `/developers` | none |
| Contact | `/contact` | none |

- `<nav aria-label="Ecosystem">`, label `Ecosystem` (displayed `ECOSYSTEM`), links:

| Text | href | target / rel |
|---|---|---|
| OpenLabs | `https://openlabs.bio.xyz` | `_blank` / `noreferrer` |
| BIOS Chat | `https://chat.bio.xyz/` | `_blank` / `noreferrer` |
| OS Index | `https://index.bio.xyz` | `_blank` / `noreferrer` |

  ("OS Index" = the Open Science Index → `https://index.bio.xyz`, external.)
- Legal row: `© 2026 BIO` (displayed `© 2026 BIO`, uppercase no-op) and `Berlin · Bengaluru` (middle dot U+00B7; displayed `BERLIN · BENGALURU`). Static text — the year is hard-coded, not computed.
- Build-time href mapping (per common.md): relative routes `/developers`, `/blog`, `/agent-harness-atlas`, `/contact` → `https://ai.bio.xyz/…` unless the clone has them; `/` (BIOS home) → `/` (clone home). Absolute URLs stay verbatim. `rel="noreferrer"` implies noopener.

---

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `svgs/0.svg` → pentagon (`cta-penta-*`, 10,147 B as captured in the OS-**light** palette) | r1 stage, first visual layer | **NEEDED as a component** (`ProtocolPentagon`, generate from formulas above). Dark-palette snapshot saved: `docs/qa/assets/footer/cta-penta.dark.svg` (10,107 B; differs from `svgs/0.svg` only in the 5 gradient stop colours, 5 curve strokes/opacities and 5 edge strokes/opacities). Not covered by `icons.tsx` (its header comment explicitly excluded "the footer CTA pentagon") | 720×720 @≥1024 · 620×620 @800–1023 · 440×440 @768 · 322.08×322.08 @390 | `preserveAspectRatio="xMidYMid meet"` (viewBox 400×400) |
| `svgs/1.svg` → BIOS wordmark | r2 logo link | **Covered:** `BiosWordmark` in `clone/src/components/icons.tsx` (all 4 path `d` strings identical); use `className="h-5"` (default there is `h-4`) | 93.7×20 (`h-5 w-auto`, viewBox 74.9841×16) | n/a |
| `svgs/2.svg` → "Bio" lockup | r2 "by Bio" pill | **Covered:** `BioWordmark` (path `d` identical) | 49×14 (`h-3.5 w-auto`, viewBox 140×40) | n/a |
| Raster images | — | none in this unit (no `<img>`, no CSS `background-image`) | — | — |
| Fonts | H2 = twkEverett (stand-in `font-heading`/`font-display` per README), body Geist, labels/links Red Hat Mono | already in clone | — | — |
| Data | `docs/qa/assets/footer/pixel-grid.params.json`, `docs/qa/assets/footer/cta-penta.dark.svg` | saved | — | — |

Assets needed from the network: **none.**

---

#### Suggested file/component breakdown

`clone/src/components/sections/footer/`
- `index.ts` — exports `ApiCta`, `ClosingCta`, `SiteFooter` (page composes them as the 11th/12th/13th children of `<main>`).
- `content.ts` — typed data: `apiCta`, `closingCta` (`heading: ["Bring medicines","to patients faster"]`), `platformLinks`, `ecosystemLinks` (`{label, href, external?}`), `legal`.
- `ApiCta.tsx` — server component (r0).
- `ClosingCta.tsx` — server component (r1): stage div (`cc-stage …` classes), `<ClosingCtaVisuals />`, content stack with H2 (`<br>`) and the "Try BIOS" `<a>`.
- `ClosingCtaVisuals.tsx` — **`"use client"`; this is the only client boundary of the unit.** Renders `div[data-animation-active]`, calls the activity hook, renders `<ProtocolPentagon idPrefix="cta-penta" svgClassName="h-auto w-[min(88%,440px)] tablet:w-[min(88%,620px)] lg:h-[min(108%,720px)] lg:w-auto" …/>` then `<PixelGrid …/>` (that DOM order = z-order).
- `ProtocolPentagon.tsx` — `"use client"` (ref + `pauseAnimations()` effect + palette hook). Keep it generic (`idPrefix`, `svgClassName`) — the source component is shared by other sections.
- `pentagon-geometry.ts` — pure functions producing vertices/curves/diamonds/floater config (unit-testable; matches the formulas above).
- `PixelGrid.tsx` — `"use client"` canvas component (rAF loop, ResizeObserver, refs for clock/bolts/nextSpawn).
- `pixel-grid-math.ts` — pure `hash`, `valueNoise`, `noiseAlpha`, `growBolt(random)`, `renderBolt`, so the algorithm is testable against the fixtures in `pixel-grid.params.json`.
- `use-animation-activity.ts` — copy of / import from `sections/vision/use-animation-activity.ts` (defaults; **no** `amount: 0.2`).
- `SiteFooter.tsx` — server component (r2); `FooterLinkColumn` (data-driven `<nav>`+`<ul>`) as a small local component or inline map.
- CSS (add to `globals.css` or a `footer.css`): tokens `--cc-stage-bg: #050608; --cc-stage-fg: #c9d4e4;` (`docs/qa/styles.json`); `.cc-stage { background: var(--cc-stage-bg); color: var(--cc-stage-fg); transition: background-color .3s, color .3s }`; `.cc-pixel-grid { mix-blend-mode: screen }`. Skip the `[data-theme="light"] .cc-pixel-grid` rule.
- Testing hooks worth adding: `data-animation-active` and `data-animation-canvas="closing-cta"` (present in the source; QA scripts key on them).

---

### Flags for merge

1. **⚠ Palette quirk (needs a decision from the merger).** The pentagon's `useBiosTheme` reads `localStorage["bios-theme"]` then `prefers-color-scheme` and **ignores `html[data-theme]`** (the site is permanently `data-theme="dark"`; no writer for the theme exists — see `specs/hero/colors.md`). So: OS-dark visitors get the visible `#939AA6` α.35/.5 + white-glance figure (screenshot: brighter grey pentagon), OS-light visitors (and headless Playwright default — i.e. the `shot-*-r1.png` and `svgs/0.svg` ground truth) get `#3d3d3d` α.42/.48 + `#0a0a0a` glance (almost invisible on `#050608`). The initial state before hydration is "dark", so light-OS users see a one-frame switch. **Recommendation:** implement `palette` as a prop and replicate the source hook exactly (localStorage → `prefers-color-scheme`) so clone-vs-live diffs are zero in both OS settings; if the merger wants "always dark, as designed", hard-code `dark`. The *canvas* (`isLightTheme()` = `data-theme`) is always dark. Colors agent: the light values above are the ones in `svgs/0.svg`.
2. **Canvas is ambient, not mouse-reactive** (answers RECON open question at `docs/RECON.md:114`); can be closed. Also update RECON's "~992×688" — the canvas equals the stage: 1408×688 @1440, 992×688 @1024, 744×480 @768, 366×480 @390 (backing ×dpr, cap 2).
3. **Hook parameter:** the note in `clone/src/components/sections/vision/use-animation-activity.ts` ("footer-CTA units use `{ amount: 0.2 }`") is **wrong for the footer** — `ClosingCtaVisuals` calls the hook with defaults (IO threshold 0; measured active at 5 px visible). (I did not check pipeline.)
4. **768px is below `tablet:` (800px)**: at 768 the r1 stage is the mobile layout (min-h 480, `px-3`, pentagon 440px, H2 30px/33px). The `r1` height drop 896 → 624 happens at <800 (not <1024): 800–1023 is a third state (section 864 = 96 + **656** + 112, stage inset 32px, pentagon 620px). Likewise the footer switches to row layout only at `lg` (≥1024); 800–1023 = stacked layout with `px-8` and `tablet:gap-x-16` (footer 524.9px). Layout agent should reflect these breakpoints (measured at 800, 900, 1023).
5. Headless-only artifact to know about: `IntersectionObserver` callbacks were delivered ~0.6–0.9 s after a scroll in headless Chromium, so QA scripts must wait ≥1 s after scrolling before asserting `data-animation-active`/canvas activity.
6. The SVG element is 16px taller than the stage on both sides at ≥1024 (720 in 688) — relies on `overflow-hidden rounded-[32px]` of `.cc-stage`; keep both the `isolate` and overflow classes.
7. `footer` is nested in `<main>` in the source (13th child). "BIOS home" logo → `/`; "Vision" link is a full `https://ai.bio.xyz/blog/introducing-bios` URL (same origin, no target). 11 of the 12 anchors carry an invisible `click` listener (analytics, payload [UNVERIFIED]); "Read the skill" is the only one without — no visible behaviour, do not replicate.
8. Not verified: exact appearance of the canvas at DPR 2 pixel-for-pixel (dots stay 1 CSS px = 2 device px; logic identical); behaviour when the OS toggles `prefers-color-scheme` live (the hook subscribes to `change` and to `data-theme` mutations, so the SVG palette would swap live).

---

## Screenshot Reference
`docs/qa/sections/footer/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
