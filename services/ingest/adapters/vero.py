"""Vero: static HTML, per store, paginated: /{store}_{page}.html"""

import re

import httpx
from bs4 import BeautifulSoup

BASE = "https://pricelist.vero.com.mk"

# splits "Бул. Јане Сандански бр.111 – Аеродром" into address/city on the
# LAST " – "/" - " — some addresses have an earlier dash of their own
# (e.g. "Ул.Граничен премин Богородица бр.8 Богородица - Гевгелија"), only
# the trailing one is the city suffix
_ADDRESS_CITY_SPLIT = re.compile(r"\s[-–]\s")


def list_stores(client: httpx.Client) -> list[dict]:
    """Store id/name/address/city parsed from index.html — used by
    seed_stores.py. Verified live 2026-08-28: 17 stores (Vero + Џамбо, same
    price-list site)."""
    index = client.get(f"{BASE}/index.html")
    index.raise_for_status()
    soup = BeautifulSoup(index.text, "lxml")

    stores = []
    for td in soup.find_all("td"):
        a = td.find("a", href=True)
        if not a:
            continue
        m = re.match(r"(\d+)_1\.html", a["href"])
        if not m:
            continue
        h1, h3 = a.find("h1"), td.find("h3")
        name = h1.get_text(strip=True) if h1 else ""
        full_address = h3.get_text(strip=True) if h3 else ""
        matches = list(_ADDRESS_CITY_SPLIT.finditer(full_address))
        address, city = (
            (full_address[: matches[-1].start()], full_address[matches[-1].end() :])
            if matches
            else (full_address, "")
        )
        stores.append(
            {
                "external_id": m.group(1),
                "name": name,
                "address": address,
                "city": city,
            }
        )
    return stores


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = [("index", f"{BASE}/index.html")]

    index = client.get(f"{BASE}/index.html")
    index.raise_for_status()
    stores = sorted(set(re.findall(r"(\d+)_1\.html", index.text)))

    for store in stores:
        for page in range(1, 200):  # safety ceiling
            url = f"{BASE}/{store}_{page}.html"
            head = client.head(url)
            if head.status_code != 200:
                break
            targets.append((f"store={store}&page={page}", url))
    return targets
