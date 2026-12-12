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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
import { STAGES } from "./types"

/** `cancelled` is final: a cancel sets it where the run was running, and a later step save never changes it (lib/runs.ts). */
export const RUN_STATUSES = ["running", "done", "failed", "cancelled"] as const
/** A step row is written when the step ends, so a step that never finished has no row. */
export const STEP_STATUSES = ["done", "failed"] as const
export const JOB_STATUSES = ["running", "done", "failed", "cancelled"] as const
/** Where a cancel asked the docking worker to stop a job: it did, it has no cancel (404), or the call failed. */
export const DOCK_REMOTE_CANCELS = ["cancelled", "unavailable", "failed"] as const
export const RUN_MODES_DB = ["fast", "deep"] as const
/** `request`: POST /api/runs carried approve: true; `approve_route`: POST /api/runs/{id}/approve. */
export const APPROVAL_BASES = ["request", "approve_route"] as const
/** Why a run's paid work ended, first writer wins (lib/spend.ts). `cancelled` is the researcher's choice; the others are the run's own limits. */
export const RUN_STOP_REASONS = ["cancelled", "budget_exhausted", "deadline", "overrun"] as const
export const SPEND_KINDS = ["llm", "exa", "dock", "stage1"] as const
export const SPEND_STATES = ["reserved", "dispatched", "settled", "released"] as const
/** How a reservation ended: the four charge words (a settlement) or `released` (never sent, not charged). */
export const SPEND_CHARGE_BASES = ["measured", "refused", "estimated", "estimate_unconfirmed"] as const
export const SPEND_BASES = [...SPEND_CHARGE_BASES, "released"] as const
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
    /** LLM tokens (prompt + completion) spent for this run: written only by lib/spend.ts when an attempt settles. */
    tokens: integer("tokens").notNull().default(0),
    // ---- slice 008c: the estimate, its approval and the spend ledger's counters (lib/spend.ts) ----
    mode: text("mode", { enum: RUN_MODES_DB }).notNull().default("deep"),
    /** What the run is expected to cost (lib/estimates.ts), written once at creation and never edited. */
    estimate: jsonb("estimate").$type<unknown>(),
    estimateSha256: text("estimate_sha256"),
    /** The hash the researcher approved; no paid attempt starts unless it equals estimate_sha256. */
    approvedEstimateSha256: text("approved_estimate_sha256"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvalBasis: text("approval_basis", { enum: APPROVAL_BASES }),
    /** approved_at plus the mode's deadline: the last moment a paid attempt may start (database clock). */
    deadlineAt: timestamp("deadline_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    stopReason: text("stop_reason", { enum: RUN_STOP_REASONS }),
    stoppedAt: timestamp("stopped_at", { withTimezone: true }),
    // Counters, never sums: the ceiling check reads these, because a sum() reads the statement's snapshot and two parallel reserves would both pass.
    /** µUSD held by reservations in state reserved or dispatched. */
    reservedMicrousd: integer("reserved_microusd").notNull().default(0),
    /** µUSD charged by settled reservations. */
    spentMicrousd: integer("spent_microusd").notNull().default(0),
    reservedTokens: integer("reserved_tokens").notNull().default(0),
    /** LLM and Exa reservations in state reserved or dispatched. */
    inFlight: integer("in_flight").notNull().default(0),
    /** µUSD by which settled actuals exceeded their reservations; any number above 0 is a broken provider assumption. */
    overrunMicrousd: integer("overrun_microusd").notNull().default(0),
    /** Creation order. Timestamps can tie, so lists sort on this. */
    seq: integer("seq").generatedAlwaysAsIdentity(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("runs_owner_seq_idx").on(t.ownerId, t.seq.desc()),
    check("runs_mode_ck", sql`${t.mode} IN ('fast', 'deep')`),
    check(
      "runs_counters_ck",
      sql`${t.calls} >= 0 AND ${t.tokens} >= 0 AND ${t.reservedMicrousd} >= 0 AND ${t.spentMicrousd} >= 0 AND ${t.reservedTokens} >= 0 AND ${t.inFlight} >= 0 AND ${t.overrunMicrousd} >= 0`
    ),
    // I5: an approval names exactly the stored estimate (a NULL comparison would pass a CHECK, so both are tested for NULL).
    check(
      "runs_approval_ck",
      sql`(${t.approvedEstimateSha256} IS NULL AND ${t.approvedAt} IS NULL AND ${t.approvalBasis} IS NULL AND ${t.deadlineAt} IS NULL)
        OR (${t.approvedEstimateSha256} IS NOT NULL AND ${t.approvedEstimateSha256} = ${t.estimateSha256}
          AND ${t.approvedAt} IS NOT NULL AND ${t.deadlineAt} IS NOT NULL AND ${t.approvalBasis} IS NOT NULL AND ${t.approvalBasis} IN ('request', 'approve_route'))`
    ),
    // I7: stop_reason and stopped_at are set together, and a cancel always leaves a reason.
    check(
      "runs_stop_ck",
      sql`(${t.stopReason} IS NULL) = (${t.stoppedAt} IS NULL) AND (${t.cancelledAt} IS NULL OR ${t.stopReason} IS NOT NULL)
        AND (${t.stopReason} IS NULL OR ${t.stopReason} IN ('cancelled', 'budget_exhausted', 'deadline', 'overrun'))`
    ),
    // No approval without an estimate either: with a NULL hash the equality in runs_approval_ck is NULL and passes, so this check holds it.
    check(
      "runs_estimate_ck",
      sql`(${t.estimate} IS NULL) = (${t.estimateSha256} IS NULL) AND (${t.approvedEstimateSha256} IS NULL OR ${t.estimateSha256} IS NOT NULL)`
    ),
    // I2: spent plus reserved stays inside the pinned ceiling (the environment only lowers it) unless an overrun was recorded.
    check(
      "runs_ceiling_ck",
      sql`${t.overrunMicrousd} > 0 OR ${t.spentMicrousd} + ${t.reservedMicrousd} <= CASE ${t.mode} WHEN 'fast' THEN 2500000 ELSE 10000000 END`
    ),
  ]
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
    /** Set when a cancel asked the worker to stop this job (slice 008c); null otherwise. */
    remoteCancel: text("remote_cancel", { enum: DOCK_REMOTE_CANCELS }),
    createdAt: createdAt(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("dock_jobs_run_idx").on(t.runId)]
)

/**
 * The spend ledger (slice 008c, written and read by lib/spend.ts): one row per paid attempt, the worst
 * case reserved before it is sent and the charge settled after. The run row's counters are the sums of
 * these rows (invariant I3); getRunBudget re-sums them and asserts it.
 */
export const spendReservations = pgTable(
  "spend_reservations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    kind: text("kind", { enum: SPEND_KINDS }).notNull(),
    state: text("state", { enum: SPEND_STATES }).notNull().default("reserved"),
    basis: text("basis", { enum: SPEND_BASES }),
    estimateMicrousd: integer("estimate_microusd").notNull(),
    estimateTokens: integer("estimate_tokens").notNull(),
    actualMicrousd: integer("actual_microusd"),
    actualTokens: integer("actual_tokens"),
    /** The measured actual exceeded the reservation: a provider broke an assumption. */
    overrun: boolean("overrun").notNull().default(false),
    createdAt: createdAt(),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    settledAt: timestamp("settled_at", { withTimezone: true }),
  },
  (t) => [
    unique("spend_reservations_run_key_uq").on(t.runId, t.key),
    check("spend_kind_ck", sql`${t.kind} IN ('llm', 'exa', 'dock', 'stage1')`),
    // I4: reserved -> dispatched -> settled, or reserved -> released; the basis and the actual say which.
    check(
      "spend_state_ck",
      // coalesce: a NULL basis would make a comparison NULL, and a CHECK passes on NULL.
      sql`${t.state} IN ('reserved', 'dispatched', 'settled', 'released')
        AND (${t.state} = 'settled') = coalesce(${t.actualMicrousd} IS NOT NULL AND ${t.actualTokens} IS NOT NULL
          AND ${t.basis} IN ('measured', 'refused', 'estimated', 'estimate_unconfirmed'), false)
        AND (${t.state} = 'released') = coalesce(${t.basis} = 'released' AND ${t.actualMicrousd} IS NULL AND ${t.actualTokens} IS NULL, false)
        AND (${t.state} IN ('reserved', 'dispatched')) = (${t.basis} IS NULL AND ${t.actualMicrousd} IS NULL AND ${t.actualTokens} IS NULL)
        AND (${t.state} NOT IN ('dispatched', 'settled') OR ${t.dispatchedAt} IS NOT NULL) AND (${t.state} <> 'reserved' OR ${t.dispatchedAt} IS NULL)
        AND (${t.state} IN ('settled', 'released')) = (${t.settledAt} IS NOT NULL)`
    ),
    check(
      "spend_actual_ck",
      sql`${t.overrun} OR ${t.actualMicrousd} IS NULL OR ${t.actualTokens} IS NULL OR (${t.actualMicrousd} <= ${t.estimateMicrousd} AND ${t.actualTokens} <= ${t.estimateTokens})`
    ),
    check(
      "spend_nonneg_ck",
      sql`${t.estimateMicrousd} >= 0 AND ${t.estimateTokens} >= 0 AND coalesce(${t.actualMicrousd}, 0) >= 0 AND coalesce(${t.actualTokens}, 0) >= 0`
    ),
  ]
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
    // The target of dossier_edges' composite foreign key (0016), so an edge can only point at evidence of its own run.
    unique("evidence_records_id_run_uq").on(t.id, t.runId),
  ]
)

/** `cancelled`: the researcher stopped the run; `stopped`: the run's own limits ended it; `failed` means something broke. */
export const STAGE_JOB_STATES = ["reserved", "submitted", "done", "failed", "cancelled", "stopped"] as const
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

/** The reasons a `stopped` row carries (a `cancelled` row has none). */
export const STAGE_JOB_STOP_REASONS = ["deadline", "budget_exhausted", "approval_required"] as const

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
    reason: text("reason", { enum: [...STAGE_JOB_REASONS, ...STAGE_JOB_STOP_REASONS] }),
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
    check("stage_jobs_state_ck", sql`${t.state} IN ('reserved', 'submitted', 'done', 'failed', 'cancelled', 'stopped')`),
    check(
      "stage_jobs_reason_ck",
      sql`(${t.state} IN ('failed', 'stopped')) = (${t.reason} IS NOT NULL) AND (${t.reason} IS NULL
        OR (${t.state} = 'failed' AND ${t.reason} IN (${sql.raw(STAGE_JOB_REASONS.map((r) => `'${r}'`).join(", "))}))
        OR (${t.state} = 'stopped' AND ${t.reason} IN (${sql.raw(STAGE_JOB_STOP_REASONS.map((r) => `'${r}'`).join(", "))})))`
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
    check("stage_jobs_finished_ck", sql`(${t.finishedAt} IS NOT NULL) = (${t.state} IN ('done', 'failed', 'cancelled', 'stopped'))`),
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

export const DOSSIER_ENTRY_KINDS = ["decision", "outcome", "correction"] as const

/**
 * A run's append-only registry (slice 009): locked predictions (`decision`), public outcomes and corrections,
 * as version-tagged JSON written and read by lib/dossier-registry.ts. Never updated or deleted except by a
 * run's deletion: see the triggers at the end of drizzle/0013_*.sql.
 */
export const dossierEntries = pgTable(
  "dossier_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    /** 1, 2, 3 … per run, assigned by the BEFORE INSERT trigger `dossier_entries_seq` under the run row's lock. */
    seq: integer("seq").notNull(),
    kind: text("kind", { enum: DOSSIER_ENTRY_KINDS }).notNull(),
    candidateId: uuid("candidate_id").notNull(),
    /** Null iff kind is decision: an outcome's decision, or the entry a correction corrects. */
    refersTo: uuid("refers_to"),
    entry: jsonb("entry").$type<unknown>().notNull(),
    /** sha256 of the entry's canonical JSON. */
    entrySha256: text("entry_sha256").notNull(),
    /** Database clock. */
    recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "dossier_entries_candidate_run_fk",
      columns: [t.candidateId, t.runId],
      foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId],
    }).onDelete("cascade"),
    // An entry can only refer to an entry of its own run.
    foreignKey({ name: "dossier_entries_refers_run_fk", columns: [t.refersTo, t.runId], foreignColumns: [t.id, t.runId] }),
    unique("dossier_entries_id_run_uq").on(t.id, t.runId),
    unique("dossier_entries_run_seq_uq").on(t.runId, t.seq),
    // A replayed append finds the existing row; the same entry JSON may refer to two different entries.
    unique("dossier_entries_run_target_sha_uq").on(t.runId, t.refersTo, t.entrySha256).nullsNotDistinct(),
    // One locked prediction per candidate.
    uniqueIndex("dossier_entries_decision_uq").on(t.candidateId).where(sql`${t.kind} = 'decision'`),
    check(
      "dossier_entries_ck",
      sql`${t.kind} IN (${inList(DOSSIER_ENTRY_KINDS)}) AND (${t.refersTo} IS NULL) = (${t.kind} = 'decision') AND ${t.seq} > 0 AND ${t.entrySha256} ~ '^[0-9a-f]{64}$'`
    ),
  ]
)

/** One immutable canonical JSON export of a run's records at a registry position (slice 009), lib/dossier-export.ts. */
export const dossierExports = pgTable(
  "dossier_exports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    /** 1, 2, 3 … per run: the BEFORE INSERT trigger `dossier_exports_revision` refuses any but the next under the run row's lock. */
    revision: integer("revision").notNull(),
    schemaRevision: integer("schema_revision").notNull(),
    asOfSeq: integer("as_of_seq").notNull(),
    /** sha256 of the canonical JSON of the body's `options`. */
    optionsSha256: text("options_sha256").notNull(),
    /** The canonical JSON as text: jsonb would reorder its keys. */
    body: text("body").notNull(),
    bodySha256: text("body_sha256").notNull(),
    bodyBytes: integer("body_bytes").notNull(),
    /** The greatest created_at among every row kind the build carried (revision 1: candidates, manifests, claims; revision 2: every kind, an edge by its review's); null for a run with none. */
    recordsAsOf: timestamp("records_as_of", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("dossier_exports_run_revision_uq").on(t.runId, t.revision),
    // Two pins make a revision: the registry position and the records position.
    unique("dossier_exports_key_uq").on(t.runId, t.schemaRevision, t.asOfSeq, t.optionsSha256, t.recordsAsOf).nullsNotDistinct(),
    // The database itself refuses a body that does not match its hash or byte count.
    check(
      "dossier_exports_body_ck",
      sql`${t.bodySha256} = encode(sha256(convert_to(${t.body}, 'UTF8')), 'hex') AND ${t.bodyBytes} = octet_length(convert_to(${t.body}, 'UTF8'))`
    ),
    check("dossier_exports_ck", sql`${t.revision} > 0 AND ${t.asOfSeq} >= 0`),
  ]
)

// The registry's numbering, caps and immutability, and the cap on claims per candidate, are triggers: see
// drizzle/0013_*.sql.

/**
 * One ClinicalTrials.gov search for a saved candidate (slice 010a), as version-tagged JSON written and read by
 * lib/trial-records.ts; its response bodies are evidence_artifacts rows named by sha256 inside `search`. Never
 * updated or deleted except by a run's or candidate's deletion, at most 5 per candidate: see the triggers at the end
 * of drizzle/0014_*.sql.
 */
export const trialSearches = pgTable(
  "trial_searches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id").notNull(),
    search: jsonb("search").$type<unknown>().notNull(),
    /** sha256 of the search's canonical JSON. */
    searchSha256: text("search_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A search can only be about a candidate of its own run.
    foreignKey({
      name: "trial_searches_candidate_run_fk",
      columns: [t.candidateId, t.runId],
      foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId],
    }).onDelete("cascade"),
    unique("trial_searches_id_run_uq").on(t.id, t.runId),
    // The export's refusal (lib/dossier-export.ts) and run deletion look searches up by run.
    index("trial_searches_run_idx").on(t.runId),
    // A replayed save finds the existing row; getTrialSearches reads by candidate.
    unique("trial_searches_candidate_sha_uq").on(t.candidateId, t.searchSha256),
    check("trial_searches_ck", sql`${t.searchSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/**
 * One literature trace for a saved candidate and one claim about it (slice 010b), as version-tagged JSON written and
 * read by lib/literature-records.ts; its response bodies are evidence_artifacts rows named by sha256 inside `trace`.
 * Never updated or deleted except by a run's or candidate's deletion, at most 10 per candidate: see the triggers at
 * the end of drizzle/0015_*.sql.
 */
export const literatureTraces = pgTable(
  "literature_traces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id").notNull(),
    trace: jsonb("trace").$type<unknown>().notNull(),
    /** sha256 of the trace's canonical JSON. */
    traceSha256: text("trace_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A trace can only be about a candidate of its own run.
    foreignKey({
      name: "literature_traces_candidate_run_fk",
      columns: [t.candidateId, t.runId],
      foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId],
    }).onDelete("cascade"),
    unique("literature_traces_id_run_uq").on(t.id, t.runId),
    // The export's refusal (lib/dossier-export.ts) and run deletion look traces up by run.
    index("literature_traces_run_idx").on(t.runId),
    // A replayed save finds the existing row; getLiteratureTraces reads by candidate.
    unique("literature_traces_candidate_sha_uq").on(t.candidateId, t.traceSha256),
    check("literature_traces_ck", sql`${t.traceSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/** The relations an edge may have, each with its one claim kind (010c's edge table; lib/dossier-run.ts RELATION_KIND). */
const EDGE_RELATION_KINDS = sql.raw(
  "('retrieved_for', 'predicted'), ('known_for', 'curated'), ('resembles', 'predicted'), ('registered_in', 'observed'), ('reported_in', 'observed'), ('same_study', 'inferred')"
)

/**
 * One dossier run per run (slice 010c): its pinned options and the Gate A selection, as version-tagged JSON written and
 * read by lib/dossier-records.ts. Never updated or deleted except by the run's deletion (drizzle/0016_*.sql).
 */
export const dossierRuns = pgTable(
  "dossier_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    dossierRun: jsonb("dossier_run").$type<unknown>().notNull(),
    /** sha256 of the dossier run's canonical JSON. */
    dossierRunSha256: text("dossier_run_sha256").notNull(),
    /** sha256 of the canonical JSON of its options: every review of the run names it (saveDossierReview checks it in SQL). */
    optionsSha256: text("options_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("dossier_runs_run_uq").on(t.runId),
    unique("dossier_runs_id_run_uq").on(t.id, t.runId),
    check("dossier_runs_ck", sql`${t.dossierRunSha256} ~ '^[0-9a-f]{64}$' AND ${t.optionsSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/**
 * One candidate's dossier review at one point (slice 010c), appended when its evidence changes; earlier ones stay.
 * `seq` is 1, 2, … per candidate, assigned by the trigger `dossier_reviews_seq`; at most 4 per candidate (0016).
 */
export const dossierReviews = pgTable(
  "dossier_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id").notNull(),
    seq: integer("seq").notNull(),
    review: jsonb("review").$type<unknown>().notNull(),
    /** sha256 of the review's canonical JSON. */
    reviewSha256: text("review_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "dossier_reviews_candidate_run_fk",
      columns: [t.candidateId, t.runId],
      foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId],
    }).onDelete("cascade"),
    unique("dossier_reviews_id_run_uq").on(t.id, t.runId),
    unique("dossier_reviews_candidate_seq_uq").on(t.candidateId, t.seq),
    // A replayed save finds the existing row.
    unique("dossier_reviews_candidate_sha_uq").on(t.candidateId, t.reviewSha256),
    index("dossier_reviews_run_idx").on(t.runId),
    check("dossier_reviews_ck", sql`${t.seq} > 0 AND ${t.reviewSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/**
 * One analogue transfer (slice 010c3): a 007c profile's donor card and borrowed drug traced through the donor run's
 * review, as version-tagged JSON written and read by lib/analogue-transfer.ts. `candidate_id` is the donor run's
 * known_controls row, null when the drug has none. Never updated or deleted except by the run's or candidate's
 * deletion, at most one per card (profile and rank) and 2 per run: see the triggers at the end of drizzle/0017_*.sql.
 */
export const analogueTransfers = pgTable(
  "analogue_transfers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id"),
    transfer: jsonb("transfer").$type<unknown>().notNull(),
    /** sha256 of the transfer's canonical JSON. */
    transferSha256: text("transfer_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "analogue_transfers_candidate_run_fk", columns: [t.candidateId, t.runId], foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId] }).onDelete("cascade"),
    // The target of dossier_edges' transfer_id foreign key.
    unique("analogue_transfers_id_run_uq").on(t.id, t.runId),
    // A replayed save finds the existing row; getTransfers reads by run.
    unique("analogue_transfers_run_sha_uq").on(t.runId, t.transferSha256),
    // One transfer per card per run: a decision is never changed by a second transfer.
    uniqueIndex("analogue_transfers_card_uq").on(t.runId, sql`(${t.transfer} #>> '{profile,profile_id}')`, sql`(${t.transfer} #>> '{choice,rank}')`),
    check("analogue_transfers_ck", sql`${t.transferSha256} ~ '^[0-9a-f]{64}$'`),
  ]
)

/**
 * One typed, directed edge of a review (slice 010c, D4) with exactly one pointer to a stored record of the same run:
 * the pointer column's composite foreign key. At most 2,560 rows per run (the trigger `dossier_edges_run_cap`).
 */
export const dossierEdges = pgTable(
  "dossier_edges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    reviewId: uuid("review_id").notNull(),
    /** 0-based position in the review's edge list. */
    ordinal: integer("ordinal").notNull(),
    relation: text("relation").notNull(),
    kind: text("kind").notNull(),
    fromNode: text("from_node").notNull(),
    toNode: text("to_node").notNull(),
    candidateId: uuid("candidate_id"),
    overlapRecordId: uuid("overlap_record_id"),
    trialSearchId: uuid("trial_search_id"),
    literatureTraceId: uuid("literature_trace_id"),
    evidenceId: uuid("evidence_id"),
    /** An analogue transfer's card field (0017). */
    transferId: uuid("transfer_id"),
    /** `{ path }` or `{ pmid, passage_index }`, as in the edge. */
    pointer: jsonb("pointer").$type<unknown>().notNull(),
    lineage: text("lineage").array().notNull(),
    edge: jsonb("edge").$type<unknown>().notNull(),
    /** sha256 of the edge's canonical JSON. */
    edgeSha256: text("edge_sha256").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ name: "dossier_edges_review_run_fk", columns: [t.reviewId, t.runId], foreignColumns: [dossierReviews.id, dossierReviews.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_candidate_run_fk", columns: [t.candidateId, t.runId], foreignColumns: [candidateHypotheses.id, candidateHypotheses.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_overlap_run_fk", columns: [t.overlapRecordId, t.runId], foreignColumns: [overlapRecords.id, overlapRecords.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_trial_search_run_fk", columns: [t.trialSearchId, t.runId], foreignColumns: [trialSearches.id, trialSearches.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_trace_run_fk", columns: [t.literatureTraceId, t.runId], foreignColumns: [literatureTraces.id, literatureTraces.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_evidence_run_fk", columns: [t.evidenceId, t.runId], foreignColumns: [evidenceRecords.id, evidenceRecords.runId] }).onDelete("cascade"),
    foreignKey({ name: "dossier_edges_transfer_run_fk", columns: [t.transferId, t.runId], foreignColumns: [analogueTransfers.id, analogueTransfers.runId] }).onDelete("cascade"),
    unique("dossier_edges_id_run_uq").on(t.id, t.runId),
    unique("dossier_edges_review_ordinal_uq").on(t.reviewId, t.ordinal),
    index("dossier_edges_run_idx").on(t.runId),
    check(
      "dossier_edges_ck",
      sql`(${t.relation}, ${t.kind}) IN (${EDGE_RELATION_KINDS}) AND ${t.ordinal} >= 0 AND ${t.edgeSha256} ~ '^[0-9a-f]{64}$'
        AND num_nonnulls(${t.candidateId}, ${t.overlapRecordId}, ${t.trialSearchId}, ${t.literatureTraceId}, ${t.evidenceId}, ${t.transferId}) = 1`
    ),
  ]
)

// The numbering, caps and immutability of the dossier tables are triggers: see drizzle/0016_*.sql.
