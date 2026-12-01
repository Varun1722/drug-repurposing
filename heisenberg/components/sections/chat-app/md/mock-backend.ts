import type {
  MdArtifactKind,
  MdBackend,
  MdDepth,
  MdEvent,
  MdJobStatus,
  MdMetrics,
  MdSubmit,
} from "./md-types";

/**
 * In-memory stand-in for the MD service. It replays the live API's event
 * sequence (docs/chat/authed/MD-RECON.md) on a compressed clock, then returns
 * metrics derived from the same RMSD series the chart plots. The trajectory is
 * the submitted complex (or the bundled 1YCR) wiggled frame by frame — enough
 * to exercise the viewer; it is not physics.
 */

/** Per-depth preset. `quick` is what the live server reported (8 × 1 ns, 100 ps). */
const PRESETS: Record<MdDepth, { replicas: number; productionNs: number; equilPs: number }> = {
  quick: { replicas: 8, productionNs: 1, equilPs: 100 },
  triage: { replicas: 1, productionNs: 30, equilPs: 100 },
  standard: { replicas: 3, productionNs: 50, equilPs: 200 },
  rigorous: { replicas: 3, productionNs: 100, equilPs: 200 },
};

/** Seconds of wall clock per phase (queued → setup → production → analysis). */
const SETUP_AT = 2;
const PRODUCTION_AT = 8;
const SAMPLES = 12;
const SAMPLE_EVERY = 2;
const DONE_AT = PRODUCTION_AT + SAMPLES * SAMPLE_EVERY + 4;
/** Live failure of an account whose MD backend is not configured. */
const FAIL_AT = 12;
const FAIL_ERROR =
  "MD tool failed: MD validation produced no verdict; verify that MD_MODAL_URL is configured and the complex is eligible";
const FIXTURE_URL = "/md/1ycr.pdb";
const FRAMES = 24;

type Job = { req: MdSubmit; startedAt: number; stopped: boolean };

/** Interface RMSD (Å) at `frac` of the production window: fast rise, then a plateau. */
const rmsdAt = (frac: number) => 0.55 + 1.15 * (1 - Math.exp(-4 * frac)) + 0.1 * Math.sin(frac * 23);

function series(productionNs: number, upTo: number): [number, number][] {
  return Array.from({ length: upTo }, (_, i) => {
    const frac = (i + 1) / SAMPLES;
    return [Number((productionNs * frac).toFixed(3)), Number(rmsdAt(frac).toFixed(3))];
  });
}

function timeline(job: Job): { at: number; payload: MdEvent["payload"] }[] {
  const { replicas, productionNs, equilPs } = PRESETS[job.req.depth];
  const cofold = job.req.mode === "sequences";
  return [
    {
      at: SETUP_AT,
      payload: {
        stage: "resolving_complex",
        message: cofold ? "Co-folding receptor + binder with Boltz-2…" : "Preparing docked complex…",
        replicas,
        production_ns: productionNs,
        equil_ps: equilPs,
      },
    },
    {
      at: SETUP_AT + 0.5,
      payload: { stage: "md_running", message: "Preparing MD replica submissions…", replicas, production_ns: productionNs, equil_ps: equilPs },
    },
    {
      at: SETUP_AT + 1,
      payload: { md_progress: { stage: "submitting", replicas_total: replicas, production_ns: productionNs } },
    },
    ...Array.from({ length: SAMPLES }, (_, i) => ({
      at: PRODUCTION_AT + i * SAMPLE_EVERY,
      payload: {
        md_progress: {
          production_ns: productionNs,
          ns_completed: Number((productionNs * ((i + 1) / SAMPLES)).toFixed(3)),
          interface_rmsd_series: series(productionNs, i + 1),
        },
      },
    })),
  ];
}

function metricsFor(job: Job): MdMetrics {
  const { replicas, productionNs } = PRESETS[job.req.depth];
  const pts = series(productionNs, SAMPLES).map((p) => p[1]);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const last = mean(pts.slice(-3));
  return {
    md_depth: job.req.depth,
    md_stable_pass: last < 3,
    md_interface_rmsd_last_window: last,
    md_interface_rmsd: mean(pts),
    md_hbond_occupancy: 0.62,
    md_contact_persistence: 0.81,
    md_mmgbsa_dg: -38.4,
    md_mmgbsa_sem: 1.9,
    md_radius_of_gyration: 14.6,
    md_ns_completed: productionNs,
    md_replica_total: replicas,
    md_replica_pass_count: replicas > 3 ? replicas - 1 : replicas,
    md_replicas_launched: replicas,
    md_trajectory_key: "mock-trajectory",
  };
}

const hash = (n: number) => {
  const s = Math.sin(n * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

/** Multi-model PDB: the input's ATOM records, each frame displaced by a smooth per-residue wobble. */
export function synthesizeTrajectory(pdb: string, frames: number, amplitude: (frac: number) => number): string {
  const atoms = pdb.split("\n").filter((l) => l.startsWith("ATOM"));
  const resIndex = new Map<string, number>();
  for (const l of atoms) if (!resIndex.has(l.slice(21, 27))) resIndex.set(l.slice(21, 27), resIndex.size);
  const out: string[] = [];
  for (let f = 0; f < frames; f++) {
    const amp = f === 0 ? 0 : amplitude(f / (frames - 1));
    out.push(`MODEL     ${String(f + 1).padStart(4)}`);
    for (const l of atoms) {
      const r = resIndex.get(l.slice(21, 27)) ?? 0;
      // The binder (chain B) moves more than the receptor.
      const scale = l[21] === "B" ? 0.9 : 0.4;
      const d = (axis: number) => amp * scale * 0.6 * Math.sin(f * 0.5 + hash(r * 3 + axis) * 6.283);
      const c = (from: number, axis: number) => (Number(l.slice(from, from + 8)) + d(axis)).toFixed(3).padStart(8);
      out.push(l.slice(0, 30) + c(30, 0) + c(38, 1) + c(46, 2) + l.slice(54));
    }
    out.push("ENDMDL");
  }
  out.push("END");
  return out.join("\n");
}

export function createMockMdBackend({ fail = false }: { fail?: boolean } = {}): MdBackend {
  const jobs = new Map<string, Job>();
  const elapsed = (j: Job) => (Date.now() - j.startedAt) / 1000;
  const get = (id: string) => {
    const j = jobs.get(id);
    if (!j) throw new Error("Unknown MD job");
    return j;
  };

  return {
    async submit(req) {
      const jobId = crypto.randomUUID();
      jobs.set(jobId, { req, startedAt: Date.now(), stopped: false });
      return { jobId, designId: "md" };
    },

    async status(jobId): Promise<MdJobStatus> {
      const j = get(jobId);
      const t = elapsed(j);
      if (j.stopped) return { status: "cancelled" };
      if (fail && t >= FAIL_AT) return { status: "failed", error: FAIL_ERROR };
      if (t < SETUP_AT) return { status: "queued" };
      if (!fail && t >= DONE_AT) return { status: "completed", result: { results: [{ id: "md", metrics: metricsFor(j) }] } };
      return { status: "processing" };
    },

    async events(jobId, after) {
      const j = get(jobId);
      const t = elapsed(j);
      return timeline(j)
        .map((e, i) => ({ sequence: i + 1, event: "progress" as const, at: e.at, payload: e.payload }))
        .filter((e) => e.sequence > after && e.at <= t && (!fail || e.sequence <= 3))
        .map(({ sequence, event, payload }) => ({ sequence, event, payload }));
    },

    async stop(jobId) {
      get(jobId).stopped = true;
    },

    async artifact(jobId, _designId, kind: MdArtifactKind) {
      if (kind === "movie") return null;
      const { complexPdb } = get(jobId).req;
      const pdb = complexPdb ?? (await (await fetch(FIXTURE_URL)).text());
      const text = synthesizeTrajectory(pdb, FRAMES, rmsdAt);
      return URL.createObjectURL(new Blob([text], { type: "chemical/x-pdb" }));
    },
  };
}
