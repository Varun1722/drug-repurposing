-- 008c: the estimate, its approval, the spend ledger and the stop. Adds columns and one table and rewrites no row:
-- an existing run is deep, unapproved (no estimate, so it cannot start paid work) with every counter 0; an existing
-- stage_jobs row satisfies the widened checks. The named CHECKs are in lib/db-schema.ts.
CREATE TABLE "spend_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"state" text DEFAULT 'reserved' NOT NULL,
	"basis" text,
	"estimate_microusd" integer NOT NULL,
	"estimate_tokens" integer NOT NULL,
	"actual_microusd" integer,
	"actual_tokens" integer,
	"overrun" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp with time zone,
	"settled_at" timestamp with time zone,
	CONSTRAINT "spend_reservations_run_key_uq" UNIQUE("run_id","key"),
	CONSTRAINT "spend_kind_ck" CHECK ("spend_reservations"."kind" IN ('llm', 'exa', 'dock', 'stage1')),
	CONSTRAINT "spend_state_ck" CHECK ("spend_reservations"."state" IN ('reserved', 'dispatched', 'settled', 'released')
        AND ("spend_reservations"."state" = 'settled') = coalesce("spend_reservations"."actual_microusd" IS NOT NULL AND "spend_reservations"."actual_tokens" IS NOT NULL
          AND "spend_reservations"."basis" IN ('measured', 'refused', 'estimated', 'estimate_unconfirmed'), false)
        AND ("spend_reservations"."state" = 'released') = coalesce("spend_reservations"."basis" = 'released' AND "spend_reservations"."actual_microusd" IS NULL AND "spend_reservations"."actual_tokens" IS NULL, false)
        AND ("spend_reservations"."state" IN ('reserved', 'dispatched')) = ("spend_reservations"."basis" IS NULL AND "spend_reservations"."actual_microusd" IS NULL AND "spend_reservations"."actual_tokens" IS NULL)
        AND ("spend_reservations"."state" NOT IN ('dispatched', 'settled') OR "spend_reservations"."dispatched_at" IS NOT NULL) AND ("spend_reservations"."state" <> 'reserved' OR "spend_reservations"."dispatched_at" IS NULL)
        AND ("spend_reservations"."state" IN ('settled', 'released')) = ("spend_reservations"."settled_at" IS NOT NULL)),
	CONSTRAINT "spend_actual_ck" CHECK ("spend_reservations"."overrun" OR "spend_reservations"."actual_microusd" IS NULL OR "spend_reservations"."actual_tokens" IS NULL OR ("spend_reservations"."actual_microusd" <= "spend_reservations"."estimate_microusd" AND "spend_reservations"."actual_tokens" <= "spend_reservations"."estimate_tokens")),
	CONSTRAINT "spend_nonneg_ck" CHECK ("spend_reservations"."estimate_microusd" >= 0 AND "spend_reservations"."estimate_tokens" >= 0 AND coalesce("spend_reservations"."actual_microusd", 0) >= 0 AND coalesce("spend_reservations"."actual_tokens", 0) >= 0)
);
--> statement-breakpoint
ALTER TABLE "stage_jobs" DROP CONSTRAINT "stage_jobs_state_ck";--> statement-breakpoint
ALTER TABLE "stage_jobs" DROP CONSTRAINT "stage_jobs_reason_ck";--> statement-breakpoint
ALTER TABLE "stage_jobs" DROP CONSTRAINT "stage_jobs_finished_ck";--> statement-breakpoint
ALTER TABLE "dock_jobs" ADD COLUMN "remote_cancel" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "mode" text DEFAULT 'deep' NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "estimate" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "estimate_sha256" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "approved_estimate_sha256" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "approval_basis" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "deadline_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "stop_reason" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reserved_microusd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "spent_microusd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reserved_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "in_flight" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "overrun_microusd" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "spend_reservations" ADD CONSTRAINT "spend_reservations_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_mode_ck" CHECK ("runs"."mode" IN ('fast', 'deep'));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_counters_ck" CHECK ("runs"."calls" >= 0 AND "runs"."tokens" >= 0 AND "runs"."reserved_microusd" >= 0 AND "runs"."spent_microusd" >= 0 AND "runs"."reserved_tokens" >= 0 AND "runs"."in_flight" >= 0 AND "runs"."overrun_microusd" >= 0);--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_approval_ck" CHECK (("runs"."approved_estimate_sha256" IS NULL AND "runs"."approved_at" IS NULL AND "runs"."approval_basis" IS NULL AND "runs"."deadline_at" IS NULL)
        OR ("runs"."approved_estimate_sha256" IS NOT NULL AND "runs"."approved_estimate_sha256" = "runs"."estimate_sha256"
          AND "runs"."approved_at" IS NOT NULL AND "runs"."deadline_at" IS NOT NULL AND "runs"."approval_basis" IS NOT NULL AND "runs"."approval_basis" IN ('request', 'approve_route')));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_stop_ck" CHECK (("runs"."stop_reason" IS NULL) = ("runs"."stopped_at" IS NULL) AND ("runs"."cancelled_at" IS NULL OR "runs"."stop_reason" IS NOT NULL)
        AND ("runs"."stop_reason" IS NULL OR "runs"."stop_reason" IN ('cancelled', 'budget_exhausted', 'deadline', 'overrun')));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_estimate_ck" CHECK (("runs"."estimate" IS NULL) = ("runs"."estimate_sha256" IS NULL) AND ("runs"."approved_estimate_sha256" IS NULL OR "runs"."estimate_sha256" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_ceiling_ck" CHECK ("runs"."overrun_microusd" > 0 OR "runs"."spent_microusd" + "runs"."reserved_microusd" <= CASE "runs"."mode" WHEN 'fast' THEN 2500000 ELSE 10000000 END);--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_state_ck" CHECK ("stage_jobs"."state" IN ('reserved', 'submitted', 'done', 'failed', 'cancelled', 'stopped'));--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_reason_ck" CHECK (("stage_jobs"."state" IN ('failed', 'stopped')) = ("stage_jobs"."reason" IS NOT NULL) AND ("stage_jobs"."reason" IS NULL
        OR ("stage_jobs"."state" = 'failed' AND "stage_jobs"."reason" IN ('epoch_changed', 'job_failed', 'job_forgotten', 'poll_deadline', 'service_unavailable', 'bad_response', 'invalid_request', 'internal_error', 'unauthorized', 'key_conflict', 'unsupported_version', 'limit_exceeded', 'artifact_mismatch', 'abandoned'))
        OR ("stage_jobs"."state" = 'stopped' AND "stage_jobs"."reason" IN ('deadline', 'budget_exhausted', 'approval_required'))));--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_finished_ck" CHECK (("stage_jobs"."finished_at" IS NOT NULL) = ("stage_jobs"."state" IN ('done', 'failed', 'cancelled', 'stopped')));