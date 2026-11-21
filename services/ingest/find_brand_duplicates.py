"""Find brands that are one brand under two names, from evidence, not names alone.

audit_brands.py duplicates compares names only, and its top pairs are mostly
different brands that sound alike (Мартинели/Мартини, Тобрадекс/Тобрекс).
Here a pair needs evidence beyond the name:

- products: the two brands have gold products of the same size with the
  same words once each brand's own words are gone (a chain's spelling of
  the brand split one product line in two);
- website: the same domain;
- alias: one brand's alias is the other's name;
- barcode: a shared GS1 company prefix (first 7 digits) is the same maker,
  which backs a similar name up but doesn't make one brand by itself.

A similar name alone is listed only when the keys are equal after
transliteration. Pairs in data/distinct_brands.txt are skipped, and store
brands of two chains are never paired. Report only: merge with the
brand-fix-pass skill (brand_fix_ops.py), asking first for any brand with a
website.

    uv run find_brand_duplicates.py [--min-products 2] [--out FILE]
"""
from __future__ import annotations

import argparse
import re
from collections import defaultdict
from urllib.parse import urlparse

from rapidfuzz import fuzz

import db
import find_gold_duplicates as fgd
from brand_rules import brand_name_key
from quality_checks import _distinct_brand_pairs

_PREFIX = 7


def _domain(url: str | None) -> str | None:
    if not url:
        return None
    host = urlparse(url if "//" in url else "//" + url).netloc.lower()
    return host[4:] if host.startswith("www.") else host or None


def load(conn):
    brands = {}
    for bid, mk, en, site, maker, store, rows, chains in conn.execute(
            """select b.id::text, b.canonical_name, b.canonical_name_en, b.website_url, b.manufacturer_id::text,
                      b.private_label_chain_id::text,
                      (select count(*) from silver_products s where s.brand_id = b.id),
                      (select array_agg(distinct x.slug) from silver_products s join chains x on x.id = s.chain_id where s.brand_id = b.id)
               from brands b"""):
        brands[bid] = dict(id=bid, name=mk, en=en, site=_domain(site), maker=maker, store=store, rows=rows,
                           chains=set(chains or []), aliases=set(), prefixes=defaultdict(int))
    for bid, raw in conn.execute("select brand_id::text, raw_text from brand_aliases"):
        if bid in brands and raw:
            brands[bid]["aliases"].add(raw)
    for bid, bc in conn.execute("select brand_id::text, barcode from silver_products where brand_id is not null and barcode ~ '^[0-9]{13}$'"):
        brands[bid]["prefixes"][bc[:_PREFIX]] += 1
    return brands


def product_keys(conn, brands) -> dict[tuple, set[str]]:
    """(size, folded words) -> brand ids with a gold product like that."""
    out: dict[tuple, set[str]] = defaultdict(set)
    golds: dict[str, fgd.Gold] = {}
    for gid, bid, sv, su, ps, sk, raw, chain in conn.execute(
            """select g.id::text, g.brand_id::text, g.size_value, g.size_unit, g.package_size, g.set_kind, s.raw_string, x.slug
               from gold_products g join silver_products_gold_product l on l.gold_product_id = g.id
               join silver_products s on s.id = l.silver_product_id join chains x on x.id = s.chain_id
               where g.brand_id is not null and g.size_value is not null"""):
        g = golds.setdefault(gid, fgd.Gold(gid, "", bid, fgd.total_size(sv, su, ps), sk, None, "", 0))
        g.listings.append((chain, raw, None))
    words_of: dict[str, set[str]] = {}
    for g in golds.values():
        b = brands.get(g.brand_id)
        if not b:
            continue
        if g.brand_id not in words_of:
            names = [b["name"], b["en"], *b["aliases"]]
            words_of[g.brand_id] = {w for n in names if n for w in fgd.split_words(n)}
        ws = frozenset(fgd.fold(w) for w in fgd.product_words(g, words_of[g.brand_id]))
        if len(ws) >= 2:
            out[(g.size, g.set_kind, ws)].add(g.brand_id)
    return out


def find(conn, min_products: int = 2):
    brands = load(conn)
    distinct = _distinct_brand_pairs()
    ev: dict[frozenset, dict[str, object]] = defaultdict(dict)
    # products
    shared = defaultdict(int)
    for key, bids in product_keys(conn, brands).items():
        if 1 < len(bids) <= 4:  # a word set many brands share is a generic product ("сок јаболко 1л")
            for a in bids:
                for b in bids:
                    if a < b:
                        shared[frozenset((a, b))] += 1
    for pair, n in shared.items():
        if n >= min_products:
            ev[pair]["products"] = n
    # website, name key, alias
    by_site, by_key = defaultdict(set), defaultdict(set)
    for b in brands.values():
        if b["site"]:
            by_site[b["site"]].add(b["id"])
        for n in (b["name"], b["en"]):
            if n and brand_name_key(n):
                by_key[brand_name_key(n)].add(b["id"])
    for site, ids in by_site.items():
        for a in ids:
            for c in ids:
                if a < c:
                    ev[frozenset((a, c))]["website"] = site
    for key, ids in by_key.items():
        for a in ids:
            for c in ids:
                if a < c:
                    ev[frozenset((a, c))]["same name key"] = key
    for b in brands.values():
        for alias in b["aliases"]:
            for other in by_key.get(brand_name_key(alias) or "", ()):
                if other != b["id"]:
                    ev[frozenset((b["id"], other))]["alias"] = alias
    out = []
    for pair, e in ev.items():
        a, c = (brands[i] for i in sorted(pair))
        if frozenset((a["name"], c["name"])) in distinct:
            continue
        if a["store"] and c["store"] and a["store"] != c["store"]:
            continue
        if a["maker"] and a["maker"] == c["id"] or c["maker"] and c["maker"] == a["id"]:
            continue  # a product line and its maker, set on purpose
        name_score = max(fuzz.ratio(brand_name_key(x) or "", brand_name_key(y) or "")
                         for x in (a["name"], a["en"]) if x for y in (c["name"], c["en"]) if y)
        common = set(a["prefixes"]) & set(c["prefixes"])
        if common:
            e["barcode prefix"] = ",".join(sorted(common)[:3])
        if a["maker"] and a["maker"] == c["maker"]:
            e["same maker"] = True
        both_at = sorted(a["chains"] & c["chains"])
        key_equal = "same name key" in e
        # one brand under two spellings: the names look alike, there is
        # evidence beyond the name, and chains don't stock both (a chain uses
        # one spelling); a shared website or maker alone is one maker's brands
        if key_equal and (common or len(both_at) <= 2):
            kind = "merge?"
        elif name_score >= 70 and len(both_at) <= 2 and ({"products", "alias", "barcode prefix"} & set(e)
                                                          or "website" in e and name_score >= 80):
            kind = "merge?"
        elif "alias" in e:
            kind = "alias points at another brand"
        elif e.get("products", 0) >= 3 and name_score < 50 and not e.get("same maker") and len(both_at) <= 3:
            kind = "rows misbranded?"
        else:
            continue
        out.append(dict(a=a, b=c, ev=e, name_score=name_score, kind=kind, both_at=both_at))
    out.sort(key=lambda r: (r["kind"], -int(r["ev"].get("products", 0)), -r["name_score"]))
    return out


def _brand(b) -> str:
    flags = " WEBSITE" if b["site"] else ""
    return f"{b['name']} / {b['en']} ({b['id'][:8]}, {b['rows']} rows, {len(b['chains'])} chains{flags})"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--min-products", type=int, default=2, help="shared gold products needed as evidence (default 2)")
    ap.add_argument("--out", help="write the report to this file")
    args = ap.parse_args()
    with db.connect() as conn:
        pairs = find(conn, args.min_products)
        conn.rollback()
    lines = []
    for r in pairs:
        ev = "; ".join(f"{k}={v}" if v is not True else k for k, v in r["ev"].items())
        lines.append(f"[{r['kind']}] name {r['name_score']:.0f} | {ev} | both at: {','.join(r['both_at']) or '-'}")
        lines.append(f"    {_brand(r['a'])}")
        lines.append(f"    {_brand(r['b'])}")
    text = "\n".join(lines)
    if args.out:
        open(args.out, "w").write(text + "\n")
    else:
        print(text)
    kinds = defaultdict(int)
    for r in pairs:
        kinds[r["kind"]] += 1
    print(f"{len(pairs)} pairs: " + ", ".join(f"{n} {k}" for k, n in kinds.items()))


if __name__ == "__main__":
    main()
