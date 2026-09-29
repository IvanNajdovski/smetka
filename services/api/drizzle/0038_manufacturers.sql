-- Manufacturers (2026-09-27, user decision): the company behind a brand,
-- kept separate from brands (see schema.ts). Hand-written like 0034-0037.
CREATE TABLE "manufacturers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(160) NOT NULL,
	"name_en" varchar(160),
	"country" varchar(60),
	"website_url" varchar(512),
	"logo_url" varchar(512),
	"gs1_prefix" varchar(12),
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manufacturers_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "brands" ADD COLUMN "manufacturer_id" uuid;
--> statement-breakpoint
ALTER TABLE "brands" ADD CONSTRAINT "brands_manufacturer_id_manufacturers_id_fk" FOREIGN KEY ("manufacturer_id") REFERENCES "public"."manufacturers"("id") ON DELETE set null ON UPDATE no action;
