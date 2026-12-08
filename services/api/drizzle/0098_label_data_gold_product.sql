-- Label data for a product with no known barcode: a manufacturer's site
-- (vincinni.com) publishes nutrition and ingredients per product, never a
-- barcode, so such a row names its gold product instead. A row has a
-- barcode, a gold product, or both; one row per (gold product, source).
-- A gold merge moves the rows to the keeper (mergeGold, apply_gold_merge).
ALTER TABLE product_label_data ALTER COLUMN barcode DROP NOT NULL;
ALTER TABLE product_label_data
  ADD COLUMN gold_product_id uuid REFERENCES gold_products(id) ON DELETE CASCADE;
ALTER TABLE product_label_data
  ADD CONSTRAINT product_label_data_barcode_or_gold_check CHECK (barcode IS NOT NULL OR gold_product_id IS NOT NULL);
CREATE UNIQUE INDEX product_label_data_gold_source_unique
  ON product_label_data (gold_product_id, source) WHERE gold_product_id IS NOT NULL;
