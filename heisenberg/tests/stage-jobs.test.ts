// 008a: the stage_jobs row (lib/stage-jobs.ts). Written from the slice contract (docs/rolling-wave/heisenberg/
// slices/008-durable-workflow.md, 008a) and the shared interface by an independent author: the hashes below are
// computed here from the recorded case, not taken from the code under test.
//
// A real Postgres (PGlite) with the real migrations; drizzle's production driver (neon-http) over it where a
// test counts statements. Covers the storage side of failure cases (7), (11), (14), (16), the database checks
// on write, and the read asserts (each trips only the rule it names: tigerstyle §4 item 5).

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import {
  STAGE1_CANDIDATES_STEP,
  type PollLimits,
  type StageJob,
  type StageJobKey,
  failStageJob,
  getStageJob,
  recordPoll,
  recordSubmitted,
  reserveStageJob,
} from "../lib/stage-jobs"
import { newTestDb } from "./_db"
import { newNeonHttpTestDb } from "./_neon-http"

const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8"))
const RESULT_JSON = canonicalJson(FIXTURE.result)
const SHA = sha256(RESULT_JSON)
const BYTES = Buffer.byteLength(RESULT_JSON, "utf8")
const DONE = { state: "done" as const, resultSha256: SHA, resultBytes: BYTES }
const LIMITS: PollLimits = { pollsMax: 60, pollDeadlineMs: 3_600_000 }
const JOB = "248e1bd2246c468f96e657f21f867d6e"
const EPOCH = "epoch-one"

async function withDb(fn: (db: Db, key: StageJobKey) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, "user_test", "rheumatoid arthritis")
    await fn(db, { runId, step: STAGE1_CANDIDATES_STEP, round: 1 })
  } finally {
    await close()
  }
}

const row = async (db: Db, key: StageJobKey): Promise<StageJob> => {
  const r = await getStageJob(db, key)
  assert.ok(r, "row exists")
  return r
}

async function doneRow(db: Db, key: StageJobKey): Promise<StageJob> {
  await reserveStageJob(db, key, EPOCH)
  await recordSubmitted(db, key, { kind: "job", jobId: JOB })
  return recordPoll(db, key, JOB, DONE, LIMITS)
}

/** Every column but submit_attempts, which the interface counts on every submit, terminal or not. */
const stable = ({ submitAttempts: _s, ...rest }: StageJob) => rest

describe("stage_jobs: writes", () => {
  it("reserve: the first epoch wins and a second reserve returns the same row unchanged", () =>
    withDb(async (db, key) => {
      const first = await reserveStageJob(db, key, EPOCH)
      assert.equal(first.state, "reserved")
      assert.equal(first.serviceEpoch, EPOCH)
      assert.equal(first.remoteJobId, null)
      assert.equal(first.chargeUnits, 0)
      assert.equal(first.submitAttempts, 0)
      assert.equal(first.polls, 0)
      const second = await reserveStageJob(db, key, "epoch-two")
      assert.deepEqual(second, first)
      assert.deepEqual(await row(db, key), first)
    }))

  it("submit: reserved → submitted with the job id; a replay with the same id changes only submit_attempts", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      const a = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.equal(a.state, "submitted")
      assert.equal(a.remoteJobId, JOB)
      assert.ok(a.submittedAt instanceof Date)
      assert.equal(a.submitAttempts, 1)
      const b = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.equal(b.submitAttempts, 2)
      assert.deepEqual(stable(b), stable(a))
    }))

  it("submit: a row holding another job id is an AssertionError and keeps its job id", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      await assert.rejects(recordSubmitted(db, key, { kind: "job", jobId: "another" }), AssertionError)
      assert.equal((await row(db, key)).remoteJobId, JOB)
    }))

  it("submit: epoch_changed fails a reserved row with that reason word and no job id", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      const r = await recordSubmitted(db, key, { kind: "epoch_changed" })
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "epoch_changed")
      assert.equal(r.remoteJobId, null)
      assert.equal(r.chargeUnits, 0)
      assert.ok(r.finishedAt instanceof Date)
    }))

  it("poll: done commits the hash, the bytes and one charge", () =>
    withDb(async (db, key) => {
      const r = await doneRow(db, key)
      assert.equal(r.state, "done")
      assert.equal(r.resultSha256, SHA)
      assert.equal(r.resultBytes, BYTES)
      assert.equal(r.chargeUnits, 1)
      assert.equal(r.reason, null)
      assert.ok(r.finishedAt instanceof Date)
      assert.deepEqual(await row(db, key), r)
    }))

  it("poll: a reply for another job id changes nothing", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      const before = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.deepEqual(await recordPoll(db, key, "another", DONE, LIMITS), before)
      assert.deepEqual(await recordPoll(db, key, "another", { state: "queued" }, LIMITS), before)
      assert.deepEqual(await row(db, key), before)
    }))

  it("poll: failed stores job_failed and the service's error verbatim", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const error = { kind: "ValueError", message: "no rows for «RA»\nline two", extra: [1, null] }
      const r = await recordPoll(db, key, JOB, { state: "failed", error }, LIMITS)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "job_failed")
      assert.deepEqual(r.remoteError, error)
      assert.equal(r.chargeUnits, 0)
    }))

  it("poll: unknown fails with job_forgotten", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const r = await recordPoll(db, key, JOB, { state: "unknown" }, LIMITS)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "job_forgotten")
      assert.equal(r.remoteJobId, JOB)
    }))

  it("(11) poll_deadline: the pollsMax-th queued/running poll fails the row", () =>
    withDb(async (db, key) => {
      const limits = { pollsMax: 3, pollDeadlineMs: 3_600_000 }
      await reserveStageJob(db, key, EPOCH)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.equal((await recordPoll(db, key, JOB, { state: "queued" }, limits)).state, "submitted")
      const two = await recordPoll(db, key, JOB, { state: "running" }, limits)
      assert.equal(two.state, "submitted")
      assert.equal(two.polls, 2)
      const three = await recordPoll(db, key, JOB, { state: "queued" }, limits)
      assert.equal(three.state, "failed")
      assert.equal(three.reason, "poll_deadline")
      assert.equal(three.polls, 3)
      assert.equal(three.chargeUnits, 0)
    }))

  it("(11) poll_deadline: past pollDeadlineMs since submitted_at by the database clock", () =>
    withDb(async (db, key) => {
      const limits = { pollsMax: 60, pollDeadlineMs: 120_000 }
      await reserveStageJob(db, key, EPOCH)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      // Age the row by the database clock instead of waiting: submitted_at stays set, so no check breaks.
      await db.execute(sql`update stage_jobs set submitted_at = now() - interval '121 seconds'`)
      const r = await recordPoll(db, key, JOB, { state: "running" }, limits)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "poll_deadline")
      assert.equal(r.polls, 1)
    }))

  it("(7) export replayed after the commit statement: commits and charges nothing more", () =>
    withDb(async (db, key) => {
      const first = await doneRow(db, key)
      const replay = await recordPoll(db, key, JOB, DONE, LIMITS)
      assert.deepEqual(replay, first)
      assert.equal((await row(db, key)).chargeUnits, 1)
    }))

  it("(14) a replayed commit with a different hash: AssertionError, no overwrite", () =>
    withDb(async (db, key) => {
      const first = await doneRow(db, key)
      const other = { state: "done" as const, resultSha256: "0".repeat(64), resultBytes: BYTES + 1 }
      await assert.rejects(recordPoll(db, key, JOB, other, LIMITS), (err: unknown) => {
        assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
        assert.match(err.message, /committed result hash differs from the replayed one/)
        return true
      })
      assert.deepEqual(await row(db, key), first)
    }))

  it("failStageJob: non-terminal → failed with the reason; no row → null", () =>
    withDb(async (db, key) => {
      assert.equal(await failStageJob(db, key, "service_unavailable"), null)
      await reserveStageJob(db, key, EPOCH)
      const r = await failStageJob(db, key, "service_unavailable")
      assert.equal(r?.state, "failed")
      assert.equal(r?.reason, "service_unavailable")
      assert.equal(r?.chargeUnits, 0)
    }))

  it("submit: epoch_changed on a submitted row leaves it submitted with its job id", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      const before = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const after = await recordSubmitted(db, key, { kind: "epoch_changed" })
      assert.equal(after.state, "submitted")
      assert.equal(after.reason, null)
      assert.equal(after.remoteJobId, JOB)
      assert.deepEqual(stable(after), stable(before))
      assert.deepEqual(stable(await row(db, key)), stable(before))
    }))

  it("failStageJob on a submitted row fails it with the reason and keeps its job id", () =>
    withDb(async (db, key) => {
      await reserveStageJob(db, key, EPOCH)
      const before = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const r = await failStageJob(db, key, "service_unavailable")
      assert.ok(r)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "service_unavailable")
      assert.equal(r.remoteJobId, JOB)
      assert.deepEqual(r.submittedAt, before.submittedAt)
      assert.ok(r.finishedAt instanceof Date)
      assert.equal(r.chargeUnits, 0)
      assert.deepEqual(await row(db, key), r)
    }))

  for (const terminal of ["done", "failed"] as const) {
    it(`a ${terminal} row is never changed by any later write`, () =>
      withDb(async (db, key) => {
        if (terminal === "done") await doneRow(db, key)
        else {
          await reserveStageJob(db, key, EPOCH)
          await recordSubmitted(db, key, { kind: "job", jobId: JOB })
          await recordPoll(db, key, JOB, { state: "unknown" }, LIMITS)
        }
        const before = await row(db, key)
        const after = [
          await reserveStageJob(db, key, "epoch-two"),
          await recordSubmitted(db, key, { kind: "job", jobId: JOB }),
          await recordSubmitted(db, key, { kind: "epoch_changed" }),
          await recordPoll(db, key, JOB, { state: "queued" }, { pollsMax: 1, pollDeadlineMs: 1 }),
          await recordPoll(db, key, JOB, { state: "failed", error: { kind: "x", message: "y" } }, LIMITS),
          await recordPoll(db, key, JOB, { state: "unknown" }, LIMITS),
          await failStageJob(db, key, "internal_error"),
          await row(db, key),
        ]
        if (terminal === "failed") after.push(await recordPoll(db, key, JOB, DONE, LIMITS))
        for (const r of after) {
          assert.ok(r)
          assert.deepEqual(stable(r), stable(before))
        }
      }))
  }
})

describe("stage_jobs: (16) each write and read is one statement (one neon-http call)", () => {
  it("(16) reserve, submit, poll, fail and read each cost exactly one client call, replays too", async () => {
    const { db, counter, close } = await newNeonHttpTestDb()
    try {
      const runId = await createRun(db, "user_test", "rheumatoid arthritis")
      const key: StageJobKey = { runId, step: STAGE1_CANDIDATES_STEP, round: 1 }
      const other: StageJobKey = { ...key, round: 2 }
      const once = async <T>(what: string, call: () => Promise<T>): Promise<T> => {
        const before = counter.calls
        const out = await call()
        assert.equal(counter.calls - before, 1, what)
        return out
      }
      await once("read, no row", () => getStageJob(db, key))
      await once("reserve", () => reserveStageJob(db, key, EPOCH))
      await once("reserve replay", () => reserveStageJob(db, key, EPOCH))
      await once("submit", () => recordSubmitted(db, key, { kind: "job", jobId: JOB }))
      await once("submit replay", () => recordSubmitted(db, key, { kind: "job", jobId: JOB }))
      await once("poll queued", () => recordPoll(db, key, JOB, { state: "queued" }, LIMITS))
      await once("poll done", () => recordPoll(db, key, JOB, DONE, LIMITS))
      await once("poll done replay", () => recordPoll(db, key, JOB, DONE, LIMITS))
      await once("fail terminal", () => failStageJob(db, key, "internal_error"))
      const r = await once("read", () => getStageJob(db, key))
      assert.equal(r?.state, "done")
      assert.equal(r?.chargeUnits, 1)
      assert.equal(r?.resultSha256, SHA)
      await once("reserve other", () => reserveStageJob(db, other, EPOCH))
      await once("fail other", () => failStageJob(db, other, "service_unavailable"))
      await once("fail no row", () => failStageJob(db, { ...key, round: 3 }, "service_unavailable"))
      assert.equal((await getStageJob(db, other))?.reason, "service_unavailable")
    } finally {
      await close()
    }
  })
})

/** Prepare a row in the named state, then run one raw UPDATE on it. */
type Setup = "done" | "submitted" | "epoch_changed" | "job_failed"
async function prepare(db: Db, key: StageJobKey, setup: Setup): Promise<void> {
  await reserveStageJob(db, key, EPOCH)
  if (setup === "epoch_changed") {
    await recordSubmitted(db, key, { kind: "epoch_changed" })
    return
  }
  await recordSubmitted(db, key, { kind: "job", jobId: JOB })
  if (setup === "done") await recordPoll(db, key, JOB, DONE, LIMITS)
  if (setup === "job_failed") await recordPoll(db, key, JOB, { state: "failed", error: { kind: "E", message: "m" } }, LIMITS)
}

// Each break violates exactly one storage rule, and the message must name that rule.
const BREAKS: { name: string; setup: Setup; set: string; names: RegExp; writeOnly?: true }[] = [
  { name: "done with charge_units 2", setup: "done", set: "charge_units = 2", names: /charge/i },
  { name: "done without a hash", setup: "done", set: "result_sha256 = null", names: /done iff result_sha256 set/ },
  { name: "done without result bytes", setup: "done", set: "result_bytes = null", names: /done iff result_bytes set/ },
  { name: "failed with a hash", setup: "epoch_changed", set: `result_sha256 = '${"a".repeat(64)}'`, names: /done iff result_sha256 set/ },
  { name: "failed with result bytes", setup: "epoch_changed", set: "result_bytes = 1", names: /done iff result_bytes set/ },
  { name: "submitted with a hash and bytes", setup: "submitted", set: `result_sha256 = '${"a".repeat(64)}', result_bytes = 1`, names: /done iff result_sha256 set/ },
  // Both job id and submitted_at go, so the submitted_at pair still holds: only the job-id-from-submitted rule breaks.
  { name: "done without a job id", setup: "done", set: "remote_job_id = null, submitted_at = null", names: /job.?id/i },
  { name: "done with an upper-case hash", setup: "done", set: "result_sha256 = upper(result_sha256)", names: /^(?!.*done iff).*(sha256|hash|hex)/i },
  { name: "done without finished_at", setup: "done", set: "finished_at = null", names: /finished/i },
  { name: "failed without a reason", setup: "epoch_changed", set: "reason = null", names: /reason/i },
  { name: "failed with a reason word not in the list", setup: "epoch_changed", set: "reason = 'oops'", names: /reason/i },
  { name: "failed with charge_units 1", setup: "epoch_changed", set: "charge_units = 1", names: /charge/i },
  { name: "remote_error on a reason other than job_failed", setup: "epoch_changed", set: `remote_error = '{"kind":"E"}'::jsonb`, names: /remote.?error/i },
  { name: "submitted without a job id", setup: "submitted", set: "remote_job_id = null, submitted_at = null", names: /job.?id/i },
  { name: "submitted_at without a job id's pair", setup: "submitted", set: "submitted_at = null", names: /submitted.?at/i },
  { name: "a reason on a non-failed row", setup: "submitted", set: "reason = 'job_failed'", names: /reason/i },
  { name: "a state not in the list", setup: "submitted", set: "state = 'paused'", names: /state/i },
  { name: "done with result_bytes -1", setup: "done", set: "result_bytes = -1", names: /negative result_bytes/ },
  { name: "polls -1", setup: "submitted", set: "polls = -1", names: /negative counter/ },
  { name: "submit_attempts -1", setup: "submitted", set: "submit_attempts = -1", names: /negative counter/ },
  { name: "finished_at on a submitted row", setup: "submitted", set: "finished_at = now()", names: /finished/i },
  // The key's round is fixed at 1 here, so a row with round 0 is not found by it: write side only.
  { name: "round 0", setup: "submitted", set: "round = 0", names: /round/i, writeOnly: true },
]

describe("stage_jobs: database checks on write", () => {
  for (const b of BREAKS) {
    it(`refuses ${b.name}`, () =>
      withDb(async (db, key) => {
        await prepare(db, key, b.setup)
        const before = await row(db, key)
        await assert.rejects(db.execute(sql.raw(`update stage_jobs set ${b.set}`)))
        assert.deepEqual(await row(db, key), before)
      }))
  }
})

describe("stage_jobs: read asserts (rows edited by hand, checks dropped first)", () => {
  for (const b of BREAKS.filter((x) => !x.writeOnly)) {
    it(`getStageJob trips on ${b.name}`, () =>
      withDb(async (db, key) => {
        await prepare(db, key, b.setup)
        await row(db, key) // a valid row reads clean
        // PGlite's result shape; drizzle types execute() over the generic HKT as unknown.
        const result = (await db.execute(
          sql`select conname from pg_constraint where conrelid = 'stage_jobs'::regclass and contype = 'c'`
        )) as unknown as { rows: { conname: string }[] }
        const checks = result.rows
        for (const { conname } of checks) await db.execute(sql.raw(`alter table stage_jobs drop constraint "${conname}"`))
        await db.execute(sql.raw(`update stage_jobs set ${b.set}`))
        await assert.rejects(getStageJob(db, key), (err: unknown) => {
          assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
          assert.match(err.message, b.names)
          return true
        })
      }))
  }
})
