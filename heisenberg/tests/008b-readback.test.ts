// The restart-and-readback gate's checker (scripts/readback-008b.ts), tested as the demo uses it: a subprocess against a
// PGlite directory this test builds with the real migrations and the real saves, and an expected.json it writes from the
// artifacts. A clean directory must pass; each check must be seen FAILING against a planted difference (in expected.json,
// or in the stored rows with every hash recomputed so no earlier check can see it); and a run that compared 0 rows must
// exit non-zero. The gate itself is the demo's last word on "the same job, the same candidate ids and ranks, the same
// overlap record"; a gate that cannot fail proves nothing (tigerstyle §4 item 5). Written from local://008b-interfaces.md.

import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { after, before, describe, it } from "node:test"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import * as schema from "../lib/db-schema"
import type { Db } from "../lib/db"
import { createRun } from "../lib/runs"
import { saveStageOutput } from "../lib/stage-results"
import {
  OVERLAP_FIXTURE,
  OWNER,
  type Obj,
  candidatesInput,
  candidatesRequest,
  canonical,
  doneJob,
  keyFor,
  overlapInput,
  overlapRequest,
  resultWithRows,
  sha256,
} from "./_stage1-results"

const HEISENBERG = fileURLToPath(new URL("..", import.meta.url))
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const CONCURRENCY = 5
const ROWS = 5 // candidate rows in the built case; the overlap record has 10

const root = mkdtempSync(join(tmpdir(), "readback-008b-"))
after(() => rmSync(root, { recursive: true, force: true }))

interface Built {
  dir: string
  runId: string
  expected: Obj
}

/** A finished case on disk: pg/ (closed) and expected.json, the way the demo leaves them. */
async function build(name: string): Promise<Built> {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const client = new PGlite(join(dir, "pg"))
  const db = drizzle(client, { schema }) as unknown as Db
  await migrate(drizzle(client, { schema }), { migrationsFolder: MIGRATIONS })
  const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { approve: true })
  const candidates = resultWithRows(ROWS)
  const request = { ...candidatesRequest(), top_k: 100 }
  const cand = candidatesInput(candidates, request)
  await doneJob(db, keyFor(runId, "candidates"), request, candidates, cand.jobId)
  assert.equal((await saveStageOutput(db, OWNER, keyFor(runId, "candidates"), cand as never))?.saveState, "saved")
  const overlap = overlapInput()
  await doneJob(db, keyFor(runId, "treatment_overlap"), overlapRequest(), OVERLAP_FIXTURE.result, overlap.jobId)
  assert.equal((await saveStageOutput(db, OWNER, keyFor(runId, "treatment_overlap"), overlap as never))?.saveState, "saved")
  await client.close()
  const expected = {
    run_id: runId,
    owner_id: OWNER,
    jobs: { candidates: cand.jobId, treatment_overlap: overlap.jobId },
    candidates,
    treatment_overlap: structuredClone(OVERLAP_FIXTURE.result),
  }
  writeFileSync(join(dir, "expected.json"), JSON.stringify(expected))
  return { dir, runId, expected }
}

interface Ran {
  code: number | null
  out: string
  err: string
}
async function gate(args: string[], env: Record<string, string> = {}): Promise<Ran> {
  const { promise, resolve, reject } = Promise.withResolvers<Ran>()
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/readback-008b.ts", ...args], { cwd: HEISENBERG, env: { ...process.env, ...env } })
  let out = ""
  let err = ""
  child.stdout.on("data", (d: Buffer) => void (out += d))
  child.stderr.on("data", (d: Buffer) => void (err += d))
  child.on("error", reject)
  child.on("close", (code) => resolve({ code, out, err }))
  return promise
}

const lines = (r: Ran, prefix: "PASS" | "FAIL") =>
  r.out
    .split("\n")
    .filter((l) => l.startsWith(`${prefix} `))
    .map((l) => l.slice(prefix.length + 1).split(":")[0] === "" ? l : l.slice(prefix.length + 1))
const failNames = (r: Ran) => lines(r, "FAIL").map((l) => l.replace(/: expected=[\s\S]*$/, ""))
/** `candidate_row:EC:20002` → `candidate_row`: the kind of a check. */
const kindOf = (name: string) => name.split(":")[0]

type Query = (sql: string, params?: unknown[]) => Promise<{ rows: Obj[] }>
interface Plant {
  name: string
  /** Names (or `kind:` prefixes) that must be among the FAIL lines. */
  fails: string[]
  expected?: (e: Obj) => void
  stored?: (q: Query, built: Built) => Promise<void>
  env?: Record<string, string>
  rows0?: true
}

const dropChecks = async (q: Query, table: string) => {
  for (const { conname } of (await q(`select conname from pg_constraint where conrelid = '${table}'::regclass and contype = 'c'`)).rows) {
    await q(`alter table ${table} drop constraint "${conname}"`)
  }
}

// A preload that calls fetch once the gate has installed its trap (recognised by the trap's message): the gate must see it.
const FETCHER = `const t = setInterval(() => {
  if (String(globalThis.fetch).includes("no network is allowed")) {
    globalThis.fetch("http://127.0.0.1:9/").catch(() => {})
    clearInterval(t)
  }
}, 2)
setTimeout(() => clearInterval(t), 60000).unref()
`

const PLANTS: Plant[] = [
  // ---- planted in expected.json: the artifact the harness fetched differs from what was saved ----
  { name: "a candidate row differs", fails: ["candidate_row:EC:20002"], expected: (e) => void (e.candidates.candidates[2].known_basis = ["invented"]) },
  { name: "a TxGNN rank differs", fails: ["candidate_ranks:EC:20001"], expected: (e) => void (e.candidates.candidates[1].txgnn.rank_eligible = 9999) },
  { name: "a MATRIX rank differs", fails: ["candidate_ranks:EC:20003"], expected: (e) => void (e.candidates.candidates[3].matrix.rank_in_disease = 9999) },
  { name: "the artifact has one more candidate", fails: ["candidates_count"], expected: (e) => void e.candidates.candidates.push({ ...e.candidates.candidates[0], drug_ec_id: "EC:29999" }) },
  { name: "the coverage differs", fails: ["manifest_coverage"], expected: (e) => void (e.candidates.coverage.candidates.total = 1) },
  {
    name: "the candidates artifact differs in a field no row or coverage holds",
    fails: ["manifest_result_sha256", "manifest_result_bytes", "job_result_hash:candidates", "job_result_bytes:candidates"],
    expected: (e) => void (e.candidates.disease.name = "X"),
  },
  { name: "the candidates job id differs", fails: ["manifest_job_id", "job_id:candidates"], expected: (e) => void (e.jobs.candidates = "another-job") },
  { name: "an overlap score differs", fails: ["overlap_row:EC:01335"], expected: (e) => void (e.treatment_overlap.rows[0].score = 1) },
  { name: "an overlap rank_hi differs", fails: ["overlap_row:EC:01336"], expected: (e) => void (e.treatment_overlap.rows[1].rank_hi = 9) },
  { name: "an overlap tied flag differs", fails: ["overlap_row:EC:01335"], expected: (e) => void (e.treatment_overlap.rows[0].tied = !e.treatment_overlap.rows[0].tied) },
  {
    name: "an overlap in_common_pool flag differs",
    fails: ["overlap_row:EC:01336"],
    expected: (e) => void (e.treatment_overlap.rows[1].in_common_pool = !e.treatment_overlap.rows[1].in_common_pool),
  },
  { name: "the overlap population differs", fails: ["overlap_population"], expected: (e) => void (e.treatment_overlap.population.n_unsupported = 1) },
  { name: "the overlap common pool differs", fails: ["overlap_common_pool"], expected: (e) => void (e.treatment_overlap.common_pool.n_pool = 1) },
  {
    name: "the overlap artifact differs in a field no row holds",
    fails: ["overlap_result_sha256", "job_result_hash:treatment_overlap", "job_result_bytes:treatment_overlap"],
    expected: (e) => void (e.treatment_overlap.disease.name = "X"),
  },
  { name: "the overlap job id differs", fails: ["overlap_job_id", "job_id:treatment_overlap"], expected: (e) => void (e.jobs.treatment_overlap = "another-job") },
  { name: "another owner (the run is not theirs)", fails: ["run_visible"], expected: (e) => void (e.owner_id = "user_other") },
  {
    name: "the artifacts hold no rows to compare",
    fails: ["rows_compared"],
    rows0: true,
    expected: (e) => {
      e.candidates.candidates = []
      e.treatment_overlap.rows = []
    },
  },
  // ---- planted in the stored rows, every hash recomputed: only the check that names it can see it ----
  { name: "a stage was accepted by somebody", fails: ["acceptance_unreviewed:candidates"], stored: async (q) => void (await q("update stage_results set acceptance = 'accepted' where step = 'stage1_candidates'")) },
  { name: "the overlap stage has no result row", fails: ["artifact_saved:treatment_overlap"], stored: async (q) => void (await q("delete from stage_results where step = 'stage1_treatment_overlap'")) },
  {
    name: "the overlap job is not done",
    fails: ["execution_done:treatment_overlap"],
    stored: async (q) =>
      void (await q("update stage_jobs set state = 'submitted', result_sha256 = null, result_bytes = null, charge_units = 0, finished_at = null where step = 'stage1_treatment_overlap'")),
  },
  { name: "the overlap stage is gone", fails: ["stages_listed"], stored: async (q) => void (await q("delete from stage_jobs where step = 'stage1_treatment_overlap'")) },
  {
    name: "a second overlap record",
    fails: ["overlap_count"],
    stored: async (q, { runId }) => {
      const [{ record }] = (await q("select record from overlap_records")).rows
      const second = { ...record, job_id: "job-two" }
      await q("insert into overlap_records (run_id, record, record_sha256) values ($1, $2::jsonb, $3)", [runId, JSON.stringify(second), sha256(canonical(second))])
    },
  },
  {
    name: "the committed overlap hash is not the record's",
    fails: ["overlap_matches_job_hash"],
    stored: async (q) => void (await q(`update stage_jobs set result_sha256 = '${"a".repeat(64)}' where step = 'stage1_treatment_overlap'`)),
  },
  { name: "a stored overlap record hash is wrong", fails: ["read_overlap"], stored: async (q) => void (await q(`update overlap_records set record_sha256 = '${"f".repeat(64)}'`)) },
  { name: "a stored candidate row hash is wrong", fails: ["read_candidates"], stored: async (q) => void (await q(`update candidate_hypotheses set row_sha256 = '${"f".repeat(64)}'`)) },
  {
    name: "candidate rows exist for a stage that says not_saved",
    fails: ["read_outcomes", "artifact_saved:candidates"],
    stored: async (q) => {
      await dropChecks(q, "stage_results") // only the not_saved/saved mismatch is planted, not a state/reason mismatch
      await q("update stage_results set save_state = 'not_saved', save_reason = 'abandoned', manifest_id = null, n_saved = 0 where step = 'stage1_candidates'")
    },
  },
  {
    name: "a job row breaks a storage rule (charge 5)",
    fails: ["read_job:candidates"],
    stored: async (q) => {
      await dropChecks(q, "stage_jobs")
      await q("update stage_jobs set charge_units = 5 where step = 'stage1_candidates'")
    },
  },
  // the stored state, sources and answer word are re-derived from the artifact, so each is seen alone
  {
    name: "the stored artifact state differs",
    fails: ["artifact_state:candidates"],
    stored: async (q) => {
      await dropChecks(q, "stage_results")
      await q("update stage_results set artifact_state = 'partial' where step = 'stage1_candidates'")
    },
  },
  {
    name: "the stored sources differ",
    fails: ["artifact_sources:treatment_overlap"],
    stored: async (q) => {
      await dropChecks(q, "stage_results")
      await q("update stage_results set sources = '[]'::jsonb where step = 'stage1_treatment_overlap'")
    },
  },
  {
    name: "the stored answer status differs",
    fails: ["artifact_answer_status:candidates"],
    stored: async (q) => {
      await dropChecks(q, "stage_results")
      await q("update stage_results set answer_status = 'choose' where step = 'stage1_candidates'")
    },
  },
  {
    name: "a stored candidate row never comes back (fewer rows read than expected)",
    fails: ["rows_compared"],
    stored: async (q) => {
      await dropChecks(q, "stage_results")
      await q("delete from candidate_hypotheses where drug_ec_id = 'EC:20004'")
    },
  },
  // ---- planted outside the data ----
  { name: "something fetches", fails: ["fetch_not_attempted"], env: { NODE_OPTIONS: "--import PRELOAD" } },
]

const ran = new Map<string, Ran>()
let clean: Built
let cleanRun: Ran

async function plant(p: Plant): Promise<Ran> {
  const dir = join(root, `plant-${ran.size}-${p.name.replaceAll(/\W+/g, "-")}`)
  cpSync(clean.dir, dir, { recursive: true })
  const built: Built = { ...clean, dir }
  if (p.stored) {
    const client = new PGlite(join(dir, "pg"))
    await client.waitReady
    await p.stored((sql, params) => client.query(sql, params) as Promise<{ rows: Obj[] }>, built)
    await client.close()
  }
  if (p.expected) {
    const e = JSON.parse(readFileSync(join(dir, "expected.json"), "utf8")) as Obj
    p.expected(e)
    writeFileSync(join(dir, "expected.json"), JSON.stringify(e))
  }
  const env = { ...p.env }
  if (env.NODE_OPTIONS) {
    const file = join(root, "fetcher.mjs")
    writeFileSync(file, FETCHER)
    env.NODE_OPTIONS = env.NODE_OPTIONS.replace("PRELOAD", file)
  }
  return gate(["--out", dir], env)
}

describe("scripts/readback-008b.ts", () => {
  before(async () => {
    clean = await build("clean")
    cleanRun = await gate(["--out", clean.dir])
    for (let i = 0; i < PLANTS.length; i += CONCURRENCY) {
      const batch = PLANTS.slice(i, i + CONCURRENCY)
      const results = await Promise.all(batch.map(plant))
      for (const [j, p] of batch.entries()) ran.set(p.name, results[j])
    }
  })

  it("a clean directory passes: exit 0, every check PASS, no FAIL, 15 rows compared", () => {
    assert.equal(cleanRun.code, 0, `${cleanRun.out}\n${cleanRun.err}`)
    assert.deepEqual(lines(cleanRun, "FAIL"), [])
    assert.ok(lines(cleanRun, "PASS").length > 40, `saw ${lines(cleanRun, "PASS").length} passing checks`)
    assert.match(cleanRun.out, new RegExp(`compared ${ROWS + 10} rows`))
    assert.match(cleanRun.out, /RESULT ok/)
  })

  it("prints the three states per kind", () => {
    assert.match(cleanRun.out, /states candidates: execution=done artifact=complete\/saved acceptance=unreviewed/)
    assert.match(cleanRun.out, /states treatment_overlap: execution=done artifact=complete\/saved acceptance=unreviewed/)
  })

  it("checks every row it compares and each saved candidate by name", () => {
    const passed = lines(cleanRun, "PASS")
    for (let i = 0; i < ROWS; i++) {
      assert.ok(passed.includes(`candidate_row:EC:${20000 + i}`), `candidate_row:EC:${20000 + i}`)
      assert.ok(passed.includes(`candidate_ranks:EC:${20000 + i}`))
    }
    assert.equal(passed.filter((n) => n.startsWith("overlap_row:")).length, 10)
    assert.equal(passed.filter((n) => n.startsWith("execution_done:") || n.startsWith("artifact_saved:") || n.startsWith("acceptance_unreviewed:")).length, 6)
  })

  for (const p of PLANTS) {
    it(`a planted difference is seen: ${p.name} → exit non-zero and FAIL ${p.fails.join(", ")}`, () => {
      const r = ran.get(p.name)
      assert.ok(r, "the plant ran")
      assert.equal(r.code, 1, `${r.out}\n${r.err}`)
      const failed = failNames(r)
      for (const want of p.fails) assert.ok(failed.includes(want), `${want} is not among the failed checks: ${failed.join(", ")}\n${r.out}`)
      assert.match(r.out, /RESULT failed/)
    })
  }

  it("a run whose artifacts hold no rows (rows read differ from rows expected, and 0 is never enough) exits non-zero", () => {
    const r = ran.get("the artifacts hold no rows to compare")!
    assert.notEqual(r.code, 0)
    assert.match(r.out, /compared \d+ rows/)
    assert.ok(failNames(r).includes("rows_compared"))
  })

  it("every check the clean run passes was seen failing at least once", () => {
    const passing = new Set(lines(cleanRun, "PASS").map(kindOf))
    const seen = new Set<string>()
    for (const r of ran.values()) for (const name of failNames(r)) seen.add(kindOf(name))
    assert.ok(passing.size > 15, `saw ${passing.size} kinds of check`)
    const unseen = [...passing].filter((k) => !seen.has(k)).sort()
    assert.deepEqual(unseen, [], `checks that never failed in any planted run: ${unseen.join(", ")}`)
  })

  it("--write-ids writes the ids; --ids-file passes against the same directory and fails against another run's ids", async () => {
    const ids = join(root, "ids.json")
    const first = await gate(["--out", clean.dir, "--write-ids", ids])
    assert.equal(first.code, 0, first.out)
    const written = JSON.parse(readFileSync(ids, "utf8")) as Obj
    assert.equal(written.candidateIds.length, ROWS)
    assert.equal(written.overlapRecordIds.length, 1)
    assert.ok(written.manifestId)
    assert.ok(written.stageJobIds.candidates && written.stageJobIds.treatment_overlap)
    const same = await gate(["--out", clean.dir, "--ids-file", ids])
    assert.equal(same.code, 0, same.out)
    assert.ok(lines(same, "PASS").includes("ids_match_earlier_run"))
    const other = await build("another-run") // the same case saved again: new run, new ids
    const differ = await gate(["--out", other.dir, "--ids-file", ids])
    assert.equal(differ.code, 1)
    assert.ok(failNames(differ).includes("ids_match_earlier_run"))
  })

  it("usage errors exit 2 and print nothing but the usage: no --out, an unknown flag, a missing directory", async () => {
    for (const args of [[], ["--bogus", "x"], ["--out", join(root, "does-not-exist")]]) {
      const r = await gate(args)
      assert.equal(r.code, 2, `${args.join(" ")}: ${r.out} ${r.err}`)
      assert.equal(r.out, "")
    }
  })
})
