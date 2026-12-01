# Dimension: LAYOUT → `docs/specs/<unit>/layout.md`

You are a layout specialist. Analyse the unit's structure, positioning and responsive reflow.

Primary data: `elements.<vw>.jsonl` (`display`, `position`, `flex*`, `grid*`, `gap`, `width/height/min/max`, `overflow`, `zIndex`, `rect`), `dom.html`, `shot-<vw>-r<i>.png`, `custom-css.css`.

Produce exactly this structure:

## Layout Analysis — <Unit>

### Interaction model (DECIDE THIS — it is the #1 cause of rewrites)
State, with evidence, for every dynamic part: **static / hover-driven / click-driven / scroll-driven / timer-driven / pointer-tracking / rAF-canvas**. For anything not static, give the measured trigger and mechanism (e.g. "`position: sticky; top: 74px` from `tablet:` up — no JS", "setInterval 4000ms, pauses on click"). Verify with an isolated Playwright script when the static data can't tell you (idle 10–15 s and diff DOM/screenshot; click; scroll).

### DOM skeleton
Indented tree of the structural elements (tag + exact `cls` string + `path`), down to the level a builder needs to reproduce the layout. Collapse repeated siblings ("×10 identical") but show one full example. Note which nodes are `aria-hidden`/decorative.

### Container
- root `<section>`/element: classes, display, width, min/max width, overflow, position, background-layer stacking
- inner wrapper: max-width, centering, horizontal padding at each breakpoint

### Grid / Flex Config
For every grid/flex container: exact `gridTemplateColumns` (computed px AND the class that produced it), gap/rowGap/columnGap, alignItems, justifyContent, wrap, direction, per-child flex/grid placement.

### Breakpoint Behavior
| Aspect | 1440px | 1024px | 768px | 390px |
|---|---|---|---|---|
Rows for: root height, column count/template, which elements stack/reorder/hide/show, wrapper max-width, any element whose `display` flips to `none`, and the Tailwind variant that causes each change (`phone:` ≥390px, `tablet:` ≥800px, `lg:` ≥1024px — all min-width step-ups). Note that 768 is *below* `lg:` and *above* `tablet:` — say which regime each column is in.

### Z-index / Position
Every fixed/sticky/absolute/relative-with-offset element: stacking order, offsets, containing block, `pointer-events`, `isolation`, `overflow` clipping.

### Measured geometry
Table of key `rect`s at 1440 (and at 768/390 where they differ materially): x, y (root-relative), w, h. These are the numbers the builder will check the clone against.

### Anti-patterns to avoid
Concrete "do not" list derived from what you saw (e.g. "do not give the card a fixed height — it is content-sized", "do not use `vh` for the section height").

## Flags for merge
