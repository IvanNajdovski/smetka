-- Atanasovski's and Eurofarm's tax numbers, already added to the live database
-- by hand on 2026-12-26 (a no-op there).
INSERT INTO "chain_tax_numbers" ("tax_number", "chain_id", "source")
SELECT v.number, c.id, v.source
FROM (VALUES
	('4030007627972', 'atanasovski', 'sskc.mk discount page'),
	('4030000401200', 'eurofarm', 'e-eurofarmapteka.mk')
) AS v(number, slug, source)
JOIN "chains" c ON c.slug = v.slug
ON CONFLICT ("tax_number") DO NOTHING;
