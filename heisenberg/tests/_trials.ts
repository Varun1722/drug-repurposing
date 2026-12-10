// Shared setup for the 010a trial-trace tests, written from the slice contract (docs/rolling-wave/heisenberg/slices/
// 010-evidence-and-counter-evidence-dossier.md, "010a") and the binding interface by an independent author: the fixture
// loader, crafted registries and captures, the located-value walker and the efficacy sweep are this file's own code,
// never the code under test's. Not a test file.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import type { PGlite } from "@electric-sql/pglite"

import type { CapturedRequest, SearchDeps, TrialCapture, TrialSearchOptions } from "../lib/ctgov"
import type { Db } from "../lib/db"
import type { RunHalt } from "../lib/spend"
import type { TrialTerms } from "../lib/trial-records"
import { createRun } from "../lib/runs"
import { CANDIDATE_FIXTURE, OWNER, canonical, saveCandidate, sha256, withUserTriggersOff, type Obj } from "./_dossier"

export const API = "https://clinicaltrials.gov/api/v2"
const FIXTURE_DIR = new URL("./fixtures/ctgov-010a/", import.meta.url)
export const fixtureBytes = (file: string) => new Uint8Array(readFileSync(new URL(file, FIXTURE_DIR)))
export const fixtureJson = (file: string): Obj => JSON.parse(Buffer.from(fixtureBytes(file)).toString("utf8"))
export const parseBytes = (bytes: Uint8Array): Obj => JSON.parse(Buffer.from(bytes).toString("utf8"))
export const utf8 = (text: string) => new Uint8Array(Buffer.from(text, "utf8"))

export type Drug = "azathioprine" | "teriflunomide"
export interface Fixture {
  capture: TrialCapture
  terms: TrialTerms
  /** The capture file as recorded. */
  file: Obj
}

/** capture.<drug>.json and the raw files it names, as a TrialCapture (the file's `error` is the request's `reason`). */
export function loadFixture(drug: Drug): Fixture {
  const file = fixtureJson(`capture.${drug}.json`)
  const requests: CapturedRequest[] = (file.requests as Obj[]).map((r) => {
    const bytes = r.file ? fixtureBytes(r.file) : null
    if (bytes) assert.deepEqual([sha256(bytes), bytes.length], [r.sha256, r.bytes], `fixture file ${r.file} matches its capture entry`)
    return {
      kind: r.kind,
      url: r.url,
      nct_id: r.nct_id,
      state: r.state,
      reason: r.error,
      attempts: r.attempts,
      http_status: r.http_status,
      retrieved_at: r.retrieved_at,
      bytes,
    }
  })
  return { capture: { options: structuredClone(file.options), requests }, terms: structuredClone(file.terms), file }
}

/** The fixture's study ids in the order its page 1 listed them. */
export const listedIds = (drug: Drug): string[] =>
  (fixtureJson(`search.${drug}.p1.json`).studies as Obj[]).map((s) => s.protocolSection.identificationModule.nctId)

/** The page URL, built here from the contract's parameter order (an independent second builder). */
export function pageUrl(o: TrialSearchOptions, token: string | null = null): string {
  const p = new URLSearchParams()
  p.set("query.intr", o.query.intervention)
  p.set("query.cond", o.query.condition)
  p.set("filter.advanced", `AREA[StudyFirstPostDate]RANGE[MIN,${o.cutoff}]`)
  p.set("fields", "NCTId")
  p.set("countTotal", "true")
  p.set("pageSize", String(o.page_size))
  p.set("format", "json")
  if (token !== null) p.set("pageToken", token)
  return `${API}/studies?${p.toString()}`
}
export const studyUrl = (id: string) => `${API}/studies/${id}?format=json`

/** The azathioprine fixture's options with `over` merged (query merged too). */
export function options(over: Partial<Omit<TrialSearchOptions, "query">> & { query?: Partial<TrialSearchOptions["query"]> } = {}): TrialSearchOptions {
  const base = loadFixture("azathioprine").capture.options
  return { ...base, ...over, query: { ...base.query, ...over.query } } as TrialSearchOptions
}

export const pageBody = (ids: string[], totalCount = ids.length, nextPageToken?: string) =>
  JSON.stringify({ totalCount, studies: ids.map((nctId) => ({ protocolSection: { identificationModule: { nctId } } })), ...(nextPageToken ? { nextPageToken } : {}) })

/** A real study record (parsed), to be edited into a crafted one. */
export const study = (id: string): Obj => fixtureJson(`${id}.json`)

export interface CraftedStudy {
  /** The id the page lists and the request asks for. */
  id: string
  /** The body: a record (serialised here) or raw bytes. */
  body: Obj | Uint8Array
  /** Overrides on the request (e.g. a failed state). */
  request?: Partial<CapturedRequest>
}

let clockMs = Date.parse("2026-12-10T17:00:00.000Z")
const nextIso = () => new Date((clockMs += 1000)).toISOString()

/**
 * A capture as searchTrials would give it: version, page 1 listing `listed` (default: the studies' ids in order),
 * then one fetched study request per crafted study.
 */
export function craftCapture(studies: CraftedStudy[], o: { options?: TrialSearchOptions; listed?: string[]; totalCount?: number } = {}): TrialCapture {
  const opts = o.options ?? options()
  const listed = o.listed ?? studies.map((s) => s.id)
  const fetched = (kind: CapturedRequest["kind"], url: string, nct_id: string | null, bytes: Uint8Array): CapturedRequest => ({
    kind,
    url,
    nct_id,
    state: "fetched",
    reason: null,
    attempts: 1,
    http_status: 200,
    retrieved_at: nextIso(),
    bytes,
  })
  return {
    options: opts,
    requests: [
      fetched("version", `${API}/version`, null, fixtureBytes("version.azathioprine.json")),
      fetched("page", pageUrl(opts), null, utf8(pageBody(listed, o.totalCount ?? listed.length))),
      ...studies.map((s) => ({
        ...fetched("study", studyUrl(s.id), s.id, s.body instanceof Uint8Array ? s.body : utf8(JSON.stringify(s.body))),
        ...s.request,
      })),
    ],
  }
}

// ---------- reading a record ----------

export type Located = { path: (string | number)[]; value: unknown }
export const isLocated = (v: unknown): v is Located =>
  v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).sort().join(",") === "path,value" && Array.isArray((v as Obj).path)

/** Every Located under `root`. */
export function locatedIn(root: unknown, out: Located[] = []): Located[] {
  if (isLocated(root)) out.push(root)
  else if (Array.isArray(root)) for (const v of root) locatedIn(v, out)
  else if (root !== null && typeof root === "object") for (const v of Object.values(root)) locatedIn(v, out)
  return out
}

/** Our own path walker: undefined when the path leaves the document. */
export function walk(root: unknown, path: (string | number)[]): unknown {
  let cur: unknown = root
  for (const k of path) {
    if (cur === null || typeof cur !== "object") return undefined
    if (Array.isArray(cur) !== (typeof k === "number")) return undefined
    cur = (cur as Obj)[k as string]
  }
  return cur
}

/** The parsed artifact of each study in `search`, found through its study request's artifact sha256. */
export function studyArtifacts(search: Obj, bytesBySha: Map<string, Uint8Array>): Map<string, Obj> {
  const out = new Map<string, Obj>()
  for (const s of search.studies as Obj[]) {
    const id = s.nct_id.value as string
    const req = (search.requests as Obj[]).find((r) => r.kind === "study" && r.nct_id === id)
    assert.ok(req?.artifact, `${id}: a study request with an artifact`)
    const bytes = bytesBySha.get(req.artifact.sha256)
    assert.ok(bytes, `${id}: artifact ${req.artifact.sha256} present`)
    out.set(id, parseBytes(bytes))
  }
  return out
}

/** Every Located value equals the raw file's value at its path; returns how many were checked (callers assert > 0). */
export function checkLocated(search: Obj, bytesBySha: Map<string, Uint8Array>): number {
  const raws = studyArtifacts(search, bytesBySha)
  let n = 0
  for (const s of search.studies as Obj[]) {
    const raw = raws.get(s.nct_id.value)!
    for (const l of locatedIn(s)) {
      assert.deepEqual(l.value, walk(raw, l.path), `${s.nct_id.value}: value at ${JSON.stringify(l.path)}`)
      assert.notEqual(walk(raw, l.path), undefined, `${s.nct_id.value}: ${JSON.stringify(l.path)} exists in the artifact`)
      n++
    }
  }
  return n
}

export const bytesOf = (capture: TrialCapture) =>
  new Map(capture.requests.filter((r) => r.bytes).map((r) => [sha256(r.bytes!), r.bytes!] as [string, Uint8Array]))

const EFFICACY_KEYS = new Set(["result", "results", "direction", "efficacy", "effect", "effects", "outcome_direction"])
/** I6: no key naming a result, direction or efficacy, and no "negative"/"null_result" value, anywhere in `record`. */
export function assertNoEfficacy(record: unknown, where: string): void {
  let keys = 0
  const visit = (v: unknown, path: string) => {
    if (typeof v === "string") assert.ok(v !== "negative" && v !== "null_result", `${where}: ${path} says ${v}`)
    if (v === null || typeof v !== "object") return
    for (const [k, child] of Object.entries(v)) {
      if (!Array.isArray(v)) {
        keys++
        assert.ok(!EFFICACY_KEYS.has(k.toLowerCase()), `${where}: key ${path}.${k}`)
      }
      visit(child, `${path}.${k}`)
    }
  }
  visit(record, "$")
  assert.ok(keys > 0, `${where}: the sweep saw keys`)
}

export const studyOf = (search: Obj, id: string): Obj => {
  const s = (search.studies as Obj[]).find((x) => x.nct_id.value === id)
  assert.ok(s, `study ${id} in the record`)
  return s
}
export const requestOf = (search: Obj, id: string): Obj => {
  const r = (search.requests as Obj[]).find((x) => x.kind === "study" && x.nct_id === id)
  assert.ok(r, `study request ${id} in the record`)
  return r
}
export const values = (ls: Located[]) => ls.map((l) => l.value)

// ---------- a fake registry for searchTrials ----------

export interface Registry {
  deps: SearchDeps
  /** Every fetch, with the fake clock when it began and its init's redirect mode. */
  calls: { url: string; at: number; redirect: RequestRedirect | undefined }[]
  sleeps: number[]
  halts: () => number
  clock: { now: () => number; advance: (ms: number) => void }
}

/** deps over a fake clock (sleep advances it at once), `answer` as the registry, `halt` as given (default: never). */
export function registry(
  answer: (url: string, init: RequestInit | undefined, r: Registry) => Response | Promise<Response>,
  halt: () => Promise<RunHalt | null> = async () => null
): Registry {
  let t = Date.parse("2026-12-10T17:00:00.000Z")
  let halts = 0
  const r: Registry = {
    calls: [],
    sleeps: [],
    halts: () => halts,
    clock: { now: () => t, advance: (ms) => void (t += ms) },
    deps: {
      fetch: (async (input: unknown, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input)
        r.calls.push({ url, at: t, redirect: init?.redirect })
        return answer(url, init, r)
      }) as typeof fetch,
      now: () => t,
      sleep: async (ms: number) => {
        r.sleeps.push(ms)
        t += ms
      },
      halt: async () => {
        halts++
        return halt()
      },
    },
  }
  return r
}

/** The recorded registry for `drug`: each recorded URL answers its recorded bytes; `over` answers first when it returns. */
export function fixtureRegistry(
  drug: Drug,
  over: (url: string, init: RequestInit | undefined, r: Registry) => Response | undefined | Promise<Response | undefined> = () => undefined,
  halt?: () => Promise<RunHalt | null>
): Registry {
  const byUrl = new Map(loadFixture(drug).capture.requests.map((q) => [q.url, q.bytes!]))
  return registry(async (url, init, r) => {
    const o = await over(url, init, r)
    if (o) return o
    const bytes = byUrl.get(url)
    if (!bytes) return new Response("not recorded", { status: 404 })
    return new Response(new Uint8Array(bytes), { status: 200, headers: { "content-type": "application/json" } })
  }, halt)
}

/**
 * A fetch that never answers: it rejects only when its signal aborts. A ref'd timer keeps the loop alive meanwhile
 * (AbortSignal.timeout's is unref'd). Given `r`, the fake clock moves on by the real time the hang lasted.
 */
export function hang(init: RequestInit | undefined, r?: Registry): Promise<Response> {
  const { promise, reject } = Promise.withResolvers<Response>()
  const began = performance.now()
  const keep = setInterval(() => {}, 1000)
  const signal = init?.signal
  const stop = () => {
    clearInterval(keep)
    r?.clock.advance(Math.ceil(performance.now() - began))
    reject(signal?.reason ?? new DOMException("aborted", "AbortError"))
  }
  if (signal?.aborted) stop()
  else signal?.addEventListener("abort", stop)
  return promise
}

// ---------- storage ----------

export interface TrialRun {
  runId: string
  /** Azathioprine EC:00147, the known control. */
  azaId: string
  /** Teriflunomide EC:01600, the candidate. */
  teriId: string
}

export async function seedTrialRun(db: Db, owner = OWNER): Promise<TrialRun> {
  const runId = await createRun(db, owner, "rheumatoid arthritis", undefined, { mode: "deep" })
  const pick = (list: "candidates" | "known_controls") => ({ list, drugEcId: CANDIDATE_FIXTURE.result[list][0].drug_ec_id })
  const azaId = await saveCandidate(db, owner, runId, pick("known_controls"))
  const teriId = await saveCandidate(db, owner, runId, pick("candidates"))
  return { runId, azaId, teriId }
}

export async function counts(pg: PGlite): Promise<[number, number]> {
  const n = async (t: string) => Number((await pg.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${t}`)).rows[0].n)
  return [await n("trial_searches"), await n("evidence_artifacts")]
}

export async function storedRow(pg: PGlite, searchId: string): Promise<Obj> {
  return (await pg.query<Obj>(`SELECT * FROM trial_searches WHERE id = $1`, [searchId])).rows[0]
}

/** Rewrite a stored search (hash recomputed unless `hash` is given) with the table's own triggers off. */
export async function editSearch(pg: PGlite, searchId: string, edit: (search: Obj) => Obj, hash?: string): Promise<void> {
  const row = await storedRow(pg, searchId)
  const next = edit(structuredClone(row.search))
  await withUserTriggersOff(pg, "trial_searches", `UPDATE trial_searches SET search = $1::jsonb, search_sha256 = $2 WHERE id = $3`, [
    JSON.stringify(next),
    hash ?? sha256(canonical(next)),
    searchId,
  ])
}

/** The stored artifacts, by sha256. */
export async function storedArtifacts(pg: PGlite): Promise<Map<string, Uint8Array>> {
  const rows = (await pg.query<{ sha256: string; content: Uint8Array }>(`SELECT sha256, content FROM evidence_artifacts`)).rows
  return new Map(rows.map((r) => [r.sha256, new Uint8Array(r.content)]))
}
