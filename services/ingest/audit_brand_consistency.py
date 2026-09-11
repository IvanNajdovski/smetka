#!/usr/bin/env python3
"""LLM-based verification pass over EXISTING product merges — checks
whether every raw string aliased to one product really is the same
real-world product (same brand/variant), not just similar wording.

Complements audit_price_outliers.py rather than duplicating it: that one
catches price-implausible merges (fast, free, no LLM needed — a real
merge shouldn't sell for 8x more at one chain). This one catches merges
that are price-PLAUSIBLE but still wrong — confirmed live 2026-08-31 as a
real case: "ПАРМЕЗАН МЕГЛЕ 40гр" (Megle-brand Parmesan) and "ПАРМЕЗАН
ФОРГРАНА 40гр" (Forgrana-brand Parmesan) merged into one product, prices
41-70 MKD across the group — a believable ~1.7x cross-chain markup
spread, under audit_price_outliers.py's 1.8x MEDIAN_RATIO_THRESHOLD, so
that script doesn't flag it. A cheap text-similarity check doesn't
reliably catch this either — "ПАРМЕЗАН МЕГЛЕ 40гр" and "ПАРМЕЗАН ФОРГРАНА
40гр" share most tokens (ПАРМЕЗАН, 40, ГР) and differ only in the brand
word, the exact same token-overlap problem llm_match.py's own module
docstring documents rapidfuzz failing on for products generally. Needs
real semantic judgment — an LLM call — same as the original matching.

Unlike llm_match.py's reresolve() (re-clusters low-confidence UNALIASED
strings), this re-examines already-merged, often HIGH-confidence products.
The two are complementary passes over different data, not redundant.

Reuses llm_match.py's provider plumbing (_PROVIDERS, _post_with_retry,
call_gemini/call_openrouter/call_llm) — see that file for the reasoning
behind each provider's behavior/quirks.

Run:
    uv run audit_brand_consistency.py --provider openrouter --dry-run   # preview prompts, no API calls
    uv run audit_brand_consistency.py --provider openrouter             # real run, flags splits
"""

import argparse
import json

import db
from llm_match import _PROVIDERS, _estimate_max_tokens

MIN_DISTINCT_RAW_STRINGS = 2
PRODUCTS_PER_REQUEST = 20
# below reresolve's default 0.9 threshold, same tier as audit_price_
# outliers.py's FLAGGED_CONFIDENCE — distinguishable from that script's
# flags only by which script's log/commit message did it, not by value
FLAGGED_CONFIDENCE = 0.6

_SYSTEM_PROMPT = """\
You review existing product groupings from a Macedonian retail price-\
matching pipeline. Each PRODUCT below lists every raw price-list string \
currently merged into it, from potentially different supermarket chains.

Your job: decide whether every string in a PRODUCT really is the exact \
same real-world product — same brand, same specific item, same variant — \
not just similar wording. A wrong merge usually shows up as a BRAND or \
VARIANT word that differs between a subset of the strings (e.g. one \
Parmesan brand vs. a different Parmesan brand, both describing "parmesan \
40g" in the same generic way) — the kind of thing that looks like \
reworded duplicates on a shallow read but is a different physical product.

Do NOT flag: word order differences, spelling/abbreviation differences, \
which chain wrote it, or missing/extra descriptive words that don't imply \
a different brand or variant.

Respond with ONLY a JSON object, no prose, matching this shape:
{"results": [
  {"product_id": "...", "consistent": true},
  {"product_id": "...", "consistent": false, \
"outlier_raw_strings": ["<raw string exactly as given>", ...]}
]}
Include every PRODUCT id exactly once. For a consistent product, omit \
"outlier_raw_strings" entirely (or leave it empty) — only list the \
raw strings that DON'T belong for an inconsistent one; the rest of that \
product's strings are assumed correct.
"""


def multi_alias_products(conn, like: str | None = None) -> list[tuple[str, str, list[tuple[str, str]]]]:
    """[(product_id, canonical_name, [(chain_id, raw_string), ...]), ...]
    for every product with >= MIN_DISTINCT_RAW_STRINGS distinct raw
    strings — a single-alias product has nothing to cross-check."""
    sql = """
        select p.id, p.canonical_name, pa.chain_id, pa.raw_string
        from products p
        join product_aliases pa on pa.product_id = p.id
    """
    params: tuple = ()
    if like:
        sql += " where p.canonical_name ilike %s"
        params = (f"%{like}%",)
    rows = conn.execute(sql, params).fetchall()

    by_product: dict[str, tuple[str, list[tuple[str, str]]]] = {}
    for product_id, name, chain_id, raw_string in rows:
        entry = by_product.setdefault(product_id, (name, []))
        entry[1].append((chain_id, raw_string))

    return [
        (pid, name, members)
        for pid, (name, members) in by_product.items()
        if len({raw for _, raw in members}) >= MIN_DISTINCT_RAW_STRINGS
    ]


def build_audit_prompt(products: list[tuple[str, str, list[tuple[str, str]]]]) -> str:
    lines = []
    for product_id, name, members in products:
        lines.append(f'PRODUCT id="{product_id}" name={name!r}:')
        for _, raw_string in members:
            lines.append(f"- {raw_string}")
        lines.append("")
    return "\n".join(lines)


def parse_audit_response(text: str) -> list[dict]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as e:
        start, end = max(0, e.pos - 100), min(len(text), e.pos + 100)
        raise ValueError(f"{e} | context: ...{text[start:end]!r}...") from e
    return payload["results"]


def flag_outliers(conn, product_id: str, canonical_name: str, outlier_raw_strings: list[str]) -> int:
    n = 0
    for raw_string in outlier_raw_strings:
        result = conn.execute(
            """
            update product_aliases set confidence = %s
            where product_id = %s and raw_string = %s and confidence > %s
            """,
            (FLAGGED_CONFIDENCE, product_id, raw_string, FLAGGED_CONFIDENCE),
        )
        if result.rowcount:
            print(f"  flagged {raw_string!r} out of {canonical_name!r}")
        n += result.rowcount
    return n


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def run(provider: str, like: str | None = None, dry_run: bool = False) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        products = multi_alias_products(conn, like)
        print(f"{len(products)} product(s) with 2+ distinct raw strings to check")

        groups = list(_chunks(products, PRODUCTS_PER_REQUEST))
        print(f"grouped into {len(groups)} requests")

        total_flagged = total_inconsistent = consecutive_failures = 0
        for i, group in enumerate(groups):
            prompt = build_audit_prompt(group)

            if dry_run:
                print(f"\n--- request {i + 1}/{len(groups)} ({len(group)} products) ---")
                print(prompt)
                continue

            print(f"request {i + 1}/{len(groups)} ({len(group)} products) -> {provider}...")
            try:
                results = parse_audit_response(caller(prompt, _SYSTEM_PROMPT))
            except Exception as e:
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

            # str(pid): psycopg returns uuid columns as real uuid.UUID
            # objects, not strings — a real bug confirmed live 2026-08-31
            # in categorize.py's consolidate_main_categories() (identical
            # pattern) that almost certainly explains this file's own
            # first full run reporting "0 product(s) found inconsistent"
            # across the board: `product_id not in by_id` compared a
            # JSON string against a set of UUID objects and silently
            # matched nothing, every time, rather than raising — not
            # genuine model agreement. See that file's fix comment for
            # why SQL parameter binding elsewhere doesn't have this
            # problem (psycopg coerces there; this is a pure-Python dict
            # lookup, which doesn't).
            by_id = {str(pid): (name, members) for pid, name, members in group}
            for r in results:
                if r.get("consistent", True):
                    continue
                product_id = r.get("product_id")
                if product_id not in by_id:
                    continue
                name, _ = by_id[product_id]
                outliers = r.get("outlier_raw_strings", [])
                if not outliers:
                    continue
                total_inconsistent += 1
                total_flagged += flag_outliers(conn, product_id, name, outliers)

            # commit per request, not once at the end — see root CLAUDE.md's
            # "Database snapshots — write, confirm, back up" section
            conn.commit()

        if not dry_run:
            print(
                f"{total_inconsistent} product(s) found inconsistent, "
                f"{total_flagged} alias(es) flagged (confidence -> {FLAGGED_CONFIDENCE}, "
                f"will be re-examined by the next `llm_match.py reresolve` run)"
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--like", help="only check products whose canonical_name contains this substring")
    parser.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    parser.add_argument("--dry-run", action="store_true", help="print prompts, no API calls or writes")
    args = parser.parse_args()
    run(args.provider, args.like, args.dry_run)
