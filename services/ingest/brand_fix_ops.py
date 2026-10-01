"""Brand clean-up ops from a JSON list (2026-09-30), brands named by
canonical_name:

    PYTHONPATH=. uv run python brand_fix_ops.py ops.json

    ["move", FROM, REGEX, TO]          rows of FROM whose raw_string matches REGEX -> TO
    ["merge", FROM, INTO]              rows, aliases and gold of FROM -> INTO, FROM deleted.
                                       Refuses when FROM has a website_url...
    ["merge", FROM, INTO, "ok-url"]    ...unless the user approved it (INTO keeps or
                                       inherits the URL). Always check rows first.
    ["rename", BRAND, NAME, NAME_EN]
    ["alias", BRAND, RAW, TO|null]     move one alias to TO, or drop it

Gold follows when all its members agree. Logs to data/logs; touched brand
names go to ops.json.touched for `rebuild_silver_names.py --brand`. Prefer
`--stale` + `cyrillize_spar_names.py --apply` after a run (see CLAUDE.md).
"""
import json, sys
from datetime import datetime, timezone
from pathlib import Path
import db

OPS = json.loads(Path(sys.argv[1]).read_text())
log = []
with db.connect() as c:
    c.execute("select set_config('smetka.actor_id','9df8c26c-fcb8-4988-b061-c797610e0a92',false), set_config('smetka.actor_provider','',false), set_config('smetka.actor_model','',false)")
    bid = lambda name: c.execute("select id from brands where canonical_name=%s", (name,)).fetchone()[0]
    touched = set()
    for op in OPS:
        kind = op[0]
        if kind == "move":
            _, fr, rx, to = op
            f, t = bid(fr), bid(to)
            rows = c.execute("update silver_products set brand_id=%s, brand_status='matched' where brand_id=%s and raw_string ~* %s returning raw_string", (t, f, rx)).fetchall()
            touched.add(t); log.append({"op": op, "rows": [r for (r,) in rows]})
            print(f"move {fr} -> {to}: {len(rows)}  e.g. {[r for (r,) in rows[:2]]}")
        elif kind == "merge":
            fr, into = op[1], op[2]
            f, t = bid(fr), bid(into)
            url = c.execute("select website_url from brands where id=%s", (f,)).fetchone()[0]
            assert not url or len(op) > 3, f"{fr} has a website — not merging"
            if url: c.execute("update brands set website_url=coalesce(nullif(website_url,''), %s) where id=%s", (url, t))
            n = c.execute("update silver_products set brand_id=%s where brand_id=%s", (t, f)).rowcount
            c.execute("update silver_products_staging set brand_id=%s where brand_id=%s", (t, f))
            c.execute("update gold_products set brand_id=%s where brand_id=%s", (t, f))
            c.execute("delete from brand_aliases a where brand_id=%s and exists (select 1 from brand_aliases b where b.brand_id=%s and b.raw_text=a.raw_text)", (f, t))
            c.execute("update brand_aliases set brand_id=%s where brand_id=%s", (t, f))
            c.execute("update brand_aliases_staging set brand_id=%s where brand_id=%s", (t, f))
            c.execute("delete from brands where id=%s", (f,))
            touched.add(t); log.append({"op": op, "rows": n})
            print(f"merge {fr} -> {into}: {n} rows")
        elif kind == "rename":
            _, b, cn, en = op
            c.execute("update brands set canonical_name=%s, canonical_name_en=%s where id=%s", (cn, en, bid(b)))
            touched.add(bid(cn)); log.append({"op": op}); print(f"rename {b} -> {cn} / {en}")
        elif kind == "alias":
            _, b, raw, to = op
            if to:
                n = c.execute("update brand_aliases set brand_id=%s where brand_id=%s and raw_text=%s", (bid(to), bid(b), raw)).rowcount
            else:
                n = c.execute("delete from brand_aliases where brand_id=%s and raw_text=%s", (bid(b), raw)).rowcount
            log.append({"op": op, "n": n}); print(f"alias {raw!r} {b} -> {to}: {n}")
    g = c.execute("""update gold_products gp set brand_id=x.b from (
        select l.gold_product_id g, min(s.brand_id::text)::uuid b from silver_products_gold_product l join silver_products s on s.id=l.silver_product_id
        group by 1 having count(distinct s.brand_id)=1 and count(*)=count(s.brand_id)) x
        where gp.id=x.g and gp.brand_id is distinct from x.b and x.b = any(%s)""", (list(touched),)).rowcount
    print(f"gold followed: {g}")
    c.commit()
names = []
with db.connect() as c:
    names = [n for (n,) in c.execute("select canonical_name from brands where id = any(%s)", (list(touched),))]
p = Path(__file__).resolve().parents[0]
out = Path(__file__).resolve().parents[2] / "data" / "logs" / f"brand_conflict_fixes_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
out.write_text(json.dumps(log, ensure_ascii=False, indent=1))
Path(sys.argv[1] + ".touched").write_text("\n".join(names))
print("log", out)
