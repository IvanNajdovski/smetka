-- The chain page groups stores by town. Chains write anything in `city`
-- (a Skopje municipality, a village, the store label, "Online"), so the town
-- is its own column: set once by services/ingest's set_store_towns.py (rules,
-- then Google Places for what they can't read) or by a person, and never
-- touched by the daily store upsert, which only fills it while it's empty.
-- business_status is Google's businessStatus for the store's matched place
-- (OPERATIONAL, CLOSED_TEMPORARILY, CLOSED_PERMANENTLY), stamped when fetched.
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "town" varchar(60);
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "business_status" varchar(24);
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "business_status_checked_at" timestamp with time zone;
