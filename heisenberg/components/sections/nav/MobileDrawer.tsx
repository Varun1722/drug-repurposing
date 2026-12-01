import type { Ref } from "react";
import { DRAWER_CONTACT, DRAWER_LINKS } from "./content";
import { NavAnchor } from "./NavAnchor";

/**
 * `#mobile-nav` — mounted only while open, inside `div.tablet:hidden`.
 * Opaque #050608 panel under the bar (`top-[50px]`, no backdrop), one
 * 0.4s ease-out opacity fade on mount, no exit animation. Presentational:
 * open state / effects live in useMobileMenu.
 */
export function MobileDrawer({
  panelRef,
  onNavigate,
}: {
  panelRef: Ref<HTMLDivElement>;
  onNavigate: () => void;
}) {
  return (
    <div
      ref={panelRef}
      id="mobile-nav"
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 top-[50px] z-20 animate-fade-in overflow-y-auto bg-[#050608]"
    >
      <nav aria-label="Mobile" className="flex min-h-full flex-col px-6 pb-7 pt-9">
        <div className="flex flex-col">
          {DRAWER_LINKS.map((link) => (
            <NavAnchor
              key={link.href}
              href={link.href}
              onClick={onNavigate}
              className="group min-w-0 border-b border-white/10 py-4 font-display text-[clamp(1.875rem,8vw,2.75rem)] leading-[1.05] text-white outline-none transition-colors hover:text-white/70 focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
            >
              <span className="flex min-w-0 items-center justify-between gap-4">
                <span className="min-w-0 break-words">{link.label}</span>
                <span
                  aria-hidden="true"
                  className="font-mono text-body text-white/28 transition-transform group-hover:translate-x-1"
                >
                  /
                </span>
              </span>
            </NavAnchor>
          ))}
        </div>
        <div className="mt-auto pt-10">
          <p className="mb-3 font-mono text-label-mono uppercase text-white/35">
            Direct
          </p>
          <NavAnchor
            href={DRAWER_CONTACT.href}
            onClick={onNavigate}
            className="inline-flex h-11 w-full items-center justify-center rounded-full border border-white/20 px-5 font-mono text-label-mono uppercase text-white transition-colors hover:border-white hover:bg-white hover:text-black focus-visible:border-white focus-visible:bg-white focus-visible:text-black focus-visible:outline-none"
          >
            {DRAWER_CONTACT.label}
          </NavAnchor>
        </div>
      </nav>
    </div>
  );
}
