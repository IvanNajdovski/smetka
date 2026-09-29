"""Move specific silver products to a category by hand — for corrections an
admin points out one at a time ("this is shoe polish", "these are Easter
decorations"). Added 2026-09-27 after finding that fixing silver alone left
the linked gold product (what the app shows) in the old category.

For each matched silver product it:
- sets silver_products.category_id (non-food departments: pass the
  department itself, the scope rule — see categorize.OUT_OF_SCOPE_MAIN_CATEGORIES);
- sets the linked gold product's category to --gold-to (defaults to --to) when
  every silver member of that gold product now agrees;
- closes the product's pending category_review_candidates (approved if the
  suggestion matches, rejected otherwise).
Changes are recorded as made by --as (an app user's email).

Run:
    uv run move_products.py --to "Бои за јајца" --name "КОМПЛЕТ КРИСТАЛИ ЗА 10 ЈАЈЦА" --dry-run
    uv run move_products.py --to "Мебел и декор за дом" --gold-to "Велигденска декорација" --like "%СЕТ ЈАЈЦА%VD-%"
"""

import argparse

import db


def category_id(conn, name: str) -> str:
    rows = conn.execute("select id::text from categories where name = %s", (name,)).fetchall()
    if len(rows) != 1:
        raise SystemExit(f"category {name!r} matches {len(rows)} rows")
    return rows[0][0]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--to", required=True, help="target category name (a department for non-food)")
    ap.add_argument("--gold-to", help="gold category if different (e.g. a subcategory inside a non-food department)")
    ap.add_argument("--name", action="append", default=[], help="exact raw_string (repeatable)")
    ap.add_argument("--like", action="append", default=[], help="ILIKE pattern on raw_string (repeatable)")
    ap.add_argument("--names-file", help="file with one exact raw_string per line")
    ap.add_argument("--as", dest="as_email", default="test@example.com")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if args.names_file:
        args.name += [l.rstrip("\n") for l in open(args.names_file, encoding="utf-8") if l.strip()]
    if not args.name and not args.like:
        ap.error("give --name and/or --like")

    with db.connect() as conn:
        target = category_id(conn, args.to)
        gold_target = category_id(conn, args.gold_to) if args.gold_to else target
        user = conn.execute("select id::text from app_users where email = %s", (args.as_email,)).fetchone()[0]
        conn.execute("select set_config('smetka.actor_id', %s, false), set_config('smetka.actor_provider', '', false),"
                     " set_config('smetka.actor_model', '', false)", (user,))
        rows = conn.execute(
            """select sp.id::text, sp.raw_string, coalesce(c.name, '-') from silver_products sp
               left join categories c on c.id = sp.category_id
               where sp.raw_string = any(%s::text[]) or sp.raw_string ilike any(%s::text[])""",
            (args.name, args.like),
        ).fetchall()
        for _, raw, cur in rows:
            print(f"  {raw[:55]:56} from {cur}")
        ids = [r[0] for r in rows]
        if not ids:
            print("nothing matched")
            return

        conn.execute("update silver_products set category_id = %s where id::text = any(%s)", (target, ids))
        gold = conn.execute(
            """update gold_products g set category_id = %s
               where g.id in (select gold_product_id from silver_products_gold_product where silver_product_id::text = any(%s))
                 and not exists (select 1 from silver_products_gold_product l join silver_products sp on sp.id = l.silver_product_id
                                 where l.gold_product_id = g.id and sp.category_id is distinct from %s)""",
            (gold_target, ids, target),
        ).rowcount
        reviews = conn.execute(
            """update category_review_candidates
               set status = (case when suggested_category_id = %s then 'approved' else 'rejected' end)::merge_candidate_status,
                   reviewed_by = %s, reviewed_at = now()
               where status = 'pending' and product_id::text = any(%s)""",
            (target, user, ids),
        ).rowcount
        print(f"{len(ids)} silver moved to {args.to!r}, {gold} gold updated, {reviews} review item(s) closed")
        if args.dry_run:
            conn.rollback()
            print("dry run — rolled back")
        else:
            conn.commit()


if __name__ == "__main__":
    main()
