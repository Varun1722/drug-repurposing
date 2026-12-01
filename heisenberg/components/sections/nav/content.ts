/**
 * Nav copy + hrefs, verbatim from docs/specs/nav.spec.md (Content section).
 *
 * Routes the clone doesn't implement (/agent-harness-atlas, /developers,
 * /contact) point at the live site; `/blog` is implemented locally
 * (src/app/blog); in-page anchors keep the source's `/#…` form (`#hardware`
 * is deliberately not built). The "Try HOUSE" CTA goes to the local auth page
 * (`/login`, src/app/login) — the live site's chat.bio.xyz root shows that same
 * login screen to a logged-out visitor.
 */
export type NavItem = { readonly label: string; readonly href: string };

export const NAV_LINKS: readonly NavItem[] = [
  { label: "Software", href: "/#software" },
  { label: "Research Agent", href: "/#how-it-works" },
  { label: "Blog", href: "/blog" },
  { label: "Developers", href: "https://ai.bio.xyz/developers" },
  { label: "Contact", href: "https://ai.bio.xyz/contact" },
];

/** Drawer rows: the same list minus "Contact" (rendered as the bottom pill). */
export const DRAWER_LINKS: readonly NavItem[] = NAV_LINKS.slice(0, NAV_LINKS.length - 1);

export const DRAWER_CONTACT: NavItem = NAV_LINKS[NAV_LINKS.length - 1];

export const NAV_CTA: NavItem = {
  label: "Try HOUSE",
  href: "/login",
};
