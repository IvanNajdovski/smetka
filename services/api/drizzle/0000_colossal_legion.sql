CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."product_alias_source" AS ENUM('auto', 'manual', 'user_correction');--> statement-breakpoint
CREATE TYPE "public"."product_unit_type" AS ENUM('weight', 'volume', 'count');--> statement-breakpoint
CREATE TYPE "public"."receipt_parse_status" AS ENUM('ok', 'total_mismatch', 'manual');--> statement-breakpoint
CREATE TYPE "public"."vat_class" AS ENUM('A', 'Б', 'В', 'Г');--> statement-breakpoint
CREATE TABLE "app_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" varchar(255) NOT NULL,
	"password_hash" varchar(255) NOT NULL,
	"home_city" varchar(120),
	"push_token" varchar(255),
	"email_verified" boolean DEFAULT false NOT NULL,
	"verification_token" varchar(255),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "app_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "chains" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" varchar(60) NOT NULL,
	"name" varchar(120) NOT NULL,
	CONSTRAINT "chains_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "fiscal_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"serial" varchar(40) NOT NULL,
	"store_id" uuid NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fiscal_devices_serial_unique" UNIQUE("serial")
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acted_on" boolean
);
--> statement-breakpoint
CREATE TABLE "price_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"raw_string" varchar(400) NOT NULL,
	"product_id" uuid,
	"price" numeric(10, 2) NOT NULL,
	"unit_price" numeric(10, 2) NOT NULL,
	"is_promo" boolean DEFAULT false NOT NULL,
	"regular_price" numeric(10, 2),
	"discount_pct" numeric(5, 2),
	"promo_start" timestamp with time zone,
	"promo_end" timestamp with time zone,
	"in_stock" boolean DEFAULT true NOT NULL,
	"observed_on" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_aliases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid NOT NULL,
	"raw_string" varchar(400) NOT NULL,
	"chain_sku" varchar(40),
	"product_id" uuid NOT NULL,
	"confidence" numeric(4, 3) NOT NULL,
	"source" "product_alias_source" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"brand" varchar(120),
	"canonical_name" varchar(240) NOT NULL,
	"size_value" numeric(12, 3) NOT NULL,
	"size_unit" varchar(16) NOT NULL,
	"unit_type" "product_unit_type" NOT NULL,
	"category" varchar(120),
	"image_url" varchar(512)
);
--> statement-breakpoint
CREATE TABLE "receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_id" uuid NOT NULL,
	"chain_sku" varchar(40),
	"raw_string" varchar(400) NOT NULL,
	"qty" numeric(10, 3) NOT NULL,
	"unit_price" numeric(10, 2) NOT NULL,
	"line_total" numeric(10, 2) NOT NULL,
	"vat_class" "vat_class" NOT NULL,
	"product_id" uuid
);
--> statement-breakpoint
CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"store_id" uuid,
	"device_serial" varchar(40) NOT NULL,
	"receipt_number" varchar(60) NOT NULL,
	"purchased_at" timestamp with time zone NOT NULL,
	"total" numeric(10, 2) NOT NULL,
	"vat_total" numeric(10, 2) NOT NULL,
	"parse_status" "receipt_parse_status" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid NOT NULL,
	"external_id" varchar(60) NOT NULL,
	"name" varchar(200) NOT NULL,
	"address" varchar(240) NOT NULL,
	"city" varchar(120) NOT NULL,
	"lat" numeric(9, 6),
	"lng" numeric(9, 6),
	"geocode_confidence" numeric(3, 2)
);
--> statement-breakpoint
CREATE TABLE "user_product_stats" (
	"user_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"purchase_count" integer DEFAULT 0 NOT NULL,
	"avg_interval_days" numeric(8, 2),
	"last_purchased_at" timestamp with time zone,
	"avg_price_paid" numeric(10, 2),
	"muted" boolean DEFAULT false NOT NULL,
	CONSTRAINT "user_product_stats_user_id_product_id_pk" PRIMARY KEY("user_id","product_id")
);
--> statement-breakpoint
ALTER TABLE "fiscal_devices" ADD CONSTRAINT "fiscal_devices_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_observations" ADD CONSTRAINT "price_observations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_observations" ADD CONSTRAINT "price_observations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_aliases" ADD CONSTRAINT "product_aliases_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_aliases" ADD CONSTRAINT "product_aliases_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_receipt_id_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_product_stats" ADD CONSTRAINT "user_product_stats_user_id_app_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_product_stats" ADD CONSTRAINT "user_product_stats_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "price_observations_store_raw_string_observed_on_idx" ON "price_observations" USING btree ("store_id","raw_string","observed_on");--> statement-breakpoint
CREATE UNIQUE INDEX "product_aliases_chain_id_raw_string_idx" ON "product_aliases" USING btree ("chain_id","raw_string");--> statement-breakpoint
CREATE UNIQUE INDEX "product_aliases_chain_id_chain_sku_idx" ON "product_aliases" USING btree ("chain_id","chain_sku");--> statement-breakpoint
CREATE UNIQUE INDEX "receipts_device_serial_receipt_number_idx" ON "receipts" USING btree ("device_serial","receipt_number");--> statement-breakpoint
CREATE UNIQUE INDEX "stores_chain_id_external_id_idx" ON "stores" USING btree ("chain_id","external_id");