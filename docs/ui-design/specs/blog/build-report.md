# Build report: blog (`Blog`)

**Files (all under `clone/`):** `src/components/sections/blog/{index.ts, Blog.tsx, PostCard.tsx, content.ts, blog.css}`; dev-only `src/app/preview/blog/page.tsx`. Server Components only, no `"use client"`.

**Compare (compare-section.mjs, first run, no iteration needed):** 1440 0.8% PASS, 1024 0.5% PASS, 768 1.4% PASS, 390 1.4% PASS. `heightDelta` is -1 at 1440/768/390 and 0 at 1024. This comes from the reference screenshot being rounded up from a fractional section y-offset (live DOM heights are exact: 989.72, 1004.41, 1270.98, 917.28). Remaining diff is glyph outlines (Space Grotesk in place of Everett), a 1px screenshot offset, and the Next dev "N" badge.

**Deviations:**
- `font-light` became `font-normal` on the h2 and both h3s, per the Everett 400/700 convention.
- `font-heading` was not added, because the global `h1,h2,h3` rule supplies the font.
- Hrefs point to `https://ai.bio.xyz/blog…`, and the cards are plain `<a>`, not `next/link`.
- The light-theme `.blog-theme` block is not ported (unreachable).
- Everything else is verbatim, including inert `tablet:line-clamp-2`, duplicate `tablet:text-headline-3`, and `sizes`.

**Verified:**
- `tsc` and `eslint` are clean.
- Geometry matches the spec to 0.01px at all four viewports, with no horizontal overflow.
- The excerpt computes `display:block`: 92.38px at 1440, 138.56/115.47px at 1024, `none` below 800.
- Hover: border 0.12 to 0.18, h3 to `#8edc87`, image `scale` 1.03 over 500ms, "Blog →" underline alpha 0.5 to 1. Hover is per-card and gated off on touch.
- Tab order is card 1, card 2, Blog link, with the UA focus ring.
- Image request is `w=384&q=75`, as in the source.
- No console errors; the only warning is a dev-only next/image LCP hint (preview route only).

**Shared-file requests:** none.
