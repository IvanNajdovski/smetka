"""Zegin (pharmacy chain): per-branch PDF price lists on a Drupal site,
confirmed live 2026-09-18. Two listing pages carry the full national
roster between them — `/mk/apteki-vo-skopje` (Skopje branches) and
`/mk/apteki-niz-makedonija` (every other city) — 78 real branch PDFs
combined, zero overlap between the two pages. Each PDF is linked as
`/sites/default/files/pricelists/{store_id}_{BRANCH_NAME}.pdf`
(URL-encoded Cyrillic branch name), which also gives a free, real
external_id + name pair for seeding stores — no separate store API/HTML
scrape needed the way vero.py/kipper.py require.

The site's own `/mk/cenovnici` page additionally links two non-branch
price lists — "Zegin Online" (the online shop) and "K-beauty" (a
sub-brand/format) — deliberately NOT included here: neither maps to a
real physical store, and `price_observations.store_id` is `NOT NULL`
tied to a real `stores` row, so parse.py would just skip them with a
"store not yet seeded" warning — no point archiving PDFs that can never
be parsed into anything.

Real per-item quirks confirmed live against the "Online Shop" PDF (1,550KB,
91 pages), same pdfplumber-table-extraction approach as parsers/kam.py:
- The 2-row header ("Назив на стока-производ" / "Попуст (%)" etc.) only
  appears on SOME pages, not every page (unlike KAM, where it repeats on
  all 162) — parsers/zegin.py skips it by content match, which handles
  both cases without needing to assume a fixed repeat pattern.
- Promo period is "dd/mm/yyyy до dd/mm/yyyy" (slash-separated), NOT KAM's
  "dd.mm.yyyy до dd.mm.yyyy" (dot-separated) — confirmed against 373 real
  promo rows, no exceptions found.
- Discount is a bare "15%" in its own cell, not KAM's "Попуст: 15%"
  prefixed text merged into the promo-price cell.
- Availability is "ДА" (all-caps), not KAM's "Да".
- No "100 гр = X" unit-price prefix the way KAM has — the unit-price cell
  is already a plain number.
"""

import re
from urllib.parse import unquote

import httpx
from bs4 import BeautifulSoup

BASE = "https://zegin.com.mk"
LISTING_PAGES = ["/mk/apteki-vo-skopje", "/mk/apteki-niz-makedonija"]

_PDF_RE = re.compile(r"/sites/default/files/pricelists/(\d+)_([^/\"]+)\.pdf")


def _branch_pdfs(client: httpx.Client) -> list[tuple[str, str, str]]:
    """(store_id, branch_name, pdf_url) for every real branch PDF, deduped
    across both listing pages."""
    seen: dict[str, tuple[str, str]] = {}
    for path in LISTING_PAGES:
        resp = client.get(f"{BASE}{path}")
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "lxml")
        for a in soup.find_all("a", href=True):
            m = _PDF_RE.search(a["href"])
            if not m:
                continue
            store_id, encoded_name = m.group(1), m.group(2)
            name = unquote(encoded_name).replace("%20", " ").strip()
            seen[store_id] = (name, f"{BASE}{m.group(0)}")
    return [(store_id, name, url) for store_id, (name, url) in seen.items()]


def list_stores(client: httpx.Client) -> list[dict]:
    """No address available from this source (same gap as kipper.py/
    stokomak.py) — the branch name is the only signal Zegin's own site
    gives per pharmacy."""
    return [
        {"external_id": store_id, "name": name, "address": name, "city": name}
        for store_id, name, _ in _branch_pdfs(client)
    ]


def discover(client: httpx.Client) -> list[tuple[str, str]]:
    return [(f"store={store_id}", url) for store_id, _, url in _branch_pdfs(client)]
