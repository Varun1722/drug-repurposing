// Shared setup for the 010c2 dossier tests, written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 010-evidence-and-counter-evidence-dossier.md, "010c") and the 010c2 brief by an independent author who never read
// the implementation. Not a test file.

import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

import { getRunCandidates, prepareCandidateRecords, saveRecordedCandidate, type SavedCandidate } from "../lib/candidate-records"
import { CTGOV_TERMS, type TrialCapture } from "../lib/ctgov"
import type { Db } from "../lib/db"
import { dossierOptions, type DossierOptions } from "../lib/dossier-run"
import { buildLiteratureTrace, getLiteratureTraces, saveLiteratureTrace } from "../lib/literature-records"
import { getRunOverlapRecord } from "../lib/overlap-records"
import { LITERATURE_TERMS, traceLiterature, type LiteratureCapture, type LiteratureOptions } from "../lib/pubmed"
import { createRun } from "../lib/runs"
import type { RunHalt } from "../lib/spend"
import { saveStageOutput } from "../lib/stage-results"
import { getTrialSearches, saveTrialSearch } from "../lib/trial-records"
import { OWNER, type Obj } from "./_dossier"
import { EUTILS, NOT_CONFIGURED, fixtureJson as litJson, loadFixture as litFixture, recordedXml, service, utf8, type Service } from "./_literature-010b"
import { OVERLAP_FIXTURE, doneJob, keyFor, overlapInput, overlapRequest } from "./_stage1-results"
import { craftCapture, options as trialOptions, study } from "./_trials"

export type { Obj }

export const RA_RAW = JSON.parse(readFileSync(new URL("./fixtures/candidate-ra-raw.recorded.json", import.meta.url), "utf8")) as Obj
export const ALZ_RAW = JSON.parse(readFileSync(new URL("./fixtures/candidate-alz-raw-top1.recorded.json", import.meta.url), "utf8")) as Obj
export const RA_DISEASE = { mondo_id: "MONDO:0008383", name: "Rheumatoid arthritis" }
export const WEB_CODE = { state: "pinned", value: "0123456789abcdef0123456789abcdef01234567" } as const

/** The recorded fixture as saveRecordedCandidate / prepareCandidateRecords take it (no pick). */
export function recordedInput(fixture: Obj = RA_RAW, result: Obj = fixture.result): Obj {
  const f = structuredClone(fixture)
  return {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: structuredClone(result),
    code: { web: WEB_CODE, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  }
}

const RA_MANIFEST = prepareCandidateRecords(recordedInput()).manifest

/** Saved-candidate objects (pure, no database) over the recorded RA raw manifest, one per row, fresh ids. */
export function savedCandidates(rows: Obj[], o: { variant?: "raw" | "transformed" } = {}): SavedCandidate[] {
  const manifest = structuredClone(RA_MANIFEST)
  if (o.variant) manifest.request.variant = o.variant
  const manifestId = randomUUID()
  const runId = randomUUID()
  return rows.map((row) => ({ candidateId: randomUUID(), manifestId, runId, list: "candidates", row: structuredClone(row), manifest }) as SavedCandidate)
}

/** A recorded RA raw row's MATRIX rank among candidates. */
export const rankOf = (drugEcId: string): number =>
  (RA_RAW.result.candidates as Obj[]).find((r) => r.drug_ec_id === drugEcId)!.matrix.rank_among_candidates

// ---------- stored records of a dossier run (setup through the 007a, 008b, 010a and 010b writers) ----------


export { OWNER }

/** Recorded RA raw rows by drug_ec_id. */
export const raRow = (drugEcId: string): Obj => {
  const row = (RA_RAW.result.candidates as Obj[]).find((r) => r.drug_ec_id === drugEcId)
  assert.ok(row, `${drugEcId} in the RA raw table`)
  return row
}
export const TERI = "EC:01600" // Teriflunomide, rank 3
export const THAL = "EC:01611" // Thalidomide, rank 7, also a treatment-overlap row
export const INTERFERON = "EC:00835" // Interferon alfa, rank 1

/** A disease_dossier deep run of `owner`, approved, with the given RA raw rows saved through saveRecordedCandidate. */
export async function seedRun(db: Db, ecIds: string[], o: { owner?: string; plan?: "disease_dossier" | "docking_first"; fixture?: Obj } = {}) {
  const owner = o.owner ?? OWNER
  const runId = await createRun(db, owner, "rheumatoid arthritis", undefined, { mode: "deep", plan: o.plan ?? "disease_dossier", approve: true })
  const ids: Record<string, string> = {}
  for (const ec of ecIds) {
    const saved = await saveRecordedCandidate(db, owner, runId, { ...recordedInput(o.fixture ?? RA_RAW), pick: { list: "candidates", drugEcId: ec } } as never)
    assert.ok(saved, `${ec} saves`)
    ids[ec] = saved.candidateId
  }
  return { runId, ids }
}

/** The recorded treatment-overlap result saved for the run through 008b's one writer (its stage job done first). */
export async function seedOverlap(db: Db, runId: string, owner = OWNER): Promise<string> {
  const key = keyFor(runId, "treatment_overlap")
  await doneJob(db, key, overlapRequest(), OVERLAP_FIXTURE.result, OVERLAP_FIXTURE.provenance.job_id)
  const out = await saveStageOutput(db, owner, key, overlapInput() as never)
  assert.ok(out?.overlapRecordId, "the overlap record saves")
  return out.overlapRecordId
}

/** The pinned trial options of the brief, for `drug` × Rheumatoid arthritis. */
export const pinnedTrialOptions = (drug: string) =>
  trialOptions({ deadline_ms: 45_000, query: { intervention: drug, condition: RA_DISEASE.name } })

/** crafted: a recorded study record with every "Azathioprine" renamed `drug` (so its intervention matches the query). */
export const renamedStudy = (id: string, drug: string): Obj => JSON.parse(JSON.stringify(study(id)).replaceAll("Azathioprine", drug))

/**
 * A trial capture under the pinned options: `matched` lists NCT01941095 (completed, renamed) and NCT02281799
 * (withdrawn, renamed) and the unmatched NCT04066803; `zero` is a zero-match search; `timeout` page 1 timed out.
 */
export function trialCapture(drug: string, kind: "matched" | "zero" | "timeout" | "study_cap"): TrialCapture {
  const o = pinnedTrialOptions(drug)
  if (kind === "zero") return craftCapture([], { options: o, listed: [], totalCount: 0 })
  if (kind === "study_cap") {
    // crafted: the page lists 21 ids, studies_max 20 fetched as one renamed record each would be noisy, so the
    // page lists the 3 real ids and 18 more, the capture's studies beyond the 3 are not_requested study_cap.
    const c = trialCapture(drug, "matched")
    const extra = Array.from({ length: 18 }, (_, i) => `NCT9${String(i).padStart(7, "0")}`)
    return craftCapture(
      [
        { id: "NCT01941095", body: renamedStudy("NCT01941095", drug) },
        { id: "NCT02281799", body: renamedStudy("NCT02281799", drug) },
        { id: "NCT04066803", body: study("NCT04066803") },
        ...extra.map((id) => ({ id, body: new Uint8Array(), request: { state: "not_requested" as const, reason: "study_cap", attempts: 0, http_status: null, retrieved_at: null, bytes: null } })),
      ],
      { options: { ...c.options, studies_max: 3 }, totalCount: 21 }
    )
  }
  const studies = [
    { id: "NCT01941095", body: renamedStudy("NCT01941095", drug) },
    { id: "NCT02281799", body: renamedStudy("NCT02281799", drug) },
    { id: "NCT04066803", body: study("NCT04066803") },
  ]
  const c = craftCapture(studies, { options: o })
  if (kind === "timeout") {
    const [version, page] = c.requests
    return { ...c, requests: [version, { ...page, state: "timeout", reason: "attempt_timeout", attempts: 3, http_status: null, retrieved_at: null, bytes: null }] }
  }
  return c
}

export async function saveTrials(db: Db, runId: string, candidateId: string, capture: TrialCapture, owner = OWNER): Promise<string> {
  const out = await saveTrialSearch(db, owner, runId, { candidateId, capture, terms: structuredClone(CTGOV_TERMS) })
  assert.ok(out, "the trial search saves")
  return out.searchId
}

const C_ESEARCH = litJson("esearch.c.json")
/** The brief's pinned literature options with `pubmed` as the query (fixture C's caps, deadline 45 s). */
export const pinnedLitOptions = (pubmed: string, discovery: string | null): LiteratureOptions => ({
  ...(structuredClone(litFixture("c").capture.options) as unknown as LiteratureOptions),
  deadline_ms: 45_000,
  query: { pubmed, discovery },
})

/** Fixture C's CC BY records (36226244 retracted), in its esearch order; its other 4 PMIDs are not allowlisted. */
export const C_ALLOWLISTED = ["41037123", "36226244", "34721377", "31885755", "28724365"]
const C_IDCONV = litJson("idconv.c.pmid.json")

/**
 * A literature capture from traceLiterature over the recorded 010b fixture. The esearch (whatever its query) lists
 * `pmids` (default the 5 CC BY records of fixture C; crafted subset, `count` its length unless given); the idconv
 * answer is fixture C's recorded one cut to the requested ids (crafted), with `notInPmc` answered "Identifier not
 * found in PMC"; PMC metadata and efetch answer as recorded, `xml` editing a record's body and `efetchStatus` its
 * status (crafted).
 */
export interface LitAnswers {
  pmids?: string[]
  count?: number
  notInPmc?: string[]
  xml?: Record<string, (xml: string) => string>
  efetchStatus?: Record<string, number>
  timeout?: boolean
  /** The run's halt as the capture reads it before each attempt (default: never). */
  halt?: () => Promise<RunHalt | null>
  /** The injected discovery (default: none injected). */
  discover?: (query: string) => Promise<Obj>
}
/** The fake NCBI/PMC service of litCapture (tests/_literature-010b.ts's, with the crafted esearch and idconv answers). */
export function litService(o: LitAnswers = {}): Service {
  const pmids = o.pmids ?? C_ALLOWLISTED
  return service({
    discover: o.discover ?? null,
    halt: o.halt,
    over: (url) => {
      if (url.startsWith(`${EUTILS}/esearch.fcgi`)) {
        if (o.timeout) return new Response("crafted: a server error", { status: 500 })
        const n = String(o.count ?? pmids.length)
        return new Response(JSON.stringify({ ...C_ESEARCH, esearchresult: { ...C_ESEARCH.esearchresult, count: n, retmax: String(pmids.length), idlist: pmids } }), { status: 200 })
      }
      if (url.includes("/idconv/") && new URL(url).searchParams.get("idtype") === "pmid") {
        const ids = (new URL(url).searchParams.get("ids") ?? "").split(",")
        const records = ids.map((id) =>
          o.notInPmc?.includes(id)
            ? { pmid: Number(id), "requested-id": id, status: "error", errmsg: "Identifier not found in PMC" }
            : (C_IDCONV.records as Obj[]).find((r) => r["requested-id"] === id)
        )
        assert.ok(records.every(Boolean), "every requested id is in fixture C's idconv answer")
        return new Response(JSON.stringify({ ...C_IDCONV, request: { ...C_IDCONV.request, ids, echo: new URL(url).search.slice(1) }, records }), { status: 200 })
      }
      const m = /efetch\.fcgi\?db=pubmed&id=(\d+)&/.exec(url)
      if (m && o.efetchStatus?.[m[1]]) return new Response("crafted: efetch failed", { status: o.efetchStatus[m[1]] })
      if (m && o.xml?.[m[1]]) return new Response(utf8(o.xml[m[1]](recordedXml(m[1]))), { status: 200 })
      return undefined
    },
  })
}

export async function litCapture(pubmed: string, discovery: string | null, o: LitAnswers & { records_max?: number } = {}): Promise<LiteratureCapture> {
  const s = litService(o)
  const options = pinnedLitOptions(pubmed, discovery)
  if (o.records_max !== undefined) options.records_max = o.records_max
  return traceLiterature(options, s.deps as never)
}

export const litClaim = (text: string, drug: string) => ({ text, subject: { drug_name: drug, relation: "candidate" as const, basis: null }, disease: { ...RA_DISEASE } })

/**
 * A confirmation for every passage of every available, listed record: `entails` on passage 1 (the first abstract
 * section) of each PMID in `entails`, `does_not_entail` everywhere else; PMIDs in `skip` left unreviewed.
 */
export function confirmations(passages: Record<string, number[]>, entails: string[], skip: string[] = [], entailIndices: Record<string, number[]> = {}): Obj[] {
  return Object.entries(passages)
    .filter(([pmid]) => !skip.includes(pmid))
    .flatMap(([pmid, indices]) =>
      indices.map((i) => ({
        pmid,
        passage_index: i,
        verdict: (entailIndices[pmid] ?? (entails.includes(pmid) ? [1] : [])).includes(i) ? "entails" : "does_not_entail",
        reason: "crafted: a test confirmation",
        confirmed_by: { state: "pinned", value: "user_test" },
      }))
    )
}

/** The passage indices of each available record of a capture, read from its built trace (010b's buildLiteratureTrace). */
export function availablePassages(capture: LiteratureCapture, text: string, drug: string): Record<string, number[]> {
  const trace = buildLiteratureTrace(capture, { claim: litClaim(text, drug), judge: NOT_CONFIGURED, proposals: [], confirmations: [], terms: LITERATURE_TERMS } as never)
  return Object.fromEntries(trace.records.filter((r) => r.state === "available").map((r) => [r.pmid, r.passages.map((x) => x.index)]))
}

export async function saveTrace(
  db: Db,
  runId: string,
  candidateId: string,
  input: { capture: LiteratureCapture; text: string; drug: string; confirmations?: Obj[]; judge?: Obj; proposals?: Obj[] },
  owner = OWNER
): Promise<string> {
  const out = await saveLiteratureTrace(db, owner, runId, {
    candidateId,
    capture: input.capture,
    claim: litClaim(input.text, input.drug),
    judge: (input.judge ?? NOT_CONFIGURED) as never,
    proposals: (input.proposals ?? []) as never,
    confirmations: (input.confirmations ?? []) as never,
  })
  assert.ok(out, "the trace saves")
  return out.traceId
}

// ---------- one candidate's stored evidence, read back as a review's inputs ----------

export interface TraceSpec extends Pick<LitAnswers, "halt" | "discover"> {
  /** PMIDs whose listed passages are confirmed entails (instead of passage 1 only). */
  entailIndices?: Record<string, number[]>
  pmids?: string[]
  count?: number
  notInPmc?: string[]
  efetchStatus?: Record<string, number>
  records_max?: number
  /** PMIDs whose passage 1 is confirmed entails; every other passage of an available record does_not_entail. */
  entails?: string[]
  /** PMIDs left unreviewed (pending_review). */
  skip?: string[]
  /** No confirmation at all. */
  pending?: boolean
  xml?: Record<string, (xml: string) => string>
  timeout?: boolean
  proposals?: Obj[]
  judge?: Obj
}
export interface Spec {
  ec?: string
  trials?: "matched" | "zero" | "timeout" | "study_cap" | TrialCapture | null
  support?: TraceSpec | null
  contrary?: TraceSpec | null
  overlap?: boolean
}

/** The brief's PubMed templates, written out here (an independent second builder). */
/** Amendment 7: names unquoted and untagged, so PubMed maps them; the filters as drafted. */
export const pinnedQueries = (drug: string, disease: string) => ({
  support: `(${drug}) AND (${disease}) AND (clinical trial[pt] OR randomized controlled trial[pt] OR observational study[pt])`,
  contrary: `(${drug}) AND (${disease}) AND (ineffective[tiab] OR "no significant"[tiab] OR "lack of efficacy"[tiab] OR failed[tiab] OR worsen*[tiab] OR "adverse event*"[tiab] OR contraindicat*[tiab] OR discontinu*[tiab] OR toxicity[tiab])`,
})
export const pinnedClaims = (drug: string, disease: string) => ({
  support: `In people with ${disease}, ${drug} improved a clinical outcome compared with a control or with baseline.`,
  contrary: `In people with ${disease}, ${drug} did not improve a clinical outcome compared with a control or with baseline, worsened it, or caused harm that led to stopping it more often than with the control.`,
})

export const drugOf = (ec: string): string => raRow(ec).drug_name

export async function saveSpecTrace(db: Db, runId: string, candidateId: string, ec: string, kind: "support" | "contrary", t: TraceSpec, owner = OWNER): Promise<string> {
  const drug = drugOf(ec)
  const queries = pinnedQueries(drug, RA_DISEASE.name)
  const texts = pinnedClaims(drug, RA_DISEASE.name)
  const capture = await litCapture(queries[kind], `${drug} ${RA_DISEASE.name} ${kind === "support" ? "trial" : "adverse effects"}`, t)
  const passages = availablePassages(capture, texts[kind], drug)
  const confirmed = t.pending ? [] : confirmations(passages, t.entails ?? [], t.skip ?? [], t.entailIndices)
  return saveTrace(db, runId, candidateId, { capture, text: texts[kind], drug, confirmations: confirmed, proposals: t.proposals, judge: t.judge }, owner)
}

/** A candidate's stored evidence ids. */
export interface Seeded {
  runId: string
  candidateId: string
  ec: string
  overlapId: string | null
  searchId: string | null
  traceIds: Record<string, string | null>
}

/** Save the evidence `spec` names for a saved candidate of the run (default: matched trials, all passages reviewed, nothing entails). */
export async function addEvidence(db: Db, runId: string, candidateId: string, spec: Spec, owner = OWNER): Promise<Seeded> {
  const ec = spec.ec ?? TERI
  const overlapId = spec.overlap ? await seedOverlap(db, runId, owner) : null
  const trials = spec.trials === undefined ? "matched" : spec.trials
  const searchId = trials === null ? null : await saveTrials(db, runId, candidateId, typeof trials === "string" ? trialCapture(drugOf(ec), trials) : trials, owner)
  const traceIds: Record<string, string | null> = { support: null, contrary: null }
  for (const kind of ["support", "contrary"] as const) {
    const t = spec[kind] === undefined ? {} : spec[kind]
    if (t !== null) traceIds[kind] = await saveSpecTrace(db, runId, candidateId, ec, kind, t, owner)
  }
  return { runId, candidateId, ec, overlapId, searchId, traceIds }
}

/** A fresh run with one candidate (default Teriflunomide) and the evidence `spec` names. */
export async function seedEvidence(db: Db, spec: Spec, owner = OWNER): Promise<Seeded> {
  const ec = spec.ec ?? TERI
  const { runId, ids } = await seedRun(db, [ec], { owner })
  return addEvidence(db, runId, ids[ec], spec, owner)
}

/** The stored records of a seeded candidate, read back through their own readers (what refreshReview loads). */
export async function storedInputs(db: Db, seeded: Seeded, owner = OWNER) {
  const candidate = (await getRunCandidates(db, owner, seeded.runId))!.find((c) => c.candidateId === seeded.candidateId)!
  const overlap = ((await getRunOverlapRecord(db, owner, seeded.runId)) ?? [])[0] ?? null
  const trialSearch = (await getTrialSearches(db, owner, seeded.runId, seeded.candidateId))!.at(-1) ?? null
  const traces = (await getLiteratureTraces(db, owner, seeded.runId, seeded.candidateId))!
  const byId = (id: string | null) => (id === null ? null : traces.find((t) => t.traceId === id)!)
  return {
    candidate,
    manifest: candidate.manifest,
    overlap,
    trialSearch,
    traces: { support: byId(seeded.traceIds.support), contrary: byId(seeded.traceIds.contrary) },
  }
}

/** The pinned dossier options as the app builds them with no NCBI key (dossierOptions). */
export const OPTIONS: DossierOptions = dossierOptions({})
