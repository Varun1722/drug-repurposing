/**
 * Blog section copy — verbatim from docs/specs/blog.spec.md § Content.
 * One-off pixel clone, so the copy is co-located rather than schema-driven.
 *
 * Hrefs: the `/blog` listing is implemented locally (`viewAll`); the two
 * article routes (`/blog/<slug>`) are not, so the cards point at the live site.
 * `tag` is stored lowercase exactly as in the source DOM; the `uppercase`
 * class renders it as ANNOUNCEMENT.
 *
 * Also the single source of copy for the `/blog` listing page
 * (sections/blog-page): heading, intro and posts are read from here.
 */
export interface BlogPost {
  href: string;
  image: string;
  title: string;
  tag: string;
  excerpt: string;
}

export const BLOG = {
  heading: "Research notes and logs.",
  intro:
    "Papers, lab notebooks, features we shipped, and the things that didn't work.",
  viewAll: { label: "Blog", href: "/blog" },
  posts: [
    {
      href: "https://ai.bio.xyz/blog/designing-medicine-one-binder-at-a-time",
      // Local copy of the Sanity crop (rect=0,33,1600,840 → 1200×630).
      image: "/images/7149320dcf5263c11503130956a2f1f0fc05bef8-1600x905.webp",
      title: "Designing Medicine, One Binder at a Time",
      tag: "announcement",
      excerpt:
        "Announcing a pipeline that designs a therapeutic peptide binder in under an hour for under $7, and the autonomous robotic lab that synthesizes and validates those designs, closing the loop between idea and experiment.",
    },
    {
      href: "https://ai.bio.xyz/blog/introducing-bios",
      // Local copy of the Sanity crop (rect=0,28,1600,840 → 1200×630).
      // NOTE: the bytes are JPEG despite the .webp extension; browsers and
      // next/image sniff the real type, so it is used as-is.
      image: "/images/89332df488eb3584bbac5f92da929ff841a62a15-1600x896.webp",
      title: "Introducing HOUSE",
      tag: "announcement",
      excerpt:
        "Today we're launching HOUSE, a powerful AI Scientist. HOUSE coordinates specialized subagents for literature search and data analysis, planning and executing multi-step research workflows while you steer.",
    },
  ] satisfies BlogPost[],
} as const;
