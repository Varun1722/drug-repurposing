/**
 * Pure geometry helpers: marker positions, curve path, reveal clip and
 * tooltip placement rules (docs/specs/legibility-curve.spec.md).
 */

import { MILESTONES, type Milestone } from "./content";

/** Number of columns on the milestone scale. */
export const SCALE_COLS = 90;

/** x position (%) of a column centre. */
export function markerX(col: number): number {
  return ((col + 0.5) / SCALE_COLS) * 100;
}

/** y position (%) for a curve level. */
export function markerY(level: number): number {
  return 12 + (1 - level) * 70;
}

/** Curve polyline; not clamped like the HTML markers. */
export function curvePath(milestones: readonly Milestone[] = MILESTONES): string {
  return milestones
    .map(
      (m, i) =>
        `${i === 0 ? "M" : "L"}${markerX(m.col).toFixed(2)} ${markerY(m.level).toFixed(2)}`,
    )
    .join(" ");
}

/**
 * Right inset (%) of the reveal clip for a selected column N. N >= 90
 * (nothing selected, or 2026) means fully revealed.
 */
export function revealInsetPct(revealCol: number): number {
  return revealCol >= SCALE_COLS ? 0 : (1 - (revealCol + 0.5) / SCALE_COLS) * 100;
}

export function insetClipPath(insetPct: number): string {
  return `inset(0 ${insetPct.toFixed(2)}% 0 0)`;
}

type Align = "left" | "center" | "right";

export type TooltipPlacement = {
  /** Tooltip positioner horizontal classes. */
  h: string;
  /** Tooltip positioner vertical classes. */
  v: string;
  /** Arrow horizontal classes. */
  ah: string;
  /** Arrow vertical classes + borders. */
  av: string;
};

const H_CLASSES: Record<Align, string> = {
  left: "left-[-6px]",
  center: "left-1/2 -translate-x-1/2",
  right: "right-[-6px]",
};

const AH_CLASSES: Record<Align, string> = {
  left: "left-[7px]",
  center: "left-1/2 -translate-x-1/2",
  right: "right-[7px]",
};

/** col < 14 -> left, col > 76 -> right, else centred; flip below when level > 0.62. */
export function tooltipPlacement(col: number, level: number): TooltipPlacement {
  const align: Align = col < 14 ? "left" : col > 76 ? "right" : "center";
  const flip = level > 0.62;
  return {
    h: H_CLASSES[align],
    v: flip ? "top-full mt-2.5" : "bottom-full mb-2.5",
    ah: AH_CLASSES[align],
    av: flip
      ? "bottom-full translate-y-[4px] border-l border-t"
      : "top-full -translate-y-[4px] border-b border-r",
  };
}
