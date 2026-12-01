/**
 * `/blog` listing copy — verbatim from docs/specs/blog-page.spec.md § 5.4.
 *
 * Deliberately NOT duplicated here (single source of truth in
 * `sections/blog/content.ts`, shared with the homepage teaser):
 *  - H1 / subcopy  → `BLOG.heading` / `BLOG.intro` (identical strings)
 *  - the cards     → `BLOG.posts`, which keeps the HOUSE branding. The live
 *    site now says "BIOS"; keeping HOUSE is a user decision (spec D2).
 */
export const BLOG_PAGE = {
  hero: {
    // 2560×1463 WebP downloaded from ai.bio.xyz/blog-header.webp (Phase 2).
    image: "/images/blog-header.webp",
  },
  /** Shown instead of the grid when a filter matches no post. U+2014 em dash. */
  empty: "Nothing here yet — check back soon.",
  /** Metadata uses HOUSE (spec D2); the live page says BIOS. */
  meta: {
    title: "Blog · HOUSE",
    description:
      "Research notes, lab logs, models we shipped and longer reads from the HOUSE team building agentic systems for drug design.",
    ogDescription:
      "Research notes, lab logs, models we shipped and longer reads from the HOUSE team.",
  },
} as const;

/**
 * Filter pills, in source order. Labels are stored sentence-case exactly as
 * the source DOM has them; the uppercase look is CSS. `id` is matched
 * lower-cased against `BlogPost.tag`.
 *
 * Only "announcement" is observable on the live site (both posts carry it).
 * The "paper" / "model" ids are inferred — the live page shows the empty
 * state for both, which any non-matching id reproduces.
 */
export const BLOG_FILTERS = [
  { id: "all", label: "All" },
  { id: "announcement", label: "Announcements" },
  { id: "paper", label: "Papers" },
  { id: "model", label: "Models" },
] as const;

export type BlogFilterId = (typeof BLOG_FILTERS)[number]["id"];
