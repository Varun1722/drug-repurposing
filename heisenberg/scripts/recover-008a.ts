// The 008a recovery exercise on the local Inngest Dev Server, speaking contract v1 since 008s (no account, no cloud, no network
// beyond 127.0.0.1 and the one-time `npx` download of inngest-cli).
//
//   cd heisenberg && node --import tsx scripts/recover-008a.ts            # the protocol as built
//   cd heisenberg && node --import tsx scripts/recover-008a.ts --variant=A  # the double ignores the key
//   cd heisenberg && node --import tsx scripts/recover-008a.ts --variant=unavailable  # queue full forever: onFailure
//
// This process runs the service double and starts two children: the Dev Server and a worker that
// serves the Inngest function over HTTP. The moment the double accepts the job, before it replies,
// it kills the worker (SIGKILL) and a new worker starts. Inngest must then re-run the `submit` step
// with the same saved inputs; reconciliation by key returns the same job. The ledger of every job the
// double accepted is printed next to the stored row. Variant A shows the second job a replay causes
// without reconciliation, which proves the replay happened.
//
// inngest-cli also listens for gRPC on :50053 on every interface (no 1.53.0 flag binds it to
// loopback); run this on a trusted network.

import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { serve } from "inngest/node"
import { spawn, type ChildProcess } from "node:child_process"
import { createWriteStream, mkdtempSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { tmpdir } from "node:os"
import { setTimeout as sleep } from "node:timers/promises"
import { join } from "node:path"
import { z } from "zod"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { signerFromEnv, type Stage1Signer } from "../lib/candidate-service"
import { createRun } from "../lib/runs"
import { getStageJob, STAGE1_CANDIDATES_STEP, type StageJob } from "../lib/stage-jobs"
import {
  POLL_DEADLINE_MS,
  POLLS_MAX,
  STAGE1_JOB_EVENT,
  createInngestClient,
  createStage1JobFunction,
} from "../lib/stage1-job-workflow"
import { startStage1Double, type Stage1Double } from "../tests/_stage1-double"
import fixture from "../tests/fixtures/candidate-ra.recorded.json"

const DEV_PORT = 8288
const WORKER_PORT = 3939
const DEV_URL = `http://127.0.0.1:${DEV_PORT}`
const WORKER_URL = `http://127.0.0.1:${WORKER_PORT}/api/inngest`
const RUN_WAIT_MS_MAX = 120_000 // POLL_DEADLINE_MS is 120 s; a 1 s job ends far sooner
const READY_WAIT_MS_MAX = 60_000 // the first `npx` run downloads the Dev Server
const JOB_FINISH_MS = 1_000
const HTTP_TIMEOUT_MS = 5_000 // each call to the local Dev Server or worker
const EXIT_WAIT_MS = 10_000 // then SIGKILL: npx may not pass SIGTERM on
const t0 = Date.now()
const log = (line: string) => console.log(`[+${String(Date.now() - t0).padStart(6)} ms] ${line}`)

async function openDb(dir: string): Promise<{ db: Db; client: PGlite }> {
  const client = new PGlite(dir)
  // The PGlite driver and neon-http share the Db interface the app uses (as in tests/_db.ts).
  const db = drizzle(client, { schema }) as unknown as Db
  return { db, client }
}

/** The child process: serve the function until killed. */
async function worker(): Promise<void> {
  const { db } = await openDb(String(process.env.RECOVER_DB_DIR))
  const client = { baseUrl: String(process.env.STAGE1_DOUBLE_URL), signer: signerFromEnv() }
  const inngest = createInngestClient()
  const fn = createStage1JobFunction(inngest, () => ({
    db,
    client,
    limits: { pollsMax: POLLS_MAX, pollDeadlineMs: POLL_DEADLINE_MS },
  }))
  createServer(serve({ client: inngest, functions: [fn], serveOrigin: `http://127.0.0.1:${WORKER_PORT}` })).listen(WORKER_PORT, "127.0.0.1")
}

async function waitFor(what: string, ok: () => Promise<boolean>): Promise<void> {
  const until = Date.now() + READY_WAIT_MS_MAX
  // Ends at READY_WAIT_MS_MAX.
  while (Date.now() < until) {
    if (await ok().catch(() => false)) return
    await sleep(250)
  }
  throw new Error(`${what} not ready after ${READY_WAIT_MS_MAX} ms`)
}

function startWorker(env: NodeJS.ProcessEnv): ChildProcess {
  const child = spawn(process.execPath, ["--import", "tsx", import.meta.filename, "worker"], {
    env,
    stdio: "inherit",
  })
  log(`worker started (pid ${child.pid})`)
  return child
}

function killAndWait(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  const { promise, resolve } = Promise.withResolvers<void>()
  child.once("exit", () => resolve())
  child.kill(signal)
  const force = setTimeout(() => child.kill("SIGKILL"), EXIT_WAIT_MS)
  return promise.finally(() => clearTimeout(force))
}

const RunsReply = z.object({
  data: z.array(z.object({ run_id: z.string(), status: z.string(), ended_at: z.string().nullable(), output: z.unknown() })),
})
type DevServerRun = z.infer<typeof RunsReply>["data"][number]

/** Dev Server REST API: the first run the event started. */
async function runOf(eventId: string): Promise<DevServerRun | undefined> {
  const res = await fetch(`${DEV_URL}/v1/events/${eventId}/runs`, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })
  return RunsReply.parse(await res.json()).data[0]
}

/** Waits for the run the event started to end; the Dev Server shows a status before then, so ended_at decides. */
async function waitForRun(eventId: string): Promise<string> {
  const until = Date.now() + RUN_WAIT_MS_MAX
  // Ends when the run has ended, or at RUN_WAIT_MS_MAX.
  while (Date.now() < until) {
    const run = await runOf(eventId)
    if (run?.ended_at) {
      log(`Inngest run ${run.run_id} ${run.status} at ${run.ended_at}, output ${JSON.stringify(run.output ?? null)}`)
      return run.status
    }
    await sleep(500)
  }
  return "not ended"
}

async function prepareDb(dir: string): Promise<string> {
  const { db, client } = await openDb(dir)
  await migrate(drizzle(client, { schema }), {
    migrationsFolder: join(import.meta.dirname, "..", "drizzle"),
  })
  const runId = await createRun(db, "user_recover_008a", "rheumatoid arthritis")
  await client.close()
  return runId
}

type Variant = "replay" | "A" | "unavailable"

function printEvidence(double: Stage1Double, row: StageJob | null, devLogPath: string): void {
  console.log("\nDev Server: what it did with the worker (from its log)")
  for (const line of readFileSync(devLogPath, "utf8").split("\n")) {
    if (/SDK|initializing fn/.test(line)) console.log(`  ${line.slice(0, 220)}`)
  }
  console.log("\nService double: calls")
  for (const c of double.calls()) console.log(`  ${c.method.padEnd(4)} ${c.path.padEnd(44)} ${c.status}`)
  console.log("\nService double: ledger (every job it ever accepted)")
  console.table(double.ledger())
  console.log("Durable state: stage_jobs row")
  console.table(row ? [row] : [])
}

function verdict(variant: Variant, double: Stage1Double, row: StageJob | null, runStatus: string): boolean {
  const submits = double.calls().filter((c) => c.method === "POST" && c.path === "/v1/jobs").length
  const epochs = double.calls().filter((c) => c.path === "/v1/epoch").length
  const jobs = double.ledger().length
  const result = canonicalJson(fixture.result)
  const checks: [string, boolean][] = []
  switch (variant) {
    case "replay":
      checks.push(
        [`run Completed (${runStatus})`, runStatus === "Completed"],
        [`submit replayed (${submits} POST /v1/jobs)`, submits >= 2],
        [`recorded step not re-run (${epochs} GET /v1/epoch)`, epochs === 1],
        [`one remote job (${jobs})`, jobs === 1],
        [`row done (${row?.state})`, row?.state === "done"],
        [`one charge (${row?.chargeUnits})`, row?.chargeUnits === 1],
        ["row holds the ledger's job", row?.remoteJobId === double.ledger()[0]?.jobId],
        ["committed hash is the recorded result's", row?.resultSha256 === sha256(result)],
        ["committed bytes are the recorded result's", row?.resultBytes === Buffer.byteLength(result, "utf8")]
      )
      break
    case "A":
      checks.push([`submit replayed (${submits})`, submits >= 2], [`two remote jobs without key reconciliation (${jobs})`, jobs === 2])
      break
    case "unavailable":
      checks.push(
        [`run Failed (${runStatus})`, runStatus === "Failed"],
        [`no remote job (${jobs})`, jobs === 0],
        [`row failed service_unavailable (${row?.state} ${row?.reason})`, row?.state === "failed" && row.reason === "service_unavailable"],
        [`no charge (${row?.chargeUnits})`, row?.chargeUnits === 0]
      )
      break
    default:
      variant satisfies never
  }
  console.log(`\nVariant ${variant}:`)
  for (const [what, ok] of checks) console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`)
  return checks.every(([, ok]) => ok)
}

/** The Dev Server and the first worker; only what they need from the environment (the double's own test key). */
function startServices(dir: string, doubleUrl: string, signer: Stage1Signer): { env: NodeJS.ProcessEnv; dev: ChildProcess } {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "development",
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    DO_NOT_TRACK: "1", // inngest-cli usage events stay off
    INNGEST_DEV: "1",
    INNGEST_BASE_URL: DEV_URL,
    RECOVER_DB_DIR: join(dir, "pg"),
    STAGE1_DOUBLE_URL: doubleUrl,
    STAGE1_JOB_SIGNING_KEY: `${signer.kid}:${signer.caller}:${signer.secret.toString("base64url")}`,
  }
  // Explicit: linear 1 s retry backoff for failed steps; the app is synced by a PUT to the worker.
  const devLog = createWriteStream(join(dir, "dev-server.log"))
  const args = ["--yes", "inngest-cli@1.53.0", "dev", "--host", "127.0.0.1", "--port", String(DEV_PORT)]
  const dev = spawn("npx", [...args, "--no-discovery", "--no-poll", "--retry-interval", "1"], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  })
  dev.stdout?.pipe(devLog)
  dev.stderr?.pipe(devLog)
  return { env, dev }
}

async function harness(variant: Variant): Promise<boolean> {
  const dir = mkdtempSync(join(tmpdir(), "recover-008a-"))
  const runId = await prepareDb(join(dir, "pg"))
  log(`variant ${variant}; database ${join(dir, "pg")}, run ${runId}`)
  const double = await startStage1Double({ finishAfterMs: JOB_FINISH_MS })
  double.ignoreKey = variant === "A"
  double.queueFull = variant === "unavailable"
  const { env, dev } = startServices(dir, double.url, double.signer)
  let current = startWorker(env)
  let runStatus = "not sent"
  try {
    await waitFor("Dev Server", async () => (await fetch(DEV_URL, { signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })).ok)
    await waitFor("worker", async () => (await fetch(WORKER_URL, { method: "PUT", signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })).ok)
    log(`Dev Server and worker ready; app synced (Dev Server log: ${join(dir, "dev-server.log")})`)
    let interrupted = false
    double.onAccept = async (entry) => {
      log(`double accepted job ${entry.jobId} (key ${entry.key}, epoch ${entry.epoch})`)
      if (interrupted) return
      interrupted = true
      log(`killing worker pid ${current.pid} before the reply and before the id is saved`)
      await killAndWait(current, "SIGKILL")
      current = startWorker(env)
      return "drop"
    }
    // This process sends the event, so it talks to the Dev Server too.
    Object.assign(process.env, { INNGEST_DEV: "1", INNGEST_BASE_URL: DEV_URL })
    const { ids } = await createInngestClient().send({
      name: STAGE1_JOB_EVENT,
      data: { runId, round: 1, kind: "candidates", request: fixture.request },
    })
    log(`event sent (${ids[0]})`)
    runStatus = await waitForRun(ids[0])
  } finally {
    await killAndWait(current, "SIGTERM")
    await killAndWait(dev, "SIGTERM")
    await double.close()
  }
  const { db, client } = await openDb(join(dir, "pg"))
  const row = await getStageJob(db, { runId, step: STAGE1_CANDIDATES_STEP, round: 1 })
  await client.close()
  printEvidence(double, row, join(dir, "dev-server.log"))
  return verdict(variant, double, row, runStatus)
}

async function main(): Promise<void> {
  if (process.argv[2] === "worker") {
    await worker()
    return
  }
  const flag = process.argv.find((a) => a.startsWith("--variant="))?.slice("--variant=".length) ?? "replay"
  if (flag !== "replay" && flag !== "A" && flag !== "unavailable") throw new Error(`unknown variant ${flag}`)
  process.exitCode = (await harness(flag)) ? 0 : 1
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
