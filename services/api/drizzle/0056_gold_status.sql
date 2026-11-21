-- New gold products wait as 'pending' until release_gold.py finds every
-- property set, at least one image, and members that agree with the gold
-- product and with their raw text. Existing gold stays live.
ALTER TABLE "gold_products" ADD COLUMN "status" varchar(16) DEFAULT 'pending' NOT NULL;--> statement-breakpoint
UPDATE "gold_products" SET "status" = 'released';--> statement-breakpoint
ALTER TABLE "gold_products" ADD COLUMN "release_blockers" text[];--> statement-breakpoint
ALTER TABLE "gold_products" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "gold_products_status_idx" ON "gold_products" ("status") WHERE "status" <> 'released';
