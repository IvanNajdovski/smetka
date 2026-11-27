-- "Report a problem" on the public product and brand pages: what a visitor
-- ticked and wrote, for the admin's Reports page. No user, IP or other
-- personal data is stored. The product/brand id goes null when it is merged
-- away or deleted; target_name keeps what it was called.
DO $$ BEGIN
  CREATE TYPE "report_target" AS ENUM ('product', 'brand');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "report_status" AS ENUM ('open', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS "site_reports" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "target" "report_target" NOT NULL,
  "gold_product_id" uuid REFERENCES "gold_products"("id") ON DELETE SET NULL,
  "brand_id" uuid REFERENCES "brands"("id") ON DELETE SET NULL,
  "target_name" varchar(400) NOT NULL,
  "reasons" text[] NOT NULL,
  "message" varchar(1000),
  "chain_id" uuid REFERENCES "chains"("id") ON DELETE SET NULL,
  "locale" varchar(5) NOT NULL DEFAULT 'mk',
  "status" "report_status" NOT NULL DEFAULT 'open',
  "resolved_at" timestamp with time zone,
  "resolved_by" uuid REFERENCES "app_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "site_reports_gold_product_id_idx" ON "site_reports" ("gold_product_id");
CREATE INDEX IF NOT EXISTS "site_reports_brand_id_idx" ON "site_reports" ("brand_id");
CREATE INDEX IF NOT EXISTS "site_reports_chain_id_idx" ON "site_reports" ("chain_id");
CREATE INDEX IF NOT EXISTS "site_reports_resolved_by_idx" ON "site_reports" ("resolved_by");
CREATE INDEX IF NOT EXISTS "site_reports_target_status_created_idx" ON "site_reports" ("target", "status", "created_at" DESC);
