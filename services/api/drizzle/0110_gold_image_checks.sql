-- Photos left behind when a listing leaves a gold product (2026-12-19).
-- A wrong merge lets an image search find a photo of one member (KAM's
-- Royal Fish trout on Metro's trout); the split later moves the listing out
-- and the photo stays on the wrong product. Two parts:
--  1. found_for_silver_product_id: the listing an image was found for (a
--     chain-site photo, a hand search for one listing); null when the search
--     used the gold name.
--  2. gold_image_checks: a trigger on every listing that leaves a product
--     that keeps other listings (a split, unlink or move, from Python or the
--     API; not a merge, which empties the product) queues the photos that
--     may belong to the listing that left, for To review > Photo checks.

ALTER TABLE gold_product_images
  ADD COLUMN IF NOT EXISTS found_for_silver_product_id uuid REFERENCES silver_products(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_product_images_found_for_idx
  ON gold_product_images (found_for_silver_product_id) WHERE found_for_silver_product_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE gold_image_suggestions
  ADD COLUMN IF NOT EXISTS found_for_silver_product_id uuid REFERENCES silver_products(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_image_suggestions_found_for_idx
  ON gold_image_suggestions (found_for_silver_product_id) WHERE found_for_silver_product_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS gold_image_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- null once the image is gone (removed here or elsewhere); the row stays as the record
  gold_image_id uuid REFERENCES gold_product_images(id) ON DELETE SET NULL,
  image_url varchar(512) NOT NULL,
  -- the product the photo sat on when the listing left
  gold_product_id uuid NOT NULL REFERENCES gold_products(id) ON DELETE CASCADE,
  -- the listing that left; where it is now is read live
  silver_product_id uuid REFERENCES silver_products(id) ON DELETE SET NULL,
  -- found_for_listing: the photo was found for that listing;
  -- brand_left: added while it was there, and its brand differs from the product's
  reason varchar(30) NOT NULL,
  -- pending | kept | removed | moved
  status varchar(20) NOT NULL DEFAULT 'pending',
  decided_by uuid REFERENCES app_users(id),
  decided_at timestamp with time zone,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gold_image_checks_image_listing_unique UNIQUE (gold_image_id, silver_product_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_image_checks_pending_idx ON gold_image_checks (created_at) WHERE status = 'pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_image_checks_gold_product_id_idx ON gold_image_checks (gold_product_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_image_checks_silver_product_id_idx ON gold_image_checks (silver_product_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS gold_image_checks_decided_by_idx ON gold_image_checks (decided_by);
--> statement-breakpoint
-- An AFTER ROW trigger runs once its statement has finished, so a merge
-- that moves every listing in one UPDATE sees the old product empty and
-- queues nothing. Brand family = coalesce(manufacturer_id, id). A listing
-- with no brand queues nothing for brand_left (the search used the product's
-- own name); an unbranded product with a branded listing leaving does (a
-- Metro pack on loose sea bream).
CREATE OR REPLACE FUNCTION queue_image_checks_on_listing_leave() RETURNS trigger AS $$
DECLARE
  old_gold uuid := OLD.gold_product_id;
  listing uuid := OLD.silver_product_id;
  joined timestamptz := coalesce(OLD.moved_at, OLD.created_at);
  listing_family uuid;
  gold_family uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.gold_product_id IS NOT DISTINCT FROM OLD.gold_product_id THEN
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM silver_products_gold_product WHERE gold_product_id = old_gold) THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(b.manufacturer_id, b.id) INTO listing_family
    FROM silver_products s JOIN brands b ON b.id = s.brand_id WHERE s.id = listing;
  SELECT coalesce(b.manufacturer_id, b.id) INTO gold_family
    FROM gold_products g JOIN brands b ON b.id = g.brand_id WHERE g.id = old_gold;
  INSERT INTO gold_image_checks (gold_image_id, image_url, gold_product_id, silver_product_id, reason)
  SELECT i.id, i.url, old_gold, listing,
         CASE WHEN i.found_for_silver_product_id = listing THEN 'found_for_listing' ELSE 'brand_left' END
  FROM gold_product_images i
  WHERE i.gold_product_id = old_gold
    AND i.source <> 'generic'
    AND (i.found_for_silver_product_id = listing
         OR (i.found_for_silver_product_id IS NULL
             AND i.created_at >= joined
             AND listing_family IS NOT NULL
             AND listing_family IS DISTINCT FROM gold_family))
  ON CONFLICT (gold_image_id, silver_product_id) DO NOTHING;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS silver_products_gold_product_image_checks_move ON silver_products_gold_product;
--> statement-breakpoint
CREATE TRIGGER silver_products_gold_product_image_checks_move AFTER UPDATE OF gold_product_id ON silver_products_gold_product
  FOR EACH ROW EXECUTE FUNCTION queue_image_checks_on_listing_leave();
--> statement-breakpoint
DROP TRIGGER IF EXISTS silver_products_gold_product_image_checks_delete ON silver_products_gold_product;
--> statement-breakpoint
CREATE TRIGGER silver_products_gold_product_image_checks_delete AFTER DELETE ON silver_products_gold_product
  FOR EACH ROW EXECUTE FUNCTION queue_image_checks_on_listing_leave();
