-- Receipts name their chain by the seller's tax number ("ДАН.БРОЈ" /
-- "ДДВ БРОЈ"), so a receipt from a till we haven't seen still finds its
-- chain. chain_tax_numbers maps each 13-digit number (without "MK") to a
-- chain; a chain can print two (KAM: company number and VAT number).
-- receipts.chain_id keeps the chain even when the store can't be found
-- (Zegin's branches are listed by name, without addresses).
-- Hand-written like 0034-0046.

CREATE TABLE IF NOT EXISTS "chain_tax_numbers" (
  "tax_number" varchar(13) PRIMARY KEY NOT NULL,
  "chain_id" uuid NOT NULL REFERENCES "chains"("id"),
  -- where the number was read, for checking it later
  "source" varchar(200),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "chain_tax_numbers_chain_id_idx" ON "chain_tax_numbers" ("chain_id");

-- read from real receipts (services/api receipt-parser.spec.ts)
INSERT INTO "chain_tax_numbers" ("tax_number", "chain_id", "source")
SELECT v.tax_number, c.id, v.source
FROM (VALUES
  ('4029992100497', 'spar', 'Spar receipt SPAR M.75, 2026-10-24'),
  ('4030999361839', 'kam', 'KAM receipt #0255, ДАН.БРОЈ, 2026-11-02'),
  ('4430005100312', 'kam', 'KAM receipts #0255/#0293, ДДВ БРОЈ'),
  ('4030996253296', 'vero', 'Vero receipt, ДДВ БРОЈ, 2026-10-21'),
  ('4080012526359', 'dm_mk', 'dm receipt #0286, 2026-11-02'),
  ('4030008017957', 'zegin', 'Moja Apteka (Zegin) receipt #0038, 2026-11-02')
) AS v(tax_number, slug, source)
JOIN "chains" c ON c.slug = v.slug
ON CONFLICT ("tax_number") DO NOTHING;

ALTER TABLE "receipts" ADD COLUMN IF NOT EXISTS "chain_id" uuid REFERENCES "chains"("id");
CREATE INDEX IF NOT EXISTS "receipts_chain_id_idx" ON "receipts" ("chain_id");
UPDATE "receipts" r SET "chain_id" = s."chain_id" FROM "stores" s WHERE s."id" = r."store_id" AND r."chain_id" IS NULL;
