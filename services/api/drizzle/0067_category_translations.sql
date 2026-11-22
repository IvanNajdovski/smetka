-- Display names per locale for categories, like 0066's tables: categories.name
-- is mk and name_en is en; rows here add sq or override. Hand-written.
CREATE TABLE "category_translations" (
	"category_id" uuid NOT NULL,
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
	CONSTRAINT "category_translations_category_id_locale_pk" PRIMARY KEY("category_id","locale")
);
--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER category_translations_stamp_actor BEFORE INSERT OR UPDATE ON "category_translations"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
