"use client";

import { useEffect, useRef } from "react";
import {
  ENGINE_Y_PCT,
  FILTER_X_PCT,
  MERGE_X_PCT,
  ORIGIN_X_PX,
  SHORTLIST_X_PCT,
} from "./chartGeometry";
import { ENGINES, FILTERS, isEngineId, type SelectionId } from "./content";

/*
 * Particle-flow canvas for the design-engine chart.
 *
 * Exact live particle count/speed/easing is explicitly unresolved in
 * docs/specs/software.spec.md (Cross-Agent Correction #9 / Components
 * "Animation Mechanics" limitation) — the verifying agent's Browser pane
 * was backgrounded, which paused the site's own draw loop. This build did
 * a dedicated live pass (Browser pane foregrounded, https://ai.bio.xyz/,
 * scrolled to #software) before finalizing this file. Findings:
 *
 * - Direct pixel-diffing (getImageData on the 3 lane rows, comparing two
 *   samples a controlled ~0.3-2s apart, taken as separate tool calls so the
 *   page wasn't hidden the whole time) reproduced the same environment
 *   ceiling the spec already flagged: over short (<2s) tightly-sampled
 *   windows the raw canvas bytes were identical every time. Over a longer
 *   (~13s real-world) gap, large pixel changes did appear — but those line
 *   up with the *autoplay* selection timer (a plain setInterval, unrelated
 *   to paint visibility) advancing and the canvas repainting its current
 *   state whenever a frame eventually composites, not with smooth
 *   continuous per-frame particle motion. So frame-accurate particle
 *   speed/easing genuinely isn't independently measurable this way either
 *   — the spec's autoplay cadence (~3s) is treated as ground truth, not
 *   re-guessed.
 * - What WAS directly confirmed live: (a) the pre-filter zone renders as a
 *   scattered field of many small discrete dots along each engine's curve,
 *   not a smooth solid band — screenshots taken 0.4-1.5s apart showed
 *   visibly different dot arrangements; (b) sampling all 3 lane rows at
 *   once while one engine was isolated found non-zero signal on ALL three
 *   rows across most of the chart width, not just near the origin, i.e.
 *   each lane's own line persists well past its initial curve into the
 *   shared trunk, it isn't just a decorative flourish near the label; (c)
 *   the `--de-canvas-line-active` token is a single fixed green value (not
 *   3 per-engine variants) — canvas-drawn lines/particles stay on the
 *   neutral/green/white palette regardless of which engine is isolated;
 *   the per-engine green/blue/purple hue is an HTML-layer-only device (the
 *   origin dot, list text, panel title) confirmed by the full 19-token
 *   list never defining a blue/purple canvas line token.
 *
 * Given that, particle count/speed/easing below are a deliberate,
 * documented implementation choice (density picked to roughly match the
 * screenshot counts in (a); constant linear speed + light sinusoidal
 * wobble for an organic-but-steady "pipeline" feel), not a re-measurement
 * claim.
 */

const PARTICLES_PER_LANE = 6;
const TRAVERSAL_MS = 3400; // time to cross the full origin -> shortlist span
const SPAWN_STAGGER_MS = TRAVERSAL_MS / PARTICLES_PER_LANE;

// Cumulative reject-probability thresholds derived from the spec's own
// verified funnel counts (100 -> 50 -> 31 -> 22 -> 16 -> 12 -> 10), so the
// *visual* reject/pass ratio at each checkpoint matches the numbers shown
// in the text overlay instead of being an arbitrary chance.
const FUNNEL_COUNTS = [100, 50, 31, 22, 16, 12, 10];
const REJECT_CUMULATIVE: number[] = (() => {
  let acc = 0;
  return FUNNEL_COUNTS.slice(1).map((count, i) => {
    acc += (FUNNEL_COUNTS[i] - count) / FUNNEL_COUNTS[0];
    return acc;
  });
})(); // -> [.50, .69, .78, .84, .88, .90]; the remaining .10 survives to shortlist

// Particle dot colors. Deliberately brighter/more visible than the thin
// background line tokens (--de-canvas-line*) they ride on top of — the
// spec's own pixel sampling found moderate-to-bright average luminance
// even in the idle/overview state (no selection), which the ~10%-alpha
// line token alone wouldn't produce; the particles are the primary
// visible "flow" layer, the line is a faint rail underneath.
const PARTICLE_COLOR = {
  default: "rgba(201,212,228,0.55)",
  dim: "rgba(201,212,228,0.16)",
  active: "rgba(142,220,135,0.95)",
} as const;

type LaneState = "active" | "dim" | "default";

type Fate = { rejectAt: number | null }; // rejectAt = filter index (0-5); null = survives to shortlist

function rollFate(): Fate {
  const r = Math.random();
  for (let i = 0; i < REJECT_CUMULATIVE.length; i++) {
    if (r < REJECT_CUMULATIVE[i]) return { rejectAt: i };
  }
  return { rejectAt: null };
}

function smoothstep(t: number) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

interface Particle {
  lane: number; // 0 = RFdiffusion3, 1 = BoltzGen, 2 = PXDesign
  spawnedAt: number;
  fate: Fate;
  phase: number;
  dead: boolean;
  flashUntil: number | null;
  flashX: number;
  flashY: number;
}

export function ChartCanvas({ selected }: { selected: SelectionId | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement ?? null;
    if (!canvas || !parent) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    let width = 0;
    let height = 0;
    let rafId = 0;
    let stopped = false;

    const varCache = new Map<string, string>();
    function cssVar(name: string): string {
      let v = varCache.get(name);
      if (v === undefined) {
        v = getComputedStyle(document.documentElement)
          .getPropertyValue(name)
          .trim();
        varCache.set(name, v);
      }
      return v;
    }

    function resize() {
      const rect = parent!.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      const dpr = window.devicePixelRatio || 1;
      canvas!.width = Math.max(1, Math.round(width * dpr));
      canvas!.height = Math.max(1, Math.round(height * dpr));
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const ro = new ResizeObserver(resize);
    ro.observe(parent);
    resize();

    let particles: Particle[] = [];
    const nextSpawn = [0, 0, 0];

    function laneState(lane: number): LaneState {
      const sel = selectedRef.current;
      if (sel === null || !isEngineId(sel)) return "default";
      const idx = ENGINES.findIndex((e) => e.id === sel);
      return idx === lane ? "active" : "dim";
    }

    function lineColorFor(state: LaneState): string {
      if (state === "active") return cssVar("--de-canvas-line-active");
      if (state === "dim") return cssVar("--de-canvas-line-dim");
      return cssVar("--de-canvas-line");
    }

    function mergeXPx() {
      return width * (MERGE_X_PCT / 100);
    }
    function shortlistXPx() {
      return width * (SHORTLIST_X_PCT / 100);
    }
    function trunkYPx() {
      return height * ENGINE_Y_PCT[1];
    }

    /**
     * Engine lane origin x. ORIGIN_X_PX (110px, spec-measured at 1440) is
     * used as-is for the whole ≥800px "tablet" range this was measured in
     * (window.innerWidth, not the chart's own padded width, since the two
     * don't move in lockstep across the breakpoint — mobile padding is
     * smaller than tablet padding, so chart CSS width alone can't reliably
     * tell the two ranges apart). Below 800px the chart is non-interactive
     * and unmeasured, but still visible and animating — clamp the origin
     * to a fraction of the (now much narrower) chart width so the curve
     * and its dash pattern don't run into the first filter checkpoint
     * (19.5%) the way a fixed 110px would at e.g. a 390px viewport.
     */
    function originXPx(): number {
      if (typeof window !== "undefined" && window.innerWidth >= 800) {
        return ORIGIN_X_PX;
      }
      return Math.min(ORIGIN_X_PX, width * 0.09);
    }

    /** x -> y for a lane's path (curve pre-merge, flat trunk post-merge). */
    function laneY(lane: number, x: number): number {
      const originY = height * ENGINE_Y_PCT[lane];
      const trunkY = trunkYPx();
      const mergeX = mergeXPx();
      const originX = originXPx();
      if (x <= originX) return originY;
      if (x >= mergeX) return trunkY;
      const t = (x - originX) / Math.max(1, mergeX - originX);
      return originY + (trunkY - originY) * smoothstep(t);
    }

    function drawGlow() {
      const cx = width * 0.5;
      const cy = trunkYPx();
      const r = Math.max(width, height) * 0.55;
      const grad = ctx!.createRadialGradient(cx, cy, 0, cx, cy, r);
      grad.addColorStop(0, cssVar("--de-canvas-glow"));
      grad.addColorStop(1, "transparent");
      ctx!.fillStyle = grad;
      ctx!.fillRect(0, 0, width, height);
    }

    function drawGrid() {
      ctx!.strokeStyle = cssVar("--de-canvas-grid");
      ctx!.lineWidth = 1;
      for (const pct of FILTER_X_PCT) {
        const x = width * (pct / 100);
        ctx!.beginPath();
        ctx!.moveTo(x, height * 0.08);
        ctx!.lineTo(x, height * 0.86);
        ctx!.stroke();
      }
    }

    function drawFilterIndicator() {
      const sel = selectedRef.current;
      const filterIdx = FILTERS.findIndex((f) => f.id === sel);
      if (filterIdx === -1) return;
      const x = width * (FILTER_X_PCT[filterIdx] / 100);
      ctx!.strokeStyle = cssVar("--color-bios-green");
      ctx!.lineWidth = 1;
      ctx!.beginPath();
      ctx!.moveTo(x, height * 0.12);
      ctx!.lineTo(x, height * 0.82);
      ctx!.stroke();
    }

    function drawLanePath(lane: number, color: string) {
      const originX = originXPx();
      const shortlistX = shortlistXPx();
      ctx!.strokeStyle = color;
      ctx!.lineWidth = 1;
      ctx!.beginPath();
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const x = originX + ((shortlistX - originX) * i) / steps;
        const y = laneY(lane, x);
        if (i === 0) ctx!.moveTo(x, y);
        else ctx!.lineTo(x, y);
      }
      ctx!.stroke();
    }

    function drawDashes(lane: number, color: string) {
      const originX = originXPx();
      const trunkY = trunkYPx();
      const shortlistX = shortlistXPx();
      ctx!.strokeStyle = color;
      ctx!.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const x = originX + 6 + i * 6;
        const y = laneY(lane, x);
        ctx!.beginPath();
        ctx!.moveTo(x, y - 2);
        ctx!.lineTo(x, y + 2);
        ctx!.stroke();
      }
      for (let i = 0; i < 5; i++) {
        const x = shortlistX - 30 + i * 6;
        ctx!.beginPath();
        ctx!.moveTo(x, trunkY - 2);
        ctx!.lineTo(x, trunkY + 2);
        ctx!.stroke();
      }
    }

    function spawnLane(lane: number, now: number) {
      particles.push({
        lane,
        spawnedAt: now,
        fate: rollFate(),
        phase: Math.random() * Math.PI * 2,
        dead: false,
        flashUntil: null,
        flashX: 0,
        flashY: 0,
      });
    }

    function frame(now: number) {
      if (stopped) return;
      ctx!.clearRect(0, 0, width, height);
      drawGlow();
      drawGrid();
      drawFilterIndicator();

      for (let lane = 0; lane < 3; lane++) {
        const color = lineColorFor(laneState(lane));
        drawLanePath(lane, color);
        drawDashes(lane, color);
      }

      if (!reduceMotion) {
        for (let lane = 0; lane < 3; lane++) {
          if (now >= nextSpawn[lane]) {
            spawnLane(lane, now);
            nextSpawn[lane] =
              now + SPAWN_STAGGER_MS * (0.7 + Math.random() * 0.6);
          }
        }

        const originX = originXPx();
        const mergeX = mergeXPx();
        const shortlistX = shortlistXPx();
        const trunkY = trunkYPx();

        particles = particles.filter((p) => {
          if (p.dead) return now < (p.flashUntil ?? 0);

          const elapsed = now - p.spawnedAt;
          const progress = elapsed / TRAVERSAL_MS;
          if (progress >= 1) return false;

          const x = originX + (shortlistX - originX) * progress;

          if (p.fate.rejectAt !== null) {
            const checkpointX = width * (FILTER_X_PCT[p.fate.rejectAt] / 100);
            if (x >= checkpointX) {
              p.dead = true;
              p.flashUntil = now + 220;
              p.flashX = checkpointX;
              p.flashY = trunkY;
              return true;
            }
          }

          const preMerge = x < mergeX;
          const y = preMerge
            ? laneY(p.lane, x) + Math.sin(now / 260 + p.phase) * 0.6
            : trunkY + Math.sin(x / 46 + p.phase) * 1.1;

          const dotColor = preMerge
            ? PARTICLE_COLOR[laneState(p.lane)]
            : PARTICLE_COLOR.default;

          ctx!.fillStyle = dotColor;
          ctx!.beginPath();
          ctx!.arc(x, y, preMerge ? 1.6 : 1.8, 0, Math.PI * 2);
          ctx!.fill();
          return true;
        });

        const rejectColor = cssVar("--de-reject");
        for (const p of particles) {
          if (p.dead && p.flashUntil !== null && now < p.flashUntil) {
            ctx!.strokeStyle = rejectColor;
            ctx!.lineWidth = 1.5;
            ctx!.beginPath();
            ctx!.moveTo(p.flashX, p.flashY - 5);
            ctx!.lineTo(p.flashX, p.flashY + 5);
            ctx!.stroke();
          }
        }
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-animation-canvas="design-engine"
      aria-hidden="true"
      className="absolute inset-0 size-full"
    />
  );
}
