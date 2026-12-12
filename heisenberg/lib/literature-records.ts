// One literature trace for a saved candidate and one claim about it, stored as an immutable run-scoped record:
// every request the trace made, every storable response byte for byte (007b's evidence_artifacts), each PubMed
// record with its identifiers, licence, state, lineage and passages, the studies they belong to, the judge's
// proposals, the human confirmations and the claim's resolution (docs/rolling-wave/heisenberg/slices/
// 010-evidence-and-counter-evidence-dossier.md, 010b). Pure plan, build, save and read: never calls fetch
// (lib/pubmed.ts does) or the judge (lib/literature-judge.ts does).
//
// The plan decides every request from the responses before it; lib/pubmed.ts drives it live and the build replays it
// over a capture, so a stored trace holds exactly the requests its own responses call for. A capture is caller input:
// validated in full and refused (LiteratureRecordError) before any SQL. Source content the build cannot accept is
// never an exception: it becomes a recorded state. What we read back is our own data, so the read re-runs the checks
// as asserts and rebuilds the trace from the stored bytes. A claim links only to whole passages of stored PubMed
// records, and only through a human confirmation; a proposal never decides.

import { createHash } from "node:crypto"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, PinSchema, sha256, text as storableText, type Pin } from "./candidate-records"
import { NCT_ID } from "./ctgov"
import type { Db } from "./db"
import { CLAIM_TEXT_CHARS_MAX, hasConstraint, licenceAllowed } from "./evidence-records"
import {
  checkLiteratureOptions,
  doiKey,
  hasControlChar,
  spaceControlChars,
  identifierFromUrl,
  isDiscoveryUrl,
  LIT_CAPTURE_BYTES_MAX,
  LIT_CODE_CHARS_MAX,
  LIT_DOI_CHARS_MAX,
  LIT_JUDGE_REPLY_CHARS_MAX,
  LIT_LINKS_PER_RECORD_MAX,
  LIT_MARKUP_SPANS_PER_RECORD_MAX,
  LIT_PROPOSALS_BYTES_MAX,
  LIT_PUBLICATION_TYPES_PER_RECORD_MAX,
  LIT_REGISTRY_IDS_PER_RECORD_MAX,
  LIT_TEXT_CHARS_MAX,
  LIT_URL_CHARS_MAX,
  isIdentifier,
  issueText,
  LIT_REASON_DETAIL_CHARS_MAX,
  LIT_REQUESTS_MAX,
  LIT_TRACE_BYTES_MAX,
  LIT_TRACES_PER_CANDIDATE_MAX,
  LITERATURE_TERMS,
  pubmedUrls,
  type CaptureDiscovery,
  type DiscoveryResult,
  type IdKind,
  type LiteratureCapture,
  type LiteratureOptions,
  type LiteratureRequest,
  type LiteratureRequestKind,
  type LiteratureTerms,
  type PubmedUrls,
} from "./pubmed"
import { parsePubmedArticleSet, PubmedXmlError, type PubmedArticle } from "./pubmed-xml"
import { isRunId } from "./runs"

/** Milliseconds the app clock (retrieved_at) may run ahead of the database clock (created_at, now()). */
export const LIT_CLOCK_SKEW_MS_MAX = 300_000
/** UTF-16 code units of a verdict's or confirmation's reason. */
export const LIT_VERDICT_REASON_CHARS_MAX = 1000
/** UTF-16 code units of a proposal's failure (our words). */
const LIT_FAILURE_CHARS_MAX = 200
/** PMC licence codes (the PMC metadata license_code) under which a PubMed record's XML is stored and shown (D5). */
const PMC_LICENCE_PREFIX = "PMC:"
const CAP_CONSTRAINT = "literature_traces_candidate_cap"
const SCHEMA_VERSION = 1
const SOURCES = "pubmed+pmc_cloud"

export type LiteratureRecordErrorKind = "invalid" | "restricted" | "over_cap" | "unsupported_version" | "conflict"

/** A refused save or an unreadable record. The message names the failing path or rule, never a long input value. */
export class LiteratureRecordError extends Error {
  name = "LiteratureRecordError"
  readonly kind: LiteratureRecordErrorKind
  constructor(kind: LiteratureRecordErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- the trace's schema (read side: strings stay strings, so each check below trips its own assert) ----------

const IdKindSchema = z.enum(["pmid", "pmcid", "doi"])
const IdentifierSchema = z.strictObject({ kind: IdKindSchema, value: z.string() })
const RequestStateSchema = z.enum(["fetched", "timeout", "inaccessible", "oversized", "not_requested"])
const RecordReasonSchema = z.enum([
  "not_in_pmc",
  "licence_not_allowlisted",
  "identifier_conflict",
  "fetch_failed",
  "malformed_xml",
  "passage_cap",
  "after_cutoff",
  "not_requested",
  "lineage_cap",
  "trace_cap",
])
const RetractionSourceSchema = z.enum(["pubmed_publication_type", "pubmed_retraction_in", "pmc_is_retracted"])
const TargetSchema = z.strictObject({ ref_type: z.string(), pmid: z.string().nullable() })
const VerdictSchema = z.strictObject({ passage_index: z.number().int().nonnegative(), verdict: z.enum(["entails", "does_not_entail"]), reason: z.string() })
const ArtifactSchema = z.strictObject({ sha256: z.string(), bytes: z.number().int().nonnegative() })

const PassageV1Schema = z.strictObject({
  index: z.number().int().nonnegative(),
  kind: z.enum(["title", "abstract", "other_abstract"]),
  path: z.string(),
  label: z.string().nullable(),
  nlm_category: z.string().nullable(),
  other: z.strictObject({ type: z.string().nullable(), language: z.string().nullable() }).nullable(),
  chars: z.number().int().nonnegative(),
  sha256: z.string(),
  markup: z.array(z.strictObject({ tag: z.string(), start: z.number().int().nonnegative(), end: z.number().int().nonnegative() })),
})

const StatedSchema = z.strictObject({
  source: z.enum(["pubmed_xml", "idconv", "pmc_metadata", "discovery_url"]),
  pmid: z.string().nullable(),
  pmcid: z.string().nullable(),
  doi: z.string().nullable(),
})

const RecordV1Schema = z.strictObject({
  pmid: z.string(),
  pmid_version: z.string().nullable(),
  found_by: z.array(z.enum(["search", "discovery"])),
  discovery_ranks: z.array(z.number().int()),
  ids: z.strictObject({ pmcid: z.string().nullable(), pmc_version: z.number().int().nullable(), doi: z.string().nullable(), stated: z.array(StatedSchema) }),
  licence: z.strictObject({ code: z.string().nullable(), allowlisted: z.boolean() }),
  state: z.enum(["available", "unavailable"]),
  reason: RecordReasonSchema.nullable(),
  detail: z.string().nullable(),
  artifact: ArtifactSchema.nullable(),
  first_available: z.string().nullable(),
  status: z.strictObject({ medline_status: z.string().nullable(), publication_status: z.string().nullable(), publication_types: z.array(z.string()) }),
  copyright: z.string().nullable(),
  lineage: z.strictObject({
    retracted: z.strictObject({ by: z.array(RetractionSourceSchema), silent: z.array(RetractionSourceSchema) }).nullable(),
    superseded_by: z.array(TargetSchema),
    corrected_by: z.array(TargetSchema),
    concern: z.array(TargetSchema),
    notice: z.boolean(),
    links: z.array(z.strictObject({ ref_type: z.string(), pmid: z.string().nullable(), ref_source: z.string().nullable() })),
    registry_ids: z.array(z.string()),
  }),
  passages: z.array(PassageV1Schema),
})
export type RecordV1 = z.output<typeof RecordV1Schema>
type PassageV1 = z.output<typeof PassageV1Schema>
type Stated = z.output<typeof StatedSchema>

const RequestV1Schema = z.strictObject({
  kind: z.enum(["esearch", "idconv", "pmc_metadata", "efetch"]),
  url: z.string(),
  ids: z.array(z.string()),
  state: RequestStateSchema,
  reason: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
  http_status: z.number().int().nullable(),
  retrieved_at: z.string().nullable(),
  artifact: ArtifactSchema.nullable(),
})
type RequestV1 = z.output<typeof RequestV1Schema>

const SearchV1Schema = z.strictObject({
  state: z.enum(["matches", "zero_matches", "incomplete", "timeout", "inaccessible", "oversized", "stopped"]),
  count: z.number().int().nonnegative().nullable(),
  ids_listed: z.number().int().nonnegative(),
})
type SearchV1 = z.output<typeof SearchV1Schema>

const JudgeV1Schema = z.strictObject({
  state: z.enum(["used", "not_configured", "failed"]),
  provider: z.enum(["openai", "anthropic", "google"]).nullable(),
  model: z.string().nullable(),
  family: z.string().nullable(),
  effort: z.string().nullable(),
  prompt_sha256: z.string().nullable(),
})
export type JudgeV1 = z.output<typeof JudgeV1Schema>

const ProposalV1Schema = z.strictObject({
  pmid: z.string(),
  passages: z.array(z.number().int().nonnegative()),
  reply: z.string().nullable(),
  tokens: z.strictObject({ input: z.number().int().nonnegative(), output: z.number().int().nonnegative() }).nullable(),
  retrieved_at: z.string().nullable(),
  verdicts: z.array(VerdictSchema).nullable(),
  failure: z.string().nullable(),
})
export type ProposalV1 = z.output<typeof ProposalV1Schema>

const ConfirmationV1Schema = z.strictObject({
  pmid: z.string(),
  passage_index: z.number().int().nonnegative(),
  verdict: z.enum(["entails", "does_not_entail"]),
  reason: z.string(),
  confirmed_by: PinSchema,
})
export type ConfirmationV1 = z.output<typeof ConfirmationV1Schema>

const StudyV1Schema = z.strictObject({
  study_key: z.string(),
  pmids: z.array(z.string()),
  joined_by: z.array(z.strictObject({ kind: z.enum(["nct", "lineage"]), value: z.string(), pmids: z.array(z.string()) })),
})
type StudyV1 = z.output<typeof StudyV1Schema>

const ResolutionV1Schema = z.strictObject({
  state: z.enum(["linked", "unresolved", "pending_review"]),
  reason: z.string().nullable(),
  cites: z.array(z.strictObject({ pmid: z.string(), passage_index: z.number().int().nonnegative() })),
  independent_observations: z.number().int().nonnegative().nullable(),
})
type ResolutionV1 = z.output<typeof ResolutionV1Schema>

const DroppedV1Schema = z.strictObject({ identifier: IdentifierSchema.nullable(), url: z.string().nullable(), reason: z.string(), detail: z.string() })
type DroppedV1 = z.output<typeof DroppedV1Schema>

const ClaimV1Schema = z.strictObject({
  text: z.string(),
  subject: z.strictObject({ drug_name: z.string(), relation: z.enum(["candidate", "analogue"]), basis: z.string().nullable() }),
  disease: z.strictObject({ mondo_id: z.string(), name: z.string() }),
})
export type LiteratureClaim = z.output<typeof ClaimV1Schema>

const DiscoveryV1Schema = z.strictObject({
  state: z.enum(["not_needed", "not_run", "used", "failed"]),
  reason: z.string().nullable(),
  query: z.string().nullable(),
  retrieved_at: z.string().nullable(),
  response_sha256: z.string().nullable(),
  results: z.array(z.strictObject({ rank: z.number().int(), url: z.string(), identifier: IdentifierSchema.nullable(), reason: z.string().nullable() })),
})

export const LiteratureTraceV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  sources: z.literal(SOURCES),
  claim: ClaimV1Schema,
  options: z.record(z.string(), z.unknown()),
  calls_max: z.number().int(),
  terms: z.array(z.strictObject({ source: z.enum(["ncbi_eutils", "pmc_cloud", "exa"]), licence: z.string(), url: z.string(), attribution: z.string() })),
  requests: z.array(RequestV1Schema),
  search: SearchV1Schema,
  discovery: DiscoveryV1Schema,
  records: z.array(RecordV1Schema),
  studies: z.array(StudyV1Schema),
  judge: JudgeV1Schema,
  proposals: z.array(ProposalV1Schema),
  confirmations: z.array(ConfirmationV1Schema),
  resolution: ResolutionV1Schema,
  dropped: z.array(DroppedV1Schema),
})
export type LiteratureTraceV1 = z.output<typeof LiteratureTraceV1Schema>

// ---------- the judge's reply ----------

/** The reply the judge must give: one verdict per passage sent. lib/literature-judge.ts sends it as a strict schema. */
export const EntailmentReplySchema = z.strictObject({
  verdicts: z.array(z.strictObject({ passage_index: z.number().int(), verdict: z.enum(["entails", "does_not_entail"]), reason: z.string() })),
})

/** The verdicts a stored reply holds for the passages sent, or why it gives none (I6: re-run on build and read). */
export function verdictsOfReply(reply: string, sent: number[]): { verdicts: ProposalV1["verdicts"] & {} } | { failure: string } {
  let json: unknown
  try {
    json = JSON.parse(reply)
  } catch {
    return { failure: "schema: not JSON" }
  }
  const parsed = EntailmentReplySchema.safeParse(json)
  if (!parsed.success) return { failure: `schema: ${issueText(parsed.error)}` }
  const seen = new Set<number>()
  for (const v of parsed.data.verdicts) {
    if (!sent.includes(v.passage_index)) return { failure: `passage_not_sent: ${v.passage_index}` }
    if (seen.has(v.passage_index)) return { failure: `schema: passage ${v.passage_index} answered twice` }
    if (v.reason.trim() === "" || v.reason.length > LIT_VERDICT_REASON_CHARS_MAX || !storableText.safeParse(v.reason).success) {
      return { failure: `schema: passage ${v.passage_index} reason is blank, unstorable or over ${LIT_VERDICT_REASON_CHARS_MAX} characters` }
    }
    seen.add(v.passage_index)
  }
  const missing = sent.find((i) => !seen.has(i))
  if (missing !== undefined) return { failure: `schema: passage ${missing} has no verdict` }
  return { verdicts: [...parsed.data.verdicts].sort((a, b) => a.passage_index - b.passage_index) }
}

// ---------- the plan: what to request next, from the responses so far ----------

export type PlanWant =
  | { kind: "request"; request: { kind: LiteratureRequestKind; url: string; ids: string[]; bytesMax: number } }
  | { kind: "discover"; query: string }
export type DiscoveryAnswer = { state: "used"; result: DiscoveryResult } | { state: "failed" | "not_run"; reason: string }
type Answer = LiteratureRequest | DiscoveryAnswer
type Plan<T> = Generator<PlanWant, T, Answer>

type RecordReason = z.output<typeof RecordReasonSchema>

/** What the plan learns about one PMID. */
interface RecordFacts {
  pmid: string
  found_by: Set<"search" | "discovery">
  discovery_ranks: number[]
  stated: Stated[]
  pmcid: string | null
  pmc_version: number | null
  doi: string | null
  licence: { code: string | null; allowlisted: boolean }
  state: "pending" | "available" | "unavailable"
  reason: RecordReason | null
  detail: string | null
  artifact: { sha256: string; bytes: number } | null
  article: PubmedArticle | null
  /** The PMC metadata's is_retracted; null when the metadata was not read or does not say. */
  pmc_retracted: boolean | null
  /** Over a lineage cap: the links are not kept, the retraction flags are. */
  lineage_capped: boolean
  first_available: string | null
}

export interface PlanResult {
  search: SearchV1
  discovery: CaptureDiscovery
  records: Map<string, RecordFacts>
  dropped: DroppedV1[]
  /** Index of a fetched request whose body failed its schema → its `bad_response: …` reason. */
  refined: Map<number, string>
}

interface PlanState {
  o: LiteratureOptions
  urls: PubmedUrls
  /** Requests answered so far. */
  index: number
  refined: Map<number, string>
  records: Map<string, RecordFacts>
  dropped: DroppedV1[]
  /** `<kind>:<id>` (a DOI by doiKey) → the PMID idconv mapped it to, or null when not in PMC. Set from parsed responses only. */
  seen: Map<string, string | null>
}

type Origin = { rank: number; url: string; kind: IdKind; value: string }

const sha256Bytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const seenKey = (kind: IdKind, id: string) => `${kind}:${kind === "doi" ? doiKey(id) : id}`
const byPmid = (a: string, b: string) => Number(a) - Number(b)
/** An input value in a message: JSON-quoted (so storable), or only its length when longer than the reason limit. */
const quote = (value: string) => (value.length <= LIT_REASON_DETAIL_CHARS_MAX ? JSON.stringify(value) : `(${value.length} characters)`)
const isAllowlisted = (code: string | null) => code !== null && licenceAllowed("pubmed_record", `${PMC_LICENCE_PREFIX}${code}`)

/** Strict UTF-8 then JSON; undefined (never a JSON value) when either fails. */
function parseJsonBytes(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
  } catch {
    return undefined
  }
}

function* request(s: PlanState, kind: LiteratureRequestKind, url: string, ids: string[], bytesMax: number): Plan<{ got: LiteratureRequest; index: number }> {
  const answer = yield { kind: "request", request: { kind, url, ids, bytesMax } }
  assert("url" in answer, "literaturePlan: a request answered with a discovery")
  return { got: answer, index: s.index++ }
}

function unavailable(f: RecordFacts, reason: RecordReason, detail: string): void {
  if (f.state !== "pending") return
  f.state = "unavailable"
  f.reason = reason
  f.detail = detail
}

/** A record whose request failed: fetch_failed with the request's state, or not_requested with its reason. */
function requestFailed(f: RecordFacts, got: LiteratureRequest, refined: string | undefined): void {
  if (got.state === "not_requested") return unavailable(f, "not_requested", got.reason ?? "")
  const state = refined === undefined ? got.state : "inaccessible"
  unavailable(f, "fetch_failed", `${got.kind} ${state}: ${refined ?? got.reason ?? ""}`)
}

function addRecord(s: PlanState, pmid: string, by: "search" | "discovery"): RecordFacts {
  const existing = s.records.get(pmid)
  if (existing !== undefined) {
    existing.found_by.add(by)
    return existing
  }
  const f: RecordFacts = {
    pmid,
    found_by: new Set([by]),
    discovery_ranks: [],
    stated: [],
    pmcid: null,
    pmc_version: null,
    doi: null,
    licence: { code: null, allowlisted: false },
    state: "pending",
    reason: null,
    detail: null,
    artifact: null,
    article: null,
    pmc_retracted: null,
    lineage_capped: false,
    first_available: null,
  }
  // Distinct PMIDs past records_max get no request.
  if (s.records.size >= s.o.records_max) unavailable(f, "not_requested", "record_cap")
  s.records.set(pmid, f)
  return f
}

function attach(f: RecordFacts, origins: Origin[]): void {
  for (const o of origins) {
    f.found_by.add("discovery")
    f.discovery_ranks.push(o.rank)
    f.stated.push({ source: "discovery_url", pmid: o.kind === "pmid" ? o.value : null, pmcid: o.kind === "pmcid" ? o.value : null, doi: o.kind === "doi" ? o.value : null })
  }
}

/**
 * Why the identifiers stated for a record disagree or are malformed, or null: every stated PMID equals the record's,
 * every PMCID equals the others, every DOI equals the others through doiKey, and each is well-formed (I3).
 */
export function identifierConflict(pmid: string, stated: Stated[]): string | null {
  for (const field of ["pmid", "pmcid", "doi"] as const) {
    const values = stated.flatMap((st) => (st[field] === null ? [] : [{ source: st.source, value: st[field] }]))
    if (field === "pmid") values.unshift({ source: "pubmed_xml", value: pmid })
    for (const v of values) if (!isIdentifier(field, v.value)) return `${field}: ${v.source} states ${quote(v.value)}, not a ${field}`
    const key = (value: string) => (field === "doi" ? doiKey(value) : value)
    const other = values.find((v) => key(v.value) !== key(values[0].value))
    if (other !== undefined) return `${field}: ${values[0].source} ${quote(values[0].value)} vs ${other.source} ${quote(other.value)}`
  }
  return null
}

function readEsearch(bytes: Uint8Array, o: LiteratureOptions): { count: number; ids: string[]; invalid: string[] } | { problem: string } {
  const json = parseJsonBytes(bytes)
  if (json === undefined) return { problem: "not UTF-8 JSON" }
  const parsed = EsearchSchema.safeParse(json)
  if (!parsed.success) return { problem: `esearch schema${issueText(parsed.error)}` }
  const { count, idlist } = parsed.data.esearchresult
  if (idlist.length > o.search_ids_max) return { problem: "more than search_ids_max ids" }
  if (Number(count) < idlist.length) return { problem: "count below the ids listed" }
  return { count: Number(count), ids: idlist.filter((id) => isIdentifier("pmid", id)), invalid: idlist.filter((id) => !isIdentifier("pmid", id)) }
}

const EsearchSchema = z.object({ esearchresult: z.object({ count: z.string().regex(/^\d{1,9}$/), idlist: z.array(z.string()) }) })

/** The search: its state from the esearch request alone (I4), its listed PMIDs, and whether it completed. */
function* runSearch(s: PlanState): Plan<{ search: SearchV1; ids: string[] }> {
  const { got, index } = yield* request(s, "esearch", s.urls.esearch, [], s.o.json_bytes_max)
  if (got.bytes === null) {
    const stopped = got.state === "not_requested" && got.reason !== "deadline"
    const state = got.state === "not_requested" ? (stopped ? "stopped" : "timeout") : got.state
    assert(state !== "fetched", "runSearch: an unfetched esearch is fetched")
    return { search: { state, count: null, ids_listed: 0 }, ids: [] }
  }
  const read = readEsearch(got.bytes, s.o)
  if ("problem" in read) {
    s.refined.set(index, `bad_response: ${read.problem}`)
    return { search: { state: "inaccessible", count: null, ids_listed: 0 }, ids: [] }
  }
  const ids: string[] = []
  for (const id of read.invalid) s.dropped.push({ identifier: null, url: null, reason: "invalid_identifier", detail: `esearch idlist: ${quote(id)} is not a PMID` })
  for (const id of read.ids) {
    if (ids.includes(id)) s.dropped.push({ identifier: { kind: "pmid", value: id }, url: null, reason: "duplicate_identifier", detail: "listed twice by esearch" })
    else ids.push(id)
  }
  const state = read.count === 0 && read.ids.length === 0 ? "zero_matches" : read.count > ids.length ? "incomplete" : "matches"
  return { search: { state, count: read.count, ids_listed: ids.length }, ids }
}

const IdconvSchema = z.object({
  records: z.array(
    z.object({
      "requested-id": z.string(),
      pmid: z.number().int().optional(),
      pmcid: z.string().optional(),
      doi: z.string().optional(),
      status: z.string().optional(),
      errmsg: z.string().optional(),
      versions: z.array(z.object({ pmcid: z.string(), current: z.boolean() })).optional(),
    })
  ),
})

type IdconvEntry = { mapped: true; pmid: string; pmcid: string; version: number; doi: string | null } | { mapped: false; detail: string }

/** Each asked id's idconv record: mapped to a PMC article's current version, or not in PMC with NCBI's message. */
function readIdconv(bytes: Uint8Array, kind: IdKind, asked: string[]): Map<string, IdconvEntry> | { problem: string } {
  const json = parseJsonBytes(bytes)
  if (json === undefined) return { problem: "not UTF-8 JSON" }
  const parsed = IdconvSchema.safeParse(json)
  if (!parsed.success) return { problem: `idconv schema${issueText(parsed.error)}` }
  const out = new Map<string, IdconvEntry>()
  for (const [k, id] of asked.entries()) {
    const matches = parsed.data.records.filter((r) => seenKey(kind, r["requested-id"]) === seenKey(kind, id))
    if (matches.length !== 1) return { problem: `asked id ${k}: ${matches.length} records` }
    const r = matches[0]
    const errmsg = r.errmsg === undefined ? null : storableText.safeParse(r.errmsg).success ? spaceControlChars(r.errmsg).slice(0, LIT_REASON_DETAIL_CHARS_MAX) : "(unstorable errmsg)"
    const current = (r.versions ?? []).filter((v) => v.current)
    if (r.status === "error" || r.pmcid === undefined || r.pmid === undefined || current.length !== 1) {
      out.set(id, { mapped: false, detail: errmsg ?? (r.pmcid === undefined ? "idconv: no pmcid" : "idconv: no current PMC version") })
      continue
    }
    const pmid = String(r.pmid)
    const version = /^(PMC[1-9]\d{0,9})\.([1-9]\d{0,3})$/.exec(current[0].pmcid)
    if (!isIdentifier("pmid", pmid) || !isIdentifier("pmcid", r.pmcid) || version === null || version[1] !== r.pmcid) {
      return { problem: `asked id ${k}: a malformed pmid, pmcid or current version` }
    }
    if (r.doi !== undefined && !isIdentifier("doi", r.doi)) return { problem: `asked id ${k}: a malformed doi` }
    out.set(id, { mapped: true, pmid, pmcid: r.pmcid, version: Number(version[2]), doi: r.doi ?? null })
  }
  return out
}

const MetadataSchema = z.object({
  pmcid: z.string().refine((v) => isIdentifier("pmcid", v), "not a PMCID"),
  version: z.number().int().min(1),
  pmid: z.number().int().positive().nullable().optional(),
  doi: z
    .string()
    .refine((v) => isIdentifier("doi", v), "not a DOI")
    .nullable()
    .optional(),
  // A short code (the trace keeps it); a longer one is a bad response.
  license_code: z
    .string()
    .refine((v) => v.length <= LIT_CODE_CHARS_MAX && !hasControlChar(v), "not a short code")
    .nullable()
    .optional(),
  is_retracted: z.boolean().optional(),
})

/**
 * Resolve identifiers of one kind through one idconv call (those not resolved before), then fetch each newly mapped
 * PMID's record. `origins` are the discovery results naming each id (none for the search's PMIDs).
 */
function* resolve(s: PlanState, kind: IdKind, ids: string[], origins: Map<string, Origin[]>): Plan<void> {
  // A PMID's record exists before its idconv lookup (the search's or a discovery URL's).
  const own = (pmid: string) => {
    const f = s.records.get(pmid)
    assert(f !== undefined, "resolve: a PMID looked up without its record")
    return f
  }
  const fresh = ids.filter((id) => !s.seen.has(seenKey(kind, id)))
  if (fresh.length > 0) {
    const { got, index } = yield* request(s, "idconv", s.urls.idconv(kind, fresh), fresh, s.o.json_bytes_max)
    const read = got.bytes === null ? null : readIdconv(got.bytes, kind, fresh)
    if (read !== null && "problem" in read) s.refined.set(index, `bad_response: ${read.problem}`)
    for (const id of fresh) {
      const failed = read === null || "problem" in read
      if (failed) {
        if (kind === "pmid") requestFailed(own(id), got, s.refined.get(index))
        else s.dropped.push({ identifier: { kind, value: id }, url: origins.get(id)?.[0]?.url ?? null, reason: "idconv_failed", detail: `idconv ${got.state}: ${s.refined.get(index) ?? got.reason ?? ""}` })
        continue
      }
      const entry = read.get(id)
      assert(entry !== undefined, "resolve: an asked id without an idconv entry")
      s.seen.set(seenKey(kind, id), entry.mapped ? entry.pmid : null)
      if (!entry.mapped) {
        if (kind === "pmid") unavailable(own(id), "not_in_pmc", entry.detail)
        else s.dropped.push({ identifier: { kind, value: id }, url: origins.get(id)?.[0]?.url ?? null, reason: "not_in_pmc", detail: entry.detail })
        continue
      }
      const f = kind === "pmid" ? own(id) : addRecord(s, entry.pmid, "discovery")
      if (kind !== "pmid") attach(f, origins.get(id) ?? [])
      f.stated.push({ source: "idconv", pmid: entry.pmid, pmcid: entry.pmcid, doi: entry.doi })
      if (f.state === "pending") yield* fetchRecord(s, f, entry)
    }
  }
  // Ids resolved before (a discovery PMCID or DOI idconv mapped earlier): their records gain the discovery ranks.
  for (const id of ids) {
    const mapped = fresh.includes(id) || kind === "pmid" ? undefined : s.seen.get(seenKey(kind, id))
    if (mapped !== undefined && mapped !== null) attach(addRecord(s, mapped, "discovery"), origins.get(id) ?? [])
  }
}

/** One mapped PMID: its PMC metadata (licence, retraction, identifiers), then under an allowlisted licence its XML. */
function* fetchRecord(s: PlanState, f: RecordFacts, entry: Extract<IdconvEntry, { mapped: true }>): Plan<void> {
  f.pmcid = entry.pmcid
  f.pmc_version = entry.version
  f.doi = entry.doi
  const early = identifierConflict(f.pmid, f.stated)
  if (early !== null) return unavailable(f, "identifier_conflict", early)
  const meta = yield* request(s, "pmc_metadata", s.urls.pmcMetadata(entry.pmcid, entry.version), [`${entry.pmcid}.${entry.version}`], s.o.json_bytes_max)
  if (meta.got.bytes === null) {
    // A 404 means the version is not in the PMC Article Datasets: its licence is unknown (contract, record state).
    if (meta.got.state === "inaccessible" && meta.got.http_status === 404) return unavailable(f, "licence_not_allowlisted", "pmc_metadata 404")
    return requestFailed(f, meta.got, undefined)
  }
  const parsed = MetadataSchema.safeParse(parseJsonBytes(meta.got.bytes))
  if (!parsed.success) {
    s.refined.set(meta.index, `bad_response: pmc_metadata schema${issueText(parsed.error)}`)
    return requestFailed(f, meta.got, s.refined.get(meta.index))
  }
  const m = parsed.data
  f.pmc_retracted = m.is_retracted ?? null
  f.stated.push({ source: "pmc_metadata", pmid: m.pmid === null || m.pmid === undefined ? null : String(m.pmid), pmcid: m.pmcid, doi: m.doi ?? null })
  f.licence = { code: m.license_code ?? null, allowlisted: isAllowlisted(m.license_code ?? null) }
  if (f.doi === null && m.doi !== null && m.doi !== undefined) f.doi = m.doi
  const conflict = m.version === entry.version ? identifierConflict(f.pmid, f.stated) : `pmc_version: idconv ${entry.version} vs pmc_metadata ${m.version}`
  if (conflict !== null) return unavailable(f, "identifier_conflict", conflict)
  if (!f.licence.allowlisted) return unavailable(f, "licence_not_allowlisted", f.licence.code === null ? "no license_code" : `license_code ${quote(f.licence.code)}`)
  const xml = yield* request(s, "efetch", s.urls.efetch(f.pmid), [f.pmid], s.o.xml_bytes_max)
  if (xml.got.bytes === null) return requestFailed(f, xml.got, undefined)
  f.artifact = { sha256: sha256Bytes(xml.got.bytes), bytes: xml.got.bytes.byteLength }
  readRecordXml(f, xml.got.bytes, s.o)
}

/** The record's XML parsed under the parser rules and the field caps, its identifiers cross-checked, and its Entrez date against the cutoff. */
function readRecordXml(f: RecordFacts, bytes: Uint8Array, o: LiteratureOptions): void {
  let articles: PubmedArticle[]
  try {
    articles = parseRecordXml(bytes, o)
  } catch (error) {
    if (!(error instanceof PubmedXmlError)) throw error
    return unavailable(f, error.kind === "over_cap" ? "passage_cap" : "malformed_xml", error.message)
  }
  if (articles.length !== 1) return unavailable(f, "malformed_xml", `structure: ${articles.length} PubmedArticle elements, 1 asked`)
  const a = articles[0]
  const over = fieldCapProblem(a)
  if (over !== null) return unavailable(f, "passage_cap", over)
  f.article = a
  const ids = (type: string) => a.article_ids.filter((id) => id.id_type === type).map((id) => id.value)
  const [pubmed, pmcs, dois] = [ids("pubmed"), ids("pmc"), ids("doi")]
  f.stated.push({ source: "pubmed_xml", pmid: a.pmid, pmcid: pmcs[0] ?? null, doi: dois[0] ?? null })
  const lineage = lineageCapProblem(a)
  if (lineage !== null) {
    f.lineage_capped = true
    return unavailable(f, "lineage_cap", lineage)
  }
  if (pubmed.length !== 1 || pubmed[0] !== a.pmid) return unavailable(f, "identifier_conflict", "pmid: MedlineCitation/PMID is not the one ArticleId pubmed")
  if (new Set(pmcs).size > 1 || new Set(dois.map(doiKey)).size > 1) return unavailable(f, "identifier_conflict", "ArticleIdList states two PMCIDs or two DOIs")
  const conflict = identifierConflict(f.pmid, f.stated)
  if (conflict !== null) return unavailable(f, "identifier_conflict", conflict)
  if (f.doi === null && dois.length > 0) f.doi = dois[0]
  const entrez = a.history.find((h) => h.pub_status === "entrez")
  if (entrez === undefined) return unavailable(f, "malformed_xml", "structure: History has no entrez date")
  f.first_available = `${entrez.year}-${entrez.month.padStart(2, "0")}-${entrez.day.padStart(2, "0")}`
  if (f.first_available > o.cutoff) return unavailable(f, "after_cutoff", `entrez ${f.first_available} > cutoff ${o.cutoff}`)
  f.state = "available"
}

/** The first field the trace keeps that is over its cap (short codes, free text, kept ArticleIds, publication types). */
function fieldCapProblem(a: PubmedArticle): string | null {
  const codes: [string, string | null][] = [
    ["MedlineCitation/PMID", a.pmid],
    ["PMID Version", a.pmid_version],
    ["MedlineCitation Status", a.medline_status],
    ["PublicationStatus", a.publication_status],
    ...a.publication_types.map((t): [string, string] => ["PublicationType", t]),
    ...a.passages.flatMap((p): [string, string | null][] => [
      ["Label", p.label],
      ["NlmCategory", p.nlm_category],
      ["OtherAbstract Type", p.other?.type ?? null],
      ["OtherAbstract Language", p.other?.language ?? null],
      ...p.markup.map((m): [string, string] => ["an inline tag name", m.tag]),
    ]),
  ]
  const code = codes.find(([, v]) => v !== null && v.length > LIT_CODE_CHARS_MAX)
  if (code !== undefined) return `over_cap: ${code[0]} over ${LIT_CODE_CHARS_MAX} characters`
  if (a.copyright !== null && a.copyright.length > LIT_TEXT_CHARS_MAX) return `over_cap: CopyrightInformation over ${LIT_TEXT_CHARS_MAX} characters`
  const kept = a.article_ids.filter((id) => id.id_type === "pmc" || id.id_type === "doi")
  if (kept.some((id) => id.value.length > LIT_DOI_CHARS_MAX)) return `over_cap: an ArticleId over ${LIT_DOI_CHARS_MAX} characters`
  if (a.publication_types.length > LIT_PUBLICATION_TYPES_PER_RECORD_MAX) return `over_cap: more than ${LIT_PUBLICATION_TYPES_PER_RECORD_MAX} publication types`
  return null
}

/** Why the record's lineage is over its caps (links, their fields, registry ids), or null. */
function lineageCapProblem(a: PubmedArticle): string | null {
  const links = a.comments_corrections
  if (links.length > LIT_LINKS_PER_RECORD_MAX) return `more than ${LIT_LINKS_PER_RECORD_MAX} CommentsCorrections`
  if (links.some((l) => l.ref_type.length > LIT_CODE_CHARS_MAX || (l.pmid?.length ?? 0) > LIT_CODE_CHARS_MAX)) return `a CommentsCorrections RefType or PMID over ${LIT_CODE_CHARS_MAX} characters`
  if (links.some((l) => (l.ref_source?.length ?? 0) > LIT_TEXT_CHARS_MAX)) return `a CommentsCorrections RefSource over ${LIT_TEXT_CHARS_MAX} characters`
  if (registryIds(a).length > LIT_REGISTRY_IDS_PER_RECORD_MAX) return `more than ${LIT_REGISTRY_IDS_PER_RECORD_MAX} ClinicalTrials.gov ids`
  return null
}

/** The record's distinct ClinicalTrials.gov ids, sorted. */
const registryIds = (a: PubmedArticle) =>
  [...new Set(a.databanks.filter((b) => b.name === "ClinicalTrials.gov").flatMap((b) => b.accession_numbers.filter((n) => NCT_ID.test(n))))].sort()

/** One record's XML under the trace's caps: the one parse both the build and the read run (I1, I8). */
function parseRecordXml(bytes: Uint8Array, o: LiteratureOptions): PubmedArticle[] {
  return parsePubmedArticleSet(bytes, {
    bytesMax: o.xml_bytes_max,
    articlesMax: 1,
    passagesMax: o.passages_per_record_max,
    passageCharsMax: o.passage_chars_max,
    markupSpansMax: LIT_MARKUP_SPANS_PER_RECORD_MAX,
  })
}

/** The discovery results' identifiers by kind (first appearance, a DOI deduplicated by doiKey), with the results naming each. */
function discoveryIds(results: { rank: number; url: string }[], s: PlanState): { kind: IdKind; ids: string[]; origins: Map<string, Origin[]> }[] {
  const out = (["pmid", "pmcid", "doi"] as const).map((kind) => ({ kind, ids: [] as string[], origins: new Map<string, Origin[]>() }))
  for (const r of results) {
    const id = identifierFromUrl(r.url)
    if (id === null) {
      s.dropped.push({ identifier: null, url: r.url, reason: "no_identifier", detail: `discovery rank ${r.rank}: not a PubMed, PMC, Europe PMC or doi.org URL` })
      continue
    }
    const group = out.find((g) => g.kind === id.kind)
    assert(group !== undefined, "discoveryIds: an identifier kind without a group")
    const first = group.ids.find((v) => seenKey(id.kind, v) === seenKey(id.kind, id.value)) ?? id.value
    if (first === id.value && !group.origins.has(first)) group.ids.push(first)
    group.origins.set(first, [...(group.origins.get(first) ?? []), { rank: r.rank, url: r.url, kind: id.kind, value: id.value }])
  }
  return out
}

/**
 * The trace's requests, decided one at a time from the responses before them: the search, then the resolution of its
 * PMIDs; on a gap (a completed search with no available record) the discovery call and the resolution of the
 * identifiers its URLs name. Pure: lib/pubmed.ts answers it live, the build answers it from a capture.
 */
export function* literaturePlan(o: LiteratureOptions): Plan<PlanResult> {
  const s: PlanState = { o, urls: pubmedUrls(o), index: 0, refined: new Map(), records: new Map(), dropped: [], seen: new Map() }
  const { search, ids } = yield* runSearch(s)
  for (const id of ids) addRecord(s, id, "search")
  yield* resolve(s, "pmid", ids.filter((id) => s.records.get(id)?.state === "pending"), new Map())
  const completed = search.state === "matches" || search.state === "zero_matches" || search.state === "incomplete"
  const none = { reason: null, query: null, retrieved_at: null, response_sha256: null, results: [] }
  let discovery: CaptureDiscovery
  if (!completed) discovery = { ...none, state: "not_run", reason: `search_${search.state}` }
  else if ([...s.records.values()].some((f) => f.state === "available")) discovery = { ...none, state: "not_needed" }
  else if (o.query.discovery === null) discovery = { ...none, state: "not_run", reason: "no_discovery_query" }
  else {
    const query = o.query.discovery
    const answer = yield { kind: "discover", query }
    assert(!("url" in answer), "literaturePlan: a discovery answered with a request")
    if (answer.state === "used") {
      const { retrieved_at, response_sha256, results } = answer.result
      discovery = { state: "used", reason: null, query, retrieved_at, response_sha256, results }
      for (const group of discoveryIds(results, s)) {
        if (group.kind === "pmid") for (const id of group.ids) attach(addRecord(s, id, "discovery"), group.origins.get(id) ?? [])
        const ask = group.kind === "pmid" ? group.ids.filter((id) => s.records.get(id)?.state === "pending") : group.ids
        yield* resolve(s, group.kind, ask, group.origins)
      }
    } else discovery = { ...none, state: answer.state, reason: answer.reason, query: answer.state === "failed" ? query : null }
  }
  // Statements added after a record was settled (a later discovery link) are checked too.
  for (const f of s.records.values()) {
    assert(f.state !== "pending", "literaturePlan: a record left pending")
    const conflict = f.state === "available" ? identifierConflict(f.pmid, f.stated) : null
    if (conflict !== null) {
      f.state = "pending"
      unavailable(f, "identifier_conflict", conflict)
    }
  }
  return { search, discovery, records: s.records, dropped: s.dropped, refined: s.refined }
}

// ---------- caller input ----------

const nonBlank = (s: string) => s.trim() !== ""
const ClaimInputSchema = z.strictObject({
  text: storableText.min(1).max(CLAIM_TEXT_CHARS_MAX).refine(nonBlank, "blank"),
  subject: z.strictObject({
    drug_name: storableText.min(1).max(200).refine(nonBlank, "blank"),
    relation: z.enum(["candidate", "analogue"]),
    basis: storableText.min(1).max(CLAIM_TEXT_CHARS_MAX).nullable(),
  }),
  disease: z.strictObject({ mondo_id: z.string().regex(/^MONDO:\d{7}$/), name: storableText.min(1).max(200) }),
})
const TermsInputSchema = z
  .array(
    z.strictObject({
      source: z.enum(["ncbi_eutils", "pmc_cloud", "exa"]),
      licence: storableText.min(1).max(100),
      url: storableText.min(1).max(512),
      attribution: storableText.min(1).max(500),
    })
  )
  .min(2)
  .max(3)
const CapturedRequestSchema = z.strictObject({
  kind: z.enum(["esearch", "idconv", "pmc_metadata", "efetch"]),
  url: z.string(),
  ids: z.array(z.string()),
  state: z.enum(["fetched", "timeout", "inaccessible", "oversized", "not_requested"]),
  reason: storableText.nullable(),
  attempts: z.number().int().nonnegative(),
  http_status: z.number().int().min(100).max(599).nullable(),
  retrieved_at: z.iso.datetime({ offset: true }).nullable(),
  bytes: z.instanceof(Uint8Array).nullable(),
})
const CaptureDiscoverySchema = z.strictObject({
  state: z.enum(["not_needed", "not_run", "used", "failed"]),
  reason: storableText
    .min(1)
    .max(200)
    .refine((s) => !hasControlChar(s), "a control character")
    .nullable(),
  query: z.string().nullable(),
  retrieved_at: z.iso.datetime({ offset: true }).nullable(),
  response_sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  // Each URL is checked against isDiscoveryUrl in discoveryAnswer (lib/pubmed.ts's values are not read at module load).
  results: z.array(z.strictObject({ rank: z.number().int().min(1), url: storableText.min(1) })),
})
const CaptureSchema = z.strictObject({ options: z.unknown(), requests: z.array(CapturedRequestSchema), discovery: CaptureDiscoverySchema })
const JudgeInputSchema = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("not_configured"), provider: z.null(), model: z.null(), family: z.null(), effort: z.null(), prompt_sha256: z.null() }),
  z.strictObject({
    state: z.enum(["used", "failed"]),
    provider: z.enum(["openai", "anthropic", "google"]),
    model: storableText.min(1).max(200),
    family: storableText.min(1).max(100),
    effort: storableText.min(1).max(100),
    prompt_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
])
const ProposalInputSchema = z.strictObject({
  pmid: z.string(),
  passages: z.array(z.number().int().nonnegative()),
  reply: storableText.nullable(),
  tokens: z.strictObject({ input: z.number().int().nonnegative(), output: z.number().int().nonnegative() }).nullable(),
  retrieved_at: z.iso.datetime({ offset: true }).nullable(),
  verdicts: z.array(VerdictSchema).nullable(),
  failure: storableText.min(1).max(LIT_FAILURE_CHARS_MAX).nullable(),
})
const ConfirmationInputSchema = z.strictObject({
  pmid: z.string(),
  passage_index: z.number().int().nonnegative(),
  verdict: z.enum(["entails", "does_not_entail"]),
  reason: storableText.min(1).max(LIT_VERDICT_REASON_CHARS_MAX).refine(nonBlank, "blank"),
  confirmed_by: PinSchema,
})
/** The 008c stop words, and `halt_failed` (010c1): the capture stopped itself because it could not read the run's status; the run was not stopped. */
const STOP_WORDS = new Set(["cancelled", "deadline", "approval_required", "budget_exhausted", "halt_failed"])
const FAILURE_KINDS = new Set(["timeout", "connection", "rate_limited", "quota", "auth", "server", "conflict", "client", "bad_response", "not_found"])
const NOT_RUN_STEP_REASONS = /^(deadline|bytes_cap|discover_not_injected|stopped: (cancelled|deadline|approval_required|budget_exhausted|halt_failed))$/

const refuse = (where: string, rule: string) => new LiteratureRecordError("invalid", `${where}: ${rule}`)

/** Why a request's fields contradict its state or the options, or null when they agree. */
function requestProblem(r: LiteratureRequest, o: LiteratureOptions): string | null {
  const fetched = r.state === "fetched"
  if (fetched !== (r.reason === null) || fetched !== (r.bytes !== null) || fetched !== (r.retrieved_at !== null)) {
    return "reason, bytes and retrieved_at must be null exactly when the state is not fetched"
  }
  if (fetched && r.http_status !== 200) return "a fetched request has http_status 200"
  const reason = r.reason ?? ""
  if (r.attempts === 0 && r.state !== "not_requested") return "a request with no attempt is not_requested"
  // A halt seen after a failed attempt ends the request not_requested, keeping its attempts and last status.
  if (r.state === "not_requested" && r.attempts > 0 && !reason.startsWith("stopped: ")) return "only a stopped request keeps attempts while not_requested"
  if (r.state === "not_requested" && r.attempts === 0 && r.http_status !== null) return "a request never attempted has no http_status"
  if (r.attempts > o.attempts_max) return "attempts exceed attempts_max"
  switch (r.state) {
    case "timeout":
      return reason === "attempt_timeout" || reason === "deadline" ? null : "a timeout's reason is attempt_timeout or deadline"
    case "inaccessible": {
      // The recorder's wording for a failed status (scripts/record-010b.ts, the committed fixture's PMC metadata 404).
      if (r.http_status !== null && reason === `http ${r.http_status}`) return null
      const colon = reason.indexOf(": ")
      const detail = reason.slice(colon + 2)
      const ok =
        colon > 0 && FAILURE_KINDS.has(reason.slice(0, colon)) && detail.length > 0 && detail.length <= LIT_REASON_DETAIL_CHARS_MAX && !hasControlChar(detail)
      return ok ? null : "an inaccessible reason is `<failure kind>: <detail>` or `http <status>`"
    }
    case "oversized":
      return /^(\d+ bytes > \d+|over \d+ bytes)$/.test(reason) ? null : "an oversized reason is `<n> bytes > <max>` or `over <max> bytes`"
    case "not_requested": {
      const ok = reason === "deadline" || reason === "bytes_cap" || (reason.startsWith("stopped: ") && STOP_WORDS.has(reason.slice("stopped: ".length)))
      return ok ? null : "a not_requested reason is bytes_cap, deadline or `stopped: <word>`"
    }
    case "fetched":
      return null
  }
}

/** A request that ended the trace: no request after it may make an attempt (I5). */
const endsTrace = (r: LiteratureRequest) =>
  (r.state === "not_requested" && (r.reason === "deadline" || r.reason === "bytes_cap" || r.reason?.startsWith("stopped: "))) ||
  (r.state === "timeout" && r.reason === "deadline")

/**
 * The pair checks across requests (I5): no attempt after a stop; bodies within trace_artifact_bytes_max, and
 * bytes_cap only where the next body might not have fitted; every retrieval within deadline_ms of the first;
 * attempts within calls_max.
 */
function checkSequence(requests: LiteratureRequest[], o: LiteratureOptions, discovery: CaptureDiscovery): void {
  let stopped = false
  let received = 0
  const times: number[] = discovery.retrieved_at === null ? [] : [Date.parse(discovery.retrieved_at)]
  for (const [n, r] of requests.entries()) {
    if (stopped && r.attempts > 0) throw refuse(`capture.requests[${n}]`, "an attempt after the trace stopped")
    // Only the request that stopped the trace is checked: every later one keeps its reason, whatever its own cap.
    const max = r.kind === "efetch" ? o.xml_bytes_max : o.json_bytes_max
    if (!stopped && r.reason === "bytes_cap" && received + max <= o.trace_artifact_bytes_max) {
      throw refuse(`capture.requests[${n}]`, "bytes_cap before the bodies received could reach trace_artifact_bytes_max")
    }
    stopped ||= endsTrace(r)
    received += r.bytes?.byteLength ?? 0
    if (r.retrieved_at !== null) times.push(Date.parse(r.retrieved_at))
  }
  if (received > o.trace_artifact_bytes_max) throw refuse("capture.requests", `${received} body bytes > trace_artifact_bytes_max`)
  if (times.length > 0 && Math.max(...times) - Math.min(...times) > o.deadline_ms) throw refuse("capture.requests", "retrieved_at values spread over more than deadline_ms")
  const attempts = requests.reduce((sum, r) => sum + r.attempts, 0)
  if (attempts > LIT_REQUESTS_MAX * o.attempts_max) throw refuse("capture.requests", "attempts exceed calls_max")
}

/** The answer a capture gives to the plan's discovery step. */
function discoveryAnswer(d: CaptureDiscovery, o: LiteratureOptions): DiscoveryAnswer {
  switch (d.state) {
    case "used": {
      if (d.retrieved_at === null || d.response_sha256 === null) throw refuse("capture.discovery", "a used discovery has retrieved_at and response_sha256")
      if (d.results.length > o.discovery_results_max) throw refuse("capture.discovery", "more results than discovery_results_max")
      if (d.results.some((r, i) => r.rank !== i + 1)) throw refuse("capture.discovery", "ranks are not 1..n in order")
      if (d.results.some((r) => !isDiscoveryUrl(r.url))) throw refuse("capture.discovery", `a result URL that is not printable ASCII of at most ${LIT_URL_CHARS_MAX} characters`)
      return { state: "used", result: { retrieved_at: d.retrieved_at, response_sha256: d.response_sha256, results: d.results } }
    }
    case "failed":
      if (d.reason === null) throw refuse("capture.discovery", "a failed discovery has a reason")
      return { state: "failed", reason: d.reason }
    case "not_run":
      if (d.reason === null || !NOT_RUN_STEP_REASONS.test(d.reason)) throw refuse("capture.discovery", "the plan reached discovery: not_run only for a stop or no discover function")
      return { state: "not_run", reason: d.reason }
    case "not_needed":
      throw refuse("capture.discovery", "not_needed, but the plan found a gap")
  }
}

/** The plan answered from the capture: each captured request must be exactly the one the plan asks for next. */
function replayPlan(o: LiteratureOptions, requests: LiteratureRequest[], discovery: CaptureDiscovery): PlanResult {
  const plan = literaturePlan(o)
  let n = 0
  let step = plan.next()
  // Bounded: one step per captured request plus one discovery; a longer plan is refused below.
  while (step.done !== true) {
    const want = step.value
    if (want.kind === "discover") {
      step = plan.next(discoveryAnswer(discovery, o))
      continue
    }
    const r = requests.at(n)
    const w = want.request
    if (r === undefined) throw refuse(`capture.requests[${n}]`, `missing: the plan asks for a ${w.kind} request`)
    if (r.kind !== w.kind || r.url !== w.url || canonicalJson(r.ids) !== canonicalJson(w.ids)) throw refuse(`capture.requests[${n}]`, `not the plan's ${w.kind} request`)
    if (r.bytes !== null && r.bytes.byteLength > w.bytesMax) throw refuse(`capture.requests[${n}]`, "bytes exceed the request's cap")
    n++
    step = plan.next(r)
  }
  if (n !== requests.length) throw refuse(`capture.requests[${n}]`, "a request the plan does not ask for")
  if (canonicalJson(step.value.discovery) !== canonicalJson(discovery)) throw refuse("capture.discovery", "not what the plan derives from the requests")
  return step.value
}

// ---------- the build ----------

const SUPERSEDED_BY = new Set(["UpdateIn", "RepublishedIn", "CorrectedandRepublishedIn", "RetractedandRepublishedIn"])
const RETRACTION_IN = new Set(["RetractionIn", "RetractedandRepublishedIn"])
const NOTICE_TYPES = new Set(["Retraction of Publication", "Published Erratum", "Expression of Concern"])
/** CommentsCorrections types that join two records of one work (D9). */
const SAME_WORK = new Set([
  "UpdateOf",
  "UpdateIn",
  "RepublishedFrom",
  "RepublishedIn",
  "ReprintOf",
  "ReprintIn",
  "CorrectedandRepublishedFrom",
  "CorrectedandRepublishedIn",
  "RetractedandRepublishedFrom",
  "RetractedandRepublishedIn",
])

/**
 * Lineage from the record's own XML and its PMC metadata, whatever the record's state; one source suffices for a
 * retraction. `capped` (over a lineage cap): the retraction flags and notice are read and kept, the links are not.
 */
function lineageOf(a: PubmedArticle | null, pmcRetracted: boolean | null, capped: boolean): RecordV1["lineage"] {
  const all = a?.comments_corrections ?? []
  const links = capped ? [] : all
  const targets = (types: Set<string>) => links.filter((l) => types.has(l.ref_type)).map((l) => ({ ref_type: l.ref_type, pmid: l.pmid }))
  const by: z.output<typeof RetractionSourceSchema>[] = []
  const silent: z.output<typeof RetractionSourceSchema>[] = []
  if (a !== null) {
    ;(a.publication_types.includes("Retracted Publication") ? by : silent).push("pubmed_publication_type")
    ;(all.some((l) => RETRACTION_IN.has(l.ref_type)) ? by : silent).push("pubmed_retraction_in")
  }
  if (pmcRetracted !== null) (pmcRetracted ? by : silent).push("pmc_is_retracted")
  return {
    retracted: by.length > 0 ? { by, silent } : null,
    superseded_by: targets(SUPERSEDED_BY),
    corrected_by: targets(new Set(["ErratumIn"])),
    concern: targets(new Set(["ExpressionOfConcernIn"])),
    notice: a?.publication_types.some((t) => NOTICE_TYPES.has(t)) ?? false,
    links,
    registry_ids: a === null || capped ? [] : registryIds(a),
  }
}

const passageSha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex")

/** The stored form of one record, and its passages' text (available records only; never copied into the trace). */
function recordOf(f: RecordFacts): { record: RecordV1; texts: string[] } {
  const a = f.article
  const available = f.state === "available"
  assert(available === (f.reason === null), "recordOf: a reason exactly when unavailable")
  const passages = available && a !== null ? a.passages : []
  const record: RecordV1 = {
    pmid: f.pmid,
    pmid_version: a?.pmid_version ?? null,
    found_by: (["search", "discovery"] as const).filter((b) => f.found_by.has(b)),
    discovery_ranks: [...f.discovery_ranks].sort((x, y) => x - y),
    ids: { pmcid: f.pmcid, pmc_version: f.pmc_version, doi: f.doi, stated: f.stated },
    licence: f.licence,
    state: available ? "available" : "unavailable",
    reason: f.reason,
    detail: f.detail,
    artifact: f.artifact,
    first_available: f.first_available,
    status: { medline_status: a?.medline_status ?? null, publication_status: a?.publication_status ?? null, publication_types: a?.publication_types ?? [] },
    copyright: a?.copyright ?? null,
    lineage: lineageOf(a, f.pmc_retracted, f.lineage_capped),
    passages: passages.map(({ text, ...p }): PassageV1 => ({ ...p, chars: text.length, sha256: passageSha(text) })),
  }
  return { record, texts: passages.map((p) => p.text) }
}

/**
 * A record reduced to fit the trace's byte budget (`unavailable: trace_cap`): identifiers, licence, artifact and
 * retraction flags kept; passages, links, status and copyright not.
 */
function reducedOf(r: RecordV1): RecordV1 {
  return {
    ...r,
    pmid_version: null,
    state: "unavailable",
    reason: "trace_cap",
    detail: r.reason === null ? "trace byte budget" : `trace byte budget (was ${r.reason})`,
    status: { medline_status: null, publication_status: null, publication_types: [] },
    copyright: null,
    lineage: { retracted: r.lineage.retracted, superseded_by: [], corrected_by: [], concern: [], notice: r.lineage.notice, links: [], registry_ids: [] },
    passages: [],
  }
}

/**
 * The records laid out against LIT_CAPTURE_BYTES_MAX in PMID order: all of them whole when the capture's part fits;
 * else each reduced, then each restored whole, in PMID order, when the part still fits (the floor fits by a module
 * assert in lib/pubmed.ts). Deterministic: the read re-derives the same layout.
 */
function layout(part: object, whole: RecordV1[]): { records: RecordV1[]; studies: StudyV1[] } {
  const size = (records: RecordV1[]) => Buffer.byteLength(canonicalJson({ ...part, records, studies: studiesOf(records) }), "utf8")
  if (size(whole) <= LIT_CAPTURE_BYTES_MAX) return { records: whole, studies: studiesOf(whole) }
  let records = whole.map(reducedOf)
  assert(size(records) <= LIT_CAPTURE_BYTES_MAX, "layout: the capture's floor exceeds LIT_CAPTURE_BYTES_MAX")
  // Bounded: one trial per record (at most records_max).
  for (const [n, r] of whole.entries()) {
    const trial = records.map((x, i) => (i === n ? r : x))
    if (size(trial) <= LIT_CAPTURE_BYTES_MAX) records = trial
  }
  return { records, studies: studiesOf(records) }
}

/** Records joined by a shared ClinicalTrials.gov id or a same-work link between two records of the trace (D9). */
function studiesOf(records: RecordV1[]): StudyV1[] {
  const parent = new Map(records.map((r) => [r.pmid, r.pmid]))
  const root = (p: string): string => {
    let at = p
    // Bounded: each step moves to a parent; at most records.length steps.
    for (let n = 0; parent.get(at) !== at && n <= records.length; n++) at = parent.get(at) ?? at
    return at
  }
  const union = (a: string, b: string) => parent.set(root(b), root(a))
  const joins: StudyV1["joined_by"] = []
  const nct = new Map<string, string[]>()
  for (const r of records) for (const id of r.lineage.registry_ids) nct.set(id, [...(nct.get(id) ?? []), r.pmid])
  for (const [id, pmids] of nct) {
    if (pmids.length < 2) continue
    joins.push({ kind: "nct", value: id, pmids: [...pmids].sort(byPmid) })
    for (const p of pmids) union(pmids[0], p)
  }
  for (const r of records) {
    for (const l of r.lineage.links) {
      if (!SAME_WORK.has(l.ref_type) || l.pmid === null || l.pmid === r.pmid || !parent.has(l.pmid)) continue
      joins.push({ kind: "lineage", value: l.ref_type, pmids: [r.pmid, l.pmid].sort(byPmid) })
      union(r.pmid, l.pmid)
    }
  }
  const groups = new Map<string, RecordV1[]>()
  for (const r of records) groups.set(root(r.pmid), [...(groups.get(root(r.pmid)) ?? []), r])
  return [...groups.values()]
    .map((group) => {
      const pmids = group.map((r) => r.pmid).sort(byPmid)
      const ncts = group.flatMap((r) => r.lineage.registry_ids).sort()
      const study_key = ncts.length > 0 ? `nct:${ncts[0]}` : `pmid:${pmids[0]}`
      return { study_key, pmids, joined_by: joins.filter((j) => pmids.includes(j.pmids[0])) }
    })
    .sort((a, b) => (a.study_key < b.study_key ? -1 : a.study_key > b.study_key ? 1 : 0))
}

/** A record that never substantiates: retracted, superseded, under concern or itself a notice (a correction does not exclude). */
export const excluded = (r: RecordV1) => r.lineage.retracted !== null || r.lineage.superseded_by.length > 0 || r.lineage.concern.length > 0 || r.lineage.notice

/**
 * The claim's resolution, from confirmations only (D8; re-derived on read). linked: a substantiating record; else
 * pending_review while a passage of a non-excluded available record has no confirmation; else unresolved with the
 * first reason that holds (Amendments 2026-12-11: 2, 3). A proposal is never read here.
 */
export function resolutionOf(records: RecordV1[], studies: StudyV1[], confirmations: ConfirmationV1[], search: SearchV1, discovery: { state: LiteratureTraceV1["discovery"]["state"] }): ResolutionV1 {
  const available = records.filter((r) => r.state === "available")
  const entails = confirmations.filter((c) => c.verdict === "entails")
  const substantiating = available.filter((r) => !excluded(r) && entails.some((c) => c.pmid === r.pmid))
  if (substantiating.length > 0) {
    const pmids = new Set(substantiating.map((r) => r.pmid))
    const keys = new Set(studies.filter((st) => st.pmids.some((p) => pmids.has(p))).map((st) => st.study_key))
    const cites = entails.filter((c) => pmids.has(c.pmid)).map(({ pmid, passage_index }) => ({ pmid, passage_index }))
    return { state: "linked", reason: null, cites, independent_observations: keys.size }
  }
  const confirmed = new Set(confirmations.map((c) => `${c.pmid}:${c.passage_index}`))
  const unreviewed = available.some((r) => !excluded(r) && r.passages.some((p) => !confirmed.has(`${r.pmid}:${p.index}`)))
  const completed = search.state === "matches" || search.state === "zero_matches" || search.state === "incomplete"
  let reason: string
  if (!completed && records.length === 0) reason = "search_not_completed"
  else if (records.length === 0 && (discovery.state === "failed" || discovery.state === "not_run")) reason = "discovery_not_completed"
  else if (records.length === 0) reason = "no_record_found"
  else if (available.length === 0) reason = "no_available_record"
  else if (unreviewed) return { state: "pending_review", reason: null, cites: [], independent_observations: null }
  else if (entails.length > 0) reason = "entailing_records_excluded"
  else reason = "no_entailing_passage"
  return { state: "unresolved", reason, cites: [], independent_observations: 0 }
}

interface Replayed {
  options: LiteratureOptions
  calls_max: number
  requests: RequestV1[]
  artifacts: Map<string, { content: Uint8Array; mediaType: string }>
  search: SearchV1
  discovery: LiteratureTraceV1["discovery"]
  records: RecordV1[]
  texts: Map<string, string[]>
  studies: StudyV1[]
  dropped: DroppedV1[]
}

/** A capture validated and replayed through the plan: requests, records, studies and dropped data, as stored. */
function replay(capture: unknown): Replayed {
  const shape = CaptureSchema.safeParse(capture)
  if (!shape.success) throw new LiteratureRecordError("invalid", `capture${issueText(shape.error)}`)
  const o = checkLiteratureOptions(shape.data.options, true)
  const { requests, discovery } = shape.data
  for (const [n, r] of requests.entries()) {
    const problem = requestProblem(r, o)
    if (problem !== null) throw refuse(`capture.requests[${n}]`, problem)
  }
  checkSequence(requests, o, discovery)
  const plan = replayPlan(o, requests, discovery)
  const artifacts = new Map<string, { content: Uint8Array; mediaType: string }>()
  const stored = requests.map((r, n): RequestV1 => {
    let artifact: RequestV1["artifact"] = null
    if (r.bytes !== null) {
      artifact = { sha256: sha256Bytes(r.bytes), bytes: r.bytes.byteLength }
      artifacts.set(artifact.sha256, { content: r.bytes, mediaType: r.kind === "efetch" ? "application/xml" : "application/json" })
    }
    const refined = plan.refined.get(n)
    const { kind, url, ids, attempts, http_status, retrieved_at } = r
    return { kind, url, ids, state: refined === undefined ? r.state : "inaccessible", reason: refined ?? r.reason, attempts, http_status, retrieved_at, artifact }
  })
  const built = [...plan.records.values()].map(recordOf).sort((a, b) => byPmid(a.record.pmid, b.record.pmid))
  const results = discovery.results.map((r) => {
    const identifier = identifierFromUrl(r.url)
    return { ...r, identifier, reason: identifier === null ? "no_identifier" : null }
  })
  const part = { options: o, calls_max: LIT_REQUESTS_MAX * o.attempts_max, requests: stored, search: plan.search, discovery: { ...plan.discovery, results }, dropped: plan.dropped }
  const { records, studies } = layout(part, built.map((b) => b.record))
  // Passage text only for records laid out whole and available.
  const texts = new Map(built.filter((b, n) => records[n].state === "available").map((b) => [b.record.pmid, b.texts]))
  return { ...part, artifacts, records, texts, studies }
}

/** A passage as the judge is sent it: kind, label, text and markup (only sup and sub spans are written back). */
export interface JudgedPassage {
  index: number
  kind: PassageV1["kind"]
  label: string | null
  text: string
  markup: PassageV1["markup"]
}

/** The available records of a capture, as laid out in its trace: what the judge is sent. */
export function availableRecords(capture: LiteratureCapture): { pmid: string; passages: JudgedPassage[] }[] {
  const r = replay(capture)
  return r.records
    .filter((rec) => rec.state === "available")
    .map((rec) => {
      const texts = r.texts.get(rec.pmid) ?? []
      return { pmid: rec.pmid, passages: rec.passages.map((p, i) => ({ index: p.index, kind: p.kind, label: p.label, text: texts[i], markup: p.markup })) }
    })
}

const tooLarge = (p: ProposalV1, chars: number): ProposalV1 => ({ ...p, reply: null, tokens: null, retrieved_at: null, verdicts: null, failure: `reply_too_large: ${chars}` })

/**
 * The proposals laid out against LIT_PROPOSALS_BYTES_MAX in PMID order: a reply over LIT_JUDGE_REPLY_CHARS_MAX, or
 * one that would pass the budget, is not stored (`reply_too_large: <chars>`). Proposals without a reply always fit
 * (a module assert in lib/pubmed.ts), so the build never throws on a reply.
 */
export function fitProposals(proposals: ProposalV1[]): ProposalV1[] {
  let used = 2
  const out = proposals.map((p) => {
    let kept = p.reply !== null && p.reply.length > LIT_JUDGE_REPLY_CHARS_MAX ? tooLarge(p, p.reply.length) : p
    if (kept.reply !== null && used + Buffer.byteLength(canonicalJson(kept), "utf8") + 1 > LIT_PROPOSALS_BYTES_MAX) kept = tooLarge(p, kept.reply.length)
    used += Buffer.byteLength(canonicalJson(kept), "utf8") + 1
    return kept
  })
  assert(used <= LIT_PROPOSALS_BYTES_MAX + 1, "fitProposals: proposals without a reply exceed LIT_PROPOSALS_BYTES_MAX")
  return out
}

function checkClaim(claim: unknown): LiteratureClaim {
  const c = ClaimInputSchema.safeParse(claim)
  if (!c.success) throw new LiteratureRecordError("invalid", `claim${issueText(c.error)}`)
  // An analogue's evidence transfers only with a stated reason.
  if (c.data.subject.relation === "analogue" && c.data.subject.basis === null) throw refuse("claim.subject.basis", "an analogue subject states its basis")
  return c.data
}

function checkTerms(terms: unknown): LiteratureTerms[] {
  const t = TermsInputSchema.safeParse(terms)
  if (!t.success) throw new LiteratureRecordError("invalid", `terms${issueText(t.error)}`)
  const sources = t.data.map((x) => x.source)
  if (new Set(sources).size !== sources.length || !sources.includes("ncbi_eutils") || !sources.includes("pmc_cloud")) {
    throw refuse("terms", "one entry per source, ncbi_eutils and pmc_cloud included")
  }
  // Exa's terms cover no stored byte; the NCBI and PMC responses are stored, so their licence must be one their source allows.
  for (const x of t.data) if (x.source !== "exa" && !licenceAllowed(x.source, x.licence)) throw new LiteratureRecordError("restricted", `terms: licence not allowed for ${x.source}`)
  return t.data
}

/** The judge and its proposals: one per available record, in PMID order, each re-derived from its stored reply (I6). */
function checkProposals(judgeIn: unknown, proposalsIn: unknown, records: RecordV1[]): { judge: JudgeV1; proposals: ProposalV1[] } {
  const j = JudgeInputSchema.safeParse(judgeIn)
  if (!j.success) throw new LiteratureRecordError("invalid", `judge${issueText(j.error)}`)
  const p = z.array(ProposalInputSchema).safeParse(proposalsIn)
  if (!p.success) throw new LiteratureRecordError("invalid", `proposals${issueText(p.error)}`)
  const judge = j.data
  const proposals = p.data
  if (judge.state === "not_configured") {
    if (proposals.length > 0) throw refuse("proposals", "no proposal without a configured judge")
    return { judge, proposals }
  }
  const expected = records.filter((r) => r.state === "available")
  if (proposals.length !== expected.length) throw refuse("proposals", "one proposal per available record")
  for (const [n, pr] of proposals.entries()) {
    const where = `proposals[${n}]`
    const rec = expected[n]
    if (pr.pmid !== rec.pmid) throw refuse(where, "not the available records in PMID order")
    if (canonicalJson(pr.passages) !== canonicalJson(rec.passages.map((x) => x.index))) throw refuse(where, "passages are not every passage of the record")
    if (pr.reply === null) {
      // not_judged: a record past the judge's per-trace cap (010c D6) is sent nothing and stays pending_review.
      const known = /^(prompt_too_large: |call_failed: |stopped: |not_judged: |reply_too_large: \d+$)/.test(pr.failure ?? "") || pr.failure === "schema: reply is not storable text"
      if (pr.tokens !== null || pr.retrieved_at !== null || pr.verdicts !== null || !known) {
        throw refuse(where, "a proposal with no reply has only a prompt_too_large, call_failed, stopped, not_judged or reply_too_large failure")
      }
      continue
    }
    if (pr.retrieved_at === null) throw refuse(where, "a reply has its retrieved_at")
    const derived = verdictsOfReply(pr.reply, pr.passages)
    const agrees = "failure" in derived ? pr.verdicts === null && pr.failure === derived.failure : pr.failure === null && canonicalJson(pr.verdicts) === canonicalJson(derived.verdicts)
    if (!agrees) throw refuse(where, "verdicts and failure are not what the reply gives")
  }
  if (canonicalJson(fitProposals(proposals)) !== canonicalJson(proposals)) throw refuse("proposals", `a reply over ${LIT_JUDGE_REPLY_CHARS_MAX} characters or past the proposals' byte budget`)
  const failed = proposals.length > 0 && proposals.every((x) => x.failure !== null)
  if ((judge.state === "failed") !== failed) throw refuse("judge.state", "failed exactly when every proposal failed")
  return { judge, proposals }
}

/** Confirmations on passages of available records, at most one per passage, in PMID and passage order. */
function checkConfirmations(input: unknown, records: RecordV1[]): ConfirmationV1[] {
  const c = z.array(ConfirmationInputSchema).safeParse(input)
  if (!c.success) throw new LiteratureRecordError("invalid", `confirmations${issueText(c.error)}`)
  const seen = new Set<string>()
  for (const [n, x] of c.data.entries()) {
    const rec = records.find((r) => r.pmid === x.pmid && r.state === "available")
    if (rec === undefined || !rec.passages.some((p) => p.index === x.passage_index)) throw refuse(`confirmations[${n}]`, "no such passage of an available record")
    const key = `${x.pmid}:${x.passage_index}`
    if (seen.has(key)) throw refuse(`confirmations[${n}]`, "a passage confirmed twice")
    seen.add(key)
  }
  return [...c.data].sort((a, b) => byPmid(a.pmid, b.pmid) || a.passage_index - b.passage_index)
}

export interface LiteratureTraceInput {
  claim: LiteratureClaim
  judge: JudgeV1
  proposals: ProposalV1[]
  confirmations: { pmid: string; passage_index: number; verdict: "entails" | "does_not_entail"; reason: string; confirmed_by: Pin }[]
  terms: LiteratureTerms[]
}

interface Built {
  trace: LiteratureTraceV1
  artifacts: Replayed["artifacts"]
  texts: Replayed["texts"]
}

/** Caller input as unknown: the read rebuilds from stored rows through the same validation. */
function build(capture: unknown, input: { claim: unknown; judge: unknown; proposals: unknown; confirmations: unknown; terms: unknown }): Built {
  const claim = checkClaim(input.claim)
  const terms = checkTerms(input.terms)
  const r = replay(capture)
  const { judge, proposals } = checkProposals(input.judge, input.proposals, r.records)
  const confirmations = checkConfirmations(input.confirmations, r.records)
  for (const rec of r.records) {
    if (rec.state === "available") assert(rec.licence.allowlisted && rec.artifact !== null, "build: an available record without an allowlisted licence and its XML")
  }
  const trace: LiteratureTraceV1 = {
    schema_version: SCHEMA_VERSION,
    sources: SOURCES,
    claim,
    options: { ...r.options },
    calls_max: r.calls_max,
    terms,
    requests: r.requests,
    search: r.search,
    discovery: r.discovery,
    records: r.records,
    studies: r.studies,
    judge,
    proposals,
    confirmations,
    resolution: resolutionOf(r.records, r.studies, confirmations, r.search, r.discovery),
    dropped: r.dropped,
  }
  const bytes = Buffer.byteLength(canonicalJson(trace), "utf8")
  if (bytes > LIT_TRACE_BYTES_MAX) throw new LiteratureRecordError("over_cap", `trace: ${bytes} bytes > ${LIT_TRACE_BYTES_MAX}`)
  return { trace, artifacts: r.artifacts, texts: r.texts }
}

/**
 * The trace of a capture: pure, the same bytes for the same input. Throws LiteratureRecordError: `invalid` for a
 * capture, claim, judge, proposals, confirmations or terms it cannot accept (a confirmation on a missing record or
 * passage included); `restricted` for an NCBI or PMC licence its source does not allow (LICENCES_BY_SOURCE); `over_cap` past
 * LIT_TRACE_BYTES_MAX. Source content it cannot accept becomes a request or record state, never an exception.
 */
export function buildLiteratureTrace(capture: LiteratureCapture, input: LiteratureTraceInput): LiteratureTraceV1 {
  return build(capture, input).trace
}

// ---------- save ----------

/** The artifacts as JSON text for SQL, in sha256 order (two concurrent saves lock rows in one order); base64 across the driver. */
function artifactsSqlJson(artifacts: Built["artifacts"]): string {
  const sorted = [...artifacts.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return JSON.stringify(
    sorted.map(([sha, { content, mediaType }]) => ({
      sha256: sha,
      bytes: content.byteLength,
      media_type: mediaType,
      content: Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString("base64"),
    }))
  )
}

export interface SavedLiteratureTrace {
  traceId: string
  runId: string
  candidateId: string
  /** ISO, UTC, microseconds. */
  createdAt: string
  trace: LiteratureTraceV1
  traceSha256: string
  /** Every passage of every available record, with its text re-derived from the stored XML: PMID order, then index. */
  passages: { pmid: string; passage_index: number; text: string }[]
}

/** Every app-clock stamp in a trace: requests, discovery and judge replies. */
function latestStamp(trace: LiteratureTraceV1): string | null {
  const stamps = [
    ...trace.requests.map((r) => r.retrieved_at),
    trace.discovery.retrieved_at,
    ...trace.proposals.map((p) => p.retrieved_at),
  ].flatMap((s) => (s === null ? [] : [s]))
  return stamps.length === 0 ? null : stamps.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b))
}

/**
 * Save one trace for a saved candidate: the trace and every stored body, in one statement. Throws
 * LiteratureRecordError (nothing written): as buildLiteratureTrace; `invalid` when the claim's disease is not the
 * run's (its manifest's MONDO id and name), a `candidate` subject does not name the candidate's drug_name, or a
 * retrieved_at is after the save; `over_cap` past LIT_TRACES_PER_CANDIDATE_MAX. Null (nothing written) when the run
 * is not the caller's, the candidate is not in it, or an id is not a uuid. A replayed save returns the same id.
 */
export async function saveLiteratureTrace(
  db: Db,
  ownerId: string,
  runId: string,
  input: { candidateId: string; capture: LiteratureCapture; claim: LiteratureClaim; judge: JudgeV1; proposals: ProposalV1[]; confirmations: LiteratureTraceInput["confirmations"] }
): Promise<{ traceId: string } | null> {
  const { trace, artifacts } = build(input.capture, { ...input, terms: LITERATURE_TERMS })
  if (!isRunId(runId) || !isRunId(input.candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = input.candidateId.toLowerCase()
  const json = canonicalJson(trace)
  const hash = sha256(json)
  const latest = latestStamp(trace)
  const { disease, subject } = trace.claim
  const namesCandidate = subject.relation === "candidate"
  const candidateRow = sql`SELECT h.id, h.run_id, h.row ->> 'drug_name' AS drug_name,
      m.manifest #>> '{envelope,disease,mondo_id}' AS mondo_id, m.manifest #>> '{envelope,disease,name}' AS disease_name
    FROM candidate_hypotheses h JOIN run_manifests m ON m.id = h.manifest_id WHERE h.id = ${candidate} AND h.run_id = ${run}`
  // The app clock stamped retrieved_at; the database clock decides "after the save", allowing the stated skew.
  const retrievedOk = sql`(${latest}::timestamptz IS NULL OR ${latest}::timestamptz <= now() + ${LIT_CLOCK_SKEW_MS_MAX} * interval '1 millisecond')`
  const claimOk = sql`h.mondo_id = ${disease.mondo_id} AND h.disease_name = ${disease.name} AND (NOT ${namesCandidate}::boolean OR h.drug_name = ${subject.drug_name})`

  // One statement, so it is atomic on neon-http (no transactions) and PGlite alike: no candidate of the caller's run
  // matching the claim, no artifact and no row. ON CONFLICT DO NOTHING (an UPDATE is refused by the immutability
  // trigger), then the replay's existing row. The cap is the AFTER INSERT trigger `literature_traces_candidate_cap`.
  let result
  try {
    result = await db.execute(sql`
      WITH c AS (
        SELECT h.id, h.run_id FROM (${candidateRow}) h JOIN runs r ON r.id = h.run_id
        WHERE r.owner_id = ${ownerId} AND ${claimOk} AND ${retrievedOk}
      ),
      a AS (
        INSERT INTO evidence_artifacts (sha256, bytes, media_type, content)
        SELECT v.sha256, v.bytes, v.media_type, decode(v.content, 'base64')
        FROM jsonb_to_recordset(${artifactsSqlJson(artifacts)}::jsonb) AS v(sha256 text, bytes int, media_type text, content text)
        WHERE EXISTS (SELECT 1 FROM c)
        ON CONFLICT (sha256) DO NOTHING
      ),
      ins AS (
        INSERT INTO literature_traces (run_id, candidate_id, trace, trace_sha256)
        SELECT run_id, id, ${json}::jsonb, ${hash} FROM c
        ON CONFLICT DO NOTHING
        RETURNING id
      )
      SELECT id FROM ins
      UNION ALL
      SELECT t.id FROM literature_traces t JOIN c ON t.candidate_id = c.id AND t.run_id = c.run_id
      WHERE t.trace_sha256 = ${hash} AND NOT EXISTS (SELECT 1 FROM ins)`)
  } catch (error) {
    if (hasConstraint(error, CAP_CONSTRAINT)) throw new LiteratureRecordError("over_cap", `candidate holds more than ${LIT_TRACES_PER_CANDIDATE_MAX} literature traces`)
    throw error
  }
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const rows = (result as unknown as { rows: { id: string }[] }).rows
  if (rows.length > 0) return { traceId: rows[0].id }
  return refusalOf(db, { ownerId, run, candidate, hash, candidateRow, retrievedOk, trace })
}

/** A refused save's reason, from one fresh read (a concurrent replay committed meanwhile is found here too). */
async function refusalOf(
  db: Db,
  q: { ownerId: string; run: string; candidate: string; hash: string; candidateRow: SQL; retrievedOk: SQL; trace: LiteratureTraceV1 }
): Promise<{ traceId: string } | null> {
  const facts = await db.execute(sql`SELECT
    EXISTS (SELECT 1 FROM runs WHERE id = ${q.run} AND owner_id = ${q.ownerId}) AS owned,
    (SELECT row_to_json(h) FROM (${q.candidateRow}) h) AS candidate,
    (SELECT t.id FROM literature_traces t WHERE t.candidate_id = ${q.candidate} AND t.run_id = ${q.run} AND t.trace_sha256 = ${q.hash}) AS existing,
    ${q.retrievedOk} AS retrieved_ok`)
  type Facts = {
    owned: boolean
    candidate: { drug_name: string | null; mondo_id: string | null; disease_name: string | null } | null
    existing: string | null
    retrieved_ok: boolean
  }
  const [f] = (facts as unknown as { rows: Facts[] }).rows
  assert(f !== undefined, "a refusal read returned no row")
  if (!f.owned || f.candidate === null) return null
  if (f.existing !== null) return { traceId: f.existing }
  const { disease, subject } = q.trace.claim
  if (f.candidate.mondo_id !== disease.mondo_id || f.candidate.disease_name !== disease.name) {
    throw refuse("claim.disease", "not the run's disease (its manifest's mondo_id and name)")
  }
  if (subject.relation === "candidate" && f.candidate.drug_name !== subject.drug_name) {
    throw refuse("claim.subject", "a candidate subject names the candidate's drug_name")
  }
  if (!f.retrieved_ok) throw refuse("capture", `a retrieved_at is after the save (more than ${LIT_CLOCK_SKEW_MS_MAX} ms ahead)`)
  assert(false, "saveLiteratureTrace: refused with no reason found")
}

// ---------- read ----------

/** One stored trace row as openStoredTrace takes it: the trace, its candidate's drug and run disease, and its artifacts. */
export interface StoredTraceRow {
  candidate_id: string | null
  drug_name: string | null
  mondo_id: string | null
  disease_name: string | null
  id: string | null
  trace_run_id: string | null
  trace_candidate_id: string | null
  trace: unknown
  trace_sha256: string | null
  created_at: string | null
  artifacts: Record<string, { bytes: number; content: string }> | null
}

/** Each identifier the trace holds, well-formed (I3 read half). */
function assertIdentifiers(t: LiteratureTraceV1, where: string): void {
  for (const r of t.records) {
    assert(isIdentifier("pmid", r.pmid), `${where}: invalid pmid`)
    assert(r.ids.pmcid === null || isIdentifier("pmcid", r.ids.pmcid), `${where}: invalid pmcid`)
    assert(r.ids.doi === null || isIdentifier("doi", r.ids.doi), `${where}: invalid doi`)
  }
  for (const q of t.requests) {
    if (q.kind === "efetch") assert(q.ids.length === 1 && isIdentifier("pmid", q.ids[0]), `${where}: invalid pmid`)
  }
}

/** The stored bytes of each request, re-hashed; and each available record's XML re-parsed against the trace (I1, I3, I8). */
function readArtifacts(t: LiteratureTraceV1, row: StoredTraceRow, where: string): { bytes: (Uint8Array | null)[]; passages: SavedLiteratureTrace["passages"] } {
  const bytes = t.requests.map((q) => {
    if (q.artifact === null) return null
    const found = row.artifacts?.[q.artifact.sha256]
    assert(found !== undefined, `${where}: artifact missing`)
    const content = new Uint8Array(Buffer.from(found.content, "base64"))
    assert(sha256Bytes(content) === q.artifact.sha256, `${where}: artifact hash differs`)
    assert(content.byteLength === q.artifact.bytes && Number(found.bytes) === q.artifact.bytes, `${where}: artifact byte count differs`)
    return content
  })
  const o = checkLiteratureOptions(t.options, true)
  const passages: SavedLiteratureTrace["passages"] = []
  for (const rec of t.records.filter((r) => r.state === "available")) {
    // Its efetch request: by PMID, else by the record's artifact (so an edited PMID names itself below).
    const named = t.requests.findIndex((q) => q.kind === "efetch" && q.ids[0] === rec.pmid)
    const n = named === -1 ? t.requests.findIndex((q) => q.kind === "efetch" && q.artifact !== null && q.artifact.sha256 === rec.artifact?.sha256) : named
    const xml = n === -1 ? null : bytes[n]
    assert(xml !== null && xml !== undefined, `${where}: an available record without its XML`)
    assert(t.requests[n].artifact?.sha256 === rec.artifact?.sha256, `${where}: artifact is not its request's record`)
    const [a] = parseRecordXml(xml, o)
    assert(a?.pmid === t.requests[n].ids[0], `${where}: artifact is not its request's record`)
    assert(a.pmid === rec.pmid, `${where}: pmid differs from its XML`)
    const xmlId = (type: string) => a.article_ids.find((id) => id.id_type === type)?.value ?? null
    const pmc = xmlId("pmc")
    const doi = xmlId("doi")
    assert(pmc === null || pmc === rec.ids.pmcid, `${where}: pmcid differs from its XML`)
    assert(doi === null || (rec.ids.doi !== null && doiKey(doi) === doiKey(rec.ids.doi)), `${where}: doi differs from its XML`)
    assert(a.passages.length === rec.passages.length, `${where}: passage count differs from its XML`)
    for (const [i, p] of a.passages.entries()) {
      assert(passageSha(p.text) === rec.passages[i].sha256, `${where}: passage sha256 differs`)
      passages.push({ pmid: rec.pmid, passage_index: p.index, text: p.text })
    }
  }
  return { bytes, passages }
}

/** Dispatch on the version, re-run the build's checks as asserts, and rebuild from the stored bytes (I2). */
function openTrace(row: StoredTraceRow, run: string, candidate: string): { saved: SavedLiteratureTrace; capture: LiteratureCapture } {
  const where = `literature trace ${row.id}`
  const stored = row.trace
  const version = stored !== null && typeof stored === "object" && "schema_version" in stored ? stored.schema_version : undefined
  if (version !== SCHEMA_VERSION) throw new LiteratureRecordError("unsupported_version", `${where}: schema_version`)
  assert(row.id !== null && row.trace_sha256 !== null && row.created_at !== null, `${where}: a joined trace row has null columns`)
  assert(row.trace_run_id === run && row.trace_candidate_id === candidate, `${where}: run or candidate id disagrees`)
  assert(sha256(canonicalJson(stored)) === row.trace_sha256, `${where}: trace hash differs`)
  const parsed = LiteratureTraceV1Schema.safeParse(stored)
  assert(parsed.success, `${where}: stored trace does not parse`)
  const t = parsed.data
  // I7: the claim's disease is the run's, and a candidate subject names the candidate's drug.
  assert(t.claim.disease.mondo_id === row.mondo_id && t.claim.disease.name === row.disease_name, `${where}: claim disease is not the run's`)
  assert(t.claim.subject.relation !== "candidate" || t.claim.subject.drug_name === row.drug_name, `${where}: subject does not name the candidate`)
  for (const term of t.terms) assert(term.source === "exa" || licenceAllowed(term.source, term.licence), `${where}: licence not allowed for ${term.source}`)
  for (const r of t.records) assert(r.state !== "available" || isAllowlisted(r.licence.code), `${where}: licence not allowed for pubmed_record`)
  assertIdentifiers(t, where)
  const { bytes, passages } = readArtifacts(t, row, where)
  for (const p of t.proposals) {
    if (p.reply === null) continue
    const derived = verdictsOfReply(p.reply, p.passages)
    const same = "failure" in derived ? p.failure === derived.failure && p.verdicts === null : canonicalJson(p.verdicts) === canonicalJson(derived.verdicts)
    assert(same, `${where}: verdicts differ from the reply`)
  }
  assert(canonicalJson(resolutionOf(t.records, t.studies, t.confirmations, t.search, t.discovery)) === canonicalJson(t.resolution), `${where}: resolution differs`)
  const createdAt = Date.parse(row.created_at)
  const stamp = latestStamp(t)
  assert(stamp === null || Date.parse(stamp) <= createdAt + LIT_CLOCK_SKEW_MS_MAX, `${where}: invalid retrieved_at`)
  assert(t.requests.reduce((sum, q) => sum + q.attempts, 0) <= t.calls_max, `${where}: attempts exceed calls_max`)

  // The capture the trace was built from: a request with an artifact was fetched (bytes iff fetched), its state and
  // reason the build's refinement of it. Untyped: the build validates it as caller input.
  const requests = t.requests.map(({ artifact: _a, ...q }, n) => (bytes[n] === null ? { ...q, bytes: null } : { ...q, state: "fetched", reason: null, bytes: bytes[n] }))
  const discovery = { ...t.discovery, results: t.discovery.results.map(({ rank, url }) => ({ rank, url })) }
  let rebuilt: LiteratureTraceV1
  try {
    rebuilt = build({ options: t.options, requests, discovery }, t).trace
  } catch (error) {
    if (error instanceof LiteratureRecordError) assert(false, `${where}: rebuild differs (${error.message})`)
    throw error
  }
  assert(canonicalJson(rebuilt) === canonicalJson(stored), `${where}: rebuild differs`)
  // Validated by the rebuild above as caller input, so it is a capture.
  const capture = { options: t.options, requests, discovery } as unknown as LiteratureCapture
  return { saved: { traceId: row.id, runId: run, candidateId: candidate, createdAt: row.created_at, trace: t, traceSha256: row.trace_sha256, passages }, capture }
}

/**
 * SQL: the StoredTraceRow columns of trace `t`, its candidate `h` and that candidate's manifest `m`, with the artifacts
 * its requests name. A lax JSON path, so an edited record trips an assert, not SQL.
 */
const TRACE_ROW_COLUMNS = sql`h.id AS candidate_id, h.row ->> 'drug_name' AS drug_name,
      m.manifest #>> '{envelope,disease,mondo_id}' AS mondo_id, m.manifest #>> '{envelope,disease,name}' AS disease_name,
      t.id, t.run_id AS trace_run_id, t.candidate_id AS trace_candidate_id, t.trace, t.trace_sha256,
      to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
      (SELECT json_object_agg(a.sha256, json_build_object('bytes', a.bytes, 'content', translate(encode(a.content, 'base64'), chr(10), '')))
       FROM evidence_artifacts a
       WHERE a.sha256 IN (SELECT jsonb_path_query(t.trace, 'lax $.requests[*].artifact.sha256') #>> '{}')) AS artifacts`

/** SQL: the StoredTraceRow of the trace whose id is `traceId`, as JSON (null for none), for another record's one-statement read. */
export function storedTraceRowJson(traceId: SQL): SQL {
  return sql`(SELECT row_to_json(x) FROM (SELECT ${TRACE_ROW_COLUMNS} FROM literature_traces t
    JOIN candidate_hypotheses h ON h.id = t.candidate_id AND h.run_id = t.run_id JOIN run_manifests m ON m.id = h.manifest_id WHERE t.id = ${traceId}) x)`
}

/** A StoredTraceRow of `run` and `candidate`, re-checked and rebuilt as getLiteratureTraces does (asserts on any mismatch). */
export function openStoredTrace(row: StoredTraceRow, run: string, candidate: string): SavedLiteratureTrace {
  return openTrace(row, run, candidate).saved
}

/** One statement: the run row, its candidate (even without traces, which tells "none" from "not yours") and its traces (one when `traceId` is set). */
async function readTraces(db: Db, ownerId: string, run: string, candidate: string, traceId: string | null): Promise<{ saved: SavedLiteratureTrace; capture: LiteratureCapture }[] | null> {
  const result = await db.execute(sql`
    SELECT ${TRACE_ROW_COLUMNS}
    FROM runs r
    LEFT JOIN candidate_hypotheses h ON h.run_id = r.id AND h.id = ${candidate}
    LEFT JOIN run_manifests m ON m.id = h.manifest_id
    LEFT JOIN literature_traces t ON t.candidate_id = h.id AND (${traceId}::uuid IS NULL OR t.id = ${traceId}::uuid)
    WHERE r.id = ${run} AND r.owner_id = ${ownerId}
    ORDER BY t.created_at, t.id`)
  const rows = (result as unknown as { rows: StoredTraceRow[] }).rows
  if (rows.length === 0 || rows[0].candidate_id === null) return null
  return rows.filter((row) => row.id !== null).map((row) => openTrace(row, run, candidate))
}

/**
 * The candidate's literature traces, without calling any service, in save order (created_at, then id), each
 * re-checked against its stored bytes and rebuilt, with every available passage's text. Null when the run is not the
 * caller's, the candidate is not in it, or an id is not a uuid; [] for none.
 */
export async function getLiteratureTraces(db: Db, ownerId: string, runId: string, candidateId: string): Promise<SavedLiteratureTrace[] | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const opened = await readTraces(db, ownerId, runId.toLowerCase(), candidateId.toLowerCase(), null)
  return opened === null ? null : opened.map((o) => o.saved)
}

/**
 * One trace of the candidate, re-checked and rebuilt as getLiteratureTraces does, with the capture it was built from
 * (the same requests, bytes and discovery): what a judged or confirmed copy is saved from, with no new request. Null
 * when the run is not the caller's, the candidate or the trace is not in it, or an id is not a uuid.
 */
export async function getLiteratureTrace(
  db: Db,
  ownerId: string,
  runId: string,
  candidateId: string,
  traceId: string
): Promise<{ saved: SavedLiteratureTrace; capture: LiteratureCapture } | null> {
  if (!isRunId(runId) || !isRunId(candidateId) || !isRunId(traceId)) return null
  const opened = await readTraces(db, ownerId, runId.toLowerCase(), candidateId.toLowerCase(), traceId.toLowerCase())
  return opened?.[0] ?? null
}
