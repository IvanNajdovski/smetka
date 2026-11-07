#!/usr/bin/env python3
"""
Fill the gaps in existing in-scope silver rows with a Claude Code cloud
session: no English name (or one flagged for review), no category, or a
brand never decided. The session's instructions are
docs/tasks/silver-gaps-offline.md; inputs and answers travel on the
`silver-input` branch, never on master.

    export  writes gaps_NN.jsonl (one row per silver row, with what it
            needs), brands.json and categories.json. Read-only.
    import  writes only the fields a row was exported for, and only while
            they are still missing (a daily run may have filled one since):
            every brand and category id is checked against the real
            tables, new brands pass the block list, an out-of-scope pick
            gets the department id, English goes through
            format_product_name(). Rows whose brand changed are listed in
            a file for rebuild_silver_names.py --ids; gold follows with
            recompute_gold_attributes() and fill_gold_english().

    uv run silver_gaps_offline.py export --out ../../data/silver-input/gaps-20261107
    uv run silver_gaps_offline.py import --gaps <dir>/gaps_01.jsonl --answers <dir>/answers_01.jsonl   # dry run
    uv run silver_gaps_offline.py import ... --apply
"""

import argparse
import json
from pathlib import Path

import db
from brand_rules import is_blocked_brand_name
from build_catalog import format_product_name
from build_silver_products import product_text, resolve_brand_id, write_brand_alias
from categorize import out_of_scope_main_ids
from silver_offline import reference_data

PROVIDER = "claude-cloud"
BATCH_SIZE = 950
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"

GAPS = """
    select s.id::text, c.slug, s.raw_string,
           (select r.description from raw_products r where r.chain_id = s.chain_id and r.raw_string = s.raw_string),
           s.canonical_name, s.canonical_name_en, s.canonical_name_en_review, b.canonical_name, s.brand_raw,
           s.brand_status::text, cat.name, parent.name,
           s.canonical_name_en is null or s.canonical_name_en_review is not null,
           s.category_id is null,
           s.brand_status = 'undetermined'
    from silver_products s join chains c on c.id = s.chain_id
    left join brands b on b.id = s.brand_id
    left join categories cat on cat.id = s.category_id
    left join categories parent on parent.id = cat.parent_id
    where not (coalesce(s.category_id::text, '') = any(%(oos)s) or coalesce(cat.parent_id::text, '') = any(%(oos)s))
      and (s.canonical_name_en is null or s.canonical_name_en_review is not null
           or s.category_id is null or s.brand_status = 'undetermined')
    order by c.slug, s.raw_string"""


def export(out: Path) -> None:
    with db.connect() as conn:
        conn.read_only = True
        rows = conn.execute(GAPS, {"oos": list(out_of_scope_main_ids(conn))}).fetchall()
        brands, depts = reference_data(conn)
    items = []
    for (sid, slug, raw, desc, name, en, review, brand, brand_raw, bstatus, cat, parent,
         need_en, need_cat, need_brand) in rows:
        need = [k for k, v in (("english", need_en), ("category", need_cat), ("brand", need_brand)) if v]
        item = {"id": sid, "chain": slug, "raw": product_text(slug, raw, desc), "name": name, "need": need}
        if en:
            item["name_en"] = en
        if review:
            item["name_en_review"] = review
        if brand:
            item["brand"] = brand
        elif brand_raw:
            item["brand_raw"] = brand_raw
        if cat:
            item["category"] = f"{parent} / {cat}" if parent else cat
        items.append(item)
    out.mkdir(parents=True, exist_ok=True)
    batches = [items[i:i + BATCH_SIZE] for i in range(0, len(items), BATCH_SIZE)]
    for n, batch in enumerate(batches, 1):
        with open(out / f"gaps_{n:02d}.jsonl", "w") as f:
            f.writelines(json.dumps(i, ensure_ascii=False) + "\n" for i in batch)
    json.dump(brands, open(out / "brands.json", "w"), ensure_ascii=False, indent=0)
    json.dump(depts, open(out / "categories.json", "w"), ensure_ascii=False, indent=1)
    needs = {k: sum(k in i["need"] for i in items) for k in ("english", "category", "brand")}
    print(f"{len(items)} rows in {len(batches)} file(s) {needs}, {len(brands)} brands -> {out}")


def _load(path: Path) -> list[dict]:
    return [json.loads(line) for line in open(path) if line.strip()]


def import_answers(gaps_path: Path, answers_path: Path, apply: bool) -> None:
    gaps = {g["id"]: g for g in _load(gaps_path)}
    answers = {a["id"]: a for a in _load(answers_path) if a.get("id") in gaps}
    print(f"{len(gaps)} rows, {len(answers)} answered")
    stats = dict.fromkeys(["english", "category", "brand_existing", "brand_new", "unbranded", "bad_brand_id",
                           "blocked_brand", "bad_category_id", "category_needs_sub", "already_filled", "failed"], 0)
    brand_changed, touched = [], []
    with db.connect(PROVIDER) as conn:
        parent = {str(c): (str(p) if p else None) for c, p in conn.execute("select id, parent_id from categories")}
        oos = out_of_scope_main_ids(conn)
        brand_ids = {str(r[0]) for r in conn.execute("select id from brands")}
        for sid, a in answers.items():
            g = gaps[sid]
            try:
                cur = conn.execute("""select s.canonical_name_en, s.canonical_name_en_review, s.category_id::text,
                                             s.brand_status::text, b.canonical_name, b.canonical_name_en
                                      from silver_products s left join brands b on b.id = s.brand_id
                                      where s.id = %s""", (sid,)).fetchone()
                if not cur:
                    continue
                en, review, cat_id, bstatus, bname, bname_en = cur
                changed = False
                if "brand" in g["need"] and bstatus == "undetermined":
                    bid = None
                    if a.get("not_a_brand"):
                        conn.execute("update silver_products set brand_id = null, brand_status = 'unbranded' where id = %s", (sid,))
                        stats["unbranded"] += 1
                        changed = True
                    elif a.get("existing_brand_id"):
                        if a["existing_brand_id"] in brand_ids:
                            bid = a["existing_brand_id"]
                            stats["brand_existing"] += 1
                        else:
                            stats["bad_brand_id"] += 1
                    elif a.get("new_brand"):
                        if is_blocked_brand_name(a["new_brand"]):
                            stats["blocked_brand"] += 1
                        else:
                            bid = resolve_brand_id(conn, a["new_brand"], a.get("new_brand_en"))
                            brand_ids.add(str(bid))
                            stats["brand_new"] += 1
                    if bid:
                        brand_raw = (a.get("brand_raw") or "").strip() or None
                        conn.execute("""update silver_products set brand_id = %s, brand_status = 'matched',
                                               brand_raw = coalesce(%s, brand_raw) where id = %s""", (bid, brand_raw, sid))
                        if brand_raw:
                            write_brand_alias(conn, bid, brand_raw)
                        bname, bname_en = conn.execute("select canonical_name, canonical_name_en from brands where id = %s",
                                                       (bid,)).fetchone()
                        changed = True
                    if changed:
                        brand_changed.append(sid)
                elif "brand" in g["need"]:
                    stats["already_filled"] += 1
                if "category" in g["need"]:
                    cid = a.get("category_id")
                    if cat_id:
                        stats["already_filled"] += 1
                    elif cid and cid not in parent:
                        stats["bad_category_id"] += 1
                    elif cid:
                        dept = parent[cid] or cid
                        if dept in oos:
                            cid = dept  # out of scope: department only
                        if parent[cid] is None and dept not in oos:
                            stats["category_needs_sub"] += 1
                        else:
                            conn.execute("update silver_products set category_id = %s where id = %s", (cid, sid))
                            stats["category"] += 1
                            changed = True
                if "english" in g["need"] and a.get("name_en"):
                    if en and not review:
                        stats["already_filled"] += 1
                    else:
                        brand = bname_en or bname
                        name_en = format_product_name(a["name_en"].strip(), brand, english=True,
                                                      spellings=[s for s in (bname, bname_en) if s])
                        conn.execute("""update silver_products set canonical_name_en = %s, canonical_name_en_review = null,
                                               canonical_name_en_confidence = 0.9 where id = %s""", (name_en, sid))
                        stats["english"] += 1
                        changed = True
                if changed:
                    touched.append(sid)
                if apply:
                    conn.commit()
            except Exception as e:  # noqa: BLE001 — one bad answer must not stop the file
                conn.rollback()
                stats["failed"] += 1
                print(f"  FAILED {sid} {g['raw']!r}: {e}")
        if apply and touched:
            from build_gold_products import fill_gold_english, recompute_gold_attributes
            gold = [r[0] for r in conn.execute(
                "select distinct gold_product_id::text from silver_products_gold_product where silver_product_id = any(%s::uuid[])",
                (touched,)).fetchall()]
            for gid in gold:
                recompute_gold_attributes(conn, gid)
            conn.commit()
            fill_gold_english(conn, gold)
            conn.commit()
            print(f"gold products refreshed: {len(gold)}")
        if not apply:
            conn.rollback()
    print(json.dumps(stats, indent=1))
    if apply and brand_changed:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        ids = LOG_DIR / f"silver_gaps_brand_changed_{answers_path.stem}.txt"
        ids.write_text("\n".join(brand_changed) + "\n")
        print(f"{len(brand_changed)} rows changed brand: rebuild_silver_names.py --ids {ids} --dry-run")
    print("applied" if apply else "dry run, rolled back (pass --apply to write)")


def main() -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    e = sub.add_parser("export")
    e.add_argument("--out", required=True, type=Path)
    i = sub.add_parser("import")
    i.add_argument("--gaps", required=True, type=Path)
    i.add_argument("--answers", required=True, type=Path)
    i.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    if args.cmd == "export":
        export(args.out)
    else:
        import_answers(args.gaps, args.answers, args.apply)


if __name__ == "__main__":
    main()
