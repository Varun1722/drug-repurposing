// 008a: the recorded stage 1 service double. An HTTP server on 127.0.0.1 that speaks the keyed job protocol
// (docs/rolling-wave/heisenberg/slices/008-durable-workflow.md, 008a), mirroring services/stage1/src/stage1/
// serve.py (MAX_QUEUED, MAX_KEPT, the `unknown` 404) plus the keyed submit: a service epoch and a key table of
// at most KEYS_MAX keys (at the cap it rotates: new epoch, jobs kept). A `done` job's result is the recorded
// `.result` of tests/fixtures/candidate-ra.recorded.json. Not a test file.

import { randomBytes, randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"

export const MAX_QUEUED = 50
export const MAX_KEPT = 50
export const KEYS_MAX = 1_000
const BODY_BYTES_MAX = 64 * 1024
const MAX_TOP_K = 1000

const FIXTURE_RESULT: unknown = JSON.parse(
  readFileSync(new URL("./fixtures/candidate-ra.recorded.json", import.meta.url), "utf8")
).result

export interface LedgerEntry { jobId: string; key: string; epoch: string; acceptedAt: string }
export type Outcome = { state: "done" } | { state: "failed"; error: { kind: string; message: string } }
export interface Stage1Double {
  url: string
  epoch(): string
  ledger(): LedgerEntry[]
  start(jobId: string): void          // queued → running, sets started_at
  finish(jobId: string, outcome: Outcome): void
  evict(jobId: string): void
  restart(): void
  rotateKeys(): void
  ignoreKey: boolean
  queueFull: boolean
  onAccept: ((entry: LedgerEntry) => void | "drop" | Promise<void | "drop">) | null
  calls(): { method: string; path: string; status: number }[]
  close(): Promise<void>
}

interface Job {
  job_id: string
  kind: "candidates"
  state: "queued" | "running" | "done" | "failed"
  submitted_at: string
  started_at: string | null
  finished_at: string | null
  request: unknown
  result: unknown
  error: { kind: string; message: string } | null
}

const newEpoch = () => randomBytes(8).toString("hex")

/** serve.py's CandidateRequest: strict types, no extra fields, defaults for the optional ones. Null if invalid. */
function validRequest(raw: unknown): Record<string, unknown> | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  if (Object.keys(r).some((k) => !["query", "variant", "top_k", "matrix_only"].includes(k))) return null
  const query = typeof r.query === "string" ? r.query.trim() : null
  if (!query || query.length > 200 || [...query].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)) return null
  const variant = r.variant ?? "transformed"
  if (variant !== "transformed" && variant !== "raw") return null
  const topK = r.top_k ?? 100
  if (typeof topK !== "number" || !Number.isInteger(topK) || topK < 0 || topK > MAX_TOP_K) return null
  const matrixOnly = r.matrix_only ?? false
  if (typeof matrixOnly !== "boolean") return null
  return { query, variant, top_k: topK, matrix_only: matrixOnly }
}

export async function startStage1Double(
  opts: { maxQueued?: number; maxKept?: number; keysMax?: number; port?: number; finishAfterMs?: number } = {}
): Promise<Stage1Double> {
  const maxQueued = opts.maxQueued ?? MAX_QUEUED
  const maxKept = opts.maxKept ?? MAX_KEPT
  const keysMax = opts.keysMax ?? KEYS_MAX
  let epoch = newEpoch()
  const jobs = new Map<string, Job>() // insertion order = submit order, as serve.py's OrderedDict
  const keys = new Map<string, string>() // idempotency key -> job id, in the current epoch
  const ledger: LedgerEntry[] = []
  const calls: { method: string; path: string; status: number }[] = []
  const timers = new Set<NodeJS.Timeout>()

  function forgetOld(): void {
    const finished = [...jobs.values()].filter((j) => j.state === "done" || j.state === "failed")
    for (const job of finished.slice(0, Math.max(0, finished.length - maxKept))) jobs.delete(job.job_id)
  }

  function start(jobId: string): void {
    const job = jobs.get(jobId)
    if (!job || job.state !== "queued") throw new Error(`double: job ${jobId} is not queued`)
    job.state = "running"
    job.started_at = new Date().toISOString()
  }

  // As serve.py: finishing a job evicts nothing; old finished jobs are forgotten on the next submit.
  function finish(jobId: string, outcome: Outcome): void {
    const job = jobs.get(jobId)
    if (!job || (job.state !== "queued" && job.state !== "running")) throw new Error(`double: job ${jobId} is not queued or running`)
    const now = new Date().toISOString()
    job.started_at ??= now
    job.finished_at = now
    job.state = outcome.state
    if (outcome.state === "done") job.result = structuredClone(FIXTURE_RESULT)
    else job.error = structuredClone(outcome.error)
  }

  function rotateKeys(): void {
    epoch = newEpoch()
    keys.clear()
  }

  function send(req: IncomingMessage, res: ServerResponse, status: number, body: unknown): void {
    calls.push({ method: req.method ?? "", path: req.url ?? "", status })
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body))
  }

  async function readJson(req: IncomingMessage): Promise<unknown> {
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > BODY_BYTES_MAX) return undefined
      chunks.push(chunk)
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"))
    } catch {
      return undefined
    }
  }

  async function submit(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = (await readJson(req)) as Record<string, unknown> | undefined
    const request = validRequest(body?.request)
    if (!body || typeof body.idempotency_key !== "string" || !body.idempotency_key || typeof body.epoch !== "string" || !request) {
      return send(req, res, 422, { detail: "invalid request" })
    }
    if (body.epoch !== epoch) return send(req, res, 409, { error: "epoch_changed" })
    const key = body.idempotency_key
    const existing = double.ignoreKey ? undefined : keys.get(key)
    if (existing !== undefined) return send(req, res, 202, { job_id: existing, state: "queued", created: false })
    const active = [...jobs.values()].filter((j) => j.state === "queued" || j.state === "running").length
    if (double.queueFull || active >= maxQueued) return send(req, res, 503, { detail: "too many jobs queued; try again later" })

    const entry: LedgerEntry = { jobId: randomUUID().replaceAll("-", ""), key, epoch, acceptedAt: new Date().toISOString() }
    jobs.set(entry.jobId, {
      job_id: entry.jobId,
      kind: "candidates",
      state: "queued",
      submitted_at: entry.acceptedAt,
      started_at: null,
      finished_at: null,
      request,
      result: null,
      error: null,
    })
    ledger.push(entry)
    keys.set(key, entry.jobId)
    forgetOld()
    if (keys.size >= keysMax) rotateKeys() // the key table is full: draw a new epoch, keep the jobs
    if (opts.finishAfterMs !== undefined) {
      const timer = setTimeout(() => {
        timers.delete(timer)
        const job = jobs.get(entry.jobId)
        if (job && (job.state === "queued" || job.state === "running")) finish(entry.jobId, { state: "done" })
      }, opts.finishAfterMs)
      timers.add(timer)
    }
    if ((await double.onAccept?.({ ...entry })) === "drop") {
      calls.push({ method: req.method ?? "", path: req.url ?? "", status: 0 })
      req.socket.destroy()
      return
    }
    send(req, res, 202, { job_id: entry.jobId, state: "queued", created: true })
  }

  const server = createServer((req, res) => {
    const path = req.url ?? ""
    const route = async (): Promise<void> => {
      if (req.method === "GET" && path === "/epoch") return send(req, res, 200, { epoch })
      if (req.method === "POST" && path === "/submit") return submit(req, res)
      const status = /^\/status\/([^/?]+)$/.exec(path)
      if (req.method === "GET" && status) {
        const jobId = decodeURIComponent(status[1])
        const job = jobs.get(jobId)
        return job ? send(req, res, 200, job) : send(req, res, 404, { job_id: jobId, state: "unknown" })
      }
      send(req, res, 404, { detail: "Not Found" })
    }
    route().catch((err: unknown) => {
      if (!res.headersSent) send(req, res, 500, { detail: String(err) })
    })
  })
  await new Promise<void>((resolve) => server.listen(opts.port ?? 0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo

  const double: Stage1Double = {
    url: `http://127.0.0.1:${port}`,
    epoch: () => epoch,
    ledger: () => ledger.map((e) => ({ ...e })),
    start,
    finish,
    evict: (jobId) => {
      jobs.delete(jobId)
    },
    restart: () => {
      epoch = newEpoch()
      jobs.clear()
      keys.clear()
      for (const t of timers) clearTimeout(t)
      timers.clear()
    },
    rotateKeys,
    ignoreKey: false,
    queueFull: false,
    onAccept: null,
    calls: () => calls.map((c) => ({ ...c })),
    close: async () => {
      for (const t of timers) clearTimeout(t)
      timers.clear()
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
    },
  }
  return double
}
