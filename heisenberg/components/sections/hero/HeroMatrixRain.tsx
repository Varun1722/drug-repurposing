"use client";

import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { HeroActivityContext } from "./useAnimationActivity";
import { loadHeroFieldSamples } from "./heroField";
import {
  detectTier,
  MatrixRain,
  MEDIUM,
  type TierConfig,
} from "./matrixRainEngine";

// The tier is sniffed once per page load (as in the source). SSR and the first
// hydration render use MEDIUM, then the real tier is picked up; this ordering is
// deliberate — streams are only rebuilt when the canvas size / clamped dpr
// change, so a HIGH machine at DPR <= 1.25 keeps a MEDIUM-built rain.
let clientTier: TierConfig | null = null;
const getClientTier = (): TierConfig => (clientTier ??= detectTier());
const getServerTier = (): TierConfig => MEDIUM;
const subscribeNever = () => () => {};

/**
 * Canvas-2D matrix rain + fog, mounted only when the device tier allows it
 * (not at <= 767px, not on weak / save-data devices). The wrapper's 24 s
 * opacity envelope is CSS (`.hero-matrix-morph`); this component owns the
 * canvas draw loop, which stops while the hero is inactive.
 */
export function HeroMatrixRain() {
  const cfg = useSyncExternalStore(subscribeNever, getClientTier, getServerTier);
  const { active } = useContext(HeroActivityContext);
  const [initialCfg] = useState(cfg);
  const enabled = cfg.enableMatrixRain;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<MatrixRain | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!enabled || !canvas) return;
    const engine = new MatrixRain(canvas, initialCfg);
    engineRef.current = engine;
    let cancelled = false;
    loadHeroFieldSamples().then((samples) => {
      if (!cancelled) engine.setSamples(samples);
    });
    const observer = new ResizeObserver(() => engine.resize());
    observer.observe(canvas);
    return () => {
      cancelled = true;
      observer.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
  }, [enabled, initialCfg]);

  useEffect(() => {
    engineRef.current?.setConfig(cfg);
  }, [cfg]);

  useEffect(() => {
    engineRef.current?.setActive(active);
  }, [active, enabled]);

  if (!enabled) return null;

  return (
    <div aria-hidden="true" className="hero-matrix-morph absolute inset-0">
      <canvas
        ref={canvasRef}
        data-animation-canvas="hero-matrix"
        aria-hidden="true"
        className="hero-matrix-rain pointer-events-none absolute inset-0 h-full w-full"
      />
      <div
        aria-hidden="true"
        className="hero-matrix-fog pointer-events-none absolute inset-0"
      />
    </div>
  );
}
