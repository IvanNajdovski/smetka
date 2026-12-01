-- Per-store download progress of one chain in an ingest run, written by
-- archiver.py while it downloads: {"<store external_id>": [done, total, failed]}
-- (pages). NULL until the chain's discovery has listed its files.
ALTER TABLE "ingest_run_chains" ADD COLUMN IF NOT EXISTS "archive_progress" jsonb;
