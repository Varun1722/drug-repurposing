// /api/structures: which drugs it looks up and docks for each protein, on the real
// route handler with a mocked network (lib/protein-match.ts has the rules and the
// real-run cases). Wrong pairs cost real work: each one is a PubChem lookup here and
// a docking run later, and it shows in the ranking as a binder for the wrong protein.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as structures } from "../app/api/structures/route"
import { readSSEStream } from "../lib/sse"
import type { DockingTarget, DrugWithoutStructure, ReviewDrug } from "../lib/types"
import type { FailureWarning } from "../lib/retry"
import { instantTimers, mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

// Paid routes need a run of the caller's (lib/runs.ts claimRunCall).
let runId: string
let closeRun: () => Promise<void>
let clearLookupCache: () => Promise<void>
before(async () => void ({ runId, close: closeRun, clearLookupCache } = await testRun()))
after(() => closeRun())
beforeEach(() => clearLookupCache())

let timers: ReturnType<typeof instantTimers>
let http: ReturnType<typeof mockFetch>
let log: typeof console.log
beforeEach(() => {
  timers = instantTimers()
  log = console.log
  console.log = () => {}
  // No structures at RCSB; every drug name is a PubChem compound without an InChIKey (so no ChEMBL call).
  http = mockFetch({
    "search.rcsb.org": res(204),
    "compound/name/": ({ url }) => {
      const name = decodeURIComponent(url.split("compound/name/")[1].split("/")[0])
      return res(200, { PropertyTable: { Properties: [{ CID: name.length, CanonicalSMILES: `C${name}`, IUPACName: name, MolecularFormula: "C" }] } })
    },
  })
})
afterEach(() => {
  http.restore()
  timers.restore()
  console.log = log
})

// Saved at load, before instantTimers replaces the global in beforeEach.
const realSetTimeout = globalThis.setTimeout
const realClearTimeout = globalThis.clearTimeout

const drug = (name: string, proteins: string[]): ReviewDrug => ({ drug: name, proteins, mechanism: "m", fdaStatus: "s", category: "mainstream" })

async function run(proteins: string[], drugs: ReviewDrug[]) {
  const response = await structures(
    new Request("http://test/api/structures", { method: "POST", body: JSON.stringify({ proteins, drugs, runId }) })
  )
  const events: Record<string, unknown>[] = []
  await readSSEStream(response, (e) => void events.push(e))
  const complete = events.find((e) => e.type === "complete") as {
    targets: DockingTarget[]
    proteinsWithoutDrugs: string[]
    drugsWithoutProtein: string[]
    drugsWithoutStructure: DrugWithoutStructure[]
    warnings: FailureWarning[]
  }
  return { events, complete, ligands: Object.fromEntries(complete.targets.map((t) => [t.protein, t.ligands.map((l) => l.name)])) }
}

describe("/api/structures drug matching", () => {
  it("docks a drug only against the protein it is listed for: a HER2 drug is not an ER drug", async () => {
    const { ligands } = await run(["ER", "HER2"], [drug("lapatinib", ["HER2"]), drug("tamoxifen", ["ER"])])
    assert.deepEqual(ligands, { ER: ["tamoxifen"], HER2: ["lapatinib"] })
    assert.equal(http.count("compound/name/lapatinib"), 1, "looked up once, not once for the wrong protein too")
    assert.equal(http.count("compound/name/tamoxifen"), 1)
  })

  it("a protein with no drug is not docked: it gets no ligands and no lookups, and is reported", async () => {
    const { events, ligands, complete } = await run(["EGFR", "BRCA2"], [drug("gefitinib", ["EGFR"])])
    assert.deepEqual(ligands, { EGFR: ["gefitinib"], BRCA2: [] })
    assert.deepEqual(complete.proteinsWithoutDrugs, ["BRCA2"])
    assert.equal(http.count("compound/name/"), 1, "the old fallback looked up every drug for it")
    const messages = events.filter((e) => e.type === "progress").map((e) => String(e.message))
    assert.ok(messages.some((m) => m.includes("BRCA2") && m.includes("not be docked")), "the progress line says so")
    assert.ok(!messages.some((m) => /for 0 drugs/.test(m)), "and does not say it is looking up 0 drugs")
  })

  it("a drug listed for none of the proteins is not docked, and is reported", async () => {
    const { ligands, complete } = await run(["EGFR"], [drug("metformin", []), drug("gefitinib", ["EGFR"])])
    assert.deepEqual(ligands, { EGFR: ["gefitinib"] })
    assert.deepEqual(complete.drugsWithoutProtein, ["metformin"])
    assert.equal(http.count("compound/name/metformin"), 0)
  })

  it("looks a drug up once however many proteins list it (docs/upstream-rate-limits.md)", async () => {
    const { ligands } = await run(["EGFR", "HER2", "KRAS"], [drug("lapatinib", ["EGFR", "HER2", "KRAS"])])
    assert.deepEqual(ligands, { EGFR: ["lapatinib"], HER2: ["lapatinib"], KRAS: ["lapatinib"] })
    assert.equal(http.count("compound/name/"), 1)
  })

  it("a later run finds the drug in the shared cache and does not ask PubChem again", async () => {
    await run(["EGFR"], [drug("gefitinib", ["EGFR"])])
    await run(["HER2"], [drug("gefitinib", ["HER2"])])
    assert.equal(http.count("compound/name/gefitinib"), 1)
  })

  it("merges a protein named twice (any case or spacing) into one target", async () => {
    const { complete } = await run(["EGFR", " egfr ", "HER2"], [drug("gefitinib", ["EGFR"])])
    assert.deepEqual(complete.targets.map((t) => t.protein), ["EGFR", "HER2"])
  })

  it("refuses (400) more than 1,000 drug-protein pairs before any lookup, even under the protein and drug caps", async () => {
    const proteins = Array.from({ length: 100 }, (_, i) => `P${i}`)
    const drugs = Array.from({ length: 11 }, (_, i) => drug(`d${i}`, proteins)) // 11 x 100 = 1,100 pairs
    const out = await structures(new Request("http://test/api/structures", { method: "POST", body: JSON.stringify({ proteins, drugs, runId }) }))
    assert.equal(out.status, 400)
    assert.match(((await out.json()) as { error: string }).error, /1,000 drug-protein pairs/)
    assert.equal(http.calls.length, 0)
  })

  it("refuses (400) a request whose proteins are all blank", async () => {
    const out = await structures(new Request("http://test/api/structures", { method: "POST", body: JSON.stringify({ proteins: ["  ", ""], drugs: [], runId }) }))
    assert.equal(out.status, 400)
    assert.equal(http.calls.length, 0)
  })

  it("streams a protein as soon as its own drugs are resolved, without waiting for a slow drug of another protein", async () => {
    let releasedBy = ""
    let release!: () => void
    const slow = new Promise<void>((resolve) => (release = resolve))
    // Only a route that waits for every drug ever needs this; generous, so a slow machine is not a failure.
    const fallback = realSetTimeout(() => {
      releasedBy ||= "fallback"
      release()
    }, 10_000)
    http.restore()
    http = mockFetch({
      "search.rcsb.org": res(204),
      "compound/name/": async ({ url }) => {
        const name = decodeURIComponent(url.split("compound/name/")[1].split("/")[0])
        if (name === "slowdrug") await slow
        return res(200, { PropertyTable: { Properties: [{ CID: name.length, CanonicalSMILES: `C${name}`, IUPACName: name, MolecularFormula: "C" }] } })
      },
    })
    const response = await structures(
      new Request("http://test/api/structures", {
        method: "POST",
        body: JSON.stringify({ proteins: ["EGFR", "HER2"], drugs: [drug("gefitinib", ["EGFR"]), drug("slowdrug", ["HER2"])], runId }),
      })
    )
    const order: string[] = []
    await readSSEStream(response, (e) => {
      if (e.type !== "target") return
      const protein = (e.target as DockingTarget).protein
      order.push(protein)
      if (protein === "EGFR") {
        releasedBy ||= "EGFR streamed first"
        release()
      }
    })
    realClearTimeout(fallback)
    assert.deepEqual(order, ["EGFR", "HER2"])
    assert.equal(releasedBy, "EGFR streamed first")
  })

  it("matches names whatever their case or spacing", async () => {
    const { ligands } = await run(["KRAS G12C"], [drug("sotorasib", [" kras  g12c"])])
    assert.deepEqual(ligands, { "KRAS G12C": ["sotorasib"] })
  })

  it("still reports every target and the warnings in the complete event", async () => {
    const { complete } = await run(["EGFR"], [drug("gefitinib", ["EGFR"])])
    assert.equal(complete.targets.length, 1)
    assert.deepEqual(complete.proteinsWithoutDrugs, [])
    assert.deepEqual(complete.drugsWithoutProtein, [])
    assert.deepEqual(complete.drugsWithoutStructure, [])
  })

  it("records a drug PubChem has no structure for, with its protein, and keeps a failed lookup in warnings only", async () => {
    http.restore()
    http = mockFetch({
      "search.rcsb.org": res(204),
      "compound/name/": ({ url }) => {
        const name = decodeURIComponent(url.split("compound/name/")[1].split("/")[0])
        if (name === "nosuchdrug") return res(404)
        if (name === "nosmiles") return res(200, { PropertyTable: { Properties: [{ CID: 7, IUPACName: name }] } })
        if (name === "outage") return res(500)
        return res(200, { PropertyTable: { Properties: [{ CID: name.length, CanonicalSMILES: `C${name}`, IUPACName: name, MolecularFormula: "C" }] } })
      },
    })
    const { ligands, complete } = await run(
      ["EGFR", "HER2"],
      [drug("gefitinib", ["EGFR"]), drug("nosuchdrug", ["HER2"]), drug("nosmiles", ["EGFR"]), drug("outage", ["EGFR"])]
    )
    assert.deepEqual(ligands, { EGFR: ["gefitinib"], HER2: [] })
    assert.deepEqual(complete.drugsWithoutStructure, [
      { protein: "EGFR", drug: "nosmiles", reason: "no_structure" },
      { protein: "HER2", drug: "nosuchdrug", reason: "no_structure" },
    ])
    assert.deepEqual(complete.warnings.map((w) => w.target), ["EGFR/outage"], "a failed lookup is not \"no structure\"")
  })
})
