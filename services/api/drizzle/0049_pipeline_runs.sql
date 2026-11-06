-- Pipeline runs for the admin panel's Runs page: Ingest, Silver and Gold.
-- A run's silver rows and gold links aren't copied: they are the rows
-- created (or, for links, moved) between its started_at and finished_at. services/api's
-- IngestSchedulerService opens and closes ingest and gold runs (start,
-- finish, exit code) and passes the run id to the script as SMETKA_RUN_ID;
-- services/ingest/run_log.py records what the script did. new_listings.py
-- writes its own silver run, also on a manual run.
CREATE TABLE IF NOT EXISTS "ingest_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- poll_daily | run_daily | run_rs_daily
  "job" varchar(32) NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  -- running | ok | failed | interrupted
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  "exit_code" integer,
  -- chains archived and parsed in this run (a poll with nothing due has none)
  "ingested_count" integer DEFAULT 0 NOT NULL,
  "log_file" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ingest_runs_started_at_idx" ON "ingest_runs" ("started_at" DESC);
--> statement-breakpoint
-- one row per chain an ingest run looked at: the probe, then the archive
-- and parse stages, each pending | running | ok | failed | skipped
CREATE TABLE IF NOT EXISTS "ingest_run_chains" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "ingest_run_id" uuid NOT NULL REFERENCES "ingest_runs"("id") ON DELETE CASCADE,
  "chain" varchar(32) NOT NULL,
  -- poll only: due | deadline | not_out | already | probe_failed
  "probe" varchar(16),
  -- the chain's own update stamp, when it prints one
  "as_of" text,
  "archive_status" varchar(16) DEFAULT 'pending' NOT NULL,
  "archive_started_at" timestamp with time zone,
  "archive_finished_at" timestamp with time zone,
  "archive_files" integer,
  "archive_new_files" integer,
  "parse_status" varchar(16) DEFAULT 'pending' NOT NULL,
  "parse_started_at" timestamp with time zone,
  "parse_finished_at" timestamp with time zone,
  "parse_rows" integer,
  "parse_stores" integer,
  "new_prices" integer,
  -- listings first seen that day
  "new_listings" integer,
  "error" text,
  CONSTRAINT "ingest_run_chains_run_chain_key" UNIQUE ("ingest_run_id", "chain")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "silver_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "ingest_run_id" uuid REFERENCES "ingest_runs"("id") ON DELETE SET NULL,
  "day" date NOT NULL,
  "until_day" date,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  -- running | ok | quota | failed | interrupted
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  -- listings without silver when the run started
  "listings_found" integer DEFAULT 0 NOT NULL,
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
  -- running | ok | failed | interrupted
  "status" varchar(16) DEFAULT 'running' NOT NULL,
  "exit_code" integer,
  -- [{step, startedAt}] in the order run_gold_daily.sh reached them
  "steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "sync_aborted" boolean,
  -- counted when the run ends
  "gold_created" integer,
  "silver_linked" integer,
  "silver_moved" integer,
  -- {"2": n, "3": n, ...}: gold products by number of chains
  "multi_chain" jsonb,
  "quality_report" text,
  "snapshot_file" text,
  "log_file" text
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_runs_started_at_idx" ON "gold_runs" ("started_at" DESC);
--> statement-breakpoint
-- merges and splits re-point a link in place; stamp when and from where, so
-- a gold run can list what it moved. No FK on the previous id: a merge
-- deletes the gold product it merged away.
ALTER TABLE "silver_products_gold_product" ADD COLUMN IF NOT EXISTS "moved_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "silver_products_gold_product" ADD COLUMN IF NOT EXISTS "previous_gold_product_id" uuid;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION stamp_gold_link_move() RETURNS trigger AS $$
BEGIN
  NEW.previous_gold_product_id := OLD.gold_product_id;
  NEW.moved_at := clock_timestamp();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "silver_products_gold_product_moved" ON "silver_products_gold_product";
--> statement-breakpoint
CREATE TRIGGER "silver_products_gold_product_moved"
  BEFORE UPDATE OF "gold_product_id" ON "silver_products_gold_product"
  FOR EACH ROW WHEN (OLD.gold_product_id IS DISTINCT FROM NEW.gold_product_id)
  EXECUTE FUNCTION stamp_gold_link_move();
