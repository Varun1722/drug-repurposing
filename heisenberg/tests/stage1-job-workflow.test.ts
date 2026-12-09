// 008a: the stage 1 job workflow's step bodies (lib/stage1-job-workflow.ts) against the recorded service double
// (tests/_stage1-double.ts), over drizzle's production driver (neon-http) on a real Postgres (PGlite with the
// real migrations). Written from the slice contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md,
// 008a) and the shared interface by an independent author.
//
// An interruption is simulated as the contract says: a step body is re-run from its start, with its side effects
// kept (the double's ledger, any statement that ran). Each scenario compares the double's ledger (jobs per key)
// with the stored row. Every step body costs at most one SQL statement (one neon-http call): `step` checks it.
// Inngest's own wiring is not tested here; the real-engine replay is the Dev Server exercise.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { describe, it } from "node:test"
import type { PGlite } from "@electric-sql/pglite"
import { NonRetriableError, StepError, serializeError } from "inngest"

import { AssertionError } from "../lib/assert"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { ExternalCallError, type FailureKind } from "../lib/retry"
import { createRun } from "../lib/runs"
import { STAGE1_CANDIDATES_STEP, type StageJob, type StageJobKey, type StageJobReason, getStageJob } from "../lib/stage-jobs"
import {
  POLL_INTERVAL_MS,
  STEP_RETRIES,
  type Stage1JobEventData,
  type WorkflowDeps,
  failStep,
  idempotencyKey,
  pollStep,
  reserveStep,
  runStage1Job,
  submitStep,
} from "../lib/stage1-job-workflow"
import { newNeonHttpTestDb } from "./_neon-http"
import { type Stage1Double, startStage1Double } from "./_stage1-double"

const FIXTURE = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8"))
const RESULT_JSON = canonicalJson(FIXTURE.result)
const SHA = sha256(RESULT_JSON)
const BYTES = Buffer.byteLength(RESULT_JSON, "utf8")

interface World {
  db: Db
  pglite: PGlite
  double: Stage1Double
  deps: WorkflowDeps
  data: Stage1JobEventData
  key: StageJobKey
  /** Run one step body (or a step that throws); it must cost at most one SQL statement. */
  step: <T>(body: () => Promise<T>) => Promise<T>
  /** neon-http client calls so far (one per SQL statement). */
  calls: () => number
  row: () => Promise<StageJob>
  /** The double's ledger for this key: every remote job ever accepted for it. */
  jobs: () => string[]
}

async function scenario(
  fn: (w: World) => Promise<void>,
  opts: Parameters<typeof startStage1Double>[0] = {},
  pollsMax = 3
): Promise<void> {
  const { db, pglite, counter, close } = await newNeonHttpTestDb()
  const double = await startStage1Double(opts)
  try {
    const runId = await createRun(db, "user_test", "rheumatoid arthritis")
    const data: Stage1JobEventData = { runId, round: 1, request: structuredClone(FIXTURE.request) }
    const key: StageJobKey = { runId, step: STAGE1_CANDIDATES_STEP, round: 1 }
    const deps: WorkflowDeps = { db, baseUrl: double.url, limits: { pollsMax, pollDeadlineMs: 120_000 } }
    await fn({
      db,
      pglite,
      double,
      deps,
      data,
      key,
      step: async (body) => {
        const before = counter.calls
        try {
          return await body()
        } finally {
          assert.ok(counter.calls - before <= 1, `a step body ran ${counter.calls - before} SQL statements`)
        }
      },
      row: async () => {
        const r = await getStageJob(db, key)
        assert.ok(r, "the job row exists")
        return r
      },
      jobs: () => double.ledger().filter((e) => e.key === idempotencyKey(key)).map((e) => e.jobId),
      calls: () => counter.calls,
    })
  } finally {
    await double.close()
    await close()
  }
}

/** Drop the reply to the first accepted submit: the double accepted, the step never saw the job id. */
function dropFirstAccept(double: Stage1Double): void {
  let dropped = false
  double.onAccept = () => {
    if (dropped) return
    dropped = true
    return "drop"
  }
}

const submits = (double: Stage1Double) => double.calls().filter((c) => c.method === "POST" && c.path === "/submit")

function assertDone(r: StageJob, jobId: string): void {
  assert.equal(r.state, "done")
  assert.equal(r.reason, null)
  assert.equal(r.remoteJobId, jobId)
  assert.equal(r.resultSha256, SHA)
  assert.equal(r.resultBytes, BYTES)
  assert.equal(r.chargeUnits, 1)
}

function assertFailed(r: StageJob, reason: StageJobReason): void {
  assert.equal(r.state, "failed")
  assert.equal(r.reason, reason)
  assert.equal(r.resultSha256, null)
  assert.equal(r.resultBytes, null)
  assert.equal(r.chargeUnits, 0)
}

/**
 * A step body's error leaves with its reason word as the message prefix (`"<reason>: …"`, all Inngest keeps of it),
 * names the transport failure kind, and, when retryable, is not a NonRetriableError (Inngest retries it).
 */
const failsAs = (reason: StageJobReason, kind: FailureKind, retryable = false) => (err: unknown) => {
  assert.ok(err instanceof Error, `an Error, got ${String(err)}`)
  assert.ok(err.message.startsWith(`${reason}: `), `message starts with "${reason}: ", got ${err.message}`)
  assert.match(err.message, new RegExp(`\\b${kind}\\b`))
  if (retryable) assert.ok(!(err instanceof NonRetriableError), "retryable: not a NonRetriableError")
  return true
}

describe("stage 1 job workflow: the happy path", () => {
  it("reserve, submit, poll queued, poll done: one job under the wire key, one commit, one charge", () =>
    scenario(async ({ double, deps, data, key, step, row, jobs }) => {
      const r = await step(() => reserveStep(deps, data))
      assert.deepEqual(r, { state: "reserved", jobId: null, reason: null, epoch: double.epoch() })
      const s = await step(() => submitStep(deps, data, r.epoch))
      assert.equal(idempotencyKey(key), `${key.runId}:stage1_candidates:1`)
      assert.deepEqual(jobs(), [s.jobId])
      assert.deepEqual(s, { state: "submitted", jobId: jobs()[0], reason: null })
      assert.deepEqual(await step(() => pollStep(deps, data, s.jobId!)), { state: "submitted", jobId: s.jobId, reason: null })
      double.finish(s.jobId!, { state: "done" })
      assert.deepEqual(await step(() => pollStep(deps, data, s.jobId!)), { state: "done", jobId: s.jobId, reason: null })
      const stored = await row()
      assertDone(stored, s.jobId!)
      assert.equal(stored.serviceEpoch, r.epoch)
      assert.equal(stored.submitAttempts, 1)
      assert.equal(stored.polls, 1)
    }))
})

describe("stage 1 job workflow: failure cases", () => {
  it("(1) submit interrupted after the double accepted, before the id was saved: one job, one commit, one charge", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      dropFirstAccept(double)
      await assert.rejects(step(() => submitStep(deps, data, epoch)))
      assert.equal(jobs().length, 1, "the double accepted the job")
      const unsaved = await row()
      assert.equal(unsaved.state, "reserved")
      assert.equal(unsaved.remoteJobId, null)
      const s = await step(() => submitStep(deps, data, epoch))
      assert.equal(s.state, "submitted")
      assert.deepEqual(jobs(), [s.jobId], "the replay got the same job back")
      double.finish(s.jobId!, { state: "done" })
      await step(() => pollStep(deps, data, s.jobId!))
      assertDone(await row(), jobs()[0])
    }))

  it("(1) with the key ignored (broken variant A) the replay makes a second remote job", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      double.ignoreKey = true
      const { epoch } = await step(() => reserveStep(deps, data))
      dropFirstAccept(double)
      await assert.rejects(step(() => submitStep(deps, data, epoch)))
      const s = await step(() => submitStep(deps, data, epoch))
      assert.equal(jobs().length, 2, "without the keyed submit the interruption costs a duplicate job")
      assert.equal(s.jobId, jobs()[1])
      assert.equal((await row()).remoteJobId, jobs()[1])
    }))

  it("(2) submit interrupted before the request arrived: one job", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const gone = await startStage1Double()
      const deadUrl = gone.url
      await gone.close()
      await assert.rejects(
        step(() => submitStep({ ...deps, baseUrl: deadUrl }, data, epoch)),
        failsAs("service_unavailable", "connection", true)
      )
      assert.equal(jobs().length, 0)
      assert.equal((await row()).state, "reserved")
      const s = await step(() => submitStep(deps, data, epoch))
      assert.deepEqual(jobs(), [s.jobId])
      double.finish(s.jobId!, { state: "done" })
      await step(() => pollStep(deps, data, s.jobId!))
      const stored = await row()
      assertDone(stored, s.jobId!)
      assert.equal(stored.submitAttempts, 1)
    }))

  it("(3) unknown acceptance, the service restarted between accept and replay: epoch_changed, only the lost job, nothing committed", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      dropFirstAccept(double)
      await assert.rejects(step(() => submitStep(deps, data, epoch)))
      const lost = jobs()
      assert.equal(lost.length, 1)
      double.restart()
      assert.deepEqual(await step(() => submitStep(deps, data, epoch)), { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.deepEqual(jobs(), lost, "the ledger shows only the lost job")
      const stored = await row()
      assertFailed(stored, "epoch_changed")
      assert.equal(stored.remoteJobId, null)
      assert.equal(stored.submitAttempts, 1)
    }))

  it("(4) restart between reserve and submit: epoch_changed, no job (a re-run reserve keeps the first epoch)", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const first = await step(() => reserveStep(deps, data))
      double.restart()
      const again = await step(() => reserveStep(deps, data))
      assert.equal(again.epoch, first.epoch, "reserve returns the row's epoch, not the service's new one")
      assert.notEqual(double.epoch(), first.epoch)
      const s = await step(() => submitStep(deps, data, again.epoch))
      assert.deepEqual(s, { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.equal(jobs().length, 0)
      assertFailed(await row(), "epoch_changed")
    }))

  it("(5) keys rotated between accept and replay: epoch_changed, no second job", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      dropFirstAccept(double)
      await assert.rejects(step(() => submitStep(deps, data, epoch)))
      double.rotateKeys()
      assert.equal((await step(() => submitStep(deps, data, epoch))).reason, "epoch_changed")
      assert.equal(jobs().length, 1)
      assertFailed(await row(), "epoch_changed")
    }))

  it("(5) the key table reaching KEYS_MAX rotates it: the replay gets epoch_changed, no second job", () =>
    scenario(
      async ({ double, deps, data, step, row, jobs }) => {
        const { epoch } = await step(() => reserveStep(deps, data))
        dropFirstAccept(double)
        await assert.rejects(step(() => submitStep(deps, data, epoch)))
        assert.notEqual(double.epoch(), epoch, "the accept filled the table, so the epoch moved on")
        assert.equal((await step(() => submitStep(deps, data, epoch))).reason, "epoch_changed")
        assert.equal(jobs().length, 1)
        assertFailed(await row(), "epoch_changed")
      },
      { keysMax: 1 }
    ))

  it("(6) poll interrupted between the status read and its write: same outcome, one commit", () =>
    scenario(async ({ pglite, double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      const query = pglite.query.bind(pglite)
      pglite.query = (async () => {
        pglite.query = query
        throw new Error("interrupted before the write")
      }) as typeof pglite.query
      const reads = () => double.calls().filter((c) => c.path === `/status/${jobId}`).length
      await assert.rejects(step(() => pollStep(deps, data, jobId!)))
      assert.equal(reads(), 1, "the status was read")
      assert.equal((await row()).state, "submitted", "the write did not happen")
      assert.equal((await step(() => pollStep(deps, data, jobId!))).state, "done")
      assertDone(await row(), jobId!)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(7) export interrupted after the commit statement: the replay commits and charges nothing more", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      await step(() => pollStep(deps, data, jobId!))
      const committed = await row()
      assert.deepEqual(await step(() => pollStep(deps, data, jobId!)), { state: "done", jobId, reason: null })
      assert.deepEqual(await row(), committed)
      double.evict(jobId!) // a replay after the service forgot the job still leaves the commit alone
      assert.equal((await step(() => pollStep(deps, data, jobId!))).state, "done")
      assert.deepEqual(await row(), committed)
      assertDone(committed, jobId!)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(8) retrieval interrupted and the service restarted while the job ran: job_forgotten, no resubmit", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      await step(() => pollStep(deps, data, jobId!))
      double.restart()
      assert.deepEqual(await step(() => pollStep(deps, data, jobId!)), { state: "failed", jobId, reason: "job_forgotten" })
      const again = await step(() => reserveStep(deps, data))
      assert.equal(again.state, "failed", "a later run ends with the stored outcome")
      assert.equal(again.reason, "job_forgotten")
      assert.equal(submits(double).length, 1, "never resubmitted")
      assert.deepEqual(jobs(), [jobId])
      const stored = await row()
      assertFailed(stored, "job_forgotten")
      assert.equal(stored.remoteJobId, jobId)
    }))

  it("(9) a finished result evicted before the poll: job_forgotten", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      double.evict(jobId!)
      assert.equal((await step(() => pollStep(deps, data, jobId!))).reason, "job_forgotten")
      assertFailed(await row(), "job_forgotten")
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(9) past MAX_KEPT the oldest finished job is forgotten on the next submit: job_forgotten", () =>
    scenario(
      async ({ double, deps, data, step, row }) => {
        const submitRound = async (round: number) => {
          const d = { ...data, round }
          return (await submitStep(deps, d, (await reserveStep(deps, d)).epoch)).jobId!
        }
        const { epoch } = await step(() => reserveStep(deps, data))
        const { jobId } = await step(() => submitStep(deps, data, epoch))
        double.finish(jobId!, { state: "done" })
        const laterJob = await submitRound(2)
        double.finish(laterJob, { state: "done" })
        // As serve.py: finishing evicts nothing; two finished jobs over a cap of one are both still kept.
        const kept = await fetch(`${double.url}/status/${jobId}`)
        assert.equal(kept.status, 200)
        await kept.arrayBuffer()
        await submitRound(3) // the next submit forgets the oldest finished job
        assert.equal((await step(() => pollStep(deps, data, jobId!))).reason, "job_forgotten")
        assertFailed(await row(), "job_forgotten")
        assert.equal((await pollStep(deps, { ...data, round: 2 }, laterJob)).state, "done")
      },
      { maxKept: 1 }
    ))

  it("a running job counts a poll and stays submitted", () =>
    scenario(async ({ double, deps, data, step, row }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.start(jobId!)
      assert.deepEqual(await step(() => pollStep(deps, data, jobId!)), { state: "submitted", jobId, reason: null })
      const stored = await row()
      assert.equal(stored.state, "submitted")
      assert.equal(stored.polls, 1)
      assert.equal(stored.finishedAt, null)
      assert.equal(stored.chargeUnits, 0)
    }))

  it("(10) the job failed: job_failed with the service's error as sent", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      const error = { kind: "BinderException", message: 'Referenced column "drug_ec_id" not found\n  at «line 3»' }
      double.finish(jobId!, { state: "failed", error })
      assert.deepEqual(await step(() => pollStep(deps, data, jobId!)), { state: "failed", jobId, reason: "job_failed" })
      const stored = await row()
      assertFailed(stored, "job_failed")
      assert.deepEqual(stored.remoteError, error)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(11) still running at POLLS_MAX polls: poll_deadline", () =>
    scenario(async ({ deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      assert.equal((await step(() => pollStep(deps, data, jobId!))).state, "submitted")
      assert.equal((await step(() => pollStep(deps, data, jobId!))).state, "submitted")
      assert.deepEqual(await step(() => pollStep(deps, data, jobId!)), { state: "failed", jobId, reason: "poll_deadline" })
      const stored = await row()
      assertFailed(stored, "poll_deadline")
      assert.equal(stored.polls, 3)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(11) still running at POLL_DEADLINE since submitted_at (database clock): poll_deadline", () =>
    scenario(async ({ pglite, deps, data, step, row }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      // Age the row by the database clock instead of waiting 120 s.
      await pglite.exec(`update stage_jobs set submitted_at = now() - interval '121 seconds'`)
      assert.equal((await step(() => pollStep(deps, data, jobId!))).reason, "poll_deadline")
      assertFailed(await row(), "poll_deadline")
    }, {}, 60))

  it("(12) queue full: every retry refused (503 → server), then service_unavailable with no job", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      double.queueFull = true
      let last: unknown
      for (let attempt = 0; attempt <= STEP_RETRIES; attempt++) {
        await assert.rejects(
          step(() => submitStep(deps, data, epoch)).catch((err: unknown) => {
            last = err
            throw err
          }),
          failsAs("service_unavailable", "server", true)
        )
      }
      assert.equal((await row()).state, "reserved")
      assert.deepEqual(await step(() => failStep(deps, data, last)), { state: "failed", jobId: null, reason: "service_unavailable" })
      assertFailed(await row(), "service_unavailable")
      assert.equal(jobs().length, 0)
      assert.equal(double.ledger().length, 0)
    }))

  it("(12) MAX_QUEUED jobs already queued: the submit is refused, no job for this key", () =>
    scenario(
      async ({ deps, data, step, jobs }) => {
        const other = { ...data, round: 2 }
        await submitStep(deps, other, (await reserveStep(deps, other)).epoch)
        const { epoch } = await step(() => reserveStep(deps, data))
        await assert.rejects(step(() => submitStep(deps, data, epoch)), failsAs("service_unavailable", "server", true))
        assert.equal(jobs().length, 0)
      },
      { maxQueued: 1 }
    ))

  it("(13) two runs of the same key at once: one job, one commit", () =>
    scenario(async ({ double, deps, data, row, jobs, calls, step }) => {
      // Two step bodies at once share the statement counter: together they may spend at most two.
      const both = async <T>(x: () => Promise<T>, y: () => Promise<T>): Promise<T[]> => {
        const before = calls()
        const out = await Promise.all([x(), y()])
        assert.ok(calls() - before <= 2, `two step bodies ran ${calls() - before} SQL statements`)
        return out
      }
      const [a, b] = await both(() => reserveStep(deps, data), () => reserveStep(deps, data))
      assert.equal(a.epoch, b.epoch)
      const [sa, sb] = await both(() => submitStep(deps, data, a.epoch), () => submitStep(deps, data, b.epoch))
      assert.equal(jobs().length, 1)
      assert.equal(sa.jobId, jobs()[0])
      assert.equal(sb.jobId, jobs()[0])
      double.finish(jobs()[0], { state: "done" })
      const [pa, pb] = await both(() => pollStep(deps, data, sa.jobId!), () => pollStep(deps, data, sb.jobId!))
      assert.equal(pa.state, "done")
      assert.equal(pb.state, "done")
      const late = await step(() => reserveStep(deps, data))
      assert.deepEqual(late, { state: "done", jobId: jobs()[0], reason: null, epoch: a.epoch })
      assertDone(await row(), jobs()[0])
      assert.equal(submits(double).length, 2)
    }))

  it("(13) a second run that reserves after the first submitted goes straight to that job", () =>
    scenario(async ({ deps, data, step, jobs }) => {
      const first = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, first.epoch))
      const second = await step(() => reserveStep(deps, data))
      assert.deepEqual(second, { state: "submitted", jobId, reason: null, epoch: first.epoch })
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(5)/(13) a second run's stale submit (keys rotated after the first run saved its job) leaves the row submitted with that job", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const a = await step(() => reserveStep(deps, data))
      const b = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, a.epoch))
      double.rotateKeys()
      assert.deepEqual(await step(() => submitStep(deps, data, b.epoch)), { state: "submitted", jobId, reason: null })
      assert.equal(submits(double).at(-1)?.status, 409)
      assert.deepEqual(jobs(), [jobId])
      const stored = await row()
      assert.equal(stored.state, "submitted")
      assert.equal(stored.reason, null)
      assert.equal(stored.remoteJobId, jobId)
    }))

  it("(14) a replayed commit with a different hash: assert, no overwrite", () =>
    scenario(async ({ double, deps, data, step, row }) => {
      // The service returns different bytes for the same job on the replay: a broken service or our bug.
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      await step(() => pollStep(deps, data, jobId!))
      const committed = await row()
      const tamper = await malformedService({ status: { status: 200, body: "" } })
      try {
        tamper.statusBody = JSON.stringify({
          job_id: jobId,
          kind: "candidates",
          state: "done",
          submitted_at: "2026-12-09T00:00:00Z",
          started_at: "2026-12-09T00:00:00Z",
          finished_at: "2026-12-09T00:00:01Z",
          request: data.request,
          result: { ...FIXTURE.result, extra: 1 },
          error: null,
        })
        await assert.rejects(
          step(() => pollStep({ ...deps, baseUrl: tamper.url }, data, jobId!)),
          // pollStep rethrows the AssertionError as NonRetriableError (reason internal_error), per the interface
          (err: unknown) => err instanceof AssertionError || err instanceof NonRetriableError
        )
      } finally {
        await tamper.close()
      }
      assert.deepEqual(await row(), committed)
    }))

  for (const [name, reply, nonRetriable] of [
    ["a submit reply with no job_id", { submit: { status: 202, body: JSON.stringify({ state: "queued", created: true }) } }, false],
    ["a submit reply that is not JSON", { submit: { status: 202, body: "<html>ok</html>" } }, false],
    ["a 409 whose body is not epoch_changed", { submit: { status: 409, body: JSON.stringify({ detail: "conflict" }) } }, false],
    ["a submit answering 200 instead of 202", { submit: { status: 200, body: JSON.stringify({ job_id: "malformed-job", state: "queued", created: true }) } }, false],
    // A 400 cannot be fixed by waiting: not retried.
    ["a 400 from submit", { submit: { status: 400, body: JSON.stringify({ detail: "bad request" }) } }, true],
  ] as [string, Parameters<typeof malformedService>[0], boolean][]) {
    it(`(15) ${name}: bad_response, nothing submitted`, () =>
      scenario(async ({ deps, data, step, row }) => {
        const bad = await malformedService(reply)
        try {
          const badDeps = { ...deps, baseUrl: bad.url }
          const { epoch } = await step(() => reserveStep(badDeps, data))
          let caught: unknown
          await assert.rejects(
            step(() => submitStep(badDeps, data, epoch)).catch((err: unknown) => {
              caught = err
              throw err
            }),
            failsAs("bad_response", "bad_response")
          )
          if (nonRetriable) assert.ok(caught instanceof NonRetriableError, `not retried: NonRetriableError, got ${String(caught)}`)
          assert.equal((await row()).state, "reserved")
          assert.equal((await step(() => failStep(badDeps, data, caught)))?.reason, "bad_response")
          const stored = await row()
          assertFailed(stored, "bad_response")
          assert.equal(stored.remoteJobId, null)
        } finally {
          await bad.close()
        }
      }))
  }

  for (const [name, reply] of [
    ["a status reply with an unknown state", (id) => ({ status: 200, body: statusView(id, { state: "paused" }) })],
    ["a status reply of the wrong kind", (id) => ({ status: 200, body: statusView(id, { kind: "treatment_overlap" }) })],
    ["a status reply with no job_id", (id) => ({ status: 200, body: statusView(id, { job_id: undefined }) })],
    ["a status reply naming another job_id", (id) => ({ status: 200, body: statusView(id, { job_id: "other" }) })],
    ["a done status reply with result null", (id) => ({ status: 200, body: statusView(id, { state: "done", finished_at: "2026-12-09T00:00:01Z" }) })],
    ["a failed status reply with error null", (id) => ({ status: 200, body: statusView(id, { state: "failed", finished_at: "2026-12-09T00:00:01Z" }) })],
    ["a 404 unknown naming another job_id", () => ({ status: 404, body: { job_id: "other", state: "unknown" } })],
  ] as [string, (jobId: string) => { status: number; body: unknown }][]) {
    it(`(15) ${name}: bad_response, nothing committed`, () =>
      scenario(async ({ deps, data, step, row }) => {
        const bad = await malformedService({ status: { status: 200, body: "" } })
        try {
          const badDeps = { ...deps, baseUrl: bad.url }
          const { epoch } = await step(() => reserveStep(badDeps, data))
          const { jobId } = await step(() => submitStep(badDeps, data, epoch))
          const { status, body } = reply(jobId!)
          bad.statusCode = status
          bad.statusBody = JSON.stringify(body)
          let caught: unknown
          await assert.rejects(
            step(() => pollStep(badDeps, data, jobId!)).catch((err: unknown) => {
              caught = err
              throw err
            }),
            failsAs("bad_response", "bad_response")
          )
          const unchanged = await row()
          assert.equal(unchanged.state, "submitted")
          assert.equal(unchanged.polls, 0)
          assert.equal(unchanged.chargeUnits, 0)
          assert.equal(unchanged.resultSha256, null)
          assert.equal((await step(() => failStep(badDeps, data, caught)))?.reason, "bad_response")
          assertFailed(await row(), "bad_response")
        } finally {
          await bad.close()
        }
      }))
  }

  it("(13) two runs whose run ids differ only in letter case: one key, one row, one job, one commit", () =>
    scenario(async ({ pglite, double, deps, data, step, row, key }) => {
      const lower = { ...data, runId: data.runId.toLowerCase() }
      const upper = { ...data, runId: data.runId.toUpperCase() }
      assert.notEqual(lower.runId, upper.runId)
      assert.equal(idempotencyKey({ ...key, runId: upper.runId }), idempotencyKey({ ...key, runId: lower.runId }))
      const a = await step(() => reserveStep(deps, upper))
      const b = await step(() => reserveStep(deps, lower))
      const sa = await step(() => submitStep(deps, upper, a.epoch))
      const sb = await step(() => submitStep(deps, lower, b.epoch))
      assert.equal(double.ledger().length, 1)
      assert.equal(sa.jobId, double.ledger()[0].jobId)
      assert.equal(sb.jobId, sa.jobId)
      double.finish(sa.jobId!, { state: "done" })
      assert.equal((await step(() => pollStep(deps, upper, sa.jobId!))).state, "done")
      assert.equal((await step(() => pollStep(deps, lower, sb.jobId!))).state, "done")
      const { rows } = await pglite.query<{ n: number }>("select count(*)::int as n from stage_jobs")
      assert.equal(rows[0].n, 1)
      assertDone(await row(), sa.jobId!)
    }))

  it("a transport error leaving a step names the service as <stage1>, never its host and port", () =>
    scenario(async ({ double, deps, data, step }) => {
      const gone = await startStage1Double()
      const deadUrl = gone.url
      await gone.close()
      const { epoch } = await step(() => reserveStep(deps, data))
      const err = await step(() => submitStep({ ...deps, baseUrl: deadUrl }, data, epoch)).then(
        () => assert.fail("the submit did not throw"),
        (e: unknown) => e
      )
      const wire = JSON.stringify(serializeError(err))
      assert.ok(wire.includes("<stage1>"), wire)
      assert.ok(!wire.includes(new URL(deadUrl).host), `dead host:port leaked: ${wire}`)
      assert.ok(!wire.includes(new URL(double.url).host), `double host:port leaked: ${wire}`)
    }))

  it("result_bytes counts UTF-8 bytes of the canonical result, not characters", () =>
    scenario(async ({ deps, data, step, row }) => {
      const result = structuredClone(FIXTURE.result)
      result.candidates[0].drug_name = "Léflunomide – 日本語 ✓"
      const json = canonicalJson(result)
      assert.notEqual(Buffer.byteLength(json, "utf8"), json.length)
      const tamper = await malformedService({ status: { status: 200, body: "" } })
      try {
        const tamperDeps = { ...deps, baseUrl: tamper.url }
        const { epoch } = await step(() => reserveStep(tamperDeps, data))
        const { jobId } = await step(() => submitStep(tamperDeps, data, epoch))
        tamper.statusBody = JSON.stringify(statusView(jobId!, { state: "done", finished_at: "2026-12-09T00:00:01Z", result }))
        assert.equal((await step(() => pollStep(tamperDeps, data, jobId!))).state, "done")
      } finally {
        await tamper.close()
      }
      const stored = await row()
      assert.equal(stored.resultSha256, sha256(json))
      assert.equal(stored.resultBytes, Buffer.byteLength(json, "utf8"))
      assert.notEqual(stored.resultBytes, json.length)
    }))

  it("(16) every step body costs exactly one statement, replays included", () =>
    scenario(async ({ double, deps, data, jobs, calls }) => {
      // `step` enforces at most one; here each step that reaches the database must spend exactly one.
      const exactlyOne = async <T>(what: string, body: () => Promise<T>): Promise<T> => {
        const before = calls()
        const out = await body()
        assert.equal(calls() - before, 1, what)
        return out
      }
      const r = await exactlyOne("reserve", () => reserveStep(deps, data))
      await exactlyOne("reserve replay", () => reserveStep(deps, data))
      const s = await exactlyOne("submit", () => submitStep(deps, data, r.epoch))
      await exactlyOne("submit replay", () => submitStep(deps, data, r.epoch))
      await exactlyOne("poll queued", () => pollStep(deps, data, s.jobId!))
      double.finish(s.jobId!, { state: "done" })
      await exactlyOne("poll done", () => pollStep(deps, data, s.jobId!))
      await exactlyOne("poll done replay", () => pollStep(deps, data, s.jobId!))
      await exactlyOne("fail on a terminal row", () => failStep(deps, data, new Error("late")))
      assert.deepEqual(jobs(), [s.jobId])
    }))
})

describe("stage 1 job workflow: failStep on the error Inngest hands onFailure (serialized, wrapped in StepError)", () => {
  it("a real 503, a dead port, a 422, a malformed reply and an AssertionError keep their reason words", () =>
    scenario(async ({ db, double, deps, data, step }) => {
      const thrown = async (body: () => Promise<unknown>): Promise<unknown> => {
        try {
          await body()
        } catch (err) {
          return err
        }
        return assert.fail("the step body did not throw")
      }
      const at = (round: number) => ({ ...data, round })
      const gone = await startStage1Double()
      const deadUrl = gone.url
      await gone.close()
      const bad = await malformedService({ submit: { status: 202, body: JSON.stringify({ state: "queued", created: true }) } })
      try {
        const cases: [string, Stage1JobEventData, () => Promise<unknown>, StageJobReason][] = [
          ["503 queue full", at(1), async () => {
            const { epoch } = await reserveStep(deps, at(1))
            double.queueFull = true
            const err = await thrown(() => submitStep(deps, at(1), epoch))
            double.queueFull = false
            return err
          }, "service_unavailable"],
          ["dead port", at(2), async () => {
            const { epoch } = await reserveStep(deps, at(2))
            return thrown(() => submitStep({ ...deps, baseUrl: deadUrl }, at(2), epoch))
          }, "service_unavailable"],
          ["422 invalid request", { ...at(3), request: { ...data.request, top_k: -1 } }, async () => {
            const d = { ...at(3), request: { ...data.request, top_k: -1 } }
            const { epoch } = await reserveStep(deps, d)
            return thrown(() => submitStep(deps, d, epoch))
          }, "invalid_request"],
          ["submit reply with no job_id", at(4), async () => {
            const badDeps = { ...deps, baseUrl: bad.url }
            const { epoch } = await reserveStep(badDeps, at(4))
            return thrown(() => submitStep(badDeps, at(4), epoch))
          }, "bad_response"],
          ["another job id than the saved one (AssertionError)", at(5), async () => {
            const { epoch } = await reserveStep(deps, at(5))
            await submitStep(deps, at(5), epoch)
            double.ignoreKey = true
            const err = await thrown(() => submitStep(deps, at(5), epoch))
            double.ignoreKey = false
            return err
          }, "internal_error"],
        ]
        for (const [what, d, cause, reason] of cases) {
          const err = await cause()
          const wire = JSON.parse(JSON.stringify(serializeError(err)))
          const onFailureError = new StepError("submit", wire)
          const out = await step(() => failStep(deps, d, onFailureError))
          assert.equal(out?.state, "failed", what)
          assert.equal(out?.reason, reason, what)
          const stored = await getStageJob(db, { runId: data.runId, step: STAGE1_CANDIDATES_STEP, round: d.round })
          assert.equal(stored?.reason, reason, what)
        }
      } finally {
        await bad.close()
      }
    }))
})

/** A stand-in for Inngest's step tools: runs each body at once (outputs JSON round-tripped, as Inngest stores them). */
function stubStep(
  calls: () => number,
  hooks: { onSleep?: (id: string) => void; replay?: (id: string) => boolean; afterRun?: (id: string) => void } = {}
) {
  const ids: string[] = []
  const sleeps: number[] = []
  const runOnce = async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
    ids.push(id)
    const before = calls()
    try {
      return JSON.parse(JSON.stringify(await fn())) as T
    } finally {
      assert.ok(calls() - before <= 1, `step ${id} ran ${calls() - before} SQL statements`)
    }
  }
  return {
    ids,
    sleeps,
    step: {
      run: async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
        if (hooks.replay?.(id)) {
          // The first attempt is interrupted (its side effects stay); the engine runs the step again.
          await runOnce(id, fn).catch(() => undefined)
        }
        const out = await runOnce(id, fn)
        hooks.afterRun?.(id)
        return out
      },
      sleep: async (id: string, ms: number) => {
        ids.push(id)
        sleeps.push(ms)
        hooks.onSleep?.(id)
      },
    },
  }
}

describe("stage 1 job workflow: runStage1Job, the function body, with stub step tools", () => {
  it("(4) the service restarts between reserve and submit: the run returns failed epoch_changed, no job", () =>
    scenario(async ({ double, deps, data, row, calls }) => {
      const stub = stubStep(calls, { afterRun: (id) => id === "reserve" && double.restart() })
      const { state, jobId, reason } = await runStage1Job(stub.step, deps, data)
      assert.deepEqual({ state, jobId, reason }, { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.deepEqual(stub.ids, ["reserve", "submit"])
      assert.equal(submits(double).length, 1)
      assert.equal(submits(double)[0].status, 409)
      assert.equal(double.ledger().length, 0)
      assertFailed(await row(), "epoch_changed")
    }))

  it("a normal run: reserve, submit, poll-0, wait-0, poll-1, wait-1, poll-2 → done with one charge", () =>
    scenario(async ({ double, deps, data, row, jobs, calls }) => {
      const stub = stubStep(calls, { onSleep: (id) => id === "wait-1" && double.finish(jobs()[0], { state: "done" }) })
      const out = await runStage1Job(stub.step, deps, data)
      assert.deepEqual(out, { state: "done", jobId: jobs()[0], reason: null })
      assert.deepEqual(stub.ids, ["reserve", "submit", "poll-0", "wait-0", "poll-1", "wait-1", "poll-2"])
      assert.deepEqual(stub.sleeps, [POLL_INTERVAL_MS, POLL_INTERVAL_MS])
      const stored = await row()
      assertDone(stored, jobs()[0])
      assert.equal(stored.polls, 2)
      assert.equal(jobs().length, 1)
    }))

  it("(11) a job still queued after pollsMax polls ends poll_deadline and the run ends", () =>
    scenario(async ({ deps, data, row, jobs, calls }) => {
      const stub = stubStep(calls)
      const out = await runStage1Job(stub.step, deps, data)
      assert.deepEqual(out, { state: "failed", jobId: jobs()[0], reason: "poll_deadline" })
      assert.deepEqual(stub.ids, ["reserve", "submit", "poll-0", "wait-0", "poll-1", "wait-1", "poll-2"])
      assertFailed(await row(), "poll_deadline")
    }))

  it("a terminal row at reserve is returned as stored and nothing is submitted", () =>
    scenario(async ({ double, deps, data, step, calls }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      double.restart()
      await step(() => submitStep(deps, data, epoch))
      const posted = submits(double).length
      const stub = stubStep(calls)
      const { state, jobId, reason } = await runStage1Job(stub.step, deps, data)
      assert.deepEqual({ state, jobId, reason }, { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.deepEqual(stub.ids, ["reserve"])
      assert.equal(submits(double).length, posted)
      assert.equal(double.ledger().length, 0)
    }))

  it("a row that already has a job id at reserve skips submit and polls that job", () =>
    scenario(async ({ double, deps, data, step, row, jobs, calls }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      const stub = stubStep(calls)
      assert.deepEqual(await runStage1Job(stub.step, deps, data), { state: "done", jobId, reason: null })
      assert.deepEqual(stub.ids, ["reserve", "poll-0"])
      assert.equal(submits(double).length, 1)
      assertDone(await row(), jobId!)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(1) the submit step interrupted after the accept and re-run: one ledger job, one commit", () =>
    scenario(async ({ double, deps, data, row, jobs, calls }) => {
      dropFirstAccept(double)
      let replays = 0
      const stub = stubStep(calls, {
        replay: (id) => id === "submit" && replays++ === 0,
        onSleep: (id) => id === "wait-0" && double.finish(jobs()[0], { state: "done" }),
      })
      const out = await runStage1Job(stub.step, deps, data)
      assert.deepEqual(stub.ids, ["reserve", "submit", "submit", "poll-0", "wait-0", "poll-1"])
      assert.equal(jobs().length, 1)
      assert.deepEqual(out, { state: "done", jobId: jobs()[0], reason: null })
      assertDone(await row(), jobs()[0])
    }))
})

describe("stage 1 job workflow: failStep maps errors to reason words", () => {
  const KINDS: [FailureKind, StageJobReason][] = [
    ["timeout", "service_unavailable"],
    ["connection", "service_unavailable"],
    ["server", "service_unavailable"],
    ["rate_limited", "service_unavailable"],
    ["quota", "service_unavailable"],
    ["bad_response", "bad_response"],
    ["not_found", "bad_response"],
    ["client", "bad_response"],
    ["conflict", "bad_response"],
    ["auth", "bad_response"],
  ]

  it("each ExternalCallError kind, an AssertionError and an unknown error", () =>
    scenario(async ({ db, deps, data, step }) => {
      const cases: [unknown, StageJobReason][] = [
        ...KINDS.map(([kind, reason]): [unknown, StageJobReason] => [new ExternalCallError("stage1", kind, `failed: ${kind}`), reason]),
        [new AssertionError("broken invariant"), "internal_error"],
        [new Error("surprise"), "internal_error"],
      ]
      for (const [i, [err, reason]] of cases.entries()) {
        const round = i + 1
        const d = { ...data, round }
        await reserveStep(deps, d)
        assert.deepEqual(await step(() => failStep(deps, d, err)), { state: "failed", jobId: null, reason }, String(err))
        const r = await getStageJob(db, { runId: data.runId, step: STAGE1_CANDIDATES_STEP, round })
        assert.equal(r?.reason, reason, `${String(err)} → ${reason}`)
      }
    }))

  it("a 422 from submit is not retried and fails the row with invalid_request", () =>
    scenario(async ({ deps, data, step, row, jobs }) => {
      const bad = { ...data, request: { ...data.request, top_k: -1 } }
      const { epoch } = await step(() => reserveStep(deps, bad))
      let caught: unknown
      await assert.rejects(
        step(() => submitStep(deps, bad, epoch)).catch((err: unknown) => {
          caught = err
          throw err
        }),
        NonRetriableError
      )
      assert.equal((await step(() => failStep(deps, bad, caught)))?.reason, "invalid_request")
      assertFailed(await row(), "invalid_request")
      assert.equal(jobs().length, 0)
    }))

  it("the service returning another job id than the saved one is internal_error, not retried, and keeps the saved id", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.ignoreKey = true // a broken service hands the second run a new job for the same key
      let caught: unknown
      await assert.rejects(
        step(() => submitStep(deps, data, epoch)).catch((err: unknown) => {
          caught = err
          throw err
        }),
        NonRetriableError
      )
      assert.equal(jobs().length, 2)
      assert.equal((await row()).remoteJobId, jobId)
      assert.equal((await step(() => failStep(deps, data, caught)))?.reason, "internal_error")
      const stored = await row()
      assertFailed(stored, "internal_error")
      assert.equal(stored.remoteJobId, jobId)
    }))

  it("on a terminal row failStep changes nothing; with no row it returns null", () =>
    scenario(async ({ double, deps, data, step, row }) => {
      assert.equal(await step(() => failStep(deps, data, new Error("before reserve"))), null)
      const { epoch } = await step(() => reserveStep(deps, data))
      const { jobId } = await step(() => submitStep(deps, data, epoch))
      double.finish(jobId!, { state: "done" })
      await step(() => pollStep(deps, data, jobId!))
      const committed = await row()
      assert.deepEqual(
        await step(() => failStep(deps, data, new ExternalCallError("stage1", "timeout", "late"))),
        { state: "done", jobId, reason: null }
      )
      assert.deepEqual(await row(), committed)
    }))
})

describe("the service double", () => {
  it("keeps the same key's job in one epoch, refuses a stale epoch, answers unknown after a restart, keeps the ledger", async () => {
    const double = await startStage1Double()
    try {
      const post = (body: unknown) =>
        fetch(`${double.url}/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      const epoch = double.epoch()
      const first = await post({ idempotency_key: "k", epoch, request: FIXTURE.request })
      assert.equal(first.status, 202)
      const a = (await first.json()) as { job_id: string; created: boolean }
      assert.equal(a.created, true)
      const again = (await (await post({ idempotency_key: "k", epoch, request: FIXTURE.request })).json()) as typeof a
      assert.deepEqual(again, { job_id: a.job_id, state: "queued", created: false })
      assert.equal((await post({ idempotency_key: "k", epoch: "stale", request: FIXTURE.request })).status, 409)
      assert.equal((await post({ idempotency_key: "k", epoch, request: { query: "" } })).status, 422)
      double.finish(a.job_id, { state: "done" })
      const done = (await (await fetch(`${double.url}/status/${a.job_id}`)).json()) as { state: string; result: unknown }
      assert.equal(done.state, "done")
      assert.equal(canonicalJson(done.result), RESULT_JSON)
      double.restart()
      const gone = await fetch(`${double.url}/status/${a.job_id}`)
      assert.equal(gone.status, 404)
      assert.deepEqual(await gone.json(), { job_id: a.job_id, state: "unknown" })
      assert.equal((await post({ idempotency_key: "k", epoch, request: FIXTURE.request })).status, 409)
      assert.deepEqual(double.ledger().map((e) => [e.jobId, e.key, e.epoch]), [[a.job_id, "k", epoch]])
    } finally {
      await double.close()
    }
  })
})

/** A status reply as serve.py shapes it (a running candidates job), with `patch` applied. */
function statusView(jobId: string, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    job_id: jobId,
    kind: "candidates",
    state: "running",
    submitted_at: "2026-12-09T00:00:00Z",
    started_at: "2026-12-09T00:00:00Z",
    finished_at: null,
    request: FIXTURE.request,
    result: null,
    error: null,
    ...patch,
  }
}

/** A service that breaks the protocol on purpose: a valid /epoch and /submit, and the replies given here. */
async function malformedService(replies: { submit?: { status: number; body: string }; status?: { status: number; body: string } }) {
  const epoch = "malformed-epoch"
  const state = {
    statusBody: replies.status?.body ?? "",
    statusCode: replies.status?.status ?? 200,
    url: "",
    close: async () => {},
  }
  const server = createServer((req, res) => {
    req.resume()
    req.on("end", () => {
      const send = (status: number, body: string) => res.writeHead(status, { "content-type": "application/json" }).end(body)
      if (req.method === "GET" && req.url === "/epoch") return send(200, JSON.stringify({ epoch }))
      if (req.method === "POST" && req.url === "/submit") {
        return replies.submit
          ? send(replies.submit.status, replies.submit.body)
          : send(202, JSON.stringify({ job_id: "malformed-job", state: "queued", created: true }))
      }
      if (req.method === "GET" && req.url?.startsWith("/status/")) return send(state.statusCode, state.statusBody)
      send(404, JSON.stringify({ detail: "Not Found" }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  state.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  state.close = async () => {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  return state
}
