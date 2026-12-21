-- Only retailer-published codes. DM silver includes inferred regional matches.
WITH evidence AS MATERIALIZED (
    SELECT barcode, min(silver_product_id::text)::uuid AS sid
    FROM raw_products
    WHERE barcode ~ '^([0-9]{8}|[0-9]{12,14})$'
    GROUP BY barcode
    HAVING count(*) = 1
), candidates AS (
    SELECT g.id, s.barcode, s.raw_string
    FROM evidence e
    JOIN silver_products s ON s.id=e.sid AND s.barcode=e.barcode
    JOIN chains c ON c.id=s.chain_id AND c.slug='montenegro'
    JOIN raw_products r ON r.silver_product_id=s.id AND r.chain_id=c.id
        AND r.barcode=s.barcode AND r.raw_string=s.raw_string
    JOIN silver_products_gold_product l ON l.silver_product_id=s.id
    JOIN gold_products g ON g.id=l.gold_product_id
    WHERE g.status='released' AND s.check_status='checked' AND l.confidence>=0.90
      AND g.barcode IS NULL AND s.brand_id=g.brand_id
      AND s.canonical_name=g.canonical_name AND s.category_id=g.category_id
      AND s.size_value=g.size_value AND s.size_unit=g.size_unit
      AND (g.variant IS NULL OR g.variant=s.variant)
      AND g.canonical_name !~* 'рефус|refus'
      AND (s.package_size,s.set_kind,s.bonus_value,s.sale_type,s.unit_type)
          IS NOT DISTINCT FROM
          (g.package_size,g.set_kind,g.bonus_value,g.sale_type,g.unit_type)
      AND NOT EXISTS (SELECT FROM gold_product_barcodes b WHERE b.gold_product_id=g.id)
      AND NOT EXISTS (SELECT FROM gold_product_barcodes b WHERE lpad(b.barcode,14,'0')=lpad(s.barcode,14,'0'))
      AND NOT EXISTS (SELECT FROM silver_products t WHERE t.id<>s.id AND t.barcode=s.barcode)
      AND NOT EXISTS (SELECT FROM silver_products_gold_product m JOIN silver_products t ON t.id=m.silver_product_id
                      WHERE m.gold_product_id=g.id AND t.barcode<>s.barcode)
      AND NOT EXISTS (SELECT FROM raw_products t WHERE t.silver_product_id=s.id AND t.barcode<>s.barcode)
      AND s.barcode !~ '^(0*2[0-9]{11}|0+)$'
      AND (SELECT sum(substr(reverse(e.barcode),i,1)::int * (1+2*((i-1)%2)))
           FROM generate_series(1,length(e.barcode)) i)%10=0
)
INSERT INTO gold_product_barcodes (gold_product_id,barcode,source,matched_from,confidence)
SELECT id,barcode,'chain',left('montenegro: '||raw_string,400),1.000 FROM candidates
ON CONFLICT (barcode) DO NOTHING
RETURNING gold_product_id,barcode,matched_from;
