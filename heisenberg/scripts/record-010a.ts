// Records the 010a fixture: two ClinicalTrials.gov searches, every response byte for byte, with the request
// metadata the contract names (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md).
// A live, free call: the user approved 18 calls expected, at most 54, on 2026-12-10. Outside any run, so no
// 008c halt applies; the contract's deadline, pace, attempt and byte caps do.
//
//   cd heisenberg && node --import tsx scripts/record-010a.ts

import { createHash } from "node:crypto"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"

const OUT = fileURLToPath(new URL("../tests/fixtures/ctgov-010a/", import.meta.url))
const API = "https://clinicaltrials.gov/api/v2"
const OPTIONS = {
  cutoff: "2026-12-09",
  page_size: 100,
  pages_max: 2,
  studies_max: 20,
  attempts_max: 3,
  attempt_timeout_ms: 10_000,
  deadline_ms: 60_000,
  pace_ms: 1_500,
  response_bytes_max: 1024 * 1024,
}
const TERMS = {
  licence: "ClinicalTrials.gov-terms-2023-01-31",
  url: "https://clinicaltrials.gov/about-site/terms-conditions",
  last_updated: "2023-01-31",
  attribution:
    "Source: ClinicalTrials.gov, a U.S. Government database of the National Library of Medicine. Every stored response body is unmodified, byte for byte; registry_at_start holds the registry's dataTimestamp, read once at the start of the search (the date ClinicalTrials.gov processed the data), or null when it was not read. A dated snapshot, which may not be current.",
}
const SEARCHES = [
  { file: "azathioprine", intervention: "Azathioprine", condition: "Rheumatoid arthritis" },
  { file: "teriflunomide", intervention: "Teriflunomide", condition: "Rheumatoid arthritis" },
]

let calls = 0
let lastRequestAt = 0

interface Recorded {
  kind: "version" | "page" | "study"
  url: string
  nct_id: string | null
  state: "fetched" | "failed"
  attempts: number
  http_status: number | null
  retrieved_at: string | null
  bytes: number | null
  sha256: string | null
  file: string | null
  error: string | null
}

async function get(url: string, deadlineAt: number): Promise<{ status: number | null; body: Uint8Array | null; attempts: number; error: string | null }> {
  let error: string | null = null
  for (let attempt = 1; attempt <= OPTIONS.attempts_max; attempt++) {
    const wait = lastRequestAt + OPTIONS.pace_ms - Date.now()
    if (wait > 0) await sleep(wait)
    const left = deadlineAt - Date.now()
    if (left <= 0) return { status: null, body: null, attempts: attempt - 1, error: "deadline" }
    lastRequestAt = Date.now()
    calls++
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(Math.min(OPTIONS.attempt_timeout_ms, left)) })
      // shortcut: reads the whole body before the cap check; a one-off recorder against one registry, stream it if reused.
      const body = new Uint8Array(await response.arrayBuffer())
      if (body.byteLength > OPTIONS.response_bytes_max) return { status: response.status, body: null, attempts: attempt, error: "oversized" }
      if (response.status === 200) return { status: 200, body, attempts: attempt, error: null }
      error = `http ${response.status}`
      if (response.status !== 429 && response.status < 500) return { status: response.status, body: null, attempts: attempt, error }
    } catch (e) {
      error = e instanceof Error ? e.name : String(e)
    }
  }
  return { status: null, body: null, attempts: OPTIONS.attempts_max, error }
}

async function record(kind: Recorded["kind"], url: string, nctId: string | null, file: string, deadlineAt: number) {
  const got = await get(url, deadlineAt)
  const base = { kind, url, nct_id: nctId, attempts: got.attempts, http_status: got.status }
  if (got.body === null) {
    return { entry: { ...base, state: "failed", retrieved_at: null, bytes: null, sha256: null, file: null, error: got.error } satisfies Recorded, body: null }
  }
  writeFileSync(join(OUT, file), got.body)
  const sha256 = createHash("sha256").update(got.body).digest("hex")
  const entry: Recorded = { ...base, state: "fetched", retrieved_at: new Date().toISOString(), bytes: got.body.byteLength, sha256, file, error: null }
  return { entry, body: got.body }
}

function pageUrl(query: { intervention: string; condition: string }, token: string | null): string {
  const params = new URLSearchParams({
    "query.intr": query.intervention,
    "query.cond": query.condition,
    "filter.advanced": `AREA[StudyFirstPostDate]RANGE[MIN,${OPTIONS.cutoff}]`,
    fields: "NCTId",
    countTotal: "true",
    pageSize: String(OPTIONS.page_size),
    format: "json",
  })
  if (token !== null) params.set("pageToken", token)
  return `${API}/studies?${params.toString()}`
}

async function search(s: (typeof SEARCHES)[number]) {
  const deadlineAt = Date.now() + OPTIONS.deadline_ms
  const query = { intervention: s.intervention, condition: s.condition }
  const requests: Recorded[] = []
  requests.push((await record("version", `${API}/version`, null, `version.${s.file}.json`, deadlineAt)).entry)
  const ids: string[] = []
  let token: string | null = null
  for (let page = 1; page <= OPTIONS.pages_max; page++) {
    const { entry, body } = await record("page", pageUrl(query, token), null, `search.${s.file}.p${page}.json`, deadlineAt)
    requests.push(entry)
    if (body === null) break
    const parsed = JSON.parse(new TextDecoder().decode(body)) as { studies: { protocolSection: { identificationModule: { nctId: string } } }[]; nextPageToken?: string; totalCount?: number }
    for (const study of parsed.studies) ids.push(study.protocolSection.identificationModule.nctId)
    console.log(`${s.file} page ${page}: totalCount ${parsed.totalCount}, ${parsed.studies.length} ids`)
    token = parsed.nextPageToken ?? null
    if (token === null) break
  }
  for (const id of ids.slice(0, OPTIONS.studies_max)) {
    if (!/^NCT\d{8}$/.test(id)) throw new Error(`unexpected id ${id}: stop and report`)
    requests.push((await record("study", `${API}/studies/${id}?format=json`, id, `${id}.json`, deadlineAt)).entry)
  }
  const capture = { what: `ClinicalTrials.gov search for 010a: ${s.intervention} x ${s.condition}`, recorded_by: "heisenberg/scripts/record-010a.ts", options: { ...OPTIONS, query }, terms: TERMS, requests }
  writeFileSync(join(OUT, `capture.${s.file}.json`), `${JSON.stringify(capture, null, 2)}\n`)
  console.log(`${s.file}: ${requests.length} requests, ${requests.filter((r) => r.state !== "fetched").length} not fetched`)
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  for (const s of SEARCHES) await search(s)
  console.log(`calls made: ${calls}`)
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`RECORDING FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  }
)
