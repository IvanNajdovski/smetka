-- A bonus pack's free extra ("500мл + 250мл ГРАТИС"): size_value holds the
-- total (750), bonus_value the free part (250), in the row's size_unit.
-- Filled by services/ingest/bonus_values.py from the parser; null = no bonus.
ALTER TABLE "silver_products" ADD COLUMN "bonus_value" numeric(12, 3);--> statement-breakpoint
ALTER TABLE "gold_products" ADD COLUMN "bonus_value" numeric(12, 3);
