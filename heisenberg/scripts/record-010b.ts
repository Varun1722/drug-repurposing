// Records the 010b fixture: three literature traces (PubMed search, PMC licence metadata, PubMed XML of each
// allowlisted record, and one Exa discovery query on a gap), every storable response byte for byte, with the request
// metadata the contract names (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010b).
// A live call: the user approves the count before it runs. Outside any run, so no 008c halt applies; the contract's
// deadline, pace, attempt, record and byte caps do. Exa is the only paid call; its response is hashed, never written.
//
//   cd heisenberg && node --import tsx scripts/record-010b.ts [path/to/.env]

import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { z } from "zod"

const OUT = fileURLToPath(new URL("../tests/fixtures/pubmed-010b/", import.meta.url))
const ENV_PATH = process.argv[2] ?? fileURLToPath(new URL("../.env", import.meta.url))
const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
const IDCONV = "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/"
const PMC_METADATA = "https://pmc-oa-opendata.s3.amazonaws.com/metadata"
const EXA_SEARCH = "https://api.exa.ai/search"
const TOOL = "drug-repurposing-pipeline"
const OPTIONS = {
  cutoff: "2026-12-09",
  search_ids_max: 20,
  sort: "pub_date",
  discovery_results_max: 10,
  records_max: 20,
  passages_per_record_max: 24,
  passage_chars_max: 10_000,
  attempts_max: 3,
  attempt_timeout_ms: 10_000,
  pace_ms: 400,
  deadline_ms: 60_000,
  xml_bytes_max: 1024 * 1024,
  json_bytes_max: 256 * 1024,
  trace_artifact_bytes_max: 4 * 1024 * 1024,
}
const DISCOVERY = { type: "auto", category: "publication", contents: { text: false, highlights: false } }
// The contract's licence allowlist for PubMed record XML (D5): the PMC metadata license_code of the current version.
const ALLOWLISTED_CODES: Record<string, true> = { "CC BY": true, CC0: true }
// The user's approval: at most this many requests (attempts) in total; the run stops and reports past it.
const ATTEMPTS_APPROVED_MAX = 420
// NCBI's E-utilities guideline: more than 100 requests only off-peak. eutils and idconv count; AWS and Exa do not.
const NCBI_ATTEMPTS_MAX = 100
const PMID = /^[1-9]\d{0,8}$/
const PMCID = /^PMC[1-9]\d{0,9}$/
const DOI = /^10\.\d{4,9}\/\S+$/

const TERMS = [
  {
    source: "ncbi_eutils",
    licence: "NLM-terms-2019-05-21",
    url: "https://www.nlm.nih.gov/databases/download/terms_and_conditions.html",
    attribution:
      "Courtesy of the U.S. National Library of Medicine. Search, identifier and record responses unmodified, byte for byte; a PubMed record's abstract is stored only under its article's CC BY or CC0 licence. A dated snapshot, which may not be current.",
  },
  {
    source: "pmc_cloud",
    licence: "NLM-terms-2019-05-21",
    url: "https://pmc-oa-opendata.s3.amazonaws.com/README.txt",
    attribution: "Courtesy of the U.S. National Library of Medicine (PMC Article Datasets metadata), unmodified. A dated snapshot, which may not be current.",
  },
  {
    source: "exa",
    licence: "Exa-terms-of-service",
    url: "https://exa.ai/terms",
    attribution: "Exa search results: only the query, result ranks, URLs and the response's sha256 are kept (Terms of Service 4.2(a)); no response byte, title or text.",
  },
]

const TRACES = [
  {
    file: "a",
    claim: {
      text: "In one randomized, double-blind trial in rheumatoid arthritis refractory to initial DMARDs, ACR20 at week 24 was 84% with leflunomide plus methotrexate and 85% with low-dose rituximab plus methotrexate (p = 0.93); with leflunomide there were no significant changes in B cells or T cells (P > 0.05).",
      subject: { drug_name: "Leflunomide", relation: "analogue", basis: "Teriflunomide is an active metabolite of leflunomide (007b's linked claim, the US ARAVA label)." },
    },
    pubmed: 'leflunomide[tiab] AND rituximab[tiab] AND "arthritis, rheumatoid"[mh] AND randomized controlled trial[pt]',
    discovery: null,
  },
  {
    file: "b",
    claim: {
      text: "Teriflunomide given as itself has been tested in a randomized trial in people with rheumatoid arthritis.",
      subject: { drug_name: "Teriflunomide", relation: "candidate", basis: null },
    },
    pubmed: 'teriflunomide[tiab] AND "arthritis, rheumatoid"[mh] AND randomized controlled trial[pt]',
    discovery: "randomized trial of teriflunomide in rheumatoid arthritis",
  },
  {
    file: "c",
    claim: {
      text: "In a randomized trial of 120 patients with rheumatoid arthritis, methotrexate plus leflunomide gave an overall response rate of 96.66% against 86.67% with methotrexate alone.",
      subject: { drug_name: "Leflunomide", relation: "analogue", basis: "Teriflunomide is an active metabolite of leflunomide (007b's linked claim, the US ARAVA label)." },
    },
    pubmed: 'leflunomide[tiab] AND methotrexate[tiab] AND "arthritis, rheumatoid"[mh] AND randomized controlled trial[pt] AND pubmed pmc open access[filter]',
    discovery: null,
  },
] as const
const DISEASE = { mondo_id: "MONDO:0008383", name: "Rheumatoid arthritis" }

type Kind = "esearch" | "idconv" | "pmc_metadata" | "efetch" | "exa"
type State = "fetched" | "timeout" | "inaccessible" | "oversized" | "not_requested"
interface Recorded {
  kind: Kind
  url: string
  ids: string[]
  state: State
  reason: string | null
  attempts: number
  http_status: number | null
  retrieved_at: string | null
  bytes: number | null
  sha256: string | null
  file: string | null
}
interface Secrets {
  email: string
  apiKey: string | null
  exaKey: string
}

let attemptsTotal = 0
let attemptsNcbi = 0
let lastRequestAt = 0

function loadEnv(path: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (match === null) continue
    const value = (match[2] ?? "").replace(/^["']|["']$/g, "")
    if (value !== "") env[match[1] ?? ""] = value
  }
  return env
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

/** Credentials go to eutils only: idconv echoes its query string into the body, which would store them. */
function sendUrl(url: string, secrets: Secrets): string {
  if (!url.startsWith(EUTILS)) return url
  const extra = new URLSearchParams({ email: secrets.email })
  if (secrets.apiKey !== null) extra.set("api_key", secrets.apiKey)
  return `${url}&${extra.toString()}`
}

function assertNoSecret(body: Uint8Array, secrets: Secrets, url: string) {
  const text = Buffer.from(body).toString("latin1")
  for (const secret of [secrets.email, secrets.apiKey, secrets.exaKey]) {
    if (secret !== null && text.includes(secret)) throw new Error(`a credential is echoed in the response of ${url}: stop and report`)
  }
}

function failureState(error: unknown): State {
  return error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? "timeout" : "inaccessible"
}

async function attempt(url: string, init: RequestInit, deadlineAt: number, bytesMax: number) {
  let last: { state: State; reason: string; status: number | null } = { state: "inaccessible", reason: "no attempt", status: null }
  for (let n = 1; n <= OPTIONS.attempts_max; n++) {
    const wait = lastRequestAt + OPTIONS.pace_ms - Date.now()
    if (wait > 0) await sleep(wait)
    const left = deadlineAt - Date.now()
    if (left <= 0) return { ...last, state: "not_requested" as State, reason: "deadline", body: null, attempts: n - 1 }
    if (attemptsTotal >= ATTEMPTS_APPROVED_MAX) throw new Error(`approved attempts (${ATTEMPTS_APPROVED_MAX}) reached: stop and report`)
    const ncbi = url.startsWith(EUTILS) || url.startsWith(IDCONV)
    if (ncbi && attemptsNcbi >= NCBI_ATTEMPTS_MAX) throw new Error(`NCBI attempts (${NCBI_ATTEMPTS_MAX}) reached: stop and report`)
    lastRequestAt = Date.now()
    attemptsTotal++
    if (ncbi) attemptsNcbi++
    try {
      const response = await fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(Math.min(OPTIONS.attempt_timeout_ms, left)) })
      // shortcut: reads the whole body before the cap check; a one-off recorder, the library streams it.
      const body = new Uint8Array(await response.arrayBuffer())
      if (body.byteLength > bytesMax) return { state: "oversized" as State, reason: `${body.byteLength} bytes`, status: response.status, body: null, attempts: n }
      if (response.status === 200) return { state: "fetched" as State, reason: null, status: 200, body, attempts: n }
      last = { state: "inaccessible", reason: `http ${response.status}`, status: response.status }
      if (response.status !== 429 && response.status < 500) return { ...last, body: null, attempts: n }
    } catch (error) {
      last = { state: failureState(error), reason: error instanceof Error ? error.name : String(error), status: null }
    }
  }
  return { ...last, body: null, attempts: OPTIONS.attempts_max }
}

class Trace {
  readonly requests: Recorded[] = []
  storedBytes = 0
  readonly deadlineAt = Date.now() + OPTIONS.deadline_ms
  constructor(readonly secrets: Secrets) {}

  async get(kind: Exclude<Kind, "exa">, url: string, ids: string[], file: string, bytesMax: number): Promise<Uint8Array | null> {
    const got = await attempt(sendUrl(url, this.secrets), {}, this.deadlineAt, bytesMax)
    const base = { kind, url, ids, attempts: got.attempts, http_status: got.status }
    if (got.body === null) {
      this.requests.push({ ...base, state: got.state, reason: got.reason, retrieved_at: null, bytes: null, sha256: null, file: null })
      return null
    }
    if (this.storedBytes + got.body.byteLength > OPTIONS.trace_artifact_bytes_max) {
      this.requests.push({ ...base, state: "not_requested", reason: "bytes_cap", retrieved_at: null, bytes: null, sha256: null, file: null })
      return null
    }
    assertNoSecret(got.body, this.secrets, url)
    writeFileSync(join(OUT, file), got.body)
    this.storedBytes += got.body.byteLength
    const retrieved_at = new Date().toISOString()
    this.requests.push({ ...base, state: "fetched", reason: null, retrieved_at, bytes: got.body.byteLength, sha256: sha256(got.body), file })
    return got.body
  }
}

function esearchUrl(term: string): string {
  const params = new URLSearchParams({
    db: "pubmed",
    term,
    retmax: String(OPTIONS.search_ids_max),
    sort: OPTIONS.sort,
    datetype: "edat",
    mindate: "1800/01/01",
    maxdate: OPTIONS.cutoff.replaceAll("-", "/"),
    retmode: "json",
    tool: TOOL,
  })
  return `${EUTILS}/esearch.fcgi?${params.toString()}`
}

function idconvUrl(idtype: "pmid" | "pmcid" | "doi", ids: string[]): string {
  const params = new URLSearchParams({ ids: ids.join(","), idtype, versions: "yes", format: "json", tool: TOOL })
  return `${IDCONV}?${params.toString()}`
}

function efetchUrl(pmids: string[]): string {
  return `${EUTILS}/efetch.fcgi?${new URLSearchParams({ db: "pubmed", id: pmids.join(","), retmode: "xml", tool: TOOL }).toString()}`
}

/** The contract's identifierFromUrl, copied for the recorder: https, the listed hosts only, no guessing. */
function identifierFromUrl(raw: string): { kind: "pmid" | "pmcid" | "doi"; value: string } | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== "https:") return null
  const path = url.pathname.replace(/\/+$/, "")
  const host = url.hostname
  const rules: [string, RegExp, "pmid" | "pmcid" | "doi"][] = [
    ["pubmed.ncbi.nlm.nih.gov", /^\/(\d+)$/, "pmid"],
    ["www.ncbi.nlm.nih.gov", /^\/pubmed\/(\d+)$/, "pmid"],
    ["pmc.ncbi.nlm.nih.gov", /^\/articles\/(PMC\d+)$/, "pmcid"],
    ["www.ncbi.nlm.nih.gov", /^\/pmc\/articles\/(PMC\d+)$/, "pmcid"],
    ["europepmc.org", /^\/article\/MED\/(\d+)$/, "pmid"],
    ["europepmc.org", /^\/article\/PMC\/(PMC\d+)$/, "pmcid"],
    ["doi.org", /^\/(10\..+)$/, "doi"],
    ["dx.doi.org", /^\/(10\..+)$/, "doi"],
  ]
  for (const [ruleHost, pattern, kind] of rules) {
    const match = host === ruleHost ? pattern.exec(path) : null
    const value = match?.[1] === undefined ? null : kind === "doi" ? decodeURIComponent(match[1]) : match[1]
    if (value === null) continue
    const ok = kind === "pmid" ? PMID.test(value) : kind === "pmcid" ? PMCID.test(value) : DOI.test(value)
    return ok ? { kind, value } : null
  }
  return null
}

// External JSON: parsed by schema, never cast. Unknown keys pass (the bytes are stored whole).
const IdconvSchema = z.object({
  records: z
    .array(
      z.object({
        "requested-id": z.string(),
        pmid: z.number().int().optional(),
        pmcid: z.string().optional(),
        status: z.string().optional(),
        versions: z.array(z.object({ pmcid: z.string(), current: z.boolean() })).optional(),
      })
    )
    .default([]),
})
const MetadataSchema = z.object({ license_code: z.string().nullable().optional(), is_retracted: z.boolean().optional() })
const ExaSchema = z.object({ results: z.array(z.object({ url: z.string() })).default([]), costDollars: z.object({ total: z.number() }).optional() })
const EsearchSchema = z.object({ esearchresult: z.object({ count: z.string(), idlist: z.array(z.string()) }) })
const json = (bytes: Uint8Array): unknown => JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))

interface Discovery {
  state: "used" | "failed" | "not_needed" | "not_run"
  reason: string | null
  query: string | null
  retrieved_at: string | null
  response_sha256: string | null
  attempts: number
  results: { rank: number; url: string }[]
}

async function resolve(trace: Trace, idtype: "pmid" | "pmcid" | "doi", ids: string[], seen: Set<string>, tag: string) {
  const fresh = ids.filter((id) => !seen.has(`${idtype}:${id}`))
  if (fresh.length === 0) return
  const body = await trace.get("idconv", idconvUrl(idtype, fresh), fresh, `idconv.${tag}.${idtype}.json`, OPTIONS.json_bytes_max)
  if (body === null) return
  for (const record of IdconvSchema.parse(json(body)).records) {
    seen.add(`${idtype}:${record["requested-id"]}`)
    const pmid = record.pmid === undefined ? null : String(record.pmid)
    const current = record.versions?.find((v) => v.current)?.pmcid ?? null
    if (pmid === null || !PMID.test(pmid) || record.pmcid === undefined || current === null) {
      console.log(`${tag}: ${idtype} ${record["requested-id"]} not in PMC or no current version (${record.status ?? "no status"})`)
      continue
    }
    if (trace.requests.filter((r) => r.kind === "efetch").length >= OPTIONS.records_max) continue
    if (trace.requests.some((r) => r.kind === "efetch" && r.ids[0] === pmid)) continue
    const metadata = await trace.get("pmc_metadata", `${PMC_METADATA}/${current}.json`, [current], `pmc.${current}.json`, OPTIONS.json_bytes_max)
    if (metadata === null) continue
    const meta = MetadataSchema.parse(json(metadata))
    console.log(`${tag}: PMID ${pmid} ${current} licence ${meta.license_code ?? "none"}${meta.is_retracted === true ? " RETRACTED" : ""}`)
    if (ALLOWLISTED_CODES[meta.license_code ?? ""] !== true) continue
    const xml = await trace.get("efetch", efetchUrl([pmid]), [pmid], `pubmed.${pmid}.xml`, OPTIONS.xml_bytes_max)
    if (xml !== null && !new TextDecoder().decode(xml).includes(`>${pmid}</PMID>`)) throw new Error(`efetch ${pmid}: PMID not in the record: stop and report`)
  }
}

async function discover(trace: Trace, query: string): Promise<Discovery> {
  const body = JSON.stringify({ query, numResults: OPTIONS.discovery_results_max, ...DISCOVERY })
  const init: RequestInit = { method: "POST", headers: { "x-api-key": trace.secrets.exaKey, "content-type": "application/json" }, body }
  const got = await attempt(EXA_SEARCH, init, trace.deadlineAt, OPTIONS.json_bytes_max)
  if (got.body === null) return { state: "failed", reason: `${got.state}: ${got.reason}`, query, retrieved_at: null, response_sha256: null, attempts: got.attempts, results: [] }
  const parsed = ExaSchema.parse(json(got.body))
  const results = parsed.results.map((r, i) => ({ rank: i + 1, url: r.url }))
  console.log(`exa: ${results.length} results, cost ${parsed.costDollars?.total ?? "not reported"} USD (the response itself is not written)`)
  return { state: "used", reason: null, query, retrieved_at: new Date().toISOString(), response_sha256: sha256(got.body), attempts: got.attempts, results }
}

async function record(t: (typeof TRACES)[number], secrets: Secrets): Promise<string[]> {
  const trace = new Trace(secrets)
  const seen = new Set<string>()
  const search = await trace.get("esearch", esearchUrl(t.pubmed), [], `esearch.${t.file}.json`, OPTIONS.json_bytes_max)
  const parsed = search === null ? null : EsearchSchema.parse(json(search))
  const pmids = (parsed?.esearchresult.idlist ?? []).filter((id) => PMID.test(id)).slice(0, OPTIONS.search_ids_max)
  console.log(`${t.file}: esearch count ${parsed?.esearchresult.count ?? "not parsed"}, ${pmids.length} ids`)
  if (pmids.length > 0) await resolve(trace, "pmid", pmids, seen, t.file)
  const none = { query: null, retrieved_at: null, response_sha256: null, attempts: 0, results: [] }
  let discovery: Discovery = { ...none, state: "not_needed", reason: null }
  const gap = search !== null && !trace.requests.some((r) => r.kind === "efetch" && r.state === "fetched")
  if (gap && t.discovery !== null) {
    discovery = await discover(trace, t.discovery)
    for (const kind of ["pmid", "pmcid", "doi"] as const) {
      const ids = discovery.results.map((r) => identifierFromUrl(r.url)).filter((id) => id?.kind === kind).map((id) => id?.value ?? "")
      if (ids.length > 0) await resolve(trace, kind, [...new Set(ids)], seen, `${t.file}.discovery`)
    }
  } else if (search === null) {
    discovery = { ...none, state: "not_run", reason: "search_failed" }
  }
  const capture = {
    what: `PubMed literature trace for 010b, claim ${t.file.toUpperCase()}`,
    recorded_by: "heisenberg/scripts/record-010b.ts",
    claim: { ...t.claim, disease: DISEASE },
    options: { ...OPTIONS, query: { pubmed: t.pubmed, discovery: t.discovery }, discovery_request: t.discovery === null ? null : DISCOVERY },
    terms: TERMS,
    requests: trace.requests,
    discovery,
  }
  writeFileSync(join(OUT, `capture.${t.file}.json`), `${JSON.stringify(capture, null, 2)}\n`)
  console.log(`${t.file}: ${trace.requests.length} requests, ${trace.storedBytes} bytes stored`)
  return trace.requests.filter((r) => r.kind === "efetch" && r.state === "fetched").map((r) => r.ids[0] ?? "")
}

async function main() {
  const env = loadEnv(ENV_PATH)
  const email = env.NCBI_CONTACT_EMAIL
  const exaKey = env.EXA_API_KEY
  if (email === undefined || exaKey === undefined) throw new Error("NCBI_CONTACT_EMAIL and EXA_API_KEY must be set in the .env (D10)")
  const secrets: Secrets = { email, apiKey: env.NCBI_API_KEY ?? null, exaKey }
  mkdirSync(OUT, { recursive: true })
  const fetched: string[] = []
  for (const t of TRACES) fetched.push(...(await record(t, secrets)))
  // The duplicate-study fixture: one PMCID lookup of claim A's record, for a crafted discovery list (contract, D2).
  const dup = new Trace(secrets)
  await dup.get("idconv", idconvUrl("pmcid", ["PMC5518147"]), ["PMC5518147"], "idconv.dup.pmcid.json", OPTIONS.json_bytes_max)
  // The review route's fixture: one multi-record efetch of allowlisted records only (failure case 15).
  const routeIds = [...new Set(fetched)].sort().slice(0, 15)
  const route = new Trace(secrets)
  if (routeIds.length > 1) await route.get("efetch", efetchUrl(routeIds), routeIds, "efetch.route.xml", 4 * 1024 * 1024)
  writeFileSync(join(OUT, "capture.extra.json"), `${JSON.stringify({ recorded_by: "heisenberg/scripts/record-010b.ts", terms: TERMS, dup: dup.requests, route: route.requests }, null, 2)}\n`)
  console.log(`attempts made: ${attemptsTotal} (NCBI ${attemptsNcbi})`)
}

// oxlint-disable-next-line unicorn/prefer-top-level-await -- tsconfig targets ES6, which has no top-level await
main().then(
  () => process.exit(0),
  (error: unknown) => {
    process.stderr.write(`RECORDING FAILED: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  }
)
