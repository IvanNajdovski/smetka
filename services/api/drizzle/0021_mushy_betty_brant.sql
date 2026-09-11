CREATE TABLE "brand_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand_id" uuid NOT NULL,
	"raw_text" varchar(120) NOT NULL,
	"source_chain" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_aliases_raw_text_unique" UNIQUE("raw_text")
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"canonical_name" varchar(120) NOT NULL,
	"canonical_name_en" varchar(120),
	"logo_url" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brands_canonical_name_unique" UNIQUE("canonical_name")
);
--> statement-breakpoint
CREATE TABLE "catalog_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand_id" uuid,
	"category_id" uuid,
	"variant" varchar(200),
	"size_value" numeric(12, 3),
	"size_unit" varchar(16),
	"unit_type" "product_unit_type",
	"package_size" integer DEFAULT 1 NOT NULL,
	"attributes" jsonb,
	"canonical_name" varchar(400) NOT NULL,
	"canonical_name_en" varchar(400),
	"barcode" varchar(20),
	"image_url" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "catalog_products_barcode_unique" UNIQUE("barcode")
);
--> statement-breakpoint
ALTER TABLE "price_observations" ADD COLUMN "catalog_product_id" uuid;--> statement-breakpoint
ALTER TABLE "brand_aliases" ADD CONSTRAINT "brand_aliases_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalog_products" ADD CONSTRAINT "catalog_products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brand_aliases_brand_id_idx" ON "brand_aliases" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "catalog_products_brand_id_idx" ON "catalog_products" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "catalog_products_category_id_idx" ON "catalog_products" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "price_observations" ADD CONSTRAINT "price_observations_catalog_product_id_catalog_products_id_fk" FOREIGN KEY ("catalog_product_id") REFERENCES "public"."catalog_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "price_observations_catalog_product_id_idx" ON "price_observations" USING btree ("catalog_product_id");