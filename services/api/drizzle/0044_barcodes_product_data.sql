-- Barcodes for gold products and stored product data (nutrition, NOVA,
-- allergens, image) per barcode, for exact cross-chain matching and the
-- basket quality score. Plan: docs/barcodes-and-product-data.md.
-- gold_product_barcodes: several barcodes per product, one product per
-- barcode; gold_products.barcode stays the primary one.
-- product_data: one row per (barcode, source), joined by barcode (no FK to
-- gold). Hand-written like 0034-0043 (drizzle-kit can't answer its rename
-- prompt without a TTY).
DO $$ BEGIN
  CREATE TYPE "public"."barcode_source" AS ENUM('rs_match', 'hr_match', 'gs1_mk', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "public"."product_data_source" AS ENUM('open_food_facts', 'gs1_katalog_mk', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "gold_product_barcodes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "gold_product_id" uuid NOT NULL REFERENCES "gold_products"("id"),
  "barcode" varchar(20) NOT NULL,
  "source" "barcode_source" NOT NULL,
  "matched_from" varchar(400),
  "confidence" numeric(4, 3),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "gold_product_barcodes_barcode_unique" UNIQUE("barcode")
);
CREATE INDEX IF NOT EXISTS "gold_product_barcodes_gold_product_id_idx" ON "gold_product_barcodes" USING btree ("gold_product_id");

CREATE TABLE IF NOT EXISTS "product_data" (
  "barcode" varchar(20) NOT NULL,
  "source" "product_data_source" NOT NULL,
  "fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
  "source_last_modified" timestamp with time zone,
  "product_name" varchar(400),
  "brands" varchar(400),
  "quantity" varchar(100),
  "energy_kcal" numeric(8, 2),
  "fat" numeric(7, 3),
  "saturated_fat" numeric(7, 3),
  "carbohydrates" numeric(7, 3),
  "sugars" numeric(7, 3),
  "fiber" numeric(7, 3),
  "proteins" numeric(7, 3),
  "salt" numeric(7, 3),
  "nova_group" smallint,
  "nutriscore_grade" varchar(1),
  "allergens" text[],
  "ingredients_text" text,
  "image_url" varchar(512),
  "raw" jsonb,
  CONSTRAINT "product_data_barcode_source_pk" PRIMARY KEY("barcode", "source")
);
