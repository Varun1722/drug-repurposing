// Shared setup for the 010b literature-trace tests, written from the slice contract (docs/rolling-wave/heisenberg/
// slices/010-evidence-and-counter-evidence-dossier.md, "010b") and the implementer's interface reply by an independent
// author who never read the implementation: the fixture loader, the crafted records (each labelled crafted, derived
// from a recorded record), the fake NCBI/PMC service and the independent XML text extractor are this file's own code.
// Not a test file.

import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import type { PGlite } from "@electric-sql/pglite"

import type { Db } from "../lib/db"
import type { buildLiteratureTrace } from "../lib/literature-records"
import type { proposeEntailment } from "../lib/literature-judge"
import type { traceLiterature } from "../lib/pubmed"
import type { RunHalt } from "../lib/spend"
import { createRun } from "../lib/runs"
import { CANDIDATE_FIXTURE, OWNER, canonical, saveCandidate, sha256, withUserTriggersOff, type Obj } from "./_dossier"

export type Capture = Parameters<typeof buildLiteratureTrace>[0]
export type BuildInput = Parameters<typeof buildLiteratureTrace>[1]
export type TraceOptions = Parameters<typeof traceLiterature>[0]
export type TraceDeps = Parameters<typeof traceLiterature>[1]
export type JudgeDeps = Parameters<typeof proposeEntailment>[3]
export type CapturedRequest = Capture["requests"][number]

export const FIXTURE_DIR = new URL("./fixtures/pubmed-010b/", import.meta.url)
export const fixtureBytes = (file: string) => new Uint8Array(readFileSync(new URL(file, FIXTURE_DIR)))
export const fixtureText = (file: string) => Buffer.from(fixtureBytes(file)).toString("utf8")
export const fixtureJson = (file: string): Obj => JSON.parse(fixtureText(file))
export const fixtureFiles = () => readdirSync(FIXTURE_DIR)
export const utf8 = (text: string) => new Uint8Array(Buffer.from(text, "utf8"))
export const text = (bytes: Uint8Array) => Buffer.from(bytes).toString("utf8")

export const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils"
export const IDCONV = "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/"
export const PMC_METADATA = "https://pmc-oa-opendata.s3.amazonaws.com/metadata"
export const RA = { mondo_id: "MONDO:0008383", name: "Rheumatoid arthritis" }
export const XML_OPTIONS = { bytesMax: 1024 * 1024, articlesMax: 1, passagesMax: 24, passageCharsMax: 10_000, markupSpansMax: 64 }

export type ClaimFile = "a" | "b" | "c"
export interface Fixture {
  capture: Capture
  claim: Obj
  terms: Obj[]
  file: Obj
}

/** capture.<x>.json as a LiteratureCapture: options minus `discovery_request`, discovery minus `attempts`, bytes read. */
export function loadFixture(name: ClaimFile): Fixture {
  const file = fixtureJson(`capture.${name}.json`)
  const requests = (file.requests as Obj[]).map((r) => toRequest(r))
  const { discovery_request: _drop, ...options } = structuredClone(file.options)
  const { attempts: _a, ...discovery } = structuredClone(file.discovery)
  return {
    capture: { options, requests, discovery } as unknown as Capture,
    claim: structuredClone(file.claim),
    terms: structuredClone(file.terms),
    file,
  }
}

export function toRequest(r: Obj): CapturedRequest {
  const bytes = r.file ? fixtureBytes(r.file) : null
  if (bytes) assert.deepEqual([sha256(bytes), bytes.length], [r.sha256, r.bytes], `fixture file ${r.file} matches its capture entry`)
  return {
    kind: r.kind,
    url: r.url,
    ids: [...r.ids],
    state: r.state,
    reason: r.reason ?? null,
    attempts: r.attempts,
    http_status: r.http_status,
    retrieved_at: r.retrieved_at ?? null,
    bytes,
  } as CapturedRequest
}

export const NOT_CONFIGURED = { state: "not_configured", provider: null, model: null, family: null, effort: null, prompt_sha256: null }

export function input(f: Fixture, over: Partial<{ claim: Obj; judge: Obj; proposals: Obj[]; confirmations: Obj[]; terms: Obj[] }> = {}): BuildInput {
  return {
    claim: structuredClone(f.claim),
    judge: structuredClone(NOT_CONFIGURED),
    proposals: [],
    confirmations: [],
    terms: structuredClone(f.terms),
    ...over,
  } as unknown as BuildInput
}

export const confirm = (pmid: string, passage_index: number, verdict: "entails" | "does_not_entail" = "entails", reason = "the passage states the claim") => ({
  pmid,
  passage_index,
  verdict,
  reason,
  confirmed_by: { state: "pinned", value: "user_test" },
})
/**
 * A confirmation for every passage of every available record of `built` (review complete): `entails` on the first
 * abstract passage of each PMID in `entails`, `does_not_entail` everywhere else; PMIDs in `skip` left unreviewed.
 */
export function reviewAll(built: Obj, entails: string[] = [], skip: string[] = []) {
  const yes = new Set(entails)
  const no = new Set(skip)
  return (built.records as Obj[])
    .filter((r) => r.state === "available" && !no.has(r.pmid))
    .flatMap((r) => (r.passages as Obj[]).map((p) => confirm(r.pmid, p.index, yes.has(r.pmid) && p.index === 1 ? "entails" : "does_not_entail", "reviewed")))
}

export const recordOf = (trace: Obj, pmid: string): Obj => {
  const r = (trace.records as Obj[]).find((x) => x.pmid === pmid)
  assert.ok(r, `record ${pmid} in the trace`)
  return r
}
/** The index of the record's passage with this label ("title" for the title). */
export function passageIndex(trace: Obj, pmid: string, label: string): number {
  const p = (recordOf(trace, pmid).passages as Obj[]).find((x) => (label === "title" ? x.kind === "title" : x.label === label))
  assert.ok(p, `${pmid}: a passage labelled ${label}`)
  return p.index
}
/** reason and detail together, for the contract's "reason (detail)" words whose placement it leaves open. */
export const why = (r: Obj) => `${r.reason ?? ""} ${r.detail ?? ""}`

// ---------- the recorded XML, read by our own code ----------

/** XML text content decoded by this file's own rules (the five predefined entities and numeric references). */
export function decodeXml(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}
/** Every AbstractText of the record's Abstract (not OtherAbstract), in order: label, category, decoded text. */
export function abstractSections(xml: string): { label: string | null; nlm_category: string | null; text: string }[] {
  const abs = /<Abstract>([\s\S]*?)<\/Abstract>/.exec(xml)
  assert.ok(abs, "an Abstract")
  return [...abs[1].matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)].map((m) => ({
    label: /Label="([^"]*)"/.exec(m[1])?.[1] ?? null,
    nlm_category: /NlmCategory="([^"]*)"/.exec(m[1])?.[1] ?? null,
    text: decodeXml(m[2]),
  }))
}
export const titleText = (xml: string) => decodeXml(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/.exec(xml)![1])

// ---------- crafted records (each derived from a recorded one; the edit is the point) ----------

export const recordedXml = (pmid: string) => fixtureText(`pubmed.${pmid}.xml`)

/** crafted: one CommentsCorrections added to the record's MedlineCitation. */
export function addComment(xml: string, refType: string, pmid: string): string {
  return addCommentsXml(xml, `<CommentsCorrections RefType="${refType}"><RefSource>crafted ${refType} for a 010b test</RefSource><PMID Version="1">${pmid}</PMID></CommentsCorrections>`)
}
/** crafted: `n` RefType="Cites" links (the review's link-count case), each RefSource padded to `sourceChars`. */
export const addCites = (xml: string, n: number, sourceChars = 0) =>
  addCommentsXml(
    xml,
    Array.from({ length: n }, (_, i) => `<CommentsCorrections RefType="Cites"><RefSource>${`crafted cite ${i} `.padEnd(sourceChars, "s")}</RefSource><PMID Version="1">${30_000_000 + i}</PMID></CommentsCorrections>`).join("")
  )
function addCommentsXml(xml: string, cc: string): string {
  if (xml.includes("<CommentsCorrectionsList>")) return xml.replace("<CommentsCorrectionsList>", `<CommentsCorrectionsList>${cc}`)
  assert.ok(xml.includes("</MedlineCitation>"))
  return xml.replace("</MedlineCitation>", `<CommentsCorrectionsList>${cc}</CommentsCorrectionsList></MedlineCitation>`)
}
/** crafted: a ClinicalTrials.gov DataBankList entry. */
export function addDatabank(xml: string, nct: string): string {
  assert.ok(xml.includes("<PublicationTypeList>"))
  return xml.replace(
    "<PublicationTypeList>",
    `<DataBankList CompleteYN="Y"><DataBank><DataBankName>ClinicalTrials.gov</DataBankName><AccessionNumberList><AccessionNumber>${nct}</AccessionNumber></AccessionNumberList></DataBank></DataBankList><PublicationTypeList>`
  )
}
/** crafted: one more PublicationType. */
export const addPublicationType = (xml: string, type: string) => xml.replace("</PublicationTypeList>", `<PublicationType UI="D000000">${type}</PublicationType></PublicationTypeList>`)
/** crafted: the History entrez date replaced. */
export function setEntrez(xml: string, y: string, m: string, d: string): string {
  const re = /<PubMedPubDate PubStatus="entrez"><Year>\d+<\/Year><Month>\d+<\/Month><Day>\d+<\/Day>/
  assert.ok(re.test(xml), "an entrez date")
  return xml.replace(re, `<PubMedPubDate PubStatus="entrez"><Year>${y}</Year><Month>${m}</Month><Day>${d}</Day>`)
}
/** crafted: the AbstractText labelled `label` gets `inner` (raw XML) as its content. */
export function setSection(xml: string, label: string, inner: string): string {
  const re = new RegExp(`(<AbstractText Label="${label}"[^>]*>)[\\s\\S]*?(</AbstractText>)`)
  assert.ok(re.test(xml), `a section ${label}`)
  return xml.replace(re, (_, open: string, close: string) => `${open}${inner}${close}`)
}
/** XML escaping of text content: & < > and CR (a literal CR would be normalised by any XML parser). */
export const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#13;")

/** A capture with the efetch body of `pmid` replaced (crafted). */
export function withXml(capture: Capture, pmid: string, edit: (xml: string) => string | Uint8Array): Capture {
  let hit = 0
  const requests = capture.requests.map((r) => {
    if (r.kind !== "efetch" || r.ids[0] !== pmid) return { ...r }
    hit++
    const out = edit(text(r.bytes!))
    return { ...r, bytes: typeof out === "string" ? utf8(out) : out }
  })
  assert.equal(hit, 1, `one efetch of ${pmid}`)
  return { ...capture, options: structuredClone(capture.options), discovery: structuredClone(capture.discovery), requests }
}
/** A capture with the PMC metadata of `pmcidVersion` replaced (crafted). */
export function withMeta(capture: Capture, pmcidVersion: string, edit: (meta: Obj) => Obj): Capture {
  let hit = 0
  const requests = capture.requests.map((r) => {
    if (r.kind !== "pmc_metadata" || r.ids[0] !== pmcidVersion) return { ...r }
    hit++
    return { ...r, bytes: utf8(JSON.stringify(edit(JSON.parse(text(r.bytes!))))) }
  })
  assert.equal(hit, 1, `one metadata request of ${pmcidVersion}`)
  return { ...capture, options: structuredClone(capture.options), discovery: structuredClone(capture.discovery), requests }
}
/**
 * crafted: a claim-A capture whose only record became unavailable is a gap with no discovery query, so the trace's
 * discovery is not_run (the reason word is the implementer's, "no_discovery_query"); `dropEfetch` when the conflict
 * is seen before the efetch would be asked (idconv or PMC metadata).
 */
export const asGap = (capture: Capture, dropEfetch = false): Capture => ({
  ...capture,
  requests: capture.requests.filter((r) => !(dropEfetch && r.kind === "efetch")),
  discovery: { state: "not_run", reason: "no_discovery_query", query: null, retrieved_at: null, response_sha256: null, results: [] } as unknown as Capture["discovery"],
})
export const withOptions = (capture: Capture, over: Obj): Capture => ({
  ...capture,
  options: { ...structuredClone(capture.options), ...over } as Capture["options"],
  requests: capture.requests.map((r) => ({ ...r })),
  discovery: structuredClone(capture.discovery),
})

/**
 * crafted: the hand-entered duplicate-study list of the contract (a PubMed URL and a PMC URL of 28724365), behind
 * a crafted zero-match search, resolved through the recorded idconv calls (capture A's PMID lookup and
 * capture.extra's PMCID lookup), the recorded PMC metadata and the recorded efetch.
 */
export function duplicateCapture(): Capture {
  const a = loadFixture("a")
  const extra = fixtureJson("capture.extra.json")
  const [esearch, idconvPmid, meta, efetch] = a.capture.requests
  const zero = utf8(JSON.stringify({ header: { type: "esearch", version: "0.3" }, esearchresult: { count: "0", retmax: "0", retstart: "0", idlist: [] } }))
  return {
    options: { ...structuredClone(a.capture.options), query: { ...a.capture.options.query, discovery: "crafted: hand-entered duplicate-study list" } },
    // In retrieved_at order: the dup lookup was recorded last.
    requests: [{ ...esearch, bytes: zero }, { ...idconvPmid }, { ...meta }, { ...efetch }, toRequest(extra.dup[0])],
    discovery: {
      state: "used",
      reason: null,
      query: "crafted: hand-entered duplicate-study list",
      retrieved_at: "2026-12-10T21:08:11.500Z",
      response_sha256: sha256("crafted: no Exa response"),
      results: [
        { rank: 1, url: "https://pubmed.ncbi.nlm.nih.gov/28724365/" },
        { rank: 2, url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC5518147/" },
      ],
    },
  } as unknown as Capture
}

// ---------- a fake NCBI and PMC Cloud service for traceLiterature ----------

export interface Service {
  deps: TraceDeps
  /** Every fetch with the full URL sent and the fake clock when it began. */
  calls: { url: string; at: number; redirect: RequestRedirect | undefined }[]
  discovers: string[]
  /** The AbortSignal each discover call received (Amendment: discover(query, signal)). */
  signals: unknown[]
  halts: () => number
  clock: { now: () => number; advance: (ms: number) => void }
}

/** Every recorded URL of the fixture and the bytes it answered (and the recorded 404). */
export function recordedAnswers(): Map<string, { status: number; bytes: Uint8Array | null }> {
  const out = new Map<string, { status: number; bytes: Uint8Array | null }>()
  for (const name of ["a", "b", "c"] as const) {
    for (const r of loadFixture(name).capture.requests) out.set(r.url, { status: r.http_status ?? 0, bytes: r.bytes })
  }
  for (const r of fixtureJson("capture.extra.json").dup as Obj[]) out.set(r.url, { status: 200, bytes: fixtureBytes(r.file) })
  return out
}

const CREDENTIAL_PARAMS = new Set(["email", "api_key"])
/** The URL with `email` and `api_key` removed (only eutils requests may carry them; we look up what was stored). */
export function withoutCredentials(url: string): string {
  if (!url.startsWith(EUTILS)) return url
  const [base, query = ""] = url.split("?")
  const kept = query.split("&").filter((p) => !CREDENTIAL_PARAMS.has(p.split("=")[0]))
  return `${base}?${kept.join("&")}`
}

export function service(
  o: {
    over?: (url: string, init: RequestInit | undefined, s: Service) => Response | undefined | Promise<Response | undefined>
    halt?: () => Promise<RunHalt | null>
    discover?: ((query: string, signal: AbortSignal | undefined, s: Service) => Promise<Obj>) | null
    credentials?: { ncbiApiKey: string | null; ncbiEmail: string | null }
  } = {}
): Service {
  const answers = recordedAnswers()
  let t = Date.parse("2026-12-10T21:08:00.000Z")
  let halts = 0
  const s: Service = {
    calls: [],
    discovers: [],
    signals: [],
    halts: () => halts,
    clock: { now: () => t, advance: (ms) => void (t += ms) },
    deps: undefined as unknown as TraceDeps,
  }
  s.deps = {
    fetch: (async (req: unknown, init?: RequestInit) => {
      const url = String(req instanceof Request ? req.url : req)
      s.calls.push({ url, at: t, redirect: init?.redirect })
      const over = await o.over?.(url, init, s)
      if (over) return over
      const a = answers.get(withoutCredentials(url))
      if (!a) return new Response("not recorded", { status: 404 })
      return new Response(a.bytes ? new Uint8Array(a.bytes) : "not found", { status: a.status })
    }) as typeof fetch,
    now: () => t,
    sleep: async (ms: number) => void (t += ms),
    halt: async () => {
      halts++
      return o.halt ? o.halt() : null
    },
    credentials: o.credentials ?? { ncbiApiKey: null, ncbiEmail: null },
    discover:
      o.discover === null
        ? null
        : async (query: string, signal?: AbortSignal) => {
            s.discovers.push(query)
            s.signals.push(signal)
            if (o.discover) return o.discover(query, signal, s)
            throw new Error("no discovery in this test")
          },
  } as unknown as TraceDeps
  return s
}

/** Capture B's recorded discovery, as the injected `discover` returns it. */
export const recordedDiscovery = async () => {
  const d = loadFixture("b").capture.discovery as Obj
  return { retrieved_at: d.retrieved_at, response_sha256: d.response_sha256, results: structuredClone(d.results) }
}

/** The requests of a capture as comparable rows (no time): kind, url, ids, state, status, attempts, body sha256. */
export const requestRows = (capture: Capture) =>
  capture.requests
    .map((r) => canonical({ kind: r.kind, url: r.url, ids: r.ids, state: r.state, http_status: r.http_status, sha: r.bytes ? sha256(r.bytes) : null }))
    .sort()

// ---------- storage ----------

export interface LitRun {
  runId: string
  /** Teriflunomide EC:01600, the candidate. */
  teriId: string
  /** Azathioprine EC:00147, the known control. */
  azaId: string
}

export async function seedLitRun(db: Db, owner = OWNER): Promise<LitRun> {
  const runId = await createRun(db, owner, "rheumatoid arthritis", undefined, { mode: "deep" })
  const pick = (list: "candidates" | "known_controls") => ({ list, drugEcId: CANDIDATE_FIXTURE.result[list][0].drug_ec_id })
  const teriId = await saveCandidate(db, owner, runId, pick("candidates"))
  const azaId = await saveCandidate(db, owner, runId, pick("known_controls"))
  return { runId, teriId, azaId }
}

export async function counts(pg: PGlite): Promise<[number, number]> {
  const n = async (t: string) => Number((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n)
  return [await n("literature_traces"), await n("evidence_artifacts")]
}

export const storedRow = async (pg: PGlite, traceId: string): Promise<Obj | undefined> =>
  (await pg.query<Obj>(`SELECT * FROM literature_traces WHERE id = $1`, [traceId])).rows[0]

/** Rewrite a stored trace (hash recomputed unless `hash` is given) with the table's own triggers off. */
export async function editTrace(pg: PGlite, traceId: string, edit: (trace: Obj) => void, hash?: string): Promise<void> {
  const row = await storedRow(pg, traceId)
  assert.ok(row, "the trace row")
  const next = structuredClone(row.trace)
  edit(next)
  await withUserTriggersOff(pg, "literature_traces", `UPDATE literature_traces SET trace = $1::jsonb, trace_sha256 = $2 WHERE id = $3`, [
    JSON.stringify(next),
    hash ?? sha256(canonical(next)),
    traceId,
  ])
}

export async function storedArtifacts(pg: PGlite): Promise<Map<string, Uint8Array>> {
  const rows = (await pg.query<{ sha256: string; content: Uint8Array }>(`SELECT sha256, content FROM evidence_artifacts`)).rows
  return new Map(rows.map((r) => [r.sha256, new Uint8Array(r.content)]))
}

/** Every key under `root`, lower-cased, with its path. */
export function keysIn(root: unknown, path = "$", out: string[] = []): string[] {
  if (Array.isArray(root)) root.forEach((v, i) => keysIn(v, `${path}[${i}]`, out))
  else if (root !== null && typeof root === "object")
    for (const [k, v] of Object.entries(root)) {
      out.push(`${path}.${k}`)
      keysIn(v, `${path}.${k}`, out)
    }
  return out
}

// ---------- a stub judge (the model call injected into proposeEntailment) ----------

export interface JudgeStub {
  deps: JudgeDeps
  /** Every request the judge received, with the PMID this file identified it as (by the record's title). */
  requests: { pmid: string | null; system: string; user: string; request: Obj }[]
  halts: () => number
}

/**
 * A judge that answers, for the record it recognises by its title, one verdict per passage of that record (from a
 * built trace), each `verdict(pmid, index)`; `reply` overrides the reply text for a PMID.
 */
export function judgeStub(
  capture: Capture,
  built: Obj,
  o: {
    verdict?: (pmid: string, index: number) => "entails" | "does_not_entail"
    reply?: (pmid: string, indices: number[]) => string | undefined
    halt?: (callsSoFar: number) => Promise<RunHalt | null>
  } = {}
): JudgeStub {
  const titles = new Map<string, string>()
  for (const r of capture.requests) if (r.kind === "efetch" && r.bytes) titles.set(r.ids[0], titleText(text(r.bytes)).slice(0, 25))
  let halts = 0
  const stub: JudgeStub = { requests: [], halts: () => halts, deps: undefined as unknown as JudgeDeps }
  stub.deps = {
    call: async (request: Obj) => {
      // The request names its record (`pmid`, not in the prompt); the title is the fallback.
      const pmid = typeof request.pmid === "string" ? request.pmid : ([...titles].find(([, t]) => String(request.user).includes(t))?.[0] ?? null)
      stub.requests.push({ pmid, system: String(request.system), user: String(request.user), request })
      assert.ok(pmid, "the judge recognises the record it was sent")
      const indices = (recordOf(built, pmid).passages as Obj[]).map((p) => p.index as number)
      const reply =
        o.reply?.(pmid, indices) ??
        JSON.stringify({ verdicts: indices.map((i) => ({ passage_index: i, verdict: o.verdict?.(pmid, i) ?? "does_not_entail", reason: `stub reason ${pmid}/${i}` })) })
      return { reply, tokens: { input: 1000, output: 100 } }
    },
    now: () => Date.parse("2026-12-10T21:10:00.000Z"),
    halt: async () => {
      halts++
      return o.halt ? o.halt(stub.requests.length) : null
    },
  } as unknown as JudgeDeps
  return stub
}
