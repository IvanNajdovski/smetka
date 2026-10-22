"""Montenegro (markets in Gostivar; also a dairy/meat distributor and owner
of the Maestro dairy). Price lists at ceni.montenegrofoods.mk, a Nuxt app
over a plain JSON API, confirmed live 2026-10-22:

- `GET /api/oe` lists the stores: `[{id, name, address}]` (10, all in
  Gostivar, including the "Хоум Центар" home store). No coordinates.
- `GET /api/products?oe={id}&page={n}&limit={k}&search=` returns
  `{products, total, timestamp}` for one store. `limit=10000` is accepted
  (7,293 products came back in one 1.4 MB response in under a second), so
  one request per store is enough; discover() still computes the page count
  from `total` in case a store outgrows PER_PAGE. Without `oe` it returns
  the whole assortment (10,486), which isn't a store, so it isn't archived.

Each product carries the chain's own code (`sifra`) and, on ~97% of rows,
a barcode (`barkod`; MK, RS, HR and other EU GTINs): the first MK chain to
publish them. parsers/montenegro.py writes both to price_observations
(barcode, chain_sku) for the silver build and the barcode work
(docs/barcodes-and-product-data.md).
"""

import httpx

API = "https://ceni.montenegrofoods.mk/api"
PER_PAGE = 10000


def list_stores(client: httpx.Client) -> list[dict]:
    resp = client.get(f"{API}/oe")
    resp.raise_for_status()
    return [
        {
            "external_id": str(s["id"]),
            "name": s["name"].strip(),
            "city": "Гостивар" if "Гостивар" in (s.get("address") or "") else "",
            "address": (s.get("address") or "").strip(),
        }
        for s in resp.json()
    ]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = []
    for store in list_stores(client):
        sid = store["external_id"]
        resp = client.get(f"{API}/products?oe={sid}&page=1&limit=1&search=")
        resp.raise_for_status()
        total = resp.json()["total"]
        for page in range(1, max(1, -(-total // PER_PAGE)) + 1):
            targets.append((f"store={sid}&page={page}",
                            f"{API}/products?oe={sid}&page={page}&limit={PER_PAGE}&search="))
    return targets
