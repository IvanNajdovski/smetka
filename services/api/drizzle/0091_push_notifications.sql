-- Push notifications (docs/tasks/mobile-app.md, step 6). The phone's Expo
-- push token already lives in app_users.push_token; the app now also sends
-- the language to write the notification in.
ALTER TABLE "app_users" ADD COLUMN IF NOT EXISTS "push_locale" varchar(2);

-- Every push notification the daily sender made: what it said, what it was
-- about and what Expo answered. One row per user and day, which is also the
-- "at most one a day" rule (the unique index claims the day before sending).
CREATE TABLE IF NOT EXISTS "push_notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "app_users"("id") ON DELETE CASCADE,
  "day" date NOT NULL,
  "title" varchar(200) NOT NULL,
  "body" varchar(500) NOT NULL,
  -- the products it was about: [{goldProductId, chainId, kind, price, previousPrice?, regularPrice?}]
  "items" jsonb NOT NULL,
  -- where a tap goes in the app
  "url" varchar(200) NOT NULL,
  "locale" varchar(2) NOT NULL,
  -- pending (claimed, not sent yet), sent (Expo accepted it), failed
  "status" varchar(16) NOT NULL DEFAULT 'pending',
  "expo_ticket_id" varchar(100),
  "error" varchar(500),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "sent_at" timestamp with time zone
);
CREATE UNIQUE INDEX IF NOT EXISTS "push_notifications_user_id_day_idx" ON "push_notifications" ("user_id", "day");
CREATE INDEX IF NOT EXISTS "push_notifications_day_idx" ON "push_notifications" ("day");
