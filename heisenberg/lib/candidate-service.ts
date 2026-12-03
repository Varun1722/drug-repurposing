// Client for the stage 1 candidate service (services/stage1/src/stage1/serve.py): submit a disease,
// poll the job, get back the table `combine_candidates` makes. Thin on purpose. The Python function
// stays the scientific reference, so the table comes back exactly as sent (see candidate-types.ts).
//
// Two words are kept apart, as on the server. `state` is the job's (queued, running, done, failed,
// unknown). `result.status` is the science's (ok, choose, unresolved, not_covered). A disease nobody
// scores is a `done` job; `failed` means the scorer itself raised and there is no table.
//
// No retries in here, as in dock-jobs.ts: submit creates a job, so repeating it after a lost
// response could run it twice, and the caller polls on a timer anyway. A request the service
// cannot be reached for throws ExternalCallError; an id it does not know is a normal answer
// (`unknown`), because the service keeps jobs in memory and forgets them on restart.

import type { CombinedResult } from "@/lib/candidate-types"
import { ExternalCallError, fetchWithRetry, responseJson } from "@/lib/retry"

const SOURCE = "stage1"
const SINGLE_ATTEMPT = { maxAttempts: 1 } as const

export interface CandidateRequest {
  /** A disease name, synonym or MONDO id. */
  query: string
  variant?: "transformed" | "raw"
  /** Candidates to return, 0 to 1000 (server default 100). Counts always cover the whole table. */
  topK?: number
  /** Skip TxGNN and return MATRIX only. */
  matrixOnly?: boolean
}

export interface CandidateJobError {
  /** The Python exception's class name, e.g. "FileNotFoundError". */
  kind: string
  message: string
}

export type FinishedCandidateJob =
  | { state: "done"; jobId: string; result: CombinedResult }
  | { state: "failed"; jobId: string; error: CandidateJobError }
  | { state: "unknown"; jobId: string }

export type CandidateJobStatus =
  | { state: "queued"; jobId: string }
  | { state: "running"; jobId: string }
  | FinishedCandidateJob

function apiBase(): string {
  const base = process.env.STAGE1_API_URL
  if (!base) throw new Error("STAGE1_API_URL not set")
  return base.replace(/\/$/, "")
}

/** One call to the service; its address is replaced by `<stage1-api>` in any failure message. */
async function call(path: string, init: RequestInit, timeoutMs: number, allowStatus: number[] = []) {
  const base = apiBase()
  try {
    return await fetchWithRetry(`${base}${path}`, init, {
      source: SOURCE,
      policy: SINGLE_ATTEMPT,
      timeoutMs,
      allowStatus,
    })
  } catch (error) {
    if (error instanceof ExternalCallError) {
      error.message = error.message.split(base).join("<stage1-api>")
    }
    throw error
  }
}

const bad = (what: string) => new ExternalCallError(SOURCE, "bad_response", `${SOURCE}: ${what}`)

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export async function submitCandidateJob(request: CandidateRequest): Promise<{ jobId: string }> {
  const res = await call(
    "/submit",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: request.query,
        ...(request.variant !== undefined && { variant: request.variant }),
        ...(request.topK !== undefined && { top_k: request.topK }),
        ...(request.matrixOnly !== undefined && { matrix_only: request.matrixOnly }),
      }),
    },
    15_000
  )
  const body = await responseJson<unknown>(res, SOURCE)
  if (!isObject(body) || typeof body.job_id !== "string" || body.job_id === "") {
    throw bad("submit reply carried no job_id")
  }
  return { jobId: body.job_id }
}

export async function pollCandidateJob(jobId: string): Promise<CandidateJobStatus> {
  const res = await call(`/status/${encodeURIComponent(jobId)}`, {}, 20_000, [404])

  if (res.status === 404) {
    // Only the service's own "unknown" answer counts. Any other 404, even one with an HTML or
    // empty body (a proxy, a wrong address), is `not_found`.
    const reply: unknown = await res.json().catch(() => undefined)
    if (!isObject(reply) || reply.state !== "unknown") {
      throw new ExternalCallError(SOURCE, "not_found", `${SOURCE}: status route not found`, {
        status: 404,
      })
    }
    return { state: "unknown", jobId }
  }
  const body = await responseJson<unknown>(res, SOURCE)
  if (!isObject(body)) throw bad("status reply was not an object")
  switch (body.state) {
    case "queued":
    case "running":
      return { state: body.state, jobId }
    case "done":
      if (!isObject(body.result) || typeof body.result.status !== "string") {
        throw bad("a done job carried no result")
      }
      return { state: "done", jobId, result: body.result as unknown as CombinedResult }
    case "failed":
      if (!isObject(body.error) || typeof body.error.message !== "string") {
        throw bad("a failed job carried no error")
      }
      return {
        state: "failed",
        jobId,
        error: { kind: String(body.error.kind ?? "Error"), message: body.error.message },
      }
    default:
      throw bad(`unknown job state ${JSON.stringify(body.state)}`)
  }
}

export interface WaitOptions {
  intervalMs?: number
  /** Give up waiting (the job keeps running on the service) after this long. */
  timeoutMs?: number
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

/**
 * Poll until the job is done, failed or unknown. A failed poll is not retried here: it throws.
 * Meant for scripts and tests; a request handler should poll on the client's clock instead.
 */
export async function waitForCandidateJob(
  jobId: string,
  options: WaitOptions = {}
): Promise<FinishedCandidateJob> {
  const intervalMs = options.intervalMs ?? 1000
  const timeoutMs = options.timeoutMs ?? 120_000
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = options.now ?? Date.now
  const deadline = now() + timeoutMs
  for (;;) {
    const status = await pollCandidateJob(jobId)
    if (status.state !== "queued" && status.state !== "running") return status
    if (now() >= deadline) {
      throw new ExternalCallError(SOURCE, "timeout", `${SOURCE}: job still ${status.state} after ${timeoutMs} ms`)
    }
    await sleep(intervalMs)
  }
}
