#!/usr/bin/env python3
"""
Populates brands.websiteUrl/logoUrl/imageUrl via search + LLM verify —
same shape as match_image_search.py's product-image pipeline (search,
then one batched LLM call judges the candidates), applied to BRANDS
instead of products. User's own framing, 2026-09-06.

**Real history, why this isn't just a plain search + text-match**: the
first version of this script searched, then did a CHEAP TEXT check (did
the brand name appear on the candidate page/in its title) with no LLM at
all. Two real, serious failure classes found live before this version:
1. SKU-code/fragment "brands" (exactly what audit_brands.py's `validity`
   check already flags — 335 of them) have a text-match verification
   that's nearly meaningless for a 2-4 character string: `'526'` (a SKU
   code) matched uscis.gov ("Form I-526" contains "526"); `'AB'` matched
   Rockwell Automation's Allen-Bradley page; `'ABC'` matched abc.com (the
   TV network); `'3-FP'` matched a firearms manufacturer.
2. Even for a real, validity-passing brand name, a plain substring/word
   check can't distinguish "this page is about the brand" from "this
   word coincidentally appears in an unrelated real thing's name":
   `'Altos'` matched losaltosca.gov (the California city "Los Altos");
   `'7Days'` matched a video game (7daystodie.com) instead of the real
   Greek snack brand; `'Admiral'` matched UK insurance; `'Adler'` matched
   a university; `'Agro'`/`'Aris'` matched unrelated generic-sounding
   sites.

Neither class is fixable by a stronger text heuristic — both need real
judgment. Fixed by dropping the plain-text-check entirely and using the
same search-then-LLM-verify shape match_image_search.py already proved
out for product images: DuckDuckGo returns 5-8 real candidates per
brand/field, and a SINGLE BATCHED LLM call (across many brands' worth of
candidates at once, `VERIFY_CHUNK_SIZE`) judges which candidate (if any)
is genuinely correct — same "return null rather than guess" discipline.
This still isn't full image-content verification (no vision call) — the
model judges from candidate TITLES/URLs/snippets, same as the product-
image pipeline's own verify step judges from titles, not pixels.

Also excludes every brand `audit_brands.py validity` already flagged as
not a real brand at all — its saved output
(`data/flagged_invalid_brand_ids.txt`) is loaded once; regenerate it by
re-running that command and re-extracting ids the same way if the brand
table changes significantly. This alone doesn't solve failure class 2
above (a real, valid brand name can still coincidentally collide with an
unrelated real thing), which is why the LLM-verify step matters even
with this exclusion in place.

**Third real failure class, found live 2026-09-07 on the very first
real full-scale run (50 brands): the verify step judged from the brand
NAME alone, with zero visibility into what that brand actually sells.**
"Таргет" (a real Balkan school-supplies brand selling backpacks/pencil
cases — confirmed by its own `silver_products`/`catalog_products` rows:
"Таргет Ранец", "ЕТУИ ПОЛНИ ТАРГЕТ") was confidently matched to
target.com, the US retail chain — an English-language "official
website" search for a name that also belongs to a much more famous
international brand drowns out the real (much smaller, Cyrillic-market)
brand's own results, and nothing in the prompt let the model catch it:
it had no way to know this specific brand sells stationery, not general
merchandise. Fixed by giving the verify prompt each brand's own sample
product names (`brand_sample_products()`, up to
`PRODUCT_SAMPLE_SIZE` real `raw_string`/`canonical_name` rows) — the
same kind of real-catalog grounding `audit_brands.py`'s `consistency`
check already uses for brand-vs-product fit, just applied here to
brand-vs-website/image fit instead. The system prompt now explicitly
instructs: if the candidate is about a different kind of product than
the brand's own sample rows show, treat it as a coincidental-name
collision and return null.

Run:
    uv run populate_brand_web_presence.py --field website --dry-run
    uv run populate_brand_web_presence.py --field website --provider gemini
    uv run populate_brand_web_presence.py --field logo --provider gemini
    uv run populate_brand_web_presence.py --field image --provider gemini
    uv run populate_brand_web_presence.py --field all --provider gemini --like Vitalia
"""

import argparse
import json
import re
import time
from pathlib import Path
from urllib.parse import unquote

import httpx
from bs4 import BeautifulSoup

import db
from brand_logos import cyrillic_to_latin
from categorize import OUT_OF_SCOPE_MAIN_CATEGORIES
from llm_match import _PROVIDERS

# Our own tracked retail chains' domains (see adapters/*.py) and Facebook's
# ephemeral share-link path — never a brand's own official site, even when
# a real product genuinely sells there. A retailer's manufacturer-listing
# or product page mentions the brand's real products (so it reads as a
# plausible match to the LLM verify step, which judges from titles/URLs
# against the brand's own sample products), but it's categorically the
# WRONG kind of URL for this field. Found live 2026-09-10: 27 brands
# (Spirit One, LeBon, Saluti, Илиос, etc.) had silently collected a
# kam.com.mk/vero.com.mk retailer page instead of a real site across
# several earlier batches — see services/ingest/CLAUDE.md.
_EXCLUDED_WEBSITE_HOSTS = re.compile(
    r"(kam\.com\.mk|vero\.com\.mk|kipper\.mk|ramstore\.com\.mk|"
    r"stokomak|proverkanaceni\.mk|zur\.mk|dim\.mk|spar\.mk|atanasovski\.com\.mk|"
    # martineli.com is an unrelated Bulgarian furniture/interior-design
    # company that the verify step confidently (and wrongly) matched to
    # the Macedonian deli-meats brand "Мартинели" TWICE across two
    # separate runs this session (same wrong domain both times, not
    # random nondeterminism) — see services/ingest/CLAUDE.md. Never a
    # correct match for anything in this catalog, so excluded outright.
    r"martineli\.com)",
    re.IGNORECASE,
)
# NOTE: a blanket `facebook.com/share/...` exclusion was tried and
# REMOVED the same session it was added — two real candidates matching
# that shape ("Кроко"/crackers, "Гроздановски"/meat products) were both
# manually verified genuinely correct (their real manufacturer's own
# Facebook page, just filed under the company's legal name rather than
# the brand name — e.g. Кроко is made by "S.C. CROCO NIMEKS ДОО"). A
# share-link's URL SHAPE alone doesn't mean it's wrong — check the
# actual page content before excluding a pattern like this again.

DDG_TIMEOUT = 15
WEB_CANDIDATES = 10
IMAGE_CANDIDATES = 8
VERIFY_CHUNK_SIZE = 30  # brands per LLM call — each carries up to 8 candidates, so this stays well under any output-token cap (see match_image_search.py's MAX_TOKENS incident)
PRODUCT_SAMPLE_SIZE = 5  # real product names per brand shown to the verifier, so it can catch a name collision with a different kind of product entirely (see the Таргет/target.com incident)
DDG_BLOCK_WAIT_SEC = 600  # a bot-check block lifted within ~10-20 min in practice
DDG_BLOCK_RETRIES = 4
REQUEST_DELAY_SEC = 3  # was 0.5; that pace hit DuckDuckGo's bot-check within a few dozen queries  # politeness on DDG requests, no documented rate limit to target
FLAGGED_INVALID_IDS_PATH = Path(__file__).parent / "data" / "flagged_invalid_brand_ids.txt"

_AUDIT_WEBSITE_SYSTEM_PROMPT = """\
You audit ALREADY-STORED website URLs for retail brand names — not new \
search results, a URL a previous (buggy) pipeline already saved. For \
each BRAND you're given its own REAL PRODUCTS (from an actual retail \
catalog) and the STORED URL. Judge whether that URL is genuinely this \
brand's own official site, given what the brand actually sells.

The bug this audit exists to catch: an earlier version matched brand \
names to unrelated same-named organizations purely by text coincidence \
— e.g. a Macedonian peanut-snack brand "2U" was stored with \
https://2u.com/ (an unrelated US online-education company), and a \
UK insurance company's URL was stored for an unrelated brand named \
"Admiral". A stored URL for a company selling a COMPLETELY DIFFERENT \
kind of product than the brand's own real products is exactly this bug \
— flag it as wrong. Only confirm a URL as correct when it plausibly \
matches what the brand's own products show; when genuinely unsure, flag \
it as wrong rather than assume it's fine (a human reviews every flag).

Respond ONLY with JSON:
{"results": [{"id": "...", "correct": true or false}]}
Include every input id exactly once.
"""


_VERIFY_WEBSITE_SYSTEM_PROMPT = """\
You verify web-search results for retail brand names. For each BRAND \
you're given a few of its own REAL PRODUCTS (from an actual retail \
catalog) and several CANDIDATE search results (title + URL). Judge \
whether any candidate is confidently that brand's own real official \
website — not a coincidentally-similar-named unrelated organization, \
person, or place.

Real confirmed failure modes to watch for: a short/generic brand name \
matching an unrelated company by pure text coincidence (a SKU code \
matching a government form number, an acronym matching an unrelated \
corporation); a real brand name that is ALSO a substring/word of an \
unrelated real proper noun (a brand named "Altos" matching the US city \
"Los Altos"; a snack brand named "7Days" matching an unrelated video \
game called "7 Days to Die"); and a real brand name that ALSO belongs \
to a much more famous, unrelated company selling a COMPLETELY DIFFERENT \
kind of product (a Balkan stationery/school-supplies brand called \
"Target" — confirmed real products: school backpacks, pencil cases — \
matched to target.com, the unrelated US general-merchandise retailer,
because an English "official website" search is dominated by the more
famous namesake). Use the brand's own REAL PRODUCTS to catch this last
case: if a candidate's site/company is about a different kind of
product than what this brand's own products show, that's very likely a
coincidental-name collision, not a match. A brand's real official site
is normally unmistakable once you know the brand and what it actually
sells — when genuinely unsure, or every candidate looks like an
unrelated coincidence, return null rather than guessing.

Respond ONLY with JSON:
{"results": [{"id": "...", "candidate_index": <int> or null}]}
Include every input id exactly once. candidate_index is 0-based into
that BRAND's own candidate list.
"""

_VERIFY_IMAGE_SYSTEM_PROMPT = """\
You verify image-search results for retail brand names (searched for \
"{brand} logo" or "{brand} image"). For each BRAND you're given a few \
of its own REAL PRODUCTS (from an actual retail catalog) and several \
CANDIDATE image results (titles only — you cannot see the images \
themselves). Judge whether any candidate's TITLE confidently identifies \
it as a real logo/image of THAT SPECIFIC brand, not an unrelated \
similarly-named thing.

Same real failure modes as web search — including a brand name that \
also belongs to a much more famous, unrelated company selling a \
completely different kind of product (see the "Target" school-supplies-\
brand-vs-target.com incident this pipeline already hit). Use the \
brand's own REAL PRODUCTS to judge fit: when a candidate's title \
doesn't clearly reference the actual brand/company AND its real product \
line, return null rather than guessing.

Respond ONLY with JSON:
{"results": [{"id": "...", "candidate_index": <int> or null}]}
Include every input id exactly once. candidate_index is 0-based into
that BRAND's own candidate list.
"""


def load_flagged_invalid_ids() -> set[str]:
    if not FLAGGED_INVALID_IDS_PATH.exists():
        return set()
    return {line.strip() for line in FLAGGED_INVALID_IDS_PATH.read_text().splitlines() if line.strip()}


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


# Full browser-like headers: with a bare "Mozilla/5.0" User-Agent DuckDuckGo
# answered every query with its bot-check page (found 2026-09-27 — the user
# could search fine in a browser from the same machine); with these it
# returns normal results.
BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9,mk;q=0.8",
    "Referer": "https://html.duckduckgo.com/",
}


class DdgBlocked(Exception):
    """DuckDuckGo answered with its bot-check page instead of results."""


def ddg_web_search(client: httpx.Client, query: str, n: int = WEB_CANDIDATES) -> list[dict]:
    """[{url, title}, ...] via DuckDuckGo's plain HTML search. Raises
    DdgBlocked on the bot-check page (HTTP 202, "anomaly") — found
    2026-09-27: it used to read as "no results", so a blocked run logged
    "found 0/N" and looked like it worked."""
    try:
        resp = client.get("https://html.duckduckgo.com/html/", params={"q": query}, timeout=DDG_TIMEOUT)
    except httpx.HTTPError:
        return []
    if resp.status_code == 202 or "anomaly" in resp.text[:20000].lower():
        raise DdgBlocked(query)
    soup = BeautifulSoup(resp.text, "html.parser")
    results = []
    for a in soup.select("a.result__a"):
        href = a.get("href", "")
        m = re.search(r"uddg=([^&]+)", href)
        real_url = unquote(m.group(1)) if m else href
        if _EXCLUDED_WEBSITE_HOSTS.search(real_url):
            continue
        results.append({"url": real_url, "title": a.get_text(strip=True)})
        if len(results) >= n:
            break
    return results


def ddg_image_search(client: httpx.Client, query: str, n: int = IMAGE_CANDIDATES) -> list[dict]:
    """[{image_url, title}, ...] via DuckDuckGo's image-search endpoint."""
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


def build_website_verify_prompt(batch: list[tuple[str, str, list[str], list[dict]]]) -> str:
    lines = []
    for bid, name, products, candidates in batch:
        lines.append(f'BRAND id="{bid}" name={name!r} real_products={products!r}:')
        for i, c in enumerate(candidates):
            lines.append(f"  {i}: title={c['title']!r} url={c['url']!r}")
        lines.append("")
    return "\n".join(lines)


def build_image_verify_prompt(batch: list[tuple[str, str, list[str], list[dict]]]) -> str:
    lines = []
    for bid, name, products, candidates in batch:
        lines.append(f'BRAND id="{bid}" name={name!r} real_products={products!r}:')
        for i, c in enumerate(candidates):
            lines.append(f"  {i}: title={c['title']!r}")
        lines.append("")
    return "\n".join(lines)


def parse_verify_response(text: str) -> dict[str, int | None]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {r["id"]: r.get("candidate_index") for r in payload["results"]}


def brand_sample_products(conn, brand_id: str) -> list[str]:
    """Up to PRODUCT_SAMPLE_SIZE real raw product names for this brand,
    from silver_products (catalog_products, a second table this used to
    also sample from, was dropped 2026-09-15) — grounds the verify prompt
    in what the brand actually sells (see the Таргет/target.com incident
    this docstring's module-level comment covers)."""
    with conn.cursor() as cur:
        cur.execute(
            "select raw_string from silver_products where brand_id = %s limit %s",
            (brand_id, PRODUCT_SAMPLE_SIZE),
        )
        names = [r[0] for r in cur.fetchall()]
    return names


def brand_main_category(conn, brand_id: str) -> tuple[str, str] | None:
    """This brand's single most common MAIN (parent) category name across
    its silver_products rows — added to the website search query itself
    (not just the verify prompt) so a search for e.g. a meat-brand named
    "Agro" reads "Agro meat company" instead of a bare "Agro company",
    cutting down how often an unrelated same-named company dominates the
    results in the first place (per the user's own framing, 2026-09-07).
    Returns the ENGLISH name: since the 2026-09-26 taxonomy cleanup
    categories.name is Macedonian, and a query like "Essence Лична нега и
    козметика company" returned zero DuckDuckGo results for every brand —
    the website step silently found 0/N."""
    with conn.cursor() as cur:
        cur.execute(
            """
            select m.name, coalesce(m.name_en, m.name), count(*) as n from (
                select category_id from silver_products where brand_id = %s and category_id is not null
            ) x
            join categories c on c.id = x.category_id
            join categories m on m.id = c.parent_id
            group by 1, 2
            order by n desc
            limit 1
            """,
            (brand_id,),
        )
        row = cur.fetchone()
    return (row[0], row[1]) if row else None


_CYRILLIC = re.compile(r"[\u0400-\u04FF]")


def brand_search_names(conn, brand_id: str, name: str) -> tuple[str | None, str]:
    """(Cyrillic spelling or None, Latin spelling) for this brand — the user
    asked 2026-09-27 for a Cyrillic AND an English search per brand, since
    local brands are often only findable in one script (Златиборац,
    Витаминка) and international ones in the other. The Cyrillic form is the
    name itself if Cyrillic, else the most-used Cyrillic alias seen on
    products; the Latin form is the name if Latin, else its transliteration."""
    latin = name if not _CYRILLIC.search(name) else cyrillic_to_latin(name)
    if _CYRILLIC.search(name):
        return name, latin
    with conn.cursor() as cur:
        cur.execute(
            """select a.raw_text from brand_aliases a where a.brand_id = %s and a.raw_text ~ '[А-Яа-яЃЌЅЈЉЊЏѓќѕјљњџ]'
               order by (select count(*) from silver_products sp where sp.brand_id = a.brand_id and sp.brand_raw = a.raw_text) desc
               limit 1""",
            (brand_id,),
        )
        row = cur.fetchone()
    return (row[0] if row else None), latin


def build_audit_prompt(batch: list[tuple[str, str, list[str], str]]) -> str:
    lines = []
    for bid, name, products, url in batch:
        lines.append(f'BRAND id="{bid}" name={name!r} real_products={products!r} stored_url={url!r}')
    return "\n".join(lines)


def parse_audit_response(text: str) -> dict[str, bool]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {r["id"]: bool(r.get("correct")) for r in payload["results"]}


def brands_with_website(conn, like: str | None) -> list[tuple[str, str, str]]:
    sql = "select id, canonical_name, website_url from brands where website_url is not null"
    params: list[str] = []
    if like:
        sql += " and canonical_name = %s"
        params.append(like)
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return [(str(bid), name, url) for bid, name, url in cur.fetchall()]


def audit_existing(conn, provider: str, like: str | None, dry_run: bool) -> None:
    """Re-checks every brand that ALREADY has a website_url against its
    own real products — catches stale bad matches saved by the original
    naive-text-match version of this script (never cleaned up when the
    script itself was fixed, see the module docstring). Flags (prints)
    mismatches; nulls them out unless --dry-run.

    **Not perfectly reliable across repeat runs, found live 2026-09-08**:
    re-running this against the SAME unchanged data flagged 'Solea' and
    'Флипс' as wrong in one run after a separate run had left them
    alone — manually re-checked both against their own real products
    (100+ consistent cured-meat listings for Solea, all consistent
    peanut-snack listings for Флипс) and both were genuinely correct;
    restored by hand. Likely LLM nondeterminism on the cheap model this
    pipeline uses, not a sampling bug (the 5-product sample shown was
    identical and clearly on-brand both times). Treat a single "FLAGGED
    WRONG" as a strong hint to verify by hand (as this whole pipeline
    already does throughout its own history), not as ground truth to
    auto-trust — this is exactly why the function nulls out (reversible,
    re-populatable) rather than deleting anything."""
    caller = _PROVIDERS[provider]
    targets = brands_with_website(conn, like)
    print(f"\n=== auditing {len(targets)} brand(s) with an existing website_url ===", flush=True)

    flagged = 0
    for chunk in _chunks(targets, VERIFY_CHUNK_SIZE):
        batch = [(bid, name, brand_sample_products(conn, bid), url) for bid, name, url in chunk]
        if dry_run:
            for bid, name, products, url in batch:
                print(f"  {name!r} (products: {products}) -> {url}")
            continue
        try:
            results = parse_audit_response(caller(build_audit_prompt(batch), _AUDIT_WEBSITE_SYSTEM_PROMPT))
        except Exception as e:  # noqa: BLE001
            print(f"  audit FAILED for a chunk of {len(batch)}, skipping it: {e}")
            continue
        by_id = {bid: (name, url) for bid, name, _, url in batch}
        for bid, correct in results.items():
            if bid not in by_id or correct:
                continue
            name, url = by_id[bid]
            print(f"  FLAGGED WRONG: {name!r} -> {url}")
            with conn.cursor() as cur:
                cur.execute("update brands set website_url = null where id = %s", (bid,))
            flagged += 1
        conn.commit()

    if not dry_run:
        print(f"\n{flagged}/{len(targets)} flagged as wrong and nulled out", flush=True)


def brands_missing(
    conn, field: str, like: str | None, limit: int | None, by_product_count: bool = False,
    chains: list[str] | None = None,
) -> list[tuple[str, str]]:
    column = {"website": "website_url", "logo": "logo_url", "image": "image_url"}[field]
    if chains:
        # 2026-09-26: only brands on food/basket products at these chains
        # (non-food brands get no web work — comparison scope), most-used first
        sql = f"""
            select b.id, b.canonical_name from brands b
            join silver_products sp on sp.brand_id = b.id
            join chains ch on ch.id = sp.chain_id
            left join categories c on c.id = sp.category_id
            left join categories p on p.id = c.parent_id
            where b.{column} is null and ch.slug = any(%s)
              and coalesce(p.name, c.name, '') <> all(%s)
        """
        params: list = [chains, list(OUT_OF_SCOPE_MAIN_CATEGORIES)]
        if like:
            sql += " and b.canonical_name = %s"
            params.append(like)
        # brands created in the last 7 days first (new brands from ingest
        # shouldn't wait behind the old backlog — user request 2026-09-27),
        # then most-used first
        sql += (" group by b.id, b.canonical_name"
                " order by (max(b.created_at) > now() - interval '7 days') desc, count(*) desc")
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = [(str(bid), name) for bid, name in cur.fetchall()]
        flagged = load_flagged_invalid_ids()
        filtered = [(bid, name) for bid, name in rows if bid not in flagged]
        return filtered[:limit] if limit else filtered
    if by_product_count:
        # highest-impact-first — same "sort by product count" convention
        # the /admin/brands page already uses, so a bounded --limit run
        # fixes the brands touching the most real listings first instead
        # of an arbitrary alphabetical slice.
        sql = f"""
            select b.id, b.canonical_name from brands b
            where b.{column} is null
        """
        params: list[str] = []
        if like:
            sql += " and b.canonical_name = %s"
            params.append(like)
        sql += """
            order by (select count(*) from silver_products sp where sp.brand_id = b.id) desc
        """
        with conn.cursor() as cur:
            cur.execute(sql, params)
            rows = [(str(bid), name) for bid, name in cur.fetchall()]
        flagged = load_flagged_invalid_ids()
        filtered = [(bid, name) for bid, name in rows if bid not in flagged]
        return filtered[:limit] if limit else filtered

    sql = f"select id, canonical_name from brands where {column} is null"
    params: list[str] = []
    if like:
        sql += " and canonical_name = %s"
        params.append(like)
    sql += " order by canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = [(str(bid), name) for bid, name in cur.fetchall()]
    flagged = load_flagged_invalid_ids()
    filtered = [(bid, name) for bid, name in rows if bid not in flagged]
    return filtered[:limit] if limit else filtered


def run(
    field: str, provider: str, like: str | None, dry_run: bool, limit: int | None, by_product_count: bool = False,
    chains: list[str] | None = None,
) -> None:
    caller = _PROVIDERS[provider]
    fields = ["website", "logo", "image"] if field == "all" else [field]
    with db.connect() as conn:
        with httpx.Client(headers=BROWSER_HEADERS, follow_redirects=True) as client:
            for f in fields:
                targets = brands_missing(conn, f, like, limit, by_product_count, chains)
                print(f"\n=== {f}: {len(targets)} brand(s) missing ===", flush=True)
                column = {"website": "website_url", "logo": "logo_url", "image": "image_url"}[f]

                total_found = 0
                t0 = time.time()
                for ci, chunk in enumerate(_chunks(targets, VERIFY_CHUNK_SIZE)):
                    # --- search (no LLM, per brand) ---
                    searched: list[tuple[str, str, list[str], list[dict]]] = []
                    for bid, name in chunk:
                        if f == "website":
                            category = brand_main_category(conn, bid)
                            cat_mk, cat_en = category if category else ("", "")
                            cyr, lat = brand_search_names(conn, bid, name)
                            queries = [f"{lat} {cat_en} company".strip()]
                            if cyr:
                                queries.append(f"{cyr} {cat_mk}".strip())
                            candidates = []
                            for query in queries:
                                found = None
                                for attempt in range(DDG_BLOCK_RETRIES):
                                    try:
                                        found = ddg_web_search(client, query)
                                        break
                                    except DdgBlocked:
                                        print(f"  DuckDuckGo bot-check — waiting {DDG_BLOCK_WAIT_SEC // 60} min "
                                              f"(attempt {attempt + 1}/{DDG_BLOCK_RETRIES})", flush=True)
                                        time.sleep(DDG_BLOCK_WAIT_SEC)
                                if found is None:
                                    conn.commit()
                                    raise SystemExit("DuckDuckGo still blocking — stopped; re-run later to resume "
                                                     "(brands already found are saved)")
                                seen = {c["url"] for c in candidates}
                                candidates += [c for c in found if c["url"] not in seen]
                                time.sleep(REQUEST_DELAY_SEC)
                            candidates = candidates[:WEB_CANDIDATES + 4]
                        elif f == "logo":
                            candidates = ddg_image_search(client, f"{name} logo")
                        else:
                            candidates = ddg_image_search(client, f"{name} product")
                        time.sleep(REQUEST_DELAY_SEC)
                        if candidates:
                            products = brand_sample_products(conn, bid)
                            searched.append((bid, name, products, candidates))

                    if dry_run:
                        for bid, name, products, candidates in searched[:5]:
                            cat = brand_main_category(conn, bid) if f == "website" else None
                            print(f"  {name!r} (category={cat!r}, products: {products}): "
                                  f"{[c.get('title') for c in candidates]}")
                        continue

                    if not searched:
                        continue

                    # --- verify (one batched LLM call for this chunk) ---
                    prompt_builder = build_website_verify_prompt if f == "website" else build_image_verify_prompt
                    system_prompt = _VERIFY_WEBSITE_SYSTEM_PROMPT if f == "website" else _VERIFY_IMAGE_SYSTEM_PROMPT
                    try:
                        results = parse_verify_response(caller(prompt_builder(searched), system_prompt))
                    except Exception as e:  # noqa: BLE001
                        print(f"  verify FAILED for a chunk of {len(searched)}, skipping it: {e}")
                        continue

                    by_id = {bid: (name, candidates) for bid, name, products, candidates in searched}
                    for bid, idx in results.items():
                        if bid not in by_id or idx is None:
                            continue
                        _, candidates = by_id[bid]
                        if not (0 <= idx < len(candidates)):
                            continue
                        value = candidates[idx]["url"] if f == "website" else candidates[idx]["image_url"]
                        with conn.cursor() as cur:
                            cur.execute(f"update brands set {column} = %s where id = %s", (value, bid))
                        total_found += 1
                    conn.commit()

                    done = min((ci + 1) * VERIFY_CHUNK_SIZE, len(targets))
                    elapsed = time.time() - t0
                    rate = done / elapsed if elapsed else 0
                    eta_min = (len(targets) - done) / rate / 60 if rate else float("inf")
                    print(
                        f"  [{done}/{len(targets)}] found={total_found} "
                        f"({elapsed:.0f}s elapsed, ~{eta_min:.0f}min remaining)",
                        flush=True,
                    )

                if not dry_run:
                    print(f"  done — found {total_found}/{len(targets)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--field", choices=["website", "logo", "image", "all"], required=True)
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--like", help="only process this one brand (exact canonical_name)")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--limit", type=int, help="only process the first N brands missing this field")
    parser.add_argument(
        "--by-product-count",
        action="store_true",
        help="process brands missing this field highest-product-count-first instead of alphabetically — "
        "same 'highest impact first' ordering the /admin/brands page already uses",
    )
    parser.add_argument(
        "--audit-existing",
        action="store_true",
        help="re-check every brand that already has this field set (website only) against its own real "
        "products, instead of populating brands missing it — catches stale bad matches from the original "
        "naive-text-match version",
    )
    parser.add_argument("--chains", help="comma-separated chain slugs: only food/basket brands sold there, most-used first")
    args = parser.parse_args()
    if args.audit_existing:
        if args.field != "website":
            parser.error("--audit-existing is only implemented for --field website")
        with db.connect() as conn:
            audit_existing(conn, args.provider, args.like, args.dry_run)
    else:
        run(args.field, args.provider, args.like, args.dry_run, args.limit, args.by_product_count,
            args.chains.split(",") if args.chains else None)
