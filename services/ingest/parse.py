#!/usr/bin/env python3
"""
Read archived blobs (via their day's manifest) and write the price tables
(raw_products, prices, price_stores, store_days; docs/price-storage.md)
through price_store.write_chain_day(), one chain/day at a time.

Idempotent and re-runnable over any date range, in any order: a re-parsed
day replaces that day's rows and a day parsed out of order is fitted
between its neighbours, so the result is what a date-order run gives.
Silver links are set on raw_products from silver's (chain, raw_string),
and a re-parse never clears one.

Each chain/day is COPYed into a temp table and written in a few set-based
statements (a chain/day can be >100k rows: KAM ~1,700 items x 86 stores),
and committed on its own.

**Prerequisite: seed_stores.py must have been run first.** A manifest entry
for a store not yet in `stores` is skipped with a warning.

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
import pack_archive
import run_log
from price_store import write_chain_day
from parsers import UnreadableStoreFile
from parsers import amaro, atanasovski, coslovemetics, dim, dm_mk, eurofarm, kam, kipper, montenegro, ramstore, spar, stokomak, tinex, viola, vero, zegin, zito, zurmarket

ROOT = Path("../../data/archive")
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
    "amaro": amaro.parse,
    "tinex": tinex.parse,
    "zegin": zegin.parse,
    "eurofarm": eurofarm.parse,
    "coslovemetics": coslovemetics.parse,
    "dm_mk": dm_mk.parse,
    "atanasovski": atanasovski.parse,
    "montenegro": montenegro.parse,
}

# matches "100" out of vero's "store=100&page=1", "73" out of kam's
# "store=73 (Радовиш)", and the whole slug out of ramstore's
# "store=ramstore-vardar" (no trailing "&"/" " to stop at) — not digits-only,
# ramstore's external_id is a WordPress slug, not a number
_STORE_LABEL_RE = re.compile(r"store=([^\s&]+)")

def load_blob(sha256: str) -> bytes:
    return pack_archive.read_blob(sha256, ROOT)  # raw, or from its day's pack


def store_lookup(conn, chain_slug: str) -> tuple[str | None, dict[str, str]]:
    """The chain's id and {external_id: store_id} — one query, not N+1 per file."""
    rows = conn.execute(
        """
        select c.id, s.external_id, s.id
        from chains c
        left join stores s on s.chain_id = c.id
        where c.slug = %s
        """,
        (chain_slug,),
    ).fetchall()
    chain_id = str(rows[0][0]) if rows else None
    return chain_id, {external_id: str(store_id) for _, external_id, store_id in rows if store_id}


# Prices up to this are placeholders, not shelf prices: Zegin's 0.01 gifts
# ("GRATIS HIPP CASKA", "FREZ.BEAUTY BLENDER"), Zito's 0.10 vouchers, Viola's
# 0.10 boxes and samples. None of the 471 such rows (2026-11-04) ever had a
# real price.
PLACEHOLDER_PRICE_MAX = 0.11
# ...except a single gram or ml sold by the unit (Viola "AQUA DESTILATA 1ml"
# 0.02); 0.01 is always a placeholder ("TESTER-FREZ.COLOR EYE BALM 1ml.")
_UNIT_DOSE = re.compile(r"(?<![\d.,])1\s?(ml|мл|g|gr|г|гр)\b", re.I)


def fix_zero_price(row: dict) -> dict | None:
    """A price of 0 (or a placeholder up to PLACEHOLDER_PRICE_MAX) is never a
    real shelf price. Zito (one whole day, 2026-08-31) and Kipper print 0
    with the real price as the regular price: take that. With no regular
    price it's a freebie ("ТОРБА ... ГРАТИС"), a voucher, a deposit item or an
    unreadable row: drop it (2026-10-27: 17,686 such rows pulled averages
    down and made chains look cheapest)."""
    if row["price"] is None or row["price"] > PLACEHOLDER_PRICE_MAX:
        return row
    if row["price"] > 0.01 and _UNIT_DOSE.search(row.get("raw_string") or ""):
        return row
    regular = row.get("regular_price")
    if regular and regular > PLACEHOLDER_PRICE_MAX:
        return {**row, "price": regular, "is_promo": False, "discount_pct": None}
    return None


PREVIOUS_PRICE_DAYS = 60


def previous_prices(conn, chain_id: str, day: date) -> dict[str, float]:
    """{chain_sku: price} of each listing's price on its last day seen before
    `day` (within PREVIOUS_PRICE_DAYS), for a parser that weighs a doubtful
    reading against it (dm). A SKU whose listings showed different prices
    on that day is left out: dm OCR once made two listings of one SKU, and
    either price could be the misread one (Mr. Proper at 67 and 165,
    2026-11-22..12-02). A re-parse of `day` ignores the day's own rows."""
    rows = conn.execute(
        """with spans as (
             select rp.chain_sku, p.price, least(ps.last_seen, %(before)s) as seen
             from raw_products rp join prices p on p.raw_product_id = rp.id
             join price_stores ps on ps.price_id = p.id
             where rp.chain_id = %(chain)s and rp.chain_sku is not null
               and ps.first_seen < %(day)s and ps.last_seen >= %(since)s),
           latest as (
             select chain_sku, max(seen) as seen from spans group by chain_sku)
           select s.chain_sku, min(s.price)
           from spans s join latest l on l.chain_sku = s.chain_sku and l.seen = s.seen
           group by s.chain_sku
           having count(distinct s.price) = 1""",
        {"chain": chain_id, "day": day, "before": day - timedelta(days=1),
         "since": day - timedelta(days=PREVIOUS_PRICE_DAYS)}).fetchall()
    return {sku: float(price) for sku, price in rows}


def read_chain_day(conn, chain_slug: str, entry: dict, parser,
                   day: date | None = None) -> tuple[str | None, dict, set[str], set[str], int]:
    """Parses one chain's files of a manifest day, without writing:
    (chain_id, {(store_id, raw_string): row}, store ids read, unknown
    external ids, unavailable-item count). check_price_store.py reuses it to
    compare the archive with what was stored."""
    chain_id, stores = store_lookup(conn, chain_slug)
    # one row per (store_id, raw_string): real duplicates do occur
    # (~0.3% of one Vero store's rows repeat the same name across two of
    # its pages, a chain-side catalog duplicate). Last occurrence wins.
    batch: dict[tuple[str, str], dict] = {}
    # every store file read, even one with no rows: a day the store's
    # list was read but a listing wasn't on it ends that listing's span
    parsed_stores: set[str] = set()
    skipped_stores = set()
    unreadable_stores: list[str] = []
    total_unavailable = 0

    # files that belong to no store (dm's text index) are context for a
    # parser that asks for it (`parser.with_context`)
    extras = {f["label"]: f["sha256"] for f in entry["files"] if not _STORE_LABEL_RE.match(f["label"])}
    with_context = getattr(parser, "with_context", None)
    previous = (previous_prices(conn, chain_id, day)
                if day and chain_id and getattr(with_context, "wants_previous", False) else None)

    def load_extra(label: str) -> bytes | None:
        return load_blob(extras[label]) if label in extras else None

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
        try:
            if previous is not None:
                rows, unavailable = with_context(blob, f["label"], load_extra, previous)
            else:
                rows, unavailable = with_context(blob, f["label"], load_extra) if with_context else parser(blob)
        except UnreadableStoreFile as e:
            # not counted as read: its spans carry on rather than end
            unreadable_stores.append(external_id)
            print(f"{chain_slug}: store {external_id} file unreadable, skipped ({e})")
            continue
        parsed_stores.add(store_id)
        total_unavailable += unavailable
        for row in rows:
            row = fix_zero_price(row)
            if row is None:
                continue
            batch[(store_id, row["raw_string"])] = {
                "store_id": store_id,
                **{k: row.get(k) for k in ("raw_string", "price", "unit_price", "regular_price", "discount_pct",
                                           "is_promo", "promo_start", "promo_end", "in_stock", "description",
                                           "barcode", "chain_sku")},
            }
    if unreadable_stores and not parsed_stores:
        # nothing usable at all: fail the chain so the next poll retries it
        raise RuntimeError(f"{chain_slug}: every store file unreadable ({len(unreadable_stores)})")
    return chain_id, batch, parsed_stores, skipped_stores, total_unavailable


def parse_day(conn, day: date, chains: set[str] | None = None) -> list[str]:
    """Parse each chain's files for `day`. A chain that fails is rolled
    back and the others go on; returns the failed chains."""
    failed = []
    manifest_path = MANIFESTS / f"{day.isoformat()}.json"
    if not manifest_path.exists():
        print(f"{day}: no manifest, skipping")
        return failed

    manifest = json.loads(manifest_path.read_text())
    for chain_slug, entry in manifest["chains"].items():
        if chains and chain_slug not in chains:
            continue
        parser = PARSERS.get(chain_slug)
        if parser is None:
            print(f"{day} {chain_slug}: no parser registered, skipping")
            continue

        run_log.chain_parse(chain_slug, "running")
        try:
            chain_id, batch, parsed_stores, skipped_stores, total_unavailable = read_chain_day(conn, chain_slug, entry, parser, day)
            counts = write_chain_day(conn, chain_id, day, list(batch.values()), parsed_stores) if parsed_stores else {}
        except Exception as e:  # noqa: BLE001 — one chain failing must not stop the others
            conn.rollback()
            print(f"{day} {chain_slug}: parse FAILED: {e!r}")
            run_log.chain_parse(chain_slug, "failed", error=repr(e)[:500])
            failed.append(chain_slug)
            continue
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
            f"{day} {chain_slug}: {len(batch)} rows from {len(parsed_stores)} store file(s); "
            f"{counts.get('new_prices', 0)} new prices, {counts.get('extended', 0)} spans extended, "
            f"{counts.get('inserted', 0)} started ({total_unavailable} marked unavailable)"
        )
        choices = getattr(getattr(parser, "with_context", None), "choices", None)
        if choices:
            # how each row's price was settled (dm: OCR vs its page text)
            print(f"{day} {chain_slug}: prices {dict(sorted(choices.items()))}")
            choices.clear()
        run_log.chain_parse(chain_slug, "ok", day=day, rows=len(batch), stores=len(parsed_stores),
                            new_prices=counts.get("new_prices", 0))
    return failed


def run(start: date, end: date, chains: set[str] | None = None) -> None:
    # each chain/day batch commits itself inside parse_day() — nothing left
    # to commit here, this connection just outlives the whole date range
    failed = []
    with db.connect() as conn:
        day = start
        while day <= end:
            failed += [f"{day} {c}" for c in parse_day(conn, day, chains)]
            day += timedelta(days=1)
    if failed:
        raise SystemExit(f"parse failed for: {', '.join(failed)}")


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
