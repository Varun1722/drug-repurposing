// What the development stage of a compound (see Stage in lib/types.ts, looked up
// in lib/chembl.ts) means for the report, and how it travels with a compound
// through docking.

import type { DockingResult, DockingTarget, Stage } from "./types"

export const STAGE_LABELS: Record<Stage, string> = {
  // ChEMBL's max_phase 4 is approval by at least one regulator, in any country (lib/chembl.ts).
  unknown: "Unknown (no usable ChEMBL answer)",
  preclinical: "Preclinical",
  "phase-1": "Phase 1",
  "phase-2": "Phase 2",
  "phase-3": "Phase 3",
  approved: "Approved (any regulator)",
  withdrawn: "Withdrawn (worldwide or US)",
}

/**
 * What a compound is, for the report. Six classes, because the stages say different things:
 * an approved drug (by any regulator, per ChEMBL) is a repurposing candidate, or a "disease
 * purposed" one when the literature review calls it mainstream for this disease (the review's
 * claim, not checked against an indication database); a phase 1 to 3 compound is investigational;
 * a withdrawn drug was pulled; unknown means ChEMBL has no usable answer, which says nothing
 * about how much it has been tested.
 */
export type CompoundClass =
  | "disease_purposed"
  | "repurposing"
  | "investigational"
  | "preclinical"
  | "withdrawn"
  | "unknown"

export function classifyCompound(stage: Stage | undefined, category: string | undefined): CompoundClass {
  switch (stage) {
    case "approved":
      return category === "mainstream" ? "disease_purposed" : "repurposing"
    case "phase-1":
    case "phase-2":
    case "phase-3":
      return "investigational"
    case "preclinical":
      return "preclinical"
    case "withdrawn":
      return "withdrawn"
    default:
      return "unknown" // "unknown", or a result from a client that sent no stage
  }
}

/**
 * The report's four blocks. Only the first two are candidate blocks. Withdrawn and unknown-stage
 * compounds go to "set_aside": listed for completeness, never offered as repurposing candidates.
 */
export type ReportSection = "disease_purposed" | "repurposing" | "not_approved" | "set_aside"

export const REPORT_SECTION: Record<CompoundClass, ReportSection> = {
  disease_purposed: "disease_purposed",
  repurposing: "repurposing",
  investigational: "not_approved",
  preclinical: "not_approved",
  withdrawn: "set_aside",
  unknown: "set_aside",
}

export function groupForReport(results: readonly DockingResult[]): Record<ReportSection, DockingResult[]> {
  const groups: Record<ReportSection, DockingResult[]> = {
    disease_purposed: [],
    repurposing: [],
    not_approved: [],
    set_aside: [],
  }
  for (const r of results) groups[REPORT_SECTION[classifyCompound(r.stage, r.category)]].push(r)
  return groups
}

/**
 * The docking worker only echoes the ligand fields it knows, so its results come
 * back without the stage. Put it back from the ligands that were sent, matched by
 * protein and name (the worker keys its ligands by name too). No match: "unknown".
 */
export function attachStages(
  results: readonly DockingResult[],
  targets: readonly DockingTarget[]
): DockingResult[] {
  return results.map((result) => {
    const ligand = targets
      .find((target) => target.protein === result.proteinTarget)
      ?.ligands.find((l) => l.name === result.name)
    return { ...result, stage: ligand?.stage ?? "unknown", category: ligand?.category }
  })
}
