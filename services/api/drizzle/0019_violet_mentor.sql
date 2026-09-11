CREATE TABLE "hr_price_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain" varchar(40) NOT NULL,
	"store_label" varchar(300),
	"product_name" varchar(400) NOT NULL,
	"sku" varchar(60),
	"brand" varchar(120),
	"barcode" varchar(20),
	"category" varchar(200),
	"size_value" numeric(12, 3),
	"size_unit" varchar(16),
	"price" numeric(10, 2),
	"unit_price" numeric(10, 2),
	"promo_price" numeric(10, 2),
	"lowest_30_day_price" numeric(10, 2),
	"anchor_price" numeric(10, 2),
	"observed_on" timestamp with time zone NOT NULL,
	"source_file" varchar(400),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "hr_price_observations_identity_idx" ON "hr_price_observations" USING btree ("chain",coalesce("store_label", ''),coalesce("sku", ''),"observed_on");--> statement-breakpoint
CREATE INDEX "hr_price_observations_barcode_idx" ON "hr_price_observations" USING btree ("barcode");--> statement-breakpoint
CREATE INDEX "hr_price_observations_chain_observed_on_idx" ON "hr_price_observations" USING btree ("chain","observed_on");