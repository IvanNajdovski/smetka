-- English-name confidence on silver (2026-10-08): translate_silver_names.py
-- stores how sure it is of canonical_name_en and, when a person should look,
-- why. Hand-written like 0034-0040.
ALTER TABLE "silver_products" ADD COLUMN IF NOT EXISTS "canonical_name_en_confidence" numeric(3, 2);
--> statement-breakpoint
ALTER TABLE "silver_products" ADD COLUMN IF NOT EXISTS "canonical_name_en_review" varchar(200);
