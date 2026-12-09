"""usage: descriptions_export.py OFFSET LIMIT  -> compact text of makers ranked by product count, with their brands"""
import sys, db
off, lim = int(sys.argv[1]), int(sys.argv[2])
LIVE = """select b.id, b.manufacturer_id, count(*) n from brands b join gold_products g on g.brand_id=b.id and g.status='released' and g.image_url is not null
          where b.private_label_chain_id is null group by b.id"""
with db.connect() as c:
    c.read_only = True
    makers = c.execute(f"""with live as ({LIVE}),
      links as (select manufacturer_id cid, id, n from live where manufacturer_id is not null
                union select bd.company_id, live.id, live.n from brand_distributors bd join live on live.id=bd.brand_id where bd.country='MK'),
      agg as (select cid, sum(n) n from links group by cid)
      select m.id, coalesce(m.name_en,m.name), m.name, m.kind, m.country, m.website_url, m.description, agg.n
      from agg join manufacturers m on m.id=agg.cid order by agg.n desc, m.name offset %s limit %s""", (off, lim)).fetchall()
    for mid, en, mk, kind, country, web, desc, n in makers:
        print(f"\n## M {mid} | {en} / {mk} | {kind} | {country} | {web or '-'} | {n} products")
        print(f"   now: {desc or '-'}")
        brands = c.execute(f"""with live as ({LIVE})
          select b.id, coalesce(b.canonical_name_en,b.canonical_name), b.canonical_name, b.website_url, b.description, live.n,
                 (b.manufacturer_id <> %s) as distributed,
                 (select string_agg(x, ' ; ') from (select coalesce(g.canonical_name_en,g.canonical_name) x from gold_products g
                    where g.brand_id=b.id and g.status='released' order by random() limit 4) s) samples
          from live join brands b on b.id=live.id
          where b.manufacturer_id=%s or b.id in (select brand_id from brand_distributors where company_id=%s and country='MK')
          order by live.n desc limit 12""", (mid, mid, mid)).fetchall()
        for bid, ben, bmk, bweb, bdesc, bn, dist, samples in brands:
            print(f"   - B {bid} | {ben} / {bmk} | {bn}p{' | DISTRIBUTED' if dist else ''} | {bweb or '-'}")
            print(f"       now: {bdesc or '-'}")
            print(f"       e.g. {samples}")
