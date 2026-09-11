ALTER TYPE "public"."merge_candidate_source" ADD VALUE 'manual';--> statement-breakpoint
CREATE INDEX "products_canonical_name_trgm_idx" ON "products" USING gin ("canonical_name" gin_trgm_ops);