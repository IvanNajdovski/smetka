-- Each time a phone was registered for push (turning notifications on, or
-- signing in), or turned off before that got through. The phone repeats an
-- attempt it never saw confirmed; one listed here can't register again, so
-- a phone whose storage failed can't undo a later Off.
CREATE TABLE IF NOT EXISTS "push_attempts" (
  "user_id" uuid NOT NULL REFERENCES "app_users"("id") ON DELETE CASCADE,
  "attempt_id" varchar(64) NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "push_attempts_user_id_attempt_id_pk" PRIMARY KEY("user_id","attempt_id")
);
