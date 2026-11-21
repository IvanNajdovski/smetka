-- AI reviews go in quality_reviews next to a person's: reviewed_by is the
-- system user "reviewer-claude" and model names the model that judged it
-- (null = a person on /admin/review). verdict gains 'unsure' (varchar, no
-- constraint to change). Applied by services/ingest/apply_review_decisions.py.
ALTER TABLE "quality_reviews" ADD COLUMN "model" varchar(64);--> statement-breakpoint
INSERT INTO "app_users" ("id", "email", "password_hash", "role", "email_verified") VALUES
  ('00000000-0000-0000-0000-00000000c1a1', 'reviewer-claude@system.smetka', '!system-account-no-login', 'system', true)
ON CONFLICT ("id") DO NOTHING;
