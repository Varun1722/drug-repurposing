/**
 * Hero matrix rain — Canvas 2D engine (no React).
 *
 * Deterministic stream/pane generators + the per-frame draw, ported from
 * docs/specs/hero.spec.md ("2. Matrix rain"). Dark theme only.
 *
 * Streams are 3px-pitch vertical columns that drift UP; each has a bright head
 * cell (20% are 4px glyphs) and a tail extending DOWN. Behind them sit 14/28
 * soft vertical "panes" with a travelling sweep. Colours come from the same
 * field PNG the mesh uses (see heroField.ts).
 */

import {
  blueAmount,
  lerpRgb,
  sampleStreakRgb,
  toBlue,
  type FieldSamples,
  type Rgb,
} from "./heroField";

export interface TierConfig {
  name: "low" | "medium" | "high";
  /** Max devicePixelRatio applied to the canvas backing store. */
  dprMax: number;
  stride: number;
  maxStreams: number;
  panes: number;
  enableMatrixRain: boolean;
  /** Minimum ms between drawn frames. */
  frameGap: number;
}

export const LOW: TierConfig = {
  name: "low",
  dprMax: 1,
  stride: 3,
  maxStreams: 160,
  panes: 0,
  enableMatrixRain: false,
  frameGap: 45,
};
export const MEDIUM: TierConfig = {
  name: "medium",
  dprMax: 1.25,
  stride: 2,
  maxStreams: 520,
  panes: 14,
  enableMatrixRain: true,
  frameGap: 45,
};
export const HIGH: TierConfig = {
  name: "high",
  dprMax: 1.5,
  stride: 1,
  maxStreams: 1100,
  panes: 28,
  enableMatrixRain: true,
  frameGap: 33,
};

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

/**
 * Picks a rendering tier once. Rain is OFF for save-data / 2g, for viewports
 * <= 767px, and for weak devices (<6 cores or <6 GB); reduced motion keeps the
 * rain but draws a single static frame.
 */
export function detectTier(): TierConfig {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return { ...LOW, enableMatrixRain: true };
  }
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    deviceMemory?: number;
  };
  const conn = nav.connection;
  if (
    conn?.saveData ||
    (conn?.effectiveType && ["2g", "slow-2g"].includes(conn.effectiveType))
  ) {
    return LOW;
  }
  const mobile = window.matchMedia("(max-width: 767px)").matches;
  const cores = nav.hardwareConcurrency ?? 8;
  const mem = nav.deviceMemory ?? 8;
  if (mobile || cores < 6 || mem < 6) return LOW;
  if (cores < 10 || mem < 8) return MEDIUM;
  return HIGH;
}

// ── deterministic generators (no Math.random) ───────────────────────────────

const fract = (x: number) => x - Math.floor(x);
const w = (x: number) => fract(43758.5453 * Math.sin(12.9898 * x));
const h2 = (a: number, b: number) =>
  fract(43758.5453 * Math.sin(127.1 * a + 311.7 * b));

const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿ0123456789ACGTアカサタナハマ";
const CELL = 3;

interface Stream {
  col: number;
  /** Head row (fractional); moves up over time. */
  y: number;
  /** rows / second */
  speed: number;
  /** tail cells */
  length: number;
  seed: number;
  sparkle: boolean;
  depth: number;
}

interface Pane {
  x: number;
  w: number;
  phase: number;
  speed: number;
  mid: number;
}

function newStream(
  col: number,
  rows: number,
  seed: number,
  depth?: number,
): Stream {
  const n = w(seed);
  const s = w(seed + 1.7);
  const a = w(seed + 3.1);
  const o = w(seed + 5.3);
  return {
    col,
    y: rows + 16 * n,
    speed: 12 + 30 * s,
    length: 14 + Math.floor(70 * a),
    seed: Math.floor(1000 * seed),
    sparkle: o > 0.8,
    depth: depth ?? w(seed + 7.9),
  };
}

function buildStreams(width: number, height: number, cfg: TierConfig): Stream[] {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  let seed = 1;
  const out: Stream[] = [];
  const passes = cfg.stride <= 1 ? 3 : 2;
  for (let p = 0; p < passes; p++) {
    const start =
      cfg.stride <= 1 ? p : p * Math.max(1, Math.floor(cfg.stride / 2));
    for (let col = start; col <= cols; col += cfg.stride) {
      if (out.length >= cfg.maxStreams) return sortByDepth(out);
      const s = newStream(col, rows, seed++);
      // Uses the *incremented* seed, as in the source.
      s.y = w(seed) * (rows + s.length);
      out.push(s);
    }
  }
  return sortByDepth(out);
}

const sortByDepth = (streams: Stream[]) =>
  [...streams].sort((a, b) => a.depth - b.depth);

function buildPanes(width: number, cfg: TierConfig): Pane[] {
  return Array.from({ length: cfg.panes }, (_, r) => ({
    x: w(9.17 * r + 1) * width,
    w: 12 + w(9.17 * r + 2) ** 2 * 92,
    phase: w(9.17 * r + 3) * 2 * Math.PI,
    speed: 0.12 + 0.4 * w(9.17 * r + 4),
    mid: 0.3 + 0.4 * w(9.17 * r + 5),
  }));
}

// Dark-theme rain constants.
const HEAD: Rgb = [140, 232, 132];
const TRAIL: Rgb = [110, 200, 112];
const PANE: Rgb = [96, 200, 110];
const PANE_HI: Rgb = [178, 244, 168];
const WHITE: Rgb = [255, 255, 255];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class MatrixRain {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;

  private cfg: TierConfig;
  private samples: FieldSamples | null = null;

  private streams: Stream[] = [];
  private panes: Pane[] = [];
  private seedCounter = 1000;

  /** CSS-pixel size of the last build. */
  private W = 0;
  private H = 0;
  private lastDpr = 0;

  private time = 0;
  private prevNow = 0;
  private lastDrawn = -Infinity;
  private raf = 0;
  private running = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, cfg: TierConfig) {
    this.canvas = canvas;
    this.cfg = cfg;
    this.ctx = canvas.getContext("2d");
    this.resize();
  }

  setConfig(cfg: TierConfig) {
    if (cfg === this.cfg) return;
    this.cfg = cfg;
    // Streams/panes only rebuild if the size or clamped dpr changed (source
    // quirk: a HIGH machine at DPR <= 1.25 keeps its MEDIUM-built rain).
    this.resize();
  }

  setSamples(samples: FieldSamples | null) {
    this.samples = samples;
    if (!this.running) this.drawStatic();
  }

  /** Active => rAF loop; inactive => one static redraw at the current time. */
  setActive(active: boolean) {
    if (this.disposed) return;
    if (active) {
      if (this.running) return;
      this.running = true;
      this.prevNow = performance.now();
      this.lastDrawn = -Infinity;
      this.raf = requestAnimationFrame(this.loop);
    } else {
      this.running = false;
      cancelAnimationFrame(this.raf);
      this.drawStatic();
    }
  }

  /** Rebuilds streams/panes when clientWidth/Height or the clamped dpr change. */
  resize() {
    if (this.disposed) return;
    const { canvas } = this;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, this.cfg.dprMax);
    if (cw === this.W && ch === this.H && dpr === this.lastDpr) return;
    this.W = cw;
    this.H = ch;
    this.lastDpr = dpr;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.streams = buildStreams(cw, ch, this.cfg);
    this.panes = buildPanes(cw, this.cfg);
    if (!this.running) this.drawStatic();
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private readonly loop = (now: number) => {
    if (this.disposed || !this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.lastDrawn < this.cfg.frameGap) return;
    const dt = Math.min((now - this.prevNow) / 1000, 0.1);
    this.prevNow = this.lastDrawn = now;
    this.time += dt;
    this.draw(this.time, dt);
  };

  private drawStatic() {
    if (this.disposed || this.W === 0) return;
    this.draw(this.time, 0);
  }

  private draw(time: number, dt: number) {
    const { ctx, W, H, cfg, samples } = this;
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);

    const blue = blueAmount(time);
    const rowsMax = Math.ceil(H / CELL);

    // Advance streams (upward); replace once fully off the top.
    if (dt > 0) {
      for (let i = 0; i < this.streams.length; i++) {
        const s = this.streams[i];
        s.y -= s.speed * (0.55 + 0.9 * s.depth) * dt;
        if (s.y + s.length < -2) {
          this.streams[i] = newStream(s.col, rowsMax, this.seedCounter++, s.depth);
        }
      }
    }

    // ── panes (fog columns + travelling sweep) ─────────────────────────────
    const paneRgb = toBlue(PANE, blue);
    const sweepRgb = toBlue(PANE_HI, blue);
    for (const d of this.panes) {
      const p = 0.5 + 0.5 * Math.sin(time * d.speed + d.phase);
      const a = 0.045 + 0.11 * p;
      const g1 = ctx.createLinearGradient(0, 0, 0, H);
      g1.addColorStop(0, `rgba(${paneRgb[0]},${paneRgb[1]},${paneRgb[2]},0)`);
      g1.addColorStop(d.mid, `rgba(${paneRgb[0]},${paneRgb[1]},${paneRgb[2]},${a})`);
      g1.addColorStop(1, `rgba(${paneRgb[0]},${paneRgb[1]},${paneRgb[2]},0)`);
      ctx.fillStyle = g1;
      ctx.fillRect(d.x, 0, d.w, H);

      const cy = (((time * (0.05 + 0.12 * d.speed) + d.phase) % 1.4) - 0.2) * H;
      const half = 0.2 * H;
      const sa = 0.05 + 0.07 * p;
      const g2 = ctx.createLinearGradient(0, cy - half, 0, cy + half);
      g2.addColorStop(0, `rgba(${sweepRgb[0]},${sweepRgb[1]},${sweepRgb[2]},0)`);
      g2.addColorStop(0.5, `rgba(${sweepRgb[0]},${sweepRgb[1]},${sweepRgb[2]},${sa})`);
      g2.addColorStop(1, `rgba(${sweepRgb[0]},${sweepRgb[1]},${sweepRgb[2]},0)`);
      ctx.fillStyle = g2;
      ctx.fillRect(d.x, cy - half, d.w, 2 * half);
    }

    // ── streams ────────────────────────────────────────────────────────────
    ctx.font = "600 4px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const sparkleOk = cfg.name !== "low";
    const frameK = Math.floor(30 * time);

    for (const s of this.streams) {
      const row0 = Math.floor(s.y);
      const x = CELL * s.col;
      const fx = x / W;
      const fy = clamp01((CELL * row0) / H);
      const kh = 0.5 + 0.5 * s.depth;
      const bright = 0.82 + 0.28 * s.depth;
      const wid = 0.75 + 0.7 * s.depth;

      const tailRgb: Rgb = samples
        ? sampleStreakRgb(samples, fx, fy, time, 1.5)
        : toBlue(TRAIL, blue);
      const headSrc: Rgb = samples
        ? sampleStreakRgb(samples, fx, fy, time)
        : toBlue(HEAD, blue);
      const head = lerpRgb(
        headSrc,
        WHITE,
        (0.42 + 0.32 * (1 - fy)) * (0.7 + 0.3 * s.depth),
      );

      for (let t = 0; t <= s.length; t++) {
        const i = row0 + t;
        if (i < -1 || i > rowsMax + 1) continue;
        let alpha =
          t === 0
            ? Math.min(1, 0.8 * (s.sparkle ? 1.08 : 1))
            : 0.3 * (1 - t / Math.max(1, s.length)) ** 1.7;
        alpha *= (0.78 + 0.22 * h2(s.seed + t, frameK + 7)) * kh;
        if (alpha < 0.012) continue;
        const y = CELL * i;
        const mul =
          t === 0
            ? bright
            : (0.85 + 0.3 * h2(s.seed + 3 * t, frameK + 2)) * bright;
        const base = t === 0 ? head : tailRgb;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = `rgb(${Math.round(base[0] * mul)},${Math.round(
          base[1] * mul,
        )},${Math.round(base[2] * mul)})`;
        if (t === 0 && s.sparkle && sparkleOk) {
          ctx.fillText(
            GLYPHS[Math.floor(h2(s.seed, frameK + 0.7) * GLYPHS.length)],
            x - 0.5,
            y,
          );
        } else {
          ctx.fillRect(x, y, (t === 0 ? 1.8 : 1.2) * wid, 3.6);
        }
      }
    }
    ctx.globalAlpha = 1;
  }
}
