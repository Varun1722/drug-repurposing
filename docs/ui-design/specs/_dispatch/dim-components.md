# Dimension: COMPONENTS & CONTENT & BEHAVIOR → `docs/specs/<unit>/components.md`

You are the component-detection specialist and the owner of **interactive states, animation and content**. The other four agents cover geometry, type, color and spacing; you cover *what the pieces are and what they do*.

Primary data: `dom.html` (verbatim structure), `elements.1440.jsonl` (`attrs`: role/aria/data-*, `hidden`, `img`/`canvas`/`video`), `svgs/`, `anims.json`, `hover.json`, `custom-css.css`, `content.txt`, screenshots. Then **live isolated Playwright scripts** for everything that needs interaction or time (see README rules) — you are the agent most expected to use them.

Produce exactly this structure:

## Components — <Unit>

### Component inventory
| Component | Type | Suggested implementation (plain element / shadcn/Radix primitive / custom) | Props / data needed | Client component? |
Group repeated items as ONE component with a data array (cards, rows, list items).

### shadcn / Radix detection
Look for `data-radix-*`, `data-state`, `cmdk-*`, `vaul-*`, `role`/`aria-*` patterns. Say which primitive (if any) the source used, and whether the clone should use the same or a plain element.

### DOM structure (verbatim)
Nesting, key tags, ARIA roles/labels/live regions, focusable order, `tabindex`, `<a>` vs `<button>`, the exact `href`s.

### Interaction states — measured, not assumed
For **every** interactive/dynamic element list ALL states, and for each: trigger, resulting DOM/style change, duration, easing, delay. Actually exercise them: click each tab/marker/arrow/toggle, wait through autoplay for ≥ 2 full cycles, hover, focus (Tab key → `:focus-visible` style), keyboard (Enter/Space/Arrows/Escape), and at 390/768 the mobile variants. **Capture the content of every state** (do not name states you haven't clicked). Record timers in ms, whether interaction pauses/cancels autoplay, whether state is mirrored elsewhere on the page.

### Animation / canvas / Lottie / SVG-motion analysis
For every animated or canvas-drawn thing, work out *how the clone can reproduce it*: what is drawn, on what schedule, driven by what (rAF, CSS keyframes, Web Animations, Lottie, scroll, pointer), the measured parameters (counts, speeds, sizes, colors, easing, loop length, DPR handling), and what happens on resize / `prefers-reduced-motion` / when off-screen. Useful techniques: sample a screenshot or `canvas.toDataURL()` every 100–250 ms and compare; monkey-patch `CanvasRenderingContext2D.prototype.{fillRect,arc,lineTo,drawImage,fillStyle…}` with `page.addInitScript` to log call counts/arguments; read `getAnimations()`. Provide pseudocode a builder can implement — but not pasted minified source. If a Lottie/JSON asset is involved, save it to `docs/qa/assets/<unit>/` and record its size, frame rate, duration, renderer and playback options.

### Content (verbatim)
ALL text, in DOM order — headings, body, labels, button text, aria-labels, alt text, tooltips, and text that is only present in a non-default state or hidden (collapsed panels, alternate carousel slides, all tab panels). Include `href`s and `target`/`rel`. Mark `[UNCLEAR]` if unreadable. Never paraphrase.

### Assets
| File | Where used | Status (`in clone/public/` or NEEDED + source URL) | Rendered size | object-fit |
Include inline SVGs by `svgs/N.svg` index and whether an existing icon in `clone/src/components/icons.tsx` already covers it.

### Suggested file/component breakdown
How to split the unit into files (e.g. `Section.tsx`, `Card.tsx`, `use…` hook, `content.ts`), what must be `"use client"`, and the exact point where the client boundary should sit.

## Flags for merge
