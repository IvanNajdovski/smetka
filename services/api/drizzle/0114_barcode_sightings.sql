-- Every barcode we find, with where we found it and what it seemed to
-- belong to (docs/barcodes-and-product-data.md, "Sightings"). Evidence, not
-- truth: gold_product_barcodes stays the confirmed list, filled from here
-- only by services/ingest/barcode_sightings.py's promotion rule.

-- the live database has 'chain' (Montenegro's printed codes) without a
-- migration; 'retailer' a code printed on a Macedonian shop's page, 'maker'
-- one on the maker's own site
ALTER TYPE "public"."barcode_source" ADD VALUE IF NOT EXISTS 'chain';
--> statement-breakpoint
ALTER TYPE "public"."barcode_source" ADD VALUE IF NOT EXISTS 'retailer';
--> statement-breakpoint
ALTER TYPE "public"."barcode_source" ADD VALUE IF NOT EXISTS 'maker';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "barcode_sightings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  -- as found, and zero-padded to 14 digits (one code however it was written)
  "barcode" varchar(14) NOT NULL,
  "gtin14" char(14) NOT NULL,
  "checksum_ok" boolean NOT NULL,
  -- chain_feed, retailer_page, maker_site, gs1_mk, label, regional,
  -- open_food_facts, image_read, search_index, manual
  "kind" varchar(20) NOT NULL,
  -- who printed it: a chain slug, a site ("paket"), "rs_match"...
  "source" varchar(60) NOT NULL,
  "source_url" varchar(1000),
  -- the product as that source names it, and its size as printed
  "product_text" varchar(400),
  "silver_product_id" uuid REFERENCES "silver_products"("id") ON DELETE SET NULL,
  "gold_product_id" uuid REFERENCES "gold_products"("id") ON DELETE SET NULL,
  -- lead (unproven), confirmed (in gold_product_barcodes for this product),
  -- rejected (a review said this isn't the product), conflict (sources name
  -- different products)
  "status" varchar(12) DEFAULT 'lead' NOT NULL,
  "confidence" numeric(4, 3),
  "note" varchar(400),
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "barcode_sightings_kind_check" CHECK ("kind" IN ('chain_feed','retailer_page','maker_site','gs1_mk','label','regional','open_food_facts','image_read','search_index','manual')),
  CONSTRAINT "barcode_sightings_status_check" CHECK ("status" IN ('lead','confirmed','rejected','conflict')),
  CONSTRAINT "barcode_sightings_gtin14_check" CHECK ("gtin14" ~ '^[0-9]{14}$')
);
--> statement-breakpoint
-- one row per code, source, page and listing
CREATE UNIQUE INDEX IF NOT EXISTS "barcode_sightings_key" ON "barcode_sightings" ("gtin14", "source", coalesce("source_url", ''), coalesce("silver_product_id", '00000000-0000-0000-0000-000000000000'::uuid));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "barcode_sightings_gold_product_id_idx" ON "barcode_sightings" ("gold_product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "barcode_sightings_silver_product_id_idx" ON "barcode_sightings" ("silver_product_id");
