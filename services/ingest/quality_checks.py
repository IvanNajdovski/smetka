"""Daily read-only data-quality report for categories, brands, silver and gold.

Catches known catalog problems coming back (every check traces to a bug in
services/ingest/CLAUDE.md) and writes:

  data/logs/quality_<YYYYMMDD>.json  per check: count + up to 20 examples
  data/logs/quality_<YYYYMMDD>.md    one line per check, change vs the most
                                     recent earlier report, grown checks first

No LLM calls, no network, no writes: the connection is put in read-only
mode. A check that fails (a missing table, a renamed out-of-scope
department) is reported as an error and the rest still run. Always exits 0;
it's a report, not a gate. Run daily by run_gold_daily.sh, before the
snapshot.

    uv run python quality_checks.py
    uv run python quality_checks.py --only s20_ungrounded --only g26_price_spread
"""

import argparse
import json
import re
import sys
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timezone
from itertools import combinations
from pathlib import Path
from typing import Callable

from psycopg.rows import dict_row

import db
from price_store import SOLD_AT_COMPARED_STORE
from audit_silver_products import is_grounded
from brand_rules import brand_name_key, is_alias_spelling, is_blocked_brand_name
from build_gold_products import _same_listing
from categorize import out_of_scope_main_ids
from english_name_checks import size_problem, untranslated_words
from find_cross_department import cross_department_pairs
from find_line_splits import line_splits
from normalize import parse_size
from rebuild_silver_names import stale_ids

# --- thresholds -------------------------------------------------------------
# Checked against the db-fixture extract on 2026-10-01; numbers in the
# "quality_checks.py" section of CLAUDE.md.
EXAMPLES_PER_CHECK = 20
# check 1: categories are main -> sub, nothing deeper
MAX_CATEGORY_DEPTH = 2
# check 13: an alias seen as a word in rows of this many OTHER brands is generic
GENERIC_ALIAS_MIN_OTHER_BRANDS = 3
# check 13: an alias this close to its brand's name (after transliteration)
# is just a spelling of it ("Nutela" / "Nutella"), never generic
# check 26: max/min of member chains' prices above this is suspicious. On the
# fixture: >1.5x 366, >2x 99, >2.5x 23, >3x 11 of 4,396 compared products;
# 2x keeps the list readable and still catches deposit-only prices (5 ден
# beer) and catch-all names ("Чадор", "Крпа")
PRICE_SPREAD_MAX_RATIO = 2.0
# check g34: a gold price per kg/l/piece this many times off its category's
# median (same unit), in categories with at least PPU_MIN_PEERS sized gold.
# At 5-20x most hits are real price gaps (luxury cosmetics, sachets, pumpkin
# oil among sunflower oils); from 30x about half are wrong sizes.
# flag_gold_sizes.PRICE_OUTLIER_RATIO uses the same bar.
PPU_OUTLIER_RATIO = 30.0
PPU_MIN_PEERS = 10

LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


@dataclass
class Check:
    key: str
    group: str
    title: str
    fn: Callable
    # tables that must have rows for the check to mean anything (the
    # db-fixture extract has no brands or categories; 0 there would read as
    # "clean")
    needs: tuple[str, ...] = ()


CHECKS: list[Check] = []


def check(key: str, group: str, title: str, needs: tuple[str, ...] = ()):
    def register(fn):
        CHECKS.append(Check(key, group, title, fn, needs))
        return fn
    return register


def _rows(conn, sql: str, params: tuple | list | None = None) -> list[dict]:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def _result(rows: list[dict], count: int | None = None, **extra) -> dict:
    return {"count": len(rows) if count is None else count, "examples": rows[:EXAMPLES_PER_CHECK], **extra}


_CYR = re.compile("[\u0400-\u04ff]")
_LAT = re.compile(r"[a-z]", re.I)


def _is_cyrillic(name: str | None) -> bool:
    """More Cyrillic than Latin letters: "LED сијалици" passes, "Coca-Cola" doesn't."""
    return bool(name) and len(_CYR.findall(name)) > len(_LAT.findall(name))


def _name_key(text: str) -> str:
    """Script- and spelling-insensitive brand key, as in the brand_cleanup/
    CLAUDE.md section: transliterate, then c->k, w->v, x->ks, so "Кока Кола"
    and "Coca-Cola" both become "kokakola"."""
    return brand_name_key(text)


def _words(text: str) -> list[str]:
    """Split before normalizing: "ЧОК.ЖИВОТ" is two words, not "chokzhivot"."""
    return [k for k in (_name_key(w) for w in re.split(r"\W+", text)) if k]


# plural endings plus the feminine singular "а", so Чоколада/Чоколади and
# Сок/Сокови collide. Not "о"/"е": Слатко (jam) and Слатки (sweets) are
# different things, and that one ending is all that tells them apart.
_SINGULAR_ENDINGS = ("ови", "еви", "и", "а")


def _category_key(name: str) -> str:
    """Lowercase, trim, drop one plural/singular ending per word, so
    "Чоколада" and "Чоколади" (or "Сок"/"Сокови") collide."""
    out = []
    for w in name.lower().split():
        for end in _SINGULAR_ENDINGS:
            if w.endswith(end) and len(w) - len(end) >= 3:
                w = w[: -len(end)]
                break
        out.append(w)
    return " ".join(out)


# --- categories ------------------------------------------------------------

@check("c01_category_tree", "categories", "category is its own parent, or tree deeper than 2 levels", needs=("categories",))
def c01_category_tree(conn):
    rows = _rows(conn, """
        with recursive up(id, ancestor, depth, path) as (
            select id, parent_id, 1, array[id] from categories
            union all
            select up.id, c.parent_id, up.depth + 1, up.path || c.id
            from up join categories c on c.id = up.ancestor
            where not c.id = any(up.path) and up.depth <= %s
        )
        select c.id, c.name, c.parent_id,
               case when c.parent_id = c.id then 'own parent'
                    else 'depth ' || max(up.depth) end as problem
        from categories c join up on up.id = c.id
        group by c.id
        having c.parent_id = c.id or max(up.depth) > %s
        order by c.name
    """, (MAX_CATEGORY_DEPTH, MAX_CATEGORY_DEPTH))
    return _result(rows)


@check("c02_category_names", "categories", "category name isn't Cyrillic, or name_en missing", needs=("categories",))
def c02_category_names(conn):
    rows = [r for r in _rows(conn, "select id, name, name_en from categories order by name")
            if not _is_cyrillic(r["name"]) or not (r["name_en"] or "").strip()]
    return _result(rows)


@check("c03_empty_subcategories", "categories", "subcategory with no silver or gold products", needs=("categories",))
def c03_empty_subcategories(conn):
    rows = _rows(conn, """
        select c.id, c.name, p.name as department
        from categories c join categories p on p.id = c.parent_id
        where not exists (select 1 from silver_products s where s.category_id = c.id)
          and not exists (select 1 from gold_products g where g.category_id = c.id)
        order by p.name, c.name
    """)
    return _result(rows)


@check("c04_duplicate_subcategories", "categories", "two subcategories in one department with the same normalized name", needs=("categories",))
def c04_duplicate_subcategories(conn):
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for r in _rows(conn, """
        select c.id, c.name, c.parent_id, p.name as department
        from categories c join categories p on p.id = c.parent_id order by c.name
    """):
        groups[(r["parent_id"], _category_key(r["name"]))].append(r)
    rows = [{"department": g[0]["department"], "key": key,
             "subcategories": [{"id": r["id"], "name": r["name"]} for r in g]}
            for (_, key), g in sorted(groups.items(), key=lambda kv: kv[0][1]) if len(g) > 1]
    return _result(rows)


@check("c05_in_scope_on_department", "categories", "in-scope silver row whose category is a main category", needs=("categories",))
def c05_in_scope_on_department(conn):
    oos = list(out_of_scope_main_ids(conn))
    rows = _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain, c.name as category
        from silver_products s
        join categories c on c.id = s.category_id
        left join chains ch on ch.id = s.chain_id
        where c.parent_id is null and not (c.id::text = any(%s))
        order by ch.slug, s.raw_string
    """, (oos,))
    return _result(rows)


@check("c06_out_of_scope_on_subcategory", "categories", "out-of-scope silver row still on a subcategory", needs=("categories",))
def c06_out_of_scope_on_subcategory(conn):
    oos = list(out_of_scope_main_ids(conn))
    rows = _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain,
               c.name as category, p.name as department
        from silver_products s
        join categories c on c.id = s.category_id
        join categories p on p.id = c.parent_id
        left join chains ch on ch.id = s.chain_id
        where p.id::text = any(%s)
        order by ch.slug, s.raw_string
    """, (oos,))
    return _result(rows)


@check("c07_null_category", "categories", "silver rows with NULL category_id (examples are per chain)")
def c07_null_category(conn):
    rows = _rows(conn, """
        select coalesce(ch.slug, s.chain_id::text) as chain, count(*) as count
        from silver_products s left join chains ch on ch.id = s.chain_id
        where s.category_id is null
        group by 1 order by 2 desc
    """)
    return _result(rows, count=sum(r["count"] for r in rows))


@check("c08_gold_category_mismatch", "categories", "gold category differs from the one all its members share", needs=("categories",))
def c08_gold_category_mismatch(conn):
    oos = list(out_of_scope_main_ids(conn))
    rows = _rows(conn, """
        with m as (
            select l.gold_product_id, count(*) as n, count(s.category_id) as n_set,
                   count(distinct s.category_id) as n_distinct, min(s.category_id::text) as category_id
            from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
            group by 1
        )
        select g.id, g.canonical_name, g.category_id as gold_category_id, gc.name as gold_category,
               m.category_id as members_category_id, mc.name as members_category
        from gold_products g join m on m.gold_product_id = g.id
        left join categories gc on gc.id = g.category_id
        left join categories mc on mc.id = m.category_id::uuid
        where m.n_distinct = 1 and m.n_set = m.n
          and g.category_id is distinct from m.category_id::uuid
          -- out-of-scope silver points at the department; gold built before
          -- the scope decision keeps its subcategory under it (by design)
          and gc.parent_id is distinct from m.category_id::uuid
          -- members on an out-of-scope department whose gold also sits in
          -- an out-of-scope department: never compared, so not worth a
          -- flag. Gold in an IN-scope category stays flagged: that's
          -- non-food showing up in comparisons.
          -- (a gold with no category at all stays flagged)
          and not (mc.parent_id is null
                   and coalesce(coalesce(gc.parent_id, gc.id)::text = any(%s), false))
        order by g.canonical_name
    """, (oos,))
    return _result(rows)


# --- brands ----------------------------------------------------------------

@check("b09_unused_brands", "brands", "brand with no silver and no gold products", needs=("brands",))
def b09_unused_brands(conn):
    rows = _rows(conn, """
        select b.id, b.canonical_name, b.canonical_name_en from brands b
        where not exists (select 1 from silver_products s where s.brand_id = b.id)
          and not exists (select 1 from gold_products g where g.brand_id = b.id)
        order by b.canonical_name
    """)
    return _result(rows)


@check("b10_brand_names", "brands", "brand canonical_name isn't Cyrillic, or canonical_name_en missing", needs=("brands",))
def b10_brand_names(conn):
    # a name with no letters ("48" hand cream, "505" sweets) has no script to check
    rows = [r for r in _rows(conn, "select id, canonical_name, canonical_name_en from brands order by canonical_name")
            if (not _is_cyrillic(r["canonical_name"]) and (_CYR.search(r["canonical_name"] or "") or _LAT.search(r["canonical_name"] or "")))
            or not (r["canonical_name_en"] or "").strip()]
    return _result(rows)


_DISTINCT_BRANDS = Path(__file__).resolve().parent / "data" / "distinct_brands.txt"


def _distinct_brand_pairs() -> set[frozenset]:
    """Pairs a person checked and found to be different brands."""
    if not _DISTINCT_BRANDS.exists():
        return set()
    return {frozenset(p.strip() for p in line.split("|"))
            for line in _DISTINCT_BRANDS.read_text(encoding="utf-8").splitlines()
            if "|" in line and not line.lstrip().startswith("#")}


@check("b11_duplicate_brands", "brands", "brands whose names are equal after transliteration (count = groups)", needs=("brands",))
def b11_duplicate_brands(conn):
    distinct = _distinct_brand_pairs()
    by_key: dict[str, dict] = defaultdict(dict)
    for r in _rows(conn, "select id, canonical_name, canonical_name_en from brands order by canonical_name"):
        for name in (r["canonical_name"], r["canonical_name_en"]):
            if name and _name_key(name):
                by_key[_name_key(name)][r["id"]] = r
    seen: set[frozenset] = set()
    rows = []
    for key, brands in sorted(by_key.items()):
        ids = frozenset(brands)
        if len(ids) > 1 and ids not in seen:
            seen.add(ids)
            names = sorted(b["canonical_name"] for b in brands.values())
            if all(frozenset(pair) in distinct for pair in combinations(names, 2)):
                continue
            rows.append({"key": key, "brands": list(brands.values())})
    return _result(rows)


@check("b12_blocked_brand_names", "brands", "brand named on blocked_brand_names.txt, or 1 character", needs=("brands",))
def b12_blocked_brand_names(conn):
    rows = [r for r in _rows(conn, "select id, canonical_name, canonical_name_en from brands order by canonical_name")
            if is_blocked_brand_name(r["canonical_name"])
            or (r["canonical_name_en"] and is_blocked_brand_name(r["canonical_name_en"]))]
    return _result(rows)


@check("b13_generic_aliases", "brands",
       "alias that isn't a spelling of its brand but is a word in rows of 3+ other brands",
       needs=("brand_aliases",))
def b13_generic_aliases(conn):
    # word -> {(silver row index)}; phrases are checked on the candidate rows
    rows_words: list[tuple[str, list[str]]] = []
    index: dict[str, set[int]] = defaultdict(set)
    for r in _rows(conn, "select brand_id::text as brand_id, raw_string from silver_products where brand_id is not null"):
        words = _words(r["raw_string"])
        rows_words.append((r["brand_id"], words))
        for w in set(words):
            index[w].add(len(rows_words) - 1)

    out = []
    for a in _rows(conn, """
        select a.id, a.raw_text, a.brand_id::text as brand_id, b.canonical_name, b.canonical_name_en
        from brand_aliases a join brands b on b.id = a.brand_id order by a.raw_text
    """):
        # "ZOTT DOO" spells Zott; a bare part of the name ("ЕКСКЛУЗИВ" for
        # Чоко Ексклузив, "БОБ" for SpongeBob) doesn't, it's the risky kind.
        # Same rule write_brand_alias uses to decide what may be cached.
        if not _name_key(a["raw_text"]) or is_alias_spelling(a["raw_text"], [a["canonical_name"], a["canonical_name_en"]]):
            continue
        phrase = _words(a["raw_text"])
        if not phrase:
            continue
        candidates = set.intersection(*(index.get(w, set()) for w in phrase))
        others = set()
        for i in candidates:
            brand_id, words = rows_words[i]
            if brand_id != a["brand_id"] and any(
                words[j : j + len(phrase)] == phrase for j in range(len(words) - len(phrase) + 1)
            ):
                others.add(brand_id)
        if len(others) >= GENERIC_ALIAS_MIN_OTHER_BRANDS:
            out.append({"id": a["id"], "raw_text": a["raw_text"], "brand": a["canonical_name"],
                        "other_brands": len(others)})
    out.sort(key=lambda r: -r["other_brands"])
    return _result(out)


@check("b14_private_label_with_maker", "brands", "brand with both private_label_chain_id and manufacturer_id", needs=("brands",))
def b14_private_label_with_maker(conn):
    rows = _rows(conn, """
        select b.id, b.canonical_name, ch.slug as private_label_chain, m.name as manufacturer
        from brands b
        left join chains ch on ch.id = b.private_label_chain_id
        left join manufacturers m on m.id = b.manufacturer_id
        where b.private_label_chain_id is not null and b.manufacturer_id is not null
        order by b.canonical_name
    """)
    return _result(rows)


@check("b14b_store_brand_elsewhere", "brands", "listing at another chain carrying a chain's store brand",
       needs=("brands", "silver_products"))
def b14b_store_brand_elsewhere(conn):
    # build_gold_products.drop_foreign_store_brands() clears these before
    # each gold sync; a count here means a brand alias keeps re-adding them
    rows = _rows(conn, """
        select s.id, b.canonical_name as brand, own.slug as store_brand_of, ch.slug as chain, s.raw_string
        from silver_products s
        join brands b on b.id = s.brand_id
        join chains own on own.id = b.private_label_chain_id
        join chains ch on ch.id = s.chain_id
        where s.chain_id <> b.private_label_chain_id
        order by b.canonical_name, ch.slug, s.raw_string
    """)
    return _result(rows)


@check("b15_shared_website", "brands", "same website_url on brands from different manufacturers", needs=("brands",))
def b15_shared_website(conn):
    rows = _rows(conn, """
        with u as (
            select b.id, b.canonical_name, b.manufacturer_id, m.name as manufacturer,
                   rtrim(regexp_replace(lower(b.website_url), '^https?://(www\\.)?', ''), '/') as url
            from brands b left join manufacturers m on m.id = b.manufacturer_id
            where coalesce(b.website_url, '') <> ''
        )
        select url, count(distinct manufacturer_id) as manufacturers,
               jsonb_agg(jsonb_build_object('id', id, 'brand', canonical_name, 'manufacturer', manufacturer)
                         order by canonical_name) as brands
        from u group by url
        having count(distinct manufacturer_id) > 1
        order by 2 desc, url
    """)
    return _result(rows)


# --- silver ----------------------------------------------------------------

@check("b16_line_split_brands", "brands",
       "two brands whose listings name each other (a line split between maker and line, count = brand pairs)",
       needs=("brands",))
def b16_line_split_brands(conn):
    # find_gold_duplicates and the audit compare one brand at a time, so a
    # product split this way is never merged (Lovita/Roshen, 2026-12-08);
    # biggest duplicate lists first. Full list: find_line_splits.py --write
    return _result([{"a": r["a"]["name"], "b": r["b"]["name"], "a_naming_b": r["a"]["naming_b"],
                     "b_naming_a": r["b"]["naming_a"], "gold_pairs": len(r["gold_pairs"]),
                     "example": f"{r['a']['examples'][0]}  ||  {r['b']['examples'][0]}"} for r in line_splits(conn)])


@check("s16_brand_status_mismatch", "silver", "brand_status disagrees with brand_id")
def s16_brand_status_mismatch(conn):
    rows = _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain, s.brand_status, s.brand_id
        from silver_products s left join chains ch on ch.id = s.chain_id
        where (s.brand_status = 'matched') <> (s.brand_id is not null)
        order by ch.slug, s.raw_string
    """)
    return _result(rows)


@check("s17_unbranded_names", "silver", "canonical_name contains \"(unbranded)\"")
def s17_unbranded_names(conn):
    rows = _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain
        from silver_products s left join chains ch on ch.id = s.chain_id
        where s.canonical_name ilike %s
        order by ch.slug, s.raw_string
    """, ("%(unbranded)%",))
    return _result(rows)


@check("s18_stale_names", "silver", "branded name doesn't start with its brand (rebuild_silver_names.py --stale)", needs=("brands",))
def s18_stale_names(conn):
    ids = stale_ids(conn)
    rows = _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, b.canonical_name as brand, ch.slug as chain
        from silver_products s join brands b on b.id = s.brand_id
        left join chains ch on ch.id = s.chain_id
        where s.id = any(%s)
        order by ch.slug, s.raw_string
        limit %s
    """, (ids, EXAMPLES_PER_CHECK))
    return _result(rows, count=len(ids))


@check("s19_missing_size", "silver", "size_value NULL but the raw string has a size")
def s19_missing_size(conn):
    out = []
    for r in _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain
        from silver_products s left join chains ch on ch.id = s.chain_id
        where s.size_value is null
        order by ch.slug, s.raw_string
    """):
        size = parse_size(r["raw_string"])
        if size:
            out.append({**r, "parsed": f"{size.value:g}{size.unit}"})
    return _result(out)


@check("s20_ungrounded", "silver", "canonical_name not grounded in raw_string (audit_silver_products.is_grounded)")
def s20_ungrounded(conn):
    out = []
    for r in _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain
        from silver_products s left join chains ch on ch.id = s.chain_id
        where s.canonical_name not ilike %s
        order by ch.slug, s.raw_string
    """, ("(unbranded)%",)):
        grounded, score = is_grounded(r["canonical_name"], r["raw_string"])
        if not grounded:
            out.append({**r, "score": score})
    out.sort(key=lambda r: r["score"])
    return _result(out)


def _mixed_script_words(text: str) -> list[str]:
    """Letter-only words holding both scripts ("Бананa" with a Latin "a",
    Spar's "ЧOKOLADO"). Words with digits are article codes or sizes
    ("20ЦМSCW018", "900MЛ") and are left out."""
    return [w for w in re.findall(r"\w+", text)
            if not any(ch.isdigit() for ch in w) and _CYR.search(w) and _LAT.search(w)]


@check("s21_mixed_script", "silver", "canonical_name has a word mixing Latin and Cyrillic letters")
def s21_mixed_script(conn):
    out = []
    for r in _rows(conn, """
        select s.id, s.raw_string, s.canonical_name, ch.slug as chain
        from silver_products s left join chains ch on ch.id = s.chain_id
        order by ch.slug, s.raw_string
    """):
        words = _mixed_script_words(r["canonical_name"] or "")
        if words:
            out.append({**r, "words": words})
    return _result(out)


# --- gold ------------------------------------------------------------------

@check("g22_empty_gold", "gold", "gold product with zero members")
def g22_empty_gold(conn):
    rows = _rows(conn, """
        select g.id, g.canonical_name from gold_products g
        where not exists (select 1 from silver_products_gold_product l where l.gold_product_id = g.id)
        order by g.canonical_name
    """)
    return _result(rows)


def _approved_gold(conn) -> set:
    """Gold products a person approved (an approved merge candidate's keeper,
    or marked ok on /admin/review): the size and price checks skip them, as
    split_bad_gold_groups.py does. gold_merge_candidates isn't in the
    drizzle migrations, so it may be missing."""
    ids = {r["product_id"] for r in _rows(conn, "select product_id from quality_reviews where layer = 'gold' and verdict = 'ok'")}
    if _rows(conn, "select to_regclass('gold_merge_candidates') is not null as ok")[0]["ok"]:
        ids |= {r["id"] for r in _rows(conn, """select keeper_gold_product_id as id from gold_merge_candidates
                                                where status = 'approved' and keeper_gold_product_id is not null""")}
    return ids


def _members_sql(having: str) -> str:
    return f"""
        select g.id, g.canonical_name,
               jsonb_agg(jsonb_build_object(
                   'silver_id', s.id, 'chain', ch.slug, 'raw_string', s.raw_string,
                   'brand_id', s.brand_id, 'brand', b.canonical_name,
                   'brand_family', coalesce(b.manufacturer_id, s.brand_id),
                   'size', s.size_value, 'size_unit', s.size_unit, 'unit_type', s.unit_type,
                   'package_size', s.package_size) order by ch.slug, s.raw_string) as members
        from gold_products g
        join silver_products_gold_product l on l.gold_product_id = g.id
        join silver_products s on s.id = l.silver_product_id
        left join brands b on b.id = s.brand_id
        left join chains ch on ch.id = s.chain_id
        group by g.id
        having {having}
        order by g.canonical_name
    """


@check("g23_mixed_brand_family", "gold", "members from more than one brand family (manufacturer or brand)")
def g23_mixed_brand_family(conn):
    return _result(_rows(conn, _members_sql("count(distinct coalesce(b.manufacturer_id, s.brand_id)) > 1")))


_SIZE_KEY = ("concat_ws('|', coalesce(s.size_value::text, '-'), coalesce(s.size_unit, '-'),"
             " coalesce(s.unit_type::text, '-'), s.package_size)")
_SIZELESS = "(s.size_value is null and s.unit_type is null)"
_ONE_KG = "(s.size_value = 1000 and s.size_unit = 'g' and coalesce(s.package_size, 1) = 1)"


@check("g24_mixed_size", "gold", "members with different size, unit type or pack count")
def g24_mixed_size(conn):
    # a listing with no size beside 1 kg is goods sold by weight (KAM's
    # "ДОМАТ" vs Vero's "ДОМАТ КГ"), not a mix: same rule as
    # split_bad_gold_groups.py
    approved = _approved_gold(conn)
    return _result([r for r in _rows(conn, _members_sql(
        f"count(distinct {_SIZE_KEY}) filter (where not {_SIZELESS}) > 1"
        f" or (bool_or({_SIZELESS}) and count(distinct {_SIZE_KEY}) filter (where not {_SIZELESS}) = 1"
        f"     and not bool_and({_ONE_KG}) filter (where not {_SIZELESS}))"
    )) if r["id"] not in approved])


@check("g25_same_chain_variants", "gold", "two members from one chain that aren't the same listing")
def g25_same_chain_variants(conn):
    out = []
    for r in _rows(conn, """
        select g.id, g.canonical_name, ch.slug as chain, array_agg(s.raw_string order by s.raw_string) as raws
        from gold_products g
        join silver_products_gold_product l on l.gold_product_id = g.id
        join silver_products s on s.id = l.silver_product_id
        left join chains ch on ch.id = s.chain_id
        group by g.id, s.chain_id, ch.slug
        having count(*) > 1
        order by g.canonical_name
    """):
        bad = [[a, b] for a, b in combinations(r["raws"], 2) if not _same_listing(a, b)]
        if bad:
            out.append({"id": r["id"], "canonical_name": r["canonical_name"], "chain": r["chain"], "pairs": bad})
    # one gold product can have several chains with variants; count products
    return _result(out, count=len({r["id"] for r in out}))


# One price per gold member: the median across stores on the latest day its
# (chain, raw_string) was seen. Joined on silver's identity key rather than
# silver_product_id, which is unset on most price rows (on the fixture,
# 22k of 162k raw entries carry it). raw_entries (the db-fixture extract)
# already holds exactly one such median per (chain, raw_string).
# regular price, not the current one: a promo isn't a quality problem (it's
# the tip the app exists for), and split_bad_gold_groups.py compares regular
# prices too. With current prices, 27 of the first 99 flags were promos only.
_PRICES_FROM_OBSERVATIONS = """
    select silver_product_id, percentile_cont(0.5) within group (order by coalesce(regular_price, price)) as price
    from (
        select s.id as silver_product_id, pp.price, pp.regular_price, ps.store_no, ps.first_seen, ps.last_seen,
               max(ps.last_seen) over (partition by s.id) as last_day
        from silver_products_gold_product l
        join silver_products s on s.id = l.silver_product_id
        join raw_products r on r.chain_id = s.chain_id and r.raw_string = s.raw_string
        join prices pp on pp.raw_product_id = r.id
        join price_stores ps on ps.price_id = pp.id
    ) x
    where last_day between first_seen and last_seen
      and exists (select 1 from store_days sd where sd.store_no = x.store_no and sd.day = x.last_day)
    group by 1
"""
_PRICES_FROM_RAW_ENTRIES = """
    select s.id as silver_product_id, percentile_cont(0.5) within group (order by coalesce(r.regular_price, r.price)) as price
    from raw_entries r
    join chains ch on ch.slug = r.chain_slug
    join silver_products s on s.chain_id = ch.id and s.raw_string = r.raw_string
    group by 1
"""


def price_source(conn) -> str:
    """prices when it has rows (the real database), else raw_entries when
    that table exists (the db-fixture extract)."""
    if conn.execute("select exists (select 1 from prices)").fetchone()[0]:
        return "prices"
    if conn.execute("select to_regclass('raw_entries') is not null").fetchone()[0]:
        return "raw_entries"
    return "prices"


@check("g26_price_spread", "gold", "member chains' prices differ by more than 2x")
def g26_price_spread(conn):
    source = price_source(conn)
    prices = _PRICES_FROM_RAW_ENTRIES if source == "raw_entries" else _PRICES_FROM_OBSERVATIONS
    rows = _rows(conn, f"""
        with prices as ({prices}),
        per_chain as (
            select l.gold_product_id, coalesce(ch.slug, s.chain_id::text) as chain,
                   percentile_cont(0.5) within group (order by p.price) as price
            from silver_products_gold_product l
            join silver_products s on s.id = l.silver_product_id
            join prices p on p.silver_product_id = s.id
            left join chains ch on ch.id = s.chain_id
            group by 1, 2
        )
        select g.id, g.canonical_name, (max(pc.price) / min(pc.price))::float as ratio,
               jsonb_object_agg(pc.chain, round(pc.price::numeric, 2)) as prices
        from per_chain pc join gold_products g on g.id = pc.gold_product_id
        group by g.id
        having count(*) > 1 and min(pc.price) > 0
        order by 3 desc, g.canonical_name
    """)
    approved = _approved_gold(conn)
    flagged = [{**r, "ratio": round(r["ratio"], 2)} for r in rows
               if r["ratio"] > PRICE_SPREAD_MAX_RATIO and r["id"] not in approved]
    # compared = gold products with prices from 2+ chains, for scale
    return _result(flagged, price_source=source, compared=len(rows))


@check("g27_gold_brand_mismatch", "gold", "gold brand differs from the brand all its members share")
def g27_gold_brand_mismatch(conn):
    rows = _rows(conn, """
        with m as (
            select l.gold_product_id, count(*) as n, count(s.brand_id) as n_set,
                   count(distinct s.brand_id) as n_distinct, min(s.brand_id::text) as brand_id
            from silver_products_gold_product l join silver_products s on s.id = l.silver_product_id
            group by 1
        )
        select g.id, g.canonical_name, g.brand_id as gold_brand_id, m.brand_id as members_brand_id
        from gold_products g join m on m.gold_product_id = g.id
        where m.n_distinct = 1 and m.n_set = m.n
          and g.brand_id is distinct from m.brand_id::uuid
        order by g.canonical_name
    """)
    return _result(rows)


@check("g32_cross_department", "gold", "same brand family + size, no shared chain, alike names, different departments",
       needs=("categories", "brands"))
def g32_cross_department(conn):
    # multi-chain-merge compares within a department only, so these never
    # meet; candidates for review, some are genuinely different products
    return _result([{"score": p["score"], "a": p["a"]["name"], "a_category": p["a"]["category"],
                     "b": p["b"]["name"], "b_category": p["b"]["category"],
                     "a_gold": p["a_gold"], "b_gold": p["b_gold"]} for p in cross_department_pairs(conn)])


@check("g33_out_of_scope_gold", "gold", "gold product in, or holding a listing in, an out-of-scope department",
       needs=("categories",))
def g33_out_of_scope_gold(conn):
    # out-of-scope products stay in silver (user rule 2026-10-13); sync skips
    # them, so one here was re-categorized after it reached gold
    oos = list(out_of_scope_main_ids(conn))
    rows = _rows(conn, """
        select distinct g.id, g.canonical_name, c.name as category
        from gold_products g
        join silver_products_gold_product l on l.gold_product_id = g.id
        join silver_products s on s.id = l.silver_product_id
        join categories c on c.id in (g.category_id, s.category_id)
        where coalesce(c.parent_id, c.id)::text = any(%s)
        order by g.canonical_name
    """, (oos,))
    return _result(rows)



@check("g34_price_per_unit_outlier", "gold",
       "price per kg/l/piece over 30x off the category's median: often a wrong size (fix on /admin/to-review Sizes)")
def g34_price_per_unit_outlier(conn):
    source = price_source(conn)
    prices = _PRICES_FROM_RAW_ENTRIES if source == "raw_entries" else _PRICES_FROM_OBSERVATIONS
    rows = _rows(conn, f"""
        with prices as ({prices}),
        ppu as (
            select g.id, g.canonical_name, g.category_id, g.size_unit, g.size_value, g.package_size,
                   percentile_cont(0.5) within group (order by p.price) as price,
                   percentile_cont(0.5) within group (order by p.price)
                     / (g.size_value * coalesce(g.package_size, 1))
                     * case when g.size_unit in ('g', 'ml') then 1000 else 1 end as per_unit
            from gold_products g
            join silver_products_gold_product l on l.gold_product_id = g.id
            join prices p on p.silver_product_id = l.silver_product_id
            where g.size_value > 0 and g.category_id is not null and p.price > 0
              and g.set_kind is distinct from 'bundle'  -- its size is one of its products
            group by g.id
        ),
        typical as (
            select category_id, size_unit, percentile_cont(0.5) within group (order by per_unit) as median
            from ppu group by 1, 2 having count(*) >= %s
        )
        select x.id, x.canonical_name, c.name as category, x.size_value::float as size_value, x.size_unit,
               x.package_size, round(x.price::numeric, 2)::float as price,
               round(x.per_unit::numeric, 1)::float as per_unit, round(t.median::numeric, 1)::float as typical,
               round(greatest(x.per_unit / t.median, t.median / x.per_unit)::numeric, 1)::float as ratio
        from ppu x
        join typical t on t.category_id = x.category_id and t.size_unit = x.size_unit
        join categories c on c.id = x.category_id
        where greatest(x.per_unit / t.median, t.median / x.per_unit) > %s
        order by ratio desc, x.canonical_name
    """, (PPU_MIN_PEERS, PPU_OUTLIER_RATIO))
    approved = _approved_gold(conn)
    return _result([r for r in rows if r["id"] not in approved], price_source=source)

# --- prices -------------------------------------------------------------------
# Listings (raw_products) link to silver by (chain, raw_string): parse.py
# sets the link as it loads, build_silver_products.py when it creates a row.
# Chains with no silver yet are left out.

def _gold_names(conn) -> list[dict]:
    return _rows(conn, """
        select g.id, g.canonical_name, g.canonical_name_en, b.canonical_name as brand, b.canonical_name_en as brand_en
        from gold_products g left join brands b on b.id = g.brand_id
        where g.canonical_name_en is not null
        order by g.canonical_name, g.id
    """)


@check("g35_untranslated_english", "gold", "English name keeps a Macedonian word other names translate")
def g35_untranslated_english(conn):
    rows = _gold_names(conn)
    found = untranslated_words([(r["id"], r["canonical_name"], r["canonical_name_en"], r["brand"], r["brand_en"]) for r in rows])
    return _result([{**r, "words": found[r["id"]]} for r in rows if r["id"] in found])


@check("g36_english_size", "gold", "English name lacks the Macedonian name's size, or prints another")
def g36_english_size(conn):
    out = []
    for r in _gold_names(conn):
        problem = size_problem(r["canonical_name"], r["canonical_name_en"])
        if problem:
            out.append({**r, "problem": problem})
    out.sort(key=lambda r: r["problem"])  # "differs" first
    return _result(out)


@check("p28_unlinked_prices", "prices", "listings with no silver link although the silver row exists",
       needs=("raw_products", "silver_products"))
def p28_unlinked_prices(conn):
    return _result(_rows(conn, """
        select ch.slug as chain, r.raw_string, r.first_seen as first_day
        from raw_products r
        join chains ch on ch.id = r.chain_id
        join silver_products sp on sp.chain_id = r.chain_id and sp.raw_string = r.raw_string
        where r.silver_product_id is null
        order by 1, 2
    """))


@check("p29_wrong_price_link", "prices", "listings linked to another chain's or another listing's silver row",
       needs=("raw_products", "silver_products"))
def p29_wrong_price_link(conn):
    return _result(_rows(conn, """
        select ch.slug as chain, r.raw_string, sp.raw_string as linked_to
        from raw_products r
        join chains ch on ch.id = r.chain_id
        join silver_products sp on sp.id = r.silver_product_id
        where sp.chain_id <> r.chain_id
           -- dm's OCR misreadings join their product's row on purpose
           -- (dm_snap.py, dm_fix_names.py)
           or (sp.raw_string <> r.raw_string and ch.slug <> 'dm_mk')
        order by 1, 2
    """))


@check("p30_silver_without_prices", "prices", "silver products no listing points to",
       needs=("raw_products", "silver_products"))
def p30_silver_without_prices(conn):
    return _result(_rows(conn, """
        select sp.id, ch.slug as chain, sp.raw_string
        from silver_products sp join chains ch on ch.id = sp.chain_id
        where not exists (select 1 from raw_products r where r.silver_product_id = sp.id)
        order by 2, 3
    """))


@check("p31_waiting_for_silver", "prices", "listings with prices but no silver row yet (new products; a to-do, not an error)",
       needs=("raw_products", "silver_products"))
def p31_waiting_for_silver(conn):
    # new_listings.py builds these daily; a count that stays up means that
    # step failed. Per chain, since the examples would all be one chain
    rows = _rows(conn, """
        select ch.slug as chain, count(*) as listings, min(r.first_seen) as first_day
        from raw_products r
        join chains ch on ch.id = r.chain_id
        where r.silver_product_id is null
          and exists (select 1 from silver_products sp where sp.chain_id = r.chain_id)
          and not exists (select 1 from silver_products sp where sp.chain_id = r.chain_id and sp.raw_string = r.raw_string)
          and """ + SOLD_AT_COMPARED_STORE + """
        group by 1 order by 2 desc
    """)
    return _result(rows, count=sum(r["listings"] for r in rows))


@check("p32_zero_prices", "prices", "prices of 0 or placeholders up to 0.11 (parse.fix_zero_price() should stop them)",
       needs=("prices",))
def p32_zero_prices(conn):
    from parse import PLACEHOLDER_PRICE_MAX
    # parse._UNIT_DOSE in Postgres syntax
    unit_dose = r"(^|[^0-9.,])1\s?(ml|мл|g|gr|г|гр)\M"
    rows = _rows(conn, """
        select ch.slug as chain, count(*) as count, min(ps.first_seen) as first_day, max(ps.last_seen) as last_day
        from prices pp
        join price_stores ps on ps.price_id = pp.id
        join chains ch on ch.id = pp.chain_id
        join raw_products r on r.id = pp.raw_product_id
        where pp.price <= %s and not (pp.price > 0.01 and r.raw_string ~* %s)
        group by 1 order by 2 desc
    """, (PLACEHOLDER_PRICE_MAX, unit_dose))
    return _result(rows, count=sum(r["count"] for r in rows))


# --- runner ----------------------------------------------------------------

def _error(e: BaseException) -> str:
    return " ".join(f"{type(e).__name__}: {e}".split())


def _empty_tables(conn, tables: set[str]) -> set[str]:
    empty = set()
    for t in sorted(tables):
        try:
            if not conn.execute(f"select exists (select 1 from {t})").fetchone()[0]:
                empty.add(t)
        except Exception:
            pass  # missing table: let the check itself report the error
        conn.rollback()
    return empty


def run_checks(conn, only: list[str] | None = None) -> dict[str, dict]:
    selected = [c for c in CHECKS if not only or c.key in only]
    empty = _empty_tables(conn, {t for c in selected for t in c.needs})
    results = {}
    for c in selected:
        started = datetime.now()
        missing = [t for t in c.needs if t in empty]
        try:
            if missing:
                res = {"count": None, "examples": [], "skipped": f"no rows in {', '.join(missing)}"}
            else:
                res = c.fn(conn)
        except Exception as e:  # a report, not a gate: record and keep going
            res = {"count": None, "examples": [], "error": _error(e)}
        conn.rollback()
        res = {"group": c.group, "title": c.title, **res,
               "seconds": round((datetime.now() - started).total_seconds(), 2)}
        results[c.key] = res
        status = res["count"] if res["count"] is not None else res.get("skipped") or "ERROR " + res["error"]
        print(f"{c.key}: {status}", flush=True)
    return results


def previous_report(out_dir: Path, day: date) -> tuple[str, dict] | None:
    """The most recent earlier quality_<date>.json, so a skipped day still
    gets a comparison (the summary names the date it compares against)."""
    stamp = day.strftime("%Y%m%d")
    earlier = sorted(p for p in out_dir.glob("quality_*.json") if p.stem[len("quality_"):] < stamp)
    if not earlier:
        return None
    try:
        return earlier[-1].stem[len("quality_"):], json.loads(earlier[-1].read_text())
    except (OSError, ValueError):
        return None


def summary_markdown(day: date, results: dict, previous: tuple[str, dict] | None) -> str:
    prev_checks = previous[1].get("checks", {}) if previous else {}

    def delta(key, r):
        before = prev_checks.get(key, {}).get("count")
        return r["count"] - before if r["count"] is not None and before is not None else None

    def order(item):
        i, (key, r) = item
        d = delta(key, r)
        if r.get("error"):
            return (0, 0, i)  # a check that stopped running hides problems
        if d and d > 0:
            return (1, -d, i)
        return (2, 0, i)

    out = [f"# Data quality {day.isoformat()}", ""]
    out.append(f"Compared with {previous[0]}." if previous else "No earlier report to compare with.")
    out.append("")
    for _, (key, r) in sorted(enumerate(results.items()), key=order):
        if r.get("error"):
            out.append(f"- **{key}** ERROR — {r['error']}")
        elif r.get("skipped"):
            out.append(f"- **{key}** skipped ({r['skipped']}) — {r['title']}")
        else:
            d = delta(key, r)
            change = f" ({d:+d})" if d else (" (=)" if d == 0 else "")
            out.append(f"- **{key}** {r['count']}{change} — {r['title']}")
    return "\n".join(out) + "\n"


def write_report(results: dict, out_dir: Path, day: date, extra: dict | None = None) -> tuple[Path, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    previous = previous_report(out_dir, day)
    stamp = day.strftime("%Y%m%d")
    json_path = out_dir / f"quality_{stamp}.json"
    md_path = out_dir / f"quality_{stamp}.md"
    payload = {"date": day.isoformat(), "generated_at": datetime.now(timezone.utc).isoformat(),
               **(extra or {}), "checks": results}
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=1, default=str))
    md_path.write_text(summary_markdown(day, results, previous))
    return json_path, md_path


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", action="append", help="run just this check key (repeatable)")
    ap.add_argument("--out-dir", type=Path, default=LOG_DIR)
    ap.add_argument("--date", type=date.fromisoformat, default=date.today(), help="report date, YYYY-MM-DD")
    args = ap.parse_args()

    try:
        with db.connect() as conn:
            conn.read_only = True  # every check is a select; make sure of it
            results = run_checks(conn, args.only)
    except (Exception, SystemExit) as e:  # can't even connect: still leave a report behind
        print(f"quality checks could not run: {e}", file=sys.stderr)
        results = {"connection": {"group": "-", "title": "database connection", "count": None,
                                  "examples": [], "error": _error(e)}}
    json_path, md_path = write_report(results, args.out_dir, args.date)
    print(f"wrote {json_path} and {md_path}")


if __name__ == "__main__":
    main()
    sys.exit(0)
