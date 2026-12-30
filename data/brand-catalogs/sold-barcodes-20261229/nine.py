"""Review the nine-chain matches. All writes roll back unless --apply is supplied."""
import argparse

import barcode_sightings as sightings
import db
from eleven import check_feed, owners, require
from ten import Match, review as review_local

LOCAL = (
    Match('80f966df-a1ae-4da8-ba45-004ec47299ff', 'ЕВРИДЕЈ Секојдневни Влошки Ол Котон Нормал 60ком',
          '5201263000102', 'paket', 'https://www.paket.mk/product/every-day-all-cotton-sekodnevni-vloshki-601',
          'Every Day All Cotton Секојдневни влошки 60/1'),
    Match('489c640a-db16-46f4-8bc5-2cc6b82101c3', 'ЕВРОПА Бонбони Ноар 100г',
          '5310002360749', 'evropa', 'https://evropa.com.mk/en/product/69',
          'Bonbonuar 100g', kind='maker_site'),
    Match('6e5acc1f-1985-47be-8b79-c7de5f3192d1', 'БАРИЛА Тестенини Пене Ригате 500г',
          '8076802085738', 'paket', 'https://www.paket.mk/product/barilla-pene-rigate-makaroni-500gr',
          'Barilla Пене Ригате макарони 500гр'),
    Match('2283e198-71d9-4c90-b32f-371c1ae456e5', 'ГОРСКА Негазирана Вода 1л',
          '5319990673480', 'gs1_mk', 'https://www.katalog.com.mk/Katalog/GTINPrikaz.aspx?GTIN=05319990673480',
          'Горска Вода Негазирана PET 1l', kind='gs1_mk'),
    Match('3f4358bf-ec14-494f-8f0d-71cbd860799c', 'РЕКСОНА Део Спреј Котон Драј 150мл',
          '8712561844703', 'paket', 'https://paket.mk/product/rexona-cotton-dry-deo-spre-150ml',
          'Rexona Cotton Dry Део спреј 150мл', previous=True),
    Match('984e6cc9-11f9-4fdc-a954-7df89d80021a', 'ФРОШ Бебе Течен Детергент Сензитив 1.5л',
          '4009175968616', 'paket',
          'https://www.paket.mk/product/frosch-baby-sensitive-techen-detergent-za-bebeshki-alishta-15l-22-peree',
          'Frosch Baby Sensitive Течен детергент за бебешки алишта 1.5л (22 перење)'),
)


def sprite(cur):
    product = '65916936-7891-4c9e-867d-71c3fd096721'
    code = '5000112636598'
    label = 'СПРАЈТ ЛИМЕНКА 0.33Л. 5+1 ГРАТИС'
    current = owners(cur, {product: 'СПРАЈТ Лименка 6x0.33л'}, [code])
    if current == {code: product}:
        return
    require(not current, 'Review Sprite ownership')
    check_feed(cur, product, code, label, 'lead')
    cur.execute("""update barcode_sightings set confidence=0.95,
                   note=concat_ws(' ',note,'Checked 5+1 cans against 6x330 ml, Greek gazette 4275B/2020 p.12')
                   where barcode=%s and source='montenegro' and gold_product_id=%s
                     and status='lead' and confidence=0.90""", (code, product))
    require(cur.rowcount == 1, 'Sprite review state changed')
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (code.zfill(14),))
    columns = [c.name for c in cur.description]
    rows = [dict(zip(columns, row)) for row in cur.fetchall()]
    require(len(rows) == 1 and rows[0]['gold_id'] == product, 'Unexpected Sprite evidence')
    ok, reason = sightings.decide(rows)
    require(ok, reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id,barcode,source,matched_from,confidence)
                   values (%s,%s,'chain',%s,0.95)""", (product, code, 'montenegro: ' + label))
    cur.execute("""update barcode_sightings set status='confirmed' where barcode=%s
                   and gold_product_id=%s and status='lead'""", (code, product))
    require(cur.rowcount == 1, 'Unexpected Sprite sighting count')


def move(cur, products, code, retained, label, sources):
    old, target = products
    expected = {code: target, retained: old}
    current = owners(cur, products, expected)
    if current == expected:
        return
    require(current == {code: old, retained: old}, 'Ownership changed for ' + code)
    check_feed(cur, target, code, label, 'conflict')
    cur.execute("""select source,gold_product_id::text,status from barcode_sightings
                   where gtin14=%s for update""", (code.zfill(14),))
    reviewed = [('montenegro', old, 'confirmed')] + [(s, target, 'conflict') for s in sources]
    require(sorted(cur.fetchall()) == sorted(reviewed), 'Review new evidence for ' + code)
    cur.execute("""update gold_product_barcodes set gold_product_id=%s
                   where barcode=%s and gold_product_id=%s and source='chain' and matched_from=%s""",
                (target, code, old, 'montenegro: ' + label))
    require(cur.rowcount == 1, 'Chain provenance changed')
    cur.execute("""update barcode_sightings set gold_product_id=%s,status='confirmed'
                   where barcode=%s and ((gold_product_id=%s and status='conflict')
                   or (gold_product_id=%s and source='montenegro' and silver_product_id is null
                   and product_text=%s and status='confirmed'))""",
                (target, code, target, old, 'montenegro: ' + label))
    require(cur.rowcount == len(reviewed) and owners(cur, products, expected) == expected,
            'Assignment verification failed')


def review(cur):
    cur.execute("set local lock_timeout = '3s'")
    for item in LOCAL:
        review_local(cur, item)
    review_local(cur, Match(
        '84bb2903-489c-4912-8658-46e61d7494a1', 'ФРОНДИ Макси Какао Наполитанки 250г',
        '3850102002245', 'bomago',
        'https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=24',
        'FRONDI kola^i 250g KAKAO'),
        prior_rejection=('https://paket.mk/product/frondi-cocoa-vafli-so-kakao-polnee-250gr',
                         'Frondi Cocoa Вафли со какао полнење 250гр'))
    sprite(cur)
    move(cur, {
        '2916c55b-5a7c-42bf-81cb-b4d42d943a92': 'КОЛГЕЈТ Паста За Заби Макс Вајт Јаглен 75мл',
        'ac382fde-93a6-40b7-a4a0-b0bd84935588': 'КОЛГЕЈТ Паста За Заби Натуралс Јаглен 75мл',
    }, '6920354822421', '8718951250017', 'КОЛГЕЈТ ПАСТА ЗА ЗАБИ ЈАГЛЕН 75 МЛ.', ['montenegro', 'paket'])
    move(cur, {
        '8a662bb1-2a3d-43eb-ad6d-79b1ecc75d40': 'РЕКСОНА Мен Део Спреј Кобалт Драј 150мл',
        'c546c04f-6c94-414d-9c2e-794f4a0c9d76': 'РЕКСОНА Мен Адванс Део Спреј Кобалт Драј 150мл',
    }, '8720181449857', '4000388669000', 'РЕКСОНА ДЕО АДВАНС КОБАЛТ МЕН 150МЛ', ['montenegro'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        review(cursor)
    print('Committed' if args.apply else 'Dry run rolled back')
