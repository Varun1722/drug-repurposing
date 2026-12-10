// Shared setup for the 009 dossier tests (registry, export, routes, view, property). Written from the slice
// contract (docs/rolling-wave/heisenberg/slices/009-canonical-dossier-export.md) and the shared interface by an
// independent author: expected bytes, hashes, orders and timings are computed here from the stored rows and the
// fixtures, never taken from the code under test. Not a test file.

import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"

import { AssertionError } from "../lib/assert"
import { saveRecordedCandidate } from "../lib/candidate-records"
import type { Db } from "../lib/db"
import * as schema from "../lib/db-schema"
import {
  DossierError,
  appendCorrection,
  appendOutcome,
  lockPrediction,
  type CorrectionV1,
  type DecisionV1,
  type OutcomeV1,
} from "../lib/dossier-registry"
import type { ExportOptions } from "../lib/dossier-export"
import { saveClaim, type SaveClaimInput } from "../lib/evidence-records"
import type { RunMode } from "../lib/estimates"
import { createRun } from "../lib/runs"
import { newNeonHttpTestDb, type NeonHttpHook } from "./_neon-http"

export type Obj = Record<string, any>
export const OWNER = "user_test"
export const OTHER = "user_other"
const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url))
const raw = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url))
const json = (name: string) => JSON.parse(raw(name).toString("utf8")) as Obj

export const CANDIDATE_FIXTURE = json("candidate-ra.recorded.json")
export const CLAIMS = json("claim-teriflunomide.recorded.json")
export const DECISION = json("decision-teriflunomide.recorded.json")
export const OUTCOME = json("outcome-teriflunomide.recorded.json")
export const ARAVA_RAW = raw("openfda-arava-label.raw.json")
export const AUBAGIO_RAW = raw("openfda-aubagio-label.raw.json")
export const ARAVA_LABEL = (JSON.parse(ARAVA_RAW.toString("utf8")) as Obj).results[0] as Obj
export const AUBAGIO_LABEL = (JSON.parse(AUBAGIO_RAW.toString("utf8")) as Obj).results[0] as Obj

/** The contract's DECISION_POLICY_V1, written out from the contract text. */
export const CONTRACT_POLICY = {
  id: "heisenberg.decision.v1",
  verdicts: ["investigate", "defer", "set_aside", "abstain"],
  proposed_effects: ["symptom_relief", "disease_modification", "unknown"],
  rules: [
    "a prediction cites at least one claim of its own candidate",
    "a locked prediction is never edited; a change is a correction entry",
    "an outcome first available on or before the lock's UTC day is not a test of the prediction",
    "a trial registration is not an efficacy result",
  ],
}

/** The contract's not_exported list, as Amendment 3 (C5) pins it: eight items, this order. */
const NOT_EXPORTED_REASON = "schema revision 1 carries candidates, manifests, claims with their evidence passages, and registry entries"
export const NOT_EXPORTED = [
  ...["overlap_records", "stage_results", "stage_jobs", "spend_reservations", "docking_results", "chat_messages"].map((records) => ({
    records,
    reason: NOT_EXPORTED_REASON,
  })),
  {
    records: "evidence_artifacts",
    reason: "the export carries each passage with its artifact's sha256 and byte count; the whole artifact stays in storage and opens through the evidence page",
  },
  { records: "runs.title, runs.favorite, runs.status", reason: "a user can change them, so a revision's bytes would change" },
]

/** Keys in JavaScript's default string order, arrays in order, no whitespace (007a's canonical JSON). */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const o = value as Obj
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}
export const sha256 = (text: string | Uint8Array) => createHash("sha256").update(text).digest("hex")
export const utf8Bytes = (text: string) => Buffer.byteLength(text, "utf8")
export const at = (root: unknown, path: (string | number)[]): unknown => path.reduce<any>((v, k) => (v == null ? undefined : v[k]), root)

// ---------- stores ----------

export interface Store {
  db: Db
  pg: PGlite
  /** Only on the neon-http stand-in: each client call is one Neon HTTP request. */
  counter?: { calls: number; statements: { sql: string; params: unknown[] }[] }
  hook?: NeonHttpHook
  close: () => Promise<void>
}

export async function pgliteStore(dataDir?: string): Promise<Store> {
  const pg = new PGlite(dataDir)
  const db = drizzle(pg, { schema })
  await migrate(db, { migrationsFolder: MIGRATIONS })
  return { db: db as unknown as Db, pg, close: () => pg.close() }
}

export async function neonStore(): Promise<Store> {
  const n = await newNeonHttpTestDb()
  return { db: n.db, pg: n.pglite, counter: n.counter, hook: n.hook, close: n.close }
}

export const STORES: [string, () => Promise<Store>][] = [
  ["PGlite", () => pgliteStore()],
  ["neon-http", () => neonStore()],
]

export async function reset(pg: PGlite): Promise<void> {
  await pg.exec(`TRUNCATE runs CASCADE; TRUNCATE evidence_artifacts CASCADE`)
}

export async function scalar(pg: PGlite, query: string, params: unknown[] = []): Promise<number> {
  return Number((await pg.query<{ n: number }>(query, params)).rows[0].n)
}
export const entryCount = (pg: PGlite) => scalar(pg, `SELECT count(*)::int AS n FROM dossier_entries`)
export const exportCount = (pg: PGlite) => scalar(pg, `SELECT count(*)::int AS n FROM dossier_exports`)
export const claimCount = (pg: PGlite) => scalar(pg, `SELECT count(*)::int AS n FROM claim_records`)
/** [dossier_entries, dossier_exports] */
export const dossierRows = async (pg: PGlite) => [await entryCount(pg), await exportCount(pg)]

/** Run `sql` with the table's own triggers off (the immutability, seq and cap triggers), foreign keys still on. */
export async function withUserTriggersOff(pg: PGlite, table: string, sql: string, params: unknown[] = []): Promise<void> {
  await pg.exec(`ALTER TABLE ${table} DISABLE TRIGGER USER`)
  try {
    await pg.query(sql, params)
  } finally {
    await pg.exec(`ALTER TABLE ${table} ENABLE TRIGGER USER`)
  }
}

/** Rewrite a stored entry (its hash recomputed unless `hash` is given), so only the edited field is wrong. */
export async function editEntry(pg: PGlite, entryId: string, edit: (entry: Obj) => Obj, hash?: string): Promise<void> {
  const entry = (await pg.query<Obj>(`SELECT entry FROM dossier_entries WHERE id = $1`, [entryId])).rows[0].entry
  const next = edit(structuredClone(entry))
  await withUserTriggersOff(pg, "dossier_entries", `UPDATE dossier_entries SET entry = $1::jsonb, entry_sha256 = $2 WHERE id = $3`, [
    JSON.stringify(next),
    hash ?? sha256(canonical(next)),
    entryId,
  ])
}

/** Rewrite a stored export row with its CHECK lifted and put back NOT VALID (still checked on later inserts). */
export async function editExport(pg: PGlite, runId: string, revision: number, set: string, params: unknown[]): Promise<void> {
  const checks = (await pg.query<{ conname: string; def: string }>(
    `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'dossier_exports'::regclass AND contype = 'c'`
  )).rows
  for (const c of checks) await pg.exec(`ALTER TABLE dossier_exports DROP CONSTRAINT "${c.conname}"`)
  try {
    const n = params.length
    await withUserTriggersOff(pg, "dossier_exports", `UPDATE dossier_exports SET ${set} WHERE run_id = $${n + 1} AND revision = $${n + 2}`, [
      ...params,
      runId,
      revision,
    ])
  } finally {
    for (const c of checks) await pg.exec(`ALTER TABLE dossier_exports ADD CONSTRAINT "${c.conname}" ${c.def} NOT VALID`)
  }
}

/** Replace a stored body by `edit(parsed)`, canonical, with its hash and byte count recomputed (passes the CHECK). */
export async function editBody(pg: PGlite, runId: string, revision: number, edit: (body: Obj) => Obj): Promise<void> {
  const body = (await pg.query<{ body: string }>(`SELECT body FROM dossier_exports WHERE run_id = $1 AND revision = $2`, [runId, revision])).rows[0].body
  const next = canonical(edit(JSON.parse(body)))
  await editExport(pg, runId, revision, `body = $1, body_sha256 = $2, body_bytes = $3`, [next, sha256(next), utf8Bytes(next)])
}

export async function storedBody(pg: PGlite, runId: string, revision: number): Promise<Obj | undefined> {
  return (await pg.query<Obj>(`SELECT id, body, body_sha256, body_bytes, as_of_seq, schema_revision FROM dossier_exports WHERE run_id = $1 AND revision = $2`, [runId, revision])).rows[0]
}

// ---------- matchers ----------

export const isKind = (kind: string) => (e: unknown) => {
  assert.ok(e instanceof DossierError, `DossierError(${kind}), got ${String(e)}`)
  assert.equal(e.kind, kind, `kind ${kind}, got ${e.kind}: ${e.message}`)
  assert.equal(e.name, "DossierError")
  return true
}
/** A Postgres refusal naming `name` (constraint or message), through any driver wrapper. */
export const violates = (name: string) => (e: unknown) => {
  const chain: Obj[] = []
  for (let cur: unknown = e; cur && typeof cur === "object" && chain.length < 6; cur = (cur as Obj).cause) chain.push(cur as Obj)
  const text = chain.map((c) => `${c.message ?? ""} ${c.constraint ?? ""}`).join(" | ")
  assert.ok(text.includes(name), `refused by ${name}, got ${text}`)
  return true
}
export const assertsWith = (prefix: string, ...mentions: string[]) => (e: unknown) => {
  assert.ok(e instanceof AssertionError && !(e instanceof DossierError), `AssertionError "${prefix}", got ${String(e)}`)
  assert.ok(e.message.startsWith(prefix), `message starts with "${prefix}": ${e.message}`)
  for (const m of mentions) assert.ok(e.message.includes(m), `message names ${m}: ${e.message}`)
  return true
}

// ---------- the network ----------

/** Replace fetch with one that counts and throws; `restore` puts the real one back. */
export interface NetworkBlock {
  calls: () => number
  restore: () => void
}
export function blockNetwork(): NetworkBlock {
  const real = globalThis.fetch
  let calls = 0
  globalThis.fetch = (() => {
    calls++
    throw new Error("the network is unreachable in this test")
  }) as typeof fetch
  return { calls: () => calls, restore: () => void (globalThis.fetch = real) }
}

// ---------- the recorded run ----------

export type Pick = { list: "candidates" | "known_controls" | "excluded"; drugEcId: string }

/** One picked row of a recorded result, saved through 007a. */
export async function saveCandidate(db: Db, owner: string, runId: string, pick: Pick, result: Obj = CANDIDATE_FIXTURE.result): Promise<string> {
  const f = structuredClone(CANDIDATE_FIXTURE)
  const ids = await saveRecordedCandidate(db, owner, runId, {
    request: f.request,
    jobId: f.job_id,
    recordedAt: f.recorded_at,
    result: structuredClone(result),
    pick,
    code: { web: { state: "pinned", value: "0123456789abcdef0123456789abcdef01234567" }, stage1: f.pins.stage1_code },
    policy: f.pins.policy,
    budget: f.pins.budget,
    parentRunId: f.pins.parent_run_id,
  })
  assert.ok(ids, "the candidate saves")
  return ids.candidateId
}

/** A 007b claim from `fixture` (the ARAVA claims file has `claims[n]`, the outcome file has `claim`). */
export function claimInput(fixture: Obj, claim: Obj, candidateId: string, bytes: Uint8Array): SaveClaimInput {
  const f = structuredClone(fixture)
  const c = structuredClone(claim)
  return {
    candidateId,
    text: c.text,
    state: c.state,
    unverifiedReason: c.unverified_reason,
    evidence: c.evidence.map((e: Obj) => ({
      source: f.source,
      artifact: { bytes: new Uint8Array(bytes), mediaType: "application/json" as const },
      terms: f.terms,
      dates: f.dates,
      normalizer: f.normalizer,
      locator: e.locator,
      passage: e.passage,
      conditions: e.conditions,
      direction: e.direction,
      units: e.units,
    })),
  }
}
export const aravaClaim = (n: number, candidateId: string) => claimInput(CLAIMS, CLAIMS.claims[n], candidateId, ARAVA_RAW)
export const aubagioClaim = (candidateId: string) => claimInput(OUTCOME, OUTCOME.claim, candidateId, AUBAGIO_RAW)
/** An unverified claim with its own text (so its own row), for caps and other candidates. */
export const unverifiedClaim = (candidateId: string, text: string, reason = "not searched in this test"): SaveClaimInput => ({
  candidateId,
  text,
  state: "unverified",
  unverifiedReason: reason,
  evidence: [],
})

export async function saveOk(db: Db, owner: string, runId: string, input: SaveClaimInput): Promise<{ claimId: string; evidenceIds: string[] }> {
  const ids = await saveClaim(db, owner, runId, input)
  assert.ok(ids, "the claim saves")
  return ids
}

export interface Seeded {
  runId: string
  /** Teriflunomide EC:01600, list candidates: the prediction's candidate. */
  candidateId: string
  controlId: string
  excludedId: string
  linked: { claimId: string; evidenceIds: string[] }
  unverified: { claimId: string; evidenceIds: string[] }
  /** The outcome's own claim over the AUBAGIO label, on the same candidate. */
  outcomeClaim: { claimId: string; evidenceIds: string[] }
}

const pickOf = (list: Pick["list"]): Pick => ({ list, drugEcId: CANDIDATE_FIXTURE.result[list][0].drug_ec_id })

/** The demo run: three candidates (one per list) under one manifest, the two ARAVA claims and the AUBAGIO claim. */
export async function seedRun(db: Db, owner = OWNER, options: { mode?: RunMode; disease?: string; result?: Obj } = {}): Promise<Seeded> {
  const runId = await createRun(db, owner, options.disease ?? "rheumatoid arthritis", undefined, { mode: options.mode ?? "deep" })
  const result = options.result ?? CANDIDATE_FIXTURE.result
  const candidateId = await saveCandidate(db, owner, runId, pickOf("candidates"), result)
  const controlId = await saveCandidate(db, owner, runId, pickOf("known_controls"), result)
  const excludedId = await saveCandidate(db, owner, runId, pickOf("excluded"), result)
  const linked = await saveOk(db, owner, runId, aravaClaim(0, candidateId))
  const unverified = await saveOk(db, owner, runId, aravaClaim(1, candidateId))
  const outcomeClaim = await saveOk(db, owner, runId, aubagioClaim(candidateId))
  return { runId, candidateId, controlId, excludedId, linked, unverified, outcomeClaim }
}

/** The decision fixture's entry, filled as the fixture says (cites by position, the pinned policy). */
export function decisionEntry(s: Seeded, policySha256: string): Obj {
  const saved = [s.linked, s.unverified]
  const cites = DECISION.cites.claims as { index: number; evidence_ordinals: number[] }[]
  return {
    ...structuredClone(DECISION.entry),
    candidate: structuredClone(DECISION.candidate),
    disease: structuredClone(DECISION.disease),
    cites: {
      claim_ids: cites.map((c) => saved[c.index].claimId),
      evidence_ids: cites.flatMap((c) => c.evidence_ordinals.map((o) => saved[c.index].evidenceIds[o])),
    },
    policy: { id: "heisenberg.decision.v1", sha256: policySha256 },
  }
}
export const outcomeEntry = (s: Seeded): Obj => ({ ...structuredClone(OUTCOME.entry), cites: { claim_ids: [s.outcomeClaim.claimId] } })
export const correctionEntry = (): Obj => structuredClone(OUTCOME.correction.entry)

// Invalid entries are the point of many tests, so entries cross as the declared types here.
export const lock = (db: Db, owner: string, runId: string, candidateId: string, entry: Obj) =>
  lockPrediction(db, owner, runId, { candidateId, entry: entry as DecisionV1 })
export const outcome = (db: Db, owner: string, runId: string, decisionId: string, entry: Obj) =>
  appendOutcome(db, owner, runId, { decisionId, entry: entry as OutcomeV1 })
export const correction = (db: Db, owner: string, runId: string, refersTo: string, entry: Obj) =>
  appendCorrection(db, owner, runId, { refersTo, entry: entry as CorrectionV1 })

export const FULL_RIGHTS = ["CC0-1.0"]
export function exportOptions(over: Partial<ExportOptions> = {}): ExportOptions {
  return { schemaRevision: 1, asOfSeq: 0, ordering: "v1", rights: { licences: [...FULL_RIGHTS] }, bytesMax: 1024 * 1024, entriesMax: 100, ...over }
}

// ---------- the expected export, computed from the stored rows ----------

export const RECORDED_AT_SQL = `to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** The contract's timing rule, written here: the UTC date of first_available against the lock's UTC date. */
export function expectedTiming(lockRecordedAt: string, firstAvailable: Obj): "after_lock" | "before_lock" | "unknown" {
  if (firstAvailable.state !== "pinned") return "unknown"
  return firstAvailable.value.slice(0, 10) > lockRecordedAt.slice(0, 10) ? "after_lock" : "before_lock"
}

/**
 * The export JSON of schema revision 1 for the run's stored rows, as the contract defines it (with Amendment 1:
 * `records_as_of` is the greatest created_at among the candidate, manifest and claim rows carried; given, it filters
 * the rows; omitted, it is computed from every row now stored).
 */
export async function expectedDossier(pg: PGlite, runId: string, o: ExportOptions & { revision: number; recordsAsOf?: string | null }): Promise<Obj> {
  const q = async (sql: string) => (await pg.query<Obj>(sql, [runId])).rows
  const created = `to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created`
  const [run] = await q(`SELECT id, disease FROM runs WHERE id = $1`)
  const allManifests = await q(`SELECT id, manifest, manifest_sha256, ${created} FROM run_manifests WHERE run_id = $1`)
  const allCands = await q(`SELECT id, manifest_id, list, drug_ec_id, row, row_sha256, ${created} FROM candidate_hypotheses WHERE run_id = $1`)
  const allClaims = await q(`SELECT id, candidate_id, claim, claim_sha256, ${created} FROM claim_records WHERE run_id = $1`)
  const times = [...allManifests, ...allCands, ...allClaims].map((r) => r.created as string).sort(cmp)
  const recordsAsOf = o.recordsAsOf === undefined ? (times.at(-1) ?? null) : o.recordsAsOf
  const carried = (r: Obj) => recordsAsOf !== null && r.created <= recordsAsOf
  const manifests = allManifests
    .filter(carried)
    .sort((a, b) => cmp(a.id, b.id))
    .map((m) => ({ manifest_id: m.id, manifest_sha256: m.manifest_sha256, manifest: m.manifest }))
  const cands = allCands.filter(carried).sort((a, b) => cmp(a.list, b.list) || cmp(a.drug_ec_id, b.drug_ec_id) || cmp(a.id, b.id))
  const claims = allClaims.filter(carried).sort((a, b) => cmp(a.created, b.created) || cmp(a.id, b.id))
  const claimIds = new Set(claims.map((c) => c.id))
  const evidence = (await q(`SELECT id, claim_id, ordinal, record, record_sha256 FROM evidence_records WHERE run_id = $1`))
    .filter((e) => claimIds.has(e.claim_id))
    .sort((a, b) => a.ordinal - b.ordinal)
  const entries = (
    await pg.query<Obj>(
      `SELECT id, seq, kind, candidate_id, refers_to, ${RECORDED_AT_SQL} AS recorded_at, entry, entry_sha256 FROM dossier_entries WHERE run_id = $1 AND seq <= $2`,
      [runId, o.asOfSeq]
    )
  ).rows.sort((a, b) => a.seq - b.seq)

  const omitted: Obj[] = []
  const candidates = cands.map((c) => ({
    candidate_id: c.id,
    manifest_id: c.manifest_id,
    list: c.list,
    drug_ec_id: c.drug_ec_id,
    row: c.row,
    row_sha256: c.row_sha256,
    claims: claims
      .filter((cl) => cl.candidate_id === c.id)
      .map((cl) => ({
        claim_id: cl.id,
        claim_sha256: cl.claim_sha256,
        claim: cl.claim,
        evidence: evidence
          .filter((e) => e.claim_id === cl.id)
          .map((e) => {
            const allowed = o.rights.licences.includes(e.record.terms.licence)
            const reason = `licence_not_in_rights_policy: ${e.record.terms.licence}`
            if (!allowed) omitted.push({ evidence_id: e.id, reason })
            return { evidence_id: e.id, ordinal: e.ordinal, record_sha256: e.record_sha256, record: allowed ? e.record : null, omitted: allowed ? null : { reason } }
          }),
      })),
  }))
  const byId = new Map(entries.map((e) => [e.id, e]))
  return {
    schema: "heisenberg.dossier",
    schema_revision: 1,
    run: { run_id: run.id, disease: run.disease },
    revision: o.revision,
    as_of_seq: o.asOfSeq,
    records_as_of: recordsAsOf,
    options: { ordering: o.ordering, rights: { licences: o.rights.licences }, bytes_max: o.bytesMax, entries_max: o.entriesMax },
    manifests,
    candidates,
    entries: entries.map((e) => ({
      entry_id: e.id,
      seq: e.seq,
      kind: e.kind,
      candidate_id: e.candidate_id,
      refers_to: e.refers_to,
      recorded_at: e.recorded_at,
      entry: e.entry,
      entry_sha256: e.entry_sha256,
      timing: e.kind === "outcome" ? expectedTiming(byId.get(e.refers_to)!.recorded_at, e.entry.first_available) : null,
    })),
    omitted,
    not_exported: NOT_EXPORTED,
    counts: {
      candidates: candidates.length,
      claims: claims.length,
      evidence: evidence.length,
      entries: entries.length,
      omitted: omitted.length,
    },
  }
}

// ---------- reading rendered markup ----------

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"])
export interface Element {
  tag: string
  html: string
}
/** Every element of react-dom's static markup (well formed; `<` and `>` in text and attributes are escaped). */
export function elements(html: string): Element[] {
  const out: Element[] = []
  const open: { tag: string; start: number }[] = []
  for (const m of html.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g)) {
    const [whole, closing, tag, selfClosing] = m
    const at = m.index ?? 0
    if (closing === "") {
      if (selfClosing === "" && !VOID_TAGS.has(tag)) open.push({ tag, start: at })
      continue
    }
    const i = open.map((o) => o.tag).lastIndexOf(tag)
    if (i < 0) continue
    out.push({ tag, html: html.slice(open[i].start, at + whole.length) })
    open.length = i
  }
  return out
}
/** react-dom's text escaping, so a stored string can be found in the markup. */
export const esc = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;")
export const unesc = (text: string) =>
  text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
/** The visible text of some markup. */
export const textOf = (html: string) => unesc(html.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()
/** The smallest element whose markup holds every piece (raw markup strings), or undefined. */
export function smallest(html: string, pieces: string[], where: (e: Element) => boolean = () => true): Element | undefined {
  return elements(html)
    .filter((e) => pieces.every((p) => e.html.includes(p)) && where(e))
    .sort((a, b) => a.html.length - b.html.length)[0]
}
/** The text of every `<dd>` whose `<dt>` matches `label`, in order. */
export function rows(html: string, label: RegExp): string[] {
  return [...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/g)].filter((m) => label.test(textOf(m[1]))).map((m) => textOf(m[2]))
}
/** The one row labelled `label` inside the smallest element holding `within` that has such a row. */
export function rowIn(html: string, within: string, label: RegExp): string {
  const scope = smallest(html, [within], (e) => rows(e.html, label).length > 0)
  assert.ok(scope, `a block holding ${within.slice(0, 40)}… with a row labelled ${label}`)
  const found = rows(scope.html, label)
  assert.equal(found.length, 1, `one row labelled ${label} in the block of ${within.slice(0, 40)}…`)
  return found[0]
}
