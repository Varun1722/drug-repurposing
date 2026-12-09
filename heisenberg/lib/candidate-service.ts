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
//
// 007d adds a second job kind on the same service, known-treatment overlap: a separate retrieval
// source with its own result type. Each poller refuses a job of the other kind, and the overlap
// result is parsed strictly and its arithmetic re-checked here (the Python side checks it too).

import { z } from "zod/v4"
import type {
  CombinedResult,
  DiseaseMatch,
  OverlapControl,
  OverlapDonor,
  OverlapRow,
  TreatmentOverlapResult,
} from "@/lib/candidate-types"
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

async function submitJob(path: string, payload: Record<string, unknown>): Promise<{ jobId: string }> {
  const res = await call(
    path,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    15_000
  )
  const body = await responseJson<unknown>(res, SOURCE)
  if (!isObject(body) || typeof body.job_id !== "string" || body.job_id === "") {
    throw bad("submit reply carried no job_id")
  }
  return { jobId: body.job_id }
}

export async function submitCandidateJob(request: CandidateRequest): Promise<{ jobId: string }> {
  return submitJob("/submit", {
    query: request.query,
    ...(request.variant !== undefined && { variant: request.variant }),
    ...(request.topK !== undefined && { top_k: request.topK }),
    ...(request.matrixOnly !== undefined && { matrix_only: request.matrixOnly }),
  })
}

type JobKind = "candidates" | "treatment_overlap"

type RawJobStatus =
  | { state: "queued" | "running" | "unknown"; jobId: string }
  | { state: "done"; jobId: string; result: Record<string, unknown> }
  | { state: "failed"; jobId: string; error: CandidateJobError }

/** `kindRequired`: refuse a reply without `kind` too (older services sent none for candidates). */
async function pollJob(jobId: string, kind: JobKind, kindRequired: boolean): Promise<RawJobStatus> {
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
  if (body.kind !== kind && (kindRequired || body.kind !== undefined)) {
    throw bad(`expected a ${kind} job, got kind ${JSON.stringify(body.kind)}`)
  }
  switch (body.state) {
    case "queued":
    case "running":
      return { state: body.state, jobId }
    case "done":
      if (!isObject(body.result) || typeof body.result.status !== "string") {
        throw bad("a done job carried no result")
      }
      return { state: "done", jobId, result: body.result }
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

export async function pollCandidateJob(jobId: string): Promise<CandidateJobStatus> {
  const status = await pollJob(jobId, "candidates", false)
  if (status.state !== "done") return status
  return { ...status, result: status.result as unknown as CombinedResult }
}

// ---------- 007d: known-treatment overlap ----------

export interface TreatmentOverlapRequest {
  /** A disease name, synonym or MONDO id. */
  query: string
  /** Rows to return, 0 to 100. Required: it changes the result. */
  topK: number
}

export type TreatmentOverlapJobStatus =
  | { state: "queued" | "running"; jobId: string }
  | { state: "done"; jobId: string; result: TreatmentOverlapResult }
  | { state: "failed"; jobId: string; error: CandidateJobError }
  | { state: "unknown"; jobId: string }

export async function submitTreatmentOverlapJob(request: TreatmentOverlapRequest): Promise<{ jobId: string }> {
  return submitJob("/submit/treatment-overlap", { query: request.query, top_k: request.topK })
}

export async function pollTreatmentOverlapJob(jobId: string): Promise<TreatmentOverlapJobStatus> {
  const status = await pollJob(jobId, "treatment_overlap", true)
  if (status.state !== "done") return status
  return { ...status, result: parseTreatmentOverlapResult(status.result) }
}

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
