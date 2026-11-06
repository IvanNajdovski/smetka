-- One table per kind of pipeline run, read by the admin panel's Runs page.
-- services/api's IngestSchedulerService opens and closes ingest and gold
-- rows (start, finish, exit code) and passes the row id to the script as
-- SMETKA_RUN_ID; the scripts add what they did. new_listings.py writes its
-- own silver row, also on a manual run, linked to the ingest run if any.
CREATE TABLE IF NOT EXISTS "ingest_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- poll_daily | run_daily | run_rs_daily
  "job" varchar(32) NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  -- running | ok | failed
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  "exit_code" integer,
  -- [{chain, outcome, as_of, new_listings, error}], outcome one of
  -- ingested | archive_failed | not_out | already | probe_failed
  "chains" jsonb DEFAULT '[]'::jsonb NOT NULL,
  -- chains actually archived and parsed (a poll with nothing due has none)
  "ingested_count" integer DEFAULT 0 NOT NULL,
  "log_file" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ingest_runs_started_at_idx" ON "ingest_runs" ("started_at" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "silver_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "ingest_run_id" uuid REFERENCES "ingest_runs"("id") ON DELETE SET NULL,
  "day" date NOT NULL,
  "until_day" date,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  -- running | ok | quota | failed
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  -- listings without silver when the run started, per chain {slug: n}
  "listings_found" integer DEFAULT 0 NOT NULL,
  "per_chain" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "silver_created" integer DEFAULT 0 NOT NULL,
  "prices_linked" integer DEFAULT 0 NOT NULL,
  "still_without" integer DEFAULT 0 NOT NULL,
  -- chains a daily LLM quota 429 left for a later run
  "chains_left" text[] DEFAULT '{}' NOT NULL,
  "errors" text[] DEFAULT '{}' NOT NULL,
  "report_file" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "silver_runs_started_at_idx" ON "silver_runs" ("started_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "silver_runs_ingest_run_id_idx" ON "silver_runs" ("ingest_run_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gold_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  -- running | ok | failed
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  "exit_code" integer,
  -- [{step, started_at}] in the order run_gold_daily.sh reached them
  "steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "sync_aborted" boolean,
  -- counted from the database when the run ends
  "gold_created" integer,
  "silver_linked" integer,
  -- {"2": n, "3": n, ...}: gold products by number of chains
  "multi_chain" jsonb,
  "quality_report" text,
  "snapshot_file" text,
  "log_file" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_runs_started_at_idx" ON "gold_runs" ("started_at" DESC);
