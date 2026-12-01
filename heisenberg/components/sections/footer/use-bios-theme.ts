"use client";

import { useSyncExternalStore } from "react";

export type BiosTheme = "dark" | "light";

const STORAGE_KEY = "bios-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Replica of the source's `useBiosTheme()` (used only by the final-CTA
 * pentagon). It deliberately does NOT read `<html data-theme>` (the site is
 * permanently `data-theme="dark"`): it reads `localStorage["bios-theme"]`
 * ("light" | "dark") and otherwise `prefers-color-scheme`. The pre-hydration
 * state is "dark", so a light-OS visitor sees a one-frame switch — exactly as
 * on the source. It re-reads on the media query's `change`, on `storage`
 * events and on `data-theme` attribute mutations (the source's triggers).
 */
function readTheme(): BiosTheme {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    // localStorage can throw (blocked storage / privacy modes) — fall through.
  }
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(DARK_QUERY);
  mq.addEventListener("change", onChange);
  window.addEventListener("storage", onChange);
  const mo = new MutationObserver(onChange);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });
  return () => {
    mq.removeEventListener("change", onChange);
    window.removeEventListener("storage", onChange);
    mo.disconnect();
  };
}

export function useBiosTheme(): BiosTheme {
  return useSyncExternalStore(subscribe, readTheme, () => "dark");
}
