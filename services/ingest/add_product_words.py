"""Put the product words the raw listing has back into silver names.

Older names were built from the model's variant, which often leaves out
what the product is: "ПОДРАВКА Алпска Со Кокошкино Месо 67г" for "СУПА
ПОДРАВКА АЛПСКА СО КОКОШКИНО МЕСО 67Г". This inserts the raw text's
missing product nouns into the current name, in raw order, and changes
nothing else (units, sizes and earlier fixes stay):

  - a word goes in only if it's a product noun: it starts at least
    PRODUCT_NOUN_MIN_ROWS listings (audit_category_words.head_word), and
    isn't a brand word, unit, code, abbreviation ("ДЕТ.") or packaging
    word ("ТЕГЛА"), nor another spelling of a word already in the name;
  - a noun keeps its phrase: "Боја За Коса", "Обувки За Во Вода", "Вакум
    Кеса"; the object of a preposition never goes in alone ("Маса" from
    "ПОДЛОГА ЗА МАСА" would name a table);
  - it goes after the word that precedes it in the raw text, else right
    after the brand capitals (never before them, never after the size).

Every changed row gets canonical_name_review: NULL, or why a person should
look (see review_reasons()); on 600 hand-graded rows about 95% of the
changes were right and most of the rest are caught by these reasons.
No model calls. English names and gold are untouched.

    uv run python add_product_words.py                 # dry run: counts, samples
    uv run python add_product_words.py --sample 100 --seed 7
    uv run python add_product_words.py --apply         # writes + logs old names

The log (data/logs/product_words_<ts>.json) holds every old name for undo.
"""

import argparse
import collections
import json
import random
import re
from datetime import datetime, timezone
from pathlib import Path

from rapidfuzz import fuzz

import db
from audit_category_words import head_word
from build_catalog import name_from_raw
from categorize import _script_normalize as norm
from translate_silver_names import CYR_WORD, build_glossary, stem

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
# a word that starts this many listings is a product noun
PRODUCT_NOUN_MIN_ROWS = 12
# chains whose names are half Latin (Atanasovski): matching can't see words
SKIP_CHAINS = ("atanasovski",)

LINKS = {norm(w) for w in "за со од на и во пред до по без кон преку".split()}
UNITS = {norm(w) for w in "гр г кг кгр мл л цм см мм ком пар парчиња ден".split()}
PACKAGING = {norm(w) for w in "тегла шише кеса лименка стакло пет блистер пакување".split()}
_LETTERS2 = re.compile(r"[^\W\d_]{2}")
# Macedonian adjective endings, on script_normalize'd (Latin) keys
_ADJECTIVE = re.compile(r"(ski|ska|sko|chki|chka|chko|en|ena|eno|eni|ni|na)$")
# words build_catalog appends from the packaging field ("Пластично Шише")
PACKAGING_LABEL = {norm(w) for w in "пластично шише лименка стаклено кеса кутија тетрапак".split()}


def key(tok: str) -> str:
    return norm(tok.strip(".,;:()/-*%!'\"„“"))


def same_word(r: str, o: str) -> bool:
    """Raw word r is old word o: equal, one ending letter apart, or r an
    abbreviation of o ("ПИЛ." / "Пилешко")."""
    if not r or not o:
        return False
    if r == o or (len(r) >= 4 and len(o) >= 4 and r[:-1] == o[:-1]):
        return True
    return len(r) >= 3 and (o.startswith(r) or (r.startswith(o) and len(o) >= 4))


class Vocabulary:
    """Product nouns and brand words, learned from the whole catalog."""

    def __init__(self, conn):
        rows = conn.execute(
            """select s.raw_string, b.canonical_name, b.canonical_name_en
               from silver_products s left join brands b on b.id = s.brand_id"""
        ).fetchall()
        bw = lambda *ns: {key(w) for n in ns if n for w in n.split()}
        freq = collections.Counter(head_word(raw, bw(cn, en)) for raw, cn, en in rows)
        self.nouns = {w for w, n in freq.items() if w and n >= PRODUCT_NOUN_MIN_ROWS}
        self.stems = {w[:-1] for w in self.nouns if len(w) >= 4}
        # one-word brand and maker names and aliases are never inserted
        self.brand_words: set[str] = set()
        for (names,) in conn.execute(
            """select array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                      coalesce((select array_agg(raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
               from brands b
               union all
               select array_remove(array[m.name, m.name_en], null) from manufacturers m"""
        ):
            self.brand_words |= {key(n) for n in names if len(n.split()) == 1}
        # a one-word brand that is also a product noun ("Ким", "Ети") can go
        # in, but is flagged
        self.any_brand_word = self.brand_words & self.nouns
        self.brand_words -= self.nouns
        self.glossary = build_glossary(conn, set())

    def is_noun(self, w: str) -> bool:
        return w in self.nouns or (len(w) >= 4 and w[:-1] in self.stems)


def _plain(tok: str, v: Vocabulary) -> bool:
    w = key(tok)
    return (len(w) >= 3 and not re.search(r"[\da-zA-Z&.]", tok)
            and w not in UNITS | LINKS | PACKAGING and w not in v.brand_words)


def _insertable(tok: str, v: Vocabulary) -> bool:
    w = key(tok)
    if not w or len(w) < 3 or "." in tok.strip(".") or re.search(r"[\da-zA-Z&]", tok):
        return False
    return w not in UNITS | PACKAGING and w not in v.brand_words and v.is_noun(w)


def _brand_lead(o: list[str]) -> int:
    """How many leading words are the brand in capitals ("САНИ И СТЕЛА")."""
    cap = lambda t: t.isupper() and _LETTERS2.search(t) and not re.search(r"\d", t)
    lead = 0
    while lead < len(o) and cap(o[lead]):
        lead += 1
    while 0 < lead < len(o) - 1 and len(o[lead]) == 1 and o[lead].isupper() and cap(o[lead + 1]):
        lead += 2
        while lead < len(o) and cap(o[lead]):
            lead += 1
    return lead


def add_words(old: str, raw: str, brand_names: list[str], v: Vocabulary) -> tuple[str, list[str], list[str]] | None:
    """(new name, inserted words, review reasons), or None when nothing is missing."""
    dotted = {key(m) for m in re.findall(r"([^\W\d_]+)\.", raw)}
    desc = name_from_raw(re.sub(r"(?<=[^\W\d_]{3})\.(?=[^\W\d_]{3})", ". ", raw), brand_names)
    if not desc:
        return None
    o, d = old.split(), desc.split()
    parts = [[key(p) for p in re.split(r"[,/.-]", t) if key(p)] or [key(t)] for t in o]
    old_keys = [p for ps in parts for p in ps if len(p) >= 4]
    present = [next((j for j, ps in enumerate(parts) if any(same_word(key(t), p) for p in ps)), None) if key(t) else -1
               for t in d]
    ins = [p is None and _insertable(t, v) and key(t) not in dotted
           and not any(fuzz.ratio(key(t), p) >= 75 for p in old_keys) for p, t in zip(present, d)]
    for x in range(1, len(d)):  # the object of a link never goes in alone
        if ins[x] and key(d[x - 1]) in LINKS and present[x - 1] is None and not ins[x - 1]:
            y = x
            while y < len(d) and ins[y]:
                ins[y] = False
                y += 1
    for x in range(len(d) - 1):  # "Вакум Кеса"
        if ins[x] and present[x + 1] is None and key(d[x + 1]) in PACKAGING and key(d[x + 1]) not in dotted:
            ins[x + 1] = True
    for x in range(len(d) - 2):  # "Боја За Коса", "Обувки За Во Вода"
        if ins[x]:
            y = x + 1
            while y < len(d) and present[y] is None and key(d[y]) in LINKS:
                y += 1
            if x + 1 < y < len(d) and present[y] is None and _plain(d[y], v):
                for z in range(x + 1, y + 1):
                    ins[z] = True
    for x in range(1, len(d) - 1):  # "Гел За Туш"
        if present[x] is None and key(d[x]) in LINKS and ins[x - 1] and ins[x + 1]:
            ins[x] = True
    if not any(ins):
        return None

    lead = _brand_lead(o)
    inserts: dict[int, list[str]] = collections.defaultdict(list)
    added: list[str] = []
    cut_short = False
    x = 0
    while x < len(d):
        if not ins[x]:
            x += 1
            continue
        y = x
        while y < len(d) and ins[y]:
            y += 1
        run = [t[:1].upper() + t[1:].lower() for t in d[x:y]]
        prev = next((present[z] for z in range(x - 1, -1, -1) if present[z] not in (None, -1)), None)
        pos = prev + 1 if prev is not None else lead
        if pos == len(o) and pos > lead and re.search(r"\d", o[-1]):
            pos -= 1  # never after the size at the end
        while pos > lead and key(o[pos - 1]) in PACKAGING_LABEL:
            pos -= 1  # never inside "Пластично Шише"
        inserts[max(pos, lead)].extend(run)
        added.extend(run)
        # the word after the run is a real word the name doesn't have:
        # likely the noun this run describes ("МУЗИЧКИ [ИНСТРУМЕНТ]")
        if (y < len(d) and present[y] is None and _plain(d[y], v)
                and (_ADJECTIVE.search(key(d[y - 1])) or v.is_noun(key(d[y])))):
            cut_short = True
        x = y
    new = []
    for i in range(len(o) + 1):
        new += inserts.get(i, [])
        if i < len(o):
            new.append(o[i])
    new_name = " ".join(new)
    return new_name, added, review_reasons(old, new_name, desc, added, brand_names, cut_short, v)


def review_reasons(old, new, desc, added, brand_names, cut_short, v: Vocabulary) -> list[str]:
    """Why a person should look at a changed name. Each traces to a wrong
    result in the hand-graded samples (2026-10-13)."""
    reasons = []
    added_keys = {key(w) for w in added if key(w) not in LINKS}
    others = [key(w) for w in new.split() if key(w) not in added_keys and len(key(w)) >= 3]
    # "Део … Дезодоранс", "Темно … Црно": same English, or nearly the same word
    gl = lambda w: set(v.glossary.get(stem(w), ("", []))[1]) if CYR_WORD.fullmatch(w) else set()
    for w in added_keys:
        en = gl(w)
        if any((en and en & gl(o)) or (len(w) >= 5 and len(o) >= 5 and w[:5] == o[:5]) for o in others):
            reasons.append(f"repeats a word: {w}")
            break
    if cut_short:
        reasons.append("noun after the inserted words still missing")
    # desc: the raw text cleaned by name_from_raw (Cyrillic, no sizes/codes)
    bw = {key(w) for n in brand_names for w in n.split()}
    head = head_word(desc, bw)
    if head and len(head) >= 4 and v.is_noun(head) and not any(same_word(head, key(w)) or fuzz.ratio(head, key(w)) >= 75
                                           for w in new.split()):
        reasons.append(f"product word still missing: {head}")
    brandish = sorted(w for w in added_keys if w in v.any_brand_word)
    if brandish:
        reasons.append(f"inserted a brand word: {', '.join(brandish)}")
    # "МЕЏИК СЕЈВЕР Бистра Пилешка Супа" for a vacuum bag: old words the
    # listing doesn't have
    listing = [key(w) for w in desc.split()] + list(bw)
    stray = [w for w in (key(t) for t in old.split()[_brand_lead(old.split()):])
             if len(w) >= 3 and not re.search(r"\d", w) and w not in PACKAGING_LABEL | UNITS | LINKS
             and not any(same_word(w, x) or same_word(x, w) or fuzz.ratio(w, x) >= 75 for x in listing)]
    old_words = [w for w in (key(t) for t in old.split()[_brand_lead(old.split()):])
                 if len(w) >= 3 and not re.search(r"\d", w) and w not in PACKAGING_LABEL | UNITS | LINKS]
    if len(stray) >= 3 or (len(stray) >= 2 and len(stray) >= 0.6 * len(old_words)):
        reasons.append(f"old name has words the listing doesn't: {', '.join(stray[:3])}")
    return reasons


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--sample", type=int, default=25, help="print this many random changes")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", type=Path, help="write every change as JSONL here (dry run too)")
    args = ap.parse_args()

    with db.connect() as conn:
        v = Vocabulary(conn)
        rows = conn.execute(
            """select s.id::text, ch.slug, s.raw_string, s.canonical_name,
                      array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                      coalesce((select array_agg(a.raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
               from silver_products s join chains ch on ch.id = s.chain_id
               left join brands b on b.id = s.brand_id
               where s.canonical_name is not null and ch.slug <> all(%s)""",
            (list(SKIP_CHAINS),),
        ).fetchall()
        changes = []
        for sid, chain, raw, old, brand_names in rows:
            r = add_words(old, raw, [n for n in brand_names if n], v)
            if r and r[0] != old:
                changes.append({"id": sid, "chain": chain, "raw": raw, "old": old, "new": r[0],
                                "added": r[1], "review": "; ".join(r[2])[:200] or None})

        flagged = collections.Counter(x.split(":")[0] for c in changes if c["review"] for x in c["review"].split("; "))
        print(f"{len(rows)} row(s) checked, {len(changes)} to change, "
              f"{sum(1 for c in changes if c['review'])} flagged for review")
        for reason, n in flagged.most_common():
            print(f"  {n:6}  {reason}")
        rnd = random.Random(args.seed)
        for c in rnd.sample(changes, min(args.sample, len(changes))):
            print(f"  {c['raw'][:44]:44} | {c['old']}  =>  {c['new']}" + (f"   [{c['review']}]" if c["review"] else ""))
        if args.out:
            args.out.write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in changes))
        if not args.apply or not changes:
            return

        with conn.cursor() as cur:
            cur.executemany(
                "update silver_products set canonical_name = %s, canonical_name_review = %s where id = %s",
                [(c["new"], c["review"], c["id"]) for c in changes],
            )
        conn.commit()

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log = LOG_DIR / f"product_words_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
    log.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
    print(f"changed {len(changes)} name(s); log {log}")


if __name__ == "__main__":
    main()
