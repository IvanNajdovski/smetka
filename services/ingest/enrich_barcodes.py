#!/usr/bin/env python3
"""Matches MK products against RS's barcode-rich data, to backfill
products.barcode for products MK and RS markets share (major international/
regional brands — Nescafé, Coca-Cola, etc.).

The deferred idea this implements was originally flagged in
services/ingest/CLAUDE.md's RS ingest section, then confirmed as a real,
worth-building premise live 2026-09-01 (not just assumed): 867 MK products
already reference one of 12 spot-checked global brands, 38,062 RS raw rows
reference the same brands; a barcode was confirmed live to be genuinely
stable across different RS traders for the same real product (multiple
traders, same barcode, differently-worded raw names) — see that day's
CLAUDE.md notes for the full verification. A country-specific brand
(Skopsko, an MK-only beer) was confirmed to have ZERO matches in RS data,
the expected negative control.

Reuses llm_match.py's provider plumbing (_PROVIDERS, _post_with_retry,
call_gemini/call_openrouter/call_llm) rather than duplicating it — same
pattern as audit_brand_consistency.py/categorize.py.

Blocking is by BRAND ONLY (case-insensitive exact match), not brand+size —
deliberately looser than cross_chain_merge()'s category+size blocking.
Reasoning: MK's structured size (sizeValue/sizeUnit/unitType) and RS's
free-text `unit` field aren't on a common schema (RS's "unit" is often a
per-unit-price basis label like "kom"/"kg", not a directly comparable
package size), so there's no reliable numeric blocking key across the two
sources the way there is within MK's own data. The LLM does correspondingly
more work per candidate group here than cross_chain_merge()'s narrower
blocking requires — same real risk that pipeline's own "different variety
still shares most tokens" lesson already covers, so the prompt is
deliberately explicit about not conflating same-brand-different-product
(e.g. "Nescafé Gold 75g" vs "Nescafé Dolce Gusto Cortado 16x6.3g" are NOT
the same product despite sharing a brand).

products.barcode has a real UNIQUE constraint — a match is skipped (not
overwritten) if that barcode is already claimed by a different product,
rather than erroring out and losing the rest of a batch's progress.

NOT yet run at scale — dry-run/--like verification only, per this whole
pipeline's own "verify before building" discipline. Run a small --like
slice first before trusting a full pass.

Run:
    uv run enrich_barcodes.py --provider gemini --like Nescafe --dry-run
    uv run enrich_barcodes.py --provider gemini --fallback-provider openrouter
"""

import argparse
import json

import db
from llm_match import _PROVIDERS

MK_CHUNK = 40
RS_CANDIDATES_PER_MK_CHUNK = 60

_SYSTEM_PROMPT = """\
You match Macedonian (MK) retail products against Serbian (RS) retail \
products that share the same BRAND, to find pairs that are genuinely the \
SAME real-world product (same brand, same line, same flavor/variant, same \
size) — just sold in a different country's market. MK products are listed \
in Macedonian Cyrillic (with an English rendering for reference); RS \
candidates are in Serbian Latin/Cyrillic.

Rules:
- Only match when you are confident it's the SAME specific product — same \
size/pack included. A different pack size, different flavor, or a \
different product line under the same brand is NOT a match (e.g. "Nescafé \
Gold 75g" and "Nescafé Dolce Gusto Cortado 16x6.3g" share a brand but are \
different products — do not match those).
- A brand-name match alone is never enough — brands sell many different \
products, most RS candidates for a given brand will NOT correspond to any \
given MK product.
- If genuinely unsure, don't match — a missed match costs nothing, a wrong \
match corrupts real price data.

Respond with ONLY a JSON object, no prose, matching this shape:
{"matches": [{"mk_id": "...", "rs_barcode": "..."}]}
Only include a pair you're confident is a real match — omit any MK product \
with no confident RS match entirely, don't list it at all.
"""


def mk_candidates(conn, like: str | None = None) -> list[tuple[str, str, str, str]]:
    """(id, brand, canonical_name, canonical_name_en) for MK products with
    a real brand, an English name, and no barcode yet."""
    sql = """
        select id, brand, canonical_name, canonical_name_en
        from products
        where brand is not null and canonical_name_en is not null and barcode is null
    """
    params: list = []
    if like:
        sql += " and (canonical_name ilike %s or canonical_name_en ilike %s or brand ilike %s)"
        params.extend([f"%{like}%", f"%{like}%", f"%{like}%"])
    sql += " order by brand, canonical_name"
    return [(str(r[0]), r[1], r[2], r[3]) for r in conn.execute(sql, params).fetchall()]


def rs_candidates_for_brand(conn, brand: str, limit: int) -> list[tuple[str, str]]:
    """(barcode, product_name) — distinct barcodes only (a barcode repeats
    across traders/weeks in the raw table), capped at `limit` per brand so
    one hugely-common brand doesn't blow out a single request."""
    rows = conn.execute(
        """
        select distinct on (barcode) barcode, product_name
        from rs_price_observations
        where barcode is not null and brand ilike %s
        order by barcode
        limit %s
        """,
        (brand, limit),
    ).fetchall()
    return [(r[0], r[1]) for r in rows]


def build_prompt(mk_group: list[tuple[str, str, str, str]], rs_by_brand: dict[str, list[tuple[str, str]]]) -> str:
    lines = ["MK PRODUCTS:"]
    for mk_id, brand, name, name_en in mk_group:
        lines.append(f'  id="{mk_id}" brand={brand!r} name={name!r} name_en={name_en!r}')
    lines.append("\nRS CANDIDATES (by brand):")
    seen_brands = {brand for _, brand, _, _ in mk_group}
    for brand in seen_brands:
        candidates = rs_by_brand.get(brand.lower(), [])
        if not candidates:
            continue
        lines.append(f'  brand={brand!r}:')
        for barcode, product_name in candidates:
            lines.append(f'    barcode="{barcode}" name={product_name!r}')
    return "\n".join(lines)


def parse_response(text: str) -> list[tuple[str, str]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        if e.msg.startswith("Extra data"):
            try:
                payload = json.loads(text[: e.pos])
            except json.JSONDecodeError:
                raise ValueError(f"{e} | len(text)={len(text)}") from e
        else:
            start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
            raise ValueError(
                f"{e} | len(text)={len(text)} | context: ...{text[start:end]!r}..."
            ) from e
    return [(m["mk_id"], m["rs_barcode"]) for m in payload["matches"]]


def write_barcode(conn, product_id: str, barcode: str) -> bool:
    """Returns False (no-op) rather than raising if the barcode is already
    claimed by a different product — products.barcode has a real UNIQUE
    constraint, and a collision here means either two products that should
    themselves be merged, or a wrong match; either way, not this script's
    job to resolve, so it just skips rather than losing the rest of a
    batch's progress."""
    already_claimed = conn.execute(
        "select 1 from products where barcode = %s and id != %s", (barcode, product_id)
    ).fetchone()
    if already_claimed:
        return False
    conn.execute("update products set barcode = %s where id = %s", (barcode, product_id))
    return True


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def run(
    provider: str,
    like: str | None = None,
    dry_run: bool = False,
    fallback_provider: str | None = None,
) -> None:
    caller = _PROVIDERS[provider]
    fallback_caller = _PROVIDERS[fallback_provider] if fallback_provider else None
    with db.connect() as conn:
        mk_rows = mk_candidates(conn, like)
        print(f"{len(mk_rows)} MK product(s) with brand+name, no barcode yet")
        if not mk_rows:
            return

        groups = list(_chunks(mk_rows, MK_CHUNK))
        print(f"grouped into {len(groups)} requests")

        total_matched = consecutive_failures = 0
        for i, mk_group in enumerate(groups):
            brands = {brand for _, brand, _, _ in mk_group}
            rs_by_brand = {
                brand.lower(): rs_candidates_for_brand(conn, brand, RS_CANDIDATES_PER_MK_CHUNK)
                for brand in brands
            }
            prompt = build_prompt(mk_group, rs_by_brand)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(mk_group)} MK products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(mk_group)} MK products) -> {provider}...")
            try:
                matches = parse_response(caller(prompt, _SYSTEM_PROMPT))
            except Exception as e:
                if fallback_caller is not None:
                    print(f"  {provider} failed ({e}), falling back to {fallback_provider}...")
                    try:
                        matches = parse_response(fallback_caller(prompt, _SYSTEM_PROMPT))
                    except Exception as e2:
                        print(f"  FAILED, skipping this request: {e2}")
                        consecutive_failures += 1
                        if consecutive_failures >= 5:
                            print(
                                f"5 consecutive failures — aborting rest of the run "
                                f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                            )
                            break
                        continue
                else:
                    print(f"  FAILED, skipping this request: {e}")
                    consecutive_failures += 1
                    if consecutive_failures >= 5:
                        print(
                            f"5 consecutive failures — aborting rest of the run "
                            f"({len(groups) - i - 1} requests left unprocessed, safe to resume later)"
                        )
                        break
                    continue
            consecutive_failures = 0

            valid_ids = {mk_id for mk_id, _, _, _ in mk_group}
            for mk_id, barcode in matches:
                if mk_id not in valid_ids or not barcode:
                    continue
                if write_barcode(conn, mk_id, barcode):
                    total_matched += 1
                    print(f"  matched {mk_id} -> {barcode}")
            conn.commit()

        if not dry_run:
            print(f"{total_matched} product(s) given a barcode")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only check MK products whose name/brand contains this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument(
        "--fallback-provider",
        choices=sorted(_PROVIDERS),
        help="if --provider fails a request, retry with this provider instead of skipping it",
    )
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run, args.fallback_provider)
