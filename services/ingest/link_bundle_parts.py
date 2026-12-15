"""Fill gold_pack_items for sets (set_kind bundle or gift): "СМЕДЕРЕВКА 2X1Л + КОЖУВЧАНКА 2X1.5Л" gets one line per part,
each linked to the part's own gold product when the match is clear.

    uv run python link_bundle_parts.py [--apply] [--limit N] [--like TEXT]

Dry run by default. Only gold products with set_kind 'bundle' or 'gift' and no pack lines yet (a pack a person
filled is never touched). Per bundle:
- the member listing with the most "+"/"&" parts is split into parts; set words (СЕТ, КОМБО, ГИФТ,
  ПОДАРОК, Т6...) are dropped;
- a part's brand is the longest brand name or cached alias in it, else the brand before it (the first
  part inherits the bundle's);
- a part links to a gold product only when: the same brand (not just the same maker), not a set itself, the same stated size (a part's pack
  count, "2X1.5Л", becomes the line's quantity), not itself a set, and its name (brand words dropped,
  both scripts folded) scores >= MIN_SCORE and MIN_MARGIN ahead of the next, or >= MIN_SCORE_ALONE
  when it is the brand's only product at that size. Everything else stays an unlinked line ("Несесер", a part without a size) for
  the admin's Gold > Pack contents.
Writes data/logs/link_bundle_parts_<ts>.tsv (bundle, part, linked product, score) either way.
"""

from __future__ import annotations

import argparse
import csv
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path

import db
from build_gold_products import _script_normalize
from normalize import parse_size
from rapidfuzz import fuzz

CLAUDE_USER = "00000000-0000-0000-0000-00000000c1a0"
MIN_SCORE = 70  # rapidfuzz token_sort_ratio on script-normalized names, brand words dropped
MIN_MARGIN = 8
MIN_SCORE_ALONE = 60  # the brand has only one product at that size
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"

SET_WORDS_RE = re.compile(
    r"(?<!\w)(СЕТ|SET|КОМБО|KOMBO|COMBO|ГИФТ|GIFT|ГРАТИС|GRATIS|ПОДАРОК|ПОДАРОЧЕН|ПАКЕТ|Т6|T6|ПРОМО|PROMO|КУТИЈА)(?!\w)\.?",
    re.IGNORECASE,
)
SPLIT_RE = re.compile(r"\s*(?:\+|&)\s*")
WORD_RE = re.compile(r"[^\W\d_]+", re.UNICODE)


def parts_of(raw: str) -> list[str]:
    """'СЕТ АЈАКС ЦРВЕНО 1Л.+СТАКЛО ПИНК 750МЛ' -> ['АЈАКС ЦРВЕНО 1Л.', 'СТАКЛО ПИНК 750МЛ']"""
    text = re.sub(r"[()]", " ", SET_WORDS_RE.sub(" ", raw))
    out = [re.sub(r"\s+", " ", p).strip(" .,-/") for p in SPLIT_RE.split(text)]
    return [p for p in out if WORD_RE.search(p)]


def label_of(part: str) -> str:
    """display form: words capitalised, sizes and units as written but units lower case"""
    words = []
    for w in part.split():
        if re.match(r"^\d", w):
            words.append(w.lower())
        elif len(w) <= 2 and w.isupper() and w.isalpha():
            words.append(w.lower() if w.upper() in {"И", "СО", "ЗА", "ОД", "НА", "ВО"} else w)
        else:
            words.append(w[:1].upper() + w[1:].lower())
    return " ".join(words)[:200]


def size_key(text: str):
    s = parse_size(text)
    if not s:
        return None
    return (s.unit, round(float(s.value), 3), s.package_count or 1)


def covers(part_words: str, name_words: str) -> bool:
    """most of each side's words are on the other (spelling folded): "ЕЛОДЕ ЕДП" never takes
    "ЕЛОДЕ Gem Едп", nor "ВЕЛНЕС" "Велнес Портокал"
    """
    a, b = part_words.split(), name_words.split()
    if not a or not b:
        return False
    def share(x, y):
        return sum(1 for w in x if max(fuzz.ratio(w, v) for v in y) >= 75) / len(x)
    return share(b, a) >= 0.66 and share(a, b) >= 0.5


def number_conflict(part: str, name: str, key) -> bool:
    """bare numbers that aren't the size (a diaper size 5 vs 4, a model 3 vs 5) must agree"""
    size_nums = {key[1], float(key[2])}
    def nums(t):
        t = re.sub(r"\d+(?:[.,]\d+)?\s*(?:г|гр|кг|мл|л|ml|l|g|gr|kg|ком|x|х|\*|/)", " ", t.lower())
        out = set()
        for n in re.findall(r"(?<![\w.,])\d+(?:[.,]\d+)?(?![\w.,])", t):
            v = float(n.replace(",", "."))
            if v not in size_nums and v * 1000 not in size_nums:
                out.add(v)
        return out
    return nums(part) != nums(name)


class BrandFinder:
    """the longest brand name or cached alias contained (as whole words) in a part"""

    def __init__(self, conn):
        names: dict[str, str] = {}
        for bid, n, en in conn.execute("select id::text, canonical_name, canonical_name_en from brands"):
            for x in (n, en):
                if x and len(x) >= 3:
                    names[_script_normalize(x).upper()] = bid
        for raw, bid in conn.execute("select raw_text, brand_id::text from brand_aliases where brand_id is not null"):
            if raw and len(raw) >= 3:
                names.setdefault(_script_normalize(raw).upper(), bid)
        self.by_first: dict[str, list[tuple[str, str]]] = defaultdict(list)
        for k, bid in names.items():
            self.by_first[k.split()[0]].append((k, bid))
        self.family = dict(conn.execute("select id::text, coalesce(manufacturer_id, id)::text from brands").fetchall())

    def find(self, part: str) -> tuple[str | None, str]:
        norm = _script_normalize(part).upper()
        words = norm.split()
        best: tuple[int, str | None, str] = (0, None, "")
        for i, w in enumerate(words):
            for key, bid in self.by_first.get(w, ()):
                kw = key.split()
                if words[i : i + len(kw)] == kw and len(key) > best[0]:
                    best = (len(key), bid, key)
        return best[1], best[2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--like", help="only bundles whose name contains this (ILIKE)")
    args = ap.parse_args()

    conn = db.connect()
    if conn.execute("select to_regclass('public.gold_pack_items') is null").fetchone()[0]:
        if args.apply:
            raise SystemExit("gold_pack_items doesn't exist: apply migration 0101 first")
        # a dry run before the migration: a session-only stand-in (no FKs, no locks on gold_products)
        conn.execute("""create temp table gold_pack_items (pack_gold_product_id uuid, item_gold_product_id uuid,
                        label varchar(200), quantity smallint, position smallint, created_by uuid)""")
    finder = BrandFinder(conn)
    bundles = conn.execute(
        """select g.id::text, g.canonical_name, g.brand_id::text,
                  array_agg(s.raw_string order by s.raw_string) raws
           from gold_products g
           join silver_products_gold_product l on l.gold_product_id = g.id
           join silver_products s on s.id = l.silver_product_id
           where g.set_kind in ('bundle', 'gift')
             and not exists (select 1 from gold_pack_items i where i.pack_gold_product_id = g.id)
             and (%(like)s::text is null or g.canonical_name ilike '%%' || %(like)s || '%%')
           group by g.id order by g.canonical_name limit %(limit)s""",
        {"like": args.like, "limit": args.limit},
    ).fetchall()

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log_path = LOG_DIR / f"link_bundle_parts_{datetime.now():%Y%m%d_%H%M%S}.tsv"
    n_bundles = n_lines = n_linked = 0
    with log_path.open("w", newline="") as fh:
        out = csv.writer(fh, delimiter="\t")
        out.writerow(["bundle_id", "bundle", "part", "label", "linked_id", "linked", "score", "why"])
        for gid, gname, gbrand, raws in bundles:
            raw = max(raws, key=lambda r: (len(parts_of(r)), len(r)))
            parts = parts_of(raw)
            if len(parts) < 2:
                out.writerow([gid, gname, raw, "", "", "", "", "under two parts: skipped"])
                continue
            n_bundles += 1
            brand = gbrand
            for pos, part in enumerate(parts):
                # "2Х СМЕДЕРЕВКА 1Л": the leading count is the line's quantity, not a pack size
                lead = re.match(r"^(\d{1,2})\s*[XxХх*]\s+(?=\D)", part)
                lead_qty = int(lead.group(1)) if lead else 1
                if lead:
                    part = part[lead.end():]
                found, brand_words = finder.find(part)
                brand = found or brand
                key = size_key(part)
                item, score, why, qty = None, None, "", lead_qty
                if not brand:
                    why = "no brand"
                elif not key:
                    why = "no size"
                else:
                    bw = set(brand_words.split())
                    words = " ".join(w for w in _script_normalize(part).split() if w.upper() not in bw and not w[0].isdigit())
                    fam = brand  # the brand itself: a maker's other brands (Dove/Rexona) are other products
                    rows = conn.execute(
                        """select g.id::text, g.canonical_name, b.canonical_name, b.canonical_name_en
                           from gold_products g join brands b on b.id = g.brand_id
                           where b.id = %(fam)s::uuid and g.set_kind is null
                             and g.canonical_name !~* '(\\mсет\\M|\\+|гифт|подарок)'
                             and g.id <> %(gid)s::uuid and g.size_unit = %(unit)s and g.size_value = %(val)s
                             and g.package_size = 1""",
                        {"fam": fam, "gid": gid, "unit": key[0], "val": key[1]},
                    ).fetchall()
                    if not rows:
                        why = "no product of that brand and size"
                    else:
                        def name_words(name, bname, bname_en):
                            drop = set(_script_normalize(f"{bname} {bname_en or ''}").split())
                            return " ".join(w for w in _script_normalize(name).split() if w not in drop and not w[0].isdigit())
                        scored = sorted(
                            ((fuzz.token_sort_ratio(words, name_words(n, bn, bne)) if words else 0, i, n) for i, n, bn, bne in rows),
                            reverse=True,
                        )
                        score = scored[0][0]
                        second = scored[1][0] if len(scored) > 1 else 0
                        best_words = next(name_words(n, bn, bne) for i, n, bn, bne in rows if i == scored[0][1])
                        conflict = number_conflict(part, scored[0][2], key) or not covers(words, best_words)
                        if conflict:
                            why = f"words or numbers differ ({scored[0][2]} {score:.0f})"
                        elif (len(scored) > 1 and score >= MIN_SCORE and score - second >= MIN_MARGIN) or (
                            len(scored) == 1 and score >= MIN_SCORE_ALONE
                        ):
                            item = (scored[0][1], scored[0][2])
                        else:
                            why = f"unclear (best {scored[0][2]} {score:.0f}, next {second:.0f}, {len(scored)} at that size)"
                    qty = key[2] * lead_qty
                label = label_of(part)
                out.writerow([gid, gname, part, label, item[0] if item else "", item[1] if item else "",
                              f"{score:.0f}" if score is not None else "", why])
                conn.execute(
                    """insert into gold_pack_items (pack_gold_product_id, item_gold_product_id, label, quantity, position, created_by)
                       values (%s, %s, %s, %s, %s, %s)""",
                    (gid, item[0] if item else None, label, min(qty, 99), pos, CLAUDE_USER),
                )
                n_lines += 1
                n_linked += bool(item)
    print(f"{n_bundles} bundles, {n_lines} lines, {n_linked} linked; log {log_path}")
    if args.apply:
        conn.commit()
        print("APPLIED")
    else:
        conn.rollback()
        print("dry run (nothing written)")


if __name__ == "__main__":
    main()
