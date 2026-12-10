CREATE TABLE "trial_searches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"search" jsonb NOT NULL,
	"search_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trial_searches_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "trial_searches_candidate_sha_uq" UNIQUE("candidate_id","search_sha256"),
	CONSTRAINT "trial_searches_ck" CHECK ("trial_searches"."search_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "trial_searches" ADD CONSTRAINT "trial_searches_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trial_searches" ADD CONSTRAINT "trial_searches_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trial_searches_run_idx" ON "trial_searches" USING btree ("run_id");--> statement-breakpoint
-- Hand-written below (drizzle-kit has no trigger syntax), as in 0013. Trial searches per candidate <= 5
-- (TRIAL_SEARCHES_PER_CANDIDATE_MAX): the candidate row is locked FOR NO KEY UPDATE first (the foreign keys' FOR KEY
-- SHARE locks do not conflict with it), so two saves queue and the count inside the function sees rows committed
-- meanwhile. AFTER INSERT, so a replayed save that inserts nothing (ON CONFLICT DO NOTHING) never fires it.
CREATE FUNCTION "trial_searches_candidate_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "candidate_hypotheses" WHERE "id" = NEW."candidate_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "trial_searches" WHERE "candidate_id" = NEW."candidate_id";
  IF n > 5 THEN
    RAISE EXCEPTION 'trial_searches_candidate_cap: candidate % holds % trial searches, the cap is 5', NEW."candidate_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'trial_searches_candidate_cap', TABLE = 'trial_searches';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "trial_searches_candidate_cap" AFTER INSERT ON "trial_searches" FOR EACH ROW EXECUTE FUNCTION "trial_searches_candidate_cap_fn"();--> statement-breakpoint
-- Immutability (0013's dossier_immutable_fn): an UPDATE always raises; a DELETE raises unless it cascades from a run or
-- candidate deletion.
CREATE TRIGGER "trial_searches_no_update" BEFORE UPDATE ON "trial_searches" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "trial_searches_no_delete" BEFORE DELETE ON "trial_searches" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();
