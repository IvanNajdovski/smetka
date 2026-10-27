#!/usr/bin/env python3
"""
Read archived blobs (via their day's manifest) and write price_observations
rows to Postgres, with product_id left NULL — matching is a separate later
phase (docs/SPEC.md §4), this is pure extraction.

Idempotent and re-runnable over any date range: writes upsert on the
(store_id, raw_string, observed_on) unique index, so replaying a parser fix
over already-parsed days updates existing rows rather than erroring or
duplicating them — product_id is deliberately excluded from the upsert's
UPDATE SET, so a re-parse never clobbers a match the matching pipeline made.

**Bulk-loaded, not row-by-row.** A single chain/day can be >100k rows (KAM
alone: ~1,700 items x 86 stores) — one round trip per INSERT doesn't keep up
at that volume (confirmed: a naive per-row version was still running after
several minutes on one day's archive). Every chain/day batch is COPYed into
an unlogged staging table, then upserted into price_observations in one
statement.

**Prerequisite: seed_stores.py must have been run first.** price_observations
.store_id is NOT NULL — a manifest entry for a store not yet in the `stores`
table is skipped with a warning, not silently dropped, but nothing gets
written for it either.

Run:
    uv run parse.py                    # today's manifest only
    uv run parse.py 2026-08-20 2026-08-28   # inclusive date range
"""

import json
import os
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

import db
from parsers import atanasovski, dim, dm_mk, eurofarm, kam, kipper, montenegro, ramstore, spar, stokomak, viola, vero, zegin, zito, zurmarket

ROOT = Path("../../data/archive")
BLOBS = ROOT / "blobs"
MANIFESTS = ROOT / "manifests"

PARSERS = {
    "vero": vero.parse,
    "kam": kam.parse,
    "ramstore": ramstore.parse,
    "kipper": kipper.parse,
    "stokomak": stokomak.parse,
    "zito": zito.parse,
    "zurmarket": zurmarket.parse,
    "dim": dim.parse,
    # spar.parse is ready but harmless to register early — see
    # archiver.py's CHAINS dict for why "spar" isn't archived yet (no
    # archived blobs means this entry is simply never invoked until then)
    "spar": spar.parse,
    "viola": viola.parse,
    "zegin": zegin.parse,
    "eurofarm": eurofarm.parse,
    "dm_mk": dm_mk.parse,
    "atanasovski": atanasovski.parse,
    "montenegro": montenegro.parse,
}

# matches "100" out of vero's "store=100&page=1", "73" out of kam's
# "store=73 (Радовиш)", and the whole slug out of ramstore's
# "store=ramstore-vardar" (no trailing "&"/" " to stop at) — not digits-only,
# ramstore's external_id is a WordPress slug, not a number
_STORE_LABEL_RE = re.compile(r"store=([^\s&]+)")

_STAGING_COLUMNS = (
    "store_id",
    "raw_string",
    "price",
    "unit_price",
    "description",
    "is_promo",
    "regular_price",
    "discount_pct",
    "promo_start",
    "promo_end",
    "in_stock",
    "barcode",
    "chain_sku",
    "observed_on",
)

_CREATE_STAGING_SQL = """
create temporary table if not exists price_observations_staging (
    store_id uuid not null,
    raw_string varchar(400) not null,
    price numeric(10,2) not null,
    unit_price numeric(10,2),
    description varchar(200),
    is_promo boolean not null,
    regular_price numeric(10,2),
    discount_pct numeric(5,2),
    promo_start date,
    promo_end date,
    in_stock boolean not null,
    barcode varchar(20),
    chain_sku varchar(60),
    observed_on date not null
)
"""

# silver_product_id is looked up here by silver's own key (chain, raw_string):
# build_silver_products.py links only the days that exist when a row is
# built, so without this every later day stayed unlinked (1.67M rows by
# 2026-10-08) and readers going through the link saw month-old prices.
_UPSERT_FROM_STAGING_SQL = f"""
insert into price_observations ({", ".join(_STAGING_COLUMNS)}, silver_product_id)
select {", ".join("s." + c for c in _STAGING_COLUMNS)}, sp.id
from price_observations_staging s
join stores st on st.id = s.store_id
left join silver_products sp on sp.chain_id = st.chain_id and sp.raw_string = s.raw_string
on conflict (store_id, raw_string, observed_on) do update set
    silver_product_id = coalesce(excluded.silver_product_id, price_observations.silver_product_id),
    price = excluded.price,
    unit_price = excluded.unit_price,
    description = excluded.description,
    is_promo = excluded.is_promo,
    regular_price = excluded.regular_price,
    discount_pct = excluded.discount_pct,
    promo_start = excluded.promo_start,
    promo_end = excluded.promo_end,
    in_stock = excluded.in_stock,
    barcode = excluded.barcode,
    chain_sku = excluded.chain_sku
"""


def load_blob(sha256: str) -> bytes:
    return (BLOBS / sha256[:2] / sha256[2:4] / sha256).read_bytes()


def store_lookup(conn, chain_slug: str) -> dict[str, str]:
    """{external_id: store_id} for one chain — one query, not N+1 per file."""
    rows = conn.execute(
        """
        select s.external_id, s.id
        from stores s
        join chains c on c.id = s.chain_id
        where c.slug = %s
        """,
        (chain_slug,),
    ).fetchall()
    return {external_id: store_id for external_id, store_id in rows}


def upsert_batch(conn, rows: list[tuple], observed_on: date) -> None:
    if not rows:
        return
    conn.execute("truncate price_observations_staging")
    with conn.cursor().copy(
        f"copy price_observations_staging ({', '.join(_STAGING_COLUMNS)}) from stdin"
    ) as copy:
        for row in rows:
            copy.write_row(row)
    conn.execute(_UPSERT_FROM_STAGING_SQL)


def fix_zero_price(row: dict) -> dict | None:
    """A price of 0 is never a real shelf price. Zito (one whole day,
    2026-08-31) and Kipper print 0 with the real price as the regular price:
    take that. With no regular price it's a freebie ("ТОРБА ... ГРАТИС"), a
    deposit item or an unreadable row: drop it (2026-10-27: 17,686 such
    rows pulled averages down and made chains look cheapest)."""
    if row["price"] is None or row["price"] > 0:
        return row
    regular = row.get("regular_price")
    if regular and regular > 0:
        return {**row, "price": regular, "is_promo": False, "discount_pct": None}
    return None


def parse_day(conn, day: date, chains: set[str] | None = None) -> None:
    manifest_path = MANIFESTS / f"{day.isoformat()}.json"
    if not manifest_path.exists():
        print(f"{day}: no manifest, skipping")
        return

    manifest = json.loads(manifest_path.read_text())
    for chain_slug, entry in manifest["chains"].items():
        if chains and chain_slug not in chains:
            continue
        parser = PARSERS.get(chain_slug)
        if parser is None:
            print(f"{day} {chain_slug}: no parser registered, skipping")
            continue

        stores = store_lookup(conn, chain_slug)
        # keyed by (store_id, raw_string) — the same conflict key as the DB's
        # unique index. A single COPY+ON CONFLICT statement can't touch the
        # same key twice, and real duplicates do occur (confirmed: ~0.3% of
        # one Vero store's rows repeat the same name across two of its pages
        # — a genuine chain-side catalog duplicate, not a parsing bug). Last
        # occurrence wins, same as a row-by-row upsert would do in order.
        batch: dict[tuple[str, str], tuple] = {}
        skipped_stores = set()
        total_unavailable = 0

        for f in entry["files"]:
            m = _STORE_LABEL_RE.match(f["label"])
            if not m:
                continue  # e.g. vero's "index" label — not a per-store file
            external_id = m.group(1)
            store_id = stores.get(external_id)
            if store_id is None:
                skipped_stores.add(external_id)
                continue

            blob = load_blob(f["sha256"])
            rows, unavailable = parser(blob)
            total_unavailable += unavailable
            for row in rows:
                row = fix_zero_price(row)
                if row is None:
                    continue
                batch[(store_id, row["raw_string"])] = (
                    store_id,
                    row["raw_string"],
                    row["price"],
                    row["unit_price"],
                    row.get("description"),
                    row["is_promo"],
                    row["regular_price"],
                    row["discount_pct"],
                    row["promo_start"],
                    row["promo_end"],
                    row["in_stock"],
                    row.get("barcode"),
                    row.get("chain_sku"),
                    day,
                )

        upsert_batch(conn, list(batch.values()), day)
        # commit per chain/day, not once at the end of the whole run() call —
        # a multi-day, multi-chain run can take 20-30+ minutes; committing
        # only at the very end means nothing is visible (or durable against a
        # crash/interrupt) until the entire run finishes. See root
        # CLAUDE.md's "Database snapshots — write, confirm, back up" section.
        conn.commit()

        if skipped_stores:
            print(
                f"{day} {chain_slug}: {len(skipped_stores)} store(s) not in "
                f"`stores` table yet, skipped — run seed_stores.py "
                f"(ids: {sorted(skipped_stores)})"
            )
        # unavailable-item count: policy decision 2026-09-01 (don't ingest
        # unavailable items at all — see parsers/vero.py's parse() for the
        # real motivating case, a stale "PIVO SKOPSKO 1.5L" listing at Spar)
        # means these rows never reach `batch` at all, so this count is the
        # only visibility into how many a chain's raw feed actually carried
        print(
            f"{day} {chain_slug}: {len(batch)} price_observations upserted "
            f"({total_unavailable} unavailable item(s) filtered)"
        )


def run(start: date, end: date, chains: set[str] | None = None) -> None:
    # each chain/day batch commits itself inside parse_day() — nothing left
    # to commit here, this connection just outlives the whole date range
    with db.connect() as conn:
        conn.execute(_CREATE_STAGING_SQL)
        conn.commit()
        day = start
        while day <= end:
            parse_day(conn, day, chains)
            day += timedelta(days=1)


if __name__ == "__main__":
    # CHAINS=zito,zurmarket,dim uv run parse.py   — restricts to a subset,
    # same idea as archiver.py's positional chain args (an env var here
    # instead, since parse.py's own positional args are already the date
    # range)
    _chains = {c.strip() for c in os.environ["CHAINS"].split(",")} if "CHAINS" in os.environ else None
    if len(sys.argv) == 1:
        today = date.today()
        run(today, today, _chains)
    elif len(sys.argv) == 3:
        run(
            datetime.strptime(sys.argv[1], "%Y-%m-%d").date(),
            datetime.strptime(sys.argv[2], "%Y-%m-%d").date(),
            _chains,
        )
    else:
        raise SystemExit("usage: parse.py [start-date end-date]  (YYYY-MM-DD)")
