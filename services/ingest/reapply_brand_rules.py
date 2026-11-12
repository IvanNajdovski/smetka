"""Re-apply brand_rules.BRAND_RULES to rows that ALREADY have a brand.

The rules normally run only when a row gets its brand (build_silver_products.py,
backfill_silver_brands.py). After adding a rule, rows branded earlier still
carry the old, ambiguous brand — this finds them and moves them.

For every rule's `from` brand, each of its silver rows is passed through
apply_brand_rules(); rows whose brand would change are moved. A gold product
follows only when all its member rows then agree on the brand (same as
move_products.py for categories). Moved rows get their canonical_name rebuilt,
since a name starts with its brand.

    uv run python reapply_brand_rules.py            # dry run: what would move
    uv run python reapply_brand_rules.py --apply
"""

import argparse
import collections
import json
from datetime import datetime, timezone
from pathlib import Path

import db
from brand_rules import BRAND_RULES, apply_brand_rules
from build_catalog import build_canonical_name

SYSTEM_ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="move the rows (default: dry run)")
    args = ap.parse_args()

    with db.connect() as conn:
        conn.execute(
            "select set_config('smetka.actor_id', %s, false), set_config('smetka.actor_provider','',false), "
            "set_config('smetka.actor_model','',false)",
            (SYSTEM_ACTOR,),
        )
        from_names = sorted({frm for frm, _, _ in BRAND_RULES})
        rows = conn.execute(
            """select s.id, s.raw_string, s.brand_id, b.canonical_name_en, s.brand_raw, s.variant,
                      s.packaging, s.size_value, s.size_unit, s.package_size
               from silver_products s join brands b on b.id = s.brand_id
               where b.canonical_name_en = any(%s)""",
            (from_names,),
        ).fetchall()
        missing = [n for n in from_names if not conn.execute(
            "select 1 from brands where canonical_name_en = %s", (n,)).fetchone()]
        if missing:
            print(f"warning: rule brand(s) not found by canonical_name_en: {missing}")

        changes = []
        for sid, raw, bid, from_en, brand_raw, variant, packaging, sv, su, ps in rows:
            new_bid = apply_brand_rules(conn, raw, str(bid))
            if new_bid != str(bid):  # None: a rule says the text is no brand here
                changes.append((str(sid), raw, str(bid), new_bid, brand_raw, variant, packaging, sv, su, ps))

        names = {str(i): n for i, n in conn.execute("select id, canonical_name from brands where id = any(%s)",
                                                   (list({c[2] for c in changes} | {c[3] for c in changes if c[3]}),))}
        names[None] = None
        per_rule = collections.Counter((names[c[2]], names[c[3]] or "(no brand)") for c in changes)
        print(f"{len(rows)} row(s) under {len(from_names)} rule brand(s); {len(changes)} would move")
        for (frm, to), n in per_rule.most_common():
            print(f"  {frm} -> {to}: {n}")
        for c in changes[:30]:
            print(f"    {c[1][:60]:60} {names[c[2]]} -> {names[c[3]] or '(no brand)'}")
        if not args.apply or not changes:
            return

        with conn.cursor() as cur:
            for sid, raw, old, new, brand_raw, variant, packaging, sv, su, ps in changes:
                name = build_canonical_name(names[new], variant, packaging, sv, su, ps or 1,
                                            raw_string=raw, brand_words=[brand_raw or ""])
                cur.execute("update silver_products set brand_id = %s, brand_status = %s, canonical_name = %s "
                            "where id = %s", (new, "matched" if new else "unbranded", name, sid))
            # gold follows only when every member row now agrees
            cur.execute(
                """update gold_products gp set brand_id = x.bid from (
                     select l.gold_product_id gid, min(s.brand_id::text)::uuid bid
                     from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                     where l.gold_product_id in (select gold_product_id from silver_products_gold_product
                                                 where silver_product_id::text = any(%s))
                     group by 1 having count(distinct s.brand_id) = 1 and count(*) = count(s.brand_id)) x
                   where gp.id = x.gid and gp.brand_id is distinct from x.bid""",
                ([c[0] for c in changes],),
            )
            gold = cur.rowcount
            # a rule that drops the brand: gold loses it once no member has one
            cur.execute(
                """update gold_products gp set brand_id = null where gp.brand_id is not null
                   and gp.id in (select gold_product_id from silver_products_gold_product where silver_product_id::text = any(%s))
                   and not exists (select 1 from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                                   where l.gold_product_id = gp.id and s.brand_id is not null)""",
                ([c[0] for c in changes if not c[3]],),
            )
            gold += cur.rowcount
        conn.commit()

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log = LOG_DIR / f"brand_rules_reapplied_{stamp}.json"
    log.write_text(json.dumps([{"id": c[0], "raw": c[1], "from": names[c[2]], "to": names[c[3]]} for c in changes],
                              ensure_ascii=False, indent=1))
    print(f"moved {len(changes)} row(s), {gold} gold product(s) followed; log {log}")


if __name__ == "__main__":
    main()
