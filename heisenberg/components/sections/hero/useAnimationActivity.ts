"use client";

import {
  createContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type RefObject,
} from "react";

/**
 * Animation activity gate, ported from the source's `useAnimationActivity`:
 *
 *   active = inView (IntersectionObserver, threshold 0 / "some")
 *          && pageVisible (!document.hidden)
 *          && !reducedMotion
 *
 * The owner writes `data-animation-active={active}` on its section; CSS pauses
 * animations under `[data-animation-active="false"]`, and JS canvases/SMIL/
 * WebGL stop their loops.
 *
 * Unit-local for now (see build-report "Shared-file requests"): other canvas
 * units (pipeline, footer) use the same hook in the source and can promote it
 * to clone/src/lib/.
 */

export interface AnimationActivity {
  inView: boolean;
  pageVisible: boolean;
  reducedMotion: boolean;
  active: boolean;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const mq = window.matchMedia(REDUCED_MOTION_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}
const getReducedMotion = () => window.matchMedia(REDUCED_MOTION_QUERY).matches;
const getServerReducedMotion = () => false;

function subscribeVisibility(onChange: () => void) {
  document.addEventListener("visibilitychange", onChange);
  return () => document.removeEventListener("visibilitychange", onChange);
}
const getPageVisible = () => !document.hidden;
const getServerPageVisible = () => true;

export function useAnimationActivity(
  ref: RefObject<Element | null>,
): AnimationActivity {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setInView(last.isIntersecting);
      },
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  // Server snapshot is `false`, so reduced motion only applies after hydration.
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerReducedMotion,
  );
  const pageVisible = useSyncExternalStore(
    subscribeVisibility,
    getPageVisible,
    getServerPageVisible,
  );

  return {
    inView,
    pageVisible,
    reducedMotion,
    active: inView && pageVisible && !reducedMotion,
  };
}

/** Lets deeply slotted children (the rain underlay) read the section's gate. */
export const HeroActivityContext = createContext<{
  active: boolean;
  reducedMotion: boolean;
}>({ active: false, reducedMotion: false });
