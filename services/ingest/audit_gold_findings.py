"""Nightly audit for wrong matches and duplicate products, into
gold_audit_findings (migration 0094) for a person to work through. It only
reads the catalogue: nothing is merged, split or moved here.

Checks on each gold product with 2+ listings (wrong matches):
  price_outlier   a chain's regular price is more than PRICE_RATIO above or
                  below the other chains' median (two chains: the two are
                  that far apart). A chain's price is the median of its days
                  in the last PRICE_WINDOW_DAYS of gold_chain_prices, at the
                  regular price during promotions: chains publish on
                  different days, and a one-day blip doesn't move a median
  word_conflict   listings whose own words contradict: curated opposites
                  (vacuum vs loose, frozen vs canned, beans vs ground...),
                  "без X" vs X, variant_guard's groups (flavour, colour, fat
                  %...), and one-sided markers (refill, kids, wholegrain, bio,
                  frozen) when the marked chains' price also differs by
                  MARKER_PRICE_RATIO. A word one listing leaves out is a gap,
                  never a conflict on its own.
                  Also a chain whose listings lack a word all other chains
                  share, priced ODD_PRICE_RATIO away (odd_listing).
  category_split  listings filed under different departments (strength 1) or
                  categories (0.6)
  brand_mismatch, code_conflict, size_conflict
                  gold_audit.py's checks: a listing naming another brand
                  family and not its own, different manufacturer article
                  codes, sizes more than 10% apart or other pack counts
Checks on pairs of gold products (duplicates):
  same_name       two products with the same name (case and spaces ignored)
  near_duplicate  find_gold_duplicates' rules, looser (NEAR_SET_MIN /
                  NEAR_SORT_MIN): same brand, size and name numbers, no chain
                  in common, names alike, no variant conflict
Checks on pairs of brands:
  line_split      a maker and its line both brands (Рошен / Ловита), each
                  one's listings naming the other (find_line_splits.py). The
                  products are the likeliest duplicate pair between them, if
                  any; the evidence lists the rest. Scored >= LINE_SPLIT_DUP_SCORE
                  only with a duplicate pair: without one only which brand
                  page a product shows on differs.
Pairs already queued or rejected in gold_merge_candidates are skipped.

Score = strength (how sure the evidence is) x impact (chains with a price
in the window, users who buy it, receipt lines; a held product counts less) x
(1 + 0.5 per other kind on the same product). The admin lists the highest
first.

Rows are keyed by (kind, fingerprint), the fingerprint hashing the listings
the check saw. See the migration for how open / correct / fixed / gone move.

    uv run python audit_gold_findings.py [--day YYYY-MM-DD]          # dry run: report only
    uv run python audit_gold_findings.py --day YYYY-MM-DD --apply    # write findings
    uv run python audit_gold_findings.py --ids FILE                  # only these gold ids (dry run)

Writes data/logs/gold_audit_findings_<YYYYMMDD>.md either way.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import re
import statistics
from collections import Counter, defaultdict
from pathlib import Path

import db
import find_gold_duplicates as fgd
import find_line_splits as fls
import gold_audit as ga
import variant_guard as vg
from build_gold_products import load_brand_families

LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"

PRICE_RATIO = 1.6
PRICE_WINDOW_DAYS = 7     # a chain's price = the median of its days in this window
PRODUCE_DEPT = "Fruit & Vegetables"
PRODUCE_PRICE_WEIGHT = 0.3  # per kg at one chain, per piece at another: rarely a wrong match
MARKER_PRICE_RATIO = 1.25
NEAR_SET_MIN = 85
NEAR_SORT_MIN = 60
NEAR_MIN_SCORE = 86       # mean of the two name scores
NEAR_PRICE_RATIO = 1.3    # one product twice sells at about one price
SAME_NAME_MAX_GROUP = 6   # bigger groups are generic names ("БАНАНИ"), not duplicates
HELD_IMPACT = 0.5         # a product not released yet is hidden from shoppers
REPORT_TOP = 60
LINE_SPLIT_DUP_SCORE = 4.0   # a brand pair with a likely duplicate gold pair: the queue's floor
LINE_SPLIT_PER_DUP = 1.5     # each further duplicate pair
LINE_SPLIT_MAX_PLAIN = 3.0   # a pair with no duplicate stays under the floor
LINE_SPLIT_EVIDENCE_PAIRS = 10
# gold_audit check -> (kind, strength); its "variant" check is word_conflict's
BRAND_AT_PRICE_WEIGHT = 0.3  # brand_mismatch whose chain prices like the others
GOLD_AUDIT_KINDS = {"brand": ("brand_mismatch", 1.2), "code": ("code_conflict", 1.5), "size": ("size_conflict", 1.0)}

# Opposites: a listing naming only one side and another naming only another
# side contradict. A listing naming two sides conflicts with neither.
# Stems are folded (variant_guard.fold), so Spar's Latin spelling hits them;
# stems under 4 letters must be whole words.
_RAW_OPPOSITES: dict[str, tuple[tuple[str, ...], ...]] = {
    # Osogovski vacuum-packed vs loose counter cheese (2026-12-04)
    "vacuum-loose": (("вакум", "vakum"), ("рефус", "refus", "ринфуз", "rinfuz")),
    # PKB frozen corn vs canned (2026-12-04)
    "frozen-canned": (("замрзн", "смрзн", "zamrzn", "smrzn", "frozen"),
                      ("конзерв", "konzerv", "лименк", "limenk", "стерилиз", "steriliz")),
    # Kibela coconut vs cocoa (2026-12-04)
    # (cocoa only: Bounty is coconut in chocolate, and Spar calls it chocolate)
    "coconut-cocoa": (("кокос", "kokos"), ("какао", "kakao")),
    "powder-liquid": (("прашок", "prasok"), ("течен", "течн", "tecen", "tecn")),
    "coffee-form": (("капсул", "kapsul"), ("мелен", "melen", "зрно", "зрна", "zrno", "zrna", "инстант", "instant")),
    "bean-ground": (("зрно", "зрна", "zrno", "zrna"), ("мелен", "melen")),
    "dishwasher-form": (("таблет", "tablet", "tabs"), ("прашок", "prasok", "гел", "gel")),
    "pet-food-form": (("гранул", "granul", "крокет", "kroket"), ("паштет", "pastet", "пауч", "pauc", "конзерв", "konzerv")),
    # Megle butter merged with KAM's Megle kajmak and Vero's spread (2026-12-04)
    "spread": (("путер", "puter"), ("кајмак", "kajmak"), ("маргарин", "margarin"), ("намаз", "namaz")),
}
# One-sided markers: the other listing just doesn't say it, so the words alone
# prove nothing. They count only when the marked chains' price also differs.
_RAW_MARKERS: dict[str, tuple[str, ...]] = {
    # Vileda mop refill merged with the mop (2026-12-04)
    "refill": ("резервн", "rezervn", "рефил", "refil", "дополн", "dopoln"),
    "kids": ("детск", "detsk", "kids", "кидс", "junior", "џуниор", "dzunior"),
    # KAM wholegrain macaroni (2026-12-04)
    "wholegrain": ("интеграл", "integral", "полнозрн", "polnozrn"),
    "organic": ("био", "bio", "органск", "organsk", "organic"),
    "frozen": ("замрзн", "смрзн", "zamrzn", "smrzn", "frozen"),
}
# names that differ by one of these aren't one product twice (Hell Zero vs Hell)
_RAW_NAME_MARKERS = {**_RAW_MARKERS, "diet": ("зеро", "zero", "лајт", "lajt", "light", "диет", "diet")}
OPPOSITES = {g: tuple(tuple(vg.fold(s) for s in side) for side in sides) for g, sides in _RAW_OPPOSITES.items()}
MARKERS = {g: tuple(vg.fold(s) for s in m) for g, m in _RAW_MARKERS.items()}
NAME_MARKERS = {g: tuple(vg.fold(s) for s in m) for g, m in _RAW_NAME_MARKERS.items()}
_BEZ = {"bez", "non"}  # "без" / Spar's "BEZ" / "НОН-ФЛУОР", folded
_FREE = {"fri", "free"}  # "ГЛУТЕН ФРИ" says without, like "БЕЗ ГЛУТЕН"
_ZERO = _BEZ | {"zero", "nula"}  # "ЗЕРО ШЕЌЕР" too


def fingerprint(*silver_id_sets) -> str:
    """md5 of the listings a check saw; one sorted set per product, in the
    products' order (a pair is stored with the lower gold id first)."""
    text = "|".join(",".join(sorted(ids)) for ids in silver_id_sets)
    return hashlib.md5(text.encode()).hexdigest()


def tokens(raw: str) -> list[str]:
    """variant_guard.tokens, plus Spar's "]" for "ќ" ("LE]A" is ЛЕЌА)"""
    return vg.tokens(raw.replace("]", "ќ"))


def _hits(toks: list[str], stems: tuple[str, ...]) -> bool:
    return any(vg._stem_match(t, s) for t in toks for s in stems)


# ---------------------------------------------------------------- price

def chain_prices(days: dict[str, dict[str, float]]) -> dict[str, float]:
    """{day: {chain: price}} -> {chain: median of its days}"""
    by = defaultdict(list)
    for d in days.values():
        for c, p in d.items():
            if p and p > 0:
                by[c].append(p)
    return {c: statistics.median(v) for c, v in by.items()}


def price_outliers(prices: dict[str, float]) -> dict | None:
    """prices: {chain: price}. A chain is odd when its price is more than
    PRICE_RATIO from the other chains' median; with two chains both are odd
    when they are that far apart. Returns the evidence, or None."""
    if len(prices) < 2:
        return None
    odd = []
    for c, p in prices.items():
        others = statistics.median(v for k, v in prices.items() if k != c)
        if p > PRICE_RATIO * others or p * PRICE_RATIO < others:
            odd.append(c)
    if not odd:
        return None
    return {"prices": {c: round(p, 2) for c, p in sorted(prices.items())}, "odd": sorted(odd),
            "ratio": round(max(prices.values()) / min(prices.values()), 2)}


UNIT_FIT = 1.3           # price x count within this of the others: priced per piece or per carton
UNIT_PRICE_WEIGHT = 0.3  # a pricing problem, not a wrong match


def _counts(raws: list[str]) -> set[int]:
    """pack counts the listings name: "x30", "/20", "20 КЕСИ", "12/1" """
    out = set()
    for raw in raws:
        for n in re.findall(r"(?<![\d.,])(\d{1,3})(?![\d.,]*\s*(?:г|гр|gr|g|кг|kg|мл|ml|л|l|мг|mg|%|см|cm)\b)", raw.lower()):
            if 5 <= int(n) <= 200:  # small counts would explain any ordinary price gap
                out.add(int(n))
    return out


def unit_priced(po: dict, raws: list[str]) -> dict[str, int] | None:
    """{low chain: count} when every price is either about the top one or the
    top one divided by a pack count the listings name (Viola's "(x1)" per
    sachet against a box of 30, Zegin's carton "/20" against single bars);
    else None"""
    prices = po["prices"]
    top = max(prices.values())
    counts = sorted(_counts(raws))
    out = {}
    for c, p in prices.items():
        if top <= PRICE_RATIO * p:
            continue
        n = next((n for n in counts if max(p * n, top) <= UNIT_FIT * min(p * n, top)), None)
        if n is None:
            return None
        out[c] = n
    return out or None


def price_strength(ratio: float) -> float:
    return min(4.0, math.log(max(ratio, PRICE_RATIO)) / math.log(PRICE_RATIO))


# ---------------------------------------------------------------- words

def _sides(toks: list[str]) -> dict[str, set[int]]:
    out = {}
    for g, sides in OPPOSITES.items():
        s = {i for i, stems in enumerate(sides) if _hits(toks, stems)}
        if s:
            out[g] = s
    return out


def _bez_words(toks: list[str]) -> set[str]:
    """words a listing says it is without: "БЕЗ ЛАКТОЗА" -> {"laktoza"}"""
    return {toks[i + 1] for i, t in enumerate(toks[:-1]) if t in _BEZ and len(toks[i + 1]) >= 4 and not toks[i + 1].isdigit()}


def _says_with(toks: list[str], word: str) -> bool:
    """the listing names `word` (stem of up to 6 letters) not right after "без" """
    stem = word[:6]
    return any(t.startswith(stem) and (i == 0 or toks[i - 1] not in _ZERO) and (i + 1 == len(toks) or toks[i + 1] not in _FREE)
               for i, t in enumerate(toks))


def word_conflicts(listings: list[dict]) -> list[dict]:
    """listings: {"id", "chain", "raw"}. Contradictions between any two
    listings (one chain's two listings included)."""
    toks = [tokens(m["raw"]) for m in listings]
    sides = [_sides(t) for t in toks]
    bez = [_bez_words(t) for t in toks]
    members = [vg.variant_members(m["raw"]) for m in listings]
    out, seen = [], set()
    for i in range(len(listings)):
        for j in range(i + 1, len(listings)):
            a, b = listings[i], listings[j]
            found = []
            for g in sides[i].keys() & sides[j].keys():
                if len(sides[i][g]) == 1 and len(sides[j][g]) == 1 and sides[i][g] != sides[j][g]:
                    found.append(g)
            for x, y, w in ((i, j, bez[i]), (j, i, bez[j])):
                for word in sorted(w):
                    if _says_with(toks[y], word) and not _says_with(toks[x], word):
                        found.append(f"без {word}")
            found += [f"variant:{g}" for g in vg._conflicts(members[i], members[j])]
            for g in found:
                key = (g, frozenset((a["raw"], b["raw"])))
                if key in seen:
                    continue
                seen.add(key)
                out.append({"what": g, "a": {"chain": a["chain"], "raw": a["raw"]}, "b": {"chain": b["chain"], "raw": b["raw"]}})
    return out


def marker_conflicts(listings: list[dict], prices: dict[str, float]) -> list[dict]:
    """One-sided markers backed by price: the chains whose listings carry the
    marker are priced MARKER_PRICE_RATIO away from the chains whose don't.
    prices: {chain: price} (chain_prices)."""
    toks = [tokens(m["raw"]) for m in listings]
    out = []
    for g, stems in MARKERS.items():
        marked = {m["chain"] for m, t in zip(listings, toks) if _hits(t, stems)}
        plain = {m["chain"] for m, t in zip(listings, toks) if not _hits(t, stems)} - marked
        if not marked or not plain:
            continue
        pm = [prices[c] for c in marked if prices.get(c)]
        pp = [prices[c] for c in plain if prices.get(c)]
        if not pm or not pp:
            continue
        r = statistics.median(pm) / statistics.median(pp)
        if r >= MARKER_PRICE_RATIO or r * MARKER_PRICE_RATIO <= 1:
            out.append({"what": f"marker:{g}", "marked": sorted(marked), "plain": sorted(plain), "price_ratio": round(r, 2),
                        "raws": [m["raw"] for m, t in zip(listings, toks) if _hits(t, stems)][:3]})
    return out


ODD_PRICE_RATIO = 1.25
_STEM = 5


def _stems(raw: str) -> set[str]:
    return {t[:_STEM] for t in tokens(raw) if len(t) >= 4 and not any(ch.isdigit() for ch in t)}


def odd_listings(listings: list[dict], prices: dict[str, float]) -> list[dict]:
    """A chain whose listings lack a word every other chain's listings share
    (2+ other chains), priced ODD_PRICE_RATIO away from them: Montenegro's
    plain protein yogurt (39) in Grekos banana & peanut (~50)."""
    by_chain = defaultdict(set)
    for m in listings:
        by_chain[m["chain"]] |= _stems(m["raw"])
    out = []
    for c, words in by_chain.items():
        others = [w for k, w in by_chain.items() if k != c]
        if len(others) < 2 or not prices.get(c):
            continue
        shared = set.intersection(*others) - words
        op = [prices[k] for k in by_chain if k != c and prices.get(k)]
        if not shared or not op:
            continue
        r = prices[c] / statistics.median(op)
        if r >= ODD_PRICE_RATIO or r * ODD_PRICE_RATIO <= 1:
            out.append({"what": "odd_listing", "chain": c, "lacks": sorted(shared), "price_ratio": round(r, 2),
                        "raws": [m["raw"] for m in listings if m["chain"] == c][:3]})
    return out


# ---------------------------------------------------------------- categories

def category_split(listings: list[dict]) -> tuple[dict, float] | None:
    """listings: {"chain", "raw", "dept", "cat"} (English names). Different
    departments: strength 1; one department, different categories: 0.6 (the
    admin's Categories tab settles which; here it's a hint of a wrong match:
    Spar's lentils in a peeled-tomato product)."""
    for key, strength in (("dept", 1.0), ("cat", 0.6)):
        by = defaultdict(list)
        for m in listings:
            if m.get(key):
                by[m[key]].append(f"{m['chain']}: {m['raw']}")
        if len(by) >= 2:
            return {"level": "department" if key == "dept" else "category",
                    "groups": {d: v[:4] for d, v in sorted(by.items())}}, strength
    return None


# ---------------------------------------------------------------- duplicates

def _norm_name(name: str) -> str:
    return " ".join((name or "").lower().split())


def same_name_pairs(products: dict[str, dict], skip: set[frozenset]) -> list[tuple[str, str, dict, float]]:
    """(gold a, gold b, evidence, strength) for products sharing a name."""
    groups = defaultdict(list)
    for gid, p in products.items():
        if p["name"]:
            groups[_norm_name(p["name"])].append(gid)
    out = []
    for name, ids in groups.items():
        if len(ids) < 2 or len(ids) > SAME_NAME_MAX_GROUP:
            continue
        ids = sorted(ids)
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                if frozenset((a, b)) in skip:
                    continue
                pa, pb = products[a], products[b]
                same_size = pa["size"] == pb["size"]
                shared = sorted(pa["chains"] & pb["chains"])
                # same size, no shared chain: likely one product twice; a shared
                # chain or another size: two products that need telling apart
                strength = 2.0 if same_size and not shared else 1.0 if same_size else 0.6
                # both only at the one chain: two of its products need telling
                # apart (a naming job), rarely one product twice
                if len(pa["chains"]) == 1 and pa["chains"] == pb["chains"]:
                    strength = 0.3
                out.append((a, b, {"name": pa["name"], "sizes": [pa["size_text"], pb["size_text"]],
                                   "chains": [sorted(pa["chains"]), sorted(pb["chains"])], "shared_chains": shared,
                                   "status": [pa["status"], pb["status"]]}, strength))
    return out


def names_differ(a: str, b: str) -> bool:
    """two product names that name different things: a variant conflict, an
    opposite or "без X" vs X, or a marker (refill, kids, zero...) on one only"""
    if vg.variant_conflict(a, b) or word_conflicts([{"chain": "", "raw": a}, {"chain": "", "raw": b}]):
        return True
    ta, tb = tokens(a), tokens(b)
    return any(_hits(ta, st) != _hits(tb, st) for st in NAME_MARKERS.values())


def near_duplicate_pairs(rows, skip: set[frozenset], slugs: dict[str, str] | None = None,
                         prices: dict[str, float] | None = None) -> list[tuple[str, str, dict, float]]:
    """find_gold_duplicates' pairs at looser thresholds (rows: its load()),
    minus pairs whose product names conflict (set vs single, flavours) or
    whose prices differ by more than NEAR_PRICE_RATIO. prices: {gold id:
    median chain price on the latest day}; slugs: chain id -> slug."""
    _, pairs = fgd.find_pairs(rows, skip, set_min=NEAR_SET_MIN, sort_min=NEAR_SORT_MIN)
    slugs, prices = slugs or {}, prices or {}
    out = []
    for score, s_set, s_sort, a, b in pairs:
        if score < NEAR_MIN_SCORE or names_differ(a["name"], b["name"]):
            continue
        pa, pb = prices.get(a["id"]), prices.get(b["id"])
        if pa and pb and max(pa, pb) > NEAR_PRICE_RATIO * min(pa, pb):
            continue
        x, y = sorted((a, b), key=lambda p: p["id"])
        out.append((x["id"], y["id"], {"names": [x["name"], y["name"]],
                                       "chains": [sorted(slugs.get(c, c) for c in x["chains"]), sorted(slugs.get(c, c) for c in y["chains"])],
                                       "prices": [pa, pb] if pa or pb else None, "token_set": s_set, "token_sort": s_sort},
                    round((score - 80) / 10, 2)))
    return out


def line_split_findings(splits: list[dict]) -> list[dict]:
    """find_line_splits.line_splits() rows -> findings. The fingerprint is
    the brand pair plus its duplicate gold pairs: "looks right" sticks while
    no new duplicate shows up, and more listings naming the other brand
    don't reopen it."""
    out = []
    for r in splits:
        a, b, pairs = r["a"], r["b"], r["gold_pairs"]
        mentions = a["naming_b"] + b["naming_a"]
        if pairs:
            score = LINE_SPLIT_DUP_SCORE + LINE_SPLIT_PER_DUP * (len(pairs) - 1)
        else:
            score = min(LINE_SPLIT_MAX_PLAIN, 1 + math.log2(mentions) / 2)
        top = pairs[0] if pairs else None
        gid, other = (sorted((top["a_gold"], top["b_gold"])) if top else (None, None))
        brands = sorted((a["id"], b["id"]))
        dup_keys = sorted("+".join(sorted((p["a_gold"], p["b_gold"]))) for p in pairs)
        out.append({"kind": "line_split", "gid": gid, "other": other,
                    "fingerprint": fingerprint(brands, dup_keys),
                    "evidence": {"a": a, "b": b, "duplicates": len(pairs),
                                 "gold_pairs": pairs[:LINE_SPLIT_EVIDENCE_PAIRS]},
                    "score": round(score, 3)})
    return out


# ---------------------------------------------------------------- loading

def totals_agree(members: list[dict]) -> bool:
    """sizes x pack counts agree (within 10%): 20 x 2 g = 40 g is one tea"""
    tot = {}
    for m in members:
        if m["size_value"] is not None and m["size_unit"]:
            tot.setdefault(m["size_unit"], []).append(float(m["size_value"]) * (m["package_size"] or 1))
    return len(tot) == 1 and all(max(v) <= 1.1 * min(v) for v in tot.values())


def load(conn, day: dt.date, ids: list[str] | None = None):
    listings: dict[str, list[dict]] = defaultdict(list)
    for gid, sid, chain, raw, dept, cat in conn.execute(
            """select l.gold_product_id::text, s.id::text, ch.slug, s.raw_string, d.name_en, c.name_en
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               join chains ch on ch.id = s.chain_id
               left join categories c on c.id = s.category_id
               left join categories d on d.id = coalesce(c.parent_id, c.id)"""):
        listings[gid].append({"id": sid, "chain": chain, "raw": raw, "dept": dept, "cat": cat})
    products = {}
    for gid, name, status, sv, su, ps in conn.execute(
            "select id::text, canonical_name, status, size_value, size_unit, coalesce(package_size, 1) from gold_products"):
        size = (str(float(sv)) if sv is not None else None, su, int(ps))
        products[gid] = {"name": name, "status": status, "size": size,
                         "size_text": f"{float(sv):g} {su}" + (f" x{ps}" if ps and ps != 1 else "") if sv is not None else None,
                         "chains": {m["chain"] for m in listings.get(gid, ())}}
    prices: dict[str, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    for gid, d, chain, p in conn.execute(
            """select p.gold_product_id::text, p.day::text, ch.slug, coalesce(p.regular, p.price)
               from gold_chain_prices p join chains ch on ch.id = p.chain_id
               where p.day between %s::date - %s and %s and not p.second_class and not p.short_dated and not p.reduced""", (day, PRICE_WINDOW_DAYS - 1, day)):
        prices[gid][d][chain] = float(p)
    users = dict(conn.execute("select gold_product_id::text, count(distinct user_id) from user_product_stats group by 1").fetchall())
    receipts = dict(conn.execute(
        "select gold_product_id::text, count(*) from receipt_lines where gold_product_id is not null group by 1").fetchall())
    if ids is not None:
        keep = set(ids)
        listings = defaultdict(list, {g: v for g, v in listings.items() if g in keep})
    return listings, products, prices, users, receipts


def impact(gid: str, products, prices, users, receipts, day: str) -> float:
    priced = chain_prices(prices.get(gid, {}))  # chains with a price in the window
    base = max(1, len(priced)) * (1 + math.log1p(users.get(gid, 0) + receipts.get(gid, 0) / 5))
    if not priced:
        base *= 0.3
    if products.get(gid, {}).get("status") != "released":
        base *= HELD_IMPACT
    return base


# ---------------------------------------------------------------- run

def find_all(conn, day: dt.date, ids: list[str] | None = None) -> tuple[list[dict], dict]:
    listings, products, prices, users, receipts = load(conn, day, ids)
    found: list[dict] = []

    def add(kind, gid, other, ev, strength):
        if other and other < gid:
            gid, other = other, gid
        sets = [[m["id"] for m in listings_all.get(gid, ())]]
        if other:
            sets.append([m["id"] for m in listings_all.get(other, ())])
        found.append({"kind": kind, "gid": gid, "other": other, "fingerprint": fingerprint(*sets),
                      "evidence": ev, "strength": strength})

    listings_all = listings if ids is None else load(conn, day)[0]
    odd_price: dict[str, set[str]] = {}
    for gid, ms in listings.items():
        if len(ms) < 2:
            continue
        cp = chain_prices(prices.get(gid, {}))
        po = price_outliers(cp)
        if po:
            # loose produce: one chain per kg, another per piece is common
            produce = sum(m["dept"] == PRODUCE_DEPT for m in ms) * 2 > len(ms)
            per = unit_priced(po, [m["raw"] for m in ms])
            if per:
                add("unit_price", gid, None, {**po, "per_unit": per}, price_strength(po["ratio"]) * UNIT_PRICE_WEIGHT)
            else:
                add("price_outlier", gid, None, po, price_strength(po["ratio"]) * (PRODUCE_PRICE_WEIGHT if produce else 1))
            odd_price[gid] = set(po["odd"]) if not per else set()
        conflicts = word_conflicts(ms) + marker_conflicts(ms, cp) + odd_listings(ms, cp)
        if conflicts:
            # opposites and "без X": 1.5; variant_guard or a priced marker: 1;
            # only a chain lacking a shared word: 0.5 (often a dropped brand word)
            whats = [c["what"] for c in conflicts]
            strength = (1.5 if any(not w.startswith(("variant:", "marker:", "odd_listing")) for w in whats)
                        else 1.0 if any(w != "odd_listing" for w in whats) else 0.5)
            add("word_conflict", gid, None, {"conflicts": conflicts[:6]}, strength)
        cs = category_split(ms)
        if cs:
            add("category_split", gid, None, *cs)
    # gold_audit's checks: a listing naming another brand family, different
    # manufacturer article codes, sizes more than 10% apart
    multi = [g for g, ms in listings.items() if len(ms) >= 2]
    load_brand_families(conn)
    codes, phrases = ga.code_index(conn), ga.brand_phrases(conn)
    for gid, ms in ga.load(conn, multi).items():
        flags = defaultdict(list)
        for x in ga.audit_product(ms, codes, phrases):
            if x["check"] in GOLD_AUDIT_KINDS:
                flags[x["check"]] += x["odd"]
        if "size" in flags and totals_agree(ms):
            del flags["size"]
        for check, odd in flags.items():
            strength = GOLD_AUDIT_KINDS[check][1]
            if check == "brand":
                # a brand word in the text at the others' price is mostly an
                # abbreviation ("PAM.", "ED") or a common word that is also a brand
                chain_of = {m["raw"]: m["chain"] for m in listings_all.get(gid, ())}
                bad = {chain_of.get(o.split(" [brand ")[0]) for o in odd}
                if not bad & odd_price.get(gid, set()):
                    strength *= BRAND_AT_PRICE_WEIGHT
            add(GOLD_AUDIT_KINDS[check][0], gid, None, {"listings": odd[:6]}, strength)
    skip = fgd.reviewed_pairs(conn)
    if ids is None:
        named = same_name_pairs(products, skip)
        for a, b, ev, s in named:
            add("same_name", a, b, ev, s)
        seen = {frozenset((a, b)) for a, b, _, _ in named}
        slugs = dict(conn.execute("select id::text, slug from chains").fetchall())
        latest = {g: statistics.median(cp.values()) for g, d in prices.items() if (cp := chain_prices(d))}
        for a, b, ev, s in near_duplicate_pairs(fgd.load(conn, None), skip | seen, slugs, latest):
            add("near_duplicate", a, b, ev, s)
    sday = day.isoformat()
    kinds_on = defaultdict(set)
    for f in found:
        for g in (f["gid"], f["other"]):
            if g:
                kinds_on[g].add(f["kind"])
    for f in found:
        imp = max(impact(g, products, prices, users, receipts, sday) for g in (f["gid"], f["other"]) if g)
        extra = len(kinds_on[f["gid"]]) - 1
        f["score"] = round(f["strength"] * imp * (1 + 0.5 * extra), 3)
    if ids is None:
        found += line_split_findings(fls.line_splits(conn))
    found.sort(key=lambda f: -f["score"])
    return found, {"listings": listings_all, "products": products}


def current_fingerprints(listings: dict[str, list[dict]]):
    def fp(gid, other):
        if gid is None or (other is None and gid not in listings) or (other and (other not in listings)):
            return None
        sets = [[m["id"] for m in listings.get(gid, ())]]
        if other:
            sets.append([m["id"] for m in listings.get(other, ())])
        return fingerprint(*sets)
    return fp


def write(conn, day: dt.date, found: list[dict], listings) -> Counter:
    stats = Counter()
    for f in found:
        row = conn.execute(
            """insert into gold_audit_findings (kind, gold_product_id, other_gold_product_id, fingerprint, evidence, score,
                                                first_seen_day, last_seen_day)
               values (%s, %s, %s, %s, %s, %s, %s, %s)
               on conflict (kind, fingerprint) do update set
                 evidence = excluded.evidence, score = excluded.score, last_seen_day = excluded.last_seen_day,
                 gold_product_id = excluded.gold_product_id, other_gold_product_id = excluded.other_gold_product_id,
                 status = case when gold_audit_findings.status in ('gone', 'fixed') then 'open' else gold_audit_findings.status end,
                 resolved_at = case when gold_audit_findings.status in ('gone', 'fixed') then null else gold_audit_findings.resolved_at end,
                 resolved_by = case when gold_audit_findings.status in ('gone', 'fixed') then null else gold_audit_findings.resolved_by end
               returning (xmax = 0), status""",
            (f["kind"], f["gid"], f["other"], f["fingerprint"], json.dumps(f["evidence"], ensure_ascii=False), f["score"], day, day)).fetchone()
        stats["new" if row[0] else ("still open" if row[1] == "open" else f"seen again, {row[1]}")] += 1
    # open rows this run didn't find: the listings changed (fixed) or the
    # condition went away on the same listings (gone). Matched by key, not
    # by last_seen_day, so a second run on the same day closes what the
    # first one found and a fix in between took away.
    seen = {(f["kind"], f["fingerprint"]) for f in found}
    fp = current_fingerprints(listings)
    for fid, kind, gid, other, fpr in conn.execute(
            """select id, kind, gold_product_id::text, other_gold_product_id::text, fingerprint
               from gold_audit_findings where status = 'open'""").fetchall():
        if (kind, fpr) in seen:
            continue
        # a brand pair no longer flagged, or its duplicate pairs changed:
        # someone moved listings or merged (fixed)
        status = "fixed" if kind == "line_split" else "gone" if fp(gid, other) == fpr else "fixed"
        conn.execute("update gold_audit_findings set status = %s, resolved_at = now() where id = %s", (status, fid))
        stats[status] += 1
    return stats


def report(day: dt.date, found: list[dict], ctx, stats: Counter | None, apply: bool) -> Path:
    per_kind = Counter(f["kind"] for f in found)
    lines = [f"# Gold audit findings — {day}" + ("" if apply else " (dry run)"), "",
             "found: " + ", ".join(f"{k} {n}" for k, n in per_kind.most_common()) + f" (total {len(found)})"]
    if stats:
        lines.append("written: " + ", ".join(f"{k} {n}" for k, n in stats.most_common()))
    lines.append("")
    products, listings = ctx["products"], ctx["listings"]
    for f in found[:REPORT_TOP]:
        p = products.get(f["gid"], {})
        if f["kind"] == "line_split":
            ev = f["evidence"]
            lines += [f"## line_split · {f['score']} · {ev['a']['name']} <-> {ev['b']['name']} ({ev['duplicates']} duplicate pair(s))",
                      f"- {ev['a']['examples'][0]}  ||  {ev['b']['examples'][0]}", ""]
            continue
        head = f"## {f['kind']} · {f['score']} · {p.get('name')}  `{f['gid']}`"
        if f["other"]:
            head += f" + {products.get(f['other'], {}).get('name')}  `{f['other']}`"
        lines.append(head)
        for g in (f["gid"], f["other"]):
            for m in (listings.get(g, []) if g else [])[:8]:
                lines.append(f"- {m['chain']}: {m['raw']}")
        lines.append(f"  - {json.dumps(f['evidence'], ensure_ascii=False)[:400]}")
        lines.append("")
    LOGS.mkdir(parents=True, exist_ok=True)
    md = LOGS / f"gold_audit_findings_{day:%Y%m%d}.md"
    md.write_text("\n".join(lines))
    return md


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--day", type=dt.date.fromisoformat, default=dt.date.today(), help="the price day (gold_chain_prices)")
    ap.add_argument("--apply", action="store_true", help="write gold_audit_findings (default: report only)")
    ap.add_argument("--ids", help="file of gold ids: check only these (always a dry run)")
    args = ap.parse_args()
    ids = [l.strip() for l in open(args.ids) if l.strip()] if args.ids else None
    apply = args.apply and ids is None
    with db.connect() as conn:
        if not apply:
            conn.read_only = True
        found, ctx = find_all(conn, args.day, ids)
        stats = None
        if apply:
            stats = write(conn, args.day, found, ctx["listings"])
            conn.commit()
    md = report(args.day, found, ctx, stats, apply)
    print(open(md).read().split("\n\n", 2)[1])
    print(md)


if __name__ == "__main__":
    main()
