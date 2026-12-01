import type { Stage } from "@/lib/types";

/** Development stage from ChEMBL. `withdrawn` is an outcome, not a step after `approved`. */
const STAGE: Record<Stage, { label: string; tone: string }> = {
  unknown: { label: "Unknown", tone: "border-border bg-muted text-muted-foreground" },
  preclinical: { label: "Preclinical", tone: "border-border bg-muted text-muted-foreground" },
  "phase-1": { label: "Phase 1", tone: "border-orange-500/30 bg-orange-500/10 text-orange-400" },
  "phase-2": { label: "Phase 2", tone: "border-amber-500/30 bg-amber-500/10 text-amber-400" },
  "phase-3": { label: "Phase 3", tone: "border-sky-500/30 bg-sky-500/10 text-sky-400" },
  approved: { label: "Approved", tone: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" },
  withdrawn: { label: "Withdrawn", tone: "border-red-500/30 bg-red-500/10 text-red-400" },
};

export function StageBadge({ stage }: { stage: Stage }) {
  const s = STAGE[stage];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${s.tone}`}>{s.label}</span>;
}
