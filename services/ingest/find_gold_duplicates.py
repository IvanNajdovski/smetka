#!/usr/bin/env python3
"""Queue possible duplicate gold products for a person to review in the
admin (To review -> Duplicates). Never merges anything itself.

A pair is suggested when the two products:
- have the same brand (or, both unbranded, the same category),
- have the same size (size_value, size_unit, package_size),
- carry the same other numbers in their names (shade 06, 2.8%, 3x...),
- share no chain (one chain listing a product twice is a same-chain
  duplicate the gold build already handles; two listings from one chain
  are usually two real products),
- score high on a script-normalized name match (Spar's Latin vs
  everyone else's Cyrillic): token_set >= SET_MIN and token_sort >= SORT_MIN,
- have no conflicting variant words in their listings (variant_guard:
  flavours, colours, fat %...),
- and were never rejected or queued together before.

Suggested pairs become groups in which every two products are a pair and
no two share a chain (A~B and B~C alone never put A with C), and a group
is queued only when its weakest pair scores MIN_SCORE or more. Each group is
a gold_merge_candidates row (source 'fuzzy_suggestion', status 'pending').
In the admin a person merges all or some of it; "not the same" rejects it,
which makes every pair in it a rejected pair (never merged by
build_gold_products.py, never suggested again). Each --apply replaces this
script's still-pending groups with a fresh set.

    uv run python find_gold_duplicates.py              # dry run: counts + sample
    uv run python find_gold_duplicates.py --brand Essence
    uv run python find_gold_duplicates.py --apply
"""

import argparse
import collections
import random
import re

from rapidfuzz import fuzz

import db
from categorize import _script_normalize as norm
from variant_guard import variant_conflict

SET_MIN = 90
# a group is queued only when its weakest pair (mean of the two scores) reaches this
MIN_SCORE = 90
SORT_MIN = 70
# words that only say "this is the brand" or join others; dropped before scoring
STOP = {"za", "so", "i", "the", "na", "vo", "od", "le", "and", "with"}
# a number followed by a unit is the size, already compared on the columns
SIZE_NUM = re.compile(r"\d+(?:[.,]\d+)?\s*(?:g|gr|kg|ml|l|lit|cl|kom|br|par|pak|x|h)\b")
# a single letter glued to a number is part of it: bag no. 4 vs 4B, 3D lashes
NUM = re.compile(r"\d+(?:[.,]\d+)?(?:%|[a-z](?![a-z]))?")


def name_numbers(text: str) -> tuple[str, ...]:
    """Numbers in a name that aren't its size: shade codes, fat %, counts."""
    rest = SIZE_NUM.sub(" ", text)
    return tuple(sorted({n.replace(",", ".").lstrip("0") or "0" for n in NUM.findall(rest)}))


def load(conn, brand: str | None):
    where = "and b.canonical_name_en ilike %(brand)s" if brand else ""
    return conn.execute(
        f"""
        select g.id::text, g.brand_id::text, g.category_id::text, g.size_value::text, g.size_unit,
               coalesce(g.package_size, 1)::text, g.canonical_name, b.canonical_name, b.canonical_name_en,
               array_agg(distinct s.chain_id::text), array_agg(distinct s.raw_string)
        from gold_products g
        join silver_products_gold_product l on l.gold_product_id = g.id
        join silver_products s on s.id = l.silver_product_id
        left join brands b on b.id = g.brand_id
        where true {where}
        group by g.id, b.id
        """,
        {"brand": brand},
    ).fetchall()


def reviewed_pairs(conn) -> set[frozenset]:
    """Every pair already in a pending or rejected candidate."""
    rows = conn.execute(
        """select array_agg(m.gold_product_id::text) from gold_merge_candidates c
           join gold_merge_candidate_members m on m.merge_candidate_id = c.id
           where c.status in ('pending', 'rejected') group by c.id"""
    ).fetchall()
    out = set()
    for (ids,) in rows:
        for i, a in enumerate(ids):
            for b in ids[i + 1:]:
                out.add(frozenset((a, b)))
    return out


def find_pairs(rows, skip: set[frozenset], set_min: float = SET_MIN, sort_min: float = SORT_MIN):
    products = []
    blocks = collections.defaultdict(list)
    for gid, brand_id, cat_id, size, unit, pack, name, brand_mk, brand_en, chains, raws in rows:
        brand_words = set(norm(f"{brand_mk or ''} {brand_en or ''}").split())
        text = norm(f"{name} {sorted(raws)[0]}")
        words = [w for w in text.split() if w not in STOP and w not in brand_words]
        p = dict(id=gid, name=name, chains=set(chains), raws=raws, text=" ".join(words))
        key = (brand_id or f"cat:{cat_id}", size, unit, pack, name_numbers(norm(name)))
        if not brand_id and not cat_id:
            continue
        blocks[key].append(p)
        products.append(p)
    pairs = []
    for block in blocks.values():
        for i, a in enumerate(block):
            for b in block[i + 1:]:
                if a["chains"] & b["chains"] or frozenset((a["id"], b["id"])) in skip:
                    continue
                s_set = fuzz.token_set_ratio(a["text"], b["text"])
                if s_set < set_min:
                    continue
                s_sort = fuzz.token_sort_ratio(a["text"], b["text"])
                if s_sort < sort_min or any(variant_conflict(ra, rb) for ra in a["raws"] for rb in b["raws"]):
                    continue
                pairs.append((round((s_set + s_sort) / 2, 2), s_set, s_sort, a, b))
    pairs.sort(key=lambda p: -p[0])
    return products, pairs


def build_groups(pairs, min_score: float):
    """Groups in which every two products are a suggested pair (complete
    linkage: A~B and B~C alone never put A with C) and no two share a chain.
    Surest pairs first; a group's score is its weakest pair's."""
    ok = {frozenset((a["id"], b["id"])): score for score, _, _, a, b in pairs if score >= min_score}
    group_of: dict[str, int] = {}
    groups: list[dict] = []

    def fits(g: dict, p: dict) -> bool:
        return not (g["chains"] & p["chains"]) and all(frozenset((p["id"], m["id"])) in ok for m in g["members"])

    for score, _, _, a, b in pairs:
        if score < min_score:
            break
        ga, gb = group_of.get(a["id"]), group_of.get(b["id"])
        if ga is None and gb is None:
            g = dict(members=[a, b], chains=a["chains"] | b["chains"], score=score)
            groups.append(g)
            group_of[a["id"]] = group_of[b["id"]] = len(groups) - 1
        elif ga is not None and gb is None and fits(groups[ga], b):
            groups[ga]["members"].append(b); groups[ga]["chains"] |= b["chains"]
            groups[ga]["score"] = min(groups[ga]["score"], score); group_of[b["id"]] = ga
        elif gb is not None and ga is None and fits(groups[gb], a):
            groups[gb]["members"].append(a); groups[gb]["chains"] |= a["chains"]
            groups[gb]["score"] = min(groups[gb]["score"], score); group_of[a["id"]] = gb
        elif ga is not None and gb is not None and ga != gb:
            g1, g2 = groups[ga], groups[gb]
            if g2["members"] and all(fits(g1, m) for m in g2["members"]) and not (g1["chains"] & g2["chains"]):
                scores = [ok[frozenset((x["id"], y["id"]))] for x in g1["members"] for y in g2["members"]]
                g1["members"] += g2["members"]; g1["chains"] |= g2["chains"]
                g1["score"] = min(g1["score"], g2["score"], *scores)
                for m in g2["members"]:
                    group_of[m["id"]] = ga
                g2["members"] = []
    out = [g for g in groups if len(g["members"]) >= 2]
    out.sort(key=lambda g: (-g["score"], -len(g["members"])))
    return out


REASON = "same brand, size and numbers; no chain in common; names alike"


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--brand", help="only this brand (English name, ilike)")
    ap.add_argument("--min-score", type=float, default=MIN_SCORE, help=f"weakest pair in a group (default {MIN_SCORE})")
    ap.add_argument("--apply", action="store_true", help="replace this script's pending groups with a fresh set")
    args = ap.parse_args()

    conn = db.connect()
    # this script's own pending groups are rebuilt each run, not skipped
    with conn.cursor() as cur:
        mine = """select id from gold_merge_candidates where status = 'pending' and source = 'fuzzy_suggestion'
                    and reasoning like 'same brand, size and numbers%%'"""
        cur.execute(f"delete from gold_merge_candidate_members where merge_candidate_id in ({mine})")
        cur.execute(f"delete from gold_merge_candidates where id in ({mine})")
    rows = load(conn, args.brand)
    products, pairs = find_pairs(rows, reviewed_pairs(conn))
    groups = build_groups(pairs, args.min_score)
    sizes = collections.Counter(len(g["members"]) for g in groups)
    print(f"{len(products)} gold products, {len(pairs)} pairs, {len(groups)} groups at >= {args.min_score} "
          f"({sum(len(g['members']) for g in groups)} products; sizes {dict(sorted(sizes.items()))})")
    for g in random.sample(groups, min(20, len(groups))):
        print(f"  {g['score']:5.1f} " + " | ".join(m["name"][:40] for m in g["members"]))
    if not args.apply:
        conn.rollback()
        print("dry run; --apply to queue them")
        return
    with conn.cursor() as cur:
        for g in groups:
            cur.execute(
                """insert into gold_merge_candidates (source, status, score, reasoning)
                   values ('fuzzy_suggestion', 'pending', %s, %s) returning id""",
                (g["score"], REASON),
            )
            cid = cur.fetchone()[0]
            cur.executemany(
                "insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)",
                [(cid, m["id"]) for m in g["members"]],
            )
    conn.commit()
    print(f"queued {len(groups)} groups")


if __name__ == "__main__":
    main()
