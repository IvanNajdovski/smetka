"""Export gold products that may hold more than one product, for a review
by another Claude account (the `review-merges` branch; brief in
review/merges/README.md). Read-only.

    cd services/ingest && PYTHONPATH=. uv run python export_merge_review.py [--out ../../review/merges] [--batch-size 50]

A gold product is a case when either:
- `guards`: today's cross-chain guards (recheck_merges, dry run) would split
  it (two lines of one brand, different variant words, sizes...);
- `price`: on the latest gold_chain_prices day its chains' regular prices
  are more than PRICE_RATIO apart (a common sign of two products in one).
Gold a person approved (quality_reviews ok, an approved merge's keeper) is
left out, like recheck_merges does.

Writes cases/batch-NN.jsonl (one gold product a line, every member listing),
most chains first.
"""

import argparse
import json
import pathlib
from collections import defaultdict

import db
from build_gold_products import recheck_merges

PRICE_RATIO = 2.0


def main(out: pathlib.Path, batch_size: int) -> None:
    with db.connect() as c:
        reasons: dict[str, list[str]] = defaultdict(list)
        proposal: dict[str, list[list[str]]] = {}
        for e in recheck_merges(c, apply=False):
            reasons[e["gold_product_id"]].append("guards")
            proposal[e["gold_product_id"]] = [e["keep"]] + [p["listings"] for p in e["split"]]
        day = c.execute("select max(day) from gold_chain_prices").fetchone()[0]
        for gid, mx, mn in c.execute(
            """select gold_product_id::text, max(coalesce(regular, price)), min(coalesce(regular, price))
               from gold_chain_prices where day = %s and not second_class and coalesce(regular, price) > 0.2
               group by 1 having count(*) > 1 and max(coalesce(regular, price)) > %s * min(coalesce(regular, price))""",
            (day, PRICE_RATIO)):
            reasons[gid].append(f"price {float(mx) / float(mn):.1f}x")
        reviewed = {r[0] for r in c.execute(
            """select product_id::text from quality_reviews where layer = 'gold' and verdict = 'ok'
               union select keeper_gold_product_id::text from gold_merge_candidates
               where status = 'approved' and keeper_gold_product_id is not null""")}
        ids = [g for g in reasons if g not in reviewed]

        gold = {r[0]: r[1:] for r in c.execute(
            """select g.id::text, g.canonical_name, g.canonical_name_en, g.size_value, g.size_unit, g.package_size,
                      b.canonical_name_en, c.name_en, g.image_url, g.status
               from gold_products g left join brands b on b.id = g.brand_id left join categories c on c.id = g.category_id
               where g.id = any(%s::uuid[])""", (ids,))}
        members: dict[str, list[dict]] = defaultdict(list)
        for r in c.execute(
            """select l.gold_product_id::text, s.id::text, ch.slug, ch.id::text, s.raw_string, s.canonical_name,
                      s.size_value, s.size_unit, s.package_size, b.canonical_name_en, l.source
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               join chains ch on ch.id = s.chain_id left join brands b on b.id = s.brand_id
               where l.gold_product_id = any(%s::uuid[]) order by ch.slug, s.raw_string""", (ids,)):
            members[r[0]].append({"silver_id": r[1], "chain": r[2], "_chain_id": r[3], "raw": r[4], "name": r[5],
                                  "size": _size(r[6], r[7], r[8]), "brand": r[9], "manual": r[10] == "manual"})
        prices = {(r[0], r[1]): float(r[2]) for r in c.execute(
            """select gold_product_id::text, chain_id::text, coalesce(regular, price) from gold_chain_prices
               where day = %s and gold_product_id = any(%s::uuid[])""", (day, ids))}

    cases = []
    for gid in ids:
        if gid not in gold or len(members[gid]) < 2:
            continue
        name, name_en, sv, su, ps, brand, cat, image, status = gold[gid]
        ms = members[gid]
        for m in ms:
            m["chain_price"] = prices.get((gid, m.pop("_chain_id")))
        cases.append({"gold_id": gid, "name": name, "name_en": name_en, "size": _size(sv, su, ps), "brand": brand,
                      "category": cat, "image_url": image, "status": status, "reasons": reasons[gid],
                      "guard_split": proposal.get(gid), "chains": len({m["chain"] for m in ms}), "listings": ms})
    cases.sort(key=lambda x: (-x["chains"], x["gold_id"]))
    (out / "cases").mkdir(parents=True, exist_ok=True)
    for old in (out / "cases").glob("batch-*.jsonl"):
        old.unlink()
    for n in range(0, len(cases), batch_size):
        path = out / "cases" / f"batch-{n // batch_size + 1:02d}.jsonl"
        path.write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in cases[n:n + batch_size]), encoding="utf-8")
    both = sum(1 for x in cases if len(x["reasons"]) > 1)
    print(f"{len(cases)} cases ({both} with both reasons), price day {day}, {(len(cases) + batch_size - 1) // batch_size} batches")


def _size(value, unit, pack) -> str | None:
    if value is None:
        return None
    s = f"{float(value):g}{unit or ''}"
    return f"{pack}x{s}" if pack and pack > 1 else s


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(pathlib.Path(__file__).resolve().parents[2] / "review" / "merges"))
    ap.add_argument("--batch-size", type=int, default=50)
    a = ap.parse_args()
    main(pathlib.Path(a.out), a.batch_size)
