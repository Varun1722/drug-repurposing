// Turning a development stage (from ChEMBL, lib/chembl.ts) into the report's
// four blocks, and carrying the stage from the ligands sent to docking onto
// the results that come back (the Modal worker only echoes the fields it knows).

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { STAGE_LABELS, attachStages, classifyCompound, groupForReport, type CompoundClass } from "../lib/stage"
import { STAGES, type DockingResult, type DockingTarget, type Ligand, type Stage } from "../lib/types"

describe("classifyCompound", () => {
  // Every Stage against a "mainstream" category, any other category and none. Written out by hand
  // (not derived from the function) so a changed rule has to change this table.
  const CATEGORIES = ["mainstream", "repurposing_candidate", undefined] as const
  const TABLE: Record<Stage, [CompoundClass, CompoundClass, CompoundClass]> = {
    // Approved by some regulator: "disease purposed" only on the literature review's say-so.
    approved: ["disease_purposed", "repurposing", "repurposing"],
    // Not approved: the category cannot make them anything else.
    "phase-3": ["investigational", "investigational", "investigational"],
    "phase-2": ["investigational", "investigational", "investigational"],
    "phase-1": ["investigational", "investigational", "investigational"],
    preclinical: ["preclinical", "preclinical", "preclinical"],
    withdrawn: ["withdrawn", "withdrawn", "withdrawn"],
    unknown: ["unknown", "unknown", "unknown"],
  }

  it("the table covers every Stage", () => {
    assert.deepEqual(Object.keys(TABLE).sort(), [...STAGES].sort())
  })

  for (const stage of STAGES) {
    CATEGORIES.forEach((category, i) => {
      it(`${stage} + ${category ?? "no category"} -> ${TABLE[stage][i]}`, () => {
        assert.equal(classifyCompound(stage, category), TABLE[stage][i])
      })
    })
  }

  it("a result from a client that sent no stage is unknown, whatever its category", () => {
    for (const category of CATEGORIES) assert.equal(classifyCompound(undefined, category), "unknown")
  })
})

describe("stage labels", () => {
  it("give every stage its own words, and say approval is by any regulator", () => {
    assert.equal(new Set(Object.values(STAGE_LABELS)).size, STAGES.length)
    assert.match(STAGE_LABELS.approved, /any regulator/)
    assert.doesNotMatch(Object.values(STAGE_LABELS).join(" "), /FDA/)
  })
})

describe("groupForReport", () => {
  const result = (stage: Stage | undefined, category?: string): DockingResult => ({
    name: `${stage ?? "none"}-${category ?? "none"}`,
    poseScore: 0.5,
    vinaAffinity: null, cnnAffinity: null,
    mechanism: "",
    fdaStatus: "",
    source: "",
    proteinTarget: "EGFR",
    pdbId: "1ABC",
    round: 1,
    stage,
    category,
  })
  const everything = [...STAGES, undefined].flatMap((stage) => ["mainstream", "repurposing_candidate", undefined].map((c) => result(stage, c)))

  it("puts every result in exactly one of four blocks", () => {
    const groups = groupForReport(everything)
    assert.deepEqual(Object.keys(groups).sort(), ["disease_purposed", "not_approved", "repurposing", "set_aside"])
    assert.equal(Object.values(groups).flat().length, everything.length)
  })

  it("only approved compounds are in a candidate block; withdrawn and unknown are set aside", () => {
    const groups = groupForReport(everything)
    for (const r of [...groups.disease_purposed, ...groups.repurposing]) assert.equal(r.stage, "approved", r.name)
    assert.deepEqual(
      [...new Set(groups.set_aside.map((r) => r.stage))].sort(),
      [undefined, "unknown", "withdrawn"].sort()
    )
    assert.deepEqual([...new Set(groups.not_approved.map((r) => r.stage))].sort(), ["phase-1", "phase-2", "phase-3", "preclinical"])
  })

  it("does not change its input", () => {
    const input = [result("approved", "mainstream")]
    groupForReport(input)
    assert.equal(input.length, 1)
  })
})

describe("attachStages", () => {
  const ligand = (name: string, stage: Stage, category?: string): Ligand => ({
    name,
    smiles: "CCO",
    mechanism: "",
    fdaStatus: "",
    source: "",
    stage,
    category,
  })
  const target = (protein: string, ...ligands: Ligand[]): DockingTarget => ({ protein, pdbId: "1ABC", pdbContentB64: null, ligands })
  const result = (name: string, proteinTarget: string): DockingResult => ({
    name,
    poseScore: 0.5,
    vinaAffinity: -7, cnnAffinity: null,
    mechanism: "",
    fdaStatus: "",
    source: "",
    proteinTarget,
    pdbId: "1ABC",
    round: 1,
  })

  it("copies the stage and category of the ligand with the same protein and name", () => {
    const targets = [target("EGFR", ligand("gefitinib", "approved", "mainstream"), ligand("zzz", "phase-2"))]
    const [r] = attachStages([result("gefitinib", "EGFR")], targets)
    assert.equal(r.stage, "approved")
    assert.equal(r.category, "mainstream")
  })

  it("matches per protein: the same drug can differ between two targets' ligand lists", () => {
    const targets = [target("EGFR", ligand("d", "approved")), target("KRAS", ligand("d", "phase-3"))]
    const out = attachStages([result("d", "KRAS"), result("d", "EGFR")], targets)
    assert.deepEqual(out.map((r) => r.stage), ["phase-3", "approved"])
  })

  it("a result with no matching ligand gets 'unknown', not a guess", () => {
    const [r] = attachStages([result("ghost", "EGFR")], [target("EGFR", ligand("other", "approved"))])
    assert.equal(r.stage, "unknown")
  })

  it("does not change its inputs", () => {
    const input = result("gefitinib", "EGFR")
    attachStages([input], [target("EGFR", ligand("gefitinib", "approved"))])
    assert.equal("stage" in input, false)
  })
})
