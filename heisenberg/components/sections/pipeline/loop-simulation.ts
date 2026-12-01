/*
 * Particle model for the iterative-loop canvas: dots circulate the outline;
 * at six "gates" along the top edge each one may be rejected (drawn as a
 * fading white tick) — only ≈10.7% survive all six and keep circulating.
 * Ported from the source's PipelineLoopCirculation (docs/specs/pipeline.spec.md).
 * Positions are derived from `loopT` / `gate` at draw time, so they stay
 * correct across canvas resizes.
 */

export const GATE_COUNT = 6;
/** Probability that a particle PASSES gate `e` (reject chance = 1 - PASS[e]). */
export const PASS = [0.5, 0.62, 0.71, 0.74, 0.78, 0.84] as const;
export const DASH_SPEED = 28; // px/s — marching ants AND arrowhead clock
export const SPAWN_INTERVAL = 0.055; // s
export const MAX_PARTICLES = 140;
export const MAX_DT = 0.05; // s
export const REJECT_FADE = 1.8; // alpha/s
export const STATIC_PARTICLES = 48;

export interface Particle {
  state: "loop" | "reject";
  /** Perimeter fraction (loop state). */
  loopT: number;
  /** Perimeter fraction per second. */
  speed: number;
  r: number;
  alpha: number;
  passed: boolean[];
  /** Gate index the tick was rejected at (reject state). */
  gate: number;
  /** Vertical jitter of the tick (reject state), px. */
  dy: number;
}

export interface Sim {
  particles: Particle[];
  dashPhase: number;
  spawnAcc: number;
  /** True while holding the reduced-motion static field. */
  seededStatic: boolean;
}

export type Rng = () => number;

export const createSim = (): Sim => ({
  particles: [],
  dashPhase: 0,
  spawnAcc: 0,
  seededStatic: false,
});

/** Perimeter fraction of gate `e` on the top edge. */
export const gateT = (e: number, topFrac: number) =>
  ((e + 0.5) / GATE_COUNT) * topFrac;

function spawn(sim: Sim, topFrac: number, rng: Rng) {
  sim.particles.push({
    state: "loop",
    loopT: rng() * topFrac * 0.15,
    speed: 0.085 + 0.04 * rng(),
    r: 1.1 + 0.7 * rng(),
    alpha: 0.7 + 0.3 * rng(),
    passed: [false, false, false, false, false, false],
    gate: 0,
    dy: 0,
  });
}

/** Advance the simulation by `dt` seconds (clamped to MAX_DT). */
export function step(
  sim: Sim,
  rawDt: number,
  topFrac: number,
  rng: Rng = Math.random,
) {
  const dt = Math.max(0, Math.min(rawDt, MAX_DT));
  sim.dashPhase += DASH_SPEED * dt;
  sim.spawnAcc += dt;
  while (sim.spawnAcc >= SPAWN_INTERVAL) {
    sim.spawnAcc -= SPAWN_INTERVAL;
    spawn(sim, topFrac, rng);
  }

  const ps = sim.particles;
  for (let i = ps.length - 1; i >= 0; i--) {
    const p = ps[i];
    if (p.state === "loop") {
      const prev = p.loopT;
      p.loopT += p.speed * dt;
      if (p.loopT >= 1) p.loopT -= 1;
      if (p.loopT < topFrac) {
        for (let e = 0; e < GATE_COUNT; e++) {
          const gx = gateT(e, topFrac);
          if (!p.passed[e] && prev < gx && p.loopT >= gx) {
            p.passed[e] = true;
            if (rng() > PASS[e]) {
              p.state = "reject";
              p.gate = e;
              p.dy = (rng() - 0.5) * 6;
            }
            break;
          }
        }
      }
    } else {
      p.alpha -= REJECT_FADE * dt;
      if (p.alpha <= 0) ps.splice(i, 1);
    }
  }
  if (ps.length > MAX_PARTICLES) ps.splice(0, ps.length - MAX_PARTICLES);
}

/** `prefers-reduced-motion`: one frozen field, no rAF. */
export function seedStatic(sim: Sim, rng: Rng = Math.random) {
  sim.particles = [];
  sim.dashPhase = 0;
  sim.spawnAcc = 0;
  sim.seededStatic = true;
  for (let r = 0; r < STATIC_PARTICLES; r++) {
    const n = (r / STATIC_PARTICLES) * 0.98;
    if (rng() < 0.16) {
      sim.particles.push({
        state: "reject",
        loopT: 0,
        speed: 0,
        r: 0,
        alpha: 0.35 + 0.55 * rng(),
        passed: [],
        gate: Math.floor(GATE_COUNT * rng()),
        dy: (rng() - 0.5) * 6,
      });
    } else {
      sim.particles.push({
        state: "loop",
        loopT: n,
        speed: 0,
        r: 1.4,
        alpha: 0.5 + 0.35 * rng(),
        passed: [],
        gate: 0,
        dy: 0,
      });
    }
  }
}
