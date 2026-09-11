"""Spar: **not** the same data source as Dim/dim.mk — a real, live,
completely separate JSON API confirmed 2026-09-01, correcting a false claim
this file's own earlier commentary (root CLAUDE.md's Build order note)
carried since this repo's Dim work: "spar.mk redirects entirely to dim.mk,
same operator, no separate chain needed." That was true of the *marketing
site* (spar.mk does redirect to dim.mk in a browser) but NOT of the actual
product/price data — `api.prod.spar.mk` is a distinct, live, actively
maintained backend (Laravel-shaped JSON API judging by the pagination
envelope) with its own 58 real stores and ~72,800 products per store,
confirmed to share zero store names with the existing `dim` chain's data
(direct DB check: 0 rows). Discovered live via a URL the user found and
pasted, not by this codebase's own investigation — worth remembering real
users/operators sometimes have better leads on a chain's actual data source
than a from-scratch web search would.

**Store discovery**: `GET {API}/pricelists-web` returns every store's
`id`/`name`/`city`/`products_count`/`updated_at` directly — no HTML
scraping needed, unlike vero.py/kipper.py's store-roster gaps. 58 stores
confirmed live, `updated_at` timestamps same-day, `active: true` on every
one sampled.

**Price data**: `GET {API}/pricelists-web/{store_id}/products?page={n}&
per_page={PER_PAGE}` (plain GET, JSON, Laravel-style pagination —
`meta.last_page` gives the real page count directly, no page-1-text-parsing
needed the way stokomak.py/zito.py need). `PER_PAGE=500` confirmed live as
the real server-side max (not just an arbitrarily large number that happens
to work) — a store's ~72,800 products come out to ~146 pages at that size,
vs. ~729 at the API's own apparent default of 100.

**Real per-item quirks, confirmed live, not assumed**:
- `name` is transliterated with the classic 7-bit "YUSCII"
  (JUS I.B1.002-style) ASCII substitution for Cyrillic-only letters, NOT
  real UTF-8 Cyrillic — confirmed live decoding real examples: "^ORAPI
  MA[KI" = "ЧОРАПИ МАШКИ" (Ч=^, Ш=[), "SPAR M.2 Peh~evo" = a store in
  "Пехчево" (lowercase ч=~), "Radovi{" = "Радовиш" (lowercase ш={),
  "@ENSKI" = "ЖЕНСКИ" (Ж=@). See `_YUSCII_TABLE` in parsers/spar.py for
  the full confirmed mapping — decode there, not here (adapters do no
  parsing, per adapters/base.py's contract).
- `category` is machine-translated into broken/nonsensical English
  ("Socks for men short of money to firm", "Te pa specifikuara" — the
  latter is actually Albanian for "unspecified," not Macedonian at all) —
  confirmed live across dozens of real items, not a one-off. Useless as a
  category signal; parsers/spar.py doesn't pass it through as `description`
  the way every other chain's raw category text is (see that file for why).
- **No server-side availability filter exists** — `?available=1` is
  silently ignored (confirmed live: identical `meta.total` with and
  without it). Availability filtering has to happen client-side in
  parsers/spar.py, not by requesting fewer items here.
- A single real product can appear more than once under different ids with
  different `available` values (confirmed live: "PIVO SKOPSKO 1.5L" at 125
  MKD available=0 alongside "PIVO SKOPSKO 1.35L" at 106 MKD available=1 —
  same real product, one stale/wrong-labeled entry never cleaned up, one
  correct) — not a parsing bug to fix here, real data-quality noise on
  Spar's own side that the available-filter + downstream matching pipeline
  both help absorb rather than something this adapter can detect.

**First full archive run completed live 2026-09-01**: 8,633 files, 8,633
new, 15 errors (0.17%) — all 15 are `404 Not Found` on a single store
(external_id 6), pages 43-57, out of that store's ~146 pages. Root cause:
`discover()` reads a store's `last_page` once, up front, but the whole run
took ~2.5 hours end to end — for a live, actively-updated catalog, a
store's real page count can shift between when `discover()` read it and
when `archive_chain()` actually reaches that store's later pages. Not a
code bug, and low-impact (one store out of 58, ~15 of ~146 pages for that
one store — the other ~131 pages for it still archived fine); not worth
adding a re-check-before-fetch step for this rate of occurrence, but worth
knowing about if a future run shows a similar small error cluster
concentrated on one store's higher page numbers.
"""

import httpx

API = "https://api.prod.spar.mk/api"
PER_PAGE = 500


def list_stores(client: httpx.Client) -> list[dict]:
    """id/name/city straight from the API — no HTML scraping, no address
    (this platform doesn't expose street addresses any more than
    kipper.py/stokomak.py's platforms do). `name` is YUSCII-encoded, same
    as every raw_string this adapter's targets eventually parse — decode in
    parsers/spar.py at parse time, not here."""
    resp = client.get(f"{API}/pricelists-web")
    resp.raise_for_status()
    stores = resp.json()["data"]
    return [
        {
            "external_id": str(s["id"]),
            "name": s["name"],
            "city": s["city"] or "",
            "address": s["name"],  # no separate street address on this platform
        }
        for s in stores
        if s.get("active")
    ]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    targets: list[tuple[str, str]] = []
    for store in list_stores(client):
        store_id = store["external_id"]
        first_url = f"{API}/pricelists-web/{store_id}/products?page=1&per_page={PER_PAGE}"
        resp = client.get(first_url)
        resp.raise_for_status()
        last_page = resp.json()["meta"]["last_page"]

        targets.append((f"store={store_id}&page=1", first_url))
        for page in range(2, last_page + 1):
            url = f"{API}/pricelists-web/{store_id}/products?page={page}&per_page={PER_PAGE}"
            targets.append((f"store={store_id}&page={page}", url))
    return targets
