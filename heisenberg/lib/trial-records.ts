// One ClinicalTrials.gov search for a saved candidate, stored as an immutable run-scoped record: every request it
// made, every response byte for byte (007b's evidence_artifacts), and per listed study its registration,
// intervention match, status, reported outcome and stopping reason, each located in the stored registry JSON
// (docs/rolling-wave/heisenberg/slices/010-evidence-and-counter-evidence-dossier.md, 010a). Pure build, save and
// read: never calls fetch (lib/ctgov.ts does). Nothing here reads a status, a stopping reason or a registration as
// an efficacy result: the record has no result, direction or efficacy field.
//
// A capture is caller input: validated in full and refused (TrialRecordError) before any SQL. Registry content the
// build cannot accept is never an exception: it becomes a recorded state. What we read back is our own data, so the
// read re-runs the build's checks as asserts and rebuilds the record from the stored bytes.

import { createHash } from "node:crypto"
import { sql } from "drizzle-orm"
import { z } from "zod/v4"
import { assert } from "./assert"
import { canonicalJson, sha256, text as storableText } from "./candidate-records"
import {
  checkTrialOptions,
  ctgovUrls,
  NCT_ID,
  parseJsonBytes,
  parseTrialPage,
  schemaProblem,
  TRIAL_REASON_DETAIL_CHARS_MAX,
  type CapturedRequest,
  type TrialCapture,
  type TrialPage,
  type TrialSearchOptions,
} from "./ctgov"
import type { Db } from "./db"
import { hasConstraint, licenceAllowed, valueAt } from "./evidence-records"
import { isRunId } from "./runs"

/** UTF-8 bytes of one search record's canonical JSON. */
export const TRIAL_SEARCH_BYTES_MAX = 256 * 1024
/** The trigger `trial_searches_candidate_cap` enforces it. */
export const TRIAL_SEARCHES_PER_CANDIDATE_MAX = 5
/** Bytes of all response bodies one search stores (a body counted once per request that received it). */
export const TRIAL_SEARCH_ARTIFACT_BYTES_MAX = 8 * 1024 * 1024
/** Bytes of one neon-http response (Neon's limit): getTrialSearches reads a candidate's searches in one. */
export const NEON_HTTP_RESPONSE_BYTES_MAX = 64 * 1000 * 1000
// A candidate's searches at their caps, base64 across the driver (4/3), fit one neon-http response.
assert(
  (TRIAL_SEARCHES_PER_CANDIDATE_MAX * TRIAL_SEARCH_ARTIFACT_BYTES_MAX * 4) / 3 < NEON_HTTP_RESPONSE_BYTES_MAX,
  "trial search caps exceed one neon-http response"
)
/** Milliseconds the app clock (retrieved_at) may run ahead of the database clock (created_at, now()). */
export const TRIAL_CLOCK_SKEW_MS_MAX = 300_000
/** The registry's overall statuses for a study that ended or paused before completion; with no whyStopped, its reason is not_reported. */
export const STOPPED_STATUSES = ["TERMINATED", "WITHDRAWN", "SUSPENDED"] as const
const CAP_CONSTRAINT = "trial_searches_candidate_cap"
const SCHEMA_VERSION = 1
const REGISTRY = "clinicaltrials.gov/api/v2"

export type TrialRecordErrorKind = "invalid" | "restricted" | "over_cap" | "unsupported_version" | "conflict"

/** A refused save or an unreadable record. The message names the failing path or rule, never a long input value. */
export class TrialRecordError extends Error {
  name = "TrialRecordError"
  readonly kind: TrialRecordErrorKind
  constructor(kind: TrialRecordErrorKind, message: string) {
    super(`${kind}: ${message}`)
    this.kind = kind
  }
}

export interface TrialTerms {
  licence: string
  url: string
  /** YYYY-MM-DD: when the terms were last updated. */
  last_updated: string
  attribution: string
}

/** A value of a stored artifact and its path of keys and indexes: value === valueAt(parsed artifact, path). */
export type Located = { path: (string | number)[]; value: unknown }

// ---------- the record's schema (read side: strings stay strings, so each check below trips its own assert) ----------

const LocatedSchema = z.strictObject({ path: z.array(z.union([z.string(), z.number().int().nonnegative()])), value: z.unknown() })
const RequestStateSchema = z.enum(["fetched", "timeout", "inaccessible", "oversized", "invalid_record", "not_requested"])
const DroppedReasonSchema = z.enum(["invalid_id", "duplicate_id", "invalid_record", "after_cutoff"])
const OutcomeStateSchema = z.enum(["matches", "zero_matches", "incomplete", "timeout", "inaccessible", "oversized", "stopped"])

const StudyV1Schema = z.strictObject({
  nct_id: LocatedSchema,
  registration: z.strictObject({
    brief_title: LocatedSchema,
    first_submitted: LocatedSchema,
    first_posted: LocatedSchema,
    first_posted_type: LocatedSchema,
    last_update_posted: LocatedSchema,
    phases: z.array(LocatedSchema),
    conditions: z.array(LocatedSchema),
    condition_match: z.enum(["exact", "none"]),
    updated_after_cutoff: z.boolean(),
  }),
  intervention: z.discriminatedUnion("state", [
    z.strictObject({
      state: z.literal("matched"),
      matches: z.array(
        z.strictObject({
          name: LocatedSchema,
          matched_on: z.enum(["name", "other_name"]),
          type: LocatedSchema,
          arms: z.array(z.strictObject({ label: LocatedSchema, type: LocatedSchema.nullable() })),
        })
      ),
    }),
    z.strictObject({ state: z.literal("unmatched"), names: z.array(LocatedSchema) }),
  ]),
  status: z.strictObject({ overall_status: LocatedSchema, status_verified: LocatedSchema }),
  stopping_reason: z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("pinned"), value: LocatedSchema }),
    z.strictObject({ state: z.enum(["not_reported", "not_applicable"]), reason: z.string() }),
  ]),
  reported_outcome: z.discriminatedUnion("state", [
    z.strictObject({
      state: z.literal("posted"),
      results_first_posted: LocatedSchema,
      primary_outcomes: z.array(z.strictObject({ title: LocatedSchema, type: LocatedSchema })),
    }),
    z.strictObject({ state: z.literal("not_posted"), reason: z.string() }),
  ]),
})
export type StudyV1 = z.output<typeof StudyV1Schema>

const RequestV1Schema = z.strictObject({
  kind: z.enum(["version", "page", "study"]),
  url: z.string(),
  nct_id: z.string().nullable(),
  state: RequestStateSchema,
  reason: z.string().nullable(),
  attempts: z.number().int().nonnegative(),
  http_status: z.number().int().nullable(),
  retrieved_at: z.string().nullable(),
  artifact: z.strictObject({ sha256: z.string(), bytes: z.number().int().nonnegative() }).nullable(),
})
type RequestV1 = z.output<typeof RequestV1Schema>

const DroppedSchema = z.strictObject({ nct_id: z.string().nullable(), reason: DroppedReasonSchema, detail: z.string() })
type Dropped = z.output<typeof DroppedSchema>

export const TrialSearchV1Schema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  registry: z.literal(REGISTRY),
  options: z.strictObject({
    cutoff: z.string(),
    query: z.strictObject({ intervention: z.string(), condition: z.string() }),
    page_size: z.number(),
    pages_max: z.number(),
    studies_max: z.number(),
    attempts_max: z.number(),
    attempt_timeout_ms: z.number(),
    deadline_ms: z.number(),
    pace_ms: z.number(),
    response_bytes_max: z.number(),
  }),
  calls_max: z.number().int(),
  registry_at_start: z.strictObject({ api_version: z.string(), data_timestamp: z.string() }).nullable(),
  terms: z.strictObject({ licence: z.string(), url: z.string(), last_updated: z.string(), attribution: z.string() }),
  requests: z.array(RequestV1Schema),
  outcome: z.strictObject({
    state: OutcomeStateSchema,
    total_count: z.number().int().nonnegative().nullable(),
    ids_listed: z.number().int().nonnegative(),
    ids_fetched: z.number().int().nonnegative(),
  }),
  studies: z.array(StudyV1Schema),
  dropped: z.array(DroppedSchema),
})
export type TrialSearchV1 = z.output<typeof TrialSearchV1Schema>

// ---------- caller input ----------

const nonEmpty = storableText.min(1)
const TermsSchema = z.strictObject({ licence: nonEmpty, url: nonEmpty, last_updated: z.iso.date(), attribution: nonEmpty })
const CapturedRequestSchema = z.strictObject({
  kind: z.enum(["version", "page", "study"]),
  url: z.string(),
  nct_id: z.string().nullable(),
  state: z.enum(["fetched", "timeout", "inaccessible", "oversized", "not_requested"]),
  reason: storableText.nullable(),
  attempts: z.number().int().nonnegative(),
  http_status: z.number().int().min(100).max(599).nullable(),
  retrieved_at: z.iso.datetime({ offset: true }).nullable(),
  bytes: z.instanceof(Uint8Array).nullable(),
})
const CaptureSchema = z.strictObject({ options: z.unknown(), requests: z.array(CapturedRequestSchema) })

/** The 008c stop words, and `halt_failed` (010c1): the capture stopped itself because it could not read the run's status; the run was not stopped. */
const STOP_WORDS = new Set(["cancelled", "deadline", "approval_required", "budget_exhausted", "halt_failed"])
const FAILURE_KINDS = new Set(["timeout", "connection", "rate_limited", "quota", "auth", "server", "conflict", "client", "bad_response", "not_found"])

function inputProblem(error: z.ZodError): string {
  const issue = error.issues[0]
  // Every key on the path is a fixed schema key (strict objects), so the message holds no input text.
  return `${issue.path.map((part) => (typeof part === "number" ? `[${part}]` : `.${String(part)}`)).join("")}: ${issue.code}`
}

/** Why a request's fields contradict its state or the options, or null when they agree. */
function requestProblem(r: CapturedRequest, options: TrialSearchOptions): string | null {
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
  if (r.attempts > options.attempts_max) return "attempts exceed attempts_max"
  if (r.bytes !== null && r.bytes.byteLength > options.response_bytes_max) return "bytes exceed response_bytes_max"
  if ((r.kind === "study") !== (r.nct_id !== null)) return "nct_id is set exactly on study requests"
  if (r.nct_id !== null && !NCT_ID.test(r.nct_id)) return "nct_id is not an NCT id"
  switch (r.state) {
    case "timeout":
      return reason === "attempt_timeout" || reason === "deadline" ? null : "a timeout's reason is attempt_timeout or deadline"
    case "inaccessible": {
      const colon = reason.indexOf(": ")
      const detail = reason.slice(colon + 2)
      const ok = colon > 0 && FAILURE_KINDS.has(reason.slice(0, colon)) && detail.length > 0 && detail.length <= TRIAL_REASON_DETAIL_CHARS_MAX
      return ok ? null : "an inaccessible reason is `<failure kind>: <detail>`"
    }
    case "oversized":
      return /^(\d+ bytes > \d+|over \d+ bytes)$/.test(reason) ? null : "an oversized reason is `<n> bytes > <max>` or `over <max> bytes`"
    case "not_requested": {
      const cap = (r.kind === "page" && reason === "page_cap") || (r.kind === "study" && reason === "study_cap")
      const stopped = reason === "deadline" || reason === "bytes_cap" || (reason.startsWith("stopped: ") && STOP_WORDS.has(reason.slice("stopped: ".length)))
      return cap || stopped ? null : "a not_requested reason is page_cap, study_cap, bytes_cap, deadline or `stopped: <word>`"
    }
    case "fetched":
      return null
  }
}

// ---------- the build ----------

const sha256Bytes = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const norm = (s: string) => s.trim().toLowerCase()
const isMonth = (s: unknown) => typeof s === "string" && z.iso.date().safeParse(`${s}-01`).success
const isDate = (s: unknown) => typeof s === "string" && z.iso.date().safeParse(s).success
const isRetrievedAt = (s: unknown) => typeof s === "string" && z.iso.datetime({ offset: true }).safeParse(s).success
/** The UTC day of a retrieval, compared with the registry's calendar dates. */
const dayOf = (iso: string) => new Date(iso).toISOString().slice(0, 10)
/** An input value in a message: JSON-quoted (so storable), or only its length when longer than the reason limit. */
const quote = (value: string) => (value.length <= TRIAL_REASON_DETAIL_CHARS_MAX ? JSON.stringify(value) : `(${value.length} characters)`)
const storableDeep = (node: unknown): boolean =>
  typeof node === "string"
    ? storableText.safeParse(node).success
    : node !== null && typeof node === "object"
      ? Object.values(node).every(storableDeep)
      : true

/** The registry's local datetime: YYYY-MM-DDTHH:MM:SS, a real day and time, no zone, no fraction. */
const LOCAL_DATETIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/
const VersionSchema = z.object({
  apiVersion: storableText.min(1),
  dataTimestamp: z.string().refine((s) => isDate(LOCAL_DATETIME.exec(s)?.[1]), "not a local datetime"),
})

/** The parts of a study record that are read; other keys are ignored. Values are located in the raw JSON, not taken from here. */
const DateStruct = z.object({ date: z.string() })
const StudyRecordSchema = z.object({
  protocolSection: z.object({
    identificationModule: z.object({ nctId: z.string(), briefTitle: z.string() }),
    statusModule: z.object({
      overallStatus: z.string(),
      statusVerifiedDate: z.string(),
      whyStopped: z.string().optional(),
      studyFirstSubmitDate: z.string(),
      studyFirstPostDateStruct: z.object({ date: z.string(), type: z.string() }),
      lastUpdatePostDateStruct: DateStruct,
      resultsFirstPostDateStruct: DateStruct.optional(),
    }),
    conditionsModule: z.object({ conditions: z.array(z.string()).optional() }).optional(),
    designModule: z.object({ phases: z.array(z.string()).optional() }).optional(),
    armsInterventionsModule: z
      .object({
        interventions: z
          .array(z.object({ type: z.string(), name: z.string(), otherNames: z.array(z.string()).optional(), armGroupLabels: z.array(z.string()).optional() }))
          .optional(),
        armGroups: z.array(z.object({ label: z.string(), type: z.string().optional() })).optional(),
      })
      .optional(),
  }),
  hasResults: z.boolean(),
  resultsSection: z.object({ outcomeMeasuresModule: z.object({ outcomeMeasures: z.array(z.object({ type: z.string(), title: z.string() })) }).optional() }).optional(),
})

type StudyRecord = z.output<typeof StudyRecordSchema>
type Locate = (...path: (string | number)[]) => Located
type StudyBuild = { study: StudyV1 } | { problem: string } | { invalid: string } | { afterCutoff: string }

/** Why a parsed study record is an invalid_record (naming the field) or after the cutoff, or null when it belongs in the search. */
function studyRejection(data: StudyRecord, nctId: string, retrievedAt: string, cutoff: string): { invalid: string } | { afterCutoff: string } | null {
  const { protocolSection: p, hasResults, resultsSection } = data
  const s = p.statusModule
  // nctId is a valid listed id, so equality also validates the record's id.
  if (p.identificationModule.nctId !== nctId) return { invalid: "nct_id: differs from the id its page listed and its URL asked for" }
  const dates: [string, string][] = [
    ["first_submitted", s.studyFirstSubmitDate],
    ["first_posted", s.studyFirstPostDateStruct.date],
    ["last_update_posted", s.lastUpdatePostDateStruct.date],
  ]
  for (const [field, value] of dates) if (!isDate(value)) return { invalid: `${field}: not a calendar date` }
  if (!isMonth(s.statusVerifiedDate)) return { invalid: "status_verified: not a calendar month" }
  const posted = hasResults && resultsSection !== undefined
  if (posted && s.resultsFirstPostDateStruct === undefined) return { invalid: "results_first_posted: missing from a record with results" }
  if (posted && !isDate(s.resultsFirstPostDateStruct?.date)) return { invalid: "results_first_posted: not a calendar date" }
  const firstPosted = s.studyFirstPostDateStruct.date
  if (dayOf(retrievedAt) < firstPosted) return { invalid: "first_posted: after its retrieved_at" }
  if (firstPosted > cutoff) return { afterCutoff: `first_posted ${firstPosted} > cutoff ${cutoff}` }
  return null
}

/** Every intervention naming the query's drug (by its name, else an other name), or every name verbatim when none does. */
function locateIntervention(data: StudyRecord, at: Locate, intervention: string): StudyV1["intervention"] {
  const arms = ["protocolSection", "armsInterventionsModule"]
  const interventions = data.protocolSection.armsInterventionsModule?.interventions ?? []
  const armGroups = data.protocolSection.armsInterventionsModule?.armGroups ?? []
  const want = norm(intervention)
  const matches = interventions.flatMap((iv, i) => {
    const on: "name" | "other_name" | null = norm(iv.name) === want ? "name" : (iv.otherNames ?? []).some((n) => norm(n) === want) ? "other_name" : null
    if (on === null) return []
    const labels = iv.armGroupLabels ?? []
    // Every arm the intervention is in, verbatim; an arm's type is the arm's, not the drug's role.
    const armsOf = armGroups.flatMap((arm, j) =>
      labels.includes(arm.label) ? [{ label: at(...arms, "armGroups", j, "label"), type: arm.type === undefined ? null : at(...arms, "armGroups", j, "type") }] : []
    )
    return [{ name: at(...arms, "interventions", i, "name"), matched_on: on, type: at(...arms, "interventions", i, "type"), arms: armsOf }]
  })
  if (matches.length > 0) return { state: "matched", matches }
  const names = interventions.flatMap((iv, i) => [
    at(...arms, "interventions", i, "name"),
    ...(iv.otherNames ?? []).map((_, k) => at(...arms, "interventions", i, "otherNames", k)),
  ])
  return { state: "unmatched", names }
}

/** The stopping reason and the reported outcome: the registry's own words and titles, never classified or read as a result. */
function locateEndings(data: StudyRecord, at: Locate): Pick<StudyV1, "stopping_reason" | "reported_outcome"> {
  const s = data.protocolSection.statusModule
  const status = ["protocolSection", "statusModule"]
  const measures = ["resultsSection", "outcomeMeasuresModule", "outcomeMeasures"]
  const outcomes = data.resultsSection?.outcomeMeasuresModule?.outcomeMeasures ?? []
  const stoppedStatus = STOPPED_STATUSES.some((word) => word === s.overallStatus)
  return {
    // Only the registry's own whyStopped, verbatim; code never classifies a stopping reason.
    stopping_reason:
      s.whyStopped !== undefined && s.whyStopped.trim() !== ""
        ? { state: "pinned", value: at(...status, "whyStopped") }
        : stoppedStatus
          ? { state: "not_reported", reason: `overall status ${s.overallStatus} (ended or paused before completion) without a non-blank whyStopped` }
          : { state: "not_applicable", reason: "overall status is not TERMINATED, WITHDRAWN or SUSPENDED: the study did not end or pause before completion" },
    // Titles and types only: never numbers, effects or directions.
    reported_outcome:
      data.hasResults && data.resultsSection !== undefined
        ? {
            state: "posted",
            results_first_posted: at(...status, "resultsFirstPostDateStruct", "date"),
            primary_outcomes: outcomes.flatMap((m, i) => (m.type === "PRIMARY" ? [{ title: at(...measures, i, "title"), type: at(...measures, i, "type") }] : [])),
          }
        : { state: "not_posted", reason: data.hasResults ? "hasResults is true but the record has no resultsSection" : "hasResults is false" },
  }
}

/** One fetched study record: a StudyV1, or why it is bad_response, invalid_record or after the cutoff. */
function buildStudy(bytes: Uint8Array, nctId: string, retrievedAt: string, options: TrialSearchOptions): StudyBuild {
  const root = parseJsonBytes(bytes)
  if (root === undefined) return { problem: "not UTF-8 JSON" }
  const parsed = StudyRecordSchema.safeParse(root)
  if (!parsed.success) return { problem: schemaProblem("study", parsed.error) }
  const data = parsed.data
  const rejection = studyRejection(data, nctId, retrievedAt, options.cutoff)
  if (rejection !== null) return rejection
  const at: Locate = (...path) => ({ path, value: valueAt(root, path) })
  const status = ["protocolSection", "statusModule"]
  const conditions = data.protocolSection.conditionsModule?.conditions ?? []
  const study: StudyV1 = {
    nct_id: at("protocolSection", "identificationModule", "nctId"),
    registration: {
      brief_title: at("protocolSection", "identificationModule", "briefTitle"),
      first_submitted: at(...status, "studyFirstSubmitDate"),
      first_posted: at(...status, "studyFirstPostDateStruct", "date"),
      first_posted_type: at(...status, "studyFirstPostDateStruct", "type"),
      last_update_posted: at(...status, "lastUpdatePostDateStruct", "date"),
      phases: (data.protocolSection.designModule?.phases ?? []).map((_, i) => at("protocolSection", "designModule", "phases", i)),
      conditions: conditions.map((_, i) => at("protocolSection", "conditionsModule", "conditions", i)),
      condition_match: conditions.some((c) => norm(c) === norm(options.query.condition)) ? "exact" : "none",
      updated_after_cutoff: data.protocolSection.statusModule.lastUpdatePostDateStruct.date > options.cutoff,
    },
    intervention: locateIntervention(data, at, options.query.intervention),
    status: { overall_status: at(...status, "overallStatus"), status_verified: at(...status, "statusVerifiedDate") },
    ...locateEndings(data, at),
  }
  if (!storableDeep(study)) return { invalid: "a located value is not storable text" }
  return { study }
}

type OutcomeState = TrialSearchV1["outcome"]["state"]

/** Page 1 was not parsed: its own final state says why. */
function unparsedOutcome(page: RequestV1): OutcomeState {
  if (page.state === "timeout" || page.reason === "deadline") return "timeout"
  if (page.state === "not_requested") {
    assert(page.reason?.startsWith("stopped: "), "an unrequested page 1 is stopped or past the deadline")
    return "stopped"
  }
  assert(page.state === "inaccessible" || page.state === "oversized", "an unparsed page 1 is timeout, inaccessible, oversized or not_requested")
  return page.state
}

const order = (a: string | null, b: string | null) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1)
const refuse = (n: number, rule: string) => new TrialRecordError("invalid", `capture.requests[${n}]: ${rule}`)

/** A capture after the input checks: its options, terms, and every request agreeing with its own state. */
function checkCapture(capture: unknown, terms: unknown): { options: TrialSearchOptions; terms: TrialTerms; requests: CapturedRequest[] } {
  const shape = CaptureSchema.safeParse(capture)
  if (!shape.success) throw new TrialRecordError("invalid", `capture${inputProblem(shape.error)}`)
  const options = checkTrialOptions(shape.data.options)
  const t = TermsSchema.safeParse(terms)
  if (!t.success) throw new TrialRecordError("invalid", `terms${inputProblem(t.error)}`)
  if (!licenceAllowed("clinicaltrials_gov", t.data.licence)) throw new TrialRecordError("restricted", "terms.licence: not allowed for clinicaltrials_gov")
  for (const [n, r] of shape.data.requests.entries()) {
    const problem = requestProblem(r, options)
    if (problem !== null) throw refuse(n, problem)
  }
  checkSequence(shape.data.requests, options)
  return { options, terms: t.data, requests: shape.data.requests }
}

/** A request that ended the search: no request after it may make an attempt (I5). */
const endsSearch = (r: CapturedRequest) =>
  (r.state === "not_requested" && (r.reason === "deadline" || r.reason === "bytes_cap" || r.reason?.startsWith("stopped: "))) ||
  (r.state === "timeout" && r.reason === "deadline")

/**
 * The pair checks across requests (I5): no attempt after a stop; bodies within TRIAL_SEARCH_ARTIFACT_BYTES_MAX, and
 * bytes_cap only where the next body might not have fitted; every retrieval within deadline_ms of the first.
 */
function checkSequence(requests: CapturedRequest[], options: TrialSearchOptions): void {
  let stopped = false
  let received = 0
  const times: number[] = []
  for (const [n, r] of requests.entries()) {
    if (stopped && r.attempts > 0) throw refuse(n, "an attempt after the search stopped")
    stopped ||= endsSearch(r)
    if (r.reason === "bytes_cap" && received + options.response_bytes_max <= TRIAL_SEARCH_ARTIFACT_BYTES_MAX) {
      throw refuse(n, "bytes_cap before the bodies received could reach TRIAL_SEARCH_ARTIFACT_BYTES_MAX")
    }
    received += r.bytes?.byteLength ?? 0
    if (r.retrieved_at !== null) times.push(Date.parse(r.retrieved_at))
  }
  if (received > TRIAL_SEARCH_ARTIFACT_BYTES_MAX) {
    throw new TrialRecordError("invalid", `capture.requests: ${received} body bytes > ${TRIAL_SEARCH_ARTIFACT_BYTES_MAX}`)
  }
  if (times.length > 0 && Math.max(...times) - Math.min(...times) > options.deadline_ms) {
    throw new TrialRecordError("invalid", "capture.requests: retrieved_at values spread over more than deadline_ms")
  }
}

/** What reading a capture builds up: the record's requests (refined in place), and the dropped ids. */
interface Reading {
  requests: CapturedRequest[]
  records: RequestV1[]
  options: TrialSearchOptions
  urls: ReturnType<typeof ctgovUrls>
  dropped: Dropped[]
}

function badResponse(records: RequestV1[], n: number, problem: string): void {
  records[n].state = "inaccessible"
  records[n].reason = `bad_response: ${problem}`
}

/** The version, read once at the start: registry_at_start, or null when its bytes are missing or bad. */
function readVersion({ requests, records, urls }: Reading): TrialSearchV1["registry_at_start"] {
  const version = requests[0]
  if (version?.kind !== "version" || version.url !== urls.version) throw refuse(0, "not the version request")
  if (version.bytes === null) return null
  const json = parseJsonBytes(version.bytes)
  const parsed = VersionSchema.safeParse(json)
  if (parsed.success) return { api_version: parsed.data.apiVersion, data_timestamp: parsed.data.dataTimestamp }
  badResponse(records, 0, json === undefined ? "not UTF-8 JSON" : schemaProblem("version", parsed.error))
  return null
}

/** The id pages: page 1 with no token, each later one with the token its previous page named; the distinct valid ids. */
function readPages({ requests, records, options, urls, dropped }: Reading): { page1: TrialPage | null; listed: string[]; next: number } {
  let n = 1
  let pageNo = 0
  let page1: TrialPage | null = null
  let token: string | null = null
  let more = true
  const listed = new Set<string>()
  for (; n < requests.length && requests[n].kind === "page"; n++) {
    const r = requests[n]
    pageNo++
    if (!more) throw refuse(n, "a page after the last page whose bytes named a next page")
    if (r.url !== urls.page(token)) throw refuse(n, "url is not the search page URL")
    if ((pageNo > options.pages_max) !== (r.reason === "page_cap")) throw refuse(n, "page_cap marks exactly the page past pages_max")
    more = false
    if (r.bytes === null) continue
    const page = parseTrialPage(r.bytes, pageNo === 1, options.page_size)
    if ("problem" in page) {
      badResponse(records, n, page.problem)
      continue
    }
    if (pageNo === 1) page1 = page
    for (const [k, id] of page.ids.entries()) {
      if (!NCT_ID.test(id)) dropped.push({ nct_id: null, reason: "invalid_id", detail: `page ${pageNo} studies[${k}]: ${quote(id)} is not an NCT id` })
      else if (listed.has(id)) dropped.push({ nct_id: id, reason: "duplicate_id", detail: `listed again on page ${pageNo}` })
      else listed.add(id)
    }
    if (page.next_page_token !== null) {
      token = page.next_page_token
      more = true
    }
  }
  if (pageNo === 0) throw refuse(1, "not a search page request")
  if (more) throw refuse(n, "the last page names a next page the capture does not hold")
  return { page1, listed: [...listed], next: n }
}

/** One study request per distinct listed id, in listed order, from request `from` on; the studies of the search. */
function readStudies({ requests, records, options, urls, dropped }: Reading, listed: string[], from: number): StudyV1[] {
  const studies: StudyV1[] = []
  let n = from
  for (let s = 0; n < requests.length; n++, s++) {
    const r = requests[n]
    const id = listed.at(s)
    if (r.kind !== "study") throw refuse(n, "requests are not in the order version, pages, studies")
    if (id === undefined || r.nct_id !== id) throw refuse(n, "study requests are not the listed ids in listed order")
    if (r.url !== urls.study(id)) throw refuse(n, "url is not the study URL")
    if ((s >= options.studies_max) !== (r.reason === "study_cap")) throw refuse(n, "study_cap marks exactly the ids past studies_max")
    if (r.bytes === null || r.retrieved_at === null) continue
    const out = buildStudy(r.bytes, id, r.retrieved_at, options)
    if ("problem" in out) badResponse(records, n, out.problem)
    else if ("invalid" in out) {
      records[n].state = "invalid_record"
      records[n].reason = out.invalid
      dropped.push({ nct_id: id, reason: "invalid_record", detail: out.invalid })
    } else if ("afterCutoff" in out) dropped.push({ nct_id: id, reason: "after_cutoff", detail: out.afterCutoff })
    else studies.push(out.study)
  }
  if (n - from !== listed.length) throw refuse(n, "a listed id has no study request")
  return studies
}

/** The outcome, from the request states only (I4): no total_count unless page 1 was parsed. */
function outcomeOf(records: RequestV1[], page1: TrialPage | null, listed: string[], studies: StudyV1[]): TrialSearchV1["outcome"] {
  const counts = { ids_listed: listed.length, ids_fetched: studies.length }
  if (page1 === null) return { state: unparsedOutcome(records[1]), total_count: null, ...counts }
  const total = page1.total_count
  assert(total !== null, "a parsed page 1 has a totalCount")
  const complete = records.every((r) => r.kind === "version" || r.state === "fetched") && listed.length === total
  // Zero matches needs both: the registry's count and a page that lists nothing.
  const zero = total === 0 && page1.ids.length === 0
  return { state: zero ? "zero_matches" : complete ? "matches" : "incomplete", total_count: total, ...counts }
}

interface Built {
  search: TrialSearchV1
  /** Every received body by sha256. */
  artifacts: Map<string, Uint8Array>
}

/** Caller input as unknown: the read rebuilds from stored rows through the same validation. */
function build(capture: unknown, terms: unknown): Built {
  const checked = checkCapture(capture, terms)
  const { options, requests } = checked
  const artifacts = new Map<string, Uint8Array>()
  const records: RequestV1[] = requests.map((r) => {
    let artifact: RequestV1["artifact"] = null
    if (r.bytes !== null) {
      artifact = { sha256: sha256Bytes(r.bytes), bytes: r.bytes.byteLength }
      artifacts.set(artifact.sha256, r.bytes)
    }
    const { kind, url, nct_id, state, reason, attempts, http_status, retrieved_at } = r
    return { kind, url, nct_id, state, reason, attempts, http_status, retrieved_at, artifact }
  })
  const reading: Reading = { requests, records, options, urls: ctgovUrls(options), dropped: [] }
  const registryAtStart = readVersion(reading)
  const { page1, listed, next } = readPages(reading)
  const studies = readStudies(reading, listed, next)
  const callsMax = (1 + options.pages_max + options.studies_max) * options.attempts_max
  if (records.reduce((sum, r) => sum + r.attempts, 0) > callsMax) throw new TrialRecordError("invalid", "capture.requests: attempts exceed calls_max")
  const search: TrialSearchV1 = {
    schema_version: SCHEMA_VERSION,
    registry: REGISTRY,
    options,
    calls_max: callsMax,
    registry_at_start: registryAtStart,
    terms: checked.terms,
    requests: records,
    outcome: outcomeOf(records, page1, listed, studies),
    studies: studies.sort((a, b) => order(String(a.nct_id.value), String(b.nct_id.value))),
    dropped: reading.dropped.sort((a, b) => order(a.reason, b.reason) || order(a.nct_id, b.nct_id) || order(a.detail, b.detail)),
  }
  const bytes = Buffer.byteLength(canonicalJson(search), "utf8")
  if (bytes > TRIAL_SEARCH_BYTES_MAX) throw new TrialRecordError("over_cap", `search: ${bytes} bytes > ${TRIAL_SEARCH_BYTES_MAX}`)
  return { search, artifacts }
}

/**
 * The search record of a capture: pure, the same bytes for the same capture. Throws TrialRecordError: `invalid` for
 * a capture or terms it cannot accept, `restricted` for a licence clinicaltrials_gov does not allow (LICENCES_BY_SOURCE), `over_cap` past
 * TRIAL_SEARCH_BYTES_MAX. Registry content it cannot accept becomes a request state, never an exception.
 */
export function buildTrialSearch(capture: TrialCapture, terms: TrialTerms): TrialSearchV1 {
  return build(capture, terms).search
}

// ---------- save ----------

/** The artifacts as JSON text for SQL, in sha256 order (two concurrent saves lock rows in one order); base64 across the driver. */
function artifactsSqlJson(artifacts: Map<string, Uint8Array>): string {
  const sorted = [...artifacts.entries()].sort(([a], [b]) => order(a, b))
  return JSON.stringify(
    sorted.map(([sha, content]) => ({
      sha256: sha,
      bytes: content.byteLength,
      // The format every request asked for (format=json); a body that fails it is recorded as bad_response.
      media_type: "application/json",
      content: Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString("base64"),
    }))
  )
}

export interface SavedTrialSearch {
  searchId: string
  runId: string
  candidateId: string
  /** ISO, UTC, microseconds. */
  createdAt: string
  search: TrialSearchV1
  searchSha256: string
}

/**
 * Save one search for a saved candidate: its record and every received body, in one statement. Throws
 * TrialRecordError (nothing written): as buildTrialSearch; `invalid` when the query does not name the candidate
 * (its row's drug_name and its manifest's disease name, exact strings) or a retrieved_at is after the save;
 * `over_cap` past TRIAL_SEARCHES_PER_CANDIDATE_MAX. Null (nothing written) when the run is not the caller's, the
 * candidate is not in it, or an id is not a uuid. A replayed save returns the same id and adds nothing.
 */
export async function saveTrialSearch(
  db: Db,
  ownerId: string,
  runId: string,
  input: { candidateId: string; capture: TrialCapture; terms: TrialTerms }
): Promise<{ searchId: string } | null> {
  const { search, artifacts } = build(input.capture, input.terms)
  if (!isRunId(runId) || !isRunId(input.candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = input.candidateId.toLowerCase()
  const json = canonicalJson(search)
  const hash = sha256(json)
  const retrieved = search.requests.flatMap((r) => (r.retrieved_at === null ? [] : [r.retrieved_at]))
  const latest = retrieved.length === 0 ? null : retrieved.reduce((a, b) => (Date.parse(a) >= Date.parse(b) ? a : b))
  const { intervention, condition } = search.options.query
  const candidateRow = sql`SELECT h.id, h.run_id, h.row ->> 'drug_name' AS drug_name, m.manifest #>> '{envelope,disease,name}' AS disease_name
    FROM candidate_hypotheses h JOIN run_manifests m ON m.id = h.manifest_id WHERE h.id = ${candidate} AND h.run_id = ${run}`
  // The app clock stamped retrieved_at; the database clock decides "after the save", allowing the stated skew.
  const retrievedOk = sql`(${latest}::timestamptz IS NULL OR ${latest}::timestamptz <= now() + ${TRIAL_CLOCK_SKEW_MS_MAX} * interval '1 millisecond')`

  // One statement, so it is atomic on neon-http (no transactions) and PGlite alike: no candidate of the caller's run
  // named by the query, no artifact and no row. ON CONFLICT DO NOTHING (an UPDATE is refused by the immutability
  // trigger), then the replay's existing row. The cap is the AFTER INSERT trigger `trial_searches_candidate_cap`.
  let result
  try {
    result = await db.execute(sql`
      WITH c AS (
        SELECT h.id, h.run_id FROM (${candidateRow}) h JOIN runs r ON r.id = h.run_id
        WHERE r.owner_id = ${ownerId} AND h.drug_name = ${intervention} AND h.disease_name = ${condition} AND ${retrievedOk}
      ),
      a AS (
        INSERT INTO evidence_artifacts (sha256, bytes, media_type, content)
        SELECT v.sha256, v.bytes, v.media_type, decode(v.content, 'base64')
        FROM jsonb_to_recordset(${artifactsSqlJson(artifacts)}::jsonb) AS v(sha256 text, bytes int, media_type text, content text)
        WHERE EXISTS (SELECT 1 FROM c)
        ON CONFLICT (sha256) DO NOTHING
      ),
      ins AS (
        INSERT INTO trial_searches (run_id, candidate_id, search, search_sha256)
        SELECT run_id, id, ${json}::jsonb, ${hash} FROM c
        ON CONFLICT DO NOTHING
        RETURNING id
      )
      SELECT id FROM ins
      UNION ALL
      SELECT t.id FROM trial_searches t JOIN c ON t.candidate_id = c.id AND t.run_id = c.run_id
      WHERE t.search_sha256 = ${hash} AND NOT EXISTS (SELECT 1 FROM ins)`)
  } catch (error) {
    if (hasConstraint(error, CAP_CONSTRAINT)) {
      throw new TrialRecordError("over_cap", `candidate holds more than ${TRIAL_SEARCHES_PER_CANDIDATE_MAX} trial searches`)
    }
    throw error
  }
  // Db is generic over the driver, so execute() is typed unknown; neon-http and PGlite both return { rows }.
  const rows = (result as unknown as { rows: { id: string }[] }).rows
  if (rows.length > 0) return { searchId: rows[0].id }

  // Refused: the reason from one fresh read (a concurrent replay committed meanwhile is found here too).
  const facts = await db.execute(sql`SELECT
    EXISTS (SELECT 1 FROM runs WHERE id = ${run} AND owner_id = ${ownerId}) AS owned,
    (SELECT row_to_json(h) FROM (${candidateRow}) h) AS candidate,
    (SELECT t.id FROM trial_searches t WHERE t.candidate_id = ${candidate} AND t.run_id = ${run} AND t.search_sha256 = ${hash}) AS existing,
    ${retrievedOk} AS retrieved_ok`)
  type Facts = { owned: boolean; candidate: { drug_name: string | null; disease_name: string | null } | null; existing: string | null; retrieved_ok: boolean }
  const [f] = (facts as unknown as { rows: Facts[] }).rows
  assert(f !== undefined, "a refusal read returned no row")
  if (!f.owned || f.candidate === null) return null
  if (f.existing !== null) return { searchId: f.existing }
  if (f.candidate.drug_name !== intervention || f.candidate.disease_name !== condition) {
    throw new TrialRecordError("invalid", "options.query: the query does not name the candidate (its drug_name and its manifest's disease name)")
  }
  if (!f.retrieved_ok) throw new TrialRecordError("invalid", `capture.requests: a retrieved_at is after the save (more than ${TRIAL_CLOCK_SKEW_MS_MAX} ms ahead)`)
  assert(false, "saveTrialSearch: refused with no reason found")
}

// ---------- read ----------

interface StoredRow {
  candidate_id: string | null
  drug_name: string | null
  disease_name: string | null
  id: string | null
  search_run_id: string | null
  search_candidate_id: string | null
  search: unknown
  search_sha256: string | null
  created_at: string | null
  artifacts: Record<string, { bytes: number; content: string }> | null
}

/** Dispatch on the version, then re-run the build's checks as asserts, in the order the interface pins, and rebuild. */
function openSearch(row: StoredRow, run: string, candidate: string): SavedTrialSearch {
  const where = `trial search ${row.id}`
  const stored = row.search
  const version = stored !== null && typeof stored === "object" && "schema_version" in stored ? stored.schema_version : undefined
  if (version !== SCHEMA_VERSION) throw new TrialRecordError("unsupported_version", `${where}: schema_version`)
  assert(row.id !== null && row.search_sha256 !== null && row.created_at !== null, `${where}: a joined search row has null columns`)
  assert(row.search_run_id === run && row.search_candidate_id === candidate, `${where}: run or candidate id disagrees`)
  assert(sha256(canonicalJson(stored)) === row.search_sha256, `${where}: search hash differs`)
  const parsed = TrialSearchV1Schema.safeParse(stored)
  assert(parsed.success, `${where}: stored search does not parse`)
  const s = parsed.data
  const { query, cutoff } = s.options
  assert(query.intervention === row.drug_name && query.condition === row.disease_name, `${where}: query does not name the candidate`)
  assert(licenceAllowed("clinicaltrials_gov", s.terms.licence), `${where}: licence not allowed for clinicaltrials_gov`)

  const isId = (v: unknown) => typeof v === "string" && NCT_ID.test(v)
  for (const study of s.studies) assert(isId(study.nct_id.value), `${where}: invalid nct id`)
  for (const r of s.requests) assert(r.kind !== "study" || isId(r.nct_id), `${where}: invalid nct id`)

  assert(isDate(cutoff), `${where}: invalid date`)
  for (const { registration: g, reported_outcome: o } of s.studies) {
    const dates = [g.first_submitted.value, g.first_posted.value, g.last_update_posted.value]
    if (o.state === "posted") dates.push(o.results_first_posted.value)
    assert(dates.every(isDate), `${where}: invalid date`)
    assert(String(g.first_posted.value) <= cutoff, `${where}: invalid date`)
  }

  const createdAt = Date.parse(row.created_at)
  const firstPosted = new Map(s.studies.map((study) => [String(study.nct_id.value), String(study.registration.first_posted.value)]))
  for (const r of s.requests) {
    if (r.retrieved_at === null) continue
    const inTime = isRetrievedAt(r.retrieved_at) && Date.parse(r.retrieved_at) <= createdAt + TRIAL_CLOCK_SKEW_MS_MAX
    assert(inTime, `${where}: invalid retrieved_at`)
    const posted = r.nct_id === null ? undefined : firstPosted.get(r.nct_id)
    assert(posted === undefined || dayOf(r.retrieved_at) >= posted, `${where}: invalid retrieved_at`)
  }

  assert(s.requests.reduce((sum, r) => sum + r.attempts, 0) <= s.calls_max, `${where}: attempts exceed calls_max`)

  // The capture the record was built from: a request with an artifact was fetched (bytes iff fetched), its state and
  // reason the build's refinement of it. Untyped: the build validates it as caller input.
  const requests = s.requests.map(({ artifact, ...r }) => {
    if (artifact === null) return { ...r, bytes: null }
    const found = row.artifacts?.[artifact.sha256]
    assert(found !== undefined, `${where}: artifact missing`)
    const content = Buffer.from(found.content, "base64")
    assert(sha256Bytes(content) === artifact.sha256, `${where}: artifact hash differs`)
    assert(content.byteLength === artifact.bytes && Number(found.bytes) === artifact.bytes, `${where}: artifact byte count differs`)
    return { ...r, state: "fetched", reason: null, bytes: content }
  })

  let rebuilt: TrialSearchV1
  try {
    rebuilt = build({ options: s.options, requests }, s.terms).search
  } catch (error) {
    if (error instanceof TrialRecordError) assert(false, `${where}: rebuild differs (${error.message})`)
    throw error
  }
  assert(canonicalJson(rebuilt) === canonicalJson(stored), `${where}: rebuild differs`)
  return { searchId: row.id, runId: run, candidateId: candidate, createdAt: row.created_at, search: s, searchSha256: row.search_sha256 }
}

/**
 * The candidate's trial searches, without calling any service, in save order (created_at, then id), each re-checked
 * against its stored bytes and rebuilt. Null when the run is not the caller's, the candidate is not in it, or an id
 * is not a uuid; [] for none.
 */
export async function getTrialSearches(db: Db, ownerId: string, runId: string, candidateId: string): Promise<SavedTrialSearch[] | null> {
  if (!isRunId(runId) || !isRunId(candidateId)) return null
  const run = runId.toLowerCase()
  const candidate = candidateId.toLowerCase()
  // One statement: the run row, its candidate (even without searches, which tells "none" from "not yours") and each
  // search with the artifacts its requests name. A lax JSON path, so an edited record trips an assert, not SQL.
  const result = await db.execute(sql`
    SELECT h.id AS candidate_id, h.row ->> 'drug_name' AS drug_name, m.manifest #>> '{envelope,disease,name}' AS disease_name,
      t.id, t.run_id AS search_run_id, t.candidate_id AS search_candidate_id, t.search, t.search_sha256,
      to_char(t.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
      (SELECT json_object_agg(a.sha256, json_build_object('bytes', a.bytes, 'content', encode(a.content, 'base64')))
       FROM evidence_artifacts a
       WHERE a.sha256 IN (SELECT jsonb_path_query(t.search, 'lax $.requests[*].artifact.sha256') #>> '{}')) AS artifacts
    FROM runs r
    LEFT JOIN candidate_hypotheses h ON h.run_id = r.id AND h.id = ${candidate}
    LEFT JOIN run_manifests m ON m.id = h.manifest_id
    LEFT JOIN trial_searches t ON t.candidate_id = h.id
    WHERE r.id = ${run} AND r.owner_id = ${ownerId}
    ORDER BY t.created_at, t.id`)
  const rows = (result as unknown as { rows: StoredRow[] }).rows
  if (rows.length === 0 || rows[0].candidate_id === null) return null
  return rows.filter((row) => row.id !== null).map((row) => openSearch(row, run, candidate))
}
