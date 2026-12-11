// The 010b sign-off demo: the three recorded literature traces (tests/fixtures/pubmed-010b/) replayed offline through
// traceLiterature, built, saved for the RA run's Teriflunomide candidate and reopened; claim A traced from the claim
// to the RESULTS passage to PMID 28724365 with its negation intact; two discovery links collapsing to one record and
// one study; claims B and C unresolved with their reasons. Local only: a file-backed PGlite in a temp dir (kept, its
// path printed) with the real migrations, 0015 included; the global `fetch` replaced by a function that throws and
// counts, and traceLiterature given a stub fetch that answers only the recorded URLs with the recorded bytes, status
// and retrieval time. No judge is called: proposals come only from a replies file. Every claim it prints is checked
// first: any mismatch exits non-zero.
//
//   cd heisenberg && node --import tsx scripts/demo-010b.ts [path/to/judge-replies.json]
//
// The optional file holds the judge's recorded replies and the user's confirmations, per claim (a, b, c, dup):
//   { "judge_model": "openai:gpt-6.2-sol",
//     "claims": { "a": { "replies": { "28724365": { "reply": "<verbatim>", "tokens": { "input": 0, "output": 0 } | null,
//                                                   "retrieved_at": "<ISO>" } },
//                        "confirmations": [{ "pmid": "28724365", "passage_index": 3, "verdict": "entails",
//                                            "reason": "...", "confirmed_by": { "state": "pinned", "value": "<who, when>" } }] } } }
// Without it: no proposals (judge not_configured) and labelled demo confirmations (confirmed_by not_reported).

import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { canonicalJson, saveRecordedCandidate, type Pin } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import { judgeConfig, proposeEntailment, type JudgeCallRequest } from "../lib/literature-judge"
import {
  availableRecords,
  buildLiteratureTrace,
  getLiteratureTraces,
  saveLiteratureTrace,
  type JudgeV1,
  type LiteratureClaim,
  type LiteratureTraceInput,
  type LiteratureTraceV1,
  type ProposalV1,
} from "../lib/literature-records"
import { LITERATURE_TERMS, traceLiterature, type DiscoveryResult, type LiteratureCapture, type LiteratureOptions } from "../lib/pubmed"
import { createRun } from "../lib/runs"
import { readRunHalt } from "../lib/spend"

type Obj = Record<string, any>
type Key = "a" | "b" | "c" | "dup"
type Confirmation = LiteratureTraceInput["confirmations"][number]
const FIXTURES = fileURLToPath(new URL("../tests/fixtures/", import.meta.url))
const PUBMED = join(FIXTURES, "pubmed-010b")
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const OWNER = "user_demo_010b"
const WEB_PIN: Pin = { state: "not_reported", reason: "demo-010b: the web code version is not recorded" }
const DEMO_PIN: Pin = { state: "not_reported", reason: "demo-010b default confirmation: not a user confirmation" }
const A_PMID = "28724365"
const RETRACTED_PMID = "36226244"
const RESULTS = 3
// The duplicate-study discovery list is hand-entered (contract, fixture D2: no two recorded Exa results resolved to one
// PMID), labelled as such in the trace's own query; its retrieval time is the recorder's idconv call for it.
const DUP_QUERY = "hand-entered discovery list (demo, not an Exa call); PubMed search reused from claim B's recording to make the gap"
const DUP_RESULTS = [
  { rank: 1, url: "https://pubmed.ncbi.nlm.nih.gov/28724365/" },
  { rank: 2, url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5518147/" },
]
// Verbatim, so with the record's no-break spaces (&#xa0;) around ">".
const NEGATION_PASSAGE = "without significant changes in B cells (P\u00a0>\u00a00.05), T cells (P\u00a0>\u00a00.05)"
const NEGATION_CLAIM = "no significant changes in B cells or T cells (P > 0.05)"
const say = (line = "") => console.log(line)
const head = (title: string) => say(`\n=== ${title} ${"=".repeat(Math.max(0, 76 - title.length))}`)
const sha = (bytes: Uint8Array | string) => createHash("sha256").update(bytes).digest("hex")
const NOT_CONFIGURED: JudgeV1 = { state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }

function check(condition: unknown, claim: string): asserts condition {
  if (!condition) throw new Error(`MISMATCH: ${claim}`)
  say(`  ok  ${claim}`)
}

let fetchCalls = 0
globalThis.fetch = (() => {
  fetchCalls++
  throw new Error("demo-010b: no network")
}) as typeof fetch

const readJson = (path: string): Obj => JSON.parse(readFileSync(path, "utf8")) as Obj
const replies: Obj | null = process.argv[2] === undefined ? null : readJson(process.argv[2])

async function openDb(dir: string): Promise<{ db: Db; pg: PGlite }> {
  const pg = new PGlite(dir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg }
}

/** The recorded RA run's Teriflunomide row, saved through 007a; its candidate id. */
async function saveCandidate(db: Db, runId: string): Promise<string> {
  const f = readJson(join(FIXTURES, "candidate-ra.recorded.json"))
  const saved = await saveRecordedCandidate(db, OWNER, runId, {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: structuredClone(f.result),
    pick: { list: "candidates", drugEcId: "EC:01600" },
    code: { web: WEB_PIN, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  })
  check(saved !== null, "candidate Teriflunomide (EC:01600) saved")
  return saved.candidateId
}

interface Recorded {
  status: number
  bytes: Uint8Array | null
  retrievedAt: string | null
}
type Responses = Map<string, Recorded>

/** Every recorded request by URL, per capture: its file's bytes (size and sha256 checked), status and retrieval time. */
function recordedResponses(): Record<Key, Responses> {
  const extra = readJson(join(PUBMED, "capture.extra.json"))
  const groups: Record<Key, Obj[]> = { a: [], b: [], c: [], dup: extra.dup as Obj[] }
  for (const k of ["a", "b", "c"] as const) groups[k] = readJson(join(PUBMED, `capture.${k}.json`)).requests as Obj[]
  const out: Record<Key, Responses> = { a: new Map(), b: new Map(), c: new Map(), dup: new Map() }
  for (const [k, requests] of Object.entries(groups) as [Key, Obj[]][]) {
    for (const r of requests) {
      const bytes = r.file === null ? null : new Uint8Array(readFileSync(join(PUBMED, r.file)))
      if (bytes !== null && (bytes.byteLength !== r.bytes || sha(bytes) !== r.sha256)) throw new Error(`MISMATCH: ${r.file} is not the recorded bytes`)
      out[k].set(r.url, { status: r.http_status, bytes, retrievedAt: r.retrieved_at })
    }
  }
  const total = Object.values(groups).reduce((n, g) => n + g.length, 0)
  say(`  ok  ${total} recorded requests, every file its recorded size and sha256`)
  return out
}

/** The responses of these captures by URL, a later capture's answer winning (the duplicate-study list reuses others'). */
const responsesFor = (all: Record<Key, Responses>, order: Key[]): Responses => new Map(order.flatMap((k) => [...all[k]]))

/** traceLiterature over the recorded responses: a stub fetch for recorded URLs only, a clock that reads the recorded times. */
async function replay(
  db: Db,
  runId: string,
  responses: Responses,
  options: LiteratureOptions,
  discovery: DiscoveryResult | null
): Promise<LiteratureCapture> {
  let clock = Date.parse("2026-12-10T21:08:00.000Z")
  let stubCalls = 0
  const stub = (async (input: string | URL | Request) => {
    stubCalls++
    const hit = responses.get(String(input))
    if (hit === undefined) throw new Error(`MISMATCH: a request for an unrecorded URL: ${String(input)}`)
    if (hit.retrievedAt !== null) clock = Date.parse(hit.retrievedAt)
    return new Response(hit.bytes === null ? null : Buffer.from(hit.bytes), { status: hit.status })
  }) as typeof fetch
  const discover =
    discovery === null
      ? null
      : async () => {
          clock = Date.parse(discovery.retrieved_at)
          return discovery
        }
  const capture = await traceLiterature(options, {
    fetch: stub,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms
    },
    halt: () => readRunHalt(db, runId),
    credentials: { ncbiApiKey: null, ncbiEmail: null },
    discover,
  })
  say(`      ${stubCalls} stub fetch calls (recorded responses only)`)
  return capture
}

/** The judge: recorded replies from the file (no live call), or not configured. */
async function judgeFor(key: Key, capture: LiteratureCapture, claim: LiteratureClaim): Promise<{ judge: JudgeV1; proposals: ProposalV1[] }> {
  const given: Obj | undefined = replies?.claims?.[key]?.replies
  if (replies === null || given === undefined) return { judge: NOT_CONFIGURED, proposals: [] }
  const config = judgeConfig({ LITERATURE_JUDGE_MODEL: replies.judge_model })
  let clock = 0
  const call = async (request: JudgeCallRequest) => {
    const r: Obj | undefined = given[request.pmid]
    if (r === undefined) throw new Error(`MISMATCH: the replies file has no reply for claim ${key}, PMID ${request.pmid}`)
    clock = Date.parse(r.retrieved_at)
    return { reply: r.reply as string, tokens: r.tokens ?? null }
  }
  const out = await proposeEntailment(capture, claim.text, config, { call, now: () => clock, halt: async () => null })
  say(`      judge ${out.judge.provider}:${out.judge.model} (${out.judge.effort}): ${out.proposals.length} recorded replies, 0 live calls`)
  return out
}

function confirmationsFor(key: Key, defaults: Confirmation[]): Confirmation[] {
  const given = replies?.claims?.[key]?.confirmations
  return given === undefined ? defaults : (given as Confirmation[])
}

function demoConfirmation(pmid: string, passage_index: number, verdict: Confirmation["verdict"], reason: string): Confirmation {
  return { pmid, passage_index, verdict, reason, confirmed_by: DEMO_PIN }
}

/** The proposal beside the confirmation, per passage. */
function sideBySide(trace: LiteratureTraceV1): void {
  for (const c of trace.confirmations) {
    const proposal = trace.proposals.find((p) => p.pmid === c.pmid)
    const verdict = proposal?.verdicts?.find((v) => v.passage_index === c.passage_index)
    const proposed = verdict === undefined ? (proposal === undefined ? "no proposal (judge not configured)" : `no verdict (${proposal.failure})`) : `${verdict.verdict}: ${verdict.reason}`
    const by = c.confirmed_by.state === "pinned" ? c.confirmed_by.value : c.confirmed_by.reason
    say(`      PMID ${c.pmid} passage ${c.passage_index}`)
    say(`        judge proposed: ${proposed}`)
    say(`        confirmed:      ${c.verdict}: ${c.reason} [${by}]`)
  }
}

interface Claimed {
  key: Key
  capture: LiteratureCapture
  claim: LiteratureClaim
  judged: { judge: JudgeV1; proposals: ProposalV1[] }
}

async function save(db: Db, runId: string, candidateId: string, c: Claimed, confirmations: Confirmation[]): Promise<{ traceId: string; trace: LiteratureTraceV1 }> {
  const input = { claim: c.claim, judge: c.judged.judge, proposals: c.judged.proposals, confirmations }
  const trace = buildLiteratureTrace(c.capture, { ...input, terms: LITERATURE_TERMS })
  const saved = await saveLiteratureTrace(db, OWNER, runId, { candidateId, capture: c.capture, ...input })
  check(saved !== null, `claim ${c.key.toUpperCase()} saved (${confirmations.length} confirmations): ${trace.resolution.state}${trace.resolution.reason === null ? "" : ` ${trace.resolution.reason}`}`)
  return { traceId: saved.traceId, trace }
}

/** One recorded claim: replayed, every request equal to the recorded one (URL, state, status, retrieval time). */
async function replayClaim(db: Db, runId: string, all: Record<Key, Responses>, key: "a" | "b" | "c"): Promise<Claimed> {
  const f = readJson(join(PUBMED, `capture.${key}.json`))
  const { discovery_request: _sent, ...options } = f.options as Obj
  const d = f.discovery as Obj
  const discovery = d.state === "used" ? { retrieved_at: d.retrieved_at, response_sha256: d.response_sha256, results: d.results } : null
  const capture = await replay(db, runId, responsesFor(all, [key]), options as LiteratureOptions, discovery)
  const recorded = f.requests as Obj[]
  check(canonicalJson(capture.requests.map((r) => r.url)) === canonicalJson(recorded.map((r) => r.url)), `claim ${key.toUpperCase()}: the plan made the ${recorded.length} recorded requests, in the recorded order`)
  for (const [n, r] of capture.requests.entries()) {
    const rec = recorded[n]
    const same = r.http_status === rec.http_status && r.retrieved_at === rec.retrieved_at && r.attempts === rec.attempts
    if (!same || (r.state === "fetched") !== (rec.state === "fetched")) throw new Error(`MISMATCH: claim ${key} request ${n} differs from the recording`)
    if (r.state !== "fetched") say(`      request ${n} ${r.kind}: ${r.state} "${r.reason}" (the recorder wrote "${rec.reason}")`)
  }
  const claim = f.claim as LiteratureClaim
  return { key, capture, claim, judged: await judgeFor(key, capture, claim) }
}

function showA(trace: LiteratureTraceV1, passages: { pmid: string; passage_index: number; text: string }[]): void {
  const record = trace.records.find((r) => r.pmid === A_PMID)
  const cite = trace.resolution.cites.find((c) => c.pmid === A_PMID && c.passage_index === RESULTS)
  const passage = record?.passages.find((p) => p.index === RESULTS)
  const text = passages.find((p) => p.pmid === A_PMID && p.passage_index === RESULTS)?.text
  check(trace.resolution.state === "linked" && cite !== undefined && trace.resolution.independent_observations === 1, "claim A: linked, citing 28724365's RESULTS passage, 1 independent observation")
  check(trace.resolution.cites.length === 1, "it cites RESULTS only: BACKGROUND gives the design and population but not the finding (does_not_entail)")
  check(record?.ids.pmcid === "PMC5518147" && record.ids.doi === "10.1186/s12891-017-1673-3", "28724365: PMC5518147, DOI 10.1186/s12891-017-1673-3")
  check(passage?.label === "RESULTS" && passage.nlm_category === "RESULTS" && text !== undefined && sha(text) === passage.sha256, "passage 3: label RESULTS, its text re-read from the stored XML matches its sha256")
  check(trace.claim.text.includes(NEGATION_CLAIM) && text.includes(NEGATION_PASSAGE), "the negation survives in both: claim and passage")
  say(`      claim:   "${trace.claim.text}"`)
  say(`      passage: PMID ${A_PMID} [${passage.index}] ${passage.label}: "${text}"`)
  const registration = record.passages.find((p) => p.label === "TRIAL REGISTRATION")
  check(registration?.nlm_category === "BACKGROUND", 'label and category verbatim: "TRIAL REGISTRATION" / BACKGROUND')
  sideBySide(trace)
}

function showB(trace: LiteratureTraceV1): void {
  check(trace.resolution.state === "unresolved" && trace.resolution.reason === "no_available_record", "claim B: unresolved, no_available_record")
  check(trace.discovery.state === "used" && trace.discovery.results.length === 10, "the search left a gap, so the recorded discovery ran: 10 results (ranks and URLs only)")
  check(trace.proposals.length === 0, "no judge call: no available record")
  for (const r of trace.records) say(`      PMID ${r.pmid} (${r.found_by.join("+")}): ${r.reason} — ${r.detail}`)
  say(`      dropped: ${trace.dropped.length} (${[...new Set(trace.dropped.map((d) => d.reason))].join(", ")})`)
}

function showC(pending: LiteratureTraceV1, partial: LiteratureTraceV1, excluded: LiteratureTraceV1): void {
  check(pending.resolution.state === "pending_review" && pending.resolution.independent_observations === null, "claim C without confirmations: pending_review, independent_observations null")
  const retracted = excluded.records.find((r) => r.pmid === RETRACTED_PMID)?.lineage.retracted
  check(retracted?.by.length === 3 && retracted.silent.length === 0, `${RETRACTED_PMID}: retracted by all three sources (${retracted?.by.join(", ")})`)
  check(partial.resolution.state === "pending_review", "claim C with only 36226244 confirmed: still pending_review (four clean records unreviewed)")
  check(excluded.resolution.state === "unresolved" && excluded.resolution.reason === "entailing_records_excluded", "claim C with every passage of all five confirmed, only 36226244 entails: unresolved, entailing_records_excluded")
  const available = excluded.records.filter((r) => r.state === "available").map((r) => r.pmid)
  say(`      available: ${available.join(", ")}; not allowlisted: ${excluded.records.filter((r) => r.reason === "licence_not_allowlisted").map((r) => `${r.pmid} (${r.licence.code})`).join(", ")}`)
  sideBySide({ ...excluded, confirmations: excluded.confirmations.filter((x) => x.pmid === RETRACTED_PMID) })
  say(`      (+ ${excluded.confirmations.filter((x) => x.pmid !== RETRACTED_PMID).length} does_not_entail confirmations on the four clean records)`)
}

function showDup(trace: LiteratureTraceV1): void {
  const record = trace.records.find((r) => r.pmid === A_PMID)
  check(record !== undefined && canonicalJson(record.discovery_ranks) === "[1,2]" && canonicalJson(record.found_by) === '["discovery"]', "two discovery links (a PubMed and a PMC URL) are one record with ranks 1 and 2")
  const study = trace.studies.find((s) => s.pmids.includes(A_PMID))
  check(study?.study_key === "pmid:28724365", "and one study, pmid:28724365")
  check(trace.resolution.state === "linked" && trace.resolution.independent_observations === 1, "confirmed: linked, independent_observations 1 (not 2)")
  for (const s of record.ids.stated) say(`      stated by ${s.source}: pmid ${s.pmid}, pmcid ${s.pmcid}, doi ${s.doi}`)
  say(`      discovery query: "${trace.discovery.query}"`)
  say(`      response_sha256 ${trace.discovery.response_sha256}: hash of the hand-entered list, not an Exa response`)
  sideBySide(trace)
}

async function main(): Promise<void> {
  const dataDir = join(mkdtempSync(join(tmpdir(), "demo-010b-")), "pgdata")
  head("1. a Deep run and its Teriflunomide candidate (007a), migrations through 0015")
  let { db, pg } = await openDb(dataDir)
  const runId = await createRun(db, OWNER, "rheumatoid arthritis", undefined, { mode: "deep", approve: true })
  const candidateId = await saveCandidate(db, runId)
  const responses = recordedResponses()
  say(replies === null ? "      judge: no replies file, so no proposals (judge not_configured); demo confirmations are labelled" : `      judge replies: ${process.argv[2]}`)

  head("2. the three recorded traces, replayed through traceLiterature offline")
  const a = await replayClaim(db, runId, responses, "a")
  const b = await replayClaim(db, runId, responses, "b")
  const c = await replayClaim(db, runId, responses, "c")
  const bOptions = { ...b.capture.options, query: { ...b.capture.options.query, discovery: DUP_QUERY } }
  const dupDiscovery = { retrieved_at: "2026-12-10T21:08:27.363Z", response_sha256: sha(canonicalJson(DUP_RESULTS)), results: DUP_RESULTS }
  const dupCapture = await replay(db, runId, responsesFor(responses, ["c", "a", "b", "dup"]), bOptions, dupDiscovery)
  const dup: Claimed = { key: "dup", capture: dupCapture, claim: a.claim, judged: await judgeFor("dup", dupCapture, a.claim) }

  head("3. save: each claim before and after its confirmations (a new row each; the first stays as history)")
  const aPending = await save(db, runId, candidateId, a, [])
  const aBackground = availableRecords(a.capture)[0].passages.find((p) => p.label === "BACKGROUND")?.index
  if (aBackground === undefined) throw new Error("MISMATCH: 28724365 has no BACKGROUND passage")
  const aLinked = await save(db, runId, candidateId, a, confirmationsFor("a", [
    demoConfirmation(A_PMID, aBackground, "does_not_entail", "gives the design (randomized, double-blind) and population (refractory to initial DMARDs) but not the finding"),
    demoConfirmation(A_PMID, RESULTS, "entails", "states ACR20 84% vs 85% (p = 0.93) and no significant change in B or T cells with leflunomide; design and population from BACKGROUND"),
  ]))
  const bSaved = await save(db, runId, candidateId, b, confirmationsFor("b", []))
  const cPending = await save(db, runId, candidateId, c, [])
  const retractedOnly = [
    demoConfirmation(RETRACTED_PMID, 0, "does_not_entail", "the title gives no response rates"),
    demoConfirmation(RETRACTED_PMID, 1, "entails", "states 120 patients randomized and overall response 96.66% vs 86.67%"),
  ]
  const cPartial = await save(db, runId, candidateId, c, retractedOnly)
  const clean = availableRecords(c.capture)
    .filter((r) => r.pmid !== RETRACTED_PMID)
    .flatMap((r) => r.passages.map((p) => demoConfirmation(r.pmid, p.index, "does_not_entail", "does not state the 96.66% vs 86.67% response rates")))
  const cExcluded = await save(db, runId, candidateId, c, confirmationsFor("c", [...retractedOnly, ...clean]))
  const dupSaved = await save(db, runId, candidateId, dup, confirmationsFor("dup", [demoConfirmation(A_PMID, RESULTS, "entails", "as for claim A")]))
  const replay2 = await saveLiteratureTrace(db, OWNER, runId, { candidateId, capture: a.capture, claim: a.claim, judge: a.judged.judge, proposals: a.judged.proposals, confirmations: [] })
  check(replay2?.traceId === aPending.traceId, "a replayed save returns the same id")

  head("4. reopen through a new connection with fetch throwing; every check re-run")
  await pg.close()
  ;({ db, pg } = await openDb(dataDir))
  const read = await getLiteratureTraces(db, OWNER, runId, candidateId)
  const saved = [aPending, aLinked, bSaved, cPending, cPartial, cExcluded, dupSaved]
  check(read?.length === saved.length, `${saved.length} traces reread, in save order`)
  for (const s of saved) {
    const r = read.find((x) => x.traceId === s.traceId)
    check(r !== undefined && canonicalJson(r.trace) === canonicalJson(s.trace), `trace ${s.traceId}: the same bytes as the build over the replay`)
  }
  const passagesOf = (id: string) => read.find((x) => x.traceId === id)?.passages ?? []

  head("5. claim A: claim -> passage -> PMID")
  showA(aLinked.trace, passagesOf(aLinked.traceId))
  head("6. two discovery links, one study (hand-entered list, labelled)")
  showDup(dupSaved.trace)
  head("7. claim B: unresolved")
  showB(bSaved.trace)
  head("8. claim C: retracted")
  showC(cPending.trace, cPartial.trace, cExcluded.trace)

  head("9. network")
  check(fetchCalls === 0, `global fetch calls: ${fetchCalls}`)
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
