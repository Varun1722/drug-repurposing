// 008a, 008s: the stage_jobs row (lib/stage-jobs.ts). Written from the slice contract (docs/rolling-wave/heisenberg/
// slices/008-durable-workflow.md, 008a and 008s) and the shared interface by an independent author: the hashes
// below are computed here from the recorded case, not taken from the code under test. 008s adds the request digest
// (stored on reserve, CHECKed on write, asserted on read), SUBMIT_ATTEMPTS_MAX and the five new reason words (008b adds `abandoned`: tests/stage-jobs-008b.test.ts).
//
// A real Postgres (PGlite) with the real migrations; drizzle's production driver (neon-http) over it where a
// test counts statements. Covers the storage side of failure cases (7), (11), (14), (16), the database checks
// on write, and the read asserts (each trips only the rule it names: tigerstyle §4 item 5).

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import {
  ROUND_MAX,
  STAGE1_CANDIDATES_STEP,
  STAGE1_TREATMENT_OVERLAP_STEP,
  SUBMIT_ATTEMPTS_MAX,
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
import { DIGEST_CANDIDATES } from "./_stage1-double"

const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8"))
const RESULT_JSON = canonicalJson(FIXTURE.result)
const SHA = sha256(RESULT_JSON)
const BYTES = Buffer.byteLength(RESULT_JSON, "utf8")
const DONE = { state: "done" as const, resultSha256: SHA, resultBytes: BYTES }
const LIMITS: PollLimits = { pollsMax: 60, pollDeadlineMs: 3_600_000 }
const JOB = "248e1bd2246c468f96e657f21f867d6e"
const EPOCH = "epoch-one"
/** The request digest the rows carry (case 17's constant, computed outside the code under test). */
const DIGEST = DIGEST_CANDIDATES
const OTHER_DIGEST = sha256("another request")
/** The in-flight cap (008b) never binds in these tests: they are about one row. tests/stage-jobs-008b.test.ts tests the cap. */
const NO_CAP = 1_000
async function reserveOne(db: Db, key: StageJobKey, epoch: string, digest: string): Promise<StageJob> {
  const row = await reserveStageJob(db, key, epoch, digest, NO_CAP)
  assert.ok(row, "reserved: the cap does not bind")
  return row
}
const REMOTE_ERROR = { code: "runner_error", exception: "ValueError" }

async function withDb(fn: (db: Db, key: StageJobKey) => Promise<void>): Promise<void> {
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, "user_test", "rheumatoid arthritis", undefined, { approve: true })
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
  await reserveOne(db, key, EPOCH, DIGEST)
  await recordSubmitted(db, key, { kind: "job", jobId: JOB })
  return recordPoll(db, key, JOB, DONE, LIMITS)
}

/** Every column but submit_attempts, which the interface counts on every submit, terminal or not. */
const stable = ({ submitAttempts: _s, ...rest }: StageJob) => rest

describe("stage_jobs: writes", () => {
  it("reserve: the first epoch and digest win; a second reserve returns the same row unchanged, digest included", () =>
    withDb(async (db, key) => {
      const first = await reserveOne(db, key, EPOCH, DIGEST)
      assert.equal(first.state, "reserved")
      assert.equal(first.serviceEpoch, EPOCH)
      assert.equal(first.requestSha256, DIGEST)
      assert.equal(first.remoteJobId, null)
      assert.equal(first.chargeUnits, 0)
      assert.equal(first.submitAttempts, 0)
      assert.equal(first.polls, 0)
      const second = await reserveOne(db, key, "epoch-two", DIGEST)
      assert.deepEqual(second, first)
      const otherRequest = await reserveOne(db, key, "epoch-two", OTHER_DIGEST)
      assert.deepEqual(otherRequest, first, "a reserve with another digest gets the stored one back; the caller compares")
      assert.deepEqual(await row(db, key), first)
    }))

  it("reserve: the treatment-overlap step is its own key", () =>
    withDb(async (db, key) => {
      const overlapKey: StageJobKey = { ...key, step: STAGE1_TREATMENT_OVERLAP_STEP }
      assert.equal(STAGE1_CANDIDATES_STEP, "stage1_candidates")
      assert.equal(STAGE1_TREATMENT_OVERLAP_STEP, "stage1_treatment_overlap")
      await reserveOne(db, key, EPOCH, DIGEST)
      const overlap = await reserveOne(db, overlapKey, EPOCH, OTHER_DIGEST)
      assert.equal(overlap.requestSha256, OTHER_DIGEST)
      assert.equal((await row(db, overlapKey)).requestSha256, OTHER_DIGEST)
      assert.equal((await row(db, key)).requestSha256, DIGEST)
    }))

  it("submit: reserved → submitted with the job id; a replay with the same id changes only submit_attempts", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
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
      await reserveOne(db, key, EPOCH, DIGEST)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      await assert.rejects(recordSubmitted(db, key, { kind: "job", jobId: "another" }), AssertionError)
      assert.equal((await row(db, key)).remoteJobId, JOB)
    }))

  it("submit: epoch_changed fails a reserved row with that reason word and no job id", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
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
      await reserveOne(db, key, EPOCH, DIGEST)
      const before = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.deepEqual(await recordPoll(db, key, "another", DONE, LIMITS), before)
      assert.deepEqual(await recordPoll(db, key, "another", { state: "queued" }, LIMITS), before)
      assert.deepEqual(await row(db, key), before)
    }))

  it("poll: failed stores job_failed and the service's {code, exception} verbatim", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const error = { code: "artifact_too_large", exception: "ArtifactTooLarge" }
      const r = await recordPoll(db, key, JOB, { state: "failed", error }, LIMITS)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "job_failed")
      assert.deepEqual(r.remoteError, error)
      assert.equal(r.chargeUnits, 0)
    }))

  it("poll: unknown fails with job_forgotten", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      const r = await recordPoll(db, key, JOB, { state: "unknown" }, LIMITS)
      assert.equal(r.state, "failed")
      assert.equal(r.reason, "job_forgotten")
      assert.equal(r.remoteJobId, JOB)
    }))

  it("(11) poll_deadline: the pollsMax-th queued/running poll fails the row", () =>
    withDb(async (db, key) => {
      const limits = { pollsMax: 3, pollDeadlineMs: 3_600_000 }
      await reserveOne(db, key, EPOCH, DIGEST)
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
      await reserveOne(db, key, EPOCH, DIGEST)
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
      await reserveOne(db, key, EPOCH, DIGEST)
      const r = await failStageJob(db, key, "service_unavailable")
      assert.equal(r?.state, "failed")
      assert.equal(r?.reason, "service_unavailable")
      assert.equal(r?.chargeUnits, 0)
    }))

  it("submit: epoch_changed on a submitted row leaves it submitted with its job id", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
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
      await reserveOne(db, key, EPOCH, DIGEST)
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
          await reserveOne(db, key, EPOCH, DIGEST)
          await recordSubmitted(db, key, { kind: "job", jobId: JOB })
          await recordPoll(db, key, JOB, { state: "unknown" }, LIMITS)
        }
        const before = await row(db, key)
        const after = [
          await reserveOne(db, key, "epoch-two", DIGEST),
          await reserveOne(db, key, "epoch-two", OTHER_DIGEST),
          await recordSubmitted(db, key, { kind: "job", jobId: JOB }),
          await recordSubmitted(db, key, { kind: "epoch_changed" }),
          await recordSubmitted(db, key, { kind: "unavailable" }),
          await recordPoll(db, key, JOB, { state: "queued" }, { pollsMax: 1, pollDeadlineMs: 1 }),
          await recordPoll(db, key, JOB, { state: "failed", error: REMOTE_ERROR }, LIMITS),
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
      const runId = await createRun(db, "user_test", "rheumatoid arthritis", undefined, { approve: true })
      const key: StageJobKey = { runId, step: STAGE1_CANDIDATES_STEP, round: 1 }
      const other: StageJobKey = { ...key, round: 2 }
      const once = async <T>(what: string, call: () => Promise<T>): Promise<T> => {
        const before = counter.calls
        const out = await call()
        assert.equal(counter.calls - before, 1, what)
        return out
      }
      await once("read, no row", () => getStageJob(db, key))
      await once("reserve", () => reserveOne(db, key, EPOCH, DIGEST))
      await once("reserve replay", () => reserveOne(db, key, EPOCH, DIGEST))
      await once("submit", () => recordSubmitted(db, key, { kind: "job", jobId: JOB }))
      await once("submit replay", () => recordSubmitted(db, key, { kind: "job", jobId: JOB }))
      await once("poll queued", () => recordPoll(db, key, JOB, { state: "queued" }, LIMITS))
      await once("poll done", () => recordPoll(db, key, JOB, DONE, LIMITS))
      await once("poll done replay", () => recordPoll(db, key, JOB, DONE, LIMITS))
      await once("submit unavailable on a terminal row", () => recordSubmitted(db, key, { kind: "unavailable" }))
      await once("fail terminal", () => failStageJob(db, key, "internal_error"))
      const r = await once("read", () => getStageJob(db, key))
      assert.equal(r?.state, "done")
      assert.equal(r?.chargeUnits, 1)
      assert.equal(r?.resultSha256, SHA)
      await once("reserve other", () => reserveOne(db, other, EPOCH, DIGEST))
      await once("fail other", () => failStageJob(db, other, "service_unavailable"))
      await once("fail no row", () => failStageJob(db, { ...key, round: 3 }, "service_unavailable"))
      assert.equal((await getStageJob(db, other))?.reason, "service_unavailable")
    } finally {
      await close()
    }
  })
})

describe("stage_jobs: 008s submit attempts and reason words", () => {
  it("SUBMIT_ATTEMPTS_MAX is 8", () => {
    assert.equal(SUBMIT_ATTEMPTS_MAX, 8)
  })

  it("each unavailable submit counts an attempt; the 8th on a reserved row fails it limit_exceeded, no job, no charge", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
      for (let attempt = 1; attempt < SUBMIT_ATTEMPTS_MAX; attempt++) {
        const r = await recordSubmitted(db, key, { kind: "unavailable" })
        assert.equal(r.state, "reserved", `attempt ${attempt}`)
        assert.equal(r.submitAttempts, attempt)
        assert.equal(r.reason, null)
      }
      const last = await recordSubmitted(db, key, { kind: "unavailable" })
      assert.equal(last.state, "failed")
      assert.equal(last.reason, "limit_exceeded")
      assert.equal(last.submitAttempts, SUBMIT_ATTEMPTS_MAX)
      assert.equal(last.remoteJobId, null)
      assert.equal(last.chargeUnits, 0)
      assert.ok(last.finishedAt instanceof Date)
      assert.deepEqual(await row(db, key), last)
      assert.deepEqual(stable(await recordSubmitted(db, key, { kind: "job", jobId: JOB })), stable(last), "a late job id is not taken")
    }))

  it("a job id on the 8th attempt is taken: the row is submitted, not failed", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
      for (let attempt = 1; attempt < SUBMIT_ATTEMPTS_MAX; attempt++) await recordSubmitted(db, key, { kind: "unavailable" })
      const r = await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      assert.equal(r.state, "submitted")
      assert.equal(r.remoteJobId, JOB)
      assert.equal(r.submitAttempts, SUBMIT_ATTEMPTS_MAX)
    }))

  it("unavailable submits on a submitted row count attempts and never fail it", () =>
    withDb(async (db, key) => {
      await reserveOne(db, key, EPOCH, DIGEST)
      await recordSubmitted(db, key, { kind: "job", jobId: JOB })
      let r = await row(db, key)
      for (let i = 0; i < SUBMIT_ATTEMPTS_MAX + 2; i++) r = await recordSubmitted(db, key, { kind: "unavailable" })
      assert.equal(r.state, "submitted")
      assert.equal(r.remoteJobId, JOB)
      assert.equal(r.submitAttempts, SUBMIT_ATTEMPTS_MAX + 3)
    }))

  it("every one of the 14 reason words is stored by failStageJob and reads clean", () =>
    withDb(async (db, key) => {
      const words = [
        "epoch_changed",
        "job_failed",
        "job_forgotten",
        "poll_deadline",
        "service_unavailable",
        "bad_response",
        "invalid_request",
        "internal_error",
        "unauthorized",
        "key_conflict",
        "unsupported_version",
        "limit_exceeded",
        "artifact_mismatch",
        "abandoned",
      ] as const
      for (const [i, word] of words.entries()) {
        const k = { ...key, round: i + 1 }
        await reserveOne(db, k, EPOCH, DIGEST)
        // job_failed is stored by recordPoll with the remote error; failStageJob takes any word in the list.
        if (word === "job_failed") {
          await recordSubmitted(db, k, { kind: "job", jobId: JOB })
          await recordPoll(db, k, JOB, { state: "failed", error: REMOTE_ERROR }, LIMITS)
        } else {
          assert.equal((await failStageJob(db, k, word))?.reason, word)
        }
        const r = await row(db, k)
        assert.equal(r.state, "failed", word)
        assert.equal(r.reason, word)
        assert.equal(r.chargeUnits, 0)
      }
    }))

  it("the reason CHECK refuses a word outside the 14", () =>
    withDb(async (db, key) => {
      await prepare(db, key, "epoch_changed")
      for (const word of ["limit_exceed", "Unauthorized", "artifact_corrupt", "queue_full"]) {
        await assert.rejects(db.execute(sql.raw(`update stage_jobs set reason = '${word}'`)), word)
      }
      await db.execute(sql.raw(`update stage_jobs set reason = 'artifact_mismatch'`))
      assert.equal((await row(db, key)).reason, "artifact_mismatch")
    }))

  it("getStageJob trips on a null request_sha256 (NOT NULL dropped first)", () =>
    withDb(async (db, key) => {
      await prepare(db, key, "submitted")
      await db.execute(sql.raw("alter table stage_jobs alter column request_sha256 drop not null"))
      const result = (await db.execute(
        sql`select conname from pg_constraint where conrelid = 'stage_jobs'::regclass and contype = 'c'`
      )) as unknown as { rows: { conname: string }[] }
      for (const { conname } of result.rows) await db.execute(sql.raw(`alter table stage_jobs drop constraint "${conname}"`))
      await db.execute(sql.raw("update stage_jobs set request_sha256 = null"))
      await assert.rejects(getStageJob(db, key), (err: unknown) => {
        assert.ok(err instanceof AssertionError, `AssertionError, got ${String(err)}`)
        assert.match(err.message, /request_sha256/)
        return true
      })
    }))
})

/** Prepare a row in the named state, then run one raw UPDATE on it. */
type Setup = "done" | "submitted" | "epoch_changed" | "job_failed"
async function prepare(db: Db, key: StageJobKey, setup: Setup): Promise<void> {
  await reserveOne(db, key, EPOCH, DIGEST)
  if (setup === "epoch_changed") {
    await recordSubmitted(db, key, { kind: "epoch_changed" })
    return
  }
  await recordSubmitted(db, key, { kind: "job", jobId: JOB })
  if (setup === "done") await recordPoll(db, key, JOB, DONE, LIMITS)
  if (setup === "job_failed") await recordPoll(db, key, JOB, { state: "failed", error: REMOTE_ERROR }, LIMITS)
}

// Each break violates exactly one storage rule, and the message must name that rule.
const BREAKS: { name: string; setup: Setup; set: string; names: RegExp; writeOnly?: true; readOnly?: true }[] = [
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
  { name: "remote_error on a reason other than job_failed", setup: "epoch_changed", set: `remote_error = '{"code":"runner_error","exception":"E"}'::jsonb`, names: /remote.?error/i },
  { name: "submitted without a job id", setup: "submitted", set: "remote_job_id = null, submitted_at = null", names: /job.?id/i },
  { name: "submitted_at without a job id's pair", setup: "submitted", set: "submitted_at = null", names: /submitted.?at/i },
  { name: "a reason on a non-failed row", setup: "submitted", set: "reason = 'job_failed'", names: /reason/i },
  { name: "a state not in the list", setup: "submitted", set: "state = 'paused'", names: /state/i },
  { name: "done with result_bytes -1", setup: "done", set: "result_bytes = -1", names: /negative result_bytes/ },
  { name: "polls -1", setup: "submitted", set: "polls = -1", names: /negative counter/ },
  { name: "submit_attempts -1", setup: "submitted", set: "submit_attempts = -1", names: /negative counter/ },
  { name: "finished_at on a submitted row", setup: "submitted", set: "finished_at = now()", names: /finished/i },
  // 008s: the request digest, 64 lower-case hex, on every row.
  { name: "an upper-case request_sha256", setup: "submitted", set: "request_sha256 = upper(request_sha256)", names: /request_sha256/ },
  { name: "a request_sha256 of 3 characters", setup: "done", set: "request_sha256 = 'abc'", names: /request_sha256/ },
  { name: "a request_sha256 of 64 non-hex characters", setup: "epoch_changed", set: `request_sha256 = '${"g".repeat(64)}'`, names: /request_sha256/ },
  { name: "a request_sha256 that is null", setup: "submitted", set: "request_sha256 = null", names: /request_sha256/, writeOnly: true },
  // The key's round is fixed at 1 here, so a row with round 0 is not found by it: write side only.
  { name: "round 0", setup: "submitted", set: "round = 0", names: /round/i, writeOnly: true },
  // 008s: the worker's message never crosses the seam; the row holds {code, exception} only (no CHECK: read side only).
  {
    name: "a remote_error carrying the worker's message",
    setup: "job_failed",
    set: `remote_error = '{"code":"runner_error","exception":"ValueError","message":"/home/x/data.duckdb"}'::jsonb`,
    names: /remote_error is not \{code, exception\}/,
    readOnly: true,
  },
  { name: "a remote_error with an unknown code", setup: "job_failed", set: `remote_error = '{"code":"oops","exception":"E"}'::jsonb`, names: /remote_error is not \{code, exception\}/, readOnly: true },
]

describe("stage_jobs: database checks on write", () => {
  for (const b of BREAKS.filter((x) => !x.readOnly)) {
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

describe("stage_jobs: 008s round cap and migration", () => {
  it("a round past ROUND_MAX (the worker's six-digit key) is a bug, refused before any statement", () =>
    withDb(async (db, key) => {
      await assert.rejects(reserveOne(db, { ...key, round: ROUND_MAX + 1 }, EPOCH, DIGEST), (err: unknown) => {
        assert.ok(err instanceof AssertionError)
        assert.match(err.message, /round outside 1\.\.ROUND_MAX/)
        return true
      })
      assert.equal(await getStageJob(db, key), null)
      assert.equal((await reserveOne(db, { ...key, round: ROUND_MAX }, EPOCH, DIGEST)).round, ROUND_MAX)
    }))

  it("the request_sha256 migration stops on an existing row instead of inventing a hash", async () => {
    const folder = new URL("../drizzle/", import.meta.url)
    const journal = JSON.parse(readFileSync(new URL("meta/_journal.json", folder), "utf8")) as { entries: { tag: string }[] }
    const at = journal.entries.findIndex((e) => e.tag.endsWith("_stage_jobs_request_sha256"))
    assert.ok(at > 0, "the 008s migration is in the journal")
    const statements = (tag: string) =>
      readFileSync(new URL(`${tag}.sql`, folder), "utf8").split("--> statement-breakpoint").filter((s) => s.trim() !== "")
    const client = new PGlite()
    try {
      for (const { tag } of journal.entries.slice(0, at)) for (const s of statements(tag)) await client.exec(s)
      // An 008a-era row; its run is irrelevant here, so foreign keys are not enforced for the insert.
      await client.exec("SET session_replication_role = replica")
      await client.exec(`INSERT INTO stage_jobs (run_id, step, round, service_epoch) VALUES ('${randomUUID()}', 'stage1_candidates', 1, 'e')`)
      await client.exec("SET session_replication_role = origin")
      const [guard] = statements(journal.entries[at].tag)
      await assert.rejects(client.exec(guard), /stage_jobs has rows without a request_sha256/)
      await client.exec("DELETE FROM stage_jobs")
      for (const s of statements(journal.entries[at].tag)) await client.exec(s)
    } finally {
      await client.close()
    }
  })
})
