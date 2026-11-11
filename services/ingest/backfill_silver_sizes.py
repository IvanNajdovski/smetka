"""Give silver rows with no size the one normalize.parse_size() reads now
(2026-11-07), and gold products with no size the one all their sized
members agree on. No model calls. Dry run unless --apply.

Silver only learns its size when it is built, so a parser fix reaches old
rows only through this. It reads the same text the build reads
(build_silver_products.product_text) and writes size_value, size_unit,
unit_type and package_size only where size_value is still empty; names are
left alone. A gold product gets a size only when every member that has
one agrees on value, unit and pack count.

    uv run python backfill_silver_sizes.py            # counts + samples, plan in data/logs
    uv run python backfill_silver_sizes.py --apply
"""
import argparse
import collections
import json
import random
from datetime import datetime, timezone
from pathlib import Path

import db
import normalize
from build_silver_products import product_text
from categorize import out_of_scope_main_ids

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def silver_sizes(conn) -> list[dict]:
    rows = conn.execute(
        """select s.id::text, c.slug, s.raw_string,
                  (select r.description from raw_products r
                   where r.chain_id = s.chain_id and r.raw_string = s.raw_string) as description
           from silver_products s join chains c on c.id = s.chain_id
           left join categories cat on cat.id = s.category_id
           where s.size_value is null
             -- in scope only: model codes on clothing and bedding read as
             -- pack counts ("HULAHOPKI ERSA-508/1" is not 508 pieces)
             and not (coalesce(s.category_id::text, '') = any(%(oos)s) or coalesce(cat.parent_id::text, '') = any(%(oos)s))""",
        {"oos": list(out_of_scope_main_ids(conn))}).fetchall()
    out = []
    for sid, slug, raw, desc in rows:
        size = normalize.parse_size(product_text(slug, raw, desc))
        # a count of 500+ is a model code read as "N/1" ("NOKTARICA 1052/1")
        if size and size.value > 0 and not (size.unit == "count" and size.value >= 500):
            out.append({"id": sid, "chain": slug, "raw": raw, "value": size.value, "unit": size.unit,
                        "unit_type": size.unit_type, "pack": size.package_count or 1})
    return out


GOLD_AGREED = """
    select g.id::text, g.canonical_name, min(s.size_value), min(s.size_unit), min(s.unit_type::text), min(s.package_size)
    from gold_products g
    join silver_products_gold_product l on l.gold_product_id = g.id
    join silver_products s on s.id = l.silver_product_id
    where g.size_value is null and s.size_value > 0
    group by g.id, g.canonical_name
    having count(distinct (s.size_value, s.size_unit, s.package_size)) = 1"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    with db.connect() as conn:
        silver = silver_sizes(conn)
        print(f"silver: {len(silver)} row(s) without a size get one")
        for (chain, unit), n in collections.Counter((r["chain"], r["unit"]) for r in silver).most_common(15):
            print(f"  {chain:11} {unit:6} {n}")
        random.seed(11)
        for r in random.sample(silver, min(25, len(silver))):
            print(f"  {r['raw'][:50]:50} -> {r['value']:g} {r['unit']}" + (f" x{r['pack']}" if r["pack"] > 1 else ""))

        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        plan = LOG_DIR / f"backfill_silver_sizes_{'applied' if args.apply else 'plan'}_{stamp}.json"
        if args.apply:
            with conn.cursor() as cur:
                cur.executemany(
                    """update silver_products set size_value = %s, size_unit = %s, unit_type = %s::product_unit_type,
                              package_size = %s
                       where id = %s and size_value is null""",
                    [(r["value"], r["unit"], r["unit_type"], r["pack"], r["id"]) for r in silver])
            conn.commit()

        # gold after silver: an applied run lets the new silver sizes through
        gold = conn.execute(GOLD_AGREED).fetchall()
        print(f"gold: {len(gold)} product(s) without a size get their members' agreed size"
              + ("" if args.apply else " (counted before the silver sizes above are written)"))
        for gid, name, value, unit, _ut, pack in random.sample(gold, min(10, len(gold))):
            print(f"  {name[:50]:50} -> {value:g} {unit}" + (f" x{pack}" if pack and pack > 1 else ""))
        if args.apply:
            conn.execute(
                f"""update gold_products g set size_value = a.v, size_unit = a.u, unit_type = a.t::product_unit_type,
                           package_size = a.p
                    from ({GOLD_AGREED}) as a(id, name, v, u, t, p)
                    where g.id = a.id::uuid and g.size_value is null""")
            conn.commit()
        plan.write_text(json.dumps({"silver": silver, "gold": [list(map(str, g)) for g in gold]},
                                   ensure_ascii=False, indent=1))
        print(f"plan: {plan}")


if __name__ == "__main__":
    main()
