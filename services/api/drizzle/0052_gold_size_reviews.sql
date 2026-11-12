-- Gold products whose name states a different size than their size columns
-- (or still carries pack notation like "24/1"), flagged by
-- services/ingest/flag_gold_sizes.py for the /admin/to-review Sizes tab.
-- `options` holds the readings to pick from:
-- [{value, unit, packageSize, source: stored|name|parser}], value in
-- g/ml/count per piece. A settled row keeps resolved_at/resolved_by and is
-- skipped by the flagger until the gold size or name differs from what it
-- saw (seen_size, seen_name).
CREATE TABLE IF NOT EXISTS "gold_size_reviews" (
  "gold_product_id" uuid PRIMARY KEY NOT NULL REFERENCES "gold_products"("id") ON DELETE CASCADE,
  "reason" varchar(40) NOT NULL,
  "options" jsonb NOT NULL,
  "seen_size" varchar(60) NOT NULL,
  "seen_name" varchar(400) NOT NULL,
  "resolved_at" timestamp with time zone,
  "resolved_by" uuid REFERENCES "app_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_size_reviews_resolved_by_idx" ON "gold_size_reviews" ("resolved_by");
