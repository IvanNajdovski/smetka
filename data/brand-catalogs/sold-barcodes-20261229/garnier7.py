"""Review Garnier Color Naturals 7. Persist only with explicit --apply."""
import argparse

import barcode_sightings as sightings
import db

PRODUCT = '3bc20058-377f-4bfc-b234-417385ead5d8'
NAME = 'ГАРНИЕ Колор Натуралс Боја За Коса 7'
CODE = '3600540335647'
KEY = CODE.zfill(14)
URL = 'https://www.paket.mk/product/garnier-color-naturals-farba-za-kosa-7-natural-blond'
TITLE = 'Garnier Color Naturals Фарба за коса 7 Natural Blond'


def review(cur):
    cur.execute("set local lock_timeout = '3s'")
    cur.execute("""select canonical_name, status, barcode from gold_products
                   where id=%s for update""", (PRODUCT,))
    if cur.fetchone() != (NAME, 'released', None):
        raise RuntimeError('Product or primary barcode changed')
    cur.execute("select 1 from gold_products where lpad(trim(barcode),14,'0')=%s", (KEY,))
    if cur.fetchone():
        raise RuntimeError('Already assigned as a primary barcode')
    cur.execute("""select gold_product_id::text, barcode from gold_product_barcodes
                   where lpad(trim(barcode),14,'0')=%s or gold_product_id=%s for update""",
                (KEY, PRODUCT))
    owners = cur.fetchall()
    if owners == [(PRODUCT, CODE)]:
        print('Already assigned')
        return
    if owners:
        raise RuntimeError('Review existing assignments')
    cur.execute("""select b.source from barcode_sightings b
                   join silver_products s on s.id=b.silver_product_id
                   join silver_products_gold_product l on l.silver_product_id=s.id
                   where b.gtin14=%s and b.source='montenegro' and b.kind='chain_feed'
                     and b.status='lead' and b.checksum_ok and b.confidence>=0.8
                     and l.gold_product_id=b.gold_product_id and b.gold_product_id=%s
                     and s.barcode=%s and s.raw_string=b.product_text
                   for update of b,s,l""", (KEY, PRODUCT, CODE))
    if cur.fetchall() != [('montenegro',)]:
        raise RuntimeError('Montenegro listing changed')
    sightings.record(cur, CODE, 'retailer_page', 'paket', source_url=URL,
                     product_text=TITLE, gold_product_id=PRODUCT, confidence=0.95)
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (KEY,))
    columns = [c.name for c in cur.description]
    rows = [dict(zip(columns, r)) for r in cur.fetchall()]
    if (len(rows) != 2 or {r['source'] for r in rows} != {'montenegro', 'paket'}
            or any(r['gold_id'] != PRODUCT or r['barcode'] != CODE for r in rows)):
        raise RuntimeError('Review conflicting or additional sightings')
    allowed, reason = sightings.decide(rows)
    if not allowed:
        raise RuntimeError(reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id,barcode,source,matched_from,confidence)
                   values (%s,%s,'retailer',%s,0.95)""", (PRODUCT, CODE, URL))
    cur.execute("""update barcode_sightings set status='confirmed'
                   where gold_product_id=%s and gtin14=%s and status='lead'
                     and source in ('montenegro','paket')""", (PRODUCT, KEY))
    if cur.rowcount != 2:
        raise RuntimeError('Unexpected evidence count')
    print(CODE, NAME, reason)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        review(cursor)
    print('Committed' if args.apply else 'Dry run rolled back')
