-- No hotlinked images: every image column holds a copy on our own R2
-- (https://img.smetka.mk/..., not its review/ area, which holds files waiting
-- for a person) or a local /uploads/ path (the API serves it; R2 copy pending).
-- A script that tries to save another site's URL fails here instead of
-- putting that site's file on smetka.mk. See services/ingest/image_store.py.
-- Raw source data (silver_products.image_url, product_data.image_url) is not
-- shown on the site and is left alone.
-- Every value on the NAS passed this on 2026-12-04 (checked before writing).
-- Changing the image domain means changing these checks too.

CREATE OR REPLACE FUNCTION smetka_own_image_url(url text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT url IS NULL
      OR url LIKE '/uploads/%'
      OR (url LIKE 'https://img.smetka.mk/%' AND url NOT LIKE 'https://img.smetka.mk/review/%')
$$;

ALTER TABLE "gold_products" DROP CONSTRAINT IF EXISTS "gold_products_image_url_own";
ALTER TABLE "gold_products" ADD CONSTRAINT "gold_products_image_url_own" CHECK (smetka_own_image_url("image_url"));
ALTER TABLE "gold_product_images" DROP CONSTRAINT IF EXISTS "gold_product_images_url_own";
ALTER TABLE "gold_product_images" ADD CONSTRAINT "gold_product_images_url_own" CHECK (smetka_own_image_url("url"));
ALTER TABLE "brands" DROP CONSTRAINT IF EXISTS "brands_logo_url_own";
ALTER TABLE "brands" ADD CONSTRAINT "brands_logo_url_own" CHECK (smetka_own_image_url("logo_url"));
ALTER TABLE "brands" DROP CONSTRAINT IF EXISTS "brands_image_url_own";
ALTER TABLE "brands" ADD CONSTRAINT "brands_image_url_own" CHECK (smetka_own_image_url("image_url"));
ALTER TABLE "manufacturers" DROP CONSTRAINT IF EXISTS "manufacturers_logo_url_own";
ALTER TABLE "manufacturers" ADD CONSTRAINT "manufacturers_logo_url_own" CHECK (smetka_own_image_url("logo_url"));
ALTER TABLE "chains" DROP CONSTRAINT IF EXISTS "chains_logo_url_own";
ALTER TABLE "chains" ADD CONSTRAINT "chains_logo_url_own" CHECK (smetka_own_image_url("logo_url"));
ALTER TABLE "chains" DROP CONSTRAINT IF EXISTS "chains_image_url_own";
ALTER TABLE "chains" ADD CONSTRAINT "chains_image_url_own" CHECK (smetka_own_image_url("image_url"));
