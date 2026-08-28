#!/usr/bin/env python3
"""
Scrape pricelist.vero.com.mk -> raw HTML archive + tidy price observations.

Run daily. Archives raw HTML first (cheap, irreversible if you skip it),
then parses. If your parser turns out to be wrong, you can re-parse the
archive; you can never re-download yesterday.

    pip install requests pandas lxml beautifulsoup4
    python vero_scrape.py
"""

import re
import sqlite3
import time
from datetime import date
from pathlib import Path

import pandas as pd
import requests
from bs4 import BeautifulSoup

BASE = "https://pricelist.vero.com.mk"
TODAY = date.today().isoformat()
RAW = Path("raw") / "vero" / TODAY
DB = Path("prices.db")
DELAY = 1.0          # seconds between requests; be polite
MAX_PAGES = 200      # safety stop per store

session = requests.Session()
session.headers["User-Agent"] = "price-project/0.1 (personal project; contact: you@example.com)"


def get(url):
    r = session.get(url, timeout=30)
    if r.status_code == 404:
        return None
    r.raise_for_status()
    # site is Cyrillic; trust the declared charset, fall back to utf-8
    if not r.encoding or r.encoding.lower() == "iso-8859-1":
        r.encoding = r.apparent_encoding or "utf-8"
    return r.text


def discover_stores():
    """Find store ids from index.html. Falls back to a manual list if the
    index isn't shaped how we expect -- CHECK THIS FIRST by opening index.html."""
    html = get(f"{BASE}/index.html")
    if html is None:
        raise SystemExit("no index.html -- open the site and find how stores are listed")
    (RAW).mkdir(parents=True, exist_ok=True)
    (RAW / "index.html").write_text(html, encoding="utf-8")

    soup = BeautifulSoup(html, "lxml")
    stores = {}
    for a in soup.find_all("a", href=True):
        m = re.search(r"(\d+)_1\.html", a["href"])
        if m:
            stores[m.group(1)] = a.get_text(strip=True) or f"store {m.group(1)}"
    return stores


def fetch_store(store_id):
    """Walk N_1.html, N_2.html ... until a page 404s or has no table."""
    pages = []
    for page in range(1, MAX_PAGES + 1):
        url = f"{BASE}/{store_id}_{page}.html"
        html = get(url)
        if html is None:
            break
        (RAW / f"{store_id}_{page}.html").write_text(html, encoding="utf-8")
        try:
            tables = pd.read_html(html)
        except ValueError:
            break
        # the price table is the widest one on the page
        tables = [t for t in tables if t.shape[1] >= 8]
        if not tables:
            break
        pages.append(max(tables, key=lambda t: t.shape[1]))
        time.sleep(DELAY)
    return pages


COLS = {
    "Назив на стока": "name",
    "Продажна цена   (со ДДВ)": "price",
    "Единечна цена": "unit_price_raw",   # unreliable, keep but don't trust
    "Достапност во   продажен објект": "in_stock",
    "Опис на стока": "category",
    "Редовна цена   (со ДДВ)": "regular_price",
    "Цена со попуст   (со ДДВ)": "promo_price",
    "Попуст (%)": "discount_pct",
    "Вид на продажно потикнување": "promo_type",
    "Времетраење на промоција или попуст": "promo_period",
}

SIZE_RE = re.compile(
    r"(\d+(?:[.,]\d+)?)\s*(КГ|Г|ГР|Л|МЛ|KG|G|L|ML)\b|(\d+)\s*[/X]\s*(\d+)",
    re.IGNORECASE,
)


def normalise(df, store_id):
    df = df.copy()
    df.columns = [re.sub(r"\s+", " ", str(c)).strip() for c in df.columns]
    lookup = {re.sub(r"\s+", " ", k).strip(): v for k, v in COLS.items()}
    df = df.rename(columns=lookup)
    df = df[[c for c in COLS.values() if c in df.columns]]

    for c in ("price", "regular_price", "promo_price", "discount_pct"):
        if c in df:
            df[c] = pd.to_numeric(
                df[c].astype(str).str.replace(r"[^\d.,]", "", regex=True).str.replace(",", "."),
                errors="coerce",
            )

    if "in_stock" in df:
        df["in_stock"] = df["in_stock"].astype(str).str.strip().eq("Да")

    # split "19/08/2026 - 01/09/2026"
    if "promo_period" in df:
        parts = df["promo_period"].astype(str).str.split("-", n=1, expand=True)
        df["promo_start"] = pd.to_datetime(parts[0].str.strip(), format="%d/%m/%Y", errors="coerce")
        df["promo_end"] = pd.to_datetime(parts[1].str.strip(), format="%d/%m/%Y", errors="coerce")

    # size parsed from the NAME, not the broken unit-price column
    df["size_raw"] = df["name"].astype(str).str.extract(f"({SIZE_RE.pattern})", expand=False)[0]

    df["chain"] = "vero"
    df["store_id"] = store_id
    df["scraped_on"] = TODAY
    return df.dropna(subset=["name", "price"])


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    stores = discover_stores()
    print(f"{len(stores)} stores found")

    frames = []
    for sid, label in stores.items():
        pages = fetch_store(sid)
        print(f"  {label} ({sid}): {len(pages)} pages")
        frames += [normalise(p, sid) for p in pages]

    if not frames:
        raise SystemExit("nothing parsed -- inspect the archived HTML in " + str(RAW))

    out = pd.concat(frames, ignore_index=True)
    out.to_csv(f"vero_{TODAY}.csv", index=False, encoding="utf-8")

    with sqlite3.connect(DB) as con:
        out.to_sql("price_observation", con, if_exists="append", index=False)

    print(f"{len(out):,} rows -> vero_{TODAY}.csv and {DB}")


if __name__ == "__main__":
    main()
