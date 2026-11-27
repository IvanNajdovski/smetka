-- The home hero's paid places: hero_position 1-3 puts a chain first, second
-- or third (labelled as promoted on the site); null falls back to the
-- built-in order (HERO_CHAIN_SLUGS, then size). brand_color is the chain's
-- own colour (#rrggbb, from its logo) for the slide's accent.
ALTER TABLE "chains" ADD COLUMN IF NOT EXISTS "hero_position" smallint;
ALTER TABLE "chains" ADD COLUMN IF NOT EXISTS "brand_color" varchar(7);
ALTER TABLE "chains" ADD CONSTRAINT "chains_hero_position_check" CHECK ("hero_position" BETWEEN 1 AND 3);
ALTER TABLE "chains" ADD CONSTRAINT "chains_brand_color_check" CHECK ("brand_color" ~ '^#[0-9a-f]{6}$');
CREATE UNIQUE INDEX IF NOT EXISTS "chains_hero_position_unique" ON "chains" ("hero_position") WHERE "hero_position" IS NOT NULL;
