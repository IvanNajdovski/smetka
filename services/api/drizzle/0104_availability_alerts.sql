-- A null rule disables availability independently of price preferences.
ALTER TABLE user_product_stats ADD COLUMN IF NOT EXISTS availability_alert jsonb;
