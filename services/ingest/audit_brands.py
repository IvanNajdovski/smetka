#!/usr/bin/env python3
"""
Brand-quality audit, three independent detector passes over `brands` —
built at the user's request 2026-09-05, direct follow-up to manually
finding the Fino/Pedigree brand mismerge earlier this session. DETECTOR
ONLY, same philosophy as find_exact_duplicates.py/find_fuzzy_duplicates.py/
audit_brand_consistency.py — prints/flags for human review, never merges
or reassigns anything itself.

Three subcommands, run independently:

    uv run audit_brands.py duplicates
        No LLM — cheap, instant. Fuzzy-matches every brand's
        canonical_name against every other (rapidfuzz.process.cdist,
        vectorized — fast enough for ~4k brands with no blocking needed)
        and prints pairs above a high threshold as merge candidates.

    uv run audit_brands.py validity --provider openrouter
        LLM pass: is this canonical_name a real, specific brand/
        manufacturer name at all, or extraction noise (a truncated
        fragment, a generic word, a size/SKU code that isn't a brand)?
        Flags candidates for review, doesn't delete anything.

    uv run audit_brands.py consistency --provider openrouter
        LLM pass, the direct generalization of the manual Fino/Pedigree
        find: for every brand with 2+ distinct raw listings in
        silver_products (the structured-catalog table that carries
        brand_id — catalog_products, a second such table, was dropped
        2026-09-15, see root CLAUDE.md's medallion-architecture note),
        checks whether every listing really is that brand. Flags (prints,
        doesn't move) any brand + the specific raw string(s) that look
        like they belong elsewhere.

Reuses llm_match.py's provider plumbing (_PROVIDERS, call_gemini/
call_openrouter/call_llm) rather than duplicating it.
"""

import argparse
import json
from pathlib import Path

import db
from llm_match import _PROVIDERS

DUPLICATE_THRESHOLD = 88  # rapidfuzz token_sort_ratio, 0-100
VALIDITY_CHUNK = 150
CONSISTENCY_CHUNK = 20  # brands per request — same as audit_brand_consistency.py's PRODUCTS_PER_REQUEST


# ---------------------------------------------------------------- duplicates

def all_brands(conn) -> list[tuple[str, str]]:
    with conn.cursor() as cur:
        cur.execute("select id, canonical_name from brands order by canonical_name")
        return [(str(bid), name) for bid, name in cur.fetchall()]


_DUPLICATE_VERIFY_SYSTEM_PROMPT = """\
You review pairs of brand names from a retail product catalog, flagged \
by TEXT SIMILARITY alone as possible duplicates (case/script/spelling \
variants of the same real brand). Text similarity alone is unreliable — \
some pairs are genuinely the SAME brand spelled differently, others are \
COMPLETELY DIFFERENT real brands that just happen to look similar (e.g. \
"Monin", a French syrup brand, vs "Monini", an Italian olive oil brand \
— similar text, unrelated companies).

For each pair, decide using your real knowledge of brands/products: is \
this genuinely the same real brand/manufacturer (just spelled/cased/\
transliterated differently), or are these two different real (or \
plausibly different) brands? When genuinely unsure, prefer "different" \
— a missed merge is cheap to catch later, a wrong merge corrupts data.

Respond ONLY with JSON:
{"results": [{"pair_index": 0, "same_brand": true or false, "reason": "short reason"}, ...]}
Include every pair_index exactly once (0-based, matching input order).
"""


def build_duplicate_verify_prompt(pairs: list[tuple[str, str]]) -> str:
    lines = []
    for i, (a, b) in enumerate(pairs):
        lines.append(f"{i}: {a!r} vs {b!r}")
    return "\n".join(lines)


def parse_duplicate_verify_response(text: str) -> dict[int, tuple[bool, str]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return {r["pair_index"]: (r["same_brand"], r.get("reason", "")) for r in payload["results"]}


def verify_duplicates(provider: str, pairs: list[tuple[str, str]]) -> None:
    caller = _PROVIDERS[provider]
    # strip the "(uuid)" suffix each pair string carries for this LLM call
    # — the id doesn't help the model judge brand identity, just noise
    clean_pairs = [(a.rsplit(" (", 1)[0], b.rsplit(" (", 1)[0]) for a, b in pairs]
    prompt = build_duplicate_verify_prompt(clean_pairs)
    print(f"\nVerifying {len(pairs)} candidate pair(s) via {provider}...")
    try:
        results = parse_duplicate_verify_response(caller(prompt, _DUPLICATE_VERIFY_SYSTEM_PROMPT))
    except Exception as e:  # noqa: BLE001
        print(f"  verification FAILED, showing unverified fuzzy list only: {e}")
        return

    same = [(pairs[i], reason) for i, (is_same, reason) in results.items() if is_same]
    different = [(pairs[i], reason) for i, (is_same, reason) in results.items() if not is_same]

    print(f"\n=== LIKELY REAL DUPLICATES ({len(same)}) — worth merging ===\n")
    for (a, b), reason in same:
        print(f"  {a}  <->  {b}\n    {reason}")

    print(f"\n=== FLAGGED BY TEXT SIMILARITY BUT LIKELY DIFFERENT BRANDS ({len(different)}) ===\n")
    for (a, b), reason in different:
        print(f"  {a}  <->  {b}\n    {reason}")


def find_duplicates(conn) -> list[tuple[str, str]]:
    from rapidfuzz import fuzz, process
    import numpy as np

    brands = all_brands(conn)
    names = [name for _, name in brands]
    print(f"{len(brands)} brands — computing all-pairs similarity...")

    scores = process.cdist(names, names, scorer=fuzz.token_sort_ratio, dtype=np.uint8)

    seen: set[tuple[str, str]] = set()
    candidates: list[tuple[float, str, str]] = []
    for i in range(len(brands)):
        for j in range(i + 1, len(brands)):
            score = scores[i][j]
            if score < DUPLICATE_THRESHOLD:
                continue
            bid_a, name_a = brands[i]
            bid_b, name_b = brands[j]
            key = tuple(sorted((name_a.lower(), name_b.lower())))
            if key in seen:
                continue
            seen.add(key)
            candidates.append((score, f"{name_a} ({bid_a})", f"{name_b} ({bid_b})"))

    # scores comes back as a fixed-width uint8 array (rapidfuzz.process.cdist's
    # dtype=np.uint8) — negating an unsigned value for a descending sort
    # wraps around rather than going negative. Harmless here (0-100 stays
    # a monotonic, order-preserving wraparound so the sort came out
    # correct anyway) but noisy (a RuntimeWarning on every run) and
    # fragile to rely on — cast to plain int first.
    candidates.sort(key=lambda c: -int(c[0]))
    print(f"\n{len(candidates)} candidate pair(s) at score >= {DUPLICATE_THRESHOLD}:\n")
    for score, a, b in candidates:
        print(f"  {score:5.1f}  {a}  <->  {b}")
    return [(a, b) for _, a, b in candidates]


# ---------------------------------------------------------------- validity

_VALIDITY_SYSTEM_PROMPT = """\
You review entries in a product brand catalog for a Macedonian retail \
price-comparison app. Each entry SHOULD be a real, specific brand or \
manufacturer name (e.g. "Coca-Cola", "Витаминка", "Nivea") extracted \
from real product listings.

Flag an entry as NOT a real brand if it is instead: a generic/descriptive \
word (e.g. "домашно"/homemade, "друго"/other), a fragment of a longer \
name cut off during extraction, a size/SKU/unit code, a category word, or \
otherwise not something you'd recognize as an actual brand/manufacturer \
identity — even an obscure real regional brand should NOT be flagged \
just because you don't recognize it; only flag when the text itself \
looks like it was never meant to be a brand name at all.

Respond ONLY with JSON:
{"results": [{"id": "...", "valid": true} or \
{"id": "...", "valid": false, "reason": "short reason"}]}
Include every input id exactly once.
"""


# validity results persist as they arrive (2026-09-26): flagged ids go straight
# into the file populate_brand_web_presence.py already skips, every checked id
# into a progress file so a throttled run resumes instead of starting over,
# and flags with reasons into a JSONL for review. Delete the progress file to
# re-check everything.
FLAGGED_INVALID_IDS_PATH = Path(__file__).parent / "data" / "flagged_invalid_brand_ids.txt"
VALIDITY_PROGRESS = Path(__file__).resolve().parents[2] / "data" / "logs" / "brand_validity_progress.txt"
VALIDITY_FLAGS_LOG = Path(__file__).resolve().parents[2] / "data" / "logs" / "brand_validity_flags.jsonl"


def brands_for_validity(conn, like: str | None = None, chains: list[str] | None = None) -> list[tuple[str, str]]:
    sql = "select b.id, b.canonical_name from brands b where true"
    params: list = []
    if like:
        sql += " and b.canonical_name ilike %s"
        params.append(f"%{like}%")
    if chains:
        sql += """ and exists (select 1 from silver_products sp join chains ch on ch.id = sp.chain_id
                               where sp.brand_id = b.id and ch.slug = any(%s))"""
        params.append(chains)
    # most-used brands first, so a partial run covers what matters most
    sql += " order by (select count(*) from silver_products sp where sp.brand_id = b.id) desc, b.canonical_name"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = [(str(bid), name) for bid, name in cur.fetchall()]
    done = set(VALIDITY_PROGRESS.read_text().split()) if VALIDITY_PROGRESS.exists() else set()
    return [r for r in rows if r[0] not in done]


def build_validity_prompt(batch: list[tuple[str, str]]) -> str:
    return "\n".join(f'- id="{bid}" name={name!r}' for bid, name in batch)


def parse_validity_response(text: str) -> list[tuple[str, bool, str | None]]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return [(r["id"], r.get("valid", True), r.get("reason")) for r in payload["results"]]


def _chunks(items: list, n: int):
    for i in range(0, len(items), n):
        yield items[i : i + n]


def run_validity(provider: str, like: str | None, dry_run: bool, chains: list[str] | None = None) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = brands_for_validity(conn, like, chains)
        print(f"{len(targets)} brand(s) to classify")
        chunks = list(_chunks(targets, VALIDITY_CHUNK))
        print(f"{len(chunks)} request(s)")

        flagged: list[tuple[str, str, str | None]] = []
        consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            prompt = build_validity_prompt(chunk)
            if dry_run:
                print(f"\n--- request {i + 1}/{len(chunks)} ---")
                print(prompt)
                continue
            print(f"request {i + 1}/{len(chunks)} -> {provider}...")
            by_id = {bid: name for bid, name in chunk}
            try:
                results = parse_validity_response(caller(prompt, _VALIDITY_SYSTEM_PROMPT))
                consecutive_failures = 0
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print("5 consecutive failures — provider throttled, stopping this pass (safe to resume)")
                    break
                continue
            new_flags = [(bid, by_id[bid], reason) for bid, valid, reason in results if bid in by_id and not valid]
            flagged += new_flags
            with FLAGGED_INVALID_IDS_PATH.open("a") as f:
                f.writelines(f"{bid}\n" for bid, _, _ in new_flags)
            with VALIDITY_FLAGS_LOG.open("a") as f:
                f.writelines(json.dumps({"id": bid, "name": name, "reason": reason}, ensure_ascii=False) + "\n"
                             for bid, name, reason in new_flags)
            with VALIDITY_PROGRESS.open("a") as f:
                f.writelines(f"{bid}\n" for bid, _, _ in results if bid in by_id)

        if not dry_run:
            print(f"\n{len(flagged)} brand(s) flagged as likely not real brands:\n")
            for bid, name, reason in flagged:
                print(f"  {name!r} ({bid}) — {reason}")


# ---------------------------------------------------------------- consistency

_CONSISTENCY_SYSTEM_PROMPT = """\
You review brand groupings in a Macedonian retail price-matching \
pipeline. Each BRAND below lists real per-chain raw product listing \
strings that were resolved to that brand.

Your job: decide whether every listing really belongs to that SAME real \
brand/manufacturer. A wrong grouping usually shows up as a listing whose \
own brand word (often near the start or end of the raw string) is \
clearly a DIFFERENT real brand than the one named — e.g. a "Pedigree" pet \
product filed under brand "Fino" (a real incident already found and \
fixed this session), or a completely unrelated grocery item that just \
happens to share the same LLM-guessed brand.

Do NOT flag: spelling/casing/script variants of the SAME brand, sub-lines \
of the same brand (e.g. "Fino Power" under "Fino"), or items that are \
plausibly the same manufacturer's different product categories.

Respond ONLY with JSON:
{"results": [{"brand_id": "...", "consistent": true} or \
{"brand_id": "...", "consistent": false, \
"outlier_raw_strings": ["<raw string exactly as given>", ...]}]}
Include every BRAND id exactly once. Omit outlier_raw_strings (or leave \
empty) for a consistent brand.
"""


def brands_with_listings(conn, like: str | None = None) -> list[tuple[str, str, list[str]]]:
    """[(brand_id, brand_name, [raw_string, ...]), ...] — every brand with
    2+ distinct raw listings in silver_products (catalog_products, the
    other table that used to carry brand_id, was dropped 2026-09-15)."""
    sql = """
        select b.id, b.canonical_name, x.raw
        from brands b
        join (
            select brand_id, raw_string as raw from silver_products where brand_id is not null
        ) x on x.brand_id = b.id
    """
    params: tuple = ()
    if like:
        sql += " where b.canonical_name ilike %s"
        params = (f"%{like}%",)
    with conn.cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()

    by_brand: dict[str, tuple[str, set[str]]] = {}
    for bid, name, raw in rows:
        entry = by_brand.setdefault(str(bid), (name, set()))
        entry[1].add(raw)

    return [(bid, name, sorted(raws)) for bid, (name, raws) in by_brand.items() if len(raws) >= 2]


def build_consistency_prompt(batch: list[tuple[str, str, list[str]]]) -> str:
    lines = []
    for bid, name, raws in batch:
        lines.append(f'BRAND id="{bid}" name={name!r}:')
        for raw in raws[:30]:  # cap per-brand listing count so one huge brand doesn't blow the request
            lines.append(f"- {raw}")
        if len(raws) > 30:
            lines.append(f"  ...and {len(raws) - 30} more, omitted")
        lines.append("")
    return "\n".join(lines)


def parse_consistency_response(text: str) -> list[dict]:
    text = text.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1].rsplit("```", 1)[0]
    payload = json.loads(text)
    return payload["results"]


def run_consistency(provider: str, like: str | None, dry_run: bool) -> None:
    caller = _PROVIDERS[provider]
    with db.connect() as conn:
        targets = brands_with_listings(conn, like)
        print(f"{len(targets)} brand(s) with 2+ distinct listings to check")
        chunks = list(_chunks(targets, CONSISTENCY_CHUNK))
        print(f"{len(chunks)} request(s)")

        flagged: list[tuple[str, str, list[str]]] = []
        consecutive_failures = 0
        for i, chunk in enumerate(chunks):
            prompt = build_consistency_prompt(chunk)
            if dry_run:
                print(f"\n--- request {i + 1}/{len(chunks)} ({len(chunk)} brands) ---")
                print(prompt)
                continue
            print(f"request {i + 1}/{len(chunks)} ({len(chunk)} brands) -> {provider}...")
            by_id = {bid: name for bid, name, _ in chunk}
            try:
                results = parse_consistency_response(caller(prompt, _CONSISTENCY_SYSTEM_PROMPT))
            except Exception as e:  # noqa: BLE001
                print(f"  FAILED, skipping: {e}")
                consecutive_failures += 1
                if consecutive_failures >= 5:
                    print(f"5 consecutive failures — aborting ({len(chunks) - i - 1} requests left, safe to resume)")
                    break
                continue
            consecutive_failures = 0
            for r in results:
                if r.get("consistent", True):
                    continue
                bid = r.get("brand_id")
                outliers = r.get("outlier_raw_strings", [])
                if bid in by_id and outliers:
                    flagged.append((bid, by_id[bid], outliers))

        if not dry_run:
            print(f"\n{len(flagged)} brand(s) with likely-mismatched listings:\n")
            for bid, name, outliers in flagged:
                print(f"  {name!r} ({bid}):")
                for o in outliers:
                    print(f"    - {o}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    p_dup = sub.add_parser("duplicates")
    p_dup.add_argument("--verify", action="store_true", help="LLM-verify fuzzy candidates, splitting real dupes from lookalikes")
    p_dup.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")

    p_val = sub.add_parser("validity")
    p_val.add_argument("--like")
    p_val.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_val.add_argument("--dry-run", action="store_true")
    p_val.add_argument("--chains", help="comma-separated chain slugs: only brands with products at these chains")

    p_con = sub.add_parser("consistency")
    p_con.add_argument("--like")
    p_con.add_argument("--provider", choices=sorted(_PROVIDERS), default="openrouter")
    p_con.add_argument("--dry-run", action="store_true")

    args = parser.parse_args()
    if args.command == "duplicates":
        with db.connect() as conn:
            pairs = find_duplicates(conn)
        if args.verify and pairs:
            verify_duplicates(args.provider, pairs)
    elif args.command == "validity":
        run_validity(args.provider, args.like, args.dry_run, args.chains.split(",") if args.chains else None)
    elif args.command == "consistency":
        run_consistency(args.provider, args.like, args.dry_run)
