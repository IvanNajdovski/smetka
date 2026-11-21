"""Fetch label data (ingredients, allergens, nutrition, diet ticks) from
gs1katalog.mk, the MK barcode registry, into product_label_data.

Only Macedonian barcodes (prefix 531). One request at a time with a pause;
a barcode already fetched (found or not) is skipped unless --refetch.

    uv run fetch_gs1_labels.py --min-chains 3 [--limit N] [--delay 1.5]
"""

from __future__ import annotations

import argparse
import html
import json
import re
import time

import httpx

import db

URL = 'https://www.gs1katalog.mk/Katalog/GTINPrikaz.aspx?GTIN={}'
SOURCE = 'gs1_mk'
NUTRIENTS = [  # (label prefix on the page, key)
    ('Енергетска', 'energy_kcal'), ('Заситени', 'saturated_fat'), ('Масти', 'fat'),
    ('Шеќер', 'sugars'), ('Јаглехидрати', 'carbs'), ('Влакна', 'fibre'), ('Протеини', 'protein'),
    ('Сол', 'salt'),
]


def _text(s: str) -> str:
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


def _table(page: str, table_id: str) -> list[list[str]]:
    m = re.search(rf'id="{table_id}"(.*?)</table>', page, re.S)
    if not m:
        return []
    return [[_text(c) for c in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', row, re.S)]
            for row in re.findall(r'<tr[^>]*>(.*?)</tr>', m.group(1), re.S)]


def _number(s: str, want_kcal: bool = False) -> float | None:
    s = s.replace(',', '.')
    if want_kcal:
        m = re.search(r'([\d.]+)\s*kcal', s, re.I) or re.search(r'/\s*([\d.]+)', s)
        if not m:
            return None
        return float(m.group(1))
    m = re.search(r'[\d.]+', s)
    try:
        return float(m.group(0)) if m else None
    except ValueError:
        return None


def parse(page: str) -> dict | None:
    """The page's data, or None when the barcode isn't in the catalogue."""
    if 'MainContent_lblPrikazGTIN' not in page:
        return None
    fields = {}
    for sid, body in re.findall(r'<span id="MainContent_(\w+)"[^>]*>(.*?)</span>', page, re.S):
        t = _text(body)
        if t:
            fields[sid] = t
    for cid, attrs in re.findall(r'<input id="MainContent_(chk\w+)"([^>]*)>', page):
        fields[cid] = 'checked' in attrs
    tables = {t: _table(page, f'MainContent_{t}') for t in
              ('gwDescription', 'gwUsageInformation', 'gwIngredients', 'gwNutrition')}
    fields['tables'] = tables
    alg = re.search(r'id="MainContent_ddlAllergen"(.*?)</table>', page, re.S)
    allergens = [_text(li) for li in re.findall(r'<li>(.*?)</li>', alg.group(1), re.S)] if alg else []
    fields['allergens'] = allergens

    ingredients, lang = None, None
    rows = [r for r in tables['gwIngredients'][1:] if r and r[0]]
    if rows:
        best = next((r for r in rows if len(r) > 1 and r[1] == 'македонски'), rows[0])
        ingredients, lang = best[0], ('mk' if len(best) > 1 and best[1] == 'македонски' else None)

    nutrition = {}
    for row in tables['gwNutrition'][1:]:
        if len(row) < 2 or not row[1]:
            continue
        for prefix, key in NUTRIENTS:
            if row[0].startswith(prefix) and key not in nutrition:
                v = _number(row[1], want_kcal=key == 'energy_kcal')
                if v is not None:
                    nutrition[key] = v
                break
    return {'ingredients_text': ingredients, 'ingredients_lang': lang,
            'allergens_text': '; '.join(allergens) or None,
            'nutrition': nutrition or None, 'fields': fields}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--min-chains', type=int, default=3)
    ap.add_argument('--limit', type=int)
    ap.add_argument('--delay', type=float, default=1.5)
    ap.add_argument('--refetch', action='store_true')
    args = ap.parse_args()
    with db.connect() as conn, conn.cursor() as cur:
        cur.execute(
            """with g as (select g.id, (select count(distinct s.chain_id) from silver_products_gold_product l
                          join silver_products s on s.id = l.silver_product_id where l.gold_product_id = g.id) n
                          from gold_products g)
               select b.barcode, max(g.n) n from gold_product_barcodes b join g on g.id = b.gold_product_id
               where g.n >= %s and b.barcode ~ '^0*531'
                 and (%s or not exists (select 1 from product_label_data d
                                        where d.barcode = b.barcode and d.source = %s))
               group by 1 order by 2 desc, 1""", (args.min_chains, args.refetch, SOURCE))
        todo = [r[0] for r in cur.fetchall()][: args.limit]
        print(f'{len(todo)} barcodes to fetch', flush=True)
        found = errors = 0
        with httpx.Client(headers={'User-Agent': 'Mozilla/5.0'}, timeout=30, follow_redirects=True) as http:
            for i, bc in enumerate(todo, 1):
                url = URL.format(bc.zfill(14))
                try:
                    r = http.get(url)
                    r.raise_for_status()
                    data = parse(r.text)
                except (httpx.HTTPError, ValueError) as e:
                    errors += 1
                    print(f'  {bc}: {e}', flush=True)
                    if errors >= 10 and errors > i // 5:
                        raise SystemExit('too many errors, stopping')
                    time.sleep(args.delay * 4)
                    continue
                found += data is not None
                d = data or {}
                cur.execute(
                    """insert into product_label_data (barcode, source, source_url, found, ingredients_text,
                           ingredients_lang, allergens_text, nutrition, fields)
                       values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                       on conflict (barcode, source) do update set source_url = excluded.source_url,
                         found = excluded.found, ingredients_text = excluded.ingredients_text,
                         ingredients_lang = excluded.ingredients_lang, allergens_text = excluded.allergens_text,
                         nutrition = excluded.nutrition, fields = excluded.fields, fetched_at = now()""",
                    (bc, SOURCE, url, data is not None, d.get('ingredients_text'), d.get('ingredients_lang'),
                     d.get('allergens_text'), json.dumps(d['nutrition']) if d.get('nutrition') else None,
                     json.dumps(d['fields'], ensure_ascii=False) if d.get('fields') else None))
                conn.commit()
                if i % 50 == 0:
                    print(f'{i}/{len(todo)} fetched, {found} in catalogue', flush=True)
                time.sleep(args.delay)
        print(f'done: {len(todo)} fetched, {found} in catalogue, {errors} errors')


if __name__ == '__main__':
    main()
