# vision — build report

**Files created**
- `clone/src/components/sections/vision/`: `index.ts` (exports `Vision`), `Vision.tsx`, `VisionRow.tsx` (server); `ScrambleNumber.tsx`, `VisionFigure.tsx`, `use-animation-activity.ts` (client); `content.ts`.
- `clone/public/vision/{design,build,treat}.dark.json`.
- `clone/src/app/preview/vision/page.tsx`.
- No `vision.css` (the spec's `custom-css.css` is empty).

**Compare (`compare-section.mjs vision --preview`)**

| Viewport | Diff | Verdict | Height |
|---|---|---|---|
| 1440 | 0.7% | PASS | 848 |
| 1024 | 0.7% | PASS | 848 |
| 768 | 1.1% | PASS | 788.17 |
| 390 | 0.8% | PASS | 890.45 |

- The remaining diff is the Space Grotesk stand-in for the h2/h3 text, plus Lottie frames and scramble glyphs.
- I ran the script once, so there is no before/after.
- The tool reports a 1px height delta only because the reference screenshot rounds 848.x up.
- All 46 elements match the extracted rects (tolerance 0.6px) at all four viewports, with the same tags and class strings.
- Computed styles match except the intended weight change.
- Extra widths I measured also match the spec: 320/360/389 (858.45, py 64), 799, 800/900/1023 (cols `40 564/664/787 84`, px 32), 1920 (cols `40 1268 84`).

**Interactions (isolated Playwright, 40/40 checks)**
- **SSR and no-JS:** the placeholder svg keeps the >=800 layout at 848px (no-JS render checked at 1440, 1024, 768 and 390).
- **Lottie structure:** SVG descendant counts are 18/13/19, and the strokes carry the dark recolor.
- **Play gating:**
  - Only in-view rows play.
  - Leaving view freezes on the current frame, and re-entry resumes from it.
  - `visibilitychange` (hidden/visible) pauses and resumes.
  - Loop period is 3.99s, and the `target` layer opacity is 0.30-0.85.
- **Reduced motion:** figures stay on frame 0, `data-animation-active` stays `"false"`, and the numerals never scramble.
- **Scramble:**
  - The IO options are `{threshold: 0.4, rootMargin: "0px 0px -6% 0px"}`.
  - The first random frame lands +33/116/199ms after the IO callback (delays 0/90/180ms).
  - Rows lock 200-260ms after starting.
  - All glyphs come from the source alphabet.
  - There is no replay on scroll away and back.
- Console clean and no horizontal overflow at 1440, 1024, 768 and 390.

**Deviations**
1. `font-light` became `font-normal` on the h2 and h3, per the brief's Everett convention. The Typography fragment advised keeping 300. I measured the headline-region diff at 1.10% (400) vs 1.33% (300) at 1440, and 2.72% vs 3.12% at 390, so 400 is closer.
2. Lottie JSON is fetched from `/vision/*.json`, as the brief directs. The spec suggested bundling it. The result is 3 cached requests, and the placeholder holds the layout meanwhile.
3. `loop: true` instead of `loop: !reducedMotion`. The two behave the same because the animation never plays under reduced motion. It also avoids re-creating the svg when the preference flips.
4. The activity hook is unit-local instead of in `src/lib/`, since I may not add shared files.
5. The placeholder svg carries `aria-hidden` and is removed when lottie mounts.

**Shared-file requests**
- Optional: promote `sections/vision/use-animation-activity.ts` to `clone/src/lib/use-animation-activity.ts` if pipeline or footer-CTA need it.
- No other globals, dependencies or icons are needed.

**Not done:** nothing outstanding.
