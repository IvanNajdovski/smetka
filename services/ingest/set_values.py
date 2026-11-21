"""Fill set_kind ('gift' | 'bundle' | null, see sets.py) on silver_products
and gold_products from the raw text. A gold product is 'gift' when any member
is, else 'bundle' when any member is: chains print the same set differently,
and one member that names its free cup is enough. run_gold_daily.sh runs this
before flag_gold_sizes.py, which leaves bundles out of the per-unit checks.

    uv run python set_values.py            # dry run: counts
    uv run python set_values.py --apply
"""

import argparse

import db
from sets import set_kind


def sync(conn) -> tuple[int, int]:
    """Update both tables; returns (silver rows changed, gold rows changed)."""
    rows = conn.execute(
        r"""select id::text, raw_string, set_kind from silver_products
            where raw_string ~ '[+&]' or set_kind is not null""").fetchall()
    changes = [(new, sid) for sid, raw, old in rows if (new := set_kind(raw)) != old]
    with conn.cursor() as cur:
        cur.executemany("update silver_products set set_kind = %s where id = %s::uuid", changes)
        cur.execute(
            """with m as (
                 select g.id gid,
                        case when bool_or(s.set_kind = 'gift') then 'gift'
                             when bool_or(s.set_kind = 'bundle') then 'bundle' end kind
                 from gold_products g
                 left join silver_products_gold_product l on l.gold_product_id = g.id
                 left join silver_products s on s.id = l.silver_product_id
                 group by g.id)
               update gold_products g set set_kind = m.kind from m
               where m.gid = g.id and g.set_kind is distinct from m.kind""")
        gold = cur.rowcount
    return len(changes), gold


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    with db.connect() as conn:
        silver, gold = sync(conn)
        print(f"silver: {silver} changed; gold: {gold} changed")
        for table in ("silver_products", "gold_products"):
            counts = conn.execute(f"select set_kind, count(*) from {table} where set_kind is not null group by 1 order by 1").fetchall()
            print(f"{table}: {dict(counts)}")
        if args.apply:
            conn.commit()
            print("written")
        else:
            conn.rollback()


if __name__ == "__main__":
    main()
