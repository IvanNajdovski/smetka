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
_KEEP_LATIN = {"usb", "led", "spf", "xl", "xxl", "l", "m", "s", "tv", "dvd", "pvc", "ph", "uv", "bio", "eko"}


def _to_cyrillic(token: str) -> str:
    low = token.lower()
    if low in _KEEP_LATIN or not re.fullmatch(r"[a-zшчж\]\[]+", low) or not re.search(r"[a-z]", low):
        return token
    return "".join(_LAT2CYR.get(ch, ch) for ch in low)


def name_from_raw(raw: str, drop_words: list[str] | None = None) -> str | None:
    from categorize import _script_normalize
    drop = {_script_normalize(w) for w in (drop_words or []) for w in w.split() if w}
    kept = []
    toks = [t.strip(".;:()") for t in raw.replace(",", " ").split()]
    skip_next = False
    for i, bare in enumerate(toks):
        if skip_next:
            skip_next = False
            continue
        if not bare or _SIZE_TOKEN.match(bare) or re.fullmatch(r"\d+/\d+", bare) or bare.lower() in ("x", "х", "*"):
            continue
        # "400 Г", "1.5 Л": number and unit written apart
        if re.fullmatch(r"\d+([.,]\d+)?", bare) and i + 1 < len(toks) and _SIZE_TOKEN.match("1" + toks[i + 1]):
            skip_next = True
            continue
        # supplier/article codes (DU-307, CC7000340, АЏ806190) — letters+digits,
        # but not dimensions like 16*22ЦМ
        if re.search(r"\d", bare) and re.search(r"[^\W\d_]", bare) and not re.search(r"[*xх]", bare):
            continue
        if _script_normalize(bare) in drop:
            continue
        kept.append(_to_cyrillic(bare))
    if not kept:
        # everything looked like a code ("ФАУ-2") — better than nothing
        kept = [raw.strip()]
    text = " ".join(kept).lower()
    return text[0].upper() + text[1:]


def build_canonical_name(
    brand_name: str | None,
    variant: str | None,
    packaging: str | None,
    size_value,
    size_unit: str | None,
    package_size: int = 1,
    raw_string: str | None = None,
    brand_words: list[str] | None = None,
) -> str:
    if brand_name:
        # "Гранде (тестенини)": the parenthetical only disambiguates brands
        brand_name = re.sub(r"\s*\([^)]*\)$", "", brand_name)
    # brand_words (the extracted brand_raw) only matter when there is no
    # resolved brand: for a branded row brand_raw is often a product LINE
    # ("ЕВРОКРЕМ" under Swisslion, "PRALINE" under Evropa) that belongs in
    # the name
    drop = [brand_name] if brand_name else list(brand_words or [])
    if not variant and raw_string:
        variant = name_from_raw(raw_string, drop)
    if brand_name and variant:
        # "Рио Кафе" + "Кафе Екстра" -> "Рио Кафе Екстра"; "ПКБ" + "PILEШКА
        # VAKUM PKB" -> "ПКБ PILEШКА VAKUM" — brand words dropped anywhere in
        # the variant, script-insensitively (PKB = ПКБ)
        from categorize import _script_normalize
        bwords = {_script_normalize(w) for w in brand_name.split()} - {""}
        words = [w for w in variant.split() if _script_normalize(w) not in bwords]
        variant = " ".join(words) or (name_from_raw(raw_string, drop) if raw_string else None)
    parts = [p for p in (brand_name, variant) if p]
    packaging_label = _PACKAGING_LABEL_MK.get(packaging, packaging) if packaging else None
    if packaging_label:
        parts.append(packaging_label)
    name = " ".join(parts) if parts else "(unbranded)"
    if size_value is not None and size_unit:
        # :g, not the raw value — a Decimal from Postgres prints as "41.500"
        value = int(size_value) if float(size_value).is_integer() else f"{float(size_value):g}"
        name = f"{name} {value}{size_unit}"
    # real live gap found 2026-09-03: without this, a single can and a
    # 4-pack of the same can rendered as the IDENTICAL name despite being
    # correctly separate rows (package_size is already part of the match
    # tuple) — confusing for anyone actually reading the name.
    if package_size > 1:
        name = f"{package_size}x {name}"
    return name
