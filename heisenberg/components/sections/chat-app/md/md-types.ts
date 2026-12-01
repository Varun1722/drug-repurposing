/**
 * Contract of the MD simulation tool (docs/chat/authed/MD-RECON.md § API).
 *
 * The UI only ever talks to an `MdBackend`. A different receptor + binder
 * changes the request and the data that comes back — never the components —
 * and a real service replaces `mock-backend.ts` by swapping one line in
 * `backend.ts`. Field names under `payload` / `metrics` are the live API's.
 */

export type MdDepth = "quick" | "triage" | "standard" | "rigorous";
export type MdInputMode = "complex" | "sequences";

export type MdSubmit = {
  mode: MdInputMode;
  depth: MdDepth;
  /** Docked complex as PDB text (chain A = receptor, chain B = binder). */
  complexPdb?: string;
  targetSequence?: string;
  targetPdbId?: string;
  binderSequence?: string;
};

export type MdProgressPayload = {
  stage?: "resolving_complex" | "md_running";
  message?: string;
  replicas?: number;
  production_ns?: number;
  equil_ps?: number;
  md_progress?: {
    stage?: string;
    replicas_total?: number;
    production_ns?: number;
    ns_completed?: number;
    /** `[ns, interface RMSD in Å]`, cumulative. */
    interface_rmsd_series?: readonly (readonly [number, number])[];
  };
};

export type MdEvent = { sequence: number; event: "progress"; payload: MdProgressPayload };

export type MdMetrics = Partial<{
  md_depth: string;
  md_stable_pass: boolean;
  md_interface_rmsd_last_window: number;
  md_interface_rmsd: number;
  md_hbond_occupancy: number;
  md_contact_persistence: number;
  md_mmgbsa_dg: number;
  md_mmgbsa_sem: number;
  md_radius_of_gyration: number;
  md_ns_completed: number;
  md_replica_total: number;
  md_replica_pass_count: number;
  md_replicas_launched: number;
  md_filter_reason: string;
  /** Presence = the backend has a binding movie / trajectory for this run. */
  md_movie_key: string;
  md_trajectory_key: string;
}>;

export type MdJobStatus = {
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  error?: string;
  result?: { results: readonly { id: string; metrics: MdMetrics }[] };
};

export type MdArtifactKind = "movie" | "trajectory";

export type MdBackend = {
  /** Rejects with an `Error` whose message is shown in the card. */
  submit(req: MdSubmit): Promise<{ jobId: string; designId: string }>;
  status(jobId: string): Promise<MdJobStatus>;
  /** Events with `sequence > after`, oldest first. */
  events(jobId: string, after: number): Promise<readonly MdEvent[]>;
  stop(jobId: string): Promise<void>;
  /** URL of the mp4 / multi-model PDB, or null when the run has none. */
  artifact(jobId: string, designId: string, kind: MdArtifactKind): Promise<string | null>;
};
