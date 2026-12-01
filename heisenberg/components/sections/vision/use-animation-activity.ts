"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { RefObject } from "react";

/**
 * Native re-implementation of the source's shared `useAnimationActivity`
 * hook (bundled `useInView` + `useReducedMotion` from motion). Vision uses
 * the defaults: IntersectionObserver `threshold: 0`, no `rootMargin`,
 * `initial: false`.
 *
 *   active = inView && pageVisible && !reducedMotion
 *
 * Kept unit-local (Vision builder may not touch shared files); the pipeline /
 * footer-CTA units use the same hook with `{ amount: 0.2 }` — see the
 * build report's shared-file requests.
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

export interface AnimationActivityOptions {
  /** IntersectionObserver threshold (0 = any pixel visible). */
  amount?: number;
  /** IntersectionObserver rootMargin. */
  margin?: string;
  /** Initial in-view value before the observer reports. */
  initial?: boolean;
}

export interface AnimationActivity {
  inView: boolean;
  pageVisible: boolean;
  reducedMotion: boolean;
  active: boolean;
}

export function useAnimationActivity(
  ref: RefObject<Element | null>,
  { amount = 0, margin, initial = false }: AnimationActivityOptions = {},
): AnimationActivity {
  const [inView, setInView] = useState(initial);
  const pageVisible = usePageVisible();
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry) setInView(entry.isIntersecting);
      },
      { root: null, threshold: amount, rootMargin: margin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, amount, margin]);

  return {
    inView,
    pageVisible,
    reducedMotion,
    active: inView && pageVisible && !reducedMotion,
  };
}
