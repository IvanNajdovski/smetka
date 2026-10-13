-- Why a person should check a silver canonical_name (NULL = no review
-- needed), mirroring canonical_name_en_review. Set by add_product_words.py
-- (2026-10-13) when it inserts product words from the raw listing; a
-- person's edit clears it. Hand-written like 0034-0042.
ALTER TABLE "silver_products" ADD COLUMN IF NOT EXISTS "canonical_name_review" varchar(200);
