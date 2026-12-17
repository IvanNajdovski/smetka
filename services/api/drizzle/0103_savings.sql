ALTER TABLE user_product_stats
  ADD COLUMN IF NOT EXISTS alert_target integer CHECK (alert_target >= 0),
  ADD COLUMN IF NOT EXISTS alert_chain uuid REFERENCES chains(id),
  ADD COLUMN IF NOT EXISTS alert_store uuid REFERENCES stores(id),
  ADD COLUMN IF NOT EXISTS alert_weekly boolean NOT NULL DEFAULT false;
-- NULL keeps the existing promotion rules. Zero opts into any drop.
ALTER TABLE shopping_lists ADD COLUMN IF NOT EXISTS weekly_savings boolean NOT NULL DEFAULT false;
