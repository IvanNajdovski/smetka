CREATE TABLE "silver_products_staging" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid NOT NULL,
	"raw_string" varchar(400) NOT NULL,
	"chain_sku" varchar(60),
	"brand_id" uuid,
	"brand_raw" varchar(120),
	"variant" varchar(200),
	"packaging" varchar(20),
	"size_value" numeric(12, 3),
	"size_unit" varchar(16),
	"unit_type" "product_unit_type",
	"package_size" integer DEFAULT 1 NOT NULL,
	"category_id" uuid,
	"category_raw" varchar(200),
	"canonical_name" varchar(400) NOT NULL,
	"canonical_name_en" varchar(400),
	"barcode" varchar(20),
	"image_url" varchar(512),
	"source_provider" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brand_aliases_staging" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand_id" uuid NOT NULL,
	"raw_text" varchar(120) NOT NULL,
	"source_chain" varchar(40),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_aliases_staging_raw_text_unique" UNIQUE("raw_text")
);
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD CONSTRAINT "silver_products_staging_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD CONSTRAINT "silver_products_staging_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD CONSTRAINT "silver_products_staging_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "brand_aliases_staging" ADD CONSTRAINT "brand_aliases_staging_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "silver_products_staging_chain_id_raw_string_idx" ON "silver_products_staging" USING btree ("chain_id","raw_string");
--> statement-breakpoint
CREATE INDEX "silver_products_staging_brand_id_idx" ON "silver_products_staging" USING btree ("brand_id");
--> statement-breakpoint
CREATE INDEX "silver_products_staging_category_id_idx" ON "silver_products_staging" USING btree ("category_id");
--> statement-breakpoint
CREATE INDEX "brand_aliases_staging_brand_id_idx" ON "brand_aliases_staging" USING btree ("brand_id");
