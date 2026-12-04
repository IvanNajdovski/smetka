#!/usr/bin/env python3
"""
Fills manufacturers.logo_url and manufacturers.description (0064), the
maker box on the web brand and product pages. Same discipline as the brand
scripts it reuses: nothing is guessed from a name.

Steps (each skips makers that already have the value):
1. `same-brand`: a maker whose name (or English name) is a brand's name
   and that brand is linked to it takes that brand's logo and description;
   it's the same company (Витаминка makes Витаминка). A same-name brand
   linked elsewhere (or nowhere) doesn't count. No LLM.
2. `logo`: from the maker's stored website_url, the page's own logo <img>
   (then og:image), vision-checked as a standalone logo with the full name
   (`backfill_brand_images_from_website.find_website_logo`, Gemini).
3. `description`: 2-3 neutral English sentences from the maker's website
   text plus the brands it makes here and a sample of their products
   (`generate_brand_descriptions`'s fetch/parse helpers). Makers without a
   website are left empty.

Run:
    uv run fill_manufacturer_profiles.py --dry-run
    uv run fill_manufacturer_profiles.py --step same-brand
    uv run fill_manufacturer_profiles.py --step logo --limit 20
    uv run fill_manufacturer_profiles.py --step description --provider gemini
"""

import argparse
import time

import httpx

import db
import image_store
from backfill_brand_images_from_website import MIN_DIMENSION, MIN_SECONDARY_DIMENSION, find_website_logo
from generate_brand_descriptions import (
    PAGE_TEXT_CHARS,
    _fetch_with_retry,
    extract_page_text,
    parse_response,
)
from llm_match import _PROVIDERS, _chunks

CHUNK = 8
REQUEST_DELAY_SEC = 0.3
BRAND_SAMPLE = 12
PRODUCT_SAMPLE = 8

_SYSTEM_PROMPT = """\
You write short manufacturer descriptions for a grocery/retail price-\
comparison catalog in North Macedonia. For each MANUFACTURER you get its own \
WEBSITE_TEXT (visible text scraped from its real website), the BRANDS it \
makes in this catalog, and a sample of their REAL PRODUCTS.

Write a factual, neutral 2-3 sentence description: what kind of company it \
is, where it is based if the website text says so, and what it makes. Base \
it only on what is shown; do not invent founding dates, awards, ownership, \
sizes or other claims the text doesn't support. If the website text says \
little, lean on the brands and products and keep it simple. English only, \
whatever the website's language. No marketing superlatives ("leading", \
"premium", "world-class").

Respond ONLY with JSON:
{"descriptions": [{"id": "...", "description": "..."}]}
Include every input id exactly once. If you cannot write a meaningful \
description from what's given, use "".
"""


def step_same_brand(conn, dry_run: bool) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            select distinct on (m.id) m.id, m.name, b.canonical_name, b.logo_url, b.description
            from manufacturers m
            join brands b on lower(b.canonical_name) in (lower(m.name), lower(coalesce(m.name_en, '')))
                          or lower(coalesce(b.canonical_name_en, '')) in (lower(m.name), lower(coalesce(m.name_en, '')))
            where b.private_label_chain_id is null and b.manufacturer_id = m.id
              and ((m.logo_url is null and b.logo_url is not null) or (m.description is null and b.description is not null))
            order by m.id, (b.logo_url is not null) desc, (b.description is not null) desc
            """
        )
        rows = cur.fetchall()
    print(f"{len(rows)} maker(s) share a name with a brand that has a logo or description")
    for mid, mname, bname, logo, descr in rows:
        print(f"  {mname!r} <- brand {bname!r} (logo={'y' if logo else '-'}, description={'y' if descr else '-'})")
        if dry_run:
            continue
        with conn.cursor() as cur:
            cur.execute(
                "update manufacturers set logo_url = coalesce(logo_url, %s), description = coalesce(description, %s) where id = %s",
                (logo, descr, mid),
            )
    if not dry_run:
        conn.commit()


def _targets(conn, column: str, limit: int | None) -> list[tuple[str, str, str]]:
    # most brands first: the makers people will see most
    with conn.cursor() as cur:
        cur.execute(
            f"""
            select m.id, coalesce(m.name_en, m.name), m.website_url from manufacturers m
            where m.website_url is not null and m.{column} is null
            order by (select count(*) from brands b where b.manufacturer_id = m.id) desc, m.name
            """
        )
        rows = [(str(a), b, c) for a, b, c in cur.fetchall()]
    return rows[:limit] if limit else rows


def step_logo(conn, client: httpx.Client, limit: int | None, dry_run: bool) -> None:
    targets = _targets(conn, "logo_url", limit)
    print(f"{len(targets)} maker(s) with a website but no logo")
    if dry_run:
        for _, name, url in targets[:20]:
            print(f"  {name!r} -> {url}")
        return
    found = 0
    for i, (mid, name, url) in enumerate(targets, 1):
        try:
            logo = find_website_logo(client, url, name, MIN_DIMENSION, MIN_SECONDARY_DIMENSION)
        except Exception as e:  # noqa: BLE001
            print(f"  [{i}/{len(targets)}] {name!r} ERROR: {e}", flush=True)
            logo = None
        logo = image_store.store_logo("manufacturers", mid, "logo", logo) if logo else None
        if logo:
            with conn.cursor() as cur:
                cur.execute("update manufacturers set logo_url = %s where id = %s and logo_url is null", (logo, mid))
            conn.commit()
            found += 1
        print(f"  [{i}/{len(targets)}] {name!r} -> {logo or 'no verified logo'}", flush=True)
        time.sleep(REQUEST_DELAY_SEC)
    print(f"\ndone — {found}/{len(targets)} maker(s) got a verified logo")


def _maker_context(conn, mid: str) -> tuple[list[str], list[str]]:
    with conn.cursor() as cur:
        cur.execute(
            """
            select b.canonical_name from brands b where b.manufacturer_id = %s
            order by (select count(*) from silver_products sp where sp.brand_id = b.id) desc limit %s
            """,
            (mid, BRAND_SAMPLE),
        )
        brands = [r[0] for r in cur.fetchall()]
        cur.execute(
            """
            select sp.raw_string from silver_products sp join brands b on b.id = sp.brand_id
            where b.manufacturer_id = %s order by random() limit %s
            """,
            (mid, PRODUCT_SAMPLE),
        )
        products = [r[0] for r in cur.fetchall()]
    return brands, products


def step_description(conn, client: httpx.Client, provider: str, limit: int | None, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    targets = _targets(conn, "description", limit)
    print(f"{len(targets)} maker(s) with a website but no description")
    written = total = 0
    for ci, chunk in enumerate(_chunks(targets, CHUNK)):
        lines, names = [], {}
        for mid, name, url in chunk:
            resp = _fetch_with_retry(client, url)
            text = extract_page_text(resp.text, PAGE_TEXT_CHARS) if resp is not None else ""
            brands, products = _maker_context(conn, mid)
            names[mid] = name
            lines += [f'MANUFACTURER id="{mid}" name={name!r}', f"  BRANDS={brands!r}",
                      f"  REAL_PRODUCTS={products!r}", f"  WEBSITE_TEXT={text!r}", ""]
            time.sleep(REQUEST_DELAY_SEC)
        if dry_run:
            print("\n".join(l[:200] for l in lines))
            continue
        try:
            results = parse_response(caller("\n".join(lines), _SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001
            print(f"  chunk {ci + 1} FAILED, skipping: {e}", flush=True)
            continue
        for mid, descr in results.items():
            if mid not in names:
                continue
            total += 1
            if descr:
                with conn.cursor() as cur:
                    cur.execute("update manufacturers set description = %s where id = %s and description is null", (descr, mid))
                written += 1
            print(f"  {names[mid]!r} -> {descr or '(nothing meaningful)'}", flush=True)
        conn.commit()
    if not dry_run:
        print(f"\ndone — {written}/{total} maker(s) got a description")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--step", choices=["same-brand", "logo", "description", "all"], default="all")
    p.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    p.add_argument("--limit", type=int)
    p.add_argument("--dry-run", action="store_true")
    a = p.parse_args()
    with db.connect() as conn, httpx.Client(timeout=15, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as client:
        if a.step in ("same-brand", "all"):
            step_same_brand(conn, a.dry_run)
        if a.step in ("logo", "all"):
            step_logo(conn, client, a.limit, a.dry_run)
        if a.step in ("description", "all"):
            step_description(conn, client, a.provider, a.limit, a.dry_run)
