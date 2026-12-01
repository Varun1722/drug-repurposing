"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { RefObject } from "react";

/**
 * Footer-local copy of the source's shared `useAnimationActivity` hook
 * (bundled `useInView` + `useReducedMotion`). The final-CTA visuals call it
 * with the DEFAULTS — IntersectionObserver `threshold: 0`, no `rootMargin` —
 * so the stage counts as "active" as soon as 1px of it is in the viewport
 * (NOT the `{ amount: 0.2 }` the pipeline unit uses).
 *
 *   active = inView && pageVisible && !reducedMotion
 *
 * Unit-local on purpose: cross-unit imports are not allowed.
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Live `prefers-reduced-motion: reduce`. `false` on the server / first paint. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => false,
  );
}

function subscribePageVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}

/** `!document.hidden`, live. `true` on the server / first paint. */
function usePageVisible(): boolean {
  return useSyncExternalStore(
    subscribePageVisibility,
    () => !document.hidden,
    () => true,
  );
}

export interface AnimationActivity {
  inView: boolean;
  pageVisible: boolean;
  reducedMotion: boolean;
  active: boolean;
}

export function useAnimationActivity(
  ref: RefObject<Element | null>,
): AnimationActivity {
  const [inView, setInView] = useState(false);
  const pageVisible = usePageVisible();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry) setInView(entry.isIntersecting);
      },
      { root: null, threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);

  return {
    inView,
    pageVisible,
    reducedMotion,
    active: inView && pageVisible && !reducedMotion,
  };
}
