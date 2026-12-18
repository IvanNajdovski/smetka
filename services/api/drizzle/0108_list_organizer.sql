ALTER TABLE shopping_lists
  ADD COLUMN IF NOT EXISTS icon varchar(32),
  ADD COLUMN IF NOT EXISTS accent varchar(7),
  ADD COLUMN IF NOT EXISTS budget integer,
  ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trip_sources jsonb;
