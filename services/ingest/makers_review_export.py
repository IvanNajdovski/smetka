#!/usr/bin/env python3
"""Maker review sheet: real company? own, working website? brands really
theirs? logo and website present?

    PYTHONPATH=. uv run python makers_review_export.py OFFSET LIMIT

Makers are ranked by released products with an image (as in
descriptions_export.py). Each maker's website is fetched live: status, final
URL after redirects (a different domain often means parked, sold or a
reseller), and page title. Each brand line shows a few raw chain strings
(they often name the maker) and how many products it has. Read-only.
"""
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse

import httpx

import db

LIVE = """select b.id, b.manufacturer_id, count(*) n from brands b
          join gold_products g on g.brand_id=b.id and g.status='released' and g.image_url is not null
          where b.private_label_chain_id is null group by b.id"""


def check(url: str | None) -> str:
    if not url:
        return "no website"
    try:
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}, follow_redirects=True, timeout=15, verify=False) as c:
            r = c.get(url)
        m = re.search(r"<title[^>]*>(.*?)</title>", r.text[:200_000], re.S | re.I)
        title = re.sub(r"\s+", " ", m.group(1)).strip()[:90] if m else "-"
        host = lambda u: urlparse(str(u)).netloc.removeprefix("www.")
        moved = f" -> {r.url}" if host(r.url) != host(url) else ""
        return f"HTTP {r.status_code}{moved} | {title}"
    except Exception as e:  # noqa: BLE001
        return f"DOWN ({type(e).__name__})"


def main() -> None:
    off, lim = int(sys.argv[1]), int(sys.argv[2])
    # --skip FILE: leave out these maker ids (one per line), then take off/lim
    # from what remains, so new releases reshuffling the ranking skip nobody.
    skip = set(open(sys.argv[sys.argv.index("--skip") + 1]).read().split()) if "--skip" in sys.argv else set()
    with db.connect() as c:
        c.read_only = True
        makers = c.execute(f"""with live as ({LIVE}),
          links as (select manufacturer_id cid, id, n from live where manufacturer_id is not null
                    union select bd.company_id, live.id, live.n from brand_distributors bd
                          join live on live.id=bd.brand_id where bd.country='MK'),
          agg as (select cid, sum(n) n from links group by cid)
          select m.id, coalesce(m.name_en, m.name), m.name, m.kind, m.country, m.website_url, m.logo_url, m.description, agg.n
          from agg join manufacturers m on m.id=agg.cid order by agg.n desc, m.name""").fetchall()
        makers = [m for m in makers if str(m[0]) not in skip][off:off + lim]
        with ThreadPoolExecutor(8) as ex:
            sites = list(ex.map(check, [m[5] for m in makers]))
        for i, ((mid, en, mk, kind, country, web, logo, desc, n), site) in enumerate(zip(makers, sites)):
            print(f"\n## {off + i + 1}. M {mid} | {en} / {mk} | {kind} | {country} | {n}p")
            print(f"   web: {web or '-'}  [{site}]")
            print(f"   logo: {'yes' if logo else 'NONE'}")
            print(f"   now: {desc or '-'}")
            brands = c.execute(f"""with live as ({LIVE})
              select b.id, coalesce(b.canonical_name_en, b.canonical_name), b.canonical_name, live.n, b.description,
                     (b.manufacturer_id is distinct from %s) distributed,
                     (select string_agg(x, ' ; ') from (select distinct on (s.raw_string) s.raw_string x
                        from silver_products s where s.brand_id=b.id order by s.raw_string limit 3) q) raws
              from live join brands b on b.id=live.id
              where b.manufacturer_id=%s
                 or b.id in (select brand_id from brand_distributors where company_id=%s and country='MK')
              order by live.n desc""", (mid, mid, mid)).fetchall()
            for bid, ben, bmk, bn, bdesc, dist, raws in brands:
                print(f"   - B {bid} | {ben} / {bmk} | {bn}p{' | DISTRIBUTED' if dist else ''}")
                if not dist:
                    print(f"       now: {bdesc or '-'}")
                print(f"       raw: {raws or '-'}")


if __name__ == "__main__":
    main()
