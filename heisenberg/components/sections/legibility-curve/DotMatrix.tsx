import { memo, type CSSProperties } from "react";
import { getCellMap, type CellConfig } from "./cells";
import { insetClipPath } from "./geometry";
import {
  STAR_CELL_MS,
  STAR_ROW_STAGGER_MS,
  type Star,
} from "./useShootingStars";

type Props = {
  config: CellConfig;
  /** Right inset (%) of the reveal clip applied to the overlay grid. */
  insetPct: number;
  stars: readonly Star[];
  /** Tween the clip (0.55s) — off under prefers-reduced-motion. */
  animateClip: boolean;
};

/**
 * BASE grid (in flow, never clipped) + OVERLAY grid (absolute, clipped by the
 * selected year's reveal). Both are decorative (`aria-hidden`).
 */
export const DotMatrix = memo(function DotMatrix({
  config,
  insetPct,
  stars,
  animateClip,
}: Props) {
  const { cols, rows, gapClass, radiusClass } = config;
  const { base, overlay } = getCellMap(config);
  const template = `repeat(${cols}, minmax(0, 1fr))`;
  const cellClass = `aspect-square w-full ${radiusClass}`;

  const starRows = new Map<number, number>();
  for (const star of stars) starRows.set(star.col, star.targetRow);

  return (
    <>
      <div
        className={`grid w-full ${gapClass}`}
        style={{ gridTemplateColumns: template }}
        aria-hidden="true"
      >
        {base.map((background, i) => (
          <span key={i} className={cellClass} style={{ background }} />
        ))}
      </div>
      <div
        className={`absolute inset-0 grid w-full ${gapClass}`}
        style={{
          gridTemplateColumns: template,
          clipPath: insetClipPath(insetPct),
          transition: animateClip
            ? "clip-path 0.55s cubic-bezier(0.4, 0, 0.2, 1)"
            : undefined,
        }}
        aria-hidden="true"
      >
        {overlay.map((background, i) => {
          const row = Math.floor(i / cols);
          const targetRow = starRows.get(i % cols);
          let style: CSSProperties | undefined;
          if (targetRow !== undefined && row >= targetRow) {
            style = {
              background,
              animation: `sci-shooting-star ${STAR_CELL_MS}ms ease-out ${(rows - 1 - row) * STAR_ROW_STAGGER_MS}ms 1 none`,
            };
          } else if (background !== undefined) {
            style = { background };
          }
          return <span key={i} className={cellClass} style={style} />;
        })}
      </div>
    </>
  );
});
