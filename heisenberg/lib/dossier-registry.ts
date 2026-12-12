// A run's append-only registry (docs/rolling-wave/heisenberg/slices/009-canonical-dossier-export.md): locked
// predictions (`decision`), public outcomes that refer to them, and corrections that refer to any earlier entry.
// Each entry is version-tagged JSON, hashed canonically; `seq` and `recorded_at` are columns outside the hash, so
// a replayed append returns the same row. Like lib/runs.ts, every function takes the caller's owner id.
//
// Input is external data: validated in full and refused (DossierError) before any write. Each append is one SQL
// statement (owner check, citation and independence checks, insert); a refusal's reason comes from a fresh read
// after it (tigerstyle §4.7). The registry's read re-asserts every rule on the stored side.

import { sql, type SQL } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, PinSchema, sha256, text as storableText, type Pin } from "./candidate-records"
import type { Db } from "./db"
import { CANDIDATE_LISTS } from "./db-schema"
import { DOSSIER_EDGES_PER_CANDIDATE_MAX } from "./dossier-run"
import { CEILINGS, type RunMode } from "./estimates"
import { CLAIMS_PER_CANDIDATE_MAX, EVIDENCE_PER_CLAIM_MAX, hasConstraint } from "./evidence-records"
import { isRunId } from "./runs"

export { CLAIMS_PER_CANDIDATE_MAX }
/** Entries per run: 10 candidate dossiers (Deep's dossiersMax), each a prediction, its outcomes and corrections. */
export const DOSSIER_ENTRIES_PER_RUN_MAX = 100
/** Canonical UTF-8 bytes of one entry's JSON; the fixture decision is about 2 KB. */
export const DOSSIER_ENTRY_BYTES_MAX = 16 * 1024
/** UTF-16 code units of a decision's rationale. */
export const RATIONALE_CHARS_MAX = 2000
/** UTF-16 code units of every other free text of an entry. */
export const ENTRY_TEXT_CHARS_MAX = 1000
/** Evidence ids one decision may cite: every evidence of its claims at their caps (20 claims × 8). */
const EVIDENCE_IDS_MAX = CLAIMS_PER_CANDIDATE_MAX * EVIDENCE_PER_CLAIM_MAX
const SCHEMA_VERSION = 1
const DOSSIER_CAP_CONSTRAINT = "dossier_entries_dossier_cap"
const RUN_CAP_CONSTRAINT = "dossier_entries_run_cap"

export const DECISION_POLICY_V1 = {
  id: "heisenberg.decision.v1",
  verdicts: ["investigate", "defer", "set_aside", "abstain"],
  proposed_effects: ["symptom_relief", "disease_modification", "unknown"],
  rules: [
    "a prediction cites at least one claim of its own candidate",
    "a locked prediction is never edited; a change is a correction entry",
    "an outcome first available on or before the lock's UTC day is not a test of the prediction",
    "a trial registration is not an efficacy result",
  ],
} as const
export const DECISION_POLICY_SHA256: string = sha256(canonicalJson(DECISION_POLICY_V1))
/** Decision v2 (010c Amendment 1): v1's policy, its first rule widened to the candidate's dossier edges. */
export const DECISION_POLICY_V2 = {
  ...DECISION_POLICY_V1,
  id: "heisenberg.decision.v2",
  rules: ["a prediction cites at least one claim or dossier edge of its own candidate", ...DECISION_POLICY_V1.rules.slice(1)],
} as const
export const DECISION_POLICY_V2_SHA256: string = sha256(canonicalJson(DECISION_POLICY_V2))
/** A v2 rationale for a verdict other than the cited review's proposal starts with this, then says why. */
export const OVERRIDE_PREFIX = "Override:"

export type DossierErrorKind =
  | "invalid"
  | "dangling"
  | "restricted"
  | "over_cap"
  | "already_locked"
  | "not_independent"
  | "conflict"
  | "unsupported_version"

/** A refused append or export, or an unreadable record. The message names the failing path or rule only. */
export class DossierError extends Error {
  name = "DossierError"
  readonly kind: DossierErrorKind
  constructor(kind: DossierErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

// ---------- schemas ----------

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, "not a lower-case uuid")
const freeText = storableText.min(1)

const DecisionV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  kind: z.literal("decision"),
  candidate: z.strictObject({ drug_ec_id: z.string().regex(/^EC:\d+$/), list: z.enum(CANDIDATE_LISTS) }),
  disease: z.strictObject({ mondo_id: z.string().regex(/^MONDO:\d{7}$/), name: freeText }),
  verdict: z.enum(DECISION_POLICY_V1.verdicts),
  proposed_effect: z.enum(DECISION_POLICY_V1.proposed_effects),
  effect_basis: freeText,
  endpoint: PinSchema,
  statement: freeText,
  rationale: freeText,
  disconfirming_check: freeText,
  decisive_unknown: freeText,
  cites: z.strictObject({ claim_ids: z.array(uuid).min(1), evidence_ids: z.array(uuid) }),
  policy: z.strictObject({ id: z.literal(DECISION_POLICY_V1.id), sha256: z.string() }),
  decided_by: PinSchema,
})
const OutcomeV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  kind: z.literal("outcome"),
  observation_kind: z.enum(["trial_registration", "trial_result", "assay", "label_statement", "publication"]),
  addresses: z.enum(["efficacy", "exposure", "safety", "registration"]),
  result: z.enum(["positive", "null_result", "negative", "inconclusive", "registration_only"]),
  statement: freeText,
  cites: z.strictObject({ claim_ids: z.array(uuid).min(1) }),
  source_status: PinSchema,
  population: PinSchema,
  comparator: PinSchema,
  controls: PinSchema,
  uncertainty: PinSchema,
  first_available: PinSchema,
  independence: freeText,
})
const CorrectionV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  kind: z.literal("correction"),
  corrects: freeText,
  text: freeText,
  reason: freeText,
})

export const EntryV1Schema = z.discriminatedUnion("kind", [DecisionV1Schema, OutcomeV1Schema, CorrectionV1Schema])
export type DecisionV1 = z.output<typeof DecisionV1Schema>
export type OutcomeV1 = z.output<typeof OutcomeV1Schema>
export type CorrectionV1 = z.output<typeof CorrectionV1Schema>
export type EntryV1 = DecisionV1 | OutcomeV1 | CorrectionV1
const SCHEMA_BY_KIND = { decision: DecisionV1Schema, outcome: OutcomeV1Schema, correction: CorrectionV1Schema } as const

/** A v1 decision citing one dossier review of its candidate and at least one of that review's edges (claims may be none). */
const DecisionV2Schema = DecisionV1Schema.extend({
  schema_version: z.literal(2),
  cites: z.strictObject({ claim_ids: z.array(uuid), evidence_ids: z.array(uuid), review_id: uuid, edge_ids: z.array(uuid).min(1) }),
  policy: z.strictObject({ id: z.literal(DECISION_POLICY_V2.id), sha256: z.string() }),
})
export type DecisionV2 = z.output<typeof DecisionV2Schema>
/** Every entry a registry holds: v1's three kinds, and decision v2. */
export type Entry = EntryV1 | DecisionV2

export interface RegistryEntry {
  entryId: string
  runId: string
  seq: number
  kind: EntryV1["kind"]
  candidateId: string
  refersTo: string | null
  /** "YYYY-MM-DDTHH:MM:SS.ffffffZ", UTC, formatted in SQL (a JavaScript Date drops microseconds). */
  recordedAt: string
  entry: Entry
  entrySha256: string
}

/** A registry entry of version 1: what schema revision 1 of the export carries. */
export type RegistryEntryV1 = RegistryEntry & { entry: EntryV1 }

export interface Appended {
  entryId: string
  seq: number
  recordedAt: string
}

// ---------- rules shared by append and read ----------

/** The free texts of an entry and their caps, in UTF-16 code units. */
function textCaps(entry: Entry): [string, string, number][] {
  const other = (path: string, value: string): [string, string, number] => [path, value, ENTRY_TEXT_CHARS_MAX]
  switch (entry.kind) {
    case "decision":
      return [
        other("statement", entry.statement),
        other("effect_basis", entry.effect_basis),
        ["rationale", entry.rationale, RATIONALE_CHARS_MAX],
        other("disconfirming_check", entry.disconfirming_check),
        other("decisive_unknown", entry.decisive_unknown),
      ]
    case "outcome":
      return [other("statement", entry.statement), other("independence", entry.independence)]
    case "correction":
      return [other("corrects", entry.corrects), other("text", entry.text), other("reason", entry.reason)]
    default: {
      const never: never = entry
      return never
    }
  }
}

/** The first cap the entry breaks, as `path: size > max`, or null. */
function capProblem(entry: Entry): string | null {
  for (const [path, value, max] of textCaps(entry)) {
    if (value.length > max) return `entry.${path}: ${value.length} > ${max}`
  }
  if (entry.kind !== "correction" && entry.cites.claim_ids.length > CLAIMS_PER_CANDIDATE_MAX) {
    return `entry.cites.claim_ids: ${entry.cites.claim_ids.length} > ${CLAIMS_PER_CANDIDATE_MAX}`
  }
  if (entry.kind === "decision" && entry.cites.evidence_ids.length > EVIDENCE_IDS_MAX) {
    return `entry.cites.evidence_ids: ${entry.cites.evidence_ids.length} > ${EVIDENCE_IDS_MAX}`
  }
  if (entry.kind === "decision" && entry.schema_version === 2 && entry.cites.edge_ids.length > DOSSIER_EDGES_PER_CANDIDATE_MAX) {
    return `entry.cites.edge_ids: ${entry.cites.edge_ids.length} > ${DOSSIER_EDGES_PER_CANDIDATE_MAX}`
  }
  const bytes = Buffer.byteLength(canonicalJson(entry), "utf8")
  if (bytes > DOSSIER_ENTRY_BYTES_MAX) return `entry: ${bytes} bytes > ${DOSSIER_ENTRY_BYTES_MAX}`
  return null
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const CALENDAR_DATE = z.iso.date()
const hasDuplicates = (ids: readonly string[]) => new Set(ids).size !== ids.length

/** The first rule beyond the schema the entry breaks (v1's, and v2's policy and edge ids), or null. */
function ruleProblem(entry: Entry): string | null {
  if (entry.kind === "decision") {
    const [policySha, name] = entry.schema_version === 2 ? [DECISION_POLICY_V2_SHA256, "DECISION_POLICY_V2_SHA256"] : [DECISION_POLICY_SHA256, "DECISION_POLICY_SHA256"]
    if (entry.policy.sha256 !== policySha) return `entry.policy.sha256: not ${name}`
    if (hasDuplicates(entry.cites.claim_ids)) return "entry.cites.claim_ids: duplicate id"
    if (hasDuplicates(entry.cites.evidence_ids)) return "entry.cites.evidence_ids: duplicate id"
    if ("edge_ids" in entry.cites && hasDuplicates(entry.cites.edge_ids)) return "entry.cites.edge_ids: duplicate id"
  } else if (entry.kind === "outcome") {
    if (hasDuplicates(entry.cites.claim_ids)) return "entry.cites.claim_ids: duplicate id"
    const registration = entry.observation_kind === "trial_registration"
    // A registration is not efficacy: registration_only, addressing registration, iff it is a registration.
    if ((entry.result === "registration_only") !== registration) return "entry.result: registration_only iff a trial registration"
    if ((entry.addresses === "registration") !== registration) return "entry.addresses: registration iff a trial registration"
    const first = entry.first_available
    if (first.state === "pinned" && !CALENDAR_DATE.safeParse(first.value).success) {
      return "entry.first_available.value: not a YYYY-MM-DD calendar date"
    }
  }
  return null
}

/**
 * Pure. after_lock when the outcome was first available on a UTC day after the lock's day; before_lock on the
 * same day or earlier (a date has no time of day); unknown when first availability is not pinned.
 */
export function outcomeTiming(lockRecordedAt: string, firstAvailable: Pin): "after_lock" | "before_lock" | "unknown" {
  if (firstAvailable.state !== "pinned") return "unknown"
  assert(ISO_DATE.test(firstAvailable.value), "outcomeTiming: first_available is not a YYYY-MM-DD date")
  if (firstAvailable.value > lockRecordedAt.slice(0, 10)) return "after_lock"
  return "before_lock"
}

const versionOf = (stored: unknown) =>
  stored !== null && typeof stored === "object" && "schema_version" in stored ? stored.schema_version : undefined

/** Validate an input entry of one kind: version, strict schema, caps, rules. Throws DossierError. */
function parseEntry<K extends EntryV1["kind"]>(kind: K, input: unknown): Extract<EntryV1, { kind: K }> {
  if (versionOf(input) !== undefined && versionOf(input) !== SCHEMA_VERSION) {
    throw new DossierError("unsupported_version", "entry.schema_version")
  }
  const parsed = SCHEMA_BY_KIND[kind].safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    // Strict objects: every key on the path is a fixed schema key, so the path holds no input text.
    const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
    throw new DossierError("invalid", `entry${path}: ${issue.code}`)
  }
  const entry = parsed.data as Extract<EntryV1, { kind: K }>
  const overCap = capProblem(entry)
  if (overCap !== null) throw new DossierError("over_cap", overCap)
  const broken = ruleProblem(entry)
  if (broken !== null) throw new DossierError("invalid", broken)
  return entry
}

// ---------- append ----------

const recordedAtText = (column: string) => sql.raw(`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`)
/** A JSON array of uuids as a SQL set. */
const idSet = (ids: readonly string[]) => sql`(SELECT value::uuid FROM jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))`

interface Stored {
  id: string
  seq: number
  recorded_at: string
  kind: string
  candidate_id: string
  refers_to: string | null
}

/**
 * The one append statement. `checks` defines CTE `ok (run_id, candidate_id, refers_to)`: one row when the run is
 * the caller's and every citation and independence check passes. ON CONFLICT DO NOTHING (an UPDATE is refused by
 * the immutability trigger), then the existing row of an identical replay. Trigger caps map to over_cap.
 */
async function appendRow(db: Db, kind: EntryV1["kind"], entry: Entry, checks: SQL): Promise<Appended | null> {
  const json = canonicalJson(entry)
  const hash = sha256(json)
  let result
  try {
    result = await db.execute(sql`
      WITH ${checks},
      ins AS (
        INSERT INTO dossier_entries (run_id, kind, candidate_id, refers_to, entry, entry_sha256)
        SELECT run_id, ${kind}, candidate_id, refers_to, ${json}::jsonb, ${hash} FROM ok
        ON CONFLICT DO NOTHING
        RETURNING id, seq, recorded_at
      )
      SELECT id, seq, ${recordedAtText("recorded_at")} AS recorded_at FROM ins
      UNION ALL
      SELECT d.id, d.seq, ${recordedAtText("d.recorded_at")} FROM dossier_entries d
      JOIN ok ON d.run_id = ok.run_id AND d.candidate_id = ok.candidate_id AND d.refers_to IS NOT DISTINCT FROM ok.refers_to
      WHERE d.entry_sha256 = ${hash} AND d.kind = ${kind} AND NOT EXISTS (SELECT 1 FROM ins)`)
  } catch (error) {
    if (hasConstraint(error, DOSSIER_CAP_CONSTRAINT)) throw new DossierError("over_cap", "candidate dossiers exceed the run mode's dossiersMax")
    if (hasConstraint(error, RUN_CAP_CONSTRAINT)) throw new DossierError("over_cap", `run holds more than ${DOSSIER_ENTRIES_PER_RUN_MAX} entries`)
    throw error
  }
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const rows = (result as unknown as { rows: Pick<Stored, "id" | "seq" | "recorded_at">[] }).rows
  if (rows.length === 0) return null
  return { entryId: rows[0].id, seq: Number(rows[0].seq), recordedAt: rows[0].recorded_at }
}

/** After a refused append: the existing entries with this hash in the run (fresh read, one statement with `facts`). */
async function readFacts<T>(db: Db, runId: string, hash: string, facts: SQL): Promise<T & { existing: Stored[] | null }> {
  const result = await db.execute(sql`SELECT f.*,
    (SELECT json_agg(json_build_object('id', d.id, 'seq', d.seq, 'recorded_at', ${recordedAtText("d.recorded_at")},
       'kind', d.kind, 'candidate_id', d.candidate_id, 'refers_to', d.refers_to))
     FROM dossier_entries d WHERE d.run_id = ${runId} AND d.entry_sha256 = ${hash}) AS existing
    FROM (SELECT ${facts}) f`)
  const rows = (result as unknown as { rows: (T & { existing: Stored[] | null })[] }).rows
  assert(rows.length === 1, "a refusal read returned no row")
  return rows[0]
}

/** An identical entry already stored at this place (the replay a concurrent append committed), or null. */
function replayOf(existing: Stored[] | null, kind: string, candidateId: string, refersTo: string | null): Appended | null {
  for (const row of existing ?? []) {
    if (row.kind === kind && row.candidate_id === candidateId && row.refers_to === refersTo) {
      return { entryId: row.id, seq: Number(row.seq), recordedAt: row.recorded_at }
    }
  }
  return null
}

const ownedRun = (runId: string, ownerId: string) => sql`EXISTS (SELECT 1 FROM runs WHERE id = ${runId} AND owner_id = ${ownerId})`

/** What decision v2 adds to the lock: its SQL condition in `ok`, its facts after a refusal, and the refusal they explain. */
interface DecisionExtra {
  ok: SQL
  facts: SQL
  refuse: (facts: Record<string, unknown>) => void
}

/**
 * Lock one prediction about a saved candidate: a v1 decision, or a v2 decision citing a dossier review of the
 * candidate and edges of that review (010c Amendment 1). Throws DossierError (nothing written): invalid, over_cap,
 * unsupported_version (input); dangling (an unknown candidate, a cited claim not of this candidate, an evidence id
 * outside the cited claims; v2: a review not of this candidate, an edge not of the cited review); invalid (candidate
 * or disease not the saved row's and manifest's; v2: a verdict other than the review's proposal without a rationale
 * starting "Override:"); already_locked (the candidate has a different prediction); over_cap (dossier or entry cap).
 * Null when the run is not the caller's or an id is not a uuid. An identical replay returns the same entry.
 */
export async function lockPrediction(
  db: Db,
  ownerId: string,
  runId: string,
  input: { candidateId: string; entry: DecisionV1 | DecisionV2 }
): Promise<Appended | null> {
  if (versionOf(input.entry) === 2) return lockDecisionV2(db, ownerId, runId, input.candidateId, input.entry)
  const entry = parseEntry("decision", input.entry)
  return lockDecision(db, ownerId, runId, input.candidateId, entry, null)
}

/** The v2 entry checked as input: schema, caps, policy and duplicate ids (the review and edges are checked in SQL). */
function parseDecisionV2(input: unknown): DecisionV2 {
  const parsed = DecisionV2Schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const path = issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")
    throw new DossierError("invalid", `entry${path}: ${issue.code}`)
  }
  const overCap = capProblem(parsed.data)
  if (overCap !== null) throw new DossierError("over_cap", overCap)
  const broken = ruleProblem(parsed.data)
  if (broken !== null) throw new DossierError("invalid", broken)
  return parsed.data
}

/** A rationale that states an override: "Override:" and then a reason. */
export const isOverride = (rationale: string) => rationale.startsWith(OVERRIDE_PREFIX) && rationale.slice(OVERRIDE_PREFIX.length).trim() !== ""

async function lockDecisionV2(db: Db, ownerId: string, runId: string, candidateId: string, input: unknown): Promise<Appended | null> {
  const entry = parseDecisionV2(input)
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = candidateId.toLowerCase()
  const { review_id: reviewId, edge_ids: edgeIds } = entry.cites
  const override = isOverride(entry.rationale)
  // The candidate's newest review (A5): no review of the candidate with a higher seq.
  const newest = sql`NOT EXISTS (SELECT 1 FROM dossier_reviews later WHERE later.candidate_id = rv.candidate_id AND later.seq > rv.seq)`
  const reviewRow = sql`(SELECT row_to_json(x) FROM (SELECT rv.candidate_id, rv.review #>> '{proposal,verdict}' AS verdict, ${newest} AS newest FROM dossier_reviews rv
    WHERE rv.id = ${reviewId} AND rv.run_id = ${run}) x)`
  const edgesFound = sql`(SELECT count(*)::int FROM dossier_edges e WHERE e.run_id = ${run} AND e.review_id = ${reviewId} AND e.id IN ${idSet(edgeIds)})`
  return lockDecision(db, ownerId, runId, candidateId, entry, {
    ok: sql`EXISTS (SELECT 1 FROM dossier_reviews rv WHERE rv.id = ${reviewId} AND rv.run_id = ${run} AND rv.candidate_id = ${candidate} AND ${newest}
        AND (rv.review #>> '{proposal,verdict}' = ${entry.verdict} OR ${override}::boolean))
      AND ${edgesFound} = ${edgeIds.length}::int`,
    facts: sql`${reviewRow} AS review, ${edgesFound} AS edges_found`,
    refuse: (f) => {
      const review = f.review as { candidate_id: string; verdict: string | null; newest: boolean } | null
      if (review === null || review.candidate_id !== candidate) throw new DossierError("dangling", "entry.cites.review_id: not a dossier review of this candidate")
      if (!review.newest) throw new DossierError("invalid", "entry.cites.review_id: not the candidate's newest dossier review")
      if (f.edges_found !== edgeIds.length) throw new DossierError("dangling", "entry.cites.edge_ids: not edges of the cited review")
      if (review.verdict !== entry.verdict && !override) {
        throw new DossierError("invalid", `entry.rationale: a verdict other than the review's proposal needs a rationale starting "${OVERRIDE_PREFIX}" with its reason`)
      }
    },
  })
}

/** The one append statement of a decision (v1's checks, and v2's `extra`), then a refusal's reason from one fresh read. */
async function lockDecision(db: Db, ownerId: string, runId: string, candidateId: string, entry: DecisionV1 | DecisionV2, extra: DecisionExtra | null): Promise<Appended | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = candidateId.toLowerCase()
  const claims = idSet(entry.cites.claim_ids)
  const evidence = idSet(entry.cites.evidence_ids)
  const disease = sql`m.manifest #>> '{envelope,disease,mondo_id}' AS mondo_id, m.manifest #>> '{envelope,disease,name}' AS name`
  const candidateRow = sql`SELECT h.id, h.run_id, h.list, h.drug_ec_id, ${disease} FROM candidate_hypotheses h
    JOIN run_manifests m ON m.id = h.manifest_id WHERE h.id = ${candidate} AND h.run_id = ${run}`
  const claimsFound = sql`(SELECT count(*)::int FROM claim_records c WHERE c.run_id = ${run} AND c.candidate_id = ${candidate} AND c.id IN ${claims})`
  const evidenceFound = sql`(SELECT count(*)::int FROM evidence_records e WHERE e.run_id = ${run} AND e.id IN ${evidence} AND e.claim_id IN ${claims})`
  const matches = sql`h.list = ${entry.candidate.list} AND h.drug_ec_id = ${entry.candidate.drug_ec_id}
    AND h.mondo_id = ${entry.disease.mondo_id} AND h.name = ${entry.disease.name}`
  const appended = await appendRow(db, "decision", entry, sql`
    h AS (${candidateRow}),
    ok AS (
      SELECT h.run_id, h.id AS candidate_id, NULL::uuid AS refers_to FROM h
      WHERE ${ownedRun(run, ownerId)} AND ${matches}
        AND ${claimsFound} = ${entry.cites.claim_ids.length}::int AND ${evidenceFound} = ${entry.cites.evidence_ids.length}::int
        ${extra === null ? sql`` : sql`AND ${extra.ok}`}
    )`)
  if (appended !== null) return appended

  type Facts = { owned: boolean; row: { list: string; drug_ec_id: string; mondo_id: string; name: string } | null }
  const facts = await readFacts<Facts & { claims_found: number; evidence_found: number; locked: boolean }>(
    db,
    run,
    sha256(canonicalJson(entry)),
    sql`${ownedRun(run, ownerId)} AS owned, (SELECT row_to_json(h) FROM (${candidateRow}) h) AS row,
      ${claimsFound} AS claims_found, ${evidenceFound} AS evidence_found,
      EXISTS (SELECT 1 FROM dossier_entries d WHERE d.candidate_id = ${candidate} AND d.kind = 'decision') AS locked
      ${extra === null ? sql`` : sql`, ${extra.facts}`}`
  )
  if (!facts.owned) return null
  if (facts.row === null) throw new DossierError("dangling", "candidateId: not a candidate of this run")
  const { row } = facts
  if (row.list !== entry.candidate.list || row.drug_ec_id !== entry.candidate.drug_ec_id) {
    throw new DossierError("invalid", "entry.candidate: not the saved candidate row")
  }
  if (row.mondo_id !== entry.disease.mondo_id || row.name !== entry.disease.name) {
    throw new DossierError("invalid", "entry.disease: not the candidate manifest's disease")
  }
  if (facts.claims_found !== entry.cites.claim_ids.length) throw new DossierError("dangling", "entry.cites.claim_ids: not claims of this candidate")
  if (facts.evidence_found !== entry.cites.evidence_ids.length) {
    throw new DossierError("dangling", "entry.cites.evidence_ids: not evidence of the cited claims")
  }
  // An identical decision already locked is a replay, even after a newer review (the lock is immutable).
  const replay = replayOf(facts.existing, "decision", candidate, null)
  if (replay !== null) return replay
  extra?.refuse(facts as unknown as Record<string, unknown>)
  if (facts.locked) throw new DossierError("already_locked", "the candidate has a locked prediction")
  assert(false, "lockPrediction: refused with no reason found")
}

/**
 * Append one public outcome referring to a decision of the same run. Throws DossierError (nothing written):
 * invalid (schema, registration rule), over_cap, unsupported_version; dangling (decisionId not a decision of
 * this run, a cited claim not of the decision's candidate); not_independent (a claim the decision cites, or an
 * artifact the decision's claims' evidence uses); over_cap (entry cap). Null when the run is not the caller's or an
 * id is not a uuid. An identical replay returns the same entry.
 */
export async function appendOutcome(
  db: Db,
  ownerId: string,
  runId: string,
  input: { decisionId: string; entry: OutcomeV1 }
): Promise<Appended | null> {
  const entry = parseEntry("outcome", input.entry)
  if (!isRunId(runId) || !isRunId(input.decisionId)) return null
  const run = runId.toLowerCase()
  const decision = input.decisionId.toLowerCase()
  const claims = idSet(entry.cites.claim_ids)
  const decisionRow = sql`SELECT d.id, d.run_id, d.candidate_id, d.entry FROM dossier_entries d
    WHERE d.id = ${decision} AND d.run_id = ${run} AND d.kind = 'decision'`
  const claimsFound = sql`(SELECT count(*)::int FROM claim_records c WHERE c.run_id = ${run} AND c.candidate_id = d.candidate_id AND c.id IN ${claims})`
  const decisionClaims = sql`(SELECT x.value::uuid FROM jsonb_array_elements_text(d.entry #> '{cites,claim_ids}') x)`
  const sharedClaim = sql`EXISTS (SELECT 1 FROM ${claims} o(id) WHERE o.id IN ${decisionClaims})`
  const sharedArtifact = sql`EXISTS (SELECT 1 FROM evidence_records a JOIN evidence_records b ON b.artifact_sha256 = a.artifact_sha256
    WHERE a.run_id = ${run} AND a.claim_id IN ${claims} AND b.run_id = ${run} AND b.claim_id IN ${decisionClaims})`
  // The outcome cannot be first available later than the evidence it cites says its record was.
  const first = entry.first_available.state === "pinned" ? entry.first_available.value : null
  const laterThanEvidence = sql`EXISTS (SELECT 1 FROM evidence_records v WHERE v.run_id = ${run} AND v.claim_id IN ${claims}
    AND v.record #>> '{dates,first_available,state}' = 'pinned'
    AND (${first}::text IS NULL OR v.record #>> '{dates,first_available,value}' < ${first}::text))`
  // A pinned evidence date that is not a calendar date cannot be compared, so the outcome is refused. Not
  // pg_input_is_valid (Postgres 16+): a regex, then (only once it holds, so no cast can raise) day <= the month's last.
  const evidenceDateNotCalendar = sql`EXISTS (SELECT 1 FROM evidence_records v
    CROSS JOIN LATERAL (SELECT v.record #>> '{dates,first_available,value}' AS d) x
    WHERE v.run_id = ${run} AND v.claim_id IN ${claims} AND v.record #>> '{dates,first_available,state}' = 'pinned'
    AND NOT CASE WHEN x.d ~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' AND substr(x.d, 1, 4) <> '0000'
      THEN substr(x.d, 9, 2)::int <= extract(day FROM make_date(substr(x.d, 1, 4)::int, substr(x.d, 6, 2)::int, 1) + interval '1 month - 1 day')
      ELSE false END)`
  const appended = await appendRow(db, "outcome", entry, sql`
    d AS (${decisionRow}),
    ok AS (
      SELECT d.run_id, d.candidate_id, d.id AS refers_to FROM d
      WHERE ${ownedRun(run, ownerId)} AND ${claimsFound} = ${entry.cites.claim_ids.length}::int
        AND NOT ${laterThanEvidence} AND NOT ${evidenceDateNotCalendar} AND NOT ${sharedClaim} AND NOT ${sharedArtifact}
    )`)
  if (appended !== null) return appended

  type Facts = { owned: boolean; candidate_id: string | null; claims_found: number | null; late: boolean; not_calendar: boolean; shared: boolean | null }
  const facts = await readFacts<Facts>(
    db,
    run,
    sha256(canonicalJson(entry)),
    sql`${ownedRun(run, ownerId)} AS owned, d.candidate_id, ${claimsFound} AS claims_found, ${laterThanEvidence} AS late,
      ${evidenceDateNotCalendar} AS not_calendar,
      (${sharedClaim} OR ${sharedArtifact}) AS shared FROM (SELECT 1) one LEFT JOIN (${decisionRow}) d ON true`
  )
  if (!facts.owned) return null
  if (facts.candidate_id === null) throw new DossierError("dangling", "decisionId: not a decision of this run")
  if (facts.claims_found !== entry.cites.claim_ids.length) {
    throw new DossierError("dangling", "entry.cites.claim_ids: not claims of the decision's candidate")
  }
  if (facts.not_calendar) {
    throw new DossierError("invalid", "entry.cites.claim_ids: an evidence dates.first_available is not a YYYY-MM-DD calendar date")
  }
  if (facts.late) {
    throw new DossierError("invalid", "entry.first_available: not pinned, or later than a pinned first_available of its evidence")
  }
  if (facts.shared) throw new DossierError("not_independent", "entry.cites.claim_ids: shares a claim or artifact with the decision")
  const replay = replayOf(facts.existing, "outcome", facts.candidate_id, decision)
  if (replay !== null) return replay
  assert(false, "appendOutcome: refused with no reason found")
}

/**
 * Append one correction referring to any earlier entry of the run; the corrected entry is never changed. Throws
 * DossierError (nothing written): invalid, over_cap, unsupported_version (input); dangling (refersTo not an entry
 * of this run); over_cap (entry cap). Null when the run is not the caller's or an id is not a uuid.
 */
export async function appendCorrection(
  db: Db,
  ownerId: string,
  runId: string,
  input: { refersTo: string; entry: CorrectionV1 }
): Promise<Appended | null> {
  const entry = parseEntry("correction", input.entry)
  if (!isRunId(runId) || !isRunId(input.refersTo)) return null
  const run = runId.toLowerCase()
  const target = input.refersTo.toLowerCase()
  const targetRow = sql`SELECT d.id, d.run_id, d.candidate_id FROM dossier_entries d WHERE d.id = ${target} AND d.run_id = ${run}`
  const appended = await appendRow(db, "correction", entry, sql`
    t AS (${targetRow}),
    ok AS (SELECT t.run_id, t.candidate_id, t.id AS refers_to FROM t WHERE ${ownedRun(run, ownerId)})`)
  if (appended !== null) return appended

  const facts = await readFacts<{ owned: boolean; candidate_id: string | null }>(
    db,
    run,
    sha256(canonicalJson(entry)),
    sql`${ownedRun(run, ownerId)} AS owned, (SELECT t.candidate_id FROM (${targetRow}) t) AS candidate_id`
  )
  if (!facts.owned) return null
  if (facts.candidate_id === null) throw new DossierError("dangling", "refersTo: not an entry of this run")
  const replay = replayOf(facts.existing, "correction", facts.candidate_id, target)
  if (replay !== null) return replay
  assert(false, "appendCorrection: refused with no reason found")
}

// ---------- read ----------

interface RegistryRow {
  mode: RunMode
  id: string | null
  run_id: string | null
  seq: number | null
  kind: string | null
  candidate_id: string | null
  refers_to: string | null
  entry: unknown
  entry_sha256: string | null
  recorded_at: string | null
  /** On the first row only: the claims and evidence the run's entries cite, and the most claims of one candidate. */
  claims: { id: string; candidate_id: string }[] | null
  /** first_available: the record's pinned dates.first_available value, or null when it is not pinned. */
  evidence: { id: string; claim_id: string; artifact_sha256: string; first_available: string | null }[] | null
  claims_max: number | null
  /** On the first row only: the dossier reviews and edges the run's v2 decisions cite. */
  reviews: { id: string; candidate_id: string; verdict: string | null }[] | null
  edges: { id: string; review_id: string }[] | null
}

/** Ids an entry cites (lax JSON path: a malformed stored entry yields none here and fails its schema later). */
const citedIds = (path: string) =>
  sql.raw(`(SELECT jsonb_path_query(e.entry, '${path}') #>> '{}' FROM dossier_entries e WHERE e.run_id = r.id)`)

/** One statement: the run row (so "none" differs from "not yours"), its entries by seq, and what they cite. */
async function selectRegistryRows(db: Db, ownerId: string, run: string): Promise<RegistryRow[]> {
  const result = await db.execute(sql`
    SELECT r.mode, d.id, d.run_id, d.seq, d.kind, d.candidate_id, d.refers_to, d.entry, d.entry_sha256,
      ${recordedAtText("d.recorded_at")} AS recorded_at,
      CASE WHEN row_number() OVER (ORDER BY d.seq) = 1 THEN
        (SELECT json_agg(json_build_object('id', c.id, 'candidate_id', c.candidate_id)) FROM claim_records c
         WHERE c.run_id = r.id AND c.id::text IN ${citedIds("$.cites.claim_ids[*]")}) END AS claims,
      CASE WHEN row_number() OVER (ORDER BY d.seq) = 1 THEN
        (SELECT json_agg(json_build_object('id', v.id, 'claim_id', v.claim_id, 'artifact_sha256', v.artifact_sha256,
           'first_available', CASE WHEN v.record #>> '{dates,first_available,state}' = 'pinned' THEN v.record #>> '{dates,first_available,value}' END))
         FROM evidence_records v WHERE v.run_id = r.id AND v.claim_id::text IN ${citedIds("$.cites.claim_ids[*]")}) END AS evidence,
      CASE WHEN row_number() OVER (ORDER BY d.seq) = 1 THEN
        (SELECT coalesce(max(n), 0)::int FROM (SELECT count(*) AS n FROM claim_records c WHERE c.run_id = r.id GROUP BY c.candidate_id) x) END AS claims_max,
      CASE WHEN row_number() OVER (ORDER BY d.seq) = 1 THEN
        (SELECT json_agg(json_build_object('id', rv.id, 'candidate_id', rv.candidate_id, 'verdict', rv.review #>> '{proposal,verdict}')) FROM dossier_reviews rv
         WHERE rv.run_id = r.id AND rv.id::text IN ${citedIds("$.cites.review_id")}) END AS reviews,
      CASE WHEN row_number() OVER (ORDER BY d.seq) = 1 THEN
        (SELECT json_agg(json_build_object('id', x.id, 'review_id', x.review_id)) FROM dossier_edges x
         WHERE x.run_id = r.id AND x.id::text IN ${citedIds("$.cites.edge_ids[*]")}) END AS edges
    FROM runs r LEFT JOIN dossier_entries d ON d.run_id = r.id
    WHERE r.id = ${run} AND r.owner_id = ${ownerId}
    ORDER BY d.seq`)
  return (result as unknown as { rows: RegistryRow[] }).rows
}

/** A stored entry: version, hash, schema and rules (v1's, and v2's for a v2 decision), re-asserted. */
function openEntry(row: RegistryRow, run: string): RegistryEntry {
  const { id, seq, kind, candidate_id, refers_to, entry_sha256, recorded_at } = row
  assert(
    id !== null && seq !== null && kind !== null && candidate_id !== null && entry_sha256 !== null && recorded_at !== null,
    "a joined entry row has null columns"
  )
  const where = `entry ${id}`
  const version = versionOf(row.entry)
  if (version !== SCHEMA_VERSION && !(version === 2 && kind === "decision")) throw new DossierError("unsupported_version", `${where}: schema_version`)
  assert(sha256(canonicalJson(row.entry)) === entry_sha256, `dossier entry hash: ${where}: stored entry hash differs`)
  assert(kind === "decision" || kind === "outcome" || kind === "correction", `dossier entry schema: ${where}: unknown kind`)
  const parsed = version === 2 ? DecisionV2Schema.safeParse(row.entry) : SCHEMA_BY_KIND[kind].safeParse(row.entry)
  assert(parsed.success, `dossier entry schema: ${where}: stored entry does not parse`)
  const entry: Entry = parsed.data
  const broken = capProblem(entry) ?? ruleProblem(entry)
  assert(broken === null, `dossier entry schema: ${where}: ${broken}`)
  assert(entry.kind === kind, `dossier entry schema: ${where}: kind disagrees with its column`)
  assert((refers_to === null) === (kind === "decision"), `dossier entry schema: ${where}: refers_to null iff a decision`)
  return { entryId: id, runId: run, seq: Number(seq), kind, candidateId: candidate_id, refersTo: refers_to, recordedAt: recorded_at, entry, entrySha256: entry_sha256 }
}

/** A v2 decision's review is its candidate's, every cited edge is that review's, and a verdict off the proposal is an override. */
function checkDossierCites(entry: DecisionV2, candidateId: string, first: RegistryRow, at: string): void {
  const review = (first.reviews ?? []).find((r) => r.id === entry.cites.review_id)
  assert(review !== undefined && review.candidate_id === candidateId, `dossier citation: ${at}: review ${entry.cites.review_id} not of its candidate`)
  for (const edgeId of entry.cites.edge_ids) {
    assert((first.edges ?? []).some((x) => x.id === edgeId && x.review_id === review.id), `dossier citation: ${at}: edge ${edgeId} not of its review`)
  }
  assert(review.verdict === entry.verdict || isOverride(entry.rationale), `dossier citation: ${at}: verdict differs from its review's proposal without an override`)
}

/** Every cites and refers_to resolves inside the run (and candidate); every outcome is independent of its decision. */
function checkLinks(entries: RegistryEntry[], first: RegistryRow): void {
  const claimCandidate = new Map((first.claims ?? []).map((c) => [c.id, c.candidate_id]))
  const evidence = new Map((first.evidence ?? []).map((e) => [e.id, e]))
  const artifactsOf = (claimIds: readonly string[]) =>
    new Set([...evidence.values()].filter((e) => claimIds.includes(e.claim_id)).map((e) => e.artifact_sha256))
  const earlier = new Map<string, RegistryEntry>()
  for (const e of entries) {
    const at = `entry ${e.entryId}`
    const target = e.refersTo === null ? undefined : earlier.get(e.refersTo)
    if (e.entry.kind !== "correction") {
      for (const claimId of e.entry.cites.claim_ids) {
        assert(claimCandidate.get(claimId) === e.candidateId, `dossier citation: ${at}: claim ${claimId} not of its candidate`)
      }
    }
    if (e.entry.kind === "decision") {
      const claims = e.entry.cites.claim_ids
      for (const evidenceId of e.entry.cites.evidence_ids) {
        const found = evidence.get(evidenceId)
        assert(found !== undefined && claims.includes(found.claim_id), `dossier citation: ${at}: evidence ${evidenceId} outside its claims`)
      }
      if (e.entry.schema_version === 2) checkDossierCites(e.entry, e.candidateId, first, at)
    } else if (e.entry.kind === "outcome") {
      assert(target !== undefined && target.entry.kind === "decision", `dossier citation: ${at}: refers_to is not an earlier decision`)
      assert(target.candidateId === e.candidateId, `dossier citation: ${at}: refers_to is another candidate's decision`)
      const own = e.entry.cites.claim_ids
      assert(!own.some((c) => target.entry.kind === "decision" && target.entry.cites.claim_ids.includes(c)), `dossier independence: ${at}: cites a claim its decision cites`)
      const theirs = artifactsOf(target.entry.cites.claim_ids)
      assert(![...artifactsOf(own)].some((a) => theirs.has(a)), `dossier independence: ${at}: shares an artifact with its decision`)
      const first = e.entry.first_available.state === "pinned" ? e.entry.first_available.value : null
      const late = [...evidence.values()].some((v) => own.includes(v.claim_id) && v.first_available !== null && (first === null || v.first_available < first))
      assert(!late, `dossier citation: ${at}: first_available not pinned or later than its evidence's`)
      const notCalendar = [...evidence.values()].some(
        (v) => own.includes(v.claim_id) && v.first_available !== null && !CALENDAR_DATE.safeParse(v.first_available).success
      )
      assert(!notCalendar, `dossier citation: ${at}: an evidence first_available is not a calendar date`)
    } else {
      assert(target !== undefined && target.candidateId === e.candidateId, `dossier citation: ${at}: refers_to is not an earlier entry of its candidate`)
    }
    earlier.set(e.entryId, e)
  }
}

/**
 * The run's registry in seq order, every stored rule re-asserted, without calling any service. Null when the run
 * is not the caller's or runId is not a uuid; [] for a run with none.
 */
export async function getRunRegistry(db: Db, ownerId: string, runId: string): Promise<RegistryEntry[] | null> {
  if (!isRunId(runId)) return null
  const run = runId.toLowerCase()
  const rows = await selectRegistryRows(db, ownerId, run)
  if (rows.length === 0) return null
  const [first] = rows
  assert(first.claims_max !== null, "the registry read has no counts")
  assert(first.claims_max <= CLAIMS_PER_CANDIDATE_MAX, `dossier cap: run ${run} holds more than ${CLAIMS_PER_CANDIDATE_MAX} claims on a candidate`)
  if (first.id === null) return []
  assert(rows.length <= DOSSIER_ENTRIES_PER_RUN_MAX, `dossier cap: run ${run} holds more than ${DOSSIER_ENTRIES_PER_RUN_MAX} entries`)
  const entries = rows.map((row) => openEntry(row, run))
  const dossiers = entries.filter((e) => e.kind === "decision").length
  assert(dossiers <= CEILINGS[first.mode].dossiersMax, `dossier cap: run ${run} holds ${dossiers} candidate dossiers, over its mode's dossiersMax`)
  checkLinks(entries, first)
  return entries
}
