/**
 * Pure maths + frame renderer for the final-CTA `canvas.cc-pixel-grid`.
 * Ported 1:1 from the pseudocode in docs/specs/footer.spec.md ("Canvas
 * mechanism"); the dot-field formula was verified on the source pixel-for-pixel
 * at t = 0. Randomness (growth "bolts") is injected so the module is testable.
 *
 * Everything is drawn as 1x1 CSS-px `fillRect`s in `rgba(142, 220, 135, a)`,
 * one full clear + redraw per frame. Coordinates are CSS px (the caller sets a
 * `setTransform(dpr, 0, 0, dpr, 0, 0)`).
 */

export const GREEN_RGB = "142, 220, 135";
/** Dark-theme peaks (the light-theme 0.15 / 0.2025 are unreachable on the source). */
export const NOISE_PEAK = 0.1;
export const BOLT_PEAK = 0.15;
const NOISE_CUTOFF = 0.012;
const CELL = 3;
/** Clock second of the first bolt spawn. */
export const FIRST_SPAWN = 1.2;
const MIN_ORIGIN_DISTANCE = 55;
const SPAWN_ATTEMPTS = 8;
/** Bolt tick rate for the per-cell flicker hash. */
const FLICKER_HZ = 30;

export type Random = () => number;

export function hash(x: number, y: number): number {
  const v = Math.sin(127.1 * x + 311.7 * y) * 43758.5453;
  return v - Math.floor(v);
}

const smooth = (u: number): number => u * u * (3 - 2 * u);

/** 2-D value noise: bilinear blend of `hash` at the 4 lattice corners. */
export function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash(ix, iy);
  const b = hash(ix + 1, iy);
  const c = hash(ix, iy + 1);
  const d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Alpha of the drifting cloud-field dot at lattice index (i, j) at time t. */
export function noiseAlpha(i: number, j: number, t: number): number {
  const n =
    0.72 * valueNoise(0.022 * i + 0.05 * t, 0.028 * j - 0.035 * t) +
    0.28 * valueNoise(0.08 * i - 0.02 * t, 0.075 * j + 0.045 * t);
  return Math.pow(Math.max(0, n - 0.28) / 0.72, 2.2) * NOISE_PEAK;
}

export interface BoltCell {
  x: number;
  y: number;
  step: number;
}

export interface Bolt {
  cells: BoltCell[];
  maxStep: number;
  origin: { x: number; y: number };
  start: number;
  dur: number;
  seed: number;
}

export interface GridState {
  bolts: Bolt[];
  nextSpawn: number;
}

export function createGridState(): GridState {
  return { bolts: [], nextSpawn: FIRST_SPAWN };
}

/** Random-walk "vein" trail on the 3px cell lattice; `null` if nothing was kept. */
export function growBolt(
  gx: number,
  gy: number,
  t: number,
  live: readonly Bolt[],
  random: Random,
): Bolt | null {
  let ox = 0;
  let oy = 0;
  let accepted = false;
  for (let attempt = 0; attempt < SPAWN_ATTEMPTS; attempt++) {
    ox = Math.floor(gx * (0.08 + 0.84 * random()));
    oy = Math.floor(gy * (0.1 + 0.6 * random()));
    if (
      live.every(
        (b) =>
          Math.abs(b.origin.x - ox) + Math.abs(b.origin.y - oy) >
          MIN_ORIGIN_DISTANCE,
      )
    ) {
      accepted = true;
      break;
    }
  }
  if (!accepted) return null;

  const cells: BoltCell[] = [];
  const seen = new Set<number>();
  const rowStride = gx + 1;

  const walk = (
    x0: number,
    y0: number,
    heading: number,
    len: number,
    stepOffset: number,
    depth: number,
  ): void => {
    let x = x0;
    let y = y0;
    let h = heading;
    for (let k = 0; k < len; k++) {
      const step = stepOffset + k;
      h += (random() - 0.5) * 0.45;
      if (random() < 0.07) h += (random() < 0.5 ? -1 : 1) * 0.9;
      x += Math.cos(h);
      y += Math.sin(h);
      const cx = Math.round(x);
      const cy = Math.round(y);
      if (cx < 0 || cy < 0 || cx > gx || cy > gy) return;
      const key = cy * rowStride + cx;
      if (!seen.has(key)) {
        seen.add(key);
        if (random() < 0.55) cells.push({ x: cx, y: cy, step });
      }
      if (depth < 2 && k > 6 && random() < 0.035) {
        walk(
          cx,
          cy,
          h + (random() < 0.5 ? -1 : 1) * (0.6 + 0.7 * random()),
          Math.floor(len * (0.4 + 0.35 * random())),
          step + 1,
          depth + 1,
        );
      }
    }
  };

  const heading = random() * 2 * Math.PI;
  const len = 48 + Math.floor(56 * random());
  walk(ox, oy, heading, len, 0, 0);
  if (random() < 0.4) {
    walk(
      ox,
      oy,
      heading + Math.PI * (0.55 + 0.5 * random()),
      Math.floor(len / 2),
      0,
      1,
    );
  }
  if (cells.length === 0) return null;

  let maxStep = 0;
  for (const c of cells) if (c.step > maxStep) maxStep = c.step;
  return {
    cells,
    maxStep,
    origin: { x: ox, y: oy },
    start: t,
    dur: 1.1 + 0.7 * random(),
    seed: Math.floor(1e4 * random()),
  };
}

/** Dot-field lattice bounds for a canvas of the given CSS size. */
export function lattice(cssW: number, cssH: number) {
  return { gx: Math.ceil(cssW / CELL), gy: Math.ceil(cssH / CELL) };
}

function drawField(
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  t: number,
): void {
  for (let j = 0; j <= gy; j += 2) {
    for (let i = 0; i <= gx; i += 2) {
      const a = noiseAlpha(i, j, t);
      if (a < NOISE_CUTOFF) continue;
      ctx.fillStyle = `rgba(${GREEN_RGB}, ${a.toFixed(4)})`;
      ctx.fillRect(CELL * i + 1, CELL * j + 1, 1, 1);
    }
  }
}

function drawBolts(
  ctx: CanvasRenderingContext2D,
  state: GridState,
  t: number,
): void {
  const tick = Math.floor(FLICKER_HZ * t);
  for (let b = state.bolts.length - 1; b >= 0; b--) {
    const bolt = state.bolts[b];
    const p = (t - bolt.start) / bolt.dur;
    if (p >= 1) {
      state.bolts.splice(b, 1);
      continue;
    }
    if (p < 0) continue;
    const reveal = (p / 0.62) * bolt.maxStep;
    const fade = p < 0.62 ? 1 : 1 - (p - 0.62) / 0.38;
    for (let idx = 0; idx < bolt.cells.length; idx++) {
      const cell = bolt.cells[idx];
      if (cell.step > reveal || hash(3 * idx + bolt.seed, tick) < 0.3) continue;
      const a = BOLT_PEAK * fade * (0.4 + 0.6 * hash(idx + bolt.seed, tick));
      ctx.fillStyle = `rgba(${GREEN_RGB}, ${a.toFixed(3)})`;
      ctx.fillRect(CELL * cell.x + 1, CELL * cell.y + 1, 1, 1);
    }
  }
}

/**
 * One full frame at animation-time `t`: clear, cloud field, (maybe) spawn a
 * bolt, then render live bolts. Mutates `state` (spawn schedule, live bolts).
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  cssW: number,
  cssH: number,
  t: number,
  state: GridState,
  random: Random = Math.random,
): void {
  ctx.clearRect(0, 0, cssW, cssH);
  const { gx, gy } = lattice(cssW, cssH);

  drawField(ctx, gx, gy, t);

  if (t >= state.nextSpawn) {
    const bolt = growBolt(gx, gy, t, state.bolts, random);
    if (bolt) state.bolts.push(bolt);
    state.nextSpawn =
      t + (random() < 0.25 ? 0.35 : 1.4 * (0.7 + 2.2 * random()));
  }

  drawBolts(ctx, state, t);
}
