/**
 * Hero copy, verbatim from docs/specs/hero.spec.md ("Content (verbatim)") and
 * docs/qa/assets/hero/featured-news-items.json.
 */

/** Three fixed rows ("\n"-separated) — never re-wrapped at any width. */
export const HERO_TITLE = "Design new\nmedicines from\na prompt.";

/** Subtitle is rendered as: A + " " + <br class="hidden tablet:block"> + B. */
export const HERO_SUBTITLE_A = "HOUSE reads the literature, designs the binder,";
export const HERO_SUBTITLE_B = "and builds it in the lab.";

export const FEATURED_LABEL = "Featured news";

export interface FeaturedItem {
  title: string;
  excerpt: string;
  /** Local, already-cropped 1200x630 cover (Sanity `rect` + `fit=crop`). */
  cover: string;
  url: string;
  /** Opens in a new tab with rel="noreferrer". */
  external?: boolean;
}

export const FEATURED_ITEMS: readonly FeaturedItem[] = [
  {
    title: "Designing Medicine, One Binder at a Time",
    excerpt:
      "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.",
    cover: "/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp",
    // In-site route in the source; the clone has no /blog/<slug> page.
    url: "https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time",
  },
  {
    title: "Literature Agent",
    excerpt:
      "Today we're launching HOUSE, a powerful AI Scientist. HOUSE coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.",
    cover: "/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp",
    url: "https://ai.bio.xyz/blog/introducing-bios",
    external: true,
  },
];
