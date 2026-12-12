CREATE TABLE "dossier_edges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"review_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"relation" text NOT NULL,
	"kind" text NOT NULL,
	"from_node" text NOT NULL,
	"to_node" text NOT NULL,
	"candidate_id" uuid,
	"overlap_record_id" uuid,
	"trial_search_id" uuid,
	"literature_trace_id" uuid,
	"evidence_id" uuid,
	"pointer" jsonb NOT NULL,
	"lineage" text[] NOT NULL,
	"edge" jsonb NOT NULL,
	"edge_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_edges_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "dossier_edges_review_ordinal_uq" UNIQUE("review_id","ordinal"),
	CONSTRAINT "dossier_edges_ck" CHECK (("dossier_edges"."relation", "dossier_edges"."kind") IN (('retrieved_for', 'predicted'), ('known_for', 'curated'), ('resembles', 'predicted'), ('registered_in', 'observed'), ('reported_in', 'observed'), ('same_study', 'inferred')) AND "dossier_edges"."ordinal" >= 0 AND "dossier_edges"."edge_sha256" ~ '^[0-9a-f]{64}$'
        AND num_nonnulls("dossier_edges"."candidate_id", "dossier_edges"."overlap_record_id", "dossier_edges"."trial_search_id", "dossier_edges"."literature_trace_id", "dossier_edges"."evidence_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "dossier_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"review" jsonb NOT NULL,
	"review_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_reviews_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "dossier_reviews_candidate_seq_uq" UNIQUE("candidate_id","seq"),
	CONSTRAINT "dossier_reviews_candidate_sha_uq" UNIQUE("candidate_id","review_sha256"),
	CONSTRAINT "dossier_reviews_ck" CHECK ("dossier_reviews"."seq" > 0 AND "dossier_reviews"."review_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "dossier_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"dossier_run" jsonb NOT NULL,
	"dossier_run_sha256" text NOT NULL,
	"options_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_runs_run_uq" UNIQUE("run_id"),
	CONSTRAINT "dossier_runs_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "dossier_runs_ck" CHECK ("dossier_runs"."dossier_run_sha256" ~ '^[0-9a-f]{64}$' AND "dossier_runs"."options_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
-- Moved above the foreign keys by hand: dossier_edges_evidence_run_fk needs this unique constraint to exist first.
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_id_run_uq" UNIQUE("id","run_id");--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_review_run_fk" FOREIGN KEY ("review_id","run_id") REFERENCES "public"."dossier_reviews"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_overlap_run_fk" FOREIGN KEY ("overlap_record_id","run_id") REFERENCES "public"."overlap_records"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_trial_search_run_fk" FOREIGN KEY ("trial_search_id","run_id") REFERENCES "public"."trial_searches"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_trace_run_fk" FOREIGN KEY ("literature_trace_id","run_id") REFERENCES "public"."literature_traces"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_evidence_run_fk" FOREIGN KEY ("evidence_id","run_id") REFERENCES "public"."evidence_records"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_reviews" ADD CONSTRAINT "dossier_reviews_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_reviews" ADD CONSTRAINT "dossier_reviews_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_runs" ADD CONSTRAINT "dossier_runs_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dossier_edges_run_idx" ON "dossier_edges" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "dossier_reviews_run_idx" ON "dossier_reviews" USING btree ("run_id");--> statement-breakpoint
-- Hand-written below (drizzle-kit has no trigger syntax), as in 0013–0015. Every trigger locks its parent row FOR NO KEY
-- UPDATE first (the foreign keys' FOR KEY SHARE locks do not conflict with it), so two writers queue and each count or
-- maximum inside the function sees rows committed meanwhile. A cap is an AFTER INSERT trigger, so a replayed save that
-- inserts nothing (ON CONFLICT DO NOTHING) never fires it.
--
-- seq: 1, 2, 3 … per candidate, decided here under the candidate row's lock whatever the insert names.
CREATE FUNCTION "dossier_reviews_seq_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "candidate_hypotheses" WHERE "id" = NEW."candidate_id" FOR NO KEY UPDATE;
  SELECT coalesce(max("seq"), 0) + 1 INTO NEW."seq" FROM "dossier_reviews" WHERE "candidate_id" = NEW."candidate_id";
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_reviews_seq" BEFORE INSERT ON "dossier_reviews" FOR EACH ROW EXECUTE FUNCTION "dossier_reviews_seq_fn"();--> statement-breakpoint
-- Reviews per candidate <= 4 (REVIEWS_PER_CANDIDATE_MAX in lib/dossier-run.ts).
CREATE FUNCTION "dossier_reviews_candidate_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "candidate_hypotheses" WHERE "id" = NEW."candidate_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "dossier_reviews" WHERE "candidate_id" = NEW."candidate_id";
  IF n > 4 THEN
    RAISE EXCEPTION 'dossier_reviews_candidate_cap: candidate % holds % dossier reviews, the cap is 4', NEW."candidate_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'dossier_reviews_candidate_cap', TABLE = 'dossier_reviews';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_reviews_candidate_cap" AFTER INSERT ON "dossier_reviews" FOR EACH ROW EXECUTE FUNCTION "dossier_reviews_candidate_cap_fn"();--> statement-breakpoint
-- Edge rows per run <= 2560 (DOSSIER_EDGE_ROWS_PER_RUN_MAX: 10 dossiers x 4 reviews x 64 edges), counted with the run row locked.
CREATE FUNCTION "dossier_edges_run_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "dossier_edges" WHERE "run_id" = NEW."run_id";
  IF n > 2560 THEN
    RAISE EXCEPTION 'dossier_edges_run_cap: run % holds % dossier edges, the cap is 2560', NEW."run_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'dossier_edges_run_cap', TABLE = 'dossier_edges';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_edges_run_cap" AFTER INSERT ON "dossier_edges" FOR EACH ROW EXECUTE FUNCTION "dossier_edges_run_cap_fn"();--> statement-breakpoint
-- Immutability (0013's dossier_immutable_fn): an UPDATE always raises; a DELETE raises unless it cascades from a run or
-- candidate deletion.
CREATE TRIGGER "dossier_runs_no_update" BEFORE UPDATE ON "dossier_runs" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_runs_no_delete" BEFORE DELETE ON "dossier_runs" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_reviews_no_update" BEFORE UPDATE ON "dossier_reviews" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_reviews_no_delete" BEFORE DELETE ON "dossier_reviews" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_edges_no_update" BEFORE UPDATE ON "dossier_edges" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_edges_no_delete" BEFORE DELETE ON "dossier_edges" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();
