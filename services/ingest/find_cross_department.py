"""Finds gold products that look like one product filed in two departments.

multi-chain-merge only compares products within a department, so when one
chain's listing sits in the wrong one (a cracker under "Слатки и десерти",
another chain's under "Снек производи") the two never meet and the product
is never compared across chains. A pair is flagged when both gold products:

  - are in scope and have members,
  - share brand family, unit type, size and pack count,
  - have no chain in common (a chain lists a product once),
  - sit in different departments,
  - have names at least MIN_NAME_SCORE alike (rapidfuzz token_sort_ratio,
    script-normalized, with the leading brand words dropped: "ПОДРАВКА
    Ванилино" and "ЛИНО Ванилино" are one family, different line names).

Read-only. A candidate list, not a verdict: on 2026-10-12 the 494 pairs it
found went to three independent judges, and departments were changed and
pairs merged only where they agreed. Some pairs are genuinely different
products (two flavors one word apart) and stay flagged.

    uv run python find_cross_department.py            # count + top examples
    uv run python find_cross_department.py --write    # also the full list as
        data/logs/cross_department_pairs_<ts>.jsonl (one pair per line)

quality_checks.py reports the count daily (g32_cross_department).
"""

import argparse
import json
import re
from datetime import datetime, timezone
from itertools import combinations

from rapidfuzz import fuzz

import build_gold_products as bgp
import db

MIN_NAME_SCORE = 85

_HAS_LETTER = re.compile(r"[^\W\d_]")


def strip_brand_words(name: str) -> str:
    """Drops the leading all-capitals words: display names put the brand
    first in capitals ("САНДЕЈ Пиварки 350г" -> "Пиварки 350г"). Keeps at
    least the last word."""
    words = name.split()
    i = 0
    while i < len(words) - 1 and words[i] == words[i].upper() and _HAS_LETTER.search(words[i]):
        i += 1
    return " ".join(words[i:])


def name_score(a: str, b: str) -> float:
    return fuzz.token_sort_ratio(
        bgp._script_normalize(strip_brand_words(a or "")), bgp._script_normalize(strip_brand_words(b or ""))
    )


def _category_paths(conn) -> dict[str, str]:
    return {cid: path for cid, path in conn.execute(
        """select c.id::text, coalesce(p.name || ' › ', '') || c.name
           from categories c left join categories p on p.id = c.parent_id"""
    )}


def cross_department_pairs(conn, min_score: float = MIN_NAME_SCORE) -> list[dict]:
    """Every flagged pair, best name score first, as
    {id, score, a_gold, b_gold, a: {name, category_id, category, listings}, b: ...}."""
    bgp.load_departments(conn)
    bgp.load_brand_families(conn)
    rows = [r for r in bgp.gold_products_with_chains(conn) if r[7] is not None and r[3] is not None]
    # block on everything but the category; a department differing is the point
    blocks = bgp.group_merge_candidates(rows, require_brand=True, brand_key=bgp._family, category_key=lambda _: None)
    paths = _category_paths(conn)

    def side(r: tuple) -> dict:
        return {"name": r[1], "category_id": r[3], "category": paths.get(r[3], r[3]),
                "listings": [f"{chain}: {raw}" for chain, raw in r[9]]}

    found = []
    for block in blocks:
        for a, b in combinations(block, 2):
            if a[8] & b[8] or bgp._department(a[3]) == bgp._department(b[3]):
                continue
            score = name_score(a[1], b[1])
            if score >= min_score:
                found.append((score, a, b))
    found.sort(key=lambda t: (-t[0], t[1][1] or ""))
    return [{"id": f"p{i}", "score": round(score, 1), "a_gold": a[0], "b_gold": b[0], "a": side(a), "b": side(b)}
            for i, (score, a, b) in enumerate(found)]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--min-score", type=float, default=MIN_NAME_SCORE)
    ap.add_argument("--write", action="store_true", help="write the full list to data/logs/")
    args = ap.parse_args()
    with db.connect() as conn:
        conn.read_only = True
        pairs = cross_department_pairs(conn, args.min_score)
    print(f"{len(pairs)} cross-department pair(s) at name score >= {args.min_score:g}")
    for p in pairs[:15]:
        print(f"  {p['score']:5.1f}  {p['a']['name']}  [{p['a']['category']}]")
        print(f"         {p['b']['name']}  [{p['b']['category']}]")
    if args.write:
        bgp.MULTI_MERGE_LOG_DIR.mkdir(parents=True, exist_ok=True)
        out = bgp.MULTI_MERGE_LOG_DIR / f"cross_department_pairs_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.jsonl"
        out.write_text("".join(json.dumps(p, ensure_ascii=False) + "\n" for p in pairs))
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
