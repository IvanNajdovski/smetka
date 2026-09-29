#!/usr/bin/env python3
"""
Product-image sourcing for the GOLD layer — the re-scoping
match_image_search.py's own module docstring already flagged as the
right next step ("one image-search pass per real-world product instead
of per chain-alias") once gold_products existed. Direct port of that
file's three-stage pipeline (translate -> DuckDuckGo image search ->
verify), retargeted at `gold_products` instead of `silver_products`/
`catalog_products`.

**Source text is `gold_products.canonical_name`, not a raw chain
listing** — already clean, LLM-generated Macedonian product names (see
build_gold_products.py), a better translate-step input than the raw,
often abbreviated/inconsistent per-chain strings match_image_search.py
had to work from.

**Handles unbranded gold products too, not just branded ones** — roughly
half of gold_products have `brand_id IS NULL` (private-label/unresolved
brand is real, not a gap to route around — see build_gold_products.py's
own `_agreed_brand_id()` docstring). match_image_search.py's prompts
required a brand name; here the BRAND line is only included when one is
known, and the verify prompt's "right category, wrong brand" rejection
rule is scoped to only apply when a brand is actually given, so an
unbranded product isn't held to a check it structurally can't pass.

Run:
    uv run match_gold_images.py --dry-run
    uv run match_gold_images.py --provider gemini --like "Кока Кола"
    uv run match_gold_images.py --provider gemini          # everything
"""

import argparse
import json
import time

import httpx

import db
from llm_match import _PROVIDERS
from match_image_search import ddg_image_search

SEARCH_CANDIDATES = 5
TRANSLATE_CHUNK_SIZE = 100
VERIFY_CHUNK_SIZE = 50
DDG_TIMEOUT = 15

_TRANSLATE_SYSTEM_PROMPT = """\
You translate Macedonian retail product names into clean English search \
queries.

For each product, produce a short English search query: brand (if \
given) + product line/variant + size/pack, in the form a real product \
search engine query would use (e.g. "Dove Advanced Deep Nourishing \
Shower Gel 400ml"). Use your own knowledge of real product naming — \
don't transliterate literally. If no brand is given, infer the most \
useful search query from the product name alone.

Respond ONLY with JSON:
{"queries": [{"id": "...", "query": "..."}]}
Include every input id exactly once.
"""

_VERIFY_SYSTEM_PROMPT = """\
You verify image-search results for Macedonian retail products. For \
each LISTING (a canonical product name, optionally with its BRAND) \
you're given several CANDIDATE image results (their titles, from a \
real image search). Judge whether any candidate is confidently a photo \
of the exact same real product — same brand (when one is given), same \
product line/variant, same size where visible in the title.

Real, confirmed failure mode: a candidate whose product CATEGORY and \
SIZE match but whose title names a DIFFERENT brand than the one given \
— REJECT this even though it looks like a strong match on every other \
attribute. A right-category-wrong-brand photo is exactly as wrong as a \
right-brand-wrong-product one. This rule only applies when a BRAND is \
actually given for the listing — an unbranded listing has no brand to \
check against, judge it on product/variant/size alone.

Image search can also return confidently-wrong results in other ways (a \
generic stock photo of an unrelated similar-looking product) — when NOT \
genuinely confident the product matches, return null rather than \
guessing.

Respond ONLY with JSON:
{"results": [{"id": "...", "candidate_index": <int> or null}]}
Include every input id exactly once. candidate_index is 0-based into
that listing's own candidate list.
"""


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def target_rows(conn, like: str | None = None, cross_chain_only: bool = True) -> list[tuple[str, str, str | None]]:
    """[(id, canonical_name, brand_name_or_None), ...] for every
    gold_products row with no image yet. `cross_chain_only` (default,
    matching how this script is actually meant to be run) restricts to
    gold products backed by 2+ chains — the smaller, highest-value,
    already-verified-real subset, worth imaging before the much larger
    single-chain backlog."""
    sql = """
        select gp.id::text, gp.canonical_name, b.canonical_name
        from gold_products gp
        left join brands b on b.id = gp.brand_id
        where gp.image_url is null
    """
    params: list = []
    if cross_chain_only:
        sql += """
            and (
                select count(distinct sp.chain_id)
                from silver_products_gold_product m
                join silver_products sp on sp.id = m.silver_product_id
                where m.gold_product_id = gp.id
            ) >= 2
        """
    if like:
        sql += " and gp.canonical_name ilike %s"
        params.append(f"%{like}%")
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(rid), name, brand) for rid, name, brand in cur.fetchall()]


def build_translate_prompt(batch: list[tuple[str, str, str | None]]) -> str:
    lines = []
    for rid, name, brand in batch:
        prefix = f"BRAND={brand!r} " if brand else ""
        lines.append(f'- id="{rid}" {prefix}text={name!r}')
    return "\n".join(lines)


def parse_translate_response(text: str) -> dict[str, str]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {q["id"]: q["query"] for q in payload["queries"]}


def build_verify_prompt(batch: list[tuple[str, str, str | None, list[dict]]]) -> str:
    lines = []
    for rid, name, brand, candidates in batch:
        brand_part = f" BRAND={brand!r}" if brand else ""
        lines.append(f'LISTING id="{rid}"{brand_part} text={name!r}:')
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


def write_image(conn, gold_product_id: str, image_url: str) -> None:
    with conn.cursor() as cur:
        cur.execute("update gold_products set image_url = %s where id = %s", (image_url, gold_product_id))


def run(provider: str, like: str | None, dry_run: bool, cross_chain_only: bool = True) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = target_rows(conn, like, cross_chain_only)
        scope = "cross-chain" if cross_chain_only else "all"
        print(f"{len(targets)} {scope} gold product(s) need an image")
        if not targets:
            return

        total_matched = total_targets = 0
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}) as client:
            for chunk in _chunks(targets, TRANSLATE_CHUNK_SIZE):
                try:
                    queries = parse_translate_response(caller(build_translate_prompt(chunk), _TRANSLATE_SYSTEM_PROMPT))
                except Exception as e:  # noqa: BLE001
                    print(f"  translate FAILED for a chunk of {len(chunk)}, skipping it: {e}")
                    continue

                if dry_run:
                    for rid, name, brand in chunk[:5]:
                        print(f"  {name!r} (brand={brand}) -> {queries.get(rid)!r}")
                    continue

                by_id = {rid: (name, brand) for rid, name, brand in chunk}
                verify_batch: list[tuple[str, str, str | None, list[dict]]] = []
                for rid, query in queries.items():
                    if rid not in by_id:
                        continue
                    candidates = ddg_image_search(client, query, SEARCH_CANDIDATES)
                    if candidates:
                        name, brand = by_id[rid]
                        verify_batch.append((rid, name, brand, candidates))
                    time.sleep(0.3)

                print(f"  searched {len(verify_batch)}/{len(chunk)} row(s), got candidates")

                for vchunk in _chunks(verify_batch, VERIFY_CHUNK_SIZE):
                    try:
                        results = parse_verify_response(caller(build_verify_prompt(vchunk), _VERIFY_SYSTEM_PROMPT))
                    except Exception as e:  # noqa: BLE001
                        print(f"  verify FAILED for a chunk of {len(vchunk)}, skipping it: {e}")
                        continue
                    vby_id = {rid: cands for rid, _, _, cands in vchunk}
                    for rid, idx in results.items():
                        if rid not in vby_id or idx is None:
                            continue
                        cands = vby_id[rid]
                        if not (0 <= idx < len(cands)):
                            continue
                        write_image(conn, rid, cands[idx]["image_url"])
                        total_matched += 1
                    conn.commit()
                total_targets += len(chunk)

        if not dry_run:
            print(f"\ndone — {total_matched}/{total_targets} row(s) matched")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--like", help="only gold products whose canonical_name matches this (ILIKE)")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--all-chains",
        action="store_true",
        help="include single-chain gold products too (default: cross-chain only, the smaller high-value subset)",
    )
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run, cross_chain_only=not args.all_chains)
