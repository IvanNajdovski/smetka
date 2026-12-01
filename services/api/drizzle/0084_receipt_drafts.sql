-- Website scans are drafts until the user presses Save: not listed, not in
-- spending or stats. Existing rows (and the phone app's uploads) are saved.
ALTER TABLE "receipts" ADD COLUMN IF NOT EXISTS "saved" boolean DEFAULT true NOT NULL;
