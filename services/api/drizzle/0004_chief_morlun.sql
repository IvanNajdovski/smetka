ALTER TABLE "products" ALTER COLUMN "size_value" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "size_unit" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "unit_type" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ALTER COLUMN "category" SET DATA TYPE varchar(200);--> statement-breakpoint
ALTER TABLE "price_observations" ADD COLUMN "description" varchar(200);--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "package_count" integer;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "alcohol_pct" numeric(4, 2);