-- Imageless, non-set gold of one brand sold at 3+ chains; replace :BRAND.
select left(g.id::text,8), g.canonical_name_en from gold_products g
join silver_products_gold_product l on l.gold_product_id=g.id
join silver_products s on s.id=l.silver_product_id
where g.brand_id=(select id from brands where canonical_name_en=':BRAND')
  and g.image_url is null and coalesce(g.set_kind,'')=''
group by 1,2 having count(distinct s.chain_id)>=3 order by count(distinct s.chain_id) desc
