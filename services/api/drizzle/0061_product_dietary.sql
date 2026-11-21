CREATE TABLE "product_label_data" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"barcode" varchar(14) NOT NULL,
	"source" varchar(30) NOT NULL,
	"source_url" varchar(1024),
	"found" boolean NOT NULL,
	"ingredients_text" text,
	"ingredients_lang" varchar(8),
	"allergens_text" text,
	"nutrition" jsonb,
	"fields" jsonb,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_label_data_barcode_source_unique" UNIQUE("barcode","source")
);
--> statement-breakpoint
CREATE INDEX "product_label_data_barcode_idx" ON "product_label_data" USING btree ("barcode");--> statement-breakpoint
CREATE TABLE "gold_product_dietary" (
	"gold_product_id" uuid PRIMARY KEY NOT NULL,
	"contains_meat" boolean,
	"contains_pork" boolean,
	"contains_fish" boolean,
	"contains_dairy" boolean,
	"contains_egg" boolean,
	"contains_oil" boolean,
	"contains_alcohol" boolean,
	"halal_certified" boolean,
	"is_vegan" boolean,
	"is_vegetarian" boolean,
	"allergens" text[],
	"allergens_complete" boolean DEFAULT false NOT NULL,
	"allergen_traces" text[],
	"additives" text[],
	"nova_group" smallint,
	"nutri_score" varchar(1),
	"sources" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"label_data_id" uuid,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gold_product_dietary_nova_group_check" CHECK ("gold_product_dietary"."nova_group" between 1 and 4),
	CONSTRAINT "gold_product_dietary_nutri_score_check" CHECK ("gold_product_dietary"."nutri_score" in ('A','B','C','D','E'))
);
--> statement-breakpoint
ALTER TABLE "gold_product_dietary" ADD CONSTRAINT "gold_product_dietary_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_product_dietary" ADD CONSTRAINT "gold_product_dietary_label_data_id_product_label_data_id_fk" FOREIGN KEY ("label_data_id") REFERENCES "public"."product_label_data"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_product_dietary" ADD CONSTRAINT "gold_product_dietary_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gold_product_dietary_label_data_id_idx" ON "gold_product_dietary" USING btree ("label_data_id");--> statement-breakpoint
CREATE INDEX "gold_product_dietary_updated_by_idx" ON "gold_product_dietary" USING btree ("updated_by");
