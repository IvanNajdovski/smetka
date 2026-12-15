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
    # most widely sold first, matches to a TSV to check by eye, then write them:
    uv run match_gold_images.py --min-chains 6 --limit 50 --review ../../data/logs/images_review.tsv
    uv run match_gold_images.py --apply-review ../../data/logs/images_review.tsv
    # foreign makers' products, searched by their stored English name (no
    # translate request; only the verify step uses the model):
    uv run match_gold_images.py --foreign --english --min-chains 3 --limit 50 --review ../../data/logs/images_review_en.tsv
"""

import argparse
import json
import time

import httpx

import db
from gold_images import add_gold_image
from llm_match import _PROVIDERS
from match_image_search import ddg_image_search

SEARCH_CANDIDATES = 5
TRANSLATE_CHUNK_SIZE = 100
VERIFY_CHUNK_SIZE = 50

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


def target_rows(conn, like: str | None = None, cross_chain_only: bool = True, min_chains: int | None = None,
                limit: int | None = None, skip: set[str] | None = None,
                promoted: bool = False, foreign: bool = False) -> list[tuple[str, str, str | None]]:
    """[(id, canonical_name, brand_name_or_None), ...] for every
    gold_products row with no image yet. `cross_chain_only` (default,
    matching how this script is actually meant to be run) restricts to
    gold products backed by 2+ chains — the smaller, highest-value,
    already-verified-real subset, worth imaging before the much larger
    single-chain backlog. `promoted`: only products on promotion at some
    chain on the latest stats day (the home page's deals and compare list
    show only gold with an image). `foreign`: only products whose brand's
    maker is from outside North Macedonia (their English names find the
    same pack sold abroad)."""
    sql = """
        select gp.id::text, gp.canonical_name, b.canonical_name
        from gold_products gp
        left join brands b on b.id = gp.brand_id
        where gp.image_url is null
    """
    params: list = []
    if min_chains is None:
        min_chains = 2 if cross_chain_only else 1
    if min_chains > 1:
        sql += f"""
            and (
                select count(distinct sp.chain_id)
                from silver_products_gold_product m
                join silver_products sp on sp.id = m.silver_product_id
                where m.gold_product_id = gp.id
            ) >= {int(min_chains)}
        """
    if promoted:
        sql += """
            and exists (
                select 1 from silver_products_gold_product m
                join raw_products r on r.silver_product_id = m.silver_product_id
                join prices p on p.raw_product_id = r.id
                join price_stores ps on ps.price_id = p.id
                where m.gold_product_id = gp.id
                  and p.is_promo and p.regular_price > p.price
                  and ps.last_seen >= (select max(day) from chain_department_stats)
                  and ps.first_seen <= (select max(day) from chain_department_stats))
        """
    if foreign:
        sql += """
            and exists (select 1 from manufacturers mf where mf.id = b.manufacturer_id
                        and mf.country is not null and mf.country <> 'North Macedonia')
        """
    if like:
        sql += " and gp.canonical_name ilike %s"
        params.append(f"%{like}%")
    if skip:
        sql += " and not (gp.id::text = any(%s))"
        params.append(sorted(skip))
    # most widely sold first
    sql += """ order by (select count(distinct sp.chain_id) from silver_products_gold_product m
                         join silver_products sp on sp.id = m.silver_product_id where m.gold_product_id = gp.id) desc, gp.id"""
    if limit:
        sql += f" limit {int(limit)}"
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
    add_gold_image(conn, gold_product_id, image_url, "search")


def apply_review(path: str, extra: bool = False) -> None:
    """Write the matches left in a review TSV (delete the wrong lines first).

    Only products with no image yet get images; several lines for one such
    product go in, in file order (the first becomes the main image); no cap
    on the count. With `extra`, products that already have images get these
    appended instead. A URL the product already has is skipped."""
    rows = [l.rstrip("\n").split("\t") for l in open(path) if l.strip() and not l.startswith("#")]
    with db.connect() as conn:
        n = 0
        written: dict[str, set[str]] = {}
        for gid, _name, url, *_ in rows:
            if gid in written:
                if url in written[gid]:
                    continue
            elif extra:
                have = {u for (u,) in conn.execute(
                    "select url from gold_product_images where gold_product_id = %s", (gid,))}
                if not have:
                    continue
                written[gid] = have
                if url in have:
                    continue
            elif not conn.execute("select 1 from gold_products where id = %s and image_url is null", (gid,)).fetchone():
                continue
            write_image(conn, gid, url)
            written.setdefault(gid, set()).add(url)
            n += 1
        conn.commit()
    print(f"{n}/{len(rows)} image(s) written")


def english_queries(conn, ids: list[str]) -> dict[str, str]:
    """{gold id: search query} from canonical_name_en, the brand put back
    in its own case ("THOMY Mayonnaise 85g" -> "Thomy Mayonnaise 85g");
    products without an English name are left out."""
    with conn.cursor() as cur:
        cur.execute(
            """select gp.id::text, gp.canonical_name_en, coalesce(b.canonical_name_en, b.canonical_name)
               from gold_products gp left join brands b on b.id = gp.brand_id
               where gp.id::text = any(%s) and gp.canonical_name_en is not null""",
            (ids,),
        )
        out = {}
        for rid, name_en, brand in cur.fetchall():
            if brand and name_en.upper().startswith(brand.upper()):
                name_en = brand + name_en[len(brand):]
            out[rid] = name_en
        return out


def run(provider: str, like: str | None, dry_run: bool, cross_chain_only: bool = True,
        min_chains: int | None = None, limit: int | None = None, review: str | None = None,
        skip: set[str] | None = None, promoted: bool = False, chunk: int | None = None,
        foreign: bool = False, english: bool = False) -> None:
    caller = _PROVIDERS[provider]
    # Groq's 8k-tokens-per-request cap answers 400 to a 100-name prompt
    translate_chunk = chunk or TRANSLATE_CHUNK_SIZE
    verify_chunk = min(chunk or VERIFY_CHUNK_SIZE, VERIFY_CHUNK_SIZE)
    out = open(review, "a") if review else None
    with db.connect() as conn:
        targets = target_rows(conn, like, cross_chain_only, min_chains, limit, skip, promoted, foreign)
        scope = "cross-chain" if cross_chain_only else "all"
        print(f"{len(targets)} {scope} gold product(s) need an image")
        if not targets:
            return

        total_matched = total_targets = 0
        with httpx.Client(headers={"User-Agent": "Mozilla/5.0"}) as client:
            for chunk in _chunks(targets, translate_chunk):
                if english:
                    # the stored English name is already a clean search
                    # query (brand + line + size): no translate request
                    queries = english_queries(conn, [rid for rid, _, _ in chunk])
                else:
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
                matched_ids: set[str] = set()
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

                for vchunk in _chunks(verify_batch, verify_chunk):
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
                        if out:
                            name, brand = by_id[rid]
                            out.write("\t".join([rid, name, cands[idx]["image_url"], cands[idx]["title"].replace("\t", " ")]) + "\n")
                            out.flush()
                        else:
                            write_image(conn, rid, cands[idx]["image_url"])
                        total_matched += 1
                        matched_ids.add(rid)
                    conn.commit()
                if out:
                    # no candidates or none verified: logged so a later run can --skip them
                    with open(review + ".nomatch", "a") as nm:
                        for rid, name, _brand in chunk:
                            if rid not in matched_ids:
                                nm.write(f"{rid}\t{name}\n")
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
    parser.add_argument("--chunk", type=int, help="products per model request (Groq needs ~10)")
    parser.add_argument("--promoted", action="store_true", help="only products on promotion on the latest day")
    parser.add_argument("--min-chains", type=int, help="only gold products sold at this many chains or more")
    parser.add_argument("--limit", type=int, help="at most this many gold products, most widely sold first")
    parser.add_argument("--review", metavar="TSV", help="append matches to this TSV instead of writing them")
    parser.add_argument("--apply-review", metavar="TSV", help="write the matches left in a review TSV")
    parser.add_argument("--extra", action="store_true",
                        help="with --apply-review: add to products that already have images")
    parser.add_argument("--foreign", action="store_true",
                        help="only products whose brand's maker is from outside North Macedonia")
    parser.add_argument("--english", action="store_true",
                        help="search with the stored English name instead of translating (no translate request)")
    parser.add_argument("--skip", metavar="TSV", action="append", default=[],
                        help="skip the gold products in this TSV (first column), e.g. rejected matches; repeatable")
    args = parser.parse_args()
    if args.apply_review:
        apply_review(args.apply_review, extra=args.extra)
    else:
        run(args.provider, args.like, args.dry_run, cross_chain_only=not args.all_chains,
            min_chains=args.min_chains, limit=args.limit, review=args.review, promoted=args.promoted, chunk=args.chunk,
            foreign=args.foreign, english=args.english,
            skip={l.split("\t", 1)[0] for f in args.skip for l in open(f) if l.strip()})
