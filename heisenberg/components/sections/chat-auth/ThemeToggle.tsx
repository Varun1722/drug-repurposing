"use client";

import { useLayoutEffect } from "react";
import { CHAT_AUTH, THEME_STORAGE_KEY } from "./content";
import { MoonIcon, SunIcon } from "./icons";

/**
 * Same rule as the boot script in ChatAuth: a stored choice wins, otherwise
 * follow the OS. Storage can throw (private mode, blocked site data).
 */
function prefersDark(): boolean {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (stored) return stored === "dark";
  } catch {
    /* fall through to the OS preference */
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Fixed bottom-left theme button (docs/specs/chat-auth.spec.md §1.4, §5.5).
 *
 * The `dark` class is owned by the DOM — the boot script and this button —
 * not by React state, so the `.chat-auth` wrapper carries
 * `suppressHydrationWarning` and nothing here renders a theme-dependent
 * className. Both icons are always rendered and switched with `dark:` CSS, so
 * there is no state-dependent flash.
 */
export function ThemeToggle() {
  // React does not execute an inline <script> it inserts on the client, so
  // after a soft (client-side) navigation to /login the boot script never runs.
  // Apply the same rule once on mount; idempotent on a hard load.
  useLayoutEffect(() => {
    if (prefersDark()) {
      document.querySelector(".chat-auth")?.classList.add("dark");
    }
  }, []);

  return (
    <button
      type="button"
      aria-label={CHAT_AUTH.themeToggleLabel}
      onClick={(event) => {
        const wrapper = event.currentTarget.closest(".chat-auth");
        if (!wrapper) return;
        const dark = !wrapper.classList.contains("dark");
        wrapper.classList.toggle("dark", dark);
        try {
          window.localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
        } catch {
          /* the toggle still works for this page view */
        }
      }}
      className="fixed bottom-6 left-6 z-20 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border/70 bg-background text-foreground transition-colors hover:bg-muted/40 dark:hover:bg-white/5"
    >
      <MoonIcon className="dark:hidden" />
      <SunIcon className="hidden dark:block" />
    </button>
  );
}
