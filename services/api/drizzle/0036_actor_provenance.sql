-- Actor provenance on the silver tables (2026-09-24): who created / last
-- changed a row (created_by/updated_by -> app_users) and with which LLM
-- provider (created_by_provider/updated_by_provider). Hand-written and
-- applied statement-by-statement with psql (autocommit): the new enum value
-- must be committed before the system-user INSERT can use it, which a
-- single-transaction migration runner can't do.

ALTER TYPE "app_user_role" ADD VALUE IF NOT EXISTS 'system';
--> statement-breakpoint
-- Seeded system users with FIXED ids (same in every environment — see
-- SYSTEM_USER_IDS in @smetka/shared-types). The password hash is not a valid
-- bcrypt hash and auth.service.ts rejects role 'system' outright, so these
-- can never sign in.
INSERT INTO "app_users" ("id", "email", "password_hash", "role", "email_verified") VALUES
  ('00000000-0000-0000-0000-00000000c1a0', 'claude-code@system.smetka', '!system-account-no-login', 'system', true),
  ('00000000-0000-0000-0000-000000005c4e', 'ingest-scheduler@system.smetka', '!system-account-no-login', 'system', true)
ON CONFLICT ("id") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "silver_products" RENAME COLUMN "source_provider" TO "created_by_provider";
--> statement-breakpoint
ALTER TABLE "silver_products"
  ADD COLUMN "created_by" uuid,
  ADD COLUMN "updated_at" timestamp with time zone,
  ADD COLUMN "updated_by" uuid,
  ADD COLUMN "updated_by_provider" varchar(20);
--> statement-breakpoint
-- every existing row was created by services/ingest scripts run by Claude Code
UPDATE "silver_products" SET "created_by" = '00000000-0000-0000-0000-00000000c1a0' WHERE "created_by" IS NULL;
--> statement-breakpoint
ALTER TABLE "silver_products" ALTER COLUMN "created_by" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "silver_products" ADD CONSTRAINT "silver_products_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silver_products" ADD CONSTRAINT "silver_products_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "silver_products_created_by_idx" ON "silver_products" USING btree ("created_by");
--> statement-breakpoint
CREATE INDEX "silver_products_updated_by_idx" ON "silver_products" USING btree ("updated_by");
--> statement-breakpoint
ALTER TABLE "silver_products_staging" RENAME COLUMN "source_provider" TO "created_by_provider";
--> statement-breakpoint
ALTER TABLE "silver_products_staging"
  ADD COLUMN "created_by" uuid,
  ADD COLUMN "updated_at" timestamp with time zone,
  ADD COLUMN "updated_by" uuid,
  ADD COLUMN "updated_by_provider" varchar(20);
--> statement-breakpoint
UPDATE "silver_products_staging" SET "created_by" = '00000000-0000-0000-0000-00000000c1a0' WHERE "created_by" IS NULL;
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ALTER COLUMN "created_by" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD CONSTRAINT "silver_products_staging_created_by_app_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "silver_products_staging" ADD CONSTRAINT "silver_products_staging_updated_by_app_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "silver_products_staging_created_by_idx" ON "silver_products_staging" USING btree ("created_by");
--> statement-breakpoint
CREATE INDEX "silver_products_staging_updated_by_idx" ON "silver_products_staging" USING btree ("updated_by");
--> statement-breakpoint
-- Fills provenance from the connection's session settings when the writer
-- didn't set it explicitly. services/ingest's db.connect() sets
-- smetka.actor_id (+ smetka.actor_provider for LLM scripts); the API sets
-- no session actor and passes updated_by explicitly instead, so the
-- trigger never overrides an admin's id there.
-- Order matters: an UPDATE that changes nothing (e.g. the no-op
-- "ON CONFLICT DO UPDATE SET raw_string = excluded.raw_string" upsert) is
-- NOT recorded as a change. An explicit change to updated_by without a
-- provider (an admin edit) clears the previous LLM provider.
CREATE OR REPLACE FUNCTION stamp_row_actor() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  actor uuid := nullif(current_setting('smetka.actor_id', true), '')::uuid;
  provider text := nullif(current_setting('smetka.actor_provider', true), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, actor);
    NEW.created_by_provider := coalesce(NEW.created_by_provider, provider);
    RETURN NEW;
  END IF;
  IF NEW IS NOT DISTINCT FROM OLD THEN
    RETURN NEW;
  END IF;
  NEW.updated_at := now();
  IF NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by THEN
    IF actor IS NOT NULL THEN
      NEW.updated_by := actor;
      NEW.updated_by_provider := provider;
    END IF;
  ELSIF NEW.updated_by_provider IS NOT DISTINCT FROM OLD.updated_by_provider THEN
    NEW.updated_by_provider := NULL;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER silver_products_stamp_actor BEFORE INSERT OR UPDATE ON "silver_products"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
--> statement-breakpoint
CREATE TRIGGER silver_products_staging_stamp_actor BEFORE INSERT OR UPDATE ON "silver_products_staging"
  FOR EACH ROW EXECUTE FUNCTION stamp_row_actor();
