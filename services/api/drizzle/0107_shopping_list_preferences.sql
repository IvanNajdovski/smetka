ALTER TABLE shopping_lists
  ADD COLUMN IF NOT EXISTS for_kids boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS preferred_chain_id uuid REFERENCES chains(id) ON DELETE SET NULL;
