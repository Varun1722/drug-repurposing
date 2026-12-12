// PubMed literature trace for one claim: one PubMed search under pinned options, the PMC licence metadata of each
// hit, the PubMed XML of each allowlisted record, and an injected discovery call only on a gap, every request
// recorded with its response bytes (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md,
// 010b). The only module that calls NCBI or the PMC Cloud Service; it never calls Exa (the caller injects
// `discover`). What to request next is lib/literature-records.ts's pure plan, so the build replays exactly the
// decisions made here.

import { z } from "zod/v4"
import { assert, AssertionError } from "./assert"
import { text as storableText } from "./candidate-records"
import { EVIDENCE_ARTIFACT_BYTES_MAX, LICENCES_BY_SOURCE } from "./evidence-records"
import { literaturePlan, LiteratureRecordError, type DiscoveryAnswer, type PlanWant } from "./literature-records"
import { bodySnippet, classifyStatus, ExternalCallError, RunBudgetError, RunStoppedError, scrub, type FailureKind } from "./retry"
import { readHaltWithin, runHaltOf, type RunHalt } from "./spend"
import { NEON_HTTP_RESPONSE_BYTES_MAX } from "./trial-records"

export const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
export const IDCONV = "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/"
export const PMC_METADATA = "https://pmc-oa-opendata.s3.amazonaws.com/metadata"
/** NCBI's `tool` parameter, on every NCBI request. */
export const NCBI_TOOL = "drug-repurposing-pipeline"
/** PMIDs listed by the search (esearch retmax). */
export const LIT_SEARCH_IDS_MAX = 20
/** Results of the one discovery query per trace. */
export const LIT_DISCOVERY_RESULTS_MAX = 10
/** Distinct PMIDs per trace. */
export const LIT_RECORDS_MAX = 20
export const LIT_PASSAGES_PER_RECORD_MAX = 24
/** UTF-16 code units of one passage. */
export const LIT_PASSAGE_CHARS_MAX = 10_000
/** HTTP attempts per request. */
export const LIT_ATTEMPTS_MAX = 3
/** Milliseconds for a whole trace. */
export const LIT_DEADLINE_MS_MAX = 120_000
/** Bytes of one efetch XML body: 007b's artifact cap, so every record fits evidence_artifacts. */
export const LIT_XML_BYTES_MAX = EVIDENCE_ARTIFACT_BYTES_MAX
/** Bytes of one JSON body (esearch, idconv, PMC metadata, a discovery response). */
export const LIT_JSON_BYTES_MAX = 256 * 1024
/** Bytes of all bodies one trace stores (a body counted once per request that received it). */
export const LIT_TRACE_ARTIFACT_BYTES_MAX = 4 * 1024 * 1024
/** Requests per trace: 1 esearch + 4 idconv + LIT_RECORDS_MAX PMC metadata + LIT_RECORDS_MAX efetch. */
export const LIT_REQUESTS_MAX = 1 + 4 + 2 * LIT_RECORDS_MAX
/** Milliseconds between attempts: NCBI allows 3 requests a second without an API key (here 2.5), 10 with one. */
export const LIT_PACE_MS_MIN = 400
export const LIT_PACE_MS_MIN_WITH_KEY = 110
/** UTF-8 bytes of one trace's canonical JSON (Amendments 2026-12-11, security finding 1: shares below). */
export const LIT_TRACE_BYTES_MAX = 432 * 1024
/** Of it: the capture's part (options, requests, search, discovery, records, studies, dropped), laid out in PMID order. */
export const LIT_CAPTURE_BYTES_MAX = 272 * 1024
/** Of it: the judge's proposals, laid out in PMID order; a reply that does not fit is `reply_too_large`. */
export const LIT_PROPOSALS_BYTES_MAX = 64 * 1024
/** The trigger `literature_traces_candidate_cap` enforces it. */
export const LIT_TRACES_PER_CANDIDATE_MAX = 8
/** UTF-16 code units of each query. */
export const LIT_QUERY_CHARS_MAX = 500
/** UTF-16 code units of the detail in an `inaccessible` reason. */
export const LIT_REASON_DETAIL_CHARS_MAX = 160
/** Markup spans over all of a record's passages; over it, `unavailable: passage_cap`. */
export const LIT_MARKUP_SPANS_PER_RECORD_MAX = 64
/** CommentsCorrections entries of a record; over it, `unavailable: lineage_cap` (its retraction flags kept). */
export const LIT_LINKS_PER_RECORD_MAX = 32
/** Distinct ClinicalTrials.gov ids in a record's DataBankList; over it, `unavailable: lineage_cap`. */
export const LIT_REGISTRY_IDS_PER_RECORD_MAX = 16
/** PublicationType entries of a record; over it, `unavailable: passage_cap`. */
export const LIT_PUBLICATION_TYPES_PER_RECORD_MAX = 32
/** UTF-16 code units of a short code the trace keeps (Label, NlmCategory, OtherAbstract Type/Language, PublicationType,
 * RefType, a link's PMID, an inline tag name, the PMID, its Version, the Status fields, a PMC license_code). */
export const LIT_CODE_CHARS_MAX = 64
/** UTF-16 code units of free text the trace keeps (CopyrightInformation, RefSource). */
export const LIT_TEXT_CHARS_MAX = 1000
/** UTF-16 code units of a DOI, from any source (also each ArticleId the trace keeps). */
export const LIT_DOI_CHARS_MAX = 200
/** Characters of a discovery result URL (printable ASCII, no `"` or `\`). */
export const LIT_URL_CHARS_MAX = 512
/** UTF-16 code units of one judge reply; a longer one is not stored (`reply_too_large: <chars>`). */
export const LIT_JUDGE_REPLY_CHARS_MAX = 6000

// Floor of the capture's part (every record reduced to `trace_cap`), from worst-case bytes per item. A string from JSON
// or the caller costs up to 6 bytes a code unit (a control character escaped \u00XX); XML text, a DOI and our reason
// details (control characters replaced) 3; a percent-encoded URL 1 a character, 9 a source character.
const BASE_REQUEST = 1_200 // keys, kind, state, reason (≤ 40 + 3 × 160), attempts, status, retrieved_at, artifact
const URL_FIXED = 400 // a request URL's fixed part and parameters
const DOI_BYTES = 3 * LIT_DOI_CHARS_MAX
const IDCONV_PMIDS = BASE_REQUEST + URL_FIXED + 2 * LIT_SEARCH_IDS_MAX * 12 // URL ids and the ids array, ≤ 12 bytes each
const IDCONV_PMCIDS = BASE_REQUEST + URL_FIXED + 2 * LIT_DISCOVERY_RESULTS_MAX * 16
const IDCONV_DOIS = BASE_REQUEST + URL_FIXED + LIT_DISCOVERY_RESULTS_MAX * (9 * LIT_DOI_CHARS_MAX + 3 + DOI_BYTES + 3)
const REQUESTS_FLOOR =
  BASE_REQUEST + URL_FIXED + 9 * LIT_QUERY_CHARS_MAX + 2 * IDCONV_PMIDS + IDCONV_PMCIDS + IDCONV_DOIS + 2 * LIT_RECORDS_MAX * (BASE_REQUEST + 250)
const IDENTIFIER = 30 + DOI_BYTES
const DISCOVERY_FLOOR = 300 + 6 * LIT_QUERY_CHARS_MAX + 3 * 200 + LIT_DISCOVERY_RESULTS_MAX * (80 + LIT_URL_CHARS_MAX + IDENTIFIER + 30)
// Dropped: one per discovery result (identifier, URL, detail ≤ 3 × 200) and one per esearch id (detail quotes ≤ 160
// units of JSON-quoted text, 7 bytes each).
const DROPPED_FLOOR = LIT_DISCOVERY_RESULTS_MAX * (60 + IDENTIFIER + LIT_URL_CHARS_MAX + 600) + LIT_SEARCH_IDS_MAX * (100 + 7 * LIT_REASON_DETAIL_CHARS_MAX)
// A reduced record: keys and small fields 1,000, its DOI, licence code (6 × 64), detail; stated by pubmed_xml (PMID as a
// code, PMCID and DOI as ArticleIds), idconv and pmc_metadata (validated identifiers); ten discovery_url statements.
const STATED_XML = 60 + 3 * LIT_CODE_CHARS_MAX + 2 * DOI_BYTES
const STATED_ID = 60 + 9 + 13 + DOI_BYTES
const RECORD_FLOOR = 1_000 + DOI_BYTES + 6 * LIT_CODE_CHARS_MAX + 100 + STATED_XML + 2 * STATED_ID
const RECORDS_FLOOR = LIT_RECORDS_MAX * (RECORD_FLOOR + 120) + LIT_DISCOVERY_RESULTS_MAX * STATED_ID // + one study each
const OPTIONS_FLOOR = 2 * 6 * LIT_QUERY_CHARS_MAX + 1_000
/** The capture's part with every record reduced: what the layout falls back to, so the build never throws on it. */
export const LIT_CAPTURE_FLOOR_BYTES = OPTIONS_FLOOR + 500 + REQUESTS_FLOOR + DISCOVERY_FLOOR + DROPPED_FLOOR + RECORDS_FLOOR
// Proposals with no reply: keys and nulls 160, PMID, 24 passage indexes, a failure ≤ 200 units.
const PROPOSALS_FLOOR = LIT_RECORDS_MAX * (160 + 9 + 3 * LIT_PASSAGES_PER_RECORD_MAX + 6 * 200)
// The caller's part without confirmations: claim (text and basis ≤ 1,000, drug and disease ≤ 200), terms (3 × licence
// ≤ 100, URL ≤ 512, attribution ≤ 500), judge, top-level keys. Confirmations take the rest (over it: over_cap, the caller's).
const CALLER_FLOOR = 6 * (2 * 1_000 + 2 * 200) + 300 + 3 * (60 + 6 * (100 + 512 + 500)) + 6 * 400 + 200 + 600
assert(LIT_CAPTURE_FLOOR_BYTES <= LIT_CAPTURE_BYTES_MAX, "the capture's floor exceeds its share of the trace")
assert(PROPOSALS_FLOOR <= LIT_PROPOSALS_BYTES_MAX, "the proposals' floor exceeds their share of the trace")
assert(LIT_CAPTURE_BYTES_MAX + LIT_PROPOSALS_BYTES_MAX + CALLER_FLOOR <= LIT_TRACE_BYTES_MAX, "a trace without confirmations exceeds LIT_TRACE_BYTES_MAX")
// A candidate's traces at their caps fit one neon-http response with a 4 MB margin (getLiteratureTraces reads them in one
// statement): artifacts as base64 with no line breaks (4/3), each trace's JSON escaped twice (≤ 2× each), 2 KB a row.
assert(
  LIT_TRACES_PER_CANDIDATE_MAX * (Math.ceil(LIT_TRACE_ARTIFACT_BYTES_MAX / 3) * 4 + 4 * LIT_TRACE_BYTES_MAX + 2_000) <= NEON_HTTP_RESPONSE_BYTES_MAX - 4_000_000,
  "literature trace caps exceed one neon-http response"
)
assert(LIT_REQUESTS_MAX === 45, "the contract's 45 requests per trace")

export const PMID = /^[1-9]\d{0,8}$/
export const PMCID = /^PMC[1-9]\d{0,9}$/
/** A DOI: no white space, control character or comma (a comma splits an idconv list), ≤ LIT_DOI_CHARS_MAX (isIdentifier). */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a DOI must not hold
export const DOI = /^10\.\d{4,9}\/[^\s,\u0000-\u001f\u007f]+$/
// oxlint-disable-next-line no-control-regex -- C0 controls and DEL: what a stored detail never holds
const CONTROL_CHAR = /[\u0000-\u001f\u007f]/
/** Whether `text` holds a control character (U+0000 to U+001F, U+007F). */
export const hasControlChar = (text: string) => CONTROL_CHAR.test(text)
/** `text` with each control character as a space, so it costs at most 3 bytes a code unit stored. */
// oxlint-disable-next-line no-control-regex -- as CONTROL_CHAR
export const spaceControlChars = (text: string) => text.replace(/[\u0000-\u001f\u007f]/g, " ")
/** Printable ASCII but `"` and `\`, as every URL is (anything else is percent-encoded). */
export const URL_TEXT = /^[!#-[\]-~]+$/

export interface LiteratureTerms {
  source: "ncbi_eutils" | "pmc_cloud" | "exa"
  licence: string
  url: string
  attribution: string
}

/** The terms every trace is saved under (the recorded fixture's, byte for byte). */
export const LITERATURE_TERMS: LiteratureTerms[] = [
  {
    source: "ncbi_eutils",
    licence: "NLM-terms-2019-05-21",
    url: "https://www.nlm.nih.gov/databases/download/terms_and_conditions.html",
    attribution: LICENCES_BY_SOURCE.ncbi_eutils.attribution,
  },
  {
    source: "pmc_cloud",
    licence: "NLM-terms-2019-05-21",
    url: "https://pmc-oa-opendata.s3.amazonaws.com/README.txt",
    attribution: LICENCES_BY_SOURCE.pmc_cloud.attribution,
  },
  {
    source: "exa",
    licence: "Exa-terms-of-service",
    url: "https://exa.ai/terms",
    attribution: "Exa search results: only the query, result ranks, URLs and the response's sha256 are kept (Terms of Service 4.2(a)); no response byte, title or text.",
  },
]

/** Snake case: stored in the trace as is. Every option required; checkLiteratureOptions refuses anything else. */
export interface LiteratureOptions {
  /** YYYY-MM-DD: the search's latest Entrez date; a record first available after it is after_cutoff. */
  cutoff: string
  query: { pubmed: string; discovery: string | null }
  search_ids_max: number
  sort: "pub_date"
  discovery_results_max: number
  records_max: number
  passages_per_record_max: number
  passage_chars_max: number
  attempts_max: number
  attempt_timeout_ms: number
  /** Milliseconds between the starts of two attempts. */
  pace_ms: number
  deadline_ms: number
  xml_bytes_max: number
  json_bytes_max: number
  trace_artifact_bytes_max: number
}

export type LiteratureRequestKind = "esearch" | "idconv" | "pmc_metadata" | "efetch"
export type CaptureState = "fetched" | "timeout" | "inaccessible" | "oversized" | "not_requested"
export type IdKind = "pmid" | "pmcid" | "doi"

export interface LiteratureRequest {
  kind: LiteratureRequestKind
  /** As built by pubmedUrls: never with api_key or email. */
  url: string
  /** esearch: []; idconv: the ids asked; pmc_metadata: ["PMC<id>.<version>"]; efetch: [pmid]. */
  ids: string[]
  state: CaptureState
  /**
   * Null iff fetched. timeout: "attempt_timeout" | "deadline". inaccessible: "<retry.ts FailureKind>: <detail>".
   * oversized: "<n> bytes > <max>" | "over <max> bytes". not_requested: "deadline" | "bytes_cap" | "stopped: <008c word>" | "stopped: halt_failed".
   */
  reason: string | null
  /** HTTP attempts made; 0 for not_requested (unless stopped between retries). */
  attempts: number
  http_status: number | null
  /** ISO datetime when the bytes were received; null unless fetched. */
  retrieved_at: string | null
  /** The body byte for byte iff fetched. */
  bytes: Uint8Array | null
}

/** What an injected discovery call returns: ranks and URLs only, never a title or text. */
export interface DiscoveryResult {
  retrieved_at: string
  response_sha256: string
  results: { rank: number; url: string }[]
}

export interface CaptureDiscovery {
  state: "not_needed" | "not_run" | "used" | "failed"
  /** not_run and failed: why; else null. */
  reason: string | null
  /** used and failed: the query sent; else null. */
  query: string | null
  retrieved_at: string | null
  response_sha256: string | null
  results: { rank: number; url: string }[]
}

export interface LiteratureCapture {
  options: LiteratureOptions
  requests: LiteratureRequest[]
  discovery: CaptureDiscovery
}

export interface TraceDeps {
  fetch: typeof fetch
  /** Milliseconds. */
  now: () => number
  sleep: (ms: number) => Promise<void>
  /** Called before every attempt and before discovery (lib/spend.ts's readRunHalt for a run); non-null: no further request. */
  halt: () => Promise<RunHalt | null>
  /** Added at send time to eutils.ncbi.nlm.nih.gov requests only; never stored. */
  credentials: { ncbiApiKey: string | null; ncbiEmail: string | null }
  /** The discovery search (Exa in the recorder), called only on a gap, with a signal that fires at the trace's deadline. */
  discover: ((query: string, signal: AbortSignal) => Promise<DiscoveryResult>) | null
}

// ---------- options ----------

const count = (max: number) => z.number().int().min(1).max(max)
const queryText = storableText.min(1).max(LIT_QUERY_CHARS_MAX).refine((s) => s.trim() !== "", "blank")
const OptionsSchema = z.strictObject({
  cutoff: z.iso.date(),
  query: z.strictObject({ pubmed: queryText, discovery: queryText.nullable() }),
  search_ids_max: count(LIT_SEARCH_IDS_MAX),
  sort: z.literal("pub_date"),
  discovery_results_max: count(LIT_DISCOVERY_RESULTS_MAX),
  records_max: count(LIT_RECORDS_MAX),
  passages_per_record_max: count(LIT_PASSAGES_PER_RECORD_MAX),
  passage_chars_max: count(LIT_PASSAGE_CHARS_MAX),
  attempts_max: count(LIT_ATTEMPTS_MAX),
  attempt_timeout_ms: count(LIT_DEADLINE_MS_MAX),
  pace_ms: z.number().int().min(LIT_PACE_MS_MIN_WITH_KEY).max(LIT_DEADLINE_MS_MAX),
  deadline_ms: count(LIT_DEADLINE_MS_MAX),
  xml_bytes_max: count(LIT_XML_BYTES_MAX),
  json_bytes_max: count(LIT_JSON_BYTES_MAX),
  trace_artifact_bytes_max: count(LIT_TRACE_ARTIFACT_BYTES_MAX),
})

/** A zod issue as `<path>: <code>`; every key on the path is a fixed schema key, so it holds no input text. */
export function issueText(error: z.ZodError): string {
  const issue = error.issues[0]
  return `${issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")}: ${issue.code}`
}

/**
 * Validates unknown input as trace options; throws LiteratureRecordError("invalid") naming the option. Caps fit the
 * deadline without retries: LIT_REQUESTS_MAX × pace_ms ≤ deadline_ms. pace_ms is at least LIT_PACE_MS_MIN without
 * an NCBI API key (`withKey` false), LIT_PACE_MS_MIN_WITH_KEY with one (and in a stored trace, which keeps no key).
 */
export function checkLiteratureOptions(options: unknown, withKey: boolean): LiteratureOptions {
  const parsed = OptionsSchema.safeParse(options)
  if (!parsed.success) throw new LiteratureRecordError("invalid", `options${issueText(parsed.error)}`)
  const o = parsed.data
  if (!withKey && o.pace_ms < LIT_PACE_MS_MIN) throw new LiteratureRecordError("invalid", `options.pace_ms: below ${LIT_PACE_MS_MIN} without an NCBI API key`)
  if (LIT_REQUESTS_MAX * o.pace_ms > o.deadline_ms) throw new LiteratureRecordError("invalid", `options.pace_ms: ${LIT_REQUESTS_MAX} × pace_ms exceeds deadline_ms`)
  if (o.attempt_timeout_ms > o.deadline_ms) throw new LiteratureRecordError("invalid", "options.attempt_timeout_ms: exceeds deadline_ms")
  return o
}

// ---------- URLs and identifiers ----------

export interface PubmedUrls {
  esearch: string
  idconv(kind: IdKind, ids: string[]): string
  pmcMetadata(pmcid: string, version: number): string
  efetch(pmid: string): string
}

/** The request URLs, byte-identical to scripts/record-010b.ts's (query-parameter order included). */
export function pubmedUrls(options: LiteratureOptions): PubmedUrls {
  return {
    esearch: `${EUTILS}/esearch.fcgi?${new URLSearchParams({
      db: "pubmed",
      term: options.query.pubmed,
      retmax: String(options.search_ids_max),
      sort: options.sort,
      datetype: "edat",
      mindate: "1800/01/01",
      maxdate: options.cutoff.replaceAll("-", "/"),
      retmode: "json",
      tool: NCBI_TOOL,
    }).toString()}`,
    idconv(kind: IdKind, ids: string[]): string {
      return `${IDCONV}?${new URLSearchParams({ ids: ids.join(","), idtype: kind, versions: "yes", format: "json", tool: NCBI_TOOL }).toString()}`
    },
    pmcMetadata(pmcid: string, version: number): string {
      return `${PMC_METADATA}/${pmcid}.${version}.json`
    },
    efetch(pmid: string): string {
      return `${EUTILS}/efetch.fcgi?${new URLSearchParams({ db: "pubmed", id: pmid, retmode: "xml", tool: NCBI_TOOL }).toString()}`
    },
  }
}

/** The one form of a DOI for comparisons (DOIs are case-insensitive); the DOI itself is stored verbatim. */
export function doiKey(doi: string): string {
  return doi.toLowerCase()
}

const URL_RULES: [host: string, path: RegExp, kind: IdKind][] = [
  ["pubmed.ncbi.nlm.nih.gov", /^\/(\d+)$/, "pmid"],
  ["www.ncbi.nlm.nih.gov", /^\/pubmed\/(\d+)$/, "pmid"],
  ["pmc.ncbi.nlm.nih.gov", /^\/articles\/(PMC\d+)$/, "pmcid"],
  ["www.ncbi.nlm.nih.gov", /^\/pmc\/articles\/(PMC\d+)$/, "pmcid"],
  ["europepmc.org", /^\/article\/MED\/(\d+)$/, "pmid"],
  ["europepmc.org", /^\/article\/PMC\/(PMC\d+)$/, "pmcid"],
  ["doi.org", /^\/(10\..+)$/, "doi"],
  ["dx.doi.org", /^\/(10\..+)$/, "doi"],
]

/** Whether `value` is a well-formed identifier of `kind`. */
export function isIdentifier(kind: IdKind, value: string): boolean {
  switch (kind) {
    case "pmid":
      return PMID.test(value)
    case "pmcid":
      return PMCID.test(value)
    case "doi":
      return value.length <= LIT_DOI_CHARS_MAX && DOI.test(value)
  }
}

/**
 * The identifier a discovery URL names: https only, on the listed hosts and paths only, and well-formed; null for
 * any other URL (publisher pages included: no DOI is scraped from a path).
 */
export function identifierFromUrl(url: string): { kind: IdKind; value: string } | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.protocol !== "https:" || parsed.port !== "" || parsed.username !== "" || parsed.password !== "") return null
  const path = parsed.pathname.replace(/\/+$/, "")
  for (const [host, pattern, kind] of URL_RULES) {
    const match = parsed.hostname === host ? pattern.exec(path) : null
    if (match === null) continue
    let value: string
    try {
      value = kind === "doi" ? decodeURIComponent(match[1]) : match[1]
    } catch {
      return null
    }
    return isIdentifier(kind, value) ? { kind, value } : null
  }
  return null
}

// ---------- requests ----------

/** The body, or null as soon as it passes `max` bytes (the stream is cancelled; nothing past the cap is buffered). */
export async function readCapped(response: Response, max: number): Promise<Uint8Array | null> {
  if (response.body === null) return new Uint8Array(0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

type Attempt =
  | { state: "fetched"; status: number; bytes: Uint8Array; retrievedAt: string }
  | { state: "timeout" | "inaccessible" | "oversized"; reason: string; retryable: boolean; status: number | null }

/** Sends a request: credentials go to eutils only, because idconv echoes its query string into its body. */
function sendUrl(url: string, credentials: TraceDeps["credentials"]): string {
  if (!url.startsWith(`${EUTILS}/`)) return url
  const extra = new URLSearchParams()
  if (credentials.ncbiEmail !== null) extra.set("email", credentials.ncbiEmail)
  if (credentials.ncbiApiKey !== null) extra.set("api_key", credentials.ncbiApiKey)
  const query = extra.toString()
  return query === "" ? url : `${url}&${query}`
}

/** One HTTP attempt: 200 with a body within the cap is fetched; anything else a failure, retryable as retry.ts says. */
async function attempt(deps: TraceDeps, want: Extract<PlanWant, { kind: "request" }>["request"], timeoutMs: number, byDeadline: boolean): Promise<Attempt> {
  // Each credential raw and in both percent-encoded forms (encodeURIComponent's and URLSearchParams', as sent), before
  // any cut: an echoed query never stores either credential (Amendments 2026-12-11, security finding 4).
  const secrets = [deps.credentials.ncbiApiKey, deps.credentials.ncbiEmail].flatMap((s) =>
    s === null || s === "" ? [] : [...new Set([s, encodeURIComponent(s), new URLSearchParams({ v: s }).toString().slice(2)])]
  )
  const redact = (text: string) => {
    let out = scrub(text)
    for (const secret of secrets) out = out.replaceAll(secret, "[redacted]")
    return out
  }
  const failure = (kind: FailureKind, detail: string) => {
    // Control characters become spaces, so a stored detail costs at most 3 bytes a code unit (the trace's floor).
    const clean = spaceControlChars(redact(detail).toWellFormed())
    const max = LIT_REASON_DETAIL_CHARS_MAX
    return `${kind}: ${clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`}`
  }
  const accept = want.kind === "efetch" ? "application/xml" : "application/json"
  try {
    // A redirect is not followed: it is a failed attempt, recorded inaccessible.
    const response = await deps.fetch(sendUrl(want.url, deps.credentials), { signal: AbortSignal.timeout(timeoutMs), redirect: "error", headers: { accept } })
    if (response.status !== 200) {
      const body = await readCapped(response, want.bytesMax)
      const text = body === null ? "" : new TextDecoder().decode(body)
      const { kind, retryable } = classifyStatus(response.status, text)
      const snippet = bodySnippet(redact(text), LIT_REASON_DETAIL_CHARS_MAX)
      const detail = snippet === "" ? `HTTP ${response.status}` : `HTTP ${response.status}: ${snippet}`
      return { state: "inaccessible", reason: failure(response.status === 404 ? "not_found" : kind, detail), retryable, status: response.status }
    }
    const declared = Number(response.headers.get("content-length") ?? Number.NaN)
    if (declared > want.bytesMax) {
      await response.body?.cancel()
      return { state: "oversized", reason: `${declared} bytes > ${want.bytesMax}`, retryable: false, status: 200 }
    }
    const bytes = await readCapped(response, want.bytesMax)
    if (bytes === null) return { state: "oversized", reason: `over ${want.bytesMax} bytes`, retryable: false, status: 200 }
    return { state: "fetched", status: 200, bytes, retrievedAt: new Date(deps.now()).toISOString() }
  } catch (error) {
    const name = error instanceof Error ? error.name : ""
    if (name === "TimeoutError" || name === "AbortError") return { state: "timeout", reason: byDeadline ? "deadline" : "attempt_timeout", retryable: true, status: null }
    // undici reports every network failure (DNS, reset, refused, a redirect) as TypeError.
    if (error instanceof TypeError) {
      const cause: unknown = error.cause
      const code = cause !== null && typeof cause === "object" && "code" in cause && typeof cause.code === "string" ? cause.code : error.message
      return { state: "inaccessible", reason: failure("connection", code), retryable: true, status: null }
    }
    throw error
  }
}

/**
 * The trace's request function: each request up to attempts_max attempts, `pace_ms` apart, each preceded by
 * `deps.halt()` and within the deadline, and none once the bodies received might pass trace_artifact_bytes_max.
 * After a halt, the deadline or the byte cap, every later request is not_requested.
 */
function requester(o: LiteratureOptions, deps: TraceDeps) {
  const deadlineAt = deps.now() + o.deadline_ms
  /** Once set, every request left is not_requested with this reason. */
  let stop: string | null = null
  let lastAttemptAt: number | null = null
  let received = 0
  const stopWord = (halt: RunHalt | "halt_failed") => (halt === "halt_failed" ? "stopped: halt_failed" : stopWordOf(halt))

  async function get(want: Extract<PlanWant, { kind: "request" }>["request"]): Promise<LiteratureRequest> {
    const base = { kind: want.kind, url: want.url, ids: want.ids }
    // Stop before a body that might not fit: the trace never stores more than its byte budget.
    if (stop === null && received + want.bytesMax > o.trace_artifact_bytes_max) stop = "bytes_cap"
    let attempts = 0
    let last: Extract<Attempt, { reason: string }> | null = null
    while (stop === null && attempts < o.attempts_max) {
      const wait = lastAttemptAt === null ? 0 : Math.max(0, lastAttemptAt + o.pace_ms - deps.now())
      if (deps.now() + wait >= deadlineAt) {
        stop = "deadline"
        break
      }
      if (wait > 0) await deps.sleep(wait)
      const halt = await readHaltWithin(deps.halt, deadlineAt - deps.now(), "pubmed.halt")
      if (halt === "deadline") {
        stop = "deadline"
        break
      }
      if (halt !== null) {
        stop = stopWord(halt)
        // A halt after a failed attempt ends the request as stopped, keeping its attempts and last status.
        if (last !== null) return { ...base, state: "not_requested", reason: stop, attempts, http_status: last.status, retrieved_at: null, bytes: null }
        break
      }
      const left = deadlineAt - deps.now()
      if (left <= 0) {
        stop = "deadline"
        break
      }
      attempts++
      lastAttemptAt = deps.now()
      const byDeadline = left < o.attempt_timeout_ms
      const result = await attempt(deps, want, Math.min(o.attempt_timeout_ms, left), byDeadline)
      if (result.state === "fetched") {
        received += result.bytes.byteLength
        return { ...base, state: "fetched", reason: null, attempts, http_status: result.status, retrieved_at: result.retrievedAt, bytes: result.bytes }
      }
      last = result
      if (result.state === "timeout" && byDeadline) stop = "deadline"
      if (!result.retryable) break
    }
    if (last === null) {
      assert(stop !== null, "traceLiterature: no attempt and no stop")
      return { ...base, state: "not_requested", reason: stop, attempts: 0, http_status: null, retrieved_at: null, bytes: null }
    }
    return { ...base, state: last.state, reason: last.reason, attempts, http_status: last.status, retrieved_at: null, bytes: null }
  }

  /** The discovery call, unless the trace has stopped: halted, past its deadline or out of byte budget. */
  async function discover(query: string): Promise<DiscoveryAnswer> {
    if (stop === null) {
      const halt = await readHaltWithin(deps.halt, deadlineAt - deps.now(), "pubmed.halt")
      if (halt === "deadline") stop = "deadline"
      else if (halt !== null) stop = stopWord(halt)
      else if (deps.now() >= deadlineAt) stop = "deadline"
    }
    if (stop !== null) return { state: "not_run", reason: stop }
    if (deps.discover === null) return { state: "not_run", reason: "discover_not_injected" }
    const answer = await callDiscovery(deps.discover, query, deps.now, deadlineAt, o)
    if (answer.state === "failed" && answer.reason === "deadline") stop = "deadline"
    return answer
  }

  return { get, discover }
}

/** `stopped: <008c word>` for a run's halt. */
const stopWordOf = (halt: RunHalt) => `stopped: ${halt.state === "cancelled" ? "cancelled" : halt.reason}`

/** The run's stop ended a discovery request that was already sent (and charged): the trace records it `failed`, not `not_run`. */
export class DispatchedStopError extends RunStoppedError {}

/** A reason detail as stored: well-formed, control characters as spaces, at most LIT_REASON_DETAIL_CHARS_MAX. */
const detailText = (text: string) => spaceControlChars(text.toWellFormed()).slice(0, LIT_REASON_DETAIL_CHARS_MAX)

/**
 * The injected discovery call, given a signal that fires at the trace's deadline; an answer after it is failed
 * "deadline" and its results are not used (Amendments 2026-12-11, security finding 9). The run's own stop
 * (RunStoppedError from the spend gate) is `stopped: <word>`: not_run when the gate refused before sending, failed when
 * it ended a request already sent (DispatchedStopError). An AssertionError is a bug, rethrown.
 */
async function callDiscovery(
  discover: NonNullable<TraceDeps["discover"]>,
  query: string,
  now: () => number,
  deadlineAt: number,
  o: LiteratureOptions
): Promise<DiscoveryAnswer> {
  const signal = AbortSignal.timeout(Math.max(1, deadlineAt - now()))
  const late = () => signal.aborted || now() >= deadlineAt
  let result: DiscoveryResult
  try {
    result = await discover(query, signal)
  } catch (error) {
    if (error instanceof AssertionError) throw error
    if (error instanceof RunStoppedError) return { state: error instanceof DispatchedStopError ? "failed" : "not_run", reason: stopWordOf(runHaltOf(error)) }
    // The gate could not take the call: every paid-call slot busy (429) or the spend ledger unreachable (503). One fixed word, never the UI sentence.
    if (error instanceof RunBudgetError) return { state: "failed", reason: error.status === 429 ? "busy" : "spend_unavailable" }
    if (late()) return { state: "failed", reason: "deadline" }
    // The injected call is the boundary to a paid outside service: any Error it throws is a failed discovery, recorded.
    if (error instanceof Error) return { state: "failed", reason: `${error instanceof ExternalCallError ? error.kind : "error"}: ${detailText(scrub(error.message))}` }
    throw error
  }
  if (late()) return { state: "failed", reason: "deadline" }
  const checked = DiscoveryResultSchema.safeParse(result)
  if (!checked.success) return { state: "failed", reason: `bad_response: discovery result${detailText(issueText(checked.error))}` }
  if (checked.data.results.length > o.discovery_results_max) return { state: "failed", reason: `bad_response: more than ${o.discovery_results_max} results` }
  if (checked.data.results.some((r, i) => r.rank !== i + 1)) return { state: "failed", reason: "bad_response: ranks are not 1..n in order" }
  return { state: "used", result: checked.data }
}

/** A discovery result URL as stored: printable ASCII but `"` and `\`, at most LIT_URL_CHARS_MAX. */
export const DiscoveryUrlSchema = z.string().min(1).max(LIT_URL_CHARS_MAX).regex(URL_TEXT)
/** Whether a discovery result URL is storable as one (a stored capture's are checked again on build). */
export function isDiscoveryUrl(url: string): boolean {
  return DiscoveryUrlSchema.safeParse(url).success
}
const DiscoveryResultSchema = z.strictObject({
  retrieved_at: z.iso.datetime({ offset: true }),
  response_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  results: z.array(z.strictObject({ rank: z.number().int().min(1), url: DiscoveryUrlSchema })),
})

/**
 * One literature trace: the PubMed search, then for its PMIDs one idconv call, each PMC article's current-version
 * metadata and, under an allowlisted licence, its PubMed XML; on a gap (a completed search with no available record)
 * the injected discovery call and the same resolution for the identifiers its URLs name. Requests `pace_ms` apart,
 * every attempt within `deadline_ms` and preceded by `deps.halt()`. Every request is in the capture: a failed one
 * with its state and reason, an unrequested one as not_requested with why. Throws LiteratureRecordError("invalid")
 * for options checkLiteratureOptions refuses or malformed credentials, before any request.
 */
export async function traceLiterature(options: LiteratureOptions, deps: TraceDeps): Promise<LiteratureCapture> {
  const { ncbiApiKey, ncbiEmail } = deps.credentials
  for (const value of [ncbiApiKey, ncbiEmail]) {
    if (value !== null && (value.trim() === "" || value.length > 200)) throw new LiteratureRecordError("invalid", "credentials: blank or longer than 200 characters")
  }
  const o = checkLiteratureOptions(options, ncbiApiKey !== null)
  const req = requester(o, deps)
  const plan = literaturePlan(o)
  const requests: LiteratureRequest[] = []
  // Bounded: the plan yields at most LIT_REQUESTS_MAX requests and one discovery.
  let step = plan.next()
  while (step.done !== true) {
    const want = step.value
    if (want.kind === "request") {
      const got = await req.get(want.request)
      requests.push(got)
      step = plan.next(got)
    } else {
      step = plan.next(await req.discover(want.query))
    }
  }
  assert(requests.length <= LIT_REQUESTS_MAX, "traceLiterature: more requests than LIT_REQUESTS_MAX")
  return { options: o, requests, discovery: step.value.discovery }
}
