"""
Shared extraction + naming helpers for the silver layer.

This file used to be the first structured-catalog pass (brands /
brand_aliases / catalog_products, Vero + KAM only). That pipeline and the
`catalog_products` table are gone; build_silver_products.py replaced it.
What's left is what build_silver_products.py, backfill_silver_brands.py,
silver_offline.py, rebuild_silver_names.py and reapply_brand_rules.py still
import:

- `_EXTRACT_SYSTEM_PROMPT` / `build_extract_prompt()` /
  `parse_extract_response()` — the per-raw-string brand/packaging/variant
  extraction call.
- `name_from_raw()` / `build_canonical_name()` — how a silver row's
  Macedonian `canonical_name` is built from brand + variant + size.
"""

import json
import re

_EXTRACT_SYSTEM_PROMPT = """\
You are extracting structured fields from raw Macedonian grocery/retail
product listing strings (format "id: raw string").

For EACH input line, before deciding "brand", silently ask yourself what
the candidate brand word/phrase actually MEANS in English — this is
private reasoning only, never written to the output. Use it to decide: is
this a real proper noun (a company/product-line name), or is it actually
a common noun/adjective describing the product (a container type, a
quality tier, a nationality/origin word, a generic product-type word)?
Only a real proper noun belongs in "brand".

For EACH input line, determine:
- "brand": the brand/product-line/producer name as printed in the text.
  IMPORTANT: this does NOT need to be a globally famous company —
  extract ANY proper noun that identifies a specific maker/producer/
  product line, even a small or purely domestic/regional one you don't
  personally recognize. A very common shape in this data is "[GENERIC
  PRODUCT TYPE] [PRODUCER NAME] [VARIETAL/STYLE]" — e.g. "ВИНО ТИКВЕШ
  ВРАНЕЦ" (wine, producer "Тиквеш", grape "Вранец"), "ПИВО ХАЈНЕКЕН
  ЛАГЕР" (beer, producer "Хајнекен"), "ВИСКИ ЏЕК ДЕНИЈЕЛС" (whiskey,
  producer "Џек Денијелс") — in every one of these the word right after
  the generic product-type noun (ВИНО/ПИВО/ВИСКИ/ВОДКА/etc.) is the
  brand, and you MUST extract it, not return null just because it isn't
  an internationally famous name. null ONLY when there is truly no
  identifiable producer/brand name at all in the text (loose fresh
  produce, a plain generic description with no proper noun anywhere).

  DO NOT extract a common noun or adjective as "brand" just because it's
  capitalized or stands in the position a brand would usually occupy.
  Real examples this pipeline has gotten WRONG before — gloss each one
  and you'll see why: "БРИШАЧ POMEKS" (БРИШАЧ glosses to "wiper" — a
  product type, not a brand; "Pomeks" is the real brand here) — do NOT
  extract "БРИШАЧ"/"wiper". "AJVAR INDUSTRISKI ЛУТ" (INDUSTRISKI glosses
  to "industrial-grade" — a quality tier, not a brand) — brand is null
  here, there is no producer name in this text. "BIKINI ЖENSKI ..."
  (BIKINI glosses to the garment type itself, not a brand) — brand is
  null. "ЛИТВАНИАН ВОДКА" (ЛИТВАНИАН glosses to "Lithuanian" — a
  nationality/origin word, not a brand) — brand is null unless an actual
  producer name is also present. A container type, quality/size tier,
  nationality, or generic product-type word is NEVER a brand, no matter
  where it sits in the string.

  WHEN BOTH a specific product-line name AND its parent manufacturer
  appear in the same string, extract the SPECIFIC PRODUCT-LINE name as
  "brand", not the parent manufacturer — that's how the product is
  actually marketed/sold, and how this catalog treats it everywhere
  else. Example: "BISKVITI PLAZMA 300GR BAMBI" (a real Bambi-manufactured
  biscuit sold under Bambi's own "Plazma" product line) — brand is
  "Plazma", NOT "Bambi" — "Plazma" is the specific line, "Bambi" is just
  the manufacturer printed alongside it.
- "packaging": the CONTAINER type, if the text names one — "can", "glass"
  (glass bottle), "plastic" (PET bottle), "tetra" (carton), or null if no
  container type is stated. This is packaging material/form ONLY, never
  a flavor or style.
- "variant": whatever distinguishes this specific product from other
  products of the same brand+packaging — flavor, type, style, grape
  variety (e.g. "Смут", "Zero", "Ванила", "Интегрално", "Вранец"/a grape
  variety for wine) — roughly what's left after removing the brand name,
  size/quantity, AND packaging. Packaging words ("Лименка"/can,
  "Шише"/glass bottle) belong in "packaging", NEVER in "variant" — do not
  repeat them here. null if nothing distinguishes it.

CRITICAL: evaluate every single line completely independently, as if it
were the only line you were given — do NOT skip or null out a field just
because the same brand appeared on an earlier line in this same batch.
If 20 lines all start with "СКОПСКО", every one of those 20 lines gets
"brand": "Скопско" individually — repetition across lines is NOT a
reason to omit it on later ones.

CRITICAL — spelling: "brand", "packaging", and "variant" must ALL copy the
source text's spelling EXACTLY, letter for letter, in every field, not
just brand. Do not "correct", normalize, or substitute even a single
character for a visually-similar one, anywhere in any of the three
fields. Real mistakes this pipeline has made before, on BOTH brand and
variant: source "PLAZMA" was wrongly output as "Plasma" (l/z swapped)
when it should have stayed "PLAZMA" exactly; source "СЈАЈ" (shine/gloss)
was wrongly output as "СЈАЊ" (Ј silently swapped for the similar-looking
Њ) inside a "variant" value — that kind of single-letter substitution
must never happen. If you are not 100% certain of a character, re-read
the source substring rather than guessing a similar-looking one.

Never translate "brand"/"variant"/"packaging" themselves — those stay in
the original script/language as printed. Never wrap values in extra
quote characters. A missing/uncertain brand is null, not a guess.

Respond ONLY with JSON:
{"items": [{"id": "...", "brand": "..." or null, "packaging": "..." or null, "variant": "..." or null}, ...]}
Every input id must appear exactly once in the output.
"""
# Revised 2026-09-22 (negative examples + the Plazma/Bambi
# product-line-vs-parent-manufacturer tie-breaker + an explicit
# no-spelling-correction rule covering all three fields) after a
# spot-check of the ramstore+spar silver_products backlog found generic
# descriptive words (wiper, industrial-grade, bikini, "Lithuanian")
# getting extracted as "brand" instead of null, plus a separate
# letter-substitution bug (СЈАЈ -> СЈАЊ) in "variant". A/B-tested against
# the real failing raw strings on OpenRouter before rolling out — see
# services/ingest/CLAUDE.md's source_provider section for the full
# before/after results. **A materialized "gloss" JSON field was tried
# first and reverted the same day** — asking the model to also output an
# English gloss per item (not just reason about it privately) pushed real
# 20-item production chunks past the shared 8192-token completion-token
# floor (`_estimate_max_tokens`'s own docstring already documents this
# floor's history — see build_silver_products.py's CHUNK_SIZE comment),
# causing `finish_reason=length` truncation and an unparseable/None
# response on a LIVE run within ~10 minutes of rollout, confirmed via a
# direct reproduction (a 10-item test batch alone hit the same
# completion_tokens=8192 wall). The reasoning instruction stays (ask
# "what does this mean" before deciding), but the answer is never written
# to the output — same accuracy benefit, no added completion-token cost.
# Don't re-add a materialized per-item reasoning field to this prompt
# without re-verifying against the real CHUNK_SIZE=20 production batch
# size first, not just a small ad hoc test.

def build_extract_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f"{aid}: {raw}" for aid, raw in batch)


def _sanitize(text: str | None) -> str | None:
    """Real live bug found 2026-09-03: extraction responses sometimes
    wrap a value in stray quote characters ("'СКОПСКО'") despite the
    prompt asking for plain strings — strip them defensively rather than
    storing the quotes as part of the brand/variant text."""
    if text is None:
        return None
    text = text.strip().strip("'\"").strip()
    return text or None


def parse_extract_response(text: str) -> list[tuple[str, str | None, str | None, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        # raw strings carry stray backslashes ("SUN\ER" = a garbled Ѓ) that the
        # model echoes unescaped — "Invalid \escape" failed a whole chunk
        # every retry (2026-09-27). Escape any backslash JSON doesn't allow.
        payload = json.loads(re.sub(r'\\(?!["\\/bfnrtu])', r"\\\\", text))
    results = []
    for entry in payload["items"]:
        results.append(
            (
                entry["id"],
                _sanitize(entry.get("brand")),
                _sanitize(entry.get("packaging")),
                _sanitize(entry.get("variant")),
            )
        )
    return results


# canonical_name stays Macedonian (never translated) — packaging is
# stored as an English token for stable matching/attributes, but rendered back into
# Macedonian here for display.
_PACKAGING_LABEL_MK = {
    "can": "Лименка",
    "glass": "Шише",
    "plastic": "Пластично шише",
    "tetra": "Тетрапак",
}
# The model guesses packaging (wine is "glass" because wine is bottled) and
# means the material: "glass" covered jars, drinking glasses and vases,
# "plastic" vacuum packs and fridge boxes (2026-11-05: 3,199 of 3,923
# "Шише" names had no bottle in the listing). So a label goes in only when
# the listing says it, a glass bottle or PET only on a liquid, and a glass
# food jar is a "Тегла"
_STATED = {
    "can": re.compile(r"(?<!\w)(?:ЛИМЕНК\w*|LIMENK\w*|ЛИМ|LIM|КАН|CAN)(?!\w)", re.I),  # "ЛИМ." = лименка
    "tetra": re.compile(r"(?<!\w)(?:ТЕТРА\w*|TETRA\w*)(?!\w)", re.I),
    "plastic": re.compile(r"(?<!\w)(?:ПЕТ|PET|ПЛАСТИЧН\w*|ПЛАСТИКА|PLASTI\w*)(?!\w)", re.I),
    "glass": re.compile(r"(?<!\w)(?:СТАКЛ\w*|СТАК|STAKL\w*|STAK|GLASS)(?!\w)", re.I),
}
_JAR_RE = re.compile(r"(?<!\w)(?:ТЕГЛ\w*|TEGL\w*|СТАКЛЕНК\w*|STAKLENK\w*)(?!\w)", re.I)
# the product is itself a container or tableware: "СТАКЛЕНА ЧАША", "КУТИЈА ФРИГО",
# "ИЗОТЕРМИЧКО ШИШЕ ПВЦ" (the listing's own "шише" stays in the name)
_CONTAINER_ITEM_RE = re.compile(
    r"(?<!\w)(?:ЧАШ|САД(?!\w)|ВАЗН|БОКАЛ|ЗДЕЛ|КУТИЈ|ЧИНИЈ|ТАЊИР|ПОСУД|ТЕРМОС|ФЛАШ|ШИШ|ДОЗ[АИ]|ПВЦ|PVC"
    r"|ČAŠ|ЧAШ|CAS[AI]|VAZN|BOKAL|POSUD|KUTIJ|SIS[EI]|ŠIŠ)", re.I)


def packaging_label(packaging: str | None, raw_string: str | None, size_unit: str | None) -> str | None:
    """The packaging word a name gets, or None."""
    raw = raw_string or ""
    if packaging not in _STATED or _CONTAINER_ITEM_RE.search(raw):
        return None
    if packaging == "glass" and (_JAR_RE.search(raw) or (size_unit == "g" and _STATED["glass"].search(raw))):
        return "Тегла"
    if not _STATED[packaging].search(raw) or (packaging in ("glass", "plastic") and size_unit != "ml"):
        return None
    return _PACKAGING_LABEL_MK[packaging]


# --- name from raw text -------------------------------------------------------
# When the model returns no variant, the name used to collapse to
# "(unbranded)" + size (5,284 silver rows by 2026-09-29, e.g. "СОЛЕТА СВИНСКА
# КОБАСИЦА СРПСКА ТЕНКА 270Г" -> "(unbranded) 270g"). name_from_raw() builds
# the descriptive part from the chain's own text instead: size/pack/code
# tokens removed (size is appended separately from the parsed columns),
# brand words removed (the brand is prefixed separately), Spar's legacy
# Latin keyboard encoding turned back into Cyrillic, sentence case.
_SIZE_TOKEN = re.compile(
    r"^(\d+([.,]\d+)?([xх*]\d+([.,]\d+)?)?(кг|kg|гр|gr|г|g|мл|ml|л|l|cl|цл|пар|par|ком|kom|см|cm|мм|mm|м|m)\.?"
    r"|\d+([.,]\d+)?[xх*/]\d+([.,]\d+)?(кг|kg|гр|gr|г|g|мл|ml|л|l|пар|par)?\.?|\d{4,}(/\d+)?)$",
    re.IGNORECASE,
)
# Spar (and some Ramstore) rows: Macedonian typed on a Latin layout, with
# Ш/Ч/Ж already Cyrillic and W=њ, Q=љ, X=џ, ]=ќ, [=ѓ, Y=ѕ.
_LAT2CYR = dict(zip("abvgdezijklmnoprstufhcwqx][y", "абвгдезијклмнопрстуфхцњљџќѓѕ"))
# Chains whose listings are ordinary Latin text (international product names),
# not Spar's keyboard Latin: names keep those words as written.
LATIN_TEXT_CHAINS = frozenset({"zegin", "eurofarm", "viola"})
_KEEP_LATIN = {"usb", "led", "spf", "xl", "xxl", "l", "m", "s", "tv", "dvd", "pvc", "ph", "uv", "bio", "eko"}


def _to_cyrillic(token: str) -> str:
    low = token.lower()
    if low in _KEEP_LATIN or not re.fullmatch(r"[a-zшчж\]\[]+", low) or not re.search(r"[a-z]", low):
        return token
    return "".join(_LAT2CYR.get(ch, ch) for ch in low)


# Shelf notes that aren't part of the product: a promo word ("Акција БУКОВКА"),
# a leading star, Ramstore's "(Р)" for loose goods, Zito's near-expiry "-50%".
_PROMO_NOISE = re.compile(r"^\s*\*+|(?<![^\W\d_])(?:акција|akcija)(?![^\W\d_])|\(\s*[РP]\s*\)|\(?\s*(?<![^\W\d_])краток\s+рок(?![^\W\d_])\s*\)?|\s*-\s*\d{2}\s*%\s*$", re.I)
# Zegin marks short-dated stock: "ROK 12.2026 HOLLE ...", "ROK HIP...."
_ZEGIN_EXPIRY = re.compile(r"^\s*ROK\s+(?:\d{2}\.\d{4}\s+)?", re.I)


def name_from_raw(raw: str, drop_words: list[str] | None = None, keep_latin: bool = False) -> str | None:
    """keep_latin: the text is ordinary Latin (Zegin's international product
    names), not Spar's Macedonian-on-a-Latin-keyboard, so it isn't mapped to
    Cyrillic (W=њ turned WELEDA into "Њеледа"). Those names get a Macedonian
    rewrite later."""
    from categorize import _script_normalize
    drop = {_script_normalize(w) for w in (drop_words or []) for w in w.split() if w}
    kept = []
    raw = _PROMO_NOISE.sub(" ", raw)
    if keep_latin:
        raw = _ZEGIN_EXPIRY.sub("", raw)
    # "КОСА200МЛ": a word glued to its size loses the word with the size
    raw = re.sub(r"(?<=[^\W\d_]{3})(?=\d)", " ", raw)
    # a decimal comma stays ("0,5Л" is one size, not "0" and "5Л")
    toks = [t.strip(".;:()") for t in re.sub(r",(?!\d)|(?<!\d),", " ", raw).split()]
    skip_next = False
    for i, bare in enumerate(toks):
        if skip_next:
            skip_next = False
            continue
        if not bare or _SIZE_TOKEN.match(bare) or re.fullmatch(r"\d+/\d+", bare) or bare.lower() in ("x", "х", "*"):
            continue
        # "400 Г", "1.5 Л": number and unit written apart
        # (the next token a bare unit: in "КАФЕНА 11 35Г" the 11 is a shade)
        if (re.fullmatch(r"\d+([.,]\d+)?", bare) and i + 1 < len(toks) and not re.search(r"\d", toks[i + 1])
                and _SIZE_TOKEN.match("1" + toks[i + 1])):
            skip_next = True
            continue
        # supplier/article codes (DU-307, CC7000340, АЏ806190) — letters+digits,
        # but not dimensions like 16*22ЦМ
        if re.search(r"\d", bare) and re.search(r"[^\W\d_]", bare) and not re.search(r"[*xх]", bare):
            continue
        if _script_normalize(bare) in drop:
            continue
        kept.append(bare if keep_latin else _to_cyrillic(bare))
    if not kept:
        # everything looked like a code ("ФАУ-2") — better than nothing
        kept = [raw.strip()]
    text = " ".join(kept).lower()
    return text[0].upper() + text[1:]


# --- display form ------------------------------------------------------------
# User rule (2026-10-12), Macedonian and English names alike: the brand first,
# in capitals, then every word capitalized ("ДАВ Оригинал 150мл", "НИВЕА Гел
# За Туширање Актив Клин Мен 250мл"). Tokens with a digit (sizes, counts,
# percentages, codes) keep their spelling, with size units lowercased; a pack
# count moves next to the size ("4x200g").
_UPPER_WORDS = ({w.upper() for w in _KEEP_LATIN if len(w) > 1} - {"BIO", "EKO"}) | {"ЛЕД", "УХТ", "СПФ", "ДВД", "УСБ", "ТВ"}
_PACK = re.compile(r"^\d+[xх]$", re.IGNORECASE)
_COUNT_UNITS = {"pcs", "pc", "ком", "kom", "цм", "лст"}
# unit and number abbreviations: lowercase wherever they stand ("КГ", "БР. 6")
_ABBREV_LOWER = {"кг", "kg", "гр", "gr", "мл", "ml", "цм", "см", "cm", "мм", "mm", "лст", "ком", "бр", "вел", "пак", "pcs"}
# short English words a model writes in capitals that aren't acronyms
_EN_SMALL = {"OF", "AND", "THE", "FOR", "IN", "ON", "TO", "AT", "BY", "OR", "A", "AN", "WITH", "NO", "FIT", "BIG", "RED",
             "NEW", "MIX", "HOT", "DRY", "OIL", "TEA", "BOX", "SET", "CAN", "LID", "ONE", "TWO", "CAT", "DOG",
             "ICE", "RAW", "WET", "MEN", "KID", "BAG", "CUP", "JAR", "PAN", "POT", "TOY", "FUN", "SUN", "MAX"}
_DASH = re.compile(r"([-‑–&/,+])")


def _cap(token: str, keep_acronyms: bool, after_number: bool = False, english: bool = False) -> str:
    bare = token.strip(".,;:()\"'«»„“")
    if re.search(r"\d", token):
        return token.lower() if _SIZE_TOKEN.match(bare) else token
    if after_number and (_SIZE_TOKEN.match("1" + bare) or bare.lower() in _COUNT_UNITS):
        return token.lower()  # "150 мл", "2 pcs"
    if bare.lower() in _ABBREV_LOWER:
        return token.lower()
    up = bare.upper()
    if not english and re.fullmatch(r"[A-Z]{2,3}", bare):
        return token  # Latin codes in a Macedonian name: AD, ICC, AAA
    # ВЦ, ПВЦ: a short Cyrillic word with no vowel is an abbreviation; р
    # doesn't count, since it is the vowel in брз, црн, прв
    # English acronyms are short (UHT, ICC, XO); a long all-caps word is just
    # shouting (EXTRA, ORIGINAL), whatever the rest of the name looks like
    if up in _UPPER_WORDS or (keep_acronyms and 1 < len(bare) <= 3 and bare.isupper() and up not in _EN_SMALL) \
            or (2 <= len(bare) <= 4 and re.fullmatch(r"[бвгдѓжзѕјклљмнњпстќфхцчџш]+", bare.lower())):
        return token.upper()

    def cap_part(part: str) -> str:
        if keep_acronyms and part.isupper() and (len(part) <= 3 and part not in _EN_SMALL
                                                 or re.fullmatch(r"[B-DF-HJ-NP-TV-XZ]{4,5}", part)):
            return part  # USB-C, S-XXL, A+C+E; GSBH, PVTC
        m = re.search(r"[^\W\d_]", part)
        return part if not m else part[:m.start()] + part[m.start()].upper() + part[m.start() + 1:].lower()
    return "".join(cap_part(p) for p in _DASH.split(token))


def _size_of(token: str):
    from normalize import parse_size
    bare = token.strip(".,;:()")
    if not re.search(r"\d", bare) or not (_SIZE_TOKEN.match(bare) or re.fullmatch(r"\d+/\d+", bare)):
        return None
    return parse_size(bare)


def _dedupe_sizes(toks: list[str]) -> list[str]:
    """"450г 450г", "800г Вакум 800г", "1кг 1000г", "12/1 12ком": a size the
    name prints twice (the raw text's and the parsed one) is kept once, at
    its last place."""
    keys = [(p.value, p.unit, p.package_count) if (p := _size_of(t)) else None for t in toks]
    return [t for i, (t, k) in enumerate(zip(toks, keys)) if k is None or k not in keys[i + 1:]]


def format_product_name(name: str | None, brand: str | None, english: bool = False,
                        spellings: list[str] | None = None) -> str | None:
    """Puts a product name in display form (see above). The brand's words, and
    those of its other spellings (the other-language name, aliases), are
    removed wherever they appear (the whole brand as a run first, else word
    by word; script-, accent- and one-typo-insensitive), and the brand goes
    first in capitals. english=True keeps the model's acronyms (UHT, LED);
    Macedonian listings are all caps, so there only known ones survive."""
    if not name or name == "(unbranded)":
        return name
    import unicodedata
    from categorize import _script_normalize
    from rapidfuzz.distance import OSA

    def norm(w: str) -> str:  # "Ülker" = "Ulker"
        return _script_normalize("".join(c for c in unicodedata.normalize("NFKD", w) if not unicodedata.combining(c)))

    def same(a: str, b: str) -> bool:  # "Садиа" = "Садија", but "Clean" isn't "Clear"
        return a == b or (min(len(a), len(b)) >= 5 and abs(len(a) - len(b)) == 1 and OSA.distance(a, b) == 1)
    # a dash left at a word's edge by an older name ("-Чоколадо", "500мл-"); "-20С" keeps it
    toks = [re.sub(r"(?<=[^\W_])[-‑–]+$", "", re.sub(r"^[-‑–]+(?=[^\W\d_])", "", t)) for t in name.split()]
    toks = [t for t in toks if t]
    pack = toks.pop(0) if len(toks) > 1 and _PACK.match(toks[0]) else None
    toks = _dedupe_sizes(toks)
    if pack:  # "2x … 2х700мл Шише 700мл": one size, with the count by it
        packed = [t for t in toks if (ps := _size_of(t)) and ps.package_count == int(pack[:-1])]
        rest = [t for t in toks if t not in packed]
        if packed and any(_size_of(t) for t in rest):
            toks = rest
        elif packed:
            pack = None
        n = pack[:-1] if pack else None  # "4x … 4/1", "10x … 1/10": the count again
        toks = [t for t in toks if not n or t.strip(".,") not in (f"{n}/1", f"1/{n}")]
    is_english = english
    if brand:
        brand = re.sub(r"\s*\([^)]*\)$", "", brand).strip()
        from rapidfuzz import fuzz
        spellings = [re.sub(r"\s*\([^)]*\)$", "", sp) for sp in (spellings or []) if sp]
        # an alias that isn't a spelling of the brand ("ДУКАТЕЛА" under Дукат,
        # "РИО КАФЕ КУБАНИТА") would delete product words
        forms = [brand] + [sp for sp in spellings
                           if max(fuzz.ratio(norm(sp), norm(b)) for b in [brand, *spellings[:1]]) >= 80 or sp == spellings[0]]
        keys = [norm(t) for t in toks]
        removed = False
        for form in forms:  # the whole brand, in any spelling, as a run (every copy)
            bw = [norm(w) for w in form.split() if norm(w)]
            run = next((i for i in range(len(keys) - len(bw) + 1)
                        if all(same(k, b) for k, b in zip(keys[i:i + len(bw)], bw))), None) if bw else None
            width = len(bw)
            if run is None and bw:  # "7Days" = "7 Days", "Ер Вик" = "Ервик"
                joined = "".join(bw)
                run, width = next(((i, n) for n in (1, 2, 3) for i in range(len(keys) - n + 1)
                                   if n != len(bw) and same("".join(keys[i:i + n]), joined)), (None, 0))
            while run is not None:
                toks, keys = toks[:run] + toks[run + width:], keys[:run] + keys[run + width:]
                removed = True
                # a one-word brand is often a common noun ("Olive" … "Olive Oil"): only its first copy goes
                run = next((i for i in range(len(keys) - width + 1)
                            if all(same(k, b) for k, b in zip(keys[i:i + width], bw))), None) if width == len(bw) > 1 else None
            if removed:
                break
        if not removed:  # word by word: the brand and its other-language name only, never aliases
            words = {norm(w) for f in forms[:1] + spellings[:1] for w in f.split()} - {""}
            kept = [(t, k) for t, k in zip(toks, keys) if not any(same(k, w) for w in words)]
            toks = [t for t, _ in kept]
        # the brand stuck to a word with a hyphen: "JELLY-Есенс"
        whole = {norm(f) for f in forms[:1] + spellings[:1]} - {""}
        for i, t in enumerate(toks):
            parts = re.split(r"[-‑–]", t)
            rest = [p for p in parts if not any(same(norm(p), w) for w in whole)]
            if len(parts) > 1 and rest and len(rest) < len(parts):
                toks[i] = "-".join(rest)
    words = []
    for i, t in enumerate(toks):
        if t.lower() in ("x", "х") and words and words[-1][-1:].isdigit() and i + 1 < len(toks) and toks[i + 1][:1].isdigit():
            words.append(t.lower())  # "2 x 700 ml"; "Винстон Х Стил" keeps its X
            continue
        words.append(_cap(t, english, after_number=bool(words) and words[-1][-1:].isdigit(), english=is_english))
    if pack:
        pack = pack[:-1].lower() + "x"
        if words and _SIZE_TOKEN.match(words[-1].strip(".,;:()")) and not words[-1][:1].isalpha():
            words[-1] = pack + words[-1]
        else:
            words.append(pack)
    return " ".join(([brand.upper()] if brand else []) + words) or name


_CYRILLIC_UNIT = {"count": "ком", "g": "г", "ml": "мл", "kg": "кг", "l": "л"}


def build_canonical_name(
    brand_name: str | None,
    variant: str | None,
    packaging: str | None,
    size_value,
    size_unit: str | None,
    package_size: int = 1,
    raw_string: str | None = None,
    brand_words: list[str] | None = None,
    keep_latin: bool = False,
) -> str:
    if brand_name:
        # "Гранде (тестенини)": the parenthetical only disambiguates brands
        brand_name = re.sub(r"\s*\([^)]*\)$", "", brand_name)
    # Only a resolved brand is dropped from the text: an extracted brand_raw
    # with no brand behind it is usually a product word ("ЌЕБЕ МИКРОСОФТ",
    # a microfibre blanket), and for a branded row it is often a product
    # LINE ("ЕВРОКРЕМ" under Swisslion) that belongs in the name.
    drop = [brand_name] if brand_name else []
    # The chain's own spelling of a resolved brand goes too ("ГО ОН" for Гоу
    # Он, "КАНДИ" for Кенди), but only when it is a spelling of the brand: a
    # product line or an extra word in brand_raw (ДУКАТЕЛА under Дукат, "АКВА
    # ДЕЈОН ПЛУС") stays in the name.
    spellings = []
    if brand_name:
        from categorize import _script_normalize
        from rapidfuzz import fuzz

        def bare(s: str) -> str:
            return re.sub(r"[\W_]", "", _script_normalize(s))
        spellings = [w for w in (brand_words or []) if bare(w or "")
                     and abs(len(bare(w)) - len(bare(brand_name))) <= 2
                     and fuzz.ratio(bare(w), bare(brand_name)) >= 80]
        drop += spellings
    # The descriptive part comes from the chain's own text when there is one:
    # the model's variant leaves out the product type ("ЛЕБ БЕЛ СЕЧЕН ЖИТО
    # ЛУКС" became "Бел Сечен", 2026-10-12: about 1 in 4 new KAM names), so
    # it's only the fallback.
    if raw_string:
        variant = name_from_raw(raw_string, drop, keep_latin) or variant
    if brand_name and variant:
        # "Рио Кафе" + "Кафе Екстра" -> "Рио Кафе Екстра"; "ПКБ" + "PILEШКА
        # VAKUM PKB" -> "ПКБ PILEШКА VAKUM" — brand words dropped anywhere in
        # the variant, script-insensitively (PKB = ПКБ)
        from categorize import _script_normalize
        bwords = {_script_normalize(w) for w in brand_name.split()} - {""}
        words = [w for w in variant.split() if _script_normalize(w) not in bwords]
        variant = " ".join(words) or (name_from_raw(raw_string, drop, keep_latin) if raw_string else None)
    label = packaging_label(packaging, raw_string, size_unit)
    if label and variant:
        # the label replaces the listing's word: "Битер Пет Пластично Шише" -> "Битер Пластично Шише"
        variant = re.sub(r"\s{2,}", " ", _STATED[packaging].sub("", variant)).strip() or None
    parts = [p for p in (brand_name, variant) if p]
    from categorize import _script_normalize as _norm
    if label and _norm(label) not in {_norm(w) for p in parts for w in p.split()}:
        parts.append(label)  # not "Сад Стаклен ... Стаклен"
    name = " ".join(parts) if parts else "(unbranded)"
    if size_value is not None and size_unit:
        # :g, not the raw value — a Decimal from Postgres prints as "41.500"
        value = int(size_value) if float(size_value).is_integer() else f"{float(size_value):g}"
        # unit codes, not words: "Чаша 4count" -> "Чаша 4ком"; and the
        # Macedonian name's units are Cyrillic ("250g" -> "250г", 2026-11-07:
        # every new row came out Latin and needed silver_names_backfill step 4)
        name = f"{name} {value}{_CYRILLIC_UNIT.get(size_unit, size_unit)}"
    # real live gap found 2026-09-03: without this, a single can and a
    # 4-pack of the same can rendered as the IDENTICAL name despite being
    # correctly separate rows (package_size is already part of the match
    # tuple) — confusing for anyone actually reading the name.
    if package_size > 1:
        name = f"{package_size}x {name}"
    return format_product_name(name, brand_name, spellings=[brand_name, *spellings] if brand_name else None)
