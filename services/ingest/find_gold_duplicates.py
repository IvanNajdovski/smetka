"""Find gold products that are the same product listed apart, one brand at a time.

The daily cross-chain merge (build_gold_products.py) never compares across
departments and remembers every "no", so duplicates pile up where chains file
one product in different departments (Becutan, 2026-11-17: 396 gold products
were 290). This pass ignores the department and works from hard facts:

1. Candidates: same brand, same total size (size x pack, g/ml), same set kind.
2. Blocks: a variant conflict (variant_guard), a learned line conflict, a
   pair a person rejected, or both products sold at one chain under listings
   that aren't the same listing reworded (that chain sells them apart).
3. Words: each product's words over all its listings, minus the brand's
   words and words in a quarter of the brand's products (type words).
   Both sides with words the other lacks: different products, dropped.
   Same words: `auto`. Only one side with extra words: `review`.
   A shared barcode is `auto`, two different barcodes are blocked.

Report only: it writes a TSV of groups for a person to read. Apply approved
groups with build_gold_products.apply_gold_merge.

    uv run find_gold_duplicates.py --brand Colgate [--out FILE]
"""
from __future__ import annotations

import argparse
import itertools
import re
from collections import defaultdict
from dataclasses import dataclass, field

import db
import sets
import variant_guard
import build_gold_products as bgp
from categorize import _script_normalize

_UNIT = {"kg": ("g", 1000), "g": ("g", 1), "l": ("ml", 1000), "ml": ("ml", 1)}


@dataclass
class Gold:
    id: str
    name: str
    brand_id: str
    size: tuple | None
    set_kind: str | None
    department: str | None
    status: str
    images: int
    listings: list[tuple[str, str, str | None]] = field(default_factory=list)  # chain, raw, barcode

    @property
    def chains(self) -> set[str]:
        return {c for c, _, _ in self.listings}


def total_size(value, unit, pack) -> tuple | None:
    if value is None or unit is None:
        return None
    u, f = _UNIT.get(unit.lower(), (unit.lower(), 1))
    return (u, round(float(value) * f * (pack or 1), 1))


def load(conn, brand: str) -> list[Gold]:
    rows = conn.execute(
        """select g.id::text, g.canonical_name, g.brand_id::text, g.size_value, g.size_unit, g.package_size,
                  g.set_kind, coalesce(p.name, c.name), g.status,
                  (select count(*) from gold_product_images i where i.gold_product_id = g.id),
                  x.slug, s.raw_string, s.barcode
           from gold_products g
           join brands b on b.id = g.brand_id
           left join categories c on c.id = g.category_id
           left join categories p on p.id = c.parent_id
           join silver_products_gold_product l on l.gold_product_id = g.id
           join silver_products s on s.id = l.silver_product_id
           join chains x on x.id = s.chain_id
           where b.id::text = %(b)s or lower(b.canonical_name) = lower(%(b)s) or lower(b.canonical_name_en) = lower(%(b)s)""",
        {"b": brand}).fetchall()
    out: dict[str, Gold] = {}
    for gid, name, bid, sv, su, ps, sk, dep, st, imgs, chain, raw, bc in rows:
        g = out.setdefault(gid, Gold(gid, name, bid, total_size(sv, su, ps), sk, dep, st, imgs))
        g.listings.append((chain, raw, bc))
    return list(out.values())


_STOP = frozenset({"za", "so", "od", "na", "kom", "komad", "komadi", "parcinja", "parchinja", "parchinia", "god", "godini", "gratis", "podarok",
                   "novo", "new", "akcija", "promo", "pak", "pack"})
GENERIC_SHARE = 0.25  # a word in a quarter of the brand's products names a type, not a product


_PUNCT = re.compile(r"[+.,;:/()*\\|&!\"'-]")
_SIZE_TOKEN = re.compile(r"^\d+(?:x\d+)?(?:ml|l|g|gr|kg|mg|kom|cm|m)?$")


_GLUED_SIZE = re.compile(r"(?<=[a-z]{3})(?:\d+(?:ml|l|g|gr|kg)|\d{3,})$")  # "ривил75мл", "пумпа100"; not "ку10", "зф15"
_BW = re.compile(r"(?<![^\W\d_])(?:b\s*&\s*w|б\s*&\s*в|black\s*(?:&|and|end)?\s*white|блек\s*(?:&|енд|и)?\s*вајт)(?![^\W\d_])", re.I)
_KEEP_SHORT = {"zh": "zheni", "m": "mazhi"}  # Spar's "Ж"/"M." gender marks, named like "ЗА ЖЕНИ"/"ЗА МАЖИ"
_FOLD = [("ph", "f"), ("th", "t"), ("ck", "k"), ("x", "ks"), ("w", "v"), ("q", "k"), ("ee", "i"), ("ea", "i"),
         ("oo", "u"), ("ou", "u"), ("ju", "u"), ("aj", "i"), ("ej", "e"), ("y", "i")]


def split_words(raw: str) -> list[str]:
    """_variant_words with punctuation split first: it glues "VAJT+TEČNOST"
    into one word that the prefix rule then matches to "VAJT". Sizes glued to
    a word ("РИВИЛ75МЛ") come off; one- and two-letter words go."""
    out = []
    for w in bgp._variant_words(_PUNCT.sub(" ", _BW.sub(" blackwhite ", raw))):
        if _SIZE_TOKEN.match(w) and not (len(w) >= 3 and w.isdigit()):
            continue
        w = _GLUED_SIZE.sub("", w)
        w = re.sub(r"^(m|zh)\d+(?:ml|l|g)$", r"\1", w)  # Spar's "M200ML"
        if w in _KEEP_SHORT:
            out.append(_KEEP_SHORT[w])
        elif len(w) > 2 or any(c.isdigit() for c in w) and len(w) > 1:
            out.append(w)
    return out


def fold(w: str) -> str:
    """English spelling and its Macedonian transliteration to one form:
    white/вајт, max/макс, reveal/ривил, clean/клин, pure/пјур."""
    if w.isdigit():
        return w
    w = re.sub(r"c(?!h)", "k", w)
    for a, b in _FOLD:
        w = w.replace(a, b)
    w = re.sub(r"(?<![cszk])h", "", w)
    w = re.sub(r"(.)\1", r"\1", w)
    return w[:-1] if len(w) > 4 and w.endswith("e") else w


def same_words(a: str, b: str) -> bool:
    """Two listings at one chain are one product only when their words are
    the same, allowing a typo but not an abbreviation."""
    wa, wb = sorted(set(split_words(a)) - _STOP), sorted(set(split_words(b)) - _STOP)
    if len(wa) != len(wb):
        return False
    left = list(wb)
    for w in wa:
        m = next((u for u in left if u == w or (len(u) >= 5 and len(w) >= 5 and bgp.OSA.distance(u, w) <= 1)), None)
        if m is None:
            return False
        left.remove(m)
    return True


def product_words(g: Gold, brand_words: set[str]) -> set[str]:
    """All words over a product's listings, fuzzy-deduplicated: chains word one
    product differently ("MAX WHITE" at one, "МАКС ВАЈТ" at another)."""
    size = {str(int(g.size[1]))} if g.size and float(g.size[1]).is_integer() else set()
    out: list[str] = []
    for _, raw, _ in g.listings:
        for w in split_words(raw):
            if w in brand_words or w in _STOP or w in size or (w.isdigit() and len(w) < 2) or len(w) < 2:
                continue
            if not _has(set(out), w):
                out.append(w)
    return set(out)


def _match(a: str, b: str) -> bool:
    """Same word: equal, a typo in a 5+ letter word, or a 4+ letter
    abbreviation ("ПРОТЕК." for ПРОТЕКШН; not "ДЕО" for ДЕОМИЛК)."""
    if a == b:
        return True
    if any(c.isdigit() for c in a + b):
        return False
    short, long_ = sorted((a, b), key=len)
    return len(short) >= 4 and long_.startswith(short) or len(short) >= 5 and bgp.OSA.distance(a, b) <= 1


def _has(words: set[str], w: str) -> bool:
    fw = fold(w)
    return any(_match(w, u) or _match(fw, fold(u)) for u in words)


_TWIN = re.compile(r"\d\s*[xхXХ]\s*\d")


def _set_vs_plain(a: list[str], b: list[str]) -> bool:
    """One side says set or gift ("СЕТ ... + ПАСТА"), the other is all plain.
    A twin pack ("СЕТ ... 2Х75МЛ" beside "2Х75МЛ") is the same product."""
    if all(_TWIN.search(r) for r in a + b):
        return False
    return (any(sets.giftish(r) for r in a) and all(sets.plain(r) for r in b)) or \
           (any(sets.giftish(r) for r in b) and all(sets.plain(r) for r in a))


def compare(conn, a: Gold, b: Gold, wa: set[str], wb: set[str], generic: set[str]) -> tuple[str, str]:
    """(tier, why): auto, review, blocked or drop."""
    raws_a, raws_b = [r for _, r, _ in a.listings], [r for _, r, _ in b.listings]
    index, bw = bgp._line_index(bgp._Brand(a.brand_id)), bgp._brand_words(bgp._Brand(a.brand_id))
    for ra, rb in itertools.product(raws_a, raws_b):
        if variant_guard.variant_conflict(ra, rb):
            return "blocked", f"variant: {ra} | {rb}"
        if variant_guard.line_conflict(ra, rb, index, bw):
            return "blocked", f"line: {ra} | {rb}"
    if _set_vs_plain(raws_a, raws_b):
        return "blocked", "a set and the plain product"
    for ca, ra, _ in a.listings:
        for cb, rb, _ in b.listings:
            if ca == cb and not same_words(ra, rb):
                return "blocked", f"both at {ca}"
    bca = {bc for _, _, bc in a.listings if bc}
    bcb = {bc for _, _, bc in b.listings if bc}
    if bca & bcb:
        return ("blocked", "rejected by a person") if bgp.rejected_pair(conn, a.id, b.id) else ("auto", "same barcode")
    if bca and bcb:
        return "blocked", "different barcodes"
    da, db_ = wa - generic, wb - generic
    extra_a = sorted(w for w in da if not _has(wb, w))
    extra_b = sorted(w for w in db_ if not _has(wa, w))
    shared = sorted(w for w in da if _has(wb, w))
    if extra_a and extra_b:
        return "drop", ""
    if bgp.rejected_pair(conn, a.id, b.id):
        return "blocked", "rejected by a person"
    if not extra_a and not extra_b:
        return ("auto", f"same words: {' '.join(shared)}") if shared else ("review", "no distinctive words")
    plain = b if extra_a else a
    return "review", f"{plain.id[:8]} names no line of its own; the other adds: {' '.join(extra_a or extra_b)}", plain.id


def find(conn, brand: str):
    bgp.load_brand_families(conn)
    bgp.load_lines(conn)
    golds = load(conn, brand)
    if not golds:
        raise SystemExit(f"no gold for brand {brand!r}")
    brand_words = {w for n in bgp._brand_words(bgp._Brand(golds[0].brand_id)) for w in bgp._variant_words(n or "")}
    words = {g.id: product_words(g, brand_words) for g in golds}
    df: dict[str, int] = defaultdict(int)
    for ws in words.values():
        for w in ws:
            df[w] += 1
    generic = {w for w, n in df.items() if n >= max(3, GENERIC_SHARE * len(golds))}
    by_key = defaultdict(list)
    for g in golds:
        if g.size:
            by_key[(g.size, g.set_kind)].append(g)
    auto, review, blocked = [], [], 0
    for group in by_key.values():
        for a, b in itertools.combinations(group, 2):
            tier, why, *plain = compare(conn, a, b, words[a.id], words[b.id], generic)
            if tier == "auto":
                auto.append((a, b, why))
            elif tier == "review":
                review.append((a, b, why, plain[0] if plain else None))
            elif tier == "blocked":
                blocked += 1
    # auto groups: connected over auto edges, kept only if every pair inside is auto
    parent = {g.id: g.id for g in golds}

    def root(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for a, b, _ in auto:
        parent[root(a.id)] = root(b.id)
    comps = defaultdict(dict)
    for a, b, _ in auto:
        comps[root(a.id)][a.id] = a
        comps[root(a.id)][b.id] = b
    pairs = {frozenset((a.id, b.id)) for a, b, _ in auto}
    groups = []
    for comp in comps.values():
        ok = all(frozenset(p) in pairs for p in itertools.combinations(comp, 2))
        groups.append((list(comp.values()), ok))
    # a plain listing ("МАКС ВАЈТ 75МЛ") that could be any of 3+ lines can't be
    # placed from words: report it once, not once per line
    partners = defaultdict(list)
    for a, b, why, plain in review:
        if plain:
            partners[plain].append(b if plain == a.id else a)
    vague = {p: ps for p, ps in partners.items() if len(ps) >= 3}
    review = [r for r in review if r[3] not in vague]
    by_id = {g.id: g for g in golds}
    vague = [(by_id[p], ps) for p, ps in vague.items()]
    stats = dict(golds=len(golds), pairs=sum(len(v) * (len(v) - 1) // 2 for v in by_key.values()), blocked=blocked,
                 generic=sorted(generic))
    return groups, review, vague, stats


def _show(g: Gold) -> list[str]:
    head = f"  {g.id[:8]} {g.name} | {g.size[1] if g.size else '?'}{g.size[0] if g.size else ''} {g.set_kind or ''}| {g.department} | {g.status} img={g.images}"
    return [head] + [f"      {ch}: {raw}{' #' + bc if bc else ''}" for ch, raw, bc in g.listings]


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--brand", required=True, help="brand id, Cyrillic or English name")
    ap.add_argument("--out", help="write the report to this file")
    args = ap.parse_args()
    with db.connect() as conn:
        groups, review, vague, st = find(conn, args.brand)
        conn.rollback()
    lines = [f"generic words (ignored): {' '.join(st['generic'])}", ""]
    for n, (members, ok) in enumerate(sorted(groups, key=lambda x: -len(x[0])), 1):
        lines.append(f"## auto {n}: {len(members)} products{'' if ok else ' (chained: not every pair agrees, read it)'}")
        for g in sorted(members, key=lambda g: (-len(g.chains), -g.images)):
            lines += _show(g)
    for n, (a, b, why, _) in enumerate(review, 1):
        lines.append(f"## review {n}: {why}")
        lines += _show(a) + _show(b)
    for g, ps in vague:
        lines.append(f"## vague: could be any of {len(ps)}: " + "; ".join(f"{p.id[:8]} {p.name}" for p in ps))
        lines += _show(g)
    text = "\n".join(lines)
    if args.out:
        open(args.out, "w").write(text + "\n")
    else:
        print(text)
    print(f"{st['golds']} gold products, {st['pairs']} same-size pairs, {st['blocked']} blocked; "
          f"{len(groups)} auto groups covering {sum(len(m) for m, _ in groups)} products, {len(review)} review pairs, {len(vague)} vague listings")


if __name__ == "__main__":
    main()
