CREATE TABLE "gold_image_suggestions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"gold_product_id" uuid NOT NULL,
	"file_name" varchar(255) NOT NULL,
	"source_url" varchar(1024) NOT NULL,
	"note" varchar(255),
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "gold_image_suggestions_gold_product_id_source_url_unique" UNIQUE("gold_product_id","source_url")
);
--> statement-breakpoint
ALTER TABLE "gold_image_suggestions" ADD CONSTRAINT "gold_image_suggestions_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gold_image_suggestions" ADD CONSTRAINT "gold_image_suggestions_decided_by_app_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gold_image_suggestions_gold_product_id_idx" ON "gold_image_suggestions" USING btree ("gold_product_id");--> statement-breakpoint
CREATE INDEX "gold_image_suggestions_status_idx" ON "gold_image_suggestions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "gold_image_suggestions_decided_by_idx" ON "gold_image_suggestions" USING btree ("decided_by");
