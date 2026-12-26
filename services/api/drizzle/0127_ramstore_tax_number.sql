-- Ramstore's tax number (0047), so its receipts find their chain. Safe to run
-- twice and before or after the code that goes with it.
INSERT INTO "chain_tax_numbers" ("tax_number", "chain_id", "source")
SELECT '4030003488730', c.id, 'Ramstore receipt #0180, Capital Mall, ДАН.БРОЈ and ДДВ БРОЈ, 2026-10-21'
FROM "chains" c
WHERE c.slug = 'ramstore'
ON CONFLICT ("tax_number") DO NOTHING;
