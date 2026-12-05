-- A saved shopping list's read-only share link (/list/shared/<token>): a
-- random code the owner creates and can take back (null = not shared).
-- Anyone with the code sees the list's name and lines, never the owner.
ALTER TABLE "shopping_lists" ADD COLUMN IF NOT EXISTS "share_token" varchar(32);
CREATE UNIQUE INDEX IF NOT EXISTS "shopping_lists_share_token_key"
  ON "shopping_lists" ("share_token") WHERE "share_token" IS NOT NULL;
