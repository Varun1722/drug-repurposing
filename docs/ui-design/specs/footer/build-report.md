# footer — build report

**Files** (`clone/src/components/sections/footer/`): `index.ts` (exports `Footer`), `Footer.tsx` (bare fragment `ApiCta`, `ClosingCta`, `SiteFooter`, imports `footer.css`), `ApiCta.tsx`, `ClosingCta.tsx`, `ClosingCtaVisuals.tsx` (the only client boundary), `ProtocolPentagon.tsx`, `pentagon-geometry.ts`, `PixelGrid.tsx`, `pixel-grid-math.ts`, `use-animation-activity.ts` (unit-local, defaults), `use-bios-theme.ts` (source hook replica), `SiteFooter.tsx`, `FooterLinkColumn.tsx`, `content.ts`, `footer.css`. Preview route: `clone/src/app/preview/footer/page.tsx`.

**Compare** (default light scheme; PASS on first run, no iteration), diff % at 1440/1024/768/390: r0 1.3/0.9/1.8/2.8, r1 0.3/0.4/0.4/0.8, r2 0.1/0.4/0.2/0.3. heightDelta 0 or ±1 (fractional screenshot offsets). Every element rect matches `elements.*.jsonl` within 0.12px except the r1 H2 width (Space Grotesk swap). Heights 896/864/624/600 confirmed, including 800–1023. No horizontal overflow from 320 to 1920. tsc and eslint clean.

**Verified:**
- Canvas: 12079 dots at t=0 (equals source), ~30 fps, 0 draws off-screen or tab-hidden, DPR cap 2, resize redraw, reduced motion.
- SMIL: paused at t≈0 off-screen, advances 1:1 in view, freezes when away.
- Palette: markup equals `svgs/0.svg` (light) and `cta-penta.dark.svg` (dark); the localStorage override works and `data-theme` is ignored.
- Hover, focus ring and Tab order; no console errors.

**Deviations:**
- H2 `font-light` is `font-normal` (Everett ships only 400/700).
- `/developers`, `/blog`, `/agent-harness-atlas`, `/contact` are absolute `https://ai.bio.xyz/…` links.
- `--cc-stage-*` are scoped to `.cc-stage`.
- The 11 analytics listeners are omitted.

**Shared-file requests:** none.

**Not done:** real-GPU fps (unverified) and a dark-palette pixel diff (no reference shots).

---

## Appendix — verification evidence

- Canvas at 1408×688: 12079 fillRects at t=0 (x 1…1411), 11.8k–12.2k per frame in view, max alpha 0.15, all 1×1 on the 3px lattice, interval 33.3ms. Backing: 1408×688 @dpr1, 2816×1376 @dpr2, 732×960 @390/dpr3 (cap 2), 1440→768 resize at dpr2 → 1488×960 with an immediate redraw. Dev StrictMode shows 2 idle draws (1 in prod).
- Heights r0/r1/r2: 1440 352.9/896/502.6; 1024 383.8/896/502.6; 1023/900 383.8/864/524.9; 800 414.8/864/524.9; 768 368/624/524.9; 390 429.9/624/524.9; 375 413.9/600/524.9. Pentagon 720/620/440/322.08px.
- Tab order: Read the skill → Try BIOS → BIOS home → by Bio → 5 Platform → 3 Ecosystem. Ring is `0 0 0 2px #050608, 0 0 0 4px #fff`; "Read the skill" has only the UA outline.
- Screenshot residue: the r1 pentagon is at a different SMIL phase than the reference, the H2 is the Space Grotesk swap, and text rows in r0/r2 differ by sub-pixel screenshot offsets.
- The Next dev-indicator glyph at the bottom-left of the clone shots is the dev overlay, not part of the unit.
