"""Write silver_products.canonical_name_en for rows that have none (2026-10-08).
silver_names_backfill.py copies English names from gold; this translates the
rest (rows not in gold, new chains) with a model. Free providers only by
default (groq, workers_ai, openrouter), so Gemini's quota stays with gold.

Each batch's prompt carries a glossary learned from rows that already have
English (build_glossary: лубеница = watermelon) and each row's category.
Every translation gets a confidence (canonical_name_en_confidence, 0-1) and,
when a person should look at it, a reason (canonical_name_en_review):
  1. The model rates itself and says when the name is unclear.
  2. Checks lower it: a glossary word missing from the English (hard: always
     reviewed), a number that's in neither the name nor the listing (hard),
     the brand's Latin name missing, a word left transliterated, a name with
     one content word or fewer, an English word whose usual Macedonian
     source isn't in the name or listing (hard: "Јаже жичано" -> "wire rake";
     see build_lexicon).
  3. --second-provider/--second-model translates too (a different model
     family: the same model repeats its own mistakes). The two agree when the
     words match (agree()) or the meanings do (bge-m3 cosine >= EMBED_AGREE_AT).
     Agreement raises the score; disagreement caps it at 0.5 unless both
     models are sure and no check objects.
Codes found only in the listing (supplier/stock codes) are dropped from the
English (strip_codes). Rows below REVIEW_BELOW get a review reason. Out-of-scope departments are
skipped unless --include-out-of-scope. Tested 2026-10-08 on 120 rows that had
English: 20% sent to review, a few single-noun swaps passed.

Groq's 200k tokens/day is ~200 rows; Workers AI gpt-oss-120b is the same
model without that cap:

    uv run python -u translate_silver_names.py --provider workers_ai --model @cf/openai/gpt-oss-120b \
        --second-provider workers_ai --second-model @cf/qwen/qwen3-30b-a3b-fp8 --second-below 1.01 --apply
    ... --test 120    # rows that already have English: compare, no writes
    ... --limit 200   # without --apply: print, no writes
    ... --order desc  # a second worker on another provider takes the rows from the other end
"""

import argparse
import collections
import json
import math
import os
import random
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

from rapidfuzz import fuzz

import db
import llm_match
from brand_logos import cyrillic_to_latin
from build_catalog import format_product_name
from categorize import out_of_scope_main_ids
from llm_match import _PROVIDERS, embed_workers_ai

SYSTEM_ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"
BATCH = 20           # 40 overflowed Groq's 8k request cap once confidence was added
SECOND_OPINION_BELOW = 0.95   # models rate wrong guesses 0.85+ ("праска" -> spray)
REVIEW_BELOW = 0.7
AGREE_AT = 0.6         # word overlap (Jaccard) of content() of the two translations (see agree())
FLAG_PENALTY = 0.15
MAX_FAILURES = 5
EMBED_AGREE_AT = 0.85   # cosine (bge-m3) of the two full translations; tuned 2026-10-08 on 80
                        # pairs: seasoning/spice 0.83 and stickers/patches 0.80 sit just under it,
                        # can/bottle 0.80 and garden/dish cleaner 0.88 are the misses either side
SURE_DESPITE_DISAGREEING = 0.9   # both models at least this sure: a disagreement alone isn't sent to review
GLOSSARY_MIN_ROWS = 10
GLOSSARY_SHARE = 0.75   # бигор=limescale is 35/45
GLOSSARY_MAX_PER_BATCH = 80
# Pairs the counting learns wrongly (word -> English it is not), found by the
# Dim/Zur Market review sessions (2026-10-21): ФСТАК rows teach стак=pistachio
# (СТАК is glass), the brand Еверидеј teaches alkaline, toothpaste rows teach
# паста=toothpaste for pasta and spreads, and so on.
GLOSSARY_WRONG = [("стак", "pistachio"), ("евридеј", "alkaline"), ("паста", "toothpaste"),
                  ("пилсенер", "can"), ("кафена", "brown"), ("кронат", "gold"), ("кофа", "bucket"),
                  ("сир", "cheese"), ("твист", "cracker")]
# build_lexicon, tuned 2026-10-12 on 918 model translations: 27% flagged (a
# third of the flags real errors, half of those not caught by anything else)
LEXICON_MIN_EN = 8       # an English word needs this many trusted rows to be checked
LEXICON_MIN_PAIR = 3
LEXICON_SHARE = 0.5      # its Macedonian sources: stems in this share of its rows
LEXICON_FWD_SHARE = 0.3  # a stem "gives" an English word found in this share of the stem's rows

SYSTEM_PROMPT = """\
You translate Macedonian grocery/retail product names into English for a
price-comparison catalog. Input lines are "id | Macedonian name | brand's
official Latin name | catalog category | the chain's original listing text".
The listing text is the ground truth: use it when the Macedonian name is
vague or cut short ("Од јавор 250мл" with listing "СИРУП ОД ЈАВОР 250МЛ" is
maple syrup). The category tells you what kind of product it is ("Со 3
функции" in "Shower heads" is a shower head with 3 functions).

The input may start with a "Glossary:" line: how our catalog translates
words in these names, learned from thousands of checked names. Use those
translations unless the listing plainly means something else.

For each line write the English product name:
- Start with the brand's official Latin name exactly as given (if one is
  given), then the product in natural English: "Nivea Men deodorant spray
  Fresh Active 150ml", "Podravka hot ajvar 530g".
- Translate the words; never transliterate Macedonian words into Latin
  letters ("сирење" is "cheese", not "sirenje"). Keep names of flavours,
  product lines and dishes that have no English word (ajvar, burek, tahini)
  in their usual English spelling.
- Keep sizes and counts, written g, kg, ml, l, cm, mm, pcs ("500мл" -> 500ml,
  "10ком" -> 10 pcs). Keep codes and model numbers that are in the
  Macedonian name as printed; leave out codes found only in the listing
  (supplier and stock codes like "CY4656080", "S0525", "АЏ718632").
- Do not add facts that aren't in the name or the listing.
- "рефус" means sold loose, not a product word; "шише" is the bottle.

Also rate each answer:
- "confidence": 0.0-1.0, how sure you are that the English names the same
  product. Below 0.6 when you had to guess what the product is, when a word
  has several meanings and nothing decides it ("праска" peach vs spray,
  "кош" basket vs hoop), or when the name and listing disagree.
- "unclear": a few words on what is unclear, or "" when nothing is.

Respond ONLY with JSON: {"items": [{"id": "...", "en": "...", "confidence": 0.9, "unclear": ""}, ...]}
— every input id exactly once.
"""

NUM = re.compile(r"\d+(?:[.,]\d+)?")
CYR_WORD = re.compile(r"(?<![\w])[А-Яа-яЀ-ӿ]{3,}")   # not "мед" in "40мед"
SIZE_WORD = re.compile(r"^(?:г|гр|кг|мл|л|см|мм|ком|пак|x|х)$", re.I)


def fold(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", s.lower())).strip()


def numbers(s: str) -> set[str]:
    out = set()
    for n in NUM.findall(s or ""):
        n = n.replace(",", ".")
        out.add(n.rstrip("0").rstrip(".") if "." in n else n)
    return out


def stem(word: str) -> str:
    """Macedonian word without its ending, so праска/праски and
    мелен/мелена share an entry."""
    return re.sub(r"[аеиоуј]+$", "", word.lower())


def en_token(w: str) -> str:
    return w[:-1] if len(w) > 3 and w.endswith("s") else w


def build_glossary(conn, exclude: set[str]) -> dict[str, tuple[str, list[str]]]:
    """Macedonian word stem -> (a spelling, English words) learned from silver
    rows that already have English (mostly copied from gold). An English
    word qualifies when it's in GLOSSARY_SHARE of the stem's rows, over
    GLOSSARY_MIN_ROWS. Model-written English (no confidence yet: the Groq
    run of 2026-10-08) and `exclude` (a --test sample) are left out."""
    n_mk = collections.Counter()
    n_pair = collections.Counter()
    spelling: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for sid, name, en, bcn, ben in conn.execute("""
            select s.id::text, s.canonical_name, s.canonical_name_en, b.canonical_name, b.canonical_name_en
            from silver_products s left join brands b on b.id = s.brand_id
            where s.canonical_name_en is not null and coalesce(s.updated_by_provider, '') <> 'groq'"""):
        if sid in exclude:
            continue
        brand_mk = {stem(w) for w in (bcn or "").split()}
        brand_en = set(fold(ben or "").split())
        stems = {}
        for w in CYR_WORD.findall(name or ""):
            st = stem(w)
            if len(st) >= 3 and st not in brand_mk:
                stems[st] = w.lower()
        ens = {en_token(w) for w in fold(en).split()
               if len(w) >= 3 and w not in STOP and w not in brand_en and not any(c.isdigit() for c in w)}
        for st, w in stems.items():
            n_mk[st] += 1
            spelling[st][w] += 1
            for e in ens:
                n_pair[st, e] += 1
    best: dict[str, list[str]] = collections.defaultdict(list)
    wrong = {(stem(w), en_token(e)) for w, e in GLOSSARY_WRONG}
    for (st, e), n in n_pair.items():
        if (st, e) in wrong:
            continue
        # an English word that is the Macedonian one transliterated is a
        # name (пелинковец/pelinkovac), not a translation to check
        if (n_mk[st] >= GLOSSARY_MIN_ROWS and n / n_mk[st] >= GLOSSARY_SHARE
                and fuzz.ratio(fold(cyrillic_to_latin(spelling[st].most_common(1)[0][0])), e) < 75):
            best[st].append(e)
    return {st: (spelling[st].most_common(1)[0][0], es) for st, es in best.items()}


def glossary_hits(text: str, glossary: dict) -> dict[str, tuple[str, list[str]]]:
    return {st: glossary[st] for w in CYR_WORD.findall(text or "") if (st := stem(w)) in glossary}


def build_lexicon(conn, exclude: set[str]) -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """Which Macedonian words an English word comes from, learned from rows
    whose English was copied from gold (no model confidence, no provider).
    Returns (sources: English word -> stems, gives: stem -> English words).
    An English word is checked when it's common enough to know its sources;
    rare words pass. `exclude` is a --test sample."""
    n_en: collections.Counter = collections.Counter()
    n_mk: collections.Counter = collections.Counter()
    pair: collections.Counter = collections.Counter()
    for sid, name, raw, en, ben in conn.execute("""
            select s.id::text, s.canonical_name, s.raw_string, s.canonical_name_en, b.canonical_name_en
            from silver_products s left join brands b on b.id = s.brand_id
            where s.canonical_name_en is not null and s.canonical_name_en_confidence is null
              and s.updated_by_provider is null"""):
        if sid in exclude:
            continue
        stems = mk_stems(f"{name} {raw}")
        n_mk.update(stems)
        for e in en_words(en, ben):
            n_en[e] += 1
            for st in stems:
                pair[e, st] += 1
    sources: dict[str, set[str]] = collections.defaultdict(set)
    gives: dict[str, set[str]] = collections.defaultdict(set)
    for (e, st), n in pair.items():
        if n_en[e] >= LEXICON_MIN_EN and n >= LEXICON_MIN_PAIR and n / n_en[e] >= LEXICON_SHARE:
            sources[e].add(st)
        if n >= 2 and n / n_mk[st] >= LEXICON_FWD_SHARE:
            gives[st].add(e)
    return dict(sources), dict(gives)


def mk_stems(text: str) -> set[str]:
    return {st for w in CYR_WORD.findall(text or "") if len(st := stem(w)) >= 3}


def en_words(en: str, ben: str | None) -> set[str]:
    drop = set(fold(ben or "").split()) | STOP
    return {en_token(w) for w in fold(en).split()
            if len(w) >= 3 and w not in drop and not any(c.isdigit() for c in w)}


def unsupported(name: str, raw: str, en: str, ben: str | None, cat: str | None, lexicon) -> list[str]:
    """English words whose usual Macedonian source isn't in the name or the
    listing ("Јаже жичано" -> "rake": rope is јаже, a rake is гребло). A
    source matches on its first 4 letters anywhere (годи in новогодишен);
    the category's own words, words a stem in the text usually gives
    (свеќник -> holder) and words carried over in Latin count as support."""
    sources, gives = lexicon
    text = f"{name} {raw}".lower()
    cat_words = {en_token(w) for w in fold(cat or "").split()}
    given = set().union(*(gives.get(st, set()) for st in mk_stems(f"{name} {raw}")))
    # carried over, not translated: Latin words and transliterations (VITALIA, Суммер, PROFESIONAL)
    carried = {w for w in fold(f"{name} {raw} {cyrillic_to_latin(name)} {cyrillic_to_latin(raw or '')}").split()
               if len(w) >= 4}
    return sorted(e for e in en_words(en, ben) if e in sources and e not in cat_words and e not in given
                  and not any(src[:4] in text for src in sources[e])
                  and not any(c[:5] == e[:5] for c in carried))


_N = r"\d{1,4}(?:[.,]\d+)?"
SIZE_TOKEN = re.compile(rf"""(?:
      [\d.,/*x×х-]*\d\s?(?:g|gr|kg|ml|l|lt|cl|cm|mm|m|sm|pcs|gb|tb|mah|w|v|%)\.?   # 500g, 2.25L, 45SM, 128GB
    | ø?{_N}(?:[x×х*/]ø?{_N})+                                    # 40x60, 1/6, 5×Ø22
    | \d{{1,3}}(?:[.,]\d+)?-\d{{1,3}}(?:[.,]\d+)?                     # 25-30, 4.5-9
    | ø\d+ | \d+-in-\d+ )""", re.I | re.X)
UNIT = re.compile(r"^(?:g|gr|kg|ml|l|lt|cl|cm|mm|m|pcs|pc|pieces|%)\.?$", re.I)
COUNT_WORDS = {"no", "no.", "nr", "nr.", "number", "size", "of", "x"}


def strip_codes(en: str, name: str) -> str:
    """Drop codes the model copied from the listing but the Macedonian name
    doesn't have ("Flower plate CY4656080", "Girls shoes 25-30 S95-72"): a
    token with digits stays when all its numbers are in the name, or it's a
    size, dimension or range, or a bare number before a unit or after
    "No."/"size"."""
    keep_nums = numbers(name)
    words = en.split()
    out = []
    for i, w in enumerate(words):
        core = w.strip("()[],;:")
        if not re.search(r"\d", core):
            out.append(w)
            continue
        nums = numbers(core)
        next_unit = i + 1 < len(words) and UNIT.match(words[i + 1].strip("(),"))
        after_count = i > 0 and words[i - 1].lower() in COUNT_WORDS
        if (nums and nums <= keep_nums) or SIZE_TOKEN.fullmatch(core) or next_unit or after_count:
            out.append(w)
    cleaned = re.sub(r"\(\s*\)", "", " ".join(out))
    return re.sub(r"\s+", " ", cleaned).strip(" -,") or en


def has_word(en: str, want: str) -> bool:
    """want in en, allowing word forms (mechanism/mechanical) and compounds
    (eye shadow/eyeshadow)."""
    if want in fold(en).replace(" ", ""):
        return True
    for t in (en_token(w) for w in fold(en).split()):
        n = len(os.path.commonprefix([t, want]))
        if n >= min(len(t), len(want)) or n >= 6:
            return True
    return False


def checks(name: str, ben: str | None, bcn: str | None, raw: str, en: str,
           glossary: dict | None = None, lexicon=None, cat: str | None = None) -> list[str]:
    flags = []
    brand_mk = {stem(w) for w in (bcn or "").split()}
    missed = [f"{w}={'/'.join(es)}" for st, (w, es) in glossary_hits(name, glossary or {}).items()
              if st not in brand_mk and not any(has_word(en, e) for e in es)]
    if missed:
        flags.append("glossary: " + ", ".join(missed))
    invented = numbers(en) - numbers(name) - numbers(raw) - {"1"}   # "кг" -> "1kg" is fine
    if invented:
        flags.append("number not in listing: " + ",".join(sorted(invented)))
    if lexicon and (extra := unsupported(name, raw, en, ben, cat, lexicon)):
        flags.append("word not in listing: " + ",".join(extra))
    if ben and fold(ben) not in fold(en):
        flags.append("brand missing")
    brand_words = {w.lower() for b in (bcn, ben) if b for w in b.split()}
    content = [w for w in CYR_WORD.findall(name or "") if w.lower() not in brand_words]
    en_words = set(fold(en).split())
    translit = [w for w in content if len(w) >= 4 and fold(cyrillic_to_latin(w)) in en_words]
    if translit:
        flags.append("transliterated: " + ",".join(translit))
    # a Cyrillic word the model passed through ("Fresh pork пафлак", "Marlboro
    # TAЧ"); codes with digits ("АСР2012", "П.12п") are model numbers, not words
    left = [t for t in en.split() if re.search(r"[Ѐ-ӿ]", t) and not re.search(r"\d", t)
            and len(re.sub(r"[^\w]", "", t)) >= 3]
    if left:
        flags.append("cyrillic left: " + ",".join(left))
    raw_content = [w for w in CYR_WORD.findall(raw or "") if w.lower() not in brand_words]
    if len(content) <= 1 and len(raw_content) <= 1:
        flags.append("vague name")
    return flags


LEXICON: tuple[dict, dict] | None = None   # build_lexicon, loaded once by main()

MODEL_SETTING = {"groq": "GROQ_MODEL", "workers_ai": "WORKERS_AI_MODEL",
                 "openrouter": "OPENROUTER_MODEL", "gemini": "GEMINI_MODEL"}


def ask(provider: str, model: str | None, prompt: str) -> str:
    """One call; `model` overrides the provider's default for this call only,
    so the first and second opinion can be two models of one provider."""
    setting = MODEL_SETTING.get(provider)
    if model and setting:
        setattr(llm_match, setting, model)
    return _PROVIDERS[provider](prompt, SYSTEM_PROMPT)


def translate(provider: str, batch: list[dict], glossary: dict, model: str | None = None) -> dict[str, dict]:
    """Returns id -> {en, confidence, unclear}."""
    rows = [(r["id"],) for r in batch]
    lines = [f"{i} | {r['name']} | {r['ben'] or ''} | {r['cat'] or ''} | {r['raw']}" for i, r in enumerate(batch)]
    hits = {}
    for r in batch:
        hits.update(glossary_hits(f"{r['name']} {r['raw']}", glossary))
    if hits:
        pairs = sorted({f"{w} = {'/'.join(es)}" for w, es in hits.values()})[:GLOSSARY_MAX_PER_BATCH]
        lines.insert(0, "Glossary: " + "; ".join(pairs))
    text = ask(provider, model, "\n".join(lines))
    m = re.search(r"\{.*\}", text, re.S)
    data = json.loads(m.group(0)) if m else {}
    items = data.get("items", []) if isinstance(data, dict) else []
    out = {}
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        idx = str(it.get("id", "")).strip()
        en = (it.get("en") or "").strip()
        if not (idx.isdigit() and int(idx) < len(rows) and en):
            continue
        en = strip_codes(en, batch[int(idx)]["name"])
        try:
            conf = min(1.0, max(0.0, float(it.get("confidence", 0.5))))
        except (TypeError, ValueError):
            conf = 0.5
        out[rows[int(idx)][0]] = {"en": en, "confidence": conf, "unclear": (it.get("unclear") or "").strip()}
    return out


STOP = {"with", "and", "for", "of", "the", "in", "a", "an", "set", "pcs", "no", "number", "ml", "l", "g", "kg", "cm", "mm", "x"}
HARD_FLAGS = ("number not in listing", "word not in listing", "glossary", "cyrillic left")   # a second opinion can't clear these; "transliterated"
# stays soft: product lines are often loanwords (Platinum, Zero, Aurora)


def content(en: str, ben: str | None) -> str:
    """The product words of a translation: no brand, numbers, units or
    filler, plurals folded — what two translations must agree on."""
    drop = set(fold(ben or "").split()) | STOP
    words = [w.rstrip("s") if len(w) > 3 else w for w in fold(en).split()
             if len(w) > 1 and w not in drop and not any(ch.isdigit() for ch in w)]
    return " ".join(words)


def same_word(a: str, b: str) -> bool:
    """deo/deodorant, whisky/whiskey, napkin/napkins."""
    if a == b or (min(len(a), len(b)) >= 3 and (a.startswith(b) or b.startswith(a))):
        return True
    return len(os.path.commonprefix([a, b])) >= 5 or fuzz.ratio(a, b) >= 85


def agree(a: str, b: str) -> bool:
    """The shorter translation's product words all appear in the longer one
    (word forms count) with at most two extra words ("axe deo africa" /
    "axe africa deodorant", "gin glass" / "gin shot glass"), or most words
    match. "metal trash can" vs "metal shower" is a disagreement."""
    wa, wb = a.split(), b.split()
    if not wa or not wb:
        return wa == wb
    short, long_ = sorted((wa, wb), key=len)
    matched = sum(1 for w in short if any(same_word(w, v) for v in long_))
    if matched == len(short) and len(long_) - matched <= 2:
        return True
    return matched / (len(short) + len(long_) - matched) >= AGREE_AT


def cosine(a: list[float], b: list[float]) -> float:
    return sum(x * y for x, y in zip(a, b)) / math.sqrt(sum(x * x for x in a) * sum(y * y for y in b))


def similarities(pairs: list[tuple[str, str]]) -> list[float | None]:
    """Meaning similarity of each (first, second) translation, so synonyms
    agree (seasoning/spice, eau de toilette/toilet water). None if the
    embedding call fails: the word rule alone decides then."""
    if not pairs:
        return []
    try:
        vecs = embed_workers_ai([a for a, _ in pairs] + [b for _, b in pairs])
    except Exception as e:  # noqa: BLE001
        print(f"    embeddings FAILED: {e}")
        return [None] * len(pairs)
    return [cosine(vecs[i], vecs[i + len(pairs)]) for i in range(len(pairs))]


def score(row: dict, got: dict, second: dict | None, glossary: dict,
          sim: float | None = None) -> tuple[float, str | None]:
    """Final confidence and review reason for one row."""
    flags = checks(row["name"], row["ben"], row["bcn"], row["raw"], got["en"], glossary, LEXICON, row.get("cat"))
    reasons = list(flags)
    if got["unclear"]:
        reasons.insert(0, "model: " + got["unclear"])
    conf = got["confidence"] - FLAG_PENALTY * len(flags)
    if second:
        if (agree(content(got["en"], row["ben"]), content(second["en"], row["ben"]))
                or (sim is not None and sim >= EMBED_AGREE_AT)):
            conf = min(got["confidence"], second["confidence"]) + 0.1 - FLAG_PENALTY * len(flags)
            reasons = [r for r in reasons if not r.startswith("model:")]
        elif min(got["confidence"], second["confidence"]) >= SURE_DESPITE_DISAGREEING and not flags:
            # both sure, nothing the checks object to: usually two wordings of
            # one product ("Birthday candle No. 2" / "Number 2 Birthday Candle").
            # The glossary check catches the confident-but-wrong ones.
            conf = min(conf, 0.75)
        else:
            conf = min(conf, 0.5)
            reasons.insert(0, f"second opinion: {second['en']}")
    conf = round(min(1.0, max(0.0, conf)), 2)
    if conf >= REVIEW_BELOW and not any(r.startswith(HARD_FLAGS) for r in reasons):
        return conf, None
    return min(conf, REVIEW_BELOW - 0.01) if conf >= REVIEW_BELOW else conf, ("; ".join(reasons) or "low confidence")[:200]


def run_batch(args, batch: list[dict], glossary: dict) -> dict[str, tuple[str, float, str | None, dict | None, dict]]:
    got = translate(args.provider, batch, glossary, args.model)
    need = [r for r in batch if r["id"] in got and (
        got[r["id"]]["confidence"] < args.second_below or got[r["id"]]["unclear"]
        or checks(r["name"], r["ben"], r["bcn"], r["raw"], got[r["id"]]["en"], glossary))]
    second = {}
    if args.second_provider and need:
        try:
            second = translate(args.second_provider, need, glossary, args.second_model)
        except Exception as e:  # noqa: BLE001
            print(f"    second opinion FAILED: {e}")
        print(f"    second opinion: {len(second)}/{len(need)}")
        if not second:
            # don't write one model's answers as if checked (2026-10-12: Workers AI's
            # quota ran out and ~720 rows went in unchecked); the batch counts as failed
            raise RuntimeError("no second opinion")
    ids = [r["id"] for r in batch if r["id"] in got and r["id"] in second]
    sims = dict(zip(ids, similarities([(got[i]["en"], second[i]["en"]) for i in ids])))
    out = {}
    for r in batch:
        if r["id"] not in got:
            continue
        conf, review = score(r, got[r["id"]], second.get(r["id"]), glossary, sims.get(r["id"]))
        out[r["id"]] = (got[r["id"]]["en"], conf, review, second.get(r["id"]), got[r["id"]])
    return out


def second_opinion_batch(args, batch: list[dict], glossary: dict) -> dict[str, tuple[float, str | None]]:
    """--second-opinion-since: rows already translated by one model alone.
    The stored English and confidence stand in for the first answer; the
    second model's answer only moves the confidence and the review reason,
    never the English (a disagreement goes to review with both)."""
    got = {r["id"]: {"en": r["old_en"], "confidence": float(r["conf"]), "unclear": ""} for r in batch}
    second = translate(args.second_provider, batch, glossary, args.second_model)
    ids = [r["id"] for r in batch if r["id"] in second]
    sims = dict(zip(ids, similarities([(got[i]["en"], second[i]["en"]) for i in ids])))
    return {r["id"]: score(r, got[r["id"]], second[r["id"]], glossary, sims.get(r["id"])) for r in batch if r["id"] in second}


def run_second_opinion(conn, args) -> None:
    every = args.every_row_in.split(",") if args.every_row_in else []
    rows = [dict(zip(("id", "name", "bcn", "ben", "old_en", "raw", "cat", "conf"), r)) for r in conn.execute("""
        select s.id::text, s.canonical_name, b.canonical_name, b.canonical_name_en, s.canonical_name_en, s.raw_string,
               cat.name_en, s.canonical_name_en_confidence
        from silver_products s left join brands b on b.id = s.brand_id
        left join categories cat on cat.id = s.category_id
        left join categories dept on dept.id = coalesce(cat.parent_id, cat.id)
        where s.canonical_name_en is not null and s.canonical_name_en_review is null
          and s.canonical_name_en_confidence is not null and s.updated_at >= %s
          and (dept.name_en = any(%s) or s.canonical_name_en_confidence < %s)
        order by s.id""", (args.second_opinion_since, every, args.second_below)).fetchall()]
    # an agreeing answer leaves no mark on the row, so resume from the logs
    done = {r["id"] for f in LOG_DIR.glob("translate_silver_names_second_apply_*.json")
            for r in json.loads(f.read_text())}
    rows = [r for r in rows if r["id"] not in done]
    if args.limit:
        random.seed(args.limit)
        rows = random.sample(rows, min(args.limit, len(rows)))
    glossary = build_glossary(conn, set())
    global LEXICON
    LEXICON = build_lexicon(conn, set())
    print(f"{len(rows)} row(s) -> second opinion {args.second_provider}")
    results, failures = [], 0
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    log_path = LOG_DIR / f"translate_silver_names_second_{'apply' if args.apply else 'plan'}_{stamp}.json"
    for start in range(0, len(rows), BATCH):
        batch = rows[start:start + BATCH]
        try:
            got = second_opinion_batch(args, batch, glossary)
            failures = 0
        except Exception as e:  # noqa: BLE001
            print(f"  batch {start // BATCH + 1} FAILED: {e}")
            failures += 1
            if failures >= MAX_FAILURES:
                print(f"stopping after {failures} failed batches in a row (quota?); re-run to resume")
                break
            continue
        flagged = sum(1 for _c, rv in got.values() if rv)
        print(f"  batch {start // BATCH + 1}: {len(got)}/{len(batch)}, {flagged} to review")
        results += [{**r, "confidence": got[r["id"]][0], "review": got[r["id"]][1]} for r in batch if r["id"] in got]
        if args.apply and got:
            with conn.cursor() as cur:
                cur.executemany("""update silver_products set canonical_name_en_confidence = %s, canonical_name_en_review = %s
                                   where id = %s and canonical_name_en_review is null""",
                                [(conf, review, sid) for sid, (conf, review) in got.items()])
            conn.commit()
            log_path.write_text(json.dumps(results, ensure_ascii=False, indent=1, default=str))
    for r in results:
        if r["review"]:
            print(f"  {r['confidence']:.2f} {r['name'][:40]:40} -> {r['old_en']}\n         review: {r['review']}")
    print(f"\n{sum(not r['review'] for r in results)} ok, {sum(bool(r['review']) for r in results)} to review")
    log_path.write_text(json.dumps(results, ensure_ascii=False, indent=1, default=str))
    print(f"results: {log_path}")


def main() -> None:
    providers = ["groq", "workers_ai", "openrouter", "gemini", "anthropic"]
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", choices=providers, default="groq")
    ap.add_argument("--model", help="the provider's model for this run (default: its LLM_MATCH_*_MODEL)")
    ap.add_argument("--second-provider", choices=providers)
    ap.add_argument("--second-model")
    ap.add_argument("--include-out-of-scope", action="store_true",
                    help="also translate rows in departments that stop at silver (skipped by default)")
    ap.add_argument("--second-below", type=float, default=SECOND_OPINION_BELOW,
                    help="ask --second-provider about rows the first model rated below this (1.01 = every row)")
    ap.add_argument("--test", type=int, help="translate N rows that already have English and compare")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--chains", help="comma-separated chain slugs")
    ap.add_argument("--created-since", metavar="TIMESTAMP",
                    help="only silver rows created at or after this (new_listings.py: just the new products)")
    ap.add_argument("--order", choices=("asc", "desc", "random", "newest"), default="asc",
                    help="row order; with --apply, workers on other providers can share the rows "
                         "(each batch skips rows another worker translated meanwhile)")
    ap.add_argument("--exclude-ids", metavar="FILE",
                    help="skip the silver ids in FILE (one per line), e.g. rows sent to a Claude session")
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--second-opinion-since", metavar="TIMESTAMP",
                    help="ask --second-provider about rows translated since then and not in review; "
                         "rescores them, never changes the English")
    ap.add_argument("--every-row-in", metavar="DEPARTMENTS",
                    help="with --second-opinion-since: comma-separated department name_en checked in full; "
                         "other rows only below --second-below")
    args = ap.parse_args()
    if args.second_opinion_since:
        if not args.second_provider:
            ap.error("--second-opinion-since needs --second-provider")
        with db.connect(args.second_provider) as conn:
            conn.execute("select set_config('smetka.actor_id', %s, false)", (SYSTEM_ACTOR,))
            if args.second_model:
                conn.execute("select set_config('smetka.actor_model', %s, false)", (args.second_model,))
            run_second_opinion(conn, args)
        return

    with db.connect(args.provider) as conn:
        conn.execute("select set_config('smetka.actor_id', %s, false)", (SYSTEM_ACTOR,))
        if args.model:
            conn.execute("select set_config('smetka.actor_model', %s, false)", (args.model,))
        where = "s.canonical_name_en is not null" if args.test else "s.canonical_name_en is null and s.canonical_name is not null"
        params: list = []
        if not args.include_out_of_scope:
            oos = list(out_of_scope_main_ids(conn))
            where += " and not (coalesce(s.category_id::text, '') = any(%s) or coalesce(cat.parent_id::text, '') = any(%s))"
            params += [oos, oos]
        if args.chains:
            where += " and c.slug = any(%s)"
            params.append(args.chains.split(","))
        if args.created_since:
            where += " and s.created_at >= %s"
            params.append(args.created_since)
        if args.exclude_ids:
            where += " and not (s.id::text = any(%s))"
            params.append([l.strip() for l in open(args.exclude_ids) if l.strip()])
        rows = [dict(zip(("id", "name", "bcn", "ben", "old_en", "raw", "cat"), r)) for r in conn.execute(f"""
            select s.id::text, s.canonical_name, b.canonical_name, b.canonical_name_en, s.canonical_name_en, s.raw_string,
                   cat.name_en
            from silver_products s join chains c on c.id = s.chain_id left join brands b on b.id = s.brand_id
            left join categories cat on cat.id = s.category_id
            where {where} order by {"s.created_at desc, s.id" if args.order == "newest" else "s.id"}{" desc" if args.order == "desc" else ""}""", params).fetchall()]
        if args.order == "random" and not args.test:
            random.shuffle(rows)
        if args.test:
            random.seed(args.test)
            rows = random.sample(rows, min(args.test, len(rows)))
        elif args.limit:
            rows = rows[: args.limit]
        glossary = build_glossary(conn, {r["id"] for r in rows} if args.test else set())
        global LEXICON
        LEXICON = build_lexicon(conn, {r["id"] for r in rows} if args.test else set())
        print(f"glossary: {len(glossary)} word(s), lexicon: {len(LEXICON[0])} word(s)")
        print(f"{len(rows)} row(s) -> {args.provider}" + (f", second opinion {args.second_provider}" if args.second_provider else ""))
        results = []
        done = 0
        failures = 0
        for start in range(0, len(rows), BATCH):
            batch = rows[start:start + BATCH]
            if args.apply and not args.test:
                still = {i for (i,) in conn.execute("""select id::text from silver_products
                                                       where id::text = any(%s) and canonical_name_en is null""",
                                                    ([r["id"] for r in batch],)).fetchall()}
                batch = [r for r in batch if r["id"] in still]
                if not batch:
                    continue
            try:
                got = run_batch(args, batch, glossary)
                failures = 0
            except llm_match.DailyQuotaExhausted as e:
                # the day's quota is gone: every later batch would fail too
                print(f"  batch {start // BATCH + 1}: daily quota exhausted ({e}); re-run tomorrow to resume")
                break
            except Exception as e:  # noqa: BLE001
                print(f"  batch {start // BATCH + 1} FAILED: {e}")
                failures += 1
                if failures >= MAX_FAILURES:
                    print(f"stopping after {failures} failed batches in a row (quota?); re-run to resume")
                    break
                continue
            print(f"  batch {start // BATCH + 1}: {len(got)}/{len(batch)}")
            for r in batch:
                if r["id"] in got:
                    en, conf, review, second, first = got[r["id"]]
                    # model answers kept so the scoring can be re-run offline
                    results.append({**r, "en": en, "confidence": conf, "review": review,
                                    "second": second["en"] if second else None, "first_raw": first,
                                    "second_raw": second})
            if args.apply and not args.test and got:
                brands = {r["id"]: (r["ben"], r["bcn"]) for r in batch}
                with conn.cursor() as cur:
                    cur.executemany("""update silver_products set canonical_name_en = %s, canonical_name_en_confidence = %s,
                                       canonical_name_en_review = %s where id = %s and canonical_name_en is null""",
                                    [(format_product_name(en, brands[sid][0], english=True, spellings=[brands[sid][1]]), conf, review, sid)
                                     for sid, (en, conf, review, _s, _f) in got.items()])
                conn.commit()
                done += len(got)

        for r in results:
            ref = f"   [ref: {r['old_en']} {fuzz.token_set_ratio(fold(r['en']), fold(r['old_en'])):.0f}]" if args.test else ""
            print(f"  {r['confidence']:.2f} {r['name'][:40]:40} -> {r['en']}{ref}" + (f"\n         review: {r['review']}" if r["review"] else ""))
        buckets = collections.Counter("review" if r["review"] else "ok" for r in results)
        print(f"\n{buckets['ok']} ok, {buckets['review']} to review")
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        out = LOG_DIR / f"translate_silver_names_{'test' if args.test else 'apply' if args.apply else 'plan'}_{stamp}.json"
        out.write_text(json.dumps(results, ensure_ascii=False, indent=1))
        print(f"results: {out}")
        if args.apply and not args.test:
            print(f"wrote {done} English name(s)")


if __name__ == "__main__":
    main()
