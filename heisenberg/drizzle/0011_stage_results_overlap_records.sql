CREATE TABLE "overlap_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"record" jsonb NOT NULL,
	"record_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "overlap_records_key_uq" UNIQUE("run_id","record_sha256"),
	CONSTRAINT "overlap_records_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "overlap_records_sha_ck" CHECK ("overlap_records"."record_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "stage_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step" text NOT NULL,
	"round" integer NOT NULL,
	"stage_job_id" uuid,
	"artifact_state" text NOT NULL,
	"sources" jsonb NOT NULL,
	"save_state" text NOT NULL,
	"save_reason" text,
	"answer_status" text,
	"save_detail" jsonb,
	"manifest_id" uuid,
	"overlap_record_id" uuid,
	"n_saved" integer DEFAULT 0 NOT NULL,
	"acceptance" text DEFAULT 'unreviewed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stage_results_key_uq" UNIQUE("run_id","step","round"),
	CONSTRAINT "stage_results_state_ck" CHECK ("stage_results"."step" IN ('stage1_candidates', 'stage1_treatment_overlap') AND "stage_results"."round" > 0 AND "stage_results"."artifact_state" IN ('complete', 'partial', 'no_answer', 'unverified') AND "stage_results"."save_state" IN ('saved', 'not_saved')),
	CONSTRAINT "stage_results_reason_ck" CHECK ("stage_results"."save_reason" IS NULL OR "stage_results"."save_reason" IN ('artifact_gone', 'artifact_mismatch', 'source_pin_mismatch', 'record_refused', 'run_not_owned', 'no_answer', 'abandoned', 'service_unavailable', 'internal_error', 'bad_response', 'unauthorized', 'limit_exceeded')),
	CONSTRAINT "stage_results_artifact_ck" CHECK (CASE WHEN jsonb_typeof("stage_results"."sources") = 'array' THEN
        ("stage_results"."artifact_state" IN ('no_answer', 'unverified')) = (jsonb_array_length("stage_results"."sources") = 0)
        AND NOT jsonb_path_exists("stage_results"."sources", '$[*] ? (@.source != "matrix" && @.source != "txgnn" && @.source != "treatment_overlap")')
        AND ("stage_results"."artifact_state" IN ('no_answer', 'unverified') OR ("stage_results"."artifact_state" = 'partial') = jsonb_path_exists("stage_results"."sources", '$[*] ? (@.status != "ok" && @.reason != "matrix_only_request")'))
        ELSE false END),
	CONSTRAINT "stage_results_answer_ck" CHECK (("stage_results"."answer_status" IS NULL OR "stage_results"."answer_status" IN ('ok', 'choose', 'unresolved', 'not_covered', 'no_evidence'))
        AND ("stage_results"."artifact_state" = 'unverified') = ("stage_results"."answer_status" IS NULL)
        AND ("stage_results"."artifact_state" = 'no_answer') = ("stage_results"."answer_status" IS NOT NULL AND "stage_results"."answer_status" <> 'ok')
        AND ("stage_results"."save_reason" IS NULL OR "stage_results"."save_reason" NOT IN ('artifact_gone', 'artifact_mismatch', 'abandoned', 'service_unavailable', 'internal_error', 'bad_response', 'unauthorized', 'limit_exceeded') OR "stage_results"."artifact_state" = 'unverified')
        AND (("stage_results"."save_reason" IS NOT NULL AND "stage_results"."save_reason" NOT IN ('no_answer', 'source_pin_mismatch')) OR "stage_results"."artifact_state" <> 'unverified')
        AND ("stage_results"."save_reason" IS DISTINCT FROM 'no_answer' OR "stage_results"."artifact_state" = 'no_answer')),
	CONSTRAINT "stage_results_detail_ck" CHECK ("stage_results"."save_detail" IS NULL OR "stage_results"."save_reason" = 'source_pin_mismatch'),
	CONSTRAINT "stage_results_saved_ck" CHECK (("stage_results"."save_state" = 'saved') = ("stage_results"."save_reason" IS NULL)
        AND ("stage_results"."save_state" = 'saved') = ("stage_results"."manifest_id" IS NOT NULL OR "stage_results"."overlap_record_id" IS NOT NULL)
        AND NOT ("stage_results"."manifest_id" IS NOT NULL AND "stage_results"."overlap_record_id" IS NOT NULL)
        AND ("stage_results"."save_state" = 'not_saved' OR "stage_results"."stage_job_id" IS NOT NULL)
        AND ("stage_results"."manifest_id" IS NULL OR ("stage_results"."step" = 'stage1_candidates' AND "stage_results"."artifact_state" NOT IN ('no_answer', 'unverified')))
        AND ("stage_results"."overlap_record_id" IS NULL OR "stage_results"."step" = 'stage1_treatment_overlap')),
	CONSTRAINT "stage_results_nsaved_ck" CHECK ("stage_results"."n_saved" >= 0 AND "stage_results"."n_saved" <= 100 AND ("stage_results"."save_state" = 'saved' OR "stage_results"."n_saved" = 0)),
	CONSTRAINT "stage_results_acceptance_ck" CHECK ("stage_results"."acceptance" IN ('unreviewed', 'accepted', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "stage_jobs" DROP CONSTRAINT "stage_jobs_reason_ck";--> statement-breakpoint
ALTER TABLE "overlap_records" ADD CONSTRAINT "overlap_records_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_results" ADD CONSTRAINT "stage_results_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_results" ADD CONSTRAINT "stage_results_stage_job_id_stage_jobs_id_fk" FOREIGN KEY ("stage_job_id") REFERENCES "public"."stage_jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_results" ADD CONSTRAINT "stage_results_manifest_run_fk" FOREIGN KEY ("manifest_id","run_id") REFERENCES "public"."run_manifests"("id","run_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_results" ADD CONSTRAINT "stage_results_overlap_run_fk" FOREIGN KEY ("overlap_record_id","run_id") REFERENCES "public"."overlap_records"("id","run_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_reason_ck" CHECK (("stage_jobs"."state" = 'failed') = ("stage_jobs"."reason" IS NOT NULL) AND ("stage_jobs"."reason" IS NULL OR "stage_jobs"."reason" IN ('epoch_changed', 'job_failed', 'job_forgotten', 'poll_deadline', 'service_unavailable', 'bad_response', 'invalid_request', 'internal_error', 'unauthorized', 'key_conflict', 'unsupported_version', 'limit_exceeded', 'artifact_mismatch', 'abandoned')));
--> statement-breakpoint
-- Hand-written (drizzle-kit has no trigger syntax). The per-run cap on candidate_hypotheses, 100 rows (CANDIDATES_PER_RUN_MAX).
-- AFTER INSERT, not BEFORE: a BEFORE row trigger also fires for rows an INSERT ... ON CONFLICT DO UPDATE proposes and then
-- turns into no-op updates, so a replayed save on a full run would raise instead of returning its ids; an AFTER trigger fires
-- only for rows really inserted. The run's row is locked first so two saves for one run cannot both pass (FOR NO KEY UPDATE:
-- the foreign keys' FOR KEY SHARE locks do not conflict with it, so two savers queue instead of deadlocking), and the count
-- runs inside the trigger, where a volatile function sees rows committed meanwhile and rows this statement already inserted.
CREATE FUNCTION "candidate_hypotheses_run_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "candidate_hypotheses" WHERE "run_id" = NEW."run_id";
  IF n > 100 THEN
    RAISE EXCEPTION 'candidate_hypotheses_run_cap: run % holds % candidates, the cap is 100', NEW."run_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'candidate_hypotheses_run_cap', TABLE = 'candidate_hypotheses';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "candidate_hypotheses_run_cap" AFTER INSERT ON "candidate_hypotheses" FOR EACH ROW EXECUTE FUNCTION "candidate_hypotheses_run_cap_fn"();
