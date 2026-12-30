"""Review the three packaged items from the 11-chain cohort in one transaction."""
import argparse

import barcode_sightings as sightings
import db

GARNIER = [
    ('4075a493-d457-4c48-87d3-495897f49067', '8', '3600540335654',
     'ГАРНИЕ КОЛОР НАТУРАЛ  8', '2024587/garnier-color-naturals-boja-za-kosu-8-natural-light-blond'),
    ('a08c6f4f-dce4-42a3-a3fa-692a2f5c82e9', '9.1', '3600540335715',
     'ГАРНИЕ КОЛОР НАТУРАЛ 9.1', '2028528/garnier-color-naturals-boja-za-kosu-9-1-natural-extra-light-ash-blonde'),
]
STANDARD = '3c25e827-1392-4cd9-b7e5-927b88f55ea7'
ADVANCED = '754d3884-3596-4d07-85ea-12d2674ccd6e'
EXTRA = '8717644579886'
ADV = '8720181284427'
LABEL = 'ДОВЕ ДЕО ЕКСТРА ФРЕШ 150 МЛ.'


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def owners(cur, products, codes):
    keys = [code.zfill(14) for code in codes]
    cur.execute("""select id::text, canonical_name from gold_products
                   where id=any(%s::uuid[]) and status='released' and barcode is null
                   order by id for update""", (list(products),))
    require(dict(cur.fetchall()) == products, 'Product identity changed')
    cur.execute("select 1 from gold_products where lpad(trim(barcode),14,'0')=any(%s)", (keys,))
    require(not cur.fetchone(), 'Primary barcode collision')
    cur.execute("""select barcode, gold_product_id::text from gold_product_barcodes
                   where lpad(trim(barcode),14,'0')=any(%s) or gold_product_id=any(%s::uuid[])
                   order by barcode for update""", (keys, list(products)))
    return dict(cur.fetchall())


def check_feed(cur, product, code, label, status):
    require(sightings.checksum_ok(code), 'Invalid GTIN')
    cur.execute("""select b.status from barcode_sightings b
                   join silver_products s on s.id=b.silver_product_id
                   join silver_products_gold_product l on l.silver_product_id=s.id
                   join chains c on c.id=s.chain_id
                   where b.barcode=%s and b.source='montenegro' and c.slug=b.source
                     and b.kind='chain_feed' and b.checksum_ok and b.confidence>=0.8
                     and l.gold_product_id=b.gold_product_id and b.gold_product_id=%s
                     and s.barcode=b.barcode and s.raw_string=b.product_text and b.product_text=%s
                   for update of b,s,l""", (code, product, label))
    require(cur.fetchall() == [(status,)], 'Montenegro evidence changed for ' + code)


def garnier(cur, product, shade, code, label, path):
    products = {product: 'ГАРНИЕ Колор Натуралс Боја За Коса ' + shade}
    current = owners(cur, products, [code])
    if current == {code: product}:
        return
    require(not current, 'Unexpected shade assignment')
    check_feed(cur, product, code, label, 'lead')
    url = 'https://www.dm.hr/p/d/' + path
    sightings.record(cur, code, 'regional', 'dm_hr', source_url=url,
                     product_text='Garnier Color Naturals ' + shade,
                     gold_product_id=product, confidence=0.8)
    # The reviewed local listing prints this exact shade and GTIN. Keep dm regional.
    cur.execute("""update barcode_sightings set confidence=0.95, note=concat_ws(' ',note,%s::text)
                   where barcode=%s and gold_product_id=%s and source='montenegro'
                     and status='lead' and silver_product_id is not null and confidence=0.90""",
                ('Checked Montenegro shade and GTIN against ' + url, code, product))
    require(cur.rowcount == 1, 'Local review state changed')
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (code.zfill(14),))
    columns = [c.name for c in cur.description]
    rows = [dict(zip(columns, r)) for r in cur.fetchall()]
    sources = {'montenegro', 'dm_hr'}
    if shade == '8':
        sources.add('dm_mk_match')
    require(len(rows) == len(sources) and {r['source'] for r in rows} == sources
            and all(r['gold_id'] == product and r['barcode'] == code for r in rows),
            'Unexpected shade evidence')
    ok, reason = sightings.decide(rows)
    require(ok, reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id,barcode,source,matched_from,confidence)
                   values (%s,%s,'chain',%s,0.95)""", (product, code, 'montenegro: ' + label))
    cur.execute("""update barcode_sightings set status='confirmed'
                   where gold_product_id=%s and barcode=%s and status='lead'""", (product, code))
    require(cur.rowcount == len(rows), 'Unexpected sighting count')


def dove(cur):
    products = {STANDARD: 'ДАВ Мен+Кер Део Спреј Екстра Фреш 150мл',
                ADVANCED: 'ДАВ Мен+Кер Адванс Део Спреј Екстра Фреш 150мл'}
    expected = {EXTRA: STANDARD, ADV: ADVANCED}
    current = owners(cur, products, expected)
    if current == expected:
        return
    require(current == {EXTRA: ADVANCED, ADV: ADVANCED}, 'Dove ownership changed')
    check_feed(cur, STANDARD, EXTRA, LABEL, 'conflict')
    check_feed(cur, ADVANCED, ADV, 'ДОВЕ ДЕО АДВАНС МЕН ЕКСТРА ФРЕШ 150МЛ', 'confirmed')
    cur.execute("""select count(*) from barcode_sightings where gtin14=%s
                   and status <> 'rejected'""", (EXTRA.zfill(14),))
    require(cur.fetchone() == (2,), 'New Dove evidence')
    cur.execute("""update gold_product_barcodes set gold_product_id=%s
                   where barcode=%s and gold_product_id=%s and source='chain' and matched_from=%s""",
                (STANDARD, EXTRA, ADVANCED, 'montenegro: ' + LABEL))
    require(cur.rowcount == 1, 'Unexpected chain assignment')
    cur.execute("""update barcode_sightings set gold_product_id=%s,status='confirmed'
                   where source='montenegro' and barcode=%s and kind='chain_feed' and
                   ((gold_product_id=%s and status='conflict' and silver_product_id is not null)
                    or (gold_product_id=%s and status='confirmed' and silver_product_id is null
                        and product_text=%s))""",
                (STANDARD, EXTRA, STANDARD, ADVANCED, 'montenegro: ' + LABEL))
    require(cur.rowcount == 2 and owners(cur, products, expected) == expected, 'Dove update failed')


def review(cur):
    cur.execute("set local lock_timeout = '3s'")
    for item in GARNIER:
        garnier(cur, *item)
    dove(cur)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        review(cursor)
    print('Committed' if args.apply else 'Dry run rolled back')
