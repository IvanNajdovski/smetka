"""Export the two maker/distributor reviews for the second account.

    uv run python export_maker_review.py makers <out dir>        # review/makers/
    uv run python export_maker_review.py brand-makers <out dir>  # review/brand-makers/

makers: every manufacturer with its brands (a few products each), to check the
maker itself, whether each brand is really its, and who distributes it in MK.
brand-makers: every brand with gold products and no maker (store brands left
out), with all its gold products and their listings, to find the maker (else
the MK distributor, else a regional one) and catch listings under the wrong
brand. Both write companies.jsonl and brands.jsonl for lookups. Read only.
"""
import collections
import json
import pathlib
import sys

import db

MODE, OUT = sys.argv[1], pathlib.Path(sys.argv[2])
assert MODE in ("makers", "brand-makers")
(OUT / "cases").mkdir(parents=True, exist_ok=True)


def dump(path, rows):
    path.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), encoding="utf-8")


with db.connect() as c:
    chains = {str(i): s for i, s in c.execute("select id, slug from chains")}
    dept_of = {}
    cats = {}
    for i, p, n, ne in c.execute("select id, parent_id, name, name_en from categories"):
        cats[str(i)] = (str(p) if p else None, n, ne)
    for i, (p, n, ne) in cats.items():
        dept_of[i] = ne or n if not p else (cats[p][2] or cats[p][1])
    aliases = collections.defaultdict(list)
    for b, t in c.execute("select brand_id::text, raw_text from brand_aliases"):
        aliases[b].append(t)
    companies = [dict(id=str(i), name=n, name_en=ne, country=co, website=w, notes=no)
                 for i, n, ne, co, w, no in c.execute(
                     "select id, name, name_en, country, website_url, notes from manufacturers order by name")]
    dump(OUT / "companies.jsonl", companies)
    brands = {}
    for i, n, ne, m, w, logo, pl in c.execute(
            "select id::text, canonical_name, canonical_name_en, manufacturer_id::text, website_url, logo_url is not null, private_label_chain_id::text from brands order by canonical_name"):
        brands[i] = dict(id=i, name=n, name_en=ne, maker_id=m, website=w, logo=logo,
                         store_brand=chains.get(pl), aliases=aliases.get(i, []))
    dump(OUT / "brands.jsonl", list(brands.values()))

    # gold products with their listings, per brand
    gold = collections.defaultdict(list)
    for gid, bid, name, sz, unit, status, cat, members in c.execute("""
            select g.id::text, g.brand_id::text, g.canonical_name,
                   g.size_value::float, g.size_unit, g.status, g.category_id::text,
                   json_agg(json_build_object('silver_id', s.id, 'chain_id', s.chain_id, 'raw', s.raw_string, 'brand_id', s.brand_id) order by s.raw_string)
            from gold_products g join silver_products_gold_product l on l.gold_product_id = g.id
            join silver_products s on s.id = l.silver_product_id
            where g.brand_id is not null group by g.id"""):
        gold[bid].append(dict(gold_id=gid, name=name,
                              size=(f"{sz:g}{unit or ''}" if sz else None), status=status,
                              category=cats.get(cat, (None, None, None))[2], department=dept_of.get(cat),
                              listings=[dict(silver_id=m["silver_id"], chain=chains.get(m["chain_id"]), raw=m["raw"])
                                        for m in members if m["brand_id"] == bid]))

    def brand_summary(bid):
        g = gold.get(bid, [])
        depts = collections.Counter(x["department"] for x in g)
        return dict(brands[bid], gold=len(g), released=sum(x["status"] == "released" for x in g),
                    chains=len({li["chain"] for x in g for li in x["listings"]}),
                    departments=dict(depts.most_common()))

    cases = []
    if MODE == "makers":
        by_maker = collections.defaultdict(list)
        for b in brands.values():
            if b["maker_id"]:
                by_maker[b["maker_id"]].append(b["id"])
        for co in companies:
            bids = by_maker.get(co["id"], [])
            rows = []
            for bid in bids:
                g = sorted(gold.get(bid, []), key=lambda x: (x["status"] != "released", -len(x["listings"])))
                rows.append(dict(brand_summary(bid), samples=[
                    dict(gold_id=x["gold_id"], name=x["name"], raw=x["listings"][0]["raw"] if x["listings"] else None)
                    for x in g[:6]]))
            rows.sort(key=lambda r: -r["gold"])
            cases.append(dict(maker=co, brands=rows, total_gold=sum(r["gold"] for r in rows)))
        cases.sort(key=lambda x: -x["total_gold"])
        limit, size = 110, lambda x: max(1, len(x["brands"]))
    else:
        for bid, b in brands.items():
            if b["maker_id"] or b["store_brand"] or not gold.get(bid):
                continue
            g = sorted(gold[bid], key=lambda x: (x["department"] or "", x["name"] or ""))
            cases.append(dict(brand_summary(bid), products=g))
        cases.sort(key=lambda x: (-x["chains"], -x["gold"], x["name"]))
        limit, size = 700, lambda x: len(x["products"])

    batch, n, total = [], 1, 0
    for case in cases:
        batch.append(case)
        total += size(case)
        if total >= limit:
            dump(OUT / "cases" / f"batch-{n:02d}.jsonl", batch)
            batch, n, total = [], n + 1, 0
    if batch:
        dump(OUT / "cases" / f"batch-{n:02d}.jsonl", batch)
    else:
        n -= 1
    print(f"{MODE}: {len(cases)} cases in {n} batches; {len(companies)} companies, {len(brands)} brands")
