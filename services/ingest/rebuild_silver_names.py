"""Rebuild silver_products.canonical_name from each row's current brand,
stored variant/packaging/size, and — when there's no variant — its own
raw_string (build_catalog.name_from_raw).

Two targets:
  (default)      rows still named "(unbranded)…" — the old fallback when the
                 model returned no variant (5,284 rows by 2026-09-29).
  --brand NAME   every row of a brand (repeatable), for rows moved between
                 brands by hand: their name still carries the old brand
                 (e.g. Soleta meats named "Solea …" after the 2026-09-29 split).
  --stale        every branded row whose name doesn't start with its current
                 brand (canonical_name, canonical_name_en or an alias,
                 script-insensitive) — the corpus-wide version of --brand.
  --ids FILE     exactly these silver_products ids (one per line). After a
                 merge the old name is an alias of the new brand, so --stale
                 no longer sees those rows; neither does it see rows whose
                 brand was removed.

No model calls. Gold names are separate and untouched.

    uv run python rebuild_silver_names.py --dry-run
    uv run python rebuild_silver_names.py
    uv run python rebuild_silver_names.py --brand Солета --brand "Рио Кафе"
"""

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import db
from build_catalog import LATIN_TEXT_CHAINS, build_canonical_name

SYSTEM_ACTOR = "9df8c26c-fcb8-4988-b061-c797610e0a92"
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def stale_ids(conn) -> list:
    from categorize import _script_normalize as norm
    rows = conn.execute(
        """select s.id, s.canonical_name, b.canonical_name, b.canonical_name_en,
                  coalesce((select array_agg(raw_text) from brand_aliases a where a.brand_id = b.id), '{}')
           from silver_products s join brands b on b.id = s.brand_id"""
    ).fetchall()
    out = []
    for sid, name, cn, en, aliases in rows:
        # "2x Рио Кафе …": a pack-count prefix comes before the brand
        n = norm((name or "").split("x ", 1)[1] if (name or "")[:1].isdigit() and "x " in (name or "")[:5] else (name or ""))
        # names leave out a brand's disambiguating "(сладолед)" suffix
        keys = [re.sub(r"\s*\([^)]*\)$", "", k) for k in (cn, en, *aliases) if k]
        if not any(n.startswith(norm(k)) for k in keys if norm(k)):
            out.append(sid)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--brand", action="append", default=[], help="brands.canonical_name; rebuild all its rows")
    ap.add_argument("--stale", action="store_true", help="rows whose name doesn't start with their brand")
    ap.add_argument("--ids", type=Path, help="file of silver_products ids, one per line")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    with db.connect() as conn:
        conn.execute(
            "select set_config('smetka.actor_id', %s, false), set_config('smetka.actor_provider','',false), "
            "set_config('smetka.actor_model','',false)",
            (SYSTEM_ACTOR,),
        )
        if args.ids:
            where, params = "s.id = any(%s::uuid[])", [args.ids.read_text().split()]
        elif args.brand:
            where, params = "b.canonical_name = any(%s)", [args.brand]
        elif args.stale:
            where, params = "s.id = any(%s)", [stale_ids(conn)]
        else:
            where, params = "s.canonical_name ilike '%%(unbranded)%%'", []
        rows = conn.execute(
            f"""select s.id, s.raw_string, s.canonical_name, b.canonical_name, s.brand_raw, s.variant,
                       s.packaging, s.size_value, s.size_unit, s.package_size, ch.slug
                from silver_products s left join brands b on b.id = s.brand_id
                join chains ch on ch.id = s.chain_id
                where {where}""",
            params,
        ).fetchall()

        changes = []
        for sid, raw, old, brand, brand_raw, variant, packaging, sv, su, ps, slug in rows:
            # a stored variant only exists for model-named rows; the unbranded
            # fallback rows have none, so they're rebuilt from raw_string
            new = build_canonical_name(
                brand, variant, packaging, sv, su, ps or 1,
                raw_string=raw, brand_words=[brand_raw or ""], keep_latin=slug in LATIN_TEXT_CHAINS,
            )
            if new != old:
                changes.append({"id": str(sid), "raw": raw, "old": old, "new": new})

        print(f"{len(rows)} row(s) checked, {len(changes)} to rename")
        for c in changes[:25]:
            print(f"  {c['old']!r} -> {c['new']!r}   [{c['raw']}]")
        if args.dry_run or not changes:
            return

        with conn.cursor() as cur:
            cur.executemany(
                "update silver_products set canonical_name = %s where id = %s",
                [(c["new"], c["id"]) for c in changes],
            )
        conn.commit()

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    LOG_DIR.mkdir(parents=True, exist_ok=True)
    log = LOG_DIR / f"silver_names_rebuilt_{stamp}.json"
    log.write_text(json.dumps(changes, ensure_ascii=False, indent=1))
    print(f"renamed {len(changes)} row(s); log {log}")


if __name__ == "__main__":
    main()
