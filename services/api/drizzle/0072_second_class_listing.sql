-- Second-class produce, read from the chain's own listing text: "2 КЛАСА",
-- "НАМАЛЕН/А/О/И" ("reduced"; Dim and Žur Market), Spar's "NAMALEN…", and
-- Zito's trailing " Б" (its "А" is the regular grade).
-- A second-class listing sits in the regular gold product; the landing
-- queries give it its own labelled price row (never "cheapest", outside the
-- market median) and leave it out of deals and the hero. They count it only
-- on Fruit & Vegetables products (landing.constants.ts SECOND_CLASS_OFFER): elsewhere
-- "2 КЛАСА" is part of the product's own name (UNO rice, Uka sudžuk) and
-- "Б" means other things (Oral-B, parking zone B).
CREATE OR REPLACE FUNCTION is_second_class_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT raw ~* '(2|ii|втора)\s*класа|намален|namalen'
      OR (chain_slug = 'zito' AND raw ~ '\sБ$')
$$;

-- Stored per listing, so the landing queries read a boolean instead of
-- running the regex on every price row (1.2 s a day of prices).
ALTER TABLE "raw_products" ADD COLUMN "second_class" boolean DEFAULT false NOT NULL;

CREATE OR REPLACE FUNCTION set_raw_product_second_class() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.second_class := is_second_class_listing((SELECT slug FROM chains WHERE id = NEW.chain_id), NEW.raw_string);
  RETURN NEW;
END
$$;

CREATE TRIGGER raw_products_second_class
BEFORE INSERT OR UPDATE OF raw_string, chain_id ON raw_products
FOR EACH ROW EXECUTE FUNCTION set_raw_product_second_class();

UPDATE raw_products r SET second_class = true
FROM chains ch
WHERE ch.id = r.chain_id AND is_second_class_listing(ch.slug, r.raw_string);
