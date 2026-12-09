// 008s: the stage 1 service double, speaking contract v1 (docs/rolling-wave/heisenberg/slices/
// 008-durable-workflow.md, 008s, and 008a for the keyed submit it builds on). Written from the contract by the
// independent test author, without reading services/stage1/src/stage1/serve.py or lib/candidate-service.ts.
//
// An HTTP server on 127.0.0.1 with its own keyring, epoch and key table. Every request is checked in the
// contract's order (credential, version, body bytes, schema, run authorization), so a client mistake surfaces
// as the worker's rejection. The key table binds key → (caller, contract version, digest, job id); a run holds
// at most RUN_JOBS_MAX keys per epoch; MAX_QUEUED, MAX_KEPT and KEYS_MAX as serve.py. A `done` job's artifact is
// the canonical JSON of the recorded result for its kind (tests/fixtures/candidate-ra.recorded.json,
// tests/fixtures/treatment-overlap-ra.recorded.json), hashed when the job finishes. Not a test file.

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { readFileSync } from "node:fs"
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"

import { canonicalJson } from "../lib/candidate-records"

export const MAX_QUEUED = 50
export const MAX_KEPT = 50
export const KEYS_MAX = 1_000
export const RUN_JOBS_MAX = 8
export const REQUEST_BYTES_MAX = 4096
export const ARTIFACT_BYTES_MAX = 8 * 1024 * 1024
export const TOKEN_AUDIENCE = "heisenberg-stage1-jobs"
export const TOKEN_LIFETIME_S_MAX = 60
export const CLOCK_SKEW_S = 5
export const CONTRACT_VERSION = 1
const RESULT_VERSION = 1 // RESULT_VERSIONS: candidates 1, treatment_overlap 1
const QUERY_CHARS_MAX = 200
const TOP_K_MAX = { candidates: 1000, treatment_overlap: 100 } as const
const FIELDS_MAX = 10

// Case 17. Computed independently of any code under test: the canonical JSON written out by hand, hashed with
// Python's hashlib, Node's crypto and `shasum -a 256` (all three agree). services/stage1/tests/test_job_contract.py
// asserts the same two constants.
export const DIGEST_QUERY = "Sj\u00f6gren\u2019s syndrome \u2013 \u65e5\u672c"
export const DIGEST_CANDIDATES_REQUEST = { query: DIGEST_QUERY, variant: "raw", top_k: 25, matrix_only: false } as const
export const DIGEST_CANDIDATES = "a40b0c56f7b4db87226e990ae08b806df5d0707f488a2259d61055bbe6a9aa54"
export const DIGEST_OVERLAP_REQUEST = { query: "Beh\u00e7et disease \u2713", top_k: 10 } as const
export const DIGEST_OVERLAP = "d16342f07fb39609d110bc28741106e3c96ab25c1f484694f22c2fe586fa9119"

export type Kind = "candidates" | "treatment_overlap"
export const STEP_OF: Record<Kind, string> = { candidates: "stage1_candidates", treatment_overlap: "stage1_treatment_overlap" }

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")).result
/** The recorded result a `done` job of each kind returns unless the test gives one. */
export const RECORDED_RESULTS: Record<Kind, unknown> = {
  candidates: fixture("candidate-ra.recorded.json"),
  treatment_overlap: fixture("treatment-overlap-ra.recorded.json"),
}

export interface DoubleKey {
  kid: string
  caller: string
  secret: Buffer
}
export interface ArtifactRef {
  artifact_id: string
  result_version: number
  sha256: string
  bytes: number
}
export interface JobError {
  code: string
  exception: string
}
export interface JobView {
  contract_version: number
  job_id: string
  kind: Kind
  run_id: string
  idempotency_key: string
  epoch: string
  request_sha256: string
  state: "queued" | "running" | "done" | "failed"
  submitted_at: string
  started_at: string | null
  finished_at: string | null
  artifact: ArtifactRef | null
  error: JobError | null
}
export interface LedgerEntry {
  jobId: string
  key: string
  epoch: string
  kind: Kind
  runId: string
  requestSha256: string
  caller: string
  acceptedAt: string
}
export interface Call {
  method: string
  path: string
  /** 0 when the double dropped the connection instead of replying. */
  status: number
  /** The verified token's claims; null when the credential was refused or the call was intercepted. */
  claims: Record<string, unknown> | null
  authorization: string | null
  version: string | null
}
export type Outcome = { state: "done"; result?: unknown } | { state: "failed"; error: JobError }

export interface Stage1Double {
  url: string
  keyring: DoubleKey[]
  /** keyring[0]: the key the tests sign with by default. */
  signer: DoubleKey
  epoch(): string
  ledger(): LedgerEntry[]
  /** queued → running, sets started_at. */
  start(jobId: string): void
  /** Ends a queued or running job. A done result over ARTIFACT_BYTES_MAX fails the job artifact_too_large. */
  finish(jobId: string, outcome: Outcome): void
  /** Replaces a done job's artifact (bytes, sha256, byte count) under the same artifact id: a service that changed its mind. */
  rewrite(jobId: string, result: unknown): void
  evict(jobId: string): void
  /** New epoch; forgets jobs, keys and artifacts. */
  restart(): void
  /** New epoch; forgets keys, keeps jobs. */
  rotateKeys(): void
  /** Broken variant A: every submit makes a new job. */
  ignoreKey: boolean
  queueFull: boolean
  onAccept: ((entry: LedgerEntry) => void | "drop" | Promise<void | "drop">) | null
  /** Rewrites every job view the double sends (submit and status replies). */
  onView: ((view: JobView & { created?: boolean }) => Record<string, unknown>) | null
  /** Rewrites what the artifact route sends: the bytes and the sha256 header. */
  onArtifact: ((artifact: { bytes: Buffer; sha256: string }) => { bytes: Buffer; sha256: string }) | null
  /** Runs before every check; return true when it answered the request itself. */
  intercept: ((req: IncomingMessage, res: ServerResponse) => boolean | Promise<boolean>) | null
  calls(): Call[]
  close(): Promise<void>
}

interface Job extends Omit<JobView, "contract_version"> {
  caller: string
}
interface Artifact {
  jobId: string
  runId: string
  bytes: Buffer
  sha256: string
}

const UUID_LOWER = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const KEY = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(stage1_candidates|stage1_treatment_overlap):[1-9][0-9]{0,5}$/
const B64URL = /^[A-Za-z0-9_-]+$/
const CLAIMS = ["aud", "exp", "iat", "iss", "kid", "run"]

const hex32 = () => randomBytes(16).toString("hex")
const newEpoch = () => randomBytes(8).toString("hex")
export const sha256Hex = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex")
/** The contract's digest: sha256 of the canonical JSON of {kind, request}. */
export const digestOf = (kind: string, request: unknown) => sha256Hex(Buffer.from(canonicalJson({ kind, request }), "utf8"))

/** A fresh key: 32 random secret bytes. */
export function newKey(kid = "test-kid", caller = "heisenberg-test"): DoubleKey {
  return { kid, caller, secret: randomBytes(32) }
}

/** The `kid:caller:secret_b64url` form of a key (STAGE1_JOB_SIGNING_KEY, one STAGE1_JOB_KEYS entry). */
export const keyEntry = (key: DoubleKey) => `${key.kid}:${key.caller}:${key.secret.toString("base64url")}`

/** The test side's own minter, written from the contract: any claims, signed with `key`. */
export function signToken(key: DoubleKey, claims: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url")
  return `${body}.${createHmac("sha256", key.secret).update(body, "ascii").digest("base64url")}`
}

/** Valid claims for `run` at `nowS` under `key`, with `patch` applied. */
export function claimsFor(key: DoubleKey, run: string, nowS: number, patch: Record<string, unknown> = {}): Record<string, unknown> {
  return { aud: TOKEN_AUDIENCE, iss: key.caller, kid: key.kid, run, iat: nowS, exp: nowS + TOKEN_LIFETIME_S_MAX, ...patch }
}

type Verdict = { ok: true; claims: Record<string, unknown>; key: DoubleKey } | { ok: false; code: "credential_missing" | "credential_invalid" | "credential_expired" }

export function verifyToken(header: string | undefined, keyring: DoubleKey[], nowS: number): Verdict {
  if (header === undefined || !header.startsWith("Bearer ") || header.slice(7).trim() === "") return { ok: false, code: "credential_missing" }
  const invalid = { ok: false, code: "credential_invalid" } as const
  const parts = header.slice(7).split(".")
  if (parts.length !== 2 || !B64URL.test(parts[0]) || !B64URL.test(parts[1])) return invalid
  const [body, signature] = parts
  let claims: unknown
  try {
    claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8"))
  } catch {
    return invalid
  }
  if (claims === null || typeof claims !== "object" || Array.isArray(claims)) return invalid
  const c = claims as Record<string, unknown>
  if (Object.keys(c).sort().join() !== CLAIMS.join()) return invalid
  const key = keyring.find((k) => k.kid === c.kid)
  if (!key) return invalid
  const expected = createHmac("sha256", key.secret).update(body, "ascii").digest()
  const given = Buffer.from(signature, "base64url")
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return invalid
  if (c.iss !== key.caller || c.aud !== TOKEN_AUDIENCE) return invalid
  if (typeof c.run !== "string" || !UUID_LOWER.test(c.run)) return invalid
  if (!Number.isSafeInteger(c.iat) || !Number.isSafeInteger(c.exp)) return invalid
  const iat = c.iat as number
  const exp = c.exp as number
  if (exp - iat <= 0 || exp - iat > TOKEN_LIFETIME_S_MAX) return invalid
  if (nowS > exp + CLOCK_SKEW_S || iat > nowS + CLOCK_SKEW_S) return { ok: false, code: "credential_expired" }
  return { ok: true, claims: c, key }
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v)

function checkQuery(q: unknown): boolean {
  if (typeof q !== "string") return false
  const chars = [...q]
  return chars.length >= 1 && chars.length <= QUERY_CHARS_MAX && q === q.trim() && !chars.some((ch) => ch.charCodeAt(0) < 0x20 || ch.charCodeAt(0) === 0x7f)
}

const isInt = (v: unknown, max: number) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max

/** Strict v1 submit schema. Returns the field paths that fail (empty when valid). */
export function submitFields(body: unknown): string[] {
  if (!isObject(body)) return []
  const fields: string[] = []
  const exact = (obj: Record<string, unknown>, keys: string[], prefix: string) => {
    for (const k of Object.keys(obj)) if (!keys.includes(k)) fields.push(`${prefix}${k}`)
    for (const k of keys) if (!(k in obj)) fields.push(`${prefix}${k}`)
  }
  exact(body, ["idempotency_key", "epoch", "kind", "request"], "")
  const kind = body.kind
  if ("kind" in body && kind !== "candidates" && kind !== "treatment_overlap") fields.push("kind")
  if ("epoch" in body && typeof body.epoch !== "string") fields.push("epoch")
  if ("idempotency_key" in body) {
    const m = typeof body.idempotency_key === "string" ? KEY.exec(body.idempotency_key) : null
    if (!m || (typeof kind === "string" && kind in STEP_OF && m[2] !== STEP_OF[kind as Kind])) fields.push("idempotency_key")
  }
  if ("request" in body) {
    const r = body.request
    if (!isObject(r)) fields.push("request")
    else if (kind === "candidates" || kind === "treatment_overlap") {
      exact(r, kind === "candidates" ? ["query", "variant", "top_k", "matrix_only"] : ["query", "top_k"], "request.")
      if ("query" in r && !checkQuery(r.query)) fields.push("request.query")
      if ("top_k" in r && !isInt(r.top_k, TOP_K_MAX[kind])) fields.push("request.top_k")
      if (kind === "candidates") {
        if ("variant" in r && r.variant !== "transformed" && r.variant !== "raw") fields.push("request.variant")
        if ("matrix_only" in r && typeof r.matrix_only !== "boolean") fields.push("request.matrix_only")
      }
    }
  }
  return [...new Set(fields)].slice(0, FIELDS_MAX)
}

export async function startStage1Double(
  opts: {
    maxQueued?: number
    maxKept?: number
    keysMax?: number
    runJobsMax?: number
    port?: number
    finishAfterMs?: number
    keyring?: DoubleKey[]
  } = {}
): Promise<Stage1Double> {
  const maxQueued = opts.maxQueued ?? MAX_QUEUED
  const maxKept = opts.maxKept ?? MAX_KEPT
  const keysMax = opts.keysMax ?? KEYS_MAX
  const runJobsMax = opts.runJobsMax ?? RUN_JOBS_MAX
  const keyring = opts.keyring ?? [newKey()]
  let epoch = newEpoch()
  const jobs = new Map<string, Job>() // insertion order = submit order
  const keys = new Map<string, { caller: string; version: number; digest: string; jobId: string; runId: string }>()
  const artifacts = new Map<string, Artifact>()
  const ledger: LedgerEntry[] = []
  const calls: Call[] = []
  const timers = new Set<NodeJS.Timeout>()

  const deleteJob = (jobId: string) => {
    const job = jobs.get(jobId)
    if (job?.artifact) artifacts.delete(job.artifact.artifact_id)
    jobs.delete(jobId)
  }

  function forgetOld(): void {
    const finished = [...jobs.values()].filter((j) => j.state === "done" || j.state === "failed")
    for (const job of finished.slice(0, Math.max(0, finished.length - maxKept))) deleteJob(job.job_id)
  }

  function start(jobId: string): void {
    const job = jobs.get(jobId)
    if (!job || job.state !== "queued") throw new Error(`double: job ${jobId} is not queued`)
    job.state = "running"
    job.started_at = new Date().toISOString()
  }

  function storeArtifact(job: Job, result: unknown, artifactId: string): boolean {
    const bytes = Buffer.from(canonicalJson(result), "utf8")
    if (bytes.length > ARTIFACT_BYTES_MAX) return false
    const sha256 = sha256Hex(bytes)
    artifacts.set(artifactId, { jobId: job.job_id, runId: job.run_id, bytes, sha256 })
    job.artifact = { artifact_id: artifactId, result_version: RESULT_VERSION, sha256, bytes: bytes.length }
    return true
  }

  // As serve.py: finishing a job evicts nothing; old finished jobs are forgotten on the next submit.
  function finish(jobId: string, outcome: Outcome): void {
    const job = jobs.get(jobId)
    if (!job || (job.state !== "queued" && job.state !== "running")) throw new Error(`double: job ${jobId} is not queued or running`)
    const now = new Date().toISOString()
    job.started_at ??= now
    job.finished_at = now
    if (outcome.state === "failed") {
      job.state = "failed"
      job.error = { ...outcome.error }
      return
    }
    const result = "result" in outcome ? outcome.result : structuredClone(RECORDED_RESULTS[job.kind])
    if (storeArtifact(job, result, hex32())) job.state = "done"
    else {
      job.state = "failed"
      job.error = { code: "artifact_too_large", exception: "ArtifactTooLarge" }
    }
  }

  function rewrite(jobId: string, result: unknown): void {
    const job = jobs.get(jobId)
    if (!job || job.state !== "done" || !job.artifact) throw new Error(`double: job ${jobId} is not done`)
    if (!storeArtifact(job, result, job.artifact.artifact_id)) throw new Error("double: rewritten result over ARTIFACT_BYTES_MAX")
  }

  function rotateKeys(): void {
    epoch = newEpoch()
    keys.clear()
  }

  const view = (job: Job, created?: boolean): object => {
    const { caller: _caller, ...rest } = job
    const v: JobView & { created?: boolean } = { contract_version: CONTRACT_VERSION, ...structuredClone(rest) }
    if (created !== undefined) v.created = created
    return double.onView ? double.onView(v) : v
  }

  function record(req: IncomingMessage, status: number, claims: Record<string, unknown> | null): void {
    const header = (name: string) => {
      const v = req.headers[name]
      return typeof v === "string" ? v : null
    }
    calls.push({ method: req.method ?? "", path: req.url ?? "", status, claims, authorization: header("authorization"), version: header("stage1-contract-version") })
  }

  function send(req: IncomingMessage, res: ServerResponse, claims: Record<string, unknown> | null, status: number, body: unknown, close = false): void {
    record(req, status, claims)
    const headers: Record<string, string> = { "content-type": "application/json" }
    if (close) headers.connection = "close"
    res.writeHead(status, headers).end(JSON.stringify(body))
  }
  const reject = (req: IncomingMessage, res: ServerResponse, claims: Record<string, unknown> | null, status: number, error: string, extra: object = {}, close = false) =>
    send(req, res, claims, status, { contract_version: CONTRACT_VERSION, error, ...extra }, close)

  /** The body, or null when it went over REQUEST_BYTES_MAX while being read. */
  async function readBody(req: IncomingMessage): Promise<Buffer | null> {
    let size = 0
    const chunks: Buffer[] = []
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > REQUEST_BYTES_MAX) return null
      chunks.push(chunk)
    }
    return Buffer.concat(chunks)
  }

  async function submit(req: IncomingMessage, res: ServerResponse, claims: Record<string, unknown>, key: DoubleKey): Promise<void> {
    const length = req.headers["content-length"]
    if (length !== undefined && Number(length) > REQUEST_BYTES_MAX) return reject(req, res, claims, 413, "request_too_large", {}, true)
    const raw = await readBody(req)
    if (raw === null) return reject(req, res, claims, 413, "request_too_large", {}, true)
    let body: unknown
    try {
      body = JSON.parse(raw.toString("utf8"))
    } catch {
      return reject(req, res, claims, 422, "invalid_request", { fields: [] })
    }
    const fields = submitFields(body)
    if (!isObject(body) || fields.length > 0) return reject(req, res, claims, 422, "invalid_request", { fields })
    const idempotencyKey = body.idempotency_key as string
    const kind = body.kind as Kind
    const runId = KEY.exec(idempotencyKey)![1]
    if (runId !== claims.run) return reject(req, res, claims, 403, "key_run_mismatch")
    if (body.epoch !== epoch) return reject(req, res, claims, 409, "epoch_changed")
    const digest = digestOf(kind, body.request)
    const existing = double.ignoreKey ? undefined : keys.get(idempotencyKey)
    if (existing !== undefined) {
      const job = jobs.get(existing.jobId)
      if (existing.caller !== key.caller || existing.version !== CONTRACT_VERSION || existing.digest !== digest || !job) {
        return reject(req, res, claims, 409, "key_conflict")
      }
      return send(req, res, claims, 200, view(job, false))
    }
    const runKeys = [...keys.entries()].filter(([k, b]) => b.runId === runId && k !== idempotencyKey).length
    if (runKeys >= runJobsMax) return reject(req, res, claims, 429, "run_jobs_max")
    const active = [...jobs.values()].filter((j) => j.state === "queued" || j.state === "running").length
    if (double.queueFull || active >= maxQueued) return reject(req, res, claims, 503, "queue_full")

    const acceptedAt = new Date().toISOString()
    const entry: LedgerEntry = { jobId: hex32(), key: idempotencyKey, epoch, kind, runId, requestSha256: digest, caller: key.caller, acceptedAt }
    const job: Job = {
      job_id: entry.jobId,
      kind,
      run_id: runId,
      idempotency_key: idempotencyKey,
      epoch,
      request_sha256: digest,
      state: "queued",
      submitted_at: acceptedAt,
      started_at: null,
      finished_at: null,
      artifact: null,
      error: null,
      caller: key.caller,
    }
    jobs.set(job.job_id, job)
    ledger.push(entry)
    keys.set(idempotencyKey, { caller: key.caller, version: CONTRACT_VERSION, digest, jobId: job.job_id, runId })
    forgetOld()
    if (keys.size >= keysMax) rotateKeys() // the key table is full: draw a new epoch, keep the jobs
    if (opts.finishAfterMs !== undefined) {
      const timer = setTimeout(() => {
        timers.delete(timer)
        const j = jobs.get(entry.jobId)
        if (j && (j.state === "queued" || j.state === "running")) finish(entry.jobId, { state: "done" })
      }, opts.finishAfterMs)
      timers.add(timer)
    }
    if ((await double.onAccept?.({ ...entry })) === "drop") {
      record(req, 0, claims)
      req.socket.destroy()
      return
    }
    send(req, res, claims, 202, view(job, true))
  }

  function readArtifact(req: IncomingMessage, res: ServerResponse, claims: Record<string, unknown>, id: string): void {
    const artifact = artifacts.get(id)
    if (!artifact || artifact.runId !== claims.run || !jobs.has(artifact.jobId)) return reject(req, res, claims, 404, "unknown_artifact")
    if (sha256Hex(artifact.bytes) !== artifact.sha256) return reject(req, res, claims, 500, "artifact_corrupt")
    const out = double.onArtifact ? double.onArtifact({ bytes: Buffer.from(artifact.bytes), sha256: artifact.sha256 }) : artifact
    record(req, 200, claims)
    res.writeHead(200, { "content-type": "application/json", "stage1-artifact-sha256": out.sha256 }).end(out.bytes)
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (double.intercept && (await double.intercept(req, res))) {
      record(req, res.statusCode, null)
      return
    }
    const verdict = verifyToken(req.headers.authorization, keyring, Date.now() / 1000)
    if (!verdict.ok) return reject(req, res, null, 401, verdict.code, {}, req.method === "POST")
    const { claims, key } = verdict
    const version = req.headers["stage1-contract-version"]
    if (version !== String(CONTRACT_VERSION)) {
      return reject(req, res, claims, 400, "unsupported_version", { supported: [CONTRACT_VERSION] }, req.method === "POST")
    }
    const path = req.url ?? ""
    if (req.method === "GET" && path === "/v1/epoch") return send(req, res, claims, 200, { contract_version: CONTRACT_VERSION, epoch })
    if (req.method === "POST" && path === "/v1/jobs") return submit(req, res, claims, key)
    const pathId = (match: RegExpExecArray) => {
      try {
        return decodeURIComponent(match[1])
      } catch {
        return match[1] // a malformed escape is an id nobody issued
      }
    }
    const jobPath = /^\/v1\/jobs\/([^/?]+)$/.exec(path)
    if (req.method === "GET" && jobPath) {
      const id = pathId(jobPath)
      const job = jobs.get(id)
      if (!job || job.run_id !== claims.run) return send(req, res, claims, 404, { job_id: id, state: "unknown" })
      return send(req, res, claims, 200, view(job))
    }
    const artifactPath = /^\/v1\/artifacts\/([^/?]+)$/.exec(path)
    if (req.method === "GET" && artifactPath) return readArtifact(req, res, claims, pathId(artifactPath))
    reject(req, res, claims, 404, "not_found")
  }

  const server = createServer((req, res) => {
    route(req, res).catch((err: unknown) => {
      if (!res.headersSent) send(req, res, null, 500, { detail: String(err) })
    })
  })
  await new Promise<void>((resolve) => server.listen(opts.port ?? 0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo

  const double: Stage1Double = {
    url: `http://127.0.0.1:${port}`,
    keyring,
    signer: keyring[0],
    epoch: () => epoch,
    ledger: () => ledger.map((e) => ({ ...e })),
    start,
    finish,
    rewrite,
    evict: deleteJob,
    restart: () => {
      epoch = newEpoch()
      jobs.clear()
      keys.clear()
      artifacts.clear()
      for (const t of timers) clearTimeout(t)
      timers.clear()
    },
    rotateKeys,
    ignoreKey: false,
    queueFull: false,
    onAccept: null,
    onView: null,
    onArtifact: null,
    intercept: null,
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
