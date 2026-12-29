"""Correct only the two reviewed Becutan packs. Roll back unless --apply is given."""
import argparse

import barcode_sightings as sightings
import db

STANDARD = 'd46db3c4-2d83-4037-b1ad-2d0aaf10689a'
ALMOND = 'b1e80704-8c08-4d58-85a0-56de6d01bf72'
CHAMOMILE_CODE = '5310001910730'
ALMOND_CODE = '5310001282271'
EXPECTED = {CHAMOMILE_CODE: STANDARD, ALMOND_CODE: ALMOND}
KEYS = [code.zfill(14) for code in EXPECTED]
URL = 'https://www.paket.mk/product/becutan-vlazhni-maramici-so-badem-721'


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def owners(cur):
    cur.execute("""select barcode, gold_product_id::text from gold_product_barcodes
                   where lpad(trim(barcode),14,'0') = any(%s) for update""", (KEYS,))
    return dict(cur.fetchall())


def correct(cur):
    cur.execute("set local lock_timeout = '3s'")
    cur.execute("""select id::text, canonical_name from gold_products
                   where id = any(%s::uuid[]) and barcode is null and status='released'
                   order by id for update""", ([STANDARD, ALMOND],))
    require(dict(cur.fetchall()) == {
        STANDARD: 'БЕКУТАН Влажни Марамчиња 72ком',
        ALMOND: 'БЕКУТАН Влажни Марамчиња Бадем 72ком',
    }, 'Product identity changed')
    cur.execute("select 1 from gold_products where lpad(trim(barcode),14,'0') = any(%s)", (KEYS,))
    require(not cur.fetchone(), 'Primary barcode already assigned')
    current = owners(cur)
    if current == EXPECTED:
        print('Already corrected')
        return
    require(current == {CHAMOMILE_CODE: ALMOND}, 'Unexpected barcode ownership')
    cur.execute("""select source, gold_product_id::text, status from barcode_sightings
                   where gtin14 = any(%s) for update""", (KEYS,))
    require(sorted(cur.fetchall()) == [
        ('dm_mk_match', STANDARD, 'conflict'), ('gs1_mk', ALMOND, 'confirmed'),
        ('montenegro', STANDARD, 'conflict'), ('paket', ALMOND, 'confirmed'),
    ], 'Evidence changed. Review again.')
    cur.execute("""update gold_product_barcodes set gold_product_id=%s
                   where gold_product_id=%s and barcode=%s and source='chain'
                   and matched_from='montenegro: БЕКУТАН ВЛАЖНИ МАРАМИЦИ 72/1'""",
                (STANDARD, ALMOND, CHAMOMILE_CODE))
    require(cur.rowcount == 1, 'Unexpected source')
    cur.execute("""update barcode_sightings set gold_product_id=%s, status='confirmed'
                   where barcode=%s and status <> 'rejected'
                   and (gold_product_id=%s or (gold_product_id=%s and silver_product_id is null
                   and source in ('gs1_mk','paket')))""", (STANDARD, CHAMOMILE_CODE, STANDARD, ALMOND))
    require(cur.rowcount == 4, 'Unexpected chamomile evidence')
    sightings.record(cur, ALMOND_CODE, 'retailer_page', 'paket', source_url=URL,
                     product_text='Becutan Влажни марамчиња со бадемово масло 72/1',
                     gold_product_id=ALMOND, confidence=0.95)
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (KEYS[1],))
    rows = [dict(zip([c.name for c in cur.description], row)) for row in cur.fetchall()]
    require(len(rows) == 1 and rows[0]['gold_id'] == ALMOND, 'Ambiguous almond evidence')
    allowed, reason = sightings.decide(rows)
    require(allowed, reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id, barcode, source, matched_from, confidence)
                   values (%s,%s,'retailer',%s,0.95)""", (ALMOND, ALMOND_CODE, URL))
    cur.execute("""update barcode_sightings set status='confirmed'
                   where barcode=%s and gold_product_id=%s and status='lead'""", (ALMOND_CODE, ALMOND))
    require(cur.rowcount == 1 and owners(cur) == EXPECTED, 'Unexpected final state')
    print('Verified chamomile and almond ownership')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        correct(cursor)
    print('Committed' if args.apply else 'Dry run rolled back')
