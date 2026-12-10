// 008c: the stage 1 workflow with the spend gate, through lib/stage1-job-workflow.ts's `runStage1Job` with step
// stand-ins that behave as Inngest does (a failing body is retried STEP_RETRIES times unless NonRetriableError; a
// completed step's output is memoized; a process death leaves the memo as it was), against PGlite behind the
// neon-http stand-in and the stage 1 double. Every test uses a NON-ZERO `stage1PriceMicrousd`: today's pinned price
// is 0, so only a non-zero price shows that the money moves. Failure cases: (4) a cancel between reserve and
// dispatch for a stage 1 submit, (4c) a cancel while a stage 1 job is submitted and polling, and after the `done`
// commit; (5) a charge for work that ends without a commit; (6) replays; (3), (7) and (8) the refusals at submit;
// (9) a cancel keeps a finished stage readable. A cancel and a limit are outcomes the function RETURNS: nothing is
// thrown, `onFailure` never runs and nothing is reported. Errors that cross Inngest's serializer go through its own
// serializeError. Written from the contract without reading the implementation.

import assert from "node:assert/strict"
import { afterEach, beforeEach, describe, it } from "node:test"
import { NonRetriableError, StepError, serializeError } from "inngest"
import { sql } from "drizzle-orm"

import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import { getRunOverlapRecord } from "../lib/overlap-records"
import {
  STEP_RETRIES,
  failStep,
  runStage1Job,
  runSweep,
  type Stage1JobEventData,
  type WorkflowDeps,
  type WorkflowSteps,
} from "../lib/stage1-job-workflow"
import { cancelRun, dispatchSpend, getRunBudget, reserveSpend } from "../lib/spend"
import {
  SWEEP_AFTER_MS,
  failStageJob,
  getStageJob,
  haltStageJob,
  reserveStageJob,
  settleStageSpend,
  type StageJobKey,
} from "../lib/stage-jobs"
import { STAGE1_SOURCE_PINS } from "../lib/stage-results"
import { newNeonHttpTestDb } from "./_neon-http"
import { type Kind, type Stage1Double, startStage1Double } from "./_stage1-double"
import { CAND_FIXTURE, WEB_PIN, candidatesRequest, keyFor, overlapRequest, rowsOf, type Obj } from "./_stage1-results"
import { OWNER, captureConsole, counters, exec, ledgerSums, makeRun, newSpendDb, reservationByKey, reservationsOf, runRow, type Captured } from "./_spend"
import { setDb } from "../lib/db"

/** A non-zero price (µUSD): the money path runs, though the pinned price today is 0. */
const PRICE = 250_000
const NOW = new Date("2026-12-10T12:00:00.000Z")
const ZERO = { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: 0, tokens: 0, in_flight: 0, overrun_microusd: 0 }

class Died extends Error {}

interface Hooks {
  beforeRun?: (id: string) => unknown
  afterRun?: (id: string, out: unknown) => unknown
  dieBeforeRecord?: string[]
}

interface World {
  db: Db
  double: Stage1Double
  deps: WorkflowDeps
  data: Stage1JobEventData
  kind: Kind
  runId: string
  key: StageJobKey
  /** The reservation key of the stage's submit: `<step>:<round>:submit`. */
  spendKey: string
  memo: Map<string, unknown>
  drive: (hooks?: Hooks, memo?: Map<string, unknown>) => Promise<{ out?: Obj; err?: unknown; died: boolean; ids: string[] }>
  finishOnSubmit: () => Hooks
  job: () => Promise<NonNullable<Awaited<ReturnType<typeof getStageJob>>>>
  jobsPosted: () => number
  statusReads: () => number
  /** The ledger of the double: the jobs the worker accepted. */
  ledger: () => string[]
  hook: { before: ((sql: string, params: unknown[]) => void | Promise<void>) | null }
  counter: { calls: number }
  log: Captured
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
/** The error as Inngest hands it to onFailure: serialized, parsed back, wrapped in a StepError. */
const viaInngest = (err: unknown) => new StepError("step", JSON.parse(JSON.stringify(serializeError(err))))

let log: Captured
beforeEach(() => {
  log = captureConsole()
  delete process.env.MAX_SPEND_MICROUSD_PER_RUN
  delete process.env.MAX_TOKENS_PER_RUN
})
afterEach(() => {
  log.restore()
  delete process.env.MAX_SPEND_MICROUSD_PER_RUN
  delete process.env.MAX_TOKENS_PER_RUN
})

async function scenario(
  fn: (w: World) => Promise<void>,
  opts: { kind?: Kind; approve?: boolean; pollsMax?: number } = {}
): Promise<void> {
  const kind = opts.kind ?? "candidates"
  const { db, hook, counter, close } = await newNeonHttpTestDb()
  setDb(db)
  const double = await startStage1Double()
  try {
    const runId = await makeRun(db, { approve: opts.approve ?? true })
    const request = kind === "candidates" ? candidatesRequest() : overlapRequest()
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
      stage1PriceMicrousd: PRICE,
    }
    const key = keyFor(runId, kind)
    const memo = new Map<string, unknown>()

    const steps = (hooks: Hooks, m: Map<string, unknown>, ids: string[]): WorkflowSteps => {
      const died = new Set<string>()
      return {
        run: async <T>(id: string, body: () => Promise<T>): Promise<T> => {
          if (m.has(id)) return clone(m.get(id)) as T
          await hooks.beforeRun?.(id)
          let last: unknown
          for (let attempt = 0; attempt <= STEP_RETRIES; attempt++) {
            ids.push(id)
            try {
              const out = clone(await body())
              if (hooks.dieBeforeRecord?.includes(id) && !died.has(id)) {
                died.add(id)
                throw new Died(id)
              }
              m.set(id, out)
              await hooks.afterRun?.(id, out)
              return out
            } catch (err) {
              if (err instanceof Died || err instanceof NonRetriableError) throw err
              last = err
            }
          }
          throw last
        },
        sleep: async (id: string) => {
          if (m.has(id)) return
          ids.push(id)
          m.set(id, true)
        },
      }
    }

    const world: World = {
      db,
      double,
      deps,
      data,
      kind,
      runId,
      key,
      spendKey: `${key.step}:1:submit`,
      memo,
      hook,
      counter,
      log,
      drive: async (hooks = {}, m = memo) => {
        const ids: string[] = []
        try {
          const { epoch: _epoch, ...out } = (await runStage1Job(steps(hooks, m, ids), { ...deps }, world.data)) as Obj
          return { out, died: false, ids }
        } catch (err) {
          return { err, died: err instanceof Died, ids }
        }
      },
      finishOnSubmit: () => ({
        afterRun: (id) => {
          if (id === "submit") double.finish(double.ledger().at(-1)!.jobId, { state: "done" })
        },
      }),
      job: async () => {
        const row = await getStageJob(db, key)
        assert.ok(row, "the stage job row exists")
        return row
      },
      jobsPosted: () => double.calls().filter((c) => c.method === "POST" && c.path.startsWith("/v1/jobs")).length,
      statusReads: () => double.calls().filter((c) => c.method === "GET" && /^\/v1\/jobs\/[^/]+$/.test(c.path)).length,
      ledger: () => double.ledger().filter((e) => e.key === `${runId.toLowerCase()}:${key.step}:1`).map((e) => e.jobId),
    }
    await fn(world)
  } finally {
    await double.close()
    hook.before = null
    setDb(null)
    await close()
  }
}

/** A stop or a cancel is returned, never thrown, and never reported (onFailure never runs). */
function assertReturnedNotFailed(run: { err?: unknown; died: boolean }, w: World) {
  assert.equal(run.err, undefined, "nothing is thrown: Inngest would show the function Completed")
  assert.equal(run.died, false)
  assert.deepEqual(w.log.calls.filter((c) => c.level === "error"), [], "nothing is reported with reportError")
}

const stageOf = async (w: World, step = w.key.step) => (await getRunBudget(w.db, OWNER, w.runId))!.stages.find((s) => s.step === step)!

/** Cancel the run just before the next statement that touches the spend ledger after the first (reserve) one. */
function cancelBeforeDispatch(w: World) {
  let n = 0
  w.hook.before = async (statement) => {
    if (!/spend_reservations/i.test(statement)) return
    n++
    if (n === 2) {
      w.hook.before = null
      await cancelRun(w.db, OWNER, w.runId)
    }
  }
}

describe("the paid path of a stage 1 job: reserve, dispatch, POST, commit settles measured at the price", () => {
  for (const kind of ["candidates", "treatment_overlap"] as const) {
    it(`${kind}: a done job is saved and settled \`measured\` at the price; the partial result shows the stage completed with its artifacts and the actual against the estimate`, () =>
      scenario(
        async (w) => {
          const run = await w.drive(w.finishOnSubmit())
          assertReturnedNotFailed(run, w)
          assert.equal(run.out?.state, "done")
          assert.equal(run.out?.saveState, "saved")
          const row = await reservationByKey(w.db, w.runId, w.spendKey)
          assert.equal(row?.kind, "stage1")
          assert.equal(row?.state, "settled")
          assert.equal(row?.basis, "measured")
          assert.equal(row?.estimate_microusd, PRICE)
          assert.equal(row?.actual_microusd, PRICE, "a done row settles at the price (the charge the commit made)")
          assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
          assert.equal((await w.job()).chargeUnits, 1)
          assert.equal(w.ledger().length, 1)
          const stage = await stageOf(w)
          assert.equal(stage.state, "completed")
          assert.equal(stage.actual_microusd, PRICE)
          // estimated: what the run expected for the stage (the estimate) or what the reservation held; actual: what the ledger charged
          const planned = (await runRow(w.db, w.runId)).estimate.stages.find((e: { step: string }) => e.step === w.key.step)
          assert.ok([PRICE, planned.microusd_expected].includes(stage.estimated_microusd), `estimated ${stage.estimated_microusd}`)
          assert.ok(stage.artifacts.some((a) => a.stageResultId), "the saved stage result")
          if (kind === "candidates") assert.ok(stage.artifacts.some((a) => a.manifestId))
          else assert.ok(stage.artifacts.some((a) => a.overlapRecordId))
        },
        { kind }
      ))
  }
})

describe("(4) a cancel between reserve and dispatch for a stage 1 submit", () => {
  it("dispatch refuses: the reservation is released, no POST is sent (the double's ledger holds no job), the row ends `cancelled` (no reason) and the function returns Completed", async () => {
    await scenario(async (w) => {
      // reserve (the step) runs first; the cancel commits between the submit's reserve and its dispatch
      const run = await w.drive({
        afterRun: (id) => {
          if (id === "reserve") cancelBeforeDispatch(w)
        },
      })
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled")
      assert.equal(run.out?.reason, null)
      assert.equal(w.jobsPosted(), 0, "no POST: the worker's ledger holds no job")
      assert.deepEqual(w.ledger(), [])
      const job = await w.job()
      assert.equal(job.state, "cancelled")
      assert.equal(job.reason, null)
      assert.ok(job.finishedAt, "finished_at is set for a cancelled row")
      assert.equal(job.chargeUnits, 0)
      assert.equal(job.remoteJobId, null)
      for (const r of await reservationsOf(w.db, w.runId)) assert.equal(r.state, "released", "nothing was sent, so nothing is charged")
      assert.deepEqual(await counters(w.db, w.runId), ZERO)
      assert.equal((await runRow(w.db, w.runId)).stop_reason, "cancelled")
      assert.equal(await stageResults(w), 0, "no result or record is written for a cancelled stage")
      const stage = await stageOf(w)
      assert.equal(stage.state, "cancelled")
      assert.equal(stage.actual_microusd, 0)
    })
  })

  it("a cancel before the submit step starts (at the step boundary) ends the same way: the submit step returns cancelled and POSTs nothing", async () => {
    await scenario(async (w) => {
      const run = await w.drive({ afterRun: async (id) => void (id === "reserve" && (await cancelRun(w.db, OWNER, w.runId))) })
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled")
      assert.equal(w.jobsPosted(), 0)
      assert.equal((await w.job()).state, "cancelled")
      assert.equal(run.ids.includes("save"), false)
      assert.equal(run.ids.some((id) => id.startsWith("poll")), false, "no poll after a cancel")
      assert.deepEqual(await counters(w.db, w.runId), ZERO)
    })
  })

  it("a run cancelled before `reserve` inserted a row writes no row at all: the partial result lists the stage not_started with reason cancelled", async () => {
    await scenario(async (w) => {
      await cancelRun(w.db, OWNER, w.runId)
      const run = await w.drive()
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled")
      assert.equal(await getStageJob(w.db, w.key), null, "no stage_jobs row")
      assert.equal(w.jobsPosted(), 0)
      assert.equal(await stageResults(w), 0)
      const stage = await stageOf(w)
      assert.equal(stage.state, "not_started")
      assert.equal(stage.reason, "cancelled")
    })
  })
})

describe("(4c) a cancel while a stage 1 job is submitted and polling", () => {
  it("the next step ends the run: row `cancelled` (no reason), the function returns Completed, nothing is read or saved, the worker's job is never read, and the settlement charges it at the estimate", async () => {
    await scenario(async (w) => {
      const polled: number[] = []
      const run = await w.drive({
        afterRun: async (id) => {
          if (id !== "submit") return
          assert.equal(w.ledger().length, 1, "the worker accepted the job")
          polled.push(w.statusReads())
          await cancelRun(w.db, OWNER, w.runId)
        },
      })
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled")
      assert.equal(run.out?.reason, null)
      assert.deepEqual(run.ids, ["reserve", "submit", "poll-0"], "no further poll, no save")
      assert.equal(w.statusReads(), polled[0], "the cancelled run read nothing more from the worker: the job is never read")
      const job = await w.job()
      assert.equal(job.state, "cancelled")
      assert.equal(job.reason, null)
      assert.equal(job.remoteJobId, w.ledger()[0], "the worker's job id stays on the row: the money may be for a job nobody read")
      assert.equal(job.chargeUnits, 0)
      assert.equal(job.resultSha256, null)
      assert.equal(await stageResults(w), 0, "no result or record is written for it")
      assert.equal((await getRunCandidates(w.db, OWNER, w.runId))?.length, 0)
      const reservation = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(reservation?.state, "settled")
      assert.equal(reservation?.basis, "estimate_unconfirmed")
      assert.equal(reservation?.actual_microusd, PRICE, "charged at the estimate: the service may hold a job nobody committed")
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
      assert.deepEqual(await ledgerSums(w.db, w.runId), { reserved_microusd: 0, reserved_tokens: 0, spent_microusd: PRICE, tokens: 0, in_flight: 0 })
      const stage = await stageOf(w)
      assert.equal(stage.state, "cancelled")
      assert.equal(stage.actual_microusd, PRICE)
      assert.deepEqual(stage.artifacts, [])
    })
  })

  it("a cancel while the job is still running at a LATER poll ends at the next poll, after earlier polls found it unfinished", () =>
    scenario(
      async (w) => {
        const run = await w.drive({
          afterRun: async (id) => {
            if (id === "poll-1") await cancelRun(w.db, OWNER, w.runId)
          },
        })
        assertReturnedNotFailed(run, w)
        assert.equal(run.out?.state, "cancelled")
        assert.equal(run.ids.filter((id) => id.startsWith("poll")).at(-1), "poll-2", "poll-2 saw the cancel and read nothing")
        assert.equal(run.ids.includes("save"), false)
        assert.equal((await reservationByKey(w.db, w.runId, w.spendKey))?.basis, "estimate_unconfirmed")
      },
      { pollsMax: 10 }
    ))

  it("the same cancel AFTER the `done` commit and BEFORE `save`: the stage is saved and kept, and the charge is the measured one", async () => {
    await scenario(async (w) => {
      const finish = w.finishOnSubmit()
      const run = await w.drive({
        afterRun: async (id, out) => {
          await finish.afterRun?.(id, out)
          if (id === "poll-0") await cancelRun(w.db, OWNER, w.runId) // poll-0 committed `done`
        },
      })
      assertReturnedNotFailed(run, w)
      assert.deepEqual(run.ids, ["reserve", "submit", "poll-0", "save"], "the save step runs: a finished stage is one free statement")
      assert.equal(run.out?.state, "done")
      assert.equal(run.out?.saveState, "saved")
      assert.equal((await w.job()).state, "done")
      assert.equal((await getRunCandidates(w.db, OWNER, w.runId))?.length, 1, "the finished stage's candidates are kept")
      const reservation = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(reservation?.basis, "measured")
      assert.equal(reservation?.actual_microusd, PRICE)
      const budget = (await getRunBudget(w.db, OWNER, w.runId))!
      assert.equal(budget.status, "cancelled")
      assert.equal(budget.stop?.reason, "cancelled")
      assert.equal(budget.stages.find((s) => s.step === w.key.step)?.state, "completed")
    })
  })
})

describe("(9) a cancel keeps what had finished", () => {
  it("candidates saved by a completed stage stay readable after the run is cancelled, and a second cancel changes nothing", async () => {
    await scenario(async (w) => {
      await w.drive(w.finishOnSubmit())
      const before = await getRunCandidates(w.db, OWNER, w.runId)
      assert.equal(before?.length, 1)
      assert.equal((await cancelRun(w.db, OWNER, w.runId)).result, "cancelled")
      assert.deepEqual(await getRunCandidates(w.db, OWNER, w.runId), before)
      const row = await runRow(w.db, w.runId)
      assert.equal((await cancelRun(w.db, OWNER, w.runId)).result, "already_cancelled")
      assert.deepEqual(await runRow(w.db, w.runId), row)
      assert.equal((await w.job()).state, "done", "a done row is never rewritten by a cancel")
      const stage = await stageOf(w)
      assert.equal(stage.state, "completed")
      assert.ok(stage.artifacts.length > 0)
    })
  })

  it("an overlap record stays readable the same way", async () => {
    await scenario(
      async (w) => {
        await w.drive(w.finishOnSubmit())
        await cancelRun(w.db, OWNER, w.runId)
        assert.equal((await getRunOverlapRecord(w.db, OWNER, w.runId))?.length, 1)
      },
      { kind: "treatment_overlap" }
    )
  })
})

describe("(3), (7), (8) refusals around the stage 1 submit: a stop is returned, never a failure, and no POST is sent", () => {
  /** The stage ended without a job: the outcome is `stopped`, nothing was posted, nothing is charged or saved. */
  async function assertStoppedWithoutJob(w: World, run: { out?: Obj; err?: unknown; died: boolean }, reason: string) {
    assertReturnedNotFailed(run, w)
    assert.equal(run.out?.state, "stopped")
    assert.equal(run.out?.reason, reason)
    assert.equal(w.jobsPosted(), 0, "no POST: the worker's ledger holds no job")
    assert.deepEqual(w.ledger(), [])
    assert.equal(await stageResults(w), 0)
    assert.deepEqual(await counters(w.db, w.runId), ZERO)
    const stage = await stageOf(w)
    assert.equal(stage.actual_microusd, 0)
    return stage
  }
  /** Stopped at the submit: a row exists and says `stopped` with the stop's word. */
  async function assertStoppedRow(w: World, run: { out?: Obj; err?: unknown; died: boolean }, reason: string) {
    const stage = await assertStoppedWithoutJob(w, run, reason)
    const job = await w.job()
    assert.equal(job.state, "stopped")
    assert.equal(job.reason, reason)
    assert.ok(job.finishedAt)
    assert.equal(job.chargeUnits, 0)
    assert.equal(stage.state, "stopped")
    assert.equal(stage.reason, reason)
  }
  /**
   * A run already stopped when the stage starts: either `reserve` wrote no row and the partial result lists the stage not_started with
   * the stop's reason, or the row was written and ended `stopped` with that reason at the submit. Never a failure, never a POST.
   */
  async function assertStoppedBeforeRow(w: World, run: { out?: Obj; err?: unknown; died: boolean }, reason: string) {
    if ((await getStageJob(w.db, w.key)) !== null) return assertStoppedRow(w, run, reason)
    const stage = await assertStoppedWithoutJob(w, run, reason)
    assert.equal(stage.state, "not_started")
    assert.equal(stage.reason, reason)
  }

  it("budget exhausted (the price does not fit the ceiling): stopped budget_exhausted", () =>
    scenario(async (w) => {
      process.env.MAX_SPEND_MICROUSD_PER_RUN = String(PRICE - 1)
      const run = await w.drive()
      assert.equal((await runRow(w.db, w.runId)).stop_reason, "budget_exhausted")
      // the run's ceiling is first met at the submit's reserve, or earlier: either way no POST and no failure
      if ((await getStageJob(w.db, w.key)) === null) await assertStoppedBeforeRow(w, run, "budget_exhausted")
      else await assertStoppedRow(w, run, "budget_exhausted")
    }))

  it("a deadline that passed before the stage started: stopped deadline (no row, or a stopped row), no POST", () =>
    scenario(async (w) => {
      await exec(w.db, `update runs set deadline_at = now() - interval '1 second' where id = '${w.runId}'`)
      await assertStoppedBeforeRow(w, await w.drive(), "deadline")
      assert.equal((await runRow(w.db, w.runId)).stop_reason, "deadline")
    }))

  it("a deadline that passes between reserve and submit: the submit's reserve refuses, the row ends stopped deadline, and no POST is sent", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: async (id) => {
          if (id === "reserve") await exec(w.db, `update runs set deadline_at = now() - interval '1 second' where id = '${w.runId}'`)
        },
      })
      await assertStoppedRow(w, run, "deadline")
    }))

  it("an unapproved run: stopped approval_required (no row, or a stopped row), no POST", () =>
    scenario(async (w) => assertStoppedBeforeRow(w, await w.drive(), "approval_required"), { approve: false }))
})

describe("(5) a charge for work that ends without a commit", () => {
  /** The reservation is charged at the estimate, whatever the failure word: the service may hold a job nobody committed. */
  async function assertChargedAtEstimate(w: World) {
    const r = await reservationByKey(w.db, w.runId, w.spendKey)
    assert.equal(r?.state, "settled")
    assert.equal(r?.basis, "estimate_unconfirmed")
    assert.equal(r?.actual_microusd, PRICE)
    assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
    assert.equal((await w.job()).chargeUnits, 0, "stage_jobs.charge_units stays 1 only for a done row: the money lives in the ledger")
  }

  it("a job the worker accepted and then forgot (job_forgotten): charged at the estimate, the row keeps the worker's job id", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: (id) => {
          if (id === "submit") w.double.evict(w.ledger()[0])
        },
      })
      assert.equal(run.out?.state, "failed")
      assert.equal(run.out?.reason, "job_forgotten")
      assert.equal((await w.job()).remoteJobId, w.ledger()[0])
      await assertChargedAtEstimate(w)
    }))

  it("a job still running past the poll deadline (poll_deadline): charged at the estimate", () =>
    scenario(
      async (w) => {
        const run = await w.drive()
        assert.equal(run.out?.state, "failed")
        assert.equal(run.out?.reason, "poll_deadline")
        await assertChargedAtEstimate(w)
      },
      { pollsMax: 2 }
    ))

  it("a job the worker failed (job_failed): charged at the estimate", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: (id) => {
          if (id === "submit") w.double.finish(w.ledger()[0], { state: "failed", error: { code: "runner_error", exception: "ValueError" } })
        },
      })
      assert.equal(run.out?.state, "failed", String(run.err))
      assert.equal(run.out?.reason, "job_failed")
      await assertChargedAtEstimate(w)
    }))

  it("a step that ends in onFailure after the submit (an error crossing Inngest's serializer): failStep settles the dispatched submit at the estimate", () =>
    scenario(async (w) => {
      // the process dies in poll-0 for good: Inngest retries run out and calls onFailure with the serialized error
      const run = await w.drive({
        beforeRun: (id) => {
          if (id === "poll-0") throw new NonRetriableError("internal_error: a bug in the poll")
        },
      })
      assert.ok(run.err instanceof NonRetriableError)
      const failed = await failStep({ ...w.deps }, w.data, viaInngest(run.err))
      assert.equal(failed?.state, "failed")
      assert.equal(failed?.reason, "internal_error")
      await assertChargedAtEstimate(w)
    }))

  it("a crash between dispatch and settle: the row is failed by the sweeper's transition and the sweeper settles the dispatched reservation at the estimate", () =>
    scenario(async (w) => {
      await w.drive({ dieBeforeRecord: ["submit"] }) // POST sent, the process died before Inngest recorded the step
      assert.equal((await reservationByKey(w.db, w.runId, w.spendKey))?.state, "dispatched")
      // the row fails (abandoned) with no settlement: the crash window
      await failStageJob(w.db, w.key, "abandoned")
      assert.equal((await reservationByKey(w.db, w.runId, w.spendKey))?.state, "dispatched")
      const minutes = SWEEP_AFTER_MS / 60_000 + 5
      await exec(w.db, `update spend_reservations set created_at = now() - interval '${minutes} minutes', dispatched_at = now() - interval '${minutes} minutes' where run_id = '${w.runId}'`)
      await runSweep({ db: w.db })
      await assertChargedAtEstimate(w)
    }))

  it("epoch_changed (the worker restarted before the submit): the row fails epoch_changed and the reservation is RELEASED at 0, not charged", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: (id) => {
          if (id === "reserve") w.double.restart()
        },
      })
      assert.equal(run.out?.state, "failed")
      assert.equal(run.out?.reason, "epoch_changed")
      const r = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(r?.state, "released", JSON.stringify(r))
      assert.equal(r?.basis, "released")
      assert.equal(r?.actual_microusd, null)
      assert.deepEqual(await counters(w.db, w.runId), ZERO)
    }))

  it("settleStageSpend needs a terminal row: on a submitted row it changes nothing; once the row ends it settles at the estimate in one statement, and a second call changes nothing", () =>
    scenario(async (w) => {
      await w.drive({ dieBeforeRecord: ["submit"] })
      const open = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(open?.state, "dispatched")
      await settleStageSpend(w.db, w.key, PRICE).catch(() => undefined)
      assert.deepEqual(await reservationByKey(w.db, w.runId, w.spendKey), open, "a non-terminal row settles nothing")
      await failStageJob(w.db, w.key, "job_failed")
      const before = w.counter.calls
      await settleStageSpend(w.db, w.key, PRICE)
      assert.equal(w.counter.calls - before, 1, "one statement")
      await assertChargedAtEstimate(w)
      const settled = await reservationByKey(w.db, w.runId, w.spendKey)
      await settleStageSpend(w.db, w.key, PRICE)
      assert.deepEqual(await reservationByKey(w.db, w.runId, w.spendKey), settled)
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
    }))
})

describe("(6) replays: a step re-run from its start charges once", () => {
  it("the submit step dies after the POST and before Inngest records it: the new process reserves again (a replay), the worker still holds one job, one reservation, one charge when it commits", () =>
    scenario(async (w) => {
      const first = await w.drive({ dieBeforeRecord: ["submit"] })
      assert.ok(first.died)
      const second = await w.drive(w.finishOnSubmit())
      assert.equal(second.err, undefined)
      assert.equal(second.out?.state, "done")
      assert.equal(w.ledger().length, 1, "one remote job")
      const rows = await reservationsOf(w.db, w.runId)
      assert.equal(rows.length, 1, "one reservation")
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
      assert.equal((await reservationByKey(w.db, w.runId, w.spendKey))?.basis, "measured")
    }))

  it("the whole function replayed from nothing after the stage finished: no second reservation, no second charge", () =>
    scenario(async (w) => {
      await w.drive(w.finishOnSubmit())
      const again = await w.drive({}, new Map())
      assert.equal(again.err, undefined)
      assert.equal(again.out?.state, "done")
      assert.equal((await reservationsOf(w.db, w.runId)).length, 1)
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
      assert.equal(w.ledger().length, 1)
    }))

  it("a cancelled stage replayed from its start returns cancelled again and changes nothing", () =>
    scenario(async (w) => {
      await w.drive({
        afterRun: async (id) => void (id === "submit" && (await cancelRun(w.db, OWNER, w.runId))),
      })
      const rowBefore = await w.job()
      const ledgerBefore = await reservationsOf(w.db, w.runId)
      const again = await w.drive({}, new Map())
      assertReturnedNotFailed(again, w)
      assert.equal(again.out?.state, "cancelled")
      assert.deepEqual(await w.job(), rowBefore)
      assert.deepEqual(await reservationsOf(w.db, w.runId), ledgerBefore)
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
    }))
})

describe("haltStageJob: a cancelled or stopped row, for a non-terminal row only", () => {
  const withRow = async (fn: (w: { db: Db; key: StageJobKey }) => Promise<void>) => {
    const { db, close } = await newNeonHttpTestDb()
    try {
      const runId = await makeRun(db)
      const key = keyFor(runId, "candidates")
      assert.ok(await reserveStageJob(db, key, "epoch-1", "a".repeat(64), 4))
      await fn({ db, key })
    } finally {
      await close()
    }
  }

  it("halts a reserved row `cancelled` (no reason) or `stopped` (with the stop's word), and a second halt changes nothing (null)", () =>
    withRow(async ({ db, key }) => {
      const cancelled = await haltStageJob(db, key, { state: "cancelled" })
      assert.equal(cancelled?.state, "cancelled")
      assert.equal(cancelled?.reason, null)
      assert.ok(cancelled?.finishedAt)
      const again = await haltStageJob(db, key, { state: "stopped", reason: "deadline" })
      assert.ok(again === null || again.state === "cancelled", "a terminal row is never rewritten (null, or the row as it was)")
      const stored = await getStageJob(db, key)
      assert.equal(stored?.state, "cancelled")
      assert.equal(stored?.reason, null)
      assert.equal(stored?.finishedAt?.getTime(), cancelled?.finishedAt?.getTime())
    }))

  it("a stop carries one of deadline, budget_exhausted, approval_required, and nothing else", () =>
    withRow(async ({ db, key }) => {
      await assert.rejects(haltStageJob(db, key, { state: "stopped", reason: "job_failed" as "deadline" }))
      assert.equal((await getStageJob(db, key))?.state, "reserved", "a refused halt leaves the row as it was")
      const stopped = await haltStageJob(db, key, { state: "stopped", reason: "budget_exhausted" })
      assert.equal(stopped?.state, "stopped")
      assert.equal(stopped?.reason, "budget_exhausted")
    }))

  it("a done row is not halted by a cancel (its result was committed and paid for)", async () => {
    await scenario(async (w) => {
      await w.drive(w.finishOnSubmit())
      const halted = await haltStageJob(w.db, w.key, { state: "cancelled" })
      assert.ok(halted === null || halted.state === "done")
      assert.equal((await w.job()).state, "done")
    })
  })
})

async function stageResults(w: World): Promise<number> {
  const [row] = await rowsOf<{ n: number }>(w.db, sql`select (
      (select count(*) from stage_results where run_id = ${w.runId})
    + (select count(*) from run_manifests where run_id = ${w.runId})
    + (select count(*) from overlap_records where run_id = ${w.runId}))::int as n`)
  return Number(row.n)
}

// ---------------------------------------------------------------------------------------------------------------------
// 008c review round (local://008c-fixes.md): A2, A7, B2, B9.

describe("A2: a cancel that commits while the submit's dispatch waits is a cancel, never a deadline stop", () => {
  it("dispatch refuses on the deadline, the cancel commits before the fresh read that names the reason: the row ends `cancelled` (no reason), no POST", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: (id) => {
          if (id !== "reserve") return
          let n = 0
          let armed = false
          w.hook.before = async (statement) => {
            if (armed) {
              armed = false
              w.hook.before = null
              await cancelRun(w.db, OWNER, w.runId)
              return
            }
            if (!/spend_reservations/i.test(statement)) return
            if (++n === 2) {
              await exec(w.db, `update runs set deadline_at = now() - interval '1 second' where id = '${w.runId}'`)
              armed = true
            }
          }
        },
      })
      w.hook.before = null
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled", JSON.stringify(run.out))
      const job = await w.job()
      assert.equal(job.state, "cancelled")
      assert.equal(job.reason, null)
      assert.equal(w.jobsPosted(), 0)
      for (const r of await reservationsOf(w.db, w.runId)) assert.equal(r.state, "released")
      assert.deepEqual(await counters(w.db, w.runId), ZERO)
    }))
})

describe("A7: a halted row found terminal on replay still settles the dispatched reservation", () => {
  it("the settle fails once after the row was written `cancelled`: the step's retry settles at the estimate and reserved_microusd returns to 0", () =>
    scenario(async (w) => {
      const run = await w.drive({
        afterRun: async (id) => {
          if (id !== "submit") return
          await cancelRun(w.db, OWNER, w.runId)
          // the poll step writes the row `cancelled`; the first ledger statement after that is its settlement: it fails once
          let failed = false
          w.hook.before = async (statement) => {
            if (!failed && /spend_reservations/i.test(statement)) {
              failed = true
              w.hook.before = null
              throw new Error("database went away during the settlement")
            }
          }
        },
      })
      w.hook.before = null
      assertReturnedNotFailed(run, w)
      assert.equal(run.out?.state, "cancelled")
      assert.equal((await w.job()).state, "cancelled")
      assert.ok(run.ids.filter((id) => id.startsWith("poll")).length >= 2, `the poll step was retried after the failed settlement: ${run.ids.join(",")}`)
      const r = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(r?.state, "settled", "never left dispatched for the sweeper")
      assert.equal(r?.basis, "estimate_unconfirmed")
      assert.equal(r?.actual_microusd, PRICE)
      assert.deepEqual(await counters(w.db, w.runId), { ...ZERO, spent_microusd: PRICE })
    }))
})

describe("B9: the replay of a submit after a cancel sends no POST", () => {
  it("the first submit sent its POST and the process died; the run is cancelled; the replayed submit step returns cancelled and the worker still holds exactly one job", () =>
    scenario(async (w) => {
      const first = await w.drive({ dieBeforeRecord: ["submit"] })
      assert.ok(first.died)
      assert.equal(w.jobsPosted(), 1)
      await cancelRun(w.db, OWNER, w.runId)
      const again = await w.drive()
      assertReturnedNotFailed(again, w)
      assert.equal(again.out?.state, "cancelled")
      assert.equal(w.jobsPosted(), 1, "no second POST after the cancel")
      assert.equal(w.ledger().length, 1)
      const r = await reservationByKey(w.db, w.runId, w.spendKey)
      assert.equal(r?.state, "settled")
      assert.equal(r?.basis, "estimate_unconfirmed")
    }))
})

describe("B2: the sweeper settles every kind of stale reservation, not only stage 1's", () => {
  it("runSweep settles a dispatched llm, exa and dock reservation older than SWEEP_AFTER_MS at its estimate (estimate_unconfirmed) and releases a stale reserved one", async () => {
    const w = await newSpendDb()
    try {
      const runId = await makeRun(w.db)
      const keys = { llm: "sweep-llm", exa: "sweep-exa", dock: "sweep-dock" } as const
      for (const [kind, key] of Object.entries(keys)) {
        await reserveSpend(w.db, { runId, key, kind: kind as "llm", microusd: 100, tokens: kind === "llm" ? 10 : 0 })
        await dispatchSpend(w.db, runId, key)
      }
      await reserveSpend(w.db, { runId, key: "sweep-reserved", kind: "llm", microusd: 50, tokens: 5 })
      const minutes = SWEEP_AFTER_MS / 60_000 + 5
      await exec(w.db, `update spend_reservations set created_at = now() - interval '${minutes} minutes', dispatched_at = case when dispatched_at is null then null else now() - interval '${minutes} minutes' end where run_id = '${runId}'`)
      await runSweep({ db: w.db })
      const rows = await reservationsOf(w.db, runId)
      for (const key of Object.values(keys)) {
        const r = rows.find((x) => x.key === key)
        assert.equal(r?.state, "settled", key)
        assert.equal(r?.basis, "estimate_unconfirmed", key)
        assert.equal(r?.actual_microusd, 100, key)
      }
      assert.equal(rows.find((x) => x.key === "sweep-reserved")?.state, "released")
      assert.deepEqual(await counters(w.db, runId), { ...ZERO, spent_microusd: 300, tokens: 10 })
    } finally {
      await w.close()
    }
  })
})
