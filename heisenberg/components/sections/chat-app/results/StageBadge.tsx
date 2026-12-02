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

/** What the word means, from ChEMBL (lib/chembl.ts): approval is by any regulator, not the FDA alone. */
const MEANING: Record<Stage, string> = {
  unknown: "ChEMBL has no usable answer. This says nothing about how much the compound has been tested.",
  preclinical: "In ChEMBL, but no record of a clinical trial.",
  "phase-1": "Investigational: phase 1 per ChEMBL.",
  "phase-2": "Investigational: phase 2 per ChEMBL.",
  "phase-3": "Investigational: phase 3 per ChEMBL.",
  approved: "Approved by at least one regulator in any country, per ChEMBL. Not necessarily for this disease.",
  withdrawn: "Withdrawn worldwide or in the United States, per ChEMBL.",
};

export function StageBadge({ stage }: { stage: Stage }) {
  const s = STAGE[stage];
  return <span title={MEANING[stage]} className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none ${s.tone}`}>{s.label}</span>;
}
