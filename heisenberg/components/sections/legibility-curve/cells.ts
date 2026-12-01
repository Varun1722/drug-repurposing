/**
 * Pure generator for the two stacked dot-matrix grids (BASE + OVERLAY).
 * Fully algorithmic and independent of the selected year — see
 * docs/specs/legibility-curve.spec.md ("Static cell map") and the reference
 * fixture docs/qa/assets/legibility-curve/cells.json.
 *
 * Row 0 is the TOP row; row-major index = row * cols + col.
 */

export type CellConfig = {
  cols: number;
  rows: number;
  /** Growth constant of the exponential column-height curve. */
  K: number;
  /** Tailwind gap utility (literal so the scanner sees it). */
  gapClass: string;
  /** Tailwind radius utility (literal so the scanner sees it). */
  radiusClass: string;
};

/** >= 800px (also the SSR / first-paint config at every width). */
export const DESKTOP_CONFIG: CellConfig = {
  cols: 90,
  rows: 10,
  K: 7.5,
  gapClass: "gap-[6px]",
  radiusClass: "rounded-[1px]",
};

/** <= 799.98px, applied after mount via matchMedia. */
export const PHONE_CONFIG: CellConfig = {
  cols: 44,
  rows: 18,
  K: 6.4,
  gapClass: "gap-px",
  radiusClass: "rounded-[2px]",
};

export type Level = 0 | 1 | 2 | 3 | 4;

/** Cell background per level (0 = none). */
export const LEVEL_COLORS: Record<Exclude<Level, 0>, string> = {
  1: "rgba(24, 58, 22, 0.92)",
  2: "rgba(36, 82, 34, 0.94)",
  3: "rgba(72, 138, 68, 0.82)",
  4: "#8edc87",
};

export const EMPTY_CELL_BACKGROUND = "var(--sci-activity-empty)";

/** Deterministic pseudo-random noise, identical on every load. */
export function noise(row: number, col: number): number {
  return Math.abs(43758.5453 * Math.sin(12.9898 * row + 78.233 * col)) % 1;
}

/** Column index mapped onto the 0..89 scale used by milestone columns. */
export function columnWeight(config: CellConfig, col: number): number {
  return config.cols === 90 ? col : (col / (config.cols - 1)) * 89;
}

/** Bar height of a column, in cells (0 = no fill). */
export function columnHeight(config: CellConfig, col: number): number {
  const w = columnWeight(config, col);
  return Math.round(
    ((Math.exp((w / 89) * config.K) - 1) / (Math.exp(config.K) - 1)) *
      config.rows,
  );
}

/** Overlay level of a cell. */
export function overlayLevel(
  config: CellConfig,
  row: number,
  col: number,
  height: number,
): Level {
  const b = noise(row, col);
  const n = config.rows - 1 - row; // 0 = bottom row
  if (n >= height) return b > 0.985 ? 1 : 0;
  const s = height - 1 - n; // 0 = top cell of this column's fill
  if (s === 0) return 4;
  if (s === 1) return b > 0.55 ? 4 : 3;
  if (s === 2) return 3;
  if (s === 3) return b > 0.4 ? 2 : 1;
  return b > 0.75 ? 2 : 1;
}

/** Base-layer cell background. */
export function baseBackground(row: number, col: number): string {
  return noise(row, col) > 0.985 ? LEVEL_COLORS[1] : EMPTY_CELL_BACKGROUND;
}

export type CellMap = {
  /** Base-layer background per cell (always set). */
  base: readonly string[];
  /** Overlay-layer background per cell (undefined = no style attribute). */
  overlay: readonly (string | undefined)[];
  /** Column heights (cells). */
  heights: readonly number[];
};

const cache = new Map<CellConfig, CellMap>();

/** Memoised per config; the maps never change. */
export function getCellMap(config: CellConfig): CellMap {
  const hit = cache.get(config);
  if (hit) return hit;
  const { cols, rows } = config;
  const heights = Array.from({ length: cols }, (_, c) => columnHeight(config, c));
  const base: string[] = [];
  const overlay: (string | undefined)[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      base.push(baseBackground(r, c));
      const level = overlayLevel(config, r, c, heights[c]);
      overlay.push(level === 0 ? undefined : LEVEL_COLORS[level]);
    }
  }
  const map: CellMap = { base, overlay, heights };
  cache.set(config, map);
  return map;
}
