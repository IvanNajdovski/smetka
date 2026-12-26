-- Chains' web shops: where to order and on what terms (online_shops), and
-- what the shop charges today (online_prices), kept apart from store prices.
-- Apply before the code that reads them; safe to run twice.
CREATE TABLE IF NOT EXISTS "online_shops" (
  "chain_id" uuid PRIMARY KEY REFERENCES "chains"("id"),
  "url" varchar(512) NOT NULL,
  "free_delivery_from" integer,
  "delivery_fee" integer,
  "min_order" integer,
  "delivery_days_min" smallint,
  "delivery_days_max" smallint,
  "terms_url" varchar(512),
  "terms_checked_on" date,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS "online_prices" (
  "chain_id" uuid NOT NULL REFERENCES "online_shops"("chain_id") ON DELETE CASCADE,
  "shop_product_id" varchar(255) NOT NULL,
  "raw_string" varchar(400) NOT NULL,
  "name" varchar(400) NOT NULL,
  "url" varchar(1024) NOT NULL,
  "price" double precision NOT NULL,
  "regular" double precision,
  "seen_on" date NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("chain_id", "shop_product_id")
);
CREATE INDEX IF NOT EXISTS "online_prices_chain_id_raw_string_idx" ON "online_prices" ("chain_id", "raw_string");
-- terms read on amaro.mk's delivery page, 2026-12-26
INSERT INTO "online_shops" ("chain_id", "url", "free_delivery_from", "delivery_fee", "delivery_days_min", "delivery_days_max", "terms_url", "terms_checked_on")
SELECT id, 'https://amaro.mk/shop/', 1500, 160, 1, 3, 'https://amaro.mk/politika-na-dostava-i-vrakane-na-proizvodite/', '2026-12-26'
FROM "chains" WHERE slug = 'amaro' ON CONFLICT ("chain_id") DO NOTHING;
-- viola.com.mk/Company/ShoppingPolicy: 140 den up to 1,400 den, free above, 2026-12-26
INSERT INTO "online_shops" ("chain_id", "url", "free_delivery_from", "delivery_fee", "terms_url", "terms_checked_on")
SELECT id, 'https://www.viola.com.mk/Products', 1400, 140, 'https://www.viola.com.mk/Company/ShoppingPolicy', '2026-12-26'
FROM "chains" WHERE slug = 'viola' ON CONFLICT ("chain_id") DO NOTHING;
-- the banner on every zegin.com.mk page, 2026-12-26 (the fee below 1,800 den wasn't found)
INSERT INTO "online_shops" ("chain_id", "url", "free_delivery_from", "terms_url", "terms_checked_on")
SELECT id, 'https://zegin.com.mk/mk/products', 1800, 'https://zegin.com.mk/mk/politika-za-dostava-na-proizvodi', '2026-12-26'
FROM "chains" WHERE slug = 'zegin' ON CONFLICT ("chain_id") DO NOTHING;
-- e-eurofarmapteka.mk/cart.php, 2026-12-26 (the fee below 2,000 den isn't printed)
INSERT INTO "online_shops" ("chain_id", "url", "free_delivery_from", "delivery_days_min", "delivery_days_max", "terms_url", "terms_checked_on")
SELECT id, 'https://e-eurofarmapteka.mk/products.php', 2000, 1, 3, 'https://e-eurofarmapteka.mk/terms.php', '2026-12-26'
FROM "chains" WHERE slug = 'eurofarm' ON CONFLICT ("chain_id") DO NOTHING;
-- ramstoredodoma.com.mk/shipping-returns, 2026-12-26: from 500 den; 150 den up to 1,500, 100 den up to 3,000 (the higher one kept), free above
INSERT INTO "online_shops" ("chain_id", "url", "free_delivery_from", "delivery_fee", "min_order", "terms_url", "terms_checked_on")
SELECT id, 'https://ramstoredodoma.com.mk/', 3000, 150, 500, 'https://ramstoredodoma.com.mk/shipping-returns', '2026-12-26'
FROM "chains" WHERE slug = 'ramstore' ON CONFLICT ("chain_id") DO NOTHING;
