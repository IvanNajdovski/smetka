"""Review three local pack matches from the ten-chain cohort. Default to rollback."""
import argparse
from dataclasses import dataclass

import barcode_sightings as sightings
import db


@dataclass(frozen=True)
class Match:
    product: str
    name: str
    code: str
    source: str
    url: str
    label: str
    previous: bool = False
    kind: str = 'retailer_page'


MATCHES = (
    Match('87fb1304-cf23-4def-9180-6febfe64360c', 'КОЛГЕЈТ Паста За Заби Прополис 75мл',
          '6920354836039', 'bomago', 'https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=24',
          'KOLG. pasta 75ml PROPOLIS'),
    Match('97a018bd-0dd9-4e9f-addd-3d435d96efdb', 'ЖИВОТИНСКО ЦАРСТВО Сет Чоколади 5x15г',
          '3850102010721', 'paket', 'https://www.paket.mk/product/krash-zhivotinsko-carstvo-set-5x15gr',
          'Kraš Животинско царство сет 5x15гр'),
    Match('c2a9edd8-e85c-4012-9158-f4c00725f82e', 'РИО КАФЕ Браво Премиум 200г',
          '5319990088482', 'paket', 'https://paket.mk/product/bravo-premium-kafe-200gr',
          'Bravo Premium Кафе 200гр', previous=True),
)


def review(cur, item, *, prior_rejection=None):
    key = item.code.zfill(14)
    cur.execute("select canonical_name, status, barcode from gold_products where id=%s for update",
                (item.product,))
    if cur.fetchone() != (item.name, 'released', None):
        raise RuntimeError('Product identity or primary code changed')
    cur.execute("select 1 from gold_products where lpad(trim(barcode),14,'0')=%s", (key,))
    if cur.fetchone():
        raise RuntimeError('Primary barcode collision')
    cur.execute("""select gold_product_id::text, barcode from gold_product_barcodes
                   where lpad(trim(barcode),14,'0')=%s or gold_product_id=%s for update""",
                (key, item.product))
    owners = cur.fetchall()
    if owners == [(item.product, item.code)]:
        return
    if owners:
        raise RuntimeError('Unexpected assignment for ' + item.code)
    cur.execute("""select gold_product_id::text, source, source_url, status, product_text
                   from barcode_sightings where gtin14=%s for update""", (key,))
    expected = [(item.product, item.source, item.url, 'lead', item.label)] if item.previous else []
    if prior_rejection is not None:
        # A separate, reviewed source can support the same code. Never update the rejection.
        url, label = prior_rejection
        expected = [(item.product, 'paket', url, 'rejected', label)]
        if item.source == 'paket':
            raise RuntimeError('Independent evidence required')
    if cur.fetchall() != expected:
        raise RuntimeError('Review changed evidence for ' + item.code)
    sightings.record(cur, item.code, item.kind, item.source, source_url=item.url,
                     product_text=item.label, gold_product_id=item.product, confidence=0.95)
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (key,))
    columns = [c.name for c in cur.description]
    rows = [dict(zip(columns, row)) for row in cur.fetchall()]
    if len(rows) != 1 or rows[0]['gold_id'] != item.product or rows[0]['barcode'] != item.code:
        raise RuntimeError('Unexpected promotion candidate')
    allowed, reason = sightings.decide(rows)
    if not allowed:
        raise RuntimeError(item.name + ' ' + reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id,barcode,source,matched_from,confidence)
                   values (%s,%s,%s::barcode_source,%s,0.95)""", (item.product, item.code, sightings.PROMOTED_SOURCE[item.kind], item.url))
    cur.execute("""update barcode_sightings set status='confirmed'
                   where gold_product_id=%s and barcode=%s and status='lead'""",
                (item.product, item.code))
    if cur.rowcount != 1:
        raise RuntimeError('Unexpected sighting count')
    print(item.code, item.name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        cursor.execute("set local lock_timeout = '3s'")
        for match in MATCHES:
            review(cursor, match)
    print('Committed' if args.apply else 'Dry run rolled back')
