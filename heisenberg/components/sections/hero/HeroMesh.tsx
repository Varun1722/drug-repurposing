"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MeshGradient } from "@paper-design/shaders-react";
import {
  bootstrapColors,
  loadHeroFieldSamples,
  sampleFieldMeshColors,
  type FieldSamples,
} from "./heroField";

/** rAF ticks closer together than this are skipped (~30 fps colour updates). */
const COLOR_TICK_MS = 33;

interface HeroMeshProps {
  active: boolean;
  reducedMotion: boolean;
}

/**
 * WebGL2 aurora: Paper Shaders `MeshGradient` whose 8 colours are recomputed
 * from the field PNG in a throttled rAF loop, drifting green -> blue -> green
 * over a 149.6 s cycle. `t` is seconds of *active* time (it freezes while the
 * hero is off-screen / the tab is hidden and resumes where it stopped).
 */
export function HeroMesh({ active, reducedMotion }: HeroMeshProps) {
  const [samples, setSamples] = useState<FieldSamples | null>(null);
  const [liveColors, setLiveColors] = useState<string[]>(() =>
    bootstrapColors(0),
  );
  const elapsedRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    loadHeroFieldSamples().then((s) => {
      if (!cancelled) setSamples(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Reduced motion: one static colour set at t = 0 (once the samples load).
  const staticColors = useMemo(
    () => sampleFieldMeshColors(0, samples),
    [samples],
  );

  useEffect(() => {
    if (reducedMotion || !active) return;
    let raf = 0;
    let prevNow = performance.now();
    let lastTick = -Infinity;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastTick < COLOR_TICK_MS) return;
      elapsedRef.current += Math.max(0, now - prevNow) / 1000;
      prevNow = lastTick = now;
      setLiveColors(sampleFieldMeshColors(elapsedRef.current, samples));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active, reducedMotion, samples]);

  return (
    <div
      data-hero-mesh="true"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-1"
    >
      <MeshGradient
        speed={active ? 0.6 : 0}
        colors={reducedMotion ? staticColors : liveColors}
        distortion={0.9}
        swirl={1}
        grainMixer={0}
        grainOverlay={0}
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}
