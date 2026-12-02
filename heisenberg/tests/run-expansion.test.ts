import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { expansionDrugs, seedCids } from "../lib/run-expansion"
import type { DockingResult, DockingTarget } from "../lib/types"

const lig = (name: string) => ({ name, smiles: "CCO", mechanism: "m", fdaStatus: "Phase 2", source: "pubchem_cid_9", stage: "phase-2" as const })
const target = (protein: string, names: string[]): DockingTarget => ({ protein, pdbId: "1ABC", pdbContentB64: null, ligands: names.map(lig) })

describe("expansionDrugs", () => {
  it("makes one row per compound, listing every protein it was found for, in the given round", () => {
    const rows = expansionDrugs([target("BTK", ["A", "B"]), target("JAK1", ["a"])], 3, 2)
    assert.equal(rows.length, 2)
    assert.deepEqual(rows.map((r) => r.name), ["A", "B"])
    assert.deepEqual(rows[0].targetProteins, ["BTK", "JAK1"])
    assert.ok(rows.every((r) => r.round === 2 && r.category === "repurposing_candidate" && r.poseScore === null))
  })

  it("numbers the ids from the start index so they cannot clash with rows already shown", () => {
    assert.deepEqual(expansionDrugs([target("BTK", ["A", "B"])], 7, 2).map((r) => r.id), ["expand-7", "expand-8"])
  })

  it("is empty when nothing was found", () => {
    assert.deepEqual(expansionDrugs([], 0, 2), [])
  })
})

const res = (name: string, source: string, poseScore: number): DockingResult => ({
  name, source, poseScore, vinaAffinity: -7, cnnAffinity: null, mechanism: "m", fdaStatus: "", proteinTarget: "P", pdbId: "1ABC", round: 1,
})

describe("seedCids", () => {
  const results = [res("A", "pubchem_cid_1", 0.5), res("B", "pubchem_cid_2", 0.9), res("C", "chembl_x", 0.99), res("D", "pubchem_cid_4", 0.1)]

  it("starts from the selected drugs' ids, skipping sources that are not PubChem", () => {
    assert.deepEqual(seedCids(results, new Set(["a", "c"])), [1])
  })

  it("uses every result when nothing is selected, up to the limit, without repeats", () => {
    assert.deepEqual(seedCids(results, new Set()), [1, 2, 4])
    assert.deepEqual(seedCids(results, new Set(), 2), [1, 2])
    assert.deepEqual(seedCids([res("A", "pubchem_cid_1", 1), res("A2", "pubchem_cid_1", 1)], new Set()), [1])
  })

  it("falls back to the best-scoring results when the selected drugs have no PubChem id", () => {
    assert.deepEqual(seedCids(results, new Set(["c"])), [2, 1, 4])
  })

  it("is empty when no result has a PubChem id", () => {
    assert.deepEqual(seedCids([res("C", "chembl_x", 1)], new Set()), [])
  })
})
