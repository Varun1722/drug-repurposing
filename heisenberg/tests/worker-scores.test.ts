// 002b: GNINA's three scores (pose score, CNN affinity, Vina affinity) from the worker's event to a saved
// row and back, under their real names, and a score that was never there stays unknown (null, not 0).
//
// The worker event is the one recorded by the worker's own test (services/docking/tests/fixtures/
// worker_events.json): the fixed GNINA output run through the real result-shaping functions. A real
// Postgres (PGlite) with the real migrations; the network is faked.

import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { POST as report } from "../app/api/report/route"
import { savedRunToPanelProps } from "../components/sections/chat-app/run-conversation"
import { getDb, type Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { pollDockJob } from "../lib/dock-jobs"
import { createDockJob, createRun, getRunDetail, refreshDockSummary, saveDockResults, saveFinishedDockJob } from "../lib/runs"
import { runToView, type SavedRun } from "../lib/run-view"
import { readSavedScores } from "../lib/saved-scores"
import type { DockJobEvent, DockingResult } from "../lib/types"
import { mockFetch, res } from "./_fetch"
import { testRun } from "./_run"

const WORKER_FIXTURES = join(import.meta.dirname ?? __dirname, "..", "..", "services", "docking", "tests", "fixtures")
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))

/** The target_complete event the worker sends for the fixed GNINA output (two ligands, two missing numbers). */
const RECORDED = JSON.parse(readFileSync(join(WORKER_FIXTURES, "worker_events.json"), "utf8")) as {
  type: "target_complete"
  protein: string
  results: DockingResult[]
}
const recorded = (name: string) => RECORDED.results.find((r) => r.name === name)!

/**
 * The same ligand as a worker that was not yet redeployed sends it: the pose score as `confidenceScore`,
 * the Vina score as `confidenceRaw`, no CNN affinity, poses with snake_case keys. Frozen on purpose: it is
 * the old format, and it cannot say "missing" (the old worker turned a missing number into 0.0).
 */
const OLD_EVENT = {
  type: "target_complete",
  protein: "BTK",
  results: [
    {
      name: "Baricitinib", confidenceScore: 0.875, confidenceRaw: -8.5, mechanism: "JAK inhibitor", fdaStatus: "Approved",
      source: "pubchem_cid_44205240", proteinTarget: "BTK", pdbId: "3GEN", round: 1,
      allPoses: [{ cnn_score: 0.875, cnn_affinity: 6.25, vina_affinity: -8.5 }],
    },
  ],
}

let runId: string
let closeRun: () => Promise<void>
let http: ReturnType<typeof mockFetch>
const savedKeys = { url: process.env.GNINA_JOB_API_URL, openai: process.env.OPENAI_API_KEY }

before(async () => void ({ runId, close: closeRun } = await testRun()))
after(() => closeRun())
beforeEach(() => {
  process.env.GNINA_JOB_API_URL = "https://gnina.test"
  process.env.OPENAI_API_KEY = "test-key"
  console.log = () => {}
})
afterEach(() => {
  http?.restore()
  for (const [name, value] of [["GNINA_JOB_API_URL", savedKeys.url], ["OPENAI_API_KEY", savedKeys.openai]] as const) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

/** What the worker's status endpoint returns for a finished job with these events. */
const serveJob = (events: unknown[]) => {
  http = mockFetch({ "gnina.test": res(200, { events, nextIndex: events.length, done: true }) })
}
const completeEvent = (results: unknown[]) => ({ type: "complete", allResults: results })

/** The results of the one target_complete event the web app reads from the job. */
async function polledResults(events: unknown[]): Promise<DockingResult[]> {
  serveJob(events)
  const event = (await pollDockJob("job-1", 0)).events.find((e): e is Extract<DockJobEvent, { type: "target_complete" }> => e.type === "target_complete")
  return event!.results
}

/** What the browser gets from GET /api/runs/[id]: the stored row, through JSON. */
async function reopen(db: Db, id: string): Promise<SavedRun> {
  return JSON.parse(JSON.stringify(await getRunDetail(db, "user_test", id))) as SavedRun
}

describe("the worker's recorded event, read by the web app", () => {
  it("keeps all three scores under their names, and a missing one as null", async () => {
    const [baricitinib, aspirin] = await polledResults([RECORDED])
    assert.deepEqual(baricitinib, recorded("Baricitinib"))
    assert.equal(baricitinib.poseScore, 0.875)
    assert.equal(baricitinib.cnnAffinity, 6.25)
    assert.equal(baricitinib.vinaAffinity, -8.5)
    assert.equal(aspirin.vinaAffinity, null, "GNINA wrote no minimizedAffinity: unknown, not 0 kcal/mol")
    assert.equal(aspirin.cnnAffinity, 4.5)
  })

  it("reads an event from a worker that was not redeployed: same pose score, the old Vina score, an unknown CNN affinity", async () => {
    const [old] = await polledResults([OLD_EVENT])
    const [current] = await polledResults([RECORDED])
    assert.equal(old.poseScore, current.poseScore, "the historical pose score is the same from the old and the new payload")
    assert.equal(old.vinaAffinity, -8.5)
    assert.equal(old.cnnAffinity, null, "the old worker threw the CNN affinity away: unknown, not 0")
    assert.ok(!("confidenceScore" in old) && !("confidenceRaw" in old), "nothing downstream sees the old names")
  })

  it("reads the final `complete` event the same way", async () => {
    serveJob([completeEvent(OLD_EVENT.results)])
    const complete = (await pollDockJob("job-1", 0)).events[0]
    assert.equal(complete.type, "complete")
    assert.deepEqual(complete.type === "complete" && complete.allResults.map((r) => [r.poseScore, r.cnnAffinity, r.vinaAffinity]), [[0.875, null, -8.5]])
  })

  it("keeps a pose score of exactly 0 and drops a result that has none under either name", async () => {
    const results = await polledResults([
      { ...RECORDED, results: [{ ...recorded("Aspirin"), poseScore: 0 }, { ...recorded("Baricitinib"), poseScore: null }, { name: "NoScore", proteinTarget: "BTK" }] },
    ])
    assert.deepEqual(results.map((r) => [r.name, r.poseScore]), [["Aspirin", 0]])
  })
})

describe("saved to an empty database and reopened", () => {
  let jobs = 0
  async function saveAndReopen(events: unknown[]): Promise<{ id: string; saved: SavedRun }> {
    const id = await createRun(getDb(), "user_test", "lupus")
    const jobId = `job-${++jobs}` // a job id is unique: saving a second job under a used id would do nothing
    await createDockJob(getDb(), id, jobId, 1)
    serveJob(events)
    assert.equal(await saveFinishedDockJob("user_test", jobId), undefined)
    return { id, saved: await reopen(getDb(), id) }
  }
  const rowOf = (saved: SavedRun, drug: string) => saved.dockingResults.find((r) => r.drug === drug)!

  it("stores each score in its own column, and mirrors the legacy columns for a build from before the migration", async () => {
    const { saved } = await saveAndReopen([completeEvent(RECORDED.results)])
    const baricitinib = rowOf(saved, "Baricitinib")
    assert.deepEqual([baricitinib.poseScore, baricitinib.cnnAffinity, baricitinib.vinaAffinity], [0.875, 6.25, -8.5])
    assert.deepEqual([baricitinib.confidence, baricitinib.affinity], [0.875, -8.5], "legacy mirrors")
    assert.deepEqual(baricitinib.poses, recorded("Baricitinib").allPoses, "every pose keeps its three numbers")
  })

  it("stores a missing score as null in every column that could hold it", async () => {
    const { saved } = await saveAndReopen([completeEvent(RECORDED.results)])
    const aspirin = rowOf(saved, "Aspirin")
    assert.deepEqual([aspirin.poseScore, aspirin.cnnAffinity], [0.75, 4.5])
    assert.equal(aspirin.vinaAffinity, null)
    assert.equal(aspirin.affinity, null, "the legacy column is not given a 0 either")
  })

  it("shows the same three numbers in the view and the results panel, the missing one still missing", async () => {
    const { saved } = await saveAndReopen([completeEvent(RECORDED.results)])
    const view = runToView(saved)
    const byName = (n: string) => view.dockingResults.find((r) => r.name === n)!
    assert.deepEqual([byName("Baricitinib").poseScore, byName("Baricitinib").cnnAffinity, byName("Baricitinib").vinaAffinity], [0.875, 6.25, -8.5])
    assert.deepEqual([byName("Aspirin").cnnAffinity, byName("Aspirin").vinaAffinity], [4.5, null])

    const { metrics } = savedRunToPanelProps(saved)
    const idOf = (n: string) => view.drugs.find((d) => d.name === n)!.id
    assert.deepEqual(metrics[idOf("Baricitinib")], { poseScore: 0.875, vinaAffinity: -8.5, settings: recorded("Baricitinib").settings })
    assert.deepEqual(metrics[idOf("Aspirin")], { poseScore: 0.75, vinaAffinity: null, settings: recorded("Aspirin").settings })
  })

  it("saves a job from a worker that was not redeployed with the same pose score", async () => {
    const { saved } = await saveAndReopen([completeEvent(OLD_EVENT.results)])
    const row = rowOf(saved, "Baricitinib")
    assert.equal(row.poseScore, recorded("Baricitinib").poseScore)
    assert.equal(row.vinaAffinity, -8.5)
    assert.equal(row.cnnAffinity, null)
  })
})

describe("a database that already has saved runs, migrated", () => {
  /** A database at the schema before 0004, holding two rows saved the old way, then 0004 and every later migration applied. */
  async function migratedLegacyDb() {
    const client = new PGlite()
    const files = readdirSync(MIGRATIONS).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
    const legacy = files.filter((f) => f < "0004_")
    assert.equal(legacy.length, 4, "0000 to 0003 are the legacy schema")
    const apply = async (file: string) => {
      for (const statement of readFileSync(join(MIGRATIONS, file), "utf8").split("--> statement-breakpoint")) await client.exec(statement)
    }
    for (const file of legacy) await apply(file)

    const { rows } = await client.query<{ id: string }>(`INSERT INTO runs (owner_id, disease) VALUES ('user_test', 'lupus') RETURNING id`)
    const id = rows[0].id
    await client.query(
      `INSERT INTO docking_results (run_id, round, protein, drug, stage, confidence, affinity, poses) VALUES
         ($1, 1, 'BTK', 'Baricitinib', 'approved', 0.875, -8.5, '[{"cnn_score":0.875,"cnn_affinity":6.25,"vina_affinity":-8.5}]'::jsonb),
         ($1, 1, 'BTK', 'Aspirin', 'approved', 0.75, NULL, NULL)`,
      [id]
    )
    for (const file of files.filter((f) => f >= "0004_")) await apply(file)
    return { client, id, db: drizzle(client, { schema }) as unknown as Db }
  }

  it("gives every old row its pose score and Vina score under the real names, and no invented CNN affinity", async () => {
    const { client, id, db } = await migratedLegacyDb()
    const rows = (await getRunDetail(db, "user_test", id))!.dockingResults
    const byDrug = (d: string) => rows.find((r) => r.drug === d)!
    assert.deepEqual([byDrug("Baricitinib").poseScore, byDrug("Baricitinib").vinaAffinity, byDrug("Baricitinib").cnnAffinity], [0.875, -8.5, null])
    assert.deepEqual([byDrug("Aspirin").poseScore, byDrug("Aspirin").vinaAffinity, byDrug("Aspirin").cnnAffinity], [0.75, null, null], "an affinity that was never saved is still unknown")
    await client.close()
  })

  it("reads an old row and its migrated copy as the same historical scores", async () => {
    const { client, id, db } = await migratedLegacyDb()
    for (const row of (await getRunDetail(db, "user_test", id))!.dockingResults) {
      const legacyOnly = readSavedScores({ confidence: row.confidence, affinity: row.affinity })
      assert.deepEqual(readSavedScores(row), { ...legacyOnly, cnnAffinity: null })
      assert.equal(legacyOnly.poseScore, row.confidence)
    }
    await client.close()
  })

  it("still reads, sorts and summarises a row an older web build writes after the migration (real columns empty)", async () => {
    const { client, id, db } = await migratedLegacyDb()
    await client.query(`INSERT INTO docking_results (run_id, round, protein, drug, confidence, affinity) VALUES ($1, 1, 'JAK1', 'Tofacitinib', 0.9, -9.5)`, [id])

    const rows = (await getRunDetail(db, "user_test", id))!.dockingResults
    assert.deepEqual(rows.map((r) => r.drug), ["Tofacitinib", "Baricitinib", "Aspirin"], "best pose score first, whichever column holds it")
    assert.deepEqual(readSavedScores(rows[0]), { poseScore: 0.9, cnnAffinity: null, vinaAffinity: -9.5 })

    await refreshDockSummary(db, id)
    const { run } = (await getRunDetail(db, "user_test", id))!
    assert.deepEqual(run.summary.top, [
      { drug: "Tofacitinib", protein: "JAK1", poseScore: 0.9 },
      { drug: "Baricitinib", protein: "BTK", poseScore: 0.875 },
      { drug: "Aspirin", protein: "BTK", poseScore: 0.75 },
    ])
    await client.close()
  })

  it("fills in the real columns when a migrated row is saved again", async () => {
    const { client, id, db } = await migratedLegacyDb()
    await saveDockResults(db, id, 1, [{ ...recorded("Baricitinib"), poseScore: 0.9375, cnnAffinity: 7.5, vinaAffinity: -9.25 }])
    const row = (await getRunDetail(db, "user_test", id))!.dockingResults.find((r) => r.drug === "Baricitinib")!
    assert.deepEqual([row.poseScore, row.cnnAffinity, row.vinaAffinity, row.confidence, row.affinity], [0.9375, 7.5, -9.25, 0.9375, -9.25])
    await client.close()
  })
})

describe("a page opened before the rename", () => {
  it("can still ask for a report: its request carries the old names and gets the same numbers in the tables", async () => {
    http = mockFetch({ "api.openai.com": res(200, { choices: [{ finish_reason: "stop", message: { content: "ok" } }], usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 } }) })
    const [old] = OLD_EVENT.results
    const body = { disease: "lupus", allResults: [old], targets: [{ protein: "BTK", pdbId: "3GEN", pdbContentB64: null, ligands: [] }], runId }
    const out = await report(new Request("http://t/api/report", { method: "POST", body: JSON.stringify(body) }))
    assert.equal(out.status, 200)
    const sent = http.calls.filter((c) => c.url.includes("api.openai.com")).map((c) => String(c.init.body)).join("\n")
    assert.match(sent, /Baricitinib \| 0\.8750 \|/)
  })
})
