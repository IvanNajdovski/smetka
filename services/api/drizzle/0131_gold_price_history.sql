-- Each chain's median price per gold product over time, one row per run of
-- days at the same price: "lowest in 3 months" / "highest in 6 months" and the
-- 30-day price check. Written nightly by services/ingest's price_history.py.
-- Run this, then `uv run price_history.py --all` (the first fill, resumable),
-- before the code: the price checks read this table. Safe to run twice.
CREATE TABLE IF NOT EXISTS "gold_price_history" (
	"gold_product_id" uuid NOT NULL,
	"chain_id" uuid NOT NULL,
	"price" double precision NOT NULL,
	"first_day" date NOT NULL,
	"last_day" date NOT NULL,
	CONSTRAINT "gold_price_history_pk" PRIMARY KEY("gold_product_id","chain_id","first_day")
);
--> statement-breakpoint
-- how far a product's history was rebuilt from the store prices, and when: a
-- listing that joins or leaves the product after filled_at rebuilds it
CREATE TABLE IF NOT EXISTS "gold_price_history_fills" (
	"gold_product_id" uuid PRIMARY KEY NOT NULL,
	"filled_through" date NOT NULL,
	"filled_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "gold_price_history" ADD CONSTRAINT "gold_price_history_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "gold_price_history" ADD CONSTRAINT "gold_price_history_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "gold_price_history_fills" ADD CONSTRAINT "gold_price_history_fills_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_price_history_chain_id_idx" ON "gold_price_history" USING btree ("chain_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_price_history_last_day_idx" ON "gold_price_history" USING btree ("last_day");
