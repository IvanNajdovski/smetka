"""Fill gold_products.sold_by_weight: the price is per kg and the shopper
decides how much (loose fruit, "рефус" cheese, counter meat), so the shopping
list counts it in kilograms instead of pieces.

"1 kg" alone doesn't say it: a bag of flour is 1 kg too. A product is sold by
weight when its size is 1 kg, its department sells food that way, and
- a member's text says so: "РЕФУС"/"REFUS", "РИНФУЗА", a "КГ" with no number,
  Ramstore's "1КГ (Р)", fish and cheese listed by one piece's weight; or
- it's raw_bulk (classify_sale_type.py) and a member prints "1КГ".
It stays in pieces when any member is sold by the piece ("ПАРЧЕ (Р)") or
packed, or when a chain that prints no unit is priced so far from the per-kg
chains that its price is probably for one piece.

run_gold_daily.sh runs it after the sizes are settled.

    uv run python sold_by_weight.py            # dry run: counts, a CSV of every product it marks
    uv run python sold_by_weight.py --apply
"""

import argparse
import csv
import re
import statistics
from pathlib import Path

import db
from normalize import parse_size

LOGS = Path(__file__).resolve().parents[2] / "data" / "logs"

# departments with loose goods; "КГ" elsewhere is a weight limit or a typo
DEPARTMENTS = frozenset({
    "Млечни производи", "Месо", "Риба и морска храна", "Овошје и зеленчук", "Леб и пекарски производи",
    "Слатки и десерти", "Снек производи", "Кафе и чај", "Зачини и додатоци", "Замрзната и конзервирана храна",
    "Производи за миленичиња",
})
# a chain with no unit in its text, priced outside this share of the per-kg
# chains' median, probably sells one piece
PIECE_PRICE_RATIO = (0.4, 2.5)

_LOOSE_WORD_RE = re.compile(r"(?<!\w)(?:РЕФУС|REFUS|РИНФУЗ\w*|RINFUZ\w*)(?!\w)", re.IGNORECASE)
_KILO_RE = re.compile(r"(?<![\d.,])(?:1(?:[.,]0+)?\s*(?:КГР?|KGR?)|1000\s*(?:ГР?|GR?))(?![^\W\d_])", re.IGNORECASE)
# Ramstore's "(Р)" (either alphabet) is on loose goods, by the kg and by the piece alike
_RAMSTORE_LOOSE_RE = re.compile(r"\([РP]\)", re.IGNORECASE)
_PIECE_RE = re.compile(r"(?<!\w)(?:ПАРЧЕ|ПАРЧИЊА|PAR[CČ]E|КОМАД|KOMAD|КОМ|KOM)(?!\w)", re.IGNORECASE)
_PACKED_RE = re.compile(
    r"(?<!\w)(?:ВАКУУ?М\w*|VAKUU?M\w*|ПАКУВАН\w*|PAKUVAN\w*|КЕСА|KESA|МРЕЖА|MRE[ZŽ]A|КУТИЈА|KUTIJA|ТЕГЛА|TEGLA"
    r"|КОНЗЕРВА|KONZERVA|КОФА|KOFA)(?!\w)", re.IGNORECASE)


def member_kind(raw: str) -> str:
    """What a listing's text says: loose, piece, packed, kilo ("1КГ", either
    way), none (no size printed) or other (another size)."""
    if _LOOSE_WORD_RE.search(raw):
        return "loose"
    if _PIECE_RE.search(raw):
        return "piece"
    if _PACKED_RE.search(raw):
        return "packed"
    if _KILO_RE.search(raw):
        return "loose" if _RAMSTORE_LOOSE_RE.search(raw) else "kilo"
    size = parse_size(raw)
    if size is None:
        return "none"
    # 1 kg with no number printed: "ДОМАТ КГ", "ЕДАМ 250-300 ГР."
    is_kilo = size.unit == "g" and size.value == 1000 and (size.package_count or 1) == 1
    return "loose" if is_kilo else "other"


def is_sold_by_weight(department: str, sale_type: str, members: list[tuple[str, str]], prices: dict[str, float]) -> bool:
    """`members`: (chain id, raw text) of a 1 kg gold product; `prices`: its
    regular price per chain that sells it today."""
    if department not in DEPARTMENTS:
        return False
    kinds = [(chain, member_kind(raw)) for chain, raw in members]
    found = {kind for _, kind in kinds}
    if found & {"piece", "packed", "other"}:
        return False
    if "loose" not in found and not (sale_type == "raw_bulk" and "kilo" in found):
        return False
    per_kg = {chain for chain, kind in kinds if kind != "none"}
    known = [p for chain, p in prices.items() if chain in per_kg]
    if not known:
        return True
    median = statistics.median(known)
    low, high = PIECE_PRICE_RATIO
    unsure = {chain for chain, kind in kinds if kind == "none"} - per_kg
    return all(low * median <= p <= high * median for chain, p in prices.items() if chain in unsure)


def find(conn) -> dict[str, tuple[str, str, list[str]]]:
    """Every product sold by weight: id -> (name, department, its texts)."""
    rows = conn.execute(
        """select g.id::text, g.canonical_name, coalesce(d.name, c.name), g.sale_type::text,
                  array_agg(s.chain_id::text order by s.id), array_agg(s.raw_string order by s.id)
           from gold_products g
           join categories c on c.id = g.category_id left join categories d on d.id = c.parent_id
           join silver_products_gold_product l on l.gold_product_id = g.id
           join silver_products s on s.id = l.silver_product_id
           where g.size_unit = 'g' and g.size_value = 1000 and g.package_size = 1
           group by g.id, coalesce(d.name, c.name)""").fetchall()
    prices: dict[str, dict[str, float]] = {}
    for gid, chain, price in conn.execute(
            """select gold_product_id::text, chain_id::text, coalesce(regular, price) from gold_chain_prices
               where day = (select max(day) from gold_chain_prices) and not second_class and not short_dated and not reduced"""):
        prices.setdefault(gid, {})[chain] = float(price)
    return {gid: (name, department, raws) for gid, name, department, sale_type, chains, raws in rows
            if is_sold_by_weight(department, sale_type, list(zip(chains, raws)), prices.get(gid, {}))}


def sync(conn) -> tuple[int, int]:
    """Mark and unmark; returns (marked, unmarked)."""
    ids = list(find(conn))
    on = conn.execute("update gold_products set sold_by_weight = true"
                      " where id = any(%s::uuid[]) and not sold_by_weight", (ids,)).rowcount
    off = conn.execute("update gold_products set sold_by_weight = false"
                       " where sold_by_weight and id <> all(%s::uuid[])", (ids,)).rowcount
    return on, off


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    with db.connect() as conn:
        if not args.apply:
            found = find(conn)
            by_department: dict[str, int] = {}
            for _, department, _ in found.values():
                by_department[department] = by_department.get(department, 0) + 1
            for department, n in sorted(by_department.items(), key=lambda x: -x[1]):
                print(f"{n:6} {department}")
            out = LOGS / "sold_by_weight.csv"
            out.parent.mkdir(parents=True, exist_ok=True)
            with out.open("w", newline="") as f:
                w = csv.writer(f)
                w.writerow(["gold_product_id", "name", "department", "listings"])
                w.writerows([gid, name, department, " | ".join(raws)] for gid, (name, department, raws) in found.items())
            print(f"{len(found)} sold by weight; list {out}\ndry run")
            return
        on, off = sync(conn)
        conn.commit()
        total = conn.execute("select count(*) from gold_products where sold_by_weight").fetchone()[0]
        print(f"marked {on}, unmarked {off}; {total} sold by weight now")


if __name__ == "__main__":
    main()
