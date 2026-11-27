#!/usr/bin/env python3
"""Fill stores.town, the town the web chain page groups stores by, where it
is still empty. Never overwrites a town: one set by a person or an earlier
run stays (migration 0079). The daily store upsert (seed_stores.upsert_stores)
calls fill_store_towns() for its chain, so new stores get a town the day
they appear.

The town comes from store_towns.store_town(): a Kipper-style name
("Киппер 032, Скопје - Ѓорче Петров"), else the chain's city column
(title-cased; Skopje's municipalities and suburbs are Скопје, villages go to
their town), else a town named in the name or address. Stores it can't read
(a label, a mall, "Online") stay empty and get no pill; set those by hand or
with google_store_locations.py, which also fills an empty town from Google's
address.

    uv run set_store_towns.py            # dry run: what would be set
    uv run set_store_towns.py --apply
"""
from __future__ import annotations

import argparse
import collections

import db
from store_towns import store_town


def fill_store_towns(conn, chain_id: str | None = None, apply: bool = True) -> dict[str, str | None]:
    """Sets the town of every store (of one chain, or all) whose town is
    empty and readable; returns {store id: town or None} for the empty ones."""
    rows = conn.execute(
        "select id::text, city, name, address from stores where town is null"
        + (" and chain_id = %s" if chain_id else ""),
        (chain_id,) if chain_id else (),
    ).fetchall()
    out = {sid: store_town(city, name, address) for sid, city, name, address in rows}
    if apply:
        with conn.cursor() as cur:
            cur.executemany(
                "update stores set town = %s where id = %s and town is null",
                [(town, sid) for sid, town in out.items() if town],
            )
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    conn = db.connect()
    out = fill_store_towns(conn, apply=args.apply)
    towns = collections.Counter(t for t in out.values() if t)
    print(f"{len(out)} stores without a town; {sum(towns.values())} readable, {len(out) - sum(towns.values())} not")
    print("  " + ", ".join(f"{t} {n}" for t, n in towns.most_common()))
    if args.apply:
        conn.commit()
        print("applied")
    else:
        conn.rollback()
        print("dry run; --apply to set them")


if __name__ == "__main__":
    main()
