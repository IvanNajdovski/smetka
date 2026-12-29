"""Check each retail candidate against primary and alternate catalog GTINs."""
import csv
import db

with open('candidates.tsv') as f:
    rows = list(csv.DictReader(f, delimiter='\t'))
codes = {}
for row in rows:
    g = row['gtin']
    assert g.isdigit() and len(g) in (8, 12, 13, 14)
    assert sum(int(v) * (1 if i % 2 == 0 else 3) for i, v in enumerate(g[::-1])) % 10 == 0, g
    key = g.zfill(14)
    assert key not in codes
    codes[key] = row['id']
with db.connect() as conn:
    result = conn.execute("""
        select distinct lpad(trim(barcode),14,'0'),id from (
            select barcode, id from gold_products
            union all select barcode, gold_product_id from gold_product_barcodes
        ) b where lpad(trim(barcode),14,'0')=any(%s)
    """, (list(codes),)).fetchall()
print(len(codes), 'unique codes for', len(set(codes.values())), 'products')
for code, product in result:
    print(code, product, 'same' if codes[code] == str(product) else 'conflict')
assert not result, 'Review existing assignments before using these candidates'
