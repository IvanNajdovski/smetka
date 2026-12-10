-- Opening hours per store, weekday and source. One row per opening period:
-- a day with a lunch break has two (period 0 and 1); a day the source says is
-- closed has one row with opens and closes NULL; a day with no row is unknown.
-- The chain's own data ('site') and Google ('google') are kept side by side
-- so services/ingest's store_hours.py can compare them; the site shows the
-- chain's own and falls back to Google's. weekday is ISO: 1 Monday .. 7 Sunday.
-- closes may be '24:00' (open until midnight).
CREATE TABLE store_opening_hours (
  store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  source varchar(16) NOT NULL,
  weekday smallint NOT NULL,
  period smallint NOT NULL DEFAULT 0,
  opens time,
  closes time,
  -- the text the hours were read from ("08:00 - 21:30", Google's weekday line)
  raw text,
  checked_at timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, source, weekday, period),
  CONSTRAINT store_opening_hours_weekday_check CHECK (weekday BETWEEN 1 AND 7),
  CONSTRAINT store_opening_hours_source_check CHECK (source IN ('site', 'google', 'manual')),
  CONSTRAINT store_opening_hours_times_check CHECK ((opens IS NULL) = (closes IS NULL))
);

-- A status a person set on the admin's chain page (open / temporarily /
-- permanently closed): the Google scripts leave business_status alone then.
ALTER TABLE stores ADD COLUMN business_status_manual boolean NOT NULL DEFAULT false;
