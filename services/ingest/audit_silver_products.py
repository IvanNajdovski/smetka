"""Full-corpus quality audit for silver_products — detector only, never
auto-fixes (same philosophy as audit_brands.py/audit_categories.py: report
so a human decides, don't guess a correction).

Built 2026-09-23 as the direct follow-up to the ramstore+spar backlog
import — see the session's own memory note
(silver_products_quality_audit_followup.md) and this file's own
CLAUDE.md entry for the full history of what was found live during that
import (generic-word-as-brand, the cross-row content-mismatch bug, the
NULL-category gap, canonical-name identity loss, the bottle/bag
unit-parsing bug).

Subcommands:
  grounding   — HIGHEST PRIORITY. Flags rows whose brand/canonical_name
                text has no plausible textual relationship to their own
                raw_string — the "off-by-one" cross-row mismatch bug found
                live (e.g. a Sarele chocolate spread that got a Satva face
                cream's canonical_name/brand instead of its own). Confirmed
                on both OpenRouter and Workers AI, under batches of many
                visually-similar near-duplicate raw strings.
  categories  — reports the NULL category_id rate and (optionally) samples
                rows for manual spot-checking.
  summary     — quick counts across all the known issue classes.
"""

import argparse
import re

import db
from brand_logos import cyrillic_to_latin
from rapidfuzz import fuzz

# Below this partial_ratio (0-100, against the transliterated/lowercased/
# alnum-only forms), canonical_name is considered too disconnected from its
# own raw_string to trust — flagged for human review, never auto-corrected
# or nulled automatically.
#
# Real calibration, done live before trusting this: comparing just the
# BRAND name against raw_string was USELESS — confirmed real cross-row
# mismatches (a Sarele chocolate spread that got a Satva face cream's
# brand/canonical_name entirely) scored 57-66 (looks "grounded"), while
# confirmed LEGITIMATE brand resolutions (Zott for "Monte" dessert,
# "Lighthouse" for the phonetic Cyrillic "Лајтхаус") scored 50-54 (looks
# "ungrounded") — short brand strings produce coincidental character
# alignment regardless of real semantic relationship, so brand-alone
# grounding can't separate real bugs from legitimate matches at all.
#
# Comparing the FULL canonical_name instead gives real signal: the same
# confirmed real bugs scored 38-48 (canonical_name is wholesale wrong, not
# just the brand, so most of the text has zero relation to raw_string),
# while confirmed legitimate matches scored 72-90 (canonical_name restates
# several real words from raw_string even when the brand mapping itself is
# a manufacturer-name resolution, e.g. "Monte Zott Чоко 100g" vs raw
# "ДЕСЕРТ МОНТЕ ЧОКО МАКСИ 100Г" shares "МОНТЕ"/"ЧОКО"/"100"). 55 sits in
# the gap between those two clusters. One known real limitation: a row
# where only the BRAND is wrong but the rest of the description matches
# (e.g. "Џајантс"/Giants extracted for a "ЏАМБО"/Jumbo-labeled item, but
# the surrounding "СЕТ ШТИПКИ..." text is correct) scores 90 here — this
# check catches the severe wholesale-wrong-row bug, not the narrower
# generic-word-as-brand bug (that one needs a brand-only check instead,
# already addressed at the prompt level — see
# silver_products_quality_audit_followup.md).
GROUNDING_THRESHOLD = 55


def _normalize(text: str) -> str:
    """Lowercase, transliterate Cyrillic->Latin, strip to alnum only — puts
    a Cyrillic raw_string and a Latin-canonicalized brand name (a real,
    legitimate pattern in this data, e.g. brand "Saveks" for raw "САВЕКС")
    on the same comparable footing."""
    return re.sub(r"[^a-z0-9]", "", cyrillic_to_latin(text.lower()))


def is_grounded(candidate_text: str, raw_string: str) -> tuple[bool, int]:
    """Real proper-noun grounding check: does candidate_text (a brand name,
    or any other extracted field) plausibly come FROM raw_string? Returns
    (grounded, score) — score is the raw partial_ratio for review context.
    """
    cand = _normalize(candidate_text)
    raw = _normalize(raw_string)
    if not cand:
        return True, 100
    if cand in raw:
        return True, 100
    score = fuzz.partial_ratio(cand, raw)
    return score >= GROUNDING_THRESHOLD, int(score)


def reset_flagged(conn, flagged: list[tuple]) -> None:
    """Deletes each flagged silver_products row so a future
    build_silver_products.py re-run reprocesses it from scratch —
    already_done_pairs() treats row EXISTENCE in silver_products as "done"
    regardless of field values, so nulling canonical_name/brand_id in place
    wouldn't make the row eligible for reprocessing; it has to actually be
    removed. confdeltype is NO ACTION (not CASCADE) for both FKs into this
    table (confirmed live via pg_constraint before writing this), so the
    referencing rows have to be cleared first: price_observations
    .silver_product_id back to NULL (safe/expected — backfill_price_
    observations() re-sets it on the re-run), and any
    silver_products_gold_product link deleted outright (the gold product
    itself is left alone — it may still be correctly linked via other
    chains' members, only this one bad link is removed). Never touches
    price_observations.raw_string/other columns — the raw layer this all
    re-derives from is untouched."""
    ids = [row[0] for row in flagged]
    with conn.cursor() as cur:
        cur.execute(
            "update price_observations set silver_product_id = null where silver_product_id = any(%s)",
            (ids,),
        )
        po_cleared = cur.rowcount
        cur.execute(
            "delete from silver_products_gold_product where silver_product_id = any(%s)",
            (ids,),
        )
        gold_links_removed = cur.rowcount
        cur.execute("delete from silver_products where id = any(%s)", (ids,))
        deleted = cur.rowcount
    conn.commit()
    print(f"\nreset complete: {deleted} silver_products row(s) deleted, "
          f"{po_cleared} price_observations row(s) unlinked, "
          f"{gold_links_removed} gold-product link(s) removed")


def audit_grounding(conn, chains: list[str] | None, limit: int | None, apply: bool = False) -> list[tuple]:
    with conn.cursor() as cur:
        sql = """
            select sp.id, sp.raw_string, sp.canonical_name, b.canonical_name,
                   c.slug, sp.created_by_provider
            from silver_products sp
            join chains c on c.id = sp.chain_id
            left join brands b on b.id = sp.brand_id
            where sp.canonical_name is not null
              and sp.canonical_name not ilike %s
        """
        params: list = ["(unbranded)%"]
        if chains:
            sql += " and c.slug = any(%s)"
            params.append(chains)
        sql += " order by sp.created_at"
        if limit:
            sql += " limit %s"
            params.append(limit)
        cur.execute(sql, params)
        rows = cur.fetchall()

    print(f"checking {len(rows)} silver_products row(s)...")
    flagged = []
    for row_id, raw_string, canonical_name, brand_name, chain_slug, provider in rows:
        grounded, score = is_grounded(canonical_name, raw_string)
        if not grounded:
            flagged.append((row_id, raw_string, canonical_name, brand_name, chain_slug, provider, score))

    print(f"\n{len(flagged)} / {len(rows)} flagged as ungrounded (brand text not plausibly from raw_string)\n")
    by_provider: dict[str | None, int] = {}
    for _, _, _, _, _, provider, _ in flagged:
        by_provider[provider] = by_provider.get(provider, 0) + 1
    print("by created_by_provider:")
    for provider, count in sorted(by_provider.items(), key=lambda x: -x[1]):
        print(f"  {provider or '(pre-tracking)'}: {count}")

    print("\nflagged rows (score = partial_ratio, lower = more suspicious):")
    for row_id, raw_string, canonical_name, brand_name, chain_slug, provider, score in sorted(flagged, key=lambda x: x[6]):
        print(f"  [{score:3d}] {chain_slug:>9} {provider or '?':>10} | raw={raw_string!r}")
        print(f"        -> canonical={canonical_name!r} brand={brand_name!r}")

    if apply:
        reset_flagged(conn, flagged)
    else:
        print(f"\n(dry-run — pass --apply to delete these {len(flagged)} row(s) so a future build_silver_products.py run reprocesses them)")

    return flagged

    return flagged


def audit_categories(conn, chains: list[str] | None) -> None:
    with conn.cursor() as cur:
        sql = """
            select count(*) filter (where sp.category_id is null) as null_count,
                   count(*) as total
            from silver_products sp
            join chains c on c.id = sp.chain_id
        """
        params: list = []
        if chains:
            sql += " where c.slug = any(%s)"
            params.append(chains)
        cur.execute(sql, params)
        null_count, total = cur.fetchone()

    pct = (null_count / total * 100) if total else 0
    print(f"category_id NULL: {null_count} / {total} ({pct:.1f}%)")

    with conn.cursor() as cur:
        sql = """
            select c.slug, count(*) filter (where sp.category_id is null) as null_count, count(*) as total
            from silver_products sp
            join chains c on c.id = sp.chain_id
        """
        params = []
        if chains:
            sql += " where c.slug = any(%s)"
            params.append(chains)
        sql += " group by c.slug order by null_count desc"
        cur.execute(sql, params)
        print("\nby chain:")
        for slug, nc, tot in cur.fetchall():
            print(f"  {slug:>10}: {nc:>6} / {tot:>6} ({nc / tot * 100:.1f}%) null")


def summary(conn) -> None:
    with conn.cursor() as cur:
        cur.execute("select count(*) from silver_products")
        total = cur.fetchone()[0]
        cur.execute("select count(*) from silver_products where category_id is null")
        no_cat = cur.fetchone()[0]
        cur.execute("select count(*) from silver_products where brand_id is null")
        no_brand = cur.fetchone()[0]
        cur.execute("select created_by_provider, count(*) from silver_products group by created_by_provider order by count(*) desc")
        by_provider = cur.fetchall()

    print(f"total silver_products: {total}")
    print(f"no category: {no_cat} ({no_cat/total*100:.1f}%)")
    print(f"no brand: {no_brand} ({no_brand/total*100:.1f}%)")
    print("\nby created_by_provider:")
    for provider, count in by_provider:
        print(f"  {provider or '(pre-tracking)'}: {count}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    p_ground = sub.add_parser("grounding")
    p_ground.add_argument("--chains", help="comma-separated chain slugs, default all")
    p_ground.add_argument("--limit", type=int, default=None)
    p_ground.add_argument("--apply", action="store_true",
                           help="delete flagged rows so a future build_silver_products.py run reprocesses them (default: dry-run/report only)")

    p_cat = sub.add_parser("categories")
    p_cat.add_argument("--chains", help="comma-separated chain slugs, default all")

    sub.add_parser("summary")

    args = parser.parse_args()
    with db.connect() as conn:
        if args.command == "grounding":
            chains = args.chains.split(",") if args.chains else None
            audit_grounding(conn, chains, args.limit, apply=args.apply)
        elif args.command == "categories":
            chains = args.chains.split(",") if args.chains else None
            audit_categories(conn, chains)
        elif args.command == "summary":
            summary(conn)
