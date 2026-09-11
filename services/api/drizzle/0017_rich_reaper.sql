ALTER TABLE "merge_candidates" DROP CONSTRAINT "merge_candidates_keeper_product_id_products_id_fk";
--> statement-breakpoint
ALTER TABLE "merge_candidates" ADD CONSTRAINT "merge_candidates_keeper_product_id_products_id_fk" FOREIGN KEY ("keeper_product_id") REFERENCES "public"."products"("id") ON DELETE set null ON UPDATE no action;