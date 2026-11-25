-- where a store's coordinates came from: 'feed' (the chain's own data, KAM),
-- 'nominatim' (services/ingest geocode_stores.py) or 'google' (Places text
-- search, google_store_locations.py; local development only: Google's terms
-- allow its coordinates only on a Google map, so strip or replace these
-- before a public deploy). google_place_id is Google's id for the match.
ALTER TABLE "stores" ADD COLUMN "geocode_source" varchar(16);
ALTER TABLE "stores" ADD COLUMN "google_place_id" varchar(128);
UPDATE "stores" SET "geocode_source" = CASE WHEN "geocode_confidence" IS NULL THEN 'feed' ELSE 'nominatim' END WHERE "lat" IS NOT NULL;
