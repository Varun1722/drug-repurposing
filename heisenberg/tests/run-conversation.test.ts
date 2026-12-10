// How a saved run becomes a sidebar conversation, a thread and a results panel
// (components/sections/chat-app/run-conversation.ts). Pure functions, so no database is needed.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  STALE_RUN_MS,
  listItemToConversation,
  runProgress,
  runTitle,
  savedRunToMessages,
  savedRunToPanelProps,
  type RunListItem,
} from "../components/sections/chat-app/run-conversation"
import { MAX_DOCKING_ROUND } from "../lib/rounds"
import type { SavedRun } from "../lib/run-view"

const item = (extra: Partial<RunListItem> = {}): RunListItem => ({
  id: "run-1",
  disease: "systemic lupus erythematosus",
  title: null,
  favorite: false,
  status: "done",
  stage: "paper",
  summary: {},
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T11:00:00.000Z",
  ...extra,
})

const ligand = (name: string) => ({ name, smiles: "CCO", mechanism: "m", fdaStatus: "Approved", source: "pubchem_cid_1", stage: "approved" as const })

function saved(extra: Partial<SavedRun> = {}, status: SavedRun["run"]["status"] = "done"): SavedRun {
  return {
    run: { id: "run-1", disease: "lupus", status, stage: "paper", summary: {}, createdAt: "2026-11-30T10:00:00.000Z" },
    steps: [
      { step: "review", round: 1, status: "done", error: null, output: { proteins: ["BTK", "JAK1"], drugs: [{ drug: "Baricitinib", proteins: ["JAK1"], mechanism: "JAK inhibitor", fdaStatus: "Approved", category: "repurposing_candidate" }], reviewMd: "REVIEW TEXT", papersAnalyzed: 12 } },
      { step: "structures", round: 1, status: "done", error: null, output: { targets: [{ protein: "JAK1", pdbId: "4E4L", pdbContentB64: null, ligands: [ligand("Baricitinib")] }] } },
      { step: "analyze", round: 1, status: "done", error: null, output: { action: "proceed", rationale: "r", hypothesis: "JAK1 blockade" } },
      { step: "report", round: 1, status: "done", error: null, output: { resultsMd: "RESULTS TEXT" } },
      { step: "paper", round: 1, status: "done", error: null, output: { paperMd: "PAPER TEXT" } },
    ],
    dockingResults: [
      { round: 1, protein: "JAK1", drug: "Baricitinib", pdbId: "4E4L", stage: "approved", category: "repurposing_candidate", confidence: 0.7, affinity: -7.1, mechanism: "JAK inhibitor", fdaStatus: "Approved", source: "pubchem_cid_1", poses: null },
      { round: 1, protein: "BTK", drug: "Baricitinib", pdbId: "3GEN", stage: "approved", category: "repurposing_candidate", confidence: 0.9, affinity: -8.4, mechanism: "JAK inhibitor", fdaStatus: "Approved", source: "pubchem_cid_1", poses: null },
    ],
    chat: [],
    ...extra,
  }
}

describe("listItemToConversation", () => {
  it("shows the disease until the run is renamed, then the title", () => {
    assert.equal(listItemToConversation(item()).title, "systemic lupus erythematosus")
    assert.equal(listItemToConversation(item({ title: "SLE targets" })).title, "SLE targets")
    assert.equal(runTitle({ title: null, disease: "d" }), "d")
  })

  it("carries the star, the date and the status, and has not loaded the thread yet", () => {
    const c = listItemToConversation(item({ favorite: true, status: "failed" }))
    assert.equal(c.favorite, true)
    assert.equal(c.createdAt, Date.parse("2026-11-30T10:00:00.000Z"))
    assert.deepEqual(c.messages, [])
    assert.equal(c.run?.loaded, false)
    assert.equal(c.run?.status, "failed")
  })
})

describe("runProgress", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z")
  it("finished and failed runs read as completed and error", () => {
    assert.equal(runProgress({ status: "done", updatedAt: 0 }, now), "completed")
    assert.equal(runProgress({ status: "failed", updatedAt: 0 }, now), "error")
  })

  it("a run still marked running is running while recent, and stopped once it has been quiet for an hour", () => {
    assert.equal(runProgress({ status: "running", updatedAt: now - 5 * 60 * 1000 }, now), "running")
    assert.equal(runProgress({ status: "running", updatedAt: now - STALE_RUN_MS - 1 }, now), "cancelled")
  })
})

describe("008c: a cancelled run", () => {
  const now = Date.parse("2026-11-30T12:00:00.000Z")
  it("reads as cancelled however recently it was touched (the researcher's choice, not a quiet run)", () => {
    assert.equal(runProgress({ status: "cancelled", updatedAt: now }, now), "cancelled")
  })

  it("has a label of its own in the read-only results panel, distinct from the other three (no `undefined` badge)", () => {
    const labels = (["done", "failed", "running", "cancelled"] as const).map((status) => {
      const label = savedRunToPanelProps(saved({}, status)).savedRun?.label
      assert.equal(typeof label, "string", status)
      assert.ok(label!.length > 0, status)
      return label
    })
    assert.equal(new Set(labels).size, 4)
    assert.match(savedRunToPanelProps(saved({}, "cancelled")).savedRun!.label, /cancel/i)
  })
})

describe("savedRunToMessages", () => {
  it("asks the disease, then answers with the paper when there is one", () => {
    const [q, a] = savedRunToMessages(saved())
    assert.equal(q.role, "user")
    assert.equal(q.role === "user" && q.text, "lupus")
    assert.equal(a.role, "assistant")
    assert.equal(a.role === "assistant" && a.text, "PAPER TEXT")
  })

  it("falls back to the results report, then the literature review", () => {
    const noPaper = saved({ steps: saved().steps.filter((s) => s.step !== "paper") })
    assert.equal((savedRunToMessages(noPaper)[1] as { text: string }).text, "RESULTS TEXT")
    const reviewOnly = saved({ steps: saved().steps.filter((s) => s.step === "review" || s.step === "structures") })
    assert.equal((savedRunToMessages(reviewOnly)[1] as { text: string }).text, "REVIEW TEXT")
  })

  it("lists the steps in order, with docking before the reasoning step and a short summary each", () => {
    const answer = savedRunToMessages(saved())[1]
    assert.ok(answer.role === "assistant")
    assert.deepEqual(answer.trace.map((t) => t.label), ["Literature review", "Protein structures", "Docking", "Reading the docking results", "Results report", "Research paper"])
    assert.equal(answer.trace[0].output, "2 proteins, 1 drug, 12 papers")
    assert.equal(answer.trace[2].output, "2 drug–protein pairs, 1 round")
    assert.ok(answer.trace.every((t) => t.status === "done"))
  })

  it("marks a failed step with its saved error and says so in the answer", () => {
    const run = saved({ steps: [...saved().steps.slice(0, 2), { step: "report", round: 1, status: "failed", output: null, error: "model timed out" }] })
    const answer = savedRunToMessages(run)[1]
    assert.ok(answer.role === "assistant")
    const failed = answer.trace.find((t) => t.status === "failed")
    assert.equal(failed?.output, "model timed out")
    assert.match(answer.text, /Results report failed: model timed out/)
  })

  it("names the drugs PubChem had no structure for, once each, and says nothing for runs saved before they were recorded", () => {
    const missing = (drug: string, protein: string) => ({ protein, drug, reason: "no_structure" })
    const steps = saved().steps.map((s) =>
      s.step === "structures" ? { ...s, output: { ...(s.output as object), drugsWithoutStructure: [missing("Belimumab", "BTK"), missing("Belimumab", "JAK1"), missing("Anifrolumab", "BTK")] } } : s
    )
    const answer = savedRunToMessages(saved({ steps }))[1]
    assert.ok(answer.role === "assistant")
    assert.match(answer.text, /2 drugs left out: no structure in PubChem: Belimumab, Anifrolumab\./)
    const old = savedRunToMessages(saved())[1]
    assert.ok(old.role === "assistant" && !/left out/.test(old.text))
  })

  it("says a run that never finished did not finish, and a failed one with nothing says it failed", () => {
    const running = savedRunToMessages(saved({}, "running"))[1]
    assert.ok(running.role === "assistant")
    assert.match(running.text, /did not finish/)
    const empty = savedRunToMessages(saved({ steps: [], dockingResults: [] }, "failed"))[1]
    assert.ok(empty.role === "assistant")
    assert.match(empty.text, /failed before it produced a review/)
  })

  it("is never an error message, so the thread's Retry (which runs the mock) cannot appear", () => {
    const failedRun = savedRunToMessages(saved({ steps: [], dockingResults: [] }, "failed"))
    for (const m of failedRun) if (m.role === "assistant") assert.equal(m.status, "done")
  })

  it("appends the follow-up chat in order and leaves system messages out", () => {
    const chat = [
      { id: "c1", role: "system" as const, content: "context", createdAt: "2026-11-30T10:05:00.000Z" },
      { id: "c2", role: "user" as const, content: "why JAK1?", createdAt: "2026-11-30T10:06:00.000Z" },
      { id: "c3", role: "assistant" as const, content: "because", createdAt: "2026-11-30T10:07:00.000Z" },
    ]
    const messages = savedRunToMessages(saved({ chat }))
    assert.deepEqual(messages.slice(2).map((m) => [m.role, m.role === "user" ? m.text : (m as { text: string }).text]), [["user", "why JAK1?"], ["assistant", "because"]])
  })
})

describe("savedRunToPanelProps", () => {
  it("is read-only and labelled with how the run ended", () => {
    assert.equal(savedRunToPanelProps(saved()).savedRun?.label, "Saved run (finished)")
    assert.equal(savedRunToPanelProps(saved({}, "failed")).savedRun?.label, "Saved run (failed)")
    assert.equal(savedRunToPanelProps(saved({}, "running")).savedRun?.label, "Saved run (not finished)")
  })

  it("gives each drug its best pose score and the affinity of that same pose", () => {
    const p = savedRunToPanelProps(saved())
    assert.equal(p.drugs?.length, 1)
    const id = p.drugs![0].id
    assert.deepEqual(p.metrics[id], { poseScore: 0.9, vinaAffinity: -8.4, settings: null })
    assert.equal(p.dockStatuses[id], "complete")
    assert.equal(p.phase, "complete")
    assert.equal(p.maxRounds, MAX_DOCKING_ROUND)
    assert.equal(p.selectedDrugIds.size, 0)
  })

  it("is 'ready' with no scores when the run never docked, and lists failed steps as warnings", () => {
    const run = saved({
      dockingResults: [],
      steps: [...saved().steps.slice(0, 2), { step: "analyze", round: 1, status: "failed", output: null, error: "bad json" }],
    })
    const p = savedRunToPanelProps(run)
    assert.equal(p.phase, "ready")
    assert.deepEqual(p.metrics, {})
    assert.deepEqual(p.warnings, ["Reading the docking results failed: bad json"])
    assert.equal(p.drugs?.length, 1)
  })
})
