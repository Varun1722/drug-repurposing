"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Open state + the side effects the source's drawer has while open
 * (measured, docs/specs/nav.spec.md "Drawer side effects"):
 *  - `document.body.style.overflow = "hidden"` (inline, released on every
 *    close path; `<html>` untouched)
 *  - focus moves to the FIRST drawer link on open
 *  - document-level Escape closes, from any focus location
 *  - Tab / Shift+Tab are trapped among the drawer's links (the hamburger,
 *    logo and "Try HOUSE" are not in the cycle)
 *  - focus returns to the hamburger on every close
 *
 * Deliberately NOT present (source has none): resize/matchMedia auto-close
 * (so the scroll lock persists if resized to >=800px while open), inert
 * siblings, scroll-position handling, exit animation.
 */
export function useMobileMenu() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  useEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    document.body.style.overflow = "hidden";
    panelRef.current?.querySelector<HTMLAnchorElement>("a")?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const items = panel.querySelectorAll<HTMLAnchorElement>("a[href]");
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = active instanceof Node && panel.contains(active);
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else if (!inside || active === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKeyDown);
      button?.focus();
    };
  }, [open]);

  return { open, close, toggle, buttonRef, panelRef };
}
