-- A photo's `shows` label can now come from where the photo was found (the
-- chain or shop page's product title), not only from a photo review.
-- shows_reviewed: a review (or the person who uploaded it) confirmed the
-- label; only those are the site's alt text, and the monthly photo-review
-- export takes the rest. Labels written so far all came from the review.
ALTER TABLE "gold_product_images" ADD COLUMN IF NOT EXISTS "shows_reviewed" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "gold_product_images" SET "shows_reviewed" = true WHERE "shows" IS NOT NULL AND NOT "shows_reviewed";
--> statement-breakpoint
-- the label a suggestion was found under, carried onto the image when accepted
ALTER TABLE "gold_image_suggestions" ADD COLUMN IF NOT EXISTS "shows" varchar(300);
