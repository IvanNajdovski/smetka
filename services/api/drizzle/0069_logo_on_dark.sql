-- a logo drawn in light or white ink on a transparent background (Nescafé,
-- Bacardi, Stokomak...) needs a dark plate; every other logo sits on a light
-- one in both themes. Measured by the API's logoFileNeedsDarkPlate() on each
-- admin logo upload; existing logos were backfilled once with the same helper.
ALTER TABLE "brands" ADD COLUMN "logo_on_dark" boolean DEFAULT false NOT NULL;
ALTER TABLE "chains" ADD COLUMN "logo_on_dark" boolean DEFAULT false NOT NULL;
ALTER TABLE "manufacturers" ADD COLUMN "logo_on_dark" boolean DEFAULT false NOT NULL;
