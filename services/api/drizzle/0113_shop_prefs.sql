-- Where and how a signed-in user shops (docs/shopping-flow.md, section 3):
-- the saved place ({lat,lng,label} or {town}), the distance limit, markets
-- left out and the shopping preference. Guests keep the same object on the
-- device. One jsonb: the apps read and replace it whole.
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "shop_prefs" jsonb DEFAULT '{}'::jsonb NOT NULL;
