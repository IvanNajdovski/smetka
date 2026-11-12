-- Several images per gold product. gold_products.image_url stays as the
-- primary (the position-0 row here), kept in sync by the API and by
-- services/ingest/gold_images.py.
CREATE TABLE IF NOT EXISTS "gold_product_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gold_product_id" uuid NOT NULL REFERENCES "gold_products"("id") ON DELETE cascade,
	"url" varchar(512) NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"source" varchar(30) NOT NULL,
	"source_url" varchar(1024),
	"created_by" uuid REFERENCES "app_users"("id"),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gold_product_images_gold_product_id_url_unique" UNIQUE ("gold_product_id", "url")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_product_images_gold_product_id_idx" ON "gold_product_images" ("gold_product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_product_images_created_by_idx" ON "gold_product_images" ("created_by");
--> statement-breakpoint
INSERT INTO "gold_product_images" ("gold_product_id", "url", "position", "source")
SELECT "id", "image_url", 0, 'legacy' FROM "gold_products" WHERE "image_url" IS NOT NULL
ON CONFLICT DO NOTHING;
