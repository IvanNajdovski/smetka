-- Manual ingests from the admin's Chains page ("Ingest now"): the API inserts
-- an ingest_runs row with job 'manual', status 'queued' and the chains asked
-- for; the worker picks queued rows up within a minute and runs
-- run_daily.py for those chains (archive + parse only).
ALTER TABLE "ingest_runs" ADD COLUMN IF NOT EXISTS "requested_chains" text[];
CREATE INDEX IF NOT EXISTS "ingest_runs_queued_idx" ON "ingest_runs" ("started_at") WHERE "status" = 'queued';
