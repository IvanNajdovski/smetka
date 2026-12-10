-- Brands still to review: most chains first, then most gold. Excludes store
-- brands. Drop the ones already in review/brand/LOG.md by eye.
select b.canonical_name_en, count(distinct s.chain_id) chains, count(distinct g.id) gold
from brands b join gold_products g on g.brand_id=b.id
join silver_products_gold_product l on l.gold_product_id=g.id
join silver_products s on s.id=l.silver_product_id
where b.private_label_chain_id is null
group by 1 order by 2 desc, 3 desc limit 150
