-- Stores in shopping malls: open on Sundays and public holidays unless their
-- own hours say otherwise. Marks the ones whose name or address says so
-- (City Mall, East Gate, Capitol, GTC, KMALL); the rest are set on the
-- admin's chain page. Safe to run twice; run it before the code.
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "in_mall" boolean DEFAULT false NOT NULL;
UPDATE "stores" s SET "in_mall" = true
FROM "chains" c
WHERE c.id = s.chain_id AND NOT s.in_mall AND (
	(c.slug = 'ramstore' AND s.name ~ '(КАПИТОЛ|СИТИ МОЛ|ИСТ ГЕЈТ)$')
	OR (c.slug = 'tinex' AND s.address LIKE '%East Gate Mall%')
	OR (c.slug = 'zito' AND (s.name LIKE '%Аеродром Капитол%' OR s.address LIKE '%Ист Гејт Мол%'))
	OR (c.slug = 'zegin' AND s.name IN ('КАПИТОЛ МОЛ', 'ГТЦ 2'))
	OR (c.slug = 'kam' AND (s.name = 'ГТЦ' OR s.name LIKE '%KMALL%'))
	OR (c.slug = 'vero' AND s.address LIKE '%ГТЦ%')
	OR (c.slug = 'kipper' AND s.name LIKE '%GTC%')
	OR (c.slug = 'viola' AND s.name = 'Аптека ГТЦ')
);
