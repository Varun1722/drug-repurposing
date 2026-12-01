# hero — build report

**Files** (`clone/src/components/sections/hero/`): `index.ts`, `Hero.tsx`, `HeroStage.tsx`, `HeroTitle.tsx`, `HeroMesh.tsx`, `HeroMatrixRain.tsx`, `matrixRainEngine.ts`, `heroField.ts`, `HeroSymbol.tsx`, `symbolPath.ts`, `FeaturedNews.tsx`, `useAnimationActivity.ts`, `content.ts`, `hero.css`; plus `clone/src/app/preview/hero/page.tsx`. `tsc --noEmit` and `eslint` clean for these files.

**Compare** (1440 / 1024 / 768 / 390): 17.8-20.8 / 30-31 / 2.8-18.6 / 2.5 %, `heightDelta` 0 everywhere. The residue is mesh, rain and symbol phase versus one arbitrary reference frame, plus the Everett to Space Grotesk swap. Same-moment A/B against the live site (isolated Playwright, equal seconds after load): 1.3-4.9 % at all four widths (PASS). DOM matches 87/87 elements; computed styles and rects match `elements.<vw>.jsonl` at 1440/1024/768/390 (also 900/800/799/375 spot checks).

**Deviations:** h1 `font-light` to `font-normal` (Everett convention); slide-1 href absolute `https://ai.bio.xyz/blog/...` (plain `<a>`); thumbnail `loading="eager"` and default q75 (source lazy/q90; Next 16 `qualities` allowlist); `--glass-stage-*` declared in `hero.css` `:root`; unit-local symbol SVG and activity hook; light-theme rules omitted.

**Verified:** load-in timeline (row/letter/subtitle/bg timings), 2-slide carousel (no autoplay, wrap, `-left/-right` replay, external attrs, Enter/Space, no arrow keys), hover/focus states, activity gate (scroll, hidden tab, CSS/SMIL/WebGL/rain loops), rain gate 767/768, reduced motion, WebGL `u_colors` equals `mesh-colors-timeline.json` at t=0, rain draw counts equal the spec, no console errors, no horizontal overflow.

**Shared-file requests:** `page.tsx` needs `<main class="flex w-full flex-1 flex-col overflow-x-clip">` and the `<div id="hero" class="relative">` wrapper; promote `useAnimationActivity` to `clone/src/lib/`; optionally `images.qualities: [75, 90]` in `next.config.ts`.

**Not done:** real-GPU frame pacing (headless software GL only).
