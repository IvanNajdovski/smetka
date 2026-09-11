ALTER TABLE "merge_candidate_members" DROP CONSTRAINT "merge_candidate_members_product_id_products_id_fk";
--> statement-breakpoint
ALTER TABLE "merge_candidate_members" ADD CONSTRAINT "merge_candidate_members_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;