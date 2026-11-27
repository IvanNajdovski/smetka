-- Serbian ('rs') as a data locale, and gold product names per locale. The
-- first rows are cosmetics-market.com's own Serbian-Latin listing names for
-- products matched by barcode (source 'cosmetics_market'), kept as found.
ALTER TYPE "public"."locale" ADD VALUE IF NOT EXISTS 'rs';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "gold_product_translations" (
	"gold_product_id" uuid NOT NULL REFERENCES "gold_products"("id") ON DELETE CASCADE,
	"locale" "locale" NOT NULL,
	"name" varchar(300),
	"description" text,
	"source" varchar(40),
	"source_url" varchar(1024),
	"created_by" uuid NOT NULL REFERENCES "app_users"("id"),
	"created_by_provider" varchar(20),
	"created_by_model" varchar(100),
	"updated_at" timestamp with time zone,
	"updated_by" uuid REFERENCES "app_users"("id"),
	"updated_by_provider" varchar(20),
	"updated_by_model" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gold_product_translations_gold_product_id_locale_pk" PRIMARY KEY ("gold_product_id", "locale")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_product_translations_created_by_idx" ON "gold_product_translations" ("created_by");
CREATE INDEX IF NOT EXISTS "gold_product_translations_updated_by_idx" ON "gold_product_translations" ("updated_by");
--> statement-breakpoint
CREATE TRIGGER gold_product_translations_stamp_actor BEFORE INSERT OR UPDATE ON "gold_product_translations"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
