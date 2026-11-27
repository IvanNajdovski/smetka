-- "Store missing? Request it": shoppers ask for a chain they use, owners for
-- their own. Stored as site_reports rows with target 'chain_request':
-- target_name = the name they typed, reasons = the store kinds they ticked
-- (supermarket, pharmacy, ...), town = where, message = their note.
ALTER TYPE "report_target" ADD VALUE IF NOT EXISTS 'chain_request';
ALTER TABLE "site_reports" ADD COLUMN IF NOT EXISTS "town" varchar(100);
-- the form is for store/chain owners asking to be listed: how to reach them
-- (email or phone, required by the form) and how many stores they run
ALTER TABLE "site_reports" ADD COLUMN IF NOT EXISTS "contact" varchar(200);
ALTER TABLE "site_reports" ADD COLUMN IF NOT EXISTS "store_count" integer;
-- who asked: 'shopper' (shops there) or 'owner' (owns or runs it; contact
-- required by the form)
ALTER TABLE "site_reports" ADD COLUMN IF NOT EXISTS "requester" varchar(10);
