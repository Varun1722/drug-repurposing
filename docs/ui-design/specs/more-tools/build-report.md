# more-tools build report

**Files** (`clone/src/components/sections/more-tools/`): `index.ts` (exports `MoreTools`), `MoreTools.tsx`, `TerminalCard.tsx`, `ToolGrid.tsx`, `CommandCaret.tsx` (only `"use client"` file; local IntersectionObserver/visibility/reduced-motion activity hook), `content.ts`, `more-tools.css` (`.bento-caret` + `@keyframes bento-caret`). Preview: `clone/src/app/preview/more-tools/page.tsx`.

**tsc/eslint:** zero errors in unit files.

**Compare (first run, no iteration needed):** 1440 0.9% PASS, 1024 1.2% PASS, 768 0.6% PASS, 390 2.0% PASS. heightDelta -1 everywhere: reference PNGs are 1px taller from fractional-offset crop; measured section heights are exact (813.88/844.83/1129.97/866.97). Residue = 1px text shift plus Space Grotesk-for-Everett swap.

**Deviations:** h2 `font-light` and h3 `font-medium` replaced by `font-normal` (Everett has only 400). Icons via lucide-react (`size 20`, `strokeWidth 1.5`, `aria-hidden`); Lucide adds an alias class on one icon. Class strings otherwise verbatim (no trailing space on header grid).

**Interactions verified (Playwright):** caret paused when off-screen and at load; running when in view; hard blink (1.05s, steps(1), infinite); frozen phase preserved on scroll-away, resumes without reset; paused on tab hidden; reduced-motion gives no animation with caret solid; link hover underline 50% to 100% over 0.15s; the link is the only tab stop; link attrs verbatim; no overflow at 4 widths; no console errors.

**Shared-file requests:** none.
