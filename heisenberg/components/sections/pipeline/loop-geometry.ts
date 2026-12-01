/*
 * Geometry of the iterative-loop outline, in canvas CSS px.
 *
 * The path is the dashed rounded rectangle inset by half the stroke width
 * (`INSET`), walked CLOCKWISE starting at the beginning of the top straight
 * (just after the top-left corner). Ported from the source's
 * PipelineLoopCirculation module (docs/specs/pipeline.spec.md, "Canvas
 * drawing"). Reference values @913x59: pt(0) = (6, 0.625),
 * pt(topFrac) = (907, 0.625), total ≈ 1929.77, topFrac ≈ 0.46693.
 */

export const STROKE_WIDTH = 1.25;
export const INSET = 0.625;
const MAX_RADIUS = 5.375;
const HALF_PI = Math.PI / 2;

export interface Geom {
  w: number;
  h: number;
  rad: number;
  topLen: number;
  vertLen: number;
  total: number;
  /** Fraction of the perimeter taken by the top straight run. */
  topFrac: number;
}

export interface Pt {
  x: number;
  y: number;
}

export function geom(w: number, h: number): Geom {
  const rad = Math.min(MAX_RADIUS, (w - 1.25) / 2 - 0.5, (h - 1.25) / 2 - 0.5);
  const topLen = Math.max(0, w - 1.25 - 2 * rad);
  const vertLen = Math.max(0, h - 1.25 - 2 * rad);
  const total = 2 * topLen + 2 * vertLen + HALF_PI * rad * 4;
  const topFrac = total > 0 ? topLen / total : 0.4;
  return { w, h, rad, topLen, vertLen, total, topFrac };
}

/** Point at fraction `t` (wrapped into [0,1)) of the perimeter. */
export function pointAt(t: number, g: Geom, out: Pt = { x: 0, y: 0 }): Pt {
  const { w, h, rad, topLen, vertLen, total } = g;
  const R = w - INSET;
  const B = h - INSET;
  const arc = HALF_PI * rad;
  let d = (((t % 1) + 1) % 1) * total;

  if (d <= topLen) {
    out.x = INSET + rad + d;
    out.y = INSET;
    return out;
  }
  d -= topLen;
  if (d <= arc) {
    const ang = -HALF_PI + (d / arc) * HALF_PI;
    out.x = R - rad + Math.cos(ang) * rad;
    out.y = INSET + rad + Math.sin(ang) * rad;
    return out;
  }
  d -= arc;
  if (d <= vertLen) {
    out.x = R;
    out.y = INSET + rad + d;
    return out;
  }
  d -= vertLen;
  if (d <= arc) {
    const ang = (d / arc) * HALF_PI;
    out.x = R - rad + Math.cos(ang) * rad;
    out.y = B - rad + Math.sin(ang) * rad;
    return out;
  }
  d -= arc;
  if (d <= topLen) {
    out.x = R - rad - d;
    out.y = B;
    return out;
  }
  d -= topLen;
  if (d <= arc) {
    const ang = HALF_PI + (d / arc) * HALF_PI;
    out.x = INSET + rad + Math.cos(ang) * rad;
    out.y = B - rad + Math.sin(ang) * rad;
    return out;
  }
  d -= arc;
  if (d <= vertLen) {
    out.x = INSET;
    out.y = B - rad - d;
    return out;
  }
  d -= vertLen;
  const ang = Math.PI + (d / arc) * HALF_PI;
  out.x = INSET + rad + Math.cos(ang) * rad;
  out.y = INSET + rad + Math.sin(ang) * rad;
  return out;
}
