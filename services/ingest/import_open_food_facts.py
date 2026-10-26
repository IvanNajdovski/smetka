"""Product data from Open Food Facts' bulk export, matched by barcode.

Open Food Facts asks anyone fetching more than a few hundred products to use
its nightly export instead of the API (15 product reads a minute). This reads
the Parquet export (Hugging Face `openfoodfacts/product-database`,
`food.parquet`, ~8 GB, ~4.8M products) with DuckDB and writes one
`product_data` row per barcode we know (source `open_food_facts`).

Barcodes come from `silver_products.barcode`, `silver_products_staging.barcode`
and `price_observations.barcode` (Montenegro prints one on every listing).
Codes are compared without leading zeros (an EAN-13 and its UPC-12 differ by
one). Nutrients are per 100 g/ml; the front image URL is built the way OFF
serves it: images/products/<3>/<3>/<3>/<rest>/<front_xx>.<rev>.400.jpg.

The data is under the Open Database License, product photos under CC BY-SA:
the app has to credit Open Food Facts wherever it shows them.

Download (re-download every week or two to refresh):
    curl -L -o ../../data/openfoodfacts/food.parquet \
      "https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet?download=true"
Run:
    uv run import_open_food_facts.py            # dry run: counts and samples
    uv run import_open_food_facts.py --apply
"""

import argparse
from datetime import datetime, timezone
from pathlib import Path

import duckdb
from psycopg.types.json import Jsonb

import db

PARQUET = Path(__file__).resolve().parents[2] / "data" / "openfoodfacts" / "food.parquet"
NUTRIENTS = {"energy-kcal": "energy_kcal", "fat": "fat", "saturated-fat": "saturated_fat",
             "carbohydrates": "carbohydrates", "sugars": "sugars", "fiber": "fiber",
             "proteins": "proteins", "salt": "salt"}
NAME_LANGS = ("mk", "main", "en", "sr", "hr", "bg")


def our_barcodes(conn) -> set[str]:
    rows = conn.execute("""
        select barcode from silver_products where barcode is not null
        union select barcode from silver_products_staging where barcode is not null
        union select distinct barcode from price_observations where barcode is not null""").fetchall()
    return {r[0].strip() for r in rows if r[0] and r[0].strip().isdigit() and len(r[0].strip()) >= 8}


def pick_text(entries, langs=NAME_LANGS) -> str | None:
    by_lang = {e["lang"]: e["text"] for e in entries or [] if e and e.get("text")}
    for lang in langs:
        if by_lang.get(lang):
            return by_lang[lang].strip()
    return next(iter(by_lang.values()), None)


def front_image(code: str, images) -> str | None:
    fronts = [i for i in images or [] if i and (i.get("key") or "").startswith("front_") and i.get("rev")]
    if not fronts:
        return None
    best = next((i for lang in ("mk", "en", "sr", "hr") for i in fronts if i["key"] == f"front_{lang}"), fronts[0])
    folder = code if len(code) <= 8 else f"{code[:3]}/{code[3:6]}/{code[6:9]}/{code[9:]}"
    return f"https://images.openfoodfacts.org/images/products/{folder}/{best['key']}.{best['rev']}.400.jpg"


def to_row(rec: dict, our_code: str) -> dict:
    nut = {NUTRIENTS[n["name"]]: n["100g"] for n in rec["nutriments"] or []
           if n and n.get("name") in NUTRIENTS and n.get("100g") is not None}
    grade = (rec["nutriscore_grade"] or "").lower()
    return {
        "barcode": our_code,
        "source_last_modified": datetime.fromtimestamp(rec["last_modified_t"], timezone.utc) if rec["last_modified_t"] else None,
        "product_name": (pick_text(rec["product_name"]) or "")[:400] or None,
        "brands": (rec["brands"] or "")[:400] or None,
        "quantity": (rec["quantity"] or "")[:100] or None,
        **{col: nut.get(col) for col in NUTRIENTS.values()},
        "nova_group": rec["nova_group"],
        "nutriscore_grade": grade if grade in ("a", "b", "c", "d", "e") else None,
        "allergens": rec["allergens_tags"] or None,
        "ingredients_text": pick_text(rec["ingredients_text"]),
        "image_url": front_image(rec["code"], rec["images"]),
        "raw": {"code": rec["code"], "countries": rec["countries_tags"]},
    }


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--parquet", type=Path, default=PARQUET)
    a = ap.parse_args()

    with db.connect("open-food-facts") as conn:
        ours = our_barcodes(conn)
        by_key = {b.lstrip("0"): b for b in ours}
        duck = duckdb.connect()
        duck.execute("create temp table want(k varchar)")
        duck.executemany("insert into want values (?)", [(k,) for k in by_key])
        cur = duck.execute(f"""
            select code, product_name, brands, quantity, nutriments, nova_group, nutriscore_grade,
                   allergens_tags, ingredients_text, images, last_modified_t, countries_tags
            from read_parquet('{a.parquet}') p join want w on ltrim(p.code, '0') = w.k""")
        cols = [d[0] for d in cur.description]
        rows = [to_row(dict(zip(cols, r)), by_key[r[0].lstrip("0")]) for r in cur.fetchall()]

        print(f"{len(ours)} of our barcodes, {len(rows)} found in Open Food Facts "
              f"({len(rows) / max(1, len(ours)):.0%}); with image {sum(1 for r in rows if r['image_url'])}, "
              f"kcal {sum(1 for r in rows if r['energy_kcal'] is not None)}, "
              f"Nutri-Score {sum(1 for r in rows if r['nutriscore_grade'])}, NOVA {sum(1 for r in rows if r['nova_group'])}")
        for r in rows[:5]:
            print("  ", r["barcode"], r["product_name"], "|", r["brands"], "|", r["energy_kcal"], "kcal |", r["image_url"])
        if not a.apply:
            print("dry run")
            return
        cols_sql = ["barcode", "source", "fetched_at", *[k for k in rows[0] if k != "barcode"]] if rows else []
        with conn.cursor() as c:
            for r in rows:
                vals = {**r, "raw": Jsonb(r["raw"])}
                c.execute(f"""
                    insert into product_data ({", ".join(cols_sql)})
                    values (%(barcode)s, 'open_food_facts', now(), {", ".join(f"%({k})s" for k in cols_sql[3:])})
                    on conflict (barcode, source) do update set fetched_at = now(),
                      {", ".join(f"{k} = excluded.{k}" for k in cols_sql[3:])}""", vals)
        conn.commit()
        print(f"wrote {len(rows)} product_data rows")


if __name__ == "__main__":
    main()
