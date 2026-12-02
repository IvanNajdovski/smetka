-- the chain's own price for a matched line around the purchase (from the
-- archive); unit_price / line_total stay what the receipt printed, and the
-- receipt page flags a line where the two differ
ALTER TABLE "receipt_lines" ADD COLUMN IF NOT EXISTS "listed_price" numeric(10, 2);
