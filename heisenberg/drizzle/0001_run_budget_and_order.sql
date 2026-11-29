DROP INDEX "chat_messages_run_created_idx";--> statement-breakpoint
DROP INDEX "runs_owner_created_idx";--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "seq" integer NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "chat_messages_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "calls" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "seq" integer NOT NULL GENERATED ALWAYS AS IDENTITY (sequence name "runs_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1);--> statement-breakpoint
CREATE INDEX "chat_messages_run_seq_idx" ON "chat_messages" USING btree ("run_id","seq");--> statement-breakpoint
CREATE INDEX "runs_owner_seq_idx" ON "runs" USING btree ("owner_id","seq" DESC NULLS LAST);