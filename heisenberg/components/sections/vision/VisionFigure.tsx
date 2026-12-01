"use client";

import { useEffect, useRef } from "react";
import type { AnimationItem } from "lottie-web";
import { LOTTIE_SRC, type FigureVariant } from "./content";
import { useAnimationActivity } from "./use-animation-activity";

interface VisionFigureProps {
  variant: FigureVariant;
  /** Row title — becomes the Lottie host's `aria-label` (no `role`, as in the source). */
  label: string;
}

/** One fetch per Lottie file; lottie-web mutates the data it is given, so callers clone. */
const dataCache = new Map<FigureVariant, Promise<unknown>>();

function loadData(variant: FigureVariant): Promise<unknown> {
  let pending = dataCache.get(variant);
  if (!pending) {
    pending = fetch(LOTTIE_SRC[variant]).then((res) => {
      if (!res.ok) throw new Error(`Lottie ${variant}: HTTP ${res.status}`);
      return res.json();
    });
    // A failed load must be retryable on the next mount.
    pending.catch(() => dataCache.delete(variant));
    dataCache.set(variant, pending);
  }
  return pending;
}

/**
 * The 84px (72px < 800) animated tile. Structure and behaviour per
 * docs/specs/vision.spec.md:
 *
 *   div[data-animation-active]  <- IntersectionObserver target (threshold 0, no margin)
 *     div[aria-label]           <- lottie-web container
 *       svg                     <- same-size placeholder until lottie mounts,
 *                                  then lottie-web's own svg
 *
 * - Lottie is client-only (dynamic import of the SVG-only `lottie_light`
 *   build inside an effect), `autoplay: false`, played/paused by
 *   `active = inView && pageVisible && !reducedMotion`. Pause keeps the frame;
 *   play resumes from it. Reduced motion never plays (frame 0 stays).
 * - The placeholder svg (viewBox/width/height identical to lottie-web's
 *   output) gives the `auto` third grid track at >= 800px its intrinsic
 *   width before Lottie mounts, so the row never collapses to 0px / 88px.
 * - `loop: !reducedMotion` in the source is equivalent to `loop: true` here:
 *   under reduced motion the animation is never played, and the effect is not
 *   re-run when the preference flips (which would tear the svg down).
 */
export function VisionFigure({ variant, label }: VisionFigureProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const animRef = useRef<AnimationItem | null>(null);
  const activeRef = useRef(false);

  const { active } = useAnimationActivity(wrapRef);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let anim: AnimationItem | undefined;

    const sync = () => {
      if (activeRef.current) anim?.play();
      else anim?.pause();
    };

    Promise.all([import("lottie-web/build/player/lottie_light"), loadData(variant)])
      .then(([lottieModule, data]) => {
        if (cancelled) return;
        // Drop the placeholder svg, then let lottie-web take over the host.
        host.replaceChildren();
        anim = lottieModule.default.loadAnimation({
          container: host,
          renderer: "svg",
          loop: true,
          autoplay: false,
          animationData: structuredClone(data),
        });
        animRef.current = anim;
        if (anim.isLoaded) sync();
        else anim.addEventListener("DOMLoaded", sync);
      })
      .catch((err: unknown) => {
        // Graceful degradation: the placeholder stays, layout is unaffected.
        console.error("[Vision] Lottie failed to load", err);
      });

    return () => {
      cancelled = true;
      animRef.current = null;
      anim?.destroy();
    };
  }, [variant]);

  useEffect(() => {
    activeRef.current = active;
    if (active) animRef.current?.play();
    else animRef.current?.pause();
  }, [active]);

  return (
    <div
      ref={wrapRef}
      data-animation-active={active ? "true" : "false"}
      className="size-full"
    >
      <div ref={hostRef} aria-label={label} className="size-full">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 208 208"
          width={208}
          height={208}
          preserveAspectRatio="xMidYMid meet"
          style={{ width: "100%", height: "100%" }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
