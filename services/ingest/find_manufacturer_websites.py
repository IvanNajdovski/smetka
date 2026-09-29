#!/usr/bin/env python3
"""
Manufacturer-first web presence (2026-09-27, user request).

Step 1 — manufacturers.website_url: for every manufacturer without one,
DuckDuckGo-search its name (Latin + country, and its Cyrillic spelling when it
has one) and let the LLM pick the company's own official site, judged against
the brands it makes and a sample of their real products (same verify prompt
style as populate_brand_web_presence.py).

Step 2 — brands.website_url from the maker's site: for every brand whose
maker now has a website but the brand has none, search "<brand> site:<maker
domain>" and take the first result that is on the maker's domain AND names
the brand in its title or URL. No LLM: a page on the maker's own site that
names the brand is correct by construction. Falls back to nothing (the brand
keeps waiting for the per-brand search) rather than guessing.

Blocking, pacing and retries: reuses populate_brand_web_presence.py's
ddg_web_search / DdgBlocked (bot-check -> wait 10 min, 4 tries, then stop;
re-running resumes, found values are saved as they're found).

Run:
    LLM_MATCH_GEMINI_MODEL=gemini-3.1-flash-lite uv run find_manufacturer_websites.py --provider gemini
    uv run find_manufacturer_websites.py --step brands        # only step 2
    uv run find_manufacturer_websites.py --limit 20           # small test
"""

import argparse
import json
import re
import time
from urllib.parse import urlparse

import httpx

import db
from brand_logos import cyrillic_to_latin
from llm_match import _PROVIDERS
from populate_brand_web_presence import (
    BROWSER_HEADERS,
    DDG_BLOCK_RETRIES,
    DDG_BLOCK_WAIT_SEC,
    REQUEST_DELAY_SEC,
    DdgBlocked,
    ddg_web_search,
    parse_verify_response,
)

CHUNK = 20
_CYRILLIC = re.compile(r"[Ѐ-ӿ]")

_VERIFY_MAKER_SYSTEM_PROMPT = """\
You verify web-search results for COMPANIES (manufacturers of consumer \
brands sold in North Macedonian supermarkets). For each COMPANY you get its \
country, the brands it makes, a few of their real products, and CANDIDATE \
search results (title + URL). Pick the candidate that is confidently that \
company's own official corporate website (its own domain — not a shop, \
marketplace, directory, news article, Wikipedia, LinkedIn or a distributor).

Watch for same-named unrelated organizations: the site must be about a \
company making the kind of products listed. A regional subsidiary's own site \
(e.g. the company's .mk or .rs site) is fine. When unsure, return null.

Respond ONLY with JSON:
{"results": [{"id": "...", "candidate_index": <int> or null}]}
Include every input id exactly once. candidate_index is 0-based into that \
COMPANY's own candidate list.
"""


def search(client: httpx.Client, query: str) -> list[dict]:
    for attempt in range(DDG_BLOCK_RETRIES):
        try:
            found = ddg_web_search(client, query)
            time.sleep(REQUEST_DELAY_SEC)
            return found
        except DdgBlocked:
            print(f"  DuckDuckGo bot-check — waiting {DDG_BLOCK_WAIT_SEC // 60} min "
                  f"(attempt {attempt + 1}/{DDG_BLOCK_RETRIES})", flush=True)
            time.sleep(DDG_BLOCK_WAIT_SEC)
    raise SystemExit("DuckDuckGo still blocking — stopped; re-run later to resume")


def makers_missing(conn, limit: int | None) -> list[dict]:
    rows = conn.execute(
        """select m.id::text, m.name, m.name_en, m.country,
                  array_agg(b.canonical_name order by b.canonical_name) brands,
                  (select array_agg(x.raw_string) from (
                      select sp.raw_string from silver_products sp join brands b2 on b2.id = sp.brand_id
                      where b2.manufacturer_id = m.id order by random() limit 4) x) products,
                  count(b.id) n
           from manufacturers m join brands b on b.manufacturer_id = m.id
           where m.website_url is null
           group by m.id order by n desc, m.name"""
    ).fetchall()
    out = [dict(zip(("id", "name", "name_en", "country", "brands", "products", "n"), r)) for r in rows]
    return out[:limit] if limit else out


def build_prompt(batch: list[tuple[dict, list[dict]]]) -> str:
    lines = []
    for m, cands in batch:
        lines.append(f'COMPANY id="{m["id"]}" name={m["name"]!r} country={m["country"]!r} '
                     f'brands={m["brands"][:8]!r} real_products={(m["products"] or [])!r}:')
        for i, c in enumerate(cands):
            lines.append(f"  {i}: title={c['title']!r} url={c['url']!r}")
        lines.append("")
    return "\n".join(lines)


def step_makers(conn, client: httpx.Client, provider: str, limit: int | None) -> None:
    caller = _PROVIDERS[provider]
    targets = makers_missing(conn, limit)
    print(f"=== manufacturers without a website: {len(targets)} ===", flush=True)
    found_total = 0
    for i in range(0, len(targets), CHUNK):
        batch = []
        for m in targets[i:i + CHUNK]:
            latin = m["name_en"] or (cyrillic_to_latin(m["name"]) if _CYRILLIC.search(m["name"]) else m["name"])
            queries = [f"{latin} {m['country'] or ''} company official website".strip()]
            if _CYRILLIC.search(m["name"]):
                queries.append(m["name"])
            cands: list[dict] = []
            for q in queries:
                seen = {c["url"] for c in cands}
                cands += [c for c in search(client, q) if c["url"] not in seen]
            if cands:
                batch.append((m, cands[:12]))
        if not batch:
            continue
        try:
            res = parse_verify_response(caller(build_prompt(batch), _VERIFY_MAKER_SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001
            print(f"  verify FAILED for a chunk, skipping: {e}", flush=True)
            continue
        for m, cands in batch:
            idx = res.get(m["id"])
            if idx is None or not (0 <= idx < len(cands)):
                continue
            url = cands[idx]["url"]
            conn.execute("update manufacturers set website_url = %s where id = %s", (url, m["id"]))
            found_total += 1
            print(f"  {m['name']} -> {url}", flush=True)
        conn.commit()
        print(f"  [{min(i + CHUNK, len(targets))}/{len(targets)}] found={found_total}", flush=True)
    print(f"  done — manufacturers found {found_total}/{len(targets)}", flush=True)


def _norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", cyrillic_to_latin(s).lower())


def step_brands(conn, client: httpx.Client, limit: int | None) -> None:
    rows = conn.execute(
        """select b.id::text, b.canonical_name, m.website_url from brands b
           join manufacturers m on m.id = b.manufacturer_id
           where b.website_url is null and m.website_url is not null
           order by (select count(*) from silver_products sp where sp.brand_id = b.id) desc"""
    ).fetchall()
    rows = rows[:limit] if limit else rows
    print(f"=== brands with a maker website but none of their own: {len(rows)} ===", flush=True)
    found_total = 0
    for bid, name, maker_url in rows:
        host = (urlparse(maker_url).hostname or "").removeprefix("www.")
        if not host:
            continue
        key = _norm(name)
        if len(key) < 3:
            continue
        for r in search(client, f"{name} site:{host}"):
            rhost = (urlparse(r["url"]).hostname or "").removeprefix("www.")
            if not (rhost == host or rhost.endswith("." + host)):
                continue
            if key in _norm(r["title"]) or key in _norm(urlparse(r["url"]).path):
                conn.execute("update brands set website_url = %s where id = %s", (r["url"], bid))
                conn.commit()
                found_total += 1
                print(f"  {name} -> {r['url']}", flush=True)
                break
    print(f"  done — brand pages found {found_total}/{len(rows)}", flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", default="gemini", choices=sorted(_PROVIDERS))
    ap.add_argument("--step", choices=["makers", "brands", "all"], default="all")
    ap.add_argument("--limit", type=int)
    args = ap.parse_args()
    with db.connect() as conn, httpx.Client(headers=BROWSER_HEADERS, follow_redirects=True) as client:
        if args.step in ("makers", "all"):
            step_makers(conn, client, args.provider, args.limit)
        if args.step in ("brands", "all"):
            step_brands(conn, client, args.limit)


if __name__ == "__main__":
    main()
