// The 008b restart-and-readback gate: what a researcher reopens after the Next process was killed during polling.
//
//   cd heisenberg && node --import tsx scripts/readback-008b.ts --out <out> [--ids-file <file>] [--write-ids <file>]
//
// `<out>` is the demo's output directory: `pg/` (the PGlite directory, closed) and `expected.json`
// ({ run_id, owner_id, jobs: { candidates, treatment_overlap }, candidates, treatment_overlap }: the two artifacts as the
// worker returned them, fetched by the harness itself, independent of the workflow's saves).
//
// This process starts no Inngest, no worker and no network: any `fetch` fails the gate. It reads the database ONLY
// through the public readers (getRunStageOutcomes, getRunCandidates, getRunOverlapRecord, getStageJob), recomputes every
// hash itself (its own canonical JSON, not lib/candidate-records.ts's), and compares what was saved with the artifacts:
// each saved candidate row with its artifact row, the ranks, the manifest's coverage, the overlap record's rows, its
// population and common pool, the committed hash and byte count, and the job ids. One line per check (`PASS name` or
// `FAIL name: expected=… actual=…`), the three states per kind, and how many rows were compared; exit 0 only when every
// check passed and that number is not 0. `--write-ids` writes the ids of what was read; `--ids-file` fails when they
// differ from an earlier run's file (the same job, the same candidate ids, the same overlap record after a restart).

import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { createHash } from "node:crypto"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { getRunCandidates } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { getRunOverlapRecord } from "../lib/overlap-records"
import { STAGE1_CANDIDATES_STEP, STAGE1_TREATMENT_OVERLAP_STEP, type StageJob, getStageJob } from "../lib/stage-jobs"
import { getRunStageOutcomes } from "../lib/stage-results"

// The gate fails on any fetch. Installed before anything else runs, so a stray call from any code path is caught.
const fetchAttempts: string[] = []
globalThis.fetch = (async (input: unknown) => {
  fetchAttempts.push(String(input))
  throw new Error("readback-008b: no network is allowed")
}) as typeof fetch

type Obj = Record<string, any>
const KINDS = ["candidates", "treatment_overlap"] as const
const STEPS = { candidates: STAGE1_CANDIDATES_STEP, treatment_overlap: STAGE1_TREATMENT_OVERLAP_STEP } as const
const SHOWN_CHARS_MAX = 400 // of each value on a FAIL line

/** Keys in default string order, arrays in order, no whitespace (007a's canonical JSON, written again here on purpose). */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}
const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")
const show = (value: unknown) => {
  const text = value === undefined ? "undefined" : JSON.stringify(value)
  return text.length > SHOWN_CHARS_MAX ? `${text.slice(0, SHOWN_CHARS_MAX)}…` : text
}

let failed = 0
function check(name: string, ok: boolean, expected: unknown, actual: unknown): void {
  if (ok) console.log(`PASS ${name}`)
  else {
    failed++
    console.log(`FAIL ${name}: expected=${show(expected)} actual=${show(actual)}`)
  }
}
const same = (name: string, expected: unknown, actual: unknown) => check(name, canonical(expected) === canonical(actual), expected, actual)

function usage(message: string): never {
  console.error(`readback-008b: ${message}\nusage: node --import tsx scripts/readback-008b.ts --out <out> [--ids-file <file>] [--write-ids <file>]`)
  process.exit(2)
}

function parseArgs(argv: string[]): { out: string; idsFile?: string; writeIds?: string } {
  const args: Record<string, string> = {}
  for (let i = 0; i < argv.length; i += 2) {
    const flag = argv[i]
    if (!["--out", "--ids-file", "--write-ids"].includes(flag) || argv[i + 1] === undefined) usage(`bad argument ${flag}`)
    args[flag] = argv[i + 1]
  }
  if (!args["--out"]) usage("--out is required")
  return { out: resolve(args["--out"]), idsFile: args["--ids-file"], writeIds: args["--write-ids"] }
}

interface Expected {
  run_id: string
  owner_id: string
  jobs: Record<(typeof KINDS)[number], string>
  candidates: Obj
  treatment_overlap: Obj
}

function readExpected(out: string): Expected {
  const file = join(out, "expected.json")
  if (!existsSync(file)) usage(`${file} does not exist`)
  const e = JSON.parse(readFileSync(file, "utf8")) as Obj
  const isObject = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v)
  const ok =
    typeof e.run_id === "string" &&
    typeof e.owner_id === "string" &&
    isObject(e.jobs) &&
    typeof e.jobs.candidates === "string" &&
    typeof e.jobs.treatment_overlap === "string" &&
    isObject(e.candidates) &&
    Array.isArray(e.candidates.candidates) &&
    isObject(e.treatment_overlap) &&
    Array.isArray(e.treatment_overlap.rows)
  if (!ok) usage("expected.json is not { run_id, owner_id, jobs, candidates, treatment_overlap } with both artifacts")
  return e as unknown as Expected
}

/** One reader's failure (an assert on a stored record is a finding, not a crash) is a FAIL line; the others still run. */
async function attempt<T>(name: string, read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read()
  } catch (err) {
    failed++
    console.log(`FAIL ${name}: expected=the reader to return actual=${show(err instanceof Error ? `${err.name}: ${err.message}` : String(err))}`)
    return undefined
  }
}

const RANK_FIELDS = [
  ["matrix", "rank_in_disease"],
  ["matrix", "rank_among_candidates"],
  ["txgnn", "rank_native"],
  ["txgnn", "rank_eligible"],
  ["txgnn", "rank_among_candidates"],
] as const
const ranksOf = (row: Obj | undefined) => RANK_FIELDS.map(([side, field]) => row?.[side]?.[field] ?? null)

type Kind = (typeof KINDS)[number]
type StageOutcomes = NonNullable<Awaited<ReturnType<typeof getRunStageOutcomes>>>
interface Read {
  exp: Expected
  stages: StageOutcomes
  rows: Awaited<ReturnType<typeof getRunCandidates>> & unknown[]
  records: NonNullable<Awaited<ReturnType<typeof getRunOverlapRecord>>>
  jobs: Partial<Record<Kind, StageJob | null | undefined>>
}

/** What the artifact itself says its state, sources and answer word are (written from the worker's words, not from lib/stage-results.ts). */
function expectedArtifact(kind: Kind, artifact: Obj): { state: string; sources: Obj[]; answerStatus: string } {
  if (artifact.status !== "ok") return { state: "no_answer", sources: [], answerStatus: artifact.status }
  const sources =
    kind === "candidates"
      ? [
          { source: "matrix", status: artifact.matrix.status, reason: null },
          { source: "txgnn", status: artifact.txgnn?.status ?? "absent", reason: artifact.txgnn ? null : "block_null" },
        ]
      : [{ source: "treatment_overlap", status: artifact.status, reason: artifact.reason ?? null }]
  return { state: sources.every((s) => s.status === "ok") ? "complete" : "partial", sources, answerStatus: "ok" }
}

/** The three states, per kind: execution (stage_jobs), artifact and acceptance (stage_results). */
function checkStates({ exp, stages }: Read): void {
  same("stages_listed", [...KINDS], stages.map((s) => s.kind))
  for (const kind of KINDS) {
    const stage = stages.find((s) => s.kind === kind)
    const artifact = stage?.artifact as Obj | undefined
    console.log(`states ${kind}: execution=${stage?.execution.state} artifact=${artifact?.state}/${artifact?.saveState}${artifact?.saveReason ? `(${artifact.saveReason})` : ""} acceptance=${stage?.acceptance}`)
    check(`execution_done:${kind}`, stage?.execution.state === "done", "done", stage?.execution.state)
    check(`artifact_saved:${kind}`, artifact?.saveState === "saved" && artifact?.saveReason === null, "saved with no reason", artifact && { saveState: artifact.saveState, saveReason: artifact.saveReason })
    check(`acceptance_unreviewed:${kind}`, stage?.acceptance === "unreviewed", "unreviewed", stage?.acceptance)
    const want = expectedArtifact(kind, exp[kind])
    check(`artifact_state:${kind}`, artifact?.state === want.state, want.state, artifact?.state)
    same(`artifact_sources:${kind}`, want.sources, artifact?.sources)
    check(`artifact_answer_status:${kind}`, artifact?.answerStatus === want.answerStatus, want.answerStatus, artifact?.answerStatus)
  }
}

/** The committed result of each job: its hash and byte count are those of the artifact the harness fetched. */
function checkJobs({ exp, jobs }: Read): void {
  for (const kind of KINDS) {
    const artifactJson = canonical(exp[kind])
    check(`job_id:${kind}`, jobs[kind]?.remoteJobId === exp.jobs[kind], exp.jobs[kind], jobs[kind]?.remoteJobId)
    check(`job_result_hash:${kind}`, jobs[kind]?.resultSha256 === sha256(artifactJson), sha256(artifactJson), jobs[kind]?.resultSha256)
    check(`job_result_bytes:${kind}`, jobs[kind]?.resultBytes === Buffer.byteLength(artifactJson, "utf8"), Buffer.byteLength(artifactJson, "utf8"), jobs[kind]?.resultBytes)
  }
}

/** Candidates: every saved row is the artifact's row, ranks included, under one manifest that matches the artifact. Returns the rows read. */
function checkCandidates({ exp, rows }: Read): number {
  const artifactRows = exp.candidates.candidates as Obj[]
  check("candidates_count", rows.length === artifactRows.length, artifactRows.length, rows.length)
  for (const want of artifactRows) {
    const got = rows.find((r) => r.row.drug_ec_id === want.drug_ec_id)
    check(`candidate_row:${want.drug_ec_id}`, got !== undefined && canonical(got.row) === canonical(want), want, got?.row)
    same(`candidate_ranks:${want.drug_ec_id}`, ranksOf(want), ranksOf(got?.row))
  }
  const manifest = rows[0]?.manifest
  const artifactJson = canonical(exp.candidates)
  same("manifest_coverage", exp.candidates.coverage, manifest?.envelope.coverage)
  check("manifest_result_sha256", manifest?.result_sha256 === sha256(artifactJson), sha256(artifactJson), manifest?.result_sha256)
  check("manifest_result_bytes", manifest?.result_bytes === Buffer.byteLength(artifactJson, "utf8"), Buffer.byteLength(artifactJson, "utf8"), manifest?.result_bytes)
  check("manifest_job_id", manifest?.job_id === exp.jobs.candidates, exp.jobs.candidates, manifest?.job_id)
  return rows.length
}

/** Treatment overlap: one record whose result is the artifact's, row by row. Returns the rows read. */
function checkOverlap({ exp, records, jobs }: Read): number {
  check("overlap_count", records.length === 1, 1, records.length)
  const rec = records[0]?.record
  const artifactRows = exp.treatment_overlap.rows as Obj[]
  const fields = (r: Obj | undefined) => r && [r.score, r.rank, r.rank_lo, r.rank_hi, r.tied, r.in_common_pool]
  for (const want of artifactRows) {
    const got = (rec?.result.rows as Obj[] | undefined)?.find((r) => r.drug_ec_id === want.drug_ec_id)
    same(`overlap_row:${want.drug_ec_id}`, fields(want), fields(got))
  }
  same("overlap_population", exp.treatment_overlap.population, rec?.result.population)
  same("overlap_common_pool", exp.treatment_overlap.common_pool, rec?.result.common_pool)
  const recordHash = rec && sha256(canonical(rec.result))
  const artifactHash = sha256(canonical(exp.treatment_overlap))
  check("overlap_result_sha256", rec !== undefined && rec.result_sha256 === recordHash && recordHash === artifactHash, artifactHash, { stored: rec?.result_sha256, recomputed: recordHash })
  check("overlap_job_id", rec?.job_id === exp.jobs.treatment_overlap, exp.jobs.treatment_overlap, rec?.job_id)
  check("overlap_matches_job_hash", rec !== undefined && rec.result_sha256 === jobs.treatment_overlap?.resultSha256, jobs.treatment_overlap?.resultSha256, rec?.result_sha256)
  return (rec?.result.rows as Obj[] | undefined)?.length ?? 0
}

/** The ids of what was read, for a comparison across a restart. */
function idsOf({ stages, rows, records, jobs }: Read) {
  const candidatesStage = stages.find((s) => s.kind === "candidates")?.artifact as Obj | undefined
  return {
    manifestId: candidatesStage?.manifestId ?? rows[0]?.manifestId ?? null,
    candidateIds: rows.map((r) => r.candidateId).sort(),
    overlapRecordIds: records.map((r) => r.id).sort(),
    stageJobIds: { candidates: jobs.candidates?.id ?? null, treatment_overlap: jobs.treatment_overlap?.id ?? null },
  }
}

async function main(): Promise<void> {
  const { out, idsFile, writeIds } = parseArgs(process.argv.slice(2))
  const exp = readExpected(out)
  const client = new PGlite(join(out, "pg"))
  await client.waitReady
  const db = drizzle(client, { schema }) as unknown as Db

  const outcomes = await attempt("read_outcomes", () => getRunStageOutcomes(db, exp.owner_id, exp.run_id))
  const saved = await attempt("read_candidates", () => getRunCandidates(db, exp.owner_id, exp.run_id))
  const records = await attempt("read_overlap", () => getRunOverlapRecord(db, exp.owner_id, exp.run_id))
  const jobs: Read["jobs"] = {}
  for (const kind of KINDS) {
    jobs[kind] = await attempt(`read_job:${kind}`, () => getStageJob(db, { runId: exp.run_id, step: STEPS[kind], round: 1 }))
  }
  check("run_visible", outcomes !== undefined && outcomes !== null, "the run's stage outcomes", outcomes)
  const read: Read = { exp, stages: outcomes ?? [], rows: saved ?? [], records: records ?? [], jobs }

  checkStates(read)
  checkJobs(read)
  const rowsCompared = checkCandidates(read) + checkOverlap(read)
  const rowsExpected = exp.candidates.candidates.length + exp.treatment_overlap.rows.length
  const ids = idsOf(read)
  if (idsFile !== undefined) {
    if (!existsSync(idsFile)) usage(`${idsFile} does not exist`)
    same("ids_match_earlier_run", JSON.parse(readFileSync(idsFile, "utf8")), ids)
  }
  if (writeIds !== undefined) writeFileSync(writeIds, `${JSON.stringify(ids, null, 2)}\n`)
  check("fetch_not_attempted", fetchAttempts.length === 0, [], fetchAttempts)
  // rows read, not rows expected: a stored row that never came back must not count as compared
  check("rows_compared", rowsCompared > 0 && rowsCompared === rowsExpected, `${rowsExpected} (more than 0)`, rowsCompared)
  console.log(`compared ${rowsCompared} rows`)
  console.log(failed === 0 ? "RESULT ok" : `RESULT failed (${failed} checks failed)`)
  await client.close()
  process.exitCode = failed === 0 ? 0 : 1
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
