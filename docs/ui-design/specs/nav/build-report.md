# nav — build report

**Files** (`clone/src/components/sections/nav/`): `index.ts` (exports `Nav`), `Nav.tsx` (server; bar), `NavAnchor.tsx` (next/link for `/…`, plain `<a>` otherwise), `MobileMenu.tsx` + `MobileDrawer.tsx` + `useMobileMenu.ts` (the only client island), `content.ts`. Preview: `clone/src/app/preview/nav/page.tsx`. No unit CSS needed (spec: no custom classes/keyframes).

**Verify:** `tsc` and `eslint` clean for nav. `compare-section.mjs`: 1440 0.2% PASS, 1024 31.4%, 768 18.8%, 390 9.6%, `heightDelta` 0 everywhere. The reference shots are 120px tall and include the hero mesh under the bar, so the script's residue comes only from y 50-120. Bar-only diff (top 50px, my script): **0 px at 1440/1024/768/390**. Open drawer vs `drawer-390/768.png`: 1.1% / 0.95%, all glyph residue from the Everett stand-in.

**Interactions verified (Playwright):**
- Geometry matches the spec at 800/850/876/959/960/1023/1024/1029/1096/1440/1920: Research Agent wrap, CTA clipping, 799/800 flip.
- CTA is 11px at 375 and 14px from 390.
- Drawer: mount inside `tablet:hidden`, fade-in 0.4s ease-out (also under reduced-motion, as in the source), row tops, `mt-auto`, and the 390x500 scroll case.
- Focus and keys: first-link focus, Tab/Shift+Tab trap, Escape, focus back to hamburger, X toggle, logo click and blank click leave it open, link click closes, body lock and unlock.
- Hover and focus states, and the hamburger ring.
- No console errors, no horizontal overflow.

**Deviations:** none from the spec. Non-Everett-safe weights are not used (drawer links have no weight class). Blog/Atlas/Developers/Contact hrefs are absolute `https://ai.bio.xyz/…`. The source resize-while-open scroll-lock quirk is intentionally preserved.

**Shared-file requests:**
1. Wrap `html { scroll-behavior: smooth }` in `@media (prefers-reduced-motion: no-preference)` (source does).
2. `#hardware` stub anchor at the assembly level (page y about 4424) if hash scroll is wanted; otherwise Next falls back to scroll-top.
3. Mount `<Nav />` as the first child of the page (fixed; no padding needed).

**Not done:** nothing.
