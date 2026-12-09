// What the page shows, built from pipeline data. Used by the live run in app/page.tsx and by
// runToView, which rebuilds a saved run (GET /api/runs/[id]) so it can be reopened: one set of
// rules, so a reopened run looks like it did when it ran.

import type { Drug, Protein } from "./display-types"
import type { RunStatus, RunSummary } from "./db-schema"
import { readSavedScores, type StoredScores } from "./saved-scores"
import type { ChatMessage, DockingResult, DockingTarget, DrugWithoutStructure, ReasoningDecision, ReviewDrug } from "./types"

/** One row per drug name: target proteins merged, best pose score kept. */
export function mergeDuplicateDrugs(drugs: Drug[]): Drug[] {
  const map = new Map<string, Drug>()
  for (const d of drugs) {
    const key = d.name.toLowerCase()
    const existing = map.get(key)
    if (existing) {
      // Merge target proteins
      const allTargets = new Set([
        ...existing.targetProteins,
        ...d.targetProteins,
      ])
      existing.targetProteins = [...allTargets]
      // Keep best pose score
      if (
        d.poseScore !== null &&
        (existing.poseScore === null ||
          d.poseScore > existing.poseScore)
      ) {
        existing.poseScore = d.poseScore
      }
      // Merge proteinTarget display
      if (d.proteinTarget && !existing.proteinTarget?.includes(d.proteinTarget)) {
        existing.proteinTarget = existing.proteinTarget
          ? `${existing.proteinTarget}, ${d.proteinTarget}`
          : d.proteinTarget
      }
    } else {
      map.set(key, { ...d })
    }
  }
  return [...map.values()]
}

export function reviewDrugToDisplay(drug: ReviewDrug, index: number): Drug {
  return {
    id: `drug-${index}`,
    name: drug.drug || "Unknown",
    mechanism: drug.mechanism || "",
    fdaStatus: drug.fdaStatus || "Unknown",
    // ChEMBL is asked in the structures step; the table is rebuilt with the stage then.
    stage: "unknown",
    targetProteins: drug.proteins || [],
    category: drug.category || "",
    smiles: null,
    source: null,
    poseScore: null,
    proteinTarget: null,
    round: 0,
    trialStatusForTargets: drug.trialStatusForTargets,
  }
}

export function dockingResultToDisplay(result: DockingResult, index: number): Drug {
  return {
    id: `docked-${index}`,
    name: result.name,
    mechanism: result.mechanism,
    fdaStatus: result.fdaStatus,
    stage: result.stage ?? "unknown",
    targetProteins: [result.proteinTarget],
    category: "",
    smiles: null,
    source: result.source,
    poseScore: result.poseScore,
    proteinTarget: result.proteinTarget,
    round: result.round,
  }
}

/** The review's proteins as table rows, before any structure is known. */
export function reviewProteinsToDisplay(names: string[]): Protein[] {
  return names.map((name, i) => ({
    id: `p-${i}`,
    name,
    gene: name,
    pdbId: null,
    role: "Identified target",
    pathwayInvolvement: "",
  }))
}

/**
 * The review's drugs that the structures step found a ligand for (they can be docked), with the
 * ligand's SMILES, source and ChEMBL stage. Drugs without a structure are left out.
 */
export function dockableDrugs(reviewDrugs: ReviewDrug[], targets: DockingTarget[]): Drug[] {
  const ligandLookup = new Map<string, { smiles: string; source: string; stage: Drug["stage"] }>()
  for (const t of targets) {
    for (const l of t.ligands) {
      if (l.smiles && !ligandLookup.has(l.name.toLowerCase())) {
        ligandLookup.set(l.name.toLowerCase(), { smiles: l.smiles, source: l.source, stage: l.stage })
      }
    }
  }
  return mergeDuplicateDrugs(
    reviewDrugs
      .filter((d) => ligandLookup.has((d.drug || "").toLowerCase()))
      .map((d, i) => {
        const display = reviewDrugToDisplay(d, i)
        const ligData = ligandLookup.get((d.drug || "").toLowerCase())
        if (ligData) {
          display.smiles = ligData.smiles
          display.source = ligData.source
          display.stage = ligData.stage
        }
        return display
      })
  )
}

// Names in one chat line; the rest are counted, not listed.
const MAX_NAMES_SHOWN = 5

/** The chat note for review drugs PubChem has no structure for, or "" when there were none. */
export function describeDrugsWithoutStructure(missing: DrugWithoutStructure[]): string {
  const names = [...new Set(missing.map((m) => m.drug))]
  if (names.length === 0) return ""
  const listed = names.slice(0, MAX_NAMES_SHOWN).join(", ")
  const rest = names.length - MAX_NAMES_SHOWN
  return `${names.length} drug${names.length === 1 ? "" : "s"} left out: no structure in PubChem: ${listed}${rest > 0 ? ` and ${rest} more` : ""}.`
}

/** Docked drugs for the table: one row per drug, best score first. */
export function dockedDrugs(results: DockingResult[]): Drug[] {
  const sorted = [...results].sort((a, b) => b.poseScore - a.poseScore)
  return mergeDuplicateDrugs(sorted.map(dockingResultToDisplay))
}

/** Expansion targets added to the existing ones: same protein gets the ligands it lacks (by SMILES). Does not change its inputs. */
export function mergeTargets(existing: DockingTarget[], added: DockingTarget[]): DockingTarget[] {
  const merged = existing.map((t) => ({ ...t, ligands: [...t.ligands] }))
  for (const nt of added) {
    const target = merged.find((t) => t.protein === nt.protein)
    if (target) {
      const known = new Set(target.ligands.map((l) => l.smiles))
      target.ligands.push(...nt.ligands.filter((l) => !known.has(l.smiles)))
    } else {
      merged.push({ ...nt, ligands: [...nt.ligands] })
    }
  }
  return merged
}

// ---------- reopening a saved run ----------

/** GET /api/runs/[id] as the browser receives it (dates are strings). */
export interface SavedRun {
  run: {
    id: string
    disease: string
    status: RunStatus
    stage: string | null
    summary: RunSummary
    createdAt: string
  }
  steps: { step: string; round: number; status: "done" | "failed"; output: unknown; error: string | null }[]
  /** The scores are the row's own columns, real names and legacy ones (see readSavedScores in lib/saved-scores.ts). */
  dockingResults: (StoredScores & {
    round: number
    protein: string
    drug: string
    pdbId: string | null
    stage: DockingResult["stage"] | null
    category: string | null
    mechanism: string | null
    fdaStatus: string | null
    source: string | null
    poses: unknown[] | null
    /** Read with readDockSettings: null before migration 0005, and absent from a web build older than it. */
    settings?: unknown
  })[]
  chat: { id: string; role: ChatMessage["role"]; content: string; createdAt: string }[]
}

export interface RunView {
  disease: string
  /** "running" means the run never finished. */
  status: RunStatus
  /** Steps that failed, with the saved error, so the page can say what went wrong. */
  failedSteps: { step: string; error: string }[]
  proteinNames: string[]
  proteins: Protein[]
  drugs: Drug[]
  targets: DockingTarget[]
  /** Review drugs the structures step found no structure for; empty for runs saved before it recorded them. */
  drugsWithoutStructure: DrugWithoutStructure[]
  dockingResults: DockingResult[]
  reviewMd: string
  resultsMd: string
  paperMd: string
  hypotheses: string[]
  /** The last docking round the run reached (1 if it never docked). */
  round: number
  chat: ChatMessage[]
}

type Saved<T> = Partial<T> | undefined

/** The page's state for a saved run. Steps that never finished are simply absent. */
export function runToView(saved: SavedRun): RunView {
  const done = saved.steps.filter((s) => s.status === "done")
  const output = <T>(step: string) => done.find((s) => s.step === step)?.output as Saved<T>
  const review = output<{ proteins: string[]; drugs: ReviewDrug[]; reviewMd: string }>("review")
  const structures = output<{ targets: DockingTarget[]; drugsWithoutStructure: DrugWithoutStructure[] }>("structures")
  const byRound = (step: string) => done.filter((s) => s.step === step).sort((a, b) => a.round - b.round)

  const proteinNames = review?.proteins ?? []
  let targets: DockingTarget[] = (structures?.targets ?? []).map((t) => ({ ...t, pdbContentB64: null }))
  for (const s of byRound("expand")) {
    const added = (s.output as Saved<{ newTargets: DockingTarget[] }>)?.newTargets ?? []
    targets = mergeTargets(targets, added.map((t) => ({ ...t, pdbContentB64: null })))
  }

  const dockingResults: DockingResult[] = saved.dockingResults.map((r) => {
    const { poseScore, cnnAffinity, vinaAffinity } = readSavedScores(r)
    return {
      name: r.drug,
      proteinTarget: r.protein,
      poseScore,
      cnnAffinity,
      vinaAffinity,
      mechanism: r.mechanism ?? "",
      fdaStatus: r.fdaStatus ?? "",
      source: r.source ?? "",
      pdbId: r.pdbId ?? "",
      round: r.round,
      allPoses: r.poses ?? undefined,
      settings: r.settings ?? null,
      stage: r.stage ?? undefined,
      category: r.category ?? undefined,
    }
  })

  const pdbIds = new Map(targets.map((t) => [t.protein, t.pdbId]))
  return {
    disease: saved.run.disease,
    status: saved.run.status,
    failedSteps: saved.steps
      .filter((s) => s.status === "failed")
      .map((s) => ({ step: s.step, error: s.error ?? "no reason saved" })),
    proteinNames,
    proteins: reviewProteinsToDisplay(proteinNames).map((p) => ({ ...p, pdbId: pdbIds.get(p.name) ?? null })),
    drugs: dockingResults.length > 0 ? dockedDrugs(dockingResults) : dockableDrugs(review?.drugs ?? [], targets),
    targets,
    drugsWithoutStructure: structures?.drugsWithoutStructure ?? [],
    dockingResults,
    reviewMd: review?.reviewMd ?? "",
    resultsMd: output<{ resultsMd: string }>("report")?.resultsMd ?? "",
    paperMd: output<{ paperMd: string }>("paper")?.paperMd ?? "",
    hypotheses: byRound("analyze")
      .map((s) => (s.output as Saved<ReasoningDecision>)?.hypothesis)
      .filter((h): h is string => Boolean(h)),
    round: Math.max(1, ...dockingResults.map((r) => r.round)),
    chat: saved.chat.map((m) => ({ id: m.id, role: m.role, content: m.content, timestamp: Date.parse(m.createdAt) })),
  }
}
