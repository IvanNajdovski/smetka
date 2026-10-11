"""Applies a hand-written taxonomy cleanup plan (renames + merges of
subcategories) to `categories` and everything that points at it. First plan:
plan_2026_09_26.py — the 2026-08-31 subcategory-invention pass had left
1,614 subcategories with near-duplicates ("Чоколада"/"Чоколади"/"Чоколадни
табла"), 169 English-only names in food/basket departments, garbage names
("ледено оцет", "Flip-flops" for Флипс), a self-parented "Trash Can" and a
3-level "Cap" tree.

A merge moves every reference from each dropped subcategory to the kept one —
silver_products, silver_products_staging, gold_products, category_aliases,
category_review_candidates (current and suggested), gold_category_hints — then deletes the dropped
row. Pending review items whose current and suggested category end up equal
are auto-approved (the question no longer exists). Renames run after all
merges, so a kept row can take a dropped row's name. One transaction; any
error rolls the whole plan back.

Run:
    uv run category_cleanup/apply_category_cleanup.py category_cleanup/plan_2026_09_26.py            # dry run
    uv run category_cleanup/apply_category_cleanup.py category_cleanup/plan_2026_09_26.py --apply
    uv run category_cleanup/apply_category_cleanup.py category_cleanup/plan_2026_09_26.py --json out.json
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import db  # noqa: E402
from categorize import OUT_OF_SCOPE_MAIN_CATEGORIES  # noqa: E402

REF_TABLES = [
    ("silver_products", "category_id"),
    ("silver_products_staging", "category_id"),
    ("gold_products", "category_id"),
    ("category_aliases", "category_id"),
    ("category_review_candidates", "current_category_id"),
    ("category_review_candidates", "suggested_category_id"),
    ("gold_category_hints", "suggested_category_id"),
    ("gold_category_hints", "second_category_id"),
]


def load_plan(path: str) -> dict:
    ns: dict = {}
    exec(Path(path).read_text(), ns)
    return {k: ns.get(k, default) for k, default in
            (("RENAME", {}), ("MERGE", []), ("DELETE_EMPTY", []), ("TO_DEPARTMENT", []), ("STRUCTURE", []),
             ("SILVER_OUT_OF_SCOPE_TO_DEPARTMENT", False))}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("plan")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--json", help="write the resolved plan with product counts here (for review)")
    args = ap.parse_args()
    plan = load_plan(args.plan)

    with db.connect() as conn:
        cats = {r[0]: r for r in conn.execute(
            "select c.id::text, c.name, c.name_en, c.parent_id::text, coalesce(p.name, '') "
            "from categories c left join categories p on p.id = c.parent_id")}
        mains = {r[1]: r[0] for r in cats.values() if r[3] is None}

        def res(prefix: str) -> str:
            hits = [k for k in cats if k.startswith(prefix)]
            if len(hits) != 1:
                raise SystemExit(f"id prefix {prefix!r} matches {len(hits)} categories")
            return hits[0]

        def usage(cid: str) -> dict:
            return {
                "silver": conn.execute("select count(*) from silver_products where category_id = %s", (cid,)).fetchone()[0],
                "gold": conn.execute("select count(*) from gold_products where category_id = %s", (cid,)).fetchone()[0],
            }

        def label(cid: str) -> dict:
            c = cats[cid]
            return {"id": cid, "name": c[1], "name_en": c[2], "department": c[4] or c[1], **usage(cid)}

        # normalise everything to (keep_id, [drop_ids], new_name | None, kind)
        merges = [(res(k), [res(d) for d in ds], n, "merge") for k, ds, n in plan["MERGE"]]
        for step in plan["STRUCTURE"]:
            if step[0] == "merge":
                merges.append((res(step[1]), [res(d) for d in step[2]], None, "structure"))
        merges += [(mains[dept], [res(d)], None, "to_department") for d, dept in plan["TO_DEPARTMENT"]]
        renames = {res(k): v for k, v in plan["RENAME"].items()}
        renames.update({res(s[1]): s[2] for s in plan["STRUCTURE"] if s[0] == "rename"})
        for keep, _, new, _ in merges:
            if new:
                renames[keep] = new
        deletes = [res(d) for d in plan["DELETE_EMPTY"]]

        report = {
            "merges": [{"kind": kind, "keep": label(k), "drop": [label(d) for d in ds],
                        "new_name": list(new) if new else None} for k, ds, new, kind in merges],
            "renames": [{**label(k), "new_name": v[0], "new_name_en": v[1]} for k, v in renames.items()],
            "deletes": [label(d) for d in deletes],
        }
        moved = sum(d["silver"] for m in report["merges"] for d in m["drop"])
        print(f"{len(merges)} merge groups removing {sum(len(m[1]) for m in merges)} subcategories "
              f"({moved} silver products move), {len(renames)} renames, {len(deletes)} empty deletes")
        if args.json:
            Path(args.json).write_text(json.dumps(report, ensure_ascii=False, indent=1))
            print(f"wrote {args.json}")
        if not args.apply:
            return

        with conn.cursor() as cur:
            for keep, drops, _, _ in merges:
                for d in drops:
                    for table, col in REF_TABLES:
                        cur.execute(f"update {table} set {col} = %s where {col} = %s", (keep, d))
                    cur.execute("update categories set parent_id = %s where parent_id = %s and id <> %s", (keep, d, d))
                    cur.execute("delete from categories where id = %s", (d,))
            for d in deletes:
                cur.execute("delete from categories where id = %s", (d,))
            for cid, (name, name_en) in renames.items():
                cur.execute("update categories set name = %s, name_en = %s where id = %s", (name, name_en, cid))
            if plan["SILVER_OUT_OF_SCOPE_TO_DEPARTMENT"]:
                # scope rule: non-food silver rows carry the department, not a subcategory
                cur.execute(
                    """update silver_products sp set category_id = c.parent_id
                       from categories c join categories p on p.id = c.parent_id
                       where sp.category_id = c.id and p.parent_id is null and p.name = any(%s)""",
                    (list(OUT_OF_SCOPE_MAIN_CATEGORIES),))
                print(f"{cur.rowcount} non-food silver product(s) moved from a subcategory to their department")
            cur.execute(
                """update category_review_candidates set status = 'approved', reviewed_at = now(), reviewed_by = %s
                   where status = 'pending' and current_category_id = suggested_category_id""",
                (db.SYSTEM_USER_IDS["claude-code"],))
            print(f"{cur.rowcount} pending review item(s) became moot (current = suggested) and were closed")
        conn.commit()
        print("applied")


if __name__ == "__main__":
    main()
