ALTER TABLE "runs" ADD COLUMN "title" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "favorite" boolean DEFAULT false NOT NULL;