"use client";

import { MobileDrawer } from "./MobileDrawer";
import { useMobileMenu } from "./useMobileMenu";

/**
 * The nav's only client island: `div.tablet:hidden` holding the 50x50
 * hamburger button and (while open) the drawer as its next sibling. The
 * drawer lives inside this `tablet:hidden` wrapper on purpose — that is
 * why, as in the source, it disappears at >=800px while the state stays
 * open.
 */
export function MobileMenu() {
  const { open, close, toggle, buttonRef, panelRef } = useMobileMenu();

  return (
    <div className="tablet:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-nav"
        onClick={toggle}
        className="relative z-30 flex h-[50px] w-[50px] shrink-0 items-center justify-center text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0a0a]"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden="true"
        >
          {open ? (
            <>
              <line x1="5" y1="5" x2="15" y2="15" />
              <line x1="15" y1="5" x2="5" y2="15" />
            </>
          ) : (
            <>
              <line x1="3" y1="6" x2="17" y2="6" />
              <line x1="3" y1="10" x2="17" y2="10" />
              <line x1="3" y1="14" x2="17" y2="14" />
            </>
          )}
        </svg>
      </button>
      {open ? <MobileDrawer panelRef={panelRef} onNavigate={close} /> : null}
    </div>
  );
}
