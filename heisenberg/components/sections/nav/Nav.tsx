import { BiosWordmark } from "@/components/icons";
import { NAV_CTA, NAV_LINKS } from "./content";
import { MobileMenu } from "./MobileMenu";
import { NavAnchor } from "./NavAnchor";

/**
 * `#hero > nav` — fixed 50px top bar (static #0a0a0a fill, no scroll state).
 * Full architecture, exact classes and copy per docs/specs/nav.spec.md.
 * Server component; the only client island is <MobileMenu /> (hamburger +
 * drawer, `<800px` only). The hamburger/link flip is `tablet:` (800px),
 * not `lg:`. Layout quirks that fall out of these class strings — "Research
 * Agent" wrapping at 800–959 / 1024–1095px and the CTA clipping at 800–876 /
 * 1024–1028px — are source behaviour and intentionally preserved.
 */
export function Nav() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 top-0 z-30 h-[50px] bg-[#0a0a0a] shadow-[inset_0_-1px_0_rgba(255,255,255,0.1)]"
    >
      <div className="relative mx-auto flex h-full w-full items-center tablet:max-w-[1440px]">
        <div className="flex h-full items-center divide-x divide-white/10">
          <NavAnchor
            href="/"
            aria-label="HOUSE home"
            className="flex h-full items-center gap-2.5 pr-6 pl-3 text-white tablet:pl-8 lg:pl-4"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-8 w-auto" />
            <BiosWordmark />
          </NavAnchor>
          <div className="hidden h-full items-center divide-x divide-white/10 tablet:flex">
            {NAV_LINKS.map((link) => (
              <NavAnchor
                key={link.href}
                href={link.href}
                className="flex h-full items-center px-3 font-mono text-body text-white transition-colors hover:bg-white/[0.07] focus-visible:bg-white/[0.07] focus-visible:outline-none lg:px-6"
              >
                {link.label}
              </NavAnchor>
            ))}
          </div>
        </div>
        <div className="ml-auto flex h-full min-w-0 items-center tablet:pr-8 lg:pr-4">
          <NavAnchor
            href={NAV_CTA.href}
            className="flex h-full shrink-0 items-center justify-center bg-[#edecec] px-5 font-mono text-label-mono text-[#13120a] transition-[filter] duration-150 hover:brightness-[1.08] phone:text-body"
          >
            {NAV_CTA.label}
          </NavAnchor>
        </div>
        <MobileMenu />
      </div>
    </nav>
  );
}
