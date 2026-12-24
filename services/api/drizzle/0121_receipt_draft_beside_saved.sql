-- Scanning a saved receipt again (its total didn't add up) stores the new
-- scan as a draft beside it, and only Save replaces the saved one: a paper
-- receipt can have one saved row and one draft. Safe before the code that
-- needs it (which never wrote both) and to run twice.
CREATE UNIQUE INDEX IF NOT EXISTS "receipts_device_serial_receipt_number_saved_idx" ON "receipts" USING btree ("device_serial","receipt_number","saved");
DROP INDEX IF EXISTS "receipts_device_serial_receipt_number_idx";
