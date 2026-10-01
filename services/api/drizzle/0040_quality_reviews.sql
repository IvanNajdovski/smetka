-- Quality review verdicts (2026-09-30): an admin's spot-check of one gold
-- or silver product from /admin/review. Hand-written like 0034-0039.
CREATE TABLE IF NOT EXISTS "quality_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"layer" varchar(10) NOT NULL,
	"product_id" uuid NOT NULL,
	"verdict" varchar(16) NOT NULL,
	"note" varchar(400),
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "quality_reviews" ADD CONSTRAINT "quality_reviews_reviewed_by_app_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "quality_reviews_layer_product_id_idx" ON "quality_reviews" USING btree ("layer","product_id");
