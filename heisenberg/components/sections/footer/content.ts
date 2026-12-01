/**
 * Verbatim copy + link data for the footer unit (docs/specs/footer.spec.md,
 * "Content (verbatim)"). Text is stored sentence-case exactly as the source
 * DOM has it; the uppercase look is CSS (`uppercase`), never a string change.
 *
 * Href mapping: routes the clone does not implement (`/developers`,
 * `/agent-harness-atlas`, `/contact`) point at the live site; `/` (HOUSE home)
 * and `/blog` are the clone's own routes, as is `/login` (the auth page,
 * docs/chat/RECON.md); absolute URLs stay verbatim.
 */

export interface FooterLinkItem {
  label: string;
  href: string;
  /** `target="_blank" rel="noreferrer"` — only the source's external links. */
  external?: boolean;
}

export const API_CTA = {
  ariaLabel: "Build with the HOUSE API",
  eyebrow: "Developers",
  heading: "Build with the HOUSE API",
  body: "Run deep research, literature search, and sandboxed data analysis over REST or MCP with a HOUSE API key. The agent skill documents every endpoint, tool, and workflow.",
  cta: { label: "Read the skill", href: "https://ai.bio.xyz/developers" },
} as const;

export const CLOSING_CTA = {
  ariaLabel: "Get started",
  /** Two lines joined by a literal `<br />` (no space, no sr-only copy). */
  heading: ["Bring medicines", "to patients faster"],
  cta: {
    label: "Try HOUSE",
    href: "/login",
  },
} as const;

export const PLATFORM_LINKS: readonly FooterLinkItem[] = [
  {
    label: "Vision",
    href: "https://ai.bio.xyz/blog/introducing-bios",
  },
  { label: "Blog", href: "/blog" },
  { label: "Atlas", href: "https://ai.bio.xyz/agent-harness-atlas" },
  { label: "Developers", href: "https://ai.bio.xyz/developers" },
  { label: "Contact", href: "https://ai.bio.xyz/contact" },
];

export const ECOSYSTEM_LINKS: readonly FooterLinkItem[] = [
  { label: "OpenLabs", href: "https://openlabs.bio.xyz", external: true },
  // Local auth page, same tab (not `external`): the source opens chat.bio.xyz in a new tab.
  { label: "HOUSE Chat", href: "/login" },
  { label: "OS Index", href: "https://index.bio.xyz", external: true },
];

export const FOOTER_BRAND = {
  homeLabel: "HOUSE home",
  homeHref: "/",
  byLabel: "by Bio",
  byHref: "https://bio.xyz",
} as const;

export const FOOTER_LEGAL = {
  copyright: "© 2026 BIO",
  /** U+00B7 middle dot, single spaces. */
  locations: "Berlin · Bengaluru",
} as const;
