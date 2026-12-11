// Saving and reading runs (docs/roadmap.md section 8.2). Two layers:
//   plain functions over a Db        createRun, listRuns, getRunDetail, saveStep, ...
//   saveForRun / saveRunStep         what the pipeline routes call
// Every function takes the caller's owner id and filters on it, so one user cannot read or write
// another's run. Writes are statements that are safe to repeat (neon-http has no transactions).

import { assert, AssertionError } from "./assert"
import { and, count, desc, eq, gte, sql } from "drizzle-orm"
import { DatabaseNotConfiguredError, getDb, type Db } from "./db"
import { cancelDockJob, pollDockJob } from "./dock-jobs"
import {
  chatMessages,
  dockJobs,
  dockingResults,
  runSteps,
  runs,
  type RunStatus,
  type RunStep,
  type RunSummary,
  type StepStatus,
} from "./db-schema"
import { CEILINGS, DEFAULT_RUN_MODE, RUN_MODES, RUN_PLANS, ceilingsFor, estimateRun, estimateSha256, plansFor, stepsFor, type RunMode, type RunPlan } from "./estimates"
import { reportError, setRunContext } from "./observability"
import { ExternalCallError, toWarning, type FailureWarning } from "./retry"
import type { DockingResult } from "./types"

export const DEFAULT_MAX_RUNS_PER_DAY = 10
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DOCK_ROWS_PER_INSERT = 100

export const isRunId = (value: unknown): value is string => typeof value === "string" && UUID.test(value)

/** A saved row's pose score for sorting: the real column, else the legacy one (a row saved by a build from before migration 0004). */
const savedPoseScore = sql<number>`coalesce(${dockingResults.poseScore}, ${dockingResults.confidence})`.mapWith(Number)

/** New runs allowed per user per 24 hours (MAX_RUNS_PER_DAY, default 10). */
export function maxRunsPerDay(): number {
  const n = Number(process.env.MAX_RUNS_PER_DAY)
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX_RUNS_PER_DAY
}

// ---------- runs ----------

/**
 * Start a run with its estimate (written once here, never edited) and, with `approve`, its approval: the basis is
 * `request` and the deadline is now plus the mode's, by the database clock. Without `approve` the run is
 * unapproved and starts no paid work until POST /api/runs/{id}/approve names the estimate's hash.
 */
export async function createRun(
  db: Db,
  ownerId: string,
  disease: string,
  model?: string,
  options: { mode?: RunMode; plan?: RunPlan; approve?: boolean } = {}
): Promise<string> {
  return (await createRunRecord(db, ownerId, disease, model, options)).runId
}

/** createRun, also answering the estimate's hash as stored (the one an approval must name). */
export async function createRunRecord(
  db: Db,
  ownerId: string,
  disease: string,
  model?: string,
  options: { mode?: RunMode; plan?: RunPlan; approve?: boolean } = {}
): Promise<{ runId: string; estimateSha256: string }> {
  const mode = options.mode ?? DEFAULT_RUN_MODE
  // The plan is stored inside the estimate (absent on docking_first's version 1 bytes); PlanError for a Fast dossier run.
  const estimate = estimateRun(mode, options.plan ?? "docking_first")
  const hash = estimateSha256(estimate)
  const approval = options.approve
    ? {
        approvedEstimateSha256: hash,
        approvedAt: sql`now()`,
        approvalBasis: "request" as const,
        deadlineAt: sql`now() + ${CEILINGS[mode].deadlineMs} * interval '1 millisecond'`,
      }
    : {}
  const [row] = await db
    .insert(runs)
    .values({ ownerId, disease, model, mode, estimate, estimateSha256: hash, ...approval })
    .returning({ id: runs.id, hash: runs.estimateSha256 })
  assert(row.hash !== null, "createRun: the estimate hash was not stored")
  return { runId: row.id, estimateSha256: row.hash }
}

export async function countRecentRuns(db: Db, ownerId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(runs)
    .where(and(eq(runs.ownerId, ownerId), gte(runs.createdAt, since)))
  return row.n
}

export async function ownsRun(db: Db, ownerId: string, runId: string): Promise<boolean> {
  const rows = await db
    .select({ id: runs.id })
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId)))
    .limit(1)
  return rows.length > 0
}

/** The caller's runs, newest first. shortcut: no paging, upgrade when a user has more than the limit. */
export function listRuns(db: Db, ownerId: string, limit = 50) {
  return db
    .select({
      id: runs.id,
      disease: runs.disease,
      title: runs.title,
      favorite: runs.favorite,
      status: runs.status,
      stage: runs.stage,
      summary: runs.summary,
      createdAt: runs.createdAt,
      updatedAt: runs.updatedAt,
    })
    .from(runs)
    .where(eq(runs.ownerId, ownerId))
    .orderBy(desc(runs.seq))
    .limit(limit)
}

/** The run with everything saved for it, or null if it is not the caller's. */
export async function getRunDetail(db: Db, ownerId: string, runId: string) {
  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId)))
  if (!run) return null
  const [steps, docking, chat] = await Promise.all([
    db.select().from(runSteps).where(eq(runSteps.runId, runId)).orderBy(runSteps.startedAt),
    db.select().from(dockingResults).where(eq(dockingResults.runId, runId)).orderBy(desc(savedPoseScore)),
    db.select().from(chatMessages).where(eq(chatMessages.runId, runId)).orderBy(chatMessages.seq),
  ])
  return { run, steps, dockingResults: docking, chat }
}

/** What the user can change about a run. A null title goes back to showing the disease. */
export interface RunPatch {
  title?: string | null
  favorite?: boolean
}

/**
 * True if the caller's run exists (and was changed, if the patch had anything in it). Renaming or
 * starring is not progress, so updated_at stays as it was.
 */
export async function updateRun(db: Db, ownerId: string, runId: string, patch: RunPatch): Promise<boolean> {
  const set: Partial<typeof runs.$inferInsert> = {}
  if (patch.title !== undefined) set.title = patch.title
  if (patch.favorite !== undefined) set.favorite = patch.favorite
  if (Object.keys(set).length === 0) return ownsRun(db, ownerId, runId)
  const rows = await db
    .update(runs)
    .set(set)
    .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId)))
    .returning({ id: runs.id })
  return rows.length > 0
}

/** True if a run of the caller's was deleted (its steps, docking results and chat go with it). */
export async function deleteRun(db: Db, ownerId: string, runId: string): Promise<boolean> {
  const rows = await db
    .delete(runs)
    .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId)))
    .returning({ id: runs.id })
  return rows.length > 0
}

/** Every run of one user, with everything saved for them (for a deleted Clerk account). Safe to repeat. */
export async function deleteRunsOf(db: Db, ownerId: string): Promise<number> {
  const rows = await db.delete(runs).where(eq(runs.ownerId, ownerId)).returning({ id: runs.id })
  return rows.length
}

// ---------- steps ----------

export interface StepSave {
  step: RunStep
  /** Docking round, 1 for steps that do not repeat. */
  round?: number
  status?: StepStatus
  output?: unknown
  warnings?: FailureWarning[]
  error?: string
  promptVersions?: Record<string, string>
  /** Merged into runs.summary. */
  summary?: RunSummary
}

/** The run's status after a step, or undefined to leave it: the paper ends a run, a failed review stops it. */
export function runStatusAfter(step: RunStep, status: StepStatus): RunStatus | undefined {
  if (step === "paper" && status === "done") return "done"
  if (step === "review" && status === "failed") return "failed"
  return undefined
}

export async function saveStep(db: Db, runId: string, save: StepSave): Promise<void> {
  const { step, round = 1, status = "done" } = save
  const row = {
    status,
    output: save.output ?? null,
    warnings: save.warnings?.length ? save.warnings : null,
    error: save.error ?? null,
    finishedAt: new Date(),
  }
  await db
    .insert(runSteps)
    .values({ runId, step, round, ...row })
    .onConflictDoUpdate({ target: [runSteps.runId, runSteps.step, runSteps.round], set: row })

  const next = runStatusAfter(step, status)
  await db
    .update(runs)
    .set({
      ...(status === "done" ? { stage: step } : {}),
      // Guarded on running: a cancelled run stays cancelled (and a finished one finished) whatever step saves later.
      ...(next ? { status: sql`CASE WHEN ${runs.status} = 'running' THEN ${next}::text ELSE ${runs.status} END` } : {}),
      summary: sql`${runs.summary} || ${JSON.stringify(save.summary ?? {})}::jsonb`,
      promptVersions: sql`${runs.promptVersions} || ${JSON.stringify(save.promptVersions ?? {})}::jsonb`,
      updatedAt: new Date(),
    })
    .where(eq(runs.id, runId))
}

// ---------- docking ----------

export async function createDockJob(db: Db, runId: string, jobId: string, round: number): Promise<void> {
  await db.insert(dockJobs).values({ jobId, runId, round }).onConflictDoNothing()
}

/** A docking job of one of the caller's runs, or null. */
export async function findOwnedDockJob(db: Db, ownerId: string, jobId: string) {
  const [job] = await db
    .select({ jobId: dockJobs.jobId, runId: dockJobs.runId, round: dockJobs.round, status: dockJobs.status })
    .from(dockJobs)
    .innerJoin(runs, eq(runs.id, dockJobs.runId))
    .where(and(eq(dockJobs.jobId, jobId), eq(runs.ownerId, ownerId)))
  return job ?? null
}

export async function finishDockJob(db: Db, jobId: string, status: "done" | "failed"): Promise<void> {
  await db.update(dockJobs).set({ status, finishedAt: new Date() }).where(eq(dockJobs.jobId, jobId))
}

/** ms a cancel spends on a run's docking jobs in all: the cancel route's maxDuration is 60 s, and each worker call has its own 20 s timeout. */
export const DOCK_CANCEL_DEADLINE_MS = 20_000
/** Docking jobs cancelled at once: a run holds at most its mode's dockSubmitsMax (4 for deep) of them. */
const DOCK_CANCEL_PARALLEL_MAX = CEILINGS.deep.dockSubmitsMax

/** The job row ends `cancelled` with what the worker answered (a job no longer running is left as it is). */
export async function markDockJobCancelled(db: Db, jobId: string, remote: "cancelled" | "unavailable" | "failed"): Promise<void> {
  await db
    .update(dockJobs)
    .set({ status: "cancelled", remoteCancel: remote, finishedAt: new Date() })
    .where(and(eq(dockJobs.jobId, jobId), eq(dockJobs.status, "running")))
}

/** One job: save the results it already finished, ask the worker to stop it, end the row `cancelled`. Never throws for the polling or the save. */
async function cancelOneDockJob(db: Db, runId: string, job: { jobId: string; round: number }): Promise<"cancelled" | "unavailable" | "failed"> {
  try {
    const { events } = await pollDockJob(job.jobId, 0)
    const finished = events.flatMap((e) => (e.type === "target_complete" ? e.results : []))
    if (finished.length > 0) {
      await saveDockResults(db, runId, job.round, finished)
      await refreshDockSummary(db, runId)
    }
  } catch (error) {
    reportError("runs.cancel-dock", error, { level: "warning", extra: { jobId: job.jobId } })
  }
  const remote = await cancelDockJob(job.jobId)
  await markDockJobCancelled(db, job.jobId, remote)
  return remote
}

/**
 * A cancel's docking half: each `running` job of the run has the results it already finished saved (a finished target
 * is a completed artifact), is asked to stop at the worker, and ends `cancelled` with what the worker answered. A
 * worker without /cancel answers 404, recorded `unavailable`; its job is then charged at its reservation, an upper bound.
 * The jobs are cancelled in parallel (at most DOCK_CANCEL_PARALLEL_MAX at once) under one overall deadline of
 * DOCK_CANCEL_DEADLINE_MS: a job still unanswered at the deadline ends `cancelled` with `remote_cancel: failed` (its
 * cancel is not confirmed), so the route answers inside its maxDuration. Never throws for one job: the rest are still cancelled.
 */
export async function cancelRunDockJobs(db: Db, runId: string): Promise<{ jobId: string; remote_cancel: string }[]> {
  const running = await db
    .select({ jobId: dockJobs.jobId, round: dockJobs.round })
    .from(dockJobs)
    .where(and(eq(dockJobs.runId, runId), eq(dockJobs.status, "running")))
  const answers = new Map<string, string>()
  let next = 0
  const worker = async () => {
    while (next < running.length) {
      const job = running[next++]
      answers.set(job.jobId, await cancelOneDockJob(db, runId, job).catch(() => "failed"))
    }
  }
  const pool = Array.from({ length: Math.min(DOCK_CANCEL_PARALLEL_MAX, running.length) }, worker)
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, DOCK_CANCEL_DEADLINE_MS)
  })
  await Promise.race([Promise.all(pool), deadline])
  clearTimeout(timer)
  for (const job of running) {
    if (answers.has(job.jobId)) continue
    await markDockJobCancelled(db, job.jobId, "failed")
    answers.set(job.jobId, "failed")
  }
  return running.map((job) => ({ jobId: job.jobId, remote_cancel: answers.get(job.jobId) ?? "failed" }))
}

/** Upsert one job's results. A (round, protein, drug) seen twice keeps its higher score. */
export async function saveDockResults(db: Db, runId: string, round: number, results: DockingResult[]): Promise<void> {
  const byKey = new Map<string, typeof dockingResults.$inferInsert & { poseScore: number }>()
  for (const r of results) {
    const key = `${r.proteinTarget}\u0000${r.name}`
    const prior = byKey.get(key)
    if (prior && prior.poseScore >= r.poseScore) continue
    byKey.set(key, {
      runId,
      round,
      protein: r.proteinTarget,
      drug: r.name,
      pdbId: r.pdbId ?? null,
      stage: r.stage ?? null,
      category: r.category ?? null,
      poseScore: r.poseScore,
      cnnAffinity: r.cnnAffinity ?? null,
      vinaAffinity: r.vinaAffinity ?? null,
      // The legacy columns (db-schema.ts) carry the same two numbers while an older web build may still be deployed.
      confidence: r.poseScore,
      affinity: r.vinaAffinity ?? null,
      mechanism: r.mechanism ?? null,
      fdaStatus: r.fdaStatus ?? null,
      source: r.source ?? null,
      poses: r.allPoses ?? null,
      settings: r.settings ?? null,
    })
  }
  const rows = [...byKey.values()]
  for (let i = 0; i < rows.length; i += DOCK_ROWS_PER_INSERT) {
    await db
      .insert(dockingResults)
      .values(rows.slice(i, i + DOCK_ROWS_PER_INSERT))
      .onConflictDoUpdate({
        target: [dockingResults.runId, dockingResults.round, dockingResults.protein, dockingResults.drug],
        set: {
          pdbId: sql`excluded.pdb_id`,
          stage: sql`excluded.stage`,
          category: sql`excluded.category`,
          poseScore: sql`excluded.pose_score`,
          cnnAffinity: sql`excluded.cnn_affinity`,
          vinaAffinity: sql`excluded.vina_affinity`,
          confidence: sql`excluded.confidence`,
          affinity: sql`excluded.affinity`,
          mechanism: sql`excluded.mechanism`,
          fdaStatus: sql`excluded.fda_status`,
          source: sql`excluded.source`,
          poses: sql`excluded.poses`,
          settings: sql`excluded.dock_settings`,
        },
      })
  }
}

/** Recount the run's docked pairs and best three, for the runs list. */
export async function refreshDockSummary(db: Db, runId: string): Promise<void> {
  const [{ n }] = await db.select({ n: count() }).from(dockingResults).where(eq(dockingResults.runId, runId))
  const top = await db
    .select({ drug: dockingResults.drug, protein: dockingResults.protein, poseScore: savedPoseScore })
    .from(dockingResults)
    .where(eq(dockingResults.runId, runId))
    .orderBy(desc(savedPoseScore))
    .limit(3)
  const patch: RunSummary = { docked: n, top }
  await db
    .update(runs)
    .set({ stage: "dock", summary: sql`${runs.summary} || ${JSON.stringify(patch)}::jsonb`, updatedAt: new Date() })
    .where(eq(runs.id, runId))
}

// ---------- chat ----------

export async function appendChat(
  db: Db,
  runId: string,
  messages: { role: "system" | "user" | "assistant"; content: string }[]
): Promise<void> {
  // seq numbers the rows in the order given, so the chat reads back in that order.
  await db.insert(chatMessages).values(messages.map((m) => ({ runId, ...m })))
}

// ---------- for the pipeline routes ----------

const runRefusal = (error: string, status: number) => Response.json({ error }, { status })

/** The database could not be reached: a fixed message (its own text can name the host), the cause to the log. */
export function storageUnavailable(error: unknown): Response {
  reportError("runs.database", error)
  return runRefusal("Run storage is unavailable.", 503)
}

export type RouteStep = "review" | "structures" | "analyze" | "expand" | "report" | "paper" | "chat" | "dock"

/** A step the run's mode and plan allow: chat is allowed in every plan; the rest are the plan's own steps (lib/estimates.ts). */
const stepAllowed = (mode: RunMode, plan: RunPlan, step: RouteStep) => step === "chat" || stepsFor(mode, plan).includes(step)
/** A run's plan as stored: `estimate.plan`, absent on a docking_first (version 1) estimate and on a run from before 008c. */
const planOf = sql`coalesce(${runs.estimate} ->> 'plan', 'docking_first')`

/**
 * Called by every paid route before any outside call: the request must name a run of the caller's that
 * is approved, not cancelled, not stopped, inside its deadline and with route calls left. Spends one call
 * (one atomic UPDATE, so parallel requests cannot overspend) and returns the run id, or a response to
 * return as is: 400 no or bad run id, 404 not the caller's run, 403 `mode_forbids` (a docking_first run's mode does not
 * allow this step) or `step_not_in_plan` (a disease_dossier run has no such step: no structure or docking job can start),
 * 409 `run_cancelled` or `approval_required`, 429 budget, deadline or calls used, 503
 * database unavailable. Without this, a signed-in user could skip POST /api/runs (and its daily cap) or reuse
 * one run forever. It never reads or writes `tokens`: lib/spend.ts owns them.
 */
export async function claimRunCall(
  ownerId: string,
  runId: unknown,
  step: RouteStep
): Promise<{ runId: string } | Response> {
  if (!isRunId(runId)) return runRefusal("A run id is required: start a run first.", 400)
  try {
    const db = getDb()
    const claimed = await db
      .update(runs)
      .set({ calls: sql`${runs.calls} + 1` })
      .where(
        and(
          eq(runs.id, runId),
          eq(runs.ownerId, ownerId),
          sql`${runs.calls} < (CASE ${runs.mode} WHEN 'fast' THEN ${ceilingsFor("fast").routeCallsMax}::integer ELSE ${ceilingsFor("deep").routeCallsMax}::integer END)`,
          sql`(${runs.mode} || ':' || ${planOf}) = ANY(${allowedRunKinds(step)}::text[])`,
          sql`${runs.approvedEstimateSha256} IS NOT NULL AND ${runs.approvedEstimateSha256} = ${runs.estimateSha256}`,
          sql`${runs.cancelledAt} IS NULL AND ${runs.stopReason} IS NULL AND ${runs.deadlineAt} > now()`
        )
      )
      .returning({ id: runs.id })
    if (claimed.length > 0) {
      setRunContext(ownerId, runId, step)
      return { runId }
    }
    return await refusedClaim(db, ownerId, runId, step)
  } catch (error) {
    // A stored plan its mode does not allow is a bug, not storage being down.
    if (error instanceof AssertionError) throw error
    return storageUnavailable(error)
  }
}

/** The `<mode>:<plan>` pairs that allow a step, as a Postgres array literal. */
const allowedRunKinds = (step: RouteStep) =>
  `{${RUN_MODES.flatMap((m) => plansFor(m).filter((p) => stepAllowed(m, p, step)).map((p) => `${m}:${p}`)).join(",")}}`

/** Why a claim was refused, in the order a researcher can act on it. */
async function refusedClaim(db: Db, ownerId: string, runId: string, step: RouteStep): Promise<Response> {
  const [run] = await db
    .select({
      mode: runs.mode,
      plan: sql<string>`${planOf}`,
      calls: runs.calls,
      approved: sql<boolean>`${runs.approvedEstimateSha256} IS NOT NULL AND ${runs.approvedEstimateSha256} = ${runs.estimateSha256}`,
      cancelled: sql<boolean>`${runs.cancelledAt} IS NOT NULL`,
      stopReason: runs.stopReason,
      late: sql<boolean>`coalesce(${runs.deadlineAt} <= now(), false)`,
    })
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId)))
  if (!run) return runRefusal("Run not found.", 404)
  const plan = RUN_PLANS.find((p) => p === run.plan)
  assert(plan !== undefined && plansFor(run.mode).includes(plan), `run ${runId}: stored plan ${run.plan} is not one its mode allows`)
  if (!stepAllowed(run.mode, plan, step)) return runRefusal(plan === "docking_first" ? "mode_forbids" : "step_not_in_plan", 403)
  if (run.cancelled) return runRefusal("run_cancelled", 409)
  if (!run.approved) return runRefusal("approval_required", 409)
  if (run.stopReason === "deadline" || run.late) return runRefusal("This run has passed its time limit. Start a new run.", 429)
  if (run.stopReason !== null) return runRefusal("This run has used its approved budget. Start a new run.", 429)
  const max = ceilingsFor(run.mode).routeCallsMax
  return runRefusal(`This run has used all ${max} of its calls. Start a new run.`, 429)
}

/** A refusal with a message that is safe to show the user (not a database failure). */
class RunSaveError extends Error {}

/**
 * A failed save as a warning for the route's response. The cause goes to the log only: the
 * database's own error text can name its host, so the browser gets a fixed message, except for
 * our own refusals and the docking API's errors (already stripped of its address, see dock-jobs.ts).
 */
function saveWarning(error: unknown): FailureWarning {
  reportError("runs.save", error, { level: "warning" })
  if (error instanceof ExternalCallError) return toWarning(error)
  if (error instanceof RunSaveError) return { source: "database", kind: "refused", message: error.message }
  if (error instanceof DatabaseNotConfiguredError) {
    return { source: "database", kind: "not_configured", message: "Run storage is not configured." }
  }
  return { source: "database", kind: "unexpected", message: "Run storage is temporarily unavailable." }
}

/**
 * Run `write` against the caller's own run, after the route's work (claimRunCall already checked the
 * run before it). Never throws: a save that fails must not stop the research result reaching the
 * user, so a failure comes back as a warning for the response (and is logged).
 */
export async function saveForRun(
  ownerId: string,
  runId: unknown,
  write: (db: Db, runId: string) => Promise<unknown>
): Promise<FailureWarning | undefined> {
  if (runId === undefined || runId === null || runId === "") return undefined
  try {
    if (!isRunId(runId)) throw new RunSaveError("runId is not a valid run id")
    const db = getDb()
    if (!(await ownsRun(db, ownerId, runId))) throw new RunSaveError("run not found")
    await write(db, runId)
    return undefined
  } catch (error) {
    return saveWarning(error)
  }
}

export function saveRunStep(ownerId: string, runId: unknown, save: StepSave) {
  return saveForRun(ownerId, runId, (db, id) => saveStep(db, id, save))
}

/** Targets as saved: the PDB id stays, the PDB text (about 1 MB per protein) is dropped. */
export function withoutPdbText<T extends { pdbContentB64?: string | null }>(targets: T[]): Omit<T, "pdbContentB64">[] {
  return targets.map(({ pdbContentB64: _pdb, ...rest }) => rest)
}

/**
 * Called by the status route when Modal says a job is done: read the job's whole event log (the
 * browser only sees the events since its last poll) and save its results. Does nothing for a job that
 * is not the caller's or was already saved. Never throws, like saveForRun.
 */
export async function saveFinishedDockJob(ownerId: string, jobId: string): Promise<FailureWarning | undefined> {
  try {
    const db = getDb()
    const job = await findOwnedDockJob(db, ownerId, jobId)
    if (!job || job.status !== "running") return undefined
    const { events } = await pollDockJob(jobId, 0)
    const complete = events.find((e) => e.type === "complete")
    if (complete?.type === "complete") {
      await saveDockResults(db, job.runId, job.round, complete.allResults)
      await refreshDockSummary(db, job.runId)
      await finishDockJob(db, jobId, "done")
    } else if (events.some((e) => e.type === "error")) {
      await finishDockJob(db, jobId, "failed")
    }
    return undefined
  } catch (error) {
    return saveWarning(error)
  }
}
