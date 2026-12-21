"""Export unreviewed product photos for the photo review (branch review-photos):

    uv run python export_photo_review.py CASES_DIR [--since YYYY-MM-DD] [--source search,chain_site] [--batch 70]

A photo is unreviewed while gold_product_images.shows_reviewed is false
(migration 0112): added since the last review, or left unsure. Its `shows`, if
any, is the found page's product title, exported as `label` for the reviewer
to confirm or correct. Photos already in a case file in CASES_DIR are left
out (exported, not answered yet), so a monthly run adds only the new ones.
Writes CASES_DIR/batch-NNN.jsonl (70 products each, numbered after the
highest batch there, most widely sold products first) in the format the
branch's README describes; decisions come back through apply_photo_review.py,
which marks ok labels reviewed. Read-only on the database."""
import argparse, glob, json, re
from pathlib import Path

import db


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("cases_dir")
    ap.add_argument("--since", help="only photos added on or after this day")
    ap.add_argument("--source", help="comma list of image sources (default: all but generic)")
    ap.add_argument("--batch", type=int, default=70, help="products per batch file")
    a = ap.parse_args()
    out = Path(a.cases_dir)
    out.mkdir(parents=True, exist_ok=True)
    exported, last = set(), 0
    for f in glob.glob(str(out / "batch-*.jsonl")):
        last = max(last, int(re.search(r"batch-(\d+)", f).group(1)))
        for line in open(f, encoding="utf-8"):
            if line.strip():
                exported |= {p["image_id"] for p in json.loads(line)["photos"]}
    sources = a.source.split(",") if a.source else None
    c = db.connect()
    photos = c.execute(
        """select i.gold_product_id::text, i.id::text, i.url, i.position, i.source, i.source_url, i.shows
           from gold_product_images i
           where not i.shows_reviewed and i.source <> 'generic'
             and (%s::date is null or i.created_at >= %s::date)
             and (%s::text[] is null or i.source = any(%s::text[]))
           order by i.gold_product_id, i.position""",
        (a.since, a.since, sources, sources)).fetchall()
    by_gold: dict[str, list[dict]] = {}
    for gid, iid, url, pos, src, src_url, shows in photos:
        if iid not in exported:
            by_gold.setdefault(gid, []).append({"image_id": iid, "url": url, "position": pos, "source": src,
                                                "source_url": src_url, "label": shows})
    if not by_gold:
        print("nothing to export")
        return
    golds = c.execute(
        """select g.id::text, g.canonical_name, coalesce(g.canonical_name_en, ''), coalesce(b.canonical_name, ''),
                  coalesce(cat.name_en, ''),
                  case when g.size_value is null then null
                       else trim(to_char(g.size_value, 'FM999999.###')) || ' ' || g.size_unit
                            || coalesce(' x' || nullif(g.package_size, 1), '') end,
                  (select count(distinct s.chain_id) from silver_products_gold_product l
                   join silver_products s on s.id = l.silver_product_id where l.gold_product_id = g.id) nch
           from gold_products g left join brands b on b.id = g.brand_id left join categories cat on cat.id = g.category_id
           where g.id = any(%s::uuid[])
           order by nch desc, (g.status = 'released') desc, g.canonical_name""",
        (list(by_gold),)).fetchall()
    cases = []
    for gid, name, name_en, brand, cat, size, nch in golds:
        listings = [{"silver_id": sid, "chain": ch, "raw": raw, "name": nm, "brand": br, "barcode": bc,
                     "price": float(pr) if pr is not None else None}
                    for sid, ch, raw, nm, br, bc, pr in c.execute(
            """select s.id::text, ch.slug, s.raw_string, s.canonical_name, b.canonical_name, s.barcode,
                      (select percentile_cont(0.5) within group (order by p.price) from raw_products rp
                       join prices p on p.raw_product_id = rp.id where rp.silver_product_id = s.id and p.price > 0.2)
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               join chains ch on ch.id = s.chain_id left join brands b on b.id = s.brand_id
               where l.gold_product_id = %s order by ch.slug, s.raw_string""", (gid,))]
        cases.append({"gold_id": gid, "name": name, "name_en": name_en, "brand": brand, "category": cat,
                      "size": size, "chains": nch, "photos": by_gold[gid], "listings": listings})
    for k in range(0, len(cases), a.batch):
        with open(out / f"batch-{last + 1 + k // a.batch:03d}.jsonl", "w", encoding="utf-8") as f:
            for x in cases[k:k + a.batch]:
                f.write(json.dumps(x, ensure_ascii=False) + "\n")
    n = (len(cases) + a.batch - 1) // a.batch
    print(f"{len(cases)} products, {sum(len(x['photos']) for x in cases)} photos, "
          f"batches {last + 1:03d}-{last + n:03d} in {out}")


if __name__ == "__main__":
    main()
