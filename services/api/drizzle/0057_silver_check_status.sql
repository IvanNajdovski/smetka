-- A silver row linked to gold is checked against its raw text and its gold
-- product by services/ingest/release_gold.py: 'pending' until checked,
-- then 'checked' or 'flagged' (reasons in check_blockers). A gold product
-- is released only when every member is checked. Rows linked to gold
-- before 2026-11-12 are 'legacy' (live, never checked by this pass).
ALTER TABLE "silver_products" ADD COLUMN "check_status" varchar(16) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN "check_blockers" text[];--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
UPDATE "silver_products" s SET "check_status" = 'legacy'
  WHERE EXISTS (SELECT 1 FROM "silver_products_gold_product" l WHERE l."silver_product_id" = s."id");--> statement-breakpoint
CREATE INDEX "silver_products_check_status_idx" ON "silver_products" ("check_status") WHERE "check_status" IN ('pending', 'flagged');
--> statement-breakpoint
-- a row that joins a gold product (sync, merge, split relink) is checked again
CREATE OR REPLACE FUNCTION silver_check_on_link() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.gold_product_id IS DISTINCT FROM OLD.gold_product_id THEN
    UPDATE silver_products SET check_status = 'pending', check_blockers = NULL, checked_at = NULL
      WHERE id = NEW.silver_product_id;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER silver_check_on_link AFTER INSERT OR UPDATE OF gold_product_id ON silver_products_gold_product
  FOR EACH ROW EXECUTE FUNCTION silver_check_on_link();
