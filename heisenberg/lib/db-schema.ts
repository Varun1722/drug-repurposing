// Tables for saved runs (docs/roadmap.md section 8.2). Migrations are generated from this file
// (`pnpm db:generate`) into drizzle/ and applied with `pnpm db:migrate`.
//
// A run belongs to one Clerk user (owner_id). Every query in lib/runs.ts filters on it; there is
// no row-level security. Not stored on purpose: PDB text (about 1 MB per protein, re-downloaded by
// PDB id) and SSE progress events.

import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { STAGES } from "./types"

export const RUN_STATUSES = ["running", "done", "failed"] as const
/** A step row is written when the step ends, so a step that never finished has no row. */
export const STEP_STATUSES = ["done", "failed"] as const
export const JOB_STATUSES = ["running", "done", "failed"] as const
/** Pipeline steps saved as run_steps rows. Docking has its own tables (dock_jobs, docking_results). */
export const RUN_STEPS = ["review", "structures", "analyze", "expand", "report", "paper"] as const
export const CHAT_ROLES = ["system", "user", "assistant"] as const
/** The three tables of a stage 1 result (lib/candidate-types.ts) a saved candidate can come from. */
export const CANDIDATE_LISTS = ["candidates", "known_controls", "excluded"] as const

export type RunStatus = (typeof RUN_STATUSES)[number]
export type StepStatus = (typeof STEP_STATUSES)[number]
export type RunStep = (typeof RUN_STEPS)[number]

/** Numbers for the runs list, so it does not load every step. */
export interface RunSummary {
  proteins?: number
  drugs?: number
  docked?: number
  /**
   * The best three by pose score. Written as `poseScore`; summaries saved before 002a say `confidence`
   * for the same number. Read them with readSummary (lib/saved-scores.ts).
   */
  top?: { drug: string; protein: string; poseScore?: number; confidence?: number }[]
}

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Clerk user id. */
    ownerId: text("owner_id").notNull(),
    disease: text("disease").notNull(),
    /** What the sidebar shows. Null until the user renames the run, then the disease is the title. */
    title: text("title"),
    favorite: boolean("favorite").notNull().default(false),
    status: text("status", { enum: RUN_STATUSES }).notNull().default("running"),
    /** The last step that finished: a RUN_STEPS value or "dock". */
    stage: text("stage"),
    summary: jsonb("summary").$type<RunSummary>().notNull().default({}),
    /** Prompt file versions used (promptVersions() in lib/prompts.ts), merged in as steps finish. */
    promptVersions: jsonb("prompt_versions").$type<Record<string, string>>().notNull().default({}),
    model: text("model"),
    /** Paid route calls made for this run, capped by MAX_CALLS_PER_RUN (claimRunCall in lib/runs.ts). */
    calls: integer("calls").notNull().default(0),
    /** LLM tokens (prompt + completion) spent for this run, capped by MAX_TOKENS_PER_RUN (lib/llm.ts, chargeRunTokens in lib/runs.ts). */
    tokens: integer("tokens").notNull().default(0),
    /** Creation order. Timestamps can tie, so lists sort on this. */
    seq: integer("seq").generatedAlwaysAsIdentity(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("runs_owner_seq_idx").on(t.ownerId, t.seq.desc())]
)

export const runSteps = pgTable(
  "run_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    step: text("step", { enum: RUN_STEPS }).notNull(),
    /** Docking round; 1 for steps that do not repeat. */
    round: integer("round").notNull().default(1),
    status: text("status", { enum: STEP_STATUSES }).notNull(),
    output: jsonb("output"),
    warnings: jsonb("warnings"),
    error: text("error"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [unique("run_steps_run_step_round_uq").on(t.runId, t.step, t.round)]
)

/** One Modal docking job. A round is docked in several jobs (lib/dock-batches.ts), so job ids live here. */
export const dockJobs = pgTable(
  "dock_jobs",
  {
    jobId: text("job_id").primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    status: text("status", { enum: JOB_STATUSES }).notNull().default("running"),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("dock_jobs_run_idx").on(t.runId)]
)

export const dockingResults = pgTable(
  "docking_results",
  {
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    protein: text("protein").notNull(),
    drug: text("drug").notNull(),
    pdbId: text("pdb_id"),
    stage: text("stage", { enum: STAGES }),
    category: text("category"),
    // The three GNINA numbers of the best pose, under their real names (DockingResult says what each is).
    // Null means unknown: rows saved before migration 0004 have the first and third filled in from the two
    // legacy columns below, and never have a CNN affinity. Read them with readSavedScores (lib/saved-scores.ts).
    poseScore: real("pose_score"),
    cnnAffinity: real("cnn_affinity"),
    vinaAffinity: real("vina_affinity"),
    /**
     * Legacy: the pose score, under the name it was first saved with. Not a confidence. Still written
     * (the column is NOT NULL) so a web build from before 0004 can read new rows during the rollout;
     * a later migration drops it, once nothing old is deployed.
     */
    confidence: real("confidence").notNull(),
    /** Legacy: the Vina affinity, mirrored like `confidence`; the same later migration drops it. */
    affinity: real("affinity"),
    mechanism: text("mechanism"),
    fdaStatus: text("fda_status"),
    source: text("source"),
    poses: jsonb("poses"),
    /**
     * How the pose was produced, as the worker sent it (lib/dock-settings.ts). Null for rows saved before
     * migration 0005 and for results from a worker older than 002c. Read it with readDockSettings, which
     * turns anything this build does not recognise into unknown; the stored object is kept as sent.
     */
    settings: jsonb("dock_settings").$type<unknown>(),
  },
  (t) => [primaryKey({ columns: [t.runId, t.round, t.protein, t.drug] })]
)

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    role: text("role", { enum: CHAT_ROLES }).notNull(),
    content: text("content").notNull(),
    /** Write order. Timestamps can tie, so the chat sorts on this. */
    seq: integer("seq").generatedAlwaysAsIdentity(),
    createdAt: createdAt(),
  },
  (t) => [index("chat_messages_run_seq_idx").on(t.runId, t.seq)]
)

/**
 * Answers from outside services, shared by all users (docs/upstream-rate-limits.md, layer 1): PubChem
 * by drug name, ChEMBL stage by InChIKey. Failures are never stored, only answers ("not found" included,
 * as a null value). Read and written by lib/lookup-cache.ts.
 */
export const lookupCache = pgTable(
  "lookup_cache",
  {
    source: text("source").notNull(),
    key: text("key").notNull(),
    value: jsonb("value"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.source, t.key] })]
)

/**
 * What a saved candidate was produced from (slice 007a): the request, the result envelope and the
 * pins, as version-tagged JSON written and read by lib/candidate-records.ts. Runs saved before
 * migration 0007 have none.
 */
export const runManifests = pgTable(
  "run_manifests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    manifest: jsonb("manifest").$type<unknown>().notNull(),
    /** sha256 of the manifest's canonical JSON (jsonb reorders keys, so the stored text is not it). */
    manifestSha256: text("manifest_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The target of candidate_hypotheses' composite foreign key, so a candidate can only point at a manifest of its own run.
    unique("run_manifests_id_run_uq").on(t.id, t.runId),
    // Saving the same manifest again finds the existing row instead of adding a copy.
    unique("run_manifests_run_sha_uq").on(t.runId, t.manifestSha256),
  ]
)

/** One candidate row as stage 1 returned it, linked to the manifest it came from. Read by lib/candidate-records.ts. */
export const candidateHypotheses = pgTable(
  "candidate_hypotheses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    manifestId: uuid("manifest_id").notNull(),
    list: text("list", { enum: CANDIDATE_LISTS }).notNull(),
    drugEcId: text("drug_ec_id").notNull(),
    row: jsonb("row").$type<unknown>().notNull(),
    /** sha256 of the row's canonical JSON. */
    rowSha256: text("row_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Not null plus (manifest_id, run_id): no candidate can exist without a manifest of its own run.
    foreignKey({
      name: "candidate_hypotheses_manifest_run_fk",
      columns: [t.manifestId, t.runId],
      foreignColumns: [runManifests.id, runManifests.runId],
    }).onDelete("cascade"),
    // Saving the same pick from the same manifest again finds the existing row instead of adding a copy.
    unique("candidate_hypotheses_manifest_list_drug_uq").on(t.manifestId, t.list, t.drugEcId),
    // The target of claim_records' composite foreign key (the primary key already makes it unique).
    unique("candidate_hypotheses_id_run_uq").on(t.id, t.runId),
    // getRunCandidates reads by run.
    index("candidate_hypotheses_run_idx").on(t.runId),
  ]
)

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" })

/**
 * A raw public record, byte for byte, addressed by its sha256 (slice 007b). Global, not per run: only
 * redistributable public content is stored here, never user data, so a row outlives the runs and
 * accounts that cite it. Written once (ON CONFLICT DO NOTHING) and never updated.
 */
export const evidenceArtifacts = pgTable(
  "evidence_artifacts",
  {
    sha256: text("sha256").primaryKey(),
    bytes: integer("bytes").notNull(),
    mediaType: text("media_type").notNull(),
    content: bytea("content").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The database itself refuses content that does not match its key or its byte count.
    check(
      "evidence_artifacts_content_ck",
      sql`${t.sha256} = encode(sha256(${t.content}), 'hex') AND ${t.bytes} = octet_length(${t.content})`
    ),
  ]
)

/** One claim about a saved candidate, as version-tagged JSON written and read by lib/evidence-records.ts. */
export const claimRecords = pgTable(
  "claim_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id").notNull(),
    claim: jsonb("claim").$type<unknown>().notNull(),
    /** sha256 of the canonical JSON of the claim and its evidence records in order. */
    claimSha256: text("claim_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A claim can only be about a candidate of its own run.
    foreignKey({
      name: "claim_records_candidate_run_fk",
      columns: [t.candidateId, t.runId],
      foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId],
    }).onDelete("cascade"),
    // The target of evidence_records' composite foreign key.
    unique("claim_records_id_run_uq").on(t.id, t.runId),
    // Saving the same claim with the same evidence again finds the existing row; getCandidateClaims reads by candidate.
    unique("claim_records_candidate_sha_uq").on(t.candidateId, t.claimSha256),
  ]
)

/** One passage cited by one claim, located in a stored artifact. Read by lib/evidence-records.ts. */
export const evidenceRecords = pgTable(
  "evidence_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").notNull(),
    claimId: uuid("claim_id").notNull(),
    /** 0-based position in the claim's evidence list. */
    ordinal: integer("ordinal").notNull(),
    artifactSha256: text("artifact_sha256")
      .notNull()
      .references(() => evidenceArtifacts.sha256, { onDelete: "restrict" }),
    record: jsonb("record").$type<unknown>().notNull(),
    /** sha256 of the record's canonical JSON. */
    recordSha256: text("record_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // An evidence row can only belong to a claim of its own run.
    foreignKey({
      name: "evidence_records_claim_run_fk",
      columns: [t.claimId, t.runId],
      foreignColumns: [claimRecords.id, claimRecords.runId],
    }).onDelete("cascade"),
    unique("evidence_records_claim_ordinal_uq").on(t.claimId, t.ordinal),
  ]
)

export const STAGE_JOB_STATES = ["reserved", "submitted", "done", "failed"] as const
export const STAGE_JOB_REASONS = [
  "epoch_changed",
  "job_failed",
  "job_forgotten",
  "poll_deadline",
  "service_unavailable",
  "bad_response",
  "invalid_request",
  "internal_error",
  "unauthorized",
  "key_conflict",
  "unsupported_version",
  "limit_exceeded",
  "artifact_mismatch",
  // 008b: the sweeper fails a row nobody finished.
  "abandoned",
] as const

/**
 * One remote stage 1 job per idempotency key (run, step, round), written and read by lib/stage-jobs.ts
 * (slice 008a). Holds the request's digest (008s) and the result's hash and byte count, never the result.
 * Every storage rule is a CHECK.
 */
export const stageJobs = pgTable(
  "stage_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    step: text("step").notNull(),
    round: integer("round").notNull(),
    serviceEpoch: text("service_epoch").notNull(),
    requestSha256: text("request_sha256").notNull(),
    remoteJobId: text("remote_job_id"),
    state: text("state", { enum: STAGE_JOB_STATES }).notNull().default("reserved"),
    reason: text("reason", { enum: STAGE_JOB_REASONS }),
    remoteError: jsonb("remote_error").$type<unknown>(),
    resultSha256: text("result_sha256"),
    resultBytes: integer("result_bytes"),
    chargeUnits: integer("charge_units").notNull().default(0),
    submitAttempts: integer("submit_attempts").notNull().default(0),
    polls: integer("polls").notNull().default(0),
    createdAt: createdAt(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    unique("stage_jobs_key_uq").on(t.runId, t.step, t.round),
    check("stage_jobs_round_ck", sql`${t.round} > 0`),
    check("stage_jobs_state_ck", sql`${t.state} IN ('reserved', 'submitted', 'done', 'failed')`),
    check(
      "stage_jobs_reason_ck",
      sql`(${t.state} = 'failed') = (${t.reason} IS NOT NULL) AND (${t.reason} IS NULL OR ${t.reason} IN (${sql.raw(
        STAGE_JOB_REASONS.map((r) => `'${r}'`).join(", ")
      )}))`
    ),
    check(
      "stage_jobs_done_ck",
      sql`(${t.state} = 'done') = (${t.resultSha256} IS NOT NULL) AND (${t.state} = 'done') = (${t.resultBytes} IS NOT NULL) AND (${t.state} = 'done') = (${t.chargeUnits} = 1) AND ${t.chargeUnits} IN (0, 1)`
    ),
    check(
      "stage_jobs_job_id_ck",
      sql`(${t.state} NOT IN ('submitted', 'done') OR ${t.remoteJobId} IS NOT NULL) AND (${t.submittedAt} IS NULL) = (${t.remoteJobId} IS NULL)`
    ),
    check("stage_jobs_remote_error_ck", sql`${t.remoteError} IS NULL OR ${t.reason} = 'job_failed'`),
    check("stage_jobs_finished_ck", sql`(${t.finishedAt} IS NOT NULL) = (${t.state} IN ('done', 'failed'))`),
    check("stage_jobs_request_ck", sql`${t.requestSha256} ~ '^[0-9a-f]{64}$'`),
    check(
      "stage_jobs_result_ck",
      sql`(${t.resultSha256} IS NULL OR ${t.resultSha256} ~ '^[0-9a-f]{64}$') AND (${t.resultBytes} IS NULL OR ${t.resultBytes} >= 0) AND ${t.submitAttempts} >= 0 AND ${t.polls} >= 0`
    ),
  ]
)

/** Why a stage's result was not saved: the save step's own words plus 008a's failure words that can end a done or never-reserved stage. */
export const STAGE_RESULT_SAVE_REASONS = [
  "artifact_gone",
  "artifact_mismatch",
  "source_pin_mismatch",
  "record_refused",
  "run_not_owned",
  "no_answer",
  "abandoned",
  "service_unavailable",
  "internal_error",
  "bad_response",
  "unauthorized",
  "limit_exceeded",
] as const
/** unverified: no trusted artifact backs the row (not read, gone, mismatched, or the stage never ended); no_answer: the worker answered with a status other than ok. */
export const ARTIFACT_STATES = ["complete", "partial", "no_answer", "unverified"] as const
/** The worker's own `result.status` word, kept verbatim. */
export const ANSWER_STATUSES = ["ok", "choose", "unresolved", "not_covered", "no_evidence"] as const
/** Reasons whose stage never had a trusted artifact: their rows are `unverified` with no answer_status. */
export const UNVERIFIED_SAVE_REASONS = [
  "artifact_gone",
  "artifact_mismatch",
  "abandoned",
  "service_unavailable",
  "internal_error",
  "bad_response",
  "unauthorized",
  "limit_exceeded",
] as const
export const SAVE_STATES = ["saved", "not_saved"] as const
/** Written by no code in 008b: a scientist's decision, a later slice's. */
export const ACCEPTANCE_STATES = ["unreviewed", "accepted", "rejected"] as const

const inList = (words: readonly string[]) => sql.raw(words.map((w) => `'${w}'`).join(", "))

/** One stage 1 job's treatment-overlap result as its own versioned record (slice 008b), written and read by lib/overlap-records.ts. */
export const overlapRecords = pgTable(
  "overlap_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    record: jsonb("record").$type<unknown>().notNull(),
    /** sha256 of the record's canonical JSON (jsonb reorders keys, so the stored text is not it). */
    recordSha256: text("record_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("overlap_records_key_uq").on(t.runId, t.recordSha256),
    // The target of stage_results' composite foreign key, so a stage can only point at a record of its own run.
    unique("overlap_records_id_run_uq").on(t.id, t.runId),
    check("overlap_records_sha_ck", sql`${t.recordSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/**
 * What came of one stage (slice 008b): the artifact's state and per-source statuses, and whether its
 * records were saved. Execution stays on stage_jobs; acceptance is a third, separate column.
 * Written and read by lib/stage-results.ts. First writer wins: a not_saved row written first keeps
 * its records from ever being written.
 */
export const stageResults = pgTable(
  "stage_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    step: text("step").notNull(),
    round: integer("round").notNull(),
    /** Null only when reserve never reached the service, so no job row exists. */
    stageJobId: uuid("stage_job_id").references(() => stageJobs.id, { onDelete: "cascade" }),
    artifactState: text("artifact_state", { enum: ARTIFACT_STATES }).notNull(),
    /** `[{source, status, reason}]`: the worker's own status word per requested source. */
    sources: jsonb("sources").$type<unknown>().notNull(),
    saveState: text("save_state", { enum: SAVE_STATES }).notNull(),
    saveReason: text("save_reason", { enum: STAGE_RESULT_SAVE_REASONS }),
    /** `result.status` as the worker sent it; null only when no artifact was read (artifact_state unverified). */
    answerStatus: text("answer_status", { enum: ANSWER_STATUSES }),
    /** For source_pin_mismatch only: `{ pinned, received }` of the first differing pin. */
    saveDetail: jsonb("save_detail").$type<unknown>(),
    manifestId: uuid("manifest_id"),
    overlapRecordId: uuid("overlap_record_id"),
    nSaved: integer("n_saved").notNull().default(0),
    acceptance: text("acceptance", { enum: ACCEPTANCE_STATES }).notNull().default("unreviewed"),
    createdAt: createdAt(),
  },
  (t) => [
    unique("stage_results_key_uq").on(t.runId, t.step, t.round),
    foreignKey({
      name: "stage_results_manifest_run_fk",
      columns: [t.manifestId, t.runId],
      foreignColumns: [runManifests.id, runManifests.runId],
    }),
    foreignKey({
      name: "stage_results_overlap_run_fk",
      columns: [t.overlapRecordId, t.runId],
      foreignColumns: [overlapRecords.id, overlapRecords.runId],
    }),
    check(
      "stage_results_state_ck",
      sql`${t.step} IN ('stage1_candidates', 'stage1_treatment_overlap') AND ${t.round} > 0 AND ${t.artifactState} IN (${inList(ARTIFACT_STATES)}) AND ${t.saveState} IN (${inList(SAVE_STATES)})`
    ),
    check("stage_results_reason_ck", sql`${t.saveReason} IS NULL OR ${t.saveReason} IN (${inList(STAGE_RESULT_SAVE_REASONS)})`),
    // no_answer and unverified rows have no sources (no source ran, or none was trusted); partial iff a requested source
    // is not ok (a source the request switched off does not count).
    check(
      "stage_results_artifact_ck",
      sql`CASE WHEN jsonb_typeof(${t.sources}) = 'array' THEN
        (${t.artifactState} IN ('no_answer', 'unverified')) = (jsonb_array_length(${t.sources}) = 0)
        AND NOT jsonb_path_exists(${t.sources}, '$[*] ? (@.source != "matrix" && @.source != "txgnn" && @.source != "treatment_overlap")')
        AND (${t.artifactState} IN ('no_answer', 'unverified') OR (${t.artifactState} = 'partial') = jsonb_path_exists(${t.sources}, '$[*] ? (@.status != "ok" && @.reason != "matrix_only_request")'))
        ELSE false END`
    ),
    check(
      "stage_results_answer_ck",
      sql`(${t.answerStatus} IS NULL OR ${t.answerStatus} IN (${inList(ANSWER_STATUSES)}))
        AND (${t.artifactState} = 'unverified') = (${t.answerStatus} IS NULL)
        AND (${t.artifactState} = 'no_answer') = (${t.answerStatus} IS NOT NULL AND ${t.answerStatus} <> 'ok')
        AND (${t.saveReason} IS NULL OR ${t.saveReason} NOT IN (${inList(UNVERIFIED_SAVE_REASONS)}) OR ${t.artifactState} = 'unverified')
        AND ((${t.saveReason} IS NOT NULL AND ${t.saveReason} NOT IN ('no_answer', 'source_pin_mismatch')) OR ${t.artifactState} <> 'unverified')
        AND (${t.saveReason} IS DISTINCT FROM 'no_answer' OR ${t.artifactState} = 'no_answer')`
    ),
    check("stage_results_detail_ck", sql`${t.saveDetail} IS NULL OR ${t.saveReason} = 'source_pin_mismatch'`),
    check(
      "stage_results_saved_ck",
      sql`(${t.saveState} = 'saved') = (${t.saveReason} IS NULL)
        AND (${t.saveState} = 'saved') = (${t.manifestId} IS NOT NULL OR ${t.overlapRecordId} IS NOT NULL)
        AND NOT (${t.manifestId} IS NOT NULL AND ${t.overlapRecordId} IS NOT NULL)
        AND (${t.saveState} = 'not_saved' OR ${t.stageJobId} IS NOT NULL)
        AND (${t.manifestId} IS NULL OR (${t.step} = 'stage1_candidates' AND ${t.artifactState} NOT IN ('no_answer', 'unverified')))
        AND (${t.overlapRecordId} IS NULL OR ${t.step} = 'stage1_treatment_overlap')`
    ),
    check("stage_results_nsaved_ck", sql`${t.nSaved} >= 0 AND ${t.nSaved} <= 100 AND (${t.saveState} = 'saved' OR ${t.nSaved} = 0)`),
    check("stage_results_acceptance_ck", sql`${t.acceptance} IN (${inList(ACCEPTANCE_STATES)})`),
  ]
)

// The per-run cap on candidate_hypotheses is a trigger (drizzle has no trigger syntax): see the end of
// drizzle/0011_*.sql, `candidate_hypotheses_run_cap`.
