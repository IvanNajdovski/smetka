CREATE TYPE "public"."merge_candidate_source" AS ENUM('exact_duplicate', 'fuzzy_suggestion', 'llm_uncertain');--> statement-breakpoint
CREATE TYPE "public"."merge_candidate_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."app_user_role" AS ENUM('user', 'admin');--> statement-breakpoint
CREATE TABLE "merge_candidate_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"merge_candidate_id" uuid NOT NULL,
	"product_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE TABLE "merge_candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "merge_candidate_source" NOT NULL,
	"reasoning" varchar(2000),
	"score" numeric(5, 2),
	"status" "merge_candidate_status" DEFAULT 'pending' NOT NULL,
	"keeper_product_id" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app_users" ADD COLUMN "role" "app_user_role" DEFAULT 'user' NOT NULL;--> statement-breakpoint
ALTER TABLE "merge_candidate_members" ADD CONSTRAINT "merge_candidate_members_merge_candidate_id_merge_candidates_id_fk" FOREIGN KEY ("merge_candidate_id") REFERENCES "public"."merge_candidates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_candidate_members" ADD CONSTRAINT "merge_candidate_members_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_candidates" ADD CONSTRAINT "merge_candidates_keeper_product_id_products_id_fk" FOREIGN KEY ("keeper_product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "merge_candidates" ADD CONSTRAINT "merge_candidates_reviewed_by_app_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "merge_candidate_members_candidate_id_product_id_idx" ON "merge_candidate_members" USING btree ("merge_candidate_id","product_id");--> statement-breakpoint
CREATE INDEX "merge_candidate_members_product_id_idx" ON "merge_candidate_members" USING btree ("product_id");--> statement-breakpoint
CREATE INDEX "merge_candidates_status_idx" ON "merge_candidates" USING btree ("status");--> statement-breakpoint
CREATE INDEX "merge_candidates_keeper_product_id_idx" ON "merge_candidates" USING btree ("keeper_product_id");--> statement-breakpoint
CREATE INDEX "merge_candidates_reviewed_by_idx" ON "merge_candidates" USING btree ("reviewed_by");