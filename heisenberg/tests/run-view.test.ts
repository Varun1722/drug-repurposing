// Reopening a saved run (lib/run-view.ts): the page's state is rebuilt from what GET /api/runs/[id]
// returns. The run is saved with the same functions the pipeline routes use, on a real Postgres,
// and read back through JSON (string dates), as the browser gets it.

import assert from "node:assert/strict"
import { after, before, describe, it } from "node:test"

import type { Db } from "../lib/db"
import { appendChat, createRun, getRunDetail, saveDockResults, saveStep, withoutPdbText } from "../lib/runs"
import { runToView, type SavedRun } from "../lib/run-view"
import type { DockingResult, DockingTarget, ReviewDrug } from "../lib/types"
import { newTestDb } from "./_db"

let db: Db
let close: () => Promise<void>
before(async () => void ({ db, close } = await newTestDb()))
after(() => close())

const reviewDrugs: ReviewDrug[] = [
  { drug: "Metformin", proteins: ["AMPK"], mechanism: "AMPK activator", fdaStatus: "Approved", category: "repurposing_candidate" },
  { drug: "Aspirin", proteins: ["PTGS2"], mechanism: "COX inhibitor", fdaStatus: "Approved", category: "mainstream" },
  { drug: "Unfindium", proteins: ["AMPK"], mechanism: "m", fdaStatus: "Phase 1", category: "mainstream" },
]
const targets: DockingTarget[] = [
  {
    protein: "AMPK", pdbId: "4CFE", pdbContentB64: "UERCIFRFWFQ=",
    ligands: [{ name: "metformin", smiles: "CN(C)C(=N)N=C(N)N", mechanism: "m", fdaStatus: "Approved", source: "PubChem CID 4091", stage: "approved" }],
  },
  {
    protein: "PTGS2", pdbId: "5KIR", pdbContentB64: "UERCIFRFWFQ=",
    ligands: [{ name: "Aspirin", smiles: "CC(=O)OC1=CC=CC=C1C(=O)O", mechanism: "m", fdaStatus: "Approved", source: "PubChem CID 2244", stage: "approved" }],
  },
]
const result = (name: string, protein: string, score: number, round = 1): DockingResult => ({
  name, proteinTarget: protein, confidenceScore: score, confidenceRaw: -7, mechanism: "m", fdaStatus: "Approved",
  source: "PubChem", pdbId: "4CFE", round, stage: "approved", category: "mainstream",
})

/** What the browser gets from GET /api/runs/[id]. */
async function savedRun(runId: string): Promise<SavedRun> {
  return JSON.parse(JSON.stringify(await getRunDetail(db, "user_a", runId))) as SavedRun
}

describe("runToView", () => {
  it("rebuilds a finished run: proteins with their structures, docked drugs best first, texts, hypotheses, chat", async () => {
    const runId = await createRun(db, "user_a", "type 2 diabetes")
    await saveStep(db, runId, { step: "review", output: { proteins: ["AMPK", "PTGS2", "GLP1R"], drugs: reviewDrugs, reviewMd: "# Review" } })
    await saveStep(db, runId, { step: "structures", output: { targets: withoutPdbText(targets) } })
    await saveDockResults(db, runId, 1, [result("metformin", "AMPK", 0.4), result("Aspirin", "PTGS2", 0.9)])
    await saveStep(db, runId, { step: "analyze", round: 1, output: { action: "expand_class", rationale: "r", hypothesis: "Biguanides bind AMPK" } })
    await saveStep(db, runId, {
      step: "expand", round: 2,
      output: { decision: { action: "expand_class" }, newTargets: withoutPdbText([{ ...targets[0], ligands: [targets[0].ligands[0], { ...targets[0].ligands[0], name: "phenformin", smiles: "NC(=N)NC(=N)NCCC1=CC=CC=C1" }] }]) },
    })
    await saveDockResults(db, runId, 2, [result("phenformin", "AMPK", 0.7, 2), result("metformin", "PTGS2", 0.2, 2)])
    await saveStep(db, runId, { step: "analyze", round: 2, output: { action: "proceed", rationale: "r", hypothesis: "Stop here" } })
    await saveStep(db, runId, { step: "report", output: { resultsMd: "# Results" } })
    await saveStep(db, runId, { step: "paper", output: { paperMd: "# Paper" } })
    await appendChat(db, runId, [
      { role: "user", content: "which drug?" },
      { role: "assistant", content: "aspirin" },
    ])

    const view = runToView(await savedRun(runId))

    assert.equal(view.disease, "type 2 diabetes")
    assert.deepEqual([view.status, view.failedSteps], ["done", []])
    assert.deepEqual(view.proteinNames, ["AMPK", "PTGS2", "GLP1R"])
    assert.deepEqual(view.proteins.map((p) => [p.name, p.pdbId]), [["AMPK", "4CFE"], ["PTGS2", "5KIR"], ["GLP1R", null]])
    assert.deepEqual(view.drugs.map((d) => [d.name, d.confidenceScore, d.proteinTarget]), [
      ["Aspirin", 0.9, "PTGS2"],
      ["phenformin", 0.7, "AMPK"],
      ["metformin", 0.4, "AMPK, PTGS2"],
    ], "one row per drug, best score first, all its proteins")
    assert.equal(view.dockingResults.length, 4)
    assert.deepEqual(view.dockingResults.map((r) => r.round).sort(), [1, 1, 2, 2])
    assert.deepEqual(view.targets.map((t) => [t.protein, t.pdbId, t.pdbContentB64]), [["AMPK", "4CFE", null], ["PTGS2", "5KIR", null]],
      "structures plus expansion targets, merged per protein; PDB text is never stored")
    assert.deepEqual(view.targets[0].ligands.map((l) => l.name), ["metformin", "phenformin"])
    assert.equal(view.round, 2)
    assert.deepEqual(view.hypotheses, ["Biguanides bind AMPK", "Stop here"])
    assert.deepEqual([view.reviewMd, view.resultsMd, view.paperMd], ["# Review", "# Results", "# Paper"])
    assert.deepEqual(view.chat.map((m) => [m.role, m.content]), [["user", "which drug?"], ["assistant", "aspirin"]])
    assert.equal(new Set(view.chat.map((m) => m.id)).size, 2, "chat ids are unique (React keys)")
  })

  it("a run stopped after the structures step shows the drugs that have a structure, with their SMILES and stage", async () => {
    const runId = await createRun(db, "user_a", "asthma")
    await saveStep(db, runId, { step: "review", output: { proteins: ["AMPK", "PTGS2"], drugs: reviewDrugs, reviewMd: "# Review" } })
    await saveStep(db, runId, { step: "structures", output: { targets: withoutPdbText(targets) } })

    const view = runToView(await savedRun(runId))

    assert.deepEqual(view.drugs.map((d) => [d.name, d.smiles, d.stage, d.confidenceScore]), [
      ["Metformin", "CN(C)C(=N)N=C(N)N", "approved", null],
      ["Aspirin", "CC(=O)OC1=CC=CC=C1C(=O)O", "approved", null],
    ], "Unfindium has no structure, as in the live run")
    assert.equal(view.dockingResults.length, 0)
    assert.equal(view.status, "running", "never finished")
    assert.equal(view.round, 1)
    assert.deepEqual([view.resultsMd, view.paperMd], ["", ""])
  })

  it("a run whose review failed opens empty, without throwing", async () => {
    const runId = await createRun(db, "user_a", "gout")
    await saveStep(db, runId, { step: "review", status: "failed", error: "model down" })
    await saveStep(db, runId, { step: "report", status: "failed", error: "cut off", output: { resultsMd: "half a report" } })
    const view = runToView(await savedRun(runId))
    assert.deepEqual([view.disease, view.proteins.length, view.drugs.length, view.reviewMd], ["gout", 0, 0, ""])
    assert.equal(view.resultsMd, "", "a failed step's output is not shown as a result")
    assert.equal(view.status, "failed")
    assert.deepEqual(view.failedSteps, [{ step: "review", error: "model down" }, { step: "report", error: "cut off" }])
  })
})
