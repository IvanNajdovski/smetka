#!/usr/bin/env python3
"""
Gold layer: one gold_products row per real product across chains
("Кожувчанка 1.5л" at Vero and "KOЖUVЧANKA 1.5L" at KAM), linked to its
silver rows through silver_products_gold_product.

Size, unit, pack size, category and brand come from silver's columns. Blocks
are (category, unit type, pack size, chained size tolerance), so a row with
no category never enters blind size blocking. Brand isn't a blocking key
(many rows have none); it's shown to the model and enforced by the guards
(compatible_groups, _fits_existing, variant_guard). A gold product is one
exact variant.

Subcommands (all take --dry-run; try --like/--limit first):
    sync                 cluster silver rows not yet in gold, reusing an existing
                         gold product when one matches. A dropped item gets one
                         retry, then a low-confidence blind-create, so every
                         row ends up in gold.
    cross-chain-merge    merge single-chain gold products that sync never
                         compared (they entered the queue on different days).
    multi-chain-merge    merge gold products whose chain sets don't overlap.
    recheck-merges       re-run the cross-chain guards over existing products.
"""

import argparse
import collections
import hashlib
import json
import os
import re
import time
from pathlib import Path
from collections import Counter, defaultdict
from dataclasses import dataclass, field

from rapidfuzz import fuzz, process
from rapidfuzz.distance import OSA

import db
import price_guard
import variant_guard
from brand_logos import cyrillic_to_latin
from categorize import out_of_scope_main_ids
from gold_images import move_gold_images
from grower_names import strip_grower
from normalize import bag_litres, needle_gauge
from sets import giftish, plain, set_conflict, set_kind
from llm_match import (
    OPENROUTER_MIN_INTERVAL_SEC,
    OPENROUTER_URL,
    _PROVIDERS,
    _estimate_max_tokens,
    _post_with_retry,
    _require_openrouter_key,
)

# call_openrouter() without response_format, for free models that 400 on it
# but still follow "respond with ONLY JSON"; its own rate-limit pacing
_last_openrouter_plain_call = 0.0


def move_collection_products(cur, merge_id, keep_id) -> None:
    """A merged product's seasonal-collection corrections (0106) move to the
    keeper, unless the keeper has its own for that collection (rows cascade
    on delete). Skipped while the table doesn't exist yet."""
    cur.execute("select to_regclass('public.collection_products') is not null")
    if not cur.fetchone()[0]:
        return
    cur.execute(
        """update collection_products f set gold_product_id = %s where f.gold_product_id = %s
           and not exists (select 1 from collection_products k
                           where k.gold_product_id = %s and k.collection_slug = f.collection_slug)""",
        (keep_id, merge_id, keep_id),
    )


def call_openrouter_plain(prompt: str, system_prompt: str) -> str:
    global _last_openrouter_plain_call
    wait = OPENROUTER_MIN_INTERVAL_SEC - (time.monotonic() - _last_openrouter_plain_call)
    if wait > 0:
        time.sleep(wait)

    resp = _post_with_retry(
        OPENROUTER_URL,
        headers={
            "Authorization": f"Bearer {_require_openrouter_key()}",
            "Content-Type": "application/json",
        },
        json={
            "model": OPENROUTER_PLAIN_MODEL,
            "max_tokens": _estimate_max_tokens(prompt),
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        },
        timeout=90,
    )
    _last_openrouter_plain_call = time.monotonic()
    body = resp.json()
    if "choices" not in body:
        print(f"  [diagnostic] no 'choices' in response body: {json.dumps(body)[:500]}")
    choice = body["choices"][0]
    finish_reason = choice.get("finish_reason")
    if finish_reason and finish_reason != "stop":
        usage = body.get("usage", {})
        print(
            f"  [diagnostic] finish_reason={finish_reason} "
            f"prompt_tokens={usage.get('prompt_tokens')} "
            f"completion_tokens={usage.get('completion_tokens')} "
            f"max_tokens={_estimate_max_tokens(prompt)}"
        )
    return choice["message"]["content"]


OPENROUTER_PLAIN_MODEL = os.environ.get("OPENROUTER_PLAIN_MODEL", "inclusionai/ling-3.0-flash-vl:free")

_LOCAL_PROVIDERS = {**_PROVIDERS, "openrouter_plain": call_openrouter_plain}

SIZE_TOLERANCE_PCT = 0.02
SIZE_TOLERANCE_MIN = 0.5
MAX_ITEMS_PER_BLOCK = 60
MAX_GROUP_CHARS = 10000
MAX_SECTIONS_PER_GROUP = 25
MAX_EXISTING_CANDIDATES = 20
MERGE_ITEMS_PER_REQUEST = 30


# ------------------------------------------------------------------ blocking


@dataclass
class SilverItem:
    id: str
    chain_id: str
    raw_string: str
    category_id: str
    unit_type: str | None
    size_value: float | None
    size_unit: str | None
    package_size: int
    brand_id: str | None
    brand_raw: str | None
    sale_type: str
    # the listing's latest regular price, for price_guard (None = unknown)
    price: float | None = None

    def __post_init__(self) -> None:
        # only read (prompt, guards, names), never a key: rows go by id
        self.raw_string = strip_grower(self.raw_string)


def latest_prices(conn, silver_ids: list[str]) -> dict[str, float]:
    """Each listing's latest regular price, for price_guard, in one query
    (~10 s for 67k listings; _PRICE_SQL per row would take ~11 min)."""
    if not silver_ids:
        return {}
    rows = conn.execute(
        """select distinct on (r.silver_product_id) r.silver_product_id::text, coalesce(pp.regular_price, pp.price)
           from raw_products r join prices pp on pp.raw_product_id = r.id join price_stores ps on ps.price_id = pp.id
           where r.silver_product_id = any(%s::uuid[])
           order by r.silver_product_id, ps.last_seen desc""", (silver_ids,)).fetchall()
    return {sid: float(p) for sid, p in rows if p is not None}


# latest regular price of silver row `s`, for a product's few members; ~10 ms a row
_PRICE_SQL = """(select coalesce(pp.regular_price, pp.price) from raw_products r
    join prices pp on pp.raw_product_id = r.id join price_stores ps on ps.price_id = pp.id
    where r.silver_product_id = {s}.id order by ps.last_seen desc limit 1)"""


@dataclass
class Block:
    category_id: str
    unit_type: str | None
    package_size: int
    items: list[SilverItem] = field(default_factory=list)

    @property
    def size_range(self) -> tuple[float, float] | None:
        sized = [i.size_value for i in self.items if i.size_value is not None]
        if not sized:
            return None
        return min(sized), max(sized)


# Chains whose silver rows sync() leaves out of gold until a person has
# checked them (user rule). Remove a slug once its silver is reviewed. The
# merge passes only see gold products, so holding sync holds the chain.
# coslovemetics: archive-only (user, 2026-12-19). reptil: not registered yet.
GOLD_HOLD_CHAINS: frozenset[str] = frozenset({"coslovemetics", "reptil"})


def unmatched_silver_products(conn, like: str | None = None, limit: int | None = None,
                              chains: list[str] | None = None) -> list[SilverItem]:
    """Candidates for sync(): silver rows with a category, not yet in gold,
    not in an out-of-scope department (those stop at silver), not from a
    chain in GOLD_HOLD_CHAINS and with at least one price (gifts and
    vouchers have none once parse.fix_zero_price() drops their placeholder
    prices)."""
    sql = """
        select sp.id::text, sp.chain_id::text, sp.raw_string, sp.category_id::text,
               sp.unit_type, sp.size_value, sp.size_unit, sp.package_size,
               sp.brand_id::text, sp.brand_raw, sp.sale_type
        from silver_products sp
        join categories c on c.id = sp.category_id
        join chains ch on ch.id = sp.chain_id
        where not (coalesce(c.parent_id, c.id)::text = any(%s))
          and not (ch.slug = any(%s))
          and not exists (
            select 1 from silver_products_gold_product m where m.silver_product_id = sp.id
          )
          and exists (
            select 1 from raw_products r join prices p on p.raw_product_id = r.id
            where r.chain_id = sp.chain_id and r.raw_string = sp.raw_string
          )
    """
    params: list = [list(out_of_scope_main_ids(conn)), sorted(GOLD_HOLD_CHAINS)]
    if like:
        sql += " and sp.raw_string ilike %s"
        params.append(f"%{like}%")
    if chains:
        sql += " and ch.slug = any(%s)"
        params.append(list(chains))
    sql += " order by sp.category_id, sp.unit_type, sp.package_size, sp.size_value nulls last"
    if limit:
        sql += " limit %s"
        params.append(limit)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
    prices = latest_prices(conn, [r[0] for r in rows])
    return [
        SilverItem(
            id=r[0],
            chain_id=r[1],
            raw_string=r[2],
            category_id=r[3],
            unit_type=r[4],
            size_value=float(r[5]) if r[5] is not None else None,
            size_unit=r[6],
            package_size=r[7],
            brand_id=r[8],
            brand_raw=r[9],
            sale_type=r[10],
            price=prices.get(r[0]),
        )
        for r in rows
    ]


def build_blocks(items: list[SilverItem]) -> list[Block]:
    """Group by (category_id, unit_type, package_size), then chain
    size_value within a running tolerance (15g/15.5g/16g land together).
    Sizeless items get singleton blocks: still sent, for a clean name or an
    existing-product match."""
    by_key: dict[tuple[str, str | None, int], list[SilverItem]] = defaultdict(list)
    sizeless: list[SilverItem] = []
    for item in items:
        if item.size_value is None:
            sizeless.append(item)
        else:
            by_key[(item.category_id, item.unit_type, item.package_size)].append(item)

    blocks: list[Block] = []
    for (category_id, unit_type, package_size), group_items in by_key.items():
        group_items.sort(key=lambda i: i.size_value)
        current = Block(category_id=category_id, unit_type=unit_type, package_size=package_size, items=[group_items[0]])
        block_max = group_items[0].size_value
        for item in group_items[1:]:
            tolerance = max(item.size_value * SIZE_TOLERANCE_PCT, SIZE_TOLERANCE_MIN)
            if item.size_value - block_max <= tolerance:
                current.items.append(item)
                block_max = max(block_max, item.size_value)
            else:
                blocks.append(current)
                current = Block(category_id=category_id, unit_type=unit_type, package_size=package_size, items=[item])
                block_max = item.size_value
        blocks.append(current)

    blocks.extend(Block(category_id=i.category_id, unit_type=i.unit_type, package_size=i.package_size, items=[i]) for i in sizeless)
    return blocks


def split_large_blocks(blocks: list[Block], max_items: int = MAX_ITEMS_PER_BLOCK) -> list[Block]:
    out: list[Block] = []
    for block in blocks:
        if len(block.items) <= max_items:
            out.append(block)
            continue
        for i in range(0, len(block.items), max_items):
            out.append(Block(category_id=block.category_id, unit_type=block.unit_type, package_size=block.package_size, items=block.items[i : i + max_items]))
    return out


def group_blocks(blocks: list[Block], max_chars: int = MAX_GROUP_CHARS, max_sections: int = MAX_SECTIONS_PER_GROUP) -> list[list[Block]]:
    """Pure request-count packing, never merges block contents — same
    reasoning as llm_match.py's group_blocks(). Each block stays its own
    SECTION in the prompt; the model is told never to cluster across
    sections, safe because blocks were already split by category/size."""
    groups: list[list[Block]] = []
    current: list[Block] = []
    current_chars = 0
    for block in blocks:
        block_chars = sum(len(i.raw_string) + 60 for i in block.items)
        if current and (current_chars + block_chars > max_chars or len(current) >= max_sections):
            groups.append(current)
            current, current_chars = [], 0
        current.append(block)
        current_chars += block_chars
    if current:
        groups.append(current)
    return groups


# ------------------------------------------------------------- LLM matching


@dataclass
class ExistingGoldProduct:
    id: str
    canonical_name: str
    size_value: float | None


def existing_candidates(conn, block: Block) -> list[ExistingGoldProduct]:
    """Existing gold_products already in this block's exact (category_id,
    unit_type, package_size) bucket, within size tolerance — the reuse
    candidates a cluster can attach to instead of minting a duplicate."""
    size_range = block.size_range
    with conn.cursor() as cur:
        if size_range is None:
            cur.execute(
                """
                select id::text, canonical_name, size_value
                from gold_products
                where category_id = %s and unit_type is not distinct from %s
                  and package_size = %s and size_value is null
                """,
                (block.category_id, block.unit_type, block.package_size),
            )
        else:
            size_min, size_max = size_range
            tolerance = max(size_max * SIZE_TOLERANCE_PCT, SIZE_TOLERANCE_MIN)
            cur.execute(
                """
                select id::text, canonical_name, size_value
                from gold_products
                where category_id = %s and unit_type is not distinct from %s
                  and package_size = %s
                  and size_value between %s and %s
                """,
                (block.category_id, block.unit_type, block.package_size, size_min - tolerance, size_max + tolerance),
            )
        rows = cur.fetchall()
    return [ExistingGoldProduct(id=r[0], canonical_name=r[1], size_value=float(r[2]) if r[2] is not None else None) for r in rows]


def _script_normalize(text: str) -> str:
    """Cyrillic->Latin normalized text for fuzzy scoring, same as
    categorize._script_normalize() (Latin raw text vs Cyrillic names
    otherwise scores 0)."""
    return re.sub(r"[^a-z0-9 ]", "", cyrillic_to_latin(text.lower()))


def trim_existing(group: list[Block], candidates: list[ExistingGoldProduct]) -> list[ExistingGoldProduct]:
    """Same soft-ranking-for-prompt-size-only shape as llm_match.py's own
    trim_existing() — not a correctness filter, just keeps the prompt
    small once a bucket's real reuse candidates are more than a handful.
    Scores against SCRIPT-NORMALIZED text — see _script_normalize()."""
    if len(candidates) <= MAX_EXISTING_CANDIDATES:
        return candidates
    group_text = _script_normalize(" ".join(item.raw_string for block in group for item in block.items))
    scored = [
        (c, process.extractOne(_script_normalize(c.canonical_name), [group_text], scorer=fuzz.token_set_ratio)[1])
        for c in candidates
    ]
    scored.sort(key=lambda t: t[1], reverse=True)
    return [c for c, _ in scored[:MAX_EXISTING_CANDIDATES]]


_SYSTEM_PROMPT = """\
You cluster raw Macedonian retail product-listing strings (from different \
supermarket chains' price lists) into distinct real-world retail products. \
Every listing below already shares the same product CATEGORY, unit type, \
and package count — grouping happened upstream on real structured data, \
not guessed from text — so you only need to decide brand/variant/flavor \
identity, not category.

The input is organized into numbered SECTIONs. Each SECTION is its own \
independent group of candidates — every SECTION contains items of a \
DIFFERENT real-world size, so a cluster must NEVER contain members from \
more than one SECTION, even if two strings from different SECTIONs look \
similar. Cluster within a SECTION only.

Rules:
- Same brand + product line + flavor/variant = same cluster, regardless of \
word order, spelling, abbreviation, or which chain wrote it.
- A different flavor or variant is a DIFFERENT cluster even if the strings \
are otherwise nearly identical (e.g. "ЛУНГО" vs "КАПУЧИНО" vs "НАПОЛИ" are \
different clusters). Variants include: scent (Nivea "Pearl & Beauty" vs \
"Aqua Cool"), flavor (2U "кикирики и карамел" vs "кокос"), color or shade \
(hair dye 7.13 vs 6.0), fat % (1% vs 3.2%), sparkling vs still water \
("газирана" vs "негазирана"), size grade (olives 121-140 vs 141-160), \
red vs white, root vs stalk, and a set with a different add-on. A generic \
unbranded listing is NOT the same product as a branded one.
- Each listing shows its CHAIN in brackets. A chain lists a given product \
once, so two listings from the SAME chain are almost always different \
products (different variants) — only cluster them together when the text \
is the same apart from promo words like АКЦИЈА, ГРАТИС or (КРАТОК РОК), \
or a leading expiry note like "ROK 12.2026" (Zegin's short-dated stock).
- If EXISTING GOLD PRODUCTS are given, reuse an existing one's id for a \
cluster that is the same real product instead of describing it again — set \
existing_gold_product_id to that id. Otherwise set it to null.
- Each listing also shows a BRAND HINT when one is known (from a resolved \
brand or raw extracted text) — use it as a strong signal but not an \
absolute one: two listings can be the same real product even if only one \
side currently has a brand hint resolved.
- If a string is too ambiguous to confidently place (could plausibly be \
more than one real product, or doesn't give enough information), put it in \
its own cluster and set "ambiguous": true on that cluster.
- canonical_name should be a clean human-readable product name (brand + \
line + flavor), not a copy of the messiest input string. Write it in \
Macedonian Cyrillic — this is for the North Macedonia market, do NOT \
translate the name into English.
- canonical_name_en is a separate English rendering of the SAME product \
name — a translation/transliteration, not a replacement for canonical_name.

Respond with ONLY a JSON object, no prose, matching this shape:
{"clusters": [
  {"canonical_name": "...", "canonical_name_en": "...", \
"existing_gold_product_id": "...or null", "ambiguous": false, \
"members": ["<raw string exactly as given>", ...]}
]}
Every input string, across every SECTION, must appear in exactly one \
cluster's "members".
"""


def build_prompt(group: list[Block], candidates: list[ExistingGoldProduct]) -> str:
    lines = []
    for section_num, block in enumerate(group, start=1):
        lines.append(f"SECTION {section_num}:")
        for item in block.items:
            brand_hint = item.brand_raw or None
            hint = f" (brand hint: {brand_hint})" if brand_hint else ""
            lines.append(f"- [{_CHAIN_NAME.get(item.chain_id, '?')}] {item.raw_string}{hint}")
        lines.append("")

    if candidates:
        lines.append("EXISTING GOLD PRODUCTS (reuse these ids when a cluster matches one):")
        for c in candidates:
            lines.append(f'- id="{c.id}" name={c.canonical_name!r} size={c.size_value}')

    return "\n".join(lines)


@dataclass
class Cluster:
    canonical_name: str
    canonical_name_en: str | None
    existing_gold_product_id: str | None
    ambiguous: bool
    members: list[str]


def _strip_fence(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    return text


# a JSON escape pair, or a lone backslash that starts none
_ESCAPE = re.compile(r'\\(["\\/bfnrt]|u[0-9a-fA-F]{4})?')
_BARE_ID = re.compile(r'("existing_gold_product_id"\s*:\s*)([0-9a-fA-F][0-9a-fA-F-]{6,35})(?=\s*[,}\n])')


def parse_response(text: str) -> list[Cluster]:
    # Spar's raw strings use a bare backslash for a letter ("MOLIV ZA VE\I" =
    # веѓи); the model echoes it unescaped and json.loads rejects the whole
    # response (2 of 11 requests in the first Ramstore/Spar test, 2026-09-29).
    # Doubling a backslash that doesn't start a valid JSON escape gives back
    # the original single backslash, so the member still matches raw_string.
    text = _ESCAPE.sub(lambda m: m.group(0) if m.group(1) else "\\\\", _strip_fence(text))
    # gemini-3.5-flash-lite sometimes writes the id unquoted
    # ("existing_gold_product_id": a7bbca93-...), which sinks the whole
    # response (2026-09-30) — quote a bare hex/uuid value back
    text = _BARE_ID.sub(r'\1"\2"', text)
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        if e.msg.startswith("Extra data"):
            try:
                payload = json.loads(text[: e.pos])
            except json.JSONDecodeError:
                payload = None
            if payload is not None:
                return _clusters_from_payload(payload)
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}...") from e
    return _clusters_from_payload(payload)


def _strip_chain_prefix(member: str) -> str:
    """Drop a leading "[Ramstore] " the model echoed from the prompt. Only
    real chain names count — Spar writes ѓ and ќ as "[" and "]", so a raw
    string may itself start with a bracket."""
    m = re.match(r"\s*\[([^\]]{1,30})\]\s*", member)
    if m and m.group(1) in set(_CHAIN_NAME.values()) | {"?"}:
        return member[m.end():]
    return member


def _clusters_from_payload(payload: dict) -> list[Cluster]:
    """Skips a malformed cluster (null canonical_name or no members) instead
    of letting one bad cluster roll back the whole request; its items stay
    uncovered for the retry/blind-create path."""
    clusters = []
    for c in payload["clusters"]:
        canonical_name = c.get("canonical_name")
        members = c.get("members")
        if isinstance(members, list):
            # listings are shown as "[Chain] RAW" and the model often echoes
            # the prefix back — strip it or no member matches its raw string
            # (2026-10-01: 2,521 of ~2,550 items went uncovered before this)
            members = [_strip_chain_prefix(m) if isinstance(m, str) else m for m in members]
        if not canonical_name or not isinstance(members, list) or not members:
            print(f"  skipping malformed cluster (no usable canonical_name/members): {c!r}")
            continue
        clusters.append(
            Cluster(
                canonical_name=canonical_name,
                canonical_name_en=c.get("canonical_name_en"),
                existing_gold_product_id=c.get("existing_gold_product_id"),
                ambiguous=c.get("ambiguous", False),
                members=members,
            )
        )
    return clusters


def _majority_sale_type(items: list[SilverItem]) -> str:
    counts: dict[str, int] = defaultdict(int)
    for item in items:
        if item.sale_type != "undetermined":
            counts[item.sale_type] += 1
    if not counts:
        return "undetermined"
    return max(counts.items(), key=lambda kv: kv[1])[0]


# brand id -> its manufacturer id (or itself when it has none). A maker and
# its product lines — Bako and Supremo, Štark and Soko Štark, Šabac and
# Popi — are one "brand family": the size/brand guard treats them as
# compatible, so different companies never merge but a maker and its own
# line can (2026-09-30, after the product-line-is-the-brand split).
_BRAND_FAMILY: dict[str, str] = {}
# brand id -> every name it goes by (canonical, English, aliases), for the
# cross-chain brand-line rule (variant_guard.brands_conflict)
_BRAND_NAMES: dict[str, tuple[str, ...]] = {}
# brand ids whose name is their manufacturer's (see variant_guard.brands_conflict)
_MAKER_LEVEL: set[str] = set()
# brand id -> its manufacturer's names, dropped from line words ("ЛОРЕАЛ ЕЛСЕВ")
_MAKER_NAMES: dict[str, tuple[str, ...]] = {}
# store brand id -> its chain id: sold at that chain only, so a gold product
# holding one never takes another chain's listing (2026-10-10: Spar's DE LUKS
# banichki had joined Ramstore's own "ДЕ ЛУКС", Vero's "МУСАКА ВЕРО" Ramstore's)
_STORE_BRAND: dict[str, str] = {}


# brand family -> line words learned from the family's own listings
# (variant_guard.learn_lines): the words one chain uses to tell two of the
# family's same-size listings apart
_LINES: dict[str, variant_guard.LineIndex] = {}


def load_lines(conn) -> None:
    """Learn each brand family's line words from same-chain, same-size
    siblings (variant_guard, 2026-11-05)."""
    _LINES.clear()
    groups: dict[str, dict[tuple, list[frozenset[str]]]] = defaultdict(lambda: defaultdict(list))
    for bid, chain, raw, ut, sv, su, ps in conn.execute(
            """select brand_id::text, chain_id::text, raw_string, unit_type, size_value, size_unit, package_size
               from silver_products where brand_id is not null"""):
        key = (chain, ut, float(sv) if sv is not None else None, su, ps)
        groups[_family(bid)][key].append(variant_guard.line_tokens(raw, _brand_words(_Brand(bid))))
    for fam, by_key in groups.items():
        index = variant_guard.learn_lines([(key[0], toks) for key, toks in by_key.items()])
        if index.contrast:
            _LINES[fam] = index


@dataclass
class _Brand:
    brand_id: str


def _line_index(*items: "SilverItem") -> variant_guard.LineIndex | None:
    fam = next((_family(i.brand_id) for i in items if i.brand_id), None)
    return _LINES.get(fam) if fam else None


def _brand_words(*items: "SilverItem") -> tuple[str, ...]:
    """The brand's own words, dropped from line words: canonical names, the
    maker's names, and one-word aliases (Spar's "SAJOS" for Сиосс). Longer
    aliases stay out: they hold line names too ("Red Kod" for STR8)."""
    out = []
    for i in items:
        if not i.brand_id:
            continue
        names = _BRAND_NAMES.get(i.brand_id, ())
        out.extend(names[:2])
        out.extend(n for n in names[2:] if n and len(variant_guard.tokens(n)) == 1)
        out.extend(_MAKER_NAMES.get(i.brand_id, ()))
    return tuple(out)


def _lines_conflict(a: "SilverItem", b: "SilverItem") -> bool:
    return variant_guard.line_conflict(a.raw_string, b.raw_string, _line_index(a, b), _brand_words(a, b))


def _missing_line(item: "SilverItem", others: list["SilverItem"]) -> bool:
    return variant_guard.missing_line(item.raw_string, [o.raw_string for o in others if o.brand_id],
                                      _line_index(item, *others), _brand_words(item, *others))


def _split_lines(items: list["SilverItem"]) -> list[list["SilverItem"]]:
    """Split on learned line words (Dove Pear vs Fresh), most-specific
    listings first so a plain one doesn't seed a group."""
    groups: list[list[SilverItem]] = []
    for item in sorted(items, key=lambda i: -len(variant_guard.line_tokens(i.raw_string, _brand_words(i)))):
        home = next((g for g in groups if not any(_lines_conflict(m, item) for m in g)), None)
        if home is None:
            groups.append([item])
        else:
            home.append(item)
    return groups


# category id -> its department (main category). multi-chain-merge blocks on
# the department, not the subcategory (it also blocks by brand family, which
# keeps blocks small): chains classified in different runs
# put the same product in sibling subcategories (Elephant crackers: "Барови,
# галети, чипс" at Zito, "Останати грицки" at Spar), and 1,646 of 5,739 Zito/
# Kipper/Stokomak rows matching a gold product did (2026-10-09), so a
# subcategory block never let the model compare them.
_DEPARTMENT: dict[str, str] = {}


_NONFOOD_DEPARTMENTS: set[str] = set()


def load_departments(conn) -> None:
    _DEPARTMENT.clear()
    for cid, dept in conn.execute("select id::text, coalesce(parent_id, id)::text from categories"):
        _DEPARTMENT[cid] = dept
    _NONFOOD_DEPARTMENTS.clear()
    _NONFOOD_DEPARTMENTS.update(r[0] for r in conn.execute(
        "select id::text from categories where parent_id is null and name = any(%s)",
        (list(price_guard.NONFOOD_DEPARTMENTS),)))


def _nonfood(items) -> bool:
    """All of `items` sit in a non-food department (price_guard)."""
    depts = {_department(i.category_id) for i in items if i.category_id}
    return bool(depts) and depts <= _NONFOOD_DEPARTMENTS


def _price_misfits(branded: list[SilverItem], unbranded: list[SilverItem]) -> list[SilverItem]:
    """The unbranded listings price_guard keeps out of the branded ones' product."""
    pairs = [(b.price, b.raw_string) for b in branded]
    return [u for u in unbranded if price_guard.unbranded_misfit(u.price, u.raw_string, pairs)]


def _split_unbranded_by_price(items: list[SilverItem]) -> list[list[SilverItem]]:
    """An unbranded non-food group, split where two chains' prices are far
    apart (price_guard.split_unbranded); anything else as it is."""
    if any(i.brand_id for i in items) or not _nonfood(items):
        return [items]
    return price_guard.split_unbranded(items, lambda i: i.price, lambda i: i.raw_string, lambda i: i.chain_id)


def _department(category_id: str | None) -> str | None:
    return _DEPARTMENT.get(category_id, category_id) if category_id else None


def load_brand_families(conn) -> None:
    _BRAND_FAMILY.clear()
    _BRAND_NAMES.clear()
    _MAKER_LEVEL.clear()
    _STORE_BRAND.clear()
    _MAKER_NAMES.clear()
    for bid, chain in conn.execute("select id::text, private_label_chain_id::text from brands where private_label_chain_id is not null"):
        _STORE_BRAND[bid] = chain
    for bid, fam, names, maker_names in conn.execute(
        """select b.id::text, coalesce(b.manufacturer_id, b.id)::text,
                  array_remove(array[b.canonical_name, b.canonical_name_en], null) ||
                  coalesce((select array_agg(a.raw_text) from brand_aliases a where a.brand_id = b.id), '{}'),
                  array_remove(array[m.name, m.name_en], null)
           from brands b left join manufacturers m on m.id = b.manufacturer_id"""
    ):
        _BRAND_FAMILY[bid] = fam
        _BRAND_NAMES[bid] = tuple(names)
        _MAKER_NAMES[bid] = tuple(maker_names)
        if variant_guard.is_maker_level(names[:2], maker_names):
            _MAKER_LEVEL.add(bid)
    _CHAIN_NAME.clear()
    for cid, name in conn.execute("select id::text, name from chains"):
        _CHAIN_NAME[cid] = name
    load_lines(conn)


# chain id -> name, shown to the model beside each listing
_CHAIN_NAME: dict[str, str] = {}

# Variants are separate gold products (user decision, 2026-10-01). A chain
# lists a product once, so two rows from the SAME chain in one gold product
# are almost always variants (Nivea's six scents, Pelisterka sparkling and
# still) — allowed only when the text matches apart from promo words.
_PROMO_WORDS = re.compile(r"^\s*ROK\s+(?:\d{2}\.\d{4}\s+)?|\(?\s*КРАТОК\s+РОК\s*\)?|АКЦИЈА|AKCIJA|ГРАТИС|GRATIS|ПОПУСТ|\(.*?\)", re.I)


_DIMENSION_X = re.compile(r"(\d)\s*[xXхХ*Џџ]\s*(\d)")
_BARE_UNITS = {"kg", "g", "gr", "l", "ml", "par", "kom", "sht", "pak"}


def _variant_words(raw: str) -> list[str]:
    from categorize import _script_normalize
    text = _DIMENSION_X.sub(r"\1x\2", _PROMO_WORDS.sub(" ", raw))
    words = re.split(r"[^0-9a-z]+", _script_normalize(text))
    return sorted(w for w in words if w and w not in _BARE_UNITS)


def _word_match(a: str, b: str) -> bool:
    if a == b:
        return True
    if any(c.isdigit() for c in a + b):
        return False
    short, long_ = sorted((a, b), key=len)
    if len(short) >= 3 and long_.startswith(short):
        return True  # "ЦРВ." abbreviates "ЦРВЕН"
    return len(short) >= 5 and OSA.distance(a, b) <= 1  # one typo or swapped pair


def _same_listing(a: str, b: str) -> bool:
    """Same words in any order, allowing one typo or a swapped letter pair
    in a 5+ letter word, an abbreviated word, and a stray bare unit ("КГ").
    "газирана" vs "негазирана" differ by two letters, so sparkling and still
    stay different."""
    wa, wb = _variant_words(a), _variant_words(b)
    if len(wa) != len(wb):
        return False
    unmatched = list(wb)
    for w in wa:
        hit = next((u for u in unmatched if _word_match(u, w)), None)
        if hit is None:
            return False
        unmatched.remove(hit)
    return True


def _family(brand_id: str | None) -> str | None:
    return _BRAND_FAMILY.get(brand_id, brand_id) if brand_id else None


def _listing(i: SilverItem) -> variant_guard.Listing:
    return variant_guard.Listing(i.chain_id, i.raw_string, i.brand_id,
                                  _BRAND_NAMES.get(i.brand_id, ()) if i.brand_id else (), i.brand_id in _MAKER_LEVEL)


def _store_chain(items) -> str | None:
    """The chain whose store brand one of `items` carries, if any."""
    return next((_STORE_BRAND[i.brand_id] for i in items if i.brand_id in _STORE_BRAND), None)


def _store_brand_conflict(items) -> bool:
    own = _store_chain(items)
    return own is not None and any(i.chain_id != own for i in items)


def _split_cross_chain(items: list[SilverItem]) -> list[list[SilverItem]]:
    """Split one same-family, same-size group on what differs ACROSS chains:
    a store brand never shares a product with another chain, then two
    different brands neither listing names (brand-line rule), then
    conflicting variant words (variant_guard). Unbranded rows ride with the
    biggest group."""
    own = _store_chain(items)
    if own is not None and any(i.chain_id != own for i in items):
        parts = [[i for i in items if i.chain_id == own], [i for i in items if i.chain_id != own]]
        return [g for part in parts for g in _split_cross_chain(part)]
    idx = variant_guard.split_cross_chain([_listing(i) for i in items])
    out = [part for grp in idx for part in _split_lines([items[k] for k in grp])]
    return sorted(out, key=lambda g: (-len({i.chain_id for i in g}), -len(g)))


def _agreed_brand_id(items: list[SilverItem]) -> str | None:
    """Only ever sets brandId when every member that HAS a resolved brand
    agrees on the same one — never picks a majority/plurality, since a
    wrong brand on a gold product is worse than none (same discipline as
    every other "don't guess" brand decision this session made)."""
    resolved = {item.brand_id for item in items if item.brand_id}
    return resolved.pop() if len(resolved) == 1 else None


def create_gold_product(conn, cluster: Cluster, member_items: list[SilverItem]) -> str:
    from build_catalog import format_product_name
    representative = member_items[0]
    brand_id = _agreed_brand_id(member_items)
    bcn = ben = None
    if brand_id:
        bcn, ben = conn.execute("select canonical_name, canonical_name_en from brands where id = %s", (brand_id,)).fetchone()
    name = format_product_name(cluster.canonical_name, bcn, spellings=[ben])
    name_en = format_product_name(cluster.canonical_name_en, ben, english=True, spellings=[bcn])
    if len(member_items) == 1:
        # A lone listing from a Latin-typed chain keeps its silver names: those
        # were written and checked from the raw text (Viola's cloud sessions),
        # while the gold prompt re-guesses them ("MARAMICI" -> "Maramici",
        # an invented store brand)
        from build_catalog import LATIN_TEXT_CHAINS
        own = conn.execute(
            """select c.slug, s.canonical_name, s.canonical_name_en from silver_products s
               join chains c on c.id = s.chain_id where s.id = %s""", (representative.id,)).fetchone()
        if own and own[0] in LATIN_TEXT_CHAINS and own[1] and own[2]:
            name, name_en = own[1], own[2]
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into gold_products
                (brand_id, category_id, size_value, size_unit, unit_type, package_size,
                 sale_type, canonical_name, canonical_name_en)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            returning id::text
            """,
            (
                brand_id,
                representative.category_id,
                representative.size_value,
                representative.size_unit,
                representative.unit_type,
                representative.package_size,
                _majority_sale_type(member_items),
                name,
                name_en,
            ),
        )
        return cur.fetchone()[0]


_CYRILLIC = re.compile(r"[А-Яа-яЃЌЉЊЏЅЈѓќљњџѕј]")


def fill_gold_english(conn, gold_ids: list[str] | None = None, dry_run: bool = False) -> list[dict]:
    """Gives gold products without an English name one from their silver
    members, in display form with the gold brand. The pick: a member whose
    English has no review flag, highest confidence first (NULL confidence =
    copied or set by a person, the most trusted). Skipped, for a person:
    only flagged members, Cyrillic left in the English, or no number in it
    matching the gold size. Splits and sync's fallback create gold products
    with the Macedonian name only (2,872 had none on 2026-10-12), so the
    split paths call this and the daily job runs `fill-english`.
    Returns the plan (written unless dry_run; the caller commits)."""
    from build_catalog import format_product_name
    sql = """
        select g.id::text, g.canonical_name, g.size_value, b.canonical_name, b.canonical_name_en,
               s.canonical_name_en, s.canonical_name_en_confidence, s.canonical_name_en_review
        from gold_products g
        join silver_products_gold_product m on m.gold_product_id = g.id
        join silver_products s on s.id = m.silver_product_id
        left join brands b on b.id = g.brand_id
        where g.canonical_name_en is null and s.canonical_name_en is not null"""
    params: list = []
    if gold_ids is not None:
        if not gold_ids:
            return []
        sql += " and g.id = any(%s::uuid[])"
        params.append(gold_ids)
    best: dict = {}
    for gid, gname, size, bcn, ben, en, conf, review in conn.execute(sql, params):
        rank = (review is None, conf is None, conf or 0)
        if gid not in best or rank > best[gid][0]:
            best[gid] = (rank, gname, size, bcn, ben, en, review)
    plan = []
    for gid, (_, gname, size, bcn, ben, en, review) in best.items():
        new = format_product_name(en, ben, english=True, spellings=[bcn])
        flags = []
        if review is not None:
            flags.append("only flagged members")
        if _CYRILLIC.search(new):
            flags.append("cyrillic left")
        if size is not None:
            nums = {n.replace(",", ".") for n in re.findall(r"\d+(?:[.,]\d+)?", new)}
            if nums and not nums & {f"{float(size):g}", f"{float(size) / 1000:g}"}:  # 1000g may print as 1kg
                flags.append("size differs")
        plan.append({"id": gid, "gold": gname, "en": new, "flags": flags})
        if not flags and not dry_run:
            conn.execute("update gold_products set canonical_name_en = %s where id = %s and canonical_name_en is null", (new, gid))
    return plan


def fill_gold_english_cli(dry_run: bool) -> None:
    from datetime import datetime, timezone
    with db.connect() as conn:
        plan = fill_gold_english(conn, dry_run=dry_run)
        conn.commit()
    flags = collections.Counter(f for p in plan for f in p["flags"])
    done = sum(not p["flags"] for p in plan)
    print(f"{len(plan)} gold product(s) without English have a silver member with it; "
          f"{'would fill' if dry_run else 'filled'} {done}; left for a person: {dict(flags)}")
    if plan:
        out = RECHECK_LOG_DIR / f"fill_gold_english_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
        out.write_text(json.dumps(plan, ensure_ascii=False, indent=1))
        print(f"log: {out}")


# Loose goods sold by the kg are written three ways: "1КГ" (Ramstore, 1000 g),
# "КГ"/"REFUS" (Vero, Spar: 1000 g via parse_size) and nothing at all (KAM's
# "ЈАБОЛКО ГАЛА", 39 ден/kg). So an UNBRANDED product with no size counts as
# 1 kg (2026-10-09), but only beside a real 1 kg listing: an unbranded
# candle or brush still meets a branded one with no size (_size_keys). The
# model still judges the raw listings, and split_bad_gold_groups.py catches
# a by-the-piece item by its price.
_KG_KEY = ("weight", 1, 1000.0, "g")


def _loose(item: SilverItem) -> bool:
    return item.size_value is None and item.unit_type is None and item.brand_id is None


def _size_key(item: SilverItem) -> tuple:
    size = round(float(item.size_value), 1) if item.size_value is not None else None
    key = (item.unit_type, item.package_size, size, (item.size_unit or "").lower() or None)
    # a bag's size is its count; its litres tell a 20 l from a 35 l pack of 30
    litres = bag_litres(item.raw_string) if item.size_unit == "count" else None
    if litres is not None:
        return key + (litres,)
    gauge = needle_gauge(item.raw_string)
    return key + (f"{gauge}G",) if gauge is not None else key


def _size_keys(items: list[SilverItem]) -> list[tuple]:
    """_size_key of each item, with loose items counted as 1 kg when another
    item in the same set really is 1 kg."""
    keys = [_size_key(i) for i in items]
    if any(k == _KG_KEY for k in keys):
        keys = [_KG_KEY if _loose(i) else k for i, k in zip(items, keys)]
    return keys


def _bs_key(text: str) -> str:
    """Member-matching key: the model sometimes echoes Spar's single
    backslash as two or three, so any run of backslashes counts as one."""
    return re.sub(r"\\+", "\\\\", text)


def compatible_groups(items: list[SilverItem]) -> list[list[SilverItem]]:
    """Split one model cluster into groups that can really be one product,
    a hard check the model can't talk past (it merged sizes and brands that
    shared a request). Members must share unit type, pack count and size,
    and at most one brand family; an unbranded member joins the one branded
    group of its size, if there is exactly one."""
    by_size: dict[tuple, list[SilverItem]] = defaultdict(list)
    for item, key in zip(items, _size_keys(items)):
        by_size[key].append(item)
    groups: list[list[SilverItem]] = []
    for size_items in by_size.values():
        by_brand: dict[str | None, list[SilverItem]] = defaultdict(list)
        for item in size_items:
            by_brand[_family(item.brand_id)].append(item)
        unbranded = by_brand.pop(None, [])
        branded = list(by_brand.values())
        if len(branded) == 1:
            # only at a price near the brand's, or with its model code (price_guard)
            misfits = _price_misfits(branded[0], unbranded)
            branded[0].extend(i for i in unbranded if i not in misfits)
            if misfits:
                branded.append(misfits)
        elif unbranded:
            branded.append(unbranded)
        for group in (part for g in branded for part in _split_unbranded_by_price(g)):
            for set_ok in _split_sets(group):
                for same_chain_ok in _split_same_chain(set_ok):
                    groups.extend(_split_cross_chain(same_chain_ok))
    return sorted(groups, key=len, reverse=True)


def _split_sets(items: list[SilverItem]) -> list[list[SilverItem]]:
    """A set (sets.set_kind) and the plain product are two gold products.
    Listings that are neither clearly a set nor plain ("SET MERSI 250GR SO
    VINO") go with the sets when they say set, gift or an accessory, else
    with the plain ones."""
    sets_ = [i for i in items if set_kind(i.raw_string)]
    plains = [i for i in items if not set_kind(i.raw_string) and plain(i.raw_string)]
    if not sets_ or not plains:
        return [items]
    rest = [i for i in items if i not in sets_ and i not in plains]
    return [[*sets_, *(i for i in rest if giftish(i.raw_string))], [*plains, *(i for i in rest if not giftish(i.raw_string))]]


def _split_same_chain(items: list[SilverItem]) -> list[list[SilverItem]]:
    """One listing per chain per product: a second row from the same chain
    goes to its own group unless it's the same listing (see _same_listing)."""
    groups: list[list[SilverItem]] = []
    for item in items:
        home = next(
            (
                g
                for g in groups
                if all(m.chain_id != item.chain_id or _same_listing(m.raw_string, item.raw_string) for m in g)
            ),
            None,
        )
        if home is None:
            groups.append([item])
        else:
            home.append(item)
    return groups


def _price_conflict(members: list[SilverItem], items: list[SilverItem]) -> bool:
    """price_guard between a product's rows and the rows joining it: an
    unbranded row against the branded ones, and two unbranded non-food rows
    of different chains. Rows a merge brings along keep their own pairs."""
    branded_m = [m for m in members if m.brand_id]
    branded_i = [i for i in items if i.brand_id]
    if branded_m and _price_misfits(branded_m, [i for i in items if not i.brand_id]):
        return True
    if branded_i and _price_misfits(branded_i, [m for m in members if not m.brand_id]):
        return True
    if branded_m or branded_i or not _nonfood([*members, *items]):
        return False
    return any(m.chain_id != i.chain_id and price_guard.nonfood_misfit((m.price, m.raw_string), (i.price, i.raw_string))
               for m in members for i in items)


def _fits_existing(conn, gold_id: str, items: list[SilverItem]) -> bool:
    """Can `items` join existing gold product `gold_id` under the same rules
    as compatible_groups()?"""
    with conn.cursor() as cur:
        cur.execute(
            "select unit_type, package_size, size_value, size_unit, brand_id::text from gold_products where id = %s",
            (gold_id,),
        )
        row = cur.fetchone()
    if not row:
        return False
    unit_type, package_size, size_value, size_unit, brand_id = row
    probe = SilverItem(id="", chain_id="", raw_string="", category_id="", unit_type=unit_type,
                       size_value=size_value, size_unit=size_unit, package_size=package_size,
                       brand_id=None, brand_raw=None, sale_type="")
    # compare against the rows already in the product too, not just its own
    # columns: an unbranded, sizeless gold product ("Маргарин универзален")
    # otherwise took Dijamant, Bords Eve and Italijano in later requests
    # (2026-09-30)
    with conn.cursor() as cur:
        cur.execute(
            """select s.unit_type, s.package_size, s.size_value, s.size_unit, s.brand_id::text,
                      s.chain_id::text, s.raw_string, s.category_id::text, """ + _PRICE_SQL.format(s="s") + """
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               where l.gold_product_id = %s""",
            (gold_id,),
        )
        members = [SilverItem(id="", chain_id=ch, raw_string=raw, category_id=cat or "", unit_type=ut, size_value=sv,
                              size_unit=su, package_size=ps, brand_id=b, brand_raw=None, sale_type="",
                              price=float(pr) if pr is not None else None)
                   for ut, ps, sv, su, b, ch, raw, cat, pr in cur.fetchall()]
    # a chain already in the product only joins again with the same listing
    if any(m.chain_id == i.chain_id and not _same_listing(m.raw_string, i.raw_string) for m in members for i in items):
        return False
    if len(set(_size_keys([*(members or [probe]), *items]))) > 1:
        return False
    families = {_family(i.brand_id) for i in (*items, *members) if i.brand_id} | ({_family(brand_id)} if brand_id else set())
    if len(families) > 1:
        return False
    if _store_brand_conflict([*members, *items]):
        return False
    # a set never joins the plain product, nor the other way (sets.py)
    if set_conflict([m.raw_string for m in members], [i.raw_string for i in items]):
        return False
    # one department: Samurai straws had taken a Gillette razor (2026-11-05);
    # multi-chain-merge blocks on it, the sync path didn't check it
    if not _DEPARTMENT:
        load_departments(conn)
    depts = {_department(i.category_id) for i in (*members, *items) if i.category_id}
    if len(depts) > 1:
        return False
    if _price_conflict(members, items):
        return False
    # learned brand lines, and a listing naming no line joining a product
    # whose listings do (variant_guard.line_conflict / names_no_line)
    if any(_lines_conflict(m, i) for m in members for i in items):
        return False
    if any(_missing_line(i, members) for i in items):
        return False
    # across chains: two brands neither listing names, and conflicting variant
    # words (грашок vs грав), are different products (variant_guard)
    return not any(variant_guard.brands_conflict(_listing(m), _listing(i)) or
                   variant_guard.variant_conflict(m.raw_string, i.raw_string) for m in members for i in items)


def link_member(conn, gold_product_id: str, silver_product_id: str, confidence: float, source: str = "auto") -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            insert into silver_products_gold_product (gold_product_id, silver_product_id, confidence, source)
            values (%s, %s, %s, %s)
            on conflict (silver_product_id) do nothing
            """,
            (gold_product_id, silver_product_id, confidence, source),
        )


def apply_group(
    conn, group: list[Block], clusters: list[Cluster], candidates: list[ExistingGoldProduct] | None = None
) -> tuple[int, int, list[SilverItem]]:
    """Returns (gold_products_created, members_linked, uncovered_items).
    `candidates` is the set of existing gold ids shown in this prompt; any
    other id the model returns (e.g. a truncated UUID) counts as no match
    instead of crashing the request."""
    valid_candidate_ids = {c.id for c in candidates} if candidates is not None else None
    by_raw_string: dict[str, list[SilverItem]] = defaultdict(list)
    for block in group:
        for item in block.items:
            by_raw_string[_bs_key(item.raw_string)].append(item)
    covered: set[str] = set()

    created = linked = 0
    for cluster in clusters:
        member_items = [i for m in cluster.members for i in by_raw_string.get(_bs_key(m), [])]
        if not member_items:
            continue  # model echoed a string that wasn't in the input — skip, don't guess
        covered.update(_bs_key(m) for m in cluster.members)

        existing_id = cluster.existing_gold_product_id
        if existing_id and valid_candidate_ids is not None and existing_id not in valid_candidate_ids:
            print(f"  ignoring hallucinated existing_gold_product_id {existing_id!r} (not in candidates shown) — creating new instead")
            existing_id = None

        # the model's cluster is only a proposal: split it into groups that can
        # really be one product. The largest keeps the model's name; the
        # existing-product match goes to whichever group fits it.
        parts = compatible_groups(member_items)
        match_idx = None
        if existing_id:
            match_idx = next((k for k, p in enumerate(parts) if _fits_existing(conn, existing_id, p)), None)
            if match_idx is None:
                print(f"  refusing existing match {existing_id}: size/brand differ — creating new instead")
        for n, part in enumerate(parts):
            if n == 0:
                part_cluster = cluster
            else:
                part_cluster = Cluster(canonical_name=part[0].raw_string, canonical_name_en=None,
                                       existing_gold_product_id=None, ambiguous=True,
                                       members=[i.raw_string for i in part])
            if n == match_idx:
                gold_product_id = existing_id
                confidence = 0.95
            else:
                gold_product_id = create_gold_product(conn, part_cluster, part)
                created += 1
                confidence = 0.6 if (part_cluster.ambiguous or n > 0) else 0.9
            for item in part:
                link_member(conn, gold_product_id, item.id, confidence)
                linked += 1

    uncovered = [item for raw, items in by_raw_string.items() if raw not in covered for item in items]
    return created, linked, uncovered


# confidence for the last-resort fallback — deliberately well under a real
# LLM-clustered match's 0.9/0.95, same value llm_match.py's own blind-create
# uses. Never silently presented as a confident match — this confidence
# value IS the flag a future consolidation-style pass would filter on.
BLIND_CREATE_CONFIDENCE = 0.4


def retry_uncovered(conn, caller, items: list[SilverItem]) -> tuple[int, int, list[SilverItem]]:
    """One retry pass on items no cluster covered in the first attempt —
    re-blocked from scratch (an item mis-dropped once isn't necessarily
    dropped the same way on a fresh request). Returns
    (created, linked, still_uncovered)."""
    blocks = split_large_blocks(build_blocks(items))
    groups = group_blocks(blocks)
    created = linked = 0
    still_uncovered: list[SilverItem] = []
    for group in groups:
        candidates: list[ExistingGoldProduct] = []
        for block in group:
            candidates.extend(existing_candidates(conn, block))
        candidates = list({c.id: c for c in candidates}.values())
        candidates = trim_existing(group, candidates)
        prompt = build_prompt(group, candidates)
        try:
            clusters = parse_response(caller(prompt, _SYSTEM_PROMPT))
            c, l, u = apply_group(conn, group, clusters, candidates)
        except Exception as e:
            print(f"  retry FAILED for this batch, treating as still-uncovered: {e}")
            conn.rollback()
            still_uncovered.extend(item for block in group for item in block.items)
            continue
        conn.commit()
        created += c
        linked += l
        still_uncovered.extend(u)
    return created, linked, still_uncovered


def blind_create(conn, items: list[SilverItem]) -> int:
    """Last resort after a retry: each uncovered item gets its own gold
    product at low confidence, so a later pass knows to double-check it."""
    n = 0
    for item in items:
        gold_id = create_gold_product(
            conn,
            Cluster(canonical_name=item.raw_string, canonical_name_en=None, existing_gold_product_id=None, ambiguous=True, members=[item.raw_string]),
            [item],
        )
        link_member(conn, gold_id, item.id, BLIND_CREATE_CONFIDENCE)
        n += 1
    return n


def drop_foreign_store_brands(conn) -> int:
    """A store brand is sold at its own chain only. A brand alias can't know
    that ("VITA" is KAM's Вита and also Spar's "JUNIOR VITA" crayons), so
    clear it from other chains' listings before they reach gold. One
    statement covers every path that sets a brand (silver build, backfills,
    offline import)."""
    n = conn.execute(
        """update silver_products s set brand_id = null, brand_status = 'undetermined'
           from brands b where b.id = s.brand_id and b.private_label_chain_id is not null
             and s.chain_id <> b.private_label_chain_id""").rowcount
    conn.commit()
    return n


def sync(provider: str, like: str | None = None, limit: int | None = None, dry_run: bool = False,
         chains: list[str] | None = None) -> None:
    caller = _LOCAL_PROVIDERS[provider]
    with db.connect() as conn:
        if not dry_run and (n := drop_foreign_store_brands(conn)):
            print(f"cleared a store brand from {n} other-chain listing(s)")
        load_brand_families(conn)
        load_departments(conn)  # price_guard needs the non-food departments
        items = unmatched_silver_products(conn, like, limit, chains)
        print(f"{len(items)} silver_products row(s) with a category, not yet gold-matched"
              + (f" ({', '.join(chains)})" if chains else ""))
        if not items:
            return

        blocks = split_large_blocks(build_blocks(items))
        print(f"grouped into {len(blocks)} block(s)")
        groups = group_blocks(blocks)
        print(f"-> {len(groups)} request(s)")

        total_created = total_linked = consecutive_failures = consecutive_quota = 0
        aborted = False
        all_uncovered: list[SilverItem] = []
        for i, group in enumerate(groups):
            candidates: list[ExistingGoldProduct] = []
            for block in group:
                candidates.extend(existing_candidates(conn, block))
            # dedupe by id (a block can share its bucket with itself trivially, but
            # multiple blocks in one group could each surface the same candidate)
            candidates = list({c.id: c for c in candidates}.values())
            candidates = trim_existing(group, candidates)
            prompt = build_prompt(group, candidates)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({sum(len(b.items) for b in group)} items) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({sum(len(b.items) for b in group)} items) -> {provider}...", flush=True)
            try:
                clusters = parse_response(caller(prompt, _SYSTEM_PROMPT))
                created, linked, uncovered = apply_group(conn, group, clusters, candidates)
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                consecutive_quota = consecutive_quota + 1 if "429" in str(e) else 0
                if consecutive_failures >= 5 or consecutive_quota >= 2:
                    why = "daily quota exhausted (429)" if consecutive_quota >= 2 else "5 consecutive failures"
                    print(f"{why} — aborting rest of the run ({len(groups) - i - 1} requests left unprocessed, safe to resume later)")
                    aborted = True
                    break
                continue
            consecutive_failures = consecutive_quota = 0
            conn.commit()

            total_created += created
            total_linked += linked
            all_uncovered.extend(uncovered)

        total_blind = 0
        # after an abort (quota gone, API down) the retry would fail too and
        # every uncovered item would be blind-created at 0.4 — leave them
        # unmatched instead; the next run picks them up
        if aborted and all_uncovered:
            print(f"leaving {len(all_uncovered)} uncovered item(s) unmatched for the next run (run aborted)")
        elif not dry_run and all_uncovered:
            print(f"retrying {len(all_uncovered)} item(s) not covered on the first pass...", flush=True)
            r_created, r_linked, still_uncovered = retry_uncovered(conn, caller, all_uncovered)
            total_created += r_created
            total_linked += r_linked
            if still_uncovered:
                print(
                    f"blind-creating {len(still_uncovered)} item(s) still uncovered after retry "
                    f"(confidence {BLIND_CREATE_CONFIDENCE}, flagged for later review)"
                )
                total_blind = blind_create(conn, still_uncovered)
                conn.commit()

        if not dry_run:
            print(
                f"done — {total_created} gold product(s) created, {total_linked} member(s) linked "
                f"(LLM-matched), {total_blind} blind-created (low confidence, still every item represented)"
            )


# --------------------------------------------------------- cross-chain merge


def single_chain_gold_products(conn, like: str | None = None) -> list[tuple]:
    """(id, canonical_name, canonical_name_en, category_id, unit_type,
    size_value, package_size, brand_id) for every in-scope gold product
    backed by exactly one chain: the cross-chain-merge candidates. brand_id
    is last so positional unpacking elsewhere keeps working."""
    sql = """
        select gp.id::text, gp.canonical_name, gp.canonical_name_en, gp.category_id::text,
               gp.unit_type, gp.size_value, gp.package_size, gp.brand_id::text
        from gold_products gp
        where (
            select count(distinct sp.chain_id)
            from silver_products_gold_product m
            join silver_products sp on sp.id = m.silver_product_id
            where m.gold_product_id = gp.id
        ) = 1
          -- food-comparison scope (2026-09-24): never merge non-food
          -- (clothing, toys, office, kitchenware, ...) — see
          -- categorize.OUT_OF_SCOPE_MAIN_CATEGORIES
          and not exists (
            select 1 from categories c
            where c.id = gp.category_id and coalesce(c.parent_id, c.id)::text = any(%s)
          )
    """
    params: list = [list(out_of_scope_main_ids(conn))]
    if like:
        sql += " and gp.canonical_name ilike %s"
        params.append(f"%{like}%")
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def group_merge_candidates(
    rows: list[tuple], require_brand: bool = False, brand_key=None, category_key=None, sizeless_as_kg: bool = False
) -> list[list[tuple]]:
    """Blocks by category/unit/size/pack. require_brand=True also blocks by
    brand (dropping brandless rows); same-brand pairs still need the model's
    variant judgment (Activia flavors, Megle fat %). Rows may carry extra
    trailing columns; brand_key maps a brand_id to what the block compares
    (multi-chain-merge passes _family), category_key a category_id
    (multi-chain-merge passes _department)."""
    groups: dict[tuple, list[tuple]] = defaultdict(list)
    for row in rows:
        category_id, unit_type, size_value, package_size, brand_id = row[3:8]
        if require_brand and brand_id is None:
            continue
        if sizeless_as_kg and brand_id is None and size_value is None and unit_type is None:
            unit_type, size_value, package_size = _KG_KEY[0], _KG_KEY[2], _KG_KEY[1]  # see _size_key
        key = (category_key(category_id) if category_key else category_id, unit_type, float(size_value) if size_value is not None else None, package_size)
        if require_brand:
            key = (*key, brand_key(brand_id) if brand_key else brand_id)
        groups[key].append(row)
    return [g for g in groups.values() if len(g) >= 2]


_MERGE_SYSTEM_PROMPT = """\
You review lists of EXISTING gold products from a Macedonian retail \
matching pipeline. The input is organized into numbered SECTIONs — every \
product within a SECTION shares the same department (main category; \
chains may file the same product under different subcategories of it), \
unit type, size, and pack count (they were grouped together for that reason), and each \
currently has listings from only ONE supermarket chain (matched \
independently, possibly in different runs, so genuine cross-chain \
duplicates never got the chance to be compared against each other until \
now). SECTIONs are otherwise unrelated to each other — a different SECTION \
can hold a completely different product category, size, or pack count — so \
NEVER propose a merge between products in two different SECTIONs, only \
within the same SECTION.

Your job: within each SECTION, find products that are actually the SAME \
real-world product — same brand, same specific variety/flavor, not just \
the same category/size — just discovered separately in different chains' \
data. Group those together. A DIFFERENT brand or variety (e.g. "Gala \
apples" vs "Granny Smith apples", even at the same size) is NOT a match, \
even if the names look superficially similar — do not merge those. The same \
goes for any variant: scent, flavor, color or shade, fat %, sparkling vs \
still, size grade, red vs white. A generic unbranded product is not the \
same as a branded one.

Respond with ONLY a JSON object, no prose, matching this shape:
{"merges": [{"keep_id": "<one product id to keep>", \
"merge_ids": ["<other product ids that are the same product, same SECTION only>", ...]}]}
Only include an entry when you found a genuine cross-chain duplicate (2+ \
product ids that are really the same product) — omit any product with no \
match in this list entirely.
"""


def build_merge_prompt(sections: list[list[tuple]]) -> str:
    lines = []
    for section_num, group in enumerate(sections, start=1):
        lines.append(f"SECTION {section_num}:")
        for product_id, name, name_en, *_ in group:
            lines.append(f'id="{product_id}" name={name!r} name_en={name_en!r}')
        lines.append("")
    return "\n".join(lines)


def pack_merge_groups(
    groups: list[list[tuple]],
    max_items: int = MERGE_ITEMS_PER_REQUEST,
    max_chars: int = MAX_GROUP_CHARS,
    max_sections: int = MAX_SECTIONS_PER_GROUP,
) -> list[list[list[tuple]]]:
    """Bin-pack small groups into requests, one SECTION each (never merging
    group contents). The free tiers limit requests per day, not tokens, so
    one request per 2-4-product group wasted most of the budget."""
    requests: list[list[list[tuple]]] = []
    current: list[list[tuple]] = []
    current_items = current_chars = 0
    for group in groups:
        if len(group) > max_items:
            if current:
                requests.append(current)
                current, current_items, current_chars = [], 0, 0
            for i in range(0, len(group), max_items):
                requests.append([group[i : i + max_items]])
            continue
        group_chars = sum(len(name) + 60 for _, name, *_ in group)
        if current and (
            current_items + len(group) > max_items
            or current_chars + group_chars > max_chars
            or len(current) >= max_sections
        ):
            requests.append(current)
            current, current_items, current_chars = [], 0, 0
        current.append(group)
        current_items += len(group)
        current_chars += group_chars
    if current:
        requests.append(current)
    return requests


CHECKED_SECTIONS_DIR = Path(__file__).resolve().parents[2] / "data" / "gold_merge_checked"


def section_key(build_prompt, section: list[tuple]) -> str:
    """A section's identity is the exact prompt text the model saw for it, so
    any change (a product added, merged away, renamed, or a new chain listing)
    makes it a new section that gets asked again."""
    return hashlib.sha1(build_prompt([section]).encode()).hexdigest()


def load_checked_sections(pass_name: str) -> set[str]:
    path = CHECKED_SECTIONS_DIR / f"{pass_name}.txt"
    return set(path.read_text().split()) if path.exists() else set()


def record_checked_sections(pass_name: str, keys: list[str]) -> None:
    CHECKED_SECTIONS_DIR.mkdir(parents=True, exist_ok=True)
    with open(CHECKED_SECTIONS_DIR / f"{pass_name}.txt", "a") as f:
        f.write("".join(k + "\n" for k in keys))


def unchecked_sections(
    groups: list[list[tuple]], build_prompt, checked: set[str], max_items: int = MERGE_ITEMS_PER_REQUEST
) -> tuple[list[list[tuple]], int]:
    """Slices groups into sections of at most max_items (rows sorted by id so
    the slices are stable between runs) and drops the sections already
    answered. Without this the daily merge passes re-asked the same first
    ~430 requests every day and never reached the rest of the backlog.
    Returns (sections to ask, count skipped)."""
    sections = []
    for group in groups:
        group = sorted(group, key=lambda r: r[0])
        sections.extend(group[i : i + max_items] for i in range(0, len(group), max_items))
    fresh = [s for s in sections if section_key(build_prompt, s) not in checked]
    return fresh, len(sections) - len(fresh)


def parse_merge_response(text: str) -> list[tuple[str, list[str]]]:
    text = _strip_fence(text)
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}...") from e
    return [(m["keep_id"], m["merge_ids"]) for m in payload["merges"]]


def majority_category(member_categories: list[str | None], current: str | None = None) -> str | None:
    """Most common non-NULL category; on a tie the current one if it's among
    the leaders, else the smallest id (stable between runs)."""
    counts = Counter(c for c in member_categories if c)
    if not counts:
        return None
    top = max(counts.values())
    leaders = sorted(c for c, n in counts.items() if n == top)
    return current if current in leaders else leaders[0]


def recompute_gold_attributes(conn, gold_product_id: str) -> None:
    """Re-derive category_id and brand_id from the current members. Brand is
    set only when every member with one agrees. Category is the members'
    most common one (ties keep the gold product's current category):
    multi-chain-merge blocks by department, so members can sit in sibling
    subcategories, and "only when all agree" left such a gold product with
    no category. Called after a merge, which can bring in a member with a
    value the keeper never had."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select sp.category_id::text, sp.brand_id::text, gp.category_id::text
            from silver_products_gold_product m
            join silver_products sp on sp.id = m.silver_product_id
            join gold_products gp on gp.id = m.gold_product_id
            where m.gold_product_id = %s
            """,
            (gold_product_id,),
        )
        rows = cur.fetchall()
        if not rows:
            return
        brands = {r[1] for r in rows if r[1]}
        new_category = majority_category([r[0] for r in rows], current=rows[0][2])
        new_brand = brands.pop() if len(brands) == 1 else None
        cur.execute(
            "update gold_products set category_id = %s, brand_id = %s where id = %s",
            (new_category, new_brand, gold_product_id),
        )


def rejected_pair(conn, a: str, b: str) -> bool:
    """True when a person rejected merging gold products a and b: a reviewed
    gold_merge_candidates row with status 'rejected' holding both. Added
    2026-10-01 after the daily quality report showed the cross-chain merge
    had no memory of reviews: the 113 pairs rejected by hand that day, and
    splits of wrong matches, could be merged straight back the next run."""
    return conn.execute(
        """select 1 from gold_merge_candidates c
           join gold_merge_candidate_members m1 on m1.merge_candidate_id = c.id and m1.gold_product_id = %s
           join gold_merge_candidate_members m2 on m2.merge_candidate_id = c.id and m2.gold_product_id = %s
           where c.status = 'rejected' limit 1""",
        (a, b),
    ).fetchone() is not None


def apply_gold_merge(conn, keep_id: str, merge_ids: list[str]) -> int:
    """Move every member of merge_ids onto keep_id and delete the emptied
    gold products. Re-checks that keep_id and each merge_id still exist (one
    answer can chain merges), then recomputes keep_id's category/brand."""
    with conn.cursor() as cur:
        cur.execute("select 1 from gold_products where id = %s", (keep_id,))
        if not cur.fetchone():
            return 0

    n = 0
    for merge_id in merge_ids:
        if merge_id == keep_id:
            continue
        with conn.cursor() as cur:
            cur.execute("select 1 from gold_products where id = %s", (merge_id,))
            if not cur.fetchone():
                continue
            if rejected_pair(conn, keep_id, merge_id):
                print(f"  refusing merge {merge_id} -> {keep_id}: a person rejected this pair")
                continue
            # same guard as sync (2026-10-01): the merged-in product's rows
            # must fit the keeper — size, brand family, one listing per chain
            cur.execute(
                """select s.chain_id::text, s.raw_string, s.unit_type, s.size_value, s.size_unit, s.package_size, s.brand_id::text,
                          s.category_id::text, """ + _PRICE_SQL.format(s="s") + """
                   from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
                   where l.gold_product_id = %s""",
                (merge_id,),
            )
            incoming = [SilverItem(id="", chain_id=ch, raw_string=raw, category_id=cat or "", unit_type=ut, size_value=sv,
                                   size_unit=su, package_size=ps, brand_id=b, brand_raw=None, sale_type="",
                                   price=float(pr) if pr is not None else None)
                        for ch, raw, ut, sv, su, ps, b, cat, pr in cur.fetchall()]
            if not _fits_existing(conn, keep_id, incoming):
                print(f"  refusing merge {merge_id} -> {keep_id}: size/brand/variant differ")
                continue
            # raw_text-style uniqueness doesn't apply here (silver_product_id
            # is unique per row, not per gold_product), so no conflict-
            # dropping needed the way brand_aliases merges require — just
            # repoint every member.
            cur.execute(
                "update silver_products_gold_product set gold_product_id = %s where gold_product_id = %s",
                (keep_id, merge_id),
            )
            # barcodes follow their product (gold_product_barcodes, 2026-11-05)
            cur.execute("update gold_product_barcodes set gold_product_id = %s where gold_product_id = %s", (keep_id, merge_id))
            cur.execute("update barcode_sightings set gold_product_id = %s where gold_product_id = %s", (keep_id, merge_id))
            # label data named by product (0098), unless the keeper has that source's
            cur.execute(
                """delete from product_label_data f where f.gold_product_id = %s and exists (
                     select 1 from product_label_data k where k.gold_product_id = %s and k.source = f.source)""",
                (merge_id, keep_id),
            )
            cur.execute("update product_label_data set gold_product_id = %s where gold_product_id = %s", (keep_id, merge_id))
            # pack contents (0101): the merged product's lines, and lines naming it as an item
            cur.execute("update gold_pack_items set pack_gold_product_id = %s where pack_gold_product_id = %s", (keep_id, merge_id))
            cur.execute(
                """update gold_pack_items set item_gold_product_id = case when pack_gold_product_id = %s then null else %s::uuid end
                   where item_gold_product_id = %s""",
                (keep_id, keep_id, merge_id),
            )
            move_gold_images(cur, merge_id, keep_id)  # images too (gold_product_images cascades on delete)
            move_collection_products(cur, merge_id, keep_id)
            # a released product stays live when merged into a pending one
            cur.execute(
                """update gold_products k set status = 'released', release_blockers = null,
                     released_at = coalesce(k.released_at, m.released_at, now())
                   from gold_products m where k.id = %s and m.id = %s and m.status = 'released' and k.status <> 'released'""",
                (keep_id, merge_id),
            )
            cur.execute("select record_list_product_merge(%s, %s)", (merge_id, keep_id))
            cur.execute("delete from gold_products where id = %s", (merge_id,))
        n += 1
    if n:
        recompute_gold_attributes(conn, keep_id)
    return n


def groups_with_unbranded(groups: list[list[tuple]]) -> list[list[tuple]]:
    """cross-chain-merge only sends blocks holding at least one product with
    no brand (row[7]); the branded rest of the block stays in, since an
    unbranded listing's match may be a branded one. Every branded pair is
    already multi-chain-merge's (it covers single-chain products too, blocked
    by brand family, and shows every raw listing), so asking both passes
    spent Gemini twice: 167 of 185 cross-chain merges on 2026-10-09 were
    same-brand-family pairs; a full cycle drops from ~1,341 requests to ~753.
    Two brand rows for one real brand are a brand fix, not this pass's job."""
    return [g for g in groups if any(r[7] is None for r in g)]


def cross_chain_merge(
    provider: str, like: str | None = None, dry_run: bool = False, brand_only: bool = False, recheck: bool = False
) -> None:
    caller = _LOCAL_PROVIDERS[provider]
    with db.connect() as conn:
        load_brand_families(conn)
        rows = single_chain_gold_products(conn, like)
        print(f"{len(rows)} single-chain gold product(s) to check")
        # subcategory, not department: with no brand in the key a department
        # block reached 3,437 products, cut into 30-item sections by id, so
        # two matches almost never shared a section (2026-10-09)
        groups = group_merge_candidates(rows, require_brand=brand_only)
        if not brand_only:
            groups = groups_with_unbranded(groups)
        scope = "same-brand+category/size" if brand_only else "same-category/size, with an unbranded product,"
        print(f"grouped into {len(groups)} {scope} group(s) with 2+ candidates")

        checked = set() if recheck else load_checked_sections("cross-chain-merge")
        fresh, skipped = unchecked_sections(groups, build_merge_prompt, checked)
        requests = pack_merge_groups(fresh)
        print(f"-> {len(requests)} request(s), packed from {len(fresh)} section(s); {skipped} unchanged section(s) already checked")

        total_merged = total_groups_merged = consecutive_failures = 0
        for i, sections in enumerate(requests):
            chunk = [row for group in sections for row in group]
            prompt = build_merge_prompt(sections)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(requests)} ({len(sections)} section(s), {len(chunk)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(requests)} ({len(sections)} section(s), {len(chunk)} products) -> {provider}...", flush=True)
            try:
                merges = parse_merge_response(caller(prompt, _MERGE_SYSTEM_PROMPT))
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(f"5 consecutive failures — aborting rest of the run ({len(requests) - i - 1} requests left unprocessed, safe to resume later)")
                    break
                continue
            consecutive_failures = 0
            record_checked_sections("cross-chain-merge", [section_key(build_merge_prompt, s) for s in sections])

            valid_ids = {row[0] for row in chunk}
            for keep_id, merge_ids in merges:
                filtered_merge_ids = [m for m in merge_ids if m in valid_ids]
                if keep_id not in valid_ids or not filtered_merge_ids:
                    continue
                try:
                    n = apply_gold_merge(conn, keep_id, filtered_merge_ids)
                except Exception as e:
                    print(f"  merge into {keep_id} FAILED, skipping: {e}")
                    conn.rollback()
                    continue
                if n:
                    print(f"  merged {n} gold product(s) into {keep_id}")
                    total_merged += n
                    total_groups_merged += 1
            conn.commit()

        if not dry_run:
            print(f"{total_groups_merged} group(s) merged, {total_merged} gold product(s) consolidated")


# ------------------------------------------------- multi-chain merge (2026-10-01)
#
# cross_chain_merge() only sees single-chain gold products, so once two chains
# share one it can never join a third chain's product, and two partial groups
# never merge. multi_chain_merge() takes every in-scope gold product and merges
# those whose chain sets don't overlap. Judgment, packing, parsing and applying
# are the same functions cross_chain_merge() uses.


MULTI_MERGE_LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def gold_products_with_chains(conn, like: str | None = None) -> list[tuple]:
    """Same 8 leading columns as single_chain_gold_products(), plus
    chains (frozenset of chain ids) and listings (sorted [(chain name, raw
    string)]) — for every in-scope gold product, whatever its chain count."""
    sql = """
        select gp.id::text, gp.canonical_name, gp.canonical_name_en, gp.category_id::text,
               gp.unit_type, gp.size_value, gp.package_size, gp.brand_id::text
        from gold_products gp
        where exists (select 1 from silver_products_gold_product m where m.gold_product_id = gp.id)
          and not exists (
            select 1 from categories c
            where c.id = gp.category_id and coalesce(c.parent_id, c.id)::text = any(%s)
          )
    """
    params: list = [list(out_of_scope_main_ids(conn))]
    if like:
        sql += " and gp.canonical_name ilike %s"
        params.append(f"%{like}%")
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()
        members: dict[str, list[tuple[str, str, str]]] = defaultdict(list)
        cur.execute(
            """select m.gold_product_id::text, sp.chain_id::text, sp.raw_string
               from silver_products_gold_product m join silver_products sp on sp.id = m.silver_product_id
               where m.gold_product_id = any(%s)""",
            ([r[0] for r in rows],),
        )
        for gid, chain_id, raw in cur.fetchall():
            members[gid].append((chain_id, raw))
    out = []
    for row in rows:
        ms = members[row[0]]
        listings = sorted((_CHAIN_NAME.get(c, c), raw) for c, raw in ms)
        out.append((*row, frozenset(c for c, _ in ms), listings))
    return out


def multi_chain_groups(rows: list[tuple]) -> list[list[tuple]]:
    """Blocks branded products by department + unit type + size + package
    size + brand family, and unbranded ones (row[7] NULL) by subcategory +
    unit type + size + package size; then drops every product that has no
    chain-disjoint partner in its block — products sharing a chain are never
    the same listing, so they are never sent to the model together unless
    some other product in the block could pair with them.

    Unbranded products were left out until 2026-10-09, and cross-chain-merge
    only takes single-chain ones, so an unbranded product at two chains was
    never compared again (Gala apples at KAM+Vero never met Spar's)."""
    branded = [r for r in rows if r[7] is not None]
    unbranded = [r for r in rows if r[7] is None]
    blocks = (group_merge_candidates(branded, require_brand=True, brand_key=_family, category_key=_department)
              + group_merge_candidates(unbranded, sizeless_as_kg=True))
    out = []
    for group in blocks:
        kept = [r for r in group if any(not (r[8] & o[8]) for o in group if o is not r)]
        if len(kept) >= 2:
            out.append(kept)
    return out


_MULTI_MERGE_SYSTEM_PROMPT = _MERGE_SYSTEM_PROMPT + """
IMPORTANT, this request differs from the description above: a product may \
already list SEVERAL chains, each shown as "[chain] raw text" with every \
raw string. Propose a merge only when the products' chains do not overlap \
(a chain lists a product once, so two products that both have the same \
chain are different products) and the raw strings of ALL listings show the \
same exact variant.

Loose goods sold by weight (fruit, vegetables, deli cheese and meat) are \
written differently by each chain but are the same product: "КГ", "1КГ", \
"1КГ (Р)", "РЕФУС"/"REFUS" and no unit at all all mean "priced per kg". \
Spelling, singular/plural, Latin vs Cyrillic letters and words like \
"ЕКСТРА", "А КЛАСА" or "УВОЗ" don't make a different product; a different \
variety (Gala vs Granny Smith, cherry vs rose tomato), "ОРГАНСКИ" or a \
fixed pack ("ВО МРЕЖА", "ПАКУВАН 2.5") does.
"""


def build_multi_merge_prompt(sections: list[list[tuple]]) -> str:
    lines = []
    for section_num, group in enumerate(sections, start=1):
        lines.append(f"SECTION {section_num}:")
        for row in group:
            lines.append(f'id="{row[0]}" chains={len(row[8])}')
            lines.extend(f"  [{chain}] {raw!r}" for chain, raw in row[9])
        lines.append("")
    return "\n".join(lines)


def _gold_chains(conn, gold_id: str) -> set[str]:
    return {r[0] for r in conn.execute(
        """select distinct sp.chain_id::text from silver_products_gold_product m
           join silver_products sp on sp.id = m.silver_product_id where m.gold_product_id = %s""",
        (gold_id,),
    )}


def _gold_listings(conn, gold_id: str) -> list[list[str]]:
    return [[_CHAIN_NAME.get(r[0], r[0]), r[1]] for r in conn.execute(
        """select sp.chain_id::text, sp.raw_string from silver_products_gold_product m
           join silver_products sp on sp.id = m.silver_product_id where m.gold_product_id = %s
           order by 1, 2""",
        (gold_id,),
    )]


def _names_differ(conn, a: str, b: str) -> bool:
    """variant_guard.names_differ over two gold products' listings."""
    listings: dict[str, list[str]] = {a: [], b: []}
    brands: set[str] = set()
    for gid, raw, brand in conn.execute(
            """select l.gold_product_id::text, s.raw_string, s.brand_id::text
               from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
               where l.gold_product_id = any(%s::uuid[])""", ([a, b],)):
        listings[gid].append(raw)
        if brand:
            brands.add(brand)
    return variant_guard.names_differ(listings[a], listings[b], _brand_words(*(_Brand(i) for i in brands)))


def queue_for_person(conn, keep_id: str, merge_id: str) -> None:
    """A pair the model would merge but whose names differ waits in the admin
    panel (To review -> Duplicates), once, unless a person already rejected it."""
    seen = conn.execute(
        """select 1 from gold_merge_candidates c
           where c.status in ('pending', 'rejected')
             and exists (select 1 from gold_merge_candidate_members m where m.merge_candidate_id = c.id and m.gold_product_id = %s)
             and exists (select 1 from gold_merge_candidate_members m where m.merge_candidate_id = c.id and m.gold_product_id = %s)
           limit 1""", (keep_id, merge_id)).fetchone()
    if seen:
        return
    cid = conn.execute(
        """insert into gold_merge_candidates (source, status, reasoning)
           values ('fuzzy_suggestion', 'pending', 'nightly merge: each side names something the other does not') returning id"""
    ).fetchone()[0]
    for gid in (keep_id, merge_id):
        conn.execute("insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)", (cid, gid))


def apply_multi_chain_merge(conn, keep_id: str, merge_ids: list[str], log: list[dict] | None = None) -> int:
    """The keeper is the product with the most chains, whichever the model
    named. Only products whose chains don't overlap the keeper's (or each
    other's) are passed on, read fresh from the database since earlier
    merges in the same request change them; apply_gold_merge() then still
    applies the rejected-pair and size/brand/variant guards. A product whose
    names differ from the keeper's (_names_differ) waits for a person instead."""
    ids = list(dict.fromkeys([keep_id, *merge_ids]))
    chains = {i: _gold_chains(conn, i) for i in ids}
    ids = [i for i in ids if chains[i]]
    if len(ids) < 2:
        return 0
    ids.sort(key=lambda i: -len(chains[i]))  # stable: the model's keeper wins ties
    keeper, union, picked = ids[0], set(chains[ids[0]]), []
    for i in ids[1:]:
        if chains[i] & union:
            continue
        union |= chains[i]
        picked.append(i)
    if not picked:
        return 0
    before = {i: _gold_listings(conn, i) for i in [keeper, *picked]}
    done = []
    for i in picked:
        # judged against the keeper as it is now: a product merged a moment ago may share the words
        if _names_differ(conn, keeper, i):
            print(f"  waiting for a person {i} -> {keeper}: the names differ")
            queue_for_person(conn, keeper, i)
        elif apply_gold_merge(conn, keeper, [i]):
            done.append(i)
    if done and log is not None:
        log.append({"keep_id": keeper, "merged_ids": done,
                    "before": {i: before[i] for i in [keeper, *done]},
                    "after": _gold_listings(conn, keeper)})
    return len(done)


def multi_chain_merge(
    provider: str, like: str | None = None, limit: int | None = None, dry_run: bool = False, recheck: bool = False
) -> None:
    from datetime import datetime, timezone

    caller = _LOCAL_PROVIDERS[provider]
    with db.connect() as conn:
        load_brand_families(conn)
        load_departments(conn)
        rows = gold_products_with_chains(conn, like)
        print(f"{len(rows)} in-scope gold product(s)")
        groups = multi_chain_groups(rows)
        print(f"grouped into {len(groups)} brand-family+department/size or unbranded category/size group(s) with chain-disjoint candidates")
        checked = set() if recheck else load_checked_sections("multi-chain-merge")
        fresh, skipped = unchecked_sections(groups, build_multi_merge_prompt, checked)
        requests = pack_merge_groups(fresh)
        if limit is not None:
            requests = requests[:limit]
        print(f"-> {len(requests)} request(s); {skipped} unchanged section(s) already checked")

        log: list[dict] = []
        total_merged = total_groups_merged = consecutive_failures = consecutive_quota = 0
        try:
            for i, sections in enumerate(requests):
                chunk = [row for group in sections for row in group]
                prompt = build_multi_merge_prompt(sections)
                if dry_run:
                    print(f"\n--- request {i + 1}/{len(requests)} ({len(sections)} section(s), {len(chunk)} products) ---")
                    if i < 3:
                        print(prompt)
                    continue

                print(f"request {i + 1}/{len(requests)} ({len(sections)} section(s), {len(chunk)} products) -> {provider}...", flush=True)
                try:
                    merges = parse_merge_response(caller(prompt, _MULTI_MERGE_SYSTEM_PROMPT))
                except Exception as e:
                    print(f"  FAILED, skipping this request: {e}")
                    consecutive_failures += 1
                    consecutive_quota = consecutive_quota + 1 if "429" in str(e) else 0
                    if consecutive_failures >= 5 or consecutive_quota >= 2:
                        why = "daily quota exhausted (429)" if consecutive_quota >= 2 else "5 consecutive failures"
                        print(f"{why} — aborting rest of the run ({len(requests) - i - 1} requests left unprocessed, safe to resume later)")
                        break
                    continue
                consecutive_failures = consecutive_quota = 0
                record_checked_sections("multi-chain-merge", [section_key(build_multi_merge_prompt, s) for s in sections])

                sections_of = {row[0]: n for n, group in enumerate(sections) for row in group}
                for keep_id, merge_ids in merges:
                    # same SECTION only, and only ids this request showed
                    filtered = [m for m in merge_ids if m in sections_of and sections_of.get(keep_id) == sections_of[m]]
                    if not filtered:
                        continue
                    try:
                        n = apply_multi_chain_merge(conn, keep_id, filtered, log)
                    except Exception as e:
                        print(f"  merge into {keep_id} FAILED, skipping: {e}")
                        conn.rollback()
                        continue
                    if n:
                        print(f"  merged {n} gold product(s) into {keep_id}")
                        total_merged += n
                        total_groups_merged += 1
                conn.commit()
        finally:
            if log:
                out = MULTI_MERGE_LOG_DIR / f"multi_chain_merge_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
                out.parent.mkdir(parents=True, exist_ok=True)
                out.write_text(json.dumps(log, ensure_ascii=False, indent=2))
                print(f"log: {out}")

        if not dry_run:
            print(f"{total_groups_merged} group(s) merged, {total_merged} gold product(s) consolidated")


RECHECK_LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def record_rejected_pair(conn, a: str, b: str) -> None:
    """A split is a person-grade decision: remember it so apply_gold_merge()
    never re-merges the pair (see rejected_pair)."""
    cid = conn.execute("insert into gold_merge_candidates (source, status) values ('manual', 'rejected') returning id").fetchone()[0]
    for g in (a, b):
        conn.execute("insert into gold_merge_candidate_members (merge_candidate_id, gold_product_id) values (%s, %s)", (cid, g))


def recheck_merges(conn, apply: bool = False, only: dict[str, dict] | None = None) -> list[dict]:
    """Retro-check of existing multi-chain gold products against the
    cross-chain rules (brand lines, variant words): listings that fail are
    split into their own gold products, each split recorded as a rejected
    pair. Skips what a person approved — approved merge candidates and gold
    products marked ok in quality_reviews — and never moves a manual link
    (a person's, or a barcode-confirmed one) out of its product. `only`: gold id -> the plan a
    person reviewed ({"keep": [...], "split": [{"listings": [...]}]}); just
    those are split, and only while today's plan still matches the reviewed
    one. Returns the plan/log; commits only on apply."""
    rows = conn.execute(
        """select l.gold_product_id::text, s.id::text, s.chain_id::text, s.raw_string, s.brand_id::text,
                  s.unit_type, s.size_value, s.size_unit, s.package_size, ch.name, s.canonical_name, l.source
           from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
           join chains ch on ch.id = s.chain_id
           where l.gold_product_id in (select l2.gold_product_id from silver_products_gold_product l2
                                       join silver_products s2 on s2.id = l2.silver_product_id
                                       group by 1 having count(distinct s2.chain_id) > 1)
             and l.gold_product_id not in (select keeper_gold_product_id from gold_merge_candidates
                                           where status = 'approved' and keeper_gold_product_id is not null)
             and l.gold_product_id not in (select product_id from quality_reviews where layer = 'gold' and verdict = 'ok')
           order by l.gold_product_id, l.created_at, s.id""").fetchall()
    by_gold: dict[str, list[tuple]] = defaultdict(list)
    for r in rows:
        by_gold[r[0]].append(r)
    load_brand_families(conn)
    log: list[dict] = []
    for gold_id, ms in by_gold.items():
        if only is not None and gold_id not in only:
            continue
        items = [SilverItem(id=m[1], chain_id=m[2], raw_string=m[3], category_id="", unit_type=m[5], size_value=m[6],
                            size_unit=m[7], package_size=m[8], brand_id=m[4], brand_raw=None, sale_type="") for m in ms]
        parts = _split_cross_chain(items)
        if len(parts) < 2:
            continue
        # a link a person set, or one its barcode confirms, never moves out
        manual = {m[1] for m in ms if m[11] == "manual"}
        if any(i.id in manual for part in parts[1:] for i in part):
            continue
        chain_name = {m[1]: m[9] for m in ms}
        if only is not None:
            seen = (sorted(f"{chain_name[i.id]}: {i.raw_string}" for i in parts[0]),
                    sorted(sorted(f"{chain_name[i.id]}: {i.raw_string}" for i in p) for p in parts[1:]))
            want = (sorted(only[gold_id]["keep"]), sorted(sorted(p["listings"]) for p in only[gold_id]["split"]))
            if seen != want:
                continue  # the listings changed since the review
        entry = {"gold_product_id": gold_id, "keep": [f"{chain_name[i.id]}: {i.raw_string}" for i in parts[0]], "split": []}
        for part in parts[1:]:
            new_id = None
            if apply:
                new_id = conn.execute(
                    """insert into gold_products (brand_id, category_id, size_value, size_unit, unit_type, package_size,
                                                  sale_type, canonical_name)
                       select %s, category_id, size_value, size_unit, unit_type, package_size, sale_type, %s
                       from gold_products where id = %s returning id::text""",
                    (None, next(m[10] for m in ms if m[1] == part[0].id), gold_id),
                ).fetchone()[0]
                conn.execute("update silver_products_gold_product set gold_product_id = %s, source = 'manual' where silver_product_id = any(%s::uuid[])",
                             (new_id, [i.id for i in part]))
                record_rejected_pair(conn, gold_id, new_id)
                recompute_gold_attributes(conn, new_id)
                fill_gold_english(conn, [new_id])
            entry["split"].append({"new_gold_product_id": new_id, "listings": [f"{chain_name[i.id]}: {i.raw_string}" for i in part]})
        if apply:
            recompute_gold_attributes(conn, gold_id)
        log.append(entry)
    if apply:
        conn.commit()
    return log


def recheck_merges_cli(apply: bool) -> None:
    from datetime import datetime, timezone

    with db.connect() as conn:
        log = recheck_merges(conn, apply)
    n = sum(len(e["split"]) for e in log)
    print(f"{len(log)} gold product(s) fail the cross-chain rules, {n} listing group(s) {'split off' if apply else 'would be split off'}")
    for e in log[:20]:
        print("  KEEP:", " ¦ ".join(e["keep"])[:160])
        for sp in e["split"]:
            print("   NEW:", " ¦ ".join(sp["listings"])[:160])
    RECHECK_LOG_DIR.mkdir(parents=True, exist_ok=True)
    out = RECHECK_LOG_DIR / f"recheck_merges_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
    out.write_text(json.dumps({"applied": apply, "products": log}, ensure_ascii=False, indent=2))
    print(f"log: {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    p_sync = sub.add_parser("sync", help="cluster not-yet-gold-matched silver_products rows")
    p_sync.add_argument("--provider", choices=sorted(_LOCAL_PROVIDERS), default="gemini")
    p_sync.add_argument("--like", help="only rows whose raw_string matches this (ILIKE)")
    p_sync.add_argument("--limit", type=int, help="only process this many rows")
    p_sync.add_argument("--dry-run", action="store_true")
    p_sync.add_argument("--chains", help="only these chains' rows, comma-separated (chain_pipeline.py's per-chain sync)")

    p_merge = sub.add_parser("cross-chain-merge", help="retroactively merge single-chain gold products discovered separately")
    p_merge.add_argument("--provider", choices=sorted(_LOCAL_PROVIDERS), default="gemini")
    p_merge.add_argument("--like", help="only gold products whose canonical_name matches this (ILIKE)")
    p_merge.add_argument("--dry-run", action="store_true")
    p_merge.add_argument(
        "--brand-only",
        action="store_true",
        help="scope to groups that also share brand_id — a smaller, higher-precision subset of the full backlog, cheap to run first",
    )
    p_merge.add_argument("--recheck", action="store_true", help="also re-ask sections already answered and unchanged since")

    p_multi = sub.add_parser("multi-chain-merge", help="merge gold products with non-overlapping chain sets (any chain count)")
    p_multi.add_argument("--provider", choices=sorted(_LOCAL_PROVIDERS), default="gemini")
    p_multi.add_argument("--like", help="only gold products whose canonical_name matches this (ILIKE)")
    p_multi.add_argument("--limit", type=int, help="only send this many requests")
    p_multi.add_argument("--dry-run", action="store_true", help="build the prompts, print a sample, make no calls")
    p_multi.add_argument("--recheck", action="store_true", help="also re-ask sections already answered and unchanged since")

    p_fill = sub.add_parser("fill-english", help="give gold products without an English name one from their silver members")
    p_fill.add_argument("--dry-run", action="store_true")

    p_recheck = sub.add_parser("recheck-merges", help="split existing multi-chain gold products that fail the cross-chain rules")
    p_recheck.add_argument("--dry-run", action="store_true", help="the default: list what would be split")
    p_recheck.add_argument("--apply", action="store_true")

    args = parser.parse_args()
    import run_log  # a run by hand gets a gold run of its own (the Runs page)

    writes = not getattr(args, "dry_run", False) and (args.command != "recheck-merges" or args.apply)
    sync_chains = [c.strip() for c in args.chains.split(",")] if getattr(args, "chains", None) else None
    with run_log.manual_run("gold", enabled=writes, source="chain_sync" if sync_chains else "manual"):
        if args.command == "fill-english":
            fill_gold_english_cli(args.dry_run)
        elif args.command == "recheck-merges":
            recheck_merges_cli(args.apply and not args.dry_run)
        elif args.command == "multi-chain-merge":
            multi_chain_merge(args.provider, args.like, args.limit, args.dry_run, args.recheck)
        elif args.command == "sync":
            sync(args.provider, args.like, args.limit, args.dry_run, sync_chains)
        elif args.command == "cross-chain-merge":
            cross_chain_merge(args.provider, args.like, args.dry_run, args.brand_only, args.recheck)
