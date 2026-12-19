CREATE TABLE IF NOT EXISTS user_settings (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  town text,
  favorite_chain_ids jsonb NOT NULL DEFAULT '[]'::jsonb
);
