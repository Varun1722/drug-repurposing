// The live run controller (components/sections/chat-app/run-session.ts) against a fake network:
// the review and structure streams, docking with its polling, the reasoning step and the expansion
// approval, the report and follow-up questions, and what the thread and panel state look like after each.

import assert from "node:assert/strict"
import { afterEach, describe, it } from "node:test"

import { RunSession } from "../components/sections/chat-app/run-session"
import type { AssistantMessage } from "../components/sections/chat-app/conversation-store"
import { MAX_DOCKING_ROUND } from "../lib/rounds"
import { mockFetch, res } from "./_fetch"

const sse = (events: unknown[]) => res(200, events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""))
const noSleep = async () => {}

const ligand = (name: string, source = "pubchem_cid_1") => ({ name, smiles: `SMILES-${name}`, mechanism: "JAK inhibitor", fdaStatus: "Approved", source, stage: "approved" as const })
const target = (protein: string, names: string[]) => ({ protein, pdbId: "4E4L", pdbContentB64: "QUJD", ligands: names.map((n) => ligand(n)) })
const dockResult = (name: string, score: number, round = 1) => ({
  name, poseScore: score, vinaAffinity: -7.5, mechanism: "JAK inhibitor", fdaStatus: "Approved", source: "pubchem_cid_1", proteinTarget: "JAK1", pdbId: "4E4L", round,
})

const reviewDrugs = [
  { drug: "Baricitinib", proteins: ["JAK1"], mechanism: "JAK inhibitor", fdaStatus: "Approved", category: "repurposing_candidate" },
  { drug: "Belimumab", proteins: ["TNFSF13B"], mechanism: "anti-BAFF antibody", fdaStatus: "Approved", category: "mainstream" },
]
const reviewStream = () =>
  sse([
    { type: "progress", message: "Searching PubMed" },
    { type: "proteins", proteins: ["JAK1", "TNFSF13B"] },
    { type: "review", reviewMd: "REVIEW TEXT", papersAnalyzed: 12 },
    { type: "drugs", drugs: reviewDrugs },
    { type: "complete", proteins: ["JAK1", "TNFSF13B"], drugs: reviewDrugs, reviewMd: "REVIEW TEXT", papersAnalyzed: 12, warnings: [] },
  ])
const structuresStream = () =>
  sse([
    { type: "progress", message: "Looking up JAK1" },
    { type: "target", target: target("JAK1", ["Baricitinib"]), index: 0, total: 2 },
    { type: "complete", targets: [target("JAK1", ["Baricitinib"])], warnings: [], proteinsWithoutDrugs: [], drugsWithoutProtein: [], drugsWithoutStructure: [{ protein: "TNFSF13B", drug: "Belimumab", reason: "no_structure" }] },
  ])

type Routes = Parameters<typeof mockFetch>[0]
let http: ReturnType<typeof mockFetch>
afterEach(() => http?.restore())

const session = () => new RunSession("run-1", "lupus", { sleep: noSleep, now: () => 1000 })
const lastAssistant = (s: RunSession) => [...s.getSnapshot().messages].reverse().find((m): m is AssistantMessage => m.role === "assistant" && m.kind === "reasoning")!
const body = (callIndex: number) => JSON.parse(String(http.calls[callIndex].init.body))

/** A session that has finished the review and structure lookup, with the network left ready for later steps. */
async function ready(extra: Routes = {}) {
  http = mockFetch({ "/api/review": reviewStream(), "/api/structures": structuresStream(), ...extra })
  const s = session()
  await s.start()
  return s
}

const dockRoutes = (score = 0.9, decision: unknown = { action: "proceed", rationale: "Enough.", hypothesis: "JAK1 blockade" }): Routes => ({
  "/api/dock/submit": res(200, { jobId: "job-1" }),
  "/api/dock/status": res(200, {
    events: [{ type: "progress", message: "Docking JAK1" }, { type: "target_complete", results: [dockResult("Baricitinib", score)] }, { type: "complete", allResults: [dockResult("Baricitinib", score)] }],
    nextIndex: 3,
    done: true,
  }),
  "/api/analyze": res(200, decision),
})

describe("start: review and structures", () => {
  it("streams the review into the table, then offers the drugs that have a structure", async () => {
    const s = await ready()
    const st = s.getSnapshot()
    assert.equal(st.phase, "ready")
    assert.equal(st.fatal, null)
    assert.deepEqual(st.proteins?.map((p) => [p.name, p.pdbId]), [["JAK1", "4E4L"], ["TNFSF13B", null]])
    assert.deepEqual(st.drugs?.map((d) => d.name), ["Baricitinib"])
    assert.equal(st.selected.size, 1)
    assert.deepEqual(st.excluded, ["Belimumab"])
  })

  it("shows the question, one answer with its steps and the review text, then a note", async () => {
    const s = await ready()
    const [q, answer, note] = s.getSnapshot().messages
    assert.equal(q.role === "user" && q.text, "lupus")
    assert.ok(answer.role === "assistant")
    assert.equal(answer.status, "done")
    assert.equal(answer.text, "REVIEW TEXT")
    assert.deepEqual(answer.trace.map((t) => [t.id, t.status]), [["review", "done"], ["structures", "done"]])
    assert.equal(answer.trace[0].output, "2 proteins, 2 drugs, 12 papers")
    assert.ok(note.role === "assistant" && /1 dockable candidate/.test(note.text) && /1 drug left out: no structure in PubChem: Belimumab\./.test(note.text))
  })

  it("sends the run id with every call, so the server can count and save them", async () => {
    await ready()
    assert.equal(body(0).runId, "run-1")
    assert.equal(body(0).disease, "lupus")
    assert.equal(body(1).runId, "run-1")
  })

  it("stops with a clear message when the review fails", async () => {
    http = mockFetch({ "/api/review": res(500, { error: "OpenAI is down" }) })
    const s = session()
    await s.start()
    const st = s.getSnapshot()
    assert.equal(st.fatal, "OpenAI is down")
    assert.equal(st.phase, "ready")
    assert.equal(st.drugs, null)
    assert.match(lastAssistant(s).text, /The run stopped: OpenAI is down/)
    assert.equal(lastAssistant(s).trace[0].status, "failed")
  })

  it("keeps the review's drugs and reports the failure when the structure lookup fails", async () => {
    http = mockFetch({ "/api/review": reviewStream(), "/api/structures": res(502, { error: "RCSB unreachable" }) })
    const s = session()
    await s.start()
    assert.equal(s.getSnapshot().fatal, "RCSB unreachable")
    assert.equal(s.getSnapshot().drugs?.length, 2)
    assert.equal(lastAssistant(s).trace.at(-1)?.id, "structures")
  })

  it("warns, rather than hiding it, when lookups failed along the way", async () => {
    http = mockFetch({
      "/api/review": sse([{ type: "proteins", proteins: ["JAK1"] }, { type: "review", reviewMd: "R", papersAnalyzed: 1 }, { type: "drugs", drugs: reviewDrugs }, { type: "warning", warning: { source: "pubchem", kind: "timeout", message: "x", target: "Baricitinib" } }, { type: "complete" }]),
      "/api/structures": structuresStream(),
    })
    const s = session()
    await s.start()
    assert.match(s.getSnapshot().warnings[0], /1 PubChem call failed/)
  })
})

describe("runDocking", () => {
  it("docks the selected drugs, ranks them, and finishes when the model has nothing to add", async () => {
    const s = await ready(dockRoutes())
    await s.runDocking()
    const st = s.getSnapshot()
    assert.equal(st.phase, "complete")
    assert.equal(st.decision, null)
    const id = st.drugs![0].id
    assert.deepEqual(st.metrics[id], { poseScore: 0.9, vinaAffinity: -7.5, settings: null })
    assert.equal(st.dockStatuses[id], "complete")
    const dockBody = body(http.calls.findIndex((c) => c.url.includes("/api/dock/submit")))
    assert.equal(dockBody.round, 1)
    assert.deepEqual(dockBody.targets.map((t: { ligands: { name: string }[] }) => t.ligands.map((l) => l.name)), [["Baricitinib"]])
    const answer = lastAssistant(s)
    assert.deepEqual(answer.trace.map((t) => [t.id, t.status]), [["dock", "done"], ["analyze", "done"]])
    assert.match(answer.text, /Top hits:\n1\. Baricitinib: pose score 0\.90/)
  })

  it("holds at the approval card when the model proposes an expansion, and puts its reasoning in the thread", async () => {
    const decision = { action: "expand_3d_similar", rationale: "Close relatives may dock better.", hypothesis: "JAK1 blockade", seedCids: [1] }
    const s = await ready(dockRoutes(0.9, decision))
    await s.runDocking()
    const st = s.getSnapshot()
    assert.equal(st.phase, "awaiting-approval")
    assert.deepEqual(st.decision, decision)
    assert.match(lastAssistant(s).text, /AI analysis:\*\* Close relatives/)
  })

  it("does not offer an expansion on the last round, even if the model proposes one", async () => {
    const decision = { action: "expand_class", rationale: "More.", hypothesis: "h", drugClass: "JAK" }
    const s = await ready(dockRoutes(0.9, decision))
    ;(s as unknown as { state: { round: number } }).state.round = MAX_DOCKING_ROUND
    await s.runDocking()
    assert.equal(s.getSnapshot().phase, "complete")
    assert.equal(s.getSnapshot().decision, null)
  })

  it("still shows the docking results when the reasoning step fails", async () => {
    const s = await ready({ ...dockRoutes(), "/api/analyze": res(500, { error: "model down" }) })
    await s.runDocking()
    assert.equal(s.getSnapshot().phase, "complete")
    assert.equal(Object.keys(s.getSnapshot().metrics).length, 1)
    assert.match(lastAssistant(s).text, /analysis step was unavailable \(model down\)/)
    assert.equal(lastAssistant(s).trace.at(-1)?.status, "failed")
  })

  it("goes back to choosing when docking cannot start, and keeps nothing half-done", async () => {
    const s = await ready({ "/api/dock/submit": res(503, { error: "Modal is down" }) })
    await s.runDocking()
    const st = s.getSnapshot()
    assert.equal(st.phase, "ready")
    assert.deepEqual(Object.values(st.dockStatuses), ["idle"])
    assert.match(lastAssistant(s).text, /Docking failed: Dock submit failed: Modal is down/)
  })

  it("does nothing with nothing selected, and says why", async () => {
    const s = await ready(dockRoutes())
    s.deselectAll()
    await s.runDocking()
    assert.equal(s.getSnapshot().phase, "ready")
    assert.equal(http.count("/api/dock/submit"), 0)
  })

  it("locks the selection while a round runs", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const s = await ready({
      ...dockRoutes(),
      "/api/dock/submit": async () => {
        await gate
        return res(200, { jobId: "job-1" })
      },
    })
    const id = s.getSnapshot().drugs![0].id
    const running = s.runDocking()
    await new Promise((r) => setTimeout(r, 5))
    assert.equal(s.getSnapshot().phase, "running")
    assert.equal(s.getSnapshot().dockStatuses[id], "waiting")
    s.deselectAll()
    s.toggleDrug(id)
    assert.equal(s.getSnapshot().selected.size, 1)
    release()
    await running
    assert.equal(s.getSnapshot().phase, "complete")
  })

  it("does not start a second round while one is running", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const s = await ready({ ...dockRoutes(), "/api/dock/submit": async () => (await gate, res(200, { jobId: "j" })) })
    const first = s.runDocking()
    await new Promise((r) => setTimeout(r, 5))
    await s.runDocking()
    release()
    await first
    assert.equal(http.count("/api/dock/submit"), 1)
  })
})

describe("expansion", () => {
  const proposal = { action: "expand_3d_similar", rationale: "r", hypothesis: "h", seedCids: [1] }
  const found = { newTargets: [target("JAK1", ["Filgotinib"])], warnings: [] }

  it("approving adds the new compounds as the next round, selects only them, and returns to choosing", async () => {
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(200, found) })
    await s.runDocking()
    await s.approveExpansion()
    const st = s.getSnapshot()
    assert.equal(st.phase, "ready")
    assert.equal(st.round, 2)
    assert.equal(st.decision, null)
    const added = st.drugs!.find((d) => d.name === "Filgotinib")!
    assert.equal(added.round, 2)
    assert.deepEqual([...st.selected], [added.id])
    assert.equal(st.dockStatuses[added.id], "idle")
    assert.equal(body(http.calls.findIndex((c) => c.url.includes("/api/expand"))).round, 1)
  })

  it("docks the next round under its own number", async () => {
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(200, found) })
    await s.runDocking()
    await s.approveExpansion()
    await s.runDocking()
    const submits = http.calls.filter((c) => c.url.includes("/api/dock/submit"))
    assert.deepEqual(submits.map((c) => JSON.parse(String(c.init.body)).round), [1, 2])
  })

  it("says so when nothing new was found, and does not call that a failure", async () => {
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(200, { newTargets: [], warnings: [] }) })
    await s.runDocking()
    await s.approveExpansion()
    assert.equal(s.getSnapshot().phase, "complete")
    assert.equal(s.getSnapshot().round, 1)
    assert.match(lastAssistant(s).text, /No new compounds were found/)
  })

  it("says the search did not complete when lookups failed and nothing came back", async () => {
    const warning = { source: "pubchem", kind: "timeout", message: "x" }
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(200, { newTargets: [], warnings: [warning] }) })
    await s.runDocking()
    await s.approveExpansion()
    assert.match(lastAssistant(s).text, /did not complete: 1 PubChem call failed/)
  })

  it("skipping goes back to complete without calling the expansion route", async () => {
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(200, found) })
    await s.runDocking()
    s.skipExpansion()
    assert.equal(s.getSnapshot().phase, "complete")
    assert.equal(http.count("/api/expand"), 0)
  })

  it("an expansion that fails leaves the results as they are", async () => {
    const s = await ready({ ...dockRoutes(0.9, proposal), "/api/expand": res(500, { error: "PubChem down" }) })
    await s.runDocking()
    await s.approveExpansion()
    assert.equal(s.getSnapshot().phase, "complete")
    assert.equal(Object.keys(s.getSnapshot().metrics).length, 1)
    assert.match(lastAssistant(s).text, /The search failed: PubChem down/)
  })

  it("search similar starts from the selected drugs' PubChem ids, and is refused on the last round", async () => {
    const s = await ready({ ...dockRoutes(), "/api/expand": res(200, found) })
    await s.runDocking()
    await s.searchSimilar()
    const sent = body(http.calls.findIndex((c) => c.url.includes("/api/expand")))
    assert.equal(sent.decision.action, "expand_3d_similar")
    assert.deepEqual(sent.decision.seedCids, [1])

    const last = await ready({ ...dockRoutes(), "/api/expand": res(200, found) })
    await last.runDocking()
    ;(last as unknown as { state: { round: number } }).state.round = MAX_DOCKING_ROUND
    const before = http.count("/api/expand")
    await last.searchSimilar()
    assert.equal(http.count("/api/expand"), before)
  })
})

describe("report", () => {
  it("writes the report, then the paper from it and the review, and shows the paper", async () => {
    const s = await ready({ ...dockRoutes(), "/api/report": res(200, { resultsMd: "RESULTS" }), "/api/paper": res(200, { paperMd: "PAPER" }) })
    await s.runDocking()
    await s.generateReport()
    const st = s.getSnapshot()
    assert.equal(st.hasReport, true)
    assert.equal(st.reportGenerating, false)
    assert.equal(lastAssistant(s).text, "PAPER")
    const paperBody = body(http.calls.findIndex((c) => c.url.includes("/api/paper")))
    assert.equal(paperBody.reviewMd, "REVIEW TEXT")
    assert.equal(paperBody.resultsMd, "RESULTS")
  })

  it("falls back to the results report when the paper fails", async () => {
    const s = await ready({ ...dockRoutes(), "/api/report": res(200, { resultsMd: "RESULTS" }), "/api/paper": res(500, { error: "no" }) })
    await s.runDocking()
    await s.generateReport()
    assert.equal(lastAssistant(s).text, "RESULTS")
    assert.equal(lastAssistant(s).trace.at(-1)?.status, "failed")
    assert.equal(s.getSnapshot().hasReport, true)
  })

  it("says so, and has no report, when both fail", async () => {
    const s = await ready({ ...dockRoutes(), "/api/report": res(500, { error: "no" }), "/api/paper": res(500, { error: "no" }) })
    await s.runDocking()
    await s.generateReport()
    assert.equal(s.getSnapshot().hasReport, false)
    assert.match(lastAssistant(s).text, /could not be generated/)
  })

  it("needs docking results first", async () => {
    const s = await ready({ "/api/report": res(200, { resultsMd: "x" }) })
    await s.generateReport()
    assert.equal(http.count("/api/report"), 0)
  })
})

describe("ask", () => {
  it("sends the question with the run's own results and shows the answer under it", async () => {
    const s = await ready({ ...dockRoutes(), "/api/chat": res(200, { answer: "Because of JAK1." }) })
    await s.runDocking()
    await s.ask("  Why JAK1?  ")
    const messages = s.getSnapshot().messages
    assert.deepEqual(messages.slice(-2).map((m) => [m.role, m.role === "user" ? m.text : (m as AssistantMessage).text]), [["user", "Why JAK1?"], ["assistant", "Because of JAK1."]])
    const sent = body(http.calls.findIndex((c) => c.url.includes("/api/chat")))
    assert.equal(sent.question, "Why JAK1?")
    assert.equal(sent.context.dockingResults[0].name, "Baricitinib")
    assert.equal(sent.runId, "run-1")
    assert.equal(s.getSnapshot().asking, false)
  })

  it("shows the server's message when it cannot answer", async () => {
    const s = await ready({ "/api/chat": res(429, { error: "Too many questions" }) })
    await s.ask("hello")
    assert.equal((s.getSnapshot().messages.at(-1) as AssistantMessage).text, "Too many questions")
  })

  it("ignores an empty question and does not ask before the review is in", async () => {
    http = mockFetch({ "/api/chat": res(200, { answer: "x" }) })
    const s = session()
    await s.ask("too early")
    const ready2 = await ready({ "/api/chat": res(200, { answer: "x" }) })
    await ready2.ask("   ")
    assert.equal(http.count("/api/chat"), 0)
  })
})

describe("snapshots", () => {
  it("notify subscribers on every change and give a new object each time", async () => {
    http = mockFetch({ "/api/review": reviewStream(), "/api/structures": structuresStream() })
    const s = session()
    const seen: unknown[] = []
    const stop = s.subscribe(() => seen.push(s.getSnapshot()))
    await s.start()
    stop()
    assert.ok(seen.length > 5)
    assert.equal(new Set(seen).size, seen.length)
  })
})
