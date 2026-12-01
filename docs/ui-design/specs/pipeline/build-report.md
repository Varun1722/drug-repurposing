# pipeline — build report

**Files** (`clone/src/components/sections/pipeline/`): `index.ts`, `Pipeline.tsx` (server), `DesktopStageFlow.tsx`, `MobileStageList.tsx`, `StageCard.tsx`, `StageArrow.tsx`, `TerminalLine.tsx`, `content.ts`, `IterativeLoopGroup.tsx` (client boundary), `LoopCirculationCanvas.tsx` (client), `loop-geometry.ts`, `loop-simulation.ts`, `useAnimationActivity.ts` (unit-local hook). Preview: `clone/src/app/preview/pipeline/page.tsx`. No `pipeline.css` (the source has no custom rules; `pipeline-loop-icon` is inert).

**Verify:** `tsc --noEmit` and `eslint` clean.

**compare-section** (first run, no iteration needed):
- 1440: 0.3% PASS, height delta 0.
- 1024: 0.9% PASS, height delta -1 (screenshot rounding of 719.63).
- 768: 0.4% PASS, height delta 0.
- 390: 1.6% PASS, height delta 0.

Residue is the Space Grotesk-for-Everett h2 plus canvas dash phase and particles. All 91 source elements match reference rects within 0.05px at all four viewports.

**Interactions verified (Playwright):**
- Card hover: border 0.12 to 0.18, or transparent to 0.18 on loop cards. 150ms with cubic-bezier(0.4,0,0.2,1); 0.173 at 80ms.
- Nothing is focusable and cursor is `auto`.
- Canvas matches the spec:
  - dash [5,7], lineWidth 1.25, slope -28 px/s, one stroke colour.
  - end dots r2.2 at x6 and r1.9 at x907.
  - 1x16 white ticks at gates 81/231/381/532/682/832.
  - particle radii 1.10-1.80.
- Activity gating:
  - Visible 11px of 59px is off, 13px is on.
  - Scrolled away or tab hidden: no rAF and no pixel change.
  - Resumes on return.
  - `prefers-reduced-motion`: no rAF, static field.
- Backing store: 913x59 at 1440, 1826x118 at DPR2, 0x0 below 800.
- Section heights and canvas sizes match the spec at every width from 320 to 2560. The list/flow switch is exactly 799/800. Arrow glyph 14.81px. No horizontal overflow and no console errors.

**Deviations**
1. h2 `font-light` to `font-normal` (Everett 400/700 convention).
2. Hook kept unit-local; in-view uses `intersectionRatio >= amount`, matching the measured 12px off / 13px on.
3. Particle x/y derived at draw time from `loopT`/`gate` so a resize stays correct.

**Shared-file requests:** none required. Optional: promote `useAnimationActivity.ts` to `clone/src/lib/` if other units want it. Add `<Pipeline />` to `page.tsx`.

**Not done:** unit tests (the clone has no test runner).
