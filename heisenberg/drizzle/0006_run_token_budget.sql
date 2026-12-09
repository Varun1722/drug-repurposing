ALTER TABLE "runs" ADD COLUMN "tokens" integer DEFAULT 0 NOT NULL;-- Per-run LLM token budget (MAX_TOKENS_PER_RUN, lib/llm.ts). Existing runs start at 0: their earlier tokens were never counted.
