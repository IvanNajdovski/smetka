"""Flag gold products whose name states a different size than their size
columns, for the /admin/to-review Sizes tab (table gold_size_reviews).

A gold name ends with the size it was built with ("Јогурт 1кг", "Кафе 24x18г");
when the size columns were later changed (parser fixes, merges) the two can
disagree. Each flag carries the readings to choose from: the stored size,
what the name says, and what the parser now reads from each member's raw
text, each with its price per kg/l/piece and the category's typical one.
An option is marked suggested only when all options share a unit, it alone
is within x2 of typical, and every other is at least x3 off.

A gold product whose name agrees with its size is flagged too when its
price per kg/l/piece is over 30x off the category's typical one
(`price_outlier`): an item code read as a piece count, a wine set stored
as 0.75ml.

A row settled on the page (resolved_at set) is left alone while the gold
size and name are still what the reviewer saw; once either changes and the
product still disagrees, it is opened again. Open rows that no longer
disagree are deleted.

    uv run python flag_gold_sizes.py            # dry run: counts per reason
    uv run python flag_gold_sizes.py --apply
"""

import argparse
import collections
import json
import re

import db
from normalize import strip_calibre, parse_size

# name size token, optionally with a pack multiplier in front ("24x18г")
_UNITS = {"г": ("g", 1), "гр": ("g", 1), "g": ("g", 1), "gr": ("g", 1), "кг": ("g", 1000), "kg": ("g", 1000),
          "мл": ("ml", 1), "ml": ("ml", 1), "л": ("ml", 1000), "l": ("ml", 1000), "ком": ("count", 1)}
_NAME_SIZE_RE = re.compile(
    r"(?<![\w.,/])(?:(\d{1,3})\s?[xхXХ*]\s?)?(\d+(?:[.,]\d+)?)\s?(кг|kg|гр|gr|г|g|мл|ml|л|l|ком)(?!\w)", re.I)
# pack notation left in a name: "24/1", "1/10"
_NOTE_RE = re.compile(r"(?<![\w.,/])(\d{1,3})\s?/\s?1(?![\d\w])|(?<![\w.,/])1\s?/\s?(\d{1,3})(?![\d\w\"'])")
_LATIN_UNITS = {"g", "gr", "ml", "l", "kg"}

# most likely to be a wrong size first; the page orders by this
REASONS = ("value_differs", "unit_differs", "pack_differs", "total_not_split", "price_outlier",
           "note_no_size", "note", "latin_unit")
# a name that agrees with its size is still flagged when the price per
# kg/l/piece is this many times off the category's typical one (as
# quality_checks.PPU_OUTLIER_RATIO); about half of those are wrong sizes
PRICE_OUTLIER_RATIO = 30.0


def name_size(name: str):
    """The last size the name states, as (value per piece, unit, pack, raw unit), or None."""
    # an olive's "161-180 кг" is its calibre, sold by the kg (normalize.strip_calibre)
    ms = list(_NAME_SIZE_RE.finditer(strip_calibre(name)))
    if not ms:
        return None
    m = ms[-1]
    unit, mult = _UNITS[m.group(3).lower()]
    value = float(m.group(2).replace(",", ".")) * mult
    # a bonus pack "750мл + 250мл" is its total (normalize._bonus_total)
    if len(ms) > 1 and not m.group(1) and not ms[-2].group(1) and re.fullmatch(r"\s*\+\s*", name[ms[-2].end():m.start()]):
        first_unit, first_mult = _UNITS[ms[-2].group(3).lower()]
        first = float(ms[-2].group(2).replace(",", ".")) * first_mult
        if first_unit == unit and 0 < value < first:
            return first + value, unit, 1, ms[-2].group(3).lower()
    return value, unit, int(m.group(1)) if m.group(1) else 1, m.group(3).lower()


def _close(a: float, b: float) -> bool:
    return abs(a - b) < 0.01 * max(a, b, 1)


def classify(name: str, value, unit, pack) -> str | None:
    """Why the name and the size columns disagree (one of REASONS), or None."""
    note = _NOTE_RE.search(name)
    if value is None:
        return "note_no_size" if note else None
    value, pack = float(value), pack or 1
    ns = name_size(name)
    if not ns:
        return "note" if note else None
    nv, nu, np_, raw_unit = ns
    if nu != unit:
        return "unit_differs"
    if _close(nv, value) and np_ == pack:
        return "note" if note else ("latin_unit" if raw_unit in _LATIN_UNITS else None)
    if np_ == 1 and _close(nv, value * pack):
        return "total_not_split"
    if _close(nv, value):
        return "pack_differs"
    return "value_differs"


def options(name: str, stored, raws: list[str]) -> list[dict]:
    """Distinct readings to choose from: stored, the name's, each member's parse."""
    out, seen = [], set()

    def add(value, unit, pack, source):
        if value is None or unit is None:
            return
        key = (round(float(value), 3), unit, int(pack or 1))
        if key in seen:
            return
        seen.add(key)
        out.append({"value": key[0], "unit": unit, "packageSize": key[2], "source": source})

    add(*stored, "stored")
    if ns := name_size(name):
        add(ns[0], ns[1], ns[2], "name")
    for raw in raws:
        if ps := parse_size(raw):
            add(ps.value, ps.unit, ps.package_count or 1, "parser")
    return out


def price_per_unit(price, value, unit, pack):
    """Price per kg / l / piece at a reading."""
    if not price or not value:
        return None
    return price / (value * (pack or 1)) * (1000 if unit in ("g", "ml") else 1)


def mark_suggested(opts: list[dict], price, typical: dict) -> None:
    """Give each option its price per unit and the category's typical one;
    mark the one option within x2 of typical when every other is at least
    x3 off, among readings in one unit (a clear winner only: a wrong size
    is worse than none)."""
    import math
    ratios = []
    for o in opts:
        ppu = price_per_unit(price, o["value"], o["unit"], o["packageSize"])
        t = typical.get(o["unit"])
        o["pricePerUnit"] = round(ppu, 1) if ppu else None
        o["typicalPerUnit"] = round(t, 1) if t else None
        ratios.append(abs(math.log(ppu / t)) if ppu and t else None)
    near = [i for i, r in enumerate(ratios) if r is not None and r <= math.log(2)]
    far = all(r is not None and r >= math.log(3) for i, r in enumerate(ratios) if i not in near)
    # readings in different units can't be compared by price (a needle's
    # "25g" gauge looks cheap per gram, vinegar "3 pieces" cheap per piece)
    one_unit = len({o["unit"] for o in opts}) == 1
    for i, o in enumerate(opts):
        o["suggested"] = one_unit and len(near) == 1 and far and i == near[0] and len(opts) > 1


def price_outlier(price, value, unit, pack, typical: dict) -> bool:
    ppu, t = price_per_unit(price, float(value) if value else None, unit, pack), typical.get(unit)
    return bool(ppu and t) and max(ppu / t, t / ppu) > PRICE_OUTLIER_RATIO


def seen_size(value, unit, pack) -> str:
    """As the API writes it on settling: Postgres's text of numeric(12,3)
    ("18.000 g x24"); `value` is the Decimal straight from the database."""
    return "none" if value is None else f"{value} {unit} x{pack or 1}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="write gold_size_reviews (default: dry run)")
    args = ap.parse_args()

    with db.connect() as conn:
        # each listing's median archived price; a gold product's is the
        # median of its listings'; a category's typical price per kg/l/piece
        # is the median over its sized listings
        conn.execute("""create temp table sp as
            select r.silver_product_id sid, percentile_cont(0.5) within group (order by p.price) price
            from raw_products r join prices p on p.raw_product_id = r.id
            where r.silver_product_id is not null group by 1""")
        golds = conn.execute(
            """select g.id::text, g.canonical_name, g.size_value, g.size_unit, g.package_size,
                      array_agg(s.raw_string order by s.raw_string), g.category_id::text,
                      percentile_cont(0.5) within group (order by sp.price)
               from gold_products g
               join silver_products_gold_product l on l.gold_product_id = g.id
               join silver_products s on s.id = l.silver_product_id
               left join sp on sp.sid = s.id
               -- a bundle's size is one of its products (sets.py): no size to check
               where g.set_kind is distinct from 'bundle'
               group by g.id""").fetchall()
        typical = collections.defaultdict(dict)
        for cid, unit, ppu in conn.execute(
                """select s.category_id::text, s.size_unit, percentile_cont(0.5) within group (order by
                     sp.price / (s.size_value * coalesce(s.package_size, 1))
                     * case when s.size_unit in ('g', 'ml') then 1000 else 1 end)
                   from silver_products s join sp on sp.sid = s.id
                   where s.size_value > 0 and s.category_id is not null and s.set_kind is distinct from 'bundle'
                   group by 1, 2 having count(*) >= 5"""):
            typical[cid][unit] = float(ppu)
        existing = {gid: (resolved, ss, sn) for gid, resolved, ss, sn in conn.execute(
            "select gold_product_id::text, resolved_at is not null, seen_size, seen_name from gold_size_reviews")}

        flags = {}
        for gid, name, value, unit, pack, raws, cid, price in golds:
            reason = classify(name, value, unit, pack)
            if not reason and price_outlier(float(price) if price else None, value, unit, pack, typical.get(cid, {})):
                reason = "price_outlier"
            if reason:
                opts = options(name, (value, unit, pack), raws)
                mark_suggested(opts, float(price) if price else None, typical.get(cid, {}))
                flags[gid] = (reason, opts, seen_size(value, unit, pack), name)

        skip = {gid for gid, (resolved, ss, sn) in existing.items()
                if resolved and gid in flags and (ss, sn) == flags[gid][2:]}
        write = {gid: f for gid, f in flags.items() if gid not in skip}
        drop = [gid for gid, (resolved, _, _) in existing.items() if gid not in flags and not resolved]

        counts = collections.Counter(f[0] for f in write.values())
        print(f"{sum(any(o['suggested'] for o in f[1]) for f in write.values())} with a suggested reading")
        print(f"{len(golds)} gold products; {len(write)} flagged, {len(skip)} settled earlier, {len(drop)} open flag(s) gone")
        for reason in REASONS:
            print(f"  {reason}: {counts[reason]}")
        if not args.apply:
            return
        with conn.cursor() as cur:
            cur.executemany(
                """insert into gold_size_reviews (gold_product_id, reason, options, seen_size, seen_name)
                   values (%s, %s, %s, %s, %s)
                   on conflict (gold_product_id) do update set reason = excluded.reason, options = excluded.options,
                     seen_size = excluded.seen_size, seen_name = excluded.seen_name, resolved_at = null, resolved_by = null""",
                [(gid, r, json.dumps(o, ensure_ascii=False), ss, sn) for gid, (r, o, ss, sn) in write.items()])
            cur.execute("delete from gold_size_reviews where gold_product_id::text = any(%s)", (drop,))
        conn.commit()
        print("written")


if __name__ == "__main__":
    main()
