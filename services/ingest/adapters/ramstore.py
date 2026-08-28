"""Ramstore: one giant unpaginated price-list page per store — no probing,
no JSON API, just a single URL per store discovered from a static store-list
page. Verified live 2026-08-28: 36 stores, ~16,745 products for one store
alone (bigger than any single Vero or KAM store — Ramstore's total daily
volume across all 36 stores plausibly rivals or exceeds Vero+KAM combined).

Store id is a WordPress slug (e.g. "ramstore-vardar"), not a number like
Vero/KAM — stores.external_id is varchar, so this is fine, just don't assume
numeric ids when writing store-label parsing elsewhere (see parse.py's
_STORE_LABEL_RE, which matches digits only — Ramstore will need its own
label pattern, not "store=(\\d+)").
"""

import re

import httpx
from bs4 import BeautifulSoup

BASE = "https://ramstore.com.mk"
STORE_LIST_URL = f"{BASE}/marketi/"


def list_stores(client: httpx.Client) -> list[dict]:
    """Store slug/name/address/city scraped from /marketi/ — used by
    seed_stores.py. BeautifulSoup, not regex: the raw HTML is inconsistent
    (some stores have "Адреса:</strong>" immediately followed by the
    address, others have a <br/> in between, one has a stray space before
    the closing tag) — a naive regex missed 2 of 36 stores on the first try."""
    resp = client.get(STORE_LIST_URL)
    resp.raise_for_status()
    soup = BeautifulSoup(resp.text, "lxml")

    stores = []
    for div in soup.find_all("div", class_="store"):
        h2 = div.find("h2")
        button = div.find("button")
        if not h2 or not button:
            continue
        onclick = button.get("onclick") or ""
        m = re.search(r"location\.href='([^']+)'", onclick)
        if not m:
            continue
        url = m.group(1)
        slug = url.rstrip("/").rsplit("/", 1)[-1]

        # address text is everything in the <p> after "Адреса:", regardless
        # of whether a <br/> separates them
        addr_p = div.find(string=re.compile("Адреса"))
        full_address = ""
        if addr_p:
            p = addr_p.find_parent("p")
            if p:
                full_address = p.get_text(" ", strip=True)
                full_address = re.sub(r"^Адреса:\s*", "", full_address)
                # strip a trailing "Работно време: ..." that sometimes shares the same <p>
                full_address = re.split(r"Работно време", full_address)[0].strip()

        address, city = full_address, ""
        if "," in full_address:
            address, city = (
                s.strip() for s in full_address.rsplit(",", 1)
            )

        stores.append(
            {
                "external_id": slug,
                "name": h2.get_text(strip=True),
                "address": address,
                "city": city,
            }
        )
    return stores


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = [("store-list", STORE_LIST_URL)]
    for store in list_stores(client):
        targets.append(
            (f"store={store['external_id']}", f"{BASE}/marketi/{store['external_id']}/")
        )
    return targets
