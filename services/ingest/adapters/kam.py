"""KAM: dated PDFs, /{YYYY}/{MM}/{DD}/{store}.pdf.

The store roster and exact file paths come from a JSON API
(POST /ShopsWeb/LoadShopList — verified live 2026-08-28, no auth needed),
not from probing a numeric range: KAM's store ids aren't a dense sequence
(observed ids include 40, 46, 73, ...), so guessing "1..200" both risks
missing stores above the guessed ceiling and wastes ~200 HEAD requests/day
for what's actually 86 stores. The API also returns each store's Name,
Address, City, Coordinates — worth keeping in mind for the manual
price-list-id -> physical-store cross-referencing work in docs/SPEC.md §5,
even though this adapter only returns (label, url) pairs per the adapter
contract (see adapters/base.py) and doesn't persist that metadata anywhere.

Backfill note (SCAFFOLD.md build order §0): the API only reflects *today's*
file per store, but the RelativePath date pattern is a real, directly
fetchable static path (confirmed: a plain GET on an old-dated URL works
without going through the API) — so backfilling to 2025-04-18 means reusing
today's store id list to construct historical URLs directly, not re-querying
the API per day. A store added/removed since then won't be caught by this —
acceptable for now, flag it if backfill numbers look short.
"""

from datetime import date

import httpx

BASE = "https://kam.com.mk"


def list_shops(client: httpx.Client) -> list[dict]:
    """The raw LoadShopList response — also used by seed_stores.py for
    Name/Address/City/Coordinates, not just discover()'s file paths."""
    resp = client.post(
        f"{BASE}/ShopsWeb/LoadShopList",
        content=b"null",
        headers={"Content-Type": "application/json"},
    )
    resp.raise_for_status()
    return resp.json()


def discover(client: httpx.Client, for_date: date | None = None) -> list[tuple[str, str]]:
    shops = list_shops(client)

    if for_date is None:
        # today: trust the API's own file listing exactly, don't reconstruct paths
        targets: list[tuple[str, str]] = []
        for shop in shops:
            for f in shop.get("ShopFiles") or []:
                targets.append(
                    (f"store={shop['Id']} ({shop['Name']})", f"{BASE}/{f['RelativePath']}")
                )
        return targets

    # backfill: same store ids, a reconstructed historical path
    d = for_date.strftime("%Y/%m/%d")
    return [
        (f"store={shop['Id']} ({shop['Name']})", f"{BASE}/{d}/{shop['Id']}.pdf")
        for shop in shops
    ]
