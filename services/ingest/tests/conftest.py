"""Test database for quality_checks.py.

Tests need a throwaway Postgres with services/api/drizzle/*.sql applied,
reached through DATABASE_URL. Without it every test is skipped, never failed.
Each test gets its own schema holding empty copies of the tables (no foreign
keys, so rows can be seeded in any order), first on the search_path. Real
rows in public (e.g. the db-fixture extract) are never seen or touched.
"""

import os
from pathlib import Path
import uuid

import psycopg
import pytest
from dotenv import load_dotenv

from db import SYSTEM_USER_IDS

load_dotenv()

TABLES = [
    "shopping_lists", "chains", "stores", "categories", "manufacturers", "brands", "brand_aliases",
    "silver_products", "silver_products_staging", "gold_products", "gold_product_images", "silver_products_gold_product",
    "raw_products", "prices", "price_stores", "store_days",
    "ingest_runs", "ingest_run_chains", "silver_runs", "gold_runs", "gold_audit_findings",
    "gold_chain_prices", "chain_day_stores", "unconfirmed_prices", "chain_department_stats",
    "gold_price_history", "gold_price_history_fills",
    "gold_product_barcodes", "barcode_sightings", "online_shops", "online_prices",
]

# price_observations_v as migration 0046 defines it, recreated in the scratch
# schema so it reads the scratch tables
_MIGRATION_0046 = Path(__file__).resolve().parents[3] / "services" / "api" / "drizzle" / "0046_price_spans.sql"
PRICE_VIEW_SQL = _MIGRATION_0046.read_text().split("CREATE OR REPLACE VIEW", 1)[1].split(";", 1)[0]


@pytest.fixture
def conn():
    url = os.environ.get("DATABASE_URL")
    if not url:
        pytest.skip("DATABASE_URL is not set: point it at a throwaway Postgres with the drizzle migrations applied")
    try:
        c = psycopg.connect(url)
    except psycopg.OperationalError as e:
        pytest.skip(f"can't connect to DATABASE_URL: {e}")
    missing = [t for t in TABLES if c.execute("select to_regclass(%s)", (f"public.{t}",)).fetchone()[0] is None]
    if missing:
        c.close()
        pytest.skip(f"DATABASE_URL has no {', '.join(missing)}: apply services/api/drizzle/*.sql first")
    schema = f"qc_test_{uuid.uuid4().hex[:10]}"
    c.execute(f"create schema {schema}")
    for t in TABLES:
        c.execute(f"create table {schema}.{t} (like public.{t} including all)")
    # filled by the stamp_row_actor() trigger in the real schema
    for t in ("silver_products", "silver_products_staging"):
        c.execute(f"alter table {schema}.{t} alter column created_by"
                  f" set default '{SYSTEM_USER_IDS['claude-code']}'")
    c.execute(f"""create table {schema}.raw_entries (chain_slug text, raw_string text, description text,
        silver_product_id uuid, price numeric(10,2), regular_price numeric(10,2),
        unit_price numeric(10,2), is_promo boolean)""")
    c.execute(f"set search_path = {schema}, public")
    # Keep the mapping FK and the list trigger in the scratch schema.
    # LIKE INCLUDING ALL copies neither foreign keys nor triggers.
    c.execute(_MIGRATION_0046.with_name("0102_list_product_merges.sql").read_text())
    c.execute(_MIGRATION_0046.with_name("0115_sold_by_weight.sql").read_text())  # its newer resolve_list_items
    c.execute(f"create view {schema}.{PRICE_VIEW_SQL.strip()}")
    c.commit()
    try:
        yield c
    finally:
        c.rollback()
        c.read_only = False
        c.execute(f"drop schema {schema} cascade")
        c.commit()
        c.close()


class Seed:
    """Insert helpers returning the new row's id as a string."""

    def __init__(self, conn):
        self.conn = conn

    def _insert(self, table: str, **cols) -> str:
        names = ", ".join(cols)
        marks = ", ".join(["%s"] * len(cols))
        return str(self.conn.execute(
            f"insert into {table} ({names}) values ({marks}) returning id", list(cols.values())
        ).fetchone()[0])

    def chain(self, slug: str) -> str:
        return self._insert("chains", slug=slug, name=slug)

    def store(self, chain_id: str) -> str:
        return self._insert("stores", chain_id=chain_id, external_id=uuid.uuid4().hex[:8], name="store",
                            address="-", city="-")

    def category(self, name: str, parent_id: str | None = None, name_en: str | None = "x", id: str | None = None) -> str:
        cols = dict(name=name, name_en=name_en, parent_id=parent_id)
        if id:
            cols["id"] = id
        return self._insert("categories", **cols)

    def out_of_scope_departments(self) -> dict[str, str]:
        from categorize import OUT_OF_SCOPE_MAIN_CATEGORIES
        return {n: self.category(n, name_en=n) for n in sorted(OUT_OF_SCOPE_MAIN_CATEGORIES)}

    def manufacturer(self, name: str) -> str:
        return self._insert("manufacturers", name=name)

    def brand(self, name: str, name_en: str | None = "Brand", **cols) -> str:
        return self._insert("brands", canonical_name=name, canonical_name_en=name_en, **cols)

    def alias(self, brand_id: str, raw_text: str) -> str:
        return self._insert("brand_aliases", brand_id=brand_id, raw_text=raw_text)

    def silver(self, chain_id: str, raw_string: str, canonical_name: str | None = None, **cols) -> str:
        if cols.get("brand_id") and "brand_status" not in cols:
            cols["brand_status"] = "matched"
        return self._insert("silver_products", chain_id=chain_id, raw_string=raw_string,
                            canonical_name=canonical_name or raw_string, **cols)

    def gold(self, name: str = "Gold", members: list[str] = (), **cols) -> str:
        gid = self._insert("gold_products", canonical_name=name, **cols)
        for sid in members:
            self._insert("silver_products_gold_product", gold_product_id=gid, silver_product_id=sid,
                         confidence=0.9, source="auto")
        return gid


@pytest.fixture
def seed(conn):
    return Seed(conn)
