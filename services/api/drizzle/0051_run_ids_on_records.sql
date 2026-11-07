-- The run that made each record (the admin Runs page lists a run's records
-- by these ids). services/ingest's db.connect() puts the run ids in
-- session settings (smetka.ingest_run_id, smetka.silver_run_id,
-- smetka.gold_run_id; empty when the script runs for no run, and only ids
-- that exist); triggers copy them onto new rows, the way stamp_row_actor()
-- fills created_by. raw_products gets its id in price_store.py's insert
-- (a listing keeps the run that first saw it). Rows from before this
-- migration have none: the page falls back to the run's time window.
ALTER TABLE "silver_runs" ADD COLUMN IF NOT EXISTS "source" varchar(16) DEFAULT 'ingest' NOT NULL;
--> statement-breakpoint
ALTER TABLE "gold_runs" ADD COLUMN IF NOT EXISTS "source" varchar(16) DEFAULT 'scheduler' NOT NULL;
--> statement-breakpoint
ALTER TABLE "raw_products" ADD COLUMN IF NOT EXISTS "ingest_run_id" uuid REFERENCES "ingest_runs"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "raw_products_ingest_run_id_idx" ON "raw_products" ("ingest_run_id");
--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN IF NOT EXISTS "silver_run_id" uuid REFERENCES "silver_runs"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "silver_products_silver_run_id_idx" ON "silver_products" ("silver_run_id");
--> statement-breakpoint
ALTER TABLE "gold_products" ADD COLUMN IF NOT EXISTS "gold_run_id" uuid REFERENCES "gold_runs"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_products_gold_run_id_idx" ON "gold_products" ("gold_run_id");
--> statement-breakpoint
ALTER TABLE "silver_products_gold_product" ADD COLUMN IF NOT EXISTS "gold_run_id" uuid REFERENCES "gold_runs"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "silver_products_gold_product" ADD COLUMN IF NOT EXISTS "moved_by_gold_run_id" uuid REFERENCES "gold_runs"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "silver_products_gold_product_gold_run_id_idx" ON "silver_products_gold_product" ("gold_run_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "silver_products_gold_product_moved_by_gold_run_id_idx" ON "silver_products_gold_product" ("moved_by_gold_run_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION stamp_silver_run() RETURNS trigger AS $$
BEGIN
  NEW.silver_run_id := coalesce(NEW.silver_run_id, nullif(current_setting('smetka.silver_run_id', true), '')::uuid);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION stamp_gold_run() RETURNS trigger AS $$
BEGIN
  NEW.gold_run_id := coalesce(NEW.gold_run_id, nullif(current_setting('smetka.gold_run_id', true), '')::uuid);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "silver_products_stamp_run" ON "silver_products";
--> statement-breakpoint
CREATE TRIGGER "silver_products_stamp_run" BEFORE INSERT ON "silver_products"
  FOR EACH ROW EXECUTE FUNCTION stamp_silver_run();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "gold_products_stamp_run" ON "gold_products";
--> statement-breakpoint
CREATE TRIGGER "gold_products_stamp_run" BEFORE INSERT ON "gold_products"
  FOR EACH ROW EXECUTE FUNCTION stamp_gold_run();
--> statement-breakpoint
DROP TRIGGER IF EXISTS "silver_products_gold_product_stamp_run" ON "silver_products_gold_product";
--> statement-breakpoint
CREATE TRIGGER "silver_products_gold_product_stamp_run" BEFORE INSERT ON "silver_products_gold_product"
  FOR EACH ROW EXECUTE FUNCTION stamp_gold_run();
--> statement-breakpoint
-- a move now also records the gold run that made it (0049 added the move stamp)
CREATE OR REPLACE FUNCTION stamp_gold_link_move() RETURNS trigger AS $$
BEGIN
  NEW.previous_gold_product_id := OLD.gold_product_id;
  NEW.moved_at := clock_timestamp();
  NEW.moved_by_gold_run_id := nullif(current_setting('smetka.gold_run_id', true), '')::uuid;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
