CREATE TABLE IF NOT EXISTS web_notifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  day date NOT NULL,
  kind text NOT NULL,
  target text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  UNIQUE(user_id,day,kind,target)
);
CREATE INDEX IF NOT EXISTS web_notifications_by_user ON web_notifications(user_id,id DESC);
CREATE INDEX IF NOT EXISTS web_notifications_unread ON web_notifications(user_id) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  locale text NOT NULL,
  muted jsonb NOT NULL DEFAULT '[]',
  browser_muted jsonb NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS browser_subscriptions (
  endpoint text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  locale text NOT NULL
);
CREATE INDEX IF NOT EXISTS browser_subscriptions_by_user ON browser_subscriptions(user_id);
