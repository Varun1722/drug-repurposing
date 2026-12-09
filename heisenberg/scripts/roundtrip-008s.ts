// The 008s round trip: both job kinds through the workflow's step bodies and the one stage 1 client,
// against a real local serve.py (read-only data, local dev key), with the job rows in PGlite.
//
//   cd heisenberg && pnpm stage1:dev-key                       # once: a random local key for both sides
//   cd ../services/stage1 && uv run --env-file .env.local uvicorn stage1.serve:create_app_from_env --factory \
//       --host 127.0.0.1 --port 8001 --limit-concurrency 16 --timeout-keep-alive 5 --no-access-log
//   cd heisenberg && node --import tsx scripts/roundtrip-008s.ts
//
// Prints, per kind: the job id, the stored row (digest, state, committed hash and bytes, charge), the
// artifact read again and re-hashed, and an identical replay of the submit returning the original job
// (`created: false`). Exits non-zero when any check fails.

import { setTimeout as sleep } from "node:timers/promises"
import {
  readStage1Artifact,
  readStage1Job,
  signerFromEnv,
  submitStage1Job,
  type Stage1Client,
} from "../lib/candidate-service"
import { canonicalJson, sha256 } from "../lib/candidate-records"
import { createRun } from "../lib/runs"
import { getStageJob, type StageJob } from "../lib/stage-jobs"
import {
  POLL_DEADLINE_MS,
  POLLS_MAX,
  idempotencyKey,
  runStage1Job,
  type Stage1JobEventData,
  type WorkflowDeps,
} from "../lib/stage1-job-workflow"
import { newTestDb } from "../tests/_db"

const DEFAULT_URL = "http://127.0.0.1:8001"
const QUERY = "rheumatoid arthritis"

function loadEnv(): void {
  try {
    process.loadEnvFile(".env.local")
  } catch {
    // No file: the variables come from the environment (signerFromEnv says which one is missing).
  }
}

async function roundTrip(deps: WorkflowDeps, data: Stage1JobEventData): Promise<boolean> {
  const key = { runId: data.runId, step: data.kind === "candidates" ? "stage1_candidates" : "stage1_treatment_overlap", round: data.round } as const
  // Inngest's step.run and step.sleep, as plain calls: one run, no interruption.
  const outcome = await runStage1Job({ run: (_id, fn) => fn(), sleep: (_id, ms) => sleep(ms) }, deps, data)
  const row = (await getStageJob(deps.db, key)) as StageJob
  console.log(`\n${data.kind}: job ${outcome.jobId}, ${outcome.state}${outcome.reason ? ` (${outcome.reason})` : ""}`)
  console.table([row])
  const checks: [string, boolean][] = [[`row done with one charge`, row.state === "done" && row.chargeUnits === 1]]
  if (row.state === "done" && row.remoteJobId !== null) {
    const view = await readStage1Job(deps.client, data.runId, row.remoteJobId)
    if (view.state !== "done" || view.artifact === null) throw new Error(`${data.kind}: job no longer done`)
    const json = canonicalJson(await readStage1Artifact(deps.client, data.runId, view.artifact))
    console.log(`artifact ${view.artifact.artifact_id}: ${view.artifact.bytes} bytes, sha256 ${view.artifact.sha256}`)
    console.log(`committed: canonical sha256 ${row.resultSha256}, ${row.resultBytes} bytes; request ${row.requestSha256}`)
    checks.push(
      ["artifact re-read hashes to the committed result", sha256(json) === row.resultSha256 && Buffer.byteLength(json, "utf8") === row.resultBytes],
      ["view's digest is the row's", view.request_sha256 === row.requestSha256]
    )
    const replay = await submitStage1Job(deps.client, { ...data, idempotencyKey: idempotencyKey(key), epoch: row.serviceEpoch })
    const same = replay.kind === "job" && !replay.created && replay.view.job_id === row.remoteJobId
    console.log(`identical replay: ${replay.kind === "job" ? `job ${replay.view.job_id}, created ${replay.created}` : replay.kind}`)
    checks.push(["identical replay returns the original job, created false", same])
  }
  for (const [what, ok] of checks) console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`)
  return checks.every(([, ok]) => ok)
}

async function main(): Promise<void> {
  loadEnv()
  const baseUrl = process.env.STAGE1_API_URL ?? DEFAULT_URL
  // A local demo: the dev token never leaves this machine.
  if (new URL(baseUrl).hostname !== "127.0.0.1") throw new Error("STAGE1_API_URL must be on 127.0.0.1")
  const client: Stage1Client = { baseUrl, signer: signerFromEnv() }
  const { db, close } = await newTestDb()
  try {
    const runId = await createRun(db, "user_roundtrip_008s", QUERY)
    const deps: WorkflowDeps = { db, client, limits: { pollsMax: POLLS_MAX, pollDeadlineMs: POLL_DEADLINE_MS } }
    console.log(`run ${runId} against <stage1>`)
    const candidates = await roundTrip(deps, {
      runId,
      round: 1,
      kind: "candidates",
      request: { query: QUERY, variant: "transformed", top_k: 100, matrix_only: false },
    })
    const overlap = await roundTrip(deps, { runId, round: 1, kind: "treatment_overlap", request: { query: QUERY, top_k: 100 } })
    process.exitCode = candidates && overlap ? 0 : 1
  } finally {
    await close()
  }
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
