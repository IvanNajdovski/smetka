-- Stores kept in the archive but left out of store-level comparisons
-- (rankings, highlights, "cheapest store near you"). Vero's three Џамбо
-- stores sell toys, decorations and household goods, not groceries; their
-- prices are still archived and parsed (user decision 2026-11-03).
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "excluded_from_comparison" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "stores" SET "excluded_from_comparison" = true
WHERE "chain_id" = (SELECT "id" FROM "chains" WHERE "slug" = 'vero') AND "name" LIKE 'ЏАМБО %';
