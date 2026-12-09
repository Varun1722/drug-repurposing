// The 008b demo: the recorded case through the Inngest workflow, with the worker process killed during polling,
// on the real services/stage1 serve.py and its data, the local Inngest Dev Server and a file-backed PGlite
// directory. No account, no Inngest Cloud, no network beyond 127.0.0.1 and the one-time `npx` download of
// inngest-cli.
//
//   cd heisenberg && pnpm stage1:dev-key                # once: a random local key for both sides (.env.local files)
//   cd heisenberg && node --import tsx scripts/demo-008b.ts [--out <dir>]
//
// This process starts three children: serve.py (127.0.0.1:8001, its data read-only: nothing is written through
// services/stage1/data), the Dev Server, and a worker hosting both Inngest functions (the stage 1 job and the
// sweeper) with the real dependencies. It creates a run for owner `demo-owner`, sends the candidates event
// (rheumatoid arthritis, transformed, top_k 100, both models) and the treatment-overlap event (top_k 100),
// SIGKILLs the worker as soon as the first submit is recorded (so the job is still being polled) and starts a
// new one, then waits for both Inngest runs to end. It then closes the worker, the Dev Server and the database,
// fetches both artifacts itself through lib/candidate-service.ts (independent of the workflow's saves) and writes
//
//   <out>/pg/             the PGlite directory (closed)
//   <out>/expected.json   { run_id, owner_id, jobs: { candidates, treatment_overlap }, candidates, treatment_overlap }
//
// and prints the command that reads the database back and compares it with expected.json.
//
// inngest-cli also listens for gRPC on :50053 on every interface (no 1.53.0 flag binds it to loopback); run this
// on a trusted network.

import { PGlite } from "@electric-sql/pglite"
import { sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { serve } from "inngest/node"
import { spawn, type ChildProcess } from "node:child_process"
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { z } from "zod"
import {
  getEpoch,
  readStage1Artifact,
  readStage1Job,
  stage1ClientFromEnv,
  type Stage1Client,
} from "../lib/candidate-service"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { createRun } from "../lib/runs"
import {
  getStageJob,
  STAGE1_CANDIDATES_STEP,
  STAGE1_TREATMENT_OVERLAP_STEP,
  type StageJob,
} from "../lib/stage-jobs"
import { getRunStageOutcomes } from "../lib/stage-results"
import {
  STAGE1_JOB_EVENT,
  createInngestClient,
  createStage1JobFunction,
  createStage1SweepFunction,
  defaultWorkflowDeps,
  type Stage1JobEventData,
} from "../lib/stage1-job-workflow"

const OWNER_ID = "demo-owner"
const QUERY = "rheumatoid arthritis"
const DEV_PORT = 8288
const WORKER_PORT = 3939
const SERVICE_PORT = 8001
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`
const WORKER_URL = `http://127.0.0.1:${WORKER_PORT}/api/inngest`
const SERVICE_URL = `http://127.0.0.1:${SERVICE_PORT}`
const RUN_WAIT_MS_MAX = 240_000 // POLL_DEADLINE_MS is 120 s per job, and the two jobs run one after the other
const READY_WAIT_MS_MAX = 120_000 // the first `npx` run downloads the Dev Server; serve.py loads its data
const KILL_WAIT_MS_MAX = 120_000 // for the first submit to be recorded
const MARKER_POLL_MS = 100 // the worker's look at stage_jobs, and the harness's at the marker file
const HTTP_TIMEOUT_MS = 5_000 // each call to the local Dev Server, worker or service
const EXIT_WAIT_MS = 10_000 // then SIGKILL: npx and uv may not pass SIGTERM on
const t0 = Date.now()
const log = (line: string) => console.log(`[+${String(Date.now() - t0).padStart(6)} ms] ${line}`)

async function openDb(dir: string): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite(dir)
  // The PGlite driver and neon-http share the Db interface the app uses (as in tests/_db.ts).
  const db = drizzle(client, { schema }) as unknown as Db
  return { db, client }
}

/**
 * The child process: serve both functions until killed. It also writes the marker file when a stage job's
 * submit is recorded (`submitted`), because the database directory has one owner at a time: the harness
 * cannot look into it while this process runs.
 */
async function worker(): Promise<void> {
  const { db } = await openDb(String(process.env.DEMO_DB_DIR))
  const marker = String(process.env.DEMO_MARKER)
  const inngest = createInngestClient()
  const functions = [
    createStage1JobFunction(inngest, () => defaultWorkflowDeps(db, stage1ClientFromEnv())),
    createStage1SweepFunction(inngest, () => ({ db })),
  ]
  createServer(serve({ client: inngest, functions, serveOrigin: `http://127.0.0.1:${WORKER_PORT}` })).listen(WORKER_PORT, "127.0.0.1")
  if (existsSync(marker)) return // a restarted worker has nothing to watch for
  // Ends when the marker is written (clearInterval) or the process is killed.
  const timer = setInterval(() => {
    db.execute(sql`SELECT step, remote_job_id FROM stage_jobs WHERE state = 'submitted' ORDER BY submitted_at LIMIT 1`).then(
      (result) => {
        const rows = (result as unknown as { rows: { step: string; remote_job_id: string }[] }).rows
        if (rows.length === 0 || existsSync(marker)) return
        writeFileSync(marker, JSON.stringify(rows[0]))
        clearInterval(timer)
      },
      (error: unknown) => {
        console.error("[demo worker] marker watch failed:", error)
        process.exit(1)
      }
    )
  }, MARKER_POLL_MS)
}

async function waitFor(what: string, ok: () => Promise<boolean>, maxMs = READY_WAIT_MS_MAX): Promise<void> {
  const until = Date.now() + maxMs
  // Ends at maxMs.
  while (Date.now() < until) {
    if (await ok().catch(() => false)) return
    await sleep(250)
  }
  throw new Error(`${what} not ready after ${maxMs} ms`)
}

function startWorker(env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(process.execPath, ["--import", "tsx", import.meta.filename, "worker"], { env, stdio: "inherit" })
  log(`worker started (pid ${child.pid})`)
  return child
}

function killAndWait(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  const { promise, resolve: done } = Promise.withResolvers<void>()
  child.once("exit", () => done())
  child.kill(signal)
  const force = setTimeout(() => child.kill("SIGKILL"), EXIT_WAIT_MS)
  return promise.finally(() => clearTimeout(force))
}

const RunsReply = z.object({
  data: z.array(z.object({ run_id: z.string(), status: z.string(), ended_at: z.string().nullable(), output: z.unknown() })),
})

/** Waits for the run the event started to end (the Dev Server shows a status before then, so ended_at decides). */
async function waitForRun(label: string, eventId: string): Promise<string> {
  const until = Date.now() + RUN_WAIT_MS_MAX
  // Ends when the run has ended, or at RUN_WAIT_MS_MAX.
  while (Date.now() < until) {
    const res = await fetch(`${DEV_URL}/v1/events/${eventId}/runs`, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })
    const run = RunsReply.parse(await res.json()).data[0]
    if (run?.ended_at) {
      log(`${label}: Inngest run ${run.run_id} ${run.status} at ${run.ended_at}`)
      return run.status
    }
    await sleep(500)
  }
  return "not ended"
}

async function prepareDb(dir: string): Promise<string> {
  const { db, client } = await openDb(dir)
  await migrate(drizzle(client, { schema }), { migrationsFolder: join(import.meta.dirname, "..", "drizzle") })
  const runId = await createRun(db, OWNER_ID, QUERY)
  await client.close()
  return runId
}

/** serve.py as roundtrip-008s documents it, with the dev key; its stdout and stderr go to a log file. */
function startService(dir: string): ChildProcess {
  const cwd = resolve(import.meta.dirname, "..", "..", "services", "stage1")
  const args = ["run", "--env-file", ".env.local", "uvicorn", "stage1.serve:create_app_from_env", "--factory"]
  args.push("--host", "127.0.0.1", "--port", String(SERVICE_PORT), "--limit-concurrency", "16", "--timeout-keep-alive", "5", "--no-access-log")
  const service = spawn("uv", args, { cwd, env: { NODE_ENV: "development", PATH: process.env.PATH, HOME: process.env.HOME }, stdio: ["ignore", "pipe", "pipe"] })
  const serviceLog = createWriteStream(join(dir, "serve.log"))
  service.stdout?.pipe(serviceLog)
  service.stderr?.pipe(serviceLog)
  return service
}

function startDevServer(dir: string): ChildProcess {
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", PATH: process.env.PATH, HOME: process.env.HOME, DO_NOT_TRACK: "1" /* inngest-cli usage events stay off */ }
  const args = ["--yes", "inngest-cli@1.53.0", "dev", "--host", "127.0.0.1", "--port", String(DEV_PORT)]
  // Explicit: linear 1 s retry backoff for failed steps; the app is synced by a PUT to the worker.
  const dev = spawn("npx", [...args, "--no-discovery", "--no-poll", "--retry-interval", "1"], { env, stdio: ["ignore", "pipe", "pipe"] })
  const devLog = createWriteStream(join(dir, "dev-server.log"))
  dev.stdout?.pipe(devLog)
  dev.stderr?.pipe(devLog)
  return dev
}

function eventFor(runId: string, kind: Stage1JobEventData["kind"]): Stage1JobEventData {
  return kind === "candidates"
    ? { runId, ownerId: OWNER_ID, round: 1, kind, request: { query: QUERY, variant: "transformed", top_k: 100, matrix_only: false } }
    : { runId, ownerId: OWNER_ID, round: 1, kind, request: { query: QUERY, top_k: 100 } }
}

/** The artifact of a stage's committed job, read from the worker by this process (not by the workflow). */
async function fetchArtifact(client: Stage1Client, runId: string, job: StageJob): Promise<unknown> {
  if (job.state !== "done" || job.remoteJobId === null) throw new Error(`stage ${job.step} did not finish: ${job.state} ${job.reason}`)
  const view = await readStage1Job(client, runId, job.remoteJobId)
  if (view.state !== "done" || view.artifact === null) throw new Error(`job ${job.remoteJobId} is no longer done on the worker`)
  return readStage1Artifact(client, runId, view.artifact)
}

const KINDS = ["candidates", "treatment_overlap"] as const

/**
 * The workflow phase: wait for the services, send both events, SIGKILL the worker once the first submit is
 * recorded and start a new one, then wait for both Inngest runs to end. Returns each run's final status.
 */
async function runWorkflow(out: string, runId: string, client: Stage1Client, env: NodeJS.ProcessEnv, service: ChildProcess): Promise<Record<string, string>> {
  const marker = String(env.DEMO_MARKER)
  let current: ChildProcess | undefined
  const statuses: Record<string, string> = {}
  try {
    await waitFor("serve.py", async () => {
      if (service.exitCode !== null) throw new Error(`serve.py exited (${service.exitCode}); see ${join(out, "serve.log")}`)
      return (await getEpoch(client, runId)).length > 0
    })
    await waitFor("Dev Server", async () => (await fetch(DEV_URL, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })).ok)
    current = startWorker(env)
    await waitFor("worker", async () => (await fetch(WORKER_URL, { method: "PUT", signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })).ok)
    log(`serve.py, Dev Server and worker ready; app synced (logs in ${out})`)

    // This process sends the events, so it talks to the Dev Server too.
    Object.assign(process.env, { INNGEST_DEV: "1", INNGEST_BASE_URL: DEV_URL })
    const inngest = createInngestClient()
    const events: Record<string, string> = {}
    for (const kind of KINDS) {
      const data = eventFor(runId, kind)
      const { ids } = await inngest.send({ name: STAGE1_JOB_EVENT, data })
      events[kind] = ids[0]
      log(`${kind} event sent (${ids[0]}): ${JSON.stringify(data.request)}`)
    }

    // Wait for the first submit to be recorded, then kill the worker mid-poll and start a new one.
    await waitFor("a recorded submit", async () => existsSync(marker), KILL_WAIT_MS_MAX)
    const seen = JSON.parse(readFileSync(marker, "utf8")) as { step: string; remote_job_id: string }
    log(`submit recorded (${seen.step}, job ${seen.remote_job_id}); killing worker pid ${current.pid} during polling`)
    await killAndWait(current, "SIGKILL")
    current = startWorker(env)

    for (const kind of KINDS) statuses[kind] = await waitForRun(kind, events[kind])
  } finally {
    if (current) await killAndWait(current, "SIGTERM")
  }
  return statuses
}

/** What the demo checks, and writes expected.json from the worker's own artifacts when every check passed. */
async function verify(out: string, runId: string, client: Stage1Client, statuses: Record<string, string>): Promise<boolean> {
  // The worker is gone, so this process owns the database directory again.
  const { db, client: pg } = await openDb(join(out, "pg"))
  const jobs = {
    candidates: await getStageJob(db, { runId, step: STAGE1_CANDIDATES_STEP, round: 1 }),
    treatment_overlap: await getStageJob(db, { runId, step: STAGE1_TREATMENT_OVERLAP_STEP, round: 1 }),
  }
  const outcomes = await getRunStageOutcomes(db, OWNER_ID, runId)
  await pg.close()

  const checks: [string, boolean][] = []
  for (const kind of KINDS) {
    const job = jobs[kind]
    const artifact = outcomes?.find((o) => o.kind === kind)?.artifact
    checks.push(
      [`${kind}: Inngest run Completed (${statuses[kind]})`, statuses[kind] === "Completed"],
      [`${kind}: row done with one charge (${job?.state} ${job?.chargeUnits})`, job?.state === "done" && job.chargeUnits === 1],
      [`${kind}: saved (${JSON.stringify(artifact)})`, artifact !== undefined && "saveState" in artifact && artifact.saveState === "saved"]
    )
  }
  const ok = checks.every(([, passed]) => passed)
  if (ok && jobs.candidates && jobs.treatment_overlap) {
    const expected = {
      run_id: runId,
      owner_id: OWNER_ID,
      jobs: { candidates: jobs.candidates.remoteJobId, treatment_overlap: jobs.treatment_overlap.remoteJobId },
      candidates: await fetchArtifact(client, runId, jobs.candidates),
      treatment_overlap: await fetchArtifact(client, runId, jobs.treatment_overlap),
    }
    writeFileSync(join(out, "expected.json"), `${JSON.stringify(expected)}\n`)
    log(`expected.json written (${join(out, "expected.json")})`)
  }
  console.log("\nDurable state: stage_jobs rows")
  console.table(Object.values(jobs).filter((job) => job !== null))
  console.log("Stage outcomes (execution, artifact, acceptance)")
  console.log(JSON.stringify(outcomes, null, 2))
  for (const [what, passed] of checks) console.log(`  ${passed ? "ok  " : "FAIL"} ${what}`)
  return ok
}

async function harness(): Promise<boolean> {
  const outArg = process.argv.indexOf("--out")
  const out = resolve(outArg >= 0 ? process.argv[outArg + 1] : mkdtempSync(join(tmpdir(), "demo-008b-")))
  mkdirSync(out, { recursive: true })
  if (existsSync(join(out, "pg"))) throw new Error(`${out}/pg exists: use an empty output directory`)
  const signingKey = process.env.STAGE1_JOB_SIGNING_KEY
  if (!signingKey) throw new Error("STAGE1_JOB_SIGNING_KEY is not set: run `pnpm stage1:dev-key`")
  const runId = await prepareDb(join(out, "pg"))
  log(`output ${out}; run ${runId}`)

  const serviceEnv = { STAGE1_API_URL: SERVICE_URL, STAGE1_JOB_SIGNING_KEY: signingKey }
  const client = stage1ClientFromEnv(serviceEnv)
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "development",
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    DO_NOT_TRACK: "1",
    INNGEST_DEV: "1",
    INNGEST_BASE_URL: DEV_URL,
    DEMO_DB_DIR: join(out, "pg"),
    DEMO_MARKER: join(out, "submitted.marker"),
    ...serviceEnv,
  }
  const service = startService(out)
  const dev = startDevServer(out)
  let ok = false
  try {
    const statuses = await runWorkflow(out, runId, client, env, service)
    await killAndWait(dev, "SIGTERM")
    // serve.py stays up for verify(): it fetches the artifacts itself.
    ok = await verify(out, runId, client, statuses)
  } finally {
    await killAndWait(dev, "SIGTERM")
    await killAndWait(service, "SIGTERM")
  }
  if (ok) {
    console.log("\nRead it back (no worker, no network), then again after another process restart:")
    console.log(`  cd heisenberg && node --import tsx scripts/readback-008b.ts --out ${out} --write-ids ${join(out, "ids.json")}`)
    console.log(`  cd heisenberg && node --import tsx scripts/readback-008b.ts --out ${out} --ids-file ${join(out, "ids.json")}`)
  }
  return ok
}

async function main(): Promise<void> {
  if (process.argv[2] === "worker") {
    await worker()
    return
  }
  try {
    process.loadEnvFile(".env.local")
  } catch {
    // No file: the variables come from the environment (the harness says which one is missing).
  }
  process.exitCode = (await harness()) ? 0 : 1
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
