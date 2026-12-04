-- Gold audit findings: possible wrong matches and duplicate products, found
-- each night by services/ingest/audit_gold_findings.py (run_gold_daily.sh) and
-- worked through by a person. The script only reads the catalogue and writes
-- here; it never merges or splits anything.
--
-- One row per (kind, fingerprint). The fingerprint is a hash of the listings
-- the check saw (both products' for a pair), so:
--   * the same problem found again updates its row (last_seen_day, score);
--   * a product a person marked 'correct' stays closed until its listings
--     change (a new listing = a new fingerprint = looked at again);
--   * a split, move or merge changes the listings, and the next night closes
--     the old row as 'fixed';
--   * an open row whose condition no longer holds on unchanged listings
--     (a price came back in line) closes as 'gone', and reopens if it returns.
-- gold product ids are set null when a merge deletes the product; the row
-- then closes as 'fixed' and keeps its evidence for the error-rate history.

CREATE TABLE IF NOT EXISTS "gold_audit_findings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" varchar(40) NOT NULL,
  "gold_product_id" uuid REFERENCES "gold_products"("id") ON DELETE SET NULL,
  "other_gold_product_id" uuid REFERENCES "gold_products"("id") ON DELETE SET NULL,
  "fingerprint" varchar(32) NOT NULL,
  "evidence" jsonb NOT NULL,
  "score" double precision NOT NULL,
  "status" varchar(20) DEFAULT 'open' NOT NULL,
  "first_seen_day" date NOT NULL,
  "last_seen_day" date NOT NULL,
  "resolved_at" timestamp with time zone,
  "resolved_by" uuid REFERENCES "app_users"("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "gold_audit_findings_status" CHECK ("status" IN ('open', 'correct', 'fixed', 'gone'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "gold_audit_findings_kind_fingerprint_idx" ON "gold_audit_findings" ("kind", "fingerprint");
CREATE INDEX IF NOT EXISTS "gold_audit_findings_open_idx" ON "gold_audit_findings" ("score" DESC) WHERE "status" = 'open';
CREATE INDEX IF NOT EXISTS "gold_audit_findings_gold_idx" ON "gold_audit_findings" ("gold_product_id");
CREATE INDEX IF NOT EXISTS "gold_audit_findings_other_gold_idx" ON "gold_audit_findings" ("other_gold_product_id");
CREATE INDEX IF NOT EXISTS "gold_audit_findings_resolved_by_idx" ON "gold_audit_findings" ("resolved_by");
