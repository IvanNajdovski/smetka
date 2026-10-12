#!/usr/bin/env python3
"""
Finds brands whose stored name looks misspelled and proposes the official
spelling, from evidence already in the database (read-only, no model calls):

- English name (canonical_name_en): candidate spellings are the words the
  translator wrote for the brand in its products' English names; each gets
  a vote from the brand's own website domain ("fairy.co.uk" -> Fairy), from
  the Croatian price tables' brand field (hr_price_observations.brand, on
  almost every row), and from the translator when at least 40% of the
  product names use it. A spelling with two votes more than the stored
  name's is proposed.
- Macedonian name (canonical_name): how the chains print the brand in their
  raw listings ("ГАРНИЕР" for a stored "Гарние"). Proposed when one Cyrillic
  spelling is in most of the brand's listings, from at least two chains.

Writes data/logs/brand_name_proposals_<ts>.json (evidence per brand) and a
rename list for brand_fix_ops.py (review it first, then
`PYTHONPATH=. uv run python brand_fix_ops.py <ops file>`).

    uv run audit_brand_names.py [--min-rows 3]
"""

import argparse
import collections
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

from rapidfuzz import fuzz

import db
from categorize import _script_normalize

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
TRANSLATOR_SHARE = 0.25    # a spelling in this share of the product names is a translator vote ("Fairy" 42/134)
STORED_RARE = 0.3          # the stored English name is suspect when in fewer of them than this
HR_MIN_ROWS = 5
MK_SHARE = 0.6             # a raw spelling in this share of the listings ...
MK_MIN_CHAINS = 2          # ... from this many chains
SIMILAR = 70               # how close a Macedonian candidate must be to the stored name (rapidfuzz ratio)
SIMILAR_EN = 50            # English candidates may be further off ("Feri" -> Fairy, "Dak" -> Duck): two votes still needed
# a domain that names a company or shop, not the brand
GENERIC_DOMAINS = {"nestle", "unilever", "henkel", "pg", "loreal", "podravka", "vivafresh", "amazon", "facebook",
                   "instagram", "google", "wikipedia", "ebay", "linkedin"}


def key(text: str | None) -> str:
    """Script-, accent-, case- and space-insensitive form."""
    t = "".join(c for c in unicodedata.normalize("NFKD", text or "") if not unicodedata.combining(c))
    return _script_normalize(t).replace(" ", "")


def strip_paren(name: str | None) -> str:
    return re.sub(r"\s*\([^)]*\)$", "", name or "").strip()


def domain_labels(url: str | None) -> list[str]:
    m = re.match(r"https?://([^/]+)", url or "")
    if not m:
        return []
    host = re.sub(r"^www\d?\.", "", m.group(1).lower())
    return [lab for lab in re.split(r"[.-]", host)[:-1] if len(lab) > 2 and lab not in GENERIC_DOMAINS]


def mk_spelling(text: str) -> str:
    """Macedonian transliteration variants count as the same spelling: the
    stored "Активија", "Евијан" follow the orthography, the chains print
    "АКТИВИА", "ЕВИАН"; doubled letters ("Олиталија"/"ОЛИТАЛИА") too."""
    t = text.lower().replace("ј", "и")  # "Ајхао" = "АИХАО", "Активија" = "АКТИВИА" (ии collapses)
    return re.sub(r"(.)\1", r"\1", key(t))


def windows(text: str, n: int):
    words = text.split()
    for i in range(len(words) - n + 1):
        yield " ".join(words[i:i + n]).strip(".,;:()\"'")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--min-rows", type=int, default=3)
    args = ap.parse_args()

    with db.connect() as conn:
        conn.read_only = True
        hr = collections.Counter()
        for brand, n in conn.execute("select brand, count(*) from hr_price_observations where brand is not null group by 1"):
            hr[key(brand)] += n
        brands = {r[0]: r[1:] for r in conn.execute(
            "select id::text, canonical_name, canonical_name_en, website_url from brands")}
        en_names: dict[str, list[str]] = collections.defaultdict(list)
        raws: dict[str, list[tuple[str, str]]] = collections.defaultdict(list)
        for bid, en, raw, chain in conn.execute(
                "select brand_id::text, canonical_name_en, raw_string, chain_id::text from silver_products where brand_id is not null"):
            if en:
                en_names[bid].append(en)
            raws[bid].append((raw, chain))

    proposals = []
    for bid, (cn, en, url) in brands.items():
        if len(raws[bid]) < args.min_rows:
            continue
        cn_base, en_base = strip_paren(cn), strip_paren(en)
        suffix_cn, suffix_en = cn[len(cn_base):], (en or "")[len(en_base):]
        doms = domain_labels(url)
        found: dict = {}

        # --- English name
        names = en_names[bid]
        if en_base and len(names) >= args.min_rows:
            n = len(en_base.split())
            seen: collections.Counter = collections.Counter()
            casing: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
            for name in names:
                hits = {w for w in windows(name, n) if fuzz.ratio(key(w), key(en_base)) >= SIMILAR_EN
                        or fuzz.ratio(key(w), key(cn_base)) >= SIMILAR_EN}
                hits |= {w for w in windows(name, max(1, n - 1)) if n > 1 and fuzz.ratio(key(w), key(en_base)) >= 85}
                # the website's own name, however far from the stored one ("Feri" -> fairy.co.uk)
                hits |= {w for k in (1, 2) for w in windows(name, k) if len(key(w)) >= 4 and key(w) in doms}
                for w in hits:
                    seen[key(w)] += 1
                    casing[key(w)][w] += 1
            stored = key(en_base)
            stored_share = sum(stored in key(x) for x in names) / len(names)

            def votes(k: str) -> list[str]:
                v = []
                if any(lab == k or (len(k) >= 4 and lab.startswith(k)) for lab in doms):
                    v.append("website")
                if hr[k] >= HR_MIN_ROWS:
                    v.append(f"croatia:{hr[k]}")
                if seen[k] / len(names) >= TRANSLATOR_SHARE:
                    v.append(f"translator:{seen[k]}/{len(names)}")
                return v
            best = max((k for k in seen if k != stored), key=lambda k: (len(votes(k)), seen[k]), default=None)
            if best and stored_share < STORED_RARE and len(votes(best)) >= 2 and len(votes(best)) > len(votes(stored)):
                spelled = casing[best].most_common(1)[0][0]
                if spelled.isupper() or spelled.islower():
                    spelled = " ".join(w[:1].upper() + w[1:].lower() for w in spelled.split())
                found["en"] = {"from": en, "to": spelled + suffix_en, "votes": votes(best),
                               "stored_votes": votes(stored), "stored_share": round(stored_share, 2)}

        # --- Macedonian name, as the chains print it
        listing_cyr: collections.Counter = collections.Counter()
        chains: dict[str, set] = collections.defaultdict(set)
        n = len(cn_base.split())
        for raw, chain in raws[bid]:
            for w in {w for w in windows(raw, n) if re.search(r"[А-Яа-яЃЌЉЊЏЅЈѓќљњџѕј]", w)
                      and not re.search(r"[A-Za-z0-9]", w) and fuzz.ratio(key(w), key(cn_base)) >= SIMILAR
                      and abs(len(key(w)) - len(key(cn_base))) <= max(2, 0.3 * len(key(cn_base)))}:
                listing_cyr[w.upper()] += 1
                chains[w.upper()].add(chain)
        if listing_cyr:
            top, cnt = listing_cyr.most_common(1)[0]
            if (mk_spelling(top) != mk_spelling(cn_base) and cnt / len(raws[bid]) >= MK_SHARE
                    and len(chains[top]) >= MK_MIN_CHAINS
                    and sum(c for w, c in listing_cyr.items() if key(w) == key(cn_base)) < 0.2 * cnt):
                found["mk"] = {"from": cn, "to": " ".join(w[:1] + w[1:].lower() for w in top.split()) + suffix_cn,
                               "listings": f"{cnt}/{len(raws[bid])}", "chains": len(chains[top])}
        if found:
            proposals.append({"brand": cn, "brand_en": en, "website_url": url, "rows": len(raws[bid]), **found})

    proposals.sort(key=lambda p: -p["rows"])
    ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    out = LOG_DIR / f"brand_name_proposals_{ts}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(proposals, ensure_ascii=False, indent=1))
    ops = [["rename", p["brand"], p.get("mk", {}).get("to", p["brand"]), p.get("en", {}).get("to", p["brand_en"])]
           for p in proposals]
    ops_out = LOG_DIR / f"brand_name_renames_{ts}.json"
    ops_out.write_text(json.dumps(ops, ensure_ascii=False, indent=1))
    n_en = sum("en" in p for p in proposals)
    n_mk = sum("mk" in p for p in proposals)
    print(f"{len(proposals)} brand(s): {n_en} English and {n_mk} Macedonian name(s) proposed")
    for p in proposals:
        line = f"{p['rows']:5}  {p['brand']} / {p['brand_en']}"
        if "en" in p:
            line += f"\n         en -> {p['en']['to']}  {p['en']['votes']} (stored: {p['en']['stored_votes']}, in {p['en']['stored_share']:.0%})"
        if "mk" in p:
            line += f"\n         mk -> {p['mk']['to']}  (listings {p['mk']['listings']}, {p['mk']['chains']} chains)"
        print(line)
    print(f"evidence: {out}\nrenames for brand_fix_ops.py (review first): {ops_out}")


if __name__ == "__main__":
    main()
