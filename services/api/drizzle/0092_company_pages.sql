-- Company pages (docs/tasks/company-page.md).
--
-- 1. manufacturers.kind: manufacturer (makes the goods), brand_owner (owns the
--    brands, others produce them), distributor (imports and sells others'
--    brands) or both (makes its own and distributes others'); null for a
--    company not reviewed yet. The values 0086's enum holds are kept as they
--    are: the maker review (applied to the NAS 2026-12-04, before this
--    migration) set kind on every company, so they are reviewed values.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'manufacturers' AND column_name = 'kind' AND udt_name = 'company_kind') THEN
    ALTER TABLE "manufacturers" ALTER COLUMN "kind" DROP DEFAULT;
    ALTER TABLE "manufacturers" ALTER COLUMN "kind" DROP NOT NULL;
    ALTER TABLE "manufacturers" ALTER COLUMN "kind" TYPE varchar(20)
      USING ("kind"::text);
  END IF;
END $$;
ALTER TABLE "manufacturers" ADD COLUMN IF NOT EXISTS "kind" varchar(20);
DROP TYPE IF EXISTS "company_kind";

-- 2. Who distributes a brand, per country: MK first; a regional one (RS, HR,
--    SI, BA, ME, XK, AL, BG, GR) when no MK distributor is known. The public
--    pages use MK rows only. source_url is the evidence.
CREATE TABLE IF NOT EXISTS "brand_distributors" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "brand_id" uuid NOT NULL REFERENCES "brands"("id") ON DELETE CASCADE,
  "company_id" uuid NOT NULL REFERENCES "manufacturers"("id") ON DELETE CASCADE,
  "country" char(2) NOT NULL,
  "source_url" varchar(512),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "brand_distributors_brand_company_country_idx"
  ON "brand_distributors" ("brand_id", "company_id", "country");
CREATE INDEX IF NOT EXISTS "brand_distributors_company_id_idx" ON "brand_distributors" ("company_id");

-- 0086's single brands.distributor_id moves in as MK rows, then goes.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_name = 'brands' AND column_name = 'distributor_id') THEN
    INSERT INTO "brand_distributors" ("brand_id", "company_id", "country")
      SELECT "id", "distributor_id", 'MK' FROM "brands" WHERE "distributor_id" IS NOT NULL
      ON CONFLICT DO NOTHING;
    ALTER TABLE "brands" DROP COLUMN "distributor_id";
  END IF;
END $$;
