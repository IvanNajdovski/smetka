-- "available at 23 of 40 stores": gold_chain_prices.stores is how many of
-- the chain's compared stores list the product that day; chain_day_stores is
-- how many of them published a price list that day. Both written by
-- services/ingest's chain_stats.py. Rows filled before this keep stores NULL.
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "stores" integer;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "chain_day_stores" (
	"day" date NOT NULL,
	"chain_id" uuid NOT NULL,
	"stores" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_day_stores_day_chain_id_pk" PRIMARY KEY("day","chain_id")
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "chain_day_stores" ADD CONSTRAINT "chain_day_stores_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "chain_day_stores_chain_id_idx" ON "chain_day_stores" USING btree ("chain_id");
