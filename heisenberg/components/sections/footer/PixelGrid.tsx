"use client";

import { useEffect, useRef } from "react";
import { createGridState, drawFrame } from "./pixel-grid-math";

/** rAF ticks closer together than this (ms) are skipped => ~30 fps cap. */
const MIN_FRAME_MS = 33;
const MAX_DPR = 2;

interface PixelGridProps {
  active: boolean;
  reducedMotion: boolean;
}

/**
 * Final-CTA ambient dot field + growth "bolts" on a 2D canvas. NOT
 * pointer-reactive (the canvas and its parents are `pointer-events-none` and
 * no pointer listeners exist). Runs its rAF loop only while `active`; when
 * inactive it paints one static frame at the last animation time, and under
 * reduced motion one static frame at t = 0.
 *
 * Backing store = round(cssSize * dpr), dpr = min(devicePixelRatio, 2); a
 * ResizeObserver re-sizes (which clears) and immediately redraws.
 */
export function PixelGrid({ active, reducedMotion }: PixelGridProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Animation clock (seconds) and bolt state persist across (de)activations.
  const clockRef = useRef(0);
  const stateRef = useRef(createGridState());

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let raf = 0;

    /** Backing-store size for the canvas' current CSS size and device pixel ratio. */
    const measure = () => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      return {
        cssW,
        cssH,
        dpr,
        bw: Math.round(cssW * dpr),
        bh: Math.round(cssH * dpr),
      };
    };

    /** Sync the backing store to CSS size x dpr, then draw at animation time `t`. */
    const paint = (t: number): void => {
      const { cssW, cssH, dpr, bw, bh } = measure();
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame(ctx, cssW, cssH, t, stateRef.current);
    };

    if (reducedMotion) {
      paint(0);
    } else if (!active) {
      paint(clockRef.current);
    } else {
      let last = performance.now();
      const loop = (now: number): void => {
        raf = requestAnimationFrame(loop);
        if (now - last < MIN_FRAME_MS) return;
        clockRef.current += (now - last) / 1000;
        last = now;
        paint(clockRef.current);
      };
      raf = requestAnimationFrame(loop);
    }

    // Resize: when the backing size (CSS size x dpr) changed, re-size it
    // (which clears) and redraw immediately at the current clock (t = 0 under
    // reduced motion). The initial observe() callback is a no-op because the
    // first paint already sized the store.
    const ro = new ResizeObserver(() => {
      const { bw, bh } = measure();
      if (canvas.width === bw && canvas.height === bh) return;
      paint(reducedMotion ? 0 : clockRef.current);
    });
    ro.observe(canvas);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [active, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      data-animation-canvas="closing-cta"
      aria-hidden="true"
      className="cc-pixel-grid pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
