# faq — build report

**Files** (all under `clone/src/components/sections/faq/` unless noted): `index.ts` (exports `Faq`), `Faq.tsx` (server: section, heading grid, list), `FaqItem.tsx` (`"use client"`, the only client file), `FaqJsonLd.tsx` (server, first child of the section), `content.ts` (verbatim copy). Preview route: `clone/src/app/preview/faq/page.tsx`. No unit CSS or assets were needed, because the spec says the section has no custom CSS.

**Verify**
- `tsc` shows no errors in faq files. `eslint` is clean.
- `compare-section.mjs` (diff %, all PASS): 1440 0.6, 1024 0.4, 768 1.2, 390 0.5.
  - The residue is the Space Grotesk stand-in for the h2 and text antialiasing.
  - The 768 figure is a 1px capture-offset artifact. When I shift the image 1px it drops to 0.36%.
  - heightDelta is 0 to -1. That is screenshot rounding: measured heights equal the spec to 0.01px.
- Measured section heights (closed / item 0 open / items 0+1 open / all open) match the spec at every viewport:
  - 1440: 793.39 / 906.45 / 1049.20 / 1442.08
  - 1024: 839.78 / 952.84 / 1095.59 / 1488.47
  - 768: 653.80 / 766.86 / 909.61 / 1302.48
  - 390: 733.78 / 935.91 / 1197.41 / 1916.84
  - Panel and button heights match. At 390 only Q3 and Q4 wrap (button 96.59).
- Interactions verified:
  - Rows toggle independently and all six can be open at once.
  - Panel transition is `grid-template-rows 0.3s cubic-bezier(0,0,.2,1)`. The icon `rotate` goes 0 to 45deg over 300ms and returns to `none`.
  - Enter and Space toggle a row. ArrowDown, Home, End and Escape do nothing.
  - Tab order is button 0 to 5.
  - Keyboard focus box-shadow is `#050608` 2px then `#fff` 4px, with outline none. A mouse click shows no ring, and hover changes nothing.
  - Closed panels have no `hidden`, `inert` or `aria-hidden`.
  - The JSON-LD is byte-identical to `docs/qa/assets/faq/jsonld.json`.
  - No console errors or warnings. No horizontal overflow at 1440, 1024, 768 or 390.

**Deviations**
- The h2 uses `font-normal` instead of the source's `font-light`. This follows the Everett weight convention (Everett has no 300 face, so it paints 400).
- Otherwise class strings are verbatim, including the trailing spaces in the grid and icon class strings.

**Shared-file requests:** none.
**Not done:** nothing outstanding.
