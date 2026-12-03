-- where a gold product's page went after a merge: /products/<old id> answers
-- with a permanent redirect to the product its listings moved to, so links
-- and Google's index keep working. Fed by a trigger on every listing move
-- (admin merges, the gold runs, scripts alike); the last move out of a
-- product wins. A product that still exists ignores its row; the web
-- follows a chain of merges to the first one that exists.
CREATE TABLE IF NOT EXISTS "gold_product_redirects" (
  "old_gold_product_id" uuid PRIMARY KEY NOT NULL,
  "new_gold_product_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_product_redirects_new_idx" ON "gold_product_redirects" ("new_gold_product_id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION record_gold_product_redirect() RETURNS trigger AS $$
BEGIN
  INSERT INTO gold_product_redirects (old_gold_product_id, new_gold_product_id)
  VALUES (OLD.gold_product_id, NEW.gold_product_id)
  ON CONFLICT (old_gold_product_id) DO UPDATE
    SET new_gold_product_id = EXCLUDED.new_gold_product_id, updated_at = now();
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "silver_products_gold_product_redirect" ON "silver_products_gold_product";
--> statement-breakpoint
CREATE TRIGGER "silver_products_gold_product_redirect"
  AFTER UPDATE OF "gold_product_id" ON "silver_products_gold_product"
  FOR EACH ROW WHEN (OLD.gold_product_id IS DISTINCT FROM NEW.gold_product_id)
  EXECUTE FUNCTION record_gold_product_redirect();
--> statement-breakpoint
-- backfill: products already merged away, from each link's last move
-- (previous_gold_product_id, migration 0049); where one product's listings
-- went to several, the product that took the most of them
INSERT INTO gold_product_redirects (old_gold_product_id, new_gold_product_id)
SELECT DISTINCT ON (l.previous_gold_product_id) l.previous_gold_product_id, l.gold_product_id
FROM silver_products_gold_product l
WHERE l.previous_gold_product_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM gold_products g WHERE g.id = l.previous_gold_product_id)
GROUP BY l.previous_gold_product_id, l.gold_product_id
ORDER BY l.previous_gold_product_id, count(*) DESC, l.gold_product_id
ON CONFLICT (old_gold_product_id) DO NOTHING;
