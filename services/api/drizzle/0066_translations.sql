-- Display text per locale (mk, en, sq) for brands, manufacturers and chains.
-- The base columns keep what they hold (brands.canonical_name = mk,
-- canonical_name_en = en, description = en); these rows add or override a
-- locale. Hand-written. created_by/updated_by(+provider, model) are filled
-- by stamp_row_actor() from the smetka.actor_* settings.
CREATE TYPE "public"."locale" AS ENUM('mk', 'en', 'sq');
--> statement-breakpoint
CREATE TABLE "brand_translations" (
	"brand_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"name" varchar(160),
	"description" text,
	"created_by" uuid NOT NULL,
	"created_by_provider" varchar(20),
	"created_by_model" varchar(100),
	"updated_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_by_provider" varchar(20),
	"updated_by_model" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_translations_brand_id_locale_pk" PRIMARY KEY("brand_id","locale")
);
--> statement-breakpoint
ALTER TABLE "brand_translations" ADD CONSTRAINT "brand_translations_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "brand_translations" ADD CONSTRAINT "brand_translations_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "brand_translations" ADD CONSTRAINT "brand_translations_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER brand_translations_stamp_actor BEFORE INSERT OR UPDATE ON "brand_translations"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
--> statement-breakpoint
CREATE TABLE "manufacturer_translations" (
	"manufacturer_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"name" varchar(160),
	"description" text,
	"created_by" uuid NOT NULL,
	"created_by_provider" varchar(20),
	"created_by_model" varchar(100),
	"updated_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_by_provider" varchar(20),
	"updated_by_model" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "manufacturer_translations_manufacturer_id_locale_pk" PRIMARY KEY("manufacturer_id","locale")
);
--> statement-breakpoint
ALTER TABLE "manufacturer_translations" ADD CONSTRAINT "manufacturer_translations_manufacturer_id_manufacturers_id_fk" FOREIGN KEY ("manufacturer_id") REFERENCES "public"."manufacturers"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "manufacturer_translations" ADD CONSTRAINT "manufacturer_translations_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "manufacturer_translations" ADD CONSTRAINT "manufacturer_translations_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER manufacturer_translations_stamp_actor BEFORE INSERT OR UPDATE ON "manufacturer_translations"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
--> statement-breakpoint
CREATE TABLE "chain_translations" (
	"chain_id" uuid NOT NULL,
	"locale" "locale" NOT NULL,
	"name" varchar(160),
	"description" text,
	"created_by" uuid NOT NULL,
	"created_by_provider" varchar(20),
	"created_by_model" varchar(100),
	"updated_at" timestamp with time zone,
	"updated_by" uuid,
	"updated_by_provider" varchar(20),
	"updated_by_model" varchar(100),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_translations_chain_id_locale_pk" PRIMARY KEY("chain_id","locale")
);
--> statement-breakpoint
ALTER TABLE "chain_translations" ADD CONSTRAINT "chain_translations_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chain_translations" ADD CONSTRAINT "chain_translations_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "chain_translations" ADD CONSTRAINT "chain_translations_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER chain_translations_stamp_actor BEFORE INSERT OR UPDATE ON "chain_translations"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
