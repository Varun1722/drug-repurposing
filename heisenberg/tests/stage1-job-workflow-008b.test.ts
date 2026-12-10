// 008b: the `save` step, `onFailure` (three cases), the in-flight cap in `reserve`, the sweeper function and the
// event, through lib/stage1-job-workflow.ts's `runStage1Job` with step stand-ins that behave as Inngest does: a step
// body that throws is retried (STEP_RETRIES times, unless NonRetriableError), a completed step's output is memoized,
// and a process death (a thrown marker) leaves the memo as it was, so a new "process" re-runs the function from its
// start and skips the memoized steps. Failure cases (1)-(6), (8), (9), (10), (16) and the flow of (4).
// Written from the slice contract (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008b) and
// local://008b-interfaces.md by an independent author. Errors that cross a serializer go through Inngest's own
// serializeError/StepError, as 008a's tests do. The double's ledger is the oracle for "one remote job".

import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { NonRetriableError, StepError, serializeError, Inngest } from "inngest"
import type { PGlite } from "@electric-sql/pglite"
import { sql } from "drizzle-orm"

import { AssertionError } from "../lib/assert"

import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { getRunOverlapRecord } from "../lib/overlap-records"
import { STAGE1_JOB_MICROUSD } from "../lib/estimates"
import { createRun } from "../lib/runs"
import {
  POLLS_MAX,
  STEP_RETRIES,
  SWEEP_CRON,
  STAGE1_JOB_EVENT,
  type Stage1JobEventData,
  type WorkflowDeps,
  createStage1JobFunction,
  createStage1SweepFunction,
  failStep,
  reserveStep,
  runStage1Job,
  runSweep,
  saveStep,
} from "../lib/stage1-job-workflow"
import { SWEEP_AFTER_MS, SWEEP_BATCH_MAX, getStageJob, reserveStageJob, type StageJobKey } from "../lib/stage-jobs"
import { STAGE1_SOURCE_PINS, getRunStageOutcomes } from "../lib/stage-results"
import { handleReadStage1, handleStartStage1 } from "../lib/stage1-routes"
import { newNeonHttpTestDb } from "./_neon-http"
import { type Kind, type Stage1Double, RECORDED_RESULTS, digestOf, startStage1Double } from "./_stage1-double"
import {
  CAND_FIXTURE,
  EPOCH,
  OVERLAP_FIXTURE,
  OWNER,
  WEB_PIN,
  type Obj,
  candidatesRequest,
  canonical,
  count,
  keyFor,
  matrixOnlyResult,
  noEvidenceResult,
  overlapRequest,
  bytesOf,
  pgText,
  rowsOf,
  sha256,
  txgnnMissingResult,
} from "./_stage1-results"

const NOW = new Date("2026-12-10T12:00:00.000Z")
const REQUESTS = { candidates: candidatesRequest, treatment_overlap: overlapRequest } as const
/**
 * The statements one step body may cost, each one round trip. 008a: one, but `save` reads the job row, writes, reads the rows back and
 * reads the manifest by id (4). 008c adds the spend gate: reserve (the cancel read folded in), submit (reserve, dispatch, record),
 * poll (the cancel read, the record, the settlement). A bound, never a loop.
 */
const statementsMax = (id: string): number => (id === "save" ? 4 : id === "submit" ? 5 : id.startsWith("poll") ? 3 : 2)

class Died extends Error {}

interface Hooks {
  /** Runs before a step body (not before a memoized step). */
  beforeRun?: (id: string) => unknown
  /** Runs after a step's output was memoized. */
  afterRun?: (id: string, out: unknown) => unknown
  /** The process dies after the body ran and before the output was memoized (once per id). */
  dieBeforeRecord?: string[]
  /** The process dies after the output was memoized (once per id). */
  dieAfterRecord?: string[]
  onSleep?: (id: string) => unknown
}

interface Drive {
  out?: Obj
  err?: unknown
  died: boolean
  ids: string[]
}

interface World {
  db: Db
  pglite: PGlite
  double: Stage1Double
  deps: WorkflowDeps
  data: Stage1JobEventData
  kind: Kind
  key: StageJobKey
  memo: Map<string, unknown>
  /** One process: runs the function from its start against the shared memo. */
  drive: (hooks?: Hooks, memo?: Map<string, unknown>) => Promise<Drive>
  /** The run ends as Inngest ends it when retries run out: onFailure gets the serialized error. */
  onFailure: (err: unknown) => Promise<Obj | null>
  finishOnSubmit: (result?: unknown) => Hooks
  job: () => Promise<NonNullable<Awaited<ReturnType<typeof getStageJob>>>>
  ledger: () => string[]
  stages: () => Promise<Obj[]>
  violations: string[]
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
/** The error as Inngest hands it to onFailure: serialized, parsed back, wrapped in a StepError. */
const viaInngest = (err: unknown) => new StepError("step", JSON.parse(JSON.stringify(serializeError(err))))

async function scenario(
  fn: (w: World) => Promise<void>,
  opts: { kind?: Kind; request?: Obj; double?: Parameters<typeof startStage1Double>[0]; pollsMax?: number } = {}
): Promise<void> {
  const kind = opts.kind ?? "candidates"
  const { db, pglite, counter, close } = await newNeonHttpTestDb()
  const double = await startStage1Double(opts.double)
  try {
    // 008c: a paid step needs an approved run (the browser approves on the researcher's behalf).
    const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
    const request = opts.request ?? REQUESTS[kind]()
    const data = { ownerId: OWNER, runId, round: 1, kind, request: structuredClone(request) } as unknown as Stage1JobEventData
    const deps: WorkflowDeps = {
      db,
      client: { baseUrl: double.url, signer: double.signer },
      limits: { pollsMax: opts.pollsMax ?? 3, pollDeadlineMs: 120_000 },
      inFlightMax: 4,
      code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
      policy: CAND_FIXTURE.pins.policy,
      budget: CAND_FIXTURE.pins.budget,
      pins: STAGE1_SOURCE_PINS,
      now: () => NOW,
      stage1PriceMicrousd: STAGE1_JOB_MICROUSD,
    } as WorkflowDeps
    const key = keyFor(runId, kind)
    const violations: string[] = []
    const memo = new Map<string, unknown>()

    const steps = (hooks: Hooks, m: Map<string, unknown>, ids: string[]) => {
      const died = new Set<string>()
      return {
        run: async <T>(id: string, body: () => Promise<T>): Promise<T> => {
          if (m.has(id)) return clone(m.get(id)) as T
          await hooks.beforeRun?.(id)
          let last: unknown
          for (let attempt = 0; attempt <= STEP_RETRIES; attempt++) {
            ids.push(id)
            const before = counter.calls
            try {
              const out = clone(await body())
              const used = counter.calls - before
              if (used > statementsMax(id)) violations.push(`step ${id} ran ${used} SQL statements`)
              if (hooks.dieBeforeRecord?.includes(id) && !died.has(`b${id}`)) {
                died.add(`b${id}`)
                throw new Died(id)
              }
              m.set(id, out)
              await hooks.afterRun?.(id, out)
              if (hooks.dieAfterRecord?.includes(id) && !died.has(`a${id}`)) {
                died.add(`a${id}`)
                throw new Died(id)
              }
              return out
            } catch (err) {
              if (err instanceof Died || err instanceof NonRetriableError) throw err
              last = err
            }
          }
          throw last
        },
        sleep: async (id: string, _ms: number) => {
          if (m.has(id)) return
          ids.push(id)
          hooks.onSleep?.(id)
          m.set(id, true)
        },
      }
    }

    const world: World = {
      db,
      pglite,
      double,
      deps,
      data,
      kind,
      key,
      memo,
      violations,
      drive: async (hooks = {}, m = memo) => {
        const ids: string[] = []
        try {
          // a run that ends at reserve returns reserve's outcome, which carries the epoch for the steps after it
          const { epoch: _epoch, ...out } = (await runStage1Job(steps(hooks, m, ids), { ...deps }, world.data)) as Obj
          return { out, died: false, ids }
        } catch (err) {
          return { err, died: err instanceof Died, ids }
        }
      },
      onFailure: async (err) => (await failStep({ ...deps }, world.data, viaInngest(err))) as Obj | null,
      finishOnSubmit: (result) => ({
        afterRun: (id) => {
          if (id === "submit") double.finish(double.ledger().at(-1)!.jobId, result === undefined ? { state: "done" } : { state: "done", result })
        },
      }),
      job: async () => {
        const row = await getStageJob(db, key)
        assert.ok(row, "the stage job row exists")
        return row
      },
      ledger: () => double.ledger().filter((e) => e.key === `${runId.toLowerCase()}:${key.step}:1`).map((e) => e.jobId),
      stages: () => rowsOf<Obj>(db, sql`select * from stage_results where run_id = ${runId} order by step, round`),
    }
    await fn(world)
    assert.deepEqual(violations, [], "every step body costs one SQL statement (save: write + read back)")
  } finally {
    await double.close()
    await close()
  }
}

const ids = async (w: World) => ({
  manifests: (await rowsOf<{ id: string }>(w.db, sql`select id from run_manifests order by id`)).map((r) => r.id),
  rows: (await rowsOf<{ id: string }>(w.db, sql`select id from candidate_hypotheses order by id`)).map((r) => r.id),
  overlap: (await rowsOf<{ id: string }>(w.db, sql`select id from overlap_records order by id`)).map((r) => r.id),
  results: (await rowsOf<{ id: string }>(w.db, sql`select id from stage_results order by id`)).map((r) => r.id),
})

const SAVED = (jobId: string) => ({ state: "done", jobId, reason: null, saveState: "saved", saveReason: null })

describe("(16) the recorded case end to end through the double", () => {
  it("candidates: reserve, submit, poll-0, save → done and saved; teriflunomide EC:01600 with the worker's ranks; one job, one charge", () =>
    scenario(async (w) => {
      const run = await w.drive(w.finishOnSubmit())
      assert.equal(run.err, undefined)
      assert.deepEqual(run.ids, ["reserve", "submit", "poll-0", "save"])
      const [jobId] = w.ledger()
      assert.equal(w.ledger().length, 1)
      assert.deepEqual(run.out, SAVED(jobId))
      const job = await w.job()
      assert.equal(job.state, "done")
      assert.equal(job.chargeUnits, 1)
      assert.equal(job.resultSha256, sha256(canonical(CAND_FIXTURE.result)))
      const rows = (await getRunCandidates(w.db, OWNER, w.data.runId))!
      assert.equal(rows.length, 1)
      const [c] = rows
      assert.equal(c.row.drug_ec_id, "EC:01600")
      assert.equal(c.row.matrix?.rank_in_disease, 6)
      assert.equal(c.row.matrix?.rank_among_candidates, 1)
      assert.equal(c.row.txgnn?.rank_native, 2862)
      assert.equal(c.row.txgnn?.rank_eligible, 477)
      assert.equal(c.row.txgnn?.rank_among_candidates, 423)
      assert.equal(canonical(c.row), canonical(CAND_FIXTURE.result.candidates[0]))
      assert.equal(c.manifest.job_id, jobId)
      assert.equal(c.manifest.result_sha256, job.resultSha256, "the manifest's hash is the committed one")
      assert.equal(c.manifest.result_bytes, job.resultBytes)
      assert.equal(c.manifest.recorded_at, NOW.toISOString())
      assert.deepEqual(c.manifest.code, w.deps.code)
      assert.deepEqual(c.manifest.policy, w.deps.policy)
      assert.deepEqual(c.manifest.budget, w.deps.budget)
      assert.equal(c.manifest.parent_run_id, null)
      assert.deepEqual(c.manifest.request, candidatesRequest())
      const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
      assert.equal(o.artifact.state, "complete")
      assert.equal(o.acceptance, "unreviewed")
    }))

  it("overlap: saved as record version 1, equal to the recorded result, one job, one charge", () =>
    scenario(
      async (w) => {
        const run = await w.drive(w.finishOnSubmit())
        const [jobId] = w.ledger()
        assert.deepEqual(run.out, SAVED(jobId))
        assert.equal(w.ledger().length, 1)
        const records = (await getRunOverlapRecord(w.db, OWNER, w.data.runId))!
        assert.equal(records.length, 1)
        assert.equal(records[0].record.record_version, 1)
        assert.equal(records[0].record.job_id, jobId)
        assert.equal(canonical(records[0].record.result), canonical(OVERLAP_FIXTURE.result))
        assert.equal(records[0].record.result_sha256, (await w.job()).resultSha256)
        assert.equal((await w.job()).chargeUnits, 1)
        assert.equal(await count(w.db, "run_manifests"), 0)
      },
      { kind: "treatment_overlap" }
    ))

  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: saved twice (the whole function replayed from nothing): identical ids, nothing added`, () =>
      scenario(
        async (w) => {
          await w.drive(w.finishOnSubmit())
          const before = await ids(w)
          assert.ok(before.results.length === 1 && before.manifests.length + before.overlap.length === 1)
          const again = await w.drive({}, new Map())
          assert.equal(again.err, undefined)
          assert.deepEqual(again.ids, ["reserve", "save"], "a done row at reserve goes straight to save")
          assert.deepEqual(again.out, SAVED(w.ledger()[0]))
          assert.deepEqual(await ids(w), before)
          assert.equal(w.ledger().length, 1)
          assert.equal((await w.job()).chargeUnits, 1)
        },
        { kind }
      ))
  }
})

describe("(4) the browser closed mid-run: a POST, never a GET, then a later GET shows it saved", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}`, () =>
      scenario(
        async (w) => {
          const sent: { name: string; data: Stage1JobEventData }[] = []
          const reply = await handleStartStage1(
            { db: w.db, inFlightMax: 4, send: async (e: never) => void sent.push(e) } as never,
            OWNER,
            w.data.runId,
            JSON.stringify({ kind, request: w.data.request })
          )
          assert.equal(reply.status, 202)
          assert.equal(sent.length, 1)
          assert.equal(sent[0].name, STAGE1_JOB_EVENT)
          // the server runs the event with nobody watching
          w.data = sent[0].data
          const run = await w.drive(w.finishOnSubmit())
          assert.equal((run.out as Obj).state, "done")
          const read = await handleReadStage1(w.db, OWNER, w.data.runId)
          assert.equal(read.status, 200)
          const stage = (read.body as Obj).stages.find((s: Obj) => s.kind === kind)
          assert.equal(stage.execution.state, "done")
          assert.equal(stage.artifact.saveState, "saved")
          assert.equal(stage.acceptance, "unreviewed")
          assert.equal((read.body as Obj).candidates.length + (read.body as Obj).overlap.length, 1)
        },
        { kind }
      ))
  }
})

describe("(1) an interrupted poll", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: the worker process dies between the status read and its write (the artifact read drops): the retry commits once`, () =>
      scenario(
        async (w) => {
          let dropped = 0
          w.double.intercept = (req, res) => {
            if (req.url?.startsWith("/v1/artifacts/") && dropped === 0) {
              dropped++
              req.socket.destroy()
              res.destroy()
              return true
            }
            return false
          }
          const run = await w.drive(w.finishOnSubmit())
          assert.equal(dropped, 1, "the first read of the artifact was dropped")
          assert.equal(run.err, undefined)
          assert.deepEqual(run.ids.filter((i) => i === "poll-0").length, 2, "poll-0 ran again")
          assert.deepEqual(run.out, SAVED(w.ledger()[0]))
          assert.equal(w.ledger().length, 1)
          const job = await w.job()
          assert.equal(job.chargeUnits, 1)
          assert.equal(job.state, "done")
          assert.equal((await w.stages()).length, 1)
        },
        { kind }
      ))

    it(`${kind}: the process dies after the commit statement, before Inngest records the step: the new process commits nothing more`, () =>
      scenario(
        async (w) => {
          const first = await w.drive({ ...w.finishOnSubmit(), dieBeforeRecord: ["poll-0"] })
          assert.ok(first.died)
          assert.equal((await w.job()).state, "done", "the commit statement ran")
          const second = await w.drive(w.finishOnSubmit())
          assert.equal(second.err, undefined)
          assert.deepEqual(second.out, SAVED(w.ledger()[0]))
          assert.equal(w.ledger().length, 1)
          const job = await w.job()
          assert.equal(job.chargeUnits, 1)
          assert.equal(job.resultSha256, sha256(canonical(RECORDED_RESULTS[kind])))
          assert.equal((await w.stages()).length, 1)
        },
        { kind }
      ))
  }
})

describe("(2) an interrupted save", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: after the write statement and before Inngest records it: same ids, no duplicate record, one stage result`, () =>
      scenario(
        async (w) => {
          const first = await w.drive({ ...w.finishOnSubmit(), dieBeforeRecord: ["save"] })
          assert.ok(first.died)
          const written = await ids(w)
          assert.equal(written.results.length, 1, "the write statement ran")
          const second = await w.drive()
          assert.equal(second.err, undefined)
          assert.deepEqual(second.out, SAVED(w.ledger()[0]))
          assert.deepEqual(await ids(w), written, "the same ids, nothing added")
          assert.equal(w.ledger().length, 1)
        },
        { kind }
      ))

    it(`${kind}: before the write (the artifact read for the save drops): nothing written then, one saved record set after the retry`, () =>
      scenario(
        async (w) => {
          const written: number[] = []
          let dropped = 0
          let armed = false
          w.double.intercept = async (req, res) => {
            if (armed && req.url?.startsWith("/v1/artifacts/") && dropped === 0) {
              dropped++
              written.push(await count(w.db, "stage_results"))
              req.socket.destroy()
              res.destroy()
              return true
            }
            return false
          }
          const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => void (armed = id === "save") })
          assert.equal(dropped, 1)
          assert.deepEqual(written, [0], "nothing was written before the interrupted read")
          assert.equal(run.err, undefined)
          assert.equal(run.ids.filter((i) => i === "save").length, 2)
          assert.deepEqual(run.out, SAVED(w.ledger()[0]))
          const after = await ids(w)
          assert.equal(after.results.length, 1)
          assert.equal(after.manifests.length + after.overlap.length, 1)
        },
        { kind }
      ))
  }
})

describe("(3) a restart during polling", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: the process stops after submit is recorded and after poll-0; a new one resumes: the same job, one commit, then the saved record set`, () =>
      scenario(
        async (w) => {
          const first = await w.drive({ dieAfterRecord: ["submit"] })
          assert.ok(first.died)
          const submittedJob = (w.memo.get("submit") as Obj).jobId as string
          assert.equal((await w.job()).remoteJobId, submittedJob)
          const second = await w.drive({ dieAfterRecord: ["poll-0"] }) // a new process: submit comes from the memo; the job is still queued
          assert.ok(second.died)
          assert.deepEqual(second.ids, ["poll-0"], "reserve and submit were memoized: not run again")
          w.double.finish(submittedJob, { state: "done" })
          const third = await w.drive()
          assert.equal(third.err, undefined)
          assert.deepEqual(third.ids, ["wait-0", "poll-1", "save"])
          assert.deepEqual(third.out, SAVED(submittedJob))
          assert.deepEqual(w.ledger(), [submittedJob], "one remote job, the one submitted before the restart")
          const job = await w.job()
          assert.equal(job.remoteJobId, submittedJob)
          assert.equal(job.chargeUnits, 1)
          const saved = await ids(w)
          assert.equal(saved.manifests.length + saved.overlap.length, 1)
          // and a restart after the end changes nothing: the same ids
          const again = await w.drive({}, new Map())
          assert.deepEqual(again.out, SAVED(submittedJob))
          assert.deepEqual(await ids(w), saved)
        },
        { kind }
      ))
  }

  it("the Next process dies right after reserve: the new process submits the same key once", () =>
    scenario(async (w) => {
      assert.ok((await w.drive({ dieAfterRecord: ["reserve"] })).died)
      assert.equal(w.ledger().length, 0)
      const run = await w.drive(w.finishOnSubmit())
      assert.equal(run.err, undefined)
      assert.equal(w.ledger().length, 1)
      assert.equal((run.out as Obj).saveState, "saved")
    }))
})

describe("(1)-(5) the job's start steps through the workflow (008a's cases, now ending in a save)", () => {
  it("(1) submit interrupted after the double accepted and before the id was saved: one job, one commit, one saved record set", () =>
    scenario(async (w) => {
      let dropped = false
      w.double.onAccept = () => {
        if (dropped) return
        dropped = true
        return "drop"
      }
      const run = await w.drive(w.finishOnSubmit())
      assert.equal(run.err, undefined)
      assert.equal(w.ledger().length, 1)
      assert.equal(run.ids.filter((i) => i === "submit").length, 2)
      assert.deepEqual(run.out, SAVED(w.ledger()[0]))
      assert.equal((await w.job()).chargeUnits, 1)
    }))

  it("(3) unknown acceptance, the service restarted between accept and replay: epoch_changed, the ledger shows only the lost job, nothing saved", () =>
    scenario(async (w) => {
      let dropped = false
      w.double.onAccept = () => {
        if (dropped) return
        dropped = true
        w.double.restart() // the restart happens at the accept; the reply is lost
        return "drop"
      }
      const run = await w.drive()
      assert.equal(run.err, undefined)
      assert.equal((run.out as Obj).state, "failed")
      assert.equal((run.out as Obj).reason, "epoch_changed")
      assert.equal(w.double.ledger().length, 1)
      const job = await w.job()
      assert.equal(job.state, "failed")
      assert.equal(job.chargeUnits, 0)
      assert.equal(job.resultSha256, null)
      assert.deepEqual(await ids(w), { manifests: [], rows: [], overlap: [], results: [] })
    }))

  it("(4) restart between reserve and submit: epoch_changed, no job, nothing saved", () =>
    scenario(async (w) => {
      const run = await w.drive({ afterRun: (id) => id === "reserve" && w.double.restart() })
      assert.equal((run.out as Obj).reason, "epoch_changed")
      assert.equal(w.ledger().length, 0)
      assert.deepEqual(await ids(w), { manifests: [], rows: [], overlap: [], results: [] })
    }))

  it("(5) keys rotated between accept and replay: epoch_changed, no second job", () =>
    scenario(async (w) => {
      let dropped = false
      w.double.onAccept = () => {
        if (dropped) return
        dropped = true
        w.double.rotateKeys()
        return "drop"
      }
      const run = await w.drive()
      assert.equal((run.out as Obj).reason, "epoch_changed")
      assert.equal(w.double.ledger().length, 1)
      assert.equal((await w.job()).chargeUnits, 0)
    }))
})

describe("(5) a missing source, through the workflow", () => {
  it("TxGNN not_in_txgnn_graph: saved, partial, the worker's status word kept, the TxGNN side null", () =>
    scenario(async (w) => {
      const result = txgnnMissingResult("not_in_txgnn_graph")
      const run = await w.drive(w.finishOnSubmit(result))
      assert.deepEqual(run.out, SAVED(w.ledger()[0]))
      const [c] = (await getRunCandidates(w.db, OWNER, w.data.runId))!
      assert.equal(c.row.txgnn, null)
      assert.equal(canonical(c.row), canonical(result.candidates[0]))
      const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
      assert.equal(o.artifact.state, "partial")
      assert.equal(o.execution.state, "done", "partial is not failed")
      assert.deepEqual((o.artifact as Obj).sources.map((s: Obj) => [s.source, s.status]), [["matrix", "ok"], ["txgnn", "not_in_txgnn_graph"]])
    }))

  it("a matrix_only request: saved complete; TxGNN not_run for the reason matrix_only_request", () =>
    scenario(
      async (w) => {
        const run = await w.drive(w.finishOnSubmit(matrixOnlyResult()))
        assert.deepEqual(run.out, SAVED(w.ledger()[0]))
        const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
        assert.equal(o.artifact.state, "complete")
        assert.deepEqual((o.artifact as Obj).sources.find((s: Obj) => s.source === "txgnn"), { source: "txgnn", status: "not_run", reason: "matrix_only_request" })
      },
      { request: { ...candidatesRequest(), matrix_only: true } }
    ))

  it("overlap no_evidence: a saved record with no rows and its reason, classified no_answer", () =>
    scenario(
      async (w) => {
        const result = noEvidenceResult()
        const run = await w.drive(w.finishOnSubmit(result))
        assert.deepEqual(run.out, SAVED(w.ledger()[0]))
        const [{ record }] = (await getRunOverlapRecord(w.db, OWNER, w.data.runId))!
        assert.deepEqual(record.result.rows, [])
        assert.equal(record.result.reason, "no_similar_disease_knows_another_drug")
        const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
        assert.equal(o.artifact.state, "no_answer")
        assert.equal(o.execution.state, "done")
      },
      { kind: "treatment_overlap" }
    ))

  it("a candidates result that asks the user to choose: done and charged, not_saved no_answer, no rows, no choices kept", () =>
    scenario(async (w) => {
      const r = clone(CAND_FIXTURE.result) as Obj
      Object.assign(r, { status: "choose", disease: null, candidates: [], known_controls: [], excluded: [], coverage: null, txgnn: null, choices: [CAND_FIXTURE.result.disease] })
      r.matrix.status = "not_checked"
      const run = await w.drive(w.finishOnSubmit(r))
      assert.deepEqual(run.out, { state: "done", jobId: w.ledger()[0], reason: null, saveState: "not_saved", saveReason: "no_answer" })
      assert.equal((await w.job()).chargeUnits, 1)
      assert.deepEqual((await ids(w)).rows, [])
      assert.ok(!JSON.stringify(await w.stages()).includes("MONDO:0008383"), "the choices are not kept")
    }))

  it("a worker on other data (MATRIX snapshot moved): done, not_saved source_pin_mismatch, the charge stays, no records", () =>
    scenario(async (w) => {
      const r = clone(CAND_FIXTURE.result) as Obj
      r.matrix.snapshot_id = "0".repeat(40)
      const run = await w.drive(w.finishOnSubmit(r))
      assert.deepEqual(run.out, { state: "done", jobId: w.ledger()[0], reason: null, saveState: "not_saved", saveReason: "source_pin_mismatch" })
      assert.equal((await w.job()).chargeUnits, 1)
      assert.deepEqual(await ids(w).then((i) => [i.manifests, i.rows]), [[], []])
    }))

  it("a result for another query than the request: not_saved record_refused", () =>
    scenario(async (w) => {
      const r = clone(CAND_FIXTURE.result) as Obj
      r.query = "psoriasis"
      const run = await w.drive(w.finishOnSubmit(r))
      assert.equal((run.out as Obj).saveReason, "record_refused")
      assert.deepEqual((await ids(w)).manifests, [])
    }))
})

describe("(6) a corrupt artifact", () => {
  const poll: [string, (w: World) => void][] = [
    ["a flipped byte", (w) => void (w.double.onArtifact = (a) => ({ ...a, bytes: Buffer.concat([a.bytes.subarray(0, 10), Buffer.from([a.bytes[10] ^ 0xff]), a.bytes.subarray(11)]) }))],
    ["a wrong byte count", (w) => void (w.double.onView = (v) => ({ ...v, artifact: v.artifact && { ...v.artifact, bytes: v.artifact.bytes + 1 } }))],
    ["a wrong result_version", (w) => void (w.double.onView = (v) => ({ ...v, artifact: v.artifact && { ...v.artifact, result_version: 2 } }))],
  ]
  for (const [what, corrupt] of poll) {
    it(`at poll, ${what}: artifact_mismatch, no commit, no charge, no records`, () =>
      scenario(async (w) => {
        corrupt(w)
        const run = await w.drive(w.finishOnSubmit())
        const ended = run.err === undefined ? run.out : await w.onFailure(run.err)
        assert.equal(ended?.state, "failed")
        assert.equal(ended?.reason, "artifact_mismatch")
        const job = await w.job()
        assert.equal(job.state, "failed")
        assert.equal(job.reason, "artifact_mismatch")
        assert.equal(job.chargeUnits, 0)
        assert.equal(job.resultSha256, null)
        assert.deepEqual(await ids(w), { manifests: [], rows: [], overlap: [], results: [] })
        const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
        assert.deepEqual(o.artifact, { state: "invalid", reason: "artifact_mismatch" })
        assert.equal(w.ledger().length, 1)
      }))
  }

  it("at save, the artifact changed after the commit: not_saved artifact_mismatch, no records, the charge stays", () =>
    scenario(async (w) => {
      const other = clone(CAND_FIXTURE.result) as Obj
      other.candidates[0].matrix.rank_in_disease = 7
      const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => id === "save" && w.double.rewrite(w.ledger()[0], other) })
      assert.deepEqual(run.out, { state: "done", jobId: w.ledger()[0], reason: null, saveState: "not_saved", saveReason: "artifact_mismatch" })
      const job = await w.job()
      assert.equal(job.state, "done")
      assert.equal(job.chargeUnits, 1, "the commit is final")
      assert.equal(job.resultSha256, sha256(canonical(CAND_FIXTURE.result)))
      assert.deepEqual(await ids(w).then((i) => [i.manifests, i.rows]), [[], []])
      const stages = await w.stages()
      assert.equal(stages.length, 1)
      assert.equal(stages[0].save_reason, "artifact_mismatch")
    }))

  it("at save, a same-size change (one rank digit) is still a mismatch: the check is the hash, not the length", () =>
    scenario(async (w) => {
      const other = clone(CAND_FIXTURE.result) as Obj
      other.candidates[0].matrix.rank_in_disease = 7 // 6 → 7: the same number of bytes
      assert.equal(canonical(other).length, canonical(CAND_FIXTURE.result).length)
      const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => id === "save" && w.double.rewrite(w.ledger()[0], other) })
      assert.equal((run.out as Obj).saveReason, "artifact_mismatch")
    }))

  it("an overlap artifact changed after the commit: not_saved artifact_mismatch, no record", () =>
    scenario(
      async (w) => {
        const other = clone(OVERLAP_FIXTURE.result) as Obj
        other.rows[0].score = 14.134490736
        const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => id === "save" && w.double.rewrite(w.ledger()[0], other) })
        assert.equal((run.out as Obj).saveReason, "artifact_mismatch")
        assert.equal(await count(w.db, "overlap_records"), 0)
        assert.equal((await w.job()).chargeUnits, 1)
      },
      { kind: "treatment_overlap" }
    ))

  it("at save, the artifact evicted (404 on the artifact, the job view still there): not_saved artifact_gone, the charge stays", () =>
    scenario(async (w) => {
      let armed = false
      w.double.intercept = (req, res) => {
        if (!armed || !req.url?.startsWith("/v1/artifacts/")) return false
        req.resume()
        res.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ contract_version: 1, error: "unknown_artifact" }))
        return true
      }
      const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => void (armed = id === "save") })
      assert.deepEqual(run.out, { state: "done", jobId: w.ledger()[0], reason: null, saveState: "not_saved", saveReason: "artifact_gone" })
      assert.equal((await w.job()).chargeUnits, 1)
      assert.deepEqual((await ids(w)).rows, [])
    }))

  it("at save, the whole job forgotten by the worker (evicted): not_saved artifact_gone", () =>
    scenario(async (w) => {
      const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => id === "save" && w.double.evict(w.ledger()[0]) })
      assert.equal((run.out as Obj).saveState, "not_saved")
      assert.equal((run.out as Obj).saveReason, "artifact_gone")
      assert.equal((await w.job()).state, "done")
    }))

  it("at save, a worker restart (everything forgotten): not_saved artifact_gone", () =>
    scenario(async (w) => {
      const run = await w.drive({ ...w.finishOnSubmit(), beforeRun: (id) => id === "save" && w.double.restart() })
      assert.equal((run.out as Obj).saveReason, "artifact_gone")
    }))

  it("saveStep called directly returns the ids of the stage result, and a replay returns the same", () =>
    scenario(async (w) => {
      await w.drive({ ...w.finishOnSubmit(), dieBeforeRecord: ["save"] })
      const [jobId] = w.ledger()
      const again = await saveStep({ ...w.deps }, w.data, jobId)
      assert.equal(again.saveState, "saved")
      assert.equal(again.saveReason, null)
      assert.equal(again.stageResultId, (await w.stages())[0].id)
      assert.deepEqual(await saveStep({ ...w.deps }, w.data, jobId), again)
    }))
})

describe("(8) the in-flight cap in reserve", () => {
  const fill = async (w: World, n: number) => {
    const other = await createRun(w.db, OWNER, "another", undefined, { approve: true })
    for (let round = 1; round <= n; round++) await reserveStageJob(w.db, keyFor(other, "candidates", round), EPOCH, digestOf("candidates", candidatesRequest()), 100)
    return other
  }

  it("with 4 rows in flight reserve throws a retryable service_unavailable error and creates no row", () =>
    scenario(async (w) => {
      await fill(w, 4)
      const err = await reserveStep({ ...w.deps }, w.data).then(
        () => assert.fail("reserve did not refuse"),
        (e: unknown) => e
      )
      assert.ok(err instanceof Error)
      assert.ok(err.message.startsWith("service_unavailable: "), err.message)
      assert.ok(!(err instanceof NonRetriableError), "retryable")
      assert.equal(await getStageJob(w.db, w.key), null, "no row")
      assert.equal(await count(w.db, "stage_jobs"), 4)
    }))

  it("the run retries, then ends with no stage_jobs row and a stage_results row with no job: not_saved service_unavailable", () =>
    scenario(async (w) => {
      await fill(w, 4)
      const run = await w.drive()
      assert.equal(run.ids.filter((i) => i === "reserve").length, STEP_RETRIES + 1, "the step was retried")
      assert.ok(run.err instanceof Error)
      assert.equal(await w.onFailure(run.err), null)
      assert.equal(await getStageJob(w.db, w.key), null)
      assert.equal(w.ledger().length, 0)
      const [stage] = await w.stages()
      assert.equal(stage.stage_job_id, null)
      assert.equal(stage.save_state, "not_saved")
      assert.equal(stage.save_reason, "service_unavailable")
      assert.equal(stage.acceptance, "unreviewed")
    }))

  it("an ended row frees a slot: the same run then reserves and completes", () =>
    scenario(async (w) => {
      const other = await fill(w, 4)
      assert.ok((await w.drive()).err instanceof Error)
      await w.db.execute(sql`update stage_jobs set state = 'failed', reason = 'service_unavailable', finished_at = now() where run_id = ${other} and round = 1`)
      const run = await w.drive(w.finishOnSubmit(), new Map())
      assert.equal(run.err, undefined)
      assert.equal((run.out as Obj).saveState, "saved")
    }))

  it("a key that already has a row is not refused at the cap (a second run of the same key goes on)", () =>
    scenario(async (w) => {
      await reserveStep({ ...w.deps }, w.data) // the row exists, 1 in flight
      await fill(w, 3)
      assert.equal(await count(w.db, "stage_jobs", "state = 'reserved'"), 4)
      const again = await reserveStep({ ...w.deps }, w.data)
      assert.equal(again.state, "reserved")
    }))
})

describe("(10) no row: the epoch call never answers", () => {
  it("the run fails, no stage_jobs row, no job at the worker, and a stage_results row with no job records not_saved service_unavailable", () =>
    scenario(async (w) => {
      w.double.intercept = (req, res) => {
        if (req.url !== "/v1/epoch") return false
        req.socket.destroy()
        res.destroy()
        return true
      }
      const run = await w.drive()
      assert.deepEqual(run.ids, Array(STEP_RETRIES + 1).fill("reserve"))
      assert.ok(run.err instanceof Error)
      assert.ok(run.err.message.startsWith("service_unavailable: "), run.err.message)
      assert.equal(await w.onFailure(run.err), null)
      assert.equal(await getStageJob(w.db, w.key), null)
      assert.equal(w.double.ledger().length, 0)
      const stages = await w.stages()
      assert.equal(stages.length, 1)
      assert.equal(stages[0].stage_job_id, null)
      assert.equal(stages[0].save_state, "not_saved")
      assert.equal(stages[0].save_reason, "service_unavailable")
      assert.equal(stages[0].artifact_state, "unverified")
      const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
      assert.equal(o.execution.state, "not_started")
      assert.equal((o.artifact as Obj).saveReason, "service_unavailable")
    }))

  it("replaying onFailure writes nothing new: still one stage result", () =>
    scenario(async (w) => {
      const err = new Error("service_unavailable: <stage1> epoch timed out")
      await w.onFailure(err)
      await w.onFailure(err)
      assert.equal((await w.stages()).length, 1)
    }))
})

describe("onFailure: three cases, through Inngest's serializer", () => {
  it("a non-terminal row → failed with the error's reason word, as 008a", () =>
    scenario(async (w) => {
      await reserveStep({ ...w.deps }, w.data)
      const out = await w.onFailure(new Error("service_unavailable: <stage1> HTTP 503"))
      assert.deepEqual(out, { state: "failed", jobId: null, reason: "service_unavailable" })
      assert.equal((await w.job()).reason, "service_unavailable")
      assert.equal((await w.stages()).length, 0, "no stage result for a job that never committed")
    }))

  for (const reason of ["service_unavailable", "internal_error", "bad_response", "unauthorized", "limit_exceeded"] as const) {
    it(`a done row without a result → the row stays done and a not_saved result carries the reason word (${reason})`, () =>
      scenario(async (w) => {
        const run = await w.drive({ ...w.finishOnSubmit(), dieAfterRecord: ["poll-0"] })
        assert.ok(run.died)
        assert.equal((await w.job()).state, "done")
        await w.onFailure(new NonRetriableError(`${reason}: the save step ran out of retries`))
        const job = await w.job()
        assert.equal(job.state, "done")
        assert.equal(job.chargeUnits, 1)
        const [stage] = await w.stages()
        assert.equal(stage.save_state, "not_saved")
        assert.equal(stage.save_reason, reason)
        assert.equal(stage.stage_job_id, job.id)
        assert.deepEqual((await ids(w)).rows, [])
      }))
  }

  it("a done row that already has a result is left alone", () =>
    scenario(async (w) => {
      await w.drive(w.finishOnSubmit())
      const before = await w.stages()
      await w.onFailure(new Error("internal_error: late"))
      assert.deepEqual(await w.stages(), before)
      assert.equal((await w.job()).state, "done")
    }))

  it("a terminal failed row is left alone", () =>
    scenario(async (w) => {
      await w.drive({ afterRun: (id) => id === "reserve" && w.double.restart() })
      const before = await w.job()
      await w.onFailure(new Error("service_unavailable: late"))
      assert.deepEqual(await w.job(), before)
      assert.equal((await w.stages()).length, 0)
    }))

  it("with no row: a stage_results row with no job (case 10 and 8 reach it too)", () =>
    scenario(async (w) => {
      await w.onFailure(new NonRetriableError("unauthorized: no keyring entry"))
      const [stage] = await w.stages()
      assert.equal(stage.stage_job_id, null)
      assert.equal(stage.save_reason, "unauthorized")
    }))
})

describe("(9) the sweeper", () => {
  const age = (w: World, set: string) => w.db.execute(sql.raw(`update stage_jobs set ${set} where run_id = '${w.data.runId}'`))

  it("the cron function: SWEEP_CRON every 15 minutes, retries as the job function, one step `sweep` that returns the counts", async () => {
    const { db, close } = await newNeonHttpTestDb()
    try {
      assert.equal(SWEEP_CRON, "*/15 * * * *")
      const inngest = new Inngest({ id: "test-008b", checkpointing: false })
      const deps = Object.assign(() => ({ db }), { db }) // either a value or a thunk, whichever the function takes
      const fn = createStage1SweepFunction(inngest, deps as never) as unknown as { opts: Obj; fn: (ctx: Obj) => Promise<unknown> }
      assert.deepEqual(fn.opts.triggers, [{ cron: SWEEP_CRON }])
      assert.equal(fn.opts.retries, STEP_RETRIES)
      const stepIds: string[] = []
      const step = {
        run: async (id: string, body: () => Promise<unknown>) => {
          stepIds.push(id)
          return clone(await body())
        },
        sleep: async () => assert.fail("the sweeper does not sleep"),
      }
      const out = await fn.fn({ event: { name: "inngest/scheduled.timer", data: {} }, step })
      assert.deepEqual(stepIds, ["sweep"])
      assert.deepEqual(out, { failedRows: 0, unsavedResults: 0 })
      assert.deepEqual(await runSweep({ db }), { failedRows: 0, unsavedResults: 0 })
    } finally {
      await close()
    }
  })

  it("a run cancelled with nothing written by onFailure (the row left `submitted`) is closed by the sweeper: failed abandoned", () =>
    scenario(async (w) => {
      assert.ok((await w.drive({ dieAfterRecord: ["submit"] })).died) // the process dies, onFailure never runs
      assert.equal((await w.job()).state, "submitted")
      await age(w, "created_at = now() - interval '31 minutes', submitted_at = now() - interval '31 minutes'")
      assert.deepEqual(await runSweep({ db: w.db }), { failedRows: 1, unsavedResults: 0 })
      const job = await w.job()
      assert.equal(job.state, "failed")
      assert.equal(job.reason, "abandoned")
      assert.equal(job.chargeUnits, 0)
      assert.equal(job.remoteJobId, w.ledger()[0], "the job id stays on the row")
    }))

  it("a done row whose save never ran gets not_saved abandoned", () =>
    scenario(async (w) => {
      assert.ok((await w.drive({ ...w.finishOnSubmit(), dieAfterRecord: ["poll-0"] })).died)
      assert.equal((await w.stages()).length, 0)
      await age(w, "finished_at = now() - interval '31 minutes'")
      assert.deepEqual(await runSweep({ db: w.db }), { failedRows: 0, unsavedResults: 1 })
      const [stage] = await w.stages()
      assert.equal(stage.save_state, "not_saved")
      assert.equal(stage.save_reason, "abandoned")
      assert.equal((await w.job()).chargeUnits, 1)
      const [o] = (await getRunStageOutcomes(w.db, OWNER, w.data.runId))!
      assert.equal((o.artifact as Obj).saveReason, "abandoned")
    }))

  it("a late replay of the abandoned run changes nothing: reserve returns the failed row, nothing is submitted or saved", () =>
    scenario(async (w) => {
      await w.drive({ dieAfterRecord: ["reserve"] })
      await age(w, "created_at = now() - interval '31 minutes'")
      assert.equal((await runSweep({ db: w.db })).failedRows, 1)
      const before = await w.job()
      const late = await w.drive({ ...w.finishOnSubmit() }, new Map())
      assert.equal(late.err, undefined)
      assert.deepEqual(late.out, { state: "failed", jobId: null, reason: "abandoned" })
      assert.deepEqual(late.ids, ["reserve"])
      assert.equal(w.ledger().length, 0)
      assert.deepEqual(await w.job(), before)
      assert.deepEqual(await ids(w), { manifests: [], rows: [], overlap: [], results: [] })
    }))

  it("a late write from a run the sweeper abandoned after its submit changes nothing: the late poll finds the row failed", () =>
    scenario(async (w) => {
      assert.ok((await w.drive({ dieAfterRecord: ["submit"] })).died)
      const [jobId] = w.ledger()
      await age(w, "created_at = now() - interval '31 minutes', submitted_at = now() - interval '31 minutes'")
      assert.equal((await runSweep({ db: w.db })).failedRows, 1)
      w.double.finish(jobId, { state: "done" })
      const late = await w.drive() // the same process state: reserve and submit memoized, poll-0 next
      assert.equal(late.err, undefined)
      assert.deepEqual(late.ids, ["poll-0"])
      assert.deepEqual(late.out, { state: "failed", jobId, reason: "abandoned" })
      const job = await w.job()
      assert.equal(job.state, "failed")
      assert.equal(job.reason, "abandoned")
      assert.equal(job.chargeUnits, 0)
      assert.equal(job.resultSha256, null)
      assert.deepEqual(await ids(w), { manifests: [], rows: [], overlap: [], results: [] })
    }))

  it("the sweep bounds are the contract's: 30 minutes, 100 rows", () => {
    assert.equal(SWEEP_AFTER_MS, 30 * 60 * 1000)
    assert.equal(SWEEP_BATCH_MAX, 100)
  })
})

describe("the functions and the event", () => {
  const inngest = new Inngest({ id: "test-008b", checkpointing: false })

  it("the job function: the event, retries, both concurrency limits, onFailure", async () => {
    const { db, close } = await newNeonHttpTestDb()
    try {
      const fn = createStage1JobFunction(inngest, () => ({ db }) as never) as unknown as { opts: Obj }
      assert.deepEqual(fn.opts.triggers, [{ event: STAGE1_JOB_EVENT }])
      assert.equal(fn.opts.retries, STEP_RETRIES)
      assert.equal(typeof fn.opts.onFailure, "function")
      const limits = fn.opts.concurrency as Obj[]
      assert.equal(limits.length, 2)
      assert.ok(limits.some((l) => l.limit === 1 && typeof l.key === "string"), "one step at a time per run, kind and round")
      assert.ok(limits.some((l) => l.limit === 1 && l.key === undefined), "and one overall: the reserve cap is exact only while this is 1")
    } finally {
      await close()
    }
  })

  const bad: [string, (d: Obj) => void][] = [
    ["top_k 101 for candidates", (d) => void (d.request.top_k = 101)],
    ["a missing ownerId", (d) => void delete d.ownerId],
    ["an empty ownerId", (d) => void (d.ownerId = "")],
    ["a stray field", (d) => void (d.extra = 1)],
    ["round 0", (d) => void (d.round = 0)],
  ]
  for (const [what, edit] of bad) {
    it(`the event is refused before any step: ${what}`, async () => {
      const { db, close } = await newNeonHttpTestDb()
      try {
        const fn = createStage1JobFunction(inngest, () => ({ db }) as never) as unknown as { fn: (ctx: Obj) => Promise<unknown> }
        const data: Obj = { ownerId: OWNER, runId: "11111111-2222-4333-8444-555555555555", round: 1, kind: "candidates", request: candidatesRequest() }
        edit(data)
        let steps = 0
        const step = { run: async () => void steps++, sleep: async () => void steps++ }
        await assert.rejects(fn.fn({ event: { name: STAGE1_JOB_EVENT, data }, step }), (err: unknown) => {
          assert.ok(err instanceof NonRetriableError, `NonRetriableError, got ${String(err)}`)
          return true
        })
        assert.equal(steps, 0)
      } finally {
        await close()
      }
    })
  }

  it("the event is refused for top_k 101 on the overlap kind too", async () => {
    const { db, close } = await newNeonHttpTestDb()
    try {
      const fn = createStage1JobFunction(inngest, () => ({ db }) as never) as unknown as { fn: (ctx: Obj) => Promise<unknown> }
      const data = { ownerId: OWNER, runId: "11111111-2222-4333-8444-555555555555", round: 1, kind: "treatment_overlap", request: { query: "x", top_k: 101 } }
      await assert.rejects(fn.fn({ event: { name: STAGE1_JOB_EVENT, data }, step: { run: async () => assert.fail("a step ran"), sleep: async () => {} } }), NonRetriableError)
    } finally {
      await close()
    }
  })

  it("a run is at most 2 + POLLS_MAX + 1 steps and POLLS_MAX - 1 sleeps (63 and 59)", () =>
    scenario(
      async (w) => {
        const run = await w.drive() // the job never finishes: the polls run out
        assert.equal(run.ids.filter((i) => i.startsWith("poll-")).length, w.deps.limits.pollsMax)
        assert.equal(run.out?.reason, "poll_deadline")
        assert.ok(2 + POLLS_MAX + 1 === 63)
      },
      { pollsMax: 3 }
    ))
})

// ---------------------------------------------------------------------------------------------------------------------
// The review-fix round (local://008b-fixes.md): S1, S2, S4 (the envelope with zero rows), S6, S8.

/** An AssertionError from the compare, as thrown or as the workflow hands it to Inngest (a NonRetriableError `internal_error: <message>`). */
const isAssertion = (err: unknown) => err instanceof AssertionError || (err instanceof NonRetriableError && err.message.startsWith("internal_error: "))

type AnyQuery = (...args: unknown[]) => Promise<unknown>

/** The process dies just before the save step, so the test can call saveStep itself. */
const stopBeforeSave = (w: World, result?: unknown) =>
  w.drive({
    ...w.finishOnSubmit(result),
    beforeRun: (id) => {
      if (id === "save") throw new Died("stop")
    },
  })

describe("S1 a stale first writer: a stage closed by a not_saved row with no job is not started again", () => {
  it("reserve refused (the cap), onFailure writes the no-job row; a second POST of the same key answers 409 stage_closed, sends nothing; GET works", () =>
    scenario(async (w) => {
      const other = await createRun(w.db, OWNER, "another", undefined, { approve: true })
      for (let round = 1; round <= 4; round++) await reserveStageJob(w.db, keyFor(other, "candidates", round), EPOCH, digestOf("candidates", candidatesRequest()), 100)
      const run = await w.drive()
      assert.ok(run.err instanceof Error)
      assert.equal(await w.onFailure(run.err), null)
      assert.equal(await getStageJob(w.db, w.key), null)
      assert.equal((await w.stages())[0].save_reason, "service_unavailable")
      // room again: only the closed stage, not the cap, can refuse now
      await w.db.execute(sql`update stage_jobs set state = 'failed', reason = 'service_unavailable', finished_at = now() where run_id = ${other}`)

      const sent: unknown[] = []
      const deps = { db: w.db, inFlightMax: 4, send: async (event: unknown) => void sent.push(event) }
      const body = JSON.stringify({ kind: "candidates", request: candidatesRequest() })
      const second = await handleStartStage1(deps as never, OWNER, w.data.runId, body)
      assert.equal(second.status, 409)
      assert.deepEqual(second.body, { error: "stage_closed", reason: "service_unavailable" })
      assert.equal(sent.length, 0, "no event")
      assert.equal(await getStageJob(w.db, w.key), null, "no run was started")
      assert.equal((await w.stages()).length, 1)

      const read = await handleReadStage1(w.db, OWNER, w.data.runId)
      assert.equal(read.status, 200)
      const [stage] = (read.body as Obj).stages
      assert.equal(stage.execution.state, "not_started")
      assert.equal(stage.artifact.saveReason, "service_unavailable")

      const overlap = await handleStartStage1(deps as never, OWNER, w.data.runId, JSON.stringify({ kind: "treatment_overlap", request: overlapRequest() }))
      assert.equal(overlap.status, 202, "the other kind is not closed")
    }))
})

describe("S2 saveStep compares what it wrote with what was read back", () => {
  /** After the statement that writes stage_results, change the stored side once (hashes recomputed so no earlier check can see it). */
  const tamper = (w: World, mutate: (query: PGlite["query"]) => Promise<number>) => {
    const original = w.pglite.query.bind(w.pglite) as PGlite["query"]
    const state = { done: false, changed: 0 }
    ;(w.pglite as Obj).query = async (...args: Parameters<PGlite["query"]>) => {
      const out = await (original as AnyQuery)(...args)
      if (!state.done && /insert\s+into\s+"?stage_results"?/i.test(String(args[0]))) {
        state.done = true
        state.changed = await mutate(original)
      }
      return out
    }
    return state
  }

  const rowEdit = (mutate: (row: Obj) => void) => async (q: PGlite["query"]) => {
    const [r] = (await q("select id, row from candidate_hypotheses")).rows as Obj[]
    const row = structuredClone(r.row)
    mutate(row)
    return (await q("update candidate_hypotheses set row = $1::jsonb, row_sha256 = $2 where id = $3", [JSON.stringify(row), sha256(canonical(row)), r.id])).affectedRows ?? 0
  }
  const manifestEdit = (mutate: (m: Obj) => void) => async (q: PGlite["query"]) => {
    const [r] = (await q("select id, manifest from run_manifests")).rows as Obj[]
    const m = structuredClone(r.manifest)
    mutate(m)
    return (await q("update run_manifests set manifest = $1::jsonb, manifest_sha256 = $2 where id = $3", [JSON.stringify(m), sha256(canonical(m)), r.id])).affectedRows ?? 0
  }
  const overlapEdit = (mutate: (rec: Obj) => void) => async (q: PGlite["query"]) => {
    const [r] = (await q("select id, record from overlap_records")).rows as Obj[]
    const rec = structuredClone(r.record)
    mutate(rec)
    const json = canonical(rec.result)
    rec.result_sha256 = sha256(json)
    rec.result_bytes = bytesOf(json)
    return (await q("update overlap_records set record = $1::jsonb, record_sha256 = $2 where id = $3", [JSON.stringify(rec), sha256(canonical(rec)), r.id])).affectedRows ?? 0
  }

  const cases: [string, Kind, (query: PGlite["query"]) => Promise<number>][] = [
    ["a stored candidate row", "candidates", rowEdit((r) => void (r.matrix.rank_in_disease = 7))],
    ["a stored manifest envelope field", "candidates", manifestEdit((m) => void (m.envelope.coverage.candidates.total = 1775))],
    ["a stored overlap result field", "treatment_overlap", overlapEdit((rec) => void (rec.result.rows[0].score += 0.000000001))],
    ["the stored overlap record's job_id", "treatment_overlap", overlapEdit((rec) => void (rec.job_id = "another-job"))],
    ["the stored overlap record's request", "treatment_overlap", overlapEdit((rec) => void (rec.request.top_k = 11))],
    ["the stored manifest's job_id", "candidates", manifestEdit((m) => void (m.job_id = "another-job"))],
    ["the stored manifest's request", "candidates", manifestEdit((m) => void (m.request.top_k = 7))],
  ]
  for (const [what, kind, mutate] of cases) {
    it(`${what}, changed between the write and the readback: saveStep throws AssertionError`, () =>
      scenario(
        async (w) => {
          const run = await stopBeforeSave(w)
          assert.ok(run.died)
          const [jobId] = w.ledger()
          const state = tamper(w, mutate)
          await assert.rejects(saveStep({ ...w.deps }, w.data, jobId), isAssertion)
          assert.ok(state.done && state.changed === 1, "the stand-in changed exactly one stored row after the write")
        },
        { kind }
      ))
  }

  it("without tampering the same path saves clean (the stand-in itself changes nothing)", () =>
    scenario(async (w) => {
      await stopBeforeSave(w)
      const state = tamper(w, async () => 0)
      assert.equal((await saveStep({ ...w.deps }, w.data, w.ledger()[0])).saveState, "saved")
      assert.ok(state.done)
    }))
})

describe("S4 the candidates envelope is compared even with zero rows (top_k 0)", () => {
  const zeroResult = () => {
    const result = clone(CAND_FIXTURE.result) as Obj
    result.candidates = []
    return result
  }
  const cases: [string, RegExp, (m: Obj) => void][] = [
    ["envelope.status", /envelope\.status/, (m) => void (m.envelope.status = "choose")],
    ["envelope.query", /envelope\.query/, (m) => void (m.envelope.query = "psoriasis")],
    ["envelope.disease.mondo_id", /disease\.mondo_id/, (m) => void (m.envelope.disease.mondo_id = "MONDO:0000001")],
    ["envelope.unscored_known[0].label", /unscored_known/, (m) => void (m.envelope.unscored_known[0].label = "known_negative")],
    ["envelope.txgnn_withheld", /txgnn_withheld/, (m) => void (m.envelope.txgnn_withheld = m.envelope.txgnn_withheld.slice(1))],
    ["request.top_k", /request\.top_k/, (m) => void (m.request.top_k = 5)],
  ]
  for (const [path, rule, mutate] of cases) {
    it(`a stored manifest ${path} edited after the write: saveStep throws, naming the path`, () =>
      scenario(
        async (w) => {
          const run = await stopBeforeSave(w, zeroResult())
          assert.ok(run.died)
          const q = w.pglite.query.bind(w.pglite) as PGlite["query"]
          let changed = 0
          ;(w.pglite as Obj).query = async (...args: Parameters<PGlite["query"]>) => {
            const out = await (q as AnyQuery)(...args)
            if (!changed && /insert\s+into\s+"?stage_results"?/i.test(String(args[0]))) {
              const [r] = (await q("select id, manifest from run_manifests")).rows as Obj[]
              const m = structuredClone(r.manifest)
              mutate(m)
              changed = (await q("update run_manifests set manifest = $1::jsonb, manifest_sha256 = $2 where id = $3", [JSON.stringify(m), sha256(canonical(m)), r.id])).affectedRows ?? 0
            }
            return out
          }
          await assert.rejects(saveStep({ ...w.deps }, w.data, w.ledger()[0]), (err: unknown) => {
            assert.ok(isAssertion(err), String(err))
            assert.match((err as Error).message, rule)
            return true
          })
          assert.equal(changed, 1, "the manifest was edited after the write")
          assert.equal(await count(w.db, "candidate_hypotheses"), 0, "zero rows: only the manifest could show it")
        },
        { request: { ...candidatesRequest(), top_k: 0 } }
      ))
  }
})

describe("S6 through the workflow: an artifact that failed the hash is `unverified`", () => {
  it("at save, the artifact changed after the commit: artifact_state unverified, no answer word", () =>
    scenario(async (w) => {
      await stopBeforeSave(w)
      const [jobId] = w.ledger()
      const changed = clone(CAND_FIXTURE.result) as Obj
      changed.candidates[0].matrix.rank_in_disease = 7
      w.double.rewrite(jobId, changed)
      const out = await saveStep({ ...w.deps }, w.data, jobId)
      assert.equal(out.saveReason, "artifact_mismatch")
      const [row] = await w.stages()
      assert.equal(row.artifact_state, "unverified")
      assert.equal(row.answer_status, null)
    }))
})

describe("S8 a transient database error is not a refusal", () => {
  it("the save statement throws once: saveStep rethrows, no stage_results row is left, and the retry then saves", () =>
    scenario(async (w) => {
      await stopBeforeSave(w)
      const [jobId] = w.ledger()
      const q = w.pglite.query.bind(w.pglite) as PGlite["query"]
      let thrownOnce = false
      ;(w.pglite as Obj).query = async (...args: Parameters<PGlite["query"]>) => {
        if (!thrownOnce && /insert\s+into\s+"?stage_results"?/i.test(String(args[0]))) {
          thrownOnce = true
          throw new Error("transient-db-failure")
        }
        return (q as AnyQuery)(...args)
      }
      const err = await saveStep({ ...w.deps }, w.data, jobId).then(
        () => assert.fail("saveStep swallowed the database error"),
        (e: unknown) => e
      )
      assert.ok(thrownOnce)
      assert.match(pgText(err), /transient-db-failure/)
      assert.equal((await w.stages()).length, 0, "no stage_results row: not a record_refused")
      assert.equal((await saveStep({ ...w.deps }, w.data, jobId)).saveState, "saved")
    }))
})
