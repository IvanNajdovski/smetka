"""How the chains write their listings, for keeping docs/chain-listing-texts.md
current. Reads only.

    uv run python chain_text_report.py                 # condition markers per chain, handled or not
    uv run python chain_text_report.py --days 30       # also words new in the last 30 days
    uv run python chain_text_report.py --chain zito    # one chain

A marker is counted as handled when the 0082/0117/0118/0119 triggers flagged the row. A
class word outside Fruit & Vegetables is flagged but not used, on purpose.
"""

import argparse
import collections
import datetime as dt
import re

import db

# Text that says "the same product in another condition", in both scripts.
# Words that only look like it (docs/chain-listing-texts.md) are kept out.
MARKERS = {
    "short-dated": r"\bкраток\s*рок\b|^\s*rok\b|\bрок\s*$",
    "reduced": r"\bнамален[аои]?\b|\bnamalen[aoi]?\b|%\s*(?:намалување|popust)\s*$|-\s*\d{1,2}\s*%\s*$|\bsveж[oai]?\s*\d{2}\s*%\s*$",
    "class": r"\b(?:[23]|втора|трета|ii|iii)\s*класа\b|\b[23]\s*klasa\b",
    "promotion copy": r"^\s*акција\b|\bакција\s*$",
    "not for sale": r"^\s*(?:gratis|гратис|tester|тестер)\b",
}
_MARKERS = {k: re.compile(v, re.IGNORECASE) for k, v in MARKERS.items()}
# "ВИСКИ ... 0.7Л - 40%" is the strength, not a reduction
_DRINK = re.compile(r"\d\s*(?:л|мл|l|ml)\b|\b(?:виски|viski|џин)\b", re.IGNORECASE)
EDGE_MIN = 5  # a new first/last word or bracket counts from this many listings


def markers(chain: str, text: str) -> list[str]:
    """The condition markers in a listing's text."""
    found = [k for k, rx in _MARKERS.items() if rx.search(text)]
    if "short-dated" in found and not re.search(r"краток\s*рок", text, re.IGNORECASE):
        own = {"zegin": r"^\s*rok\b", "tinex": r"^(?!.*\bсок(?:ови)?\b).*\bрок\s*$"}.get(chain)
        if not own or not re.search(own, text, re.IGNORECASE):
            found.remove("short-dated")  # "ROK 0.5L" elsewhere is the juice brand
    if "reduced" in found and text.rstrip().endswith("%") and _DRINK.search(text):
        found.remove("reduced")
    if chain == "stokomak" and "promotion copy" in found:
        found[found.index("promotion copy")] = "reduced"  # leftover stock at a store or two
    return found


def edges(text: str) -> set[str]:
    """First word, last word and bracketed bits, digits as 9: where chains put codes."""
    words = text.upper().split()
    if not words:
        return set()
    out = {"^" + words[0], words[-1] + "$", *(f"({b})" for b in re.findall(r"\(([^()]{1,25})\)", text.upper()))}
    return {re.sub(r"\d+", "9", w) for w in out}


def report(rows, days: int | None, today: dt.date) -> list[str]:
    """rows: (chain, text, flagged, first_seen)."""
    lines, by = [], collections.defaultdict(list)
    for r in rows:
        by[r[0]].append(r)
    since = today - dt.timedelta(days=days) if days else None
    for chain, items in sorted(by.items(), key=lambda kv: -len(kv[1])):
        lengths = collections.Counter(len(t) for _, t, _, _ in items)
        longest = max(lengths)
        cut = f", {lengths[longest]} at the longest length {longest}" if lengths[longest] >= 10 else ""
        lines.append(f"{chain}: {len(items)} listings{cut}")
        hits = collections.defaultdict(list)
        for _, text, flagged, _ in items:
            for m in markers(chain, text):
                hits[m].append((text, flagged))
        for m, found in hits.items():
            missed = [t for t, flagged in found if not flagged]
            note = f"{len(missed)} NOT flagged, e.g. {missed[0]}" if missed else "all flagged"
            lines.append(f"  {m}: {len(found)}, {note}")
        if since:
            old = {e for _, t, _, seen in items if seen < since for e in edges(t)}
            new = collections.Counter(e for _, t, _, seen in items if seen >= since for e in edges(t))
            fresh = [f"{e} {n}" for e, n in new.most_common() if n >= EDGE_MIN and e not in old]
            if old and fresh:
                lines.append(f"  new since {since}: " + ", ".join(fresh[:15]))
    return lines


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--chain")
    ap.add_argument("--days", type=int)
    a = ap.parse_args()
    with db.connect() as conn:
        conn.read_only = True
        rows = conn.execute(
            """SELECT c.slug, r.raw_string, r.second_class OR r.short_dated OR r.reduced, r.first_seen::date
               FROM raw_products r JOIN chains c ON c.id = r.chain_id
               WHERE %(c)s::text IS NULL OR c.slug = %(c)s""",
            {"c": a.chain},
        ).fetchall()
    print("\n".join(report(rows, a.days, dt.date.today())))


if __name__ == "__main__":
    main()
