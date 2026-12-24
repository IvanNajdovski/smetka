-- Short-dated listings: stock close to its best-before date that a chain
-- lists apart, usually cheaper: Vero's "(КРАТОК РОК)" anywhere in the text,
-- Zegin's leading "ROK", often with the month ("ROK 03.2027 ..."). They sit
-- in the regular gold product and are priced as their own labelled offer, the
-- way second-class produce is (0072), but in every department.
--
-- "Рок" alone is a juice and biscuit brand, so only Zegin's leading Latin
-- "ROK" counts; Spar's "ROK NA TRAEWE" doesn't.
--
-- Apply BEFORE deploying the code that reads these columns. The code running
-- until then keeps working: it never names them and they have defaults.
CREATE OR REPLACE FUNCTION is_short_dated_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(raw ~* '\mкраток\s*рок\M' OR (chain_slug = 'zegin' AND raw ~* '^\s*rok\M'), false)
$$;
--> statement-breakpoint
-- the first day of the best-before month the text names, NULL when it names none
CREATE OR REPLACE FUNCTION short_dated_month(chain_slug text, raw text)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT CASE WHEN chain_slug = 'zegin' THEN make_date(m[2]::int, m[1]::int, 1) END
  FROM regexp_match(raw, '^\s*rok\s+(0?[1-9]|1[0-2])[./](20\d\d)\M', 'i') m
$$;
--> statement-breakpoint
ALTER TABLE "raw_products" ADD COLUMN IF NOT EXISTS "short_dated" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "raw_products" ADD COLUMN IF NOT EXISTS "best_before" date;
--> statement-breakpoint
-- same trigger as before (0072): it now sets these two as well
CREATE OR REPLACE FUNCTION set_raw_product_second_class() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  slug text := (SELECT c.slug FROM chains c WHERE c.id = NEW.chain_id);
BEGIN
  NEW.produce_grade := produce_grade(slug, NEW.raw_string);
  NEW.second_class := coalesce(NEW.produce_grade >= 2, false);
  NEW.short_dated := is_short_dated_listing(slug, NEW.raw_string);
  NEW.best_before := short_dated_month(slug, NEW.raw_string);
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- about 1,800 of 270k listings
UPDATE raw_products r
SET short_dated = true, best_before = short_dated_month(ch.slug, r.raw_string)
FROM chains ch
WHERE ch.id = r.chain_id AND is_short_dated_listing(ch.slug, r.raw_string);
--> statement-breakpoint
-- a chain can now have a regular, a second-class and a short-dated row for a
-- product and day. best_before: the listings' month when they all name the
-- same one and it isn't over (chain_stats.py).
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "short_dated" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "best_before" date;
--> statement-breakpoint
ALTER TABLE "gold_chain_prices"
  DROP CONSTRAINT IF EXISTS "gold_chain_prices_pkey",
  ADD CONSTRAINT "gold_chain_prices_pkey" PRIMARY KEY ("day", "chain_id", "gold_product_id", "second_class", "short_dated");
