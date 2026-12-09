-- First: the target of claim_records_candidate_run_fk below (drizzle-kit emits it last, which Postgres refuses).
ALTER TABLE "candidate_hypotheses" ADD CONSTRAINT "candidate_hypotheses_id_run_uq" UNIQUE("id","run_id");--> statement-breakpoint
CREATE TABLE "claim_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL,
	"claim" jsonb NOT NULL,
	"claim_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "claim_records_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "claim_records_candidate_sha_uq" UNIQUE("candidate_id","claim_sha256")
);
--> statement-breakpoint
CREATE TABLE "evidence_artifacts" (
	"sha256" text PRIMARY KEY NOT NULL,
	"bytes" integer NOT NULL,
	"media_type" text NOT NULL,
	"content" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_artifacts_content_ck" CHECK ("evidence_artifacts"."sha256" = encode(sha256("evidence_artifacts"."content"), 'hex') AND "evidence_artifacts"."bytes" = octet_length("evidence_artifacts"."content"))
);
--> statement-breakpoint
CREATE TABLE "evidence_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"claim_id" uuid NOT NULL,
	"ordinal" integer NOT NULL,
	"artifact_sha256" text NOT NULL,
	"record" jsonb NOT NULL,
	"record_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_records_claim_ordinal_uq" UNIQUE("claim_id","ordinal")
);
--> statement-breakpoint
ALTER TABLE "claim_records" ADD CONSTRAINT "claim_records_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_records" ADD CONSTRAINT "claim_records_candidate_run_fk" FOREIGN KEY ("candidate_id","run_id") REFERENCES "public"."candidate_hypotheses"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_artifact_sha256_evidence_artifacts_sha256_fk" FOREIGN KEY ("artifact_sha256") REFERENCES "public"."evidence_artifacts"("sha256") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_records" ADD CONSTRAINT "evidence_records_claim_run_fk" FOREIGN KEY ("claim_id","run_id") REFERENCES "public"."claim_records"("id","run_id") ON DELETE cascade ON UPDATE no action;
