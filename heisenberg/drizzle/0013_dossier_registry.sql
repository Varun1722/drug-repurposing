CREATE TABLE "dossier_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"candidate_id" uuid NOT NULL,
	"refers_to" uuid,
	"entry" jsonb NOT NULL,
	"entry_sha256" text NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_entries_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "dossier_entries_run_seq_uq" UNIQUE("run_id","seq"),
	CONSTRAINT "dossier_entries_run_target_sha_uq" UNIQUE NULLS NOT DISTINCT("run_id","refers_to","entry_sha256"),
	CONSTRAINT "dossier_entries_ck" CHECK ("dossier_entries"."kind" IN ('decision', 'outcome', 'correction') AND ("dossier_entries"."refers_to" IS NULL) = ("dossier_entries"."kind" = 'decision') AND "dossier_entries"."seq" > 0 AND "dossier_entries"."entry_sha256" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "dossier_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"schema_revision" integer NOT NULL,
	"as_of_seq" integer NOT NULL,
	"options_sha256" text NOT NULL,
	"body" text NOT NULL,
	"body_sha256" text NOT NULL,
	"body_bytes" integer NOT NULL,
	"records_as_of" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dossier_exports_run_revision_uq" UNIQUE("run_id","revision"),
	CONSTRAINT "dossier_exports_key_uq" UNIQUE NULLS NOT DISTINCT("run_id","schema_revision","as_of_seq","options_sha256","records_as_of"),
	CONSTRAINT "dossier_exports_body_ck" CHECK ("dossier_exports"."body_sha256" = encode(sha256(convert_to("dossier_exports"."body", 'UTF8')), 'hex') AND "dossier_exports"."body_bytes" = octet_length(convert_to("dossier_exports"."body", 'UTF8'))),
	CONSTRAINT "dossier_exports_ck" CHECK ("dossier_exports"."revision" > 0 AND "dossier_exports"."as_of_seq" >= 0)
);
--> statement-breakpoint
ALTER TABLE "dossier_entries" ADD CONSTRAINT "dossier_entries_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_entries" ADD CONSTRAINT "dossier_entries_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_entries" ADD CONSTRAINT "dossier_entries_refers_run_fk" FOREIGN KEY ("refers_to","run_id") REFERENCES "public"."dossier_entries"("id","run_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dossier_exports" ADD CONSTRAINT "dossier_exports_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dossier_entries_decision_uq" ON "dossier_entries" USING btree ("candidate_id") WHERE "dossier_entries"."kind" = 'decision';--> statement-breakpoint
-- Hand-written below (drizzle-kit has no trigger syntax). Every trigger locks its parent row FOR NO KEY UPDATE first, as
-- candidate_hypotheses_run_cap does (0011): the foreign keys' FOR KEY SHARE locks do not conflict with it, so two writers
-- queue instead of deadlocking, and each count or maximum runs inside the function, where a volatile function sees rows
-- committed meanwhile. A cap is an AFTER INSERT trigger, so a replay that inserts nothing (ON CONFLICT) never fires it.
--
-- Numbering: seq (dossier_entries) and revision (dossier_exports) are 1, 2, 3 … per run, decided here under the run row's
-- lock, so two concurrent appends never share a number and neither reads a stale snapshot. seq is assigned whatever the
-- insert names.
CREATE FUNCTION "dossier_entries_seq_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT coalesce(max("seq"), 0) + 1 INTO NEW."seq" FROM "dossier_entries" WHERE "run_id" = NEW."run_id";
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_entries_seq" BEFORE INSERT ON "dossier_entries" FOR EACH ROW EXECUTE FUNCTION "dossier_entries_seq_fn"();--> statement-breakpoint
-- An export's body carries its own revision number and is hashed, so the trigger cannot overwrite it: under the lock it
-- requires the next number instead, and a concurrent export that took it first makes this insert raise. A replay of an
-- existing key passes through, so ON CONFLICT DO NOTHING keeps the existing row.
CREATE FUNCTION "dossier_exports_revision_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  expected integer;
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  IF EXISTS (SELECT 1 FROM "dossier_exports" WHERE "run_id" = NEW."run_id" AND "schema_revision" = NEW."schema_revision"
      AND "as_of_seq" = NEW."as_of_seq" AND "options_sha256" = NEW."options_sha256"
      AND "records_as_of" IS NOT DISTINCT FROM NEW."records_as_of") THEN
    RETURN NEW;
  END IF;
  SELECT coalesce(max("revision"), 0) + 1 INTO expected FROM "dossier_exports" WHERE "run_id" = NEW."run_id";
  IF NEW."revision" IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'dossier_exports_revision: run % is at revision %, an insert named %', NEW."run_id", expected - 1, NEW."revision"
      USING ERRCODE = 'unique_violation', CONSTRAINT = 'dossier_exports_revision', TABLE = 'dossier_exports';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_exports_revision" BEFORE INSERT ON "dossier_exports" FOR EACH ROW EXECUTE FUNCTION "dossier_exports_revision_fn"();--> statement-breakpoint
-- Candidate dossiers (candidates with a locked prediction) per run <= the run mode's dossiersMax in lib/estimates.ts
-- (CEILINGS: fast 0, deep 10).
CREATE FUNCTION "dossier_entries_dossier_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
  cap integer;
BEGIN
  IF NEW."kind" <> 'decision' THEN
    RETURN NULL;
  END IF;
  SELECT CASE "mode" WHEN 'fast' THEN 0 WHEN 'deep' THEN 10 END INTO cap FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "dossier_entries" WHERE "run_id" = NEW."run_id" AND "kind" = 'decision';
  IF cap IS NULL OR n > cap THEN
    RAISE EXCEPTION 'dossier_entries_dossier_cap: run % holds % candidate dossiers, its mode allows %', NEW."run_id", n, cap
      USING ERRCODE = 'check_violation', CONSTRAINT = 'dossier_entries_dossier_cap', TABLE = 'dossier_entries';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_entries_dossier_cap" AFTER INSERT ON "dossier_entries" FOR EACH ROW EXECUTE FUNCTION "dossier_entries_dossier_cap_fn"();--> statement-breakpoint
-- Entries per run <= 100 (DOSSIER_ENTRIES_PER_RUN_MAX).
CREATE FUNCTION "dossier_entries_run_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "runs" WHERE "id" = NEW."run_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "dossier_entries" WHERE "run_id" = NEW."run_id";
  IF n > 100 THEN
    RAISE EXCEPTION 'dossier_entries_run_cap: run % holds % registry entries, the cap is 100', NEW."run_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'dossier_entries_run_cap', TABLE = 'dossier_entries';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_entries_run_cap" AFTER INSERT ON "dossier_entries" FOR EACH ROW EXECUTE FUNCTION "dossier_entries_run_cap_fn"();--> statement-breakpoint
-- Claims per candidate <= 20 (CLAIMS_PER_CANDIDATE_MAX); a replayed saveClaim is a no-op update and does not fire it.
CREATE FUNCTION "claim_records_candidate_cap_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  PERFORM 1 FROM "candidate_hypotheses" WHERE "id" = NEW."candidate_id" FOR NO KEY UPDATE;
  SELECT count(*) INTO n FROM "claim_records" WHERE "candidate_id" = NEW."candidate_id";
  IF n > 20 THEN
    RAISE EXCEPTION 'claim_records_candidate_cap: candidate % holds % claims, the cap is 20', NEW."candidate_id", n
      USING ERRCODE = 'check_violation', CONSTRAINT = 'claim_records_candidate_cap', TABLE = 'claim_records';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "claim_records_candidate_cap" AFTER INSERT ON "claim_records" FOR EACH ROW EXECUTE FUNCTION "claim_records_candidate_cap_fn"();--> statement-breakpoint
-- Immutability: an entry or export never changes. An UPDATE always raises (so ON CONFLICT DO UPDATE cannot be used on
-- these tables: replays use DO NOTHING and read the existing row). A DELETE raises unless it cascades from a run or
-- candidate deletion (a trigger depth above 1), so run and account deletion still remove everything.
CREATE FUNCTION "dossier_immutable_fn"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'immutable_row: % on % is refused, rows are append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation', TABLE = TG_TABLE_NAME;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "dossier_entries_no_update" BEFORE UPDATE ON "dossier_entries" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_entries_no_delete" BEFORE DELETE ON "dossier_entries" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_exports_no_update" BEFORE UPDATE ON "dossier_exports" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();--> statement-breakpoint
CREATE TRIGGER "dossier_exports_no_delete" BEFORE DELETE ON "dossier_exports" FOR EACH ROW EXECUTE FUNCTION "dossier_immutable_fn"();
