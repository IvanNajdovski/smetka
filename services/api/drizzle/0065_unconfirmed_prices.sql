-- a chain's price the comparisons don't trust (chain_stats.py, daily): far
-- under the other chains, not a promotion, and listed at far fewer of its
-- stores than in the last 30 days. Shown with a note, never "cheapest".
CREATE TABLE "unconfirmed_prices" (
	"day" date NOT NULL,
	"chain_id" uuid NOT NULL,
	"gold_product_id" uuid NOT NULL,
	"price" numeric(10, 2) NOT NULL,
	"market_price" numeric(10, 2) NOT NULL,
	"stores" integer NOT NULL,
	"stores_30d" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unconfirmed_prices_day_chain_id_gold_product_id_pk" PRIMARY KEY("day","chain_id","gold_product_id")
);
ALTER TABLE "unconfirmed_prices" ADD CONSTRAINT "unconfirmed_prices_chain_id_chains_id_fk" FOREIGN KEY ("chain_id") REFERENCES "public"."chains"("id") ON DELETE no action ON UPDATE no action;
ALTER TABLE "unconfirmed_prices" ADD CONSTRAINT "unconfirmed_prices_gold_product_id_gold_products_id_fk" FOREIGN KEY ("gold_product_id") REFERENCES "public"."gold_products"("id") ON DELETE cascade ON UPDATE no action;
CREATE INDEX "unconfirmed_prices_chain_id_idx" ON "unconfirmed_prices" USING btree ("chain_id");
CREATE INDEX "unconfirmed_prices_gold_product_id_idx" ON "unconfirmed_prices" USING btree ("gold_product_id");
