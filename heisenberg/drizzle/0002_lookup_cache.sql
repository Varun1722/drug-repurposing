CREATE TABLE "lookup_cache" (
	"source" text NOT NULL,
	"key" text NOT NULL,
	"value" jsonb,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "lookup_cache_source_key_pk" PRIMARY KEY("source","key")
);
