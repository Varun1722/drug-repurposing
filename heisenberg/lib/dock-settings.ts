// How a docked pose was produced (slice 002c): the settings object the worker sends with each result
// (services/docking/gnina_worker.py, run_settings and docked_result) and the app saves beside it.
//
// It comes from places this build does not control: a worker that may be older or newer, and rows saved
// before migration 0005 (no settings at all). It is saved exactly as sent, so a newer shape is not lost,
// and shown only through readDockSettings: an object that does not match the shape below is unknown
// (null), never filled in with defaults. A default would claim a binding site, seed or GNINA version the
// run may not have used.

export const BINDING_SITE_METHODS = ["cocrystallized_ligand", "pocket_prediction", "blind_docking"] as const
export type BindingSiteMethod = (typeof BINDING_SITE_METHODS)[number]

export interface DockSettings {
  bindingSite: {
    /** Which tier of the worker's three-tier search drew the box. */
    method: BindingSiteMethod
    /** Box centre and size in ångström, x y z, as given to GNINA. */
    center: [number, number, number]
    size: [number, number, number]
    /** The co-crystallized residue the box was drawn round, for cocrystallized_ligand. */
    ligand: string | null
    /** fpocket's number for the pocket used, for pocket_prediction. */
    pocketRank: number | null
  }
  exhaustiveness: number
  posesRequested: number
  /** How many poses GNINA returned; can be fewer than requested. */
  posesReturned: number
  /** GNINA's --cnn model and --cnn_scoring mode. */
  cnnMode: string
  cnnScoring: string
  seed: number
  /** First line of `gnina --version`; null if the worker could not read it. */
  engine: string | null
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0
const isVector = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(isNumber)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/** The settings, or null if there are none or they are not the shape this build knows. */
export function readDockSettings(raw: unknown): DockSettings | null {
  if (!isRecord(raw) || !isRecord(raw.bindingSite)) return null
  const site = raw.bindingSite
  const method = BINDING_SITE_METHODS.find((m) => m === site.method)
  if (!method || !isVector(site.center) || !isVector(site.size)) return null
  if (site.ligand != null && typeof site.ligand !== "string") return null
  if (site.pocketRank != null && !isCount(site.pocketRank)) return null
  if (![raw.exhaustiveness, raw.posesRequested, raw.posesReturned, raw.seed].every(isCount)) return null
  if (typeof raw.cnnMode !== "string" || typeof raw.cnnScoring !== "string") return null
  if (raw.engine != null && typeof raw.engine !== "string") return null
  return {
    bindingSite: {
      method,
      center: site.center,
      size: site.size,
      ligand: (site.ligand as string | null | undefined) ?? null,
      pocketRank: (site.pocketRank as number | null | undefined) ?? null,
    },
    exhaustiveness: raw.exhaustiveness as number,
    posesRequested: raw.posesRequested as number,
    posesReturned: raw.posesReturned as number,
    cnnMode: raw.cnnMode,
    cnnScoring: raw.cnnScoring,
    seed: raw.seed as number,
    engine: (raw.engine as string | null | undefined) ?? null,
  }
}

/** A short name for where the pose was docked, as the results panel shows it. */
export function bindingSiteLabel(settings: DockSettings | null): string {
  if (!settings) return "Site unknown"
  const { method, ligand, pocketRank } = settings.bindingSite
  // The worker boxes the largest non-artifact HETATM group, which can be a cofactor rather than a drug site.
  if (method === "cocrystallized_ligand") return ligand ? `Box on co-crystal ligand (${ligand})` : "Box on co-crystal ligand"
  if (method === "pocket_prediction") return pocketRank != null ? `Predicted pocket (fpocket #${pocketRank})` : "Predicted pocket"
  return "Blind (box around all atoms)"
}

/** Everything else about the run, one line each, for the label's tooltip. */
export function dockSettingsDetail(settings: DockSettings | null): string {
  if (!settings) return "No docking settings were recorded for this result, or this version of the app cannot read them, so how the pose was produced is not known."
  const xyz = (v: number[]) => v.map((n) => n.toFixed(1)).join(", ")
  const s = settings.bindingSite
  return [
    `Box centre ${xyz(s.center)} Å, size ${xyz(s.size)} Å`,
    `Exhaustiveness ${settings.exhaustiveness}, seed ${settings.seed}`,
    `Poses: ${settings.posesReturned} returned of ${settings.posesRequested} requested`,
    `CNN: ${settings.cnnMode} (${settings.cnnScoring})`,
    `Engine: ${settings.engine ?? "version unknown"}`,
  ].join("\n")
}
