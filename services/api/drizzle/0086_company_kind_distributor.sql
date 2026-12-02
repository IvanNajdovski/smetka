-- A company in `manufacturers` can be a maker, a distributor (imports and
-- sells others' goods, often under its own brand: Adrijus's "Zogi"), or both.
-- brands.manufacturer_id stays "the company behind the brand" (for a
-- distributor's own brand, that distributor); brands.distributor_id names the
-- distributor separately when the real maker is known and set as manufacturer.
DO $$ BEGIN
  CREATE TYPE "company_kind" AS ENUM ('manufacturer', 'distributor', 'both');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE "manufacturers" ADD COLUMN IF NOT EXISTS "kind" "company_kind" DEFAULT 'manufacturer' NOT NULL;
ALTER TABLE "brands" ADD COLUMN IF NOT EXISTS "distributor_id" uuid REFERENCES "manufacturers"("id") ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS "brands_distributor_id_idx" ON "brands" ("distributor_id");
