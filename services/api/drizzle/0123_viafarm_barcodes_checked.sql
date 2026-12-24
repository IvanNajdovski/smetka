-- 11 more barcodes checked on 2026-12-24 (docs/barcode-results/2026-12-24/checked.csv).
-- Via Farm lists the code with our name and size, and a second, independent
-- source lists the same code for the same product and size (see note). Same
-- rules as services/ingest/barcode_sightings.py's promote(): a code is
-- assigned only when the product is released and still has the name that was
-- checked, the size agrees, nobody owns the code, and no other sighting names
-- another product or rejected this one. Data only, safe to run twice.
BEGIN;
--> statement-breakpoint
CREATE TEMP TABLE checked (barcode varchar(14), gold_id uuid, name text, kind text, source text, url text,
  printed text, confidence numeric(4,3), note text, size_total numeric, size_unit text) ON COMMIT DROP;
--> statement-breakpoint
INSERT INTO checked VALUES
('3337875597357', '19826ba6-e480-4089-8e43-b1236291cb1c', 'ЦЕРАВ Foaming Facial Cleanser 473мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/5597/cerave-penliv-gel-za-chistenje-473ml', 'CeraVe пенлив гел за чистење 473ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.cocooncenter.co.uk/cerave-foaming-cleanser-473ml/36036.html', 473.0, 'ml'),
('3337875904513', '8eefc1fd-ec94-4e4b-9b3e-72477ea7b81b', 'ЦЕРАВ Oil Control Moisturizing Гел 52мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6843/cerave-gel-creme-hydratant-oil-control-hidratantna-gel-krema-za-masna-koza-52ml', 'CeraVe Gel-Creme Hydratant Oil Control Хидратантна гел крема за масна кожа 52ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.vidal.fr/parapharmacie/cerave-gel-creme-hydratant-oil-control-253896.html', 52.0, 'ml'),
('4005800220869', 'ab1de89b-3d72-4045-9d1c-d87bef0014e0', 'ЕУЦЕРИН Anti-Pigment Ноќна Крема 50мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6508/eucerin-anti-pigment-nokjen-krem-50ml', 'Eucerin ANTI-PIGMENT ноќен крем 50ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.dm.de/p/d/2432708/', 50.0, 'ml'),
('4005800162350', 'ae7b781a-7e9e-40f3-ae52-ffe30a7f3c71', 'ЕУЦЕРИН Urea Repair Plus 10% Лосион 400мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6247/eucerin-10-urea-repair-plus-losion-za-telo-400ml', 'Eucerin 10% Urea Repair PLUS Лосион за тело 400ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.dm.de/p/d/3086936/', 400.0, 'ml'),
('4005800196614', '1c1fe6a8-1782-41e3-98b3-1848010469fa', 'ЕУЦЕРИН pH5 Shower Oil 200мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6238/eucerin-ph5-maslo-za-tushiranje-za-chuvstvitelna-koza-200ml', 'Eucerin pH5 Масло за туширање за чувствителна кожа 200ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.shop-apotheke.com PZN 13889015', 200.0, 'ml'),
('4005800202711', '4b1981d8-bcf4-42ee-a9a7-8749ab2012e1', 'ЕУЦЕРИН pH5 Сапун 100г', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6243/eucerin-ph5-sapun-za-chuvstvitelna-koza-100g', 'Eucerin pH5 Сапун за чувствителна кожа 100g', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.dm.de/p/d/2399320/', 100.0, 'g'),
('4005800235412', '11a8abc3-942b-43c3-b3fc-11a40713610b', 'ЕУЦЕРИН Пигмент Контрол 50+ Флуид За Лице 50мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6698/eucerin-sun-protection-spf50-pigment-control-fluid-za-lice-50ml', 'Eucerin SUN PROTECTION SPF50+ PIGMENT CONTROL флуид за лице 50ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.shop-apotheke.at PZN 14292845', 50.0, 'ml'),
('3337875734905', '3c91e33c-c764-4056-9d9a-6caaa978397d', 'ВИШИ Liftactiv B3 Серум 30мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/5022/vichy-liftactiv-specialist-b3-serum-30ml', 'VICHY LIFTACTIV SPECIALIST B3 SERUM 30ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.vidal.fr/parapharmacie/vichy-liftactiv-pigment-specialist-b3-serum-anti-taches-226670.html', 30.0, 'ml'),
('3337875414067', 'b03af595-38d4-4b3e-b665-4ffd0c51aa59', 'ВИШИ Normaderm 3 Во 1 Маска 125мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/3922/vichy-normaderm-3-in-1-nega-za-chistenje-na-lice-125ml', 'VICHY NORMADERM 3 in 1 нега за чистење на лице 125ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.dm.de/p/d/2089824/', 125.0, 'ml'),
('3337871308612', 'db2e23d4-e69b-490d-b47b-31407ef57561', 'ВИШИ Термална Вода 150мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/3893/vichy-sprej-so-termalna-voda-150ml', 'VICHY спреј со термална вода 150ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.vidal.fr/parapharmacie/vichy-eau-thermale-mineralisante-61493.html', 150.0, 'ml'),
('3337875902373', '63299882-8631-4da9-abdb-6ae591cb43cf', 'ВИШИ Шампон Против Перут 2 Во 1 390мл', 'retailer_page', 'viafarm', 'https://viafarm.mk/p/6886/vichy-dercos-anti-dandruff-ds-shampon-protiv-prvut-2-vo-1-390ml', 'VICHY DERCOS Anti dandruff DS шампон против првут 2 во 1 390ml', 0.95, 'checked 2026-12-24: Via Farm search result, name and size match; same code, product and size at https://www.auchan.fr/dercos-shampooing-anti-pelliculaire-2ena1/pr-C1809715', 390.0, 'ml');
--> statement-breakpoint
INSERT INTO barcode_sightings AS b
  (barcode, gtin14, checksum_ok, kind, source, source_url, product_text, gold_product_id, confidence, note)
SELECT c.barcode, lpad(c.barcode, 14, '0'), true, c.kind, c.source, c.url, c.printed, g.id, c.confidence, c.note
FROM checked c JOIN gold_products g ON g.id = c.gold_id AND g.canonical_name = c.name
ON CONFLICT (gtin14, source, coalesce(source_url, ''), coalesce(silver_product_id, '00000000-0000-0000-0000-000000000000'::uuid))
DO UPDATE SET seen_at = now(), product_text = excluded.product_text, gold_product_id = excluded.gold_product_id,
  confidence = greatest(b.confidence, excluded.confidence), note = excluded.note
WHERE b.status <> 'rejected';
--> statement-breakpoint
CREATE TEMP TABLE verdict ON COMMIT DROP AS
SELECT c.*, CASE
    WHEN g.id IS NULL THEN 'product gone or renamed'
    WHEN o.gold_product_id = c.gold_id THEN 'already assigned'
    WHEN o.gold_product_id IS NOT NULL THEN 'belongs to another product'
    WHEN g.status <> 'released' THEN 'product not released'
    WHEN g.size_value IS NOT NULL AND (g.size_unit::text IS DISTINCT FROM c.size_unit
      OR abs(g.size_value * coalesce(g.package_size, 1) - c.size_total) > 0.02 * c.size_total) THEN 'size differs'
    WHEN EXISTS (SELECT FROM barcode_sightings s WHERE s.gtin14 = lpad(c.barcode, 14, '0')
      AND ((s.status = 'rejected' AND s.gold_product_id = c.gold_id)
        OR (s.status <> 'rejected' AND s.gold_product_id <> c.gold_id))) THEN 'another sighting disagrees'
    ELSE 'assign' END AS result
FROM checked c
LEFT JOIN gold_products g ON g.id = c.gold_id AND g.canonical_name = c.name
LEFT JOIN LATERAL (SELECT gold_product_id FROM gold_product_barcodes
  WHERE lpad(barcode, 14, '0') = lpad(c.barcode, 14, '0') LIMIT 1) o ON true
WHERE c.confidence >= 0.95;
--> statement-breakpoint
INSERT INTO gold_product_barcodes (gold_product_id, barcode, source, matched_from, confidence)
SELECT gold_id, barcode, 'retailer', left(kind || ':' || source || ': ' || printed, 400), confidence
FROM verdict WHERE result = 'assign'
ON CONFLICT (barcode) DO NOTHING;
--> statement-breakpoint
UPDATE barcode_sightings s SET status = 'confirmed'
FROM checked c JOIN gold_product_barcodes o ON lpad(o.barcode, 14, '0') = lpad(c.barcode, 14, '0')
WHERE s.gtin14 = lpad(c.barcode, 14, '0') AND s.gold_product_id = o.gold_product_id
  AND s.status NOT IN ('rejected', 'confirmed');
--> statement-breakpoint
UPDATE barcode_sightings s SET status = 'conflict'
FROM checked c JOIN gold_product_barcodes o ON lpad(o.barcode, 14, '0') = lpad(c.barcode, 14, '0')
WHERE s.gtin14 = lpad(c.barcode, 14, '0') AND s.gold_product_id <> o.gold_product_id
  AND s.status NOT IN ('rejected', 'conflict');
--> statement-breakpoint
SELECT result, count(*) FROM verdict GROUP BY 1 ORDER BY 1;
--> statement-breakpoint
SELECT barcode, name, result FROM verdict WHERE result NOT IN ('assign', 'already assigned') ORDER BY 3, 2;
--> statement-breakpoint
SELECT count(*) AS checked_codes_now_assigned FROM checked c JOIN gold_product_barcodes o
  ON o.gold_product_id = c.gold_id AND lpad(o.barcode, 14, '0') = lpad(c.barcode, 14, '0') WHERE c.confidence >= 0.95;
--> statement-breakpoint
COMMIT;
