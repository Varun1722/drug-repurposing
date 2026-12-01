/**
 * Colour engine shared by the hero mesh and the matrix rain.
 *
 * `/hero-matrix-field.png` is never painted: it is decoded into a 160x90
 * offscreen canvas and used purely as a colour lookup table. Both consumers
 * pull colours from it, push them toward HOUSE green, then drift them toward
 * blue on a slow 149.6 s sine (see docs/specs/hero.spec.md, Colors).
 */

export type Rgb = [number, number, number];

export interface FieldSamples {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const FIELD_W = 160;
const FIELD_H = 90;
const FIELD_URL = "/hero-matrix-field.png";

let samplesPromise: Promise<FieldSamples | null> | null = null;

/** Loads + decodes the colour field once; both mesh and rain share the result. */
export function loadHeroFieldSamples(): Promise<FieldSamples | null> {
  if (samplesPromise) return samplesPromise;
  samplesPromise = new Promise<FieldSamples | null>((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = FIELD_W;
        canvas.height = FIELD_H;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, FIELD_W, FIELD_H);
        const { data } = ctx.getImageData(0, 0, FIELD_W, FIELD_H);
        resolve({ data, width: FIELD_W, height: FIELD_H });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = FIELD_URL;
  });
  return samplesPromise;
}

const BLUE_TARGET: Rgb = [38, 92, 236];

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;

/** 0 ... 0.85, period 2π/0.042 = 149.6 s. */
export function blueAmount(t: number): number {
  return 0.85 * (0.5 + 0.5 * Math.sin(0.042 * t + 4.2));
}

/** Nearest sample of the 160x90 field, RGB only. */
function pixel(S: FieldSamples, u: number, v: number): Rgb {
  const x = Math.round(clamp(u, 0, 1) * (S.width - 1));
  const y = Math.round(clamp(v, 0, 1) * (S.height - 1));
  const i = (y * S.width + x) * 4;
  return [S.data[i], S.data[i + 1], S.data[i + 2]];
}

/** Pulls pale/desaturated samples toward HOUSE green (56,198,92). */
function greenShift([r, g, b]: Rgb, isTopEdge: boolean): Rgb {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const a = Math.min(
    1,
    Math.max(0, (mx + mn) / 2 / 255 - 0.45) *
      (1 - (mx === 0 ? 0 : (mx - mn) / mx)) *
      (isTopEdge ? 1.1 : 2.6),
  );
  let R = r + (56 - r) * a;
  let G = g + (198 - g) * a;
  let B = b + (92 - b) * a;
  if (isTopEdge) {
    G = Math.min(255, G + 12);
  } else {
    const m = Math.max(R, G, B);
    if (m > 210) {
      const k = 210 / m;
      R *= k;
      G *= k;
      B *= k;
    }
  }
  return [R, G, B];
}

export function lerpRgb(c: Rgb, to: Rgb, k: number): Rgb {
  return [
    c[0] + (to[0] - c[0]) * k,
    c[1] + (to[1] - c[1]) * k,
    c[2] + (to[2] - c[2]) * k,
  ];
}

/** Drift a colour toward the blue target by `k`. */
export function toBlue(c: Rgb, k: number): Rgb {
  return lerpRgb(c, BLUE_TARGET, k);
}

export function saturate([r, g, b]: Rgb, k: number): Rgb {
  const m = (r + g + b) / 3;
  return [
    clamp(m + (r - m) * k, 0, 255),
    clamp(m + (g - m) * k, 0, 255),
    clamp(m + (b - m) * k, 0, 255),
  ];
}

const hex2 = (v: number) => Math.round(v).toString(16).padStart(2, "0");
const toHex = ([r, g, b]: Rgb) => `#${hex2(r)}${hex2(g)}${hex2(b)}`;

const parseHex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const mixHex = (a: string, b: string, f: number): string => {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex([
    Math.round(A[0] + (B[0] - A[0]) * f),
    Math.round(A[1] + (B[1] - A[1]) * f),
    Math.round(A[2] + (B[2] - A[2]) * f),
  ]);
};

/** Eight fixed (x, y) sample points in the 160x90 field, in shader order. */
const MESH_POINTS: ReadonlyArray<readonly [number, number]> = [
  [0.5, 0.05],
  [0.16, 0.22],
  [0.46, 0.28],
  [0.74, 0.25],
  [0.3, 0.52],
  [0.62, 0.5],
  [0.4, 0.74],
  [0.5, 0.93],
];

/**
 * 4-colour palette used until the PNG is decoded (and if it fails to load).
 * Dark-theme palette: bg #050608, panel #1A1C20, warm #360B06, green #8EDC87,
 * blue #42A8D4.
 */
export function bootstrapColors(t: number): string[] {
  const o = 0.5 + 0.5 * Math.sin(0.125 * t + 2);
  const g = 0.22 + 0.28 * Math.sin(0.067 * t + 1.7);
  const bl = 0.12 + 0.2 * Math.sin(0.044 * t + 3.1);
  return [
    "#050608",
    mixHex("#1A1C20", "#360B06", 0.08 + 0.06 * o),
    mixHex("#1A1C20", "#8EDC87", g),
    mixHex("#8EDC87", "#42A8D4", bl + 0.15 * o),
  ];
}

/** The 8 mesh colours at `t` active seconds; `#rrggbb`, channels rounded. */
export function sampleFieldMeshColors(
  t: number,
  S: FieldSamples | null,
): string[] {
  if (!S) return bootstrapColors(t);
  const k = blueAmount(t);
  return MESH_POINTS.map(([x, y], n) => {
    const dx = 0.06 * Math.cos(0.08 * t + 1.3 * n);
    const dy = 0.045 * Math.sin(0.1 * t + 0.7 * n);
    const chroma = 1.62 + 0.12 * Math.sin(0.18 * t + n);
    const shifted = greenShift(pixel(S, x + dx, y + dy), n === 0);
    return toHex(saturate(toBlue(shifted, k), chroma));
  });
}

/** Rain colour sampler: field pixel -> green shift -> blue drift -> saturate. */
export function sampleStreakRgb(
  S: FieldSamples,
  u: number,
  v: number,
  time: number,
  chroma = 1.66,
): Rgb {
  return saturate(
    toBlue(greenShift(pixel(S, u, v), v < 0.12), blueAmount(time)),
    chroma,
  );
}
