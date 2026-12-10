// 002a: one saved docking score, followed from the database to everything that shows or sends it.
// The number is GNINA's CNN pose score (0 to 1). It used to be saved, passed on and printed as a
// "confidence", once even as a percentage. A real Postgres (PGlite), the real route handlers and a
// fake network; the model is a stub, so what is checked is the text the app sends it.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { eq } from "drizzle-orm"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as analyze } from "../app/api/analyze/route"
import { POST as chat } from "../app/api/chat/route"
import { POST as report } from "../app/api/report/route"
import { listItemToConversation, savedRunToPanelProps, type RunListItem } from "../components/sections/chat-app/run-conversation"
import { getDb } from "../lib/db"
import { runs } from "../lib/db-schema"
import { createRun, getRunDetail, refreshDockSummary, saveDockResults, saveStep } from "../lib/runs"
import { runToView, type SavedRun } from "../lib/run-view"
import { readSummary } from "../lib/saved-scores"
import type { DockingResult } from "../lib/types"
import { mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

let runId: string
let closeRun: () => Promise<void>
let http: ReturnType<typeof mockFetch>
const savedKey = process.env.OPENAI_API_KEY

before(async () => void ({ runId, close: closeRun } = await testRun()))
after(() => closeRun())
beforeEach(() => {
  process.env.OPENAI_API_KEY = "test-key"
  http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
  console.log = () => {}
})
afterEach(() => {
  http.restore()
  if (savedKey === undefined) delete process.env.OPENAI_API_KEY
  else process.env.OPENAI_API_KEY = savedKey
})

// 0.875 and -8.5 are exact in binary, so a value that survives the database compares with ===.
const POSE = 0.875
const AFFINITY = -8.5
const CNN = 6.25
const dock = (extra: Partial<DockingResult> = {}): DockingResult => ({
  name: "Baricitinib", proteinTarget: "BTK", poseScore: POSE, cnnAffinity: CNN, vinaAffinity: AFFINITY, mechanism: "JAK inhibitor",
  fdaStatus: "Approved", source: "pubchem_cid_44205240", pdbId: "3GEN", round: 1, stage: "approved", category: "repurposing_candidate",
  ...extra,
})
const target = { protein: "BTK", pdbId: "3GEN", pdbContentB64: null, ligands: [] }

/** A fresh run with its docking rows saved the way a finished docking job saves them. */
async function recordedRun(...results: DockingResult[]): Promise<string> {
  const id = await createRun(getDb(), "user_test", "lupus")
  await saveStep(getDb(), id, { step: "review", output: { proteins: ["BTK", "JAK1"], drugs: [], reviewMd: "" } })
  await saveDockResults(getDb(), id, 1, results)
  await refreshDockSummary(getDb(), id)
  return id
}

/** What the browser gets from GET /api/runs/[id]: the stored row, through JSON. */
async function reopen(id: string): Promise<SavedRun> {
  return JSON.parse(JSON.stringify(await getRunDetail(getDb(), "user_test", id))) as SavedRun
}

const post = (path: string, body: unknown) => new Request(`http://t${path}`, { method: "POST", body: JSON.stringify(body) })
const NO_CONFIDENCE = /confiden/i
const NO_PERCENT = /\d\s*%/
// The one sentence the docking prompts use to forbid the word. It has to name the word, so every check
// that looks for "confidence" reads the text with this sentence taken out.
const RULE = 'rates the docked pose only: never call it a confidence, never call a result "high-confidence", and never describe it as a probability that a drug binds or works.'

/** The prompt text sent to the model so far (every message of every call), minus the rule above. */
const sentToModel = () =>
  http.calls
    .filter((c) => c.url.includes("api.openai.com"))
    .flatMap((c) => (JSON.parse(String(c.init.body)).messages as { content: string }[]).map((m) => m.content))
    .join("\n")
    .replaceAll(RULE, "")

describe("a saved docking score, reopened", () => {
  it("is the same number in the database, the reopened view and the results panel, under its real name", async () => {
    const id = await recordedRun(dock())
    const stored = (await getRunDetail(getDb(), "user_test", id))!.dockingResults
    assert.equal(stored[0].confidence, POSE, "before: the value as saved, in the column that still has its old name")

    const saved = await reopen(id)
    const view = runToView(saved)
    const [drug] = view.drugs
    assert.equal(drug.poseScore, POSE, "after: the table row")
    assert.equal(view.dockingResults[0].poseScore, POSE, "after: the result the page keeps")
    assert.deepEqual(savedRunToPanelProps(saved).metrics[drug.id], { poseScore: POSE, vinaAffinity: AFFINITY, settings: null }, "after: what the panel renders")
    assert.ok(!("confidenceScore" in drug) && !("confidence" in drug), "the display row has no confidence field")
  })

  it("keeps an absent affinity absent: null, not 0 kcal/mol", async () => {
    const id = await recordedRun(dock({ vinaAffinity: null }))
    assert.equal((await getRunDetail(getDb(), "user_test", id))!.dockingResults[0].affinity, null)

    const saved = await reopen(id)
    const view = runToView(saved)
    assert.equal(view.dockingResults[0].vinaAffinity, null)
    assert.deepEqual(savedRunToPanelProps(saved).metrics[view.drugs[0].id], { poseScore: POSE, vinaAffinity: null, settings: null })
  })

  it("gives the proteins no invented confidence", async () => {
    const view = runToView(await reopen(await recordedRun(dock())))
    assert.deepEqual(view.proteins.map((p) => p.name), ["BTK", "JAK1"])
    assert.ok(view.proteins.every((p) => !("confidence" in p)), "the 90, 85, 80 ... by position is gone")
  })
})

describe("the saved summary", () => {
  it("is written with the pose score under its real name", async () => {
    const { run } = (await getRunDetail(getDb(), "user_test", await recordedRun(dock())))!
    assert.deepEqual(run.summary.top, [{ drug: "Baricitinib", protein: "BTK", poseScore: POSE }])
  })

  it("is read the same whether it was saved before the rename or after", async () => {
    const id = await recordedRun(dock())
    const item = async (): Promise<RunListItem> => {
      const { run } = (await reopen(id)) as SavedRun
      return { ...run, title: null, favorite: false, updatedAt: run.createdAt }
    }
    const top = async () => listItemToConversation(await item()).run?.summary.top

    await getDb().update(runs).set({ summary: { docked: 1, top: [{ drug: "Baricitinib", protein: "BTK", confidence: POSE }] } }).where(eq(runs.id, id))
    assert.deepEqual(await top(), [{ drug: "Baricitinib", protein: "BTK", poseScore: POSE }], "saved as `confidence`")

    await refreshDockSummary(getDb(), id)
    assert.deepEqual(await top(), [{ drug: "Baricitinib", protein: "BTK", poseScore: POSE }], "saved as `poseScore`")
  })

  it("drops an entry with no score instead of inventing one, and adds nothing to a run that never docked", () => {
    assert.deepEqual(readSummary({ top: [{ drug: "a", protein: "p" }, { drug: "b", protein: "p", confidence: 0.5 }] }).top, [{ drug: "b", protein: "p", poseScore: 0.5 }])
    assert.deepEqual(readSummary({ proteins: 3 }), { proteins: 3 })
  })
})

describe("the text the app sends to the model", () => {
  it("chat: names the pose score, says what it is, and has no confidence or percentage", async () => {
    const context = { disease: "lupus", dockingResults: [{ name: "Baricitinib", poseScore: POSE, protein: "BTK", mechanism: "JAK inhibitor" }] }
    assert.equal((await chat(post("/api/chat", { question: "which drug?", context, runId }))).status, 200)
    const sent = sentToModel()
    assert.match(sent, /Baricitinib: pose score 0\.88 against BTK \(JAK inhibitor\)/)
    assert.match(sent, /GNINA CNN, 0 to 1; not a probability that the drug works/)
    assert.doesNotMatch(sent, NO_CONFIDENCE)
    assert.doesNotMatch(sent, NO_PERCENT)
  })

  it("chat: a page loaded before the rename (it sends `confidence`) gets no score, not a crash or a made-up one", async () => {
    const context = { dockingResults: [{ name: "Baricitinib", confidence: 0.9, protein: "BTK", mechanism: "m" }] }
    assert.equal((await chat(post("/api/chat", { question: "q", context, runId }))).status, 200)
    const sent = sentToModel()
    assert.match(sent, /Baricitinib: no pose score against BTK/)
    assert.doesNotMatch(sent, NO_PERCENT)
  })

  it("report: the overview and the category tables label the number a pose score, with no confidence or percentage", async () => {
    const allResults = [dock(), dock({ name: "Aspirin", mechanism: "COX inhibitor", poseScore: 0.25, category: "mainstream" })]
    const out = await report(post("/api/report", { disease: "lupus", allResults, targets: [target], runId }))
    assert.equal(out.status, 200)
    const sent = sentToModel()
    assert.match(sent, /\| Rank \| Drug \| Pose score \| Stage \(ChEMBL\) \| Mechanism \|/)
    assert.match(sent, /\| Rank \| Compound \| Pose score \|/)
    assert.match(sent, /Pose score: GNINA CNN pose score, 0 to 1/)
    assert.match(sent, /Baricitinib \| 0\.8750 \|/)
    assert.doesNotMatch(sent, NO_CONFIDENCE)
    assert.doesNotMatch(sent, NO_PERCENT)
  })

  it("analyze: the results the model reads carry `pose_score`, sorted by it, and no confidence", async () => {
    http.restore()
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "not json" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const dockingResults = [dock(), dock({ name: "Aspirin", poseScore: 0.25 })]
    await analyze(post("/api/analyze", { disease: "lupus", dockingResults, round: 1, runId }))
    const sent = sentToModel()
    assert.match(sent, /pose_score/)
    assert.match(sent, /sorted by GNINA CNN pose score, 0 to 1/)
    assert.doesNotMatch(sent, NO_CONFIDENCE)
  })

  it("every prompt that sees docking numbers forbids calling the pose score a confidence, and none uses the word otherwise", () => {
    const root = join(import.meta.dirname ?? __dirname, "..", "prompts")
    const files = ["analysis", "chat", "paper", "report"].flatMap((dir) => readdirSync(join(root, dir)).map((f) => join(dir, f)))
    assert.ok(files.length >= 10, "found the prompt files")
    const seesDocking = [
      "analysis/reasoning_decision", "chat/answer", "paper/abstract", "paper/conclusion_from_full_text",
      "paper/results", "report/conclusion", "report/methodology", "report/results",
    ]
    for (const id of seesDocking) assert.ok(readFileSync(join(root, `${id}.prompt`), "utf8").includes(RULE), `${id} has the rule`)
    for (const file of files) assert.doesNotMatch(readFileSync(join(root, file), "utf8").replaceAll(RULE, ""), NO_CONFIDENCE, file)
  })
})
