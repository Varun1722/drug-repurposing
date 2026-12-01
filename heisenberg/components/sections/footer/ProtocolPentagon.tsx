"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  FLOATER_COUNT,
  curvePath,
  diamondPoints,
  floaterConfig,
  pentagonVertices,
  straightEdgePath,
} from "./pentagon-geometry";
import { useBiosTheme, type BiosTheme } from "./use-bios-theme";

/**
 * Final-CTA "protocol pentagon" (ids `${idPrefix}-glance`,
 * `${idPrefix}-curve-0..4`). Pure SMIL: the outer group rotates 360deg / 240s,
 * 8 one-pixel floaters ride the 5 bowed edges, 5 node ripples pulse, and a
 * gradient "glance" sweeps the straight edges every 3.6s. No JS runs per
 * frame — React only pauses/unpauses the SVG timeline while the stage is
 * off-screen / tab hidden / reduced-motion.
 *
 * Reduced motion: the source omits every `<animate*>` element and all
 * floaters (a static figure), so this does too.
 */

const GREEN_9 = "rgba(142, 220, 135,0.9)";
const GREEN_65 = "rgba(142, 220, 135,0.65)";
const GREEN_5 = "rgba(142, 220, 135,0.5)";

interface Palette {
  stroke: string;
  curveOpacity: number;
  edgeOpacity: number;
  glance: string;
}

/** Selected by the source's theme hook (see use-bios-theme.ts), not data-theme. */
const PALETTES: Record<BiosTheme, Palette> = {
  dark: {
    stroke: "#939AA6",
    curveOpacity: 0.35,
    edgeOpacity: 0.5,
    glance: "#ffffff",
  },
  light: {
    stroke: "#3d3d3d",
    curveOpacity: 0.42,
    edgeOpacity: 0.48,
    glance: "#0a0a0a",
  },
};

interface ProtocolPentagonProps {
  active: boolean;
  reducedMotion: boolean;
  idPrefix?: string;
  svgClassName?: string;
}

export function ProtocolPentagon({
  active,
  reducedMotion,
  idPrefix = "bios-penta",
  svgClassName,
}: ProtocolPentagonProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const theme = useBiosTheme();
  const palette = PALETTES[theme];
  const animate = !reducedMotion;

  const geometry = useMemo(() => {
    const vertices = pentagonVertices();
    const indices = Array.from({ length: vertices.length }, (_, k) => k);
    return {
      vertices,
      curves: indices.map((k) => curvePath(vertices, k)),
      edges: indices.map((k) => straightEdgePath(vertices, k)),
      diamonds: indices.map((k) => diamondPoints(vertices, k)),
      floaters: Array.from({ length: FLOATER_COUNT }, (_, i) =>
        floaterConfig(i),
      ),
    };
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (active && !reducedMotion) svg.unpauseAnimations();
    else svg.pauseAnimations();
  }, [active, reducedMotion]);

  const glanceId = `${idPrefix}-glance`;
  const curveId = (k: number) => `${idPrefix}-curve-${k}`;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 400 400"
      fill="none"
      preserveAspectRatio="xMidYMid meet"
      className={svgClassName}
    >
      <defs>
        <linearGradient id={glanceId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={palette.glance} stopOpacity="0" />
          <stop offset="0.38" stopColor={palette.glance} stopOpacity="0" />
          <stop offset="0.5" stopColor={palette.glance} stopOpacity="0.9" />
          <stop offset="0.62" stopColor={palette.glance} stopOpacity="0" />
          <stop offset="1" stopColor={palette.glance} stopOpacity="0" />
          {animate && (
            <animateTransform
              attributeName="gradientTransform"
              type="translate"
              from="-1.2 -1.2"
              to="1.2 1.2"
              dur="3.6s"
              repeatCount="indefinite"
            />
          )}
        </linearGradient>
        {geometry.curves.map((d, k) => (
          <path key={k} id={curveId(k)} d={d} />
        ))}
      </defs>
      <g>
        {animate && (
          <animateTransform
            attributeName="transform"
            type="rotate"
            from="0 200 200"
            to="360 200 200"
            dur="240s"
            repeatCount="indefinite"
          />
        )}
        {/* 5 bowed edges */}
        {geometry.curves.map((d, k) => (
          <path
            key={k}
            d={d}
            stroke={palette.stroke}
            strokeOpacity={palette.curveOpacity}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {/* 8 floaters riding the bowed edges (omitted when motion is reduced) */}
        {animate &&
          geometry.floaters.map((fl, i) => (
            <g key={i}>
              <animateMotion
                dur={`${fl.dur}s`}
                repeatCount="indefinite"
                rotate="auto"
                begin={`${fl.begin}s`}
              >
                <mpath href={`#${curveId(fl.curve)}`} />
              </animateMotion>
              <g>
                <animateTransform
                  attributeName="transform"
                  type="translate"
                  values={fl.bobValues}
                  dur={`${fl.bobDur}s`}
                  repeatCount="indefinite"
                />
                <rect x="-0.5" y="-0.5" width="1" height="1" fill={GREEN_9} />
              </g>
            </g>
          ))}
        {/* 5 straight edges */}
        {geometry.edges.map((d, k) => (
          <path
            key={k}
            d={d}
            stroke={palette.stroke}
            strokeOpacity={palette.edgeOpacity}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        ))}
        {/* 5 "glance" overlays on the same straight edges */}
        {geometry.edges.map((d, k) => (
          <path
            key={k}
            d={d}
            stroke={`url(#${glanceId})`}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        ))}
        {/* 5 vertex kites */}
        {geometry.diamonds.map((points, k) => (
          <polygon
            key={k}
            points={points}
            stroke={GREEN_65}
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
            fill="none"
          />
        ))}
        {/* 5 nodes: dot + pulse ripple */}
        {geometry.vertices.map((v, k) => (
          <g key={k}>
            <circle cx={v.x} cy={v.y} r="2.4" fill={GREEN_9} />
            <circle
              cx={v.x}
              cy={v.y}
              r="6"
              stroke={GREEN_5}
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            >
              {animate && (
                <>
                  <animate
                    attributeName="r"
                    values="4;9;4"
                    dur="4.5s"
                    begin={`${0.9 * k}s`}
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="stroke-opacity"
                    values="0.55;0;0.55"
                    dur="4.5s"
                    begin={`${0.9 * k}s`}
                    repeatCount="indefinite"
                  />
                </>
              )}
            </circle>
          </g>
        ))}
      </g>
    </svg>
  );
}
