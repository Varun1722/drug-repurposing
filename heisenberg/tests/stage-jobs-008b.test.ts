// 008b, lib/stage-jobs.ts: the in-flight cap in the reserve insert (case 8), the sweeper's two statements and their
// bounds and ages (case 9), the new reason `abandoned`, and the limits that depend on each other (tigerstyle §3).
// Written from the slice contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008b) by an
// independent author. Ages are set with SQL on the database clock the sweeper uses, never with sleeps.

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import { POLL_DEADLINE_MS } from "../lib/stage1-job-workflow"
import { saveStageOutput } from "../lib/stage-results"
import {
  SERVICE_JOB_S_MAX,
  STAGE1_JOBS_IN_FLIGHT_MAX,
  STAGE_JOB_REASONS,
  SWEEP_AFTER_MS,
  SWEEP_BATCH_MAX,
  type StageJobKey,
  countStage1JobsInFlight,
  failStageJob,
  getStageJob,
  recordPoll,
  recordSubmitted,
  reserveStageJob,
  sweepStageJobs,
} from "../lib/stage-jobs"
import { newNeonHttpTestDb } from "./_neon-http"
import { newTestDb } from "./_db"
import { MAX_QUEUED, digestOf } from "./_stage1-double"
import {
  CAND_FIXTURE,
  EPOCH,
  LIMITS,
  OWNER,
  bytesOf,
  candidatesInput,
  candidatesRequest,
  canonical,
  count,
  doneJob,
  keyFor,
  rowsOf,
  sha256,
} from "./_stage1-results"

const DIGEST = digestOf("candidates", candidatesRequest())
const MANY = 1_000 // an inFlightMax that never binds, where a test needs many rows
const MIN = 60_000

async function withDb(fn: (db: Db, runId: string) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    await fn(db, await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true }))
  } finally {
    await close()
  }
}

const reserved = (db: Db, key: StageJobKey, max = MANY) => reserveStageJob(db, key, EPOCH, DIGEST, max)
async function submitted(db: Db, key: StageJobKey, jobId = `job-${key.round}`) {
  await reserved(db, key)
  return recordSubmitted(db, key, { kind: "job", jobId })
}

/** Move a row's clocks back, in minutes before the database's now(); a clock that is null stays null. */
async function age(db: Db, key: StageJobKey, mins: { created?: number; submitted?: number; finished?: number }) {
  const set = (column: string, m: number | undefined) =>
    m === undefined ? sql.raw(`${column} = ${column}`) : sql.raw(`${column} = case when ${column} is null then null else now() - make_interval(mins => ${m}) end`)
  await db.execute(
    sql`update stage_jobs set ${set("created_at", mins.created)}, ${set("submitted_at", mins.submitted)}, ${set("finished_at", mins.finished)}
      where run_id = ${key.runId} and step = ${key.step} and round = ${key.round}`
  )
}

const resultsOf = (db: Db, runId: string) =>
  rowsOf<{ save_state: string; save_reason: string | null; stage_job_id: string | null; round: number; acceptance: string; manifest_id: string | null }>(
    db,
    sql`select save_state, save_reason, stage_job_id, round, acceptance, manifest_id from stage_results where run_id = ${runId} order by round`
  )

const OLD = 31 // minutes: past SWEEP_AFTER_MS
const YOUNG = 29

describe("limits that depend on each other", () => {
  it("(8) 4 jobs in flight times SERVICE_JOB_S_MAX fits the poll deadline and the worker's queue", () => {
    assert.equal(STAGE1_JOBS_IN_FLIGHT_MAX, 4)
    assert.equal(SERVICE_JOB_S_MAX, 30)
    assert.ok(STAGE1_JOBS_IN_FLIGHT_MAX * SERVICE_JOB_S_MAX <= POLL_DEADLINE_MS / 1000, "the last queued job would outwait the deadline")
    assert.ok(STAGE1_JOBS_IN_FLIGHT_MAX <= MAX_QUEUED, "more rows in flight than the worker queues")
  })

  it("(9) the sweeper's constants: 30 minutes, 100 rows, and the wait outlasts the longest run (about 4 minutes plus retry backoff)", () => {
    assert.equal(SWEEP_AFTER_MS, 30 * 60 * 1000)
    assert.equal(SWEEP_BATCH_MAX, 100)
    const longestRunS = 4 * 5 + 4 * 15 + POLL_DEADLINE_MS / 1000 + 40 + 3 * 33 * 3
    assert.ok(SWEEP_AFTER_MS / 1000 > longestRunS, `${SWEEP_AFTER_MS / 1000} s against a longest run of about ${longestRunS} s`)
  })

  it("`abandoned` is a reason word, accepted by the CHECK and read clean", () =>
    withDb(async (db, runId) => {
      assert.ok((STAGE_JOB_REASONS as readonly string[]).includes("abandoned"))
      const key = keyFor(runId, "candidates")
      await reserved(db, key)
      assert.equal((await failStageJob(db, key, "abandoned"))?.reason, "abandoned")
      const row = await getStageJob(db, key)
      assert.equal(row?.state, "failed")
      assert.equal(row?.reason, "abandoned")
      assert.equal(row?.chargeUnits, 0)
      await assert.rejects(db.execute(sql`update stage_jobs set reason = 'abandon'`))
    }))
})

describe("(8) the in-flight cap in the reserve insert", () => {
  it("counts reserved and submitted rows of every run and kind, and nothing else", () =>
    withDb(async (db, runId) => {
      assert.equal(await countStage1JobsInFlight(db), 0)
      const other = await createRun(db, OWNER, "another", undefined, { approve: true })
      await reserved(db, keyFor(runId, "candidates"))
      await submitted(db, keyFor(runId, "treatment_overlap"))
      await reserved(db, keyFor(other, "candidates"))
      assert.equal(await countStage1JobsInFlight(db), 3)
      await recordSubmitted(db, keyFor(other, "candidates"), { kind: "epoch_changed" })
      assert.equal(await countStage1JobsInFlight(db), 2, "a failed row frees its slot")
      await doneJob(db, keyFor(other, "treatment_overlap"), candidatesRequest(), CAND_FIXTURE.result, "j")
      assert.equal(await countStage1JobsInFlight(db), 2, "a done row is not in flight")
    }))

  it("4 non-terminal rows block a fifth reserve: null, no row; the third and fourth reserve fine", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= STAGE1_JOBS_IN_FLIGHT_MAX; round++) {
        const row = await reserved(db, keyFor(runId, "candidates", round), STAGE1_JOBS_IN_FLIGHT_MAX)
        assert.ok(row, `reserve ${round} of ${STAGE1_JOBS_IN_FLIGHT_MAX} is allowed`)
        assert.equal(row.state, "reserved")
      }
      const fifth = keyFor(runId, "candidates", 5)
      assert.equal(await reserved(db, fifth, STAGE1_JOBS_IN_FLIGHT_MAX), null)
      assert.equal(await getStageJob(db, fifth), null)
      assert.equal(await count(db, "stage_jobs"), 4)
    }))

  it("a submitted row counts like a reserved one", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= 4; round++) await submitted(db, keyFor(runId, "candidates", round))
      assert.equal(await reserved(db, keyFor(runId, "candidates", 5), 4), null)
    }))

  it("an existing row for the key is returned whatever the count, unchanged (the first epoch wins)", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= 4; round++) await reserved(db, keyFor(runId, "candidates", round), 4)
      assert.equal(await countStage1JobsInFlight(db), 4)
      const again = await reserveStageJob(db, keyFor(runId, "candidates", 2), "epoch-two", DIGEST, 4)
      assert.ok(again, "an existing row is not refused")
      assert.equal(again.serviceEpoch, EPOCH)
      assert.equal(await count(db, "stage_jobs"), 4)
    }))

  it("an ended row frees a slot: failed, then done", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= 4; round++) await reserved(db, keyFor(runId, "candidates", round), 4)
      assert.equal(await reserved(db, keyFor(runId, "candidates", 5), 4), null)
      await failStageJob(db, keyFor(runId, "candidates", 1), "service_unavailable")
      assert.ok(await reserved(db, keyFor(runId, "candidates", 5), 4))
      assert.equal(await reserved(db, keyFor(runId, "candidates", 6), 4), null, "back at the cap")
      const key = keyFor(runId, "candidates", 2)
      await recordSubmitted(db, key, { kind: "job", jobId: "j2" })
      const json = canonical(CAND_FIXTURE.result)
      await recordPoll(db, key, "j2", { state: "done", resultSha256: sha256(json), resultBytes: bytesOf(json) }, LIMITS)
      assert.ok(await reserved(db, keyFor(runId, "candidates", 6), 4))
    }))

  it("the cap is the argument: 4 rows pass at 5 and block at 4", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= 4; round++) await reserved(db, keyFor(runId, "candidates", round), 5)
      assert.ok(await reserved(db, keyFor(runId, "candidates", 5), 5))
      assert.equal(await reserved(db, keyFor(runId, "candidates", 6), 5), null)
    }))
})

describe("(9) the sweeper", () => {
  it("fails a reserved and a submitted row older than 30 minutes `abandoned`; keeps their job id and counts; no charge", () =>
    withDb(async (db, runId) => {
      const r = keyFor(runId, "candidates", 1)
      const s = keyFor(runId, "candidates", 2)
      await reserved(db, r)
      await submitted(db, s, "job-s")
      await recordSubmitted(db, s, { kind: "unavailable" }) // no-op on a submitted row's state, counts an attempt
      await recordPoll(db, s, "job-s", { state: "running" }, LIMITS)
      const before = (await getStageJob(db, s))!
      await age(db, r, { created: OLD })
      await age(db, s, { created: OLD + 5, submitted: OLD })
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 2, unsavedResults: 0 })
      const reservedRow = (await getStageJob(db, r))!
      assert.equal(reservedRow.state, "failed")
      assert.equal(reservedRow.reason, "abandoned")
      assert.equal(reservedRow.remoteJobId, null)
      assert.notEqual(reservedRow.finishedAt, null)
      const submittedRow = (await getStageJob(db, s))!
      assert.equal(submittedRow.state, "failed")
      assert.equal(submittedRow.reason, "abandoned")
      assert.equal(submittedRow.remoteJobId, "job-s", "a swept row keeps its job id")
      assert.equal(submittedRow.submitAttempts, before.submitAttempts)
      assert.equal(submittedRow.polls, before.polls)
      assert.equal(submittedRow.chargeUnits, 0)
      assert.equal(submittedRow.resultSha256, null)
    }))

  it("rows younger than 30 minutes are untouched; the age of a submitted row is submitted_at, not created_at", () =>
    withDb(async (db, runId) => {
      const young = keyFor(runId, "candidates", 1)
      const youngSubmitted = keyFor(runId, "candidates", 2)
      await reserved(db, young)
      await submitted(db, youngSubmitted)
      await age(db, young, { created: YOUNG })
      await age(db, youngSubmitted, { created: 600, submitted: YOUNG }) // created long ago, submitted 29 minutes ago
      const before = [await getStageJob(db, young), await getStageJob(db, youngSubmitted)]
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 })
      assert.deepEqual([await getStageJob(db, young), await getStageJob(db, youngSubmitted)], before)
    }))

  it("terminal rows are untouched, however old", () =>
    withDb(async (db, runId) => {
      const failed = keyFor(runId, "candidates", 1)
      const done = keyFor(runId, "candidates", 2)
      await reserved(db, failed)
      await failStageJob(db, failed, "service_unavailable")
      await doneJob(db, done, candidatesRequest(), CAND_FIXTURE.result, "job-done")
      await age(db, failed, { created: 600, finished: 600 })
      await age(db, done, { created: 600, submitted: 600, finished: YOUNG })
      const before = [await getStageJob(db, failed), await getStageJob(db, done)]
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 })
      assert.deepEqual([await getStageJob(db, failed), await getStageJob(db, done)], before)
      assert.equal(await count(db, "stage_results"), 0)
    }))

  it("a done row without a result, older than 30 minutes, gets `not_saved: abandoned`; the row itself stays done and charged", () =>
    withDb(async (db, runId) => {
      const key = keyFor(runId, "candidates", 1)
      const job = await doneJob(db, key, candidatesRequest(), CAND_FIXTURE.result, "job-done")
      await age(db, key, { created: OLD + 5, submitted: OLD + 5, finished: OLD })
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 1 })
      const results = await resultsOf(db, runId)
      assert.equal(results.length, 1)
      assert.deepEqual(results[0], { save_state: "not_saved", save_reason: "abandoned", stage_job_id: job.id, round: 1, acceptance: "unreviewed", manifest_id: null })
      const after = (await getStageJob(db, key))!
      assert.equal(after.state, "done")
      assert.equal(after.chargeUnits, 1)
      assert.equal(after.resultSha256, job.resultSha256)
      assert.equal(await count(db, "candidate_hypotheses"), 0)
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 }, "a second sweep adds nothing")
      assert.equal((await resultsOf(db, runId)).length, 1)
    }))

  it("a done row younger than 30 minutes, and a done row that already has a result (saved or not), get nothing", () =>
    withDb(async (db, runId) => {
      const youngKey = keyFor(runId, "candidates", 1)
      const savedKey = keyFor(runId, "candidates", 2)
      await doneJob(db, youngKey, candidatesRequest(), CAND_FIXTURE.result, "job-1")
      const input = candidatesInput()
      await doneJob(db, savedKey, input.request, input.result, input.jobId)
      assert.equal((await saveStageOutput(db, OWNER, savedKey, input as never))?.saveState, "saved")
      const notSavedKey = keyFor(runId, "candidates", 3)
      await doneJob(db, notSavedKey, candidatesRequest(), CAND_FIXTURE.result, "job-3")
      await db.execute(
        sql`insert into stage_results (run_id, step, round, stage_job_id, artifact_state, sources, save_state, save_reason, n_saved)
          select run_id, step, round, id, 'unverified', '[]'::jsonb, 'not_saved', 'artifact_gone', 0 from stage_jobs where round = 3`
      )
      await age(db, youngKey, { created: YOUNG, submitted: YOUNG, finished: YOUNG })
      await age(db, savedKey, { created: 600, submitted: 600, finished: 600 })
      await age(db, notSavedKey, { created: 600, submitted: 600, finished: 600 })
      const before = await resultsOf(db, runId)
      assert.equal(before.length, 2)
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 })
      assert.deepEqual(await resultsOf(db, runId), before)
      assert.deepEqual(before.map((r) => r.save_reason), [null, "artifact_gone"], "the swept-over results kept their own words")
    }))

  it("the batch bound holds with 101 stale reserved rows: 100, then 1, then 0 (oldest first)", async () => {
    const { db, pglite, counter, close } = await newNeonHttpTestDb()
    try {
      void pglite
      const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
      const total = SWEEP_BATCH_MAX + 1
      for (let round = 1; round <= total; round++) await reserved(db, keyFor(runId, "candidates", round))
      // round 1 is the oldest, round 101 the youngest, all past 30 minutes.
      await db.execute(sql`update stage_jobs set created_at = now() - make_interval(mins => ${OLD + 200} - round)`)
      const calls = counter.calls
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 100, unsavedResults: 0 })
      assert.equal(counter.calls - calls, 2, "the sweep is two statements")
      const left = await rowsOf<{ round: number }>(db, sql`select round from stage_jobs where state = 'reserved'`)
      assert.deepEqual(left, [{ round: total }], "the youngest stale row is the one left")
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 1, unsavedResults: 0 })
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 })
      assert.equal(await count(db, "stage_jobs", "state = 'failed' and reason = 'abandoned'"), total)
    } finally {
      await close()
    }
  })

  it("the batch bound holds with 101 stale done rows without a result: 100 results, then 1", () =>
    withDb(async (db, runId) => {
      const total = SWEEP_BATCH_MAX + 1
      for (let round = 1; round <= total; round++) await doneJob(db, keyFor(runId, "candidates", round), candidatesRequest(), CAND_FIXTURE.result, `job-${round}`)
      await db.execute(sql`update stage_jobs set finished_at = now() - make_interval(mins => ${OLD + 200} - round)`)
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 100 })
      const missing = await rowsOf<{ round: number }>(
        db,
        sql`select j.round from stage_jobs j where not exists (select 1 from stage_results r where r.stage_job_id = j.id)`
      )
      assert.deepEqual(missing, [{ round: total }])
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 1 })
      assert.equal(await count(db, "stage_results", "save_reason = 'abandoned'"), total)
    }))

  it("ties on the age break on id: the 100 lowest ids go first", () =>
    withDb(async (db, runId) => {
      const total = SWEEP_BATCH_MAX + 1
      for (let round = 1; round <= total; round++) await reserved(db, keyFor(runId, "candidates", round))
      await db.execute(sql`update stage_jobs set created_at = now() - make_interval(mins => ${OLD + 10})`)
      // one timestamp for all rows, so only the tie-break orders them
      await db.execute(sql`update stage_jobs set created_at = (select min(created_at) from stage_jobs)`)
      const [{ id: highest }] = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs order by id desc limit 1`)
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 100, unsavedResults: 0 })
      const left = await rowsOf<{ id: string }>(db, sql`select id from stage_jobs where state = 'reserved'`)
      assert.deepEqual(left, [{ id: highest }])
    }))

  it("the age and the batch are the arguments", () =>
    withDb(async (db, runId) => {
      for (let round = 1; round <= 3; round++) {
        await reserved(db, keyFor(runId, "candidates", round))
        await age(db, keyFor(runId, "candidates", round), { created: 2 + round })
      }
      assert.deepEqual(await sweepStageJobs(db, 10 * MIN, 2), { failedRows: 0, unsavedResults: 0 }, "nothing is 10 minutes old")
      assert.deepEqual(await sweepStageJobs(db, 2 * MIN, 2), { failedRows: 2, unsavedResults: 0 }, "all three are older than 2 minutes, two at a time")
      assert.equal(await count(db, "stage_jobs", "state = 'reserved'"), 1)
    }))

  it("a late write from the abandoned run changes nothing: submit, poll done and the failure writer", () =>
    withDb(async (db, runId) => {
      const key = keyFor(runId, "candidates", 1)
      await submitted(db, key, "job-late")
      await age(db, key, { created: OLD + 1, submitted: OLD })
      assert.equal((await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX)).failedRows, 1)
      const abandoned = (await getStageJob(db, key))!
      const json = canonical(CAND_FIXTURE.result)
      const done = { state: "done" as const, resultSha256: sha256(json), resultBytes: bytesOf(json) }
      await recordSubmitted(db, key, { kind: "job", jobId: "job-late" }).catch(() => undefined)
      assert.equal((await getStageJob(db, key))?.state, "failed")
      await recordPoll(db, key, "job-late", done, LIMITS)
      await failStageJob(db, key, "service_unavailable")
      const after = (await getStageJob(db, key))!
      assert.equal(after.state, "failed")
      assert.equal(after.reason, "abandoned")
      assert.equal(after.chargeUnits, 0)
      assert.equal(after.resultSha256, null)
      assert.equal(after.polls, abandoned.polls)
      assert.deepEqual({ ...after, submitAttempts: 0 }, { ...abandoned, submitAttempts: 0 }, "only the attempt counter may move")
    }))

  it("a sweep of an empty table sweeps nothing", () =>
    withDb(async (db) => {
      assert.deepEqual(await sweepStageJobs(db, SWEEP_AFTER_MS, SWEEP_BATCH_MAX), { failedRows: 0, unsavedResults: 0 })
    }))
})
