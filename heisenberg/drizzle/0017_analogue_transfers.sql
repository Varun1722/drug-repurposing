CREATE TABLE "analogue_transfers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_id" uuid,
	"transfer" jsonb NOT NULL,
	"transfer_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analogue_transfers_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "analogue_transfers_run_sha_uq" UNIQUE("run_id","transfer_sha256"),
	CONSTRAINT "analogue_transfers_ck" CHECK ("analogue_transfers"."transfer_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "dossier_edges" DROP CONSTRAINT "dossier_edges_ck";--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD COLUMN "transfer_id" uuid;--> statement-breakpoint
ALTER TABLE "analogue_transfers" ADD CONSTRAINT "analogue_transfers_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analogue_transfers" ADD CONSTRAINT "analogue_transfers_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "analogue_transfers_card_uq" ON "analogue_transfers" USING btree ("run_id",("transfer" #>> '{profile,profile_id}'),("transfer" #>> '{choice,rank}'));--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_transfer_run_fk" FOREIGN KEY ("transfer_id","run_id") REFERENCES "public"."analogue_transfers"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_edges" ADD CONSTRAINT "dossier_edges_ck" CHECK (("dossier_edges"."relation", "dossier_edges"."kind") IN (('retrieved_for', 'predicted'), ('known_for', 'curated'), ('resembles', 'predicted'), ('registered_in', 'observed'), ('reported_in', 'observed'), ('same_study', 'inferred')) AND "dossier_edges"."ordinal" >= 0 AND "dossier_edges"."edge_sha256" ~ '^[0-9a-f]{64}$'
        AND num_nonnulls("dossier_edges"."candidate_id", "dossier_edges"."overlap_record_id", "dossier_edges"."trial_search_id", "dossier_edges"."literature_trace_id", "dossier_edges"."evidence_id", "dossier_edges"."transfer_id") = 1);--> statement-breakpoint
-- Hand-written below (drizzle-kit has no trigger syntax), as in 0013–0016. The cap locks the run row FOR NO KEY UPDATE
-- first, so two writers queue and each count sees rows committed meanwhile; an AFTER INSERT trigger, so a replayed save
-- that inserts nothing (ON CONFLICT DO NOTHING) never fires it.
--
-- Transfers per run <= 2 (TRANSFERS_PER_RUN_MAX in lib/analogue-transfer.ts).
CREATE FUNCTION "analogue_transfers_run_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "analogue_transfers" WHERE "run_id" = NEW."run_id";
  IF n > 2 THEN
    RAISE EXCEPTION 'analogue_transfers_run_cap: run % holds % analogue transfers, the cap is 2', NEW."run_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'analogue_transfers_run_cap', TABLE = 'analogue_transfers';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "analogue_transfers_run_cap" AFTER INSERT ON "analogue_transfers" FOR EACH ROW EXECUTE FUNCTION "analogue_transfers_run_cap_fn"();--> statement-breakpoint
-- Immutability (0013's dossier_immutable_fn): an UPDATE always raises; a DELETE raises unless it cascades from a run or
-- candidate deletion.
CREATE TRIGGER "analogue_transfers_no_update" BEFORE UPDATE ON "analogue_transfers" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "analogue_transfers_no_delete" BEFORE DELETE ON "analogue_transfers" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();
