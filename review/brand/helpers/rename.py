"""Rename a brand's gold products from a TSV (id8 <tab> mk rest <tab> en rest).
The brand's names are prefixed: '<MK PREFIX> ' + mk, '<EN PREFIX> ' + en.
Usage (from services/ingest): PYTHONPATH=. uv run python ../../review/brand/helpers/rename.py <tsv> "<Brand EN>" "<MK PREFIX>" "<EN PREFIX>"
Prints how many rows changed; compare with the TSV's line count."""
import sys, db
tsv, brand, mk_p, en_p = sys.argv[1:]
rows = [l.rstrip('\n').split('\t') for l in open(tsv) if l.strip()]
with db.connect() as c:
    cur = c.cursor(); n = 0
    for k, mk, en in rows:
        cur.execute("""update gold_products set canonical_name=%s, canonical_name_en=%s
            where left(id::text,8)=%s and brand_id=(select id from brands where canonical_name_en=%s)""",
                    (f'{mk_p} {mk}', f'{en_p} {en}', k, brand))
        n += cur.rowcount
    c.commit()
print(n, 'of', len(rows), 'renamed')
