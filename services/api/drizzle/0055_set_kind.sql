-- A set listing: 'gift' (one product plus free extras or an accessory) or
-- 'bundle' (several paid products at one price); null = one product.
-- Filled by services/ingest/set_values.py from sets.set_kind(); a set never
-- merges with the plain product, and a bundle's size is only one of its parts.
ALTER TABLE "silver_products" ADD COLUMN "set_kind" varchar(16);--> statement-breakpoint
ALTER TABLE "gold_products" ADD COLUMN "set_kind" varchar(16);
