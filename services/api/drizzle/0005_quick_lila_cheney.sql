CREATE TABLE "rs_price_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trader" varchar(120) NOT NULL,
	"trader_format" varchar(200),
	"category" varchar(200),
	"category_name" varchar(200),
	"product_name" varchar(400) NOT NULL,
	"brand" varchar(120),
	"barcode" varchar(20),
	"unit" varchar(20),
	"regular_price" numeric(10, 2),
	"unit_price" numeric(10, 2),
	"promo_price" numeric(10, 2),
	"promo_start" timestamp with time zone,
	"promo_end" timestamp with time zone,
	"vat_rate" numeric(5, 2),
	"price_list_date" timestamp with time zone,
	"observed_on" timestamp with time zone NOT NULL,
	"source_file" varchar(400),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rs_price_observations_identity_idx" ON "rs_price_observations" USING btree ("trader","barcode","product_name","observed_on");--> statement-breakpoint
CREATE INDEX "rs_price_observations_barcode_idx" ON "rs_price_observations" USING btree ("barcode");--> statement-breakpoint
CREATE INDEX "rs_price_observations_trader_observed_on_idx" ON "rs_price_observations" USING btree ("trader","observed_on");