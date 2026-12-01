"use client";

import { useEffect, useRef } from "react";
import { BIOS_SYMBOL_PATH } from "./symbolPath";

interface HeroSymbolProps {
  active: boolean;
  reducedMotion: boolean;
}

/**
 * Large rotating HOUSE-mark outline behind the headline. Two identical stroked
 * paths: a static base outline (`--glass-stage-muted` @ 0.55) and a glint
 * whose gradient is swept across by SMIL (`#bios-glance`, 3.6 s). The CSS spin
 * (`.hero-symbol-backdrop svg`, 200 s) lives in hero.css. SMIL is paused via
 * the SVG API whenever the hero is inactive.
 *
 * Unit-local on purpose: the shared `BiosMarkAnimated` strokes the base path
 * with `--color-bios-muted` (solid #939aa6) and never pauses its SMIL.
 */
export function HeroSymbol({ active, reducedMotion }: HeroSymbolProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (active && !reducedMotion) svg.unpauseAnimations();
    else svg.pauseAnimations();
  }, [active, reducedMotion]);

  return (
    <div
      aria-hidden="true"
      className="hero-symbol-backdrop pointer-events-none absolute inset-0 grid place-items-center"
    >
      <div
        className="absolute left-1/2 top-1/2 h-auto w-[88vw] lg:h-[84%] lg:w-auto"
        style={{
          aspectRatio: "29 / 32",
          transform: "translate(-45.4%, -50.3%)",
        }}
      >
        <svg
          ref={svgRef}
          aria-hidden="true"
          viewBox="0 0 29 32"
          fill="none"
          preserveAspectRatio="xMidYMid meet"
          className="h-full w-full"
          style={{ transformOrigin: "45.4% 50.3%" }}
        >
          <title>HOUSE symbol</title>
          <defs>
            <linearGradient id="bios-glance" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.38" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#ffffff" stopOpacity="1" />
              <stop offset="0.62" stopColor="#ffffff" stopOpacity="0" />
              <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
              <animateTransform
                attributeName="gradientTransform"
                type="translate"
                from="-1.2 -1.2"
                to="1.2 1.2"
                dur="3.6s"
                repeatCount="indefinite"
              />
            </linearGradient>
          </defs>
          <path
            d={BIOS_SYMBOL_PATH}
            stroke="var(--glass-stage-muted)"
            strokeOpacity="0.55"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
          <path
            d={BIOS_SYMBOL_PATH}
            stroke="url(#bios-glance)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
}
