-- Each chain's price for each gold product on a day, precomputed by
-- services/ingest's chain_stats.py in the same transaction as that day's
-- chain_department_stats. The site's product, deal and chain pages read it
-- instead of recomputing medians over price_stores (9M+ rows) per request.
-- One row per chain, gold product and second-class flag: the median price
-- over the chain's stores, and the median regular price of its live
-- promotions. Only listings the app prices (silver legacy/checked) at stores
-- in the comparison, price > 0.2; gold status, image, category and the
-- chain's enabled flag are checked when read. chain_stats.py keeps a week.
CREATE TABLE IF NOT EXISTS "gold_chain_prices" (
  "day" date NOT NULL,
  "chain_id" uuid NOT NULL REFERENCES "chains"("id"),
  "gold_product_id" uuid NOT NULL REFERENCES "gold_products"("id") ON DELETE CASCADE,
  "second_class" boolean NOT NULL,
  "price" double precision NOT NULL,
  "regular" double precision,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("day", "chain_id", "gold_product_id", "second_class")
);
CREATE INDEX IF NOT EXISTS "gold_chain_prices_day_gold_product_id_idx" ON "gold_chain_prices" ("day", "gold_product_id");
CREATE INDEX IF NOT EXISTS "gold_chain_prices_gold_product_id_idx" ON "gold_chain_prices" ("gold_product_id");
