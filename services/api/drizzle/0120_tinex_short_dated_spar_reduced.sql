-- Two more markers for 0117 and 0118.
--
-- Tinex ends short-dated listings with "РОК" ("МИЛКА АЛПИНЕ ЧОКОЛАДО 250ГР
-- РОК"): each is at one to four stores, at about half its normal listing's
-- price. Only at the end and never on a juice ("СОК ... РОК" is a brand;
-- Montenegro writes it last too).
--
-- Spar writes "30% POPUST", and once "SVEЖO30%" where 0118 expected "-30%", on
-- chicken. A bare trailing percentage is otherwise its strength, fat or fruit
-- content, so that form needs fresh chicken in the text.
--
-- Same functions and trigger, more cases. Works with the code that is
-- running, before or after a deploy.
CREATE OR REPLACE FUNCTION is_short_dated_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(
    raw ~* '\mкраток\s*рок\M'
    OR (chain_slug = 'zegin' AND raw ~* '^\s*rok\M')
    OR (chain_slug = 'tinex' AND raw ~* '\mрок\s*$' AND raw !~* '\mсок(ови)?\M'),
    false)
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION is_reduced_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(
    raw ~* '\d\s*%\s*намалување\s*$'
    OR (chain_slug = 'stokomak' AND raw ~* '^\s*акција\M')
    OR (chain_slug = 'spar'
        AND (raw ~* '\d\s*%\s*popust\s*$'
             OR raw ~* '\m(pile|kopan|file|kril).*sve[жЖ][oai]?\s*[1-9][05]\s*%\s*$'))
    OR (chain_slug IN ('zito', 'spar')
        AND raw ~ '-\s*([1-9][05]|5)\s*%\s*$'
        AND raw !~* '\d\s*(л|мл|l|ml)\M|\m(виски|viski|џин|водка|vodka|ракија|rakija)\M'),
    false)
$$;
--> statement-breakpoint
-- 10 and 5 listings
UPDATE raw_products r
SET short_dated = is_short_dated_listing(ch.slug, r.raw_string),
    reduced = is_reduced_listing(ch.slug, r.raw_string)
FROM chains ch
WHERE ch.id = r.chain_id AND ch.slug IN ('tinex', 'spar')
  AND (r.short_dated, r.reduced) IS DISTINCT FROM
      (is_short_dated_listing(ch.slug, r.raw_string), is_reduced_listing(ch.slug, r.raw_string));
