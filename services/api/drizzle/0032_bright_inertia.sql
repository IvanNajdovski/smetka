CREATE TABLE "gold_products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand_id" uuid,
	"category_id" uuid,
	"variant" varchar(200),
	"size_value" numeric(12, 3),
	"size_unit" varchar(16),
	"unit_type" "product_unit_type",
	"package_size" integer DEFAULT 1 NOT NULL,
	"sale_type" "sale_type" DEFAULT 'undetermined' NOT NULL,
	"canonical_name" varchar(400) NOT NULL,
	"canonical_name_en" varchar(400),
	"barcode" varchar(20),
	"image_url" varchar(512),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gold_products_barcode_unique" UNIQUE("barcode")
);
--> statement-breakpoint
CREATE TABLE "silver_products_gold_product" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gold_product_id" uuid NOT NULL,
	"silver_product_id" uuid NOT NULL,
	"confidence" numeric(4, 3) NOT NULL,
	"source" "product_alias_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "gold_products" ADD CONSTRAINT "gold_products_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_products" ADD CONSTRAINT "gold_products_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_products_gold_product" ADD CONSTRAINT "silver_products_gold_product_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "silver_products_gold_product" ADD CONSTRAINT "silver_products_gold_product_silver_product_id_silver_products_id_fk" FOREIGN KEY ("silver_product_id") REFERENCES "public"."silver_products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gold_products_brand_id_idx" ON "gold_products" USING btree ("brand_id");--> statement-breakpoint
CREATE INDEX "gold_products_category_id_idx" ON "gold_products" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "silver_products_gold_product_silver_product_id_idx" ON "silver_products_gold_product" USING btree ("silver_product_id");--> statement-breakpoint
CREATE INDEX "silver_products_gold_product_gold_product_id_idx" ON "silver_products_gold_product" USING btree ("gold_product_id");