import Link from "next/link";
import type { ComponentProps } from "react";

type NavAnchorProps = Omit<ComponentProps<"a">, "href"> & { href: string };

/**
 * The source renders in-app hrefs with `next/link` (client-side route +
 * hash navigation, native smooth scroll) and everything else as a plain
 * `<a>` with no `target`/`rel`. Same split here.
 */
export function NavAnchor({ href, ...props }: NavAnchorProps) {
  if (href.startsWith("/")) {
    return <Link href={href} {...props} />;
  }
  return <a href={href} {...props} />;
}
