# legibility-curve — build report

**Files** (`clone/src/components/sections/legibility-curve/`): `index.ts`, `LegibilityCurve.tsx` (only `"use client"`), `DotMatrix`, `Curve`, `Marker`, `MarkerTooltip`, `TickRow`, `MomentList`, `MomentPanel` (.tsx), `content.ts` (generated from `panel-content.json`), `cells.ts`, `geometry.ts`, `useAnimationActivity`/`useIsPhone`/`useLegibilityState`/`useShootingStars` (.ts), `legibility-curve.css`. Preview: `clone/src/app/preview/legibility-curve/page.tsx`.

**Verify:** `tsc` and `eslint` clean. Compare (PASS < 5%): 1440 1.2% (h 501 vs 502), 1024 1.8% (455 vs 456), 768 1.6% (553 vs 554), 390 3.3% (406 vs 403). The 390 delta is autoplay: the reference caught a one-line year (402.1) and the clone a wrapped one (406.9). Residue is the Space Grotesk swap, a 1px vertical shift and different autoplay frames.

**Deviations**
- h2 uses `font-normal`, not `font-light` (Everett has only 400/700).
- Space Grotesk baseline shifts the header row to 25.09 px (source 26.09), so the section is 1px shorter at every width.
- Close button adds `outline-[#c9d4e4]` (spec flag 7); measured `rgb(201,212,228) auto 1px`, same as the source.
- `--sci-border` is `#c9d4e41a` (Layout and Colors probes), not the Components fragment's `1f`.
- 2026 source link is `https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time`.
- The reveal clip is a CSS transition (0.55s, same easing) instead of framer-motion.
- Marker links, tick labels, tooltips and the star gate follow the spec unchanged.

**Interactions verified** (isolated Playwright):
- Autoplay: 1665 first, then in order at about 2.6 s, looping.
- Hover: all 10 markers give the right tooltip rect (h 68.2), orange tick and caption; hover never selects or clips. Hover pauses autoplay, and it resumes from hovered+1 after 2.6 s.
- Click: all 10 give the exact clip %, `is-future`, dimmed ticks, panel copy and hrefs. Panel heights match the spec at 1440/1024/768/390.
- Toggle, Escape and Close all deselect. Hover while selected leaves the panel unchanged.
- Keyboard: tab order is 10 markers, then link, then Close; Enter/Space work; ArrowLeft is a no-op.
- Touch at 390: tap selects, no tooltip, autoplay continues.
- Grid swap at 800/799 gives 900 vs 792 cells.
- Reduced motion: no autoplay, instant clip. Off-screen gate stops autoplay, and there is no immediate tick on re-entry.
- Shooting stars about every 2.2 s. Cell maps match `cells.json` at 1440 and 390 with 0 mismatches.
- No console errors or hydration warnings, and no horizontal overflow at any viewport.

**Shared-file requests:** none.

**Not done:** real-device touch; the non-mouse pointer-leave edge case (spec-unverified).
