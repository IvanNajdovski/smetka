#!/usr/bin/env python3
"""
Read HR files (fetched by hr_fetch.py) and write hr_price_observations rows
to Postgres. Same archive-then-parse split and staging-table upsert
pattern as parse_rs.py, but three genuinely different real formats
underneath (see hr_fetch.py's docstring for how each was confirmed live
2026-09-03) — one parse_*_file() per chain, all normalizing into the same
staging row shape.

**Number parsing reuses the same comma-vs-period heuristic parse_rs.py's
_num() already had to build** — confirmed live this isn't hypothetical:
Lidl HR's own CSV mixes conventions WITHIN one row (most price columns are
period-decimal — "0.45" — but its own "Sidrena_cijena" (anchor price)
column is comma-decimal — "0,45" — quoted specifically because the comma
would otherwise break the CSV). A single comma with exactly 2 trailing
digits is treated as decimal, anything else as a thousands separator.

**dm.hr's XLSX has real Excel text-prefix apostrophes on every text/code
cell** (openpyxl reads `'z bregov mlijeko...` and `'3120672` literally,
not as invisible formatting) and uses the literal string `'--` as its
"no value" sentinel for missing 30-day-low prices — both stripped here.
Its header row is also unreliable (`naziv + šifra` spans what are
genuinely two separate columns of real data — name, then SKU — the second
column's own header cell is blank) — parsed by fixed column position for
this chain specifically, not by header-name lookup like Konzum/Lidl.

Run:
    uv run parse_hr.py                        # today only
    uv run parse_hr.py 2026-09-01 2026-09-03   # inclusive date range
"""

import csv
import io
import os
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zipfile import ZipFile

import db

ROOT = Path(os.environ.get("ARCHIVE_ROOT", "../../data/archive")) / "hr"

_STAGING_COLUMNS = (
    "chain",
    "store_label",
    "product_name",
    "sku",
    "brand",
    "barcode",
    "category",
    "size_value",
    "size_unit",
    "price",
    "unit_price",
    "promo_price",
    "lowest_30_day_price",
    "anchor_price",
    "observed_on",
    "source_file",
)

_CREATE_STAGING_SQL = """
create temporary table if not exists hr_price_observations_staging (
    chain varchar(40) not null,
    store_label varchar(300),
    product_name varchar(400) not null,
    sku varchar(60),
    brand varchar(120),
    barcode varchar(20),
    category varchar(200),
    size_value numeric(12,3),
    size_unit varchar(16),
    price numeric(10,2),
    unit_price numeric(10,2),
    promo_price numeric(10,2),
    lowest_30_day_price numeric(10,2),
    anchor_price numeric(10,2),
    observed_on date not null,
    source_file varchar(400)
)
"""

# must match hr_price_observations_identity_idx exactly (services/api's
# schema.ts) — same lesson rs_price_observations_identity_idx's own
# comment documents learning the hard way, applied from the start here.
_UPSERT_FROM_STAGING_SQL = f"""
insert into hr_price_observations ({", ".join(_STAGING_COLUMNS)})
select {", ".join(_STAGING_COLUMNS)} from hr_price_observations_staging
on conflict (chain, (coalesce(store_label, '')), (coalesce(sku, '')), (coalesce(barcode, '')), observed_on) do update set
    product_name = excluded.product_name,
    brand = excluded.brand,
    barcode = excluded.barcode,
    category = excluded.category,
    size_value = excluded.size_value,
    size_unit = excluded.size_unit,
    price = excluded.price,
    unit_price = excluded.unit_price,
    promo_price = excluded.promo_price,
    lowest_30_day_price = excluded.lowest_30_day_price,
    anchor_price = excluded.anchor_price,
    source_file = excluded.source_file
"""


def _clean(value, max_len: int | None = None) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        value = value.strip().lstrip("'")  # Excel text-prefix apostrophe (dm.hr)
        if value in ("", "--", "-"):
            return None
        # real Lidl HR data confirmed live: JEDINICA_MJERE isn't always a
        # clean unit token, some rows carry a comma-joined multi-variant
        # note ("100g,120g,140g,130g") that exceeds size_unit's column
        # width — clamp defensively rather than crash the whole batch over
        # one messy free-text column
        return value[:max_len] if max_len else value
    return value


def _num(value, max_abs: float = 10**8):
    value = _clean(value)
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return float(value) if abs(value) < max_abs else None
    value = str(value)
    if "," in value and "." in value:
        value = value.replace(",", "")
    elif "," in value:
        # a lone comma is always a decimal comma in the HR files: "0,45" and
        # "0,9" (Lidl's anchor price), "1,5l" and "4,015l" (unit text). A
        # survey of every archived 2026-09-03 file found no thousands comma
        # anywhere (Konzum and dm write periods). The old "2 digits = decimal,
        # else thousands" rule from parse_rs.py stored 8,816 Lidl anchor
        # prices like "0,9" as 9.00 (fixed 2026-10-01).
        head, _, tail = value.rpartition(",")
        value = f"{head.replace(',', '')}.{tail}"
    try:
        parsed = float(value)
    except ValueError:
        return None
    return parsed if abs(parsed) < max_abs else None


_QTY_UNIT_RE = re.compile(r"^([\d.,]+)\s*([a-zA-Zа-яА-Я]*)$")


def _split_qty(value: str | None) -> tuple[float | None, str | None]:
    """Konzum's own "NETO KOLIČINA" column combines value+unit in one
    field ("0.05 kg", "1.00 ko") — split on the trailing unit letters."""
    value = _clean(value)
    if value is None:
        return None, None
    m = _QTY_UNIT_RE.match(value)
    if not m:
        return None, None
    return _num(m.group(1)), (m.group(2) or None)


def _store_label_from_filename(filename: str) -> str:
    # Konzum: "SUPERMARKET,ŽITNA 1A 10310 IVANIĆ GRAD,0204,92925,03.09.2026, 05-21.CSV"
    # Lidl:   "Supermarket 239_Ulica Poduzetnika_3_52470_Umag-Umago_1_15.07.2026_7.15h.csv"
    return Path(filename).stem


def parse_konzum_file(path: Path, observed_on: date) -> list[tuple]:
    store_label = _store_label_from_filename(path.name)
    rows: list[tuple] = []
    with path.open("r", encoding="utf-8", newline="", errors="replace") as f:
        reader = csv.DictReader(f)
        for row in reader:
            name = _clean(row.get("NAZIV PROIZVODA"), 400)
            if not name:
                continue
            size_value, size_unit = _split_qty(row.get("NETO KOLIČINA"))
            rows.append(
                (
                    "konzum",
                    store_label,
                    name,
                    _clean(row.get("ŠIFRA PROIZVODA"), 60),
                    _clean(row.get("MARKA PROIZVODA"), 120),
                    _clean(row.get("BARKOD"), 20),
                    _clean(row.get("KATEGORIJA PROIZVODA"), 200),
                    size_value,
                    (size_unit or "")[:16] or None,
                    _num(row.get("MALOPRODAJNA CIJENA")),
                    _num(row.get("CIJENA ZA JEDINICU MJERE")),
                    _num(row.get("MPC ZA VRIJEME POSEBNOG OBLIKA PRODAJE")),
                    _num(row.get("NAJNIŽA CIJENA U POSLJEDNIH 30 DANA")),
                    _num(row.get("SIDRENA CIJENA NA 2.5.2025")),
                    observed_on,
                    str(path.relative_to(ROOT)),
                )
            )
    return rows


def _parse_lidl_csv_rows(
    zf: ZipFile, csv_name: str, observed_on: date, source_label: str
) -> list[tuple]:
    store_label = _store_label_from_filename(Path(csv_name).name)
    with zf.open(csv_name) as fh:
        text = fh.read().decode("cp1250", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    rows: list[tuple] = []
    for row in reader:
        name = _clean(row.get("NAZIV"), 400)
        if not name:
            continue
        rows.append(
            (
                "lidl_hr",
                store_label,
                name,
                _clean(row.get("ŠIFRA"), 60),
                _clean(row.get("MARKA"), 120),
                _clean(row.get("BARKOD"), 20),
                _clean(row.get("KATEGORIJA_PROIZVODA"), 200),
                _num(row.get("NETO_KOLIČINA")),
                _clean(row.get("JEDINICA_MJERE"), 16),
                _num(row.get("MALOPRODAJNA_CIJENA")),
                _num(row.get("CIJENA_ZA_JEDINICU_MJERE")),
                _num(row.get("MPC_ZA_VRIJEME_POSEBNOG_OBLIKA_PRODAJE")),
                _num(row.get("NAJNIZA_CIJENA_U_POSLJ._30_DANA")),
                _num(row.get("Sidrena_cijena_na_02.05.2025")),
                observed_on,
                f"{source_label}::{csv_name}",
            )
        )
    return rows


def parse_lidl_zip(path: Path, observed_on: date) -> list[tuple]:
    """Confirmed live the daily zip's own internal shape is NOT stable day
    to day: the 15.07.2026 sample was double-nested (an outer zip
    containing one inner "Cjenik za DD.MM.YYYY.zip"), but 03.09.2026's real
    file has per-store CSVs directly at the top level, no inner zip at
    all — handle both rather than assuming either."""
    rows: list[tuple] = []
    with ZipFile(path) as outer:
        csv_names = [n for n in outer.namelist() if n.lower().endswith(".csv")]
        if csv_names:
            for csv_name in csv_names:
                rows.extend(_parse_lidl_csv_rows(outer, csv_name, observed_on, str(path.relative_to(ROOT))))
            return rows

        inner_names = [n for n in outer.namelist() if n.lower().endswith(".zip")]
        if not inner_names:
            print(f"      no CSVs or nested zip in {path.name}, skipping")
            return rows
        with outer.open(inner_names[0]) as inner_fh:
            inner_bytes = inner_fh.read()
        with ZipFile(io.BytesIO(inner_bytes)) as inner:
            for csv_name in [n for n in inner.namelist() if n.lower().endswith(".csv")]:
                rows.extend(
                    _parse_lidl_csv_rows(
                        inner, csv_name, observed_on, f"{path.relative_to(ROOT)}::{inner_names[0]}"
                    )
                )
    return rows


def parse_dm_file(path: Path, observed_on: date) -> list[tuple]:
    import openpyxl

    rows: list[tuple] = []
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.active
    for row in ws.iter_rows(min_row=4, values_only=True):
        if row is None or len(row) < 13:
            continue
        name = _clean(row[0], 400)
        if not name:
            continue
        rows.append(
            (
                "dm_hr",
                None,  # single national price list — no per-store granularity
                name,
                _clean(row[1], 60),
                _clean(row[2], 120),
                _clean(row[3], 20),
                _clean(row[4], 200),
                _num(row[5]),
                _clean(row[6], 16),
                _num(row[9]),
                _num(row[7]),
                _num(row[10]),
                _num(row[11]),
                _num(row[12]),
                observed_on,
                str(path.relative_to(ROOT)),
            )
        )
    wb.close()
    return rows


def parse_day(day: date) -> list[tuple]:
    rows: list[tuple] = []
    for chain, glob_pat, parser in (
        ("konzum", "konzum/*/*.CSV", parse_konzum_file),
        ("konzum", "konzum/*/*.csv", parse_konzum_file),
        ("lidl_hr", "lidl_hr/*/*.zip", parse_lidl_zip),
        ("dm_hr", "dm_hr/*/*.xlsx", parse_dm_file),
    ):
        day_dir = ROOT / chain / day.isoformat()
        if not day_dir.exists():
            continue
        for path in sorted(ROOT.glob(glob_pat)):
            if path.parent.name != day.isoformat():
                continue
            try:
                rows.extend(parser(path, day))
            except Exception as e:  # noqa: BLE001
                print(f"      failed to parse {path}: {e}")
    return rows


# matches the DB's own COALESCE-wrapped unique index exactly (chain,
# store_label, sku, barcode, observed_on) — same "last occurrence wins"
# in-memory dedup parse_rs.py already needed for its own genuinely
# multi-row-per-identity source. Real cause here: Lidl HR "sort."
# (assortment) SKUs list several flavor sub-variants under one
# sku+barcode (confirmed live: "Nescafé Cappuccino sort.", same price,
# 4 different unit_price rows for 4 real flavor weights) — a small
# fraction of rows (~2% of the full corpus), not a systemic identity
# problem, so collapsing to one row per identity is the right tradeoff
# here rather than growing the key further.
def _dedupe(rows: list[tuple]) -> list[tuple]:
    by_key: dict[tuple, tuple] = {}
    for row in rows:
        chain, store_label, _name, sku, _brand, barcode = row[:6]
        key = (chain, store_label or "", sku or "", barcode or "", row[14])
        by_key[key] = row  # last occurrence wins — rows are in file order
    return list(by_key.values())


def load_and_upsert(conn, rows: list[tuple]) -> int:
    if not rows:
        return 0
    rows = _dedupe(rows)
    with conn.cursor() as cur:
        cur.execute(_CREATE_STAGING_SQL)
        cur.execute("truncate hr_price_observations_staging")
        with cur.copy(
            f"copy hr_price_observations_staging ({', '.join(_STAGING_COLUMNS)}) from stdin"
        ) as copy:
            for row in rows:
                copy.write_row(row)
        cur.execute(_UPSERT_FROM_STAGING_SQL)
    conn.commit()
    return len(rows)


def run(start: date, end: date) -> None:
    conn = db.connect()
    try:
        day = start
        while day <= end:
            print(f"{day.isoformat()}:")
            rows = parse_day(day)
            n = load_and_upsert(conn, rows)
            print(f"  {n} rows upserted")
            day += timedelta(days=1)
    finally:
        conn.close()


if __name__ == "__main__":
    if len(sys.argv) >= 3:
        run(date.fromisoformat(sys.argv[1]), date.fromisoformat(sys.argv[2]))
    else:
        today = date.today()
        run(today, today)
