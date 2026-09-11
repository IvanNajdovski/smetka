#!/usr/bin/env python3
"""
Backfills brands.description — added 2026-09-10 at the user's own
request, scoped explicitly by them to only brands that ALREADY have
websiteUrl set (~562 at the time this was built), same "don't guess, use
what's already trusted" discipline as backfill_brand_images_from_website.py.

Fetches each brand's own website_url directly (no domain-guessing LLM
call needed, the URL is already trusted), strips it down to visible page
text, and writes a short (2-3 sentence) English description grounded in
BOTH that page text AND a sample of the brand's own real catalog products
(brand_sample_products(), same pattern populate_brand_web_presence.py's
verify step already uses) — the product sample matters because a site's
homepage text is sometimes generic corporate boilerplate that doesn't
actually say what the brand sells; the real product names anchor the
description in what this catalog actually needs it for.

Batches BRAND_CHUNK brands per LLM request (extracted text is truncated
per brand to PAGE_TEXT_CHARS first) rather than one request per brand —
562 brands would otherwise mean 562 requests, the same request-count
discipline every other batch-LLM script in this pipeline already follows.

Run:
    uv run generate_brand_descriptions.py --dry-run
    uv run generate_brand_descriptions.py --provider openrouter
    uv run generate_brand_descriptions.py --provider openrouter --like Nivea
"""

import argparse
import re
import time

import httpx
from bs4 import BeautifulSoup

import db
from llm_match import _PROVIDERS, _chunks

FETCH_RETRIES = 3
PAGE_TEXT_CHARS = 2500  # per-brand visible-text budget shown to the LLM
PRODUCT_SAMPLE_SIZE = 6
BRAND_CHUNK = 8  # brands per LLM request — each carries a page-text excerpt, keep requests bounded
REQUEST_DELAY_SEC = 0.3

_SYSTEM_PROMPT = """\
You write short brand descriptions for a grocery/retail price-comparison \
catalog. For each BRAND you're given its own WEBSITE_TEXT (raw visible \
text scraped from its real website) and a sample of its own REAL \
PRODUCTS as they appear in this catalog.

Write a factual, neutral 2-3 sentence description of the brand: what \
kind of company it is and what kind of products it makes/sells. Base it \
on the given website text and product sample — do not invent facts \
(founding dates, awards, ownership, specific claims) that aren't \
supported by what's shown. If the website text is generic marketing \
copy with little real information, lean on the product sample instead \
and keep the description simple. Write in English regardless of the \
website's own language. No marketing fluff/superlatives ("premium", \
"leading", "world-class") unless the product sample specifically \
justifies it.

Respond ONLY with JSON:
{"descriptions": [{"id": "...", "description": "..."}]}
Include every input id exactly once. If you genuinely cannot write a
meaningful description from what's given (near-empty website text AND
generic product names), use an empty string "" rather than guessing.
"""

_TAG_STRIP_RE = re.compile(r"<(script|style|noscript)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)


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


def extract_page_text(html_text: str, max_chars: int) -> str:
    cleaned = _TAG_STRIP_RE.sub(" ", html_text)
    soup = BeautifulSoup(cleaned, "html.parser")
    text = soup.get_text(separator=" ", strip=True)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:max_chars]


def brand_sample_products(conn, brand_id: str) -> list[str]:
    with conn.cursor() as cur:
        cur.execute(
            "select raw_string from silver_products where brand_id = %s limit %s",
            (brand_id, PRODUCT_SAMPLE_SIZE),
        )
        names = [r[0] for r in cur.fetchall()]
        if len(names) < PRODUCT_SAMPLE_SIZE:
            cur.execute(
                "select canonical_name from catalog_products where brand_id = %s limit %s",
                (brand_id, PRODUCT_SAMPLE_SIZE - len(names)),
            )
            names += [r[0] for r in cur.fetchall()]
    return names


def brands_missing_description(
    conn, like: str | None, limit: int | None, by_product_count: bool
) -> list[tuple[str, str, str]]:
    if by_product_count:
        sql = """
            select b.id, b.canonical_name, b.website_url from brands b
            where b.website_url is not null and b.description is null
        """
        params: list[str] = []
        if like:
            sql += " and b.canonical_name ilike %s"
            params.append(f"%{like}%")
        sql += """
            order by (
                (select count(*) from silver_products sp where sp.brand_id = b.id) +
                (select count(*) from catalog_products cp where cp.brand_id = b.id)
            ) desc
        """
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = [(str(bid), name, url) for bid, name, url in cur.fetchall()]
        return rows[:limit] if limit else rows

    sql = "select id, canonical_name, website_url from brands where website_url is not null and description is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name ilike %s"
        params.append(f"%{like}%")
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = [(str(bid), name, url) for bid, name, url in cur.fetchall()]
    return rows[:limit] if limit else rows


def build_prompt(batch: list[tuple[str, str, list[str], str]]) -> str:
    lines = []
    for bid, name, products, page_text in batch:
        lines.append(f'BRAND id="{bid}" name={name!r}')
        lines.append(f"  REAL_PRODUCTS={products!r}")
        lines.append(f"  WEBSITE_TEXT={page_text!r}")
        lines.append("")
    return "\n".join(lines)


def parse_response(text: str) -> dict[str, str]:
    import json

    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        # strict=False allows a raw/unescaped control character (a literal
        # newline, not \n) inside a JSON string value — real, confirmed
        # live: a generated description occasionally contains an actual
        # newline the model never escaped. Strict-mode json.loads treats
        # that as a hard parse error even though the surrounding JSON is
        # otherwise perfectly well-formed.
        payload = json.loads(text, strict=False)
    except json.JSONDecodeError as e:
        # same recovery as llm_match.py's own parse_response() — "Extra
        # data" means a complete, valid object was parsed up to e.pos and
        # only then hit trailing junk (a stray fence/prose); that leading
        # object is real, usable data, not worth discarding the whole
        # chunk over. Any other JSONDecodeError means genuine truncation,
        # re-raised below.
        if e.msg.startswith("Extra data"):
            try:
                payload = json.loads(text[: e.pos], strict=False)
            except json.JSONDecodeError:
                raise e from None
        else:
            raise
    # skip any entry missing "id" rather than KeyError-ing the whole
    # chunk over one malformed item — real, confirmed live: the model
    # occasionally drops the id field on one entry in an otherwise-valid
    # response, and every OTHER entry in that chunk is still good data.
    return {r["id"]: r.get("description", "") for r in payload["descriptions"] if "id" in r}


def write_description(conn, brand_id: str, description: str) -> None:
    with conn.cursor() as cur:
        cur.execute("update brands set description = %s where id = %s", (description, brand_id))


def run(provider: str, like: str | None, limit: int | None, dry_run: bool, by_product_count: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn, httpx.Client(
        timeout=15, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}
    ) as client:
        targets = brands_missing_description(conn, like, limit, by_product_count)
        print(f"{len(targets)} brand(s) with a website_url but no description")
        if not targets:
            return

        total = written = 0
        t0 = time.time()
        for ci, chunk in enumerate(_chunks(targets, BRAND_CHUNK)):
            batch: list[tuple[str, str, list[str], str]] = []
            for bid, name, url in chunk:
                resp = _fetch_with_retry(client, url)
                page_text = extract_page_text(resp.text, PAGE_TEXT_CHARS) if resp is not None else ""
                products = brand_sample_products(conn, bid)
                batch.append((bid, name, products, page_text))
                time.sleep(REQUEST_DELAY_SEC)

            if dry_run:
                print(f"\n--- chunk {ci + 1} ---")
                for bid, name, products, page_text in batch:
                    print(f"  {name!r} (products={products}, page_text_len={len(page_text)})")
                continue

            try:
                results = parse_response(caller(build_prompt(batch), _SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  chunk {ci + 1} FAILED, skipping: {e}")
                continue

            by_id = {bid: name for bid, name, _, _ in batch}
            for bid, description in results.items():
                if bid not in by_id:
                    continue
                total += 1
                if description:
                    write_description(conn, bid, description)
                    written += 1
                    print(f"  {by_id[bid]!r} -> {description}")
                else:
                    print(f"  {by_id[bid]!r} -> (no meaningful description)")
            conn.commit()

            done = min((ci + 1) * BRAND_CHUNK, len(targets))
            elapsed = time.time() - t0
            rate = done / elapsed if elapsed else 0
            eta_min = (len(targets) - done) / rate / 60 if rate else float("inf")
            print(
                f"  -- progress: {done}/{len(targets)}, written={written} "
                f"({elapsed:.0f}s elapsed, ~{eta_min:.0f}min remaining)",
                flush=True,
            )

        if not dry_run:
            print(f"\ndone — {written}/{total} brand(s) got a real description")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--like", help="only process canonical_names containing this substring")
    parser.add_argument("--limit", type=int, help="only process the first N matching brands")
    parser.add_argument("--dry-run", action="store_true", help="print what would be sent, no API calls or writes")
    parser.add_argument(
        "--by-product-count", action="store_true",
        help="process brands highest-product-count-first instead of alphabetically",
    )
    args = parser.parse_args()
    run(args.provider, args.like, args.limit, args.dry_run, args.by_product_count)
