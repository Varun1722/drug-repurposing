// Saving and reading runs (docs/roadmap.md section 8.2). Two layers:
//   plain functions over a Db        createRun, listRuns, getRunDetail, saveStep, ...
//   saveForRun / saveRunStep         what the pipeline routes call
// Every function takes the caller's owner id and filters on it, so one user cannot read or write
// another's run. Writes are statements that are safe to repeat (neon-http has no transactions).

import { and, count, desc, eq, gte, sql } from "drizzle-orm"
import { DatabaseNotConfiguredError, getDb, type Db } from "./db"
import { pollDockJob } from "./dock-jobs"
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
import { reportError, setRunContext } from "./observability"
import { ExternalCallError, RunBudgetError, toWarning, type FailureWarning } from "./retry"
import type { DockingResult } from "./types"

export const DEFAULT_MAX_RUNS_PER_DAY = 10
/** A full run is estimated (not measured) at 30 to 60 paid calls: review, structures, docking jobs, analyze, expand, report, paper, chat. */
export const DEFAULT_MAX_CALLS_PER_RUN = 200
/**
 * Estimated, not measured (about 4 characters per token):
 * - Largest prompt in: the review's first pass, 15 PubMed abstracts x ~700 chars + 10 Exa results x
 *   ~1,000 chars + ~700 chars of prompt = ~21,000 chars = ~5,000 tokens. Chat is capped at
 *   4,000 + 20,000 chars = ~6,000 tokens. Report and paper prompts send at most ~5,000 chars of context.
 * - Out, with hidden reasoning: up to ~4,000 tokens. So one call is at most ~10,000 tokens.
 * - A heavy run: review ~5 calls, 2 rounds of analyze + expand ~4, report 3, paper 4, 20 chat
 *   questions = ~33 calls x 10,000 = ~330,000 tokens.
 * 1,000,000 is 3x that, so a real run should not meet it, while a runaway stops after ~100 calls of
 * the largest size, well before 200 route calls (MAX_CALLS_PER_RUN) of several model calls each.
 */
export const DEFAULT_MAX_TOKENS_PER_RUN = 1_000_000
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

/** Paid route calls allowed per run (MAX_CALLS_PER_RUN, default 200). */
export function maxCallsPerRun(): number {
  const n = Number(process.env.MAX_CALLS_PER_RUN)
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX_CALLS_PER_RUN
}

/** LLM tokens allowed per run (MAX_TOKENS_PER_RUN, default 1,000,000). */
export function maxTokensPerRun(): number {
  const n = Number(process.env.MAX_TOKENS_PER_RUN)
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MAX_TOKENS_PER_RUN
}

// ---------- runs ----------

export async function createRun(db: Db, ownerId: string, disease: string, model?: string): Promise<string> {
  const [row] = await db.insert(runs).values({ ownerId, disease, model }).returning({ id: runs.id })
  return row.id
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
      ...(next ? { status: next } : {}),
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

/**
 * Called by every paid route before any outside call: the request must name a run of the caller's
 * that still has budget. Spends one call (one atomic UPDATE, so parallel requests cannot overspend)
 * and returns the run id, or a response to return as is: 400 no or bad run id, 404 not the caller's
 * run, 429 budget used, 503 database unavailable. Without this, a signed-in user could skip
 * POST /api/runs (and its daily cap) or reuse one run forever.
 */
export async function claimRunCall(ownerId: string, runId: unknown): Promise<{ runId: string } | Response> {
  if (!isRunId(runId)) return runRefusal("A run id is required: start a run first.", 400)
  const max = maxCallsPerRun()
  try {
    const db = getDb()
    const claimed = await db
      .update(runs)
      .set({ calls: sql`${runs.calls} + 1` })
      .where(and(eq(runs.id, runId), eq(runs.ownerId, ownerId), sql`${runs.calls} < ${max}`))
      .returning({ id: runs.id })
    if (claimed.length > 0) {
      setRunContext(ownerId, runId)
      return { runId }
    }
    if (await ownsRun(db, ownerId, runId)) {
      return runRefusal(`This run has used all ${max} of its calls. Start a new run.`, 429)
    }
    return runRefusal("Run not found.", 404)
  } catch (error) {
    return storageUnavailable(error)
  }
}

/**
 * Called by lib/llm.ts before every model call of a run: throws RunBudgetError (429) once the run has
 * spent its tokens. A database failure refuses too (503), as claimRunCall does: a paid call that cannot
 * be counted is unbounded spend. (The lookup cache degrades open instead, because a miss there only
 * costs a free public lookup.)
 * shortcut: reads before the call and charges after it, so a run can overshoot its budget by the
 * calls in flight when it crosses (one per concurrent call); reserve tokens up front if that matters.
 */
export async function checkRunTokens(runId: string): Promise<void> {
  const max = maxTokensPerRun()
  let spent: { tokens: number }[]
  try {
    spent = await getDb().select({ tokens: runs.tokens }).from(runs).where(eq(runs.id, runId))
  } catch (error) {
    reportError("runs.database", error)
    throw new RunBudgetError(503, "Run storage is unavailable.")
  }
  // No row: the run was deleted during this request, after claimRunCall checked it; nothing to count against.
  if (spent.length > 0 && spent[0].tokens >= max) {
    throw new RunBudgetError(429, `This run has used all ${max} of its LLM tokens. Start a new run.`)
  }
}

/** Add one finished call's tokens to the run: one atomic UPDATE, so parallel calls cannot lose a count. */
export async function chargeRunTokens(runId: string, tokens: number): Promise<void> {
  await getDb()
    .update(runs)
    .set({ tokens: sql`${runs.tokens} + ${tokens}` })
    .where(eq(runs.id, runId))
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
