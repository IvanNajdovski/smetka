#!/usr/bin/env python3
"""
First real population pass for the new structured catalog (brands /
brand_aliases / catalog_products, see services/api's schema.ts) — scoped
to Vero + KAM only, per the approved plan (not a full-corpus commitment).

Inverts llm_match.py's own order on purpose: that pipeline clusters raw
strings into a product FIRST (a multi-item LLM judgment call) and only
backfills brand/size onto whatever got created — this script extracts
brand+variant per raw string FIRST (a per-item extraction call, no
clustering judgment involved), then lets the structured tuple
(categoryId, brandId, variant, sizeValue, sizeUnit, packageSize) do the
cross-chain matching mechanically. That's the actual point of this pass:
a Vero item and a KAM item for the same real product should land on the
same catalog_products row because their structured tuples match, not
because an LLM was asked to compare the two raw strings directly.

Reuses rather than duplicates: normalize.py's parse_size() (size/unit/
packageCount — already proven, not re-extracted), llm_match.py's provider
plumbing (_PROVIDERS) and _chunks, categorize.py's classify-by-existing-
taxonomy helpers (build_classify_prompt/parse_classify_response/
load_subcategories) for the subset of raw strings with no category
inherited from the old pipeline already.

Skips aliases already backfilled by a prior run (target_aliases()) — real
need found live 2026-09-04 when a mid-run crash meant a naive re-run
would have redone the entire multi-hour extraction pass from scratch,
including everything already successfully processed. Matching is still
idempotent regardless (structured tuple / brand_aliases lookup, never
duplicates), this just also avoids paying for the same LLM calls twice.

Run:
    uv run build_catalog.py --chains vero,kam --dry-run
    uv run build_catalog.py --chains vero,kam --like "скопско"   # small verify slice
    uv run build_catalog.py --chains vero,kam                    # full run
"""

import argparse
import hashlib
import json
import re

import db
import normalize
from psycopg.types.json import Jsonb
from categorize import (
    _CLASSIFY_SYSTEM_PROMPT,
    build_classify_prompt,
    load_subcategories,
    parse_classify_response,
)
from llm_match import _PROVIDERS, _chunks

EXTRACT_CHUNK = 100
BRAND_CHUNK = 150
CLASSIFY_CHUNK = 100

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

_BRAND_SYSTEM_PROMPT = """\
You are matching raw brand-name strings (as they appear on real product
listings) to canonical brand entities.

You'll get a list of EXISTING BRANDS (id + canonical name) and a list of
NEW raw brand strings that need to be assigned. For each new string,
either:
- match it to an EXISTING brand if it's clearly the same real brand
  (different spelling/casing/script/Latin-vs-Cyrillic transliteration of
  the same name), or
- propose it as a NEW brand if it's genuinely not one of the existing
  ones.

Respond ONLY with JSON:
{"assignments": [
  {"raw_text": "...", "existing_brand_id": "..." or null,
   "canonical_name": "..." (the brand's real, properly-cased canonical
   name — required whether matched or new, so a new brand can be created
   with a clean name even when existing_brand_id is set to confirm which
   existing brand it refers to)}
]}
Every input raw_text must appear exactly once in the output.
"""


def already_done_pairs(conn, chains: list[str]) -> set[tuple[str, str]]:
    """{(chain_id, raw_string), ...} already backfilled by a prior run.
    Real perf bug found live 2026-09-04: a first cut did this as a
    correlated NOT EXISTS subquery per alias directly in target_aliases()
    — price_observations has no plain equality index on raw_string (only
    the ILIKE-oriented trigram GIN index, confirmed via EXPLAIN ANALYZE
    to cost ~54ms PER lookup via a bitmap scan), so that would have taken
    upwards of 35 minutes just to compute the target list on every
    re-run. This bulk query instead uses the small, already-indexed
    catalog_product_id IS NOT NULL slice (price_observations_catalog_
    product_id_idx) once, and the caller does an O(1) in-memory set
    lookup per alias instead of a per-row DB round trip."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select distinct s.chain_id, po.raw_string
            from price_observations po
            join stores s on s.id = po.store_id
            where s.chain_id in (select id from chains where slug = any(%s))
              and po.catalog_product_id is not null
            """,
            (chains,),
        )
        return {(str(cid), raw) for cid, raw in cur.fetchall()}


def _in_shard(chain_id: str, raw: str, shard_index: int, shard_count: int) -> bool:
    """Stable hash-based partition, not row-order-based — lets two (or
    more) concurrent instances split one target pool with zero overlap,
    regardless of chain size imbalance (Vero: 37,029 aliases vs KAM:
    3,654 — a plain per-chain split wouldn't balance load evenly)."""
    digest = hashlib.md5(f"{chain_id}:{raw}".encode()).hexdigest()
    return int(digest, 16) % shard_count == shard_index


def target_aliases(
    conn,
    chains: list[str],
    like: str | None = None,
    shard_index: int | None = None,
    shard_count: int | None = None,
) -> list[tuple]:
    """[(alias_id, chain_id, chain_slug, raw_string, category_id), ...] —
    one row per distinct (chain, raw_string), the same identity unit
    product_aliases already uses. Skips aliases already backfilled by a
    prior run (real need found live 2026-09-04: a mid-run crash meant a
    naive re-run would redo the entire ~407-request extraction pass from
    scratch, including everything already successfully processed) — see
    already_done_pairs()."""
    done = already_done_pairs(conn, chains)
    sql = """
        select pa.id, pa.chain_id, c.slug, pa.raw_string, p.category_id
        from product_aliases pa
        join chains c on c.id = pa.chain_id
        left join products p on p.id = pa.product_id
        where c.slug = any(%s)
    """
    params: list = [chains]
    if like:
        sql += " and pa.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by pa.raw_string"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [
            (str(aid), str(cid), slug, raw, str(catid) if catid else None)
            for aid, cid, slug, raw, catid in cur.fetchall()
            if (str(cid), raw) not in done
            and (shard_count is None or _in_shard(str(cid), raw, shard_index, shard_count))
        ]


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


def known_brand_id(conn, raw_text: str) -> str | None:
    with conn.cursor() as cur:
        cur.execute("select brand_id from brand_aliases where raw_text = %s", (raw_text,))
        row = cur.fetchone()
        return str(row[0]) if row else None


def existing_brands(conn) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute("select id, canonical_name from brands order by canonical_name")
        return [(str(bid), name) for bid, name in cur.fetchall()]


def build_brand_prompt(batch: list[str], existing: list[tuple[str, str]]) -> str:
    lines = ["EXISTING BRANDS:"]
    for bid, name in existing:
        lines.append(f'- id="{bid}" name={name!r}')
    lines.append("")
    lines.append("NEW RAW BRAND STRINGS:")
    for raw in batch:
        lines.append(f"{raw!r}")
    return "\n".join(lines)


def parse_brand_response(text: str) -> list[tuple[str, str | None, str]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    results = []
    for entry in payload["assignments"]:
        results.append(
            (_sanitize(entry["raw_text"]), entry.get("existing_brand_id"), _sanitize(entry["canonical_name"]))
        )
    return results


def resolve_brand_id(conn, canonical_name: str) -> str:
    """Get-or-create by canonical_name, and always write a brand_aliases
    row for canonical_name itself too (not just the original raw text) —
    so a future exact match on the clean name also hits the fast lookup
    path."""
    with conn.cursor() as cur:
        cur.execute("select id from brands where canonical_name = %s", (canonical_name,))
        row = cur.fetchone()
        if row:
            return str(row[0])
        cur.execute(
            "insert into brands (canonical_name) values (%s) returning id",
            (canonical_name,),
        )
        return str(cur.fetchone()[0])


def write_brand_alias(conn, brand_id: str, raw_text: str, source_chain: str | None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into brand_aliases (brand_id, raw_text, source_chain)
            values (%s, %s, %s)
            on conflict (raw_text) do nothing
            """,
            (brand_id, raw_text, source_chain),
        )


# canonical_name stays Macedonian (never translated, same rule
# products.canonicalName already follows) — packaging is stored as an
# English token for stable matching/attributes, but rendered back into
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


def find_or_create_catalog_product(
    conn,
    brand_id: str | None,
    category_id: str | None,
    variant: str | None,
    size_value,
    size_unit: str | None,
    unit_type: str | None,
    package_size: int,
    attributes: dict | None,
    canonical_name: str,
) -> tuple[str, bool]:
    """Returns (id, created) — created=False means an existing row's
    structured tuple already matched (the actual point of this pass: a
    Vero item and a KAM item for the same real product converge here).

    `attributes` (currently just {"packaging": "can"|"glass"|...}) is
    part of the identity here too, not just decorative metadata — a can
    and a bottle of the same beer/variant/size are genuinely different
    retail items (real live example: Skopsko "Лименка"/can vs "Шише"/
    glass bottle, same brand+variant+size, different SKUs), so they must
    NOT collapse onto one row just because packaging isn't checked."""
    attrs_param = Jsonb(attributes) if attributes else None
    with conn.cursor() as cur:
        cur.execute(
            """
            select id from catalog_products
            where brand_id is not distinct from %s
              and category_id is not distinct from %s
              and variant is not distinct from %s
              and size_value is not distinct from %s
              and size_unit is not distinct from %s
              and package_size = %s
              and attributes is not distinct from %s
            """,
            (brand_id, category_id, variant, size_value, size_unit, package_size, attrs_param),
        )
        row = cur.fetchone()
        if row:
            return str(row[0]), False
        cur.execute(
            """
            insert into catalog_products
              (brand_id, category_id, variant, size_value, size_unit, unit_type, package_size, attributes, canonical_name)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            returning id
            """,
            (
                brand_id, category_id, variant, size_value, size_unit,
                unit_type, package_size, attrs_param, canonical_name,
            ),
        )
        return str(cur.fetchone()[0]), True


def backfill_price_observations(conn, chain_id: str, raw_string: str, catalog_product_id: str) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            update price_observations po
            set catalog_product_id = %s
            from stores s
            where s.id = po.store_id and s.chain_id = %s and po.raw_string = %s
            """,
            (catalog_product_id, chain_id, raw_string),
        )
        return cur.rowcount


def run(
    chains: list[str],
    provider: str,
    like: str | None = None,
    dry_run: bool = False,
    shard_index: int | None = None,
    shard_count: int | None = None,
) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = target_aliases(conn, chains, like, shard_index, shard_count)
        print(f"{len(targets)} distinct (chain, raw_string) alias(es) targeted")
        if not targets:
            return

        # --- pass 1: extract brand + packaging + variant per raw string ---
        by_id = {aid: (chain_id, slug, raw, category_id) for aid, chain_id, slug, raw, category_id in targets}
        extracted: dict[str, tuple[str | None, str | None, str | None]] = {}
        batches = list(_chunks([(aid, raw) for aid, _, _, raw, _ in targets], EXTRACT_CHUNK))
        print(f"extraction: {len(batches)} request(s)")
        for i, batch in enumerate(batches):
            prompt = build_extract_prompt(batch)
            if dry_run:
                print(f"\n--- extract request {i + 1}/{len(batches)} ({len(batch)} items) ---")
                print(prompt)
                continue
            print(f"extract request {i + 1}/{len(batches)} ({len(batch)} items) -> {provider}...")
            try:
                results = parse_extract_response(caller(prompt, _EXTRACT_SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping this batch: {e}")
                continue
            ids_in_batch = {aid for aid, _ in batch}
            for aid, brand, packaging, variant in results:
                if aid not in ids_in_batch:
                    continue
                extracted[aid] = (brand, packaging, variant)
        if dry_run:
            return

        # --- pass 2: resolve brand strings to brand_ids (lookup-first, cluster on miss) ---
        raw_brands = {b for b, _, _ in extracted.values() if b}
        unresolved = [b for b in raw_brands if known_brand_id(conn, b) is None]
        print(f"{len(raw_brands)} distinct raw brand string(s), {len(unresolved)} unresolved")
        if unresolved:
            existing = existing_brands(conn)
            for i, batch in enumerate(_chunks(unresolved, BRAND_CHUNK)):
                print(f"brand-resolve request {i + 1} ({len(batch)} strings) -> {provider}...")
                try:
                    results = parse_brand_response(caller(build_brand_prompt(batch, existing), _BRAND_SYSTEM_PROMPT))
                except Exception as e:  # noqa: BLE001
                    print(f"  FAILED, skipping this batch: {e}")
                    continue
                for raw_text, existing_brand_id, canonical_name in results:
                    if existing_brand_id:
                        with conn.cursor() as cur:
                            cur.execute("select id from brands where id = %s", (existing_brand_id,))
                            if not cur.fetchone():
                                existing_brand_id = None  # hallucinated id — fall through to name-based
                    if not existing_brand_id and not canonical_name:
                        continue  # not a brand
                    brand_id = existing_brand_id or resolve_brand_id(conn, canonical_name)
                    write_brand_alias(conn, brand_id, raw_text, source_chain=None)
                conn.commit()
                existing = existing_brands(conn)  # refresh so later batches see newly-created brands

        # --- pass 3: classify raw strings with no inherited category ---
        need_category = [aid for aid, (chain_id, slug, raw, category_id) in by_id.items() if category_id is None]
        classified: dict[str, str | None] = {}
        if need_category:
            existing_subs = load_subcategories(conn)
            valid_category_ids = {str(cid) for cid, _ in existing_subs}
            batch_items = [(aid, by_id[aid][2], None) for aid in need_category]
            for i, batch in enumerate(_chunks(batch_items, CLASSIFY_CHUNK)):
                print(f"classify request {i + 1} ({len(batch)} items) -> {provider}...")
                try:
                    results = parse_classify_response(
                        caller(build_classify_prompt(batch, existing_subs), _CLASSIFY_SYSTEM_PROMPT)
                    )
                except Exception as e:  # noqa: BLE001
                    print(f"  FAILED, skipping this batch: {e}")
                    continue
                ids_in_batch = {aid for aid, _, _ in batch}
                for aid, category_id in results:
                    if aid not in ids_in_batch:
                        continue  # hallucinated id not in this batch — skip, don't guess
                    if category_id is not None and category_id not in valid_category_ids:
                        # never trust an LLM-provided id blindly — real
                        # crash found live 2026-09-04: a hallucinated
                        # category_id reached find_or_create_catalog_
                        # product() unchecked and crashed the whole run
                        # with a ForeignKeyViolation, same class of bug
                        # categorize.py's own classify_products() already
                        # guards against. Treat it as "no fit" instead.
                        category_id = None
                    classified[aid] = category_id
                conn.commit()

        # --- pass 4: match/insert catalog_products, backfill price_observations ---
        created = reused = po_rows = 0
        for aid, (chain_id, slug, raw, category_id) in by_id.items():
            brand_raw, packaging, variant = extracted.get(aid, (None, None, None))
            brand_id = known_brand_id(conn, brand_raw) if brand_raw else None
            resolved_category_id = category_id or classified.get(aid)
            parsed = normalize.parse_size(raw)
            size_value = parsed.value if parsed else None
            size_unit = parsed.unit if parsed else None
            unit_type = parsed.unit_type if parsed else None
            package_size = (parsed.package_count if parsed and parsed.package_count else 1)
            attributes = {"packaging": packaging} if packaging else None
            brand_name = None
            if brand_id:
                with conn.cursor() as cur:
                    cur.execute("select canonical_name from brands where id = %s", (brand_id,))
                    row = cur.fetchone()
                    brand_name = row[0] if row else None
            canonical_name = build_canonical_name(
                brand_name, variant, packaging, size_value, size_unit, package_size
            )
            catalog_product_id, was_created = find_or_create_catalog_product(
                conn, brand_id, resolved_category_id, variant, size_value, size_unit,
                unit_type, package_size, attributes, canonical_name,
            )
            if was_created:
                created += 1
            else:
                reused += 1
            po_rows += backfill_price_observations(conn, chain_id, raw, catalog_product_id)
            conn.commit()

        print(
            f"done — {created} catalog_products created, {reused} reused (matched by tuple), "
            f"{po_rows} price_observations row(s) backfilled"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chains", required=True, help="comma-separated chain slugs, e.g. vero,kam")
    parser.add_argument("--like", help="only process raw_strings containing this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    parser.add_argument(
        "--shard-index", type=int, help="0-based shard to process (with --shard-count) — for running "
        "multiple providers concurrently over disjoint slices of the same target pool"
    )
    parser.add_argument("--shard-count", type=int, help="total number of shards")
    args = parser.parse_args()
    if (args.shard_index is None) != (args.shard_count is None):
        parser.error("--shard-index and --shard-count must be given together")
    run(args.chains.split(","), args.provider, args.like, args.dry_run, args.shard_index, args.shard_count)
