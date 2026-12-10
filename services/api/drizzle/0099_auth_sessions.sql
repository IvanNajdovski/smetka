-- One row per signed-in device. The app keeps a long-lived refresh token and
-- trades it at POST /auth/refresh for a short access token (15 minutes) and
-- a new refresh token; only sha256 hashes are stored. previous_hash keeps the
-- token just replaced: presenting it again means it was copied, and the
-- session is ended. Access tokens carry the session id, so ending a session
-- (sign-out, password change) cuts its access token off at once.
CREATE TABLE IF NOT EXISTS "auth_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "app_users"("id") ON DELETE CASCADE,
  "refresh_hash" varchar(64) NOT NULL,
  "previous_hash" varchar(64),
  "device" varchar(200),
  "expires_at" timestamp with time zone NOT NULL,
  "rotated_at" timestamp with time zone DEFAULT now() NOT NULL,
  "revoked_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "auth_sessions_refresh_hash_idx" ON "auth_sessions" ("refresh_hash");
CREATE INDEX IF NOT EXISTS "auth_sessions_previous_hash_idx" ON "auth_sessions" ("previous_hash");
CREATE INDEX IF NOT EXISTS "auth_sessions_user_id_idx" ON "auth_sessions" ("user_id");
