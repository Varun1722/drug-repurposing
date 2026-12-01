"use client";

import { useEffect, useRef } from "react";
import {
  INSET,
  STROKE_WIDTH,
  geom,
  pointAt,
  type Pt,
} from "./loop-geometry";
import { createSim, gateT, seedStatic, step } from "./loop-simulation";

/*
 * The ENTIRE visual of the "ITERATIVE LOOP" box outline: dashed rounded
 * border, two end dots, the circulating arrowhead, particles and reject
 * ticks are all painted here (the loop group has no CSS border). The canvas
 * exactly fills the loop group (`absolute inset-0 size-full` inside a
 * `pointer-events-none overflow-hidden` wrapper — the wrapper clips the top
 * half of the corner dots / reject ticks on purpose).
 *
 * - Dashed stroke colour is READ from the wrapper's computed `color`, which
 *   is inherited from the loop group's inline `color-mix(...)` style; the
 *   wrapper must not set its own colour.
 * - Everything else is the hard-coded GREEN.
 * - rAF only runs while `active`; when inactive one static frame is drawn.
 *   Sim state lives in a ref and persists across activate/deactivate.
 * - Backing store = clientWidth/Height × min(dpr, 2); all drawing in CSS px.
 */

const GREEN = "#8edc87";
const REJECT_TICK = "rgba(255,255,255,0.88)";
/** Used only if the browser rejects the computed `color(srgb …)` string. */
const STROKE_FALLBACK = "rgba(153,219,152,0.429)";
const DASH: [number, number] = [5, 7];
const DOT_START_R = 2.2;
const DOT_END_R = 1.9;
const HEAD_LAPS_PER_PX = 0.0035; // arrowhead progress per px of dash phase
const HEAD_TAIL = 0.012;

interface Props {
  active: boolean;
  reducedMotion: boolean;
}

export function LoopCirculationCanvas({ active, reducedMotion }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const simRef = useRef<ReturnType<typeof createSim>>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;

    simRef.current ??= createSim();
    const sim = simRef.current;

    let alive = true;
    let raf = 0;
    let w = 0;
    let h = 0;
    let scale = 0;
    let lastNow = 0;
    const head: Pt = { x: 0, y: 0 };
    const tail: Pt = { x: 0, y: 0 };
    const tmp: Pt = { x: 0, y: 0 };

    const outline = (x: number, y: number, rw: number, rh: number, r: number) => {
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, rw, rh, r);
      } else {
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + rw, y, x + rw, y + rh, r);
        ctx.arcTo(x + rw, y + rh, x, y + rh, r);
        ctx.arcTo(x, y + rh, x, y, r);
        ctx.arcTo(x, y, x + rw, y, r);
        ctx.closePath();
      }
    };

    const dot = (p: Pt, r: number) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    };

    const draw = () => {
      if (w <= 0 || h <= 0) return;
      const g = geom(w, h);
      ctx.clearRect(0, 0, w, h);

      // 1. Dashed outline (marching ants).
      ctx.lineWidth = STROKE_WIDTH;
      ctx.setLineDash(DASH);
      ctx.lineDashOffset = -sim.dashPhase;
      ctx.strokeStyle = STROKE_FALLBACK;
      ctx.strokeStyle = getComputedStyle(wrap).color;
      outline(INSET, INSET, w - 2 * INSET, h - 2 * INSET, g.rad);
      ctx.stroke();
      ctx.setLineDash([]);

      // 2. Anchor dots: intake (top-left) and exit (top-right of the top edge).
      ctx.fillStyle = GREEN;
      ctx.globalAlpha = 1;
      dot(pointAt(0, g, tmp), DOT_START_R);
      dot(pointAt(g.topFrac, g, tmp), DOT_END_R);

      // 3. Travelling arrowhead (single clock shared with the dashes).
      const p = (HEAD_LAPS_PER_PX * sim.dashPhase) % 1;
      pointAt(p, g, head);
      pointAt(Math.max(0, p - HEAD_TAIL), g, tail);
      const heading = Math.atan2(head.y - tail.y, head.x - tail.x);
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(heading);
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = GREEN;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-6, -3);
      ctx.lineTo(-6, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 4. Particles + reject ticks.
      for (const part of sim.particles) {
        ctx.globalAlpha = Math.max(0, part.alpha);
        if (part.state === "reject") {
          pointAt(gateT(part.gate, g.topFrac), g, tmp);
          ctx.fillStyle = REJECT_TICK;
          ctx.fillRect(tmp.x - 0.5, tmp.y + part.dy - 8, 1, 16);
        } else {
          pointAt(part.loopT, g, tmp);
          ctx.fillStyle = GREEN;
          ctx.beginPath();
          ctx.arc(tmp.x, tmp.y, part.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      const nw = wrap.clientWidth;
      const nh = wrap.clientHeight;
      const ns = Math.min(window.devicePixelRatio || 1, 2);
      if (nw === w && nh === h && ns === scale) return;
      w = nw;
      h = nh;
      scale = ns;
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      draw();
    };

    const frame = (now: number) => {
      if (!alive) return;
      if (w > 0 && h > 0) {
        step(sim, (now - lastNow) / 1000, geom(w, h).topFrac);
      }
      lastNow = now;
      draw();
      raf = requestAnimationFrame(frame);
    };

    if (reducedMotion) {
      if (!sim.seededStatic) seedStatic(sim);
    } else if (sim.seededStatic) {
      // Left reduced-motion: drop the frozen field, start clean.
      Object.assign(sim, createSim());
    }

    resize();
    draw();

    if (active && !reducedMotion) {
      lastNow = performance.now(); // re-baseline so resuming never jumps
      raf = requestAnimationFrame(frame);
    }

    const observer = new ResizeObserver(resize);
    observer.observe(wrap);

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [active, reducedMotion]);

  return (
    <div
      ref={wrapRef}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      <canvas
        ref={canvasRef}
        data-animation-canvas="pipeline"
        className="absolute inset-0 size-full"
      />
    </div>
  );
}
