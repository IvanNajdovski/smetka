-- A product sold loose (one sachet of a box of 30): qty and the prices of the
-- line are single units, and this is how many the pack has. NULL: whole
-- packs. Safe to run twice and before the code that reads it.
ALTER TABLE "receipt_lines" ADD COLUMN IF NOT EXISTS "pack_units" integer;
