# Reconnaissance — BIOS (ai.bio.xyz)

## Tech Stack
- **Framework**: Next.js, App Router. Confirmed via `?_rsc=` React Server Component prefetch
  requests on nav clicks, `/_next/image`, and `/_next/static/chunks` paths. The naive
  `window.__NEXT_DATA__` probe in `extract.py` reports `false` for this site — that check
  doesn't apply to App Router, so the generated manifest under-reports the framework. Treat
  that specific field as unreliable going forward.
- **CSS**: Tailwind utility classes on top of a large custom design-token layer — 239 CSS
  custom properties detected, `--bios-*` prefix (ink `#050608`, paper `#edecec`, green, blue,
  purple, amber accents). See `docs/qa/styles.json` for the full token dump.
- **Animation**: No named JS animation library — GSAP, Framer Motion, Lenis, AOS, and Swiper
  are all absent from `extract.py`'s signature check. However:
  - **Lottie is actually present** (`__lottie_element_44/58/69` ids found in the live DOM) —
    this library isn't in `extract.py`'s `ANIMATION_SIGNATURES` list at all, a real gap worth
    patching in the skill script. Almost certainly drives the ambient hero background graphic.
  - One hand-rolled canvas/SVG particle-flow chart (autoplay + click-isolate) in the Software
    section — custom code, not a library.
  - Scroll easing is native CSS `scroll-behavior: smooth` on `<html>`. No JS scroll hijacking.
- **Font delivery**: Geist, Red Hat Mono, twkEverett. No Google Fonts/Typekit/Adobe `<link>`
  tags detected, so these are self-hosted — almost certainly via `next/font` (Geist ships with
  Next.js tooling for exactly this). **twkEverett is a commercial foundry font** (The Working
  Group) — it will need to be licensed or swapped for a fallback in the clone, it isn't
  available on Google Fonts.

## Page Structure

Verified by reading `[id]` offsets directly from the live DOM and confirming which heading is
actually in-viewport at each offset (see method notes below) — not guessed from the manifest.

| # | Section | id | Range (px, @1440w) | Notes |
|---|---------|----|--------------------:|-------|
| 1 | Hero | `#hero` | 0–1973 | Headline, ambient Lottie background, "Featured News" carousel, "Biology's legibility curve" interactive timeline (1665–2026, clickable year markers) |
| 2 | Software | `#software` | 1973–3478 (1505) | Engine picker + 6-filter breakdown + particle funnel chart. **High complexity.** |
| 3 | More useful tools | *(un-id'd)* | 3478–4322 (844) | "More useful tools for scientists" — a terminal-style CLI demo (`$ bios design --target GLP1R --n 100` → 100 designs / 3 engines / 6 filters / ~35 min / $8 compute) plus a 4-item tool row: Retrieve (Bioinformatic Databases), Segment (Segment Anything), Track (Track Video), Analyze (Target Analysis). Ends with an outbound link "Open Science Index →" to `index.bio.xyz`. Genuinely has no `id` — not a gap, just an anonymous section between two named ones. |
| 4 | Hardware | `#hardware` | 4322–5149 (827) | "Hardware: An autonomous lab that builds and tests" — "a synthesis box mixes the top-ranked peptide vials and a dexterous robotic arm assays them on live cells, feeding every result back into the model." Two click-toggle buttons — **Synthesis box** / **Robotic arm** — each backed by its own ~495×247 illustrative SVG (matches the `rack-clip`/`bench-clip`/`middle-flask-clip` clip-path ids found in the global id scan) and its own description panel (e.g. Synthesis box → "MIX — A 3d-printer box that mixes peptide vials."). Same toggle-to-isolate shape as the Software engine picker, just 2 options instead of 3 — **click behavior assumed analogous, not separately tested.** |
| 5 | Pipeline | `#pipeline` | 5149–5869 (720) | Short connective section: "From prompt to vial, one pipeline." |
| 6 | How-it-works (Research Agent) | `#how-it-works` | 5869–7369 (1500) | Sticky-pinned copy "A literature agent that does the reading" while 5 step labels scroll past beneath it: Plan → Search → Analyze → Synthesize → Discover. |
| 7 | Blog | `#blog` | 7369–8373 (1004) | "Research notes and logs." + 2 post cards. |
| 8 | FAQ | `#faq` | 8373–9213 (840) | "Frequently asked questions", 6-item accordion, collapsed by default. |
| 9 | Footer / final CTA | *(un-id'd)* | ~9213–~10030 | Two stacked CTAs: (a) "Build with the BIOS API" — developer pitch + "Read the skill" link to `/developers`; (b) "Bring medicines to patients faster" — final CTA with a large (~720×720) pentagon/curve SVG (`cta-penta-*` ids, same motif as the hero background) **and a `<canvas class="cc-pixel-grid">` decorative animated background** (~992×688, previously undetected — a mouse-reactive or ambient pixel-grid effect, distinct from the Lottie/SVG work elsewhere). Repeats the "Try BIOS" CTA a third time. |

Total page height ≈ 10,030px at a 1440px viewport (cross-checked against both the static
full-page screenshot dimensions and live `document.body.scrollHeight`).

**Method note**: earlier in this recon I mis-attributed the Software funnel chart to the
`how-it-works` section, based on a scroll sweep done before `scroll-behavior: smooth` was
accounted for (rapid scripted `scrollTo` calls were racing the animation, landing at
unintended positions). The table above comes from a second pass — jump directly to each
section's confirmed `id` offset and read which `<h1>/<h2>/<h3>` is actually in the viewport —
and is internally consistent (every offset shows exactly the expected headline). Trust this
table over anything implied earlier in the session.

## Key Behaviors

1. **Nav** — `position: fixed`, always solid `#0a0a0a`. No scroll-triggered transparent→solid
   transition (a common pattern elsewhere, but not used here — don't build it). Collapses to a
   full-screen opaque black drawer below the ~1024px breakpoint; the drawer keeps the "Try
   BIOS" CTA visible in the top bar and adds a "Contact" pill CTA at the bottom of the list.
2. **Software funnel chart** — hybrid autoplay + click-to-isolate. Auto-cycles through engine
   lanes on a timer when idle; clicking an "Isolate X" legend button pauses autoplay,
   highlights that lane, dims the others, and updates a synced description panel below the
   chart. A particle-flow animation (dots moving generate → filter → shortlist) runs
   continuously regardless of isolate state.
3. **How-it-works sticky panel** — copy text stays pinned near the top of the viewport across
   ~1500px of scroll while step labels advance beneath it. The source uses a custom
   `tablet:` breakpoint prefix — sticky only applies ≥tablet width; on mobile it must stack
   normally (not pinned).
4. **FAQ accordion** — click toggles `aria-expanded` and animates via the CSS
   `grid-template-rows: 0fr ↔ 1fr` transition trick, not `max-height` and not JS-measured
   height. Collapsed by default. Replicate with this exact technique — it avoids animation
   jank on variable-length content that a `max-height` approach doesn't.
5. **Hover states** — uniformly a CSS `filter` transition (0.15s). Not color/background swaps,
   not scale/transform. Simple to replicate exactly.
6. **Client-side routing** — Blog/Atlas/Developers/Contact nav links are Next.js App Router
   transitions (`?_rsc=` server-component fetches), confirmed via network inspection: no full
   HTML document reload, just JS chunks + RSC payloads.
7. **Hardware toggle** — "Synthesis box" / "Robotic arm" buttons swap a large illustrative SVG
   and a description panel, mirroring the Software engine picker's isolate-on-click pattern at
   a smaller scale (2 options, no visible autoplay observed — but not explicitly tested idle).
8. **Footer canvas** — `<canvas class="cc-pixel-grid">` behind the final CTA is a decorative
   animated background distinct from everything else on the page (not Lottie, not the
   Software chart's particle system). Interactivity (mouse-reactive vs. pure ambient loop) not
   yet confirmed.

## Complexity Assessment
- Confirmed top-level sections: 9, fully inspected — no remaining gaps
- Sections with complex/custom behavior: 5 (Software funnel chart, Hardware synthesis/arm
  toggle, How-it-works sticky scrollytelling, FAQ accordion, footer pixel-grid canvas)
- Animation libraries: none named (no GSAP/Framer/Lenis/AOS/Swiper) + Lottie (confirmed
  present, undetected by the skill's current signature list) + one hand-rolled particle chart
  + one canvas pixel-grid background effect
- Estimated build time: 12–18 hours (revised up from 10–16 now that Hardware's toggle and the
  footer canvas are confirmed as custom interactive/animated work, not static content). The
  Software funnel chart and the sticky-scroll research-agent panel remain the biggest time
  sinks; everything else is standard Tailwind layout work.

## Interaction Model Decisions
⚠️ MUST decide before building:
- [ ] **Funnel chart rendering**: SVG or Canvas? → Recommend **SVG** (easier hit-testing for
  click-isolate on individual lanes/dots) but confirm against the real DOM before committing —
  not yet checked whether the source itself uses `<svg>` or `<canvas>`.
- [ ] **Funnel chart autoplay**: timer-driven or scroll-progress-driven? → Observed as
  timer-driven (kept cycling with zero scroll input in a 3-second idle test) — build as a
  `setInterval`/state-machine loop that pauses on user click, not a scroll listener.
- [ ] **How-it-works sticky panel**: native `position: sticky` (matches source exactly —
  `tablet:sticky tablet:top-[74px]`), no JS scroll library required.
- [ ] **FAQ accordion**: CSS grid-template-rows trick (see Key Behaviors #4), not
  `max-height`/JS measurement.
- [ ] **Hardware toggle** (Synthesis box / Robotic arm): build with the same isolate-on-click
  pattern as the Software engine picker — structurally identical, just 2 options instead of 3.
  Confirm autoplay-when-idle also applies here (Software's chart auto-cycles; Hardware's
  toggle was not separately tested for autoplay) before assuming parity.
- [ ] **Footer pixel-grid canvas** (`cc-pixel-grid`): confirm whether it's mouse-reactive or a
  pure ambient loop before Phase 3 — changes whether it needs pointer-event wiring.
- [ ] **Lottie usage**: confirm exactly which visual(s) are Lottie-driven (hero background is
  the strong suspect) before Phase 2 foundation setup, since it changes the dependency list
  (`lottie-web` / `@lottiefiles/react-lottie-player`, not a CSS-only background).

## Status
All three previously-open regions (Software↔Hardware gap, Hardware section detail, footer)
are now inspected and folded into the Page Structure table above — none were empty padding;
all three turned out to be real, previously-missed content. Two new small open items came out
of that pass (Hardware's autoplay parity, the footer canvas's interactivity) — both are cheap
to check but don't block starting Phase 2 (Foundation). Ready to proceed.

---

## Corrections (2026-09-29, from the per-section extraction + Phase 3 dimension agents)

This recon was written from a partial pass. Verified against the live DOM and the site's compiled CSS,
the following statements above are **wrong** — trust the merged specs in `docs/specs/*.spec.md` and the data in
`docs/qa/sections/` over this file:

- **Page structure.** `<main>` has 13 children (`docs/qa/sections/README.md`), not 9. Missing from the table: a
  **"vision" section** ("The vision: from a design on screen to a vial in your hand.", y≈1303–2151, 3 Lottie
  animations) and the legibility-curve is its own section (y≈802–1303). The hero region is 3 blocks, not one.
  The footer region is 3 roots (API CTA, final CTA, `<footer>`).
- **Pipeline** is not a "short connective section": it is a 9-stage flow with an animated canvas that draws the dashed
  "ITERATIVE LOOP" border, a mobile `<ul>` variant below 800px, and a terminal line.
- **Lottie is NOT in the hero.** Lottie is used only by the vision section. The hero is a WebGL Paper-Shaders
  `MeshGradient` (`@paper-design/shaders-react`) + a Canvas-2D rain effect + a SMIL-animated SVG; both take their colors
  from `/hero-matrix-field.png`.
- **Breakpoints.** `phone:` is `@media (min-width: 390px)` (not `max-width: 799px`) and `tablet:` is `min-width: 800px`
  — both mobile-first step-ups. The `max-width:799px` query in the site CSS belongs only to its unrelated `.ha-*` Atlas
  styles. The nav flips to the hamburger at **800px** (`tablet:`), not ~1024px. 768px is *below* `tablet:`.
- **Footer canvas** (`cc-pixel-grid`) is purely ambient (not pointer-reactive). The pentagon SVG's palette follows the
  OS `prefers-color-scheme` (via JS), not `data-theme`; the extraction shots are the light-preference variant.
- **Hardware** toggle autoplay/behavior was never verified (Hardware is intentionally not built in this pass).
- **Hero height** is viewport-dependent: `12px + clamp(540px, 100svh − 110px, 1080px)`; 802px only holds at a 900px-tall viewport.
- **Fonts.** TWK Everett is commercial (only its 400 and 700 faces load on the source), so it is not redistributed;
  Space Grotesk stands in, and `font-light`/`font-medium` on Everett-rendered text becomes `font-normal` in the clone.
