#!/usr/bin/env python3
"""
Product-image sourcing via image search — a fundamentally different
approach from match_fino_images.py/match_brand_website_images.py, tried
after real live testing 2026-09-06 showed per-brand-website scraping
doesn't scale (every brand needed its own multi-round debugging: hand-
tuned regexes, exact subpage discovery, headless-browser lazy-load
fixes, and even then 2 of 5 tried brands never worked at all).

**The user's own live finding that started this**: searching Google in
English (not the raw Macedonian Cyrillic text) for a product surfaces
correct real retailer photos directly — no need to find or scrape the
brand's own website at all. Confirmed live via DuckDuckGo's image search
(`duckduckgo.com/i.js`, no API key needed): "Dove Advanced Deep
Nourishing Shower Gel 400ml" returned genuine retailer packshots
(Pharm24.gr, Gopuff) on the first page. **This generalizes far beyond
the 30 brands with a websiteUrl** — it works from the product name
alone, so it applies to any brand/product in the catalog.

**Real, confirmed risk**: blind top-result trust is dangerous. The same
live test on "Bekutan Aqua Wet Wipes 72" (a smaller regional brand with
thin English-language indexing) returned generic unrelated wet-wipe
stock photos from unrelated companies — plausible-looking, confidently
returned, completely wrong. Three-stage pipeline to guard against this,
same "wrong image is worse than none" discipline as every other script
in this pipeline:

1. **Translate** (batch LLM call) — raw Macedonian Cyrillic text ->
   a clean English search query (brand + product line/variant + size).
   Needed because DDG's image index is overwhelmingly English/Latin-
   script; searching the raw Cyrillic text directly returns far fewer
   and lower-quality results (not separately verified in this file, but
   consistent with why match_brand_website_images.py's LLM matching
   step always converts to the brand's own English naming first).
2. **Search** (no LLM, plain HTTP) — DuckDuckGo image search, one query
   per row, top N candidates (image_url + title).
3. **Verify** (batch LLM call) — given the ORIGINAL raw text (not the
   translated query — the model's own brand/product knowledge works
   better against the authentic text) and the candidate titles, judge
   which candidate (if any) is confidently the same real product.
   Returns null rather than guessing when unsure.

Run:
    uv run match_image_search.py --brand Dove --dry-run
    uv run match_image_search.py --brand Dove --provider gemini
    uv run match_image_search.py --provider gemini          # ALL brands, no website needed
"""

import argparse
import json
import re
import time

import httpx

import db
from llm_match import _PROVIDERS
from match_brand_website_images import target_rows, write_image

SEARCH_CANDIDATES = 5
TRANSLATE_CHUNK_SIZE = 100
VERIFY_CHUNK_SIZE = 50
DDG_TIMEOUT = 15

_TRANSLATE_SYSTEM_PROMPT = """\
You translate Macedonian retail product listings into clean English \
search queries, for a specific brand.

For each listing, produce a short English search query: brand name + \
product line/variant + size/pack, in the form a real product search \
engine query would use (e.g. "Dove Advanced Deep Nourishing Shower Gel \
400ml"). Use your own knowledge of the brand's real English product \
naming — don't transliterate literally.

Respond ONLY with JSON:
{"queries": [{"id": "...", "query": "..."}]}
Include every input id exactly once.
"""

_VERIFY_SYSTEM_PROMPT = """\
You verify image-search results for Macedonian retail products. Every \
LISTING belongs to a SPECIFIC BRAND, named for you. For each LISTING \
(original raw text) you're given several CANDIDATE image results (their \
titles, from a real image search). Judge whether any candidate is \
confidently a photo of the exact same real product from THAT SAME BRAND \
— same brand, same product line/variant, same size where visible in the \
title.

Real, confirmed failure mode: a candidate whose product CATEGORY and \
SIZE match (e.g. "Good Night Tea 200g") but whose title names a \
DIFFERENT brand than the one given (e.g. "Humana Good Night Tea" when \
the listing's brand is "Бекутан") — REJECT this even though it looks \
like a strong match on every other attribute. A right-category-wrong-\
brand photo is exactly as wrong as a right-brand-wrong-product one.

Image search can also return confidently-wrong results in other ways (a \
generic stock photo of an unrelated similar-looking product) — when NOT \
genuinely confident the brand AND product both match, return null rather \
than guessing.

Respond ONLY with JSON:
{"results": [{"id": "...", "candidate_index": <int> or null}]}
Include every input id exactly once. candidate_index is 0-based into
that listing's own candidate list.
"""


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def ddg_image_search(client: httpx.Client, query: str, n: int = SEARCH_CANDIDATES) -> list[dict]:
    """[{image_url, title}, ...] via DuckDuckGo's image-search endpoint —
    no API key, no account. Tolerant of failure (a blocked/malformed
    response just yields no candidates for that query, not an exception
    that kills the whole batch)."""
    try:
        r = client.get("https://duckduckgo.com/", params={"q": query}, timeout=DDG_TIMEOUT)
        vqd_match = re.search(r"vqd=([\d-]+)", r.text)
        if not vqd_match:
            return []
        r2 = client.get(
            "https://duckduckgo.com/i.js",
            params={"q": query, "vqd": vqd_match.group(1), "o": "json"},
            timeout=DDG_TIMEOUT,
        )
        data = r2.json()
    except (httpx.HTTPError, ValueError):
        return []
    return [{"image_url": r["image"], "title": r.get("title", "")} for r in data.get("results", [])[:n]]


def build_translate_prompt(batch: list[tuple[str, str, str]], brand_name: str) -> str:
    lines = [f"BRAND: {brand_name}", ""]
    for rid, _, text in batch:
        lines.append(f'- id="{rid}" text={text!r}')
    return "\n".join(lines)


def parse_translate_response(text: str) -> dict[str, str]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {q["id"]: q["query"] for q in payload["queries"]}


def build_verify_prompt(batch: list[tuple[str, str, list[dict]]], brand_name: str) -> str:
    lines = [f"BRAND: {brand_name}", ""]
    for rid, raw_text, candidates in batch:
        lines.append(f'LISTING id="{rid}" text={raw_text!r}:')
        for i, c in enumerate(candidates):
            lines.append(f"  {i}: {c['title']!r}")
        lines.append("")
    return "\n".join(lines)


def parse_verify_response(text: str) -> dict[str, int | None]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {r["id"]: r.get("candidate_index") for r in payload["results"]}


def run(provider: str, only_brand: str | None, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        with conn.cursor() as cur:
            if only_brand:
                cur.execute("select id, canonical_name from brands where canonical_name = %s", (only_brand,))
            else:
                cur.execute("select id, canonical_name from brands order by canonical_name")
            brands = [(str(bid), name) for bid, name in cur.fetchall()]

        total_matched = total_targets = 0
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}) as client:
            for brand_id, name in brands:
                targets = target_rows(conn, brand_id)
                if not targets:
                    continue
                print(f"\n=== {name} — {len(targets)} row(s) need an image ===")

                for chunk in _chunks(targets, TRANSLATE_CHUNK_SIZE):
                    # --- translate ---
                    try:
                        queries = parse_translate_response(
                            caller(build_translate_prompt(chunk, name), _TRANSLATE_SYSTEM_PROMPT)
                        )
                    except Exception as e:  # noqa: BLE001
                        print(f"  translate FAILED for a chunk of {len(chunk)}, skipping it: {e}")
                        continue

                    if dry_run:
                        for rid, _, text in chunk[:5]:
                            print(f"  {text!r} -> {queries.get(rid)!r}")
                        continue

                    # --- search (per row, no LLM) ---
                    by_id = {rid: (table, text) for rid, table, text in chunk}
                    verify_batch: list[tuple[str, str, list[dict]]] = []
                    for rid, query in queries.items():
                        if rid not in by_id:
                            continue
                        candidates = ddg_image_search(client, query)
                        if candidates:
                            verify_batch.append((rid, by_id[rid][1], candidates))
                        time.sleep(0.3)  # light politeness delay, no documented DDG rate limit to target

                    print(f"  searched {len(verify_batch)}/{len(chunk)} row(s), got candidates")

                    # --- verify (batched) ---
                    for vchunk in _chunks(verify_batch, VERIFY_CHUNK_SIZE):
                        try:
                            results = parse_verify_response(
                                caller(build_verify_prompt(vchunk, name), _VERIFY_SYSTEM_PROMPT)
                            )
                        except Exception as e:  # noqa: BLE001
                            print(f"  verify FAILED for a chunk of {len(vchunk)}, skipping it: {e}")
                            continue
                        vby_id = {rid: (text, cands) for rid, text, cands in vchunk}
                        for rid, idx in results.items():
                            if rid not in vby_id or idx is None:
                                continue
                            _, cands = vby_id[rid]
                            if not (0 <= idx < len(cands)):
                                continue
                            table, _ = by_id[rid]
                            write_image(conn, rid, table, cands[idx]["image_url"])
                            total_matched += 1
                        conn.commit()
                    total_targets += len(chunk)

        if not dry_run:
            print(f"\ndone — {total_matched}/{total_targets} row(s) matched")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--brand", help="only process this one brand (exact canonical_name)")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    run(args.provider, args.brand, args.dry_run)
