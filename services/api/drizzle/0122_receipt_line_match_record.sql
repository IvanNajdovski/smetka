-- How each receipt line got its product, to measure automatic matching:
-- matched_by is the step that found it ('none': nothing did; NULL: not
-- tried, or scanned before this), hand_picked that the user chose or changed
-- it. Safe to run twice and before the code that writes it.
ALTER TABLE "receipt_lines" ADD COLUMN IF NOT EXISTS "matched_by" varchar(20);
ALTER TABLE "receipt_lines" ADD COLUMN IF NOT EXISTS "hand_picked" boolean DEFAULT false NOT NULL;
