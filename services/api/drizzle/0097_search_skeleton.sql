-- Product search that forgives spelling: names and typed words are compared
-- in one simplified spelling, so Cyrillic, Latin with or without č/š/ž, and
-- digraphs (ch, sh, zh) all meet: "Чоколада", "čokolada", "cokolada" and
-- "chokolada" are the same word. Keep in step with searchSkeleton() in
-- services/api/src/common/search/search-skeleton.helpers.ts.
CREATE OR REPLACE FUNCTION search_skeleton(t text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
AS $$ SELECT replace(replace(replace(replace(replace(replace(replace(replace(replace(translate(lower(t), 'абвгдѓежзѕијклљмнњопрстќуфхцчџшћђčćšžđçëwyqё', 'abvgdgezzzijkllmnnoprstkufhccdscdccszdcevike'), 'ch', 'c'), 'sh', 's'), 'zh', 'z'), 'kj', 'k'), 'gj', 'g'), 'dj', 'd'), 'dz', 'z'), 'lj', 'l'), 'nj', 'n') $$;
--> statement-breakpoint
-- the gold name search runs on this (substring, and pg_trgm's <<% for
-- typos and word endings)
CREATE INDEX IF NOT EXISTS "gold_products_search_skeleton_trgm_idx"
  ON "gold_products" USING gin (search_skeleton("canonical_name" || ' ' || coalesce("canonical_name_en", '')) gin_trgm_ops);
