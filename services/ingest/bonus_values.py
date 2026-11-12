"""Fill bonus_value (a bonus pack's free extra, in the row's size_unit) on
silver_products and gold_products. size_value already holds the total
("500мл + 250мл ГРАТИС" = 750); bonus_value is the 250.

The parser is the only source: a silver row gets the bonus parse_size()
reads from its raw text while its stored size is still that total, else
null (a size changed by hand clears it on the next run). A gold product
gets its members' bonus when every member has the same size and bonus.
run_gold_daily.sh runs this before flag_gold_sizes.py.

    uv run python bonus_values.py            # dry run: counts
    uv run python bonus_values.py --apply
"""

import argparse

import db
from normalize import parse_size


def silver_bonus(raw: str, value, unit, pack) -> float | None:
    """The bonus parse_size reads, when the stored size is its total."""
    ps = parse_size(raw)
    if not ps or not ps.bonus or value is None or ps.unit != unit or (ps.package_count or 1) != (pack or 1):
        return None
    return ps.bonus if abs(ps.value - float(value)) < 1e-6 else None


def sync(conn) -> tuple[int, int]:
    """Update both tables; returns (silver rows changed, gold rows changed)."""
    rows = conn.execute(
        r"""select id::text, raw_string, size_value, size_unit, package_size, bonus_value from silver_products
            where raw_string ~ '\+' or bonus_value is not null""").fetchall()
    changes = []
    for sid, raw, value, unit, pack, old in rows:
        new = silver_bonus(raw, value, unit, pack)
        if (None if old is None else float(old)) != new:
            changes.append((new, sid))
    with conn.cursor() as cur:
        cur.executemany("update silver_products set bonus_value = %s where id = %s::uuid", changes)
        cur.execute(
            """with m as (
                 select l.gold_product_id gid,
                        case when count(distinct (s.size_value, s.bonus_value)) = 1 then max(s.bonus_value) end bonus
                 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                 group by 1)
               update gold_products g set bonus_value = m.bonus from m
               where m.gid = g.id and g.bonus_value is distinct from m.bonus
                 and (m.bonus is null or g.size_value is not distinct from
                      (select min(s.size_value) from silver_products s join silver_products_gold_product l
                       on l.silver_product_id = s.id where l.gold_product_id = g.id))""")
        gold = cur.rowcount
    return len(changes), gold


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    with db.connect() as conn:
        silver, gold = sync(conn)
        print(f"silver: {silver} changed; gold: {gold} changed")
        totals = conn.execute(
            "select (select count(*) from silver_products where bonus_value is not null), "
            "(select count(*) from gold_products where bonus_value is not null)").fetchone()
        print(f"with a bonus now: {totals[0]} silver, {totals[1]} gold")
        if args.apply:
            conn.commit()
            print("written")
        else:
            conn.rollback()


if __name__ == "__main__":
    main()
