-- the order a chain's own page lists its current flyers in (0 = the main one),
-- rewritten on every fetch_flyers.py run
ALTER TABLE "chain_flyers" ADD COLUMN "position" smallint DEFAULT 0 NOT NULL;
