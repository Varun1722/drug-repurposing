// 002d: what the report tells the model about each compound's development stage. The stage comes from
// ChEMBL (lib/chembl.ts). It used to put every compound that was not approved, from phase 3 to withdrawn
// to "no record", under one heading, "Novel / Research Compounds", and called approval "FDA-approved".
// The real report handler runs against a stubbed model, so what is checked is the text sent to it.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { after, before, describe, it } from "node:test"

import { POST as report } from "../app/api/report/route"
import type { DockingResult, Stage } from "../lib/types"
import { mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

const dock = (name: string, stage: Stage | undefined, category: string | undefined, poseScore: number): DockingResult => ({
  name, proteinTarget: "BTK", poseScore, cnnAffinity: null, vinaAffinity: -7.5, mechanism: "m",
  fdaStatus: "", source: "pubchem", pdbId: "3GEN", round: 1, stage, category,
})
// One compound for each way the classifier can go. Rofecoxib is called mainstream by the review but was withdrawn.
const RESULTS = [
  dock("Metformin", "approved", "mainstream", 0.9),
  dock("Baricitinib", "approved", "repurposing_candidate", 0.8),
  dock("Telaglenastat", "phase-2", "repurposing_candidate", 0.7),
  dock("SB203580", "preclinical", undefined, 0.6),
  dock("Thalidomide", "withdrawn", "repurposing_candidate", 0.95),
  dock("Rofecoxib", "withdrawn", "mainstream", 0.85),
  dock("Zorbexin", "unknown", "repurposing_candidate", 0.99),
  dock("Nostage", undefined, undefined, 0.5),
]
const SET_ASIDE = ["Thalidomide", "Rofecoxib", "Zorbexin", "Nostage"]

let closeRun: () => Promise<void>
let messages: string[]
const savedKey = process.env.OPENAI_API_KEY

before(async () => {
  const run = await testRun()
  closeRun = run.close
  process.env.OPENAI_API_KEY = "test-key"
  const log = console.log
  console.log = () => {}
  const http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
  try {
    const target = { protein: "BTK", pdbId: "3GEN", pdbContentB64: null, ligands: [] }
    const body = JSON.stringify({ disease: "lupus", allResults: RESULTS, targets: [target], runId: run.runId })
    const out = await report(new Request("http://t/api/report", { method: "POST", body }))
    assert.equal(out.status, 200)
    messages = http.calls
      .filter((c) => c.url.includes("api.openai.com"))
      .flatMap((c) => (JSON.parse(String(c.init.body)).messages as { content: string }[]).map((m) => m.content))
  } finally {
    http.restore()
    console.log = log
  }
})
after(async () => {
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = savedKey
  await closeRun()
})

/** The text of one lettered group in the results prompt, from its heading to the next one. */
function group(letter: "A" | "B" | "C" | "D"): string {
  const results = messages.find((m) => m.includes("### A. "))
  assert.ok(results, "the results prompt was sent")
  const parts = results.split(/^### (?=[A-D]\. )/m)
  const found = parts.find((p) => p.startsWith(`${letter}. `))
  assert.ok(found, `group ${letter} is in the prompt`)
  return found
}

describe("report input: four groups by stage", () => {
  it("A holds the approved compound the review calls mainstream, and nothing else", () => {
    const a = group("A")
    assert.match(a, /Metformin/)
    for (const other of ["Baricitinib", "Telaglenastat", "SB203580", ...SET_ASIDE]) assert.doesNotMatch(a, new RegExp(other), other)
  })

  it("B, the repurposing block, holds only the approved compound that is not called mainstream", () => {
    const b = group("B")
    assert.match(b, /Baricitinib/)
    for (const other of ["Metformin", "Telaglenastat", "SB203580", ...SET_ASIDE]) assert.doesNotMatch(b, new RegExp(other), other)
  })

  it("C holds the investigational and the preclinical compound, each with its own stage", () => {
    const c = group("C")
    assert.match(c, /Telaglenastat[^\n]*Phase 2/)
    assert.match(c, /SB203580[^\n]*Preclinical/)
    for (const other of ["Metformin", "Baricitinib", ...SET_ASIDE]) assert.doesNotMatch(c, new RegExp(other), other)
  })

  it("withdrawn and unknown compounds, including a withdrawn 'mainstream' one, are only in D, which says they are not candidates", () => {
    const d = group("D")
    assert.match(d, /NOT repurposing candidates/)
    assert.match(d, /Thalidomide[^\n]*Withdrawn/)
    assert.match(d, /Rofecoxib[^\n]*Withdrawn/)
    assert.match(d, /Zorbexin[^\n]*Unknown/)
    for (const name of SET_ASIDE) assert.match(d, new RegExp(name), name)
    for (const other of ["Metformin", "Baricitinib", "Telaglenastat", "SB203580"]) assert.doesNotMatch(d, new RegExp(other), other)
  })

  it("the conclusion's repurposing data is the approved, non-mainstream compound only", () => {
    const conclusion = messages.find((m) => m.includes("Repurposing leaderboard data"))
    assert.ok(conclusion)
    const data = conclusion.slice(conclusion.indexOf("Repurposing leaderboard data"), conclusion.indexOf("The Conclusion MUST"))
    assert.match(data, /Baricitinib/)
    for (const other of ["Metformin", "Telaglenastat", "SB203580", ...SET_ASIDE]) assert.doesNotMatch(data, new RegExp(other), other)
  })

  it("the overview says what 'Approved' and 'Unknown' mean, and the tables say any regulator", () => {
    const sent = messages.join("\n")
    assert.match(sent, /Stage: development stage from ChEMBL\. "Approved" means approved by at least one regulator in any country, not necessarily for lupus/)
    assert.match(sent, /Baricitinib[^\n]*Approved \(any regulator\)/)
  })

  it("nothing sent says FDA, 'novel' or 'not yet FDA-approved' about a compound", () => {
    const sent = messages.join("\n")
    assert.doesNotMatch(sent, /\bFDA\b/)
    assert.doesNotMatch(sent, /novel/i)
  })
})

describe("prompts", () => {
  const root = join(import.meta.dirname ?? __dirname, "..", "prompts")
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".prompt"))
    .map((f) => [f, readFileSync(join(root, f), "utf8")] as const)

  it("finds the prompts", () => assert.ok(files.length >= 16))

  it("no prompt asks for clinical or safety implications, or leans on repurposed drugs' safety record", () => {
    for (const [file, text] of files) {
      assert.doesNotMatch(text, /clinical implications?/i, file)
      assert.doesNotMatch(text, /safety (implications?|profiles?|record)/i, file)
      assert.doesNotMatch(text, /accelerated clinical trials?/i, file)
    }
  })

  it("the report prompts do not call approval FDA approval or non-approved compounds 'novel'", () => {
    for (const [file, text] of files.filter(([f]) => f.startsWith("report"))) {
      assert.doesNotMatch(text, /FDA/, file)
      assert.doesNotMatch(text, /novel/i, file)
    }
  })

  it("the conclusion states what the pose scores do not show", () => {
    const conclusion = files.find(([f]) => f.endsWith("conclusion.prompt") && f.startsWith("report"))?.[1] ?? ""
    assert.match(conclusion, /What These Numbers Do Not Show/)
  })
})
