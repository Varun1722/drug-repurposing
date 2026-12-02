// 002c: how a pose was produced (binding-site method, box, exhaustiveness, poses requested and returned,
// CNN mode, seed, GNINA version) travels from the worker's event to a saved row and back, and the panel
// shows the method the worker used. A result saved without settings shows "Site unknown", never a default.
//
// The worker event is the one recorded by the worker's own test (services/docking/tests/fixtures/
// worker_events.json): fixed GNINA output and a fixed box run through the real worker functions. A real
// Postgres (PGlite) with the real migrations; the network is faked.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { DrugTable } from "../components/sections/chat-app/results/DrugTable"
import { savedRunToPanelProps } from "../components/sections/chat-app/run-conversation"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { bindingSiteLabel, dockSettingsDetail, readDockSettings, type DockSettings } from "../lib/dock-settings"
import { createDockJob, createRun, getRunDetail, saveDockResults, saveFinishedDockJob } from "../lib/runs"
import { runToView, type SavedRun } from "../lib/run-view"
import type { DockingResult } from "../lib/types"
import { mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

const WORKER_FIXTURES = join(import.meta.dirname ?? __dirname, "..", "..", "services", "docking", "tests", "fixtures")
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))

const RECORDED = JSON.parse(readFileSync(join(WORKER_FIXTURES, "worker_events.json"), "utf8")) as {
  type: "target_complete"
  protein: string
  results: DockingResult[]
}
const recorded = (name: string) => RECORDED.results.find((r) => r.name === name)!
const workerSettings = (name: string) => recorded(name).settings as DockSettings

/** A result as a worker from before 002c sends it: the same numbers, no settings. */
const withoutSettings = (r: DockingResult) => {
  const { settings: _, ...rest } = r
  return rest
}

let closeRun: () => Promise<void>
let http: ReturnType<typeof mockFetch>
const savedUrl = process.env.GNINA_JOB_API_URL

before(async () => void ({ close: closeRun } = await testRun()))
after(() => closeRun())
beforeEach(() => {
  process.env.GNINA_JOB_API_URL = "https://gnina.test"
  console.log = () => {}
})
afterEach(() => {
  http?.restore()
  if (savedUrl === undefined) delete process.env.GNINA_JOB_API_URL
  else process.env.GNINA_JOB_API_URL = savedUrl
})

let jobs = 0
/** Replay a finished job through the real saver, then reopen it as the browser gets it (through JSON). */
async function replayAndReopen(results: unknown[]): Promise<SavedRun> {
  const id = await createRun(getDb(), "user_test", "lupus")
  const jobId = `settings-job-${++jobs}`
  await createDockJob(getDb(), id, jobId, 1)
  const events = [{ type: "complete", allResults: results }]
  http = mockFetch({ "gnina.test": res(200, { events, nextIndex: events.length, done: true }) })
  assert.equal(await saveFinishedDockJob("user_test", jobId), undefined)
  return JSON.parse(JSON.stringify(await getRunDetail(getDb(), "user_test", id))) as SavedRun
}

/** The panel's binding-site line for a drug, as the read-only saved-run panel computes it. */
function panelSite(saved: SavedRun, drug: string): DockSettings | null {
  const props = savedRunToPanelProps(saved)
  const id = props.drugs!.find((d) => d.name === drug)!.id
  return props.metrics[id].settings
}

/** The drug table's HTML for a saved run, rendered with the real component. */
function renderedTable(saved: SavedRun): string {
  const p = savedRunToPanelProps(saved)
  return renderToStaticMarkup(
    createElement(DrugTable, { drugs: p.drugs!, phase: p.phase, readOnly: true, metrics: p.metrics, statuses: p.dockStatuses, selected: new Set<string>() })
  )
}

describe("a recorded job, saved and reopened", () => {
  it("keeps the worker's settings object, field for field, in the saved row and the reopened view", async () => {
    const saved = await replayAndReopen(RECORDED.results)
    for (const name of ["Baricitinib", "Aspirin"]) {
      const row = saved.dockingResults.find((r) => r.drug === name)!
      assert.deepEqual(row.settings, workerSettings(name), `${name}: the saved row`)
      assert.deepEqual(runToView(saved).dockingResults.find((r) => r.name === name)!.settings, workerSettings(name), `${name}: the view`)
    }
  })

  it("shows the binding-site method the worker used", async () => {
    const saved = await replayAndReopen(RECORDED.results)
    const site = panelSite(saved, "Baricitinib")
    assert.equal(site?.bindingSite.method, workerSettings("Baricitinib").bindingSite.method)
    assert.equal(workerSettings("Baricitinib").bindingSite.method, "pocket_prediction")
    const html = renderedTable(saved)
    assert.ok(html.includes("Predicted pocket (fpocket #1)"), html)
    assert.ok(!html.includes("Site unknown"))
  })

  it("keeps poses requested and returned apart: Baricitinib got 3 of 10, Aspirin 1 of 10", async () => {
    const saved = await replayAndReopen(RECORDED.results)
    assert.deepEqual([panelSite(saved, "Baricitinib")?.posesRequested, panelSite(saved, "Baricitinib")?.posesReturned], [10, 3])
    assert.deepEqual([panelSite(saved, "Aspirin")?.posesRequested, panelSite(saved, "Aspirin")?.posesReturned], [10, 1])
  })

  it("puts every setting in the tooltip of the site label", async () => {
    const saved = await replayAndReopen(RECORDED.results)
    const html = renderedTable(saved)
    for (const piece of ["Box centre 12.5, -3.3, 20.8 Å", "size 18.5, 15.0, 16.3 Å", "Exhaustiveness 8, seed 42", "Poses: 3 returned of 10 requested", "CNN: fast (rescore)", "Engine: gnina v1.3.3"]) {
      assert.ok(html.includes(piece), `tooltip has "${piece}"`)
    }
  })

  it("replaces the settings when the same result is saved again", async () => {
    const saved = await replayAndReopen(RECORDED.results)
    const runId = (saved.run as { id: string }).id
    const blind: DockSettings = { ...workerSettings("Aspirin"), bindingSite: { ...workerSettings("Aspirin").bindingSite, method: "blind_docking", pocketRank: null } }
    await saveDockResults(getDb(), runId, 1, [{ ...recorded("Aspirin"), settings: blind }])
    const again = JSON.parse(JSON.stringify(await getRunDetail(getDb(), "user_test", runId))) as SavedRun
    assert.equal(panelSite(again, "Aspirin")?.bindingSite.method, "blind_docking")
  })
})

describe("a result without settings", () => {
  it("from a worker older than 002c is still saved, and shows the site as unknown", async () => {
    const saved = await replayAndReopen(RECORDED.results.map(withoutSettings))
    assert.equal(saved.dockingResults.length, 2, "both results are saved")
    assert.ok(saved.dockingResults.every((r) => r.settings === null), "stored as null, not a default")
    assert.equal(panelSite(saved, "Baricitinib"), null)
    const html = renderedTable(saved)
    assert.equal(html.split("Site unknown").length - 1, 2, "both drugs say Site unknown")
    assert.ok(html.includes("No docking settings were recorded for this result, or this version"))
  })

  it("saved before migration 0005 reopens with the site unknown", async () => {
    const client = new PGlite()
    const files = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
    const apply = async (file: string) => {
      for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split("--> statement-breakpoint")) await client.exec(statement)
    }
    for (const file of files.filter((f) => f < "0005_")) await apply(file)
    const { rows } = await client.query<{ id: string }>(`INSERT INTO runs (owner_id, disease) VALUES ('user_test', 'lupus') RETURNING id`)
    const id = rows[0].id
    await client.query(
      `INSERT INTO docking_results (run_id, round, protein, drug, stage, pose_score, vina_affinity, confidence, affinity)
       VALUES ($1, 1, 'BTK', 'Baricitinib', 'approved', 0.875, -8.5, 0.875, -8.5)`,
      [id]
    )
    for (const file of files.filter((f) => f >= "0005_")) await apply(file)

    const db = drizzle(client, { schema }) as unknown as Db
    const saved = JSON.parse(JSON.stringify(await getRunDetail(db, "user_test", id))) as SavedRun
    assert.equal(saved.dockingResults[0].settings, null)
    assert.equal(runToView(saved).dockingResults[0].settings, null)
    assert.equal(panelSite(saved, "Baricitinib"), null)
    assert.ok(renderedTable(saved).includes("Site unknown"))
    assert.equal(runToView(saved).dockingResults[0].poseScore, 0.875, "the scores still read")
    await client.close()
  })
})

describe("settings this build cannot read", () => {
  it("from a newer worker are saved as sent, and shown as unknown rather than dropped or guessed", async () => {
    const newer = { ...workerSettings("Baricitinib"), bindingSite: { ...workerSettings("Baricitinib").bindingSite, method: "user_defined" }, flexibleResidues: ["LYS430"] }
    const saved = await replayAndReopen([{ ...recorded("Baricitinib"), settings: newer }])
    assert.deepEqual(saved.dockingResults[0].settings, newer, "the row keeps everything the worker sent")
    assert.equal(panelSite(saved, "Baricitinib"), null)
    const html = renderedTable(saved)
    assert.ok(html.includes("Site unknown"))
    assert.ok(!html.includes("Predicted pocket") && !html.includes("Blind") && !html.includes("Box on"), "no method is guessed")
  })

  it("that are malformed in the event save, reopen and show as unknown", async () => {
    const saved = await replayAndReopen([{ ...recorded("Aspirin"), settings: { bindingSite: "pocket" } }])
    assert.deepEqual(saved.dockingResults[0].settings, { bindingSite: "pocket" })
    assert.equal(panelSite(saved, "Aspirin"), null)
    assert.ok(renderedTable(saved).includes("Site unknown"))
  })
})

describe("readDockSettings", () => {
  const good = () => structuredClone(workerSettings("Baricitinib")) as unknown as Record<string, unknown> & { bindingSite: Record<string, unknown> }

  it("reads the worker's object unchanged", () => {
    assert.deepEqual(readDockSettings(good()), workerSettings("Baricitinib"))
  })

  it("keeps a GNINA version the worker could not read as null, and the rest of the settings", () => {
    const s = good()
    s.engine = null
    assert.equal(readDockSettings(s)?.engine, null)
    assert.equal(readDockSettings(s)?.bindingSite.method, "pocket_prediction")
    assert.ok(dockSettingsDetail(readDockSettings(s)).includes("Engine: version unknown"))
  })

  const broken: [string, (s: ReturnType<typeof good>) => void][] = [
    ["a method this build does not know", (s) => void (s.bindingSite.method = "induced_fit")],
    ["no method", (s) => void delete s.bindingSite.method],
    ["a box with two numbers", (s) => void (s.bindingSite.center = [1, 2])],
    ["a box size given as text", (s) => void (s.bindingSite.size = ["18.5", "15", "16.25"])],
    ["no seed", (s) => void delete s.seed],
    ["a fractional pose count", (s) => void (s.posesReturned = 2.5)],
    ["a negative exhaustiveness", (s) => void (s.exhaustiveness = -8)],
    ["a CNN mode that is not text", (s) => void (s.cnnMode = 1)],
    ["a pocket rank that is not a count", (s) => void (s.bindingSite.pocketRank = "first")],
  ]
  for (const [what, breakIt] of broken) {
    it(`reads ${what} as unknown, not as a default`, () => {
      const s = good()
      breakIt(s)
      assert.equal(readDockSettings(s), null)
    })
  }

  it("reads nothing, null, a list or text as unknown", () => {
    for (const raw of [undefined, null, [], "pocket_prediction", { bindingSite: null }]) assert.equal(readDockSettings(raw), null)
  })
})

describe("bindingSiteLabel", () => {
  const site = (bindingSite: Partial<DockSettings["bindingSite"]>) => ({ ...workerSettings("Baricitinib"), bindingSite: { ...workerSettings("Baricitinib").bindingSite, ...bindingSite } })

  it("names each of the worker's three methods, and unknown", () => {
    assert.equal(bindingSiteLabel(site({ method: "cocrystallized_ligand", ligand: "KY9", pocketRank: null })), "Box on co-crystal ligand (KY9)")
    assert.equal(bindingSiteLabel(site({ method: "pocket_prediction", ligand: null, pocketRank: 3 })), "Predicted pocket (fpocket #3)")
    assert.equal(bindingSiteLabel(site({ method: "blind_docking", ligand: null, pocketRank: null })), "Blind (box around all atoms)")
    assert.equal(bindingSiteLabel(null), "Site unknown")
  })
})
