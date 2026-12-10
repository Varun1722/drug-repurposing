// Shared by the 008b tests: the recorded cases as save arguments, an independent canonical JSON and sha256 (the
// expected values in the tests are computed here, never taken from the code under test), a done stage job
// built through lib/stage-jobs.ts, and a way to read a Postgres error whichever driver wrapped it. Not a test file.

import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { type SQL, sql } from "drizzle-orm"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import {
  STAGE1_CANDIDATES_STEP,
  STAGE1_TREATMENT_OVERLAP_STEP,
  type PollLimits,
  type StageJob,
  type StageJobKey,
  recordPoll,
  recordSubmitted,
  reserveStageJob,
} from "../lib/stage-jobs"
import { digestOf } from "./_stage1-double"

export type Obj = Record<string, any>
export const OWNER = "user_test"
export const OTHER_OWNER = "user_other"
export const WEB_PIN = { state: "pinned" as const, value: "0123456789abcdef0123456789abcdef01234567" }
export const EPOCH = "epoch-one"
export const LIMITS: PollLimits = { pollsMax: 60, pollDeadlineMs: 3_600_000 }
export const IN_FLIGHT_MAX = 4

const load = (name: string): Obj => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"))
export const CAND_FIXTURE = load("candidate-ra.recorded.json")
export const OVERLAP_FIXTURE = load("treatment-overlap-ra.recorded.json")

/** The contract's canonical JSON: keys in default string order, arrays in order, no whitespace. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}
export const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")
export const bytesOf = (text: string) => Buffer.byteLength(text, "utf8")

export const candidatesRequest = (): Obj => structuredClone(CAND_FIXTURE.request)
export const overlapRequest = (): Obj => structuredClone(OVERLAP_FIXTURE.provenance.request)
export const candidatesResult = (): Obj => structuredClone(CAND_FIXTURE.result)
export const overlapResult = (): Obj => structuredClone(OVERLAP_FIXTURE.result)

/** The arguments of saveStageOutput for each recorded case, a fresh copy each time (tests edit it). */
export function candidatesInput(result: Obj = candidatesResult(), request: Obj = candidatesRequest()): Obj {
  return {
    kind: "candidates",
    request,
    jobId: CAND_FIXTURE.job_id,
    recordedAt: CAND_FIXTURE.recorded_at,
    result,
    code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
    policy: CAND_FIXTURE.pins.policy,
    budget: CAND_FIXTURE.pins.budget,
  }
}
export function overlapInput(result: Obj = overlapResult(), request: Obj = overlapRequest()): Obj {
  return {
    kind: "treatment_overlap",
    request,
    jobId: OVERLAP_FIXTURE.provenance.job_id,
    recordedAt: OVERLAP_FIXTURE.provenance.recorded_at,
    result,
    code: { web: WEB_PIN, stage1: CAND_FIXTURE.pins.stage1_code },
    policy: CAND_FIXTURE.pins.policy,
    budget: CAND_FIXTURE.pins.budget,
  }
}

/** A result with `n` candidate rows (drugs EC:20000 + i), each a copy of the recorded one: rank i + 1 among candidates. */
export function resultWithRows(n: number): Obj {
  const result = candidatesResult()
  const template = result.candidates[0]
  result.candidates = Array.from({ length: n }, (_, i) => {
    const row = structuredClone(template)
    row.drug_ec_id = `EC:${20000 + i}`
    row.drug_name = `Synthetic drug ${i}`
    row.drug_curie = `CHEBI:${900000 + i}`
    row.drugbank_id = null
    row.matrix.rank_among_candidates = i + 1
    row.txgnn.rank_among_candidates = i + 1
    return row
  })
  return result
}

export const keyFor = (runId: string, kind: "candidates" | "treatment_overlap", round = 1): StageJobKey => ({
  runId,
  step: kind === "candidates" ? STAGE1_CANDIDATES_STEP : STAGE1_TREATMENT_OVERLAP_STEP,
  round,
})

/** A stage_jobs row `done` for `result`, committed with the hash and byte count of its canonical JSON (008a). */
export async function doneJob(db: Db, key: StageJobKey, request: Obj, result: unknown, jobId: string): Promise<StageJob> {
  const kind = key.step === STAGE1_CANDIDATES_STEP ? "candidates" : "treatment_overlap"
  const json = canonical(result)
  await reserveStageJob(db, key, EPOCH, digestOf(kind, request), IN_FLIGHT_MAX)
  await recordSubmitted(db, key, { kind: "job", jobId })
  return recordPoll(db, key, jobId, { state: "done", resultSha256: sha256(json), resultBytes: bytesOf(json) }, LIMITS)
}

/** A run of OWNER with both recorded stages `done`, ready to save. */
export async function runWithDoneJobs(db: Db): Promise<{ runId: string; candKey: StageJobKey; overlapKey: StageJobKey }> {
  const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
  const candKey = keyFor(runId, "candidates")
  const overlapKey = keyFor(runId, "treatment_overlap")
  await doneJob(db, candKey, candidatesRequest(), CAND_FIXTURE.result, CAND_FIXTURE.job_id)
  await doneJob(db, overlapKey, overlapRequest(), OVERLAP_FIXTURE.result, OVERLAP_FIXTURE.provenance.job_id)
  return { runId, candKey, overlapKey }
}

/** Every Error in the cause chain, so a Postgres code or constraint name is found under drizzle's wrapper. */
export function errorChain(err: unknown): Obj[] {
  const out: Obj[] = []
  for (let cur: unknown = err, depth = 0; cur && typeof cur === "object" && depth < 6; depth++) {
    out.push(cur as Obj)
    cur = (cur as Obj).cause
  }
  return out
}
export const pgCode = (err: unknown) => errorChain(err).find((e) => typeof e.code === "string")?.code as string | undefined
export const pgText = (err: unknown) =>
  errorChain(err)
    .map((e) => `${e.message ?? ""} ${e.constraint ?? ""}`)
    .join(" | ")

/** Run `body` and return what it threw (the test fails when it did not throw). */
export async function thrown(body: () => Promise<unknown>): Promise<unknown> {
  try {
    await body()
  } catch (err) {
    return err
  }
  throw new Error("expected the call to throw")
}

type Rows<T> = { rows: T[] }
/** Raw rows through whatever driver `db` is. */
export async function rowsOf<T = Obj>(db: Db, query: SQL): Promise<T[]> {
  return ((await db.execute(query)) as unknown as Rows<T>).rows
}
export async function count(db: Db, table: string, where = "true"): Promise<number> {
  return Number((await rowsOf<{ n: string }>(db, sql.raw(`select count(*)::int as n from ${table} where ${where}`)))[0].n)
}

/** A valid treatment-overlap `no_evidence` result built from the recorded one: no supported drug, so no rows, no donors. */
export function noEvidenceResult(): Obj {
  const r = overlapResult()
  r.status = "no_evidence"
  r.reason = "no_similar_disease_knows_another_drug"
  r.rows = []
  r.donors = []
  r.population = { n_live: 1926, n_controls: 57, n_universe: 1869, n_supported: 0, n_unsupported: 1869, n_returned: 0, n_trained_negative: 0 }
  r.common_pool = { n_pool: 1667, n_supported: 0, n_unsupported: 1667, n_controls: 0 }
  return r
}

/** A candidates result in which TxGNN does not know the disease: the worker's own status word, every TxGNN side null. */
export function txgnnMissingResult(status: "not_in_txgnn_graph" | "not_in_frozen_table"): Obj {
  const r = candidatesResult()
  r.txgnn = { status, source: r.txgnn.source, node: null, evidence: null, n_native_scored: 0, n_not_on_curated_list: 0 }
  for (const list of ["candidates", "known_controls", "excluded"]) {
    for (const row of r[list]) {
      row.txgnn = null
      row.txgnn_status = "not_available"
      row.n_models = 1
    }
  }
  return r
}

/** A result for a `matrix_only` request: TxGNN not run, no TxGNN side anywhere. */
export function matrixOnlyResult(): Obj {
  const r = txgnnMissingResult("not_in_txgnn_graph")
  r.txgnn = { status: "not_run", source: null, node: null, evidence: null, n_native_scored: 0, n_not_on_curated_list: 0 }
  return r
}

/** What the workflow passes the compare as the committed input: the job's remote id, the event's request, the code pins. */
export const committed = (kind: "candidates" | "treatment_overlap") => {
  const input = kind === "candidates" ? candidatesInput() : overlapInput()
  return { jobId: input.jobId as string, request: input.request, code: input.code }
}
