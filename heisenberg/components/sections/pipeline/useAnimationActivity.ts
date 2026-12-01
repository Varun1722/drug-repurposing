"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

/*
 * Unit-local port of the source's `useAnimationActivity(ref, { amount })`
 * (framer-motion `useInView` + `visibilitychange` + `useReducedMotion`):
 *
 *   active = inView && pageVisible && !reducedMotion
 *
 * - `inView`: IntersectionObserver on `ref`, non-`once` (flips back to false
 *   on scroll-away). "In view" means at least `amount` of the element's area
 *   is visible — measured on the source: false at 12px of a 59px box, true
 *   at 13px (≈0.2).
 * - `pageVisible`: `!document.hidden`.
 * - `reducedMotion`: `prefers-reduced-motion: reduce`; false during SSR /
 *   first render (like the source's useSyncExternalStore gate).
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const getReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;
const getServerReducedMotion = () => false;

export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion,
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
  { amount = 0 }: { amount?: number } = {},
): AnimationActivity {
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Entries arrive in time order; the last one is the current state.
        const entry = entries[entries.length - 1];
        setInView(
          entry.isIntersecting &&
            (amount <= 0 || entry.intersectionRatio >= amount),
        );
      },
      { threshold: amount },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, amount]);

  useEffect(() => {
    const sync = () => setPageVisible(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  return {
    inView,
    pageVisible,
    reducedMotion,
    active: inView && pageVisible && !reducedMotion,
  };
}
