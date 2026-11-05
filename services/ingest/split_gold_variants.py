"""Split gold products holding two different listings from the same chain
(variants) — one gold product per variant. Dry run unless --apply."""
import json, sys, collections, random
from datetime import datetime, timezone
from pathlib import Path
import db
import build_gold_products as b

APPLY = "--apply" in sys.argv
with db.connect() as c:
    c.execute("select set_config('smetka.actor_id','9df8c26c-fcb8-4988-b061-c797610e0a92',false), set_config('smetka.actor_provider','',false), set_config('smetka.actor_model','',false)")
    rows = c.execute("""
      select l.id::text, l.gold_product_id::text, s.id::text, s.chain_id::text, ch.name, s.raw_string, s.canonical_name,
             s.brand_id, s.category_id, s.size_value, s.size_unit, s.unit_type, s.package_size, l.created_at, l.source, s.barcode
      from silver_products_gold_product l join silver_products s on s.id=l.silver_product_id join chains ch on ch.id=s.chain_id
      where l.gold_product_id in (select gold_product_id from silver_products_gold_product l2 join silver_products s2 on s2.id=l2.silver_product_id
                                   group by 1 having count(*) > count(distinct s2.chain_id))
      order by l.gold_product_id, l.created_at""").fetchall()
    by_gold = collections.defaultdict(list)
    for r in rows: by_gold[r[1]].append(r)
    plan = []
    for g, ms in by_gold.items():
        # two listings of one chain that share a barcode are one product
        # relisted (Montenegro's "ХАРИБО ... 100 ГР." and "... ГУМЕНИ
        # БОМБОНИ"), and a link set by hand is a person's call (2026-11-05)
        per_chain = collections.defaultdict(list)
        for m in ms: per_chain[m[3]].append(m)
        dup = [m for rows_ in per_chain.values() if len(rows_) > 1 for m in rows_]
        if any(m[14] == "manual" for m in dup):
            continue
        if all(len({m[15] for m in rows_}) == 1 and rows_[0][15] for rows_ in per_chain.values() if len(rows_) > 1):
            continue
        items = [b.SilverItem(id=m[0], chain_id=m[3], raw_string=m[5], category_id="", unit_type=None, size_value=None,
                              size_unit=None, package_size=1, brand_id=None, brand_raw=None, sale_type="") for m in ms]
        groups = b._split_same_chain(items)
        if len(groups) < 2: continue
        groups.sort(key=lambda grp: (len({i.chain_id for i in grp}), len(grp)), reverse=True)
        byid = {m[0]: m for m in ms}
        plan.append((g, [[byid[i.id] for i in grp] for grp in groups]))
    extra = sum(len(gs) - 1 for _, gs in plan)
    print(f"{len(plan)} gold products hold variants; {extra} new gold products would be split off")
    if not APPLY:
        random.seed(5)
        for g, gs in random.sample(plan, min(12, len(plan))):
            print("  KEEP:", " ¦ ".join(f"{m[4]}:{m[5]}" for m in gs[0])[:120])
            for grp in gs[1:]: print("   NEW:", " ¦ ".join(f"{m[4]}:{m[5]}" for m in grp)[:120])
        sys.exit()
    log = []
    for g, gs in plan:
        for grp in gs[1:]:
            first = grp[0]
            new_id = c.execute("""insert into gold_products (brand_id, category_id, size_value, size_unit, unit_type, package_size, canonical_name)
                                  values (%s,%s,%s,%s,%s,%s,%s) returning id::text""", (first[7], first[8], first[9], first[10], first[11], first[12], first[6])).fetchone()[0]
            c.execute("update silver_products_gold_product set gold_product_id=%s, source='manual' where id = any(%s::uuid[])", (new_id, [m[0] for m in grp]))
            log.append({"from_gold": g, "new_gold": new_id, "rows": [m[5] for m in grp]})
    b.fill_gold_english(c, [l["new_gold"] for l in log])  # the insert copies only the Macedonian name
    c.commit()
out = Path(__file__).resolve().parents[2] / 'data' / 'logs' / f"gold_variants_split_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
out.write_text(json.dumps(log, ensure_ascii=False, indent=1)); print("split", len(log), "log", out)
