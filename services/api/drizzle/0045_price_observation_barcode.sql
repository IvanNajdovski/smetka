-- The listing's barcode and the chain's own product code, as the chain's
-- price list prints them on that day. Only chains that publish them fill
-- these (Montenegro: barkod/sifra); NULL elsewhere. The silver build copies
-- them onto silver_products.barcode/chain_sku. Adding nullable columns
-- without a default doesn't rewrite the table. Hand-written like 0034-0044.
ALTER TABLE "price_observations" ADD COLUMN IF NOT EXISTS "barcode" varchar(20);
ALTER TABLE "price_observations" ADD COLUMN IF NOT EXISTS "chain_sku" varchar(60);
