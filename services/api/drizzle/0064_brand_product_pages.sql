-- a manufacturer's public description for the brand page; LLM-written from
-- the maker's own site, like brands.description (filled by a later run)
ALTER TABLE "manufacturers" ADD COLUMN "description" text;
-- kosher, like halal_certified: set only from a certificate, never inferred
ALTER TABLE "gold_product_dietary" ADD COLUMN "kosher_certified" boolean;
