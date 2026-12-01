# nav — Spec

> Built from 5 dimension agents: Layout + Typography + Colors + Spacing + Components
> (merged from `docs/specs/nav/{layout,typography,colors,spacing,components}.md`).
> Reference data: `docs/qa/sections/nav/` (elements.<vw>.jsonl, dom.html, svgs/, custom-css.css, hover.json, anims.json, shot-<vw>-r<i>.png).

## Cross-Agent Corrections & Resolved Discrepancies

<!-- ORCHESTRATOR: fill in after reading the flags below; the builder treats this block as authoritative over the fragments. -->
_(none recorded yet)_

## Flags collected from dimension agents

### Layout agent
1. **`@custom-variant phone` in `clone/src/app/globals.css` is wrong** (currently `@media (max-width: 799px)`; the comment there claims it was confirmed). In the source's compiled CSS every one of the 31 `.phone\:*` rules sits under `@media (min-width: 390px)`; the only `(max-width: 799px)` rules belong to `.ha-*` (Atlas page) selectors. Direct evidence in this unit: the CTA (`text-label-mono … phone:text-body`) computes to **14px at 1440 and 1024** (would be 11px if `phone:` were max-width-799) and to 11px only below 390. Fix = `--breakpoint-phone: 390px` in `@theme` (delete the `@custom-variant`), order phone < tablet < lg. This also affects the already-built `software/` and `how-it-works/` sections that use `phone:` — someone should re-check them.
2. **Breakpoint correction vs `docs/RECON.md` §Key Behaviors #1 and the unit brief:** hamburger threshold is 800px (`tablet:`), not ~1024px; 768 is inside the hamburger regime (below 800), not above `tablet:`. Drawer colour is `#050608` (`bg-bios-ink`), not `#0a0a0a`/pure black.
3. **Missing utilities in the clone that this unit needs** (custom rules in the source CSS, not core Tailwind): `text-body` (`font-size:.875rem; line-height:var(--tw-leading,1.65)`), `text-label-mono` (`font-size:.6875rem; line-height:var(--tw-leading,1.3); letter-spacing:var(--tw-tracking,.14em)`), `animate-fade-in` (`animation: fade-in .4s ease-out 0s 1 normal both` + `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}`), and `font-display` (`var(--bios-font-display)` = twkEverett → use `font-heading` stand-in; drawer link glyph metrics will differ slightly from the source). None of these exist in `globals.css` today (grep found no `text-body`/`text-label-mono`). Typography/components agents should define them once, globally.
4. **Source quirks preserved by the classes (say "don't fix" to the builder unless the user asks):** CTA clipped by up to 77px at 800–876 and up to 5px at 1024–1028; "Research Agent" wraps to 2 lines 800–959 and 1024–1095; drawer not closed by resize (body scroll lock persists at desktop width) and not closed by clicking the logo.
5. **`/#hardware` anchor:** Hardware is intentionally skipped in the clone, so the nav's `/#hardware` (top bar and drawer) will not scroll anywhere unless a `#hardware` element exists. Recommend a stub anchor at the correct page position (source: `#hardware` top at page y 4424 @1440) or map it at build time.
6. **`/#how-it-works` vs label:** the "Research Agent" link goes to `#how-it-works` (not a `#research-agent` anchor). Section tops at 1440: `#software` 2151, `#hardware` 4424, `#how-it-works` 6011.
7. **Icons:** `svgs/0.svg` and `svgs/1.svg` path data is byte-identical to `clone/src/components/icons.tsx` `BiosMark` (`h-5 w-auto`) and `BiosWordmark` (`h-4 w-auto`) — reuse unchanged; the nav uses the static `BiosMark`, not `BiosMarkAnimated`. The hamburger/X icon is inline (`svgs/2.svg` + the 2-line X quoted above), not a lucide icon.
8. **Z-order tie:** one `z-30` `pointer-events-none` element in the legibility-curve section (page y≈996) ties with the bar; it comes later in DOM, so give the nav no higher/lower z than 30 and don't wrap that section in a new stacking context that changes the tie.
9. **Timing not exactly pinned:** the delay between clicking a drawer hash link and the smooth scroll starting is determined by Next's router (measured 0.3–1.2 s in headless runs; `pushState` and `scrollIntoView()` fire in the same tick); the clone gets the same behaviour from `next/link` — don't add a delay. Landing offsets can differ from the anchor by a few px when lazily-sized content above the target changes height (seen at 390 for `#how-it-works`).
10. **`[UNVERIFIED]`:** `prefers-reduced-motion` behavior of the drawer fade; hover/focus computed values for drawer links and the Contact pill (only class strings recorded here — typography/colors agents should take their computed values); exact per-pixel focus-ring appearance of the hamburger.

### Typography agent
1. **BLOCKING for the builder — `phone:` variant mismatch.** `clone/src/app/globals.css` (and `docs/qa/sections/README.md`) define `@custom-variant phone { @media (max-width: 799px) }`. The source's compiled sheet has **no** such rule: every `phone:` utility (31 rules) sits in `@media (min-width: 390px)`, `tablet:` (127) in `(min-width: 800px)`, `lg:` (49) in `(min-width: 64rem)`. RECON's "(max-width: 799px)" claim is wrong for class-prefixed utilities. Impact here: "Try BIOS" (`text-label-mono … phone:text-body`) would render 11px/14.3px at ≥800px in the clone instead of 14px/23.1px (button 105px instead of 123px wide), and the mobile widths would be right by luck. Fix: replace the custom variant with `--breakpoint-phone: 24.375rem;` (390px) in `@theme` and delete the `@custom-variant phone` block. Other already-built sections that use `phone:` should be re-audited against this.
2. **Missing utilities in the clone:** `text-body` and `text-label-mono` (and `text-body-lg`, `text-body-sm` for other units) are custom `@utility` rules and don't exist in `globals.css` — snippets above. Without them the verbatim class strings silently produce 16px/24px Geist-sized text.
3. **`font-display` has no clone mapping.** Drawer labels use `font-display`; the project only has `font-heading` (Space Grotesk stand-in). Either add `--font-display: var(--font-space-grotesk), …` or translate to `font-heading` in the drawer. Weight stays 400.
4. **Root must carry `antialiased`** (`<html class="… h-full antialiased">` in source) — bar text is grayscale-smoothed.
5. **Wrap/clipping quirks are source behaviour** and follow from the flex row + `lg:px-6` + no `whitespace-nowrap`: "Research Agent" wraps (800–959px, 1024–1095px); CTA is clipped at 800–876px and 1024–1028px. Layout agent should confirm; reproducing them requires identical link paddings and flex shrink (`min-w-0`/`shrink-0` as in the class strings) and the same mono glyph widths (they are — Red Hat Mono is the real face in the clone).
6. Breakpoint answer for the unit brief: the link bar / hamburger switch is `tablet:` (800px), **not** `lg:` (1024px); `lg:` only widens link padding and shifts logo left padding (`tablet:pl-8 lg:pl-4`). RECON's "below ~1024px" is inaccurate — the drawer trigger is `tablet:hidden`, so the drawer exists only at <800px.
7. Not verified (outside my dimension, noted for others): drawer open/close animation timing (`animate-fade-in`), scroll-lock, Escape/backdrop handling, focus trap — I only captured typography and hover states. No scroll-spy typography was checked.
8. Colors agent: drawer background is `#050608` (`bg-[#050608]`, distinct from the bar's `#0a0a0a`); micro-label opacities used by text are white/28 (slash), white/35 ("Direct"), white/70 (link hover).

### Colors agent
1. **Clone lacks `color-scheme: dark`; source `:root` has it.** In the source this is what makes the UA focus ring `rgb(153,200,255)` (logo link, CTA, hamburger have *no* authored focus style — they rely on it) and dark native scrollbars. `clone/src/app/globals.css` sets neither `color-scheme` nor any `outline` override except `* { @apply outline-ring/50 }`, which will recolor the UA ring (`outline-color` becomes `bios-green` @ 50%) on those three controls. Fix in Phase 4: add `color-scheme: dark` to `:root`, and either drop `outline-ring/50` for the nav or accept the green ring as a known deviation. (Page-wide concern — Layout/merge owner should decide.)
2. **`animate-fade-in` / `@keyframes fade-in` do not exist in the clone** (`grep fade-in clone/src` → nothing; only `tw-animate-css` is imported, which does not define `animate-fade-in`). Needed for the drawer: `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}` + `--animate-fade-in: fade-in 0.4s ease-out both` in `@theme`. The unit also references a `motion-safe:animate-fade-in` variant in the source stylesheet (same animation) but the drawer uses the un-prefixed class, i.e. it plays regardless of `prefers-reduced-motion`.
3. **Drawer font class is `font-display`** (not `font-heading`) in the source; it renders the TWK Everett stand-in, so map to `font-heading`. Typography agent owns this; I flag it because the drawer link class string above contains it verbatim.
4. **Non-obvious literals to add** (no exact token): `#0a0a0a` (bar fill + hamburger ring-offset) and `#13120a` (CTA text). Everything else maps to existing utilities: `bios-paper`, `bios-ink`, `text-white`, `text-black`, `white/NN` alphas.
5. **Bar `#0a0a0a` vs drawer `#050608` are distinct** and appear together when the drawer is open — do not unify them.
6. **Breakpoint (relevant to when drawer colors apply):** the desktop link group and hamburger flip at `tablet:` (min-width 800px), *not* `lg:` — links `hidden … tablet:flex`, hamburger wrapper `tablet:hidden`. 1024 shows links (with `Research Agent` wrapping to two lines in the extract screenshot); 768 shows hamburger. Layout agent should confirm the exact 799/800 flip; I did not sweep widths.
7. Measurement caveats: headless Chromium here runs the page (heavy canvases) at a low frame rate, so several *mid-transition* computed reads (`oklab(0 0 0 / 0)`, `brightness(1)` after 700 ms) were not trusted. Every state value above is either from `hover.json`, a class-derived computed end-state read after settling at 390/768, or a **pixel sample of a screenshot** (✔). The 0.15 s durations/easing are computed-style values, not frame-timed. The drawer's 0.4 s fade is the computed animation, sampled coarsely (opacity 0.26 → 1 between t≈0 and 286 ms).
8. Not verified by me (other dimensions): body scroll-lock (observed `body { overflow: hidden }` while open, `visible` after close), Escape closes (verified: drawer removed, `aria-expanded="false"`), focus moves to the first drawer link on open (observed `document.activeElement` = `<a href="/#software">`, and it does **not** match `:focus-visible` after a mouse-click open, so no ring shows until the user tabs), and link-click-to-close behavior.

### Spacing agent
1. **BLOCKING — `phone:` variant is wrong in the clone.** Live compiled CSS: `phone:` = `@media (min-width: 390px)` (all 31 `.phone\:*` rules sit under it; `tablet:` = `(min-width: 800px)`). `docs/qa/sections/README.md` and `clone/src/app/globals.css` (`@custom-variant phone { @media (max-width: 799px) }`) say max-width 799. Proof inside this unit: at 1440 "Try BIOS" computes `14px/23.1px/1.96px` (= `text-body` via `phone:text-body`), which is impossible if `phone:` were ≤799 only; at 389px it flips to `11px/14.3px/1.54px` (CTA 105.13 wide vs 122.89). With the clone's current variant the CTA would be 11px at 1440/1024 and sit at the wrong x. Fix: `--breakpoint-phone: 24.375rem;` in `@theme` (Tailwind v4 orders min-width variants by size, so cascade = source), delete the max-width `@custom-variant`, then re-check already-built sections that use `phone:` (`how-it-works/index.tsx`, `step-item.tsx`, `software/Software.tsx`) — their <390 behaviour changes (they currently apply `phone:` at ≤799 including <390). This is a project-wide token; whoever merges should own it.
2. **Nav collapse is at 800, not ~1024** (contradicts `docs/RECON.md` line ~58). Verified 799 → hamburger, 800 → inline links. `lg:` only tightens paddings.
3. **Source layout quirks a verbatim port will reproduce (don't "fix" without a decision):** (a) 800–877px the "Try BIOS" CTA is pushed partly off-screen (77px clipped at 800); (b) 1024–1029px it overshoots the right edge by up to 5.02px; (c) "Research Agent" wraps to two lines at 800–959px and 1024–1095px. These fall out of `min-w-0` wrapper + `shrink-0` CTA + default flex-shrink on links. Requires same font metrics (Red Hat Mono, 14px, 0.6em advance) and `text-body`/`text-label-mono` line-heights.
4. **Utilities missing in the clone:** `text-body`, `text-label-mono`, `font-display` are not defined in `clone/src/app/globals.css` (grep empty). Live definitions: `.text-body{font-size:.875rem;line-height:var(--tw-leading,1.65)}`, `.text-label-mono{font-size:.6875rem;line-height:var(--tw-leading,1.3);letter-spacing:var(--tw-tracking,.14em)}`, `.animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}` (keyframes body not extracted — Components/animation owner to capture). `font-display` in the drawer links should map to `font-heading` (TWK Everett stand-in); its metrics differ from the real face, so drawer label widths (not row heights, which come from `leading-[1.05]`) may differ slightly.
5. **Drawer is not in the static extraction.** I measured it live and did not save screenshots into `docs/qa/sections/nav/` (avoid write races with sibling agents); mine are at `…/scratchpad/nav-spacing/drawer-{390,768,799,360}.png`. Live-only facts other dimensions may need: drawer mounts on click inside `div.tablet:hidden`; button flips to `aria-label="Close menu"`, `aria-expanded="true"`, icon → X; `body` computed overflow is `hidden` while open; drawer disappears at ≥800 because its parent is `tablet:hidden`.
6. UNVERIFIED: final scroll offset for `/#hardware` and `/#how-it-works` clicks (sampled mid-smooth-scroll); `#software` verified at 0. Hardware section is intentionally skipped in the clone but the nav still links `/#hardware` — hrefs verbatim: `/`, `/#software`, `/#hardware`, `/#how-it-works`, `/blog`, `/agent-harness-atlas`, `/developers`, `/contact`, CTA `https://chat.bio.xyz/`.

### Components, Content & Behavior agent
1. **BLOCKING (confirmed independently; same as `typography.md`/`spacing.md`):** the source's `phone:` variant is `@media (min-width:390px)` (every `.phone\:*` rule in the compiled sheet sits in it; measured CTA 11px at 384 → 14px at 390 and 14px at 1440), but `clone/src/app/globals.css` and `docs/qa/sections/README.md` define it as `max-width: 799px`. With the clone's version "Try BIOS" (`text-label-mono … phone:text-body`) renders 11px at ≥800. Fix once, project-wide: `--breakpoint-phone: 24.375rem` in `@theme`, delete the `@custom-variant phone` block, then re-audit `phone:` usages in `how-it-works/` and `software/`.
2. **Clone is missing utilities this unit needs:** `text-body` (14px/1.65), `text-label-mono` (11px/1.3/0.14em), `font-display` (map to `font-heading`), and `animate-fade-in` + `@keyframes fade-in` (`0%{opacity:0}to{opacity:1}`, `.4s ease-out both`). `grep` of `globals.css` finds none of them (`tw-animate-css` does not define `animate-fade-in` `[UNVERIFIED]` — check before assuming). Also `text-white/28` (an off-scale opacity) works natively in Tailwind v4.
3. **`#hardware` anchor is dead in the clone** (Hardware section intentionally skipped): the "Hardware" links (desktop + drawer) will do nothing on the built page. Keep the verbatim `/#hardware` href, or the merger may choose `https://ai.bio.xyz/#hardware`.
4. **Source bugs/quirks to reproduce (or knowingly deviate):** (a) resizing ≥800 with the drawer open leaves `body{overflow:hidden}` stuck — recommended deviation: close on `matchMedia("(min-width:800px)")`; (b) logo click while open doesn't close the drawer; (c) at 800–876px and 1024–1028px the CTA is clipped by the viewport and "Research Agent" wraps at 800–~960 / 1024–~1095 — pure class-string consequences, do not "fix"; (d) drawer fade-in ignores `prefers-reduced-motion`; (e) no exit animation, no backdrop.
5. **Scroll behaviour:** clone `globals.css` sets `html{scroll-behavior:smooth}` unconditionally; the source wraps it in `@media (prefers-reduced-motion:no-preference)`. Minor deviation to align.
6. **README/`RECON.md` corrections:** "drawer below ~1024px" is wrong — it is **<800px** (`tablet:`). "Hover is uniformly a `filter` transition" is wrong for the nav text links (7% white **background** tint; only the CTA uses `filter: brightness(1.08)`). "Contact pill CTA at the bottom of the drawer" is right, but Contact is **not** also a list row in the drawer. "Try BIOS stays visible in the top bar" is right at every width.
7. **Not verified:** click behaviour of `Atlas` and `Developers` (assumed identical `<Link>` route transitions); `/developers` renders no `<nav>` at all (different chrome) — irrelevant for the home-page clone; landing offset of `/blog → /#software` (~86px measured after 6s, likely late layout shift); millisecond-level hover/fade traces (machine too loaded for frame sampling — durations/easings are from `getAnimations()` and compiled CSS); iOS/touch-specific behaviour (no `touch-action`, no `dvh` — drawer uses `top-[50px] bottom-0` insets).
8. **Cross-dimension notes:** drawer bg is `#050608` (bar is `#0a0a0a`); drawer link labels are `font-display` (twkEverett → `font-heading` stand-in, so their measured widths will differ); `<html>` needs `antialiased`; nav is `fixed` so it reserves no space — the hero handles its own top offset (Layout agent).

---

# Layout

## Layout Analysis — Nav (top navigation bar)

Source: `docs/qa/sections/nav/` (`elements.<vw>.jsonl`, `dom.html`, `shot-<vw>-r0.png`) plus isolated Playwright runs against https://ai.bio.xyz/
(scripts in the scratchpad `nav-layout/`; every number below is either from the jsonl or measured by those scripts, with `window.innerWidth` asserted).
Screenshots of the open drawer: `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png`.
Paths (`r0.0.1`, …) are the `p` field of the jsonl. The `nav` root is `r0`.

### Interaction model (DECIDE THIS)

| Part | Model | Evidence / mechanism |
|---|---|---|
| Bar (`r0`) | **static** | `position: fixed; top:0; inset-x:0; h 50px`, bg `rgb(10,10,10)`, hairline inset shadow. Scrolled to 0/200/2000/3700/5400/7500/8500/9500/10030 at 1440: bg, boxShadow, height (50), top (0), transform, backdrop-filter, opacity, z-index all identical. No scroll listener, no transparent→solid change. |
| Active link / scroll-spy | **none** | No `aria-current`, every link keeps `rgba(0,0,0,0)` bg + `rgb(255,255,255)` text at every scroll position (checked at the 9 offsets above). Do not build a highlight. |
| Desktop links (`tablet:` ≥800) | **hover-driven** (CSS only) | `hover:bg-white/[0.07] focus-visible:bg-white/[0.07]`, `transition-colors` = `0.15s cubic-bezier(0.4,0,0.2,1)` (hover.json `r0.0.0.1.0`: bg `rgba(0,0,0,0)` → `oklab(...)/0.07`). Logo `<a>`: no change on hover (hover.json `r0.0.0.0`). |
| "Try BIOS" CTA | **hover-driven** (CSS only) | `transition-[filter] duration-150 hover:brightness-[1.08]` (hover.json `r0.0.1.0`: `filter none → brightness(1.08)`; computed transition `filter 0.15s cubic-bezier(0.4,0,0.2,1)`). |
| Hash links `/#software`, `/#hardware`, `/#how-it-works` | **click → Next `<Link>` hash navigation + native smooth scroll** | Click is `defaultPrevented` by the Next router, which calls `history.pushState(… '/#hardware')` then `scrollIntoView()`; `html { scroll-behavior: smooth }` does the animation. Measured at 1440: URL becomes `/#software` etc.; final `scrollY` = section top exactly (2151 / 4424 / 6011) with `scroll-margin-top: 0px`, i.e. **the section top lands at viewport y=0, under the 50px bar** (no offset). Sampled every 120 ms: `#software` (0→2151) arrives in ≈0.5 s, `#how-it-works` (0→6011) in ≈0.6–0.7 s (browser smooth-scroll, not JS-tweened). |
| Route links `/blog`, `/agent-harness-atlas`, `/developers`, `/contact` | **click → client-side route transition** | `<Link>`; a `window.__marker` set before clicking `/blog` survived → no document reload. The same nav is rendered on `/blog` (parent is a plain `div.relative`, not `#hero`), so hash hrefs are absolute (`/#software`) so they work from other routes. |
| "Try BIOS" | **click → external, same tab** | `href="https://chat.bio.xyz/"`, no `target`, no `rel`. |
| Hamburger (`<800` only) | **click-driven** (React state toggle) | Toggles the drawer; `aria-expanded` `false↔true`, `aria-label` `"Open menu"↔"Close menu"`, icon swaps (3 lines ↔ X, instant, no transition). |
| Mobile drawer | **click-driven, conditionally mounted, one-shot CSS fade-in** | `#mobile-nav` is **not in the DOM while closed** (`aria-controls="mobile-nav"` dangles). On open it is inserted into `div.tablet:hidden` (the hamburger's wrapper `r0.0.2`) in the same frame as the state change. Only running animation: `fade-in` 0.4 s `ease-out`, `opacity 0→1`, `fill: both`, 1 iteration, no delay, on the drawer container only (children do not stagger). **No exit animation**: removed within 2 ms of the closing event. |
| Drawer side effects | measured | (a) `document.body.style.overflow = "hidden"` inline while open (inline style removed on close; `<html>` untouched); wheel scrolling over drawer and over bar does nothing (scrollY 1000 → 1000) and the page's scroll position is preserved (open at scrollY 3000 → still 3000 after toggle-close). (b) Focus moves to the **first drawer link** ("Software") on open. (c) Focus is trapped: Tab sequence measured `/#software → /#hardware → /#how-it-works → /blog → /agent-harness-atlas → /developers → /contact → /#software …`; Shift+Tab from the first link → `/contact`. The hamburger, logo and "Try BIOS" are **not** reachable by Tab while open. (d) **Escape** closes and restores focus to the hamburger (`activeElement` = `BUTTON "Open menu"`). (e) Clicking the hamburger (now X) closes it, focus stays on the button. (f) Clicking any drawer nav link closes the drawer immediately (body unlock included) and Next performs the navigation/scroll. (g) Clicking the **logo** while open does NOT close it (`/` is the current page; drawer stayed open). (h) No backdrop element; the drawer itself covers the whole area under the bar, so there is no outside-click path. |
| Resize while open | source quirk | Going 768→800 with the drawer open: `#mobile-nav` stays mounted, hidden only because its parent `div.tablet:hidden` becomes `display:none`; `aria-expanded` stays `true` and `body{overflow:hidden}` stays (scroll stays locked at desktop width); shrinking back to 768 shows the drawer still open. Faithful reproduction happens automatically if the drawer is mounted inside `div.tablet:hidden` and driven by plain state. Do not add a resize listener unless told to. |
| Reduced motion | `[UNVERIFIED]` | The class is plain `animate-fade-in` (not `motion-safe:`); I did not emulate `prefers-reduced-motion`. |

### DOM skeleton

Desktop / closed state (`dom.html`, identical tree at all four viewports; 19 elements). Only `display` flips per breakpoint.

```
nav  r0        "fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]"   aria-label="Primary"
└─ div r0.0    "relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]"
   ├─ div r0.0.0     "flex h-full items-center divide-x divide-white/10"                        (logo + link group)
   │  ├─ a r0.0.0.0  "flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4"   href="/"  aria-label="BIOS home"
   │  │  ├─ svg r0.0.0.0.0  "h-5 w-auto"  viewBox="0 0 29 32"      role="img" aria-label="BIOS symbol"   (svgs/0.svg == clone BiosMark)
   │  │  └─ svg r0.0.0.0.1  "h-4 w-auto"  viewBox="0 0 74.9841 16"  role="img" aria-label="BIOS"          (svgs/1.svg == clone BiosWordmark)
   │  └─ div r0.0.0.1   "hidden h-full items-center divide-x divide-white/10 tablet:flex"      (7 links; display:none below 800)
   │     └─ a ×7 r0.0.0.1.0..6   "flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6"
   │           (the Developers link has `href` before `class` in the source; irrelevant)
   │           texts/hrefs in order: Software `/#software` · Hardware `/#hardware` · Research Agent `/#how-it-works` · Blog `/blog` · Atlas `/agent-harness-atlas` · Developers `/developers` · Contact `/contact`
   ├─ div r0.0.1     "ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4"
   │  └─ a r0.0.1.0  "flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body"
   │                 href="https://chat.bio.xyz/"   text "Try BIOS"
   └─ div r0.0.2     "tablet:hidden"                                          (display:block <800, none ≥800)
      └─ button r0.0.2.0  "relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
            type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-nav"
         └─ svg r0.0.2.0.0  width=20 height=20 viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"
                (closed: `<line x1=3 y1=6 x2=17 y2=6/>` `<line x1=3 y1=10 x2=17 y2=10/>` `<line x1=3 y1=14 x2=17 y2=14/>`; svgs/2.svg)
                (open:   `<line x1=5 y1=5 x2=15 y2=15/>` `<line x1=15 y1=5 x2=5 y2=15/>`; same svg attributes; `aria-label` on the button becomes "Close menu")
```

Drawer (only exists in the DOM while open; **inserted as a child of `r0.0.2`**, the `tablet:hidden` div, after the button). Captured live at 390 and 768:

```
div #mobile-nav   role="dialog" aria-modal="true" aria-label="Mobile navigation"
   "fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]"
└─ nav            aria-label="Mobile"     "flex min-h-full flex-col px-6 pb-7 pt-9"
   ├─ div         "flex flex-col"                                                 (6 links)
   │  └─ a ×6     "group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
   │     │        hrefs/text in order: `/#software` Software · `/#hardware` Hardware · `/#how-it-works` Research Agent · `/blog` Blog · `/agent-harness-atlas` Atlas · `/developers` Developers   (NO Contact here)
   │     └─ span  "flex min-w-0 items-center justify-between gap-4"
   │        ├─ span  "min-w-0 break-words"                                          (label)
   │        └─ span  aria-hidden="true"  "font-mono text-body text-white/28 transition-transform group-hover:translate-x-1"    text "/"
   └─ div         "mt-auto pt-10"
      ├─ p        "mb-3 font-mono text-label-mono uppercase text-white/35"       text "Direct"
      └─ a        "inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none"
                  href="/contact"   text "Contact"
```

Decorative / a11y notes: the "/" glyph span and the hamburger `svg` are `aria-hidden`; the logo svgs carry `role="img"` + `aria-label` inside an `<a aria-label="BIOS home">`. "Try BIOS" is **not** in the drawer (it stays in the top bar).

### Container

- **Root `nav` (`r0`)**: `display:block; position:fixed; top:0; left/right:0 (inset-x-0); z-index:30; height:50px; width:100vw-equivalent (1440/1024/768/390)`; bg `rgb(10, 10, 10)`; `box-shadow: inset 0 -1px 0 rgba(255,255,255,0.1)` (the 1px hairline occupies the bottom-most pixel row, y=49; computed as the 5th shadow layer). No overflow set (visible), no `backdrop-filter`, no border. It spans the full viewport width at every size, including >1440 (measured at 1920: bar bg/hairline full width).
- **Ancestors**: `div#hero.relative` (position:relative, z-index auto, no transform/filter/contain, so the fixed bar is viewport-anchored and **`#hero` does not create a stacking context**) → `main.flex.w-full.flex-1.flex-col.overflow-x-clip` (`overflow-x: clip`, no transform → does not clip/contain the fixed bar) → `body.min-h-full.flex.flex-col`. The bar overlays the top 50px of the page; `#hero > section` starts at page y=0 (README: hero 0–802), so **do not add `padding-top: 50px` to body/main**.
- **Inner row (`r0.0`)**: `display:flex; align-items:center; position:relative; height:50px; width:100%`; `margin-inline:auto`; `max-width:none` below 800, `tablet:max-w-[1440px]` (max-width 1440px) from 800. At viewports >1440 the row is centered (at 1920 the logo starts at x=240, CTA right edge at 1664) while the bar background stays full-bleed. **No horizontal padding on the row**; horizontal insets come from the logo link's left padding (`pl-3` <800, `tablet:pl-8` 800–1023, `lg:pl-4` ≥1024) and the CTA wrapper's right padding (`tablet:pr-8` 800–1023, `lg:pr-4` ≥1024, none <800).
- **Dividers**: `divide-x divide-white/10` on `r0.0.0` and on `r0.0.0.1` = `border-right: 1px solid rgba(255,255,255,0.1)` on every child except the last of each group (computed `oklab(0.999994 0.0000455678 0.0000200868 / 0.1)`). Consequences: logo `<a>` always has a 1px right border (visible as a vertical line at x≈139–140 even at 768/390 where the link group is hidden, because the hidden `div` is still its next sibling); links 1–6 have it; **Contact (last) does not**; the CTA has none (it is a filled block).

### Grid / Flex Config

No CSS grid in this unit. Flex containers (all `flex-direction: row`, `flex-wrap: nowrap`, `align-items: center`, heights `100%` = 50px):

| Container (path) | Classes that matter | Measured @1440 | Notes |
|---|---|---|---|
| `r0.0` row | `flex items-center h-full w-full mx-auto tablet:max-w-[1440px]` | 1440×50 | `justify-content: normal`; children: `r0.0.0`, `r0.0.1`, `r0.0.2` |
| `r0.0.0` logo+links group | `flex h-full items-center divide-x` | w 956.5 (= 144.1 + 812.4) | flex-shrink 1 (default) — it (and its links) absorb the squeeze at 800–1095 |
| logo `a` `r0.0.0.0` | `flex items-center gap-2.5 pr-6 pl-3 tablet:pl-8 lg:pl-4` | w 144.1: pad `0 24px 0 16px`, border-right 1px, gap 10px, symbol 18.125×20 @x16, wordmark 74.97×16 @x44.1 | width = pl + 18.125 + 10 + 74.969 + 24 + 1 |
| links group `r0.0.0.1` | `hidden … tablet:flex` | x144.1 w812.4 | `display:none` <800 |
| each link | `flex h-full items-center px-3 lg:px-6` | `justify-content` normal (text is left-aligned inside the padding box); line-height 23.1px | flex-shrink 1 → can shrink to min-content (this is what makes "Research Agent" wrap) |
| CTA wrapper `r0.0.1` | `ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4` | x1301.1 w138.9 (`margin-left` computed 344.578px from `auto`; `padding-right` 16px) | `min-w-0` lets it shrink below content; `ml-auto` pushes it (and everything after) to the right edge |
| CTA `a` `r0.0.1.0` | `flex h-full shrink-0 items-center justify-center px-5` | w 122.9 = 20 + 82.9 + 20 (text 8 chars × (8.4 + 1.96 letter-spacing)) | `shrink-0` → never shrinks; it overflows its wrapper instead |
| hamburger wrapper `r0.0.2` | `tablet:hidden` | `display:block` <800: 50×50 at right edge; `none` ≥800 | plain block, not flex |
| hamburger `button` | `relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center` | 50×50, icon 20×20 centered (offset 15,15) | |
| drawer `nav` `Mobile` | `flex min-h-full flex-col px-6 pb-7 pt-9` | see Measured geometry | column; first child = link list, second child `mt-auto pt-10` pinned to bottom by `margin-top:auto` |
| drawer link inner `span` | `flex min-w-0 items-center justify-between gap-4` | label left, "/" glyph right at container's right edge (x = vw−24) | |

Order of the three row children in the DOM (and visually, left→right): group (`r0.0.0`) · CTA wrapper (`r0.0.1`, `ml-auto`) · hamburger wrapper (`r0.0.2`). Below 800 that gives `[logo|<free space>|Try BIOS|☰]`.

### Breakpoint Behavior

**Regimes.** The bar flips at the custom **`tablet:` = `min-width: 800px`** (source `--breakpoint-tablet: 800px`), **not** at ~1024px as `docs/RECON.md` states. Sweep of 37 widths from 320→1920 (step 32 then 1px around the edges): 799 = hamburger, 800 = full link row (verified at 799/800/801). `lg:` = `min-width: 1024px` (`64rem`) only changes padding (px-3→px-6, pl-8→pl-4, pr-8→pr-4). Correction to the brief: **768 is *below* `tablet:` (800px)** — it is in the same "mobile" regime as 390; only 800–1023 is the "tablet, pre-`lg`" regime.

| Aspect | 1440px (`tablet:`+`lg:`) | 1024px (`tablet:`+`lg:`, first px of `lg:`) | 768px (<800, hamburger) | 390px (<800, hamburger) |
|---|---|---|---|---|
| Root height / position | 50px fixed | 50px fixed | 50px fixed | 50px fixed |
| Row max-width | 1440 (`tablet:max-w-[1440px]`), full width here | 1440 cap, full width (1024) | none | none |
| Desktop links group | `display:flex` (`tablet:flex`) | flex | **`display:none`** (`hidden`) | **none** |
| Hamburger wrapper | **`display:none`** (`tablet:hidden`) | none | **block, 50×50** | **block, 50×50** |
| Logo `a` padding | `0 24 0 16` (`lg:pl-4`) → 144.1 wide | `0 24 0 16` → 144.1 | `0 24 0 12` (`pl-3`) → 140.1 | `0 24 0 12` → 140.1 |
| Link padding-x | 24px (`lg:px-6`) | 24px | n/a (hidden; still `12px` = `px-3`) | n/a |
| CTA wrapper padding-right | 16px (`lg:pr-4`) | 16px | 0 | 0 |
| CTA text size | 14px / ls 1.96px (`phone:text-body` active since ≥390; it overrides `text-label-mono`'s 11px) | same | same | same (390 ≥ 390) |
| "Research Agent" | 1 line, w166.6 | **2 lines**, w116.2 | hidden | hidden |
| CTA position | x1301.1–1424 (16px gutter right) | x906.1–1029.0 → **5px past the viewport edge (clipped)** | x595.1–718 | x217.1–340 |
| Hamburger | — | — | x718–768 | x340–390 |
| Drawer (when open) | n/a | n/a | 768×974, links 44px | 390×794, links 31.2px |

Variants that cause each change: link row show/hide and hamburger show/hide = `hidden … tablet:flex` and `tablet:hidden` (800px); logo left padding = `pl-3` → `tablet:pl-8` → `lg:pl-4`; link padding = `px-3` → `lg:px-6`; CTA wrapper right padding = none → `tablet:pr-8` → `lg:pr-4`; row cap = `tablet:max-w-[1440px]`; CTA font-size = `text-label-mono` (11px) → `phone:text-body` (14px) at ≥390.

**Intermediate widths (sweep results — these reproduce automatically from the classes; do not "fix" them):**

| Viewport | What the bar does |
|---|---|
| 320–389 | Hamburger regime. CTA is **11px / letter-spacing 1.54px** (only `text-label-mono` applies below 390), w105.1: at 320 CTA x164.9–270, hamburger 270–320; at 352 CTA x196.9–302. |
| 390–799 | Hamburger regime, CTA 14px, w122.9, always flush against the 50px hamburger (`ml-auto`). No overflow anywhere in this range. |
| 800–876 | **CTA clipped by the viewport**: link group is at its min-content width (754.1: logo 160.1 + 7 links 92.2/92.2/92.2/58.6/67/109/82.8), CTA x754.1–877.0 → 77px cut off at 800, 27px at 850, 1px at 876. No page scroll (`scrollWidth == innerWidth`; fixed bar). |
| 800–959 | "Research Agent" wraps to 2 lines ("Research" / "Agent"); link padding `px-3` (12px), logo `pl-8` (32 → logo a 160.1 wide), wrapper `pr-8`. Research Agent link width / CTA x (measured): 92.2 / 754.1 for 800–900 (all links at min-content), 108.4 / 770.3 @920, 115.3 / 777.3 @928, 130.1 (CTA x not sampled) @945, 142.6 = one line / 805.1 @960. |
| 960–1023 | Research Agent on one line (w142.6, `px-3`). Links: 92.2/92.2/142.6/58.6/67/109/82.8; logo 160.1; CTA x805.1→ at 1023: x868.1–991.0 (wrapper 154.9). |
| 1024–1028 | `lg:` kicks in (`px-6`, `pl-4`, `pr-4`): row is over-full, so the group shrinks (906.1) and Research Agent wraps (w116.2) and the CTA overflows the viewport by 5 → 1px. |
| 1029–1095 | Research Agent still 2 lines, width grows 116.2 → 166.2 (2 lines until ≈1096); CTA fully visible with a growing right gutter. |
| ≥1096 (1100+) | Everything single-line, no squeeze; from 1120 the CTA wrapper is at its natural 138.9 and positions are the 1440 ones minus (1440−vw) on the right side. |
| >1440 | Row capped at 1440 and centered; bg full width (1920: logo x240, links start x384.1, CTA x1541.1–1664). |

### Z-index / Position

| Element | Position / offsets | z | Stacking notes |
|---|---|---|---|
| `nav` r0 | `fixed; top:0; left:0; right:0; height 50px` | **30** | Creates a stacking context (fixed + z-index). Containing block = viewport (no transformed ancestor). Its ancestors `#hero`/`main`/`body` are not stacking contexts, so `z-30` competes with the page's root-level positioned content. |
| Row `r0.0` | `relative` (no z) | auto | Not a stacking context; exists only so absolutely-positioned children could anchor (none do). |
| Hamburger `button` | `relative` | 30 (inside nav's context) | Painted above the drawer's top edge region — but the drawer starts at y=50 so they never overlap; the z-30 exists so the button stays clickable/above the drawer. |
| Drawer `#mobile-nav` | `fixed; inset-x:0; bottom:0; top:50px` (height = viewport − 50, **not** `100vh`/`dvh`; 794 @844, 974 @1024, 450 @500) | **20** | A `position:fixed` child of `div.tablet:hidden` inside the nav; lives in the nav's stacking context (z-30 over the page), z-20 below the button (z-30). `overflow-y:auto` (content scrolls inside the drawer only; the inner `nav` is `min-h-full`, so when taller than the drawer — e.g. 390×500 → inner 568.8 vs drawer 450 — `mt-auto` resolves to 0 and the drawer scrolls). Opaque `#050608`, `pointer-events:auto`; nothing is dimmed or blurred behind it. |
| Drawer link "/" glyph | in flow | — | `group-hover:translate-x-1` (4px) with `transition-transform` (default 0.15s ease). |
| Page content vs bar | — | — | Page has exactly one other `z-30` element: `span.pointer-events-none.absolute.z-30.hidden.tablet:block.left-1/2…bottom-full…` (legibility-curve, page y≈996). It ties with the bar's `z-30` and comes later in DOM order, so it would paint over the bar only if it scrolled into the top 50px; it is `pointer-events-none`. Other page z-indices ≤ 20; `tablet:sticky tablet:top-[74px]` (how-it-works panel, z auto) sits below the bar. Keep the bar at exactly `z-30`. |
| `pointer-events` / `isolation` | none set | | The bar and its links receive events normally. |
| `overflow` | bar: visible; drawer: `overflow-y:auto` (computed `overflow: auto`) | | The bar itself does not clip; the CTA's overflow at 800–876 / 1024–1028 is clipped only by the viewport. |

### Measured geometry

Root-relative (nav top = 0). x, y, w, h in px. From `elements.<vw>.jsonl` unless marked (m) = measured with the Playwright scripts.

**1440 × 900 (closed bar)**

| Element | path | x | y | w | h |
|---|---|---|---|---|---|
| nav / row | r0, r0.0 | 0 | 0 | 1440 | 50 |
| logo+links group | r0.0.0 | 0 | 0 | 956.5 | 50 |
| logo `a` | r0.0.0.0 | 0 | 0 | 144.1 | 50 |
| symbol svg | r0.0.0.0.0 | 16 | 15 | 18.1 | 20 |
| wordmark svg | r0.0.0.0.1 | 44.1 | 17 | 75.0 | 16 |
| links wrapper | r0.0.0.1 | 144.1 | 0 | 812.4 | 50 |
| Software | r0.0.0.1.0 | 144.1 | 0 | 116.2 | 50 |
| Hardware | r0.0.0.1.1 | 260.3 | 0 | 116.2 | 50 |
| Research Agent | r0.0.0.1.2 | 376.5 | 0 | 166.6 | 50 |
| Blog | r0.0.0.1.3 | 543.1 | 0 | 82.6 | 50 |
| Atlas | r0.0.0.1.4 | 625.7 | 0 | 91.0 | 50 |
| Developers | r0.0.0.1.5 | 716.7 | 0 | 133.0 | 50 |
| Contact | r0.0.0.1.6 | 849.7 | 0 | 106.8 | 50 |
| CTA wrapper | r0.0.1 | 1301.1 | 0 | 138.9 | 50 |
| Try BIOS | r0.0.1.0 | 1301.1 | 0 | 122.9 | 50 |
| hamburger wrapper/button | r0.0.2 / .0 | — (display:none, rect 0×0) | | | |

Vertical dividers (1px, rgba(255,255,255,0.1)) sit at x = 143.1, 259.3, 375.5, 542.1, 624.7, 715.7, 848.7 (right edge of each element except Contact), i.e. `x + w − 1`.

**1024 × 900 (m + jsonl)**: logo 0–144.1; Software 144.1/116.2; Hardware 260.3/116.2; Research Agent 376.5/**116.2 (2 lines)**; Blog 492.7/82.6; Atlas 575.3/91; Developers 666.3/133; Contact 799.3/106.8 (group ends 906.1); CTA wrapper x906.1 w117.9; CTA x906.1 w122.9 (right edge **1029.0**).

**768 × 1024 / 390 × 844 (closed bar)**

| Element | 768: x, y, w, h | 390: x, y, w, h |
|---|---|---|
| logo `a` (border-right at its last px) | 0, 0, 140.1, 50 | 0, 0, 140.1, 50 |
| symbol svg | 12, 15, 18.1, 20 | 12, 15, 18.1, 20 |
| wordmark svg | 40.1, 17, 75, 16 | 40.1, 17, 75, 16 |
| link group (hidden) | 0×0 | 0×0 |
| CTA wrapper (`margin-left` auto = 455.0 / 77.0) | 595.1, 0, 122.9, 50 | 217.1, 0, 122.9, 50 |
| Try BIOS | 595.1, 0, 122.9, 50 | 217.1, 0, 122.9, 50 |
| hamburger wrapper + button | 718, 0, 50, 50 | 340, 0, 50, 50 |
| hamburger icon svg | 733, 15, 20, 20 | 355, 15, 20, 20 |

**Drawer open (m)**

| Element | 390×844 | 768×1024 | 390×500 |
|---|---|---|---|
| `#mobile-nav` | 0, 50, 390, 794 | 0, 50, 768, 974 | 0, 50, 390, 450 (scrollHeight 569) |
| inner `nav` (`min-h-full`, pad `36 24 28`) | 0, 50, 390, 794 | 0, 50, 768, 974 | 0, 50, 390, 568.8 |
| link list wrapper | 24, 86, 342, 394.5 | 24, 86, 720, 475.1 | — |
| link font-size / line-height (`clamp(1.875rem,8vw,2.75rem)` × `leading-[1.05]`) | 31.2px / 32.76px | 44px / 46.2px | 31.2px |
| link height (16 + lh + 16 + 1 border) | 65.75 | 79.19 | 65.75 |
| link tops (Software → Developers) | 86, 151.75, 217.5, 283.25, 349, 414.75 | 86, 165.19, 244.38, 323.56, 402.75, 481.94 | same as 390 |
| "/" glyph | x357.6 w8.4 h23.1 (right edge = 366 = vw−24) | right edge = 744 | — |
| bottom block (`mt-auto pt-10`) | 24, 705.7, 342, 110.3 (margin-top 225.2) | 24, 885.7, 720, 110.3 (margin-top 324.6) | 24, 480.5, 342, 110.3 (margin-top 0) |
| "Direct" label (11px, 14.3 lh, `mb-3`) | 24, 745.7, 342, 14.3 | 24, 925.7 | — |
| Contact pill (`h-11`, `w-full`) | 24, 772, 342, 44 | 24, 952, 720, 44 | 24, 546.8, 342, 44 |
| Bottom gap below pill | 28 (=pb-7) | 28 | 28 |

The clamp: 8vw hits the 30px floor below 375px and the 44px cap from 550px up, so at 390 it is 31.2px and at 768 it is 44px (verified).

### Anti-patterns to avoid

- **Do not switch to the hamburger at `lg:`/1024px.** The flip is `tablet:` (800px). 800–1023 shows the full link row.
- **Do not treat `phone:` as `max-width: 799px`.** In the source `phone:` = `min-width: 390px` (see Flags). The CTA's `phone:text-body` is what makes "Try BIOS" 14px at 390–1920.
- **Do not make the bar transparent→solid, blurred, shrinking, or hide-on-scroll-down.** It is a constant `#0a0a0a`, 50px, no `backdrop-filter`, at every scroll offset. No scroll-spy, no `aria-current`, no active-link style.
- **Do not add `whitespace-nowrap`, `shrink-0`, `truncate` or hidden-at-1024 rules to the links** to "clean up" the tight range; the classes produce the source's wrapped "Research Agent" (800–1095) and the CTA overflow (800–876, 1024–1028). Only the CTA is `shrink-0`.
- **Do not add `padding-top: 50px` (or `scroll-margin-top`) to compensate for the bar.** The hero starts at y=0 under the bar, and hash targets land at viewport y=0 (`scroll-margin-top: 0px`).
- **Do not give the row horizontal padding or a `max-width` below 800.** Insets come only from the logo link's `pl-*` and the CTA wrapper's `pr-*`; the 1440 cap applies only from `tablet:` up and only to the inner row, not the bar background.
- **Do not render the drawer while closed** (no hidden/`display:none`/`translate` off-canvas version) and do not give it a slide, scale, stagger or exit animation — it is mounted on open with one 0.4 s `ease-out` opacity fade and unmounted instantly. Mount it *inside* the `tablet:hidden` wrapper.
- **Do not size the drawer with `100vh`/`100dvh`/`h-screen`.** It is `fixed inset-x-0 top-[50px] bottom-0`; the inner `nav` is `min-h-full` flex-col with `mt-auto` on the bottom block; scrolling is `overflow-y-auto` on the drawer.
- **Do not put "Contact" in the drawer link list or "Try BIOS" in the drawer.** The list has 6 links; Contact is the outlined pill under a "Direct" label; "Try BIOS" stays in the top bar (drawer top is 50px below it).
- **Do not use a full-viewport backdrop/overlay element or click-outside handler**, and do not lock scroll on `<html>`. The lock is `body.style.overflow = "hidden"` (inline), released on any close path.
- **Do not use `filter`-based hover on the text links.** Links use a 0.15s background tint (`hover:bg-white/[0.07]`); only the CTA uses `filter: brightness(1.08)`. The logo has no hover state.
- **Do not add a hover style to the logo, or drop its right border**; and do not add a right border to Contact/the CTA (`divide-x` only on non-last children).
- **Do not hand-roll the hash scroll** (no `scrollTo` + offset math, no custom easing). Use `next/link` on the exact hrefs and keep `html { scroll-behavior: smooth }`.
- **Do not change the z-order**: bar `z-30`, hamburger `z-30`, drawer `z-20`.

### Flags for merge

1. **`@custom-variant phone` in `clone/src/app/globals.css` is wrong** (currently `@media (max-width: 799px)`; the comment there claims it was confirmed). In the source's compiled CSS every one of the 31 `.phone\:*` rules sits under `@media (min-width: 390px)`; the only `(max-width: 799px)` rules belong to `.ha-*` (Atlas page) selectors. Direct evidence in this unit: the CTA (`text-label-mono … phone:text-body`) computes to **14px at 1440 and 1024** (would be 11px if `phone:` were max-width-799) and to 11px only below 390. Fix = `--breakpoint-phone: 390px` in `@theme` (delete the `@custom-variant`), order phone < tablet < lg. This also affects the already-built `software/` and `how-it-works/` sections that use `phone:` — someone should re-check them.
2. **Breakpoint correction vs `docs/RECON.md` §Key Behaviors #1 and the unit brief:** hamburger threshold is 800px (`tablet:`), not ~1024px; 768 is inside the hamburger regime (below 800), not above `tablet:`. Drawer colour is `#050608` (`bg-bios-ink`), not `#0a0a0a`/pure black.
3. **Missing utilities in the clone that this unit needs** (custom rules in the source CSS, not core Tailwind): `text-body` (`font-size:.875rem; line-height:var(--tw-leading,1.65)`), `text-label-mono` (`font-size:.6875rem; line-height:var(--tw-leading,1.3); letter-spacing:var(--tw-tracking,.14em)`), `animate-fade-in` (`animation: fade-in .4s ease-out 0s 1 normal both` + `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}`), and `font-display` (`var(--bios-font-display)` = twkEverett → use `font-heading` stand-in; drawer link glyph metrics will differ slightly from the source). None of these exist in `globals.css` today (grep found no `text-body`/`text-label-mono`). Typography/components agents should define them once, globally.
4. **Source quirks preserved by the classes (say "don't fix" to the builder unless the user asks):** CTA clipped by up to 77px at 800–876 and up to 5px at 1024–1028; "Research Agent" wraps to 2 lines 800–959 and 1024–1095; drawer not closed by resize (body scroll lock persists at desktop width) and not closed by clicking the logo.
5. **`/#hardware` anchor:** Hardware is intentionally skipped in the clone, so the nav's `/#hardware` (top bar and drawer) will not scroll anywhere unless a `#hardware` element exists. Recommend a stub anchor at the correct page position (source: `#hardware` top at page y 4424 @1440) or map it at build time.
6. **`/#how-it-works` vs label:** the "Research Agent" link goes to `#how-it-works` (not a `#research-agent` anchor). Section tops at 1440: `#software` 2151, `#hardware` 4424, `#how-it-works` 6011.
7. **Icons:** `svgs/0.svg` and `svgs/1.svg` path data is byte-identical to `clone/src/components/icons.tsx` `BiosMark` (`h-5 w-auto`) and `BiosWordmark` (`h-4 w-auto`) — reuse unchanged; the nav uses the static `BiosMark`, not `BiosMarkAnimated`. The hamburger/X icon is inline (`svgs/2.svg` + the 2-line X quoted above), not a lucide icon.
8. **Z-order tie:** one `z-30` `pointer-events-none` element in the legibility-curve section (page y≈996) ties with the bar; it comes later in DOM, so give the nav no higher/lower z than 30 and don't wrap that section in a new stacking context that changes the tie.
9. **Timing not exactly pinned:** the delay between clicking a drawer hash link and the smooth scroll starting is determined by Next's router (measured 0.3–1.2 s in headless runs; `pushState` and `scrollIntoView()` fire in the same tick); the clone gets the same behaviour from `next/link` — don't add a delay. Landing offsets can differ from the anchor by a few px when lazily-sized content above the target changes height (seen at 390 for `#how-it-works`).
10. **`[UNVERIFIED]`:** `prefers-reduced-motion` behavior of the drawer fade; hover/focus computed values for drawer links and the Contact pill (only class strings recorded here — typography/colors agents should take their computed values); exact per-pixel focus-ring appearance of the hamburger.

---

# Typography

### Typography — Nav

> Unit: `#hero > nav` (`<nav aria-label="Primary" class="fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]">`), fixed 50px bar at every viewport.
> Sources: `docs/qa/sections/nav/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `svgs/`, plus isolated Playwright runs of my own (scripts in scratchpad `nav-typography/`, all asserted `window.innerWidth`): compiled-CSS rule dump, width sweeps, and an opened-drawer capture at 390 and 768 (the drawer is **not in the extraction dump** — it is mounted only while open, `#mobile-nav` absent from `dom.html`).
> The whole bar is **one text family (Red Hat Mono)**. The bar itself has no headings, no Geist text, no TWK Everett text. TWK Everett only appears in the mobile drawer.
> Drawer paths below use my own `drawer.*` notation (drawer root = `div#mobile-nav`), not `r0.*`.

#### Type Scale (exact computed values, 1440px)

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

#### Font Families

- **Red Hat Mono → `font-mono`** (`.font-mono{font-family:var(--bios-font-mono)}`, `--bios-font-mono` = `"Red Hat Mono","Red Hat Mono Fallback","SF Mono",ui-monospace,Menlo,monospace`): all 7 desktop links, the "Try BIOS" CTA, and in the drawer the "/" glyphs, the "Direct" eyebrow, and the "Contact" pill. Loaded as a variable font (`300 700`, latin subset `U+0-FF…`, `f83ae72729216bf9-s.p.85b4f8e7.woff2`); `document.fonts.check('400 14px "Red Hat Mono"')` and `('400 11px "Red Hat Mono"')` → `true`. Fallback: `"Red Hat Mono Fallback"` (= `local("Arial")` with `size-adjust:134.59%`, ascent 75.64% / descent 22.66%) → `"SF Mono"`, `ui-monospace`, `Menlo`, `monospace`. All copy is ASCII, so only the latin subset is ever needed.
- **twkEverett → `font-display` → project `font-heading` (Space Grotesk stand-in)**: only the six drawer link labels. Stack: `twkEverett, "twkEverett Fallback", Geist, ui-sans-serif, system-ui, sans-serif, Geist, "Geist Fallback", ui-sans-serif, system-ui, sans-serif` (`--font-display` / `--bios-font-display`). Only weight 400 is used (the source ships `twkEverett 400` loaded; 700 is declared but unused here). Because the stand-in has different advance widths, do not assert the source's measured label widths (e.g. "Research Agent" = 241.4px @390 / 340.4px @768); the labels are single-line at every drawer width so no wrap risk (verified 320→799, 1 line each).
- **Geist (`font-sans`)**: not used for any nav text. It is only the inherited body default and the 3rd/6th fallback in the Everett stack.
- `font-variant-numeric`, `font-feature-settings`, `font-variation-settings`: all `normal`. `font-variant-ligatures: normal`, `font-kerning: auto`, `font-optical-sizing: auto`, `text-rendering: auto`, `font-style: normal`, `font-stretch: 100%`. No `font-variation-settings` on the variable Red Hat Mono — weight is the plain 400 axis value.
- Global smoothing: `<html class="… h-full antialiased">` → `-webkit-font-smoothing: antialiased` applies to the bar (computed on links). The clone's root layout must carry `antialiased` too.

#### CSS Variables / tokens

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

#### Responsive Type Changes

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

#### Text Treatments

- `text-transform`: none on the whole bar. The **drawer** "Direct" and "Contact" use `uppercase` (DOM text is "Direct" / "Contact"; rendered "DIRECT" / "CONTACT"). The CTA "Try BIOS" is *not* uppercased (renders "Try BIOS").
- Letter-spacing: only the CTA (bar) and the two drawer micro-labels are tracked, all `0.14em` (1.96px at 14px, 1.54px at 11px). Bar links and drawer link labels are `normal`. Drawer labels have no negative tracking (unlike hero headings).
- No gradient text (`-webkit-text-fill-color` equals `color` everywhere), no `text-shadow` (`none`), no `text-decoration` (`none`; links are not underlined, not on hover/focus), no `text-wrap`/`balance` (`wrap`), no `max-width` in `ch`, no truncation / `text-overflow` (`clip`) / line-clamp, no blinking cursor, no tabular numerals, no italics, `text-indent 0`, `word-spacing 0`, `hyphens: manual`, `white-space: normal`.
- Wrapping: see Responsive table — "Research Agent" is allowed to wrap onto two lines at 800–959px and 1024–1095px (don't add `whitespace-nowrap`). Drawer labels have `break-words` (`overflow-wrap: break-word`) and `min-w-0` so they can wrap inside a 342px row at 390px if a label is ever too long; none is.
- Drawer hover (measured): link `hover:text-white/70` → `rgba(255,255,255,0.7)`, 0.15s `cubic-bezier(0.4,0,0.2,1)`; the "/" glyph nudges right by 4px (`group-hover:translate-x-1`, uses the CSS `translate` property; transition list includes `transform, translate, scale, rotate` at 0.15s); "Contact" pill on hover/focus-visible: bg `#fff`, border `#fff`, text `#000`.
- Focus: desktop links `focus-visible:bg-white/[0.07] focus-visible:outline-none` (no text change); drawer links `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]`; hamburger `focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]`.
- No animation on any text in the bar (`anims.json`: none running). The drawer root has `animate-fade-in` (opacity fade of the whole overlay, not per-text) — component/animation agents own duration.

#### Verbatim text inventory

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

### Flags for merge

1. **BLOCKING for the builder — `phone:` variant mismatch.** `clone/src/app/globals.css` (and `docs/qa/sections/README.md`) define `@custom-variant phone { @media (max-width: 799px) }`. The source's compiled sheet has **no** such rule: every `phone:` utility (31 rules) sits in `@media (min-width: 390px)`, `tablet:` (127) in `(min-width: 800px)`, `lg:` (49) in `(min-width: 64rem)`. RECON's "(max-width: 799px)" claim is wrong for class-prefixed utilities. Impact here: "Try BIOS" (`text-label-mono … phone:text-body`) would render 11px/14.3px at ≥800px in the clone instead of 14px/23.1px (button 105px instead of 123px wide), and the mobile widths would be right by luck. Fix: replace the custom variant with `--breakpoint-phone: 24.375rem;` (390px) in `@theme` and delete the `@custom-variant phone` block. Other already-built sections that use `phone:` should be re-audited against this.
2. **Missing utilities in the clone:** `text-body` and `text-label-mono` (and `text-body-lg`, `text-body-sm` for other units) are custom `@utility` rules and don't exist in `globals.css` — snippets above. Without them the verbatim class strings silently produce 16px/24px Geist-sized text.
3. **`font-display` has no clone mapping.** Drawer labels use `font-display`; the project only has `font-heading` (Space Grotesk stand-in). Either add `--font-display: var(--font-space-grotesk), …` or translate to `font-heading` in the drawer. Weight stays 400.
4. **Root must carry `antialiased`** (`<html class="… h-full antialiased">` in source) — bar text is grayscale-smoothed.
5. **Wrap/clipping quirks are source behaviour** and follow from the flex row + `lg:px-6` + no `whitespace-nowrap`: "Research Agent" wraps (800–959px, 1024–1095px); CTA is clipped at 800–876px and 1024–1028px. Layout agent should confirm; reproducing them requires identical link paddings and flex shrink (`min-w-0`/`shrink-0` as in the class strings) and the same mono glyph widths (they are — Red Hat Mono is the real face in the clone).
6. Breakpoint answer for the unit brief: the link bar / hamburger switch is `tablet:` (800px), **not** `lg:` (1024px); `lg:` only widens link padding and shifts logo left padding (`tablet:pl-8 lg:pl-4`). RECON's "below ~1024px" is inaccurate — the drawer trigger is `tablet:hidden`, so the drawer exists only at <800px.
7. Not verified (outside my dimension, noted for others): drawer open/close animation timing (`animate-fade-in`), scroll-lock, Escape/backdrop handling, focus trap — I only captured typography and hover states. No scroll-spy typography was checked.
8. Colors agent: drawer background is `#050608` (`bg-[#050608]`, distinct from the bar's `#0a0a0a`); micro-label opacities used by text are white/28 (slash), white/35 ("Direct"), white/70 (link hover).

---

# Colors

### Colors — Nav

Source: `docs/qa/sections/nav/` (`elements.1440.jsonl`, `dom.html`, `hover.json`, `svgs/0-2.svg`, `custom-css.css` = empty, `anims.json` = empty, screenshots at 1440/1024/768/390) plus my own isolated-Playwright runs against https://ai.bio.xyz/ for everything the static extract cannot show: the **open mobile drawer** (it is not in the DOM until opened, so the extract has no data for it), keyboard-focus states, mouse-down states, scroll invariance, `prefers-color-scheme: light` emulation, and **pixel sampling** of screenshots (PIL) to confirm composited colors. Scratch scripts/PNGs: `.../scratchpad/nav-colors/` (`probe1-7.mjs`, `drawer-*.png`, `h4-*.png`, `desk-*.png`).

Headline: the whole unit is **achromatic** — white, near-black, one off-white (`#edecec`) — with **zero gradients, zero blur, zero color animation beyond 0.15 s hover fades**. No `--bios-*` variable is read; every color is a Tailwind class or arbitrary value that ports over verbatim. `elements.<1024|768|390>.jsonl` only carry `color`/`opacity` (no backgrounds), but class strings are identical at all viewports and I re-measured backgrounds live at 390 and 768 — values below hold at every width.

#### Palette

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

#### Backgrounds

Bottom → top:

1. **Page/hero behind the bar** — irrelevant to the nav's own pixels: the bar is fully opaque, so nothing bleeds through. (The hero's dark-green mesh is visible only *below* the bar, y ≥ 50.)
2. **Nav bar**: `background-color: rgb(10, 10, 10)` (`bg-[#0a0a0a]`). `background-image: none`. No gradient, no noise, no blend mode. Constant at every viewport and every scroll offset (see below).
3. **Inset hairline** painted over the bar's bottom row: `box-shadow: rgba(255,255,255,0.1) 0px -1px 0px 0px inset` (computed value lists four transparent Tailwind ring/shadow layers first, then this one — the class alone reproduces it).
4. **Per-cell fills** (only on interaction): desktop link hover/focus `rgba(255,255,255,0.07)`. The fill is painted under the cell's own 1px right border (border-box clip), so the divider over a hovered cell composites to `rgb(50, 50, 50)` ✔ px. CTA: solid `#edecec`, always.
5. **Mobile drawer** (below 800px only, `tablet:hidden`; DOM is inserted on open and **removed** on close): `position: fixed; inset-x: 0; top: 50px; bottom: 0; z-index: 20`, solid `rgb(5, 6, 8)`. **Opaque — no scrim/backdrop layer, no blur, no gradient, no image.** Its top edge meets the bar's hairline row: at x=200, y=49 → `rgb(34,34,34)`, y=50 → `rgb(5,6,8)` ✔.

Bar (`#0a0a0a`) and drawer (`#050608`) are two *different* near-blacks and both are visible together while the drawer is open (see the seam in `drawer-390-open.png`). Keep them distinct.

#### Borders, Shadows, Effects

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

#### Interactive state colors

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

#### Canvas / SVG / Lottie colors

No `<canvas>`, no Lottie, no gradients, no `<filter>`, no `opacity` attributes in any nav SVG (grep of `svgs/0-2.svg`: only `fill="currentColor"` ×2, `fill="none"`, `stroke="currentColor"`, `stroke-width="1.5"`, `stroke-linecap="round"`).

| SVG | Colors | Notes |
|---|---|---|
| `svgs/0.svg` — BIOS mark, `viewBox="0 0 29 32"`, `h-5 w-auto` (18.125×20) | root `fill="currentColor"` → `rgb(255,255,255)` (from `text-white` on `r0.0.0.0`); 1 `<path>`, no own fill | **Static** (no `#bios-glance` gradient) — the clone's plain `BiosMark` matches; do **not** use `BiosMarkAnimated` |
| `svgs/1.svg` — BIOS wordmark, `viewBox="0 0 74.9841 16"`, `h-4 w-auto` (74.97×16) | root `fill="currentColor"` → `rgb(255,255,255)`; 4 paths, two with `fill-rule/clip-rule="evenodd"` | `BiosWordmark` matches |
| `svgs/2.svg` — hamburger, 20×20, three `<line>`s at y=6/10/14, x 3→17 | `fill="none"`, `stroke="currentColor"` → `rgb(255,255,255)`, `stroke-width 1.5`, `stroke-linecap round` | Open state swaps to X: `<line x1=5 y1=5 x2=15 y2=15>` + `<line x1=15 y1=5 x2=5 y2=15>`, same stroke (captured from the live DOM after click) |

I compared `d=` attributes of `clone/src/components/icons.tsx` `BiosMark` and `BiosWordmark` against `svgs/0.svg` and `svgs/1.svg` programmatically: **1/1 and 4/4 path strings identical**, `fill="currentColor"` and the `h-5`/`h-4 w-auto` classes identical. Both are color-equivalent; no changes needed. The hamburger/X icon is not in `icons.tsx` (inline it).

#### CSS Custom Properties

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

#### Dark/light, transparency, blur

- Permanently dark. `prefers-color-scheme: light` emulated (Playwright `emulateMedia`): nav fill `rgb(10,10,10)`, link color `rgb(255,255,255)`, CTA `rgb(237,236,236)`/`rgb(19,18,10)` — **all unchanged**. No `@media (prefers-color-scheme)` dependency anywhere in the unit. (`matchMedia('(prefers-color-scheme: light)')` does flip to true; nothing reads it.)
- `-webkit-tap-highlight-color: rgba(0, 0, 0, 0)` on links (default-transparent, no override).
- **Blur / backdrop-filter: none** — bar and drawer are both solid; the drawer has no backdrop element, so there is nothing to blur.
- Transparency is limited to alpha-white text/borders/fills listed under "Translucent colors" above.

#### Assets needed

None. No images, no `background-image`, no canvas data.

#### Class strings (verbatim, for the builder) with computed cross-check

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

### Flags for merge

1. **Clone lacks `color-scheme: dark`; source `:root` has it.** In the source this is what makes the UA focus ring `rgb(153,200,255)` (logo link, CTA, hamburger have *no* authored focus style — they rely on it) and dark native scrollbars. `clone/src/app/globals.css` sets neither `color-scheme` nor any `outline` override except `* { @apply outline-ring/50 }`, which will recolor the UA ring (`outline-color` becomes `bios-green` @ 50%) on those three controls. Fix in Phase 4: add `color-scheme: dark` to `:root`, and either drop `outline-ring/50` for the nav or accept the green ring as a known deviation. (Page-wide concern — Layout/merge owner should decide.)
2. **`animate-fade-in` / `@keyframes fade-in` do not exist in the clone** (`grep fade-in clone/src` → nothing; only `tw-animate-css` is imported, which does not define `animate-fade-in`). Needed for the drawer: `@keyframes fade-in {0%{opacity:0}100%{opacity:1}}` + `--animate-fade-in: fade-in 0.4s ease-out both` in `@theme`. The unit also references a `motion-safe:animate-fade-in` variant in the source stylesheet (same animation) but the drawer uses the un-prefixed class, i.e. it plays regardless of `prefers-reduced-motion`.
3. **Drawer font class is `font-display`** (not `font-heading`) in the source; it renders the TWK Everett stand-in, so map to `font-heading`. Typography agent owns this; I flag it because the drawer link class string above contains it verbatim.
4. **Non-obvious literals to add** (no exact token): `#0a0a0a` (bar fill + hamburger ring-offset) and `#13120a` (CTA text). Everything else maps to existing utilities: `bios-paper`, `bios-ink`, `text-white`, `text-black`, `white/NN` alphas.
5. **Bar `#0a0a0a` vs drawer `#050608` are distinct** and appear together when the drawer is open — do not unify them.
6. **Breakpoint (relevant to when drawer colors apply):** the desktop link group and hamburger flip at `tablet:` (min-width 800px), *not* `lg:` — links `hidden … tablet:flex`, hamburger wrapper `tablet:hidden`. 1024 shows links (with `Research Agent` wrapping to two lines in the extract screenshot); 768 shows hamburger. Layout agent should confirm the exact 799/800 flip; I did not sweep widths.
7. Measurement caveats: headless Chromium here runs the page (heavy canvases) at a low frame rate, so several *mid-transition* computed reads (`oklab(0 0 0 / 0)`, `brightness(1)` after 700 ms) were not trusted. Every state value above is either from `hover.json`, a class-derived computed end-state read after settling at 390/768, or a **pixel sample of a screenshot** (✔). The 0.15 s durations/easing are computed-style values, not frame-timed. The drawer's 0.4 s fade is the computed animation, sampled coarsely (opacity 0.26 → 1 between t≈0 and 286 ms).
8. Not verified by me (other dimensions): body scroll-lock (observed `body { overflow: hidden }` while open, `visible` after close), Escape closes (verified: drawer removed, `aria-expanded="false"`), focus moves to the first drawer link on open (observed `document.activeElement` = `<a href="/#software">`, and it does **not** match `:focus-visible` after a mouse-click open, so no ring shows until the user tabs), and link-click-to-close behavior.

---

# Spacing

### Spacing — Nav

> Unit `nav` (`#hero > nav`). Sources: `docs/qa/sections/nav/elements.{1440,1024,768,390}.jsonl`, `dom.html`, `hover.json`, `shot-*-r0.png`,
> plus my own isolated-Playwright measurements of the live site (width sweep 320→1600, drawer opened at 390/768/799/360, scroll states, CSS-rule dump).
> All px are computed values. Paths `r0.*` are from the extraction; **`drawer.*` paths are mine** (the drawer is not in the closed-state extraction — it mounts on click).
> Scratch data: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/nav-spacing/` (`sweep.json`, `drawer-{390,768,799,360}.{json,html,png}`).

#### Breakpoints that drive nav spacing (read first)

| Variant | Live compiled CSS (verified) | Effect on nav |
|---|---|---|
| `tablet:` | `@media (min-width: 800px)` | **The hamburger ↔ inline-links flip is at exactly 800px** (799 = hamburger, 800 = links; swept). NOT 1024 — `docs/RECON.md` ("below the ~1024px breakpoint") is wrong for the switch. |
| `lg:` | `@media (min-width: 1024px)` (stock) | Only tightens paddings (logo `pl` 32→16, link `px` 12→24, CTA-wrapper `pr` 32→16). Does not flip layout. |
| `phone:` | **`@media (min-width: 390px)`** — 31 rules compiled under it; **none** under `max-width` | Nav uses it once: `phone:text-body` on "Try BIOS". See Flags — this contradicts README + `clone/src/app/globals.css`. |

#### Section container

Bar: `fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` (r0). No padding, no margin. Height is **50px at every width and scroll offset** (re-verified at scrollY 0/200/2000/6000: `top:0`, `h:50`, bg `rgb(10,10,10)`, shadow unchanged — no scroll-triggered spacing/style change).
Inner wrapper (r0.0): `relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]` — **no padding of its own**; horizontal gutters are carried by the first/last children (below). Below 800 there is no max-width (`w-full` only). At ≥800 it is capped at 1440 and centred (at a 1600 viewport: wrapper x=80, w=1440, bar bg still spans the full 1600).

| | 1440 | 1024 | 768 | 390 | class producing it |
|---|---|---|---|---|---|
| Bar padding T/B | 0 | 0 | 0 | 0 | none |
| Bar height | 50 | 50 | 50 | 50 | `h-[50px]` |
| Left gutter (logo link `padding-left`) | **16** | **16** | **12** | **12** | `pl-3 tablet:pl-8 lg:pl-4` (800–1023 = 32) |
| Right gutter (CTA wrapper `padding-right`) | **16** | **16** | **0** | **0** | `tablet:pr-8 lg:pr-4` (base 0; 800–1023 = 32) |
| Inner wrapper max-width | 1440 (not binding; w=1440) | none binding (w=1024) | none | none | `tablet:max-w-[1440px]` |
| Inner wrapper width | 1440 | 1024 | 768 | 390 | `w-full` |

The **800–1023** profile (not among the four screenshot widths, but a real range): logo `pl` 32, links `px` 12, CTA-wrapper `pr` 32.

#### Component spacing

Horizontal padding is the whole story — every direct child is `h-full` (50px) and content is vertically centred by `items-center`; there is **no vertical padding anywhere in the bar**. Dividers are **1px `border-right`s produced by `divide-x divide-white/10`** (Tailwind v4: `border-inline-end-width:1px` on every child except the last; box-sizing is border-box so the 1px is *inside* the item's width). Colour rgba(255,255,255,0.1).

| Component (path) | padding | margin | gap | class string (verbatim) |
|---|---|---|---|---|
| Bar (r0) | 0 | 0 | — | `fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` |
| Inner wrapper (r0.0) | 0 | 0 (`mx-auto`) | none | `relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]` |
| Left cluster (r0.0.0) | 0 | 0 | none (dividers only) | `flex h-full items-center divide-x divide-white/10` |
| Logo link (r0.0.0.0) | 1440/1024: `0 24 0 16`; 768/390: `0 24 0 12` (800–1023: `0 24 0 32`) + 1px border-right | 0 | **10px** (`gap-2.5`) between mark and wordmark | `flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4` |
| → Mark svg (r0.0.0.0.0) | 0 | 0 | — | `h-5 w-auto` → 18.125×20 at (x=pad-left, y=15) |
| → Wordmark svg (r0.0.0.0.1) | 0 | 0 | — | `h-4 w-auto` → 74.969×16 at (x=pad-left+18.125+10, y=17) |
| Links wrapper (r0.0.0.1) | 0 | 0 | none (dividers) | `hidden h-full items-center divide-x divide-white/10 tablet:flex` (display:none <800) |
| Nav link ×7 (r0.0.0.1.0–.6) | `0 24` (≥1024) / `0 12` (800–1023); + 1px border-right on first 6 (not Contact) | 0 | — | `flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6` |
| CTA wrapper (r0.0.1) | `0 16 0 0` (≥1024) / `0 32 0 0` (800–1023) / `0` (<800) | `margin-left:auto` → 344.578 @1440, 0 @1024, 455.016 @768, 77.016 @390 | — | `ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4` |
| "Try BIOS" CTA (r0.0.1.0) | `0 20` at all widths | 0 | — | `flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body` |
| Hamburger wrapper (r0.0.2) | 0 | 0 | — | `tablet:hidden` (display:block <800; none ≥800) |
| Hamburger button (r0.0.2.0) | 0 | 0 | — | `relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]` |
| → Icon svg (r0.0.2.0.0) | 0 | 0 | — | attrs `width=20 height=20 viewBox="0 0 20 20"`, stroke 1.5, round caps. Open: 3 lines x 3→17 at y=6/10/14 (4px pitch). Close (aria-expanded=true): X from (5,5)-(15,15) and (15,5)-(5,15) |

**Drawer** (measured by clicking the button at 390×844 and 768×1024; identical at 799×900 and 360×640 except where noted). Rendered inside `div.tablet:hidden` (r0.0.2), `role="dialog" aria-modal="true" aria-label="Mobile navigation"`, id `mobile-nav`.

| Component (path) | padding | margin | gap | class string (verbatim) |
|---|---|---|---|---|
| Panel (`drawer`) | 0 | 0 | — | `fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]` → x=0,y=50,w=viewport,h=viewport−50 (794 @390×844; 974 @768×1024) |
| Drawer `<nav aria-label="Mobile">` (`drawer.0`) | **36 24 28 24** (T R B L) | 0 | none | `flex min-h-full flex-col px-6 pb-7 pt-9` |
| Link list (`drawer.0.0`) | 0 | 0 | none (rows carry own padding+border) | `flex flex-col` |
| Link row ×6 (`drawer.0.0.i`) | `16 0` (T/B), + `border-b` 1px white/10 | 0 | — | `group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]` |
| → Row inner (`…i.0`) | 0 | 0 | **16px** (`gap-4`) label ↔ "/" | `flex min-w-0 items-center justify-between` + `gap-4` |
| → Label span | 0 | 0 | — | `min-w-0 break-words` |
| → "/" glyph span | 0 | 0 | — | `font-mono text-body text-white/28 transition-transform group-hover:translate-x-1` (8.41×23.09, right edge at panel-right−24; hover shifts **4px** right) |
| Bottom block (`drawer.0.1`) | `40 0 0 0` | `margin-top:auto` → 225.203 @390×844, 324.578 @768×1024, 28.703 @360×640, 200.578 @799×900 (derived) | — | `mt-auto pt-10` |
| "Direct" label `p` | 0 | `0 0 12` | — | `mb-3 font-mono text-label-mono uppercase text-white/35` (11px / lh 14.3px, box h 14.3) |
| "Contact" pill (`a`) | `0 20` + 1px border | 0 | — | `inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none` → 44px tall, full content width (342 @390, 720 @768) |

Drawer rows are the 6 links Software, Hardware, Research Agent, Blog, Atlas, Developers (**no Contact row** — Contact is only the bottom pill).

#### Vertical rhythm

**Closed bar (1440, and same at every width).** It is one 50px row — no stacked blocks:
1. Bar `y 0 → 50`, with the 1px hairline occupying `y 49 → 50` (inset box-shadow — paints over content, takes no layout space).
2. Every child is `h-full` = 50px, so the dividers and the CTA's `#edecec` fill run the full `y 0 → 50`.
3. Centred content (from `items-center`, not margins): mark `y 15 → 35` (15px above/below), wordmark `y 17 → 33` (17px above/below), single-line link/CTA text line-box `y 13.45 → 36.55` (line-height 23.1px at `text-body` 14px/1.65), hamburger icon `y 15 → 35`.
4. Two-line "Research Agent" (only when squeezed; see Flags): line-boxes 2 × 23.1 = 46.2px, so `y 1.9 → 48.1` inside the 50px item — it still fits, bar height never changes.
5. Page: the bar **overlays** the page; `#hero` has `padding-top:0` and starts at page y=0 — there is **no spacer** under the fixed bar. Downstream sticky offsets use nav height + 24 (`top-[74px]`, see how-it-works spec).
6. Anchor jumps: `html` has `scroll-behavior:smooth`, `scroll-padding-top:auto`, and target sections have `scroll-margin-top:0px`. Measured: clicking `/#software` from the top ends with `#software` `getBoundingClientRect().top = 0` — the section's first 50px sit *under* the bar (no compensation). [Hardware / Research Agent landed mid-smooth-scroll at my 1.8s sample; they have the same 0px margin CSS, final offset UNVERIFIED but expected 0.]

**Drawer (390×844; y in viewport px).**
1. Bar `0 → 50` (stays visible above the drawer; bar z-30 vs drawer z-20).
2. Drawer panel top `50`; `pt-9` (36) → first row top `86`.
3. Six rows, each 65.75 tall (`py-4` 16 + line-height 32.76 + `py-4` 16 + 1px border): tops 86, 151.75, 217.5, 283.25, 349, 414.75; list ends `480.5`.
4. Flexible gap (`mt-auto` on the bottom block): **225.2px** (derived: 794 − 36 − 394.5 − 40 − 14.3 − 12 − 44 − 28). Collapses to 0 when the viewport is too short; panel then scrolls (`overflow-y-auto` + `min-h-full`).
5. Bottom block top `705.7`; `pt-10` (40) → "Direct" label `745.7 → 760`; `mb-3` (12) → Contact pill `772 → 816` (h 44); `pb-7` (28) → panel bottom `844`.
At 768×1024: row height 79.19 (font 44px → lh 46.2), tops 86, 165.19, 244.38, 323.56, 402.75, 481.94; list ends 561.13; auto gap 324.578; label 925.7; pill 952 → 996; pb 28 → 1024.

#### Spacing scale detected

Ascending, with Tailwind step (`--spacing: .25rem` = 4px, confirmed live):
`1px (border / divide-x / border-b)`, `2px (ring-2 / ring-offset-2 — box-shadow, no layout)`, `4px (translate-x-1 hover shift; hamburger line pitch)`, `10px (2.5)`, `12px (3)`, `16px (4)`, `20px (5)`, `24px (6)`, `28px (7)`, `32px (8)`, `36px (9)`, `40px (10)`, `44px (11)`, `50px (arbitrary)`.
Non-scale / derived: `18.125px` (mark width), `74.969px` (wordmark width), link widths, CTA width `122.891px`, `margin-left:auto` values, drawer row heights `65.75/79.19`, `mt-auto` values. All fixed values are 4px-multiples except `10px`, `28px`, `36px` (still on the 0.25rem scale: 2.5, 7, 9).

#### Responsive spacing changes

| Element | 1440 | 1024 | 768 | 390 | causing variant |
|---|---|---|---|---|---|
| Nav links + wrapper (r0.0.0.1) | `display:flex`, links `px 24` | flex, `px 24` | `display:none` | `display:none` | `hidden … tablet:flex`; `lg:px-6` (12 in 800–1023) |
| Hamburger wrapper (r0.0.2) | none | none | block 50×50 | block 50×50 | `tablet:hidden` |
| Logo link `padding-left` | 16 | 16 | 12 | 12 | `pl-3 tablet:pl-8 lg:pl-4` |
| Logo link width (incl. 1px border) | 144.094 | 144.094 | 140.094 | 140.094 | same |
| CTA wrapper `padding-right` | 16 | 16 | 0 | 0 | `tablet:pr-8 lg:pr-4` |
| CTA wrapper margin-left (auto) | 344.578 | 0 (no free space) | 455.016 | 77.016 | `ml-auto` (derived) |
| CTA link x-range | 1301.11–1424 | 906.13–**1029.02** (5.02px past viewport) | 595.11–718 | 217.11–340 | derived |
| CTA link padding | 0 20 | 0 20 | 0 20 | 0 20 | `px-5` (constant) |
| CTA link width | 122.891 | 122.891 | 122.891 | 122.891 (105.13 if viewport <390) | `phone:text-body` font-size (14px ≥390, 11px <390) |
| Inner wrapper max-width | 1440 | 1440 | none | none | `tablet:max-w-[1440px]` |
| Drawer link font/row height | — | — | 44px → row 79.19 | 31.2px → row 65.75 | `text-[clamp(1.875rem,8vw,2.75rem)]` (30px ≤375, `8vw` between, 44px ≥550) |
| Drawer padding, rows, pill | — | — | 36/24/28/24; py-4; h-44 | same | none (constant) |

**Squeeze behaviour between the fixed points (important — not in the four screenshots).** The links wrapper and CTA wrapper are flex items that can shrink (`min-w-0` on the CTA wrapper, but the CTA link itself is `shrink-0`), so when the bar runs out of width the links compress to their min-content and "Research Agent" wraps:

| viewport | logo | links wrapper w | "Research Agent" | CTA link x-range | note |
|---|---|---|---|---|---|
| 800 | 160.09 | 594.03 | 92.2 wide, **2 lines** | 754.13–877.02 | **CTA clipped: 77px off the right edge** |
| 850 | 160.09 | 594.03 | 2 lines | 754.13–877.02 | clipped 27px |
| 878–959 | 160.09 | 594.03 at 878–~900, growing to ~644 by 959 | 2 lines | 754.13–877.02 at 878–~900, then right gap grows to 32 (e.g. 927.06 @959) | fully on-screen, right gap <32 until ~909 |
| 960–1023 | 160.09 | 644.44 | 142.61, 1 line | right edge = viewport−32 | comfortable |
| 1024 | 144.09 | 762.03 | 116.2, **2 lines** | 906.13–1029.02 | **CTA overshoots right edge by 5.02px** (until 1029) |
| 1030–1095 | 144.09 | 762→812 | 2 lines | right gap grows from 0 (1030) to ~16 (1095) | fits, but `pr-4` not fully honoured until 1096 |
| ≥1096 | 144.09 | 812.44 | 166.61, 1 line | right edge = viewport−16 | steady state; free space → `ml-auto` |

#### Sizes that behave like spacing

- **Fixed:** bar height `h-[50px]`; hamburger `h-[50px] w-[50px]` (this 50×50 box is the whole hit target — no `inset-[-Npx]` overhang); drawer `top-[50px]`; icon svgs `h-5`(20)/`h-4`(16); CTA/links `h-full` (=50); Contact pill `h-11` (44).
- **Derived from viewBox (don't hardcode widths):** mark `h-5 w-auto` (viewBox 29×32 → 18.125), wordmark `h-4 w-auto` (viewBox 74.9841×16 → 74.969 rendered).
- **Derived from text (don't hardcode):** each link width = `text-chars × 8.4px` (Red Hat Mono 14px, advance 0.6em) + 48 + 1px border (e.g. Software 8ch → 67.2+48+1 = 116.203; Contact, last child, has no border → 106.812). CTA width = `8 × (8.4 + 1.96 letter-spacing) + 40` = 122.891. Mono metrics must match (same font as source, `font-mono` = Red Hat Mono ✓).
- **Derived by flex:** `ml-auto` free-space margin, drawer bottom-block `mt-auto`, drawer panel height (`top-[50px] bottom-0`), row heights (`py-4` + `leading-[1.05]` × clamped font-size + 1px).
- **Line-heights that feed heights:** `text-body` = 14px / 1.65 (23.1px); `text-label-mono` = 11px / 1.3 (14.3px) / `.14em`. `animate-fade-in` = `0.4s ease-out 0s 1 normal both` (opacity fade; drawer only).
- **Focus rings** (`ring-2` + `ring-offset-2`, offset colour `#0a0a0a` on the bar, `#050608` in the drawer): box-shadow only, no layout impact.
- **Not spacing but affects it:** hover `bg-white/[0.07]` on links and `brightness-[1.08]` on CTA (150ms) never change geometry (`hover.json`).

#### Tailwind mapping

| Exact px | Class | Used for |
|---|---|---|
| 1 | `border`, `border-b`, `divide-x` | dividers (nav), drawer row rule, Contact pill border |
| 2 / 2 | `ring-2` / `ring-offset-2` | focus rings |
| 4 | `group-hover:translate-x-1` | "/" hover shift |
| 10 | `gap-2.5` | logo mark ↔ wordmark |
| 12 | `pl-3` / `px-3` / `mb-3` | logo pl (<800); link px (800–1023); "Direct" label margin |
| 16 | `lg:pl-4` / `lg:pr-4` / `py-4` / `gap-4` / `h-4` | logo pl (≥1024); CTA-wrapper pr (≥1024); drawer row T/B; drawer label↔slash gap; wordmark height |
| 20 | `px-5` / `h-5` | CTA & Contact pill horizontal padding; mark height |
| 24 | `pr-6` / `lg:px-6` / `px-6` | logo right pad; link px (≥1024); drawer side padding |
| 28 | `pb-7` | drawer bottom padding |
| 32 | `tablet:pl-8` / `tablet:pr-8` | logo pl and CTA-wrapper pr in 800–1023 |
| 36 | `pt-9` | drawer top padding |
| 40 | `pt-10` | drawer bottom-block top padding |
| 44 | `h-11` | Contact pill height |
| 50 | `h-[50px]`, `w-[50px]`, `top-[50px]` | bar, hamburger, drawer offset |
| 1440 | `tablet:max-w-[1440px]` | inner wrapper cap |
| auto | `mx-auto`, `ml-auto`, `mt-auto` | centring wrapper; push CTA right; push drawer footer down |
| clamp | `text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05]` | drawer link size (drives row height) |
| shadow | `shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]` | bar bottom hairline |

Class strings for every element are in the Component spacing tables above and port verbatim, **provided** the two flags below are handled first.

### Flags for merge

1. **BLOCKING — `phone:` variant is wrong in the clone.** Live compiled CSS: `phone:` = `@media (min-width: 390px)` (all 31 `.phone\:*` rules sit under it; `tablet:` = `(min-width: 800px)`). `docs/qa/sections/README.md` and `clone/src/app/globals.css` (`@custom-variant phone { @media (max-width: 799px) }`) say max-width 799. Proof inside this unit: at 1440 "Try BIOS" computes `14px/23.1px/1.96px` (= `text-body` via `phone:text-body`), which is impossible if `phone:` were ≤799 only; at 389px it flips to `11px/14.3px/1.54px` (CTA 105.13 wide vs 122.89). With the clone's current variant the CTA would be 11px at 1440/1024 and sit at the wrong x. Fix: `--breakpoint-phone: 24.375rem;` in `@theme` (Tailwind v4 orders min-width variants by size, so cascade = source), delete the max-width `@custom-variant`, then re-check already-built sections that use `phone:` (`how-it-works/index.tsx`, `step-item.tsx`, `software/Software.tsx`) — their <390 behaviour changes (they currently apply `phone:` at ≤799 including <390). This is a project-wide token; whoever merges should own it.
2. **Nav collapse is at 800, not ~1024** (contradicts `docs/RECON.md` line ~58). Verified 799 → hamburger, 800 → inline links. `lg:` only tightens paddings.
3. **Source layout quirks a verbatim port will reproduce (don't "fix" without a decision):** (a) 800–877px the "Try BIOS" CTA is pushed partly off-screen (77px clipped at 800); (b) 1024–1029px it overshoots the right edge by up to 5.02px; (c) "Research Agent" wraps to two lines at 800–959px and 1024–1095px. These fall out of `min-w-0` wrapper + `shrink-0` CTA + default flex-shrink on links. Requires same font metrics (Red Hat Mono, 14px, 0.6em advance) and `text-body`/`text-label-mono` line-heights.
4. **Utilities missing in the clone:** `text-body`, `text-label-mono`, `font-display` are not defined in `clone/src/app/globals.css` (grep empty). Live definitions: `.text-body{font-size:.875rem;line-height:var(--tw-leading,1.65)}`, `.text-label-mono{font-size:.6875rem;line-height:var(--tw-leading,1.3);letter-spacing:var(--tw-tracking,.14em)}`, `.animate-fade-in{animation:.4s ease-out 0s 1 normal both running fade-in}` (keyframes body not extracted — Components/animation owner to capture). `font-display` in the drawer links should map to `font-heading` (TWK Everett stand-in); its metrics differ from the real face, so drawer label widths (not row heights, which come from `leading-[1.05]`) may differ slightly.
5. **Drawer is not in the static extraction.** I measured it live and did not save screenshots into `docs/qa/sections/nav/` (avoid write races with sibling agents); mine are at `…/scratchpad/nav-spacing/drawer-{390,768,799,360}.png`. Live-only facts other dimensions may need: drawer mounts on click inside `div.tablet:hidden`; button flips to `aria-label="Close menu"`, `aria-expanded="true"`, icon → X; `body` computed overflow is `hidden` while open; drawer disappears at ≥800 because its parent is `tablet:hidden`.
6. UNVERIFIED: final scroll offset for `/#hardware` and `/#how-it-works` clicks (sampled mid-smooth-scroll); `#software` verified at 0. Hardware section is intentionally skipped in the clone but the nav still links `/#hardware` — hrefs verbatim: `/`, `/#software`, `/#hardware`, `/#how-it-works`, `/blog`, `/agent-harness-atlas`, `/developers`, `/contact`, CTA `https://chat.bio.xyz/`.

---

# Components, Content & Behavior

### Components — Nav

> Unit: `nav` — root `#hero > nav` (`aria-label="Primary"`), a `position:fixed` 50px bar plus a conditionally-mounted mobile drawer. Geometry / type / colour / spacing live in the sibling fragments (`layout|typography|colors|spacing.md`); this file is *what the pieces are, what they do, and the exact DOM/ARIA/behaviour*.
>
> Sources: `dom.html`, `elements.{1440,1024,768,390}.jsonl`, `hover.json`, `anims.json` (empty), `svgs/0-2.svg`, screenshots, the live compiled stylesheet (fetched with Playwright, saved in scratchpad `nav-components/site.css`), and my own isolated Playwright runs (scripts in `scratchpad/nav-components/`). **Important:** the mobile drawer (`#mobile-nav`) is **not in `dom.html`** — it is only mounted while open. Its DOM below was captured live at 390 and 768 (byte-identical at both widths). Open-state captures: `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png`.
> Load on the test machine was very high, so millisecond *traces* were unreliable; every timing quoted below comes from `document.getAnimations()` / computed `transition` / compiled CSS (authoritative), not from frame sampling.

---

#### Component inventory

| Component | Type | Suggested implementation | Props / data needed | Client component? |
|---|---|---|---|---|
| **Nav** (the bar) | Fixed landmark `<nav aria-label="Primary">`, `z-30`, 50px tall, solid `#0a0a0a`, inset bottom hairline | Plain element; server component | none (imports `NAV_LINKS`) | No |
| **NavLogo** | `<a href="/" aria-label="BIOS home">` containing two inline SVGs | Plain `<a>`/`next/link` + existing `BiosMark` + `BiosWordmark` from `clone/src/components/icons.tsx` (path data verified identical, see Assets) | none | No |
| **NavLink** ×7 (desktop) | Text link, hover = 7% white bg | Plain `next/link`, data array | `links: {label, href}[]` (7 items incl. Contact) | No |
| **NavCta** ("Try BIOS") | Solid `#edecec` rectangle link, hover = `brightness(1.08)` | Plain `<a>` (external, same tab, no `target`/`rel`). **Not** shadcn `Button` (no radius, no ring) | `label`, `href` | No |
| **MobileMenu** | `div.tablet:hidden` wrapper = hamburger `<button>` + conditionally-mounted drawer | Custom, hand-rolled (see shadcn/Radix section) | `links` (6 rows), `contact` (`{label, href}`) | **Yes** — the only client island |
| **MobileMenuButton** | 50×50 icon toggle, `aria-expanded`/`aria-controls`, icon swaps menu ⇄ X | Plain `<button>` inside `MobileMenu` | `open`, `onClick` | (inside MobileMenu) |
| **MobileDrawer** | `role="dialog" aria-modal="true"` full-height opaque panel, `animate-fade-in` | Plain `<div>` inside `MobileMenu`, rendered only when `open` | `links`, `contact`, `onNavigate` | (inside MobileMenu) |
| **DrawerLink** ×6 | Big display-font row with `/` glyph | Plain `next/link` row, data array | `label`, `href` | (inside MobileMenu) |
| **DrawerContactPill** | Full-width outline pill "Contact" under a "Direct" eyebrow | Plain `next/link` (not shadcn `Button`) | `href`, `label` | (inside MobileMenu) |
| `useMobileMenu` hook | open state, Escape, Tab-trap, body scroll lock, focus handling | Custom hook | `open`, refs | yes |

Repeated items are ONE component each: desktop links (7 rows from one array) and drawer links (6 rows from the **same array minus "Contact"** — Contact is rendered separately as the pill).

---

#### shadcn / Radix detection

- **None.** `dom.html` and the live open-state DOM contain no `data-radix-*`, `data-state`, `data-slot`, `cmdk-*`, `vaul-*`, no portal (`#mobile-nav` is inserted *inside* `nav > div > div.tablet:hidden`, right after the button), no overlay/backdrop element, no `aria-hidden`/`inert` applied to siblings (MutationObserver during open logged only: button `aria-label`/`aria-expanded` + icon `<line>` swap, `#mobile-nav` insertion, `body[style]`).
- The drawer is a hand-rolled `role="dialog"` with `aria-modal="true"` and `aria-label="Mobile navigation"`. **Do not use shadcn `Sheet`/Radix `Dialog`/vaul** — they would change measurable behaviour: they portal to `<body>`, add an overlay, set `aria-hidden` on siblings, run `react-remove-scroll` (adds padding / uses a wrapper rather than `body{overflow:hidden}`), animate on close via `data-state`, and return focus by their own rules. The source: mounts inside the nav, no overlay, page stays interactive above it (bar), instant unmount, `body.style.overflow='hidden'`, focus trap limited to the drawer's 7 links.
- `clone/src/components/ui/button.tsx` (shadcn `Button`) must **not** be used for "Try BIOS" or the Contact pill — their classes/hover/focus are bespoke and shadcn's base classes (`rounded-lg`, `border`, `focus-visible:ring-3`, `active:translate-y-px`) would leak in.

---

#### DOM structure (verbatim)

**Closed state — `dom.html` (extractor `data-wc-path` attrs stripped; svg bodies in `svgs/0-2.svg`):**

```html
<nav aria-label="Primary" class="fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]">
  <div class="relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]">
    <div class="flex h-full items-center divide-x divide-white/10">
      <a aria-label="BIOS home" class="flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4" href="/">
        <svg viewBox="0 0 29 32" class="h-5 w-auto" fill="currentColor" role="img" aria-label="BIOS symbol" xmlns="http://www.w3.org/2000/svg">…svgs/0.svg…</svg>
        <svg viewBox="0 0 74.9841 16" class="h-4 w-auto" fill="currentColor" role="img" aria-label="BIOS" xmlns="http://www.w3.org/2000/svg">…svgs/1.svg…</svg>
      </a>
      <div class="hidden h-full items-center divide-x divide-white/10 tablet:flex">
        <a class="flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6" href="/#software">Software</a>
        <a class="(same class string)" href="/#hardware">Hardware</a>
        <a class="(same class string)" href="/#how-it-works">Research Agent</a>
        <a class="(same class string)" href="/blog">Blog</a>
        <a class="(same class string)" href="/agent-harness-atlas">Atlas</a>
        <a href="/developers" class="(same class string)">Developers</a>
        <a class="(same class string)" href="/contact">Contact</a>
      </div>
    </div>
    <div class="ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4">
      <a href="https://chat.bio.xyz/" class="flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body">Try BIOS</a>
    </div>
    <div class="tablet:hidden">
      <button type="button" aria-label="Open menu" aria-expanded="false" aria-controls="mobile-nav" class="relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">…svgs/2.svg…</svg>
      </button>
    </div>
  </div>
</nav>
```
The 7 desktop link class strings are identical (`(same class string)` = the Software one above). Links carry **no** `target`, `rel`, `title`, `aria-current` (checked on `/`, `/blog`, `/agent-harness-atlas`, `/contact`; also absent on the CTA, whose href is external and opens in the **same tab**).

**Open state — live capture at 390 and 768 (identical). The wrapper `div.tablet:hidden` gains a second child after the `<button>`:**

```html
<button type="button" aria-label="Close menu" aria-expanded="true" aria-controls="mobile-nav" class="(same button class string)">
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
    <line x1="5" y1="5" x2="15" y2="15"></line><line x1="15" y1="5" x2="5" y2="15"></line>
  </svg>
</button>
<div id="mobile-nav" role="dialog" aria-modal="true" aria-label="Mobile navigation" class="fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]">
  <nav aria-label="Mobile" class="flex min-h-full flex-col px-6 pb-7 pt-9">
    <div class="flex flex-col">
      <a class="group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]" href="/#software"><span class="flex min-w-0 items-center justify-between gap-4"><span class="min-w-0 break-words">Software</span><span aria-hidden="true" class="font-mono text-body text-white/28 transition-transform group-hover:translate-x-1">/</span></span></a>
      … same anchor/spans for: /#hardware "Hardware", /#how-it-works "Research Agent", /blog "Blog", /agent-harness-atlas "Atlas", /developers "Developers" …
    </div>
    <div class="mt-auto pt-10">
      <p class="mb-3 font-mono text-label-mono uppercase text-white/35">Direct</p>
      <a class="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none" href="/contact">Contact</a>
    </div>
  </nav>
</div>
```
(The 6 drawer anchors share one class string; only `href` + label differ. In the source markup the "Developers" anchor lists `href` before `class` — irrelevant.)

**Hrefs (verbatim) and their mechanism:**

| Link | `href` | What a click does (verified live unless noted) | Clone href at build |
|---|---|---|---|
| Logo | `/` | Next `<Link>` to `/`; when the URL currently has a hash (e.g. `/#software`) it route-transitions and smooth-scrolls to `scrollY 0`; when already at `/` it does **nothing** (Next: same URL → no scroll) | `/` |
| Software | `/#software` | Next `<Link>` hash nav on the same page → smooth scroll (see below) → `#software` top lands at viewport y=0 (scrollY 2151 @1440) | `/#software` |
| Hardware | `/#hardware` | same; `#hardware` top at scrollY 4424 @1440 | `/#hardware` — **dead in clone** (Hardware section intentionally not built; flag) |
| Research Agent | `/#how-it-works` | same; `#how-it-works` top at scrollY 6011 @1440 | `/#how-it-works` |
| Blog | `/blog` | Next client route transition (marker survived → no document reload; title becomes "Blog · BIOS") | `https://ai.bio.xyz/blog` |
| Atlas | `/agent-harness-atlas` | in-app route (same `<Link>` pattern; **not click-tested**, `[UNVERIFIED]`) | `https://ai.bio.xyz/agent-harness-atlas` |
| Developers | `/developers` | in-app route (not click-tested, `[UNVERIFIED]`; note `/developers` renders **no `<nav>` at all** — different chrome) | `https://ai.bio.xyz/developers` |
| Contact | `/contact` | Next client route transition (verified, desktop + drawer) | `https://ai.bio.xyz/contact` |
| Try BIOS | `https://chat.bio.xyz/` | ordinary full navigation, **same tab** (no `target`, no `rel`) | unchanged |
| Drawer rows / Contact pill | identical hrefs to the desktop links | same, plus the drawer closes (below) | as above |

Landing position of hash links: the section top sits flush at viewport y=0 — i.e. the section's first 50px is under the fixed bar. **No `scroll-margin-top`/`scroll-padding-top`** is set (computed `0px` / `auto` on `#software`, `#hardware`, `#how-it-works` and `html`). Arriving from another route (`/blog` → Software) I measured the top at ~86px after 6s, most likely due to late layout shift on the home page `[UNVERIFIED]`.

Smooth scrolling is the browser's native `html{scroll-behavior:smooth}` (compiled source: inside `@media (prefers-reduced-motion:no-preference)`). Observed 8000→2151 took ≈1.25s with a decelerating curve. Clicking a hash link when the URL already equals that hash (even when scrolled away) does **not** scroll (Next same-URL rule) — free with `next/link`, don't add a custom handler.

**Focusable / tab order**
- Desktop (≥800): logo → Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → Try BIOS → page content (hamburger is `display:none`, skipped). Measured: 9 stops.
- Mobile (<800), closed: logo → Try BIOS → hamburger → page content (drawer link elements don't exist).
- Mobile, open: focus is trapped in the drawer: Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → *wraps* to Software; Shift+Tab from Software → Contact. The logo, Try BIOS and hamburger are **not** in the cycle (they stay mouse-clickable).
- No `tabindex` anywhere; no skip-link (first Tab stop on load = logo link).
- Landmarks: outer `nav[aria-label=Primary]`, inner (drawer) `nav[aria-label=Mobile]` (nav-in-nav) inside `dialog[aria-label="Mobile navigation"]`. The `/` glyph spans are `aria-hidden="true"`; both logo SVGs are `role="img"` with `aria-label` ("BIOS symbol" / "BIOS") inside a link that itself has `aria-label="BIOS home"` (the link label wins for AT); hamburger SVG is `aria-hidden`.
- `aria-controls="mobile-nav"` points at an id that **does not exist while closed** (drawer unmounted). `<button>` computed `cursor: default` (Tailwind preflight) — do not add `cursor-pointer`; links are `cursor: pointer`.

**Layout facts that matter to component boundaries** (from elements dumps; see `layout.md` for full numbers): nav 50px at all widths; inner container `max-w-[1440px]` + `mx-auto` only ≥800 (verified at 1600/1920/2560: container x = 80/240/560, width 1440, nav bg + hairline span full viewport width); logo link 144.1px wide at ≥1024 (`lg:pl-4`), 160.1px at 800–1023 (`tablet:pl-8`), 140.1px <800 (`pl-3`); mark 18.125×20 and wordmark 74.97×16 at every width.

---

#### Interaction states — measured, not assumed

Timing facts common to all states (`document.getAnimations()` while hovering): every hover/focus colour change is a **`CSSTransition`, duration 150ms, delay 0, easing `cubic-bezier(0.4, 0, 0.2, 1)`** (Tailwind default; `transition-colors` = colour, background-color, border-color, outline-color, text-decoration-color, fill, stroke, --tw-gradient-*; `transition-[filter]` = filter only; `transition-transform` = transform, translate, scale, rotate). Hover variants compile to `@media (hover:hover)` (Tailwind v4 default), so they don't fire on touch.

**Scroll-driven state: none.** Bar style (`position:fixed; z-index:30; height 50px; background rgb(10,10,10); box-shadow` = only `rgba(255,255,255,0.1) 0 -1px 0 0 inset`; opacity 1; `backdrop-filter:none`) was identical at `scrollY` 0 / 200 / 2000 / 6000 / 9000. **No scroll-spy / active-link state:** after scrolling to each of `#software`, `#hardware`, `#pipeline`, `#how-it-works`, `#blog`, `#faq`, every link's computed bg/colour/className length was identical to `scrollY 0`; no `aria-current` or `data-active` ever appears. Do not build one.

##### Desktop (≥800px)

| Element | State | Trigger | Change | Timing |
|---|---|---|---|---|
| Logo link (`r0.0.0.0`) | rest / hover | — / pointer | **no visual change** (`hover.json`: "NO visible computed-style change"; no `hover:` classes) | — |
| Logo link | focus-visible | Tab | browser-default focus ring (`outline: auto 1px`, Chromium) — the class string has no focus style | instant |
| Text link ×7 (`r0.0.0.1.*`) | rest | — | `background-color: rgba(0,0,0,0)`, `color: rgb(255,255,255)`, `filter:none` | — |
| Text link | hover | pointer | `background-color` → `rgba(255,255,255,0.07)` (computed `oklab(0.999994 0.0000455678 0.0000200868 / 0.07)`); **text colour unchanged** (white) | 150ms, `cubic-bezier(0.4,0,0.2,1)`; hover-out reverses with the same timing |
| Text link | focus-visible | Tab | same 7% white bg; `outline-style: none` (**no ring** — bg tint is the only focus indicator) | 150ms |
| Text link | active / visited | — | none | — |
| CTA `Try BIOS` (`r0.0.1.0`) | rest | — | `background rgb(237,236,236)` (#edecec), `color rgb(19,18,10)` (#13120a), `filter:none` | — |
| CTA | hover | pointer | `filter: none → brightness(1.08)` (≈ white; text colour unchanged) | 150ms, same easing, `transition-[filter]` |
| CTA | focus-visible | Tab | browser-default focus ring (`outline: auto 1px`); **no** brightness change | instant |
| CTA | click | — | external navigation to `https://chat.bio.xyz/`, same tab | — |

Hover language note: the nav's link hover is a **background** swap (7% white), not the "filter only" language RECON claims site-wide — only the CTA uses `filter`.

##### Mobile / tablet (<800px) — hamburger + drawer

**Hamburger button** (`r0.0.2.0`, 50×50, at x=340 @390 / x=718 @768, rightmost element):

| State | Trigger | DOM / style |
|---|---|---|
| closed | default | `aria-label="Open menu"`, `aria-expanded="false"`, icon = 3 horizontal lines (`(3,6)-(17,6)`, `(3,10)-(17,10)`, `(3,14)-(17,14)`), colour white, no bg, `cursor: default` |
| open | click / Enter / Space | `aria-label="Close menu"`, `aria-expanded="true"`, icon = X (`(5,5)-(15,15)`, `(15,5)-(5,15)`). Icon swap is a React re-render (same tick as the aria change) — **no rotate/morph transition** |
| hover | pointer | no change (no hover classes) |
| focus-visible | keyboard | `focus-visible:ring-2 ring-white ring-offset-2 ring-offset-[#0a0a0a]` → computed `box-shadow: rgba(0,0,0,0) 0 0 0 0, rgba(0,0,0,0) 0 0 0 0, rgb(10,10,10) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` (2px `#0a0a0a` gap + 2px white ring), instant |

**Opening** (mouse click, Enter or Space on the button — all identical), all in one commit at t=0:
1. `div#mobile-nav` is **inserted** as the button's next sibling inside `div.tablet:hidden`.
2. `document.body.style.overflow = "hidden"` (`<body style="overflow: hidden;">`; `html` untouched; no scrollbar-gap compensation).
3. Button label/expanded/icon flip.
4. Focus moves to the **first drawer link ("Software")**. `:focus-visible` matches (ring shows) only when opened by keyboard; after a mouse open it is focused but ring-less.
5. Drawer plays `animate-fade-in`: **CSSAnimation `fade-in`, 400ms, `ease-out`, delay 0, fill `both`, `opacity 0 → 1`** — the *only* thing that animates (no transform/slide, bar untouched). It is the un-gated `animate-fade-in` (not `motion-safe:`), so it **still plays with `prefers-reduced-motion: reduce`** (verified: animation present, 400ms). Drawer `y=50`, `height = viewport − 50` (794 @844, 974 @1024), `x=0`, `width=100vw`, opaque `rgb(5,6,8)` (#050608) — the page behind is not visible.

**Closing:**

| Path | Result |
|---|---|
| Click hamburger (now "Close menu") | drawer unmounts immediately; `body[style]` becomes empty (`style=""`); focus stays on the button (no ring after mouse) |
| **Escape** key | closes from *any* focus location (verified with focus on a drawer link, on the hamburger, and with nothing focused → document-level `keydown`); **focus returns to the hamburger** (`:focus-visible` ring visible since keyboard) |
| Click any drawer row or the Contact pill (or Enter on a focused row) | drawer closes and the navigation proceeds (route transition for `/blog`, `/contact`; smooth hash scroll for `#software`, etc.); focus is on the hamburger button afterwards (on route changes the page re-renders and focus goes to `<body>`) |
| Click the logo while open | navigates to `/` but **the drawer stays open** and the body lock stays (verified) — the logo has no close handler |
| Click blank drawer area / "backdrop" | **nothing** (no backdrop element; verified click at (200,600) @390 leaves it open) |
| Click `Try BIOS` (visible above the drawer) | external navigation; drawer not involved |
| Resize ≥800 while open | drawer + button are hidden by the `tablet:hidden` ancestor, but **state stays open**: `body{overflow:hidden}` persists → **page cannot scroll at desktop width** (verified at 900 & 1000: wheel leaves `scrollY 0`), and shrinking back to 390 shows the drawer still open. Source bug; no resize/matchMedia listener exists |

**Exit animation: none** — after Escape the element is gone within one frame (sampled: present at t=11ms, gone at 235ms; no opacity fade-out).

**Focus trap** (measured with 12 Tabs + 3 Shift+Tabs): Software → Hardware → Research Agent → Blog → Atlas → Developers → Contact → Software …; Shift+Tab from Software → Contact. No `inert`/`aria-hidden` on the rest of the page; the page behind is simply covered and scroll-locked.

**Drawer scroll:** panel is `overflow-y-auto`; inner `nav` is `min-h-full flex flex-col`, and the Contact block is `mt-auto pt-10`, so on tall viewports "Direct"+Contact sit pinned to the bottom (`y=745.7` label, pill `y=772 h=44` @390×844; `y=925.7`/`952` @768×1024), and on short ones they flow after the list and the panel scrolls (390×500: `scrollHeight 569 > clientHeight 450`, pill at y≈547 → scrolls into view). Wheel over the drawer never scrolls the page behind (page locked).

**Drawer link rows:**

| Element | State | Change | Timing |
|---|---|---|---|
| Row `a` (6×) | rest | `color rgb(255,255,255)`; `/` glyph `rgba(255,255,255,0.28)`, `translate: none`; `border-bottom: 1px solid rgba(255,255,255,0.10)`; row box `padding 16px 0`; label `font-display` `clamp(1.875rem,8vw,2.75rem)`, `leading-[1.05]` → 31.2px/32.76px @390, 44px/46.2px @768 (row heights 65.75 @390, 79.2 @768) | — |
| Row | hover | text `color → rgba(255,255,255,0.7)` (`hover:text-white/70`); the `/` glyph `translate: 0 → 4px` (`group-hover:translate-x-1`); border unchanged | 150ms `cubic-bezier(0.4,0,0.2,1)` each |
| Row | focus-visible | `outline-none` + `ring-2 ring-white ring-offset-2 ring-offset-[#050608]` → `box-shadow …, rgb(5,6,8) 0 0 0 2px, rgb(255,255,255) 0 0 0 4px` | instant (ring) |
| Contact pill | rest | `h-11` (44px), `w-full` (342 @390, 720 @768), `rounded-full`, `border 1px rgba(255,255,255,0.2)`, transparent bg, `color #fff`, `font-mono text-label-mono uppercase` (11px, `letter-spacing 1.54px`) | — |
| Contact pill | hover **and** focus-visible | bg → `rgb(255,255,255)`, border → `rgb(255,255,255)`, text → `rgb(0,0,0)`; focus has `outline-none`, **no ring** | 150ms same easing (bg, 4 border sides, colour) |

##### Breakpoint answer (verified by a 1440→320 sweep, 42 widths incl. 799/800/1023/1024/389/390)

The bar/hamburger switch is **`tablet:` = min-width 800px** (flips exactly between 799 and 800) — *not* `lg:`. `lg:` (1024px) only changes paddings: link `px-3→px-6`, logo `tablet:pl-8→lg:pl-4`, CTA wrapper `tablet:pr-8→lg:pr-4`. The drawer therefore exists only **<800px**.

| Viewport | Bar |
|---|---|
| ≤799 | links hidden, hamburger visible (50×50), CTA visible and right-aligned next to it; logo `pl-3`. CTA font 14px ≥390px, **11px <390px** (`phone:` = `min-width:390px`, see flags) |
| 800–1023 | 7 links inline (`px-3`), hamburger hidden, logo `pl-8`; "Research Agent" wraps to 2 lines below ≈960px; CTA is pushed past the right edge (clipped) at ≈800–876px (e.g. right edge 877 @800–896) |
| ≥1024 | links `px-6`, logo `pl-4`; "Research Agent" wraps ≈1024–1095px; at 1024 the CTA right edge is 1029 (5px clipped); from ≈1120 everything fits (1440: CTA 1301.1→1424) |
| >1440 | content stays 1440 wide, centred; bar bg/hairline stay full width |

These wrap/clip artefacts are **source behaviour** that falls out of the verbatim classes (`flex` row, no `whitespace-nowrap`, CTA `shrink-0`, wrapper `min-w-0`). Reproduce, don't fix. Screenshots for reference: `shot-1024-r0.png` shows the wrap.

---

#### Animation / canvas / Lottie / SVG-motion analysis

There is **no canvas, Lottie, SVG-SMIL/CSS motion or rAF/JS animation in this unit** (`anims.json`: no running animations, no `@keyframes` used at load; the logo mark is the *static* `BiosMark`, not `BiosMarkAnimated`). The only motion:

1. **Drawer fade-in** — `animation: .4s ease-out both fade-in` with `@keyframes fade-in{0%{opacity:0}to{opacity:1}}` (compiled: `.animate-fade-in{animation:.4s ease-out both fade-in}`). CSS-only, plays on mount, no exit animation, not reduced-motion-gated. Reproduce in Tailwind v4 with `@theme { --animate-fade-in: fade-in .4s ease-out both; @keyframes fade-in { 0% {opacity:0} 100% {opacity:1} } }` (the clone has no such token yet — see flags).
2. **Hover/focus colour transitions** — 150ms `cubic-bezier(0.4,0,0.2,1)` (above).
3. **Hash-link smooth scroll** — native `scroll-behavior:smooth` on `html` (`prefers-reduced-motion: no-preference` only).

Pseudocode for the client island (no source JS is reproduced; behaviour measured above):

```
MobileMenu({ links, contact }):
  open = useState(false)
  btnRef, panelRef
  close = () => setOpen(false)                       // link onClick, Escape, button toggle
  useEffect(() => {
    if (!open) return
    document.body.style.overflow = "hidden"
    panelRef.querySelector("a")?.focus()             // first link, always
    onKey(e):
      if e.key == "Escape": close(); btnRef.current?.focus()
      if e.key == "Tab":                               // trap among the 7 drawer <a>
         items = panelRef.querySelectorAll("a"); first=items[0]; last=items.at(-1)
         if e.shiftKey && document.activeElement == first: e.preventDefault(); last.focus()
         else if !e.shiftKey && document.activeElement == last: e.preventDefault(); first.focus()
    document.addEventListener("keydown", onKey)      // document-level, works with any focus
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey);
                   /* focus returns to btnRef on every close */ }
  }, [open])
  render: <div className="tablet:hidden"> <button aria-expanded aria-controls="mobile-nav" …/>  {open && <div id="mobile-nav" role="dialog" …>…</div>} </div>
```
Not present in source (intentionally omitted from the pseudocode): body scroll-position preservation, inert siblings, matchMedia auto-close, exit transition. Optional deviation: add `matchMedia("(min-width: 800px)")` listener that calls `close()` — fixes the stuck scroll-lock without any visible change in normal use (record it as a deliberate deviation if adopted).

---

#### Content (verbatim)

DOM order, desktop closed state (`content.txt` is the closed bar only): `Software` · `Hardware` · `Research Agent` · `Blog` · `Atlas` · `Developers` · `Contact` · `Try BIOS`. (The logo has no text — only SVGs with the labels below.)

Accessible names / hidden strings:
- `<nav aria-label="Primary">`
- Logo link: `aria-label="BIOS home"`; SVG 0: `role="img" aria-label="BIOS symbol"`; SVG 1: `role="img" aria-label="BIOS"`
- Hamburger: `aria-label="Open menu"` (closed) / `aria-label="Close menu"` (open); `aria-controls="mobile-nav"`; `aria-expanded="false|true"`
- Drawer (open only): `role="dialog" aria-modal="true" aria-label="Mobile navigation"`; inner `<nav aria-label="Mobile">`
- Drawer text in DOM order: `Software` `/` · `Hardware` `/` · `Research Agent` `/` · `Blog` `/` · `Atlas` `/` · `Developers` `/` (each `/` is an `aria-hidden` glyph span) · `Direct` (`<p>`, rendered uppercase via `uppercase` → "DIRECT") · `Contact` (rendered uppercase → "CONTACT"). **No "Contact" row in the list — only the pill.**
- No `alt`, `title`, tooltip or `aria-current` text anywhere in the unit.
- Hrefs / `target` / `rel`: see the table above (none of the links has `target` or `rel`).

---

#### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `svgs/0.svg` (BIOS mark, `viewBox 0 0 29 32`, 1 path) | logo, left | Covered by `BiosMark` in `clone/src/components/icons.tsx` — **path `d` string verified byte-identical**; default classes `h-5 w-auto`, `role="img" aria-label="BIOS symbol"`, `fill="currentColor"` also match. Use as-is; do **not** use `BiosMarkAnimated` (that's a different, animated variant) | 18.125×20 at (16,15) @≥1024; (12,15) @<800 | n/a (inline svg) |
| `svgs/1.svg` (BIOS wordmark, `viewBox 0 0 74.9841 16`, 4 paths) | logo, right | Covered by `BiosWordmark` — all 4 path strings verified identical, `fillRule/clipRule` are the camel-cased equivalents; defaults `h-4 w-auto`, `aria-label="BIOS"` match | 74.97×16 at (44.1,17) @≥1024; (40.1,17) @<800 | n/a |
| `svgs/2.svg` (hamburger, 20×20 stroke icon) | hamburger closed | **NEEDED — author inline** (not covered by `icons.tsx`; **not** Lucide `Menu` — Lucide is 24×24 with lines at y=6/12/18, this is 20×20 with lines at y=6/10/14, stroke 1.5, round caps). Source: `<line x1="3" y1="6" x2="17" y2="6"/><line x1="3" y1="10" x2="17" y2="10"/><line x1="3" y1="14" x2="17" y2="14"/>` on `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">` | 20×20 at (733,15) @768; (355,15) @390 | n/a |
| Close "X" icon (not in `svgs/` — only exists when open) | hamburger open | **NEEDED — author inline**, same `<svg>` attributes as above with `<line x1="5" y1="5" x2="15" y2="15"/><line x1="15" y1="5" x2="5" y2="15"/>` | 20×20 | n/a |
| Screenshots | reference | `docs/qa/sections/nav/drawer-390.png`, `drawer-768.png` (open state, saved) | 390×844, 768×1024 | — |

No raster images, fonts, or `clone/public/` assets are needed. Fonts used: Red Hat Mono (`font-mono`, links/CTA/glyph/eyebrow/pill) and `font-display` (drawer row labels → clone `font-heading` stand-in).

---

#### Suggested file/component breakdown

```
clone/src/components/nav/
  nav-links.ts     // export const NAV_LINKS = [{label:"Software",href:"/#software"}, … "Contact" (7, verbatim hrefs)]
                   // export const DRAWER_LINKS = NAV_LINKS.slice(0, 6)   // Contact is the pill
                   // export const CTA = { label:"Try BIOS", href:"https://chat.bio.xyz/" }
  Nav.tsx          // SERVER component: <nav> bar, logo (BiosMark+BiosWordmark), 7 desktop links, CTA, <MobileMenu/>
  MobileMenu.tsx   // "use client": div.tablet:hidden + button + {open && drawer}; owns state, effects, focus trap
  (optional) MobileDrawer.tsx  // presentational; rendered by MobileMenu
```
- **Client boundary:** exactly `MobileMenu` (the `<div className="tablet:hidden">` island). Everything else — bar, logo, 7 links, CTA — is static and stays a server component. Pass `DRAWER_LINKS`/contact as props or import the const inside the client file.
- Place `<Nav/>` as the first child of the page/layout shell (source: inside `div#hero.relative`, which is not a stacking context, so `z-30` competes in the root context — keep `z-30` on the nav itself and the drawer's `z-20` inside it).
- Use `next/link` for in-page/route hrefs (source uses Next Link: hash scroll + client transitions); plain `<a>` for `https://…` hrefs.
- Add the drawer's `onClick={close}` to every drawer link **and** the Contact pill (the source closes on click; if the clone's `Nav` sits in a layout that persists across routes, this is what resets the state — in the source each page renders its own `<nav>`, so route changes remount it).

---

### Flags for merge

1. **BLOCKING (confirmed independently; same as `typography.md`/`spacing.md`):** the source's `phone:` variant is `@media (min-width:390px)` (every `.phone\:*` rule in the compiled sheet sits in it; measured CTA 11px at 384 → 14px at 390 and 14px at 1440), but `clone/src/app/globals.css` and `docs/qa/sections/README.md` define it as `max-width: 799px`. With the clone's version "Try BIOS" (`text-label-mono … phone:text-body`) renders 11px at ≥800. Fix once, project-wide: `--breakpoint-phone: 24.375rem` in `@theme`, delete the `@custom-variant phone` block, then re-audit `phone:` usages in `how-it-works/` and `software/`.
2. **Clone is missing utilities this unit needs:** `text-body` (14px/1.65), `text-label-mono` (11px/1.3/0.14em), `font-display` (map to `font-heading`), and `animate-fade-in` + `@keyframes fade-in` (`0%{opacity:0}to{opacity:1}`, `.4s ease-out both`). `grep` of `globals.css` finds none of them (`tw-animate-css` does not define `animate-fade-in` `[UNVERIFIED]` — check before assuming). Also `text-white/28` (an off-scale opacity) works natively in Tailwind v4.
3. **`#hardware` anchor is dead in the clone** (Hardware section intentionally skipped): the "Hardware" links (desktop + drawer) will do nothing on the built page. Keep the verbatim `/#hardware` href, or the merger may choose `https://ai.bio.xyz/#hardware`.
4. **Source bugs/quirks to reproduce (or knowingly deviate):** (a) resizing ≥800 with the drawer open leaves `body{overflow:hidden}` stuck — recommended deviation: close on `matchMedia("(min-width:800px)")`; (b) logo click while open doesn't close the drawer; (c) at 800–876px and 1024–1028px the CTA is clipped by the viewport and "Research Agent" wraps at 800–~960 / 1024–~1095 — pure class-string consequences, do not "fix"; (d) drawer fade-in ignores `prefers-reduced-motion`; (e) no exit animation, no backdrop.
5. **Scroll behaviour:** clone `globals.css` sets `html{scroll-behavior:smooth}` unconditionally; the source wraps it in `@media (prefers-reduced-motion:no-preference)`. Minor deviation to align.
6. **README/`RECON.md` corrections:** "drawer below ~1024px" is wrong — it is **<800px** (`tablet:`). "Hover is uniformly a `filter` transition" is wrong for the nav text links (7% white **background** tint; only the CTA uses `filter: brightness(1.08)`). "Contact pill CTA at the bottom of the drawer" is right, but Contact is **not** also a list row in the drawer. "Try BIOS stays visible in the top bar" is right at every width.
7. **Not verified:** click behaviour of `Atlas` and `Developers` (assumed identical `<Link>` route transitions); `/developers` renders no `<nav>` at all (different chrome) — irrelevant for the home-page clone; landing offset of `/blog → /#software` (~86px measured after 6s, likely late layout shift); millisecond-level hover/fade traces (machine too loaded for frame sampling — durations/easings are from `getAnimations()` and compiled CSS); iOS/touch-specific behaviour (no `touch-action`, no `dvh` — drawer uses `top-[50px] bottom-0` insets).
8. **Cross-dimension notes:** drawer bg is `#050608` (bar is `#0a0a0a`); drawer link labels are `font-display` (twkEverett → `font-heading` stand-in, so their measured widths will differ); `<html>` needs `antialiased`; nav is `fixed` so it reserves no space — the hero handles its own top offset (Layout agent).

---

## Screenshot Reference
`docs/qa/sections/nav/shot-1440-r0.png` (+ `-1024-`, `-768-`, `-390-`; multi-root units add `-r1`, `-r2`) — the ground truth for how the finished section must look at each viewport.
