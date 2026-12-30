"""Eight-chain review. Run from the research directory with ingest on PYTHONPATH."""
import argparse

import barcode_sightings as sightings
import db
from eleven import check_feed, owners, require
from nine import move
from ten import Match, review as review_local

RETAIL = (
    Match('af97b2d9-55e6-41d3-ab52-2e3992e8f986', 'ДУЕЛ Омекнувач Бејби Кер 1.6л',
          '8606015846927', 'paket', 'https://www.paket.mk/product/duel-baby-care-omeknuvach-16l',
          'Duel Baby Care Омекнувач 1,6л'),
    Match('aa72d337-e740-4fe7-af47-1e31c4a5c3c2', 'ЛИДЕРА Део Крема За Под Пазуви 50мл',
          '3838980810121', 'aptekamarket', 'https://www.aptekamarket.mk/proizvodi/ilirija-deodorant-and-cream/',
          'Lidera дезодоранс крем за пазуви'),
    Match('bc02a593-78a3-429f-ba38-1c5487782406', 'ПАМПЕРС Премиум Care бр.6 38ком',
          '8001841105130', 'paket', 'https://paket.mk/product/pampers-premium-care-br6-13kg-bebeshki-peleni-381',
          'Pampers Premium Care бр.6 (13+кг) Бебешки пелени 38/1', previous=False),
    Match('e603f547-755f-4a34-a2b1-7b23cf4cf88d', 'ПРЕЗИДЕНТ Салакис Меко Сирење 500г',
          '3850355001651', 'paket', 'https://paket.mk/product/president-salakis-feta-siree-500gr',
          'President Salakis Фета сирење 500гр', previous=False),
    Match('9f0693e7-a9f3-4735-bd4a-54d70b204f2a', 'СЕНСОДИН Паста За Заби Рипер И Протект 75мл',
          '5054563234582', 'paket', 'https://paket.mk/product/sensodyne-repair-and-protect-pasta-za-zabi-75ml',
          'Sensodyne Repair and Protect Паста за заби 75мл', previous=True),
    Match('21f3908d-4152-455b-92e4-b8e11f7bd59a', 'СЕПТОНА Памучни Дискови 80ком',
          '5201410008227', 'paket', 'https://paket.mk/product/septona-daily-clean-pamuchni-tuferi-801',
          'Septona Daily Clean Памучни туфери 80/1', previous=False),
    Match('c9fe5faa-33ac-445b-92a6-0c9f6c9b5ef2', 'СЕПТОНА Стапчиња За Уши 200ком',
          '5201410003055', 'paket', 'https://paket.mk/product/septona-chepkalki-za-ushi-vo-kutia-2001',
          'Septona Чепкалки за уши во кутија 200/1', previous=False),
    Match('58dce2d5-c90d-49a8-b88d-dedc0c2c01ff', 'ФУРНА ДИМЕ Ржан Мешан Леб На Парчиња 400г',
          '5319991875210', 'paket', 'https://paket.mk/product/furna-dime-rzhan-leb-80-na-parchinja-400gr',
          "Фурна Диме 'Ржан леб на парчиња 400гр", previous=True),
    Match('21ff24e5-f677-4163-ae86-6e3ec5031096', 'ДУЕЛ Прашок Софт Лотус 7.2кг',
          '8606013178976', 'bomago',
          'https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=18',
          'DUEL 7.2kg SOFT LOTUS'),
)

FEEDS = (
    ('13397ba0-adb2-448b-8a26-7dbba8558505', 'БАДЕЛ Жолта Ракија 0.1л',
     '3850112122674', 'РАКИЈА ЛОЗА ЖОЛТА 40% 0.1 Л.БАДЕЛ'),
    ('41154d1d-f216-44dd-95f0-e172ebdec682', 'ГРАНД КАФА Голд Кафе 2x200г + Чинија',
     '8606107373607', 'КАФЕ ГРАНД ГОЛД 2Х200 ГР. ПОДАРОК ЧИНИЈА'),
)

# These moves remove the old record's sole assignment and require separate opt-in.
TRANSFERS = (
    ('e3c82688-885c-460e-a73c-713ff1922fc6', 'ЛУДА МАРА Каберне Совињон Црвено Вино 0.75л',
     '6e0fdeb2-dd4a-48a3-bddb-02d0a8f94bd5', 'ЛУДА МАРА Вино Вранец 0.75л',
     '5310008005033', 'ВРАНЕЦ СС 0.75 Л. ЛУДА МАРА', 'gs1_mk'),
    ('045d25a7-6671-42cc-bb3f-ab25d2e6ce34', 'ПЕЛИСТЕРКА Вода Газирана Лимон 1.5л',
     'bdff5374-de51-4b29-b31e-43b3c821bdba', 'ПЕЛИСТЕРКА Вода Газирана 1.5л',
     '5310064000027', 'ПЕЛИСТЕРКА ГАЗИРАНА 1.5 Л.', 'paket'),
    ('24201924-d29c-4b13-ae6e-cc6059f45491', 'ФРАНК Чај Зелен Со Боровница 35г',
     '991d3bfe-aa01-4484-815a-4671668ea6f8', 'ФРАНК Чај Зелен 35г',
     '3858881083752', 'ЧАЈ ЗЕЛЕН 35 ГР.ФРАНК', 'paket'),
)


def feed(cur, product, name, code, label):
    current = owners(cur, {product: name}, [code])
    if current == {code: product}:
        return
    require(not current, 'Unexpected ownership for ' + code)
    # The Badel raw row contains the EAN even though silver has no barcode.
    cur.execute("""select b.id from barcode_sightings b
                   join silver_products s on s.id=b.silver_product_id
                   join silver_products_gold_product l on l.silver_product_id=s.id
                   join raw_products r on r.silver_product_id=s.id and r.chain_id=s.chain_id
                   join chains c on c.id=s.chain_id
                   where b.source=c.slug and c.slug='montenegro' and b.kind='chain_feed'
                     and b.barcode=%s and r.barcode=b.barcode and b.checksum_ok
                     and (s.barcode is null or s.barcode=r.barcode)
                     and b.product_text=%s and r.raw_string=b.product_text and s.raw_string=r.raw_string
                     and l.gold_product_id=%s and b.gold_product_id=l.gold_product_id
                     and b.status='lead' and b.confidence=0.90 for update of b,s,l,r""",
                (code, label, product))
    found = cur.fetchall()
    require(len(found) == 1, 'Feed evidence changed for ' + code)
    cur.execute("""update barcode_sightings set confidence=0.95,
                   note=concat_ws(' ',note,'Verified pack, variant and barcode in local raw feed.')
                   where id=%s""", found[0])
    cur.execute('select * from (' + sightings.CANDIDATES + ') c where gtin14=%s', (code.zfill(14),))
    columns = [c.name for c in cur.description]
    rows = [dict(zip(columns, r)) for r in cur.fetchall()]
    require(len(rows) == 1 and rows[0]['gold_id'] == product, 'Unexpected feed candidate')
    ok, reason = sightings.decide(rows)
    require(ok, reason)
    cur.execute("""insert into gold_product_barcodes
                   (gold_product_id,barcode,source,matched_from,confidence)
                   values (%s,%s,'chain',%s,0.95)""", (product, code, 'montenegro: ' + label))
    cur.execute("update barcode_sightings set status='confirmed' where id=%s", found[0])


def transfer(cur, old, old_name, target, name, code, label, source):
    products = {old: old_name, target: name}
    current = owners(cur, products, [code])
    if current == {code: target}:
        return
    require(current == {code: old}, 'Review ownership for ' + code)
    check_feed(cur, target, code, label, 'conflict')
    cur.execute("""select source,gold_product_id::text,status from barcode_sightings
                   where gtin14=%s for update""", (code.zfill(14),))
    expected = [(source, old, 'confirmed'), ('montenegro', target, 'conflict')]
    if source == 'gs1_mk':
        expected.append(('paket', target, 'conflict'))
    require(sorted(cur.fetchall()) == sorted(expected), 'Source list changed for ' + code)
    cur.execute("""update gold_product_barcodes set gold_product_id=%s
                   where gold_product_id=%s and barcode=%s and source='chain' and matched_from=%s""",
                (target, old, code, 'montenegro: ' + label))
    require(cur.rowcount == 1, 'Unexpected chain source')
    cur.execute("""update barcode_sightings set gold_product_id=%s,status='confirmed'
                   where barcode=%s and ((gold_product_id=%s and silver_product_id is null
                   and product_text is null and source=%s) or gold_product_id=%s)""",
                (target, code, old, source, target))
    require(cur.rowcount == len(expected) and owners(cur, products, [code]) == {code: target},
            'Transfer verification failed')


def review(cur, include_transfers=False):
    cur.execute("set local lock_timeout = '3s'")
    for match in RETAIL:
        review_local(cur, match)
    review_local(cur, Match(
        '81810a7a-8172-467e-9bf1-bad3adbb0413', 'ПОЛИМАРК Сенф Фајн Туба 190г',
        '8600005000672', 'bomago',
        'https://img1.wsimg.com/blobby/go/504e20f5-7835-4bd6-8ad3-298d1f3b9126/CENOVNIK%20NA%20ARTIKLI%2008.05.2025.pdf#page=2',
        'SENF 190gr TUBA-POLIMARK'),
        prior_rejection=('https://paket.mk/product/polimark-senf-190gr', 'Полимарк Сенф 190гр'))
    for item in FEEDS:
        feed(cur, *item)
    move(cur, {
        '6ae6bb73-df17-4bf8-a135-c71f67435114': 'ДИВЕЛА Интегрални Шпагети бр.8 500г',
        '713917f8-f231-4a06-85ef-58aa166780b1': 'ДИВЕЛА Шпагети бр.8 500г',
    }, '8005121000085', '8005121052084', 'ДИВЕЛА ШПАГЕТИ 8 500 ГР.', ['montenegro', 'paket'])
    if include_transfers:
        for item in TRANSFERS:
            transfer(cur, *item)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--include-transfers', action='store_true',
                        help='Move the only barcode on three other records to their correct variants')
    args = parser.parse_args()
    with db.connect() as conn, conn.transaction(force_rollback=not args.apply), conn.cursor() as cursor:
        review(cursor, args.include_transfers)
    print('Committed' if args.apply else 'Dry run rolled back')
