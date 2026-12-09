-- 008s: every stage job now stores its request's digest. An existing row has none, and inventing one would make the
-- pair check meaningless, so the migration stops instead (stage_jobs is empty everywhere before 008b).
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "stage_jobs") THEN
    RAISE EXCEPTION 'migration 0010: stage_jobs has rows without a request_sha256; fail or delete them first, no hash is invented';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "stage_jobs" DROP CONSTRAINT "stage_jobs_reason_ck";--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD COLUMN "request_sha256" text NOT NULL;--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_request_ck" CHECK ("stage_jobs"."request_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "stage_jobs" ADD CONSTRAINT "stage_jobs_reason_ck" CHECK (("stage_jobs"."state" = 'failed') = ("stage_jobs"."reason" IS NOT NULL) AND ("stage_jobs"."reason" IS NULL OR "stage_jobs"."reason" IN ('epoch_changed', 'job_failed', 'job_forgotten', 'poll_deadline', 'service_unavailable', 'bad_response', 'invalid_request', 'internal_error', 'unauthorized', 'key_conflict', 'unsupported_version', 'limit_exceeded', 'artifact_mismatch')));