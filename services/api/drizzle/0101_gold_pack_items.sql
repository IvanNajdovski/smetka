-- What a pack holds: a New Year kids' pack (or any gift pack) lists its
-- contents, one row per line as the seller printed it ("Milka Alpine 80 г"),
-- linked to our gold product for that item once someone finds it. A line
-- stays when its product is deleted (link cleared); the rows go with the
-- pack. A gold merge moves both sides to the keeper (mergeGold,
-- build_gold_products' apply_gold_merge).
CREATE TABLE gold_pack_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_gold_product_id uuid NOT NULL REFERENCES gold_products(id) ON DELETE CASCADE,
  item_gold_product_id uuid REFERENCES gold_products(id) ON DELETE SET NULL,
  label varchar(200) NOT NULL,
  quantity smallint NOT NULL DEFAULT 1,
  position smallint NOT NULL DEFAULT 0,
  source_url varchar(1024),
  created_by uuid REFERENCES app_users(id),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT gold_pack_items_quantity_check CHECK (quantity BETWEEN 1 AND 99),
  CONSTRAINT gold_pack_items_not_self_check CHECK (item_gold_product_id IS NULL OR item_gold_product_id <> pack_gold_product_id)
);
CREATE INDEX gold_pack_items_pack_gold_product_id_idx ON gold_pack_items (pack_gold_product_id, position);
CREATE INDEX gold_pack_items_item_gold_product_id_idx ON gold_pack_items (item_gold_product_id);
CREATE INDEX gold_pack_items_created_by_idx ON gold_pack_items (created_by);
