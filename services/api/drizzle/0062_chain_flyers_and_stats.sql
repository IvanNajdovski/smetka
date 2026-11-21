CREATE TABLE "chain_flyers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" uuid NOT NULL REFERENCES "chains"("id"),
	"title" varchar(240),
	"viewer_url" varchar(1024) NOT NULL,
	"source_url" varchar(1024),
	"pdf_url" varchar(512),
	"cover_url" varchar(512),
	"content_hash" varchar(64) NOT NULL,
	"valid_from" date,
	"valid_to" date,
	"first_seen" date NOT NULL,
	"last_seen" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_flyers_chain_id_content_hash_unique" UNIQUE("chain_id","content_hash")
);
--> statement-breakpoint
CREATE INDEX "chain_flyers_chain_id_last_seen_idx" ON "chain_flyers" USING btree ("chain_id","last_seen" DESC);--> statement-breakpoint
CREATE TABLE "chain_department_stats" (
	"day" date NOT NULL,
	"chain_id" uuid NOT NULL REFERENCES "chains"("id"),
	"department_id" uuid NOT NULL REFERENCES "categories"("id"),
	"products" integer NOT NULL,
	"promos" integer NOT NULL,
	"max_discount_pct" numeric(5, 2),
	"products_compared" integer NOT NULL,
	"price_index" numeric(5, 3),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_department_stats_day_chain_id_department_id_pk" PRIMARY KEY("day","chain_id","department_id")
);
--> statement-breakpoint
CREATE INDEX "chain_department_stats_chain_id_idx" ON "chain_department_stats" USING btree ("chain_id");--> statement-breakpoint
CREATE INDEX "chain_department_stats_department_id_idx" ON "chain_department_stats" USING btree ("department_id");
