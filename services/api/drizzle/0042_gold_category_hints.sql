-- Gold category hints (2026-10-10): services/ingest/align_gold_categories.py
-- stores the models' pick for a gold product whose members sit in different
-- subcategories when it can't settle it itself; /admin/to-review shows it.
-- Hand-written like 0034-0041.
CREATE TABLE IF NOT EXISTS "gold_category_hints" (
	"gold_product_id" uuid PRIMARY KEY NOT NULL REFERENCES "gold_products"("id") ON DELETE cascade,
	"suggested_category_id" uuid REFERENCES "categories"("id"),
	"second_category_id" uuid REFERENCES "categories"("id"),
	"reason" varchar(40) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_category_hints_suggested_category_id_idx" ON "gold_category_hints" ("suggested_category_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_category_hints_second_category_id_idx" ON "gold_category_hints" ("second_category_id");
