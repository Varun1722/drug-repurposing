"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Port of the source's `useAnimationActivity(ref)` (no options):
 *   active = inView && pageVisible && !reducedMotion
 * - inView: IntersectionObserver on the element itself (root: viewport,
 *   rootMargin: 0px, threshold: 0), re-toggling every time — not `once`.
 * - pageVisible: !document.hidden, updated on `visibilitychange`.
 * - reducedMotion: false through SSR/hydration, then the real
 *   `prefers-reduced-motion: reduce` value.
 */
function useAnimationActivity(ref: React.RefObject<HTMLElement | null>) {
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { root: null, threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  useEffect(() => {
    const onVisibility = () => setPageVisible(!document.hidden);
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReducedMotion(mql.matches);
    onChange();
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return inView && pageVisible && !reducedMotion;
}

/**
 * The blinking `▍` (U+258D) after the terminal command — the only client
 * component in the section. The blink itself is pure CSS (`.bento-caret` in
 * more-tools.css); this only flips `data-animation-active`, which pauses the
 * animation (without resetting it) while the caret is off-screen, the tab is
 * hidden, or the user prefers reduced motion. SSR + first client render: "false".
 */
export function CommandCaret() {
  const ref = useRef<HTMLSpanElement>(null);
  const active = useAnimationActivity(ref);

  return (
    <span
      ref={ref}
      data-animation-active={active}
      className="bento-caret ml-1 inline-block -translate-y-px text-[var(--de-fg)]"
    >
      ▍
    </span>
  );
}
