-- Price storage in spans (docs/price-storage.md): one row per listing in
-- raw_products, one row per parsed store file in store_days, and one row
-- per unchanged price period in prices. Filled from price_observations by
-- services/ingest/migrate_price_spans.py; price_observations stays until
-- every reader has moved. Hand-written like 0034-0045.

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
  "store_id" uuid NOT NULL REFERENCES "stores"("id"),
  "day" date NOT NULL,
  PRIMARY KEY ("store_id", "day")
);

-- a span: the listing was seen at the store with exactly these values on
-- every store_days day from first_seen to last_seen
CREATE TABLE IF NOT EXISTS "prices" (
  "id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  "raw_product_id" uuid NOT NULL REFERENCES "raw_products"("id"),
  "store_id" uuid NOT NULL REFERENCES "stores"("id"),
  "chain_id" uuid NOT NULL REFERENCES "chains"("id"),
  "price" numeric(10, 2) NOT NULL,
  "unit_price" numeric(10, 2),
  "regular_price" numeric(10, 2),
  "discount_pct" numeric(5, 2),
  "is_promo" boolean DEFAULT false NOT NULL,
  "promo_start" timestamp with time zone,
  "promo_end" timestamp with time zone,
  "in_stock" boolean DEFAULT true NOT NULL,
  "first_seen" date NOT NULL,
  "last_seen" date NOT NULL,
  CONSTRAINT "prices_span_order" CHECK ("first_seen" <= "last_seen")
);
CREATE UNIQUE INDEX IF NOT EXISTS "prices_listing_store_first_seen_idx" ON "prices" ("raw_product_id", "store_id", "first_seen");
CREATE INDEX IF NOT EXISTS "prices_store_listing_last_seen_idx" ON "prices" ("store_id", "raw_product_id", "last_seen");
CREATE INDEX IF NOT EXISTS "prices_chain_first_seen_idx" ON "prices" ("chain_id", "first_seen");

-- daily rows in the old shape, for readers that haven't moved yet
CREATE OR REPLACE VIEW "price_observations_v" AS
SELECT p."store_id", r."raw_string", r."silver_product_id", r."description", r."barcode", r."chain_sku",
       p."price", p."unit_price", p."regular_price", p."discount_pct", p."is_promo",
       p."promo_start", p."promo_end", p."in_stock",
       (d."day"::timestamp AT TIME ZONE 'UTC') AS "observed_on",
       p."raw_product_id", p."id" AS "price_id"
FROM "prices" p
JOIN "raw_products" r ON r."id" = p."raw_product_id"
JOIN "store_days" d ON d."store_id" = p."store_id" AND d."day" BETWEEN p."first_seen" AND p."last_seen";
