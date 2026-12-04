#!/usr/bin/env python3
"""
Backfill brands.logoUrl. Real live findings, 2026-09-03:

- **Clearbit's public logo API (logo.clearbit.com) is dead** — confirmed
  live, DNS doesn't even resolve any more (Clearbit sunset several free
  endpoints after the HubSpot acquisition). Don't reach for it.
- Google's favicon service
  (https://www.google.com/s2/favicons?domain={domain}&sz=128) works and
  returns a real logo image when the domain has one — but when it
  doesn't, it silently returns a generic 16x16 globe placeholder instead
  of an error. Confirmed live: a real brand's guessed-wrong domain and a
  deliberately nonexistent domain both returned the exact same PNG bytes
  (md5 b8a0bf372c762e966cc99ede8682bc71) — that fingerprint is checked
  and treated as "no logo found" (left null), never stored as if real.
- Stores the live favicon URL directly, not a downloaded/re-hosted copy
  — same "store the URL, not the bytes" pattern products.imageUrl
  already uses. Real caveat, not hidden: this depends on an undocumented
  Google endpoint staying up, which is fine for a first pass but worth
  revisiting (a real logo CDN/self-hosting) before relying on it in
  production.
- Domain is LLM-guessed per brand (real company website, e.g. "Dukat" ->
  "dukat.hr"), not string-mangled — a private-label/generic brand name
  correctly gets no domain guess at all rather than a wrong one.

**Two real bugs found live 2026-09-04, checking why "Tikveš" (a real,
major Macedonian winery, tikves.com.mk) came back with no logo despite
the domain guess itself being correct when tested in isolation:**

1. **No retry on a transient favicon-fetch failure** — a single failed
   request silently became a permanent "no logo found" with no way to
   tell it apart from a genuine miss. Fixed: `find_brand_assets()` retries a
   couple of times before giving up.
2. **A wrong-but-REAL domain is a worse failure mode than a placeholder,
   and the old check didn't catch it at all.** Confirmed live: the LLM
   guessing "tikves.com" instead of the real "tikves.com.mk" would have
   returned a genuine, non-placeholder favicon — a completely unrelated
   business's real logo (a teal "G" heart mark, nothing to do with wine)
   — which the old placeholder-only check would have happily accepted
   and stored as if it were Tikveš's own logo. Fixed: `verify_domain()`
   fetches the domain's actual homepage and checks whether a recognizable
   form of the brand name (its own text, or a Cyrillic->Latin
   transliteration via `cyrillic_to_latin()` — ported from
   `services/api`'s `mk-translit.helpers.ts`, since a Macedonian brand's
   real site is often only in Cyrillic, Latin, or bilingual, no
   consistent pattern) actually appears in the page's title or body
   before trusting the favicon at all — a wrong-but-real domain fails
   this and is now correctly rejected (null), not silently stored wrong.

**`--global-only` (added 2026-09-04)**: per the user's own framing — brands
split into global/international vs local/regional, images actively
sourced for the global ones, everything else (including any global brand
that still doesn't resolve) left for manual review rather than guessed
at. Classification is its own LLM pass (`classify_global()`), separate
from the domain-guess call, since "is this internationally recognized"
and "what's its domain" are different judgments. For a verified global
brand, also tries the site's own `og:image` meta tag first (usually a
real logo/brand image at real resolution) before falling back to the
favicon (small, sometimes just a generic site icon).

Run:
    uv run brand_logos.py --provider openrouter
    uv run brand_logos.py --provider openrouter --global-only
    uv run brand_logos.py --provider openrouter --dry-run
"""

import argparse
import hashlib
import html
import json
import re
import time

import httpx

import db
import image_store
from llm_match import _PROVIDERS, _chunks

BRAND_CHUNK = 100
FAVICON_URL = "https://www.google.com/s2/favicons?domain={domain}&sz=128"
FETCH_RETRIES = 3

# ported from services/api/src/modules/catalog-admin/mk-translit.helpers.ts
# (cyrillicToLatin) — a Macedonian brand's real site text may be Cyrillic,
# Latin, or bilingual with no consistent pattern, so checking only the
# original script would miss a real, correctly-verified match.
_MK_DIGRAPHS = [("ѓ", "gj"), ("ж", "zh"), ("ѕ", "dz"), ("љ", "lj"), ("њ", "nj"),
                ("ќ", "kj"), ("ч", "ch"), ("џ", "dj"), ("ш", "sh")]
_MK_SINGLE = [("а", "a"), ("б", "b"), ("в", "v"), ("г", "g"), ("д", "d"), ("е", "e"),
              ("з", "z"), ("и", "i"), ("ј", "j"), ("к", "k"), ("л", "l"), ("м", "m"),
              ("н", "n"), ("о", "o"), ("п", "p"), ("р", "r"), ("с", "s"), ("т", "t"),
              ("у", "u"), ("ф", "f"), ("х", "h"), ("ц", "c")]
_CYR_TO_LAT = dict(_MK_DIGRAPHS + _MK_SINGLE)


def cyrillic_to_latin(text: str) -> str:
    return "".join(_CYR_TO_LAT.get(ch, ch) for ch in text.lower())

_DOMAIN_SYSTEM_PROMPT = """\
You are identifying the real, official website domain for retail brand
names (format "id: brand name").

For each one, give the brand's actual official company/product website
domain (e.g. "Dukat" -> "dukat.hr", "Nescafe" -> "nescafe.com") if you
genuinely know it with confidence. Return null if you don't know it for
certain, or if the name is clearly a generic/private-label brand with no
real independent website — never guess.

Respond ONLY with JSON:
{"domains": [{"id": "...", "domain": "..." or null}, ...]}
Every input id must appear exactly once in the output.
"""


_GLOBAL_SYSTEM_PROMPT = """\
You are classifying retail brand names (format "id: brand name") as
GLOBAL or LOCAL.

"global" means an internationally recognized brand/company sold in many
countries (e.g. Nivea, Coca-Cola, Nescafe, WD-40, Adidas) — it doesn't
need to be huge, just genuinely international, not confined to one
country's market.
"local" means a regional/domestic brand tied to one country or a small
area (e.g. a specific Macedonian winery, a local bakery brand, a
private-label store brand), OR a name you don't recognize as an actual
brand at all.

Respond ONLY with JSON:
{"items": [{"id": "...", "global": true or false}, ...]}
Every input id must appear exactly once in the output.
"""

_OG_IMAGE_RE = re.compile(
    r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']', re.IGNORECASE
)
_OG_IMAGE_RE_ALT = re.compile(
    r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image["\']', re.IGNORECASE
)


def find_og_image(client: httpx.Client, domain: str) -> str | None:
    """A site's own og:image is usually a real logo/brand image at real
    resolution, worth trying before the small, sometimes-generic favicon."""
    resp = _fetch_with_retry(client, f"https://{domain}")
    if resp is None:
        return None
    m = _OG_IMAGE_RE.search(resp.text) or _OG_IMAGE_RE_ALT.search(resp.text)
    if not m:
        return None
    image_url = html.unescape(m.group(1))
    if image_url.startswith("//"):
        return f"https:{image_url}"
    if image_url.startswith("/"):
        return f"https://{domain}{image_url}"
    return image_url


def build_global_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f"{bid}: {name}" for bid, name in batch)


def parse_global_response(text: str) -> list[tuple[str, bool]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return [(entry["id"], bool(entry.get("global"))) for entry in payload["items"]]


def missing_logo_brands(conn, like: str | None = None) -> list[tuple[str, str]]:
    sql = "select id, canonical_name from brands where logo_url is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name ilike %s"
        params.append(f"%{like}%")
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(bid), name) for bid, name in cur.fetchall()]


def build_domain_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f"{bid}: {name}" for bid, name in batch)


def parse_domain_response(text: str) -> list[tuple[str, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    results = []
    for entry in payload["domains"]:
        results.append((entry["id"], entry.get("domain")))
    return results


def fetch_placeholder_fingerprint(client: httpx.Client) -> str:
    """The generic no-favicon-found placeholder's md5, established live
    against a guaranteed-nonexistent domain rather than hardcoded —
    Google could change this asset, so deriving it at runtime is safer
    than trusting a value baked in at write-time."""
    resp = client.get(FAVICON_URL.format(domain="this-domain-should-never-exist-smetka-check.invalid"))
    return hashlib.md5(resp.content).hexdigest()


def _fetch_with_retry(client: httpx.Client, url: str) -> httpx.Response | None:
    last: httpx.Response | None = None
    for attempt in range(FETCH_RETRIES):
        try:
            resp = client.get(url)
            if resp.status_code == 200:
                return resp
            last = resp
        except httpx.HTTPError:
            pass
        if attempt < FETCH_RETRIES - 1:
            time.sleep(1.5**attempt)
    return last if last is not None and last.status_code == 200 else None


_NON_WORD_RE = re.compile(r"[^a-z0-9]+")


def _normalize(text: str) -> str:
    return _NON_WORD_RE.sub("", cyrillic_to_latin(text.lower()))


def verify_domain(client: httpx.Client, domain: str, brand_name: str) -> bool:
    """Confirms the domain's own homepage actually mentions the brand,
    not just that some favicon exists there — see this file's module
    docstring for the real "tikves.com" near-miss that motivated this
    (a wrong-but-real domain, someone else's unrelated business, would
    otherwise pass the placeholder-only check silently)."""
    resp = _fetch_with_retry(client, f"https://{domain}")
    if resp is None:
        return False
    page_text = _normalize(resp.text[:20000])
    needle = _normalize(brand_name)
    return bool(needle) and needle in page_text


def find_brand_assets(
    client: httpx.Client, domain: str, brand_name: str, placeholder_md5: str, fetch_image: bool = False
) -> tuple[str | None, str | None]:
    """Returns (logo_url, image_url) — the clean brand-mark favicon and,
    if `fetch_image`, the site's own broader og:image, as two SEPARATE
    results (not one field doing double duty, per the user's own
    2026-09-04 request to keep them distinct)."""
    favicon_url = FAVICON_URL.format(domain=domain)
    resp = _fetch_with_retry(client, favicon_url)
    if resp is None:
        return None, None
    if hashlib.md5(resp.content).hexdigest() == placeholder_md5:
        return None, None
    if not verify_domain(client, domain, brand_name):
        return None, None
    image_url = find_og_image(client, domain) if fetch_image else None
    return favicon_url, image_url


def write_brand_assets(conn, brand_id: str, logo_url: str | None, image_url: str | None) -> None:
    with conn.cursor() as cur:
        cur.execute(
            "update brands set logo_url = %s, image_url = coalesce(%s, image_url) where id = %s",
            (image_store.store_logo("brands", brand_id, "logo", logo_url),
             image_store.store_logo("brands", brand_id, "image", image_url), brand_id),
        )


def classify_global(caller, provider: str, targets: list[tuple[str, str]]) -> dict[str, bool]:
    """Global/local classification for `targets`, own LLM pass separate
    from the domain guess — "is this internationally recognized" and
    "what's its domain" are different judgments, and this one is cheap
    enough (batched, no network fetching) to run on the full remaining
    pool before deciding what's even worth an image-fetch attempt."""
    is_global: dict[str, bool] = {}
    batches = list(_chunks(targets, BRAND_CHUNK))
    for i, batch in enumerate(batches):
        print(f"classify request {i + 1}/{len(batches)} ({len(batch)} brands) -> {provider}...")
        try:
            results = parse_global_response(caller(build_global_prompt(batch), _GLOBAL_SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001
            print(f"  FAILED, skipping this batch: {e}")
            continue
        ids_in_batch = {bid for bid, _ in batch}
        for bid, is_g in results:
            if bid in ids_in_batch:
                is_global[bid] = is_g
    return is_global


def run(provider: str, like: str | None = None, dry_run: bool = False, global_only: bool = False) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn, httpx.Client(timeout=15, follow_redirects=True) as client:
        targets = missing_logo_brands(conn, like)
        print(f"{len(targets)} brand(s) missing a logo")
        if not targets:
            return

        if global_only:
            is_global = classify_global(caller, provider, targets)
            skipped_local = sum(1 for bid, _ in targets if not is_global.get(bid, False))
            targets = [(bid, name) for bid, name in targets if is_global.get(bid, False)]
            print(
                f"{len(targets)} classified global (image-fetch attempted), "
                f"{skipped_local} local/unclassified (left for manual review)"
            )
            if not targets:
                return

        placeholder_md5 = fetch_placeholder_fingerprint(client)

        batches = list(_chunks(targets, BRAND_CHUNK))
        print(f"grouped into {len(batches)} domain-guess request(s)")
        total = found = 0
        for i, batch in enumerate(batches):
            prompt = build_domain_prompt(batch)
            if dry_run:
                print(f"\n--- request {i + 1}/{len(batches)} ({len(batch)} brands) ---")
                print(prompt)
                continue
            print(f"request {i + 1}/{len(batches)} ({len(batch)} brands) -> {provider}...")
            try:
                results = parse_domain_response(caller(prompt, _DOMAIN_SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping this batch: {e}")
                continue
            name_by_id = {bid: name for bid, name in batch}
            for bid, domain in results:
                if bid not in name_by_id:
                    continue
                logo_url, image_url = (
                    find_brand_assets(client, domain, name_by_id[bid], placeholder_md5, fetch_image=global_only)
                    if domain
                    else (None, None)
                )
                write_brand_assets(conn, bid, logo_url, image_url)
                total += 1
                if logo_url:
                    found += 1
            conn.commit()
        if dry_run:
            return

        print(f"{total} brand(s) processed, {found} real logo(s) found")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only process canonical_names containing this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    parser.add_argument(
        "--global-only", action="store_true",
        help="classify brands global/local first, only image-fetch globals — local/unresolved left for manual review",
    )
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run, args.global_only)
