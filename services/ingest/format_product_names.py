#!/usr/bin/env python3
"""
Puts every silver and gold product name, Macedonian and English, in display
form (build_catalog.format_product_name: brand first in capitals, every other
word capitalized, sizes and codes as written). No model calls. New names get
the form when they are written; this pass fixes existing rows and anything a
script wrote without it. Safe to re-run: a formatted name formats to itself.

    uv run format_product_names.py            # dry run: counts and a sample
    uv run format_product_names.py --apply
"""

import argparse
import json
import random
from datetime import datetime, timezone
from pathlib import Path

import db
from build_catalog import format_product_name

TABLES = ("silver_products", "gold_products")
LOG_DIR = Path(__file__).resolve().parents[2] / "data" / "logs"


def plan(conn, table: str, ids: set[str] | None = None) -> list[tuple[str, str | None, str | None, str | None, str | None]]:
    """(id, old name, new name, old English, new English) for rows that change."""
    aliases: dict[str, list[str]] = {}
    for bid, raw in conn.execute("select brand_id::text, raw_text from brand_aliases"):
        aliases.setdefault(bid, []).append(raw)
    out = []
    for rid, name, en, bid, bcn, ben in conn.execute(f"""
            select t.id::text, t.canonical_name, t.canonical_name_en, b.id::text, b.canonical_name, b.canonical_name_en
            from {table} t left join brands b on b.id = t.brand_id"""):
        if ids is not None and rid not in ids:
            continue
        al = aliases.get(bid, [])
        new = format_product_name(name, bcn, spellings=[ben, *al])
        new_en = format_product_name(en, ben, english=True, spellings=[bcn, *al])
        if new != name or new_en != en:
            out.append((rid, name, new, en, new_en))
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--sample", type=int, default=15, help="rows to print")
    ap.add_argument("--table", choices=TABLES, action="append", help="only this table (repeatable)")
    ap.add_argument("--limit", type=int, help="only this many random changing rows per table (a trial)")
    ap.add_argument("--seed", type=int, default=2, help="which random rows --limit takes")
    ap.add_argument("--ids-from", type=Path, help="only the rows in this log")
    ap.add_argument("--revert", type=Path, help="write this log's old names back (needs --apply)")
    args = ap.parse_args()

    if args.revert:
        entries = json.loads(args.revert.read_text())
        with db.connect() as conn:
            for e in entries:
                if args.apply:
                    conn.execute(f"update {e['table']} set canonical_name = %s, canonical_name_en = %s where id = %s",
                                 (e["old"], e["old_en"], e["id"]))
            conn.commit()
        print(f"{'reverted' if args.apply else 'would revert'} {len(entries)} row(s)")
        return

    only = None
    if args.ids_from:
        only = {e["id"] for e in json.loads(args.ids_from.read_text())}
    log = []
    with db.connect() as conn:
        for table in args.table or TABLES:
            rows = plan(conn, table, only)
            print(f"{table}: {len(rows)} row(s) change")
            if args.limit is not None:
                rows = random.Random(args.seed).sample(rows, min(args.limit, len(rows)))
                print(f"  limited to {len(rows)}")
            for rid, name, new, en, new_en in random.Random(1).sample(rows, min(args.sample, len(rows))):
                print(f"  {name!r} -> {new!r}")
                if en != new_en:
                    print(f"    en {en!r} -> {new_en!r}")
            if args.apply and rows:
                conn.execute("create temp table _names (id uuid primary key, name text, en text) on commit drop")
                with conn.cursor().copy("copy _names (id, name, en) from stdin") as copy:
                    for rid, _n, new, _e, new_en in rows:
                        copy.write_row((rid, new, new_en))
                n = conn.execute(f"""update {table} t set canonical_name = n.name, canonical_name_en = n.en
                                     from _names n where n.id = t.id""").rowcount
                conn.commit()
                print(f"  updated {n}")
                log += [{"table": table, "id": r[0], "old": r[1], "new": r[2], "old_en": r[3], "new_en": r[4]} for r in rows]
        if log:
            out = LOG_DIR / f"format_product_names_{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')}.json"
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(log, ensure_ascii=False, indent=1))
            print(f"log (old and new values): {out}")
        if not args.apply:
            print("dry run — pass --apply to write")


if __name__ == "__main__":
    main()
