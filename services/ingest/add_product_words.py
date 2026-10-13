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
    uv run python add_product_words.py --chains kipper,kam --apply
    uv run python add_product_words.py --judge data/logs/product_words_<ts>.json

--judge asks a model (default gemini) to grade an apply log: every flagged
row plus --judge-sample unflagged ones per chain. It reports better / same /
worse per chain and saves the verdicts (with any name the model proposes);
with --record it adds each verdict (and the model's name) to the row's
canonical_name_review, except a "better" on an unflagged row. Roll out
chain by chain and judge each.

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

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
# a word that starts this many listings is a product noun
PRODUCT_NOUN_MIN_ROWS = 12
# chains whose names are half Latin (Atanasovski): matching can't see words
SKIP_CHAINS = ("atanasovski",)

LINKS = {norm(w) for w in "за со од на и во пред до по без кон преку".split()}
UNITS = {norm(w) for w in "гр г кг кгр мл л цм см мм ком пар парчиња ден".split()}
PACKAGING = {norm(w) for w in "тегла шише кеса лименка стакло пет блистер пакување".split()}
# materials, never product words ("ПВЦ" came out as "Пвц Пластично Шише")
MATERIALS = {norm(w) for w in "пвц пвц-е пластика инокс".split()}
_LETTERS2 = re.compile(r"[^\W\d_]{2}")
# Macedonian adjective endings, on script_normalize'd (Latin) keys
_ADJECTIVE = re.compile(r"(ski|ska|sko|chki|chka|chko|en|ena|eno|eni|ni|na|livo|liva|livi|liv|ovi|ova|ovo)$")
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

    def is_noun(self, w: str) -> bool:
        # "штрафцигери" is the plural of "штрафцигер"
        return w in self.nouns or (len(w) >= 4 and (w[:-1] in self.stems or w[:-1] in self.nouns))


def _plain(tok: str, v: Vocabulary) -> bool:
    w = key(tok)
    return (len(w) >= 3 and not re.search(r"[\da-zA-Z&.]", tok)
            and w not in UNITS | LINKS | PACKAGING | MATERIALS and w not in v.brand_words)


def _insertable(tok: str, v: Vocabulary) -> bool:
    w = key(tok)
    if not w or len(re.findall(r"[^\W\d_]", tok)) < 3 or "." in tok.strip(".") or re.search(r"[\da-zA-Z&]", tok):
        return False
    return w not in UNITS | PACKAGING | MATERIALS and w not in v.brand_words and v.is_noun(w)


def _brand_lead(o: list[str], brand_words: set[str] = frozenset(), brand_names: list[str] = ()) -> int:
    """How many leading words are the brand in capitals ("САНИ И СТЕЛА");
    a word of the row's own brand counts even with digits ("СТР8").
    The row's own brand name or alias as a whole prefix wins: "МОЕТ &
    ШАНДОН", "К. ПЕТКОВСКИ", "4 ЈУ" fail the capitals test word by word."""
    whole = [k for k in range(len(o), 0, -1)
             if any(norm(" ".join(o[:k])) == norm(n) for n in brand_names if n and norm(n))]
    if whole:
        return whole[0]
    cap = lambda t: t.isupper() and _LETTERS2.search(t) and (not re.search(r"\d", t) or key(t) in brand_words)
    lead = 0
    while lead < len(o) and cap(o[lead]):
        lead += 1
    while 0 < lead < len(o) - 1 and len(o[lead]) == 1 and o[lead].isupper() and cap(o[lead + 1]):
        lead += 2
        while lead < len(o) and cap(o[lead]):
            lead += 1
    return lead


def _repeats(word: str, others: list[str], v: Vocabulary) -> bool:
    """word says what one of others already says: they share their first 5
    letters ("Марамици"/"Марамчиња", "Бричење"/"Бричеви"). Not the glossary:
    it links words that merely appear together (Сладолед/Ајс, Вода/
    Негазирана) and blocked good inserts."""
    a = key(word)
    return any(len(a) >= 5 and len(key(o)) >= 5 and a[:5] == key(o)[:5] for o in others if key(o) != a)


def has_product_noun(name: str, brand_names: list[str], v: Vocabulary) -> bool:
    """The name (past its brand) already holds a product noun."""
    bw = {key(w) for n in brand_names for w in n.split()}
    o = name.split()
    return any(v.is_noun(key(t)) and key(t) not in bw for t in o[_brand_lead(o):])


def add_words(old: str, raw: str, brand_names: list[str], v: Vocabulary,
              allowed: set[str] | None = None) -> tuple[str, list[str], list[str]] | None:
    """(new name, inserted words, review reasons), or None when nothing is
    missing. `allowed` (keys) limits which words may go in: gold products
    from several chains take only words two chains' listings agree on."""
    # a gift or second item after "ПОДАРОК" / "+" isn't the product
    # ("ЗАМРЗНУВАЧ 142 Л + ПОДАРОК ПРАВОСМУКАЛКА")
    raw = re.split(r"\s\+\s*|\bПОДАРОК\b|\bPODAROK\b", raw, maxsplit=1, flags=re.I)[0].strip() or raw
    dotted = {key(m) for m in re.findall(r"([^\W\d_]+)\.", raw)}
    desc = name_from_raw(re.sub(r"(?<=[^\W\d_]{3})\.(?=[^\W\d_]{3})", ". ", raw), brand_names)
    if not desc:
        return None
    o, d = old.split(), desc.split()
    # each old word as a whole ("Сет-М") and in its pieces ("Метал,Платно")
    parts = [[key(t)] + [key(p) for p in re.split(r"[,/.-]", t) if key(p)] for t in o]
    old_keys = [p for ps in parts for p in ps if len(p) >= 4]
    present = [next((j for j, ps in enumerate(parts) if any(same_word(key(t), p) for p in ps)), None) if key(t) else -1
               for t in d]
    # a hyphen-joined listing word goes in only whole: none of it in the name
    # ("ПИЖАМИ-САТЕН" beside "Сатен")
    for x, t in enumerate(d):
        if present[x] is None and "-" in t and any(
                same_word(key(h), p) for h in t.split("-") if key(h) for ps in parts for p in ps):
            present[x] = -1
    ins = [p is None and (_insertable(t, v) or (x == 0 and key(t) in PACKAGING and v.is_noun(key(t))))
           and key(t) not in dotted
           and not any(fuzz.ratio(key(t), p) >= 75 for p in old_keys) for x, (p, t) in enumerate(zip(present, d))]
    old_words = [w for t in o for w in re.split(r"[,/.-]", t) if w]
    # another spelling of the brand ("ВИВАХ" beside ВИВАКС) never goes in
    brand_keys = {key(w) for n in brand_names for w in n.split() if len(key(w)) >= 4}
    for x, t in enumerate(d):
        if ins[x] and any(fuzz.ratio(key(t), b) >= 75 for b in brand_keys):
            ins[x] = False
    for x, t in enumerate(d):  # never a second word for something the name says
        if ins[x] and key(t) not in LINKS and _repeats(t, old_words, v):
            ins[x] = False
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
    for x in range(1, len(d) - 1):  # "Гел За Туш", "Галети Со [Сол]"
        if (present[x] is None and key(d[x]) in LINKS and ins[x - 1]
                and (ins[x + 1] or present[x + 1] not in (None, -1))):
            ins[x] = True
    if not any(ins):
        return None

    lead = _brand_lead(o, {key(w) for n in brand_names for w in n.split()}, brand_names)
    inserts: dict[int, list[str]] = collections.defaultdict(list)
    added: list[str] = []
    cut_short = False
    seen: set[str] = set()
    x = 0
    while x < len(d):
        if not ins[x]:
            x += 1
            continue
        y = x
        while y < len(d) and ins[y]:
            y += 1
        # "ГРАДИНАРСКО [ЛОПАТЧЕ]": the word after an adjective is its noun
        # (4+ letters: Spar's Latin codes come out of name_from_raw as short
        # Cyrillic "words", "WPO" -> "Њпо")
        if (y < len(d) and present[y] is None and _plain(d[y], v) and key(d[y]) not in dotted
                and len(re.findall(r"[^\W\d_]", d[y])) >= 4 and _ADJECTIVE.search(key(d[y - 1]))):
            ins[y] = True
            y += 1
        # "ПАТНИЧКИ [КУФЕР]": the adjective before an inserted noun comes too
        if (x > 0 and present[x - 1] is None and not ins[x - 1] and _plain(d[x - 1], v)
                and key(d[x - 1]) not in dotted and _ADJECTIVE.search(key(d[x - 1]))):
            x -= 1
        # every word once, and never a second spelling of one the name has
        # ("О'ДОР Кафе Голд Кафе", "Бастумчиња Бастунчиња"), whichever rule added it
        run = []
        for t in d[x:y]:
            kt = key(t)
            if kt not in LINKS and (kt in seen or _repeats(t, old_words, v)
                                    or any(fuzz.ratio(kt, p) >= 75 for p in old_keys)
                                    or (allowed is not None and kt not in allowed)):
                continue
            seen.add(kt)
            run.append(t[:1].upper() + t[1:].lower())
        while run and key(run[0]) in LINKS:
            run.pop(0)
        # a link at the end stays only if the word after it is in the name
        while run and key(run[-1]) in LINKS and (y >= len(d) or present[y] in (None, -1)):
            run.pop()
        if not [t for t in run if key(t) not in LINKS]:
            x = y
            continue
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
    # inserted phrases can still repeat each other ("Део … Дезодоранс")
    for w in added:
        if key(w) not in LINKS and _repeats(w, [x for x in new.split() if x is not w and len(key(x)) >= 3], v):
            reasons.append(f"repeats a word: {key(w)}")
            break
    if cut_short:
        reasons.append("noun after the inserted words still missing")
    # desc: the raw text cleaned by name_from_raw (Cyrillic, no sizes/codes)
    bw = {key(w) for n in brand_names for w in n.split()}
    head = head_word(desc, bw)
    if head and len(head) >= 4 and v.is_noun(head) and not any(same_word(head, key(w)) or fuzz.ratio(head, key(w)) >= 75
                                           for w in new.split()):
        reasons.append(f"product word still missing: {head}")
    # a brand word that starts the listing is its product noun ("ЧИПС …",
    # "ЛУК …" have junk brands of their own); one further in is the brand
    first = key(desc.split()[0]) if desc.split() else ""
    brandish = sorted(w for w in added_keys if w in v.any_brand_word and w != first)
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


JUDGE_BATCH = 40
JUDGE_SYSTEM_PROMPT = """\
You check product display names in a Macedonian grocery catalog. Each item \
has the chain's RAW listing text (all caps, sometimes Latin-keyboard \
Macedonian), the OLD display name and the NEW one, which only inserted \
words taken from the raw text. Display names put the brand first in \
capitals, then the product words capitalized, then the size.

For each item decide whether NEW is a better name for the product in RAW \
than OLD:
  "better": NEW says more clearly what the product is, and reads correctly;
  "same":   no real difference, or better in one way and worse in another;
  "worse":  NEW is wrong: a word is repeated or contradicts another, a \
brand/maker word was inserted as if it were a product word, words are in \
a misleading order, or an adjective was added without its noun.
When the verdict isn't "better", give "fixed": the name you would use \
(same style, only words supported by RAW or OLD), else null.

Answer JSON only: {"results": [{"id": "r0", "verdict": "better", "fixed": null}, ...]}"""


def judge(log_path: Path, provider: str, per_chain_sample: int, seed: int, record: bool = False) -> None:
    from llm_match import _PROVIDERS

    changes = json.loads(log_path.read_text())
    rnd = random.Random(seed)
    by_chain = collections.defaultdict(list)
    for c in changes:
        by_chain[c["chain"]].append(c)
    picked = []
    for chain, cs in sorted(by_chain.items()):
        flagged = [c for c in cs if c["review"]]
        clean = [c for c in cs if not c["review"]]
        picked += [{**c, "group": "flagged"} for c in flagged]
        picked += [{**c, "group": "sample"} for c in rnd.sample(clean, min(per_chain_sample, len(clean)))]
    print(f"judging {len(picked)} row(s) with {provider}")
    verdicts = {}
    for start in range(0, len(picked), JUDGE_BATCH):
        batch = picked[start:start + JUDGE_BATCH]
        prompt = "\n".join(
            json.dumps({"id": f"r{i}", "raw": c["raw"], "old": c["old"], "new": c["new"]}, ensure_ascii=False)
            for i, c in enumerate(batch))
        try:
            text = _PROVIDERS[provider](prompt, JUDGE_SYSTEM_PROMPT)
            text = re.sub(r"^```(?:json)?|```$", "", text.strip()).strip()
            results = json.loads(text)["results"]
        except Exception as e:  # noqa: BLE001 - a failed batch is reported, the rest go on
            print(f"  batch {start // JUDGE_BATCH + 1} FAILED: {e}")
            continue
        for r in results:
            i = int(str(r.get("id", "")).lstrip("r") or -1) if str(r.get("id", "")).lstrip("r").isdigit() else -1
            if 0 <= i < len(batch) and r.get("verdict") in ("better", "same", "worse"):
                verdicts[batch[i]["id"]] = {"verdict": r["verdict"], "fixed": r.get("fixed")}
        print(f"  batch {start // JUDGE_BATCH + 1}: {len(results)}/{len(batch)}")
    out = []
    tally = collections.defaultdict(collections.Counter)
    for c in picked:
        v = verdicts.get(c["id"])
        tally[c["chain"], c["group"]][v["verdict"] if v else "no answer"] += 1
        out.append({**c, **(v or {"verdict": None, "fixed": None})})
    for (chain, group), t in sorted(tally.items()):
        n = sum(t.values())
        print(f"  {chain:9} {group:8} {n:5}  " + "  ".join(f"{k} {v} ({100 * v / n:.0f}%)" for k, v in t.most_common()))
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    path = LOG_DIR / f"product_words_judge_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
    path.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f"verdicts: {path}")
    if not record:
        return
    # the verdict goes beside the row's own reasons; an unflagged row the
    # model calls better stays unflagged
    updates = []
    for c in out:
        if not c["verdict"] or (c["verdict"] == "better" and not c["review"]):
            continue
        note = f"llm {c['verdict']}" + (f": {c['fixed']}" if c.get("fixed") else "")
        updates.append(("; ".join(x for x in (c["review"], note) if x)[:200], c["id"], c["new"]))
    with db.connect(provider) as conn:
        with conn.cursor() as cur:
            # only rows still holding the name this log gave them
            cur.executemany("update silver_products set canonical_name_review = %s where id = %s and canonical_name = %s",
                            updates)
        conn.commit()
    print(f"recorded {len(updates)} verdict(s) in canonical_name_review")


def gold_changes(conn, v: Vocabulary, strict: bool) -> list[dict]:
    """Same insertion on gold names. A gold product from one chain takes
    what its listing gives; one from several chains only words the listings
    of 2+ chains give (one chain's odd wording stays out of the shared name).
    Rows with review reasons are reported, not changed (gold has no review
    column)."""
    golds = conn.execute(
        """select g.id::text, g.canonical_name,
                  array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                  coalesce((select array_agg(raw_text) from brand_aliases a where a.brand_id = b.id), '{}'),
                  array_agg(ch.slug order by ch.slug, s.raw_string), array_agg(s.raw_string order by ch.slug, s.raw_string)
           from gold_products g
           join silver_products_gold_product l on l.gold_product_id = g.id
           join silver_products s on s.id = l.silver_product_id
           join chains ch on ch.id = s.chain_id
           left join brands b on b.id = g.brand_id
           group by g.id, b.id"""
    ).fetchall()
    out = []
    for gid, name, brand_names, chains, raws in golds:
        names = [n for n in brand_names if n]
        if strict and has_product_noun(name, names, v):
            continue
        allowed = None
        if len(set(chains)) > 1:
            by_key: dict[str, set[str]] = collections.defaultdict(set)
            for chain, raw in zip(chains, raws):
                r = add_words(name, raw, names, v)
                for w in (r[1] if r else []):
                    by_key[key(w)].add(chain)
            allowed = {k for k, cs in by_key.items() if len(cs) >= 2}
            if not allowed:
                continue
        best = None
        for chain, raw in zip(chains, raws):  # the listing that gives the most
            r = add_words(name, raw, names, v, allowed)
            if r and r[0] != name and (best is None or len(r[1]) > len(best[0][1])):
                best = (r, chain, raw)
        if best:
            (new, added, reasons), chain, raw = best
            out.append({"id": gid, "chain": "+".join(sorted(set(chains))), "raw": " | ".join(raws)[:300],
                        "old": name, "new": new, "added": added, "review": "; ".join(reasons)[:200] or None})
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--sample", type=int, default=25, help="print this many random changes")
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", type=Path, help="write every change as JSONL here (dry run too)")
    ap.add_argument("--chains", help="comma-separated chain slugs (default: all)")
    ap.add_argument("--strict", action="store_true", help="only names that hold no product noun yet")
    ap.add_argument("--gold", action="store_true", help="gold names instead of silver (flagged ones left unchanged)")
    ap.add_argument("--judge", type=Path, metavar="LOG", help="grade an apply log with a model; no writes")
    ap.add_argument("--provider", default="gemini")
    ap.add_argument("--judge-sample", type=int, default=100, help="unflagged rows judged per chain")
    ap.add_argument("--record", action="store_true", help="with --judge: add the verdicts to canonical_name_review")
    args = ap.parse_args()
    if args.gold:
        with db.connect() as conn:
            v = Vocabulary(conn)
            changes = gold_changes(conn, v, args.strict)
            flagged = [c for c in changes if c["review"]]
            ok = [c for c in changes if not c["review"]]
            multi = sum(1 for c in changes if "+" in c["chain"])
            print(f"{len(changes)} gold name(s) to change ({multi} multi-chain), "
                  f"{len(flagged)} flagged (left unchanged)")
            rnd = random.Random(args.seed)
            for c in rnd.sample(changes, min(args.sample, len(changes))):
                print(f"  [{c['chain']}] {c['old']}  =>  {c['new']}" + (f"   [{c['review']}]" if c["review"] else ""))
            if args.out:
                args.out.write_text("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in changes))
            if not args.apply:
                return
            with conn.cursor() as cur:
                cur.executemany("update gold_products set canonical_name = %s where id = %s and canonical_name = %s",
                                [(c["new"], c["id"], c["old"]) for c in ok])
            conn.commit()
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        log = LOG_DIR / f"product_words_gold_{datetime.now(timezone.utc):%Y%m%dT%H%M%SZ}.json"
        log.write_text(json.dumps({"changed": ok, "flagged_unchanged": flagged}, ensure_ascii=False, indent=1))
        print(f"changed {len(ok)} gold name(s); {len(flagged)} flagged left as they are; log {log}")
        return
    if args.judge:
        judge(args.judge, args.provider, args.judge_sample, args.seed, args.record)
        return

    chains = args.chains.split(",") if args.chains else None
    with db.connect() as conn:
        v = Vocabulary(conn)
        rows = conn.execute(
            """select s.id::text, ch.slug, s.raw_string, s.canonical_name,
                      array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                      coalesce((select array_agg(a.raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
               from silver_products s join chains ch on ch.id = s.chain_id
               left join brands b on b.id = s.brand_id
               where s.canonical_name is not null and ch.slug <> all(%s)
                 and (%s::text[] is null or ch.slug = any(%s))""",
            (list(SKIP_CHAINS), chains, chains),
        ).fetchall()
        changes = []
        for sid, chain, raw, old, brand_names in rows:
            names = [n for n in brand_names if n]
            # --strict: only names with no product noun at all. Where the
            # model already named the product (most of Ramstore), the raw's
            # other words are mostly synonyms of it ("Овошни" beside "Фрутс")
            if args.strict and has_product_noun(old, names, v):
                continue
            r = add_words(old, raw, names, v)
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
