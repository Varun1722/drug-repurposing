## Components — FAQ (`#faq`)

> Section: `<section id="faq" aria-labelledby="faq-title">`, page y 8386–9179 @1440 (h 793.4). Heading + 6-row accordion, all collapsed on load.
> Everything below was measured live on https://ai.bio.xyz/ with isolated headless Chromium (Playwright; `window.innerWidth` asserted 1440 / 1024 / 768 / 390) on top of `docs/qa/sections/faq/*`. Scripts: `/private/tmp/claude-501/-Users-varungoyal-Desktop-Experiments-ui-design/f171175b-aa16-4b14-b811-fe700d0a0c63/scratchpad/faq-components/s1…s6.mjs`.
> Extracted data: `docs/qa/assets/faq/jsonld.json` (raw `FAQPage` JSON-LD, byte-exact), `docs/qa/assets/faq/jsonld-organization.json` (the page-level `Organization` JSON-LD, not part of this unit — see Flags).

### Component inventory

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

### shadcn / Radix detection

- **Result: hand-rolled. Not Radix, not shadcn.** Evidence: zero `data-*` attributes anywhere in the unit (checked on all 6 buttons + 6 panels: `dataAttrs: []`), no `data-state` / `data-orientation` / `data-radix-*` / `cmdk-*` / `vaul-*`, no `hidden` / `inert` / `aria-hidden` on panels, no `aria-disabled`, no heading wrapper around the buttons. State is carried only by `aria-expanded` on the button plus a swapped Tailwind class on the panel and icon.
- **Recommendation: replicate hand-rolled**, do NOT use `radix-ui` `Accordion`/`Collapsible`, because: (1) Radix `Accordion.Trigger` must sit inside an `Accordion.Header` (renders an `<h3>`) — the source has no heading around the buttons, which would change the DOM/outline; (2) Radix `Content` sets `hidden` and `data-state` on closed panels and animates height through `--radix-accordion-content-height` keyframes — the source instead keeps the panel mounted and un-`hidden` and animates a CSS grid track, which needs `forceMount` + overrides to imitate; (3) Radix Accordion `type="single"` closes siblings — the source is independent per row (equivalent to `type="multiple"`). A 30-line component matches the source exactly with less risk.
- If someone insists on Radix later: `Accordion type="multiple"` with `forceMount` on `Content`, `asChild` on the header to drop the `<h3>`, and CSS `grid-rows` driven by `[data-state]`. Not recommended.

### DOM structure (verbatim)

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

### Interaction states — measured, not assumed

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

### Animation / canvas / Lottie / SVG-motion analysis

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

### Content (verbatim)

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

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| — (no images, icons, inline SVGs, fonts beyond the site fonts, videos, canvases in this unit) | — | n/a (`svgCount: 0`, `svgs/` empty; `icons.tsx` not needed) | — | — |
| `docs/qa/assets/faq/jsonld.json` | Source of truth for the JSON-LD `<script>` | in `docs/qa/assets/faq/` (extracted) | — | — |
| `docs/qa/assets/faq/jsonld-organization.json` | Page-level `Organization` JSON-LD (lives in `<body>` child idx 3, **not** inside `#faq`) | extracted for the layout/global owner | — | — |

Fonts used by this unit (already in the clone): h2 `twkEverett` → `font-heading` (stand-in Space Grotesk); questions/answers Geist (`font-sans`); `+` glyph Red Hat Mono (`font-mono`).

### Suggested file/component breakdown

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

## Flags for merge

1. **Class tokens the clone does not define yet** (typography/colors/spacing agents must resolve): `text-headline-1` (→ 30 px / lh 34.8 px computed at <800 px), `tablet:text-headline-1-lg` (→ 40 px / lh 46.4 px; note `leading-[1.16]` in the class string wins the line-height), `text-headline-3` (→ 18 px / weight 300 explicit via `font-light` / lh 24.3 px), `text-body-lg` (→ 18 px / weight 400 / lh 29.7 px), `text-fg` (`rgb(201, 212, 228)`), `text-fg-muted` (`rgb(147, 154, 166)`), `text-fg-secondary` (`rgb(147, 154, 166)` — same value as muted), `border-border-default` (`rgba(201, 212, 228, 0.12)`), `ring-offset-bg` / page background (`rgb(5, 6, 8)`). `grep` of `clone/src/app/globals.css` finds none of the `headline-*`/`body-lg`/`fg-*`/`border-default` utilities; the clone has `text-bios-*`/`border-bios-*` equivalents instead — either alias or translate to those tokens, but keep the computed values above.
2. **Heading font:** the `<h2>` class string has no font class yet computes `twkEverett`; the clone needs `font-heading` explicitly on the `<h2>` (or a base rule). Questions and answers compute **Geist** (`font-sans`), not the heading font.
3. **Layout agent:** the header grid's second column at ≥800 px is empty (only the `<h2>` child); the h2 is column-1-only, which is what makes it wrap at 1024 (see the explanation above). Trailing space in the grid `class` (`"… lg:gap-x-16 "`) is meaningless.
4. **Source a11y quirk kept for parity:** collapsed answers are neither `hidden` nor `inert` nor `aria-hidden` (they stay in the accessibility tree). Decide at merge whether to keep parity (my default) or add `inert` to the closed `.overflow-hidden` wrapper. No visual impact either way.
5. **Not in source (do not add):** hover color change, Escape/Arrow/Home/End handling, `prefers-reduced-motion` override, scroll reveal, URL state. Optional deviation only if the owner wants: `motion-reduce:transition-none` on panel + icon.
6. **Cross-unit facts discovered:** (a) a page-level `Organization` JSON-LD sits in `<body>` (saved to `docs/qa/assets/faq/jsonld-organization.json`; `name` "BIOS", `url` https://ai.bio.xyz, `logo` https://ai.bio.xyz/bio-logo.svg, `sameAs` bio.xyz / chat.bio.xyz / index.bio.xyz / openlabs.bio.xyz) — belongs to app layout/metadata, not this section; (b) tab order continues from `faq-button-5` into the footer unit's first links ("Read the skill", "Try BIOS"); (c) `<title>` is "BIOS · Design new medicines from a prompt", `<html lang="en">`, body background `rgb(5, 6, 8)`.
7. **`docs/RECON.md` claim verified, with a correction of detail:** the panel does animate via `grid-template-rows: 0fr ↔ 1fr` (300 ms, `cubic-bezier(0, 0, 0.2, 1)`); the `+` does **not** swap to `−` — it is the same `+` glyph rotated 45° via the standalone CSS `rotate` property (Tailwind v4 `rotate-45`), rendering as `×`. RECON lists root y 8373 / h 840 (a different viewport than the 1440 shot); measured here: 8386 / 793.4 @1440, 8505 / 839.8 @1024.
8. **Nothing unverified** in this dimension. Not measured: mid-transition behavior when clicking a row while its own transition is in flight (standard CSS transition retargeting, no JS involved, so no special handling expected).
