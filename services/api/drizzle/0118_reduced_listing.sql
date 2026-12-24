-- Reduced listings: stock a chain lists a second time at a cut price, marked in
-- the text: Zito's trailing "-50%" (bread, prepared food), Spar's trailing
-- "-30%" (chicken), Tinex's "50% НАМАЛУВАЊЕ". They sit in the regular gold
-- product and are priced as their own labelled offer, the way short-dated
-- stock is (0117), in every department.
--
-- The bare percentage counts only at Zito and Spar, in steps of 5 and never on
-- a drink: elsewhere it is a spirit's strength ("ВИСКИ ... 0.7Л - 40%", Vero,
-- Ramstore, Tinex) or a pack's own offer (Ramstore's soup "3Х49ГР -33%").
-- "НАМАЛЕНИ" produce stays second class (produce_grade(), 0082).
--
-- Apply BEFORE deploying the code that reads these columns. The code running
-- until then keeps working: it never names them and they have defaults.
CREATE OR REPLACE FUNCTION is_reduced_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(
    raw ~* '\d\s*%\s*намалување\s*$'
    OR (chain_slug IN ('zito', 'spar')
        AND raw ~ '-\s*([1-9][05]|5)\s*%\s*$'
        AND raw !~* '\d\s*(л|мл|l|ml)\M|\m(виски|viski|џин|водка|vodka|ракија|rakija)\M'),
    false)
$$;
--> statement-breakpoint
ALTER TABLE "raw_products" ADD COLUMN IF NOT EXISTS "reduced" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- same trigger as before (0072, 0082, 0117): it now sets this one as well
CREATE OR REPLACE FUNCTION set_raw_product_second_class() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  slug text := (SELECT c.slug FROM chains c WHERE c.id = NEW.chain_id);
BEGIN
  NEW.produce_grade := produce_grade(slug, NEW.raw_string);
  NEW.second_class := coalesce(NEW.produce_grade >= 2, false);
  NEW.short_dated := is_short_dated_listing(slug, NEW.raw_string);
  NEW.best_before := short_dated_month(slug, NEW.raw_string);
  NEW.reduced := is_reduced_listing(slug, NEW.raw_string);
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- about 110 of 270k listings
UPDATE raw_products r
SET reduced = true
FROM chains ch
WHERE ch.id = r.chain_id AND is_reduced_listing(ch.slug, r.raw_string);
--> statement-breakpoint
-- one more row a chain can have for a product and day
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "reduced" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "gold_chain_prices"
  DROP CONSTRAINT IF EXISTS "gold_chain_prices_pkey",
  ADD CONSTRAINT "gold_chain_prices_pkey" PRIMARY KEY ("day", "chain_id", "gold_product_id", "second_class", "short_dated", "reduced");
