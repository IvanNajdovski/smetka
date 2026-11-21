"""Apply a gold reviewer's database (review/gold/README.md on the
review-gold branch): the same side-database diff as apply_review_dump.py,
for the product review.

    # side databases on the same Postgres: the release the reviewer started
    # from, and their latest release (releases are cumulative)
    uv run python apply_review_gold.py --base smetka_base --review smetka_rev1b1           # dry run
    uv run python apply_review_gold.py --base smetka_base --review smetka_rev1b1 --apply

What it applies, each only while our row still holds the baseline value
(otherwise it's reported as stale):
- gold and silver column edits (names, brand, category, size, variant,
  bonus, set kind);
- gold_product_images the reviewer added, appended through gold_images.py
  with their URL as is; mirror them to R2 afterwards
  (download_gold_images.py, then upload_images_to_r2.py --products-only);
- quality_reviews rows by the reviewer, unless we already have a review
  for that product.
Not applied, written to --out: the `REVIEW: same product as`, `not this
gold` and `wrong`/`unsure` notes, for the owner to settle (merges, splits).
"""

from __future__ import annotations

import argparse
import json
import pathlib

import os

os.environ.setdefault("SMETKA_ACTOR", "reviewer-claude")  # stamps silver updated_by

import db  # noqa: E402
from apply_review_dump import rows, side_conn  # noqa: E402
from gold_images import add_gold_image  # noqa: E402

FIELDS = ("canonical_name", "canonical_name_en", "brand_id", "category_id", "size_value", "size_unit",
          "unit_type", "variant", "bonus_value", "set_kind")


def columns(conn, table: str) -> list[str]:
    have = {r[0] for r in conn.execute(
        "select column_name from information_schema.columns where table_name = %s", (table,))}
    return [f for f in FIELDS if f in have]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", required=True)
    ap.add_argument("--review", required=True)
    ap.add_argument("--reviewer", default="00000000-0000-0000-0000-00000000c1a1")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("../../data/review"))
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    report: dict[str, list] = {"applied": [], "stale": [], "gone": [], "images": [], "reviews": [],
                               "reviews_skipped": []}

    with side_conn(args.base) as b, side_conn(args.review) as r:
        data = {}
        for table in ("gold_products", "silver_products"):
            cols = columns(r, table)
            q = f"select id::text, {', '.join(c + '::text' if c.endswith('_id') else c for c in cols)} from {table}"
            data[table] = (cols, rows(b, q), rows(r, q))
        q_img = "select id::text, gold_product_id::text, url, position, source, source_url from gold_product_images"
        bi, ri = rows(b, q_img), rows(r, q_img)
        q_rev = ("select id::text, layer, product_id::text, verdict, note, model, reviewed_by::text, reviewed_at "
                 "from quality_reviews")
        bq, rq = rows(b, q_rev), rows(r, q_rev)

    with db.connect() as m:
        for table, (cols, base, rev) in data.items():
            changed = {k: v for k, v in rev.items() if k in base and any(v[c] != base[k][c] for c in cols)}
            if not changed:
                continue
            sel = ", ".join(c + "::text" if c.endswith("_id") else c for c in cols)
            live = {t[0]: dict(zip(cols, t[1:])) for t in m.execute(
                f"select id::text, {sel} from {table} where id::text = any(%s)", (list(changed),)).fetchall()}
            for pid, new in changed.items():
                if pid not in live:
                    report["gone"].append(f"{table} {pid} {new['canonical_name']!r}")
                    continue
                sets = {}
                for c in cols:
                    old, want, now = base[pid][c], new[c], live[pid][c]
                    if want == old or now == want:
                        continue
                    if now != old:
                        report["stale"].append(f"{table} {pid} {c}: is {now!r} here, baseline {old!r}, review {want!r}")
                        continue
                    sets[c] = want
                if sets:
                    m.execute(f"update {table} set {', '.join(f'{c} = %s' for c in sets)} where id = %s",
                              (*sets.values(), pid))
                    report["applied"].append(f"{table} {pid}: {', '.join(sets)}")

        for iid in sorted(set(ri) - set(bi), key=lambda k: (ri[k]["gold_product_id"], ri[k]["position"])):
            x = ri[iid]
            if not m.execute("select 1 from gold_products where id = %s", (x["gold_product_id"],)).fetchone():
                report["gone"].append(f"image for gold {x['gold_product_id']}")
                continue
            added = add_gold_image(m, x["gold_product_id"], x["url"], "review", x["source_url"])
            report["images"].append({"gold_product_id": x["gold_product_id"], "url": x["url"], "added": added})

        mine = {(lay, pid) for lay, pid in m.execute("select layer, product_id::text from quality_reviews")}
        for qid in set(rq) - set(bq):
            x = rq[qid]
            if x["reviewed_by"] != args.reviewer:
                continue
            if (x["layer"], x["product_id"]) in mine:
                report["reviews_skipped"].append(x)
                continue
            m.execute("""insert into quality_reviews (layer, product_id, verdict, note, model, reviewed_by, reviewed_at)
                         values (%s,%s,%s,%s,%s,%s,%s)""",
                      (x["layer"], x["product_id"], x["verdict"], x["note"], x["model"], x["reviewed_by"],
                       x["reviewed_at"]))
            report["reviews"].append(x)

        n = lambda t: sum(1 for a in report["applied"] if a.startswith(t))  # noqa: E731
        print(f"applied: {n('gold_products')} gold, {n('silver_products')} silver edited; "
              f"{sum(i['added'] for i in report['images'])} images; {len(report['reviews'])} reviews "
              f"({len(report['reviews_skipped'])} skipped: we had one)")
        print(f"stale: {len(report['stale'])}, gone here: {len(report['gone'])}")
        for s in (report["stale"] + report["gone"])[:40]:
            print("  ", s)
        if args.apply:
            m.commit()
            (args.out / f"{args.review}.gold.report.json").write_text(
                json.dumps(report, ensure_ascii=False, indent=1, default=str))
            print(f"written; report in {args.out}/{args.review}.gold.report.json")
        else:
            m.rollback()
            print("dry run: nothing written (--apply to write)")


if __name__ == "__main__":
    main()
