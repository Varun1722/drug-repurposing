import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 799.98px)";

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getSnapshot() {
  return window.matchMedia(QUERY).matches;
}

/**
 * True below 800px. The source swaps the dot-matrix config via a JS media
 * query (not CSS), so the DOM differs (90x10 vs 44x18 cells). SSR and the
 * first client render are always `false` (desktop config); the phone config
 * takes over right after hydration.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
