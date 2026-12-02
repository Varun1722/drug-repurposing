ALTER TABLE "docking_results" ADD COLUMN "pose_score" real;--> statement-breakpoint
ALTER TABLE "docking_results" ADD COLUMN "cnn_affinity" real;--> statement-breakpoint
ALTER TABLE "docking_results" ADD COLUMN "vina_affinity" real;--> statement-breakpoint
-- Rows saved before this migration keep their numbers under the real names. The CNN affinity was never
-- saved, so it stays null (unknown), not 0. The old columns are left alone: a web build from before this
-- migration still reads them, and a later migration drops them.
UPDATE "docking_results" SET "pose_score" = "confidence", "vina_affinity" = "affinity";
