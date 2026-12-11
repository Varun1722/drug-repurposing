CREATE TABLE "literature_traces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"trace" jsonb NOT NULL,
	"trace_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "literature_traces_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "literature_traces_candidate_sha_uq" UNIQUE("candidate_id","trace_sha256"),
	CONSTRAINT "literature_traces_ck" CHECK ("literature_traces"."trace_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "literature_traces" ADD CONSTRAINT "literature_traces_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "literature_traces" ADD CONSTRAINT "literature_traces_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "literature_traces_run_idx" ON "literature_traces" USING btree ("run_id");--> statement-breakpoint
-- Hand-written below (drizzle-kit has no trigger syntax), as in 0013 and 0014. Literature traces per candidate <= 8
-- (LIT_TRACES_PER_CANDIDATE_MAX): the candidate row is locked FOR NO KEY UPDATE first (the foreign keys' FOR KEY
-- SHARE locks do not conflict with it), so two saves queue and the count inside the function sees rows committed
-- meanwhile. AFTER INSERT, so a replayed save that inserts nothing (ON CONFLICT DO NOTHING) never fires it.
CREATE FUNCTION "literature_traces_candidate_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "candidate_hypotheses" WHERE "id" = NEW."candidate_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "literature_traces" WHERE "candidate_id" = NEW."candidate_id";
  IF n > 8 THEN
    RAISE EXCEPTION 'literature_traces_candidate_cap: candidate % holds % literature traces, the cap is 8', NEW."candidate_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'literature_traces_candidate_cap', TABLE = 'literature_traces';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "literature_traces_candidate_cap" AFTER INSERT ON "literature_traces" FOR EACH ROW EXECUTE FUNCTION "literature_traces_candidate_cap_fn"();--> statement-breakpoint
-- Immutability (0013's dossier_immutable_fn): an UPDATE always raises; a DELETE raises unless it cascades from a run or
-- candidate deletion.
CREATE TRIGGER "literature_traces_no_update" BEFORE UPDATE ON "literature_traces" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "literature_traces_no_delete" BEFORE DELETE ON "literature_traces" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();
