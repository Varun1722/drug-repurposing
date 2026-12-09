CREATE TABLE "candidate_hypotheses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"manifest_id" uuid NOT NULL,
	"list" text NOT NULL,
	"drug_ec_id" text NOT NULL,
	"row" jsonb NOT NULL,
	"row_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "candidate_hypotheses_manifest_list_drug_uq" UNIQUE("manifest_id","list","drug_ec_id")
);
--> statement-breakpoint
CREATE TABLE "run_manifests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"manifest" jsonb NOT NULL,
	"manifest_sha256" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "run_manifests_id_run_uq" UNIQUE("id","run_id"),
	CONSTRAINT "run_manifests_run_sha_uq" UNIQUE("run_id","manifest_sha256")
);
--> statement-breakpoint
ALTER TABLE "candidate_hypotheses" ADD CONSTRAINT "candidate_hypotheses_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "candidate_hypotheses" ADD CONSTRAINT "candidate_hypotheses_manifest_run_fk" FOREIGN KEY ("manifest_id","run_id") REFERENCES "public"."run_manifests"("id","run_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "run_manifests" ADD CONSTRAINT "run_manifests_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "candidate_hypotheses_run_idx" ON "candidate_hypotheses" USING btree ("run_id");