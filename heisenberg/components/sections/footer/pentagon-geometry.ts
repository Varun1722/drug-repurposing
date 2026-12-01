/**
 * Pure geometry for the final-CTA pentagon (`cta-penta-*`), derived from the
 * generator formulas in docs/specs/footer.spec.md ("Pentagon SVG"). Every
 * number reproduces `docs/qa/sections/footer/svgs/0.svg`.
 */

export interface Point {
  x: number;
  y: number;
}

export const CENTER: Point = { x: 200, y: 200 };
export const RADIUS = 148;
const VERTEX_COUNT = 5;
const CURVE_BOW = 38;
/** Diamond (vertex "kite") half-diagonal, 7 * sqrt(2). */
const DIAMOND_LENGTH = 7 * Math.SQRT2;
const DIAMOND_HALF_WIDTH = 3.5;

export const FLOATER_COUNT = 8;

/** `.toFixed(2)` number formatting used by every path / polygon in the source. */
const f2 = (n: number): string => n.toFixed(2);
const pt = (p: Point): string => `${f2(p.x)} ${f2(p.y)}`;

/** Top vertex first, clockwise: θk = -π/2 + 2πk/5. */
export function pentagonVertices(): Point[] {
  return Array.from({ length: VERTEX_COUNT }, (_, k) => {
    const theta = -Math.PI / 2 + (2 * Math.PI * k) / VERTEX_COUNT;
    return {
      x: CENTER.x + RADIUS * Math.cos(theta),
      y: CENTER.y + RADIUS * Math.sin(theta),
    };
  });
}

/** Straight edge `k`: "M V[k] L V[k+1]". */
export function straightEdgePath(vertices: Point[], k: number): string {
  const a = vertices[k];
  const b = vertices[(k + 1) % VERTEX_COUNT];
  return `M ${pt(a)} L ${pt(b)}`;
}

/** S-shaped bowed curve `k`: "M V[k] C c1 c2 V[k+1]" (outward-normal bow). */
export function curvePath(vertices: Point[], k: number): string {
  const a = vertices[k];
  const b = vertices[(k + 1) % VERTEX_COUNT];
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const len = Math.hypot(ex, ey);
  let nx = -ey / len;
  let ny = ex / len;
  const mx = (a.x + b.x) / 2 - CENTER.x;
  const my = (a.y + b.y) / 2 - CENTER.y;
  if (nx * mx + ny * my < 0) {
    nx = -nx;
    ny = -ny;
  }
  const c1: Point = {
    x: a.x + ex / 3 + CURVE_BOW * nx,
    y: a.y + ey / 3 + CURVE_BOW * ny,
  };
  const c2: Point = {
    x: a.x + (ex * 2) / 3 - CURVE_BOW * nx,
    y: a.y + (ey * 2) / 3 - CURVE_BOW * ny,
  };
  return `M ${pt(a)} C ${pt(c1)} ${pt(c2)} ${pt(b)}`;
}

/** Four-point kite polygon at vertex `k`, pointing toward the centre. */
export function diamondPoints(vertices: Point[], k: number): string {
  const v = vertices[k];
  const phi = Math.atan2(CENTER.y - v.y, CENTER.x - v.x);
  const n = Math.cos(phi);
  const o = Math.sin(phi);
  const s = -o;
  const p0 = v;
  const p2: Point = {
    x: v.x + n * DIAMOND_LENGTH,
    y: v.y + o * DIAMOND_LENGTH,
  };
  const m: Point = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  const plus: Point = {
    x: m.x + DIAMOND_HALF_WIDTH * s,
    y: m.y + DIAMOND_HALF_WIDTH * n,
  };
  const minus: Point = {
    x: m.x - DIAMOND_HALF_WIDTH * s,
    y: m.y - DIAMOND_HALF_WIDTH * n,
  };
  return [p0, plus, p2, minus].map((p) => `${f2(p.x)},${f2(p.y)}`).join(" ");
}

export interface FloaterConfig {
  /** Index (0–4) of the curve the floater rides. */
  curve: number;
  /** Seconds for one trip along the curve. */
  dur: number;
  /** Seconds before the first trip starts (`1.35 * i`, unrounded like the source). */
  begin: number;
  /** `translate` keyframes of the perpendicular bob. */
  bobValues: string;
  /** Seconds for one bob cycle. */
  bobDur: number;
}

export function floaterConfig(i: number): FloaterConfig {
  const magnitude = 5 + (i % 4);
  const n = i % 2 === 1 ? -magnitude : magnitude;
  return {
    curve: i % VERTEX_COUNT,
    dur: Number((14 + (i % VERTEX_COUNT) * 2.2).toFixed(2)),
    begin: 1.35 * i,
    bobValues: `0,${-n}; 0,${n}; 0,${-n}`,
    bobDur: Number((2.6 + (i % 3) * 0.35).toFixed(2)),
  };
}
