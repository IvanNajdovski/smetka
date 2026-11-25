-- an image staged for replacing (copyright doubt, watermark, another
-- shop's logo): shown on To review > Copyright until it is replaced,
-- removed, or kept with its source recorded (which clears it)
ALTER TABLE "gold_product_images" ADD COLUMN "replace_reason" varchar(255);
CREATE INDEX "gold_product_images_replace_reason_idx" ON "gold_product_images" USING btree ("gold_product_id") WHERE "replace_reason" IS NOT NULL;
