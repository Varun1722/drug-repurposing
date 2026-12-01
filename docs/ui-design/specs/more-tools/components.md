## Components — More-tools

> Unit `more-tools` = `main > *:nth-child(5)` of https://ai.bio.xyz/, heading "More useful tools for scientists".
> Page y 3610–4424 @1440 (root heights 814 / 845 / 1130 / 867 at 1440 / 1024 / 768 / 390).
> Sources: `docs/qa/sections/more-tools/{dom.html,elements.*.jsonl,svgs/,anims.json,hover.json,custom-css.css,content.txt,shot-*.png}`,
> the site's compiled CSS/JS chunks (fetched read-only, used to confirm behaviour — no minified code is pasted here), the raw SSR HTML
> (`curl https://ai.bio.xyz/`), and isolated Playwright runs (own headless Chromium, `innerWidth` asserted = 1440 before trusting numbers).
>
> **Headline finding: this unit is almost entirely static. There is exactly ONE dynamic thing — the blinking `▍` caret — and it is a
> pure-CSS blink whose play-state is toggled by a tiny client component. The command is NOT typed out, the stats do NOT count up, nothing
> fades in on scroll, and nothing is clickable except the single outbound link.** The section is a Server Component with one client leaf.

### Component inventory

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

### shadcn / Radix detection

None. `dom.html` contains no `data-radix-*`, no `data-state`, no `cmdk-*`/`vaul-*`, no `role=`, no `tabindex`, no `aria-*` other than
`aria-hidden="true"` (4 icon SVGs + the `→` span). The only `data-*` attribute in the unit is `data-animation-active` on the caret.
The source did not use a primitive → the clone must not either: **plain elements only** (no `Card`, `Button`, `Tooltip`, `Tabs`).
The four tiles are `<div>`s, so there is no `Link`/`Button` to style. `lucide-react` (already `^1.48.0` in `clone/package.json`) is the icon source (see Assets).

### DOM structure (verbatim)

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

### Interaction states — measured, not assumed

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

### Animation / canvas / Lottie / SVG-motion analysis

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

### Content (verbatim)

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

### Assets

| File | Where used | Status | Rendered size | object-fit |
|---|---|---|---|---|
| `docs/qa/sections/more-tools/svgs/0.svg` — Lucide `database` (`ellipse` + 2 `path`) | Tile 1 icon, `style="color:var(--de-blue)"` | Not in `icons.tsx` (that file deliberately omits the Lucide icons) → use `Database` from `lucide-react` (`^1.48.0`, installed; paths verified identical to the svg) | 20×20 in a 50×50 chip | n/a |
| `svgs/1.svg` — Lucide `square-dashed-mouse-pointer` (9 paths) | Tile 2, `color:var(--de-purple)` | `SquareDashedMousePointer` from `lucide-react` (verified identical paths) | 20×20 | n/a |
| `svgs/2.svg` — Lucide `video` (`path` + `rect rx=2`) | Tile 3, `color:var(--de-green)` | `Video` from `lucide-react` (verified) | 20×20 | n/a |
| `svgs/3.svg` — Lucide `target` (3 `circle`) | Tile 4, `color:#e0a44b` | `Target` from `lucide-react` (verified) | 20×20 | n/a |

**Icon attribute gotcha:** the source renders all four with `width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`. Lucide's default `stroke-width` is **2**, so the clone must pass `strokeWidth={1.5}` (and `size={20}`, `aria-hidden`) or the icons render visibly heavier. Colour is set via inline `style={{ color: … }}` on the svg (stroke = `currentColor`).

Chip background (inline style, verbatim): `background-color:color-mix(in srgb, <colour> 22%, #000)` with `<colour>` = `var(--de-blue)` / `var(--de-purple)` / `var(--de-green)` / `#e0a44b`; radius `rounded-[8px]`, size `h-[50px] w-[50px]`, `flex items-center justify-center`. Computed chip #1: `color(srgb 0.0569412 0.144941 0.182902)`.

No raster/video/canvas/Lottie/font assets specific to this unit. Nothing to download. Fonts used: Red Hat Mono (`font-mono`, terminal + eyebrows + stats), TWK Everett (`h2`, `h3` → `font-heading` stand-in), Geist (intro, link). Measured `--de-*` values on this section (for reference; colours agent owns them): `--de-fg #c9d4e4`, `--de-fg-secondary #939aa6`, `--de-fg-muted #939aa6`, `--de-green #8edc87`, `--de-blue #42a8d4`, `--de-purple #b68cf2`, `--de-bg #050608`, `--de-panel-bg #0f0f0f`, `--de-border #ffffff1a`; `--de-amber` is **undefined** (hence the literal `#e0a44b`).

### Suggested file/component breakdown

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

## Flags for merge

1. **`phone:` definition conflict.** `docs/qa/sections/README.md` says `phone:` = `max-width: 799px`; the source's compiled CSS has `.phone\:*` inside `@media (min-width: 390px)` (e.g. `.phone\:py-16`, `.phone\:break-words`), which matches the clone's `globals.css` comment (min-width:390px). No effect on this unit's four viewports (all classes resolve identically), but layout/spacing agents should not describe `phone:` as "below 800".
2. **Missing tokens/utilities in `clone/src/app/globals.css`** that this unit's verbatim class strings need: CSS vars `--de-fg`, `--de-fg-secondary`, `--de-fg-muted`, `--de-green`, `--de-blue`, `--de-purple`, `--de-bg`, `--de-panel-bg` (only `--de-border`, `--de-panel-hover`, etc. exist today; software's `content.ts` explicitly avoided adding them globally), and utilities `text-label-mono` (11px / lh 1.3 / ls .14em), `text-headline-1` (1.875rem, lh 1.1, ls −.02em) + `tablet:text-headline-1-lg`, `text-headline-3` (18px, lh 1.35), `text-body` (14px, lh 1.65), `text-body-lg` (18px, lh 1.65), `text-fg` (#c9d4e4), `text-fg-secondary` (#939aa6), `text-fg-muted` (#939aa6), `decoration-fg-muted/50`, `hover:decoration-fg-secondary`. Typography/Colors fragments should own the exact values; the builder must add them (or scope them to this section) before class strings port 1:1. Note `text-fg-muted` and `text-fg-secondary` resolve to the SAME colour, so the link's `hover:text-fg-secondary` is a visual no-op.
3. **Add `color-scheme: dark` to the clone's `:root`** (source has it; `clone/src` has none). Without it the link's default keyboard-focus ring renders in the light-scheme colour instead of the source's `rgb(153,200,255) auto 1px`, and native form/scrollbar chrome differs.
4. **Extraction screenshot caret inconsistency** (visible at 1024/768/390, absent at 1440) is a paused-animation artefact, not a design difference; caret is visible at rest. See Animation section.
5. **Contradicts the unit brief's guess** that the command might be typed out / the stat row animated: verified static (see Interaction states). Also the four tiles are not interactive (no hover) and the link's hover is an underline-alpha change, not an arrow shift.
6. **Font fallbacks are OS-dependent** and load-bearing for the caret/arrow metrics: `▍` (Menlo on macOS, absent from Red Hat Mono) and `→` (Arial, absent from Geist). Other OSes will fall back differently in both source and clone; not a bug. Unverified: exact fallback face on Windows/Linux.
7. Icon stroke width is 1.5, not Lucide's default 2 (see Assets) — easy to miss, visibly different weight.
8. Not verified: `:active` pressed state of the link (no CSS rule found; not clicked to avoid navigating), and the 390/768 caret activation boundaries (logic is viewport-independent per the hook code; measured only at 1440×900).
