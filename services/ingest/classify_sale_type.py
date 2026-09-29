#!/usr/bin/env python3
"""
Classifies silver_products rows in the fresh/commodity-heavy categories
(Meat, Fish, Bread & Bakery, Fruit & Veg) along two axes categoryId alone
can't carry — see packages/shared-types/src/product.ts's BrandMatchStatusEnum/
SaleTypeEnum for the full reasoning. Real example this was built from, live
in Vero's own data: "ГРАДИ ФАРМА ПИЛЕШКИ РЕФУС" (a raw chicken breast cut
sold by weight) and "ПИЛЕ ГРИЛ" (cooked grill chicken) sit in the SAME
subcategory ("Пилешко месо") — the category tree correctly says "this is
chicken", but a user asking "show me raw meat sold by weight" needs a
second, orthogonal answer the category alone can't give.

1. sale_type: raw_bulk (sold loose by weight/scale, no fixed package) /
   prepared (cooked, ready-to-eat, or heavily processed into a dish) /
   packaged (fixed size, whether branded or not).
2. brand_status: only ever written FORWARD from 'undetermined' to
   'unbranded' — when the LLM is confident no producer/brand name is
   present in the raw text at all. Never writes 'matched' itself (that only
   ever comes from a real brandId resolution, done elsewhere — see
   dedupe_brands.py / the admin brand-merge endpoint) and never invents a
   brand entity. When the LLM DOES spot a brand-looking token that isn't
   resolved yet, brand_status is left 'undetermined' and the extracted text
   is written to brand_raw (only if not already set) so a later
   brand-resolution pass has something to work from — same "flag it, don't
   guess it" discipline that found the real "Екстра Меин" -> existing
   "Меин" brand (extramein.com.mk) resolution gap live 2026-09-15, and that
   deliberately does NOT try to resolve "Копан Голд" (recurring but
   unconfirmed — could be a brand or just a quality-grade label) or
   "Бразил" (country of origin, not a brand) on its own.

Scope: silver_products rows in Месо / Риба и морска храна / Леб и
пекарски производи / Овошје и зеленчук with sale_type still
'undetermined' — ~3,300 rows across all chains as of 2026-09-15. Chosen
over the whole catalog as a first, cheap, checkable pass before deciding
whether to widen it.

Idempotent: only ever selects rows still at sale_type = 'undetermined', so
a re-run only processes what an earlier run left unprocessed (a
skipped/failed batch, or new data since) — same shape
categorize.py's classify_products()/llm_match.py's backfill_brand() use.

Run:
    uv run classify_sale_type.py --provider gemini --dry-run    # preview, no writes
    uv run classify_sale_type.py --provider gemini --limit 50   # small real run first
    uv run classify_sale_type.py --provider gemini              # full scoped run
"""

import argparse
import json

import db
from llm_match import _PROVIDERS

CHUNK = 100
SCOPE_MAIN_CATEGORIES = [
    "Месо",
    "Риба и морска храна",
    "Леб и пекарски производи",
    "Овошје и зеленчук",
]
_VALID_SALE_TYPES = {"raw_bulk", "prepared", "packaged"}

_SYSTEM_PROMPT = """\
You classify Macedonian grocery listings (raw text from a retail chain's \
own price list) along two independent axes.

AXIS 1 - sale_type: how the item is sold / what state it's in.
- "raw_bulk": a raw, uncooked item typically sold loose by weight/scale (a \
butcher cut, loose fruit/veg, fish on ice) - no fixed package size, even if \
the listing happens to show a weight like "1КГ" for a scale item.
- "prepared": cooked, ready-to-eat, or heavily processed into a dish (grill \
chicken, cooked salads, sandwiches, nuggets, breaded/sauced items).
- "packaged": a fixed-size retail package (e.g. "200ГР", "0.5Л", a vacuum \
pack, a multipack notation like "10/1") - whether branded or not.
If you genuinely cannot tell from the text alone, use null - do not guess.

AXIS 2 - has_brand: does the raw text name a SPECIFIC producer/brand (a \
proper name, e.g. "Перутнина", "Екстра Меин"), as opposed to a generic \
descriptive word (e.g. "Фарма" meaning "farm", a quality grade like \
"Голд"/"Gold", or a country of origin like "Бразил"/"Brazil")?
- true: a specific brand/producer name IS present - also return it in \
"brand_text" exactly as it appears in the listing.
- false: you are CONFIDENT no brand/producer name is present at all - just \
a generic description of the cut/item.
If you are not sure either way, use null for has_brand - do not guess.

Respond with ONLY a JSON object, no prose, matching this shape:
{"results": [{"id": "<row id>", \
"sale_type": "raw_bulk"|"prepared"|"packaged"|null, \
"has_brand": true|false|null, "brand_text": "<exact text>" or null}]}
Every input row id must appear exactly once in "results".
"""


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def _strip_fence(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    return text


def targets(conn, like: str | None = None, limit: int | None = None) -> list[tuple[str, str]]:
    """[(id, raw_string), ...] - silver_products rows in the scoped
    categories still needing sale_type classification."""
    sql = """
        select sp.id::text, sp.raw_string
        from silver_products sp
        join categories c on c.id = sp.category_id
        join categories m on m.id = c.parent_id
        where m.name = any(%s) and sp.sale_type = 'undetermined'
    """
    params: list = [SCOPE_MAIN_CATEGORIES]
    if like:
        sql += " and sp.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by sp.raw_string"
    if limit:
        sql += " limit %s"
        params.append(limit)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def build_prompt(batch: list[tuple[str, str]]) -> str:
    lines = ["LISTINGS:"]
    for rid, raw in batch:
        lines.append(f'id="{rid}" text={raw!r}')
    return "\n".join(lines)


def parse_response(text: str) -> list[dict]:
    text = _strip_fence(text)
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | context: ...{text[start:end]!r}...") from e
    return payload["results"]


def run(provider: str, like: str | None = None, limit: int | None = None, dry_run: bool = False) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        rows = targets(conn, like, limit)
        print(f"{len(rows)} row(s) to classify")
        if not rows:
            return

        batches = list(_chunks(rows, CHUNK))
        print(f"grouped into {len(batches)} request(s)")

        sale_type_written = unbranded_written = brand_text_written = consecutive_failures = 0
        for i, batch in enumerate(batches):
            prompt = build_prompt(batch)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(batches)} ({len(batch)} rows) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(batches)} ({len(batch)} rows) -> {provider}...", flush=True)
            try:
                results = parse_response(caller(prompt, _SYSTEM_PROMPT))
                # psycopg gives back real strings for our id::text cast, and the
                # LLM's JSON response also gives ids as strings, so no uuid
                # str()-coercion gotcha here (unlike categorize.py's classify_products,
                # which selects a raw uuid column) — still guard against a
                # hallucinated id not in this batch.
                ids_in_batch = {rid for rid, _ in batch}
                for entry in results:
                    rid = entry.get("id")
                    if rid not in ids_in_batch:
                        continue  # hallucinated id not in this batch — skip, don't guess

                    sale_type = entry.get("sale_type")
                    if sale_type is not None and sale_type not in _VALID_SALE_TYPES:
                        sale_type = None  # never trust an LLM-provided value blindly
                    if sale_type is not None:
                        conn.execute(
                            "update silver_products set sale_type = %s where id = %s",
                            (sale_type, rid),
                        )
                        sale_type_written += 1

                    has_brand = entry.get("has_brand")
                    if has_brand is False:
                        result = conn.execute(
                            """
                            update silver_products set brand_status = 'unbranded'
                            where id = %s and brand_status = 'undetermined' and brand_id is null
                            """,
                            (rid,),
                        )
                        unbranded_written += result.rowcount
                    elif has_brand is True:
                        brand_text = entry.get("brand_text")
                        if brand_text:
                            result = conn.execute(
                                """
                                update silver_products set brand_raw = %s
                                where id = %s and brand_raw is null and brand_id is null
                                """,
                                (brand_text, rid),
                            )
                            brand_text_written += result.rowcount
            except Exception as e:
                print(f"  FAILED, skipping this request: {e}")
                conn.rollback()
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(
                        f"5 consecutive failures — aborting rest of the run "
                        f"({len(batches) - i - 1} requests left unprocessed, safe to resume later)"
                    )
                    break
                continue
            consecutive_failures = 0
            conn.commit()

        if not dry_run:
            print(
                f"done — {sale_type_written} sale_type written, {unbranded_written} confirmed unbranded, "
                f"{brand_text_written} brand_raw filled in for later resolution"
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="gemini")
    parser.add_argument("--like", help="only rows whose raw_string matches this (ILIKE)")
    parser.add_argument("--limit", type=int, help="only classify this many rows")
    parser.add_argument("--dry-run", action="store_true", help="print the prompts, no API call or writes")
    args = parser.parse_args()
    run(args.provider, args.like, args.limit, args.dry_run)
