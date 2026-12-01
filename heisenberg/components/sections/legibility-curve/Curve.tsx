import { memo } from "react";
import { MILESTONES } from "./content";
import { curvePath, insetClipPath, markerX, markerY } from "./geometry";

type Props = {
  insetPct: number;
  animateClip: boolean;
};

/**
 * Curve + drop lines, wiping in at load (`.sci-timeline-reveal`). The inner
 * wrapper's clip mirrors the overlay grid's selected-year reveal. The path is
 * NOT clamped like the HTML markers.
 */
export const Curve = memo(function Curve({ insetPct, animateClip }: Props) {
  return (
    <div className="sci-timeline-reveal pointer-events-none absolute inset-0 z-10">
      <div
        className="h-full w-full"
        style={{
          clipPath: insetClipPath(insetPct),
          transition: animateClip
            ? "clip-path 0.55s cubic-bezier(0.4, 0, 0.2, 1)"
            : undefined,
        }}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="h-full w-full overflow-visible"
          aria-hidden="true"
        >
          {MILESTONES.map((m) => {
            const x = markerX(m.col);
            return (
              <line
                key={m.year}
                className="sci-dropline"
                x1={x}
                y1={markerY(m.level)}
                x2={x}
                y2={100}
                strokeWidth={1}
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          <path
            className="sci-key-line"
            d={curvePath()}
            fill="none"
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>
  );
});
