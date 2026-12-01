// Two small rules of the expansion step, kept out of the controller so they can be tested alone.

import type { Drug } from "./display-types"
import type { DockingResult, DockingTarget } from "./types"

/**
 * Table rows for the compounds an expansion found: one per compound name, listing the proteins it
 * was found for. `startIndex` keeps the ids unique against the rows already in the table, and
 * `round` is the docking round they will be docked in.
 */
export function expansionDrugs(newTargets: DockingTarget[], startIndex: number, round: number): Drug[] {
  const found = new Map<string, { ligand: DockingTarget["ligands"][number]; proteins: Set<string> }>()
  for (const target of newTargets) {
    for (const ligand of target.ligands) {
      const key = ligand.name.toLowerCase()
      const entry = found.get(key) ?? { ligand, proteins: new Set<string>() }
      entry.proteins.add(target.protein)
      found.set(key, entry)
    }
  }
  let index = startIndex
  return [...found.values()].map(({ ligand, proteins }) => ({
    id: `expand-${index++}`,
    name: ligand.name,
    mechanism: ligand.mechanism,
    fdaStatus: ligand.fdaStatus,
    stage: ligand.stage,
    targetProteins: [...proteins],
    category: "repurposing_candidate",
    smiles: ligand.smiles,
    source: ligand.source,
    confidenceScore: null,
    proteinTarget: null,
    round,
  }))
}

const cidOf = (source: string | undefined): number | null => {
  if (!source?.startsWith("pubchem_cid_")) return null
  const cid = parseInt(source.split("_").pop() ?? "", 10)
  return Number.isNaN(cid) ? null : cid
}

/**
 * PubChem ids of the compounds a similarity search starts from: those of the selected drugs first
 * (up to `limit`), and if none of them has one, the best-scoring results'. Compounds not found in
 * PubChem have no id and are skipped.
 */
export function seedCids(results: DockingResult[], selectedNames: ReadonlySet<string>, limit = 5): number[] {
  const take = (list: DockingResult[]) => {
    const cids: number[] = []
    for (const r of list) {
      const cid = cidOf(r.source)
      if (cid !== null && !cids.includes(cid)) cids.push(cid)
      if (cids.length >= limit) break
    }
    return cids
  }
  const chosen = take(results.filter((r) => selectedNames.size === 0 || selectedNames.has(r.name.toLowerCase())))
  return chosen.length > 0 ? chosen : take([...results].sort((a, b) => b.confidenceScore - a.confidenceScore))
}
