import type { MdMetrics } from "./md-types";

/** `7s` / `1m 05s` — the card's elapsed and log stamps. */
export function formatDuration(sec: number): string {
  const t = Math.max(0, Math.round(sec));
  const m = Math.floor(t / 60);
  return m > 0 ? `${m}m ${String(t % 60).padStart(2, "0")}s` : `${t}s`;
}

export type MdStability = {
  /** true = stable, false = not stable, null = not established. */
  verdict: boolean | null;
  label: string;
  counts: string;
  /** Some launched replicas returned no usable result. */
  partial: boolean;
};

/** Verdict badge + replica counts, same rules as the source (module 29809). */
export function stability(m: MdMetrics): MdStability {
  const hasEvidence = [
    m.md_interface_rmsd_last_window,
    m.md_interface_rmsd,
    m.md_hbond_occupancy,
    m.md_contact_persistence,
    m.md_ns_completed,
  ].some((v) => v != null);
  const verdict = m.md_stable_pass === true ? true : hasEvidence ? (m.md_stable_pass ?? null) : null;
  const total = m.md_replica_total;
  const launched = m.md_replicas_launched;
  return {
    verdict,
    label: verdict === true ? "MD-stable" : verdict === false ? "Not MD-stable" : "Stability not established",
    counts:
      hasEvidence && total != null
        ? `${m.md_replica_pass_count ?? "—"}/${total} completed replicas stable${launched != null ? ` · ${launched} launched` : ""}`
        : "Completed replica results not reported",
    partial: hasEvidence && total != null && launched != null && total < launched,
  };
}
