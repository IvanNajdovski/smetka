"""Finds product lines split across two brands (the Lovita case).

A maker and its line are both brands ("Рошен" and "Ловита"); when some
chains' listings land on the maker and others on the line, the same product
sits under two brands. find_gold_duplicates.py and the nightly audit only
compare products of one brand, so those gold products are never merged:
Lovita had 15 duplicate pairs (2026-12-08).

A pair of brands is flagged when each holds listings that name the other
(two or more each way): rows under Рошен saying "РОШЕН ЛОВИТА ..." and rows
under Ловита saying "РОШЕН ЛОВИТА ...". Names are matched as whole words
after transliteration (brand_name_key), so either script counts; a brand
whose name is part of the other's ("Лукс" in "Жито Лукс") is not a mention.
A person's "these are fine" goes in data/line_split_ok.txt ("A | B").

For each pair it also lists the likely duplicate gold across the two
brands: same department, unit, size and pack count, no chain in common,
the same numbers in the name, and names at least MIN_NAME_SCORE alike once
both brands' words are dropped. A candidate list for a person, not a
verdict: fix with the brand-fix-pass skill (move the line's rows, add a
brand_rules.py rule), then merge the pairs that are the same product.

    uv run python find_line_splits.py            # count + top pairs
    uv run python find_line_splits.py --write    # also the full list as
        data/logs/line_splits_<ts>.jsonl (one brand pair per line)

quality_checks.py reports the count daily (b16_line_split_brands).
"""

import argparse
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from itertools import product
from pathlib import Path

from rapidfuzz import fuzz

import build_gold_products as bgp
import db
from brand_rules import brand_name_key

MIN_MENTIONS = 2  # listings each way
MIN_NAME_SCORE = 85
MIN_NAME_LETTERS = 4  # a shorter brand name ("Био", "Лук") is too common a word
EXAMPLES = 5
OK_FILE = Path(__file__).resolve().parent / "data" / "line_split_ok.txt"
_NUMBER = re.compile(r"\d+(?:[.,]\d+)?")


def name_keys(text: str | None) -> tuple[str, ...]:
    """The words of `text`, each transliterated and normalized."""
    return tuple(k for k in (brand_name_key(w) for w in re.split(r"\W+", text or "")) if k)


def reviewed_ok(path: Path = OK_FILE) -> set[frozenset]:
    """Brand pairs a person checked: "Рошен | Ловита" per line."""
    if not path.exists():
        return set()
    return {frozenset(p.strip() for p in line.split("|"))
            for line in path.read_text(encoding="utf-8").splitlines()
            if "|" in line and not line.lstrip().startswith("#")}


def mentions(brand_names: dict[str, list[str]], listings) -> dict[tuple[str, str], list[str]]:
    """(brand a listing is filed under, other brand its text names) -> raw strings.

    brand_names: brand id -> its names; listings: (brand id, raw string)."""
    seqs = {b: {name_keys(n) for n in names if len("".join(name_keys(n))) >= MIN_NAME_LETTERS}
            for b, names in brand_names.items()}
    by_first: dict[str, list[tuple[str, tuple]]] = defaultdict(list)
    for b, ss in seqs.items():
        for s in ss:
            by_first[s[0]].append((b, s))
    out: dict[tuple[str, str], list[str]] = defaultdict(list)
    for filed, raw in listings:
        words = name_keys(raw)
        own = seqs.get(filed, set())
        named = set()
        for i, w in enumerate(words):
            for other, s in by_first.get(w, ()):
                if other == filed or other in named or words[i:i + len(s)] != s:
                    continue
                # "Лукс" inside "Жито Лукс": the listing names its own brand
                if any(set(s) <= set(o) for o in own):
                    continue
                named.add(other)
                out[(filed, other)].append(raw)
    return out


def split_pairs(found: dict[tuple[str, str], list[str]], min_mentions: int = MIN_MENTIONS) -> list[tuple[str, str]]:
    """Brand pairs that name each other at least min_mentions times each way."""
    return sorted({tuple(sorted((a, b))) for (a, b), raws in found.items()
                   if len(raws) >= min_mentions and len(found.get((b, a), ())) >= min_mentions})


def _strip_words(name: str, words: set[str]) -> str:
    return " ".join(w for w in (name or "").split() if not set(name_keys(w)) & words)


def duplicate_gold(gold: list[tuple], a: str, b: str, brand_words: set[str]) -> list[dict]:
    """Likely duplicates between brand a's and brand b's gold.

    gold rows: (id, name, category_id, unit_type, size_value, package_size,
    brand_id, chains frozenset)."""
    side = {a: [g for g in gold if g[6] == a], b: [g for g in gold if g[6] == b]}
    out = []
    for x, y in product(side[a], side[b]):
        if x[7] & y[7] or (bgp._department(x[2]), x[3], x[4], x[5]) != (bgp._department(y[2]), y[3], y[4], y[5]):
            continue
        nx, ny = _strip_words(x[1], brand_words), _strip_words(y[1], brand_words)
        if set(_NUMBER.findall(nx)) != set(_NUMBER.findall(ny)):
            continue
        score = fuzz.token_sort_ratio(bgp._script_normalize(nx), bgp._script_normalize(ny))
        if score >= MIN_NAME_SCORE:
            out.append({"score": round(score, 1), "a_gold": x[0], "a": x[1], "b_gold": y[0], "b": y[1]})
    return sorted(out, key=lambda p: -p["score"])


def line_splits(conn) -> list[dict]:
    """Every flagged brand pair, the most likely duplicate gold first."""
    brands = {bid: (mk, en) for bid, mk, en in conn.execute(
        """select b.id::text, b.canonical_name, b.canonical_name_en from brands b
           where exists (select 1 from silver_products s where s.brand_id = b.id)""")}
    found = mentions({b: [n for n in names if n] for b, names in brands.items()},
                     conn.execute("select brand_id::text, raw_string from silver_products where brand_id is not null"))
    ok = reviewed_ok()
    pairs = [(a, b) for a, b in split_pairs(found) if frozenset((brands[a][0], brands[b][0])) not in ok]
    if not pairs:
        return []
    bgp.load_departments(conn)
    ids = sorted({x for p in pairs for x in p})
    gold = [(g, n, c, u, s, p, br, frozenset(ch or ())) for g, n, c, u, s, p, br, ch in conn.execute(
        """select g.id::text, g.canonical_name, g.category_id::text, g.unit_type, g.size_value, g.package_size,
                  g.brand_id::text, array_agg(distinct s.chain_id::text)
           from gold_products g
           join silver_products_gold_product l on l.gold_product_id = g.id
           join silver_products s on s.id = l.silver_product_id
           where g.brand_id::text = any(%s)
           group by g.id""", (ids,))]
    out = []
    for a, b in pairs:
        words = {k for n in (*brands[a], *brands[b]) if n for k in name_keys(n)}
        out.append({
            "a": {"id": a, "name": brands[a][0], "naming_b": len(found[(a, b)]), "examples": found[(a, b)][:EXAMPLES]},
            "b": {"id": b, "name": brands[b][0], "naming_a": len(found[(b, a)]), "examples": found[(b, a)][:EXAMPLES]},
            "gold_pairs": duplicate_gold(gold, a, b, words),
        })
    out.sort(key=lambda r: (-len(r["gold_pairs"]), -(r["a"]["naming_b"] + r["b"]["naming_a"]), r["a"]["name"]))
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--write", action="store_true", help="write the full list to data/logs/")
    args = ap.parse_args()
    with db.connect() as conn:
        conn.read_only = True
        splits = line_splits(conn)
    dups = sum(len(s["gold_pairs"]) for s in splits)
    print(f"{len(splits)} brand pair(s) split across a line, {dups} likely duplicate gold pair(s) between them")
    for s in splits[:25]:
        a, b = s["a"], s["b"]
        print(f"  {a['name']} <-> {b['name']}: {a['naming_b']} / {b['naming_a']} listings, {len(s['gold_pairs'])} gold pair(s)")
        print(f"      {a['examples'][0]}  ||  {b['examples'][0]}")
    if args.write:
        bgp.MULTI_MERGE_LOG_DIR.mkdir(parents=True, exist_ok=True)
        out = bgp.MULTI_MERGE_LOG_DIR / f"line_splits_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.jsonl"
        out.write_text("".join(json.dumps(s, ensure_ascii=False) + "\n" for s in splits))
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
