CREATE TYPE "public"."brand_match_status" AS ENUM('matched', 'unbranded', 'undetermined');--> statement-breakpoint
CREATE TYPE "public"."sale_type" AS ENUM('raw_bulk', 'prepared', 'packaged', 'undetermined');--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN "brand_status" "brand_match_status" DEFAULT 'undetermined' NOT NULL;--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN "sale_type" "sale_type" DEFAULT 'undetermined' NOT NULL;--> statement-breakpoint
CREATE INDEX "silver_products_brand_status_idx" ON "silver_products" USING btree ("brand_status");--> statement-breakpoint
CREATE INDEX "silver_products_sale_type_idx" ON "silver_products" USING btree ("sale_type");