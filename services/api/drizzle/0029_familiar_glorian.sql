ALTER TABLE "catalog_products" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP INDEX "price_observations_catalog_product_id_idx";--> statement-breakpoint
ALTER TABLE "price_observations" DROP COLUMN "catalog_product_id";--> statement-breakpoint
DROP TABLE "catalog_products" CASCADE;