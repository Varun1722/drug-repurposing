// The 010a sign-off demo: two recorded ClinicalTrials.gov searches (tests/fixtures/ctgov-010a/) saved for the RA
// run's candidates and reopened offline, with NCT02281799 traced from the search to its stored record. Local only:
// a file-backed PGlite in a temp dir (kept, its path printed, for scripts/readback-010a.ts) with the real
// migrations, and `fetch` replaced by a function that throws and counts. Every claim it prints is checked first: any
// mismatch exits non-zero.
//
//   cd heisenberg && node --import tsx scripts/demo-010a.ts [--live-timeout]
//
// --live-timeout (off by default; a live, free call): one search against the real registry with a 1 ms attempt
// timeout and one attempt per request, for Azathioprine x Rheumatoid arthritis: at most 2 attempts (version, page 1).

import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { saveRecordedCandidate, canonicalJson, type CandidateList, type Pin } from "../lib/candidate-records"
import { CTGOV_TERMS, searchTrials, type CapturedRequest, type TrialCapture } from "../lib/ctgov"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { valueAt } from "../lib/evidence-records"
import { createRun } from "../lib/runs"
import { readRunHalt } from "../lib/spend"
import { buildTrialSearch, getTrialSearches, saveTrialSearch, type Located, type TrialSearchV1 } from "../lib/trial-records"

type Obj = Record<string, any>
const FIXTURES = fileURLToPath(new URL("../tests/fixtures/", import.meta.url))
const CTGOV = join(FIXTURES, "ctgov-010a")
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const OWNER = "user_demo_010a"
const WEB_PIN: Pin = { state: "not_reported", reason: "demo-010a: the web code version is not recorded" }
const STOPPED_TRIAL = "NCT02281799"
const LIVE = process.argv.includes("--live-timeout")
const say = (line = "") => console.log(line)
const head = (title: string) => say(`\n=== ${title} ${"=".repeat(Math.max(0, 76 - title.length))}`)
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")

function check(condition: unknown, claim: string): asserts condition {
  if (!condition) throw new Error(`MISMATCH: ${claim}`)
  say(`  ok  ${claim}`)
}

const realFetch = globalThis.fetch
let fetchCalls = 0
globalThis.fetch = (() => {
  fetchCalls++
  throw new Error("demo-010a: no network")
}) as typeof fetch

async function openDb(dir: string): Promise<{ db: Db; pg: PGlite }> {
  const pg = new PGlite(dir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg }
}

/** One row of the recorded RA stage 1 result, saved through 007a; its candidate id. */
async function saveCandidate(db: Db, runId: string, list: CandidateList, drugEcId: string): Promise<string> {
  const f = JSON.parse(readFileSync(join(FIXTURES, "candidate-ra.recorded.json"), "utf8")) as Obj
  const saved = await saveRecordedCandidate(db, OWNER, runId, {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: structuredClone(f.result),
    pick: { list, drugEcId },
    code: { web: WEB_PIN, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  })
  check(saved !== null, `candidate ${drugEcId} (${list}) saved`)
  return saved.candidateId
}

/** A recorded capture file as searchTrials's output: each response file byte for byte, its size and hash checked. */
function fixtureCapture(drug: string): TrialCapture {
  const f = JSON.parse(readFileSync(join(CTGOV, `capture.${drug}.json`), "utf8")) as Obj
  check(canonicalJson(f.terms) === canonicalJson(CTGOV_TERMS), `capture.${drug}.json: terms are CTGOV_TERMS`)
  const requests = (f.requests as Obj[]).map((r): CapturedRequest => {
    const bytes = new Uint8Array(readFileSync(join(CTGOV, r.file)))
    if (bytes.byteLength !== r.bytes || sha(bytes) !== r.sha256 || r.state !== "fetched") throw new Error(`MISMATCH: ${r.file} is not the recorded bytes`)
    const { kind, url, nct_id, attempts, http_status, retrieved_at } = r
    return { kind, url, nct_id, state: "fetched", reason: null, attempts, http_status, retrieved_at, bytes }
  })
  say(`  ok  capture.${drug}.json: ${requests.length} requests, every file its recorded size and sha256`)
  return { options: f.options, requests }
}

const where = (l: Located) => JSON.stringify(l.path)

/** NCT02281799 from its listing to its stored record, each field re-read at its path in the stored bytes. */
function traceStoppedTrial(search: TrialSearchV1): void {
  const request = search.requests.find((r) => r.nct_id === STOPPED_TRIAL)
  const study = search.studies.find((s) => s.nct_id.value === STOPPED_TRIAL)
  check(request?.state === "fetched" && request.artifact !== null && study !== undefined, `${STOPPED_TRIAL} listed, fetched and stored`)
  say(`      ${request.url}`)
  say(`      artifact sha256 ${request.artifact.sha256} (${request.artifact.bytes} bytes), retrieved ${request.retrieved_at}`)
  const raw: unknown = JSON.parse(readFileSync(join(CTGOV, `${STOPPED_TRIAL}.json`), "utf8"))
  const at = (l: Located) => valueAt(raw, l.path) === l.value
  const { status, stopping_reason: stop, reported_outcome: outcome, registration } = study
  check(status.overall_status.value === "WITHDRAWN" && at(status.overall_status), `status: "WITHDRAWN" at ${where(status.overall_status)}`)
  check(
    stop.state === "pinned" && stop.value.value === "No Participants Enrolled" && at(stop.value),
    `stopping reason (pinned, verbatim): "No Participants Enrolled" at ${stop.state === "pinned" ? where(stop.value) : "-"}`
  )
  check(outcome.state === "not_posted" && valueAt(raw, ["hasResults"]) === false, `reported outcome: not_posted (${outcome.state === "not_posted" ? outcome.reason : ""}), from ["hasResults"]`)
  const conditions = registration.conditions.map((c) => c.value)
  check(
    registration.condition_match === "none" && registration.conditions.every(at),
    `condition match: none; conditions ${JSON.stringify(conditions)} at ${registration.conditions.map(where).join(", ")}`
  )
  check(study.intervention.state === "matched" && study.intervention.matches[0].matched_on === "name", "intervention: Azathioprine matched by name")
  const keys = JSON.stringify(study).match(/"[a-z_]+":/g) ?? []
  check(!keys.some((k) => /result"|direction|efficacy/.test(k)), "the study has no result, direction or efficacy field: the stopping reason is not read as efficacy")
}

/** The live timeout: one search, 1 ms per attempt, one attempt per request, the run's halt read before each. */
async function liveTimeout(db: Db, runId: string, candidateId: string, zero: TrialSearchV1): Promise<void> {
  head("live: Azathioprine x Rheumatoid arthritis with a 1 ms attempt timeout (at most 2 attempts)")
  const options = { ...fixtureCapture("azathioprine").options, attempts_max: 1, attempt_timeout_ms: 1 }
  const capture = await searchTrials(options, { fetch: realFetch, now: Date.now, sleep: (ms) => sleep(ms), halt: () => readRunHalt(db, runId) })
  const attempts = capture.requests.reduce((n, r) => n + r.attempts, 0)
  check(attempts <= 2, `attempts made: ${attempts}`)
  const search = buildTrialSearch(capture, CTGOV_TERMS)
  check(search.outcome.state === "timeout" && search.outcome.total_count === null, `outcome: timeout, total_count null (page 1: ${search.requests[1].state} ${search.requests[1].reason})`)
  const saved = await saveTrialSearch(db, OWNER, runId, { candidateId, capture, terms: CTGOV_TERMS })
  const reread = (await getTrialSearches(db, OWNER, runId, candidateId))?.find((s) => s.searchId === saved?.searchId)
  check(reread?.search.outcome.state === "timeout", "saved and reread: timeout")
  say(`      timeout:      state ${search.outcome.state}, total_count ${search.outcome.total_count}`)
  say(`      zero matches: state ${zero.outcome.state}, total_count ${zero.outcome.total_count}`)
  check(search.outcome.state !== zero.outcome.state && search.outcome.total_count !== zero.outcome.total_count, "a timeout is not zero matches")
}

async function main(): Promise<void> {
  const dataDir = join(mkdtempSync(join(tmpdir(), "demo-010a-")), "pgdata")
  head("1. a Deep run and two of its candidates (007a)")
  let { db, pg } = await openDb(dataDir)
  const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
  const azathioprine = await saveCandidate(db, runId, "known_controls", "EC:00147")
  const teriflunomide = await saveCandidate(db, runId, "candidates", "EC:01600")

  head("2. the two recorded searches, built from the fixture")
  const captures = { azathioprine: fixtureCapture("azathioprine"), teriflunomide: fixtureCapture("teriflunomide") }
  const built = { azathioprine: buildTrialSearch(captures.azathioprine, CTGOV_TERMS), teriflunomide: buildTrialSearch(captures.teriflunomide, CTGOV_TERMS) }
  const a = built.azathioprine
  check(a.registry_at_start?.api_version === "2.0.5" && a.registry_at_start.data_timestamp === "2026-12-10T10:00:05", "registry at start: 2.0.5, data 2026-12-10T10:00:05")
  check(a.outcome.state === "matches" && a.outcome.total_count === 14 && a.studies.length === 14, "Azathioprine x Rheumatoid arthritis: matches, total 14, 14 studies")
  const t = built.teriflunomide
  check(t.outcome.state === "zero_matches" && t.outcome.total_count === 0 && t.studies.length === 0, "Teriflunomide x Rheumatoid arthritis: zero_matches, total 0")
  check(a.requests.reduce((n, r) => n + r.attempts, 0) <= a.calls_max, `attempts ${a.requests.reduce((n, r) => n + r.attempts, 0)} <= calls_max ${a.calls_max}`)

  head("3. save both; a replay returns the same id")
  const savedA = await saveTrialSearch(db, OWNER, runId, { candidateId: azathioprine, capture: captures.azathioprine, terms: CTGOV_TERMS })
  const savedT = await saveTrialSearch(db, OWNER, runId, { candidateId: teriflunomide, capture: captures.teriflunomide, terms: CTGOV_TERMS })
  check(savedA !== null && savedT !== null, `saved: ${savedA?.searchId}, ${savedT?.searchId}`)
  const replay = await saveTrialSearch(db, OWNER, runId, { candidateId: azathioprine, capture: captures.azathioprine, terms: CTGOV_TERMS })
  check(replay?.searchId === savedA.searchId, "the replayed save returns the same id")

  head("4. reopen through a new connection with fetch throwing; every check re-run")
  await pg.close()
  ;({ db, pg } = await openDb(dataDir))
  const readA = await getTrialSearches(db, OWNER, runId, azathioprine)
  const readT = await getTrialSearches(db, OWNER, runId, teriflunomide)
  check(readA?.length === 1 && canonicalJson(readA[0].search) === canonicalJson(a), "Azathioprine search reread: the same bytes as the build over the fixture")
  check(readT?.length === 1 && canonicalJson(readT[0].search) === canonicalJson(t), "Teriflunomide search reread: the same bytes as the build over the fixture")
  say(`      outcomes: matches ${readA[0].search.outcome.total_count}, zero_matches ${readT[0].search.outcome.total_count}`)

  head(`5. trace ${STOPPED_TRIAL}, the stopped trial, in the reread record`)
  traceStoppedTrial(readA[0].search)

  head("6. network")
  check(fetchCalls === 0, `fetch calls: ${fetchCalls}`)

  if (LIVE) await liveTimeout(db, runId, azathioprine, readT[0].search)
  await pg.close()
  say(`\ndata dir: ${dataDir}`)
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().then(
  () => say("\nDEMO OK"),
  (error: unknown) => {
    process.stderr.write(`DEMO FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  }
)
