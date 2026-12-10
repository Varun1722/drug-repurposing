// 008a, 008s: the stage 1 job workflow's step bodies (lib/stage1-job-workflow.ts) against the contract v1 service
// double (tests/_stage1-double.ts), over drizzle's production driver (neon-http) on a real Postgres (PGlite with
// the real migrations). Written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 008-durable-workflow.md, 008a and 008s) and the shared interface by an independent author, without reading the
// workflow, the client or the worker.
//
// An interruption is simulated as the contract says: a step body is re-run from its start, with its side effects
// kept (the double's ledger, any statement that ran). Each scenario compares the double's ledger (jobs per key)
// with the stored row. Every step body costs at most one SQL statement (one neon-http call): `step` checks it.
// Errors that end a run reach failStep the way Inngest hands them to onFailure: through its real serializer.

import assert from "node:assert/strict"
import { randomBytes, randomUUID } from "node:crypto"
import { describe, it } from "node:test"
import type { PGlite } from "@electric-sql/pglite"
import { NonRetriableError, StepError, serializeError } from "inngest"

import { AssertionError } from "../lib/assert"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import { getEpoch, submitStage1Job } from "../lib/candidate-service"
import type { Db } from "../lib/db"
import { ExternalCallError } from "../lib/retry"
import { STAGE1_JOB_MICROUSD } from "../lib/estimates"
import { createRun } from "../lib/runs"
import {
  STAGE1_CANDIDATES_STEP,
  STAGE1_TREATMENT_OVERLAP_STEP,
  SUBMIT_ATTEMPTS_MAX,
  type StageJob,
  type StageJobKey,
  type StageJobReason,
  getStageJob,
} from "../lib/stage-jobs"
import {
  POLLS_MAX,
  POLL_DEADLINE_MS,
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
import { STAGE1_SOURCE_PINS } from "../lib/stage-results"
import { newNeonHttpTestDb } from "./_neon-http"
import { CAND_FIXTURE, WEB_PIN } from "./_stage1-results"
import {
  ARTIFACT_BYTES_MAX,
  RECORDED_RESULTS,
  RUN_JOBS_MAX,
  type Kind,
  type Stage1Double,
  digestOf,
  newKey,
  sha256Hex,
  startStage1Double,
} from "./_stage1-double"

const REQUESTS = {
  candidates: { query: "rheumatoid arthritis", variant: "transformed", top_k: 100, matrix_only: false },
  treatment_overlap: { query: "rheumatoid arthritis", top_k: 10 },
} as const
const STEPS = { candidates: STAGE1_CANDIDATES_STEP, treatment_overlap: STAGE1_TREATMENT_OVERLAP_STEP } as const
const committed = (result: unknown) => {
  const json = canonicalJson(result)
  return { sha: sha256(json), bytes: Buffer.byteLength(json, "utf8") }
}

interface World {
  db: Db
  pglite: PGlite
  double: Stage1Double
  deps: WorkflowDeps
  data: Stage1JobEventData
  key: StageJobKey
  kind: Kind
  /** Run one step body (or a step that throws); it must cost at most one SQL statement. */
  step: <T>(body: () => Promise<T>) => Promise<T>
  calls: () => number
  row: () => Promise<StageJob>
  /** The double's ledger for this key: every remote job ever accepted for it. */
  jobs: () => string[]
}

async function scenario(
  fn: (w: World) => Promise<void>,
  opts: Parameters<typeof startStage1Double>[0] = {},
  pollsMax = 3,
  kind: Kind = "candidates"
): Promise<void> {
  const { db, pglite, counter, close } = await newNeonHttpTestDb()
  const double = await startStage1Double(opts)
  try {
    // 008c: a paid step needs an approved run (the browser approves on the researcher's behalf).
    const runId = await createRun(db, "user_test", "rheumatoid arthritis", undefined, { approve: true })
    const data = { ownerId: "user_test", runId, round: 1, kind, request: structuredClone(REQUESTS[kind]) } as Stage1JobEventData
    const key: StageJobKey = { runId, step: STEPS[kind], round: 1 }
    const deps: WorkflowDeps = {
      db,
      client: { baseUrl: double.url, signer: double.signer },
      limits: { pollsMax, pollDeadlineMs: 120_000 },
      // 008b: the cap never binds here (tests/stage1-job-workflow-008b.test.ts tests it), and the save has its own file.
      inFlightMax: 1_000,
      code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
      policy: CAND_FIXTURE.pins.policy,
      budget: CAND_FIXTURE.pins.budget,
      pins: STAGE1_SOURCE_PINS,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
      stage1PriceMicrousd: STAGE1_JOB_MICROUSD,
    }
    pglites.set(db, pglite)
    await fn({
      db,
      pglite,
      double,
      deps,
      data,
      key,
      kind,
      step: async (body) => {
        const before = counter.calls
        try {
          return await body()
        } finally {
          assert.ok(counter.calls - before <= STEP_STATEMENTS_MAX, `a step body ran ${counter.calls - before} SQL statements`)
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
    pglites.delete(db)
    await double.close()
    await close()
  }
}

/**
 * 008c: a step is no longer one statement (008a's bound): the spend gate adds the reserve, the dispatch and the settlement
 * (submit: reserve, dispatch, record; poll: record, settle), each one statement. Still a small fixed bound, never a loop.
 */
const STEP_STATEMENTS_MAX = 5

const pglites = new Map<Db, PGlite>()

/** pollStep with the row's saved epoch (what the function passes on from reserve), read past the statement counter. */
async function poll(deps: WorkflowDeps, data: Stage1JobEventData, jobId: string) {
  const { rows } = await pglites.get(deps.db)!.query<{ epoch: string }>(
    "select service_epoch as epoch from stage_jobs where run_id = $1 and step = $2 and round = $3",
    [data.runId.toLowerCase(), STEPS[data.kind], data.round]
  )
  assert.equal(rows.length, 1, "poll needs a reserved row")
  return pollStep(deps, data, jobId, rows[0].epoch)
}

const withClient = (deps: WorkflowDeps, patch: Partial<WorkflowDeps["client"]>): WorkflowDeps => ({ ...deps, client: { ...deps.client, ...patch } })

/** Drop the reply to the first accepted submit: the double accepted, the step never saw the job id. */
function dropFirstAccept(double: Stage1Double): void {
  let dropped = false
  double.onAccept = () => {
    if (dropped) return
    dropped = true
    return "drop"
  }
}

const submits = (double: Stage1Double) => double.calls().filter((c) => c.method === "POST" && c.path === "/v1/jobs")

function assertDone(r: StageJob, jobId: string, result: unknown = RECORDED_RESULTS.candidates): void {
  const { sha, bytes } = committed(result)
  assert.equal(r.state, "done")
  assert.equal(r.reason, null)
  assert.equal(r.remoteJobId, jobId)
  assert.equal(r.resultSha256, sha)
  assert.equal(r.resultBytes, bytes)
  assert.equal(r.chargeUnits, 1)
}

function assertFailed(r: StageJob, reason: StageJobReason): void {
  assert.equal(r.state, "failed")
  assert.equal(r.reason, reason)
  assert.equal(r.resultSha256, null)
  assert.equal(r.resultBytes, null)
  assert.equal(r.chargeUnits, 0)
}

/** The error as Inngest hands it to onFailure: serialized, parsed back, wrapped in a StepError. */
const viaInngest = (err: unknown) => new StepError("step", JSON.parse(JSON.stringify(serializeError(err))))

/**
 * A step body's error leaves with its reason word as the message prefix (all Inngest keeps of it); retryable
 * (not a NonRetriableError) exactly for service_unavailable.
 */
const failsAs = (reason: StageJobReason) => (err: unknown) => {
  assert.ok(err instanceof Error, `an Error, got ${String(err)}`)
  assert.ok(err.message.startsWith(`${reason}: `), `message starts with "${reason}: ", got ${err.message}`)
  if (reason === "service_unavailable") assert.ok(!(err instanceof NonRetriableError), "retryable: not a NonRetriableError")
  else assert.ok(err instanceof NonRetriableError, `not retried: NonRetriableError, got ${err.name}`)
  return true
}

/**
 * The step ends the row with `reason`: either it returns that failed outcome itself (one statement), or it throws
 * a non-retryable `<reason>: ` error that failStep, given what Inngest's onFailure receives, stores.
 */
async function endsFailed(w: World, data: Stage1JobEventData, body: () => Promise<{ state: string; reason: string | null }>, reason: StageJobReason): Promise<void> {
  let out: { state: string; reason: string | null } | null
  try {
    out = await w.step(body)
  } catch (err) {
    failsAs(reason)(err)
    out = await w.step(() => failStep(w.deps, data, viaInngest(err)))
  }
  assert.equal(out?.state, "failed")
  assert.equal(out?.reason, reason)
}

async function thrown(body: () => Promise<unknown>): Promise<unknown> {
  try {
    await body()
  } catch (err) {
    return err
  }
  return assert.fail("the step body did not throw")
}

/** A reserved row and a submitted job, returning the job id. */
async function submitted(w: World, data = w.data): Promise<string> {
  const { epoch } = await w.step(() => reserveStep(w.deps, data))
  const s = await w.step(() => submitStep(w.deps, data, epoch))
  assert.equal(s.state, "submitted")
  return s.jobId!
}

describe("stage 1 job workflow: the happy path, both kinds (16)", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: reserve, submit, poll queued, poll done: one job under the wire key, one commit, one charge`, () =>
      scenario(
        async ({ double, deps, data, key, step, row, jobs }) => {
          const r = await step(() => reserveStep(deps, data))
          assert.deepEqual(r, { state: "reserved", jobId: null, reason: null, epoch: double.epoch() })
          const reserved = await row()
          assert.equal(reserved.requestSha256, digestOf(kind, REQUESTS[kind]), "reserve stores the client's digest")
          const s = await step(() => submitStep(deps, data, r.epoch))
          assert.equal(idempotencyKey(key), `${key.runId}:${STEPS[kind]}:1`)
          assert.deepEqual(jobs(), [s.jobId])
          assert.deepEqual(s, { state: "submitted", jobId: jobs()[0], reason: null })
          assert.equal(double.ledger()[0].requestSha256, reserved.requestSha256, "the worker's own digest equals the row's")
          assert.equal(double.ledger()[0].kind, kind)
          assert.deepEqual(await step(() => poll(deps, data, s.jobId!)), { state: "submitted", jobId: s.jobId, reason: null })
          double.finish(s.jobId!, { state: "done" })
          assert.deepEqual(await step(() => poll(deps, data, s.jobId!)), { state: "done", jobId: s.jobId, reason: null })
          const stored = await row()
          assertDone(stored, s.jobId!, RECORDED_RESULTS[kind])
          assert.equal(stored.serviceEpoch, r.epoch)
          assert.equal(stored.submitAttempts, 1)
          assert.equal(stored.polls, 1)
          assert.equal(double.calls().filter((c) => c.path.startsWith("/v1/artifacts/")).length, 1, "the artifact read once")
        },
        {},
        3,
        kind
      ))
  }
})

describe("stage 1 job workflow: 008a failure cases on contract v1", () => {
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
      assert.deepEqual(jobs(), [s.jobId], "the replay got the same job back (200, created false)")
      assert.equal(submits(double).at(-1)?.status, 200)
      double.finish(s.jobId!, { state: "done" })
      await step(() => poll(deps, data, s.jobId!))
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
    scenario(async ({ deps, data, step, row, jobs, double }) => {
      const { epoch } = await step(() => reserveStep(deps, data))
      const gone = await startStage1Double({ keyring: double.keyring })
      const deadUrl = gone.url
      await gone.close()
      await assert.rejects(step(() => submitStep(withClient(deps, { baseUrl: deadUrl }), data, epoch)), failsAs("service_unavailable"))
      assert.equal(jobs().length, 0)
      assert.equal((await row()).state, "reserved")
      const s = await step(() => submitStep(deps, data, epoch))
      assert.deepEqual(jobs(), [s.jobId])
      double.finish(s.jobId!, { state: "done" })
      await step(() => poll(deps, data, s.jobId!))
      const stored = await row()
      assertDone(stored, s.jobId!)
      assert.equal(stored.submitAttempts, 2, "008s counts the unavailable attempt too")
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
    }))

  it("(4) restart between reserve and submit: epoch_changed, no job (a re-run reserve keeps the first epoch)", () =>
    scenario(async ({ double, deps, data, step, row, jobs }) => {
      const first = await step(() => reserveStep(deps, data))
      double.restart()
      const again = await step(() => reserveStep(deps, data))
      assert.equal(again.epoch, first.epoch, "reserve returns the row's epoch, not the service's new one")
      assert.notEqual(double.epoch(), first.epoch)
      assert.deepEqual(await step(() => submitStep(deps, data, again.epoch)), { state: "failed", jobId: null, reason: "epoch_changed" })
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
    scenario(async (w) => {
      const { pglite, double, deps, data, step, row, jobs } = w
      const jobId = await submitted(w)
      double.finish(jobId, { state: "done" })
      const { serviceEpoch } = await w.row()
      const query = pglite.query.bind(pglite)
      const reads = () => double.calls().filter((c) => c.path === `/v1/jobs/${jobId}`).length
      const artifactRead = () => double.calls().some((c) => c.path.startsWith("/v1/artifacts/"))
      // 008c: the poll's first statement reads the run's cancel; the process dies at the first statement AFTER the worker was read
      // (the status and the artifact), which is the commit write.
      pglite.query = (async (...args: Parameters<typeof query>) => {
        if (!artifactRead()) return query(...args)
        pglite.query = query
        throw new Error("interrupted before the write")
      }) as typeof pglite.query
      await assert.rejects(step(() => pollStep(deps, data, jobId, serviceEpoch)))
      assert.equal(reads(), 1, "the status was read")
      assert.equal((await row()).state, "submitted", "the write did not happen")
      assert.equal((await step(() => poll(deps, data, jobId))).state, "done")
      assertDone(await row(), jobId)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(7) export interrupted after the commit statement: the replay commits and charges nothing more", () =>
    scenario(async (w) => {
      const { double, deps, data, step, row, jobs } = w
      const jobId = await submitted(w)
      double.finish(jobId, { state: "done" })
      await step(() => poll(deps, data, jobId))
      const stored = await row()
      assert.deepEqual(await step(() => poll(deps, data, jobId)), { state: "done", jobId, reason: null })
      assert.deepEqual(await row(), stored)
      double.evict(jobId) // a replay after the service forgot the job still leaves the commit alone
      assert.equal((await step(() => poll(deps, data, jobId))).state, "done")
      assert.deepEqual(await row(), stored)
      assertDone(stored, jobId)
      assert.deepEqual(jobs(), [jobId])
    }))

  it("(8) retrieval interrupted and the service restarted while the job ran: job_forgotten, no resubmit", () =>
    scenario(async (w) => {
      const { double, deps, data, step, row, jobs } = w
      const jobId = await submitted(w)
      await step(() => poll(deps, data, jobId))
      double.restart()
      assert.deepEqual(await step(() => poll(deps, data, jobId)), { state: "failed", jobId, reason: "job_forgotten" })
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
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done" })
      w.double.evict(jobId)
      assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).reason, "job_forgotten")
      assertFailed(await w.row(), "job_forgotten")
    }))

  it("(9) past MAX_KEPT the oldest finished job is forgotten on the next submit: job_forgotten", () =>
    scenario(
      async (w) => {
        const { double, deps, data, step, row } = w
        const jobId = await submitted(w)
        double.finish(jobId, { state: "done" })
        const later = await submitted(w, { ...data, round: 2 })
        double.finish(later, { state: "done" })
        await submitted(w, { ...data, round: 3 }) // the next submit forgets the oldest finished job
        assert.equal((await step(() => poll(deps, data, jobId))).reason, "job_forgotten")
        assertFailed(await row(), "job_forgotten")
        assert.equal((await poll(deps, { ...data, round: 2 }, later)).state, "done")
      },
      { maxKept: 1 }
    ))

  it("a running job counts a poll and stays submitted", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.start(jobId)
      assert.deepEqual(await w.step(() => poll(w.deps, w.data, jobId)), { state: "submitted", jobId, reason: null })
      const stored = await w.row()
      assert.equal(stored.polls, 1)
      assert.equal(stored.finishedAt, null)
      assert.equal(stored.chargeUnits, 0)
    }))

  it("(10)/(18) the job failed: job_failed, and the row keeps only {code, exception}", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      const error = { code: "runner_error", exception: "BinderException" }
      w.double.finish(jobId, { state: "failed", error })
      assert.deepEqual(await w.step(() => poll(w.deps, w.data, jobId)), { state: "failed", jobId, reason: "job_failed" })
      const stored = await w.row()
      assertFailed(stored, "job_failed")
      assert.deepEqual(stored.remoteError, error)
    }))

  it("(9) a result over ARTIFACT_BYTES_MAX fails on the worker: job_failed with artifact_too_large, nothing committed", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done", result: { x: "a".repeat(ARTIFACT_BYTES_MAX) } })
      assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).reason, "job_failed")
      const stored = await w.row()
      assertFailed(stored, "job_failed")
      assert.deepEqual(stored.remoteError, { code: "artifact_too_large", exception: "ArtifactTooLarge" })
    }))

  it("(11) still running at POLLS_MAX polls: poll_deadline", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).state, "submitted")
      assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).state, "submitted")
      assert.deepEqual(await w.step(() => poll(w.deps, w.data, jobId)), { state: "failed", jobId, reason: "poll_deadline" })
      const stored = await w.row()
      assertFailed(stored, "poll_deadline")
      assert.equal(stored.polls, 3)
    }))

  it("(11) still running at POLL_DEADLINE since submitted_at (database clock): poll_deadline", () =>
    scenario(
      async (w) => {
        const jobId = await submitted(w)
        await w.pglite.exec(`update stage_jobs set submitted_at = now() - interval '121 seconds'`)
        assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).reason, "poll_deadline")
        assertFailed(await w.row(), "poll_deadline")
      },
      {},
      60
    ))

  it("(12) queue full: every retry refused (503 queue_full), then service_unavailable with no job", () =>
    scenario(async (w) => {
      const { double, deps, data, step, row, jobs } = w
      const { epoch } = await step(() => reserveStep(deps, data))
      double.queueFull = true
      let last: unknown
      for (let attempt = 0; attempt <= STEP_RETRIES; attempt++) {
        last = await thrown(() => step(() => submitStep(deps, data, epoch)))
        failsAs("service_unavailable")(last)
      }
      const reserved = await row()
      assert.equal(reserved.state, "reserved")
      assert.equal(reserved.submitAttempts, STEP_RETRIES + 1, "each refused submit counted")
      assert.deepEqual(await step(() => failStep(deps, data, viaInngest(last))), { state: "failed", jobId: null, reason: "service_unavailable" })
      assertFailed(await row(), "service_unavailable")
      assert.equal(jobs().length, 0)
      assert.equal(double.ledger().length, 0)
    }))

  it("(12) MAX_QUEUED jobs already queued: the submit is refused, no job for this key", () =>
    scenario(
      async (w) => {
        await submitted(w, { ...w.data, round: 2 })
        const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
        await assert.rejects(w.step(() => submitStep(w.deps, w.data, epoch)), failsAs("service_unavailable"))
        assert.equal(w.jobs().length, 0)
      },
      { maxQueued: 1 }
    ))

  it("(13) two runs of the same key at once: one job, one commit", () =>
    scenario(async ({ double, deps, data, row, jobs, calls, step }) => {
      const both = async <T>(x: () => Promise<T>, y: () => Promise<T>): Promise<T[]> => {
        const before = calls()
        const out = await Promise.all([x(), y()])
        assert.ok(calls() - before <= 2 * STEP_STATEMENTS_MAX, `two step bodies ran ${calls() - before} SQL statements`)
        return out
      }
      const [a, b] = await both(() => reserveStep(deps, data), () => reserveStep(deps, data))
      assert.equal(a.epoch, b.epoch)
      const [sa, sb] = await both(() => submitStep(deps, data, a.epoch), () => submitStep(deps, data, b.epoch))
      assert.equal(jobs().length, 1)
      assert.equal(sa.jobId, jobs()[0])
      assert.equal(sb.jobId, jobs()[0])
      double.finish(jobs()[0], { state: "done" })
      const [pa, pb] = await both(() => poll(deps, data, sa.jobId!), () => poll(deps, data, sb.jobId!))
      assert.equal(pa.state, "done")
      assert.equal(pb.state, "done")
      assert.deepEqual(await step(() => reserveStep(deps, data)), { state: "done", jobId: jobs()[0], reason: null, epoch: a.epoch })
      assertDone(await row(), jobs()[0])
      assert.equal(submits(double).length, 2)
    }))

  it("(13) a second run that reserves after the first submitted goes straight to that job", () =>
    scenario(async (w) => {
      const first = await w.step(() => reserveStep(w.deps, w.data))
      const { jobId } = await w.step(() => submitStep(w.deps, w.data, first.epoch))
      assert.deepEqual(await w.step(() => reserveStep(w.deps, w.data)), { state: "submitted", jobId, reason: null, epoch: first.epoch })
      assert.deepEqual(w.jobs(), [jobId])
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
      assert.equal(stored.remoteJobId, jobId)
    }))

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
      assert.equal(sb.jobId, sa.jobId)
      double.finish(sa.jobId!, { state: "done" })
      assert.equal((await step(() => poll(deps, upper, sa.jobId!))).state, "done")
      assert.equal((await step(() => poll(deps, lower, sb.jobId!))).state, "done")
      const { rows } = await pglite.query<{ n: number }>("select count(*)::int as n from stage_jobs")
      assert.equal(rows[0].n, 1)
      assertDone(await row(), sa.jobId!)
    }))

  it("(14) a replayed commit with a different hash: assert, no overwrite", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done" })
      await w.step(() => poll(w.deps, w.data, jobId))
      const stored = await w.row()
      // The service now serves other bytes for the same job, consistent with its own view: a broken service.
      w.double.rewrite(jobId, { ...(RECORDED_RESULTS.candidates as object), extra: 1 })
      const err = await thrown(() => w.step(() => poll(w.deps, w.data, jobId)))
      assert.ok(err instanceof AssertionError || err instanceof NonRetriableError, `assert, got ${String(err)}`)
      assert.deepEqual(await w.row(), stored)
    }))

  it("(15) a malformed submit reply (no job_id, an unknown state): bad_response, nothing written", () =>
    scenario(async (w) => {
      for (const [round, patch] of [
        [1, (v: Record<string, unknown>) => ({ ...v, job_id: undefined })],
        [2, (v: Record<string, unknown>) => ({ ...v, state: "paused" })],
      ] as const) {
        const data = { ...w.data, round }
        const { epoch } = await w.step(() => reserveStep(w.deps, data))
        w.double.onView = patch as never
        const err = await thrown(() => w.step(() => submitStep(w.deps, data, epoch)))
        w.double.onView = null
        failsAs("bad_response")(err)
        const k = { ...w.key, round }
        assert.equal((await getStageJob(w.db, k))?.state, "reserved", "nothing written")
        await w.step(() => failStep(w.deps, data, viaInngest(err)))
        assertFailed((await getStageJob(w.db, k))!, "bad_response")
      }
    }))

  it("(16) every step body costs a small fixed number of statements (008a: one; 008c adds the gate's), replays included", () =>
    scenario(async ({ double, deps, data, jobs, calls }) => {
      const exactlyOne = async <T>(what: string, body: () => Promise<T>): Promise<T> => {
        const before = calls()
        const out = await body()
        const used = calls() - before
        assert.ok(used >= 1 && used <= STEP_STATEMENTS_MAX, `${what} ran ${used} statements`)
        return out
      }
      const r = await exactlyOne("reserve", () => reserveStep(deps, data))
      await exactlyOne("reserve replay", () => reserveStep(deps, data))
      const s = await exactlyOne("submit", () => submitStep(deps, data, r.epoch))
      await exactlyOne("submit replay", () => submitStep(deps, data, r.epoch))
      await exactlyOne("poll queued", () => poll(deps, data, s.jobId!))
      double.finish(s.jobId!, { state: "done" })
      await exactlyOne("poll done (status, artifact, one commit)", () => poll(deps, data, s.jobId!))
      await exactlyOne("poll done replay", () => poll(deps, data, s.jobId!))
      // 008b: on a done row without a result failStep also records the not_saved result (the job row and its commit stay).
      const before = calls()
      await failStep(deps, data, new Error("late"))
      assert.ok(calls() - before <= 3, "failStep on a terminal row: the job write finds nothing to change, the settlement (008c), then at most the not_saved result")
      assert.deepEqual(jobs(), [s.jobId])
    }))

  it("result_bytes counts UTF-8 bytes of the canonical result, not characters", () =>
    scenario(async (w) => {
      const result = structuredClone(RECORDED_RESULTS.candidates) as { candidates: { drug_name: string }[] }
      result.candidates[0].drug_name = "L\u00e9flunomide \u2013 \u65e5\u672c\u8a9e \u2713"
      const json = canonicalJson(result)
      assert.notEqual(Buffer.byteLength(json, "utf8"), json.length)
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done", result })
      assert.equal((await w.step(() => poll(w.deps, w.data, jobId))).state, "done")
      assertDone(await w.row(), jobId, result)
    }))
})

describe("stage 1 job workflow: 008s failure cases", () => {
  it("(7) a second run of the key with another request: key_conflict at reserve, row failed, no second job, nothing committed", () =>
    scenario(async (w) => {
      const { double, deps, data, row, jobs } = w
      const jobId = await submitted(w)
      const other = { ...data, request: { ...data.request, top_k: 5 } } as Stage1JobEventData
      await endsFailed(w, other, () => reserveStep(deps, other), "key_conflict")
      const stored = await row()
      assertFailed(stored, "key_conflict")
      assert.equal(stored.requestSha256, digestOf("candidates", REQUESTS.candidates), "the first digest stays")
      assert.deepEqual(jobs(), [jobId], "no job for the other request")
      double.finish(jobId, { state: "done" })
      const late = await w.step(() => poll(deps, data, jobId))
      assert.equal(late.state, "failed", "the first run's later poll finds the row terminal")
      assertFailed(await row(), "key_conflict")
    }))

  it("(7) key_conflict at reserve before any submit: no job at all", () =>
    scenario(async (w) => {
      await w.step(() => reserveStep(w.deps, w.data))
      const other = { ...w.data, request: { ...w.data.request, query: "lupus" } } as Stage1JobEventData
      await endsFailed(w, other, () => reserveStep(w.deps, other), "key_conflict")
      assertFailed(await w.row(), "key_conflict")
      assert.equal(w.double.ledger().length, 0)
      assert.equal(submits(w.double).length, 0)
    }))

  const IDENTITY: [string, (v: Record<string, unknown>) => Record<string, unknown>][] = [
    ["job_id", (v) => ({ ...v, job_id: "f".repeat(32) })],
    ["run_id", (v) => ({ ...v, run_id: randomUUID() })],
    ["idempotency_key", (v) => ({ ...v, idempotency_key: `${v.run_id}:stage1_candidates:2` })],
    ["epoch", (v) => ({ ...v, epoch: "another-epoch" })],
    ["kind", (v) => ({ ...v, kind: "treatment_overlap" })],
    ["request_sha256", (v) => ({ ...v, request_sha256: "0".repeat(64) })],
  ]

  for (const [field, patch] of IDENTITY.filter(([f]) => f !== "job_id")) {
    it(`(11) a submit reply whose ${field} differs from the row: bad_response, nothing written`, () =>
      scenario(async (w) => {
        const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
        w.double.onView = patch as never
        const err = await thrown(() => w.step(() => submitStep(w.deps, w.data, epoch)))
        w.double.onView = null
        failsAs("bad_response")(err)
        const unchanged = await w.row()
        assert.equal(unchanged.state, "reserved")
        assert.equal(unchanged.remoteJobId, null)
        await w.step(() => failStep(w.deps, w.data, viaInngest(err)))
        assertFailed(await w.row(), "bad_response")
      }))
  }

  for (const [field, patch] of IDENTITY) {
    it(`(11) a done status reply whose ${field} differs from the row: bad_response, nothing committed`, () =>
      scenario(async (w) => {
        const jobId = await submitted(w)
        w.double.finish(jobId, { state: "done" })
        w.double.onView = patch as never
        const err = await thrown(() => w.step(() => poll(w.deps, w.data, jobId)))
        w.double.onView = null
        failsAs("bad_response")(err)
        const unchanged = await w.row()
        assert.equal(unchanged.state, "submitted")
        assert.equal(unchanged.polls, 0)
        assert.equal(unchanged.chargeUnits, 0)
        assert.equal(unchanged.resultSha256, null)
      }))
  }

  it("a 404 unknown naming another job id: bad_response, nothing written", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.intercept = (req, res) => {
        if (!req.url?.startsWith("/v1/jobs/")) return false
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ job_id: "f".repeat(32), state: "unknown" }))
        return true
      }
      await assert.rejects(w.step(() => poll(w.deps, w.data, jobId)), failsAs("bad_response"))
      assert.equal((await w.row()).state, "submitted")
    }))

  it("the service returning another job id than the saved one: AssertionError → internal_error, not retried, the saved id kept", () =>
    scenario(async (w) => {
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      const { jobId } = await w.step(() => submitStep(w.deps, w.data, epoch))
      w.double.ignoreKey = true // a broken service hands the second run a new job for the same key
      const err = await thrown(() => w.step(() => submitStep(w.deps, w.data, epoch)))
      assert.ok(err instanceof NonRetriableError, `not retried, got ${String(err)}`)
      assert.equal(w.jobs().length, 2)
      assert.equal((await w.row()).remoteJobId, jobId)
      assert.deepEqual(await w.step(() => failStep(w.deps, w.data, viaInngest(err))), { state: "failed", jobId, reason: "internal_error" })
      const stored = await w.row()
      assertFailed(stored, "internal_error")
      assert.equal(stored.remoteJobId, jobId)
    }))

  it("(9)/(11) a done view whose artifact is gone (404 unknown_artifact): job_forgotten, no commit", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done" })
      w.double.intercept = (req, res) => {
        if (!req.url?.startsWith("/v1/artifacts/")) return false
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "unknown_artifact" }))
        return true
      }
      assert.deepEqual(await w.step(() => poll(w.deps, w.data, jobId)), { state: "failed", jobId, reason: "job_forgotten" })
      const stored = await w.row()
      assertFailed(stored, "job_forgotten")
      assert.equal(stored.remoteJobId, jobId)
    }))

  const TAMPER: [string, (w: World) => void][] = [
    ["one artifact byte changed, header kept", (w) => (w.double.onArtifact = (a) => ({ ...a, bytes: Buffer.concat([a.bytes.subarray(0, -1), Buffer.from(" ")]) }))],
    [
      "bytes and header changed together, the view's sha256 kept",
      (w) =>
        (w.double.onArtifact = (a) => {
          const bytes = Buffer.concat([a.bytes.subarray(0, -1), Buffer.from(" ")])
          return { bytes, sha256: sha256Hex(bytes) }
        }),
    ],
    ["a wrong header", (w) => (w.double.onArtifact = (a) => ({ ...a, sha256: "0".repeat(64) }))],
    ["a view with another byte count", (w) => (w.double.onView = (v) => ({ ...v, artifact: v.artifact && { ...v.artifact, bytes: v.artifact.bytes + 1 } }))],
    ["a view with another sha256", (w) => (w.double.onView = (v) => ({ ...v, artifact: v.artifact && { ...v.artifact, sha256: "0".repeat(64) } }))],
    ["a view with result_version 2", (w) => (w.double.onView = (v) => ({ ...v, artifact: v.artifact && { ...v.artifact, result_version: 2 } }))],
  ]
  for (const [what, tamper] of TAMPER) {
    it(`(12) ${what}: artifact_mismatch, no commit, no charge`, () =>
      scenario(async (w) => {
        const jobId = await submitted(w)
        w.double.finish(jobId, { state: "done" })
        tamper(w)
        await endsFailed(w, w.data, () => poll(w.deps, w.data, jobId), "artifact_mismatch")
        const stored = await w.row()
        assertFailed(stored, "artifact_mismatch")
        assert.equal(stored.remoteJobId, jobId)
        assert.deepEqual(w.jobs(), [jobId])
      }))
  }

  it("(12) an overlap result whose own schema_version is not 1: artifact_mismatch, no commit", () =>
    scenario(
      async (w) => {
        const jobId = await submitted(w)
        w.double.finish(jobId, { state: "done", result: { ...(RECORDED_RESULTS.treatment_overlap as object), schema_version: 2 } })
        await endsFailed(w, w.data, () => poll(w.deps, w.data, jobId), "artifact_mismatch")
        assertFailed(await w.row(), "artifact_mismatch")
      },
      {},
      3,
      "treatment_overlap"
    ))

  it("an overlap result failing 007d's parser on anything but schema_version: bad_response, nothing committed", () =>
    scenario(
      async (w) => {
        const jobId = await submitted(w)
        const result = structuredClone(RECORDED_RESULTS.treatment_overlap) as { rows: { score: number }[] }
        result.rows[0].score += 1e-6
        w.double.finish(jobId, { state: "done", result })
        const err = await thrown(() => w.step(() => poll(w.deps, w.data, jobId)))
        failsAs("bad_response")(err)
        const unchanged = await w.row()
        assert.equal(unchanged.state, "submitted")
        assert.equal(unchanged.chargeUnits, 0)
        assert.equal(unchanged.resultSha256, null)
      },
      {},
      3,
      "treatment_overlap"
    ))

  it("SUBMIT_ATTEMPTS_MAX unavailable submits fail a reserved row limit_exceeded, with no job", () =>
    scenario(async (w) => {
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      w.double.queueFull = true
      for (let attempt = 1; attempt < SUBMIT_ATTEMPTS_MAX; attempt++) {
        failsAs("service_unavailable")(await thrown(() => w.step(() => submitStep(w.deps, w.data, epoch))))
        assert.equal((await w.row()).submitAttempts, attempt)
      }
      await endsFailed(w, w.data, () => submitStep(w.deps, w.data, epoch), "limit_exceeded")
      const stored = await w.row()
      assertFailed(stored, "limit_exceeded")
      assert.equal(stored.submitAttempts, SUBMIT_ATTEMPTS_MAX)
      assert.equal(stored.remoteJobId, null)
      assert.equal(w.double.ledger().length, 0)
      const later = await w.step(() => reserveStep(w.deps, w.data))
      assert.deepEqual([later.state, later.reason], ["failed", "limit_exceeded"])
    }))

  it("(10) the run's RUN_JOBS_MAX-th + 1 key: limit_exceeded, not retried", () =>
    scenario(async (w) => {
      for (let round = 2; round <= RUN_JOBS_MAX + 1; round++) await submitted(w, { ...w.data, round })
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      await endsFailed(w, w.data, () => submitStep(w.deps, w.data, epoch), "limit_exceeded")
      assertFailed(await w.row(), "limit_exceeded")
      assert.equal(w.jobs().length, 0)
    }))

  it("(2) a key the worker does not hold: unauthorized at submit, not retried", () =>
    scenario(async (w) => {
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      const stranger = withClient(w.deps, { signer: newKey(w.double.signer.kid, w.double.signer.caller) })
      await endsFailed(w, w.data, () => submitStep(stranger, w.data, epoch), "unauthorized")
      assertFailed(await w.row(), "unauthorized")
      assert.equal(w.double.ledger().length, 0)
    }))

  it("(6) the worker refusing the version: unsupported_version, not retried", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.intercept = (req, res) => {
        req.resume()
        res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "unsupported_version", supported: [2] }))
        return true
      }
      await endsFailed(w, w.data, () => poll(w.deps, w.data, jobId), "unsupported_version")
      assertFailed(await w.row(), "unsupported_version")
    }))

  it("(13) no token, secret or service address in any error that leaves a step, through Inngest's serializer", () =>
    scenario(async (w) => {
      const gone = await startStage1Double({ keyring: w.double.keyring })
      const deadUrl = gone.url
      await gone.close()
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      const errors = [
        await thrown(() => w.step(() => submitStep(withClient(w.deps, { baseUrl: deadUrl }), w.data, epoch))),
        await thrown(() => w.step(() => submitStep(withClient(w.deps, { signer: newKey() }), w.data, epoch))),
      ]
      w.double.intercept = (req, res) => {
        req.resume()
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "artifact_corrupt" }))
        return true
      }
      errors.push(await thrown(() => w.step(() => submitStep(w.deps, w.data, epoch))))
      const tokens = w.double.calls().flatMap((c) => (c.authorization ? [c.authorization.replace(/^Bearer /, "")] : []))
      assert.ok(tokens.length > 0)
      for (const err of errors) {
        const wire = JSON.stringify(serializeError(err))
        for (const secret of [
          new URL(deadUrl).host,
          new URL(w.double.url).host,
          w.double.signer.secret.toString("base64url"),
          w.double.signer.secret.toString("hex"),
          ...tokens,
          ...tokens.map((t) => t.split(".")[1]),
        ]) {
          assert.ok(!wire.includes(secret), `leaked ${secret.slice(0, 12)}…: ${wire}`)
        }
      }
      assert.ok(JSON.stringify(serializeError(errors[0])).includes("<stage1>"), "the service is named <stage1>")
    }))
})

describe("stage 1 job workflow: failStep on the error Inngest hands onFailure (serialized, wrapped in StepError)", () => {
  it("each failure keeps its reason word through the serializer", () =>
    scenario(async (w) => {
      const { db, double, deps, data } = w
      const at = (round: number, request: object = data.request) => ({ ...data, round, request }) as Stage1JobEventData
      const reserved = async (d: Stage1JobEventData) => (await reserveStep(deps, d)).epoch
      const gone = await startStage1Double({ keyring: double.keyring })
      const deadUrl = gone.url
      await gone.close()
      const cases: [string, Stage1JobEventData, () => Promise<unknown>, StageJobReason][] = [
        ["503 queue full", at(1), async () => {
          const epoch = await reserved(at(1))
          double.queueFull = true
          const err = await thrown(() => submitStep(deps, at(1), epoch))
          double.queueFull = false
          return err
        }, "service_unavailable"],
        ["dead port", at(2), async () => thrown(async () => submitStep(withClient(deps, { baseUrl: deadUrl }), at(2), await reserved(at(2)))), "service_unavailable"],
        ["422 invalid request", at(3, { ...data.request, top_k: -1 }), async () => {
          const d = at(3, { ...data.request, top_k: -1 })
          return thrown(async () => submitStep(deps, d, await reserved(d)))
        }, "invalid_request"],
        ["a view of the other kind", at(4), async () => {
          const epoch = await reserved(at(4))
          double.onView = (v) => ({ ...v, kind: "treatment_overlap" })
          const err = await thrown(() => submitStep(deps, at(4), epoch))
          double.onView = null
          return err
        }, "bad_response"],
        ["401 from an unknown key", at(5), async () => thrown(async () => submitStep(withClient(deps, { signer: newKey("nobody") }), at(5), await reserved(at(5)))), "unauthorized"],
        ["409 key_conflict from the worker", at(6), async () => {
          const epoch = await reserved(at(6))
          // Another caller bug got there first: the same key with another request.
          await submitStage1Job(deps.client, {
            runId: data.runId,
            kind: "candidates",
            idempotencyKey: `${data.runId}:stage1_candidates:6`,
            epoch: await getEpoch(deps.client, data.runId),
            request: { ...REQUESTS.candidates, top_k: 7 },
          })
          return thrown(() => submitStep(deps, at(6), epoch))
        }, "key_conflict"],
        ["key_conflict at reserve", at(7, { ...data.request, top_k: 8 }), async () => {
          await reserved(at(7))
          return thrown(() => reserveStep(deps, at(7, { ...data.request, top_k: 8 })))
        }, "key_conflict"],
        ["400 unsupported_version", at(8), async () => {
          const epoch = await reserved(at(8))
          double.intercept = (req, res) => {
            req.resume()
            res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "unsupported_version", supported: [1] }))
            return true
          }
          const err = await thrown(() => submitStep(deps, at(8), epoch))
          double.intercept = null
          return err
        }, "unsupported_version"],
        ["413 request_too_large", at(9), async () => {
          const epoch = await reserved(at(9))
          double.intercept = (req, res) => {
            req.resume()
            res.writeHead(413, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "request_too_large" }))
            return true
          }
          const err = await thrown(() => submitStep(deps, at(9), epoch))
          double.intercept = null
          return err
        }, "limit_exceeded"],
        ["an artifact with other bytes", at(10), async () => {
          const d = at(10)
          const { jobId } = await submitStep(deps, d, await reserved(d))
          double.finish(jobId!, { state: "done" })
          double.onArtifact = (a) => ({ ...a, bytes: Buffer.from(randomBytes(a.bytes.length)) })
          try {
            return await thrown(() => poll(deps, d, jobId!))
          } catch {
            return new Error("artifact_mismatch: the poll step failed the row itself") // the other allowed form
          } finally {
            double.onArtifact = null
          }
        }, "artifact_mismatch"],
      ]
      for (const [what, d, cause, reason] of cases) {
        const err = await cause()
        const out = await w.step(() => failStep(deps, d, viaInngest(err)))
        assert.equal(out?.state, "failed", what)
        assert.equal(out?.reason, reason, what)
        const stored = await getStageJob(db, { runId: data.runId, step: STAGE1_CANDIDATES_STEP, round: d.round })
        assert.equal(stored?.reason, reason, what)
        assert.equal(stored?.chargeUnits, 0, what)
      }
    }))

  it("a reason prefix maps to itself; an AssertionError, an unknown prefix and a bare error are internal_error", () =>
    scenario(async ({ db, deps, data, step }) => {
      const cases: [unknown, StageJobReason][] = [
        [new ExternalCallError("stage1", "server", "service_unavailable: <stage1> HTTP 503"), "service_unavailable"],
        [new ExternalCallError("stage1", "client", "limit_exceeded: <stage1> HTTP 429"), "limit_exceeded"],
        [new NonRetriableError("artifact_mismatch: sha256 differs"), "artifact_mismatch"],
        [new NonRetriableError("key_conflict: another request"), "key_conflict"],
        [new AssertionError("broken invariant"), "internal_error"],
        [new Error("oops: surprise"), "internal_error"],
        [new Error("surprise"), "internal_error"],
      ]
      for (const [i, [err, reason]] of cases.entries()) {
        const d = { ...data, round: i + 1 }
        await reserveStep(deps, d)
        assert.deepEqual(await step(() => failStep(deps, d, viaInngest(err))), { state: "failed", jobId: null, reason }, String(err))
        assert.equal((await getStageJob(db, { runId: data.runId, step: STAGE1_CANDIDATES_STEP, round: d.round }))?.reason, reason)
      }
    }))

  // 008b: onFailure's body (not a step) may cost two statements: the job write, then the not_saved result for a stage
  // that has no result. Its three cases are tested in tests/stage1-job-workflow-008b.test.ts.
  it("on a terminal row failStep changes the job row not at all; with no row it returns null", () =>
    scenario(async (w) => {
      assert.equal(await failStep(w.deps, w.data, new Error("before reserve")), null)
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done" })
      await w.step(() => poll(w.deps, w.data, jobId))
      const stored = await w.row()
      assert.deepEqual(await failStep(w.deps, w.data, viaInngest(new Error("service_unavailable: late"))), { state: "done", jobId, reason: null })
      assert.deepEqual(await w.row(), stored)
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
      // 008b: `save` is four statements (job row, write, rows read, manifest read), each one; 008c: every other step at most STEP_STATEMENTS_MAX.
      assert.ok(calls() - before <= (id === "save" ? 4 : STEP_STATEMENTS_MAX), `step ${id} ran ${calls() - before} SQL statements`)
    }
  }
  return {
    ids,
    sleeps,
    step: {
      run: async <T>(id: string, fn: () => Promise<T>): Promise<T> => {
        if (hooks.replay?.(id)) await runOnce(id, fn).catch(() => undefined) // interrupted; side effects stay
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
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`(16) ${kind}: reserve, submit, poll-0, wait-0, poll-1, wait-1, poll-2, save → done and saved with one charge`, () =>
      scenario(
        async ({ double, deps, data, row, jobs, calls }) => {
          const stub = stubStep(calls, { onSleep: (id) => id === "wait-1" && double.finish(jobs()[0], { state: "done" }) })
          assert.deepEqual(await runStage1Job(stub.step, deps, data), { state: "done", jobId: jobs()[0], reason: null, saveState: "saved", saveReason: null })
          assert.deepEqual(stub.ids, ["reserve", "submit", "poll-0", "wait-0", "poll-1", "wait-1", "poll-2", "save"])
          assert.deepEqual(stub.sleeps, [POLL_INTERVAL_MS, POLL_INTERVAL_MS])
          const stored = await row()
          assertDone(stored, jobs()[0], RECORDED_RESULTS[kind])
          assert.equal(stored.polls, 2)
        },
        {},
        3,
        kind
      ))
  }

  it("(4) the service restarts between reserve and submit: the run returns failed epoch_changed, no job", () =>
    scenario(async ({ double, deps, data, row, calls }) => {
      const stub = stubStep(calls, { afterRun: (id) => id === "reserve" && double.restart() })
      const { state, jobId, reason } = await runStage1Job(stub.step, deps, data)
      assert.deepEqual({ state, jobId, reason }, { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.deepEqual(stub.ids, ["reserve", "submit"])
      assert.equal(submits(double).length, 1)
      assert.equal(submits(double)[0].status, 409)
      assertFailed(await row(), "epoch_changed")
    }))

  it("(11) a job still queued after pollsMax polls ends poll_deadline and the run ends", () =>
    scenario(async ({ deps, data, row, jobs, calls }) => {
      const stub = stubStep(calls)
      assert.deepEqual(await runStage1Job(stub.step, deps, data), { state: "failed", jobId: jobs()[0], reason: "poll_deadline" })
      assertFailed(await row(), "poll_deadline")
    }))

  it("a terminal row at reserve is returned as stored and nothing is submitted", () =>
    scenario(async (w) => {
      const { epoch } = await w.step(() => reserveStep(w.deps, w.data))
      w.double.restart()
      await w.step(() => submitStep(w.deps, w.data, epoch))
      const posted = submits(w.double).length
      const stub = stubStep(w.calls)
      const { state, jobId, reason } = await runStage1Job(stub.step, w.deps, w.data)
      assert.deepEqual({ state, jobId, reason }, { state: "failed", jobId: null, reason: "epoch_changed" })
      assert.deepEqual(stub.ids, ["reserve"])
      assert.equal(submits(w.double).length, posted)
    }))

  it("a row that already has a job id at reserve skips submit and polls that job", () =>
    scenario(async (w) => {
      const jobId = await submitted(w)
      w.double.finish(jobId, { state: "done" })
      const stub = stubStep(w.calls)
      assert.deepEqual(await runStage1Job(stub.step, w.deps, w.data), { state: "done", jobId, reason: null, saveState: "saved", saveReason: null })
      assert.deepEqual(stub.ids, ["reserve", "poll-0", "save"])
      assert.equal(submits(w.double).length, 1)
      assertDone(await w.row(), jobId)
    }))

  it("(7) a run carrying another request for a reserved key throws key_conflict and submits nothing", () =>
    scenario(async (w) => {
      await w.step(() => reserveStep(w.deps, w.data))
      const other = { ...w.data, request: { ...w.data.request, top_k: 3 } } as Stage1JobEventData
      const stub = stubStep(w.calls)
      const err = await thrown(() => runStage1Job(stub.step, w.deps, other))
      failsAs("key_conflict")(err)
      assert.deepEqual(stub.ids, ["reserve"])
      assert.equal(submits(w.double).length, 0)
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
      assert.deepEqual(stub.ids, ["reserve", "submit", "submit", "poll-0", "wait-0", "poll-1", "save"])
      assert.equal(jobs().length, 1)
      assert.deepEqual(out, { state: "done", jobId: jobs()[0], reason: null, saveState: "saved", saveReason: null })
      assertDone(await row(), jobs()[0])
    }))
})

// tigerstyle §3: limits that depend on each other agree.
describe("stage 1 job workflow: the limits agree with each other", () => {
  it("the poll count and the poll deadline close the same window, so neither is dead", () => {
    // The last poll comes (POLLS_MAX - 1) intervals after the first.
    assert.ok((POLLS_MAX - 1) * POLL_INTERVAL_MS <= POLL_DEADLINE_MS, "the polls outlast the deadline")
    assert.ok(POLL_DEADLINE_MS <= POLLS_MAX * POLL_INTERVAL_MS, "the polls run out before the deadline")
  })

  it("one run's own retries never reach SUBMIT_ATTEMPTS_MAX alone", () => {
    assert.ok(STEP_RETRIES + 1 < SUBMIT_ATTEMPTS_MAX)
  })
})
