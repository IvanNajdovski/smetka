-- Accounts: forgot password, email confirmation, signing out every device,
-- and an admin disabling an account.
-- token_version is stamped into each login and checked on every request: a
-- password change or reset, or disabling, bumps it and ends earlier logins.
-- Existing logins carry no version and count as 0, so nobody is signed out
-- by this migration.
ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "token_version" integer DEFAULT 0 NOT NULL;
ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "last_login_at" timestamp with time zone;
ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "disabled_at" timestamp with time zone;
ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "disabled_reason" varchar(300);

-- single-use tokens from account emails; only their sha256 is stored.
-- purpose: reset (new password), verify (confirm the address), email (move
-- the account to new_email once that address confirms)
CREATE TABLE IF NOT EXISTS "auth_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "app_users"("id") ON DELETE CASCADE,
  "purpose" varchar(20) NOT NULL,
  "new_email" varchar(255),
  "locale" varchar(2),
  "token_hash" varchar(64) NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "used_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "auth_tokens_token_hash_idx" ON "auth_tokens" ("token_hash");
CREATE INDEX IF NOT EXISTS "auth_tokens_user_id_idx" ON "auth_tokens" ("user_id");
