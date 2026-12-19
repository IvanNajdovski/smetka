-- What a product photo shows (brand, product, variant, size as printed on the
-- pack, written by a review) and whether it is another size of the same pack:
-- kept (user rule: a 50 g Toblerone photo serves the 100 g bar), flagged so an
-- exact-size photo can replace it.
ALTER TABLE "gold_product_images" ADD COLUMN IF NOT EXISTS "shows" varchar(300);
--> statement-breakpoint
ALTER TABLE "gold_product_images" ADD COLUMN IF NOT EXISTS "size_differs" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "gold_product_images_size_differs_idx" ON "gold_product_images" ("gold_product_id") WHERE "size_differs";
