-- Tax numbers read on receipts whose chain was found by its printed name, for
-- the owner to check; and the two numbers added by hand on 2026-12-26 (no-op
-- where they already are). Safe to run twice and before the code.
CREATE TABLE IF NOT EXISTS "chain_tax_number_candidates" (
	"tax_number" varchar(13) NOT NULL,
	"chain_id" uuid NOT NULL REFERENCES "chains"("id"),
	"header" varchar(200),
	"times_seen" integer DEFAULT 1 NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	PRIMARY KEY ("tax_number", "chain_id")
);
INSERT INTO "chain_tax_numbers" ("tax_number", "chain_id", "source")
SELECT v.number, c.id, v.source
FROM (VALUES
	('4030007627972', 'atanasovski', 'sskc.mk discount page'),
	('4030000401200', 'eurofarm', 'e-eurofarmapteka.mk')
) AS v(number, slug, source)
JOIN "chains" c ON c.slug = v.slug
ON CONFLICT ("tax_number") DO NOTHING;
