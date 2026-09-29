"""Eurofarm (pharmacy chain, online store): a custom in-house AJAX API
(`akcija.php`, action "osveziProizvodi"), found live 2026-09-18 by tracing
e-eurofarmapteka.mk's own JS (`js/classes/proizvodi.js` + `js/app.js`'s
`ajaxRequest` helper) rather than any documented endpoint. POST body is
form-encoded with a single field, `data`, whose VALUE is a JSON string
(not a JSON request body directly) — `{"akcija": "osveziProizvodi",
"stranica": N, "limit": 100}`. Server caps `limit` at 100 regardless of
what's requested (confirmed live: 500/1000/5000 all returned exactly 100
items) — 24 pages, 2,344 real products.

**This is a single online storefront, not per-branch pricing** —
`eurofarm.com.mk` (the corporate site) has no retail data at all; the real
retail domain, `aptekieurofarm.com.mk` (122 physical pharmacies), has no
discoverable per-branch price-disclosure page anywhere (checked its
sitemap and footer directly, nothing found — a real possible compliance
gap on their end, or a page not yet found). This online catalog is
captured as ONE synthetic "online" store instead, at the user's own
explicit decision — same shape as how dm.hr/dm.mk publish one uniform
national price list rather than per-branch data, just via a live JSON API
instead of a static file.

**Real pricing-field quirk confirmed live**: `acena` (action/discount
price) is 0 for the vast majority of items regardless of the
`promocija`/`vo_popust` flags — neither flag reliably indicates an active
discount (`vo_popust` is true on ~94% of a real sample, `promocija`
doesn't correlate with `acena` being set either). The only reliable
signal is `acena > 0 and acena < cena`, confirmed against real discounted
rows (e.g. Always sanitary pads: cena=299, acena=259). No promo
start/end dates are exposed by this API at all. Brand (`brend_ime`) and
category (`kategorija_ime`) come pre-resolved from the source — richer
than every other chain here, which only ever get a raw description
string to classify/brand-resolve later.
"""

import json

import httpx

BASE = "https://www.e-eurofarmapteka.mk"
API_URL = f"{BASE}/akcija.php"
PER_PAGE = 100
ONLINE_STORE_ID = "online"


def list_stores(client: httpx.Client) -> list[dict]:
    """Exactly one synthetic store — see this module's own docstring for
    why."""
    return [{"external_id": ONLINE_STORE_ID, "name": "Eurofarm Online", "address": "Online", "city": "Online"}]


def discover(client: httpx.Client) -> list[tuple[str, str, dict]]:
    first_payload = json.dumps({"akcija": "osveziProizvodi", "stranica": 1, "limit": PER_PAGE})
    resp = client.post(API_URL, data={"data": first_payload})
    resp.raise_for_status()
    total_pages = resp.json()["proizvodi"]["stranici"]

    targets: list[tuple[str, str, dict]] = []
    for page in range(1, total_pages + 1):
        payload = json.dumps({"akcija": "osveziProizvodi", "stranica": page, "limit": PER_PAGE})
        targets.append((f"store={ONLINE_STORE_ID}&page={page}", API_URL, {"data": payload}))
    return targets
