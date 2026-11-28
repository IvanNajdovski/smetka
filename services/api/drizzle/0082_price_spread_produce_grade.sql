-- Produce grade and price spread, both precomputed so the site's queries
-- only read columns.
--
-- raw_products.produce_grade: the grade the chain's own listing text gives,
-- 0 "екстра", 1 "1 / прва класа" (and Zito's trailing " А"), 2 "2 класа",
-- "намален/a/o/и", Spar's "namalen…" (and Zito's " Б"), 3 "3 класа"; NULL
-- when the text names none. Set by the trigger that sets second_class, which
-- is now grade 2 or worse (3 класа was missed before). Like second_class it
-- counts only on Fruit & Vegetables products (elsewhere "екстра" or
-- "2 КЛАСА" is part of the product's name).
CREATE OR REPLACE FUNCTION produce_grade(chain_slug text, raw text)
RETURNS smallint
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT (CASE
    WHEN raw ~* '\m(3|iii|трета)\s*класа' THEN 3
    WHEN raw ~* '\m(2|ii|втора)\s*класа|намален|namalen' OR (chain_slug = 'zito' AND raw ~ '\sБ$') THEN 2
    WHEN raw ~* '\m(1|i|прва)\s*класа' OR (chain_slug = 'zito' AND raw ~ '\sА$') THEN 1
    WHEN raw ~* '\m(екстра|extra)\M' THEN 0
  END)::smallint
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION is_second_class_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(produce_grade(chain_slug, raw) >= 2, false)
$$;
--> statement-breakpoint
ALTER TABLE "raw_products" ADD COLUMN IF NOT EXISTS "produce_grade" smallint;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION set_raw_product_second_class() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  slug text := (SELECT c.slug FROM chains c WHERE c.id = NEW.chain_id);
BEGIN
  NEW.produce_grade := produce_grade(slug, NEW.raw_string);
  NEW.second_class := coalesce(NEW.produce_grade >= 2, false);
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- only listings whose text could name a grade (a few thousand of 250k)
UPDATE raw_products r
SET produce_grade = produce_grade(ch.slug, r.raw_string),
    second_class = is_second_class_listing(ch.slug, r.raw_string)
FROM chains ch
WHERE ch.id = r.chain_id
  AND (r.second_class OR r.raw_string ~* 'класа|намален|namalen|екстра|extra' OR (ch.slug = 'zito' AND r.raw_string ~ '\s[АБ]$'));
--> statement-breakpoint
-- gold_chain_prices, written by chain_stats.py: the 10th and 90th percentile
-- of the chain's store prices (the site's "price varies by store" bars; not
-- min/max, which one mispriced store would set) and the listings' grade when
-- they all agree (Fruit & Vegetables only). Rows filled before this keep NULL.
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "price_low" double precision;
--> statement-breakpoint
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "price_high" double precision;
--> statement-breakpoint
ALTER TABLE "gold_chain_prices" ADD COLUMN IF NOT EXISTS "grade" smallint;
