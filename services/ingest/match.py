#!/usr/bin/env python3
"""
Resolve price_observations.raw_string -> products, one alias per
(chain, raw_string). Bootstraps the whole canonical catalog from the
price-list corpus itself (products/product_aliases start empty — no hand-
seeded staples, see docs/SPEC.md's original plan vs. the decision recorded
in the root CLAUDE.md).

Idempotent and incremental: only processes (chain_id, raw_string) pairs
`product_aliases` doesn't already have a row for — the first run resolves
all ~73,495 distinct strings across 5 chains, every run after that only
processes genuinely new ones.

**Blocking is size-only — description is not a filter at all, just stored
metadata.** Tried description as a bucket key first (`(unit_type,
description)`, exact match) and it failed immediately on real data: the
identical product "НЕСКАФЕ ГОЛД 75Г" has a *different* description on every
single chain — "NESCAFE КАФЕ ИНСТАНТ GOLD" (KAM), "КАФЕ - ИНСТАНТ" (Kipper),
"ИНСТАНТ КАФЕ" (Ramstore), "ИНСТАНТ КАФИЊА" (Stokomak), "КАФЕ - КАФЕ
ИНСТАНТ" (Vero) — five different strings, zero overlap. This isn't just the
already-known KAM issue (see parsers/kam.py) — even the four chains with
*real* categories don't share a common vocabulary for the same category.
Requiring description equality would have put every one of those five in
its own isolated bucket and never found each other, exactly what happened
in first testing (5 separate "new products" instead of one shared alias).
So blocking is (unit_type, size within tolerance) alone; description is
carried onto `products.category` for later use (canonical taxonomy,
deferred) but never gates a match.

Run:
    uv run match.py                 # all unaliased strings
    uv run match.py --like НЕСКАФЕ  # only strings containing this substring
                                     # (verification slice, see CLAUDE.md)
"""

import argparse
import re
from collections import defaultdict
from dataclasses import dataclass

from rapidfuzz import fuzz

import db
from normalize import ParsedSize, parse_alcohol_pct, parse_size

AUTO_ACCEPT = 92
REVIEW_FLOOR = 80
SIZE_TOLERANCE_PCT = 0.02  # ±2%, handles rounding differences between chains
SIZE_TOLERANCE_MIN = 0.5  # absolute floor so tiny sizes (e.g. 1g) aren't impossibly strict

_WS_RE = re.compile(r"\s+")


def normalize_text(s: str) -> str:
    return _WS_RE.sub(" ", s.upper().strip())


@dataclass
class Product:
    id: str
    canonical_name: str
    size_value: float | None
    unit_type: str | None
    description: str | None  # products.category, but named to match the source field here
    package_count: int | None = None  # e.g. 6 for a 6-pack — None/1 means a single unit


class Catalog:
    """In-memory index over `products`, rebuilt once per run and kept in
    sync as new products are created — avoids a DB round trip (and a slow
    unindexed scan) per one of up to 73,495 strings."""

    def __init__(self, products: list[Product]):
        self.by_unit_type: dict[str, list[Product]] = defaultdict(list)
        self.by_description: dict[str, list[Product]] = defaultdict(list)
        for p in products:
            self._index(p)

    def _index(self, p: Product) -> None:
        if p.unit_type:
            self.by_unit_type[p.unit_type].append(p)
        if p.description:
            self.by_description[p.description].append(p)

    def add(self, p: Product) -> None:
        self._index(p)

    def candidates(self, size: ParsedSize | None, description: str | None) -> list[Product]:
        # size-only blocking — description is metadata, never a filter (see
        # module docstring for why: it failed on real data even among the
        # chains with genuine categories)
        if size:
            tolerance = max(size.value * SIZE_TOLERANCE_PCT, SIZE_TOLERANCE_MIN)
            # package_count must match too, not just per-unit size — found
            # live 2026-08-30 via a price-outlier audit: a 6-pack and a
            # single can share the same per-unit size_value (e.g. both
            # "330ml"), so without this a 6x330ml multipack and a plain
            # 330ml can landed in the same candidate bucket and got offered
            # to the model as interchangeable, despite the system prompt's
            # "different pack count = different cluster" rule — real
            # examples caught: Coca-Cola 6-pack merged with a single can at
            # ~5.2x the price, Heineken 6-pack at ~5.5x, Red Bull 4-pack at
            # ~3.7x, all consistent with "pack price left uncorrected for
            # pack count" rather than a genuine chain price difference.
            target_pack = size.package_count or 1
            return [
                p
                for p in self.by_unit_type.get(size.unit_type, [])
                if p.size_value is not None
                and abs(p.size_value - size.value) <= tolerance
                and (p.package_count or 1) == target_pack
            ]
        if description:
            # only reachable when the string itself has no parseable size —
            # description is the only signal left, better than nothing
            return self.by_description.get(description, [])
        return []  # no size, no description — nothing safe to block on, always a new product


def load_catalog(conn) -> Catalog:
    rows = conn.execute(
        "select id, canonical_name, size_value, unit_type, category, package_count from products"
    ).fetchall()
    return Catalog(
        [
            Product(
                id=r[0],
                canonical_name=r[1],
                size_value=float(r[2]) if r[2] is not None else None,
                unit_type=r[3],
                description=r[4],
                package_count=r[5],
            )
            for r in rows
        ]
    )


def unaliased_strings(conn, like: str | None) -> list[tuple[str, str, str | None]]:
    """[(chain_id, raw_string, description), ...] not yet in product_aliases."""
    sql = """
        select distinct on (s.chain_id, po.raw_string)
            s.chain_id, po.raw_string, po.description
        from price_observations po
        join stores s on s.id = po.store_id
        where not exists (
            select 1 from product_aliases pa
            where pa.chain_id = s.chain_id and pa.raw_string = po.raw_string
        )
    """
    params: tuple = ()
    if like:
        sql += " and po.raw_string ilike %s"
        params = (f"%{like}%",)
    sql += " order by s.chain_id, po.raw_string, po.observed_on desc"
    return conn.execute(sql, params).fetchall()


def create_product(
    conn,
    name: str,
    size: ParsedSize | None,
    description: str | None,
    name_en: str | None = None,
    brand: str | None = None,
) -> Product:
    """brand added 2026-09-01 — real bug found live: llm_match.py's Cluster
    dataclass has always parsed a `brand` field out of every LLM response
    (the system prompt explicitly asks for it), but this function never
    accepted it as a parameter and products.brand was silently left NULL
    for every single product ever created — confirmed live: 0 of 86,938
    existing products had a brand set, despite the LLM generating one on
    every request at real API cost. Found while checking whether RS/MK
    products overlap by brand (products.brand was empty, blocking that
    check entirely) — not something the RS investigation was even looking
    for, just surfaced by it."""
    alcohol_pct = parse_alcohol_pct(name)
    row = conn.execute(
        """
        insert into products (canonical_name, canonical_name_en, brand, size_value, size_unit, unit_type, package_count, alcohol_pct, category)
        values (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        returning id
        """,
        (
            name,
            name_en,
            brand,
            size.value if size else None,
            size.unit if size else None,
            size.unit_type if size else None,
            size.package_count if size else None,
            alcohol_pct,
            description,
        ),
    ).fetchone()
    return Product(
        id=row[0],
        canonical_name=name,
        size_value=size.value if size else None,
        unit_type=size.unit_type if size else None,
        description=description,
        package_count=size.package_count if size else None,
    )


def apply_known_aliases(conn) -> int:
    """Backfills price_observations.product_id for rows that are still NULL
    despite their (chain, raw_string) already having a product_aliases
    entry — the case a fresh day's parse.py run always creates: a store
    keeps selling the exact same item, so its raw_string is already in
    product_aliases from a previous resolution, but write_alias()/
    reresolve_alias() only ever update the price_observations rows that
    existed AT THE MOMENT the alias was written. Nothing else in this
    pipeline revisits an already-aliased (chain, raw_string) — unaliased_
    strings() explicitly excludes it (`not exists (select 1 from
    product_aliases ...)`), so a later day's freshly-inserted row for that
    same pair would otherwise sit at product_id=NULL forever, invisible to
    both the LLM path (never re-selected) and cross-chain comparison
    (product_id NULL). Confirmed live 2026-08-31 — found by tracing exactly
    this question rather than by inspection: 0 affected rows so far (this
    environment's history is still one batch), but the gap is real and
    will start mattering the next time parse.py runs for a new day. Meant
    to run daily, right after parse.py, in run_daily.py — cheap (a single
    indexed UPDATE...FROM), safe to run even when there's nothing to do."""
    result = conn.execute(
        """
        update price_observations po
        set product_id = pa.product_id
        from product_aliases pa
        join stores s on s.chain_id = pa.chain_id
        where po.store_id = s.id
          and po.raw_string = pa.raw_string
          and po.product_id is null
        """
    )
    conn.commit()
    return result.rowcount


def write_alias(conn, chain_id: str, raw_string: str, product_id: str, confidence: float) -> None:
    conn.execute(
        """
        insert into product_aliases (chain_id, raw_string, product_id, confidence, source)
        values (%s, %s, %s, %s, 'auto')
        on conflict (chain_id, raw_string) do nothing
        """,
        (chain_id, raw_string, product_id, confidence),
    )
    conn.execute(
        """
        update price_observations
        set product_id = %s
        where raw_string = %s
          and product_id is null
          and store_id in (select id from stores where chain_id = %s)
        """,
        (product_id, raw_string, chain_id),
    )


def run(like: str | None = None) -> None:
    with db.connect() as conn:
        catalog = load_catalog(conn)
        targets = unaliased_strings(conn, like)
        print(f"{len(targets)} unaliased strings to resolve")

        auto_accepted = needs_review = created = 0
        for chain_id, raw_string, description in targets:
            name = normalize_text(raw_string)
            size = parse_size(raw_string)
            candidates = catalog.candidates(size, description)

            best, best_score = None, 0.0
            for c in candidates:
                score = fuzz.token_set_ratio(name, c.canonical_name)
                if score > best_score:
                    best, best_score = c, score

            if best and best_score >= REVIEW_FLOOR:
                write_alias(conn, chain_id, raw_string, best.id, best_score / 100)
                if best_score >= AUTO_ACCEPT:
                    auto_accepted += 1
                else:
                    needs_review += 1
            else:
                product = create_product(conn, name, size, description)
                catalog.add(product)
                write_alias(conn, chain_id, raw_string, product.id, 1.0)
                created += 1

        conn.commit()
        print(
            f"{auto_accepted} auto-accepted, {needs_review} need review "
            f"(confidence < {AUTO_ACCEPT / 100}), {created} new products created"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only resolve raw_strings containing this substring")
    args = parser.parse_args()
    run(args.like)
