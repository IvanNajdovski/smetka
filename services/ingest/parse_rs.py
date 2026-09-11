#!/usr/bin/env python3
"""
Read RS blobs (fetched by rs_fetch.py) and write rs_price_observations rows
to Postgres. Idempotent and re-runnable over any date range, same contract
as parse.py's MK side, but a genuinely different source shape underneath —
see rs_fetch.py's module docstring for the real findings this is built on
(UTF-16LE encoding, period decimals, no store/outlet granularity).

**Not every `.csv` resource an org publishes is actually price data.** Some
orgs (univerexport, gomex, qvattro...) publish a second `.csv` alongside
the real price list that's a store/category codebook instead — filenames
aren't a reliable way to tell them apart (no consistent naming across the
28 orgs). This file checks the real header row against the prescribed
14-column schema (specifically: does "Barkod" appear as a column) rather
than trusting the filename — skips anything that doesn't match, with a
printed note, rather than erroring or guessing.

**Encoding and delimiter are sniffed per file, not assumed.** Confirmed
live (rs_fetch.py's docstring) that IDEA's file is UTF-16LE with a BOM,
period-decimal — contradicting the original planning brief's claim of
UTF-8/comma-decimal. Other traders may genuinely differ (the brief's own
hedge), so nothing here is hardcoded to one encoding or delimiter.

**Only the main price-list `.csv` is parsed here.** Auxiliary files (store
lists like DIS's formati-i-adrese-marketa.xlsx, secondary-barcode maps like
VUM's sekundarni-barkodovi.xls) are deliberately deferred — real, but a
separate later step (see docs/INGEST_BRIEF.md's own build order, which
sequences these after the main parsers too), not silently dropped.

Run:
    uv run parse_rs.py                      # today's index only
    uv run parse_rs.py 2026-08-20 2026-08-29  # inclusive date range
"""

import csv
import gzip
import io
import json
import os
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

import db

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive")) / "rs"

# the prescribed schema's own column names — checked against a file's real
# header before trusting it's price data, not just any .csv an org happens
# to publish (see module docstring)
_REQUIRED_HEADERS = {"barkod proizvoda", "redovna cena", "naziv proizvoda"}

# "utf-16" (unqualified) rather than "-le"/"-be": the generic codec both
# auto-detects byte order from the BOM AND strips it during decode, which
# matters once decoding is streamed through TextIOWrapper (see parse_file) —
# an explicit "-le"/"-be" codec leaves a literal U+FEFF glued to the first
# header instead (confirmed live: "﻿KATEGORIJA", "kategorija" lookups all
# silently missed, every row's category came out None).
_BOM_ENCODINGS = [
    (b"\xff\xfe", "utf-16"),
    (b"\xfe\xff", "utf-16"),
    (b"\xef\xbb\xbf", "utf-8-sig"),
]

_STAGING_COLUMNS = (
    "trader",
    "trader_format",
    "category",
    "category_name",
    "product_name",
    "brand",
    "barcode",
    "unit",
    "regular_price",
    "unit_price",
    "promo_price",
    "promo_start",
    "promo_end",
    "vat_rate",
    "price_list_date",
    "observed_on",
    "source_file",
)

_CREATE_STAGING_SQL = """
create temporary table if not exists rs_price_observations_staging (
    trader varchar(120) not null,
    trader_format varchar(200),
    category varchar(200),
    category_name varchar(200),
    product_name varchar(400) not null,
    brand varchar(120),
    barcode varchar(20),
    unit varchar(20),
    regular_price numeric(10,2),
    unit_price numeric(10,2),
    promo_price numeric(10,2),
    promo_start date,
    promo_end date,
    vat_rate numeric(5,2),
    price_list_date date,
    observed_on date not null,
    source_file varchar(400)
)
"""

# product_name deliberately dropped from the ON CONFLICT target 2026-09-01
# — real bug fixed live: this target has to match the DB's actual unique
# index exactly (services/api/src/modules/database/schema.ts's
# rs_price_observations_identity_idx, fixed the same day — see that
# column's own comment for the full incident) or Postgres silently treats
# a later run's differently-worded "latest" row as a brand-new row instead
# of updating the existing one. product_name now goes in the UPDATE SET
# list instead, same as every other non-key column — it's not part of the
# identity any more, but it still needs to track the latest value.
#
# trader_format/barcode wrapped in COALESCE(..., '') — second real bug
# found live the same day, testing the fix above: a real re-parse
# immediately re-accumulated 49,317 fresh duplicates among rows with a
# null trader_format (Postgres never treats two NULLs as equal in a plain
# unique index, so those rows bypassed ON CONFLICT entirely regardless of
# the first fix). Must match the DB's own COALESCE-wrapped expression
# index exactly, same reasoning as dropping product_name above.
_UPSERT_FROM_STAGING_SQL = f"""
insert into rs_price_observations ({", ".join(_STAGING_COLUMNS)})
select {", ".join(_STAGING_COLUMNS)} from rs_price_observations_staging
on conflict (trader, (coalesce(trader_format, '')), (coalesce(barcode, '')), observed_on) do update set
    product_name = excluded.product_name,
    category = excluded.category,
    category_name = excluded.category_name,
    brand = excluded.brand,
    unit = excluded.unit,
    regular_price = excluded.regular_price,
    unit_price = excluded.unit_price,
    promo_price = excluded.promo_price,
    promo_start = excluded.promo_start,
    promo_end = excluded.promo_end,
    vat_rate = excluded.vat_rate,
    price_list_date = excluded.price_list_date,
    source_file = excluded.source_file
"""


def sniff_encoding(raw: bytes) -> str:
    for bom, enc in _BOM_ENCODINGS:
        if raw.startswith(bom):
            return enc
    return "utf-8"


def sniff_delimiter(header_line: str) -> str:
    counts = {d: header_line.count(d) for d in (";", ",", "\t")}
    return max(counts, key=counts.get)


def _clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


# Postgres numeric(10,2)'s real range is |value| < 10**8 — a price field
# that exceeds this crashes the whole COPY batch, not just that one row.
# Verified live 2026-08-30: IDEA's file isn't a current-price snapshot, it's
# a full weekly time series — the same barcode+trader_format repeats once
# per "Datum cenovnika" (price-list date), ~22 weeks deep in this one file
# (2025-10-13 through 2026-03-09+). The unit_price=216000000.00 case is a
# one-week typo in the very first (2025-10-13) snapshot, corrected by IDEA
# themselves the following week to 216000.00 and stable ever since — not a
# persistent systematic error. This bounds check stays regardless (a stray
# bad week from any org could still crash the whole COPY batch), same
# "never trust the chain's own unit-price column" pattern already
# documented for MK (see price_observations.unit_price's own comment in
# schema.ts).
_PRICE_MAX_ABS = 10**8


def _num(value: str | None, max_abs: float = _PRICE_MAX_ABS):
    value = _clean(value)
    if value is None:
        return None
    if "," in value and "." in value:
        value = value.replace(",", "")  # comma = thousands separator
    elif "," in value:
        # single comma: decimal iff exactly 2 digits follow (European style),
        # otherwise it's a thousands separator with nothing after the last group
        head, _, tail = value.rpartition(",")
        value = f"{head}.{tail}" if len(tail) == 2 else head.replace(",", "") + tail
    try:
        parsed = float(value)
    except ValueError:
        return None
    return parsed if abs(parsed) < max_abs else None


def _date(value: str | None):
    value = _clean(value)
    if value is None:
        return None
    try:
        return datetime.strptime(value, "%d-%m-%Y").date()
    except ValueError:
        return None


def load_index(day: date) -> list[dict]:
    index_path = ROOT / f"index-{day.isoformat()}.json"
    if not index_path.exists():
        return []
    return json.loads(index_path.read_text())


def _sniff(path: Path) -> tuple[str, str]:
    # peek at a small decompressed prefix rather than the whole file — the
    # header line is all that's needed to sniff encoding/delimiter, and
    # decompressing everything just for this defeats the point of streaming
    # the rest of parse_file (see its docstring below)
    with gzip.GzipFile(path) as f:
        prefix = f.read(65536)
    encoding = sniff_encoding(prefix)
    header_line = prefix.decode(encoding, errors="replace").splitlines()[0]
    return encoding, sniff_delimiter(header_line)


def parse_file(path: Path, trader: str, observed_on: date) -> list[tuple]:
    # Streamed, not loaded whole: IDEA's real file is 98MB compressed but
    # ~935MB decompressed (3.27M lines), and the old
    # decompress-then-decode-then-splitlines-then-rejoin-into-StringIO chain
    # held 3-4 full copies of that in memory simultaneously — observed live
    # 2026-08-30 peaking at 7.15GB RSS for that one file alone, with the
    # host down to ~1GB free and swap nearly exhausted. Fixed by decoding
    # straight off the gzip stream via TextIOWrapper, so csv.reader pulls
    # one line at a time instead of the whole file existing in memory at
    # once — peak memory now scales with the deduped output (`rows`, one
    # entry per unique key — 111,715 for IDEA, not 3.27M) rather than the
    # raw file size. `newline=""` is the csv module's own documented
    # recommendation (not the old manual splitlines()/join() CRLF
    # workaround) — it hands \r\n-terminated lines to csv.reader as-is and
    # lets the module's own line-ending handling deal with them, rather
    # than TextIOWrapper's universal-newline translation doing it first.
    encoding, delimiter = _sniff(path)
    with gzip.GzipFile(path) as raw_stream:
        text_stream = io.TextIOWrapper(raw_stream, encoding=encoding, errors="replace", newline="")
        reader = csv.DictReader(text_stream, delimiter=delimiter)
        headers = {(h or "").strip().lower() for h in (reader.fieldnames or [])}
        if not _REQUIRED_HEADERS.issubset(headers):
            print(f"      not a price file (headers: {sorted(headers)[:5]}...), skipping")
            return []

        # DictReader keys are the exact header strings — build a case-insensitive lookup once
        key_by_lower = {(k or "").strip().lower(): k for k in (reader.fieldnames or [])}

        def get(row: dict, name: str) -> str | None:
            key = key_by_lower.get(name)
            return row.get(key) if key else None

        # keyed by (trader, trader_format, barcode, observed_on) — the same
        # conflict key as the DB's unique index (product_name deliberately
        # NOT included, see the key construction below for the real
        # 2026-09-01 incident this matches). A single COPY+ON CONFLICT
        # statement can't touch the same key twice in one command
        # (confirmed live: "ON CONFLICT DO UPDATE command cannot affect row a
        # second time" crashed the whole batch on IDEA's real duplicate
        # barcode+product across its 5 format variants, before trader_format
        # was added to the identity key) — dedupe defensively in Python too,
        # same "last occurrence wins" pattern parse.py already uses for MK's
        # own real chain-side catalog duplicates.
        #
        # This key does NOT include "Datum cenovnika" (price_list_date), and
        # that turns out to matter a lot here: IDEA's file is a full weekly
        # time series, not a current snapshot — the same barcode+trader_format
        # repeats once per price-list date, ~22 weeks deep in one file. Rows
        # are in chronological order, so "last occurrence wins" keeps the most
        # recent week's price as this day's observation — the right behavior
        # for "what does this cost right now" — but it also means every parse
        # run silently discards ~97% of each file's rows: the multi-month price
        # HISTORY these orgs already publish for free is being thrown away,
        # not stored. Deliberately not changed yet (would need price_list_date
        # in the identity key and a real decision about how much history to
        # actually keep) — flagged here rather than fixed unilaterally, see
        # services/ingest/CLAUDE.md's RS section.
        rows: dict[tuple, tuple] = {}
        for row in reader:
            product_name = _clean(get(row, "naziv proizvoda"))
            regular_price = _num(get(row, "redovna cena"))
            if not product_name or regular_price is None:
                continue  # can't record an observation without these
            trader_format = _clean(get(row, "naziv trgovca - formata*")) or _clean(
                get(row, "naziv trgovca - formata")
            )
            barcode = _clean(get(row, "barkod proizvoda"))
            # key does NOT include product_name (fixed 2026-09-01, same day
            # as the DB index below) — a real live crash proved why: once
            # product_name was dropped from the DB's own unique index, two
            # rows differing only by product_name could still both reach
            # the same COPY+ON CONFLICT batch and collide on the (trader,
            # trader_format, barcode, observed_on) tuple the DB now
            # actually enforces, hitting "ON CONFLICT DO UPDATE command
            # cannot affect row a second time" — this dict key has to match
            # the DB's unique index exactly, not just approximately, or
            # this exact crash resurfaces. See
            # services/api/src/modules/database/schema.ts's
            # rs_price_observations_identity_idx comment for the full
            # incident this was fixed alongside.
            rows[(trader, trader_format, barcode, observed_on)] = (
                trader,
                trader_format,
                _clean(get(row, "kategorija")),
                _clean(get(row, "naziv kategorije")),
                product_name,
                _clean(get(row, "robna marka")),
                barcode,
                _clean(get(row, "jedinica mere")),
                regular_price,
                _num(get(row, "cena po jedinici mere")),
                _num(get(row, "snižena cena")) or _num(get(row, "snizena cena")),
                _date(get(row, "datum početka sniženja")) or _date(get(row, "datum pocetka snizenja")),
                _date(get(row, "datum kraja sniženja")) or _date(get(row, "datum kraja snizenja")),
                _num(get(row, "stopa pdv"), max_abs=1000),  # column is numeric(5,2)
                _date(get(row, "datum cenovnika")),
                observed_on,
                str(path.relative_to(ROOT)),
            )
        return list(rows.values())


def upsert_batch(conn, rows: list[tuple]) -> None:
    if not rows:
        return
    conn.execute("truncate rs_price_observations_staging")
    with conn.cursor().copy(
        f"copy rs_price_observations_staging ({', '.join(_STAGING_COLUMNS)}) from stdin"
    ) as copy:
        for row in rows:
            copy.write_row(row)
    conn.execute(_UPSERT_FROM_STAGING_SQL)


def parse_day(conn, day: date) -> None:
    entries = load_index(day)
    if not entries:
        print(f"{day}: no RS index, skipping")
        return

    by_trader: dict[str, int] = {}
    for entry in entries:
        if entry.get("format") != "csv" or entry.get("status") != "new":
            continue  # only freshly-fetched CSVs carry a real file at today's path — see module docstring
        path = Path(entry["path"])
        if not path.exists():
            continue

        trader = entry["org"]
        print(f"{day} {trader}: {entry['resource']}")
        rows = parse_file(path, trader, day)
        if not rows:
            continue

        # commit per file, not once at the end of run() — a crash parsing
        # one trader's file (a real anomaly already hit live: a source data
        # value outside numeric(10,2)'s range crashed the whole COPY) must
        # not roll back every other trader's already-successful data. Same
        # lesson already learned the hard way in llm_match.py this session.
        upsert_batch(conn, rows)
        conn.commit()
        by_trader[trader] = by_trader.get(trader, 0) + len(rows)

    for trader, n in by_trader.items():
        print(f"{day} {trader}: {n} rs_price_observations upserted")


def run(start: date, end: date) -> None:
    with db.connect() as conn:
        conn.execute(_CREATE_STAGING_SQL)
        day = start
        while day <= end:
            parse_day(conn, day)
            day += timedelta(days=1)
        conn.commit()


if __name__ == "__main__":
    if len(sys.argv) == 1:
        today = date.today()
        run(today, today)
    elif len(sys.argv) == 3:
        run(
            datetime.strptime(sys.argv[1], "%Y-%m-%d").date(),
            datetime.strptime(sys.argv[2], "%Y-%m-%d").date(),
        )
    else:
        raise SystemExit("usage: parse_rs.py [start-date end-date]  (YYYY-MM-DD)")
