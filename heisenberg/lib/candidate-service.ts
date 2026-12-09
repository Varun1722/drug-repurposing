// The one client for the stage 1 worker (services/stage1/src/stage1/serve.py), contract v1 (slice 008s):
// GET /v1/epoch, POST /v1/jobs, GET /v1/jobs/{id}, GET /v1/artifacts/{id}. Every call carries a
// run-scoped HMAC token minted here per call and `Stage1-Contract-Version: 1`. The wire types come from
// the worker's OpenAPI document (lib/stage1-api.d.ts, `pnpm stage1:types`); each zod schema below is
// checked against its generated type, so `tsc` fails when either side drifts.
//
// Two words are kept apart, as on the worker. `state` is the job's (queued, running, done, failed;
// `unknown` for an id the worker does not know, has evicted, or holds for another run). The result's
// `status` is the science's (ok, choose, unresolved, not_covered).
//
// One attempt per call: the workflow (lib/stage1-job-workflow.ts) does the retrying, as whole Inngest
// steps. Every error message starts with `<reason>: ` (a stage_jobs reason word). `service_unavailable`
// (a connection failure, a timeout, HTTP 502/503/504) is a plain Error, so it is retried; every other
// failure is an ExternalCallError with `retryable: false`. Messages never carry the token, the secret
// or the worker's address (`<stage1>` stands for it).
//
// 007d's second job kind, known-treatment overlap, has a strict parser with its arithmetic re-checked
// (parseTreatmentOverlapResult); the candidates table is hashed, not parsed (008b parses it).

import { createHash, createHmac } from "node:crypto"
import { z } from "zod/v4"
import { assert } from "@/lib/assert"
import { canonicalJson } from "@/lib/candidate-records"
import type {
  DiseaseMatch,
  OverlapControl,
  OverlapDonor,
  OverlapRow,
  TreatmentOverlapResult,
} from "@/lib/candidate-types"
import { ExternalCallError, type FailureKind } from "@/lib/retry"
import { isRunId } from "@/lib/runs"
import type { components } from "@/lib/stage1-api"

type Schemas = components["schemas"]

const SOURCE = "stage1"
export const STAGE1_CONTRACT_VERSION = 1
export const TOKEN_AUDIENCE = "heisenberg-stage1-jobs"
/** The worker refuses a token living longer (TOKEN_LIFETIME_S_MAX); one is minted per call. */
export const TOKEN_LIFETIME_S = 60
/** A job view is under 1 KB; a reply this big is not one. */
export const STATUS_BYTES_MAX = 16_384
/** Candidates at top_k 1,000 are about 4 MB; the worker fails a larger result `artifact_too_large`. */
export const ARTIFACT_BYTES_MAX = 8 * 1024 * 1024
export const EPOCH_TIMEOUT_MS = 5_000
export const SUBMIT_TIMEOUT_MS = 15_000
export const STATUS_TIMEOUT_MS = 20_000
/** Reading up to 8 MiB from loopback; the same budget as a status read. */
export const ARTIFACT_TIMEOUT_MS = 20_000
/** The artifact's format per kind; a different one is `artifact_mismatch`. */
export const RESULT_VERSIONS = { candidates: 1, treatment_overlap: 1 } as const

export type Stage1JobKind = "candidates" | "treatment_overlap"
export const STAGE1_STEPS = {
  candidates: "stage1_candidates",
  treatment_overlap: "stage1_treatment_overlap",
} as const

// ---------- wire schemas (each checked against the generated OpenAPI type below) ----------

const HEX32 = /^[0-9a-f]{32}$/
const SHA256_HEX = /^[0-9a-f]{64}$/
const Timestamp = z.string()

export const CandidatesRequestSchema = z.strictObject({
  query: z.string(),
  variant: z.enum(["transformed", "raw"]),
  top_k: z.number().int(),
  matrix_only: z.boolean(),
})
export const TreatmentOverlapRequestSchema = z.strictObject({ query: z.string(), top_k: z.number().int() })
export type CandidatesRequest = z.infer<typeof CandidatesRequestSchema>
export type TreatmentOverlapRequest = z.infer<typeof TreatmentOverlapRequestSchema>
export type Stage1Request<K extends Stage1JobKind> = K extends "candidates" ? CandidatesRequest : TreatmentOverlapRequest

const EpochReplySchema = z.strictObject({ contract_version: z.literal(1), epoch: z.string().min(1) })
const ArtifactRefSchema = z.strictObject({
  artifact_id: z.string().regex(HEX32),
  result_version: z.number().int(),
  sha256: z.string().regex(SHA256_HEX),
  bytes: z.number().int().nonnegative(),
})
const JobErrorSchema = z.strictObject({
  code: z.enum(["runner_error", "artifact_too_large"]),
  exception: z.string().regex(/^[A-Za-z0-9_]{1,64}$/),
})
const jobViewShape = {
  contract_version: z.literal(1),
  job_id: z.string().regex(HEX32),
  kind: z.enum(["candidates", "treatment_overlap"]),
  run_id: z.string(),
  idempotency_key: z.string(),
  epoch: z.string(),
  request_sha256: z.string().regex(SHA256_HEX),
  state: z.enum(["queued", "running", "done", "failed"]),
  submitted_at: Timestamp,
  started_at: Timestamp.nullable(),
  finished_at: Timestamp.nullable(),
  artifact: ArtifactRefSchema.nullable(),
  error: JobErrorSchema.nullable(),
}
const JobViewSchema = z.strictObject(jobViewShape)
const SubmittedJobSchema = z.strictObject({ ...jobViewShape, created: z.boolean() })
const UnknownJobSchema = z.strictObject({ job_id: z.string(), state: z.literal("unknown") })
const RejectionSchema = z.strictObject({
  contract_version: z.literal(1),
  error: z.enum([
    "credential_missing",
    "credential_invalid",
    "credential_expired",
    "request_too_large",
    "key_run_mismatch",
    "epoch_changed",
    "key_conflict",
    "run_jobs_max",
    "queue_full",
    "unknown_artifact",
    "artifact_corrupt",
  ]),
})
const UnsupportedVersionSchema = z.strictObject({
  contract_version: z.literal(1),
  error: z.literal("unsupported_version"),
  supported: z.array(z.number().int()),
})
const InvalidRequestSchema = z.strictObject({
  contract_version: z.literal(1),
  error: z.literal("invalid_request"),
  fields: z.array(z.string()),
})

export type Stage1JobView = z.infer<typeof JobViewSchema>
export type Stage1ArtifactRef = z.infer<typeof ArtifactRefSchema>
export type Stage1JobError = z.infer<typeof JobErrorSchema>

// Exact type equality, in both directions: a field added, dropped, renamed or retyped on either side fails tsc.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T
export type Stage1WireDriftCheck = [
  Assert<Equal<CandidatesRequest, Schemas["CandidateRequest"]>>,
  Assert<Equal<TreatmentOverlapRequest, Schemas["TreatmentOverlapRequest"]>>,
  Assert<Equal<z.infer<typeof EpochReplySchema>, Schemas["EpochReply"]>>,
  Assert<Equal<Stage1ArtifactRef, Schemas["ArtifactRef"]>>,
  Assert<Equal<Stage1JobError, Schemas["JobError"]>>,
  Assert<Equal<Stage1JobView, Schemas["JobView"]>>,
  Assert<Equal<z.infer<typeof SubmittedJobSchema>, Schemas["SubmittedJob"]>>,
  Assert<Equal<z.infer<typeof UnknownJobSchema>, Schemas["UnknownJob"]>>,
  Assert<Equal<z.infer<typeof RejectionSchema>, Schemas["Rejection"]>>,
  Assert<Equal<z.infer<typeof UnsupportedVersionSchema>, Schemas["UnsupportedVersion"]>>,
  Assert<Equal<z.infer<typeof InvalidRequestSchema>, Schemas["InvalidRequest"]>>,
]

// ---------- the signer and the token ----------

export interface Stage1Signer {
  kid: string
  caller: string
  secret: Buffer
}

const NAME = /^[A-Za-z0-9_.-]{1,64}$/
const B64URL = /^[A-Za-z0-9_-]+$/
/** HMAC-SHA256 wants a key of at least its output's size (the worker's SECRET_BYTES_MIN). */
const SECRET_BYTES_MIN = 32

/** `kid:caller:secret_b64url`, the worker's keyring entry form. The message never shows the value. */
export function parseSigner(value: string): Stage1Signer {
  const parts = value.split(":")
  if (parts.length !== 3) throw new Error("stage 1 signing key: not kid:caller:secret")
  const [kid, caller, secret] = parts
  if (!NAME.test(kid) || !NAME.test(caller)) throw new Error("stage 1 signing key: invalid kid or caller")
  // Base64url without padding; a length of 1 mod 4 is no encoding of any bytes.
  if (!B64URL.test(secret) || secret.length % 4 === 1) throw new Error("stage 1 signing key: secret is not base64url")
  const bytes = Buffer.from(secret, "base64url")
  if (bytes.length < SECRET_BYTES_MIN) throw new Error(`stage 1 signing key: secret under ${SECRET_BYTES_MIN} bytes`)
  return { kid, caller, secret: bytes }
}

export function signerFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): Stage1Signer {
  const value = env.STAGE1_JOB_SIGNING_KEY
  if (!value) throw new Error("STAGE1_JOB_SIGNING_KEY is not set: run `pnpm stage1:dev-key`")
  return parseSigner(value)
}

/** The run id as the token and the idempotency key carry it: one form, lower case. */
export function stage1RunId(runId: string): string {
  assert(isRunId(runId), "stage 1 token: run id is not a uuid")
  return runId.toLowerCase()
}

/** `<b64url(claims)>.<b64url(HMAC-SHA256(secret, first part))>`, valid for TOKEN_LIFETIME_S from nowS. */
export function mintStage1Token(signer: Stage1Signer, runId: string, nowS: number): string {
  const iat = Math.floor(nowS)
  const claims = { aud: TOKEN_AUDIENCE, iss: signer.caller, kid: signer.kid, run: stage1RunId(runId), iat, exp: iat + TOKEN_LIFETIME_S }
  const first = Buffer.from(JSON.stringify(claims), "utf8").toString("base64url")
  return `${first}.${createHmac("sha256", signer.secret).update(first, "ascii").digest("base64url")}`
}

/** sha256 of the canonical JSON of `{kind, request}` (the worker's `request_digest`). */
export function requestDigest(kind: Stage1JobKind, request: CandidatesRequest | TreatmentOverlapRequest): string {
  return createHash("sha256").update(canonicalJson({ kind, request }), "utf8").digest("hex")
}

// ---------- HTTP ----------

export interface Stage1Client {
  baseUrl: string
  signer: Stage1Signer
  nowS?: () => number
}

/** Loopback only until a deployment is authorised (008b): the worker's address is never a public host. */
const STAGE1_HOSTS = new Set(["127.0.0.1", "localhost"])

/** The client from STAGE1_API_URL and STAGE1_JOB_SIGNING_KEY. Throws unless the URL parses, is http(s) and its host is 127.0.0.1 or localhost. */
export function stage1ClientFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): Stage1Client {
  const baseUrl = env.STAGE1_API_URL
  if (!baseUrl) throw new Error("STAGE1_API_URL is not set")
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : null
  // The message never shows the value: it could carry a credential.
  if (url === null || (url.protocol !== "http:" && url.protocol !== "https:")) throw new Error("STAGE1_API_URL is not an http(s) URL")
  if (!STAGE1_HOSTS.has(url.hostname)) throw new Error("STAGE1_API_URL must be on 127.0.0.1 or localhost")
  if (url.username !== "" || url.password !== "") throw new Error("STAGE1_API_URL must not carry credentials")
  return { baseUrl, signer: signerFromEnv(env) }
}

type Reason =
  | "bad_response"
  | "invalid_request"
  | "unauthorized"
  | "key_conflict"
  | "unsupported_version"
  | "limit_exceeded"
  | "artifact_mismatch"

const KINDS: Record<Reason, FailureKind> = {
  bad_response: "bad_response",
  invalid_request: "client",
  unauthorized: "auth",
  key_conflict: "conflict",
  unsupported_version: "client",
  limit_exceeded: "client",
  artifact_mismatch: "bad_response",
}

/** A failure retrying cannot fix. */
function fail(reason: Reason, what: string, status?: number): ExternalCallError {
  return new ExternalCallError(SOURCE, KINDS[reason], `${reason}: ${SOURCE} ${what}`, { status, retryable: false })
}

/** A failure that may clear: retried by the workflow. */
const unavailable = (what: string) => new Error(`service_unavailable: ${SOURCE} ${what}`)

const bad = (what: string) => fail("bad_response", what)

/** A 422's field paths: dotted names or `*`, as the worker builds them; at most as many as it sends. */
const FIELD_PATH = /^[a-z_*]{1,32}(\.[a-z_*]{1,32}){0,3}$/
const INVALID_FIELDS_MAX = 10

const nowSeconds = () => Date.now() / 1000

async function send(
  client: Stage1Client,
  runId: string,
  request: { method: "GET" | "POST"; path: string; body?: string; timeoutMs: number }
): Promise<{ res: Response; what: string; signal: AbortSignal }> {
  const what = `${request.method} <stage1>${request.path}`
  const token = mintStage1Token(client.signer, runId, (client.nowS ?? nowSeconds)())
  const headers: Record<string, string> = {
    authorization: `Bearer ${token}`,
    "stage1-contract-version": String(STAGE1_CONTRACT_VERSION),
  }
  if (request.body !== undefined) headers["content-type"] = "application/json"
  // The same signal bounds the body read: the timeout covers the whole exchange.
  const signal = AbortSignal.timeout(request.timeoutMs)
  try {
    const res = await fetch(`${client.baseUrl.replace(/\/$/, "")}${request.path}`, {
      method: request.method,
      headers,
      body: request.body,
      signal,
      redirect: "error",
    })
    return { res, what, signal }
  } catch (error) {
    // Only the error's name: undici's message and cause can carry the address.
    throw unavailable(`${what}: ${error instanceof Error ? error.name : "fetch failed"}`)
  }
}

/** The body, counted while read; null past maxBytes (the rest is not read). */
async function readCapped(res: Response, maxBytes: number, what: string): Promise<Buffer | null> {
  const declared = Number(res.headers.get("content-length") ?? Number.NaN)
  const reader = res.body?.getReader()
  if (reader === undefined) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    if (declared > maxBytes) {
      await reader.cancel()
      return null
    }
    // Ends at the body's end, at maxBytes, or at the call's timeout (the fetch signal aborts the read).
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks)
      size += value.byteLength
      if (size > maxBytes) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } catch (error) {
    throw unavailable(`${what}: reading the reply: ${error instanceof Error ? error.name : "failed"}`)
  }
}

const UTF8 = new TextDecoder("utf-8", { fatal: true })

/** A reply body as JSON, at most STATUS_BYTES_MAX; undefined when it is not JSON. */
async function readJson(res: Response, what: string): Promise<unknown> {
  const bytes = await readCapped(res, STATUS_BYTES_MAX, what)
  if (bytes === null) throw bad(`${what}: reply over ${STATUS_BYTES_MAX} bytes`)
  try {
    return JSON.parse(UTF8.decode(bytes)) as unknown
  } catch {
    return undefined
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown, what: string): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw bad(`${what}: reply breaks the contract`)
  return parsed.data
}

/** Any status the call did not expect, as its reason (the contract's table). */
async function rejected(res: Response, what: string): Promise<never> {
  const status = res.status
  const at = `${what}: HTTP ${status}`
  if (status === 502 || status === 503 || status === 504) {
    await res.body?.cancel()
    throw unavailable(at)
  }
  const body = await readJson(res, what)
  const code = RejectionSchema.safeParse(body)
  const detail = code.success ? `${at} ${code.data.error}` : at
  if (status === 401 || status === 403) throw fail("unauthorized", detail, status)
  if (status === 400 && UnsupportedVersionSchema.safeParse(body).success) {
    throw fail("unsupported_version", `${at} unsupported_version`, status)
  }
  if (status === 409 && code.success && code.data.error === "key_conflict") throw fail("key_conflict", detail, status)
  if (status === 413 || status === 429) throw fail("limit_exceeded", detail, status)
  if (status === 422) {
    const fields = InvalidRequestSchema.safeParse(body)
    // Field paths only, and only path-shaped ones: the message never carries text the worker echoed.
    const paths = fields.success ? fields.data.fields.filter((f) => FIELD_PATH.test(f)).slice(0, INVALID_FIELDS_MAX) : []
    throw fail("invalid_request", `${at} ${paths.join(", ")}`.trimEnd(), status)
  }
  throw fail("bad_response", detail, status)
}

/** A view whose state, artifact and error disagree breaks the contract. */
function checkView<T extends Stage1JobView>(view: T, what: string): T {
  if ((view.state === "done") !== (view.artifact !== null)) throw bad(`${what}: artifact iff done`)
  if ((view.state === "failed") !== (view.error !== null)) throw bad(`${what}: error iff failed`)
  return view
}

// ---------- the four calls ----------

export async function getEpoch(client: Stage1Client, runId: string): Promise<string> {
  const { res, what } = await send(client, runId, { method: "GET", path: "/v1/epoch", timeoutMs: EPOCH_TIMEOUT_MS })
  if (res.status !== 200) return rejected(res, what)
  return parse(EpochReplySchema, await readJson(res, what), what).epoch
}

/** One submit; `kind` and `request` agree (a union per kind), so the body is checked against the generated type. */
export type SubmitInput = {
  [K in Stage1JobKind]: { runId: string; kind: K; idempotencyKey: string; epoch: string; request: Stage1Request<K> }
}[Stage1JobKind]
export type SubmitResult = { kind: "job"; view: Stage1JobView; created: boolean } | { kind: "epoch_changed" }

/** The POST /v1/jobs body, checked field by field against the worker's schema (tsc fails on drift either way). */
function submitBody(input: SubmitInput): Schemas["SubmitBody"] {
  const common = { idempotency_key: input.idempotencyKey, epoch: input.epoch }
  switch (input.kind) {
    case "candidates":
      return { ...common, kind: input.kind, request: input.request } satisfies Schemas["CandidatesSubmit"]
    case "treatment_overlap":
      return { ...common, kind: input.kind, request: input.request } satisfies Schemas["TreatmentOverlapSubmit"]
  }
}

/** POST /v1/jobs: 202 a new job, 200 the key's own job (a replay), 409 epoch_changed; else it throws. */
export async function submitStage1Job(client: Stage1Client, input: SubmitInput): Promise<SubmitResult> {
  const body = JSON.stringify(submitBody(input))
  const { res, what } = await send(client, input.runId, { method: "POST", path: "/v1/jobs", body, timeoutMs: SUBMIT_TIMEOUT_MS })
  if (res.status === 200 || res.status === 202) {
    const { created, ...view } = parse(SubmittedJobSchema, await readJson(res, what), what)
    if (created !== (res.status === 202)) throw bad(`${what}: created disagrees with HTTP ${res.status}`)
    if (view.kind !== input.kind) throw bad(`${what}: a ${view.kind} job for a ${input.kind} submit`)
    return { kind: "job", view: checkView(view, what), created }
  }
  if (res.status === 409) {
    const reply = await readJson(res, what)
    const code = RejectionSchema.safeParse(reply)
    if (code.success && code.data.error === "epoch_changed") return { kind: "epoch_changed" }
    if (code.success && code.data.error === "key_conflict") throw fail("key_conflict", `${what}: HTTP 409 key_conflict`, 409)
    throw bad(`${what}: HTTP 409 breaks the contract`)
  }
  return rejected(res, what)
}

/** GET /v1/jobs/{id}: the view, or `unknown` (never issued, evicted, or another run's: the worker cannot say which). */
export async function readStage1Job(
  client: Stage1Client,
  runId: string,
  jobId: string
): Promise<Stage1JobView | { state: "unknown"; jobId: string }> {
  const path = `/v1/jobs/${encodeURIComponent(jobId)}`
  const { res, what } = await send(client, runId, { method: "GET", path, timeoutMs: STATUS_TIMEOUT_MS })
  if (res.status === 200) return checkView(parse(JobViewSchema, await readJson(res, what), what), what)
  if (res.status === 404) {
    // Only the worker's own answer for this id counts; any other 404 (a wrong address, a proxy) is not one.
    const gone = parse(UnknownJobSchema, await readJson(res, what), what)
    if (gone.job_id !== jobId) throw bad(`${what}: 404 for another job id`)
    return { state: "unknown", jobId }
  }
  return rejected(res, what)
}

/**
 * GET /v1/artifacts/{id}: the exact bytes, checked (count, sha256, header) before they are parsed. An
 * artifact the worker does not hold throws ExternalCallError with `status` 404 (kind `not_found`).
 */
export async function readStage1Artifact(client: Stage1Client, runId: string, artifact: Stage1ArtifactRef): Promise<unknown> {
  const path = `/v1/artifacts/${encodeURIComponent(artifact.artifact_id)}`
  const { res, what } = await send(client, runId, { method: "GET", path, timeoutMs: ARTIFACT_TIMEOUT_MS })
  if (res.status === 404) {
    // The worker no longer holds it (evicted or restarted), or never did: status 404 lets a caller tell.
    const gone = RejectionSchema.safeParse(await readJson(res, what))
    if (!gone.success || gone.data.error !== "unknown_artifact") throw bad(`${what}: HTTP 404 breaks the contract`)
    throw new ExternalCallError(SOURCE, "not_found", `bad_response: ${SOURCE} ${what}: HTTP 404 unknown_artifact`, { status: 404 })
  }
  if (res.status !== 200) return rejected(res, what)
  const header = res.headers.get("stage1-artifact-sha256")
  const bytes = await readCapped(res, ARTIFACT_BYTES_MAX, what)
  if (bytes === null) throw fail("artifact_mismatch", `${what}: over ${ARTIFACT_BYTES_MAX} bytes`)
  if (bytes.length !== artifact.bytes) throw fail("artifact_mismatch", `${what}: ${bytes.length} bytes, view says ${artifact.bytes}`)
  const sha256 = createHash("sha256").update(bytes).digest("hex")
  if (sha256 !== artifact.sha256) throw fail("artifact_mismatch", `${what}: sha256 differs from the view's`)
  if (header !== artifact.sha256) throw fail("artifact_mismatch", `${what}: sha256 header differs from the view's`)
  try {
    return JSON.parse(UTF8.decode(bytes)) as unknown
  } catch {
    throw bad(`${what}: artifact is not UTF-8 JSON`)
  }
}

// ---------- 007d: known-treatment overlap ----------

/** Rows a treatment-overlap job may return (the service's TOP_K_MAX). */
export const OVERLAP_TOP_K_MAX = 100
/** Jaccard crosses the wire unrounded; JSON round-trips a float exactly, so this only absorbs a different division. */
export const JACCARD_TOLERANCE = 1e-12
/** A score is rounded to 9 decimals on the service, so a re-summed score may differ by under 1e-9. */
export const SCORE_TOLERANCE = 1e-9

const count = z.number().int().nonnegative()
const rank = z.number().int().positive()
const MONDO_ID = /^MONDO:\d{7}$/
const PRIMEKG_NODE_ID = /^\d+(_\d+)*$/
const MondoId = z.string().regex(MONDO_ID)
const EcDrugId = z.string().regex(/^EC:\d+$/)

const DiseaseMatchSchema = z.strictObject({
  mondo_id: MondoId,
  name: z.string(),
  match_type: z.string(),
  matched_text: z.string(),
  in_matrix_filter: z.boolean(),
  prevalence_world: z.string().nullable(),
}) satisfies z.ZodType<DiseaseMatch>

const drugShape = {
  drug_ec_id: EcDrugId,
  drug_name: z.string().nullable(),
  drug_curie: z.string().nullable(),
  drugbank_id: z.string().nullable(),
}

const OverlapControlSchema = z.strictObject({
  ...drugShape,
  known_for_mondo_ids: z.array(MondoId),
}) satisfies z.ZodType<OverlapControl>

const OverlapRowSchema = z.strictObject({
  ...drugShape,
  score: z.number(),
  rank,
  rank_lo: rank,
  rank_hi: rank,
  tied: z.boolean(),
  in_common_pool: z.boolean(),
  trained_negative_for: z.array(MondoId),
  donor_group_ids: z.array(z.string().min(1)),
}) satisfies z.ZodType<OverlapRow>

const OverlapDonorSchema = z.strictObject({
  group_id: z.string().min(1),
  basis: z.enum(["primekg_node", "mondo_id", "other_vocabulary"]),
  name: z.string().nullable(),
  n_known: count,
  n_shared: count,
  jaccard: z.number(),
}) satisfies z.ZodType<OverlapDonor>

const TreatmentOverlapResultSchema = z.strictObject({
  schema_version: z.literal(1),
  source: z.literal("treatment_overlap"),
  query: z.string(),
  status: z.enum(["ok", "choose", "unresolved", "no_evidence"]),
  reason: z
    .enum(["no_known_drug_for_the_disease", "no_similar_disease", "no_similar_disease_knows_another_drug"])
    .nullable(),
  disease: DiseaseMatchSchema.nullable(),
  choices: z.array(DiseaseMatchSchema),
  group: z
    .strictObject({
      group_id: z.string().min(1),
      basis: z.enum(["primekg_node", "mondo_id"]),
      member_mondo_ids: z.array(MondoId).min(1),
    })
    .nullable(),
  snapshot: z.strictObject({
    matrix_revision: z.string(),
    matrix_last_modified: z.string(),
    drug_list_revision: z.string(),
    disease_list_revision: z.string(),
    nodes_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
  settings: z.strictObject({
    top_k: count.max(OVERLAP_TOP_K_MAX),
    top_k_max: z.literal(OVERLAP_TOP_K_MAX),
    score_decimals: z.literal(9),
    similarity: z.literal("jaccard"),
    donor_exclusions: z.tuple([z.literal("self_group")]),
    tie_break: z.literal("score_desc_then_drug_ec_id_asc"),
    controls_basis: z.literal("matrix_snapshot_known_positives"),
  }),
  knowledge: z.strictObject({ n_pairs: count, n_from_labels: count, n_from_flags: count, n_dropped_not_live: count }),
  population: z
    .strictObject({
      n_live: count,
      n_controls: count,
      n_universe: count,
      n_supported: count,
      n_unsupported: count,
      n_returned: count,
      n_trained_negative: count,
    })
    .nullable(),
  common_pool: z
    .strictObject({ n_pool: count, n_supported: count, n_unsupported: count, n_controls: count })
    .nullable(),
  n_donors: count.nullable(),
  donors: z.array(OverlapDonorSchema),
  rows: z.array(OverlapRowSchema),
  controls: z.array(OverlapControlSchema),
}) satisfies z.ZodType<TreatmentOverlapResult>

type Answered = TreatmentOverlapResult & {
  disease: DiseaseMatch
  group: NonNullable<TreatmentOverlapResult["group"]>
  population: NonNullable<TreatmentOverlapResult["population"]>
  common_pool: NonNullable<TreatmentOverlapResult["common_pool"]>
  n_donors: number
}

/** External data: every broken rule is `bad_response`, never an assert. */
function check(ok: boolean, what: string): void {
  if (!ok) throw bad(`treatment overlap result: ${what}`)
}

/** status, reason and which parts are null agree; returns the result narrowed when it has a disease. */
function checkShape(r: TreatmentOverlapResult): Answered | null {
  if (r.status === "choose" || r.status === "unresolved") {
    check(
      r.reason === null &&
        r.disease === null &&
        r.group === null &&
        r.population === null &&
        r.common_pool === null &&
        r.n_donors === null &&
        r.donors.length === 0 &&
        r.rows.length === 0 &&
        r.controls.length === 0,
      `${r.status} carries a disease, counts or rows`
    )
    check((r.status === "choose") === r.choices.length > 0, `${r.status} with ${r.choices.length} choices`)
    return null
  }
  const { disease, group, population, common_pool, n_donors } = r
  if (disease === null || group === null || population === null || common_pool === null || n_donors === null) {
    throw bad(`treatment overlap result: ${r.status} without its disease, group or counts`)
  }
  check(r.choices.length === 0, `${r.status} with choices`)
  if (r.status === "ok") {
    check(r.reason === null && population.n_supported > 0, "ok without a supported drug")
    check(population.n_controls > 0 && n_donors > 0, "ok without known drugs or donors")
  } else {
    check(
      r.rows.length === 0 && r.donors.length === 0 && population.n_supported === 0,
      "no_evidence with rows, donors or supported drugs"
    )
    check(
      (r.reason === "no_known_drug_for_the_disease" && population.n_controls === 0) ||
        (r.reason === "no_similar_disease" && population.n_controls > 0 && n_donors === 0) ||
        (r.reason === "no_similar_disease_knows_another_drug" && n_donors > 0),
      `no_evidence reason ${JSON.stringify(r.reason)} disagrees with the counts`
    )
  }
  return { ...r, disease, group, population, common_pool, n_donors }
}

/** The group is the disease's own unit: its MONDO id, or the PrimeKG node whose id names its members. */
function checkGroup(r: Answered): void {
  const { group_id, basis, member_mondo_ids } = r.group
  const members = JSON.stringify(member_mondo_ids)
  if (basis === "mondo_id") {
    check(
      group_id === r.disease.mondo_id && members === JSON.stringify([r.disease.mondo_id]),
      "a mondo_id group is not the disease alone"
    )
  } else {
    check(PRIMEKG_NODE_ID.test(group_id), "a primekg_node group id is not a PrimeKG disease node id")
    // As crosswalk.mondo_ids_from_node_id: each part is a MONDO number, padded to 7 digits.
    const fromId = group_id.split("_").map((part) => `MONDO:${String(Number(part)).padStart(7, "0")}`)
    check(members === JSON.stringify(fromId), "member_mondo_ids disagree with the PrimeKG node id")
  }
  check(member_mondo_ids.includes(r.disease.mondo_id), "the disease is not a member of its group")
}

/** Sorted, unique, and every id a member of the group. */
function sortedMembers(list: string[], members: ReadonlySet<string>): boolean {
  return list.every((id, i) => members.has(id) && (i === 0 || list[i - 1] < id))
}

function checkCounts(r: Answered): void {
  const p = r.population
  const pool = r.common_pool
  check(p.n_supported + p.n_unsupported === p.n_universe, "supported + unsupported != universe")
  check(p.n_universe + p.n_controls === p.n_live, "universe + controls != live")
  check(
    p.n_returned === r.rows.length && p.n_returned === Math.min(r.settings.top_k, p.n_supported),
    "n_returned is not min(top_k, n_supported)"
  )
  check(r.controls.length === p.n_controls, "controls != n_controls")
  check(pool.n_supported + pool.n_unsupported + pool.n_controls <= pool.n_pool, "pool parts exceed the pool")
  check(r.n_donors >= r.donors.length, "more donors listed than n_donors")
  const members = new Set(r.group.member_mondo_ids)
  r.controls.forEach((c, i) => {
    check(i === 0 || r.controls[i - 1].drug_ec_id < c.drug_ec_id, "controls not in drug_ec_id order")
    check(
      c.known_for_mondo_ids.length > 0 && sortedMembers(c.known_for_mondo_ids, members),
      `control ${i} known_for_mondo_ids empty, unsorted or not members`
    )
  })
  const negativeRows = r.rows.filter((row) => row.trained_negative_for.length > 0).length
  check(
    negativeRows <= p.n_trained_negative && p.n_trained_negative <= p.n_universe,
    "n_trained_negative outside [returned trained negatives, n_universe]"
  )
  const inPool = r.rows.filter((row) => row.in_common_pool).length
  check(inPool <= pool.n_supported, "more returned rows in the common pool than its supported drugs")
  check(p.n_returned !== p.n_supported || inPool === pool.n_supported, "all supported drugs returned, pool count differs")
}

function checkDonors(r: Answered): void {
  const nSelf = r.population.n_controls
  r.donors.forEach((d, i) => {
    check(d.n_shared >= 1 && d.n_known >= d.n_shared, `donor ${i} shares no known drug`)
    check(d.jaccard > 0 && d.jaccard <= 1, `donor ${i} jaccard outside (0, 1]`)
    check(
      Math.abs(d.jaccard - d.n_shared / (nSelf + d.n_known - d.n_shared)) <= JACCARD_TOLERANCE,
      `donor ${i} jaccard is not n_shared / (n_controls + n_known - n_shared)`
    )
    check(d.group_id !== r.group.group_id, `donor ${i} is the disease's own group`)
    const nodeShaped = PRIMEKG_NODE_ID.test(d.group_id)
    const mondoShaped = MONDO_ID.test(d.group_id)
    check(
      (d.basis === "primekg_node" && nodeShaped) ||
        (d.basis === "mondo_id" && mondoShaped) ||
        (d.basis === "other_vocabulary" && !nodeShaped && !mondoShaped),
      `donor ${i} basis disagrees with its id`
    )
    const prev = r.donors[i - 1]
    check(
      prev === undefined ||
        prev.jaccard > d.jaccard ||
        (prev.jaccard === d.jaccard && prev.group_id < d.group_id),
      `donor ${i} out of (jaccard desc, group_id) order`
    )
  })
}

function checkRows(r: Answered): void {
  const donorIndex = new Map(r.donors.map((d, i) => [d.group_id, i]))
  const controls = new Set(r.controls.map((c) => c.drug_ec_id))
  const members = new Set(r.group.member_mondo_ids)
  const seen = new Set<string>()
  const shown = new Set<string>()
  const nSupported = r.population.n_supported
  r.rows.forEach((row, i) => {
    check(!controls.has(row.drug_ec_id), `row ${i} is a control`)
    check(!seen.has(row.drug_ec_id), `row ${i} repeats a drug`)
    seen.add(row.drug_ec_id)
    check(sortedMembers(row.trained_negative_for, members), `row ${i} trained_negative_for unsorted or not members`)
    check(row.rank === i + 1, `row ${i} rank is not its position`)
    check(row.rank_lo <= row.rank && row.rank <= row.rank_hi && row.rank_hi <= nSupported, `row ${i} span`)
    check(row.tied === (row.rank_lo !== row.rank_hi), `row ${i} tied flag disagrees with its span`)
    check(row.donor_group_ids.length > 0, `row ${i} has no donor`)
    let sum = 0
    let last = -1
    for (const groupId of row.donor_group_ids) {
      const at = donorIndex.get(groupId)
      check(at !== undefined && at > last, `row ${i} donors missing or out of the donors' order`)
      last = at ?? last
      sum += r.donors[last].jaccard
      shown.add(groupId)
    }
    check(row.score > 0 && Math.abs(sum - row.score) <= SCORE_TOLERANCE, `row ${i} score is not its donors' sum`)
    const prev = r.rows[i - 1]
    if (prev === undefined) return
    if (prev.score === row.score) {
      check(prev.drug_ec_id < row.drug_ec_id, `row ${i} out of drug_ec_id order in its tie`)
      check(prev.rank_lo === row.rank_lo && prev.rank_hi === row.rank_hi, `row ${i} tie spans differ`)
    } else {
      check(prev.score > row.score, `row ${i} out of score order`)
      check(prev.rank_hi === prev.rank && row.rank_lo === row.rank, `row ${i} shares a span across scores`)
    }
  })
  check(shown.size === r.donors.length, "a donor is behind no returned row")
}

/** Strict schema (an unknown key anywhere is refused), then the contract's arithmetic re-check. */
export function parseTreatmentOverlapResult(value: unknown): TreatmentOverlapResult {
  const parsed = TreatmentOverlapResultSchema.safeParse(value)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw bad(`treatment overlap result: ${issue?.path.join(".") ?? ""}: ${issue?.message ?? "invalid"}`)
  }
  const answered = checkShape(parsed.data)
  if (answered !== null) {
    checkGroup(answered)
    checkCounts(answered)
    checkDonors(answered)
    checkRows(answered)
  }
  return parsed.data
}
