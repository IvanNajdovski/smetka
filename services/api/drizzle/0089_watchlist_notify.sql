-- per followed product: may Smetka notify the user about it (price drops,
-- promotions)? On by default; the bell on My products turns it off
ALTER TABLE "user_product_stats" ADD COLUMN IF NOT EXISTS "notify" boolean DEFAULT true NOT NULL;
