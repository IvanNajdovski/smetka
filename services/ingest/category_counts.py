"""How many listings each chain has in a category, today or since a date.

    uv run category_counts.py "Овошје и зеленчук"            # a department: chains x total
    uv run category_counts.py "Овошје и зеленчук" --by-sub   # chains x each subcategory
    uv run category_counts.py "Јаболка"                      # one subcategory
    uv run category_counts.py "Млечни производи" --since 2026-10-01
    uv run category_counts.py --list                         # departments and subcategories

Stores flagged `excluded_from_comparison` (Vero's Џамбо) are left out.
Counts listings (silver rows) the chain had on the day (default: the latest
parsed day) or on any day since --since. A chain listing one product twice
(loose and packed, two spellings) counts twice. Matches the Macedonian or
English category name, case-insensitive.
"""
import argparse
from datetime import date

import db


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("category", nargs="?", help="department or subcategory name (Macedonian or English)")
    ap.add_argument("--by-sub", action="store_true", help="one column per subcategory")
    ap.add_argument("--day", type=date.fromisoformat, help="this parsed day (default: the latest)")
    ap.add_argument("--since", type=date.fromisoformat, help="any day from this date on, instead of one day")
    ap.add_argument("--list", action="store_true", help="list departments and subcategories")
    args = ap.parse_args()

    with db.connect() as c:
        if args.list or not args.category:
            for dept, subs in c.execute("""
                select p.name, string_agg(s.name, ', ' order by s.name) from categories p
                join categories s on s.parent_id = p.id where p.parent_id is null group by p.name order by p.name"""):
                print(f"{dept}: {subs}")
            return

        cats = c.execute("""
            select c.id, c.name, p.name from categories c left join categories p on p.id = c.parent_id
            where lower(c.name) = lower(%(n)s) or lower(c.name_en) = lower(%(n)s)""", {"n": args.category}).fetchall()
        if not cats:
            raise SystemExit(f"no category named {args.category!r}; try --list")
        cat_id, name, parent = cats[0]
        # a department covers its subcategories (and rows filed on the department itself)
        subs = c.execute("select id, name from categories where parent_id = %s order by name", (cat_id,)).fetchall() \
            if parent is None else [(cat_id, name)]
        ids = [cat_id] + [s[0] for s in subs]

        if args.since:
            when, params = "r.last_seen >= %(since)s and exists (" \
                "select 1 from prices pp join price_stores ps on ps.price_id = pp.id " \
                "join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison " \
                "where pp.raw_product_id = r.id and ps.last_seen >= %(since)s)", {"since": args.since}
            label = f"listed any day since {args.since}"
        else:
            day = args.day or c.execute("select max(day) from store_days").fetchone()[0]
            when, params = "%(day)s between r.first_seen and r.last_seen and exists (" \
                "select 1 from prices pp join price_stores ps on ps.price_id = pp.id " \
                "join stores st on st.store_no = ps.store_no and not st.excluded_from_comparison " \
                "where pp.raw_product_id = r.id and %(day)s between ps.first_seen and ps.last_seen)", {"day": day}
            label = f"listed on {day}"

        rows = c.execute(f"""
            select ch.name, cat.name, count(*) from silver_products s
            join raw_products r on r.chain_id = s.chain_id and r.raw_string = s.raw_string
            join chains ch on ch.id = s.chain_id
            join categories cat on cat.id = s.category_id
            where s.category_id = any(%(ids)s) and {when}
            group by 1, 2""", {"ids": ids, **params}).fetchall()

    print(f"{name}{f' ({parent})' if parent else ''}: listings per chain, {label}\n")
    counts: dict[str, dict[str, int]] = {}
    for chain, cat, n in rows:
        counts.setdefault(chain, {})[cat] = n
    totals = {ch: sum(v.values()) for ch, v in counts.items()}
    if args.by_sub and parent is None:
        cols = [s for _, s in subs if any(s in v for v in counts.values())]
        width = max(len(ch) for ch in counts) if counts else 5
        print(f"{'chain':{width}}  {'total':>5}  " + "  ".join(cols))
        for ch in sorted(counts, key=totals.get, reverse=True):
            print(f"{ch:{width}}  {totals[ch]:>5}  " + "  ".join(f"{counts[ch].get(s, 0):>{len(s)}}" for s in cols))
    else:
        for ch in sorted(totals, key=totals.get, reverse=True):
            print(f"{ch:14} {totals[ch]:>6}")


if __name__ == "__main__":
    main()
