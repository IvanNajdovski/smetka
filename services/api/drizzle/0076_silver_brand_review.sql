-- To review > Brand doubts: why a person should check a silver row's brand
-- (a listing that sits outside its brand's usual department and whose raw
-- text never names the brand). NULL = nothing to check. Cleared when a
-- person keeps, changes or drops the brand.
ALTER TABLE "silver_products" ADD COLUMN IF NOT EXISTS "brand_review" varchar(200);
CREATE INDEX IF NOT EXISTS "silver_products_brand_review_idx" ON "silver_products" ("brand_id") WHERE "brand_review" IS NOT NULL;
