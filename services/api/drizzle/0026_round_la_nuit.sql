CREATE TYPE "public"."category_review_product_table" AS ENUM('silver_products', 'catalog_products');--> statement-breakpoint
CREATE TABLE "category_review_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_table" "category_review_product_table" NOT NULL,
	"product_id" uuid NOT NULL,
	"raw_text" varchar(400) NOT NULL,
	"current_category_id" uuid NOT NULL,
	"suggested_category_id" uuid NOT NULL,
	"status" "merge_candidate_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "category_review_candidates" ADD CONSTRAINT "category_review_candidates_current_category_id_categories_id_fk" FOREIGN KEY ("current_category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_review_candidates" ADD CONSTRAINT "category_review_candidates_suggested_category_id_categories_id_fk" FOREIGN KEY ("suggested_category_id") REFERENCES "public"."categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "category_review_candidates" ADD CONSTRAINT "category_review_candidates_reviewed_by_app_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "category_review_candidates_current_category_id_idx" ON "category_review_candidates" USING btree ("current_category_id");--> statement-breakpoint
CREATE INDEX "category_review_candidates_suggested_category_id_idx" ON "category_review_candidates" USING btree ("suggested_category_id");--> statement-breakpoint
CREATE INDEX "category_review_candidates_status_idx" ON "category_review_candidates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "category_review_candidates_product_id_idx" ON "category_review_candidates" USING btree ("product_id");