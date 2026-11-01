-- Price storage (docs/price-storage.md): one row per listing in
-- raw_products, one row per distinct price of a listing in prices, and one
-- row per unchanged period of that price at a store in price_stores. Stores
-- get a small number (store_no) so the link rows stay narrow. Filled from
-- price_observations by services/ingest/migrate_price_spans.py;
-- price_observations stays until every reader has moved. Hand-written like
-- 0034-0045.

ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "store_no" integer GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX IF NOT EXISTS "stores_store_no_idx" ON "stores" ("store_no");

CREATE TABLE IF NOT EXISTS "raw_products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "chain_id" uuid NOT NULL REFERENCES "chains"("id"),
  "raw_string" varchar(400) NOT NULL,
  -- latest seen; a listing's description and codes can change day to day
  "description" varchar(200),
  "barcode" varchar(20),
  "chain_sku" varchar(60),
  "silver_product_id" uuid REFERENCES "silver_products"("id"),
  "first_seen" date NOT NULL,
  "last_seen" date NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "raw_products_chain_raw_string_idx" ON "raw_products" ("chain_id", "raw_string");
CREATE INDEX IF NOT EXISTS "raw_products_silver_product_id_idx" ON "raw_products" ("silver_product_id");
CREATE INDEX IF NOT EXISTS "raw_products_raw_string_trgm_idx" ON "raw_products" USING gin ("raw_string" gin_trgm_ops);

-- every store file the parser read, even an empty one: tells "price
-- unchanged" from "not archived that day"
CREATE TABLE IF NOT EXISTS "store_days" (
  "store_no" integer NOT NULL REFERENCES "stores"("store_no"),
  "day" date NOT NULL,
  PRIMARY KEY ("store_no", "day")
);

-- each distinct price of a listing, once (shared by every store and period
-- that had exactly these values)
CREATE TABLE IF NOT EXISTS "prices" (
  "id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "raw_product_id" uuid NOT NULL REFERENCES "raw_products"("id"),
  "chain_id" uuid NOT NULL REFERENCES "chains"("id"),
  "price" numeric(10, 2) NOT NULL,
  "unit_price" numeric(10, 2),
  "regular_price" numeric(10, 2),
  "discount_pct" numeric(5, 2),
  "is_promo" boolean DEFAULT false NOT NULL,
  "promo_start" timestamp with time zone,
  "promo_end" timestamp with time zone,
  "in_stock" boolean DEFAULT true NOT NULL,
  CONSTRAINT "prices_listing_values_key" UNIQUE NULLS NOT DISTINCT
    ("raw_product_id", "price", "unit_price", "regular_price", "discount_pct", "is_promo", "promo_start", "promo_end", "in_stock")
);
CREATE INDEX IF NOT EXISTS "prices_chain_id_idx" ON "prices" ("chain_id");

-- a span: the store listed this price on every store_days day from
-- first_seen to last_seen; a day the listing was missing ends the span
CREATE TABLE IF NOT EXISTS "price_stores" (
  "price_id" integer NOT NULL REFERENCES "prices"("id"),
  "store_no" integer NOT NULL REFERENCES "stores"("store_no"),
  "first_seen" date NOT NULL,
  "last_seen" date NOT NULL,
  PRIMARY KEY ("price_id", "store_no", "first_seen"),
  CONSTRAINT "price_stores_span_order" CHECK ("first_seen" <= "last_seen")
);
CREATE INDEX IF NOT EXISTS "price_stores_store_last_seen_idx" ON "price_stores" ("store_no", "last_seen");

-- daily rows in the old shape, for readers that haven't moved yet
CREATE OR REPLACE VIEW "price_observations_v" AS
SELECT st."id" AS "store_id", r."raw_string", r."silver_product_id", r."description", r."barcode", r."chain_sku",
       p."price", p."unit_price", p."regular_price", p."discount_pct", p."is_promo",
       p."promo_start", p."promo_end", p."in_stock",
       (d."day"::timestamp AT TIME ZONE 'UTC') AS "observed_on",
       p."raw_product_id", p."id" AS "price_id", ps."store_no"
FROM "price_stores" ps
JOIN "prices" p ON p."id" = ps."price_id"
JOIN "raw_products" r ON r."id" = p."raw_product_id"
JOIN "stores" st ON st."store_no" = ps."store_no"
JOIN "store_days" d ON d."store_no" = ps."store_no" AND d."day" BETWEEN ps."first_seen" AND ps."last_seen";
