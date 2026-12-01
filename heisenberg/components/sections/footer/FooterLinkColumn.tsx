import type { FooterLinkItem } from "./content";

/** Identical on all 8 footer text links in the source. */
const LINK_CLASS =
  "inline-flex min-h-8 items-center font-mono text-body text-fg-secondary transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-bg";

interface FooterLinkColumnProps {
  label: string;
  links: readonly FooterLinkItem[];
}

/** `<nav aria-label>` + uppercase mono `<p>` label + `<ul>` of links (used for Platform and Ecosystem). */
export function FooterLinkColumn({ label, links }: FooterLinkColumnProps) {
  return (
    <nav aria-label={label} className="flex flex-col">
      <p className="font-mono text-label-mono uppercase tracking-[0.14em] text-fg-muted">
        {label}
      </p>
      <ul className="mt-4 flex flex-col gap-2">
        {links.map((link) => (
          <li key={link.label}>
            {link.external ? (
              <a
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className={LINK_CLASS}
              >
                {link.label}
              </a>
            ) : (
              <a href={link.href} className={LINK_CLASS}>
                {link.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
