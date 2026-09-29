"""Applies a reviewed brand-cleanup plan (plan_2026_09_27.json, built from
audit_brands.py's validity check + a transliteration-aware duplicate check,
both re-verified against each brand's own products and read through by hand;
approved by the user on the review page).

Plan sections, applied in this order in ONE transaction:
- merges:   same brand, several spellings -> the kept entry (optional rename)
- part_of:  abbreviation / product line -> the brand it belongs to
- renames:  e.g. "Бик 3" -> "Bic"
- not_brand: not a brand at all -> products un-branded (brand_raw cleared too,
             so a re-extraction reads the full product name again)
`check_first` (flagged, but the brand has a website/logo) is never applied
unless its rid is passed in --also.

Merging moves silver/staging/gold products and brand_aliases(+staging) to
the kept brand, copies website/logo/image/description/name_en where the kept
one has none, then deletes the duplicate. A rename whose new name already
belongs to another brand (case-insensitive) merges into that brand instead.

Run:
    uv run brand_cleanup/apply_brand_cleanup.py brand_cleanup/plan_2026_09_27.json                 # dry run
    uv run brand_cleanup/apply_brand_cleanup.py brand_cleanup/plan_2026_09_27.json --apply \\
        --unbranded-out ../../data/logs/brand_cleanup_unbranded_ids.txt
"""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import db  # noqa: E402

PRODUCT_TABLES = ["silver_products", "silver_products_staging", "gold_products"]
ALIAS_TABLES = ["brand_aliases", "brand_aliases_staging"]
COPY_IF_MISSING = ["website_url", "logo_url", "image_url", "description", "canonical_name_en"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("plan")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--skip", default="", help="comma-separated review ids the user unticked (e.g. N12,M40)")
    ap.add_argument("--also", default="", help="comma-separated check_first ids the user ticked (e.g. W3)")
    ap.add_argument("--unbranded-out", help="write the silver ids that lost their brand here (for re-extraction)")
    args = ap.parse_args()
    plan = json.loads(Path(args.plan).read_text())
    skip = {s.strip() for s in args.skip.split(",") if s.strip()}
    also = {s.strip() for s in args.also.split(",") if s.strip()}

    merges = [m for m in plan["merges"] if m["rid"] not in skip]
    part_of = [p for p in plan["part_of"] if p["rid"] not in skip]
    renames = [r for r in plan["renames"] if r["rid"] not in skip]
    not_brand = [n for n in plan["not_brand"] if n["rid"] not in skip] + \
                [w for w in plan["check_first"] if w["rid"] in also]
    print(f"{len(merges)} merge groups, {len(part_of)} part-of moves, {len(renames)} renames, "
          f"{len(not_brand)} not-brands (skipping {len(skip)}, adding {len(also)} check-first)")

    with db.connect() as conn, conn.cursor() as cur:
        forward: dict[str, str] = {}  # dropped id -> where its products went

        def resolve(bid: str) -> str:
            while bid in forward:
                bid = forward[bid]
            return bid

        def exists(bid: str) -> bool:
            cur.execute("select 1 from brands where id = %s", (bid,))
            return cur.fetchone() is not None

        def merge(drop: str, keep: str) -> None:
            drop, keep = resolve(drop), resolve(keep)
            if drop == keep or not exists(drop) or not exists(keep):
                return
            for t in PRODUCT_TABLES + ALIAS_TABLES:
                cur.execute(f"update {t} set brand_id = %s where brand_id = %s", (keep, drop))
            for col in COPY_IF_MISSING:
                cur.execute(f"""update brands k set {col} = d.{col} from brands d
                                where k.id = %s and d.id = %s and k.{col} is null and d.{col} is not null""", (keep, drop))
            cur.execute("delete from brands where id = %s", (drop,))
            forward[drop] = keep

        def rename(bid: str, name: str) -> None:
            bid = resolve(bid)
            cur.execute("select id from brands where lower(canonical_name) = lower(%s) and id <> %s", (name, bid))
            other = cur.fetchone()
            if other:
                merge(bid, str(other[0]))  # the name already belongs to a brand: that one is the keeper
            else:
                cur.execute("update brands set canonical_name = %s where id = %s", (name, bid))

        for m in merges:
            for d in m["drop"]:
                merge(d, m["keep"])
            if m.get("name"):
                rename(m["keep"], m["name"])
        for p in part_of:
            merge(p["id"], p["target"])
        for r in renames:
            rename(r["id"], r["to"])

        unbranded: list[str] = []
        for n in not_brand:
            bid = n["id"]
            if bid in forward or not exists(bid):
                continue
            cur.execute("update silver_products set brand_id = null, brand_raw = null where brand_id = %s returning id::text", (bid,))
            unbranded += [r[0] for r in cur.fetchall()]
            cur.execute("update silver_products_staging set brand_id = null, brand_raw = null where brand_id = %s", (bid,))
            cur.execute("update gold_products set brand_id = null where brand_id = %s", (bid,))
            for t in ALIAS_TABLES:
                cur.execute(f"delete from {t} where brand_id = %s", (bid,))
            cur.execute("delete from brands where id = %s", (bid,))

        cur.execute("select count(*) from brands")
        print(f"{len(forward)} brands merged away, {len(unbranded)} silver products un-branded; "
              f"brands left: {cur.fetchone()[0]}")
        if not args.apply:
            conn.rollback()
            print("dry run — rolled back")
            return
        conn.commit()
        if args.unbranded_out:
            Path(args.unbranded_out).write_text("\n".join(unbranded) + "\n")
            print(f"wrote {args.unbranded_out}")
        print("applied")


if __name__ == "__main__":
    main()
