"""Promotes verified-good rows out of silver_products_staging into the
real silver_products table — the other half of build_silver_products.py's
--staging mode (see that script's own module docstring). Built 2026-09-23,
directly in response to this session's own grounding-audit incident
(services/ingest/CLAUDE.md's "Full-corpus quality audit + the
brand_aliases cache-poisoning gotcha" section): a bad extraction run had
already landed 1,204 cross-row-content-swapped rows in the real
silver_products table, AND poisoned the shared brand_aliases cache with
wrong resolutions, before anyone looked at the actual data. Staging lets
that same grounding check run BEFORE anything touches the real tables.

Reuses audit_silver_products.py's own is_grounded() check rather than a
second, drifting copy of it — same GROUNDING_THRESHOLD=55, same
canonical_name-vs-raw_string comparison (not brand-vs-raw_string, which
that file's own calibration notes found useless — short brand strings
produce coincidental alignment regardless of real correctness).

For each row in silver_products_staging (optionally filtered by --chains/
--like):
  - grounded  -> promoted: upserted into silver_products, its
    listing (raw_products) linked (the linkage build_silver_products.py
    --staging deliberately skipped), its brand_aliases_staging entry (if
    any, and if not already cached) copied into the real brand_aliases.
  - not grounded -> dropped: reported, never copied anywhere. Nothing to
    clean up in brand_aliases_staging by hand — since its alias write was
    scoped to staging in the first place, simply never promoting it means
    the wrong resolution never reaches the shared cache. This is the
    entire point of staging: no separate "hunt down the poisoned alias"
    step is needed, unlike the one-off clean-up the real table once
    needed for its own historical mistakes.

Every staging row this run looked at (both promoted and dropped) is
deleted from silver_products_staging afterward — a dropped row isn't
meant to be retried as-is; re-running build_silver_products.py --staging
for that chain will regenerate it fresh (possibly from a different
provider/prompt state) if it's still in raw_products. Also prunes
any now-orphaned brand_aliases_staging rows (raw_text no longer
referenced by any remaining staging row) after the delete.

Run:
    uv run promote_silver_staging.py --chains newchain             # report only, no writes
    uv run promote_silver_staging.py --chains newchain --like "x"  # scope to a slice first
    uv run promote_silver_staging.py --chains newchain --apply     # promote good rows, drop bad ones
"""

import argparse

import db
from audit_silver_products import is_grounded
from build_catalog import LATIN_TEXT_CHAINS
from build_silver_products import insert_silver_product, link_raw_product, product_text


def target_rows(conn, chains: list[str] | None, like: str | None):
    sql = """
        select sp.id, sp.chain_id, c.slug, sp.raw_string, sp.chain_sku, sp.brand_id,
               sp.brand_raw, sp.variant, sp.packaging, sp.size_value, sp.size_unit,
               sp.unit_type, sp.package_size, sp.category_id, sp.category_raw,
               sp.canonical_name, sp.created_by_provider, b.canonical_name, sp.created_by,
               sp.canonical_name_en
        from silver_products_staging sp
        join chains c on c.id = sp.chain_id
        left join brands b on b.id = sp.brand_id
        where 1 = 1
    """
    params: list = []
    if chains:
        sql += " and c.slug = any(%s)"
        params.append(chains)
    if like:
        sql += " and sp.raw_string ilike %s"
        params.append(f"%{like}%")
    sql += " order by sp.created_at"
    with conn.cursor() as cur:
        cur.execute(sql, params)
        return cur.fetchall()


def latest_descriptions(conn, chain_ids: set) -> dict[tuple[str, str], str | None]:
    """(chain_id, raw_string) -> the latest price row's description, so the
    grounding check reads the same product_text() the silver build read
    (Zegin's names come from its description, longer than raw_string)."""
    if not chain_ids:
        return {}
    with conn.cursor() as cur:
        cur.execute("""
            select chain_id::text, raw_string, description from raw_products
            where chain_id = any(%s::uuid[]) and description is not null
        """, ([str(c) for c in chain_ids],))
        return {(cid, raw): desc for cid, raw, desc in cur.fetchall()}


def promote_row(conn, row) -> str:
    (staging_id, chain_id, _slug, raw, chain_sku, brand_id, brand_raw, variant,
     packaging, size_value, size_unit, unit_type, package_size, category_id,
     category_raw, canonical_name, created_by_provider, _brand_name, created_by) = row[:19]

    silver_id = insert_silver_product(
        conn, str(chain_id), raw, chain_sku, str(brand_id) if brand_id else None,
        brand_raw, variant, packaging, size_value, size_unit, unit_type,
        package_size, str(category_id) if category_id else None, category_raw,
        canonical_name, created_by_provider, staging=False, created_by=str(created_by),
        # staging has no brand_status column; without this every promoted
        # branded row stayed 'undetermined' (quality check s16)
        brand_status="matched" if brand_id else None,
    )
    if row[19]:  # English name (a cloud session's names pass sets it in staging)
        conn.execute("update silver_products set canonical_name_en = %s where id = %s", (row[19], silver_id))
    link_raw_product(conn, str(chain_id), raw, silver_id)

    if brand_raw:
        with conn.cursor() as cur:
            cur.execute("select 1 from brand_aliases where raw_text = %s", (brand_raw,))
            if not cur.fetchone():
                cur.execute(
                    "select brand_id, source_chain from brand_aliases_staging where raw_text = %s",
                    (brand_raw,),
                )
                staged_alias = cur.fetchone()
                if staged_alias:
                    cur.execute(
                        """
                        insert into brand_aliases (brand_id, raw_text, source_chain)
                        values (%s, %s, %s)
                        on conflict (raw_text) do nothing
                        """,
                        (staged_alias[0], brand_raw, staged_alias[1]),
                    )
    return silver_id


def prune_orphaned_staging_aliases(conn) -> int:
    with conn.cursor() as cur:
        cur.execute(
            """
            delete from brand_aliases_staging bas
            where not exists (
                select 1 from silver_products_staging sp where sp.brand_raw = bas.raw_text
            )
            """
        )
        return cur.rowcount


def run(chains: list[str] | None, like: str | None, apply: bool, keep: set[str] = frozenset()) -> None:
    with db.connect() as conn:
        rows = target_rows(conn, chains, like)
        print(f"{len(rows)} silver_products_staging row(s) to review")
        if not rows:
            return

        good, bad = [], []
        descriptions = latest_descriptions(conn, {row[1] for row in rows if row[2] == "zegin"})
        for row in rows:
            raw_string, canonical_name = row[3], row[15]
            if canonical_name is None or canonical_name.lower().startswith("(unbranded)"):
                good.append(row)
                continue
            text = product_text(row[2], raw_string, descriptions.get((str(row[1]), raw_string)))
            grounded, score = is_grounded(canonical_name, text)
            if not grounded and row[2] in LATIN_TEXT_CHAINS and row[19]:
                # Latin-typed raw text translated into Cyrillic grounds
                # poorly ("ACIDI BORICI" -> "Борна Киселина"); the English
                # name of the same row is the fair comparison
                grounded, score = is_grounded(row[19], text)
            if grounded or raw_string in keep:
                good.append(row)
            else:
                bad.append((*row, score))

        print(f"\n{len(good)} grounded (promotable), {len(bad)} flagged as ungrounded\n")
        if bad:
            print("flagged rows (would be DROPPED, not promoted):")
            for row in sorted(bad, key=lambda r: r[-1]):
                score = row[-1]
                raw_string, canonical_name, brand_name = row[3], row[15], row[17]
                print(f"  [{score:3d}] raw={raw_string!r}")
                print(f"        -> canonical={canonical_name!r} brand={brand_name!r}")

        if not apply:
            print(f"\n(dry-run — pass --apply to promote the {len(good)} good row(s) "
                  f"and drop the {len(bad)} flagged row(s))")
            return

        promoted = 0
        failed_ids = set()
        for row in good:
            try:
                promote_row(conn, row)
                conn.commit()
                promoted += 1
            except Exception as e:  # noqa: BLE001
                conn.rollback()
                failed_ids.add(row[0])
                print(f"  promote FAILED for {row[3]!r}, leaving in staging: {e}")

        # delete every reviewed staging row EXCEPT one whose promotion
        # itself failed (a real DB error, e.g. a value too long for a
        # column) — that one stays in staging so it isn't lost outright;
        # a re-run of this script will retry it. Dropped (ungrounded) rows
        # ARE deleted — see module docstring for why they aren't retried
        # in place.
        staged_ids = [row[0] for row in rows if row[0] not in failed_ids]
        with conn.cursor() as cur:
            cur.execute("delete from silver_products_staging where id = any(%s)", (staged_ids,))
            deleted = cur.rowcount
        conn.commit()
        pruned = prune_orphaned_staging_aliases(conn)
        conn.commit()

        print(f"\ndone — {promoted} row(s) promoted to silver_products, "
              f"{deleted} staging row(s) cleared, {pruned} orphaned staging alias(es) pruned")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--chains", help="comma-separated chain slugs — omit to review every staged chain")
    parser.add_argument("--like", help="only review raw_strings containing this substring")
    parser.add_argument("--apply", action="store_true", help="promote good rows, drop bad ones (default: report only)")
    parser.add_argument("--keep", help="file of raw_strings (one per line) read by hand and promoted even if flagged")
    args = parser.parse_args()
    keep = set(open(args.keep).read().splitlines()) - {""} if args.keep else set()
    run(args.chains.split(",") if args.chains else None, args.like, args.apply, keep)
