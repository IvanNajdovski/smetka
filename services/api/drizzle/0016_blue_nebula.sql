DROP INDEX "products_canonical_name_trgm_idx";--> statement-breakpoint
CREATE INDEX "products_canonical_name_trgm_idx" ON "products" USING gist ("canonical_name" gist_trgm_ops);