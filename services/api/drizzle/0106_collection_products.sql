-- seasonal collections (/collections/<slug>): the rules in
-- landing/collections.constants.ts pick the products; these rows are the
-- admin's corrections, a product added (included) or taken out (not included)
CREATE TABLE IF NOT EXISTS collection_products (
  collection_slug varchar(40) NOT NULL,
  gold_product_id uuid NOT NULL REFERENCES gold_products(id) ON DELETE CASCADE,
  included boolean NOT NULL,
  created_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_slug, gold_product_id)
);
CREATE INDEX IF NOT EXISTS collection_products_by_gold ON collection_products(gold_product_id);
CREATE INDEX IF NOT EXISTS collection_products_by_creator ON collection_products(created_by);
