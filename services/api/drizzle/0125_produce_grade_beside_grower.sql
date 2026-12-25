-- Zito writes the grade letter before the grower's name as well as at the end
-- of the text ("БАНАНА Б КАРАПЕТКОВСКИ", "КАРФИОЛ А К.ПЕТКОВСКИ"), and spells
-- it out ("КОСТЕН Б КЛАСА"). 0082 read only a trailing " А" / " Б", so these
-- were priced as ordinary produce. Same function otherwise; the trigger
-- (0072, 0082, 0117, 0118) calls it and needs no change.
CREATE OR REPLACE FUNCTION produce_grade(chain_slug text, raw text)
RETURNS smallint
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
  SELECT (CASE
    WHEN raw ~* '\m(3|iii|трета)\s*класа' THEN 3
    WHEN raw ~* '\m(2|ii|втора)\s*класа|намален|namalen'
      OR (chain_slug = 'zito' AND raw ~ '\sБ(\s+КЛАСА)?(\s+К(АРА|\.\s*)ПЕТКОВСКИ.*)?$') THEN 2
    WHEN raw ~* '\m(1|i|прва)\s*класа'
      OR (chain_slug = 'zito' AND raw ~ '\sА(\s+КЛАСА)?(\s+К(АРА|\.\s*)ПЕТКОВСКИ.*)?$') THEN 1
    WHEN raw ~* '\m(екстра|extra)\M' THEN 0
  END)::smallint
$$;
--> statement-breakpoint
-- about 30 of Zito's listings; most were marked by hand on 2026-12-25
UPDATE raw_products r
SET produce_grade = produce_grade(ch.slug, r.raw_string),
    second_class = is_second_class_listing(ch.slug, r.raw_string)
FROM chains ch
WHERE ch.id = r.chain_id AND ch.slug = 'zito'
  AND r.raw_string ~ '\s[АБ]\s+(КЛАСА|К(АРА|\.\s*)ПЕТКОВСКИ)'
  AND r.produce_grade IS DISTINCT FROM produce_grade(ch.slug, r.raw_string);
