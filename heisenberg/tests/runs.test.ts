// Saved runs (lib/runs.ts) against a real Postgres with the real migrations: who can see a run,
// that saving the same thing twice does not duplicate it, and that deleting a run takes everything with it.

import assert from "node:assert/strict"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"
import { eq, sql } from "drizzle-orm"

import type { Db } from "../lib/db"
import { dockJobs, dockingResults, runSteps, runs, chatMessages } from "../lib/db-schema"
import {
  DEFAULT_MAX_RUNS_PER_DAY,
  appendChat,
  countRecentRuns,
  createDockJob,
  createRun,
  deleteRun,
  finishDockJob,
  findOwnedDockJob,
  getRunDetail,
  isRunId,
  listRuns,
  maxRunsPerDay,
  ownsRun,
  refreshDockSummary,
  runStatusAfter,
  saveDockResults,
  saveStep,
  withoutPdbText,
} from "../lib/runs"
import type { DockingResult } from "../lib/types"
import { CEILINGS, estimateRun, estimateSha256 } from "../lib/estimates"
import { cancelRun } from "../lib/spend"
import { newTestDb } from "./_db"
import { rowsOf } from "./_stage1-results"

let db: Db
let close: () => Promise<void>
before(async () => void ({ db, close } = await newTestDb()))
after(() => close())
beforeEach(async () => void (await db.delete(runs)))

const result = (drug: string, protein: string, confidence: number, extra: Partial<DockingResult> = {}): DockingResult => ({
  name: drug,
  proteinTarget: protein,
  poseScore: confidence,
  cnnAffinity: 5,
  vinaAffinity: -7.5,
  mechanism: "m",
  fdaStatus: "Phase 2",
  source: "pubchem_cid_1",
  pdbId: "1ABC",
  round: 1,
  allPoses: [{ poseScore: confidence, cnnAffinity: 5, vinaAffinity: -7.5 }],
  stage: "approved",
  category: "mainstream",
  ...extra,
})

describe("who can see a run", () => {
  it("lists only the caller's runs, newest first, up to the limit", async () => {
    const a1 = await createRun(db, "user_a", "asthma")
    const a2 = await createRun(db, "user_a", "gout")
    await createRun(db, "user_b", "migraine")
    assert.deepEqual((await listRuns(db, "user_a")).map((r) => r.id), [a2, a1])
    // Timestamps cannot decide (they tie within a millisecond, and servers' clocks differ): even when
    // the older run carries the later timestamp, the list follows the order the runs were started in.
    await db.update(runs).set({ createdAt: new Date("2026-01-01T00:00:01Z") }).where(eq(runs.id, a1))
    await db.update(runs).set({ createdAt: new Date("2026-01-01T00:00:00Z") }).where(eq(runs.id, a2))
    assert.deepEqual((await listRuns(db, "user_a")).map((r) => r.id), [a2, a1])
    assert.equal((await listRuns(db, "user_a", 1)).length, 1)
    assert.deepEqual(await listRuns(db, "user_nobody"), [])
  })

  it("another user gets nothing for a run: no detail, no delete, and the run stays", async () => {
    const id = await createRun(db, "user_a", "asthma")
    assert.equal(await getRunDetail(db, "user_b", id), null)
    assert.equal(await ownsRun(db, "user_b", id), false)
    assert.equal(await deleteRun(db, "user_b", id), false)
    assert.equal(await ownsRun(db, "user_a", id), true)
  })

  it("a run id that is not a uuid is not a run id", () => {
    assert.equal(isRunId("3f2b8c1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b"), true)
    for (const bad of ["", "abc", "3f2b8c1e1c2d4e5f8a9b0c1d2e3f4a5b", undefined, 42, null, "1; drop table runs"]) {
      assert.equal(isRunId(bad), false, String(bad))
    }
  })
})

describe("the daily cap", () => {
  it("counts the caller's runs since a time, not other users' or older ones", async () => {
    await createRun(db, "user_a", "one")
    await createRun(db, "user_a", "two")
    await createRun(db, "user_b", "other")
    await db.update(runs).set({ createdAt: new Date(Date.now() - 2 * 86_400_000) }).where(sql`${runs.disease} = 'one'`)
    assert.equal(await countRecentRuns(db, "user_a", new Date(Date.now() - 86_400_000)), 1)
    assert.equal(await countRecentRuns(db, "user_b", new Date(Date.now() - 86_400_000)), 1)
  })

  describe("MAX_RUNS_PER_DAY", () => {
    const saved = process.env.MAX_RUNS_PER_DAY
    afterEach(() => {
      if (saved === undefined) delete process.env.MAX_RUNS_PER_DAY
      else process.env.MAX_RUNS_PER_DAY = saved
    })
    it("defaults to 10 and ignores a value that is not a positive whole number", () => {
      delete process.env.MAX_RUNS_PER_DAY
      assert.equal(maxRunsPerDay(), DEFAULT_MAX_RUNS_PER_DAY)
      for (const bad of ["0", "-3", "2.5", "many", ""]) {
        process.env.MAX_RUNS_PER_DAY = bad
        assert.equal(maxRunsPerDay(), DEFAULT_MAX_RUNS_PER_DAY, bad)
      }
      process.env.MAX_RUNS_PER_DAY = "25"
      assert.equal(maxRunsPerDay(), 25)
    })
  })
})

describe("saving steps", () => {
  it("saving a step twice keeps one row, with the latest output", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveStep(db, id, { step: "review", output: { reviewMd: "first" } })
    await saveStep(db, id, { step: "review", output: { reviewMd: "second" } })
    const steps = (await getRunDetail(db, "user_a", id))!.steps
    assert.equal(steps.length, 1)
    assert.deepEqual(steps[0].output, { reviewMd: "second" })
  })

  it("rounds are separate rows; a step without a round is round 1", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveStep(db, id, { step: "analyze", round: 1, output: { n: 1 } })
    await saveStep(db, id, { step: "analyze", round: 2, output: { n: 2 } })
    await saveStep(db, id, { step: "report", output: {} })
    const steps = (await getRunDetail(db, "user_a", id))!.steps
    assert.deepEqual(steps.map((s) => [s.step, s.round]).sort(), [["analyze", 1], ["analyze", 2], ["report", 1]])
  })

  it("moves the run's stage, merges summary and prompt versions instead of replacing them", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveStep(db, id, { step: "review", output: {}, summary: { proteins: 5, drugs: 40 }, promptVersions: { "a/one": "v1" } })
    await saveStep(db, id, { step: "report", output: {}, promptVersions: { "b/two": "v2" } })
    const { run } = (await getRunDetail(db, "user_a", id))!
    assert.equal(run.stage, "report")
    assert.deepEqual(run.summary, { proteins: 5, drugs: 40 })
    assert.deepEqual(run.promptVersions, { "a/one": "v1", "b/two": "v2" })
    assert.equal(run.status, "running")
  })

  it("the paper finishes a run; a failed review fails it; any other failed step leaves it running", async () => {
    const done = await createRun(db, "user_a", "one")
    await saveStep(db, done, { step: "paper", output: { paperMd: "x" } })
    assert.equal((await getRunDetail(db, "user_a", done))!.run.status, "done")

    const failed = await createRun(db, "user_a", "two")
    await saveStep(db, failed, { step: "review", status: "failed", error: "OpenAI is down" })
    const detail = (await getRunDetail(db, "user_a", failed))!
    assert.equal(detail.run.status, "failed")
    assert.equal(detail.run.stage, null) // a failed step is not "finished"
    assert.equal(detail.steps[0].error, "OpenAI is down")

    const other = await createRun(db, "user_a", "three")
    await saveStep(db, other, { step: "structures", status: "failed", error: "RCSB" })
    assert.equal((await getRunDetail(db, "user_a", other))!.run.status, "running")

    assert.equal(runStatusAfter("paper", "failed"), undefined)
    assert.equal(runStatusAfter("review", "done"), undefined)
  })
})

describe("docking", () => {
  it("saving results twice does not duplicate rows, and a re-dock updates the score", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveDockResults(db, id, 1, [result("metformin", "EGFR", 0.5), result("aspirin", "EGFR", 0.4)])
    await saveDockResults(db, id, 1, [result("metformin", "EGFR", 0.9)])
    const rows = (await getRunDetail(db, "user_a", id))!.dockingResults
    assert.equal(rows.length, 2)
    assert.equal(rows.find((r) => r.drug === "metformin")!.confidence.toFixed(2), "0.90")
  })

  it("the same pair twice in one batch keeps the higher score instead of failing the insert", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveDockResults(db, id, 1, [result("metformin", "EGFR", 0.3), result("metformin", "EGFR", 0.8), result("metformin", "EGFR", 0.6)])
    const rows = (await getRunDetail(db, "user_a", id))!.dockingResults
    assert.equal(rows.length, 1)
    assert.equal(rows[0].confidence.toFixed(1), "0.8")
  })

  it("the same drug and protein in two rounds are two rows", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveDockResults(db, id, 1, [result("metformin", "EGFR", 0.5)])
    await saveDockResults(db, id, 2, [result("metformin", "EGFR", 0.6)])
    assert.equal((await getRunDetail(db, "user_a", id))!.dockingResults.length, 2)
  })

  it("saves a result bigger than one insert (250 pairs), with poses and stage kept", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveDockResults(db, id, 1, Array.from({ length: 250 }, (_, i) => result(`drug${i}`, "EGFR", i / 1000)))
    const rows = (await getRunDetail(db, "user_a", id))!.dockingResults
    assert.equal(rows.length, 250)
    assert.equal(rows[0].drug, "drug249") // best score first
    assert.equal(rows[0].stage, "approved")
    assert.deepEqual((rows[0].poses as { vinaAffinity: number }[])[0].vinaAffinity, -7.5)
  })

  it("saving no results is fine", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveDockResults(db, id, 1, [])
    assert.equal((await getRunDetail(db, "user_a", id))!.dockingResults.length, 0)
  })

  it("the summary carries the docked count and the best three", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await saveStep(db, id, { step: "review", output: {}, summary: { proteins: 2 } })
    await saveDockResults(db, id, 1, [
      result("a", "EGFR", 0.2),
      result("b", "EGFR", 0.9),
      result("c", "KRAS", 0.5),
      result("d", "KRAS", 0.7),
    ])
    await refreshDockSummary(db, id)
    const { run } = (await getRunDetail(db, "user_a", id))!
    assert.equal(run.stage, "dock")
    assert.equal(run.summary.proteins, 2) // kept
    assert.equal(run.summary.docked, 4)
    assert.deepEqual(run.summary.top?.map((t) => t.drug), ["b", "d", "c"])
  })

  it("a docking job is findable only by the run's owner, once per id, and can be finished", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await createDockJob(db, id, "job-1", 2)
    await createDockJob(db, id, "job-1", 2) // a repeat is ignored
    assert.deepEqual(await findOwnedDockJob(db, "user_a", "job-1"), { jobId: "job-1", runId: id, round: 2, status: "running" })
    assert.equal(await findOwnedDockJob(db, "user_b", "job-1"), null)
    assert.equal(await findOwnedDockJob(db, "user_a", "job-2"), null)
    await finishDockJob(db, "job-1", "done")
    assert.equal((await findOwnedDockJob(db, "user_a", "job-1"))!.status, "done")
  })
})

describe("chat", () => {
  it("keeps the question before its answer", async () => {
    const id = await createRun(db, "user_a", "asthma")
    await appendChat(db, id, [
      { role: "user", content: "which drug is best?" },
      { role: "assistant", content: "metformin" },
    ])
    await appendChat(db, id, [{ role: "user", content: "why?" }])
    // Timestamps cannot decide: even when the first message carries the latest timestamp, the chat
    // reads back in the order it was written.
    await db.update(chatMessages).set({ createdAt: new Date("2026-01-01T00:00:00Z") })
    await db.update(chatMessages).set({ createdAt: new Date("2026-01-01T00:00:05Z") }).where(eq(chatMessages.content, "which drug is best?"))
    const chat = (await getRunDetail(db, "user_a", id))!.chat
    assert.deepEqual(chat.map((m) => m.content), ["which drug is best?", "metformin", "why?"])
  })
})

describe("deleting a run", () => {
  it("takes its steps, docking jobs and results, and chat with it, and nobody else's", async () => {
    const mine = await createRun(db, "user_a", "asthma")
    const theirs = await createRun(db, "user_b", "gout")
    for (const id of [mine, theirs]) {
      await saveStep(db, id, { step: "review", output: {} })
      await createDockJob(db, id, `job-${id}`, 1)
      await saveDockResults(db, id, 1, [result("metformin", "EGFR", 0.5)])
      await appendChat(db, id, [{ role: "user", content: "hi" }])
    }
    assert.equal(await deleteRun(db, "user_a", mine), true)
    const count = async (table: typeof runSteps | typeof dockJobs | typeof dockingResults | typeof chatMessages) =>
      (await db.select().from(table)).length
    assert.deepEqual([await count(runSteps), await count(dockJobs), await count(dockingResults), await count(chatMessages)], [1, 1, 1, 1])
    assert.equal(await deleteRun(db, "user_a", mine), false) // already gone
    assert.equal(await ownsRun(db, "user_b", theirs), true)
  })
})

describe("withoutPdbText", () => {
  it("drops the PDB text and keeps everything else", () => {
    const out = withoutPdbText([{ protein: "EGFR", pdbId: "1ABC", pdbContentB64: "AAAA", ligands: [1] }])
    assert.deepEqual(out, [{ protein: "EGFR", pdbId: "1ABC", ligands: [1] }])
  })
})

describe("008c: a run's estimate, approval and final cancel", () => {
  const row = async (id: string) => (await rowsOf(db, sql`select * from runs where id = ${id}`))[0]

  it("createRun with no options is a Deep run with its estimate and hash recorded and no approval: nothing paid can start", async () => {
    const id = await createRun(db, "user_a", "asthma")
    const r = await row(id)
    assert.equal(r.mode, "deep")
    assert.equal(r.estimate_sha256, estimateSha256(estimateRun("deep", "docking_first", process.env)))
    assert.deepEqual(r.estimate.ceilings, CEILINGS.deep)
    assert.equal(r.approved_at, null)
    assert.equal(r.approved_estimate_sha256, null)
    assert.equal(r.deadline_at, null, "the deadline starts at approval")
  })

  it("createRun with approve records basis `request`, the stored hash, and a deadline of approval + the mode's deadline", async () => {
    const id = await createRun(db, "user_a", "asthma", undefined, { mode: "fast", approve: true })
    const r = await row(id)
    assert.equal(r.mode, "fast")
    assert.equal(r.approval_basis, "request")
    assert.equal(r.approved_estimate_sha256, r.estimate_sha256)
    assert.equal(new Date(r.deadline_at).getTime() - new Date(r.approved_at).getTime(), CEILINGS.fast.deadlineMs)
  })

  it("a saved step never changes a cancelled run's status: cancelled is final, whether the step is done or failed", async () => {
    const id = await createRun(db, "user_a", "asthma", undefined, { approve: true })
    await cancelRun(db, "user_a", id)
    await saveStep(db, id, { step: "paper", output: { paperMd: "x" } })
    assert.equal((await row(id)).status, "cancelled", "a finished paper does not turn a cancelled run into done")
    await saveStep(db, id, { step: "review", status: "failed", error: "late failure" })
    assert.equal((await row(id)).status, "cancelled")
    assert.equal((await getRunDetail(db, "user_a", id))!.steps.length, 2, "the steps themselves are still saved: nothing a stop finished is thrown away")
  })
})
