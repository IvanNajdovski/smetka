-- Stokomak's leading "акција" is reduced stock too (0118): each such listing is
-- at one or two of its 81 stores, about 30% under the same store's normal
-- listing. Only Stokomak, and only at the start: KAM's trailing "АКЦИЈА" is at
-- the normal price, and Ramstore and Eurofarm use the word for something else.
--
-- Same function and trigger as 0118, one more case. Works with the code that
-- is running, before or after a deploy.
CREATE OR REPLACE FUNCTION is_reduced_listing(chain_slug text, raw text)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT coalesce(
    raw ~* '\d\s*%\s*намалување\s*$'
    OR (chain_slug = 'stokomak' AND raw ~* '^\s*акција\M')
    OR (chain_slug IN ('zito', 'spar')
        AND raw ~ '-\s*([1-9][05]|5)\s*%\s*$'
        AND raw !~* '\d\s*(л|мл|l|ml)\M|\m(виски|viski|џин|водка|vodka|ракија|rakija)\M'),
    false)
$$;
--> statement-breakpoint
-- 35 listings
UPDATE raw_products r
SET reduced = true
FROM chains ch
WHERE ch.id = r.chain_id AND NOT r.reduced AND is_reduced_listing(ch.slug, r.raw_string);
