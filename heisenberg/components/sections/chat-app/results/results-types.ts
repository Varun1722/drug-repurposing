import type { Drug, Protein } from "@/lib/display-types";
import type { DockSettings } from "@/lib/dock-settings";
import type { ReasoningDecision } from "@/lib/types";

/**
 * Props of the results panel. Everything is typed with the backend's own display types
 * (lib/display-types.ts, lib/types.ts), so wiring it to the live pipeline later is a mapping
 * exercise, not a redesign. The panel itself holds no pipeline state.
 */

/** Per-drug docking state while a round runs. */
export type DockStatus = "idle" | "running" | "complete" | "waiting";

/**
 * Where the run is. `reasoning` = the model is reading the docking results; `awaiting-approval` =
 * it proposed an expansion and the user must approve or skip it; `expanding` = new compounds are
 * being searched for after approval (or after "Search similar").
 */
export type ResultsPhase = "loading" | "ready" | "running" | "reasoning" | "awaiting-approval" | "expanding" | "complete";

/**
 * The docking numbers the panel shows for a drug (DockingResult.poseScore / .vinaAffinity; the CNN
 * affinity is saved but not shown yet). `poseScore` is GNINA's CNN pose score, 0–1: how likely the docked
 * pose is a good one. `vinaAffinity` is the Vina-style score, kcal/mol by convention: more negative =
 * tighter predicted binding. Neither is a probability that the drug works, and the panel never presents
 * them as one.
 */
export interface DockMetrics {
  poseScore: number;
  vinaAffinity: number | null;
  /** How the best pose was produced; null shows as "Site unknown" (lib/dock-settings.ts). */
  settings: DockSettings | null;
}

export interface ResultsPanelProps {
  phase: ResultsPhase;
  /** The current docking round, 1-based, and the last round the pipeline allows (lib/rounds.ts). */
  round: number;
  maxRounds: number;
  title?: string;
  /** Usually the disease the run is about. */
  subtitle?: string;
  proteins: Protein[] | null;
  drugs: Drug[] | null;
  /** Names of drugs left out because no structure was found for their targets. */
  excluded?: string[];
  /** Non-fatal problems from the run (the backend's FailureWarning messages). */
  warnings?: string[];
  metrics: Record<string, DockMetrics>;
  dockStatuses: Record<string, DockStatus>;
  selectedDrugIds: ReadonlySet<string>;
  focusedDrugId?: string | null;
  /** The model's proposed expansion, shown as an approval card while `phase` is `awaiting-approval`. */
  decision?: ReasoningDecision | null;
  /** Set for a reopened saved run: the panel becomes read-only and shows this label. */
  savedRun?: { label: string } | null;
  hasReport: boolean;
  reportGenerating: boolean;
  onToggleDrug?: (id: string) => void;
  onSelectAll?: () => void;
  onDeselectAll?: () => void;
  onFocusDrug?: (id: string) => void;
  onRunDocking?: () => void;
  onSearchSimilar?: () => void;
  onApproveExpansion?: () => void;
  onSkipExpansion?: () => void;
  onGenerateReport?: () => void;
  onViewReport?: () => void;
}
